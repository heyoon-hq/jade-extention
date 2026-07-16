# refactor-content-js Design Document

> **Summary**: `content.js` 696줄 → manifest 나열 기반 6개 모듈(`src/`) — 이관 매핑표, 네임스페이스 규약, 검증 절차 상세
>
> **Project**: jadextention (eHR JaDE 근무 뱃지 Chrome 확장)
> **Author**: heyoon + Claude
> **Date**: 2026-07-16
> **Status**: Approved (v0.3)
> **Planning Doc**: [refactor-content-js.plan.md](../../01-plan/features/refactor-content-js.plan.md)

---

## 0. 개정 요지 (v0.1 → v0.3)

v0.1은 `lib/calc.js` 분리와 단위테스트 도입 **이전**에 작성되어 전제가 어긋났다. 사용자 승인을 거쳐 다음을 변경한다.

| # | v0.1 | v0.2 | 근거 |
|---|------|------|------|
| 1 | 동적 import (`import(chrome.runtime.getURL(...))`) + `web_accessible_resources` | **manifest `js` 배열 나열** | §1.3 — 이 규모에서 동적 import는 CSP·WAR·비동기 리스크만 추가하고, **주입 기반 라이브 검증을 불가능하게 만든다**. 동작 동일성이 유일한 성공 기준인 작업에서 검증 수단 상실은 치명적 |
| 2 | `content.js` = 로더 1줄 | **`content.js` 삭제** | manifest가 `src/*`를 직접 나열하므로 로더가 불필요. 진입점은 `main.js` |
| 3 | 전역 0개 (FR-09) | **전역 `Ehr` 1개** | manifest 나열의 필연적 대가. 6개가 아닌 1개로 최소화 |
| 4 | `time.js`(순수 시간) + `scrape.js`(DOM + `computeProjection`) | **`calc.js`(순수 전체) + `scrape.js`(DOM 전용)** | `lib/calc.js`가 이미 존재하고 **테스트 31개가 이 경계에 붙어 있다**. `computeProjection`을 DOM 모듈로 되돌리면 테스트가 DOM 모듈을 import해야 함 |
| 5 | 테스트 도입은 범위 밖 | **테스트가 이미 존재** (`npm test`, 31개) | 2026-07-16 선행 작업 |
| 6 | 기준 808줄 | **기준 696줄 + `lib/calc.js` 195줄** | 선행 작업으로 계산 로직 분리 완료 |
| 7 | (없음) | **2차 패스: 변수명 정리 추가** | btw-001 (사용자 요청). 단, 1차와 **커밋을 분리**한다 — §5.4 |

v0.1에서 **유지**되는 것: 동작 보존이 유일한 성공 기준(§1.1), 논리 변경 0(§5.2), 알려진 이슈 미수정(§5.4), 모듈 경계의 큰 그림(theme/scrape/badges/minwork/main).

---

## 1. Overview

### 1.1 Design Goals

- **동작 보존이 유일한 성공 기준**이다. 어떤 설계 판단도 "더 나은 구조"보다 "전후 동일"이 우선한다
- 코드를 **재작성하지 않는다**. 잘라내기·붙여넣기 + 래퍼 추가만 수행한다
- 각 모듈이 "이 파일만 열어도 하나의 관심사가 완결"되도록 경계를 긋는다
- **검증 가능성을 잃지 않는다** — 구조 개선의 대가로 "전후 동일"을 확인할 방법을 포기하지 않는다

### 1.2 Design Principles

- **논리 변경 0**: 함수 본문의 한 글자도 바꾸지 않는다. 유일한 예외는 §5.2에 명시한 4건(기계적 변환)
- **단방향 의존**: 순환 참조를 만들지 않는다. 애매하면 하위 계층(`calc`/`theme`)으로 내린다
- **비공개 우선**: 다른 모듈이 쓰지 않는 것은 네임스페이스에 붙이지 않는다. 노출 표면이 곧 모듈 계약이다
- **순수/DOM 분리 유지**: `calc.js`는 `document`·`window`·`new Date()`를 참조하지 않는다. 이 성질이 테스트의 근거다
- **주석 동반 이동**: 코드를 옮길 때 그 위의 주석도 함께 간다. 특히 회사 규정 출처 주석은 코드로 복원 불가능한 정보다

### 1.3 모듈 로딩 방식 결정 (v0.2 핵심 변경)

MV3 content script는 **ES 모듈이 될 수 없다** (`content_scripts`에 `type: "module"` 옵션이 없음). 따라서 선택지는 셋뿐이다.

| 방식 | 적합 규모 | 이 프로젝트 판정 |
|------|-----------|------------------|
| **manifest `js` 배열 나열** | 소규모·무빌드 | **채택** |
| 동적 import + `web_accessible_resources` | 중간 (무빌드 유지하며 ESM) | 기각 — §1.3.1 |
| 번들러 (Vite + CRXJS, esbuild) | 중대형·팀 | 기각 — 무빌드가 이 프로젝트의 명시적 장점 (Plan §2.2) |

#### 1.3.1 동적 import를 기각한 결정적 이유

