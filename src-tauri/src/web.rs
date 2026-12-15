use serde::Serialize;
use serde_json::Value;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;
use tauri::webview::{Cookie, PageLoadEvent};
use tauri::{AppHandle, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tokio::sync::mpsc::{unbounded_channel, UnboundedReceiver, UnboundedSender};
use tokio::time::timeout;

const REPORT_HOST: &str = "joinedsite.report";
const KAKAO_LIST: &str = "https://apps.kakao.com/connected/app/list?lang=ko&service_type=";
const NAVER_LIST: &str = "https://nid.naver.com/user2/help/externalAuth?lang=ko_KR";

static SEQ: AtomicU32 = AtomicU32::new(0);

const KAKAO_JS: &str = r#"(async () => {
  const sleep = t => new Promise(r => setTimeout(r, t));
  const sel = '[role=tabpanel] a[href*="/connected/app/"]';
  for (let i = 0; i < 40 && !document.querySelector(sel); i++) await sleep(250);
  for (let k = 0; k < 40; k++) {
    const b = [...document.querySelectorAll('button')].find(b => /더보기/.test(b.innerText) && b.offsetParent);
    if (!b) break;
    b.click();
    await sleep(900);
  }
  const who = (document.body.innerText.match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [''])[0];
  const items = [...document.querySelectorAll(sel)].map(a => {
    const id = (a.href.match(/app\/(\d+)/) || [])[1];
    const name = a.innerText.replace(/상세보기 이동/g, '').trim() || a.querySelector('img')?.alt || '';
    return [name || '(이름 없음)', id];
  }).filter(x => x[1]);
  return { items, who, text: items.length ? '' : document.body.innerText.slice(0, 1500) };
})()"#;

const NAVER_JS: &str = r#"(async () => {
  const sleep = t => new Promise(r => setTimeout(r, t));
  const rowSel = 'table.tbl_sns tbody tr.list';
  for (let i = 0; i < 40 && !document.querySelector(rowSel); i++) await sleep(250);
  for (let k = 0; k < 60; k++) {
    const b = document.querySelector('.more_wrap .btn_more');
    if (!b || !b.offsetParent) break;
    const n = document.querySelectorAll(rowSel).length;
    b.click();
    for (let i = 0; i < 20 && document.querySelectorAll(rowSel).length === n; i++) await sleep(200);
    if (document.querySelectorAll(rowSel).length === n) break;
  }
  const items = [...document.querySelectorAll(rowSel)].map(tr => {
    const name = (tr.querySelector('.service_title')?.innerText || tr.querySelector('td.site')?.innerText || '').trim();
    const url = tr.querySelector('a.linksite_url')?.href || '';
    const date = (tr.querySelector('td.date')?.innerText || '').trim();
    return [name, url, date];
  }).filter(x => x[0]);
  const who = (document.querySelector('.gnb_mail_address')?.innerText || (document.body.innerText.match(/[\w.+-]+@naver\.com/) || [''])[0]).trim();
  return { items, who, text: items.length ? '' : document.body.innerText.slice(0, 1500) };
})()"#;

// 결과를 가짜 주소 이동으로 전달, on_navigation 에서 가로챔
fn wrap(js: &str) -> String {
    format!(
        "{js}.then(r => {{ location.href = 'https://{REPORT_HOST}/?d=' + encodeURIComponent(JSON.stringify(r)); }})\
         .catch(e => {{ location.href = 'https://{REPORT_HOST}/?d=' + encodeURIComponent(JSON.stringify({{ items: [], who: '', text: String(e) }})); }});"
    )
}

