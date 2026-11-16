// Pure logic: no GNOME imports, so it can be unit-tested with node.
// Turns regular ticks (time, key, idle time) into closed spans.
// Rules for when a span closes: docs/data-format.md.

export class SpanTracker {
    /**
     * @param {number} idleMs  no input for this long counts as away
     * @param {number} gapMs   a pause between ticks longer than this (suspend,
     *                         frozen shell) closes the open span at the last tick
     */
    constructor({idleMs = 180000, gapMs = 60000} = {}) {
        this.idleMs = idleMs;
        this.gapMs = gapMs;
        this.open = null;
        this.lastTick = null;
    }

    _close(end) {
        const span = {start: this.open.start, end: Math.max(this.open.start, end), key: this.open.key};
        this.open = null;
        return span;
    }

    /** Whether the user counted as active at the last tick. */
    get active() {
        return this.open !== null;
    }

    /**
     * @param {number} now     ms since epoch
     * @param {*} key          what the time belongs to (project id, or null)
     * @param {number} idle    ms since the last keyboard or pointer input
     * @returns {Array} spans closed by this tick: {start, end, key}
     */
    tick(now, key, idle) {
        const closed = [];
        if (this.open && this.lastTick !== null && now - this.lastTick > this.gapMs)
            closed.push(this._close(this.open.seen));
        this.lastTick = now;

        if (idle >= this.idleMs) {
            if (this.open)
                closed.push(this._close(Math.min(now, now - idle)));
        } else {
            if (this.open && this.open.key !== key)
                closed.push(this._close(now));
            if (this.open)
                this.open.seen = now;
            else
                this.open = {start: now, seen: now, key};
        }
        return closed.filter(s => s.end > s.start);
    }

    /** The open span as it would be closed right now, without closing it. */
    snapshot() {
        if (!this.open || this.open.seen <= this.open.start)
            return null;
        return {start: this.open.start, end: this.open.seen, key: this.open.key};
    }

    /** Close the open span at the last tick (on disable, lock, logout). */
    flush() {
        if (!this.open)
            return null;
        const span = this._close(this.open.seen);
        return span.end > span.start ? span : null;
    }
}

function iso(ms) {
    return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** A span as one line of devices/<id>/spans/YYYY-MM.jsonl. */
export function spanRecord(span, tz, device) {
    return {v: 1, start: iso(span.start), end: iso(span.end), tz, project: span.key ?? null, device};
}

/** A raw focus entry as one line of raw/YYYY-MM.jsonl (never synced). */
export function rawRecord(span) {
    const [app, title] = String(span.key ?? '\u0000').split('\u0000');
    return {v: 1, start: iso(span.start), end: iso(span.end), app, title: title ?? ''};
}

/** Month file name for a record, from its UTC start. */
export function monthOf(record) {
    return record.start.slice(0, 7);
}

/** Parse span lines back into {start, end, key} in ms; bad lines are skipped. */
export function parseSpans(text) {
    const spans = [];
    for (const line of (text ?? '').split('\n')) {
        if (!line.trim())
            continue;
        try {
            const r = JSON.parse(line);
            const start = Date.parse(r.start), end = Date.parse(r.end);
            if (Number.isFinite(start) && Number.isFinite(end) && end > start)
                spans.push({start, end, key: r.project ?? null});
        } catch (_e) {
            // a torn last line after a crash: ignore it
        }
    }
    return spans;
}

/** Total and per-project time inside [from, to), clamping spans that cross the edges. */
export function totals(spans, from, to) {
    let total = 0;
    const byKey = new Map();
    for (const s of spans) {
        const ms = Math.min(s.end, to) - Math.max(s.start, from);
        if (ms <= 0)
            continue;
        total += ms;
        byKey.set(s.key, (byKey.get(s.key) ?? 0) + ms);
    }
    return {total, byKey};
}

/** 5h 42m, 42m, 0m. */
export function formatDuration(ms) {
    const m = Math.floor(ms / 60000);
    const h = Math.floor(m / 60);
    return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
}
