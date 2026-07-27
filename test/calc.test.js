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
test('durationToMinutes: "10시간 23분" 같은 eHR 표기를 분으로 바꾼다', () => {
  assert.equal(C.durationToMinutes('10시간 23분'), 623);
  assert.equal(C.durationToMinutes('8시간'), 480);
  assert.equal(C.durationToMinutes('45분'), 45);
  assert.equal(C.durationToMinutes('0시간'), 0);
});

test('minutesToText: 분을 eHR 표기로 되돌린다', () => {
  assert.equal(C.minutesToText(623), '10시간 23분');
  assert.equal(C.minutesToText(480), '8시간');
  assert.equal(C.minutesToText(45), '45분');
});

test('minutesBetween: 자정을 넘기는 근무는 다음날로 이어서 센다', () => {
  assert.equal(C.minutesBetween('09:00', '22:00'), 780);
  assert.equal(C.minutesBetween('22:00', '02:00'), 240);
});

// ── 휴게 자동차감 규정 ────────────────────────
// #timeSum 교차검증 완료 (2026-07: 재계산 207시간 30분 = #timeSum 완전 일치)
test('estimateBreakMinutes: 4시간 이하는 휴게가 없다', () => {
  assert.equal(C.estimateBreakMinutes(240, false), 0);
  assert.equal(C.estimateBreakMinutes(120, false), 0);
});

test('estimateBreakMinutes: 4시간 초과 8시간 이하는 30분', () => {
  assert.equal(C.estimateBreakMinutes(241, false), 30);
  assert.equal(C.estimateBreakMinutes(480, false), 30);
});

test('estimateBreakMinutes: 8시간 초과 12시간 이하는 60분', () => {
  assert.equal(C.estimateBreakMinutes(481, false), 60);
  assert.equal(C.estimateBreakMinutes(720, false), 60);
});

test('estimateBreakMinutes: 금요일 4:00~4:30 특례는 초과분만 차감해 근무 4시간을 유지한다', () => {
  // 실측 근거: 7/3(금) 재실 4:08 → 차감 8분, 7/10(금) 재실 4:21 → 차감 21분
  assert.equal(C.estimateBreakMinutes(248, true), 8);
  assert.equal(C.estimateBreakMinutes(261, true), 21);
  assert.equal(C.estimateBreakMinutes(269, true), 29);
  assert.equal(C.estimateBreakMinutes(270, true), 30, '4:30부터는 월~목과 동일');
});

test('isFriday: 요일을 판정한다', () => {
  assert.equal(C.isFriday('20260703'), true);
  assert.equal(C.isFriday('20260716'), false); // 목
});

// ── #realWorkTime 파싱 (기준값 동적 파싱, 하드코딩 금지) ──
test('parseSummaryText: 실근로/소정/최소를 뽑는다', () => {
  const s = C.parseSummaryText('80시간 2분 /177시간(169시간)');
  assert.deepEqual(s, { officialMinutes: 4802, sojungMinutes: 10620, minimumMinutes: 10140 });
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
  assert.equal(info.planSpanMinutes, 720);
  assert.equal(info.baseMinutes, 623);
  assert.equal(info.breakMinutes, 60, '재실 11:23 − 실근무 10:23 = 1시간');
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
  assert.equal(info.baseMinutes, 480);
});

// ── 월 일관성 (월 이동 중 tearing 방지) ────────
test('isMonthConsistent: 카드가 섞인 달이면 렌더를 막는다', () => {
  assert.equal(C.isMonthConsistent({ 20260701: {}, 20260731: {} }), true);
  assert.equal(C.isMonthConsistent({ 20260731: {}, 20260801: {} }), false);
  assert.equal(C.isMonthConsistent({}), false);
});

// ── 핵심: 예상 합계 계산 (요구사항.md 본문) ────
test('computeProjection: 2026-07 실측 데이터로 실적 80시간 2분 + 계획 98시간 = 예상 178시간 2분', () => {
  // fixture 카드엔 실제 출근시각(actualStartHm)이 없으므로 오늘도 계획 전체를 쓴다.
  // → 출근시각 반영 전의 카드 기준 baseline. 오늘 실출근 반영은 아래 effectivePlanSpanMinutes /
  //   'computeProjection: 오늘은 실제 출근시각 기준' 테스트에서 별도로 검증한다.
  const summary = C.parseSummaryText(fixture.realWorkTime);
  const workMap = C.buildWorkMap(fixture.cards);
  const state = C.computeProjection(summary, workMap, fixture.today);

  assert.equal(state.actualMinutes, 4802, '실적 80시간 2분');
  assert.equal(state.planMinutes, 5880, '계획 98시간');
  assert.equal(state.totalMinutes, 10682, '예상 178시간 2분');
  assert.equal(state.mode, 'current');
});

