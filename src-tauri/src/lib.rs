mod dialogs;
mod imap;
mod web;

use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager};

const SERVICE: &str = "JoinedSite";

fn e2s<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

fn data_file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(e2s)?;
    fs::create_dir_all(&dir).map_err(e2s)?;
    Ok(dir.join("data.json"))
}

#[tauri::command]
fn load_data(app: AppHandle) -> Result<Value, String> {
    let path = data_file(&app)?;
    Ok(fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!({})))
}

#[tauri::command]
fn save_data(app: AppHandle, data: Value) -> Result<(), String> {
    let path = data_file(&app)?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(&data).map_err(e2s)?).map_err(e2s)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600));
    }
    fs::rename(tmp, path).map_err(e2s)
}

#[tauri::command]
fn set_secret(id: String, value: String) -> Result<(), String> {
    let _ = security_framework::passwords::delete_generic_password(SERVICE, &id);
    security_framework::passwords::set_generic_password(SERVICE, &id, value.as_bytes()).map_err(e2s)
}

#[tauri::command]
fn delete_secret(id: String) {
    let _ = security_framework::passwords::delete_generic_password(SERVICE, &id);
}

#[tauri::command]
fn has_secret(id: String) -> bool {
    security_framework::passwords::get_generic_password(SERVICE, &id).is_ok()
}

#[tauri::command]
async fn scan_mail(app: AppHandle, id: String, email: String, host: String) -> Result<Value, String> {
    let pw = security_framework::passwords::get_generic_password(SERVICE, &id).map_err(|_| "비밀번호 없음".to_string())?;
    let pw = String::from_utf8(pw).map_err(e2s)?;
    tauri::async_runtime::spawn_blocking(move || {
        let progress = |msg: &str| {
            let _ = app.emit("progress", json!({ "id": id, "msg": msg }));
        };
        imap::scan(&host, &email, &pw, &progress).map(|(msgs, debug)| json!({ "msgs": msgs, "debug": debug }))
    })
    .await
    .map_err(e2s)?
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            load_data,
            save_data,
            set_secret,
            delete_secret,
            has_secret,
            scan_mail,
            web::scan_web,
            web::open_login,
            web::open_in_account,
            web::clear_session
        ])
        .run(tauri::generate_context!())
        .expect("앱 실행 실패");
}
