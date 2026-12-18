const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const RANK = { 'Visit now': 1, 'This week': 2, 'Follow up': 3, 'Protect buyer': 4, 'Add to the beat': 5 };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function median(values) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function addDays(iso, days) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function dayDiff(from, to) {
    return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

function formatShort(iso) {
    if (!iso) return '—';
    const [, m, d] = iso.split('-').map(Number);
    return `${d} ${MONTHS[m - 1]}`;
}

function gapsFromDates(dates) {
    const unique = [...new Set(dates.filter(Boolean))].sort();
    const gaps = [];
    for (let i = 1; i < unique.length; i += 1) gaps.push(dayDiff(unique[i - 1], unique[i]));
    return gaps;
}

function cycleFromGaps(gaps) {
    let values = [...gaps].filter(n => n > 0).sort((a, b) => a - b);
    if (!values.length) return null;
    if (values.length >= 4) {
        const body = values.slice(0, -1);
        const bodyMedian = median(body);
        if (values[values.length - 1] > bodyMedian * 2) values = body;
    }
    return { typical: median(values), low: values[0], high: values[values.length - 1] };
}

function noteHint(notes) {
    const text = String(notes || '').toLowerCase();
    if (text.includes('slow')) return 'Latest note points to slow product movement.';
    if (text.includes('not available')) return 'Latest note says the owner was not available.';
    if (text.includes('closed')) return 'Latest note says the outlet was closed.';
    if (text.includes('no current')) return 'Latest note says there is no current requirement.';
    if (text.includes('payment')) return 'Latest note points to a payment issue.';
    return '';
}

function normalDay(value) {
    const text = String(value || '').trim().toLowerCase();
    if (!text) return '';
    if (text.startsWith('flex')) return 'Flexible';
    return DAY_NAMES.find(day => day.toLowerCase() === text || day.slice(0, 3).toLowerCase() === text.slice(0, 3)) || '';
}

function weekdayOnOrAfter(dayName, fromIso) {
    const target = DAY_NAMES.indexOf(dayName);
    if (target < 0) return fromIso;
    const [y, m, d] = fromIso.split('-').map(Number);
    const current = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return addDays(fromIso, (target - current + 7) % 7);
}

function classifyVisits(visits, visitDayByOutlet) {
    const groups = new Map();
    visits.forEach(visit => {
        const date = String(visit.visit_date || '').slice(0, 10);
        const person = String(visit.created_by_email || '').toLowerCase();
        const key = `${person}|${date}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(visit);
    });
    groups.forEach(group => {
        const counts = new Map();
        group.forEach(visit => {
            const day = visitDayByOutlet.get(visit.outlet_id) || '';
            if (!day || day === 'Flexible') return;
            counts.set(day, (counts.get(day) || 0) + 1);
        });
        let mode = '';
        let modeCount = 0;
        counts.forEach((count, day) => {
            if (count > modeCount) { mode = day; modeCount = count; }
        });
        group.forEach(visit => {
            const day = visitDayByOutlet.get(visit.outlet_id) || '';
            visit.area = day === 'Flexible' || (mode ? day === mode : true);
        });
    });
    return visits;
}

function planOutlet(input) {
    const own = cycleFromGaps(input.gaps || []);
    let typical = own?.typical || null;
    let low = own?.low || null;
    let high = own?.high || null;
    let estimated = false;
    if (!own && input.lastOrder && input.distributorTypical) {
        typical = low = high = input.distributorTypical;
        estimated = true;
    }
    const typicalDue = input.lastOrder && typical ? addDays(input.lastOrder, typical) : '';
    const lateDate = input.lastOrder && high ? addDays(input.lastOrder, high) : '';
    const areaDates = [...(input.areaVisitDates || [])].filter(Boolean).sort();
    const since = areaDates.filter(date => !input.lastOrder || date > input.lastOrder);
    const cleared = Boolean(typicalDue && areaDates.some(date => date >= typicalDue));
    const hint = noteHint(input.latestAreaNote);
    const repeat = since.length >= 2;
    const today = input.today;
    let label = '';
    if (lateDate && today > lateDate && !cleared) label = 'Visit now';
    else if (typicalDue && lateDate && !cleared && today <= lateDate && ((typicalDue >= today && typicalDue <= addDays(today, 7)) || (today > typicalDue && lateDate <= addDays(today, 7)))) label = 'This week';
    else if (!input.lastOrder && areaDates.length) label = 'Follow up';
    else if (repeat) label = 'Follow up';
    else if (input.lastOrder && since.length === 0 && typicalDue && today < typicalDue) label = 'Protect buyer';
    else if (!input.lastOrder && !areaDates.length) label = 'Add to the beat';
    if (!label) return null;
    const band = estimated
        ? `Cycle is estimated at ${typical} days from the distributor's other outlets.`
        : typical ? `Usually orders every ${typical} days, sometimes from ${low} to ${high}.` : '';
    let reason = '';
    if (label === 'Visit now') reason = `${band} Last order ${formatShort(input.lastOrder)}. The normal band ended ${formatShort(lateDate)}. No area visit has covered this cycle.`;
    else if (label === 'This week') reason = `${band} Last order ${formatShort(input.lastOrder)}. Due ${formatShort(typicalDue)}, and still inside the normal band until ${formatShort(lateDate)}.`;
    else if (label === 'Follow up') reason = input.lastOrder
        ? `${since.length} area visits since the last order have not produced another order. ${band}`
        : `${areaDates.length} area ${areaDates.length === 1 ? 'visit' : 'visits'} in the last 180 days, and no order.`;
    else if (label === 'Protect buyer') reason = `Last order ${formatShort(input.lastOrder)}. No area visit since that order. Next order is due ${formatShort(typicalDue)}.`;
    else reason = 'No area visit and no order in the last 180 days.';
    if (repeat && label !== 'Follow up') reason += ` ${since.length} area visits since the last order did not produce an order.`;
    if (hint) reason += ` ${hint}`;
    return {
        label,
        reason: reason.replace(/\s+/g, ' ').trim(),
        insight: hint || (repeat ? 'Repeated area visits without an order.' : ''),
        typical, low, high, typicalDue, lateDate, estimated,
        areaVisitsSinceOrder: since.length,
        repeat
    };
}

function scheduleClubs(rows, today) {
    const groups = new Map();
    rows.forEach(row => {
        if (!row.label) return;
        const key = `${row.salesperson || row.distributor_id}|${row.visit_day || 'Unassigned'}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
    });
    groups.forEach(list => {
        list.sort((a, b) => RANK[a.label] - RANK[b.label] || String(a.outlet_name).localeCompare(String(b.outlet_name)));
        const day = list[0].visit_day;
        const first = day && day !== 'Flexible' && day !== 'Unassigned' ? weekdayOnOrAfter(day, today) : today;
        const second = addDays(first, 7);
        list.forEach((row, index) => {
            row.slot = index < 15 ? first : second;
            row.slotWeek = index < 15 ? 'this' : 'next';
        });
    });
    return rows;
}

const beatApi = { median, cycleFromGaps, addDays, dayDiff, gapsFromDates, classifyVisits, planOutlet, scheduleClubs, weekdayOnOrAfter, noteHint, formatShort, normalDay };
if (typeof module !== 'undefined' && module.exports) module.exports = beatApi;

if (typeof document !== 'undefined') {
    const SUPABASE_URL = 'https://jaasosewjbrwdklscxrn.supabase.co';
    const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImphYXNvc2V3amJyd2RrbHNjeHJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAxMjAxMDEsImV4cCI6MjA4NTY5NjEwMX0.OE-dD6EN5DR3fvnaAd9jW3cJ7_5sYXNkY5vOQFQ00w0';
    const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true }, global: { fetch: async (url, options) => { const u = new URL(url), auth = u.pathname.startsWith('/auth/v1/'), proxy = new URL('/sales/proxy.php', location.origin); proxy.searchParams.set('type', auth ? 'auth' : 'rest'); proxy.searchParams.set('path', u.pathname.replace(auth ? '/auth/v1/' : '/rest/v1/', '')); u.searchParams.forEach((v, k) => proxy.searchParams.append(k, v)); return fetch(proxy, options); } } });
    const $ = id => document.getElementById(id);
    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let distributors = [];
    let rows = [];
    let visits = [];
    let activeLabel = '';
    let activeDay = '';
    let todayIso = '';
    let loadedFor = '';
    let loadedStart = '';
    let rangeFrom = '';
    let rangeTo = '';
    let page = 1;
    let currentShown = [];
    const PAGE_SIZE = 100;
    let distributorPicker;
    let personPicker;
    let currentUserEmail = '';
    let rotationEmail = '';
    let accessRole = '';
    class SmartMulti {
        constructor(id, placeholder) {
            this.root = $(id);
            this.placeholder = placeholder;
            this.options = [];
            this.selected = new Set();
            this.root.innerHTML = '<button type="button" class="smart-trigger"></button><div class="smart-menu"><input type="search" placeholder="Search..."><div class="smart-actions"><button type="button" data-action="all">All</button><button type="button" data-action="clear">Clear</button></div><div class="smart-options"></div></div>';
            this.trigger = this.root.querySelector('.smart-trigger');
            this.menu = this.root.querySelector('.smart-menu');
            this.search = this.root.querySelector('input');
            this.box = this.root.querySelector('.smart-options');
            this.trigger.onclick = event => { event.stopPropagation(); document.querySelectorAll('.smart-menu.open').forEach(menu => { if (menu !== this.menu) menu.classList.remove('open'); }); this.menu.classList.toggle('open'); };
            this.search.oninput = () => this.renderOptions();
            this.menu.onclick = event => event.stopPropagation();
            this.menu.querySelector('[data-action="all"]').onclick = () => { this.options.forEach(option => this.selected.add(String(option.value))); this.render(); };
            this.menu.querySelector('[data-action="clear"]').onclick = () => { this.selected.clear(); this.render(); };
            document.addEventListener('click', () => this.menu.classList.remove('open'));
            this.render();
        }
        setOptions(options) {
            const valid = new Set(options.map(option => String(option.value)));
            this.selected = new Set([...this.selected].filter(value => valid.has(value)));
            this.options = options;
            this.render();
        }
        getSelected() { return [...this.selected]; }
        render() { this.renderOptions(); this.trigger.textContent = !this.selected.size ? `All ${this.placeholder}` : this.selected.size === 1 ? (this.options.find(option => String(option.value) === [...this.selected][0])?.label || this.placeholder) : `${this.selected.size} ${this.placeholder} selected`; }
        renderOptions() {
            const term = this.search.value.toLowerCase();
            this.box.innerHTML = this.options.filter(option => option.label.toLowerCase().includes(term)).map(option => `<label><input type="checkbox" value="${esc(option.value)}" ${this.selected.has(String(option.value)) ? 'checked' : ''}><span>${esc(option.label)}</span></label>`).join('');
            this.box.querySelectorAll('input').forEach(box => { box.onchange = () => { box.checked ? this.selected.add(box.value) : this.selected.delete(box.value); this.render(); }; });
        }
    }

    const istParts = value => { const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value)); const get = type => parts.find(p => p.type === type)?.value || ''; return { year: get('year'), month: get('month'), day: get('day') }; };
    const dateIST = value => { const p = istParts(value); return `${p.year}-${p.month}-${p.day}`; };
    function businessHour(value) { if (!value) return false; const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(value)); const hour = Number(p.find(x => x.type === 'hour')?.value); const minute = Number(p.find(x => x.type === 'minute')?.value); const total = hour * 60 + minute; return total >= 540 && total <= 1140; }
    async function email() { const cached = JSON.parse(localStorage.getItem('k95_user') || 'null')?.email; if (cached) return cached; const r = await Promise.race([db.auth.getSession(), new Promise(resolve => setTimeout(() => resolve({ data: { session: null } }), 2500))]); return r?.data?.session?.user?.email; }
    async function fetchPages(make) { const out = []; for (let from = 0; ; from += 1000) { const { data, error } = await make().range(from, from + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break; } return out; }

    function buildRows(outletRows, visitRows, orderRows, today) {
        const visitDayByOutlet = new Map(outletRows.map(o => [o.outlet_id, normalDay(o.visit_day)]));
        const validVisits = classifyVisits(visitRows.filter(v => businessHour(v.created_at)), visitDayByOutlet);
        const ordersByOutlet = new Map();
        orderRows.forEach(order => { if (!order.outlet_id) return; const date = dateIST(order.created_at); const list = ordersByOutlet.get(order.outlet_id) || []; list.push(date); ordersByOutlet.set(order.outlet_id, list); });
        const areaByOutlet = new Map();
        const allByOutlet = new Map();
        validVisits.forEach(visit => {
            if (!visit.outlet_id) return;
            const all = allByOutlet.get(visit.outlet_id) || [];
            all.push(visit);
            allByOutlet.set(visit.outlet_id, all);
            if (!visit.area) return;
            const list = areaByOutlet.get(visit.outlet_id) || [];
            list.push(visit);
            areaByOutlet.set(visit.outlet_id, list);
        });
        const cycles = new Map();
        outletRows.forEach(outlet => { const cycle = cycleFromGaps(gapsFromDates(ordersByOutlet.get(outlet.outlet_id) || [])); if (cycle) cycles.set(outlet.outlet_id, cycle); });
        const byDistributor = new Map();
        outletRows.forEach(outlet => { const cycle = cycles.get(outlet.outlet_id); if (!cycle) return; const list = byDistributor.get(outlet.distributor_id) || []; list.push(cycle.typical); byDistributor.set(outlet.distributor_id, list); });
        const distributorTypical = new Map();
        byDistributor.forEach((values, id) => distributorTypical.set(id, median(values)));
        return outletRows.map(outlet => {
            const orderDates = [...new Set(ordersByOutlet.get(outlet.outlet_id) || [])].sort();
            const areaVisits = (areaByOutlet.get(outlet.outlet_id) || []).slice().sort((a, b) => String(a.visit_date).localeCompare(String(b.visit_date)));
            const lastArea = areaVisits.length ? areaVisits[areaVisits.length - 1] : null;
            const personCounts = new Map();
            areaVisits.forEach(visit => { const person = String(visit.created_by_email || '').toLowerCase(); if (!person) return; const current = personCounts.get(person) || { n: 0, last: '' }; current.n += 1; const date = String(visit.visit_date).slice(0, 10); if (date > current.last) current.last = date; personCounts.set(person, current); });
            let salesperson = ''; let bestN = -1; let bestLast = '';
            personCounts.forEach((value, person) => { if (value.n > bestN || (value.n === bestN && value.last > bestLast)) { salesperson = person; bestN = value.n; bestLast = value.last; } });
            const distributor = distributors.find(item => item.distributor_id === outlet.distributor_id);
            const plan = planOutlet({ today, lastOrder: orderDates[orderDates.length - 1] || '', gaps: gapsFromDates(orderDates), distributorTypical: distributorTypical.get(outlet.distributor_id) || null, areaVisitDates: areaVisits.map(visit => String(visit.visit_date).slice(0, 10)), latestAreaNote: lastArea?.notes || '' });
            const allVisits = allByOutlet.get(outlet.outlet_id) || [];
            const visitDates = [...new Set(allVisits.map(visit => String(visit.visit_date).slice(0, 10)))];
            return { ...outlet, distributor_name: distributor?.distributor_name || outlet.distributor_id, city: distributor?.city || '', visit_day: normalDay(outlet.visit_day) || 'Unassigned', salesperson, anyVisit: visitDates.length > 0, visitDates, orderDates, visitedToday: visitDates.includes(today), hasOrder: orderDates.length > 0, ...(plan || { label: '' }) };
        });
    }

    function todaysBeatMatch(row) {
        const BeatRotation = window.BeatRotation;
        if (!BeatRotation || !rotationEmail) return false;
        return BeatRotation.isOutletOnBeatToday(row, rotationEmail, new Date());
    }

    async function syncBeatRotation(options = {}) {
        const BeatRotation = window.BeatRotation;
        const label = $('beatRotationLabel');
        if (!BeatRotation || !label) return { suggestedCount: 0, summary: null };
        const selectedPeople = personPicker?.getSelected?.() || [];
        const targetEmail = selectedPeople.length === 1 ? selectedPeople[0] : currentUserEmail;
        rotationEmail = String(targetEmail || '').trim().toLowerCase();
        if (!rotationEmail) {
            label.hidden = true;
            label.textContent = '';
            return { suggestedCount: 0, summary: null };
        }
        try {
            await BeatRotation.loadRulesForEmail(db, rotationEmail);
        } catch (error) {
            console.warn('Beat rules unavailable on Beat Plan.', error);
            BeatRotation.setRules([], rotationEmail);
        }
        const todayName = BeatRotation.weekdayIST(new Date());
        const summary = BeatRotation.getBeatSummary(rotationEmail, new Date());
        const suggested = rows.length
            ? BeatRotation.filterBeatOutlets(rows, rotationEmail, new Date())
            : [];
        const who = selectedPeople.length === 1 ? rotationEmail : 'Your route';
        let text = summary?.label || '';
        if (summary?.custom) text = `${summary.label} · ${suggested.length} outlets suggested · ${who}`;
        else if (summary) text = `${summary.label} · ${who}`;
        label.hidden = !text;
        label.textContent = text;
        if (options.preselectDistributors && summary?.custom && summary.distributorIds?.length && distributorPicker && !distributorPicker.getSelected().length) {
            const allowed = new Set(distributors.map(item => String(item.distributor_id)));
            summary.distributorIds.forEach(id => {
                if (allowed.has(String(id))) distributorPicker.selected.add(String(id));
            });
            distributorPicker.render();
        }
        if (options.focusToday && summary?.custom && todayName && DAY_NAMES.includes(todayName)) {
            activeDay = todayName;
            if (!activeLabel) activeLabel = 'todaysbeat';
        }
        return { suggestedCount: suggested.length, summary };
    }

    function scoped() {
        const distributorIds = distributorPicker.getSelected();
        const people = personPicker.getSelected();
        let outletRows = rows.filter(row => (!distributorIds.length || distributorIds.includes(String(row.distributor_id))) && (!people.length || people.includes(row.salesperson)));
        let visitRows = visits.filter(visit => (!distributorIds.length || distributorIds.includes(String(visit.distributor_id))) && (!people.length || people.includes(String(visit.created_by_email || '').toLowerCase())));
        if (activeLabel === 'todaysbeat') {
            outletRows = outletRows.filter(todaysBeatMatch);
            visitRows = visitRows.filter(visit => outletRows.some(row => row.outlet_id === visit.outlet_id));
        }
        return { outletRows, visitRows };
    }
    function thisMonth(today) { const [year, month] = today.split('-').map(Number); const last = new Date(Date.UTC(year, month, 0)).getUTCDate(); const ym = today.slice(0, 7); return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` }; }
    function inSpan(dates) { return (dates || []).some(date => date >= rangeFrom && date <= rangeTo); }
    function focusMatch(row) {
        if (activeLabel === 'todaysbeat') return todaysBeatMatch(row);
        if (activeLabel === 'alloutlets') return true;
        if (activeLabel === 'visited') return inSpan(row.visitDates);
        if (activeLabel === 'nonvisited') return !inSpan(row.visitDates);
        if (activeLabel === 'ordered') return inSpan(row.orderDates);
        if (activeLabel === 'notordered') return !inSpan(row.orderDates);
        if (!activeLabel) return Boolean(row.label);
        return row.label === activeLabel;
    }

    function render() {
        const todayBeatCount = rows.filter(todaysBeatMatch).length;
        const { outletRows } = scoped();
        const planned = outletRows.filter(row => row.label);
        const applyDay = activeDay && activeLabel !== 'todaysbeat';
        const dayScoped = applyDay ? planned.filter(row => row.visit_day === activeDay) : planned;
        const shown = (applyDay ? outletRows.filter(row => row.visit_day === activeDay) : outletRows).filter(focusMatch);
        const count = label => dayScoped.filter(row => row.label === label).length;
        const parts = [['Visit now', count('Visit now'), 'red'], ['This week', count('This week'), 'orange'], ['Follow up', count('Follow up'), 'purple'], ['Protect buyer', count('Protect buyer'), 'blue'], ['Add to the beat', count('Add to the beat'), 'green']];
        const visitedOutlets = outletRows.filter(row => inSpan(row.visitDates)).length;
        const nonVisitedOutlets = outletRows.length - visitedOutlets;
        const orderedOutlets = outletRows.filter(row => inSpan(row.orderDates)).length;
        const coverage = [['Today\'s beat', todayBeatCount, 'blue', 'todaysbeat'], ['Visited', visitedOutlets, 'green', 'visited'], ['Non-visited', nonVisitedOutlets, 'red', 'nonvisited'], ['All outlets', outletRows.length, 'ink', 'alloutlets'], ['Ordered', orderedOutlets, 'blue', 'ordered']];
        $('kpiGrid').innerHTML = parts.map(([label, value, tone]) => `<button type="button" class="kpi ${tone}${activeLabel === label ? ' active' : ''}" data-label="${esc(label)}"><span>${esc(label)}</span><strong>${value.toLocaleString('en-IN')}</strong></button>`).join('') + coverage.map(([label, value, tone, key]) => `<button type="button" class="kpi ${tone}${activeLabel === key ? ' active' : ''}" data-label="${key}"><span>${esc(label)}</span><strong>${value.toLocaleString('en-IN')}</strong></button>`).join('');
        $('kpiGrid').querySelectorAll('.kpi').forEach(card => { card.onclick = () => { activeLabel = activeLabel === card.dataset.label ? '' : card.dataset.label; page = 1; render(); }; });
        const focusOptions = [['', 'All planned'], ['todaysbeat', 'Today\'s beat'], ['Visit now', 'Visit now'], ['This week', 'This week'], ['Follow up', 'Follow up'], ['Protect buyer', 'Protect buyer'], ['Add to the beat', 'Add to the beat'], ['visited', 'Visited'], ['nonvisited', 'Non-visited'], ['alloutlets', 'All outlets'], ['ordered', 'Ordered'], ['notordered', 'Not ordered']];
        $('focusChips').innerHTML = focusOptions.map(([value, label]) => `<button type="button" class="${activeLabel === value ? 'active' : ''}" data-label="${esc(value)}">${esc(label)}</button>`).join('');
        $('focusChips').querySelectorAll('button').forEach(button => { button.onclick = () => { activeLabel = button.dataset.label; page = 1; render(); }; });
        const dayOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'Flexible', 'Unassigned'];
        const present = [...new Set(planned.map(row => row.visit_day))].sort((a, b) => dayOrder.indexOf(a) - dayOrder.indexOf(b));
        const chipDays = ['All'].concat(present);
        $('dayChips').hidden = !present.length;
        $('dayChips').innerHTML = chipDays.map(day => { const count = day === 'All' ? planned.length : planned.filter(row => row.visit_day === day).length; const on = day === 'All' ? !activeDay : activeDay === day; return `<button type="button" class="${on ? 'active' : ''}" data-day="${esc(day)}">${esc(day)} ${count}</button>`; }).join('');
        $('dayChips').querySelectorAll('button').forEach(button => { button.onclick = () => { activeDay = button.dataset.day === 'All' ? '' : button.dataset.day; page = 1; render(); }; });
        $('decisions').hidden = true;
        $('decisions').innerHTML = '';
        currentShown = shown;
        const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
        if (page > pageCount) page = pageCount;
        const pageRows = shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
        const title = [activeDay, (focusOptions.find(([value]) => value === activeLabel) || ['', 'All planned'])[1]].filter(Boolean).join(' · ');
        $('beatList').innerHTML = pageRows.length ? `<section class="beat"><h2>${esc(title)}</h2><p class="beat-meta">${shown.length} outlets${shown.length > PAGE_SIZE ? ` · page ${page} of ${pageCount}` : ''}</p>${pageRows.map(stopCard).join('')}</section>` : '<section class="beat"><h2>No outlets</h2><p class="beat-meta">Nothing in this slice needs a visit.</p></section>';
        $('pager').hidden = shown.length <= PAGE_SIZE;
        $('pager').innerHTML = shown.length <= PAGE_SIZE ? '' : `<button type="button" id="pagePrev" ${page === 1 ? 'disabled' : ''}>Previous</button><span>Page ${page} of ${pageCount} · ${shown.length} outlets</span><button type="button" id="pageNext" ${page === pageCount ? 'disabled' : ''}>Next</button>`;
        $('pagePrev') && ($('pagePrev').onclick = () => { if (page > 1) { page -= 1; render(); } });
        $('pageNext') && ($('pageNext').onclick = () => { if (page < pageCount) { page += 1; render(); } });
        $('planBoard').hidden = false;
        const BeatRotation = window.BeatRotation;
        const banner = $('beatRotationLabel');
        if (BeatRotation && banner && rotationEmail) {
            const summary = BeatRotation.getBeatSummary(rotationEmail, new Date());
            const suggested = BeatRotation.filterBeatOutlets(rows, rotationEmail, new Date());
            const selectedPeople = personPicker?.getSelected?.() || [];
            const who = selectedPeople.length === 1 ? rotationEmail : 'Your route';
            if (summary?.custom) {
                banner.hidden = false;
                banner.textContent = `${summary.label} · ${suggested.length} outlets suggested · ${who}`;
            } else if (summary) {
                banner.hidden = false;
                banner.textContent = `${summary.label} · ${who}`;
            }
        }
    }

    function stopCard(row) {
        const cycle = row.typical ? `${row.estimated ? 'About ' : ''}${row.typical} days${row.low !== row.high ? ` (${row.low}–${row.high})` : ''}` : 'No cycle yet';
        const label = row.label || 'Inside cycle';
        return `<article class="stop ${label.toLowerCase().replace(/[^a-z]+/g, '-')}"><div class="stop-top"><strong>${esc(row.outlet_name || row.outlet_id)}</strong><span class="pill">${esc(label)}</span></div><p class="meta">${esc(row.distributor_name)} · ${esc(row.visit_day)} · ${esc(cycle)}${row.salesperson ? ` · ${esc(row.salesperson)}` : ''}</p><p class="reason">${esc(row.reason || (row.hasOrder ? 'Ordered inside the current cycle.' : 'No visit is due in this cycle.'))}</p>${row.insight ? `<span class="insight">${esc(row.insight)}</span>` : ''}</article>`;
    }

    async function load() {
        const state = $('planState');
        state.hidden = false;
        state.classList.remove('error');
        state.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Loading the beat plan…';
        $('planBoard').hidden = true;
        try {
            const userEmail = await email();
            if (!userEmail) throw new Error('Please sign in from the K95 home page.');
            currentUserEmail = String(userEmail).toLowerCase();
            const { data, error } = await db.from('access_manager').select('role_name,distributor_ids,tile_permissions').ilike('user_email', userEmail).maybeSingle();
            if (error || !data) throw error || new Error('Access record not found.');
            accessRole = String(data.role_name || '').toLowerCase();
            const permission = data.tile_permissions?.payment_management?.access;
            if (!permission || permission === 'none') throw new Error('You do not have access to Beat Plan.');
            let distributorQuery = db.from('distributors').select('distributor_id,distributor_name,city').eq('status', 'Active').order('distributor_name');
            const elevated = ['admin', 'nsm'].includes(accessRole);
            if (!elevated) distributorQuery = distributorQuery.in('distributor_id', data.distributor_ids || []);
            const { data: distributorRows, error: distributorError } = await distributorQuery;
            if (distributorError) throw distributorError;
            distributors = distributorRows || [];
            await syncBeatRotation({ preselectDistributors: true });
            const chosen = distributorPicker.getSelected();
            const allowed = (chosen.length ? distributors.filter(item => chosen.includes(String(item.distributor_id))) : distributors).map(item => item.distributor_id);
            if (!allowed.length) throw new Error('No distributors are assigned to your account.');
            const requestKey = allowed.map(String).sort().join('|');
            const today = dateIST(new Date());
            todayIso = today;
            const month = thisMonth(today);
            if (!rangeFrom || !rangeTo) { rangeFrom = month.from; rangeTo = month.to; }
            const historyStart = addDays(today, -180);
            const start = rangeFrom < historyStart ? rangeFrom : historyStart;
            if (requestKey === loadedFor && rows.length && start >= loadedStart) {
                await syncBeatRotation({ focusToday: window.BeatRotation?.hasRotation?.(rotationEmail) });
                state.hidden = true;
                render();
                return;
            }
            const next = addDays(today, 1);
            const startISO = new Date(`${start}T00:00:00+05:30`).toISOString();
            const nextISO = new Date(`${next}T00:00:00+05:30`).toISOString();
            const [outletRows, visitRows, orderRows] = await Promise.all([
                fetchPages(() => db.from('outlets').select('outlet_id,outlet_name,distributor_id,status,visit_day').in('distributor_id', allowed).eq('status', 'Active')),
                fetchPages(() => db.from('visits').select('id,outlet_id,distributor_id,visit_date,created_at,created_by_email,visit_type,notes').in('distributor_id', allowed).gte('visit_date', start).lt('visit_date', next)),
                fetchPages(() => db.from('orders').select('outlet_id,distributor_id,created_at,order_status').in('distributor_id', allowed).gte('created_at', startISO).lt('created_at', nextISO).in('order_status', ['Draft', 'Pending', 'Confirmed', 'Delivered']))
            ]);
            const active = outletRows.filter(outlet => String(outlet.status).toLowerCase() === 'active');
            visits = classifyVisits(visitRows.filter(visit => businessHour(visit.created_at)), new Map(active.map(outlet => [outlet.outlet_id, normalDay(outlet.visit_day)])));
            rows = scheduleClubs(buildRows(active, visitRows, orderRows, today).filter(row => String(row.status).toLowerCase() === 'active'), today);
            loadedFor = requestKey;
            loadedStart = start;
            const people = [...new Set(rows.map(row => row.salesperson).concat(visitRows.map(visit => String(visit.created_by_email || '').toLowerCase())).filter(Boolean))].sort();
            personPicker.setOptions(people.map(person => ({ value: person, label: person })));
            await syncBeatRotation({
                preselectDistributors: true,
                focusToday: window.BeatRotation?.hasRotation?.(rotationEmail || currentUserEmail)
            });
            $('planLabel').textContent = `Next visits from ${formatShort(start)} to ${formatShort(today)} · IST`;
            state.hidden = true;
            if (matchMedia('(max-width:720px)').matches) $('planFilters').classList.add('collapsed');
            render();
        } catch (err) {
            console.error(err);
            state.classList.add('error');
            state.textContent = err.message || 'Unable to load the beat plan.';
        }
    }

    async function prepare() {
        const state = $('planState');
        try {
            const userEmail = await email();
            if (!userEmail) throw new Error('Please sign in from the K95 home page.');
            currentUserEmail = String(userEmail).toLowerCase();
            const { data, error } = await db.from('access_manager').select('role_name,distributor_ids,tile_permissions').ilike('user_email', userEmail).maybeSingle();
            if (error || !data) throw error || new Error('Access record not found.');
            accessRole = String(data.role_name || '').toLowerCase();
            const permission = data.tile_permissions?.payment_management?.access;
            if (!permission || permission === 'none') throw new Error('You do not have access to Beat Plan.');
            let distributorQuery = db.from('distributors').select('distributor_id,distributor_name,city').eq('status', 'Active').order('distributor_name');
            const elevated = ['admin', 'nsm'].includes(accessRole);
            if (!elevated) distributorQuery = distributorQuery.in('distributor_id', data.distributor_ids || []);
            const { data: distributorRows, error: distributorError } = await distributorQuery;
            if (distributorError) throw distributorError;
            distributors = distributorRows || [];
            distributorPicker.setOptions(distributors.map(item => ({ value: String(item.distributor_id), label: `${item.distributor_name}${item.city ? ` · ${item.city}` : ''}` })));
            await syncBeatRotation({ preselectDistributors: true });
            state.hidden = false;
            state.classList.remove('error');
            state.innerHTML = '<i class="fas fa-sliders"></i> Choose distributors or salespeople, then press Apply.';
            const allowed = distributors.map(item => item.distributor_id);
            if (!allowed.length) return;
            try {
                const today = dateIST(new Date());
                const emailRows = await fetchPages(() => db.from('visits').select('created_by_email').in('distributor_id', allowed).gte('visit_date', addDays(today, -180)).lt('visit_date', addDays(today, 1)));
                const people = [...new Set(emailRows.map(row => String(row.created_by_email || '').toLowerCase()).filter(Boolean))].sort();
                personPicker.setOptions(people.map(person => ({ value: person, label: person })));
            } catch (emailError) {
                console.error(emailError);
            }
        } catch (err) {
            console.error(err);
            state.classList.add('error');
            state.textContent = err.message || 'Unable to open Beat Plan.';
        }
    }

    function exportSource() { return currentShown.map((row, index) => ({ 'S.No': index + 1, Outlet: row.outlet_name || row.outlet_id, Distributor: row.distributor_name, 'Visit day': row.visit_day, Status: row.label || 'Inside cycle', Salesperson: row.salesperson || '', Cycle: row.typical ? `${row.typical} days` : '', 'Plan date': row.slot || '', Reason: row.reason || '' })); }
    function exportExcel() { const data = exportSource(); if (!data.length) return alert('No outlets to export.'); const wb = XLSX.utils.book_new(), ws = XLSX.utils.json_to_sheet(data); ws['!cols'] = [8, 34, 28, 14, 16, 28, 12, 14, 60].map(wch => ({ wch })); XLSX.utils.book_append_sheet(wb, ws, 'Beat Plan'); XLSX.writeFile(wb, `Beat-Plan-${todayIso}.xlsx`); }
    function exportPdf() { const data = exportSource(); if (!data.length) return alert('No outlets to export.'); const { jsPDF } = window.jspdf, pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }), headers = Object.keys(data[0]); pdf.setFontSize(14); pdf.text('K95 Foods | Beat Plan', 10, 12); pdf.autoTable({ startY: 18, head: [headers], body: data.map(row => headers.map(key => String(row[key] ?? '').replace(/[—–]/g, '-'))), styles: { fontSize: 7, cellPadding: 1.2 }, headStyles: { fillColor: [32, 37, 42] } }); pdf.save(`Beat-Plan-${todayIso}.pdf`); }
    function exportJpg() {
        const data = exportSource();
        if (!data.length) return alert('No outlets to export.');
        const columns = [['S.No', 70], ['Outlet', 280], ['Distributor', 240], ['Visit day', 120], ['Status', 150], ['Plan date', 120], ['Reason', 520]];
        const pad = 16, headerH = 54, headH = 36, lineH = 18, scale = 2;
        const tableW = columns.reduce((sum, column) => sum + column[1], 0);
        const width = pad * 2 + tableW;
        const measure = document.createElement('canvas').getContext('2d');
        measure.font = '14px sans-serif';
        const wrap = (text, max) => { const words = String(text || '—').split(/\s+/); const lines = []; let line = ''; words.forEach(word => { const trial = line ? `${line} ${word}` : word; if (measure.measureText(trial).width > max - 16 && line) { lines.push(line); line = word; } else line = trial; }); if (line) lines.push(line); return lines.slice(0, 3); };
        const cells = data.map(row => columns.map(([key, size]) => wrap(row[key], size)));
        const heights = cells.map(row => Math.max(36, ...row.map(lines => lines.length * lineH + 14)));
        const height = headerH + headH + heights.reduce((sum, value) => sum + value, 0) + pad;
        const canvas = document.createElement('canvas');
        canvas.width = width * scale; canvas.height = height * scale;
        const ctx = canvas.getContext('2d');
        ctx.scale(scale, scale);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = '#1d1d1f'; ctx.font = 'bold 18px sans-serif'; ctx.fillText('K95 Foods | Beat Plan', pad, 28);
        ctx.font = '12px sans-serif'; ctx.fillStyle = '#6e6e73'; ctx.fillText(`${rangeFrom} to ${rangeTo} · ${data.length} outlets`, pad, 46);
        let y = headerH;
        const drawRow = (values, rowH, fill, color, weight) => { ctx.fillStyle = fill; ctx.fillRect(pad, y, tableW, rowH); ctx.strokeStyle = '#d8d8de'; ctx.strokeRect(pad, y, tableW, rowH); ctx.fillStyle = color; ctx.font = `${weight} 14px sans-serif`; let x = pad; columns.forEach((column, index) => { ctx.strokeRect(x, y, column[1], rowH); const lines = values[index]; lines.forEach((line, lineIndex) => ctx.fillText(line, x + 8, y + 18 + lineIndex * lineH)); x += column[1]; }); y += rowH; };
        drawRow(columns.map(column => [column[0]]), headH, '#20252a', '#ffffff', 'bold');
        cells.forEach((row, index) => drawRow(row, heights[index], index % 2 ? '#f4f6f8' : '#ffffff', '#1d1d1f', 'normal'));
        const link = document.createElement('a');
        link.href = canvas.toDataURL('image/jpeg', 0.92);
        link.download = `Beat-Plan-${todayIso}.jpg`;
        link.click();
    }
    function onRangeChange() { const from = $('planFrom').value; const to = $('planTo').value; if (!from || !to || from > to) return; rangeFrom = from; rangeTo = to; page = 1; if (!rows.length) return; if (from < loadedStart) load(); else render(); }
    const opening = thisMonth(dateIST(new Date()));
    rangeFrom = opening.from;
    rangeTo = opening.to;
    $('planFrom').value = opening.from;
    $('planTo').value = opening.to;
    $('planFrom').onchange = onRangeChange;
    $('planTo').onchange = onRangeChange;
    $('planFilterToggle').onclick = () => $('planFilters').classList.toggle('collapsed');
    if (matchMedia('(max-width:720px)').matches) $('planFilters').classList.add('collapsed');
    distributorPicker = new SmartMulti('planDistributors', 'distributors');
    personPicker = new SmartMulti('planPeople', 'salespeople');
    $('planApply').onclick = load;
    $('exportExcel').onclick = exportExcel;
    $('exportPdf').onclick = exportPdf;
    $('exportJpg').onclick = exportJpg;
    prepare();
}
