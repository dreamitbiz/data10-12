/* 가상 샘플 — 인증 관리대장 22건 + 이전/신규 인증서 글(전부 지어낸 값)
   인증기관 이름(DNV·ABS·LR·KR·BV·CCS·RINA·ClassNK)은 공개된 선급 이름만 쓰고, 제품·모델·인증서 번호·담당자는 모두 가상입니다.
   만료일은 「기준일」에서 며칠 뒤로 정해, 언제 열어도 만료·지연·임박·배포 필요·준비 시작·준비 예정·정상·완료가 고루 보이게 했습니다.
   (기본 설정 기준. Type Approval 리드타임 179일 = 준비 60 + 기관 심사 45 + 피드백 30 + 발급 14 + 여유 30) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./logic.js'));
  else root.CTSample = factory(root.CTLogic);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';

  var HEAD = ['No', '선급', '인증 구분', '제품군', '모델', '인증서 No.', '발급일자', '유효기간', '진행 상태', '담당 부서', '담당자', '비고'];
  // [선급, 인증 구분, 제품군, 모델, 만료(기준일 + 일), 진행 상태, 배포(완료 건), 주관 부서, 담당자, 비고, 리드타임(일·선택)]
  var ROWS = [
    ['DNV', 'Type Approval', '유압 실린더', 'HC-100 계열', 40, '기관 심사', '', '품질', '담당A', '시험 입회 일정 조율 중'],          // 임박
    ['ABS', 'Type Approval', '방향제어밸브', 'DV-20', 95, '준비', '', '품질', '담당B', ''],                                  // 지연(신청 기한 지남)
    ['LR', 'Type Approval', '유압 펌프', 'PV-45', 150, '준비', '', '품질', '담당A', ''],                                       // 준비 시작(진행 중)
    ['KR', 'Type Approval', '호스 어셈블리', 'HA-12', 185, '', '', '품질', '담당C', ''],                                      // 준비 예정
    ['BV', 'Type Approval', '피팅', 'FT-08', 400, '', '', '품질', '담당C', ''],                                               // 정상
    ['DNV', 'Works Approval', '공장 전체', '-', -12, '심사', '', '품질', '담당A', '공장 심사 보완 요청 대응 중'],                  // 만료
    ['KR', 'Works Approval', '공장 전체', '-', 260, '', '', '품질', '담당B', ''],                                              // 정상
    ['ABS', 'Type Approval', '유압 모터', 'HM-30', 20, '발급 완료', '', '품질', '담당B', '신규 인증서 수령'],                    // 배포 필요
    ['LR', 'Type Approval', '유압 실린더', 'HC-200 계열', 70, '발급 완료', 'Y', '품질', '담당A', ''],                           // 완료
    ['RINA', 'Type Approval', '밸브 블록', 'VB-10', 330, '', '', '개발', '담당D', ''],                                         // 정상
    ['CCS', 'Type Approval', '유압 펌프', 'PV-60', 175, '', '', '품질', '담당C', ''],                                          // 준비 시작(오늘 무렵)
    ['ClassNK', 'Type Approval', '유압 실린더', 'HC-300 계열', 600, '', '', '품질', '담당A', '', 240],                         // 정상(리드타임 240일 지정)
    ['BV', 'Works Approval', '공장 전체', '-', 130, '신청', '', '품질', '담당B', ''],                                          // 진행 중
    ['KR', 'ISO 9001', '품질경영시스템', '-', 45, '심사', '', '품질', '담당D', '사후 심사 일정 확정'],                          // 임박
    ['DNV', 'Type Approval', '어큐뮬레이터', 'AC-05', 210, '', '', '개발', '담당D', ''],                                       // 정상(내일 준비 예정 안내)
    ['ABS', 'Works Approval', '공장 전체', '-', 500, '', '', '품질', '담당B', ''],                                             // 정상
    ['KR', 'Type Approval', '오일 쿨러', 'OC-15', 88, '신청', '', '개발', '담당C', ''],                                         // 진행 중
    ['LR', 'Works Approval', '공장 전체', '-', 60, '심사', '', '품질', '담당A', ''],                                           // 임박
    ['BV', 'Type Approval', '유압 실린더', 'HC-400 계열', -40, '', '', '품질', '담당C', '갱신 여부 영업 확인 필요'],              // 만료
    ['DNV', 'Type Approval', '방향제어밸브', 'DV-40', 720, '', '', '품질', '담당B', ''],                                       // 정상
    ['CCS', 'Works Approval', '공장 전체', '-', 300, '', '', '품질', '담당D', ''],                                             // 정상
    ['RINA', 'Type Approval', '유압 펌프', 'PV-80', 110, '', '', '개발', '담당D', '']                                         // 지연(준비 시작 지남)
  ];
  var YEARS = { 'Type Approval': 5, 'Works Approval': 3, 'ISO 9001': 3 };
  var PREFIX = { 'Type Approval': 'TA', 'Works Approval': 'WA', 'ISO 9001': 'QMS' };

  /* today: 'YYYY-MM-DD' (기준일). 반환 { aoa, records(기대값), compare } */
  function build(today) {
    var aoa = [['인증 관리대장 (가상 샘플)'], ['기준일 ' + today + ' · 모든 값은 지어낸 것입니다'], HEAD];
    var expect = [];
    ROWS.forEach(function (r, i) {
      var exp = L.addDays(today, r[4]);
      var issued = L.addYears(exp, -YEARS[r[1]]);
      issued = L.addDays(issued, 1);
      var no = PREFIX[r[1]] + '-' + issued.slice(2, 4) + '-' + String(1000 + i * 37).slice(-4);
      var dist = r[6] === 'Y' ? L.addDays(today, -5) : '';
      var note = r[9] + (dist ? (r[9] ? ' · ' : '') + '배포 ' + dist : '');
      aoa.push([i + 1, r[0], r[1], r[2], r[3], no, issued, exp, r[5], r[7], r[8], note]);
      expect.push({ body: r[0], kind: r[1], product: r[2], model: r[3], certNo: no, issued: issued, expires: exp, stage: L.parseStage(r[5]), distributed: dist, leadDays: r[10] || null, offset: r[4] });
    });
    // 리드타임(일) 열 — 한 건만 값이 있음(ClassNK). 대장에 이런 열이 있으면 그 값을 씁니다
    aoa[2] = HEAD.concat(['갱신 리드타임(일)', '배포일']);
    for (var k = 3; k < aoa.length; k++) { var e = expect[k - 3]; aoa[k] = aoa[k].concat([e.leadDays || '', e.distributed || '']); }
    return { aoa: aoa, records: expect, compare: compareSample() };
  }

  /* 이전/신규 인증서 — 같은 형식의 가상 형식승인 인증서. 바뀐 곳: 번호·발급일·유효기간(정기), 보어 범위·정격압력·시험압력·규칙 판·적용 범위·제조 장소·조건 3·4 */
  var OLD = [
    'TYPE APPROVAL CERTIFICATE',
    'Certificate No.: TA-21-0457',
    'Date of issue: 2021-11-30',
    'Valid until: 2026-11-29',
    'Manufacturer: Example Hydraulics Ltd.',
    'Contact: cert.team@example-hydraulics.test',
    'Product: Hydraulic cylinder',
    'Type designation: HC-100 series',
    'Bore diameter: 40 - 200 mm',
    'Rated pressure: 350 bar',
    'Test pressure: 525 bar',
    'Operating temperature: -20 to +80 deg C',
    'Rules: Rules for Classification, Part 4 Chapter 7 (edition July 2020)',
    'Application: Steering gear and deck machinery',
    'Place of manufacture: Plant 1',
    'Conditions of approval:',
    '1. Each cylinder shall be pressure tested at 1.5 x rated pressure.',
    '2. Material certificates shall be type 3.1 according to EN 10204.',
    '3. Marking shall include type designation and serial number.'
  ].join('\n');
  var NEW = [
    'TYPE APPROVAL CERTIFICATE',
    'Certificate No.: TA-26-0981',
    'Date of issue: 2026-10-15',
    'Valid until: 2031-10-14',
    'Manufacturer: Example Hydraulics Ltd.',
    'Contact: cert.team@example-hydraulics.test',
    'Product: Hydraulic cylinder',
    'Type designation: HC-100 series',
    'Bore diameter: 40 - 250 mm',
    'Rated pressure: 420 bar',
    'Test pressure: 630 bar',
    'Operating temperature: -20 to +80 deg C',
    'Rules: Rules for Classification, Part 4 Chapter 7 (edition January 2025)',
    'Application: Steering gear, deck machinery and offshore cranes',
    'Place of manufacture: Plant 1 and Plant 2',
    'Conditions of approval:',
    '1. Each cylinder shall be pressure tested at 1.5 x rated pressure.',
    '2. Material certificates shall be type 3.1 according to EN 10204.',
    '3. Marking shall include type designation, serial number and rated pressure.',
    '4. Type testing shall be repeated when design changes affect pressure-retaining parts.'
  ].join('\n');
  function compareSample() {
    return { oldText: OLD, newText: NEW, oldName: '인증서_이전_샘플.txt', newName: '인증서_신규_샘플.txt', maskWords: ['Example Hydraulics Ltd.', 'example-hydraulics'] };
  }

  return { HEAD: HEAD, ROWS: ROWS, build: build, compareSample: compareSample, OLD: OLD, NEW: NEW };
});