test('computeProjection: 요구사항 3줄 — 과거 실적(휴일근무 제외) + 오늘·미래 계획 = 근무계획 다이얼로그 값', () => {
  // 요구사항.md 본문을 한 케이스로 검증한다.
  //   ① 과거일자는 실근무 시간으로 계산 (대신 휴일 근무 시간은 제외)
  //   ② 오늘과 미래는 계획 시간으로 계산
  //   ③ 이 둘을 합쳐 최소 근로시간 충족 여부를 판단 (= 위젯에 표시되는 값)
  const summary = C.parseSummaryText(fixture.realWorkTime);
  const workMap = C.buildWorkMap(fixture.cards);
  const state = C.computeProjection(summary, workMap, fixture.today);

  // ① 과거 실적: 오늘(7/16) 이전 비휴무일의 '기본' 합과 일치해야 한다.
  //    7/11(토)은 휴일근무 4시간 18분이 있지만 실적에서 제외되므로, 이 합에 들어가지 않는다.
  let pastActualFromCards = 0;
  let holidayWorkMinutes = 0;
  Object.keys(workMap).forEach(ymd => {
    if (ymd >= fixture.today) return; // 과거만
    const day = workMap[ymd];
    if (day.isRestDay) {
      // 휴일근무일: 실근무가 있어도 실적에 넣지 않는다 (요구사항 ①의 "휴일 근무 제외")
      if (day.duration) holidayWorkMinutes += C.durationToMinutes(day.duration);
      return;
    }
    pastActualFromCards += day.baseMinutes;
  });
  assert.equal(holidayWorkMinutes, 258, '7/11 휴일근무 4시간 18분이 fixture에 실재한다');
  assert.equal(pastActualFromCards, 4802, '과거 비휴무일 기본 합 = 80시간 2분 (7/11 258분은 빠짐)');
  assert.equal(state.actualMinutes, pastActualFromCards, '실적은 과거 실근무(휴일근무 제외)와 일치');

  // ② 오늘·미래 계획: 오늘(7/16) 이후 비휴무일 계획(휴게 차감)의 합.
  let futurePlanFromCards = 0;
  Object.keys(workMap).forEach(ymd => {
    if (ymd < fixture.today) return; // 오늘·미래만
    const day = workMap[ymd];
    if (day.isRestDay || !day.planSpanMinutes) return;
    futurePlanFromCards += day.planSpanMinutes - C.estimateBreakMinutes(day.planSpanMinutes, C.isFriday(ymd));
  });
  assert.equal(state.planMinutes, futurePlanFromCards, '계획은 오늘·미래 계획시간(휴게 차감)과 일치');
  assert.equal(state.planMinutes, 5880, '계획 98시간');

  // ③ 합계 = 실적 + 계획. (fixture는 출근시각 정보가 없는 카드 기준이므로 오늘 계획 전체 반영)
  assert.equal(state.totalMinutes, state.actualMinutes + state.planMinutes, '예상 = 실적 + 계획');
  assert.equal(state.totalMinutes, 10682, '예상 178시간 2분 (카드 기준 baseline)');
  assert.equal(C.judgeZone(state.totalMinutes, summary), 'full', '소정 177시간 이상 → 완전 충족');
});

test('computeProjection: 오늘 이전 일자의 계획은 합산하지 않는다 (과거는 실적으로만)', () => {
  const summary = { officialMinutes: 600, sojungMinutes: 10620, minimumMinutes: 10140 };
  const workMap = {
    20260715: { isRestDay: false, planSpanMinutes: 720, baseMinutes: 0, duration: '10시간', breakMinutes: 60 },
    20260716: { isRestDay: false, planSpanMinutes: 720, baseMinutes: 0, duration: '', breakMinutes: 0 },
  };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.planMinutes, 660, '7/16 계획(12시간 − 휴게 60분)만');
});

