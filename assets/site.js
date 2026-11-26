// Public site logic. Needs api.js (api, $, esc, icon, taka, tLabel, spanLabel, spansText, imgSrc…).
// Talks to Code.gs: boot (settings + slot prices + 7 days of slots in one call), availability (other dates), hold, release, pay.
const T0 = performance.now();
const S = { cfg: null, today: todayISO(), days: {}, date: todayISO(), sel: new Set(), seq: 0, slide: 0, slideKey: '', slideTimer: 0, bootAt: 0 };
const form = $('#bookForm');
const CACHE = 'bta_boot_v3'; // v3 = time-span slots (older cached shapes are ignored)
const STATE_TEXT = { onhold: 'On hold', booked: 'Booked', blocked: 'Closed', past: 'Over' };
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const BAND_ICONS = [[/morn/i, 'weather-sunset-up'], [/mid|noon|day/i, 'white-balance-sunny'], [/even/i, 'weather-sunset-down'], [/night/i, 'weather-night']];
const FACILITY_ICONS = [[/turf|field|grass/i, 'soccer-field'], [/friend|team/i, 'account-group'], [/light/i, 'lightbulb-on-outline'], [/park/i, 'parking'],
  [/chang|dress|locker|shower/i, 'shower-head'], [/clean/i, 'spray-bottle'], [/water|drink/i, 'cup-water'], [/aid|medic/i, 'medical-bag'], [/seat|bench/i, 'seat-outline']];
const pickIcon = (list, text, fallback) => (list.find(([re]) => re.test(text)) || [, fallback])[1];

/* ───── Boot: paint from the last visit instantly, then refresh from the Sheet ───── */

async function boot() {
  $('#year').textContent = new Date().getFullYear();
  setTimeout(hideSplash, 1200); // never hold the page behind the splash longer than this
  try { const me = JSON.parse(localStorage.getItem('turf_me')); if (me) { form.elements.name.value = me.name; form.elements.phone.value = me.phone; } } catch {}
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(CACHE)); } catch {}
  if (cached) { apply(cached, cached.today === todayISO()); hideSplash(); } else renderSkeleton();
  try {
    await refreshAll(window.BOOT);
  } catch (e) {
    if (!cached) $('#board').innerHTML = `<div class="board-msg">${icon('wifi-off')} The booking system is not reachable right now. ${esc(e.message)}
      <button type="button" class="btn btn-sm" onclick="location.reload()">${icon('refresh')}Try again</button></div>`;
  }
  hideSplash();
}

/** early = the request already started in <head>; falls back to a fresh call if it failed. */
async function refreshAll(early) {
  const json = early && await early;
  const data = json && json.ok ? json.data : await api('boot');
  S.bootAt = Date.now();
  try { localStorage.setItem(CACHE, JSON.stringify(data)); } catch {}
  apply(data, true);
}

/** First visit only: show the page shape right away while the Sheet answers. */
function renderSkeleton() {
  $('#days').innerHTML = Array.from({ length: 7 }, () => '<div class="day skel"></div>').join('');
  $('#board').innerHTML = Array(4).fill('<div class="skel"></div>').join('');
  $('#rateTables').innerHTML = '<div class="skel tall"></div><div class="skel tall"></div>';
  $('#summary').innerHTML = '<h3>Your booking</h3><p class="summary-empty">Loading live times…</p>';
}

function hideSplash() {
  setTimeout(() => $('#splash').classList.add('done'), Math.max(0, 700 - (performance.now() - T0)));
}

/** data = {settings, pricing, today, days:{date: slots}}; useDays=false skips slot lists from an old cache. */
function apply(data, useDays) {
  S.cfg = { settings: data.settings, pricing: data.pricing };
  if (useDays) { S.today = data.today; Object.assign(S.days, data.days); }
  if (S.date < S.today) S.date = S.today;
  applyBrand();
  renderDays(); renderPrices();
  if (S.days[S.date]) renderBoard(); else loadDay();
  if (S.days[S.today]) renderToday(S.days[S.today]);
  observeReveal();
}

/* ───── Scroll reveal: blocks rise in once as they enter the screen ───── */

const REVEAL = '.head, .step, .summary, .facilities li, .gallery img, .map, .visit-info, details, .foot-grid > *, .about-media, .about-copy';
const revealer = 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches
  && new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); revealer.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
if (revealer) document.documentElement.classList.add('anim');

