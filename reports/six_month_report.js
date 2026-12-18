const SUPABASE_URL = 'https://jaasosewjbrwdklscxrn.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImphYXNvc2V3amJyd2RrbHNjeHJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAxMjAxMDEsImV4cCI6MjA4NTY5NjEwMX0.OE-dD6EN5DR3fvnaAd9jW3cJ7_5sYXNkY5vOQFQ00w0';
const PERIOD_FROM = '2026-05-01';
const PERIOD_TO = '2026-10-27';
const PERIOD_NEXT = '2026-10-28';
const SLOW_BEFORE = '2026-08-29';
const MONTHS = [
    { key: '2026-05', label: 'May', start: '2026-05-01', end: '2026-05-31' },
    { key: '2026-06', label: 'Jun', start: '2026-06-01', end: '2026-06-30' },
    { key: '2026-07', label: 'Jul', start: '2026-07-01', end: '2026-07-31' },
    { key: '2026-08', label: 'Aug', start: '2026-08-01', end: '2026-08-31' },
    { key: '2026-09', label: 'Sep', start: '2026-09-01', end: '2026-09-30' },
    { key: '2026-10', label: 'Oct to 27', start: '2026-10-01', end: '2026-10-27' }
];
const GROUPS = [
    { key: 'focus', title: 'Woldko and Yogi', file: 'K95-Six-Month-Woldko-Yogi', match: blob => blob.includes('woldko') || blob.includes('yogi') },
    { key: 'bara', title: 'Bara Bazar Chennai', file: 'K95-Six-Month-Bara-Bazar-Chennai', match: blob => blob.includes('bara') && (blob.includes('chennai') || blob.includes('bazar') || blob.includes('bazaar')) },
    { key: 'other', title: 'Other distributors', file: 'K95-Six-Month-Other-Distributors', match: () => true }
];

const remember = localStorage.getItem('k95_remember_me') !== 'false';
const authStorage = {
    getItem(key) { return (remember ? localStorage : sessionStorage).getItem(key); },
    setItem(key, value) {
        (remember ? localStorage : sessionStorage).setItem(key, value);
        (remember ? sessionStorage : localStorage).removeItem(key);
    },
    removeItem(key) { localStorage.removeItem(key); sessionStorage.removeItem(key); }
};

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage },
    global: {
        fetch: async (url, options) => {
            const parsed = new URL(url);
            const auth = parsed.pathname.startsWith('/auth/v1/');
            const proxy = new URL('/sales/proxy.php', location.origin);
            proxy.searchParams.set('type', auth ? 'auth' : 'rest');
            proxy.searchParams.set('path', parsed.pathname.replace(auth ? '/auth/v1/' : '/rest/v1/', ''));
            parsed.searchParams.forEach((value, key) => proxy.searchParams.append(key, value));
            return fetch(proxy, options);
        }
    }
});

const statusNode = document.getElementById('status');
const buildButton = document.getElementById('build');

function setStatus(text, isError) {
    statusNode.textContent = text;
    statusNode.classList.toggle('error', Boolean(isError));
}

function dateIST(value) {
    if (!value) return '';
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
    const get = type => parts.find(part => part.type === type)?.value || '';
    return `${get('year')}-${get('month')}-${get('day')}`;
}

function businessHour(value) {
    if (!value) return false;
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(value));
    const hour = Number(parts.find(part => part.type === 'hour')?.value);
    const minute = Number(parts.find(part => part.type === 'minute')?.value);
    const total = hour * 60 + minute;
    return total >= 540 && total <= 1140;
}

function inr(value) {
    return `Rs ${Math.round(Number(value) || 0).toLocaleString('en-IN')}`;
}

function pct(part, whole) {
    return whole ? `${((part / whole) * 100).toFixed(1)}%` : '0.0%';
}

function csvCell(value) {
    const text = String(value ?? '');
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function fetchPages(make) {
    const rows = [];
    for (let from = 0; ; from += 1000) {
        const { data, error } = await make().range(from, from + 999);
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < 1000) break;
    }
    return rows;
}

