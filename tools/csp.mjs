// คำนวณลายนิ้วมือ (hash) ของ <style> และ <script> ใน index.html แล้วใส่ใน Content-Security-Policy
// เบราว์เซอร์จะรันเฉพาะโค้ดที่ลายนิ้วมือตรงเท่านั้น โค้ดแปลกปลอมจึงรันไม่ได้
// ใช้: node tools/csp.mjs          แก้ให้ถูก
//      node tools/csp.mjs --check  ตรวจอย่างเดียว
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const file = new URL('../index.html', import.meta.url), html = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const code = html.replace(/<!--[\s\S]*?-->/g, ''); // ไม่นับข้อความในคอมเมนต์
const hashes = tag => [...code.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))]
  .map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`).join(' ');
const out = html.replace(/script-src [^;]*;/, () => `script-src ${hashes('script')};`).replace(/style-src [^;]*;/, () => `style-src ${hashes('style')};`);
if (process.argv.includes('--check')) {
  if (out !== html) { console.error('index.html ถูกแก้แต่ยังไม่ได้รัน: node tools/csp.mjs'); process.exit(1); }
  console.log('CSP ตรงกับโค้ดแล้ว');
} else { writeFileSync(file, out); console.log(out === html ? 'ตรงอยู่แล้ว' : 'อัปเดต CSP แล้ว'); }
