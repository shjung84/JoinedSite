import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { openUrl } from '@tauri-apps/plugin-opener';
import { categorize, candidate } from './categorize.js';
import { hostFor as presetHost, groupMessages } from './mail-group.js';

let data = { accounts: [], records: {}, marks: {}, manual: [] };
const running = new Set();
const changedFns = new Set();
const progressFns = new Set();

const ready = (async () => {
  data = { ...data, ...(await invoke('load_data')) };
  listen('progress', e => progressFns.forEach(fn => fn(e.payload)));
})();

const save = () => invoke('save_data', { data });
const emit = () => { const s = build(); changedFns.forEach(fn => fn(s)); };
const errText = e => String(e?.message ?? e);

function build() {
  const rows = [];
  for (const acc of data.accounts) {
    for (const r of data.records[acc.id] || []) {
      const id = acc.id + '|' + r.key;
      const category = r.category || categorize(r.name, r.domain);
      const cand = candidate({ ...r, category });
      rows.push({
        ...r,
        id,
        accountId: acc.id,
        source: acc.kind,
        accountLabel: acc.label,
        category,
        // 애매 메일은 가입 여부 불확실 → 오래됨 판정 제외
        cand: acc.kind === 'email' && r.sure === false && cand?.flag === 'old' ? null : cand,
        mark: data.marks[id] || { status: 'none' }
      });
    }
  }
  for (const m of data.manual) {
    const id = 'manual|' + m.id;
    rows.push({
      key: m.id, id, name: m.name, domain: '', link: m.url, manage: m.url,
      accountId: 'manual', source: 'manual', accountLabel: '직접 추가',
      category: m.category || categorize(m.name, m.url), note: '', cand: null,
      mark: data.marks[id] || { status: 'none' }
    });
  }
  const shown = id => rows.filter(r => r.accountId === id && r.mark.status !== 'hide').length;
  const accounts = data.accounts.map(a => ({ ...a, running: running.has(a.id), count: shown(a.id) }));
  return { accounts, rows };
}

const PW_NAME = { gmail: '앱 비밀번호', icloud: '앱 암호' };

function humanError(m, acc) {
  const pw = PW_NAME[acc?.provider] || '비밀번호';
  if (/Application-specific password required/i.test(m)) return '일반 비밀번호는 안 됨. 구글 앱 비밀번호를 만들어서 다시 입력 필요';
  if (/Web login required|Please log in via your web browser/i.test(m)) return '보안 확인 필요. 웹메일에 한 번 로그인해서 확인한 뒤 다시 시도';
  if (/IMAP (access|use) (is )?disabled|not enabled|IMAP.*(사용|허용)/i.test(m)) return 'IMAP 사용이 꺼져 있음. 메일 환경설정에서 IMAP 켜기 필요';
  if (/AUTHENTICATIONFAILED|Invalid credentials|LOGIN failed|authentication|auth/i.test(m)) return `로그인 실패. 이메일·${pw}와 IMAP 사용 설정 확인 필요`;
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|TLS/.test(m)) return '메일 서버 연결 실패. IMAP 서버 주소와 인터넷 연결 확인 필요';
  return m.slice(0, 200);
}

