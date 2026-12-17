// Only these block markers produce HTML. All notebook text stays literal.
function notebookText(text) {
	const blocks = [];
	let list = '';
	function endList() {
		if (list) blocks.push('</' + list + '>');
		list = '';
	}
	for (const line of text.split(/\r?\n/)) {
		const item = /^\s*(?:[-*+]|(\d+)\.)\s+(.+)$/.exec(line);
		if (item) {
			const type = item[1] ? 'ol' : 'ul';
			if (list !== type) {
				endList();
				list = type;
				blocks.push('<' + list + '>');
			}
			blocks.push('<li>' + esc(item[2]) + '</li>');
			continue;
		}
		endList();
		const heading = /^(#{1,6})\s+(.+)$/.exec(line);
		if (heading) {
			const level = heading[1].length > 2 ? 'h3' : 'h2';
			blocks.push(`<${level}>${esc(heading[2])}</${level}>`);
		} else if (line.trim()) blocks.push('<p>' + esc(line) + '</p>');
	}
	endList();
	return blocks.join('');
}

function evidenceLabel(record) {
	return record.status === 'verified' ? 'Verified' : 'Needs detail';
}

function employmentLabel({ employer, role, start_date, end_date }) {
	const dates = start_date ? start_date + ' – ' + (end_date || 'Present') : end_date ? 'Until ' + end_date : '';
	return [employer, role, dates].filter(Boolean).map(esc).join(' · ');
}

function experienceNote(record) {
	const { title, summary, tags, details, caveats, sources, context } = record;
	return `<article>
		<div class="note-byline">${record.archived_at ? 'Archived · ' : ''}${employmentLabel(record)}</div>
		<h1>${esc(title)}</h1>
		<div class="note-meta">My evidence · ${evidenceLabel(record)}
			${tags.map(tag => `<span>${esc(tag)}</span>`).join('')}</div>
		${summary ? `<p class="note-summary">${esc(summary)}</p>` : ''}
		${caveats ? `<aside class="note-caveats"><strong>Caveats</strong>${notebookText(caveats)}</aside>` : ''}
		${notebookText(details)}
		${sources ? `<details><summary>Sources</summary>${notebookText(sources)}</details>` : ''}
		${context ? `<details><summary>Employment context</summary>${notebookText(context)}</details>` : ''}
	</article>`;
}

function experienceDirty() {
	return $('experience-form')?.dataset.dirty === 'true';
}

function allowExperienceExit() {
	return !experienceDirty() || confirm('Discard unsaved experience changes?');
}

function experienceEditor(employments, record) {
	return `<form id="experience-form">
		<div class="note-actions"><strong>${record ? 'Edit experience' : 'New experience'}</strong>
			<button class="btn" type="button" id="cancel-experience">Cancel</button>
			<button class="btn primary" type="submit">Save</button>
		</div>
		<label>Title<input name="title" required></label>
		<label>Employment<select name="employment_id" required>
			<option value="">Choose a role…</option>
			${employments.map(e => `<option value="${e.id}">${employmentLabel(e)}</option>`).join('')}
		</select></label>
		<label>Summary<textarea name="summary" rows="2"></textarea></label>
		<label>Narrative details <small>Markdown headings and lists supported</small>
			<textarea name="details" rows="12"></textarea></label>
		<label>Caveats<textarea name="caveats" rows="3"></textarea></label>
		<label>My evidence<select name="status"><option value="needs-detail">Needs detail</option><option value="verified">Verified</option></select></label>
		<label>Tags <small>One per line</small><textarea name="tags" rows="2"></textarea></label>
		<label>Sources<textarea name="sources" rows="4"></textarea></label>
	</form>`;
}

async function loadExperience() {
	const main = $('main');
	main.innerHTML = '<div class="empty" role="status">Loading experiences…</div>';
	const response = await fetch('/api/experience?library=1', { cache: 'no-store' });
	let library = response.ok ? await response.json().catch(() => null) : null;
	if (!Array.isArray(library?.records) || !Array.isArray(library?.employments)) throw new Error('Unable to load experiences.');
	if (state.view !== 'experience') return;
	main.innerHTML = `<div class="workspace notebook">
		<aside class="queue" aria-label="Experience directory">
			<label class="search">${icon('search')}<input id="experience-search" type="search" aria-label="Search experiences" placeholder="Search experiences…"></label>
			<div class="notebook-tools"><button class="btn" id="add-experience">Add experience</button>
				<label><input type="checkbox" id="show-archived"> Include archived</label></div>
			<div class="list" id="experience-list"></div>
		</aside>
		<section class="detail" aria-label="Selected experience">
			<button class="mobile-back" id="experience-back">${icon('back')} Experiences</button>
			<div class="note" id="experience-note" tabindex="0"></div>
		</section>
	</div>`;
	const workspace = main.querySelector('.workspace');
	const search = $('experience-search'), list = $('experience-list'), note = $('experience-note'), back = $('experience-back');
	const archived = $('show-archived'), add = $('add-experience');
	let selected;

	function matches(record) {
		const query = search.value.trim().toLowerCase();
		return (archived.checked || !record.archived_at) &&
			[record.title, record.summary, record.details, record.employer, ...record.tags].some(value => value.toLowerCase().includes(query));
	}

	function show(record) {
		selected = record;
		note.scrollTop = 0;
		if (!record) {
			note.replaceChildren();
			workspace.classList.remove('mobile-detail');
			return;
		}
		const actions = record.archived_at ? '<button class="btn" id="restore-experience">Restore</button>' :
			'<button id="archive-experience">Archive</button><button class="btn" id="edit-experience">Edit</button>';
		note.innerHTML = `<div class="note-actions">${actions}</div>` + experienceNote(record);
		if (record.archived_at) {
			$('restore-experience').onclick = () => save('restore', record);
		} else {
			$('edit-experience').onclick = () => edit(record);
			$('archive-experience').onclick = () => confirmAction('Archive experience?',
				'You can read and restore this note by selecting Include archived.', () => save('archive', record));
		}
	}

	function filter() {
		const rows = library.records.filter(matches);
		if (!$('experience-form') && !rows.includes(selected)) show(rows[0]);
		add.disabled = !library.employments.length;
		const empty = add.disabled ? 'An existing employment record is required. Add one to the database before creating an experience.' :
			search.value.trim() ? 'No matching experiences.' : library.records.length ? 'No active experiences.' : 'No experiences recorded.';
		list.innerHTML = rows.length ? '' : `<div class="empty" role="status">${empty}</div>`;
		let employment;
		for (const record of rows) {
			if (employment !== record.employment_id) {
				employment = record.employment_id;
				list.insertAdjacentHTML('beforeend', `<h2>${esc(record.employer)}<small>${esc(record.role)}</small></h2>`);
			}
			const button = document.createElement('button');
			button.innerHTML = `<span>${esc(record.title)}</span><small>${record.archived_at ? 'Archived' : evidenceLabel(record)}</small>`;
			if (selected === record) button.setAttribute('aria-current', 'true');
			button.onclick = () => {
				if (busy || !allowExperienceExit()) return;
				list.querySelector('[aria-current]')?.removeAttribute('aria-current');
				button.setAttribute('aria-current', 'true');
				show(record);
				workspace.classList.add('mobile-detail');
				if (matchMedia('(max-width:700px)').matches) back.focus();
			};
			list.append(button);
		}
	}

	function cancel() {
		if (busy || !allowExperienceExit()) return;
		show(selected);
		filter();
		($('edit-experience') || add).focus();
	}

	function edit(record) {
		if (busy || !allowExperienceExit()) return;
		if (!$('toast').querySelector('button')) $('toast').hidden = true;
		note.innerHTML = experienceEditor(library.employments, record);
		const form = $('experience-form');
		const input = name => form.elements.namedItem(name);
		if (record) {
			for (const control of form.elements) {
				if (control.name) control.value = control.name === 'tags' ? record.tags.join('\n') : record[control.name];
			}
		}
		const original = new FormData(form);
		form.oninput = () => {
			form.dataset.dirty = String([...new FormData(form)].some(([key, value]) => value !== original.get(key)));
			input('title').setCustomValidity(input('title').value.trim() ? '' : 'Enter a title.');
		};
		$('cancel-experience').onclick = cancel;
		form.onsubmit = event => {
			event.preventDefault();
			if (busy) return;
			const fields = Object.fromEntries(new FormData(form));
			fields.employment_id = Number(fields.employment_id);
			fields.tags = record && fields.tags === original.get('tags') ? record.tags :
				fields.tags.split('\n').map(tag => tag.trim()).filter(Boolean);
			save(record ? 'edit' : 'create', record, fields);
		};
		workspace.classList.add('mobile-detail');
		note.scrollTop = 0;
		input('title').focus();
	}

	function displaySaved(snapshot, id, action) {
		library = snapshot;
		const record = library.records.find(r => r.id === id);
		if (action === 'archive' && !archived.checked) {
			show(undefined);
			filter();
			notify('Experience archived');
			return;
		}
		if (record.archived_at) archived.checked = true;
		const clear = !matches(record);
		if (clear) search.value = '';
		show(record);
		filter();
		list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
		note.focus({ preventScroll: true });
		const message = { create: 'Experience saved', edit: 'Experience saved', archive: 'Experience archived', restore: 'Experience restored' };
		notify(clear ? 'Showing saved experience. Search cleared.' : message[action] || 'Saved version loaded');
	}

	function conflict(snapshot, id) {
		const current = snapshot.records.find(r => r.id === id);
		const warning = document.createElement('div');
		warning.className = 'note-conflict';
		warning.innerHTML = `<strong role="alert">This experience has changed. Your changes were not saved.</strong>
			<details><summary>View saved version</summary>${experienceNote(current)}</details>
			<button class="btn">Load saved version</button>`;
		warning.querySelector('button').onclick = () => {
			if (!busy && allowExperienceExit()) displaySaved(snapshot, id);
		};
		note.prepend(warning);
		note.scrollTop = 0;
	}

	async function save(action, record, fields) {
		if (busy) return;
		busy = true;
		const actions = note.querySelector('.note-actions');
		const controls = workspace.querySelectorAll('button:not(:disabled), input, textarea, select');
		for (const control of controls) control.disabled = true;
		const status = document.createElement('span');
		status.setAttribute('role', 'status');
		status.textContent = 'Saving…';
		actions.prepend(status);
		note.querySelector('.note-error')?.remove();
		note.querySelector('.note-conflict')?.remove();
		const version = record && { id: record.id, updated_at: record.updated_at };
		try {
			const response = await fetch('/api/experience/change', {
				method: 'POST', headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action, ...version, fields }),
			});
			const result = await response.json();
			if (response.status === 409 && result.records) return conflict(result, record.id);
			if (!response.ok) {
				if (!result.error) throw new Error();
				const message = document.createElement('div');
				message.className = 'note-error';
				message.setAttribute('role', 'alert');
				message.textContent = result.error;
				note.prepend(message);
				note.scrollTop = 0;
				return;
			}
			if (!result.records?.some(row => row.id === result.id) || !Array.isArray(result.employments)) throw new Error();
			displaySaved(result, result.id, action);
		} catch {
			note.insertAdjacentHTML('afterbegin', '<div class="note-error" role="alert">Save unconfirmed. Check the library in another tab before retrying.</div>');
			note.scrollTop = 0;
		} finally {
			status.remove();
			for (const control of controls) control.disabled = false;
			busy = false;
		}
	}

	back.onclick = () => {
		if (busy || !allowExperienceExit()) return;
		if ($('experience-form')) {
			show(selected);
			filter();
		}
		workspace.classList.remove('mobile-detail');
		(list.querySelector('[aria-current]') || add).focus();
	};
	add.onclick = () => edit();
	search.oninput = archived.onchange = filter;
	filter();
}
