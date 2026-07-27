# refactor-content-js Planning Document

> **Summary**: 808줄 단일 `content.js`를 동적 import 기반 ES 모듈 6개로 분할해 가독성과 변경 안전성을 확보하는 무행동변경 리팩터링
>
> **Project**: jadextention (eHR JaDE 근무 뱃지 Chrome 확장)
> **Author**: heyoon + Claude
> **Date**: 2026-07-16
> **Status**: Draft
> **선행 작업**: minwork-graph (Check 95% 완료) — 이 기능 구현으로 파일이 808줄까지 성장한 것이 리팩터링 동기

---

## Executive Summary

| Perspective | Content |
|-------------|---------|
| **Problem** | `content.js` 한 파일에 스타일 토큰·CSS 250줄·시간 계산·DOM 스크래핑·뱃지 렌더·위젯 렌더·메인 루프가 모두 들어 있다. minwork-graph 추가로 808줄이 되면서 특정 로직을 찾는 데 스크롤 탐색이 필요하고, 관련 없는 코드가 한 스코프를 공유해 변경 시 영향 범위 판단이 어렵다. |
| **Solution** | Chrome MV3 content script의 동적 import 패턴(`import(chrome.runtime.getURL(...))`)으로 빌드 도구 없이 진짜 ES 모듈 분할. 책임별 6개 파일(theme/time/scrape/badges/minwork/main)로 나누고 의존 관계를 `import` 문에 명시한다. |
| **Function/UX Effect** | 사용자 관점 변화 없음 — 뱃지·위젯·keep-alive 동작이 리팩터링 전후 동일하다. 개발자 관점에서는 "휴게 규칙 수정"이 `time.js` 한 파일로, "위젯 레이아웃 수정"이 `minwork.js` 한 파일로 좁혀진다. |
| **Core Value** | 다음 기능 추가·규칙 수정 시 읽어야 할 코드량과 실수로 깨뜨릴 수 있는 범위가 줄어든다. 특히 DOM 의존이 없는 `time.js`가 분리되어 회사 휴게 규정 로직을 독립적으로 검증할 수 있게 된다. |

---

## 1. Overview

### 1.1 Purpose

동작을 일체 바꾸지 않으면서 `content.js`를 책임별 모듈로 분할해, 이후 변경의 탐색 비용과 위험을 낮춘다.

### 1.2 Background

- 현재 [content.js](../../../content.js)는 808줄 단일 IIFE다. 초기에는 달력 뱃지 주입만 하던 파일이었으나 minwork-graph 기능(위젯 ~290줄 + CSS ~190줄)이 더해지며 커졌다.
- 파일 내 관심사는 이미 뚜렷하게 나뉘어 있다 — 주석 구분선(`// ── 시간 계산 유틸 ──`)이 사실상 모듈 경계 역할을 하고 있다. 즉 **경계를 새로 설계하는 게 아니라 이미 있는 경계를 파일로 승격**하는 작업이다.
- `STYLE_CSS` 하나가 250줄(파일의 약 31%)로 가장 큰 덩어리이며, 실질 로직을 읽으려면 이를 건너뛰어야 한다.
- 빌드 도구·`node_modules`·lint 설정이 없는 프로젝트다. 이 무빌드 성질은 "확장 폴더를 그대로 로드하면 끝"이라는 장점이라 유지한다.

### 1.3 Related Documents

- 기존 구현: [content.js](../../../content.js), [manifest.json](../../../manifest.json)
- 선행 기능 Plan: [minwork-graph.plan.md](minwork-graph.plan.md)
- 선행 기능 Design: [minwork-graph.design.md](../../02-design/features/minwork-graph.design.md)
- 선행 기능 Analysis: [minwork-graph.analysis.md](../../03-analysis/minwork-graph.analysis.md) (Match Rate 95%)

---

## 2. Scope

### 2.1 In Scope

- [ ] `content.js`를 로더 한 줄로 축소하고, 실제 코드를 `src/` 하위 6개 ES 모듈로 이관
- [ ] `manifest.json`에 `web_accessible_resources` 추가 (동적 import 전제 조건)
- [ ] 모듈 간 의존을 `import`/`export`로 명시 (전역 네임스페이스 금지)
- [ ] `minwork.js`의 모듈 지역 상태 3종(`lastMinworkKey`, `minworkOpen`, `minworkEmptyTicks`)을 해당 모듈에 캡슐화
- [ ] 리팩터링 전후 동작 동일성을 실제 eHR 화면에서 검증

