// The mood card: three steps, as in Apple's State of Mind.
//   1. how pleasant the day felt (slider, seven steps)
//   2. words for the feeling (optional, several)
//   3. what affected it most (optional, several)

import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';

import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

import {VALENCE, FACTORS, wordsFor} from './records.js';
import {drawMood} from './draw.js';
import {chipWidth, wrapRows} from './layout.js';

const SHAPE = 150;
const STEP_MS = 220;      // step change: slide and fade in
const SNAP_MS = 160;      // slider settling onto the nearest step
const BREATH_MS = 2000;   // half a breath of the big shape

function vbox(props = {}) {
    return new St.BoxLayout({vertical: true, ...props});
}

/** Toggle buttons; selection changes in place (no re-render while a click is being handled). */
function chips(list, selected, onChange) {
    const box = vbox({x_expand: true, style_class: 'daybook-chips'});
    const rows = wrapRows(list.map(chipWidth), 380).map(() => {
        const row = new St.BoxLayout({style_class: 'daybook-chip-row'});
        box.add_child(row);
        return row;
    });
    const rowOf = new Map();
    wrapRows(list.map(chipWidth), 380).forEach((idx, r) => idx.forEach(i => rowOf.set(i, rows[r])));
    let current = [...selected];
    list.forEach((name, i) => {
        const button = new St.Button({label: name, style_class: 'daybook-chip', can_focus: true, accessible_name: name});
        if (current.includes(name))
            button.add_style_class_name('daybook-chip-on');
        button.connect('clicked', () => {
            if (current.includes(name)) {
                current = current.filter(x => x !== name);
                button.remove_style_class_name('daybook-chip-on');
            } else {
                current = current.concat([name]);
                button.add_style_class_name('daybook-chip-on');
            }
            onChange(current);
        });
        rowOf.get(i).add_child(button);
    });
    return box;
}

