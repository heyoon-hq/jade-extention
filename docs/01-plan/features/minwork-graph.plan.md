# minwork-graph Planning Document

> **Summary**: 근무계획 화면 타이틀 아래에 월간 최소근로시간 충족 여부를 예측해 보여주는 프로그레스 바 위젯
>
> **Project**: jadextention (eHR JaDE 근무 뱃지 Chrome 확장)
> **Author**: heyoon + Claude
> **Date**: 2026-07-13
> **Status**: Draft
> **요구사항 출처**: Ouroboros 인터뷰 `interview_20260713_020044` (13라운드, 3관점 검증 통과)

---

## Executive Summary

| Perspective | Content |
|-------------|---------|
| **Problem** | eHR 근무계획 화면은 실근로 누계(58시간 4분)와 최소근로시간(169시간)을 따로 보여줄 뿐, "이대로 가면 월말에 최소근로를 채우는지"를 알려주지 않는다. 사용자가 매번 암산해야 한다. |
| **Solution** | 과거 실적(eHR 공식 실근로) + 오늘~월말 계획시간(휴게 차감)을 합산한 예상 월 합계를, 동적 파싱한 최소/소정 기준과 비교해 타이틀 아래 프로그레스 바 + 숫자로 상시 표시한다. |
| **Function/UX Effect** | 화면을 열자마자 미달(빨강)/최소 충족(노랑)/완전 충족(초록)을 한눈에 확인. 이중톤 바로 "확정된 실적"과 "계획 기반 예측"도 구분해서 보인다. |
| **Core Value** | 월말에 최소근로 미달을 뒤늦게 발견하는 일을 방지 — 계획 조정이 가능한 시점에 미리 경고를 받는다. |

---

## 1. Overview

### 1.1 Purpose

내가 과거에 실제 근무한 시간과 오늘·미래에 계획한 시간을 합쳤을 때 이번 달 **최소근로시간을 충족하는지 / 초과인지 / 미달인지**를 근무계획 화면에서 즉시 확인할 수 있게 한다.

### 1.2 Background

- 기존 확장 프로그램은 달력 셀에 일별 근무 뱃지만 주입한다. 월 단위 충족 여부는 제공하지 않는다.
- eHR 우측 패널의 `#realWorkTime`("58시간 4분 /177시간(169시간)")은 **지나간 실적**만 보여줘서, 남은 계획을 반영한 예측은 사용자가 직접 계산해야 한다.
- 실측 검증 결과 eHR 공식 실근로에는 연차휴가 8시간 크레딧이 포함되고 휴일근무는 제외된다 — 카드 재합산으로는 이 규칙을 재현할 수 없어 **공식 값을 기준으로 삼는 방식**으로 확정했다 (인터뷰 중 3관점 검증에서 발견·해결).

### 1.3 Related Documents

- 요구사항 인터뷰: Ouroboros 세션 `interview_20260713_020044`
- 기존 구현: [content.js](../../../content.js) (`getWorkData()`, `estimateBreak()`, 1.5초 `run()` 루프)
- DOM 실측 기록: Claude 메모리 `ehr-minwork-graph-feature.md`

---

## 2. Scope

### 2.1 In Scope

- [ ] `.titA`(근무계획 h2) 바로 아래 월간 진행 위젯 주입 (프로그레스 바 + 숫자 요약, 약 2줄)
- [ ] 예상 월 합계 계산: 공식 실근로 − 오늘 진행분 실적(조건부) + 오늘~월말 비휴무일 계획시간(휴게 차감) 합산
- [ ] `#realWorkTime`에서 소정/최소 기준값 동적 파싱 (매 스캔, 하드코딩 금지)
- [ ] 미달/최소 충족/완전 충족 3구간 판정 및 색상 표시 (이상(≥) 기준)
- [ ] 이중톤 바: 확정 실적(진한색) vs 계획 예상(연한색) 구분
- [ ] 기존 1.5초 `run()` 루프 통합, 파싱 실패 시 조용히 숨김, 월 이동 시 보이는 달 기준 재계산

### 2.2 Out of Scope

- `estimateBreak()` 휴게 규칙 수정 — 현행 규칙이 회사 규정이라는 사용자 판단에 따라 유지
- 휴일근무일이 "휴무" 뱃지로만 표시되는 기존 표시 버그 수정 (별도 작업)
- Ouroboros seed 생성 (PDCA 문서 흐름으로 대체)

---

## 3. Requirements

### 3.1 Functional Requirements

