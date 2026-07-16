// 스타일 토큰 · CSS · 공유 DOM 식별자 (의존 없음)
// content.js에서 분리 — 설계문서 §3.2
(function (Ehr) {
  'use strict';

  const BADGE_KEY = 'ehr-work-badge'; // 중복 방지 플래그
  const STYLE_ID = 'ehr-work-style';

  // ── 색상 / 글자크기 설정 (workframe 디자인 토큰 기준) ──────
  const THEME = {
    font: '"Noto Sans KR", system-ui, sans-serif', // workframe 본문 폰트
    fontMain: 12,  // px, 메인 텍스트 (실근무 합계 / 예상 실근무)
    fontSub:  11,  // px, 보조 텍스트 (계획 · 휴게)

    // 뱃지: text=글자색, bg=배경 (테두리 없음)
    work:    { text: '#2D2A3E', bg: '#EAF8F3' }, // 실근무 (민트 --mint-bg)
    planned: { text: '#5B5766', bg: '#F4F3F9' }, // 예상(미래) — 진회색 글자 + 옅은 회색 배경
    rest:    { text: '#C96060', bg: '#FEF0EF', border: '#F4A7A3' }, // 휴무 (--leave)
    planLabel: '#9590AA', // 뱃지 내부 "계획 …" 라벨 (--muted)
    breakText: '#9590AA', // 휴게 (--muted, workframe .cell-rest)

    // 계획시간(HH:mm~HH:mm) 색상 — workframe .cell-plan 그대로 (실근무 기준)
    planZero:    '#9590AA', // 근무 0h        (--muted)
    planUpTo4h:  '#E8A93A', // 근무 ~4h
    planUpTo8h:  '#5898C8', // 근무 4~8h
    planUpTo12h: '#4DB898', // 근무 8~12h
    planOver12h: '#E8706D', // 근무 12h 초과
  };

  // ── 스타일 (근무계획 iframe 문서에 주입) ───────
  const STYLE_CSS = `
    .ehr-work-badge {
      display: block;
      font-family: ${THEME.font};
      font-size: ${THEME.fontMain}px;
      font-weight: 600;
      line-height: 1.35;
      margin-top: 3px;
      border-radius: 6px;
      padding: 3px 6px;
      box-sizing: border-box;
    }
    .ehr-work-badge .ehr-line {
      display: block;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ehr-work-badge.has-work {
      background: ${THEME.work.bg};
      color: ${THEME.work.text};
    }
    .ehr-work-badge .ehr-plan,
    .ehr-work-badge .ehr-break {
      color: ${THEME.planLabel};
      font-size: ${THEME.fontSub}px;
      font-weight: 500;
    }
    .ehr-work-badge.planned {
      background: ${THEME.planned.bg};
      color: ${THEME.planned.text};
    }
    .ehr-work-badge.rest-day {
      background: ${THEME.rest.bg};
      color: ${THEME.rest.text};
      border: 1px solid ${THEME.rest.border};
      text-align: center;
    }
    /* ── 월간 최소근로 위젯 — Claude Design "근무시간 바 개선" (Suprema DS) ──
       우측 상단 플로팅 패널: .headTit의 토글 버튼으로 열고 닫음 */
    .ehr-minwork {
      position: fixed;
      top: 60px;
      right: 20px;
      z-index: 99999;
      box-sizing: border-box;
      width: 760px;
      max-width: calc(100vw - 40px);
      padding: 16px 20px 14px;
      background: #fff;
      border: 1px solid #EEEEEF;              /* ink-100 */
      border-radius: 14px;
      box-shadow: 0 12px 32px rgba(15,15,18,.12), 0 2px 6px rgba(15,15,18,.06);
      font-family: ${THEME.font};
    }
    .ehr-minwork-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      font-size: 13px;
      font-weight: 700;
      font-family: ${THEME.font};
      border: 1px solid #D9D9DB;
      border-radius: 999px;
      padding: 5px 12px;
      margin-right: 6px;
      background: #F5F5F6;
      color: #78787A;
      white-space: nowrap;
      vertical-align: middle;
    }
    .ehr-minwork-btn-dot { width: 8px; height: 8px; border-radius: 999px; }
    .ehr-minwork-btn-arrow { font-size: 10px; opacity: .7; }
    .ehr-minwork-head { display: flex; align-items: center; gap: 10px; }
    .ehr-minwork-title {
      flex: 1;
      font-size: 16px;
      font-weight: 700;
      color: #1A1A1C;
      letter-spacing: -.01em;
    }
    .ehr-minwork-delta {
      margin-top: 6px;
      font-size: 12px;
      font-weight: 500;
      color: #78787A;                          /* ink-500 */
    }
    /* 상태(돈 기준=최소)·행동(하루 목표) 2줄 블록 */
    .ehr-minwork-status {
      display: block;
      font-size: 13px;
      font-weight: 700;
      letter-spacing: -.01em;
    }
    .ehr-minwork-action {
      display: block;
      margin-top: 3px;
      font-size: 12px;
      font-weight: 600;
      color: #78787A;                          /* ink-500 */
    }
    .ehr-minwork-empty { padding: 28px 0 26px; text-align: center; }
    .ehr-minwork-empty-icon {
      width: 56px;
      height: 56px;
      margin: 0 auto 16px;
      border-radius: 14px;
      background: #F5F5F6;                     /* ink-50 */
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 26px;
      color: #B5B5B7;                          /* ink-300 */
    }
    .ehr-minwork-empty-title {
      font-size: 15px;
      font-weight: 700;
      color: #1A1A1C;
      margin-bottom: 6px;
    }
    .ehr-minwork-empty-sub {
      font-size: 12px;
      font-weight: 500;
      color: #78787A;
      line-height: 1.6;
    }
    .ehr-minwork-close {
      background: none;
      border: none;
      cursor: pointer;
      font-size: 13px;
      color: #B5B5B7;                          /* ink-300 */
      padding: 2px 4px;
      line-height: 1;
    }
    .ehr-minwork-close:hover { color: #1A1A1C; }
    .ehr-minwork-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      font-weight: 700;
      border: 1px solid;
      border-radius: 999px;
      padding: 5px 12px;
      white-space: nowrap;
    }
    .ehr-minwork-pill-dot { width: 8px; height: 8px; border-radius: 999px; }
    .ehr-minwork-chips { display: flex; gap: 12px; margin: 12px 0 30px; }
    .ehr-minwork-chip {
      flex: 1;
      background: #F5F5F6;                    /* ink-50 */
      border: 1px solid #EEEEEF;
      border-radius: 10px;
      padding: 10px 13px;
    }
    .ehr-minwork-chip-total { background: #F4E2E5; border-color: #D28D97; } /* maroon-100/300 */
    .ehr-minwork-chip-label {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 600;
      color: #78787A;                          /* ink-500 */
      margin-bottom: 5px;
    }
    .ehr-minwork-chip-total .ehr-minwork-chip-label { color: #A12944; font-weight: 700; }
    .ehr-minwork-sub { color: #9a9a9c; font-weight: 500; }
    .ehr-minwork-chip-total .ehr-minwork-sub { color: inherit; opacity: .8; }
    .ehr-minwork-swatch { width: 9px; height: 9px; border-radius: 2px; }
    .ehr-minwork-chip-value {
      font-size: 19px;
      font-weight: 800;
      color: #1A1A1C;                          /* ink-900 */
      letter-spacing: -.01em;
    }
    .ehr-minwork-chip-total .ehr-minwork-chip-value { color: #A12944; } /* maroon-700 */
    .ehr-minwork-op { align-self: center; font-size: 17px; font-weight: 700; color: #B5B5B7; }
    .ehr-minwork-barwrap { position: relative; height: 30px; }
    .ehr-minwork-bar {
      position: absolute;
      inset: 0;
      border-radius: 999px;
      background: #EEEEEF;
      overflow: hidden;
    }
    .ehr-minwork-fill-actual { position: absolute; left: 0; top: 0; height: 100%; background: #1F8A5B; }
    .ehr-minwork-fill-plan { position: absolute; top: 0; height: 100%; background: #AEDDC7; }
    .ehr-minwork-split { position: absolute; top: 0; height: 30px; width: 2px; background: #fff; }
    .ehr-minwork-today {
      position: absolute;
      top: -25px;
      transform: translateX(-50%);
      font-size: 11px;
      font-weight: 700;
      color: #1A1A1C;
      background: #fff;
      padding: 1px 7px;
      border: 1px solid #D9D9DB;               /* ink-200 */
      border-radius: 999px;
      white-space: nowrap;
    }
    .ehr-minwork-ruler { position: relative; height: 48px; margin-top: 6px; font-size: 11px; }
    .ehr-minwork-ruler-line { position: absolute; left: 0; right: 0; top: 0; height: 1px; background: #D9D9DB; }
    .ehr-minwork-tick-min { position: absolute; top: 0; width: 1.5px; height: 10px; background: #9a9a9c; }
    .ehr-minwork-lab-min {
      position: absolute;
      top: 12px;
      transform: translateX(-100%);
      padding-right: 6px;
      white-space: nowrap;
      color: #78787A;
      font-weight: 600;
    }
    .ehr-minwork-lab-min b { color: #3A3A3D; }  /* ink-700 */
    .ehr-minwork-tick-std { position: absolute; top: 0; width: 1.5px; height: 28px; background: #A12944; }
    .ehr-minwork-lab-std {
      position: absolute;
      top: 30px;
      transform: translateX(-100%);
      padding-right: 6px;
      white-space: nowrap;
      color: #A12944;
      font-weight: 700;
    }
    .ehr-minwork-legend {
      display: flex;
      gap: 24px;
      align-items: center;
      border-top: 1px solid #EEEEEF;
      padding-top: 13px;
      margin-top: 8px;
      font-size: 13px;
      color: #3A3A3D;
    }
    .ehr-minwork-leg-item { display: flex; align-items: center; gap: 8px; }
    .ehr-minwork-leg-sw { width: 12px; height: 12px; border-radius: 3px; }
  `;

  function injectStyle(workDocument) {
    if (workDocument.getElementById(STYLE_ID)) return;
    const style = workDocument.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLE_CSS;
    (workDocument.head || workDocument.documentElement).appendChild(style);
  }

  Ehr.theme = { THEME, STYLE_CSS, STYLE_ID, BADGE_KEY, injectStyle };
})(globalThis.Ehr = globalThis.Ehr || {});
