export const KIND_LABEL = { email: '메일', kakao: '카카오', naver: '네이버', manual: '직접' };
export const CATS = ['쇼핑·뷰티', '여행·교통', '콘텐츠·교육', '부동산·생활', '금융·보험', '음식·외식', '게임', 'AI·개발', '의료·건강', '커뮤니티', '기타'];
export const LIST_URL = {
  kakao: 'https://apps.kakao.com/connected/app/list?lang=ko&service_type=open',
  naver: 'https://nid.naver.com/internalToken/view/tokenList/pc/ko'
};

import * as core from './core.js';
export const api = core;
export const kept = r => r.mark.status === 'keep';
export const hidden = r => r.mark.status === 'hide';
export const visible = rows => rows.filter(r => !hidden(r));
export const isMaybe = r => r.source === 'email' && r.sure === false;
export const isCand = r => !!r.cand && !kept(r);
export const CAND_LABEL = { dead: '문 닫음', game: '카카오 게임 연결', old: '3년 이상 이용 없음' };
export const accName = a => `${KIND_LABEL[a.kind]} · ${a.who || a.label}`;

export function ago(iso) {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  if (m < 1440) return `${Math.round(m / 60)}시간 전`;
  return `${Math.round(m / 1440)}일 전`;
}

export function matchFilter(r, f) {
  if (f === 'hidden') return hidden(r);
  if (hidden(r)) return false;
  if (f === 'cand') return isCand(r);
  if (f === 'keep') return kept(r);
  if (f === 'maybe') return isMaybe(r);
  if (f.startsWith('flag:')) return isCand(r) && r.cand.flag === f.slice(5);
  if (f.startsWith('cat:')) return r.category === f.slice(4);
  if (f.startsWith('acc:')) return r.accountId === f.slice(4);
  if (f.startsWith('src:')) return r.source === f.slice(4);
  return true;
}

export function filterTitle(f, accounts) {
  if (f === 'all') return '전체 사이트';
  if (f === 'cand') return '정리 후보';
  if (f === 'keep') return '유지';
  if (f === 'maybe') return '애매한 사이트';
  if (f === 'hidden') return '숨긴 사이트';
  if (f.startsWith('flag:')) return '정리 후보 · ' + CAND_LABEL[f.slice(5)];
  if (f.startsWith('cat:')) return f.slice(4);
  if (f.startsWith('src:')) return KIND_LABEL[f.slice(4)];
  if (f.startsWith('acc:')) {
    const a = accounts.find(x => x.id === f.slice(4));
    return a ? accName(a) : '';
  }
  return '';
}

export const MAIL_PROVIDERS = [
  {
    id: 'gmail', label: 'Gmail', domain: 'gmail.com', host: 'imap.gmail.com', pw: '앱 비밀번호',
    pwHint: '16자리 앱 비밀번호 (일반 비밀번호는 안 됨)',
    steps: [
      ['2단계 인증 켜기', 'https://myaccount.google.com/signinoptions/twosv'],
      ['앱 비밀번호 만들기 (이름: JoinedSite)', 'https://myaccount.google.com/apppasswords']
    ]
  },
  {
    id: 'naver', label: '네이버 메일', domain: 'naver.com', host: 'imap.naver.com', pw: '비밀번호',
    pwHint: '2단계 인증 쓰면 애플리케이션 비밀번호',
    steps: [
      ['메일 환경설정에서 IMAP 사용 켜기', 'https://mail.naver.com/v2/settings/smtp/imap'],
      ['2단계 인증 쓰면 애플리케이션 비밀번호 만들기', 'https://nid.naver.com/user2/help/myInfoV2?m=viewSecurity']
    ]
  },
  {
    id: 'daum', label: '다음 메일', domain: 'daum.net', host: 'imap.daum.net', pw: '비밀번호',
    pwHint: '2단계 인증 쓰면 앱 비밀번호',
    steps: [['메일 환경설정 → IMAP/POP3 에서 IMAP 사용 켜기', 'https://mail.daum.net']]
  },
  {
    id: 'nate', label: '네이트 메일', domain: 'nate.com', host: 'imap.nate.com', pw: '비밀번호',
    pwHint: '네이트 로그인 비밀번호',
    steps: [['메일 환경설정 → POP3/IMAP 설정에서 IMAP 사용 켜기', 'https://mail.nate.com']]
  },
  {
    id: 'icloud', label: 'iCloud', domain: 'icloud.com', host: 'imap.mail.me.com', pw: '앱 암호',
    pwHint: 'Apple 계정에서 만든 앱 암호',
    steps: [['Apple 계정 → 로그인 및 보안 → 앱 암호 만들기', 'https://account.apple.com']]
  },
  {
    id: 'custom', label: '기타 (IMAP 직접 입력)', domain: '', host: '', pw: '비밀번호',
    pwHint: '메일 비밀번호 또는 앱 비밀번호',
    steps: []
  }
];

export const providerOf = a =>
  MAIL_PROVIDERS.find(x => x.id === a.provider) ||
  MAIL_PROVIDERS.find(x => x.domain && (a.email || '').toLowerCase().endsWith('@' + x.domain)) ||
  MAIL_PROVIDERS.find(x => x.id === 'custom');
