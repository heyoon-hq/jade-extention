// 진입점 — 메인 루프 + 세션 유지 (설계문서 §3.6)
// manifest가 calc → theme → scrape → badges → minwork → main 순으로 로드한다.
(function (Ehr) {
  'use strict';

  const { injectStyle } = Ehr.theme;
  const { findWorkDoc, getWorkData } = Ehr.scrape;
  const { injectBadges } = Ehr.badges;
  const { renderMinworkWidget } = Ehr.minwork;

  // ── 설정 ──────────────────────────────────────
  const CHECK_INTERVAL = 1500;             // ms, 달력 감시 주기 (영구 실행)
  const KEEPALIVE_INTERVAL = 5 * 60 * 1000; // ms, 세션 유지 핑 주기 (5분)
  const KEEPALIVE_URL = '/common/jsp/blank.jsp'; // 빈 JSP — 호출만으로 서버 세션 타이머 리셋

  // ── 메인 루프 ─────────────────────────────────
  // SPA 구조: 페이지 새로고침 없이 메뉴를 열 때 iframe이 생기고, 닫으면 사라진다.
  // 따라서 "포기 타임아웃" 없이 영구적으로 감시한다.
  // 월 이동 시 달력 셀이 통째로 교체되므로 뱃지도 함께 사라지고,
  // 다음 tick에서 새 workList 데이터 기준으로 다시 주입된다.
  function run() {
    const workDocument = findWorkDoc();
    if (!workDocument) return; // 근무계획 화면이 안 열려 있음

    injectStyle(workDocument);
    const workMap = getWorkData(workDocument);
    if (workMap) injectBadges(workDocument, workMap);
    renderMinworkWidget(workDocument, workMap); // workMap null = 데이터 없는 달 → 빈 상태 표시
  }

  // ── 세션 유지 (keep-alive) ────────────────────
  // 서버 세션은 "마지막 요청 시각" 기준으로 만료되므로,
  // 로그인 상태일 때 주기적으로 빈 JSP를 호출해 만료 시계를 리셋한다.
  function keepAlive() {
    // 로그인 페이지에서는 핑 불필요
    if (document.querySelector('input[type="password"]')) return;
    fetch(KEEPALIVE_URL, {
      credentials: 'same-origin',
      cache: 'no-store',
    }).catch(() => { /* 네트워크 오류는 무시, 다음 주기에 재시도 */ });
  }

  function init() {
    run();
    setInterval(run, CHECK_INTERVAL);
    setInterval(keepAlive, KEEPALIVE_INTERVAL);
  }

  // DOM이 준비되면 시작
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})(globalThis.Ehr = globalThis.Ehr || {});
