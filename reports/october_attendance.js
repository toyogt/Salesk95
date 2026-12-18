'use strict';

const SUPABASE_URL = 'https://jaasosewjbrwdklscxrn.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImphYXNvc2V3amJyd2RrbHNjeHJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAxMjAxMDEsImV4cCI6MjA4NTY5NjEwMX0.OE-dD6EN5DR3fvnaAd9jW3cJ7_5sYXNkY5vOQFQ00w0';
const LATE_MINUTES = 10 * 60 + 30;
const EARLY_OUT_MINUTES = 17 * 60 + 30;
const monthInput = document.getElementById('month');

function monthBounds(value) {
    const text = String(value || '2026-11');
    const [year, month] = text.split('-').map(Number);
    const start = `${text}-01`;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const end = `${text}-${String(lastDay).padStart(2, '0')}`;
    const next = month === 12
        ? `${year + 1}-01-01`
        : `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const label = new Date(`${start}T12:00:00+05:30`).toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Kolkata'
    });
    return { start, end, next, label, file: `K95-Attendance-${label.replace(/\s+/g, '-')}.xlsx` };
}

function syncMonthCopy() {
    const { label } = monthBounds(monthInput?.value || '2026-11');
    document.title = `K95 Foods - ${label} attendance`;
    const heading = document.querySelector('h1');
    if (heading) heading.textContent = `${label} attendance`;
    if (buildButton) buildButton.textContent = `Download ${label.split(' ')[0]} Excel`;
}

function selectedMonth() {
    return monthBounds(monthInput?.value || '2026-11');
}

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

async function optionalPages(make) {
    try {
        return await fetchPages(make);
    } catch (error) {
        console.warn(error);
        return [];
    }
}

function istParts(value) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        weekday: 'long'
    }).formatToParts(date);
    const get = type => parts.find(part => part.type === type)?.value || '';
    const hour = Number(get('hour'));
    const minute = Number(get('minute'));
    return {
        date: `${get('year')}-${get('month')}-${get('day')}`,
        displayTime: new Intl.DateTimeFormat('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        }).format(date),
        weekday: get('weekday'),
        minutes: hour * 60 + minute,
        iso: date.toISOString()
    };
}

function datesInMonth(start, end) {
    const rows = [];
    for (let cursor = new Date(`${start}T00:00:00Z`); cursor <= new Date(`${end}T00:00:00Z`); cursor.setUTCDate(cursor.getUTCDate() + 1)) {
        const date = cursor.toISOString().slice(0, 10);
        const weekday = new Date(`${date}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'Asia/Kolkata' });
        rows.push({ date, weekday, sunday: weekday === 'Sunday' });
    }
    return rows;
}

function displayName(email, names) {
    return names[email] || String(email || '').split('@')[0] || email;
}

function outletLabel(visit, outlets) {
    if (visit.outlet_id && outlets[visit.outlet_id]) return outlets[visit.outlet_id];
    return visit.new_outlet_name || visit.outlet_id || 'New outlet';
}

function hoursBetween(first, last) {
    if (!first || !last) return '';
    const ms = new Date(last.iso) - new Date(first.iso);
    if (ms < 0) return '';
    return Math.round((ms / 3600000) * 100) / 100;
}

function decideStatus(day, visitDay, attendance, holiday) {
    if (holiday) {
        if (visitDay) return { status: 'present', source: 'Outlet visits on holiday' };
        return { status: 'holiday', source: `Holiday: ${holiday}` };
    }
    if (attendance?.status === 'leave') {
        if (visitDay) return { status: 'present', source: 'Leave marked, but outlet visits found' };
        return { status: 'leave', source: attendance.leave_reason || 'Leave record' };
    }
    if (attendance?.status === 'half_day') return { status: 'half_day', source: attendance.leave_reason || 'Half day record' };
    if (attendance?.status === 'off' || day.sunday) {
        if (visitDay) return { status: 'present', source: 'Sunday / off, but outlet visits found' };
        return { status: 'off', source: day.sunday ? 'Sunday' : 'Weekly off' };
    }
    if (visitDay) return { status: 'present', source: 'First and last outlet visit' };
    if (attendance?.status === 'absent') return { status: 'absent', source: 'Marked absent' };
    return { status: 'absent', source: 'No outlet check-in' };
}

