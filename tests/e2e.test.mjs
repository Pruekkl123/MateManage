// ใช้หน้าเว็บจริงกับตัวจำลอง Firebase: สมัคร เข้าระบบ ย้ายข้อมูลเดิม สิทธิ์ และเปลี่ยนรหัส
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, collection } from 'firebase/firestore';

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2' };
let env, srv, browser, sdkHits = 0, sdkDelay = 0;
const root = f => env.withSecurityRulesDisabled(c => f(c.firestore()));
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const OLD = { code: '1234', members: 'หนึ่ง, สอง', tasks: [
  { id: 1766000000000, text: 'งานเดิม <b>1</b>', location: 'ไม่ระบุสถานที่', dueDate: '2026-12-30', assigner: 'หนึ่ง', assignees: ['หนึ่ง', 'สอง'], priority: 'ด่วน!' },
  { id: 1766000000001, text: 'งานของคนที่ออกไปแล้ว', location: 'ตลาด', dueDate: '📅 30 ธ.ค.', assigner: 'คนนอก', assignees: ['สาม'], priority: 'ปกติ' }],
  contracts: [{ id: 1766000000002, title: 'กฎบ้าน', desc: 'ข้อ 1\nข้อ 2', fileData: PIC, fileType: 'image' }, { id: 1766000000003, title: 'ใหญ่', desc: 'x', fileData: 'data:image/png;base64,' + 'A'.repeat(700000), fileType: 'image' }] };

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'matemanage', firestore: { rules: await readFile('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
  await env.clearFirestore();
  await root(d => setDoc(doc(d, 'organizations', 'บ้านเดิม'), OLD));
  srv = http.createServer(async (q, r) => {
    const f = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/$/, '/index.html');
    if (f.endsWith('/firebase.js')) { sdkHits++; await new Promise(k => setTimeout(k, sdkDelay)); }
    try { const b = await readFile('..' + f); r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'text/plain' }); r.end(b); } catch { r.writeHead(404); r.end(); }
  }).listen(8123, '127.0.0.1');
  browser = await chromium.launch();
});
after(async () => { await browser.close(); srv.close(); await env.cleanup(); });

async function open() {
  const c = await browser.newContext({ bypassCSP: true, locale: 'th-TH', timezoneId: 'Asia/Bangkok', viewport: { width: 1280, height: 900 } });
  await c.addInitScript(() => { window.__MM_EMULATOR = true; });
  const p = await c.newPage(); p.setDefaultTimeout(20000);
  p.on('pageerror', e => { throw e; });
  await p.goto('http://127.0.0.1:8123/'); await p.waitForSelector('#house');
  return p;
}
const login = async (p, name, code) => { await p.fill('#house', name); await p.fill('#code', code); await p.click('.primary'); };
const sheet = (p, s) => p.locator('dialog ' + s);
const h1 = (p, t) => p.locator('h1', { hasText: t }).waitFor();
const who = (p, n) => p.locator('.who button', { hasText: n }).click();

