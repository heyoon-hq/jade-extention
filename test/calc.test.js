// eHR 최소근로 계산 로직 단위테스트
// 기준 문서: 체크사항/요구사항.md
//   - 과거일자는 실근무 시간으로 계산 (휴일 근무 시간은 제외)
//   - 오늘과 미래는 계획 시간으로 계산
//   - 실적 = #realWorkTime − 오늘 근무시간 / 계획 = 오늘 이후 계획시간 총합
const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./fixtures/2026-07.json');
const august = require('./fixtures/2026-08.json');
const C = require('../src/calc.js');

// ── 시간 파싱 유틸 ────────────────────────────
test('durationToMin: "10시간 23분" 같은 eHR 표기를 분으로 바꾼다', () => {
  assert.equal(C.durationToMin('10시간 23분'), 623);
  assert.equal(C.durationToMin('8시간'), 480);
  assert.equal(C.durationToMin('45분'), 45);
  assert.equal(C.durationToMin('0시간'), 0);
});

test('minToText: 분을 eHR 표기로 되돌린다', () => {
  assert.equal(C.minToText(623), '10시간 23분');
  assert.equal(C.minToText(480), '8시간');
  assert.equal(C.minToText(45), '45분');
});

test('spanMinutes: 자정을 넘기는 근무는 다음날로 이어서 센다', () => {
  assert.equal(C.spanMinutes('09:00', '22:00'), 780);
  assert.equal(C.spanMinutes('22:00', '02:00'), 240);
});

// ── 휴게 자동차감 규정 ────────────────────────
// #timeSum 교차검증 완료 (2026-07: 재계산 207시간 30분 = #timeSum 완전 일치)
test('estimateBreak: 4시간 이하는 휴게가 없다', () => {
  assert.equal(C.estimateBreak(240, false), 0);
  assert.equal(C.estimateBreak(120, false), 0);
});

test('estimateBreak: 4시간 초과 8시간 이하는 30분', () => {
  assert.equal(C.estimateBreak(241, false), 30);
  assert.equal(C.estimateBreak(480, false), 30);
});

test('estimateBreak: 8시간 초과 12시간 이하는 60분', () => {
  assert.equal(C.estimateBreak(481, false), 60);
  assert.equal(C.estimateBreak(720, false), 60);
});

test('estimateBreak: 금요일 4:00~4:30 특례는 초과분만 차감해 근무 4시간을 유지한다', () => {
  // 실측 근거: 7/3(금) 재실 4:08 → 차감 8분, 7/10(금) 재실 4:21 → 차감 21분
  assert.equal(C.estimateBreak(248, true), 8);
  assert.equal(C.estimateBreak(261, true), 21);
  assert.equal(C.estimateBreak(269, true), 29);
  assert.equal(C.estimateBreak(270, true), 30, '4:30부터는 월~목과 동일');
});

test('isFridayYmd: 요일을 판정한다', () => {
  assert.equal(C.isFridayYmd('20260703'), true);
  assert.equal(C.isFridayYmd('20260716'), false); // 목
});

// ── #realWorkTime 파싱 (기준값 동적 파싱, 하드코딩 금지) ──
test('parseSummaryText: 실근로/소정/최소를 뽑는다', () => {
  const s = C.parseSummaryText('80시간 2분 /177시간(169시간)');
  assert.deepEqual(s, { officialMin: 4802, sojungMin: 10620, minimumMin: 10140 });
});

test('parseSummaryText: 형식이 깨지면 null (위젯을 숨기기 위함)', () => {
  assert.equal(C.parseSummaryText(''), null);
  assert.equal(C.parseSummaryText('80시간 2분'), null, '구분자 / 없음');
  assert.equal(C.parseSummaryText('80시간 2분 /177시간'), null, '최소 괄호 없음');
  assert.equal(C.parseSummaryText('80시간 2분 /0시간(0시간)'), null, '기준값 0');
  assert.equal(C.parseSummaryText('80시간 2분 /100시간(169시간)'), null, '최소>소정 역전');
});

