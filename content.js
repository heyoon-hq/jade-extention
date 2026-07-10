(function () {
  'use strict';

  // ── 설정 ──────────────────────────────────────
  const CHECK_INTERVAL = 1500;             // ms, 달력 감시 주기 (영구 실행)
  const KEEPALIVE_INTERVAL = 5 * 60 * 1000; // ms, 세션 유지 핑 주기 (5분)
  const KEEPALIVE_URL = '/common/jsp/blank.jsp'; // 빈 JSP — 호출만으로 서버 세션 타이머 리셋
  const BADGE_KEY = 'ehr-work-badge'; // 중복 방지 플래그
  const STYLE_ID = 'ehr-work-style';

  // ── 스타일 (근무계획 iframe 문서에 주입) ───────
  const STYLE_CSS = `
    .ehr-work-badge {
      display: block;
      font-size: 11px;
      line-height: 1.35;
      margin-top: 3px;
      border-radius: 4px;
      padding: 2px 5px;
      box-sizing: border-box;
    }
    .ehr-work-badge .ehr-line {
      display: block;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ehr-work-badge.has-work {
      background: #e8f4fd;
      color: #1a73e8;
      border: 1px solid #aecbfa;
    }
    .ehr-work-badge.has-work .ehr-plan {
      color: #8a94a6;
      font-size: 10px;
    }
    .ehr-work-badge.rest-day {
      background: #fdecea;
      color: #e53935;
      border: 1px solid #ef9a9a;
      text-align: center;
    }
  `;

  function injectStyle(doc) {
    if (doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLE_CSS;
    (doc.head || doc.documentElement).appendChild(style);
  }

  // ── 근무계획 화면 iframe 문서 탐색 ─────────────
  // (iframe id는 메뉴/세션마다 달라질 수 있으므로 하드코딩하지 않음)
  function findWorkDoc() {
    const iframes = document.querySelectorAll('iframe');
    for (const f of iframes) {
      let doc;
      try {
        doc = f.contentDocument || f.contentWindow.document;
      } catch (e) {
        continue; // cross-origin iframe은 무시
      }
      if (doc && doc.querySelector('#workList .work-card') && doc.querySelector('.e-calenda-card[value]')) {
        return doc;
      }
    }
    return null;
  }

  // ── workList 데이터 추출 ──────────────────────
  function getWorkData(doc) {
    const cards = doc.querySelectorAll('#workList .work-card');
    if (!cards.length) return null;

    const map = {};
    cards.forEach(card => {
      const ymd = card.getAttribute('card_ymd'); // e.g. "20260701"
      if (!ymd) return;

      // .no-work-time.hiddenZone 이 "없으면" 쉬는 날 (숨김 해제 = 표시 중)
      const isRestDay = !card.querySelector('.no-work-time.hiddenZone');
      const workTime = card.querySelector('.work-time')?.textContent.trim() || '';

      const planTimeEl = card.querySelector('.plan-time');
      let planTime = '';
      if (planTimeEl) {
        const clone = planTimeEl.cloneNode(true); // 버튼 텍스트 제거용 복제
        clone.querySelectorAll('button').forEach(b => b.remove());
        planTime = clone.textContent.trim().replace(/\s+/g, ' ');
      }

      // "09:14 ~ 20:37 (10시간 23분)" → 합계 "10시간 23분" 추출
      const durMatch = workTime.match(/\(([^)]*)\)\s*$/);
      const duration = durMatch ? durMatch[1] : '';
      // "09:00 ~ 21:00 (계획시간)" → "09:00~21:00" 추출
      const planMatch = planTime.match(/(\d{2}:\d{2})\s*~\s*(\d{2}:\d{2})/);
      const planShort = planMatch ? `${planMatch[1]}~${planMatch[2]}` : '';

      map[ymd] = { isRestDay, workTime, duration, planShort };
    });

    return Object.keys(map).length ? map : null;
  }

  // ── 달력 셀에 뱃지 주입 ───────────────────────
  function injectBadges(doc, workMap) {
    const cells = doc.querySelectorAll('.e-calenda-card[value]');
    cells.forEach(cell => {
      if (cell.querySelector(`.${BADGE_KEY}`)) return; // 이미 처리됨

      const ymd = cell.getAttribute('value');
      const info = workMap[ymd];
      if (!info) return;

      const body = cell.querySelector('.e-date-body') || cell;
      const badge = doc.createElement('div');
      badge.className = `ehr-work-badge ${BADGE_KEY}`;

      if (info.isRestDay) {
        badge.classList.add('rest-day');
        badge.innerHTML = '<span class="ehr-line">휴무</span>';
      } else if (info.duration) {
        // 실근무가 있는 날만: 합계 + 계획시간(비교용)
        // (미래 날짜는 셀에 이미 계획시간이 표시되므로 중복 방지 위해 스킵)
        badge.classList.add('has-work');
        let html = '';
        if (info.duration) {
          html += `<span class="ehr-line"><strong>${info.duration}</strong></span>`;
        }
        if (info.planShort) {
          html += `<span class="ehr-line ehr-plan">계획 ${info.planShort}</span>`;
        }
        badge.innerHTML = html;
        badge.title = info.workTime; // 마우스 오버 시 전체 텍스트
      } else {
        return; // 표시할 내용 없음
      }

      body.appendChild(badge);
    });
  }

  // ── 메인 루프 ─────────────────────────────────
  // SPA 구조: 페이지 새로고침 없이 메뉴를 열 때 iframe이 생기고, 닫으면 사라진다.
  // 따라서 "포기 타임아웃" 없이 영구적으로 감시한다.
  // 월 이동 시 달력 셀이 통째로 교체되므로 뱃지도 함께 사라지고,
  // 다음 tick에서 새 workList 데이터 기준으로 다시 주입된다.
  function run() {
    const doc = findWorkDoc();
    if (!doc) return; // 근무계획 화면이 안 열려 있음

    const workMap = getWorkData(doc);
    if (!workMap) return;

    injectStyle(doc);
    injectBadges(doc, workMap);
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

})();
