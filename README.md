# Invigilation Duty Finder

## Quick links
| What | Link |
|---|---|
| 🌐 Website (everyone) | https://shovon-mandal.github.io/invigilation-duty-finder/ |
| 🔑 Admin mode (upload boxes) | https://shovon-mandal.github.io/invigilation-duty-finder/#admin |
| 🚪 Leave admin mode | https://shovon-mandal.github.io/invigilation-duty-finder/#user |
| 👤 Example: one faculty | https://shovon-mandal.github.io/invigilation-duty-finder/#fac-SM |
| 🚪 Example: one room | https://shovon-mandal.github.io/invigilation-duty-finder/#room-106 |
| 📁 Published data files | https://github.com/shovon-mandal/invigilation-duty-finder/tree/main/data |
| ✏️ Change the default duty file | https://github.com/shovon-mandal/invigilation-duty-finder/edit/main/data/config.json |
| ⬆️ Upload a new file to `data/` | https://github.com/shovon-mandal/invigilation-duty-finder/upload/main/data |
| ⚙️ GitHub Pages settings | https://github.com/shovon-mandal/invigilation-duty-finder/settings/pages |

Any faculty page can be shared as `…/#fac-INITIAL`, any room as `…/#room-NUMBER`.

A static web app (works on GitHub Pages) for exam invigilation duty lists.

- **Upload the duty list** — Excel (`.xlsx/.xls`), CSV or PDF. Works with the department's matrix format
  (rows = date + shift, columns = faculty initials, cells = room, `+ CI` = Chief Invigilator, `Others` column like `MTN(110)`),
  and also with a simple list format (`Date | Shift | Room | Faculty`).
- **Faculty list** — if the duty file already contains it (an extra Excel sheet or extra PDF page with name, initial and mobile number), it is picked up automatically and the separate faculty upload box is hidden. Otherwise the box appears so you can upload it separately (Excel, CSV or PDF).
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
Note: if the duty file itself contains the faculty list (like the published PDF with a faculty page), putting it in `data/` makes those phone numbers public too.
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