// ── 카드 파싱 ────────────────────────────────
test('parseCard: 실근무 카드에서 합계와 휴게(재실−실근무)를 뽑는다', () => {
  const info = C.parseCard({
    ymd: '20260702',
    workTime: '09:14 ~ 20:37 (10시간 23분)',
    planTime: '09:00 ~ 21:00 (계획시간)',
    isRestDay: false,
    details: [{ dt: '기본', dd: '10시간 23분' }, { dt: '연장', dd: '0시간' }],
  });
  assert.equal(info.duration, '10시간 23분');
  assert.equal(info.planShort, '09:00~21:00');
  assert.equal(info.planSpanMin, 720);
  assert.equal(info.baseMin, 623);
  assert.equal(info.breakMin, 60, '재실 11:23 − 실근무 10:23 = 1시간');
});

test('parseCard: 연차일은 실근무 없이 기본 크레딧만 있다', () => {
  const info = C.parseCard({
    ymd: '20260706',
    workTime: '',
    planTime: '09:00 ~ 19:00 (계획시간)',
    isRestDay: false,
    details: [{ dt: '기본', dd: '8시간' }, { dt: '연장', dd: '0시간' }],
  });
  assert.equal(info.duration, '');
  assert.equal(info.baseMin, 480);
});

// ── 월 일관성 (월 이동 중 tearing 방지) ────────
test('isMonthConsistent: 카드가 섞인 달이면 렌더를 막는다', () => {
  assert.equal(C.isMonthConsistent({ 20260701: {}, 20260731: {} }), true);
  assert.equal(C.isMonthConsistent({ 20260731: {}, 20260801: {} }), false);
  assert.equal(C.isMonthConsistent({}), false);
});

// ── 핵심: 예상 합계 계산 (요구사항.md 본문) ────
test('computeProjection: 2026-07 실측 데이터로 실적 80시간 2분 + 계획 98시간 = 예상 178시간 2분', () => {
  // 2026-07-16 라이브 위젯 렌더값과 1분 단위로 일치해야 함
  const summary = C.parseSummaryText(fixture.realWorkTime);
  const workMap = C.buildWorkMap(fixture.cards);
  const state = C.computeProjection(summary, workMap, fixture.today);

  assert.equal(state.actualMin, 4802, '실적 80시간 2분');
  assert.equal(state.planMin, 5880, '계획 98시간');
  assert.equal(state.totalMin, 10682, '예상 178시간 2분');
  assert.equal(state.mode, 'current');
});

test('computeProjection: 오늘 이전 일자의 계획은 합산하지 않는다 (과거는 실적으로만)', () => {
  const summary = { officialMin: 600, sojungMin: 10620, minimumMin: 10140 };
  const workMap = {
    20260715: { isRestDay: false, planSpanMin: 720, baseMin: 0, duration: '10시간', breakMin: 60 },
    20260716: { isRestDay: false, planSpanMin: 720, baseMin: 0, duration: '', breakMin: 0 },
  };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.planMin, 660, '7/16 계획(12시간 − 휴게 60분)만');
});

test('computeProjection: 휴무일은 실근무가 있어도 계획 합산에서 무조건 제외한다', () => {
  // 요구사항: "대신 휴일 근무 시간은 제외"
  const summary = { officialMin: 0, sojungMin: 10620, minimumMin: 10140 };
  const workMap = {
    20260718: { isRestDay: true, planSpanMin: 480, baseMin: 0, duration: '4시간 18분', breakMin: 0 },
  };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.planMin, 0);
});

test('computeProjection: 오늘 진행분이 #realWorkTime에 반영되면 이중계산을 막기 위해 실적에서 차감한다', () => {
  // 2026-07-16 11:30 실측: 출근 09:15~11:27(2시간 12분)이 #realWorkTime에 반영되어 80:02 → 82:14로 오름.
  // 오늘 계획(09:00~22:00)이 planMin에 통째로 들어가므로 그대로 두면 오늘이 두 번 계산됨.
  const summary = C.parseSummaryText('82시간 14분 /177시간(169시간)');
  const workMap = C.buildWorkMap([{
    ymd: '20260716',
    workTime: '09:15 ~ 11:27 (2시간 12분)',
    planTime: '09:00 ~ 22:00 (계획시간)',
    isRestDay: false,
    details: [{ dt: '기본', dd: '2시간 12분' }, { dt: '연장', dd: '0시간' }],
  }]);
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.actualMin, 4802, '82시간 14분 − 오늘 2시간 12분 = 80시간 2분 (위젯 실측값과 일치)');
  assert.equal(state.planMin, 690, '오늘 계획 13시간 − 휴게 90분은 계획 쪽에 통째로');
});

