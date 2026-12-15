// 웹 창의 alert·confirm 처리 (wry 미구현이라 확인창이 바로 취소됨)
use block2::Block;
use objc2::runtime::{AnyClass, AnyObject, Bool, Sel};
use objc2::{msg_send, sel, MainThreadMarker};
use objc2_app_kit::{NSAlert, NSAlertFirstButtonReturn};
use objc2_foundation::NSString;
use std::ffi::c_void;
use std::sync::Once;

static ONCE: Once = Once::new();

// 페이지 메시지로 네이티브 알림창 표시, 확인 여부 반환
fn ask(message: *mut NSString, cancel: bool) -> bool {
    let Some(mtm) = MainThreadMarker::new() else { return false };
    let text = unsafe { message.as_ref() }.map(|m| m.to_string()).unwrap_or_default();
    let alert = NSAlert::new(mtm);
    alert.setMessageText(&NSString::from_str(&text));
    alert.addButtonWithTitle(&NSString::from_str("확인"));
    if cancel {
        alert.addButtonWithTitle(&NSString::from_str("취소"));
    }
    alert.runModal() == NSAlertFirstButtonReturn
}

unsafe extern "C-unwind" fn confirm_panel(
    _this: *mut AnyObject,
    _cmd: Sel,
    _webview: *mut AnyObject,
    message: *mut NSString,
    _frame: *mut AnyObject,
    handler: *mut Block<dyn Fn(Bool)>,
) {
    let ok = ask(message, true);
    if let Some(h) = handler.as_ref() {
        h.call((Bool::new(ok),));
    }
}

unsafe extern "C-unwind" fn alert_panel(
    _this: *mut AnyObject,
    _cmd: Sel,
    _webview: *mut AnyObject,
    message: *mut NSString,
    _frame: *mut AnyObject,
    handler: *mut Block<dyn Fn()>,
) {
    ask(message, false);
    if let Some(h) = handler.as_ref() {
        h.call(());
    }
}

// WKWebView 의 UI 델리게이트 클래스에 대화상자 메서드 추가 (최초 1회)
pub fn install(webview: *mut c_void) {
    let wv = webview as *mut AnyObject;
    if wv.is_null() {
        return;
    }
    ONCE.call_once(|| unsafe {
        let delegate: *mut AnyObject = msg_send![wv, UIDelegate];
        let Some(d) = delegate.as_ref() else { return };
        let cls = d.class() as *const AnyClass as *mut AnyClass;
        let types = c"v@:@@@@?".as_ptr();
        objc2::ffi::class_addMethod(
            cls,
            sel!(webView:runJavaScriptConfirmPanelWithMessage:initiatedByFrame:completionHandler:),
            std::mem::transmute::<*const (), objc2::runtime::Imp>(confirm_panel as *const ()),
            types,
        );
        objc2::ffi::class_addMethod(
            cls,
            sel!(webView:runJavaScriptAlertPanelWithMessage:initiatedByFrame:completionHandler:),
            std::mem::transmute::<*const (), objc2::runtime::Imp>(alert_panel as *const ()),
            types,
        );
    });
}
