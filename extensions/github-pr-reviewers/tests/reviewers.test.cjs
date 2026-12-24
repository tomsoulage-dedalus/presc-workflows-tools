const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, writeFileSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function background({
    status = 200, headers = {}, failReviews = false, settings = {}, random = 0,
    user = { login: 'reviewer' }, approvalStatus = 200, approvalState = 'APPROVED',
    state = { user: { login: 'author' }, requested_reviewers: [], assignees: [] }, reviews = []
} = {}) {
    let listener;
    const calls = [];
    const writes = [];
    const context = vm.createContext({
        JenkinsTools: {},
        Math: Object.assign(Object.create(Math), { random: () => random }),
        chrome: {
            runtime: { onMessage: { addListener(fn) { listener = fn; } } },
            storage: { local: { get: async (defaults) => ({
                ...defaults, token: 'test-token', team: ['reviewer'], ...settings
            }) } }
        },
        importScripts(file) {
            if (file === './defaults.js') {
                vm.runInContext(readFileSync(path.join(ROOT, file), 'utf8'), context);
            }
        },
        async fetch(url, options) {
            calls.push(url);
            if (options.method) {
                const body = JSON.parse(options.body);
                writes.push({ url, method: options.method, body });
                if (url.endsWith('/requested_reviewers')) {
                    state.requested_reviewers = body.reviewers.map((login) => ({ login }));
                } else if (url.endsWith('/assignees')) {
                    state.assignees = body.assignees.map((login) => ({ login }));
                } else if (url.endsWith('/reviews')) {
                    return {
                        ok: approvalStatus === 200, status: approvalStatus,
                        headers: new Headers(),
                        text: async () => JSON.stringify(approvalStatus === 200
                            ? { state: approvalState } : { message: 'Review cannot be submitted' })
                    };
                } else {
                    assert.fail(`Unexpected write: ${url}`);
                }
            }
            const isReviews = url.includes('/reviews?');
            const code = !failReviews || isReviews ? status : 200;
            const body = code !== 200 ? { message: 'Not Found' } :
                url.endsWith('/user') ? user : isReviews ? reviews : state;
            return {
                ok: code === 200,
                status: code,
                headers: new Headers(headers),
                text: async () => JSON.stringify(body)
            };
        }
    });
    vm.runInContext(readFileSync(path.join(ROOT, 'background.js'), 'utf8'), context);
    const send = (type, payload = {}) => new Promise((resolve) => {
        listener({ type, payload: { owner: 'example', repo: 'private', number: '42', ...payload } }, {}, resolve);
    });
    return {
        calls,
        writes,
        send,
        board: () => send('GET_BOARD')
    };
}

for (const [status, headers, pattern] of [
    [401, {}, /Token GitHub invalide ou expire.*401/],
    [403, { 'X-GitHub-SSO': 'required; url=https://github.com/orgs/example/sso' }, /SSO.*403/],
    [403, { 'X-RateLimit-Remaining': '0' }, /Limite de requetes.*403/],
    [404, {}, /introuvable ou inaccessible.*404.*\/repos\/example\/private\/pulls\/42.*selection.*SSO.*Tester les autorisations/],
    [429, {}, /Limite de requetes.*429/],
    [503, {}, /HTTP 503.*\/repos\/example\/private\/pulls\/42/]
]) {
    test(`board reports actionable GitHub HTTP ${status} errors (${JSON.stringify(headers)})`, async () => {
        const app = background({ status, headers });
        const result = await app.board();
        assert.equal(result.ok, false);
        assert.match(result.error, pattern);
        assert.equal(app.calls.length, 1);
        assert.doesNotMatch(result.error, /test-token/);
    });
}

test('a review-read failure does not mark previously reviewed members as available', async () => {
    const result = await background({ status: 404, failReviews: true }).board();
    assert.equal(result.ok, false);
    assert.match(result.error, /404.*\/pulls\/42\/reviews/);
    assert.equal(result.members, undefined);
});

