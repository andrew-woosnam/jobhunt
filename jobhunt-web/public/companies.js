// Shares the workspace shell, icon set and guarded profile editor in app.js.
const directoryState = { filter: 'monitored', search: '', sort: 'name', ascending: true, expanded: null, now: 0 };
const refreshLabels = {
	failed: 'Refresh failed',
	interrupted: 'Refresh interrupted',
	deferred: 'More postings to import',
	waiting: 'Awaiting first refresh',
	due: 'Refresh due',
	refreshing: 'Refresh in progress',
	active: 'Refresh in progress',
	missing: 'Not monitored',
	excluded: 'Excluded',
	unreviewed: 'Unreviewed',
};
const failureReasons = {
	not_found: 'Careers board not found',
	timeout: 'Request timed out',
	rate_limit: 'Careers board limited requests',
	request: 'Careers board request failed',
	invalid_response: 'Unexpected or incomplete board data',
	limit: 'Board exceeded processing limits',
	database: 'Could not save refresh',
};
function elapsed(ms) {
	const minutes = Math.floor(ms / 60000);
	if (minutes < 1) return 'just now';
	if (minutes < 60) return minutes + 'm ago';
	const hours = Math.floor(minutes / 60);
	if (hours < 48) return hours + 'h ago';
	return Math.floor(hours / 24) + 'd' + (hours % 24 ? ' ' + hours % 24 + 'h' : '') + ' ago';
}
function nextCheck(b) {
	if (b.state === 'disabled') return 'Monitoring is off';
	if (b.claimed && b.state !== 'interrupted') return 'Refresh in progress';
	const remaining = Date.parse(b.next_check_at) - directoryState.now;
	if (b.next_check_at && !Number.isFinite(remaining)) return 'Next check unknown';
	const retry = b.state === 'failed' || b.state === 'interrupted';
	if (!(remaining > 0)) return (retry ? 'Retry eligible now' : 'Eligible now') + ' · Waiting for an hourly run';
	const minutes = Math.ceil(remaining / 60000);
	const duration = minutes < 60 ? minutes + 'm' : Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + minutes % 60 + 'm' : '');
	return (retry ? 'Retry' : 'Next check') + ' eligible in ' + duration;
}
function failureReason(b) {
	return failureReasons[b.last_error_code] || 'Reason not recorded';
}
function provider(b) {
	return b.provider === 'ashby' ? 'Ashby' : 'Greenhouse';
}
function refreshCell(c) {
	const monitored = isMonitored(c);
	const b = c.boards[0];
	const key = monitored ? b.state : c.status;
	const shape = !monitored ? 'minusCircle' : key === 'recent' ? 'checkcircle'
		: ['failed', 'interrupted', 'deferred'].includes(key) ? 'warning' : 'clock';
	const age = c.lastSuccess == null ? null : elapsed(directoryState.now - c.lastSuccess);
	const multiple = c.boards.length > 1;
	let secondary = [];
	if (monitored && key !== 'recent') {
		if (multiple) secondary.push(provider(b));
		if (key === 'failed') secondary.push(failureReason(b));
		if (age) secondary.push((multiple ? 'Oldest success ' : 'Last success ') + age);
		else if (multiple) {
			secondary.push('Some boards lack a recorded success');
			const success = Date.parse(b.last_success_at);
			if (success <= directoryState.now) secondary.push('This board last succeeded ' + elapsed(directoryState.now - success));
		}
		else if (key !== 'waiting') secondary.push('No successful refresh yet');
		if (!b.claimed || key === 'interrupted') secondary.push(nextCheck(b));
	}
	const primary = key === 'recent' ? `<span class="sr-only">Successful refresh </span>${age}` : refreshLabels[key];
	return `<div class="board-refresh ${key}">${icon(shape)}
		<div>${primary}${secondary.length ? `<div class="refresh-note">${esc(secondary.join(' · '))}</div>` : ''}</div></div>`;
}
function boardDetails(b) {
	const reasons = {
		recent: 'The board refreshed successfully.',
		waiting: 'No successful refresh recorded yet.',
		due: 'The last success was at least 48 hours ago.',
		deferred: 'The import reached its batch limit. More postings remain for a later run.',
		failed: 'Refresh failed. ' + failureReason(b) + '. The scheduler will retry automatically.',
		interrupted: 'The last attempt did not finish. A later run can retry it.',
		disabled: 'Only approved companies are monitored.',
	};
	const exact = value => Number.isFinite(Date.parse(value))
		? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'long' }) : 'Not recorded';
	const result = { success: 'Successful', failed: 'Failed', deferred: 'Incomplete' }[b.last_result] || 'Not recorded';
	return `<div class="board">
		<p><strong>${provider(b)}</strong> · ${esc(b.board_token)}</p>
		${reasons[b.state] ? `<p>${esc(reasons[b.state])}</p>` : ''}
		<p>${nextCheck(b)}</p>
		<details><summary>Technical details</summary><dl>
			<dt>Last success</dt><dd>${exact(b.last_success_at)}</dd>
			<dt>Last attempt</dt><dd>${exact(b.last_attempt_at)}</dd>
			<dt>${b.claimed ? 'Previous result' : 'Latest result'}</dt><dd>${result}</dd>
			<dt>${b.claimed ? 'Lease expiry' : 'Next eligible check'}</dt>
			<dd>${b.state === 'disabled' ? 'Not scheduled' : b.next_check_at ? exact(b.next_check_at) : 'Eligible now'}</dd>
			<dt>Discovered to date</dt><dd>${b.discovered}</dd>
			<dt>Retained by title</dt><dd>${b.retained}</dd>
			<dt>Awaiting screening</dt><dd>${b.discovered - b.retained - b.excluded}</dd>
			<dt>Excluded by title</dt><dd>${b.excluded}</dd>
		</dl></details>
	</div>`;
}
function companyDetails(c) {
	const careers = URL.canParse(c.careers_url) && ['http:', 'https:'].includes(new URL(c.careers_url).protocol);
	return `<div class="company-info">
		<section><h2>Monitoring</h2>${c.boards.length ? c.boards.map(boardDetails).join('') :
			'<p>No board enrolled. Monitoring requires approval and a verified board.</p>'}</section>
		<section><h2>In queue (${c.queue.length})</h2>${c.queue.length ?
			`<ul>${c.queue.map(l => `<li><a href="/listings/${l.id}">${esc(l.title)}</a></li>`).join('')}</ul>` : '<p>No active Queue listings.</p>'}</section>
		<section><h2>Company · ${c.approved === 1 ? 'Approved' : refreshLabels[c.status]}</h2>
		${c.description ? `<p>${esc(c.description)}</p>` : ''}
		${c.notes ? `<p>${esc(c.notes)}</p>` : ''}
		${careers ? `<a href="${esc(c.careers_url)}" target="_blank" rel="noopener noreferrer">Careers ${icon('external')}</a>` : ''}
		<button class="btn" id="edit-company">Edit company</button></section>
	</div>`;
}
function companyRow(c) {
	const open = c.id === directoryState.expanded;
	return `<tr data-company="${c.id}" class="${open ? 'expanded' : ''}">
		<td><button aria-expanded="${open}" ${open ? 'aria-controls="company-info"' : ''}>${icon('chevron')}${esc(c.name)}</button></td>
		<td>${refreshCell(c)}</td><td class="${c.queue.length ? '' : 'zero'}">${c.queue.length}</td>
	</tr>${open ? `<tr id="company-info"><td colspan="3">${companyDetails(c)}</td></tr>` : ''}`;
}
const isMonitored = c => c.status === 'current' || c.status === 'attention';
function updateCompanies() {
	const { filter, search, sort, ascending } = directoryState;
	const matches = companies.filter(c => c.name.toLowerCase().includes(search.trim().toLowerCase()));
	const rows = matches.filter(c => filter === 'all' || (filter === 'monitored' ? isMonitored(c) : c.status === filter));
	const value = c => sort === 'queue' ? c.queue.length : c.lastSuccess;
	rows.sort((a, b) => {
		const name = a.name.localeCompare(b.name);
		if (sort === 'name') return ascending ? name : -name;
		if (value(a) == null || value(b) == null) return (value(a) == null) - (value(b) == null) || name;
		return (value(a) - value(b)) * (ascending ? 1 : -1) || name;
	});
	if (!rows.some(c => c.id === directoryState.expanded)) directoryState.expanded = null;
	const empty = !companies.length ? 'No companies recorded' : filter === 'monitored' && !search ? 'No monitored companies' : 'No companies match';
	$('company-rows').innerHTML = rows.length ? rows.map(companyRow).join('') : `<tr><td colspan="3" class="directory-empty">${empty}</td></tr>`;
	$('company-count').textContent = rows.length + ' companies shown';
	const missing = matches.filter(c => c.status === 'missing');
	$('missing').hidden = !missing.length || filter === 'missing' || filter === 'all';
	$('missing-label').textContent = `Approved but not monitored (${missing.length})`;
	$('missing-rows').innerHTML = missing.map(c => `<div><span>${esc(c.name)}</span><span>No board enrolled</span></div>`).join('');
	$('company-filter').value = filter;
	for (const button of document.querySelectorAll('[data-company-filter]'))
		button.setAttribute('aria-pressed', button.dataset.companyFilter === filter);
	for (const button of document.querySelectorAll('[data-company-sort]')) {
		const active = button.dataset.companySort === sort;
		button.parentElement.setAttribute('aria-sort', active ? (ascending ? 'ascending' : 'descending') : 'none');
		button.querySelector('span').textContent = active ? (ascending ? '↑' : '↓') : '';
	}
	if ($('edit-company')) $('edit-company').onclick = () => screeningProfile(directoryState.expanded);
}
function renderCompanies() {
	const monitored = companies.filter(isMonitored);
	const attention = monitored.filter(c => c.status === 'attention').length;
	const counts = [['monitored', monitored.length, 'monitored'], ['current', monitored.length - attention, 'recently refreshed'],
		['attention', attention, attention === 1 ? 'needs attention' : 'need attention']];
	const columns = [['name', 'Company'], ['refresh', 'Last board refresh'], ['queue', 'In queue']];
	$('main').innerHTML = `<h1>Companies</h1>
		<div class="monitoring-summary" role="group" aria-label="Monitoring summary">
		${counts.map(([key, n, label]) => `<button data-company-filter="${key}"><strong>${n}</strong> ${label}</button>`).join('<span aria-hidden="true">·</span>')}</div>
		<div class="directory-tools"><label class="search">${icon('search')}<input id="company-search" type="search" aria-label="Search companies" placeholder="Search companies…" value="${esc(directoryState.search)}"></label>
		<select id="company-filter" aria-label="Filter companies"><option value="monitored">Monitored companies</option><option value="attention">Needs attention</option><option value="current">Recently refreshed</option><option value="missing">Not monitored</option><option value="all">All companies</option></select></div>
		<div role="status" class="sr-only" id="company-count"></div>
		<div class="company-table"><table aria-label="Company directory"><thead><tr>
		${columns.map(([key, label]) => `<th scope="col"><button data-company-sort="${key}">${label} <span aria-hidden="true"></span></button></th>`).join('')}
		</tr></thead><tbody id="company-rows"></tbody></table></div>
		<details id="missing"><summary id="missing-label"></summary><div id="missing-rows"></div></details>
		<p class="directory-foot">As of ${new Date(directoryState.now).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}. Each hourly run can check one eligible board. Start times vary. Refreshes cover enrolled boards only and don’t confirm that every relevant job has been assessed or is still open.</p>`;
	const setFilter = filter => {
		directoryState.filter = filter;
		directoryState.expanded = null;
		updateCompanies();
	};
	for (const button of document.querySelectorAll('[data-company-filter]')) button.onclick = () => setFilter(button.dataset.companyFilter);
	$('company-filter').onchange = e => setFilter(e.target.value);
	$('company-search').oninput = e => {
		directoryState.search = e.target.value;
		updateCompanies();
	};
	for (const button of document.querySelectorAll('[data-company-sort]')) button.onclick = () => {
		const key = button.dataset.companySort;
		directoryState.ascending = key === directoryState.sort ? !directoryState.ascending : key === 'name';
		directoryState.sort = key;
		updateCompanies();
	};
	$('company-rows').onclick = e => {
		const row = e.target.closest('[data-company]');
		if (!row) return;
		const id = Number(row.dataset.company);
		directoryState.expanded = directoryState.expanded === id ? null : id;
		updateCompanies();
		document.querySelector(`[data-company="${id}"] button`).focus({ preventScroll: true });
	};
	updateCompanies();
}
