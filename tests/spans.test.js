import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SpanTracker, spanRecord, rawRecord, monthOf, parseSpans, totals, formatDuration} from '../extension/lib/spans.js';

const T0 = Date.UTC(2026, 10, 14, 9, 0, 0);
const s = n => T0 + n * 1000;

function run(events) {
    const t = new SpanTracker();
    const closed = [];
    for (const [sec, key, idleSec] of events)
        closed.push(...t.tick(s(sec), key, idleSec * 1000));
    return {t, closed};
}

test('continuous work on one project is one span', () => {
    const {t, closed} = run([[0, 'a', 0], [5, 'a', 1], [10, 'a', 2], [15, 'a', 0]]);
    assert.deepEqual(closed, []);
    assert.deepEqual(t.flush(), {start: s(0), end: s(15), key: 'a'});
    assert.equal(t.flush(), null);
});

test('switching project closes one span and opens the next', () => {
    const {t, closed} = run([[0, 'a', 0], [5, 'a', 0], [10, 'b', 0], [15, 'b', 0], [20, null, 0]]);
    assert.deepEqual(closed, [{start: s(0), end: s(10), key: 'a'}, {start: s(10), end: s(20), key: 'b'}]);
    assert.equal(t.open.key, null);
});

test('going idle ends the span at the last input, and idle time is not counted', () => {
    const ev = [[0, 'a', 0], [5, 'a', 0]];
    for (let sec = 10; sec <= 185; sec += 5) ev.push([sec, 'a', sec - 5]);   // no input since second 5
    ev.push([400, 'a', 395], [405, 'a', 1], [410, 'a', 0]);
    const {t, closed} = run(ev);
    assert.deepEqual(closed, [{start: s(0), end: s(5), key: 'a'}]);
    assert.deepEqual(t.flush(), {start: s(405), end: s(410), key: 'a'});
});

test('a gap between ticks (suspend) closes the span at the last tick', () => {
    const {t, closed} = run([[0, 'a', 0], [5, 'a', 0], [10, 'a', 0], [3600, 'a', 0], [3605, 'a', 0]]);
    assert.deepEqual(closed, [{start: s(0), end: s(10), key: 'a'}]);
    assert.deepEqual(t.snapshot(), {start: s(3600), end: s(3605), key: 'a'});
});

test('nothing is produced while idle from the start', () => {
    const {t, closed} = run([[0, 'a', 600], [5, 'a', 605]]);
    assert.deepEqual(closed, []);
    assert.equal(t.active, false);
    assert.equal(t.snapshot(), null);
});

test('records match the data format', () => {
    const rec = spanRecord({start: s(0), end: s(2511), key: 'github.com/o/daybook'}, 'Europe/London', 'a1b2c3d4');
    assert.deepEqual(rec, {v: 1, start: '2026-11-14T09:00:00Z', end: '2026-11-14T09:41:51Z', tz: 'Europe/London', project: 'github.com/o/daybook', device: 'a1b2c3d4'});
    assert.equal(spanRecord({start: s(0), end: s(5), key: undefined}, 'UTC', 'd').project, null);
    assert.equal(monthOf(rec), '2026-11');
    assert.deepEqual(rawRecord({start: s(0), end: s(5), key: 'Code\u0000a - daybook'}),
        {v: 1, start: '2026-11-14T09:00:00Z', end: '2026-11-14T09:00:05Z', app: 'Code', title: 'a - daybook'});
});

test('written lines read back, and a torn line is skipped', () => {
    const a = spanRecord({start: s(0), end: s(60), key: 'p'}, 'UTC', 'd');
    const b = spanRecord({start: s(60), end: s(90), key: null}, 'UTC', 'd');
    const text = `${JSON.stringify(a)}\n${JSON.stringify(b)}\n{"v":1,"start":"2026-11-14T09:0`;
    assert.deepEqual(parseSpans(text), [{start: s(0), end: s(60), key: 'p'}, {start: s(60), end: s(90), key: null}]);
    assert.deepEqual(parseSpans(null), []);
});

test('totals clamp to the day and group by project', () => {
    const day = Date.UTC(2026, 10, 14), next = day + 86400000;
    const spans = [
        {start: day - 600000, end: day + 600000, key: 'a'},       // crosses midnight: 10 min counts
        {start: day + 3600000, end: day + 5400000, key: 'a'},     // 30 min
        {start: day + 7200000, end: day + 7500000, key: null},    // 5 min unassigned
        {start: next + 1000, end: next + 60000, key: 'b'},        // tomorrow
    ];
    const t = totals(spans, day, next);
    assert.equal(t.total, 45 * 60000);
    assert.equal(t.byKey.get('a'), 40 * 60000);
    assert.equal(t.byKey.get(null), 5 * 60000);
    assert.equal(t.byKey.has('b'), false);
});

test('durations', () => {
    assert.equal(formatDuration(0), '0m');
    assert.equal(formatDuration(59999), '0m');
    assert.equal(formatDuration(42 * 60000), '42m');
    assert.equal(formatDuration(5 * 3600000 + 2 * 60000), '5h 02m');
});
