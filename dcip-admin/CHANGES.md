# DCIP admin – changes (11 Nov 2026)

Files: `Code.gs` (Apps Script backend) and `admin.html` (admin page, same API address inside).

## Deploy
1. Apps Script: replace the whole file with `Code.gs`, run **setup** once (adds the new columns: Sessions "Reporting Time", Applications "Board Order"), then Deploy > Manage deployments > New version.
2. Cloudflare Pages: replace the admin page with `admin.html`.

## What changed
- Interview session: **Reporting time** field; one link field that reads **Location link** (in person) or **Meeting link** (online).
- E-mail template (Interview schedule): `Dear {{name}}`, `Reporting Time: {{reportingTime}}`, `{{location}}` (venue + location link for in person; meeting link only for online), originals only (no attested copies, no photo ID), contact line uses `{{phone}}` / `{{contactEmail}}`. New placeholders: `{{reportingTime}}`, `{{location}}`.
- Removed: Callers tab, My calls, Banners, call chart, caller assignment, "confirmed on the call" filter, caller accounts/sign-in.
- New **Display board** tab; **Queue no.** column + "Number by arrival" on the Attendance sheet.
- New **Import call report** (Interviews tab): reads the RING "Detailed List" sheet, previews, then updates confirmation, call note, and (if the columns exist) mode and session.
- Admin load: slow Google lookups cached; `getAdminState` now reports where time goes (browser console: "DCIP server timings").
