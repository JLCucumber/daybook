import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chipWidth, wrapRows} from '../extension/lib/layout.js';

test('chip widths grow with the label; Chinese is wider than Latin', () => {
    assert.equal(chipWidth('写代码'), 75);
    assert.ok(chipWidth('写代码') > chipWidth('abc'));
    assert.equal(chipWidth('+'), 39);
});

test('rows wrap at the width and never come out empty', () => {
    const labels = ['写代码', '读论文', '写作', '实验', '开会', '杂务', '+'];
    const rows = wrapRows(labels.map(chipWidth), 300);
    assert.deepEqual(rows, [[0, 1, 2, 3], [4, 5, 6]]);
    assert.deepEqual(wrapRows([500, 10], 300), [[0], [1]], 'an over-wide chip gets a row of its own');
    assert.deepEqual(wrapRows([], 300), []);
});
