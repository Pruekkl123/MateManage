/* MateManage — ชั้นข้อมูล: ทุกอย่างที่คุยกับ Firebase อยู่ในไฟล์นี้ */
(function () {
  'use strict';

  // ค่านี้เปิดเผยได้ตามปกติของเว็บ Firebase สิ่งที่กันข้อมูลคือ firestore.rules
  const config = {
    apiKey: 'AIzaSyBBBcmmsbpSNr9yxJFH4a5oq3D1c4AH4Cc',
    authDomain: 'matemanage.firebaseapp.com',
    projectId: 'matemanage',
    storageBucket: 'matemanage.appspot.com',
    messagingSenderId: '20602826781',
    appId: '1:20602826781:web:ffc92a129853d1631956f4'
  };
  const ITER = 600000, RECENT = 100;
  const SDK = 'vendor/firebase.js?v=13.5.1';
  let F, auth, db;

  // โหลด Firebase แยกทีหลัง หน้าแรกจึงขึ้นได้โดยไม่ต้องรอไฟล์ใหญ่
  let sdk;
  function load() {
    if (!sdk) {
      sdk = new Promise((ok, no) => {
        ['https://firestore.googleapis.com', 'https://identitytoolkit.googleapis.com'].forEach(href => {
          const l = document.createElement('link'); l.rel = 'preconnect'; l.href = href; l.crossOrigin = ''; document.head.append(l);
        });
        const el = document.createElement('script'); el.src = SDK; el.onload = ok;
        el.onerror = () => { el.remove(); no(new StoreError('offline')); };
        document.head.append(el);
      }).then(() => {
        F = window.FB;
        const app = F.initializeApp(config);
        auth = F.initializeAuth(app, { persistence: [F.indexedDBLocalPersistence, F.browserLocalPersistence] });
        db = F.getFirestore(app);
        if (location.hostname === '127.0.0.1' && window.__MM_EMULATOR) {
          F.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
          F.connectFirestoreEmulator(db, '127.0.0.1', 8080);
        }
      });
      sdk.catch(() => { sdk = null; });
    }
    return sdk;
  }

  class StoreError extends Error { constructor(code, extra) { super(code); this.code = code; Object.assign(this, extra); } }
  const denied = e => e && e.code === 'permission-denied';
  const wrap = e => e instanceof StoreError ? e
    : new StoreError(denied(e) ? 'denied'
      : /unavailable|network|deadline|timeout/.test(String(e && e.code)) ? 'offline'
      : /operation-not-allowed|configuration-not-found|admin-restricted/.test(String(e && e.code)) ? 'setup'
      : 'unknown', { cause: e });

  let H = '';            // ชื่อบ้านที่กำลังใช้
  let session = null;    // { role, v, person }
  let subs = [];
  let lastGuess = 0;
  const D = (...p) => F.doc(db, ...p);
  const inHouse = (...p) => D('houses', H, ...p);
  const newId = () => F.doc(F.collection(db, 'x')).id;
  const uid = () => auth.currentUser.uid;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // เขียนตอนเน็ตหลุดจะค้างเงียบ ๆ จึงต้องมีเวลาจำกัด และไม่ขึ้นว่าสำเร็จถ้ายังไม่สำเร็จจริง
  const within = (p, ms = 15000) => Promise.race([p, sleep(ms).then(() => { throw new StoreError('offline'); })]);
  const run = async p => { try { return await within(p); } catch (e) { throw wrap(e); } };

  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  async function hashCode(code, salt, iter) {
    const raw = new TextEncoder().encode(code.trim());
    const key = await crypto.subtle.importKey('raw', raw, 'PBKDF2', false, ['deriveBits']);
    const saltBytes = new Uint8Array(salt.match(/../g).map(x => parseInt(x, 16)));
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations: iter }, key, 256));
  }

  let ready, signing;
  function signIn() {
    if (!signing) {
      signing = (async () => {
        await load();
        await auth.authStateReady();
        if (!auth.currentUser) await run(F.signInAnonymously(auth));
      })();
      signing.catch(() => { signing = null; });
    }
    return signing;
  }
  // ถ้าอ่านที่เก็บรหัสได้ แปลว่ายังไม่ได้ติดตั้ง Rules — ห้ามส่งรหัสหรือใช้งานต่อเด็ดขาด
  function connect() {
    if (!ready) {
      ready = (async () => {
        await signIn();
        try { await within(F.getDoc(D('houses', 'rules-check', 'private', 'keys'))); }
        catch (e) { if (denied(e)) return; throw wrap(e); }
        throw new StoreError('setup');
      })();
      ready.catch(() => { ready = null; });
    }
    return ready;
  }
  // อ่านข้อมูลพร้อมกับตรวจ Rules เพื่อลดรอบรับส่ง แต่ผลจะใช้ได้ต่อเมื่อ Rules ผ่านแล้วเท่านั้น
  async function checked(read) {
    const ok = connect(); ok.catch(() => {});
    await signIn();
    const r = read(); r.catch(() => {});
    await ok;
    return r;
  }

  const validName = n => n.length > 0 && n.length <= 80 && !n.includes('/') && !/^\.{1,2}$/.test(n) && !/^__.*__$/.test(n);

  // 'house' = มีแล้ว, 'legacy' = มีข้อมูลเดิมรออัปเกรด, 'none' = ยังไม่มี
  async function peek(name) {
    if (!validName(name)) throw new StoreError('bad-name');
    return checked(async () => {
      const old = within(F.getDoc(D('organizations', name))).then(o => o.exists() ? 'legacy' : 'none', e => { if (denied(e)) return 'legacy'; throw wrap(e); });
      old.catch(() => {});
      const snap = await run(F.getDoc(D('houses', name)));
      return snap.exists() ? { kind: 'house', data: snap.data() } : { kind: await old };
    });
  }

  async function guess(fields, known) {
    const wait = lastGuess + 2200 - Date.now();
    if (wait > 0) await sleep(wait);
    const ref = D('guesses', uid());
    const now = F.serverTimestamp();
    const base = { mate: '', legacy: '', ...fields, at: now };
    const cur = await (known || run(F.getDoc(ref)));
    const tries = [];
    if (!cur.exists()) tries.push({ ...base, w: now, n: 1 });
    else {
      const c = cur.data();
      const inc = { ...base, w: c.w, n: c.n + 1 }, reset = { ...base, w: now, n: 1 };
      if (Date.now() - c.w.toMillis() > 15 * 60000) tries.push(reset, inc); else tries.push(inc, reset);
    }
    for (const t of tries) {
      try { await within(F.setDoc(ref, t)); lastGuess = Date.now(); return; }
      catch (e) { if (!denied(e)) throw wrap(e); }
    }
    const c = cur.data();
    if (c.n < 8) { await sleep(2200); throw new StoreError('slow-down'); }
    throw new StoreError('locked', { minutes: Math.max(1, Math.ceil((c.w.toMillis() + 15 * 60000 - Date.now()) / 60000)) });
  }
  const forgetGuess = () => F.updateDoc(D('guesses', uid()), { mate: '', legacy: '' }).catch(() => {});

  function deviceName() {
    const u = navigator.userAgent;
    const os = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'อุปกรณ์อื่น';
    const br = /Edg\//.test(u) ? 'Edge' : /SamsungBrowser/.test(u) ? 'Samsung Internet' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'เบราว์เซอร์';
    return `${os} · ${br}`;
  }
  const sessionDoc = (role, v) => ({ role, v, person: '', device: deviceName(), at: F.serverTimestamp() });

  // คืนค่า { kind:'in' } | { kind:'none' } | { kind:'upgrade', old }
  async function login(name, code) {
    const p = await peek(name);
    if (p.kind === 'none') return { kind: 'none' };
    if (p.kind === 'legacy') {
      await guess({ house: name, legacy: code.trim() });
      try {
        const old = await within(F.getDoc(D('organizations', name)));
        return { kind: 'upgrade', old: old.data() };
      } catch (e) { throw denied(e) ? new StoreError('wrong-code') : wrap(e); }
    }
    const known = run(F.getDoc(D('guesses', uid()))); known.catch(() => {});
    const mate = await hashCode(code, p.data.salt, p.data.iter);
    await guess({ house: name, mate }, known);
    // ลองสองสิทธิ์พร้อมกัน Rules ยอมได้แค่สิทธิ์ที่ตรงกับรหัสเท่านั้น
    const roles = ['head', 'member'];
    const got = await Promise.allSettled(roles.map(r => within(F.setDoc(D('houses', name, 'sessions', uid()), sessionDoc(r, p.data.v)))));
    const k = got.findIndex(g => g.status === 'fulfilled');
    if (k >= 0) {
      forgetGuess();
      H = name; session = { role: roles[k], v: p.data.v, person: '' };
      remember(name);
      return { kind: 'in', importing: p.data.importing };
    }
    const other = got.find(g => !denied(g.reason));
    throw other ? wrap(other.reason) : new StoreError('wrong-code');
  }

  const remember = n => { try { n ? localStorage.setItem('mm.house', n) : localStorage.removeItem('mm.house'); if (n) localStorage.removeItem('activeOrg'); } catch (e) {} };
  const remembered = () => { try { return localStorage.getItem('mm.house') || ''; } catch (e) { return ''; } };
  const legacyName = () => { try { return localStorage.getItem('activeOrg') || ''; } catch (e) { return ''; } };

  const uniq = a => [...new Set(a.map(s => String(s).trim()).filter(Boolean))];

  async function create(name, mateCode, headCode, names, old) {
    await connect();
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    const [mate, head] = await Promise.all([hashCode(mateCode, salt, ITER), hashCode(headCode, salt, ITER)]);
    const people = {};
    uniq(names).forEach(n => { people[newId()] = { n, off: false }; });
    if (old) { // ชื่อที่อยู่ในงานเดิมแต่ถูกเอาออกจากรายชื่อแล้ว ต้องยังอยู่ ไม่งั้นงานจะไม่มีเจ้าของ
      const have = new Set(uniq(names));
      uniq((old.tasks || []).flatMap(t => [].concat(t.assignees || t.assignee || []))).forEach(n => {
        if (!have.has(n)) people[newId()] = { n, off: true };
      });
    }
    const b = F.writeBatch(db);
    b.set(D('houses', name), { salt, iter: ITER, v: 1, importing: !!old, createdAt: F.serverTimestamp() });
    b.set(D('houses', name, 'private', 'keys'), { mate, head });
    b.set(D('houses', name, 'sessions', uid()), sessionDoc('head', 1));
    b.set(D('houses', name, 'meta', 'people'), { people });
    try { await within(b.commit()); }
    catch (e) { throw denied(e) ? new StoreError(old ? 'expired' : 'taken') : wrap(e); }
    forgetGuess();
    H = name; session = { role: 'head', v: 1, person: '' };
    remember(name);
  }

  // ย้ายข้อมูลเดิม: คัดลอกเท่านั้น ใช้ id คงที่ จึงทำซ้ำได้ถ้าหลุดกลางทาง ต้นฉบับใน organizations ไม่ถูกแตะ
  async function importOld(onStep) {
    const old = (await run(F.getDoc(D('organizations', H)))).data() || {};
    const people = (await run(F.getDoc(inHouse('meta', 'people')))).data().people;
    const idOf = {};
    Object.entries(people).forEach(([id, p]) => { if (!idOf[p.n] || !p.off) idOf[p.n] = id; });
    const when = id => (Number(id) > 1e12 && Number(id) < 4e12) ? F.Timestamp.fromMillis(Number(id)) : F.Timestamp.now();
    const tasks = old.tasks || [], contracts = old.contracts || [], total = tasks.length + contracts.length;
    let done = 0;
    for (let i = 0; i < tasks.length; i += 100) {
      const b = F.writeBatch(db);
      tasks.slice(i, i + 100).forEach((t, k) => {
        const rawDue = String(t.dueDate || '').replace('📅', '').trim();
        const iso = /^\d{4}-\d{2}-\d{2}$/.test(rawDue);
        b.set(inHouse('tasks', 'old-' + (i + k)), {
          text: String(t.text || '(ไม่มีชื่องาน)'),
          place: t.location && t.location !== 'ไม่ระบุสถานที่' ? String(t.location) : '',
          note: rawDue && !iso ? 'กำหนดเดิม: ' + rawDue : '',
          due: iso ? rawDue : '', time: '',
          assignees: uniq([].concat(t.assignees || t.assignee || [])).map(n => idOf[n]).filter(Boolean),
          priority: /ด่วน/.test(String(t.priority || '')) ? 'urgent' : 'normal', status: 'todo',
          by: t.assigner ? String(t.assigner) : 'ไม่ระบุ', byId: idOf[String(t.assigner || '').trim()] || '', createdBy: '',
          createdAt: when(t.id), updatedAt: F.serverTimestamp(), doneAt: null, doneBy: '', lastLog: ''
        });
      });
      await run(b.commit());
      done = Math.min(i + 100, tasks.length); onStep(done, total);
    }
    for (let i = 0; i < contracts.length; i++) {
      const c = contracts[i];
      await run(F.setDoc(inHouse('contracts', 'old-' + i), {
        title: String(c.title || ''), desc: String(c.desc || ''), fileData: c.fileData || null, fileType: c.fileType || null,
        by: '', byId: '', createdAt: when(c.id), hidden: false
      }));
      onStep(++done, total);
    }
    // นับให้ครบก่อนปิดการย้าย
    const [nt, nc] = await Promise.all([run(F.getDocs(F.collection(db, 'houses', H, 'tasks'))), run(F.getDocs(F.collection(db, 'houses', H, 'contracts')))]);
    const got = s => s.docs.filter(d => d.id.startsWith('old-')).length;
    if (got(nt) !== tasks.length || got(nc) !== contracts.length) throw new StoreError('import-count');
    await run(F.updateDoc(D('houses', H), { importing: false }));
    return { tasks: tasks.length, contracts: contracts.length };
  }

  // กลับเข้ามาใหม่: ตรวจ session กับ server ทุกครั้ง ไม่เชื่อค่าในเครื่อง
  async function resume() {
    const name = remembered();
    if (!name) return null;
    try {
      const [h, s] = await checked(() => within(Promise.all([F.getDoc(D('houses', name)), F.getDoc(D('houses', name, 'sessions', uid()))])));
      if (!h.exists() || !s.exists() || s.data().v !== h.data().v) { remember(''); return null; }
      H = name; session = s.data();
      return { importing: h.data().importing };
    } catch (e) { throw wrap(e); }
  }

  async function choosePerson(id) {
    await run(F.updateDoc(inHouse('sessions', uid()), { person: id }));
    session.person = id;
  }

  function listen(cb) {
    stop();
    const fail = e => { if (denied(e)) { stop(); cb.kicked(); } else cb.error(wrap(e)); };
    const tasks = F.collection(db, 'houses', H, 'tasks'), parts = [];
    let queued = false;
    // รวมผลของทั้งสามชุดเป็นการวาดครั้งเดียว
    const flush = () => {
      if (queued || !(parts[0] && parts[1] && parts[2])) return;
      queued = true;
      setTimeout(() => {
        queued = false; if (!subs.length) return;
        const all = new Map(); parts.flat().forEach(d => { const t = readTask(d), had = all.get(t.id); if (!had || had.updatedAt <= t.updatedAt) all.set(t.id, t); });
        cb.tasks([...all.values()]);
      }, 0);
    };
    subs = [
      F.onSnapshot(inHouse('sessions', uid()), s => { if (!s.exists() && !s.metadata.fromCache) { stop(); cb.kicked(); } }, fail),
      F.onSnapshot(inHouse('meta', 'people'), s => { if (s.exists()) cb.people(s.data().people); }, fail),
      // งานที่ยังไม่เสร็จมาครบทุกงาน ส่วนที่จบแล้วดึงเท่าที่ดูบ่อย บ้านที่ใช้มานานจึงไม่เปิดช้าลงเรื่อย ๆ
      ...[
        F.query(tasks, F.where('status', 'in', ['todo', 'doing'])),
        F.query(tasks, F.orderBy('doneAt', 'desc'), F.limit(RECENT)),
        F.query(tasks, F.where('status', '==', 'cancelled'), F.limit(RECENT))
      ].map((q, i) => F.onSnapshot(q, s => { parts[i] = s.docs; flush(); }, fail))
    ];
  }
  const readTask = d => {
    const t = d.data({ serverTimestamps: 'estimate' });
    return { id: d.id, ...t, createdAt: t.createdAt.toMillis(), updatedAt: t.updatedAt.toMillis(), doneAt: t.doneAt ? t.doneAt.toMillis() : 0 };
  };
  function stop() { subs.forEach(f => f()); subs = []; }

  async function writeTask(id, fields, what, isNew, pics) {
    const log = newId(), b = F.writeBatch(db), ref = inHouse('tasks', id);
    const data = { ...fields, updatedAt: F.serverTimestamp(), lastLog: log };
    if (isNew) b.set(ref, data); else b.update(ref, data);
    b.set(inHouse('log', log), { task: id, what, who: session.person, uid: uid(), at: F.serverTimestamp() });
    if (!pics) { await run(b.commit()); return id; }
    pics.add.forEach(p => b.set(inHouse('files', newId()), { task: id, fileData: p.fileData, fileType: p.fileType, byId: session.person, at: F.serverTimestamp(), hidden: false }));
    pics.drop.forEach(f => b.update(inHouse('files', f), { hidden: true }));
    // งานกับรูปบันทึกพร้อมกัน ได้ครบหรือไม่ได้เลย และให้เวลานานขึ้นสำหรับเน็ตมือถือ
    try { await within(b.commit(), 90000); } catch (e) { throw denied(e) ? new StoreError('pics-denied') : wrap(e); }
    return id;
  }
  async function taskPics(id) {
    const s = await run(F.getDocs(F.query(F.collection(db, 'houses', H, 'files'), F.where('task', '==', id), F.where('hidden', '==', false))));
    return s.docs.map(d => ({ id: d.id, ...d.data(), at: d.data().at.toMillis() })).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  }
  const addTask = (f, myName, pics) => writeTask(newId(), {
    ...f, status: 'todo', by: myName, byId: session.person, createdBy: uid(), createdAt: F.serverTimestamp(), doneAt: null, doneBy: ''
  }, 'create', true, pics);
  const editTask = (id, f, pics) => writeTask(id, f, 'edit', false, pics);
  const setStatus = (id, status) => writeTask(id, {
    status, doneAt: status === 'done' ? F.serverTimestamp() : null, doneBy: status === 'done' ? session.person : ''
  }, status);

  async function history(taskId) {
    const s = await run(F.getDocs(F.query(F.collection(db, 'houses', H, 'log'), F.where('task', '==', taskId))));
    return s.docs.map(d => ({ ...d.data(), at: d.data().at.toMillis() })).sort((a, b) => b.at - a.at);
  }

  // เปิดฟังครั้งเดียว ครั้งต่อไปรับเฉพาะรายการที่เปลี่ยน ไม่โหลดรูปทั้งหมดซ้ำ
  function watchContracts(cb, fail) {
    subs.push(F.onSnapshot(F.collection(db, 'houses', H, 'contracts'), s => cb(s.docs.map(d => {
      const c = d.data({ serverTimestamps: 'estimate' }); return { id: d.id, ...c, createdAt: c.createdAt.toMillis() };
    }).sort((a, b) => b.createdAt - a.createdAt)), e => fail(wrap(e))));
  }
  const addContract = (c, myName) => run(F.setDoc(inHouse('contracts', newId()), {
    title: c.title, desc: c.desc, fileData: c.fileData || null, fileType: c.fileType || null,
    by: myName, byId: session.person, createdAt: F.serverTimestamp(), hidden: false
  }));
  const hideContract = (id, hidden) => run(F.updateDoc(inHouse('contracts', id), { hidden }));

  const savePeople = people => run(F.setDoc(inHouse('meta', 'people'), { people }));

  // เปลี่ยนรหัส = ทุกเครื่องอื่นหลุดออกทันที (รหัสว่าง = ไม่เปลี่ยนรหัสนั้น)
  async function changeCodes(mateCode, headCode) {
    const h = (await run(F.getDoc(D('houses', H)))).data();
    const keys = {};
    if (mateCode) keys.mate = await hashCode(mateCode, h.salt, h.iter);
    if (headCode) keys.head = await hashCode(headCode, h.salt, h.iter);
    const b = F.writeBatch(db), v = h.v + 1;
    b.update(D('houses', H), { v });
    if (mateCode || headCode) b.update(inHouse('private', 'keys'), keys);
    b.update(inHouse('sessions', uid()), { v });
    try { await within(b.commit()); } catch (e) { throw denied(e) ? new StoreError('same-code') : wrap(e); }
    session.v = v;
  }
  async function devices() {
    const s = await run(F.getDocs(F.collection(db, 'houses', H, 'sessions')));
    return s.docs.filter(d => d.data().v === session.v)
      .map(d => ({ id: d.id, mine: d.id === uid(), ...d.data(), at: d.data().at.toMillis() })).sort((a, b) => b.at - a.at);
  }
  const removeDevice = id => run(F.deleteDoc(inHouse('sessions', id)));

  async function logout() {
    stop();
    const ref = H && inHouse('sessions', uid());
    remember(''); H = ''; session = null;
    if (ref) await F.deleteDoc(ref).catch(() => {});
  }

  if (remembered()) load().catch(() => {});

  window.Store = {
    peek, login, create, importOld, resume, choosePerson, listen, addTask, editTask, taskPics, setStatus, history, watchContracts, addContract, load, remembered,
    hideContract, savePeople, changeCodes, devices, removeDevice, logout, legacyName, newId, validName,
    get house() { return H; }, get role() { return session && session.role; }, get person() { return session ? session.person : ''; },
    forget() { stop(); remember(''); H = ''; session = null; }
  };
})();
