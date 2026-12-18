const BR = require('./beat_rotation.js');
const assert = (cond, msg) => {
    if (!cond) {
        console.error('FAIL:', msg);
        process.exitCode = 1;
    } else {
        console.log('OK:', msg);
    }
};

const praveenRules = [
    {
        user_email: 'praveen@k95foods.com',
        week_parity: 1,
        visit_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        distributor_ids: ['MANJU-GURAGON'],
        label: 'Manju all outlets',
        cycle_weeks: 2,
        anchor_monday: '2026-11-02',
        sort_order: 10,
        is_active: true
    },
    {
        user_email: 'praveen@k95foods.com',
        week_parity: 2,
        visit_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday'],
        distributor_ids: ['TALWAR-DELHI'],
        label: 'Talwar outlets',
        cycle_weeks: 2,
        anchor_monday: '2026-11-02',
        sort_order: 20,
        is_active: true
    },
    {
        user_email: 'praveen@k95foods.com',
        week_parity: 2,
        visit_days: ['Friday', 'Saturday'],
        distributor_ids: ['PATREEK-FARIDABAD'],
        label: 'Patreek outlets',
        cycle_weeks: 2,
        anchor_monday: '2026-11-02',
        sort_order: 30,
        is_active: true
    }
];

const outlets = [
    { outlet_id: 'M1', outlet_name: 'Manju Tue', distributor_id: 'MANJU-GURAGON', visit_day: 'Tuesday', location: 'B' },
    { outlet_id: 'T1', outlet_name: 'Talwar Tue', distributor_id: 'TALWAR-DELHI', visit_day: 'Tue', location: 'C' },
    { outlet_id: 'P1', outlet_name: 'Patreek Fri', distributor_id: 'PATREEK-FARIDABAD', visit_day: 'Friday', location: 'D' },
    { outlet_id: 'X1', outlet_name: 'Other Tue', distributor_id: 'OTHER-DIST', visit_day: 'Tuesday', location: 'A' }
];

BR.setRules(praveenRules, 'praveen@k95foods.com');
assert(BR.hasRotation('praveen@k95foods.com'), 'Praveen has rotation after setRules');
assert(
    JSON.stringify(BR.getActiveDistributorIds('praveen@k95foods.com', '2026-11-03T12:00:00+05:30')) === JSON.stringify(['MANJU-GURAGON']),
    'Praveen Week1 Tue = Manju'
);
assert(
    JSON.stringify(BR.getActiveDistributorIds('praveen@k95foods.com', '2026-11-10T12:00:00+05:30')) === JSON.stringify(['TALWAR-DELHI']),
    'Praveen Week2 Tue = Talwar'
);
assert(
    JSON.stringify(BR.getActiveDistributorIds('praveen@k95foods.com', '2026-11-13T12:00:00+05:30')) === JSON.stringify(['PATREEK-FARIDABAD']),
    'Praveen Week2 Fri = Patreek'
);
assert(
    JSON.stringify(BR.filterBeatOutlets(outlets, 'praveen@k95foods.com', '2026-11-03T12:00:00+05:30').map(o => o.outlet_id)) === JSON.stringify(['M1']),
    'Praveen suggested M1 only'
);
assert(
    BR.getBeatSummary('praveen@k95foods.com', '2026-11-03T12:00:00+05:30').label.includes('Manju'),
    'Praveen summary uses rule label'
);

BR.setRules([
    {
        week_parity: 1,
        visit_days: ['Monday', 'Tuesday', 'Wednesday'],
        distributor_ids: ['OTHER-DIST'],
        label: 'Other territory',
        cycle_weeks: 1,
        anchor_monday: '2026-11-02',
        is_active: true
    }
], 'rita@k95foods.com');
assert(BR.hasRotation('rita@k95foods.com'), 'Rita has rotation');
assert(!BR.hasRotation('praveen@k95foods.com'), 'Praveen rules cleared when Rita loaded');
assert(
    JSON.stringify(BR.filterBeatOutlets(outlets, 'rita@k95foods.com', '2026-11-03T12:00:00+05:30').map(o => o.outlet_id)) === JSON.stringify(['X1']),
    'Rita Tue suggests OTHER-DIST'
);
assert(
    JSON.stringify(BR.filterBeatOutlets(outlets, 'rita@k95foods.com', '2026-11-06T12:00:00+05:30').map(o => o.outlet_id)) === JSON.stringify([]),
    'Rita Thu empty (not in her days)'
);
assert(BR.getBeatWeekParity('2026-11-10T12:00:00+05:30', '2026-11-02', 1) === 1, '1-week cycle always parity 1');

BR.setRules([], 'other@k95foods.com');
assert(!BR.hasRotation('other@k95foods.com'), 'empty rules = no custom rotation');
const fallback = BR.filterBeatOutlets(outlets, 'other@k95foods.com', '2026-11-03T12:00:00+05:30').map(o => o.outlet_id);
assert(JSON.stringify(fallback) === JSON.stringify(['X1', 'M1', 'T1']), 'fallback returns all Tue outlets: ' + JSON.stringify(fallback));
assert(
    BR.getBeatSummary('other@k95foods.com', '2026-11-03T12:00:00+05:30').label.includes('No custom beat'),
    'fallback label'
);

const fakeDb = {
    from() { return this; },
    select() { return this; },
    ilike() { return this; },
    eq() { return this; },
    order() { return Promise.resolve({ data: praveenRules, error: null }); }
};

BR.loadRulesForEmail(fakeDb, 'praveen@k95foods.com').then(rules => {
    assert(rules.length === 3, 'loadRulesForEmail returns 3 Praveen rules');
    assert(
        BR.filterBeatOutlets(outlets, 'praveen@k95foods.com', '2026-11-13T12:00:00+05:30').map(o => o.outlet_id).join() === 'P1',
        'loaded rules filter Fri Patreek'
    );
    console.log(process.exitCode ? 'SMOKE FAILED' : 'SMOKE PASSED');
}).catch(err => {
    console.error(err);
    process.exitCode = 1;
});
