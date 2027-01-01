// Minimal stand-ins for the GNOME APIs the extension uses. They imitate
// behaviour only as far as the extension's own logic needs; they prove
// nothing about the real APIs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';

export const sim = {
    home: os.homedir(),
    dataDir: path.join(os.tmpdir(), 'daybook-sim-data'),
    timers: new Map(),
    nextTimer: 1,
    window: null,          // {title, wmClass} or null
    idle: 0,               // ms
    configDir: path.join(os.tmpdir(), 'daybook-sim-config'),
    panel: {},
    notifications: [],     // {title, body, actions: [{label, run}], plain}
    /** Run every timer whose interval divides the elapsed seconds. */
    fire(intervalSeconds) {
        for (const t of [...this.timers.values()]) {
            if (t.seconds === intervalSeconds)
                t.fn();
        }
    },
};

export const GLib = {
    PRIORITY_DEFAULT: 0,
    SOURCE_CONTINUE: true,
    get_user_data_dir: () => sim.dataDir,
    get_user_config_dir: () => sim.configDir,
    get_home_dir: () => sim.home,
    get_host_name: () => 'sim-host',
    build_filenamev: parts => path.join(...parts),
    mkdir_with_parents: (p, _mode) => (fs.mkdirSync(p, {recursive: true}), 0),
    uuid_string_random: () => randomUUID(),
    TimeZone: {new_local: () => ({get_identifier: () => 'Europe/London'})},
    timeout_add_seconds(_priority, seconds, fn) {
        const id = sim.nextTimer++;
        sim.timers.set(id, {seconds, fn});
        return id;
    },
    Source: {remove: id => sim.timers.delete(id)},
};

class File {
    constructor(p) { this.p = p; }
    load_contents(_c) { return [true, new Uint8Array(fs.readFileSync(this.p))]; }
    replace_contents(bytes) { fs.writeFileSync(this.p, bytes); return [true, null]; }
    append_to() {
        const p = this.p;
        return {write_all: bytes => (fs.appendFileSync(p, bytes), [true, bytes.length]), close: () => true};
    }
    delete(_c) { fs.unlinkSync(this.p); return true; }
}

export const Gio = {
    File: {new_for_path: p => new File(p)},
    FileCreateFlags: {NONE: 0, REPLACE_DESTINATION: 2},
    SubprocessFlags: {STDOUT_PIPE: 4, STDERR_SILENCE: 128},
    Cancellable: class { cancel() { this.cancelled = true; } },
    Subprocess: {
        new(argv, _flags) {
            return {
                communicate_utf8_async(_stdin, _cancellable, cb) {
                    const r = spawnSync(argv[0], argv.slice(1), {encoding: 'utf8', env: {...process.env, HOME: sim.home}});
                    this._out = r.stdout;
                    cb(this, {});
                },
                communicate_utf8_finish() { return [true, this._out, '']; },
            };
        },
    },
};

export const GObject = {registerClass: cls => cls};
export const Clutter = {ActorAlign: {CENTER: 2, END: 3}};
export const St = {Label: class { constructor(props) { Object.assign(this, props); } }};

class Menu {
    constructor() { this.items = []; this.handlers = []; }
    connect(_signal, fn) { this.handlers.push(fn); return this.handlers.length; }
    removeAll() { this.items = []; }
    addMenuItem(item) { this.items.push(item); }
    /** Like the real PopupMenu: an empty menu refuses to open. */
    open() {
        if (!this.items.length)
            return false;
        for (const fn of this.handlers)
            fn(this, true);
        return true;
    }
    /** Rows as text, e.g. ["Today | 1h 05m", "---", "daybook | 40m"]. */
    rows() { return this.items.map(i => i.separator ? '---' : [i.text, ...i.children.map(c => c.text)].join(' | ')); }
}

export class Button {
    constructor(...args) {
        this.menu = new Menu();
        this.children = [];
        this._init(...args);
    }
    _init() {}
    add_child(c) { this.children.push(c); }
    destroy() { this.destroyed = true; }
}

export class PopupMenuItem {
    constructor(text, params) {
        this.text = text;
        this.params = params;
        this.children = [];
        this.label = {};
        this.styleClasses = new Set(params?.reactive === false ? ['popup-inactive-menu-item'] : []);
    }
    add_child(c) { this.children.push(c); }
    remove_style_class_name(name) { this.styleClasses.delete(name); }
}
export class PopupSeparatorMenuItem { constructor() { this.separator = true; } }

export const panel = {addToStatusArea(uuid, indicator) { sim.panel[uuid] = indicator; }};

// Notifications, in the shape of the GNOME 46 API.
export class Source {
    constructor(props) {
        if (sim.richNotificationsBroken)
            throw new Error('simulated: this GNOME version has a different notification API');
        Object.assign(this, props);
        this.handlers = [];
    }
    connect(_signal, fn) { this.handlers.push(fn); return this.handlers.length; }
    addNotification(n) { sim.notifications.push(n); }
    destroy() { if (!this.destroyed) { this.destroyed = true; for (const fn of this.handlers) fn(this); } }
}
export class Notification {
    constructor(props) { Object.assign(this, props); this.actions = []; }
    addAction(label, run) { this.actions.push({label, run}); }
}
export const messageTray = {add(source) { source.added = true; }};
export function notify(title, body) { sim.notifications.push({title, body, actions: [], plain: true}); }

export class Extension {
    constructor(meta) { this.uuid = meta.uuid; this.path = meta.path; }
}

globalThis.global = {
    display: {
        get focus_window() {
            const w = sim.window;
            return w ? {get_title: () => w.title, get_wm_class: () => w.wmClass} : null;
        },
    },
    backend: {get_core_idle_monitor: () => ({get_idletime: () => sim.idle})},
};
