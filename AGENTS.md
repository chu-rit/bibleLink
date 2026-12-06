# Bible Link - AI 코딩 규칙

## 절대 규칙
- **`data/bibleWordsLib1.json`을 직접 편집하지 않는다.** 모든 단어 수정은 해당 초성의 Lib2~Lib15 원본 파일에서 수행한 뒤 `npm run merge:lib1`으로 갱신한다. Lib1을 직접 수정하면 다음 병합 시 사라진다.
- Web, iOS, Android 모두에서 동작하는지 먼저 검토한다.
- 추측하지 않는다. 확신이 없으면 관련 파일을 먼저 읽는다. 파일 확인은 `read`/`grep` 도구를 사용하며 Node 명령어로 읽지 않는다.
- 요청하지 않은 commit, push, 배포, 빌드, 개발 서버 시작은 하지 않는다.
- **발행(EAS Update/OTA, Pages 배포, 빌드 제출)은 사용자의 명백한 의사 표시 없이 자동으로 하지 않는다.** 변경 완료 후 발행 여부를 묻고, "발행" 등 명시적 지시가 있을 때만 실행한다.

## 프로젝트 개요
- Expo 기반 React Native 성경 단어 퍼즐 게임. JavaScript, npm.
- 진입점: `App.js`, 맵 선택: `screens/MapSelectScreen.js`
- 데이터: `data/words/`(단어), `data/maps/`(맵), `data/crosswordMaps.js`(맵 목록)
- 스크립트: `scripts/mergeLib1.js`, `scripts/generateMap.js`, `scripts/validateMaps.js`
- 배포: `.github/workflows/deploy-pages.yml` (GitHub Pages, base URL `/bibleLink`)

## 코드 수정 원칙
- 요청과 관련 없는 파일은 수정하지 않는다. 최소 변경으로 해결한다.
- 기존 로직·변수명·함수명·파일 구조·주석을 유지한다. 동작하는 코드를 임의로 개선하지 않는다.
- 새 파일·의존성은 반드시 필요한 경우에만 추가한다. 의존성 설치는 `npx expo install`을 우선한다.
- 들여쓰기 2공백, 함수형 컴포넌트+hooks, 정적 스타일은 `StyleSheet.create`, UI 텍스트는 기존 한국어 문체 유지.
- `Platform.OS` 분기, Web 미지원 Native Module은 필요시에만. Expo Go 호환 우선.

## 단어 데이터 규칙
- Lib1은 Lib2~Lib15 병합 파일. 직접 편집 금지. 수정은 원본 Lib 파일에서 후 `npm run merge:lib1` 실행.
- 초성별 매핑: Lib2(가) Lib3(나) Lib4(다) Lib5(라) Lib6(마) Lib7(바) Lib8(사) Lib9(아) Lib10(자) Lib11(차) Lib12(카) Lib13(타) Lib14(파) Lib15(하).
- `npm run validate:maps`와 `npm run generate:map`은 실행 전 자동으로 Lib1 병합 수행.
- WOL(jw.org) 통찰책에 등록된 단어만 추가. 순수 한글 2글자 이상, 중복(`id`/`word`) 불가, 한 글자 단어 불가.
- 한글 외 문자 제거 후 별개 단어가 합쳐지면 앞 단어 기준으로 등록.
- 정의는 정답을 직접 드러내지 않고 성경적 맥락 활용. `sourceUrl`은 저장하지 않는다.
- 단어 정의 수정 규칙:
  - 지문은 통찰책(wol.jw.org 「성경 통찰」) 기반으로 작성한다.
  - 가능하면 디테일한 정의를 덧붙인다.
  - 일상용어에 가까운 단어는 해당 단어가 들어간 성구 본문을 사용하되, 정답 단어는 글자 수에 맞춰 `O`로 전체 마스킹한다 (예: 2글자→`OO`, 3글자→`OOO`).
  - 생소한 단어 중 어려워 보이는 단어에만 괄호 안에 부분 힌트를 추가한다. 익숙한 단어는 힌트 없이 디테일한 정의만으로 충분하다. `O` 개수는 정답 글자 수와 정확히 일치하되 3글자는 1글자만, 4~5글자는 2글자만 공개. 공개 위치는 첫 글자에 고정하지 않고 랜덤으로. 힌트 예: 보세스(3글자)→`O세O`, 스보이임(4글자)→`스O이O`.
  - 가장 관련성 높은 성구로 참조를 교체한다.
  - 성구 본문은 `data/bible/nwt_*.txt` 파일에서 확인한다.
