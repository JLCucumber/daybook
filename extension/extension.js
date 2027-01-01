// daybook: a manual work / rest timer in the top bar.
// You choose what you are doing; nothing watches your windows or input.
// Records and a daily note go into your Obsidian vault.

import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import Clutter from 'gi://Clutter';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import {Session, sessionOptions} from './lib/session.js';
import {
    localDay, dayStart, splitAtMidnight, segmentRecord, moodRecord, segmentsOf, moodOf,
    summarise, renderDay, formatDuration, cleanTag, VALENCE,
} from './lib/records.js';
import {dayDots} from './lib/dots.js';
import {dotsSize, drawDots, breath} from './lib/draw.js';
import {Storage, readConfig} from './lib/storage.js';
import {chipWidth, wrapRows} from './lib/layout.js';
import {MoodDialog} from './lib/moodDialog.js';

const TICK_SECONDS = 15;
const SAVE_EVERY_TICKS = 4;          // timer.json about once a minute
const RELOAD_EVERY_TICKS = 40;       // re-read other devices' records every 10 minutes
const EVENING_HOUR = 20;             // after this, show the ring if today's mood is not recorded
const BREATH_FRAME_MS = 100;         // the dot being filled breathes while working

const Indicator = GObject.registerClass(
class DaybookIndicator extends PanelMenu.Button {
    _init(ext) {
        super._init(0.0, 'daybook');
        this._ext = ext;
        this.menu.actor.add_style_class_name('daybook-menu');
        this._view = {dots: {am: [], pm: []}, dimmed: true, hint: false};
        this._area = new St.DrawingArea({y_align: Clutter.ActorAlign.CENTER, style_class: 'daybook-dots'});
        this._area.connect('repaint', area => {
            const cr = area.get_context();
            const [lw] = dotsSize(this._view.dots, this._view.hint);
            const [w] = area.get_surface_size();
            cr.scale(w / lw, w / lw);
            drawDots(cr, this._view.dots, this._view);
            cr.$dispose();
        });
        this.add_child(this._area);
        this.accessible_name = 'daybook';
    }

    show(view) {
        this._view = {...view, pulse: this._view.pulse ?? null};
        const [w, h] = dotsSize(view.dots, view.hint);
        this._area.set_size(w, h);
        this._area.queue_repaint();
    }

    /** Brightness of the last dot in a row, for breathing; null stops it. */
    pulse(pulse) {
        this._view.pulse = pulse;
        this._area.queue_repaint();
    }
});