function groupOf(distributor) {
    const blob = `${distributor.distributor_id} ${distributor.distributor_name} ${distributor.city || ''}`.toLowerCase();
    return GROUPS.find(group => group.key !== 'other' && group.match(blob))?.key || 'other';
}

function orderAmount(order) {
    return (order.order_items || []).reduce((sum, item) => sum + (Number(item.qty) || 0) * (Number(item.rate) || 0), 0);
}

function rowsFor(distributors, byDistributor) {
    return distributors.flatMap(distributor => byDistributor.get(distributor.distributor_id) || []);
}

function monthPicture(outlets, visits, orders, month, opening) {
    const inTree = outlets.filter(outlet => outlet.added && outlet.added <= month.end);
    const added = outlets.filter(outlet => outlet.added >= month.start && outlet.added <= month.end).length;
    const total = opening + added;
    const treeIds = new Set(inTree.map(outlet => outlet.outlet_id));
    const monthVisits = visits.filter(visit => visit.day >= month.start && visit.day <= month.end);
    const monthOrders = orders.filter(order => order.day >= month.start && order.day <= month.end);
    const visited = new Set(monthVisits.filter(visit => treeIds.has(visit.outlet_id)).map(visit => visit.outlet_id));
    const buyers = new Set(monthOrders.filter(order => treeIds.has(order.outlet_id)).map(order => order.outlet_id));
    return {
        label: month.label,
        opening,
        added,
        total,
        visited: visited.size,
        nonVisited: Math.max(0, total - visited.size),
        orders: monthOrders.length,
        buyers: buyers.size,
        nonBuyers: Math.max(0, total - buyers.size),
        sales: monthOrders.reduce((sum, order) => sum + order.amount, 0),
        visits: monthVisits.length,
        conversion: pct(monthOrders.length, monthVisits.length)
    };
}

function buildMonths(outlets, visits, orders) {
    let opening = outlets.filter(outlet => outlet.added && outlet.added < PERIOD_FROM).length;
    return MONTHS.map(month => {
        const picture = monthPicture(outlets, visits, orders, month, opening);
        opening = picture.total;
        return picture;
    });
}

function personName(email) {
    const text = String(email || '').toLowerCase();
    return text || 'Not recorded';
}

function summarisePeople(visits, orders) {
    const people = new Map();
    const touch = email => {
        const name = personName(email);
        if (!people.has(name)) people.set(name, { name, sales: 0, orders: 0, visits: 0, outlets: new Set(), buyers: new Set() });
        return people.get(name);
    };
    visits.forEach(visit => {
        const person = touch(visit.email);
        person.visits += 1;
        if (visit.outlet_id) person.outlets.add(visit.outlet_id);
    });
    orders.forEach(order => {
        const person = touch(order.email);
        person.orders += 1;
        person.sales += order.amount;
        if (order.outlet_id) person.buyers.add(order.outlet_id);
    });
    return [...people.values()].sort((a, b) => b.sales - a.sales || b.orders - a.orders || a.name.localeCompare(b.name));
}

function summariseProducts(orders, productNames) {
    const products = new Map();
    orders.forEach(order => {
        if (!order.outlet_id) return;
        (order.lines || []).forEach(line => {
            if (!line.product_id || !(line.qty > 0)) return;
            if (!products.has(line.product_id)) products.set(line.product_id, { id: line.product_id, name: productNames.get(line.product_id) || line.product_id, sales: 0, outlets: new Map() });
            const product = products.get(line.product_id);
            product.sales += (Number(line.qty) || 0) * (Number(line.rate) || 0);
            if (!product.outlets.has(order.outlet_id)) product.outlets.set(order.outlet_id, new Set());
            product.outlets.get(order.outlet_id).add(order.day.slice(0, 7));
        });
    });
    let pairs = 0;
    let repeated = 0;
    const list = [...products.values()].map(product => {
        let again = 0;
        product.outlets.forEach(months => {
            pairs += 1;
            if (months.size >= 2) { again += 1; repeated += 1; }
        });
        return { ...product, outlets: product.outlets.size, again, retention: pct(again, product.outlets.size) };
    }).sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
    return { list, retention: pct(repeated, pairs), pairs, repeated };
}

