// 달력 셀 뱃지 주입 (설계문서 §3.4)
(function (Ehr) {
  'use strict';

  const { minutesToText, durationToMinutes, buildBadgeModel } = Ehr.calc;
  const { THEME, BADGE_KEY } = Ehr.theme;

  // 예상 근무시간(분) → 계획시간 텍스트 색상 (workframe planColorClass 기준)
  function planColorFor(workMinutes) {
    if (workMinutes <= 0)   return THEME.planZero;    // 0h
    if (workMinutes <= 240) return THEME.planUpTo4h;  // ~4h
    if (workMinutes < 480)  return THEME.planUpTo8h;  // 4~8h
    if (workMinutes <= 720) return THEME.planUpTo12h; // 8~12h
    return THEME.planOver12h;                          // 12h 초과
  }

  // 셀 안의 계획시간 텍스트("07:30 ~ 19:30") 요소를 찾아 근무시간대별 색상 적용.
  // 네이티브 요소라 inline style(!important)로 확실히 덮어씀.
  const PLAN_TIME_RE = /^\s*\d{1,2}:\d{2}\s*~\s*\d{1,2}:\d{2}\s*$/;
  function colorPlanTime(cell, workMinutes) {
    const color = planColorFor(workMinutes);
    cell.querySelectorAll('*').forEach(element => {
      if (element.children.length) return;                 // leaf 요소만
      if (element.closest(`.${BADGE_KEY}`)) return;        // 우리 뱃지 내부 제외
      if (PLAN_TIME_RE.test(element.textContent)) {
        element.style.setProperty('color', color, 'important');
        element.style.setProperty('font-weight', '600', 'important');
      }
    });
  }

  // ── 달력 셀에 뱃지 주입 ───────────────────────
  function injectBadges(workDocument, workMap) {
    const cells = workDocument.querySelectorAll('.e-calenda-card[value]');
    cells.forEach(cell => {
      if (cell.querySelector(`.${BADGE_KEY}`)) return; // 이미 처리됨

      const ymd = cell.getAttribute('value');
      const dayInfo = workMap[ymd];
      const body = cell.querySelector('.e-date-body') || cell;

      // 무엇을 보여줄지는 calc.js의 buildBadgeModel()이 정한다 (테스트 대상)
      const badge = buildBadgeModel(dayInfo, ymd, cell.textContent);
      if (badge.kind === 'none') return; // 계획시간 없음(빈 날/휴무 등) → 스킵

      const badgeElement = workDocument.createElement('div');

      if (badge.kind === 'rest') {
        badgeElement.className = `ehr-work-badge ${BADGE_KEY} rest-day`;
        badgeElement.innerHTML = '<span class="ehr-line">휴무</span>';
        body.appendChild(badgeElement);
        return;
      }

      if (badge.kind === 'work') {
        // 실근무가 있는 날: 실근무 합계 + 휴게 차감 + 계획시간(비교용)
        badgeElement.className = `ehr-work-badge ${BADGE_KEY} has-work`;
        let html = `<span class="ehr-line"><strong>${badge.workText}</strong></span>`;
        if (badge.breakMinutes) {
          html += `<span class="ehr-line ehr-break">휴게 -${minutesToText(badge.breakMinutes)}</span>`;
        }
        if (badge.planShort) {
          // 계획시간 텍스트도 실근무 시간대별 색상으로 (미래 계획일과 일관)
          const planColor = planColorFor(durationToMinutes(badge.workText));
          html += `<span class="ehr-line ehr-plan" style="color:${planColor}">계획 ${badge.planShort}</span>`;
        }
        badgeElement.innerHTML = html;
        badgeElement.title = dayInfo.workTime; // 마우스 오버 시 전체 텍스트
        body.appendChild(badgeElement);
        return;
      }

      // 계획만 있는 미래일: 계획시간(HH:mm~HH:mm) 텍스트를 예상 근무시간대별 색상으로
      colorPlanTime(cell, badge.workMinutes);

      badgeElement.className = `ehr-work-badge ${BADGE_KEY} planned`;
      let html = `<span class="ehr-line"><strong>예상 ${minutesToText(badge.workMinutes)}</strong></span>`;
      if (badge.breakMinutes) {
        html += `<span class="ehr-line ehr-break">휴게 -${minutesToText(badge.breakMinutes)}</span>`;
      }
      badgeElement.innerHTML = html;
      badgeElement.title = `계획 ${badge.planStart}~${badge.planEnd} (재실 ${minutesToText(badge.spanMinutes)} 기준 추정)`;
      body.appendChild(badgeElement);
    });
  }

  Ehr.badges = { injectBadges };
})(globalThis.Ehr = globalThis.Ehr || {});
