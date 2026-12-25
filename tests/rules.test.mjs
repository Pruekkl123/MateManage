import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails as no, assertSucceeds as yes } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, writeBatch, serverTimestamp as now, Timestamp } from 'firebase/firestore';

let env;
const A = 'a'.repeat(64), B = 'b'.repeat(64), X = 'c'.repeat(64), H = 'บ้านตัวอย่าง', OLD = 'บ้านเดิม';
const as = u => env.authenticatedContext(u).firestore();
const root = f => env.withSecurityRulesDisabled(c => f(c.firestore()));
const sess = (role, person = '', v = 1) => ({ role, v, person, device: 'test', at: now() });
const guess = (house, mate, legacy = '') => ({ house, mate, legacy, at: now(), w: now(), n: 1 });
const task = (o = {}) => ({ text: 'ซื้อของ', place: '', note: '', due: '2026-12-30', time: '', assignees: ['p2'], priority: 'normal', status: 'todo',
  by: 'หนึ่ง', byId: 'p1', createdBy: 'head', createdAt: now(), updatedAt: now(), doneAt: null, doneBy: '', lastLog: 'l1', ...o });

before(async () => { env = await initializeTestEnvironment({ projectId: 'matemanage', firestore: { rules: readFileSync('../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } }); });
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await root(async d => {
    await setDoc(doc(d, 'organizations', OLD), { code: ' 1234 ', members: 'หนึ่ง,สอง', tasks: [{ id: 1, text: 'x' }], contracts: [] });
    await setDoc(doc(d, 'houses', H), { salt: '0'.repeat(32), iter: 600000, v: 1, importing: false, createdAt: now() });
    await setDoc(doc(d, 'houses', H, 'private/keys'), { mate: A, head: B });
    await setDoc(doc(d, 'houses', H, 'meta/people'), { people: { p1: { n: 'หนึ่ง', off: false }, p2: { n: 'สอง', off: false }, p3: { n: 'สาม', off: false } } });
    await setDoc(doc(d, 'houses', H, 'sessions/head'), sess('head', 'p1'));
    await setDoc(doc(d, 'houses', H, 'sessions/two'), sess('member', 'p2'));
    await setDoc(doc(d, 'houses', H, 'sessions/three'), sess('member', 'p3'));
    await setDoc(doc(d, 'houses', H, 'sessions/oldv'), sess('head', 'p1', 0));
    await setDoc(doc(d, 'houses', H, 'tasks/t1'), task({ lastLog: 'l0' }));
    await setDoc(doc(d, 'houses', H, 'contracts/c1'), { title: 't', desc: 'd', fileData: null, fileType: null, by: 'หนึ่ง', byId: 'p1', createdAt: now(), hidden: false });
  });
});
const put = (u, who, id, data, what, { isNew, logData } = {}) => {
  const d = as(u), b = writeBatch(d);
  if (isNew) b.set(doc(d, 'houses', H, 'tasks', id), data); else b.update(doc(d, 'houses', H, 'tasks', id), { updatedAt: now(), lastLog: 'l1', ...data });
  b.set(doc(d, 'houses', H, 'log/l1'), { task: id, what, who, uid: u, at: now(), ...logData });
  return b.commit();
};

test('คนนอกอ่านอะไรของบ้านไม่ได้ ไม่ว่าจะเข้าทางไหน', async () => {
  for (const d of [as('stranger'), as('oldv')]) {
    await no(getDoc(doc(d, 'houses', H, 'tasks/t1')));
    await no(getDocs(collection(d, 'houses', H, 'tasks')));
    await no(getDocs(collection(d, 'houses', H, 'contracts')));
    await no(getDoc(doc(d, 'houses', H, 'meta/people')));
    await no(getDocs(collection(d, 'houses', H, 'sessions')));
    await no(getDocs(collection(d, 'houses')));
    await no(getDocs(collection(d, 'organizations')));
  }
  await no(getDoc(doc(env.unauthenticatedContext().firestore(), 'houses', H)));
});
test('ไม่มีใครอ่านรหัสได้ แม้แต่หัวหน้า', async () => {
  for (const u of ['stranger', 'two', 'head']) await no(getDoc(doc(as(u), 'houses', H, 'private/keys')));
});
test('เข้าได้เฉพาะรหัสถูก และได้สิทธิ์ตามรหัส', async () => {
  const d = as('new'), s = doc(d, 'houses', H, 'sessions/new');
  await no(setDoc(s, sess('member')));
  await yes(setDoc(doc(d, 'guesses/new'), guess(H, X)));
  await no(setDoc(s, sess('member'))); await no(setDoc(s, sess('head')));
  await root(r => setDoc(doc(r, 'guesses/new'), guess(H, A)));
  await no(setDoc(s, sess('head')));
  await no(setDoc(s, sess('member', 'p1')));
  await yes(setDoc(s, sess('member')));
  await yes(getDocs(collection(d, 'houses', H, 'tasks')));
  await no(updateDoc(s, { role: 'head' }));
  await no(updateDoc(s, { person: 'nobody' }));
  await yes(updateDoc(s, { person: 'p3' }));
  await no(updateDoc(s, { person: 'p1' }));
  await root(r => setDoc(doc(r, 'guesses/new'), guess(H, B)));
  await yes(setDoc(s, sess('head')));
  await no(setDoc(doc(d, 'houses', H, 'sessions/other'), sess('member')));
});
test('เดารหัสถี่หรือเกิน 8 ครั้งไม่ได้', async () => {
  const g = doc(as('bot'), 'guesses/bot');
  await no(setDoc(g, { ...guess(H, X), n: 0 }));
  await yes(setDoc(g, guess(H, X)));
  await no(setDoc(g, guess(H, A)));
  await no(deleteDoc(g));
  const ago = s => Timestamp.fromMillis(Date.now() - s * 1000), w = ago(60);
  await root(r => setDoc(doc(r, 'guesses/bot'), { ...guess(H, X), at: ago(10), w, n: 7 }));
  await no(setDoc(g, { ...guess(H, A), w, n: 7 }));
  await yes(setDoc(g, { ...guess(H, A), w, n: 8 }));
  await root(r => updateDoc(doc(r, 'guesses/bot'), { at: ago(10) }));
  await no(setDoc(g, { ...guess(H, A), w, n: 9 }));
  await no(setDoc(g, guess(H, A)));
  await yes(updateDoc(g, { mate: '', legacy: '' }));
  await root(r => updateDoc(doc(r, 'guesses/bot'), { w: ago(1000) }));
  await yes(setDoc(g, guess(H, A)));
  await no(getDoc(doc(as('two'), 'guesses/bot')));
});
test('ข้อมูลเดิม: รู้รหัสจึงอ่านได้ และไม่มีใครเขียนหรือลบได้', async () => {
  const d = as('n'), o = doc(d, 'organizations', OLD);
  await yes(getDoc(doc(d, 'organizations', 'ไม่มีบ้านนี้')));
  await no(getDoc(o));
  await yes(setDoc(doc(d, 'guesses/n'), guess(OLD, '', '9999'))); await no(getDoc(o));
  await root(r => setDoc(doc(r, 'guesses/n'), guess(OLD, '', '1234')));
  await yes(getDoc(o));
  await no(setDoc(o, { code: 'x' })); await no(updateDoc(o, { tasks: [] })); await no(deleteDoc(o));
  await no(setDoc(doc(d, 'organizations', 'ใหม่'), { code: 'x' }));
});
const found = (u, name, importing) => {
  const d = as(u), b = writeBatch(d);
  b.set(doc(d, 'houses', name), { salt: '1'.repeat(32), iter: 600000, v: 1, importing, createdAt: now() });
  b.set(doc(d, 'houses', name, 'private/keys'), { mate: A, head: B });
  b.set(doc(d, 'houses', name, 'sessions', u), sess('head'));
  b.set(doc(d, 'houses', name, 'meta/people'), { people: { p1: { n: 'หนึ่ง', off: false } } });
  return b.commit();
};
test('สร้างบ้าน: ใหม่ได้ ทับของคนอื่นไม่ได้ ยึดชื่อเดิมไม่ได้', async () => {
  await yes(found('n', 'บ้านใหม่', false));
  await no(found('x', 'บ้านใหม่', false)); await no(found('x', H, false));
  await no(found('x', OLD, false)); await no(found('x', OLD, true));
  await no(setDoc(doc(as('x'), 'houses', 'โดดเดี่ยว'), { salt: '1'.repeat(32), iter: 600000, v: 1, importing: false, createdAt: now() }));
  await no(deleteDoc(doc(as('n'), 'houses', 'บ้านใหม่')));
});
test('อัปเกรดบ้านเดิมแล้วนำเข้าได้เฉพาะระหว่างย้าย', async () => {
  const d = as('n');
  await yes(setDoc(doc(d, 'guesses/n'), guess(OLD, '', '1234')));
  await yes(found('n', OLD, true));
  await yes(updateDoc(doc(d, 'guesses/n'), { mate: '', legacy: '' }));
  await yes(getDoc(doc(d, 'organizations', OLD)));
  const imp = task({ byId: '', createdBy: '', lastLog: '', assignees: [] });
  await yes(setDoc(doc(d, 'houses', OLD, 'tasks/old-0'), imp));
  await yes(setDoc(doc(d, 'houses', OLD, 'tasks/old-0'), imp).catch(() => {}));
  await yes(updateDoc(doc(d, 'houses', OLD), { importing: false }));
  await no(setDoc(doc(d, 'houses', OLD, 'tasks/old-1'), imp));
  await no(updateDoc(doc(d, 'houses', OLD), { importing: true }));
});
test('งาน: ต้องมีประวัติ และแยกสิทธิ์', async () => {
  const own = o => task({ byId: 'p2', by: 'สอง', createdBy: 'two', ...o });
  await yes(put('two', 'p2', 'n1', own({ assignees: ['p3'] }), 'create', { isNew: true }));
  await no(setDoc(doc(as('two'), 'houses', H, 'tasks/n2'), own()));
  await root(r => deleteDoc(doc(r, 'houses', H, 'log/l1')));
  await no(put('two', 'p2', 'n3', task(), 'create', { isNew: true }));
  await no(put('two', 'p1', 't1', { status: 'done' }, 'done'));
  await no(put('two', 'p2', 't1', { status: 'done' }, 'done', { logData: { task: 'zz' } }));
  await no(put('three', 'p3', 't1', { status: 'done' }, 'done'));
  await no(put('two', 'p2', 't1', { text: 'แก้' }, 'edit'));
  await no(put('two', 'p2', 't1', { status: 'cancelled' }, 'cancelled'));
  await yes(put('two', 'p2', 't1', { status: 'done', doneAt: now(), doneBy: 'p2' }, 'done'));
  await no(updateDoc(doc(as('head'), 'houses', H, 'log/l1'), { what: 'todo' }));
  await no(deleteDoc(doc(as('head'), 'houses', H, 'log/l1')));
  await no(deleteDoc(doc(as('head'), 'houses', H, 'tasks/t1')));
  await root(r => deleteDoc(doc(r, 'houses', H, 'log/l1')));
  await no(put('head', 'p1', 't1', { byId: 'p2' }, 'edit'));
  await yes(put('head', 'p1', 't1', { text: 'แก้โดยหัวหน้า' }, 'edit'));
});
test('รูปของงาน: เจ้าของงานหรือหัวหน้าเท่านั้น และคนนอกดูไม่ได้', async () => {
  const pic = (o = {}) => ({ task: 't1', fileData: 'data:image/png;base64,AA', fileType: 'image', byId: 'p1', at: now(), hidden: false, ...o });
  const F = (u, id) => doc(as(u), 'houses', H, 'files', id);
  await yes(setDoc(F('head', 'f1'), pic()));
  await yes(getDoc(F('two', 'f1'))); await no(getDoc(F('stranger', 'f1'))); await no(getDoc(F('oldv', 'f1')));
  await no(setDoc(F('two', 'f2'), pic({ byId: 'p2' }))); await no(setDoc(F('two', 'f2'), pic()));
  await no(setDoc(F('stranger', 'f2'), pic())); await no(setDoc(F('head', 'f2'), pic({ task: 'ไม่มี' })));
  await no(setDoc(F('head', 'f2'), pic({ fileData: 'x'.repeat(950001) }))); await no(setDoc(F('head', 'f2'), pic({ fileType: 'html' })));
  await no(updateDoc(F('two', 'f1'), { hidden: true })); await no(updateDoc(F('head', 'f1'), { fileData: 'y' })); await no(deleteDoc(F('head', 'f1')));
  await yes(updateDoc(F('head', 'f1'), { hidden: true }));
  await no(put('head', 'p1', 't1', { pics: 5 }, 'edit')); await yes(put('head', 'p1', 't1', { pics: 1 }, 'edit'));
});
test('ข้อตกลง: สมาชิกเพิ่มได้ หัวหน้าซ่อนได้ ไม่มีใครแก้หรือลบ', async () => {
  const c = { title: 'กฎ', desc: '', fileData: null, fileType: null, by: 'สอง', byId: 'p2', createdAt: now(), hidden: false };
  await yes(setDoc(doc(as('two'), 'houses', H, 'contracts/n'), c));
  await no(setDoc(doc(as('two'), 'houses', H, 'contracts/n2'), { ...c, byId: 'p1' }));
  await no(updateDoc(doc(as('two'), 'houses', H, 'contracts/c1'), { hidden: true }));
  await yes(updateDoc(doc(as('head'), 'houses', H, 'contracts/c1'), { hidden: true }));
  await no(updateDoc(doc(as('head'), 'houses', H, 'contracts/c1'), { desc: 'แก้' }));
  await no(deleteDoc(doc(as('head'), 'houses', H, 'contracts/c1')));
});
test('หัวหน้าเท่านั้นที่จัดการสมาชิก รหัส และอุปกรณ์ / เปลี่ยนรหัสแล้วเครื่องอื่นหลุด', async () => {
  const rot = u => { const d = as(u), b = writeBatch(d); b.update(doc(d, 'houses', H), { v: 2 }); b.update(doc(d, 'houses', H, 'private/keys'), { mate: X }); b.update(doc(d, 'houses', H, 'sessions', u), { v: 2 }); return b.commit(); };
  const P = u => doc(as(u), 'houses', H, 'meta/people'), base = { p1: { n: 'หนึ่ง', off: false }, p2: { n: 'สอง', off: true }, p3: { n: 'สาม', off: false } };
  await no(setDoc(P('two'), { people: base })); await yes(setDoc(P('head'), { people: base }));
  await no(setDoc(P('head'), { people: { p1: base.p1 } }));
  await no(getDocs(collection(as('two'), 'houses', H, 'sessions'))); await yes(getDocs(collection(as('head'), 'houses', H, 'sessions')));
  await no(deleteDoc(doc(as('two'), 'houses', H, 'sessions/three'))); await yes(deleteDoc(doc(as('head'), 'houses', H, 'sessions/three')));
  await no(updateDoc(doc(as('head'), 'houses', H, 'private/keys'), { mate: X }));
  await no(rot('two')); await yes(rot('head'));
  await no(getDoc(doc(as('two'), 'houses', H, 'tasks/t1'))); await yes(getDoc(doc(as('head'), 'houses', H, 'tasks/t1')));
});
