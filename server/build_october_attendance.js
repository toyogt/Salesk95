'use strict';

const path = require('path');
const ExcelJS = require('exceljs');

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://jaasosewjbrwdklscxrn.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImphYXNvc2V3amJyd2RrbHNjeHJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAxMjAxMDEsImV4cCI6MjA4NTY5NjEwMX0.OE-dD6EN5DR3fvnaAd9jW3cJ7_5sYXNkY5vOQFQ00w0';
const MONTH_START = '2026-10-01';
const MONTH_END = '2026-10-31';
const MONTH_LABEL = 'October 2026';
const LATE_MINUTES = 10 * 60 + 30;
const EARLY_OUT_MINUTES = 17 * 60 + 30;
const OUTPUT = process.env.OUTPUT
  || path.join('C:\\Users\\USER\\Downloads', 'K95-Attendance-October-2026.xlsx');

const COLORS = {
  header: '1E3C72',
  present: 'C6EFCE',
  absent: 'FFC7CE',
  off: 'D9D9D9',
  leave: 'FCE4D6',
  holiday: 'FFF2CC',
  half: 'DDEBF7',
  late: '9C0006'
};

function istParts(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    weekday: 'long'
  }).formatToParts(date);
  const get = type => parts.find(part => part.type === type)?.value || '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = Number(get('hour'));
  const minute = Number(get('minute'));
  return {
    date: `${year}-${month}-${day}`,
    time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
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

function statusRank(status) {
  return ({ present: 1, half_day: 2, leave: 3, holiday: 4, off: 5, absent: 6 }[status] || 9);
}

async function restGet(token, table, query) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const url = `${SUPABASE_URL}/rest/v1/${table}?${query}`;
    const response = await fetch(url, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        Prefer: 'count=exact',
        Range: `${from}-${from + 999}`
      }
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`${table} ${response.status}: ${text.slice(0, 400)}`);
    }
    const page = text ? JSON.parse(text) : [];
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

async function optionalGet(token, table, query) {
  try {
    return await restGet(token, table, query);
  } catch (error) {
    console.warn(`Skipping ${table}: ${error.message}`);
    return [];
  }
}

function outletLabel(visit, outlets) {
  if (visit.outlet_id && outlets[visit.outlet_id]) return outlets[visit.outlet_id];
  return visit.new_outlet_name || visit.outlet_id || 'New outlet';
}

function hoursBetween(first, last) {
  if (!first || !last) return null;
  const ms = new Date(last.iso) - new Date(first.iso);
  if (ms < 0) return null;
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
  if (attendance?.status === 'half_day') {
    return { status: 'half_day', source: attendance.leave_reason || 'Half day record' };
  }
  if (attendance?.status === 'off' || day.sunday) {
    if (visitDay) return { status: 'present', source: 'Sunday / off, but outlet visits found' };
    return { status: 'off', source: day.sunday ? 'Sunday' : 'Weekly off' };
  }
  if (visitDay) return { status: 'present', source: 'First and last outlet visit' };
  if (attendance?.status === 'present') return { status: 'absent', source: 'Attendance present, but no outlet visit' };
  if (attendance?.status === 'absent') return { status: 'absent', source: 'Marked absent' };
  return { status: 'absent', source: 'No outlet check-in' };
}

function fillHeader(sheet, values) {
  const row = sheet.addRow(values);
  row.height = 22;
  row.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Calibri', size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.header } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1E3C72' } },
      left: { style: 'thin', color: { argb: 'FF1E3C72' } },
      bottom: { style: 'thin', color: { argb: 'FF1E3C72' } },
      right: { style: 'thin', color: { argb: 'FF1E3C72' } }
    };
  });
}

function paintStatus(cell, status) {
  const map = {
    present: COLORS.present,
    absent: COLORS.absent,
    off: COLORS.off,
    leave: COLORS.leave,
    holiday: COLORS.holiday,
    half_day: COLORS.half
  };
  if (!map[status]) return;
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: map[status] } };
  cell.font = { ...(cell.font || {}), bold: true };
}

function shortStatus(status) {
  return ({ present: 'P', absent: 'A', off: 'O', leave: 'L', holiday: 'H', half_day: 'HD' }[status] || status);
}

