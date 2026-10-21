// 가상 샘플 파일 만들기: node scripts/make-samples.js [기준일 YYYY-MM-DD]
// js/sample-data.js 의 관리대장 22건을 .xlsx 로, 이전/신규 인증서 글을 .txt 와 글자층 있는 .pdf 로 씁니다(전부 지어낸 값).
// 방금 쓴 엑셀을 앱과 같은 방식으로 다시 읽어 행 수·날짜가 맞는지 확인합니다. 기준일 기본값은 2026-10-21.
const fs = require('fs');
const path = require('path');
const XLSX = require('../vendor/xlsx.full.min.js');
const L = require('../js/logic.js');
const Sample = require('../js/sample-data.js');

const base = process.argv[2] || '2026-10-21';
const out = path.join(__dirname, '..', 'samples');
fs.mkdirSync(out, { recursive: true });
const b = Sample.build(base);

// 1) 관리대장 엑셀 — 날짜 칸은 엑셀 날짜로
const aoa = b.aoa.map((row, i) => i < 3 ? row : row.map((v, c) => ([6, 7, 13].includes(c) && typeof v === 'string' && v) ? new Date(v + 'T00:00:00') : v));
const wb = XLSX.utils.book_new();
const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true, dateNF: 'yyyy-mm-dd' });
ws['!cols'] = [{ wch: 4 }, { wch: 8 }, { wch: 15 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 11 }, { wch: 11 }, { wch: 10 }, { wch: 9 }, { wch: 8 }, { wch: 26 }, { wch: 10 }, { wch: 11 }];
XLSX.utils.book_append_sheet(wb, ws, '관리대장');
const file = path.join(out, '인증_관리대장_샘플.xlsx');
fs.writeFileSync(file, XLSX.write(wb, { bookType: 'xlsx', type: 'buffer', cellDates: true }));
const back = XLSX.read(fs.readFileSync(file), { type: 'buffer', cellDates: true });
const p = L.parseSheet(XLSX.utils.sheet_to_json(back.Sheets['관리대장'], { header: 1, raw: true, defval: null }));
if (p.det.missing.length || p.warnings.length || p.records.length !== b.records.length) throw new Error('다시 읽기 실패: ' + JSON.stringify(p.det.warnings.concat(p.warnings).slice(0, 3)));
p.records.forEach((r, i) => { if (r.expires !== b.records[i].expires || r.issued !== b.records[i].issued || r.distributed !== b.records[i].distributed) throw new Error((i + 1) + '행 날짜가 다름'); });
console.log('인증_관리대장_샘플.xlsx · 인증', p.records.length, '건 · 기준일', base);

// 2) 인증서 글 — .txt
fs.writeFileSync(path.join(out, '인증서_이전_샘플.txt'), Sample.OLD + '\n');
fs.writeFileSync(path.join(out, '인증서_신규_샘플.txt'), Sample.NEW + '\n');

// 3) 같은 글을 글자층 있는 PDF 로(Helvetica, 영문만) — ⑥ 화면의 「PDF 고르기」 시험용
function pdf(text) {
  const esc = s => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const lines = text.split('\n');
  let content = 'BT /F1 11 Tf 56 790 Td 15 TL\n';
  lines.forEach((l, i) => {
    const m = /^([^:]+):\s*(.*)$/.exec(l);
    if (i === 0) content += '/F1 15 Tf (' + esc(l) + ') Tj /F1 11 Tf T* T*\n';
    else if (m && !/^\d+\./.test(l)) content += '(' + esc(m[1] + ':') + ') Tj 170 0 Td (' + esc(m[2]) + ') Tj -170 0 Td T*\n';   // 칸이 벌어진 표 모양
    else content += '(' + esc(l) + ') Tj T*\n';
  });
  content += 'ET';
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length ' + Buffer.byteLength(content) + ' >>\nstream\n' + content + '\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  ];
  let body = '%PDF-1.4\n', offs = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(body)); body += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const xref = Buffer.byteLength(body);
  body += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  body += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return body;
}
fs.writeFileSync(path.join(out, '인증서_이전_샘플.pdf'), pdf(Sample.OLD));
fs.writeFileSync(path.join(out, '인증서_신규_샘플.pdf'), pdf(Sample.NEW));
console.log('인증서_이전/신규_샘플 .txt · .pdf');