export default class DaybookExtension extends Extension {
    enable() {
        this._enabled = true;
        this._ticks = 0;
        const config = readConfig();
        this._options = sessionOptions(config);
        this._storage = new Storage(config);
        this._tags = this._storage.readTags();
        this._session = new Session(this._options, this._storage.readTimer());
        this._loadToday(Date.now());

        // A timer left running while the machine was off for a long time.
        const closed = this._session.resume(Date.now());
        if (closed)
            this._record(closed);
        this._saveTimer();

        this._indicator = new Indicator(this);
        this._indicator.menu.connect('open-state-changed', (_menu, open) => {
            if (open)
                this._buildMenu();
            else
                this._adding = false;
        });
        Main.panel.addToStatusArea(this.uuid, this._indicator);
        // GNOME will not open an empty menu.
        this._buildMenu();

        this._tickId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TICK_SECONDS, () => {
            this._tick();
            return GLib.SOURCE_CONTINUE;
        });
        this._refresh();
    }

    disable() {
        // Runs on screen lock too. The timer keeps running across a lock;
        // only its state is saved.
        this._enabled = false;
        if (this._tickId) {
            GLib.Source.remove(this._tickId);
            this._tickId = null;
        }
        this._stopBreathing();
        try {
            this._saveTimer();
        } catch (e) {
            console.error(`daybook: could not save the timer: ${e}`);
        }
        this._dialog?.close();
        this._dialog = null;
        this._notificationSource?.destroy();
        this._notificationSource = null;
        this._indicator?.destroy();
        this._indicator = null;
        this._session = null;
        this._storage = null;
        this._today = null;
    }

    // ---- data

    _loadToday(now) {
        const day = localDay(now);
        try {
            this._today = {day, records: this._storage.readMonth(day.slice(0, 7)).filter(r => r.day === day)};
        } catch (e) {
            console.error(`daybook: could not read records: ${e}`);
            this._today = {day, records: []};
        }
    }

    _saveTimer() {
        this._storage?.writeTimer(this._session.state);
    }

    /** Write a finished segment (split at midnight) and refresh the notes of the days it touches. */
    _record(segment) {
        if (!segment)
            return;
        const days = new Set();
        for (const piece of splitAtMidnight(segment)) {
            const rec = segmentRecord(piece, this._storage.deviceId);
            try {
                this._storage.append(rec);
            } catch (e) {
                console.error(`daybook: could not write a record: ${e}`);
                continue;
            }
            if (this._today && rec.day === this._today.day)
                this._today.records.push(rec);
            days.add(rec.day);
        }
        for (const day of days)
            this._writeNote(day);
    }

    _writeNote(day) {
        try {
            const records = this._storage.readMonth(day.slice(0, 7));
            return this._storage.writeNote(day, renderDay(summarise(records, day), this._storage.deviceNames()));
        } catch (e) {
            console.error(`daybook: could not write the note for ${day}: ${e}`);
            return null;
        }
    }

    // ---- actions

    _startWork(activity) {
        this._record(this._session.startWork(Date.now(), activity));
        this._afterChange();
    }

    _toggleRest() {
        const now = Date.now();
        if (this._session.mode === 'rest')
            this._record(this._session.startWork(now, this._session.lastActivity ?? this._tags[0] ?? null));
        else
            this._record(this._session.startRest(now));
        this._afterChange();
    }

    _stop() {
        this._record(this._session.stop(Date.now()));
        this._afterChange();
    }

    _afterChange() {
        this._saveTimer();
        this._refresh();
        this._indicator?.menu.close();
    }

    _addTag(text) {
        const tag = cleanTag(text);
        if (tag && !this._tags.includes(tag)) {
            this._tags = this._tags.concat([tag]);
            this._storage.writeTags(this._tags);
        }
    }

    _removeTag(tag) {
        if (this._tags.length <= 1)
            return;
        this._tags = this._tags.filter(t => t !== tag);
        this._storage.writeTags(this._tags);
    }

    _openMood() {
        this._indicator?.menu.close();
        if (this._dialog)
            return;
        const now = Date.now();
        this._dialog = new MoodDialog(moodOf(this._today.records, localDay(now)), mood => {
            const rec = moodRecord({at: Date.now(), ...mood}, this._storage.deviceId);
            this._storage.append(rec);
            if (rec.day === this._today.day)
                this._today.records.push(rec);
            this._writeNote(rec.day);
            this._refresh();
        });
        this._dialog.connect('destroy', () => {
            this._dialog = null;
        });
        this._dialog.open();
    }

    _openNote() {
        this._indicator?.menu.close();
        const day = localDay(Date.now());
        const file = this._writeNote(day) ?? this._storage.notePath(day);
        const uris = [];
        if (this._storage.vault)
            uris.push(`obsidian://open?path=${encodeURIComponent(file)}`);
        uris.push(Gio.File.new_for_path(file).get_uri());
        for (const uri of uris) {
            try {
                Gio.AppInfo.launch_default_for_uri(uri, null);
                return;
            } catch (e) {
                console.error(`daybook: could not open ${uri}: ${e}`);
            }
        }
    }

    // ---- regular work

    _tick() {
        try {
            const now = Date.now();
            const result = this._session.tick(now);
            if (result.closed)
                this._record(result.closed);
            if (result.due)
                this._remind(now - this._session.runStart);

            this._ticks++;
            if (localDay(now) !== this._today.day || this._ticks % RELOAD_EVERY_TICKS === 0)
                this._loadToday(now);
            if (result.closed || this._ticks % SAVE_EVERY_TICKS === 0)
                this._saveTimer();
            this._refresh();
        } catch (e) {
            console.error(`daybook: tick failed: ${e}\n${e.stack ?? ''}`);
        }
    }

    /** Redraw the dots from today's records plus the segment still running. */
    _refresh() {
        if (!this._indicator)
            return;
        const now = Date.now();
        const from = dayStart(now);
        const segments = segmentsOf(this._today.records, this._today.day);
        const open = this._session.snapshot(now);
        if (open && open.end > from)
            segments.push({...open, start: Math.max(open.start, from)});
        const noon = new Date(from);
        noon.setHours(12);
        const hint = new Date(now).getHours() >= EVENING_HOUR && !moodOf(this._today.records, this._today.day);
        this._indicator.show({dots: dayDots(segments, noon.getTime()), dimmed: this._session.mode === 'off', hint});
        if (this._session.mode === 'work')
            this._startBreathing(now < noon.getTime() ? 0 : 1);
        else
            this._stopBreathing();
    }

    _startBreathing(row) {
        this._breathRow = row;
        if (this._breathId || !St.Settings.get().enable_animations)
            return;
        this._breathId = GLib.timeout_add(GLib.PRIORITY_LOW, BREATH_FRAME_MS, () => {
            this._indicator?.pulse({row: this._breathRow, alpha: breath(Date.now())});
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopBreathing() {
        if (this._breathId) {
            GLib.Source.remove(this._breathId);
            this._breathId = null;
        }
        this._indicator?.pulse(null);
    }

    // ---- menu

    _buildMenu() {
        const menu = this._indicator.menu;
        menu.removeAll();
        const now = Date.now();
        const s = this._session;

        const item = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false, style_class: 'daybook-menu-item'});
        // Content is for using, not greyed-out text.
        item.remove_style_class_name('popup-inactive-menu-item');
        const box = new St.BoxLayout({vertical: true, x_expand: true, style_class: 'daybook-menu-box'});
        item.add_child(box);
        menu.addMenuItem(item);

        // Status
        const head = new St.BoxLayout({style_class: 'daybook-head'});
        let title, detail;
        if (s.mode === 'work') {
            title = s.activity ?? '工作中';
            detail = `这一段 ${formatDuration(s.elapsed(now))}`;
        } else if (s.mode === 'rest') {
            title = '休息中';
            detail = `已休息 ${formatDuration(s.elapsed(now))}`;
        } else {
            title = '未计时';
            const work = summarise(this._today.records, this._today.day).work;
            detail = work ? `今天工作 ${formatDuration(work)}` : '点一个标签开始';
        }
        head.add_child(new St.Label({text: title, style_class: 'daybook-title', x_expand: true, y_align: Clutter.ActorAlign.END}));
        head.add_child(new St.Label({text: detail, style_class: 'daybook-muted', y_align: Clutter.ActorAlign.END}));
        box.add_child(head);

        // Tags, wrapped into rows by hand (Clutter.FlowLayout showed nothing here).
        const chips = [];
        for (const tag of this._tags) {
            const on = s.mode === 'work' && s.activity === tag;
            const button = new St.Button({
                label: tag, style_class: on ? 'daybook-chip daybook-chip-on' : 'daybook-chip',
                can_focus: true, accessible_name: on ? `${tag}（进行中）` : tag,
                button_mask: St.ButtonMask.ONE | St.ButtonMask.THREE,
            });
            button.connect('clicked', (_b, mouseButton) => {
                if (mouseButton === Clutter.BUTTON_SECONDARY) {
                    this._removeTag(tag);
                    this._buildLater();
                } else {
                    this._startWork(tag);
                }
            });
            chips.push({actor: button, width: chipWidth(tag)});
        }
        const entry = new St.Entry({style_class: 'daybook-entry', hint_text: '新标签', can_focus: true, visible: this._adding === true});
        entry.clutter_text.connect('activate', () => {
            this._adding = false;
            this._addTag(entry.get_text());
            this._buildLater();
        });
        const add = new St.Button({
            label: this._adding ? '✓' : '+', style_class: 'daybook-chip daybook-add', can_focus: true,
            accessible_name: this._adding ? '保存新标签' : '添加标签',
        });
        add.connect('clicked', () => {
            if (this._adding)
                this._addTag(entry.get_text());
            this._adding = !this._adding;
            this._buildLater();
        });
        if (this._adding)
            chips.push({actor: entry, width: 96});
        chips.push({actor: add, width: chipWidth('+')});
        const tags = new St.BoxLayout({vertical: true, style_class: 'daybook-chips'});
        for (const row of wrapRows(chips.map(c => c.width), 300)) {
            const line = new St.BoxLayout({style_class: 'daybook-chip-row'});
            for (const i of row)
                line.add_child(chips[i].actor);
            tags.add_child(line);
        }
        box.add_child(tags);
        if (this._adding)
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                if (!entry.is_finalized?.() && entry.get_stage())
                    entry.grab_key_focus();
                return GLib.SOURCE_REMOVE;
            });
        box.add_child(new St.Label({text: '点标签开始或切换 · 右键标签可删除', style_class: 'daybook-hint'}));

        // Rest / stop
        const row = new St.BoxLayout({style_class: 'daybook-actions'});
        const rest = new St.Button({
            label: s.mode === 'rest' ? '继续工作' : '休息',
            style_class: s.mode === 'rest' ? 'daybook-button daybook-continue' : 'daybook-button daybook-rest',
            x_expand: true, can_focus: true,
        });
        rest.connect('clicked', () => this._toggleRest());
        const stop = new St.Button({label: '停止', style_class: 'daybook-button daybook-stop', x_expand: true, can_focus: true, reactive: s.mode !== 'off'});
        stop.connect('clicked', () => this._stop());
        row.add_child(rest);
        row.add_child(stop);
        box.add_child(row);

        // Links
        const links = new St.BoxLayout({vertical: true, style_class: 'daybook-links'});
        const mood = moodOf(this._today.records, this._today.day);
        const moodLink = new St.Button({style_class: 'daybook-link', x_expand: true, can_focus: true});
        const moodRow = new St.BoxLayout({x_expand: true});
        moodRow.add_child(new St.Label({text: '今天感觉如何？', x_expand: true}));
        moodRow.add_child(new St.Label({text: mood ? VALENCE[mood.valence] : '还没记', style_class: 'daybook-muted'}));
        moodLink.set_child(moodRow);
        moodLink.connect('clicked', () => this._openMood());
        links.add_child(moodLink);
        const noteLink = new St.Button({style_class: 'daybook-link', x_expand: true, can_focus: true});
        noteLink.set_child(new St.Label({text: this._storage.vault ? '打开今天的笔记' : '打开今天的笔记（未找到 Obsidian 库）', x_expand: true}));
        noteLink.connect('clicked', () => this._openNote());
        links.add_child(noteLink);
        box.add_child(links);
    }

    /** Rebuild the menu after the current click has been handled. */
    _buildLater() {
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            if (this._enabled && this._indicator)
                this._buildMenu();
            return GLib.SOURCE_REMOVE;
        });
    }

    // ---- rest reminder

    _remind(worked) {
        const title = '该休息一下了';
        const body = `已经连续工作 ${formatDuration(worked)}。`;
        try {
            this._notificationSource?.destroy();
            const source = new MessageTray.Source({title: 'daybook', iconName: 'preferences-system-time-symbolic'});
            source.connect('destroy', () => {
                if (this._notificationSource === source)
                    this._notificationSource = null;
            });
            Main.messageTray.add(source);
            const notification = new MessageTray.Notification({source, title, body, isTransient: true});
            notification.addAction('开始休息', () => {
                if (this._session?.mode === 'work')
                    this._toggleRest();
            });
            notification.addAction(`${Math.round(this._options.snoozeMinutes)} 分钟后再提醒`, () => this._session?.snooze(Date.now()));
            source.addNotification(notification);
            this._notificationSource = source;
        } catch (e) {
            console.error(`daybook: rich notification failed, using the plain one: ${e}`);
            Main.notify(title, body);
        }
    }
}
