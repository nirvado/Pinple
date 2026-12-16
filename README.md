# 우리 가족 여행 플래너

가족·친구가 **각자 가고 싶은 곳을 먼저 적고, 투표해서** 날짜별 동선을 짜는 웹앱입니다.
설치 없이 링크만 열면 되고, GitHub Pages로 무료로 올릴 수 있어요.

## 쓰는 순서

1. **여행** – 이름, 목적지(지도 검색), 날짜, 구성원. 사람마다 여행 날짜가 다르면 따로 적어요.
2. **숙소** – 호텔을 검색해서 고르고 체크인·체크아웃·숙박비 입력 (숙박비는 비용에 자동 반영).
3. **맛집** – 숙소 근처 식당을 추천받아 후보에 담기. 한식/일식/중식/양식/커피/디저트 등으로 자동 분류되고,
   같은 세부 종류를 2곳 이상 고르면 그 이름으로 묶여요 (예: 스시집 2곳 → "스시").
4. **가고 싶은 곳** – 각자 장소를 넣고 서로 👍/👎 투표, ⭐ "꼭 가기" 표시.
5. **추천 루트** – 투표 점수와 위치로 날짜별 동선 3가지 안(투표 우선 / 이동 최소 / 여유롭게)을 만들고 가족 투표.
6. **일정** – 순서 바꾸기, 다른 날로 옮기기, 장소 추가·삭제, 사람별 참여자 지정, 체류 시간 조정 후 **확정**.
7. **비용** – 항목별 비용, 결제한 사람, 나눌 사람 → 1인당 부담과 "누가 누구에게 얼마" 정산.

상단 **👨‍👩‍👧 초대** 버튼으로 카카오톡(휴대폰 공유창)이나 링크 복사로 가족을 부를 수 있어요.

## 추천 루트는 어떻게 만드나요?

- 점수 = 👍 수 − 👎 수 (+ 넣은 사람 기본 1점, ⭐ 꼭 가기 +3점)
- 점수 높은 순으로 하루 용량(여유 3곳, 보통 4곳)만큼 고르고, 도착일·출발일은 가볍게
- 가까운 장소끼리 같은 날로 묶고(군집화), 숙소에서 나갔다 돌아오는 가장 짧은 순서로 정렬
- 동선 중간에 점심·카페, 마지막에 저녁을 가까운 맛집 후보(점수 높은 곳 우선)로 넣음
- 이동 시간은 직선거리로 추정 (1.2km 이하 도보, 그 이상 대중교통). 실제 길찾기는 "구글맵 길찾기" 버튼으로.

## 근처 맛집 기준
- 구글 지도 모드에서는 **구글 평점 3.8 이상, 리뷰 300개 이상**만 보여요 (칩을 눌러 끄고 켤 수 있음). 인기순·가까운순으로 두 번 찾아 합쳐요.
- 일본 여행이면 식당마다 **타베로그** 칸이 생겨요. 타베로그는 공개 API가 없고 자동 수집이 약관상 금지라, 링크로 점수를 확인해 적으면 **3.4 미만은 숨겨지고** 가족과 공유돼요. 점수를 아직 안 적은 곳은 "?"로 보여요.

## 예약 메일 불러오기 (1단계 탭)
- **Gmail에서 찾기**: 설정에 `googleClientId`가 있으면 구글 로그인 후 최근 예약·항공권·입장권 메일을 읽어 와요 (읽기 전용).
- **메일 붙여넣기 / .eml 파일**: 누구나 쓸 수 있어요. 메일 본문을 통째로 붙여넣으면 됩니다.
- 호텔 → 숙소(체크인·아웃, 금액은 비용에 자동 기록), 항공편 → 항공편 카드, 박물관·미술관·공연·식당 → 시간이 고정된 ⭐ 일정으로 들어가요.
- 지도에서 식당·관광지 아이콘을 누르면 바로 "맛집 후보" 또는 "가고 싶은 곳"으로 담을 수 있어요.
- 항공사·예약 사이트 메일에 들어 있는 구조화 정보(schema.org)를 먼저 읽고, 없으면 본문에서 날짜·시간·예약번호를 찾아요. 넣기 전에 확인창에서 고칠 수 있어요.

## 항공편과 루트
- 여행지에 **도착하는 편**이 있는 날은 도착 1시간 뒤 공항에서 일정이 시작돼요.
- 여행지에서 **떠나는 편**이 있는 날은 출발 2시간 30분 전에 공항에 도착하도록 일정이 끝나요 (저녁 생략).
- 예약 시간이 있는 곳은 추천 루트에서 그 시간에 맞춰 들어가고, 늦으면 경고가 떠요.

## 🌏 소셜 여행 (8번째 탭)
- **동행 구해요 / 레이드 모집 / 단체 모집** 세 가지 글. 모든 Pinple 사용자에게 보여요.
- 단체 모집: 최소 인원·최대 인원·정가·단체가·마감 시각을 정하면 참여 인원이 실시간으로 올라가고 "몇 명 더" 진행 막대가 보여요.
- 알리기: 카카오톡(또는 휴대폰 공유창), X, 페이스북, 밴드, 스레드, 링크 복사. 링크(`#social=글번호`)로 들어오면 바로 그 글이 열려요.
- "내 일정에 넣기"로 모집 장소·시간을 가족 여행의 고정 일정으로 넣을 수 있어요.
- Firebase 익명 로그인으로 글쓴이만 수정·마감·삭제하고, 참여는 본인 것만, 마감 뒤엔 참여 불가 (보안 규칙은 아래).

