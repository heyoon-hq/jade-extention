# minwork-graph Design Document

> **Summary**: 근무계획 타이틀 아래 월간 최소근로시간 충족 예측 프로그레스 바 — 계산 수식·파싱 규칙·렌더 알고리즘 상세 설계
>
> **Project**: jadextention (eHR JaDE 근무 뱃지 Chrome 확장)
> **Author**: heyoon + Claude
> **Date**: 2026-07-13
> **Status**: Draft
> **Planning Doc**: [minwork-graph.plan.md](../../01-plan/features/minwork-graph.plan.md)

---

## 1. Overview

### 1.1 Design Goals

- 기존 `content.js`의 구조(1.5초 `run()` 루프, `findWorkDoc()`, `THEME`, 시간 유틸)를 그대로 재사용하면서 위젯 하나를 추가한다
- eHR 공식 값을 기준으로 삼아 **화면의 공식 숫자와 절대 어긋나지 않는** 계산을 보장한다
- 파싱 실패 시 오동작 대신 미표시로 강등 (기존 뱃지와 동일한 실패 모드)

### 1.2 Design Principles

- 로직 이중화 금지: 시간 파싱/휴게 계산은 기존 유틸(`hmToMin`, `spanMinutes`, `durationToMin`, `minToText`, `estimateBreak`, `isFridayYmd`) 재사용
- DOM 쓰기는 계산 결과가 바뀔 때만 (매 tick 읽기는 허용, 쓰기는 diff 후)
- 위젯은 단일 인스턴스 (고정 id), 살아있는 문서 기준으로 매 tick 존재 확인

---

## 2. Architecture

### 2.1 Component Diagram

```
run() ── 1.5초 tick ──┬─ findWorkDoc()          기존: 근무계획 iframe 문서 탐색
                      ├─ getWorkData(doc)        기존: #workList 카드 파싱 → workMap
                      ├─ injectBadges(...)       기존: 달력 셀 뱃지
                      └─ renderMinworkWidget(doc, workMap)   ★ 신규
                           ├─ parseSummary(doc)       #realWorkTime → 공식실근로/소정/최소
                           ├─ computeProjection(...)  예상 합계 + 실적/예상 분해
                           └─ 렌더 (diff 후 DOM 갱신 or display:none)
```

### 2.2 Data Flow

```
#realWorkTime 텍스트 ─▶ parseSummary ─▶ { officialMin, sojungMin, minimumMin }
workMap(card_ymd별)  ─▶ computeProjection ─▶ { totalMin, actualMin, planMin, mode }
                                └─▶ 판정(zone) ─▶ 바 폭/색/이중톤 + 숫자 줄 ─▶ DOM
```

### 2.3 getWorkData() 확장

기존 `workMap[ymd]`에 계획 span 원본이 없으므로 필드 1개를 추가한다:

| 필드 | 타입 | 설명 |
|------|------|------|
| `planSpanMin` (신규) | number | `.plan-time`의 "HH:MM ~ HH:MM"을 `spanMinutes()`로 환산한 값. 계획 없으면 0 |

기존 필드(`isRestDay`, `workTime`, `duration`, `planShort`, `breakMin`)는 변경 없음.

---

## 3. 파싱 명세 (FR-02)

### 3.1 #realWorkTime 파싱 — `parseSummary(doc)`

검증된 실제 innerHTML:
```html
<strong>58시간 4분</strong> /177시간(<span class="text-red">169시간</span>)
```

**textContent 기준 파싱** (마크업 변화에 강건하도록 태그가 아닌 텍스트로 처리):

```
raw = doc.getElementById('realWorkTime')?.textContent   // "58시간 4분 /177시간(169시간)"
[left, right] = raw.split('/')                          // 반드시 2조각
officialMin  = durationToMin(left)                      // "58시간 4분" → 3484
m = right.match(/^\s*(\d+시간(?:\s*\d+분)?)\s*\(([^)]+)\)/)
sojungMin    = durationToMin(m[1])                      // "177시간" → 10620 ("176시간 30분"도 처리됨)
minimumMin   = durationToMin(m[2])                      // "169시간" → 10140
```

