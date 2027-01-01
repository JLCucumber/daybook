// Pure logic: no GNOME imports, so it can be unit-tested with node.
// The records daybook keeps, and the Markdown day note made from them.
// Format: docs/data-format.md.

export const DEFAULT_TAGS = ['写代码', '读论文', '写作', '实验', '开会', '杂务'];

/** Index 1..7, as in Apple's State of Mind. */
export const VALENCE = [null, '非常不愉快', '不愉快', '有点不愉快', '中性', '有点愉快', '愉快', '非常愉快'];

export const PLEASANT_WORDS = ['平静', '满足', '专注', '有活力', '自豪', '充满希望'];
export const UNPLEASANT_WORDS = ['疲惫', '无聊', '有压力', '焦虑', '沮丧', '难过'];

export const FACTORS = ['工作', '学习', '健康', '睡眠', '运动', '家人', '朋友', '伴侣', '金钱', '天气', '其他'];

/** Feeling words in the order to offer them: the ones that fit the chosen valence first. */
export function wordsFor(valence) {
    if (valence >= 5)
        return PLEASANT_WORDS.concat(UNPLEASANT_WORDS);
    if (valence <= 3)
        return UNPLEASANT_WORDS.concat(PLEASANT_WORDS);
    return PLEASANT_WORDS.slice(0, 3).concat(UNPLEASANT_WORDS.slice(0, 3), PLEASANT_WORDS.slice(3), UNPLEASANT_WORDS.slice(3));
}

const two = n => String(n).padStart(2, '0');

/** Local calendar day of a moment, as YYYY-MM-DD. */
export function localDay(ms) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Local midnight at the start of the day containing ms. */
export function dayStart(ms) {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
}

function nextMidnight(ms) {
    const d = new Date(dayStart(ms));
    d.setDate(d.getDate() + 1);
    return d.getTime();
}

