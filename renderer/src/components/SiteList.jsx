import { useMemo, useState } from 'react';
import { CATS, KIND_LABEL, api, filterTitle, hidden, isMaybe, kept, matchFilter } from '../lib.js';

export default function SiteList({ snap, filter, setMark, onManual, onAccountMenu }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [sure, setSure] = useState('');
  const accId = filter.startsWith('acc:') ? filter.slice(4) : null;
  const acc = accId && snap.accounts.find(a => a.id === accId);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return snap.rows
      .filter(r => matchFilter(r, filter))
      .filter(r => !needle || `${r.name} ${r.domain}`.toLowerCase().includes(needle))
      .filter(r => !cat || r.category === cat)
      .filter(r => !sure || (sure === 'maybe') === isMaybe(r))
      .sort((a, b) => (b.cand ? 1 : 0) - (a.cand ? 1 : 0) || (isMaybe(a) ? 1 : 0) - (isMaybe(b) ? 1 : 0) || a.name.localeCompare(b.name, 'ko'));
  }, [snap.rows, filter, q, cat, sure]);

  return (
    <section className="view">
      <header className="list-head">
        <div className="title">
          {acc && (
            <button
              className={'refresh' + (acc.running ? ' busy' : '')}
              title={acc.running ? '스캔 중' : '이 계정 다시 스캔'}
              disabled={acc.running}
              onClick={() => api.scan(acc.id)}
            ><span className="ico">↻</span></button>
          )}
          <h2>{filterTitle(filter, snap.accounts)}</h2>
        </div>
        <div className="ctrls">
          <input id="q" placeholder="검색" value={q} onChange={e => setQ(e.target.value)} />
          <select value={cat} onChange={e => setCat(e.target.value)}>
            <option value="">카테고리 전체</option>
            {CATS.map(c => <option key={c}>{c}</option>)}
          </select>
          {filter !== 'maybe' && (
            <select value={sure} onChange={e => setSure(e.target.value)}>
              <option value="">확실·애매 전체</option>
              <option value="sure">확실만</option>
              <option value="maybe">애매만</option>
            </select>
          )}
          {acc && <button className="ghost" onClick={() => onAccountMenu(acc.id)}>계정 설정</button>}
          <button className="ghost" onClick={onManual}>＋ 직접 추가</button>
        </div>
      </header>

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th className="star" /><th className="hide" /><th>서비스</th><th>계정</th><th className="cat">카테고리</th><th>비고</th><th /></tr>
          </thead>
          <tbody>
            {rows.map(r => <Row key={r.id} r={r} accounts={snap.accounts} setMark={setMark} />)}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="empty">
            {acc?.debug ? (
              <>항목을 못 찾음. 계정 설정 → 페이지 열기로 확인<pre className="debug">{acc.debug}</pre></>
            ) : '항목 없음'}
          </div>
        )}
      </div>
    </section>
  );
}

function Row({ r, accounts, setMark }) {
  const open = (url, focus) => api.open({ url, accountId: r.accountId, focus });
  const acc = accounts.find(a => a.id === r.accountId);
  const leaveSearch = 'https://www.google.com/search?q=' + encodeURIComponent(`${r.domain || r.name} 회원탈퇴`);
  const main = r.source === 'email' ? leaveSearch : r.manage || r.link;
  const site = r.source === 'email' ? (r.domain ? r.link : '') : r.site || '';

  return (
    <tr>
      <td className="star">
        <button
          className={'star-btn' + (kept(r) ? ' on' : '')}
          title={kept(r) ? '유지 해제' : '유지'}
          onClick={() => setMark(r.id, { status: kept(r) ? 'none' : 'keep' })}
        >{kept(r) ? '★' : '☆'}</button>
      </td>
      <td className="hide">
        <button
          className={'hide-btn' + (hidden(r) ? ' on' : '')}
          title={hidden(r) ? '숨김 해제' : '숨김 (목록·개수·정리 후보에서 뺌)'}
          onClick={() => setMark(r.id, { status: hidden(r) ? 'none' : 'hide' })}
        >{hidden(r) ? '↩' : '✕'}</button>
      </td>
      <td className="name">
        <a onClick={() => open(main, r.source === 'naver' && main === r.manage ? r.name : '')} title={r.source === 'email' ? '탈퇴 방법 검색' : ''}>{r.name}</a>
        {isMaybe(r) && <span className="chip maybe" title="가입 메일은 없고 광고·안내 메일만 받은 곳">애매</span>}
        {r.domain && <small>{r.domain}</small>}
      </td>
      <td>
        <span className="chip">{KIND_LABEL[r.source]}{r.source !== 'manual' && ` · ${acc?.who || r.accountLabel}`}</span>
      </td>
      <td className="cat">{r.category}</td>
      <td>
        {r.cand
          ? <span className={'chip ' + r.cand.flag}>{r.cand.why}</span>
          : <small style={{ color: 'var(--sub)' }}>{r.date && r.source === 'email' ? r.date.slice(0, 10) + ' ' : ''}{(r.note || '').slice(0, 40)}</small>}
      </td>
      <td style={{ whiteSpace: 'nowrap' }}>
        {site && <a onClick={() => open(site)}>사이트연결</a>}
        {r.source === 'manual' && <a onClick={() => api.removeManual(r.key)}>삭제</a>}
      </td>
    </tr>
  );
}