function outletFacts(outlets, visits, orders) {
    const visitMap = new Map();
    const orderMap = new Map();
    visits.forEach(visit => {
        if (!visit.outlet_id) return;
        if (!visitMap.has(visit.outlet_id)) visitMap.set(visit.outlet_id, []);
        visitMap.get(visit.outlet_id).push(visit);
    });
    orders.forEach(order => {
        if (!order.outlet_id) return;
        if (!orderMap.has(order.outlet_id)) orderMap.set(order.outlet_id, []);
        orderMap.get(order.outlet_id).push(order);
    });
    return outlets.map(outlet => {
        const outletVisits = visitMap.get(outlet.outlet_id) || [];
        const outletOrders = (orderMap.get(outlet.outlet_id) || []).slice().sort((a, b) => a.day.localeCompare(b.day));
        const sales = outletOrders.reduce((sum, order) => sum + order.amount, 0);
        const lastOrder = outletOrders.length ? outletOrders[outletOrders.length - 1].day : '';
        const products = new Map();
        outletOrders.forEach(order => (order.lines || []).forEach(line => {
            if (!line.product_id || !(line.qty > 0)) return;
            if (!products.has(line.product_id)) products.set(line.product_id, new Set());
            products.get(line.product_id).add(order.day.slice(0, 7));
        }));
        const repeated = [...products.values()].filter(months => months.size >= 2).length;
        const dead = outletOrders.length === 0;
        const slow = !dead && (outletOrders.length === 1 || (lastOrder && lastOrder < SLOW_BEFORE));
        const counts = new Map();
        [...outletOrders.map(order => order.email), ...outletVisits.map(visit => visit.email)].filter(Boolean).forEach(email => {
            const name = personName(email);
            counts.set(name, (counts.get(name) || 0) + 1);
        });
        const salesperson = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || '';
        return {
            ...outlet,
            sales,
            orders: outletOrders.length,
            visits: outletVisits.length,
            visitMonths: new Set(outletVisits.map(visit => visit.day.slice(0, 7))).size,
            orderMonths: new Set(outletOrders.map(order => order.day.slice(0, 7))).size,
            lastOrder,
            buyer: outletOrders.length > 0,
            dead,
            slow,
            products: products.size,
            repeated,
            salesperson
        };
    });
}

function prepareRecords(rawOutlets, rawVisits, rawOrders) {
    const outlets = rawOutlets.filter(outlet => String(outlet.status || '').toLowerCase() === 'active').map(outlet => ({
        ...outlet,
        added: dateIST(outlet.created_at) || '0000-01-01'
    })).filter(outlet => outlet.added <= PERIOD_TO);
    const visits = rawVisits.filter(visit => businessHour(visit.created_at)).map(visit => ({
        outlet_id: visit.outlet_id,
        distributor_id: visit.distributor_id,
        day: String(visit.visit_date || '').slice(0, 10),
        email: visit.created_by_email
    })).filter(visit => visit.day >= PERIOD_FROM && visit.day <= PERIOD_TO);
    const orders = rawOrders.map(order => ({
        outlet_id: order.outlet_id,
        distributor_id: order.distributor_id,
        day: dateIST(order.created_at),
        email: order.created_by_email,
        amount: orderAmount(order),
        lines: order.order_items || []
    })).filter(order => order.day >= PERIOD_FROM && order.day <= PERIOD_TO);
    return { outlets, visits, orders };
}

function indexByDistributor(rows) {
    const map = new Map();
    rows.forEach(row => {
        if (!map.has(row.distributor_id)) map.set(row.distributor_id, []);
        map.get(row.distributor_id).push(row);
    });
    return map;
}