async function loadData(token) {
  const createdFrom = new Date(`${MONTH_START}T00:00:00+05:30`).toISOString();
  const createdTo = new Date('2026-11-01T00:00:00+05:30').toISOString();
  const visitSelect = 'id,distributor_id,outlet_id,visit_date,created_at,created_by_email,new_outlet_name';
  const [users, visitsByDate, visitsByCreated, outlets, distributors, attendance, holidays] = await Promise.all([
    restGet(token, 'access_manager', 'select=user_email,full_name,role_name,city&order=full_name.asc'),
    restGet(token, 'visits', `select=${visitSelect}&visit_date=gte.${MONTH_START}&visit_date=lte.${MONTH_END}`),
    restGet(token, 'visits', `select=${visitSelect}&created_at=gte.${createdFrom}&created_at=lt.${createdTo}`),
    restGet(token, 'outlets', 'select=outlet_id,outlet_name,distributor_id'),
    restGet(token, 'distributors', 'select=distributor_id,distributor_name,city'),
    optionalGet(token, 'attendance_records', `select=user_email,attendance_date,status,check_in_time,check_out_time,leave_reason,comments&attendance_date=gte.${MONTH_START}&attendance_date=lte.${MONTH_END}&is_draft=eq.false`),
    optionalGet(token, 'holidays', `select=holiday_date,holiday_name&holiday_date=gte.${MONTH_START}&holiday_date=lte.${MONTH_END}`)
  ]);

  const visitMap = new Map();
  for (const visit of [...visitsByDate, ...visitsByCreated]) {
    if (visit?.id != null) visitMap.set(visit.id, visit);
  }

  return {
    users,
    visits: [...visitMap.values()],
    outlets: Object.fromEntries(outlets.map(row => [row.outlet_id, row.outlet_name])),
    distributors: Object.fromEntries(distributors.map(row => [row.distributor_id, row.distributor_name || row.distributor_id])),
    attendance,
    holidays: Object.fromEntries((holidays || []).map(row => [String(row.holiday_date).slice(0, 10), row.holiday_name]))
  };
}

function buildRows(data) {
  const names = {};
  const roles = {};
  const cities = {};
  for (const user of data.users) {
    const email = String(user.user_email || '').trim().toLowerCase();
    if (!email || email === 'unknown') continue;
    names[email] = String(user.full_name || '').trim() || email.split('@')[0];
    roles[email] = String(user.role_name || '').trim() || 'user';
    cities[email] = user.city || '';
  }

  const visitsByUserDay = new Map();
  for (const visit of data.visits) {
    const email = String(visit.created_by_email || '').trim().toLowerCase();
    if (!email) continue;
    const created = istParts(visit.created_at) || istParts(`${String(visit.visit_date).slice(0, 10)}T12:00:00+05:30`);
    if (!created || created.date < MONTH_START || created.date > MONTH_END) continue;
    const key = `${email}|${created.date}`;
    if (!visitsByUserDay.has(key)) visitsByUserDay.set(key, []);
    visitsByUserDay.get(key).push({
      ...visit,
      ist: created,
      outlet: outletLabel(visit, data.outlets),
      distributor: data.distributors[visit.distributor_id] || visit.distributor_id || ''
    });
  }
  for (const list of visitsByUserDay.values()) {
    list.sort((a, b) => a.ist.iso.localeCompare(b.ist.iso));
  }

  const attendanceByUserDay = new Map();
  for (const row of data.attendance || []) {
    const email = String(row.user_email || '').trim().toLowerCase();
    const date = String(row.attendance_date || '').slice(0, 10);
    if (email && date) attendanceByUserDay.set(`${email}|${date}`, row);
  }

  const emails = new Set([
    ...Object.keys(names),
    ...[...visitsByUserDay.keys()].map(key => key.split('|')[0])
  ]);
  const skipRoles = new Set(['admin']);
  const fieldEmails = [...emails].filter(email => {
    const hasVisits = [...visitsByUserDay.keys()].some(key => key.startsWith(`${email}|`));
    const role = String(roles[email] || 'user').toLowerCase();
    if (hasVisits) return true;
    if (skipRoles.has(role) && !hasVisits) return false;
    return Boolean(names[email]);
  }).sort((a, b) => displayName(a, names).localeCompare(displayName(b, names)));

  const days = datesInMonth(MONTH_START, MONTH_END);
  const dayRows = [];
  for (const email of fieldEmails) {
    for (const day of days) {
      const key = `${email}|${day.date}`;
      const visits = visitsByUserDay.get(key) || [];
      const first = visits[0] || null;
      const last = visits.length ? visits[visits.length - 1] : null;
      const decided = decideStatus(day, first, attendanceByUserDay.get(key), data.holidays[day.date]);
      const hours = hoursBetween(first?.ist, last?.ist);
      const late = first ? first.ist.minutes > LATE_MINUTES : false;
      const early = last ? last.ist.minutes < EARLY_OUT_MINUTES : false;
      dayRows.push({
        name: displayName(email, names),
        email,
        role: roles[email] || '',
        city: cities[email] || '',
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
        hours: hours == null ? '' : hours,
        visits: visits.length,
        uniqueOutlets: new Set(visits.map(visit => visit.outlet_id || visit.outlet)).size,
        late: first ? (late ? 'Yes' : 'No') : '',
        early: last && visits.length > 1 ? (early ? 'Yes' : 'No') : (last ? 'Yes' : ''),
        sameOutlet: first && last ? (first.outlet === last.outlet ? 'Yes' : 'No') : ''
      });
    }
  }
  return { fieldEmails, names, roles, cities, days, dayRows };
}

