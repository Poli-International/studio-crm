// The client's profile (1.1.0, Henry's ideas of 2026-12-29): photos edited, sorted by category or hidden while the client
// looks at the screen; staff notes marked important; a signed form deleted by an administrator.
// app-features.js draws the tabs and calls the render functions here for the lists, so a choice in a list never
// empties what is being typed in the form above it.
(function () {
  const esc = window.escapeHtml, t = window.pdfLabel, $ = (id) => document.getElementById(id);
  const icon = (n) => `<svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-${n}></use></svg>`;
  const record = () => currentActiveProfileClient || {};
  const clientId = () => (record().client || record()).id;
  const toast = (en) => showStudioToast(t(en));
  const FIELD = 'padding:0.5rem;background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:6px;color:var(--ti-text, #F9FAFB);font-size:0.825rem;';
  const LABEL = 'font-size:0.75rem;color:var(--ti-muted, #9CA3AF);display:block;margin-bottom:3px;';
  const SMALL = 'padding:3px 8px;border:none;border-radius:4px;font-size:0.72rem;font-weight:600;cursor:pointer;';
  const GREY = SMALL + 'background:var(--ti-line, #374151);color:var(--ti-blue-ink, #60A5FA);';
  const RED = SMALL + 'background:none;color:var(--ti-alert, #EF4444);';

  // how the lists are shown; hidden things are out of sight again at each opening of a profile
  const view = { category: '', work: 'newest', notes: 'important', hidden: false, scans: false };
  window.resetClientRecordView = () => Object.assign(view, { category: '', hidden: false, scans: false });

  async function send(path, method, body) {
    let r, data = {};
    try { r = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }); data = await r.json(); } catch (e) { /* said below */ }
    if (!r || !r.ok) throw new Error(data.error || 'Could not save: the server did not answer');
    return data;
  }
  const options = (list, now) => list.map(([v, en]) => `<option value="${esc(v)}"${v === now ? ' selected' : ''}>${esc(t(en))}</option>`).join('');

  // ---- photo categories: the usual ones, then those the studio typed itself, on any client ----
  const CATEGORIES = [['Tattoo Session', 'Tattoo Session Work'], ['Piercing Session', 'Piercing'], ['PMU Session', 'Permanent makeup'], ['Before', 'Before the work'],
    ['Healed Result', 'Healed Aftercare Progress'], ['Stencil Design', 'Stencil & Skin Prep'], ['Reference', 'Reference picture'], ['Draft', 'Draft or idea']];
  const nameOf = (c) => { const known = CATEGORIES.find(([v]) => v === c); return known ? t(known[1]) : c || ''; };
  const ownCategories = () => [...new Set((record().work_categories || []).concat((record().tattoo_work || []).map((w) => w.category)))]
    .filter((c) => c && !CATEGORIES.some(([v]) => v === c)).sort();
  window.workCategoryField = (id, now) => `<select id="${id}" aria-label="${esc(t('Category'))}" onchange="workCategoryChosen('${id}')" style="width:100%;${FIELD}">${options(CATEGORIES, now)}`
    + ownCategories().map((c) => `<option value="${esc(c)}"${c === now ? ' selected' : ''} data-no-phrase>${esc(c)}</option>`).join('')
    + `<option value="+">${esc(t('Add your own category…'))}</option></select>
    <input type="text" id="${id}-own" maxlength="60" placeholder="${esc(t('Name of the new category'))}" aria-label="${esc(t('Name of the new category'))}" style="display:none;width:100%;margin-top:6px;${FIELD}" />`;
  window.workCategoryChosen = (id) => { const own = $(id + '-own'), on = $(id).value === '+'; own.style.display = on ? 'block' : 'none'; if (on) own.focus(); };
  window.workCategoryOf = (id) => { const v = $(id) ? $(id).value : ''; return v === '+' ? $(id + '-own').value.trim() : v; };

  // ---- Work and photos ----
  const SORTS = {
    newest: (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || b.id - a.id,
    oldest: (a, b) => -SORTS.newest(a, b),
    category: (a, b) => nameOf(a.category).localeCompare(nameOf(b.category)) || SORTS.newest(a, b),
    'category-z': (a, b) => nameOf(b.category).localeCompare(nameOf(a.category)) || SORTS.newest(a, b),
  };
  const hiddenBox = (id, on, n, call) => n ? `<label style="display:inline-flex;align-items:center;gap:6px;font-size:0.8rem;color:var(--ti-text2, #D1D5DB);cursor:pointer;"><input type="checkbox" id="${id}"${on ? ' checked' : ''} onchange="${call}" /> <span>${esc(t('Show hidden ({0})').replace('{0}', n))}</span></label>` : '';
  const hiddenTag = `<span style="background:var(--ti-panel, #111827);color:var(--ti-gold-ink, #FDE047);padding:2px 6px;border-radius:4px;font-size:0.7rem;font-weight:700;">${icon('lock')} `;

  window.renderClientWork = function () {
    const box = $('cp-work-list');
    if (!box) return;
    const all = record().tattoo_work || [];
    if (!all.length) {
      box.innerHTML = `<div style="text-align:center;padding:2.5rem;background:var(--ti-panel2, #1F2937);border:1px dashed var(--ti-line, #374151);border-radius:12px;color:var(--ti-muted, #9CA3AF);"><div style="font-size:2rem;margin-bottom:6px;">${icon('image')}</div><div>${esc(t('No artwork or photos uploaded for this client yet.'))}</div></div>`;
      return;
    }
    const seen = all.filter((w) => view.hidden || !w.hidden);
    const kinds = [...new Set(seen.map((w) => w.category || ''))].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    if (view.category && !kinds.includes(view.category)) view.category = '';
    const list = seen.filter((w) => !view.category || w.category === view.category).sort(SORTS[view.work]);
    box.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:0.75rem;align-items:center;margin-bottom:0.75rem;">
        <select id="cp-work-category" aria-label="${esc(t('Category'))}" onchange="setClientView('category', this.value)" style="${FIELD}"><option value="">${esc(t('All categories'))}</option>${kinds.filter(Boolean).map((c) => `<option value="${esc(c)}"${c === view.category ? ' selected' : ''}>${esc(nameOf(c))}</option>`).join('')}</select>
        <select id="cp-work-sort" aria-label="${esc(t('Order'))}" onchange="setClientView('work', this.value)" style="${FIELD}">${options([['newest', 'Newest first'], ['oldest', 'Oldest first'], ['category', 'Category, A to Z'], ['category-z', 'Category, Z to A']], view.work)}</select>
        ${hiddenBox('cp-work-hidden', view.hidden, all.filter((w) => w.hidden).length, "setClientView('hidden', this.checked)")}
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(min(100%, 230px), 1fr));gap:1rem;">${list.map((w) => `
        <div class="gallery-card-interactive" data-work="${Number(w.id)}" style="background:var(--ti-panel2, #1F2937);border:1px ${w.hidden ? 'dashed' : 'solid'} var(--ti-line, #374151);border-radius:10px;overflow:hidden;display:flex;flex-direction:column;">
          <div style="height:150px;background:var(--ti-panel, #111827);overflow:hidden;position:relative;">
            <img src="${esc(w.image_url)}" alt="${esc(w.title)}" loading="lazy" style="width:100%;height:100%;object-fit:cover;${w.hidden ? 'opacity:0.55;' : ''}" onerror="this.src='assets/studio_crm_logo.jpg'" />
            <span style="position:absolute;top:6px;right:6px;left:6px;display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end;">${w.hidden ? hiddenTag + esc(t('Hidden')) + '</span>' : ''}<span style="background:rgba(0,0,0,0.7);color:#F3F4F6;padding:2px 6px;border-radius:4px;font-size:0.7rem;font-weight:700;overflow-wrap:anywhere;">${esc(nameOf(w.category) || t('Tattoo'))}</span></span>
          </div>
          <div style="padding:0.75rem;flex:1;display:flex;flex-direction:column;justify-content:space-between;">
            <div data-no-phrase style="overflow-wrap:anywhere;">
              <div style="font-weight:700;font-size:0.85rem;color:var(--ti-text, #F9FAFB);margin-bottom:2px;">${esc(w.title)}</div>
              <div style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);margin-bottom:4px;">${icon('calendar')} ${esc(w.date || localDay(w.created_at))}</div>
              <div style="font-size:0.75rem;color:var(--ti-text2, #D1D5DB);line-height:1.3;">${esc(w.notes || w.description || '')}</div>
            </div>
            <div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
              <button type="button" onclick="openClientWorkLightbox(${Number(w.id)})" style="${GREY}">${esc(t('Zoom'))}</button>
              <button type="button" onclick="editClientWork(${Number(w.id)})" style="${GREY}">${esc(t('Edit'))}</button>
              <button type="button" onclick="hideClientWork(${Number(w.id)}, ${!w.hidden})" style="${GREY}">${esc(t(w.hidden ? 'Unhide' : 'Hide'))}</button>
              <button type="button" onclick="deleteClientTattooWork(${Number(clientId())}, ${Number(w.id)})" style="${RED}margin-left:auto;">${esc(t('Delete'))}</button>
            </div>
          </div>
        </div>`).join('')}</div>`
      + (list.length ? '' : `<div style="text-align:center;padding:1.5rem;color:var(--ti-muted, #9CA3AF);font-size:0.85rem;">${esc(t('The photos of this client are hidden.'))}</div>`);
  };
  const LISTS = { category: 'renderClientWork', work: 'renderClientWork', hidden: 'renderClientWork', notes: 'renderClientNotes', scans: 'renderClientScans' };
  window.setClientView = (what, value) => { view[what] = value; window[LISTS[what]](); };

  const workPath = (id) => `/api/clients/${clientId()}/tattoo-work/${id}`;
  async function changeWork(id, body) {
    const d = currentActiveProfileClient, r = await send(workPath(id), 'PATCH', body);
    d.tattoo_work = r.tattoo_work;
    d.work_categories = (d.work_categories || []).concat(r.work.category || []);   // a new one is in the list at once
    window.renderClientWork();
  }
  window.hideClientWork = async (id, hidden) => {
    try { await changeWork(id, { hidden }); toast(hidden ? 'Hidden: tick "Show hidden" to see it again' : 'Shown again'); } catch (e) { toast(e.message); }
  };

  window.editClientWork = function (id) {
    const w = (record().tattoo_work || []).find((x) => Number(x.id) === Number(id));
    if (!w) return;
    const box = document.createElement('dialog');
    box.id = 'cp-work-edit';
    box.setAttribute('aria-label', t('Edit photo'));
    box.style.cssText = 'width:min(480px, 94vw);max-height:92vh;overflow:auto;background:var(--ti-panel2, #1F2937);color:var(--ti-text, #F9FAFB);border:1px solid var(--ti-line, #374151);border-radius:12px;padding:1.25rem;box-shadow:0 0 0 100vmax rgba(0,0,0,0.6);';
    box.innerHTML = `<form style="display:flex;flex-direction:column;gap:0.75rem;">
        <h4 style="margin:0;font-size:1rem;">${esc(t('Edit photo'))}</h4>
        <img id="cpw-photo" src="${esc(w.image_url)}" alt="" style="max-width:100%;max-height:220px;border-radius:8px;object-fit:contain;align-self:center;" />
        <div><input type="file" id="cpw-file" accept="image/*" style="display:none;" /><button type="button" id="cpw-change" style="${GREY}padding:0.5rem 1rem;">${icon('camera')} ${esc(t('Change photo'))}</button></div>
        <div><label for="cpw-title" style="${LABEL}">${esc(t('Title'))}</label><input type="text" id="cpw-title" required value="${esc(w.title || '')}" style="width:100%;${FIELD}" /></div>
        <div><label for="cpw-category" style="${LABEL}">${esc(t('Category'))}</label>${window.workCategoryField('cpw-category', w.category)}</div>
        <div><label for="cpw-notes" style="${LABEL}">${esc(t('Description'))}</label><textarea id="cpw-notes" rows="4" style="width:100%;resize:vertical;${FIELD}">${esc(w.notes || w.description || '')}</textarea></div>
        <label style="display:flex;align-items:center;gap:8px;font-size:0.85rem;"><input type="checkbox" id="cpw-hidden"${w.hidden ? ' checked' : ''} /> <span>${esc(t('Hide it when the client is looking'))}</span></label>
        <div id="cpw-error" role="alert" style="color:var(--ti-alert-ink, #FCA5A5);font-size:0.8rem;"></div>
        <div style="display:flex;justify-content:flex-end;gap:8px;"><button type="button" id="cpw-cancel" style="padding:0.5rem 1rem;background:var(--ti-line, #374151);color:var(--ti-text, #F9FAFB);border:none;border-radius:6px;font-weight:700;cursor:pointer;">${esc(t('Cancel'))}</button>
        <button type="submit" style="padding:0.5rem 1.25rem;background:var(--ti-blue, #3B82F6);color:#FFF;border:none;border-radius:6px;font-weight:700;cursor:pointer;">${esc(t('Save changes'))}</button></div>
      </form>`;
    document.body.appendChild(box);
    let photo = '';
    const say = (en) => { $('cpw-error').textContent = en ? t(en) : ''; };
    box.addEventListener('close', () => box.remove());
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });   // closes this window, not the profile under it
    $('cpw-cancel').onclick = () => box.close();
    $('cpw-change').onclick = () => $('cpw-file').click();
    $('cpw-file').onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try { photo = await imageFileToDataUrl(file); $('cpw-photo').src = photo; say(''); } catch (err) { say('That file could not be read as an image'); }
    };
    box.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const category = window.workCategoryOf('cpw-category');
      if (!category) { say('Name of the new category'); return; }
      try {
        await changeWork(id, { title: $('cpw-title').value, category, notes: $('cpw-notes').value.trim(), hidden: $('cpw-hidden').checked, ...(photo ? { image_url: photo } : {}) });
        box.close();
        toast('Photo saved');
      } catch (err) { say(err.message); }
    };
    box.showModal();
  };

  // ---- Scans: the same mark; the signed form itself never changes ----
  window.renderClientScans = function () {
    const box = $('cp-scans-list'), scans = record().scans || [];
    if (!box) return;
    const list = scans.map((s, i) => [s, i]).filter(([s]) => view.scans || !s.hidden);
    box.innerHTML = `<div style="margin-bottom:0.75rem;">${hiddenBox('cp-scans-hidden', view.scans, scans.filter((s) => s.hidden).length, "setClientView('scans', this.checked)")}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(min(100%, 220px), 1fr));gap:1rem;">` + list.map(([s, i]) => `
        <div data-scan="${i}" style="background:var(--ti-panel2, #1F2937);border:1px ${s.hidden ? 'dashed' : 'solid'} var(--ti-line, #374151);border-radius:10px;overflow:hidden;display:flex;flex-direction:column;">
          <button type="button" onclick="openClientScanLightbox(${i})" title="${esc(s.label)}" style="height:150px;padding:0;border:0;background:var(--ti-panel, #111827);cursor:zoom-in;">
            <img src="${esc(s.url)}" alt="${esc(s.label + ' ' + s.page)}" loading="lazy" style="width:100%;height:100%;object-fit:contain;display:block;${s.hidden ? 'opacity:0.55;' : ''}" />
          </button>
          <div style="padding:0.75rem;display:flex;flex-direction:column;gap:2px;font-size:0.75rem;color:var(--ti-muted, #9CA3AF);">
            <div style="font-weight:700;font-size:0.85rem;color:var(--ti-text, #F9FAFB);">${esc(s.label)}</div>
            <div>Page ${Number(s.page)}</div>
            <div style="color:var(--ti-text2, #D1D5DB);">${esc(s.form_name || '')}</div>
            <div>${esc(localDay(s.saved_at))}</div>
            <div style="font-family:monospace;color:var(--ti-text2, #D1D5DB);">${esc(s.doc_id)}</div>
            <div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;"><a href="${esc(s.url)}" download="${esc(s.file_name)}" style="color:var(--ti-blue-ink, #60A5FA);font-weight:700;">Download</a>
            <button type="button" onclick="hideClientScan(${i}, ${!s.hidden})" style="${GREY}">${esc(t(s.hidden ? 'Unhide' : 'Hide'))}</button>${s.hidden ? hiddenTag + esc(t('Hidden')) + '</span>' : ''}</div>
          </div>
        </div>`).join('') + '</div>';
  };
  window.hideClientScan = async (i, hidden) => {
    const d = currentActiveProfileClient, s = d.scans[i];
    try { d.scans = (await send(s.url, 'PATCH', { hidden })).scans; window.renderClientScans(); toast(hidden ? 'Hidden: tick "Show hidden" to see it again' : 'Shown again'); } catch (e) { toast(e.message); }
  };

  // ---- Staff notes: important ones in red, first ----
  const COLORS = { 'Skin Sensitivity': '#F59E0B', 'Procedure Observation': '#8B5CF6', 'Consultation & Deposit': '#10B981' };   // red is for Important
  window.renderClientNotes = function () {
    const box = $('cp-notes-list'), d = record();
    if (!box) return;
    // an appointment's note shows here too, marked with where it came from (Henry, 2026-10-17: he looked for it here)
    const notes = (d.staff_notes || (d.client || {}).staff_notes || []).concat(appointmentNotes(d.appointments));
    const at = (n) => new Date(n.timestamp || n.createdAt || 0).getTime() || 0;
    notes.sort((a, b) => (view.notes === 'important' && !!b.important - !!a.important) || (view.notes === 'oldest' ? at(a) - at(b) : at(b) - at(a)));
    box.innerHTML = `<div style="font-size:0.85rem;font-weight:700;color:var(--ti-muted, #9CA3AF);margin-bottom:0.75rem;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
        <span>Notes (${notes.length}):</span>
        ${notes.length ? `<select id="cp-notes-sort" aria-label="${esc(t('Order'))}" onchange="setClientView('notes', this.value)" style="${FIELD}">${options([['important', 'Important first'], ['newest', 'Newest first'], ['oldest', 'Oldest first']], view.notes)}</select>` : ''}
      </div>` + (!notes.length ? `
      <div style="text-align:center;padding:2.5rem;background:var(--ti-panel2, #1F2937);border:1px dashed var(--ti-line, #374151);border-radius:12px;color:var(--ti-muted, #9CA3AF);">
        <div style="font-size:2rem;margin-bottom:6px;">${icon('lock')}</div>
        <div style="font-weight:700;color:var(--ti-text, #E5E7EB);font-size:0.95rem;">No Private Staff Notes Recorded Yet</div>
        <div style="font-size:0.8rem;margin-top:4px;">Use the form above to log observations, skin sensitivities, or booking notes.</div>
      </div>` : '<div style="display:flex;flex-direction:column;gap:0.75rem;">' + notes.map((n) => {
        const when = new Date(n.timestamp || n.createdAt || Date.now()), day = isNaN(when) ? new Date() : when;
        const color = n.important ? '#EF4444' : COLORS[n.category] || '#38BDF8';
        return `<div class="cp-note${n.important ? ' cp-note-important' : ''}" style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-left:${n.important ? 8 : 4}px solid ${color};border-radius:10px;padding:1rem;display:flex;flex-direction:column;gap:0.5rem;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              ${n.important ? `<span style="background:#DC2626;color:#FFF;padding:2px 8px;border-radius:6px;font-size:0.75rem;font-weight:800;">${esc(t('Important'))}</span>` : ''}
              <span style="background:var(--ti-panel, #111827);color:var(--ti-text, #F3F4F6);padding:2px 8px;border-radius:6px;font-size:0.75rem;font-weight:800;border:1px solid var(--ti-line, #374151);">${icon('user')} ${esc(n.author || 'Staff Member')}</span>
              <span style="font-size:0.72rem;color:var(--ti-muted, #9CA3AF);">(${esc(n.author_role || 'Staff')})</span>
              <span style="border:1px solid var(--ti-line2, #4B5563);color:var(--ti-text2, #D1D5DB);padding:1px 8px;border-radius:12px;font-size:0.7rem;font-weight:700;">${esc(n.category || 'Staff Note')}</span>
            </div>
            <span style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);font-family:monospace;">${icon('clock')} ${day.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} ${day.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          <p data-no-phrase style="margin:0;font-size:0.875rem;color:var(--ti-text, #E5E7EB);line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;">${esc(n.note || '')}</p>
          ${n.fromAppointment ? '' : `<div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;">
            <button type="button" onclick="markClientNote(${Number(n.id)}, ${!n.important})" style="${GREY}">${esc(t(n.important ? 'Not important' : 'Mark as important'))}</button>
            <button type="button" data-note="${Number(n.id)}" onclick="confirmDeleteClientStaffNote(${Number(clientId())}, ${Number(n.id)})" title="Delete Staff Note" style="${RED}">${esc(t('Delete'))}</button></div>`}
        </div>`; }).join('') + '</div>');
  };
  window.markClientNote = async (id, important) => {
    const d = currentActiveProfileClient;
    try { const r = await send(`/api/clients/${clientId()}/staff-notes/${id}`, 'PATCH', { important }); d.staff_notes = r.staff_notes; if (d.client) d.client.staff_notes = r.staff_notes; window.renderClientNotes(); } catch (e) { toast(e.message); }
  };

  // ---- Waivers: Delete, for administrators ----
  window.signedFormDeleteButton = (kind, id) => (window.screenAllowed && window.screenAllowed('settings')
    ? `<button type="button" class="cp-form-delete" onclick="deleteSignedForm('${kind}', ${Number(id)})" style="padding:0.4rem 0.75rem;background:none;color:var(--ti-alert, #EF4444);border:1px solid var(--ti-alert, #EF4444);border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;">${esc(t('Delete'))}</button>` : '');
  window.deleteSignedForm = function (kind, id) {
    const d = record(), form = (kind === 'waivers' ? d.waivers : d.consent_forms || []).find((f) => Number(f.id) === id) || {};
    openDeletionConfirmModal({
      title: t('Delete a signed form'),
      message: t('A signed form is the proof of what the client accepted, and many places require it to be kept for years. Delete it only if it is a test or a mistake. It cannot be brought back. Medical answers already copied to the client\'s record stay there.'),
      itemName: form.name || form.title || t('Liability and health waiver'),
      itemDetails: `${(d.client || {}).name || ''} · ${localTime(form.saved_at || form.date_signed || form.signed_at) || ''}`,
      confirmBtnText: t('Delete this form'),
      onConfirm: async () => {
        try { await send(`/api/${kind}/${id}`, 'DELETE'); } catch (e) { toast(e.message); return; }
        const gone = (f) => Number(f.id) !== id;
        if (kind === 'waivers') d.waivers = d.waivers.filter(gone);
        else { d.consent_forms = d.consent_forms.filter(gone); d.scans = (d.scans || []).filter((s) => Number(s.form_id) !== id); }
        renderClientProfileHeader(d);   // the counts on the tabs
        switchClientProfileTab('waivers');
        toast('Form deleted');
      },
    });
  };
})();
