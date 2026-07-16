// 월간 최소근로 충족 위젯 (설계문서 §3.5)
// 모듈 상태 3종이 이 스코프에 갇힌다 — 분할의 이득 중 하나
(function (Ehr) {
  'use strict';

  const { minToText, isMonthConsistent, computeProjection, zoneFor } = Ehr.calc;
  const { parseSummary } = Ehr.scrape;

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

  Ehr.minwork = { renderMinworkWidget };
})(globalThis.Ehr = globalThis.Ehr || {});