function shortStatus(status) {
    return ({ present: 'P', absent: 'A', off: 'O', leave: 'L', holiday: 'H', half_day: 'HD' }[status] || status);
}

function sheetFromRows(rows, widths) {
    const sheet = XLSX.utils.json_to_sheet(rows);
    if (widths) sheet['!cols'] = widths.map(wch => ({ wch }));
    return sheet;
}

function buildWorkbook(fieldEmails, names, roles, cities, days, dayRows, month) {
    const wb = XLSX.utils.book_new();
    const daySheetRows = dayRows.map(row => ({
        Employee: row.name,
        Email: row.email,
        Role: row.role,
        Date: row.date,
        Day: row.weekday,
        Status: row.status.replace('_', ' '),
        'Check-in Time': row.checkInTime,
        'First Check-in Outlet': row.checkInOutlet,
        'Check-in Distributor': row.checkInDistributor,
        'Check-out Time': row.checkOutTime,
        'Last Check-in Outlet': row.checkOutOutlet,
        'Check-out Distributor': row.checkOutDistributor,
        Hours: row.hours,
        'Outlets Visited': row.visits || '',
        'Late Check-in': row.late,
        'Early Check-out': row.early,
        'Same Outlet': row.sameOutlet,
        Basis: row.source
    }));
    XLSX.utils.book_append_sheet(wb, sheetFromRows(daySheetRows, [22, 32, 12, 12, 12, 12, 14, 32, 24, 14, 32, 24, 10, 14, 14, 14, 12, 36]), 'Day-wise Attendance');

    const summaries = fieldEmails.map(email => {
        const rows = dayRows.filter(row => row.email === email);
        const present = rows.filter(row => row.status === 'present');
        const hours = present.map(row => row.hours).filter(value => value !== '').map(Number);
        return {
            Employee: displayName(email, names),
            Email: email,
            Role: roles[email] || '',
            City: cities[email] || '',
            Present: present.length,
            'Half Day': rows.filter(row => row.status === 'half_day').length,
            Leave: rows.filter(row => row.status === 'leave').length,
            Absent: rows.filter(row => row.status === 'absent').length,
            Off: rows.filter(row => row.status === 'off').length,
            Holiday: rows.filter(row => row.status === 'holiday').length,
            'Outlet Visits': present.reduce((sum, row) => sum + Number(row.visits || 0), 0),
            'Total Hours': Math.round(hours.reduce((sum, value) => sum + Number(value || 0), 0) * 100) / 100,
            'Avg Hours / Present Day': hours.length ? Math.round((hours.reduce((sum, value) => sum + Number(value || 0), 0) / hours.length) * 100) / 100 : 0,
            'Late Days': present.filter(row => row.late === 'Yes').length,
            'Early Checkout Days': present.filter(row => row.early === 'Yes').length
        };
    });
    XLSX.utils.book_append_sheet(wb, sheetFromRows(summaries, [22, 32, 12, 16, 10, 10, 10, 10, 8, 10, 14, 12, 22, 12, 20]), 'Monthly Summary');

    const calendar = fieldEmails.map(email => {
        const rows = dayRows.filter(row => row.email === email);
        const byDate = Object.fromEntries(rows.map(row => [row.date, row]));
        const record = { Employee: displayName(email, names) };
        days.forEach(day => {
            record[`${Number(day.date.slice(8))} ${day.weekday.slice(0, 3)}`] = shortStatus(byDate[day.date]?.status);
        });
        record.P = rows.filter(row => row.status === 'present').length;
        record.A = rows.filter(row => row.status === 'absent').length;
        record.L = rows.filter(row => row.status === 'leave').length;
        record.O = rows.filter(row => row.status === 'off').length;
        return record;
    });
    XLSX.utils.book_append_sheet(wb, sheetFromRows(calendar, [22, ...days.map(() => 5), 6, 6, 6, 6]), 'Calendar');

    const notes = [
        [`K95 Foods — employee attendance for ${month.label}`],
        [''],
        ['Attendance for each employee-day is taken from outlet visits, not from the selfie attendance button.'],
        ['Check-in = first outlet visit of that calendar day (India time), by visit created time.'],
        ['Check-out = last outlet visit of that same day. If only one outlet was visited, check-in and check-out are the same stop.'],
        ['Hours = time from first outlet to last outlet. A single-stop day therefore shows 0 hours.'],
        ['Present = at least one outlet visit that day.'],
        ['Sunday with no visit = Off. A Sunday with visits is counted Present.'],
        ['Company holiday with no visit = Holiday. A holiday with visits is counted Present.'],
        ['Leave is used only when an attendance leave record exists and there is no outlet visit.'],
        ['Late check-in = first outlet after 10:30 AM IST. Early check-out = last outlet before 5:30 PM IST.'],
        [`Admin users are included only if they logged an outlet visit in ${month.label}.`],
        ['Every other user in Access Manager is listed for the full month, including absent days.']
    ];
    const noteSheet = XLSX.utils.aoa_to_sheet(notes);
    noteSheet['!cols'] = [{ wch: 110 }];
    XLSX.utils.book_append_sheet(wb, noteSheet, 'How this was counted');
    return wb;
}

