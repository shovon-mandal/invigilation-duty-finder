/* .ics calendar export for one faculty's duties. window.DutyCal
 * Reminders on every duty: the previous day at 9:00 PM, and 1 hour before the start.
 */
(function (root) {
  'use strict';
  const TZ = 'Asia/Dhaka';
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
    };
  }

  /* ---------- .ics ---------- */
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

  const api_ = { ics, toEvent, eventId, reminderMinutes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api_; else root.DutyCal = api_;
})(typeof window !== 'undefined' ? window : globalThis);
