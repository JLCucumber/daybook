import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Session, sessionOptions, SESSION_DEFAULTS} from '../extension/lib/session.js';

const MIN = 60000;
const T0 = Date.UTC(2026, 10, 18, 9, 0);
const at = m => T0 + m * MIN;

test('work, switch activity, rest, stop give one segment each', () => {
    const s = new Session();
    assert.equal(s.startWork(at(0), '写代码'), null);
    assert.deepEqual(s.startWork(at(40), '读论文'), {start: at(0), end: at(40), kind: 'work', activity: '写代码'});
    assert.equal(s.startWork(at(41), '读论文'), null, 'clicking the running tag again does nothing');
    assert.deepEqual(s.startRest(at(70)), {start: at(40), end: at(70), kind: 'work', activity: '读论文'});
    assert.deepEqual(s.stop(at(80)), {start: at(70), end: at(80), kind: 'rest', activity: null});
    assert.equal(s.mode, 'off');
    assert.equal(s.lastActivity, '读论文');
    assert.equal(s.stop(at(90)), null);
});

test('a mis-click shorter than 30 seconds leaves no segment', () => {
    const s = new Session();
    s.startWork(at(0), '写作');
    assert.equal(s.startWork(at(0) + 10000, '开会'), null);
    assert.equal(s.activity, '开会');
});

test('rest nudge after 50 minutes of work, counted across activity switches', () => {
    const s = new Session();
    s.startWork(at(0), '写代码');
    assert.equal(s.tick(at(30)).due, false);
    s.startWork(at(30), '读论文');
    assert.equal(s.tick(at(49)).due, false);
    assert.equal(s.tick(at(50)).due, true);
    assert.equal(s.tick(at(51)).due, false);
    assert.equal(s.tick(at(80)).due, true, 'repeats after 30 minutes if ignored');
    s.snooze(at(80));
    assert.equal(s.tick(at(89)).due, false);
    assert.equal(s.tick(at(90)).due, true);
    s.startRest(at(91));
    s.startWork(at(100), '写代码');
    assert.equal(s.tick(at(140)).due, false, 'a rest resets the count');
    assert.equal(s.tick(at(150)).due, true);
});

test('never nudges while resting or off, or when turned off', () => {
    const s = new Session();
    s.startRest(at(0));
    assert.equal(s.tick(at(120)).due, false);
    const quiet = new Session(sessionOptions({remindAfterMinutes: 0}));
    quiet.startWork(at(0), 'x');
    assert.equal(quiet.tick(at(300)).due, false);
});

test('state survives a restart', () => {
    const s = new Session();
    s.startWork(at(0), '实验');
    s.tick(at(10));
    const again = new Session(SESSION_DEFAULTS, JSON.parse(JSON.stringify(s.state)));
    assert.equal(again.mode, 'work');
    assert.equal(again.activity, '实验');
    assert.deepEqual(again.stop(at(20)), {start: at(0), end: at(20), kind: 'work', activity: '实验'});
});

test('a timer left running overnight is closed when the machine was last seen', () => {
    const s = new Session();
    s.startWork(at(0), '写作');
    s.tick(at(60));
    const next = new Session(SESSION_DEFAULTS, s.state);
    assert.deepEqual(next.resume(at(60 + 9 * 60)), {start: at(0), end: at(60), kind: 'work', activity: '写作'});
    assert.equal(next.mode, 'off');

    const short = new Session(SESSION_DEFAULTS, s.state);
    assert.equal(short.resume(at(60 + 60)), null, 'an hour away keeps it running');
    assert.equal(short.mode, 'work');

    const asleep = new Session();
    asleep.startRest(at(0));
    asleep.tick(at(5));
    const r = asleep.tick(at(5 + 10 * 60));
    assert.deepEqual(r.closed, {start: at(0), end: at(5), kind: 'rest', activity: null});
    assert.equal(asleep.mode, 'off');
});

test('options: bad values are ignored', () => {
    assert.deepEqual(sessionOptions({remindAfterMinutes: 'x', snoozeMinutes: -1, autoCloseAfterHours: 0}),
        {...SESSION_DEFAULTS, autoCloseAfterHours: 0});
});
