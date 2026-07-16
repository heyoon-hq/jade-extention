(function () {
  'use strict';

  // ── 설정 ──────────────────────────────────────
  const CHECK_INTERVAL = 1500;             // ms, 달력 감시 주기 (영구 실행)
  const KEEPALIVE_INTERVAL = 5 * 60 * 1000; // ms, 세션 유지 핑 주기 (5분)
  const KEEPALIVE_URL = '/common/jsp/blank.jsp'; // 빈 JSP — 호출만으로 서버 세션 타이머 리셋
  const BADGE_KEY = 'ehr-work-badge'; // 중복 방지 플래그
  const STYLE_ID = 'ehr-work-style';

  // ── 휴게 자동차감 규정 (회사 규정 · 실 체류 span 기준) ──
  // 출처: workframe scheduler.js breakT()
  //   월~목: 4시간 초과마다 30분씩 (4h→0, ~8h→30분, ~12h→1h, 12h초과→1.5h)
  //   금요일 특례: 체류 4:00~4:30 구간은 초과분만 휴게(근무 4h 유지), 4:30부터는 월~목과 동일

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
    plan0:  '#9590AA', // 근무 0h        (--muted)
    plan4:  '#E8A93A', // 근무 ~4h
    plan8:  '#5898C8', // 근무 4~8h
    plan12: '#4DB898', // 근무 8~12h
    planOv: '#E8706D', // 근무 12h 초과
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
      margin-top: 4px;
      font-size: 12px;
      font-weight: 500;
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

  // ── 계산 로직 ─────────────────────────────────
  // 순수함수는 lib/calc.js로 분리 (단위테스트 대상 — test/calc.test.js)
  // manifest.json이 calc.js를 content.js보다 먼저 로드한다.
  const {
    durationToMin, minToText, parseSummaryText, buildWorkMap,
    isMonthConsistent, computeProjection, zoneFor, badgeModel,
  } = globalThis.EhrCalc;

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
      // 카드가 없어도(다른 달 조회 등) 근무계획 화면 자체는 인식해야 함 → 컨테이너 기준
      if (doc && doc.querySelector('#workList') && doc.querySelector('.e-calenda-card[value]')) {
        return doc;
      }
    }
    return null;
  }

  // ── workList 데이터 추출 ──────────────────────
  // DOM → 원시 문자열만 뽑고, 해석은 lib/calc.js의 buildWorkMap()에 맡긴다.
  function getWorkData(doc) {
    const cards = doc.querySelectorAll('#workList .work-card');
    if (!cards.length) return null;

    const raws = [];
    cards.forEach(card => {
      const ymd = card.getAttribute('card_ymd'); // e.g. "20260701"
      if (!ymd) return;

      const planTimeEl = card.querySelector('.plan-time');
      let planTime = '';
      if (planTimeEl) {
        const clone = planTimeEl.cloneNode(true); // 버튼 텍스트 제거용 복제
        clone.querySelectorAll('button').forEach(b => b.remove());
        planTime = clone.textContent.trim().replace(/\s+/g, ' ');
      }

      raws.push({
        ymd,
        // .no-work-time.hiddenZone 이 "없으면" 쉬는 날 (숨김 해제 = 표시 중)
        isRestDay: !card.querySelector('.no-work-time.hiddenZone'),
        workTime: card.querySelector('.work-time')?.textContent.trim() || '',
        planTime,
        details: [...card.querySelectorAll('.m-work-detail')].map(dl => ({
          dt: dl.querySelector('dt')?.textContent.trim() || '',
          dd: dl.querySelector('dd')?.textContent || '',
        })),
      });
    });

    return buildWorkMap(raws);
  }

  // ── 월간 최소근로 충족 위젯 (minwork-graph) ────
  // 예상 합계 = 공식 실근로(#realWorkTime) − 오늘 진행분(조건부) + Σ(오늘~월말 비휴무일 계획 − 휴게)
  // 공식 값을 기준으로 삼는 이유: eHR이 연차 크레딧(8h)·휴일근무 제외를 이미 반영한 값이라
  // 카드 재합산으로는 재현 불가 (설계 문서 §4 참조)
  const MINWORK_ID = 'ehr-minwork-widget';
  // 상태 필 팔레트 — Claude Design "근무시간 바 개선.dc.html" (Suprema DS 토큰)
  const MINWORK_ZONE = {
    under: { fg: '#A12944', bg: '#F4E2E5', bd: '#E3B9C1', label: '미달' },      // < 최소
    min:   { fg: '#C7831A', bg: '#FBF1DD', bd: '#EAD4A6', label: '최소 충족' }, // ≥ 최소
    full:  { fg: '#1F8A5B', bg: '#E7F4EE', bd: '#BFE3D1', label: '완전 충족' }, // ≥ 소정
  };
  const MINWORK_ACTUAL_COLOR = '#1F8A5B'; // 실적 (suprema-status-success)
  const MINWORK_PLAN_COLOR = '#AEDDC7';   // 계획 (연한 초록)
  const MINWORK_BTN_ID = 'ehr-minwork-btn';
  let lastMinworkKey = null;    // 값 불변 시 DOM 무접촉용 캐시 ('empty' = 빈 상태 표시 중)
  let minworkOpen = false;      // 플로팅 패널 열림 상태 (버튼 토글)
  let minworkEmptyTicks = 0;    // 월 전환 중 일시적 빈 데이터 깜빡임 방지 (2 tick 디바운스)

  // 로컬 시각 기준 오늘 "YYYYMMDD" (사용자·서버 모두 KST)
  function todayYmd() {
    const d = new Date();
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  }

  // #realWorkTime 요소 → 기준값. 해석은 lib/calc.js의 parseSummaryText()가 한다.
  function parseSummary(doc) {
    const el = doc.getElementById('realWorkTime');
    return el ? parseSummaryText(el.textContent) : null;
  }

  // 토글 버튼: 타이틀 우측 아이콘 버튼 그룹(.headTit .page-state)에 추가
  // 버튼 자체가 상태 필: "● 완전 충족 ▼" — 판정이 버튼에서 바로 보임
  function ensureMinworkButton(doc) {
    if (doc.getElementById(MINWORK_BTN_ID)) return;
    const pageState = doc.querySelector('.headTit .page-state');
    if (!pageState) return;
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.id = MINWORK_BTN_ID;
    btn.className = 'ehr-minwork-toggle';
    btn.title = '근무시간 현황';
    btn.innerHTML =
      '<span class="ehr-minwork-btn-dot"></span>' +
      '<span class="ehr-minwork-btn-label">근무 현황</span>' +
      '<span class="ehr-minwork-btn-arrow">&#9662;</span>';
    btn.addEventListener('click', () => {
      minworkOpen = !minworkOpen;
      const widget = doc.getElementById(MINWORK_ID);
      if (widget) {
        // 데이터 없어도 패널은 열림 — 빈 상태 메시지를 보여줌
        widget.style.display = minworkOpen ? '' : 'none';
        // 패널을 버튼 바로 아래에 정렬
        const r = btn.getBoundingClientRect();
        widget.style.top = `${Math.max(10, r.bottom + 8)}px`;
      }
      btn.querySelector('.ehr-minwork-btn-arrow').innerHTML = minworkOpen ? '&#9652;' : '&#9662;';
    });
    pageState.insertAdjacentElement('afterbegin', btn);
  }

  // 버튼 필 상태 갱신 — zone이 null이면 데이터 없음(회색 중립)
  function updateMinworkButton(doc, zone) {
    const btn = doc.getElementById(MINWORK_BTN_ID);
    if (!btn) return;
    const dot = btn.querySelector('.ehr-minwork-btn-dot');
    const lab = btn.querySelector('.ehr-minwork-btn-label');
    if (zone) {
      const { fg, bg, bd, label } = MINWORK_ZONE[zone];
      btn.style.color = fg;
      btn.style.background = bg;
      btn.style.borderColor = bd;
      dot.style.background = fg;
      dot.style.display = '';
      lab.textContent = label;
    } else {
      btn.style.color = '#78787A';
      btn.style.background = '#fff';
      btn.style.borderColor = '#D9D9DB';
      dot.style.background = '#78787A';
      dot.style.display = '';
      lab.textContent = '근무 미등록';
    }
  }

  // 빈 상태 전환: 수치 영역을 숨기고 메시지만 표시 (헤더 타이틀/닫기는 유지)
  function setMinworkEmpty(widget, empty) {
    widget.querySelector('.ehr-minwork-empty').style.display = empty ? '' : 'none';
    ['.ehr-minwork-pill', '.ehr-minwork-delta', '.ehr-minwork-chips',
     '.ehr-minwork-barwrap', '.ehr-minwork-ruler', '.ehr-minwork-legend']
      .forEach(sel => { widget.querySelector(sel).style.display = empty ? 'none' : ''; });
  }

  // 위젯 요소 확보 — 우측 상단 고정 플로팅 패널 (기본 숨김, 버튼으로 토글)
  // SPA가 문서를 교체해도 살아있는 문서 기준으로 복구
  function ensureWidget(doc) {
    ensureMinworkButton(doc);
    let widget = doc.getElementById(MINWORK_ID);
    if (widget) return widget;
    if (!doc.body) return null;
    widget = doc.createElement('div');
    widget.id = MINWORK_ID;
    widget.className = 'ehr-minwork';
    widget.style.display = 'none'; // 기본 숨김
    widget.innerHTML =
      '<div class="ehr-minwork-head">' +
        '<span class="ehr-minwork-title">근무계획</span>' +
        '<span class="ehr-minwork-pill"><span class="ehr-minwork-pill-dot"></span><span class="ehr-minwork-pill-text"></span></span>' +
        '<button type="button" class="ehr-minwork-close" title="닫기">&#10005;</button>' +
      '</div>' +
      '<div class="ehr-minwork-empty" style="display:none">' +
        '<div class="ehr-minwork-empty-icon"><i class="mdi mdi-calendar-blank"></i></div>' +
        '<div class="ehr-minwork-empty-title">등록된 근무 데이터가 없습니다</div>' +
        '<div class="ehr-minwork-empty-sub">이번 달 실적·계획이 아직 없어요. 근무계획을 등록하면 여기에서 진행 상황을 확인할 수 있습니다.</div>' +
      '</div>' +
      '<div class="ehr-minwork-delta"></div>' +
      '<div class="ehr-minwork-chips">' +
        '<div class="ehr-minwork-chip">' +
          `<div class="ehr-minwork-chip-label"><span class="ehr-minwork-swatch" style="background:${MINWORK_ACTUAL_COLOR}"></span>실적</div>` +
          '<div class="ehr-minwork-chip-value ehr-minwork-val-actual"></div>' +
        '</div>' +
        '<div class="ehr-minwork-op">+</div>' +
        '<div class="ehr-minwork-chip">' +
          `<div class="ehr-minwork-chip-label"><span class="ehr-minwork-swatch" style="background:${MINWORK_PLAN_COLOR}"></span>계획</div>` +
          '<div class="ehr-minwork-chip-value ehr-minwork-val-plan"></div>' +
        '</div>' +
        '<div class="ehr-minwork-op">=</div>' +
        '<div class="ehr-minwork-chip ehr-minwork-chip-total">' +
          '<div class="ehr-minwork-chip-label">예상</div>' +
          '<div class="ehr-minwork-chip-value ehr-minwork-val-total"></div>' +
        '</div>' +
      '</div>' +
      '<div class="ehr-minwork-barwrap">' +
        '<div class="ehr-minwork-bar">' +
          '<div class="ehr-minwork-fill-actual"></div>' +
          '<div class="ehr-minwork-fill-plan"></div>' +
        '</div>' +
        '<div class="ehr-minwork-split"></div>' +
        '<div class="ehr-minwork-today">오늘</div>' +
      '</div>' +
      '<div class="ehr-minwork-ruler">' +
        '<div class="ehr-minwork-ruler-line"></div>' +
        '<div class="ehr-minwork-tick-min"></div>' +
        '<div class="ehr-minwork-lab-min">최소 <b></b></div>' +
        '<div class="ehr-minwork-tick-std"></div>' +
        '<div class="ehr-minwork-lab-std">소정 <b></b></div>' +
      '</div>' +
      '<div class="ehr-minwork-legend">' +
        `<span class="ehr-minwork-leg-item"><span class="ehr-minwork-leg-sw" style="background:${MINWORK_ACTUAL_COLOR}"></span>실적 <span class="ehr-minwork-sub">이미 근무</span></span>` +
        `<span class="ehr-minwork-leg-item ehr-minwork-leg-plan-item"><span class="ehr-minwork-leg-sw" style="background:${MINWORK_PLAN_COLOR}"></span>계획 <span class="ehr-minwork-sub">남은 계획</span></span>` +
      '</div>';
    doc.body.appendChild(widget); // 플로팅 패널 — 문서 최상위에 부착
    widget.querySelector('.ehr-minwork-close').addEventListener('click', () => {
      minworkOpen = false;
      widget.style.display = 'none';
      doc.getElementById(MINWORK_BTN_ID)?.classList.remove('on');
    });
    lastMinworkKey = null; // 새 요소는 반드시 렌더
    return widget;
  }

  function renderMinworkWidget(doc, workMap) {
    const widget = ensureWidget(doc);
    if (!widget) return; // body 준비 전 → 다음 tick 재시도
    const display = minworkOpen ? '' : 'none';

    // 데이터 없음: 다른 달 조회(카드 0개) 또는 #realWorkTime 파싱 불가
    const summary = parseSummary(doc);
    if (!summary || !workMap) {
      if (++minworkEmptyTicks < 2) return; // 월 전환 직후 1 tick은 유예 (깜빡임 방지)
      if (lastMinworkKey !== 'empty') {
        updateMinworkButton(doc, null);   // 버튼: 회색 "근무 데이터 없음"
        setMinworkEmpty(widget, true);    // 패널: 빈 상태 메시지
        lastMinworkKey = 'empty';
      }
      if (widget.style.display !== display) widget.style.display = display;
      return;
    }
    minworkEmptyTicks = 0;
    if (!isMonthConsistent(workMap)) return; // 월 전환 중: 이번 tick 스킵

    const state = computeProjection(summary, workMap, todayYmd());
    const key = `${state.totalMin}|${state.actualMin}|${summary.sojungMin}|${summary.minimumMin}|${state.mode}`;
    if (key === lastMinworkKey) { // 값 불변 → 열림 상태만 동기화
      if (widget.style.display !== display) widget.style.display = display;
      return;
    }
    if (lastMinworkKey === 'empty') setMinworkEmpty(widget, false); // 빈 상태에서 복귀
    lastMinworkKey = key;
    widget.style.display = display;

    const zone = zoneFor(state.totalMin, summary);
    const { fg, bg, bd, label } = MINWORK_ZONE[zone];

    // 토글 버튼 필 + 패널 헤더 필 (라벨만) + 부제(소정 대비 증감)
    updateMinworkButton(doc, zone);
    const diff = state.totalMin - summary.sojungMin;
    const deltaTxt = diff >= 0
      ? `소정 대비 +${minToText(diff)} 초과`
      : `소정 대비 ${minToText(-diff)} 부족`;
    const pill = widget.querySelector('.ehr-minwork-pill');
    pill.style.color = fg;
    pill.style.background = bg;
    pill.style.borderColor = bd;
    widget.querySelector('.ehr-minwork-pill-dot').style.background = fg;
    widget.querySelector('.ehr-minwork-pill-text').textContent = label;
    widget.querySelector('.ehr-minwork-delta').textContent = deltaTxt;

    // 스탯 칩: 실적 + 계획 = 예상
    widget.querySelector('.ehr-minwork-val-actual').textContent = minToText(state.actualMin);
    widget.querySelector('.ehr-minwork-val-plan').textContent = minToText(state.planMin);
    widget.querySelector('.ehr-minwork-val-total').textContent = minToText(state.totalMin);

    // 동적 스케일: 예상/소정/최소 중 최댓값을 10시간(600분) 블록으로 올림 + 여유 600분
    // (디자인 확정 — 초과분도 바 안에 보이도록 기존 "소정=100% 고정"을 대체)
    const top = Math.max(state.totalMin, summary.sojungMin, summary.minimumMin);
    const scaleMax = Math.ceil(top / 600) * 600 + 600;
    const pct = v => +(v / scaleMax * 100).toFixed(2);
    const actualPct = pct(state.actualMin);

    widget.querySelector('.ehr-minwork-fill-actual').style.width = `${actualPct}%`;
    const fillPlan = widget.querySelector('.ehr-minwork-fill-plan');
    fillPlan.style.left = `${actualPct}%`;
    fillPlan.style.width = `${pct(state.planMin)}%`;

    // 실적/계획 경계의 흰 분할선 + "오늘" 플래그 (지난 달은 오늘이 없으므로 숨김)
    const split = widget.querySelector('.ehr-minwork-split');
    const today = widget.querySelector('.ehr-minwork-today');
    const showToday = state.mode === 'current' && state.planMin > 0;
    split.style.display = today.style.display = showToday ? '' : 'none';
    split.style.left = today.style.left = `${actualPct}%`;

    // 눈금자: 최소(회색) / 소정(마룬) 틱 + 라벨 (라벨은 틱 왼쪽으로 정렬해 충돌 방지)
    widget.querySelector('.ehr-minwork-tick-min').style.left = `${pct(summary.minimumMin)}%`;
    widget.querySelector('.ehr-minwork-lab-min').style.left = `${pct(summary.minimumMin)}%`;
    widget.querySelector('.ehr-minwork-lab-min b').textContent = minToText(summary.minimumMin);
    widget.querySelector('.ehr-minwork-tick-std').style.left = `${pct(summary.sojungMin)}%`;
    widget.querySelector('.ehr-minwork-lab-std').style.left = `${pct(summary.sojungMin)}%`;
    widget.querySelector('.ehr-minwork-lab-std b').textContent = minToText(summary.sojungMin);

    // 범례 (설명은 고정 텍스트 — 값은 상단 칩에 있음)
    widget.querySelector('.ehr-minwork-leg-plan-item').style.display = state.planMin > 0 ? '' : 'none';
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

  // ── 메인 루프 ─────────────────────────────────
  // SPA 구조: 페이지 새로고침 없이 메뉴를 열 때 iframe이 생기고, 닫으면 사라진다.
  // 따라서 "포기 타임아웃" 없이 영구적으로 감시한다.
  // 월 이동 시 달력 셀이 통째로 교체되므로 뱃지도 함께 사라지고,
  // 다음 tick에서 새 workList 데이터 기준으로 다시 주입된다.
  function run() {
    const doc = findWorkDoc();
    if (!doc) return; // 근무계획 화면이 안 열려 있음

    injectStyle(doc);
    const workMap = getWorkData(doc);
    if (workMap) injectBadges(doc, workMap);
    renderMinworkWidget(doc, workMap); // workMap null = 데이터 없는 달 → 빈 상태 표시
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
