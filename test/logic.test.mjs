// 실행: node test/logic.test.mjs   (의존성 없음 — vendor 의 SheetJS 만 씀)
// 실제 관리대장·인증서는 아직 받지 않았습니다(기획서 10장 ①②). 제출 글의 항목대로 만든 작은 가상 표와 가상 샘플로 검사합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const L = require('../js/logic.js');
const Sample = require('../js/sample-data.js');
const XLSX = require('../vendor/xlsx.full.min.js');
const E = require('../js/ai-endpoint.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.error('  FAIL ' + name + '\n       ' + e.message); process.exitCode = 1; }
}
const T = '2026-10-21';
const S = L.cleanSettings({});

console.log('날짜 읽기');
test('여러 표기의 날짜를 같은 날로 읽음 (ISO·점·한글·영문 월·일.월.년·엑셀 일련번호)', () => {
  ['2027-03-15', '2027.3.15', '2027년 3월 15일', '15-Mar-2027', '15 March 2027', 'March 15, 2027', '15.03.2027', '15/03/2027', 46461].forEach(v => assert.equal(L.toISO(v), '2027-03-15', String(v)));
  assert.equal(L.toISO(new Date(2027, 2, 15)), '2027-03-15');
});
test('없는 날짜·빈칸은 빈 글자, 「/」 일·월이 둘 다 12 이하면 애매하다고 알림', () => {
  assert.equal(L.toISO('2027-02-30'), ''); assert.equal(L.toISO(''), ''); assert.equal(L.toISO('미정'), '');
  assert.equal(L.toISO('05/06/2027'), '2027-06-05'); assert.equal(L.isAmbiguousDate('05/06/2027'), true);
  assert.equal(L.isAmbiguousDate('15/03/2027'), false); assert.equal(L.toISO('03/15/2027'), '2027-03-15');
});
test('날짜 계산 — 더하기·사이 일수·해 더하기(2월 29일)', () => {
  assert.equal(L.addDays('2026-12-25', 10), '2027-01-04');
  assert.equal(L.daysBetween('2026-10-21', '2026-11-30'), 40);
  assert.equal(L.addYears('2028-02-29', 1), '2029-02-28');
  assert.equal(L.dLabel(0), 'D-day'); assert.equal(L.dLabel(5), 'D-5'); assert.equal(L.dLabel(-3), 'D+3');
});

console.log('관리대장 열 찾기');
const HEAD = ['인증기관', '인증 종류', '제품', '모델', '인증서 번호', '발급일', '만료일', '진행 단계', '주관 부서', '담당자', '비고'];
const TINY = [
  ['■ 인증 관리대장'], [], HEAD,
  ['DNV', 'Type Approval', '실린더', 'C-1', 'TA-1', '2022-01-10', '2027-01-09', '준비', '품질', '담당A', ''],
  ['ABS', 'Works Approval', '공장', '-', 'WA-1', '2024.03.01', '28-Feb-2027', '', '품질', '담당B', ''],
  ['KR', 'ISO 9001', '시스템', '-', 'Q-1', '2024-01-01', '미정', '', '', '', ''],     // 만료일 못 읽음 → 건너뜀
  ['BV', 'TA', '밸브', 'V-1', 'TA-2', '2023-05-01', '05/06/2028', '심사', '', '', ''],  // 애매한 날짜 → 알림
  [],
  ['합계', '', '', '', '', '', '', '', '', '', '']
];
test('제목·빈 줄 아래 머리행을 찾고 열을 모두 연결', () => {
  const d = L.detectColumns(TINY);
  assert.equal(d.headerRow, 2);
  ['body', 'kind', 'product', 'model', 'certNo', 'issued', 'expires', 'stage', 'owner', 'person', 'note'].forEach((f, i) => assert.equal(d.map[f], i, f));
  assert.deepEqual(d.missing, []);
});
test('열 이름이 달라도 찾음 — 선급·인증 구분·인증서 No.·유효기간·진행 상태·담당 부서·리드타임(일)', () => {
  const d = L.detectColumns([Sample.HEAD.concat(['갱신 리드타임(일)', '배포일'])]);
  assert.equal(d.map.body, 1); assert.equal(d.map.kind, 2); assert.equal(d.map.certNo, 5); assert.equal(d.map.expires, 7);
  assert.equal(d.map.stage, 8); assert.equal(d.map.owner, 9); assert.equal(d.map.leadDays, 12); assert.equal(d.map.distributed, 13);
  assert.equal(L.matchField('Valid until'), 'expires'); assert.equal(L.matchField('Classification Society'), 'body');
  assert.equal(L.matchField('Date of Issue'), 'issued'); assert.equal(L.matchField('인증 만료일'), 'expires');
});
test('필수 열(만료일)이 없으면 알리고, 열 연결(덮어쓰기)로 고칠 수 있음', () => {
  const aoa = [['기관', '종류', '끝나는 날'], ['DNV', 'TA', '2027-01-01']];
  const d = L.detectColumns(aoa);
  assert.equal(d.headerRow, -1); assert.ok(d.missing.includes('expires'));
  const p = L.parseSheet(aoa, { overrides: { expires: 2 } });
  assert.equal(p.records.length, 1); assert.equal(p.records[0].expires, '2027-01-01');
});