test('reviewers script is injected on pages that can navigate to a PR without a reload', () => {
    const manifest = JSON.parse(readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
    const script = manifest.content_scripts.find((entry) => entry.js.includes('content.js'));
    assert.ok(script.matches.includes('https://github.com/*'));
});

test('custom random draw only picks from the selection, without changing the configured team', async () => {
    for (const [random, expected] of [[0, 'bob'], [0.6, 'charlie']]) {
        const app = background({ random, settings: { team: ['alice', 'bob', 'charlie'] } });
        const result = await app.send('ASSIGN_RANDOM', { logins: ['BOB', 'bob', 'charlie'] });
        assert.equal(result.ok, true);
        assert.equal(result.login, expected);
        assert.deepEqual(app.writes.map((write) => write.body), [
            { reviewers: [expected] }, { assignees: [expected] }
        ]);
        assert.deepEqual(Array.from(result.members, (member) => member.login), ['alice', 'bob', 'charlie']);
    }
    const result = await background({ settings: { team: ['alice', 'bob'] } }).send('ASSIGN_RANDOM');
    assert.equal(result.ok, true);
    assert.equal(result.login, 'alice', 'The original draw still uses the whole eligible team');
});

test('rechecks eligibility and never falls back to unselected people or changes assignees for a stale selection', async () => {
    const settings = {
        team: ['author', 'away', 'active', 'reviewed', 'alice', 'bob'],
        unavailable: ['away'], replaceExisting: true
    };
    const state = {
        user: { login: 'author' }, requested_reviewers: [{ login: 'active' }], assignees: [{ login: 'active' }]
    };
    const app = background({ settings, state, reviews: [{ user: { login: 'reviewed' } }] });
    const result = await app.send('ASSIGN_RANDOM', { logins: ['author', 'away', 'active', 'reviewed', 'outsider'] });
    assert.equal(result.ok, false);
    assert.match(result.error, /Aucune des personnes selectionnees/);
    assert.deepEqual(app.writes, []);

    const partial = background({ settings: { ...settings, replaceExisting: false }, state });
    const picked = await partial.send('ASSIGN_RANDOM', { logins: ['author', 'away', 'active', 'bob'] });
    assert.equal(picked.ok, true);
    assert.equal(picked.login, 'bob', 'Only selected people that are still eligible can be picked');
});

test('rejects empty or malformed selections before making API calls', async () => {
    for (const logins of [[], null, 'alice', [42], ['']]) {
        const app = background();
        const result = await app.send('ASSIGN_RANDOM', { logins });
        assert.equal(result.ok, false);
        assert.match(result.error, /Selection invalide/);
        assert.deepEqual(app.calls, []);
    }
});

test('one-click approval submits an APPROVE review for the current head, without assignment or merge', async () => {
    const app = background({
        state: { state: 'open', user: { login: 'author' }, head: { sha: 'current-head' } },
        settings: { team: [], addReviewer: false, addAssignee: false }
    });
    const results = await Promise.all([app.send('APPROVE_PR'), app.send('APPROVE_PR')]);
    assert.ok(results.every((result) => result.ok && result.login === 'reviewer'));
    assert.deepEqual(app.calls, [
        'https://api.github.com/repos/example/private/pulls/42',
        'https://api.github.com/user',
        'https://api.github.com/repos/example/private/pulls/42/reviews'
    ]);
    assert.deepEqual(app.writes, [{
        url: 'https://api.github.com/repos/example/private/pulls/42/reviews',
        method: 'POST', body: { event: 'APPROVE', commit_id: 'current-head' }
    }]);
});

test('approval rejects missing tokens, closed PRs and the token account own PR without writing', async () => {
    for (const [options, pattern] of [
        [{ settings: { token: '' } }, /Aucun token/],
        [{ state: { state: 'closed' } }, /fermee ou deja mergee/],
        [{ state: { state: 'open', user: { login: 'REVIEWER' } } }, /propre PR/]
    ]) {
        const app = background(options);
        const result = await app.send('APPROVE_PR');
        assert.equal(result.ok, false);
        assert.match(result.error, pattern);
        assert.deepEqual(app.writes, []);
    }
});

test('approval failures are reported and can be retried without claiming success', async () => {
    for (const options of [{ approvalStatus: 422 }, { approvalState: 'PENDING' }]) {
        const app = background({
            ...options, state: { state: 'open', user: { login: 'author' }, head: { sha: 'head' } }
        });
        for (let attempt = 0; attempt < 2; attempt++) {
            const result = await app.send('APPROVE_PR');
            assert.equal(result.ok, false);
            assert.match(result.error, /HTTP 422|pas confirme/);
        }
        assert.equal(app.writes.length, 2);
    }
});

function runBrowserFixture(fixture) {
    const temporary = mkdtempSync(path.join(os.tmpdir(), 'github-reviewers-test-'));
    try {
        const file = path.join(temporary, 'fixture.html');
        writeFileSync(file, fixture);
        const result = spawnSync(process.env.CHROME_BIN, [
            '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
            '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND',
            `--user-data-dir=${path.join(temporary, 'profile')}`,
            '--virtual-time-budget=8000', '--dump-dom', `file://${file}`
        ], { encoding: 'utf8', timeout: 30000, maxBuffer: 2 * 1024 * 1024 });
        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /<body data-result="passed">/, result.stdout.slice(-5000));
    } finally {
        rmSync(temporary, { recursive: true, force: true });
    }
}