function observeReveal() {
  if (!revealer) return;
  $$(REVEAL).filter(el => !el.dataset.rv).forEach(el => {
    el.dataset.rv = 1;
    el.classList.add('reveal');
    el.style.setProperty('--d', `${([...el.parentNode.children].indexOf(el) % 6) * 0.07}s`); // siblings arrive one after another
    revealer.observe(el);
  });
}

/* ───── Brand, links, prices, facilities ───── */

function applyBrand() {
  const s = S.cfg.settings;
  document.title = `${s.name} | Book a turf slot`;
  $$('[data-s]').forEach(el => { el.textContent = s[el.dataset.s] ?? ''; });
  const logo = s.logoUrl ? imgSrc(s.logoUrl) : 'assets/logo.webp';
  $$('[data-logo]').forEach(img => {
    img.onerror = () => { img.onerror = null; img.src = 'assets/logo.webp'; }; // broken custom link → built-in logo
    if (img.getAttribute('src') !== logo) img.src = logo;
  });
  const links = { tel: `tel:${String(s.phone).replace(/[^\d+]/g, '')}`, wa: waLink(s.whatsapp, `Hello ${s.name}, I'd like to book a slot.`), mail: `mailto:${s.email}`,
    map: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.mapQuery)}`, fb: s.facebook, msg: s.messenger };
  $$('[data-href]').forEach(el => { el.href = links[el.dataset.href] || '#'; el.hidden = !links[el.dataset.href]; });
  const map = `https://www.google.com/maps?q=${encodeURIComponent(s.mapQuery)}&output=embed`;
  if ($('#map').src !== map) $('#map').src = map;
  $('#offerBar').hidden = !offerLive();
  const p = S.cfg.pricing, open = p.length ? `${tLabel(p[0].start)} – ${tLabel(p[p.length - 1].end)}` : '';
  $('#openHours').textContent = `Every day, ${open}`;
  $('#footHours').textContent = open;
  $('#footLine').textContent = splitList(s.brandLine).join(' · ');

  // About: chips from brandLine, facts from the booking rules, photo = aboutImage or the first slideshow photo
  $('#aboutChips').innerHTML = splitList(s.brandLine).map(x => `<li>${esc(x)}</li>`).join('');
  $('#factHours').textContent = p.length ? spanLabel([p[0].start, p[p.length - 1].end]) : '';
  $('#factDays').textContent = `${s.bookAheadDays} days`;
  $('#factMax').textContent = `Up to ${s.maxHours} slots`;
  const aboutPhoto = s.aboutImage || splitList(s.heroImages)[0];
  $('#aboutImg').hidden = !aboutPhoto;
  $('#aboutMedia').classList.toggle('has-img', !!aboutPhoto);
  if (aboutPhoto && $('#aboutImg').getAttribute('src') !== imgSrc(aboutPhoto)) $('#aboutImg').src = imgSrc(aboutPhoto);
  $('#pickHint').textContent = `(tap one or more, up to ${s.maxHours})`;
  $('#payWin').textContent = mins(s.payMinutes);
  $('#otherDate').min = S.today;
  $('#otherDate').max = addDays(S.today, s.bookAheadDays);

  $('#facilityList').innerHTML = splitList(s.facilities).map(f => `<li><span class="fi">${icon(pickIcon(FACILITY_ICONS, f, 'check-decagram'))}</span>${esc(f)}</li>`).join('');
  const photos = splitList(s.gallery);
  $('#gallery').hidden = $('#galleryLink').hidden = $('[data-gallery]').hidden = !photos.length;
  $('#galleryGrid').innerHTML = photos.map((u, i) => `<img src="${esc(imgSrc(u))}" alt="${esc(s.name)} photo ${i + 1}" loading="lazy">`).join('');
  setSlides(splitList(s.heroImages).map(imgSrc), Math.max(2, s.slideSeconds || 6));
}

const weekendDays = () => splitList(S.cfg.settings.weekendDays).map(Number);
/** Same rule as the server: the discount covers games played between offerFrom and offerTo. */
const offerOn = date => { const s = S.cfg.settings; return s.offerActive && (!s.offerFrom || date >= s.offerFrom) && (!s.offerTo || date <= s.offerTo); };
const offerLive = () => S.cfg.settings.offerActive && (!S.cfg.settings.offerTo || S.today <= S.cfg.settings.offerTo);
const offerDates = () => { const s = S.cfg.settings, f = d => fmtDate(d, { day: 'numeric', month: 'short' });
  return s.offerFrom && s.offerTo ? `For games from ${f(s.offerFrom)} to ${f(s.offerTo)}` : s.offerTo ? `For games until ${f(s.offerTo)}` : s.offerFrom ? `For games from ${f(s.offerFrom)}` : ''; };
