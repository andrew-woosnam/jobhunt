const paths = {
	warning: '<path d="M10.3 4.7a2 2 0 0 1 3.4 0l8 13.3a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3z"/><path d="M12 9v4m0 4h.01"/>',
	minusCircle: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
	filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
	x: '<path d="m6 6 12 12M18 6 6 18"/>',
	settings:
		'<path d="M10 3h4l.7 2.5 2 .9 2.4-1 2 3.4-1.7 1.9v2.6l1.7 1.9-2 3.4-2.4-1-2 .9L14 21h-4l-.7-2.5-2-.9-2.4 1-2-3.4 1.7-1.9v-2.6L2.9 8.8l2-3.4 2.4 1 2-.9Z"/><circle cx="12" cy="12" r="3"/>',
	briefcase: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V4h8v3M3 12h18M10 12v2h4v-2"/>',
	layers: '<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>',
	checkcircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
	circle: '<circle cx="12" cy="12" r="9"/>',
	edit: '<path d="M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M15 5l4 4M11 13l1-4 7-7 4 4-7 7-5 1Z"/>',
	clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
	chevron: '<path d="m9 6 6 6-6 6"/>',
	down: '<path d="m6 9 6 6 6-6"/>',
	search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
	sort: '<path d="M4 6h15M4 12h10M4 18h5"/>',
	external: '<path d="M13 5h6v6M19 5l-9 9M10 5H5v14h14v-5"/>',
	check: '<path d="m5 12 4 4L19 6"/>',
	more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
	pin: '<path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
	money: '<path d="M12 2v20M17 6H9a3 3 0 0 0 0 6h6a3 3 0 0 1 0 6H7"/>',
	target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
	copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
	back: '<path d="m15 6-6 6 6 6M9 12h11"/>',
	reset: '<path d="M4 11a8 8 0 1 1 2 7M4 4v7h7"/>',
	file: '<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6"/>',
	coin: '<circle cx="12" cy="12" r="9"/><path d="M12 6v12m3-9h-4.5a1.5 1.5 0 0 0 0 3H13a1.5 1.5 0 0 1 0 3H9"/>',
	coins:
		'<ellipse cx="9" cy="8" rx="4.5" ry="1.8"/><path d="M4.5 8v3c0 1 2 1.8 4.5 1.8s4.5-.8 4.5-1.8V8"/><path d="M4.5 11v3c0 1 2 1.8 4.5 1.8s4.5-.8 4.5-1.8v-3"/><ellipse cx="16.5" cy="11" rx="3" ry="1.3"/><path d="M13.5 11v4c0 .7 1.3 1.3 3 1.3s3-.6 3-1.3v-4"/>',
};
function icon(name, cls = '') {
	return `<svg viewBox="0 0 24 24" aria-hidden="true" class="${cls}">${paths[name] || paths.circle}</svg>`;
}
let statusList = ['Applied', 'Interviewing', 'Offer', 'Accepted', 'Rejected', 'Withdrawn', 'Closed', 'Dismissed'];
const readinessFilters = ['Ready to apply', 'Needs answers', 'Awaiting form'];
const opportunityFilters = ['Strong fit only', 'Salary recorded', 'Salary unavailable'];
const sorts = {
	priority: 'Smart priority',
	fit: 'Best fit',
	remaining: 'Least work remaining',
	floor: 'Highest salary floor',
	ceiling: 'Highest salary ceiling',
	recent: 'Recently added',
};
let jobs = [],
	companies = [],
	busy = false,
	edits = new Map(),
	state = {
		view: 'queue',
		filters: new Set(),
		queueMenu: null,
		search: '',
		sort: 'priority',
		selected: 1,
		tab: 'Application',
		historyStatuses: new Set(statusList),
		mobileDetail: false,
		linkedListing: null,
		expanded: new Set([0]),
		menu: false,
	};
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const drafted = (j) => j.raw.coverage.drafted ?? 0;
const readiness = (j) => (j.qs === null ? 'Awaiting form' : drafted(j) === j.qs.length ? 'Ready to apply' : 'Needs answers');
const isQueue = (j) => !j.raw.status && j.postingOpen && !j.raw.dismissed_at && !j.raw.dismissed_on;
const selected = () => jobs.find((j) => j.id === state.selected);
const salaryBounds = (j) => j.bounds;
let salaryDomain = { min: 160000, max: 280000 };
let toastTimer;
function notify(s, undo) {
	let t = $('toast');
	t.textContent = s;
	if (undo) {
		let b = document.createElement('button');
		b.textContent = 'Undo';
		b.onclick = () => {
			clearTimeout(toastTimer);
			t.hidden = true;
			undo();
		};
		t.append(b);
	}
	t.hidden = false;
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => (t.hidden = true), undo ? 7000 : 2200);
}
function strip(j) {
	if (j.qs === null)
		return `<span class="strip" role="img" aria-label="${formLabel(j)}" title="${formLabel(j)}">${icon('clock', 'empty-icon')}</span>`;
	let n = j.qs.length,
		d = drafted(j);
	if (!n)
		return `<span class="strip" role="img" aria-label="No additional questions" title="No additional questions">${icon('checkcircle', 'complete-icon')}</span>`;
	let done = d === n;
	let label = done ? `All ${n} answers drafted` : `${d} of ${n} answers drafted; ${n - d} remaining`;
	return `<span class="strip" style="--segment-count:${n}" role="img" aria-label="${label}" title="${label}">${Array.from({ length: n }, (_, i) => `<i class="${i < d ? 'done' : ''}"></i>`).join('')}${done ? `<span class="strip-check">${icon('checkcircle', 'complete-icon')}</span>` : ''}</span>`;
}
function formLabel(j) {
	if (j.raw.retrieval_status === 'Retrieved') return 'Application form evidence incomplete or inconsistent';
	if (j.raw.retrieval_status === 'Failed') return 'Application form retrieval failed';
	if (j.raw.retrieval_status === 'Unsupported ATS') return 'Application form retrieval unsupported';
	return 'Application form not retrieved';
}
const remaining = (j) => (j.qs === null ? Infinity : j.qs.length - drafted(j));
const strong = (j) => j.fit === 'High';
function visible() {
	let a = jobs.filter((j) => (state.view === 'queue' ? isQueue(j) : !isQueue(j) && state.historyStatuses.has(j.status)));
	let search = state.search.trim().toLowerCase();
	if (search) a = a.filter((j) => (j.co + ' ' + j.role).toLowerCase().includes(search));
	if (state.view === 'history') return a.sort((a, b) => b.sortDate.localeCompare(a.sortDate) || b.id - a.id);
	let f = state.filters,
		rf = readinessFilters.filter((k) => f.has(k));
	if (rf.length) a = a.filter((j) => rf.includes(readiness(j)));
	if (f.has('Strong fit only')) a = a.filter(strong);
	if (f.has('Salary recorded') || f.has('Salary unavailable'))
		a = a.filter((j) => {
			let b = salaryBounds(j);
			return b ? f.has('Salary recorded') : f.has('Salary unavailable');
		});
	const cmp = (a, b) => {
		let sort = state.sort;
		if (sort === 'remaining') return remaining(a) - remaining(b);
		if (sort === 'recent') return a.age - b.age;
		if (sort === 'floor' || sort === 'ceiling') {
			let k = sort === 'floor' ? 'min' : 'max';
			return (salaryBounds(b)?.[k] ?? -1) - (salaryBounds(a)?.[k] ?? -1);
		}
		return 0;
	};
	return a.sort((a, b) => cmp(a, b) || fitRank(a) - fitRank(b) || remaining(a) - remaining(b) || a.age - b.age || a.id - b.id);
}
function prepareDetail() {
	let j = selected();
	state.menu = false;
	state.tab = 'Application';
	state.expanded = new Set([0]);
	if (!j) return;
	if (j.qs === null || !j.qs.length) {
		state.tab = 'Description';
		state.expanded.clear();
	} else {
		let i = j.qs.findIndex((q) => !q.answer.trim());
		state.expanded = new Set([i < 0 ? 0 : i]);
	}
}
function setSelected(id) {
	state.linkedListing = null;
	state.selected = id;
	prepareDetail();
	state.queueMenu = null;
	state.mobileDetail = true;
	render();
	if ($('detail-scroll')) $('detail-scroll').scrollTop = 0;
	syncHash();
	if (matchMedia('(max-width:700px)').matches) document.querySelector('.mobile-back')?.focus();
	else document.querySelector(`[data-job="${id}"]`)?.focus({ preventScroll: true });
}
const isDirectory = (view) => view === 'companies' || view === 'experience';
function syncHash() {
	if (isDirectory(state.view)) {
		history.replaceState(null, '', '/' + state.view);
		return;
	}
	history.replaceState(
		null,
		'',
		`/${state.view === 'history' ? 'history' : ''}#${state.view}${state.mobileDetail && state.selected ? '/' + state.selected : ''}`,
	);
	persistView();
}
function ensureSelected() {
	if (state.linkedListing === state.selected && selected() && (state.view === 'queue') === isQueue(selected())) return;
	let a = visible();
	if (!a.some((j) => j.id === state.selected)) {
		state.selected = a[0]?.id ?? null;
		prepareDetail();
	}
}
function queueControls() {
	let f = state.filters,
		menu = state.queueMenu;
	return `<div class="dropdown"><button class="icon-button ${f.size ? 'active' : ''}" data-qmenu="filter" aria-label="Filter jobs" aria-expanded="${menu === 'filter'}" title="Filter jobs">${icon('filter')}${f.size ? `<span class="filter-number">${f.size}</span>` : ''}</button>${
		menu === 'filter'
			? `<div class="menu filter-menu"><header>Filters<button data-clear-queue="1">Reset</button></header>${[
					['Readiness', readinessFilters],
					['Opportunity', opportunityFilters],
				]
					.map(
						([name, keys]) =>
							`<fieldset><legend>${name}</legend>${keys.map((k) => `<label><input type="checkbox" data-qfilter="${k}" ${f.has(k) ? 'checked' : ''}>${k}</label>`).join('')}</fieldset>`,
					)
					.join('')}</div>`
			: ''
	}</div><div class="dropdown"><button class="icon-button ${state.sort !== 'priority' ? 'active' : ''}" data-qmenu="sort" aria-label="Sort jobs: ${sorts[state.sort]}" aria-expanded="${menu === 'sort'}" title="Sort: ${sorts[state.sort]}">${icon('sort')}</button>${
		menu === 'sort'
			? `<div class="menu sort-menu">${Object.entries(sorts)
					.map(
						([k, label]) =>
							`<button data-qsort="${k}" class="${k === state.sort ? 'current' : ''}">${label}${k === state.sort ? icon('check') : ''}</button>`,
					)
					.join('')}</div>`
			: ''
	}</div>`;
}
function render() {
	let oldList = $('list')?.scrollTop || 0,
		oldDetail = $('detail-scroll')?.scrollTop || 0;
	let oldSelected = state.selected;
	updateNavigation();
	if (state.view === 'companies') return renderCompanies();
	ensureSelected();
	let hist = state.view === 'history';
	$('main').innerHTML =
		`${hist ? historyFilters() : ''}<div class="workspace ${hist ? 'history-layout' : ''} ${state.mobileDetail ? 'mobile-detail' : ''}"><aside class="queue" aria-label="${hist ? 'Application history' : 'Job queue'}"><div class="queue-tools"><div class="queue-toolbar"><label class="search">${icon('search')}<input id="search" type="search" aria-label="Search company or role" placeholder="Search company or role…" value="${esc(state.search)}"></label>${hist ? '' : queueControls()}</div>${!hist && state.filters.size ? `<div class="active-filters">${[...state.filters].map((k) => `<button data-remove-filter="${k}" title="Remove ${k}">${k}${icon('x')}</button>`).join('')}</div>` : ''}</div>${hist ? '<div class="hist-columns"><span>Company / role</span><span>Status</span><span style="text-align:right">Date</span></div>' : ''}<div class="${hist ? 'history-list' : 'list'}" id="list">${listMarkup()}</div></aside><div class="pane-divider" tabindex="0" role="separator" aria-orientation="vertical" aria-label="Resize queue and detail panes" aria-valuemin="25" aria-valuemax="65" aria-valuenow="${paneWidths[state.view]}" title="Drag to resize; double-click to reset"></div><section class="detail" aria-label="Selected job" id="detail">${detailMarkup()}</section></div>`;
	applyPaneWidth();
	if ($('list')) $('list').scrollTop = oldList;
	if ($('detail-scroll')) $('detail-scroll').scrollTop = oldSelected === state.selected ? oldDetail : 0;
}
const defaultWidths = { queue: 32, history: 42 };
let paneWidths = { ...defaultWidths };
try {
	let saved = JSON.parse(localStorage.getItem('jobhunt-v8-panes') || '{}');
	for (let k of ['queue', 'history']) if (Number.isFinite(saved[k])) paneWidths[k] = Math.max(25, Math.min(65, saved[k]));
} catch {}
function applyPaneWidth() {
	let w = document.querySelector('.workspace');
	if (!w) return;
	w.style.setProperty(state.view === 'history' ? '--history-split' : '--split', paneWidths[state.view] + '%');
	w.querySelector('.pane-divider')?.setAttribute('aria-valuenow', String(Math.round(paneWidths[state.view])));
}
function resizePane(value) {
	let w = document.querySelector('.workspace');
	if (!w) return;
	let min = Math.max(25, ((state.view === 'history' ? 310 : 275) / w.clientWidth) * 100),
		max = Math.min(65, 100 - (300 / w.clientWidth) * 100);
	paneWidths[state.view] = Math.max(Math.min(min, max), Math.min(max, value));
	applyPaneWidth();
}
function rememberWidth() {
	try {
		localStorage.setItem('jobhunt-v8-panes', JSON.stringify(paneWidths));
	} catch {}
}
document.addEventListener('pointerdown', (e) => {
	let d = e.target.closest('.pane-divider');
	if (!d) return;
	e.preventDefault();
	let w = d.parentElement;
	d.setPointerCapture(e.pointerId);
	document.body.classList.add('resizing');
	d.onpointermove = (ev) => resizePane(((ev.clientX - w.getBoundingClientRect().left) / w.clientWidth) * 100);
	d.onpointerup = d.onpointercancel = () => {
		d.onpointermove = null;
		document.body.classList.remove('resizing');
		rememberWidth();
	};
});
document.addEventListener('dblclick', (e) => {
	if (e.target.closest('.pane-divider')) {
		resizePane(defaultWidths[state.view]);
		rememberWidth();
	}
});
document.addEventListener('keydown', (e) => {
	if (!e.target.matches('.pane-divider')) return;
	if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
		e.preventDefault();
		resizePane(e.key === 'Home' ? 25 : e.key === 'End' ? 65 : paneWidths[state.view] + (e.key === 'ArrowLeft' ? -2 : 2));
		rememberWidth();
	}
});
function historyFilters() {
	return `<div class="history-tools" aria-label="Filter history by status">${statusList.map((s) => `<button class="filter ${state.historyStatuses.has(s) ? 'active' : ''}" data-status-filter="${esc(s)}" aria-pressed="${state.historyStatuses.has(s)}">${state.historyStatuses.has(s) ? icon('check') : ''}${esc(s)}</button>`).join('')}<span class="spacer"></span><button class="btn" data-action="reset-filters">Reset</button></div>`;
}
function listMarkup() {
	let a = visible();
	if (!a.length) return `<div class="empty">${icon('search')}No matching listings</div>`;
	return a
		.map((j) =>
			state.view === 'history'
				? `<button class="hist-row ${j.id === state.selected ? 'selected' : ''}" data-job="${j.id}" ${j.id === state.selected ? 'aria-current="true"' : ''}><span style="min-width:0"><strong>${esc(j.co)}</strong><span class="job-role" style="display:block">${esc(j.role)}</span></span><span class="status ${esc(j.status.toLowerCase())}">${esc(j.status)}</span><span class="date" title="${esc(j.exactDate)}">${esc(j.date)}</span></button>`
				: `<button class="job ${j.fit === 'High' ? 'strong-fit' : ''} ${j.id === state.selected ? 'selected' : ''}" title="${esc(j.co + ' — ' + j.role + ' · ' + (j.raw.fit ? j.raw.fit + ' fit · ' : '') + (j.qs === null ? formLabel(j) : j.qs.length ? drafted(j) + ' of ' + j.qs.length + ' answers drafted' : 'No additional questions') + ' · ' + j.salary)}" data-job="${j.id}" ${j.id === state.selected ? 'aria-current="true"' : ''}><span class="job-identity" title="${esc(j.co + ' — ' + j.role)}"><strong>${esc(j.co)}</strong><span class="role-separator">·</span><span class="inline-role">${esc(j.role)}</span>${j.fit === 'High' ? '<span class="sr-only">Strong fit</span>' : ''}</span><span class="row-indicators">${strip(j)}<span class="salary-row">${salaryLane(j)}</span></span></button>`,
		)
		.join('');
}
function detailQuestions(j) {
	return j?.qs ?? j?.allQs ?? [];
}
function detailMarkup() {
	let j = selected();
	if (!j) return `<div class="detail-empty"><div class="empty">${icon('file')}No listing selected</div></div>`;
	let hist = state.view === 'history';
	let historyControls = j.raw.status
		? `<label class="sr-only" for="change-status">Application status</label><select class="btn" id="change-status">${[...new Set([...applicationStatuses, j.raw.status])].map((s) => `<option ${j.raw.status === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`
		: `<button class="action-icon affirm" data-action="applied" title="Mark as applied" aria-label="Mark as applied">${icon('check')}</button>`;
	let open =
		URL.canParse(j.raw.apply_url) && ['https:', 'http:'].includes(new URL(j.raw.apply_url).protocol)
			? `<a class="action-icon ${hist ? '' : 'primary'}" href="${esc(j.raw.apply_url)}" target="_blank" rel="noopener noreferrer" title="${hist ? 'View posting' : 'Open application'}" aria-label="${hist ? 'View posting' : 'Open application'}">${icon('external')}</a>`
			: '';
	let actionBlock = hist
		? historyControls
		: `${open}<button class="action-icon affirm" data-action="applied" title="Mark as applied" aria-label="Mark as applied">${icon('check')}</button>`;
	let metaBits = [`<span class="salary-chip">${esc(j.salary)}</span>`];
	if (hist)
		metaBits.push(
			`<span title="${esc(j.exactDate)}">${esc(j.raw.status ? 'Applied: ' + (j.raw.applied_on || 'date unknown') : j.exactDate)}</span>`,
			`<span>${j.postingOpen ? 'No closure recorded' : 'Posting closed'}</span>`,
			j.raw.dismissed_at || j.raw.dismissed_on ? '<span>Dismissed from queue</span>' : '',
		);
	return `<div class="detail-head"><button class="mobile-back" data-action="back">${icon('back')} ${hist ? 'History' : 'Queue'}</button><div class="detail-top"><div class="detail-title"><div class="detail-identity"><h2>${esc(j.co)}</h2><span class="detail-role-separator" aria-hidden="true">·</span><span class="role">${esc(j.role)}</span></div><div class="detail-subline">${metaBits.join('')}</div></div><div class="detail-actions">${actionBlock}<div class="dropdown"><button class="action-icon" data-action="menu" title="More actions" aria-label="More actions" aria-expanded="${state.menu}">${icon('more')}</button>${state.menu ? `<div class="menu">${hist ? `${open}${j.raw.status ? '<button data-action="unapply">Mark as unapplied</button>' : ''}<button data-action="posting">${j.postingOpen ? 'Mark posting closed' : 'Reopen posting'}</button>${j.raw.dismissed_at || j.raw.dismissed_on ? '<button data-action="undismiss">Restore dismissed listing</button>' : ''}${!j.raw.status && !j.postingOpen ? '<button data-action="restore">Return to queue</button>' : ''}` : '<button data-action="closed">Mark closed</button><button data-action="dismissed">Dismiss listing</button>'}</div>` : ''}</div></div></div><div class="tabs" role="tablist" aria-label="Job detail">${['Application', 'Description', 'Fit'].map((t) => `<button id="tab-${t}" role="tab" aria-controls="detail-scroll" tabindex="${state.tab === t ? 0 : -1}" aria-selected="${state.tab === t}" class="${state.tab === t ? 'active' : ''}" data-tab="${t}">${t}</button>`).join('')}</div></div><div class="detail-scroll" id="detail-scroll" role="tabpanel" aria-labelledby="tab-${state.tab}" tabindex="0">${detailContent(j)}</div>`;
}
function questionMarkup(q, i) {
	let open = state.expanded.has(i),
		value = edits.get(q.id)?.value ?? q.answer,
		done = !!q.answer.trim();
	return `<article class="question"><div class="q-head"><button class="q-toggle" data-question="${i}" aria-expanded="${open}">${icon(done ? 'checkcircle' : 'circle', done ? 'ok' : '')}<span>${esc(q.question)}</span>${icon(open ? 'down' : 'chevron', 'q-chevron')}</button>${done || value.trim() ? `<button class="icon-button q-copy" data-copy="${i}" title="Copy answer" aria-label="Copy answer ${i + 1}">${icon('copy')}</button>` : ''}</div>${open ? `<div class="q-body">${q.instructions ? `<p class="question-instructions">${esc(q.instructions)}</p>` : ''}${q.options ? `<p class="question-instructions">${esc(q.options)}</p>` : ''}<label class="sr-only" for="answer-${i}">${esc(q.question)}</label><textarea class="answer" id="answer-${i}" data-answer="${i}" placeholder="Write an answer…">${esc(value)}</textarea><div class="q-footer"><span class="char" id="char-${i}">${value.length} characters</span><button class="btn" data-save="${i}">${icon('check')} Save</button></div></div>` : ''}</article>`;
}
function detailContent(j) {
	if (state.tab === 'Fit')
		return `<div class="body-copy"><h3>${esc(j.raw.fit || 'Unassessed')} fit</h3><p>${esc(j.rationale || 'No assessment recorded.')}</p></div>`;
	if (state.tab === 'Description')
		return `<div class="body-copy">${j.description ? `<h3>Notes</h3><p>${esc(j.description)}</p>` : '<p>No posting description stored. Open the posting to read the full role description.</p>'}${j.raw.company_description ? `<h3>Company</h3><p>${esc(j.raw.company_description)}</p>` : ''}${recordedDates(j)}</div>`;
	let qs = detailQuestions(j);
	return `${j.qs === null ? `<div class="empty">${icon('clock')}${esc(j.raw.retrieval_status ? (j.raw.retrieval_status === 'Retrieved' ? 'Application form evidence incomplete or inconsistent' : j.raw.retrieval_status) : 'Awaiting application form')}${j.raw.form_error ? `<p>${esc(j.raw.form_error)}</p>` : ''}</div>` : !qs.length ? `<div class="empty">${icon('checkcircle')}No additional application questions</div>` : ''}<div class="questions">${qs.map(questionMarkup).join('')}</div>${j.qs !== null && j.routine.length ? `<details class="routine-questions"><summary>Other form fields (${j.routine.length})</summary>${j.routine.map((q) => `<p>${esc(q.question)}${q.instructions ? '<br>' + esc(q.instructions) : ''}</p>`).join('')}</details>` : ''}`;
}

function updateList() {
	let old = $('list').scrollTop;
	ensureSelected();
	$('list').innerHTML = listMarkup();
	$('list').scrollTop = old;
	$('detail').innerHTML = detailMarkup();
}
function confirmAction(title, description, callback, autoClose = true) {
	modalReturn = document.activeElement;
	$('modal-root').innerHTML =
		`<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><h2 id="modal-title">${esc(title)}</h2><p>${esc(description)}</p><div class="modal-actions"><button class="btn" id="cancel-modal">Cancel</button><button class="btn primary" id="confirm-modal">Confirm</button></div></div></div>`;
	$('cancel-modal').onclick = closeModal;
	$('confirm-modal').onclick = () => {
		if (autoClose) closeModal();
		callback();
	};
	$('cancel-modal').focus();
}
const applicationStatuses = ['Applied', 'Interviewing', 'Offer', 'Accepted', 'Rejected', 'Withdrawn', 'Closed'];
const viewMemory = {};
function persistView() {
	viewMemory[state.view] = { search: state.search, selected: state.selected };
	try {
		sessionStorage.setItem(
			'jobhunt-view',
			JSON.stringify({ viewMemory, sort: state.sort, filters: [...state.filters], historyStatuses: [...state.historyStatuses] }),
		);
	} catch {}
}
function snapshot(j) {
	return Object.fromEntries(['closed_at', 'closed_on', 'dismissed_at', 'dismissed_on'].map((k) => [k, j.raw[k]]));
}
async function change(kind, id, before, after, application_id) {
	let response = await fetch('/api/workspace/change', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ kind, id, before, after, application_id }),
	});
	if (!response.ok) throw new Error(await response.text());
	return response.json();
}
async function lifecycle(kind, j, before, after, label) {
	if (busy) return;
	busy = true;
	let view = state.view,
		mobile = state.mobileDetail;
	const previousOrder = visible().map(({ id }) => id);
	const follow = kind === 'application' && before === null && view === 'queue';
	try {
		const result = await change(kind, j.id, before, after, j.raw.application_id);
		await refresh();
		state.menu = false;
		state.queueMenu = null;
		state.linkedListing = null;
		if (follow && state.view === view && state.selected === j.id) {
			const eligible = new Set(visible().map(({ id }) => id));
			state.selected = previousOrder.slice(previousOrder.indexOf(j.id) + 1).find((id) => eligible.has(id)) ?? null;
			prepareDetail();
			if ($('detail-scroll')) $('detail-scroll').scrollTop = 0;
		}
		state.mobileDetail = mobile && visible().length > 0;
		render();
		syncHash();
		notify(`${j.co}: ${label}`, async () => {
			if (busy || !allowExperienceExit()) return;
			busy = true;
			try {
				await change(kind, j.id, after, before, result.record.id);
				await refresh(view);
				state.view = view;
				state.selected = j.id;
				state.mobileDetail = mobile;
				prepareDetail();
				render();
				syncHash();
				notify('Change undone');
			} catch (e) {
				notify(e.message);
			} finally {
				busy = false;
			}
		});
	} catch (e) {
		notify(e.message);
	} finally {
		busy = false;
	}
}
function changeStatus(s) {
	let j = selected();
	if (!j?.raw.status) return;
	let before = { status: j.raw.status, applied_on: j.raw.applied_on };
	return lifecycle('application', j, before, { ...before, status: s }, s.toLowerCase());
}
function action(a) {
	let j = selected();
	if (a === 'retry') {
		load();
		return;
	}
	if (a === 'back') {
		state.mobileDetail = false;
		state.linkedListing = null;
		render();
		syncHash();
		document.querySelector('[data-job][aria-current]')?.focus({ preventScroll: true });
		return;
	}
	if (a === 'reset-filters') {
		state.historyStatuses = new Set(statusList);
		render();
		persistView();
		return;
	}
	if (!j || busy) return;
	if (a === 'menu') {
		state.menu = !state.menu;
		render();
		return;
	}
	if (a === 'applied') {
		showApplied(j);
		return;
	}
	if (a === 'unapply' && j.raw.status) {
		const before = { status: j.raw.status, applied_on: j.raw.applied_on };
		const staysInHistory = !j.postingOpen || j.raw.dismissed_at || j.raw.dismissed_on;
		confirmAction(
			'Mark as unapplied?',
			`Remove the application record for ${j.co}. ${staysInHistory ? 'The listing will stay in History.' : 'The listing will return to Queue.'}`,
			() => lifecycle('application', j, before, null, 'marked as unapplied'),
		);
		return;
	}
	let before = snapshot(j),
		after = { ...before };
	if (a === 'closed' || a === 'posting') {
		if (j.postingOpen) after.closed_at = new Date().toISOString();
		else {
			after.closed_at = null;
			after.closed_on = null;
		}
	} else if (a === 'dismissed') after.dismissed_at = new Date().toISOString();
	else if (a === 'undismiss') {
		after.dismissed_at = null;
		after.dismissed_on = null;
	} else if (a === 'restore') {
		after = { closed_at: null, closed_on: null, dismissed_at: null, dismissed_on: null };
	} else return;
	confirmAction(
		a === 'dismissed'
			? 'Dismiss listing?'
			: a === 'closed' || (a === 'posting' && j.postingOpen)
				? 'Mark posting closed?'
				: 'Restore listing?',
		`${j.co}: application history and saved answers will be preserved.`,
		() => lifecycle('listing', j, before, after, a === 'dismissed' ? 'dismissed' : after.closed_at ? 'posting closed' : 'restored'),
	);
}
function showApplied(j) {
	let today = new Intl.DateTimeFormat('en-CA', {
		timeZone: 'America/Los_Angeles',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
	}).format(new Date());
	confirmAction(
		'Mark as applied?',
		`${j.co} · ${j.role}`,
		() => {
			const value = $('applied-date')?.value;
			if (!value) return;
			closeModal();
			lifecycle('application', j, null, { status: 'Applied', applied_on: value }, 'applied');
		},
		false,
	);
	$('modal-title').insertAdjacentHTML(
		'afterend',
		`<label class="application-date">Application date<input id="applied-date" type="date" value="${today}" required></label>`,
	);
}
function closeModal() {
	const returnTo = modalReturn;
	$('modal-root').replaceChildren();
	returnTo?.focus();
}
async function saveAnswer(i) {
	let j = selected(),
		q = detailQuestions(j)[i],
		a = $('answer-' + i);
	if (!q || !a || busy) return;
	let value = a.value;
	busy = true;
	try {
		const edit = edits.get(q.id);
		await change('question', q.id, { draft_answer: edit ? edit.original : q.rawAnswer }, { draft_answer: value });
		const current = edits.get(q.id);
		if (!current || current.value === value) edits.delete(q.id);
		else current.original = value;
		await refresh();
		render();
		notify('Answer saved');
	} catch (e) {
		notify(e.message);
	} finally {
		busy = false;
	}
}

async function copyAnswer(i) {
	let j = selected(),
		a = $('answer-' + i),
		q = detailQuestions(j)[i],
		value = a?.value ?? edits.get(q.id)?.value ?? q.answer;
	try {
		await navigator.clipboard.writeText(value);
		notify('Answer copied');
	} catch {
		let t = document.createElement('textarea');
		t.value = value;
		document.body.append(t);
		t.select();
		let ok = document.execCommand('copy');
		t.remove();
		notify(ok ? 'Answer copied' : 'Clipboard unavailable');
	}
}
function updateNavigation() {
	$('main').classList.toggle('directory', state.view === 'companies');
	document.querySelectorAll('[data-nav]').forEach((b) => {
		const active = b.dataset.nav === state.view;
		b.classList.toggle('active', active);
		if (active) b.setAttribute('aria-current', 'page');
		else b.removeAttribute('aria-current');
	});
}
function navigate(v) {
	if (busy || $('main').getAttribute('aria-busy') === 'true' || !allowExperienceExit()) return;
	const reload = isDirectory(v) || isDirectory(state.view) || !$('list');
	state.linkedListing = null;
	persistView();
	if (state.view === v && !reload) {
		state.mobileDetail = false;
		render();
		syncHash();
		return;
	}
	state.view = v;
	state.queueMenu = null;
	state.selected = null;
	state.search = viewMemory[v]?.search || '';
	state.selected = viewMemory[v]?.selected || null;
	state.mobileDetail = false;
	state.menu = false;
	if (reload) {
		syncHash();
		load();
		return;
	}
	render();
	syncHash();
}
document.addEventListener('click', (e) => {
	let b = e.target.closest('button');
	if (!b) return;
	let d = b.dataset;
	if (d.nav) navigate(d.nav);
	else if (d.qmenu) {
		state.queueMenu = state.queueMenu === d.qmenu ? null : d.qmenu;
		render();
		document.querySelector(`[data-qmenu="${d.qmenu}"]`)?.focus();
	} else if (d.qsort) {
		state.sort = d.qsort;
		state.queueMenu = null;
		render();
		persistView();
		document.querySelector('[data-qmenu="sort"]')?.focus();
	} else if (d.clearQueue) {
		state.filters.clear();
		render();
		persistView();
	} else if (d.removeFilter) {
		state.filters.delete(d.removeFilter);
		render();
		syncHash();
	} else if (d.job) setSelected(Number(d.job));
	else if (d.statusFilter) {
		let s = d.statusFilter;
		state.historyStatuses.has(s) ? state.historyStatuses.delete(s) : state.historyStatuses.add(s);
		state.mobileDetail = false;
		render();
		syncHash();
	} else if (d.tab) {
		selectTab(d.tab);
	} else if (d.question !== undefined) {
		let i = Number(d.question);
		state.expanded.has(i) ? state.expanded.delete(i) : state.expanded.add(i);
		let y = $('detail-scroll').scrollTop;
		$('detail').innerHTML = detailMarkup();
		$('detail-scroll').scrollTop = y;
		document.querySelector(`[data-question="${i}"]`)?.focus();
	} else if (d.copy !== undefined) copyAnswer(Number(d.copy));
	else if (d.save !== undefined) saveAnswer(Number(d.save));
	else if (d.action) action(d.action);
});
document.addEventListener('input', (e) => {
	if (e.target.id === 'search') {
		state.linkedListing = null;
		state.search = e.target.value;
		updateList();
		persistView();
	} else if (e.target.dataset.answer !== undefined) {
		let i = Number(e.target.dataset.answer);
		const question = detailQuestions(selected())[i];
		const edit = edits.get(question.id) ?? { original: question.rawAnswer };
		if (e.target.value === question.answer && !busy) edits.delete(question.id);
		else edits.set(question.id, { ...edit, value: e.target.value });
		$('char-' + i).textContent = `${e.target.value.length} characters`;
	}
});
document.addEventListener('change', (e) => {
	if (e.target.dataset.qfilter) {
		let k = e.target.dataset.qfilter;
		e.target.checked ? state.filters.add(k) : state.filters.delete(k);
		render();
		[...document.querySelectorAll('[data-qfilter]')].find((x) => x.dataset.qfilter === k)?.focus();
		syncHash();
	} else if (e.target.id === 'change-status') {
		const value = e.target.value;
		e.target.value = selected().raw.status;
		confirmAction('Change application status?', value, () => changeStatus(value));
	}
});
document.addEventListener('keydown', (e) => {
	if (e.key === 'Escape') {
		if ($('modal-root').children.length) closeModal();
		else if (!$('settings-menu').hidden) {
			closeSettings();
			$('preferences').focus();
		} else if (state.queueMenu) {
			state.queueMenu = null;
			render();
		} else if (state.menu) {
			state.menu = false;
			render();
		}
	}
});
$('brand').innerHTML = icon('briefcase') + 'Job Hunt';
$('preferences').innerHTML = icon('settings');
const appearance = $('appearance');
for (const radio of appearance.querySelectorAll('input')) {
	radio.checked = radio.value === (document.documentElement.dataset.theme || 'system');
}
appearance.onchange = (e) => {
	const theme = e.target.value;
	if (theme === 'system') delete document.documentElement.dataset.theme;
	else document.documentElement.dataset.theme = theme;
	try {
		if (theme === 'system') localStorage.removeItem('jobhunt-theme');
		else localStorage.setItem('jobhunt-theme', theme);
	} catch {}
};
function closeSettings() {
	$('settings-menu').hidden = true;
	$('preferences').setAttribute('aria-expanded', 'false');
}
$('preferences').onclick = () => {
	let m = $('settings-menu');
	m.hidden = !m.hidden;
	$('preferences').setAttribute('aria-expanded', String(!m.hidden));
	if (!m.hidden) appearance.querySelector(':checked').focus();
};
document.addEventListener('click', (e) => {
	if (!e.target.closest('.top-end')) closeSettings();
	if (state.queueMenu && !e.target.closest('.queue-tools')) {
		state.queueMenu = null;
		render();
	}
});
function companySnapshot(c) {
	return Object.fromEntries(['name', 'careers_url', 'description', 'notes', 'approved'].map((k) => [k, c[k]]));
}
function screeningProfile(companyId) {
	closeSettings();
	modalReturn = document.activeElement;
	let c = companies.find((c) => c.id === companyId) || companies[0];
	$('modal-root').innerHTML =
		`<div class="modal-backdrop profile-backdrop"><section class="profile-panel" role="dialog" aria-modal="true" aria-labelledby="profile-title"><header class="profile-head"><h2 id="profile-title">Screening profile</h2><button class="icon-button" id="close-profile" aria-label="Close screening profile">×</button></header>${c ? `<form id="profile-form"><div class="profile-body"><fieldset><legend>Company decisions</legend><label>Company<select id="profile-company">${companies.map((x) => `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><label>Decision<select name="approved"><option value="" ${c.approved === null ? 'selected' : ''}>Unreviewed</option><option value="1" ${c.approved === 1 ? 'selected' : ''}>Approved</option><option value="0" ${c.approved === 0 ? 'selected' : ''}>Excluded</option></select></label><label>Name<input name="name" required value="${esc(c.name)}"></label><label>Careers URL<input name="careers_url" type="url" value="${esc(c.careers_url || '')}"></label><label>Company description<textarea name="description" rows="4">${esc(c.description || '')}</textarea></label><label>Screening notes<textarea name="notes" rows="4">${esc(c.notes || '')}</textarea></label></fieldset><p class="profile-note">Only approved companies with an enrolled board are monitored. Changing approval keeps existing enrollments.</p></div><footer class="profile-footer"><button class="btn" type="button" id="cancel-profile">Cancel</button><button class="btn primary" type="submit">Save changes</button></footer></form>` : '<div class="empty">No companies recorded</div>'}</section></div>`;
	let close = () => {
		closeModal();
		if (!companyId) $('preferences').focus();
	};
	$('close-profile').onclick = close;
	if (c) {
		let dirty = false;
		const before = companySnapshot(c);
		$('profile-form').oninput = (e) => {
			if (e.target.id !== 'profile-company') dirty = true;
		};
		$('cancel-profile').onclick = () => {
			if (!dirty || confirm('Discard unsaved company edits?')) close();
		};
		$('profile-company').onchange = (e) => {
			if (!dirty || confirm('Discard unsaved company edits?')) screeningProfile(Number(e.target.value));
			else e.target.value = c.id;
		};
		$('profile-form').onsubmit = async (e) => {
			e.preventDefault();
			if (busy) return;
			const data = new FormData(e.target),
				after = Object.fromEntries([...data.entries()].map(([k, v]) => [k, v === '' ? null : String(v)]));
			after.approved = data.get('approved') === '' ? null : Number(data.get('approved'));
			busy = true;
			try {
				await change('company', c.id, before, after);
				if (state.view !== 'experience') await refresh();
				close();
				if (state.view !== 'experience') render();
				if (state.view === 'companies') ($('edit-company') || $('company-search')).focus();
				notify('Company decision saved');
			} catch (error) {
				notify(error.message);
			} finally {
				busy = false;
			}
		};
	}
	$('close-profile').focus();
}
$('screening').onclick = async () => {
	// Direct Experience visits have no company data until Settings needs it.
	if (state.view === 'experience') {
		try {
			await refresh('companies');
		} catch {
			return notify('Unable to load companies.');
		}
		if (state.view !== 'experience' || $('settings-menu').hidden) return;
	}
	screeningProfile();
};
const money = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
function readSalary(min, max) {
	if (min === null && max === null) return { salary: 'Salary not recorded', bounds: null };
	if (![min, max].every((n) => n === null || (Number.isSafeInteger(n) && n >= 0)) || (min !== null && max !== null && min > max)) {
		return { salary: 'Salary needs review', bounds: null };
	}
	const bounds = { min, max };
	if (min === null) return { salary: `Up to ${money(max)} USD`, bounds };
	if (max === null) return { salary: `From ${money(min)} USD`, bounds };
	return { salary: `${min === max ? money(min) : `${money(min)}–${money(max)}`} USD`, bounds };
}
function normalize(data) {
	companies = data.companies;
	const byListing = new Map();
	for (const q of data.questions) {
		const group = byListing.get(q.listing_id) ?? [];
		group.push({
			...q,
			rawAnswer: q.draft_answer,
			answer: q.draft_answer || '',
			instructions: plain(q.instructions),
			options: optionText(q.options),
		});
		byListing.set(q.listing_id, group);
	}
	statusList = [...new Set([...applicationStatuses, 'Dismissed', ...data.listings.map((j) => j.status).filter(Boolean)])];
	jobs = data.listings.map((r) => {
		let fields = byListing.get(r.id) ?? [],
			known = r.coverage.known,
			substantive = fields.filter((q) => q.disposition !== 'Not Needed' || q.answer.trim()),
			routine = fields.filter((q) => q.disposition === 'Not Needed' && !q.answer.trim()),
			closed = !!(r.closed_at || r.closed_on),
			dismissed = !!(r.dismissed_at || r.dismissed_on),
			date = r.applied_on || r.closed_at || r.closed_on || r.dismissed_at || r.dismissed_on || '';
		return {
			id: r.id,
			raw: r,
			co: r.company,
			role: r.title,
			fit: r.fit === 'Strong' ? 'High' : r.fit,
			age: -r.id,
			...readSalary(r.salary_min, r.salary_max),
			status: r.status || (dismissed ? 'Dismissed' : closed ? 'Closed' : 'Open'),
			date: Number.isFinite(Date.parse(date))
				? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(date))
				: date || 'Unknown',
			sortDate: Number.isFinite(Date.parse(date)) ? date : '',
			exactDate: date || 'Date unknown',
			postingOpen: !closed,
			qs: known ? substantive : null,
			allQs: fields,
			routine,
			description: r.notes || '',
			rationale: r.fit_reason || '',
		};
	});
	let bounds = jobs.flatMap((j) => (j.bounds ? [j.bounds.min, j.bounds.max].filter(Number.isFinite) : []));
	salaryDomain = { min: Math.min(160000, ...bounds), max: Math.max(280000, ...bounds) };
	for (let s of statusList)
		if (!knownStatuses.has(s)) {
			state.historyStatuses.add(s);
			knownStatuses.add(s);
		}
}
function plain(html) {
	if (!html) return '';
	const template = document.createElement('template');
	template.innerHTML = html;
	for (const element of template.content.querySelectorAll('script,style,iframe')) element.remove();
	return template.content.textContent || '';
}
function optionText(value) {
	if (!value) return '';
	try {
		const a = JSON.parse(value);
		return Array.isArray(a) ? a.map((o) => (typeof o === 'string' ? o : (o.label ?? o.text ?? o.value ?? o.id ?? ''))).join(' · ') : value;
	} catch {
		return value;
	}
}
function salaryLane(j) {
	let b = salaryBounds(j),
		label = j.salary + '; shared linear scale ' + money(salaryDomain.min) + ' to ' + money(salaryDomain.max);
	if (!b)
		return `<span class="salary-lane unknown" role="img" aria-label="${esc(j.salary)}" title="${esc(j.salary)}"><span class="salary-axis"></span></span>`;
	let position = (v) => ((v - salaryDomain.min) / (salaryDomain.max - salaryDomain.min)) * 100,
		left = position(b.min ?? b.max),
		right = position(b.max ?? b.min);
	return `<span class="salary-lane" role="img" aria-label="${esc(label)}" title="${esc(label)}"><span class="salary-axis"></span><span class="salary-fill ${b.min === null || b.max === null || b.min === b.max ? 'salary-point' : ''}" style="left:${left}%;width:${Math.max(0, right - left)}%"></span></span>`;
}
async function refresh(view = state.view) {
	const directory = view === 'companies';
	const r = await fetch(directory ? '/api/companies' : '/api/workspace', { cache: 'no-store' });
	if (!r.ok) throw new Error('Unable to load ' + (directory ? 'companies' : 'listings') + ' (' + r.status + '). Retry.');
	const data = await r.json();
	if (directory) {
		if (!Number.isFinite(data.now) || !Array.isArray(data.companies)) throw new Error('Monitoring data unavailable.');
		companies = data.companies;
		directoryState.now = data.now;
	} else normalize(data);
}
let modalReturn = null;
const knownStatuses = new Set(statusList);
async function load() {
	try {
		updateNavigation();
		$('main').setAttribute('aria-busy', 'true');
		if (state.view === 'experience') return await loadExperience();
		$('main').innerHTML = '<div class="empty" role="status">Loading workspace…</div>';
		await refresh();
		if (state.view === 'companies') return render();
		let deep = /^\/listings\/(\d+)/.exec(location.pathname);
		if (deep) {
			let j = jobs.find((j) => j.id === Number(deep[1]));
			if (j) {
				state.view = isQueue(j) ? 'queue' : 'history';
				state.selected = j.id;
				state.linkedListing = j.id;
				state.mobileDetail = true;
			}
		}
		prepareDetail();
		render();
		syncHash();
	} catch (e) {
		$('main').innerHTML =
			`<div class="empty" role="alert">${esc(e.message)}<p><button class="btn" data-action="retry">Retry</button></p></div>`;
	} finally {
		$('main').setAttribute('aria-busy', 'false');
	}
}
try {
	let saved = JSON.parse(sessionStorage.getItem('jobhunt-view') || '{}');
	Object.assign(viewMemory, saved.viewMemory || {});
	if (Object.hasOwn(sorts, saved.sort)) state.sort = saved.sort;
	state.filters = new Set((saved.filters || []).filter((x) => [...readinessFilters, ...opportunityFilters].includes(x)));
	if (saved.historyStatuses) state.historyStatuses = new Set(saved.historyStatuses);
} catch {}
const initialView = location.pathname.slice(1);
state.view = isDirectory(initialView) || initialView === 'history' ? initialView : 'queue';
let hash = location.hash.slice(1).split('/');
if (['queue', 'history'].includes(hash[0])) state.view = hash[0];
state.selected = Number(hash[1]) || viewMemory[state.view]?.selected || null;
state.search = viewMemory[state.view]?.search || '';
state.mobileDetail = !!hash[1];
state.linkedListing = Number(hash[1]) || null;
window.addEventListener('beforeunload', (e) => {
	if (edits.size || experienceDirty() || (state.view === 'experience' && busy)) {
		e.preventDefault();
		e.returnValue = '';
	}
});
document.addEventListener('keydown', (e) => {
	if (e.key === 'Tab') {
		let dialog = document.querySelector('[role="dialog"]');
		if (!dialog) return;
		let controls = [...dialog.querySelectorAll('button,input,select,textarea,a[href]')].filter((x) => !x.disabled),
			first = controls[0],
			last = controls.at(-1);
		if (e.shiftKey && document.activeElement === first) {
			e.preventDefault();
			last?.focus();
		} else if (!e.shiftKey && document.activeElement === last) {
			e.preventDefault();
			first?.focus();
		}
	}
});
load();

function fitRank(j) {
	return { High: 0, Good: 1, Stretch: 2 }[j.fit] ?? 3;
}
window.addEventListener('hashchange', () => {
	let parts = location.hash.slice(1).split('/');
	if (['queue', 'history'].includes(parts[0])) {
		if (isDirectory(state.view)) {
			location.replace('/' + (parts[0] === 'history' ? 'history' : '') + location.hash);
			return;
		}
		state.view = parts[0];
		state.selected = Number(parts[1]) || null;
		state.linkedListing = state.selected;
		state.search = viewMemory[state.view]?.search || '';
		state.mobileDetail = !!parts[1];
		prepareDetail();
		render();
	}
});
let focusTip;
document.addEventListener('focusin', (e) => {
	focusTip?.remove();
	let target = e.target.closest('[title]:focus-visible');
	if (!target) return;
	focusTip = document.createElement('div');
	focusTip.className = 'focus-tooltip';
	focusTip.textContent = target.title;
	document.body.append(focusTip);
	let r = target.getBoundingClientRect();
	focusTip.style.left = Math.max(8, Math.min(r.left, innerWidth - focusTip.offsetWidth - 8)) + 'px';
	focusTip.style.top = Math.min(r.bottom + 6, innerHeight - focusTip.offsetHeight - 8) + 'px';
});
document.addEventListener('focusout', () => focusTip?.remove());

function recordedDates(j) {
	const labels = {
		applied_on: 'Applied',
		closed_on: 'Posting closed',
		closed_at: 'Posting closed',
		dismissed_on: 'Dismissed',
		dismissed_at: 'Dismissed',
		last_checked_at: 'Posting checked',
		last_checked_on: 'Posting checked',
	};
	const values = Object.entries(labels).filter(([k]) => j.raw[k]);
	return values.length
		? '<h3>Recorded dates</h3>' + values.map(([k, label]) => '<p>' + label + ': ' + esc(j.raw[k]) + '</p>').join('')
		: '';
}

function selectTab(tab) {
	state.tab = tab;
	state.menu = false;
	$('detail').innerHTML = detailMarkup();
	$('tab-' + tab)?.focus();
}
document.addEventListener('keydown', (e) => {
	if (!e.target.matches('[role="tab"]') || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
	const tabs = [...e.target.parentElement.querySelectorAll('[role="tab"]')];
	const index = tabs.indexOf(e.target);
	const next =
		e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (index + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
	e.preventDefault();
	selectTab(tabs[next].dataset.tab);
});