**실패 조건** (하나라도 해당하면 `null` 반환 → 위젯 숨김):
- `#realWorkTime` 없음 / `split('/')` 결과가 2조각이 아님 / 정규식 불일치
- `sojungMin <= 0` 또는 `minimumMin <= 0` 또는 `minimumMin > sojungMin` (0 나눗셈·역전 방어)
- `officialMin < 0` (durationToMin은 매칭 실패 시 0을 주므로 음수는 발생하지 않지만 방어적으로)

주의: `officialMin === 0`은 실패가 아님 (월초/미래 달은 실근로 0이 정상).

### 3.2 오늘 판정

```
todayYmd = 로컬 시각 기준 YYYYMMDD 문자열 (예: '20260713')
```
클라이언트 로컬 시계 사용 (사용자·서버 모두 KST). 자정 넘김 근무 중 오차는 허용(Plan §5).

### 3.3 보이는 달 판정 및 일관성 검사 (FR-09)

```
visibleYm = workMap 키들의 YYYYMM — 전부 동일해야 함
```
- workMap의 모든 `card_ymd` 앞 6자리가 동일하지 않으면 → **월 전환 중 tearing**으로 간주, 이번 tick은 렌더하지 않음(이전 상태 유지, 신규 표시도 하지 않음)
- `mode` 결정: `visibleYm < todayYm` → `'past'` (전부 실적), `visibleYm >= todayYm` → `'current'` (오늘 포함 일반식; 미래 달은 자연 퇴화)

> **⚠ 실측 반영 (v0.2)**: 달력을 다른 달로 이동해도 **`#workList`는 비어 있고(카드 0개) `#realWorkTime`은 현재 근무기간 값을 유지**하는 것으로 확인됨 (2026-07-13 CDP 실측). 즉 다른 달은 계산할 데이터 자체가 제공되지 않는다. 따라서:
> - 위젯은 사실상 **항상 현재 근무기간(이번 달) 기준**으로 표시된다 — 다른 달을 보는 중에도 "이번 달 충족 여부"를 계속 보여주는 동작이며, 사용자 목적(이번 달 미달 예방)에 부합
> - `mode='past'` 분기는 데이터가 있는 달이 지난 달인 경우(이론상)를 위한 방어 코드로 유지
> - Plan FR-09의 "보이는 달 기준 재계산"은 "데이터가 있는 달(=현재 근무기간) 기준"으로 정정

---

## 4. 계산 명세 (FR-03, FR-04)

### 4.1 예상 합계 수식 — `computeProjection(summary, workMap, todayYmd)`

```
planMin = Σ  spanMinutes(계획) − estimateBreak(span, isFridayYmd(ymd))
          for card in workMap where:
            ymd >= todayYmd          … 오늘 및 미래
            !isRestDay               … 휴무일 무조건 제외 (실적 있어도)
            planSpanMin > 0          … 계획 없는 근무일은 0h로 자연 포함

todayIncluded = (오늘 카드 존재 && !오늘.isRestDay && 오늘.planSpanMin > 0)

todayActualMin = todayIncluded && 오늘.duration ? durationToMin(오늘.duration) : 0
                 … 오늘 진행분 차감은 "오늘 계획이 planMin에 포함될 때만" (이중계산/과소차감 방지)

actualMin = max(0, officialMin − todayActualMin)     … 확정 실적 (이중톤의 진한 부분)
totalMin  = actualMin + planMin                       … 예상 월 합계
```

- `mode === 'past'`: `planMin`은 자연히 0 (오늘 이후 카드 없음) → `totalMin = officialMin`
- 미래 달: officialMin이 그 달 값(보통 0)으로 파싱되므로 일반식이 그대로 성립

### 4.2 판정 (FR-05, 이상 기준)

```
zone = totalMin >= sojungMin  ? 'full'    (완전 충족, 초록)
     : totalMin >= minimumMin ? 'min'     (최소 충족, 노랑)
     :                          'under'   (미달, 빨강)
```

### 4.3 미래 연차일 보정 (v0.9)

미래 연차는 eHR이 **공식 실근로에 크레딧을 선반영**한다 (실측: 8월 공식 20시간 = 연차 8+8+4h, 실근무 0). 그런데 연차일에도 계획시간이 등록돼 있어 계획 합산에서 또 잡히면 이중 계산 (8월 실측: 196h 과대 → 보정 후 172h, 판정이 완전→최소 충족으로 바뀔 정도).

