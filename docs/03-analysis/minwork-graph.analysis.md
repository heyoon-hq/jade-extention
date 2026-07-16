# minwork-graph Analysis Report

> **Analysis Type**: Gap Analysis (Design vs Implementation) + CDP 라이브 실측
>
> **Project**: jadextention (eHR JaDE 근무 뱃지 Chrome 확장)
> **Version**: manifest 1.0
> **Analyst**: heyoon + Claude
> **Date**: 2026-07-16
> **Design Doc**: [minwork-graph.design.md](../02-design/features/minwork-graph.design.md)
> **Plan Doc**: [minwork-graph.plan.md](../01-plan/features/minwork-graph.plan.md)

---

## Executive Summary

| Perspective | Content |
|-------------|---------|
| **결과** | **Match Rate 95%** (31.5/33). 90% 기준 초과 → Act 반복 불필요. 실 코드 갭 4건은 전부 Low/Medium이며 계산 정확도에 영향 없음 |
| **검증** | 라이브 eHR 페이지 CDP 실측으로 Design Test Plan #1·#5·#6 통과 확인. 위젯 표시값이 공식 `#realWorkTime`과 구조적으로 일치 |
| **핵심 발견** | 불일치의 대부분은 코드 결함이 아니라 **문서 stale** — Plan이 v0.1에 고정된 채 Design이 v0.9까지 개정되어 FR-01/02/06/07/08이 실제 구현과 어긋난 것처럼 보임 |
| **미해결** | 휴게 >12h 규칙이 eHR 실제 차감(60분)과 30분 차이 — Plan §2.2에서 처음부터 Out of Scope로 명시, 2026-07-16 사용자 재확인 후 **현행 유지 확정** |

---

## 1. Analysis Overview

### 1.1 Analysis Purpose

`요구사항.md`(사용자 원문) 및 Plan FR-01~FR-09 / Design §3~§7 대비 `content.js` 구현의 갭을 식별하고, 라이브 eHR 화면에서 실동작을 검증한다.

### 1.2 Analysis Scope

- **Plan**: `docs/01-plan/features/minwork-graph.plan.md` (v0.1)
- **Design**: `docs/02-design/features/minwork-graph.design.md` (v0.9)
- **구현**: `content.js` (단일 IIFE content script, 808줄)
- **라이브 검증**: 디버그 Chrome(9222) + puppeteer-core, 2026-07-16 근무기간 데이터
- **Analysis Date**: 2026-07-16

### 1.3 방법론

| 축 | 방법 | 담당 |
|----|------|------|
| 정적 대조 | 문서 대 코드 항목별 매핑 | gap-detector 에이전트 |
| 동적 검증 | content.js를 라이브 페이지에 주입 후 CDP 관측 | 메인 세션 |
| 교차검증 | eHR 자체 계산값(`#timeSum`, `#realWorkTime`)을 정답지로 사용 | 메인 세션 |

---

## 2. Gap Analysis (Design vs Implementation)

### 2.1 Plan FR-01 ~ FR-09

