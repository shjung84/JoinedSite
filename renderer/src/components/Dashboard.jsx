import { CAND_LABEL, CATS, KIND_LABEL, ago, isCand, kept, visible } from '../lib.js';

export default function Dashboard({ snap, progress, go }) {
  const { accounts } = snap;
  const rows = visible(snap.rows);
  const running = accounts.filter(a => a.running);
  const bySrc = k => rows.filter(r => r.source === k).length;
  const cats = CATS.map(c => [c, rows.filter(r => r.category === c).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const mx = cats[0]?.[1] || 1;
  const cand = rows.filter(isCand);
  const flags = Object.entries(CAND_LABEL).map(([k, t]) => [k, t, cand.filter(r => r.cand.flag === k).length]).filter(([, , n]) => n);
  const fmx = Math.max(1, ...flags.map(([, , n]) => n));
  const last = accounts.map(a => a.lastScan).filter(Boolean).sort().pop();

  const stats = [
    ['all', rows.length, '전체'],
    ['src:email', bySrc('email'), '메일'],
    ['src:kakao', bySrc('kakao'), '카카오'],
    ['src:naver', bySrc('naver'), '네이버'],
    ['cand', cand.length, '정리 후보'],
    ['keep', rows.filter(kept).length, '유지']
  ];

  return (
    <section className="view">
      <div className="hero">
        <div>
          <h1>가입한 사이트 {rows.length}개</h1>
          <p>
            {running.length
              ? running.map(a => `${KIND_LABEL[a.kind]} ${a.who || a.label}: ${progress[a.id] || ''}`).join(' · ')
              : last
                ? `마지막 스캔 ${ago(last)} · 계정 ${accounts.length}개`
                : '계정을 추가하고 왼쪽 계정 ↻ 버튼으로 스캔'}
          </p>
        </div>
      </div>

      {accounts.length === 0 && (
        <div className="onboard">
          <b>시작하기</b><br />
          왼쪽 <b>계정 ＋</b> 에서 추가<br />
          · 메일: Gmail·네이버·다음 등 IMAP 메일. 가입·인증 메일에서 사이트 추출<br />
          · 카카오: 카카오 로그인으로 연결된 서비스<br />
          · 네이버: 네이버 아이디로 로그인 연결 서비스<br />
          로그인 정보와 데이터는 이 맥 안에만 저장됨
        </div>
      )}

      <div className="stats">
        {stats.map(([f, n, t]) => (
          <div key={f} className="stat" onClick={() => go('list', f)}><b>{n}</b><span>{t}</span></div>
        ))}
      </div>

      <div className="panels">
        <div className="panel">
          <h3>카테고리</h3>
          {cats.length === 0 && <div className="empty">데이터 없음</div>}
          {cats.map(([c, n]) => (
            <div key={c} className="bar" onClick={() => go('list', 'cat:' + c)}>
              <span>{c}</span><i style={{ width: `${(n / mx) * 100}%` }} /><em>{n}</em>
            </div>
          ))}
        </div>
        <div className="panel">
          <h3>정리 후보 {cand.length}</h3>
          {flags.length === 0 && <div className="empty">후보 없음</div>}
          {flags.map(([k, t, n]) => (
            <div key={k} className="bar" onClick={() => go('list', 'flag:' + k)}>
              <span>{t}</span><i style={{ width: `${(n / fmx) * 100}%` }} /><em>{n}</em>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
