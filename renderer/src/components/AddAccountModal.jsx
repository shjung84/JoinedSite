import { useState } from 'react';
import { KIND_LABEL, MAIL_PROVIDERS, api } from '../lib.js';

const TAB_LABEL = { email: '메일', kakao: '카카오 간편로그인', naver: '네이버 간편로그인' };

const Ext = ({ href, children }) => <a onClick={() => api.open({ url: href })}>{children}</a>;

export default function AddAccountModal({ onClose }) {
  const [kind, setKind] = useState('email');
  const [providerId, setProviderId] = useState('gmail');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [host, setHost] = useState('');
  const [err, setErr] = useState('');
  const p = MAIL_PROVIDERS.find(x => x.id === providerId);

  // 아이디만 입력 시 도메인 보충
  const fullEmail = () => {
    const v = email.trim();
    return v && !v.includes('@') && p.domain ? `${v}@${p.domain}` : v;
  };

  const submit = async () => {
    if (kind === 'email') {
      const addr = fullEmail();
      const pw = password.replace(/\s/g, '');
      const server = (p.host || host).trim();
      if (!addr.includes('@')) return setErr('이메일 주소 필요');
      if (!pw) return setErr(`${p.pw} 필요`);
      if (!server) return setErr('IMAP 서버 주소 필요');
      onClose();
      await api.addAccount({ kind, provider: p.id, email: addr, password: pw, host: server });
    } else {
      onClose();
      await api.addAccount({ kind });
    }
  };

  return (
    <>
      <h3>계정 추가</h3>
      <div className="tabs">
        {['email', 'kakao', 'naver'].map(k => (
          <button key={k} className={k === kind ? 'on' : ''} onClick={() => { setKind(k); setErr(''); }}>{TAB_LABEL[k]}</button>
        ))}
      </div>

      {kind === 'email' ? (
        <>
          <label>메일 종류</label>
          <select value={providerId} onChange={e => { setProviderId(e.target.value); setErr(''); }}>
            {MAIL_PROVIDERS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>

          {p.steps.length > 0 && (
            <ol className="steps">
              {p.steps.map(([t, url]) => <li key={t}><Ext href={url}>{t}</Ext></li>)}
            </ol>
          )}

          <label>이메일 주소</label>
          <input
            autoFocus
            placeholder={p.domain ? `아이디@${p.domain}` : 'name@example.com'}
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
          <label>{p.pw}</label>
          <input type="password" placeholder={p.pwHint} value={password} onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === 'Enter' && submit()} />
          {!p.host && (
            <>
              <label>IMAP 서버</label>
              <input placeholder="imap.example.com" value={host} onChange={e => setHost(e.target.value)} />
            </>
          )}
          <div className="help">비밀번호는 macOS 키체인으로 암호화해서 이 맥에만 저장</div>
        </>
      ) : (
        <>
          <div className="help">
            {KIND_LABEL[kind]} 로그인 버튼으로 가입한 사이트 목록을 읽어옴.<br />
            계속을 누르면 {KIND_LABEL[kind]} 로그인 창이 뜸. 로그인하면 창이 자동으로 닫힘. 스캔은 계정 ↻ 버튼으로.<br />
            로그인 상태는 이 앱 안에만 저장되고 계정마다 따로 관리됨.
          </div>
        </>
      )}

      <div className="err-text">{err}</div>
      <div className="row">
        <button className="ghost" onClick={onClose}>취소</button>
        <button className="primary" onClick={submit}>계속</button>
      </div>
    </>
  );
}
