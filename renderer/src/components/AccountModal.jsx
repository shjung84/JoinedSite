import { useState } from 'react';
import { LIST_URL, accName, ago, api, providerOf } from '../lib.js';

export default function AccountModal({ account: a, onClose }) {
  const [password, setPassword] = useState('');
  const web = a.kind !== 'email';
  const p = !web && providerOf(a);
  const run = fn => () => { onClose(); fn(); };

  const remove = () => {
    if (confirm('이 계정과 스캔 결과·상태를 앱에서 지움. 실제 사이트 계정은 그대로임')) run(() => api.removeAccount(a.id))();
  };
  const savePw = () => {
    const pw = password.replace(/\s/g, "");
    if (pw) run(() => api.updatePassword({ id: a.id, password: pw }))();
  };

  return (
    <>
      <h3>{accName(a)}</h3>
      <div className="help">
        {a.lastScan ? '마지막 스캔 ' + ago(a.lastScan) : '스캔 전'}
        {a.lastError && <><br /><span style={{ color: 'var(--warn)' }}>{a.lastError}</span></>}
      </div>
      {p && a.lastError && p.steps.length > 0 && (
        <ol className="steps">
          {p.steps.map(([t, url]) => <li key={t}><a onClick={() => api.open({ url })}>{t}</a></li>)}
        </ol>
      )}
      {p && (
        <>
          <label>{p.pw} 다시 입력</label>
          <input type="password" placeholder={p.pwHint} value={password} onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === 'Enter' && savePw()} />
        </>
      )}
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="danger" onClick={remove}>계정 삭제</button>
        <span style={{ display: 'flex', gap: 8 }}>
          {web ? (
            <>
              <button className="ghost" onClick={run(() => api.login(a.id))}>다시 로그인</button>
              <button className="ghost" onClick={() => api.open({ accountId: a.id, url: LIST_URL[a.kind] })}>페이지 열기</button>
            </>
          ) : (
            <button className="ghost" onClick={savePw}>비밀번호 저장</button>
          )}
          <button className="primary" onClick={run(() => api.scan(a.id))}>스캔</button>
        </span>
      </div>
    </>
  );
}
