// Pure logic: no GNOME imports, so it can be unit-tested with node.
// Turns today's segments into the two rows of dots shown in the top bar.
// One dot is 30 minutes; a part-filled dot is drawn in quarters. The top row
// is the morning (before 12:00), the bottom row the afternoon and evening.

export const DOT_MS = 30 * 60000;
const QUARTER_MS = DOT_MS / 4;
const JOIN_GAP_MS = 60000;   // same-kind pieces closer than this count as one run

/** Merge neighbouring segments of the same kind (switching activity does not break the dots). */
function runs(segments) {
    const out = [];
    for (const s of [...segments].sort((a, b) => a.start - b.start)) {
        const last = out[out.length - 1];
        if (last && last.kind === s.kind && s.start - last.end <= JOIN_GAP_MS)
            last.end = Math.max(last.end, s.end);
        else
            out.push({start: s.start, end: s.end, kind: s.kind});
    }
    return out;
}

function dotsFor(kind, ms) {
    const out = [];
    for (let i = 0; i < Math.floor(ms / DOT_MS); i++)
        out.push({kind, quarters: 4});
    const rest = ms % DOT_MS;
    if (rest >= 60000)                                // under a minute is not shown
        out.push({kind, quarters: Math.min(4, Math.max(1, Math.round(rest / QUARTER_MS)))});
    return out;
}

/**
 * @param segments  [{start, end, kind: 'work'|'rest'}] of today, in ms
 * @param noon      local 12:00 today, in ms
 * @returns {{am: Array, pm: Array}} each item {kind, quarters 1..4}
 */
export function dayDots(segments, noon) {
    const am = [], pm = [];
    for (const r of runs(segments)) {
        if (r.start < noon)
            am.push(...dotsFor(r.kind, Math.min(r.end, noon) - r.start));
        if (r.end > noon)
            pm.push(...dotsFor(r.kind, r.end - Math.max(r.start, noon)));
    }
    return {am, pm};
}