async function createReport() {
    buildButton.disabled = true;
    try {
        const month = selectedMonth();
        setStatus(`Checking your sign-in…`);
        const { data: sessionData, error: sessionError } = await db.auth.getSession();
        if (sessionError) throw sessionError;
        const email = sessionData?.session?.user?.email;
        if (!email) throw new Error('Sign in on the K95 home page, then open this page again.');

        const { data: access, error: accessError } = await db.from('access_manager').select('role_name').ilike('user_email', email).maybeSingle();
        if (accessError) throw accessError;
        if (!access) throw new Error('This sign-in has no access record.');
        const elevated = ['admin', 'nsm'].includes(String(access.role_name || '').toLowerCase());
        const createdFrom = new Date(`${month.start}T00:00:00+05:30`).toISOString();
        const createdTo = new Date(`${month.next}T00:00:00+05:30`).toISOString();
        const visitSelect = 'id,distributor_id,outlet_id,visit_date,created_at,created_by_email,new_outlet_name';

        setStatus('Reading employees, outlet visits, and leave records…');
        const [users, visitsByDate, visitsByCreated, outlets, distributors, attendance, holidays] = await Promise.all([
            fetchPages(() => {
                let query = db.from('access_manager').select('user_email,full_name,role_name,city').order('full_name');
                if (!elevated) query = query.ilike('user_email', email);
                return query;
            }),
            fetchPages(() => {
                let query = db.from('visits').select(visitSelect).gte('visit_date', month.start).lte('visit_date', month.end);
                if (!elevated) query = query.ilike('created_by_email', email);
                return query;
            }),
            fetchPages(() => {
                let query = db.from('visits').select(visitSelect).gte('created_at', createdFrom).lt('created_at', createdTo);
                if (!elevated) query = query.ilike('created_by_email', email);
                return query;
            }),
            fetchPages(() => db.from('outlets').select('outlet_id,outlet_name,distributor_id')),
            fetchPages(() => db.from('distributors').select('distributor_id,distributor_name,city')),
            optionalPages(() => {
                let query = db.from('attendance_records').select('user_email,attendance_date,status,leave_reason,comments').gte('attendance_date', month.start).lte('attendance_date', month.end).eq('is_draft', false);
                if (!elevated) query = query.ilike('user_email', email);
                return query;
            }),
            optionalPages(() => db.from('holidays').select('holiday_date,holiday_name').gte('holiday_date', month.start).lte('holiday_date', month.end))
        ]);

        const visitMap = new Map();
        [...visitsByDate, ...visitsByCreated].forEach(visit => {
            if (visit?.id != null) visitMap.set(visit.id, visit);
        });
        const outletNames = Object.fromEntries(outlets.map(row => [row.outlet_id, row.outlet_name]));
        const distributorNames = Object.fromEntries(distributors.map(row => [row.distributor_id, row.distributor_name || row.distributor_id]));
        const holidayMap = Object.fromEntries((holidays || []).map(row => [String(row.holiday_date).slice(0, 10), row.holiday_name]));

        const names = {};
        const roles = {};
        const cities = {};
        users.forEach(user => {
            const userEmail = String(user.user_email || '').trim().toLowerCase();
            if (!userEmail || userEmail === 'unknown') return;
            names[userEmail] = String(user.full_name || '').trim() || userEmail.split('@')[0];
            roles[userEmail] = String(user.role_name || '').trim() || 'user';
            cities[userEmail] = user.city || '';
        });

        const visitsByUserDay = new Map();
        [...visitMap.values()].forEach(visit => {
            const userEmail = String(visit.created_by_email || '').trim().toLowerCase();
            if (!userEmail) return;
            const created = istParts(visit.created_at) || istParts(`${String(visit.visit_date).slice(0, 10)}T12:00:00+05:30`);
            if (!created || created.date < month.start || created.date > month.end) return;
            const key = `${userEmail}|${created.date}`;
            if (!visitsByUserDay.has(key)) visitsByUserDay.set(key, []);
            visitsByUserDay.get(key).push({
                ...visit,
                ist: created,
                outlet: outletLabel(visit, outletNames),
                distributor: distributorNames[visit.distributor_id] || visit.distributor_id || ''
            });
        });
        visitsByUserDay.forEach(list => list.sort((a, b) => a.ist.iso.localeCompare(b.ist.iso)));

        const attendanceByUserDay = new Map();
        (attendance || []).forEach(row => {
            const userEmail = String(row.user_email || '').trim().toLowerCase();
            const date = String(row.attendance_date || '').slice(0, 10);
            if (userEmail && date) attendanceByUserDay.set(`${userEmail}|${date}`, row);
        });

        const emails = new Set([
            ...Object.keys(names),
            ...[...visitsByUserDay.keys()].map(key => key.split('|')[0])
        ]);
        const fieldEmails = [...emails].filter(userEmail => {
            const hasVisits = [...visitsByUserDay.keys()].some(key => key.startsWith(`${userEmail}|`));
            const role = String(roles[userEmail] || 'user').toLowerCase();
            if (hasVisits) return true;
            if (role === 'admin' && !hasVisits) return false;
            return Boolean(names[userEmail]);
        }).sort((a, b) => displayName(a, names).localeCompare(displayName(b, names)));

        const days = datesInMonth(month.start, month.end);
        const dayRows = [];
        fieldEmails.forEach(userEmail => {
            days.forEach(day => {
                const key = `${userEmail}|${day.date}`;
                const visits = visitsByUserDay.get(key) || [];
                const first = visits[0] || null;
                const last = visits.length ? visits[visits.length - 1] : null;
                const decided = decideStatus(day, first, attendanceByUserDay.get(key), holidayMap[day.date]);
                dayRows.push({
                    name: displayName(userEmail, names),
                    email: userEmail,
                    role: roles[userEmail] || '',
                    date: day.date,
                    weekday: day.weekday,
                    status: decided.status,
                    source: decided.source,
                    checkInTime: first?.ist.displayTime || '',
                    checkInOutlet: first?.outlet || '',
                    checkInDistributor: first?.distributor || '',
                    checkOutTime: last?.ist.displayTime || '',
                    checkOutOutlet: last?.outlet || '',
                    checkOutDistributor: last?.distributor || '',
                    hours: hoursBetween(first?.ist, last?.ist),
                    visits: visits.length,
                    late: first ? (first.ist.minutes > LATE_MINUTES ? 'Yes' : 'No') : '',
                    early: last && visits.length > 1 ? (last.ist.minutes < EARLY_OUT_MINUTES ? 'Yes' : 'No') : (last ? 'Yes' : ''),
                    sameOutlet: first && last ? (first.outlet === last.outlet ? 'Yes' : 'No') : ''
                });
            });
        });

        setStatus(`Building Excel for ${fieldEmails.length} employees…`);
        const workbook = buildWorkbook(fieldEmails, names, roles, cities, days, dayRows, month);
        XLSX.writeFile(workbook, month.file);
        setStatus(`${month.label} Excel downloaded. ${fieldEmails.length} employees, ${dayRows.length} day rows. Check-in is the first outlet of the day; check-out is the last.`);
    } catch (error) {
        console.error(error);
        setStatus(error.message || 'The Excel file could not be built.', true);
    } finally {
        buildButton.disabled = false;
    }
}

buildButton.onclick = createReport;
if (monthInput) monthInput.addEventListener('change', syncMonthCopy);
syncMonthCopy();
db.auth.getSession().then(({ data }) => {
    if (data?.session?.user?.email) {
        const { label } = selectedMonth();
        setStatus(`Signed in as ${data.session.user.email}. Press the button to download ${label} Excel.`);
    }
});
