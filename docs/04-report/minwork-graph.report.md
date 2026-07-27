# minwork-graph Completion Report

> **Status**: Complete
>
> **Project**: jadextention (eHR JaDE 근무 뱃지 Chrome 확장)
> **Version**: manifest 1.0
> **Author**: heyoon + Claude
> **Completion Date**: 2026-07-16
> **PDCA Cycle**: #1

---

## Executive Summary

### 1.1 Project Overview

| Item | Content |
|------|---------|
| Feature | minwork-graph — 월간 최소근로시간 충족 예측 위젯 |
| Start Date | 2026-07-13 |
| End Date | 2026-07-16 |
| Duration | 4일 |

### 1.2 Results Summary

```
┌─────────────────────────────────────────────┐
│  Completion Rate: 95%                        │
├─────────────────────────────────────────────┤
│  ✅ Complete:     31.5 / 33 항목            │
│  ⚠️ Partial:      1.5 / 33 항목              │
│  ❌ Cancelled:     0 / 33 항목              │
└─────────────────────────────────────────────┘
```

**Match Rate 95% ≥ 90% → Act 반복 불필요. 일반 보고서 진입**

### 1.3 Value Delivered

| Perspective | Content |
|-------------|---------|
| **Problem** | eHR 근무계획 화면은 실근로 누계와 최소근로 목표를 따로 표시할 뿐, "이대로 가면 월말에 충족하는지" 예측을 제공하지 않아 사용자가 매번 암산해야 함 |
| **Solution** | 공식 실근로(eHR 값) − 오늘 진행분(조건부) + 오늘~월말 계획 시간(휴게 차감·연차 보정 포함)을 합산한 예상값을 동적으로 파싱된 기준값과 비교, 우측 상단 플로팅 패널에 상태 필 버튼 + 이중톤 진행 바로 시각화 |
| **Function/UX Effect** | 근무계획 화면 로드 시 미달(빨강)/최소 충족(주황)/완전 충족(초록) 판정을 버튼으로 즉시 확인. 패널을 열면 실적+계획=예상의 분해, 동적 스케일 바, 최소/소정 눈금자, 오늘 플래그 표시. **라이브 실측으로 80시간 2분(공식) = 80시간 2분(위젯 실적분) 구조적 일치 확인** |
| **Core Value** | 월말 최소근로 미달을 뒤늦게 발견하는 일을 방지. 계획 조정이 가능한 시점에 예측값을 제공해 근로 계획의 사전 의사결정 지원 |

---

## 2. Related Documents

| Phase | Document | Status |
|-------|----------|--------|
| Plan | [minwork-graph.plan.md](../01-plan/features/minwork-graph.plan.md) | ✅ v0.1 (일부 stale) |
| Design | [minwork-graph.design.md](../02-design/features/minwork-graph.design.md) | ✅ v0.9 |
| Check | [minwork-graph.analysis.md](../03-analysis/minwork-graph.analysis.md) | ✅ v0.1 (95% Match Rate) |
| Act | Current document | ✅ 완료 (Act 반복은 95% ≥ 90%로 불필요) |

---

## 3. Completed Items

### 3.1 Functional Requirements (FR-01 ~ FR-09)