### 2.2 Out of Scope

- **동작 변경 일체** — 버그 수정, 기능 추가, 성능 개선을 이번 작업에 섞지 않는다. 동작이 바뀌면 "리팩터링이 깨뜨린 것"과 "의도한 변경"을 구분할 수 없게 된다.
- 알려진 이슈 수정: 휴게 12h 초과 규칙 불일치(현행 90분 vs eHR 실측 60분), 휴일근무일이 "휴무" 뱃지로 표시되는 건 — 둘 다 minwork-graph에서 Out of Scope로 확정된 상태를 그대로 유지
- 번들러(esbuild 등) 도입 — 무빌드 유지가 이 프로젝트의 장점
- `STYLE_CSS`의 별도 `.css` 파일 분리 — `THEME` 토큰 보간이 깨지고 비동기 로딩이 추가되어 득보다 실이 큼 (§6 결정 참조)
- 테스트 프레임워크 도입 — `time.js` 분리로 가능해지지만 이번 범위 밖 (§8 후속 후보)

---

## 3. Requirements

### 3.1 Functional Requirements

| ID | Requirement | Priority | Status |
|----|-------------|----------|--------|
| FR-01 | `content.js`는 `import(chrome.runtime.getURL('src/main.js'))` 로더만 남긴다 | High | Pending |
| FR-02 | `manifest.json`에 `web_accessible_resources`로 `src/*.js`를 `https://suprema.jadehr.co.kr/*` 대상에만 노출한다 (`<all_urls>` 금지) | High | Pending |
| FR-03 | `src/theme.js`: `THEME`, `STYLE_CSS`, `injectStyle()` export (현행 17-262, 328-334행) | High | Pending |
| FR-04 | `src/time.js`: `hmToMin`, `spanMinutes`, `durationToMin`, `minToText`, `isFridayYmd`, `estimateBreak`, `todayYmd` export — DOM 의존 0 (현행 265-302, 431-434행) | High | Pending |
| FR-05 | `src/scrape.js`: `findWorkDoc`, `getWorkData`, `parseSummary`, `isMonthConsistent`, `computeProjection` export (현행 338-353, 356-410, 438-489행) | High | Pending |
| FR-06 | `src/badges.js`: `injectBadges` export, `planColorFor`/`colorPlanTime`/`PLAN_TIME_RE`는 모듈 내부 유지 (현행 304-326, 707-766행) | High | Pending |
| FR-07 | `src/minwork.js`: `renderMinworkWidget` export, 상태 3종·`MINWORK_*` 상수·`ensureWidget`/`ensureMinworkButton`/`updateMinworkButton`/`setMinworkEmpty`는 모듈 내부 유지 (현행 412-704행) | High | Pending |
| FR-08 | `src/main.js`: `run`, `keepAlive`, `init` + 설정 상수(`CHECK_INTERVAL`, `KEEPALIVE_INTERVAL`, `KEEPALIVE_URL`) — 진입점 (현행 5-8, 768-806행) | High | Pending |
| FR-09 | 모듈 간 값 전달은 `import`/`export`만 사용. `window`/`globalThis`에 새 전역을 만들지 않는다 | High | Pending |
| FR-10 | 순환 의존 없음: `main → {theme, scrape, badges, minwork}`, `badges → {time, theme}`, `minwork → {time, scrape, theme}`, `scrape → time`, `theme → (없음)`, `time → (없음)` | High | Pending |
| FR-11 | `BADGE_KEY`/`STYLE_ID`처럼 여러 모듈이 참조하는 식별자는 단일 출처(`theme.js`)에서 export하고 중복 정의하지 않는다 | Medium | Pending |

### 3.2 Non-Functional Requirements

