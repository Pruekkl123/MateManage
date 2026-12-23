// ใช้หน้าเว็บจริงกับตัวจำลอง Firebase: สมัคร เข้าระบบ ย้ายข้อมูลเดิม สิทธิ์ และเปลี่ยนรหัส
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, collection } from 'firebase/firestore';

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2' };
let env, srv, browser;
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

test('ยังไม่ติดตั้ง Rules: เว็บต้องไม่ยอมให้ใช้งาน', async () => {
  const put = r => fetch('http://127.0.0.1:8080/emulator/v1/projects/matemanage:securityRules', { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'r', content: r }] } }) });
  assert.ok((await put("rules_version='2'; service cloud.firestore { match /databases/{d}/documents { match /{x=**} { allow read, write: if true; } } }")).ok);
  const p = await open(); await login(p, 'บ้านเดิม', 'อะไรก็ได้'); await p.getByText('ระบบยังตั้งค่าความปลอดภัยไม่ครบ').waitFor();
  await put(await readFile('../firestore.rules', 'utf8'));
});
