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

  const UNI = 'Northern University of Business and Technology Khulna';
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const S = { sched: null, fac: {}, dutySrc: '', facSrc: '', facBuiltIn: false, cur: null, tab: store.get('tab') || 'fac', q: '' };

  /* ---------- admin mode: #admin on, #user off (remembered in this browser) ---------- */
  function checkAdmin() {
    const h = location.hash;
    if (h === '#admin') { store.set('admin', true); history.replaceState(null, '', location.pathname); }
    if (h === '#user') { store.del('admin'); history.replaceState(null, '', location.pathname); }
    const on = !!store.get('admin');
    $('adminBox').hidden = !on; $('adminTag').hidden = !on;
    return on;
  }
  const ADMIN = checkAdmin();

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

  // a duty file may also carry the faculty list (another sheet / another page)
  async function parseDuty(buf, name) {
    if (isPdf(name, buf)) {
      const items = await pdfItems(buf); const r = Parser.pdfItemsToSchedule(items);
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
    if (!r || !r.duties.length) throw new Error('No duties found. The file needs a header row with "Date" and "Shift/Time", and faculty initials as columns (or Room + Faculty columns).');
    S.sched = r; S.dutySrc = name;
    if (save) { store.set('sched', r); store.set('dutySrc', name); }
    if (r.faculty && Object.keys(r.faculty).length) {
      S.fac = r.faculty; S.facSrc = name + ' (built in)'; S.facBuiltIn = true;
      if (save) { store.set('fac', S.fac); store.set('facSrc', S.facSrc); }
    } else if (S.facBuiltIn) { S.fac = {}; S.facSrc = ''; S.facBuiltIn = false; if (save) { store.del('fac'); store.del('facSrc'); } }
  }
  async function loadFac(buf, name, save) {
    const r = await parseFac(buf, name);
    if (!r || !Object.keys(r).length) throw new Error('No faculty rows found. Each row needs a name, an initial (capitals) and a mobile number.');
    S.fac = r; S.facSrc = name; S.facBuiltIn = false;
    if (save) { store.set('fac', r); store.set('facSrc', name); }
  }
  function wireUpload(dropId, inputId, stId, fn) {
    const drop = $(dropId), input = $(inputId), st = $(stId);
    const go = async (file) => {
      if (!file) return;
      st.textContent = 'Reading ' + file.name + '…';
      try { await fn(await file.arrayBuffer(), file.name, true); S.cur = null; refresh(); }
      catch (e) { console.error(e); st.textContent = '⚠ ' + (e.message || 'Could not read this file'); }
      input.value = '';
    };
    input.addEventListener('change', () => go(input.files[0]));
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('drag'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('drag'); }));
    drop.addEventListener('drop', (e) => go(e.dataTransfer.files[0]));
  }

  /* ---------- helpers ---------- */
  function cfg() {
    const m = (S.sched && S.sched.meta) || {};
    const title = (m.title || 'Exam Invigilation List').replace(/\bmid\s*term\b/i, 'Midterm').replace(/invigilator list/i, 'Invigilation List').replace(/\s+-\s+/, ' – ');
    return { uni: store.get('uni') || S.uniDefault || UNI, dept: m.dept || 'Department of Computer Science and Engineering', title,
      footer: 'Generated ' + new Date().toLocaleDateString('en-GB') + (S.dutySrc ? '  ·  from ' + S.dutySrc : '') };
  }
  const pad = (n) => String(n).padStart(2, '0');
  function todayKey(off) { const d = new Date(); d.setDate(d.getDate() + (off || 0)); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function rel(date) { return date === todayKey() ? 'Today' : date === todayKey(1) ? 'Tomorrow' : ''; }
  const dparts = (d) => { const [y, m, dd] = d.date.split('-'); return { d: dd, m: MON[+m - 1], day: d.day.slice(0, 3), y }; };
  const fname = (i) => (S.fac[i] ? S.fac[i].name : '');
  const phone = (i) => (S.fac[i] && S.fac[i].phones[0]) || '';
  const lc = (s) => String(s).toLowerCase();

  /* person chip (cards) and initial button (sheet) */
  const avs = (i) => (i.length >= 4 ? ' style="font-size:9.5px"' : '');
  const pchip = (i, ci) => `<button class="pc${ci ? ' c' : ''}" type="button" data-ini="${esc(i)}"><span class="av"${avs(i)}>${esc(i)}</span><span><b>${esc(fname(i) || i)}${ci ? ' <em class="cit">CI</em>' : ''}</b>${phone(i) ? `<small>${esc(phone(i))}</small>` : ''}</span></button>`;
  const callA = (i) => (phone(i) ? `<a class="callb" href="tel:${esc(phone(i))}" aria-label="Call ${esc(fname(i) || i)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>Call</a>` : '');
  const ciRow = (c, roomOf) => `<div class="cirow">${pchip(c.fac, true)}${c.room !== roomOf ? `<span class="rm">in Room <b style="font-size:16px">${esc(c.room)}</b></span>` : ''}${callA(c.fac)}</div>`;
  const iniBtn = (i, detail) => `<button class="ini" type="button" data-ini="${esc(i)}"><b>${esc(i)}</b>${detail && S.fac[i] ? `<small>${esc(fname(i))}</small><small>${esc(phone(i))}</small>` : ''}</button>`;
  const ppl = (list, detail) => `<div class="ppl">${list.map((i) => iniBtn(i, detail)).join('')}</div>`;
  const dateBox = (d) => { const p = dparts(d); return `<div class="dd"><b>${esc(p.d)}</b><span>${esc(p.m)}</span><small>${esc(p.day)}</small></div>`; };

  function paperHead(c, k1, v1, sub, k2, v2) {
    return `<div class="paper"><div class="b1">${esc(c.uni.toUpperCase())}</div><div class="b2">${esc(c.dept)}</div><div class="b3">${esc(c.title.toUpperCase())}</div>
      <div class="info"><div class="k">${esc(k1)}</div><div class="v">${v1}${sub ? `<small>${esc(sub)}</small>` : ''}</div><div class="k">${esc(k2)}</div><div class="v">${esc(v2)}</div></div>`;
  }
  const stats = (arr) => `<div class="stats">${arr.map(([n, l]) => `<div class="stat"><b>${esc(n)}</b><small>${esc(l)}</small></div>`).join('')}</div>`;

  /* ---------- views ---------- */
  function showFaculty(ini) {
    const c = cfg(); const ds = Parser.facultyDuties(S.sched, ini); const f = S.fac[ini]; const t = todayKey();
    const left = ds.filter((d) => d.date >= t); const nx = left[0];
    S.cur = { kind: 'fac', key: ini };
    $('vhead').innerHTML = `<div class="vhead"><div class="who"><div class="av"${ini.length >= 4 ? ' style="font-size:15px"' : ''}>${esc(ini)}</div><div><h2>${esc(f ? f.name : ini)}</h2><p>${f ? esc([f.designation, f.subject].filter(Boolean).join(' · ')) : 'Faculty code ' + esc(ini)}${f && f.phones[0] ? ` · <a href="tel:${esc(f.phones[0])}">${esc(f.phones[0])}</a>` : ''}</p></div></div>
      ${stats([[ds.length, 'Total duties'], [left.length, 'Remaining'], [ds.filter((d) => d.ci).length, 'As CI']])}
      ${left.length ? `<div class="calrow"><button class="btn pri" id="gcalBtn" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/></svg>Add to Google Calendar</button><button class="btn" id="icsBtn" type="button">.ics file</button><small>${left.length} upcoming dut${left.length === 1 ? 'y' : 'ies'} · reminders the evening before (9:00 PM) and 1 hour before</small><div class="calst" id="calSt" hidden></div></div>` : ''}
      ${nx ? `<div class="next"><small>Next duty${rel(nx.date) ? ' · ' + rel(nx.date) : ''}</small><b>${esc(nx.dateLabel)} ${esc(nx.day)} · ${esc(nx.shiftDisplay)}</b><small>Room ${esc(nx.room)} · ${esc(nx.type)}${nx.with.length ? ' · with ' + esc(nx.with.join(', ')) : ''}${!nx.ci && nx.ciInfo.length ? ' · CI ' + esc(nx.ciInfo.map((c) => c.fac + (fname(c.fac) ? ' (' + fname(c.fac) + ')' : '') + ' in ' + c.room).join(', ')) : ''}</small>${!nx.ci && nx.ciInfo.length && phone(nx.ciInfo[0].fac) ? `<a class="nxcall" href="tel:${esc(phone(nx.ciInfo[0].fac))}">Call CI · ${esc(phone(nx.ciInfo[0].fac))}</a>` : ''}</div>` : (ds.length ? '<div class="next"><b>All duties are done</b></div>' : '')}</div>`;
    $('cards').innerHTML = ds.length ? `<div class="list">${ds.map((d) => `<article class="dc${d.date < t ? ' past' : ''}${d === nx ? ' nx' : ''}">${dateBox(d)}<div class="db">
        <div class="r1"><span class="time">${esc(d.shiftDisplay)}</span>${d === nx ? '<span class="tg now">Next</span>' : ''}${rel(d.date) && d !== nx ? `<span class="tg now">${rel(d.date)}</span>` : ''}${d.ci ? '<span class="tg ci">Chief Invigilator</span>' : ''}${d.date >= t ? `<button class="tg calone" type="button" data-cal="${ds.indexOf(d)}" title="Add this duty to Google Calendar">+ Calendar</button>` : ''}</div>
        ${d.clash.length ? `<div class="warn">⚠ Time clash: also ${esc(d.clash.join(', '))} — please check with the exam office</div>` : ''}
        <div class="rm">Room<b>${esc(d.room)}</b></div>
        ${d.with.length ? `<div class="lbl">Duty with</div><div class="ppl2">${d.with.map((i) => pchip(i, d.ciList.includes(i))).join('')}</div>` : '<div class="rm">Alone in this room</div>'}
        ${d.ci || d.ciInfo.every((c) => c.room === d.room) ? '' : d.ciInfo.length ? `<div class="lbl">Chief invigilator of this shift</div>${d.ciInfo.map((c) => ciRow(c, d.room)).join('')}` : ''}
      </div></article>`).join('')}</div>` : '<div class="msg">No duty found for this initial.</div>';
    $('sheet').innerHTML = paperHead(c, 'Faculty Code', iniBtn(ini, false), f ? [f.name, f.phones[0]].filter(Boolean).join(' · ') : '', 'Total Duties', ds.length) +
      `<table class="t"><thead><tr><th>Date &amp; Day</th><th>Shift &amp; Time</th><th>Room</th><th>Duty Type</th><th>Duty With</th><th>CI</th></tr></thead><tbody>` +
      (ds.length ? ds.map((d) => `<tr class="${d.date < t ? 'past' : ''}"><td class="l">${esc(d.dateLabel)} ${esc(d.day)}</td><td style="white-space:nowrap">${esc(d.shiftDisplay)}</td><td>${esc(d.room)}${d.clash.length ? '<br><small style="color:#c00000">⚠ clash</small>' : ''}</td><td>${esc(d.type)}</td><td>${ppl(d.with, true)}</td><td class="ci">${ppl(d.ciList, true)}</td></tr>`).join('')
        : '<tr><td colspan="6">No duty found.</td></tr>') + '</tbody></table></div><p class="note">Tap an initial for name and phone. Past duties are greyed out.</p>';
    open('fac-' + ini);
  }

  function slotCards(slots, showDate) {
    const t = todayKey(); let lastDay = '';
    return `<div class="list">${slots.map((d) => {
      const head = !showDate && d.shiftDisplay !== lastDay ? `<div class="day">${esc(d.shiftDisplay)}</div>` : ''; lastDay = d.shiftDisplay;
      return `${head}<article class="dc${d.date < t ? ' past' : ''}">${showDate ? dateBox(d) : `<div class="dd"><b style="font-size:20px">${esc(d.room)}</b><span>Room</span></div>`}<div class="db">
        ${showDate ? `<div class="r1"><span class="time">${esc(d.shiftDisplay)}</span>${rel(d.date) ? `<span class="tg now">${rel(d.date)}</span>` : ''}</div>` : ''}
        <div class="ppl2">${d.facs.map((i) => pchip(i, d.ciList.includes(i))).join('')}</div>
        ${showDate && d.ciInfo.length && !d.ciInfo.some((c) => c.room === d.room) ? `<div class="lbl">Chief invigilator of this shift</div>${d.ciInfo.map((c) => ciRow(c, d.room)).join('')}` : ''}
      </div></article>`;
    }).join('')}</div>`;
  }

  function showRoom(room) {
    const c = cfg(); const ds = Parser.roomDuties(S.sched, room); const t = todayKey();
    S.cur = { kind: 'room', key: room };
    $('vhead').innerHTML = `<div class="vhead"><div class="who"><div class="av" style="border-radius:16px">${esc(room)}</div><div><h2>Room ${esc(room)}</h2><p>${esc(c.title)}</p></div></div>
      ${stats([[ds.length, 'Exam slots'], [ds.filter((d) => d.date >= t).length, 'Remaining'], [new Set(ds.flatMap((d) => d.facs)).size, 'Invigilators']])}</div>`;
    $('cards').innerHTML = slotCards(ds, true);
    $('sheet').innerHTML = paperHead(c, 'Room', esc(room), '', 'Total Slots', ds.length) +
      `<table class="t"><thead><tr><th>Date &amp; Day</th><th>Shift &amp; Time</th><th>Invigilators</th><th>CI</th></tr></thead><tbody>` +
      ds.map((d) => `<tr class="${d.date < t ? 'past' : ''}"><td class="l">${esc(d.dateLabel)} ${esc(d.day)}</td><td style="white-space:nowrap">${esc(d.shiftDisplay)}</td><td>${ppl(d.facs, true)}</td><td class="ci">${ppl(d.ciList, true)}</td></tr>`).join('') +
      '</tbody></table></div><p class="note">Tap an initial for name and phone.</p>';
    open('room-' + room.replace(/[^A-Za-z0-9-]/g, ''));
  }

  function showDate(date) {
    const c = cfg(); const ds = Parser.dateDuties(S.sched, date); if (!ds.length) return showHome();
    const d0 = ds[0];
    S.cur = { kind: 'date', key: date, label: `${d0.dateLabel} ${d0.day}` };
    $('vhead').innerHTML = `<div class="vhead"><div class="who">${dateBox(d0).replace('class="dd"', 'class="dd" style="width:62px"')}<div><h2>${esc(d0.day)}, ${esc(d0.dateLabel)}</h2><p>${rel(date) ? esc(rel(date)) + ' · ' : ''}${esc(c.title)}</p></div></div>
      ${stats([[new Set(ds.map((d) => d.slot)).size, 'Shifts'], [ds.length, 'Rooms in use'], [ds.reduce((n, d) => n + d.facs.length, 0), 'Duties']])}
      ${dayCIs(date)}</div>`;
    $('cards').innerHTML = slotCards(ds, false);
    $('sheet').innerHTML = paperHead(c, 'Date', esc(`${d0.dateLabel} ${d0.day}`), '', 'Rooms in use', ds.length) +
      `<table class="t"><thead><tr><th>Shift &amp; Time</th><th>Room</th><th>Invigilators</th><th>CI</th></tr></thead><tbody>` +
      ds.map((d) => `<tr><td style="white-space:nowrap">${esc(d.shiftDisplay)}</td><td>${esc(d.room)}</td><td>${ppl(d.facs, true)}</td><td class="ci">${ppl(d.ciList, true)}</td></tr>`).join('') +
      '</tbody></table></div><p class="note">Tap an initial for name and phone.</p>';
    open('date-' + date);
  }

  function dayCIs(date) {
    const rows = Parser.ciRoster(S.sched).filter((d) => d.date === date);
    if (!rows.length) return '';
    return `<div class="cibox"><div class="lbl">Chief invigilators</div>${rows.map((d) => `<div class="cish"><span class="time">${esc(d.shiftDisplay)}</span>${ciRow({ fac: d.fac, room: d.room }, null)}</div>`).join('')}</div>`;
  }
  function showCI() {
    const c = cfg(); const rows = Parser.ciRoster(S.sched); const t = todayKey();
    S.cur = { kind: 'ci', key: 'ci' };
    const up = rows.filter((d) => d.date >= t); const nx = up[0];
    $('vhead').innerHTML = `<div class="vhead"><div class="who"><div class="av" style="background:var(--red)">CI</div><div><h2>Chief Invigilators</h2><p>Who is in charge of each shift, and how to reach them</p></div></div>
      ${stats([[new Set(rows.map((d) => d.date + d.slot)).size, 'Shifts'], [new Set(rows.map((d) => d.fac)).size, 'People'], [up.length, 'Remaining']])}
      ${nx ? `<div class="next"><small>${rel(nx.date) || 'Next'} · ${esc(nx.dateLabel)} ${esc(nx.day)} · ${esc(nx.shiftDisplay)}</small><b>${esc(nx.fac)}${fname(nx.fac) ? ' — ' + esc(fname(nx.fac)) : ''}</b><small>Room ${esc(nx.room)}</small>${phone(nx.fac) ? `<a class="nxcall" href="tel:${esc(phone(nx.fac))}">Call · ${esc(phone(nx.fac))}</a>` : ''}</div>` : ''}</div>`;
    let last = '';
    $('cards').innerHTML = `<div class="list">${rows.map((d) => { const h = d.date !== last ? `<div class="day">${esc(d.day)}, ${esc(d.dateLabel)}${rel(d.date) ? ' · ' + rel(d.date) : ''}</div>` : ''; last = d.date;
      return `${h}<article class="dc${d.date < t ? ' past' : ''}${d === nx ? ' nx' : ''}">${dateBox(d)}<div class="db"><div class="r1"><span class="time">${esc(d.shiftDisplay)}</span>${d === nx ? '<span class="tg now">Next</span>' : ''}</div>${ciRow({ fac: d.fac, room: d.room }, null)}</div></article>`; }).join('')}</div>`;
    $('sheet').innerHTML = paperHead(c, 'List', 'Chief Invigilators', '', 'Total Shifts', new Set(rows.map((d) => d.date + d.slot)).size) +
      `<table class="t"><thead><tr><th>Date &amp; Day</th><th>Shift &amp; Time</th><th>CI Room</th><th>Chief Invigilator</th></tr></thead><tbody>` +
      rows.map((d) => `<tr class="${d.date < t ? 'past' : ''}"><td class="l">${esc(d.dateLabel)} ${esc(d.day)}</td><td style="white-space:nowrap">${esc(d.shiftDisplay)}</td><td>${esc(d.room)}</td><td class="ci">${ppl([d.fac], true)}</td></tr>`).join('') +
      '</tbody></table></div><p class="note">Tap an initial for name and phone.</p>';
    open('ci');
  }
  function open(hash) { applyMode(); show('view'); setHash(hash); window.scrollTo(0, 0); }
  function applyMode() {
    const mode = store.get('mode') || (window.innerWidth < 760 ? 'cards' : 'sheet');
    $('cards').hidden = mode !== 'cards'; $('sheet').hidden = mode !== 'sheet';
    document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  }

  function showHome() {
    S.cur = null;
    if (!S.sched) {
      $('empty').textContent = ADMIN ? 'Upload a duty list (Excel, CSV or PDF) above to begin.' : 'The duty list has not been published yet. Please check back later.';
      show('empty'); setHash(''); return;
    }
    const q = lc(S.q.trim()); const t = todayKey();
    const counts = {}; S.sched.duties.forEach((d) => { counts[d.fac] = (counts[d.fac] || 0) + 1; });
    const facs = Parser.allFaculty(S.sched).filter((i) => !q || lc(i).includes(q) || lc(fname(i)).includes(q));
    const rooms = Parser.allRooms(S.sched).filter((r) => !q || lc(r).includes(q.replace(/^room\s*/, '')));
    const dates = Parser.allDates(S.sched).filter((d) => !q || d.dateLabel.includes(q) || lc(d.day).includes(q) || d.date.includes(q));
    $('nFac').textContent = facs.length; $('nRoom').textContent = rooms.length; $('nDate').textContent = dates.length;
    // when the search only matches in one tab, jump to it
    if (q) { const has = { fac: facs.length, room: rooms.length, date: dates.length }; if (!has[S.tab]) S.tab = ['fac', 'room', 'date'].find((k) => has[k]) || S.tab; }
    document.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === S.tab)));
    let html = '';
    if (S.tab === 'fac') html = facs.map((i) => `<button class="tile" type="button" data-go="fac-${esc(i)}"><span class="av"${avs(i)}>${esc(i)}</span><span><b>${esc(fname(i) || i)}</b><small>${counts[i]} dut${counts[i] === 1 ? 'y' : 'ies'}</small></span></button>`).join('');
    if (S.tab === 'room') { const rc = {}; Parser.allRooms(S.sched).forEach((r) => { rc[r] = Parser.roomDuties(S.sched, r).length; }); html = rooms.map((r) => `<button class="tile room" type="button" data-go="room-${esc(r.replace(/[^A-Za-z0-9-]/g, ''))}"><span class="av">${esc(r)}</span><span><b>Room ${esc(r)}</b><small>${rc[r]} slots</small></span></button>`).join(''); }
    if (S.tab === 'date') html = dates.map((d) => { const p = dparts(d); return `<button class="tile dt${d.date === t ? ' today' : ''}${d.date < t ? ' past' : ''}" type="button" data-go="date-${esc(d.date)}"><span class="av"><span>${esc(p.d)}</span><i>${esc(p.m)}</i></span><span><b>${esc(d.day)}${rel(d.date) ? ' · ' + rel(d.date) : ''}</b><small>${d.slots} rooms · ${d.n} duties</small></span></button>`; }).join('');
    $('tiles').innerHTML = html || `<div class="empty">Nothing matches “${esc(S.q)}”.</div>`;
    show('home'); setHash('');
  }
  function show(id) { ['empty', 'view', 'home'].forEach((x) => { $(x).hidden = x !== id; }); }
  function setHash(h) { const want = h ? '#' + h : ''; if (location.hash !== want) history.replaceState(null, '', want || location.pathname + location.search); }

  function refresh() {
    $('dutySt').textContent = S.sched ? `✓ ${S.dutySrc} — ${S.sched.duties.length} duties, ${Parser.allFaculty(S.sched).length} faculty` : 'Not loaded';
    $('facSt').textContent = Object.keys(S.fac).length ? `✓ ${S.facSrc} — ${Object.keys(S.fac).length} members` : 'Not found in the duty file — please upload';
    $('facDrop').hidden = !!S.facBuiltIn;
    $('facNote').hidden = !S.facBuiltIn;
    $('facNote').textContent = S.facBuiltIn ? `✓ Faculty list found inside the duty file — ${Object.keys(S.fac).length} members` : '';
    { const c = cfg(); $('uniName').textContent = c.uni; $('deptName').textContent = c.dept; }
    if (S.sched) { const ds = S.sched.duties; $('metaLine').textContent = `${cfg().title} · ${ds[0].dateLabel} – ${ds[ds.length - 1].dateLabel}`; }
    route();
  }
  function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (S.sched) {
      if (/^fac-/.test(h)) return showFaculty(h.slice(4).toUpperCase());
      if (/^room-/.test(h)) { const r = Parser.allRooms(S.sched).find((x) => x.replace(/[^A-Za-z0-9-]/g, '') === h.slice(5)); if (r) return showRoom(r); }
      if (/^date-/.test(h)) return showDate(h.slice(5));
      if (h === 'ci') return showCI();
    }
    showHome();
  }

  /* Enter in search: open the single best match */
  function searchEnter() {
    const q = S.q.trim(); if (!q || !S.sched) return;
    const up = q.toUpperCase();
    if (Parser.allFaculty(S.sched).includes(up)) return go('fac-' + up);
    const room = Parser.allRooms(S.sched).find((r) => r.toUpperCase() === up.replace(/^ROOM\s*/, '')); if (room) return go('room-' + room.replace(/[^A-Za-z0-9-]/g, ''));
    const p = Parser.parseDate(q.length <= 5 ? q + '.' + new Date().getFullYear() : q);
    if (p) { const k = `${p.y}-${pad(p.m)}-${pad(p.d)}`; if (Parser.dateDuties(S.sched, k).length) return go('date-' + k); }
    const tiles = $('tiles').querySelectorAll('[data-go]'); if (tiles.length === 1) return go(tiles[0].dataset.go);
    showHome();
  }
  function go(h) { location.hash = h; }

  /* ---------- popup ---------- */
  function openDlg(ini) {
    const f = S.fac[ini];
    $('dlgIni').textContent = ini;
    $('dlgName').textContent = f ? f.name : 'Not in the faculty list';
    $('dlgDes').textContent = f ? [f.designation, f.subject].filter(Boolean).join(' · ') : (Object.keys(S.fac).length ? 'This initial is not in the faculty list.' : 'No faculty list loaded.');
    $('dlgPh').innerHTML = f ? f.phones.map((p) => `<a class="call" href="tel:${esc(p)}">${esc(p)} <span>Call</span></a>`).join('') : '';
    $('dlgMail').textContent = f && f.email ? f.email : '';
    const can = S.sched && Parser.allFaculty(S.sched).includes(ini) && !(S.cur && S.cur.kind === 'fac' && S.cur.key === ini);
    $('dlgView').hidden = !can; $('dlgView').dataset.ini = ini;
    $('dlg').hidden = false; $('dlgClose').focus();
  }
  const closeDlg = () => { $('dlg').hidden = true; };

  /* ---------- Google Calendar ---------- */
  const siteUrl = () => location.origin + location.pathname;
  function calStatus(msg, kind) { const el = $('calSt'); if (!el) return; el.hidden = !msg; el.className = 'calst' + (kind ? ' ' + kind : ''); el.textContent = msg || ''; }
  function inApp() { return !!window.AndroidBridge; }
  async function calSync(single) {
    if (!S.cur || S.cur.kind !== 'fac') return;
    if (inApp()) {
      if (AndroidBridge.openExternal) { AndroidBridge.openExternal(siteUrl() + '#fac-' + S.cur.key); calStatus('Opened in your browser — tap “Add to Google Calendar” there (Google sign-in does not work inside apps).'); }
      else calStatus('Google sign-in does not work inside this app. Open the website in Chrome and tap “Add to Google Calendar” there.', 'bad');
      return;
    }
    if (!S.gcid) { calStatus('Google Calendar is not set up yet. The site admin needs to add a Google Client ID in data/config.json (see README). You can use the .ics file meanwhile.', 'bad'); return; }
    const ini = S.cur.key; const ds = Parser.facultyDuties(S.sched, ini);
    const opts = { site: siteUrl(), title: cfg().title, today: todayKey(), onStep: (m) => calStatus(m) };
    try {
      if (single !== undefined) {
        const d = ds[single]; calStatus('Signing in to Google…');
        await DutyCal.addOne(S.gcid, ini, d, S.fac, opts);
        calStatus(`✓ Added ${d.dateLabel} ${d.shiftDisplay} (Room ${d.room}) with reminders at 9:00 PM the day before and 1 hour before.`, 'ok');
      } else {
        const r = await DutyCal.sync(S.gcid, ini, ds, S.fac, opts);
        calStatus(`✓ Google Calendar updated: ${r.added} added, ${r.updated} updated${r.removed ? ', ' + r.removed + ' removed (no longer in the list)' : ''}. Reminders: 9:00 PM the day before and 1 hour before. Tap again any time the list changes.`, 'ok');
      }
    } catch (e) { console.error(e); calStatus('⚠ ' + (e.message || 'Could not reach Google Calendar'), 'bad'); }
  }
  function icsDownload() {
    if (!S.cur || S.cur.kind !== 'fac') return;
    const ini = S.cur.key; const text = DutyCal.ics(ini, Parser.facultyDuties(S.sched, ini), S.fac, { site: siteUrl(), title: cfg().title, today: todayKey() });
    const name = `${ini}_Invigilation_${fileTag()}.ics`;
    if (inApp() && AndroidBridge.saveFile) { AndroidBridge.saveFile(btoa(unescape(encodeURIComponent(text))), name, 'text/calendar', true); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar' })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    calStatus('Downloaded ' + name + '. Open it to add the duties (with both reminders) to Apple Calendar, Outlook or Samsung Calendar. For Google Calendar use the blue button.', 'ok');
  }

  /* ---------- PDF ---------- */
  function buildPdf(cur) {
    const doc = PdfGen.newDoc(); const c = cfg();
    if (!cur) Parser.allFaculty(S.sched).forEach((ini, i) => { if (i) doc.addPage(); PdfGen.drawSheet(doc, PdfGen.facultyOpts(c, ini, Parser.facultyDuties(S.sched, ini), S.fac)); });
    else if (cur.kind === 'fac') PdfGen.drawSheet(doc, PdfGen.facultyOpts(c, cur.key, Parser.facultyDuties(S.sched, cur.key), S.fac));
    else if (cur.kind === 'room') PdfGen.drawSheet(doc, PdfGen.roomOpts(c, cur.key, Parser.roomDuties(S.sched, cur.key), S.fac));
    else if (cur.kind === 'ci') PdfGen.drawSheet(doc, PdfGen.ciOpts(c, Parser.ciRoster(S.sched), S.fac));
    else PdfGen.drawSheet(doc, PdfGen.dateOpts(c, cur.label, Parser.dateDuties(S.sched, cur.key), S.fac));
    return doc;
  }
  // inside the Android app, PDFs go through the native bridge (WebView cannot download blob: URLs)
  function savePdf(doc, name, openAfter) {
    if (window.AndroidBridge && AndroidBridge.savePdf) {
      AndroidBridge.savePdf(doc.output('datauristring').split(',')[1], name, !!openAfter); return true;
    }
    doc.save(name); return true;
  }
  const fileTag = () => (cfg().title.match(/(spring|summer|fall)\s*\d{4}/i) || ['Exam'])[0].replace(/\s+/g, '');
  const pdfName = (cur) => `${cur.kind === 'fac' ? cur.key : cur.kind === 'room' ? 'Room-' + cur.key : cur.kind === 'ci' ? 'Chief-Invigilators' : 'Date-' + cur.label.split(' ')[0]}_Invigilation_${fileTag()}.pdf`;

  /* ---------- events ---------- */
  wireUpload('dutyDrop', 'dutyFile', 'dutySt', loadDuty);
  wireUpload('facDrop', 'facFile', 'facSt', loadFac);
  $('q').addEventListener('input', () => { S.q = $('q').value; $('qx').hidden = !S.q; if (S.cur) setHash(''); showHome(); });
  $('qx').addEventListener('click', () => { $('q').value = S.q = ''; $('qx').hidden = true; showHome(); $('q').focus(); });
  $('searchForm').addEventListener('submit', (e) => { e.preventDefault(); $('q').blur(); searchEnter(); });
  $('homeLink').addEventListener('click', () => { $('q').value = S.q = ''; $('qx').hidden = true; showHome(); });
  document.querySelectorAll('.tab[data-tab]').forEach((b) => b.addEventListener('click', () => { S.tab = b.dataset.tab; store.set('tab', S.tab); showHome(); }));
  document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => { store.set('mode', b.dataset.mode); applyMode(); }));
  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]'); if (g) { go(g.dataset.go); return; }
    const ini = e.target.closest('[data-ini]'); if (ini) { openDlg(ini.dataset.ini); return; }
    if (e.target.closest('#gcalBtn')) { calSync(); return; }
    if (e.target.closest('#icsBtn')) { icsDownload(); return; }
    const one = e.target.closest('[data-cal]'); if (one) { if (!$('calSt')) return; calSync(+one.dataset.cal); $('calSt').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    if (e.target === $('dlg')) closeDlg();
  });
  $('dlgClose').addEventListener('click', closeDlg);
  $('dlgView').addEventListener('click', () => { closeDlg(); go('fac-' + $('dlgView').dataset.ini); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDlg(); });
  $('backBtn').addEventListener('click', () => showHome());
  $('pdfBtn').addEventListener('click', () => { if (S.cur) savePdf(buildPdf(S.cur), pdfName(S.cur), false); });
  $('printBtn').addEventListener('click', () => {
    if (!S.cur) return; const doc = buildPdf(S.cur);
    if (window.AndroidBridge && AndroidBridge.printPdf) { AndroidBridge.printPdf(doc.output('datauristring').split(',')[1], pdfName(S.cur)); return; }
    doc.autoPrint();
    const w = window.open(doc.output('bloburl'), '_blank'); if (!w) doc.save(pdfName(S.cur));
  });
  $('allPdfBtn').addEventListener('click', () => { if (S.sched) savePdf(buildPdf(null), `All_Faculty_Invigilation_${fileTag()}.pdf`, false); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  $('clearBtn').addEventListener('click', async () => {
    ['sched', 'dutySrc', 'fac', 'facSrc'].forEach(store.del);
    Object.assign(S, { sched: null, fac: {}, dutySrc: '', facSrc: '', facBuiltIn: false, cur: null });
    await loadDefaults(); refresh();
  });
  window.addEventListener('hashchange', () => {
    if (location.hash === '#admin' || location.hash === '#user') { checkAdmin(); location.reload(); return; }
    closeDlg(); route();
  });

  /* ---------- start: admin's saved uploads, else the published files in data/ ---------- */
  async function loadDefaults() {
    let conf = null;
    try { const r = await fetch('data/config.json', { cache: 'no-cache' }); if (r.ok) conf = await r.json(); } catch (e) { /* no defaults */ }
    if (!conf) return;
    if (conf.university) S.uniDefault = conf.university;
    S.gcid = conf.googleClientId || '';
    const get = async (p) => { const r = await fetch(p, { cache: 'no-cache' }); if (!r.ok) throw new Error(p); return r.arrayBuffer(); };
    try { if (!S.sched && conf.duty) await loadDuty(await get(conf.duty), conf.duty.split('/').pop(), false); } catch (e) { console.warn(e); }
    try { if (!Object.keys(S.fac).length && conf.faculty) await loadFac(await get(conf.faculty), conf.faculty.split('/').pop(), false); } catch (e) { console.warn(e); }
  }
  (async () => {
    if (ADMIN) {
      const sc = store.get('sched'); if (sc && sc.duties) { S.sched = sc; S.dutySrc = store.get('dutySrc') || 'saved upload'; }
      const fc = store.get('fac'); if (fc && Object.keys(fc).length) { S.fac = fc; S.facSrc = store.get('facSrc') || 'saved upload'; S.facBuiltIn = /\(built in\)$/.test(S.facSrc); }
    }
    await loadDefaults();
    refresh();
  })();
}
