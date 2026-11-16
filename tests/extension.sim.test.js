// Runs the real extension.js against stand-ins for the GNOME APIs
// (tests/sim). It checks the extension's own logic end to end: recording,
// files on disk, top-bar text, menu rows, lock and crash recovery. It cannot
// show that the real GNOME APIs behave as assumed; that needs a real session.
import {test, before} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execSync} from 'node:child_process';
import {register} from 'node:module';
import {fileURLToPath} from 'node:url';

register('./sim/hooks.js', import.meta.url);
const {sim} = await import('./sim/mocks.js');
const {default: DaybookExtension} = await import('../extension/extension.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const UUID = 'daybook@jlcucumber';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'daybook-sim-'));
sim.home = path.join(tmp, 'home');
sim.dataDir = path.join(tmp, 'data');

// Local noon on a fixed day, so the test never straddles midnight.
const noon = new Date(2026, 10, 14, 12, 0, 0).getTime();
let clock = noon;
Date.now = () => clock;

const ext = new DaybookExtension({uuid: UUID, path: path.join(here, '..', 'extension')});
const label = () => sim.panel[UUID].children[0].text;
const menu = () => {
    assert.equal(sim.panel[UUID].menu.open(), true, 'the menu opens when clicked');
    return sim.panel[UUID].menu.rows();
};
const lines = file => fs.readFileSync(file, 'utf8').trim().split('\n').map(l => JSON.parse(l));
const spanFile = () => {
    const id = fs.readFileSync(path.join(sim.dataDir, 'daybook', 'device-id'), 'utf8').trim();
    return path.join(sim.dataDir, 'daybook', 'devices', id, 'spans', `${new Date(noon).toISOString().slice(0, 7)}.jsonl`);
};
/** Advance time by `seconds`, ticking every 5 s with the given window and idle. */
function work(seconds, window, idleMs = 0) {
    sim.window = window;
    for (let t = 0; t < seconds; t += 5) {
        clock += 5000;
        sim.idle = typeof idleMs === 'function' ? idleMs() : idleMs;
        sim.fire(5);
    }
}
const term = dir => ({title: `u@sim-host: ${dir}`, wmClass: 'Gnome-terminal'});
const code = folder => ({title: `● main.py - ${folder} - Visual Studio Code`, wmClass: 'Code'});
const firefox = {title: 'arXiv.org — Mozilla Firefox', wmClass: 'firefox'};

before(() => {
    const sh = cmd => execSync(cmd, {cwd: sim.home, stdio: 'ignore', shell: '/bin/bash'});
    fs.mkdirSync(sim.home, {recursive: true});
    sh('mkdir -p Projects/daybook code/nav .cache/hidden/x node_modules/pkg');
    sh('git init -q Projects/daybook && git -C Projects/daybook remote add origin git@github.com:JLCucumber/daybook.git');
    sh('git init -q code/nav');
    sh('git init -q .cache/hidden/x && git init -q node_modules/pkg');
});

test('records spans per project and shows them in the top bar and menu', () => {
    sim.window = term('~/Projects/daybook');
    ext.enable();
    assert.equal(ext._repos.length, 2, 'finds the two real repositories and skips hidden and node_modules');
    assert.equal(label(), '0m · daybook');
    assert.deepEqual(menu(), ['Today | 0m', '---', 'Nothing recorded yet today']);

    work(600, term('~/Projects/daybook'));           // 10 min, repository with a remote
    assert.equal(label(), '10m · daybook');
    work(300, code('nav'));                          // 5 min, repository without a remote
    work(120, firefox);                              // 2 min, unassigned
    assert.equal(label(), '17m');

    const rows = menu();
    assert.equal(rows[0], 'Today | 17m');
    assert.deepEqual(rows.slice(2), ['daybook | 10m', 'nav | 5m', 'Unassigned | 1m']);

    const recs = lines(spanFile());
    assert.equal(recs.length, 2, 'two closed spans; the third is still open');
    assert.equal(recs[0].project, 'github.com/jlcucumber/daybook');
    assert.match(recs[1].project, /^local:[0-9a-f]{8}:nav$/);
    assert.deepEqual(Object.keys(recs[0]), ['v', 'start', 'end', 'tz', 'project', 'device']);
    assert.equal(recs[0].tz, 'Europe/London');
    // 10 minutes, plus the 5 s tick in which the switch was noticed
    assert.equal((Date.parse(recs[0].end) - Date.parse(recs[0].start)) / 1000, 605);
});

test('idle time is not counted, and the top bar drops the project name', () => {
    let idle = 0;
    work(600, firefox, () => (idle += 5000));        // no input for 10 minutes
    assert.equal(label(), '17m');
    const recs = lines(spanFile());
    assert.equal(recs.at(-1).project, null);
});

test('locking the screen (disable) saves the open span and clears state', () => {
    work(300, term('~/Projects/daybook/docs'));
    ext.disable();
    assert.equal(sim.timers.size, 0, 'no timers left running');
    assert.equal(fs.existsSync(path.join(sim.dataDir, 'daybook', 'state.json')), false);
    const recs = lines(spanFile());
    assert.equal(recs.at(-1).project, 'github.com/jlcucumber/daybook');
});

test('time away while locked is not counted, and totals survive a restart', () => {
    clock += 3600000;                                // an hour locked
    sim.window = null;
    ext.enable();
    assert.equal(label(), '21m');
    assert.deepEqual(menu().slice(2), ['daybook | 15m', 'nav | 5m', 'Unassigned | 1m']);
});

test('after a crash the open span is recovered from state.json', () => {
    work(120, code('nav'));                          // state.json is written once a minute
    const before = lines(spanFile()).length;
    // crash: the process dies without disable()
    for (const id of [...sim.timers.keys()]) sim.timers.delete(id);
    clock += 600000;
    const fresh = new DaybookExtension({uuid: UUID, path: path.join(here, '..', 'extension')});
    fresh.enable();
    const recs = lines(spanFile());
    assert.equal(recs.length, before + 1);
    assert.match(recs.at(-1).project, /:nav$/);
    assert.ok((Date.parse(recs.at(-1).end) - Date.parse(recs.at(-1).start)) / 1000 >= 60);
    fresh.disable();
});

test('raw window titles are kept locally, outside the synced folder', () => {
    const raw = lines(path.join(sim.dataDir, 'daybook', 'raw', `${new Date(noon).toISOString().slice(0, 7)}.jsonl`));
    assert.ok(raw.some(r => r.app === 'firefox' && r.title.includes('arXiv')));
    assert.deepEqual(Object.keys(raw[0]), ['v', 'start', 'end', 'app', 'title']);
});