test('reviewers panel follows soft navigation, DOM replacements and out-of-order responses', {
    skip: !process.env.CHROME_BIN && 'Set CHROME_BIN to run the browser regression test'
}, () => {
    const source = ['reviewer-picker.js', 'content.js'].map((file) =>
        readFileSync(path.join(ROOT, file), 'utf8')).join('\n');
    const fixture = `<!doctype html><html><body><main id="fixture"></main>
            <script>
            const route = new URL('https://github.com/example/private/pulls');
            const requests = [];
            window.chrome = {
                runtime: {
                    sendMessage(message, callback) { requests.push({ ...message, callback }); }
                },
                storage: { onChanged: { addListener() {} } }
            };
            const pageWindow = {
                location: route,
                setTimeout: window.setTimeout.bind(window),
                clearTimeout: window.clearTimeout.bind(window),
                setInterval: window.setInterval.bind(window),
                clearInterval: window.clearInterval.bind(window),
                requestAnimationFrame: callback => window.setTimeout(callback, 0),
                addEventListener: window.addEventListener.bind(window)
            };
            new Function('window', ${JSON.stringify(source)})(pageWindow);
            const wait = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms));
            const root = document.getElementById('fixture');
            const panel = () => document.getElementById('gh-pr-reviewers-panel');
            function check(value, message) { if (!value) throw new Error(message); }
            function navigate(path, event) {
                route.pathname = path;
                root.innerHTML = '<div data-testid="sidebar-section-reviewers"></div>';
                if (event) document.dispatchEvent(new Event(event));
            }
            function request(number, type = 'GET_BOARD') {
                const pending = requests.filter(item => item.payload.number === number && item.type === type);
                check(pending.length > 0, 'Missing ' + type + ' for PR ' + number);
                return pending.at(-1);
            }
            function reply(pending, label, overrides = {}) {
                pending.callback({
                    ok: true, login: 'reviewer', done: ['revue demandee'], skipped: [],
                    members: [{ login: 'reviewer', label, status: 'idle' }],
                    state: {}, settings: { showTeam: true, showRandom: true, addReviewer: true },
                    candidates: ['reviewer'], ...overrides
                });
            }
            function hasLabel(label) {
                return panel()?.querySelector('.gh-pr-member__name')?.textContent === label;
            }
            (async () => {
                await wait();
                check(!panel() && requests.length === 0, 'No panel or board request on the initial list');
                navigate('/example/private/pull/1', 'soft-nav:end');
                await wait();
                const first = request('1');
                navigate('/example/private/pull/2');
                await wait();
                reply(request('2'), 'Second PR');
                reply(first, 'Stale first PR');
                await wait();
                check(hasLabel('Second PR'), 'Ignore a board response from the previous PR');

                const count = requests.length;
                document.dispatchEvent(new Event('turbo:render'));
                document.dispatchEvent(new Event('turbo:frame-render'));
                root.appendChild(document.createElement('span'));
                await wait();
                check(requests.length === count, 'Do not refetch for DOM changes or repeated navigation events');
                root.innerHTML = '';
                await wait();
                check(panel().classList.contains('gh-pr-panel--floating'), 'Keep the fallback when the sidebar disappears');
                root.innerHTML = '<div data-testid="sidebar-section-reviewers"></div>';
                await wait();
                check(root.contains(panel()) && hasLabel('Second PR'), 'Remount cached team in a late sidebar');
                check(requests.length === count, 'Remounting must reuse the current PR board');

                panel().querySelector('.gh-pr-panel__refresh').click();
                const oldRefresh = request('2');
                panel().querySelector('.gh-pr-panel__refresh').click();
                reply(request('2'), 'Latest refresh');
                oldRefresh.callback({ ok: false, error: 'Stale refresh error' });
                await wait();
                check(hasLabel('Latest refresh'), 'Ignore older refresh responses, including errors');

                panel().querySelector('.gh-pr-member').click();
                const oldAction = request('2', 'ADD_MEMBER');
                panel().querySelector('.gh-pr-approve').click();
                const oldApproval = request('2', 'APPROVE_PR');
                navigate('/example/private/pull/3', 'turbo:load');
                await wait();
                reply(request('3'), 'Third PR');
                reply(oldAction, 'Stale assignment');
                oldApproval.callback({ ok: true, login: 'reviewer' });
                await wait();
                check(hasLabel('Third PR'), 'Ignore assignment results after navigation');
                check(!document.getElementById('gh-pr-reviewers-toast'), 'No stale success toast on another PR');

                panel().querySelector('.gh-pr-random').click();
                const oldRandom = request('3', 'ASSIGN_RANDOM');
                navigate('/example/private/pull/4');
                await wait();
                const detached = request('4');
                root.innerHTML = '<div data-testid="sidebar-section-reviewers"></div>';
                await wait();
                reply(request('4'), 'Fourth PR');
                reply(detached, 'Detached panel response');
                reply(oldRandom, 'Stale random assignment');
                await wait(1000);
                check(hasLabel('Fourth PR'), 'Ignore responses targeting detached panels or an old random draw');

                const approve = () => panel().querySelector('.gh-pr-approve');
                check(!approve().disabled, 'Approval starts enabled on a new PR');
                approve().click();
                approve().click();
                check(approve().disabled, 'Disable approval while submitting');
                check(requests.filter(item => item.type === 'APPROVE_PR' && item.payload.number === '4').length === 1,
                    'One click submits exactly one review, with no confirmation dialog or duplicate');
                request('4', 'APPROVE_PR').callback({ ok: false, error: 'Missing write permission' });
                await wait();
                check(!approve().disabled, 'Allow retry after failure');
                check(document.getElementById('gh-pr-reviewers-toast').textContent.includes('Missing write permission'),
                    'Show the GitHub error');
                approve().click();
                const approval = request('4', 'APPROVE_PR');
                root.innerHTML = '<div data-testid="sidebar-section-reviewers"></div>';
                await wait();
                check(approve().disabled, 'Remounting preserves a pending approval');
                approval.callback({ ok: true, login: 'reviewer' });
                await wait();
                check(approve().disabled && approve().textContent === 'PR approuvee', 'Confirm success in the button');
                check(document.getElementById('gh-pr-reviewers-toast').textContent.includes('Revue Approve publiee'),
                    'Confirm publication in a toast');
                reply(request('4'), 'Approved fourth PR');
                await wait();
                root.innerHTML = '<div data-testid="sidebar-section-reviewers"></div>';
                await wait();
                check(approve().disabled, 'DOM replacement must not allow another approval after success');

                navigate('/example/private/pull/4/files');
                await wait();
                check(!panel(), 'No panel on the Files tab');
                navigate('/example/private/pull/4');
                window.dispatchEvent(new Event('popstate'));
                await wait();
                reply(request('4'), 'Back to conversation');
                await wait();
                check(hasLabel('Back to conversation'), 'Restore panel when returning to Conversation');

                route.pathname = '/example/private/pull/5';
                await wait(600);
                reply(request('5'), 'Fifth PR');
                await wait();
                check(hasLabel('Fifth PR'), 'Detect a URL change even without a DOM mutation or navigation event');

                panel().querySelector('.gh-pr-panel__refresh').click();
                reply(request('5'), '', {
                    members: [
                        ...['alice', 'bob', 'charlie'].map(login => ({ login, label: login, status: 'idle' })),
                        { login: 'away', label: 'Away', status: 'unavailable' }
                    ], candidates: ['alice', 'bob', 'charlie']
                });
                await wait();
                const subsetButton = panel().querySelector('.gh-pr-random--subset');
                check(subsetButton.previousElementSibling.classList.contains('gh-pr-random'), 'Place the secondary button below the original draw');
                subsetButton.click();
                let picker = document.getElementById('gh-pr-reviewer-picker');
                check(picker.open, 'Open a modal selector');
                check(picker.querySelectorAll('input').length === 3, 'Only offer eligible people');
                const beforeSelection = requests.length;
                let submit = picker.querySelector('button[type="submit"]');
                check(submit.disabled, 'An empty selection cannot start a draw');
                picker.querySelector('input').click();
                check(!submit.disabled && submit.textContent.includes('1 personne'), 'Update selected count');
                picker.querySelector('input').click();
                check(submit.disabled, 'Disable the draw when everything is unchecked');
                picker.querySelector('.gh-pr-picker__cancel').click();
                await wait();
                check(!document.getElementById('gh-pr-reviewer-picker'), 'Cancel closes the selector');
                check(requests.length === beforeSelection, 'Cancel must not make any API calls');

                subsetButton.click();
                picker = document.getElementById('gh-pr-reviewer-picker');
                picker.querySelector('input[value="bob"]').click();
                picker.querySelector('input[value="charlie"]').click();
                submit = picker.querySelector('button[type="submit"]');
                check(submit.textContent.includes('2 personnes'), 'Show the two selected participants');
                submit.click();
                const customDraw = request('5', 'ASSIGN_RANDOM');
                check(JSON.stringify(customDraw.payload.logins) === '["bob","charlie"]', 'Send exactly the checked logins');
                check(!document.getElementById('gh-pr-reviewer-picker'), 'Close after confirming');
                check(panel().querySelector('.gh-pr-random__label').textContent !== '@alice', 'Animate only selected logins');
                customDraw.callback({ ok: false, error: 'Test failure' });
                await wait(1000);
                check(!subsetButton.disabled, 'Allow retry after a failed draw');
                check(document.getElementById('gh-pr-reviewers-toast').textContent.includes('Test failure'), 'Surface draw failures');

                subsetButton.click();
                check(document.getElementById('gh-pr-reviewer-picker').open, 'Can reopen the selector');
                navigate('/example/private/pulls', 'soft-nav:end');
                await wait();
                check(!document.getElementById('gh-pr-reviewer-picker'), 'Close selector when leaving the PR');
                check(!panel(), 'Remove panel when returning to the list');
                document.body.dataset.result = 'passed';
            })().catch(error => {
                document.body.dataset.result = 'failed';
                document.body.append(document.createTextNode(error.stack));
            });
            </script></body></html>`;
    runBrowserFixture(fixture);
});