console.log('행 읽기 · 합치기');
test('합계 줄·빈 줄 건너뜀, 만료일 못 읽은 행은 알리고 건너뜀, 애매한 날짜 알림', () => {
  const p = L.parseSheet(TINY);
  assert.equal(p.records.length, 3);
  assert.ok(p.warnings.some(w => w.row === 6 && /만료일/.test(w.msg)));
  assert.ok(p.warnings.some(w => w.row === 7 && /일\/월/.test(w.msg)));
  assert.equal(p.records[1].expires, '2027-02-28'); assert.equal(p.records[1].issued, '2024-03-01');
  assert.equal(p.records[0].stage, 'prep'); assert.equal(p.records[2].stage, 'review');
});
test('진행 단계 글자 → 단계', () => {
  const m = { '': 'none', '미착수': 'none', '준비중': 'prep', '서류 작성': 'prep', '신청': 'apply', '접수 완료': 'apply', '기관 심사': 'review', '보완 요청 대응': 'review', '발급 완료': 'done', '갱신완료': 'done', 'Issued': 'done' };
  Object.keys(m).forEach(k => assert.equal(L.parseStage(k), m[k], k));
});
test('같은 인증을 다시 가져오면 한 행 — 새 값으로 고치되 도구에서 바꾼 진행 단계·배포일은 지킴', () => {
  const a = L.parseSheet(TINY).records;
  a[0].stage = 'apply'; a[0].distributed = '';
  a[1].distributed = '2026-10-01';
  const b = L.parseSheet(TINY).records; b[0].note = '새 비고';
  const m = L.mergeRecords(a, b);
  assert.equal(m.records.length, 3); assert.deepEqual(m.stat, { added: 0, updated: 3 });
  assert.equal(m.records[0].stage, 'apply'); assert.equal(m.records[0].note, '새 비고'); assert.equal(m.records[1].distributed, '2026-10-01');
  assert.equal(m.records[0].id, a[0].id);
});
test('다음 주기로 넘기기 — 이전 번호·날짜는 이력에, 단계는 미착수로, 새 만료일은 이전보다 뒤여야', () => {
  const r = { body: 'DNV', kind: 'TA', certNo: 'TA-1', issued: '2022-01-10', expires: '2027-01-09', stage: 'done', distributed: '2026-12-01', history: [] };
  const n = L.renewRecord(r, { certNo: 'TA-9', issued: '2026-12-20', expires: '2031-12-19' }, '2026-12-21');
  assert.equal(n.certNo, 'TA-9'); assert.equal(n.expires, '2031-12-19'); assert.equal(n.stage, 'none'); assert.equal(n.distributed, '');
  assert.deepEqual(n.history[0], { certNo: 'TA-1', issued: '2022-01-10', expires: '2027-01-09', applied: '', distributed: '2026-12-01', closed: '2026-12-21' });
  assert.equal(r.stage, 'done', '원본은 그대로');
  assert.throws(() => L.renewRecord(r, { expires: '2026-01-01' }, T), /뒤여야/);
});

