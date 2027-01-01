// Drives the real extension.js against stand-ins for the GNOME APIs
// (tests/sim). Checks the extension's own logic end to end: buttons, files
// in the vault, the day note, the dots, the mood card, lock and restart.
// It cannot show that the real GNOME APIs behave as assumed.
import {test, before} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {register} from 'node:module';
import {fileURLToPath} from 'node:url';

process.env.TZ = 'Europe/London';
register('./sim/hooks.js', import.meta.url);
const {sim} = await import('./sim/gnome.js');
const {default: DaybookExtension} = await import('../extension/extension.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const UUID = 'daybook@jlcucumber';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'daybook-sim-'));
sim.home = path.join(tmp, 'home');
sim.dataDir = path.join(tmp, 'data');
sim.configDir = path.join(tmp, 'config');
const VAULT = path.join(sim.home, 'Notes', 'vault');

let clock = new Date(2026, 10, 18, 9, 0).getTime();
Date.now = () => clock;
const tick = ms => { clock += ms; };
const advance = minutes => {
    for (let s = 0; s < minutes * 60; s += 15) {
        clock += 15000;
        sim.fire(15);
    }
};

const make = () => new DaybookExtension({uuid: UUID, path: path.join(here, '..', 'extension')});
let ext;
const indicator = () => sim.panel[UUID];
const openMenu = () => {
    assert.equal(indicator().menu.open(), true, 'the menu opens');
    return indicator().menu;
};
const button = label => openMenu().find(a => a.click && (a.label === label || a.texts().includes(label)));
const note = day => fs.readFileSync(path.join(VAULT, 'daybook', `${day}.md`), 'utf8');
const deviceId = () => fs.readFileSync(path.join(sim.dataDir, 'daybook', 'device-id'), 'utf8').trim();
const records = () => fs.readFileSync(path.join(VAULT, 'daybook', '_data', deviceId(), '2026-11.jsonl'), 'utf8')
    .trim().split('\n').map(l => JSON.parse(l));
const dotCodes = () => {
    const v = indicator()._view;
    const code = row => row.map(d => (d.kind === 'work' ? 'W' : 'R') + d.quarters).join(' ');
    return `${code(v.dots.am)} / ${code(v.dots.pm)}${v.dimmed ? ' (dim)' : ''}${v.hint ? ' (hint)' : ''}`;
};

before(() => {
    fs.mkdirSync(VAULT, {recursive: true});
    fs.mkdirSync(path.join(sim.configDir, 'obsidian'), {recursive: true});
    fs.writeFileSync(path.join(sim.configDir, 'obsidian', 'obsidian.json'),
        JSON.stringify({vaults: {a: {path: VAULT, ts: 1, open: true}}}));
});

test('starts empty and dimmed; the menu opens and offers the default tags', () => {
    ext = make();
    ext.enable();
    assert.equal(dotCodes(), ' /  (dim)');
    const texts = openMenu().texts();
    for (const t of ['未计时', '写代码', '读论文', '写作', '实验', '开会', '杂务', '+', '休息', '停止', '今天感觉如何？', '打开今天的笔记'])
        assert.ok(texts.includes(t), `menu shows ${t}`);
    // Every chip sits in a row inside the menu (the bug: tags were missing).
    const rows = indicator().menu.find(a => a.classes.has('daybook-chips')).children;
    assert.deepEqual(rows.map(r => r.children.map(c => c.label)), [['写代码', '读论文', '写作', '实验'], ['开会', '杂务', '+']]);
    const item = indicator().menu.items[0];
    assert.equal(item.classes.has('popup-inactive-menu-item'), false, 'not greyed out');
});

test('clicking a tag starts work; switching and resting write segments to the vault', () => {
    button('写代码').click();
    assert.equal(indicator().menu.isOpen, false, 'menu closes after choosing');
    advance(75);
    assert.equal(dotCodes(), 'W4 W4 W2 / ');
    assert.ok(openMenu().texts().includes('这一段 1 小时 15 分'));

    button('读论文').click();
    advance(30);
    button('休息').click();
    advance(15);
    assert.equal(dotCodes(), 'W4 W4 W4 W2 R2 / ');
    assert.ok(openMenu().texts().includes('继续工作'));

    const recs = records();
    assert.deepEqual(recs.map(r => [r.kind, r.activity]), [['work', '写代码'], ['work', '读论文']]);
    assert.equal(recs[0].day, '2026-11-18');
    assert.match(note('2026-11-18'), /\| 写代码 \| 1 小时 15 分 \|/);
    assert.ok(fs.existsSync(path.join(VAULT, 'daybook', '_data', deviceId(), 'device.json')));
});

test('while working, the dot being filled breathes; resting stops it', () => {
    button('继续工作').click();
    const frames = [];
    for (let i = 0; i < 20; i++) {
        sim.runMs(100, tick);
        frames.push(indicator()._view.pulse?.alpha);
    }
    assert.ok(frames.every(a => typeof a === 'number'));
    assert.ok(Math.max(...frames) - Math.min(...frames) > 0.3, 'brightness goes up and down');
    assert.equal(indicator()._view.pulse.row, 0, 'morning row');
    button('休息').click();
    assert.equal(indicator()._view.pulse, null);
    assert.ok(![...sim.timers.values()].some(x => x.ms === 100), 'no animation timer while resting');
    sim.animations = false;
    button('继续工作').click();
    assert.ok(![...sim.timers.values()].some(x => x.ms === 100), 'no breathing when animations are off');
    sim.animations = true;
    button('休息').click();
    clock -= 2000;                                    // keep the timeline of the next test as it was
});

test('continue after rest resumes the last activity; crossing noon fills the afternoon row', () => {
    button('继续工作').click();
    advance(90);                                     // 11:00 -> 12:30
    assert.equal(dotCodes(), 'W4 W4 W4 W2 R2 W4 W4 / W4');
    assert.equal(ext._session.activity, '读论文');
});

test('a rest reminder after 50 minutes of work, with rest and snooze actions', () => {
    const n = sim.notifications.at(-1);
    assert.ok(n, 'a reminder was shown');
    assert.equal(n.title, '该休息一下了');
    assert.deepEqual(n.actions.map(a => a.label), ['开始休息', '10 分钟后再提醒']);
    n.actions[1].run();
    const before = sim.notifications.length;
    advance(9);
    assert.equal(sim.notifications.length, before);
    advance(2);
    assert.equal(sim.notifications.length, before + 1);
    sim.notifications.at(-1).actions[0].run();
    assert.equal(ext._session.mode, 'rest');
});

test('stop dims the dots and the note has the day', () => {
    button('停止').click();
    assert.match(dotCodes(), /\(dim\)$/);
    assert.ok(openMenu().texts().some(t => t.startsWith('今天工作 ')));
    const md = note('2026-11-18');
    assert.match(md, /^---\ndate: 2026-11-18\n/);
    assert.match(md, /\| 休息 \|  \|/);
});

test('add a tag with +, remove one with a right click; tags are stored in the vault', () => {
    button('+').click();
    sim.flushIdle();
    const menu = indicator().menu;
    const entry = menu.find(a => a.clutter_text);
    assert.equal(entry.visible, true);
    assert.equal(entry.focused, true, 'the new-tag field gets the keyboard');
    entry.text = '  写综述 ';
    entry.clutter_text.activate();
    sim.flushIdle();
    assert.ok(openMenu().texts().includes('写综述'));
    button('杂务').click(3);
    sim.flushIdle();
    const texts = openMenu().texts();
    assert.ok(!texts.includes('杂务'));
    const stored = JSON.parse(fs.readFileSync(path.join(VAULT, 'daybook', '_data', 'tags.json'), 'utf8'));
    assert.deepEqual(stored, ['写代码', '读论文', '写作', '实验', '开会', '写综述']);
    assert.equal(ext._session.mode, 'off', 'right click does not start the timer');
});

test('after 20:00 without a mood, a ring appears; the mood card saves three steps', () => {
    clock = new Date(2026, 10, 18, 20, 30).getTime();
    sim.fire(15);
    assert.match(dotCodes(), /\(hint\)$/);

    button('今天感觉如何？').click();
    const dialog = sim.dialogs.at(-1);
    assert.equal(dialog.isOpen, true);
    const slider = dialog.contentLayout.find(a => typeof a.setValue === 'function');
    const shape = dialog.contentLayout.find(a => a.eased?.some(e => e.repeatCount === -1));
    assert.ok(shape, 'the big shape breathes');
    slider.drag([0.3, 0.55, 0.78]);                  // shape follows the slider continuously
    assert.ok(Math.abs(dialog._shapeValue - (1 + 0.78 * 6)) < 1e-9);
    assert.equal(dialog._valence, 6);
    assert.ok(dialog.contentLayout.texts().includes('愉快'));
    sim.runMs(600, tick);                            // then settles on the nearest step
    assert.equal(dialog._shapeValue, 6);
    assert.ok(Math.abs(slider.value - 5 / 6) < 1e-9);
    dialog.press('下一步');
    sim.flushIdle();
    assert.ok(dialog.contentLayout.texts().includes('什么词最能描述这种感受？'));
    const slide = dialog._page.eased.at(-1);
    assert.deepEqual([slide.opacity, slide.translation_x], [255, 0], 'the step slides and fades in');
    const wordRows = dialog.contentLayout.find(a => a.classes.has('daybook-chips')).children;
    assert.equal(wordRows.flatMap(r => r.children).length, 12, 'all twelve words are in rows');
    dialog.contentLayout.find(a => a.label === '专注').click();
    dialog.contentLayout.find(a => a.label === '满足').click();
    dialog.contentLayout.find(a => a.label === '满足').click();
    dialog.press('下一步');
    sim.flushIdle();
    dialog.contentLayout.find(a => a.label === '睡眠').click();
    dialog.press('保存');
    assert.equal(dialog.isOpen, false);

    const mood = records().at(-1);
    assert.equal(mood.type, 'mood');
    assert.equal(mood.valence, 6);
    assert.deepEqual(mood.words, ['专注']);
    assert.deepEqual(mood.factors, ['睡眠']);
    assert.doesNotMatch(dotCodes(), /\(hint\)/);
    assert.ok(openMenu().texts().includes('愉快'));
    assert.match(note('2026-11-18'), /mood: 6\nmood_label: 愉快\n/);
    assert.match(note('2026-11-18'), /愉快 · 专注 · 主要因为睡眠/);
});

test('open today\'s note launches Obsidian on the right file', () => {
    button('打开今天的笔记').click();
    assert.equal(sim.launched.at(-1), `obsidian://open?path=${encodeURIComponent(path.join(VAULT, 'daybook', '2026-11-18.md'))}`);
});

test('the timer keeps running across a screen lock, and survives a restart', () => {
    button('写作').click();
    advance(20);
    ext.disable();
    assert.equal(sim.timers.size, 0);
    clock += 10 * 60000;                             // locked for ten minutes
    ext = make();
    ext.enable();
    assert.equal(ext._session.mode, 'work');
    assert.equal(ext._session.activity, '写作');
    advance(5);
    assert.ok(openMenu().texts().includes('这一段 35 分'));
});

test('work past midnight is split between the two days', () => {
    clock = new Date(2026, 10, 18, 23, 40).getTime();
    sim.fire(15);
    button('写作').click();                          // already running: no-op
    advance(30);                                     // to 00:10
    assert.equal(ext._today.day, '2026-11-19');
    button('停止').click();
    const recs = records().filter(r => r.activity === '写作');
    const last = recs.slice(-2);
    assert.deepEqual(last.map(r => r.day), ['2026-11-18', '2026-11-19']);
    assert.match(note('2026-11-19'), /\| 00:00 \| 00:10 \| 工作 \| 写作 \| 10 分 \|/);
});

test('a timer left running overnight is stopped at the moment the machine went to sleep', () => {
    clock = new Date(2026, 10, 19, 9, 0).getTime();
    button('实验').click();
    advance(30);
    ext.disable();
    clock += 10 * 3600000;                            // closed the lid for the night
    ext = make();
    ext.enable();
    assert.equal(ext._session.mode, 'off');
    const last = records().at(-1);
    assert.equal(last.activity, '实验');
    assert.equal((Date.parse(last.end) - Date.parse(last.start)) / 60000, 30);
    ext.disable();
});