test('computeProjection: 휴무일은 실근무가 있어도 계획 합산에서 무조건 제외한다', () => {
  // 요구사항: "대신 휴일 근무 시간은 제외"
  const summary = { officialMinutes: 0, sojungMinutes: 10620, minimumMinutes: 10140 };
  const workMap = {
    20260718: { isRestDay: true, planSpanMinutes: 480, baseMinutes: 0, duration: '4시간 18분', breakMinutes: 0 },
  };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.planMinutes, 0);
});

test('computeProjection: 오늘 진행분이 #realWorkTime에 반영되면 이중계산을 막기 위해 실적에서 차감한다', () => {
  // 2026-07-16 11:30 실측: 출근 09:15~11:27(2시간 12분)이 #realWorkTime에 반영되어 80:02 → 82:14로 오름.
  // 오늘 계획(09:00~22:00)이 planMinutes에 통째로 들어가므로 그대로 두면 오늘이 두 번 계산됨.
  const summary = C.parseSummaryText('82시간 14분 /177시간(169시간)');
  const workMap = C.buildWorkMap([{
    ymd: '20260716',
    workTime: '09:15 ~ 11:27 (2시간 12분)',
    planTime: '09:00 ~ 22:00 (계획시간)',
    isRestDay: false,
    details: [{ dt: '기본', dd: '2시간 12분' }, { dt: '연장', dd: '0시간' }],
  }]);
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.actualMinutes, 4802, '82시간 14분 − 오늘 2시간 12분 = 80시간 2분 (위젯 실측값과 일치)');
  assert.equal(state.planMinutes, 690, '오늘 계획 13시간 − 휴게 90분은 계획 쪽에 통째로');
});

test('computeProjection: 출근 전에는 오늘 실적이 없으므로 차감하지 않는다', () => {
  // 2026-07-16 10:40 실측: 출근 09:15 상태에서도 카드 .work-time 비어있고 #realWorkTime 미포함
  const summary = { officialMinutes: 4802, sojungMinutes: 10620, minimumMinutes: 10140 };
  const workMap = {
    20260716: { isRestDay: false, planSpanMinutes: 780, baseMinutes: 0, duration: '', breakMinutes: 0 },
  };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.actualMinutes, 4802);
});

test('computeProjection: 미래 전일 연차는 크레딧이 이미 실적에 선반영되므로 계획 기여가 0이다', () => {
  // 안 빼면 이중계산 (8월 196h→172h 보정 사례)
  const summary = { officialMinutes: 480, sojungMinutes: 10620, minimumMinutes: 10140 };
  const workMap = {
    20260720: { isRestDay: false, planSpanMinutes: 600, baseMinutes: 480, duration: '', breakMinutes: 0 },
  };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.planMinutes, 0);
});

test('computeProjection: 미래 부분 연차는 계획에서 크레딧만큼만 뺀다', () => {
  const summary = { officialMinutes: 240, sojungMinutes: 10620, minimumMinutes: 10140 };
  const workMap = {
    20260720: { isRestDay: false, planSpanMinutes: 600, baseMinutes: 240, duration: '', breakMinutes: 0 },
  };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.planMinutes, 300, '계획근무 540분(600−60) − 크레딧 240분');
});

test('computeProjection: 2026-08 실측 데이터로 실적 20시간 + 계획 152시간 = 예상 172시간', () => {
  // 미래 달(연차 3일 포함) 라이브 위젯 렌더값과 1분 단위로 일치해야 함
  const summary = C.parseSummaryText(august.realWorkTime);
  const workMap = C.buildWorkMap(august.cards);
  const state = C.computeProjection(summary, workMap, august.today);

  assert.equal(state.actualMinutes, 1200, '실적 20시간 (전부 연차 크레딧)');
  assert.equal(state.planMinutes, 9120, '계획 152시간');
  assert.equal(state.totalMinutes, 10320, '예상 172시간');
  assert.equal(C.judgeZone(state.totalMinutes, summary), 'minimum', '169시간 이상 177시간 미만 → 최소 충족');
});

