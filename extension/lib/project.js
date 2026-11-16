// Pure logic: no GNOME imports, so it can be unit-tested with node.
// Maps a focused window (title and app class) to a git repository and a
// project identity. Rules: docs/decisions/0004.

const BROWSERS = /firefox|chrom|brave|zen|edge|opera|vivaldi|epiphany|navigator/i;

/** `git@github.com:Owner/Repo.git` -> `github.com/owner/repo`; null if not a network remote. */
export function normalizeRemote(url) {
    let s = (url ?? '').trim();
    if (!s)
        return null;
    s = s.replace(/\/+$/, '').replace(/\.git$/i, '');
    let m = s.match(/^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+)$/i);
    if (!m)
        m = s.match(/^(?:[^@/]+@)?([^/:]+):(?!\/\/)(.+)$/);
    if (!m)
        return null;
    const path = m[2].replace(/^\/+/, '');
    if (!path)
        return null;
    return `${m[1]}/${path}`.toLowerCase();
}

export function basename(path) {
    return path.replace(/\/+$/, '').split('/').pop();
}

/** Project identity for a repository, as defined in docs/data-format.md. */
export function projectId(repo, deviceId) {
    return normalizeRemote(repo.remote) ?? `local:${deviceId}:${basename(repo.path)}`;
}

/** Short name to show for a project identity. */
export function displayName(id) {
    if (!id)
        return 'Unassigned';
    return id.startsWith('local:') ? id.split(':').pop() : id.split('/').pop();
}

/** Output of tools/scan-repos.sh: one `<path>\t<remote>` per line. */
export function parseScan(text) {
    const repos = [];
    for (const line of (text ?? '').split('\n')) {
        if (!line.trim())
            continue;
        const [path, remote = ''] = line.split('\t');
        if (path.startsWith('/'))
            repos.push({path: path.replace(/\/+$/, ''), remote: remote.trim()});
    }
    return repos;
}

/** Things in a window title that may point at a repository. */
export function titleCandidates(title) {
    const paths = [];
    for (const m of (title ?? '').matchAll(/(?:^|[\s:(\[])((?:~|\/)[^\s:()\[\]]*)/g))
        paths.push(m[1]);
    const names = (title ?? '')
        .replace(/\[[^\]]*\]/g, ' ')          // "[SSH: host]", "[WSL: Ubuntu]"
        .split(/\s+[-—–|•·]\s+|:\s+/)
        .map(s => s.replace(/^[●○*•]\s*/, '').trim())
        .filter(Boolean);
    return {paths, names};
}

function expand(path, home) {
    let p = path;
    if (p === '~')
        p = home;
    else if (p.startsWith('~/'))
        p = home + p.slice(1);
    return p.replace(/\/+$/, '') || '/';
}

/**
 * Find the repository a window belongs to.
 * Returns {repo, unknownPath}: repo is null when nothing matches; unknownPath
 * is a path under home that is in no known repository (a hint to rescan).
 */
export function resolveRepo(title, wmClass, repos, home) {
    const {paths, names} = titleCandidates(title);
    const browser = BROWSERS.test(wmClass ?? '');

    // 1. A path in the title (terminals show the working directory).
    let best = null;
    let unknownPath = null;
    for (const raw of paths) {
        const abs = expand(raw, home);
        let hit = null;
        for (const r of repos) {
            if ((abs === r.path || abs.startsWith(`${r.path}/`)) && (!hit || r.path.length > hit.path.length))
                hit = r;
        }
        if (hit && (!best || hit.path.length > best.path.length))
            best = hit;
        if (!hit && !browser && abs.startsWith(`${home}/`) && !unknownPath)
            unknownPath = abs;
    }
    if (best)
        return {repo: best, unknownPath: null};

    // 2. A folder name in the title (editors show the workspace folder).
    //    Not for browsers: a page title can contain any word.
    if (!browser) {
        for (const name of names) {
            const matches = repos.filter(r => basename(r.path) === name);
            if (matches.length) {
                matches.sort((a, b) => a.path.length - b.path.length);
                return {repo: matches[0], unknownPath: null};
            }
        }
    }
    return {repo: null, unknownPath};
}