test('toolbar popup supports custom participants even when the team list is hidden', {
    skip: !process.env.CHROME_BIN && 'Set CHROME_BIN to run the browser regression test'
}, () => {
    const source = ['reviewer-picker.js', 'popup.js'].map((file) =>
        readFileSync(path.join(ROOT, file), 'utf8')).join('\n');
    const html = readFileSync(path.join(ROOT, 'popup.html'), 'utf8')
        .replace(/<script src="[^"]+"><\/script>/g, '')
        .replace('<link rel="stylesheet" href="reviewer-picker.css" />',
            `<style>${readFileSync(path.join(ROOT, 'reviewer-picker.css'), 'utf8')}</style>`);
    const script = `<script>
        const requests = [];
        const board = {
            ok: true, state: {},
            members: ['alice', 'bob', 'charlie'].map(login => ({ login, label: login, status: 'idle' })),
            candidates: ['alice', 'bob', 'charlie'],
            settings: { showTeam: false, showRandom: true, addReviewer: true }
        };
        window.chrome = {
            tabs: { query: async () => [{ url: 'https://github.com/example/private/pull/42' }] },
            runtime: {
                sendMessage(message, callback) {
                    requests.push(message);
                    callback(message.type === 'GET_BOARD' ? board : {
                        ...board, login: 'bob', done: ['revue demandee'], skipped: [], candidates: ['alice', 'charlie']
                    });
                },
                openOptionsPage() {}
            }
        };
        new Function(${JSON.stringify(source)})();
        const wait = () => new Promise(resolve => setTimeout(resolve, 40));
        function check(value, message) { if (!value) throw new Error(message); }
        (async () => {
            await wait();
            const subsetButton = document.getElementById('randomSubset');
            check(!subsetButton.hidden && !subsetButton.disabled, 'Keep custom draw when the team list is hidden');
            check(!document.getElementById('list').children.length, 'Respect hidden team setting');
            subsetButton.click();
            let picker = document.getElementById('gh-pr-reviewer-picker');
            picker.querySelector('input[value="bob"]').click();
            picker.querySelector('input[value="charlie"]').click();
            picker.querySelector('button[type="submit"]').click();
            check(subsetButton.disabled && document.getElementById('random').disabled, 'Disable both draws while a request is pending');
            await wait();
            const draw = requests.at(-1);
            check(draw.type === 'ASSIGN_RANDOM', 'Use the shared random assignment');
            check(JSON.stringify(draw.payload.logins) === '["bob","charlie"]', 'Send the selected subset from the toolbar');
            check(document.getElementById('message').textContent.includes('@bob'), 'Show the chosen person');
            subsetButton.click();
            picker = document.getElementById('gh-pr-reviewer-picker');
            check(picker.querySelectorAll('input').length === 2, 'Use refreshed eligible people');
            check(!picker.querySelector('input:checked'), 'The selection is one-off');
            picker.close();
            await wait();
            check(!document.getElementById('gh-pr-reviewer-picker'), 'Remove a natively closed dialog');
            document.getElementById('random').click();
            await wait();
            check(!Object.hasOwn(requests.at(-1).payload, 'logins'), 'The normal draw must not retain a previous subset');
            document.body.dataset.result = 'passed';
        })().catch(error => {
            document.body.dataset.result = 'failed';
            document.body.append(document.createTextNode(error.stack));
        });
        </script>`;
    runBrowserFixture(html.replace('</body>', `${script}</body>`));
});