console.log('리드타임 · 만료일 역산');
test('Type Approval: 만료일에서 여유 30 → 발급 14 → 피드백 30 → 기관 심사 45 → 준비 60 을 거꾸로 (전체 179일)', () => {
  const p = L.plan({ kind: 'Type Approval', expires: '2027-06-30' }, S);
  assert.equal(p.lead, 179);
  assert.equal(p.targetIssue, '2027-05-31'); assert.equal(p.issueStart, '2027-05-17'); assert.equal(p.feedbackStart, '2027-04-17');
  assert.equal(p.applyDate, '2027-03-03'); assert.equal(p.prepStart, '2027-01-02'); assert.equal(p.noticeDate, '2026-12-03');
  assert.equal(L.daysBetween(p.prepStart, p.expires), 179);
  p.phases.forEach((ph, i) => { if (i) assert.equal(ph.from, p.phases[i - 1].to, '단계가 이어짐'); });
});
test('인증 종류 맞추기 — 약어(TA)는 낱말일 때만, 모르는 종류는 기본값', () => {
  assert.match(L.kindRule(S, 'TA').name, /Type Approval/);
  assert.match(L.kindRule(S, '공장승인').name, /Works/);
  assert.match(L.kindRule(S, 'ISO 9001').name, /ISO/);
  assert.match(L.kindRule(S, 'DATA sheet').name, /기타/, '「DATA」 안의 ta 에 걸리면 안 됨');
  assert.match(L.kindRule(S, 'PED').name, /기타/);
});
test('기관별 추가 일수는 기관 심사 기간에 더함', () => {
  const S2 = L.cleanSettings({ bodyExtra: [{ body: 'ABS', days: 15 }] });
  const a = L.plan({ body: 'ABS', kind: 'TA', expires: '2027-06-30' }, S2), b = L.plan({ body: 'DNV', kind: 'TA', expires: '2027-06-30' }, S2);
  assert.equal(a.lead, 194); assert.equal(a.parts.review, 60); assert.equal(b.lead, 179);
  assert.equal(L.daysBetween(a.applyDate, a.feedbackStart), 60);
});
test('대장에 리드타임(일)이 있으면 단계 비율은 두고 전체 길이를 그 값에 맞춤', () => {
  const p = L.plan({ kind: 'TA', expires: '2028-06-30', leadDays: 240 }, S);
  assert.equal(p.lead, 240); assert.equal(p.custom, true);
  assert.equal(L.daysBetween(p.prepStart, p.expires), 240);
  assert.ok(p.parts.review > 45 && p.parts.feedback > 30, '각 단계가 함께 늘어남');
});