function drawHeader(pdf, title, subtitle) {
    pdf.setFillColor(30, 60, 114);
    pdf.rect(0, 0, 297, 24, 'F');
    pdf.setTextColor(255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(16);
    pdf.text(title, 10, 11);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.text(subtitle, 10, 18);
}

function drawCards(pdf, cards, top) {
    const columns = 6;
    const gap = 3;
    const left = 8;
    const width = (297 - 16 - gap * (columns - 1)) / columns;
    const height = 18;
    cards.forEach((card, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        const x = left + column * (width + gap);
        const y = top + row * (height + gap);
        pdf.setFillColor(card.color[0], card.color[1], card.color[2]);
        pdf.rect(x, y, width, height, 'F');
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7);
        pdf.setTextColor(70, 84, 100);
        pdf.text(card.label, x + 2, y + 6);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(22, 32, 46);
        pdf.text(String(card.value), x + 2, y + 13);
    });
    return top + Math.ceil(cards.length / columns) * (height + gap) + 4;
}

function table(pdf, title, head, body, startY) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(22, 32, 46);
    pdf.text(title, 8, startY);
    pdf.autoTable({
        startY: startY + 6,
        margin: { left: 8, right: 8, top: 28, bottom: 16 },
        head: [head],
        body: body.length ? body : [head.map(() => '—')],
        styles: { fontSize: 8, cellPadding: 1.4, textColor: [22, 32, 46] },
        headStyles: { fillColor: [30, 60, 114], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [244, 247, 252] },
        didDrawPage: () => drawHeader(pdf, pdf.__title, pdf.__subtitle)
    });
    return pdf.lastAutoTable.finalY + 8;
}

function productMonthRows(orders, productNames) {
    const products = new Map();
    orders.forEach(order => {
        const index = MONTHS.findIndex(month => order.day >= month.start && order.day <= month.end);
        if (index < 0) return;
        (order.lines || []).forEach(line => {
            const qty = Number(line.qty) || 0;
            if (!line.product_id || qty <= 0) return;
            if (!products.has(line.product_id)) products.set(line.product_id, { name: productNames.get(line.product_id) || line.product_id, sales: [0, 0, 0, 0, 0, 0] });
            products.get(line.product_id).sales[index] += qty * (Number(line.rate) || 0);
        });
    });
    return [...products.values()].filter(product => product.sales.some(amount => amount > 0)).sort((a, b) => {
        const total = sales => sales.reduce((sum, amount) => sum + amount, 0);
        return total(b.sales) - total(a.sales) || a.name.localeCompare(b.name);
    });
}

function salesMonthRow(label, sales) {
    return [
        label,
        monthSalesCell(sales[0]),
        monthSalesCell(sales[1], sales[0]),
        monthSalesCell(sales[2], sales[1]),
        monthSalesCell(sales[3], sales[2]),
        monthSalesCell(sales[4], sales[3]),
        monthSalesCell(sales[5], sales[4]),
        growthRate(sales[5], sales[0])
    ];
}

function paintGrowth(data) {
    const text = String(data.cell.raw || '');
    if (data.section === 'body' && text.includes('\n+')) data.cell.styles.textColor = [21, 128, 61];
    if (data.section === 'body' && text.includes('\n-')) data.cell.styles.textColor = [185, 28, 28];
}

const SALES_HEAD = ['Name', 'May', 'June', 'July', 'August', 'September', 'October to 27', 'May to Oct'];