test('computeProjection: 미래 달 연차 크레딧 합이 #realWorkTime 공식 실근로와 일치한다', () => {
  // eHR은 미래 연차도 실적에 선반영한다는 전제의 근거 — 이게 깨지면 계획 차감 로직도 무너짐
  const workMap = C.buildWorkMap(august.cards);
  const creditSum = Object.values(workMap)
    .filter(i => i.baseMinutes > 0 && !i.duration)
    .reduce((a, i) => a + i.baseMinutes, 0);
  assert.equal(creditSum, C.parseSummaryText(august.realWorkTime).officialMinutes, '8/3 8h + 8/4 8h + 8/5 4h = 20시간');
});

test('computeProjection: 연차 크레딧을 계획에서 빼지 않으면 판정이 완전 충족으로 뒤집힌다', () => {
  // 이 테스트가 연차 보정의 존재 이유. 보정 없이 계획을 단순 합산하면 8월은 196시간(완전 충족)이 되어
  // 실제로는 소정에 5시간 부족한데도 다 채운 것으로 오독됨.
  const summary = C.parseSummaryText(august.realWorkTime);
  const workMap = C.buildWorkMap(august.cards);

  let naivePlan = 0; // 연차를 무시한 단순 합산
  Object.keys(workMap).forEach(ymd => {
    const i = workMap[ymd];
    if (i.isRestDay || !i.planSpanMinutes) return;
    naivePlan += i.planSpanMinutes - C.estimateBreakMinutes(i.planSpanMinutes, C.isFriday(ymd));
  });

  assert.equal(summary.officialMinutes + naivePlan, 11760, '보정 없음 → 196시간');
  assert.equal(C.judgeZone(summary.officialMinutes + naivePlan, summary), 'full', '보정 없음 → 완전 충족(오답)');
  assert.equal(C.judgeZone(C.computeProjection(summary, workMap, august.today).totalMinutes, summary), 'minimum', '보정 있음 → 최소 충족(정답)');
});

test('computeProjection: 지난 달을 보면 past 모드이고 계획 합산이 없다', () => {
  const summary = { officialMinutes: 9000, sojungMinutes: 10620, minimumMinutes: 10140 };
  const workMap = { 20260601: { isRestDay: false, planSpanMinutes: 720, baseMinutes: 0, duration: '8시간', breakMinutes: 60 } };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.mode, 'past');
  assert.equal(state.planMinutes, 0);
  assert.equal(state.totalMinutes, 9000);
});

// ── 오늘 실제 출근시각 반영 (사용자 결정 2026-07-16) ──
// 오늘은 계획 시작이 아니라 "실제 출근시각 ~ 계획 종료"로 계산한다.
// 늦게 온 만큼 예상이 줄고, 계획대로 종료시각까지 채운다고 가정한다.
test('effectivePlanSpanMinutes: 실제 출근시각이 있으면 그 시각부터 계획 종료까지 센다', () => {
  // 계획 09:00~22:00인데 09:15에 출근 → 09:15~22:00 = 765분 (계획 전체 780분이 아님)
  assert.equal(C.effectivePlanSpanMinutes('09:00~22:00', '09:15'), 765);
});

test('effectivePlanSpanMinutes: 실제 출근시각이 없으면(출근 전) 계획 시작부터 센다', () => {
  assert.equal(C.effectivePlanSpanMinutes('09:00~22:00', ''), 780);
  assert.equal(C.effectivePlanSpanMinutes('09:00~22:00', null), 780);
});

test('effectivePlanSpanMinutes: 종료는 카드 계획 기준 — 일찍 퇴근해도 계획 종료까지 본다', () => {
  // 상태③(퇴근 후): 계획 09:00~20:00, 실제 출근 09:15, 17:24 퇴근 → 09:15~20:00
  // 실제 퇴근(17:24)이 아니라 계획 종료(20:00)까지가 예상이다 (사용자 결정)
  assert.equal(C.effectivePlanSpanMinutes('09:00~20:00', '09:15'), 645);
});

test('effectivePlanSpanMinutes: 계획 형식이 깨지면 0', () => {
  assert.equal(C.effectivePlanSpanMinutes('', '09:15'), 0);
});

test('computeProjection: 오늘은 실제 출근시각 기준으로 계획을 계산한다 (늦게 온 만큼 반영)', () => {
  // 09:15~22:00 = 765분, 휴게 90 → 675 = 11시간 15분 (계획 780→690이 아님)
  const summary = { officialMinutes: 4802, sojungMinutes: 10620, minimumMinutes: 10140 };
  const workMap = {
    20260716: { isRestDay: false, planShort: '09:00~22:00', planSpanMinutes: 780, baseMinutes: 0, duration: '', breakMinutes: 0, actualStartHm: '09:15' },
  };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.planMinutes, 675, '오늘 = 실제 출근 09:15 기준 11시간 15분');
});