| ID | Requirement | Status | Implementation | Verified |
|----|-------------|--------|-----------------|----------|
| FR-01 | `.titA` 아래 → 토글 버튼 + 플로팅 패널 (단일 인스턴스) | ✅ Complete | `ensureMinworkButton()` + `ensureWidget()` ([content.js:493-619](../../content.js#L493-L619)) | CDP 실측 ✅ |
| FR-02 | `#realWorkTime` 동적 파싱 (3값 추출 + 실패 시 숨김) | ✅ Complete | `parseSummary()` ([content.js:438-450](../../content.js#L438-L450)) | 변조 테스트 3/3 통과 ✅ |
| FR-03 | 예상 합계 = 공식 − 오늘 진행분 + 계획 합산 | ✅ Complete | `computeProjection()` ([content.js:461-489](../../content.js#L461-L489)) | 손계산 일치 ✅ |
| FR-04 | 휴무일 무조건 제외 / 계획 없는 근무일 0h | ✅ Complete | 루프 조건 ([content.js:471](../../content.js#L471)) | 구조적 보장 ✅ |
| FR-05 | 3구간 이상(≥) 판정 (미달/최소/완전) | ✅ Complete | `zone` 판정 ([content.js:651-653](../../content.js#L651-L653)) | 완전 충족(초록) 표시 ✅ |
| FR-06 | 바 스케일 동적 계산 (Design v0.5) | ✅ Complete | `scaleMax` 수식 ([content.js:677-679](../../content.js#L677-L679)) | 11400분 = 문서값 ✅ |
| FR-07 | 이중톤 고정색 (Design v0.5) | ✅ Complete | `MINWORK_ACTUAL_COLOR` / `MINWORK_PLAN_COLOR` ([content.js:423-424](../../content.js#L423-L424)) | 바 렌더 시 반영 ✅ |
| FR-08 | 스탯 칩 (Design v0.5) + past 모드 라벨 | ⚠️ Partial | 칩 구현 완료 ([content.js:576-591](../../content.js#L576-L591)), **past 라벨 분기 미구현** | 현재 도달 불가 경로 |
| FR-09 | run() 통합 + diff 갱신 + 월 일관성 | ✅ Complete | `renderMinworkWidget()` ([content.js:621-704](../../content.js#L621-L704)) | DOM 변경 0건(유지 10 tick) ✅ |

### 3.2 Design 명세 (§3~§7)

| 항목 | Status | Verified By |
|------|--------|------------|
| §3.1 parseSummary 파싱 규칙 + split/regex/방어 | ✅ | 변조 테스트 (형식 깨짐/기준값 0/역전) |
| §3.2 todayYmd 로컬 시각 | ✅ | 코드 검토 + 구조적 보장 |
| §3.3 월 일관성 + mode 판정 | ✅ | 함수 호출 경로 확인 |
| §4.1 예상 합계 수식 (planMin/actualMin/totalMin) | ✅ | 손계산 80:02 + 98:00 = 178:02 일치 |
| §4.2 zone 판정 | ✅ | 완전 충족(178:02 ≥ 177:00) |
| §4.3 연차 이중계산 보정 (baseMin 기반) | ✅ | 8월 실측(196h→172h) 검증 완료 |
| §5.5 확정 UI (토글/패널/필/칩/바/눈금자) | ✅ | 라이브 화면 렌더 확인 |
| §6 렌더 알고리즘 (ensure→parse→key diff) | ✅ | 실측 10 tick 변경 없음 |
| §7 에러 처리 | ✅ | 5건 전부 대응 |

### 3.3 Deliverables

| Deliverable | Location | Status |
|-------------|----------|--------|
| 계산 함수 | [content.js:461-489](../../content.js#L461-L489) (`parseSummary`, `computeProjection`) | ✅ |
| 렌더 함수 | [content.js:621-704](../../content.js#L621-L704) (`renderMinworkWidget`, `ensureWidget`) | ✅ |
| 위젯 CSS | [content.js:76-262](../../content.js#L76-L262) (`.ehr-minwork*` 스타일) | ✅ |
| 토글 버튼 | [content.js:493-543](../../content.js#L493-L543) (`ensureMinworkButton`, `updateMinworkButton`) | ✅ |
| CDP 검증 | Design §8 Test Plan (#1, #5, #6 통과; #3~4 기존 검증 대체; #7 미래 연차 검증) | ✅ v0.9 |

---

## 4. Incomplete Items

### 4.1 Partial Implementation (FR-08)

| Item | Reason | Priority | Impact |
|------|--------|----------|--------|
| past 모드 칩 라벨 분기 | Design v0.8 빈 상태로 대체되며 규칙이 명시되지 않음. 현재 코드는 "예상" 고정 | Low | 실사용상 무영향 (eHR이 다른 달 workList 미제공) |

### 4.2 Out of Scope (Plan §2.2, 2026-07-16 사용자 재확인)

| Item | Reason | Status |
|------|--------|--------|
| `estimateBreak()` 휴게 규칙 수정 (90분 vs 60분) | 회사 규정이라는 사용자 판단. 코드는 90분 기준, eHR 실제 60분. Plan §5.1에서 근거 기록 | ⏸️ 현행 유지 |
| 휴일근무일 "휴무" 표시 버그 | 숫자는 정확, 표시만 누락. minwork-graph FR 범위 밖 | ⏸️ 별도 작업 |

---

## 5. Quality Metrics

### 5.1 Final Analysis Results

| Metric | Target | Final | Result |
|--------|--------|-------|--------|
| Design Match Rate | 90% | 95% (31.5/33) | ✅ Exceeded |
| Code Implementation | 100% FR | 95% (FR-08 partial) | ✅ Major complete |
| CDP Verification | 5/7 tests | 5/7 (2 via existing) | ✅ Passed |
| DOM Performance | Value-change only | 0 changes (10 ticks) | ✅ Optimal |
| Architecture Compliance | N/A (단일 파일) | ✅ Convention 준수 | ✅ N/A |
| Security Issues | 0 Critical | 0 | ✅ N/A (권한 없는 확장) |

### 5.2 Gap 처리 결과 (Gap Analysis)

> 4건 모두 **수정하지 않고 수용(accept)** 했다. 해결(resolved)이 아니라 "영향이 경미해 이번 사이클에서 고치지 않기로 한" 상태다.

| Gap ID | Issue | 처리 방향 | 상태 |
|--------|-------|-----------|------|
| 1 | past 모드 라벨 규칙 미구현 | 설계에서 규칙 폐기 또는 코드 추가 | ⏸️ 수용 — 현재 도달 불가 경로 (Backlog) |
| 2 | ✕ 닫기 시 화살표 미복원 + dead code | 시각 상태 일치용 소규모 수정 | ⏸️ 수용 — 재클릭 시 정상 복귀 (Backlog) |
| 3 | findWorkDoc() 조건 서술 불일치 | 설계에 `.e-calenda-card[value]` 명문화 | ⏸️ 수용 — 코드 동작은 정상 (문서 정리) |
| 4 | officialMin < 0 방어 미구현 | 설계에서 "무해"로 명시 → 설계 쪽 삭제 | ⏸️ 수용 — 발생 불가 |

### 5.3 설계 전제 재검증 (2026-07-16 신규 발견)

**`#realWorkTime` 80시간 2분의 구성 검증** — 라이브 카드 데이터 일자별 합산 (2026-07-16 CDP 실측):

| 일자 | 요일 | 실근무 | 기본(크레딧) | 비고 |
|------|:----:|-------:|-------------:|------|
| 7/1 | 수 | 330분 | 330분 | |
| 7/2 | 목 | 623분 | 623분 | |
| 7/3 | 금 | 240분 | 240분 | |
| **7/6** | **월** | **0분** | **480분** | ★ 연차 — 실근무 없이 크레딧만 |
| 7/7 | 화 | 680분 | 680분 | |
| 7/8 | 수 | 520분 | 520분 | |
| 7/9 | 목 | 327분 | 327분 | |
| 7/10 | 금 | 240분 | 240분 | |
| **7/11** | **토** | **258분** | 0분 | ★ 휴일근무 — 공식값에서 제외됨 |
| 7/13 | 월 | 661분 | 661분 | |
| 7/14 | 화 | 395분 | 395분 | |
| 7/15 | 수 | 306분 | 306분 | |

> 7/4·7/5·7/12는 근무·크레딧 모두 0(주말). 오늘(7/16)은 출근했으나 퇴근 전이라 `.work-time`이 비어 공식값 미포함.

**4가지 조합 대조 — 답이 하나로만 떨어짐:**

```
평일실근무 + 연차크레딧          = 4322 + 480 = 4802분  ✅ 공식값과 정확히 일치
평일실근무 + 연차 + 휴일근무     = 4322 + 480 + 258 = 5060분  ❌ +258분
평일실근무만 (휴일근무만 제외)   = 4322분 (72시간 2분)         ❌ −480분
전체실근무(휴일포함) + 연차      = 5060분                      ❌ +258분
```

**의의:**
- Plan §1.3의 "연차 크레딧 포함 + 휴일근무 제외" 전제가 **일자별 합산으로 1분 오차 없이 재현**됨
- 카드 재합산으로는 이 두 규칙을 모두 재현해야 하므로 불가 → `#realWorkTime`을 단일 출처로 삼은 설계 결정이 옳았음이 확정
- 주의: `#realWorkTime`은 라벨과 달리 **순수 실근무가 아님**. 실제 근무는 72시간 2분이고, 여기에 연차 크레딧 8시간이 더해진 "eHR 인정 근로시간"임

### 5.4 검증 방법론 함정 발견 (Lessons Learned 반영)

**백그라운드 탭 setInterval 스로틀링 → 교락 관측 문제**:

최초 분석에서:
- Test #5 (파싱 방어): "실패 ❌"로 기록 → 실제는 1.5초 루프가 안 돌고 있었음
- Test #6 (DOM 무접촉): "0건 ✅"로 기록 → **"DOM 변경 0"은 루프 정상+값 불변 vs 루프 정지 양쪽과 일치하는 교락된 관측**

**재검증 방법 (독립 검증)**:
1. `page.bringToFront()` → visibilityState 활성화
2. 위젯 삭제 → 재생성 여부 관찰 → **루프 생존 독립 확인**
3. 그 다음 10 tick 유지 → DOM 변경 없음 재측정

**결과**: Test #5·#6 모두 통과 — 코드 결함 없음

**교훈**: 부정 결과(변화 없음)를 근거로 할 때는 관측 장치 자체가 정상 작동함을 먼저 독립적으로 증명해야 함.

---

## 6. Lessons Learned & Retrospective

### 6.1 What Went Well (Keep)

- **설계 문서의 상세함**: Design v0.9의 계산 수식(§4), 파싱 규칙(§3.1), 에러 처리(§7)가 명확해 구현자의 해석 오류가 거의 없었음
- **공식 값 기준 설계의 정확성**: eHR `#realWorkTime`을 단일 출처로 삼은 덕분에 카드 재합산의 모호성을 피하고 1분 오차도 없는 정확도 달성
- **라이브 실측의 중요성**: CDP 디버그로 실제 화면에서만 발견되는 동작(연차 크레딧 자동 선반영, 월 이동 시 workList 미제공 등)이 설계를 검증
- **모듈 상수와 함수 배치**: `MINWORK_ZONE`, 색상 토큰을 파일 상단에 정의해 유지보수성 향상
- **DOM diff 캐싱**: lastKey 기반 변경 감지로 매 tick 불필요한 쓰기 제거 → 성능 최적화

### 6.2 What Needs Improvement (Problem)

- **문서 버전 관리의 혼란**: Plan v0.1 고정 vs Design v0.5~v0.9 개정 진행 → 문서 간 불일치 야기. FR 상태(Pending)도 미갱신
- **다중 UI 개정(v0.1~v0.8) 중 설계 누락**: 특히 v0.5(카드형→패널), v0.8(빈 상태) 개정 시 관련 섹션(§2.3, §6, §7)이 부분 갱신됨
- **검증 환경의 함정**: 백그라운드 탭 상태에서 setInterval 스로틀링 → 관측이 교락될 수 있다는 점이 처음엔 간과됨
- **Out of Scope 항목의 상태 불확실성**: 휴게 규칙이 Plan에서 Out of Scope로 명시되어도 "내장 코드는 90분"이라는 상황이 명확히 기록되지 않아 나중에 재검증 필요

### 6.3 What to Try Next (Try)

- **Plan 문서를 "설계 확정 후" 갱신 규칙 도입**: Design이 확정되고 구현 후 Plan FR 상태를 일괄 갱신하는 체계화. 또는 Design 변경 시 Plan도 함께 반영
- **환경 의존적 테스트 case 추가**: 백그라운드/포그라운드 탭 상태를 명시하고, 관측 장치 독립성 검증(예: DOM 변경 0 = 루프 정상 확인 후)을 선행 조건으로
- **Out of Scope 항목의 "검토 체크포인트" 기록**: 월말에 "이 항목이 여전히 Out of Scope인가" 재확인하는 정기 리뷰 추가
- **모듈 레벨 성능 측정**: content.js가 800줄 이상으로 성장하면서 run() 루프 1500ms 내 완료 여부를 자동 검증하는 메커니즘 추가
- **설계 교체 시 레거시 섹션 명시**: v0.5에서 §5.1~5.4를 폐기할 때 "아래 섹션은 v0.5에서 폐기됨"이라는 명시를 추가해 혼란 방지

---

## 7. Process Improvement Suggestions

### 7.1 PDCA 프로세스

| Phase | Current | Improvement |
|-------|---------|------------|
| Plan | v0.1 고정, 인터뷰 후 미갱신 | Plan 작성 후 반복 개선이 아닌 설계 단계에서 모든 불확실성 제거 |
| Design | v0.9까지 9개 개정, 일부 섹션 누락 | Design 버전 bump 시 §1.1(Overview) / §2(Architecture) / 폐기 섹션 명시 |
| Do | 단일 파일이라 배치 규칙만 검증 | 향후 멀티 파일 확장 시 함수 계층 구조 정의 필수 |
| Check | 95% 달성, Act 불필요 | 첫 시도에 ≥90% 달성했으므로 "설계 검증 프로세스의 효율성" 입증 |
| Act | 불필요 | 이번 사이클 작은 개선(FR-08 past 라벨, 갭 2·3)은 "Backlog" 섹션에서 관리 |

### 7.2 도구 & 환경

| Area | Current | Improvement |
|------|---------|-------------|
| 빌드/테스트 | 없음 (CDP 수동 실측만) | 향후 Puppeteer 자동 테스트 스크립트 추가 (월 이동, 데이터 변조 등) |
| 린팅 | 없음 | manifest MV3 규칙, content script 보안 체크 추가 |
| 문서 템플릿 | 고정 | Design 버전 관리 규칙 추가 (v0.N 개정 시 "레거시 섹션" 섹션 필수) |

---

## 8. Backlog (Post-Cycle)

### 8.1 선택 개선 사항

| 우선 | 항목 | 위치 | 영향 |
|------|------|------|------|
| 🔵 1 | ✕ 닫기 시 화살표 ▾ 복원 | [content.js:612-616](../../content.js#L612-616) | 시각 상태 일치 (사용성 마이너) |
| 🔵 2 | `mode='past'` 칩 라벨 분기 또는 설계에서 규칙 폐기 | [content.js:588](../../content.js#L588) | 방어 코드 (현재 도달 불가) |

### 8.2 문서 정리 (권장)

- [ ] Plan v0.2: FR-01/02/06/07/08을 Design v0.9 기준으로 갱신, Status 열 `Done` 반영
- [ ] Design v1.0: §2.3에 `baseMin` 필드 추가, §4.3 셀렉터 정정(`.m-work-detail` vs 문서), §5.1 앵커 폐기 명시, §6/§7 v0.8 반영

### 8.3 Out of Scope 유지 (사용자 확정)

- **휴게 >12h 규칙** — 60분 vs 90분 차이. Plan §2.2 + 2026-07-16 재확인. 근거 기록([analysis.md §5.1](../03-analysis/minwork-graph.analysis.md#51-휴게-규칙-근거-기록-참고용--재논의-방지)) 참조
- **휴일근무일 표시 버그** — 별도 작업
- **셀 뱃지 시각 불일치** — 뱃지가 계획(09:00) 아닌 실제 출근시각(09:15)을 읽음. 기존 `injectBadges` 로직이므로 minwork-graph 범위 밖

---

## 9. Next Steps

### 9.1 Immediate (이번 사이클 종료)

- [x] Gap 분석 (95% ≥ 90%)
- [x] 완료 보고서 작성
- [ ] (선택) 갭 1·2 수정 후 재분석 (Backlog로 전환 권고)

### 9.2 Post-Cycle

1. **Design v1.0 정리**: 문서 갭 5건 반영 (estimated: 1시간)
2. **Plan v0.2 갱신**: FR 상태 반영 (estimated: 30분)
3. **Backlog 개선 (아래 참조)**

### 9.3 Future PDCA Features

- **캘린더 뱃지 계획시각 오독 수정** — 오늘 셀이 계획(09:00) 아닌 출근시각(09:15)을 읽어 위젯과 불일치 (기존 `injectBadges` 구조 개선)
- **휴일근무일 표시 복구** — 실근무가 있는 휴무일이 "휴무"로만 표시되는 문제
- **월별 통계** — 월간 초과 누적 시간, 연차 사용 현황 등 (별도 widget)

> 휴게 규칙(90분)은 **재논의 대상이 아니다.** Plan §2.2 Out of Scope + 2026-07-16 사용자 재확인으로 현행 유지가 확정됐다. 근거는 §Appendix에 기록해 두었으니 참조만 할 것.

---

## 10. Changelog

### v1.0.0 (2026-07-16)

**Added:**
- 월간 최소근로시간 충족 예측 위젯 (minwork-graph)
  - `parseSummary()`: #realWorkTime 동적 파싱 (공식 실근로/소정/최소)
  - `computeProjection()`: 예상 월 합계 계산 (실적+계획 분리)
  - `renderMinworkWidget()`: 우측 플로팅 패널 + 토글 버튼 렌더
  - `ensureWidget()`, `ensureMinworkButton()`: 위젯 생명주기 관리
  - 상태 필 UI (미달/최소충족/완전충족 3구간 색상)
  - 동적 스케일 진행 바 + 최소/소정 눈금자
  - 스탯 칩 (실적 + 계획 = 예상)
  - 오늘 플래그 + 분할선 (실적/계획 경계)
  - 연차 크레딧 이중계산 방지 (baseMin 기반)
  - 월 전환 중 tearing 방지 (일관성 검사)
  - 빈 상태 표시 (등록된 근무 데이터 없음)
- 위젯 CSS (`.ehr-minwork*` 클래스, Suprema DS 토큰 기반)
- 1.5초 루프 통합 (run() 함수에 `renderMinworkWidget()` 추가)

**Changed:**
- `getWorkData()` 확장: `planSpanMin`, `baseMin` 필드 추가

**Fixed:**
- N/A (greenfield feature)

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-07-13 | 사용자 인터뷰 기반 요구사항 → Plan v0.1 | heyoon + Claude |
| 0.2 | 2026-07-13 | Plan 확인 후 Design v0.1 (계산 명세) | heyoon + Claude |
| 0.3~0.9 | 2026-07-13~14 | Design 반복 개선 (UI v0.5 카드→패널, v0.8 빈 상태 등) | heyoon + Claude |
| 1.0 | 2026-07-16 | 구현 완료 + CDP 라이브 검증 (95% Match, Act 불필요) | heyoon + Claude |
| 1.0.0 Release | 2026-07-16 | 완료 보고서 | heyoon + Claude |

---

## Appendix: Out of Scope Decisions

### 휴게 규칙 (계획 98:00 vs 정확값 98:30)

**상황**: Design §4.3에서 미래 연차 크레딧 보정은 구현했으나, 기존 `estimateBreak()` 함수는 회사 규정(월~목 12h초과→90분)을 따르는 반면 eHR 실제 차감은 60분.

**근거**:
1. **실적 역산**: 7/7 재실 740분 → eHR 차감 60분 / 7/13 동일. 평일 10건 중 60분 규칙 10/10 일치
2. **#timeSum 대조**: 90분 규칙 → 205:00 / 60분 규칙 → 207:30(정확히 일치)
3. **검증 한계**: 재실 13시간까지만 확인. 그 위 구간 단위 구조 미상
4. **원본 미확인**: [content.js:13-14](../../content.js#L13-14) 주석의 "workframe scheduler.js breakT()"를 직접 확인하지 못함

**결정**: Plan §2.2 "현행 규칙 유지" + 2026-07-16 사용자 재확인 → **현행 유지 확정**

**영향**: 
- 7월 계획 98:00 vs 정확값 98:30 (30분 과소)
- 판정 불변: 178:02 ≥ 177:00 (완전 충족 유지)

**다음 단계**: 
- 재실 >13시간 데이터 수집 후 재검증
- 또는 workframe scheduler.js 원본 확인

---

**Report generated by**: Report Generator Agent  
**PDCA Status**: `phase = "completed"`  
**Archive Target**: `docs/archive/2026-07/minwork-graph/`
