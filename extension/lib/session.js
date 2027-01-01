// Pure logic: no GNOME imports, so it can be unit-tested with node.
// The manual timer: you are working (on an activity), resting, or off.
// Nothing here looks at windows or input; time moves only between the
// moments you press a button.

export const SESSION_DEFAULTS = {
    remindAfterMinutes: 50,    // nudge after this much work without a rest; 0 turns it off
    snoozeMinutes: 10,         // the notification's snooze button
    repeatMinutes: 30,         // if ignored, nudge again after this long
    autoCloseAfterHours: 8,    // a timer left running while the session was away this long is closed; 0 turns it off
};

const MIN_SEGMENT_MS = 30000;  // shorter than this is a mis-click, not a segment

/** Merge a user config over the defaults, ignoring anything that is not a sensible number. */
export function sessionOptions(config) {
    const out = {...SESSION_DEFAULTS};
    for (const key of Object.keys(SESSION_DEFAULTS)) {
        const v = config?.[key];
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 24 * 60)
            out[key] = v;
    }
    return out;
}

export class Session {
    constructor(options = SESSION_DEFAULTS, state = null) {
        this.remindMs = options.remindAfterMinutes * 60000;
        this.snoozeMs = options.snoozeMinutes * 60000;
        this.repeatMs = options.repeatMinutes * 60000;
        this.autoCloseMs = options.autoCloseAfterHours * 3600000;
        this.mode = 'off';         // 'off' | 'work' | 'rest'
        this.activity = null;      // what the work is, while working
        this.start = null;         // start of the current segment
        this.runStart = null;      // start of the current run of work (survives activity switches)
        this.nextAt = null;        // earliest time for the next nudge
        this.seen = null;          // last time the timer was known to be alive
        this.lastActivity = null;  // what "Work" resumes
        if (state && ['work', 'rest'].includes(state.mode) && Number.isFinite(state.start)) {
            this.mode = state.mode;
            this.activity = state.activity ?? null;
            this.start = state.start;
            this.runStart = state.runStart ?? (state.mode === 'work' ? state.start : null);
            this.nextAt = state.nextAt ?? null;
            this.seen = state.seen ?? state.start;
        }
        if (state?.lastActivity)
            this.lastActivity = state.lastActivity;
    }

    get state() {
        return {
            mode: this.mode, activity: this.activity, start: this.start, runStart: this.runStart,
            nextAt: this.nextAt, seen: this.seen, lastActivity: this.lastActivity,
        };
    }

    /** Ends the current segment. Returns it, or null if there was none or it was a mis-click. */
    _close(end) {
        if (this.mode === 'off')
            return null;
        const segment = {start: this.start, end: Math.max(this.start, end), kind: this.mode, activity: this.activity};
        return segment.end - segment.start >= MIN_SEGMENT_MS ? segment : null;
    }

    /** Start working on an activity, or switch activity. Returns the segment this ended, if any. */
    startWork(now, activity) {
        if (this.mode === 'work' && this.activity === activity)
            return null;
        const closed = this._close(now);
        if (this.mode !== 'work') {
            this.runStart = now;
            this.nextAt = null;
        }
        this.mode = 'work';
        this.activity = activity;
        this.lastActivity = activity;
        this.start = now;
        this.seen = now;
        return closed;
    }

    startRest(now) {
        if (this.mode === 'rest')
            return null;
        const closed = this._close(now);
        this.mode = 'rest';
        this.activity = null;
        this.start = now;
        this.seen = now;
        this.runStart = null;
        this.nextAt = null;
        return closed;
    }

    stop(now) {
        const closed = this._close(now);
        this.mode = 'off';
        this.activity = null;
        this.start = null;
        this.runStart = null;
        this.nextAt = null;
        return closed;
    }

    /**
     * Call regularly while the desktop session is running. Says whether a
     * rest nudge is due, and returns the segment closed if the machine was
     * asleep for longer than autoCloseAfterHours.
     */
    tick(now) {
        if (this.mode === 'off')
            return {due: false, closed: null};
        if (this.autoCloseMs > 0 && this.seen !== null && now - this.seen >= this.autoCloseMs) {
            const end = this.seen;
            const closed = this._close(end);
            this.stop(end);
            return {due: false, closed};
        }
        this.seen = now;
        const due = this.mode === 'work' && this.remindMs > 0 &&
            now - this.runStart >= this.remindMs && (this.nextAt === null || now >= this.nextAt);
        if (due)
            this.nextAt = now + this.repeatMs;
        return {due, closed: null};
    }

    snooze(now) {
        this.nextAt = now + this.snoozeMs;
    }

    /**
     * Call when the desktop session comes back (login, unlock, restart).
     * A timer left running across a long absence (overnight) is closed at
     * the last moment it was known to be alive. Returns that segment, if any.
     */
    resume(now) {
        if (this.mode === 'off' || this.autoCloseMs <= 0 || now - this.seen < this.autoCloseMs)
            return null;
        const end = this.seen;
        const closed = this._close(end);
        this.stop(end);
        return closed;
    }

    /** The current segment as if it ended now (for drawing), or null. */
    snapshot(now) {
        return this.mode === 'off' ? null : {start: this.start, end: Math.max(this.start, now), kind: this.mode, activity: this.activity};
    }

    /** How long the current segment has been running. */
    elapsed(now) {
        return this.mode === 'off' ? 0 : Math.max(0, now - this.start);
    }
}
