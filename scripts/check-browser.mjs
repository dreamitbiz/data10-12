// 헤드리스 브라우저로 주요 흐름 점검 (선택 — playwright-core 가 있는 PC 에서만)
//   PLAYWRIGHT_CORE=/경로/node_modules/playwright-core node scripts/check-browser.mjs
// file:// 로 index.html 을 열어 샘플 → 9개 화면 → 관리대장 단계 바꾸기 → 샘플 엑셀 가져오기 → PDF 두 장 비교 → AI 답 되돌리기
// → 보고서 내려받기 순서로 누르고, JS 오류와 폭별 가로 넘침을 잽니다. BREAK=1 이면 일부러 넓은 상자를 넣어 넘침 검사가 잡는지 봅니다.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const url = 'file://' + path.join(root, 'index.html');

const errors = [], problems = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('dialog', d => d.accept());
function ok(cond, msg) { if (!cond) { problems.push(msg); console.log('  FAIL ' + msg); } else console.log('  ok  ' + msg); }
async function go(hash) { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(150); }
async function overflow() {
  return page.evaluate(() => {
    const W = document.documentElement.clientWidth, bad = [];
    document.querySelectorAll('main *').forEach(el => {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
      let p = el.parentElement, inScroll = false;
      while (p) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') { inScroll = true; break; } p = p.parentElement; }
      if (!inScroll && r.right > W + 1) bad.push(el.tagName + '.' + el.className);
    });
    return bad.slice(0, 3);
  });
}

await page.goto(url);
if (process.env.BREAK) await page.addStyleTag({ content: '.page-head { min-width: 900px; }' });
await page.locator('button', { hasText: '샘플로 시작' }).first().click();
await page.waitForTimeout(300);
ok(await page.locator('#sampleBanner').isVisible(), '샘플 띠 보임');
const dash = await page.textContent('main');
ok(/만료\s*2건/.test(dash) && /지연\s*2건/.test(dash) && /임박\s*3건/.test(dash), '대시보드 상태 타일(만료 2 · 지연 2 · 임박 3)');

for (const id of ['import', 'dash', 'gantt', 'ledger', 'alert', 'flow', 'compare', 'report', 'settings']) {
  for (const w of [1280, 390]) {
    await page.setViewportSize({ width: w, height: 900 });
    await go('#/' + id);
    const bad = await overflow();
    ok(!bad.length, id + ' ' + w + 'px 가로 넘침 없음' + (bad.length ? ' — ' + bad.join(', ') : ''));
  }
}
await page.setViewportSize({ width: 1280, height: 900 });

await go('#/gantt');
ok(await page.locator('svg.gantt rect.ph-prep').count() > 5, '간트 막대(준비) 그려짐');
await go('#/flow');
ok(await page.locator('svg.flow rect.box').count() === 9, '흐름도 상자 9개');
ok(!(await page.textContent('main')).includes('A(최종 책임)가'), '기본 흐름 RACI 경고 없음');

// 관리대장: 지연인 ABS DV-20 을 「신청 완료」로 → 지연이 풀림
await go('#/ledger');
const row = page.locator('table.list tbody tr', { hasText: 'DV-20' }).first();
await row.locator('select').selectOption('apply');
await page.waitForTimeout(200);
await go('#/dash');
ok(/지연\s*1건/.test(await page.textContent('main')), '진행 단계를 바꾸면 지연이 1건으로');

// 알림: 메일 초안과 mailto
await go('#/alert');
const hrefs = await page.locator('a.btn', { hasText: '메일 앱으로 열기' }).evaluateAll(a => a.map(x => x.getAttribute('href')));
ok(hrefs.length === 3 && hrefs.every(h => h.startsWith('mailto:?subject=')), '부서별 메일 초안 3개(mailto)');

// 가져오기: 샘플 엑셀 → 샘플이 실제 데이터로 바뀜
await go('#/import');
await page.setInputFiles('input[type=file][accept=".xlsx,.xlsm,.xls,.csv"]', path.join(root, 'samples/인증_관리대장_샘플.xlsx'));
await page.waitForTimeout(400);
await page.locator('button', { hasText: '개 파일 반영' }).click();
await page.waitForTimeout(300);
ok(!(await page.locator('#sampleBanner').isVisible()), '실제 파일 반영 뒤 샘플 띠 사라짐');
ok((await page.textContent('#dataChip')).includes('인증 22건'), '가져온 인증 22건');

// 비교: PDF 두 장
await go('#/compare');
const fileInputs = page.locator('input[type=file][accept=".pdf,.txt,.csv,.md"]');
await fileInputs.nth(0).setInputFiles(path.join(root, 'samples/인증서_이전_샘플.pdf'));
await page.waitForTimeout(1200);
await page.locator('input[type=file][accept=".pdf,.txt,.csv,.md"]').nth(1).setInputFiles(path.join(root, 'samples/인증서_신규_샘플.pdf'));
await page.waitForTimeout(1200);
const cmpText = await page.textContent('main');
ok(/내용 변경 \(6건\)/.test(cmpText), 'PDF 글자층으로 읽어 내용 변경 6건');
ok(cmpText.includes('420 bar'), '정격압력 변경이 보임');
// 가리기: 가릴 낱말을 넣고 프롬프트에 안 남는지
await page.locator('textarea[aria-label="가릴 낱말"]').fill('Example Hydraulics Ltd.');
await page.locator('textarea[aria-label="가릴 낱말"]').dispatchEvent('change');
await page.waitForTimeout(200);
const prompt = await page.locator('textarea[aria-label="AI 프롬프트"]').inputValue();
ok(!/TA-21-0457|TA-26-0981/.test(prompt) && /인증번호1/.test(prompt), '프롬프트에 인증서 번호 대신 별칭');
await page.locator('textarea[aria-label="AI 답"]').fill('인증번호2 로 바뀌었습니다.');
await page.locator('textarea[aria-label="AI 답"]').dispatchEvent('change');
await page.waitForTimeout(200);
ok((await page.locator('textarea[aria-label="AI 답"]').inputValue()).includes('TA-26-0981'), 'AI 답의 별칭을 원래 번호로 되돌림');

// 보고서: 두 종류, 엑셀·Word 내려받기
await go('#/report');
ok((await page.textContent('main')).includes('인증 갱신 현황 보고'), '현황 보고');
let dl = page.waitForEvent('download'); await page.locator('button', { hasText: '엑셀로' }).click(); ok((await dl).suggestedFilename().endsWith('.xlsx'), '보고서 엑셀 내려받기');
await page.locator('button', { hasText: '변경 내용 보고' }).click(); await page.waitForTimeout(150);
const rp = await page.textContent('main');
ok(rp.includes('인증서 변경 내용 보고') && rp.includes('TA-26-0981'), '변경 내용 보고(AI 요약 포함)');
dl = page.waitForEvent('download'); await page.locator('button', { hasText: 'Word 로' }).click(); ok((await dl).suggestedFilename().endsWith('.doc'), 'Word 내려받기');

await browser.close();
if (errors.length) { console.log('JS 오류:\n' + errors.join('\n')); }
console.log(errors.length || problems.length ? '\n문제 ' + (errors.length + problems.length) + '건' : '\n모두 통과');
process.exitCode = errors.length || problems.length ? 1 : 0;
