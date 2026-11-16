import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRemote, projectId, displayName, parseScan, resolveRepo, titleCandidates} from '../extension/lib/project.js';

const HOME = '/home/u';
const repos = [
    {path: '/home/u/Projects/daybook', remote: 'https://github.com/JLCucumber/daybook.git'},
    {path: '/home/u/ros2_ws/src/nav', remote: 'git@github.com:Lab/Nav.git'},
    {path: '/home/u/ros2_ws', remote: ''},
    {path: '/home/u/code/notes', remote: ''},
];

test('remote addresses normalise to host/owner/name', () => {
    assert.equal(normalizeRemote('git@github.com:Owner/Daybook.git'), 'github.com/owner/daybook');
    assert.equal(normalizeRemote('https://github.com/Owner/Daybook.git'), 'github.com/owner/daybook');
    assert.equal(normalizeRemote('https://user:token@github.com/Owner/Daybook/'), 'github.com/owner/daybook');
    assert.equal(normalizeRemote('ssh://git@gitlab.example.org:2222/group/sub/repo.git'), 'gitlab.example.org/group/sub/repo');
    assert.equal(normalizeRemote(''), null);
    assert.equal(normalizeRemote('/srv/git/repo.git'), null);
    assert.equal(normalizeRemote('../other'), null);
});

test('ssh and https remotes of one repository give the same project', () => {
    assert.equal(
        projectId({path: '/a/daybook', remote: 'git@github.com:JLCucumber/daybook.git'}, 'dev1'),
        projectId({path: '/b/x', remote: 'https://github.com/JLCucumber/daybook.git'}, 'dev2'));
});

test('a repository without a remote is local to the device', () => {
    assert.equal(projectId({path: '/home/u/code/notes', remote: ''}, 'ab12cd34'), 'local:ab12cd34:notes');
    assert.equal(displayName('local:ab12cd34:notes'), 'notes');
    assert.equal(displayName('github.com/jlcucumber/daybook'), 'daybook');
    assert.equal(displayName(null), 'Unassigned');
});

test('scan output is parsed', () => {
    assert.deepEqual(parseScan('/home/u/a\thttps://x/y.git\n/home/u/b\t\n\nnot-a-path\tz\n'),
        [{path: '/home/u/a', remote: 'https://x/y.git'}, {path: '/home/u/b', remote: ''}]);
});

test('terminal title with a working directory', () => {
    const r = resolveRepo('u@host: ~/Projects/daybook/docs', 'Gnome-terminal', repos, HOME);
    assert.equal(r.repo.path, '/home/u/Projects/daybook');
});

test('the deepest repository wins for nested repositories', () => {
    assert.equal(resolveRepo('u@host: ~/ros2_ws/src/nav/launch', 'Gnome-terminal', repos, HOME).repo.path, '/home/u/ros2_ws/src/nav');
    assert.equal(resolveRepo('u@host: ~/ros2_ws/src', 'Gnome-terminal', repos, HOME).repo.path, '/home/u/ros2_ws');
});

test('editor title with the workspace folder name', () => {
    assert.equal(resolveRepo('● recorder.py - daybook - Visual Studio Code', 'Code', repos, HOME).repo.path, '/home/u/Projects/daybook');
    assert.equal(resolveRepo('main.py - nav [SSH: lab-pc] - Visual Studio Code', 'Code', repos, HOME).repo.path, '/home/u/ros2_ws/src/nav');
    assert.equal(resolveRepo('Welcome - Visual Studio Code', 'Code', repos, HOME).repo, null);
});

test('browser titles never match by name', () => {
    assert.equal(resolveRepo('daybook - Google Search — Mozilla Firefox', 'firefox', repos, HOME).repo, null);
    assert.equal(resolveRepo('JLCucumber/daybook: notes - https://github.com/JLCucumber/daybook', 'Google-chrome', repos, HOME).repo, null);
});

test('home folder and unknown folders', () => {
    const home = resolveRepo('u@host: ~', 'Gnome-terminal', repos, HOME);
    assert.equal(home.repo, null);
    assert.equal(home.unknownPath, null);
    const unknown = resolveRepo('u@host: ~/new-thing', 'Gnome-terminal', repos, HOME);
    assert.equal(unknown.repo, null);
    assert.equal(unknown.unknownPath, '/home/u/new-thing');
    assert.equal(resolveRepo('', '', repos, HOME).repo, null);
    assert.equal(resolveRepo('anything', 'x', [], HOME).repo, null);
});

test('a path prefix that is not a folder boundary does not match', () => {
    assert.equal(resolveRepo('u@host: ~/Projects/daybook-old', 'Gnome-terminal', repos, HOME).repo, null);
    assert.deepEqual(titleCandidates('u@host: ~/a b').paths, ['~/a']);
});
