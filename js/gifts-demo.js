/* Demo mode for the gifts pages: add ?demo=1 to the address.
   It runs the REAL server code from apps-script/Code.gs inside the browser, against a pretend sheet kept in this browser only.
   Nothing is sent to Google, no real email is sent, and nothing touches the live data. Emails land in a demo outbox on the admin page. */
(function () {
  'use strict';
  if (!/[?&]demo=1\b/.test(location.search)) return;
  window.HH_DEMO = true;
  const CFG = window.HH_CONFIG = window.HH_CONFIG || {};
  const FAKE = 'https://demo.invalid/exec';
  CFG.API_URL = FAKE;
  const LS = 'hh-demo-v1', OUT = 'hh-demo-outbox-v1';
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const db = get(LS, { sheets: {}, props: {} });
  const saveDb = () => put(LS, db);

  function sheet(name, header) {
    const rows = db.sheets[name] || (db.sheets[name] = [header || []]);
    const S = {
      getLastRow: () => rows.length, getMaxRows: () => 1000,
      getRange(r, c, nr, nc) {
        nr = nr || 1; nc = nc || 1;
        return {
          getValues() { const o = []; for (let i = 0; i < nr; i++) { const row = rows[r - 1 + i] || [], a = []; for (let j = 0; j < nc; j++) a.push(row[c - 1 + j] === undefined ? '' : row[c - 1 + j]); o.push(a); } return o; },
          setValues(v) { v.forEach((vr, i) => { const k = r - 1 + i; rows[k] = rows[k] || []; vr.forEach((x, j) => rows[k][c - 1 + j] = x); }); saveDb(); return this; },
          setNumberFormat() { return this; }, setFontWeight() { return this; }, setBackground() { return this; }
        };
      },
      appendRow(v) { rows.push(v); saveDb(); }
    };
    return S;
  }
  const cache = {};
  const stubs = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => (n === 'GiftPledges' || n === 'Logs') ? sheet(n, n === 'GiftPledges' ? window.__pledgeCols : []) : null }) },
    LockService: { getScriptLock: () => ({ waitLock() { }, releaseLock() { } }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => db.props[k] || null, setProperty: (k, v) => { db.props[k] = v; saveDb(); } }) },
    MailApp: { sendEmail(o) { const out = get(OUT, []); out.unshift({ at: new Date().toISOString(), to: o.to, subject: o.subject, html: o.htmlBody, from: o.name }); put(OUT, out.slice(0, 40)); } },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'demo@example.org' }) },
    Utilities: { formatDate: d => new Date(d).toISOString().slice(0, 10), getUuid: () => 'demo', sleep() { } },
    ContentService: {}, Logger: { log() { } }, DriveApp: {}
  };

  let ready;
  function load() {
    return ready || (ready = fetch('apps-script/Code.gs').then(r => { if (!r.ok) throw new Error('Could not load the server code'); return r.text(); }).then(code => {
      const names = Object.keys(stubs);
      const fn = new Function(...names, code + '\n;return { T: T, giftStats_: giftStats_, giftPledge_: giftPledge_, giftList_: giftList_, giftUpdate_: giftUpdate_, giftThank_: giftThank_, giftSendPay_: giftSendPay_, giftPaySave_: giftPaySave_ };');
      const api = fn(...names.map(n => stubs[n]));
      window.__pledgeCols = api.T.pledges.cols;
      if (!db.props.HH_GIFT_PAY) {                                   // sample shops so "Email shop payment details" works straight away
        db.props.HH_GIFT_PAY = JSON.stringify({
          shops: [{ id: 'S1', name: 'Sample Sports Shop (demo)', holder: 'Sample Sports Traders', bank: 'Sample Bank, Kozhikode', account: '0000 0000 0000', ifsc: 'SAMP0000001', upi: 'sample@bank', note: 'Demo details only.' },
            { id: 'S2', name: 'Sample Cycle Mart (demo)', holder: 'Sample Cycle Mart', bank: 'Sample Bank, Kozhikode', account: '1111 1111 1111', ifsc: 'SAMP0000002', upi: 'cycles@bank' }],
          map: { boots: 'S1', football: 'S1', pump: 'S1', 'jigsaw-boards': 'S1', 'jigsaw-cards': 'S1', 'bicycle-small': 'S2', 'bicycle-big': 'S2', 'water-filter': 'S1' }
        });
        saveDb();
      }
      sheet('GiftPledges', api.T.pledges.cols);
      return api;
    }));
  }

  const admin = { role: 'admin', name: 'Demo Admin' };
  const realFetch = window.fetch.bind(window);
  window.fetch = async function (url, opts) {
    if (String(url) !== FAKE) return realFetch(url, opts);
    let out;
    try {
      const A = await load(), req = JSON.parse(opts.body), a = req.action;
      if (a === 'login') out = { ok: true, token: 'demo', mustChange: false, user: admin };
      else if (a === 'giftStats') out = A.giftStats_();
      else if (a === 'giftPledge') out = A.giftPledge_(req);
      else if (a === 'giftList') out = A.giftList_(admin);
      else if (a === 'giftUpdate') out = A.giftUpdate_(admin, req);
      else if (a === 'giftThank') out = A.giftThank_(admin, req);
      else if (a === 'giftSendPay') out = A.giftSendPay_(admin, req);
      else if (a === 'giftPaySave') out = A.giftPaySave_(admin, req);
      else throw new Error('Unknown action');
    } catch (e) { out = { ok: false, error: String(e && e.message ? e.message : e) }; }
    return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json' } });
  };
  try { if (/gifts-admin/.test(location.pathname)) sessionStorage.setItem('hh-token', 'demo'); } catch (e) { }

  window.HH_DEMO_OUTBOX = () => get(OUT, []);
  window.HH_DEMO_RESET = () => { localStorage.removeItem(LS); localStorage.removeItem(OUT); localStorage.removeItem('hh-gift-basket-v1'); location.reload(); };

  document.addEventListener('DOMContentLoaded', () => {
    const b = document.createElement('div');
    b.setAttribute('role', 'note');
    b.style.cssText = 'position:relative;z-index:999;background:#f6c945;color:#3d2f00;font:600 13.5px Inter,sans-serif;padding:8px 16px;text-align:center';
    b.innerHTML = 'DEMO MODE. Nothing here is real: no data is saved to the live system and no email is sent. <button type="button" style="margin-left:10px;border:1.5px solid #3d2f00;background:none;border-radius:999px;padding:2px 12px;font:inherit;cursor:pointer">Reset demo</button>';
    b.querySelector('button').onclick = () => { if (confirm('Clear all demo pledges and emails?')) window.HH_DEMO_RESET(); };
    document.body.insertBefore(b, document.body.firstChild);
  });
})();
