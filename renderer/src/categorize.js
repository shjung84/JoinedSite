// 이름에 들어 있으면 해당 카테고리 (널리 알려진 서비스·업종 단어만)
const NAME_CAT = {
  '여행·교통': ['Trip.com', '여기어때', '야놀자', '마이리얼트립', 'Agoda', 'Booking', 'Airbnb', 'Klook', 'KKday', 'Expedia', 'Hilton', 'Marriott', 'Accor', 'Hyatt', 'Airlines', 'Air', '항공', 'Hotel', '호텔', '면세점', '쏘카', 'SOCAR', '카카오 T', '카카오내비', '코레일', 'SRT', '티머니', '따릉이', '주차'],
  '부동산·생활': ['직방', '다방', '피터팬', '오늘의집', '집꾸미기', '당근마켓', 'SK매직', '코웨이', '모두싸인', '세탁', '이사'],
  '금융·보험': ['카카오페이', 'kakaobank', '카카오뱅크', '토스', 'Toss', 'PAYCO', 'PayPal', 'Wise', 'Stripe', '은행', '뱅크', '카드', 'Card', '증권', '보험', '손해보험', '포인트', '삼쩜삼', '캐시워크'],
  '의료·건강': ['똑닥', '닥터나우', '굿닥', '강남언니', '바비톡', '병원', '약국', '헬스', '다이어트'],
  '음식·외식': ['배달의민족', '배민', '요기요', '쿠팡이츠', '캐치테이블', '테이블링', '만개의레시피', '마켓컬리', '스타벅스', '배달', '레시피'],
  '콘텐츠·교육': ['밀리의서재', '리디', '예스24', '교보문고', '알라딘', 'CLASS101', '클래스101', '인프런', '패스트캠퍼스', 'Udemy', 'Coursera', '크몽', '와디즈', '티스토리', '멜론', '지니', '벅스', 'Spotify', 'YouTube', 'Netflix', 'Disney', '왓챠', '티빙', '웨이브', '카카오페이지', '네이버웹툰', 'Canva', 'Medium', 'Substack'],
  '게임': ['Nintendo', 'Steam', 'Epic Games', 'PlayStation', 'Xbox', 'Blizzard', 'Riot', 'NEXON', '넥슨', '넷마블', 'NCSOFT', '엔씨소프트', '크래프톤', '스마일게이트', 'for Kakao', '게임'],
  'AI·개발': ['ChatGPT', 'OpenAI', 'Anthropic', 'Claude', 'Cursor', 'GitHub', 'GitLab', 'Supabase', 'Vercel', 'Netlify', 'Figma', 'Notion', 'Slack', 'Postman', 'Google Cloud', 'AWS', 'Firebase', 'Docker', 'npm', 'Midjourney', 'Runway', 'ElevenLabs', 'Hugging Face', 'Replit', 'Synology', 'TeamViewer'],
  '커뮤니티': ['Discord', 'Reddit', 'Facebook', 'Instagram', 'Twitter', 'X Corp', 'Threads', 'LinkedIn', '블라인드', '당근', '카페'],
  '쇼핑·뷰티': ['쿠팡', '11번가', 'G마켓', '옥션', 'SSG', '무신사', '29CM', '올리브영', '지그재그', '에이블리', 'KREAM', '번개장터', 'Amazon', 'AliExpress', 'Temu']
};

const DOMAIN_CAT = [
  [/air|airline|flight|hotel|hilton|marriott|accor|travel|trip|tour|booking|agoda|yanolja/, '여행·교통'],
  [/bank|card|pay|insur|stock|invest/, '금융·보험'],
  [/game|nintendo|steam|nexon|netmarble|ncsoft/, '게임'],
  [/github|supabase|cursor|openai|dev|cloud|ai$|\.ai|postman|vercel|figma|notion|synology|teamviewer/, 'AI·개발'],
  [/edu|class|udemy|learn|book|news|music|video|disney|netflix/, '콘텐츠·교육'],
  [/shop|mall|store|market|cafe24|beauty|fashion|amazon/, '쇼핑·뷰티']
];

// 문 닫은 서비스
const DEAD = {
  '배민찬': '서비스 종료',
  '배달통': '서비스 종료',
  '피키캐스트': '서비스 종료',
  'Pikicast': '서비스 종료',
  '위메프': '2025-11 파산',
  '티몬': '운영 중단'
};

function categorize(name = '', domain = '') {
  const n = name.toLowerCase();
  for (const [cat, words] of Object.entries(NAME_CAT)) {
    if (words.some(w => n.includes(w.toLowerCase()))) return cat;
  }
  const d = domain.toLowerCase();
  for (const [re, cat] of DOMAIN_CAT) if (d && re.test(d)) return cat;
  return '기타';
}

// 정리 후보 판정
function candidate(rec) {
  for (const [k, why] of Object.entries(DEAD)) if (rec.name.includes(k)) return { flag: 'dead', why };
  if (rec.category === '게임' && (rec.note || '').startsWith('카카오')) return { flag: 'game', why: '카카오 게임 연결' };
  if (rec.date) {
    const years = (Date.now() - new Date(rec.date).getTime()) / (365 * 864e5);
    if (years >= 3) return { flag: 'old', why: `${Math.floor(years)}년 이상 이용 없음` };
  }
  return null;
}

export { categorize, candidate };