test('computeProjection: 출근 전에는 오늘 실적이 없으므로 차감하지 않는다', () => {
  // 2026-07-16 10:40 실측: 출근 09:15 상태에서도 카드 .work-time 비어있고 #realWorkTime 미포함
  const summary = { officialMin: 4802, sojungMin: 10620, minimumMin: 10140 };
  const workMap = {
    20260716: { isRestDay: false, planSpanMin: 780, baseMin: 0, duration: '', breakMin: 0 },
  };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.actualMin, 4802);
});

test('computeProjection: 미래 전일 연차는 크레딧이 이미 실적에 선반영되므로 계획 기여가 0이다', () => {
  // 안 빼면 이중계산 (8월 196h→172h 보정 사례)
  const summary = { officialMin: 480, sojungMin: 10620, minimumMin: 10140 };
  const workMap = {
    20260720: { isRestDay: false, planSpanMin: 600, baseMin: 480, duration: '', breakMin: 0 },
  };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.planMin, 0);
});

test('computeProjection: 미래 부분 연차는 계획에서 크레딧만큼만 뺀다', () => {
  const summary = { officialMin: 240, sojungMin: 10620, minimumMin: 10140 };
  const workMap = {
    20260720: { isRestDay: false, planSpanMin: 600, baseMin: 240, duration: '', breakMin: 0 },
  };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.planMin, 300, '계획근무 540분(600−60) − 크레딧 240분');
});

test('computeProjection: 2026-08 실측 데이터로 실적 20시간 + 계획 152시간 = 예상 172시간', () => {
  // 미래 달(연차 3일 포함) 라이브 위젯 렌더값과 1분 단위로 일치해야 함
  const summary = C.parseSummaryText(august.realWorkTime);
  const workMap = C.buildWorkMap(august.cards);
  const state = C.computeProjection(summary, workMap, august.today);

  assert.equal(state.actualMin, 1200, '실적 20시간 (전부 연차 크레딧)');
  assert.equal(state.planMin, 9120, '계획 152시간');
  assert.equal(state.totalMin, 10320, '예상 172시간');
  assert.equal(C.zoneFor(state.totalMin, summary), 'min', '169시간 이상 177시간 미만 → 최소 충족');
});

test('computeProjection: 미래 달 연차 크레딧 합이 #realWorkTime 공식 실근로와 일치한다', () => {
  // eHR은 미래 연차도 실적에 선반영한다는 전제의 근거 — 이게 깨지면 계획 차감 로직도 무너짐
  const workMap = C.buildWorkMap(august.cards);
  const creditSum = Object.values(workMap)
    .filter(i => i.baseMin > 0 && !i.duration)
    .reduce((a, i) => a + i.baseMin, 0);
  assert.equal(creditSum, C.parseSummaryText(august.realWorkTime).officialMin, '8/3 8h + 8/4 8h + 8/5 4h = 20시간');
});

test('computeProjection: 연차 크레딧을 계획에서 빼지 않으면 판정이 완전 충족으로 뒤집힌다', () => {
  // 이 테스트가 연차 보정의 존재 이유. 보정 없이 계획을 단순 합산하면 8월은 196시간(완전 충족)이 되어
  // 실제로는 소정에 5시간 부족한데도 다 채운 것으로 오독됨.
  const summary = C.parseSummaryText(august.realWorkTime);
  const workMap = C.buildWorkMap(august.cards);

  let naivePlan = 0; // 연차를 무시한 단순 합산
  Object.keys(workMap).forEach(ymd => {
    const i = workMap[ymd];
    if (i.isRestDay || !i.planSpanMin) return;
    naivePlan += i.planSpanMin - C.estimateBreak(i.planSpanMin, C.isFridayYmd(ymd));
  });

  assert.equal(summary.officialMin + naivePlan, 11760, '보정 없음 → 196시간');
  assert.equal(C.zoneFor(summary.officialMin + naivePlan, summary), 'full', '보정 없음 → 완전 충족(오답)');
  assert.equal(C.zoneFor(C.computeProjection(summary, workMap, august.today).totalMin, summary), 'min', '보정 있음 → 최소 충족(정답)');
});

