{
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem('idf.' + k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('idf.' + k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } },
    del(k) { try { localStorage.removeItem('idf.' + k); } catch (e) { /* ignore */ } },
  };
  if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

  /* admin mode: #admin turns it on (remembered in this browser), #user turns it off */
  function checkAdmin() {
    const h = location.hash;
    if (h === '#admin') { store.set('admin', true); history.replaceState(null, '', location.pathname); }
    if (h === '#user') { store.del('admin'); history.replaceState(null, '', location.pathname); }
    const on = !!store.get('admin');
    document.querySelector('.ups').hidden = !on;
    $('clearBtn').hidden = !on;
    $('adminTag').hidden = !on;
    return on;
  }
  let ADMIN = checkAdmin();

  const S = { sched: null, fac: {}, dutySrc: '', facSrc: '', cfg: null, cur: null };
  const UNI = 'Northern University of Business and Technology Khulna';

  /* ---------- reading files ---------- */
  async function pdfItems(buf) {
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    const out = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i); const vp = pg.getViewport({ scale: 1 }); const tc = await pg.getTextContent();
      tc.items.forEach((it) => { if (!it.str) return; const t = it.transform; out.push({ str: it.str, x: t[4], y: vp.height - t[5], w: it.width, h: it.height || Math.abs(t[3]), page: i }); });
    }
    return out;
  }
  function grids(buf) {
    const wb = XLSX.read(buf, { cellDates: true });
    return wb.SheetNames.map((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }));
  }
  const isPdf = (name, buf) => /\.pdf$/i.test(name) || new Uint8Array(buf.slice(0, 4)).join() === '37,80,68,70';

  // a duty file may also carry the faculty list (another sheet / another page) — pick it up too
  async function parseDuty(buf, name) {
    if (isPdf(name, buf)) {
      const items = await pdfItems(buf);
      const r = Parser.pdfItemsToSchedule(items);
      if (r) r.faculty = Parser.pdfItemsToFaculty(items);
      return r;
    }
    let best = null; const fac = {};
    grids(buf).forEach((g) => {
      const r = Parser.gridToSchedule(g); if (r && (!best || r.duties.length > best.duties.length)) best = r;
      Object.assign(fac, Parser.parseFacultyGrid(g));
    });
    if (best) best.faculty = fac;
    return best;
  }
  async function parseFac(buf, name) {
    if (isPdf(name, buf)) return Parser.pdfItemsToFaculty(await pdfItems(buf));
    const all = {}; grids(buf).forEach((g) => Object.assign(all, Parser.parseFacultyGrid(g))); return all;
  }

  async function loadDuty(buf, name, save) {
    const r = await parseDuty(buf, name);
    if (!r || !r.duties.length) throw new Error('No duties found in this file. It needs a header row with "Date" and "Shift/Time", and either faculty initials as columns or Room + Faculty columns.');
    S.sched = r; S.dutySrc = name;
    if (save) { store.set('sched', r); store.set('dutySrc', name); }
    if (r.faculty && Object.keys(r.faculty).length) {
      S.fac = r.faculty; S.facSrc = name + ' (built in)'; S.facBuiltIn = true;
      if (save) { store.set('fac', S.fac); store.set('facSrc', S.facSrc); }
    } else if (S.facBuiltIn) { S.fac = {}; S.facSrc = ''; S.facBuiltIn = false; if (save) { store.del('fac'); store.del('facSrc'); } }
  }
  async function loadFac(buf, name, save) {
    const r = await parseFac(buf, name);
    if (!r || !Object.keys(r).length) throw new Error('No faculty rows found. Each row needs a name, an initial (all caps) and a mobile number.');
    S.fac = r; S.facSrc = name; S.facBuiltIn = false;
    if (save) { store.set('fac', r); store.set('facSrc', name); }
  }

  function wireUpload(dropId, inputId, stId, fn) {
    const drop = $(dropId), input = $(inputId), st = $(stId);
    const go = async (file) => {
      if (!file) return;
      st.textContent = 'Reading ' + file.name + '…';
      try { await fn(await file.arrayBuffer(), file.name, true); refresh(); }
      catch (e) { console.error(e); st.textContent = '⚠ ' + (e.message || 'Could not read this file'); }
      input.value = '';
    };
    input.addEventListener('change', () => go(input.files[0]));
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('drag'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('drag'); }));
    drop.addEventListener('drop', (e) => go(e.dataTransfer.files[0]));
  }

  /* ---------- config shown on sheets ---------- */
  function cfg() {
    const m = (S.sched && S.sched.meta) || {};
    let title = m.title || 'Exam Invigilation List';
    title = title.replace(/\bmid\s*term\b/i, 'Midterm').replace(/invigilator list/i, 'Invigilation List').replace(/\s+-\s+/, ' – ');
    return {
      uni: store.get('uni') || UNI,
      dept: m.dept || 'Department of Computer Science and Engineering',
      title,
      footer: 'Generated ' + new Date().toLocaleDateString('en-GB') + (S.dutySrc ? '  ·  from ' + S.dutySrc : ''),
    };
  }

  /* ---------- rendering ---------- */
  function todayKey() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function iniBtn(ini, detail) {
    const f = S.fac[ini];
    return `<button class="ini" type="button" data-ini="${esc(ini)}"><b>${esc(ini)}</b>${detail && f ? `<small>${esc(f.name)}</small><small>${esc(f.phones[0] || '')}</small>` : ''}</button>`;
  }
  const people = (list, detail) => `<div class="ppl">${list.map((i) => iniBtn(i, detail)).join('')}</div>`;

  function sheetHead(c, k1, v1, sub, k2, v2) {
    return `<div class="paper"><div class="b1">${esc(c.uni.toUpperCase())}</div><div class="b2">${esc(c.dept)}</div><div class="b3">${esc(c.title.toUpperCase())}</div>
      <div class="info"><div class="k">${esc(k1)}</div><div class="v">${v1}${sub ? `<small>${esc(sub)}</small>` : ''}</div><div class="k">${esc(k2)}</div><div class="v">${esc(v2)}</div></div>`;
  }
  function showFaculty(ini) {
    const c = cfg(); const ds = Parser.facultyDuties(S.sched, ini); const f = S.fac[ini]; const today = todayKey();
    S.cur = { kind: 'fac', key: ini };
    $('sheet').innerHTML = sheetHead(c, 'Faculty Code', iniBtn(ini, false), f ? [f.name, f.phones[0]].filter(Boolean).join(' · ') : '', 'Total Duties', ds.length) +
      `<table class="t"><thead><tr><th>Date &amp; Day</th><th>Shift &amp; Time</th><th>Room</th><th>Duty Type</th><th>Duty With</th><th>CI</th></tr></thead><tbody>` +
      (ds.length ? ds.map((d) => `<tr class="${d.date < today ? 'past' : ''}"><td class="l" data-l="Date & Day">${esc(d.dateLabel)} ${esc(d.day)}</td><td data-l="Shift & Time" style="white-space:nowrap">${esc(d.shiftDisplay)}</td><td data-l="Room">${esc(d.room)}</td><td data-l="Duty Type">${esc(d.type)}</td><td data-l="Duty With">${people(d.with, true)}</td><td data-l="CI" class="ci">${people(d.ciList, false)}</td></tr>`).join('')
        : '<tr><td colspan="6">No duty found for this initial.</td></tr>') +
      `</tbody></table></div><p class="note">Tap any initial for the full name and phone number. Past duties are greyed out.</p>`;
    show('view'); setHash('fac-' + ini);
  }
  function showRoom(room) {
    const c = cfg(); const ds = Parser.roomDuties(S.sched, room); const today = todayKey();
    S.cur = { kind: 'room', key: room };
    $('sheet').innerHTML = sheetHead(c, 'Room', esc(room), '', 'Total Slots', ds.length) +
      `<table class="t"><thead><tr><th>Date &amp; Day</th><th>Shift &amp; Time</th><th>Invigilators</th><th>CI</th></tr></thead><tbody>` +
      ds.map((d) => `<tr class="${d.date < today ? 'past' : ''}"><td class="l" data-l="Date & Day">${esc(d.dateLabel)} ${esc(d.day)}</td><td data-l="Shift & Time" style="white-space:nowrap">${esc(d.shiftDisplay)}</td><td data-l="Invigilators">${people(d.facs, true)}</td><td data-l="CI" class="ci">${people(d.ciList, false)}</td></tr>`).join('') +
      `</tbody></table></div><p class="note">Tap any initial for the full name and phone number.</p>`;
    show('view'); setHash('room-' + room.replace(/[^A-Za-z0-9-]/g, ''));
  }
  function showHome() {
    S.cur = null;
    if (!S.sched && !ADMIN) { $('empty').textContent = 'The duty list has not been published yet. Please check back later.'; show('empty'); return; }
    if (!S.sched) { $('empty').textContent = 'Upload a duty list (Excel, CSV or PDF) above to begin. Adding the faculty list lets you see full names and phone numbers.'; show('empty'); return; }
    const counts = {}; S.sched.duties.forEach((d) => { counts[d.fac] = (counts[d.fac] || 0) + 1; });
    $('facChips').innerHTML = Parser.allFaculty(S.sched).map((i) => `<button class="chip" type="button" data-go="fac-${esc(i)}">${esc(i)}<span>${counts[i]}${S.fac[i] ? ' · ' + esc(S.fac[i].name) : ''}</span></button>`).join('');
    $('roomChips').innerHTML = Parser.allRooms(S.sched).map((r) => `<button class="chip" type="button" data-go="room-${esc(r)}">${esc(r)}</button>`).join('');
    show('home'); setHash('');
  }
  function show(id) { ['empty', 'view', 'home'].forEach((x) => { $(x).hidden = x !== id; }); }
  function setHash(h) { const want = h ? '#' + h : ''; if (location.hash !== want) history.replaceState(null, '', want || location.pathname + location.search); }

  function refresh() {
    $('dutySt').textContent = S.sched ? `✓ ${S.dutySrc} — ${S.sched.duties.length} duties, ${Parser.allFaculty(S.sched).length} faculty` : 'Not loaded';
    $('facSt').textContent = Object.keys(S.fac).length ? `✓ ${S.facSrc} — ${Object.keys(S.fac).length} members` : 'Not found in the duty list — please upload';
    $('facDrop').hidden = !!S.facBuiltIn;
    $('facNote').hidden = !S.facBuiltIn;
    $('facNote').textContent = S.facBuiltIn ? `✓ Faculty list found inside the duty file — ${Object.keys(S.fac).length} members` : '';
    if (S.sched) {
      const ds = S.sched.duties; $('metaLine').textContent = `${cfg().title} · ${ds[0].dateLabel} to ${ds[ds.length - 1].dateLabel}`;
      const opts = Parser.allFaculty(S.sched).map((i) => `<option value="${esc(i)}">${esc(S.fac[i] ? S.fac[i].name : 'Faculty')}</option>`)
        .concat(Parser.allRooms(S.sched).map((r) => `<option value="${esc(r)}">Room</option>`));
      $('qList').innerHTML = opts.join('');
    }
    route();
  }
  function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (S.sched && /^fac-/.test(h)) return showFaculty(h.slice(4).toUpperCase());
    if (S.sched && /^room-/.test(h)) { const r = Parser.allRooms(S.sched).find((x) => x.replace(/[^A-Za-z0-9-]/g, '') === h.slice(5)); if (r) return showRoom(r); }
    if (S.cur && S.sched) return S.cur.kind === 'fac' ? showFaculty(S.cur.key) : showRoom(S.cur.key);
    showHome();
  }

  function search(q) {
    q = q.trim(); if (!q || !S.sched) return;
    const facs = Parser.allFaculty(S.sched), rooms = Parser.allRooms(S.sched);
    const up = q.toUpperCase();
    if (facs.includes(up)) return showFaculty(up);
    const room = rooms.find((r) => r.toUpperCase() === up.replace(/^ROOM\s*/, ''));
    if (room) return showRoom(room);
    const byName = Object.values(S.fac).filter((f) => f.name.toLowerCase().includes(q.toLowerCase()) && facs.includes(f.initial));
    if (byName.length === 1) return showFaculty(byName[0].initial);
    const rr = rooms.filter((r) => r.toUpperCase().startsWith(up));
    const list = byName.map((f) => `<button class="chip" type="button" data-go="fac-${esc(f.initial)}">${esc(f.initial)}<span>${esc(f.name)}</span></button>`)
      .concat(rr.map((r) => `<button class="chip" type="button" data-go="room-${esc(r)}">Room ${esc(r)}</button>`));
    $('empty').innerHTML = list.length ? `<p style="margin-top:0">Did you mean:</p><div class="chips">${list.join('')}</div>` : `No faculty or room matches “${esc(q)}”. <button class="btn" type="button" data-go="">Show all</button>`;
    show('empty');
  }

  /* ---------- popup ---------- */
  function openDlg(ini) {
    const f = S.fac[ini];
    $('dlgIni').textContent = ini;
    $('dlgName').textContent = f ? f.name : 'Not in the faculty list';
    $('dlgDes').textContent = f ? [f.designation, f.subject].filter(Boolean).join(' · ') : (Object.keys(S.fac).length ? 'This initial is not in the uploaded faculty list.' : 'Upload the faculty list to see names and phone numbers.');
    $('dlgPh').innerHTML = f ? f.phones.map((p) => `<div><a href="tel:${esc(p)}">${esc(p)}</a></div>`).join('') : '';
    $('dlgMail').textContent = f && f.email ? f.email : '';
    $('dlgView').hidden = !(S.sched && Parser.allFaculty(S.sched).includes(ini));
    $('dlgView').dataset.ini = ini;
    $('dlg').hidden = false; $('dlgClose').focus();
  }
  const closeDlg = () => { $('dlg').hidden = true; };

  /* ---------- PDF ---------- */
  function buildPdf(kind, key) {
    const doc = PdfGen.newDoc(); const c = cfg();
    if (kind === 'fac') PdfGen.drawSheet(doc, PdfGen.facultyOpts(c, key, Parser.facultyDuties(S.sched, key), S.fac));
    else if (kind === 'room') PdfGen.drawSheet(doc, PdfGen.roomOpts(c, key, Parser.roomDuties(S.sched, key), S.fac));
    else Parser.allFaculty(S.sched).forEach((ini, i) => { if (i) doc.addPage(); PdfGen.drawSheet(doc, PdfGen.facultyOpts(c, ini, Parser.facultyDuties(S.sched, ini), S.fac)); });
    return doc;
  }
  const fileTag = () => (cfg().title.match(/(spring|summer|fall)\s*\d{4}/i) || ['Exam'])[0].replace(/\s+/g, '');

  /* ---------- events ---------- */
  wireUpload('dutyDrop', 'dutyFile', 'dutySt', loadDuty);
  wireUpload('facDrop', 'facFile', 'facSt', loadFac);
  $('searchForm').addEventListener('submit', (e) => { e.preventDefault(); search($('q').value); });
  $('q').addEventListener('change', () => { const v = $('q').value.trim().toUpperCase(); if (S.sched && (Parser.allFaculty(S.sched).includes(v) || Parser.allRooms(S.sched).includes(v))) search(v); });
  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (go) { const v = go.dataset.go; if (!v) return showHome(); location.hash = v; return; }
    const ini = e.target.closest('.ini'); if (ini) return openDlg(ini.dataset.ini);
    if (e.target === $('dlg')) closeDlg();
  });
  $('dlgClose').addEventListener('click', closeDlg);
  $('dlgView').addEventListener('click', () => { closeDlg(); location.hash = 'fac-' + $('dlgView').dataset.ini; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDlg(); });
  $('backBtn').addEventListener('click', () => { S.cur = null; showHome(); });
  $('pdfBtn').addEventListener('click', () => { if (S.cur) buildPdf(S.cur.kind, S.cur.key).save(`${S.cur.kind === 'fac' ? S.cur.key : 'Room-' + S.cur.key}_Invigilation_${fileTag()}.pdf`); });
  $('printBtn').addEventListener('click', () => {
    if (!S.cur) return; const doc = buildPdf(S.cur.kind, S.cur.key); doc.autoPrint();
    const w = window.open(doc.output('bloburl'), '_blank'); if (!w) doc.save('print.pdf');
  });
  $('allPdfBtn').addEventListener('click', () => { if (S.sched) buildPdf('all').save(`All_Faculty_Invigilation_${fileTag()}.pdf`); });
  $('clearBtn').addEventListener('click', async () => {
    ['sched', 'dutySrc', 'fac', 'facSrc'].forEach(store.del);
    S.sched = null; S.fac = {}; S.dutySrc = S.facSrc = ''; S.facBuiltIn = false; S.cur = null;
    await loadDefaults(); refresh();
  });
  window.addEventListener('hashchange', () => {
    if (location.hash === '#admin' || location.hash === '#user') { ADMIN = checkAdmin(); location.reload(); return; }
    route();
  });

  /* ---------- start: saved uploads, else files in data/ ---------- */
  async function loadDefaults() {
    let conf = null;
    try { const r = await fetch('data/config.json', { cache: 'no-cache' }); if (r.ok) conf = await r.json(); } catch (e) { /* no defaults */ }
    if (!conf) return;
    if (conf.university && !store.get('uni')) store.set('uni', conf.university);
    const get = async (p) => { const r = await fetch(p, { cache: 'no-cache' }); if (!r.ok) throw new Error(p); return r.arrayBuffer(); };
    try { if (!S.sched && conf.duty) await loadDuty(await get(conf.duty), conf.duty.split('/').pop(), false); } catch (e) { console.warn(e); }
    try { if (!Object.keys(S.fac).length && conf.faculty) await loadFac(await get(conf.faculty), conf.faculty.split('/').pop(), false); } catch (e) { console.warn(e); }
  }
  (async () => {
    const sc = ADMIN && store.get('sched'); if (sc && sc.duties) { S.sched = sc; S.dutySrc = store.get('dutySrc') || 'saved upload'; }
    const fc = ADMIN && store.get('fac'); if (fc && Object.keys(fc).length) { S.fac = fc; S.facSrc = store.get('facSrc') || 'saved upload'; S.facBuiltIn = /\(built in\)$/.test(S.facSrc); }
    await loadDefaults();
    refresh();
  })();
}