const isWeekend = date => weekendDays().includes(new Date(date + 'T12:00:00Z').getUTCDay()) || splitList(S.cfg.settings.holidays).includes(date);

/** [0..4] → "Sunday to Thursday", [5, 6] → "Friday & Saturday" */
function dayRange(list) {
  const names = list.map(i => DAY_NAMES[i]);
  if (list.length > 2 && list.every((d, i) => !i || d === list[i - 1] + 1)) return `${names[0]} to ${names[names.length - 1]}`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}` : names[0] || '';
}

function renderPrices() {
  const s = S.cfg.settings, wk = weekendDays(), offer = offerLive(), todayWk = isWeekend(S.today);
  $('#offers').innerHTML = [
    offer && [`${s.offerPercent}% off`, [s.offerTitle, offerDates()].filter(Boolean).join('. '), 'bullhorn-variant'],
    s.offerNote && ['Bonus', s.offerNote, 'gift-outline'],
    s.advancePercent >= 100 ? ['Full payment', 'Pay the Full Amount to Confirm Your Slot', 'calendar-check']
      : [`${s.advancePercent}% advance`, `Pay at least ${s.advancePercent}% to book your slot`, 'calendar-check'],
  ].filter(Boolean).map(([t, d, ic], i) => `<div class="offer" style="--i:${i}">${icon(ic)}<div><b>${esc(t)}</b><span>${esc(d)}</span></div></div>`).join('');

  // One table like the flyer: every slot with its weekday and weekend booking rate (the offer shows when booking)
  const compact = matchMedia('(max-width: 760px)').matches;
  const head = weekend => `<th class="${weekend ? 'we' : 'wd'}${weekend === todayWk ? ' is-today' : ''}">${weekend ? 'Weekends' : 'Weekdays'}
    <small>${weekend ? `${wk.map(d => DAY_NAMES[d]).join(', ')} & govt. holidays` : dayRange([0, 1, 2, 3, 4, 5, 6].filter(d => !wk.includes(d)))}</small></th>`;
  const groups = [...new Set(S.cfg.pricing.map(x => x.group))].map(g => S.cfg.pricing.filter(x => x.group === g));
  const body = groups.map((list, gi) => {
    const label = `${icon(pickIcon(BAND_ICONS, list[0].group, 'clock-outline'))}${esc(list[0].group)}`;
    return (compact ? `<tr class="band-row band-${gi % 2}"><td colspan="3">${label}</td></tr>` : '')
      + list.map((x, i) => `<tr class="band-${gi % 2}">${!compact && !i ? `<td class="band" rowspan="${list.length}">${label}</td>` : ''}
        <td class="time">${compact ? spanLabel([x.start, x.end]) : `${tLabel(x.start)} – ${tLabel(x.end)}`}</td>
        <td class="now">${taka(x.weekday)}</td><td class="now">${taka(x.weekend)}</td></tr>`).join('');
  }).join('');
  const cols = compact ? [36, 32, 32] : [18, 26, 28, 28];
  $('#rateTables').innerHTML = `<div class="rate"><table class="ptable ${compact ? 'compact' : ''}"><colgroup>${cols.map(w => `<col style="width:${w}%">`).join('')}</colgroup><thead>
    <tr>${compact ? '<th>Time</th>' : '<th>Slot</th><th>Time</th>'}${head(false)}${head(true)}</tr></thead>
    <tbody>${body}</tbody></table></div>`;
}
matchMedia('(max-width: 760px)').addEventListener('change', () => S.cfg && renderPrices());

/* ───── Hero slideshow (images from Settings → heroImages, every slideSeconds) ───── */

function setSlides(urls, secs) {
  const key = urls.join('|') + secs;
  if (key === S.slideKey) return;
  S.slideKey = key;
  clearInterval(S.slideTimer);
  $('#hero').classList.toggle('has-slides', urls.length > 0);
  $('#slides').innerHTML = urls.map(() => '<div class="slide"></div>').join('');
  $('#dots').innerHTML = urls.length > 1 ? urls.map((_, i) => `<button role="tab" aria-label="Photo ${i + 1}" data-i="${i}"></button>`).join('') : '';
  const slides = $$('.slide');
  const load = i => { if (slides[i] && !slides[i].style.backgroundImage) slides[i].style.backgroundImage = `url("${urls[i]}")`; };
  const show = i => {
    S.slide = i;
    load(i); load((i + 1) % urls.length); // next photo downloads while this one shows
    slides.forEach((el, n) => el.classList.toggle('on', n === i));
    $$('#dots button').forEach((b, n) => b.setAttribute('aria-selected', n === i));
  };
  const start = () => { clearInterval(S.slideTimer); if (urls.length > 1) S.slideTimer = setInterval(() => !document.hidden && show((S.slide + 1) % urls.length), secs * 1000); };
  S.showSlide = i => { show(i); start(); };
  if (urls.length) { show(0); start(); }
}
$('#dots').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) S.showSlide(Number(b.dataset.i)); });

/* ───── Step 1: days ───── */

function renderDays() {
  const n = Math.min(14, S.cfg.settings.bookAheadDays + 1), days = Array.from({ length: n }, (_, i) => addDays(S.today, i));
  if (!days.includes(S.date)) days.push(S.date);
  $('#days').innerHTML = days.map((d, i) => `<button type="button" class="day" role="radio" data-date="${d}" aria-checked="${d === S.date}">
      <small>${i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : fmtDate(d, { weekday: 'short' })}</small>
      <b>${fmtDate(d, { day: 'numeric' })}</b><small>${fmtDate(d, { month: 'short' })}</small><em>${isWeekend(d) ? 'Weekend' : ''}</em></button>`).join('');
  $('#otherDate').value = S.date;
}

function pickDate(date) {
  if (!date || date === S.date) return;
  S.date = date;
  S.sel.clear();
  renderDays(); renderSummary();
  if (S.days[date]) renderBoard(); else loadDay();
  $(`.day[data-date="${date}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}

/* ───── Step 2: slot board (multi-select) ───── */

async function loadDay(date = S.date) {
  const seq = ++S.seq;
  if (!S.days[date]) $('#board').innerHTML = Array(4).fill('<div class="skel"></div>').join('');
  try {
    const res = await api('availability', { date });
    S.days[date] = res.slots;
    if (seq === S.seq && date === S.date) renderBoard();
    if (date === S.today) renderToday(res.slots);
  } catch (e) {
    if (seq !== S.seq || S.days[date]) return;
    $('#board').innerHTML = `<div class="board-msg">${icon('wifi-off')} Live times could not load. ${esc(e.message)}
      <button type="button" class="btn btn-sm" id="retry">${icon('refresh')}Try again</button></div>`;
    $('#retry').onclick = () => loadDay(date);
  }
}

function renderBoard() {
  const slots = S.days[S.date] || [], offer = offerOn(S.date);
  [...S.sel].forEach(k => { if (slots.find(x => x.key === k)?.state !== 'free') S.sel.delete(k); }); // someone took it meanwhile
  const groups = [...new Set(slots.map(x => x.group))].map(g => slots.filter(x => x.group === g));
  $('#board').innerHTML = groups.map(list => `
    <div><div class="band-head"><h3>${esc(list[0].group)}</h3><span>${spanLabel([list[0].start, list[list.length - 1].end])}</span>
      ${offer ? `<strong>${S.cfg.settings.offerPercent}% off</strong>` : ''}</div>
    <div class="slots">${list.map(x => {
      const on = S.sel.has(x.key), free = x.state === 'free';
      return `<button type="button" class="slot ${x.state}" data-k="${x.key}" ${free ? '' : 'disabled'} aria-pressed="${on}" aria-label="${spanLabel([x.start, x.end])}${free ? '' : ', ' + STATE_TEXT[x.state]}">
        <b>${spanLabel([x.start, x.end])}</b>${free ? `<small>${x.regular > x.price ? `<s>${taka(x.regular)}</s> ` : ''}${taka(x.price)}</small>` : `<small class="st">${STATE_TEXT[x.state]}</small>`}</button>`;
    }).join('')}</div></div>`).join('') || `<div class="board-msg">${icon('calendar-remove')} No slots open on this day.</div>`;
  renderSummary();
}

/* ───── Summary ───── */

function quote() {
  const pick = (S.days[S.date] || []).filter(x => S.sel.has(x.key));
  const runs = mergeSpans(pick.map(x => [x.start, x.end])).map(([a, z]) => {
    const inRun = pick.filter(x => x.start >= a && x.end <= z);
    return { span: [a, z], count: inRun.length, total: inRun.reduce((t, x) => t + x.price, 0) };
  });
  return { runs, regular: pick.reduce((t, x) => t + x.regular, 0), total: pick.reduce((t, x) => t + x.price, 0), count: pick.length };
}

function renderSummary() {
  const el = $('#summary'), bar = $('#mobileBar');
  if (!S.cfg || !S.sel.size) {
    el.innerHTML = `<h3>Your booking</h3><p class="summary-empty">Pick a day and tap the slots you want to play.</p>`;
    bar.hidden = true;
    return;
  }
  const s = S.cfg.settings, q = quote(), advance = Math.ceil(q.total * s.advancePercent / 100), full = s.advancePercent >= 100, n = c => `${c} slot${c > 1 ? 's' : ''}`;
  el.innerHTML = `<h3>Your booking</h3>
    <ul class="picked">${q.runs.map(r => `<li><b>${spanLabel(r.span)}</b><span>${n(r.count)}, ${taka(r.total)}</span></li>`).join('')}</ul>
    <dl><div><dt>Day</dt><dd>${fmtDate(S.date, { weekday: 'long', day: 'numeric', month: 'short' })}</dd></div>
      <div><dt>Slots</dt><dd>${n(q.count)}</dd></div>
      ${q.regular > q.total ? `<div><dt>Discount (${s.offerPercent}%)</dt><dd>- ${taka(q.regular - q.total)}</dd></div>` : ''}
      <div class="total"><dt>Total</dt><dd>${q.regular > q.total ? `<s>${taka(q.regular)}</s>` : ''}${taka(q.total)}</dd></div>
      <div><dt>${full ? 'Pay to confirm' : 'Advance to confirm'}</dt><dd>${taka(advance)}${full ? ' (full amount)' : ` (${s.advancePercent}%)`}</dd></div></dl>
    <button class="btn btn-gold" id="sendBtn" type="button">${icon('cellphone-check')}Continue to payment</button>
    <p class="fine">Next: pay ${full ? 'the full amount, ' : ''}${taka(advance)} by bKash or Nagad within ${mins(s.payMinutes)} and enter the TrxID. Your slots show as On hold until we confirm.</p>`;
  $('#sendBtn').onclick = submit;
  $('#mbTime').textContent = `${fmtDate(S.date, { day: 'numeric', month: 'short' })}, ${n(q.count)}`;
  $('#mbTotal').textContent = taka(q.total);
  bar.hidden = false;
}

/* ───── Payment: hold the slots → customer pays by bKash/Nagad → TrxID → booking is created (On hold) ───── */

const mins = m => (m < 60 ? `${m} minute${m > 1 ? 's' : ''}` : `${Math.floor(m / 60)} hour${m >= 120 ? 's' : ''}${m % 60 ? ` ${m % 60} min` : ''}`);
const clock = ms => { const t = Math.max(0, Math.round(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, x = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };

async function submit() {
  const f = Object.fromEntries(new FormData(form)), phone = f.phone.replace(/\D/g, '').replace(/^88/, '');
  if (f.name.trim().length < 2) return invalid('name', 'Enter your name or team name.');
  if (!/^01[3-9]\d{8}$/.test(phone)) return invalid('phone', 'Enter an 11-digit mobile number starting with 01.');
  await busy($('#sendBtn'), async () => {
    try {
      const hold = await api('hold', { ...f, phone, date: S.date, slots: [...S.sel] });
      try { localStorage.setItem('turf_me', JSON.stringify({ name: f.name, phone })); } catch {}
      payModal({ ...hold, name: f.name.trim(), phone });
    } catch (e) { toast(e.message, 'error'); loadDay(); }
  });
}

function invalid(name, msg) {
  const el = form.elements[name];
  el.focus();
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  toast(msg, 'error');
}

function payModal(h) {
  const s = S.cfg.settings, day = fmtDate(h.date, { weekday: 'short', day: 'numeric', month: 'short' });
  const numbers = { bKash: s.bkashNumber, Nagad: s.nagadNumber }, methods = ['bKash', 'Nagad', ...(s.cashActive ? ['Cash'] : [])];
  let method = 'bKash', paid = false;
  const dlg = openModal(`<h2>Pay to book</h2>
    <div class="pay-head"><div><span>Booking ID</span><b>${esc(h.id)}</b></div><div class="pay-timer" role="timer"><span>Time left</span><b id="payClock">${clock(h.until - Date.now())}</b></div></div>
    <p class="pay-sum">${icon('calendar')} ${day}: <b>${spansText(h.sp)}</b> · Total ${taka(h.total)}</p>
    <div class="pay-methods" role="radiogroup" aria-label="Pay with">
      ${methods.map(m => `<button type="button" role="radio" class="pm pm-${m.toLowerCase()}" data-m="${m}" aria-checked="${m === method}">${m === 'Cash' ? icon('cash') : ''}${m}</button>`).join('')}</div>
    <div class="pay-cash" hidden>${icon('storefront-outline')}<p>Pay <b>${taka(h.advance)}</b>${h.advance < h.total ? ' or more' : ''} in cash at the arena counter.
      Your slots show <b>On hold</b> and turn <b>Booked</b> once we receive the cash.</p></div>
    <ol class="pay-steps">
      <li>Send Money <b>${taka(h.advance)}</b>${h.advance < h.total ? ' or more' : ''} to <b id="payNum"></b> <button type="button" class="copy" data-copy="num">${icon('content-copy')}Copy</button></li>
      <li>Reference: <b>${esc(h.id)}</b> <button type="button" class="copy" data-copy="id">${icon('content-copy')}Copy</button></li>
      <li>Enter the TrxID from your <span id="payName">bKash</span> message below.</li></ol>
    ${s.paymentInfo ? `<p class="pay-note">${esc(s.paymentInfo)}</p>` : ''}
    <form class="pay-form" novalidate>
      <div class="grid-2"><label class="field">Amount sent (৳)<input class="input" name="amount" type="number" inputmode="numeric" min="${h.advance}" max="${h.total}" value="${h.advance}" ${h.advance >= h.total ? 'readonly' : ''} required></label>
      <label class="field" data-online>TrxID<input class="input trx" name="trxId" autocomplete="off" autocapitalize="characters" placeholder="9BG7XK2LMQ" maxlength="20" required></label></div>
      <button class="btn btn-gold btn-lg">${icon('check-decagram')}Confirm booking</button>
    </form>`);
  const setMethod = m => {
    method = m;
    const cash = m === 'Cash';
    $$('.pm', dlg).forEach(b => b.setAttribute('aria-checked', b.dataset.m === m));
    [$('.pay-steps', dlg), $('[data-online]', dlg), $('.pay-note', dlg)].forEach(el => { if (el) el.hidden = cash; });
    $('.pay-cash', dlg).hidden = !cash;
    $('[name=amount]', dlg).previousSibling.textContent = cash ? 'Cash amount (৳)' : 'Amount sent (৳)';
    if (cash) return;
    $('#payNum', dlg).textContent = numbers[m];
    $('#payName', dlg).textContent = m;
  };
  setMethod(method);
  $('.pay-methods', dlg).onclick = e => { const b = e.target.closest('[data-m]'); if (b) setMethod(b.dataset.m); };
  dlg.addEventListener('click', e => {
    const c = e.target.closest('[data-copy]');
    if (c) navigator.clipboard?.writeText(c.dataset.copy === 'id' ? h.id : numbers[method]).then(() => toast('Copied'));
  });
  // Countdown; when it ends the hours are released and the form closes
  const tick = setInterval(() => {
    const left = h.until - Date.now();
    $('#payClock', dlg).textContent = clock(left);
    $('.pay-timer', dlg).classList.toggle('low', left < 60000);
    if (left > 0) return;
    clearInterval(tick);
    $('form', dlg).outerHTML = `<div class="pay-over">${icon('timer-off-outline')}<p>Time is over and the slots were released. Pick your slots again to book.</p><button class="btn" data-close>Pick again</button></div>`;
  }, 1000);
  dlg.addEventListener('close', () => {
    clearInterval(tick);
    if (!paid) api('release', { id: h.id, phone: h.phone }).catch(() => {}).finally(() => loadDay(h.date));
  });
  $('form', dlg).addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target)), amt = Number(f.amount), cash = method === 'Cash', trx = cash ? '' : f.trxId.trim();
    if (!(amt >= h.advance && amt <= h.total)) return toast(`Amount must be between ${taka(h.advance)} and ${taka(h.total)}.`, 'error');
    if (!cash && !/^[A-Za-z0-9]{6,20}$/.test(trx)) return toast('Enter the TrxID from your payment message.', 'error');
    await busy(e.submitter || $('button', e.target), async () => {
      try {
        const r = await api('pay', { id: h.id, phone: h.phone, method, trxId: trx, amount: amt });
        paid = true;
        clearInterval(tick);
        S.sel.clear();
        loadDay(h.date);
        doneView(dlg, { ...h, ...r });
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}

function doneView(dlg, r) {
  const s = S.cfg.settings, day = fmtDate(r.date, { weekday: 'short', day: 'numeric', month: 'short' });
  const cash = !r.trxId, paidLine = cash ? `Cash ${taka(r.payClaim)} at the counter` : `Paid ${taka(r.payClaim)} by ${r.payMethod}, TrxID ${r.trxId}`;
  const msg = `Hello ${s.name}, I booked ${r.id}.\nDay: ${day}\nTime: ${spansText(r.sp)}\nName: ${r.name}\n${paidLine}\nPlease confirm.`;
  dlg.innerHTML = `<button class="modal-x" type="button" aria-label="Close">${icon('close')}</button>
    ${icon('check-circle', 'done-icon')}<h2>Booking received</h2>
    <p>Your booking ID</p><div class="booking-ids"><span>${esc(r.id)}</span></div>
    <ul class="done-list"><li>${icon('calendar')} ${day}: ${spansText(r.sp)}</li><li>${icon(cash ? 'cash' : 'cash-check')} ${esc(paidLine)}</li>
      <li>${icon('cash')} Total ${taka(r.total)}, rest ${taka(r.total - r.payClaim)} at the turf</li></ul>
    <div class="pay-box">Your slots are <b>On hold</b> while we ${cash ? 'wait for the cash' : 'check the payment'}. Once confirmed they show as <b>Booked</b> and you get a WhatsApp message.</div>
    <div class="modal-actions"><button class="btn" data-close>Done</button>
    <a class="btn btn-turf" href="${waLink(s.whatsapp, msg)}" target="_blank" rel="noopener">${icon('whatsapp')}Send on WhatsApp</a></div>`;
}

/* ───── Hero card: today's real availability ───── */

function renderToday(slots) {
  const free = slots.filter(x => x.state === 'free'), count = st => slots.filter(x => x.state === st).length;
  $('#todayFree').textContent = free.length;
  $('#todayFreeLabel').textContent = `Slot${free.length === 1 ? '' : 's'} Free Today`;
  $('#todaySub').textContent = free.length
    ? `${count('booked')} booked, ${count('onhold')} on hold. Next free: ${spanLabel([free[0].start, free[0].end])}` : 'Fully booked today. Try tomorrow.';
  // Tick width follows slot length; a label under the first slot of each group
  $('#todayRuler').innerHTML = slots.map((x, i) => `<div class="tick ${x.state}" style="flex-grow:${x.end - x.start}" title="${spanLabel([x.start, x.end])}: ${STATE_TEXT[x.state] || 'Free'}">
    ${!i || x.group !== slots[i - 1].group ? `<span>${tLabel(x.start).replace(':00', '')}</span>` : ''}</div>`).join('');
}

/* ───── Events ───── */

$('#days').addEventListener('click', e => pickDate(e.target.closest('.day')?.dataset.date));
$('#otherDate').addEventListener('change', e => pickDate(e.target.value));
$('#board').addEventListener('click', e => {
  const btn = e.target.closest('.slot');
  if (!btn || btn.disabled) return;
  const k = btn.dataset.k, max = S.cfg.settings.maxHours;
  if (S.sel.has(k)) S.sel.delete(k);
  else if (S.sel.size >= max) return toast(`You can pick up to ${max} slots in one booking.`, 'error');
  else S.sel.add(k);
  renderBoard();
});
$('#menuBtn').addEventListener('click', () => $('#menuBtn').setAttribute('aria-expanded', $('#nav').classList.toggle('open')));
$('#nav').addEventListener('click', e => e.target.closest('a') && $('#nav').classList.remove('open'));
// Coming back to the tab: refresh if the data is older than a minute
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.cfg && Date.now() - S.bootAt > 60000) refreshAll().catch(() => {}); });
// Mobile: hide the floating price bar while the real summary is on screen
new IntersectionObserver(([e]) => document.body.classList.toggle('summary-visible', e.isIntersecting)).observe($('#summary'));

// Start last, so every function and constant above already exists when cached data paints synchronously.
boot();