test('สมัคร เข้าระบบ มอบหมายงาน สิทธิ์ และเปลี่ยนรหัส', async () => {
  const a = await open();
  await login(a, 'บ้านใหม่', 'mate-code-1');
  await h1(a, 'สร้างบ้านใหม่');                       // ไม่มีชื่อนี้ → ไปหน้าสมัครเอง
  assert.equal(await a.inputValue('#house'), 'บ้านใหม่');
  await a.fill('#head', 'mate-code-1'); await a.click('.primary');
  await a.getByText('Mate Code กับรหัสหัวหน้าต้องไม่เหมือนกัน').waitFor();
  await a.fill('#head', 'head-code-1');
  await a.getByPlaceholder('พิมพ์ชื่อแล้วกด Enter').fill('แม่,พ่อ,พรีม'); await a.click('.primary');
  await h1(a, 'คุณคือใคร'); await who(a, 'แม่'); await h1(a, 'เคลียร์หมดแล้ว');

  await a.click('.fab'); await sheet(a, 'input[type=text] >> nth=0').fill('ล้างรถ');
  await sheet(a, '.picks label').filter({ hasText: 'พ่อ' }).click(); await sheet(a, '.primary').click();
  await a.getByText('เพิ่มงานแล้ว').waitFor();

  // ข้อตกลง: เปิดกล่อง กรอก แนบรูป บันทึก
  await a.click('.nav button:nth-child(3)'); await a.click('.title .primary');
  await sheet(a, 'input[type=text]').fill('กติกาห้องครัว'); await sheet(a, 'textarea').fill('ล้างจานหลังใช้');
  await sheet(a, 'input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PIC.split(',')[1], 'base64') });
  await sheet(a, '.primary').click(); await a.locator('.deal', { hasText: 'กติกาห้องครัว' }).locator('img').waitFor(); await a.locator('dialog').waitFor({ state: 'detached' });
  // ทุกเมนูต้องเปลี่ยนหน้าจริง และข้อความบนปุ่มเลือกไม่ได้
  for (const [n, t] of [[4, 'บ้านใหม่'], [2, 'งานทั้งหมด'], [3, 'ข้อตกลง'], [1, '']]) { await a.dblclick(`.nav button:nth-child(${n})`); await a.locator('.main h1', { hasText: t }).waitFor(); assert.equal(await a.evaluate(() => String(getSelection())), ''); }
  // แก้ไขงานจากปุ่มดินสอ
  await a.locator('.nav button:nth-child(2)').click(); await a.click('.task .pen');
  assert.equal(await sheet(a, '.primary').isVisible(), false);
  await sheet(a, 'input[type=text] >> nth=0').fill('ล้างรถและดูดฝุ่น'); await sheet(a, '.primary').waitFor();
  await sheet(a, 'input[type=text] >> nth=0').fill('ล้างรถ'); await sheet(a, '.primary').waitFor({ state: 'hidden' });
  await sheet(a, 'input[type=date]').fill('2030-01-05'); await sheet(a, '.primary').click(); await a.locator('dialog').waitFor({ state: 'detached' });
  await a.locator('.task', { hasText: '5 ม.ค.' }).waitFor();
  // กดปุ่มขณะข้อมูลอัปเดตเข้ามาถี่ ๆ ต้องติดทุกครั้ง
  let storm = true;
  const rain = (async () => { while (storm) await root(async d => { for (const x of (await getDocs(collection(d, 'houses', 'บ้านใหม่', 'tasks'))).docs) await setDoc(x.ref, { updatedAt: new Date() }, { merge: true }); }); })();
  for (let i = 0; i < 12; i++) {
    const r = await a.evaluate(() => { const b = document.querySelector('.task .body').getBoundingClientRect(); return { x: b.x, y: b.y }; });
    await a.mouse.move(r.x + 30, r.y + 12); await a.mouse.down(); await a.waitForTimeout(110); await a.mouse.up();
    await a.waitForTimeout(80); assert.equal(await a.locator('dialog[open]').count(), 1, 'กดครั้งที่ ' + (i + 1)); await a.keyboard.press('Escape'); await a.locator('dialog').waitFor({ state: 'detached' });
  }
  storm = false; await rain; await a.click('.nav button:nth-child(1)');
  // แนบรูปกับงาน
  const png = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PIC.split(',')[1], 'base64') };
  await a.click('.fab'); await sheet(a, 'input[type=text] >> nth=0').fill('ซ่อมประตู');
  await sheet(a, '.picks label').filter({ hasText: 'พ่อ' }).click(); await sheet(a, 'input[type=file]').setInputFiles([png, png]);
  await a.waitForFunction(() => document.querySelectorAll('dialog .thumb img').length === 2);
  await sheet(a, '.primary').click(); await a.locator('dialog').waitFor({ state: 'detached' });
  await a.click('.nav button:nth-child(2)'); await a.locator('.task', { hasText: 'ซ่อมประตู' }).locator('.body').click();
  await a.waitForFunction(() => document.querySelectorAll('dialog .thumb img').length === 2);
  await sheet(a, 'button').filter({ hasText: 'แก้ไข' }).click(); await sheet(a, '.thumb button').first().click(); await sheet(a, '.primary').click(); await a.getByText('บันทึกแล้ว').waitFor();
  await a.locator('.task', { hasText: 'ซ่อมประตู' }).locator('.body').click(); await a.waitForFunction(() => document.querySelectorAll('dialog .thumb img').length === 1);
  await sheet(a, '.ghost.red').click(); await a.locator('dialog').waitFor({ state: 'detached' });

  const b = await open();
  await login(b, 'บ้านใหม่', 'wrong-code-x'); await b.getByText('Mate Code ไม่ถูกต้อง').waitFor();
  await login(b, 'บ้านใหม่', 'mate-code-1'); await h1(b, 'คุณคือใคร'); await who(b, 'พ่อ');
  await b.locator('.task', { hasText: 'ล้างรถ' }).waitFor();
  await b.reload(); await b.locator('.task', { hasText: 'ล้างรถ' }).waitFor();   // จำการเข้าระบบ
  await b.locator('.task .body').click(); assert.equal(await sheet(b, 'button', ).filter({ hasText: 'แก้ไข' }).count(), 0);
  await sheet(b, '.round').click();
  await b.click('.tick'); await b.getByText('เสร็จไปอีกหนึ่งงาน').waitFor();

  await a.click('.nav button:nth-child(2)'); await a.locator('.c-done .task', { hasText: 'ล้างรถ' }).waitFor();  // อีกเครื่องเห็นทันที
  await a.locator('.c-done .body').click(); await a.getByText('พ่อ ทำเสร็จ').waitFor(); await a.getByText('แม่ สร้างงาน').waitFor(); await sheet(a, '.round').click();

  await b.click('.nav button:nth-child(4)'); assert.equal(await b.getByText('เปลี่ยนรหัส').count(), 0);
  await a.click('.nav button:nth-child(4)'); await a.locator('button', { hasText: 'เปลี่ยนรหัส' }).click();
  await sheet(a, 'input >> nth=0').fill('mate-code-2'); await sheet(a, '.primary').click(); await a.getByText('เปลี่ยนรหัสแล้ว').waitFor();
  await b.reload(); await b.waitForSelector('#house');                          // เครื่องอื่นหลุด
  await login(b, 'บ้านใหม่', 'mate-code-1'); await b.getByText('Mate Code ไม่ถูกต้อง').waitFor();
  await login(b, 'บ้านใหม่', 'mate-code-2'); await h1(b, 'คุณคือใคร');
  await a.locator('.fab').waitFor({ state: 'hidden' });
  await root(async d => { const k = (await getDoc(doc(d, 'houses', 'บ้านใหม่', 'private/keys'))).data(); assert.match(k.mate, /^[0-9a-f]{64}$/); });
  const g = await root2(d => getDocs(collection(d, 'guesses')));
  for (const x of g) assert.equal(x.legacy, '');
});
async function root2(f) { let out; await root(async d => { out = (await f(d)).docs.map(x => x.data()); }); return out; }

