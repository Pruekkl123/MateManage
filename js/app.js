/* MateManage — หน้าจอทั้งหมด (สร้างด้วย DOM ล้วน ไม่ใช้ innerHTML กับข้อมูลผู้ใช้) */
(function () {
  'use strict';
  const VERSION = '2.0.2', BUILD = '1225.3'; // เปลี่ยน BUILD ทุกครั้งที่ส่งขึ้น จะได้รู้ว่าเว็บจริงเป็นตัวไหน
  if (window.top !== window.self) { document.body.textContent = 'เปิด MateManage ในหน้าต่างของตัวเองเท่านั้น'; return; }
  const S = window.Store;
  const root = document.getElementById('app');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const wide = matchMedia('(min-width: 861px)'); // มือถือวาดเฉพาะช่องสถานะที่เปิดอยู่

  // ---------- เครื่องมือ ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k === 'hue') el.style.setProperty('--hue', v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    kids.flat(3).forEach(c => { if (c != null && c !== false) el.append(c); });
    return el;
  }
  const ICONS = {
    mine: 'M4 12l5 5L20 6', all: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v6h-4z', deal: 'M7 3h8l4 4v14H7zM10 11h6M10 15h6',
    home: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6', bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', plus: 'M12 5v14M5 12h14',
    close: 'M6 6l12 12M18 6L6 18', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    pin: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
    back: 'M15 5l-7 7 7 7', photo: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 8.5v.01', flag: 'M6 21V4h12l-3 4 3 4H6', pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3'
  };
  function icon(name) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', ICONS[name]); s.append(p); return s;
  }
  function toast(msg, action, bad) {
    const box = document.getElementById('toasts');
    while (box.children.length > 1) box.firstChild.remove();
    const el = h('div', { class: 'toast' + (bad ? ' bad' : '') }, h('span', {}, msg),
      action && h('button', { type: 'button', onclick: () => { el.remove(); action.run(); } }, action.label));
    box.append(el);
    if (box.showPopover) { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } // ให้อยู่เหนือหน้าต่างที่เปิดอยู่
    setTimeout(() => { el.classList.add('bye'); setTimeout(() => el.remove(), 250); }, action || bad ? 6500 : 3200);
  }
  const ERR = {
    'bad-name': () => 'ชื่อบ้านใช้เครื่องหมาย / ไม่ได้ และยาวได้ไม่เกิน 80 ตัวอักษร',
    'wrong-code': () => 'Mate Code ไม่ถูกต้อง ลองตรวจตัวพิมพ์เล็กใหญ่อีกครั้ง',
    'locked': e => `ใส่รหัสผิดหลายครั้งเกินไป ลองใหม่ได้ในอีก ${e.minutes} นาที`,
    'slow-down': () => 'กดเร็วเกินไป รอสักครู่แล้วลองใหม่',
    'offline': () => 'ติดต่อระบบไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่ ข้อมูลเดิมยังอยู่ครบ',
    'setup': () => 'ระบบยังตั้งค่าความปลอดภัยไม่ครบ จึงยังไม่เปิดให้ใช้งาน กรุณาติดต่อ Just Studio',
    'taken': () => 'มีบ้านชื่อนี้อยู่แล้ว ลองเติมคำต่อท้ายให้ต่างออกไป',
    'expired': () => 'ยืนยันตัวนานเกินไป กรุณาเข้าสู่ระบบด้วย Mate Code เดิมอีกครั้ง',
    'same-code': () => 'Mate Code กับรหัสหัวหน้าต้องไม่เหมือนกัน',
    'pics-denied': () => 'ยังแนบรูปไม่ได้ เพราะ Just Studio ยังไม่ได้อัปเดต Security Rules เอารูปออกแล้วบันทึกงานได้ตามปกติ',
    'denied': () => 'คุณไม่มีสิทธิ์ทำรายการนี้',
    'import-count': () => 'ย้ายข้อมูลยังไม่ครบ กดลองใหม่ได้เลย ข้อมูลเดิมยังอยู่ครบ',
    'unknown': () => 'ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง'
  };
  const why = e => { if (!ERR[e.code]) console.error(e); return (ERR[e.code] || ERR.unknown)(e); };
  async function busy(btn, fn) {
    if (btn.disabled) return;
    btn.disabled = true; btn.classList.add('busy');
    try { return await fn(); } finally { btn.disabled = false; btn.classList.remove('busy'); }
  }

  // ---------- วันที่ ----------
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const day = n => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
  const parse = (due, time) => new Date(`${due}T${time || '23:59'}:00`);
  const gap = due => Math.round((new Date(due + 'T00:00:00') - day(0)) / 864e5);
  const isLate = t => t.due && parse(t.due, t.time) < new Date();
  function dueText(t) {
    if (!t.due) return '';
    const g = gap(t.due), at = t.time ? ` ${t.time} น.` : '';
    if (g < 0) return `เลยกำหนด ${-g} วัน`;
    if (g === 0) return isLate(t) ? `เลยเวลา ${t.time} น.` : 'วันนี้' + at;
    if (g === 1) return 'พรุ่งนี้' + at;
    const d = new Date(t.due + 'T00:00:00');
    return (g < 7 ? WD[d.getDay()] + ' ' : '') + d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? '2-digit' : undefined }) + at;
  }
  const WD = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  const stamp = ms => new Date(ms).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  // ---------- สถานะของหน้า ----------
  const st = { people: {}, tasks: null, view: 'mine', day: '', who: '', col: 'todo', cancelled: false, contracts: null, devices: null };
  const nameOf = id => (st.people[id] && st.people[id].n) || 'ไม่ทราบชื่อ';
  const me = () => S.person, isHead = () => S.role === 'head';
  const active = () => Object.entries(st.people).filter(([, p]) => !p.off).sort((a, b) => a[1].n.localeCompare(b[1].n, 'th'));
  // สีประจำตัวไล่ตามลำดับ id จึงต่างกันแน่นอนในบ้านเดียวกัน และทุกเครื่องเห็นสีเดียวกัน
  const HUES = [245, 330, 195, 28, 285, 160, 355, 215, 48, 305];
  const hue = id => HUES[Math.max(0, Object.keys(st.people).sort().indexOf(id)) % HUES.length];
  const face = id => h('span', { class: 'face', hue: hue(id), title: nameOf(id), 'aria-hidden': 'true' }, [...nameOf(id).replace(/^(คุณ|น้อง|พี่)(?=.)/, '').replace(/^[เแโใไ]/, '')][0] || '?');
  const canEdit = t => isHead() || t.byId === me();
  const canMove = t => t.status !== 'cancelled' && (canEdit(t) || t.assignees.includes(me()));
  const STATUS = { todo: 'รอทำ', doing: 'กำลังทำ', done: 'เสร็จแล้ว', cancelled: 'ยกเลิก' };

  // ---------- หน้าเข้าสู่ระบบ / สมัคร ----------
  const badCode = (c, name) => c.length < 8 ? 'ต้องมีอย่างน้อย 8 ตัวอักษร'
    : (/^(.)\1+$/.test(c) || '01234567890123456789'.includes(c) || '98765432109876543210'.includes(c) || /^(password|qwerty)/i.test(c) || c === name) ? 'รหัสนี้เดาง่ายเกินไป' : '';
  function randomCode() {
    const abc = 'abcdefghjkmnpqrstuvwxyz23456789', r = crypto.getRandomValues(new Uint32Array(12));
    return [...r].map((x, i) => (i && i % 4 === 0 ? '-' : '') + abc[x % abc.length]).join('');
  }
  let fid = 0;
  function field(label, input, hint) {
    const id = input.id || 'f' + (++fid); input.id = id;
    const err = h('p', { class: 'err', id: id + 'e' });
    input.setAttribute('aria-describedby', id + 'e');
    const box = input.type === 'password' ? h('div', { class: 'with-eye' }, input, h('button', {
      type: 'button', class: 'eye', 'aria-label': 'แสดงหรือซ่อนรหัส', onclick: e => {
        input.type = input.type === 'password' ? 'text' : 'password'; e.currentTarget.classList.toggle('on', input.type === 'text');
      }
    }, icon('eye'))) : input;
    const el = h('div', { class: 'field' }, h('label', { for: id }, label), box, err, hint && h('p', { class: 'hint' }, hint));
    el.input = input;
    el.fail = m => { err.textContent = m || ''; el.classList.toggle('bad', !!m); input.setAttribute('aria-invalid', m ? 'true' : 'false'); if (m) input.focus(); return !m; };
    input.addEventListener('input', () => el.fail(''));
    return el;
  }
  const secret = (o) => h('input', { type: 'password', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', maxlength: 100, ...o });

  function peopleInput() {
    let list = [];
    const chips = h('div', { class: 'chips' });
    const input = h('input', { type: 'text', maxlength: 200, placeholder: 'พิมพ์ชื่อแล้วกด Enter', autocomplete: 'off', enterkeyhint: 'enter' });
    const draw = () => chips.replaceChildren(...list.map(n => h('button', { type: 'button', class: 'chip', 'aria-label': 'เอา ' + n + ' ออก', onclick: () => { list = list.filter(x => x !== n); draw(); } }, n, icon('close'))));
    const take = () => { input.value.split(/[,\n]/).map(s => s.trim().slice(0, 60)).filter(Boolean).forEach(n => { if (!list.includes(n)) list.push(n); }); input.value = ''; draw(); };
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); take(); } });
    input.addEventListener('input', () => { if (input.value.includes(',')) take(); });
    // ไม่เพิ่มชื่อตอน blur เพราะปุ่มด้านล่างจะขยับหนีนิ้วขณะกด ชื่อที่พิมพ์ค้างจะถูกเก็บตอนกดส่งแทน
    const f = field('สมาชิกในบ้านหรือทีม', input, 'ใส่ชื่อตัวเองด้วย เพิ่มหรือแก้ทีหลังได้');
    f.insertBefore(chips, f.children[1]);
    return { el: f, get: () => { take(); return list; } };
  }

  function showAuth(opts = {}) {
    S.forget && !opts.keep && S.forget();
    let mode = 'login';
    const name = field('ชื่อบ้านหรือบริษัท', h('input', { type: 'text', id: 'house', autocomplete: 'organization', maxlength: 80, placeholder: 'เช่น บ้านสุขสันต์', value: opts.name || S.legacyName() }));
    const code = field('Mate Code', secret({ id: 'code' }));
    const head = field('รหัสหัวหน้า', secret({ id: 'head' }), 'สำหรับคนดูแลบ้าน ใช้แก้สมาชิก เปลี่ยนรหัส และแก้งานได้ทุกงาน อย่าให้ซ้ำกับ Mate Code');
    head.querySelector('.hint').append(' ', h('button', { type: 'button', class: 'link', onclick: () => { head.input.value = randomCode(); head.input.type = 'text'; head.fail(''); } }, 'สุ่มรหัสให้'));
    const people = peopleInput();
    const note = h('p', { class: 'notice', role: 'alert' });
    const title = h('h1', {}), sub = h('p', { class: 'sub' });
    const go = h('button', { class: 'primary', type: 'submit' });
    const tabs = ['login', 'signup'].map(m => h('button', { type: 'button', 'data-m': m, onclick: () => { say(''); set(m); } }, m === 'login' ? 'เข้าสู่ระบบ' : 'สมัครใช้งาน'));
    const say = m => { note.textContent = m; note.classList.toggle('show', !!m); };
    const fold = h('div', { class: 'fold' }, h('div', {}, head, people.el));
    function set(m) {
      mode = m; const up = m === 'signup';
      card.classList.toggle('up', up); fold.inert = !up;
      tabs.forEach(t => t.setAttribute('aria-pressed', String(t.dataset.m === m)));
      title.textContent = up ? 'สร้างบ้านใหม่' : 'เข้าบ้านของคุณ';
      sub.textContent = up ? 'ตั้งชื่อ ตั้งรหัส แล้วชวนคนในบ้านเข้ามา' : 'แบ่งงานกัน แล้วเห็นตรงกันว่าถึงไหน';
      go.textContent = up ? 'สร้างบ้าน' : 'เข้าสู่ระบบ';
      [name, code, head, people.el].forEach(f => f.fail(''));
    }
    const form = h('form', {
      novalidate: true, onsubmit: e => {
        e.preventDefault(); say('');
        const n = name.input.value.trim(), c = code.input.value.trim();
        if (!n) return name.fail('ใส่ชื่อบ้านหรือบริษัทก่อน');
        if (!S.validName(n)) return name.fail(ERR['bad-name']());
        busy(go, async () => {
          try {
            if (mode === 'login') {
              if (!c) { // ใส่แค่ชื่อก็พอจะรู้ว่าต้องไปทางไหน
                if ((await S.peek(n)).kind === 'none') return toSignup(n);
                return code.fail('ใส่ Mate Code ของบ้านนี้');
              }
              const r = await S.login(n, c);
              if (r.kind === 'none') return toSignup(n);
              if (r.kind === 'upgrade') return showUpgrade(n, r.old);
              return enter(r);
            }
            let bad = badCode(c, n); if (bad) return code.fail(bad);
            const hc = head.input.value.trim();
            bad = badCode(hc, n) || (hc === c && ERR['same-code']()); if (bad) return head.fail(bad);
            const ps = people.get(); if (!ps.length) return people.el.fail('เพิ่มสมาชิกอย่างน้อย 1 คน');
            if ((await S.peek(n)).kind !== 'none') { set('login'); say(`มีบ้านชื่อ “${n}” อยู่แล้ว ถ้าเป็นบ้านคุณให้เข้าด้วย Mate Code หรือสมัครด้วยชื่ออื่น`); return; }
            await S.create(n, c, hc, ps);
            await enter();
          } catch (e) { if (e.code === 'wrong-code') code.fail(why(e)); else if (e.code === 'taken') name.fail(why(e)); else say(why(e)); }
        });
      }
    }, name, code, fold, go);
    function toSignup(n) { set('signup'); say(`ยังไม่มีบ้านชื่อ “${n}” ตั้งรหัสด้านล่างเพื่อสร้างใหม่ได้เลย ถ้าคุณมีบ้านอยู่แล้ว ลองตรวจตัวสะกดของชื่อ`); }
    const card = h('main', { class: 'auth glass' }, brand(), title, sub, h('div', { class: 'seg', role: 'group', 'aria-label': 'เลือกเข้าสู่ระบบหรือสมัคร' }, tabs), note, form);
    set(opts.mode || 'login'); if (opts.msg) say(opts.msg);
    root.replaceChildren(h('div', { class: 'center' }, card, foot()));
  }
  const brand = () => h('div', { class: 'brand' }, h('img', { src: 'images/icon.svg', alt: '', width: 32, height: 32 }), 'MateManage');
  const foot = () => h('footer', {}, h('a', { href: 'https://kinastudio.dpdns.org/', target: '_blank', rel: 'noopener' }, h('img', { src: 'images/partner-kina-studio.svg', alt: 'Partner with Kina Studio', width: 162, height: 24 })),
    h('span', {}, `© ${new Date().getFullYear()} Just Studio  v${VERSION} build ${BUILD}`));

  function showUpgrade(name, old) {
    const nt = (old.tasks || []).length, nc = (old.contracts || []).length;
    const code = field('Mate Code ใหม่', secret({}), 'รหัสที่ทุกคนในบ้านใช้เข้า ควรตั้งใหม่ เพราะรหัสเดิมเคยเก็บแบบไม่ปลอดภัย');
    const head = field('รหัสหัวหน้า', secret({}), 'สำหรับคนดูแลบ้าน อย่าให้ซ้ำกับ Mate Code');
    head.querySelector('.hint').append(' ', h('button', { type: 'button', class: 'link', onclick: () => { head.input.value = randomCode(); head.input.type = 'text'; head.fail(''); } }, 'สุ่มรหัสให้'));
    const note = h('p', { class: 'notice', role: 'alert' });
    const go = h('button', { class: 'primary', type: 'submit' }, 'ตั้งรหัสและย้ายข้อมูล');
    root.replaceChildren(h('div', { class: 'center' }, h('main', { class: 'auth glass' }, brand(), h('h1', {}, 'อัปเกรดบ้านของคุณ'),
      h('p', { class: 'sub' }, `พบข้อมูลเดิมของ “${name}” มีงาน ${nt} รายการ และข้อตกลง ${nc} รายการ ระบบจะคัดลอกมาให้ครบ โดยเก็บต้นฉบับไว้เหมือนเดิม`), note,
      h('form', {
        novalidate: true, onsubmit: e => {
          e.preventDefault();
          const c = code.input.value.trim(), hc = head.input.value.trim();
          let bad = badCode(c, name); if (bad) return code.fail(bad);
          bad = badCode(hc, name) || (hc === c && ERR['same-code']()); if (bad) return head.fail(bad);
          busy(go, async () => {
            try { await S.create(name, c, hc, String(old.members || '').split(','), old); await enter(); }
            catch (x) { note.textContent = why(x); note.classList.add('show'); if (x.code === 'expired') showAuth({ name, msg: why(x) }); }
          });
        }
      }, code, head, go)), foot()));
  }

  async function showImport() {
    const bar = h('i'), txt = h('p', { class: 'sub', role: 'status' }, 'กำลังเตรียมข้อมูล');
    const again = h('button', { class: 'primary', type: 'button', hidden: true, onclick: () => showImport() }, 'ลองใหม่');
    root.replaceChildren(h('div', { class: 'center' }, h('main', { class: 'auth glass' }, brand(), h('h1', {}, 'กำลังย้ายข้อมูลเดิม'), txt, h('div', { class: 'bar' }, bar), again)));
    try {
      const r = await S.importOld((a, b) => { bar.style.transform = `scaleX(${a / b})`; txt.textContent = `ย้ายแล้ว ${a} จาก ${b} รายการ`; });
      toast(`ย้ายครบแล้ว งาน ${r.tasks} รายการ ข้อตกลง ${r.contracts} รายการ`);
      await enter();
    } catch (e) { txt.textContent = why(e); again.hidden = false; }
  }

  async function enter(known) {
    const r = known || await S.resume();
    if (!r) return showAuth();
    if (r.importing) {
      if (S.role === 'head') return showImport();
      return showAuth({ msg: 'หัวหน้ากำลังย้ายข้อมูลของบ้านนี้อยู่ ลองเข้าใหม่อีกสักครู่' });
    }
    Object.assign(st, { people: {}, tasks: null, view: 'mine', day: '', who: '', contracts: null, devices: null, watching: false, open: {}, more: {} }); rows.clear(); ver++;
    S.listen({
      people: p => { st.people = p; ver++; S.person ? arrive() : showWho(); },
      tasks: t => { st.tasks = t; if (S.person) { arrive(); remind(); } },
      kicked: () => { closeAll(); showAuth({ name: '', msg: 'เครื่องนี้ถูกนำออกหรือมีการเปลี่ยนรหัส กรุณาเข้าสู่ระบบใหม่' }); },
      error: e => toast(why(e), null, true)
    });
  }

  function showWho() {
    root.replaceChildren(h('div', { class: 'center' }, h('main', { class: 'auth glass' }, brand(), h('h1', {}, 'คุณคือใคร'),
      h('p', { class: 'sub' }, `เลือกชื่อของคุณใน “${S.house}” เพื่อดูงานของตัวเอง ถ้าเลือกผิดต้องออกแล้วเข้าใหม่`),
      h('div', { class: 'who' }, active().map(([id, p]) => h('button', {
        type: 'button', onclick: e => busy(e.currentTarget, async () => { try { await S.choosePerson(id); render(); remind(); } catch (x) { toast(why(x), null, true); } })
      }, face(id), p.n))),
      h('button', { type: 'button', class: 'link', onclick: () => S.logout().then(() => showAuth()) }, 'ออกจากบ้านนี้')), foot()));
  }

  // ---------- โครงหน้าหลัก ----------
  const NAV = [['mine', 'งานของฉัน'], ['all', 'งานทั้งหมด'], ['deal', 'ข้อตกลง'], ['home', 'บ้านนี้']];
  let shell;
  function ensureShell() {
    if (shell && shell.isConnected) return;
    const nav = h('nav', { class: 'nav glass', 'aria-label': 'เมนูหลัก' }, NAV.map(([k, l]) => h('button', { type: 'button', 'data-v': k, onclick: () => go(k) }, icon(k), h('span', {}, l))));
    shell = h('div', { class: 'shell' },
      h('header', { class: 'top' }, h('div', { class: 'house' }, h('img', { src: 'images/icon.svg', alt: '', width: 36, height: 36 }), h('strong', {}, S.house)),
        h('button', { type: 'button', class: 'round bell', onclick: openBell }, icon('bell'), h('b', {})),
        h('span', { class: 'meface' })),
      nav, h('main', { class: 'main' }), h('button', { type: 'button', class: 'fab', 'aria-label': 'เพิ่มงาน', onclick: () => openEditor() }, icon('plus'), h('span', {}, 'เพิ่มงาน')));
    root.replaceChildren(shell);
  }
  function go(v) {
    if (st.view === v) return;
    st.view = v; st.day = '';
    if (v === 'deal') loadContracts();
    if (v === 'home' && isHead()) loadDevices();
    render(true); scrollTo(0, 0);
  }
  // จำตำแหน่งการ์ดก่อนวาดใหม่ แล้วให้เลื่อนไปที่ใหม่ (FLIP) จึงเห็นว่างานย้ายไปไหน
  // ข้อมูลที่เข้ามาระหว่างนิ้วกดค้างอยู่ ต้องรอให้กดเสร็จก่อนค่อยวาดใหม่ ไม่งั้นปุ่มถูกเปลี่ยนตัวและการกดหายไป
  let held = false, waiting = false, holdTimer;
  // วาดทับตอนแอนิเมชันกำลังเล่น Chrome จะหาปุ่มไม่เจอชั่วขณะ จึงต้องรอให้จบก่อนเช่นกัน
  let calmAt = 0, calmTimer;
  const settle = ms => { calmAt = performance.now() + ms; };
  let frozen = [];
  const thaw = () => { frozen.forEach(a => { if (a.playState === 'paused') a.play(); }); frozen = []; };
  function release() { thaw(); held = false; clearTimeout(holdTimer); if (waiting) arrive(); }
  // ข้อมูลใหม่จากระบบ: วาดเมื่อไม่มีการกดและไม่มีแอนิเมชันค้างอยู่
  function arrive() {
    const left = calmAt - performance.now(), up = shell && shell.isConnected;
    if (up && (held || left > 0)) { waiting = true; clearTimeout(calmTimer); if (left > 0) calmTimer = setTimeout(() => { if (waiting && !held) arrive(); }, left + 20); return; }
    render();
  }
  let press = null, rescued = null; // จำแยกทีละการกด กดเร็วติดกันจะได้ไม่ปนกัน
  addEventListener('pointerdown', e => {
    clearTimeout(holdTimer); held = true; holdTimer = setTimeout(release, 3000);
    const on = t => t && t.closest ? t.closest('button, summary') : null;
    let b = on(e.target), moved = false;
    // แตะตอนการ์ดกำลังเลื่อน: หยุดการ์ดไว้ใต้นิ้วจนกว่าจะปล่อย (ถ้าหาปุ่มไม่เจอ ให้เข้าที่ก่อนแล้วดูใหม่)
    const running = shell && shell.isConnected ? shell.querySelector('.main').getAnimations({ subtree: true }).filter(a => a.effect.getComputedTiming().endTime !== Infinity) : [];
    if (running.length && b) { frozen = running; frozen.forEach(a => a.pause()); }
    else if (running.length) { running.forEach(a => a.cancel()); calmAt = 0; b = on(document.elementFromPoint(e.clientX, e.clientY)); moved = !!b; }
    press = { x: e.clientX, y: e.clientY, done: false, on: (e.pointerType === 'mouse' ? e.button === 0 : moved) ? b : null };
  }, true);
  addEventListener('pointercancel', release, true);
  addEventListener('pointerup', e => {
    clearTimeout(holdTimer); holdTimer = setTimeout(release, 350); // จอสัมผัสส่ง click ตามมาทีหลังเล็กน้อย
    const p = press, b = p && p.on;
    if (!b || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 12) return;
    // เมาส์/แทร็กแพดกดและปล่อยบนปุ่มเดียวกัน แต่เบราว์เซอร์ไม่ส่ง click (เช่นกดแรงบน Mac) ให้ถือว่ากด
    setTimeout(() => {
      const at = document.elementFromPoint(e.clientX, e.clientY);
      if (p.done || p !== press || !b.isConnected || b.disabled || !at || at.closest('button, summary') !== b) return;
      rescued = { b, t: Date.now() }; b.click();
    }, 60);
  }, true);
  addEventListener('click', e => {
    if (press && (!press.on || press.on.contains(e.target))) press.done = true;
    if (e.isTrusted && rescued && Date.now() - rescued.t < 400 && rescued.b.contains(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); rescued = null; return; }
    held = false; clearTimeout(holdTimer); setTimeout(release, 0);
  }, true);

  function render(pageChange) {
    waiting = false; calmAt = 0;
    ensureShell();
    shell.querySelector('.main').getAnimations({ subtree: true }).forEach(a => a.cancel());
    const main = shell.querySelector('.main'), before = new Map();
    const typing = document.activeElement && main.contains(document.activeElement) && document.activeElement.id;
    if (!pageChange) main.querySelectorAll('[data-id]').forEach(e => before.set(e.dataset.id, e.getBoundingClientRect()));
    shell.querySelectorAll('.nav button').forEach(b => b.dataset.v === st.view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    shell.querySelector('.meface').replaceChildren(face(me()), h('span', {}, nameOf(me())));
    const n = alerts().length, bell = shell.querySelector('.bell');
    bell.setAttribute('aria-label', n ? `แจ้งเตือน ${n} รายการ` : 'แจ้งเตือน'); bell.querySelector('b').textContent = n ? (n > 9 ? '9+' : n) : '';
    shell.querySelector('.fab').hidden = st.view !== 'mine' && st.view !== 'all';
    main.replaceChildren(...[{ mine: viewMine, all: viewAll, deal: viewDeal, home: viewHome }[st.view]()].flat());
    if (typing) { const f = document.getElementById(typing); if (f) f.focus(); }
    if (calm.matches) return;
    // ขยับเฉพาะหัวข้อ: ถ้าขยับทั้งหน้า Chrome จะหาปุ่มข้างในไม่เจอช่วงแรก กดแล้วไม่ติด
    if (pageChange) { const t = main.querySelector('h1'); if (t) t.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' }); return; }
    if (!before.size) return;
    // อ่านตำแหน่งให้ครบก่อนแล้วค่อยเริ่มขยับ และขยับเฉพาะที่มองเห็น
    const seen = r => r && r.bottom > -80 && r.top < innerHeight + 80;
    const after = [...main.querySelectorAll('[data-id]')].map(e => [e, before.get(e.dataset.id), e.getBoundingClientRect()]);
    after.forEach(([e, a, b]) => {
      if (!seen(a) && !seen(b)) return;
      if (!a || Math.abs(a.left - b.left) + Math.abs(a.top - b.top) > 2) settle(a ? 220 : 160);
      if (!a) e.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' });
      else if (Math.abs(a.left - b.left) + Math.abs(a.top - b.top) > 2)
        e.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.9,.25,1)' });
    });
  }

  const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.time || '99').localeCompare(b.time || '99') || (a.priority < b.priority ? 1 : -1) || a.createdAt - b.createdAt;
  // เก็บการ์ดที่วาดแล้วไว้ใช้ซ้ำ วาดใหม่เฉพาะงานที่เปลี่ยน
  const rows = new Map(); let ver = 0;
  function row(t, showWhoFor) {
    const key = t.id + (showWhoFor ? '+' : ''), sig = [ver, t.updatedAt, t.status, t.doneAt, dueText(t), isLate(t), st.just === t.id].join('|'), had = rows.get(key);
    if (had && had.sig === sig) return had.el;
    const el = drawRow(t, showWhoFor); rows.set(key, { sig, el }); return el;
  }
  // แสดงทีละชุด และส่วนที่พับไว้จะยังไม่วาดจนกว่าจะเปิด
  const STEP = 30;
  function many(key, list, who) {
    const n = st.more[key] || STEP;
    return [list.slice(0, n).map(t => row(t, who)), list.length > n && h('button', { type: 'button', class: 'ghost more', onclick: () => { st.more[key] = n + STEP; render(); } }, `ดูอีก ${Math.min(STEP, list.length - n)} งาน`)];
  }
  function folded(key, label, list, who) {
    return h('details', { class: 'group', open: !!st.open[key], ontoggle: e => { if (e.target.open !== !!st.open[key]) { st.open[key] = e.target.open; render(); } } }, h('summary', {}, label), st.open[key] && many(key, list, who));
  }
  function drawRow(t, showWhoFor) {
    const done = t.status === 'done';
    const edit = canEdit(t) && t.status !== 'cancelled';
    return h('article', { class: `task s-${t.status}` + (edit ? ' can-edit' : '') + (st.just === t.id && done ? ' just' : ''), 'data-id': t.id },
      h('button', { type: 'button', class: 'tick', disabled: !canMove(t), 'aria-pressed': String(done), 'aria-label': done ? `เปิดงาน ${t.text} อีกครั้ง` : `ทำเครื่องหมายว่า ${t.text} เสร็จแล้ว`, onclick: () => move(t, done ? 'todo' : 'done') }, icon('mine')),
      h('button', { type: 'button', class: 'body', onclick: () => openTask(t.id) },
        h('span', { class: 'name' }, t.text),
        h('span', { class: 'meta' },
          t.due && !done && t.status !== 'cancelled' ? h('span', { class: 'due' + (isLate(t) ? ' late' : gap(t.due) <= 1 ? ' soon' : '') }, icon('clock'), dueText(t)) : null,
          done && h('span', {}, `เสร็จ ${stamp(t.doneAt)}`),
          t.priority === 'urgent' && !done && h('span', { class: 'urgent' }, 'ด่วน'), t.status === 'doing' && h('span', { class: 'doing' }, 'กำลังทำ'), t.status === 'cancelled' && h('span', {}, 'ยกเลิกแล้ว'),
          t.pics > 0 && h('span', { 'aria-label': `มีไฟล์แนบ ${t.pics} ไฟล์` }, icon('photo'), t.pics),
          t.place && h('span', { class: 'place' }, icon('pin'), t.place))),
      edit && h('button', { type: 'button', class: 'pen', 'aria-label': 'แก้ไข ' + t.text, onclick: () => openEditor(st.tasks.find(x => x.id === t.id) || t) }, icon('pen')),
      showWhoFor && h('span', { class: 'faces', role: 'img', 'aria-label': 'ผู้รับผิดชอบ ' + (t.assignees.map(nameOf).join(', ') || 'ไม่มี') }, t.assignees.slice(0, 3).map(face), t.assignees.length > 3 && h('small', {}, '+' + (t.assignees.length - 3))));
  }
  async function move(t, to, quiet) {
    const from = t.status;
    st.just = to === 'done' ? t.id : ''; setTimeout(() => { st.just = ''; }, 700);
    try {
      await S.setStatus(t.id, to);
      if (!quiet) toast({ done: 'เสร็จไปอีกหนึ่งงาน', doing: 'เริ่มทำแล้ว', todo: 'ย้ายกลับไปรอทำ', cancelled: 'ยกเลิกงานแล้ว' }[to], { label: 'เลิกทำ', run: () => move({ ...t, status: to }, from, true) });
    } catch (e) { toast(why(e), null, true); }
  }
  const group = (title, list, cls, who) => list.length ? h('section', { class: 'group ' + (cls || '') }, h('h2', {}, title, h('small', {}, list.length)), many(title, list, who)) : null;
  const empty = (a, b, btn) => h('div', { class: 'empty glass' }, h('strong', {}, a), h('p', {}, b), btn);
  const loading = () => h('div', { class: 'skel', 'aria-label': 'กำลังโหลด' }, h('i'), h('i'), h('i'));

  function viewMine() {
    if (!st.tasks) return loading();
    const mine = st.tasks.filter(t => t.assignees.includes(me()) && t.status !== 'cancelled'), open = mine.filter(t => t.status !== 'done').sort(byDue);
    const today = iso(day(0));
    const week = h('div', { class: 'week glass', role: 'group', 'aria-label': '7 วันข้างหน้า' }, [0, 1, 2, 3, 4, 5, 6].map(n => {
      const d = day(n), k = iso(d), c = open.filter(t => t.due === k).length;
      return h('button', { type: 'button', 'aria-pressed': String(st.day === k), 'aria-label': `${d.toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' })} ${c} งาน`, onclick: () => { st.day = st.day === k ? '' : k; render(); } },
        h('small', {}, n ? WD[d.getDay()] : 'วันนี้'), h('b', {}, d.getDate()), h('span', { class: 'dots' }, Array.from({ length: Math.min(c, 3) }, () => h('i'))));
    }));
    const left = open.filter(t => t.due && t.due <= today).length;
    const headl = h('div', { class: 'title' }, h('h1', {}, left ? `วันนี้มี ${left} งานรอคุณ` : open.length ? 'วันนี้ไม่มีงานค้าง' : 'เคลียร์หมดแล้ว'));
    if (st.day) {
      const l = open.filter(t => t.due === st.day);
      return [headl, week, l.length ? group(dueText({ due: st.day }), l) : empty('วันนั้นยังว่าง', 'ไม่มีงานครบกำหนดในวันที่เลือก')];
    }
    const late = open.filter(isLate), rest = open.filter(t => !isLate(t));
    const done = mine.filter(t => t.status === 'done').sort((a, b) => b.doneAt - a.doneAt);
    return [headl, week,
      group('เลยกำหนด', late, 'late'), group('วันนี้', rest.filter(t => t.due === today)),
      group('ใน 3 วันนี้', rest.filter(t => t.due > today && gap(t.due) <= 3)), group('หลังจากนั้น', rest.filter(t => t.due && gap(t.due) > 3)), group('ไม่มีกำหนด', rest.filter(t => !t.due)),
      !open.length && empty('ยังไม่มีงานถึงคุณ', 'เพิ่มงานให้ตัวเองหรือคนอื่นได้จากปุ่มเพิ่มงาน'),
      done.length ? folded('mydone', `เสร็จแล้ว ${done.length}`, done) : null].filter(Boolean);
  }

  function viewAll() {
    if (!st.tasks) return loading();
    const list = st.tasks.filter(t => !st.who || t.assignees.includes(st.who));
    const col = k => list.filter(t => t.status === k).sort(k === 'done' ? (a, b) => b.doneAt - a.doneAt : byDue);
    const cols = ['todo', 'doing', 'done'], off = col('cancelled');
    return [h('div', { class: 'title' }, h('h1', {}, 'งานทั้งหมด'),
      h('select', { id: 'who', 'aria-label': 'กรองตามคน', onchange: e => { st.who = e.target.value; render(); } }, h('option', { value: '' }, 'ทุกคน'), Object.entries(st.people).filter(([id, p]) => !p.off || st.tasks.some(t => t.assignees.includes(id))).map(([id, p]) => h('option', { value: id, selected: st.who === id }, p.n)))),
    h('div', { class: 'seg cols-tab', role: 'group', 'aria-label': 'เลือกสถานะ' }, cols.map(k => h('button', { type: 'button', 'aria-pressed': String(st.col === k), onclick: () => { st.col = k; render(); } }, `${STATUS[k]} ${col(k).length}`))),
    h('div', { class: 'board' }, cols.filter(k => wide.matches || st.col === k).map(k => { const l = col(k); return h('section', { class: `col c-${k}` + (st.col === k ? ' on' : '') }, h('h2', {}, STATUS[k], h('small', {}, l.length)), l.length ? many(k, l, true) : h('p', { class: 'none' }, k === 'todo' ? 'ไม่มีงานรอทำ' : k === 'doing' ? 'ยังไม่มีใครเริ่มงาน' : 'ยังไม่มีงานที่เสร็จ')); })),
    off.length ? folded('off', `งานที่ยกเลิก ${off.length}`, off, true) : null].filter(Boolean);
  }

  // ---------- หน้าต่าง ----------
  const closeAll = () => document.querySelectorAll('dialog').forEach(d => d.close());
  // มือถือไม่เด้งคีย์บอร์ดเอง และไม่มีกรอบสีวาบตอนเปิดหน้าต่าง
  const mouse = matchMedia('(hover: hover) and (pointer: fine)');
  const aim = el => { if (mouse.matches) el.focus(); };
  function sheet(title, ...kids) {
    const d = h('dialog', { class: 'sheet', 'aria-label': title, tabindex: '-1', autofocus: true }, h('div', { class: 'sheet-top' }, h('h2', {}, title), h('button', { type: 'button', class: 'round', 'aria-label': 'ปิด', onclick: () => d.close() }, icon('close'))), ...kids);
    d.addEventListener('close', () => d.remove());
    // แตะนอกกล่องเพื่อปิดได้ ยกเว้นกรอกข้อมูลไปแล้ว จะได้ไม่หายโดยไม่ตั้งใจ
    let dirty = false; d.addEventListener('input', () => { dirty = true; });
    let down = null; d.addEventListener('pointerdown', e => { down = e.target; });
    d.addEventListener('click', e => { if (e.target === d && down === d && !dirty) d.close(); });
    document.body.append(d); d.showModal(); return d;
  }
  function ask(title, text, yes) {
    return new Promise(res => {
      const d = sheet(title, h('p', { class: 'sub' }, text), h('div', { class: 'acts' }, h('button', { type: 'button', class: 'ghost', onclick: () => d.close() }, 'กลับ'), h('button', { type: 'button', class: 'danger', onclick: () => { res(true); d.close(); } }, yes)));
      d.addEventListener('close', () => res(false));
    });
  }

  // ---------- รูปของงาน ----------
  const media = (p, big) => p.fileType === 'video' ? h('video', { src: p.fileData, controls: big, playsinline: true, preload: 'metadata' }) : h('img', { src: p.fileData, alt: 'รูปของงาน', decoding: 'async' });
  const viewPic = p => sheet(p.fileType === 'video' ? 'วิดีโอ' : 'รูป', h('div', { class: 'big' }, media(p, true)));
  function picsInput(t, PICS = 4, max = 450000, changed = () => {}) {
    let keep = [], add = [], drop = [], waiting = t && t.pics > 0, working = 0;
    const list = h('div', { class: 'thumbs' }), err = h('p', { class: 'err', role: 'alert' });
    const input = h('input', { type: 'file', accept: 'image/*,video/*', multiple: true, 'aria-label': 'เพิ่มรูปหรือวิดีโอ' });
    const btn = h('label', { class: 'tool' }, input, icon('photo'), 'เพิ่มรูป');
    const thumb = (p, off) => h('div', { class: 'thumb' }, media(p), h('button', { type: 'button', 'aria-label': 'เอารูปนี้ออก', onclick: () => { off(); err.textContent = ''; draw(); } }, icon('close')));
    function draw() {
      const n = keep.length + add.length;
      btn.classList.toggle('off', waiting || n + working >= PICS); input.disabled = waiting || n + working >= PICS;
      list.replaceChildren(...keep.map(p => thumb(p, () => { keep = keep.filter(x => x !== p); drop.push(p.id); })), ...add.map(p => thumb(p, () => { add = add.filter(x => x !== p); })),
        ...Array.from({ length: working + (waiting ? t.pics : 0) }, () => h('div', { class: 'thumb wait', 'aria-label': 'กำลังเตรียมรูป' })));
      list.hidden = !list.children.length;
      changed();
    }
    input.addEventListener('change', async () => {
      const files = [...input.files], room = PICS - keep.length - add.length; input.value = '';
      err.textContent = files.length > room ? `แนบได้สูงสุด ${PICS} ไฟล์` : '';
      const take = files.slice(0, room); working = take.length; draw();
      for (const f of take) { try { add.push(await attach(f, max)); } catch (m) { err.textContent = typeof m === 'string' ? m : 'เปิดไฟล์นี้ไม่ได้'; } working--; draw(); }
    });
    if (waiting) S.taskPics(t.id).then(l => { keep = l.filter(safeData); }, e => { err.textContent = why(e); }).then(() => { waiting = false; draw(); });
    draw();
    return {
      btn, el: h('div', { class: 'pics' }, list, err),
      fail: m => { err.textContent = m; err.scrollIntoView({ block: 'center' }); },
      busy: () => working > 0 || waiting,
      get: () => add.length || drop.length ? { add, drop, n: keep.length + add.length } : null
    };
  }

  function openEditor(t) {
    let shown = false;
    const pics = picsInput(t, 4, 450000, () => refresh());
    const text = field('ต้องทำอะไร', h('input', { type: 'text', maxlength: 200, placeholder: 'เช่น ซื้อของเข้าบ้าน', value: t ? t.text : '' }));
    const due = field('วันที่', h('input', { type: 'date', value: t ? t.due : '' })), time = field('เวลา', h('input', { type: 'time', value: t ? t.time : '' }));
    const place = field('สถานที่', h('input', { type: 'text', maxlength: 200, value: t ? t.place : '' }));
    const note = field('รายละเอียด', h('textarea', { rows: 3, maxlength: 4000, value: t ? t.note : '' }));
    const ids = active().map(([id]) => id).concat(t ? t.assignees.filter(id => !st.people[id] || st.people[id].off) : []);
    const picks = h('div', { class: 'picks' }, ids.map(id => h('label', {}, h('input', { type: 'checkbox', value: id, checked: t ? t.assignees.includes(id) : false }), face(id), nameOf(id))));
    const perr = h('p', { class: 'err' }); picks.addEventListener('change', () => { perr.textContent = ''; });
    const urgent = h('input', { type: 'checkbox', checked: t && t.priority === 'urgent' });
    // ช่องที่ไม่บังคับซ่อนไว้หลังปุ่ม กล่องจึงสั้นพอดีกับงานทั่วไป
    const extra = (f, ic, label) => {
      f.hidden = !f.input.value;
      const b = h('button', { type: 'button', class: 'tool', hidden: !f.hidden, onclick: () => { f.hidden = false; b.hidden = true; f.input.focus(); } }, icon(ic), label); return b;
    };
    const tools = h('div', { class: 'tools' }, pics.btn, extra(place, 'pin', 'สถานที่'), extra(note, 'deal', 'รายละเอียด'), h('label', { class: 'tool urgent-tool' }, urgent, icon('flag'), 'งานด่วน'));
    const save = h('button', { class: 'primary', type: 'submit', hidden: !!t }, t ? 'บันทึก' : 'เพิ่มงาน');
    const read = () => ({ text: text.input.value.trim(), due: due.input.value, time: time.input.value, place: place.input.value.trim(), note: note.input.value.trim(), priority: urgent.checked ? 'urgent' : 'normal', assignees: [...picks.querySelectorAll('input:checked')].map(i => i.value) });
    const same = (k, a, b) => k === 'assignees' ? [...a].sort().join() === [...b].sort().join() : a === b;
    // ส่งเฉพาะช่องที่แก้ จะได้ไม่ทับสิ่งที่คนอื่นเพิ่งแก้ในช่องอื่น
    const diff = () => { const f = read(); if (t) for (const k of Object.keys(f)) if (same(k, f[k], t[k])) delete f[k]; return f; };
    // แก้แล้วเปลี่ยนกลับเหมือนเดิม = ไม่มีอะไรต้องบันทึก
    function refresh() { if (t && shown) save.hidden = !(Object.keys(diff()).length || pics.get()); }
    const d = sheet(t ? 'แก้ไขงาน' : 'งานใหม่', h('form', {
      novalidate: true, onsubmit: e => {
        e.preventDefault();
        let f = read();
        if (!f.text) return text.fail('บอกสั้น ๆ ว่าต้องทำอะไร');
        if (!f.assignees.length) { perr.textContent = 'เลือกอย่างน้อย 1 คน'; picks.querySelector('input').focus(); return; }
        if (f.time && !f.due) return due.fail('เลือกวันที่ก่อนตั้งเวลา');
        if (pics.busy()) return pics.fail('กำลังเตรียมรูป รอสักครู่แล้วกดอีกครั้ง');
        const p = pics.get();
        f = diff();
        if (t && !p && !Object.keys(f).length) return d.close();
        if (p) f.pics = p.n;
        busy(save, async () => { try { if (t) await S.editTask(t.id, f, p); else await S.addTask(f, nameOf(me()), p); d.close(); toast(t ? 'บันทึกแล้ว' : 'เพิ่มงานแล้ว'); } catch (x) { if (x.code === 'pics-denied') pics.fail(why(x)); else toast(why(x), null, true); } });
      }
    }, text, h('fieldset', {}, h('legend', {}, 'ใครทำ'), picks, perr), h('div', { class: 'two' }, due, time), place, note, pics.el, tools, h('div', { class: 'end' }, t && h('button', { type: 'button', class: 'ghost', onclick: () => d.close() }, 'ยกเลิก'), save)));
    shown = true; d.addEventListener('input', refresh);
    if (!t) aim(text.input);
  }

  function openTask(id) {
    const t = st.tasks.find(x => x.id === id); if (!t) return;
    const log = h('ol', { class: 'log' }, h('li', {}, 'กำลังโหลดประวัติ'));
    const shots = t.pics > 0 && h('div', { class: 'thumbs' }, Array.from({ length: t.pics }, () => h('div', { class: 'thumb wait' })));
    if (shots) S.taskPics(id).then(l => shots.replaceChildren(...l.filter(safeData).map(p => h('button', { type: 'button', class: 'thumb', 'aria-label': 'ดูขนาดใหญ่', onclick: () => viewPic(p) }, media(p)))), e => shots.replaceChildren(h('p', { class: 'err' }, why(e))));
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'สถานะงาน' }, ['todo', 'doing', 'done'].map(k => h('button', { type: 'button', disabled: !canMove(t), 'aria-pressed': String(t.status === k), onclick: () => { d.close(); if (t.status !== k) move(t, k); } }, STATUS[k])));
    const d = sheet(t.text, t.status !== 'cancelled' ? seg : h('p', { class: 'notice show' }, 'งานนี้ถูกยกเลิกแล้ว'),
      h('dl', {}, t.due && [h('dt', {}, 'กำหนด'), h('dd', {}, dueText(t))], h('dt', {}, 'ใครทำ'), h('dd', {}, t.assignees.map(nameOf).join(', ') || 'ยังไม่มีคนรับ'), h('dt', {}, 'มอบหมายโดย'), h('dd', {}, t.byId ? nameOf(t.byId) : t.by),
        t.place && [h('dt', {}, 'สถานที่'), h('dd', {}, t.place)], t.note && [h('dt', {}, 'รายละเอียด'), h('dd', { class: 'pre' }, t.note)]), shots,
      h('div', { class: 'acts' }, t.due && t.status !== 'cancelled' && h('button', { type: 'button', class: 'ghost', onclick: () => ics(t) }, 'ใส่ปฏิทิน'),
        canEdit(t) && t.status !== 'cancelled' && h('button', { type: 'button', class: 'ghost', onclick: () => { d.close(); openEditor(st.tasks.find(x => x.id === id) || t); } }, 'แก้ไขงาน'),
        canEdit(t) && (t.status === 'cancelled' ? h('button', { type: 'button', class: 'ghost', onclick: () => { d.close(); move(t, 'todo', true); } }, 'นำกลับมา')
          : h('button', { type: 'button', class: 'ghost red', onclick: () => { d.close(); move(t, 'cancelled'); } }, 'ยกเลิกงาน'))),
      h('h3', {}, 'ประวัติ'), log);
    const W = { create: 'สร้างงาน', edit: 'แก้ไขรายละเอียด', todo: 'ย้ายไปรอทำ', doing: 'เริ่มทำ', done: 'ทำเสร็จ', cancelled: 'ยกเลิกงาน' };
    S.history(id).then(l => log.replaceChildren(...l.map(x => h('li', {}, h('span', {}, `${nameOf(x.who)} ${W[x.what]}`), h('time', {}, stamp(x.at)))),
      ...(id.startsWith('old-') ? [h('li', {}, h('span', {}, 'ย้ายมาจากระบบเดิม'), h('time', {}, stamp(t.createdAt)))] : [])))
      .catch(e => log.replaceChildren(h('li', {}, why(e))));
  }

  // ไฟล์ปฏิทิน: โทรศัพท์เตือนให้เองแม้ปิดเว็บ
  function ics(t) {
    const esc = s => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n'), dt = t.due.replace(/-/g, '');
    const next = new Date(t.due + 'T00:00:00'); next.setDate(next.getDate() + 1);
    const fold = l => { const o = []; let cur = '', n = 0; for (const c of l) { const b = new TextEncoder().encode(c).length; if (n + b > 73) { o.push(cur); cur = ' '; n = 1; } cur += c; n += b; } o.push(cur); return o.join('\r\n'); };
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Just Studio//MateManage//TH', 'BEGIN:VEVENT', `UID:${t.id}@matemanage`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
      ...(t.time ? [`DTSTART:${dt}T${t.time.replace(':', '')}00`, 'DURATION:PT30M'] : [`DTSTART;VALUE=DATE:${dt}`, `DTEND;VALUE=DATE:${iso(next).replace(/-/g, '')}`]),
      `SUMMARY:${esc(t.text)}`, t.place && `LOCATION:${esc(t.place)}`, t.note && `DESCRIPTION:${esc(t.note)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(t.text)}`, t.time ? 'TRIGGER:-PT30M' : 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean);
    const u = URL.createObjectURL(new Blob([lines.map(fold).join('\r\n') + '\r\n'], { type: 'text/calendar' }));
    h('a', { href: u, download: 'matemanage.ics' }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    toast('เปิดไฟล์ที่ดาวน์โหลดเพื่อเพิ่มลงปฏิทิน');
  }

  // ---------- แจ้งเตือน ----------
  function alerts() { return (st.tasks || []).filter(t => t.assignees.includes(me()) && (t.status === 'todo' || t.status === 'doing') && t.due && gap(t.due) <= 1).sort(byDue); }
  const canNotify = 'Notification' in window;
  function openBell() {
    const l = alerts();
    const d = sheet('แจ้งเตือน', l.length ? l.map(t => h('button', { type: 'button', class: 'alert' + (isLate(t) ? ' late' : ''), onclick: () => { d.close(); openTask(t.id); } }, h('strong', {}, t.text), h('span', {}, dueText(t)))) : h('p', { class: 'sub' }, 'ไม่มีงานใกล้ถึงกำหนดในวันนี้และพรุ่งนี้'),
      canNotify && Notification.permission === 'default' && h('button', { type: 'button', class: 'ghost wide', onclick: async () => { const r = await Notification.requestPermission(); d.close(); toast(r === 'granted' ? 'เปิดแจ้งเตือนแล้ว' : 'ยังไม่ได้เปิดแจ้งเตือน'); remind(); } }, 'เปิดแจ้งเตือนบนเครื่องนี้'),
      canNotify && Notification.permission === 'denied' && h('p', { class: 'hint' }, 'เบราว์เซอร์นี้ปิดการแจ้งเตือนไว้ เปิดได้ในการตั้งค่าของเบราว์เซอร์'),
      h('p', { class: 'hint' }, 'ระบบเตือนเมื่อเปิด MateManage ค้างไว้ ถ้าอยากให้เตือนแม้ปิดเว็บ เปิดงานแล้วกด “ใส่ปฏิทิน”'));
  }
  async function remind() {
    if (!canNotify || Notification.permission !== 'granted') return;
    let seen = {}; try { seen = JSON.parse(localStorage.getItem('mm.seen') || '{}'); } catch (e) {}
    const keep = {};
    for (const t of alerts()) {
      const mins = (parse(t.due, t.time) - Date.now()) / 6e4;
      const step = mins < 0 ? 'late' : t.time && mins <= 60 ? 'hour' : gap(t.due) === 0 ? 'today' : 'tomorrow', k = `${t.id}|${t.due}${t.time}|${step}`;
      keep[k] = 1; if (seen[k]) continue;
      try { const reg = await navigator.serviceWorker.ready; await reg.showNotification(t.text, { body: dueText(t), tag: t.id, icon: 'images/icon.svg' }); }
      catch (e) { delete keep[k]; }
    }
    try { localStorage.setItem('mm.seen', JSON.stringify(keep)); } catch (e) {}
  }
  if ('serviceWorker' in navigator) addEventListener('load', () => setTimeout(() => navigator.serviceWorker.register('sw.js').catch(() => {}), 1500));
  setInterval(() => { if (shell && shell.isConnected && S.person && st.tasks) { remind(); if (!document.querySelector('dialog') && (st.view === 'mine' || st.view === 'all') && !document.hidden && document.activeElement.tagName !== 'SELECT') arrive(); } }, 60000);

  // ---------- ข้อตกลง ----------
  function loadContracts() {
    if (st.watching) return; st.watching = true;
    S.watchContracts(c => { st.contracts = c; if (st.view === 'deal') arrive(); }, e => { st.watching = false; st.contracts = st.contracts || []; toast(why(e), null, true); if (st.view === 'deal') render(); });
  }
  const safeData = c => typeof c.fileData === 'string' && /^data:(image\/(png|jpe?g|webp|gif|heic|heif|avif|bmp)|video\/[\w.+-]+);base64,/i.test(c.fileData);
  function viewDeal() {
    const head = h('div', { class: 'title' }, h('h1', {}, 'ข้อตกลง'), h('button', { type: 'button', class: 'primary small', onclick: openDeal }, icon('plus'), 'เพิ่มข้อตกลง'));
    if (!st.contracts) return [head, loading()];
    const card = c => h('article', { class: 'deal glass', 'data-id': c.id }, h('h2', {}, c.title), c.desc && h('p', { class: 'pre' }, c.desc),
      safeData(c) && (c.fileType === 'video' ? h('video', { src: c.fileData, controls: true, playsinline: true, preload: 'metadata' }) : h('img', { src: c.fileData, alt: 'ไฟล์แนบของ ' + c.title, decoding: 'async' })),
      h('div', { class: 'deal-foot' }, h('span', {}, `${c.by ? c.by + ' ' : ''}${stamp(c.createdAt)}`),
        isHead() && h('button', { type: 'button', class: 'link', onclick: async () => { try { await S.hideContract(c.id, !c.hidden); toast(c.hidden ? 'นำกลับมาแล้ว' : 'ซ่อนข้อตกลงแล้ว'); } catch (e) { toast(why(e), null, true); } } }, c.hidden ? 'นำกลับมา' : 'ซ่อน')));
    const show = st.contracts.filter(c => !c.hidden), hid = st.contracts.filter(c => c.hidden);
    return [head, show.length ? h('div', { class: 'deals' }, show.map(card)) : empty('ยังไม่มีข้อตกลง', 'เก็บกติกาในบ้านหรือสัญญาไว้ที่นี่ ทุกคนจะเปิดดูได้ตรงกัน'),
      isHead() && hid.length ? h('details', { class: 'group' }, h('summary', {}, `ที่ซ่อนไว้ ${hid.length}`), h('div', { class: 'deals' }, hid.map(card))) : null].filter(Boolean);
  }
  const readUrl = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
  const MAX = 900000;
  async function attach(f, max = MAX) {
    if (f.type.startsWith('video/')) { const u = await readUrl(f); if (u.length > MAX) throw 'วิดีโอใหญ่เกินไป แนบได้ไม่เกินราว 650 KB'; return { fileData: u, fileType: 'video' }; }
    if (!f.type.startsWith('image/')) throw 'แนบได้เฉพาะรูปหรือวิดีโอ';
    const img = new Image(); img.src = await readUrl(f);
    try { await img.decode(); } catch (e) { throw 'เปิดรูปนี้ไม่ได้ ลองใช้ไฟล์ JPG หรือ PNG'; }
    for (const [side, q] of [[1800, .85], [1400, .8], [1100, .72], [800, .65]]) {
      const k = Math.min(1, side / Math.max(img.width, img.height)), c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) }), x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      const u = c.toDataURL('image/jpeg', q); if (u.length <= max) return { fileData: u, fileType: 'image' };
    }
    throw 'รูปใหญ่เกินไป';
  }
  function openDeal() {
    const title = field('หัวข้อ', h('input', { type: 'text', maxlength: 200, placeholder: 'เช่น เวรล้างจาน' })), desc = field('รายละเอียด', h('textarea', { rows: 5, maxlength: 10000 }));
    const file = picsInput(null, 1, MAX);
    const save = h('button', { class: 'primary', type: 'submit' }, 'บันทึกข้อตกลง');
    const d = sheet('ข้อตกลงใหม่', h('p', { class: 'sub' }, 'บันทึกแล้วแก้เนื้อหาไม่ได้ เพื่อให้ทุกคนอ้างอิงข้อความเดียวกัน'), h('form', {
      novalidate: true, onsubmit: e => {
        e.preventDefault(); if (!title.input.value.trim()) return title.fail('ใส่หัวข้อก่อน'); if (!desc.input.value.trim()) return desc.fail('ใส่รายละเอียดก่อน');
        if (file.busy()) return file.fail('กำลังเตรียมรูป รอสักครู่แล้วกดอีกครั้ง');
        const p = file.get();
        busy(save, async () => {
          try {
            await S.addContract({ title: title.input.value.trim(), desc: desc.input.value.trim(), ...(p && p.add[0]) }, nameOf(me())); d.close(); toast('บันทึกข้อตกลงแล้ว');
          } catch (x) { toast(why(x), null, true); }
        });
      }
    }, title, desc, file.el, h('div', { class: 'tools' }, file.btn), save));
    aim(title.input);
  }

  // ---------- บ้านนี้ ----------
  async function loadDevices() { try { st.devices = await S.devices(); } catch (e) { st.devices = []; } if (st.view === 'home') arrive(); }
  async function savePeople(p, msg) { try { await S.savePeople(p); toast(msg); return true; } catch (e) { toast(why(e), null, true); } }
  function openPerson(id) {
    const f = field('ชื่อ', h('input', { type: 'text', maxlength: 60, value: id ? nameOf(id) : '' })), save = h('button', { class: 'primary', type: 'submit' }, id ? 'บันทึก' : 'เพิ่มสมาชิก');
    const d = sheet(id ? 'แก้ชื่อสมาชิก' : 'สมาชิกใหม่', h('form', {
      novalidate: true, onsubmit: e => {
        e.preventDefault(); const n = f.input.value.trim(); if (!n) return f.fail('ใส่ชื่อก่อน'); if (id && n === nameOf(id)) return d.close();
        if (Object.entries(st.people).some(([k, p]) => k !== id && !p.off && p.n === n)) return f.fail('มีชื่อนี้แล้ว');
        busy(save, async () => { if (await savePeople({ ...st.people, [id || S.newId()]: { n, off: false } }, id ? 'แก้ชื่อแล้ว' : 'เพิ่มสมาชิกแล้ว')) d.close(); });
      }
    }, f, save)); aim(f.input);
  }
  function openCodes() {
    const a = field('Mate Code ใหม่', secret({}), 'เว้นว่างไว้ถ้าไม่เปลี่ยน'), b = field('รหัสหัวหน้าใหม่', secret({}), 'เว้นว่างไว้ถ้าไม่เปลี่ยน'), save = h('button', { class: 'primary', type: 'submit' }, 'เปลี่ยนรหัส');
    const d = sheet('เปลี่ยนรหัส', h('p', { class: 'sub' }, 'ทุกเครื่องยกเว้นเครื่องนี้จะออกจากระบบ และต้องเข้าใหม่ด้วยรหัสใหม่'), h('form', {
      novalidate: true, onsubmit: e => {
        e.preventDefault(); const x = a.input.value.trim(), y = b.input.value.trim(); if (!x && !y) return a.fail('ใส่รหัสใหม่อย่างน้อยหนึ่งช่อง');
        let m = x && badCode(x, S.house); if (m) return a.fail(m); m = y && (badCode(y, S.house) || (x === y && ERR['same-code']())); if (m) return b.fail(m);
        busy(save, async () => { try { await S.changeCodes(x, y); d.close(); toast('เปลี่ยนรหัสแล้ว'); loadDevices(); } catch (z) { z.code === 'same-code' ? b.fail(why(z)) : toast(why(z), null, true); } });
      }
    }, a, b, save)); aim(a.input);
  }
  function viewHome() {
    const off = Object.entries(st.people).filter(([, p]) => p.off), H = isHead();
    const person = ([id, p]) => h('li', { 'data-id': 'p' + id }, face(id), h('span', {}, p.n, id === me() && h('small', {}, ' (คุณเอง)')), H && h('span', { class: 'li-acts' },
      !p.off && h('button', { type: 'button', class: 'link', 'aria-label': 'แก้ชื่อ ' + p.n, onclick: () => openPerson(id) }, 'แก้ชื่อ'),
      id !== me() && h('button', { type: 'button', class: 'link', 'aria-label': (p.off ? 'นำกลับมา ' : 'เอาออก ') + p.n, onclick: async () => {
        if (p.off || await ask(`เอา ${p.n} ออก`, 'ชื่อนี้จะรับงานใหม่ไม่ได้ งานเดิมและประวัติยังอยู่ครบ ถ้าไม่อยากให้เข้าระบบได้อีก ให้เปลี่ยน Mate Code ด้วย', 'เอาออก')) savePeople({ ...st.people, [id]: { n: p.n, off: !p.off } }, p.off ? 'นำกลับมาแล้ว' : 'เอาออกแล้ว');
      } }, p.off ? 'นำกลับมา' : 'เอาออก')));
    return [h('div', { class: 'title' }, h('h1', {}, S.house)),
      h('section', { class: 'panel glass' }, h('div', { class: 'panel-top' }, h('h2', {}, 'สมาชิก'), H && h('button', { type: 'button', class: 'ghost', onclick: () => openPerson() }, 'เพิ่มสมาชิก')), h('ul', { class: 'list' }, active().map(person)),
        off.length ? h('details', {}, h('summary', {}, `เอาออกแล้ว ${off.length}`), h('ul', { class: 'list' }, off.map(person))) : null),
      H && h('section', { class: 'panel glass' }, h('div', { class: 'panel-top' }, h('h2', {}, 'เครื่องที่เข้าอยู่'), h('button', { type: 'button', class: 'ghost', onclick: openCodes }, 'เปลี่ยนรหัส')),
        !st.devices ? loading() : h('ul', { class: 'list' }, st.devices.map(x => h('li', { 'data-id': 'd' + x.id }, h('span', {}, x.device, h('small', {}, ` ${x.person ? nameOf(x.person) : 'ยังไม่เลือกชื่อ'}, ${x.role === 'head' ? 'หัวหน้า' : 'สมาชิก'}, เข้าเมื่อ ${stamp(x.at)}`)),
          x.mine ? h('small', {}, 'เครื่องนี้') : h('button', { type: 'button', class: 'link', onclick: async () => { if (await ask('นำเครื่องนี้ออก', 'เครื่องนี้จะออกจากระบบทันที แต่ยังเข้าใหม่ได้ถ้ารู้รหัส', 'นำออก')) { try { await S.removeDevice(x.id); toast('นำออกแล้ว'); } catch (e) { toast(why(e), null, true); } loadDevices(); } } }, 'นำออก'))))),
      h('section', { class: 'panel glass' }, h('h2', {}, 'บัญชีของคุณ'), h('p', { class: 'sub' }, `คุณเข้าในชื่อ ${nameOf(me())} สิทธิ์${H ? 'หัวหน้า' : 'สมาชิก'}` + (H ? '' : ' ถ้าคุณดูแลบ้านนี้ ให้ออกแล้วเข้าใหม่ด้วยรหัสหัวหน้า')),
        h('button', { type: 'button', class: 'ghost red', onclick: async () => { if (await ask('ออกจากระบบ', 'งานทั้งหมดยังอยู่ เข้าใหม่ได้ด้วยชื่อบ้านและรหัส', 'ออกจากระบบ')) { await S.logout(); showAuth(); } } }, 'ออกจากระบบ')), foot()].filter(Boolean);
  }

  wide.addEventListener('change', () => { if (shell && shell.isConnected && st.view === 'all') render(); });

  // ---------- เริ่มต้น ----------
  async function boot() {
    const name = S.remembered();
    if (name) root.replaceChildren(h('div', { class: 'shell' }, h('header', { class: 'top' }, h('div', { class: 'house' }, h('img', { src: 'images/icon.svg', alt: '', width: 36, height: 36 }), h('strong', {}, name))), h('main', { class: 'main' }, loading())));
    try { await enter(); }
    catch (e) {
      if (e.code !== 'offline') return showAuth({ msg: why(e) });
      root.replaceChildren(h('div', { class: 'center' }, h('main', { class: 'auth glass' }, brand(), h('h1', {}, 'ยังเชื่อมต่อไม่ได้'), h('p', { class: 'sub' }, why(e)), h('button', { type: 'button', class: 'primary', onclick: ev => busy(ev.currentTarget, boot) }, 'ลองใหม่'))));
    }
  }
  boot();
  // คนที่ยังไม่ได้เข้า: เตรียม Firebase ตอนเริ่มแตะช่องกรอก หรือเมื่อหน้าแรกขึ้นแล้วสักครู่
  addEventListener('focusin', () => S.load().catch(() => {}), { once: true });
  addEventListener('load', () => setTimeout(() => S.load().catch(() => {}), 2500));
})();
