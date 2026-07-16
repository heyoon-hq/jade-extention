// DOM 읽기 전담 — 원시 문자열만 뽑고 해석은 calc.js에 맡긴다 (설계문서 §3.3)
(function (Ehr) {
  'use strict';

  const { buildWorkMap, parseSummaryText } = Ehr.calc;

  // ── 근무계획 화면 iframe 문서 탐색 ─────────────
  // (iframe id는 메뉴/세션마다 달라질 수 있으므로 하드코딩하지 않음)
  function findWorkDoc() {
    const iframes = document.querySelectorAll('iframe');
    for (const frame of iframes) {
      let workDocument;
      try {
        workDocument = frame.contentDocument || frame.contentWindow.document;
      } catch (e) {
        continue; // cross-origin iframe은 무시
      }
      // 카드가 없어도(다른 달 조회 등) 근무계획 화면 자체는 인식해야 함 → 컨테이너 기준
      if (workDocument && workDocument.querySelector('#workList') && workDocument.querySelector('.e-calenda-card[value]')) {
        return workDocument;
      }
    }
    return null;
  }

  // ── workList 데이터 추출 ──────────────────────
  // DOM → 원시 문자열만 뽑고, 해석은 calc.js의 buildWorkMap()에 맡긴다.
  function getWorkData(workDocument) {
    const cards = workDocument.querySelectorAll('#workList .work-card');
    if (!cards.length) return null;

    const rawCards = [];
    cards.forEach(card => {
      const ymd = card.getAttribute('card_ymd'); // e.g. "20260701"
      if (!ymd) return;

      const planTimeElement = card.querySelector('.plan-time');
      let planTime = '';
      if (planTimeElement) {
        const clone = planTimeElement.cloneNode(true); // 버튼 텍스트 제거용 복제
        clone.querySelectorAll('button').forEach(button => button.remove());
        planTime = clone.textContent.trim().replace(/\s+/g, ' ');
      }

      rawCards.push({
        ymd,
        // .no-work-time.hiddenZone 이 "없으면" 쉬는 날 (숨김 해제 = 표시 중)
        isRestDay: !card.querySelector('.no-work-time.hiddenZone'),
        workTime: card.querySelector('.work-time')?.textContent.trim() || '',
        planTime,
        details: [...card.querySelectorAll('.m-work-detail')].map(detailList => ({
          dt: detailList.querySelector('dt')?.textContent.trim() || '',
          dd: detailList.querySelector('dd')?.textContent || '',
        })),
      });
    });

    return buildWorkMap(rawCards);
  }

  // #realWorkTime 요소 → 기준값. 해석은 calc.js의 parseSummaryText()가 한다.
  function parseSummary(workDocument) {
    const element = workDocument.getElementById('realWorkTime');
    return element ? parseSummaryText(element.textContent) : null;
  }

  Ehr.scrape = { findWorkDoc, getWorkData, parseSummary };
})(globalThis.Ehr = globalThis.Ehr || {});
