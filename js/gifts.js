/* Happy Hill Christmas gifts: catalogue, gift basket, suggestions, pledge form, thank-you */
(function () {
  'use strict';
  const G = window.HH_GIFTS, CFG = window.HH_CONFIG || {};
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const KEY = 'hh-gift-basket-v1', DKEY = 'hh-gift-donor-v1';

  /* ---------- illustrations (used until a photograph is added to an item) ---------- */
  const ART = {
    boots: '<path d="M26 84V44q0-8 8-8h26q6 0 8 6l5 12q14 6 38 10 22 5 24 20v8H26z" fill="#d2453a"/><path d="M26 84h96v10H26z" fill="#17301f"/><path d="M60 38l8 14M52 40l8 14M44 42l8 14" stroke="#fff" stroke-width="3" stroke-linecap="round"/><g fill="#f6c945"><rect x="34" y="94" width="6" height="8" rx="2"/><rect x="52" y="94" width="6" height="8" rx="2"/><rect x="92" y="94" width="6" height="8" rx="2"/><rect x="110" y="94" width="6" height="8" rx="2"/></g>',
    football: '<circle cx="80" cy="60" r="44" fill="#fff" stroke="#17301f" stroke-width="3"/><path d="M80 40l17 12-6 20H69l-6-20z" fill="#17301f"/><path d="M80 40V18M97 52l20-8M91 72l12 18M69 72L57 90M63 52L43 44" stroke="#17301f" stroke-width="3" stroke-linecap="round"/>',
    pump: '<rect x="50" y="98" width="60" height="10" rx="4" fill="#17301f"/><rect x="72" y="36" width="16" height="64" rx="4" fill="#2b78c2"/><rect x="66" y="26" width="28" height="10" rx="4" fill="#17301f"/><rect x="48" y="18" width="64" height="8" rx="4" fill="#d2453a"/><path d="M88 80q26 0 26 16" fill="none" stroke="#17301f" stroke-width="4" stroke-linecap="round"/>',
    jigsawBoards: '<g><rect x="24" y="18" width="52" height="46" rx="6" fill="#2f8f46"/><rect x="82" y="18" width="52" height="46" rx="6" fill="#f6c945"/><rect x="24" y="70" width="52" height="46" rx="6" fill="#d2453a"/><rect x="82" y="70" width="52" height="46" rx="6" fill="#2b78c2"/><g fill="#fff"><circle cx="79" cy="41" r="7"/><circle cx="107" cy="67" r="7"/><circle cx="79" cy="93" r="7"/><circle cx="50" cy="67" r="7"/></g></g>',
    jigsawCards: '<g transform="rotate(-8 80 62)"><rect x="34" y="22" width="64" height="80" rx="8" fill="#7050c8"/></g><g transform="rotate(5 80 62)"><rect x="46" y="18" width="64" height="80" rx="8" fill="#f6c945"/></g><rect x="56" y="22" width="64" height="80" rx="8" fill="#fff" stroke="#17301f" stroke-width="3"/><path d="M72 62h10a6 6 0 1112 0h10v16h-10a6 6 0 100 12H72z" fill="#2f8f46" stroke="#17301f" stroke-width="2"/>',
    bikeSmall: '<g fill="none" stroke="#17301f" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><circle cx="42" cy="84" r="22"/><circle cx="118" cy="84" r="22"/><path d="M42 84l22-34h34l20 34M64 50l14 34M98 50l-4-12h14M60 50l-4-8h-8" stroke="#d2453a"/></g><circle cx="78" cy="84" r="4" fill="#17301f"/>',
    bikeBig: '<g fill="none" stroke="#17301f" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><circle cx="38" cy="82" r="28"/><circle cx="122" cy="82" r="28"/><path d="M38 82l26-42h38l20 42M64 40l16 42M102 40l-4-14h14M60 40l-4-8h-10" stroke="#2b78c2"/></g><circle cx="80" cy="82" r="5" fill="#17301f"/>',
    filter: '<rect x="44" y="12" width="72" height="92" rx="14" fill="#e3f5de" stroke="#2f8f46" stroke-width="4"/><rect x="56" y="24" width="48" height="30" rx="8" fill="#2b78c2" opacity=".85"/><path d="M80 60q-10 14 0 22 10-8 0-22z" fill="#6cc2e8" stroke="#2b78c2" stroke-width="2"/><rect x="72" y="88" width="16" height="10" rx="3" fill="#17301f"/><rect x="40" y="104" width="80" height="8" rx="4" fill="#17301f"/>'
  };
  const artSvg = k => `<svg viewBox="0 0 160 120" aria-hidden="true">${ART[k] || ART.football}</svg>`;
  const thumb = it => it.img ? `<img src="${esc(it.img)}" alt="${esc(it.name)}" loading="lazy" data-art="${esc(it.art)}">` : artSvg(it.art);
  document.addEventListener('error', e => { const i = e.target; if (i && i.tagName === 'IMG' && i.dataset.art) { i.outerHTML = artSvg(i.dataset.art); } }, true);   // a missing photo falls back to the drawing

  /* ---------- state ---------- */
  const items = G.items.map(i => Object.assign({ raised: 0, cap: Math.ceil(i.need * (G.buffer || 1) - 1e-9) }, i));
  const byId = id => items.find(i => i.id === id);
  let basket = {};                     // id -> { qty, amount }
  let stats = { donors: 0, wall: [] };
  let live = false;                    // true once the backend answered
  let cat = 'all', sortBy = 'need', priceF = 'any', onlyNeed = true;
  const PRICES = [['any', 'Any price', 0, 1e9], ['u500', 'Under ₹500', 0, 500], ['u1k', '₹500 to ₹1,000', 500, 1000], ['u5k', '₹1,000 to ₹5,000', 1000, 5000], ['o5k', '₹5,000 and above', 5000, 1e9]];
  try { basket = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { basket = {}; }

  const goal = it => it.price * it.cap;
  const left = it => Math.max(0, goal(it) - it.raised);
  const maxQty = it => Math.floor(left(it) / it.price);
  const lineAmt = id => (basket[id] ? basket[id].amount : 0);
  function clean() {                    // drop or trim lines that no longer fit what is left
    Object.keys(basket).forEach(id => {
      const it = byId(id); if (!it) { delete basket[id]; return; }
      const l = basket[id];
      if (l.qty > 0) { l.qty = Math.min(l.qty, maxQty(it)); l.amount = l.qty * it.price; } else { l.amount = Math.min(l.amount, left(it)); }
      if (!(l.amount > 0)) delete basket[id];
    });
  }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(basket)); } catch (e) { } };
  const basketTotal = () => Object.keys(basket).reduce((s, id) => s + basket[id].amount, 0);
  const basketCount = () => Object.keys(basket).length;

  /* ---------- API ---------- */
  async function api(action, payload) {
    if (!CFG.API_URL) throw new Error('offline');
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 25000);
    try {
      const res = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action }, payload || {})), signal: ctl.signal });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error === 'AUTH' || /unknown action/i.test(j.error || '') ? 'service' : (j.error || 'Request failed'));
      return j;
    } finally { clearTimeout(t); }
  }
  async function loadStats() {
    try {
      const j = await api('giftStats');
      live = true;
      (j.items || []).forEach(s => { const it = byId(s.id); if (it) { it.raised = Number(s.raised) || 0; if (s.price) it.price = Number(s.price); if (s.need) it.need = Number(s.need); if (s.cap) it.cap = Number(s.cap); } });
      stats = { donors: j.donors || 0, wall: j.wall || [] };
    } catch (e) { live = false; }
    clean(); save(); paintAll();
  }

  /* ---------- hero numbers ---------- */
  function paintHero() {
    const g = items.reduce((s, i) => s + goal(i), 0), r = items.reduce((s, i) => s + Math.min(goal(i), i.raised), 0);
    const pct = g ? Math.round(r / g * 100) : 0;
    $('#ring-fill').style.strokeDashoffset = String(100 - pct);
    countTo($('#ring-pct'), pct, v => v + '%'); countTo($('#st-raised'), r, inr); countTo($('#st-left'), g - r, inr); countTo($('#st-donors'), stats.donors, v => String(v));
    $('#ring').setAttribute('aria-label', pct + ' percent of the gifts pledged');
  }
  function countTo(el, to, f) {
    const from = Number(el.dataset.v || 0); el.dataset.v = to;
    if (reduce || from === to) { el.textContent = f(to); return; }
    const t0 = performance.now(), d = 900;
    (function tick(t) { const p = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - p, 3); el.textContent = f(Math.round(from + (to - from) * e)); if (p < 1) requestAnimationFrame(tick); })(t0);
  }

  /* ---------- sets ---------- */
  function paintSets() {
    $('#sets-grid').innerHTML = G.bundles.map(b => {
      const ids = b.items.filter(id => byId(id) && left(byId(id)) >= byId(id).price);
      const total = ids.reduce((s, id) => s + byId(id).price, 0);
      const names = b.items.map(id => esc(byId(id).name)).join(' · ');
      return `<article class="set ${ids.length ? '' : 'done'}"><div class="set-art">${artSvg(b.art)}</div><div class="set-body"><h3>${esc(b.name)}</h3><p>${esc(b.blurb)}</p><small>${names}</small>
        ${ids.length ? `<button class="btn btn-solid" data-set="${b.id}" type="button">Gift this set · ${inr(total)}</button>` : `<span class="full">Fully gifted. Thank you!</span>`}</div></article>`;
    }).join('');
  }

  /* ---------- catalogue ---------- */
  function inCat(i) { return cat === 'all' || i.cat === cat; }
  function inPrice(i) { const p = PRICES.find(x => x[0] === priceF); return i.price >= p[2] && i.price < p[3]; }
  function paintChips() {
    const all = [{ id: 'all', label: 'All gifts' }].concat(G.cats);
    const cnt = id => items.filter(i => (id === 'all' || i.cat === id) && inPrice(i) && (!onlyNeed || left(i) > 0)).length;
    $('#f-cats').innerHTML = all.map(c => `<button type="button" class="frow ${cat === c.id ? 'on' : ''}" data-cat="${c.id}" aria-pressed="${cat === c.id}"><span>${esc(c.label)}</span><em>${cnt(c.id)}</em></button>`).join('');
    $('#f-price').innerHTML = PRICES.map(p => `<button type="button" class="frow ${priceF === p[0] ? 'on' : ''}" data-price="${p[0]}" aria-pressed="${priceF === p[0]}"><span>${p[1]}</span></button>`).join('');
    $('#chips').innerHTML = all.map(c => `<button type="button" class="fchip ${cat === c.id ? 'on' : ''}" data-cat="${c.id}" aria-pressed="${cat === c.id}">${esc(c.label)}</button>`).join('');
    $('#f-need').checked = onlyNeed;
  }
  function paintProducts() {
    let list = items.filter(i => inCat(i) && inPrice(i) && (!onlyNeed || left(i) > 0));
    const pct = i => Math.min(1, i.raised / goal(i));
    if (sortBy === 'low') list.sort((a, b) => a.price - b.price);
    else if (sortBy === 'high') list.sort((a, b) => b.price - a.price);
    else list.sort((a, b) => (left(b) > 0) - (left(a) > 0) || pct(a) - pct(b) || a.price - b.price);
    $('#rcount').innerHTML = `<b>${list.length}</b> ${list.length === 1 ? 'gift' : 'gifts'}${cat !== 'all' ? ' in <b>' + esc((G.cats.find(c => c.id === cat) || {}).label) + '</b>' : ''}`;
    $('#products').innerHTML = list.map(it => {
      const lf = left(it), done = lf <= 0, p = Math.round(pct(it) * 100), inB = basket[it.id];
      const units = Math.max(0, Math.ceil(lf / it.price));
      const badge = done ? 'Pledges closed' : p >= 60 ? 'Almost there' : it.tag || '';
      let status, cls = 'ok';
      if (done) { status = 'Pledges closed. Thank you!'; cls = 'done'; }
      else if (it.share) { status = `${inr(lf)} still open`; cls = p >= 60 ? 'low' : 'ok'; }
      else if (units === 1 && it.cap > 1) { status = 'Only 1 still open'; cls = 'low'; }
      else status = `${units} of ${it.cap} still open`;
      const q = inB && inB.qty ? inB.qty : 1;
      let act;
      if (done) act = '<button class="btn btn-line wide" disabled>Pledges closed</button>';
      else if (it.share) act = `<div class="pact">
          ${lf >= it.price ? `<button class="btn btn-buy wide" type="button" data-whole="${it.id}">Gift the whole ${it.cap > 1 ? 'one' : 'gift'}</button>` : ''}
          <button class="btn btn-alt wide" type="button" data-chip="${it.id}" aria-expanded="false">Chip in a share</button></div>
        <div class="share" id="share-${it.id}" hidden><p>Any amount helps. Pick one or type your own.</p>
          <div class="amts">${[500, 1000, 2000].filter(a => a < lf).concat([lf]).map((a, k, arr) => `<button type="button" data-amt="${a}" data-for="${it.id}">${k === arr.length - 1 && ![500, 1000, 2000].includes(a) ? 'All ' + inr(a) : inr(a)}</button>`).join('')}</div>
          <div class="own"><span>₹</span><input type="number" inputmode="numeric" min="${Math.min(100, lf)}" max="${lf}" step="50" placeholder="Your amount" id="own-${it.id}" aria-label="Amount to chip in for ${esc(it.name)}"><button class="btn btn-buy" type="button" data-own="${it.id}">Add</button></div></div>`;
      else act = `<div class="pact row"><div class="qty" data-for="${it.id}"><button type="button" data-q="-1" aria-label="Fewer">−</button><output id="q-${it.id}" aria-live="polite">${q}</output><button type="button" data-q="1" aria-label="More">+</button></div>
          <button class="btn btn-buy" type="button" data-add="${it.id}">${inB ? 'Update basket' : 'Add to basket'}</button></div>`;
      return `<article class="prod ${done ? 'full' : ''}" id="p-${it.id}"><div class="p-art">${thumb(it)}${badge ? `<span class="badge ${done ? 'b-done' : ''}">${esc(badge)}</span>` : ''}${inB ? '<span class="inb">In your basket</span>' : ''}</div>
        <div class="p-body"><h3>${esc(it.name)}</h3><p class="unit">${esc(it.unit)}${it.cap > 1 ? ' · ' + it.cap + ' wanted' : ''}</p>
        <p class="price"><sup>₹</sup>${Math.round(it.price).toLocaleString('en-IN')}${it.cap > 1 ? '<small> each</small>' : ''}</p>
        <p class="why">${esc(it.why)}</p>
        <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}" aria-label="${esc(it.name)} progress"><i style="width:${p}%"></i></div>
        <p class="pstat ${cls}">${status}</p>${act}</div></article>`;
    }).join('') || '<div class="none"><b>No gifts match these filters.</b><p>Try a different price or show gifts that are already fully gifted.</p><button class="btn btn-alt" type="button" id="f-clear2">Clear filters</button></div>';
  }
  function paintMini() {
    const n = basketCount(), t = basketTotal(), el = $('#mini'), mb = $('#mbar');
    el.hidden = !n; mb.hidden = !n;
    if (!n) return;
    el.innerHTML = `<div class="mi-top"><span>Your gift basket</span><b>${inr(t)}</b></div><p>${n} ${n === 1 ? 'gift' : 'gifts'} added</p><button class="btn btn-buy wide" type="button" data-open>Go to basket</button>`;
    mb.innerHTML = `<div><b>${inr(t)}</b><span>${n} ${n === 1 ? 'gift' : 'gifts'} in your basket</span></div><button class="btn btn-buy" type="button" data-open>View basket</button>`;
  }

  /* ---------- Amazon thumbnails ---------- */
  function paintAmazon() {
    const A = G.amazon || {}, list = (A.items || []).filter(x => x.url);
    $('#amazon').hidden = !list.length && !A.wishlistUrl;
    $('#amz-grid').innerHTML = list.map(x => `<a class="amz" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer sponsored"><span class="amz-img">${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy">` : ''}</span><b>${esc(x.name)}</b>${x.price ? `<em>${esc(x.price)}</em>` : ''}<span class="go">View on Amazon <svg viewBox="0 0 24 24" class="ic xs"><path d="M7 17L17 7M9 7h8v8"/></svg></span></a>`).join('');
    $('#amz-all').hidden = !A.wishlistUrl; if (A.wishlistUrl) $('#amz-all-a').href = A.wishlistUrl;
  }

  /* ---------- wall ---------- */
  function paintWall() {
    const w = stats.wall || [];
    $('#wall-sub').textContent = w.length ? `${stats.donors} kind ${stats.donors === 1 ? 'heart has' : 'hearts have'} stood up for the children so far.` : 'Be among the first names on this wall.';
    $('#wall-list').innerHTML = w.length ? w.map((x, i) => `<div class="heart" style="--d:${(i % 8) * .12}s"><span class="hi" aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.5-9.3C1.2 8.4 3.2 5 6.6 5c2 0 3.5 1.1 5.4 3 1.9-1.900 3.400-3 5.400-3 3.400 0 5.400 3.400 4.100 6.700C19.500 16.400 12 21 12 21z"/></svg></span><b>${esc(x.n)}</b><small>${esc(x.t)}</small></div>`).join('') : '<p class="muted center">Your name could be the first one here.</p>';
  }

  function paintAll() { paintHero(); paintSets(); paintProducts(); paintAmazon(); paintWall(); paintBasketBtn(); paintMini(); paintChips(); if (!$('#drawer').hidden) paintDrawer(); }

  /* ---------- basket operations ---------- */
  function addWhole(id, qty) {
    const it = byId(id); if (!it) return false;
    qty = Math.max(1, Math.min(qty, maxQty(it)));
    if (maxQty(it) < 1) { toast('That gift has just been fully taken. Thank you for caring!'); return false; }
    basket[id] = { qty, amount: qty * it.price };
    return true;
  }
  function addShare(id, amt) {
    const it = byId(id); amt = Math.round(Number(amt));
    if (!(amt >= Math.min(100, left(it)))) { toast('Please enter at least ₹100'); return false; }
    if (amt > left(it)) { toast(`Only ${inr(left(it))} is still needed for this gift`); return false; }
    basket[id] = { qty: 0, amount: amt };
    return true;
  }
  function afterAdd(ids, srcEl) {
    save(); paintAll(); fly(srcEl);
    popup(ids);
  }
  function fly(src) {
    if (reduce || !src || !src.getBoundingClientRect) return;
    const a = src.getBoundingClientRect(), b = $('#basket-btn').getBoundingClientRect();
    const dot = document.createElement('div'); dot.className = 'fly'; dot.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h16v4H4zM5 13v8h14v-8M12 9v12M12 9c-1-4-5-5-5-2.500C7 8 9 9 12 9zM12 9c1-4 5-5 5-2.500C17 8 15 9 12 9z" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linejoin="round"/></svg>';
    dot.style.left = (a.left + a.width / 2 - 18) + 'px'; dot.style.top = (a.top + a.height / 2 - 18) + 'px';
    document.body.appendChild(dot);
    dot.animate([{ transform: 'translate(0,0) scale(1.2)', opacity: 1 }, { transform: `translate(${b.left - a.left}px,${b.top - a.top}px) scale(.5)`, opacity: .2 }], { duration: 650, easing: 'cubic-bezier(.5,-.2,.6,1)' }).onfinish = () => { dot.remove(); $('#basket-btn').classList.remove('bump'); void $('#basket-btn').offsetWidth; $('#basket-btn').classList.add('bump'); };
  }

  /* ---------- suggestions: what goes with what is already in the basket ---------- */
  function suggest(n) {
    const inIds = Object.keys(basket), score = {};
    const pair = (a, b) => { const p = G.pairs.find(x => (x[0] === a && x[1] === b) || (x[0] === b && x[1] === a)); return p ? p[2] : 0; };
    items.forEach(it => {
      if (basket[it.id] || left(it) < Math.min(it.price, 100)) return;
      let s = 0;
      inIds.forEach(id => { s += pair(id, it.id) * 3; if (byId(id).cat === it.cat) s += 1; });
      s += (it.raised / goal(it)) * 2;                                  // gifts already part-funded are close to done
      s += it.price <= 800 ? 1 : 0;                                     // small add-ons are easy to say yes to
      if (!inIds.length) s += (it.tag === 'Most wished' ? 3 : 0);
      score[it.id] = s;
    });
    return Object.keys(score).sort((a, b) => score[b] - score[a]).slice(0, n).map(byId);
  }
  function nudge() {                                                    // "you are one gift away from completing a set"
    let best = null;
    G.bundles.forEach(b => {
      const have = b.items.filter(id => basket[id]).length, miss = b.items.filter(id => !basket[id] && byId(id) && left(byId(id)) >= byId(id).price);
      if (have > 0 && miss.length && have < b.items.length) { const sc = have / b.items.length; if (!best || sc > best.sc) best = { b, miss, have, sc }; }
    });
    return best;
  }
  function impact() {
    const t = basketTotal(); if (!t) return '';
    const ids = Object.keys(basket), names = ids.map(id => (basket[id].qty > 1 ? basket[id].qty + ' × ' : '') + byId(id).name.toLowerCase());
    const list = names.length > 2 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names.join(' and ');
    let tier = t >= 10000 ? 'You are changing the whole home.' : t >= 4000 ? 'That is a gift children will talk about for years.' : t >= 1000 ? 'That is a proper Christmas for a child.' : 'Small gifts make the loudest laughter.';
    return `<p class="impact"><span aria-hidden="true"></span> ${esc(tier)} Your ${inr(t)} brings ${esc(list)}.</p>`;
  }

  /* ---------- "added" popup ---------- */
  let popT;
  function popup(ids) {
    const el = $('#added'), it = byId(ids[ids.length - 1]), sg = suggest(3);
    el.innerHTML = `<div class="a-top"><span class="a-ic">✓</span><div><b>${ids.length > 1 ? ids.length + ' gifts' : esc(it.name)} added</b><small>Basket: ${basketCount()} ${basketCount() === 1 ? 'gift' : 'gifts'} · ${inr(basketTotal())}</small></div><button class="x" data-closepop type="button" aria-label="Dismiss">&times;</button></div>
      ${sg.length ? `<div class="a-sug"><span>Children would love these too</span><div>${sg.map(s => `<button type="button" data-sug="${s.id}"><i>${thumb(s)}</i><b>${esc(s.name)}</b><small>${inr(s.price)}</small></button>`).join('')}</div></div>` : ''}
      <button class="btn btn-solid" data-open type="button">View basket and give</button>`;
    el.hidden = false; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(popT); popT = setTimeout(() => { el.hidden = true; }, 9000);
  }

  /* ---------- drawer (basket + details) ---------- */
  let step = 'basket', lastFocus = null;
  function paintBasketBtn() {
    const n = basketCount(), b = $('#basket-count'); b.hidden = !n; b.textContent = n;
  }
  function openDrawer(s) {
    step = s || 'basket'; lastFocus = document.activeElement; clean(); paintDrawer();
    $('#scrim').hidden = false; $('#drawer').hidden = false; $('#added').hidden = true;
    document.body.classList.add('lock'); requestAnimationFrame(() => { $('#drawer').classList.add('open'); $('#scrim').classList.add('on'); $('#dr-close').focus(); });
  }
  function closeDrawer() {
    $('#drawer').classList.remove('open'); $('#scrim').classList.remove('on'); document.body.classList.remove('lock');
    setTimeout(() => { $('#drawer').hidden = true; $('#scrim').hidden = true; }, 260);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function paintDrawer() {
    const body = $('#dr-body'), foot = $('#dr-foot'), ids = Object.keys(basket);
    $('#dr-title').textContent = step === 'details' ? 'Your details' : 'Your gift basket';
    if (!ids.length) {
      body.innerHTML = `<div class="empty"><div class="em-ic" aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h16v4H4zM5 13v8h14v-8M12 9v12M12 9c-1-4-5-5-5-2.500C7 8 9 9 12 9zM12 9c1-4 5-5 5-2.500C17 8 15 9 12 9z" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linejoin="round"/></svg></div><h3>Your basket is empty</h3><p>Choose a gift for a child who has no one to wish for them.</p><button class="btn btn-solid" data-closedr type="button">See the gifts</button></div>
        <div class="sug-list"><h4>A good place to begin</h4>${suggest(3).map(sugRow).join('')}</div>`;
      foot.innerHTML = ''; return;
    }
    if (step === 'details') { paintDetails(); return; }
    const nd = nudge(), sg = suggest(3);
    body.innerHTML = `<ul class="lines">${ids.map(id => {
      const it = byId(id), l = basket[id];
      return `<li><div class="l-art">${thumb(it)}</div><div class="l-info"><b>${esc(it.name)}</b><small>${l.qty ? esc(it.unit === 'each' ? 'Whole gift' : it.unit) : 'A share of this gift'} · ${inr(it.price)}${it.cap > 1 && l.qty ? ' each' : ''}</small>
        ${l.qty ? `<div class="qty sm" data-line="${id}"><button type="button" data-lq="-1" aria-label="Fewer">−</button><output>${l.qty}</output><button type="button" data-lq="1" aria-label="More" ${l.qty >= maxQty(it) ? 'disabled' : ''}>+</button></div>` : `<label class="amt-edit">₹<input type="number" min="100" max="${left(it)}" step="50" value="${l.amount}" data-lamt="${id}" aria-label="Amount for ${esc(it.name)}"></label>`}</div>
        <div class="l-end"><b>${inr(l.amount)}</b><button type="button" class="rm" data-rm="${id}" aria-label="Remove ${esc(it.name)}">Remove</button></div></li>`;
    }).join('')}</ul>
      ${impact()}
      ${nd ? `<div class="nudge"><div class="n-bar"><i style="width:${Math.round(nd.have / nd.b.items.length * 100)}%"></i></div><p><b>${nd.have} of ${nd.b.items.length}</b> for the ${esc(nd.b.name)}. Add ${nd.miss.map(id => esc(byId(id).name.toLowerCase())).join(' and ')} to complete it.</p><button class="btn btn-line" type="button" data-fillset="${nd.b.id}">Complete the set</button></div>` : ''}
      ${sg.length ? `<div class="sug-list"><h4>Add this too</h4>${sg.map(sugRow).join('')}</div>` : ''}`;
    foot.innerHTML = `<div class="tot"><span>Your gift</span><b>${inr(basketTotal())}</b></div><button class="btn btn-solid wide" data-next type="button">Continue to give</button><p class="fine">Nothing is paid on this page. After our team confirms your gifts, we email you the shop&rsquo;s account details and you pay the shop directly.</p>`;
  }
  const sugRow = s => `<div class="sug"><div class="l-art">${thumb(s)}</div><div class="l-info"><b>${esc(s.name)}</b><small>${esc(s.why)}</small></div><div class="l-end"><b>${inr(s.price)}</b><button class="btn btn-line" data-sug="${s.id}" type="button">Add</button></div></div>`;

  function paintDetails() {
    let d = {}; try { d = JSON.parse(localStorage.getItem(DKEY) || '{}'); } catch (e) { }
    $('#dr-body').innerHTML = `<form id="pledge" novalidate autocomplete="on">
      <p class="intro">Just a few details. A member of the Happy Hill team will call to confirm your gifts. You then pay the supplying shop directly. Nothing goes through us.</p>
      <label>Full name<input name="name" required autocomplete="name" value="${esc(d.name || '')}" maxlength="80"></label>
      <div class="f2"><label>Mobile number<input name="phone" required inputmode="tel" autocomplete="tel" placeholder="10-digit number" value="${esc(d.phone || '')}" maxlength="15"></label>
      <label>Email<input name="email" type="email" required autocomplete="email" value="${esc(d.email || '')}" maxlength="100"></label></div>
      <label>City or place <em>(optional)</em><input name="city" autocomplete="address-level2" value="${esc(d.city || '')}" maxlength="60"></label>
      <label>A note for the children <em>(optional)</em><textarea name="message" rows="3" maxlength="300" placeholder="Merry Christmas! We are thinking of you."></textarea></label>
      <label class="chk"><input type="checkbox" name="show" ${d.show === false ? '' : 'checked'}> <span>Show my first name on the Wall of Hearts</span></label>
      <label class="chk"><input type="checkbox" name="ok" required> <span>I agree to be contacted by the Happy Hill team about this gift.</span></label>
      <div class="hp" aria-hidden="true"><label>Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label></div>
      <p class="err" id="p-err" role="alert" hidden></p></form>`;
    $('#dr-foot').innerHTML = `<div class="tot"><span>Your gift</span><b>${inr(basketTotal())}</b></div><button class="btn btn-solid wide" id="send" type="button">Send my gift pledge</button><button class="btn btn-line wide" data-back type="button">Back to basket</button>`;
    $('#pledge input[name=name]').focus();
  }

  async function submitPledge() {
    const f = $('#pledge'), v = n => f.elements[n].value.trim(), err = $('#p-err');
    const show = m => { err.textContent = m; err.hidden = false; err.scrollIntoView({ block: 'nearest' }); };
    err.hidden = true;
    if (v('name').length < 2) return show('Please enter your name');
    const phone = v('phone').replace(/[\s\-+]/g, '').replace(/^91(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(phone)) return show('Please enter a valid 10-digit mobile number');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v('email'))) return show('Please enter a valid email so we can thank you');
    if (!f.elements.ok.checked) return show('Please tick the box to let us contact you');
    const lines = Object.keys(basket).map(id => ({ id, qty: basket[id].qty, amount: basket[id].amount }));
    const body = { name: v('name'), phone, email: v('email'), city: v('city'), message: v('message'), showName: f.elements.show.checked, website: v('website'), lines };
    const btn = $('#send'); btn.disabled = true; btn.textContent = 'Sending…';
    try {
      const j = await api('giftPledge', body);
      try { localStorage.setItem(DKEY, JSON.stringify({ name: body.name, phone, email: body.email, city: body.city, show: body.showName })); } catch (e) { }
      const summary = lines.map(l => ({ name: byId(l.id).name, qty: l.qty, amount: l.amount }));
      basket = {}; save(); closeDrawer(); loadStats();
      setTimeout(() => thanks({ name: body.name, ref: j.ref, total: j.total, lines: summary, email: body.email }), 300);
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Send my gift pledge';
      const mail = `mailto:${G.contactEmail}?subject=${encodeURIComponent('Christmas gift pledge')}&body=${encodeURIComponent(`Name: ${body.name}\nPhone: ${phone}\nEmail: ${body.email}\n\n` + lines.map(l => `${byId(l.id).name} ${l.qty ? 'x' + l.qty : '(share)'} - ${inr(l.amount)}`).join('\n') + `\n\nTotal: ${inr(basketTotal())}`)}`;
      if (['offline', 'service'].includes(e.message) || e.name === 'TypeError' || e.name === 'AbortError') { err.innerHTML = `We could not record your pledge just now. Please try again in a moment, or <a href="${mail}">email your pledge to us</a> and we will take it from there.`; err.hidden = false; }
      else show(e.message);
      if (/just|remaining|needed|taken/i.test(e.message)) loadStats();
    }
  }

  /* ---------- thank-you dialog ---------- */
  function thanks(o) {
    const first = esc(o.name.split(' ')[0]);
    $('#th-card').innerHTML = `<div class="th-hearts" aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.5-9.3C1.2 8.4 3.2 5 6.6 5c2 0 3.5 1.1 5.4 3 1.9-1.900 3.400-3 5.400-3 3.400 0 5.400 3.400 4.100 6.700C19.500 16.400 12 21 12 21z"/></svg></div>
      <p class="th-k">Pledge placed</p><h2 id="th-title">Thank you, ${first}.</h2>
      <p class="th-big">Because of you, a child who has no one of their own to wish for them may open a gift this Christmas, and know that someone stood up for them.</p>
      <div class="th-sum"><div class="th-ref"><span>Your reference</span><b>${esc(o.ref)}</b></div><ul>${o.lines.map(l => `<li><span>${l.qty ? (l.qty > 1 ? l.qty + ' × ' : '') + esc(l.name) : 'A share of ' + esc(l.name)}</span><b>${inr(l.amount)}</b></li>`).join('')}</ul><div class="th-tot"><span>Total</span><b>${inr(o.total)}</b></div></div>
      <ol class="th-next"><li>A confirmation email is on its way to <b>${esc(o.email)}</b>.</li><li>Our team will call you to confirm your gifts, then email the shop&rsquo;s account details.</li><li>You pay the shop <b>directly</b>. Happy Hill never receives your money.</li><li>When the shop confirms, we send your thank-you.</li></ol>
      <div class="th-act"><a class="btn btn-solid" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=${encodeURIComponent('I just pledged a Christmas gift for the children of the Kozhikode welfare homes through Happy Hill. Join me: ' + location.origin + location.pathname)}">Tell a friend on WhatsApp</a><button class="btn btn-line" id="th-close" type="button">Gift something more</button></div>`;
    $('#thanks').hidden = false; document.body.classList.add('lock'); requestAnimationFrame(() => $('#thanks').classList.add('on'));
    $('#th-close').focus(); confetti();
  }
  function closeThanks() { $('#thanks').classList.remove('on'); document.body.classList.remove('lock'); setTimeout(() => { $('#thanks').hidden = true; }, 250); stopConfetti(); }

  let cfRaf = 0;
  function confetti() {
    if (reduce) return;
    const c = $('#confetti'), x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
    const cols = ['#f6c945', '#d2453a', '#2f8f46', '#2b78c2', '#fff', '#f49a6b'];
    const ps = Array.from({ length: 150 }, () => ({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * .5, w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, vx: -1.5 + Math.random() * 3, vy: 2 + Math.random() * 4, r: Math.random() * 6, vr: -.2 + Math.random() * .4, c: cols[Math.floor(Math.random() * cols.length)] }));
    const t0 = performance.now(); cancelAnimationFrame(cfRaf);
    (function frame(t) {
      x.clearRect(0, 0, c.width, c.height);
      ps.forEach(p => { p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore(); });
      if (t - t0 < 5200) cfRaf = requestAnimationFrame(frame); else x.clearRect(0, 0, c.width, c.height);
    })(t0);
  }
  function stopConfetti() { cancelAnimationFrame(cfRaf); const c = $('#confetti'); c.getContext('2d').clearRect(0, 0, c.width, c.height); }

  /* ---------- falling snow in the hero ---------- */
  function snow() {
    if (reduce) return;
    const c = $('#snow'), x = c.getContext('2d'), hero = c.parentElement; let w, h, fl = [];
    const size = () => { w = c.width = hero.clientWidth; h = c.height = hero.clientHeight; fl = Array.from({ length: Math.round(w / 18) }, () => ({ x: Math.random() * w, y: Math.random() * h, r: .8 + Math.random() * 2.4, v: .3 + Math.random() * .9, s: Math.random() * 6 })); };
    size(); addEventListener('resize', size);
    let on = true; new IntersectionObserver(e => { on = e[0].isIntersecting; if (on) loop(); }).observe(hero);
    function loop() {
      if (!on) return; x.clearRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,.85)';
      fl.forEach(f => { f.y += f.v; f.s += .01; f.x += Math.sin(f.s) * .4; if (f.y > h) { f.y = -4; f.x = Math.random() * w; } x.beginPath(); x.arc(f.x, f.y, f.r, 0, 6.3); x.fill(); });
      requestAnimationFrame(loop);
    }
    loop();
  }

  let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); }

  /* ---------- events ---------- */
  document.addEventListener('click', e => {
    const t = e.target.closest('button, a, [data-sug]'); if (!t) return;
    const d = t.dataset;
    if (t.id === 'basket-btn') return openDrawer('basket');
    if (t.id === 'dr-close' || 'closedr' in d) return closeDrawer();
    if ('closepop' in d) { $('#added').hidden = true; return; }
    if ('open' in d) return openDrawer('basket');
    if (t.id === 'th-close') return closeThanks();
    if (d.cat) { cat = d.cat; paintChips(); return paintProducts(); }
    if (d.price) { priceF = d.price; paintChips(); return paintProducts(); }
    if (t.id === 'f-clear' || t.id === 'f-clear2') { cat = 'all'; priceF = 'any'; onlyNeed = false; paintChips(); return paintProducts(); }
    if (d.q) { const id = t.parentElement.dataset.for, it = byId(id), o = $('#q-' + id); o.textContent = Math.max(1, Math.min(maxQty(it), Number(o.textContent) + Number(d.q))); return; }
    if (d.add) { if (addWhole(d.add, Number($('#q-' + d.add).textContent) || 1)) afterAdd([d.add], t); return; }
    if (d.whole) { if (addWhole(d.whole, 1)) afterAdd([d.whole], t); return; }
    if (d.chip) { const p = $('#share-' + d.chip); p.hidden = !p.hidden; t.setAttribute('aria-expanded', String(!p.hidden)); if (!p.hidden) $('#own-' + d.chip).focus(); return; }
    if (d.amt) { if (addShare(d.for, d.amt)) afterAdd([d.for], t); return; }
    if (d.own) { if (addShare(d.own, $('#own-' + d.own).value)) afterAdd([d.own], t); return; }
    if (d.set) {
      const b = G.bundles.find(x => x.id === d.set), ids = b.items.filter(id => maxQty(byId(id)) >= 1);
      ids.forEach(id => addWhole(id, basket[id] ? basket[id].qty : 1)); if (ids.length) afterAdd(ids, t); return;
    }
    if (d.fillset) { const b = G.bundles.find(x => x.id === d.fillset); b.items.forEach(id => { if (!basket[id] && maxQty(byId(id)) >= 1) addWhole(id, 1); }); save(); paintAll(); toast('Set completed. Wonderful!'); return; }
    if (d.sug) { const it = byId(d.sug); const ok = it.share ? addWhole(it.id, 1) : addWhole(it.id, 1); if (ok) { save(); paintAll(); if ($('#drawer').hidden) afterAdd([it.id], t); else toast(it.name + ' added'); } return; }
    if (d.lq) { const id = t.parentElement.dataset.line, nq = basket[id].qty + Number(d.lq); if (nq < 1) delete basket[id]; else addWhole(id, nq); save(); paintAll(); return; }
    if (d.rm) { delete basket[d.rm]; save(); paintAll(); return; }
    if ('next' in d) { step = 'details'; paintDrawer(); return; }
    if ('back' in d) { step = 'basket'; paintDrawer(); return; }
    if (t.id === 'send') return submitPledge();
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'sort') { sortBy = t.value; paintProducts(); }
    if (t.id === 'f-need') { onlyNeed = t.checked; paintChips(); paintProducts(); }
    if (t.dataset.lamt) { const id = t.dataset.lamt; if (addShare(id, t.value)) { save(); paintAll(); } else paintDrawer(); }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (!$('#thanks').hidden) closeThanks(); else if (!$('#drawer').hidden) closeDrawer(); else $('#added').hidden = true; }
    if (e.key === 'Tab' && !$('#drawer').hidden) {                        // keep focus inside the open basket
      const f = [...$('#drawer').querySelectorAll('button:not([disabled]),input,textarea,a[href]')].filter(x => x.offsetParent);
      if (!f.length) return; const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
  });
  $('#scrim').addEventListener('click', closeDrawer);
  addEventListener('scroll', () => $('.nav').classList.toggle('scrolled', scrollY > 8), { passive: true });

  /* ---------- start ---------- */
  $('#mail-us').href = 'mailto:' + G.contactEmail; $('#mail-us').textContent = G.contactEmail;
  clean(); paintChips(); paintAll(); snow(); loadStats();
  })();
