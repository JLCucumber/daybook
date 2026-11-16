// Reads and writes the data folder described in docs/data-format.md.
// All files are small and local; writes are synchronous so that nothing is
// lost when the extension is disabled (screen lock, logout).

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import {parseSpans, monthOf} from './spans.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function readText(path) {
    try {
        const [, bytes] = Gio.File.new_for_path(path).load_contents(null);
        return decoder.decode(bytes);
    } catch (_e) {
        return null;
    }
}

function writeText(path, text) {
    Gio.File.new_for_path(path).replace_contents(
        encoder.encode(text), null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
}

function appendLine(path, obj) {
    const stream = Gio.File.new_for_path(path).append_to(Gio.FileCreateFlags.NONE, null);
    try {
        stream.write_all(encoder.encode(`${JSON.stringify(obj)}\n`), null);
    } finally {
        stream.close(null);
    }
}

export class Store {
    constructor() {
        this.root = GLib.build_filenamev([GLib.get_user_data_dir(), 'daybook']);
        this.rawDir = GLib.build_filenamev([this.root, 'raw']);
        this.statePath = GLib.build_filenamev([this.root, 'state.json']);
        GLib.mkdir_with_parents(this.rawDir, 0o700);
        this.device = this._ensureDevice();
        this.spanDir = GLib.build_filenamev([this.root, 'devices', this.device.id, 'spans']);
        GLib.mkdir_with_parents(this.spanDir, 0o700);
    }

    /** This device's id: created once, then read from device.json. */
    _ensureDevice() {
        const devices = GLib.build_filenamev([this.root, 'devices']);
        const marker = GLib.build_filenamev([this.root, 'device-id']);
        let id = (readText(marker) ?? '').trim();
        if (!/^[0-9a-f]{8}$/.test(id)) {
            id = GLib.uuid_string_random().replace(/-/g, '').slice(0, 8);
            writeText(marker, `${id}\n`);
        }
        const dir = GLib.build_filenamev([devices, id]);
        GLib.mkdir_with_parents(dir, 0o700);
        const path = GLib.build_filenamev([dir, 'device.json']);
        let device = null;
        try {
            device = JSON.parse(readText(path) ?? 'null');
        } catch (_e) {
            device = null;
        }
        if (!device || device.id !== id) {
            device = {id, name: GLib.get_host_name(), created: new Date().toISOString()};
            writeText(path, `${JSON.stringify(device)}\n`);
        }
        return device;
    }

    appendSpan(record) {
        appendLine(GLib.build_filenamev([this.spanDir, `${monthOf(record)}.jsonl`]), record);
    }

    appendRaw(record) {
        appendLine(GLib.build_filenamev([this.rawDir, `${monthOf(record)}.jsonl`]), record);
    }

    /** This device's spans from the last two days (enough for today's totals). */
    readRecentSpans(now = Date.now()) {
        const months = new Set();
        months.add(new Date(now).toISOString().slice(0, 7));
        months.add(new Date(now - 2 * 86400000).toISOString().slice(0, 7));
        let spans = [];
        for (const month of months)
            spans = spans.concat(parseSpans(readText(GLib.build_filenamev([this.spanDir, `${month}.jsonl`]))));
        return spans.filter(s => s.end > now - 2 * 86400000);
    }

    /** The open spans, refreshed every minute so a crash loses at most that. */
    saveState(state) {
        writeText(this.statePath, `${JSON.stringify(state)}\n`);
    }

    loadState() {
        try {
            return JSON.parse(readText(this.statePath) ?? 'null');
        } catch (_e) {
            return null;
        }
    }

    clearState() {
        try {
            Gio.File.new_for_path(this.statePath).delete(null);
        } catch (_e) {
            // nothing to clear
        }
    }
}
