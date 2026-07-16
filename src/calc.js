// eHR 근무시간 계산 로직 (순수함수 — DOM·Date 의존 없음)
// 브라우저에서는 globalThis.Ehr.calc, 테스트에서는 module.exports로 쓴다.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; // node (test)
  (root.Ehr = root.Ehr || {}).calc = api;                                 // content script
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ── 시간 파싱 ────────────────────────────────
  function hourMinuteToMinutes(hourMinute) {
    const [hours, minutes] = hourMinute.split(':').map(Number);
    return hours * 60 + minutes;
  }

  // 출근~퇴근 총 재실 시간(분). 퇴근이 이르면 자정 넘김으로 간주.
  function minutesBetween(start, end) {
    let difference = hourMinuteToMinutes(end) - hourMinuteToMinutes(start);
    if (difference < 0) difference += 24 * 60;
    return difference;
  }

  // "10시간 23분" / "23분" / "10시간" → 분
  function durationToMinutes(text) {
    const hours = String(text).match(/(\d+)\s*시간/);
    const minutes = String(text).match(/(\d+)\s*분/);
    return (hours ? +hours[1] : 0) * 60 + (minutes ? +minutes[1] : 0);
  }

  // 분 → "1시간 30분" / "45분" / "2시간"
  function minutesToText(totalMinutes) {
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours && minutes) return `${hours}시간 ${minutes}분`;
    if (hours) return `${hours}시간`;
    return `${minutes}분`;
  }

  // "20260731" → 금요일 여부 (금요일 특례 판정용)
  function isFriday(dateYmd) {
    if (!/^\d{8}$/.test(dateYmd)) return false;
    const year = +dateYmd.slice(0, 4), month = +dateYmd.slice(4, 6), day = +dateYmd.slice(6, 8);
    return new Date(year, month - 1, day).getDay() === 5; // 0=일 … 5=금
  }

  // ── 휴게 자동차감 규정 (회사 규정 · 실 체류 span 기준) ──
  // 출처: workframe scheduler.js breakT()
  //   월~목: 4시간 초과마다 30분씩 (4h→0, ~8h→30분, ~12h→1h, 12h초과→1.5h)
  //   금요일 특례: 체류 4:00~4:30 구간은 초과분만 휴게(근무 4h 유지), 4:30부터는 월~목과 동일
  function estimateBreakMinutes(spanMinutes, isFridaySpan) {
    if (spanMinutes <= 240) return 0;                              // 4시간 이하: 없음
    if (isFridaySpan && spanMinutes < 270) return spanMinutes - 240; // 금요일 4:00~4:30: 초과분만
    if (spanMinutes <= 480) return 30;                             // 4h 초과 ~ 8h: 30분
    if (spanMinutes <= 720) return 60;                             // 8h 초과 ~ 12h: 1시간
    return 90;                                                     // 12h 초과: 1시간 30분
  }

  // ── #realWorkTime 파싱 ───────────────────────
  // "80시간 2분 /177시간(169시간)" → { officialMinutes, sojungMinutes, minimumMinutes }
  // 기준값이 없거나 0/역전이면 null (위젯 숨김) — 공식 실근로 0은 정상(월초/미래 달)
  function parseSummaryText(text) {
    if (!text) return null;
    const parts = String(text).split('/');
    if (parts.length !== 2) return null;
    const officialMinutes = durationToMinutes(parts[0]);
    const match = parts[1].match(/^\s*(\d+시간(?:\s*\d+분)?)\s*\(([^)]+)\)/);
    if (!match) return null;
    const sojungMinutes = durationToMinutes(match[1]);
    const minimumMinutes = durationToMinutes(match[2]);
    if (sojungMinutes <= 0 || minimumMinutes <= 0 || minimumMinutes > sojungMinutes) return null;
    return { officialMinutes, sojungMinutes, minimumMinutes };
  }

  // ── 카드 파싱 ────────────────────────────────
  // rawCard: { ymd, workTime, planTime, isRestDay, details:[{dt,dd}] } — DOM에서 뽑아온 원시 문자열
  function parseCard(rawCard) {
    const workTime = (rawCard.workTime || '').trim();
    const planTime = (rawCard.planTime || '').trim();

    // "09:14 ~ 20:37 (10시간 23분)" → 합계 "10시간 23분" 추출
    const durationMatch = workTime.match(/\(([^)]*)\)\s*$/);
    const duration = durationMatch ? durationMatch[1] : '';

    // "09:00 ~ 21:00 (계획시간)" → "09:00~21:00" 추출
    const planMatch = planTime.match(/(\d{2}:\d{2})\s*~\s*(\d{2}:\d{2})/);
    const planShort = planMatch ? `${planMatch[1]}~${planMatch[2]}` : '';
    // 계획 재실시간(분) — 월간 예상 합계(minwork 위젯) 계산용
    const planSpanMinutes = planMatch ? minutesBetween(planMatch[1], planMatch[2]) : 0;

    // "기본" 인정시간(분) — 연차일은 실근무 기록 없이 크레딧만 있음 (연차휴가(1일)=8시간, (n시간)=n시간)
    let baseMinutes = 0;
    (rawCard.details || []).forEach(detail => {
      if (detail && detail.dt && detail.dt.trim() === '기본') baseMinutes = durationToMinutes(detail.dd || '');
    });

    // 휴게 자동차감 = 재실(출근~퇴근) − 실근무 합계
    const actualMatch = workTime.match(/(\d{2}:\d{2})\s*~\s*(\d{2}:\d{2})/);
    let breakMinutes = 0;
    if (actualMatch && duration) {
      const spanMinutes = minutesBetween(actualMatch[1], actualMatch[2]);
      const workMinutes = durationToMinutes(duration);
      if (spanMinutes > 0 && workMinutes > 0 && spanMinutes >= workMinutes) breakMinutes = spanMinutes - workMinutes;
    }

    // 오늘의 실제 출근시각(달력 셀 .work-time-plan 시작). 없으면 '' — scrape.js가 채운다.
    const actualStartHm = rawCard.actualStartHm || '';

    return { isRestDay: !!rawCard.isRestDay, workTime, duration, planShort, planSpanMinutes, baseMinutes, breakMinutes, actualStartHm };
  }

  // 오늘 계획의 실효 재실시간(분): 실제 출근시각이 있으면 그 시각부터, 없으면 계획 시작부터
  // 계획 종료까지. 종료는 항상 카드 계획 기준(실제 퇴근시각이 아님).
  // planShort: "09:00~22:00", actualStartHm: "09:15" | '' | null
  function effectivePlanSpanMinutes(planShort, actualStartHm) {
    const match = String(planShort || '').match(/(\d{1,2}:\d{2})~(\d{1,2}:\d{2})/);
    if (!match) return 0;
    const planStart = match[1], planEnd = match[2];
    const start = /^\d{1,2}:\d{2}$/.test(String(actualStartHm)) ? actualStartHm : planStart;
    return minutesBetween(start, planEnd);
  }

  function buildWorkMap(rawCards) {
    const workMap = {};
    (rawCards || []).forEach(rawCard => {
      if (!rawCard || !rawCard.ymd) return;
      workMap[rawCard.ymd] = parseCard(rawCard);
    });
    return Object.keys(workMap).length ? workMap : null;
  }

  // 월 전환 중 tearing 방지: 모든 카드가 같은 달일 때만 렌더
  function isMonthConsistent(workMap) {
    const dateList = Object.keys(workMap || {});
    if (!dateList.length) return false;
    const yearMonth = dateList[0].slice(0, 6);
    return dateList.every(ymd => ymd.slice(0, 6) === yearMonth);
  }

  // ── 예상 월 합계 (요구사항.md 본문) ───────────
  // 실적 = 공식 실근로(#realWorkTime) − 오늘 진행분(조건부)
  // 계획 = Σ(오늘~월말 비휴무일 계획 − 휴게)
  // 공식 값을 기준으로 삼는 이유: eHR이 연차 크레딧(8h)·휴일근무 제외를 이미 반영한 값이라
  // 카드 재합산으로는 재현 불가 (설계 문서 §4 참조)
  function computeProjection(summary, workMap, today) {
    const dateList = Object.keys(workMap);
    const visibleYearMonth = dateList[0].slice(0, 6);
    const mode = visibleYearMonth < today.slice(0, 6) ? 'past' : 'current'; // past: 전부 실적 확정

    let planMinutes = 0;        // 오늘~월말 계획 기반 예상 근로
    let todayActualMinutes = 0; // 오늘 진행분 — 계획이 합산에 포함될 때만 차감 (이중계산 방지)
    let remainingPlanDays = 0;  // 오늘~미래의 "일반 근무일" 수 (하루 목표 분모 — 연차·휴무 제외)
    dateList.forEach(ymd => {
      if (ymd < today) return;
      const dayInfo = workMap[ymd];
      if (dayInfo.isRestDay || !dayInfo.planSpanMinutes) return; // 휴무일은 실적 있어도 무조건 제외
      // 오늘 + 실제 출근시각이 있으면 그 시각부터 계획 종료까지로 센다 (늦게 온 만큼 반영).
      // 출근 전이거나 다른 날이면 계획 전체(planSpanMinutes)를 그대로 쓴다.
      const spanMinutes = ymd === today && dayInfo.actualStartHm
        ? effectivePlanSpanMinutes(dayInfo.planShort, dayInfo.actualStartHm)
        : dayInfo.planSpanMinutes;
      const planWorkMinutes = spanMinutes - estimateBreakMinutes(spanMinutes, isFriday(ymd));

      // 미래 연차일: 크레딧(기본)이 있고 실근무 기록이 없는 날.
      // 크레딧은 eHR이 공식 실근로에 선반영하므로 계획 쪽에서 빼야 이중계산이 안 됨.
      //   전일 연차(기본≥8h) → 출근 안 함: 계획 기여 0
      //   부분 연차(기본<8h) → 나머지 시간만 근무: 계획 − 크레딧
      const isLeaveDay = dayInfo.baseMinutes > 0 && !dayInfo.duration;
      if (isLeaveDay) {
        planMinutes += dayInfo.baseMinutes >= 480 ? 0 : Math.max(0, planWorkMinutes - dayInfo.baseMinutes);
        return; // 연차일은 하루 목표 분모에서 제외
      }
      planMinutes += planWorkMinutes;
      remainingPlanDays++; // 일반 근무일 = 시간을 더 채울 수 있는 날
      if (ymd === today && dayInfo.duration) todayActualMinutes = durationToMinutes(dayInfo.duration);
    });

    const actualMinutes = Math.max(0, summary.officialMinutes - todayActualMinutes);
    return { mode, planMinutes, actualMinutes, totalMinutes: actualMinutes + planMinutes, remainingPlanDays };
  }

  // 행동 가이드 (요구사항 "부족하면 뭘 해야 하나"):
  // 최소·소정 대비 증감과, 남은 계획일에 하루 몇 분 더 하면 도달하는지.
  // perDay는 부족분 > 0 이고 남은 계획일 > 0 일 때만 산출(올림), 아니면 0.
  function minworkGuidance(projection, summary, remainingPlanDays) {
    const total = projection.totalMinutes;
    const perDay = gapMinutes =>
      (gapMinutes > 0 && remainingPlanDays > 0) ? Math.ceil(gapMinutes / remainingPlanDays) : 0;
    return {
      zone: judgeZone(total, summary),
      minimumDeltaMinutes: total - summary.minimumMinutes, // +여유 / −부족
      sojungDeltaMinutes: total - summary.sojungMinutes,
      perDayToMinimumMinutes: perDay(summary.minimumMinutes - total),
      perDayToSojungMinutes: perDay(summary.sojungMinutes - total),
      remainingPlanDays,
    };
  }

  // 판정 (이상 기준): <최소=미달, ≥최소=최소 충족, ≥소정=완전 충족
  function judgeZone(totalMinutes, summary) {
    if (totalMinutes >= summary.sojungMinutes) return 'full';
    if (totalMinutes >= summary.minimumMinutes) return 'minimum';
    return 'under';
  }

  // ── 달력 셀 뱃지 모델 ─────────────────────────
  // dayInfo: workMap 항목 (없을 수 있음), cellText: 셀 전체 텍스트
  function buildBadgeModel(dayInfo, ymd, cellText) {
    if (dayInfo) {
      if (dayInfo.isRestDay) return { kind: 'rest' };
      if (dayInfo.duration) {
        return {
          kind: 'work',
          workText: dayInfo.duration,
          breakMinutes: dayInfo.breakMinutes,
          planShort: dayInfo.planShort,
        };
      }
    }
    // 계획만 있는 미래일: 셀에 표시된 계획시간으로 예상 실근무/휴게 계산
    const match = String(cellText || '').match(/(\d{2}:\d{2})\s*~\s*(\d{2}:\d{2})/);
    if (!match) return { kind: 'none' };
    const spanMinutes = minutesBetween(match[1], match[2]);
    if (spanMinutes <= 0) return { kind: 'none' };
    const breakMinutes = estimateBreakMinutes(spanMinutes, isFriday(ymd));
    return { kind: 'planned', spanMinutes, breakMinutes, workMinutes: spanMinutes - breakMinutes, planStart: match[1], planEnd: match[2] };
  }

  return {
    hourMinuteToMinutes, minutesBetween, durationToMinutes, minutesToText, isFriday,
    estimateBreakMinutes, effectivePlanSpanMinutes, parseSummaryText, parseCard, buildWorkMap,
    isMonthConsistent, computeProjection, judgeZone, minworkGuidance, buildBadgeModel,
  };
});
