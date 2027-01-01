// Stand-ins for the GNOME APIs the extension uses. They imitate behaviour
// only as far as the extension's own logic needs, so the extension can be
// driven end to end in node. They prove nothing about the real APIs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

export const sim = {
    home: os.tmpdir(), dataDir: '', configDir: '',
    timers: new Map(), nextTimer: 1, idle: [],
    panel: {}, notifications: [], launched: [], dialogs: [],
    fire(seconds) {
        for (const t of [...this.timers.values()])
            if (t.seconds === seconds) t.fn();
    },
    /** Run millisecond timers (animations) for `ms` of simulated time, in 16 ms frames. */
    runMs(ms, advanceClock) {
        for (let t = 0; t < ms; t += 16) {
            advanceClock(16);
            for (const [id, timer] of [...this.timers.entries()]) {
                if (timer.ms === undefined) continue;
                timer.elapsed = (timer.elapsed ?? 0) + 16;
                if (timer.elapsed >= timer.ms) {
                    timer.elapsed = 0;
                    if (timer.fn() !== true) this.timers.delete(id);
                }
            }
        }
    },
    animations: true,
    flushIdle() {
        while (this.idle.length) this.idle.shift()();
    },
};

// ---- GLib / Gio on the real file system
export const GLib = {
    PRIORITY_DEFAULT: 0, SOURCE_CONTINUE: true, SOURCE_REMOVE: false,
    get_user_data_dir: () => sim.dataDir,
    get_user_config_dir: () => sim.configDir,
    get_home_dir: () => sim.home,
    get_host_name: () => 'sim-host',
    build_filenamev: parts => path.join(...parts),
    path_get_dirname: p => path.dirname(p),
    mkdir_with_parents: p => (fs.mkdirSync(p, {recursive: true}), 0),
    uuid_string_random: () => randomUUID(),
    timeout_add_seconds(_p, seconds, fn) {
        const id = sim.nextTimer++;
        sim.timers.set(id, {seconds, fn});
        return id;
    },
    idle_add(_p, fn) { sim.idle.push(fn); return 0; },
    PRIORITY_LOW: 300,
    timeout_add(_p, ms, fn) {
        const id = sim.nextTimer++;
        sim.timers.set(id, {ms, fn});
        return id;
    },
    Source: {remove: id => sim.timers.delete(id)},
};

class File {
    constructor(p) { this.p = p; }
    load_contents() { return [true, new Uint8Array(fs.readFileSync(this.p))]; }
    replace_contents(bytes) { fs.writeFileSync(this.p, bytes); return [true, null]; }
    append_to() {
        const p = this.p;
        return {write_all: b => (fs.appendFileSync(p, b), [true, b.length]), close: () => true};
    }
    enumerate_children() {
        const items = fs.readdirSync(this.p, {withFileTypes: true});
        return {
            next_file: () => {
                const d = items.shift();
                return d ? {get_name: () => d.name, get_file_type: () => (d.isDirectory() ? 2 : 1)} : null;
            },
            close: () => true,
        };
    }
    get_uri() { return `file://${this.p}`; }
}
export const Gio = {
    File: {new_for_path: p => new File(p)},
    FileCreateFlags: {NONE: 0, REPLACE_DESTINATION: 2},
    FileQueryInfoFlags: {NONE: 0},
    FileType: {DIRECTORY: 2},
    AppInfo: {launch_default_for_uri: uri => sim.launched.push(uri)},
};