struct Provider {
    login: String,
    lists: Vec<(String, &'static str)>,
    js: &'static str,
}

fn provider(kind: &str) -> Result<Provider, String> {
    let enc = |s: &str| url::form_urlencoded::byte_serialize(s.as_bytes()).collect::<String>();
    match kind {
        "kakao" => Ok(Provider {
            login: format!("https://accounts.kakao.com/login/?continue={}", enc(&format!("{KAKAO_LIST}open"))),
            lists: vec![(format!("{KAKAO_LIST}open"), "외부"), (format!("{KAKAO_LIST}partner"), "제휴")],
            js: KAKAO_JS,
        }),
        "naver" => Ok(Provider {
            login: format!("https://nid.naver.com/nidlogin.login?url={}", enc(NAVER_LIST)),
            lists: vec![(NAVER_LIST.to_string(), "연결")],
            js: NAVER_JS,
        }),
        _ => Err(format!("모르는 종류: {kind}")),
    }
}

fn needs_login(kind: &str, url: &str) -> bool {
    match kind {
        "kakao" => url.contains("accounts.kakao.com") || !url.contains("apps.kakao.com"),
        _ => url.contains("nidlogin") || url.contains("login.naver"),
    }
}

fn is_done(kind: &str, url: &str) -> bool {
    match kind {
        "kakao" => url.contains("apps.kakao.com/connected"),
        _ => url.contains("user2/help/externalAuth") || url.contains("internalToken/view/tokenList"),
    }
}

fn store_id(id: &str) -> Result<[u8; 16], String> {
    uuid::Uuid::parse_str(id).map(|u| *u.as_bytes()).map_err(|e| e.to_string())
}

const SERVICE: &str = "JoinedSite";

fn cookie_key(id: &str) -> String {
    format!("web-{id}")
}

// 세션 쿠키는 창 닫히면 사라지므로 키체인에 따로 보관
fn save_cookies(w: &WebviewWindow, id: &str) {
    let Ok(list) = w.cookies() else { return };
    let saved: Vec<String> = list.iter().filter(|c| c.expires().is_none()).map(|c| c.to_string()).collect();
    if saved.is_empty() {
        return;
    }
    let Ok(json) = serde_json::to_vec(&saved) else { return };
    let key = cookie_key(id);
    let _ = security_framework::passwords::delete_generic_password(SERVICE, &key);
    let _ = security_framework::passwords::set_generic_password(SERVICE, &key, &json);
}

fn restore_cookies(w: &WebviewWindow, id: &str) {
    let Ok(raw) = security_framework::passwords::get_generic_password(SERVICE, &cookie_key(id)) else { return };
    let Ok(saved) = serde_json::from_slice::<Vec<String>>(&raw) else { return };
    let have: Vec<(String, String)> = w
        .cookies()
        .unwrap_or_default()
        .iter()
        .map(|c| (c.name().to_string(), c.domain().unwrap_or_default().to_string()))
        .collect();
    for s in saved {
        if let Ok(c) = Cookie::parse(s) {
            let k = (c.name().to_string(), c.domain().unwrap_or_default().to_string());
            if !have.contains(&k) {
                let _ = w.set_cookie(c);
            }
        }
    }
}

fn forget_cookies(id: &str) {
    let _ = security_framework::passwords::delete_generic_password(SERVICE, &cookie_key(id));
}

enum Ev {
    Loaded(String),
    Report(String),
    Closed,
}

fn make_window(app: &AppHandle, id: &str, prefix: &str, url: &str, visible: bool, tx: UnboundedSender<Ev>) -> Result<WebviewWindow, String> {
    let label = format!("{prefix}-{}", SEQ.fetch_add(1, Ordering::Relaxed));
    let parsed: url::Url = url.parse().map_err(|e: url::ParseError| e.to_string())?;
    let (t1, t2, t3) = (tx.clone(), tx.clone(), tx);
    let blank = "about:blank".parse().map_err(|e: url::ParseError| e.to_string())?;
    let w = WebviewWindowBuilder::new(app, label, WebviewUrl::External(blank))
        .title("JoinedSite")
        .inner_size(980.0, 760.0)
        .visible(visible)
        .profile_identifier(store_id(id)?)
        .on_page_load(move |_w, p| {
            if let PageLoadEvent::Finished = p.event() {
                if p.url().scheme() == "about" {
                    return;
                }
                let _ = t1.send(Ev::Loaded(p.url().to_string()));
            }
        })
        .on_navigation(move |u| {
            if u.host_str() == Some(REPORT_HOST) {
                let d = u.query_pairs().find(|(k, _)| k == "d").map(|(_, v)| v.into_owned()).unwrap_or_default();
                let _ = t2.send(Ev::Report(d));
                return false;
            }
            true
        })
        .build()
        .map_err(|e| e.to_string())?;
    let _ = w.with_webview(|pw| crate::dialogs::install(pw.inner()));
    w.on_window_event(move |e| {
        if let WindowEvent::Destroyed = e {
            let _ = t3.send(Ev::Closed);
        }
    });
    restore_cookies(&w, id);
    if parsed.scheme() != "about" {
        w.navigate(parsed).map_err(|e| e.to_string())?;
    }
    Ok(w)
}

async fn next_loaded(rx: &mut UnboundedReceiver<Ev>, secs: u64) -> Result<String, String> {
    loop {
        match timeout(Duration::from_secs(secs), rx.recv()).await {
            Ok(Some(Ev::Loaded(u))) => return Ok(u),
            Ok(Some(Ev::Closed)) | Ok(None) => return Err("창이 닫힘".into()),
            Ok(Some(_)) => continue,
            Err(_) => return Err("페이지 로딩 시간 초과".into()),
        }
    }
}

async fn next_report(rx: &mut UnboundedReceiver<Ev>, secs: u64) -> Result<Value, String> {
    loop {
        match timeout(Duration::from_secs(secs), rx.recv()).await {
            Ok(Some(Ev::Report(d))) => return serde_json::from_str(&d).map_err(|e| e.to_string()),
            Ok(Some(Ev::Closed)) | Ok(None) => return Err("창이 닫힘".into()),
            Ok(Some(_)) => continue,
            Err(_) => return Err("목록 읽기 시간 초과".into()),
        }
    }
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct WebResult {
    needs_login: bool,
    items: Vec<Value>,
    who: String,
    debug: String,
}

#[tauri::command]
pub async fn scan_web(app: AppHandle, id: String, kind: String) -> Result<WebResult, String> {
    let p = provider(&kind)?;
    let (tx, mut rx) = unbounded_channel();
    let w = make_window(&app, &id, "scan", &p.lists[0].0, false, tx)?;
    let mut res = WebResult::default();
    let out = async {
        for (i, (url, tag)) in p.lists.iter().enumerate() {
            if i > 0 {
                w.navigate(url.parse().map_err(|e: url::ParseError| e.to_string())?).map_err(|e| e.to_string())?;
            }
            let loaded = next_loaded(&mut rx, 40).await?;
            if needs_login(&kind, &loaded) {
                res.needs_login = true;
                return Ok(());
            }
            save_cookies(&w, &id);
            w.eval(wrap(p.js)).map_err(|e| e.to_string())?;
            let r = next_report(&mut rx, 90).await?;
            if res.who.is_empty() {
                res.who = r["who"].as_str().unwrap_or_default().to_string();
            }
            if let Some(t) = r["text"].as_str().filter(|t| !t.is_empty()) {
                res.debug = t.to_string();
            }
            for it in r["items"].as_array().into_iter().flatten() {
                res.items.push(serde_json::json!([it[0], it[1], tag, it[2]]));
            }
        }
        Ok::<(), String>(())
    }
    .await;
    let _ = w.destroy();
    out.map(|_| res)
}

#[tauri::command]
pub async fn open_login(app: AppHandle, id: String, kind: String) -> Result<bool, String> {
    let p = provider(&kind)?;
    let (tx, mut rx) = unbounded_channel();
    let w = make_window(&app, &id, "login", &p.login, true, tx)?;
    let _ = w.set_focus();
    loop {
        match rx.recv().await {
            Some(Ev::Loaded(u)) if is_done(&kind, &u) => {
                tokio::time::sleep(Duration::from_millis(600)).await;
                save_cookies(&w, &id);
                let _ = w.destroy();
                return Ok(true);
            }
            Some(Ev::Closed) | None => return Ok(false),
            _ => {}
        }
    }
}

// 네이버 목록에서 해당 서비스 행 클릭해 철회 팝업 띄우기
fn naver_focus_js(name: &str) -> String {
    let target = serde_json::to_string(name).unwrap_or_else(|_| "\"\"".into());
    format!(
        r#"(async () => {{
  const target = {target};
  const sleep = t => new Promise(r => setTimeout(r, t));
  const rowSel = 'table.tbl_sns tbody tr.list';
  const find = () => [...document.querySelectorAll(rowSel)].find(tr => (tr.querySelector('.service_title')?.innerText || '').trim() === target);
  for (let i = 0; i < 40 && !document.querySelector(rowSel); i++) await sleep(250);
  let row = find();
  for (let k = 0; !row && k < 60; k++) {{
    const b = document.querySelector('.more_wrap .btn_more');
    if (!b || !b.offsetParent) break;
    const n = document.querySelectorAll(rowSel).length;
    b.click();
    for (let i = 0; i < 20 && document.querySelectorAll(rowSel).length === n; i++) await sleep(200);
    row = find();
  }}
  if (!row) return;
  row.scrollIntoView({{ block: 'center' }});
  row.style.outline = '2px solid #03c75a';
  const el = row.querySelector('.service_title');
  (el?.closest('a,button') || row.querySelector('td.site a, td.site button, span.site') || el)?.click();
}})()"#
    )
}

#[tauri::command]
pub async fn open_in_account(app: AppHandle, id: String, url: String, focus: Option<String>) -> Result<(), String> {
    let (tx, mut rx) = unbounded_channel();
    let w = make_window(&app, &id, "view", &url, true, tx)?;
    let _ = w.set_focus();
    if let Some(name) = focus.filter(|n| !n.is_empty()) {
        tauri::async_runtime::spawn(async move {
            if let Ok(u) = next_loaded(&mut rx, 30).await {
                if u.contains("internalToken/view/tokenList") || u.contains("externalAuth") {
                    let _ = w.eval(naver_focus_js(&name));
                }
            }
        });
    }
    Ok(())
}

#[tauri::command]
pub async fn clear_session(app: AppHandle, id: String) -> Result<(), String> {
    let (tx, mut rx) = unbounded_channel();
    let w = make_window(&app, &id, "clear", "about:blank", false, tx)?;
    let _ = timeout(Duration::from_secs(2), rx.recv()).await;
    let _ = w.clear_all_browsing_data();
    forget_cookies(&id);
    let _ = w.destroy();
    Ok(())
}