async function writeExcel(built) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'K95 Foods';
  workbook.created = new Date();
  workbook.title = `K95 Employee Attendance ${MONTH_LABEL}`;

  const daySheet = workbook.addWorksheet('Day-wise Attendance', { views: [{ state: 'frozen', ySplit: 1, xSplit: 2 }] });
  fillHeader(daySheet, [
    'Employee', 'Email', 'Role', 'Date', 'Day', 'Status',
    'Check-in Time', 'First Check-in Outlet', 'Check-in Distributor',
    'Check-out Time', 'Last Check-in Outlet', 'Check-out Distributor',
    'Hours', 'Outlets Visited', 'Late Check-in', 'Early Check-out', 'Same Outlet', 'Basis'
  ]);
  for (const row of built.dayRows) {
    const added = daySheet.addRow([
      row.name, row.email, row.role, row.date, row.weekday, row.status.replace('_', ' '),
      row.checkInTime, row.checkInOutlet, row.checkInDistributor,
      row.checkOutTime, row.checkOutOutlet, row.checkOutDistributor,
      row.hours, row.visits || '', row.late, row.early, row.sameOutlet, row.source
    ]);
    paintStatus(added.getCell(6), row.status);
    if (row.late === 'Yes') added.getCell(7).font = { color: { argb: COLORS.late }, bold: true };
    if (row.early === 'Yes') added.getCell(10).font = { color: { argb: COLORS.late }, bold: true };
  }
  daySheet.autoFilter = { from: 'A1', to: 'R1' };
  daySheet.columns = [
    { width: 22 }, { width: 32 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 },
    { width: 14 }, { width: 32 }, { width: 24 },
    { width: 14 }, { width: 32 }, { width: 24 },
    { width: 10 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 12 }, { width: 36 }
  ];

  const summaries = [];
  for (const email of built.fieldEmails) {
    const rows = built.dayRows.filter(row => row.email === email);
    const present = rows.filter(row => row.status === 'present');
    const hours = present.map(row => Number(row.hours)).filter(value => !Number.isNaN(value));
    summaries.push({
      name: displayName(email, built.names),
      email,
      role: built.roles[email] || '',
      city: built.cities[email] || '',
      present: present.length,
      half: rows.filter(row => row.status === 'half_day').length,
      leave: rows.filter(row => row.status === 'leave').length,
      absent: rows.filter(row => row.status === 'absent').length,
      off: rows.filter(row => row.status === 'off').length,
      holiday: rows.filter(row => row.status === 'holiday').length,
      visits: present.reduce((sum, row) => sum + Number(row.visits || 0), 0),
      hours: hours.reduce((sum, value) => sum + value, 0),
      avg: hours.length ? Math.round((hours.reduce((sum, value) => sum + value, 0) / hours.length) * 100) / 100 : 0,
      late: present.filter(row => row.late === 'Yes').length,
      early: present.filter(row => row.early === 'Yes').length
    });
  }

  const sumSheet = workbook.addWorksheet('Monthly Summary', { views: [{ state: 'frozen', ySplit: 1 }] });
  fillHeader(sumSheet, [
    'Employee', 'Email', 'Role', 'City', 'Present', 'Half Day', 'Leave', 'Absent', 'Off', 'Holiday',
    'Outlet Visits', 'Total Hours', 'Avg Hours / Present Day', 'Late Days', 'Early Checkout Days'
  ]);
  for (const row of summaries.sort((a, b) => a.name.localeCompare(b.name))) {
    const added = sumSheet.addRow([
      row.name, row.email, row.role, row.city, row.present, row.half, row.leave, row.absent, row.off, row.holiday,
      row.visits, Math.round(row.hours * 100) / 100, row.avg, row.late, row.early
    ]);
    paintStatus(added.getCell(5), 'present');
    paintStatus(added.getCell(8), 'absent');
  }
  sumSheet.autoFilter = { from: 'A1', to: 'O1' };
  sumSheet.columns = [
    { width: 22 }, { width: 32 }, { width: 12 }, { width: 16 },
    { width: 12 }, { width: 12 }, { width: 10 }, { width: 10 }, { width: 10 }, { width: 12 },
    { width: 14 }, { width: 14 }, { width: 22 }, { width: 12 }, { width: 20 }
  ];

  const calSheet = workbook.addWorksheet('Calendar', { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] });
  const calHeader = ['Employee', ...built.days.map(day => `${Number(day.date.slice(8))}\n${day.weekday.slice(0, 3)}`), 'P', 'A', 'L', 'O'];
  fillHeader(calSheet, calHeader);
  calSheet.getRow(1).height = 32;
  for (const email of built.fieldEmails) {
    const rows = built.dayRows.filter(row => row.email === email);
    const byDate = Object.fromEntries(rows.map(row => [row.date, row]));
    const added = calSheet.addRow([
      displayName(email, built.names),
      ...built.days.map(day => shortStatus(byDate[day.date]?.status)),
      rows.filter(row => row.status === 'present').length,
      rows.filter(row => row.status === 'absent').length,
      rows.filter(row => row.status === 'leave').length,
      rows.filter(row => row.status === 'off').length
    ]);
    built.days.forEach((day, index) => paintStatus(added.getCell(index + 2), byDate[day.date]?.status));
  }
  calSheet.getColumn(1).width = 22;
  built.days.forEach((_, index) => { calSheet.getColumn(index + 2).width = 5; });
  [1, 2, 3, 4].forEach(offset => { calSheet.getColumn(built.days.length + 1 + offset).width = 6; });

  const notes = workbook.addWorksheet('How this was counted');
  notes.getColumn(1).width = 110;
  [
    `K95 Foods — employee attendance for ${MONTH_LABEL}`,
    '',
    'Attendance for each employee-day is taken from outlet visits, not from the selfie attendance button.',
    'Check-in = first outlet visit of that calendar day (India time), by visit created time.',
    'Check-out = last outlet visit of that same day. If only one outlet was visited, check-in and check-out are the same stop.',
    'Hours = time from first outlet to last outlet. A single-stop day therefore shows 0 hours.',
    'Present = at least one outlet visit that day.',
    'Sunday with no visit = Off. A Sunday with visits is counted Present.',
    'Company holiday with no visit = Holiday. A holiday with visits is counted Present.',
    'Leave is used only when an attendance leave record exists and there is no outlet visit.',
    'Late check-in = first outlet after 10:30 AM IST. Early check-out = last outlet before 5:30 PM IST.',
    'Admin users are included only if they logged an outlet visit in October.',
    'Every other user in Access Manager is listed for the full month, including absent days.'
  ].forEach((line, index) => {
    const row = notes.addRow([line]);
    row.font = { name: 'Calibri', size: index === 0 ? 14 : 11, bold: index === 0 };
  });

  await workbook.xlsx.writeFile(OUTPUT);
  return OUTPUT;
}

async function main() {
  const token = process.env.ACCESS_TOKEN || process.argv[2];
  if (!token) {
    throw new Error('Pass a signed-in K95 access token as ACCESS_TOKEN or argv[2].');
  }
  console.log('Fetching October 2026 visits, users, and outlets…');
  const data = await loadData(token);
  console.log(`Users ${data.users.length}, visits ${data.visits.length}, outlets ${Object.keys(data.outlets).length}, attendance ${data.attendance.length}`);
  const built = buildRows(data);
  console.log(`Employees ${built.fieldEmails.length}, day rows ${built.dayRows.length}`);
  const file = await writeExcel(built);
  console.log(`Wrote ${file}`);
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.stack || error.message);
    process.exit(1);
  });
}

module.exports = { loadData, buildRows, writeExcel };
