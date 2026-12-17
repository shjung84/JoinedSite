const PRESETS = {
  'gmail.com': 'imap.gmail.com',
  'googlemail.com': 'imap.gmail.com',
  'naver.com': 'imap.naver.com',
  'daum.net': 'imap.daum.net',
  'hanmail.net': 'imap.daum.net',
  'kakao.com': 'imap.kakao.com',
  'icloud.com': 'imap.mail.me.com',
  'me.com': 'imap.mail.me.com',
  'outlook.com': 'outlook.office365.com',
  'hotmail.com': 'outlook.office365.com',
  'nate.com': 'imap.nate.com',
  'empas.com': 'imap.nate.com'
};

const hostFor = email => PRESETS[(email.split('@')[1] || '').toLowerCase()] || '';


const FREE_MAIL = new Set(['gmail.com', 'googlemail.com', 'naver.com', 'hanmail.net', 'daum.net', 'kakao.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'me.com', 'nate.com', 'yahoo.com']);
const SHARED = new Set(['cafe24shop.com', 'cafe24.com', 'godo.co.kr', 'makeshop.co.kr', 'imweb.me', 'sixshop.com', 'stibee.com', 'mailchimpapp.com', 'sendgrid.net', 'amazonses.com']);
// 결제대행사 등 가입 사이트가 아닌 발신자
const SKIP = new Set(['google.com', 'accounts.google.com', 'kcp.co.kr', 'nicepg.co.kr', 'easypay.co.kr', 'inicis.com', 'kginicis.com', 'tosspayments.com', 'danal.co.kr', 'ksnet.co.kr', 'settlebank.co.kr', 'kicc.co.kr']);

// 같은 회사 도메인 묶음: [대표 도메인, 표시 이름, 같은 회사 도메인...]
const SAME_COMPANY = [
  ['accor.com', 'Accor (ALL)', 'all.com', 'accorhotels.com'],
  ['marriott.com', 'Marriott Bonvoy', 'marriottbonvoy.com', 'email-marriott.com'],
  ['hilton.com', 'Hilton', 'hiltonhonors.com'],
  ['ihg.com', 'IHG', 'ihgrewardsclub.com'],
  ['hyatt.com', 'Hyatt', 'worldofhyatt.com'],
  ['expedia.com', 'Expedia', 'expediamail.com'],
  ['trip.com', 'Trip.com', 'ctrip.com'],
  ['coupang.com', '쿠팡', 'coupangeats.com', 'coupangplay.com'],
  ['uber.com', 'Uber', 'ubereats.com'],
  ['facebook.com', 'Facebook', 'facebookmail.com'],
  ['x.com', 'X (Twitter)', 'twitter.com'],
  ['discord.com', 'Discord', 'discordapp.com'],
  ['steampowered.com', 'Steam', 'steamcommunity.com'],
  ['epicgames.com', 'Epic Games', 'unrealengine.com'],
  ['riotgames.com', 'Riot Games', 'leagueoflegends.com'],
  ['nexon.com', '넥슨', 'nexon.co.kr'],
  ['netmarble.com', '넷마블', 'netmarble.net'],
  ['nc.com', 'NC', 'ncsoft.com', 'plaync.com']
];
const ALIAS = new Map(SAME_COMPANY.flatMap(([main, , ...rest]) => rest.map(d => [d, main])));
const BRAND = new Map(SAME_COMPANY.map(([main, name]) => [main, name]));

function registrable(host) {
  const p = host.toLowerCase().split('.');
  if (p.length <= 2) return p.join('.');
  const sld = p[p.length - 2];
  if (p[p.length - 1].length === 2 && ['co', 'or', 'go', 'ne', 'ac', 'com', 'net', 'org', 're'].includes(sld)) return p.slice(-3).join('.');
  return p.slice(-2).join('.');
}

// 제목에 있으면 가입 확실로 보는 단어
const SURE_WORDS = [
  '가입', '환영', '회원', '인증', '계정', '비밀번호', '반갑습니다', '등록', '로그인', '아이디', '본인확인', '멤버십', '휴면',
  '개인정보', '이용약관', '약관 변경', '약관 개정', '주문', '결제', '영수증', '배송', '구매', '예약', '포인트 소멸', '탈퇴',
  'welcome', 'verify', 'verification', 'confirm', 'sign up', 'signup', 'signed up', 'account', 'password', 'activate',
  'registration', 'registered', 'joining', 'get started', 'sign in', 'log in', 'login', 'new device', 'security alert',
  'membership', 'terms of service', 'privacy policy', 'receipt', 'order', 'invoice', 'payment', 'purchase', 'booking',
  'reservation', 'your subscription'
].map(w => w.toLowerCase());

const AD = /^\s*[\[(（]\s*광고\s*[\])）]/;
// 입점·제휴 같은 영업 메일
const PITCH = /입점|제휴\s?(제안|문의)|협업\s?(제안|문의)|광고\s?(제안|문의)|마케팅\s?제안|제안\s?드립|partnership|collaboration|sponsorship/i;
// 가입 증거가 아닌 직함 호칭
const TITLE_NIM = /(운영자|담당자|대표|관리자|사장|원장|매니저|팀장|실장|이사|선생|교수|작가|크리에이터|블로거|유튜버)\s?님/g;

const isAd = subject => AD.test(subject || '') || PITCH.test(subject || '');

// 광고·영업 메일은 제외, 나머지는 가입 단어나 이름 호칭(OO님) 있으면 확실
const isSure = subject => {
  const s = (subject || '').toLowerCase();
  if (!s || isAd(s)) return false;
  return SURE_WORDS.some(w => s.includes(w)) || /\S\s?님/.test(s.replace(TITLE_NIM, ''));
};

// 발신자 기준으로 사이트 묶기
function groupMessages(msgs, self) {
  const groups = new Map();
  for (const m of msgs) {
    const addr = (m.from?.address || '').toLowerCase();
    if (!addr || addr === self.toLowerCase()) continue;
    const raw = registrable(addr.split('@')[1] || '');
    const dom = ALIAS.get(raw) || raw;
    if (!dom || SKIP.has(dom)) continue;
    const name = (m.from?.name || '').replace(/["']/g, '').trim();
    let key, site;
    if (FREE_MAIL.has(dom)) { key = addr; site = ''; }
    else if (SHARED.has(dom)) { key = dom + '|' + name; site = ''; }
    else { key = dom; site = dom; }
    const g = groups.get(key) || { key, domain: site, free: FREE_MAIL.has(dom), names: {}, hit: '', subject: '', date: null, count: 0, bulk: 0, hits: 0 };
    if (name) g.names[name] = (g.names[name] || 0) + 1;
    const d = m.date ? new Date(m.date) : null;
    if (isSure(m.subject)) {
      g.hits++;
      if (!g.hit || (d && (!g.hitDate || d > g.hitDate))) { g.hit = m.subject; g.hitDate = d; }
    }
    if (m.subject && (!g.subject || (d && g.date && d > g.date))) g.subject = m.subject;
    if (d && (!g.date || d > g.date)) g.date = d;
    if (m.bulk || isAd(m.subject)) g.bulk++;
    g.count++;
    groups.set(key, g);
  }
  const out = [];
  for (const g of groups.values()) {
    const sure = g.hits > 0;
    // 개인 메일 주소는 가입 신호 없으면 사람으로 보고 제외
    if (g.free && !sure) continue;
    const top = Object.entries(g.names).sort((a, b) => b[1] - a[1])[0];
    const name = BRAND.get(g.domain) || (top ? top[0] : (g.domain || g.key));
    const link = g.domain ? 'https://' + g.domain : 'https://www.google.com/search?q=' + encodeURIComponent(name);
    const why = g.bulk === g.count ? `광고·뉴스레터만 ${g.count}통` : `메일 ${g.count}통`;
    out.push({
      key: 'mail:' + g.key,
      name,
      domain: g.domain,
      link,
      manage: link,
      date: g.date ? new Date(g.date).toISOString() : null,
      sure,
      note: sure ? g.hit : `${why} · ${g.subject}`,
      count: g.count
    });
  }
  return out;
}

export { hostFor, groupMessages };
