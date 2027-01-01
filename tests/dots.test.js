import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dayDots} from '../extension/lib/dots.js';
import {dotsSize, drawDots, moodOutline, moodColor, breath} from '../extension/lib/draw.js';

const MIN = 60000;
const NOON = Date.UTC(2026, 10, 18, 12, 0);
const t = (h, m = 0) => NOON + ((h - 12) * 60 + m) * MIN;
const kinds = row => row.map(d => (d.kind === 'work' ? 'W' : 'R') + d.quarters).join(' ');

test('30 minutes per dot, part-filled in quarters, morning and afternoon rows', () => {
    const d = dayDots([
        {start: t(9, 0), end: t(11, 30), kind: 'work'},     // 2h30: five full dots
        {start: t(11, 30), end: t(11, 45), kind: 'rest'},   // 15 min: half a dot
        {start: t(11, 45), end: t(13, 5), kind: 'work'},    // crosses noon: 15 min + 1h05
        {start: t(13, 5), end: t(13, 12), kind: 'rest'},    // 7 min: a quarter
    ], NOON);
    assert.equal(kinds(d.am), 'W4 W4 W4 W4 W4 R2 W2');
    assert.equal(kinds(d.pm), 'W4 W4 W1 R1');
});

test('switching activity does not break the dots, under a minute is not drawn', () => {
    const d = dayDots([
        {start: t(14, 0), end: t(14, 20), kind: 'work'},
        {start: t(14, 20), end: t(14, 40), kind: 'work'},
        {start: t(14, 40), end: t(14, 40) + 30000, kind: 'rest'},
    ], NOON);
    assert.equal(kinds(d.pm), 'W4 W1');
    assert.deepEqual(dayDots([], NOON), {am: [], pm: []});
});

function recorder() {
    const calls = [];
    return new Proxy({calls}, {get: (o, k) => (k === 'calls' ? calls : (...a) => calls.push([k, ...a]))});
}

test('drawing: sizes, colours, dimmed, empty, hint', () => {
    const dots = dayDots([{start: t(9), end: t(10, 15), kind: 'work'}], NOON);
    assert.deepEqual(dotsSize(dots, false), [3 * 7 + 2 * 3, 17]);
    assert.ok(dotsSize(dots, true)[0] > dotsSize(dots, false)[0]);
    assert.deepEqual(dotsSize({am: [], pm: []}, false), [7, 17]);

    const cr = recorder();
    drawDots(cr, dots, {dimmed: true, hint: true});
    const colours = cr.calls.filter(c => c[0] === 'setSourceRGBA');
    assert.ok(colours.some(c => c[4] === 0.4), 'dimmed when off');
    assert.equal(cr.calls.filter(c => c[0] === 'stroke').length, 1, 'the hint ring');

    const empty = recorder();
    drawDots(empty, {am: [], pm: []});
    assert.equal(empty.calls.filter(c => c[0] === 'stroke').length, 1, 'an empty day is one ring');
});

test('mood shape: spiky and dark when unpleasant, round and warm when pleasant', () => {
    const radii = v => moodOutline(v).map(([x, y]) => Math.hypot(x, y));
    const spread = v => Math.max(...radii(v)) - Math.min(...radii(v));
    assert.ok(spread(1) > 0.3 && spread(7) < 0.25);
    assert.ok(Math.max(...radii(7)) <= 1.0001 && Math.max(...radii(1)) <= 1.0001);
    const lum = c => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1;
    assert.ok(lum(moodColor(1)) < lum(moodColor(7)));
});

test('breathing: only the last dot of the chosen row changes, slowly', () => {
    const dots = dayDots([{start: t(9), end: t(10, 15), kind: 'work'}], NOON);
    const alphas = pulse => {
        const cr = recorder();
        drawDots(cr, dots, {pulse});
        return cr.calls.filter(c => c[0] === 'setSourceRGBA').map(c => c[4]);
    };
    assert.deepEqual(alphas(null), [1, 1, 1, 1]);                       // two full, then track + part
    assert.deepEqual(alphas({row: 0, alpha: 0.5}), [1, 1, 1, 0.5], 'track stays, the filled part breathes');
    assert.deepEqual(alphas({row: 1, alpha: 0.5}), [1, 1, 1, 1], 'an empty row has nothing to breathe');
    assert.equal(breath(0), 1);
    assert.ok(Math.abs(breath(2000) - 0.45) < 1e-9);
    assert.equal(breath(4000), 1);
});