**판별**: `getWorkData()`가 카드 `.m-work-state-area`에서 `기본=n시간`을 `baseMin`으로 추출. **`baseMin > 0`이고 실근무 기록(duration)이 없는** 오늘 이후 일자 = 연차일. (근무 중인 오늘은 기본이 진행분으로 채워지지만 work-time도 있으므로 오분류 안 됨)

**규칙** — 크레딧은 공식 값에 이미 있으므로 계획 쪽에서 차감:

| 유형 | 카드 신호 | 계획 기여분 |
|------|-----------|------------|
| 전일 연차 — 연차휴가(1일) | 기본 ≥ 8시간 | **0** (출근 안 함) |
| 부분 연차 — 연차휴가(n시간) | 기본 = n < 8시간 | **계획근무 − n** (나머지만 근무) |
| 일반 근무일 | 기본 = 0 | 계획근무 그대로 |

실측 검증 (2026-07-14): 8월 = 실적 20h + 계획 152h = 172h [최소 충족, 소정 −5h] ✓, 7월 회귀 무변화(175:51) ✓

---

## 5. UI/UX Design

> **⚠ v0.5에서 전면 교체됨**: 아래 §5.1~5.4는 초기 설계(2줄 미니 위젯)이며, 사용자가 Claude Design으로 제작한
> **"근무시간 바 개선.dc.html"** (프로젝트 `857048eb-2d09-4201-a7d6-d7ed41791aea`, Suprema Design System 토큰 기반)로 대체되었다.
> 현재 구현 기준은 §5.5 참조. 계산 로직(§3~4)과 갱신/숨김 규칙(§6~7)은 변경 없음.

### 5.1 삽입 위치와 구조 (FR-01)

- 앵커: `doc.querySelector('.titA')` (검증됨: h2 "근무계획" 1개, `div.headTit` 내부)
- 삽입: `titA.insertAdjacentElement('afterend', widget)` — 시각적 위치는 구현 후 CDP 스크린샷으로 확인, 어긋나면 `.headTit` 뒤로 조정
- 위젯 id: `ehr-minwork-widget` (고정). 매 tick `doc.getElementById()`로 **살아있는 문서에서** 재확인 — 없으면 새로 생성·삽입 (SPA가 헤더를 교체해도 복구)

```html
<div id="ehr-minwork-widget" class="ehr-minwork">
  <div class="ehr-minwork-bar">
    <div class="ehr-minwork-fill-actual"></div>   <!-- 진한색: 확정 실적 -->
    <div class="ehr-minwork-fill-plan"></div>     <!-- 연한색: 계획 예상 -->
    <span class="ehr-minwork-marker ehr-minwork-marker-min"></span>   <!-- 최소 지점 -->
  </div>
  <div class="ehr-minwork-text"></div>            <!-- 숫자 줄 -->
</div>
```

### 5.2 바 지오메트리 (FR-06, FR-07)

```
100%      = sojungMin (우측 끝 고정)
actual폭  = min(actualMin, sojungMin) / sojungMin × 100%
plan폭    = min(totalMin, sojungMin) / sojungMin × 100% − actual폭   (actual 뒤에 이어붙임)
최소 마커 = left: minimumMin / sojungMin × 100%   (예: 169/177 ≈ 95.5%)
```
- `totalMin > sojungMin`이면 바는 100%에서 캡, 초과분은 숫자로만
- 색상 (기존 THEME 토큰 재사용):

| zone | 실적(진한) | 예상(연한) | 라벨 |
|------|-----------|-----------|------|
| under | `#E8706D` (planOv) | 동일 색 40% 투명 | 미달 |
| min | `#E8A93A` (plan4) | 동일 색 40% 투명 | 최소 충족 |
| full | `#4DB898` (plan12) | 동일 색 40% 투명 | 완전 충족 |

바 트랙 배경 `#F4F3F9`(planned.bg), 높이 8px, radius 4px, 마커는 2px 세로선 `#9590AA`(muted).

### 5.3 숫자 줄 규범 형식 (FR-08)

```
mode='current': 월말 예상 {minToText(totalMin)} / 최소 {minToText(minimumMin)} · 소정 {minToText(sojungMin)} [{라벨}]
초과 시 뒤에:   (+{minToText(totalMin − sojungMin)} 초과)
mode='past':   "월말 예상 " 접두어 생략
```
예: `월말 예상 135시간 30분 / 최소 169시간 · 소정 177시간 [미달]`
폰트: `THEME.fontSub`(11px), 라벨 부분만 zone 색으로 강조.