| Category | Criteria | Measurement Method |
|----------|----------|-------------------|
| 동작 동일성 | 리팩터링 전후 뱃지 텍스트·색상·위젯 수치·토글 동작이 동일 | 리팩터링 전 화면 캡처 후 대조 (§4.2) |
| 초기 로딩 | 동적 import의 비동기 로딩으로 첫 렌더가 눈에 띄게 늦어지지 않음 | 확장 리로드 후 뱃지 표시까지 체감 확인 |
| 런타임 성능 | 1.5초 tick 비용은 리팩터링 전과 동일 (모듈 분할은 로드 1회, 이후 함수 호출은 같음) | 개발자도구 Performance |
| 파일 크기 | 가장 큰 모듈이 300줄 이하 (`theme.js`는 CSS 상수라 예외적으로 ~270줄 허용) | 육안/`wc -l` |
| 코드 스타일 | 기존 컨벤션 유지 — 한국어 주석, `const` 유틸, `ehr-` 클래스 접두사 | 코드 리뷰 |

---

## 4. Success Criteria

### 4.1 Definition of Done

- [ ] FR-01 ~ FR-11 구현 완료
- [ ] 확장 리로드 후 콘솔 에러 0건 (특히 import 실패·CSP 차단 없음)
- [ ] §4.2 동작 동일성 시나리오 전항 통과
- [ ] `content.js` 원본이 git 히스토리에 남아 있어 언제든 대조 가능 (커밋 `b23390b` 이후 변경분)
- [ ] Gap 분석(`/pdca analyze refactor-content-js`) Match Rate ≥ 90%

### 4.2 검증 시나리오 (동작 동일성 · 수용 기준)

리팩터링 **전에 먼저 현재 화면 상태를 기록**하고, 후에 대조한다. 이 순서가 뒤집히면 "원래 그랬는지"를 알 수 없다.

1. **실근무일 뱃지**: 실적 있는 날 셀에 `실근무 합계 / 휴게 -N / 계획 HH:mm~HH:mm`이 같은 값·같은 색으로 표시
2. **미래 계획일 뱃지**: 계획만 있는 날에 `예상 N시간 M분 / 휴게 -N`, 계획시간 텍스트 색상이 근무시간대별로 동일
3. **휴무일 뱃지**: `휴무` 빨강 뱃지 동일
4. **minwork 위젯**: 토글 버튼 필(색·라벨), 패널의 실적/계획/예상 3개 칩 값, 바 채움 비율, 최소/소정 눈금 위치가 모두 동일
5. **빈 상태**: 데이터 없는 달로 이동 시 빈 상태 메시지 표시 및 버튼 회색 전환 동일
6. **월 이동**: 이전/다음 달 이동 후 재계산·재주입 정상
7. **keep-alive**: 5분 주기 `blank.jsp` 요청이 Network 탭에 계속 발생
8. **중복 주입 없음**: 1.5초 tick이 반복돼도 뱃지·위젯·스타일이 한 번만 삽입됨 (`STYLE_ID`/`BADGE_KEY` 가드 정상 동작)

---

## 5. Risks and Mitigation

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| eHR 페이지의 CSP가 `chrome-extension://` 스크립트 로드를 차단 | High | Low | content script의 격리 세계(isolated world)에서의 동적 import는 페이지 CSP 적용 대상이 아니지만, 구현 착수 직후 **가장 먼저 로더 한 줄만 배포해 로드 성공을 확인**하고 진행. 실패 시 즉시 "manifest 파일 나열" 방식으로 폴백 |
| 동적 import의 비동기성 때문에 첫 tick이 늦어져 뱃지 표시가 지연됨 | Low | Medium | 현재도 1.5초 폴링이라 수십 ms 지연은 체감 불가. `init()`이 즉시 `run()` 1회 실행하는 현행 구조 유지 |
| 분할 중 함수를 옮기다 미묘하게 변형 (인자 누락, 상수 오타) | High | Medium | 로직 재작성 금지 — **잘라내기·붙여넣기 + import 추가만** 수행. §4.2 시나리오로 전수 대조 |
| `web_accessible_resources`로 소스 파일 경로가 페이지에 노출 | Low | High(확정) | 이 확장은 자격증명·비밀값을 담지 않고 코드는 어차피 확장 폴더에서 읽을 수 있음. 노출 범위를 `matches`로 eHR 도메인에 한정해 최소화 |
| 확장 ID를 통한 fingerprinting 가능성 (WAR 부작용) | Low | Low | 사내 도구이고 대상 도메인이 eHR 하나뿐이라 실질 위험 없음 |
| 순환 의존 발생 (예: minwork ↔ scrape) | Medium | Low | FR-10에 의존 방향을 미리 고정. `computeProjection`을 `scrape.js`에 두어 minwork가 scrape에 단방향 의존하게 설계 |

