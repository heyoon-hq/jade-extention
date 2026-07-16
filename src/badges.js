// 달력 셀 뱃지 주입 (설계문서 §3.4)
(function (Ehr) {
  'use strict';

  const { minToText, durationToMin, badgeModel } = Ehr.calc;
  const { THEME, BADGE_KEY } = Ehr.theme;

  // 예상 근무시간(분) → 계획시간 텍스트 색상 (workframe planColorClass 기준)
  function planColorFor(workMin) {
    if (workMin <= 0)   return THEME.plan0;  // 0h
    if (workMin <= 240) return THEME.plan4;  // ~4h
    if (workMin < 480)  return THEME.plan8;  // 4~8h
    if (workMin <= 720) return THEME.plan12; // 8~12h
    return THEME.planOv;                      // 12h 초과
  }

  // 셀 안의 계획시간 텍스트("07:30 ~ 19:30") 요소를 찾아 근무시간대별 색상 적용.
  // 네이티브 요소라 inline style(!important)로 확실히 덮어씀.
  const PLAN_TIME_RE = /^\s*\d{1,2}:\d{2}\s*~\s*\d{1,2}:\d{2}\s*$/;
  function colorPlanTime(cell, workMin) {
    const color = planColorFor(workMin);
    cell.querySelectorAll('*').forEach(el => {
      if (el.children.length) return;                 // leaf 요소만
      if (el.closest(`.${BADGE_KEY}`)) return;        // 우리 뱃지 내부 제외
      if (PLAN_TIME_RE.test(el.textContent)) {
        el.style.setProperty('color', color, 'important');
        el.style.setProperty('font-weight', '600', 'important');
      }
    });
  }

  // ── 달력 셀에 뱃지 주입 ───────────────────────
  function injectBadges(doc, workMap) {
    const cells = doc.querySelectorAll('.e-calenda-card[value]');
    cells.forEach(cell => {
      if (cell.querySelector(`.${BADGE_KEY}`)) return; // 이미 처리됨

      const ymd = cell.getAttribute('value');
      const info = workMap[ymd];
      const body = cell.querySelector('.e-date-body') || cell;

      // 무엇을 보여줄지는 lib/calc.js의 badgeModel()이 정한다 (테스트 대상)
      const m = badgeModel(info, ymd, cell.textContent);
      if (m.kind === 'none') return; // 계획시간 없음(빈 날/휴무 등) → 스킵

      const badge = doc.createElement('div');

      if (m.kind === 'rest') {
        badge.className = `ehr-work-badge ${BADGE_KEY} rest-day`;
        badge.innerHTML = '<span class="ehr-line">휴무</span>';
        body.appendChild(badge);
        return;
      }

      if (m.kind === 'work') {
        // 실근무가 있는 날: 실근무 합계 + 휴게 차감 + 계획시간(비교용)
        badge.className = `ehr-work-badge ${BADGE_KEY} has-work`;
        let html = `<span class="ehr-line"><strong>${m.workText}</strong></span>`;
        if (m.breakMin) {
          html += `<span class="ehr-line ehr-break">휴게 -${minToText(m.breakMin)}</span>`;
        }
        if (m.planShort) {
          // 계획시간 텍스트도 실근무 시간대별 색상으로 (미래 계획일과 일관)
          const pcol = planColorFor(durationToMin(m.workText));
          html += `<span class="ehr-line ehr-plan" style="color:${pcol}">계획 ${m.planShort}</span>`;
        }
        badge.innerHTML = html;
        badge.title = info.workTime; // 마우스 오버 시 전체 텍스트
        body.appendChild(badge);
        return;
      }

      // 계획만 있는 미래일: 계획시간(HH:mm~HH:mm) 텍스트를 예상 근무시간대별 색상으로
      colorPlanTime(cell, m.workMin);

      badge.className = `ehr-work-badge ${BADGE_KEY} planned`;
      let html = `<span class="ehr-line"><strong>예상 ${minToText(m.workMin)}</strong></span>`;
      if (m.breakMin) {
        html += `<span class="ehr-line ehr-break">휴게 -${minToText(m.breakMin)}</span>`;
      }
      badge.innerHTML = html;
      badge.title = `계획 ${m.planStart}~${m.planEnd} (재실 ${minToText(m.spanMin)} 기준 추정)`;
      body.appendChild(badge);
    });
  }

  Ehr.badges = { injectBadges };
})(globalThis.Ehr = globalThis.Ehr || {});