**범례 줄 (v0.3 추가, v0.4 문구 개선)** — 숫자 줄 아래 10px, muted 색:
```
■ 지금까지 근무 {minToText(actualMin)} + ■ 남은 계획 {minToText(planMin)}
```
- 첫 ■는 zone 색 원색(진한 부분), 둘째 ■는 동일 색 opacity .4 (연한 부분) — 바의 이중톤과 1:1 대응
- 가운데 `+`로 덧셈 관계를 명시 (지금까지 근무 + 남은 계획 = 월말 예상)
- `planMin === 0`(전부 실적인 달)이면 범례 생략
- 근거: 사용자 피드백 2건 — ① 연한 부분이 빈 트랙처럼 읽힘 → 범례 추가, ② "실적/계획" 용어가 직관적이지 않음 → "지금까지 근무/남은 계획" + 덧셈 표기

### 5.4 숨김 규칙

- `parseSummary()` 실패 → `widget.style.display = 'none'` (제거하지 않음 — 캐시 유지)
- 다음 tick에 파싱 성공하면 `display` 복원 + 재렌더

### 5.5 확정 UI — Claude Design "근무시간 바 개선" (v0.5) + 플로팅 전환 (v0.6)

**v0.6 변경**: 인라인 카드 → **우측 상단 플로팅 패널** (사용자 요청 — 화면 공간 절약, 필요할 때만 열람)
**v0.7 변경**: 토글 버튼을 아이콘 → **상태 필 버튼**으로 (사용자 목업 반영 — 패널을 열지 않아도 판정이 보임)

- **토글 버튼**: `.headTit .page-state`(즐겨찾기·새로고침 아이콘 그룹) 맨 앞에 `#ehr-minwork-btn` 추가
  - 형태: `● {판정라벨} ▾/▴` 필 — zone 색(fg/bg/border)을 매 렌더마다 반영, 데이터 없으면 회색 "근무 현황"
  - 클릭 시 패널을 **버튼 바로 아래**(`top = 버튼 bottom + 8px`)에 정렬해 표시, 화살표 ▾↔▴ 전환
- **패널**: `position:fixed; right:20px; z-index:99999`, width 760px (max `100vw−40px`), shadow-lg, `doc.body`에 부착
  - 헤더: `근무계획` 타이틀(좌) + 상태 필(라벨만) + ✕(우), 헤더 아래 부제로 `소정 대비 ±X 초과/부족`
  - 칩 라벨 간소화: `실적 / 계획 / 예상` — "이미 근무/남은 계획" 설명은 하단 범례로 이동, "오늘 기준" 범례 항목 제거
- **상태 규칙 (v0.8 개정)**: 기본 숨김, 버튼/✕로 `minworkOpen` 토글. 데이터가 없어도 패널은 열리며 **빈 상태**를 표시
- **빈 상태 (v0.8)**: 다른 달 조회(카드 0개) 또는 `#realWorkTime` 파싱 불가 시
  - 버튼: 회색 필 `● 근무 미등록 ▾`
  - 패널: 헤더(근무계획+✕) 유지, 수치 영역 대신 달력 아이콘(`mdi-calendar-blank`) + "등록된 근무 데이터가 없습니다" + 안내 부제
  - 월 전환 직후 1 tick 유예(2 tick 디바운스)로 깜빡임 방지, 데이터 복귀 시 자동 복원
  - 전제 수정: `findWorkDoc()`의 화면 인식 조건을 `#workList .work-card` → `#workList` 컨테이너로 완화 (카드 없는 달에서도 루프가 살아 있어야 빈 상태 갱신 가능 — 기존에는 이전 달 데이터가 화면에 잔류하는 버그)
- 1.5초 루프는 패널이 닫혀 있어도 계산·렌더를 계속 수행 (버튼 필 색 실시간 갱신 + 열 때 즉시 최신값)

카드 내부 구성 (v0.5, radius 14px):