---

## 6. Architecture Considerations

빌드 없는 Chrome 확장(MV3) 단일 content script 구조 — 템플릿의 프레임워크/레벨 선택은 해당 없음.

| Decision | Selected | Rationale |
|----------|----------|-----------|
| 모듈 방식 | 동적 import + `web_accessible_resources` | 무빌드를 유지하면서 진짜 `import`/`export`를 얻음. manifest 나열 방식의 전역 오염·순서 의존을 피하고, 번들러의 빌드 단계를 피함 |
| CSS 위치 | `theme.js`의 템플릿 문자열로 유지 | `.css` 분리 시 `${THEME.font}` 보간이 깨져 CSS 변수로 재작성해야 하고, `fetch`로 비동기 로딩이 추가됨. 게다가 스타일은 iframe 문서에 주입해야 해서 manifest의 `"css"` 필드를 쓸 수도 없음 |
| 상태 관리 | 각 모듈의 모듈 스코프 변수 | 현행 파일 최상단 `let` 3종이 `minwork.js`로 자연스럽게 캡슐화됨 — 분할의 부수 효과가 아니라 이득 |
| `computeProjection` 배치 | `scrape.js` | 순수 계산이지만 `getWorkData`/`parseSummary`의 반환 형태에 강하게 묶여 있음. 데이터 계층에 두어 `minwork.js`가 렌더에만 집중하게 함 |
| 진입점 | `src/main.js` | `content.js`는 로더 역할만 — manifest가 가리키는 파일과 실제 코드의 진입점을 분리 |

### 6.1 목표 모듈 구조

```
content.js                 로더 1줄 (manifest 등록 대상)
manifest.json              web_accessible_resources 추가
src/
  theme.js    ~270줄       THEME, STYLE_CSS, STYLE_ID, BADGE_KEY, injectStyle
  time.js      ~45줄       순수 시간 계산 (DOM 의존 0)
  scrape.js   ~120줄       findWorkDoc, getWorkData, parseSummary,
                           isMonthConsistent, computeProjection
  badges.js    ~75줄       injectBadges (+ 내부: planColorFor, colorPlanTime)
  minwork.js  ~290줄       renderMinworkWidget (+ 내부: 상태 3종, ensureWidget 등)
  main.js      ~40줄       run, keepAlive, init + 설정 상수
```

의존 방향 (단방향, 순환 없음):

```
main ──┬─→ theme
       ├─→ scrape ──→ time
       ├─→ badges ──→ time, theme
       └─→ minwork ─→ time, scrape, theme
```

---

## 7. Convention Prerequisites

- lint/tsconfig 없음 — `content.js`의 기존 스타일을 따른다 (한국어 주석, `const` 유틸 함수, 구분선 주석)
- 기존 IIFE(`(function(){ 'use strict'; ... })()`)는 ES 모듈로 옮기면 불필요 — 모듈은 이미 자체 스코프이고 strict mode가 기본이다
- 클래스 네이밍: `ehr-` 접두사 유지
- 파일명: 소문자 단수형 (`theme.js`, `time.js`) — 기존에 파일이 하나뿐이라 선례 없음, 신규 컨벤션으로 확정
- 기존 주석은 **이관 시 그대로 유지**한다. 특히 회사 휴게 규정 출처(`workframe scheduler.js breakT()`)와 minwork 계산 근거(설계 문서 §4 참조) 주석은 코드만으로 알 수 없는 제약이라 반드시 따라가야 한다

---

## 8. Next Steps

1. [ ] 설계 문서 작성: `/pdca design refactor-content-js` — 모듈별 export 시그니처, 이관 매핑표(현행 행번호 → 목적지), 검증 절차 상세
2. [ ] **선행 스파이크**: 로더 한 줄 + 빈 `src/main.js`만으로 동적 import 로드 성공 확인 (Risk 1 조기 해소)
3. [ ] 리팩터링 전 현재 화면 상태 기록 (§4.2 대조 기준선)
4. [ ] 구현: `/pdca do refactor-content-js`
5. [ ] 동작 동일성 검증 + Gap 분석: `/pdca analyze refactor-content-js`

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-07-16 | 초안 — 동적 import 방식 + CSS theme.js 유지로 확정 (사용자 결정) | heyoon + Claude |