test('ข้อมูลเดิมย้ายครบ และต้นฉบับไม่เปลี่ยนแม้แต่ตัวเดียว', async () => {
  const p = await open();
  await login(p, 'บ้านเดิม', '9999'); await p.getByText('Mate Code ไม่ถูกต้อง').waitFor();
  await login(p, 'บ้านเดิม', '1234'); await p.getByText('มีงาน 2 รายการ และข้อตกลง 2 รายการ').waitFor();
  await p.locator('input >> nth=0').fill('new-mate-1'); await p.locator('input >> nth=1').fill('new-head-1'); await p.click('.primary');
  await h1(p, 'คุณคือใคร');
  assert.equal(await p.locator('.who button', { hasText: 'สาม' }).count(), 0);
  await who(p, 'หนึ่ง'); await p.locator('.task', { hasText: 'งานเดิม <b>1</b>' }).waitFor();
  await p.click('.nav button:nth-child(2)'); await p.locator('.task', { hasText: 'งานของคนที่ออกไปแล้ว' }).waitFor();
  await p.click('.nav button:nth-child(3)'); await p.locator('.deal', { hasText: 'กฎบ้าน' }).locator('img').waitFor(); await p.locator('.deal', { hasText: 'ใหญ่' }).waitFor();
  await root(async d => assert.deepEqual((await getDoc(doc(d, 'organizations', 'บ้านเดิม'))).data(), OLD));
  const c = await root2(d => getDocs(collection(d, 'houses', 'บ้านเดิม', 'contracts')));
  assert.deepEqual(c.map(x => x.fileData).sort(), OLD.contracts.map(x => x.fileData).sort());
  const q = await open(); await login(q, 'บ้านเดิม', '1234'); await q.getByText('Mate Code ไม่ถูกต้อง').waitFor();
});

