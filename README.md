# Invigilation Duty Finder

A static web app (works on GitHub Pages) for exam invigilation duty lists.

- **Upload the duty list** — Excel (`.xlsx/.xls`), CSV or PDF. Works with the department's matrix format
  (rows = date + shift, columns = faculty initials, cells = room, `+ CI` = Chief Invigilator, `Others` column like `MTN(110)`),
  and also with a simple list format (`Date | Shift | Room | Faculty`).
- **Upload the faculty list** — Excel, CSV or PDF with name, initial (acronym) and mobile number.
- **Search** by faculty initial, name or room number.
- **Faculty sheet** — date, shift & time, room, duty type, *Duty With* (initial big, name + phone small), CI.
- **Room sheet** — every slot in that room with all invigilators and the CI.
- Tap any initial to see full name, designation and phone.
- **Download PDF / Print** — always exactly one A4 page (rows shrink to fit). "Download all faculty" gives one page per faculty.

Everything runs in the browser. Visitors only search and download; the upload boxes appear only in admin mode (open the site with `#admin` at the end of the URL, `#user` to leave). Uploads stay in that one browser — to change what everyone sees, update the files in `data/`.

## Default data for everyone
`data/config.json` tells the site which files to load for visitors who have not uploaded anything:

```json
{ "university": "Northern University of Business and Technology Khulna",
  "duty": "data/Fall26-MidTerm_Invigilator_List.xlsx",
  "faculty": null }
```

For a new exam, put the new file in `data/` and change `duty`.
`faculty` is `null` on purpose: on a public repo, a faculty list file would make every phone number public.
Set it (e.g. `"data/faculty.pdf"`) only if that is acceptable.

## Run locally
```
python3 -m http.server 8000   # then open http://localhost:8000
```

## Files
- `index.html` — page and styles
- `js/parser.js` — reads duty / faculty lists (Excel grid or PDF text positions)
- `js/pdfgen.js` — one-page A4 PDF with jsPDF
- `js/app.js` — UI, search, uploads
