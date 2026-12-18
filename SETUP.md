# Happy Hill Tracker — connect the Google Sheet (about 10 minutes)

The site (Cloudflare) talks to a small Google Apps Script that sits on your Google Sheet.
The sheet stays private; people only reach it by signing in through the site.

## 1. Create the sheet and paste the script
1. Go to https://sheets.new and name the sheet **Happy Hill Tracker Data**.
2. Menu **Extensions → Apps Script**.
3. Delete the sample code, then paste the whole of `apps-script/Code.gs` from this repo. Save (Ctrl+S).

## 2. Create the tabs and sample accounts
1. In the Apps Script editor, pick the function **setup** in the toolbar and click **Run**.
2. Approve the permissions when asked (Advanced → Go to project → Allow).
3. Go back to the sheet: you should now see the tabs Users, Colleges, Homes, Activities, Followups, MoUs, Reviews, Resources, Logs, Settings.

Sample accounts (password for all: `NK@12345`):

| Role | Email |
|---|---|
| Super Admin | superadmin@example.org |
| Admin / Intern | admin@example.org |
| District Administration | district@example.org |
| College Coordinator | coordinator1@example.org |
| Welfare Home | home1@example.org |

## 3. Publish it as a web app
1. Click **Deploy → New deployment → ⚙ Select type → Web app**.
2. **Execute as:** Me. **Who has access:** Anyone.
3. Click **Deploy** and copy the **Web app URL** (ends in `/exec`).

## 4. Point the site at it
1. In the GitHub repo, open `js/config.js` and edit it.
2. Paste the URL: `API_URL: 'https://script.google.com/macros/s/.../exec',`
3. Commit. Cloudflare redeploys by itself in about a minute.

## Good to know
- **Changing the script later:** after editing Code.gs choose **Deploy → Manage deployments → ✏ → Version: New version → Deploy**. The URL stays the same.
- **Real people:** add them from the **Users** page (Admin or Super Admin). New users get the default password and must change it at first sign-in. Disable or delete the sample accounts before going live, and set `SHOW_SAMPLE_ACCOUNTS: false` in `config.js`.
- **Passwords** are stored as salted hashes, never as plain text. Five wrong attempts lock an email for 15 minutes. Sessions last 12 hours and survive page refreshes.
- **Never share the sheet itself** with coordinators. They only use the site.
- **Audit log** is the `Logs` tab and the Audit Log page (Super Admin only).

## Updating an existing setup (new versions of Code.gs)
1. In the sheet: **Extensions → Apps Script**, replace the code with the new `apps-script/Code.gs`, save.
2. Run **setup** once more. It only adds missing tabs (for example **Requests** and **Messages**) and never touches existing data.
3. **Deploy → Manage deployments → ✏ → Version: New version → Deploy.** The web app URL stays the same.

## Why the portal must be connected to the sheet
Until `API_URL` is set in `js/config.js`, the portal runs in **preview mode**: sample data is saved only in the browser of the device being used, so nothing is shared between colleges, homes and the District. Once connected, everything an activity, follow-up or request records is stored in the sheet and every login sees what its role is allowed to see.

## Editing the home page
The public home page is `index.html`; the tracker sign-in is `portal.html`. All the words, dates, colleges, events and reports on the home page come from **`js/landing-data.js`**, so you only edit that file.
- Items marked `sample: true` are placeholders and show a small "Sample" tag. Replace them with real entries, then set `SHOW_SAMPLE_TAGS: false`.
- **Photos:** put images in `assets/gallery/` and set `image: 'assets/gallery/name.jpg'` on an activity or event. Use only photographs taken with consent, and never show residents' names or identifiable faces.
- **Reports:** set `file: 'assets/reports/name.pdf'` (or a link) and the card turns into a Download button.
- **Events and activities:** use `date: '2026-12-04'` for real entries.

## Christmas gifts (gifts.html, gifts-admin.html)

Why the page shows "AUTH" or "could not record your pledge": the live Apps Script is still the old version. The gift code only works after steps 1 and 2.

1. Paste the updated `apps-script/Code.gs` into the script, run `setup` once (it adds the `GiftPledges` tab), then Deploy > Manage deployments > pencil > Version: New version > Deploy.
2. Run `giftEmailTest` once and approve the email permission. It sends the three emails (acknowledgement, payment details, thank-you) to the script owner's own address, so you can see them.
3. Open `gifts-admin.html`, sign in with an admin account, click "Payment details (shops)", add each shop's account and choose which shop supplies which gift. Save.
4. Flow: the donor pledges and gets an acknowledgement email. The admin calls them, then clicks "Email shop payment details" (status becomes Awaiting payment). The donor pays the shop directly. When the shop confirms, click "Shop confirmed: mark paid and email thanks".
5. Pledges are accepted up to 1.5 x the real need (`GIFT_BUFFER` in `Code.gs`, `buffer` in `js/gifts-data.js`; keep them equal). Decline a pledge that never completes to release its items.
6. Prices and quantities live in two places that must match: `GIFT_ITEMS` in `Code.gs` and `items` in `js/gifts-data.js`.
7. Amazon items: fill `amazon.items` (name, price, img, url) in `js/gifts-data.js`. The section appears once there is at least one.
8. Emails come from the account that owns the script (about 100 a day on a free Google account). Each pledge sends one email, so 100 pledges a day is the limit.

## Try the gifts flow without the Google script (demo mode)

Add `?demo=1` to the address: `/gifts?demo=1` for donors, `/gifts-admin?demo=1` for the team. It runs the real server code from `apps-script/Code.gs` inside your browser against a pretend sheet kept only in that browser. No data goes to Google and no email is sent; the three emails appear in a "Demo outbox" on the admin page. Use "Reset demo" in the yellow bar to start over. Real use needs the Apps Script steps above.
