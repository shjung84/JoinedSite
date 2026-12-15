# JoinedSite

내가 가입한 사이트를 한곳에 모아 보고 정리하는 macOS 앱.

- **메일**: Gmail·네이버·다음·네이트 등 IMAP 메일함에서 메일을 보낸 곳을 모아 사이트 목록을 만듦
- **카카오 간편로그인**: 카카오 계정에 연결된 서비스 목록을 읽어옴
- **네이버 간편로그인**: 네이버 아이디로 로그인한 서비스 목록을 읽어옴

모든 데이터는 이 맥 안에만 저장되고, 외부 서버로 보내지 않음.

> **지원 환경: Apple Silicon(M1 이상) 맥, macOS 14 이상.** Intel 맥은 지원하지 않음.

![대시보드](docs/dashboard.png)

![전체 사이트 목록](docs/sites.png)

<sub>스크린샷은 예시 데이터</sub>

## 기능

- 계정 여러 개 추가 (메일·카카오·네이버 섞어서)
- 버튼을 누를 때만 스캔 (자동 스캔 없음)
- 메일은 **확실**(가입·인증·주문·개인정보 안내 등 가입 흔적이 있는 곳)과 **애매**(광고·뉴스레터만 온 곳)로 나눠서 보여줌
- 카테고리 자동 분류, 정리 후보 표시 (문 닫은 서비스, 카카오 게임 연결, 3년 이상 이용 없음)
- ★ 유지 표시
- 메일 가입 사이트는 이름을 누르면 `도메인 회원탈퇴` 검색이 열림
- 카카오·네이버는 이름을 누르면 그 계정으로 로그인된 창에서 연결 해제·철회 화면이 열림

## 설치

### 다운로드

1. [Releases](https://github.com/shjung84/JoinedSite/releases)에서 `JoinedSite_<버전>_aarch64.dmg` 받기
2. dmg 열고 `JoinedSite`를 `Applications`로 끌어다 놓기
3. 처음 실행하면 "확인되지 않은 개발자" 경고가 뜸 (Apple 개발자 서명이 없는 앱이라서)
   - **시스템 설정 → 개인정보 보호 및 보안** 맨 아래 **"그래도 열기"** 클릭
   - 그래도 "손상되었기 때문에 열 수 없습니다"가 뜨면 터미널에서:

     ```bash
     xattr -cr /Applications/JoinedSite.app
     ```

Intel 맥용 빌드는 제공하지 않음. 직접 빌드는 될 수도 있지만 테스트하지 않았음.

### 직접 빌드

필요한 것: Apple Silicon 맥, macOS 14 이상, [Node.js](https://nodejs.org) 20 이상, [Rust](https://rustup.rs)

```bash
git clone https://github.com/shjung84/JoinedSite.git
cd JoinedSite
npm install
npm run dist
```

빌드 결과:

- 앱: `src-tauri/target/release/bundle/macos/JoinedSite.app`
- dmg: `src-tauri/target/release/bundle/dmg/JoinedSite_<버전>_<아키텍처>.dmg`

개발 모드로 띄우려면 `npm run dev`.

## 메일 계정 연결

IMAP으로 접속함. 메일 서비스마다 준비가 필요함.

| 메일 | 준비 |
|---|---|
| Gmail | [2단계 인증](https://myaccount.google.com/signinoptions/twosv) 켜고 [앱 비밀번호](https://myaccount.google.com/apppasswords) 만들어서 입력 (일반 비밀번호는 안 됨) |
| 네이버 | 메일 환경설정에서 IMAP 사용 켜기. 2단계 인증을 쓰면 애플리케이션 비밀번호 |
| 다음 | 메일 환경설정 → IMAP/POP3 에서 IMAP 켜기 |
| 네이트 | 메일 환경설정 → POP3/IMAP 설정에서 IMAP 켜기 |
| 기타 | IMAP 서버 주소 직접 입력 |

Outlook·Hotmail은 Microsoft가 기본 인증 IMAP을 막아서 지원 안 함.

## 데이터와 보안

| 무엇 | 어디에 |
|---|---|
| 메일 비밀번호 | macOS 키체인 (`JoinedSite` 항목) |
| 카카오·네이버 로그인 쿠키 | 계정별 WebKit 저장소 + 세션 쿠키는 키체인 |
| 스캔 결과·유지 표시 | `~/Library/Application Support/local.joinedsite/data.json` |

- 메일은 보낸 사람·제목·날짜 헤더만 읽음. 본문은 읽지 않음
- 메일 서버와는 TLS로만 연결함
- 계정을 삭제하면 그 계정의 비밀번호·쿠키·결과도 같이 지움
- 앱을 새로 빌드하면 macOS가 키체인 접근을 다시 물어볼 수 있음 (서명이 바뀌기 때문)

## 주의

- 카카오·네이버 목록은 각 사이트 화면을 자동으로 읽는 방식이라, 화면 구조가 바뀌면 동작하지 않을 수 있음
- 메일 기반 결과는 추정임. 가입 메일을 지웠거나 다른 주소로 가입한 곳은 안 나올 수 있음
- 연결 해제·철회·탈퇴 버튼은 앱이 누르지 않음. 최종 동작은 사용자가 직접 함
- 각 서비스 이용약관 준수는 사용자 책임. 개인 계정 정리 용도로만 사용할 것

## 구조

```
renderer/          React 화면 (Vite)
  src/core.js        데이터 저장·스캔 흐름
  src/mail-group.js  메일 → 사이트 묶기, 확실/애매 판정
  src/categorize.js  카테고리·정리 후보 규칙
src-tauri/         Tauri 2 (Rust)
  src/imap.rs        IMAP 접속·헤더 수집
  src/web.rs         카카오·네이버 창, 목록 읽기, 쿠키 보관
  src/lib.rs         저장·키체인 명령
```

## 라이선스

[MIT](LICENSE)
