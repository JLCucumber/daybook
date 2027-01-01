import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
    splitAtMidnight, segmentRecord, moodRecord, parseRecords, summarise, renderDay, moodOf, segmentsOf,
    pickVault, cleanTag, formatDuration, wordsFor, monthOf, localDay,
} from '../extension/lib/records.js';

process.env.TZ = 'Europe/London';
const local = (d, h, m = 0) => new Date(2026, 10, d, h, m).getTime();

test('a segment over midnight is split into two days', () => {
    const parts = splitAtMidnight({start: local(18, 23, 30), end: local(19, 0, 45), kind: 'work', activity: '写作'});
    assert.equal(parts.length, 2);
    assert.equal(localDay(parts[0].start), '2026-11-18');
    assert.equal(parts[0].end, local(19, 0));
    assert.equal(localDay(parts[1].start), '2026-11-19');
    assert.deepEqual(splitAtMidnight({start: local(18, 9), end: local(18, 10), kind: 'rest'}).length, 1);
});

test('records round-trip, rest has no activity, torn lines are skipped', () => {
    const seg = segmentRecord({start: local(18, 9), end: local(18, 9, 45), kind: 'work', activity: '写代码'}, 'dev1');
    const rest = segmentRecord({start: local(18, 9, 45), end: local(18, 10), kind: 'rest', activity: 'x'}, 'dev1');
    const mood = moodRecord({at: local(18, 21), valence: 6, words: ['平静'], factors: ['工作']}, 'dev1');
    assert.equal(rest.activity, null);
    assert.equal(seg.day, '2026-11-18');
    assert.equal(monthOf(seg), '2026-11');
    const text = [seg, rest, mood].map(r => JSON.stringify(r)).join('\n') + '\n{"v":2,"type":"seg';
    const back = parseRecords(text);
    assert.equal(back.length, 3);
    assert.equal(segmentsOf(back, '2026-11-18').length, 2);
    assert.equal(moodOf(back, '2026-11-18').valence, 6);
    assert.deepEqual(parseRecords('{"v":1,"start":"x"}\nnot json'), [], 'v1 lines are ignored');
});

test('the latest mood of a day wins, from any device', () => {
    const a = moodRecord({at: local(18, 20), valence: 2, words: [], factors: []}, 'laptop');
    const b = moodRecord({at: local(18, 22), valence: 5, words: [], factors: []}, 'desktop');
    assert.equal(moodOf([b, a], '2026-11-18').valence, 5);
});

test('summary and note of a day across two devices', () => {
    const recs = [
        segmentRecord({start: local(18, 9), end: local(18, 10, 30), kind: 'work', activity: '写代码'}, 'aaaa1111'),
        segmentRecord({start: local(18, 10, 30), end: local(18, 10, 45), kind: 'rest'}, 'aaaa1111'),
        segmentRecord({start: local(18, 20), end: local(18, 21), kind: 'work', activity: '读论文'}, 'bbbb2222'),
        segmentRecord({start: local(18, 21), end: local(18, 21, 30), kind: 'work', activity: '写代码'}, 'bbbb2222'),
        moodRecord({at: local(18, 22), valence: 6, words: ['专注', '满足'], factors: ['工作']}, 'bbbb2222'),
        segmentRecord({start: local(19, 9), end: local(19, 10), kind: 'work', activity: '开会'}, 'aaaa1111'),
    ];
    const s = summarise(recs, '2026-11-18');
    assert.equal(s.work, 3 * 3600000);
    assert.equal(s.rest, 15 * 60000);
    assert.deepEqual(s.activities.map(([n]) => n), ['写代码', '读论文']);
    const note = renderDay(s, new Map([['aaaa1111', '实验室笔记本'], ['bbbb2222', '家里']]));
    assert.match(note, /^---\ndate: 2026-11-18\nwork_minutes: 180\nrest_minutes: 15\nmood: 6\nmood_label: 愉快\n/);
    assert.match(note, /\*\*工作 3 小时 00 分\*\* · 休息 15 分 · 心情：愉快/);
    assert.match(note, /愉快 · 专注、满足 · 主要因为工作/);
    assert.match(note, /\| 写代码 \| 2 小时 00 分 \|/);
    assert.match(note, /\| 09:00 \| 10:30 \| 工作 \| 写代码 \| 1 小时 30 分 \| 实验室笔记本 \|/);
    assert.match(note, /\| 10:30 \| 10:45 \| 休息 \|  \| 15 分 \| 实验室笔记本 \|/);
    assert.ok(!note.includes('开会'), 'other days are left out');
});

test('a note with one device has no device column; an empty day still renders', () => {
    const recs = [segmentRecord({start: local(18, 9), end: local(18, 9, 30), kind: 'work', activity: 'a|b'}, 'd')];
    const note = renderDay(summarise(recs, '2026-11-18'));
    assert.match(note, /\| 09:00 \| 09:30 \| 工作 \| a\\\|b \| 30 分 \|\n/);
    assert.match(renderDay(summarise([], '2026-11-18')), /工作 0 分/);
});

test('vault choice: the open one, else the most recent', () => {
    const json = JSON.stringify({vaults: {
        a: {path: '/home/u/old', ts: 1},
        b: {path: '/home/u/notes/', ts: 5, open: true},
        c: {path: '/home/u/newer', ts: 9},
    }});
    assert.equal(pickVault([null, json]), '/home/u/notes');
    assert.equal(pickVault([JSON.stringify({vaults: {a: {path: '/x', ts: 1}, b: {path: '/y', ts: 3}}})]), '/y');
    assert.equal(pickVault(['not json', null]), null);
});

test('small helpers', () => {
    assert.equal(cleanTag('  写  综述 \n'), '写 综述');
    assert.equal(cleanTag('   '), null);
    assert.equal(cleanTag('a|b'), 'a b');
    assert.equal(formatDuration(0), '0 分');
    assert.equal(formatDuration(125 * 60000), '2 小时 05 分');
    assert.equal(wordsFor(6)[0], '平静');
    assert.equal(wordsFor(2)[0], '疲惫');
    assert.equal(wordsFor(4).length, 12);
});