export const MoodDialog = GObject.registerClass(
class DaybookMoodDialog extends ModalDialog.ModalDialog {
    /**
     * @param initial  the mood already recorded today, or null
     * @param onSave   called with {valence, words, factors}
     */
    _init(initial, onSave) {
        super._init({styleClass: 'daybook-mood', destroyOnClose: true});
        this._onSave = onSave;
        this._step = 1;
        this._valence = initial?.valence ?? 4;
        this._shapeValue = this._valence;   // continuous, follows the slider
        this._words = [...(initial?.words ?? [])];
        this._factors = [...(initial?.factors ?? [])];
        this._destroyed = false;
        this.connect('destroy', () => {
            this._destroyed = true;
            for (const id of [this._snapId, this._tweenId]) {
                if (id)
                    GLib.Source.remove(id);
            }
            this._snapId = this._tweenId = null;
        });
        this._render();
    }

    /** Change step after the current click has finished, never inside it. */
    _go(step) {
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            if (!this._destroyed) {
                const forward = step > this._step;
                this._step = step;
                this._render();
                this._slideIn(forward ? 1 : -1);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    /** New step content slides in from the side it comes from and fades in. */
    _slideIn(direction) {
        const page = this._page;
        if (!page)
            return;
        page.opacity = 0;
        page.translation_x = 24 * direction;
        page.ease({opacity: 255, translation_x: 0, duration: STEP_MS, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    /** Slow breathing of the big shape. */
    _breathe(actor) {
        actor.set_pivot_point(0.5, 0.5);
        actor.ease({
            scale_x: 1.04, scale_y: 1.04, duration: BREATH_MS,
            mode: Clutter.AnimationMode.EASE_IN_OUT_SINE, repeatCount: -1, autoReverse: true,
        });
    }

    /** After the slider stops moving, settle it (and the shape) onto the nearest step. */
    _scheduleSnap(slider, shape) {
        if (this._snapId)
            GLib.Source.remove(this._snapId);
        this._snapId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            this._snapId = null;
            if (this._destroyed || this._dragging)
                return GLib.SOURCE_REMOVE;
            this._snapTo(slider, shape);
            return GLib.SOURCE_REMOVE;
        });
    }

    _snapTo(slider, shape) {
        const from = this._shapeValue, to = this._valence;
        if (Math.abs(from - to) < 0.001)
            return;
        const start = Date.now();
        if (this._tweenId)
            GLib.Source.remove(this._tweenId);
        this._tweenId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
            if (this._destroyed) {
                this._tweenId = null;
                return GLib.SOURCE_REMOVE;
            }
            const k = Math.min(1, (Date.now() - start) / SNAP_MS);
            const eased = 1 - (1 - k) * (1 - k);
            this._shapeValue = from + (to - from) * eased;
            this._settling = true;
            slider.value = (this._shapeValue - 1) / 6;
            this._settling = false;
            shape.queue_repaint();
            if (k >= 1) {
                this._tweenId = null;
                return GLib.SOURCE_REMOVE;
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    _shape(size) {
        const area = new St.DrawingArea({width: size, height: size, x_align: Clutter.ActorAlign.CENTER});
        area.connect('repaint', a => {
            const cr = a.get_context();
            const [w] = a.get_surface_size();
            cr.scale(w / size, w / size);
            drawMood(cr, this._shapeValue, size);
            cr.$dispose();
        });
        return area;
    }

    _render() {
        const content = this.contentLayout;
        content.destroy_all_children();
        const page = vbox({style_class: 'daybook-mood-page', x_expand: true});
        content.add_child(page);
        this._page = page;

        const pips = new St.BoxLayout({style_class: 'daybook-mood-pips'});
        pips.add_child(new St.Label({text: `${this._step} / 3`, style_class: 'daybook-muted', x_expand: true}));
        page.add_child(pips);

        if (this._step === 1) {
            page.add_child(new St.Label({text: '今天整体感觉如何？', style_class: 'daybook-mood-title'}));
            const shape = this._shape(SHAPE);
            page.add_child(shape);
            this._breathe(shape);
            const name = new St.Label({text: VALENCE[this._valence], style_class: 'daybook-mood-name', x_align: Clutter.ActorAlign.CENTER});
            page.add_child(name);
            const slider = new Slider((this._valence - 1) / 6);
            slider.add_style_class_name('daybook-slider');
            slider.accessible_name = '愉悦程度';
            slider.connect('notify::value', () => {
                if (this._settling)
                    return;
                // The shape follows the slider continuously; the step (and its name) is the nearest one.
                this._shapeValue = 1 + slider.value * 6;
                const v = Math.round(slider.value * 6) + 1;
                if (v !== this._valence) {
                    this._valence = v;
                    name.text = VALENCE[v];
                }
                shape.queue_repaint();
                this._scheduleSnap(slider, shape);
            });
            slider.connect('drag-begin', () => {
                this._dragging = true;
            });
            slider.connect('drag-end', () => {
                this._dragging = false;
                this._scheduleSnap(slider, shape);
            });
            page.add_child(slider);
            const ends = new St.BoxLayout({style_class: 'daybook-muted'});
            ends.add_child(new St.Label({text: '非常不愉快', x_expand: true}));
            ends.add_child(new St.Label({text: '非常愉快'}));
            page.add_child(ends);
        } else {
            const head = new St.BoxLayout({style_class: 'daybook-mood-head'});
            head.add_child(this._shape(40));
            const summary = [VALENCE[this._valence]].concat(this._step === 3 && this._words.length ? [this._words.join('、')] : []);
            head.add_child(new St.Label({text: summary.join(' · '), style_class: 'daybook-muted', y_align: Clutter.ActorAlign.CENTER}));
            page.add_child(head);
            if (this._step === 2) {
                page.add_child(new St.Label({text: '什么词最能描述这种感受？', style_class: 'daybook-mood-title'}));
                page.add_child(chips(wordsFor(this._valence), this._words, sel => {
                    this._words = sel;
                }));
            } else {
                page.add_child(new St.Label({text: '什么对它影响最大？', style_class: 'daybook-mood-title'}));
                page.add_child(chips(FACTORS, this._factors, sel => {
                    this._factors = sel;
                }));
            }
            page.add_child(new St.Label({text: '可多选，也可以不选', style_class: 'daybook-muted'}));
        }

        this.setButtons([
            {
                label: this._step === 1 ? '取消' : '上一步',
                action: () => {
                    if (this._step === 1)
                        this.close();
                    else
                        this._go(this._step - 1);
                },
                key: this._step === 1 ? Clutter.KEY_Escape : undefined,
            },
            {
                label: this._step === 3 ? '保存' : '下一步',
                default: true,
                action: () => {
                    if (this._step < 3) {
                        this._go(this._step + 1);
                        return;
                    }
                    try {
                        this._onSave({valence: this._valence, words: this._words, factors: this._factors});
                    } finally {
                        // A short fade and shrink, then the card closes.
                        const page = this._page;
                        if (page) {
                            page.set_pivot_point(0.5, 0.5);
                            page.ease({
                                opacity: 0, scale_x: 0.96, scale_y: 0.96, duration: 180,
                                mode: Clutter.AnimationMode.EASE_IN_QUAD,
                                onComplete: () => this.close(),
                            });
                        } else {
                            this.close();
                        }
                    }
                },
            },
        ]);
    }
});