`import(chrome.runtime.getURL('src/main.js'))`는 **확장이 실제로 로드된 상태에서만** 동작한다. 그런데 이 프로젝트의 검증 환경은 그 조건을 만족하지 못한다:

- 브랜드 Chrome 137+는 `--load-extension`을 무시한다 → 디버그 창에 확장을 로드할 수 없다
- 그래서 현행 검증은 **content.js를 `<script>` 태그로 주입**해 수행한다 (2026-07-16 실증: 위젯 4개 값 + 뱃지 31개 + 루프 생존 확인)
- 주입된 스크립트는 페이지의 main world에서 실행되므로 `chrome.runtime`이 존재하지 않는다

즉 동적 import를 택하면 **이번 작업의 성공 기준(동작 동일성)을 확인할 방법 자체가 사라진다.** 얻는 것은 "전역 1개 제거"이고 잃는 것은 검증 수단이다. 교환이 성립하지 않는다.

manifest 나열은 각 파일이 평범한 classic script이므로 주입 검증이 그대로 유지된다.

#### 1.3.2 나열 방식의 대가와 통제

| 대가 | 통제 |
|------|------|
| 전역 오염 | 전역은 `Ehr` **하나만**. 각 파일은 IIFE로 자기 스코프를 갖고 결과만 붙인다 (§2.3) |
| 로드 순서 의존 | manifest `js` 배열 순서 = 의존 순서로 고정 (§2.2). 배열이 곧 의존 그래프의 선언이다 |
| 의존이 import 문으로 안 보임 | 각 파일 상단의 구조분해(`const { … } = Ehr.calc;`)가 같은 역할을 한다 (§2.3) |

---

## 2. Architecture

### 2.1 Module Diagram

```
manifest.json  js: [calc, theme, scrape, badges, minwork, main]  ← 순서 = 의존 순서
                     │
                     ▼
              ┌─────────────┐
              │   main.js   │  진입점: init/run/keepAlive + 설정 상수
              └──┬───┬───┬──┘
        ┌────────┘   │   └────────┐
        ▼            ▼            ▼
  ┌──────────┐ ┌──────────┐ ┌──────────┐
  │ scrape.js│ │ badges.js│ │minwork.js│   ← DOM 읽기 / 렌더 계층
  └────┬─────┘ └──┬────┬──┘ └────┬─────┘
       │          │    │         │
       ▼          ▼    │         ▼
  ┌──────────────────┐ │  ┌──────────┐
  │     calc.js      │◀┴──┤          │   ← 순수 계산 (DOM·Date 의존 0, 테스트 대상)
  └──────────────────┘    └──────────┘
  ┌──────────┐◀─────────────┘
  │ theme.js │  ← 스타일/토큰 (의존 없음)
  └──────────┘
```

### 2.2 의존 관계 (단방향, 순환 없음)

| 모듈 | 참조 | manifest 순서 |
|------|------|---------------|
| `calc.js` | — (없음) | 1 |
| `theme.js` | — (없음) | 2 |
| `scrape.js` | `calc` | 3 |
| `badges.js` | `calc`, `theme` | 4 |
| `minwork.js` | `calc`, `scrape` | 5 |
| `main.js` | `theme`, `scrape`, `badges`, `minwork` | 6 |

**`minwork → theme` 없음** (v0.1 Open Question 1의 답): `renderMinworkWidget` 계열은 `THEME`을 직접 참조하지 않는다. 모든 색상이 `MINWORK_*` 모듈 상수이거나 `STYLE_CSS`가 정의한 CSS 클래스다. 이관 시 재확인하고, 참조가 없으면 구조분해를 넣지 않는다.

**`minwork → scrape` 있음** (v0.3에서 구현 중 발견): `renderMinworkWidget`이 `parseSummary(doc)`를 호출한다. 원본 content.js에선 같은 파일 안이라 드러나지 않았던 의존이다. `scrape`(3번)가 `minwork`(5번)보다 먼저 로드되므로 순서상 안전하다.

### 2.3 네임스페이스 규약

전역은 `Ehr` 하나. 각 파일은 IIFE로 감싸고 공개 표면만 붙인다.

```js
// src/theme.js — 일반 모듈 패턴
(function (Ehr) {
  'use strict';

  const STYLE_ID = 'ehr-work-style';
  const THEME = { /* … */ };
  const STYLE_CSS = `/* … */`;
  function injectStyle(doc) { /* … */ }

  Ehr.theme = { THEME, STYLE_CSS, STYLE_ID, BADGE_KEY, injectStyle };
})(globalThis.Ehr = globalThis.Ehr || {});
```

```js
// src/calc.js — UMD 유지 (node 테스트가 require 해야 함)
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; // node (test)
  (root.Ehr = root.Ehr || {}).calc = api;                                 // content script
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  /* … */
});
```

소비 측은 파일 상단에서 구조분해한다 (현행 `content.js` 264-270행과 동일한 패턴):

```js
// src/badges.js 상단
const { minToText, durationToMin, badgeModel } = Ehr.calc;
const { THEME, BADGE_KEY } = Ehr.theme;
```

