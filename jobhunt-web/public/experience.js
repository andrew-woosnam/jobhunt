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

function experienceNote(record) {
	const { employer, role, start_date, end_date, title, summary, tags, details, caveats, sources, context } = record;
	const dates = start_date ? start_date + ' – ' + (end_date || 'Present') : end_date ? 'Until ' + end_date : '';
	return `<article>
		<div class="note-byline">${[employer, role, dates].filter(Boolean).map(esc).join(' · ')}</div>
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

async function loadExperience() {
	const main = $('main');
	main.innerHTML = '<div class="empty" role="status">Loading experiences…</div>';
	const response = await fetch('/api/experience', { cache: 'no-store' });
	const records = response.ok ? await response.json().catch(() => null) : null;
	if (!Array.isArray(records)) throw new Error('Unable to load experiences.');
	if (state.view !== 'experience') return;
	if (!records.length) {
		main.innerHTML = '<div class="empty" role="status">No experiences recorded.</div>';
		return;
	}
	main.innerHTML = `<div class="workspace notebook">
		<aside class="queue" aria-label="Experience directory">
			<label class="search">${icon('search')}<input id="experience-search" type="search" aria-label="Search experiences" placeholder="Search experiences…"></label>
			<div class="list" id="experience-list"></div>
		</aside>
		<section class="detail" aria-label="Selected experience">
			<button class="mobile-back" id="experience-back">${icon('back')} Experiences</button>
			<div class="note" id="experience-note" tabindex="0"></div>
		</section>
	</div>`;
	const workspace = main.querySelector('.workspace');
	const search = $('experience-search'), list = $('experience-list'), note = $('experience-note'), back = $('experience-back');
	let selected;
	function show(record) {
		selected = record;
		note.innerHTML = record ? experienceNote(record) : '';
		note.scrollTop = 0;
	}
	function filter() {
		const query = search.value.trim().toLowerCase();
		const matches = records.filter(r =>
			[r.title, r.summary, r.details, r.employer, ...r.tags].some(value => value.toLowerCase().includes(query)),
		);
		if (!matches.includes(selected)) show(matches[0]);
		workspace.classList.remove('mobile-detail');
		list.scrollTop = 0;
		list.innerHTML = matches.length ? '' : '<div class="empty" role="status">No matching experiences.</div>';
		// The API orders each role's experiences together.
		let employment;
		for (const record of matches) {
			if (employment !== record.employment_id) {
				employment = record.employment_id;
				list.insertAdjacentHTML('beforeend', `<h2>${esc(record.employer)}<small>${esc(record.role)}</small></h2>`);
			}
			const button = document.createElement('button');
			button.innerHTML = `<span>${esc(record.title)}</span><small>${evidenceLabel(record)}</small>`;
			if (selected === record) button.setAttribute('aria-current', 'true');
			button.onclick = () => {
				list.querySelector('[aria-current]')?.removeAttribute('aria-current');
				button.setAttribute('aria-current', 'true');
				show(record);
				workspace.classList.add('mobile-detail');
				if (matchMedia('(max-width:700px)').matches) back.focus();
			};
			list.append(button);
		}
	}
	back.onclick = () => {
		workspace.classList.remove('mobile-detail');
		list.querySelector('[aria-current]').focus();
	};
	search.oninput = filter;
	filter();
}
