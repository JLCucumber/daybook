// daybook: top-bar indicator and recorder.
// Every few seconds: look at the focused window, work out which git project
// it belongs to, and extend or close the current span of active time.

import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import Clutter from 'gi://Clutter';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {parseScan, resolveRepo, projectId, displayName} from './lib/project.js';
import {SpanTracker, spanRecord, rawRecord, totals, formatDuration} from './lib/spans.js';
import {Store} from './lib/store.js';

const TICK_SECONDS = 5;
const SAVE_EVERY_TICKS = 12;            // state.json once a minute
const RESCAN_SECONDS = 6 * 3600;        // look for new repositories
const RESCAN_MIN_GAP_MS = 10 * 60000;   // at most one extra scan per 10 minutes

const Indicator = GObject.registerClass(
class DaybookIndicator extends PanelMenu.Button {
    _init() {
        super._init(0.0, 'daybook');
        this._label = new St.Label({text: 'daybook', y_align: Clutter.ActorAlign.CENTER});
        this.add_child(this._label);
    }

    setText(text) {
        if (this._label.text !== text)
            this._label.text = text;
    }
});

export default class DaybookExtension extends Extension {
    enable() {
        this._enabled = true;
        this._home = GLib.get_home_dir();
        this._tz = GLib.TimeZone.new_local().get_identifier();
        this._repos = [];
        this._seenUnknown = new Set();
        this._lastScan = 0;
        this._ticks = 0;
        this._spans = new SpanTracker();
        this._raw = new SpanTracker();
        this._recent = [];

        try {
            this._store = new Store();
            this._recover();
            this._recent = this._store.readRecentSpans();
        } catch (e) {
            console.error(`daybook: cannot open the data folder: ${e}`);
            this._store = null;
        }

        this._indicator = new Indicator();
        this._indicator.menu.connect('open-state-changed', (_menu, open) => {
            if (open)
                this._fillMenu();
        });
        Main.panel.addToStatusArea(this.uuid, this._indicator);
        // GNOME refuses to open an empty menu, so it must have rows before
        // the first click; they are refreshed each time it opens.
        this._fillMenu();

        this._cancellable = new Gio.Cancellable();
        this._scan();
        this._scanId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, RESCAN_SECONDS, () => {
            this._scan();
            return GLib.SOURCE_CONTINUE;
        });
        this._tickId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TICK_SECONDS, () => {
            this._tick();
            return GLib.SOURCE_CONTINUE;
        });
        this._tick();
    }

    disable() {
        // Also runs when the screen locks: close the open spans so that
        // locked time is never counted.
        this._enabled = false;
        if (this._tickId) {
            GLib.Source.remove(this._tickId);
            this._tickId = null;
        }
        if (this._scanId) {
            GLib.Source.remove(this._scanId);
            this._scanId = null;
        }
        this._cancellable?.cancel();
        this._cancellable = null;

        try {
            this._write(this._spans?.flush(), this._raw?.flush());
            this._store?.clearState();
        } catch (e) {
            console.error(`daybook: could not save on disable: ${e}`);
        }

        this._indicator?.destroy();
        this._indicator = null;
        this._store = null;
        this._spans = null;
        this._raw = null;
        this._recent = null;
        this._repos = null;
        this._seenUnknown = null;
    }

    /** After a crash: the spans that were open are closed at their last refresh. */
    _recover() {
        const state = this._store.loadState();
        if (!state)
            return;
        if (state.span)
            this._store.appendSpan(spanRecord(state.span, state.tz ?? this._tz, this._store.device.id));
        if (state.raw)
            this._store.appendRaw(rawRecord(state.raw));
        this._store.clearState();
    }

    _write(span, raw) {
        if (!this._store)
            return;
        if (span) {
            this._store.appendSpan(spanRecord(span, this._tz, this._store.device.id));
            this._recent.push(span);
        }
        if (raw)
            this._store.appendRaw(rawRecord(raw));
    }

    _saveState() {
        this._store?.saveState({tz: this._tz, span: this._spans.snapshot(), raw: this._raw.snapshot()});
    }

    _tick() {
        try {
            const now = Date.now();
            const win = global.display.focus_window;
            const title = win?.get_title() ?? '';
            const app = win?.get_wm_class() ?? '';
            const idle = global.backend.get_core_idle_monitor().get_idletime();

            const found = win ? resolveRepo(title, app, this._repos, this._home) : {repo: null, unknownPath: null};
            const project = found.repo ? projectId(found.repo, this._store?.device.id ?? 'unknown') : null;

            const closedSpans = this._spans.tick(now, project, idle);
            const closedRaw = this._raw.tick(now, `${app}\u0000${title}`, idle);
            for (const s of closedSpans)
                this._write(s, null);
            for (const r of closedRaw)
                this._write(null, r);

            this._ticks++;
            if (closedSpans.length || closedRaw.length || this._ticks % SAVE_EVERY_TICKS === 0)
                this._saveState();

            // A terminal sitting in a folder we do not know: maybe a new repository.
            if (found.unknownPath && !this._seenUnknown.has(found.unknownPath)) {
                this._seenUnknown.add(found.unknownPath);
                if (now - this._lastScan > RESCAN_MIN_GAP_MS)
                    this._scan();
            }

            const today = this._today(now);
            const current = this._spans.active ? project : null;
            this._indicator.setText(current
                ? `${formatDuration(today.total)} · ${displayName(current)}`
                : formatDuration(today.total));
        } catch (e) {
            console.error(`daybook: tick failed: ${e}\n${e.stack ?? ''}`);
        }
    }

    /** Today's totals, in local time, including the span still open. */
    _today(now) {
        const start = new Date(now);
        start.setHours(0, 0, 0, 0);
        const from = start.getTime();
        const to = new Date(from);
        to.setDate(to.getDate() + 1);
        if (this._recent.length && this._recent[0].end < from - 2 * 86400000)
            this._recent = this._recent.filter(s => s.end >= from);
        const open = this._spans.snapshot();
        return totals(open ? this._recent.concat([open]) : this._recent, from, to.getTime());
    }

    _fillMenu() {
        const menu = this._indicator.menu;
        menu.removeAll();
        const today = this._today(Date.now());

        const row = (name, time) => {
            const item = new PopupMenu.PopupMenuItem(name, {reactive: false});
            item.add_child(new St.Label({
                text: time,
                x_expand: true,
                x_align: Clutter.ActorAlign.END,
                y_align: Clutter.ActorAlign.CENTER,
            }));
            menu.addMenuItem(item);
        };

        row('Today', formatDuration(today.total));
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const projects = [...today.byKey.entries()].sort((a, b) => b[1] - a[1]);
        if (!projects.length) {
            menu.addMenuItem(new PopupMenu.PopupMenuItem('Nothing recorded yet today', {reactive: false}));
            return;
        }
        for (const [id, ms] of projects)
            row(displayName(id), formatDuration(ms));
    }

    /** List git repositories under home, in a separate process so the desktop never stalls. */
    _scan() {
        if (this._scanning || !this._enabled)
            return;
        this._scanning = true;
        this._lastScan = Date.now();
        try {
            const script = GLib.build_filenamev([this.path, 'tools', 'scan-repos.sh']);
            const proc = Gio.Subprocess.new(['bash', script],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
            proc.communicate_utf8_async(null, this._cancellable, (p, result) => {
                this._scanning = false;
                try {
                    const [, stdout] = p.communicate_utf8_finish(result);
                    if (this._enabled)
                        this._repos = parseScan(stdout);
                } catch (e) {
                    if (this._enabled)
                        console.error(`daybook: repository scan failed: ${e}`);
                }
            });
        } catch (e) {
            this._scanning = false;
            console.error(`daybook: cannot start repository scan: ${e}`);
        }
    }
}