## 설정 (config.js)

아무 설정 없이도 동작합니다. 다만 그 상태에서는 **지도는 OpenStreetMap**, **저장은 각자 기기**에만 됩니다.
가족이 실시간으로 함께 쓰려면 아래 1번은 꼭 해 주세요.

### 1. 실시간 공유: Firebase Realtime Database (무료)

1. https://console.firebase.google.com 에서 프로젝트 만들기 (애널리틱스 꺼도 됨)
2. 왼쪽 메뉴 **빌드 → Realtime Database → 데이터베이스 만들기** (위치: 싱가포르 추천, **테스트 모드**로 시작)
3. **규칙** 탭에 아래를 붙여넣고 게시 (여행 목록 전체는 못 보고, 링크를 아는 여행만 읽고 쓸 수 있음)
   ```json
   { "rules": { "trips": { "$trip": { ".read": true, ".write": true } } } }
   ```
4. 데이터 탭 위쪽의 주소(`https://...firebasedatabase.app`)를 `config.js`의 `firebaseDbUrl`에 넣기

> 링크(여행 ID)를 아는 사람은 누구나 그 여행을 보고 고칠 수 있어요. 가족 단톡방에만 공유하세요.


#### 소셜 여행까지 쓰는 보안 규칙
Authentication → 로그인 방법 → **익명** 사용 설정 후, 규칙에 `social` 부분을 넣으세요.
```json
{
  "rules": {
    "trips": { "$trip": { ".read": true, ".write": true } },
    "social": { "posts": { ".read": true, "$post": {
      ".write": "auth != null && (!data.exists() ? newData.child('owner').val() === auth.uid : data.child('owner').val() === auth.uid)",
      ".validate": "newData.hasChildren(['title', 'type', 'owner', 'createdAt']) && newData.child('title').isString() && newData.child('title').val().length <= 80 && newData.child('owner').val() === (data.exists() ? data.child('owner').val() : auth.uid)",
      "members": { "$uid": {
        ".write": "auth != null && auth.uid === $uid && (!newData.exists() || (data.parent().parent().child('closed').val() !== true && (!data.parent().parent().child('deadline').exists() || data.parent().parent().child('deadline').val() == 0 || data.parent().parent().child('deadline').val() > now)))",
        ".validate": "newData.hasChildren(['name', 'count']) && newData.child('name').isString() && newData.child('name').val().length <= 20 && newData.child('count').isNumber() && newData.child('count').val() >= 1 && newData.child('count').val() <= 20"
      } } } } }
  }
}
```
`firebaseApiKey`는 Google Cloud 콘솔 → 사용자 인증 정보의 "Browser key (auto created by Firebase)" 값이에요.

### 2. 구글 지도: Google Maps API 키 (선택)

1. https://console.cloud.google.com → 프로젝트 만들기 → 결제 계정 연결 (매월 무료 사용량 안에서 쓰면 과금 없음)
2. **API 및 서비스 → 라이브러리**에서 `Maps JavaScript API`, `Places API (New)` 사용 설정
3. **사용자 인증 정보 → API 키 만들기** → 애플리케이션 제한을 **웹사이트**로, `https://아이디.github.io/*` 추가
4. 키를 `config.js`의 `googleMapsApiKey`에 넣기

키가 있으면 구글 지도·구글 장소 검색·평점 순 맛집 추천을 쓰고, 없으면 OpenStreetMap으로 자동 전환돼요.
어느 쪽이든 장소마다 "구글맵" 버튼으로 구글 지도 앱을 열 수 있어요.

### 3. 카카오톡 공유 버튼 (선택)

키가 없어도 휴대폰에서는 공유창에 카카오톡이 나와요. 카카오 공유 카드로 보내고 싶다면:
https://developers.kakao.com → 앱 만들기 → **플랫폼 → Web**에 `https://아이디.github.io` 등록 → JavaScript 키를 `kakaoJsKey`에 넣기.

## GitHub Pages로 올리기

1. 저장소 **Settings → General → Danger Zone → Change visibility → Public**
   (무료 계정은 공개 저장소에서만 Pages가 됩니다. 키는 웹사이트 제한을 걸어 두면 공개돼도 괜찮아요.)
2. **Settings → Pages → Build and deployment → Source: Deploy from a branch → main / (root) → Save**
3. 1~2분 뒤 `https://아이디.github.io/저장소이름/` 에서 열려요.

## 파일 구조

```
index.html     화면 뼈대
style.css      디자인 (모바일 우선)
config.js      키 설정
js/util.js     공용 도우미 (거리, 시간, 링크)
js/food.js     음식 종류 자동 분류·묶기
js/store.js    저장/실시간 동기화 (Firebase REST + 스트리밍)
js/map.js      지도 (Google ↔ OpenStreetMap 자동 전환), 장소·맛집 검색
js/planner.js  추천 루트 생성 알고리즘
js/app.js      화면과 동작
lib/           Leaflet 1.9.4
```