- 기존 `id`, `wordId`, 퍼즐 배치 관계를 임의로 변경하지 않는다.
- JSON 항목의 줄바꿈, 들여쓰기, 필드 순서, 배열 형식을 유지. 한 줄 축약 형식 금지.

## 퍼즐 데이터 규칙
- `wordId`는 Lib1의 `id`와 연결. 맵 생성·수정 후 `npm run validate:maps`로 검증.
- 새 맵은 `data/maps/crosswordMap<번호>.json`으로 추가하고 `data/crosswordMaps.js`에 등록. 재생성·수정 시 `id`를 새 값으로 교체.
- 단어는 미사용 단어 우선 선택, 불가피한 재사용은 전체 맵에서 최대 2회. 재사용 시 두 번째 맵에 `clue` 추가.
- 금지 구조: 교차 없는 홀로 단어, 2×2 정사각형, 관련 없는 단어의 상하좌우 맞닿음, 같은 방향 단어의 겹침·끝말잇기.
- 모든 난이도 공통: 8×8, 10단어. 난이도는 단어 difficulty 평균으로 구분 (EASY 1.0~1.8, NORMAL 1.9~2.5, HARD 2.6 이상).
- `clue`가 비어 있으면 `definition` 사용. `clue`==`definition`이면 중복 저장 안 함. 기존 배치 유지 시 `clue`만 변경.

## 단어 난이도
- 1: 일상어·성경 핵심 개념·인물. 2: 자주 등장하지만 생소한 인물·지명·개념. 3: 족보·obscure 지명·전문 용어.

## 오늘의 단어(Daily Word) 데이터 규칙
- 풀 데이터: `data/words2/dailyWords.json`. 직접 편집 금지 — `npm run add:daily-word <id> <name> <난이도> <힌트1> <힌트2> <힌트3>`로만 추가한다. 이 스크립트가 `id`/`name` 중복 검사와 `CACHE_VERSION` 증가(전 기기 캐시 갱신)를 함께 수행한다.
- **난이도는 1~2만.** 출제 풀은 서버(`scripts/pickDailyWord.js`)와 로컬 폴백(`utils/dailyWord.js`) 모두 `difficulty <= 2`로 필터하므로 3은 절대 출제되지 않는다.
- **자모 수는 5 또는 6만.** `VALID_WORD_SETS`에 5자모/6자모 세트만 있어 다른 길이는 추측 입력 시 "사전에 없는 단어"로 막혀 풀 수 없다.
- **추가하는 단어가 유효 추측 사전(`data/words2/validWords.json`)에 포함돼 있어야 한다** — 없으면 정답 자체를 입력할 수 없다. Lib1에 있는 단어면 `npm run build:valid-words`로 갱신, 없으면 `data/words2/5word.txt` 또는 `6word.txt`에 추가 후 같은 명령으로 갱신.
- 서버 `dailyWords/{dateKey}` 문서에는 `wordId`만 저장되고, 정답 텍스트는 클라이언트가 번들된 `dailyWords.json`에서 `wordId`로 조회한다. Firestore 규칙상 `read: true`라 비밀 데이터가 아니다.
- 랭킹 제출 검증은 클라이언트에서 수행한다: 서버 시간 동기화 → `wordId` 일치 확인 → 입력 정답과 entry.name 비교. Firestore 규칙은 `day` 값만 서버 시간과 대조하고 정답 여부는 검증하지 않는다.
- 오늘의 단어·챌린지 출제 상태를 점검·보고할 때 정답(`word`/`name`)을 노출하지 않는다. 문서 존재 여부, `wordId`, 필드 완전성만 보고한다.

## 검증
- JSON 변경 후 파싱 유효성 확인. 맵 변경 후 `npm run validate:maps` 실행.
- `npm run build:web`은 명시적 요청 시에만. 빌드 실패 시 원인 확인 후 최소 범위 수정.
- `git diff`/`git status`로 변경 범위 확인.

## OTA 발행 (EAS Update)
- **발행 전 `app.json`의 `version`이 EAS remote 버전과 일치하는지 반드시 확인한다.** `appVersionSource: remote` + `autoIncrement`로 스토어 빌드의 버전은 자동 증가하는데, OTA 발행 시 런타임은 로컬 app.json 기준으로 계산된다. 불일치하면 업데이트가 조용히 기기에 도달하지 않는다 (확인: `npx eas-cli build:list --limit 3`의 Runtime Version).

## 명령어
- 설치: `npm ci` | Web: `npm run web` | 빌드: `npm run build:web` | 검증: `npm run validate:maps` | 캐시 서버: `npx expo start -c`