console.log('상태 신호');
const R = (o) => Object.assign({ body: 'DNV', kind: 'TA', expires: '2027-06-30', stage: 'none', history: [] }, o);
test('정상 → 준비 예정 → 준비 시작 → 지연 → 임박 → 만료 (날짜만 바꿔 같은 인증)', () => {
  const r = R({});   // 준비 예정 안내 2026-12-03, 준비 시작 2027-01-02, 신청 기한 2027-03-03, 만료 2027-06-30
  assert.equal(L.status(r, S, '2026-11-01').code, 'ok');
  assert.equal(L.status(r, S, '2026-12-10').code, 'soon');
  assert.equal(L.status(r, S, '2027-01-05').code, 'active');
  assert.equal(L.status(r, S, '2027-01-09').code, 'active', '유예 7일 안');
  assert.equal(L.status(r, S, '2027-01-10').code, 'late', '준비 시작 기한 + 8일');
  assert.equal(L.status(r, S, '2027-07-01').code, 'expired');
});
test('일정대로 단계를 밟으면 지연이 아니고, 만료 60일 안이면 임박', () => {
  assert.equal(L.status(R({ stage: 'prep' }), S, '2027-02-01').code, 'active');
  assert.equal(L.status(R({ stage: 'prep' }), S, '2027-02-01').label, '진행 중');
  assert.equal(L.status(R({ stage: 'prep' }), S, '2027-03-20').code, 'late', '신청 기한 2027-03-03 + 17일');
  assert.equal(L.status(R({ stage: 'review' }), S, '2027-05-10').code, 'urgent');
  assert.match(L.status(R({ stage: 'prep' }), S, '2027-03-20').msg, /인증기관 신청 기한\(2027-03-03\)이 17일/);
});
test('발급 완료: 배포일이 없으면 「배포 필요」, 있으면 「완료」 — 만료가 지나도 완료로 봄', () => {
  assert.equal(L.status(R({ stage: 'done' }), S, '2027-05-01').code, 'distribute');
  assert.equal(L.status(R({ stage: 'done', distributed: '2027-05-02' }), S, '2027-07-05').code, 'done');
  assert.equal(L.status(R({ expires: '' }), S, T).code, 'nodate');
});
test('유예 일수 설정을 바꾸면 지연 판정이 바뀜', () => {
  const S0 = L.cleanSettings({ graceDays: 0 });
  assert.equal(L.status(R({}), S0, '2027-01-03').code, 'late');
  assert.equal(L.status(R({}), S, '2027-01-03').code, 'active');
});

console.log('알림 · 메일 초안');
test('인증마다 끝나지 않은 일 가운데 미리 보기 안의 가장 최근 일 하나만', () => {
  const r = R({});
  let a = L.alerts([r], S, '2027-03-10');     // 준비 예정·준비 시작·신청 기한이 모두 지남 → 신청 기한 하나
  assert.equal(a.length, 1); assert.equal(a[0].key, 'apply'); assert.equal(a[0].days, -7);
  a = L.alerts([R({ stage: 'apply' })], S, '2027-03-10');   // 신청을 마쳤으면 신청 알림 없음, 다음 일은 아직 멀어 알림 없음
  assert.equal(a.length, 0);
  a = L.alerts([r], S, '2026-11-28');                      // 안내일 12-03 이 미리 보기 7일 안
  assert.equal(a[0].key, 'notice'); assert.equal(a[0].days, 5);
  assert.equal(L.alerts([r], S, '2026-11-20').length, 0);
});
test('알림 받는 부서 = 규칙의 부서 + 주관 부서, 배포 알림은 영업·품질·개발', () => {
  const a = L.alerts([R({ stage: 'done' }), R({ owner: '영업팀', certNo: 'X' })], S, '2027-03-10');
  const dist = a.find(x => x.key === 'distribute'), app = a.find(x => x.key === 'apply');
  assert.deepEqual(dist.depts.slice().sort(), ['dev', 'quality', 'sales']);
  assert.deepEqual(app.depts.slice().sort(), ['quality', 'sales'], '신청 알림은 품질만이지만 주관 부서(영업팀)가 더해짐');
});
test('부서별 메일 초안 — 받는 사람·제목·본문·mailto 인코딩, 알림 없는 부서는 초안 없음', () => {
  const S2 = L.cleanSettings({ depts: [{ id: 'quality', name: '품질', email: 'qa@example.com; qa2@example.com' }, { id: 'sales', name: '영업', email: '' }, { id: 'dev', name: '개발', email: '' }] });
  const a = L.alerts([R({ certNo: 'TA-1' })], S2, '2027-03-10');
  const m = L.mailDrafts(a, S2, '2027-03-10');
  assert.deepEqual(m.map(x => x.dept.id), ['quality'], '신청 알림은 품질만');
  assert.match(m[0].mailto, /^mailto:qa@example\.com,qa2@example\.com\?subject=/);
  assert.match(decodeURIComponent(m[0].mailto.split('body=')[1]), /인증기관 신청 기한 2027-03-03 \(7일 지남\)/);
  assert.match(m[0].body, /품질 담당자님께/); assert.match(m[0].subject, /1건 \(품질\)/);
});
test('메일 본문이 길면 mailto 는 줄이고 표시', () => {
  const many = Array.from({ length: 40 }, (_, i) => R({ certNo: 'N' + i, model: 'M' + i }));
  const m = L.mailDrafts(L.alerts(many, S, '2027-03-10'), S, '2027-03-10')[0];
  assert.equal(m.cut, true); assert.ok(decodeURIComponent(m.mailto.split('body=')[1]).length < m.body.length);
});

