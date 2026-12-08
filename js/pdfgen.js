/* One-page A4 PDF sheets (jsPDF). window.PdfGen */
(function (root) {
  'use strict';
  const BLUE = [46, 117, 182], LIGHT = [111, 168, 220], PALE = [234, 242, 250], RED = [192, 0, 0], INK = [20, 20, 20], GREY = [90, 90, 90], LINE = [60, 60, 60];
  const PAGE_W = 210, PAGE_H = 297, M = 12, W = PAGE_W - 2 * M;

  function fitText(doc, text, maxW, size, minSize) {
    let s = size; doc.setFontSize(s);
    while (s > (minSize || 5) && doc.getTextWidth(text) > maxW) { s -= 0.25; doc.setFontSize(s); }
    return s;
  }
  function band(doc, y, h, fill, text, size, color, bold) {
    doc.setFillColor(...fill); doc.rect(M, y, W, h, 'F');
    doc.setTextColor(...color); doc.setFont('helvetica', bold ? 'bold' : 'normal');
    fitText(doc, text, W - 6, size);
    doc.text(text, PAGE_W / 2, y + h / 2, { align: 'center', baseline: 'middle' });
  }

  /** Draw one sheet on the current page.
   *  o = { uni, dept, title, info:[[label,value,sub?],[label,value]], cols:[{h,w,kind,align}], rows:[[cell...]], fac:{INI:{name,phones}}, footer }
   *  cell kinds: 'text' (string) | 'people' (array of initials, with name+phone) | 'ci' (array of initials, red) */
  function drawSheet(doc, o) {
    let y = M;
    band(doc, y, 10, BLUE, (o.uni || '').toUpperCase(), 13, [255, 255, 255], false); y += 10;
    doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); fitText(doc, o.dept || '', W, 10.5);
    doc.text(o.dept || '', PAGE_W / 2, y + 4.2, { align: 'center', baseline: 'middle' }); y += 8.5;
    band(doc, y, 9, LIGHT, (o.title || '').toUpperCase(), 12, [255, 255, 255], false); y += 9;

    // info strip
    const ih = 10; doc.setDrawColor(...LINE); doc.setLineWidth(0.25);
    const cw = [W * 0.22, W * 0.36, W * 0.2, W * 0.22];
    let x = M;
    [[o.info[0][0], false], [o.info[0][1], true], [o.info[1][0], false], [o.info[1][1], true]].forEach(([t, fill], i) => {
      if (fill) { doc.setFillColor(...PALE); doc.rect(x, y, cw[i], ih, 'F'); }
      doc.setFont('helvetica', 'bold'); doc.setTextColor(...INK);
      if (i === 1 && o.info[0][2]) {
        fitText(doc, t, cw[i] - 4, 12); doc.text(t, x + cw[i] / 2, y + 3.8, { align: 'center', baseline: 'middle' });
        doc.setFont('helvetica', 'normal'); doc.setTextColor(...GREY); fitText(doc, o.info[0][2], cw[i] - 4, 7);
        doc.text(o.info[0][2], x + cw[i] / 2, y + 7.6, { align: 'center', baseline: 'middle' });
      } else {
        fitText(doc, String(t), cw[i] - 4, fill ? 12 : 10);
        doc.text(String(t), fill ? x + cw[i] / 2 : x + cw[i] - 2, y + ih / 2, { align: fill ? 'center' : 'right', baseline: 'middle' });
      }
      x += cw[i];
    });
    y += ih;

    // table header
    const hh = 9; doc.setFillColor(...BLUE); doc.rect(M, y, W, hh, 'F');
    x = M; doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold');
    o.cols.forEach((c) => { fitText(doc, c.h, c.w - 2, 10); doc.text(c.h, x + c.w / 2, y + hh / 2, { align: 'center', baseline: 'middle' }); x += c.w; });
    y += hh;

    // rows — always fit on this one page
    const n = Math.max(o.rows.length, 1);
    const avail = PAGE_H - M - 7 - y;
    const rh = Math.min(13.5, avail / n);
    const f = Math.min(1, rh / 11.5);
    const top = y;
    o.rows.forEach((r, ri) => {
      x = M;
      if (ri % 2 === 1) { doc.setFillColor(247, 250, 253); doc.rect(M, y, W, rh, 'F'); }
      o.cols.forEach((c, ci) => { cell(doc, c, r[ci], x, y, c.w, rh, f, o.fac || {}); x += c.w; });
      y += rh;
    });
    if (!o.rows.length) {
      doc.setFont('helvetica', 'italic'); doc.setFontSize(10); doc.setTextColor(...GREY);
      doc.text('No duty found.', PAGE_W / 2, y + rh / 2, { align: 'center', baseline: 'middle' }); y += rh;
    }
    // grid lines
    doc.setDrawColor(...LINE); doc.setLineWidth(0.25);
    doc.rect(M, top - hh, W, y - top + hh);
    for (let ry = top; ry < y - 0.01; ry += rh) doc.line(M, ry, M + W, ry);
    x = M; o.cols.slice(0, -1).forEach((c) => { x += c.w; doc.line(x, top - hh, x, y); });

    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...GREY);
    if (o.footer) doc.text(o.footer, M, PAGE_H - M + 2);
  }

  function cell(doc, c, v, x, y, w, h, f, fac) {
    const cx = x + w / 2, cy = y + h / 2;
    if (c.kind === 'people' || c.kind === 'ci' || c.kind === 'inline') {
      const list = (v || []).filter(Boolean);
      if (!list.length) return;
      if (c.kind === 'inline') {   // one line per person: INITIAL  Name · phone
        const lh = h / list.length;
        list.forEach((ini, i) => {
          const info = fac[ini]; const ly = y + lh * i + lh / 2;
          const big = Math.min(10.5, lh * 2.2) * Math.max(f, 0.7);
          doc.setFont('helvetica', 'bold'); doc.setTextColor(...RED); doc.setFontSize(big);
          doc.text(ini, x + 2, ly, { baseline: 'middle' });
          const iw = doc.getTextWidth(ini) + 3;
          const rest = info ? [info.name, info.phones && info.phones[0]].filter(Boolean).join('  ·  ') : '';
          if (rest) { doc.setFont('helvetica', 'normal'); doc.setTextColor(...INK); fitText(doc, rest, w - iw - 4, big * 0.82, 5); doc.text(rest, x + 2 + iw, ly, { baseline: 'middle' }); }
        });
        return;
      }
      if (c.kind === 'ci' && h < 8) {   // very tight rows: initials only
        doc.setFont('helvetica', 'bold'); doc.setTextColor(...RED);
        const t = list.join(', '); fitText(doc, t, w - 3, 10.5 * Math.max(f, 0.8));
        doc.text(t, cx, cy, { align: 'center', baseline: 'middle' }); return;
      }
      const per = Math.min(list.length, 3), lines = Math.ceil(list.length / per);
      const bw = w / per, bh = h / lines;
      list.forEach((ini, i) => {
        const bx = x + (i % per) * bw, by = y + Math.floor(i / per) * bh;
        person(doc, ini, fac[ini], bx, by, bw, bh, f / Math.sqrt(lines), c.kind === 'ci');
      });
      return;
    }
    const t = v == null ? '' : String(v);
    doc.setFont('helvetica', c.bold === false ? 'normal' : 'bold'); doc.setTextColor(...INK);
    fitText(doc, t, w - 3, 9.5 * Math.max(f, 0.75), 5);
    if (c.align === 'left') doc.text(t, x + 1.8, cy, { baseline: 'middle' });
    else doc.text(t, cx, cy, { align: 'center', baseline: 'middle' });
  }

  function person(doc, ini, info, x, y, w, h, f, red) {
    const big = 11 * Math.max(f, 0.6), small = 6.2 * Math.max(f, 0.7);
    const cx = x + w / 2;
    const name = info && info.name ? info.name : '';
    const phone = info && info.phones && info.phones.length ? info.phones[0] : '';
    doc.setFont('helvetica', 'normal'); doc.setFontSize(small);
    const nameLines = name ? doc.splitTextToSize(name, w - 1.5).slice(0, 2) : [];
    const lh = small * 0.3528 * 1.15, bigH = big * 0.3528;
    const total = bigH + (nameLines.length + (phone ? 1 : 0)) * lh + (nameLines.length ? 0.6 : 0);
    let ty = y + (h - total) / 2;
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...(red ? RED : INK)); doc.setFontSize(big);
    doc.text(ini, cx, ty + bigH * 0.82, { align: 'center' }); ty += bigH + 0.6;
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...GREY); doc.setFontSize(small);
    nameLines.forEach((l) => { doc.text(l, cx, ty + lh * 0.8, { align: 'center' }); ty += lh; });
    if (phone) doc.text(phone, cx, ty + lh * 0.8, { align: 'center' });
  }

  const FAC_COLS = [
    { h: 'Date & Day', w: 31, align: 'left' }, { h: 'Shift & Time', w: 37 }, { h: 'Room', w: 13 },
    { h: 'Duty Type', w: 24 }, { h: 'Duty With', w: 52, kind: 'people' }, { h: 'CI', w: 29, kind: 'ci' },
  ];
  const ROOM_COLS = [
    { h: 'Date & Day', w: 34, align: 'left' }, { h: 'Shift & Time', w: 40 }, { h: 'Invigilators', w: 84, kind: 'people' }, { h: 'CI', w: 28, kind: 'ci' },
  ];

  function facultyOpts(cfg, ini, duties, fac) {
    const info = fac[ini];
    return {
      uni: cfg.uni, dept: cfg.dept, title: cfg.title, fac,
      info: [['Faculty Code', ini, info ? [info.name, info.phones && info.phones[0]].filter(Boolean).join('  |  ') : ''], ['Total Duties', duties.length]],
      cols: FAC_COLS,
      rows: duties.map((d) => [`${d.dateLabel} ${d.day}`, d.shiftDisplay, d.room, d.type, d.with, d.ciList]),
      footer: cfg.footer,
    };
  }
  function roomOpts(cfg, room, slots, fac) {
    return {
      uni: cfg.uni, dept: cfg.dept, title: cfg.title, fac,
      info: [['Room', room, ''], ['Total Slots', slots.length]],
      cols: ROOM_COLS,
      rows: slots.map((d) => [`${d.dateLabel} ${d.day}`, d.shiftDisplay, d.facs, d.ciList]),
      footer: cfg.footer,
    };
  }
  const DATE_COLS = [
    { h: 'Shift & Time', w: 44 }, { h: 'Room', w: 16 }, { h: 'Invigilators', w: 98, kind: 'people' }, { h: 'CI', w: 28, kind: 'ci' },
  ];
  function dateOpts(cfg, label, slots, fac) {
    return {
      uni: cfg.uni, dept: cfg.dept, title: cfg.title, fac,
      info: [['Date', label, ''], ['Rooms in use', slots.length]],
      cols: DATE_COLS,
      rows: slots.map((d) => [d.shiftDisplay, d.room, d.facs, d.ciList]),
      footer: cfg.footer,
    };
  }
  const CI_COLS = [
    { h: 'Date & Day', w: 38, align: 'left' }, { h: 'Shift & Time', w: 44 }, { h: 'CI Room', w: 18 }, { h: 'Chief Invigilator', w: 86, kind: 'inline' },
  ];
  function ciOpts(cfg, rows, fac) {
    return {
      uni: cfg.uni, dept: cfg.dept, title: cfg.title, fac,
      info: [['List', 'Chief Invigilators', ''], ['Total Shifts', new Set(rows.map((d) => d.date + d.slot)).size]],
      cols: CI_COLS,
      rows: rows.map((d) => [`${d.dateLabel} ${d.day}`, d.shiftDisplay, d.room, [d.fac]]),
      footer: cfg.footer,
    };
  }
  function newDoc() { return new root.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' }); }

  root.PdfGen = { drawSheet, facultyOpts, roomOpts, dateOpts, ciOpts, newDoc };
})(typeof window !== 'undefined' ? window : globalThis);