function buildPdf(group, distributors, months, people, cities, products, dead, slow, productNames) {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const names = distributors.map(distributor => distributor.distributor_name).join(', ') || 'None on this login';
    pdf.__title = `K95 Foods  |  ${group.title}`;
    pdf.__subtitle = `1 May 2026 to 27 Oct 2026  ·  28 Oct excluded  ·  ${names}`;
    drawHeader(pdf, pdf.__title, pdf.__subtitle);
    const last = months[months.length - 1] || { total: 0, sales: 0, orders: 0, visited: 0, nonVisited: 0, buyers: 0, nonBuyers: 0, conversion: '0.0%' };
    const sales = months.reduce((sum, month) => sum + month.sales, 0);
    const orders = months.reduce((sum, month) => sum + month.orders, 0);
    const visitCount = months.reduce((sum, month) => sum + month.visits, 0);
    const added = months.reduce((sum, month) => sum + month.added, 0);
    const y = drawCards(pdf, [
        { label: 'Sales', value: inr(sales), color: [232, 245, 233] },
        { label: 'Orders', value: orders.toLocaleString('en-IN'), color: [227, 242, 253] },
        { label: 'Outlets on 27 Oct', value: last.total.toLocaleString('en-IN'), color: [237, 231, 246] },
        { label: 'New outlets', value: added.toLocaleString('en-IN'), color: [255, 243, 224] },
        { label: 'Visited in October', value: last.visited.toLocaleString('en-IN'), color: [232, 245, 233] },
        { label: 'Not visited in October', value: last.nonVisited.toLocaleString('en-IN'), color: [255, 235, 238] },
        { label: 'Buyers in October', value: last.buyers.toLocaleString('en-IN'), color: [227, 242, 253] },
        { label: 'Non-buyers in October', value: last.nonBuyers.toLocaleString('en-IN'), color: [255, 243, 224] },
        { label: 'Conversion', value: pct(orders, visitCount), color: [232, 245, 233] },
        { label: 'Dead outlets', value: dead.toLocaleString('en-IN'), color: [255, 235, 238] },
        { label: 'Slow outlets', value: slow.toLocaleString('en-IN'), color: [255, 243, 224] },
        { label: 'Product retention', value: products.retention, color: [237, 231, 246] }
    ], 30);
    let cursor = table(pdf, 'Month by month', ['Month', 'Already there', 'New', 'Total', 'Visited', 'Not visited', 'Orders', 'Buyers', 'Non-buyers', 'Sales', 'Conversion'], months.map(month => [
        month.label, month.opening, month.added, month.total, month.visited, month.nonVisited, month.orders, month.buyers, month.nonBuyers, inr(month.sales), month.conversion
    ]), y);
    if (cursor > 150) { pdf.addPage(); drawHeader(pdf, pdf.__title, pdf.__subtitle); cursor = 32; }
    cursor = table(pdf, 'Distributors', ['Distributor', 'City', 'Already in May', 'New', 'Total on 27 Oct', 'Sales', 'Orders', 'Visited outlets', 'Buyers'], distributors.map(distributor => {
        const picture = distributor.months;
        const end = picture[picture.length - 1];
        return [distributor.distributor_name, distributor.city || '—', picture[0]?.opening || 0, picture.reduce((sum, month) => sum + month.added, 0), end?.total || 0, inr(picture.reduce((sum, month) => sum + month.sales, 0)), picture.reduce((sum, month) => sum + month.orders, 0), distributor.visited, distributor.buyers];
    }), cursor);
    if (cursor > 150) { pdf.addPage(); drawHeader(pdf, pdf.__title, pdf.__subtitle); cursor = 32; }
    cursor = table(pdf, 'Salespeople', ['Person', 'Sales', 'Orders', 'Visits', 'Outlets visited', 'Buyers', 'Conversion'], people.slice(0, 12).map(person => [
        person.name, inr(person.sales), person.orders, person.visits, person.outlets.size, person.buyers.size, pct(person.orders, person.visits)
    ]), cursor);
    if (cursor > 160) { pdf.addPage(); drawHeader(pdf, pdf.__title, pdf.__subtitle); cursor = 32; }
    cursor = table(pdf, 'Areas', ['City', 'Distributors', 'Sales', 'Orders', 'Outlets on 27 Oct', 'New outlets'], cities.map(city => [
        city.city, city.distributors, inr(city.sales), city.orders, city.total, city.added
    ]), cursor);
    if (cursor > 150) { pdf.addPage(); drawHeader(pdf, pdf.__title, pdf.__subtitle); cursor = 32; }
    table(pdf, 'Products bought again', ['Product', 'Sales', 'Outlets', 'Bought again', 'Retention'], products.list.slice(0, 10).map(product => [
        product.name, inr(product.sales), product.outlets, product.again, product.retention
    ]), cursor);
    const ranked = distributors.slice().sort((a, b) => {
        const total = list => list.reduce((sum, month) => sum + month.sales, 0);
        return total(b.months) - total(a.months) || a.distributor_name.localeCompare(b.distributor_name);
    });
    const salesBody = ranked.map(distributor => salesMonthRow(distributor.distributor_name, distributor.months.map(month => month.sales)));
    if (ranked.length > 1) {
        const totals = [0, 0, 0, 0, 0, 0];
        ranked.forEach(distributor => distributor.months.forEach((month, index) => { totals[index] += month.sales; }));
        salesBody.push(salesMonthRow('Total', totals));
    }
    pdf.addPage();
    drawHeader(pdf, pdf.__title, pdf.__subtitle);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(22, 32, 46);
    pdf.text('Distributor sales by month', 8, 30);
    pdf.autoTable({
        startY: 34,
        margin: { left: 8, right: 8, top: 28, bottom: 16 },
        head: [SALES_HEAD],
        body: salesBody.length ? salesBody : [SALES_HEAD.map(() => '—')],
        styles: { fontSize: 8, cellPadding: 1.5, textColor: [22, 32, 46], valign: 'middle' },
        headStyles: { fillColor: [30, 60, 114], textColor: 255, fontStyle: 'bold' },
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 46 } },
        didParseCell: data => {
            paintGrowth(data);
            if (data.section === 'body' && data.row.index === salesBody.length - 1 && ranked.length > 1) data.cell.styles.fontStyle = 'bold';
        },
        didDrawPage: () => drawHeader(pdf, pdf.__title, pdf.__subtitle)
    });
    ranked.forEach(distributor => {
        pdf.addPage();
        drawHeader(pdf, pdf.__title, pdf.__subtitle);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(22, 32, 46);
        pdf.text(`Products · ${distributor.distributor_name}`, 8, 30);
        const rows = productMonthRows(distributor.orders || [], productNames);
        const body = rows.map(product => salesMonthRow(product.name, product.sales));
        pdf.autoTable({
            startY: 34,
            margin: { left: 8, right: 8, top: 28, bottom: 16 },
            head: [SALES_HEAD],
            body: body.length ? body : [['No product sales', '—', '—', '—', '—', '—', '—', '—']],
            styles: { fontSize: 7.5, cellPadding: 1.4, textColor: [22, 32, 46], valign: 'middle' },
            headStyles: { fillColor: [30, 60, 114], textColor: 255, fontStyle: 'bold' },
            columnStyles: { 0: { cellWidth: 52 } },
            didParseCell: paintGrowth,
            didDrawPage: () => drawHeader(pdf, pdf.__title, pdf.__subtitle)
        });
    });
    pdf.addPage();
    drawHeader(pdf, pdf.__title, pdf.__subtitle);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(22, 32, 46);
    pdf.text('Outlets, buyers and non-buyers by month', 8, 30);
    pdf.autoTable({
        startY: 34,
        margin: { left: 8, right: 8, top: 28, bottom: 16 },
        head: [['Distributor', 'May', 'June', 'July', 'August', 'September', 'October to 27']],
        body: ranked.length ? ranked.map(distributor => [distributor.distributor_name, ...distributor.months.map(month => `Outlets ${month.total}\nBuyers ${month.buyers}\nNon-buyers ${month.nonBuyers}`)]) : [['—', '—', '—', '—', '—', '—', '—']],
        styles: { fontSize: 8, cellPadding: 1.6, textColor: [22, 32, 46], valign: 'middle' },
        headStyles: { fillColor: [30, 60, 114], textColor: 255, fontStyle: 'bold' },
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 46 } },
        didDrawPage: () => drawHeader(pdf, pdf.__title, pdf.__subtitle)
    });
    const pages = pdf.internal.getNumberOfPages();
    for (let page = 1; page <= pages; page += 1) {
        pdf.setPage(page);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7);
        pdf.setTextColor(90, 104, 120);
        pdf.text('Growth under a month is versus the previous month. May to Oct is October versus May. Outlets are active outlets at the month end. Buyers ordered that month. Non-buyers did not. New means the previous month was zero.', 8, 202, { maxWidth: 280 });
    }
    return pdf;
}