console.log('업무흐름 · R/R');
test('기본 흐름은 RACI 규칙(단계마다 R 하나 이상, A 하나)을 지킴', () => {
  const f = L.cleanFlow(L.defaultFlow());
  assert.deepEqual(L.checkFlow(f), []);
  assert.equal(f.steps.length, 9);
});
test('A 가 둘이거나 R 이 없으면 알림, 잘못 적은 역할은 지움', () => {
  const f = L.cleanFlow({ lanes: ['품질', '개발'], steps: [{ name: '가', days: 1, roles: { '품질': 'A', '개발': 'a' } }, { name: '나', days: 2, roles: { '품질': 'X', '개발': 'R/A' } }] });
  const w = L.checkFlow(f);
  assert.equal(w.length, 2); assert.match(w[0].msg, /R\(실행\)이 없습니다/); assert.match(w[1].msg, /A\(최종 책임\)가 2개/);
  assert.equal(f.steps[1].roles['품질'], undefined);
});
test('흐름도 좌표 — 상자는 R 부서 줄에, 왼쪽에서 오른쪽으로 겹치지 않고, 화살표는 단계 수 - 1, 누적 일수', () => {
  const f = L.cleanFlow(L.defaultFlow()), g = L.flowLayout(f);
  assert.equal(g.boxes.length, 9); assert.equal(g.arrows.length, 8);
  assert.equal(f.lanes[g.boxes[0].lane], '품질'); assert.equal(f.lanes[g.boxes[1].lane], '개발'); assert.equal(f.lanes[g.boxes[4].lane], '인증기관');
  for (let i = 1; i < g.boxes.length; i++) assert.ok(g.boxes[i].x >= g.boxes[i - 1].x + g.boxes[i - 1].w, '겹침 없음');
  g.boxes.forEach(b => { assert.ok(b.x + b.w <= g.width && b.y + b.h <= g.height); assert.ok(b.lines.length <= 2); });
  assert.equal(g.total, 135); assert.equal(g.boxes[8].to, 135);
  assert.match(g.arrows[0].d, /V/, '줄이 바뀌면 꺾인 화살표');
});

console.log('인증서 비교');
const cmp = L.compareCerts(Sample.OLD, Sample.NEW);
test('「항목: 값」을 읽고 같은 항목 이름이 또 나오면 #2', () => {
  const kv = L.parseKV('Product: A\nRated pressure : 350 bar\nNote   free text col\n1. condition: x\n10:30 meeting\nProduct: B');
  assert.deepEqual(kv.map(x => x.key), ['Product', 'Rated pressure', 'Note', 'Product']);
  assert.equal(kv[3].k, 'product#2'); assert.equal(kv[2].value, 'free text col');
});
test('샘플 인증서 — 내용 변경 6건, 번호·날짜 변경 3건(인증서 번호·발급일·유효기간)을 나눠 냄', () => {
  assert.deepEqual(cmp.content.map(x => x.key), ['Bore diameter', 'Rated pressure', 'Test pressure', 'Rules', 'Application', 'Place of manufacture']);
  assert.deepEqual(cmp.routine.map(x => x.key), ['Certificate No.', 'Date of issue', 'Valid until']);
  assert.equal(cmp.count['같음'], 6);
  assert.equal(cmp.content[1].old, '350 bar'); assert.equal(cmp.content[1].new, '420 bar');
});
test('항목이 아닌 조건 문장의 차이 — 3번 바뀜(- / +), 4번 추가', () => {
  assert.equal(cmp.free.length, 3);
  assert.deepEqual(cmp.free.map(o => o.op), ['-', '+', '+']);
  assert.match(cmp.free[2].b, /^4\. Type testing/);
});
test('추가·삭제 항목, 띄어쓰기·대소문자만 다른 값은 같음', () => {
  const c = L.compareCerts('A: 1\nB:  two  words\nC: x', 'a: 1\nB: Two words\nD: y');
  assert.deepEqual(c.items.map(i => i.kind), ['같음', '같음', '삭제', '추가']);
});
test('낱말 단위 차이 — 350 → 420 만 바뀜', () => {
  const w = L.wordDiff('350 bar', '420 bar');
  assert.deepEqual(w.filter(x => x.op !== '=').map(x => x.op + x.t), ['-350', '+420']);
});
test('PDF 글 조각 → 줄 (같은 높이 한 줄, 벌어진 칸은 공백 세 칸)', () => {
  const it = (s, x, y) => ({ str: s, transform: [10, 0, 0, 10, x, y], width: s.length * 5 });
  const t = L.itemsToLines([it('Rated pressure', 50, 700), it('420 bar', 250, 700), it('Product:', 50, 720), it('Cylinder', 95, 720)]);
  assert.equal(t, 'Product: Cylinder\nRated pressure   420 bar');
  assert.equal(L.parseKV(t)[1].value, '420 bar');
});