function naverDate(t) {
  const m = (t || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString() : null;
}

function webRecord(kind, [name, key, tag, extra]) {
  if (kind === 'kakao') {
    const url = `https://apps.kakao.com/connected/app/${key}?lang=ko`;
    return { key: `kakao:${key}`, name, domain: '', link: url, manage: url, inAccount: true, note: `카카오 ${tag}`, date: null };
  }
  const url = 'https://nid.naver.com/internalToken/view/tokenList/pc/ko';
  let domain = '';
  try { domain = key ? new URL(key).hostname.replace(/^www\./, '') : ''; } catch {}
  const date = naverDate(extra);
  return {
    key: `naver:${name}`, name, domain, link: url, manage: url, site: key || '', inAccount: true,
    note: date ? `최근 이용 ${date.slice(0, 10)}` : '네이버 아이디로 로그인', date
  };
}

async function scanAccount(id) {
  await ready;
  const acc = data.accounts.find(a => a.id === id);
  if (!acc || running.has(id)) return;
  running.add(id);
  progressFns.forEach(fn => fn({ id, msg: '시작' }));
  emit();
  try {
    let records;
    if (acc.kind === 'email') {
      const r = await invoke('scan_mail', { id, email: acc.email, host: acc.host });
      records = groupMessages(r.msgs, acc.email);
      acc.debug = r.debug || '';
    } else {
      progressFns.forEach(fn => fn({ id, msg: '목록 읽는 중' }));
      const r = await invoke('scan_web', { id, kind: acc.kind });
      if (r.needsLogin) {
        acc.state = 'login';
        acc.lastError = '로그인 필요';
        return;
      }
      records = r.items.map(it => webRecord(acc.kind, it));
      if (r.who && !acc.who) acc.who = r.who;
      acc.debug = r.debug || '';
    }
    data.records[id] = records;
    acc.state = 'ok';
    acc.lastError = records.length ? '' : (acc.kind === 'naver' ? '항목을 못 찾음. 페이지 열기로 확인 필요' : '');
    acc.lastScan = new Date().toISOString();
  } catch (e) {
    acc.state = 'error';
    acc.lastError = humanError(errText(e), acc);
  } finally {
    running.delete(id);
    await save();
    emit();
  }
}

async function scanAll() {
  await ready;
  const mail = data.accounts.filter(a => a.kind === 'email').map(a => scanAccount(a.id));
  for (const a of data.accounts.filter(a => a.kind !== 'email')) await scanAccount(a.id);
  await Promise.all(mail);
}

export async function snapshot() {
  await ready;
  return build();
}

export const hostFor = async email => presetHost(email);

export async function addAccount({ kind, provider, email, host, password, label }) {
  await ready;
  const id = crypto.randomUUID();
  const acc = { id, kind, label: label || email || (kind === 'kakao' ? '카카오' : '네이버'), state: 'new' };
  if (kind === 'email') {
    acc.provider = provider || 'custom';
    acc.email = email.trim();
    acc.host = (host || presetHost(email)).trim();
    await invoke('set_secret', { id, value: password });
  }
  data.accounts.push(acc);
  await save();
  emit();
  if (kind !== 'email') {
    const ok = await invoke('open_login', { id, kind });
    acc.state = ok ? 'ok' : 'login';
    if (!ok) acc.lastError = '로그인 필요';
    await save();
    emit();
  }
  return id;
}

export async function updatePassword({ id, password }) {
  await invoke('set_secret', { id, value: password });
  const acc = data.accounts.find(a => a.id === id);
  if (acc) { acc.state = 'ok'; acc.lastError = ''; }
  await save();
  emit();
}

export async function login(id) {
  const acc = data.accounts.find(a => a.id === id);
  if (!acc) return;
  const ok = await invoke('open_login', { id, kind: acc.kind });
  acc.state = ok ? 'ok' : 'login';
  acc.lastError = ok ? '' : '로그인 필요';
  await save();
  emit();
}

export async function removeAccount(id) {
  const acc = data.accounts.find(a => a.id === id);
  if (!acc) return;
  if (acc.kind === 'email') await invoke('delete_secret', { id });
  else await invoke('clear_session', { id }).catch(() => {});
  data.accounts = data.accounts.filter(a => a.id !== id);
  delete data.records[id];
  for (const k of Object.keys(data.marks)) if (k.startsWith(id + '|')) delete data.marks[k];
  await save();
  emit();
}

export const scan = id => (id ? scanAccount(id) : scanAll());

export async function setMark({ id, status }) {
  data.marks[id] = { status, updated: new Date().toISOString() };
  await save();
  emit();
}

export async function addManual({ name, url, category }) {
  if (url && !/^https?:\/\//.test(url)) url = 'https://' + url;
  data.manual.push({ id: crypto.randomUUID(), name, url: url || '', category });
  await save();
  emit();
}

export async function removeManual(id) {
  data.manual = data.manual.filter(m => m.id !== id);
  delete data.marks['manual|' + id];
  await save();
  emit();
}

export async function open({ url, accountId, focus }) {
  const acc = data.accounts.find(a => a.id === accountId);
  if (acc && acc.kind !== 'email') return invoke('open_in_account', { id: acc.id, url, focus: focus || null });
  if (/^https?:\/\//.test(url)) return openUrl(url);
}

export const onChanged = fn => changedFns.add(fn);
export const onProgress = fn => progressFns.add(fn);
