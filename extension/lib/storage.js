// Files: where records, notes, tags and the timer state live.
//
//   <vault>/daybook/YYYY-MM-DD.md                 the day note (generated)
//   <vault>/daybook/_data/<device>/YYYY-MM.jsonl  this device's records (append-only)
//   <vault>/daybook/_data/<device>/device.json    which machine that is
//   <vault>/daybook/_data/tags.json               the activity tags
//   ~/.local/share/daybook/device-id              this machine's id (local)
//   ~/.local/share/daybook/timer.json             the running timer (local)
//   ~/.config/daybook/config.json                 optional settings (local)
//
// Each device writes only into its own _data folder, so syncing the vault
// between machines never produces a conflict in the records.

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import {parseRecords, pickVault, monthOf, DEFAULT_TAGS, cleanTag} from './records.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const path = (...parts) => GLib.build_filenamev(parts);

function readText(p) {
    try {
        const [, bytes] = Gio.File.new_for_path(p).load_contents(null);
        return decoder.decode(bytes);
    } catch (_e) {
        return null;
    }
}

function readJson(p) {
    try {
        return JSON.parse(readText(p) ?? 'null');
    } catch (_e) {
        return null;
    }
}

function writeText(p, text) {
    GLib.mkdir_with_parents(GLib.path_get_dirname(p), 0o755);
    Gio.File.new_for_path(p).replace_contents(encoder.encode(text), null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
}

function appendLine(p, obj) {
    GLib.mkdir_with_parents(GLib.path_get_dirname(p), 0o755);
    const stream = Gio.File.new_for_path(p).append_to(Gio.FileCreateFlags.NONE, null);
    try {
        stream.write_all(encoder.encode(`${JSON.stringify(obj)}\n`), null);
    } finally {
        stream.close(null);
    }
}

function listDirs(p) {
    const out = [];
    try {
        const en = Gio.File.new_for_path(p).enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NONE, null);
        let info;
        while ((info = en.next_file(null)) !== null) {
            if (info.get_file_type() === Gio.FileType.DIRECTORY)
                out.push(info.get_name());
        }
        en.close(null);
    } catch (_e) {
        // folder not there yet
    }
    return out;
}

export function readConfig() {
    return readJson(path(GLib.get_user_config_dir(), 'daybook', 'config.json')) ?? {};
}

/** The Obsidian vault: from config.vault, else the one Obsidian has open or used last. */
function findVault(config) {
    if (typeof config.vault === 'string' && config.vault.trim()) {
        let v = config.vault.trim();
        if (v.startsWith('~/'))
            v = path(GLib.get_home_dir(), v.slice(2));
        return v;
    }
    const home = GLib.get_home_dir();
    return pickVault([
        path(GLib.get_user_config_dir(), 'obsidian', 'obsidian.json'),
        path(home, '.var', 'app', 'md.obsidian.Obsidian', 'config', 'obsidian', 'obsidian.json'),
        path(home, 'snap', 'obsidian', 'current', '.config', 'obsidian', 'obsidian.json'),
    ].map(readText));
}

export class Storage {
    constructor(config) {
        this.local = path(GLib.get_user_data_dir(), 'daybook');
        GLib.mkdir_with_parents(this.local, 0o700);
        this.vault = findVault(config);
        // Without a vault, everything stays in the local folder.
        this.base = this.vault ? path(this.vault, 'daybook') : path(this.local, 'notes');
        this.dataDir = path(this.base, '_data');
        this.deviceId = this._deviceId();
        this.deviceDir = path(this.dataDir, this.deviceId);
        GLib.mkdir_with_parents(this.deviceDir, 0o755);
        const devicePath = path(this.deviceDir, 'device.json');
        if (!readJson(devicePath))
            writeText(devicePath, `${JSON.stringify({id: this.deviceId, name: GLib.get_host_name()})}\n`);
    }

    _deviceId() {
        const marker = path(this.local, 'device-id');
        let id = (readText(marker) ?? '').trim();
        if (!/^[0-9a-f]{8}$/.test(id)) {
            id = GLib.uuid_string_random().replace(/-/g, '').slice(0, 8);
            writeText(marker, `${id}\n`);
        }
        return id;
    }

    append(record) {
        appendLine(path(this.deviceDir, `${monthOf(record)}.jsonl`), record);
    }

    /** Records of every device for one month (YYYY-MM). */
    readMonth(month) {
        let out = [];
        for (const dev of listDirs(this.dataDir))
            out = out.concat(parseRecords(readText(path(this.dataDir, dev, `${month}.jsonl`))));
        return out;
    }

    deviceNames() {
        const names = new Map();
        for (const dev of listDirs(this.dataDir)) {
            const d = readJson(path(this.dataDir, dev, 'device.json'));
            names.set(dev, d?.name ?? dev);
        }
        return names;
    }

    notePath(day) {
        return path(this.base, `${day}.md`);
    }

    /** Write the day note only if it changed, so sync tools see no needless edits. */
    writeNote(day, text) {
        const p = this.notePath(day);
        if (readText(p) !== text)
            writeText(p, text);
        return p;
    }

    readTags() {
        const t = readJson(path(this.dataDir, 'tags.json'));
        if (Array.isArray(t)) {
            const clean = [...new Set(t.map(cleanTag).filter(Boolean))];
            if (clean.length)
                return clean;
        }
        return [...DEFAULT_TAGS];
    }

    writeTags(tags) {
        writeText(path(this.dataDir, 'tags.json'), `${JSON.stringify(tags, null, 2)}\n`);
    }

    readTimer() {
        return readJson(path(this.local, 'timer.json'));
    }

    writeTimer(state) {
        writeText(path(this.local, 'timer.json'), `${JSON.stringify(state)}\n`);
    }
}