```
┌──────────────────────────────────────────────────────┐
│                       [● 완전 충족 · 소정 대비 +50분 초과]│  ← 상태 필 (우상단, 구간색 bg/border)
│ ┌실적 이미 근무┐   ┌계획 남은 계획┐   ┌예상 합계(마룬)┐ │
│ │ 57시간 20분 │ + │ 120시간 30분│ = │ 177시간 50분  │ │  ← 스탯 칩 3개
│ └────────────┘   └────────────┘   └──────────────┘ │
│              [오늘]                                   │
│ ████████████▌░░░░░░░░░░░░░░░░░░░░░░░░░▒▒▒            │  ← 30px 바: 실적 #1F8A5B + 계획 #AEDDC7
│ ──────────────────────────────┬최소 169시간─┬─────    │  ← 눈금자: 최소(회색 틱)/소정(마룬 틱)
│                                        소정 177시간   │
│ ■ 실적 57시간 20분  ■ 계획 120시간 30분      ○ 오늘 기준 │  ← 범례
└──────────────────────────────────────────────────────┘
```

**초기 설계와 달라진 핵심 규칙:**

| 항목 | 초기 (v0.1~0.4) | 확정 (v0.5) |
|------|----------------|-------------|
| 바 스케일 | 100% = 소정 고정, 초과분 숫자만 (FR-06) | **동적**: `scaleMax = ⌈max(예상,소정,최소)/600⌉×600 + 600` — 초과분도 바 안에 표시 |
| 판정 표시 | 숫자 줄 끝 `[라벨]` | **상태 필**: `{라벨} · 소정 대비 ±X 초과/부족` (구간별 fg/bg/border) |
| 분해값 | 범례 한 줄 | **스탯 칩** `실적 + 계획 = 예상` + 하단 범례 병행 |
| 이중톤 | zone 색 + opacity .4 | 고정색: 실적 `#1F8A5B`(status-success) / 계획 `#AEDDC7` — zone 색은 필에만 |
| 오늘 표시 | 없음 | 실적/계획 경계에 흰 분할선 + "오늘" 플래그 (지난 달·계획 없으면 숨김) |
| 기준선 | 바 위 마커 1개(최소) | 바 아래 눈금자에 최소(회색)/소정(마룬) 틱+라벨, 라벨은 틱 왼쪽 정렬 |

**상태 필 팔레트** (Suprema DS): 미달 `#A12944/#F4E2E5/#E3B9C1`, 최소 충족 `#C7831A/#FBF1DD/#EAD4A6`, 완전 충족 `#1F8A5B/#E7F4EE/#BFE3D1`

실측 검증 (2026-07-13): scaleMax 11400분, 실적 30.18% / 계획 63.42% / 소정 틱 93.16% — 디자인 컴포넌트 DCLogic과 동일 수식 확인.

---

## 6. 렌더 알고리즘 (FR-09)

```
function renderMinworkWidget(doc, workMap):
  summary = parseSummary(doc)
  widget  = ensureWidget(doc)            // getElementById → 없으면 생성·삽입, 실패(titA 없음) 시 return
  if (!summary) { widget.style.display = 'none'; lastKey = null; return }
  if (!isMonthConsistent(workMap)) return          // tearing: 이번 tick 스킵
  state = computeProjection(summary, workMap, todayYmd())
  key = `${state.totalMin}|${state.actualMin}|${summary.sojungMin}|${summary.minimumMin}|${state.mode}`
  if (key === lastKey && widget.style.display !== 'none') return    // 값 불변 → DOM 무접촉
  lastKey = key
  widget.style.display = ''
  ... 바 폭/색/마커/텍스트 갱신 ...
```

- `lastKey`는 모듈 스코프 변수 (기존 IIFE 안)
- `run()` 마지막에 `renderMinworkWidget(doc, workMap)` 한 줄 추가

---

## 7. Error Handling

| 상황 | 처리 |
|------|------|
| `.titA` 없음 (다른 화면/로딩 중) | 위젯 생성 스킵, 다음 tick 재시도 |
| `#realWorkTime` 없음/형식 불일치/기준값 0·역전 | `display:none` |
| workMap 월 불일치 (월 전환 중) | 이번 tick 렌더 스킵 |
| 오늘 카드에 duration 형식 이상 | `durationToMin`이 0 반환 → 차감 없이 안전 |
| 확장 전체 실패 | 기존과 동일: 콘솔 외 사용자 영향 없음 |

---

## 8. Test Plan (CDP 실측 — 빌드/테스트 러너 없음)