function localTime(ms) {
    const d = new Date(ms);
    return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

function iso(ms) {
    return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** 5 小时 02 分, 42 分, 0 分. */
export function formatDuration(ms) {
    const m = Math.floor(ms / 60000);
    const h = Math.floor(m / 60);
    return h ? `${h} 小时 ${two(m % 60)} 分` : `${m} 分`;
}

/** A segment that runs past midnight becomes one piece per day. */
export function splitAtMidnight(segment) {
    const out = [];
    let start = segment.start;
    while (start < segment.end) {
        const end = Math.min(segment.end, nextMidnight(start));
        out.push({...segment, start, end});
        start = end;
    }
    return out;
}

/** A finished segment (within one day) as one line of the data file. */
export function segmentRecord(segment, device) {
    return {
        v: 2, type: 'segment', day: localDay(segment.start), start: iso(segment.start), end: iso(segment.end),
        kind: segment.kind, activity: segment.kind === 'work' ? segment.activity ?? null : null, device,
    };
}

/** The mood of a day as one line of the data file. The latest one for a day wins. */
export function moodRecord({at, valence, words, factors}, device) {
    return {
        v: 2, type: 'mood', day: localDay(at), at: iso(at), valence,
        words: [...(words ?? [])], factors: [...(factors ?? [])], device,
    };
}

/** Month file a record goes into, from its day. */
export function monthOf(record) {
    return record.day.slice(0, 7);
}

/** Parse data-file text; bad or foreign lines are skipped. */
export function parseRecords(text) {
    const out = [];
    for (const line of (text ?? '').split('\n')) {
        if (!line.trim())
            continue;
        try {
            const r = JSON.parse(line);
            if (r && r.v === 2 && typeof r.day === 'string' && (r.type === 'segment' || r.type === 'mood'))
                out.push(r);
        } catch (_e) {
            // a torn last line: ignore it
        }
    }
    return out;
}

/** Segments of a day in ms, oldest first: {start, end, kind, activity, device}. */
export function segmentsOf(records, day) {
    return records.filter(r => r.type === 'segment' && r.day === day)
        .map(r => ({start: Date.parse(r.start), end: Date.parse(r.end), kind: r.kind, activity: r.activity, device: r.device}))
        .filter(s => s.end > s.start)
        .sort((a, b) => a.start - b.start);
}

/** The latest mood recorded for a day, or null. */
export function moodOf(records, day) {
    let best = null;
    for (const r of records) {
        if (r.type === 'mood' && r.day === day && (!best || Date.parse(r.at) >= Date.parse(best.at)))
            best = r;
    }
    return best;
}

/** Everything about one day, from the records of all devices. */
export function summarise(records, day) {
    const segments = segmentsOf(records, day);
    let work = 0, rest = 0;
    const byActivity = new Map();
    for (const s of segments) {
        const ms = s.end - s.start;
        if (s.kind === 'rest') {
            rest += ms;
        } else {
            work += ms;
            const name = s.activity ?? '未标记';
            byActivity.set(name, (byActivity.get(name) ?? 0) + ms);
        }
    }
    const mood = moodOf(records, day);
    const devices = new Set(segments.map(s => s.device));
    if (mood)
        devices.add(mood.device);
    return {day, segments, work, rest, activities: [...byActivity.entries()].sort((a, b) => b[1] - a[1]), mood, devices};
}

const cell = text => String(text ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** The Markdown note for a day. deviceNames: Map of device id to a readable name. */
export function renderDay(summary, deviceNames = new Map()) {
    const s = summary;
    const manyDevices = s.devices.size > 1;
    const lines = ['---', `date: ${s.day}`, `work_minutes: ${Math.floor(s.work / 60000)}`, `rest_minutes: ${Math.floor(s.rest / 60000)}`];
    if (s.mood) {
        lines.push(`mood: ${s.mood.valence}`);
        lines.push(`mood_label: ${VALENCE[s.mood.valence]}`);
        if (s.mood.words.length)
            lines.push(`mood_words: [${s.mood.words.join(', ')}]`);
        if (s.mood.factors.length)
            lines.push(`mood_factors: [${s.mood.factors.join(', ')}]`);
    }
    lines.push('tags: [daybook]', '---', '', `# ${s.day}`, '');

    let headline = `**工作 ${formatDuration(s.work)}** · 休息 ${formatDuration(s.rest)}`;
    if (s.mood)
        headline += ` · 心情：${VALENCE[s.mood.valence]}`;
    lines.push(headline, '');

    if (s.mood) {
        const parts = [VALENCE[s.mood.valence]];
        if (s.mood.words.length)
            parts.push(s.mood.words.join('、'));
        if (s.mood.factors.length)
            parts.push(`主要因为${s.mood.factors.join('、')}`);
        lines.push('## 心情', '', parts.join(' · '), '');
    }
    if (s.activities.length) {
        lines.push('## 做了什么', '', '| 活动 | 时长 |', '|---|---|');
        for (const [name, ms] of s.activities)
            lines.push(`| ${cell(name)} | ${formatDuration(ms)} |`);
        lines.push('');
    }
    if (s.segments.length) {
        lines.push('## 时间线', '');
        lines.push(`| 开始 | 结束 | | 活动 | 时长 |${manyDevices ? ' 设备 |' : ''}`);
        lines.push(`|---|---|---|---|---|${manyDevices ? '---|' : ''}`);
        for (const g of s.segments) {
            const rest = g.kind === 'rest';
            lines.push(`| ${localTime(g.start)} | ${localTime(g.end)} | ${rest ? '休息' : '工作'} | ` +
                `${cell(rest ? '' : g.activity ?? '未标记')} | ${formatDuration(g.end - g.start)} |` +
                `${manyDevices ? ` ${cell(deviceNames.get(g.device) ?? g.device)} |` : ''}`);
        }
        lines.push('');
    }
    lines.push('*由 daybook 生成。直接修改这篇笔记会被覆盖；原始记录在 `_data` 文件夹里。*', '');
    return lines.join('\n');
}

/**
 * Choose the Obsidian vault from the contents of Obsidian's own
 * obsidian.json files: the one that is open, else the most recently used.
 */
export function pickVault(jsonTexts) {
    const vaults = [];
    for (const text of jsonTexts) {
        if (!text)
            continue;
        try {
            for (const v of Object.values(JSON.parse(text).vaults ?? {})) {
                if (v && typeof v.path === 'string' && v.path.startsWith('/'))
                    vaults.push(v);
            }
        } catch (_e) {
            // not JSON
        }
    }
    vaults.sort((a, b) => (b.open === true) - (a.open === true) || (b.ts ?? 0) - (a.ts ?? 0));
    return vaults.length ? vaults[0].path.replace(/\/+$/, '') : null;
}

/** Clean a tag typed by the user; null if nothing usable is left. */
export function cleanTag(text) {
    const t = String(text ?? '').replace(/[\n\r\t|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 16);
    return t || null;
}
