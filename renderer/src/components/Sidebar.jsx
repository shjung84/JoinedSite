import { useState } from 'react';
import { CATS, accName, api, hidden, isCand, isMaybe, kept, visible } from '../lib.js';

export default function Sidebar({ snap, view, progress, go, onAddAccount, onAccountMenu }) {
  const { accounts } = snap;
  const rows = visible(snap.rows);
  const hiddenCnt = snap.rows.filter(hidden).length;
  const nav = [
    ['dash', 'all', '◉', '대시보드', ''],
    ['list', 'all', '☰', '전체 사이트', rows.length],
    ['list', 'cand', '⚑', '정리 후보', rows.filter(isCand).length],
    ['list', 'keep', '★', '유지', rows.filter(kept).length],
    ['list', 'maybe', '?', '애매', rows.filter(isMaybe).length],
    ...(hiddenCnt ? [['list', 'hidden', '⊘', '숨김', hiddenCnt]] : [])
  ];
  const cats = CATS.map(c => [c, rows.filter(r => r.category === c).length]).filter(([, n]) => n);
  const [open, setOpen] = useState(() => localStorage.getItem('accOpen') !== '0');
  const toggle = () => setOpen(v => { localStorage.setItem('accOpen', v ? '0' : '1'); return !v; });
  const scanning = accounts.some(a => a.running);
  const on = (m, f) => view.mode === m && (m === 'dash' || view.filter === f);

  return (
    <aside id="side">
      <div className="drag" data-tauri-drag-region />
      <div className="brand"><span className="logo">◎</span> JoinedSite</div>
      <div className="sec-title toggle" onClick={toggle}>
        <span><span className={'chev' + (open ? ' open' : '')}>›</span> 계정 <span className="sec-cnt">{accounts.length}</span></span>
        <span className="sec-btns">
          <button
            className={'mini' + (scanning ? ' busy' : '')}
            title="전체 스캔"
            disabled={!accounts.length || scanning}
            onClick={e => { e.stopPropagation(); api.scan(); }}
          ><span className="ico">↻</span></button>
          <button className="mini" title="계정 추가" onClick={e => { e.stopPropagation(); onAddAccount(); }}>＋</button>
        </span>
      </div>
      <div id="accList" className={open ? '' : 'hidden'}>
        {accounts.length === 0 && (
          <button className="acc" onClick={onAddAccount}>
            <span className="msg">＋ 를 눌러 메일·카카오·네이버 계정 추가</span>
          </button>
        )}
        {accounts.map(a => {
          const broken = !a.running && (a.state === 'login' || a.state === 'error');
          const msg = a.running ? progress[a.id] || '스캔 중' : a.lastError || (a.lastScan ? '' : '스캔 전');
          return (
            <button
              key={a.id}
              className={'acc' + (view.mode === 'list' && view.filter === 'acc:' + a.id ? ' on' : '')}
              onClick={() => (broken ? onAccountMenu(a.id) : go('list', 'acc:' + a.id))}
              onContextMenu={e => { e.preventDefault(); onAccountMenu(a.id); }}
            >
              <span className={'dot ' + (a.running ? 'run' : a.state)} />
              <span className="nm">{accName(a)}</span>
              <span className="cnt">{a.count}</span>
              {msg && <span className={'msg' + (a.lastError && !a.running ? ' err' : '')}>{msg}</span>}
            </button>
          );
        })}
      </div>
      <nav id="nav">
        {nav.map(([m, f, ic, t, n]) => (
          <button key={t} className={on(m, f) ? 'on' : ''} onClick={() => go(m, f)}>
            {ic} {t}<span className="cnt">{n}</span>
          </button>
        ))}
        {cats.length > 0 && <div className="nav-sub">카테고리</div>}
        {cats.map(([c, n]) => (
          <button key={c} className={on('list', 'cat:' + c) ? 'on' : ''} onClick={() => go('list', 'cat:' + c)}>
            {c}<span className="cnt">{n}</span>
          </button>
        ))}
      </nav>
    </aside>
  );
}