console.log('이름 가리기 · AI 프롬프트');
const meta = { body: 'DNV', kind: 'Type Approval', product: '유압 실린더' };
test('프롬프트에 가릴 낱말·메일·인증서 번호가 남지 않고, 별칭 대응표로 되돌림', () => {
  const text = 'Maker: Example Hydraulics Ltd. / cert.team@example-hydraulics.test / 031-123-4567 / TA-21-0457 / 2026-10-15';
  const r = L.maskText(text, { words: ['Example Hydraulics Ltd.'], certNos: ['TA-21-0457'] });
  assert.ok(!/Example|@|123-4567|TA-21-0457/.test(r.text), r.text);
  assert.match(r.text, /2026-10-15/, '날짜는 가리지 않음');
  assert.equal(L.unmaskText(r.text, r.map), text);
  assert.deepEqual(L.findLeaks(r.text, r.map), []);
});
test('비교 프롬프트 — 사실(항목 비교·조건 차이)만, 인증서 번호는 별칭, 요청형 문장', () => {
  const ap = L.aiComparePrompt(cmp, meta, { words: ['Example Hydraulics Ltd.'], certNos: ['TA-21-0457', 'TA-26-0981'] });
  assert.ok(!/TA-21-0457|TA-26-0981/.test(ap.prompt));
  assert.match(ap.prompt, /Rated pressure \/ 이전: 350 bar \/ 신규: 420 bar/);
  assert.match(ap.prompt, /\+ 4\. Type testing/);
  assert.match(ap.prompt, /써줘/);
  assert.equal(L.unmaskText('인증번호2 로 바뀜, 인증번호1 은 폐기', ap.map), 'TA-26-0981 로 바뀜, TA-21-0457 은 폐기');
  const plain = L.aiComparePrompt(cmp, meta, { mask: false });
  assert.match(plain.prompt, /TA-21-0457/);
});
test('「인증번호1」 되돌리기가 「인증번호10」을 건드리지 않음', () => {
  const map = {}; for (let i = 1; i <= 10; i++) map['인증번호' + i] = 'N' + i;
  assert.equal(L.unmaskText('인증번호10 · 인증번호1', map), 'N10 · N1');
});