**전역 이름 변경**: `globalThis.EhrCalc` → `Ehr.calc`. 디버그 주입 스크립트(scratchpad)가 `window.EhrCalc`로 로드 여부를 판별하므로 함께 고친다.

### 2.4 Runtime Flow (변경 없음 — 참고용)

```
DOMContentLoaded ─▶ init() ─┬─ run() 즉시 1회
                            ├─ setInterval(run, 1500)
                            └─ setInterval(keepAlive, 300000)

run() ─▶ findWorkDoc() ─▶ injectStyle(doc)
                       ─▶ getWorkData(doc) ─▶ injectBadges(doc, workMap)
                                            ─▶ renderMinworkWidget(doc, workMap)
```

v0.1과 달리 **실행 시점이 전혀 바뀌지 않는다** (동적 import의 프로미스 지연이 없으므로). v0.1 §5.3(비동기성 논의)은 폐기된다.

---

## 3. Module Specifications

> **§3의 모든 이름은 1차 패스 시점 기준이다.** 2차 패스에서 `zoneFor → judgeZone` 등으로 바뀐다 (§5.4). 두 절이 다른 이름을 쓰는 것은 모순이 아니라 시점 차이다.

### 3.1 `src/calc.js` (195줄) — 이동만

현 `lib/calc.js`를 **내용 변경 없이** `src/`로 옮긴다. 유일한 변경은 §2.3의 네임스페이스 부착(`root.EhrCalc` → `(root.Ehr ||= {}).calc`).

공개 표면 13종 (전부 테스트 대상):

| 분류 | Export |
|------|--------|
| 시간 파싱 | `hmToMin`, `spanMinutes`, `durationToMin`, `minToText`, `isFridayYmd` |
| 휴게 규정 | `estimateBreak` |
| eHR 파싱 | `parseSummaryText`, `parseCard`, `buildWorkMap` |
| 월간 계산 | `isMonthConsistent`, `computeProjection`, `zoneFor` |
| 뱃지 결정 | `badgeModel` |

**불변 조건**: 이 파일은 `document`·`window`·`new Date()`를 참조하지 않는다. `todayYmd()`가 여기 들어오지 않는 이유다 (§3.5).

### 3.2 `src/theme.js` (~250줄)

의존 없음. 스타일 토큰과 CSS, 그리고 여러 모듈이 공유하는 DOM 식별자의 단일 출처.

| Export | 종류 | 현행 위치 | 비고 |
|--------|------|-----------|------|
| `THEME` | const object | 16-35 | 색상·폰트 토큰 |
| `STYLE_CSS` | const string | 37-262 | `${THEME.*}` 보간 유지 (Plan §6 결정) |
| `BADGE_KEY` | const string | 8 | `'ehr-work-badge'` — badges와 공유 |
| `STYLE_ID` | const string | 9 | `'ehr-work-style'` — injectStyle 내부용이나 함께 이동 |
| `injectStyle(doc)` | function | 296-302 | `STYLE_CSS`·`STYLE_ID`와 같은 파일에 두는 게 자연스러움 |

**`BADGE_KEY` 배치 근거**: 현행 8행에서 설정 상수와 함께 선언되어 있으나 실사용처는 `colorPlanTime`(288)과 `injectBadges`(605, 618, 626, 645) — 즉 CSS 클래스명이다. `STYLE_CSS`가 `.ehr-work-badge` 셀렉터를 하드코딩하므로 같은 파일에 두는 것이 Plan FR-11(단일 출처)에 맞다.

### 3.3 `src/scrape.js` (~65줄)

`const { buildWorkMap, parseSummaryText } = Ehr.calc;`

DOM **읽기 전담**. 이 계층은 DOM을 쓰지 않는다 — 읽어서 평범한 객체를 반환할 뿐이고, 해석은 `calc.js`가 한다.

| Export | 시그니처 | 현행 위치 |
|--------|----------|-----------|
| `findWorkDoc` | `() => Document \| null` | 304-321 |
| `getWorkData` | `(doc) => Record<ymd, WorkInfo> \| null` | 323-356 |
| `parseSummary` | `(doc) => Summary \| null` | 382-386 |

타입 형태 (JSDoc용 참고, 실제 TS 아님):

```
WorkInfo   = { isRestDay, workTime, duration, planShort, planSpanMin, baseMin, breakMin }
Summary    = { officialMin, sojungMin, minimumMin }
Projection = { mode: 'past'|'current', planMin, actualMin, totalMin }
```

