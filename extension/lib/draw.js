// Cairo drawing for the top-bar dots and the mood shape.
// Pure apart from the cairo context it is given, so it can be tested with a
// recording stand-in.

export const COLORS = {
    work: [0xE3, 0xA4, 0x45],
    rest: [0x93, 0xB7, 0x9B],
    track: [0x3A, 0x35, 0x30],
    ring: [0xF5, 0xEF, 0xE4],
    empty: [0x6E, 0x67, 0x5F],
};

export const DOT = 7;        // diameter, logical px
export const GAP = 3;        // between dots and between the two rows
const HINT = 6;              // the "mood not recorded" ring

const rgb = (c, a = 1) => [c[0] / 255, c[1] / 255, c[2] / 255, a];

/** Logical size of the dots widget. */
export function dotsSize(dots, hint) {
    const n = Math.max(1, dots.am.length, dots.pm.length);
    let w = n * DOT + (n - 1) * GAP;
    if (hint)
        w += GAP + 2 + HINT;
    return [w, DOT * 2 + GAP];
}

/**
 * Draw the two rows of dots.
 * @param cr     cairo context, already scaled to logical px
 * @param dots   {am, pm} from dayDots()
 * @param opts   {dimmed: bool, hint: bool, pulse: {row: 0|1, alpha}|null}
 *               pulse: the last dot of that row is drawn at alpha (breathing)
 */
export function drawDots(cr, dots, {dimmed = false, hint = false, pulse = null} = {}) {
    const alpha = dimmed ? 0.4 : 1;
    const r = DOT / 2;
    const empty = !dots.am.length && !dots.pm.length;

    if (empty) {
        cr.setSourceRGBA(...rgb(COLORS.empty));
        cr.setLineWidth(1.5);
        cr.arc(r, r, r - 0.75, 0, 2 * Math.PI);
        cr.stroke();
    }
    [dots.am, dots.pm].forEach((row, y) => {
        row.forEach((d, x) => {
            const cx = x * (DOT + GAP) + r;
            const cy = y * (DOT + GAP) + r;
            const fill = pulse && pulse.row === y && x === row.length - 1 ? alpha * pulse.alpha : alpha;
            if (d.quarters < 4) {
                cr.setSourceRGBA(...rgb(COLORS.track, alpha));
                cr.arc(cx, cy, r, 0, 2 * Math.PI);
                cr.fill();
                cr.setSourceRGBA(...rgb(COLORS[d.kind], fill));
                cr.moveTo(cx, cy);
                cr.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + d.quarters * Math.PI / 2);
                cr.closePath();
                cr.fill();
            } else {
                cr.setSourceRGBA(...rgb(COLORS[d.kind], fill));
                cr.arc(cx, cy, r, 0, 2 * Math.PI);
                cr.fill();
            }
        });
    });
    if (hint) {
        const n = Math.max(1, dots.am.length, dots.pm.length);
        const cx = n * DOT + (n - 1) * GAP + GAP + 2 + HINT / 2;
        const cy = DOT + GAP / 2;
        cr.setSourceRGBA(...rgb(COLORS.ring));
        cr.setLineWidth(1.5);
        cr.arc(cx, cy, HINT / 2 - 0.75, 0, 2 * Math.PI);
        cr.stroke();
    }
}

/** Brightness of the breathing dot at time ms: 1 down to 0.45 and back, every periodMs. */
export function breath(ms, periodMs = 4000) {
    return 0.725 + 0.275 * Math.cos((2 * Math.PI * (ms % periodMs)) / periodMs);
}

function mix(a, b, k) {
    return [0, 1, 2].map(i => a[i] * (1 - k) + b[i] * k);
}

/** Colour of the mood shape: dusk indigo, through warm grey, to amber. */
export function moodColor(valence) {
    const t = (valence - 1) / 6;
    const indigo = [0x5E, 0x64, 0x91], grey = [0xB3, 0xA7, 0x96], amber = [0xE2, 0xA1, 0x3B];
    return t < 0.5 ? mix(indigo, grey, t * 2) : mix(grey, amber, (t - 0.5) * 2);
}

/** Outline of the mood shape: a spiky star when unpleasant, a soft flower when pleasant. Radius about 1. */
export function moodOutline(valence, samples = 96) {
    const t = (valence - 1) / 6;
    const lobes = 7;
    const pts = [];
    for (let i = 0; i < samples; i++) {
        const a = (i / samples) * Math.PI * 2;
        const phase = ((a * lobes) / (Math.PI * 2)) % 1;
        const tri = Math.abs(phase - 0.5) * 2;
        const star = 0.52 + 0.38 * Math.pow(tri, 1.6);
        const flower = 0.74 + 0.08 * Math.cos(a * lobes);
        const r = (star * (1 - t) + flower * t) * (0.86 + 0.14 * t) / 0.82;
        pts.push([r * Math.sin(a), -r * Math.cos(a)]);
    }
    return pts;
}

/** Draw the mood shape centred in a square of `size` logical px. */
export function drawMood(cr, valence, size) {
    const half = size / 2;
    const pts = moodOutline(valence);
    cr.setSourceRGBA(...rgb(moodColor(valence)));
    pts.forEach(([x, y], i) => {
        const px = half + x * half * 0.98, py = half + y * half * 0.98;
        if (i === 0)
            cr.moveTo(px, py);
        else
            cr.lineTo(px, py);
    });
    cr.closePath();
    cr.fill();
}