| ID | Requirement | Priority | Status |
|----|-------------|----------|--------|
| FR-01 | `.titA` 아래에 위젯을 단일 인스턴스로 주입한다 (고정 id, 매 tick 살아있는 문서 기준 재확인, 중복 생성 금지) | High | Pending |
| FR-02 | `#realWorkTime`에서 공식 실근로·소정근로·최소근로 3개 값을 매 스캔 동적 파싱한다. 파싱 실패 또는 0/비정상 값이면 위젯을 숨긴다(display:none) | High | Pending |
| FR-03 | 예상 합계 = 공식 실근로 − 오늘 진행분 실적(오늘이 비휴무 근무일이고 계획이 합산에 포함될 때만 차감) + Σ(오늘~월말 비휴무일 계획 span − `estimateBreak()`) | High | Pending |
| FR-04 | 휴무일(카드에 `.no-work-time.hiddenZone` 없음)은 실적이 있어도 계획 합산에서 무조건 제외. 계획 없는 근무일은 0시간으로 포함 | High | Pending |
| FR-05 | 판정(이상 기준): 예상 < 최소 → 미달(빨강) / 최소 ≤ 예상 < 소정 → 최소 충족(노랑) / 소정 ≤ 예상 → 완전 충족(초록) | High | Pending |
| FR-06 | 바 스케일: 100% = 소정근로 고정, 최소근로 지점에 마커. 초과 시 바는 100%에서 캡하고 숫자로 "(+X시간 초과)" 표시 | Medium | Pending |
| FR-07 | 이중톤 채움: 왼쪽 진한색 = 확정 실적, 오른쪽 연한색 = 계획 예상. 구간 색상은 합계 기준 | Medium | Pending |
| FR-08 | 숫자 줄(규범 형식): `예상 135시간 30분 / 최소 169시간 · 소정 177시간 [최소 충족]` — 완전히 지난 달은 "예상" 접두어 생략 | Medium | Pending |
| FR-09 | 기존 1.5초 `run()` 루프에 통합, 계산 값이 바뀔 때만 DOM 갱신. 월 이동 시 보이는 달 데이터로 재계산 (카드 `card_ymd` 월 일관성 확인 후 렌더) | High | Pending |

### 3.2 Non-Functional Requirements

| Category | Criteria | Measurement Method |
|----------|----------|-------------------|
| 성능 | 1.5초 tick당 추가 연산이 체감 지연 없음 (DOM 쓰기는 값 변경 시에만) | 개발자도구 Performance 확인 |
| 스타일 격리 | 클래스는 `ehr-` 접두사, 기존 `THEME` 토큰 확장 — eHR 네이티브 스타일과 충돌 금지 | 실제 화면 육안 검증 |
| 정확성 | 위젯의 실적 값은 화면의 공식 실근로와 항상 일치 (같은 값을 파싱하므로 구조적 보장) | CDP 실측 대조 |

---

## 4. Success Criteria

### 4.1 Definition of Done

- [ ] FR-01 ~ FR-09 구현 완료
- [ ] 실제 eHR 화면(CDP 디버그 Chrome)에서 위젯 표시·값 검증
- [ ] 예상 합계 손계산 대조: 공식 58:04 기준 (7월 데이터) 계산 값이 수식과 일치
- [ ] 월 이동(6월/8월) 시 재계산 동작 확인
- [ ] Gap 분석(`/pdca analyze`) Match Rate ≥ 90%

### 4.2 검증 시나리오 (수용 기준)

1. 7월 화면: 위젯이 `예상 NN시간 NN분 / 최소 169시간 · 소정 177시간 [판정]`을 표시하고, 실적분은 공식 실근로와 일치
2. `#realWorkTime`이 로드되기 전 tick: 위젯 미표시 → 로드 후 자동 표시
3. 지난달로 이동: "예상" 접두어 없이 실적만으로 판정
4. 인위적으로 계획을 줄인 상태(가정): 색상이 미달(빨강)로 전환

---

## 5. Risks and Mitigation

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| 미래 연차일 크레딧 미반영으로 과소 예측 (연차는 지나야 공식 값에 반영되는 것으로 추정) | Medium | Medium | 구현 후 연차 예정 달에서 실측 확인, 필요 시 미래 연차일 가산 로직 추가 |
| 월 이동 직후 `#workList`와 `#realWorkTime` 갱신 시차로 한두 tick 잘못된 값 표시 | Low | High | 카드 `card_ymd` 월 일관성 검사 통과 시에만 렌더 |
| eHR 마크업 변경으로 파싱 실패 | Medium | Low | 조용히 숨김 처리라 오동작 대신 미표시로 강등됨 (기존 뱃지와 동일한 실패 모드) |
| 자정 넘김 근무 중 오늘 진행분 차감 오차 | Low | Low | 일시적·자기수정됨(퇴근 후 정상화) — 허용 |

---

## 6. Architecture Considerations

이 프로젝트는 빌드 없는 **Chrome 확장(MV3) 단일 content script** 구조라 템플릿의 프레임워크/레벨 선택은 해당 없음.

| Decision | Selected | Rationale |
|----------|----------|-----------|
| 구현 위치 | 기존 `content.js`에 함수 추가 | 파일 하나 유지, 기존 `run()` 루프·`findWorkDoc()`·`THEME` 재사용 |
| 상태 관리 | 모듈 스코프 변수(마지막 렌더 값 캐시) | 값 변경 감지용 최소 상태만 필요 |
| 스타일 | 기존 `STYLE_CSS` 문자열에 `ehr-` 접두사 클래스 추가 | 기존 주입 패턴과 동일 |
| 날짜/시간 계산 | 기존 `hmToMin`/`spanMinutes`/`durationToMin`/`estimateBreak` 재사용 | 로직 이중화 방지 |

---

## 7. Convention Prerequisites

- 프로젝트에 lint/tsconfig 없음 — `content.js`의 기존 스타일(한국어 주석, IIFE, const 유틸 함수)을 따른다
- 클래스 네이밍: `ehr-` 접두사 (기존 `ehr-work-badge` 컨벤션)
- 환경 변수/빌드 도구 없음

---

## 8. Next Steps

1. [ ] 설계 문서 작성: `/pdca design minwork-graph` (계산 수식·파싱 정규식·DOM 구조·렌더 알고리즘 상세)
2. [ ] 구현: `/pdca do minwork-graph`
3. [ ] CDP 실측 검증 + Gap 분석: `/pdca analyze minwork-graph`

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-07-13 | 인터뷰 확정 명세 기반 초안 | heyoon + Claude |