v0.1과 달리 `isMonthConsistent`·`computeProjection`은 여기 없다 — 이미 `calc.js` 소속이다 (§0 #4).

### 3.4 `src/badges.js` (~85줄)

```js
const { minToText, durationToMin, badgeModel } = Ehr.calc;
const { THEME, BADGE_KEY } = Ehr.theme;
```

| Export | 시그니처 | 현행 위치 |
|--------|----------|-----------|
| `injectBadges` | `(doc, workMap) => void` | 601-654 |

모듈 내부 (노출 안 함):

| 이름 | 현행 위치 | 비공개 근거 |
|------|-----------|-------------|
| `planColorFor` | 272-279 | `injectBadges`(633)와 `colorPlanTime`(285)만 사용 — 두 호출처 모두 이 파일 안 |
| `PLAN_TIME_RE` | 283 | `colorPlanTime` 전용 |
| `colorPlanTime` | 284-294 | `injectBadges` 전용 |

### 3.5 `src/minwork.js` (~230줄)

```js
const { minToText, isMonthConsistent, computeProjection, zoneFor } = Ehr.calc;
const { parseSummary } = Ehr.scrape;  // v0.3: 구현 중 발견된 의존 (renderMinworkWidget 168행)
```

| Export | 시그니처 | 현행 위치 |
|--------|----------|-----------|
| `renderMinworkWidget` | `(doc, workMap) => void` | 518-599 |

모듈 내부 (전부 비공개 — 현행에서도 이 섹션 밖에서 참조되지 않음):

| 이름 | 현행 위치 |
|------|-----------|
| `MINWORK_ID`, `MINWORK_ZONE`, `MINWORK_ACTUAL_COLOR`, `MINWORK_PLAN_COLOR`, `MINWORK_BTN_ID` | 362-371 |
| `lastMinworkKey`, `minworkOpen`, `minworkEmptyTicks` (모듈 상태) | 372-374 |
| `todayYmd` | 376-380 |
| `ensureMinworkButton`, `updateMinworkButton`, `setMinworkEmpty`, `ensureWidget` | 388-516 |

**캡슐화 이득**: 현행에서 파일 최상단 스코프에 노출된 `let` 3종이 이 모듈에 갇힌다. 리팩터링의 부수 효과가 아니라 목표 중 하나다 (Plan Executive Summary).

**`todayYmd` 배치 근거 (v0.2 변경)**: v0.1은 이를 `time.js`(순수 계층)에 두려 했으나, `new Date()`를 쓰는 **비결정적** 함수다. `calc.js`에 넣으면 §3.1의 불변 조건이 깨지고 테스트가 시계에 의존하게 된다. 유일한 소비자가 `renderMinworkWidget`(541)이므로 이 모듈의 비공개로 둔다. `computeProjection`이 `today`를 인자로 받는 현행 설계가 이미 이 분리를 전제하고 있다.

### 3.6 `src/main.js` (~45줄)

```js
const { injectStyle } = Ehr.theme;
const { findWorkDoc, getWorkData } = Ehr.scrape;
const { injectBadges } = Ehr.badges;
const { renderMinworkWidget } = Ehr.minwork;
```

| 이름 | 종류 | 현행 위치 | 노출 |
|------|------|-----------|------|
| `CHECK_INTERVAL`, `KEEPALIVE_INTERVAL`, `KEEPALIVE_URL` | const | 5-7 | 비공개 |
| `run` | function | 656-669 | 비공개 |
| `keepAlive` | function | 671-681 | 비공개 |
| `init` | function | 683-687 | 비공개 |

파일 말미의 부트스트랩(689-694)도 그대로 이동한다. **`Ehr`에 아무것도 붙이지 않는다** — 이 모듈은 로드되는 순간 실행되는 진입점이다.

### 3.7 `content.js` — 삭제

manifest가 `src/*`를 직접 나열하므로 로더가 불필요하다. 원본은 커밋 `b23390b`와 이후 히스토리에 남는다 (§7).

### 3.8 `manifest.json`

```json
{
  "manifest_version": 3,
  "name": "eHR 근무 달력 표시",
  "version": "1.0",
  "description": "workList 근무 데이터를 달력에 표시합니다",
  "permissions": [],
  "content_scripts": [
    {
      "matches": ["https://suprema.jadehr.co.kr/*"],
      "js": [
        "src/calc.js",
        "src/theme.js",
        "src/scrape.js",
        "src/badges.js",
        "src/minwork.js",
        "src/main.js"
      ],
      "run_at": "document_idle",
      "all_frames": false
    }
  ]
}
```

`web_accessible_resources`는 **필요 없다** (v0.1 대비 삭제) — 동적 import를 쓰지 않으므로 소스 경로를 페이지에 노출할 이유가 없다. v0.1 Plan Risk 4·5(WAR 노출, fingerprinting)가 함께 소멸한다.

배열 순서가 곧 의존 순서다. 이 순서를 바꾸면 `Ehr.calc`가 아직 없는 상태에서 구조분해가 실행되어 `TypeError`가 난다.

---

## 4. 이관 매핑표 (현행 → 목적지)

`content.js` 696행 + `lib/calc.js` 195행 전체가 빠짐없이 어딘가로 가거나 의도적으로 삭제됨을 보이는 표다. **구현 중 이 표를 체크리스트로 쓴다.**

### 4.1 `content.js` (696줄)

| 현행 행 | 내용 | 목적지 | 비고 |
|---------|------|--------|------|
| 1-2 | IIFE 열기 + `'use strict'` | 각 모듈 | 모듈별 IIFE로 분산 (§2.3) |
| 4-7 | `CHECK_INTERVAL`, `KEEPALIVE_INTERVAL`, `KEEPALIVE_URL` | `main.js` | |
| 8 | `BADGE_KEY` | `theme.js` | §3.2 근거 |
| 9 | `STYLE_ID` | `theme.js` | |
| 11-14 | 휴게 규정 블록 주석 | — | **삭제** — `calc.js`에 동일 주석이 이미 있음 (선행 작업의 잔재) |
| 16-35 | `THEME` | `theme.js` | |
| 37-262 | `STYLE_CSS` | `theme.js` | |
| 264-270 | `Ehr.calc` 구조분해 | 각 모듈 | 소비 모듈별로 필요한 것만 재선언 |
| 272-279 | `planColorFor` | `badges.js` | 비공개 |
| 281-294 | `PLAN_TIME_RE`, `colorPlanTime` | `badges.js` | 비공개 |
| 296-302 | `injectStyle` | `theme.js` | |
| 304-321 | `findWorkDoc` | `scrape.js` | |
| 323-356 | `getWorkData` | `scrape.js` | |
| 358-361 | minwork 섹션 헤더 주석 | `minwork.js` | |
| 362-371 | `MINWORK_*` 상수 | `minwork.js` | 비공개 |
| 372-374 | 모듈 상태 3종 | `minwork.js` | 비공개 |
| 376-380 | `todayYmd` | `minwork.js` | §3.5 근거 (v0.1은 `time.js`였음) |
| 382-386 | `parseSummary` | `scrape.js` | |
| 388-416 | `ensureMinworkButton` | `minwork.js` | 비공개 |
| 418-440 | `updateMinworkButton` | `minwork.js` | 비공개 |
| 442-448 | `setMinworkEmpty` | `minwork.js` | 비공개 |
| 450-516 | `ensureWidget` | `minwork.js` | 비공개 |
| 518-599 | `renderMinworkWidget` | `minwork.js` | 공개 |
| 601-654 | `injectBadges` | `badges.js` | 공개 |
| 656-669 | `run` + 메인 루프 주석 | `main.js` | |
| 671-681 | `keepAlive` + 주석 | `main.js` | |
| 683-694 | `init` + 부트스트랩 | `main.js` | |
| 696 | IIFE 닫기 | — | 각 모듈 IIFE가 대체 |

### 4.2 `lib/calc.js` (195줄)

| 현행 | 목적지 | 비고 |
|------|--------|------|
| 전체 | `src/calc.js` | 내용 변경 없음. UMD 부착부만 `root.EhrCalc = api` → `(root.Ehr ||= {}).calc = api` |

### 4.3 부수 수정

| 대상 | 변경 |
|------|------|
| `test/calc.test.js` | `require('../lib/calc.js')` → `require('../src/calc.js')` (1줄) |
| `manifest.json` | §3.8로 교체 |
| scratchpad 디버그 스크립트 | `window.EhrCalc` 판별 → `window.Ehr?.calc`, 주입 파일 목록을 6개로 |

---

## 5. Implementation Notes

### 5.1 구현 순서

작업을 **2개 패스로 분리**하고 **커밋도 분리**한다. 이유는 §5.4.1.

#### 1차 패스 — 모듈 분할 (동작·이름 불변)

의존 방향의 역순으로 — 하위 모듈부터 만들면 각 단계에서 참조 대상이 이미 존재한다.

| # | 단계 | 완료 조건 |
|---|------|-----------|
| 0 | **현재 작업 커밋** ⚠ | `lib/calc.js`·`test/`·`package.json`이 **아직 미커밋**이다. 커밋하지 않고 이관을 시작하면 §7 롤백이 이 작업을 복구 불가능하게 삭제한다 (§7.1) |
| 1 | **기준선 기록** | 현재 화면의 위젯 4개 값·뱃지 수를 캡처 (§6 대조 기준) |
| 2 | `calc.js` 이동 | `git mv lib/calc.js src/calc.js` + 네임스페이스 부착 변경 + 테스트 경로 수정 → `npm test` 31개 그대로 |
| 3 | `theme.js` | 파일 생성, 공개 5종 |
| 4 | `scrape.js` | 파일 생성, 공개 3종 |
| 5 | `badges.js` | 파일 생성, 공개 1종 |
| 6 | `minwork.js` | 파일 생성, 공개 1종 |
| 7 | `main.js` | 진입점 완성 |
| 8 | `content.js` 삭제 + `manifest.json` 교체 | |
| 9 | **검증 (§6)** | 자동 1 + 라이브 11 시나리오 전항 통과 |
| 10 | 커밋 | 여기서 끊는다. 1차 완료 |

v0.1의 0단계(CSP 스파이크)는 **불필요해졌다** — 나열 방식엔 CSP·WAR 리스크가 없다.

2단계를 먼저 하는 이유: 테스트가 붙어 있는 유일한 모듈이라, 여기서 `npm test`가 통과하면 이후 단계의 안전망이 확보된다.

#### 2차 패스 — 변수명 정리 (§5.4)

| # | 단계 | 완료 조건 |
|---|------|-----------|
| 11 | `calc.js` rename + 테스트 동시 수정 | `npm test` 31개 (29 pass / 2 RED) |
| 12 | `theme.js` → `scrape.js` → `badges.js` → `minwork.js` → `main.js` 순차 rename | 파일 하나 끝낼 때마다 `npm test` |
| 13 | 디버그 스크립트 갱신 | scratchpad 주입 스크립트의 API 이름 반영 |
| 14 | **재검증 (§6)** | 1차와 **동일한 기준선**에 대조 |
| 15 | 커밋 | 2차 완료 |

### 5.2 1차 패스에서 허용되는 유일한 코드 변경 4건

이 4건 외에 함수 본문을 건드리면 그건 리팩터링이 아니라 재작성이다.

| # | 변경 | 성격 |
|---|------|------|
| 1 | 파일별 IIFE 래퍼 + `'use strict'` 추가 | 기계적 |
| 2 | 파일 상단에 `Ehr.*` 구조분해 추가 | 기계적 |
| 3 | 파일 말미에 `Ehr.<name> = { … }` 부착 추가 | 기계적 |
| 4 | `calc.js`의 UMD 부착 대상 변경 (`EhrCalc` → `Ehr.calc`) | 기계적 |

**1차에서 변수명을 건드리지 않는다.** 이름 정리는 2차의 일이다.

### 5.3 알려진 이슈는 그대로 둔다

Plan §2.2에 따라 다음은 **발견해도 고치지 않는다**:

- `estimateBreak`의 12h 초과 = 90분 (eHR 실측은 60분) — 사용자 결정으로 현행 유지 확정
- 휴일근무일이 "휴무" 뱃지로만 표시되는 건 — `test/calc.test.js`에 RED 테스트로 고정됨
- 오늘 뱃지가 카드 계획시간 대신 실제 출근시각을 쓰는 건 — RED 테스트로 고정됨

이관 중 눈에 띄면 코드는 유지한다. 리팩터링 커밋에 동작 변경이 섞이면 §6 검증이 무의미해진다.

**RED 테스트 2건은 리팩터링 후에도 계속 실패해야 정상이다.** 갑자기 통과하면 이관 중 동작이 바뀐 것이다.

### 5.4 변수명 정리 (2차 패스) — btw-001

#### 5.4.1 1차와 커밋을 분리하는 이유

변수명 변경은 동작을 바꾸지 않지만 **거의 모든 줄을 건드린다**. 모듈 분할과 같은 커밋에 섞으면 §6 검증에서 값이 틀어졌을 때 "파일을 옮기다 깨진 것"과 "이름을 바꾸다 깨진 것"을 구분할 수 없다. 동작 동일성이 유일한 성공 기준인 작업에서 원인 규명 수단을 잃는 것은 §1.1과 충돌한다.

분리하면 각 패스가 독립적으로 되돌려지고, 1차 커밋이 2차의 비교 기준선이 된다.

#### 5.4.2 원칙

- **단축어 금지**: 도메인에서 통용되는 것(`ymd`, `HH:mm`)이라도 변수명에서는 풀어 쓴다
- **단위를 이름에 담는다**: `Min`은 minute인지 minimum인지 모호하다 — `minimumMin`이 실제로 "minimum minutes"인 것이 이 규칙의 근거다. 분 단위는 전부 `…Minutes`
- **DOM 표준 이름은 예외**: `dt`/`dd`는 HTML 요소명이므로 유지한다
- **동작 변경 0**: 이름만 바꾼다. 로직·구조는 1차 결과 그대로

#### 5.4.3 `calc.js` 공개 API

| 현재 | 변경 후 | 비고 |
|------|---------|------|
| `hmToMin` | `hourMinuteToMinutes` | |
| `spanMinutes` | `minutesBetween` | `(start, end)` 두 시각 사이의 분 |
| `durationToMin` | `durationToMinutes` | |
| `minToText` | `minutesToText` | |
| `isFridayYmd` | `isFriday` | 인자가 ymd임은 파라미터명이 말한다 |
| `estimateBreak` | `estimateBreakMinutes` | 반환 단위 명시 |
| `zoneFor` | `judgeZone` | "판정"이 실제 역할 |
| `badgeModel` | `buildBadgeModel` | 동사로 — 만들어 반환하는 함수 |
| `parseSummaryText` | (유지) | |
| `parseCard` | (유지) | |
| `buildWorkMap` | (유지) | |
| `isMonthConsistent` | (유지) | |
| `computeProjection` | (유지) | |

#### 5.4.4 데이터 형태 필드 (`*Min` → `*Minutes`)

`Summary`, `Projection`, `WorkInfo` 세 형태의 필드명을 일괄 변경한다. **`test/calc.test.js`의 단언이 이 이름들을 직접 쓰므로 동시에 수정한다.**

| 형태 | 현재 | 변경 후 |
|------|------|---------|
| `Summary` | `officialMin`, `sojungMin`, `minimumMin` | `officialMinutes`, `sojungMinutes`, `minimumMinutes` |
| `Projection` | `planMin`, `actualMin`, `totalMin` | `planMinutes`, `actualMinutes`, `totalMinutes` |
| `WorkInfo` | `planSpanMin`, `baseMin`, `breakMin` | `planSpanMinutes`, `baseMinutes`, `breakMinutes` |
| `BadgeModel` | `spanMin`, `breakMin`, `workMin` | `spanMinutes`, `breakMinutes`, `workMinutes` |

`WorkInfo.isRestDay`, `.workTime`, `.duration`, `.planShort`, `BadgeModel.kind`, `.workText`는 단축어가 아니므로 유지한다.

#### 5.4.5 지역변수·상수

| 현재 | 변경 후 | 위치 |
|------|---------|------|
| `doc` | `workDocument` | 전 모듈 |
| `f` | `frame` | `findWorkDoc` |
| `el` | `element` | 다수 |
| `b` | `button` | `updateMinworkButton` |
| `dl` | `detailList` | `getWorkData` |
| `raws` | `rawCards` | `getWorkData` |
| `info` | `dayInfo` | `computeProjection`, `injectBadges` |
| `m` (badgeModel 결과) | `badge` | `injectBadges` |
| `m` (정규식 결과) | `match` | 다수 |
| `state` | `projection` | `renderMinworkWidget` |
| `key` | `renderKey` | `renderMinworkWidget` |
| `diff` | `diffMinutes` | `renderMinworkWidget` |
| `r` | `buttonRect` | `ensureMinworkButton` |
| `pct` | `toPercent` | `renderMinworkWidget` |
| `top` | `peakMinutes` | `renderMinworkWidget` |
| `fg`, `bg`, `bd` | `foreground`, `background`, `borderColor` | `MINWORK_ZONE`, `updateMinworkButton` |
| `lab` | `labelElement` | `updateMinworkButton` |
| `dot` | `dotElement` | `updateMinworkButton` |
| `h`, `m` (시/분) | `hours`, `minutes` | `calc.js` |
| `y`, `d` | `year`, `day` | `calc.js` |

`THEME` 색상 토큰:

| 현재 | 변경 후 |
|------|---------|
| `plan0` | `planZero` |
| `plan4` | `planUpTo4h` |
| `plan8` | `planUpTo8h` |
| `plan12` | `planUpTo12h` |
| `planOv` | `planOver12h` |

`MINWORK_ZONE` 키 (`judgeZone` 반환값이므로 테스트도 함께 수정):

| 현재 | 변경 후 |
|------|---------|
| `under` | (유지) |
| `min` | `minimum` |
| `full` | (유지) |

#### 5.4.6 rename 순서 함정 ⚠

`calc.js`의 `parseCard`·`badgeModel` 안에는 `const spanMin = spanMinutes(start, end);`가 있다. 여기서 **필드/지역변수는 `spanMin → spanMinutes`로, 함수는 `spanMinutes → minutesBetween`으로** 바뀐다. 순서를 틀리면 `const spanMinutes = spanMinutes(...)`가 되어 자기 자신을 참조하는 TDZ `ReferenceError`가 난다.

**반드시 함수명(§5.4.3)을 먼저 전부 바꾼 뒤 변수·필드명(§5.4.4~5)을 바꾼다.** 같은 이유로 `minToText`/`durationToMin`도 함수 rename을 선행한다.

이 함정은 `npm test`가 잡아준다 — 12단계에서 파일 하나 끝낼 때마다 테스트를 돌리는 이유다.

#### 5.4.7 범위 밖

`pill`, `split`, `chip`, `swatch`, `tick`, `ruler`는 단축어가 아니라 UI 용어이므로 유지한다. `ehr-` CSS 클래스명은 **변경하지 않는다** — `STYLE_CSS`와 DOM 셀렉터가 맞물려 있어 동작 리스크가 있고, btw-001은 변수명 요청이다.

---

## 6. Test Plan

리팩터링 **전에 기준선을 기록**하고 후에 대조한다 (Plan §4.2). 순서가 뒤집히면 "원래 그랬는지"를 알 수 없다.

**§6 전체를 1차 패스 후와 2차 패스 후에 각각 1회씩, 같은 기준선에 대조한다.**

### 6.1 자동 검증

| # | 항목 | 기대 |
|---|------|------|
| 1 | `npm test` | 31개 중 29 pass / 2 fail(RED 고정 버그) — **숫자가 이것과 다르면 이관 사고** |

1차에서는 테스트 파일이 `require` 경로 1줄만 바뀐다. 2차에서는 API·필드명 변경에 따라 테스트 본문도 바뀌므로, **테스트가 통과한다는 사실만으로는 부족하고 각 단언의 기대값(4802, 5880, 10682 등 숫자)이 그대로인지 확인해야 한다.** 숫자가 바뀌었다면 rename이 아니라 로직을 건드린 것이다.

### 6.2 라이브 검증 (주입 방식 — §1.3.1)

디버그 Chrome에 `src/` 6개 파일을 manifest 순서대로 주입한 뒤 대조한다. **백그라운드 탭은 `setInterval`이 스로틀되므로 `page.bringToFront()`로 `visibilityState: visible` 확보가 선행 조건이다.**

| # | 시나리오 | 확인 항목 | 2026-07-16 기준선 |
|---|----------|-----------|-------------------|
| 1 | 로드 | 콘솔 에러 0건 | pageerror: none |
| 2 | minwork 위젯 | 실적/계획/예상/판정 | 80시간 2분 / 98시간 / 178시간 2분 / 완전 충족 |
| 3 | 위젯 부제 | 소정 대비 증감 | 소정 대비 +1시간 2분 초과 |
| 4 | 눈금 | 최소·소정 라벨 | 최소 169시간 / 소정 177시간 |
| 5 | 뱃지 총량 | 개수 | 31개 |
| 6 | 실근무일 뱃지 | 7/2 텍스트 | `10시간 23분` + `휴게 -1시간` + `계획 09:00~21:00` |
| 7 | 휴무일 뱃지 | 7/11 | `휴무` |
| 8 | 미래 계획일 뱃지 | 7/20 | `예상 11시간` + `휴게 -1시간` |
| 9 | 월 이동 | 8월 재계산 | 실적 20시간 / 계획 152시간 / 예상 172시간 / 최소 충족 |
| 10 | 루프 생존 | 위젯 삭제 → 재생성 | 3초 내 복구 |
| 11 | 중복 주입 없음 | tick 반복에도 1개씩만 | 뱃지·위젯·`<style>` 각 1 |

시나리오 11은 리팩터링 특유의 위험을 겨냥한다 — `STYLE_ID`/`BADGE_KEY` 상수가 이관 중 두 모듈에 중복 정의되면 가드가 무력화돼 매 tick 중복 삽입이 일어난다 (Plan FR-11이 이를 막는 이유).

시나리오 9는 v0.2에서 추가됐다 — 8월 데이터는 연차 3일이 걸려 있어 `computeProjection`의 크레딧 차감 경로를 태운다. 7월만으로는 이 경로가 검증되지 않는다.

---

## 7. Rollback Plan

### 7.1 선행 조건: 이관 전 커밋 (v0.3에서 발견된 결함)

v0.2까지의 롤백 절차는 **오늘 작업을 복구 불가능하게 파괴한다.** 근거:

- `lib/calc.js`, `test/`, `package.json`은 현재 **미커밋 상태**다 (`git status` → `?? lib/`, `?? test/`)
- 커밋 `b23390b`에는 `content.js`와 `manifest.json`밖에 없다
- 따라서 `git mv lib/calc.js src/calc.js` 후 `rm -rf src/`를 실행하면 `calc.js`는 **어떤 커밋에도 존재하지 않는 채로 삭제**된다 — 테스트 31개가 검증하던 계산 로직이 사라진다

**그러므로 §5.1의 0단계(현재 작업 커밋)는 선택이 아니라 롤백 가능성의 전제다.**

### 7.2 롤백 절차

0단계 커밋을 `<baseline>`이라 할 때:

| 상황 | 절차 |
|------|------|
| 1차 패스 실패 | `git reset --hard <baseline>` — `content.js` 원본과 `lib/calc.js`·테스트가 함께 복구됨 |
| 2차 패스(rename) 실패 | `git reset --hard <1차 커밋>` — 모듈 분할 결과는 유지, 이름만 되돌림 |
| 이관 후 뒤늦게 발견된 문제 | `git revert <해당 커밋>` — 패스별 커밋 분리(§5.4.1)가 이것을 가능하게 함 |

나열 방식은 별도 폴백 설계가 필요 없다 — v0.1의 CSP 리스크(폴백 필요 사유)가 이 방식엔 없다.

---

## 8. Open Questions

| # | 질문 | 현재 판단 |
|---|------|-----------|
| 1 | ~~`minwork.js`가 `theme.js`를 import하는가?~~ | **해소** — 코드상 `THEME` 직접 참조 없음. 구조분해 생략 (§2.2) |
| 2 | `src/` 파일명 컨벤션 | 소문자 단수형으로 확정 (Plan §7) |
| 3 | JSDoc 타입 주석 추가 | 이번 범위 밖 — "재작성 금지" 원칙과 diff 크기 때문에 후속으로 |
| 4 | `badges.js`/`minwork.js`의 DOM 렌더 테스트 | 이번 범위 밖 — jsdom 도입이 필요하며 사용자가 순수함수 단위테스트를 택함 (2026-07-16 결정) |

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-07-16 | 초안 — 동적 import 6모듈, 808행 전수 이관 매핑표, CSP 스파이크 선행 | heyoon + Claude |
| 0.2 | 2026-07-16 | **개정** — 동적 import → manifest 나열(검증 수단 보존), `content.js` 삭제, 전역 `Ehr` 1개, `time.js`+`scrape.js` → `calc.js`(테스트 경계) 정합, `todayYmd` 배치 변경, 8월 검증 시나리오 추가 | heyoon + Claude |
| 0.3 | 2026-07-16 | **2차 패스 추가** — 변수명 정리(btw-001)를 별도 패스·별도 커밋으로 분리(§5.4). 공개 API·데이터 필드·지역변수 rename 표 확정, `*Min` → `*Minutes` 규칙 | heyoon + Claude |