// ---- actors
export class Actor {
    constructor(...args) {
        this.children = [];
        this.handlers = {};
        this.classes = new Set();
        this.visible = true;
        this._init(...args);
    }
    _init(props = {}) {
        const {style_class: sc, ...rest} = props ?? {};
        Object.assign(this, rest);
        for (const c of String(sc ?? '').split(/\s+/).filter(Boolean)) this.classes.add(c);
    }
    connect(sig, fn) { (this.handlers[sig] ??= []).push(fn); return 1; }
    emit(sig, ...args) { for (const fn of this.handlers[sig] ?? []) fn(this, ...args); }
    add_child(c) { this.children.push(c); c.parent = this; }
    set_child(c) { this.children = [c]; c.parent = this; }
    destroy_all_children() { for (const c of this.children) c.destroy(); this.children = []; }
    destroy() { if (!this.destroyed) { this.destroyed = true; this.emit('destroy'); } }
    add_style_class_name(c) { this.classes.add(c); }
    remove_style_class_name(c) { this.classes.delete(c); }
    show() { this.visible = true; }
    set_size(w, h) { this.width = w; this.height = h; }
    queue_repaint() { this.emit('repaint'); }
    grab_key_focus() { this.focused = true; }
    get_stage() { return {}; }
    set_pivot_point(x, y) { this.pivot = [x, y]; }
    /** Like Clutter's ease(): jumps to the end values and calls onComplete. */
    ease(params) {
        const {duration, mode, repeatCount, autoReverse, onComplete, ...props} = params;
        this.eased = (this.eased ?? []).concat([params]);
        Object.assign(this, props);
        onComplete?.();
    }
    get_context() {
        const calls = [];
        return new Proxy({}, {get: (_o, k) => (k === 'calls' ? calls : (...a) => calls.push([k, ...a]))});
    }
    get_surface_size() { return [(this.width ?? 10) * 2, (this.height ?? 10) * 2]; }
    /** Every descendant, depth first. */
    *all() { for (const c of this.children) { yield c; yield* c.all(); } }
    find(pred) { for (const a of this.all()) if (pred(a)) return a; return null; }
    texts() { return [...this.all()].filter(a => a.visible !== false).map(a => a.text ?? a.label).filter(t => typeof t === 'string'); }
}
class Entry extends Actor {
    _init(props) {
        super._init(props);
        this.text = '';
        const self = this;
        this.clutter_text = {handlers: [], connect(_s, fn) { this.handlers.push(fn); }, activate() { for (const f of this.handlers) f(self); }};
    }
    get_text() { return this.text; }
}
class Button extends Actor {
    click(mouse = 1) { this.emit('clicked', mouse); }
}

export const St = {
    Widget: Actor, BoxLayout: Actor, Label: Actor, DrawingArea: Actor, Bin: Actor, Button, Entry,
    ButtonMask: {ONE: 1, TWO: 2, THREE: 4},
    Settings: {get: () => ({enable_animations: sim.animations})},
};
export const Clutter = {
    ActorAlign: {FILL: 0, START: 1, CENTER: 2, END: 3},
    Orientation: {HORIZONTAL: 0, VERTICAL: 1},
    FlowLayout: class { constructor(p) { Object.assign(this, p); } },
    BUTTON_PRIMARY: 1, BUTTON_SECONDARY: 3, KEY_Escape: 65307,
    AnimationMode: {EASE_OUT_QUAD: 5, EASE_IN_QUAD: 4, EASE_IN_OUT_SINE: 17},
};
export const GObject = {registerClass: cls => cls};

// ---- shell UI
class Menu {
    constructor() { this.items = []; this.handlers = []; this.actor = new Actor(); this.isOpen = false; }
    connect(_s, fn) { this.handlers.push(fn); }
    removeAll() { for (const i of this.items) i.destroy(); this.items = []; }
    addMenuItem(i) { this.items.push(i); }
    open() {
        if (!this.items.length) return false;
        this.isOpen = true;
        for (const fn of this.handlers) fn(this, true);
        return true;
    }
    close() { this.isOpen = false; }
    find(pred) { for (const i of this.items) { if (pred(i)) return i; const f = i.find(pred); if (f) return f; } return null; }
    texts() { return this.items.flatMap(i => i.texts()); }
}
export class PopupBaseMenuItem extends Actor {
    _init(props) {
        super._init(props);
        if (props?.reactive === false) this.classes.add('popup-inactive-menu-item');
    }
}
export {PanelButton as Button};
class PanelButton extends Actor {
    _init() { this.menu = new Menu(); }
}
export class ModalDialog extends Actor {
    _init(params) {
        this.params = params;
        this.contentLayout = new Actor();
        this.buttons = [];
    }
    setButtons(b) { this.buttons = b; }
    open() { this.isOpen = true; sim.dialogs.push(this); return true; }
    close() { this.isOpen = false; this.destroy(); }
    press(label) { this.buttons.find(b => b.label === label).action(); }
}
export class Slider extends Actor {
    _init(value) { this.value = value; }
    setValue(v) { this.value = v; this.emit('notify::value'); }
    drag(values) {
        this.emit('drag-begin');
        for (const v of values) this.setValue(v);
        this.emit('drag-end');
    }
}
export class Source {
    constructor(p) { Object.assign(this, p); this.handlers = []; }
    connect(_s, fn) { this.handlers.push(fn); }
    addNotification(n) { sim.notifications.push(n); }
    destroy() { if (!this.destroyed) { this.destroyed = true; for (const f of this.handlers) f(this); } }
}
export class Notification {
    constructor(p) { Object.assign(this, p); this.actions = []; }
    addAction(label, run) { this.actions.push({label, run}); }
}
export const messageTray = {add(s) { s.added = true; }};
export function notify(title, body) { sim.notifications.push({title, body, actions: [], plain: true}); }
export const panel = {addToStatusArea(uuid, ind) { sim.panel[uuid] = ind; }};
export class Extension {
    constructor(meta) { this.uuid = meta.uuid; this.path = meta.path; }
}