test('computeProjection: 오늘 출근 전(실제 출근시각 없음)이면 계획 전체를 쓴다', () => {
  const summary = { officialMinutes: 4802, sojungMinutes: 10620, minimumMinutes: 10140 };
  const workMap = {
    20260716: { isRestDay: false, planShort: '09:00~22:00', planSpanMinutes: 780, baseMinutes: 0, duration: '', breakMinutes: 0, actualStartHm: '' },
  };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.planMinutes, 690, '출근 전 → 계획 780분 − 휴게 90 = 690');
});

test('computeProjection: 오늘 퇴근 후에도 실제 출근시각 기준 계획을 쓰고 실적은 이중계산을 차감한다', () => {
  // 상태③: 계획 09:00~20:00, 실제 출근 09:15, 실근무 7:39(459분)이 #realWorkTime에 포함됨
  const summary = { officialMinutes: 4802 + 459, sojungMinutes: 10620, minimumMinutes: 10140 };
  const workMap = {
    20260716: { isRestDay: false, planShort: '09:00~20:00', planSpanMinutes: 660, baseMinutes: 0, duration: '7시간 39분', breakMinutes: 0, actualStartHm: '09:15' },
  };
  const state = C.computeProjection(summary, workMap, '20260716');
  // 09:15~20:00 = 645분, 휴게 60 → 585 = 9시간 45분
  assert.equal(state.planMinutes, 585, '오늘 계획 = 실제 출근 09:15 ~ 계획 20:00');
  assert.equal(state.actualMinutes, 4802, '오늘 실근무 459분은 실적에서 차감(이중계산 방지)');
});

// ── 남은 계획일 + 행동 가이드 (①②③ — 요구사항 "부족하면 뭘 해야 하나") ──
test('computeProjection: 남은 계획일(오늘~미래 근무일) 수를 센다', () => {
  // 8월 근무일 20 − 연차 3 − (휴무는 애초 제외) = 계획 근무일 17
  const summary = C.parseSummaryText(august.realWorkTime);
  const workMap = C.buildWorkMap(august.cards);
  const state = C.computeProjection(summary, workMap, august.today);
  assert.equal(state.remainingPlanDays, 17, '연차일·휴무일은 하루 목표 분모에서 제외');
});

test('computeProjection: 지난 달은 남은 계획일이 0', () => {
  const summary = { officialMinutes: 9000, sojungMinutes: 10620, minimumMinutes: 10140 };
  const workMap = { 20260601: { isRestDay: false, planSpanMinutes: 720, baseMinutes: 0, duration: '8시간', breakMinutes: 60 } };
  const state = C.computeProjection(summary, workMap, '20260716');
  assert.equal(state.remainingPlanDays, 0);
});

test('minworkGuidance: 최소 충족·소정 미달이면 소정까지 하루 목표를 준다 (8월)', () => {
  const summary = { officialMinutes: 0, sojungMinutes: 10620, minimumMinutes: 10140 };
  const g = C.minworkGuidance({ totalMinutes: 10320 }, summary, 17); // 예상 172h
  assert.equal(g.zone, 'minimum');
  assert.equal(g.minimumDeltaMinutes, 180, '최소 대비 +3시간 (돈 기준 충족)');
  assert.equal(g.sojungDeltaMinutes, -300, '소정 대비 5시간 부족');
  assert.equal(g.perDayToMinimumMinutes, 0, '이미 최소 넘음 → 최소 목표 없음');
  assert.equal(g.perDayToSojungMinutes, 18, '5시간 ÷ 17일 = 하루 18분(올림)');
});

test('minworkGuidance: 미달이면 최소까지 하루 목표를 준다', () => {
  const summary = { officialMinutes: 0, sojungMinutes: 10620, minimumMinutes: 10140 };
  const g = C.minworkGuidance({ totalMinutes: 9900 }, summary, 8); // 예상 165h, 최소 169h 미달
  assert.equal(g.zone, 'under');
  assert.equal(g.minimumDeltaMinutes, -240, '최소 4시간 부족');
  assert.equal(g.perDayToMinimumMinutes, 30, '4시간 ÷ 8일 = 하루 30분');
});

