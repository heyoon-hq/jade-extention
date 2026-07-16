// eHR 근무시간 계산 로직 (순수함수 — DOM 의존 없음)
// content.js에서 분리: 브라우저에서는 globalThis.EhrCalc, 테스트에서는 module.exports로 쓴다.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; // node (test)
  root.EhrCalc = api;                                                     // content script
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ── 시간 파싱 ────────────────────────────────
  function hmToMin(hm) {
    const [h, m] = hm.split(':').map(Number);
    return h * 60 + m;
  }

  // 출근~퇴근 총 재실 시간(분). 퇴근이 이르면 자정 넘김으로 간주.
  function spanMinutes(start, end) {
    let diff = hmToMin(end) - hmToMin(start);
    if (diff < 0) diff += 24 * 60;
    return diff;
  }

  // "10시간 23분" / "23분" / "10시간" → 분
  function durationToMin(text) {
    const h = String(text).match(/(\d+)\s*시간/);
    const m = String(text).match(/(\d+)\s*분/);
    return (h ? +h[1] : 0) * 60 + (m ? +m[1] : 0);
  }

  // 분 → "1시간 30분" / "45분" / "2시간"
  function minToText(min) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (h && m) return `${h}시간 ${m}분`;
    if (h) return `${h}시간`;
    return `${m}분`;
  }

  // "20260731" → 금요일 여부 (금요일 특례 판정용)
  function isFridayYmd(ymd) {
    if (!/^\d{8}$/.test(ymd)) return false;
    const y = +ymd.slice(0, 4), m = +ymd.slice(4, 6), d = +ymd.slice(6, 8);
    return new Date(y, m - 1, d).getDay() === 5; // 0=일 … 5=금
  }

  // ── 휴게 자동차감 규정 (회사 규정 · 실 체류 span 기준) ──
  // 출처: workframe scheduler.js breakT()
  //   월~목: 4시간 초과마다 30분씩 (4h→0, ~8h→30분, ~12h→1h, 12h초과→1.5h)
  //   금요일 특례: 체류 4:00~4:30 구간은 초과분만 휴게(근무 4h 유지), 4:30부터는 월~목과 동일
  function estimateBreak(spanMin, isFriday) {
    if (spanMin <= 240) return 0;                          // 4시간 이하: 없음
    if (isFriday && spanMin < 270) return spanMin - 240;   // 금요일 4:00~4:30: 초과분만
    if (spanMin <= 480) return 30;                         // 4h 초과 ~ 8h: 30분
    if (spanMin <= 720) return 60;                         // 8h 초과 ~ 12h: 1시간
    return 90;                                             // 12h 초과: 1시간 30분
  }

  // ── #realWorkTime 파싱 ───────────────────────
  // "80시간 2분 /177시간(169시간)" → { officialMin, sojungMin, minimumMin }
  // 기준값이 없거나 0/역전이면 null (위젯 숨김) — 공식 실근로 0은 정상(월초/미래 달)
  function parseSummaryText(text) {
    if (!text) return null;
    const parts = String(text).split('/');
    if (parts.length !== 2) return null;
    const officialMin = durationToMin(parts[0]);
    const m = parts[1].match(/^\s*(\d+시간(?:\s*\d+분)?)\s*\(([^)]+)\)/);
    if (!m) return null;
    const sojungMin = durationToMin(m[1]);
    const minimumMin = durationToMin(m[2]);
    if (sojungMin <= 0 || minimumMin <= 0 || minimumMin > sojungMin) return null;
    return { officialMin, sojungMin, minimumMin };
  }

  // ── 카드 파싱 ────────────────────────────────
  // raw: { ymd, workTime, planTime, isRestDay, details:[{dt,dd}] } — DOM에서 뽑아온 원시 문자열
  function parseCard(raw) {
    const workTime = (raw.workTime || '').trim();
    const planTime = (raw.planTime || '').trim();

    // "09:14 ~ 20:37 (10시간 23분)" → 합계 "10시간 23분" 추출
    const durMatch = workTime.match(/\(([^)]*)\)\s*$/);
    const duration = durMatch ? durMatch[1] : '';

    // "09:00 ~ 21:00 (계획시간)" → "09:00~21:00" 추출
    const planMatch = planTime.match(/(\d{2}:\d{2})\s*~\s*(\d{2}:\d{2})/);
    const planShort = planMatch ? `${planMatch[1]}~${planMatch[2]}` : '';
    // 계획 재실시간(분) — 월간 예상 합계(minwork 위젯) 계산용
    const planSpanMin = planMatch ? spanMinutes(planMatch[1], planMatch[2]) : 0;

    // "기본" 인정시간(분) — 연차일은 실근무 기록 없이 크레딧만 있음 (연차휴가(1일)=8시간, (n시간)=n시간)
    let baseMin = 0;
    (raw.details || []).forEach(d => {
      if (d && d.dt && d.dt.trim() === '기본') baseMin = durationToMin(d.dd || '');
    });

    // 휴게 자동차감 = 재실(출근~퇴근) − 실근무 합계
    const actualMatch = workTime.match(/(\d{2}:\d{2})\s*~\s*(\d{2}:\d{2})/);
    let breakMin = 0;
    if (actualMatch && duration) {
      const spanMin = spanMinutes(actualMatch[1], actualMatch[2]);
      const workMin = durationToMin(duration);
      if (spanMin > 0 && workMin > 0 && spanMin >= workMin) breakMin = spanMin - workMin;
    }

    return { isRestDay: !!raw.isRestDay, workTime, duration, planShort, planSpanMin, baseMin, breakMin };
  }

  function buildWorkMap(raws) {
    const map = {};
    (raws || []).forEach(raw => {
      if (!raw || !raw.ymd) return;
      map[raw.ymd] = parseCard(raw);
    });
    return Object.keys(map).length ? map : null;
  }

  // 월 전환 중 tearing 방지: 모든 카드가 같은 달일 때만 렌더
  function isMonthConsistent(workMap) {
    const ymds = Object.keys(workMap || {});
    if (!ymds.length) return false;
    const ym = ymds[0].slice(0, 6);
    return ymds.every(ymd => ymd.slice(0, 6) === ym);
  }

  // ── 예상 월 합계 (요구사항.md 본문) ───────────
  // 실적 = 공식 실근로(#realWorkTime) − 오늘 진행분(조건부)
  // 계획 = Σ(오늘~월말 비휴무일 계획 − 휴게)
  // 공식 값을 기준으로 삼는 이유: eHR이 연차 크레딧(8h)·휴일근무 제외를 이미 반영한 값이라
  // 카드 재합산으로는 재현 불가 (설계 문서 §4 참조)
  function computeProjection(summary, workMap, today) {
    const ymds = Object.keys(workMap);
    const visibleYm = ymds[0].slice(0, 6);
    const mode = visibleYm < today.slice(0, 6) ? 'past' : 'current'; // past: 전부 실적 확정

    let planMin = 0;        // 오늘~월말 계획 기반 예상 근로
    let todayActualMin = 0; // 오늘 진행분 — 계획이 합산에 포함될 때만 차감 (이중계산 방지)
    ymds.forEach(ymd => {
      if (ymd < today) return;
      const info = workMap[ymd];
      if (info.isRestDay || !info.planSpanMin) return; // 휴무일은 실적 있어도 무조건 제외
      const planWork = info.planSpanMin - estimateBreak(info.planSpanMin, isFridayYmd(ymd));

      // 미래 연차일: 크레딧(기본)이 있고 실근무 기록이 없는 날.
      // 크레딧은 eHR이 공식 실근로에 선반영하므로 계획 쪽에서 빼야 이중계산이 안 됨.
      //   전일 연차(기본≥8h) → 출근 안 함: 계획 기여 0
      //   부분 연차(기본<8h) → 나머지 시간만 근무: 계획 − 크레딧
      const isLeaveDay = info.baseMin > 0 && !info.duration;
      if (isLeaveDay) {
        planMin += info.baseMin >= 480 ? 0 : Math.max(0, planWork - info.baseMin);
        return;
      }
      planMin += planWork;
      if (ymd === today && info.duration) todayActualMin = durationToMin(info.duration);
    });

    const actualMin = Math.max(0, summary.officialMin - todayActualMin);
    return { mode, planMin, actualMin, totalMin: actualMin + planMin };
  }

  // 판정 (이상 기준): <최소=미달, ≥최소=최소 충족, ≥소정=완전 충족
  function zoneFor(totalMin, summary) {
    if (totalMin >= summary.sojungMin) return 'full';
    if (totalMin >= summary.minimumMin) return 'min';
    return 'under';
  }

  // ── 달력 셀 뱃지 모델 ─────────────────────────
  // info: workMap 항목 (없을 수 있음), cellText: 셀 전체 텍스트
  function badgeModel(info, ymd, cellText) {
    if (info) {
      if (info.isRestDay) return { kind: 'rest' };
      if (info.duration) {
        return {
          kind: 'work',
          workText: info.duration,
          breakMin: info.breakMin,
          planShort: info.planShort,
        };
      }
    }
    // 계획만 있는 미래일: 셀에 표시된 계획시간으로 예상 실근무/휴게 계산
    const m = String(cellText || '').match(/(\d{2}:\d{2})\s*~\s*(\d{2}:\d{2})/);
    if (!m) return { kind: 'none' };
    const spanMin = spanMinutes(m[1], m[2]);
    if (spanMin <= 0) return { kind: 'none' };
    const breakMin = estimateBreak(spanMin, isFridayYmd(ymd));
    return { kind: 'planned', spanMin, breakMin, workMin: spanMin - breakMin, planStart: m[1], planEnd: m[2] };
  }

  return {
    hmToMin, spanMinutes, durationToMin, minToText, isFridayYmd,
    estimateBreak, parseSummaryText, parseCard, buildWorkMap,
    isMonthConsistent, computeProjection, zoneFor, badgeModel,
  };
});