| # | 시나리오 | 기대 결과 |
|---|----------|-----------|
| 1 | 7월 현재 화면 로드 | 위젯 표시. `actualMin + planMin` 손계산과 일치, 실적분 = 공식 실근로 − 오늘 진행분 |
| 2 | `#realWorkTime` 로드 전 tick (새로고침 직후) | 위젯 미표시 → 데이터 로드 후 자동 표시 |
| 3 | 이전 달(6월)로 이동 | ~~해당 월 기준 재계산~~ → **실측 결과 다른 달은 workList 데이터 없음.** 위젯은 현재 근무기간 값 유지 (✅ 확인됨) |
| 4 | 다음 달(8월)로 이동 | 3과 동일 — 데이터 미제공, 현재 기간 위젯 유지 |
| 5 | 콘솔에서 `#realWorkTime` 텍스트 임의 변조("0시간(0시간)") | 위젯 숨김 (0 방어) |
| 6 | 같은 화면 유지 10 tick | DOM 변경 없음 (MutationObserver로 확인) |
| 7 | 미래 연차일 있는 달 (기회 되면) | 크레딧 반영 여부 실측 → 미반영이면 후속 조정 |

검증 도구: 디버그 Chrome(9222) + puppeteer-core 스크립트 (scratchpad에 기존 셋업 있음).

---

## 9. Clean Architecture / Conventions

단일 content script라 레이어 분리는 해당 없음. 파일 내 배치 규칙:

| 신규 요소 | 위치 | 네이밍 |
|-----------|------|--------|
| `parseSummary`, `computeProjection`, `renderMinworkWidget`, `ensureWidget` | 기존 유틸 함수들 뒤, `injectBadges` 앞 | camelCase (기존 컨벤션) |
| 위젯 CSS | 기존 `STYLE_CSS` 문자열에 추가 | `.ehr-minwork*` 접두사 |
| 색상 | `THEME`에 신규 키 추가 없이 기존 토큰 참조 | — |
| 주석 | 한국어, 규칙·출처 중심 (기존 스타일) | — |

---

## 10. Implementation Order

1. [ ] `getWorkData()`에 `planSpanMin` 필드 추가
2. [ ] `parseSummary(doc)` 구현 (+실패 조건)
3. [ ] `computeProjection(summary, workMap, todayYmd)` 구현
4. [ ] `STYLE_CSS`에 `.ehr-minwork*` 스타일 추가
5. [ ] `ensureWidget(doc)` + `renderMinworkWidget(doc, workMap)` 구현, `run()`에 연결
6. [ ] CDP 실측 검증 (Test Plan 1~6) 및 스크린샷
7. [ ] `/pdca analyze minwork-graph`

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-07-13 | 인터뷰 확정 명세 기반 상세 설계 | heyoon + Claude |
| 0.2 | 2026-07-13 | 실측 반영: 월 이동 시 타 월 데이터 미제공 → 위젯은 항상 현재 근무기간 기준 (§3.3, §8) | heyoon + Claude |
| 0.3 | 2026-07-13 | 사용자 피드백: 실적/계획 분해 범례 줄 추가 (§5.3) | heyoon + Claude |
| 0.4 | 2026-07-13 | 사용자 피드백: 문구 직관화 — "예상"→"월말 예상", 범례 "지금까지 근무 + 남은 계획" (§5.3) | heyoon + Claude |
| 0.5 | 2026-07-13 | Claude Design "근무시간 바 개선.dc.html" 적용 — 카드형 UI 전면 교체, 동적 스케일, 상태 필, 스탯 칩, 오늘 플래그 (§5.5) | heyoon + Claude |
| 0.6 | 2026-07-13 | 사용자 요청: 인라인 카드 → 우측 상단 플로팅 패널 + .page-state 토글 버튼 (§5.5) | heyoon + Claude |
| 0.7 | 2026-07-13 | 사용자 목업 반영: 토글 버튼을 상태 필("● 완전 충족 ▾")로, 패널 헤더 재구성(타이틀+필+✕, 부제) (§5.5) | heyoon + Claude |
| 0.8 | 2026-07-13 | 사용자 피드백: 데이터 없는 달 빈 상태("근무 미등록" 버튼 + 안내 패널) 추가, findWorkDoc 조건 완화로 잔류 데이터 버그 수정 (§5.5) | heyoon + Claude |
| 0.9 | 2026-07-14 | 미래 연차 이중 계산 보정 — 기본 크레딧 기반 연차일 판별, 전일 연차 계획 제외/부분 연차 차감 (§4.3). 8월 196h→172h 실측 검증 | heyoon + Claude |