test('minworkGuidance: 완전 충족이면 하루 목표가 없다', () => {
  const summary = { officialMinutes: 0, sojungMinutes: 10620, minimumMinutes: 10140 };
  const g = C.minworkGuidance({ totalMinutes: 10800 }, summary, 5);
  assert.equal(g.zone, 'full');
  assert.equal(g.perDayToMinimumMinutes, 0);
  assert.equal(g.perDayToSojungMinutes, 0);
});

test('minworkGuidance: 남은 계획일이 0이면 하루 목표를 낼 수 없다', () => {
  // 지난 달 조회 등 — 나눌 날이 없으면 상태만 보여주고 하루 목표는 0
  const summary = { officialMinutes: 0, sojungMinutes: 10620, minimumMinutes: 10140 };
  const g = C.minworkGuidance({ totalMinutes: 9900 }, summary, 0);
  assert.equal(g.perDayToMinimumMinutes, 0);
  assert.equal(g.remainingPlanDays, 0);
});

// ── 판정 (이상 기준) ──────────────────────────
test('judgeZone: 최소 미만은 미달', () => {
  assert.equal(C.judgeZone(10139, { sojungMinutes: 10620, minimumMinutes: 10140 }), 'under');
});

test('judgeZone: 최소 이상 소정 미만은 최소 충족', () => {
  assert.equal(C.judgeZone(10140, { sojungMinutes: 10620, minimumMinutes: 10140 }), 'minimum');
  assert.equal(C.judgeZone(10619, { sojungMinutes: 10620, minimumMinutes: 10140 }), 'minimum');
});

test('judgeZone: 소정 이상은 완전 충족', () => {
  assert.equal(C.judgeZone(10620, { sojungMinutes: 10620, minimumMinutes: 10140 }), 'full');
  assert.equal(C.judgeZone(10682, { sojungMinutes: 10620, minimumMinutes: 10140 }), 'full', '2026-07 실측');
});

// ── 달력 셀 뱃지 ──────────────────────────────
test('buildBadgeModel: 실근무가 있는 날은 합계와 휴게를 보여준다', () => {
  const m = C.buildBadgeModel({ isRestDay: false, duration: '10시간 23분', breakMinutes: 60, planShort: '09:00~21:00' }, '20260702', '목 2 09:00 ~ 21:00');
  assert.equal(m.kind, 'work');
  assert.equal(m.workText, '10시간 23분');
  assert.equal(m.breakMinutes, 60);
});

test('buildBadgeModel: 계획만 있는 미래일은 예상 근무시간을 보여준다', () => {
  const m = C.buildBadgeModel({ isRestDay: false, duration: '', planShort: '09:00~21:00', planSpanMinutes: 720 }, '20260720', '월 20 09:00 ~ 21:00');
  assert.equal(m.kind, 'planned');
  assert.equal(m.spanMinutes, 720);
  assert.equal(m.workMinutes, 660);
});

// ── 아래 2건은 실측으로 확인된 버그. 수정 전까지 RED로 남긴다. ──
// (2026-07-16 라이브 검증, 사용자 결정: 테스트로 고정만 하고 수정은 보류)

test('buildBadgeModel: 오늘 뱃지는 실제 출근시각 ~ 계획 기준으로 계산한다', () => {
  // 셀 "09:15 ~ 22:00"(실제 출근 ~ 계획)이면 실제 출근 09:15부터 센다.
  // 위젯도 오늘은 실제 출근시각을 쓰므로(computeProjection) 뱃지와 일치한다.
  // (2026-07-16 사용자 결정: 오늘은 실제 출근시각 기준. 예전엔 이 불일치를 버그로 봤으나 반대로 해소함)
  const info = { isRestDay: false, duration: '', planShort: '09:00~22:00', planSpanMinutes: 780 };
  const badge = C.buildBadgeModel(info, '20260716', '목 16 09:15 ~ 22:00');
  assert.equal(badge.spanMinutes, 765, '실제 출근 09:15 ~ 계획 22:00 = 765분');
  assert.equal(badge.workMinutes, 675, '765 − 휴게 90 = 675 = 11시간 15분');
});
