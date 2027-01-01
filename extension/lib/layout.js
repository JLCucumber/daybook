// Pure logic: no GNOME imports, so it can be unit-tested with node.
// Wraps chip buttons into rows. Clutter.FlowLayout did not show its children
// inside the popup menu on GNOME 46, so rows are built by hand from an
// estimate of each chip's width.

const CJK = /[⺀-鿿豈-﫿＀-￯]/;

/** Estimated width in logical px of a chip with this label (11pt text, 14px padding each side). */
export function chipWidth(label) {
    let w = 30;
    for (const ch of String(label))
        w += CJK.test(ch) ? 15 : 8.5;
    return Math.ceil(w);
}

/**
 * Split items into rows that fit maxWidth.
 * @param widths   estimated width of each item
 * @returns arrays of item indices, one per row
 */
export function wrapRows(widths, maxWidth, spacing = 8) {
    const rows = [];
    let row = [], used = 0;
    widths.forEach((w, i) => {
        const need = row.length ? used + spacing + w : w;
        if (row.length && need > maxWidth) {
            rows.push(row);
            row = [i];
            used = w;
        } else {
            row.push(i);
            used = need;
        }
    });
    if (row.length)
        rows.push(row);
    return rows;
}