test('ความเร็ว: หน้าแรกไม่รอ Firebase และครั้งต่อไปใช้ไฟล์ในเครื่อง', async () => {
  const c = await browser.newContext({ bypassCSP: true, viewport: { width: 375, height: 812 } });
  await c.addInitScript(() => { window.__MM_EMULATOR = true; });
  const p = await c.newPage(); sdkDelay = 5000;
  await p.goto('http://127.0.0.1:8123/'); await p.waitForSelector('#house', { timeout: 2500 });
  const cached = () => p.evaluate(async () => (await (await caches.open('mm-static-1')).keys()).some(k => k.url.includes('firebase.js')));
  for (let i = 0; !(await cached()); i++) { assert.ok(i < 100, 'SDK ไม่ถูกเก็บลงเครื่อง'); await p.waitForTimeout(200); }
  sdkDelay = 0; const n = sdkHits; assert.ok(n > 0);
  await p.reload(); await p.click('#house'); await p.waitForFunction(() => window.FB);
  assert.equal(sdkHits, n);
  await c.close();
});
test('บ้านที่มีงานเก่าเยอะ: งานค้างมาครบ งานเสร็จดึงเฉพาะล่าสุด', async () => {
  const p = await open(); await login(p, 'บ้านใหญ่', 'mate-code-9'); await h1(p, 'สร้างบ้านใหม่');
  await p.fill('#head', 'head-code-9'); await p.getByPlaceholder('พิมพ์ชื่อแล้วกด Enter').fill('เอ'); await p.click('.primary'); await who(p, 'เอ'); await h1(p, 'เคลียร์หมดแล้ว');
  const t = new Date();
  await root(async d => { const a = Object.keys((await getDoc(doc(d, 'houses', 'บ้านใหญ่', 'meta/people'))).data().people)[0];
    for (let i = 0; i < 260; i++) await setDoc(doc(d, 'houses', 'บ้านใหญ่', 'tasks', 'x' + i), { text: 'งาน ' + i, place: '', note: '', due: '', time: '', assignees: [a], priority: 'normal', status: i < 130 ? 'todo' : 'done', by: 'เอ', byId: a, createdBy: '', createdAt: t, updatedAt: t, doneAt: i < 130 ? null : new Date(t - i * 1000), doneBy: '', lastLog: '' }); });
  await p.reload(); await p.locator('h2', { hasText: 'ไม่มีกำหนด' }).locator('small', { hasText: '130' }).waitFor();
  await p.locator('summary', { hasText: 'เสร็จแล้ว 100' }).click(); await p.locator('details .task', { hasText: 'งาน 130' }).waitFor();
  assert.equal(await p.locator('details .task').count(), 30);
  await p.locator('details .tick').first().click(); await p.locator('h2 small', { hasText: '131' }).waitFor();
  assert.equal(await p.locator('details').getAttribute('open'), '');
});

test('ยังไม่ติดตั้ง Rules: เว็บต้องไม่ยอมให้ใช้งาน', async () => {
  const put = r => fetch('http://127.0.0.1:8080/emulator/v1/projects/matemanage:securityRules', { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'r', content: r }] } }) });
  assert.ok((await put("rules_version='2'; service cloud.firestore { match /databases/{d}/documents { match /{x=**} { allow read, write: if true; } } }")).ok);
  const p = await open(); await login(p, 'บ้านเดิม', 'อะไรก็ได้'); await p.getByText('ระบบยังตั้งค่าความปลอดภัยไม่ครบ').waitFor();
  await put(await readFile('../firestore.rules', 'utf8'));
});