test('computeProjection: 지난 달을 보면 past 모드이고 계획 합산이 없다', () => {
  const summary = { officialMin: 9000, sojungMin: 10620, minimumMin: 10140 };
  const workMap = { 20260601: { isRestDay: false, planSpanMin: 720, baseMin: 0, duration: '8시간', breakMin: 60 } };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.mode, 'past');
  assert.equal(state.planMin, 0);
  assert.equal(state.totalMin, 9000);
});

// ── 판정 (이상 기준) ──────────────────────────
test('zoneFor: 최소 미만은 미달', () => {
  assert.equal(C.zoneFor(10139, { sojungMin: 10620, minimumMin: 10140 }), 'under');
});

test('zoneFor: 최소 이상 소정 미만은 최소 충족', () => {
  assert.equal(C.zoneFor(10140, { sojungMin: 10620, minimumMin: 10140 }), 'min');
  assert.equal(C.zoneFor(10619, { sojungMin: 10620, minimumMin: 10140 }), 'min');
});

test('zoneFor: 소정 이상은 완전 충족', () => {
  assert.equal(C.zoneFor(10620, { sojungMin: 10620, minimumMin: 10140 }), 'full');
  assert.equal(C.zoneFor(10682, { sojungMin: 10620, minimumMin: 10140 }), 'full', '2026-07 실측');
});

// ── 달력 셀 뱃지 ──────────────────────────────
test('badgeModel: 실근무가 있는 날은 합계와 휴게를 보여준다', () => {
  const m = C.badgeModel({ isRestDay: false, duration: '10시간 23분', breakMin: 60, planShort: '09:00~21:00' }, '20260702', '목 2 09:00 ~ 21:00');
  assert.equal(m.kind, 'work');
  assert.equal(m.workText, '10시간 23분');
  assert.equal(m.breakMin, 60);
});

test('badgeModel: 계획만 있는 미래일은 예상 근무시간을 보여준다', () => {
  const m = C.badgeModel({ isRestDay: false, duration: '', planShort: '09:00~21:00', planSpanMin: 720 }, '20260720', '월 20 09:00 ~ 21:00');
  assert.equal(m.kind, 'planned');
  assert.equal(m.spanMin, 720);
  assert.equal(m.workMin, 660);
});

// ── 아래 2건은 실측으로 확인된 버그. 수정 전까지 RED로 남긴다. ──
// (2026-07-16 라이브 검증, 사용자 결정: 테스트로 고정만 하고 수정은 보류)

test('[BUG] 휴일근무일은 "휴무" 뱃지에 실근무 시간도 함께 보여야 한다', () => {
  // 실측: 7/11(토) 13:00~17:18 (4시간 18분) 근무했는데 달력엔 "휴무"만 뜨고 근무 사실이 사라짐
  // 실적 합산에서 제외되는 것은 규정상 맞지만, 화면에서까지 숨길 이유는 없음
  const m = C.badgeModel({ isRestDay: true, duration: '4시간 18분', breakMin: 0, planShort: '13:00~21:00' }, '20260711', '토 11 13:00 ~ 21:00');
  assert.equal(m.workText, '4시간 18분', '휴무일이어도 실근무 기록은 표시');
});

test('[BUG] 오늘 뱃지는 실제 출근시각이 아니라 카드 계획시간을 기준으로 계산해야 한다', () => {
  // 실측: 7/16 셀 텍스트가 "09:15 ~ 22:00"(실제 출근시각)이라 뱃지는 예상 11시간 15분,
  // 위젯은 카드 plan-time "09:00~22:00" 기준 11시간 30분 → 같은 날 두 숫자가 15분 불일치.
  // 출근 전엔 계획, 출근 후엔 출근시각으로 슬그머니 바뀌는 것도 문제.
  const info = { isRestDay: false, duration: '', planShort: '09:00~22:00', planSpanMin: 780 };
  const m = C.badgeModel(info, '20260716', '목 16 09:15 ~ 22:00');
  assert.equal(m.spanMin, 780, '카드 plan-time(09:00~22:00) 기준이어야 위젯과 일치');
});
