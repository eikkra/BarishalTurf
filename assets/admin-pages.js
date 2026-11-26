// Dashboard pages + charts. Pure renderers: read state A (admin-core.js), return HTML strings.
// Buttons carry data-act / data-id; admin-core.js handles them.

const STATUS_ICON = { Pending: 'clock-outline', Confirmed: 'check-circle-outline', Completed: 'flag-checkered', Cancelled: 'close-circle-outline',
  Paid: 'cash-check', Partial: 'cash-minus', Unpaid: 'cash-remove', Check: 'shield-search' };
const STATUS_FILL = { Confirmed: '#17663f', Pending: '#b86e00', Completed: '#34507a', Cancelled: '#9e2a23' };

const chip = s => (s ? `<span class="chip chip-${s}">${icon(STATUS_ICON[s])}${s === 'Check' ? 'Payment to check' : s}</span>` : '');
/** "5:00–8:00 PM, 9:30–11:00 PM" for a booking's slots (b.sp = [[startMin, endMin], …]) */
const bTime = b => spansText(b.sp);
const t0 = b => (b.sp[0] || [0])[0];
const overlaps = (sp, a, z) => sp.some(([x, y]) => x < z && a < y);
/** How many price-list slots the day's bookings use */
const slotsTaken = d => A.d.pricing.filter(x => (A.byDate[d] || []).some(b => overlaps(b.sp, x.start, x.end))).length;
/** Online payment the customer sent, waiting for the admin to check the TrxID */
/** A website booking whose payment the admin still has to check (TrxID) or collect (cash). */
const unchecked = b => b.payMethod && Number(b.payClaim) > 0 && !b.paid;
const claim = b => (unchecked(b) ? `<small class="claim${b.trxId ? '' : ' cash'}">${b.trxId ? `${esc(b.payMethod)} ${taka(b.payClaim)} · TrxID <b>${esc(b.trxId)}</b>` : `Cash ${taka(b.payClaim)} · collect at counter`}</small>` : '');
const confirmLabel = b => (unchecked(b) ? (b.trxId ? 'Verify & confirm' : 'Cash received & confirm') : 'Confirm');
const sumBy = (arr, k) => arr.reduce((t, x) => t + (Number(typeof k === 'function' ? k(x) : x[k]) || 0), 0);
const kpi = (ic, label, value, sub = '') => `<div class="kpi">${icon(ic)}<span>${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
const empty = (msg, ic = 'inbox-outline') => `<div class="empty">${icon(ic)}<p>${msg}</p></div>`;
const who = b => `<button class="link" data-act="view" data-id="${esc(b.id)}">${esc(b.name)}</button><small>${esc(b.phone)}</small>`;
const thumbs = text => `<div class="thumbs">${splitList(text).map(u => `<img src="${esc(imgSrc(u))}" alt="" loading="lazy" onerror="this.classList.add('bad')">`).join('')}</div>`;
const when = b => `${fmtDate(b.date)}<small>${bTime(b)}</small>`;
const act = (a, id, ic, label, cls = '') => `<button class="btn btn-sm ${cls}" data-act="${a}" data-id="${esc(id)}">${icon(ic)}${label}</button>`;
const iconAct = (a, id, ic, label) => `<button class="btn btn-icon btn-ghost" data-act="${a}" data-id="${esc(id)}" title="${label}" aria-label="${label}">${icon(ic)}</button>`;
const panel = (title, body, extra = '') => `<section class="panel"><div class="panel-head"><h2>${title}</h2>${extra}</div>${body}</section>`;

function waBtn(b) {
  const s = A.d.settings, slot = `${fmtDate(b.date, { weekday: 'short', day: 'numeric', month: 'short' })}, ${bTime(b)}`;
  const text = b.status === 'Pending'
    ? `Hi ${b.name}, we got your booking ${b.id} for ${slot}${b.trxId ? ` with TrxID ${b.trxId}. We are checking the payment.` : unchecked(b) ? `. Please pay ${taka(b.payClaim)} in cash at the counter to confirm it.` : `. Please send ${taka(Math.max(0, Math.ceil(b.total * s.advancePercent / 100) - b.paid))} advance by bKash/Nagad to ${s.bkashNumber} with reference ${b.id}.`}`
    : `Hi ${b.name}, your booking ${b.id} for ${slot} is ${b.status.toLowerCase()}. ${b.due > 0 ? `Due: ${taka(b.due)}. ` : ''}Thank you, ${s.name}`;
  return `<a class="btn btn-icon btn-ghost" href="${waLink(b.phone, text)}" target="_blank" rel="noopener" title="WhatsApp ${esc(b.name)}" aria-label="WhatsApp ${esc(b.name)}">${icon('whatsapp')}</a>`;
}

function table(cols, rows, emptyMsg) {
  if (!rows.length) return empty(emptyMsg, 'table-search');
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(r => `<tr>${r.map((c, i) => `<td data-label="${cols[i]}"><div>${c}</div></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

const statusSelect = b => `<select class="status-select chip-${b.status}" data-change="status" data-id="${esc(b.id)}" aria-label="Status of ${esc(b.id)}">
  ${A.d.statuses.map(s => `<option ${s === b.status ? 'selected' : ''}>${s}</option>`).join('')}</select>`;

/* ───── Charts ───── */

/** Paired bars: booked value (s1) vs collected (s2). rows: [{label, a, b}] */
function moneyChart(rows) {
  const max = Math.max(1, ...rows.flatMap(r => [r.a, r.b])), step = Math.ceil(rows.length / 8);
  return `<div class="chart">
    <div class="legend"><span><i class="sw s1"></i>Booked value</span><span><i class="sw s2"></i>Collected</span></div>
    <div class="plot"><div class="gridlines"><span>${taka(max)}</span><span>${taka(max / 2)}</span><span>৳0</span></div>
      <div class="bars">${rows.map((r, i) => `<div class="col" tabindex="0" data-tip="${esc(`${r.label}|${taka(r.a)}|${taka(r.b)}`)}">
        <div class="pair"><i class="s1" style="height:${r.a / max * 100}%"></i><i class="s2" style="height:${r.b / max * 100}%"></i></div>
        <small>${i % step === 0 ? esc(r.label) : ''}</small></div>`).join('')}</div></div></div>`;
}

/** Horizontal bars with the value written at the end. items: [{label, v, color?}] */
function hbars(items, fmt = String) {
  const max = Math.max(1, ...items.map(x => x.v));
  return items.length ? `<div class="hbars">${items.map(x => `<div class="hb"><span>${x.label}</span>
    <div class="track"><i style="width:${x.v / max * 100}%${x.color ? `;background:${x.color}` : ''}"></i></div><b>${fmt(x.v)}</b></div>`).join('')}</div>` : empty('No data for this period.');
}

/** Per-day money rows for a date range. */
function dailyMoney(from, to) {
  const rows = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    rows.push({ label: fmtDate(d, { day: 'numeric', month: 'short' }),
      a: sumBy(A.d.bookings.filter(b => b.date === d && b.status !== 'Cancelled'), 'total'),
      b: sumBy(A.d.payments.filter(p => String(p.date).startsWith(d)), 'amount') });
  }
  return rows;
}

/* ───── Pages ───── */

const PAGES = {
  overview() {
    const { today } = A.d, bk = A.d.bookings;
    const todays = bk.filter(b => b.date === today && b.held).sort((a, b) => t0(a) - t0(b));
    const requests = bk.filter(b => b.status === 'Pending' && b.source === 'web' && b.date >= today).sort((a, b) => String(b.createdAt).localeCompare(a.createdAt));
    const reqItem = b => `<li class="item"><div class="who">${who(b)}</div><div>${when(b)}</div>
      <div>${taka(b.total)}${claim(b) || `<small>${b.paid ? `Paid ${taka(b.paid)}` : 'No advance yet'}</small>`}</div><div>${chip(unchecked(b) ? 'Check' : 'Pending')}</div>
      <div class="item-act">${act('confirm', b.id, 'check-decagram', confirmLabel(b), 'btn-turf')}${iconAct('pay', b.id, 'cash-plus', 'Record payment')}${waBtn(b)}${iconAct('cancel', b.id, 'close', 'Cancel booking')}</div></li>`;
    const dayItem = b => `<li class="item"><div class="time">${bTime(b)}</div><div class="who">${who(b)}</div>
      <div>${taka(b.total)}<small>${b.due > 0 ? `Due ${taka(b.due)}` : 'Fully paid'}</small></div><div>${chip(b.status)}</div>
      <div class="item-act">${b.due > 0 ? iconAct('pay', b.id, 'cash-plus', 'Record payment') : ''}${iconAct('edit', b.id, 'pencil', 'Edit')}${waBtn(b)}</div></li>`;
    return `<p class="hello">Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}. Here is ${esc(A.d.settings.name)} today.</p>
    <div class="kpis">
      ${kpi('calendar-today', "Today's bookings", todays.length, `${sumBy(todays, 'hours')} hours on the pitch`)}
      ${kpi('cash', "Today's booked value", taka(sumBy(todays, 'total')))}
      ${kpi('cash-check', 'Collected today', taka(sumBy(A.d.payments.filter(p => String(p.date).startsWith(today)), 'amount')))}
      ${kpi('cash-clock', 'Still to collect', taka(sumBy(bk, 'due')), 'Across all active bookings')}
    </div>
    ${panel('Next 7 days', weekStrip(), '<a class="btn btn-sm btn-ghost" href="#schedule">Open calendar</a>')}
    ${panel('New website requests', requests.length ? `<ul class="list">${requests.map(reqItem).join('')}</ul>` : empty('No new requests. Website bookings land here first.'), `<span class="count">${requests.length}</span>`)}
    ${panel('Today', todays.length ? `<ul class="list">${todays.map(dayItem).join('')}</ul>` : empty('Nothing booked today yet.', 'calendar-blank'), '<a class="btn btn-sm btn-ghost" href="#schedule">Open schedule</a>')}
    ${panel('Last 14 days', moneyChart(dailyMoney(addDays(today, -13), today)))}`;
  },

  bookings() {
    const f = A.f, q = f.q.toLowerCase();
    const rows = A.d.bookings.filter(b => (!f.status || b.status === f.status) && (!f.from || b.date >= f.from) && (!f.to || b.date <= f.to)
      && (!q || `${b.id} ${b.name} ${b.phone}`.toLowerCase().includes(q))).sort((a, b) => b.date.localeCompare(a.date) || t0(b) - t0(a));
    A.view = rows;
    const shown = rows.slice(0, A.limit);
    return `<div class="filters">
      <label class="search">${icon('magnify')}<input class="input" type="search" data-f="q" value="${esc(f.q)}" placeholder="Search name, phone or ID" aria-label="Search"></label>
      <select class="input" data-f="status" aria-label="Status"><option value="">All statuses</option>${A.d.statuses.map(s => `<option ${s === f.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <input class="input" type="date" data-f="from" value="${f.from}" aria-label="From date"><input class="input" type="date" data-f="to" value="${f.to}" aria-label="To date">
      <button class="btn" data-act="export-bookings">${icon('download')}Export CSV</button></div>
    <p class="meta">${rows.length} bookings, ${taka(sumBy(rows.filter(b => b.status !== 'Cancelled'), 'total'))} booked value</p>
    ${table(['Booking', 'Customer', 'Date & time', 'Total', 'Paid', 'Due', 'Status', 'Payment', ''], shown.map(b => [
      `<button class="link" data-act="view" data-id="${esc(b.id)}">${esc(b.id)}</button><small>${b.source === 'web' ? 'Website' : 'Counter'}</small>`, who(b), when(b), taka(b.total), taka(b.paid),
      b.due > 0 ? `<b class="due">${taka(b.due)}</b>` : taka(0), statusSelect(b), unchecked(b) && b.status === 'Pending' ? chip('Check') : chip(b.pay),
      `<div class="item-act">${iconAct('edit', b.id, 'pencil', 'Edit')}${b.due > 0 ? iconAct('pay', b.id, 'cash-plus', 'Record payment') : ''}${waBtn(b)}</div>`]), 'No bookings match these filters.')}
    ${rows.length > shown.length ? `<button class="btn more" data-act="more">Show more (${rows.length - shown.length} left)</button>` : ''}`;
  },

  schedule() {
    const day = A.f.day || A.d.today, month = A.f.cal || day.slice(0, 7);
    const title = fmtDate(month + '-01', { month: 'long', year: 'numeric' });
    const nav = `${iconAct('cal', -1, 'chevron-left', 'Previous month')}${iconAct('cal', 1, 'chevron-right', 'Next month')}`;
    return `<div class="sched">${panel(title, calendar(month, day), nav)}<div class="sched-day">${dayView(day)}</div></div>`;
  },

  customers() {
    const q = A.f.cq.toLowerCase(), rows = A.custs.filter(c => !q || `${c.name} ${c.phone}`.toLowerCase().includes(q));
    return `<div class="filters"><label class="search">${icon('magnify')}<input class="input" type="search" data-f="cq" value="${esc(A.f.cq)}" placeholder="Search name or phone" aria-label="Search"></label></div>
    <div class="kpis">${kpi('account-group-outline', 'Customers', A.custs.length)}${kpi('cash-check', 'Average paid per customer', taka(sumBy(A.custs, 'spent') / (A.custs.length || 1)))}</div>
    ${table(['Customer', 'Bookings', 'Total paid', 'Due', 'Last booking', ''], rows.map(c => [
      `<b>${esc(c.name)}</b><small>${esc(c.phone)}</small>`, c.count, taka(c.spent), c.due > 0 ? `<b class="due">${taka(c.due)}</b>` : taka(0), fmtDate(c.last),
      `<div class="item-act">${act('view-customer', c.phone, 'format-list-bulleted', 'Bookings')}<a class="btn btn-icon btn-ghost" href="${waLink(c.phone)}" target="_blank" rel="noopener" aria-label="WhatsApp ${esc(c.name)}">${icon('whatsapp')}</a></div>`]), 'No customers found.')}`;
  },

  payments() {
    const bk = A.d.bookings, active = bk.filter(b => b.status !== 'Cancelled'), booked = sumBy(active, 'total'), collected = sumBy(A.d.payments, 'amount');
    const dues = active.filter(b => b.due > 0).sort((a, b) => a.date.localeCompare(b.date) || t0(a) - t0(b));
    const log = [...A.d.payments].sort((a, b) => String(b.date).localeCompare(a.date));
    const tab = A.f.ptab;
    return `<div class="kpis">${kpi('cash', 'Booked value', taka(booked), 'Cancelled bookings left out')}${kpi('cash-check', 'Collected', taka(collected), 'Advances, settlements and refunds')}
      ${kpi('cash-clock', 'Still to collect', taka(sumBy(dues, 'due')), `${dues.length} bookings`)}${kpi('percent-outline', 'Collection rate', booked ? Math.round(collected / booked * 100) + '%' : '–')}</div>
    <div class="filters"><div class="seg" role="tablist"><button role="tab" data-act="ptab" data-id="dues" aria-selected="${tab === 'dues'}">Dues</button>
      <button role="tab" data-act="ptab" data-id="log" aria-selected="${tab === 'log'}">All payments</button></div>
      <button class="btn" data-act="export-payments">${icon('download')}Export CSV</button></div>
    ${tab === 'dues'
      ? table(['Booking', 'Customer', 'Date & time', 'Total', 'Paid', 'Due', ''], dues.map(b => [`<b>${esc(b.id)}</b>`, who(b), when(b), taka(b.total), taka(b.paid), `<b class="due">${taka(b.due)}</b>`,
        `<div class="item-act">${act('pay', b.id, 'cash-plus', 'Record payment', 'btn-turf')}${waBtn(b)}</div>`]), 'Nothing left to collect.')
      : table(['Date', 'Booking', 'Customer', 'Method', 'Reference', 'Amount', ''], log.map(p => {
        const b = A.byId[p.bookingId] || {};
        return [esc(String(p.date).slice(0, 16)), `<b>${esc(p.bookingId)}</b>`, esc(b.name || '–'), esc(p.method), esc(p.ref || '–'),
          `<b class="${p.amount < 0 ? 'due' : ''}">${taka(p.amount)}</b>`, iconAct('del-pay', p.id, 'delete-outline', 'Delete payment')];
      }), 'No payments recorded yet.')}`;
  },

  expenses() {
    const month = A.f.month || A.d.today.slice(0, 7), list = A.d.expenses.filter(e => String(e.date).startsWith(month)).sort((a, b) => b.date.localeCompare(a.date));
    const byCat = A.d.categories.map(c => ({ label: c, v: sumBy(list.filter(e => e.category === c), 'amount') })).filter(x => x.v).sort((a, b) => b.v - a.v);
    A.view = list;
    return `<div class="filters"><input class="input" type="month" data-f="month" value="${month}" aria-label="Month">
      <button class="btn btn-turf" data-act="add-exp">${icon('plus')}Add expense</button><button class="btn" data-act="export-expenses">${icon('download')}Export CSV</button></div>
    <div class="kpis">${kpi('receipt-text-outline', 'Spent this month', taka(sumBy(list, 'amount')), `${list.length} entries`)}${kpi('chart-donut', 'Biggest cost', byCat[0] ? esc(byCat[0].label) : '–', byCat[0] ? taka(byCat[0].v) : '')}</div>
    ${table(['Date', 'Expense', 'Category', 'Amount', ''], list.map(e => [fmtDate(e.date), `<b>${esc(e.title)}</b>${e.note ? `<small>${esc(e.note)}</small>` : ''}`, esc(e.category), taka(e.amount),
      `<div class="item-act">${iconAct('edit-exp', e.id, 'pencil', 'Edit')}${iconAct('del-exp', e.id, 'delete-outline', 'Delete')}</div>`]), 'No expenses in this month. Add the first one.')}`;
  },

  reports() {
    const [from, to] = periodRange(A.f.period), inR = d => String(d).slice(0, 10) >= from && String(d).slice(0, 10) <= to;
    const bk = A.d.bookings.filter(b => inR(b.date)), active = bk.filter(b => b.status !== 'Cancelled'), cancelled = bk.length - active.length;
    const collected = sumBy(A.d.payments.filter(p => inR(p.date)), 'amount'), spent = sumBy(A.d.expenses.filter(e => inR(e.date)), 'amount');
    const groups = [...new Set(A.d.pricing.map(x => x.group))].map(g => A.d.pricing.filter(x => x.group === g));
    const bandHours = groups.map(list => ({ label: esc(list[0].group), v: sumBy(active, b => list.filter(x => overlaps(b.sp, x.start, x.end)).length) }));
    const days = (new Date(to) - new Date(from)) / 864e5;
    return `<div class="filters"><select class="input" data-f="period" aria-label="Period">
      ${[['month', 'This month'], ['last', 'Last month'], ['30', 'Last 30 days'], ['all', 'All time']].map(([v, l]) => `<option value="${v}" ${v === A.f.period ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <span class="meta">${fmtDate(from)} – ${fmtDate(to)}</span></div>
    <div class="kpis">
      ${kpi('calendar-check-outline', 'Bookings', active.length, `${cancelled} cancelled (${bk.length ? Math.round(cancelled / bk.length * 100) : 0}%)`)}
      ${kpi('soccer-field', 'Hours played', +sumBy(active, 'hours').toFixed(1))}${kpi('cash', 'Booked value', taka(sumBy(active, 'total')))}
      ${kpi('cash-check', 'Collected', taka(collected))}${kpi('receipt-text-outline', 'Expenses', taka(spent))}
      ${kpi('scale-balance', 'Net cash', taka(collected - spent), 'Collected minus expenses')}</div>
    ${days <= 62 ? panel('Booked value and collections by day', moneyChart(dailyMoney(from, to))) : ''}
    <div class="cols">
      ${panel('Bookings by status', hbars(A.d.statuses.map(s => ({ label: chip(s), v: bk.filter(b => b.status === s).length, color: STATUS_FILL[s] }))))}
      ${panel('Slots booked by time of day', hbars(bandHours, v => v + ' slots'))}
      ${panel('Expenses by category', hbars(A.d.categories.map(c => ({ label: esc(c), v: sumBy(A.d.expenses.filter(e => inR(e.date) && e.category === c), 'amount') })).filter(x => x.v).sort((a, b) => b.v - a.v), taka))}
    </div>`;
  },

  pricing() {
    const s = A.d.settings, hm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const row = p => `<tr><td data-label="Group"><input class="input" name="group" value="${esc(p.group)}" list="slotGroups" required></td>
      <td data-label="Start"><input class="input" type="time" name="start" value="${p.start === '' ? '' : hm(p.start)}" required></td>
      <td data-label="End"><input class="input" type="time" name="end" value="${p.end === '' ? '' : hm(p.end)}" required></td>
      <td data-label="Weekday ৳"><input class="input" type="number" min="0" name="weekday" value="${p.weekday}" required></td>
      <td data-label="Weekend ৳"><input class="input" type="number" min="0" name="weekend" value="${p.weekend}" required></td>
      <td data-label="">${iconAct('del-band', '', 'delete-outline', 'Remove slot')}</td></tr>`;
    A.bandRow = row;
    return panel('Offer', `<form class="form" data-form="offer">
        <label class="switch"><input type="checkbox" name="offerActive" ${s.offerActive ? 'checked' : ''}><span></span>Give the discount when customers book</label>
        <div class="grid-2"><label class="field">Discount (%)<input class="input" type="number" min="0" max="90" name="offerPercent" value="${s.offerPercent}"></label>
        <label class="field">Banner text<input class="input" name="offerTitle" value="${esc(s.offerTitle)}" maxlength="80"></label></div>
        <div class="grid-2"><label class="field"><span>Offer starts <small>game date, empty = from now</small></span><input class="input" type="date" name="offerFrom" value="${esc(s.offerFrom)}"></label>
        <label class="field"><span>Offer ends <small>game date, empty = no end</small></span><input class="input" type="date" name="offerTo" value="${esc(s.offerTo)}"></label></div>
        <p class="meta">The discount is given only for games played on these dates. A booking made today for a later date outside them pays the full price. After the end date the banner hides by itself.</p>
        <label class="field"><span>Extra offer line <small>shown under prices, leave empty to hide</small></span><input class="input" name="offerNote" value="${esc(s.offerNote)}" maxlength="120"></label>
        <div class="form-end"><button class="btn btn-turf">${icon('content-save')}Save offer</button></div></form>`)
    + panel('Slots and booking rates', `<p class="meta">Each row is one bookable slot with its regular booking rate. The price table on the site shows these rates; the discount above is applied only when a customer books. A slot may end after midnight (e.g. 23:00 to 00:30).</p>
      <form class="form" data-form="rates"><datalist id="slotGroups">${[...new Set(A.d.pricing.map(x => x.group))].map(g => `<option value="${esc(g)}">`).join('')}</datalist>
      <div class="tbl-wrap"><table class="tbl rates"><thead><tr><th>Group</th><th>Start</th><th>End</th><th>Weekday ৳</th><th>Weekend ৳</th><th></th></tr></thead>
      <tbody id="rateRows">${A.d.pricing.map(row).join('')}</tbody></table></div>
      <div class="form-end"><button type="button" class="btn" data-act="add-band">${icon('plus')}Add slot</button><button class="btn btn-turf">${icon('content-save')}Save slots</button></div></form>`);
  },

  settings() {
    const s = A.d.settings, field = ([k, label, type = 'text', hint = '']) => {
      const head = `<span>${label} ${hint ? `<small>${hint}</small>` : ''}</span>`;
      if (type === 'images') return `<label class="field wide">${head}<textarea class="input" name="${k}" data-thumbs>${esc(s[k])}</textarea>${thumbs(s[k])}</label>`;
      if (type === 'switch') return `<label class="switch field wide"><input type="checkbox" name="${k}" ${s[k] ? 'checked' : ''}><span></span>${label} ${hint ? `<small>${hint}</small>` : ''}</label>`;
      if (type === 'textarea') return `<label class="field">${head}<textarea class="input" name="${k}">${esc(s[k])}</textarea></label>`;
      return `<label class="field">${head}<input class="input" type="${type}" name="${k}" value="${esc(s[k])}"></label>`;
    };
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], wk = String(s.weekendDays).split(',').map(x => x.trim());
    return `<form class="form" data-form="settings">${SETTING_GROUPS.map(([title, fields]) => panel(title, `<div class="grid-2">${fields.map(field).join('')}</div>
      ${title === 'Booking rules' ? `<fieldset class="days-pick"><legend>Weekend price days</legend>${days.map((d, i) => `<label><input type="checkbox" name="wd" value="${i}" ${wk.includes(String(i)) ? 'checked' : ''}>${d}</label>`).join('')}</fieldset>` : ''}`)).join('')}
      <div class="form-end sticky-save"><button class="btn btn-turf">${icon('content-save')}Save settings</button></div></form>
    ${panel('Admin password', `<form class="form" data-form="password"><div class="grid-2"><label class="field">New password<input class="input" type="password" name="next" minlength="6" autocomplete="new-password" required></label></div>
      <div class="form-end"><button class="btn">${icon('lock-reset')}Change password</button></div></form><p class="meta">Changing it signs out every other device.</p>`)}`;
  },
};

const SETTING_GROUPS = [
  ['Arena details', [['name', 'Arena name'], ['tagline', 'Tagline'], ['phone', 'Phone'], ['whatsapp', 'WhatsApp number', 'text', 'with 880, e.g. 8801711…'],
    ['email', 'Email', 'email'], ['facebook', 'Facebook page link', 'url'], ['messenger', 'Messenger link', 'url', 'e.g. https://m.me/…'], ['address', 'Address'],
    ['mapQuery', 'Map location', 'text', 'place name, or exact "lat, lng" from Google Maps'], ['facilities', 'Facilities', 'textarea', 'comma separated']]],
  ['Logo & photos', [['logoUrl', 'Logo link', 'images', 'Google Drive or image link; empty = built-in logo'],
    ['heroImages', 'Top slideshow photos', 'images', 'one link per line; Google Drive files must be shared "Anyone with the link"'],
    ['slideSeconds', 'Change photo every', 'number', 'seconds'], ['gallery', 'Photos section', 'images', 'one link per line, optional']]],
  ['Booking rules', [['maxHours', 'Most slots per online booking', 'number', 'slots'],
    ['bookAheadDays', 'Book up to', 'number', 'days ahead'], ['payMinutes', 'Time to pay online', 'number', 'minutes, 1 to 1440 (24 h)'], ['advancePercent', 'Advance to confirm', 'number', '% of total'],
    ['holidays', 'Holidays with weekend prices', 'textarea', 'dates like 2026-12-16, comma separated']]],
  ['About & footer', [['aboutTitle', 'About heading'], ['brandLine', 'Brand words', 'text', 'comma separated, e.g. Play, Friends, Fitness, Fun'],
    ['aboutText', 'About text', 'textarea'], ['footerText', 'Footer text', 'textarea'],
    ['footerNote', 'Footer note box', 'text', 'e.g. night match info'], ['aboutImage', 'About photo', 'images', 'empty = first slideshow photo']]],
  ['Online payment', [['cashActive', 'Offer "Cash" on the website payment screen', 'switch', 'no TrxID; the booking stays On hold until you confirm the cash'], ['bkashNumber', 'bKash number'], ['nagadNumber', 'Nagad number'], ['paymentInfo', 'Extra note on the payment screen', 'textarea']]],
];

function periodRange(p) {
  const t = A.d.today, m = t.slice(0, 7), monthEnd = mm => addDays(addDays(mm + '-01', 32).slice(0, 7) + '-01', -1);
  if (p === 'last') { const lm = addDays(m + '-01', -1).slice(0, 7); return [lm + '-01', monthEnd(lm)]; }
  if (p === '30') return [addDays(t, -29), t];
  if (p === 'all') return [A.d.bookings.reduce((a, b) => (b.date < a ? b.date : a), t), A.d.bookings.reduce((a, b) => (b.date > a ? b.date : a), t)];
  return [m + '-01', monthEnd(m)];
}

/** One day slot by slot: holds (paying now), bookings, blocks, free slots with Book / Block buttons. */
function dayView(day) {
  const now = day === A.d.today ? A.d.min : day < A.d.today ? 1e4 : -1; // minutes since midnight
  const bk = A.byDate[day] || [], bl = A.d.blocks.filter(x => x.date === day), ho = A.d.holds.filter(x => x.date === day);
  // Who uses each slot; touching slots of the same booking/hold/block become one row
  const runs = [];
  A.d.pricing.forEach(x => {
    const o = ho.find(h => overlaps(h.sp, x.start, x.end)), b = bk.find(y => overlaps(y.sp, x.start, x.end)), k = bl.find(y => overlaps(y.sp, x.start, x.end));
    const owner = o ? ['held', o] : b ? ['booking', b] : k ? ['blocked', k] : ['free', null];
    const last = runs[runs.length - 1];
    if (last && owner[1] && last.item === owner[1] && last.end === x.start) { last.end = x.end; last.n++; }
    else runs.push({ type: owner[0], item: owner[1], start: x.start, end: x.end, key: x.key, n: 1 });
  });
  const till = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dhaka' });
  const rows = runs.map(r => {
    const time = spanLabel([r.start, r.end]), x = r.item;
    if (r.type === 'held') return `<li class="srow held"><div class="stime">${time}</div><div class="who"><b>${icon('timer-sand')} ${esc(x.name)}</b><small>${esc(x.phone)}</small></div>
        <div><small>Paying now, kept till ${till(x.until)}</small></div><div></div><div></div></li>`;
    if (r.type === 'booking') return `<li class="srow ${x.status === 'Pending' ? 'onhold' : 'booked'}"><div class="stime">${time}${bTime(x) !== time ? `<small>part of ${esc(x.id)}</small>` : ''}</div><div class="who">${who(x)}</div>
        <div>${taka(x.total)}${claim(x) || `<small>${x.due > 0 ? `Due ${taka(x.due)}` : 'Fully paid'}</small>`}</div><div>${x.status === 'Pending' ? `<span class="chip chip-Pending">${icon('clock-outline')}On hold</span>` : chip(x.status)}</div>
        <div class="item-act">${x.status === 'Pending' && unchecked(x) ? act('confirm', x.id, 'shield-check', confirmLabel(x), 'btn-turf') : ''}${x.due > 0 && !unchecked(x) ? iconAct('pay', x.id, 'cash-plus', 'Record payment') : ''}${iconAct('edit', x.id, 'pencil', 'Edit')}${waBtn(x)}</div></li>`;
    if (r.type === 'blocked') return `<li class="srow blocked"><div class="stime">${time}</div><div class="who"><b>${icon('cone')} ${esc(x.reason)}</b><small>Closed for booking</small></div>
        <div></div><div></div><div class="item-act">${act('unblock', x.id, 'lock-open-variant-outline', 'Open again')}</div></li>`;
    return `<li class="srow free${r.start < now ? ' gone' : ''}"><div class="stime">${time}</div><div class="who"><b>Free</b></div><div></div><div></div>
        <div class="item-act">${act('book-slot', r.key, 'plus', 'Book')}${act('block', r.key, 'cone', 'Block')}</div></li>`;
  });
  const count = t => sumBy(runs.filter(r => t(r)), 'n');
  return `<div class="filters daynav">
    ${iconAct('day', -1, 'chevron-left', 'Previous day')}<input class="input" type="date" data-f="day" value="${day}" aria-label="Day">${iconAct('day', 1, 'chevron-right', 'Next day')}
    <button class="btn" data-act="day" data-id="0">Today</button><b class="dayname">${fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}</b></div>
  <div class="kpis">${kpi('soccer-field', 'Booked slots', count(r => r.type === 'booking' && r.item.status !== 'Pending'), taka(sumBy(bk, 'total')) + ' booked value')}
    ${kpi('clock-outline', 'On hold', count(r => r.type === 'held' || (r.type === 'booking' && r.item.status === 'Pending')), 'paid, waiting for your check')}
    ${kpi('calendar-blank-outline', 'Free slots', count(r => r.type === 'free'))}${kpi('cone', 'Blocked slots', count(r => r.type === 'blocked'))}</div>
  <section class="panel"><ul class="list schedule">${rows.join('')}</ul></section>`;
}

/** Month grid: each day shows how many bookings and how full the pitch is. Click a day to open it. */
function calendar(month, sel) {
  const first = month + '-01', lead = new Date(first + 'T12:00:00Z').getUTCDay(), open = A.d.pricing.length || 1;
  const days = []; for (let d = first; d.startsWith(month); d = addDays(d, 1)) days.push(d);
  const cell = d => {
    const bk = A.byDate[d] || [], hrs = slotsTaken(d), pending = bk.filter(b => b.status === 'Pending').length;
    const cls = ['cal-day', d === sel && 'on', d === A.d.today && 'today', d < A.d.today && 'past'].filter(Boolean).join(' ');
    return `<button class="${cls}" data-act="pick-day" data-id="${d}" aria-label="${fmtDate(d, { day: 'numeric', month: 'long' })}: ${bk.length} bookings">
      <b>${Number(d.slice(8))}</b>${bk.length ? `<small>${bk.length} bk</small>` : ''}${pending ? `<em title="${pending} pending"></em>` : ''}
      <i class="occ" style="--p:${Math.min(100, hrs / open * 100)}%"></i></button>`;
  };
  return `<div class="cal">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(x => `<span class="cal-h">${x}</span>`).join('')}
    ${'<span></span>'.repeat(lead)}${days.map(cell).join('')}</div>
    <p class="meta cal-key"><i class="occ" style="--p:60%"></i> bar = slots booked <em></em> = waiting for confirmation</p>`;
}

/** Overview strip: the next 7 days at a glance. */
function weekStrip() {
  const open = A.d.pricing.length || 1;
  return `<div class="week">${Array.from({ length: 7 }, (_, i) => addDays(A.d.today, i)).map((d, i) => {
    const bk = A.byDate[d] || [], hrs = slotsTaken(d), pending = bk.filter(b => b.status === 'Pending').length;
    return `<button class="wk" data-act="pick-day" data-id="${d}"><span>${i ? fmtDate(d, { weekday: 'short' }) : 'Today'}</span>
      <b>${fmtDate(d, { day: 'numeric', month: 'short' })}</b><i class="occ" style="--p:${Math.min(100, hrs / open * 100)}%"></i>
      <small>${hrs} of ${open} slots taken</small>${pending ? `<small class="pend">${pending} waiting</small>` : ''}</button>`;
  }).join('')}</div>`;
}