console.log('가상 샘플 · 집계');
const b = Sample.build(T);
const parsed = L.parseSheet(b.aoa);
test('샘플 관리대장 22건을 경고 없이 읽고 값이 같음', () => {
  assert.equal(parsed.records.length, 22); assert.deepEqual(parsed.warnings, []);
  parsed.records.forEach((r, i) => { const e = b.records[i]; ['body', 'kind', 'certNo', 'issued', 'expires', 'stage', 'distributed'].forEach(f => assert.equal(r[f], e[f], i + ' ' + f)); });
  assert.equal(parsed.records[11].leadDays, 240);
});
test('샘플을 엑셀 파일로 썼다 다시 읽어도 같음(날짜 칸 포함)', () => {
  const aoa = b.aoa.map((row, i) => i < 3 ? row : row.map((v, c) => (c === 6 || c === 7) ? new Date(v + 'T00:00:00') : v));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa, { cellDates: true }), '관리대장');
  const back = XLSX.read(XLSX.write(wb, { bookType: 'xlsx', type: 'buffer', cellDates: true }), { type: 'buffer', cellDates: true });
  const p = L.parseSheet(XLSX.utils.sheet_to_json(back.Sheets['관리대장'], { header: 1, raw: true, defval: null }));
  assert.equal(p.records.length, 22);
  p.records.forEach((r, i) => { assert.equal(r.expires, b.records[i].expires); assert.equal(r.issued, b.records[i].issued); });
});
test('샘플 상태 분포 — 만료 2 · 지연 2 · 임박 3 · 배포 필요 1 · 준비 시작/진행 4 · 준비 예정 1 · 정상 8 · 완료 1', () => {
  const sm = L.summary(parsed.records, S, T);
  assert.deepEqual({ expired: sm.count.expired, late: sm.count.late, urgent: sm.count.urgent, distribute: sm.count.distribute, active: sm.count.active, soon: sm.count.soon, ok: sm.count.ok, done: sm.count.done },
    { expired: 2, late: 2, urgent: 3, distribute: 1, active: 4, soon: 1, ok: 8, done: 1 });
  assert.equal(sm.list[0].st.code, 'expired', '위험한 것부터');
  assert.equal(sm.months.length, 12); assert.equal(sm.months[0].key, '2026-10');
  assert.equal(sm.attention.length, 8);
});
test('샘플 알림 11건, 품질 메일에 전부, 영업 메일은 만료·임박·배포만', () => {
  const a = L.alerts(parsed.records, S, T);
  assert.equal(a.length, 11);
  const m = L.mailDrafts(a, S, T), q = m.find(x => x.dept.id === 'quality'), s = m.find(x => x.dept.id === 'sales');
  assert.equal(q.items.length, 11);
  assert.ok(s.items.every(x => ['expire', 'urgent', 'distribute'].includes(x.key)));
});
test('관리대장 내보내기 표 — 머리와 칸 수가 같고 계획 날짜가 들어감', () => {
  const rows = L.ledgerRows(parsed.records, S, T);
  assert.equal(rows.length, 22); rows.forEach(r => assert.equal(r.length, L.LEDGER_HEAD.length));
  assert.equal(rows[0][L.LEDGER_HEAD.indexOf('상태')], '임박');
  assert.equal(rows[0][L.LEDGER_HEAD.indexOf('신청 기한')], L.plan(parsed.records[0], S).applyDate);
});

console.log('저장 · AI 연결');
test('저장 모양을 JSON 으로 왕복해도 같고, 망가진 값은 기본값으로', () => {
  const db = L.emptyDb(); db.records = parsed.records; db.settings.urgentDays = 90;
  const back = L.restoreDb(JSON.parse(JSON.stringify(db)));
  assert.equal(back.records.length, 22); assert.equal(back.settings.urgentDays, 90); assert.equal(back.flow.steps.length, 9);
  const bad = L.restoreDb({ records: [{ body: 'x' }, null], settings: { urgentDays: 'abc', depts: [] }, flow: 'x' });
  assert.equal(bad.records.length, 0); assert.equal(bad.settings.urgentDays, 60); assert.equal(bad.settings.depts.length, 3);
});
test('AI 연결 — 저장 칸 이름이 이 리포 것, 요청 모양', () => {
  assert.equal(E.STORE_KEY, 'data10-12.ai');
  const req = E.buildChatRequest({ baseUrl: 'https://llm.example.com/v1/', model: 'm', apiKey: '' }, E.promptMessages('hi'));
  assert.equal(req.url, 'https://llm.example.com/v1/chat/completions'); assert.equal(req.init.headers.Authorization, undefined);
});

console.log('\n' + passed + '개 통과' + (process.exitCode ? ' — 실패 있음' : ''));
