# Invigilation Duty Finder

## Quick links
| What | Link |
|---|---|
| 🌐 Website (everyone) | https://shovon-mandal.github.io/invigilation-duty-finder/ |
| 🔑 Admin mode (upload boxes) | https://shovon-mandal.github.io/invigilation-duty-finder/#admin |
| 🚪 Leave admin mode | https://shovon-mandal.github.io/invigilation-duty-finder/#user |
| 👤 Example: one faculty | https://shovon-mandal.github.io/invigilation-duty-finder/#fac-SM |
| 🚪 Example: one room | https://shovon-mandal.github.io/invigilation-duty-finder/#room-106 |
| 🧑‍✈️ Chief invigilator list | https://shovon-mandal.github.io/invigilation-duty-finder/#ci |
| 📅 Example: one date | https://shovon-mandal.github.io/invigilation-duty-finder/#date-2026-12-15 |
| 📁 Published data files | https://github.com/shovon-mandal/invigilation-duty-finder/tree/main/data |
| ✏️ Change the default duty file | https://github.com/shovon-mandal/invigilation-duty-finder/edit/main/data/config.json |
| ⬆️ Upload a new file to `data/` | https://github.com/shovon-mandal/invigilation-duty-finder/upload/main/data |
| 📱 Android app (APK) | https://github.com/shovon-mandal/invigilation-duty-finder/releases/latest/download/NUBTK-Duty-Finder.apk |
| 🔧 APK builds | https://github.com/shovon-mandal/invigilation-duty-finder/actions |
| ⚙️ GitHub Pages settings | https://github.com/shovon-mandal/invigilation-duty-finder/settings/pages |

Any faculty page can be shared as `…/#fac-INITIAL`, any room as `…/#room-NUMBER`, any date as `…/#date-YYYY-MM-DD`.

A static web app (works on GitHub Pages) for exam invigilation duty lists.

- **Upload the duty list** — Excel (`.xlsx/.xls`), CSV or PDF. Works with the department's matrix format
  (rows = date + shift, columns = faculty initials, cells = room, `+ CI` = Chief Invigilator, `Others` column like `MTN(110)`),
  and also with a simple list format (`Date | Shift | Room | Faculty`).
- **Faculty list** — if the duty file already contains it (an extra Excel sheet or extra PDF page with name, initial and mobile number), it is picked up automatically and the separate faculty upload box is hidden. Otherwise the box appears so you can upload it separately (Excel, CSV or PDF).
- **Search** by faculty initial, name or room number.
- **Faculty sheet** — date, shift & time, room, duty type, *Duty With* (initial big, name + phone small), CI.
- **Room sheet** — every slot in that room with all invigilators and the CI.
- **Date view** — every shift and room on one day, with that day's chief invigilators and a Call button.
- **CI list** — who is chief invigilator for every shift, their room, name and phone (one-page PDF too).
- The CI shown for a duty is the chief invigilator of that whole shift (whichever room they sit in).
- Phones get cards (next duty highlighted, tap to call); larger screens get the printed-sheet look. Switch with Cards / Sheet.
- Tap any initial to see full name, designation and phone.
- **Download PDF / Print** — always exactly one A4 page (rows shrink to fit). "Download all faculty" gives one page per faculty.

Everything runs in the browser. Visitors only search and download; the upload boxes appear only in admin mode (open the site with `#admin` at the end of the URL, `#user` to leave). Uploads stay in that one browser — to change what everyone sees, update the files in `data/`.

## Default data for everyone
`data/config.json` tells the site which files to load for visitors who have not uploaded anything:

```json
{ "university": "Northern University of Business and Technology Khulna",
  "duty": "data/Fall26-MidTerm_Invigilator_List.xlsx",
  "faculty": "data/Fall_2026_Faculty_List.pdf" }
```

For a new exam, put the new file in `data/` and change `duty`.
Note: if the duty file itself contains the faculty list (like the published PDF with a faculty page), putting it in `data/` makes those phone numbers public too.
`faculty` can be `null` if the duty file already contains the faculty list.

## Run locally
```
python3 -m http.server 8000   # then open http://localhost:8000
```

## Files
- `index.html` — page and styles
- `js/parser.js` — reads duty / faculty lists (Excel grid or PDF text positions)
- `js/pdfgen.js` — one-page A4 PDF with jsPDF
- `js/app.js` — UI, search, uploads

## Android app
- **APK:** built by GitHub Actions (`.github/workflows/apk.yml`) whenever `android/` changes (or run it by hand from the Actions tab), and attached to the latest Release.
  The app is a thin WebView around the website, so website updates reach the app without a new APK.
  PDFs are saved to Downloads, Print uses Android printing, Call buttons open the dialer.
- **Without APK:** open the website in Chrome → ⋮ → *Install app* / *Add to Home screen*. It works offline after the first visit.
- **Signing:** no key is stored in the repo. For APK updates that install over the old app, add two repository secrets
  (Settings → Secrets and variables → Actions): `ANDROID_KEYSTORE_B64` (base64 of a .jks/.keystore file) and `ANDROID_KEYSTORE_PASS`.
  Without them each build uses a one-off key, so a newer APK needs the old app uninstalled first.

## Google Calendar
On a faculty page, **Add to Google Calendar** adds every upcoming duty to the visitor's own Google Calendar with two reminders:
**9:00 PM the evening before** and **1 hour before**. Tapping it again later updates changed duties and removes ones that are gone.
Each duty card also has **+ Calendar** for a single duty. **.ics file** gives the same events (with both reminders) for Apple Calendar, Outlook or Samsung Calendar.
Inside the Android app the button opens the site in Chrome, because Google does not allow sign-in inside apps.

One-time setup (site admin):
1. https://console.cloud.google.com/ → create a project (e.g. *NUBTK Duty Finder*).
2. APIs & Services → Library → enable **Google Calendar API**.
3. OAuth consent screen → External → app name, support email → add scope `.../auth/calendar.events` → Publish (or add colleagues as test users).
4. Credentials → Create credentials → OAuth client ID → *Web application* → Authorized JavaScript origins: `https://shovon-mandal.github.io`.
5. Copy the Client ID into `data/config.json` → `"googleClientId": "....apps.googleusercontent.com"`.

The Client ID is not a secret; there is no client secret in this site.
