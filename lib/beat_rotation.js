/**
 * K95 Foods — per-salesperson beat rotation
 * Rules load from salesperson_beat_rules; empty rules fall back to visit_day only.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.BeatRotation = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const DEFAULT_ANCHOR_MONDAY = '2026-11-02';
    const DISTRIBUTOR_LABELS = {
        'MANJU-GURAGON': 'Manju',
        'TALWAR-DELHI': 'Talwar',
        'PATREEK-FARIDABAD': 'Patreek'
    };

    let currentEmail = '';
    let currentRules = [];
    let rulesLoaded = false;

    function istParts(value) {
        const date = value instanceof Date ? value : new Date(value);
        const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            weekday: 'long'
        }).formatToParts(date);
        const get = type => parts.find(p => p.type === type)?.value || '';
        return {
            year: get('year'),
            month: get('month'),
            day: get('day'),
            weekday: get('weekday')
        };
    }

    function dateIST(value) {
        const p = istParts(value || new Date());
        return `${p.year}-${p.month}-${p.day}`;
    }

    function weekdayIST(value) {
        return istParts(value || new Date()).weekday;
    }

    function parseIsoDate(iso) {
        const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
        return Date.UTC(y, m - 1, d);
    }

    function normalDay(value) {
        const text = String(value || '').trim().toLowerCase();
        if (!text) return '';
        if (text.startsWith('flex')) return 'Flexible';
        return DAY_NAMES.find(day => day.toLowerCase() === text || day.slice(0, 3).toLowerCase() === text.slice(0, 3)) || '';
    }

    function normalizeEmail(email) {
        return String(email || '').trim().toLowerCase();
    }

    function normalizeDays(days) {
        const list = Array.isArray(days) ? days : String(days || '').split(/[,|]/);
        return [...new Set(list.map(normalDay).filter(day => DAY_NAMES.includes(day)))];
    }

    function normalizeDistributorIds(ids) {
        const list = Array.isArray(ids) ? ids : String(ids || '').split(/[,|]/);
        return [...new Set(list.map(id => String(id || '').trim()).filter(Boolean))];
    }

    function normalizeRule(row) {
        if (!row) return null;
        const weekParity = Number(row.weekParity ?? row.week_parity);
        const cycleWeeks = Math.max(1, Number(row.cycleWeeks ?? row.cycle_weeks) || 2);
        const days = normalizeDays(row.days ?? row.visit_days);
        const distributorIds = normalizeDistributorIds(row.distributorIds ?? row.distributor_ids);
        if (!weekParity || !days.length || !distributorIds.length) return null;
        return {
            weekParity,
            days,
            distributorIds,
            label: row.label || '',
            cycleWeeks,
            anchorMonday: String((row.anchorMonday ?? row.anchor_monday) || DEFAULT_ANCHOR_MONDAY).slice(0, 10),
            sortOrder: Number(row.sortOrder ?? row.sort_order) || 0,
            isActive: row.isActive ?? row.is_active
        };
    }

    function setRules(rows, email) {
        currentEmail = normalizeEmail(email);
        currentRules = (Array.isArray(rows) ? rows : [])
            .map(normalizeRule)
            .filter(Boolean)
            .filter(rule => rule.isActive !== false)
            .sort((a, b) => a.sortOrder - b.sortOrder || a.weekParity - b.weekParity);
        rulesLoaded = true;
        return currentRules;
    }

    function clearRules() {
        currentEmail = '';
        currentRules = [];
        rulesLoaded = false;
    }

    async function loadRulesForEmail(db, email) {
        const normalized = normalizeEmail(email);
        if (!db || !normalized) {
            setRules([], normalized);
            return currentRules;
        }
        const { data, error } = await db
            .from('salesperson_beat_rules')
            .select('id,user_email,week_parity,visit_days,distributor_ids,label,cycle_weeks,anchor_monday,is_active,sort_order')
            .ilike('user_email', normalized)
            .eq('is_active', true)
            .order('sort_order', { ascending: true });
        if (error) throw error;
        return setRules(data || [], normalized);
    }

    function getRulesForEmail(email) {
        const normalized = normalizeEmail(email);
        if (!normalized) return null;
        if (!rulesLoaded || normalized !== currentEmail) return null;
        return currentRules.length ? currentRules : null;
    }

    function hasRotation(email) {
        return !!getRulesForEmail(email);
    }

    function ruleCalendar(rules) {
        const first = (rules && rules[0]) || null;
        return {
            anchorMonday: first?.anchorMonday || DEFAULT_ANCHOR_MONDAY,
            cycleWeeks: first?.cycleWeeks || 2
        };
    }

    /** 1-based week index within the cycle (e.g. 1 or 2 for a 2-week cycle). */
    function getBeatWeekParity(date, anchorMonday, cycleWeeks) {
        const iso = dateIST(date || new Date());
        const anchor = String(anchorMonday || DEFAULT_ANCHOR_MONDAY).slice(0, 10);
        const cycle = Math.max(1, Number(cycleWeeks) || 2);
        const diffDays = Math.floor((parseIsoDate(iso) - parseIsoDate(anchor)) / 86400000);
        const weekIndex = Math.floor(diffDays / 7);
        return ((weekIndex % cycle) + cycle) % cycle + 1;
    }

    function getActiveRules(email, date) {
        const rules = getRulesForEmail(email);
        if (!rules) return [];
        const { anchorMonday, cycleWeeks } = ruleCalendar(rules);
        const parity = getBeatWeekParity(date, anchorMonday, cycleWeeks);
        const day = weekdayIST(date);
        return rules.filter(rule => {
            const ruleParity = getBeatWeekParity(date, rule.anchorMonday || anchorMonday, rule.cycleWeeks || cycleWeeks);
            return rule.weekParity === ruleParity && rule.days.includes(day);
        });
    }

    function getActiveDistributorIds(email, date) {
        const ids = new Set();
        getActiveRules(email, date).forEach(rule => {
            rule.distributorIds.forEach(id => ids.add(id));
        });
        return [...ids];
    }

    function distributorLabel(id) {
        return DISTRIBUTOR_LABELS[id] || id;
    }

    function getBeatSummary(email, date) {
        const day = weekdayIST(date);
        const rules = getRulesForEmail(email);
        if (!rules) {
            if (!rulesLoaded || normalizeEmail(email) !== currentEmail) return null;
            return {
                weekParity: null,
                weekday: day,
                distributorIds: [],
                territory: '',
                label: day === 'Sunday'
                    ? 'Sunday is off the beat calendar.'
                    : `No custom beat — showing today's ${day} visit_day outlets`,
                activeRules: [],
                custom: false
            };
        }

        const { anchorMonday, cycleWeeks } = ruleCalendar(rules);
        const parity = getBeatWeekParity(date, anchorMonday, cycleWeeks);
        const active = getActiveRules(email, date);
        const activeIds = getActiveDistributorIds(email, date);
        const territory = activeIds.map(distributorLabel).join(' · ') || '—';
        const ruleLabel = active.map(r => r.label).filter(Boolean).join(' · ');
        let detail;
        if (day === 'Sunday') {
            detail = 'Sunday is off the beat calendar.';
        } else if (ruleLabel) {
            detail = `Week ${parity} · ${ruleLabel}`;
        } else {
            detail = `Week ${parity} · ${territory}`;
        }
        return {
            weekParity: parity,
            weekday: day,
            distributorIds: activeIds,
            territory,
            label: detail,
            activeRules: active,
            custom: true
        };
    }

    function isOutletOnBeatToday(outlet, email, date) {
        if (!outlet) return false;
        const day = weekdayIST(date);
        if (day === 'Sunday') return false;

        const visitDay = normalDay(outlet.visit_day);
        const dayMatch = visitDay === day || visitDay === 'Flexible';
        if (!dayMatch) return false;

        if (!hasRotation(email)) return true;

        const activeIds = getActiveDistributorIds(email, date);
        if (!activeIds.length) return false;
        return activeIds.includes(String(outlet.distributor_id));
    }

    function filterBeatOutlets(outlets, email, date) {
        const list = Array.isArray(outlets) ? outlets : [];
        return list
            .filter(outlet => isOutletOnBeatToday(outlet, email, date))
            .sort((a, b) => {
                const loc = String(a.location || '').localeCompare(String(b.location || ''), undefined, { sensitivity: 'base' });
                if (loc) return loc;
                return String(a.outlet_name || '').localeCompare(String(b.outlet_name || ''), undefined, { sensitivity: 'base' });
            });
    }

    function updateBeatLabel(elementOrId, email, date, currentDistributorId, outletCount) {
        const el = typeof elementOrId === 'string' ? document.getElementById(elementOrId) : elementOrId;
        if (!el) return;
        const summary = getBeatSummary(email, date);
        if (!summary) {
            el.hidden = true;
            el.textContent = '';
            return;
        }
        el.hidden = false;
        let text = summary.label;
        if (typeof outletCount === 'number') {
            text += ` · ${outletCount} outlet${outletCount === 1 ? '' : 's'} suggested`;
        }
        if (summary.custom && currentDistributorId && summary.distributorIds.length) {
            const onTerritory = summary.distributorIds.includes(String(currentDistributorId));
            if (!onTerritory) {
                text += ` · Switch distributor to ${summary.territory}`;
            }
        }
        el.textContent = text;
    }

    return {
        DEFAULT_ANCHOR_MONDAY,
        ANCHOR_MONDAY: DEFAULT_ANCHOR_MONDAY,
        DAY_NAMES,
        DISTRIBUTOR_LABELS,
        normalDay,
        dateIST,
        weekdayIST,
        setRules,
        clearRules,
        loadRulesForEmail,
        getBeatWeekParity,
        hasRotation,
        getRulesForEmail,
        getActiveRules,
        getActiveDistributorIds,
        getBeatSummary,
        isOutletOnBeatToday,
        filterBeatOutlets,
        updateBeatLabel,
        distributorLabel,
        get rulesLoaded() { return rulesLoaded; },
        get currentRules() { return currentRules.slice(); }
    };
});
