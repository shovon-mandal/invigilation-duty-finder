/* Google Calendar sync + .ics export for one faculty's duties. window.DutyCal
 * Reminders on every duty: the previous day at 9:00 PM, and 1 hour before the start.
 */
(function (root) {
  'use strict';
  const TZ = 'Asia/Dhaka';
  const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
  const API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  const pad = (n) => String(n).padStart(2, '0');

  /** minutes before the start for: previous day 9:00 PM, and 1 hour before */
  function reminderMinutes(startMin) {
    const prevDay9pm = startMin + (24 * 60 - 21 * 60);   // from 21:00 yesterday to the start
    return [prevDay9pm, 60];
  }
  // stable id per faculty + date + shift (room changes update the same event). base32hex: 0-9 a-v
  function eventId(fac, d) {
    const s = `${fac}|${d.date}|${d.slot}`;
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0; h2 = Math.imul(h2 + s.charCodeAt(i), 2654435761) >>> 0; }
    return 'idf' + fac.toLowerCase().replace(/[^a-v0-9]/g, '') + h1.toString(16) + h2.toString(16);
  }
  const local = (date, min) => `${date}T${pad(Math.floor(min / 60))}:${pad(min % 60)}:00`;
  const who = (i, fac) => { const f = fac[i]; return f ? `${i} – ${f.name}${f.phones[0] ? ' (' + f.phones[0] + ')' : ''}` : i; };

  function toEvent(ini, d, fac, site, title) {
    const start = d.start < 9999 ? d.start : 9 * 60, end = d.end && d.end < 9999 ? d.end : start + 90;
    const lines = [
      title || 'Exam invigilation',
      `${d.dateLabel} ${d.day} · ${d.shiftDisplay}`,
      `Room ${d.room} · ${d.type}`,
      d.with.length ? 'Duty with: ' + d.with.map((i) => who(i, fac)).join(', ') : 'Alone in this room',
      !d.ci && d.ciInfo && d.ciInfo.length ? 'Chief invigilator: ' + d.ciInfo.map((c) => who(c.fac, fac) + ', Room ' + c.room).join('; ') : '',
      d.clash && d.clash.length ? '⚠ Time clash: also ' + d.clash.join(', ') : '',
      site ? 'Details: ' + site + '#fac-' + ini : '',
    ].filter(Boolean);
    const [r1, r2] = reminderMinutes(start);
    return {
      id: eventId(ini, d),
      summary: `${d.ci ? 'Chief Invigilator' : 'Invigilation'} · Room ${d.room}${d.shift ? ' (' + d.shift + ')' : ''}`,
      location: `Room ${d.room}, NUBTK`,
      description: lines.join('\n'),
      start: { dateTime: local(d.date, start), timeZone: TZ },
      end: { dateTime: local(d.date, end), timeZone: TZ },
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: r1 }, { method: 'popup', minutes: r2 }] },
      extendedProperties: { private: { idfFac: ini } },
      colorId: d.ci ? '11' : '9',
      status: 'confirmed',
    };
  }

  /* ---------- Google sign-in (Google Identity Services, loaded on first use) ---------- */
  let gisPromise = null, tokenClient = null, token = null, tokenExp = 0;
  function loadGis() {
    if (root.google && root.google.accounts && root.google.accounts.oauth2) return Promise.resolve();
    if (!gisPromise) gisPromise = new Promise((ok, bad) => {
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = ok; s.onerror = () => { gisPromise = null; bad(new Error('Could not load Google sign-in. Check the internet connection.')); };
      document.head.appendChild(s);
    });
    return gisPromise;
  }
  async function getToken(clientId) {
    if (token && Date.now() < tokenExp - 60e3) return token;
    await loadGis();
    return new Promise((ok, bad) => {
      tokenClient = root.google.accounts.oauth2.initTokenClient({
        client_id: clientId, scope: SCOPE,
        callback: (r) => { if (r.error) return bad(new Error(r.error_description || r.error)); token = r.access_token; tokenExp = Date.now() + (+r.expires_in || 3600) * 1000; ok(token); },
        error_callback: (e) => bad(new Error(e && e.type === 'popup_closed' ? 'Google sign-in was closed.' : (e && e.message) || 'Google sign-in failed.')),
      });
      tokenClient.requestAccessToken({ prompt: token ? '' : 'consent' });
    });
  }
  async function api(method, url, body) {
    const r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 204) return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error((j.error && j.error.message) || 'Google Calendar error ' + r.status); e.status = r.status; throw e; }
    return j;
  }
  async function upsert(ev) {
    try { return await api('POST', API, ev); }
    catch (e) {
      if (e.status !== 409) throw e;                                  // already there (or deleted earlier): update it
      return api('PUT', `${API}/${ev.id}`, ev);
    }
  }

  /** Add or update every upcoming duty; remove calendar events for duties that are no longer in the list.
   *  onStep(text) reports progress. Returns {added, updated, removed}. */
  async function sync(clientId, ini, duties, fac, opts) {
    const o = opts || {}; const step = o.onStep || (() => {});
    if (!clientId) throw new Error('Google Calendar is not set up yet (no Client ID in data/config.json).');
    step('Signing in to Google…');
    await getToken(clientId);
    const today = o.today;
    const want = duties.filter((d) => !today || d.date >= today).map((d) => toEvent(ini, d, fac, o.site, o.title));
    step('Checking your calendar…');
    const have = {}; let page = '';
    do {
      const q = `${API}?privateExtendedProperty=${encodeURIComponent('idfFac=' + ini)}&maxResults=250&singleEvents=true${today ? '&timeMin=' + encodeURIComponent(today + 'T00:00:00+06:00') : ''}${page ? '&pageToken=' + page : ''}`;
      const r = await api('GET', q); (r.items || []).forEach((e) => { have[e.id] = e; }); page = r.nextPageToken || '';
    } while (page);
    let added = 0, updated = 0, removed = 0, i = 0;
    for (const ev of want) {
      step(`Saving ${++i} of ${want.length}…`);
      if (have[ev.id]) { await api('PUT', `${API}/${ev.id}`, ev); updated++; } else { await upsert(ev); added++; }
      delete have[ev.id];
    }
    if (o.single !== true) for (const id of Object.keys(have)) { await api('DELETE', `${API}/${id}`); removed++; }
    return { added, updated, removed };
  }
  async function addOne(clientId, ini, d, fac, opts) {
    if (!clientId) throw new Error('Google Calendar is not set up yet (no Client ID in data/config.json).');
    await getToken(clientId);
    const ev = toEvent(ini, d, fac, (opts || {}).site, (opts || {}).title);
    await upsert(ev);
    return ev;
  }

  /* ---------- .ics (Apple Calendar, Outlook, Samsung Calendar… keep both reminders) ---------- */
  function ics(ini, duties, fac, opts) {
    const o = opts || {};
    const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const fold = (l) => { const out = []; while (l.length > 74) { out.push(l.slice(0, 74)); l = ' ' + l.slice(74); } out.push(l); return out.join('\r\n'); };
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NUBTK CSE//Invigilation Duty Finder//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:Invigilation – ${ini}`,
      'BEGIN:VTIMEZONE', 'TZID:Asia/Dhaka', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0600', 'TZOFFSETTO:+0600', 'TZNAME:+06', 'END:STANDARD', 'END:VTIMEZONE'];
    duties.filter((d) => !o.today || d.date >= o.today).forEach((d) => {
      const ev = toEvent(ini, d, fac, o.site, o.title);
      const dt = (x) => x.dateTime.replace(/[-:]/g, '');
      L.push('BEGIN:VEVENT', `UID:${ev.id}@nubtk-duty-finder`, `DTSTAMP:${stamp}`, `DTSTART;TZID=Asia/Dhaka:${dt(ev.start)}`, `DTEND;TZID=Asia/Dhaka:${dt(ev.end)}`,
        `SUMMARY:${esc(ev.summary)}`, `LOCATION:${esc(ev.location)}`, `DESCRIPTION:${esc(ev.description)}`);
      ev.reminders.overrides.forEach((r, k) => L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(k === 0 ? 'Invigilation tomorrow' : 'Invigilation in 1 hour')}`, `TRIGGER:-PT${r.minutes}M`, 'END:VALARM'));
      L.push('END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }

  const api_ = { sync, addOne, ics, toEvent, eventId, reminderMinutes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api_; else root.DutyCal = api_;
})(typeof window !== 'undefined' ? window : globalThis);