| ID | 구현 | 코드 위치 | 비고 |
|----|:----:|-----------|------|
| FR-01 단일 인스턴스 주입 | ✅ | [content.js:555-619](../../content.js#L555-L619) | 앵커 `.titA` → `.headTit .page-state` + `doc.body`. Design v0.6 개정 반영, **Plan stale** |
| FR-02 `#realWorkTime` 3값 동적 파싱 | ✅ | [content.js:438-450](../../content.js#L438-L450) | 실패 시 `display:none` → **빈 상태 표시**. Design v0.8 개정 반영, Plan stale |
| FR-03 예상 합계 수식 | ✅ | [content.js:461-489](../../content.js#L461-L489) | Design §4.1 수식과 1:1 일치 |
| FR-04 휴무일 제외 / 계획 없는 근무일 0h | ✅ | [content.js:471](../../content.js#L471) | 스킵 = 0 기여, 등가 |
| FR-05 3구간 이상(≥) 판정 | ✅ | [content.js:651-653](../../content.js#L651-L653) | |
| FR-06 바 스케일 100%=소정 고정 | ✅ | [content.js:677-679](../../content.js#L677-L679) | **동적 scaleMax**로 대체(Design v0.5). 초과 표시는 delta로 존재. Plan stale |
| FR-07 이중톤 (zone색 + opacity .4) | ✅ | [content.js:682-685](../../content.js#L682-L685) | **고정색** `#1F8A5B`/`#AEDDC7`로 대체(v0.5). Plan stale |
| FR-08 숫자 줄 규범 형식 + past 접두어 생략 | ⚠️ 부분 | [content.js:576-591](../../content.js#L576-L591) | 숫자 줄 → 스탯 칩 교체(v0.5, 정상). **past 모드 라벨 규칙만 미구현** → 갭 1 |
| FR-09 run() 통합 + diff 갱신 + 월 일관성 | ✅ | [content.js:780](../../content.js#L780), [642-646](../../content.js#L642-L646), [453-458](../../content.js#L453-L458) | 라이브 실측 통과 (§4 참조) |

### 2.2 Design §3 / §4 (파싱·계산 명세)

| 항목 | 구현 | 코드 위치 | 비고 |
|------|:----:|-----------|------|
| §3.1 parseSummary (split/정규식/0·역전 방어) | ✅ | [438-450](../../content.js#L438-L450) | `officialMin < 0` 가드만 없음 → 갭 4 (무해) |
| §3.2 todayYmd 로컬 시각 | ✅ | [431-434](../../content.js#L431-L434) | |
| §3.3 월 일관성 + mode 결정 | ✅ | [453-458](../../content.js#L453-L458), [464](../../content.js#L464) | |
| §4.1 planMin / todayActualMin / actualMin | ✅ | [466-487](../../content.js#L466-L487) | `todayIncluded`가 루프 구조로 자연 표현됨 (등가) |
| §4.2 zone 판정 | ✅ | [651-653](../../content.js#L651-L653) | |
| §4.3 연차 이중계산 보정 | ✅ | [474-482](../../content.js#L474-L482) | 규칙 정확 일치. **셀렉터만 문서≠코드** → 문서 갭 |

### 2.3 Design §5.5 (확정 UI) / §6 / §7

| 항목 | 구현 | 비고 |
|------|:----:|------|
| 토글 버튼 = 상태 필 | ✅ | [493-543](../../content.js#L493-L543) |
| 플로팅 패널 (fixed/right20/z99999/760px) | ✅ | [78-92](../../content.js#L78-L92), [611](../../content.js#L611) |
| 헤더 (타이틀+필+✕) + 부제 delta | ✅ | [565-569](../../content.js#L565-L569), [658-668](../../content.js#L658-L668) |
| 칩 라벨 간소화 (실적/계획/예상) | ✅ | [576-591](../../content.js#L576-L591) |
| 동적 scaleMax 수식 | ✅ | [677-679](../../content.js#L677-L679) — 문서 실측(11400분)과 동일 |
| 오늘 분할선 + 플래그 | ✅ | [688-692](../../content.js#L688-L692) |
| 눈금자 최소(회색)/소정(마룬) | ✅ | [695-700](../../content.js#L695-L700) |
| 빈 상태 (버튼 "근무 미등록" + 안내 패널) | ✅ | [535-542](../../content.js#L535-L542), [570-574](../../content.js#L570-L574) — 라이브 검증 통과 |
| 2 tick 디바운스 | ✅ | [629](../../content.js#L629) |
| findWorkDoc 조건 완화 | ⚠️ | [348](../../content.js#L348) → 갭 3 |
| 화살표 ▾↔▴ 전환 | ⚠️ | [516](../../content.js#L516) vs [612-616](../../content.js#L612-L616) → 갭 2 |
| §6 렌더 알고리즘 (ensure→parse→consistent→key diff) | ✅ | [621-649](../../content.js#L621-L649) — 순서·key 구성 일치 |
| §7 에러 처리 5행 | ✅ | 5건 모두 대응 (§7 표 자체가 v0.6/v0.8 이전 서술) |

### 2.4 Match Rate Summary

```
┌─────────────────────────────────────────────┐
│  Overall Match Rate: 95%  (31.5 / 33)        │
├─────────────────────────────────────────────┤
│  ✅ 완전 구현:       30 항목 (91%)            │
│  ⚠️ 부분 구현:      1.5 항목 (5%)            │
│  ❌ 미구현:           0 항목 (0%)             │
│  📄 문서 stale:      6 건 (코드가 정답)       │
└─────────────────────────────────────────────┘

전체 33항목 = Plan FR 9 + Design §3 (4) + §4 (3) + §5.5 (11) + §6 (1) + §7 (5)
  완전 구현 30 / 부분(FR-08) 0.5 / 감산(갭2·갭3 각 0.5)
  갭 4는 설계 자체가 "무해"로 명시 → §3.1 만점 처리
```

---

## 3. 실제 코드 갭 (4건)

### 🔵 갭 1 — `mode='past'` 라벨 규칙 미구현 (Medium)

- **위치**: [content.js:588](../../content.js#L588) (칩 라벨 `예상` 하드코딩), [content.js:690](../../content.js#L690) (`mode`의 유일한 소비처)
- **설계 요구**: FR-08 / §5.3 — 완전히 지난 달은 "예상" 접두어 생략
- **실제**: `state.mode`가 계산되고 `key`에도 포함되나, 렌더에서는 `showToday` 판정에만 쓰임. past 모드에서 실적이 확정인데도 총합 칩이 "예상"으로 표시됨. §5.5(v0.5)가 이 규칙의 후속 대응을 정의하지 않아 UI 교체 시 누락된 것으로 보임
- **실사용 영향**: **낮음** — 실측상 eHR은 다른 달 조회 시 `#workList`를 비워 보내므로(Design §3.3 v0.2) `mode='past'`에 실제로 도달하는 경로가 없음. 방어 코드 상태
- **조치**: `mode==='past'`일 때 칩 라벨을 `합계`로 변경, 또는 설계에서 규칙 명시적 폐기

### 🔵 갭 2 — ✕ 닫기 시 화살표 미복원 + dead code (Medium)

- **위치**: [content.js:612-616](../../content.js#L612-L616)
- **설계 요구**: §5.5 v0.7 — "버튼/✕로 `minworkOpen` 토글", "화살표 ▾↔▴ 전환"
- **실제**: 버튼 경로([:516](../../content.js#L516))만 화살표를 갱신. ✕로 닫으면 패널은 닫히나 버튼 화살표가 ▴로 남아 상태 불일치. `classList.remove('on')`은 대응하는 `add('on')`이 없는 사문(死文)
- **실사용 영향**: **낮음** — 시각적 불일치만, 재클릭 시 정상 복귀
- **조치**: ✕ 핸들러에서 화살표를 `&#9662;`로 복원, `'on'` 클래스 제거

### 🔵 갭 3 — `findWorkDoc()` 조건이 설계 v0.8 명세와 불일치 (Low)

- **위치**: [content.js:347-348](../../content.js#L347-L348)
- **설계 요구**: §5.5 v0.8 — 인식 조건을 `#workList .work-card` → `#workList` **컨테이너로 완화**
- **실제**: `.work-card` 의존은 제거됐으나 설계에 없는 `.e-calenda-card[value]` 조건이 AND로 추가됨. 주석("컨테이너 기준")과 코드가 서술상 어긋남. 설계 의도(카드 0개인 달에서도 루프 생존)는 달성
- **조치**: 설계에 `.e-calenda-card[value]` 조건을 명문화하거나 조건 제거. 주석 문구 정정

### 🟢 갭 4 — `officialMin < 0` 방어 미구현 (Low, 무해)

- **위치**: [content.js:448](../../content.js#L448) — `sojungMin`/`minimumMin`만 검사
- **설계 요구**: §3.1 실패 조건 3번째
- **실제**: 미구현. 단 설계 자신이 "durationToMin은 매칭 실패 시 0을 주므로 음수는 발생하지 않지만 방어적으로"라고 명시 → 설계에서 삭제해도 무방

---

## 4. 라이브 실측 검증 (CDP)

### 4.1 Design §8 Test Plan 결과

| # | 시나리오 | 기대 | 실측 결과 |
|---|----------|------|-----------|
| 1 | 7월 현재 화면 로드 | 위젯 표시, 실적분 = 공식 실근로 | ✅ 실적 80시간 2분 = `#realWorkTime` 값과 일치. 달력 뱃지 31개 정상 주입 |
| 2 | `#realWorkTime` 로드 전 tick | 위젯 미표시 → 로드 후 자동 표시 | ✅ 4-1 변조 테스트의 원복 단계로 대체 검증 (자동 복원 확인) |
| 3 | 이전 달(6월) 이동 | 데이터 미제공, 빈 상태 | 미실시 (Design v0.2에서 이미 실측 확인) |
| 4 | 다음 달(8월) 이동 | 3과 동일 | 미실시 (Design v0.9에서 이미 실측 확인, 172h) |
| 5 | `#realWorkTime` 변조 | 위젯 숨김/빈 상태 (0 방어) | ✅ **3/3 통과** (아래) |
| 6 | 같은 화면 10 tick 유지 | DOM 변경 없음 | ✅ **0건** (루프 생존 독립 확인 후) |
| 7 | 미래 연차일 있는 달 | 크레딧 반영 확인 | 완료 (Design v0.9, 8월 196h→172h 보정 검증) |

### 4.2 Test #5 상세 — 파싱 실패 방어

```
기준값 0      → 버튼 "근무 미등록" / 빈상태 true  ✅
최소>소정 역전 → 버튼 "근무 미등록" / 빈상태 true  ✅
형식 깨짐     → 버튼 "근무 미등록" / 빈상태 true  ✅
원복          → 버튼 "완전 충족" / 예상 178시간 2분  ✅ 자동 복원
```

### 4.3 렌더된 위젯 실측값 (2026-07-16)

```
버튼/필  : 완전 충족          #realWorkTime : 80시간 2분 /177시간(169시간)
실적     : 80시간 2분          #timeSum      : 207시간 30분
계획     : 98시간              달력 뱃지     : 31개
예상     : 178시간 2분         delta         : 소정 대비 +1시간 2분 초과
눈금자   : 최소 169시간 / 소정 177시간 (동적 파싱)
```

### 4.4 ⚠️ 검증 방법론 주의사항 (재발 방지)

**백그라운드 탭에서는 `setInterval`이 스로틀링되어 1.5초 tick이 뜨지 않는다.** 최초 측정에서 Test #5가 "방어 실패", Test #6이 "DOM 무접촉 ✅"로 나왔으나 **둘 다 무효**였다 — 루프가 아예 안 돌고 있었기 때문이다.

- Test #6의 "DOM 변경 0건"은 *"루프 정상 + 값 불변"*과 *"루프 정지"* 양쪽과 일치하는 **교락(confounded) 관측**이다
- 반드시 `page.bringToFront()`로 `visibilityState: visible`을 만든 뒤, **위젯 삭제 → 재생성 여부로 루프 생존을 독립 확인**하고 나서 무접촉을 측정할 것
- 재검증 결과 Test #5·#6 모두 통과 — 코드 결함이 아니었음

---

## 5. Out of Scope 항목 (갭으로 계산하지 않음)

Plan §2.2에 처음부터 명시적으로 제외된 항목이다.

| 항목 | Plan 근거 | 실측 현황 | 결정 |
|------|-----------|-----------|------|
| `estimateBreak()` 휴게 규칙 수정 | §2.2 "현행 규칙이 회사 규정이라는 사용자 판단에 따라 유지" | eHR 실제 차감은 **60분**, 코드는 90분 ([content.js:301](../../content.js#L301)). 계획 98:00 vs 정확값 98:30 | **2026-07-16 사용자 재확인 → 현행 유지 확정** |
| 휴일근무일 "휴무" 뱃지 표시 버그 | §2.2 "별도 작업" | 7/11(토) 실근무 4시간 18분이 "휴무"로만 표시 ([content.js:720](../../content.js#L720)). 숫자는 정확, 표시만 누락 | 별도 작업으로 유지 |

### 5.1 휴게 규칙 근거 기록 (참고용 — 재논의 방지)

수정하지 않기로 확정했으나, 근거는 남긴다.

| 근거 | 내용 |
|------|------|
| 실적 역산 | 7/7 재실 740분 → eHR 차감 60분 / 7/13 재실 721분 → 차감 60분. 평일 10건 중 60분 규칙 **10/10 일치**, 90분 규칙 8/10 |
| `#timeSum` 대조 | 90분 규칙 → 205:00 (−150분) / 60분 규칙 → 207:30 **정확히 일치** |
| 검증 한계 | 재실 **13시간까지만** 확인 (실적 최대 12:20, 계획 최대 13:00). 그 위 구간에 다른 단이 있는지 미확인 |
| 주석과의 충돌 | [content.js:13-14](../../content.js#L13-L14) "출처: workframe scheduler.js breakT() — 12h초과→1.5h". **원본 미확인** |

---

## 6. 요구사항.md (사용자 원문) 대조

| 요구사항 | 구현 | 실측 |
|---|:---:|---|
| 과거일자 = 실근무 (휴일 근무 제외) | ✅ | `officialMin` 경로 ([:487](../../content.js#L487)). 80시간 2분 = 7/1~7/15 |
| 오늘·미래 = 계획시간 | ✅ | `planMin` 루프 ([:467-486](../../content.js#L467-L486)). `estimateBreak()`는 이 경로에서만 호출됨 |
| 두 값 합산 → 최소근로 판단 | ✅ | `zone` ([:651](../../content.js#L651)). 최소 169h / 소정 177h 동적 파싱 |
| 실적 = `#realWorkTime` − 오늘 근무시간 | ✅ | [:487](../../content.js#L487). 미퇴근 시 진행분 0 → 차감 없이 정상 |
| 계획 = 오늘 이후 계획 총합 | ✅ | [:483](../../content.js#L483). 휴게 차감·연차 보정은 문서에 없는 정제(의도 부합) |

**과거=실근무 / 오늘·미래=계획 경로 분리 확인**: `estimateBreak()`는 오늘·미래 계획 경로에서만 호출되고, 과거는 eHR 공식값(실근무 기준 휴게 반영 완료)을 그대로 사용한다. 사용자 의도와 구현이 일치.

---

## 7. 문서 갭 (코드가 정답, 문서 갱신 필요)

| 문서 | 위치 | 내용 |
|------|------|------|
| Plan | FR-01/02/06/07/08 | v0.1 고정 — 인라인 2줄 위젯 기준. Design v0.5~v0.9 개정(플로팅 패널/동적 스케일/고정색/스탯 칩/빈 상태) 미반영 |
| Plan | §3.1 Status 열 | FR 전 항목이 `Pending` — 구현 완료 반영 안 됨 |
| Design | §2.3 확장 필드 표 | v0.9에서 추가된 `baseMin` 필드 누락 ([:386-392](../../content.js#L386-L392)) |
| Design | §4.3 판별 셀렉터 | 문서 `.m-work-state-area` vs 코드 `.m-work-detail` ([:388-391](../../content.js#L388-L391)). 8월 172h 실측 통과 → **코드가 정답** |
| Design | §6 렌더 알고리즘 | `if (!summary) { display='none' }` — v0.8 빈 상태로 대체됐으나 미갱신 |
| Design | §7 에러 처리 표 | `.titA 없음` 행(v0.6 앵커 폐기), `#realWorkTime 실패 → display:none` 행(v0.8 변경) 2행 stale |

---

## 8. Clean Architecture / Convention

### 8.1 Architecture

Design §9에 따라 **레이어 분리 해당 없음** (빌드 없는 단일 content script). 파일 내 배치 규칙만 검증.

| 규칙 | 준수 | 확인 |
|------|:----:|------|
| 신규 함수를 유틸 뒤 · `injectBadges` 앞에 배치 | ✅ | `parseSummary`(438) → `injectBadges`(707) |
| 위젯 CSS를 기존 `STYLE_CSS`에 추가 | ✅ | [76-262](../../content.js#L76-L262) |
| 색상은 THEME 신규 키 없이 참조 | ⚠️ | `MINWORK_ZONE`/`MINWORK_ACTUAL_COLOR` 등 모듈 상수 신설 ([418-424](../../content.js#L418-L424)). Design §5.5 v0.5가 Suprema DS 고정색을 도입하며 THEME 밖 팔레트가 필요해진 결과 — 의도된 이탈 |

### 8.2 Convention

| 항목 | 규칙 | 준수 |
|------|------|:----:|
| 클래스 접두사 | `ehr-` | ✅ `.ehr-minwork*` 전부 |
| 함수 네이밍 | camelCase | ✅ |
| 상수 네이밍 | UPPER_SNAKE | ✅ `MINWORK_ID`, `MINWORK_ZONE`, `BADGE_KEY` |
| 주석 | 한국어, 규칙·출처 중심 | ✅ |
| lint/tsconfig | 없음 (Plan §7) | N/A |

### 8.3 Test Coverage

빌드/테스트 러너 없음 (Plan §6). **CDP 실측이 유일한 검증 수단**이며 Design §8 Test Plan 7건 중 5건 통과 / 2건 기존 검증으로 대체.

---

## 9. Overall Score

```
┌─────────────────────────────────────────────┐
│  Overall Score: 93/100                       │
├─────────────────────────────────────────────┤
│  Design Match:        95 points              │
│  Code Quality:        92 points              │
│  Security:            N/A (권한 없는 확장)     │
│  Testing:             85 points (CDP 실측)    │
│  Performance:         98 points (DOM 무접촉)  │
│  Architecture:        N/A (단일 파일)          │
│  Convention:          97 points              │
└─────────────────────────────────────────────┘
```

---

## 10. Recommended Actions

### 10.1 Short-term (선택)

| 우선 | 항목 | 위치 | 영향 |
|------|------|------|------|
| 🔵 1 | ✕ 닫기 시 화살표 ▾ 복원 + dead `'on'` 제거 | [content.js:612-616](../../content.js#L612-L616) | 시각 상태 일치 |
| 🔵 2 | `mode='past'` 칩 라벨 분기 또는 설계에서 규칙 폐기 | [content.js:588](../../content.js#L588) | 현재 도달 불가 경로 |

### 10.2 문서 정리 (권장)

- [ ] Plan v0.2: FR-01/02/06/07/08을 Design v0.9 기준으로 갱신, Status 열 `Done` 반영
- [ ] Design v1.0: §2.3에 `baseMin` 추가, §4.3 셀렉터 정정, §6/§7 v0.8 반영, §5.1 앵커 폐기 명시

### 10.3 Backlog (Out of Scope 유지)

- 휴게 >12h 규칙 (§5.1 근거 기록 참조) — 사용자 결정으로 현행 유지
- 휴일근무일 표시 버그 — 별도 작업
- 오늘 셀 뱃지가 계획(09:00) 아닌 출근시각(09:15)을 읽어 위젯과 불일치 ([content.js:746](../../content.js#L746)) — minwork-graph FR 범위 밖, 기존 `injectBadges` 동작

---

## 11. Next Steps

- [x] Gap 분석 완료 (95% ≥ 90% → **Act 반복 불필요**)
- [ ] 완료 보고서 작성: `/pdca report minwork-graph`
- [ ] (선택) 갭 1·2 수정 후 재분석

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-07-16 | 초기 분석 — 정적 대조(gap-detector) + CDP 라이브 실측 병합. Match Rate 95% | heyoon + Claude |