function buildCsv(facts) {
    const header = ['Distributor', 'City', 'Outlet', 'Outlet ID', 'Type', 'Visit day', 'Added on', 'Added month', 'Sales', 'Orders', 'Visits', 'Months visited', 'Months ordered', 'Last order', 'Buyer', 'Dead', 'Slow', 'Salesperson', 'Products bought', 'Products bought again'];
    const lines = facts.slice().sort((a, b) => String(a.distributor_name).localeCompare(String(b.distributor_name)) || String(a.outlet_name).localeCompare(String(b.outlet_name))).map(outlet => [
        outlet.distributor_name,
        outlet.city || '',
        outlet.outlet_name || outlet.outlet_id,
        outlet.outlet_id,
        outlet.outlet_type || '',
        outlet.visit_day || '',
        outlet.added === '0000-01-01' ? '' : outlet.added,
        outlet.added >= PERIOD_FROM ? outlet.added.slice(0, 7) : '',
        (outlet.sales || 0).toFixed(2),
        outlet.orders,
        outlet.visits,
        outlet.visitMonths,
        outlet.orderMonths,
        outlet.lastOrder,
        outlet.buyer ? 'Buyer' : 'Non-buyer',
        outlet.dead ? 'Yes' : 'No',
        outlet.slow ? 'Yes' : 'No',
        outlet.salesperson,
        outlet.products,
        outlet.repeated
    ].map(csvCell).join(','));
    return `\uFEFF${header.join(',')}\n${lines.join('\n')}\n`;
}

