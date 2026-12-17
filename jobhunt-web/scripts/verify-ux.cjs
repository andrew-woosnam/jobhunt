const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.UX_PREVIEW_URL || 'http://127.0.0.1:8787';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname), 'Only local previews may be tested');
const output = process.env.UX_OUTPUT || path.resolve(__dirname, '../../docs/ux/verification');
fs.mkdirSync(output, { recursive: true });
const checks = [];
const check = (label, test) => {
	assert.ok(test, label);
	checks.push(label);
};
(async () => {
	const browser = await chromium.launch();
	const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	const data = async () => {
		const r = await page.request.get(base + '/api/workspace');
		assert.equal(r.status(), 200);
		return r.json();
	};
	const initial = await data();
	check(
		'Synthetic local fixture guard',
		initial.listings.length === 16 && initial.listings.every((r) => r.apply_url.startsWith('https://example.com/apply/')),
	);
	const row = (id) => page.locator(`[data-job="${id}"]`);
	const jobIds = (view) => view.locator('[data-job]').evaluateAll((rows) => rows.map((row) => Number(row.dataset.job)));
	const sortBy = async (mode) => {
		await page.locator('[data-qmenu="sort"]').click();
		await page.locator(`[data-qsort="${mode}"]`).click();
	};
	const selected = () => page.locator('.job.selected').getAttribute('data-job');
	const settled = () =>
		page.waitForFunction(() => !document.querySelector('#main[aria-busy="true"]') && document.querySelector('.workspace'));
	const toast = (label) => page.locator('#toast').filter({ hasText: label }).waitFor({ state: 'visible' });
	const undo = async () => {
		await page.locator('#toast button').click();
		await toast('Change undone');
	};
	const confirm = () => page.locator('#confirm-modal').click();
	await page.goto(base);
	await settled();
	// Listing 4 has a Strong override and no form. Listing 8 is ready with Good fit.
	assert.deepEqual(await jobIds(page), [5, 1, 3, 2, 4, 8, 10, 6, 7, 9]);
	checks.push('Smart priority orders by effective fit, remaining answers and recency, including unknown effort');
	await sortBy('remaining');
	assert.deepEqual((await jobIds(page)).slice(0, 3).sort(), [1, 5, 8]);
	await sortBy('floor');
	assert.deepEqual((await jobIds(page)).slice(0, 5).sort(), [1, 2, 4, 6, 7]);
	await sortBy('ceiling');
	assert.deepEqual((await jobIds(page)).slice(0, 5), [7, 1, 2, 3, 4]);
	await sortBy('recent');
	assert.deepEqual(await jobIds(page), [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
	await sortBy('fit');
	assert.deepEqual((await jobIds(page)).slice(0, 5).sort(), [1, 2, 3, 4, 5]);
	checks.push('Alternative Queue sorts retain their primary ordering');
	await page.getByRole('button', { name: 'Filter jobs', exact: true }).click();
	await page.locator('[data-qfilter="Strong fit only"]').check();
	await page.locator('[data-qfilter="Awaiting form"]').check();
	assert.deepEqual(await jobIds(page), [4]);
	checks.push('Strong fit and awaiting form filters include the manual override');
	await page.locator('[data-qfilter="Awaiting form"]').uncheck();
	await page.locator('[data-qfilter="Ready to apply"]').check();
	await page.getByRole('button', { name: 'Filter jobs', exact: true }).click();
	await page.getByRole('searchbox').fill('Tailscale');
	check('Combined search and filters', (await page.locator('.job').count()) === 1);
	await sortBy('ceiling');
	check('Sort selection persisted', (await page.locator('[data-qmenu="sort"]').getAttribute('title')) === 'Sort: Highest salary ceiling');
	await page.locator('[data-remove-filter="Ready to apply"]').click();
	await page.locator('[data-remove-filter="Strong fit only"]').click();
	await page.getByRole('searchbox').fill('');
	await sortBy('priority');
	await row(2).click();
	check('First unanswered question expanded', (await page.locator('[data-question="3"]').getAttribute('aria-expanded')) === 'true');
	await page.locator('#answer-3').fill('Synthetic saved UX answer');
	await page.getByRole('tab', { name: 'Fit', exact: true }).click();
	await page.getByRole('tab', { name: 'Application', exact: true }).click();
	check('Unsaved editor survives tab changes', (await page.locator('#answer-3').inputValue()) === 'Synthetic saved UX answer');
	await page.locator('[data-save="3"]').click();
	await toast('Answer saved');
	let saved = await data();
	check(
		'Answer persisted to actual local D1',
		saved.questions.find((q) => q.listing_id === 2 && q.position === 3).draft_answer === 'Synthetic saved UX answer',
	);
	check(
		'Readiness reflects persisted save',
		(await row(2).locator('.strip').getAttribute('aria-label')) === '4 of 5 answers drafted; 1 remaining',
	);
	await page.locator('[data-copy="3"]').click();
	await toast('Answer copied');
	check('Clipboard contains draft', (await page.evaluate(() => navigator.clipboard.readText())) === 'Synthetic saved UX answer');
	await page.locator('#answer-3').fill('');
	await page.locator('[data-save="3"]').click();
	await toast('Answer saved');
	await row(1).click();
	await page.getByRole('button', { name: 'Mark as applied', exact: true }).click();
	await page.locator('#applied-date').fill('2026-12-08');
	await confirm();
	await toast('Tailscale: applied');
	check('Automatic progression selects another eligible listing', (await selected()) === '3');
	check('Applied date persisted', (await data()).listings.find((r) => r.id === 1).applied_on === '2026-12-08');
	await undo();
	check('Undo restores unapplied state in D1', (await data()).listings.find((r) => r.id === 1).status === null);
	for (const action of ['closed', 'dismissed']) {
		await row(2).click();
		await page.getByRole('button', { name: 'More actions', exact: true }).click();
		await page.locator(`[data-action="${action}"]`).click();
		await confirm();
		await toast(action === 'closed' ? 'posting closed' : 'dismissed');
		const record = (await data()).listings.find((r) => r.id === 2);
		check(
			action + ' persisted independently',
			record[action === 'closed' ? 'closed_at' : 'dismissed_at'] !== null && record.status === null,
		);
		await undo();
	}
	await row(5).click();
	check(
		'Zero-question forms default to Description',
		(await page.getByRole('tab', { name: 'Description' }).getAttribute('aria-selected')) === 'true',
	);
	await page.getByRole('tab', { name: 'Application', exact: true }).click();
	check(
		'Verified empty form has distinct state',
		await page
			.locator('#detail')
			.textContent()
			.then((s) => s.includes('No additional application questions')),
	);
	await row(9).click();
	check(
		'Unavailable form defaults to Description',
		(await page.getByRole('tab', { name: 'Description' }).getAttribute('aria-selected')) === 'true',
	);
	check('An empty salary record is labeled not recorded', (await row(9).locator('.salary-lane').getAttribute('aria-label')) === 'Salary not recorded');
	await page.locator('[data-qmenu="filter"]').click();
	await page.locator('[data-qfilter="Salary unavailable"]').check();
	check('Salary filter finds records without usable bounds', (await page.locator('.job').count()) === 1 && (await row(9).count()) === 1);
	await page.locator('[data-qfilter="Salary unavailable"]').uncheck();
	await page.locator('[data-qmenu="filter"]').click();
	await page.locator('[data-nav="history"]').click();
	assert.deepEqual(await jobIds(page), [14, 15, 16, 13, 12, 11]);
	checks.push('History remains ordered by recorded date and listing ID');
	await row(11).click();
	await page.getByRole('button', { name: 'More actions', exact: true }).click();
	await page.getByRole('button', { name: 'Mark as unapplied', exact: true }).click();
	await confirm();
	await toast('marked as unapplied');
	check('History correction removes the application and returns an open listing to Queue',
		(await data()).listings.find((r) => r.id === 11).status === null && (await row(11).count()) === 0);
	await undo();
	const restored = (await data()).listings.find((r) => r.id === 11);
	const original = initial.listings.find((r) => r.id === 11);
	check('Undo restores the historical application with a fresh ID',
		Number.isSafeInteger(restored.application_id) && restored.application_id !== original.application_id);
	assert.deepEqual(restored, { ...original, application_id: restored.application_id });
	await page.locator('#change-status').selectOption('Interviewing');
	await confirm();
	await toast('interviewing');
	check(
		'History lifecycle persists without closure',
		(await data()).listings.find((r) => r.id === 11).status === 'Interviewing' &&
			(await data()).listings.find((r) => r.id === 11).closed_at === null,
	);
	await undo();
	await page.getByRole('button', { name: 'More actions', exact: true }).click();
	await page.locator('[data-action="posting"]').click();
	await confirm();
	await toast('posting closed');
	check('Posting closure preserves application outcome', (await data()).listings.find((r) => r.id === 11).status === 'Applied');
	await undo();
	await page.locator('[data-status-filter="Applied"]').click();
	check(
		'History status toggles independently',
		(await row(11).count()) === 0 && (await page.locator('[data-status-filter="Interviewing"]').getAttribute('aria-pressed')) === 'true',
	);
	await page.locator('[data-action="reset-filters"]').click();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.locator('#screening').click();
	await page.locator('#profile-company').selectOption('1');
	await page.locator('[name="approved"]').selectOption('0');
	await page.getByRole('button', { name: 'Save changes', exact: true }).click();
	await toast('Company decision saved');
	check('Company exclusion persists on existing record', (await data()).companies.find((c) => c.id === 1).approved === 0);
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.locator('#screening').click();
	await page.locator('#profile-company').selectOption('1');
	await page.locator('[name="approved"]').selectOption('1');
	await page.getByRole('button', { name: 'Save changes', exact: true }).click();
	await toast('Company decision saved');
	await page.locator('[data-nav="queue"]').click();
	const divider = page.getByRole('separator');
	await divider.focus();
	await page.keyboard.press('ArrowRight');
	check('Keyboard pane resizing', (await divider.getAttribute('aria-valuenow')) === '34');
	await page.reload();
	await settled();
	check('Pane width remembered', (await divider.getAttribute('aria-valuenow')) === '34');
	await divider.dblclick();
	check('Pane reset', (await divider.getAttribute('aria-valuenow')) === '32');

	await page.locator('[data-nav="queue"]').click();
	await page.getByRole('searchbox').fill('Tailscale');
	await page.goto(base + '/listings/2');
	await settled();
	check('Direct link opens the requested listing despite saved search', (await page.locator('#detail h2').textContent()) === 'Temporal');
	await page.getByRole('searchbox').fill('');
	await row(2).click();
	await page.getByRole('tab', { name: 'Application', exact: true }).focus();
	await page.keyboard.press('ArrowRight');
	check(
		'Keyboard moves between detail tabs',
		(await page.getByRole('tab', { name: 'Description' }).getAttribute('aria-selected')) === 'true',
	);
	await page.keyboard.press('ArrowLeft');
	await page.locator('#answer-3').fill('Older unsaved browser edit');
	const question = initial.questions.find((q) => q.listing_id === 2 && q.position === 3);
	const writeDraft = (before, after) =>
		page.request.post(base + '/api/workspace/change', {
			headers: { Origin: base },
			data: { kind: 'question', id: question.id, before: { draft_answer: before }, after: { draft_answer: after } },
		});
	assert.equal((await writeDraft(question.draft_answer, 'Newer draft from another editor')).status(), 200);
	await row(1).click();
	await page.getByRole('button', { name: 'Mark as applied', exact: true }).click();
	await confirm();
	await toast('Tailscale: applied');
	await undo();
	await row(2).click();
	await page.locator('[data-question="3"]').click();
	check('Workspace refresh preserves an unsaved edit', (await page.locator('#answer-3').inputValue()) === 'Older unsaved browser edit');
	await page.locator('[data-save="3"]').click();
	await toast('Record changed');
	check(
		'Refreshed stale editor cannot overwrite the newer draft',
		(await data()).questions.find((q) => q.id === question.id).draft_answer === 'Newer draft from another editor',
	);
	await page.locator('#answer-3').fill('Newer draft from another editor');
	assert.equal((await writeDraft('Newer draft from another editor', question.draft_answer)).status(), 200);
	await page.goto(base);
	await settled();
	const pane = await divider.boundingBox();
	await page.mouse.move(pane.x + pane.width / 2, pane.y + 100);
	await page.mouse.down();
	await page.mouse.move(pane.x + 80, pane.y + 100, { steps: 8 });
	await page.mouse.up();
	check('Pointer drags pane divider', Number(await divider.getAttribute('aria-valuenow')) > 32);
	await divider.dblclick();
	const big = await context.newPage();
	big.on('pageerror', (e) => errors.push(e.message));
	const tall = structuredClone(initial);
	for (let i = 101; i < 140; i++) tall.listings.push({ ...tall.listings[8], id: i });
	tall.listings[1].notes = 'Synthetic wrapped listing notes.\n'.repeat(100);
	await big.route('**/api/workspace', (r) => r.fulfill({ json: tall }));
	await big.goto(base + '/#queue/2');
	await big.getByRole('tab', { name: 'Description' }).click();
	check(
		'Panes scroll independently',
		await big.evaluate(() => {
			const list = document.getElementById('list'),
				detail = document.getElementById('detail-scroll');
			list.scrollTop = 200;
			const first = list.scrollTop > 0 && detail.scrollTop === 0;
			detail.scrollTop = 200;
			return first && detail.scrollTop > 0 && list.scrollTop === 200;
		}),
	);
	const settings = big.getByRole('button', { name: 'Settings', exact: true });
	const radio = (name) => big.getByRole('radio', { name, exact: true });
	const background = () => big.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor);
	await big.emulateMedia({ colorScheme: 'light' });
	const light = await background();
	await big.emulateMedia({ colorScheme: 'dark' });
	const dark = await background();
	await settings.click();
	check('System follows live appearance changes by default', light !== dark && (await radio('System').isChecked()));
	await big.keyboard.press('ArrowDown');
	check('Keyboard selects Light on a dark system', (await radio('Light').isChecked()) && (await background()) === light);
	await big.keyboard.press('Escape');
	check('Escape returns focus to Settings', await settings.evaluate((button) => button === document.activeElement));
	check(
		'Appearance changes preserve both pane positions',
		await big.evaluate(() => document.getElementById('list').scrollTop === 200 && document.getElementById('detail-scroll').scrollTop === 200),
	);
	await big.reload();
	await settings.click();
	check('Light survives reload', (await radio('Light').isChecked()) && (await background()) === light);
	await radio('Dark').check();
	await big.emulateMedia({ colorScheme: 'light' });
	check('Dark overrides a live system change', (await background()) === dark);
	await big.route('**/app.js', (route) => route.abort(), { times: 1 });
	await big.reload();
	check('Dark is restored before workspace startup', (await background()) === dark);
	await big.reload();
	await settings.click();
	assert.ok(await radio('Dark').isChecked());
	await radio('System').check();
	assert.equal(await background(), light);
	await big.emulateMedia({ colorScheme: 'dark' });
	check('System resumes following changes', (await background()) === dark);
	await big.reload();
	await settings.click();
	check('System survives reload', await radio('System').isChecked());
	await big.evaluate(() => localStorage.setItem('jobhunt-theme', 'invalid'));
	await big.reload();
	await settings.click();
	check('Invalid appearance falls back to System', (await radio('System').isChecked()) && (await background()) === dark);
	await big.addInitScript(() => {
		Object.defineProperty(window, 'localStorage', {
			get() {
				throw new DOMException('Storage unavailable', 'SecurityError');
			},
		});
	});
	await big.goto(base + '/listings/2');
	await big.getByRole('button', { name: 'Filter jobs', exact: true }).click();
	await big.locator('[data-qfilter="Salary recorded"]').check();
	await big.getByRole('button', { name: 'Filter jobs', exact: true }).click();
	const draft = big.locator('#answer-3');
	await draft.fill('Unsaved theme test');
	const editor = await draft.elementHandle();
	await settings.click();
	await radio('Light').check();
	check(
		'Blocked storage permits switching without replacing the filtered workspace or draft',
		(await background()) === light &&
			(await big.locator('[data-remove-filter="Salary recorded"]').isVisible()) &&
			(await big.locator('.job.selected').getAttribute('data-job')) === '2' &&
			(await editor.evaluate((el) => el.isConnected)) &&
			(await draft.inputValue()) === 'Unsaved theme test',
	);
	await big.close();
	for (const [name, width, height] of [
		['desktop', 1440, 900],
		['laptop', 1280, 800],
		['mobile', 390, 844],
	]) {
		await page.setViewportSize({ width, height });
		if (name === 'mobile') await page.evaluate(() => sessionStorage.removeItem('jobhunt-view'));
		await page.goto(base + (name === 'mobile' ? '' : '/#queue/1'));
		await settled();
		await page.mouse.click(2, 2);
		await page.screenshot({ path: path.join(output, `implementation-${name}.png`) });
		await row(2).click();
		await page.screenshot({ path: path.join(output, `implementation-${name}-detail.png`) });
		check(name + ' no horizontal overflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
		if (name === 'mobile') {
			check('Mobile detail replaces queue', (await page.locator('.queue').isHidden()) && (await page.locator('.detail').isVisible()));
			await page.locator('[data-action="back"]').click();
			check('Mobile back restores queue', (await page.locator('.queue').isVisible()) && (await page.locator('.detail').isHidden()));
		}
	}
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto(base + '/#queue/1');
	await settled();
	await page.mouse.click(2, 2);
	await page.screenshot({ path: path.join(output, 'implementation-desktop-selected.png') });
	await page.locator('[data-qmenu="filter"]').click();
	await page.locator('[data-qfilter="Ready to apply"]').check();
	await page.locator('[data-qfilter="Strong fit only"]').check();
	await page.mouse.click(2, 2);
	await page.locator('[data-qmenu="filter"]').click();
	await page.screenshot({ path: path.join(output, 'implementation-filters.png') });
	await page.locator('[data-nav="history"]').click();
	await row(11).click();
	await page.screenshot({ path: path.join(output, 'implementation-history.png') });
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.locator('#screening').click();
	await page.screenshot({ path: path.join(output, 'implementation-settings.png') });
	await page.keyboard.press('Escape');
	const edge = await context.newPage();
	const edgeData = structuredClone(initial);
	edgeData.listings.push(
		{ ...initial.listings[4], id: 17, fit: 'Stretch' },
		{ ...initial.listings[8], id: 18, fit: 'Stretch' },
		{ ...initial.listings[4], id: 19, fit: null },
	);
	edgeData.listings[0].salary_max = 5000000;
	edgeData.listings[1].salary_min = null;
	edgeData.listings[1].salary_max = 0;
	edgeData.listings[2].salary_min = edgeData.listings[2].salary_max + 1;
	edgeData.listings[0].title = '<img src=x onerror="window.injected=true">';
	edgeData.listings[10].status = '\"><img src=x onerror="window.injected=true">';
	await edge.route('**/api/workspace', (r) => r.fulfill({ json: edgeData }));
	await edge.goto(base);
	await edge.locator('.job').first().waitFor();
	assert.deepEqual((await jobIds(edge)).slice(-4), [9, 17, 18, 19]);
	checks.push('Good awaiting form precedes Stretch, and Stretch awaiting form precedes unassessed ready');
	const outlier = edge.locator('[data-job="1"] .salary-fill');
	check('An explicit zero still produces a one-sided bound', (await edge.locator('[data-job="2"] .salary-point').count()) === 1);
	check('A reversed range is flagged for review and excluded from the scale', (await edge.locator('[data-job="3"] .salary-lane').getAttribute('aria-label')) === 'Salary needs review' && (await edge.locator('[data-job="3"] .salary-fill').count()) === 0);
	check('Outlier salary remains within shared scale', await outlier.getAttribute('style').then((s) => s.includes('width:96.4%')));
	let trace = await outlier.getAttribute('style');
	await edge.getByRole('searchbox').fill('Tailscale');
	check('Salary scale stable during filtering', (await outlier.getAttribute('style')) === trace);
	await edge.getByRole('searchbox').fill('');
	await edge.locator('[data-nav="history"]').click();
	check('Untrusted custom statuses escaped', (await edge.locator('.history-tools img').count()) === 0);
	await edge.locator('[data-nav="queue"]').click();
	await edge.locator('[data-job="1"]').click();
	check('Untrusted titles escaped', (await edge.locator('#detail img').count()) === 0 && (await edge.evaluate(() => !window.injected)));
	await edge.getByRole('searchbox').fill('zz no result');
	check('Empty state', (await edge.locator('#list').textContent()) === 'No matching listings');
	await edge.unroute('**/api/workspace');
	let respond;
	const waiting = new Promise((resolve) => {
		respond = resolve;
	});
	await edge.route('**/api/workspace', async (r) => {
		await waiting;
		await r.fulfill({ status: 503, body: 'Unavailable' });
	});
	await edge.goto(base);
	check('Loading status is visible while data is pending', await edge.locator('#main[aria-busy="true"]').getByRole('status').isVisible());
	respond();
	await edge.getByRole('button', { name: 'Retry', exact: true }).waitFor();
	check(
		'Load error has real retry',
		await edge
			.locator('[role="alert"]')
			.textContent()
			.then((t) => t.includes('503')),
	);
	await edge.unroute('**/api/workspace');
	await edge.getByRole('button', { name: 'Retry', exact: true }).click();
	await edge.locator('.workspace').waitFor();

	// Companies shares the workspace navigation and editor. Use the actual local D1 snapshot first.
	const directory = await browser.newPage({ viewport: { width: 1280, height: 800 } });
	directory.on('pageerror', e => errors.push(e.message));
	const company = id => directory.locator(`[data-company="${id}"]`);
	const summary = filter => directory.locator(`[data-company-filter="${filter}"]`);
	const filter = directory.getByLabel('Filter companies');
	const search = directory.getByRole('searchbox');
	const ids = () => directory.locator('[data-company]').evaluateAll(rows => rows.map(r => +r.dataset.company));
	await directory.goto(base);
	await directory.locator('.job').first().waitFor();
	await directory.locator('[data-job="2"]').click();
	await directory.locator('#answer-3').fill('Unsaved synthetic Companies check');
	await directory.locator('[data-nav="companies"]').click();
	await company(1).waitFor();
	check('Companies navigation and default order', new URL(directory.url()).pathname === '/companies' &&
		await directory.locator('[data-nav="companies"][aria-current="page"]').isVisible() &&
		JSON.stringify(await ids()) === JSON.stringify([5,7,12,6,13,4,8,3,1,2]));
	const snapshot = await (await directory.request.get(base + '/api/companies')).json();
	const queueIds = (await (await directory.request.get(base + '/api/listings')).json()).map(l => l.id);
	assert.deepEqual(snapshot.companies.flatMap(c => c.queue.map(l => l.id)).sort(), queueIds.sort());
	check('Queue counts match the active API including zero', await company(12).locator('td').last().innerText() === '0');
	check('Gaps start collapsed', !(await directory.locator('#missing').evaluate(d => d.open)));
	await directory.locator('#missing-label').click();
	check('Only approved enrollment gaps appear below the directory', (await directory.locator('#missing-rows div').count()) === 2);
	await filter.selectOption('missing');
	assert.deepEqual(await ids(), [11,14]);
	await filter.selectOption('all');
	check('Excluded boards and unreviewed companies stay outside health totals',
		(await company(15).innerText()).includes('Excluded') && (await company(16).innerText()).includes('Unreviewed'));
	await summary('attention').click();
	check('Summary filters synchronize with selector', await filter.inputValue() === 'attention' &&
		await summary('attention').getAttribute('aria-pressed') === 'true');
	await search.fill('tools');
	assert.deepEqual(await ids(), [8]);
	check('Mixed board exception and legacy reason are immediately visible', (await company(8).innerText()).includes('Reason not recorded'));
	await search.fill('unmatched');
	check('Company search empty state', await directory.getByText('No companies match').isVisible());
	await search.fill('');
	await summary('monitored').click();
	await directory.locator('[data-company-sort="queue"]').click();
	check('Descending Queue sort places empty queues last', (await ids()).at(-1) === 13);
	await directory.locator('[data-company-sort="refresh"]').click();
	check('Newest complete refresh first', (await ids())[0] === 1);
	await directory.locator('[data-company-sort="refresh"]').click();
	check('Oldest complete refresh first', (await ids())[0] === 5);
	const expand = company(8).getByRole('button');
	await expand.focus();
	await directory.keyboard.press('Enter');
	check('Keyboard expansion keeps focus and shows both boards', await expand.evaluate(b => b === document.activeElement) &&
		await expand.getAttribute('aria-expanded') === 'true' && await directory.locator('.board').count() === 2);
	await company(1).getByRole('button').press('Space');
	check('Only one expanded row with careers and direct listing links', await expand.getAttribute('aria-expanded') === 'false' &&
		await directory.locator('#company-info a[href="/listings/1"]').isVisible() &&
		await directory.locator('#company-info a[href="https://example.com/careers"]').isVisible());
	await directory.locator('#edit-company').click();
	check('Company editor preselects the expanded record', await directory.locator('#profile-company').inputValue() === '1');
	const saveApproval = async value => {
		await directory.locator('select[name="approved"]').selectOption(value);
		await directory.getByRole('button', { name: 'Save changes' }).click();
		await directory.locator('#profile-form').waitFor({ state: 'hidden' });
	};
	await saveApproval('0');
	check('Removing approval removes the company from monitoring', !(await company(1).count()));
	await filter.selectOption('all');
	await company(1).getByRole('button').click();
	await directory.locator('#edit-company').click();
	await saveApproval('1');
	await summary('monitored').click();
	check('Reapproving restores monitoring without losing enrollment', await company(1).isVisible());
	await directory.locator('[data-nav="history"]').click();
	await directory.locator('.hist-row').first().waitFor();
	await directory.locator('[data-nav="queue"]').click();
	await directory.locator('.job').first().waitFor();
	await directory.locator('[data-job="2"]').click();
	check('Returning via History and Queue preserves unsaved answers',
		await directory.locator('#answer-3').inputValue() === 'Unsaved synthetic Companies check');
	await directory.locator('#answer-3').fill(initial.questions.find(q => q.listing_id === 2 && q.position === 3).draft_answer || '');

	// Fix eligibility offsets so the local preview can be reused after a claim expires.
	const board = id => snapshot.companies.find(c => c.id === id).boards[0];
	const stamp = h => new Date(snapshot.now + h * 3600000).toISOString();
	board(5).next_check_at = stamp(2);
	board(4).next_check_at = stamp(1);
	for (const [id, hours] of [[1,3],[3,21],[7,12],[12,11]]) {
		const c = snapshot.companies.find(c => c.id === id);
		c.status = 'current';
		c.lastSuccess = snapshot.now - hours * 3600000;
		Object.assign(board(id), { state: id === 7 ? 'active' : 'recent', last_success_at: stamp(-hours),
			next_check_at: stamp(id === 7 ? 0.2 : 48 - hours) });
	}
	await directory.route('**/api/companies', route => route.fulfill({ json: snapshot }));
	await directory.goto(base + '/companies');
	await company(5).waitFor();
	check('Summary partitions monitored companies', await summary('monitored').locator('strong').innerText() === '10' &&
		await summary('attention').locator('strong').innerText() === '6' && await summary('current').locator('strong').innerText() === '4');
	check('Retry and import eligibility differ', (await company(5).innerText()).includes('Retry eligible in 2h') &&
		(await company(4).innerText()).includes('Next check eligible in 1h'));
	check('Claims never show the old failure or a lease as eligibility',
		(await company(7).innerText()).includes('Refresh in progress') && !/eligible|failed/.test(await company(7).innerText()) &&
		(await company(13).innerText()).includes('Retry eligible now'));
	check('Waiting and due are distinct from a failure', (await company(6).innerText()).includes('Awaiting first refresh') &&
		(await company(2).innerText()).includes('Refresh due') && (await company(2).innerText()).includes('hourly run'));
	for (const [width, height] of [[1440,900],[1280,800],[390,844],[320,740]]) {
		await directory.setViewportSize({ width, height });
		check('Directory fits at ' + width, await directory.evaluate(() => document.body.scrollWidth <= innerWidth &&
			document.querySelector('#main').scrollWidth <= innerWidth));
	}
	await directory.emulateMedia({ colorScheme: 'dark' });
	await company(5).getByRole('button').click();
	await directory.locator('.board summary').click();
	check('Mobile technical details are readable', await directory.getByText('Discovered to date').isVisible() &&
		await directory.evaluate(() => document.querySelector('#main').scrollWidth <= innerWidth));
	await summary('current').click();
	check('Recent count matches filtered rows', (await ids()).length === Number(await summary('current').locator('strong').innerText()));
	snapshot.companies = [];
	await directory.reload();
	await directory.getByText('No companies recorded').waitFor();
	await directory.unroute('**/api/companies');
	await directory.route('**/api/companies', r => r.fulfill({ status: 503 }));
	await directory.reload();
	await directory.getByRole('alert').waitFor();
	check('Unavailable monitoring data never appears as zero', !(await summary('monitored').count()));
	await directory.unroute('**/api/companies');
	await directory.getByRole('button', { name: 'Retry' }).click();
	await company(1).waitFor();
	await company(1).getByRole('button').click();
	await directory.locator('#company-info a[href="/listings/1"]').click();
	await directory.locator('.mobile-detail').waitFor();
	check('Company listing opens the correct mobile Queue detail', await directory.locator('#detail h2').innerText() === 'Tailscale');
	await directory.close();

	await verifyExperience(browser, errors);

	const prototype = path.resolve(__dirname, '../../docs/ux/prototype.html');
	if (fs.existsSync(prototype)) {
		const reference = await browser.newPage({ viewport: { width: 1440, height: 900 } });
		const referenceUrl = pathToFileURL(prototype).href;
		for (const [name, width, height] of [
			['desktop', 1440, 900],
			['laptop', 1280, 800],
			['mobile', 390, 844],
		]) {
			await reference.setViewportSize({ width, height });
			await reference.goto(referenceUrl);
			await reference.locator('.job').first().waitFor();
			await reference.screenshot({ path: path.join(output, 'reference-' + name + '.png') });
			await reference.locator('[data-job="2"]').click();
			await reference.screenshot({ path: path.join(output, 'reference-' + name + '-detail.png') });
		}
		await reference.setViewportSize({ width: 1440, height: 900 });
		await reference.goto(referenceUrl);
		await reference.locator('[data-qmenu="filter"]').click();
		await reference.locator('[data-qfilter="Ready to apply"]').check();
		await reference.locator('[data-qfilter="Strong fit only"]').check();
		await reference.screenshot({ path: path.join(output, 'reference-filters.png') });
		await reference.locator('[data-nav="history"]').click();
		await reference.locator('[data-job="11"]').click();
		await reference.screenshot({ path: path.join(output, 'reference-history.png') });
		await reference.locator('#preferences').click();
		await reference.locator('#screening').click();
		await reference.screenshot({ path: path.join(output, 'reference-settings.png') });
	}
	const after = await data();
	check(
		'Workflow tests restored synthetic application and draft records',
		JSON.stringify(after.listings) === JSON.stringify(initial.listings.map((r) => r.id === 11 ? restored : r)) &&
			JSON.stringify(after.questions) === JSON.stringify(initial.questions) &&
			JSON.stringify(after.companies) === JSON.stringify(initial.companies),
	);
	check('No browser runtime errors', errors.length === 0);
	fs.writeFileSync(path.join(output, 'functional-results.json'), JSON.stringify({ checks, errors }, null, 2));
	console.log(`${checks.length} browser checks passed`);
	await browser.close();
})().catch((e) => {
	console.error(e);
	process.exit(1);
});

async function verifyExperience(browser, errors) {
	const book = await browser.newPage({ viewport: { width: 1280, height: 800 } });
	book.on('pageerror', e => errors.push(e.message));
	book.setDefaultTimeout(5000);
	const api = [];
	book.on('request', req => {
		const path = new URL(req.url()).pathname;
		if (path.startsWith('/api/')) api.push(path);
	});
	const entries = book.locator('#experience-list button');
	const search = book.locator('#experience-search');
	const note = book.locator('.note');
	const capture = name => book.screenshot({ path: path.join(output, 'experience-' + name + '.png') });
	await book.goto(base);
	await book.locator('.job').first().waitFor();
	check('Queue loads no experiences', !api.includes('/api/experience'));
	await book.locator('[data-nav="experience"]').click();
	await search.waitFor();
	check('Experience navigation and role grouping', new URL(book.url()).pathname === '/experience' &&
		await book.locator('#experience-list h2').count() === 3 && await entries.count() === 5 &&
		await entries.filter({ hasText: 'Needs detail' }).count() === 2);
	check('Long note has headings, lists, dates and visible caveats', await note.locator('h3').count() === 1 &&
		await note.locator('ol li').count() === 3 && await note.locator('article > ul li').count() === 3 &&
		(await note.innerText()).includes('2023-09 – Present') && (await note.locator('.note-caveats').innerText()).includes('bench tests'));
	await capture('desktop');
	await note.getByText('Sources', { exact: true }).click();
	await note.getByText('Employment context', { exact: true }).click();
	await note.locator('details').last().scrollIntoViewIfNeeded();
	check('Sources and shared context expand', (await note.innerText()).includes('Lab notebook') && (await note.innerText()).includes('radio links'));
	await capture('sources');
	for (const [term, count] of [['dRoPoUtS', 1], ['DIAGNOSTIC VIEW', 1], ['boot COUNTER', 1], ['ALDER', 3], ['idempotency', 1], ['Retired notebook', 0]]) {
		await search.fill(term);
		check('Experience search for ' + term, await entries.count() === count);
	}
	check('No results clear detail and search needs no requests', await book.getByText('No matching experiences.').isVisible() &&
		await note.innerText() === '' && api.filter(p => p === '/api/experience').length === 1);
	await search.fill('');
	await entries.filter({ hasText: 'Calibrating' }).click();
	check('Previous role preserves precision', (await note.innerText()).includes('Systems engineer · 2021 – 2023-08'));
	await entries.filter({ hasText: 'legacy labels' }).click();
	await note.locator('summary').click();
	check('Literal markup is inert throughout the note', !(await note.locator('img,script,b,a,em').count()) &&
		(await note.innerText()).includes('<script>alert(2)</script>'));
	await entries.filter({ hasText: 'Catalog handoff' }).click();
	check('Minimal note excludes prior content', !(await note.locator('details,p,aside').count()) && (await note.innerText()).includes('Needs detail'));
	api.length = 0;
	await book.reload();
	await search.waitFor();
	assert.deepEqual(api, ['/api/experience']);
	await book.locator('#preferences').click();
	await book.locator('#screening').click();
	await book.locator('#profile-company').waitFor();
	await book.locator('#cancel-profile').click();
	check('Screening profile works on direct Experience visits', await search.isVisible() && api.at(-1) === '/api/companies');
	await book.locator('#preferences').click();
	await book.locator('[value="dark"]').check();
	await book.keyboard.press('Escape');
	await capture('dark');
	for (const width of [701, 471, 470, 390, 320]) {
		await book.setViewportSize({ width, height: 844 });
		check('Notebook fits at ' + width, await book.evaluate(() => ['.top', '.notebook', '.notebook .list'].every(selector => {
			const element = document.querySelector(selector);
			return element.scrollWidth <= element.clientWidth;
		})));
	}
	await book.setViewportSize({ width: 390, height: 844 });
	await capture('mobile');
	await entries.first().click();
	check('Mobile reader uses saved theme and fits', !await search.isVisible() &&
		await note.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight > el.clientHeight && getComputedStyle(el).colorScheme === 'dark'));
	await capture('mobile-detail');
	await book.locator('#preferences').click();
	await book.locator('[value="light"]').check();
	await book.keyboard.press('Escape');
	check('Light appearance updates the open mobile note', await note.evaluate(el => getComputedStyle(el).colorScheme === 'light'));
	await capture('mobile-light');
	await book.locator('#experience-back').click();
	check('Back returns focus to selection', await entries.first().evaluate(el => el === document.activeElement));
	await book.locator('[data-nav="history"]').click();
	await book.locator('.history-layout').waitFor();
	const libraryUrl = '**/api/experience?library=1';
	await book.route(libraryUrl, route => route.fulfill({ json: { records: [], employments: [] } }));
	await book.goto(base + '/experience');
	await book.getByText(/An existing employment record is required/).waitFor();
	check('Missing employment explains why Add is disabled', await book.locator('#add-experience').isDisabled());
	await book.unroute(libraryUrl);
	await book.route(libraryUrl, route => route.fulfill({ json: { records: [], employments: [{ id: 1, employer: 'Example', role: 'Developer' }] } }));
	await book.goto(base + '/experience');
	await book.getByText('No experiences recorded.').waitFor();
	await book.locator('#add-experience').click();
	check('Empty notebook offers roles for its first note', await book.locator('[name=employment_id] option').count() === 2);
	await book.unroute(libraryUrl);
	let release;
	const pending = new Promise(resolve => { release = resolve; });
	await book.route(libraryUrl, async route => {
		await pending;
		await route.fulfill({ status: 503 });
	}, { times: 1 });
	await book.reload();
	await book.getByText('Loading experiences…').waitFor();
	release();
	await book.getByRole('alert').waitFor();
	await book.getByText('Retry', { exact: true }).click();
	await search.waitFor();
	check('Empty, loading, error and retry recover to real rows', await entries.count() === 5);
	await verifyExperienceChanges(book, capture);
	await book.close();
}

async function verifyExperienceChanges(book, capture) {
	const snapshot = async () => (await book.request.get(base + '/api/experience?library=1')).json();
	const initial = await snapshot();
	assert.deepEqual(initial.records.filter(r => !r.archived_at).map(r => r.id).sort(), ['AS-002','AS-007','AS-012','MW-01','MW-03']);
	const change = '**/api/experience/change';
	const title = 'Synthetic trial ' + Date.now();
	const search = book.locator('#experience-search');
	const note = book.locator('.note');
	const form = book.locator('#experience-form');
	const input = key => form.locator(`[name="${key}"]`);
	const save = form.locator('[type=submit]');
	const cancel = book.locator('#cancel-experience');
	const desktop = { width: 1280, height: 800 };
	await book.setViewportSize(desktop);
	await book.locator('#add-experience').click();
	await input('employment_id').selectOption('1');
	await input('title').fill('   ');
	await save.click();
	check('Blank title blocks save', await input('title').evaluate(el => !el.validity.valid));
	await input('title').fill(title);
	let release, requests = 0;
	const pending = new Promise(resolve => { release = resolve; });
	await book.route(change, async route => { requests++; await pending; await route.continue(); });
	await save.click();
	await book.getByText('Saving…').waitFor();
	check('Save disabled while waiting for D1', await save.isDisabled());
	await form.evaluate(f => f.requestSubmit());
	release();
	await book.locator('#edit-experience').waitFor();
	await book.unroute(change);
	const fresh = (await snapshot()).records.find(r => r.title === title);
	check('One pending create selects its new minimal note', requests === 1 && fresh.status === 'needs-detail' &&
		await note.locator('h1').innerText() === title);
	const read = async () => (await snapshot()).records.find(r => r.id === fresh.id);
	await search.fill(title);
	await book.locator('#edit-experience').click();
	const fields = { title: 'Field tests ' + fresh.id.slice(0, 8), summary: 'Sample collected after two runs',
		details: '## Bench trial\n- Disconnect power\n- Verify <img src=x onerror=alert(1)>',
		caveats: 'Not tested in production', tags: 'Lab test\n' + fresh.id, sources: 'Synthetic log' };
	for (const [key, value] of Object.entries(fields)) await input(key).fill(value);
	await input('employment_id').selectOption('3');
	await input('status').selectOption('verified');
	await input('title').focus();
	await capture('edit-light');
	await book.locator('#preferences').click();
	await book.locator('[value="dark"]').check();
	await book.keyboard.press('Escape');
	await capture('edit-dark');
	await search.fill('');
	for (const target of [cancel, book.locator('[data-nav=companies]'), book.locator('#experience-list button').first()]) {
		book.once('dialog', d => d.dismiss());
		await target.click();
		assert.equal(await input('title').inputValue(), fields.title);
	}
	check('Cancel, navigation and switching protect drafts', await form.isVisible());
	await search.fill(title);
	await book.route(change, r => r.abort(), { times: 1 });
	await save.click();
	await book.getByText(/Save unconfirmed/).waitFor();
	await book.route(change, r => r.fulfill({ status: 400, json: { error: 'Check this input.' } }), { times: 1 });
	await save.click();
	await book.getByText('Check this input.').waitFor();
	check('Transport and validation failures preserve edits', await input('details').inputValue() === fields.details);
	await save.click();
	await note.locator('h1').waitFor();
	check('Updated note stays selected when it leaves search', await search.inputValue() === '' &&
		await note.locator('h1').innerText() === fields.title && (await note.innerText()).includes('Mallow Works') &&
		!(await note.locator('img').count()) && await note.locator('li').count() === 2);
	await book.reload();
	await search.fill(fresh.id);
	const saved = await read();
	assert.deepEqual(saved, { ...saved, ...fields, tags: fields.tags.split('\n'), employment_id: 3, status: 'verified' });
	check('All fields persist and new tag finds the note under its new role', await book.locator('#experience-list h2').count() === 1 &&
		(await book.locator('#experience-list h2').innerText()).includes('Mallow Works') && await note.locator('h1').innerText() === fields.title);

	// Another client commits against the same local D1 row while this page holds an older version.
	const other = async (record, action, values) => {
		const response = await book.request.post(base + '/api/experience/change', {
			headers: { Origin: base }, data: { id: record.id, updated_at: record.updated_at, action, fields: values },
		});
		assert.equal(response.status(), 200);
	};
	await book.locator('#edit-experience').click();
	await input('details').fill('Unsaved draft');
	await other(saved, 'edit', { ...fields, tags: saved.tags, employment_id: 3, status: 'verified', details: 'Concurrent note' });
	await save.click();
	await book.getByText('View saved version').click();
	check('Conflict comparison keeps both narratives', await input('details').inputValue() === 'Unsaved draft' &&
		await book.getByText('Concurrent note').isVisible());
	await capture('conflict');
	book.once('dialog', d => d.accept());
	const loadSaved = book.getByText('Load saved version');
	await loadSaved.click();
	const archive = async () => {
		await book.locator('#archive-experience').click();
		await book.locator('#confirm-modal').click();
	};
	const current = await read();
	await other(current, 'archive');
	await archive();
	await loadSaved.click();
	const restore = book.locator('#restore-experience');
	check('Stale archive retrieves a read-only archived note', await restore.isVisible() && !await book.locator('#edit-experience').count());
	await other(await read(), 'restore');
	await restore.click();
	await loadSaved.click();
	check('Stale restore recovers the active note', await book.locator('#edit-experience').isVisible());
	await book.locator('#show-archived').uncheck();
	await archive();
	await book.getByText('No matching experiences.').waitFor();
	await book.locator('#show-archived').check();
	check('Archive hides the note until explicitly included', await restore.isVisible() && (await note.innerText()).includes('Archived'));
	await restore.click();
	await book.locator('#edit-experience').waitFor();
	const restored = await read();
	assert.deepEqual(restored, { ...current, updated_at: restored.updated_at });
	check('Restored record preserves all evidence', restored.updated_at !== current.updated_at);
	await book.setViewportSize({ width: 390, height: 844 });
	await book.locator('#experience-list button').click();
	await book.locator('#edit-experience').click();
	await capture('edit-mobile-dark');
	await book.locator('#preferences').click();
	await book.locator('[value="light"]').check();
	await book.keyboard.press('Escape');
	await input('sources').fill('Changed on mobile');
	await input('sources').scrollIntoViewIfNeeded();
	await capture('edit-mobile-light');
	check('Mobile form fits and Save remains visible', await note.evaluate(el => el.scrollWidth <= el.clientWidth) &&
		await save.evaluate(el => el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().bottom <= innerHeight));
	book.once('dialog', d => d.dismiss());
	await book.locator('#experience-back').click();
	await save.click();
	await book.locator('#edit-experience').click();
	check('Mobile save persists and Back protects unsaved changes', await input('sources').inputValue() === 'Changed on mobile');
	await input('sources').fill('Discard this');
	book.once('dialog', d => d.accept());
	await cancel.click();
	await archive();
	await restore.waitFor();
	check('Cancel leaves saved sources intact and test note is archived', (await read()).sources === 'Changed on mobile' && !!(await read()).archived_at);
}