function download(name, blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function growthRate(current, previous) {
    if (!previous && !current) return '—';
    if (!previous) return 'New';
    const rate = ((current - previous) / previous) * 100;
    return `${rate > 0 ? '+' : ''}${rate.toFixed(1)}%`;
}

function monthSalesCell(amount, previous) {
    if (previous === undefined) return inr(amount);
    return `${inr(amount)}\n${growthRate(amount, previous)}`;
}

function cityRows(distributors) {
    const cities = new Map();
    distributors.forEach(distributor => {
        const city = distributor.city || 'Unspecified';
        if (!cities.has(city)) cities.set(city, { city, distributors: 0, sales: 0, orders: 0, total: 0, added: 0 });
        const row = cities.get(city);
        const months = distributor.months;
        row.distributors += 1;
        row.sales += months.reduce((sum, month) => sum + month.sales, 0);
        row.orders += months.reduce((sum, month) => sum + month.orders, 0);
        row.total += months[months.length - 1]?.total || 0;
        row.added += months.reduce((sum, month) => sum + month.added, 0);
    });
    return [...cities.values()].sort((a, b) => b.sales - a.sales || a.city.localeCompare(b.city));
}

async function createReports() {
    buildButton.disabled = true;
    try {
        setStatus('Checking your sign-in…');
        const { data: sessionData, error: sessionError } = await db.auth.getSession();
        if (sessionError) throw sessionError;
        const email = sessionData?.session?.user?.email;
        if (!email) throw new Error('Sign in on the K95 home page, then open this page again.');
        const { data: access, error: accessError } = await db.from('access_manager').select('role_name,distributor_ids').ilike('user_email', email).maybeSingle();
        if (accessError) throw accessError;
        if (!access) throw new Error('This sign-in has no access record.');
        let distributorQuery = db.from('distributors').select('distributor_id,distributor_name,city,status').eq('status', 'Active').order('distributor_name');
        const elevated = ['admin', 'nsm'].includes(String(access.role_name || '').toLowerCase());
        if (!elevated) distributorQuery = distributorQuery.in('distributor_id', access.distributor_ids || []);
        const { data: distributors, error: distributorError } = await distributorQuery;
        if (distributorError) throw distributorError;
        const allowed = distributors || [];
        if (!allowed.length) throw new Error('No distributors are assigned to this sign-in.');
        const ids = allowed.map(distributor => distributor.distributor_id);
        const startISO = new Date(`${PERIOD_FROM}T00:00:00+05:30`).toISOString();
        const endISO = new Date(`${PERIOD_NEXT}T00:00:00+05:30`).toISOString();
        setStatus('Reading outlets, visits, and orders…');
        const [outletRows, visitRows, orderRows, productRows] = await Promise.all([
            fetchPages(() => db.from('outlets').select('outlet_id,outlet_name,distributor_id,status,created_at,visit_day,outlet_type').in('distributor_id', ids)),
            fetchPages(() => db.from('visits').select('id,outlet_id,distributor_id,visit_date,created_at,created_by_email').in('distributor_id', ids).gte('visit_date', PERIOD_FROM).lt('visit_date', PERIOD_NEXT)),
            fetchPages(() => db.from('orders').select('id,outlet_id,distributor_id,created_at,order_status,created_by_email,order_items(product_id,qty,rate)').in('distributor_id', ids).gte('created_at', startISO).lt('created_at', endISO).in('order_status', ['Draft', 'Pending', 'Confirmed', 'Delivered'])),
            fetchPages(() => db.from('products').select('product_id,product_name'))
        ]);
        const prepared = prepareRecords(outletRows, visitRows, orderRows);
        const outletsByDistributor = indexByDistributor(prepared.outlets);
        const visitsByDistributor = indexByDistributor(prepared.visits);
        const ordersByDistributor = indexByDistributor(prepared.orders);
        const names = new Map((productRows || []).map(product => [product.product_id, product.product_name]));
        const named = allowed.map(distributor => ({
            ...distributor,
            distributor_name: String(distributor.distributor_name || '').replace(/\s+/g, ' ').trim(),
            city: String(distributor.city || '').replace(/\s+/g, ' ').trim(),
            group: groupOf(distributor)
        }));
        for (const group of GROUPS) {
            setStatus(`Building ${group.title}…`);
            const groupDistributors = named.filter(distributor => distributor.group === group.key).map(distributor => {
                const outlets = outletsByDistributor.get(distributor.distributor_id) || [];
                const visits = visitsByDistributor.get(distributor.distributor_id) || [];
                const orders = ordersByDistributor.get(distributor.distributor_id) || [];
                const months = buildMonths(outlets, visits, orders);
                const treeIds = new Set(outlets.map(outlet => outlet.outlet_id));
                return {
                    ...distributor,
                    months,
                    orders,
                    visited: new Set(visits.filter(visit => treeIds.has(visit.outlet_id)).map(visit => visit.outlet_id)).size,
                    buyers: new Set(orders.filter(order => treeIds.has(order.outlet_id)).map(order => order.outlet_id)).size
                };
            });
            const outlets = rowsFor(groupDistributors, outletsByDistributor);
            const visits = rowsFor(groupDistributors, visitsByDistributor);
            const orders = rowsFor(groupDistributors, ordersByDistributor);
            const facts = outletFacts(outlets.map(outlet => {
                const distributor = groupDistributors.find(item => item.distributor_id === outlet.distributor_id);
                return { ...outlet, distributor_name: distributor?.distributor_name || outlet.distributor_id, city: distributor?.city || '' };
            }), visits, orders);
            const months = buildMonths(outlets, visits, orders);
            const products = summariseProducts(orders, names);
            const pdf = buildPdf(group, groupDistributors, months, summarisePeople(visits, orders), cityRows(groupDistributors), products, facts.filter(outlet => outlet.dead).length, facts.filter(outlet => outlet.slow).length, names);
            download(`${group.file}.pdf`, pdf.output('blob'));
            await new Promise(resolve => setTimeout(resolve, 500));
            download(`${group.file}-Outlets.csv`, new Blob([buildCsv(facts)], { type: 'text/csv;charset=utf-8' }));
            await new Promise(resolve => setTimeout(resolve, 500));
        }
        setStatus('Three PDFs and three outlet CSVs should be in your downloads. Each PDF has that group’s monthly sales, products, and outlets, buyers and non-buyers. Woldko and Yogi are together. If a browser blocked one, press the button again.');
    } catch (error) {
        console.error(error);
        setStatus(error.message || 'The report could not be built.', true);
    } finally {
        buildButton.disabled = false;
    }
}

buildButton.onclick = createReports;
db.auth.getSession().then(({ data }) => {
    if (data?.session?.user?.email) setStatus(`Signed in as ${data.session.user.email}. Press the button to download the reports.`);
});
