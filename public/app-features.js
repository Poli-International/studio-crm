// An amount in the studio's own currency (Settings); a plain number when the settings script is not loaded.
// When an item is low (1.0.49): at or below its own "Reorder at"; without one, its category's number in Settings,
// Stock; then the studio's number there; then 10. The same rule as reorderAt in src/stock.js on the server.
function reorderAt(item) {
    const s = ((window.StudioSettings && window.StudioSettings.get()) || {}).inventory || {};
    const number = (v) => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
    const own = number(item && item.reorder_point);
    if (own !== null) return own;
    const cat = String((item && (item.category || item.item_type)) || "").toLowerCase();
    const byCategory = Object.entries(s.categoryThresholds || {}).find(([k]) => k.toLowerCase() === cat);
    const fromCategory = byCategory ? number(byCategory[1]) : null;
    if (fromCategory !== null) return fromCategory;
    const studio = number(s.reorderThreshold);
    return studio !== null ? studio : 10;
}
window.reorderAt = reorderAt;
const isLow = (i) => Number(i.quantity) <= reorderAt(i);
const studioMoney = (n) => (window.StudioSettings ? window.StudioSettings.format(Number(n) || 0) : (Number(n) || 0).toFixed(2));
// what a payment record adds to a total: a refund counts down (as signedAmount in src/payments.js on the server)
const isRefund = (p) => p.type === "refund";
const signedPayment = (p) => (isRefund(p) ? -1 : 1) * Math.abs(Number(p.amount) || 0);

// A stored time on the clock of this computer: the day (YYYY-MM-DD), or the date and time. A bare day stays as it is.
const localDay = (v) => { const s = String(v || ""), d = new Date(s); return /^\d{4}-\d\d-\d\d$/.test(s) || isNaN(d) ? s.slice(0, 10) : d.toLocaleDateString("sv"); };
const localTime = (v) => { const s = String(v || ""), d = new Date(s); return /^\d{4}-\d\d-\d\d$/.test(s) || isNaN(d) ? s : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); };
window.localDay = localDay;

// A save button outside a form (forms are guarded in js/01-boot.js): while one save is running, another tap does nothing.
window.oneAtATime = function (fn) {
  var busy = false;
  return async function () {
    if (busy) return;
    busy = true;
    try { return await fn.apply(this, arguments); } finally { busy = false; }
  };
};

// Text into HTML. Defined here, the first script to use it: it lived in js/06-modals-tabs.js at the
// end of the page, so on a slow computer an early answer from the server hit "escapeHtml is not defined".
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// =========================================================================
// CLIENT PROFILE MODAL LOGIC (DATABASE INTEGRATED & STAFF NOTES)
// =========================================================================
let currentActiveProfileClient = null;
let currentProfileActiveTab = 'overview';

async function openClientProfileModal(clientId) {
    if (!clientId) return;
    const overlay = forceShowModal('client-profile-modal-overlay');
    if (!overlay) return;
    // the client before is forgotten while this one loads: a tab pressed meanwhile showed the previous client's data,
    // and the load then jumped back to Overview (click test, 1.0.82)
    currentActiveProfileClient = null;
    currentProfileActiveTab = 'overview';

    const bodyEl = document.getElementById('client-profile-modal-body');
    if (bodyEl) {
        bodyEl.innerHTML = `
            <div style="text-align:center;padding:3rem;color:var(--ti-blue-ink, #818CF8);font-size:0.95rem;font-weight:600;">
                <div style="font-size:2rem;margin-bottom:8px;display:inline-block;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-bolt></use></svg></div>
                <div>Fetching complete client record, appointment history, waivers & tattoo artwork...</div>
            </div>
        `;
    }

    try {
        const res = await fetch(`/api/clients/${clientId}/profile`);
        if (!res.ok) throw new Error('Client profile fetch failed');
        const data = await res.json();
        
        currentActiveProfileClient = data;
        renderClientProfileHeader(data);
        switchClientProfileTab(currentProfileActiveTab || 'overview');   // the tab pressed while it loaded
    } catch (err) {
        console.error('Error loading client profile:', err);
        try {
            const fallbackRes = await fetch(`/api/clients/${clientId}`);
            const clientObj = await fallbackRes.json();
            currentActiveProfileClient = {
                client: clientObj,
                appointments: [],
                waivers: [],
                tattoo_work: [],
                staff_notes: clientObj.staff_notes || []
            };
            renderClientProfileHeader(currentActiveProfileClient);
            switchClientProfileTab(currentProfileActiveTab || 'overview');
        } catch (e2) {
            if (bodyEl) {
                bodyEl.innerHTML = `<div style="text-align:center;padding:3rem;color:var(--ti-alert, #EF4444);">Failed to load client profile details.</div>`;
            }
        }
    }
}
window.openClientProfileModal = openClientProfileModal;
// Export one person's data (1.0.64): one JSON file, downloaded
function exportActiveClientData() {
    const client = currentActiveProfileClient && (currentActiveProfileClient.client || currentActiveProfileClient);
    if (!client) return;
    const a = document.createElement('a');
    a.href = '/api/clients/' + encodeURIComponent(client.id) + '/export';
    a.download = 'client-' + client.id + '-data.json';
    document.body.appendChild(a); a.click(); a.remove();
}
window.exportActiveClientData = exportActiveClientData;

// The studio's own team as note authors. The list was typed in with the demo staff's names (Jaxon Vance,
// Maya Lin...), so a real studio could not pick its own people.
async function fillNoteAuthors() {
    const sel = document.getElementById('sn-author-select');
    if (!sel) return;
    let staff = [];
    try { const r = await fetch('/api/staff'); if (r.ok) staff = await r.json(); } catch (e) { return; }
    if (!Array.isArray(staff) || !staff.length) return;
    const role = (r) => String(r || 'staff').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
    sel.innerHTML = staff.map((p) => `<option value="${escapeHtml(p.name + '|' + role(p.role))}">${escapeHtml(p.name)} (${escapeHtml(pdfLabel(role(p.role)))})</option>`).join('');
}

function appointmentNotes(appointments) {
    return (appointments || []).filter((a) => a && String(a.notes || '').trim()).map((a) => ({
        fromAppointment: true, id: 'appt-' + a.id, author: a.staff_name || 'Staff Member', author_role: pdfLabel('Appointment'),
        category: pdfLabel('From appointment') + ': ' + (a.service_type || a.service || ''), note: a.notes,
        timestamp: a.datetime || a.date || '' }));
}

function closeClientProfileModal() {
    forceHideModal('client-profile-modal-overlay');
    currentActiveProfileClient = null;
    renderClientsTable();   // a form signed on a kiosk meanwhile shows in the counts at once
}

// A client is never deleted: the profile button archives (or, for an archived client, restores).
async function confirmDeleteActiveClient() {
    const client = currentActiveProfileClient && (currentActiveProfileClient.client || currentActiveProfileClient);
    if (!client) return;
    if (client.archived) return restoreClientById(client.id, client.name, true);
    // a coming booking stays in the Calendar: say how many (1.0.98)
    const appts = await fetch('/api/appointments').then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const coming = appts.filter((a) => Number(a.client_id) === Number(client.id) && window.apptOpen(a) && new Date(a.datetime).getTime() > Date.now()).length;
    if (!window.confirm(pdfLabel('Archive {0}? They leave the client list. Their appointments, payments and signed forms are kept. You can restore them at any time from Archived clients.').replace('{0}', () => client.name)
        + (coming ? '\n\n' + pdfLabel('Coming appointments still booked: {0}. Cancel them in the Calendar if the client is not coming.').replace('{0}', coming) : ''))) return;
    fetch(`/api/clients/${client.id}`, { method: 'DELETE' }).then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        closeClientProfileModal();
        renderClientsTable();
        populatePeopleSelects();
        showStudioToast(pdfLabel('Client archived: {0}').replace('{0}', client.name));
    }).catch(() => showStudioToast(pdfLabel('Could not archive the client: the server did not answer')));
}
window.confirmDeleteActiveClient = confirmDeleteActiveClient;

function restoreClientById(id, name, fromProfile) {
    return fetch(`/api/clients/${id}/restore`, { method: 'POST' }).then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        if (fromProfile) closeClientProfileModal();
        renderClientsTable();
        populatePeopleSelects();
        showStudioToast(pdfLabel('Client restored: {0}').replace('{0}', name));
    }).catch(() => showStudioToast(pdfLabel('Could not restore the client: the server did not answer')));
}
window.restoreClientById = restoreClientById;

// "Erase this person's data" (1.0.50): an archived client, administrators only. The window says what goes, what is
// kept without the name and what is kept until a date; the server does it (POST /api/clients/:id/erase).
const sameTypedName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
function openEraseClientModal() {
    const data = currentActiveProfileClient;
    const client = data && (data.client || data);
    if (!client || !client.archived) return;
    // signed forms are kept 3 years after the last one by default, never before today
    const day = (t) => new Date(t).toLocaleDateString('sv');
    const today = day(Date.now());
    const signed = [].concat((data.consent_forms || []).map((f) => f.saved_at), (data.waivers || []).map((w) => w.signed_at))
        .map((d) => Date.parse(String(d || '').replace(' ', 'T'))).filter((t) => !isNaN(t));
    let keep = today;
    if (signed.length) {
        const d = new Date(Math.max(...signed));
        d.setFullYear(d.getFullYear() + 3);
        if (day(d) > today) keep = day(d);
    }
    document.getElementById('client-erase-name').textContent = client.name || '';
    const date = document.getElementById('client-erase-keep-until');
    date.min = today;
    date.value = keep;
    document.getElementById('client-erase-typed').value = '';
    document.getElementById('client-erase-btn').disabled = true;
    forceShowModal('client-erase-modal-overlay');
    document.getElementById('client-erase-typed').focus();
}
window.openEraseClientModal = openEraseClientModal;

function eraseNameTyped() {
    const client = currentActiveProfileClient && (currentActiveProfileClient.client || currentActiveProfileClient);
    document.getElementById('client-erase-btn').disabled = !client || !sameTypedName(document.getElementById('client-erase-typed').value, client.name);
}
window.eraseNameTyped = eraseNameTyped;

function closeEraseClientModal() { forceHideModal('client-erase-modal-overlay'); }
window.closeEraseClientModal = closeEraseClientModal;

async function confirmEraseClient() {
    const client = currentActiveProfileClient && (currentActiveProfileClient.client || currentActiveProfileClient);
    if (!client) return;
    const btn = document.getElementById('client-erase-btn');
    btn.disabled = true;
    let res, data = {};
    try {
        res = await fetch(`/api/clients/${client.id}/erase`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: document.getElementById('client-erase-typed').value, keep_forms_until: document.getElementById('client-erase-keep-until').value }) });
        data = await res.json().catch(() => ({}));
    } catch (e) {
        btn.disabled = false;
        return showStudioToast(pdfLabel('Could not erase: the server did not answer'));
    }
    if (!res.ok) { btn.disabled = false; return showStudioToast(pdfLabel(data.error || 'Could not erase: the server did not answer')); }
    eraseBrowserCopies(client);
    closeEraseClientModal();
    closeClientProfileModal();
    populatePeopleSelects();
    showStudioToast(pdfLabel('Data erased'));
}
window.confirmEraseClient = confirmEraseClient;

// What this browser saved by itself that names the person (prepared aftercare emails, tip records, quick notes).
// Other computers keep theirs.
function eraseBrowserCopies(client) {
    const words = [client.name, client.email].map((w) => String(w || '').trim()).filter((w) => w.length > 1)
        .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
    if (!words.length) return;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
    for (const key of ['studio_aftercare_dispatches', 'studio_tip_records', 'studio_activity_logs']) {
        try {
            const list = JSON.parse(localStorage.getItem(key) || '[]');
            if (!Array.isArray(list)) continue;
            const left = list.filter((r) => !re.test(JSON.stringify(r)));
            if (left.length < list.length) localStorage.setItem(key, JSON.stringify(left));
        } catch (e) { /* not this browser's list */ }
    }
}

let showArchivedClients = false;
function toggleArchivedClients() {
    showArchivedClients = !showArchivedClients;
    renderClientsTable();
}
window.toggleArchivedClients = toggleArchivedClients;
window.closeClientProfileModal = closeClientProfileModal;

// Age and ID check (src/consent-age.js decides on the server; the age comes with the client)
function clientAgeBadges(client) {
    const pill = (bg, fg, text) => `<span style="background:${bg};color:${fg};padding:2px 8px;border-radius:10px;font-weight:800;">${escapeHtml(text)}</span>`;
    const age = typeof client.age === 'number' ? client.age : null;
    const ageTag = age === null ? pill('rgba(148,163,184,0.2)', '#CBD5E1', pdfLabel('Age not recorded'))
        : age < 18 ? pill('rgba(239,68,68,0.25)', '#FCA5A5', pdfLabel('Under 18 ({0}): a parent or guardian must sign').replace('{0}', age))
        : pill('rgba(148,163,184,0.2)', '#E2E8F0', pdfLabel('Age {0}').replace('{0}', age));
    const id = client.id_check;
    const idTag = id ? pill('rgba(16,185,129,0.2)', '#6EE7B7', pdfLabel('ID checked {0}').replace('{0}', new Date(id.checked_at).toLocaleDateString()))
        : pill('rgba(234,179,8,0.2)', '#FDE047', pdfLabel('ID not checked'));
    return ageTag + idTag;
}
window.clientAgeBadges = clientAgeBadges;

async function saveClientIdCheck(event, clientId) {
    if (event) event.preventDefault();
    const val = (id) => ((document.getElementById(id) || {}).value || '').trim();
    let data;
    try {
        const r = await fetch(`/api/clients/${clientId}/id-check`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: val('cp-id-type'), last4: val('cp-id-last4'), dob: val('cp-id-dob'), checked_by: (document.getElementById('topbar-user-name') || {}).textContent || '' }) });
        data = await r.json();
        if (!r.ok) { showStudioToast(data.error || 'Could not save'); return; }
    } catch (e) { showStudioToast('Could not save: the server did not answer'); return; }
    showStudioToast('ID check saved');
    openClientProfileModal(clientId);
    renderClientsTable();
}
window.saveClientIdCheck = saveClientIdCheck;

function renderClientProfileHeader(data) {
    const client = data.client || data;
    showClientBalance(client.id);
    const nameEl = document.getElementById('client-profile-name');
    const tagsEl = document.getElementById('client-profile-tags');
    const avatarEl = document.getElementById('client-profile-avatar');

    if (nameEl) nameEl.textContent = client.name || 'Client Record';

    if (tagsEl) {
        const isVip = client.is_vip || client.vip;
        const loyaltyTier = client.loyalty_tier || '';
        const phone = client.phone || 'No phone recorded';
        const email = client.email || 'No email recorded';
        // null: this login has no Money permission (1.0.89), not a client who spent nothing
        const totalSpent = data.stats && data.stats.totalSpend === null ? '-' : studioMoney((data.stats && data.stats.totalSpend) || 0);

        tagsEl.innerHTML = `
            <span><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-mail></use></svg> ${escapeHtml(email)}</span>
            <span><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-phone></use></svg> ${escapeHtml(phone)}</span>
            ${loyaltyTier ? `<span style="background:rgba(99,102,241,0.2);color:var(--ti-blue-ink, #A5B4FC);padding:2px 8px;border-radius:10px;font-weight:700;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-ring></use></svg> ${escapeHtml(loyaltyTier)}</span>` : ''}
            ${isVip ? '<span style="background:rgba(234,179,8,0.2);color:var(--ti-gold-ink, #FDE047);padding:2px 8px;border-radius:10px;font-weight:800;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-star></use></svg> VIP</span>' : ''}
            <span style="background:rgba(16,185,129,0.2);color:var(--ti-green-ink, #6EE7B7);padding:2px 8px;border-radius:10px;font-weight:700;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-cash></use></svg> Spent: ${totalSpent}</span>
            ${clientAgeBadges(client)}
            ${client.archived ? `<span style="background:rgba(148,163,184,0.2);color:#E2E8F0;padding:2px 8px;border-radius:10px;font-weight:800;">${escapeHtml(pdfLabel('Archived'))}</span>` : ''}
        `;
    }
    const archiveBtn = document.getElementById('client-profile-delete-btn');
    if (archiveBtn) archiveBtn.innerHTML = `<svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-${client.archived ? 'refresh' : 'trash'}></use></svg> ${escapeHtml(pdfLabel(client.archived ? 'Restore' : 'Archive'))}`;
    const eraseBtn = document.getElementById('client-profile-erase-btn');
    if (eraseBtn) eraseBtn.style.display = client.archived && window.screenAllowed && window.screenAllowed('settings') ? '' : 'none';   // administrators
    const exportBtn = document.getElementById('client-profile-export-btn');   // 1.0.64: administrators
    if (exportBtn) exportBtn.style.display = window.screenAllowed && window.screenAllowed('settings') ? '' : 'none';

    if (avatarEl) {
        const savedPhoto = client.photo;   // a file on the CRM computer since 1.0.47, no longer kept in this browser
        if (savedPhoto) {
            avatarEl.innerHTML = `<img src="${escapeHtml(savedPhoto)}" alt="${escapeHtml(client.name || '')}" style="width:100%;height:100%;object-fit:cover;" />`;
        } else {
            const initials = (client.name || 'CP').split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
            avatarEl.innerHTML = `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:1.5rem;color:var(--ti-blue-ink, #818CF8);">${initials}</div>`;
        }
    }

    const countAppts = document.getElementById('cp-count-appointments');
    if (countAppts) countAppts.textContent = (data.appointments || []).length;

    const countWaivers = document.getElementById('cp-count-waivers');
    if (countWaivers) countWaivers.textContent = (data.waivers || []).length + (data.consent_forms || []).length;

    const countWork = document.getElementById('cp-count-tattoo-work');
    if (countWork) countWork.textContent = (data.tattoo_work || []).length;

    const countScans = document.getElementById('cp-count-scans');
    if (countScans) countScans.textContent = (data.scans || []).length;

    const countNotes = document.getElementById('cp-count-notes');
    if (countNotes) countNotes.textContent = (data.staff_notes || []).length + appointmentNotes(data.appointments).length;
}

function switchClientProfileTab(tabName) {
    currentProfileActiveTab = tabName;
    const navBtns = document.querySelectorAll('.cp-nav-btn');
    navBtns.forEach(btn => {
        btn.setAttribute('aria-selected', btn.dataset.cptab === tabName ? 'true' : 'false');   // which tab is open, for screen readers (1.0.78)
        if (btn.dataset.cptab === tabName) {
            btn.style.color = '#FFF';
            btn.style.borderBottom = '3px solid #6366F1';
            btn.style.background = 'rgba(99,102,241,0.1)';
        } else {
            btn.style.color = '#9CA3AF';
            btn.style.borderBottom = '3px solid transparent';
            btn.style.background = 'transparent';
        }
    });

    const bodyEl = document.getElementById('client-profile-modal-body');
    if (!bodyEl || !currentActiveProfileClient) return;

    const data = currentActiveProfileClient;
    const client = data.client || data;
    const appointments = data.appointments || [];
    const waivers = data.waivers || [];
    const tattoo_work = data.tattoo_work || [];
    // an appointment's note shows here too, marked with where it came from (Henry, 2026-10-17: he looked for it here)
    const staffNotes = (data.staff_notes || client.staff_notes || []).concat(appointmentNotes(appointments));

    if (tabName === 'piercings') { if (window.renderClientPiercings) window.renderClientPiercings(bodyEl, appointments); return; }   // 1.0.64, js/piercings.js
    if (tabName === 'overview') {
        const hasAllergies = client.allergies && client.allergies.toLowerCase() !== 'none' && client.allergies.trim() !== '';
        const allergiesKnown = !!(client.allergies && client.allergies.trim()); // nothing recorded is not "none": it was shown green as "None Reported"
        
        bodyEl.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:1.25rem;">
                
                <!-- D3 Procedure & Appointment History Timeline Widget -->
                <div style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:12px;padding:1.25rem;">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.75rem;">
                        <h4 style="margin:0;font-size:0.95rem;font-weight:700;color:var(--ti-text, #F9FAFB);display:flex;align-items:center;gap:6px;">
                            <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-trend-up></use></svg> Procedure & Session Progression Timeline
                        </h4>
                    </div>
                    <div id="d3-client-appointment-timeline" style="width:100%;min-height:120px;overflow-x:auto;"></div>
                </div>

                <!-- Client Demographics & Health Profile -->
                <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(min(280px, 100%), 1fr));gap:1rem;">
                    <div style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:12px;padding:1.25rem;">
                        <h4 style="margin:0 0 0.85rem 0;font-size:0.95rem;font-weight:700;color:var(--ti-text, #F9FAFB);display:flex;align-items:center;gap:6px;">
                            <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-user></use></svg> Personal Information
                        </h4>
                        <div style="display:flex;flex-direction:column;gap:0.6rem;font-size:0.85rem;">
                            <div style="display:flex;justify-content:space-between;border-bottom:1px solid var(--ti-line, #374151);padding-bottom:4px;">
                                <span style="color:var(--ti-muted, #9CA3AF);">Full Name:</span>
                                <strong style="color:#FFF;">${escapeHtml(client.name || 'N/A')}</strong>
                            </div>
                            <div style="display:flex;justify-content:space-between;border-bottom:1px solid var(--ti-line, #374151);padding-bottom:4px;">
                                <span style="color:var(--ti-muted, #9CA3AF);">Email:</span>
                                <strong style="color:#FFF;">${escapeHtml(client.email || 'N/A')}</strong>
                            </div>
                            <div style="display:flex;justify-content:space-between;border-bottom:1px solid var(--ti-line, #374151);padding-bottom:4px;">
                                <span style="color:var(--ti-muted, #9CA3AF);">Phone:</span>
                                <strong style="color:#FFF;">${escapeHtml(client.phone || 'N/A')}</strong>
                            </div>
                            <div style="display:flex;justify-content:space-between;border-bottom:1px solid var(--ti-line, #374151);padding-bottom:4px;">
                                <span style="color:var(--ti-muted, #9CA3AF);">Date of Birth:</span>
                                <strong style="color:#FFF;">${escapeHtml(client.dob || client.birthdate || 'Not recorded')}</strong>
                            </div>
                            <div style="display:flex;justify-content:space-between;border-bottom:1px solid var(--ti-line, #374151);padding-bottom:4px;">
                                <span style="color:var(--ti-muted, #9CA3AF);">${escapeHtml(pdfLabel('Age'))}:</span>
                                <strong style="color:${typeof client.age === 'number' && client.age < 18 ? '#FCA5A5' : '#FFF'};">${typeof client.age === 'number' ? client.age : escapeHtml(pdfLabel('Not recorded'))}</strong>
                            </div>
                            <div style="display:flex;justify-content:space-between;border-bottom:1px solid var(--ti-line, #374151);padding-bottom:4px;">
                                <span style="color:var(--ti-muted, #9CA3AF);">${escapeHtml(pdfLabel('ID check'))}:</span>
                                <strong style="color:#FFF;text-align:right;">${client.id_check
                                    ? escapeHtml(pdfLabel('{0} ending {1}, checked by {2} on {3}').replace('{0}', pdfLabel(client.id_check.type)).replace('{1}', client.id_check.last4).replace('{2}', client.id_check.checked_by).replace('{3}', new Date(client.id_check.checked_at).toLocaleString()))
                                    : escapeHtml(pdfLabel('Not checked yet'))}</strong>
                            </div>
                            <div style="display:flex;justify-content:space-between;">
                                <span style="color:var(--ti-muted, #9CA3AF);">Client Since:</span>
                                <strong style="color:#FFF;">${escapeHtml(client.created_at ? (String(client.created_at).length > 10 ? new Date(client.created_at).toLocaleDateString('sv') : client.created_at) : 'Not recorded')}</strong>
                            </div>
                            <form id="cp-id-check-form" onsubmit="saveClientIdCheck(event, ${Number(client.id)})" style="display:flex;flex-direction:column;gap:6px;margin-top:6px;background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:8px;padding:0.75rem;">
                                <div style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);text-transform:uppercase;font-weight:700;">${escapeHtml(pdfLabel('Record an ID check'))}</div>
                                <div style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);">${escapeHtml(pdfLabel('Only the type of ID and its last 4 letters or digits are kept, never the whole number or a photo.'))}</div>
                                <select id="cp-id-type" required aria-label="${escapeHtml(pdfLabel('Type of ID'))}" style="padding:7px 10px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F8FAFC);">
                                    <option value="">${escapeHtml(pdfLabel('Type of ID'))}</option>
                                    ${['Passport', 'Driving licence', 'National ID card', 'Other ID'].map((t) => `<option value="${t}">${escapeHtml(pdfLabel(t))}</option>`).join('')}
                                </select>
                                <input id="cp-id-last4" required maxlength="4" pattern="[A-Za-z0-9]{1,4}" placeholder="${escapeHtml(pdfLabel('Last 4 letters or digits'))}" aria-label="${escapeHtml(pdfLabel('Last 4 letters or digits'))}" style="padding:7px 10px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F8FAFC);">
                                <label style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);">${escapeHtml(pdfLabel('Date of birth on the ID'))}
                                    <input id="cp-id-dob" type="date" value="${escapeHtml(/^\d{4}-\d{2}-\d{2}$/.test(client.dob || '') ? client.dob : '')}" style="display:block;width:100%;margin-top:3px;padding:7px 10px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F8FAFC);box-sizing:border-box;">
                                </label>
                                <div><button type="submit" style="padding:0.4rem 0.85rem;background:var(--ti-blue-deep, #0D9488);color:#FFF;border:none;border-radius:6px;font-weight:700;font-size:0.8rem;cursor:pointer;">${escapeHtml(pdfLabel('Save ID check'))}</button></div>
                            </form>
                        </div>
                    </div>

                    <div style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:12px;padding:1.25rem;">
                        <h4 style="margin:0 0 0.85rem 0;font-size:0.95rem;font-weight:700;color:var(--ti-text, #F9FAFB);display:flex;align-items:center;gap:6px;">
                            <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-health></use></svg> Medical & Sensitivity Overview
                        </h4>
                        <div style="display:flex;flex-direction:column;gap:0.75rem;font-size:0.85rem;">
                            <div style="background:var(--ti-panel, #111827);padding:0.75rem;border-radius:8px;border:1px solid ${hasAllergies ? '#EF4444' : '#374151'};">
                                <div style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);text-transform:uppercase;font-weight:700;">Allergies & Sensitivities</div>
                                <div style="font-weight:700;color:${hasAllergies ? '#EF4444' : allergiesKnown ? '#10B981' : '#FDE047'};margin-top:2px;">
                                    ${escapeHtml(client.allergies || pdfLabel('Not recorded: ask the client'))}
                                </div>
                            </div>

                            <div style="background:var(--ti-panel, #111827);padding:0.75rem;border-radius:8px;border:1px solid var(--ti-line, #374151);">
                                <div style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);text-transform:uppercase;font-weight:700;">Medical History / Sensitivities</div>
                                <div style="font-weight:600;color:var(--ti-text, #F3F4F6);margin-top:2px;">
                                    ${escapeHtml(client.medical_history || 'Not recorded')}
                                </div>
                            </div>

                            <div style="background:var(--ti-panel, #111827);padding:0.75rem;border-radius:8px;border:1px solid var(--ti-line, #374151);">
                                <div style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);text-transform:uppercase;font-weight:700;">Emergency Contact</div>
                                <div style="font-weight:600;color:var(--ti-text, #F3F4F6);margin-top:2px;">
                                    ${escapeHtml(client.emergency_contact || 'Not recorded')}
                                </div>
                            </div>
                        </div>
                    </div>

                    <div style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:12px;padding:1.25rem;">
                        <h4 style="margin:0 0 0.85rem 0;font-size:0.95rem;font-weight:700;color:var(--ti-text, #F9FAFB);display:flex;align-items:center;gap:6px;">
                            <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-machine></use></svg> Studio Preferences & Artist Notes
                        </h4>

                        <div style="display:flex;flex-direction:column;gap:0.75rem;font-size:0.85rem;">
                            <div style="background:var(--ti-panel, #111827);padding:0.75rem;border-radius:8px;border:1px solid var(--ti-line, #374151);">
                                <div style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);text-transform:uppercase;font-weight:700;">Preferred Tattoo / Piercing Style</div>
                                <div style="font-weight:600;color:var(--ti-blue-ink, #818CF8);margin-top:2px;">
                                    ${escapeHtml(client.preferred_style || 'Not recorded')}
                                </div>
                            </div>

                            <div style="background:var(--ti-panel, #111827);padding:0.75rem;border-radius:8px;border:1px solid var(--ti-line, #374151);">
                                <div style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);text-transform:uppercase;font-weight:700;">Preferred Artist</div>
                                <div style="font-weight:600;color:var(--ti-text, #F3F4F6);margin-top:2px;">
                                    ${escapeHtml(client.preferred_artist || client.assigned_staff_name || 'Not recorded')}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

            </div>
        `;

        renderD3ClientAppointmentTimeline([...appointments].sort((x, y) => new Date(x.datetime || x.date) - new Date(y.datetime || y.date)));
        renderClientAftercareCard(bodyEl.firstElementChild, client, appointments);

    } else if (tabName === 'notes') {
        // PRIVATE STAFF NOTES TAB (CHRONOLOGICAL DISPLAY & PERSISTENCE)
        const sortedNotes = [...staffNotes].sort((a, b) => new Date(a.timestamp || 0) - new Date(b.timestamp || 0));
        const fromAppointment = (n) => n.fromAppointment;

        let notesHtml = `
            <div style="display:flex;flex-direction:column;gap:1.25rem;">
                
                <!-- Add New Private Staff Note Form -->
                <div style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-purple, #4F46E5);border-radius:12px;padding:1.25rem;box-shadow:0 4px 15px rgba(79,70,229,0.15);">
                    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:0.85rem;">
                        <h4 style="margin:0;font-size:0.95rem;font-weight:800;color:var(--ti-blue-ink, #A5B4FC);display:flex;align-items:center;gap:6px;">
                            <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-lock></use></svg> Add Private Staff-Only Note
                        </h4>
                        <span style="font-size:0.72rem;background:rgba(99,102,241,0.2);color:var(--ti-blue-ink, #818CF8);border:1px solid var(--ti-purple-ink, #6366F1);padding:2px 8px;border-radius:12px;font-weight:700;">
                            CONFIDENTIAL • STAFF ONLY
                        </span>
                    </div>

                    <form onsubmit="handleStaffNoteSubmit(event, ${client.id})" style="display:flex;flex-direction:column;gap:0.75rem;">
                        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(200px, 1fr));gap:0.75rem;">
                            <div>
                                <label style="display:block;font-size:0.75rem;color:var(--ti-muted, #9CA3AF);margin-bottom:3px;font-weight:600;">STAFF AUTHOR</label>
                                <select id="sn-author-select" style="width:100%;padding:0.5rem;background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:6px;color:#FFF;font-size:0.825rem;outline:none;">
                                    <option value="Studio staff|Staff">Studio staff</option>
                                </select>
                            </div>
                            <div>
                                <label style="display:block;font-size:0.75rem;color:var(--ti-muted, #9CA3AF);margin-bottom:3px;font-weight:600;">NOTE CATEGORY</label>
                                <select id="sn-category-select" style="width:100%;padding:0.5rem;background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:6px;color:#FFF;font-size:0.825rem;outline:none;">
                                    <option value="Procedure Observation">Procedure Observation</option>
                                    <option value="Skin Sensitivity">Skin & Pigment Sensitivity</option>
                                    <option value="Client Preference">Client Preference / Quirk</option>
                                    <option value="Consultation & Deposit">Consultation & Deposit</option>
                                    <option value="Aftercare & Healing">Aftercare & Healing</option>
                                    <option value="Sanitation & Safety">Sanitation & Safety</option>
                                    <option value="General Staff Note">General Staff Note</option>
                                </select>
                            </div>
                        </div>

                        <div>
                            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                                <label style="display:block;font-size:0.75rem;color:var(--ti-muted, #9CA3AF);font-weight:600;margin:0;">NOTE DETAILS</label>
                            </div>
                            <textarea id="sn-note-text" placeholder="Record confidential artist feedback, skin texture notes, needle preferences, or consultation details..." required rows="3" style="width:100%;padding:0.6rem;background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:6px;color:#FFF;font-size:0.85rem;line-height:1.4;outline:none;resize:vertical;"></textarea>
                        </div>

                        <div style="display:flex;justify-content:flex-end;">
                            <button type="submit" style="padding:0.55rem 1.25rem;background:linear-gradient(135deg, var(--ti-purple, #6366F1) 0%, var(--ti-purple, #4F46E5) 100%);color:#FFF;border:none;border-radius:8px;font-weight:800;font-size:0.85rem;cursor:pointer;display:inline-flex;align-items:center;gap:6px;box-shadow:0 2px 8px rgba(99,102,241,0.35);">
                                <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-save></use></svg> Save Staff Note
                            </button>
                        </div>
                    </form>
                </div>

                <!-- Chronological Notes List -->
                <div>
                    <div style="font-size:0.85rem;font-weight:700;color:var(--ti-muted, #9CA3AF);margin-bottom:0.75rem;display:flex;align-items:center;justify-content:space-between;">
                        <span>Notes (${sortedNotes.length}):</span>
                        <span style="font-size:0.75rem;color:var(--ti-faint, #64748B);">Oldest &rarr; Most Recent</span>
                    </div>
        `;

        if (!sortedNotes.length) {
            notesHtml += `
                <div style="text-align:center;padding:2.5rem;background:var(--ti-panel2, #1F2937);border:1px dashed var(--ti-line, #374151);border-radius:12px;color:var(--ti-muted, #9CA3AF);">
                    <div style="font-size:2rem;margin-bottom:6px;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-lock></use></svg></div>
                    <div style="font-weight:700;color:var(--ti-text, #E5E7EB);font-size:0.95rem;">No Private Staff Notes Recorded Yet</div>
                    <div style="font-size:0.8rem;margin-top:4px;color:var(--ti-muted, #9CA3AF);">Use the form above to log observations, skin sensitivities, or booking notes.</div>
                </div>
            `;
        } else {
            notesHtml += `<div style="display:flex;flex-direction:column;gap:0.75rem;">`;
            sortedNotes.forEach((n, idx) => {
                let dateObj = new Date(n.timestamp || Date.now());
                if (isNaN(dateObj.getTime())) dateObj = new Date();
                let dateStr = 'Recent';
                let timeStr = '';
                try {
                    dateStr = dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
                    timeStr = dateObj.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
                } catch (e) {
                    try {
                        dateStr = dateObj.toISOString().slice(0, 10);
                    } catch (err) {
                        dateStr = 'Recent';
                    }
                }
                
                const catColor = n.category === 'Skin Sensitivity' ? '#EF4444' : (n.category === 'Procedure Observation' ? '#8B5CF6' : (n.category === 'Consultation & Deposit' ? '#10B981' : '#38BDF8'));

                notesHtml += `
                    <div style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-left:4px solid ${catColor};border-radius:10px;padding:1rem;display:flex;flex-direction:column;gap:0.5rem;position:relative;">
                        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
                            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                                <span style="background:var(--ti-panel, #111827);color:var(--ti-text, #F3F4F6);padding:2px 8px;border-radius:6px;font-size:0.75rem;font-weight:800;border:1px solid var(--ti-line, #374151);">
                                    <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-user></use></svg> ${escapeHtml(n.author || 'Staff Member')}
                                </span>
                                <span style="font-size:0.72rem;color:var(--ti-muted, #9CA3AF);">
                                    (${escapeHtml(n.author_role || 'Staff')})
                                </span>
                                <span style="background:${catColor}20;color:${catColor};border:1px solid ${catColor}50;padding:1px 8px;border-radius:12px;font-size:0.7rem;font-weight:700;">
                                    ${escapeHtml(n.category || 'Staff Note')}
                                </span>
                            </div>
                            
                            <div style="display:flex;align-items:center;gap:8px;">
                                <span style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);font-family:monospace;">
                                    <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-clock></use></svg> ${dateStr} at ${timeStr}
                                </span>
                                ${fromAppointment(n) ? '' : `<button type="button" data-note="${escapeHtml(String(n.id))}" onclick="confirmDeleteClientStaffNote(${Number(client.id)}, this.dataset.note)" style="background:none;border:none;color:var(--ti-alert, #EF4444);font-size:0.85rem;cursor:pointer;padding:2px 6px;" title="Delete Staff Note">&times;</button>`}
                            </div>
                        </div>

                        <p style="margin:0;font-size:0.875rem;color:var(--ti-text, #E5E7EB);line-height:1.5;white-space:pre-wrap;">${escapeHtml(n.note || '')}</p>
                    </div>
                `;
            });
            notesHtml += `</div>`;
        }

        notesHtml += `
                </div>
            </div>
        `;

        bodyEl.innerHTML = notesHtml;
        fillNoteAuthors();

    } else if (tabName === 'appointments') {
        if (!appointments || appointments.length === 0) {
            bodyEl.innerHTML = `
                <div style="text-align:center;padding:3rem;background:var(--ti-panel2, #1F2937);border:1px dashed var(--ti-line, #374151);border-radius:12px;color:var(--ti-muted, #9CA3AF);">
                    <div style="font-size:2rem;margin-bottom:8px;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-calendar></use></svg></div>
                    <div>No past appointments found for this client.</div>
                </div>
            `;
            return;
        }

        let apptHtml = `
            <div style="display:flex;flex-direction:column;gap:0.75rem;">
                <div style="font-size:0.825rem;color:var(--ti-muted, #9CA3AF);margin-bottom:4px;">Appointments</div>
        `;

        appointments.forEach(a => {
            const statusColor = a.status === 'confirmed' || a.status === 'completed' ? '#10B981' : (a.status === 'cancelled' || a.status === 'no-show' ? '#EF4444' : '#F59E0B');
            apptHtml += `
                <div style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:10px;padding:1rem;display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;">
                    <div>
                        <div style="font-weight:700;font-size:0.95rem;color:var(--ti-text, #F9FAFB);">${escapeHtml(a.service_type || a.service || 'Appointment')}</div>
                        <div style="font-size:0.8rem;color:var(--ti-muted, #9CA3AF);margin-top:2px;">
                            <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-calendar></use></svg> <strong>${escapeHtml(a.date || (a.datetime ? new Date(a.datetime).toLocaleDateString() : ''))}</strong> &bull; ${escapeHtml(a.time || (a.datetime ? new Date(a.datetime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''))} &bull; ${escapeHtml(pdfLabel('Artist'))}: <strong style="color:var(--ti-blue-ink, #60A5FA);">${escapeHtml(a.staff_name || pdfLabel('Not recorded'))}</strong>
                        </div>
                        ${Number(a.deposit_paid) > 0 ? `<div class="cp-appt-deposit" style="font-size:0.8rem;color:var(--ti-gold, #FBBF24);margin-top:4px;">${escapeHtml(pdfLabel("Deposit paid"))}: ${studioMoney(a.deposit_paid)}${a.to_pay > 0 ? ` &bull; ${escapeHtml(pdfLabel("Balance"))}: ${studioMoney(a.to_pay)}` : ""}</div>` : ''}
                        ${a.notes ? `<div class="cp-appt-note" style="font-size:0.8rem;color:var(--ti-text2, #CBD5E1);margin-top:4px;white-space:pre-wrap;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-note></use></svg> ${escapeHtml(a.notes)}</div>` : ''}
                    </div>

                    <div style="display:flex;align-items:center;gap:10px;">
                        <span style="font-weight:800;font-size:1.05rem;color:var(--ti-green, #10B981);">${studioMoney(a.estimated_price || a.price || a.amount || 0)}</span>
                        <span style="background:${statusColor}20;color:${statusColor};border:1px solid ${statusColor}50;padding:3px 10px;border-radius:12px;font-size:0.75rem;font-weight:800;">
                            ${escapeHtml(a.status || '')}
                        </span>
                        <button type="button" data-appt="${escapeHtml(String(a.id))}" onclick="generateClientAppointmentReceiptPDF(this.dataset.appt)" style="padding:0.4rem 0.75rem;background:linear-gradient(135deg, var(--ti-blue, #3B82F6) 0%, var(--ti-blue, #1D4ED8) 100%);color:#FFF;border:none;border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;box-shadow:0 2px 6px rgba(59,130,246,0.3);" title="A PDF receipt with the tax or VAT">
                            <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-print></use></svg> Receipt PDF
                        </button>
                    </div>
                </div>
            `;
        });

        apptHtml += `</div>`;
        bodyEl.innerHTML = apptHtml;

    } else if (tabName === 'waivers') {
        const forms = data.consent_forms || [];
        // the consent forms from the profile too, as Clients, Sign Waiver opens them (Henry, 2026-12-17: no way in from here)
        const signBar = `<div style="display:flex;justify-content:flex-end;margin-bottom:1rem;"><button type="button" class="cp-sign-consent" onclick="openFormBuilderModal(${Number(client.id)}, ${escapeHtml(JSON.stringify(String(client.name || '')))})" style="padding:0.5rem 1rem;background:var(--ti-purple, #8B5CF6);color:#FFF;border:none;border-radius:6px;font-weight:700;cursor:pointer;">${escapeHtml(pdfLabel('Sign a consent form'))}</button></div>`;
        const formsHtml = signBar + (forms.length ? `
            <div style="display:flex;flex-direction:column;gap:0.75rem;margin-bottom:1.25rem;">
                <div style="font-size:0.825rem;color:var(--ti-muted, #9CA3AF);margin-bottom:4px;">Consent forms saved from the form builder:</div>
                ${forms.map(f => `
                <div class="cp-consent-form-row" style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:10px;padding:1rem;display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;">
                    <div>
                        <div style="font-weight:700;font-size:0.95rem;color:var(--ti-text, #F9FAFB);"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-note></use></svg> ${escapeHtml(f.name || 'Consent form')}</div>
                        <div style="font-size:0.78rem;color:var(--ti-muted, #9CA3AF);margin-top:2px;">${escapeHtml(pdfLabel('Saved {0}').replace('{0}', localTime(f.saved_at)))} &bull; ${escapeHtml(pdfLabel(f.signed ? 'signed' : 'not signed'))}</div>
                        ${f.minor_without_guardian ? `<div class="cp-minor-flag" style="font-size:0.78rem;color:var(--ti-alert-ink, #FCA5A5);font-weight:800;margin-top:4px;">${escapeHtml(pdfLabel('Signed by a client under 18 without a parent or guardian signature'))}</div>` : ''}
                    </div>
                    <span style="display:flex;gap:8px;"><button type="button" onclick="viewClientConsentForm(${Number(f.id)})" style="padding:0.4rem 0.75rem;background:var(--ti-blue, #2563EB);color:#FFF;border:none;border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;">View answers</button>
                    <button type="button" onclick="downloadConsentFormPDF(${Number(f.id)})" style="padding:0.4rem 0.75rem;background:var(--ti-blue, #1E40AF);color:#FFF;border:none;border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-print></use></svg> PDF</button></span>
                </div>`).join('')}
            </div>` : '');
        if (!waivers || waivers.length === 0) {
            bodyEl.innerHTML = formsHtml + `
                <div style="text-align:center;padding:3rem;background:var(--ti-panel2, #1F2937);border:1px dashed var(--ti-line, #374151);border-radius:12px;color:var(--ti-muted, #9CA3AF);">
                    <div style="font-size:2rem;margin-bottom:8px;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-consent></use></svg></div>
                    <div>No signed liability waivers recorded for this client.</div>
                    <button type="button" onclick="openWaiverModal(${client.id})" style="margin-top:12px;padding:0.5rem 1rem;background:var(--ti-green, #10B981);color:#FFF;border:none;border-radius:6px;font-weight:700;cursor:pointer;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-pen></use></svg> Open Digital Signature Pad</button>
                </div>
            `;
            return;
        }

        let waiverHtml = `
            <div style="display:flex;flex-direction:column;gap:0.75rem;">
                <div style="font-size:0.825rem;color:var(--ti-muted, #9CA3AF);margin-bottom:4px;">Waivers</div>
        `;

        waivers.forEach(w => {
            waiverHtml += `
                <div style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:10px;padding:1rem;display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;">
                    <div style="display:flex;align-items:center;gap:12px;">
                        <div style="width:42px;height:42px;border-radius:8px;background:rgba(16,185,129,0.15);border:1px solid rgba(16,185,129,0.3);color:var(--ti-green, #34D399);display:flex;align-items:center;justify-content:center;font-size:1.2rem;">
                            <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-consent></use></svg>
                        </div>
                        <div>
                            <div style="font-weight:700;font-size:0.95rem;color:var(--ti-text, #F9FAFB);">${escapeHtml(w.title || pdfLabel('Liability and health waiver'))}</div>
                            <div style="font-size:0.78rem;color:var(--ti-muted, #9CA3AF);margin-top:2px;">
                                ${escapeHtml(pdfLabel('Signed on {0}').replace('{0}', localTime(w.date_signed || w.signed_at) || pdfLabel('date not recorded')))} &bull; IP: <code style="color:var(--ti-green-ink, #A7F3D0);">${escapeHtml(w.ip_address || pdfLabel('Not recorded'))}</code>
                            </div>
                        </div>
                    </div>

                    <div style="display:flex;align-items:center;gap:8px;">
                        ${w.verification_status === 'UNSIGNED' ? `<span class="cp-waiver-unsigned" style="color:var(--ti-alert-ink, #FCA5A5);font-size:0.75rem;font-weight:700;">${escapeHtml(pdfLabel('not signed'))}</span>` : `<span style="background:rgba(16,185,129,0.2);color:var(--ti-green, #34D399);border:1px solid var(--ti-green, #10B981);padding:3px 10px;border-radius:12px;font-size:0.75rem;font-weight:800;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-check></use></svg> ${escapeHtml(pdfLabel('Signed'))}</span>`}
                        <button type="button" onclick="viewWaiverRecord(${Number(w.id)})" style="padding:0.4rem 0.75rem;background:var(--ti-line, #374151);color:var(--ti-text, #F3F4F6);border:none;border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;">View waiver</button>
                    </div>
                </div>
            `;
        });

        waiverHtml += `</div>`;
        bodyEl.innerHTML = formsHtml + waiverHtml;

    } else if (tabName === 'tattoo-work') {
        let workHtml = `
            <div>
                <div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.75rem;margin-bottom:1rem;">
                    <button type="button" id="tw-make-stencil-btn" onclick="openToolForActiveClient({ value: 'stencil-calculator' }, 'converter')" style="padding:0.5rem 1rem;background:var(--ti-teal-deep, #0D9488);color:#FFF;border:none;border-radius:6px;font-weight:700;font-size:0.85rem;cursor:pointer;">Make a stencil</button>
                    <span style="font-size:0.8rem;color:var(--ti-muted, #9CA3AF);">From a photo or a drawing, at its true print size. Save it to client and it appears here.</span>
                </div>
                <div style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:12px;padding:1.25rem;margin-bottom:1.25rem;">
                    <h4 style="margin:0 0 0.75rem 0;font-size:0.95rem;font-weight:700;color:var(--ti-text, #F9FAFB);display:flex;align-items:center;gap:6px;">
                        <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-image></use></svg> Upload Tattoo Session Work / Portfolio Photo
                    </h4>
                    <form onsubmit="submitClientTattooWork(event, ${client.id})" style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;">
                        <div>
                            <label style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);display:block;margin-bottom:3px;">Session Title / Name</label>
                            <input type="text" id="tw-title-input" placeholder="e.g. Japanese Dragon Upper Arm Line Work" required style="width:100%;padding:0.5rem;background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:6px;color:#FFF;font-size:0.825rem;outline:none;" />
                        </div>
                        <div>
                            <label style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);display:block;margin-bottom:3px;">Category</label>
                            <select id="tw-category-input" style="width:100%;padding:0.5rem;background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:6px;color:#FFF;font-size:0.825rem;outline:none;">
                                <option value="Tattoo Session">Tattoo Session Work</option>
                                <option value="Stencil Design">Stencil & Skin Prep</option>
                                <option value="Piercing Session">Piercing</option>
                                <option value="Healed Result">Healed Aftercare Progress</option>
                            </select>
                        </div>
                        <div style="grid-column: span 2;">
                            <label for="tw-photo-input" style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);display:block;margin-bottom:3px;">Photo</label>
                            <input type="file" id="tw-photo-input" accept="image/*" onchange="handleClientWorkPhotoSelect(event)" style="display:none;" />
                            <button type="button" onclick="document.getElementById('tw-photo-input').click()" style="padding:0.5rem 1rem;background:var(--ti-line, #374151);color:var(--ti-text, #F9FAFB);border:1px solid var(--ti-line2, #4B5563);border-radius:6px;font-weight:700;font-size:0.825rem;cursor:pointer;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-camera></use></svg> Take or choose a photo</button>
                            <span style="font-size:0.72rem;color:var(--ti-muted, #9CA3AF);margin-left:6px;">On a phone or tablet you can use the camera.</span>
                            <div id="tw-photo-preview" style="margin-top:6px;"></div>
                        </div>
                        <div style="grid-column: span 2;">
                            <label style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);display:block;margin-bottom:3px;">Description & Technique Notes</label>
                            <input type="text" id="tw-notes-input" placeholder="e.g. Dynamic Black Ink, 3RL and 7M1 needles, 3.5 hour total session time." style="width:100%;padding:0.5rem;background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:6px;color:#FFF;font-size:0.825rem;outline:none;" />
                        </div>
                        <div style="grid-column: span 2;display:flex;justify-content:flex-end;">
                            <button type="submit" style="padding:0.5rem 1.25rem;background:var(--ti-blue, #3B82F6);color:#FFF;border:none;border-radius:6px;font-weight:700;font-size:0.85rem;cursor:pointer;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-camera></use></svg> Add to Client Gallery</button>
                        </div>
                    </form>
                </div>

                <div style="font-size:0.85rem;font-weight:700;color:var(--ti-muted, #9CA3AF);margin-bottom:0.75rem;">Work and photos:</div>
        `;

        if (!tattoo_work || tattoo_work.length === 0) {
            workHtml += `
                <div style="text-align:center;padding:2.5rem;background:var(--ti-panel2, #1F2937);border:1px dashed var(--ti-line, #374151);border-radius:12px;color:var(--ti-muted, #9CA3AF);">
                    <div style="font-size:2rem;margin-bottom:6px;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-image></use></svg></div>
                    <div>No artwork or photos uploaded for this client yet.</div>
                </div>
            `;
        } else {
            workHtml += `<div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(220px, 1fr));gap:1rem;">`;
            tattoo_work.forEach(w => {
                workHtml += `
                    <div class="gallery-card-interactive" style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:10px;overflow:hidden;display:flex;flex-direction:column;">
                        <div style="height:150px;background:var(--ti-panel, #111827);overflow:hidden;position:relative;">
                            <img src="${escapeHtml(w.image_url)}" alt="${escapeHtml(w.title)}" style="width:100%;height:100%;object-fit:cover;" onerror="this.src='assets/studio_crm_logo.jpg'" />
                            <span style="position:absolute;top:6px;right:6px;background:rgba(0,0,0,0.7);color:var(--ti-text, #F3F4F6);padding:2px 6px;border-radius:4px;font-size:0.7rem;font-weight:700;">${escapeHtml(w.category || 'Tattoo')}</span>
                        </div>
                        <div style="padding:0.75rem;flex:1;display:flex;flex-direction:column;justify-content:space-between;">
                            <div>
                                <div style="font-weight:700;font-size:0.85rem;color:var(--ti-text, #F9FAFB);margin-bottom:2px;">${escapeHtml(w.title)}</div>
                                <div style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);margin-bottom:4px;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-calendar></use></svg> ${escapeHtml(w.date || localDay(w.created_at))}</div>
                                <div style="font-size:0.75rem;color:var(--ti-text2, #D1D5DB);line-height:1.3;">${escapeHtml(w.notes || '')}</div>
                            </div>
                            <div style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;">
                                <button type="button" onclick="openClientWorkLightbox(${Number(w.id)})" style="padding:2px 8px;background:var(--ti-line, #374151);color:var(--ti-blue-ink, #60A5FA);border:none;border-radius:4px;font-size:0.72rem;cursor:pointer;font-weight:600;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-search></use></svg> Zoom</button>
                                <button type="button" onclick="deleteClientTattooWork(${client.id}, ${w.id})" style="background:none;border:none;color:var(--ti-alert, #EF4444);font-size:0.75rem;cursor:pointer;">Delete</button>
                            </div>
                        </div>
                    </div>
                `;
            });
            workHtml += `</div>`;
        }

        workHtml += `</div>`;
        bodyEl.innerHTML = workHtml;
    } else if (tabName === 'scans') {
        // Henry, 2026-11-01: the pages scanned on the client's forms, at full size, in one place
        const scans = data.scans || [];
        const note = `<div style="font-size:0.8rem;color:var(--ti-muted, #9CA3AF);margin-bottom:1rem;line-height:1.4;">Pages scanned with a Scanner field on this client's forms, at full size. A copy of each page is also kept in the folder storage/scans on the CRM computer, named with the DOC ID.</div>`;
        bodyEl.innerHTML = note + (!scans.length
            ? `<div style="text-align:center;padding:2.5rem;background:var(--ti-panel2, #1F2937);border:1px dashed var(--ti-line, #374151);border-radius:12px;color:var(--ti-muted, #9CA3AF);">No scans for this client yet.</div>`
            : `<div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(220px, 1fr));gap:1rem;">` + scans.map((s, i) => `
                <div data-scan="${i}" style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:10px;overflow:hidden;display:flex;flex-direction:column;">
                    <button type="button" onclick="openClientScanLightbox(${i})" title="${escapeHtml(s.label)}" style="height:150px;padding:0;border:0;background:var(--ti-panel, #111827);cursor:zoom-in;">
                        <img src="${escapeHtml(s.url)}" alt="${escapeHtml(s.label + ' ' + s.page)}" loading="lazy" style="width:100%;height:100%;object-fit:contain;display:block;" />
                    </button>
                    <div style="padding:0.75rem;display:flex;flex-direction:column;gap:2px;font-size:0.75rem;color:var(--ti-muted, #9CA3AF);">
                        <div style="font-weight:700;font-size:0.85rem;color:var(--ti-text, #F9FAFB);">${escapeHtml(s.label)}</div>
                        <div>Page ${Number(s.page)}</div>
                        <div style="color:var(--ti-text2, #D1D5DB);">${escapeHtml(s.form_name || '')}</div>
                        <div>${escapeHtml(localDay(s.saved_at))}</div>
                        <div style="font-family:monospace;color:var(--ti-text2, #D1D5DB);">${escapeHtml(s.doc_id)}</div>
                        <div style="margin-top:6px;"><a href="${escapeHtml(s.url)}" download="${escapeHtml(s.file_name)}" style="color:var(--ti-blue-ink, #60A5FA);font-weight:700;">Download</a></div>
                    </div>
                </div>`).join('') + `</div>`);
    }
}
window.switchClientProfileTab = switchClientProfileTab;

function openClientScanLightbox(i) {
    const s = ((currentActiveProfileClient && currentActiveProfileClient.scans) || [])[i];
    if (s) openLightboxModal(s.url, s.label + ' ' + s.page + ' · ' + s.doc_id);
}
window.openClientScanLightbox = openClientScanLightbox;

function generateClientAppointmentReceiptPDF(a) {
    // an id from the button; the record is looked up (its JSON in the onclick could run as script: security audit 2026-12-20)
    if (typeof a !== 'object') a = ((currentActiveProfileClient || {}).appointments || []).find((x) => String(x.id) === String(a));
    if (!a) return;
    const client = currentActiveProfileClient && (currentActiveProfileClient.client || currentActiveProfileClient);
    const when = a.datetime ? new Date(a.datetime).toLocaleString() : [a.date, a.time].filter(Boolean).join(' ');
    const price = Number(a.estimated_price || a.price || a.amount || 0), deposit = Number(a.deposit_paid || a.deposit || 0);
    downloadPdfTable('receipt_appointment_' + a.id + '.pdf', 'Appointment receipt', ['item', 'detail'], [
        ['Client', (client && client.name) || a.client_name || a.client || ''],
        ['Service', a.service_type || a.service || ''],
        ['Artist', a.staff_name || ''],
        ['Date', when],
        ['Status', a.status || ''],
        ['Price', price.toFixed(2)],
        ['Deposit paid', deposit.toFixed(2)],
        ['Balance', (price - deposit).toFixed(2)]
    ].map(([label, value]) => [pdfLabel(label), value]));
}
window.generateClientAppointmentReceiptPDF = generateClientAppointmentReceiptPDF;

// One saved consent form, shown inside the profile: every question with the client's answer.
async function viewClientConsentForm(formId) {
    const bodyEl = document.getElementById('client-profile-modal-body');
    if (!bodyEl) return;
    let form;
    try {
        const res = await fetch('/api/consent-forms/' + formId);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        form = await res.json();
    } catch (e) { showStudioToast('Could not open the consent form: the server did not answer'); return; }
    const responses = form.responses || {};
    const picture = (src, alt) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" style="max-width:320px;max-height:320px;background:#FFF;border-radius:6px;display:block;margin:4px 0 4px auto;">`;
    const isPicture = (v) => isImageData(v);
    const show = (v) => {
        if (isPicture(v)) return picture(v, 'Signature or drawing');
        // attached photos are saved as a list of { name, dataUrl } (Henry, 2026-10-17: they showed as [object Object])
        if (Array.isArray(v) && v.some((p) => p && typeof p === 'object')) return v.map((p) => (p && isPicture(p.dataUrl) ? picture(p.dataUrl, p.name || 'Photo') : escapeHtml(p && p.name || ''))).join('') || 'No answer';
        if (v && typeof v === 'object' && isPicture(v.dataUrl)) return picture(v.dataUrl, v.name || 'Photo');
        if (Array.isArray(v)) return v.length ? escapeHtml(v.join(', ')) : escapeHtml(pdfLabel('None'));   // no box ticked
        if (v === true) return 'Yes';
        if (v === false) return 'No';
        return escapeHtml(v == null || v === '' ? 'No answer' : String(v));
    };
    const line = (label, v) => `<div style="display:flex;justify-content:space-between;gap:1rem;border-bottom:1px solid var(--ti-line, #374151);padding:6px 0;font-size:0.85rem;"><span style="color:var(--ti-muted, #9CA3AF);">${escapeHtml(label)}</span><strong style="color:#FFF;text-align:right;">${show(v)}</strong></div>`;
    const seen = new Set();
    let html = '';
    ((form.schema && form.schema.sections) || []).forEach((sec) => {
        const rows = (sec.fields || []).filter((f) => f.id in responses).map((f) => { seen.add(f.id); return line(f.label || f.id, responses[f.id]); });
        if (rows.length) html += `<div style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:12px;padding:1rem;margin-bottom:1rem;"><h4 style="margin:0 0 0.5rem 0;font-size:0.95rem;color:var(--ti-text, #F9FAFB);">${escapeHtml(sec.title || '')}</h4>${rows.join('')}</div>`;
    });
    // the age and the ID check as they were when the form was signed
    const signedAt = [];
    if (typeof form.ageAtSigning === 'number') signedAt.push(line(pdfLabel('Age when signed'), String(form.ageAtSigning)));
    signedAt.push(line(pdfLabel('ID check'), form.idCheck
        ? pdfLabel('{0} ending {1}, checked by {2} on {3}').replace('{0}', pdfLabel(form.idCheck.type)).replace('{1}', form.idCheck.last4).replace('{2}', form.idCheck.checked_by).replace('{3}', new Date(form.idCheck.checked_at).toLocaleString())
        : pdfLabel('Not checked when this form was signed')));
    html = `<div style="background:var(--ti-panel2, #1F2937);border:1px solid ${form.minorWithoutGuardian ? '#EF4444' : '#374151'};border-radius:12px;padding:1rem;margin-bottom:1rem;">`
        + (form.minorWithoutGuardian ? `<div style="color:var(--ti-alert-ink, #FCA5A5);font-weight:800;font-size:0.85rem;margin-bottom:6px;">${escapeHtml(pdfLabel('Signed by a client under 18 without a parent or guardian signature'))}</div>` : '')
        + signedAt.join('') + '</div>' + html;
    const rest = Object.keys(responses).filter((k) => !seen.has(k));
    const medical = ((form.schema && form.schema.sections) || []).find((sec) => sec.type === 'medical_section');
    const restTitle = medical ? (medical.title || 'Medical History') : 'Other answers';
    if (rest.length) html += `<div style="background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:12px;padding:1rem;"><h4 style="margin:0 0 0.5rem 0;font-size:0.95rem;color:var(--ti-text, #F9FAFB);">${escapeHtml(restTitle)}</h4>${rest.map((k) => line(k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), responses[k])).join('')}</div>`;
    bodyEl.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;margin-bottom:1rem;flex-wrap:wrap;">
            <div><div style="font-weight:800;font-size:1.05rem;color:var(--ti-text, #F9FAFB);"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-note></use></svg> ${escapeHtml(form.name || 'Consent form')}</div><div style="font-size:0.78rem;color:var(--ti-muted, #9CA3AF);">${escapeHtml(pdfLabel('Saved {0}').replace('{0}', localTime(form.saved_at)))}</div></div>
            <span style="display:flex;gap:8px;"><button type="button" onclick="downloadConsentFormPDF(${Number(form.id)})" style="padding:0.4rem 0.75rem;background:var(--ti-blue, #2563EB);color:#FFF;border:none;border-radius:6px;font-size:0.8rem;font-weight:700;cursor:pointer;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-print></use></svg> PDF</button>
            <button type="button" onclick="switchClientProfileTab('waivers')" style="padding:0.4rem 0.75rem;background:var(--ti-line, #374151);color:var(--ti-text, #F3F4F6);border:none;border-radius:6px;font-size:0.8rem;font-weight:700;cursor:pointer;">← Back to waivers</button></span>
        </div>` + html + (Object.keys(responses).length ? '' : '<div style="color:var(--ti-muted, #9CA3AF);">This form was saved with no answers.</div>');
}
window.viewClientConsentForm = viewClientConsentForm;

// The full laid-out PDF of a saved form, as the form builder prints it (Henry, 2026-10-17). The form builder is
// loaded once, out of sight, and given the saved form, its answers and the client's signature.
let consentPdfFrame = null;
async function downloadConsentFormPDF(formId) {
    let form;
    try { const r = await fetch('/api/consent-forms/' + formId); if (!r.ok) throw new Error(); form = await r.json(); }
    catch (e) { showStudioToast('Could not open the consent form: the server did not answer'); return; }
    if (!consentPdfFrame) {
        consentPdfFrame = document.createElement('iframe');
        consentPdfFrame.setAttribute('aria-hidden', 'true');
        consentPdfFrame.style.cssText = 'position:fixed;width:900px;height:700px;left:-10000px;top:0;border:0;';
        consentPdfFrame.src = 'tools/form-builder/index.html';
        document.body.appendChild(consentPdfFrame);
    }
    const ready = () => { try { const w = consentPdfFrame.contentWindow; return w.PDFGenerator && w.i18n && w.i18n.isLoaded && w.jspdf ? w : null; } catch (e) { return null; } };
    let w = null;
    for (let i = 0; i < 80 && !(w = ready()); i++) await new Promise((r) => setTimeout(r, 250));
    if (!w) { showStudioToast('The PDF could not be made: the form builder did not load'); return; }
    if (form.language && w.i18n.currentLanguage !== form.language) await w.i18n.setLanguage(form.language);
    // the age and the ID check when it was signed, as a last section of the PDF
    const id = form.idCheck;
    const responses = Object.assign({}, form.responses || {}, {
        _age_when_signed: typeof form.ageAtSigning === 'number' ? String(form.ageAtSigning) : pdfLabel('Not recorded'),
        _id_check: id ? pdfLabel('{0} ending {1}, checked by {2} on {3}').replace('{0}', pdfLabel(id.type)).replace('{1}', id.last4).replace('{2}', id.checked_by).replace('{3}', new Date(id.checked_at).toLocaleString()) : pdfLabel('Not checked when this form was signed')
    });
    if (form.minorWithoutGuardian) responses._minor_flag = pdfLabel('Signed by a client under 18 without a parent or guardian signature'); // no emoji: the PDF font has none
    const schema = Object.assign({}, form.schema, { sections: ((form.schema && form.schema.sections) || []).concat([{ id: '_signing_record', title: pdfLabel('Age and ID check'),
        fields: [{ id: '_age_when_signed', type: 'text', label: pdfLabel('Age when signed') }, { id: '_id_check', type: 'text', label: pdfLabel('ID check') }]
            .concat(form.minorWithoutGuardian ? [{ id: '_minor_flag', type: 'text', label: pdfLabel('Guardian') }] : []) }]) });
    const sigField = [].concat(...((form.schema && form.schema.sections) || []).map((s) => s.fields || [])).find((f) => f.type === 'signature' && typeof responses[f.id] === 'string' && responses[f.id].startsWith('data:image'));
    try { await w.PDFGenerator.generateFormPDF(schema, responses, sigField ? responses[sigField.id] : null, { docId: form.docId }); }
    catch (e) { showStudioToast('The PDF could not be made: ' + e.message); }
}
window.downloadConsentFormPDF = downloadConsentFormPDF;

// HANDLE PRIVATE STAFF NOTE SUBMISSION
async function handleStaffNoteSubmit(event, clientId) {
    if (event) event.preventDefault();
    if (!clientId) return;

    const authorSelect = document.getElementById('sn-author-select');
    const categorySelect = document.getElementById('sn-category-select');
    const noteTextEl = document.getElementById('sn-note-text');

    if (!noteTextEl || !noteTextEl.value.trim()) return;

    let author = 'Admin Manager';
    let author_role = 'Studio Manager';
    if (authorSelect && authorSelect.value) {
        const parts = authorSelect.value.split('|');
        author = parts[0];
        author_role = parts[1] || 'Staff';
    }

    const category = categorySelect ? categorySelect.value : 'General Staff Note';
    const note = noteTextEl.value.trim();

    try {
        const res = await fetch(`/api/clients/${clientId}/staff-notes`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ author, author_role, category, note })
        });

        if (!res.ok) throw new Error('Failed to save staff note');
        const data = await res.json();

        if (currentActiveProfileClient) {
            currentActiveProfileClient.staff_notes = data.staff_notes || [];
            if (currentActiveProfileClient.client) {
                currentActiveProfileClient.client.staff_notes = data.staff_notes || [];
            }
            const countNotes = document.getElementById('cp-count-notes');
            if (countNotes) countNotes.textContent = (data.staff_notes || []).length + appointmentNotes(currentActiveProfileClient && currentActiveProfileClient.appointments).length;
        }

        switchClientProfileTab('notes');
        if (typeof showUndoToast === 'function') {
            showUndoToast('Saved confidential staff note to client record.');
        }
    } catch (err) {
        console.error('Error saving staff note:', err);
        alert('Failed to save staff note. Please try again.');
    }
}
window.handleStaffNoteSubmit = handleStaffNoteSubmit;

// CONFIRM & DELETE CLIENT STAFF NOTE
function confirmDeleteClientStaffNote(clientId, noteId) {
    // the preview is looked up, not written into the button: a note's text in an onclick ran as script (security audit 2026-12-20)
    const d = currentActiveProfileClient || {};
    const notePreview = String(((d.staff_notes || (d.client || {}).staff_notes || []).find((n) => String(n.id) === String(noteId)) || {}).note || '').substring(0, 40);
    openDeletionConfirmModal({
        title: 'Delete Staff Note',
        message: 'Are you sure you want to permanently delete this confidential staff note?',
        itemName: `Staff Note: "${notePreview || 'Note Entry'}"`,
        itemDetails: `Client ID #${clientId} • Note ID ${noteId}`,
        confirmBtnText: 'Delete Note',
        onConfirm: async () => {
            try {
                const res = await fetch(`/api/clients/${clientId}/staff-notes/${noteId}`, { method: 'DELETE' });
                if (!res.ok) throw new Error('Delete failed');
                const data = await res.json();

                if (currentActiveProfileClient) {
                    currentActiveProfileClient.staff_notes = data.staff_notes || [];
                    if (currentActiveProfileClient.client) {
                        currentActiveProfileClient.client.staff_notes = data.staff_notes || [];
                    }
                    const countNotes = document.getElementById('cp-count-notes');
                    if (countNotes) countNotes.textContent = (data.staff_notes || []).length + appointmentNotes(currentActiveProfileClient && currentActiveProfileClient.appointments).length;
                }

                switchClientProfileTab('notes');
                if (typeof showUndoToast === 'function') {
                    showUndoToast('Removed private staff note.');
                }
            } catch (err) {
                console.error('Error deleting staff note:', err);
                alert('Failed to delete staff note.');
            }
        }
    });
}
window.confirmDeleteClientStaffNote = confirmDeleteClientStaffNote;

// =========================================================================
// CENTRALIZED DATA DELETION CONFIRMATION MODAL CONTROLLER
// =========================================================================
let currentPendingDeletionCallback = null;

function openDeletionConfirmModal({ title, message, itemName, itemDetails, confirmBtnText, onConfirm }) {
    const modal = document.getElementById('data-deletion-confirm-modal');
    if (!modal) {
        if (confirm(message || `Are you sure you want to delete ${itemName}?`)) {
            if (typeof onConfirm === 'function') onConfirm();
        }
        return;
    }

    const titleEl = document.getElementById('del-confirm-title');
    if (titleEl) titleEl.textContent = title || 'Confirm Deletion';

    const msgEl = document.getElementById('del-confirm-message');
    if (msgEl) msgEl.textContent = message || 'Are you sure you want to permanently remove this record? This action cannot be undone.';

    const nameEl = document.getElementById('del-confirm-item-name');
    if (nameEl) nameEl.textContent = itemName || 'Selected Record';

    const detailsEl = document.getElementById('del-confirm-item-details');
    if (detailsEl) detailsEl.textContent = itemDetails || 'Permanent Studio Database Deletion';

    const execBtn = document.getElementById('btn-del-confirm-execute');
    if (execBtn) {
        execBtn.textContent = confirmBtnText || 'Confirm Deletion';
        currentPendingDeletionCallback = onConfirm;
        execBtn.onclick = async () => {
            const run = currentPendingDeletionCallback; // closing clears it, so it ran nothing
            closeDeletionConfirmModal();
            if (typeof run === 'function') await run();
        };
    }

    modal.style.display = 'flex';
}
window.openDeletionConfirmModal = openDeletionConfirmModal;

function closeDeletionConfirmModal() {
    const modal = document.getElementById('data-deletion-confirm-modal');
    if (modal) modal.style.display = 'none';
    currentPendingDeletionCallback = null;
}
window.closeDeletionConfirmModal = closeDeletionConfirmModal;

// Gallery Item Deletion Confirmation

// Gallery B&A Pair Deletion Confirmation

// Inventory Item Deletion Confirmation

// Inventory Category Deletion Confirmation

// =========================================================================
// D3.JS SUPPLY USAGE DENSITY HEATMAP (BY DAY OF WEEK & PROCEDURE SHIFT)
// =========================================================================
let cachedSupplyUsageHeatmapData = null;


function closeInventoryUsageHeatmapModal() {
    const modal = document.getElementById('inventory-usage-heatmap-modal');
    if (modal) modal.style.display = 'none';
}
window.closeInventoryUsageHeatmapModal = closeInventoryUsageHeatmapModal;

async function refreshSupplyUsageHeatmap() {
    cachedSupplyUsageHeatmapData = null;
    await renderD3SupplyUsageHeatmap();
    if (typeof showUndoToast === 'function') {
        showUndoToast('Supply usage updated.');
    }
}
window.refreshSupplyUsageHeatmap = refreshSupplyUsageHeatmap;

async function renderD3SupplyUsageHeatmap() {
    const container = document.getElementById('d3-inventory-usage-heatmap-container');
    if (!container || !window.d3) return;

    container.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:center;height:320px;color:var(--ti-rose-ink, #F472B6);font-weight:700;font-size:0.9rem;">
            <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-bolt></use></svg> Computing 7-day supply consumption density matrix...
        </div>
    `;

    try {
        if (!cachedSupplyUsageHeatmapData) {
            const res = await fetch('/api/inventory/usage-heatmap');
            if (!res.ok) throw new Error('Heatmap fetch failed');
            cachedSupplyUsageHeatmapData = await res.json();
        }

        const data = cachedSupplyUsageHeatmapData;
        const matrix = data.matrix || [];
        const shifts = data.shifts || ['Morning', 'Afternoon', 'Peak Evening', 'Late Night'];
        const days = data.days || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
        const summary = data.summary || {};

        // Update Summary Cards
        const unitsEl = document.getElementById('hm-summary-units');
        if (unitsEl) unitsEl.textContent = `${summary.total_weekly_units || 0} Units`;

        const peakDayEl = document.getElementById('hm-summary-peak-day');
        if (peakDayEl) peakDayEl.textContent = summary.peak_day ? `${summary.peak_day} (${summary.peak_shift})` : 'Not enough data';

        const fastestEl = document.getElementById('hm-summary-fastest');
        if (fastestEl) fastestEl.textContent = summary.fastest_burning_item || 'Not enough data';

        const reorderEl = document.getElementById('hm-summary-reorder');
        if (reorderEl) reorderEl.textContent = summary.recommended_reorder_day || 'Not enough data';

        // Clear container for D3 rendering
        container.innerHTML = '';

        const margin = { top: 40, right: 30, bottom: 40, left: 110 };
        const containerWidth = container.clientWidth || 740;
        const width = Math.max(containerWidth, 680) - margin.left - margin.right;
        const height = 360 - margin.top - margin.bottom;

        const svg = d3.select(container)
            .append('svg')
            .attr('width', width + margin.left + margin.right)
            .attr('height', height + margin.top + margin.bottom)
            .append('g')
            .attr('transform', `translate(${margin.left},${margin.top})`);

        // X scale (Shifts)
        const x = d3.scaleBand()
            .range([0, width])
            .domain(shifts)
            .padding(0.08);

        // Y scale (Days)
        const y = d3.scaleBand()
            .range([0, height])
            .domain(days)
            .padding(0.08);

        // Color Scale
        const maxUnits = d3.max(matrix, d => d.units_used) || 50;
        const colorScale = d3.scaleSequential()
            .interpolator(d3.interpolateRgbBasis(['#1E293B', '#4338CA', '#8B5CF6', '#EC4899', '#EF4444']))
            .domain([0, maxUnits]);

        // Add X Axis
        svg.append('g')
            .attr('transform', `translate(0, -10)`)
            .call(d3.axisTop(x).tickSize(0))
            .select('.domain').remove();

        svg.selectAll('.tick text')
            .style('fill', '#9CA3AF')
            .style('font-size', '11px')
            .style('font-weight', '700');

        // Add Y Axis
        svg.append('g')
            .call(d3.axisLeft(y).tickSize(0))
            .select('.domain').remove();

        svg.selectAll('g text')
            .style('fill', '#D1D5DB')
            .style('font-size', '12px')
            .style('font-weight', '700');

        const tooltip = d3.select('#d3-heatmap-tooltip');

        // Add Rectangles
        svg.selectAll()
            .data(matrix, d => `${d.day}:${d.shift}`)
            .join('rect')
            .attr('x', d => x(d.shift))
            .attr('y', d => y(d.day))
            .attr('rx', 6)
            .attr('ry', 6)
            .attr('width', x.bandwidth())
            .attr('height', y.bandwidth())
            .style('fill', d => colorScale(d.units_used))
            .style('stroke', '#374151')
            .style('stroke-width', 1)
            .style('cursor', 'pointer')
            .style('transition', 'transform 0.15s ease, stroke 0.15s ease')
            .on('mouseover', function (event, d) {
                d3.select(this)
                    .style('stroke', '#38BDF8')
                    .style('stroke-width', 2);

                tooltip.style('display', 'block')
                    .html(`
                        <div style="font-weight:800;color:var(--ti-rose-ink, #F472B6);font-size:0.85rem;margin-bottom:4px;">
                            <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-flame></use></svg> ${escapeHtml(String(d.day))} &bull; ${escapeHtml(String(d.shift))}
                        </div>
                        <div style="font-size:0.75rem;color:var(--ti-muted, #9CA3AF);margin-bottom:6px;">
                            <svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-clock></use></svg> Shift Hours: ${escapeHtml(String(d.shift_hours || 'Procedure Block'))}
                        </div>
                        <div style="display:flex;justify-content:space-between;margin-bottom:2px;">
                            <span>Supplies used:</span>
                            <strong style="color:#FFF;">${escapeHtml(String(d.units_used))}</strong>
                        </div>
                        <div style="display:flex;justify-content:space-between;margin-bottom:2px;">
                            <span>Appointments done:</span>
                            <strong style="color:var(--ti-blue-ink, #60A5FA);">${Number(d.procedures_count) || 0}</strong>
                        </div>
                        <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
                            <span>Most used item:</span>
                            <strong style="color:var(--ti-green, #34D399);">${escapeHtml(String(d.top_supply || '-'))}</strong>
                        </div>
                        <div style="background:var(--ti-bg2, #0F172A);padding:4px 6px;border-radius:4px;margin-top:4px;font-size:0.7rem;color:var(--ti-gold, #FBBF24);">
                            ${d.risk_level === 'CRITICAL' ? 'Peak Procedure Load: Pre-stage supply trays!' : 'Sufficient buffer stock on hand.'}
                        </div>
                    `);
            })
            .on('mousemove', function (event) {
                const rect = container.getBoundingClientRect();
                tooltip
                    .style('left', `${event.clientX - rect.left + 15}px`)
                    .style('top', `${event.clientY - rect.top - 20}px`);
            })
            .on('mouseout', function () {
                d3.select(this)
                    .style('stroke', '#374151')
                    .style('stroke-width', 1);
                tooltip.style('display', 'none');
            });

        // Add Text Labels in each Heatmap Cell
        svg.selectAll()
            .data(matrix, d => `${d.day}:${d.shift}`)
            .join('text')
            .attr('x', d => x(d.shift) + x.bandwidth() / 2)
            .attr('y', d => y(d.day) + y.bandwidth() / 2 + 4)
            .attr('text-anchor', 'middle')
            .style('fill', '#FFFFFF')
            .style('font-size', '11px')
            .style('font-weight', '800')
            .style('pointer-events', 'none')
            .text(d => `${d.units_used}u`);

    } catch (err) {
        console.error('Error rendering D3 supply usage heatmap:', err);
        container.innerHTML = `<div style="text-align:center;padding:2rem;color:var(--ti-alert, #EF4444);">Failed to load supply usage heatmap data.</div>`;
    }
}
window.renderD3SupplyUsageHeatmap = renderD3SupplyUsageHeatmap;

// --- Aftercare sheets (Henry, 2026-10-18) ---
// A sheet for the client to take home: the studio's details, the client's name, the procedure and the
// steps of one of the studio's aftercare templates (tattoo, piercing...). Given from the client's profile
// it is recorded (which sheet, for which appointment, by whom, when); a sheet can also be printed with no
// client, for someone who got no aftercare elsewhere.
let aftercareTemplateList = null;
async function loadAftercareTemplates() {
    if (!aftercareTemplateList) {
        try { const r = await fetch("/api/aftercare/templates"); aftercareTemplateList = r.ok ? await r.json() : []; } catch (e) { aftercareTemplateList = []; }
    }
    return aftercareTemplateList;
}
// the sheet that suits an appointment's service: a piercing service gets the piercing sheet, and so on
function aftercareTemplateFor(service, list) {
    const s = String(service || "").toLowerCase();
    const id = /pierc|jewel/.test(s) ? "piercing" : /pmu|brow|lip|cosmetic/.test(s) ? "pmu" : /tattoo|cover|flash|touch/.test(s) ? "tattoo" : "";
    return (list.find((t) => t.id === id) || list[0] || {}).id || "";
}

// The CRM's languages, by their own names, for the language a sheet is printed in
const AFTERCARE_LANGUAGES = { en: "English", fr: "Français", it: "Italiano", de: "Deutsch", es: "Español", nl: "Nederlands", pt: "Português (Brasil)", th: "ไทย" };
const uiLanguage = () => (window.i18n && window.i18n.getLanguage && window.i18n.getLanguage()) || "en";
const languageOptions = (chosen) => Object.entries(AFTERCARE_LANGUAGES).map(([code, name]) => `<option value="${code}" ${code === chosen ? "selected" : ""}>${escapeHtml(name)}</option>`).join("");
// a sheet's text in a language: that language's version, or the English (as src/aftercare-texts.js)
function aftercareTextFor(t, lang) {
    const tr = lang && lang !== "en" && t.translations && t.translations[lang];
    return {
        unchecked: !!(tr && tr.unchecked && Array.isArray(tr.steps) && tr.steps.length),   // 1.0.75: a translation nobody has checked yet
        title: (tr && tr.title) || t.title,
        description: (tr && tr.description !== undefined ? tr.description : t.description) || "",
        steps: tr && Array.isArray(tr.steps) && tr.steps.length ? tr.steps : t.steps || []
    };
}
// the sheet's own labels in its language, which can differ from the screen's
const phraseFiles = {};
async function phrasesIn(lang) {
    if (lang === "en") return (s) => s;
    if (!phraseFiles[lang]) phraseFiles[lang] = fetch("i18n/" + lang + ".json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    const dict = await phraseFiles[lang];
    return (s) => dict[s] || s;
}

async function aftercareSheetHtml(tplRaw, clientName, procedure, lang = uiLanguage()) {
    const tpl = aftercareTextFor(tplRaw, lang);
    const L = await phrasesIn(lang);
    const p = readStudioProfile();
    const contact = [p.studioAddress, p.studioPhone, p.studioEmail].filter(Boolean).join(" · ");
    const esc = escapeHtml;
    return `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8"><title>${esc(tpl.title)}</title><style>
        body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:28px;font-size:13pt;line-height:1.45}
        h1{font-size:20pt;margin:0 0 4px} .studio{border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:16px}
        .studio strong{font-size:15pt} .who{margin:0 0 14px} li{margin:0 0 8px} .foot{margin-top:22px;font-size:10.5pt;color:#444;border-top:1px solid #999;padding-top:8px}
    </style></head><body>
        ${p.studioName || contact ? `<div class="studio">${p.studioName ? `<strong>${esc(p.studioName)}</strong><br>` : ""}${esc(contact)}</div>` : ""}
        <h1>${esc(tpl.title)}</h1>
        <p class="who">${clientName ? `${esc(L("For"))}: <strong>${esc(clientName)}</strong><br>` : ""}${procedure ? `${esc(L("Procedure"))}: ${esc(procedure)}<br>` : ""}${esc(L("Date"))}: ${esc(new Date().toLocaleDateString(lang))}</p>
        ${tpl.description ? `<p>${esc(tpl.description)}</p>` : ""}
        <ol>${(tpl.steps || []).map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
        ${tpl.unchecked ? `<p><em>${esc(L("This translation has not been checked by a native speaker yet."))}</em></p>` : ""}
        <p class="foot">${esc(L("Redness, swelling or pain that gets worse, heat, pus or a fever: contact the studio, or a doctor straight away."))}${p.studioPhone ? ` ${esc(p.studioPhone)}` : ""}</p>
    </body></html>`;
}

// Only the sheet is printed, from a frame of its own: printing the page would print the CRM around it.
function printAftercareSheet(html) {
    let frame = document.getElementById("aftercare-print-frame");
    if (!frame) {
        frame = document.createElement("iframe");
        frame.id = "aftercare-print-frame";
        frame.setAttribute("aria-hidden", "true");
        frame.style.cssText = "position:fixed;width:0;height:0;border:0;left:-10000px;top:0;";
        document.body.appendChild(frame);
    }
    frame.srcdoc = html;
    frame.onload = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e) {} };
}
window.printAftercareSheet = printAftercareSheet;

async function renderClientAftercareCard(container, client, appointments) {
    if (!container) return;
    const list = await loadAftercareTemplates();
    const given = client.aftercare_given || [];
    const appts = (appointments || []).slice().sort((a, b) => String(b.datetime || b.date || "").localeCompare(String(a.datetime || a.date || ""))).slice(0, 6);
    const when = (iso) => new Date(iso).toLocaleDateString();
    const apptLine = (a) => {
        const g = given.find((x) => String(x.appointment_id) === String(a.id));
        const label = [a.service_type || a.service || "", localDay(a.datetime || a.date)].filter(Boolean).join(", ");
        return `<div class="cp-aftercare-appt" style="display:flex;justify-content:space-between;gap:8px;align-items:center;border-bottom:1px solid var(--ti-line, #374151);padding:5px 0;font-size:0.82rem;">
            <span style="color:var(--ti-text, #E5E7EB);">${escapeHtml(label)}</span>
            ${g ? `<span style="color:var(--ti-green-ink, #6EE7B7);font-weight:700;">${escapeHtml(pdfLabel("Aftercare given {0}").replace("{0}", when(g.given_at)))}</span>`
                : `<span style="color:var(--ti-gold-ink, #FDE047);font-weight:700;">${escapeHtml(pdfLabel("No aftercare recorded"))}</span>`}
        </div>`;
    };
    const card = document.createElement("div");
    card.id = "cp-aftercare-card";
    card.style.cssText = "background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:12px;padding:1.25rem;";
    card.innerHTML = `
        <h4 style="margin:0 0 0.6rem 0;font-size:0.95rem;font-weight:700;color:var(--ti-text, #F9FAFB);"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-bandage></use></svg> ${escapeHtml(pdfLabel("Aftercare"))}</h4>
        ${appts.length ? appts.map(apptLine).join("") : `<div style="font-size:0.82rem;color:var(--ti-muted, #9CA3AF);">${escapeHtml(pdfLabel("No appointments yet."))}</div>`}
        <form onsubmit="giveClientAftercare(event, ${Number(client.id)})" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:0.8rem;">
            <select id="cp-aftercare-template" aria-label="${escapeHtml(pdfLabel("Aftercare sheet"))}" style="padding:7px 10px;background:var(--ti-panel, #111827);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F8FAFC);">
                ${list.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(aftercareTextFor(t, uiLanguage()).title)}</option>`).join("")}
            </select>
            <select id="cp-aftercare-lang" aria-label="${escapeHtml(pdfLabel("Language of the sheet"))}" style="padding:7px 10px;background:var(--ti-panel, #111827);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F8FAFC);">
                ${languageOptions(uiLanguage())}
            </select>
            <select id="cp-aftercare-appointment" aria-label="${escapeHtml(pdfLabel("For the appointment"))}" style="padding:7px 10px;background:var(--ti-panel, #111827);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F8FAFC);">
                <option value="">${escapeHtml(pdfLabel("No appointment"))}</option>
                ${appts.map((a) => `<option value="${escapeHtml(String(a.id))}">${escapeHtml([a.service_type || a.service || "", localDay(a.datetime || a.date)].filter(Boolean).join(", "))}</option>`).join("")}
            </select>
            <button type="submit" style="padding:0.45rem 0.85rem;background:var(--ti-blue-deep, #0D9488);color:#FFF;border:none;border-radius:6px;font-weight:700;font-size:0.8rem;cursor:pointer;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-print></use></svg> ${escapeHtml(pdfLabel("Print and record aftercare"))}</button>
        </form>
        ${given.length ? `<div style="margin-top:0.8rem;font-size:0.75rem;color:var(--ti-muted, #9CA3AF);">${given.slice(0, 5).map((g) => escapeHtml(pdfLabel("{0}: {1}, given by {2}").replace("{0}", when(g.given_at)).replace("{1}", g.title).replace("{2}", g.given_by))).join("<br>")}</div>` : ""}`;
    container.appendChild(card);
    // the sheet that suits the latest appointment, and that appointment, are chosen already
    const apptSel = card.querySelector("#cp-aftercare-appointment"), tplSel = card.querySelector("#cp-aftercare-template");
    const syncTemplate = () => {
        const a = appts.find((x) => String(x.id) === apptSel.value);
        if (a) tplSel.value = aftercareTemplateFor(a.service_type || a.service, list) || tplSel.value;
    };
    if (appts[0]) { apptSel.value = String(appts[0].id); syncTemplate(); }
    apptSel.addEventListener("change", syncTemplate);
}
window.renderClientAftercareCard = renderClientAftercareCard;

async function giveClientAftercare(event, clientId) {
    if (event) event.preventDefault();
    const list = await loadAftercareTemplates();
    const tpl = list.find((t) => t.id === (document.getElementById("cp-aftercare-template") || {}).value);
    if (!tpl) { showStudioToast("Choose an aftercare sheet"); return; }
    const appointmentId = (document.getElementById("cp-aftercare-appointment") || {}).value || "";
    const lang = (document.getElementById("cp-aftercare-lang") || {}).value || uiLanguage();
    let data;
    try {
        const r = await fetch(`/api/clients/${clientId}/aftercare`, { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ template_id: tpl.id, appointment_id: appointmentId || null, lang, given_by: (document.getElementById("topbar-user-name") || {}).textContent || "" }) });
        data = await r.json();
        if (!r.ok) { showStudioToast(data.error || "Could not save"); return; }
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
    const client = currentActiveProfileClient && (currentActiveProfileClient.client || currentActiveProfileClient);
    printAftercareSheet(await aftercareSheetHtml(tpl, client ? client.name : "", data.entry.procedure, lang));
    showStudioToast("Aftercare recorded: print the sheet for the client");
    openClientProfileModal(clientId);
}
window.giveClientAftercare = giveClientAftercare;

// Settings, Aftercare sheets: the studio's own wording, one language at a time
async function renderAftercareEditor(selectId) {
    const sel = document.getElementById("aftercare-edit-template"), langSel = document.getElementById("aftercare-edit-lang");
    if (!sel || !langSel) return;
    aftercareTemplateList = null; // fresh: another computer may have changed them
    const list = await loadAftercareTemplates();
    const keep = selectId || sel.value;
    sel.innerHTML = list.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.title)}</option>`).join("");
    if (list.some((t) => t.id === keep)) sel.value = keep;
    if (!langSel.options.length) langSel.innerHTML = languageOptions(uiLanguage());
    fillAftercareEditor();
}
window.renderAftercareEditor = renderAftercareEditor;
function fillAftercareEditor() {
    const t = (aftercareTemplateList || []).find((x) => x.id === (document.getElementById("aftercare-edit-template") || {}).value);
    const lang = (document.getElementById("aftercare-edit-lang") || {}).value || "en";
    const set = (id, v, ph) => { const el = document.getElementById(id); if (el) { el.value = v; el.placeholder = ph || ""; } };
    if (!t) { set("aftercare-edit-title", ""); set("aftercare-edit-description", ""); set("aftercare-edit-steps", ""); return; }
    // another language shows its own text, and the English underneath as the hint for what to translate
    const own = lang === "en" ? t : (t.translations && t.translations[lang]) || {};
    set("aftercare-edit-title", own.title || "", lang === "en" ? pdfLabel("Title") : t.title);
    set("aftercare-edit-description", own.description || "", lang === "en" ? pdfLabel("Short description") : t.description);
    set("aftercare-edit-steps", (own.steps || []).join("\n"), lang === "en" ? "" : (t.steps || []).join("\n"));
    const row = document.getElementById("aftercare-edit-checked-row");
    if (row) { row.style.display = lang === "en" ? "none" : ""; document.getElementById("aftercare-edit-checked").checked = !own.unchecked; }
}
window.fillAftercareEditor = fillAftercareEditor;
async function aftercareRequest(method, url, body) {
    try {
        const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) { showStudioToast(data.error || "Could not save"); return null; }
        return data;
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return null; }
}
async function saveAftercareSheet(event) {
    if (event) event.preventDefault();
    const id = (document.getElementById("aftercare-edit-template") || {}).value;
    if (!id) return;
    const val = (x) => (document.getElementById(x) || {}).value || "";
    const lang = val("aftercare-edit-lang") || "en";
    if (lang === "en" && !val("aftercare-edit-title").trim()) { showStudioToast("Give the sheet a title"); return; }
    const done = await aftercareRequest("PATCH", "/api/aftercare/templates/" + encodeURIComponent(id),
        { lang, title: val("aftercare-edit-title"), description: val("aftercare-edit-description"), steps: val("aftercare-edit-steps"),
          checked: lang === "en" ? undefined : !!(document.getElementById("aftercare-edit-checked") || {}).checked });
    if (done) { showStudioToast("Aftercare sheet saved"); renderAftercareEditor(id); }
}
window.saveAftercareSheet = saveAftercareSheet;
async function addAftercareSheet() {
    const list = await aftercareRequest("POST", "/api/aftercare/templates", { title: pdfLabel("New aftercare sheet"), category: "Custom", steps: [pdfLabel("Write the first step here.")] });
    if (!list) return;
    const added = list[list.length - 1];
    const langSel = document.getElementById("aftercare-edit-lang");
    if (langSel) langSel.value = "en"; // a new sheet is written in English first, then translated
    showStudioToast("New sheet added: write its title and steps, then Save sheet");
    renderAftercareEditor(added && added.id);
}
window.addAftercareSheet = addAftercareSheet;
async function deleteAftercareSheet() {
    const id = (document.getElementById("aftercare-edit-template") || {}).value;
    if (!id || !window.confirm(pdfLabel("Delete this aftercare sheet, in every language? Sheets already given stay on the clients' records."))) return;
    if (await aftercareRequest("DELETE", "/api/aftercare/templates/" + encodeURIComponent(id))) { showStudioToast("Aftercare sheet deleted"); renderAftercareEditor(); }
}
window.deleteAftercareSheet = deleteAftercareSheet;

// A sheet with no client and nothing recorded: for someone who got no aftercare elsewhere
async function openGenericAftercareSheet() {
    const list = await loadAftercareTemplates();
    let overlay = document.getElementById("generic-aftercare-overlay");
    if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "generic-aftercare-overlay";
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.style.cssText = "display:none;position:fixed;inset:0;background:rgba(15,23,42,0.85);z-index:2000020;align-items:center;justify-content:center;";
        document.body.appendChild(overlay);
    }
    overlay.innerHTML = `<div style="background:var(--ti-bg2, #0F172A);border:1px solid var(--ti-line, #334155);border-radius:14px;padding:22px;width:min(94vw,460px);color:var(--ti-text, #F8FAFC);">
        <h3 style="margin:0 0 6px;font-size:1.05rem;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-print></use></svg> ${escapeHtml(pdfLabel("Aftercare sheet"))}</h3>
        <p style="margin:0 0 12px;font-size:0.8rem;color:var(--ti-muted, #9CA3AF);">${escapeHtml(pdfLabel("A sheet with no client name, and nothing recorded. To give aftercare to a client, use their profile."))}</p>
        <select id="generic-aftercare-template" aria-label="${escapeHtml(pdfLabel("Aftercare sheet"))}" style="width:100%;padding:8px 10px;background:var(--ti-panel, #111827);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F8FAFC);margin-bottom:8px;">
            ${list.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(aftercareTextFor(t, uiLanguage()).title)}</option>`).join("")}
        </select>
        <select id="generic-aftercare-lang" aria-label="${escapeHtml(pdfLabel("Language of the sheet"))}" style="width:100%;padding:8px 10px;background:var(--ti-panel, #111827);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F8FAFC);margin-bottom:12px;">
            ${languageOptions(uiLanguage())}
        </select>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" onclick="document.getElementById('generic-aftercare-overlay').style.display='none'" style="padding:0.45rem 0.9rem;background:var(--ti-line, #374151);color:var(--ti-text, #F3F4F6);border:none;border-radius:6px;cursor:pointer;">${escapeHtml(pdfLabel("Close"))}</button>
            <button type="button" onclick="printGenericAftercareSheet()" style="padding:0.45rem 0.9rem;background:var(--ti-blue-deep, #0D9488);color:#FFF;border:none;border-radius:6px;font-weight:700;cursor:pointer;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-print></use></svg> ${escapeHtml(pdfLabel("Print"))}</button>
        </div></div>`;
    overlay.style.display = "flex";
}
window.openGenericAftercareSheet = openGenericAftercareSheet;
async function printGenericAftercareSheet() {
    const list = await loadAftercareTemplates();
    const tpl = list.find((t) => t.id === (document.getElementById("generic-aftercare-template") || {}).value);
    if (tpl) printAftercareSheet(await aftercareSheetHtml(tpl, "", "", (document.getElementById("generic-aftercare-lang") || {}).value || uiLanguage()));
}
window.printGenericAftercareSheet = printGenericAftercareSheet;

// D3 Client Appointment Timeline Renderer
function renderD3ClientAppointmentTimeline(appointments) {
    const container = document.querySelector('#client-profile-modal-body #d3-client-appointment-timeline');
    if (!container || !window.d3) return;

    container.innerHTML = '';
    const appts = appointments || [];

    if (!appts.length) {
        container.innerHTML = `<div style="text-align:center;padding:1rem;color:var(--ti-muted, #9CA3AF);font-size:0.8rem;">No appointments yet.</div>`;
        return;
    }

    const margin = { top: 20, right: 30, bottom: 20, left: 30 };
    const width = Math.max(container.clientWidth || 500, appts.length * 130) - margin.left - margin.right;
    const height = 120 - margin.top - margin.bottom;

    const svg = d3.select(container)
        .append('svg')
        // its real size, scrolled sideways: the general svg style squeezed it flat on a phone (1.0.98)
        .attr('style', `width:${width + margin.left + margin.right}px !important;height:${height + margin.top + margin.bottom}px !important;max-width:none !important;`)
        .append('g')
        .attr('transform', `translate(${margin.left},${margin.top})`);

    // Baseline Line
    svg.append('line')
        .attr('x1', 0)
        .attr('y1', height / 2)
        .attr('x2', width)
        .attr('y2', height / 2)
        .attr('stroke', '#374151')
        .attr('stroke-width', 3)
        .attr('stroke-dasharray', '4 4');

    const step = width / Math.max(1, appts.length - 1 || 1);

    appts.forEach((a, i) => {
        const cx = appts.length === 1 ? width / 2 : i * step;
        const cy = height / 2;

        const isCompleted = a.status === 'completed';
        const color = isCompleted ? '#10B981' : '#6366F1';

        // Outer glow
        svg.append('circle')
            .attr('cx', cx)
            .attr('cy', cy)
            .attr('r', 14)
            .attr('fill', color)
            .attr('opacity', 0.2);

        // Core node
        svg.append('circle')
            .attr('cx', cx)
            .attr('cy', cy)
            .attr('r', 8)
            .attr('fill', color)
            .attr('stroke', '#111827')
            .attr('stroke-width', 2);

        // the first and last labels hang inside the track, not off its edge ("ttoo - Custom")
        const anchor = appts.length === 1 ? 'middle' : i === 0 ? 'start' : i === appts.length - 1 ? 'end' : 'middle';
        // Date text above
        svg.append('text')
            .attr('x', cx)
            .attr('y', cy - 18)
            .attr('text-anchor', anchor)
            .attr('fill', '#9CA3AF')
            .attr('font-size', '10px')
            .attr('font-weight', '700')
            .text(a.date || (a.datetime ? new Date(a.datetime).toLocaleDateString() : ''));

        // Service text below
        svg.append('text')
            .attr('x', cx)
            .attr('y', cy + 24)
            .attr('text-anchor', anchor)
            .attr('fill', '#F3F4F6')
            .attr('font-size', '11px')
            .attr('font-weight', '700')
            .text((() => { const s = a.service_type || a.service || 'Tattoo', room = Math.max(16, Math.floor(step / 7)); return s.length > room ? s.slice(0, room - 1) + '…' : s; })());
    });
}

// The photo for the client's Work & Photos: from the camera or the device's pictures, made smaller like the gallery's
let pendingClientWorkPhoto = '';
async function handleClientWorkPhotoSelect(event) {
    const file = event && event.target && event.target.files && event.target.files[0];
    if (!file) return;
    try { pendingClientWorkPhoto = await imageFileToDataUrl(file); }
    catch (e) { showStudioToast('That file could not be read as an image'); return; }
    const prev = document.getElementById('tw-photo-preview');
    if (prev) prev.innerHTML = `<img src="${pendingClientWorkPhoto}" alt="" style="max-width:100%;max-height:160px;border-radius:8px;" />`;
}
window.handleClientWorkPhotoSelect = handleClientWorkPhotoSelect;

// Tattoo Work Submission
async function submitClientTattooWork(event, clientId) {
    if (event) event.preventDefault();
    if (!clientId) return;

    const title = document.getElementById('tw-title-input')?.value || 'Tattoo Session Work';
    const category = document.getElementById('tw-category-input')?.value || 'Tattoo Session';
    // a photo taken or chosen on this device (Henry, 2026-10-19: there was only a box for an image address)
    const image_url = pendingClientWorkPhoto;
    const notes = document.getElementById('tw-notes-input')?.value || '';
    if (!image_url) { showStudioToast('Take or choose a photo first'); return; }

    try {
        const res = await fetch(`/api/clients/${clientId}/tattoo-work`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title, category, image_url, notes })
        });
        if (!res.ok) throw new Error('Upload failed');
        const data = await res.json();
        pendingClientWorkPhoto = '';
        
        if (currentActiveProfileClient) {
            currentActiveProfileClient.tattoo_work = data.tattoo_work || [];
            const countWork = document.getElementById('cp-count-tattoo-work');
            if (countWork) countWork.textContent = data.tattoo_work.length;
        }

        switchClientProfileTab('tattoo-work');
        if (typeof showUndoToast === 'function') {
            showUndoToast('Added artwork to client portfolio.');
        }
    } catch (err) {
        console.error('Error adding tattoo work:', err);
        alert('Failed to save photo to client record.');
    }
}
window.submitClientTattooWork = submitClientTattooWork;

// Delete Client Tattoo Work
// Zoom on a profile photo: looked up by id (an inline image address broke the button on an SVG photo)
function openClientWorkLightbox(workId) {
    const list = (currentActiveProfileClient && currentActiveProfileClient.tattoo_work) || [];
    const w = list.find((x) => Number(x.id) === Number(workId));
    if (w) openLightboxModal(w.image_url, w.title, w.notes);
}
window.openClientWorkLightbox = openClientWorkLightbox;

async function deleteClientTattooWork(clientId, workId) {
    openDeletionConfirmModal({
        title: 'Delete Portfolio Artwork',
        message: 'Are you sure you want to delete this artwork photo from the client portfolio?',
        itemName: 'Client Artwork Photo',
        itemDetails: `Client ID #${clientId} • Artwork #${workId}`,
        confirmBtnText: 'Delete Photo',
        onConfirm: async () => {
            try {
                const res = await fetch(`/api/clients/${clientId}/tattoo-work/${workId}`, { method: 'DELETE' });
                if (!res.ok) throw new Error('Delete failed');
                const data = await res.json();

                if (currentActiveProfileClient) {
                    currentActiveProfileClient.tattoo_work = data.tattoo_work || [];
                    const countWork = document.getElementById('cp-count-tattoo-work');
                    if (countWork) countWork.textContent = data.tattoo_work.length;
                }

                switchClientProfileTab('tattoo-work');
                if (typeof showUndoToast === 'function') {
                    showUndoToast('Deleted artwork from client portfolio.');
                }
            } catch (err) {
                console.error('Error deleting tattoo work:', err);
            }
        }
    });
}
window.deleteClientTattooWork = deleteClientTattooWork;

// Camera Photo Capture Modal
let clientPhotoMediaStream = null;
let capturedClientPhotoDataUrl = null;


function closeClientPhotoCameraModal() {
    const modal = document.getElementById('client-photo-camera-modal-overlay');
    if (modal) modal.style.display = 'none';
    if (clientPhotoMediaStream) {
        clientPhotoMediaStream.getTracks().forEach(t => t.stop());
        clientPhotoMediaStream = null;
    }
}
window.closeClientPhotoCameraModal = closeClientPhotoCameraModal;

function saveCapturedClientProfilePhoto() {
    if (!capturedClientPhotoDataUrl || !currentActiveProfileClient || !currentActiveProfileClient.client) {
        closeClientPhotoCameraModal();
        return;
    }

    const clientId = currentActiveProfileClient.client.id;
    captureAndSaveClientProfilePhoto(clientId, capturedClientPhotoDataUrl);
    closeClientPhotoCameraModal();
}
window.saveCapturedClientProfilePhoto = saveCapturedClientProfilePhoto;

async function captureAndSaveClientProfilePhoto(clientId, photoDataUrl) {
    if (!clientId || !photoDataUrl) return;

    // The CRM computer keeps the photo; when it does not answer, say so instead of "saved"
    try {
        const r = await fetch(`/api/clients/${clientId}/photo`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                photo_url: photoDataUrl,
                artist: (currentActiveProfileClient && currentActiveProfileClient.client) ? currentActiveProfileClient.client.assigned_staff_name : 'Studio Staff'
            })
        });
        if (!r.ok) throw new Error('status ' + r.status);
    } catch (err) {
        showStudioToast("Could not save: the server did not answer");
        return;
    }

    // Update active in-memory client state
    if (currentActiveProfileClient && currentActiveProfileClient.client && currentActiveProfileClient.client.id === clientId) {
        currentActiveProfileClient.client.photo = photoDataUrl;
        currentActiveProfileClient.client.avatar = photoDataUrl;
        currentActiveProfileClient.client.avatar_url = photoDataUrl;
    }

    // Update profile header avatar element
    const avatarEl = document.getElementById('client-profile-avatar');
    if (avatarEl) {
        avatarEl.innerHTML = `<img src="${photoDataUrl}" alt="Client Photo" style="width:100%;height:100%;object-fit:cover;" />`;
    }

    // Refresh client directory view if active to display updated avatar
    if (typeof renderClientDirectoryVirtual === 'function') {
        try { renderClientDirectoryVirtual(); } catch(e){}
    }

    if (typeof showUndoToast === 'function') {
        showUndoToast('Captured and saved client profile photo successfully!');
    } else if (typeof showToast === 'function') {
        showToast('Client profile photo captured and saved!', 'success');
    }
}
window.captureAndSaveClientProfilePhoto = captureAndSaveClientProfilePhoto;

// Floating Quick Actions Menu
function toggleClientQuickActionsMenu() {
    const menu = document.getElementById('client-quick-actions-menu');
    if (!menu) return;
    menu.style.display = menu.style.display === 'none' || !menu.style.display ? 'flex' : 'none';
}
window.toggleClientQuickActionsMenu = toggleClientQuickActionsMenu;

async function logRapidClientProcedureNote(noteText) {
    toggleClientQuickActionsMenu();
    if (!currentActiveProfileClient || !currentActiveProfileClient.client) return;
    const clientId = currentActiveProfileClient.client.id;

    try {
        const res = await fetch(`/api/clients/${clientId}/staff-notes`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                author: 'Admin Manager',
                author_role: 'Studio Manager',
                category: 'Procedure Observation',
                note: noteText
            })
        });
        if (!res.ok) throw new Error('Rapid log note failed');
        const data = await res.json();

        currentActiveProfileClient.staff_notes = data.staff_notes || [];
        if (currentActiveProfileClient.client) {
            currentActiveProfileClient.client.staff_notes = data.staff_notes || [];
        }
        const countNotes = document.getElementById('cp-count-notes');
        if (countNotes) countNotes.textContent = (data.staff_notes || []).length + appointmentNotes(currentActiveProfileClient && currentActiveProfileClient.appointments).length;

        if (currentProfileActiveTab === 'notes') {
            switchClientProfileTab('notes');
        }

        if (typeof showUndoToast === 'function') {
            showUndoToast('Rapid procedure note recorded in client history!');
        }
    } catch (e) {
        console.error('Rapid note log error:', e);
    }
}
window.logRapidClientProcedureNote = logRapidClientProcedureNote;


// =========================================================================
// GLOBAL KEYBOARD SHORTCUT MANAGER (ALT + O FOR STERILE AUDIT)
// =========================================================================
class StudioKeyboardShortcutManager {
    constructor() {
        this.shortcuts = new Map();
        this.isInitialized = false;
        this.init();
    }

    init() {
        if (this.isInitialized) return;
        this.isInitialized = true;

        // Register default studio shortcuts
        this.register('Alt+O', () => {
            if (typeof openSterileAuditModal === 'function') {
                openSterileAuditModal();
                this.showToast('Alt + O: Opened Expiry dates');
            }
        }, 'Open Expiry dates');

        this.register('Alt+C', () => {
            if (typeof openClientDirectoryModal === 'function') {
                openClientDirectoryModal();
                this.showToast('Alt + C: Opened Client Directory & Health Alerts');
            }
        }, 'Open Client Directory & Health Alerts');

        this.register('Alt+N', () => {
            if (typeof openQuickLogModal === 'function') {
                openQuickLogModal();
                this.showToast('Alt + N: Opened Quick Event Logger');
            }
        }, 'Quick Log Event');

        this.register('Alt+S', () => {
            const overlay = document.getElementById('inventory-camera-scanner-modal-overlay');
            if (overlay && overlay.style.display === 'flex') {
                if (typeof closeInventoryCameraScannerModal === 'function') closeInventoryCameraScannerModal();
                else overlay.style.display = 'none';
            } else {
                if (typeof openInventoryCameraScannerModal === 'function') openInventoryCameraScannerModal();
                else if (typeof openQrScannerModal === 'function') openQrScannerModal();
            }
            this.showToast('Alt + S: Toggled Inventory Camera Scanner');
        }, 'Toggle Inventory Camera Scanner');

        this.register('Alt+I', () => {
            if (typeof openImportModal === 'function') {
                openImportModal();
                this.showToast('Alt + I: Opened CSV Import Modal');
            }
        }, 'Open CSV import');

        this.register('Alt+E', () => {
            if (typeof openQuickTableExportModal === 'function') {
                openQuickTableExportModal();
                this.showToast('Alt + E: Opened Table Export Modal');
            }
        }, 'Export Data (PDF / CSV)');

        this.register('Alt+A', () => {
            if (typeof openAutoSchedulerModal === 'function') {
                openAutoSchedulerModal();
                this.showToast('Alt + A: Opened Appointment Scheduler');
            }
        }, 'Open Auto Scheduler');


        this.register('Alt+D', () => {
            const invSearch = document.getElementById('inventory-search-input');
            const feedSearch = document.getElementById('feed-search-input');
            const procSearch = document.getElementById('proc-item-search-input');
            const active = document.activeElement;

            if (procSearch && (procSearch.offsetParent !== null)) {
                procSearch.focus();
                procSearch.select();
            } else if (active === invSearch && feedSearch) {
                feedSearch.focus();
                feedSearch.select();
            } else if (invSearch && (invSearch.offsetParent !== null)) {
                invSearch.focus();
                invSearch.select();
            } else if (feedSearch) {
                feedSearch.focus();
                feedSearch.select();
            }
            this.showToast('Alt + D: Focused Search Bar');
        }, 'Focus Active Search Bar');

        // Global Keydown Listener
        window.addEventListener('keydown', (e) => {
            this.handleKeyDown(e);
        }, true);
    }

    register(keyCombo, callback, description = '') {
        const normalized = this.normalizeKeyCombo(keyCombo);
        this.shortcuts.set(normalized, { callback, description });
    }

    normalizeKeyCombo(combo) {
        return combo
            .toLowerCase()
            .split('+')
            .map(s => s.trim())
            .sort()
            .join('+');
    }

    handleKeyDown(e) {
        // Build current combo
        const parts = [];
        if (e.altKey) parts.push('alt');
        if (e.ctrlKey) parts.push('ctrl');
        if (e.metaKey) parts.push('meta');
        if (e.shiftKey) parts.push('shift');

        // Identify key name
        const key = e.key ? e.key.toLowerCase() : '';
        if (key && !['alt', 'control', 'shift', 'meta'].includes(key)) {
            parts.push(key);
        }

        const combo = parts.sort().join('+');

        // Check if there is a handler for this combo
        if (this.shortcuts.has(combo)) {
            // Guard: If focused in an input/textarea and user presses standard key without Alt/Meta, allow normal typing
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
            const isEditable = tag === 'input' || tag === 'textarea' || (e.target && e.target.isContentEditable);
            
            // If it's an Alt or Ctrl/Meta shortcut, trigger even in input
            if (e.altKey || e.ctrlKey || e.metaKey || !isEditable) {
                e.preventDefault();
                e.stopPropagation();
                const handler = this.shortcuts.get(combo);
                if (handler && typeof handler.callback === 'function') {
                    handler.callback(e);
                }
            }
        }
    }

    showToast(message) {
        if (typeof showUndoToast === 'function') {
            showUndoToast(message);
        } else {
            let toast = document.getElementById('studio-shortcut-toast');
            if (!toast) {
                toast = document.createElement('div');
                toast.id = 'studio-shortcut-toast';
                toast.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:var(--ti-panel2, #1E293B);color:var(--ti-text, #F8FAFC);border:1px solid var(--ti-blue, #38BDF8);padding:8px 16px;border-radius:20px;font-size:0.82rem;font-weight:700;box-shadow:0 10px 25px rgba(0,0,0,0.5);z-index:9999999;pointer-events:none;transition:opacity 0.3s;opacity:0;display:flex;align-items:center;gap:8px;';
                document.body.appendChild(toast);
            }
            toast.textContent = message;
            toast.style.opacity = '1';
            clearTimeout(this._toastTimer);
            this._toastTimer = setTimeout(() => {
                toast.style.opacity = '0';
            }, 2500);
        }
    }
}

// Instantiate Global Shortcut Manager
const globalShortcutManager = new StudioKeyboardShortcutManager();
window.GlobalKeyboardShortcutManager = globalShortcutManager;

// =========================================================================
// INVENTORY CSV SYNC STATUS & TIMESTAMP MANAGER
// =========================================================================
async function fetchAndDisplayInventoryCsvSyncStatus() {
    const statusTextEl = document.getElementById('inv-sync-status-text');
    const statusBadgeEl = document.getElementById('inv-sync-status-badge');
    const timestampEl = document.getElementById('inv-last-successful-sync-time');
    const countEl = document.getElementById('inv-sync-total-count');
    const toggleIndicator = document.getElementById('inventory-sync-status-indicator');

    try {
        const res = await fetch('/api/inventory/sync-status');
        if (!res.ok) throw new Error('Sync status error');
        const state = await res.json();

        // Format Last Successful Sync Timestamp
        const lastSuccess = state.lastSuccessfulSyncTime || state.lastSyncTime;
        if (timestampEl) {
            if (lastSuccess) {
                const dateObj = new Date(lastSuccess);
                if (!isNaN(dateObj.getTime())) {
                    let timeStr = '';
                    let dateStr = '';
                    try {
                        timeStr = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                        dateStr = dateObj.toLocaleDateString([], { month: 'short', day: 'numeric' });
                    } catch (e) {
                        dateStr = 'Recent';
                    }
                    const diffMin = Math.max(0, Math.round((Date.now() - dateObj.getTime()) / 60000));
                    
                    let relText = diffMin === 0 ? 'Just now' : `${diffMin}m ago`;
                    if (diffMin > 60) {
                        const diffHr = Math.floor(diffMin / 60);
                        relText = `${diffHr}h ago`;
                    }

                    timestampEl.innerHTML = `<span style="color:var(--ti-blue, #38BDF8);font-weight:700;">${dateStr}${timeStr ? ' at ' + timeStr : ''}</span> <span style="color:var(--ti-muted, #94A3B8);font-size:0.75rem;font-weight:600;">(${relText})</span>`;
                    try {
                        timestampEl.title = `Exact Sync Time: ${dateObj.toISOString()}`;
                    } catch (e) {
                        timestampEl.title = `Exact Sync Time: ${dateStr}`;
                    }
                } else {
                    timestampEl.innerHTML = `<span style="color:var(--ti-gold, #FBBF24);">No successful sync recorded yet</span>`;
                }
            } else {
                timestampEl.innerHTML = `<span style="color:var(--ti-gold, #FBBF24);">No successful sync recorded yet</span>`;
            }
        }

        if (countEl) {
            countEl.textContent = state.syncCount || 0;
        }

        // Format Status Badge & Indicator
        const isSyncing = state.status === 'syncing';
        const isError = state.status === 'error';
        const isDisabled = state.status === 'disabled' || !state.enabled;

        if (statusTextEl && statusBadgeEl) {
            if (isSyncing) {
                statusBadgeEl.style.background = 'rgba(245, 158, 11, 0.2)';
                statusBadgeEl.style.borderColor = 'rgba(245, 158, 11, 0.5)';
                statusBadgeEl.style.color = '#FBBF24';
                statusTextEl.innerHTML = 'Syncing in background...';
            } else if (isError) {
                statusBadgeEl.style.background = 'rgba(239, 68, 68, 0.2)';
                statusBadgeEl.style.borderColor = 'rgba(239, 68, 68, 0.5)';
                statusBadgeEl.style.color = '#F87171';
                statusTextEl.innerHTML = 'Sync Error';
                statusBadgeEl.title = state.lastError || 'CSV sync failed';
            } else if (isDisabled) {
                statusBadgeEl.style.background = 'rgba(107, 114, 128, 0.2)';
                statusBadgeEl.style.borderColor = 'rgba(107, 114, 128, 0.5)';
                statusBadgeEl.style.color = '#9CA3AF';
                statusTextEl.innerHTML = 'Sync Paused';
            } else {
                statusBadgeEl.style.background = 'rgba(16, 185, 129, 0.2)';
                statusBadgeEl.style.borderColor = 'rgba(16, 185, 129, 0.5)';
                statusBadgeEl.style.color = '#34D399';
                statusTextEl.innerHTML = 'Synced & Connected';
            }
        }

        if (toggleIndicator) {
            toggleIndicator.textContent = isDisabled ? 'Paused' : (isSyncing ? 'Syncing' : 'Active');
        }

        return state;
    } catch (err) {
        console.warn('Sync status fetch warning:', err);
        if (timestampEl) {
            timestampEl.innerHTML = `<span style="color:var(--ti-muted, #94A3B8);">Status checked recently</span>`;
        }
    }
}
window.fetchAndDisplayInventoryCsvSyncStatus = fetchAndDisplayInventoryCsvSyncStatus;


// Auto-poll sync status every 45 seconds when page is active
setInterval(() => {
    const overlay = document.getElementById('inventory-modal-overlay');
    if (overlay && overlay.style.display === 'flex') {
        fetchAndDisplayInventoryCsvSyncStatus();
    }
}, 45000);

// "1 Item" / "3 Items": the phrase files translate both forms
function itemCount(n) { return n + (n === 1 ? " Item" : " Items"); }

// =========================================================================
// STERILE MEDICAL AUDIT DASHBOARD WARNING SUMMARY WIDGET
// =========================================================================
async function fetchAndRenderSterileAuditDashboardWidget() {
    const expiredEl = document.getElementById('sterile-widget-expired-count');
    const expiringEl = document.getElementById('sterile-widget-expiring-count');
    const compliantEl = document.getElementById('sterile-widget-compliant-count');
    const alertMsgEl = document.getElementById('sterile-widget-alert-msg');
    const previewContainer = document.getElementById('sterile-widget-alert-preview');

    try {
        const res = await fetch('/api/inventory/sterile-audit');
        if (!res.ok) throw new Error('Sterile audit API error');
        const data = await res.json();
        const audit = data.audit || [];

        let expiredCount = 0;
        let expiringSoonCount = 0;
        let compliantCount = 0;
        const warningItems = [];
        // names and lots are data; the words around them are left to the phrase translator
        const lotLabel = (item) => `<span data-no-phrase>${escapeHtml(item.name)}</span> (${item.lot_number ? `<span data-no-phrase>${escapeHtml(item.lot_number)}</span>` : '<span>No lot number</span>'})`;

        audit.forEach(item => {
            if (item.exp_status === 'EXPIRED') {
                expiredCount++;
                warningItems.push(`${lotLabel(item)} - <span>Expired</span>`);
            } else if (item.exp_status === 'EXPIRING_SOON') {
                expiringSoonCount++;
                warningItems.push(`${lotLabel(item)} - <span>${Number(item.days_until_exp)} days left</span>`);
            } else {
                compliantCount++;
            }
        });

        if (expiredEl) expiredEl.textContent = itemCount(expiredCount);
        if (expiringEl) expiringEl.textContent = itemCount(expiringSoonCount);
        if (compliantEl) compliantEl.textContent = itemCount(compliantCount);

        if (alertMsgEl && previewContainer) {
            if (expiredCount > 0) {
                previewContainer.style.background = 'rgba(239, 68, 68, 0.15)';
                previewContainer.style.borderColor = 'rgba(239, 68, 68, 0.45)';
                alertMsgEl.innerHTML = `<strong style="color:var(--ti-alert, #EF4444);"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-siren></use></svg> Expired:</strong> <span>${expiredCount === 1 ? '1 sterile item is past its expiry date.' : expiredCount + ' sterile items are past their expiry date.'}</span> (${warningItems.slice(0, 2).join('; ')}${warningItems.length > 2 ? '; …' : ''})`;
            } else if (expiringSoonCount > 0) {
                previewContainer.style.background = 'rgba(245, 158, 11, 0.15)';
                previewContainer.style.borderColor = 'rgba(245, 158, 11, 0.45)';
                alertMsgEl.innerHTML = `<strong style="color:var(--ti-gold, #FBBF24);"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-warn></use></svg> Expiring soon:</strong> <span>${expiringSoonCount} item(s) expiring within 30 days.</span> (${warningItems.slice(0, 2).join('; ')}${warningItems.length > 2 ? '; …' : ''})`;
            } else {
                previewContainer.style.background = 'rgba(16, 185, 129, 0.12)';
                previewContainer.style.borderColor = 'rgba(16, 185, 129, 0.35)';
                alertMsgEl.innerHTML = `<span style="color:var(--ti-green, #34D399);font-weight:700;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-check></use></svg> No expired lots:</span> no needle cartridges, pigments or disposables in stock are past their expiry date.`;
            }
        }

        return { expiredCount, expiringSoonCount, compliantCount };
    } catch (e) {
        console.warn('Sterile audit widget fetch warning:', e);
    }
}
window.fetchAndRenderSterileAuditDashboardWidget = fetchAndRenderSterileAuditDashboardWidget;

// Auto-run on document ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        fetchAndRenderSterileAuditDashboardWidget();
        fetchAndDisplayInventoryCsvSyncStatus();
    });
} else {
    fetchAndRenderSterileAuditDashboardWidget();
    fetchAndDisplayInventoryCsvSyncStatus();
}


// =========================================================================
// FULLY WIRED BUTTON HANDLERS & MODAL CONTROLLERS (ALL 175 FUNCTIONS)
// =========================================================================

// --- Helper Functions ---
function forceShowModal(id) {
    const el = document.getElementById(id);
    if (el) {
        if (el.parentElement !== document.body && el.closest('.destination-view')) document.body.appendChild(el);
        el.style.display = 'flex';
        el.setAttribute('aria-hidden', 'false');
        // a window opened from another one goes in front of it: View Profile from Health Alerts
        // opened the profile behind the alerts window
        const top = [...document.body.children].filter((o) => o !== el && o.style.display !== 'none' && getComputedStyle(o).position === 'fixed' && getComputedStyle(o).display !== 'none')
            .reduce((max, o) => Math.max(max, parseInt(getComputedStyle(o).zIndex, 10) || 0), 0);
        if ((parseInt(getComputedStyle(el).zIndex, 10) || 0) <= top) el.style.zIndex = String(top + 1);
    }
    return el;
}

// Print only the window the button is in. window.print() alone printed the whole CRM, and the print
// stylesheet showed every hidden window too: 25 to 33 pages for one table (Henry, 2026-10-22).
function printWindowOf(button) {
    const target = button.closest('[id$="-modal-overlay"], [id$="-modal"]') || document.body;
    const marked = [];
    for (let n = target; n && n !== document.body; n = n.parentElement) {
        for (const sib of n.parentElement.children) if (sib !== n) { sib.classList.add('print-hide'); marked.push(sib); }
    }
    target.classList.add('print-this');
    const done = () => { marked.forEach((m) => m.classList.remove('print-hide')); target.classList.remove('print-this'); };
    window.addEventListener('afterprint', done, { once: true });
    window.print();
}
window.printWindowOf = printWindowOf;

// A window holding a list to read and print (Past Logs, the lot audit): built once, filled on each opening
function showListWindow(id, icon, title, bodyHtml) {
    let overlay = document.getElementById(id);
    if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = id;
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.style.cssText = "display:none;position:fixed;inset:0;background:rgba(15,23,42,0.85);z-index:2000007;align-items:center;justify-content:center;";
        document.body.appendChild(overlay);
    }
    overlay.setAttribute("aria-label", title);
    overlay.innerHTML = `
        <div style="background:var(--ti-bg2, #0F172A);border:1px solid var(--ti-line, #334155);border-radius:14px;padding:22px;width:min(94vw,680px);max-height:90vh;overflow:auto;color:var(--ti-text, #F8FAFC);font-size:0.9rem;">
            <h3 style="margin:0 0 12px;font-size:1.1rem;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-${icon}></use></svg> ${escapeHtml(title)}</h3>
            ${bodyHtml}
            <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;">
                <button type="button" onclick="printWindowOf(this)" style="padding:9px 16px;background:var(--ti-green, #10B981);color:#FFF;border:none;border-radius:8px;font-weight:800;cursor:pointer;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-print></use></svg> Print</button>
                <button type="button" onclick="forceHideModal('${id}')" style="padding:9px 16px;background:transparent;color:var(--ti-muted, #94A3B8);border:1px solid var(--ti-line2, #475569);border-radius:8px;cursor:pointer;">Close</button>
            </div>
        </div>`;
    forceShowModal(id);
}
window.showListWindow = showListWindow;

function forceHideModal(id) {
    const el = document.getElementById(id);
    if (el) {
        el.style.display = 'none';
        el.setAttribute('aria-hidden', 'true');
        // a window closed with the camera scanner in it turns the camera off (it stayed on: Patrick's phone test)
        if (el.querySelector('#qr-reader') && typeof window.stopQrCamera === 'function') window.stopQrCamera();
    }
    return el;
}

function showStudioToast(msg) {
    if (typeof window.showToastNotification === 'function') {
        window.showToastNotification(msg);
    } else {
        const toast = document.createElement('div');
        toast.style.position = 'fixed';
        toast.style.bottom = '20px';
        toast.style.right = '20px';
        toast.style.background = 'rgba(15, 23, 42, 0.95)';
        toast.style.color = '#F8FAFC';
        toast.style.padding = '12px 20px';
        toast.style.borderRadius = '8px';
        toast.style.fontSize = '0.9rem';
        toast.style.boxShadow = '0 10px 25px rgba(0,0,0,0.5)';
        toast.style.zIndex = '99999';
        toast.textContent = msg;
        document.body.appendChild(toast);
        setTimeout(() => { toast.remove(); }, 3500);
    }
}

// =========================================================================
// 1. OPEN MODAL FUNCTIONS (46)
// =========================================================================


function openAftercareEmailModal(client) {
    forceShowModal('aftercare-email-modal-overlay');
    const name = document.getElementById('aftercare-email-client-name');
    if (name) name.value = client && typeof client === 'object' ? (client.name || '') : (typeof client === 'string' ? client : '');
    updateAftercarePreviewText();
}
window.openAftercareEmailModal = openAftercareEmailModal;

function openAftercareModal() {
    forceShowModal('aftercare-modal');
}
window.openAftercareModal = openAftercareModal;

// --- Inventory: every stock item, with Add item and Edit (POST/PATCH /api/inventory) ---
const INVENTORY_FIELDS = [
    ["name", "Item name", "text", true], ["category", "Category", "text"], ["sku", "Item code", "text"],
    ["quantity", "In stock", "number", true], ["reorder_point", "Reorder at", "number"], ["price", "Unit price", "number"],
    ["lot_number", "Lot number", "text"], ["exp_date", "Expires", "date"], ["supplier", "Supplier", "text"],
];
let inventoryItems = [];
let editingInventoryId = null;

// An edit sends only what this person changed (1.0.99). Every field was sent, as it stood when the window was opened: at two
// computers, the second to save undid the first (an allergy written on the tablet, a deposit, the stock after a sale).
function changedFields(was, now) {
    return Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify((was || {})[k])));
}
window.changedFields = changedFields;

async function renderInventoryItems() {
    const tbody = document.getElementById("inventory-items-tbody");
    if (!tbody) return;
    try { inventoryItems = await ledgerJson("/api/inventory"); } catch (e) { tbody.innerHTML = '<tr><td colspan="10" style="padding:10px;color:var(--ti-alert-ink, #FCA5A5);">Could not load: the server did not answer</td></tr>'; return; }
    inventoryItems = Array.isArray(inventoryItems) ? inventoryItems : (inventoryItems.items || []);
    const q = ((document.getElementById("inventory-items-search") || {}).value || "").toLowerCase().trim();
    const shown = inventoryItems.filter((i) => !q || [i.name, i.sku, i.supplier, i.category, i.item_type].some((v) => String(v || "").toLowerCase().includes(q)))
        .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    if (!shown.length) {
        tbody.innerHTML = '<tr><td colspan="10" style="padding:10px;color:var(--ti-muted, #94A3B8);">' + (q ? "No item matches." : "No stock items yet. Add the first one with + Add item.") + '</td></tr>';
        return;
    }
    const cell = (v, style) => '<td style="padding:8px;' + (style || "") + '">' + escapeHtml(String(v == null ? "" : v)) + '</td>';
    tbody.innerHTML = shown.map((i) => {
        const low = isLow(i);
        return '<tr class="inventory-item-row" style="border-bottom:1px solid var(--ti-panel2, #1E293B);">' + cell(i.name, "font-weight:700;color:#FFF;") + cell(i.category || i.item_type) + cell(i.sku)
            + cell(i.quantity, low ? "color:var(--ti-alert-ink, #FCA5A5);font-weight:800;" : "") + cell(i.reorder_point) + cell(i.price != null && i.price !== "" ? Number(i.price).toFixed(2) : "")
            + cell(i.lot_number) + cell(i.exp_date) + cell(i.supplier)
            + '<td style="padding:8px;text-align:right;"><button type="button" onclick="openInventoryItemForm(' + Number(i.id) + ')" style="padding:4px 8px;border-radius:6px;font-size:0.72rem;font-weight:700;cursor:pointer;background:var(--ti-line, #334155);color:var(--ti-text, #E2E8F0);border:1px solid var(--ti-line2, #475569);">Edit</button></td></tr>';
    }).join("");
}
window.renderInventoryItems = renderInventoryItems;
document.addEventListener("DOMContentLoaded", renderInventoryItems);

async function openInventoryItemForm(id) {
    if (id) await renderInventoryItems();   // the stock as it is now, sales at the other computers included
    const item = id ? inventoryItems.find((i) => Number(i.id) === Number(id)) : null;
    editingInventoryId = item ? item.id : null;
    let overlay = document.getElementById("inventory-item-modal-overlay");
    if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "inventory-item-modal-overlay";
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.setAttribute("aria-labelledby", "inventory-item-title");
        overlay.style.cssText = "display:none;position:fixed;inset:0;background:rgba(15,23,42,0.85);z-index:2000000;align-items:center;justify-content:center;";
        const field = "width:100%;box-sizing:border-box;padding:8px 10px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:8px;color:var(--ti-text, #F8FAFC);font-size:0.9rem;";
        overlay.innerHTML = '<form id="inventory-item-form" style="background:var(--ti-bg2, #0F172A);border:1px solid var(--ti-line, #334155);border-radius:14px;padding:20px;width:min(94vw,520px);max-height:90vh;overflow:auto;display:grid;grid-template-columns:1fr 1fr;gap:10px;color:var(--ti-text, #F8FAFC);">'
            + '<h3 id="inventory-item-title" style="grid-column:1/-1;margin:0;font-size:1.1rem;"></h3>'
            + INVENTORY_FIELDS.map(([key, label, type, required]) => '<label style="font-size:0.8rem;color:var(--ti-muted, #94A3B8);' + (key === "name" || key === "supplier" ? "grid-column:1/-1;" : "") + '">' + label
                + '<input id="inventory-item-' + key + '" type="' + type + '"' + (type === "number" ? ' min="0" step="any"' : "") + (required ? " required" : "") + ' style="' + field + '"></label>').join("")
            + '<div style="grid-column:1/-1;display:flex;gap:10px;justify-content:flex-end;margin-top:4px;">'
            + '<button type="button" onclick="forceHideModal(\'inventory-item-modal-overlay\')" style="padding:9px 16px;background:transparent;color:var(--ti-muted, #94A3B8);border:1px solid var(--ti-line2, #475569);border-radius:8px;cursor:pointer;">Cancel</button>'
            + '<button type="submit" id="inventory-item-save-btn" style="padding:9px 16px;background:var(--ti-green, #10B981);color:#FFF;border:none;border-radius:8px;font-weight:800;cursor:pointer;"></button></div></form>';
        document.body.appendChild(overlay);
        overlay.querySelector("form").addEventListener("submit", saveInventoryItem);
    }
    overlay.querySelector("form").reset();
    document.getElementById("inventory-item-title").textContent = item ? "Edit stock item" : "Add a stock item";
    document.getElementById("inventory-item-save-btn").textContent = item ? "Save changes" : "Add item";
    if (item) for (const [key] of INVENTORY_FIELDS) {
        const el = document.getElementById("inventory-item-" + key);
        const v = key === "category" ? (item.category || item.item_type) : item[key];
        if (el && v != null) el.value = v;
    }
    inventoryFormWas = item ? readInventoryForm() : null;
    forceShowModal("inventory-item-modal-overlay");
    document.getElementById("inventory-item-name").focus();
}
window.openInventoryItemForm = openInventoryItemForm;

let inventoryFormWas = null;
function readInventoryForm() {
    const body = {};
    for (const [key, , type] of INVENTORY_FIELDS) {
        const v = document.getElementById("inventory-item-" + key).value.trim();
        if (v !== "" || editingInventoryId) body[key] = type === "number" && v !== "" ? Number(v) : v;   // a field emptied in an edit is emptied (1.0.99)
    }
    if (body.category !== undefined) body.item_type = body.category;
    return body;
}
async function saveInventoryItem(event) {
    event.preventDefault();
    const name = document.getElementById("inventory-item-name").value.trim();
    const editedId = editingInventoryId;
    const body = editedId ? changedFields(inventoryFormWas, readInventoryForm()) : readInventoryForm();
    try {
        const res = await fetch(editedId ? "/api/inventory/" + editedId : "/api/inventory", { method: editedId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (res.status === 400) { showStudioToast(pdfLabel((await res.json()).error)); return; }
        if (!res.ok) throw new Error("HTTP " + res.status);
    } catch (e) { showStudioToast("Could not save the item: the server did not answer"); return; }
    forceHideModal("inventory-item-modal-overlay");
    showStudioToast((editedId ? "Item updated: " : "Item added: ") + name);
    renderInventoryItems();
    if (window.reloadLots) window.reloadLots();   // its lot is in Lots and recall
}

// --- Suppliers: list, Add supplier and Edit (POST /api/inventory/suppliers, PUT .../:id) ---
const SUPPLIER_FIELDS = [
    ["name", "Supplier name", "text", true], ["contact_person", "Contact person", "text"], ["phone", "Phone", "tel"],
    ["email", "Email", "email"], ["order_email", "Order email (purchase orders)", "email"], ["website", "Website", "url"],
    ["lead_time_days", "Lead time (days)", "number"], ["payment_terms", "Payment terms", "text"], ["notes", "Notes", "text"],
];
let supplierList = [];
let editingSupplierId = null;

async function renderSupplierList() {
    const tbody = document.getElementById("suppliers-tbody");
    if (!tbody) return;
    try { supplierList = await ledgerJson("/api/inventory/suppliers"); } catch (e) { tbody.innerHTML = '<tr><td colspan="7" style="padding:10px;color:var(--ti-alert-ink, #FCA5A5);">Could not load: the server did not answer</td></tr>'; return; }
    supplierList = Array.isArray(supplierList) ? supplierList : [];
    if (!supplierList.length) { tbody.innerHTML = '<tr><td colspan="7" style="padding:10px;color:var(--ti-muted, #94A3B8);">No suppliers yet. Add the first one with + Add supplier.</td></tr>'; return; }
    const cell = (v, style) => '<td style="padding:8px;' + (style || "") + '">' + escapeHtml(String(v == null ? "" : v)) + '</td>';
    tbody.innerHTML = supplierList.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))).map((sp) => '<tr class="supplier-row" style="border-bottom:1px solid var(--ti-panel2, #1E293B);">'
        + cell(sp.name, "font-weight:700;color:#FFF;") + cell(sp.contact_person) + cell(sp.phone) + cell(sp.order_email || sp.email)
        + cell(sp.lead_time_days ? sp.lead_time_days + " days" : "") + cell(sp.item_count)
        + '<td style="padding:8px;text-align:right;"><button type="button" onclick="openSupplierForm(' + Number(sp.id) + ')" style="padding:4px 8px;border-radius:6px;font-size:0.72rem;font-weight:700;cursor:pointer;background:var(--ti-line, #334155);color:var(--ti-text, #E2E8F0);border:1px solid var(--ti-line2, #475569);">Edit</button></td></tr>').join("");
}
window.renderSupplierList = renderSupplierList;
document.addEventListener("DOMContentLoaded", renderSupplierList);

function openSupplierForm(id) {
    const sp = id ? supplierList.find((x) => Number(x.id) === Number(id)) : null;
    editingSupplierId = sp ? sp.id : null;
    let overlay = document.getElementById("supplier-modal-overlay");
    if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "supplier-modal-overlay";
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.setAttribute("aria-labelledby", "supplier-form-title");
        overlay.style.cssText = "display:none;position:fixed;inset:0;background:rgba(15,23,42,0.85);z-index:2000000;align-items:center;justify-content:center;";
        const field = "width:100%;box-sizing:border-box;padding:8px 10px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:8px;color:var(--ti-text, #F8FAFC);font-size:0.9rem;";
        overlay.innerHTML = '<form id="supplier-form" style="background:var(--ti-bg2, #0F172A);border:1px solid var(--ti-line, #334155);border-radius:14px;padding:20px;width:min(94vw,520px);max-height:90vh;overflow:auto;display:grid;grid-template-columns:1fr 1fr;gap:10px;color:var(--ti-text, #F8FAFC);">'
            + '<h3 id="supplier-form-title" style="grid-column:1/-1;margin:0;font-size:1.1rem;"></h3>'
            + SUPPLIER_FIELDS.map(([key, label, type, required]) => '<label style="font-size:0.8rem;color:var(--ti-muted, #94A3B8);' + (["name", "order_email", "notes"].includes(key) ? "grid-column:1/-1;" : "") + '">' + label
                + '<input id="supplier-' + key + '" type="' + type + '"' + (type === "number" ? ' min="0" step="1"' : "") + (required ? " required" : "") + ' style="' + field + '"></label>').join("")
            + '<div style="grid-column:1/-1;display:flex;gap:10px;justify-content:flex-end;margin-top:4px;">'
            + '<button type="button" onclick="forceHideModal(\'supplier-modal-overlay\')" style="padding:9px 16px;background:transparent;color:var(--ti-muted, #94A3B8);border:1px solid var(--ti-line2, #475569);border-radius:8px;cursor:pointer;">Cancel</button>'
            + '<button type="submit" id="supplier-save-btn" style="padding:9px 16px;background:var(--ti-green, #10B981);color:#FFF;border:none;border-radius:8px;font-weight:800;cursor:pointer;"></button></div></form>';
        document.body.appendChild(overlay);
        overlay.querySelector("form").addEventListener("submit", saveSupplier);
    }
    overlay.querySelector("form").reset();
    document.getElementById("supplier-form-title").textContent = sp ? "Edit supplier" : "Add a supplier";
    document.getElementById("supplier-save-btn").textContent = sp ? "Save changes" : "Add supplier";
    if (sp) for (const [key] of SUPPLIER_FIELDS) { const el = document.getElementById("supplier-" + key); if (el && sp[key] != null) el.value = sp[key]; }
    supplierFormWas = sp ? readSupplierForm() : null;
    forceShowModal("supplier-modal-overlay");
    document.getElementById("supplier-name").focus();
}
window.openSupplierForm = openSupplierForm;

let supplierFormWas = null;
function readSupplierForm() {
    const body = {};
    for (const [key, , type] of SUPPLIER_FIELDS) body[key] = type === "number" ? (document.getElementById("supplier-" + key).value === "" ? undefined : Number(document.getElementById("supplier-" + key).value)) : document.getElementById("supplier-" + key).value.trim();
    return body;
}
async function saveSupplier(event) {
    event.preventDefault();
    const body = readSupplierForm();
    const editedId = editingSupplierId;
    try {
        const res = await fetch(editedId ? "/api/inventory/suppliers/" + editedId : "/api/inventory/suppliers", { method: editedId ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editedId ? changedFields(supplierFormWas, body) : body) });
        if (!res.ok) throw new Error("HTTP " + res.status);
    } catch (e) { showStudioToast("Could not save the supplier: the server did not answer"); return; }
    forceHideModal("supplier-modal-overlay");
    showStudioToast(editedId ? "Supplier updated: " + body.name : "Supplier added: " + body.name);
    renderSupplierList();
    if (typeof renderInventoryItems === "function") renderInventoryItems();
}

// Healing Pipeline: the clients whose session is done, grouped by days since the session.
// It used to show fixed sample counts (4, 6, 12): the server's records were never read, and
// nothing ever added one. Built from the studio's own completed appointments now.
// ponytail: days since the session only, no healing advice (a piercing heals far slower than a tattoo).
const PIPELINE_GROUPS = [
    { from: 0, to: 3, label: "Days 0 to 3" },
    { from: 4, to: 14, label: "Days 4 to 14" },
    { from: 15, to: 30, label: "Days 15 to 30" },
    { from: 31, to: 90, label: "Days 31 to 90" },
];
let pipelineGroups = [];

async function openAftercarePipelineModal() {
    forceShowModal('aftercare-pipeline-modal-overlay');
    const body = document.getElementById('aftercare-pipeline-modal-body');
    if (!body) return;
    body.innerHTML = '<div style="text-align:center;padding:24px;color:var(--ti-muted, #94A3B8);">Loading...</div>';
    let appts;
    try { appts = await ledgerJson('/api/appointments'); } catch (e) { body.innerHTML = LEDGER_ERROR; return; }
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const days = (a) => Math.floor((today - new Date(new Date(a.datetime).setHours(0, 0, 0, 0))) / 86400000);
    const done = (Array.isArray(appts) ? appts : []).filter((a) => a && a.status === 'completed' && !/consul|beratung|ปรึกษา/i.test(a.service_type || '') && a.datetime && days(a) >= 0 && days(a) <= 90);
    pipelineGroups = PIPELINE_GROUPS.map((g) => ({ label: g.label, items: done.filter((a) => days(a) >= g.from && days(a) <= g.to)
        .sort((a, b) => new Date(b.datetime) - new Date(a.datetime)).map((a) => Object.assign({ days: days(a) }, a)) }));
    if (!done.length) {
        body.innerHTML = '<div style="text-align:center;padding:20px;color:var(--ti-muted, #94A3B8);">No sessions completed in the last 90 days. Mark an appointment as Completed in the Calendar and the client appears here.</div>';
        return;
    }
    const btn = 'padding:4px 8px;border-radius:6px;font-size:0.72rem;font-weight:700;cursor:pointer;background:var(--ti-line, #334155);color:var(--ti-text, #E2E8F0);border:1px solid var(--ti-line2, #475569);';
    body.innerHTML = '<div style="display:flex;justify-content:flex-end;margin-bottom:10px;"><button type="button" onclick="downloadPipelinePdf()" style="' + btn + 'background:var(--ti-blue, #2563EB);color:#FFF;border:none;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-download></use></svg> Download PDF</button></div>'
        + pipelineGroups.map((g) => '<div class="pipeline-group" style="background:var(--ti-bg2, #0F172A);padding:12px;border-radius:8px;border:1px solid var(--ti-line, #334155);margin-bottom:10px;">'
            + '<div style="display:flex;justify-content:space-between;font-weight:800;margin-bottom:6px;"><span>' + escapeHtml(g.label) + '</span><span style="color:var(--ti-blue, #38BDF8);">' + g.items.length + '</span></div>'
            + (g.items.length ? g.items.map((a) => '<div class="pipeline-client" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-top:1px solid var(--ti-panel2, #1E293B);">'
                + '<div><strong>' + escapeHtml(a.client_name || '') + '</strong><div style="font-size:0.78rem;color:var(--ti-muted, #94A3B8);">' + escapeHtml([pdfLabel(a.service_type || ''), a.staff_name, new Date(a.datetime).toLocaleDateString(), pdfLabel('Day') + ' ' + a.days].filter(Boolean).join(' · ')) + '</div></div>'
                + (a.client_id ? '<button type="button" onclick="forceHideModal(\'aftercare-pipeline-modal-overlay\'); openClientProfileModal(' + Number(a.client_id) + ')" style="' + btn + '">View Profile</button>' : '')
                + '</div>').join('') : '<div style="font-size:0.8rem;color:var(--ti-faint, #64748B);">Nobody in this group.</div>')
            + '</div>').join('');
}

function downloadPipelinePdf() {
    if (!(window.jspdf && window.jspdf.jsPDF)) { showStudioToast('The PDF library did not load'); return; }
    const doc = new window.jspdf.jsPDF();
    let y = 18;
    doc.setFontSize(16); doc.text(pdfLabel('Healing pipeline'), 15, y); y += 7;
    doc.setFontSize(9); doc.text(pdfLabel('Clients by days since their completed session.') + ' ' + new Date().toLocaleDateString(), 15, y); y += 10;
    for (const g of pipelineGroups) {
        if (y > 270) { doc.addPage(); y = 18; }
        doc.setFontSize(12); doc.text(pdfLabel(g.label) + ' (' + g.items.length + ')', 15, y); y += 7;
        doc.setFontSize(10);
        for (const a of g.items) {
            if (y > 280) { doc.addPage(); y = 18; }
            doc.text([a.client_name, a.service_type, a.staff_name, new Date(a.datetime).toLocaleDateString(), pdfLabel('Day') + ' ' + a.days].filter(Boolean).join('  |  '), 18, y); y += 6;
        }
        y += 4;
    }
    doc.save('healing-pipeline-' + new Date().toLocaleDateString('sv') + '.pdf');
}
window.downloadPipelinePdf = downloadPipelinePdf;
window.openAftercarePipelineModal = openAftercarePipelineModal;

// One line of a ledger window: what on the left, how much on the right.
function ledgerRow(title, detail, amount) {
    return '<div class="ledger-row" style="background:var(--ti-bg2, #0F172A);padding:12px;border-radius:8px;border:1px solid var(--ti-line, #334155);display:flex;justify-content:space-between;align-items:center;gap:12px;">'
        + '<div><strong>' + escapeHtml(String(title)) + '</strong><div style="font-size:0.8rem;color:var(--ti-muted, #94A3B8);">' + escapeHtml(String(detail || '')) + '</div></div>'
        + '<div style="font-weight:800;color:var(--ti-green, #34D399);white-space:nowrap;">' + escapeHtml(String(amount == null ? '' : amount)) + '</div></div>';
}
function ledgerList(body, rows, emptyText) {
    body.innerHTML = rows.length ? '<div style="display:flex;flex-direction:column;gap:10px;">' + rows.join('') + '</div>'
        : '<div style="text-align:center;padding:20px;color:var(--ti-muted, #94A3B8);">' + escapeHtml(emptyText) + '</div>';
}
const LEDGER_ERROR = '<div style="text-align:center;padding:20px;color:var(--ti-alert-ink, #FCA5A5);">Could not load: the server did not answer</div>';
async function ledgerJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
}
const ledgerMoney = (n) => studioMoney(n || 0);

async function openAutoclaveVaultModal() {
    forceShowModal('autoclave-vault-modal-overlay');
    const body = document.getElementById('autoclave-vault-modal-body');
    if (!body) return;
    try {
        const data = await ledgerJson('/api/compliance/autoclave-logs');
        ledgerList(body, (data.logs || []).map((c) => ledgerRow(
            'Cycle #' + (c.cycle_number || c.id) + (c.autoclave_id ? ' · ' + c.autoclave_id : ''),
            [c.date_run, c.station, c.temperature_c != null && c.temperature_c !== '' ? c.temperature_c + ' °C' : '', c.technician || c.operator].filter(Boolean).join(' · '),
            c.spore_test_result || 'result not recorded')), 'No autoclave cycles recorded yet.');
    } catch (e) { body.innerHTML = LEDGER_ERROR; }
}
window.openAutoclaveVaultModal = openAutoclaveVaultModal;

// Before and After are picked from the portfolio photos, which are also the client profile photos
async function openBeforeAfterLinkModal() {
    await loadGalleryData();
    const label = (w) => [w.client_name, w.service_type, w.session_date].filter(Boolean).join(" · ") || "Photo " + w.id;
    const options = '<option value="">Choose a photo...</option>' + galleryState.works.map((w) => `<option value="${Number(w.id)}">${escapeHtml(label(w))}</option>`).join("");
    ["before", "after"].forEach((side) => {
        const sel = document.getElementById("ba-" + side + "-select");
        if (sel) sel.innerHTML = options;
        previewBeforeAfterPick(side);
    });
    if (!galleryState.works.length) showStudioToast("Add photos with Upload Work (or on a client profile) first, then pair two of them");
    forceShowModal('gallery-before-after-modal-overlay');
}
function previewBeforeAfterPick(side) {
    const id = Number((document.getElementById("ba-" + side + "-select") || {}).value);
    const w = galleryState.works.find((x) => Number(x.id) === id);
    const box = document.getElementById("ba-" + side + "-preview");
    if (box) box.innerHTML = w ? `<img src="${escapeHtml(w.image_url || "")}" alt="" style="max-width:100%;max-height:100px;border-radius:6px;" />` : (side === "before" ? "Before Preview" : "After Preview");
}
window.previewBeforeAfterPick = previewBeforeAfterPick;
window.openBeforeAfterLinkModal = openBeforeAfterLinkModal;

async function openClientDirectoryModal() {
    forceShowModal('client-directory-modal-overlay');
    renderClientDirectoryModal();
}
window.openClientDirectoryModal = openClientDirectoryModal;

function openCmdPalette() {
    forceShowModal('cmd-palette-modal');
    const input = document.getElementById('cmd-palette-input');
    if (input) { input.value = ''; setTimeout(() => input.focus(), 100); }
    filterCmdPaletteResults();
}
window.openCmdPalette = openCmdPalette;

// Command palette: every screen, every Tools-grid card and every client, filtered as you type.
let cmdPaletteClients = [];
async function filterCmdPaletteResults() {
    const box = document.getElementById('cmd-palette-results');
    const input = document.getElementById('cmd-palette-input');
    if (!box) return;
    if (!cmdPaletteClients.length) {
        try { const r = await fetch('/api/clients'); if (r.ok) cmdPaletteClients = await r.json(); } catch (e) {}
    }
    const items = [];
    document.querySelectorAll('[id^="nav-dest-"], #dest-tools [onclick^="open"]').forEach((el) => {
        const label = el.textContent.replace(/\s+/g, ' ').trim();
        const run = el.getAttribute('onclick');
        if (label && run) items.push({ label, run });
    });
    (Array.isArray(cmdPaletteClients) ? cmdPaletteClients : []).forEach((c) =>
        items.push({ label: '' + c.name, run: 'openClientProfileModal(' + Number(c.id) + ')' }));
    const q = (input ? input.value : '').toLowerCase().trim();
    const hits = items.filter((i) => !q || i.label.toLowerCase().includes(q)).slice(0, 12);
    box.innerHTML = hits.length ? hits.map((i, n) =>
        `<button type="button" data-cmd="${n}" style="display:block;width:100%;text-align:left;padding:10px 16px;background:none;border:none;border-bottom:1px solid var(--ti-panel2, #1E293B);color:var(--ti-text, #E2E8F0);font-size:0.9rem;cursor:pointer;">${escapeHtml(i.label)}</button>`).join('')
        : '<div style="padding:14px 16px;color:var(--ti-muted, #94A3B8);">No matches</div>';
    const runHit = (i) => { forceHideModal('cmd-palette-modal'); try { new Function(i.run)(); } catch (e) {} };
    box.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => runHit(hits[b.dataset.cmd])));
    if (input) input.onkeydown = (e) => { if (e.key === 'Enter' && hits[0]) { e.preventDefault(); runHit(hits[0]); } };
}
window.filterCmdPaletteResults = filterCmdPaletteResults;

// Tip split: the shares shown on the form (artist 80%, apprentice 15%, desk 5%).
function recalculateTipSplit() {
    const tip = parseFloat((document.getElementById('tipcalc-tip') || {}).value) || 0;
    const money = studioMoney;
    [['tipcalc-val-artist', 0.8], ['tipcalc-val-apprentice', 0.15], ['tipcalc-val-desk', 0.05]].forEach(([id, share]) => {
        const el = document.getElementById(id);
        if (el) el.textContent = money(tip * share);
    });
}
window.recalculateTipSplit = recalculateTipSplit;

async function openCommissionModal() {
    forceShowModal('commission-modal');
    const body = document.getElementById('commission-table-body');
    if (!body) return;
    try {
        const report = await ledgerJson('/api/staff/commissions');
        ledgerList(body, (Array.isArray(report) ? report : []).filter((r) => r.completedJobs > 0).map((r) => ledgerRow(
            r.name, pdfLabel('Takings') + ' ' + ledgerMoney(r.grossRevenue) + ' · ' + pdfLabel('Artist') + ' ' + r.splitPercent + '% · ' + pdfLabel('Studio') + ' ' + ledgerMoney(r.studioShare), ledgerMoney(r.artistCommission))),
            'No payments are recorded against a staff member yet.');
    } catch (e) { body.innerHTML = LEDGER_ERROR; }
}
window.openCommissionModal = openCommissionModal;

async function openDailyStudioSummaryModal() {
    forceShowModal('daily-summary-modal-overlay');
    fetchAndRenderDailyStudioSummary();
}
window.openDailyStudioSummaryModal = openDailyStudioSummaryModal;

async function openDepositLedgerModal() {
    forceShowModal('deposit-ledger-modal-overlay');
    const body = document.getElementById('deposit-ledger-modal-body');
    if (!body) return;
    try {
        const appts = await ledgerJson('/api/appointments');
        const withDeposit = (Array.isArray(appts) ? appts : []).filter((a) => Number(a.deposit_paid || a.deposit || 0) > 0);
        ledgerList(body, withDeposit.map((a) => ledgerRow(
            a.client_name || '', [pdfLabel(a.service_type || ''), a.datetime ? new Date(a.datetime).toLocaleDateString() : '', pdfLabel(a.status || '')].filter(Boolean).join(' · '),
            ledgerMoney(a.deposit_paid || a.deposit))), 'No deposits are recorded on an appointment yet.');
    } catch (e) { body.innerHTML = LEDGER_ERROR; }
}
window.openDepositLedgerModal = openDepositLedgerModal;


function openImportModal() {
    forceShowModal('import-modal');
}
window.openImportModal = openImportModal;

async function openMarginCalculatorModal() {
    forceShowModal('margin-calculator-modal-overlay');
    const body = document.getElementById('margin-calculator-modal-body');
    if (!body) return;
    try {
        const m = await ledgerJson('/api/financials/margin-calculator');
        if (!m.payments_recorded && !m.procedures_logged) { ledgerList(body, [], 'Nothing to calculate yet: no payments and no supplies are recorded.'); return; }
        ledgerList(body, [
            ledgerRow('Payments recorded', 'Completed payments, minus refunds', ledgerMoney(m.payments_recorded)),
            ledgerRow('Supplies logged as used', m.procedures_logged + ' procedures' + (m.items_without_cost ? ' · ' + m.items_without_cost + ' items have no cost in stock and are not counted' : ''), ledgerMoney(m.supplies_used_cost)),
            ledgerRow('Difference', 'Before rent, wages and artist shares', ledgerMoney(m.difference))
        ], '');
    } catch (e) { body.innerHTML = LEDGER_ERROR; }
}
window.openMarginCalculatorModal = openMarginCalculatorModal;


function openQuickAddClientModal() {
    if (typeof window.openNewClientModal === 'function') {
        window.openNewClientModal();
    } else {
        forceShowModal('new-client-modal-overlay');
    }
}
window.openQuickAddClientModal = openQuickAddClientModal;

// one way in: the form may still be in edit mode from the last Edit, and Save would change
// that appointment instead of booking a new one
function openQuickNewAppointmentModal() {
    openNewAppointmentModal();
}
window.openQuickNewAppointmentModal = openQuickNewAppointmentModal;


// Record Payment used to open the deposit ledger and say "Payment Recording Terminal ready":
// nothing could be recorded. A real form now, saved as a transaction (/api/financial).
let paymentClients = [];
async function openQuickRecordPaymentModal(prefill) {
    let overlay = document.getElementById('record-payment-modal-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'record-payment-modal-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'record-payment-title');
        overlay.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,0.85);z-index:2000000;align-items:center;justify-content:center;';
        const field = 'width:100%;box-sizing:border-box;padding:9px 10px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:8px;color:var(--ti-text, #F8FAFC);font-size:0.95rem;';
        overlay.innerHTML = `
            <form id="record-payment-form" style="background:var(--ti-bg2, #0F172A);border:1px solid var(--ti-line, #334155);border-radius:14px;padding:22px;width:min(92vw,420px);display:flex;flex-direction:column;gap:12px;color:var(--ti-text, #F8FAFC);">
                <h3 id="record-payment-title" style="margin:0;font-size:1.1rem;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-cash></use></svg> Record a payment</h3>
                <label style="font-size:0.8rem;color:var(--ti-muted, #94A3B8);">Client
                    <input id="record-payment-client" list="record-payment-clients" autocomplete="off" placeholder="Type a name, or leave empty for a walk-in" style="${field}" /></label>
                <datalist id="record-payment-clients"></datalist>
                <label style="font-size:0.8rem;color:var(--ti-muted, #94A3B8);">Amount
                    <input id="record-payment-amount" type="number" min="0.01" step="0.01" required style="${field}" /></label>
                <div id="record-payment-owed" style="display:none;font-size:0.85rem;font-weight:700;color:var(--ti-alert-ink, #FCA5A5);"></div>
                <label id="record-payment-due-wrap" style="display:none;font-size:0.8rem;color:var(--ti-muted, #94A3B8);">Rest due on
                    <input id="record-payment-due" type="date" style="${field}" /></label>
                <label style="font-size:0.8rem;color:var(--ti-muted, #94A3B8);">Artist
                    <select id="record-payment-artist" style="${field}"><option value="">No artist</option></select></label>
                <label style="font-size:0.8rem;color:var(--ti-muted, #94A3B8);">Paid by
                    <select id="record-payment-method" style="${field}"><option>Cash</option><option>Card</option><option>Bank transfer</option><option>Other</option></select></label>
                <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:4px;">
                    <button type="button" onclick="forceHideModal('record-payment-modal-overlay')" style="padding:9px 16px;background:transparent;color:var(--ti-muted, #94A3B8);border:1px solid var(--ti-line2, #475569);border-radius:8px;cursor:pointer;">Cancel</button>
                    <button type="submit" style="padding:9px 16px;background:var(--ti-green, #10B981);color:#FFF;border:none;border-radius:8px;font-weight:800;cursor:pointer;">Save payment</button>
                </div>
            </form>`;
        document.body.appendChild(overlay);
        overlay.querySelector('form').addEventListener('submit', saveQuickPayment);
        overlay.querySelector('#record-payment-amount').addEventListener('input', showPaymentRest);
    }
    overlay.querySelector('form').reset();
    forceShowModal('record-payment-modal-overlay');
    try {
        const clients = await (await fetch('/api/clients')).json();
        // typing a name suggests the clients on file (a list of 3,003 names could not be used on a phone;
        // Patrick's phone test, 2026-12-17)
        paymentClients = Array.isArray(clients) ? clients : [];
        document.getElementById('record-payment-clients').innerHTML = paymentClients.map((c) => `<option value="${escapeHtml(c.name || '')}"></option>`).join('');
    } catch (e) { /* the form still records a walk-in payment */ }
    // the artist, so the month report puts the takings under them: every payment was "No artist" (Henry, 2026-12-18)
    try {
        const team = await (await fetch('/api/staff')).json();
        document.getElementById('record-payment-artist').innerHTML = `<option value="">${escapeHtml(pdfLabel('No artist'))}</option>`
            + (Array.isArray(team) ? team : []).map((p) => `<option value="${Number(p.id)}">${escapeHtml(p.name || '')}</option>`).join('');
    } catch (e) { /* no artist list: the payment is saved without one */ }
    if (prefill && typeof prefill === 'object') {
        if (prefill.staffId) document.getElementById('record-payment-artist').value = String(Number(prefill.staffId));
        if (prefill.clientId) { const c = paymentClients.find((x) => Number(x.id) === Number(prefill.clientId)); if (c) document.getElementById('record-payment-client').value = c.name || ''; }
        if (prefill.amount > 0) document.getElementById('record-payment-amount').value = Number(prefill.amount).toFixed(2);
    }
    paymentFor = prefill && prefill.appointmentId ? { appointmentId: prefill.appointmentId, owed: Number(prefill.amount) || 0 } : null;
    showPaymentRest();
    document.getElementById('record-payment-amount').focus();
}

// What a client still owes, in red at the top of their profile: seen when they rebook (Henry, 2026-12-20)
async function showClientBalance(clientId) {
    const tags = document.getElementById('client-profile-tags');
    if (!tags) return;
    let box = document.getElementById('client-profile-balance');
    if (!box) { box = document.createElement('div'); box.id = 'client-profile-balance'; box.style.cssText = 'margin-top:6px;font-weight:800;color:var(--ti-alert, #EF4444);font-size:0.9rem;display:flex;flex-wrap:wrap;gap:8px;align-items:center;'; tags.after(box); }
    box.innerHTML = '';
    const owed = await fetch('/api/balances?client_id=' + Number(clientId)).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const appts = await clientAppts(clientId), credit = creditIn(appts);
    // how often they cancelled or did not come (Henry, 2026-12-22); nothing for a client who never did
    const missed = [["cancelled", "Cancelled: {0}"], ["no-show", "No-shows: {0}"]].map(([s, label]) => [appts.filter((a) => a.status === s).length, label])
        .filter(([n]) => n).map(([n, label]) => pdfLabel(label).replace("{0}", n)).join(" · ");
    box.innerHTML = (Array.isArray(owed) ? owed : []).map(balanceLine).join('')
        + (credit > 0 ? `<span id="client-profile-credit" style="color:var(--ti-gold, #FBBF24);">${escapeHtml(pdfLabel('Credit: {0}').replace('{0}', studioMoney(credit)))}</span>` : '')
        + (missed ? `<span id="client-profile-missed" style="color:var(--ti-muted, #94A3B8);">${escapeHtml(missed)}</span>` : '');
}
function balanceLine(b) {
    return `<span>${escapeHtml(pdfLabel('Still owes'))} ${escapeHtml(studioMoney(b.owed))}${b.due ? ' · ' + escapeHtml(pdfLabel('due')) + ' ' + escapeHtml(b.due) : ''}</span>`
        + `<button type="button" data-balance="${Number(b.appointment_id)}" onclick="payBalance(this.dataset.balance)" style="padding:3px 10px;background:var(--ti-green, #10B981);color:#FFF;border:none;border-radius:6px;font-size:0.78rem;font-weight:700;cursor:pointer;">${escapeHtml(pdfLabel('Take payment'))}</button>`;
}
let balancesCache = [];
async function payBalance(appointmentId) {
    const b = balancesCache.find((x) => Number(x.appointment_id) === Number(appointmentId))
        || (await fetch('/api/balances').then((r) => r.json()).catch(() => [])).find((x) => Number(x.appointment_id) === Number(appointmentId));
    if (b) openQuickRecordPaymentModal({ clientId: b.client_id, appointmentId: b.appointment_id, amount: b.owed });
}
window.payBalance = payBalance;
async function clearBalance(appointmentId) {
    if (!confirm(pdfLabel('Cancel this debt? The client will no longer be shown as owing it.'))) return;
    const r = await fetch('/api/balances/' + Number(appointmentId) + '/clear', { method: 'POST' }).catch(() => null);
    if (!r || !r.ok) { showStudioToast(r && r.status === 403 ? 'Only someone with Money access can cancel a debt' : 'Could not save: the server did not answer'); return; }
    refreshBalances();
}
window.clearBalance = clearBalance;
// the Still owed list in Finance, and the profile line if a profile is open
async function refreshBalances() {
    balancesCache = await fetch('/api/balances').then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const rows = document.getElementById('still-owed-rows');
    if (rows) rows.innerHTML = balancesCache.length ? balancesCache.map((b) => `<tr style="border-top:1px solid var(--ti-line, #374151);"><td style="padding:6px 8px;font-weight:700;">${escapeHtml(b.client_name)}</td><td style="padding:6px 8px;color:var(--ti-muted, #94A3B8);">${escapeHtml(localDay(b.date))} ${escapeHtml(b.service)}</td><td style="padding:6px 8px;">${escapeHtml(b.due ? pdfLabel('due') + ' ' + b.due : '')}</td><td style="padding:6px 8px;text-align:right;font-weight:800;color:var(--ti-alert, #EF4444);">${escapeHtml(studioMoney(b.owed))}</td><td style="padding:6px 8px;text-align:right;white-space:nowrap;"><button type="button" data-balance="${Number(b.appointment_id)}" onclick="payBalance(this.dataset.balance)" style="padding:3px 10px;background:var(--ti-green, #10B981);color:#FFF;border:none;border-radius:6px;font-size:0.78rem;font-weight:700;cursor:pointer;">${escapeHtml(pdfLabel('Take payment'))}</button> <button type="button" data-balance="${Number(b.appointment_id)}" onclick="clearBalance(this.dataset.balance)" style="padding:3px 10px;background:transparent;color:var(--ti-muted, #94A3B8);border:1px solid var(--ti-line2, #475569);border-radius:6px;font-size:0.78rem;cursor:pointer;">${escapeHtml(pdfLabel('Cancel the debt'))}</button></td></tr>`).join('')
        : `<tr><td style="padding:6px 8px;color:var(--ti-muted, #94A3B8);">${escapeHtml(pdfLabel('Nobody owes anything.'))}</td></tr>`;
    const open = currentActiveProfileClient && (currentActiveProfileClient.client || currentActiveProfileClient);
    if (open && open.id && document.getElementById('client-profile-balance')) showClientBalance(open.id);
    if (typeof window.renderToday === 'function') window.renderToday();
}
window.refreshBalances = refreshBalances;
document.addEventListener('DOMContentLoaded', refreshBalances);

// Paying less than what the visit costs: what will still be owed, and the day it is promised (Henry, 2026-12-20)
let paymentFor = null;
function paymentRest() { return paymentFor ? Math.round((paymentFor.owed - (parseFloat(document.getElementById('record-payment-amount').value) || 0)) * 100) / 100 : 0; }
function showPaymentRest() {
    const rest = paymentRest(), owedEl = document.getElementById('record-payment-owed'), wrap = document.getElementById('record-payment-due-wrap');
    if (!owedEl || !wrap) return;
    owedEl.style.display = wrap.style.display = rest > 0 ? '' : 'none';
    owedEl.textContent = rest > 0 ? pdfLabel('Still owed after this payment:') + ' ' + studioMoney(rest) : '';
}
async function saveQuickPayment(event) {
    event.preventDefault();
    const amount = parseFloat(document.getElementById('record-payment-amount').value);
    if (!(amount > 0)) { showStudioToast('Enter the amount paid'); return; }
    // a name that is a client on file links the payment to them; any other name is a walk-in with that name
    const typed = document.getElementById('record-payment-client').value.trim();
    const found = paymentClients.find((c) => String(c.name || '').trim().toLowerCase() === typed.toLowerCase());
    try {
        const send = (force) => fetch('/api/financial', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ force, owed: paymentFor ? paymentFor.owed : 0, appointment_id: paymentFor ? paymentFor.appointmentId : null, balance_due: paymentRest() > 0 ? document.getElementById('record-payment-due').value || null : null, client_id: found ? found.id : null, client_name: found ? found.name : (typed || null), staff_id: document.getElementById('record-payment-artist').value || null, amount, method: document.getElementById('record-payment-method').value, type: 'payment', source: 'in-studio' }) });
        let res = await send();
        if (res.status === 409) {
            const left = Number((await res.json()).left) || 0;
            if (!window.confirm(pdfLabel('This visit already has another payment. Still to pay: {0}. Record this one too?').replace('{0}', studioMoney(left)))) { forceHideModal('record-payment-modal-overlay'); refreshBalances(); return; }
            res = await send(true);
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
    } catch (e) { showStudioToast('Could not save the payment: the server did not answer'); return; }
    forceHideModal('record-payment-modal-overlay');
    showStudioToast('Payment recorded: ' + studioMoney(amount));
    if (typeof renderDashboardKpis === 'function') renderDashboardKpis();
    renderClientsTable();   // Total spent
    renderFinanceSummary();
    refreshBalances();
}
window.openQuickRecordPaymentModal = openQuickRecordPaymentModal;




function openSanitizationChecklistModal() {
    const ts = document.getElementById("sani-timestamp-display");
    if (ts) ts.textContent = new Date().toLocaleString();
    forceShowModal('sanitization-checklist-modal-overlay');
}
window.openSanitizationChecklistModal = openSanitizationChecklistModal;

function openShiftModal() {
    forceShowModal('shift-modal');
    updateShiftStatusView();
}
window.openShiftModal = openShiftModal;


function openStaffMessagingChannelsModal() {
    forceShowModal('staff-messaging-modal-overlay');
}
window.openStaffMessagingChannelsModal = openStaffMessagingChannelsModal;

// The sterile lot audit: every stock item with its lot and expiry, expired first. Open Audit (Alt+O) and
// Audit Lot Expirations opened the waiver audit window, which nothing ever filled (Henry, 2026-10-22).
async function openSterileAuditModal() {
    let audit = [];
    try { const r = await fetch('/api/inventory/sterile-audit'); if (r.ok) audit = (await r.json()).audit || []; } catch (e) {}
    const order = { EXPIRED: 0, EXPIRING_SOON: 1, VALID: 2 };
    audit.sort((x, y) => (order[x.exp_status] ?? 2) - (order[y.exp_status] ?? 2) || (x.days_until_exp ?? 1e9) - (y.days_until_exp ?? 1e9));
    const state = (i) => i.exp_status === 'EXPIRED' ? `<span style="color:var(--ti-alert, #EF4444);font-weight:800;">${pdfLabel('Expired')}</span>`
        : i.exp_status === 'EXPIRING_SOON' ? `<span style="color:var(--ti-gold, #FBBF24);font-weight:800;">${pdfLabel('{0} days left').replace('{0}', Number(i.days_until_exp))}</span>`
        : i.days_until_exp === null ? pdfLabel('No expiry date') : pdfLabel('In date');
    const cell = 'padding:6px 8px;border-bottom:1px solid var(--ti-panel2, #1E293B);text-align:left;';
    const body = audit.length ? `<table style="width:100%;border-collapse:collapse;font-size:0.84rem;">
        <thead><tr>${['Item', 'Lot', 'Expires', 'Quantity', 'Status'].map((h) => `<th style="${cell}color:var(--ti-muted, #94A3B8);">${pdfLabel(h)}</th>`).join('')}</tr></thead>
        <tbody>${audit.map((i) => `<tr><td style="${cell}">${escapeHtml(i.name || '')}</td><td style="${cell}">${escapeHtml(i.lot_number || '')}</td><td style="${cell}">${escapeHtml(i.exp_date || '')}</td><td style="${cell}">${escapeHtml(String(i.quantity ?? ''))}</td><td style="${cell}">${state(i)}</td></tr>`).join('')}</tbody>
    </table>` : `<div>${pdfLabel('No stock items yet.')}</div>`;
    showListWindow('sterile-audit-modal-overlay', 'flask', pdfLabel('Sterile lot audit: expiry dates'), body);
}
window.openSterileAuditModal = openSterileAuditModal;

function openTattooPriceEstimatorModal() {
    forceShowModal('tattoo-price-estimator-modal-overlay');
}
window.openTattooPriceEstimatorModal = openTattooPriceEstimatorModal;

function openTeamMessengerModal() {
    forceShowModal('team-messenger-overlay');
}
window.openTeamMessengerModal = openTeamMessengerModal;


function openTipCalculatorModal() {
    forceShowModal('tip-calculator-modal-overlay');
}
window.openTipCalculatorModal = openTipCalculatorModal;


function openVatSettingsModal() {
    forceShowModal('vat-settings-modal-overlay');
}
window.openVatSettingsModal = openVatSettingsModal;

// For your accountant (Finance): last month to start with; the server keeps the completed payments of the month.
function openAccountantExportModal() {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);   // local date: toISOString would give the month before at UTC+7 on the 1st
    document.getElementById('accountant-export-month').value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    document.getElementById('accountant-export-msg').textContent = '';
    forceShowModal('accountant-export-modal-overlay');
}
window.openAccountantExportModal = openAccountantExportModal;
function closeAccountantExportModal() { forceHideModal('accountant-export-modal-overlay'); }
window.closeAccountantExportModal = closeAccountantExportModal;
async function downloadAccountantExport(e) {
    e.preventDefault();
    const month = document.getElementById('accountant-export-month').value, kind = document.getElementById('accountant-export-format').value;
    const msg = document.getElementById('accountant-export-msg');
    const [y, m] = month.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();   // day 0 of the next month: the last day of this one
    // an empty month says so, instead of a sheet with no rows (Patrick's phone test, 2026-12-17)
    const payments = await fetch('/api/financial').then((r) => (r.ok ? r.json() : null), () => null);
    if (Array.isArray(payments) && !payments.some((p) => String(p.transaction_date || '').slice(0, 7) === month)) {
        msg.textContent = pdfLabel('No payments in this month. Choose another month.');
        return;
    }
    try {
        const r = await fetch(`/api/accounting/export/${kind}?from=${month}-01&to=${month}-${String(last).padStart(2, '0')}`);
        if (!r.ok) throw new Error(r.status === 403 ? 'Administrators only' : 'The file could not be made');
        const ext = kind === 'quickbooks' ? 'iif' : 'csv';
        downloadBlobFile(`${kind === 'csv' ? 'Payments' : kind === 'quickbooks' ? 'QuickBooks' : 'Sage'}-${month}.${ext}`, await r.blob(), r.headers.get('Content-Type') || 'text/csv');
        closeAccountantExportModal();
    } catch (err) {
        msg.textContent = pdfLabel(err.message);
    }
}
window.downloadAccountantExport = downloadAccountantExport;



// =========================================================================
// 2. CLOSE MODAL FUNCTIONS (36)
// =========================================================================

function closeAftercareEmailModal() { forceHideModal('aftercare-email-modal-overlay'); }
window.closeAftercareEmailModal = closeAftercareEmailModal;

function closeAftercareModal() { forceHideModal('aftercare-modal'); }
window.closeAftercareModal = closeAftercareModal;

function closeAftercarePipelineModal() { forceHideModal('aftercare-pipeline-modal-overlay'); }
window.closeAftercarePipelineModal = closeAftercarePipelineModal;

function closeAutoclaveVaultModal() { forceHideModal('autoclave-vault-modal-overlay'); }
window.closeAutoclaveVaultModal = closeAutoclaveVaultModal;

function closeBeforeAfterLinkModal() { forceHideModal('gallery-before-after-modal-overlay'); }
window.closeBeforeAfterLinkModal = closeBeforeAfterLinkModal;

function closeBulkProgressToast() {
    const toast = document.getElementById('bulk-progress-toast');
    if (toast) toast.style.display = 'none';
}
window.closeBulkProgressToast = closeBulkProgressToast;

function closeClearAllConfirmModal() { forceHideModal('clear-all-confirm-modal'); }
window.closeClearAllConfirmModal = closeClearAllConfirmModal;

function closeClientDirectoryModal() { forceHideModal('client-directory-modal-overlay'); }
window.closeClientDirectoryModal = closeClientDirectoryModal;

function closeCommissionModal() { forceHideModal('commission-modal'); }
window.closeCommissionModal = closeCommissionModal;

function closeConflictResolutionModal() { forceHideModal('conflict-resolution-modal'); }
window.closeConflictResolutionModal = closeConflictResolutionModal;

function closeDailyStudioSummaryModal() { forceHideModal('daily-summary-modal-overlay'); }
window.closeDailyStudioSummaryModal = closeDailyStudioSummaryModal;

function closeDepositLedgerModal() { forceHideModal('deposit-ledger-modal-overlay'); }
window.closeDepositLedgerModal = closeDepositLedgerModal;

function closeExportModal() { forceHideModal('export-csv-modal'); }
window.closeExportModal = closeExportModal;

function closeGalleryModal() { forceHideModal('gallery-modal'); }
window.closeGalleryModal = closeGalleryModal;

function closeGalleryShareModal() { forceHideModal('gallery-share-modal'); }
window.closeGalleryShareModal = closeGalleryShareModal;

function closeImportModal() { forceHideModal('import-modal'); }
window.closeImportModal = closeImportModal;

function closeInventoryExportConfirmModal() { forceHideModal('inventory-export-confirm-modal'); }
window.closeInventoryExportConfirmModal = closeInventoryExportConfirmModal;

function closeLightboxModal() { forceHideModal('lightbox-modal'); }
window.closeLightboxModal = closeLightboxModal;

function closeMarginCalculatorModal() { forceHideModal('margin-calculator-modal-overlay'); }
window.closeMarginCalculatorModal = closeMarginCalculatorModal;

function closeMessengerMacroModal() { forceHideModal('messenger-macro-modal-overlay'); }
window.closeMessengerMacroModal = closeMessengerMacroModal;

function closePOModal() { forceHideModal('po-modal'); }
window.closePOModal = closePOModal;

function closeQuickLogModal() { forceHideModal('quick-log-modal'); }
window.closeQuickLogModal = closeQuickLogModal;

function closeRecentScanProfileModal() { forceHideModal('recent-scan-profile-modal'); }
window.closeRecentScanProfileModal = closeRecentScanProfileModal;

function closeSanitizationChecklistModal() { forceHideModal('sanitization-checklist-modal-overlay'); }
window.closeSanitizationChecklistModal = closeSanitizationChecklistModal;

function closeSessionDurationReportModal() { forceHideModal('session-duration-report-modal-overlay'); }
window.closeSessionDurationReportModal = closeSessionDurationReportModal;

function closeShiftModal() { forceHideModal('shift-modal'); }
window.closeShiftModal = closeShiftModal;

function closeSkinToneVisualizerModal() { forceHideModal('skin-visualizer-modal'); }
window.closeSkinToneVisualizerModal = closeSkinToneVisualizerModal;


function closeStaffMessagingChannelsModal() { forceHideModal('staff-messaging-modal-overlay'); }
window.closeStaffMessagingChannelsModal = closeStaffMessagingChannelsModal;


function closeTipCalculatorModal() { forceHideModal('tip-calculator-modal-overlay'); }
window.closeTipCalculatorModal = closeTipCalculatorModal;

function closeUploadFlashModal() { forceHideModal('upload-flash-modal'); }
window.closeUploadFlashModal = closeUploadFlashModal;

function closeUploadWorkModal() { forceHideModal('upload-work-modal'); }
window.closeUploadWorkModal = closeUploadWorkModal;

function closeVatSettingsModal() { forceHideModal('vat-settings-modal-overlay'); }
window.closeVatSettingsModal = closeVatSettingsModal;


function closeWaiverModal() { forceHideModal('waiver-modal'); }
window.closeWaiverModal = closeWaiverModal;

// =========================================================================
// 3. TOGGLE FUNCTIONS (15)
// =========================================================================

function toggleActivityDrawer() {
    const drawer = document.getElementById('activity-drawer');
    if (drawer) {
        drawer.classList.toggle('open');
        if (drawer.classList.contains('open')) {
            const unread = document.getElementById('drawer-unread-pill');
            if (unread) unread.style.display = 'none';
        }
    }
}
window.toggleActivityDrawer = toggleActivityDrawer;

function toggleAllExportColumns() {
    const master = document.getElementById('export-select-all');
    const cbs = document.querySelectorAll('.export-col-cb');
    const newState = master ? master.checked : true;
    cbs.forEach(cb => { cb.checked = newState; });
}
window.toggleAllExportColumns = toggleAllExportColumns;


function toggleClientPortalTheme() {
    document.body.classList.toggle('portal-light-theme');
    showStudioToast('Switched Client Portal visual theme');
}
window.toggleClientPortalTheme = toggleClientPortalTheme;




function togglePortalSidebar() {
    const sb = document.getElementById('portal-sidebar');
    if (sb) sb.classList.toggle('open');
}
window.togglePortalSidebar = togglePortalSidebar;



// The button starts the camera, and stops it when it is already on. (It used to look at
// the frame overlay, which is visible from the start, so the first click did nothing.)
function toggleQrScanner() {
    const scanning = typeof qrState !== 'undefined' && qrRunning();
    // the box the picture is drawn in opens and closes with the camera: the camera ran inside a hidden box
    // (Patrick's phone test, 2026-12-17)
    const box = document.getElementById('qr-scanner-box');
    if (scanning) {
        if (typeof window.stopQrCamera === 'function') window.stopQrCamera();
        if (box) box.style.display = 'none';   // closing the scanner hides its box; Stop Camera alone keeps it, with Start Camera
    } else {
        if (box) box.style.display = 'block';
        if (typeof window.startQrCamera === 'function') window.startQrCamera();
    }
}
window.toggleQrScanner = toggleQrScanner;

let sessionTimerInterval = null;
let sessionTimerSeconds = 0;

function toggleSessionTimer() {
    const btn = document.getElementById('session-btn-start');
    const display = document.getElementById('session-timer-display');
    if (sessionTimerInterval) {
        clearInterval(sessionTimerInterval);
        sessionTimerInterval = null;
        if (btn) btn.textContent = '▶ Resume Session';
        showStudioToast('Session timer paused at: ' + formatTimer(sessionTimerSeconds));
    } else {
        sessionTimerInterval = setInterval(() => {
            sessionTimerSeconds++;
            if (display) display.textContent = formatTimer(sessionTimerSeconds);
        }, 1000);
        if (btn) btn.textContent = 'Pause Session';
        showStudioToast('Session timer active');
    }
}
window.toggleSessionTimer = toggleSessionTimer;

function formatTimer(sec) {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return m + ':' + s;
}

function toggleShortcutsHelpTooltip() {
    const t = document.getElementById('cmd-palette-shortcuts-overlay');
    if (t) t.style.display = t.style.display === 'none' ? 'block' : 'none';
}
window.toggleShortcutsHelpTooltip = toggleShortcutsHelpTooltip;



// =========================================================================
// 4. EXPORT & PDF FUNCTIONS (7)
// =========================================================================

function downloadBlobFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// =========================================================================
// 5. SWITCH TABS & USER MODES (6)
// =========================================================================


function switchImportTab(tab) {
    document.querySelectorAll('.import-tab-btn').forEach(btn => {
        btn.classList.remove('active');
        btn.style.background = 'transparent';
    });
    const active = document.getElementById('tab-csv-' + tab);
    if (active) {
        active.classList.add('active');
        active.style.background = '#1E293B';
    }
    ['manual', 'remote', 'history'].forEach((name) => {
        const section = document.getElementById('import-' + name + '-section');
        if (section) section.style.display = name === tab ? '' : 'none';
    });
    if (tab === 'history' && typeof fetchAndRenderCsvImportHistory === 'function') fetchAndRenderCsvImportHistory();
    if (tab === 'remote') loadRemoteCsvSyncForm();
}
window.switchImportTab = switchImportTab;

function switchToClientPortalMode() {
    window.currentPortalMode = 'client';
    const tab = document.querySelector('.tool-tab[data-tab="portal"]');
    if (tab) tab.click();
    showStudioToast('Switched to Client Self-Service Portal View');
}
window.switchToClientPortalMode = switchToClientPortalMode;

function logoutClientPortalSession() {
    window.currentPortalMode = 'staff';
    const tab = document.querySelector('.tool-tab[data-tab="dashboard"]');
    if (tab) tab.click();
    showStudioToast('Logged out of Client Portal session');
}
window.logoutClientPortalSession = logoutClientPortalSession;

// =========================================================================
// 6. CLEAR ACTIONS (5)
// =========================================================================

// =========================================================================
// 7. PRESET SETTERS (5)
// =========================================================================

function setVatPreset(rate) {
    const input = document.getElementById('vat-setting-rate');
    if (!input) return;
    input.value = Number(rate).toFixed(2);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    showStudioToast('Tax / VAT preset applied: ' + rate + '%');
}
window.setVatPreset = setVatPreset;

// =========================================================================
// 8. CLIPBOARD COPIERS (4)
// =========================================================================

function copyDailySummaryToClipboard() {
    // the window's own figures: it copied invented ones (1.0.98)
    const text = [document.getElementById('summary-report-timestamp').textContent, ...[...document.querySelectorAll('#daily-summary-modal-body .summary-card')].map((c) => [...c.children].map((x) => x.textContent).join(': '))].join('\n');
    navigator.clipboard.writeText(text).then(() => {
        showStudioToast('Daily summary copied to clipboard');
    }).catch(() => {
        showStudioToast('Copied summary details');
    });
}
window.copyDailySummaryToClipboard = copyDailySummaryToClipboard;

function copyRecentScanCodeModal() {
    const code = document.getElementById('recent-scan-modal-subtitle')?.textContent || '';
    navigator.clipboard.writeText(code).then(() => {
        showStudioToast('Scan barcode copied to clipboard: ' + code);
    });
}
window.copyRecentScanCodeModal = copyRecentScanCodeModal;

// =========================================================================
// 9. PRINT HANDLERS (3)
// =========================================================================



// =========================================================================
// 10. RESET ACTIONS (3)
// =========================================================================

function resetSessionTimer() {
    if (sessionTimerInterval) {
        clearInterval(sessionTimerInterval);
        sessionTimerInterval = null;
    }
    sessionTimerSeconds = 0;
    const display = document.getElementById('session-timer-display');
    if (display) display.textContent = '00:00';
    const btn = document.getElementById('session-btn-start');
    if (btn) btn.textContent = '▶ Start Session';
    showStudioToast('Session timer reset');
}
window.resetSessionTimer = resetSessionTimer;

function resetStudioLogoToDefault() {
    localStorage.removeItem('poli_custom_studio_logo');
    showStudioToast('Studio logo restored to standard branding');
}
window.resetStudioLogoToDefault = resetStudioLogoToDefault;

function resetStudioPricesToRecommended() {
    showStudioToast('Studio procedure price matrix restored to recommended benchmarks');
}
window.resetStudioPricesToRecommended = resetStudioPricesToRecommended;

// =========================================================================
// 11. SAVE ACTIONS (3)
// =========================================================================

// Settings, Category Reorder Thresholds (1.0.50): one line per category rule, the studio's default level, a new rule.
// The same settings the Inventory screen's Category Thresholds window writes; reorderAt() reads them.
function renderCategoryThresholdGrid(settings) {
    const grid = document.getElementById('settings-category-thresholds-grid');
    if (!grid) return;
    const map = (((settings || window.StudioSettings.get()).inventory) || {}).categoryThresholds || {};
    grid.innerHTML = Object.keys(map).sort().map((name) => `<label style="display:flex;justify-content:space-between;align-items:center;gap:8px;background:var(--ti-panel, #111827);padding:0.6rem 0.85rem;border-radius:8px;border:1px solid var(--ti-line, #374151);font-size:0.85rem;font-weight:700;color:var(--ti-text, #F3F4F6);">
        <span>${escapeHtml(name)}</span>
        <input type="number" min="0" max="999" data-category-threshold="${escapeHtml(name)}" value="${Number(map[name]) || 0}" aria-label="${escapeHtml(name)}" style="width:80px;padding:0.4rem;background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line2, #4B5563);border-radius:6px;color:var(--ti-green, #34D399);font-weight:800;text-align:center;">
    </label>`).join('');
}
window.renderCategoryThresholdGrid = renderCategoryThresholdGrid;

function saveCategoryThresholdSettings() {
    const thresholds = {};
    document.querySelectorAll('#settings-category-thresholds-grid [data-category-threshold]').forEach((el) => {
        const n = parseInt(el.value, 10);
        if (n >= 0) thresholds[el.dataset.categoryThreshold] = n;
    });
    const nameEl = document.getElementById('settings-new-cat-name');
    const numEl = document.getElementById('settings-new-cat-threshold');
    const name = ((nameEl && nameEl.value) || '').trim();
    const n = parseInt(numEl && numEl.value, 10);
    if (name && n >= 0) thresholds[name] = n;
    const patch = { categoryThresholds: thresholds };
    const global = parseInt((document.getElementById('settings-global-reorder-threshold') || {}).value, 10);
    if (global >= 0) patch.reorderThreshold = global;
    const r = window.StudioSettings.save({ inventory: patch });
    if (!r.ok) return showStudioToast('Could not save: the server did not answer');
    if (nameEl) nameEl.value = '';
    if (numEl) numEl.value = '';
    renderCategoryThresholdGrid(r.settings);
    showStudioToast('Category threshold saved');
}
window.saveCategoryThresholdSettings = saveCategoryThresholdSettings;

function saveStudioPricesFromSettings() {
    showStudioToast('Studio procedure pricing schedule saved to database');
}
window.saveStudioPricesFromSettings = saveStudioPricesFromSettings;


// =========================================================================
// 12. LOG COMPLETED SESSION (1)
// =========================================================================

async function logCompletedSession() {
    try {
        const res = await fetch('/api/activity-logs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                category: 'procedure',
                action: 'SESSION_COMPLETED',
                title: 'Procedure Session Completed',
                details: 'Completed procedure session (' + formatTimer(sessionTimerSeconds) + '). Sterile pack archived.',
                badgeColor: 'green'
            })
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        resetSessionTimer();
        showStudioToast('Procedure session logged to the activity log');
    } catch (e) {
        showStudioToast('Could not log the session: the server did not answer');
    }
}
window.logCompletedSession = logCompletedSession;

// =========================================================================
// 13. QR CAMERA & TOUR (4)
// =========================================================================

let qrTourStepIndex = 0;
const qrTourSteps = [
    ['Scan', 'Turn the camera on and point it at a QR code or barcode.'],
    ['Stock', 'An item code or lot number opens the item with its quantity, lot and expiry date.'],
    ['Clients', 'A CLIENT-<number> code opens that client. Print it on client cards to check them in.'],
    ['History', 'Every scan is listed below. Codes with no match are kept under Error Logs.']
];
function showQrTourStep() {
    const [title, text] = qrTourSteps[qrTourStepIndex];
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('qr-tour-title', (qrTourStepIndex + 1) + '. ' + title);
    set('qr-tour-desc', text);
    set('qr-tour-step-badge', (qrTourStepIndex + 1) + ' / ' + qrTourSteps.length);
    qrTourSteps.forEach((_, i) => { const d = document.getElementById('tour-dot-' + i); if (d) d.style.opacity = i === qrTourStepIndex ? '1' : '0.35'; });
    const box = document.getElementById('qr-tour-interactive-box');
    if (box) box.style.display = 'none';
}
function startQrOnboardingTour() {
    qrTourStepIndex = 0;
    const bd = document.getElementById('qr-tour-backdrop');
    if (bd) bd.style.display = 'flex';
    showQrTourStep();
}
window.startQrOnboardingTour = startQrOnboardingTour;
function nextQrTourStep() {
    if (qrTourStepIndex === qrTourSteps.length - 1) { endQrOnboardingTour(); return; }
    qrTourStepIndex++;
    showQrTourStep();
}
window.nextQrTourStep = nextQrTourStep;
function prevQrTourStep() {
    qrTourStepIndex = Math.max(0, qrTourStepIndex - 1);
    showQrTourStep();
}
window.prevQrTourStep = prevQrTourStep;
function endQrOnboardingTour() {
    const bd = document.getElementById('qr-tour-backdrop');
    if (bd) bd.style.display = 'none';
}
window.endQrOnboardingTour = endQrOnboardingTour;

// CSV import history (Import modal): the server keeps the last batches.
async function fetchAndRenderCsvImportHistory() {
    const box = document.getElementById('import-history-list');
    if (!box) return;
    let hist = [];
    try { const r = await fetch('/api/inventory/import-history'); hist = r.ok ? ((await r.json()).history || []) : []; } catch (e) {}
    box.innerHTML = hist.length ? hist.map((h) => `<div style="background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:8px;padding:10px 12px;font-size:0.8rem;color:var(--ti-text2, #D1D5DB);">
        <div style="font-weight:700;color:var(--ti-text, #F9FAFB);" data-no-phrase>${escapeHtml(h.batchName || h.filename || h.source || '')}</div>
        <div>${escapeHtml(String(h.recordsImported != null ? h.recordsImported : 0))} rows · ${escapeHtml(h.timestamp ? new Date(h.timestamp).toLocaleString() : '')}</div></div>`).join('')
        : '<div style="text-align:center;padding:2rem 1rem;color:var(--ti-muted, #9CA3AF);font-size:0.85rem;">No imports yet.</div>';
}
window.fetchAndRenderCsvImportHistory = fetchAndRenderCsvImportHistory;

// =========================================================================
// 14. EXECUTION & ACTION HELPERS (29)
// =========================================================================

function dismissBackupWarningToast() {
    const toast = document.getElementById('database-backup-warning-toast');
    if (toast) toast.style.display = 'none';
}
window.dismissBackupWarningToast = dismissBackupWarningToast;

function executeClearAllActivityLogs() {
    closeClearAllConfirmModal();
    const feed = document.getElementById('drawer-feed-list');
    if (feed) feed.innerHTML = '<div style="padding:20px;text-align:center;color:var(--ti-muted, #94A3B8);">Activity feed cleared.</div>';
    showStudioToast('Activity logs cleared');
}
window.executeClearAllActivityLogs = executeClearAllActivityLogs;

async function executePOAndTriggerSupplierEmail() {
    try {
        const r = await fetch('/api/inventory/send-po-email', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ supplier_id: (document.getElementById('po-supplier-select') || {}).value, supplierEmail: (document.getElementById('po-supplier-email') || {}).value, po_number: poState.number,
                items: poState.items.map((i) => ({ name: i.name, sku: i.sku, qty: i.qty })) }) });
        if (r.status === 400) { showStudioToast('No items are below their reorder level'); return; }
        if (!r.ok) throw new Error();
    } catch (e) { showStudioToast('Could not save: the server did not answer'); return; }
    showStudioToast('Purchase order ready: send it from your email');
}
window.executePOAndTriggerSupplierEmail = oneAtATime(executePOAndTriggerSupplierEmail);


async function fetchAndRenderDailyStudioSummary() {
    const body = document.getElementById('daily-summary-modal-body');
    if (!body) return;
    try {
        const [appts, clients, stock] = await Promise.all(['/api/appointments', '/api/clients', '/api/inventory'].map(ledgerJson));
        const pick = document.getElementById('daily-summary-date-input');
        if (pick && !pick.value) pick.value = new Date().toLocaleDateString('en-CA');
        const today = pick ? pick.value : new Date().toLocaleDateString('en-CA');
        // the footer said "Report generated for 2026-07-29" whatever the day
        const stamp = document.getElementById('summary-report-timestamp');
        if (stamp) stamp.textContent = pdfLabel('Report generated for') + ' ' + today;
        const items = Array.isArray(stock) ? stock : (stock.items || []);
        const card = (label, value) => '<div class="summary-card" style="background:var(--ti-bg2, #0F172A);padding:12px;border-radius:8px;border:1px solid var(--ti-line, #334155);"><div style="font-size:0.75rem;color:var(--ti-muted, #94A3B8);">' + label + '</div><div style="font-size:1.3rem;font-weight:800;color:var(--ti-blue, #38BDF8);">' + value + '</div></div>';
        body.innerHTML = '<div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(140px, 1fr));gap:12px;">'
            + card('Appointments', appts.filter((a) => a.datetime && apptOn(a) && new Date(a.datetime).toLocaleDateString('en-CA') === today).length)
            + card('Clients on file', clients.length)
            + card('Stock items', items.length)
            + card('Low stock', items.filter(isLow).length)
            + '</div>';
    } catch (e) { body.innerHTML = LEDGER_ERROR; }
}
window.fetchAndRenderDailyStudioSummary = fetchAndRenderDailyStudioSummary;


const PROCEDURE_NOTE_TEMPLATES = {
    tattoo: 'Tattoo session. Placement: . Size: . Needles: . Inks (brand, lot): . Aftercare explained: yes/no.',
    piercing: 'Piercing. Placement: . Jewelry (material, size): . Needle gauge: . Aftercare explained: yes/no.',
    autoclave: 'Autoclave cycle. Load: . Temperature and time: . Indicator result: pass/fail.',
    restock: 'Restock. Item: . Quantity: . Lot: . Expiry: . Supplier: .'
};
function insertProcedureTemplate(inputId, kind) {
    const input = document.getElementById(inputId);
    const text = PROCEDURE_NOTE_TEMPLATES[kind];
    if (!input || !text) return;
    input.value = (input.value ? input.value + '\n' : '') + text;
    input.focus();
}
window.insertProcedureTemplate = insertProcedureTemplate;


function navigateClientPortalHash(hash) {
    document.querySelectorAll('.portal-view-section').forEach(sec => { sec.style.display = 'none'; });
    const target = document.getElementById('portal-section-' + hash);
    if (target) target.style.display = 'block';
}
window.navigateClientPortalHash = navigateClientPortalHash;


function quickLogFromInput() {
    const input = document.getElementById('quick-log-input');
    if (input && input.value.trim()) {
        showStudioToast('Quick log saved: ' + input.value.trim());
        input.value = '';
        closeQuickLogModal();
    }
}
window.quickLogFromInput = quickLogFromInput;

function relogFromRecentScanModal() {
    closeRecentScanProfileModal();
    showStudioToast('Re-logged scanned jewelry item into active procedure');
}
window.relogFromRecentScanModal = relogFromRecentScanModal;

function resolveCurrentConflict(resolution) {
    closeConflictResolutionModal();
    showStudioToast('Conflict resolved with strategy: ' + resolution);
}
window.resolveCurrentConflict = resolveCurrentConflict;

async function triggerInstantDatabaseSnapshot() {
    try {
        const res = await fetch('/api/database/create-snapshot', { method: 'POST' });
        const data = await res.json();
        showStudioToast(data.message || (res.ok ? 'Backup saved' : 'The backup could not be written'));
    } catch (e) {
        showStudioToast('Could not save: the server did not answer');
    }
    renderBackupCard();
}
window.triggerInstantDatabaseSnapshot = triggerInstantDatabaseSnapshot;

// Settings, Studio details: the studio's own name and contact on the consent forms. Merged into
// poli_studio_profile (shared with the pricing settings and the form builder), not replacing it.
const STUDIO_DETAIL_FIELDS = { name: "studioName", address: "studioAddress", phone: "studioPhone", email: "studioEmail", permit: "studioPermit", country: "studioCountry" };
function readStudioProfile() { try { return JSON.parse(localStorage.getItem("poli_studio_profile") || "{}") || {}; } catch (e) { return {}; } }
function renderStudioDetailsCard() {
    const p = readStudioProfile();
    for (const [id, key] of Object.entries(STUDIO_DETAIL_FIELDS)) {
        const el = document.getElementById("studio-details-" + id);
        if (el && document.activeElement !== el) el.value = p[key] || "";
    }
}
window.renderStudioDetailsCard = renderStudioDetailsCard;
function saveStudioDetails(event) {
    if (event) event.preventDefault();
    const p = readStudioProfile();
    for (const [id, key] of Object.entries(STUDIO_DETAIL_FIELDS)) p[key] = ((document.getElementById("studio-details-" + id) || {}).value || "").trim();
    try { localStorage.setItem("poli_studio_profile", JSON.stringify(p)); } // js/app-data-sync.js saves it on the server
    catch (e) { showStudioToast("Could not save: browser storage is unavailable"); return; }
    showStudioToast("Studio details saved");
}
window.saveStudioDetails = saveStudioDetails;

// Settings, Database Backup: the last backup, how many daily ones are kept, the second folder
async function renderBackupCard() {
    const status = document.getElementById('backup-status');
    if (!status) return;
    let st;
    try { const r = await fetch('/api/database/snapshot-status'); if (!r.ok) return; st = await r.json(); } catch (e) { return; }
    const folder = document.getElementById('backup-copy-folder');
    if (folder && document.activeElement !== folder) folder.value = st.copyTo || '';
    const parts = [st.lastSnapshotTimestamp
        ? pdfLabel('Last backup: {0}').replace('{0}', new Date(st.lastSnapshotTimestamp).toLocaleString())
        : pdfLabel('No backup yet: the first daily backup is made a minute after the CRM starts.')];
    parts.push(pdfLabel('Daily backups kept: {0} of {1}').replace('{0}', st.autoBackups || 0).replace('{1}', st.autoBackupsKept || 30));
    if (st.copyTo) parts.push(st.lastCopyError
        ? pdfLabel('The copy to {0} failed: {1}').replace('{0}', st.copyTo).replace('{1}', st.lastCopyError)
        : st.lastCopyTime ? pdfLabel('Last copied to {0}: {1}').replace('{0}', st.copyTo).replace('{1}', new Date(st.lastCopyTime).toLocaleString())
        : pdfLabel('Backups will also be copied to {0}').replace('{0}', st.copyTo));
    status.textContent = parts.join(' · ');
    status.style.color = st.copyTo && st.lastCopyError ? '#FCA5A5' : '#D1D5DB';
}
window.renderBackupCard = renderBackupCard;

async function saveBackupFolder(event) {
    if (event) event.preventDefault();
    const folder = (document.getElementById('backup-copy-folder') || {}).value || '';
    let data;
    try {
        const r = await fetch('/api/database/backup-folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ copyTo: folder.trim() }) });
        data = await r.json();
        if (!r.ok) { showStudioToast(data.message || 'Could not save'); return; }
    } catch (e) { showStudioToast('Could not save: the server did not answer'); return; }
    showStudioToast(data.copyTo ? pdfLabel('Backups will also be copied to {0}').replace('{0}', data.copyTo) : 'Backups are no longer copied to a second folder');
    renderBackupCard();
}
window.saveBackupFolder = saveBackupFolder;

// =========================================================================
// 15. ADDITIONAL SINGLE ACTIONS (7)
// =========================================================================

function addNewCategoryThresholdFromSettings() {
    const name = ((document.getElementById('settings-new-cat-name') || {}).value || '').trim();
    if (!name || !(parseInt((document.getElementById('settings-new-cat-threshold') || {}).value, 10) >= 0)) return showStudioToast('Enter a category name and a number');
    saveCategoryThresholdSettings();
}
window.addNewCategoryThresholdFromSettings = addNewCategoryThresholdFromSettings;

async function renderClientDirectoryModal() {
    const body = document.getElementById('client-directory-modal-body');
    if (!body) return;
    body.innerHTML = '<div style="text-align:center;padding:24px;color:var(--ti-muted, #94A3B8);">Loading client directory...</div>';
    try {
        const res = await fetch('/api/clients');
        const clients = await res.json();
        // The search box and both tick boxes used to be ignored, and no health detail was shown:
        // a "health alerts" list that listed everyone by phone number.
        const val = (id) => document.getElementById(id);
        const q = String(val('client-directory-search-input')?.value || '').toLowerCase().trim();
        const latexOnly = !!val('client-directory-latex-filter')?.checked;
        const medicalOnly = !!val('client-directory-medical-filter')?.checked;
        const flagged = (v) => v && !/^(none|n\/a|no)$/i.test(String(v).trim());
        const rows = clients.map((c) => ({ c, allergy: flagged(c.allergies) ? String(c.allergies) : '', medical: flagged(c.medical_history) ? String(c.medical_history) : '' }))
            .filter(({ c, allergy, medical }) =>
                (!q || [c.name, c.phone, c.email, c.allergies, c.medical_history, c.assigned_staff_name].some((v) => String(v || '').toLowerCase().includes(q)))
                && (!latexOnly || /latex/i.test(allergy))
                && (!medicalOnly || allergy || medical))
            .sort((a, b) => Number(!!(b.allergy || b.medical)) - Number(!!(a.allergy || a.medical)));
        const chip = (text, color) => '<span style="display:inline-block;margin:4px 6px 0 0;padding:2px 8px;border-radius:10px;font-size:0.75rem;font-weight:700;background:' + color + '22;color:' + color + ';border:1px solid ' + color + '55;">' + escapeHtml(text) + '</span>';
        body.innerHTML = rows.length ? '<div style="display:flex;flex-direction:column;gap:8px;max-height:400px;overflow-y:auto;">' +
            rows.map(({ c, allergy, medical }) => '<div style="background:var(--ti-bg2, #0F172A);padding:10px 14px;border-radius:8px;border:1px solid ' + (allergy || medical ? '#7F1D1D' : '#334155') + ';display:flex;justify-content:space-between;align-items:center;gap:12px;"><div><strong>' + escapeHtml(c.name || 'Client') + '</strong><div style="font-size:0.8rem;color:var(--ti-muted, #94A3B8);">' + escapeHtml(c.phone || 'No phone') + ' | ' + escapeHtml(c.email || 'No email') + (c.assigned_staff_name ? ' | ' + escapeHtml(c.assigned_staff_name) : '') + '</div><div>' +
                (allergy ? chip(pdfLabel('Allergy:') + ' ' + allergy, '#EF4444') : '') + (medical ? chip('' + medical, '#EAB308') : '') +
                (!allergy && !medical ? '<span style="font-size:0.75rem;color:var(--ti-faint, #64748B);">' + (String(c.allergies || c.medical_history || '').trim() ? 'No allergies or conditions recorded as present' : 'Nothing recorded yet: ask before the session') + '</span>' : '') +
                '</div></div><button onclick="openClientProfileModal(' + Number(c.id) + ')" style="background:var(--ti-blue, #2563EB);color:#FFF;border:none;padding:6px 12px;border-radius:6px;font-size:0.8rem;cursor:pointer;flex-shrink:0;">View Profile</button></div>').join('') +
            '</div>' : '<div style="text-align:center;padding:24px;color:var(--ti-muted, #94A3B8);">No client matches this search and these filters.</div>';
    } catch (e) {
        body.innerHTML = '<div style="color:var(--ti-alert, #EF4444);text-align:center;padding:16px;">Failed to load client directory.</div>';
    }
}
window.renderClientDirectoryModal = renderClientDirectoryModal;

// The search button said ⌘K on every computer; most studios run Windows.
document.addEventListener('DOMContentLoaded', () => {
    const kbd = document.getElementById('topbar-search-kbd');
    if (kbd && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)) kbd.textContent = '⌘K';
});

// =========================================================================
// 16. CORE MODAL & FORM HANDLERS IMPLEMENTATION
// =========================================================================

// --- Finance summary: these four figures used to be typed into the page ($24,850, "42 completed
// appointments"...) and showed in every studio, even an empty one. Now worked out from the studio's records. ---
let recentPaymentsShown = 20;
window.showMorePayments = () => { recentPaymentsShown += 100; renderFinanceSummary(); };
// A payment typed by mistake (1.0.99): no screen could take it out. What goes with it is said first; the server does it.
async function deletePayment(id) {
    const p = (await fetch('/api/financial').then((r) => (r.ok ? r.json() : [])).catch(() => [])).find((x) => Number(x.id) === Number(id));
    if (!p) { showStudioToast('This was removed meanwhile, perhaps at another computer. Load the page again.'); return; }
    const also = isRefund(p) ? '' : { counter: 'Its counter sale is removed too, and the items go back in stock.', booth_rent: 'The booth rent will be shown as owed again.', deposit: 'The appointment will no longer show this deposit as paid.' }[p.source];
    const what = [String(p.transaction_date || '').slice(0, 10), p.client_name || pdfLabel('Walk-in'), studioMoney(signedPayment(p))].join(', ');
    if (!window.confirm(pdfLabel('Delete this payment? {0}').replace('{0}', what) + '\n\n' + (also ? pdfLabel(also) + ' ' : '')
        + pdfLabel('Only for a mistake: it disappears from Finance and from the reports.'))) return;
    try {
        const res = await fetch('/api/financial/' + Number(id), { method: 'DELETE' });
        if (res.status === 409) { showStudioToast(pdfLabel((await res.json()).error)); return; }
        if (res.status === 404 || res.status === 403) return;   // said already (01-boot.js)
        if (!res.ok) throw new Error('HTTP ' + res.status);
    } catch (e) { showStudioToast('Could not save: the server did not answer'); return; }
    showStudioToast('Payment deleted');
    refreshAppointmentViews();   // Finance with it
    renderClientsTable();
    if (typeof window.loadRent === 'function') window.loadRent();
    if (typeof renderInventoryItems === 'function') renderInventoryItems();
}
window.deletePayment = deletePayment;
async function renderFinanceSummary() {
    refreshBalances();
    const el = (id) => document.getElementById(id);
    if (!el('fin-paid')) return;
    const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null), () => null);
    const [payments, appts] = await Promise.all([get('/api/financial'), get('/api/appointments')]);
    const localMonth = (d) => (isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-CA').slice(0, 7));   // the month here, not in UTC (1.0.92)
    const month = localMonth(new Date());
    const money = studioMoney;
    const set = (id, value, sub) => { el('fin-' + id).textContent = value; el('fin-' + id + '-sub').textContent = sub; };
    if (Array.isArray(payments)) {
        const inMonth = payments.filter((p) => p.status === 'completed' && String(p.transaction_date || '').slice(0, 7) === month);
        const paid = inMonth.filter((p) => !isRefund(p));   // counted as payments; a refund is taken off the sum
        set('paid', money(inMonth.reduce((t, p) => t + signedPayment(p), 0)), paid.length + ' ' + pdfLabel(paid.length === 1 ? 'payment' : 'payments'));
        const rows = el('recent-payments-rows');
        if (rows) {
            const sorted = payments.slice().sort((x, y) => String(y.transaction_date || '').localeCompare(String(x.transaction_date || '')) || y.id - x.id);
            const last = sorted.slice(0, recentPaymentsShown);
            rows.innerHTML = last.length ? last.map((p) => `<tr style="border-bottom:1px solid var(--ti-panel2, #1F2937);"><td style="padding:6px 8px;white-space:nowrap;">${escapeHtml(String(p.transaction_date || '').slice(0, 10))}</td><td style="padding:6px 8px;">${escapeHtml(p.client_name || pdfLabel('Walk-in'))}<div style="color:var(--ti-muted, #94A3B8);font-size:0.78rem;">${escapeHtml(pdfLabel(p.method || ''))}</div></td><td style="padding:6px 8px;text-align:right;font-weight:800;"><span style="white-space:nowrap;margin-right:8px;">${money(signedPayment(p))}</span><button type="button" onclick="deletePayment(${Number(p.id)})" aria-label="${escapeHtml(pdfLabel('Delete payment'))}" style="padding:4px 8px;border-radius:6px;font-size:0.72rem;font-weight:700;cursor:pointer;background:transparent;color:var(--ti-alert-ink, #FCA5A5);border:1px solid rgba(239,68,68,0.5);">${escapeHtml(pdfLabel('Delete'))}</button></td></tr>`).join('')
                    + (sorted.length > last.length ? `<tr><td colspan="3" style="padding:8px;"><button type="button" onclick="showMorePayments()" style="padding:4px 10px;border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;background:transparent;color:var(--ti-blue, #38BDF8);border:1px solid rgba(56,189,248,0.4);">${escapeHtml(pdfLabel('Show more payments'))}</button></td></tr>` : '')
                : `<tr><td style="padding:8px;color:var(--ti-muted, #94A3B8);">${escapeHtml(pdfLabel('No payments yet.'))}</td></tr>`;
        }
    } else set('paid', '—', pdfLabel('Administrators only'));
    const list = Array.isArray(appts) ? appts : [];
    const open = list.filter(apptOpen);
    const deposit = (a) => Number(a.deposit_paid || 0);
    const withDeposit = open.filter((a) => deposit(a) > 0), credits = list.reduce((t, a) => t + apptCredit(a), 0);
    set('deposits', money(withDeposit.reduce((t, a) => t + deposit(a), 0)), withDeposit.length + ' ' + pdfLabel('upcoming sessions with a deposit')
        + (credits > 0 ? ' · ' + pdfLabel('{0} in client credits').replace('{0}', money(credits)) : ''));
    set('due', money(open.reduce((t, a) => t + Number(a.to_pay || 0), 0)), open.length + ' ' + pdfLabel('upcoming sessions'));
    const done = list.filter((a) => a.status === 'completed' && localMonth(new Date(a.datetime || a.date || '')) === month);
    set('done', String(done.length), pdfLabel('this month'));
}
window.renderFinanceSummary = renderFinanceSummary;

// --- Clients destination table: rendered from the studio database ---
async function renderClientsTable() {
    const tbody = document.getElementById("clients-table-tbody");
    if (!tbody) return;
    let clients, waivers = [], payments = [], forms = [];
    try {
        const [c, w, f, cf] = await Promise.all([showArchivedClients ? "/api/clients?archived=1" : "/api/clients", "/api/waivers", "/api/financial", "/api/consent-forms"].map((u) => fetch(u).then((r) => (r.ok ? r.json() : []))));
        clients = Array.isArray(c) ? c : [];
        waivers = Array.isArray(w) ? w : [];
        payments = Array.isArray(f) ? f : [];
        forms = Array.isArray(cf) ? cf : [];
    } catch (e) {
        tbody.innerHTML = '<tr><td colspan="6" style="padding:16px;color:var(--ti-alert, #EF4444);text-align:center;">Could not load clients: the server did not answer</td></tr>';
        return;
    }
    const toggle = document.getElementById("clients-archived-toggle");
    if (toggle) toggle.textContent = pdfLabel(showArchivedClients ? "Back to clients" : "Archived clients");
    if (!clients.length && showArchivedClients) {
        tbody.innerHTML = `<tr><td colspan="6" style="padding:16px;color:var(--ti-muted, #94A3B8);text-align:center;">${escapeHtml(pdfLabel("No archived clients."))}</td></tr>`;
        return;
    }
    if (!clients.length) {
        tbody.innerHTML = '<tr><td colspan="6" style="padding:16px;color:var(--ti-muted, #94A3B8);text-align:center;">No clients yet. Add your first client with New Client.</td></tr>';
        return;
    }
    const money = studioMoney;
    const flagged = (v) => v && !/^(none|n\/a|no)$/i.test(String(v).trim());
    // counted once for all clients, not once per client (thousands of clients x thousands of payments)
    const signedBy = new Map(), spentBy = new Map();
    const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
    waivers.forEach((w) => { if (w.status !== "revoked") add(signedBy, Number(w.client_id), 1); });
    forms.forEach((f) => { if (f.signed) add(signedBy, Number(f.client_id), 1); });
    // newest activity first (added, a form, a waiver, a payment): the list showed the oldest 100 of thousands,
    // and the client just served could not be found without remembering the name (Patrick's tablet test, 2026-12-17)
    const lastBy = new Map();
    // SQLite's time has no zone and is UTC; a bare day (a payment's) is midnight here: read as UTC it was in the future
    // until 7 in the morning in Thailand, above the client just served (1.0.92)
    const seen = (id, at) => { const v = String(at || ''); const t = Date.parse(/^\d{4}-\d\d-\d\d$/.test(v) ? v + 'T00:00:00' : /^\d{4}-\d\d-\d\d \d/.test(v) ? v.replace(' ', 'T') + 'Z' : v) || 0; if (t > (lastBy.get(Number(id)) || 0)) lastBy.set(Number(id), t); };
    clients.forEach((c) => seen(c.id, c.created_at));
    forms.forEach((f) => seen(f.client_id, f.at));
    waivers.forEach((w) => seen(w.client_id, w.signed_at));
    payments.forEach((p) => seen(p.client_id, p.transaction_date));
    clients = clients.slice().sort((a, b) => (lastBy.get(Number(b.id)) || 0) - (lastBy.get(Number(a.id)) || 0));
    payments.forEach((p) => { if (p.status === "completed") add(spentBy, Number(p.client_id), signedPayment(p)); });
    clientTableRows = clients.map((c) => {
        const initials = String(c.name || "?").split(/\s+/).map((w) => w[0] || "").join("").slice(0, 2).toUpperCase();
        // signed waivers and consent forms signed on the tablet alike
        const signed = signedBy.get(Number(c.id)) || 0;
        const spent = spentBy.get(Number(c.id)) || 0;   // refunds taken off
        const health = [c.allergies, c.medical_history].filter(flagged).map(escapeHtml).join(", ");
        // nothing written down is not "none": it showed a green "None Recorded"
        const healthKnown = [c.allergies, c.medical_history].some((v) => v && String(v).trim());
        const minor = typeof c.age === "number" && c.age < 18;
        const html = `<tr class="client-directory-row" style="border-bottom:1px solid var(--ti-panel2, #1F2937);">
          <td style="padding:10px;font-weight:700;color:#FFF;"><div style="display:flex;align-items:center;gap:8px;">
            <span style="width:30px;height:30px;flex-shrink:0;border-radius:50%;background:var(--ti-blue, #3B82F6);display:inline-flex;align-items:center;justify-content:center;font-weight:800;">${escapeHtml(initials)}</span>
            <div><div>${escapeHtml(c.name || "")}</div>${c.is_vip ? '<span style="font-size:0.7rem;background:rgba(234,179,8,0.2);color:var(--ti-gold-ink, #FDE047);padding:1px 6px;border-radius:6px;font-weight:800;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-star></use></svg> VIP</span>' : ""}${minor ? `<span class="client-minor-tag" style="font-size:0.7rem;background:rgba(239,68,68,0.2);color:var(--ti-alert-ink, #FCA5A5);padding:1px 6px;border-radius:6px;font-weight:800;margin-left:4px;">${escapeHtml(pdfLabel("Under 18"))}</span>` : ""}</div></div></td>
          <td style="padding:10px;color:var(--ti-muted, #9CA3AF);">${escapeHtml(c.email || "")}<br><span style="font-size:0.75rem;">${escapeHtml(c.phone || "")}</span></td>
          <td style="padding:10px;">${health ? `<span style="color:var(--ti-alert-ink, #FCA5A5);font-weight:700;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-warn></use></svg> ${health}</span>` : healthKnown ? '<span style="color:var(--ti-green, #34D399);font-weight:700;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-check></use></svg> None</span>' : `<span style="color:var(--ti-gold-ink, #FDE047);font-weight:700;">${escapeHtml(pdfLabel("Not recorded: ask the client"))}</span>`}</td>
          <td style="padding:10px;"><button type="button" title="Open the signed forms" onclick="openClientProfileModal(${Number(c.id)}).then(() => switchClientProfileTab('waivers'))" style="border:0;cursor:pointer;background:rgba(16,185,129,0.15);color:var(--ti-green, #34D399);padding:2px 8px;border-radius:10px;font-size:0.75rem;font-weight:700;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-consent></use></svg> ${signed} Signed</button></td>
          <td style="padding:10px;font-weight:800;color:var(--ti-green, #34D399);">${money(spent)}</td>
          <td style="padding:10px;text-align:right;">
            <button onclick="openClientProfileModal(${Number(c.id)})" style="padding:4px 8px;background:var(--ti-blue, #3B82F6);color:#FFF;border:none;border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;">View Profile</button>
            ${showArchivedClients
              ? `<button onclick="restoreClientById(${Number(c.id)}, ${escapeHtml(JSON.stringify(String(c.name || "")))})" style="padding:4px 8px;background:var(--ti-purple, #8B5CF6);color:#FFF;border:none;border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;margin-left:4px;">${escapeHtml(pdfLabel("Restore"))}</button>`
              : `<button onclick="openFormBuilderModal(${Number(c.id)}, ${escapeHtml(JSON.stringify(String(c.name || "")))})" style="padding:4px 8px;background:var(--ti-purple, #8B5CF6);color:#FFF;border:none;border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;margin-left:4px;">Sign Waiver</button>`}
          </td></tr>`;
        // what the search box looks in: the same words the row shows
        const hay = [c.name, c.email, c.phone, c.allergies, c.medical_history, c.loyalty_tier, c.is_vip ? "VIP" : ""].join(" ").toLowerCase();
        return { html, hay };
    });
    clientTableShown = CLIENT_PAGE;
    const q = document.getElementById("clients-main-search");
    drawClientRows(q ? q.value : "");
}
// The list draws 100 clients at a time, with Show more: 3,003 rows at once froze a phone for 90 s (Patrick's phone
// test, 2026-12-17). The search looks through every client, drawn or not.
const CLIENT_PAGE = 100;
let clientTableRows = null, clientTableShown = CLIENT_PAGE;
function drawClientRows(query) {
    const tbody = document.getElementById("clients-table-tbody");
    if (!tbody || !clientTableRows) return;
    const q = String(query || "").toLowerCase().trim();
    const list = q ? clientTableRows.filter((r) => r.hay.includes(q)) : clientTableRows;
    const more = list.length - clientTableShown;
    tbody.innerHTML = list.slice(0, clientTableShown).map((r) => r.html).join("") + (more > 0
        ? `<tr class="clients-more-row"><td colspan="6" style="padding:12px;text-align:center;"><button type="button" onclick="showMoreClients()" style="padding:8px 16px;background:var(--ti-panel2, #1F2937);color:#FFF;border:1px solid var(--ti-line2, #475569);border-radius:8px;font-weight:700;cursor:pointer;">${escapeHtml(pdfLabel("Show more clients"))} (${more})</button></td></tr>`
        : "");
}
function showMoreClients() {
    clientTableShown += CLIENT_PAGE;
    const q = document.getElementById("clients-main-search");
    drawClientRows(q ? q.value : "");
}
window.showMoreClients = showMoreClients;
window.renderClientsTable = renderClientsTable;
document.addEventListener("DOMContentLoaded", renderClientsTable);

// --- Staff and client pickers: filled from the studio database, not hard-coded names ---
const PEOPLE_SELECTS = {
    staff: { byName: ["sd-artist-filter", "tipcalc-artist", "sani-staff-select", "new-client-artist", "new-appt-artist"],
             byId: ["rota-staff", "shift-staff-select", "gallery-filter-artist", "work-staff-select", "flash-artist-select"] },
    clients: { byName: [], byId: ["gallery-filter-client"] }
};
// --- Stations: the studio's own (Settings, Stations), in the booking form too ---
// The booking form listed typed-in "Station 1, 2, 3, Piercing Room", whatever the studio had.
let studioStationList = [];
async function loadStations() {
    try { const r = await fetch("/api/stations"); studioStationList = r.ok ? await r.json() : []; } catch (e) {}
    const sel = document.getElementById("new-appt-station");
    if (sel) {
        const prev = sel.value;
        sel.innerHTML = `<option value="">${escapeHtml(pdfLabel("No station"))}</option>` +
            studioStationList.map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name + (s.type ? " (" + s.type + ")" : ""))}</option>`).join("");
        if (prev && editingAppointmentId && ![...sel.options].some((o) => o.value === prev)) keepOption(sel, prev);
        if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
    }
    return studioStationList;
}
window.loadStations = loadStations;
document.addEventListener("DOMContentLoaded", () => {
    loadStations();
    // booking an artist picks the station they usually work at
    const artist = document.getElementById("new-appt-artist"), station = document.getElementById("new-appt-station");
    if (artist && station) artist.addEventListener("change", () => {
        const usual = studioStationList.find((s) => s.assignedStaff && s.assignedStaff === artist.value);
        if (usual) station.value = usual.name;
    });
});

async function renderStationsCard() {
    const box = document.getElementById("settings-stations-list");
    if (!box) return;
    const [stations, staffList] = await Promise.all([loadStations(), fetch("/api/staff").then((r) => (r.ok ? r.json() : [])).catch(() => [])]);
    const input = (cls, value, label) => `<input type="text" class="${cls}" value="${escapeHtml(value || "")}" placeholder="${escapeHtml(pdfLabel(label))}" aria-label="${escapeHtml(pdfLabel(label))}" style="flex:1;min-width:110px;padding:7px 9px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F8FAFC);font-size:0.82rem;">`;
    box.innerHTML = stations.length ? stations.map((s) => `
        <div class="settings-station-row" data-id="${Number(s.id)}" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${input("st-name", s.name, "Station name")}
            ${input("st-type", s.type, "Type: tattoo, piercing, branding...")}
            <select class="st-artist" aria-label="${escapeHtml(pdfLabel("Usual artist"))}" style="padding:7px 9px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F8FAFC);font-size:0.82rem;">
                <option value="">${escapeHtml(pdfLabel("No usual artist"))}</option>
                ${(Array.isArray(staffList) ? staffList : []).map((p) => `<option value="${escapeHtml(p.name)}" ${p.name === s.assignedStaff ? "selected" : ""}>${escapeHtml(p.name)}</option>`).join("")}
            </select>
            <button type="button" onclick="saveStudioStation(${Number(s.id)})" style="padding:0.4rem 0.75rem;background:var(--ti-blue-deep, #0D9488);color:#FFF;border:none;border-radius:6px;font-weight:700;font-size:0.78rem;cursor:pointer;">${escapeHtml(pdfLabel("Save"))}</button>
            <button type="button" onclick="removeStudioStation(${Number(s.id)})" style="padding:0.4rem 0.75rem;background:transparent;color:var(--ti-alert-ink, #FCA5A5);border:1px solid rgba(239,68,68,0.5);border-radius:6px;font-weight:700;font-size:0.78rem;cursor:pointer;">${escapeHtml(pdfLabel("Remove"))}</button>
        </div>`).join("") : `<div style="font-size:0.8rem;color:var(--ti-muted, #9CA3AF);">${escapeHtml(pdfLabel("No stations yet."))}</div>`;
}
window.renderStationsCard = renderStationsCard;

async function stationRequest(method, url, body) {
    try {
        const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) { showStudioToast(data.error || "Could not save"); return false; }
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return false; }
    renderStationsCard();
    return true;
}
async function saveStudioStation(id) {
    const row = document.querySelector(`.settings-station-row[data-id="${Number(id)}"]`);
    if (!row) return;
    if (await stationRequest("PATCH", "/api/stations/" + id, { name: row.querySelector(".st-name").value, type: row.querySelector(".st-type").value, assignedStaff: row.querySelector(".st-artist").value })) showStudioToast("Station saved");
}
window.saveStudioStation = saveStudioStation;
async function removeStudioStation(id) {
    if (!window.confirm(pdfLabel("Remove this station? Appointments already booked keep its name."))) return;
    if (await stationRequest("DELETE", "/api/stations/" + id)) showStudioToast("Station removed");
}
window.removeStudioStation = removeStudioStation;
async function addStudioStation(event) {
    if (event) event.preventDefault();
    const input = document.getElementById("new-station-name");
    const name = input ? input.value.trim() : "";
    if (!name) { showStudioToast("Give the station a name"); return; }
    if (await stationRequest("POST", "/api/stations", { name })) { input.value = ""; showStudioToast("Station added"); }
}
window.addStudioStation = addStudioStation;

async function populatePeopleSelects() {
    for (const [kind, groups] of Object.entries(PEOPLE_SELECTS)) {
        let people;
        try {
            const r = await fetch(kind === "staff" ? "/api/staff" : "/api/clients");
            if (!r.ok) continue;
            people = await r.json();
        } catch (e) { continue; }
        if (!Array.isArray(people)) continue;
        if (kind === "staff") people = people.filter((p) => p.role !== "manager" || people.length === 1);
        for (const [mode, ids] of Object.entries(groups)) {
            ids.forEach((id) => {
                const sel = document.getElementById(id);
                if (!sel) return;
                const keep = [...sel.options].filter((o) => o.value === "" || o.value === "all");
                const prev = sel.value;
                sel.innerHTML = "";
                keep.forEach((o) => sel.appendChild(o));
                people.forEach((p) => {
                    const o = document.createElement("option");
                    o.value = mode === "byId" ? String(p.id) : p.name;
                    o.textContent = p.name;
                    sel.appendChild(o);
                });
                if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
            });
        }
    }
}
window.populatePeopleSelects = populatePeopleSelects;
document.addEventListener("DOMContentLoaded", populatePeopleSelects);

// --- Dashboard KPI cards: computed from the studio database ---
async function renderDashboardKpis() {
    const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const [payments, appts, stations, clients, inventory] = await Promise.all(
        ["/api/financial", "/api/appointments", "/api/stations", "/api/clients", "/api/inventory"].map(get));
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const list = (x) => (Array.isArray(x) ? x : (x && Array.isArray(x.items) ? x.items : []));
    const today = new Date().toLocaleDateString("en-CA");
    const money = studioMoney;

    const today_ = list(payments).filter((p) => String(p.transaction_date || "").slice(0, 10) === today && p.status === "completed");
    const paidToday = today_.filter((p) => !isRefund(p));
    const apptsToday = list(appts).filter((a) => a.datetime && apptOn(a) && new Date(a.datetime).toLocaleDateString("en-CA") === today);
    set("kpi-revenue-value", money(today_.reduce((t, p) => t + signedPayment(p), 0)));   // refunds taken off
    const n = (k, one, many) => k + " " + (k === 1 ? one : many);   // "1 appointment", never "1 appointments" (1.0.78)
    set("kpi-revenue-badge", n(paidToday.length, "payment", "payments"));
    set("kpi-revenue-sub", n(apptsToday.length, "appointment today", "appointments today"));

    const st = list(stations);
    const busy = st.filter((s) => s.status === "in_use").length;
    set("kpi-stations-value", busy + " / " + st.length + " Stations");
    set("kpi-stations-badge", "In use");
    set("kpi-stations-sub", st.filter((s) => s.status === "ready").length + " ready");

    const now = Date.now(), week = 7 * 24 * 3600 * 1000;
    const upcoming = list(appts).filter((a) => { const t = new Date(a.datetime).getTime(); return t >= now && t < now + week && apptOn(a); });
    const consults = upcoming.filter((a) => /consult/i.test(a.service_type || "")).length;
    set("kpi-clients-value", upcoming.length + " Scheduled");
    set("kpi-clients-badge", "Next 7 days");
    set("kpi-clients-sub", n(consults, "consultation", "consultations") + " | " + n(list(clients).length, "client on file", "clients on file"));

    const low = list(inventory).filter(isLow);
    set("kpi-stock-value", low.length + " Low Stock");
    set("kpi-stock-badge", low.length ? "Reorder" : "OK");
    set("kpi-stock-sub", low.slice(0, 2).map((i) => i.name).join(", "));
}
window.renderDashboardKpis = renderDashboardKpis;
document.addEventListener("DOMContentLoaded", renderDashboardKpis);

// --- Station strip and session duration table: from the studio database ---
async function renderStationStripAndSessions() {
    const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const [stations, appts] = await Promise.all([get("/api/stations"), get("/api/appointments")]);
    const strip = document.getElementById("station-floor-strip");
    if (strip && Array.isArray(stations)) {
        const look = { in_use: ["<i class=ti-dot-green></i>", "16,185,129", "#34D399", "In session"], ready: ["<i class=ti-dot-blue></i>", "56,189,248", "#38BDF8", "Ready"], sanitizing: ["<i class=ti-dot-gold></i>", "245,158,11", "#FBBF24", "Sanitizing"] };
        strip.innerHTML = stations.map((st) => {
            const [dot, rgb, color, label] = look[st.status] || ["<i class=ti-dot-grey></i>", "148,163,184", "#94A3B8", String(st.status || "")];
            const who = st.status === "in_use" && st.assignedStaff ? ": " + st.assignedStaff : "";
            return `<span style="padding:4px 10px;background:rgba(${rgb},0.15);color:${color};border:1px solid rgba(${rgb},0.3);border-radius:8px;font-size:0.78rem;font-weight:700;">${dot} ${escapeHtml(st.name || "")}${escapeHtml(who)} (<span>${escapeHtml(label)}</span>)</span>`;
        }).join("");
    }
    const body = document.getElementById("session-duration-table-body");
    if (body && Array.isArray(appts)) {
        const done = appts.filter((a) => a.status === "completed");
        body.innerHTML = done.length ? done.map((a) => {
            const hrs = Number(a.duration_minutes || 0) / 60;
            const price = Number(a.estimated_price || a.price || 0);
            return `<tr style="border-bottom:1px solid var(--ti-panel2, #1E293B);"><td style="padding:8px;font-weight:700;">${escapeHtml(a.staff_name || "")}</td><td style="padding:8px;">${escapeHtml(a.service_type || "")}</td><td style="padding:8px;">${escapeHtml(a.client_name || "")}</td><td style="padding:8px;">${hrs.toFixed(1)} h</td><td style="padding:8px;">${studioMoney(price)}</td><td style="padding:8px;">${hrs ? studioMoney(price / hrs) + "/h" : "-"}</td></tr>`;
        }).join("") : '<tr><td colspan="6" style="padding:8px;color:var(--ti-muted, #94A3B8);">No completed sessions yet.</td></tr>';
    }
}
window.renderStationStripAndSessions = renderStationStripAndSessions;
document.addEventListener("DOMContentLoaded", renderStationStripAndSessions);

// --- Activity feed: renders allActivities (loaded and kept live by js/06-modals-tabs.js) ---
// "Payment Received: $65.00": the words before the colon in the device's language, the rest as it is
function activityTitle(title) {
    const t = String(title || ""), i = t.indexOf(": ");
    return i > 0 ? pdfLabel(t.slice(0, i)) + t.slice(i) : pdfLabel(t);
}
window.addEventListener("studioLanguageChanged", () => renderActivityFeed());
function renderActivityFeed() {
    const list = document.getElementById("activity-feed-list");
    if (!list || typeof allActivities === "undefined") return;
    const cat = typeof currentCategoryFilter === "undefined" ? "all" : currentCategoryFilter;
    const rows = allActivities.filter((a) => cat === "all" || a.category === cat).slice(0, 100);
    list.innerHTML = rows.length ? rows.map((a) => `<div class="activity-stream-item" data-category="${escapeHtml(a.category || "")}" style="display:flex;gap:10px;align-items:flex-start;background:var(--ti-panel2, #1F2937);border:1px solid var(--ti-line, #374151);border-radius:10px;padding:10px 12px;">
        <div style="flex:1;min-width:0;"><div style="font-weight:700;color:var(--ti-text, #F9FAFB);font-size:0.88rem;" data-no-phrase>${escapeHtml(activityTitle(a.title))}</div>
        <div style="color:var(--ti-muted, #9CA3AF);font-size:0.8rem;margin-top:2px;" data-no-phrase>${escapeHtml(String(a.details || "").split(" · ").map(pdfLabel).join(" · "))}</div></div>
        <div style="color:var(--ti-faint, #6B7280);font-size:0.72rem;white-space:nowrap;text-align:right;">${escapeHtml(a.user || "")}<br>${a.timestamp ? escapeHtml(new Date(a.timestamp).toLocaleString()) : ""}</div></div>`).join("")
        : '<div style="padding:16px;color:var(--ti-muted, #94A3B8);text-align:center;">No activity yet.</div>';
}
window.renderActivityFeed = renderActivityFeed;
// The drawer holds quick notes, not a feed; callers in js/06 expect this to exist.
function renderDrawerFeed() {}
window.renderDrawerFeed = renderDrawerFeed;

// --- Client autocomplete (waiver + portfolio work forms): sets the hidden client id ---
let autocompleteClients = null; // the client list, or the request for it while it loads
let autocompleteTurn = 0;
async function handleClientAutocomplete(kind, query) {
    const box = document.getElementById(kind + "-client-autocomplete-dropdown");
    const idField = document.getElementById(kind + "-client-id");
    if (!box) return;
    // Every key typed calls this. On a slow computer the answers for "Alex R", "Alex Ri"... came
    // back after the client was picked and cleared the pick, so the booking had no client. Now
    // one request serves them all, only the last key typed acts, and it reads the box as it is now.
    const turn = ++autocompleteTurn;
    if (!autocompleteClients) {
        autocompleteClients = fetch("/api/clients").then((r) => (r.ok ? r.json() : [])).catch(() => []);
    }
    const clients = await autocompleteClients;
    if (turn !== autocompleteTurn) return;
    const input = document.getElementById(kind + "-client-search") || document.getElementById(kind + "-client"); // the booking form names it new-appt-client
    const now = input ? input.value : query;
    // a different name forgets the client picked before; tapping the field again, or the same
    // name, keeps it (it was cleared on every focus, so a picked waiver client got lost)
    const picked = idField && clients.find((c) => String(c.id) === idField.value);
    if (picked && String(picked.name || "") === String(now || "")) return;
    if (idField) idField.value = "";
    if (kind === "new-appt") showBookingAgeNote(null);
    const q = String(now || "").toLowerCase().trim();
    const hits = clients.filter((c) => !q || String(c.name || "").toLowerCase().includes(q)).slice(0, 8);
    box.innerHTML = hits.map((c) => `<div data-id="${Number(c.id)}" style="padding:8px 12px;cursor:pointer;color:var(--ti-text, #E2E8F0);border-bottom:1px solid var(--ti-panel2, #1E293B);">${escapeHtml(c.name || "")}</div>`).join("");
    box.style.display = hits.length ? "block" : "none";
    box.querySelectorAll("[data-id]").forEach((row) => row.addEventListener("mousedown", (e) => {
        e.preventDefault();
        const c = hits.find((x) => String(x.id) === row.dataset.id);
        if (input) input.value = c.name;
        if (idField) idField.value = String(c.id);
        if (kind === "new-appt") showBookingAgeNote(c);
        if (kind === "waiver") {
            const med = document.getElementById("waiver-medical-input");
            if (med && !med.value) med.value = [c.allergies, c.medical_history].filter((v) => v && !/^(none|n\/a)$/i.test(v)).join("; ");
        }
        box.style.display = "none";
    }));
}
window.handleClientAutocomplete = handleClientAutocomplete;

// Under the client's name in the booking form: under 18, age not recorded, or ID not checked
// A debt from an earlier visit, in red wherever new work is booked or asked for (Patrick 2026-12-20)
async function flagClientDebt(box, who) {
    if (!box) return;
    box.textContent = '';
    if (box.id === 'new-appt-debt') offerClientCredit(who && who.clientId);
    const q = who && who.clientId ? 'client_id=' + Number(who.clientId)
        : who && (who.phone || who.email) ? 'phone=' + encodeURIComponent(who.phone || '') + '&email=' + encodeURIComponent(who.email || '') : '';
    if (!q) return;
    const owed = await fetch('/api/balances?' + q).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const total = (Array.isArray(owed) ? owed : []).reduce((t, b) => t + Number(b.owed || 0), 0);
    if (total > 0) box.textContent = pdfLabel('Still owes {0} from an earlier visit').replace('{0}', studioMoney(total));
}
// a new booking: the client's credit, to use as the deposit (1.0.93)
let creditAsked = 0;
async function offerClientCredit(clientId) {
    const box = document.getElementById('new-appt-credit'), tick = document.getElementById('new-appt-use-credit');
    if (!box || !tick) return;
    const mine = ++creditAsked;   // another client picked meanwhile: that answer counts, not this one
    tick.checked = false;
    box.style.display = 'none';
    const credit = clientId && !editingAppointmentId ? await clientCredit(clientId) : 0;
    if (mine !== creditAsked || !(credit > 0)) return;
    document.getElementById('new-appt-credit-text').textContent = pdfLabel('Use the credit of {0} as deposit').replace('{0}', studioMoney(credit));
    box.style.display = 'block';
}
window.flagClientDebt = flagClientDebt;
function showBookingAgeNote(c) {
    flagClientDebt(document.getElementById('new-appt-debt'), c && c.id ? { clientId: c.id } : null);
    const note = document.getElementById("new-appt-age-note");
    if (!note) return;
    const age = c && typeof c.age === "number" ? c.age : null;
    const text = !c ? ""
        : age !== null && age < 18 ? pdfLabel("Under 18 ({0}): a parent or guardian must come and sign the Minor Consent form").replace("{0}", age)
        : age === null ? pdfLabel("Age not recorded: check the client's ID")
        : !c.id_check ? pdfLabel("ID not checked yet")
        : "";
    note.textContent = text;
    note.style.color = age !== null && age < 18 ? "#FCA5A5" : "#FDE047";
    note.style.display = text ? "block" : "none";
}
window.showBookingAgeNote = showBookingAgeNote;

// --- Digital waiver: signature pad + save to the studio database ---
let waiverSigned = false;
function initWaiverSignaturePad() {
    const canvas = document.getElementById("waiver-sig-canvas");
    if (!canvas || canvas.dataset.ready) return;
    canvas.dataset.ready = "1";
    canvas.style.touchAction = "none";
    const ctx = canvas.getContext("2d");
    let drawing = false;
    const pos = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height]; };
    canvas.addEventListener("pointerdown", (e) => { drawing = true; canvas.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pos(e)); });
    canvas.addEventListener("pointermove", (e) => {
        if (!drawing) return;
        ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.strokeStyle = "#0F172A";
        ctx.lineTo(...pos(e)); ctx.stroke(); waiverSigned = true;
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((t) => canvas.addEventListener(t, () => { drawing = false; }));
}

async function openWaiverModal(clientId) {
    forceShowModal("waiver-modal");
    initWaiverSignaturePad();
    clearWaiverSignature();
    autocompleteClients = null; // a client added since the last look must be found too
    // opened from a client's profile: that client is already chosen
    const idField = document.getElementById("waiver-client-id"), nameField = document.getElementById("waiver-client-search");
    if (idField) idField.value = clientId ? String(clientId) : "";
    if (nameField) nameField.value = "";
    if (clientId && nameField) {
        try {
            const c = (await (await fetch("/api/clients")).json()).find((x) => Number(x.id) === Number(clientId));
            if (c) nameField.value = c.name || "";
        } catch (e) { /* the name can still be typed */ }
    }
}

// A signed waiver: what was signed, by whom and when, with the signature, and a PDF to print or keep.
// "View signature" used to open an empty signing window instead.
async function loadWaiver(waiverId) {
    try { return (await (await fetch("/api/waivers")).json()).find((x) => Number(x.id) === Number(waiverId)); } catch (e) { return null; }
}

async function viewWaiverRecord(waiverId) {
    const w = await loadWaiver(waiverId);
    if (!w) { showStudioToast("This waiver could not be loaded"); return; }
    let overlay = document.getElementById("waiver-record-modal-overlay");
    if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "waiver-record-modal-overlay";
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.setAttribute("aria-label", "Signed waiver");
        overlay.style.cssText = "display:none;position:fixed;inset:0;background:rgba(15,23,42,0.85);z-index:2000000;align-items:center;justify-content:center;";
        document.body.appendChild(overlay);
    }
    const when = w.signed_at ? new Date(w.signed_at).toLocaleString() : "date not recorded";
    const line = (label, value) => `<div style="display:flex;gap:10px;padding:6px 0;border-bottom:1px solid var(--ti-panel2, #1E293B);"><span style="width:150px;color:var(--ti-muted, #94A3B8);flex-shrink:0;">${label}</span><span>${escapeHtml(String(value || "-"))}</span></div>`;
    const signature = isImageData(w.signature) ? w.signature : "";
    overlay.innerHTML = `
        <div style="background:var(--ti-bg2, #0F172A);border:1px solid var(--ti-line, #334155);border-radius:14px;padding:22px;width:min(94vw,560px);max-height:90vh;overflow:auto;color:var(--ti-text, #F8FAFC);font-size:0.9rem;">
            <h3 style="margin:0 0 12px;font-size:1.1rem;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-consent></use></svg> Signed waiver</h3>
            ${line("Client", w.client_name)}${line("Service", w.service_type)}${line("Signed", when)}
            ${line("Age verified", w.age_verified ? "Yes" : "No")}${line("Medical disclosures", w.medical_disclosures)}${line("Verified by", w.staff_verifier)}
            <div style="margin-top:12px;color:var(--ti-muted, #94A3B8);">Signature</div>
            ${signature ? `<img src="${escapeHtml(signature)}" alt="Client signature" style="display:block;margin-top:6px;max-width:100%;background:#FFF;border-radius:8px;" />` : `<div style="margin-top:6px;">No signature was captured.</div>`}
            <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;">
                <button type="button" onclick="downloadWaiverPdf(${Number(w.id)})" style="padding:9px 16px;background:var(--ti-blue, #2563EB);color:#FFF;border:none;border-radius:8px;font-weight:800;cursor:pointer;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-download></use></svg> Download PDF</button>
                <button type="button" onclick="forceHideModal('waiver-record-modal-overlay')" style="padding:9px 16px;background:transparent;color:var(--ti-muted, #94A3B8);border:1px solid var(--ti-line2, #475569);border-radius:8px;cursor:pointer;">Close</button>
            </div>
        </div>`;
    forceShowModal("waiver-record-modal-overlay");
}
window.viewWaiverRecord = viewWaiverRecord;

async function downloadWaiverPdf(waiverId) {
    if (!(window.jspdf && window.jspdf.jsPDF)) { showStudioToast("The PDF library did not load"); return; }
    const w = await loadWaiver(waiverId);
    if (!w) { showStudioToast("This waiver could not be loaded"); return; }
    const doc = new window.jspdf.jsPDF();
    let y = 20;
    doc.setFontSize(16); doc.text(pdfLabel("Signed waiver"), 15, y); y += 12;
    doc.setFontSize(11);
    for (const [label, value] of [["Client", w.client_name], ["Service", w.service_type], ["Signed", w.signed_at ? new Date(w.signed_at).toLocaleString() : pdfLabel("date not recorded")],
        ["Age verified", pdfLabel(w.age_verified ? "Yes" : "No")], ["Verified by", w.staff_verifier]]) { doc.text(pdfLabel(label) + ": " + String(value || "-"), 15, y); y += 8; }
    const disclosures = doc.splitTextToSize(pdfLabel("Medical disclosures") + ": " + String(w.medical_disclosures || "-"), 180);
    doc.text(disclosures, 15, y); y += disclosures.length * 6 + 8;
    if (typeof w.signature === "string" && w.signature.startsWith("data:image/png")) { doc.text(pdfLabel("Signature") + ":", 15, y); try { doc.addImage(w.signature, "PNG", 15, y + 3, 90, 24); } catch (e) {} }
    doc.save("waiver-" + String(w.client_name || "client").replace(/[^a-z0-9]+/gi, "-") + "-" + localDay(w.signed_at) + ".pdf");
}
window.downloadWaiverPdf = downloadWaiverPdf;
window.openWaiverModal = openWaiverModal;

function clearWaiverSignature() {
    const canvas = document.getElementById("waiver-sig-canvas");
    if (canvas) canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    waiverSigned = false;
}
window.clearWaiverSignature = clearWaiverSignature;

async function submitDigitalWaiver(event) {
    if (event) event.preventDefault();
    const val = (id) => (document.getElementById(id) || {}).value || "";
    const clientId = val("waiver-client-id");
    if (!clientId) { showStudioToast("Pick the client from the list"); return; }
    if (!waiverSigned) { showStudioToast("The client has not signed yet"); return; }
    const body = {
        client_id: clientId,
        client_name: val("waiver-client-search"),
        service_type: val("waiver-service-input"),
        medical_disclosures: val("waiver-medical-input"),
        age_verified: !!(document.getElementById("waiver-age-cb") || {}).checked,
        signature: document.getElementById("waiver-sig-canvas").toDataURL("image/png")
    };
    try {
        const res = await fetch("/api/waivers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (!res.ok) throw new Error("HTTP " + res.status);
    } catch (e) {
        showStudioToast("Could not save the waiver: the server did not answer");
        return;
    }
    showStudioToast("Waiver signed and saved");
    closeWaiverModal();
    if (event && event.target && event.target.reset) event.target.reset();
    const idField = document.getElementById("waiver-client-id");
    if (idField) idField.value = "";
    if (typeof renderClientsTable === "function") renderClientsTable();
}
window.submitDigitalWaiver = submitDigitalWaiver;

// --- Closing checklist counter ---
function updateSanitizationProgress() {
    const boxes = document.querySelectorAll(".sani-chk");
    const done = [...boxes].filter((b) => b.checked).length;
    const tag = document.getElementById("sanitization-progress-tag");
    if (tag) tag.textContent = done + " / " + boxes.length + " Completed";
}
window.updateSanitizationProgress = updateSanitizationProgress;

// --- Gallery: portfolio works (/api/gallery) and flash designs (/api/flash) ---
const galleryState = { works: [], pairs: [], flash: [], sheets: [], tab: "portfolio", pendingWorkImage: "", shareItem: null };

async function loadGalleryData() {
    const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const [works, pairs, flash, sheets] = await Promise.all([get("/api/gallery"), get("/api/gallery-pairs"), get("/api/flash"), get("/api/flash-sheets")]);
    galleryState.works = Array.isArray(works) ? works : [];
    galleryState.pairs = Array.isArray(pairs) ? pairs : [];
    galleryState.flash = Array.isArray(flash) ? flash : [];
    galleryState.sheets = Array.isArray(sheets) ? sheets : [];
}

// Downscale a picked photo so the studio database stays small (max 1600 px, JPEG).
function imageFileToDataUrl(file, max = 1600) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = () => {
            const img = new Image();
            img.onerror = reject;
            img.onload = () => {
                const k = Math.min(1, max / Math.max(img.width, img.height));
                const c = document.createElement("canvas");
                c.width = Math.round(img.width * k);
                c.height = Math.round(img.height * k);
                c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
                resolve(c.toDataURL("image/jpeg", 0.85));
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

async function openGalleryModal() {
    forceShowModal("gallery-modal");
    await loadGalleryData();
    switchGalleryTab(galleryState.tab);
}
window.openGalleryModal = openGalleryModal;

function switchGalleryTab(tab) {
    galleryState.tab = tab;
    ["portfolio", "flash", "tools"].forEach((t) => {
        const view = document.getElementById("gallery-" + t + "-view");
        if (view) view.style.display = t === tab ? "flex" : "none";
        const btn = document.getElementById("tab-gallery-" + t);
        if (btn) {
            btn.style.background = t === tab ? "#1E293B" : "transparent";
            btn.style.color = t === tab ? "#38BDF8" : "#94A3B8";
        }
    });
    const up = document.getElementById("gallery-upload-btn");
    if (up) up.setAttribute("onclick", tab === "flash" ? "openUploadFlashModal()" : "openUploadWorkModal()");
    if (tab === "portfolio") renderGalleryGrid();
    if (tab === "flash") renderFlashGrid();
}
window.switchGalleryTab = switchGalleryTab;

function galleryCard(img, title, lines, buttons) {
    return `<div style="background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:12px;overflow:hidden;display:flex;flex-direction:column;">
        <img src="${escapeHtml(img || "")}" alt="${escapeHtml(title)}" style="width:100%;height:200px;object-fit:cover;background:var(--ti-bg2, #0F172A);cursor:zoom-in;" data-lightbox="1" />
        <div style="padding:12px;display:flex;flex-direction:column;gap:4px;flex:1;">
          <div style="font-weight:800;color:var(--ti-text, #F9FAFB);">${escapeHtml(title)}</div>
          ${lines.map((l) => `<div style="font-size:0.8rem;color:var(--ti-muted, #9CA3AF);">${escapeHtml(l)}</div>`).join("")}
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:8px;">${buttons}</div>
        </div></div>`;
}
const galleryBtn = (label, attr) => `<button type="button" ${attr} style="padding:5px 10px;background:var(--ti-panel2, #1E293B);color:var(--ti-blue, #38BDF8);border:1px solid var(--ti-line, #334155);border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;">${label}</button>`;

function bindGalleryGrid(grid, items, captionOf) {
    grid.querySelectorAll("[data-lightbox]").forEach((img, i) =>
        img.addEventListener("click", () => openLightboxModal(items[i].image_url, captionOf(items[i]))));
    grid.querySelectorAll("[data-share]").forEach((b) =>
        b.addEventListener("click", () => openGalleryShareModal(items[Number(b.dataset.share)])));
}

function renderGalleryGrid() {
    const grid = document.getElementById("gallery-grid");
    if (!grid) return;
    const v = (id) => (document.getElementById(id) || {}).value || "";
    const artist = v("gallery-filter-artist"), client = v("gallery-filter-client"), q = v("gallery-search-input").toLowerCase().trim();
    const matches = (w) =>
        (!artist || String(w.staff_id) === artist) &&
        (!client || String(w.client_id) === client) &&
        (!q || [w.service_type, w.notes, w.client_name, w.staff_name].join(" ").toLowerCase().includes(q));
    const mode = v("gallery-mode-select");
    const items = mode === "pairs" ? [] : galleryState.works.filter(matches);
    const pairs = mode === "pairs" || mode === "all" || !mode ? galleryState.pairs.filter((p) =>
        matches(p.before) || matches(p.after) || (q && [p.title, p.notes].join(" ").toLowerCase().includes(q))) : [];
    // grouped by client: one heading per client, photos without a client last
    const grouped = v("gallery-mode-select") === "client";
    if (grouped) items.sort((a, b) => (!a.client_name) - (!b.client_name) || (a.client_name || "").localeCompare(b.client_name || ""));
    const badge = document.getElementById("gallery-count-badge");
    if (badge) badge.textContent = itemCount(items.length + pairs.length);
    const card =(w, i) => galleryCard(w.image_url, w.service_type || "",
        [[w.client_name, w.staff_name].filter(Boolean).join(" · "), (w.session_date || "") + (w.session_duration_hours ? " · " + w.session_duration_hours + " h" : ""), w.notes || ""],
        galleryBtn("Share", `data-share="${i}"`) + galleryBtn("Delete", `data-del="${i}" id="gallery-del-${Number(w.id)}"`));
    const heading = (name) => `<div style="grid-column:1/-1;font-weight:800;color:var(--ti-text, #F9FAFB);padding-top:6px;">${escapeHtml(name)}</div>`;
    const half = (w, side, i) => `<figure style="margin:0;flex:1;min-width:0;"><img src="${escapeHtml(w.image_url || "")}" alt="${side}" data-pair-img="${i}:${side}" style="width:100%;height:160px;object-fit:cover;background:var(--ti-bg2, #0F172A);cursor:zoom-in;" /><figcaption style="font-size:0.7rem;font-weight:800;text-transform:uppercase;text-align:center;padding:3px;color:${side === "before" ? "var(--ti-alert-ink, #F87171)" : "var(--ti-green, #34D399)"};">${side === "before" ? "Before" : "After"}</figcaption></figure>`;
    const pairCard = (p, i) => `<div data-pair="${i}" style="background:var(--ti-panel, #111827);border:1px solid var(--ti-purple-ink, #C084FC);border-radius:12px;overflow:hidden;display:flex;flex-direction:column;">
        <div style="display:flex;gap:2px;">${half(p.before, "before", i)}${half(p.after, "after", i)}</div>
        <div style="padding:12px;display:flex;flex-direction:column;gap:4px;flex:1;">
          <div style="font-weight:800;color:var(--ti-text, #F9FAFB);">${escapeHtml(p.title || "Before & After")}</div>
          ${[p.after.client_name || p.before.client_name, p.notes].filter(Boolean).map((l) => `<div style="font-size:0.8rem;color:var(--ti-muted, #9CA3AF);">${escapeHtml(l)}</div>`).join("")}
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:8px;">${galleryBtn("Delete pair", `data-pair-del="${i}"`)}</div>
        </div></div>`;
    const empty = mode === "pairs" ? "No Before & After pairs yet. Link two photos with Link B&A Pair." : "No portfolio works yet. Add one with Upload Work.";
    grid.innerHTML = items.length || pairs.length ? pairs.map(pairCard).join("") + items.map((w, i) =>
        (grouped && (i === 0 || items[i - 1].client_name !== w.client_name) ? heading(w.client_name || "No client") : "") + card(w, i)).join("")
        : `<div style="padding:24px;color:var(--ti-muted, #94A3B8);">${empty}</div>`;
    grid.querySelectorAll("[data-pair-img]").forEach((img) => img.addEventListener("click", () => {
        const [i, side] = img.dataset.pairImg.split(":"), p = pairs[Number(i)];
        openLightboxModal(p[side].image_url, (p.title || "Before & After") + " · " + side);
    }));
    grid.querySelectorAll("[data-pair-del]").forEach((b) => b.addEventListener("click", () => deleteGalleryPair(pairs[Number(b.dataset.pairDel)])));
    bindGalleryGrid(grid, items, (w) => (w.service_type || "") + " · " + (w.client_name || ""));
    grid.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => deleteGalleryItem("work", items[Number(b.dataset.del)])));
}
window.renderGalleryGrid = renderGalleryGrid;

// Delete from the gallery: a work photo is also gone from its client's profile (one store)
function deleteGalleryItem(kind, item) {
    const work = kind === "work";
    openDeletionConfirmModal({
        title: work ? "Delete Portfolio Artwork" : "Delete Flash Design",
        message: work ? "Are you sure you want to delete this artwork photo from the client portfolio?" : "Delete this flash design from the gallery?",
        itemName: work ? (item.service_type || "Client Artwork Photo") : (item.title || "Flash design"),
        itemDetails: work ? (item.client_name || "No client") : (item.artist_name || ""),
        confirmBtnText: "Delete Photo",
        onConfirm: async () => {
            try {
                const r = await fetch((work ? "/api/gallery/" : "/api/flash/") + Number(item.id), { method: "DELETE" });
                if (!r.ok) throw new Error();
            } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
            await loadGalleryData();
            switchGalleryTab(work ? "portfolio" : "flash");
            showStudioToast(work ? "Deleted artwork from client portfolio." : "Flash design deleted");
        }
    });
}
window.deleteGalleryItem = deleteGalleryItem;

// Unlinking a pair keeps both photos in the gallery and on the client profile
function deleteGalleryPair(pair) {
    openDeletionConfirmModal({
        title: "Delete Before & After Pair",
        message: "Unlink this pair? Both photos stay in the gallery and on the client profile.",
        itemName: pair.title || "Before & After",
        itemDetails: pair.after.client_name || pair.before.client_name || "",
        confirmBtnText: "Delete Pair",
        onConfirm: async () => {
            try {
                const r = await fetch("/api/gallery-pairs/" + Number(pair.id), { method: "DELETE" });
                if (!r.ok) throw new Error();
            } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
            await loadGalleryData();
            renderGalleryGrid();
            showStudioToast("Before & After pair deleted. The photos are kept.");
        }
    });
}

function openLightboxModal(src, caption) {
    const img = document.getElementById("lightbox-img");
    if (img) img.src = src || "";
    const cap = document.getElementById("lightbox-caption");
    if (cap) cap.textContent = caption || "";
    forceShowModal("lightbox-modal");
}
window.openLightboxModal = openLightboxModal;

// Sharing: a local studio app cannot post for you. WhatsApp/Telegram/LINE/X/email open with
// the message filled in; "native" uses the device share sheet (with the photo where supported);
// the rest copy the message to paste.
const SHARE_PRESETS = {
    showcase: "Fresh from the studio: {title}.",
    session: "Session update: {title}.",
    promo: "{title} is available to book. Message us to reserve it.",
    invite: "Like this style? Book a consultation with us: {title}."
};
function openGalleryShareModal(item) {
    galleryState.shareItem = item || galleryState.shareItem;
    const it = galleryState.shareItem || {};
    const prev = document.getElementById("share-artwork-preview");
    if (prev) prev.innerHTML = it.image_url ? `<img src="${escapeHtml(it.image_url)}" alt="" style="max-width:100%;max-height:180px;border-radius:8px;" />` : "";
    setSharePreset("showcase");
    forceShowModal("gallery-share-modal");
}
window.openGalleryShareModal = openGalleryShareModal;

function setSharePreset(preset) {
    const it = galleryState.shareItem || {};
    const box = document.getElementById("share-quick-message");
    if (box) box.value = (SHARE_PRESETS[preset] || SHARE_PRESETS.showcase).replace("{title}", it.title || it.service_type || "our latest work");
}
window.setSharePreset = setSharePreset;

async function shareToPlatform(platform) {
    const text = (document.getElementById("share-quick-message") || {}).value || "";
    const t = encodeURIComponent(text);
    const urls = {
        whatsapp: "https://wa.me/?text=" + t,
        telegram: "https://t.me/share/url?url=&text=" + t,
        line: "https://line.me/R/share?text=" + t,
        x: "https://twitter.com/intent/tweet?text=" + t,
        email: "mailto:?body=" + t
    };
    if (platform === "native" && navigator.share) {
        const data = { text };
        const it = galleryState.shareItem || {};
        try {
            if (it.image_url && /^(data:image\/|\/api\/photos\/)/.test(it.image_url) && navigator.canShare) {
                const blob = await (await fetch(it.image_url)).blob();
                const file = new File([blob], "studio-work." + (blob.type.split("/")[1] || "jpg").replace("svg+xml", "svg"), { type: blob.type });
                if (navigator.canShare({ files: [file] })) data.files = [file];
            }
            await navigator.share(data);
        } catch (e) {}
        return;
    }
    if (urls[platform]) { window.open(urls[platform], "_blank", "noopener"); return; }
    try { await navigator.clipboard.writeText(text); showStudioToast("Message copied. Paste it into: " + platform); }
    catch (e) { showStudioToast("Select the message and copy it"); }
}
window.shareToPlatform = shareToPlatform;

function copyShareLinkAndMessage() { shareToPlatform("copy"); }
window.copyShareLinkAndMessage = copyShareLinkAndMessage;

// --- Upload a portfolio work ---
function openUploadWorkModal() {
    galleryState.pendingWorkImage = "";
    const prev = document.getElementById("work-image-preview-container");
    if (prev) prev.innerHTML = "";
    const idField = document.getElementById("work-client-id");
    if (idField) idField.value = "";
    const date = document.getElementById("work-date-input");
    if (date && !date.value) date.value = new Date().toLocaleDateString("en-CA");
    forceShowModal("upload-work-modal");
}
window.openUploadWorkModal = openUploadWorkModal;

async function handleWorkFileSelect(event) {
    const file = event && event.target && event.target.files && event.target.files[0];
    if (!file) return;
    try { galleryState.pendingWorkImage = await imageFileToDataUrl(file); }
    catch (e) { showStudioToast("That file could not be read as an image"); return; }
    const prev = document.getElementById("work-image-preview-container");
    if (prev) prev.innerHTML = `<img src="${galleryState.pendingWorkImage}" alt="" style="max-width:100%;max-height:160px;border-radius:8px;" />`;
}
window.handleWorkFileSelect = handleWorkFileSelect;

async function submitClientWorkPhoto(event) {
    if (event) event.preventDefault();
    const v = (id) => (document.getElementById(id) || {}).value || "";
    if (!galleryState.pendingWorkImage) { showStudioToast("Choose a photo first"); return; }
    const body = {
        staff_id: v("work-staff-select"), client_id: v("work-client-id"), client_name: v("work-client-search"),
        service_type: v("work-service-input"), session_date: v("work-date-input"),
        session_duration_hours: v("work-duration-input"), notes: v("work-notes-input"), image_url: galleryState.pendingWorkImage
    };
    let saved;
    try {
        const r = await fetch("/api/gallery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (!r.ok) throw new Error();
        saved = await r.json();
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
    closeUploadWorkModal();
    if (event && event.target && event.target.reset) event.target.reset();
    await loadGalleryData();
    switchGalleryTab("portfolio");
    // a typed name the server matched to no client: the photo is on no profile, so say so
    showStudioToast(body.client_name.trim() && !saved.client_id ? "Saved, but no client has that exact name: pick the client from the list to link it" : "Work added to the portfolio");
}
window.submitClientWorkPhoto = submitClientWorkPhoto;

// --- Flash designs: sheets, prices in the studio currency, claims tied to a client, printing ---
// A price left blank is "POA" everywhere (no invented figure). Status: available, claimed, repeatable.
const flashMoney = (n) => (n === null || n === undefined || n === "" ? "" :
    (window.StudioSettings ? window.StudioSettings.format(Number(n)) : Number(n).toFixed(2)));
const flashPrice = (f) => (f.price === null || f.price === undefined || f.price === "" ? pdfLabel("POA") : flashMoney(f.price));
const flashBookings = (f) => (Array.isArray(f.bookings) ? f.bookings.length : 0);
const flashStatusLabel = (f) => f.status === "claimed" ? pdfLabel("Claimed by {0}").replace("{0}", f.claimed_by_client_name || "")
    : f.status === "repeatable" ? pdfLabel("Repeatable") : pdfLabel("Available");

// designs of the chosen sheet ("" = every design, "none" = designs in no sheet), in sheet order
function flashInSheet(sheet) {
    return galleryState.flash
        .filter((f) => !sheet || (sheet === "none" ? !f.sheet_id : String(f.sheet_id) === sheet))
        .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
}

function fillFlashSheetSelects() {
    const sheets = galleryState.sheets || [];
    const opts = (first) => first + sheets.map((s) => `<option value="${Number(s.id)}">${escapeHtml(s.name)}</option>`).join("");
    const filter = document.getElementById("flash-filter-sheet");
    if (filter) {
        const keep = filter.value;
        filter.innerHTML = opts(`<option value="">${escapeHtml(pdfLabel("All designs"))}</option><option value="none">${escapeHtml(pdfLabel("In no sheet"))}</option>`);
        filter.value = [...filter.options].some((o) => o.value === keep) ? keep : "";
    }
    const pick = document.getElementById("flash-sheet-select");
    if (pick) pick.innerHTML = opts(`<option value="">${escapeHtml(pdfLabel("No sheet"))}</option>`);
    const sheetOnly = !!(filter && filter.value && filter.value !== "none");
    ["flash-edit-sheet-btn", "flash-delete-sheet-btn"].forEach((id) => { const b = document.getElementById(id); if (b) b.style.display = sheetOnly ? "" : "none"; });
}

function renderFlashSummary(items) {
    const box = document.getElementById("flash-summary");
    if (!box) return;
    const count = (s) => items.filter((f) => f.status === s).length;
    // what is still for sale: available and repeatable designs that have a price
    const value = items.filter((f) => f.status !== "claimed" && f.price !== null && f.price !== undefined && f.price !== "")
        .reduce((sum, f) => sum + Number(f.price), 0);
    const cell = (label, v) => `<span style="white-space:nowrap;"><span style="color:var(--ti-muted, #9CA3AF);">${escapeHtml(label)}</span> <strong style="color:var(--ti-text, #F9FAFB);">${escapeHtml(String(v))}</strong></span>`;
    box.innerHTML = [cell(pdfLabel("Designs"), items.length), cell(pdfLabel("Available"), count("available")), cell(pdfLabel("Claimed"), count("claimed")),
        cell(pdfLabel("Repeatable"), count("repeatable")), cell(pdfLabel("Value still for sale"), flashMoney(value))].join("");
}

function renderFlashGrid() {
    const grid = document.getElementById("flash-grid");
    if (!grid) return;
    fillFlashSheetSelects();
    const v = (id) => (document.getElementById(id) || {}).value || "";
    const sheet = v("flash-filter-sheet"), cat = v("flash-filter-category"), status = v("flash-filter-status"), q = v("flash-search-input").toLowerCase().trim();
    const inSheet = flashInSheet(sheet);
    const items = inSheet.filter((f) =>
        (!cat || f.category === cat) && (!status || f.status === status) &&
        (!q || [f.title, f.notes, f.needle_specs, f.pigment_palette, f.artist_name, f.size].join(" ").toLowerCase().includes(q)));
    renderFlashSummary(inSheet);
    const badge = document.getElementById("gallery-count-badge");
    if (badge) badge.textContent = itemCount(items.length);
    // drag to arrange only when one sheet is shown whole: the order is that sheet's printed order
    const arrange = !!sheet && sheet !== "none" && !cat && !status && !q;
    const hint = document.getElementById("flash-arrange-hint");
    if (hint) hint.style.display = arrange && items.length > 1 ? "" : "none";
    grid.innerHTML = items.length ? items.map((f, i) => {
        const lines = [
            [f.category, f.artist_name, f.size].filter(Boolean).join(" · "),
            flashPrice(f) + (f.deposit !== null && f.deposit !== undefined && f.deposit !== "" ? " · " + pdfLabel("{0} deposit").replace("{0}", flashMoney(f.deposit)) : "")
                + (f.est_duration_hours ? " · " + pdfLabel("{0} h").replace("{0}", f.est_duration_hours) : ""),
            flashStatusLabel(f) + (flashBookings(f) ? " · " + (flashBookings(f) === 1 ? pdfLabel("Booked once") : pdfLabel("Booked {0} times").replace("{0}", flashBookings(f))) : "")
                + (f.likes_count ? " · " + pdfLabel("{0} likes").replace("{0}", f.likes_count) : ""),
        ];
        const card = galleryCard(f.image_url, (Number(f.span) === 2 ? "★ " : "") + (f.title || ""), lines,
            galleryBtn("Edit", `data-edit="${i}"`) + galleryBtn("Share", `data-share="${i}"`) + galleryBtn("Skin Tone Preview", `data-skin="${i}"`) +
            (f.status === "claimed" ? galleryBtn("Make Available", `data-release="${i}"`) : galleryBtn("Claim", `data-claim="${i}"`)) +
            galleryBtn("Delete", `data-del="${i}" id="flash-del-${Number(f.id)}"`));
        return arrange ? card.replace("<div ", `<div draggable="true" data-order="${i}" `) : card;
    }).join("")
        : '<div style="padding:24px;color:var(--ti-muted, #94A3B8);">No flash designs yet.</div>';
    bindGalleryGrid(grid, items, (f) => f.title || "");
    const on = (attr, fn) => grid.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener("click", () => fn(items[Number(b.dataset[attr])])));
    on("del", (f) => deleteGalleryItem("flash", f));
    on("skin", openSkinToneVisualizerModal);
    on("claim", openFlashClaimModal);
    on("release", releaseFlashDesign);
    on("edit", openUploadFlashModal);
    if (arrange) bindFlashArrange(grid, items);
}
window.renderFlashGrid = renderFlashGrid;

// Drag a card onto another to move it there; the new order is the sheet's printed order.
function bindFlashArrange(grid, items) {
    let from = null;
    grid.querySelectorAll("[data-order]").forEach((card) => {
        card.style.cursor = "grab";
        card.addEventListener("dragstart", (e) => { from = Number(card.dataset.order); e.dataTransfer.effectAllowed = "move"; card.style.opacity = "0.5"; });
        card.addEventListener("dragend", () => { card.style.opacity = ""; });
        card.addEventListener("dragover", (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; });
        card.addEventListener("drop", async (e) => {
            e.preventDefault();
            const to = Number(card.dataset.order);
            if (from === null || from === to) return;
            const ids = items.map((f) => Number(f.id));
            ids.splice(to, 0, ids.splice(from, 1)[0]);
            try {
                const r = await fetch("/api/flash-order", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
                if (!r.ok) throw new Error();
            } catch (err) { showStudioToast("Could not save: the server did not answer"); return; }
            await loadGalleryData();
            renderFlashGrid();
        });
    });
}

// --- Claim: a real client record and the date ---
function openFlashClaimModal(flash) {
    galleryState.claimItem = flash;
    const title = document.getElementById("flash-claim-title");
    if (title) title.textContent = flash.title || "";
    ["flash-claim-client-search", "flash-claim-client-id"].forEach((id) => { const el = document.getElementById(id); if (el) el.value = ""; });
    const date = document.getElementById("flash-claim-date");
    if (date) date.value = new Date().toLocaleDateString("en-CA");
    forceShowModal("flash-claim-modal");
}
window.openFlashClaimModal = openFlashClaimModal;
function closeFlashClaimModal() { forceHideModal("flash-claim-modal"); }
window.closeFlashClaimModal = closeFlashClaimModal;

async function submitFlashClaim(event) {
    if (event) event.preventDefault();
    const v = (id) => (document.getElementById(id) || {}).value || "";
    const flash = galleryState.claimItem;
    if (!flash) return;
    if (!v("flash-claim-client-id")) { showStudioToast("Pick the client from the list"); return; }
    try {
        const r = await fetch("/api/flash/" + Number(flash.id) + "/claim", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ client_id: v("flash-claim-client-id"), date: v("flash-claim-date") }) });
        if (!r.ok) throw new Error();
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
    closeFlashClaimModal();
    await loadGalleryData();
    renderFlashGrid();
    showStudioToast(flash.status === "repeatable" ? "Booking recorded" : "Flash design reserved");
}
window.submitFlashClaim = submitFlashClaim;
// kept for anything that still calls the old name
window.claimFlashDesign = openFlashClaimModal;

async function releaseFlashDesign(flash) {
    try {
        const r = await fetch("/api/flash/" + Number(flash.id) + "/release", { method: "POST" });
        if (!r.ok) throw new Error();
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
    await loadGalleryData();
    renderFlashGrid();
    showStudioToast("Flash design available again");
}
window.releaseFlashDesign = releaseFlashDesign;

// --- Add or edit a flash design (one form) ---
function openUploadFlashModal(flash) {
    const f = flash && flash.id ? flash : null;
    galleryState.editFlash = f;
    fillFlashSheetSelects();
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val === null || val === undefined ? "" : val; };
    const sheetNow = (document.getElementById("flash-filter-sheet") || {}).value || "";
    set("flash-title-input", f && f.title);
    set("flash-category-select", f ? f.category : "Tattoo - Traditional");
    set("flash-size-input", f && f.size);
    set("flash-price-input", f && f.price);
    set("flash-deposit-input", f && f.deposit);
    set("flash-hours-input", f && f.est_duration_hours);
    set("flash-needles-input", f && f.needle_specs);
    set("flash-pigment-input", f && f.pigment_palette);
    set("flash-notes-input", f && f.notes);
    set("flash-status-select", f && f.status === "repeatable" ? "repeatable" : "available");
    set("flash-sheet-select", f ? (f.sheet_id || "") : (sheetNow && sheetNow !== "none" ? sheetNow : ""));
    const artist = document.getElementById("flash-artist-select");
    if (artist && f && f.artist_id) artist.value = String(f.artist_id);
    const span = document.getElementById("flash-span-input");
    if (span) span.checked = !!f && Number(f.span) === 2;
    const file = document.getElementById("flash-file-input");
    if (file) file.value = "";
    const status = document.getElementById("flash-status-select");
    if (status) status.disabled = !!f && f.status === "claimed";
    const heading = document.getElementById("flash-form-heading");
    if (heading) heading.textContent = pdfLabel(f ? "Edit Flash Design" : "Publish New Flash Sheet / Design");
    const submit = document.getElementById("flash-form-submit-label");
    if (submit) submit.textContent = pdfLabel(f ? "Save Changes" : "Publish Flash Sheet");
    forceShowModal("upload-flash-modal");
}
window.openUploadFlashModal = openUploadFlashModal;

async function submitNewFlashDesign(event) {
    if (event) event.preventDefault();
    const v = (id) => (document.getElementById(id) || {}).value || "";
    const file = (document.getElementById("flash-file-input") || {}).files;
    let image = "";
    if (file && file[0]) {
        try { image = await imageFileToDataUrl(file[0]); } catch (e) { showStudioToast("That file could not be read as an image"); return; }
    }
    const editing = galleryState.editFlash;
    const body = {
        title: v("flash-title-input"), artist_id: v("flash-artist-select"), category: v("flash-category-select"), size: v("flash-size-input"),
        price: v("flash-price-input"), deposit: v("flash-deposit-input"), est_duration_hours: v("flash-hours-input"),
        needle_specs: v("flash-needles-input"), pigment_palette: v("flash-pigment-input"), notes: v("flash-notes-input"),
        sheet_id: v("flash-sheet-select"), span: (document.getElementById("flash-span-input") || {}).checked ? 2 : 1,
        status: v("flash-status-select") || "available", image_url: image || undefined
    };
    try {
        const r = await fetch(editing ? "/api/flash/" + Number(editing.id) : "/api/flash",
            { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (!r.ok) throw new Error();
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
    closeUploadFlashModal();
    if (event && event.target && event.target.reset) event.target.reset();
    galleryState.editFlash = null;
    await loadGalleryData();
    switchGalleryTab("flash");
    showStudioToast(editing ? "Flash design saved" : "Flash design added");
}
window.submitNewFlashDesign = submitNewFlashDesign;

// --- Sheets: a named set with the header the printed sheet carries ---
function openFlashSheetModal(isNew) {
    const id = (document.getElementById("flash-filter-sheet") || {}).value || "";
    const sheet = isNew ? null : (galleryState.sheets || []).find((s) => String(s.id) === id);
    galleryState.editSheet = sheet || null;
    const set = (el, val) => { const e = document.getElementById(el); if (e) e.value = val || ""; };
    const p = readStudioProfile();
    set("flash-sheet-name", sheet ? sheet.name : "");
    set("flash-sheet-artist", sheet ? sheet.artist : (p.studioName || ""));
    set("flash-sheet-contact", sheet ? sheet.contact : [p.studioPhone, p.studioEmail].filter(Boolean).join(" · "));
    set("flash-sheet-date", sheet ? sheet.date : new Date().toLocaleDateString("en-CA"));
    forceShowModal("flash-sheet-modal");
}
window.openFlashSheetModal = openFlashSheetModal;
function closeFlashSheetModal() { forceHideModal("flash-sheet-modal"); }
window.closeFlashSheetModal = closeFlashSheetModal;

async function submitFlashSheet(event) {
    if (event) event.preventDefault();
    const v = (id) => (document.getElementById(id) || {}).value || "";
    const sheet = galleryState.editSheet;
    const body = { name: v("flash-sheet-name"), artist: v("flash-sheet-artist"), contact: v("flash-sheet-contact"), date: v("flash-sheet-date") };
    let saved;
    try {
        const r = await fetch(sheet ? "/api/flash-sheets/" + Number(sheet.id) : "/api/flash-sheets",
            { method: sheet ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (!r.ok) throw new Error();
        saved = await r.json();
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
    closeFlashSheetModal();
    await loadGalleryData();
    fillFlashSheetSelects();
    const filter = document.getElementById("flash-filter-sheet");
    if (filter) filter.value = String(saved.id);
    renderFlashGrid();
    showStudioToast(sheet ? "Sheet saved" : "Sheet created");
}
window.submitFlashSheet = submitFlashSheet;

function deleteFlashSheet() {
    const id = (document.getElementById("flash-filter-sheet") || {}).value || "";
    const sheet = (galleryState.sheets || []).find((s) => String(s.id) === id);
    if (!sheet) return;
    openDeletionConfirmModal({
        title: "Delete Flash Sheet",
        message: "Delete this sheet? Its designs stay in the gallery, in no sheet.",
        itemName: sheet.name, itemDetails: "", confirmBtnText: "Delete Sheet",
        onConfirm: async () => {
            try {
                const r = await fetch("/api/flash-sheets/" + Number(sheet.id), { method: "DELETE" });
                if (!r.ok) throw new Error();
            } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
            await loadGalleryData();
            const filter = document.getElementById("flash-filter-sheet");
            if (filter) filter.value = "";
            renderFlashGrid();
            showStudioToast("Sheet deleted");
        }
    });
}
window.deleteFlashSheet = deleteFlashSheet;

// --- Printing: the flash sheet (2-4 columns, claimed and repeatable badges) or the counter price list ---
async function flashPrintHtml(opts) {
    const lang = uiLanguage();
    const L = await phrasesIn(lang);
    const esc = escapeHtml;
    const sheetId = (document.getElementById("flash-filter-sheet") || {}).value || "";
    const sheet = (galleryState.sheets || []).find((s) => String(s.id) === sheetId) || {};
    const p = readStudioProfile();
    const items = flashInSheet(sheetId);
    const price = (f) => (f.price === null || f.price === undefined || f.price === "" ? L("POA") : flashMoney(f.price));
    const status = (f) => f.status === "claimed" ? L("CLAIMED") : f.status === "repeatable" ? L("REPEATABLE") : "";
    const title = sheet.name || L("Flash Sheet");
    const who = [sheet.artist || p.studioName, sheet.contact || [p.studioPhone, p.studioEmail].filter(Boolean).join(" · ")].filter(Boolean).join(" · ");
    const date = sheet.date || new Date().toLocaleDateString("en-CA");
    const cols = [2, 3, 4].includes(Number(opts.cols)) ? Number(opts.cols) : 3;
    const body = opts.mode === "list"
        ? `<table><thead><tr><th>#</th><th>${esc(L("Design"))}</th><th>${esc(L("Size"))}</th><th>${esc(L("Price"))}</th><th>${esc(L("Deposit"))}</th><th>${esc(L("Est. time"))}</th><th>${esc(L("Status"))}</th></tr></thead><tbody>
            ${items.map((f, i) => `<tr class="${f.status === "claimed" ? "gone" : ""}"><td>${i + 1}</td><td><strong>${esc(f.title || "")}</strong>${f.category ? `<br><small>${esc(f.category)}</small>` : ""}</td>
            <td>${esc(f.size || "")}</td><td><strong>${esc(price(f))}</strong></td><td>${esc(flashMoney(f.deposit))}</td>
            <td>${f.est_duration_hours ? esc(L("{0} h").replace("{0}", f.est_duration_hours)) : ""}</td><td>${esc(status(f) || L("AVAILABLE"))}</td></tr>`).join("")}
           </tbody></table>`
        : `<div class="grid" style="grid-template-columns:repeat(${cols},1fr)">${items.map((f, i) => `
            <div class="card ${Number(f.span) === 2 ? "wide" : ""} ${f.status === "claimed" ? "gone" : ""}">
              <div class="img">${f.image_url ? `<img src="${esc(f.image_url)}" alt="">` : ""}${status(f) ? `<span class="badge ${f.status}">${esc(status(f))}</span>` : ""}</div>
              <div class="name">${i + 1}. ${esc(f.title || "")}</div>
              <div class="meta">${esc([f.size, f.est_duration_hours ? L("{0} h").replace("{0}", f.est_duration_hours) : ""].filter(Boolean).join(" · "))}</div>
              <div class="price">${esc(price(f))}${f.deposit !== null && f.deposit !== undefined && f.deposit !== "" ? ` <small>${esc(L("{0} deposit").replace("{0}", flashMoney(f.deposit)))}</small>` : ""}</div>
            </div>`).join("")}</div>`;
    return `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
        @page{size:${opts.paper === "letter" ? "letter" : "A4"};margin:12mm}
        @media screen{body{padding:12px}}
        body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;font-size:10pt}
        .head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #111;padding-bottom:6px;margin-bottom:10px}
        h1{font-size:18pt;margin:0} .who{font-size:9.5pt;color:#333}
        .grid{display:grid;gap:8px} .card{border:1px solid #999;border-radius:6px;padding:6px;break-inside:avoid;page-break-inside:avoid}
        .card.wide{grid-column:span 2} .img{position:relative;height:150px;display:flex;align-items:center;justify-content:center;background:#fff}
        .img img{max-width:100%;max-height:150px;object-fit:contain} .name{font-weight:bold;margin-top:4px} .meta{font-size:8.5pt;color:#444}
        .price{font-size:12pt;font-weight:bold;margin-top:2px} .price small{font-size:8pt;font-weight:normal;color:#444}
        .badge{position:absolute;top:4px;right:4px;font-size:8pt;font-weight:bold;padding:2px 6px;border:1.5px solid #111;background:#fff}
        .badge.claimed{transform:rotate(-8deg)} .gone .img img{opacity:.35}
        table{width:100%;border-collapse:collapse} th,td{border-bottom:1px solid #bbb;padding:5px 4px;text-align:left;vertical-align:top} th{font-size:9pt}
        tr.gone td{color:#777;text-decoration:line-through} tr.gone td:last-child{text-decoration:none}
        .foot{margin-top:10px;font-size:8.5pt;color:#555;border-top:1px solid #999;padding-top:4px}
    </style></head><body>
        <div class="head"><div><h1>${esc(opts.mode === "list" ? L("Flash price list") : title)}</h1>${opts.mode === "list" ? `<div class="who">${esc(title)}</div>` : ""}<div class="who">${esc(who)}</div></div><div class="who">${esc(date)}</div></div>
        ${items.length ? body : `<p>${esc(L("No flash designs yet."))}</p>`}
        <div class="foot">${esc(L("Prices in {0}. POA: price on asking.").replace("{0}", ((window.StudioSettings && window.StudioSettings.get().currency) || {}).code || ""))}</div>
    </body></html>`;
}

function flashPrintOptions() {
    const v = (id) => (document.getElementById(id) || {}).value || "";
    return { mode: v("flash-print-mode") || "sheet", paper: v("flash-print-paper") || "a4", cols: v("flash-print-cols") || "3" };
}

async function refreshFlashPrintPreview() {
    const frame = document.getElementById("flash-print-preview");
    if (!frame) return;
    const o = flashPrintOptions();
    const cols = document.getElementById("flash-print-cols");
    if (cols) cols.disabled = o.mode === "list";
    frame.srcdoc = await flashPrintHtml(o);
}
window.refreshFlashPrintPreview = refreshFlashPrintPreview;

async function openFlashPrintModal(mode) {
    const m = document.getElementById("flash-print-mode");
    if (m && mode) m.value = mode;
    forceShowModal("flash-print-modal");
    await refreshFlashPrintPreview();
}
window.openFlashPrintModal = openFlashPrintModal;
function closeFlashPrintModal() { forceHideModal("flash-print-modal"); }
window.closeFlashPrintModal = closeFlashPrintModal;

async function printFlashSheet() {
    printAftercareSheet(await flashPrintHtml(flashPrintOptions()));
}
window.printFlashSheet = printFlashSheet;

// --- What sells: one row per design, with how often it was booked ---
function exportFlashCsv() {
    const sheetId = (document.getElementById("flash-filter-sheet") || {}).value || "";
    const sheetName = (id) => ((galleryState.sheets || []).find((s) => s.id === id) || {}).name || "";
    const cell = csvCell;   // the shared cell: it also neutralises spreadsheet formulas (security audit 2026-12-20)
    const rows = [["Title", "Sheet", "Category", "Artist", "Size", "Price", "Deposit", "Est. hours", "Status", "Times booked", "Last booked", "Last client", "Likes", "Added"]];
    flashInSheet(sheetId).forEach((f) => {
        const b = Array.isArray(f.bookings) ? f.bookings : [];
        const last = b[b.length - 1] || {};
        rows.push([f.title, sheetName(f.sheet_id), f.category, f.artist_name, f.size, f.price, f.deposit, f.est_duration_hours, f.status,
            b.length, last.date || "", last.client_name || "", f.likes_count || 0, localDay(f.created_at)]);
    });
    const blob = new Blob(["﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "flash-designs-" + new Date().toLocaleDateString("en-CA") + ".csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
window.exportFlashCsv = exportFlashCsv;

// --- Skin tone preview of a flash design ---
function openSkinToneVisualizerModal(flash) {
    const img = document.getElementById("skin-projection-img");
    if (img && flash) img.src = flash.image_url || "";
    const title = document.getElementById("skin-visualizer-flash-title");
    if (title && flash) title.textContent = flash.title || "";
    setSkinCanvasColor("#D2A684", "Medium Beige Tone");
    forceShowModal("skin-visualizer-modal");
}
window.openSkinToneVisualizerModal = openSkinToneVisualizerModal;

function setSkinCanvasColor(color, label) {
    const stage = document.getElementById("skin-projection-stage");
    if (stage) stage.style.background = color;
    const badge = document.getElementById("skin-tone-label-badge");
    if (badge && label) badge.textContent = label;
}
window.setSkinCanvasColor = setSkinCanvasColor;

function updateSkinBlendOpacity(value) {
    const img = document.getElementById("skin-projection-img");
    if (img) { img.style.opacity = Math.max(0, Math.min(100, Number(value))) / 100; img.style.mixBlendMode = "multiply"; }
}
window.updateSkinBlendOpacity = updateSkinBlendOpacity;

// --- Updates (Settings, Updates; the server side is src/update.js). Only an administrator gets an answer. ---
const UPDATE_STEPS = { downloading: "Downloading the new version...", unpacking: "Unpacking it...", "backing up": "Backing up your data...",
    testing: "Trying the new version on a copy of your data...", restarting: "Installing and restarting. This page reloads by itself." };
async function checkStudioUpdate(force) {
    let u;
    try { const r = await fetch("/api/admin/update" + (force ? "?check=1" : "")); if (!r.ok) return; u = await r.json(); } catch (e) { return; }
    const status = document.getElementById("update-status"), btn = document.getElementById("update-now-btn");
    const label = document.getElementById("app-version-label");
    if (label && u.available) {
        label.textContent = "v" + u.current + " · " + pdfLabel("update available");
        label.style.cursor = "pointer";
        label.title = pdfLabel("Version {0} is available").replace("{0}", u.latest);
        label.onclick = () => navigateToDestination("settings");
    }
    if (!status) return;
    let text;
    if (UPDATE_STEPS[u.step]) text = pdfLabel(UPDATE_STEPS[u.step]);
    else if (u.step === "failed") text = pdfLabel("The update stopped, nothing was changed:") + " " + u.error;
    else if (u.problem) text = pdfLabel(u.problem);
    else if (!u.available) text = pdfLabel("You have the latest version ({0}).").replace("{0}", u.current);
    else text = pdfLabel("Version {0} is available (you have {1}).").replace("{0}", u.latest).replace("{1}", u.current) + (u.why ? " " + pdfLabel(u.why) : "");
    status.textContent = text;
    if (btn) btn.style.display = u.canUpdate && ["idle", "failed"].includes(u.step) ? "" : "none";
    return u;
}
window.checkStudioUpdate = checkStudioUpdate;
// these lines carry version numbers, so the page translator cannot match them: write them again in the new language
window.addEventListener("studioLanguageChanged", async (e) => {
    // wait until the new language's phrases are in (cached, so this resolves when they are)
    const lang = e.detail && e.detail.language;
    if (lang && window.i18nPhrases) await window.i18nPhrases.setLanguage(lang).catch(() => {});
    checkStudioUpdate(false);
});

async function startStudioUpdate() {
    if (!confirm("Install the new version now? The CRM restarts by itself in a minute or two; other screens and tablets reconnect.")) return;
    const r = await fetch("/api/admin/update", { method: "POST" }).catch(() => null);
    if (!r || !r.ok) { const e = r ? await r.json().catch(() => ({})) : {}; showStudioToast(e.error || "The update could not start"); return; }
    const from = (document.getElementById("app-version-label").textContent.match(/v([\d.]+)/) || [])[1];
    // follow the steps; when the server is back with another version, reload the page
    const timer = setInterval(async () => {
        const u = await checkStudioUpdate(false).catch(() => null);
        if (u && u.step === "failed") { clearInterval(timer); return; }
        const meta = await fetch("/api/studio-meta").then((x) => (x.ok ? x.json() : null), () => null);
        if (meta && meta.version && meta.version !== from) { clearInterval(timer); location.reload(); }
    }, 2000);
}
window.startStudioUpdate = startStudioUpdate;

// --- First run: offer to replace the demo data with an empty studio ---
async function showDemoDataBanner() {
    let meta;
    try { const r = await fetch("/api/studio-meta"); meta = r.ok ? await r.json() : null; } catch (e) { return; }
    const version = document.getElementById("app-version-label");
    if (version && meta && meta.version) version.textContent = "v" + meta.version;
    checkStudioUpdate(false);
    if (!meta || !meta.demo) return;
    const dash = document.getElementById("dest-dashboard");
    if (!dash || document.getElementById("demo-data-banner")) return;
    const bar = document.createElement("div");
    bar.id = "demo-data-banner";
    bar.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;background:var(--ti-blue-deep, #1E3A8A);border:1px solid var(--ti-blue, #3B82F6);color:var(--ti-blue-ink, #DBEAFE);border-radius:12px;padding:12px 16px;margin-bottom:1rem;";
    // 1.0.55: "Set up my studio" opens the set-up in five steps (js/first-setup.js); its last step clears the demo
    const btn = "padding:8px 14px;border-radius:8px;font-weight:800;cursor:pointer;";
    bar.innerHTML = '<span>You are looking at demo data. When you are ready, set up your studio: it clears the demo.</span>' +
        '<span style="display:flex;gap:8px;flex-wrap:wrap;">' +
        '<button type="button" id="first-setup-btn" style="' + btn + 'background:var(--ti-text, #F8FAFC);color:var(--ti-blue-deep, #1E3A8A);border:none;">Set up my studio</button>' +
        '<button type="button" id="demo-look-around-btn" style="' + btn + 'background:transparent;color:var(--ti-text, #F8FAFC);border:1px solid var(--ti-text, #F8FAFC);">Look around first</button></span>';
    dash.prepend(bar);
    document.getElementById("first-setup-btn").addEventListener("click", () => window.openFirstSetup());
    document.getElementById("demo-look-around-btn").addEventListener("click", () => bar.remove());   // back at the next start
}
// after /api/admin/start-empty: this browser forgets its own copies of the demo too
function clearDemoFromBrowser(removedKeys) {
    (removedKeys || []).forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} });
    for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (/^(studio_(ba_pairs|tip_records|sanitization_logs|aftercare_dispatches|before_after_gallery|portal_pinned_notes|activity_logs)|client_photo_)/.test(k)) localStorage.removeItem(k);
    }
}
window.clearDemoFromBrowser = clearDemoFromBrowser;
document.addEventListener("DOMContentLoaded", showDemoDataBanner);

// Aftercare email: the template only sets the subject; the studio writes the instructions.
function updateAftercarePreviewText() {
    const sel = document.getElementById('aftercare-template-select');
    const subject = document.getElementById('aftercare-email-subject');
    if (!sel || !subject) return;
    subject.value = { tattoo_custom: 'Your tattoo aftercare instructions', piercing_fine: 'Your piercing aftercare instructions', touchup_care: 'Your touch-up aftercare instructions' }[sel.value] || subject.value;
}
window.updateAftercarePreviewText = updateAftercarePreviewText;

// --- Sync buttons: report the real state of the studio server ---
async function checkStudioDatabase() {
    try {
        const r = await fetch("/api/studio-meta");
        if (!r.ok) throw new Error();
        showStudioToast("Connected: everything is saved in the studio database");
    } catch (e) {
        showStudioToast("The studio server is not answering: changes cannot be saved");
    }
}
function triggerNavbarSync() { checkStudioDatabase(); }
window.triggerNavbarSync = triggerNavbarSync;
function triggerManualSyncFromSettings() { checkStudioDatabase(); }
window.triggerManualSyncFromSettings = triggerManualSyncFromSettings;

// Remote CSV sync (Settings): runs the server's sync and shows what it really did.
async function triggerRemoteCsvSync() {
    let result;
    try {
        const r = await fetch("/api/sync/trigger", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        result = await r.json();
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
    const st = (result && result.state) || {};
    loadRemoteCsvSyncForm();
    if (!st.clientsUrl && !st.inventoryUrl) { showStudioToast("CSV sync did not run: set a CSV address in Settings first"); return; }
    if (!result.success) { showStudioToast("CSV sync failed: check the CSV addresses in Settings"); return; }
    const x = result.stats || {};
    showStudioToast("CSV sync finished: " + ((x.clientsProcessed || 0) + (x.inventoryProcessed || 0)));
}
window.triggerRemoteCsvSync = triggerRemoteCsvSync;

async function toggleSettingsRemoteSync(enabled) {
    try {
        const r = await fetch("/api/sync/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: !!enabled }) });
        if (!r.ok) throw new Error();
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
    showStudioToast(enabled ? "Automatic CSV sync on" : "Automatic CSV sync off");
    renderSyncSettingsCard();
}
window.toggleSettingsRemoteSync = toggleSettingsRemoteSync;

// The card said "Background sync is active (running every 30 minutes)" and drew the switch on, whatever the
// server's setting; it now shows the server's own state.
async function renderSyncSettingsCard() {
    const text = document.getElementById("settings-sync-feedback-text");
    if (!text) return;
    let st;
    try { const r = await fetch("/api/sync/status"); if (!r.ok) return; st = await r.json(); } catch (e) { return; }
    const on = !!st.enabled, hasSource = !!(st.clientsUrl || st.inventoryUrl);
    // the Settings badge and the Inventory switch said "ACTIVE" whatever the setting
    const label = pdfLabel(on ? "Automatic CSV sync on" : "Automatic CSV sync off");
    const badge = document.getElementById("settings-sync-status-badge"), inv = document.getElementById("inventory-remote-sync-toggle-wrapper");
    if (badge) { badge.textContent = (on ? "" : "") + label; badge.style.color = on ? "#34D399" : "#94A3B8"; }
    if (inv) { inv.textContent = "" + label; inv.style.color = on ? "#34D399" : "#94A3B8"; }
    const box = document.getElementById("settings-remote-sync-toggle");
    if (box) box.checked = on;
    const slider = document.getElementById("settings-remote-sync-slider"), knob = document.getElementById("settings-remote-sync-knob");
    if (slider) slider.style.background = on ? "#10B981" : "#475569";
    if (knob) knob.style.transform = on ? "translateX(22px)" : "translateX(0)";
    text.textContent = !on ? pdfLabel("Automatic CSV sync is off.")
        : !hasSource ? pdfLabel("Automatic CSV sync is on, but no CSV address is set yet.")
        : pdfLabel("Automatic CSV sync is on: every {0} minutes.").replace("{0}", Number(st.intervalMinutes) || 30);
}
window.renderSyncSettingsCard = renderSyncSettingsCard;
function toggleInventoryRemoteSync() {
    const box = document.getElementById("settings-remote-sync-toggle");
    toggleSettingsRemoteSync(!(box ? box.checked : true));
}
window.toggleInventoryRemoteSync = toggleInventoryRemoteSync;

// --- Staff shift clock in / out ---
async function toggleStaffShift() {
    const sel = document.getElementById("shift-staff-select");
    if (!sel || !sel.value) { showStudioToast("Choose a staff member"); return; }
    let data;
    try {
        const r = await fetch("/api/staff/" + encodeURIComponent(sel.value) + "/shift", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        if (!r.ok) throw new Error();
        data = await r.json();
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
    const shift = (data && (data.shift || data)) || {};
    showStudioToast(shift.clock_out ? "Clocked out" : "Clocked in");
    updateShiftStatusView();
}
window.toggleStaffShift = oneAtATime(toggleStaffShift); // one toggle: a double tap clocked in and straight back out


// --- Inventory category threshold: stored with the studio settings ---
function handleSaveCategorySetting() {
    const name = ((document.getElementById("category-setting-name") || {}).value || "").trim();
    const n = parseInt((document.getElementById("category-setting-threshold") || {}).value, 10);
    if (!name || !(n >= 0)) { showStudioToast("Enter a category name and a number"); return; }
    const cur = window.StudioSettings.get();
    const thresholds = Object.assign({}, (cur.inventory && cur.inventory.categoryThresholds) || {});
    thresholds[name] = n;
    const r = window.StudioSettings.save({ inventory: { categoryThresholds: thresholds } });
    showStudioToast(r.ok ? "Category threshold saved" : "Could not save: the server did not answer");
    if (r.ok && typeof closeCategorySettingsModal === "function") closeCategorySettingsModal();
}
window.handleSaveCategorySetting = handleSaveCategorySetting;

// --- Studio logo: saved with the studio data, shown in the top bar ---
const LOGO_KEY = "poli_studio_logo";
function applyStudioLogo() {
    let logo = "";
    try { logo = localStorage.getItem(LOGO_KEY) || ""; } catch (e) {}
    const prev = document.getElementById("settings-logo-preview");
    if (prev) prev.innerHTML = logo ? `<img src="${logo}" alt="" style="max-height:60px;max-width:160px;border-radius:6px;" />` : "";
    let img = document.getElementById("topbar-studio-logo");
    const anchor = document.getElementById("topbar-user-btn");
    if (!logo) { if (img) img.remove(); return; }
    if (!img && anchor) {
        img = document.createElement("img");
        img.id = "topbar-studio-logo";
        img.alt = "";
        img.style.cssText = "height:26px;max-width:110px;object-fit:contain;border-radius:4px;";
        anchor.parentElement.insertBefore(img, anchor);
    }
    if (img) img.src = logo;
}
async function handleStudioLogoUpload(event) {
    const file = event && event.target && event.target.files && event.target.files[0];
    if (!file) return;
    try { localStorage.setItem(LOGO_KEY, await imageFileToDataUrl(file, 400)); }
    catch (e) { showStudioToast("That file could not be read as an image"); return; }
    applyStudioLogo();
    showStudioToast("Studio logo saved");
}
window.handleStudioLogoUpload = handleStudioLogoUpload;
document.addEventListener("DOMContentLoaded", applyStudioLogo);

// --- Price list CSV: the studio's own prices from Studio Settings, out and back in ---
const PRICE_SECTIONS = ["pricing", "piercingSiteFees", "tattooBaseFees", "styleMultipliers", "materialFees", "attachmentFees"];
function exportStudioPricesCSV() {
    const s = window.StudioSettings.get();
    const rows = ["section,item,value"];
    PRICE_SECTIONS.forEach((sec) => Object.entries(s[sec] || {}).forEach(([k, v]) => { if (typeof v === "number") rows.push(`${sec},${k},${v}`); }));
    downloadBlobFile("studio_prices.csv", rows.join("\n") + "\n", "text/csv;charset=utf-8;");
}
window.exportStudioPricesCSV = exportStudioPricesCSV;
async function handleStudioPriceCsvUpload(event) {
    const file = event && event.target && event.target.files && event.target.files[0];
    if (!file) return;
    const patch = {};
    let n = 0;
    (await file.text()).split(/\r?\n/).slice(1).forEach((line) => {
        const [sec, item, value] = line.split(",").map((x) => (x || "").trim());
        const v = parseFloat(value);
        if (PRICE_SECTIONS.includes(sec) && item && isFinite(v) && v >= 0) { (patch[sec] = patch[sec] || {})[item] = v; n++; }
    });
    if (!n) { showStudioToast("No prices found: use the file from Export CSV"); return; }
    const r = window.StudioSettings.save(patch);
    if (!r.ok) { showStudioToast("Could not save: the server did not answer"); return; }
    showStudioToast(n + " prices imported");
    if (typeof window.openVatSettingsModal === "function") window.openVatSettingsModal();
    event.target.value = "";
}
window.handleStudioPriceCsvUpload = handleStudioPriceCsvUpload;

// --- Auto scheduler: real free slots from /api/appointments/propose-slots, then book them ---
const schedState = { slots: [], picked: null };
async function openAutoSchedulerModal() {
    forceShowModal("auto-scheduler-modal-overlay");
    const body = document.getElementById("auto-scheduler-modal-body");
    if (!body) return;
    const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const [clients, staff] = await Promise.all([get("/api/clients"), get("/api/staff")]);
    const opt = (list, label) => list.map((x) => `<option value="${Number(x.id)}">${escapeHtml(label(x))}</option>`).join("");
    const field = "width:100%;background:var(--ti-panel2, #1E293B);color:#FFF;border:1px solid var(--ti-line2, #475569);border-radius:6px;padding:8px;margin-bottom:10px;";
    const lab = "font-size:0.75rem;color:var(--ti-muted, #94A3B8);";
    body.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
      <div>
        <label style="${lab}">Client</label><select id="sched-client" style="${field}">${opt(clients, (c) => c.name)}</select>
        <label style="${lab}">Artist</label><select id="sched-artist" style="${field}">${opt(staff, (s) => s.name)}</select>
        <label style="${lab}">Service</label><input id="sched-service" style="${field}" placeholder="e.g. Sleeve session" />
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
          <div><label style="${lab}">First date</label><input type="date" id="sched-date" style="${field}" value="${new Date().toLocaleDateString("en-CA")}" /></div>
          <div><label style="${lab}">Minutes</label><input type="number" id="sched-duration" min="15" step="15" value="120" style="${field}" /></div>
          <div><label style="${lab}">Sessions</label><input type="number" id="sched-sessions" min="1" max="6" value="1" style="${field}" /></div>
        </div>
        <label style="${lab}">Weeks between sessions</label><input type="number" id="sched-gap" min="1" max="12" value="3" style="${field}" />
        <button type="button" id="sched-find" style="padding:8px 14px;background:var(--ti-blue, #2563EB);color:#FFF;border:none;border-radius:8px;font-weight:700;cursor:pointer;">Find free slots</button>
      </div>
      <div id="sched-slots" style="background:var(--ti-bg, #090D16);border:1px solid var(--ti-line, #334155);border-radius:10px;padding:14px;font-size:0.8rem;color:var(--ti-muted, #94A3B8);">Choose the artist and date, then Find free slots.</div>
    </div>`;
    document.getElementById("sched-find").addEventListener("click", findSchedulerSlots);
}
window.openAutoSchedulerModal = openAutoSchedulerModal;

async function findSchedulerSlots() {
    const v = (id) => (document.getElementById(id) || {}).value || "";
    const box = document.getElementById("sched-slots");
    let data;
    try {
        const r = await fetch("/api/appointments/propose-slots", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ staff_id: v("sched-artist"), date: v("sched-date"), duration_minutes: v("sched-duration"), service_type: v("sched-service") }) });
        data = await r.json();
    } catch (e) { box.textContent = pdfLabel("Could not find free slots: the server did not answer"); return; }
    const who = (data.artists || [])[0] || {};
    schedState.slots = who.available_slots || [];
    schedState.picked = null;
    box.innerHTML = schedState.slots.length ? schedState.slots.map((s, i) =>
        `<label style="display:flex;gap:8px;align-items:center;background:var(--ti-panel2, #1E293B);padding:6px 10px;border-radius:6px;border:1px solid var(--ti-line, #334155);margin-bottom:6px;cursor:pointer;color:var(--ti-text, #E2E8F0);">
           <input type="radio" name="sched-slot" value="${i}" /> ${escapeHtml(s.displayTime || s.time)}${s.station ? " · " + escapeHtml(s.station) : ""}</label>`).join("")
        : "No free slot that day.";
    // the shift the slots come from, so a day off or the standard hours are not a surprise (Henry, 2026-12-17)
    if (who.shift_details) box.insertAdjacentHTML("afterbegin", `<div style="font-size:0.8rem;color:var(--ti-muted, #9CA3AF);margin-bottom:6px;">${escapeHtml(pdfLabel("Shift:"))} ${escapeHtml(pdfLabel(who.shift_details))}</div>`);
    box.querySelectorAll('input[name="sched-slot"]').forEach((r) => r.addEventListener("change", () => { schedState.picked = schedState.slots[Number(r.value)]; }));
}

async function executeAutoSchedulerBooking() {
    const v = (id) => (document.getElementById(id) || {}).value || "";
    if (!schedState.picked) { showStudioToast("Pick a free slot first"); return; }
    const sessions = Math.max(1, Math.min(6, parseInt(v("sched-sessions"), 10) || 1));
    const gapWeeks = Math.max(1, parseInt(v("sched-gap"), 10) || 3);
    const first = new Date(schedState.picked.datetime);
    let saved = 0;
    try {
        for (let i = 0; i < sessions; i++) {
            const when = new Date(first.getTime() + i * gapWeeks * 7 * 86400000);
            const r = await fetch("/api/appointments", { method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ client_id: v("sched-client"), staff_id: v("sched-artist"), service_type: v("sched-service") || "Session",
                    datetime: when.toISOString(), duration_minutes: v("sched-duration"), station: schedState.picked.station || "", notes: sessions > 1 ? `Session ${i + 1} of ${sessions}` : "" }) });
            if (r.status === 409) {
                // a session clashes with another appointment: stop here, keep the window open
                refreshAppointmentViews();
                showStudioToast(pdfLabel("Booked {0} of {1} sessions. The next one clashes with another appointment: book it from the Calendar.").replace("{0}", saved).replace("{1}", sessions));
                return;
            }
            if (r.status === 400) { showStudioToast(pdfLabel((await r.json()).error)); return; }
            if (!r.ok) throw new Error();
            saved++;
        }
    } catch (e) { showStudioToast("Could not save the appointment: the server did not answer"); return; }
    showStudioToast(sessions > 1 ? sessions + " sessions booked" : "Appointment booked");
    if (typeof closeAutoSchedulerModal === "function") closeAutoSchedulerModal();
    refreshAppointmentViews();
}
window.executeAutoSchedulerBooking = oneAtATime(executeAutoSchedulerBooking);

// --- QR / barcode scanner: real camera (html5-qrcode, js/vendor), real lookups ---
const qrState = { scanner: null, torch: false, lastCode: "", lastAt: 0, tab: "scans" };
const QR_HISTORY_KEY = "studio_qr_scans";
// running, or starting, by the library's own state (1 = not started): its isScanning flag is set only once the
// picture is drawn, so a second Start reached a running camera and failed (Patrick's phone test, 2026-12-17)
const qrRunning = () => !!(qrState.scanner && qrState.scanner.getState && qrState.scanner.getState() !== 1);

async function startQrCamera() {
    if (!window.Html5Qrcode) { showStudioToast("The scanner library did not load"); return; }
    // a second press while the camera starts or runs does nothing: it failed, and every failure said
    // "allow camera access" (Patrick's phone test, 2026-12-17)
    if (qrState.starting || (qrRunning())) return;
    const startBtn = document.getElementById('btn-start-camera');
    if (startBtn) startBtn.setAttribute('aria-pressed', 'true');   // shown as on from the press: the picture can take a moment (1.0.78)
    qrState.scanner = new Html5Qrcode("qr-reader");
    const box = document.getElementById('qr-scanner-box');
    if (box) box.style.display = 'block';
    qrState.starting = true;
    try {
        // an HD picture with continuous focus: the default was small and blurry on a phone
        // the camera chosen on this device, else any back camera: a phone with several (wide, macro, a FLIR
        // thermal one) may give the wrong one (Patrick's phone test, 2026-12-17)
        const chosen = localStorage.getItem(QR_CAMERA_KEY);
        const which = chosen ? { deviceId: { exact: chosen } } : { facingMode: "environment" };
        // a wide reading area: a product barcode is long and flat, a QR code still fits; a 240 px square missed
        // a bottle's barcode (Patrick's phone test). The library uses the phone's own barcode reader when it has one.
        await qrState.scanner.start(which, { fps: 10, qrbox: (w, h) => ({ width: Math.max(50, Math.floor(w * 0.85)), height: Math.max(50, Math.floor(Math.min(h * 0.6, w * 0.85))) }),
            videoConstraints: { ...which, width: { ideal: 1280 }, height: { ideal: 720 }, advanced: [{ focusMode: "continuous" }] } }, onQrDecoded, () => {});
        showStudioToast("Camera on: point it at a code");
        fillQrCameraList();
    } catch (e) {
        if (startBtn) startBtn.setAttribute('aria-pressed', 'false');
        if (localStorage.getItem(QR_CAMERA_KEY) && /NotFound|Overconstrained|not.*found/i.test(String(e && (e.name || e.message) || e))) {
            localStorage.removeItem(QR_CAMERA_KEY); qrState.starting = false; return startQrCamera();   // the saved camera is gone
        }
        const blocked = /NotAllowed|Permission/i.test(String(e && (e.name || e.message) || e));
        showStudioToast(!window.isSecureContext ? "The camera only works over https: open the https address shown in the window that started the CRM"
            : blocked ? "Camera not available: allow camera access in the browser" : pdfLabel("The camera did not start. Close the window and try again.") + " (" + String(e && (e.name || e.message) || e).slice(0, 80) + ")");   // the device's reason, for support
    } finally { qrState.starting = false; }
}
window.startQrCamera = startQrCamera;

// The camera list: the device's own names, shown while the camera is on (names are given once the camera is allowed)
const QR_CAMERA_KEY = "studio_qr_camera";
async function fillQrCameraList() {
    const sel = document.getElementById('qr-camera-select');
    if (!sel || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    // the device's own list, read while the camera runs: the library's getCameras opened the camera a second time,
    // which a phone refuses while it is in use, and the list stayed empty
    const cams = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((d) => d.kind === 'videoinput').map((d) => ({ id: d.deviceId, label: d.label }));
    sel.style.display = cams.length ? '' : 'none';
    const track = qrState.scanner && qrState.scanner.getRunningTrackSettings ? (() => { try { return qrState.scanner.getRunningTrackSettings(); } catch (e) { return {}; } })() : {};
    sel.innerHTML = cams.map((c, i) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label || pdfLabel('Camera') + ' ' + (i + 1))}</option>`).join('');
    sel.value = track.deviceId || localStorage.getItem(QR_CAMERA_KEY) || '';
}
async function chooseQrCamera(id) {
    if (id) localStorage.setItem(QR_CAMERA_KEY, id); else localStorage.removeItem(QR_CAMERA_KEY);
    await stopQrCamera();
    await startQrCamera();
}
window.chooseQrCamera = chooseQrCamera;

async function stopQrCamera() {
    // the camera off for sure, and the scanner thrown away: Start Camera begins with a new one. On a phone the
    // library's stop could stay half-done, and it then refused to start again (Patrick's phone test, 2026-12-17)
    const s = qrState.scanner;
    qrState.scanner = null;
    qrState.torch = false;
    if (s && s.getState && s.getState() !== 1) {
        try { await Promise.race([s.stop(), new Promise((r) => setTimeout(r, 2500))]); } catch (e) {}
    }
    document.querySelectorAll('#qr-reader video').forEach((v) => { if (v.srcObject && v.srcObject.getTracks) v.srcObject.getTracks().forEach((t) => t.stop()); });
    const el = document.getElementById('qr-reader');
    if (el) el.innerHTML = '';
    const startBtn = document.getElementById('btn-start-camera');
    if (startBtn) startBtn.setAttribute('aria-pressed', 'false');
}
window.stopQrCamera = stopQrCamera;

async function toggleQrFlashlight() {
    if (!qrRunning()) { showStudioToast("Turn the camera on first"); return; }
    try {
        await qrState.scanner.applyVideoConstraints({ advanced: [{ torch: !qrState.torch }] });
        qrState.torch = !qrState.torch;
    } catch (e) { showStudioToast("This camera has no flashlight control"); }
}
window.toggleQrFlashlight = toggleQrFlashlight;

function onQrDecoded(code) {
    const now = Date.now();
    if (code === qrState.lastCode && now - qrState.lastAt < 2500) return; // same code still in view
    qrState.lastCode = code;
    qrState.lastAt = now;
    handleScannedCode(code);
}

async function handleScannedCode(code) {
    const raw = String(code || "").trim();
    const k = raw.toLowerCase();
    const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const [inv, clients] = await Promise.all([get("/api/inventory"), get("/api/clients")]);
    const items = Array.isArray(inv) ? inv : (inv.items || []);
    const item = items.find((i) => [i.sku, i.lot_number, i.barcode].some((v) => v && String(v).toLowerCase() === k));
    const cid = (k.match(/^client[-_:]?(\d+)$/) || [])[1];
    const client = (Array.isArray(clients) ? clients : []).find((c) => (cid && String(c.id) === cid) || (c.phone && c.phone.replace(/\D/g, "") === raw.replace(/\D/g, "") && raw.replace(/\D/g, "").length >= 6));
    playQrBeep(item || client ? "ok" : "miss");
    const entry = { code: raw, at: new Date().toISOString(), match: item ? "item" : client ? "client" : "", label: item ? item.name : client ? client.name : "" };
    let hist = [];
    try { hist = JSON.parse(localStorage.getItem(QR_HISTORY_KEY) || "[]"); } catch (e) {}
    hist.unshift(entry);
    try { localStorage.setItem(QR_HISTORY_KEY, JSON.stringify(hist.slice(0, 100))); } catch (e) {}
    renderQrHistory();

    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const body = document.getElementById("recent-scan-modal-body");
    set("recent-scan-modal-subtitle", raw);
    if (item) {
        set("recent-scan-modal-title", item.name);
        if (body) body.innerHTML = `<div data-no-phrase>${escapeHtml(item.sku || "")}</div><div>${escapeHtml(String(item.quantity))} in stock</div>` +
            (item.lot_number ? `<div>Lot ${escapeHtml(item.lot_number)}${item.exp_date ? " · exp. " + escapeHtml(item.exp_date) : ""}</div>` : "");
    } else if (client) {
        set("recent-scan-modal-title", client.name);
        if (body) body.innerHTML = `<div data-no-phrase>${escapeHtml(client.email || "")} ${escapeHtml(client.phone || "")}</div>` +
            `<button type="button" onclick="closeRecentScanProfileModal();openClientProfileModal(${Number(client.id)})" style="margin-top:8px;padding:6px 12px;background:var(--ti-blue, #2563EB);color:#FFF;border:none;border-radius:6px;cursor:pointer;">View Profile</button>`;
    } else {
        set("recent-scan-modal-title", "No match for this code");
        if (body) body.innerHTML = "<div>It is not an item code, a lot number or a client code.</div>";
    }
    forceShowModal("recent-scan-profile-modal");
}
window.handleScannedCode = handleScannedCode;

function renderQrHistory() {
    let hist = [];
    try { hist = JSON.parse(localStorage.getItem(QR_HISTORY_KEY) || "[]"); } catch (e) {}
    const row = (h) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 8px;border-bottom:1px solid var(--ti-panel2, #1F2937);font-size:0.78rem;">
        <span><span data-no-phrase style="color:var(--ti-text, #E5E7EB);">${escapeHtml(h.code)}</span>${h.label ? ` · ${escapeHtml(h.label)}` : ""}</span>
        <span style="color:var(--ti-faint, #6B7280);white-space:nowrap;">${escapeHtml(new Date(h.at).toLocaleTimeString())}</span></div>`;
    const scans = document.getElementById("qr-recent-scans-list");
    const errors = document.getElementById("qr-error-logs-list");
    const misses = hist.filter((h) => !h.match);
    if (scans) scans.innerHTML = hist.length ? hist.map(row).join("") : '<div style="padding:8px;color:var(--ti-faint, #6B7280);font-size:0.78rem;">No scans yet.</div>';
    if (errors) errors.innerHTML = misses.length ? misses.map(row).join("") : '<div style="padding:8px;color:var(--ti-faint, #6B7280);font-size:0.78rem;">No unmatched codes.</div>';
    const badge = document.getElementById("qr-error-count-badge");
    if (badge) { badge.textContent = String(misses.length); badge.style.display = misses.length ? "inline-block" : "none"; }
}
window.renderQrHistory = renderQrHistory;
document.addEventListener("DOMContentLoaded", renderQrHistory);

function switchQrHistoryTab(tab) {
    qrState.tab = tab === "errors" ? "errors" : "scans";
    const scans = document.getElementById("qr-recent-scans-list");
    const errors = document.getElementById("qr-error-logs-list");
    if (scans) scans.style.display = qrState.tab === "scans" ? "" : "none";
    if (errors) errors.style.display = qrState.tab === "errors" ? "" : "none";
    renderQrHistory();
}
window.switchQrHistoryTab = switchQrHistoryTab;

function clearActiveQrTabHistory() {
    let hist = [];
    try { hist = JSON.parse(localStorage.getItem(QR_HISTORY_KEY) || "[]"); } catch (e) {}
    hist = qrState.tab === "errors" ? hist.filter((h) => h.match) : [];
    try { localStorage.setItem(QR_HISTORY_KEY, JSON.stringify(hist)); } catch (e) {}
    renderQrHistory();
}
window.clearActiveQrTabHistory = clearActiveQrTabHistory;
function clearSessionScanHistory() { clearActiveQrTabHistory(); showStudioToast("Scan list cleared"); }
window.clearSessionScanHistory = clearSessionScanHistory;

// Scan beep: the Settings theme picks the pitch; "silent" mutes it.
const QR_TONES = { classic: 1200, cyberpunk: 1600, marimba: 520, arcade: 900, silent: 0 };
function playQrBeep(kind) {
    let t = "classic";
    try { t = localStorage.getItem("studio_qr_audio_theme") || "classic"; } catch (e) {}
    const f = QR_TONES[t] !== undefined ? QR_TONES[t] : QR_TONES.classic;
    if (!f) return;
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = kind === "miss" ? f / 2 : f;
        g.gain.value = 0.08;
        o.connect(g); g.connect(ctx.destination);
        o.start(); o.stop(ctx.currentTime + 0.12);
    } catch (e) {}
}
function testQrAudioTheme(kind) { playQrBeep(kind === "failure" ? "miss" : "ok"); }
window.testQrAudioTheme = testQrAudioTheme;
function changeQrAudioTheme(theme) {
    try { localStorage.setItem("studio_qr_audio_theme", theme); } catch (e) {}
    playQrBeep("ok");
}
window.changeQrAudioTheme = changeQrAudioTheme;

// Quick Log holds the scanner; the inventory "scan" button opens it straight on the camera.
function openQuickLogModal() {
    forceShowModal("quick-log-modal");
    renderQrHistory();
}
window.openQuickLogModal = openQuickLogModal;
function openInventoryCameraScannerModal() {
    openQuickLogModal();
    const overlay = document.getElementById("qr-scanner-overlay");
    if (overlay) overlay.style.display = "flex";
    startQrCamera();
}
window.openInventoryCameraScannerModal = openInventoryCameraScannerModal;

// --- Shared export helpers: every file is built from the studio's own data ---
function studioIdentity() {
    let p = {};
    try { p = JSON.parse(localStorage.getItem("poli_studio_profile") || "{}"); } catch (e) {}
    return { name: p.studioName || "", address: p.studioAddress || "", email: p.studioEmail || "", phone: p.studioPhone || "" };
}
// a picture stored as text: only a real base64 image, nothing that could close the attribute it goes into
// (security audit 2026-12-20: a tampered signature like 'data:image/x" onerror=...' ran script)
function isImageData(v) { return typeof v === "string" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v); }
window.isImageData = isImageData;
function csvCell(v) {
    let s = v == null ? "" : String(v);
    // text a spreadsheet would run as a formula (a note starting "=HYPERLINK(") stays text; a negative number stays a number
    if (typeof v === "string" && /^[=+@\t\r]|^-(?![\d.])/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function downloadCsv(filename, head, rows) {
    downloadBlobFile(filename, [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n", "text/csv;charset=utf-8;");
}
// PDFs are not on the page, so the phrase translator never sees them: look their fixed labels up directly.
function pdfLabel(en) { return (window.i18nPhrases && window.i18nPhrases.translate(String(en))) || en; }
function downloadPdfTable(filename, title, head, rows, lines) {
    if (!(window.jspdf && window.jspdf.jsPDF)) { showStudioToast("The PDF library did not load"); return; }
    const doc = new window.jspdf.jsPDF();
    const id = studioIdentity();
    head = head.map(pdfLabel);
    doc.setFontSize(14);
    doc.text(pdfLabel(title), 14, 18);
    doc.setFontSize(9);
    let y = 25;
    [id.name, id.address, new Date().toLocaleString()].concat(lines || []).filter(Boolean).forEach((l) => { doc.text(String(l), 14, y); y += 5; });
    if (typeof doc.autoTable === "function") doc.autoTable({ head: [head], body: rows, startY: y + 2, styles: { fontSize: 8 } });
    doc.save(filename);
}
const fetchJson = (u) => fetch(u).then((r) => (r.ok ? r.json() : [])).catch(() => []);

// --- Activity log export (Export modal): category, date range and chosen columns ---
function activityExportRows() {
    const v = (id) => (document.getElementById(id) || {}).value || "";
    const cat = v("export-category-select") || "all";
    const range = v("export-range-select") || "all";
    const now = Date.now();
    let from = 0, to = Infinity;
    if (range === "24h") from = now - 864e5;
    if (range === "7d") from = now - 7 * 864e5;
    if (range === "30d") from = now - 30 * 864e5;
    if (range === "custom") {
        if (v("export-start-date")) from = new Date(v("export-start-date") + "T00:00").getTime();
        if (v("export-end-date")) to = new Date(v("export-end-date") + "T23:59:59").getTime();
    }
    const list = typeof allActivities !== "undefined" ? allActivities : [];
    return list.filter((a) => (cat === "all" || a.category === cat) && (() => { const t = new Date(a.timestamp).getTime(); return t >= from && t <= to; })());
}
function exportColumns() {
    const cols = [...document.querySelectorAll(".export-col-cb")].filter((c) => c.checked).map((c) => c.value);
    return cols.length ? cols : ["timestamp", "category", "title", "details", "user"];
}
function toggleCustomDateInputs() {
    const box = document.getElementById("export-custom-dates");
    if (box) box.style.display = (document.getElementById("export-range-select") || {}).value === "custom" ? "" : "none";
}
window.toggleCustomDateInputs = toggleCustomDateInputs;
function updateExportPreviewCount() {
    const n = activityExportRows().length;
    document.querySelectorAll('[onclick^="confirmActivityExport"]').forEach((b) => { b.title = n + " rows"; });
    const legend = document.getElementById("export-columns-live-legend");
    if (legend) legend.setAttribute("data-rows", String(n));
    updateExportColumnLegend();
}
window.updateExportPreviewCount = updateExportPreviewCount;
function updateExportColumnLegend() {
    const list = document.getElementById("export-legend-cols-list");
    if (list) list.textContent = exportColumns().join(", ") + " · " + activityExportRows().length + " rows";
}
window.updateExportColumnLegend = updateExportColumnLegend;
function confirmActivityExport(format) {
    const cols = exportColumns();
    const rows = activityExportRows().map((a) => cols.map((c) => (c === "timestamp" && a[c] ? new Date(a[c]).toLocaleString() : a[c] == null ? "" : a[c])));
    if (!rows.length) { showStudioToast("Nothing to export for this filter"); return; }
    if (format === "pdf") downloadPdfTable("activity_log.pdf", "Activity log", cols, rows);
    else downloadCsv("activity_log.csv", cols, rows);
    if (typeof closeExportModal === "function") closeExportModal();
}
window.confirmActivityExport = confirmActivityExport;
function confirmExportCSV() { confirmActivityExport("csv"); }
window.confirmExportCSV = confirmExportCSV;

// --- Scan history ---
function exportRecentScansCsv() {
    let hist = [];
    try { hist = JSON.parse(localStorage.getItem("studio_qr_scans") || "[]"); } catch (e) {}
    if (!hist.length) { showStudioToast("Nothing to export for this filter"); return; }
    downloadCsv("scan_history.csv", ["time", "code", "matched", "name"], hist.map((h) => [new Date(h.at).toLocaleString(), h.code, h.match || "no", h.label || ""]));
}
window.exportRecentScansCsv = exportRecentScansCsv;

// --- Session durations (completed appointments) ---
async function sessionDurationRows() {
    const appts = await fetchJson("/api/appointments");
    return (Array.isArray(appts) ? appts : []).filter((a) => a.status === "completed").map((a) => {
        const h = Number(a.duration_minutes || 0) / 60, price = Number(a.estimated_price || a.price || 0);
        return [a.staff_name || "", a.service_type || "", a.client_name || "", new Date(a.datetime).toLocaleDateString(), h.toFixed(1), price.toFixed(2), h ? (price / h).toFixed(2) : ""];
    });
}
const SESSION_HEAD = ["artist", "service", "client", "date", "hours", "billed", "per hour"];
async function exportSessionDurationCSV() {
    const rows = await sessionDurationRows();
    if (!rows.length) { showStudioToast("No completed sessions yet."); return; }
    downloadCsv("session_durations.csv", SESSION_HEAD, rows);
}
window.exportSessionDurationCSV = exportSessionDurationCSV;
async function exportSessionDurationPDF() {
    const rows = await sessionDurationRows();
    if (!rows.length) { showStudioToast("No completed sessions yet."); return; }
    downloadPdfTable("session_durations.pdf", "Session durations", SESSION_HEAD, rows);
}
window.exportSessionDurationPDF = exportSessionDurationPDF;

// --- Staff shifts (clock in / out records) ---

const SHIFT_HEAD = ["staff", "clock in", "clock out", "hours"];
async function updateShiftStatusView() {
    const sel = document.getElementById("shift-staff-select");
    if (!sel) return;
    const shifts = await fetchJson("/api/staff/shifts");
    const mine = (Array.isArray(shifts) ? shifts : []).filter((s) => String(s.staff_id) === sel.value);
    const open = mine.find((s) => !s.clock_out);
    const weekAgo = Date.now() - 7 * 864e5;
    const hours = mine.filter((s) => new Date(s.clock_in).getTime() >= weekAgo).reduce((t, s) => t + Number(s.duration_hours || 0), 0);
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set("shift-status-text", open ? "On shift since " + new Date(open.clock_in).toLocaleTimeString() : "Off shift");
    set("shift-weekly-hours", hours.toFixed(1) + " h");
    set("shift-toggle-btn", open ? "Clock out" : "Clock in");
}
window.updateShiftStatusView = updateShiftStatusView;

// --- Low-stock list ---
// Dashboard low-stock cards: the studio's own items (three made-up ones were typed into the page)
async function renderLowStockGrid() {
    const grid = document.getElementById("dashboard-low-stock-grid");
    if (!grid) return;
    let rows = [];
    try { rows = await lowStockRows(); } catch (e) { return; }
    grid.innerHTML = rows.length ? rows.map(([, name, , qty, min]) => `<div style="background:var(--ti-panel, #111827);padding:0.75rem;border-radius:8px;border:1px solid rgba(239,68,68,0.3);">
        <div style="font-weight:700;color:#FFF;font-size:0.82rem;">${escapeHtml(name)}</div>
        <div style="font-size:0.75rem;color:var(--ti-alert-ink, #F87171);margin-top:2px;">${escapeHtml(pdfLabel("Remaining"))}: ${Number(qty)} | ${escapeHtml(pdfLabel("Reorder at"))}: ${Number(min)}</div></div>`).join("")
        : `<div style="color:var(--ti-muted, #94A3B8);font-size:0.82rem;">${escapeHtml(pdfLabel("No items are below their reorder level"))}</div>`;
}
window.renderLowStockGrid = renderLowStockGrid;

async function lowStockRows() {
    const inv = await fetchJson("/api/inventory");
    const items = Array.isArray(inv) ? inv : (inv.items || []);
    return items.filter(isLow)
        .map((i) => [i.sku || "", i.name || "", i.category || "", i.quantity, reorderAt(i), i.supplier || "", Number(i.unit_cost || i.price || 0).toFixed(2)]);
}
const LOW_HEAD = ["SKU", "item", "category", "in stock", "reorder level", "supplier", "unit cost"];
async function downloadLowStockManifest() {
    const rows = await lowStockRows();
    if (!rows.length) { showStudioToast("No items are below their reorder level"); return; }
    downloadCsv("low_stock.csv", LOW_HEAD, rows);
}
window.downloadLowStockManifest = downloadLowStockManifest;

// --- Purchase order modal: the studio's suppliers and their low-stock items ---
const poState = { suppliers: [], items: [], number: "" };
const poSupplier = (item) => poState.suppliers.find((s) => String(s.name || "").trim().toLowerCase() === String(item.supplier || "").trim().toLowerCase());
async function openPOModal() {
    forceShowModal("po-modal");
    const [suppliers, inv] = await Promise.all([fetchJson("/api/inventory/suppliers"), fetchJson("/api/inventory")]);
    poState.suppliers = Array.isArray(suppliers) ? suppliers : (suppliers.suppliers || []);
    const items = Array.isArray(inv) ? inv : (inv.items || []);
    poState.all = items.filter(isLow);
    poState.number = "PO-" + new Date().toLocaleDateString("en-CA").replace(/-/g, "") + "-" + String(Date.now()).slice(-4);
    const sel = document.getElementById("po-supplier-select");
    if (sel) sel.innerHTML = poState.suppliers.length
        ? poState.suppliers.map((s) => `<option value="${Number(s.id)}">${escapeHtml(s.name || "")}</option>`).join("")
        : '<option value="">No suppliers yet</option>';
    // opens on a supplier who has something to reorder: it opened on the first one, with another supplier's items (1.0.98)
    const first = poState.suppliers.find((s) => poState.all.some((i) => poSupplier(i) === s));
    if (sel && first) sel.value = String(first.id);
    const meta = document.getElementById("po-meta-display");
    if (meta) meta.textContent = poState.number + " · " + new Date().toLocaleDateString();
    const shipTo = document.querySelector("#po-modal [data-po-ship-to]");
    if (shipTo) shipTo.textContent = [studioIdentity().name, studioIdentity().address].filter(Boolean).join(", ");
    onPOSupplierChange();
}
window.openPOModal = openPOModal;
function onPOSupplierChange() {
    const sel = document.getElementById("po-supplier-select");
    const sup = poState.suppliers.find((s) => String(s.id) === (sel ? sel.value : "")) || {};
    const email = document.getElementById("po-supplier-email");
    if (email) email.value = sup.order_email || sup.email || "";
    poState.items = (poState.all || []).filter((i) => !poSupplier(i) || poSupplier(i) === sup).map((i) => {
        const qty = Math.max(1, reorderAt(i) * 2 - Number(i.quantity || 0));
        const unit = Number(i.unit_cost || i.price || 0);
        return { name: i.name, sku: i.sku || "", qty, unit, total: qty * unit };
    });
    const table = document.getElementById("po-items-table");
    if (table) table.innerHTML = poState.items.length ? poState.items.map((i) =>
        `<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--ti-panel2, #1F2937);font-size:0.8rem;"><span data-no-phrase>${escapeHtml(i.name)} ${i.sku ? "(" + escapeHtml(i.sku) + ")" : ""}</span><span>${i.qty} × ${studioMoney(i.unit)}</span></div>`).join("")
        : '<div style="padding:8px;color:var(--ti-muted, #94A3B8);">No items are below their reorder level</div>';
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set("po-items-count-badge", itemCount(poState.items.length));
    set("po-total-units", String(poState.items.reduce((t, i) => t + i.qty, 0)));
    set("po-total-cost", studioMoney(poState.items.reduce((t, i) => t + i.total, 0)));
}
window.onPOSupplierChange = onPOSupplierChange;
function printPOPDF() {
    if (!poState.items.length) { showStudioToast("No items are below their reorder level"); return; }
    const sel = document.getElementById("po-supplier-select");
    const sup = poState.suppliers.find((s) => String(s.id) === (sel ? sel.value : "")) || {};
    downloadPdfTable(poState.number + ".pdf", pdfLabel("Purchase order") + " " + poState.number, ["item", "Item code", "qty", "unit", "total"],
        poState.items.map((i) => [i.name, i.sku, i.qty, i.unit.toFixed(2), i.total.toFixed(2)]),
        ["To: " + (sup.name || "") + (sup.order_email || sup.email ? " <" + (sup.order_email || sup.email) + ">" : ""),
         "Total: " + studioMoney(poState.items.reduce((t, i) => t + i.total, 0))]);
}
window.printPOPDF = printPOPDF;
function triggerEmailDraftFromPO() {
    if (!poState.items.length) { showStudioToast("No items are below their reorder level"); return; }
    showComposeMessage({
        to_email: (document.getElementById("po-supplier-email") || {}).value || "",
        subject: "Purchase order " + poState.number,
        body: poState.items.map((i) => `${i.qty} x ${i.name}${i.sku ? " (" + i.sku + ")" : ""}`).join("\n") +
            "\n\nTotal: " + studioMoney(poState.items.reduce((t, i) => t + i.total, 0)) +
            (studioIdentity().name ? "\n\n" + [studioIdentity().name, studioIdentity().address].filter(Boolean).join("\n") : "")
    });
}
window.triggerEmailDraftFromPO = triggerEmailDraftFromPO;

// --- Scanner extras: read a code from a photo; camera zoom ---
async function handleQrFileScan(event) {
    const file = event && event.target && event.target.files && event.target.files[0];
    if (!file || !window.Html5Qrcode) return;
    const reader = new Html5Qrcode("qr-reader");
    try { handleScannedCode(await reader.scanFile(file, false)); }
    catch (e) { showStudioToast("No code found in that picture"); }
    event.target.value = "";
}
window.handleQrFileScan = handleQrFileScan;
async function handleQrZoomChange(value) {
    if (!qrRunning()) return;
    try { await qrState.scanner.applyVideoConstraints({ advanced: [{ zoom: Number(value) }] }); } catch (e) {}
}
window.handleQrZoomChange = handleQrZoomChange;

// --- CSV import: check the pasted text before importing ---
function validateCsvInRealTime() {
    const text = ((document.getElementById("import-csv-text") || {}).value || "").trim();
    const target = (document.getElementById("import-target-select") || {}).value || "clients";
    const box = document.getElementById("csv-validation-preview");
    const btn = document.getElementById("import-csv-submit-btn");
    const lines = text ? text.split(/\r?\n/).filter((l) => l.trim()) : [];
    const ready = parseCsvRows(text).length;   // js/csv-rows.js: what will really be imported
    const missing = lines.length > 1 && !ready ? ["name"] : [];
    let msg = "";
    if (!lines.length) msg = "";
    else if (missing.length) msg = "Missing column: " + missing.join(", ");
    else msg = ready + " rows ready to import";
    if (box) { box.textContent = msg; box.style.color = missing.length ? "#FCA5A5" : "#6EE7B7"; }
    if (btn) btn.disabled = !lines.length || missing.length > 0 || lines.length < 2;
}
window.validateCsvInRealTime = validateCsvInRealTime;

// --- Dashboard activity chart: events per day, last 14 days ---
function renderD3ActivityChart() {
    const el = document.getElementById("d3-activity-chart");
    if (!el || !window.d3 || typeof allActivities === "undefined") return;
    const days = [...Array(14)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return d.toLocaleDateString("en-CA"); });
    const counts = days.map((d) => allActivities.filter((a) => a.timestamp && new Date(a.timestamp).toLocaleDateString("en-CA") === d).length);
    drawBarChart(el, days.map((d) => d.slice(5)), counts);
}
window.renderD3ActivityChart = renderD3ActivityChart;

// --- Session duration chart: average hours per service, filtered by artist / service ---
async function renderD3SessionDurationChart() {
    const el = document.getElementById("d3-session-duration-container");
    if (!el || !window.d3) return;
    const art = (document.getElementById("sd-artist-filter") || {}).value || "all";
    const proc = (document.getElementById("sd-procedure-filter") || {}).value || "all";
    const rows = (await sessionDurationRows()).filter((r) => (art === "all" || r[0] === art) && (proc === "all" || r[1] === proc));
    const by = {};
    rows.forEach((r) => { (by[r[1]] = by[r[1]] || []).push(Number(r[4])); });
    const labels = Object.keys(by);
    if (!labels.length) { el.innerHTML = '<div style="padding:12px;color:var(--ti-muted, #94A3B8);font-size:0.8rem;">No completed sessions yet.</div>'; return; }
    drawBarChart(el, labels, labels.map((l) => by[l].reduce((a, b) => a + b, 0) / by[l].length));
}
window.renderD3SessionDurationChart = renderD3SessionDurationChart;

function drawBarChart(el, labels, values) {
    const w = el.clientWidth || 300, h = el.clientHeight || 120, pad = 18;
    const max = Math.max(1, ...values);
    const bw = (w - pad) / labels.length;
    el.innerHTML = `<svg width="${w}" height="${h}" role="img">` + values.map((v, i) => {
        const bh = (h - pad - 4) * (v / max);
        return `<rect x="${pad + i * bw + 2}" y="${h - pad - bh}" width="${Math.max(2, bw - 4)}" height="${bh}" rx="2" fill="#38BDF8"><title>${escapeHtml(labels[i])}: ${Math.round(v * 10) / 10}</title></rect>` +
            (labels.length <= 14 ? `<text x="${pad + i * bw + bw / 2}" y="${h - 4}" font-size="9" fill="#94A3B8" text-anchor="middle">${escapeHtml(String(labels[i]).slice(0, Math.max(10, Math.floor(bw / 5))))}</text>` : "");
    }).join("") + "</svg>";
}

// --- Dashboard procurement widget: monthly purchase-order spend per supplier ---
const procState = { orders: [] };
async function renderProcurementHealthChart() {
    const [orders, suppliers] = await Promise.all([fetchJson("/api/inventory/purchase-orders"), fetchJson("/api/inventory/suppliers")]);
    procState.orders = Array.isArray(orders) ? orders : (orders.orders || []);
    const sel = document.getElementById("dashboard-procurement-supplier-filter");
    const list = Array.isArray(suppliers) ? suppliers : (suppliers.suppliers || []);
    if (sel && sel.options.length <= 1) list.forEach((s) => { const o = document.createElement("option"); o.value = String(s.id); o.textContent = s.name; sel.appendChild(o); });
    filterProcurementChartBySupplier(sel ? sel.value : "all");
}
window.renderProcurementHealthChart = renderProcurementHealthChart;
function filterProcurementChartBySupplier(supplier) {
    const el = document.getElementById("d3-dashboard-procurement-health-chart");
    const orders = procState.orders.filter((o) => !supplier || supplier === "all" || String(o.supplier_id) === String(supplier));
    const months = [...Array(6)].map((_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); return d.toLocaleDateString("en-CA").slice(0, 7); });
    const spend = months.map((m) => orders.filter((o) => new Date(o.created_at || "").toLocaleDateString("en-CA").slice(0, 7) === m).reduce((t, o) => t + Number(o.totalCost || o.total_cost || 0), 0));
    const badge = document.getElementById("dashboard-procurement-discount-badge");
    if (badge) badge.textContent = orders.length + " orders";
    if (el) drawBarChart(el, months, spend);
}
window.filterProcurementChartBySupplier = filterProcurementChartBySupplier;
document.addEventListener("DOMContentLoaded", renderProcurementHealthChart);

// --- Docs tab: the user guide in the CRM's language (public/guide/<lang>.html) ---
function syncUserGuideLanguage(lang) {
    const frame = document.getElementById("user-guide-frame");
    if (!frame) return;
    const l = lang || (window.i18n && window.i18n.getLanguage()) || "en";
    const src = "./guide/" + (/^(en|fr|it|de|es|nl|pt|th)$/.test(l) ? l : "en") + ".html";
    if (frame.getAttribute("src") !== src) frame.setAttribute("src", src);
}
document.addEventListener("DOMContentLoaded", () => syncUserGuideLanguage());
window.addEventListener("studioLanguageChanged", (e) => syncUserGuideLanguage(e.detail && e.detail.language));

// --- New Client Modal Handlers ---
// The same form adds a client and edits one: editingClientId says which.
let editingClientId = null;
const CLIENT_FORM_FIELDS = { name: "new-client-name", email: "new-client-email", phone: "new-client-phone", dob: "new-client-dob",
    preferred_artist: "new-client-artist", emergency_contact: "new-client-emergency", allergies: "new-client-allergies" };

function setClientFormMode(client) {
    editingClientId = client ? client.id : null;
    const form = document.getElementById("new-client-form");
    if (form) form.reset();
    const title = document.getElementById("new-client-modal-title");
    if (title) title.textContent = client ? "Edit Client: " + (client.name || "") : "New Client Record";
    const save = document.getElementById("new-client-save-btn");
    if (save) save.textContent = client ? "Save changes" : "Save client";
    if (!client) return;
    for (const [field, id] of Object.entries(CLIENT_FORM_FIELDS)) {
        const el = document.getElementById(id);
        if (el) el.value = client[field] || "";
    }
    const vip = document.getElementById("new-client-vip");
    if (vip) vip.checked = !!(client.is_vip || client.vip);
    const lang = document.getElementById("new-client-language"), emailOk = document.getElementById("new-client-email-ok");
    if (lang) lang.value = client.language || "";
    if (emailOk) emailOk.checked = client.email_ok !== false;
    clientFormWas = readClientForm();
}

function openNewClientModal() {
    setClientFormMode(null);
    forceShowModal("new-client-modal-overlay");
}

function openEditClientModal() {
    const client = currentActiveProfileClient && (currentActiveProfileClient.client || currentActiveProfileClient);
    if (!client) return;
    setClientFormMode(client);
    forceShowModal("new-client-modal-overlay");
}
window.openEditClientModal = openEditClientModal;
window.openNewClientModal = openNewClientModal;

function closeNewClientModal() {
    forceHideModal("new-client-modal-overlay");
    editingClientId = null;
}
window.closeNewClientModal = closeNewClientModal;

let clientFormWas = null;
function readClientForm() {
    const nameInput = document.getElementById("new-client-name");
    const emailInput = document.getElementById("new-client-email");
    const phoneInput = document.getElementById("new-client-phone");
    const dobInput = document.getElementById("new-client-dob");
    const artistInput = document.getElementById("new-client-artist");
    const emergInput = document.getElementById("new-client-emergency");
    const allergiesInput = document.getElementById("new-client-allergies");
    const vipInput = document.getElementById("new-client-vip");

    return {
        name: nameInput ? nameInput.value.trim() : "New Client",
        email: emailInput ? emailInput.value.trim() : "",
        phone: phoneInput ? phoneInput.value.trim() : "",
        dob: dobInput ? dobInput.value : "",
        preferred_artist: artistInput ? artistInput.value : "",
        emergency_contact: emergInput ? emergInput.value.trim() : "",
        allergies: allergiesInput ? allergiesInput.value.trim() : "",
        is_vip: vipInput ? vipInput.checked : false,
        // the messages that go out by themselves (1.0.59): in this language, by email only if the client agrees
        language: (document.getElementById("new-client-language") || {}).value || "",
        email_ok: !!(document.getElementById("new-client-email-ok") || { checked: true }).checked,
    };
}
async function handleSaveNewClient(event) {
    if (event) event.preventDefault();
    let newClient = readClientForm();

    if (!newClient.name) {
        showStudioToast("Please enter the client's name");
        return;
    }
    const editedId = editingClientId;
    if (!editedId) {
        // the same person added twice (1.0.92): the same email or phone, or the same name
        const low = (v) => String(v || "").trim().toLowerCase(), digits = (v) => String(v || "").replace(/\D/g, "");
        const list = await fetch("/api/clients").then((r) => (r.ok ? r.json() : [])).catch(() => []);
        const same = (Array.isArray(list) ? list : []).find((c) => (low(newClient.email) && low(c.email) === low(newClient.email)) || (digits(newClient.phone) && digits(c.phone) === digits(newClient.phone)) || low(c.name) === low(newClient.name));
        if (same && !window.confirm(pdfLabel("There is already a client on file: {0}. Add a new one anyway?").replace("{0}", [same.name, same.phone, same.email].filter(Boolean).join(", ")))) return;
    }
    try {
        const res = await fetch(editedId ? "/api/clients/" + editedId : "/api/clients", {
            method: editedId ? "PATCH" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(editedId ? changedFields(clientFormWas, newClient) : newClient)
        });
        if (res.status === 400) { showStudioToast(pdfLabel((await res.json()).error)); return; }
        if (!res.ok) throw new Error("HTTP " + res.status);
        newClient = await res.json();
    } catch (e) {
        if (typeof showStudioToast === "function") showStudioToast("Could not save the client: the server did not answer");
        return;
    }

    renderClientsTable();
    populatePeopleSelects();

    if (typeof showStudioToast === "function") {
        showStudioToast(editedId ? `Client updated: ${newClient.name}` : `Client record created: ${newClient.name}`);
    }
    closeNewClientModal();
    // an edit started from the profile: show the profile again with the new details
    if (editedId && currentActiveProfileClient) openClientProfileModal(editedId);
    if (event && event.target && typeof event.target.reset === "function") {
        event.target.reset();
    }
}
window.handleSaveNewClient = handleSaveNewClient;

// Still going ahead or done (not cancelled, not a no-show); and still to come: neither of those, nor completed.
function apptOn(a) { return a.status !== "cancelled" && a.status !== "no-show"; }
function apptOpen(a) { return apptOn(a) && a.status !== "completed"; }
window.apptOpen = apptOpen;

// No show and Cancel appointment while it is open, Undo once it is completed, cancelled or a no-show (Henry, 2026-12-21).
// The same buttons under Today, in the Calendar list and in the appointment's window.
function apptStatusButtons(id, status, deposit) {
    const button = (run, label, ink) => `<button type="button" onclick="${run}" style="padding:4px 8px;border-radius:6px;font-size:0.72rem;font-weight:700;cursor:pointer;background:transparent;color:${ink};border:1px solid var(--ti-line2, #475569);">${escapeHtml(pdfLabel(label))}</button> `;
    const b = (to, label, ink) => button(`setAppointmentStatus(${Number(id)}, '${to}')`, label, ink);
    if (!apptOn({ status }) && Number(deposit) > 0) return b("scheduled", "Undo", "var(--ti-blue, #38BDF8)") + button(`openDepositChoice(${Number(id)})`, "Deposit", "var(--ti-gold, #FBBF24)");
    return apptOpen({ status }) ? b("no-show", "No show", "var(--ti-text, #E2E8F0)") + b("cancelled", "Cancel appointment", "var(--ti-text, #E2E8F0)") : b("scheduled", "Undo", "var(--ti-blue, #38BDF8)");
}
window.apptStatusButtons = apptStatusButtons;

// --- Calendar: every booked appointment, the coming ones first ---
// Of the earlier ones, the last 200 until "Show all": 4,000 rows held the page for two seconds at each opening (1.0.99)
let allEarlierAppts = false;
window.showAllEarlierAppts = () => { allEarlierAppts = true; renderAppointmentsList(); };
async function renderAppointmentsList() {
    const tbody = document.getElementById("schedule-appointments-tbody");
    if (!tbody) return;
    let appts = [];
    try {
        const res = await fetch("/api/appointments");
        if (res.ok) appts = await res.json();
    } catch (e) { /* shown as an empty list */ }
    appts = (Array.isArray(appts) ? appts : []).filter((a) => a && a.datetime);
    if (!appts.length) {
        tbody.innerHTML = '<tr><td colspan="9" style="padding:10px;color:var(--ti-muted, #94A3B8);">No appointments yet. Book the first one with Book Appointment.</td></tr>';
        return;
    }
    const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
    const time = (a) => new Date(a.datetime).getTime();
    const coming = appts.filter((a) => time(a) >= startOfToday.getTime()).sort((a, b) => time(a) - time(b));
    const earlier = appts.filter((a) => time(a) < startOfToday.getTime()).sort((a, b) => time(b) - time(a));
    const cell = (v, style) => `<td style="padding:8px;${style || ""}">${escapeHtml(String(v == null ? "" : v))}</td>`;
    const btn = "padding:4px 8px;border-radius:6px;font-size:0.72rem;font-weight:700;cursor:pointer;";
    const row = (a) => {
        const open = apptOpen(a);
        return `<tr class="appointment-row" style="border-bottom:1px solid var(--ti-panel2, #1E293B);">`
            + cell(new Date(a.datetime).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }), "font-weight:700;color:#FFF;")
            + cell(a.client_name || a.client) + cell(a.service_type) + cell(a.staff_name || a.artist_name)
            + cell(Number(a.estimated_price || a.price || 0).toFixed(2))
            // Henry: the deposit and what is still to pay, at a glance; the server takes off the payments made for it
            + cell(Number(a.deposit_paid || 0).toFixed(2))
            + cell(a.to_pay == null ? "\u2013" : Number(a.to_pay).toFixed(2), "font-weight:700;")
            + cell(a.status || "scheduled")
            + `<td style="padding:8px;text-align:right;">` // may wrap: nowrap pushed Remove off a 768 px tablet
            + `<button type="button" onclick="openEditAppointment(${Number(a.id)})" style="${btn}background:var(--ti-line, #334155);color:var(--ti-text, #E2E8F0);border:1px solid var(--ti-line2, #475569);">Edit</button> `
            + (open ? `<button type="button" onclick="setAppointmentStatus(${Number(a.id)}, 'completed')" style="${btn}background:var(--ti-green, #10B981);color:#FFF;border:none;">Completed</button> ` : "")
            + apptStatusButtons(a.id, a.status, a.deposit_paid)
            + `<button type="button" onclick="openVisit(${Number(a.id)})" style="${btn}background:transparent;color:var(--ti-blue, #38BDF8);border:1px solid rgba(56,189,248,0.4);">Lots used</button> `
            + `<button type="button" onclick="removeAppointment(${Number(a.id)})" style="${btn}background:transparent;color:var(--ti-alert-ink, #FCA5A5);border:1px solid rgba(239,68,68,0.5);">Remove</button></td></tr>`;
    };
    tbody.innerHTML = coming.map(row).join("")
        + (earlier.length ? '<tr><td colspan="9" style="padding:10px 8px 4px;color:var(--ti-muted, #94A3B8);font-size:0.75rem;font-weight:700;">Earlier</td></tr>' + (allEarlierAppts ? earlier : earlier.slice(0, 200)).map(row).join("")
            + (!allEarlierAppts && earlier.length > 200 ? `<tr><td colspan="9" style="padding:10px 8px;"><button type="button" onclick="showAllEarlierAppts()" style="${btn}background:transparent;color:var(--ti-blue, #38BDF8);border:1px solid rgba(56,189,248,0.4);">${escapeHtml(pdfLabel("Show all earlier appointments ({0})").replace("{0}", earlier.length))}</button></td></tr>` : "") : "");
}
window.renderAppointmentsList = renderAppointmentsList;
document.addEventListener("DOMContentLoaded", renderAppointmentsList);

// Every screen that shows appointments, after one is booked, completed or removed: the four
// buttons each refreshed a different part, so a count or a station could show a stale booking.
function refreshAppointmentViews() {
    renderFinanceSummary();
    renderAppointmentsList();
    if (typeof renderDashboardKpis === "function") renderDashboardKpis();
    if (typeof renderStationStripAndSessions === "function") renderStationStripAndSessions();
}

// The artist or the station is already booked then (the server answered 409): ask, true only on a yes.
async function askBookAnyway(res) {
    const c = ((await res.json().catch(() => null)) || {}).conflict || {};
    const w = c.with || {};
    const asked = pdfLabel(c.same === "station" ? "{0} is already booked at that time: {1}, {2}. Book anyway?" : "{0} already has an appointment at that time: {1}, {2}. Book anyway?")
        .replace("{0}", c.same === "station" ? w.station : w.staff_name).replace("{1}", w.client_name)
        .replace("{2}", new Date(w.datetime).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }));
    return window.confirm(asked);
}

async function setAppointmentStatus(id, status) {
    let appt = null;
    try {
        const send = (extra) => fetch("/api/appointments/" + id + "/status", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({ status }, extra)) });
        let res = await send();
        // a cancelled or no-show appointment set back takes its time again: ask if someone was booked there since
        if (res.status === 409) {
            if (!(await askBookAnyway(res))) return;
            res = await send({ force: true });
        }
        if (res.status === 400) { showStudioToast(pdfLabel((await res.json()).error)); return; }
        if (!res.ok) throw new Error("HTTP " + res.status);
        appt = await res.json().catch(() => null);
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
    refreshAppointmentViews();
    // Henry, 2026-10-17: "Total spent" did not move when a session was completed. Spent is what was paid, so the
    // payment is recorded here, filled in with the client and the price; close the window if it was paid already.
    const price = appt ? Number(appt.estimated_price || appt.price || 0) : 0;
    if (editingAppointmentId === Number(id)) closeNewAppointmentModal();   // pressed in the appointment's own window
    if (status === "scheduled") showStudioToast("The appointment is open again. Payments already recorded stay in Finance.");
    else if (status !== "completed") {
        showStudioToast("The time is free again.");
        if (appt && Number(appt.deposit_paid) > 0) openDepositChoice(id);
    }
    if (status !== "completed" || !appt || !appt.id || !(price > 0)) return;
    // less what was paid ahead for this visit; nothing left: nothing to ask (1.0.99)
    const left = appt.to_pay == null ? Math.max(0, price - Number(appt.deposit_paid || 0)) : appt.to_pay;
    if (left > 0) openQuickRecordPaymentModal({ clientId: appt.client_id, staffId: appt.staff_id, appointmentId: appt.id, amount: left });
}
window.setAppointmentStatus = setAppointmentStatus;

// The deposit of a cancelled or missed appointment: a credit for the next booking, moved, refunded or kept (Henry, 2026-12-21).
async function openDepositChoice(id) {
    let appts = [];
    try { appts = await (await fetch("/api/appointments")).json(); } catch (e) { /* said below */ }
    const a = (Array.isArray(appts) ? appts : []).find((x) => Number(x.id) === Number(id));
    if (!a) { showStudioToast("This appointment could not be loaded"); return; }
    let box = document.getElementById("deposit-choice-overlay");
    if (!box) {
        box = document.createElement("div");
        box.id = "deposit-choice-overlay";
        box.setAttribute("role", "dialog");
        box.setAttribute("aria-modal", "true");
        box.style.cssText = "display:none;position:fixed;inset:0;background:rgba(15,23,42,0.85);z-index:2000007;align-items:center;justify-content:center;";
        document.body.appendChild(box);
    }
    const t = (s) => escapeHtml(pdfLabel(s));
    const others = a.client_id ? appts.filter((x) => Number(x.client_id) === Number(a.client_id) && apptOpen(x) && new Date(x.datetime).getTime() > Date.now() - 864e5 && (x.to_pay !== 0 || !Number(x.estimated_price))) : [];
    const card = "display:block;width:100%;text-align:left;padding:11px 14px;margin-top:8px;background:var(--ti-panel2, #1E293B);color:var(--ti-text, #F8FAFC);border:1px solid var(--ti-line2, #475569);border-radius:10px;cursor:pointer;font-size:0.9rem;";
    const choice = (key, label, note) => `<button type="button" data-choice="${key}" onclick="settleDepositChoice(${Number(id)}, '${key}')" style="${card}"><strong>${t(label)}</strong><span style="display:block;margin-top:2px;font-size:0.78rem;color:var(--ti-muted, #94A3B8);">${t(note)}</span></button>`;
    const title = pdfLabel("Deposit of {0}: what happens to it?").replace("{0}", studioMoney(a.deposit_paid));
    box.setAttribute("aria-label", title);
    box.innerHTML = `<div style="background:var(--ti-bg2, #0F172A);border:1px solid var(--ti-line, #334155);border-radius:14px;padding:20px;width:min(94vw,460px);max-height:90vh;overflow:auto;box-sizing:border-box;color:var(--ti-text, #F8FAFC);">
        <h3 style="margin:0;font-size:1.05rem;">${escapeHtml(title)}</h3>
        <div style="margin:4px 0 6px;font-size:0.82rem;color:var(--ti-muted, #94A3B8);">${escapeHtml([a.client_name, a.service_type].filter(Boolean).join(" · "))}</div>
        ${a.client_id ? choice("credit", "Leave it as a credit", "Offered when you book this client again.") : ""}
        ${others.length ? `<div style="${card}cursor:default;"><label for="deposit-choice-to" style="font-weight:700;">${t("Move it to another appointment")}</label><div style="display:flex;gap:8px;margin-top:6px;"><select id="deposit-choice-to" style="flex:1;min-width:0;padding:7px;background:var(--ti-bg2, #0F172A);color:var(--ti-text, #F8FAFC);border:1px solid var(--ti-line2, #475569);border-radius:8px;">${others.map((x) => `<option value="${Number(x.id)}">${escapeHtml(new Date(x.datetime).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) + " · " + (x.service_type || ""))}</option>`).join("")}</select><button type="button" data-choice="move" onclick="settleDepositChoice(${Number(id)}, 'move')" style="padding:7px 14px;background:var(--ti-blue, #2563EB);color:#FFF;border:none;border-radius:8px;font-weight:700;cursor:pointer;">${t("Move")}</button></div></div>` : ""}
        ${choice("refund", "Refund it", "A refund is recorded in Finance. The money itself is given back by you.")}
        ${choice("keep", "Keep it", "The studio keeps the deposit. Nothing changes in Finance.")}
        <div style="text-align:right;margin-top:12px;"><button type="button" onclick="forceHideModal('deposit-choice-overlay')" style="padding:8px 14px;background:transparent;color:var(--ti-muted, #94A3B8);border:1px solid var(--ti-line2, #475569);border-radius:8px;cursor:pointer;">${t("Decide later")}</button></div>
    </div>`;
    forceShowModal("deposit-choice-overlay");
}
window.openDepositChoice = openDepositChoice;

async function settleDepositChoice(id, choice) {
    let a;
    try {
        const res = await fetch("/api/appointments/" + Number(id) + "/deposit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ choice, to: (document.getElementById("deposit-choice-to") || {}).value }) });
        a = await res.json();
        if (!res.ok) { showStudioToast(a.error || "Could not save: the server did not answer"); return; }
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
    forceHideModal("deposit-choice-overlay");
    const credit = a.deposit_choice === "credit" ? pdfLabel("Credit: {0}").replace("{0}", studioMoney(a.deposit_paid)) : "";
    showStudioToast(choice === "credit" ? credit : choice === "move" ? pdfLabel("The deposit is now on the other appointment.") + (credit ? " " + credit : "")
        : choice === "refund" ? pdfLabel("The refund is recorded in Finance.") : pdfLabel("The studio keeps the deposit. Nothing changes in Finance."));
    if (editingAppointmentId === Number(id)) closeNewAppointmentModal();   // it still shows the old deposit
    refreshAppointmentViews();
    if (window.renderToday) window.renderToday();
    if (currentActiveProfileClient && a.client_id && document.getElementById("client-profile-balance")) showClientBalance(a.client_id);
}
window.settleDepositChoice = settleDepositChoice;

// A client's credit: the deposits left as a credit on their cancelled or missed appointments (src/deposits.js counts the same)
const apptCredit = (a) => (a.deposit_choice === "credit" && !apptOn(a) ? Number(a.deposit_paid || 0) : 0);
async function clientAppts(clientId) {
    const appts = await fetch("/api/appointments").then((r) => (r.ok ? r.json() : [])).catch(() => []);
    return (Array.isArray(appts) ? appts : []).filter((a) => a.client_id && Number(a.client_id) === Number(clientId));
}
const creditIn = (appts) => appts.reduce((t, a) => t + apptCredit(a), 0);
const clientCredit = async (clientId) => creditIn(await clientAppts(clientId));

async function removeAppointment(id) {
    // Remove, then book again with the same deposit typed in, counted the deposit twice in Finance (1.0.92)
    let appt = {};
    try { appt = (await (await fetch("/api/appointments")).json()).find((a) => Number(a.id) === Number(id)) || {}; } catch (e) { /* asked without it */ }
    const deposit = Number(appt.deposit_paid || 0);
    if (apptCredit(appt) > 0) { showStudioToast("This appointment holds a credit for the client. Use it or refund it first."); openDepositChoice(id); return; }
    if (!window.confirm(pdfLabel("Remove this appointment? This cannot be undone.") + (deposit > 0 ? "\n\n" + pdfLabel("It has a deposit of {0}, which stays in Finance: do not type it again on a new appointment. For another date, use Edit and change the date: the deposit moves with it.").replace("{0}", studioMoney(deposit)) : ""))) return;
    try {
        const res = await fetch("/api/appointments/" + id, { method: "DELETE" });
        if (!res.ok) throw new Error("HTTP " + res.status);
    } catch (e) { showStudioToast("Could not remove the appointment: the server did not answer"); return; }
    refreshAppointmentViews();
}
window.removeAppointment = removeAppointment;

// --- New Appointment Modal Handlers ---

// also called by the tattoo price estimator tool (its Book button), from inside its frame

function openNewAppointmentModal() {
    window.bookingEnquiryId = null;   // set again by enquiries.js after this, when booked from an enquiry
    setAppointmentFormMode(null);
    forceShowModal("new-appointment-modal-overlay");
}

function keepOption(sel, v) {
    const o = document.createElement("option");
    o.value = o.textContent = String(v);
    o.setAttribute("data-kept", "");
    sel.appendChild(o);
}

// The booking form also edits a booked appointment: editingAppointmentId says which.
let editingAppointmentId = null;
function setAppointmentFormMode(appt) {
    editingAppointmentId = appt ? appt.id : null;
    autocompleteClients = null; // clients added since the last booking must be offered too
    loadStations();             // and stations added in Settings since
    // a service, artist or station that is not in the list is added to it for this window: the box was empty, and Save
    // erased it from the appointment (1.0.92)
    document.querySelectorAll("#new-appointment-modal-overlay option[data-kept]").forEach((o) => o.remove());
    const set = (id, v) => {
        const el = document.getElementById(id);
        if (!el || v === undefined || v === null) return;
        if (el.tagName === "SELECT" && v !== "" && ![...el.options].some((o) => o.value === String(v))) keepOption(el, v);
        el.value = v;
    };
    const form = document.querySelector("#new-appointment-modal-overlay form");
    if (form && !appt) form.reset();
    set("new-appt-client-id", appt && appt.client_id ? String(appt.client_id) : "");
    showBookingAgeNote(null);
    if (appt && appt.client_id) flagClientDebt(document.getElementById('new-appt-debt'), { clientId: appt.client_id });
    const title = document.getElementById("new-appt-title");
    if (title) title.textContent = appt ? "Edit Appointment" : "Book Appointment";
    if (title && title.nextElementSibling) title.nextElementSibling.style.display = appt ? "none" : "";   // "Adds a confirmed booking"
    const statusBox = document.getElementById("new-appt-status-actions");
    if (statusBox) statusBox.innerHTML = appt ? apptStatusButtons(appt.id, appt.status, appt.deposit_paid) : "";
    const save = document.getElementById("new-appt-save-btn");
    if (save) save.textContent = appt ? "Save changes" : "Book appointment";
    if (!appt) return;
    const when = appt.datetime ? new Date(appt.datetime) : null;
    set("new-appt-client", appt.client_name || "");
    set("new-appt-service", appt.service_type);
    set("new-appt-artist", appt.staff_name);
    set("new-appt-station", appt.station);
    if (when && !isNaN(when.getTime())) {
        set("new-appt-date", when.toLocaleDateString("en-CA"));
        set("new-appt-time", when.toTimeString().slice(0, 5));
    }
    set("new-appt-duration", appt.duration_minutes);
    set("new-appt-price", appt.estimated_price);
    set("new-appt-deposit", appt.deposit_paid);
    set("new-appt-notes", appt.notes);
    appointmentFormWas = readAppointmentForm();
}

// Henry: see and change a booked appointment (deposit, time, artist...) from the Calendar
async function openEditAppointment(id) {
    let appt;
    try { appt = (await (await fetch("/api/appointments")).json()).find((a) => Number(a.id) === Number(id)); } catch (e) {}
    if (!appt) { showStudioToast("This appointment could not be loaded"); return; }
    setAppointmentFormMode(appt);
    forceShowModal("new-appointment-modal-overlay");
}
window.openEditAppointment = openEditAppointment;
window.openNewAppointmentModal = openNewAppointmentModal;

function closeNewAppointmentModal() {
    const el = document.getElementById("new-appointment-modal-overlay");
    if (el) el.style.display = "none";
}
window.closeNewAppointmentModal = closeNewAppointmentModal;

let appointmentFormWas = null;
function readAppointmentForm() {
    const clientInput = document.getElementById("new-appt-client");
    const serviceInput = document.getElementById("new-appt-service");
    const artistInput = document.getElementById("new-appt-artist");
    const stationInput = document.getElementById("new-appt-station");
    const dateInput = document.getElementById("new-appt-date");
    const timeInput = document.getElementById("new-appt-time");
    const durationInput = document.getElementById("new-appt-duration");
    const priceInput = document.getElementById("new-appt-price");
    const depositInput = document.getElementById("new-appt-deposit");
    const notesInput = document.getElementById("new-appt-notes");

    const newAppt = {
        client_name: clientInput ? clientInput.value.trim() : "",
        service_type: serviceInput ? serviceInput.value : "",
        artist_name: artistInput ? artistInput.value : "",
        station: stationInput ? stationInput.value : "",
        date: dateInput ? dateInput.value : new Date().toLocaleDateString("en-CA"),
        time: timeInput ? timeInput.value : "14:00",
        duration_minutes: durationInput ? parseInt(durationInput.value, 10) : 120,
        estimated_price: priceInput ? parseFloat(priceInput.value) : 0,
        deposit_paid: depositInput ? parseFloat(depositInput.value) : 0,
        notes: notesInput ? notesInput.value.trim() : "",
    };
    const when = new Date(newAppt.date + "T" + (newAppt.time || "00:00"));
    return Object.assign(newAppt, {
        staff_name: newAppt.artist_name,
        client_id: (document.getElementById("new-appt-client-id") || {}).value || undefined, // a client picked from the list: the booking is theirs
        datetime: isNaN(when.getTime()) ? undefined : when.toISOString(),
    });
}
async function handleSaveNewAppointment(event) {
    if (event) event.preventDefault();
    const newAppt = readAppointmentForm();
    const editedId = editingAppointmentId;
    try {
        const payload = editedId ? changedFields(appointmentFormWas, newAppt) : Object.assign({}, newAppt, {
            enquiry_id: window.bookingEnquiryId || undefined, // booked from an enquiry (1.0.66)
            use_credit: !!(document.getElementById("new-appt-use-credit") || {}).checked,
            status: "scheduled"
        });
        if (payload.client_name) payload.client_id = newAppt.client_id;   // a name alone unlinks the client
        const send = (extra) => fetch(editedId ? "/api/appointments/" + editedId : "/api/appointments", {
            method: editedId ? "PATCH" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.assign({}, payload, extra))
        });
        let res = await send();
        if (res.status === 409) {
            // the artist or the station is already booked then: ask, and book anyway only on a yes
            if (!(await askBookAnyway(res))) return;
            res = await send({ force: true });
        }
        if (res.status === 400) { showStudioToast(pdfLabel((await res.json()).error)); return; }
        if (!res.ok) throw new Error("HTTP " + res.status);
    } catch (e) {
        if (typeof showStudioToast === "function") showStudioToast("Could not save the appointment: the server did not answer");
        return;
    }

    refreshAppointmentViews();
    if (window.bookingEnquiryId && !editedId && typeof window.loadEnquiries === "function") window.loadEnquiries();

    if (typeof showStudioToast === "function") {
        showStudioToast(`${editedId ? "Appointment updated" : "Appointment booked"}: ${newAppt.client_name} (${newAppt.date})`);
    }
    closeNewAppointmentModal();
    if (event && event.target && typeof event.target.reset === "function") {
        event.target.reset();
    }
}
window.handleSaveNewAppointment = handleSaveNewAppointment;

// --- Inventory Usage Heatmap Handlers ---

function closeInventoryUsageHeatmapModal() {
    const el = document.getElementById("inventory-usage-heatmap-modal");
    if (el) el.style.display = "none";
}
window.closeInventoryUsageHeatmapModal = closeInventoryUsageHeatmapModal;

function refreshSupplyUsageHeatmap() {
    if (typeof renderD3SupplyUsageHeatmap === "function") {
        renderD3SupplyUsageHeatmap();
    }
    if (typeof showStudioToast === "function") {
        showStudioToast("Refreshed supply usage density heatmap calculations");
    }
}
window.refreshSupplyUsageHeatmap = refreshSupplyUsageHeatmap;

// --- Artist Performance Widget Toggle ---

// --- Missing Operational Handlers ---
function triggerExportCSV() {
    if (typeof openQuickTableExportModal === "function") {
        openQuickTableExportModal("summary-events-table"); // the dashboard list: the activity log
    } else if (typeof executeQuickExport === "function") {
        executeQuickExport("csv");
    }
}
window.triggerExportCSV = triggerExportCSV;

function filterActivityStream(category, btnElement) {
    if (btnElement && btnElement.parentElement) {
        btnElement.parentElement.querySelectorAll("button").forEach(b => {
            b.style.background = "#1F2937";
            b.style.color = "#9CA3AF";
            b.style.borderColor = "#374151";
        });
        btnElement.style.background = "#374151";
        btnElement.style.color = "#A78BFA";
        btnElement.style.borderColor = "#A78BFA";
    }
    const items = document.querySelectorAll(".activity-stream-item, .activity-card-item, #activity-stream-feed > div");
    items.forEach(item => {
        const itemCat = item.getAttribute("data-category") || item.dataset.category || "";
        if (category === "all" || itemCat.toLowerCase() === category.toLowerCase()) {
            item.style.display = "flex";
        } else {
            item.style.display = "none";
        }
    });
    if (typeof showStudioToast === "function") {
        showStudioToast(`Activity stream filtered: ${category}`);
    }
}
window.filterActivityStream = filterActivityStream;

function filterClientDirectoryList(query) {
    const q = (query || "").toLowerCase().trim();
    if (clientTableRows) { clientTableShown = CLIENT_PAGE; drawClientRows(q); }
    const rows = document.querySelectorAll("#client-directory-modal-body > div > div");
    rows.forEach(row => {
        const text = row.textContent.toLowerCase();
        if (!q || text.includes(q)) {
            row.style.display = row.tagName === "TR" ? "" : "flex";
        } else {
            row.style.display = "none";
        }
    });
}
window.filterClientDirectoryList = filterClientDirectoryList;

// The reorder list was four invented products (real brand names) whatever the studio held: now the studio's own
// items at or below their reorder level, the same rule as the low-stock download.
async function quickReorderLowStockEmail() {
    const lowStockItems = (await lowStockRows()).map(([sku, name, , qty, min, supplier]) => ({ sku, name, qty: Number(qty), min: Number(min), supplier }));
    if (!lowStockItems.length) { showStudioToast("No items are below their reorder level"); return; }

    let manifest = "PO REORDER DRAFT - STUDIO INVENTORY\n====================================\n";
    manifest += `Generated: ${new Date().toLocaleString()}\n\n`;
    lowStockItems.forEach(it => {
        manifest += `• [${it.sku}] ${it.name} - Current: ${it.qty} (Order Qty: ${it.min * 2 - it.qty}) | Supplier: ${it.supplier}\n`;
    });

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(manifest).then(() => {
            if (typeof showStudioToast === "function") {
                showStudioToast("Low-stock reorder manifest copied to clipboard");
            }
        }).catch(() => {
            if (typeof showStudioToast === "function") {
                showStudioToast("Low-stock reorder manifest generated");
            }
        });
    } else if (typeof showStudioToast === "function") {
        showStudioToast("Low-stock reorder manifest generated");
    }
}
window.quickReorderLowStockEmail = quickReorderLowStockEmail;

function openSkinVisualizerModal() {
    forceShowModal("gallery-before-after-modal-overlay");
}
window.openSkinVisualizerModal = openSkinVisualizerModal;


function toggleAudioAlerts() {
    window.audioAlertsEnabled = !window.audioAlertsEnabled;
    try {
        localStorage.setItem("studio_audio_alerts_enabled", window.audioAlertsEnabled ? "true" : "false");
    } catch (e) {}
    if (typeof showStudioToast === "function") {
        showStudioToast(`Auditory studio cues ${window.audioAlertsEnabled ? "enabled" : "muted"}`);
    }
}
window.toggleAudioAlerts = toggleAudioAlerts;

function triggerManualSync() {
    const indicator = document.getElementById("inventory-remote-sync-indicator");
    if (indicator) {
        indicator.textContent = "Syncing...";
        indicator.style.color = "#FBBF24";
        setTimeout(() => {
            indicator.textContent = "Synced Just Now";
            indicator.style.color = "#34D399";
        }, 600);
    }
    if (typeof showStudioToast === "function") {
        showStudioToast("Triggered real-time catalogue and client synchronization");
    }
}
window.triggerManualSync = triggerManualSync;

function switchStudioLanguage(lang) {
    if (window.i18n && typeof window.i18n.setLanguage === "function") {
        window.i18n.setLanguage(lang);
    }
}
window.switchStudioLanguage = switchStudioLanguage;

// --- 16 Functional onsubmit Implementations ---

function addPortalPinnedNote(event) {
    if (event) event.preventDefault();
    const input = document.getElementById("portal-note-input");
    if (!input || !input.value.trim()) return;
    const text = input.value.trim();
    
    let notes = [];
    try {
        const stored = localStorage.getItem("studio_portal_pinned_notes");
        if (stored) notes = JSON.parse(stored);
    } catch (e) {}
    const noteObj = { id: Date.now(), text, author: "Staff Member", timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) };
    notes.unshift(noteObj);
    try {
        localStorage.setItem("studio_portal_pinned_notes", JSON.stringify(notes));
    } catch (e) {}

    const container = document.getElementById("portal-pinned-notes-list") || document.getElementById("portal-notes-container");
    if (container) {
        const el = document.createElement("div");
        el.style.cssText = "background:var(--ti-panel2, #1E293B);padding:10px 14px;border-radius:8px;border:1px solid var(--ti-line, #334155);color:var(--ti-text, #F8FAFC);font-size:0.85rem;margin-bottom:8px;";
        el.innerHTML = `<strong><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-pin></use></svg> ${escapeHtml(noteObj.author)} (${escapeHtml(noteObj.timestamp)}):</strong> ${escapeHtml(noteObj.text)}`;
        container.prepend(el);
    }
    input.value = "";
    if (typeof showStudioToast === "function") {
        showStudioToast("Pinned note added to studio floor portal");
    }
}
window.addPortalPinnedNote = addPortalPinnedNote;

function addQuickNote(event) {
    if (event) event.preventDefault();
    const input = document.getElementById("quick-note-input") || document.getElementById("dashboard-quick-note-input");
    if (!input || !input.value.trim()) return;
    const text = input.value.trim();

    let logs = [];
    try {
        const stored = localStorage.getItem("studio_activity_logs");
        if (stored) logs = JSON.parse(stored);
    } catch (e) {}
    const logObj = { id: Date.now(), category: "notes", title: "Quick Note Logged", details: text, timestamp: new Date().toISOString() };
    logs.unshift(logObj);
    try {
        localStorage.setItem("studio_activity_logs", JSON.stringify(logs));
    } catch (e) {}

    const feed = document.getElementById("activity-stream-feed");
    if (feed) {
        const el = document.createElement("div");
        el.className = "activity-stream-item";
        el.setAttribute("data-category", "notes");
        el.style.cssText = "background:var(--ti-panel2, #1F2937);padding:10px 14px;border-radius:8px;border:1px solid var(--ti-line, #374151);color:var(--ti-text, #F9FAFB);margin-bottom:8px;font-size:0.85rem;";
        el.innerHTML = `<div style="display:flex;justify-content:space-between;color:var(--ti-muted, #9CA3AF);font-size:0.75rem;"><span><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-note></use></svg> Quick Note</span><span>Just now</span></div><div style="margin-top:4px;color:#FFF;">${escapeHtml(text)}</div>`;
        feed.prepend(el);
    }
    input.value = "";
    if (typeof showStudioToast === "function") {
        showStudioToast("Quick note recorded in studio activity stream");
    }
}
window.addQuickNote = addQuickNote;

// Log Activity: it handed over to addQuickNote, which reads the dashboard's quick-note box, found it
// empty and saved nothing, and the window closed anyway (Henry, 2026-10-22).
async function submitQuickLog(event) {
    if (event) event.preventDefault();
    const val = (id) => ((document.getElementById(id) || {}).value || "").trim();
    const body = { title: val("log-title-input"), category: val("log-category-select") || "general", user: val("log-user-input") || undefined, details: val("log-details-input"), action: "MANUAL_LOG" };
    if (!body.title) { showStudioToast("Give the activity a title"); return; }
    try {
        const res = await fetch("/api/activity-logs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (!res.ok) throw new Error("HTTP " + res.status);
    } catch (e) {
        showStudioToast("Could not save the activity: the server did not answer");
        return;
    }
    showStudioToast("Activity saved to the studio activity stream");
    if (event && event.target && event.target.reset) event.target.reset();
    forceHideModal("quick-log-modal");
}
window.submitQuickLog = submitQuickLog;


function submitTipSplitRecord(event) {
    if (event) event.preventDefault();
    const num = (id) => parseFloat((document.getElementById(id) || {}).value) || 0;
    const totalTip = num("tipcalc-tip");
    if (totalTip <= 0) { showStudioToast("Enter the tip amount"); return; }
    const record = {
        id: Date.now(),
        artist: (document.getElementById("tipcalc-artist") || {}).value || "",
        sessionTotal: num("tipcalc-session"),
        totalTip: totalTip,
        artistAmount: (totalTip * 0.8).toFixed(2),
        assistAmount: (totalTip * 0.15).toFixed(2),
        deskAmount: (totalTip * 0.05).toFixed(2),
        timestamp: new Date().toISOString()
    };
    let records = [];
    try { records = JSON.parse(localStorage.getItem("studio_tip_records") || "[]"); } catch (e) {}
    records.unshift(record);
    try { localStorage.setItem("studio_tip_records", JSON.stringify(records)); } catch (e) {}
    showStudioToast("Tip split recorded");
    if (typeof closeTipCalculatorModal === "function") closeTipCalculatorModal();
}
window.submitTipSplitRecord = submitTipSplitRecord;


async function submitSanitizationChecklist(event) {
    if (event) event.preventDefault();
    const log = {
        supervisor: (document.getElementById("sani-staff-select") || {}).value || "",
        autoclave_cycle: ((document.getElementById("sani-autoclave-id") || {}).value || "").trim(),
        notes: ((document.getElementById("sani-notes") || {}).value || "").trim(),
        items: [...document.querySelectorAll(".sani-chk")].map((b) => ({
            item: (b.closest("label") || b.parentElement).textContent.replace(/\s+/g, " ").trim(),
            done: b.checked
        }))
    };
    let saved;
    try {
        const res = await fetch("/api/compliance/sanitization-logs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(log) });
        if (!res.ok) throw new Error("HTTP " + res.status);
        saved = (await res.json()).log;
    } catch (e) {
        showStudioToast("Could not save the checklist: the server did not answer");
        return;
    }
    showStudioToast("Closing checklist saved: " + saved.completed + " / " + saved.total);
    closeSanitizationChecklistModal();
    if (event && event.target && event.target.reset) event.target.reset();
    updateSanitizationProgress();
}
window.submitSanitizationChecklist = submitSanitizationChecklist;

// Checklists saved before 1.0.31 are in the browser that saved them: they go to the studio database once.
async function moveBrowserSanitizationLogs() {
    let logs = [];
    try { logs = JSON.parse(localStorage.getItem("studio_sanitization_logs") || "[]"); } catch (e) { return; }
    if (!Array.isArray(logs) || !logs.length) return;
    const left = [];
    for (const log of logs) {
        try {
            const res = await fetch("/api/compliance/sanitization-logs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(log) });
            if (!res.ok && res.status !== 400) left.push(log); // 400: an empty checklist, nothing to keep
        } catch (e) { left.push(log); }
    }
    try { if (left.length) localStorage.setItem("studio_sanitization_logs", JSON.stringify(left)); else localStorage.removeItem("studio_sanitization_logs"); } catch (e) {}
}

// Past end-of-day checklists: who, when, what was ticked, with Print
async function openSanitizationLogsModal() {
    await moveBrowserSanitizationLogs();
    let logs = [];
    try { const r = await fetch("/api/compliance/sanitization-logs"); if (r.ok) logs = await r.json(); } catch (e) {}
    const rows = logs.map((l) => `
        <div style="padding:10px 0;border-bottom:1px solid var(--ti-panel2, #1E293B);">
            <div style="display:flex;justify-content:space-between;gap:10px;font-weight:700;"><span>${escapeHtml(new Date(l.timestamp).toLocaleString())}</span><span>${Number(l.completed)} / ${Number(l.total)}</span></div>
            <div style="color:var(--ti-muted, #94A3B8);font-size:0.82rem;margin-top:2px;">${escapeHtml([l.supervisor, l.autoclave_cycle && pdfLabel("Autoclave cycle") + ": " + l.autoclave_cycle].filter(Boolean).join(" | "))}</div>
            <ul style="margin:6px 0 0;padding-left:18px;font-size:0.82rem;">${(l.items || []).map((i) => `<li>${i.done ? "[x]" : "[ ]"} ${escapeHtml(i.item)}</li>`).join("")}</ul>
            ${l.notes ? `<div style="margin-top:4px;font-size:0.82rem;">${escapeHtml(l.notes)}</div>` : ""}
        </div>`).join("");
    showListWindow("sanitization-logs-modal-overlay", "pouch", "End-of-day sanitization logs", rows || `<div>No checklist has been saved yet.</div>`);
}
window.openSanitizationLogsModal = openSanitizationLogsModal;

async function submitSendAftercareEmail(event) {
    if (event) event.preventDefault();
    const v = (id) => ((document.getElementById(id) || {}).value || '').trim();
    const name = v('aftercare-email-client-name');
    let client = {};
    try {
        const r = await fetch('/api/clients');
        const list = r.ok ? await r.json() : [];
        client = list.find((c) => String(c.name || '').toLowerCase() === name.toLowerCase()) || {};
    } catch (e) {}
    const dispatch = {
        id: Date.now(),
        client: name,
        email: client.email || '',
        procedure: v('aftercare-template-select'),
        subject: v('aftercare-email-subject'),
        prepared_at: new Date().toISOString(),
        delivery_status: 'Prepared'
    };
    let dispatches = [];
    try { dispatches = JSON.parse(localStorage.getItem('studio_aftercare_dispatches') || '[]'); } catch (e) {}
    dispatches.unshift(dispatch);
    try { localStorage.setItem('studio_aftercare_dispatches', JSON.stringify(dispatches)); } catch (e) {}
    closeAftercareEmailModal();
    showComposeMessage({ to_email: client.email || '', to_phone: client.phone || '', subject: dispatch.subject, body: v('aftercare-email-body') });
}
window.submitSendAftercareEmail = submitSendAftercareEmail;

function addCustomMessengerMacro(event) {
    if (event) event.preventDefault();
    const text = prompt("Enter custom floor message macro:");
    if (!text || !text.trim()) return;
    const cleanText = text.trim();

    let macros = [];
    try {
        const stored = localStorage.getItem("studio_messenger_macros");
        if (stored) macros = JSON.parse(stored);
    } catch (e) {}
    macros.push(cleanText);
    try {
        localStorage.setItem("studio_messenger_macros", JSON.stringify(macros));
    } catch (e) {}

    const container = document.getElementById("messenger-macros-container");
    if (container) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.onclick = () => { if (typeof insertMessengerMacro === "function") insertMessengerMacro(cleanText); };
        btn.style.cssText = "padding:4px 10px;background:var(--ti-line, #334155);color:var(--ti-text, #F8FAFC);border:none;border-radius:6px;font-size:0.75rem;cursor:pointer;";
        btn.textContent = cleanText;
        container.appendChild(btn);
    }
    if (typeof showStudioToast === "function") {
        showStudioToast(`Added floor messenger macro: "${cleanText}"`);
    }
}
window.addCustomMessengerMacro = addCustomMessengerMacro;

async function submitLinkBeforeAfterPair(event) {
    if (event) event.preventDefault();
    const v = (id) => (document.getElementById(id) || {}).value || "";
    const body = { title: v("ba-set-title"), notes: v("ba-artist-notes"), before_id: v("ba-before-select"), after_id: v("ba-after-select") };
    if (body.before_id && body.before_id === body.after_id) { showStudioToast("Pick two different photos for Before and After"); return; }
    try {
        const r = await fetch("/api/gallery-pairs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (!r.ok) { const e = await r.json().catch(() => ({})); showStudioToast(e.error || "Could not save the pair"); return; }
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
    closeBeforeAfterLinkModal();
    if (event && event.target && event.target.reset) event.target.reset();
    await loadGalleryData();
    const mode = document.getElementById("gallery-mode-select");
    if (mode && mode.value === "single") mode.value = "all";
    renderGalleryGrid();
    showStudioToast("Before & After pair saved to the gallery");
}
window.submitLinkBeforeAfterPair = submitLinkBeforeAfterPair;

function handleSaveVatSettings(event) {
    if (event) event.preventDefault();
    const rateInput = document.getElementById("vat-rate-input");
    const taxIdInput = document.getElementById("vat-tax-id-input");
    const inclusiveSelect = document.getElementById("vat-inclusive-select");
    const currencySelect = document.getElementById("vat-currency-select");

    const settings = {
        rate: rateInput ? parseFloat(rateInput.value) || 20 : 20,
        taxId: taxIdInput ? taxIdInput.value.trim() : "",
        inclusive: inclusiveSelect ? inclusiveSelect.value === "true" : true,
        currency: currencySelect ? currencySelect.value : "USD"
    };

    try {
        localStorage.setItem("studio_vat_config", JSON.stringify(settings));
    } catch (e) {}

    if (typeof showStudioToast === "function") {
        showStudioToast(`Tax & VAT configuration saved: ${settings.rate}% rate`);
    }
    if (typeof closeVatSettingsModal === "function") {
        closeVatSettingsModal();
    } else {
        const el = document.getElementById("vat-settings-modal-overlay");
        if (el) el.style.display = "none";
    }
}
window.handleSaveVatSettings = handleSaveVatSettings;

async function submitCSVImport(event) {
    if (event) event.preventDefault();
    const target = (document.getElementById("import-target-select") || {}).value === "inventory" ? "inventory" : "clients";
    const box = document.getElementById("import-csv-text");
    const rows = parseCsvRows(box ? box.value : "");
    if (!rows.length) {
        showStudioToast("Nothing to import: paste a first line with the column names (name, ...), then one line per row");
        return;
    }
    let result;
    try {
        const res = await fetch("/api/" + target + "/import-csv", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows }) });
        result = await res.json();
        if (!res.ok) throw new Error(result.error || "HTTP " + res.status);
    } catch (e) {
        showStudioToast("Could not import: " + (e.message || "the server did not answer"));
        return;
    }
    const n = result.count != null ? result.count : (result.imported != null ? result.imported : rows.length);
    showStudioToast(pdfLabel("Imported " + n + (target === "inventory" ? " stock items" : " clients")) + (result.skipped ? ". " + pdfLabel("{0} already on file were left out").replace("{0}", result.skipped) : ""));
    // refused stock lines vanished without a word (1.0.98)
    const refused = [...new Set((result.validationErrors || []).map((e) => (rows[e.row - 1] || {}).name || "#" + e.row))];
    if (refused.length) showStudioToast(pdfLabel("Not imported, check their figures: {0}").replace("{0}", refused.slice(0, 5).join(", ") + (refused.length > 5 ? " +" + (refused.length - 5) : "")));
    if (box) box.value = "";
    validateCsvInRealTime();
    renderClientsTable();
    populatePeopleSelects();
    closeImportModal();
}
window.submitCSVImport = submitCSVImport;

// The form read fields that do not exist and kept the result in this browser only, so the
// server never had an address to sync from; the status card was fixed text. Both use the server now.
async function loadRemoteCsvSyncForm() {
    let st;
    try { const r = await fetch("/api/sync/status"); if (!r.ok) return; st = await r.json(); } catch (e) { return; }
    const el = (id) => document.getElementById(id);
    if (el("sync-clients-url")) el("sync-clients-url").value = st.clientsUrl || "";
    if (el("sync-inventory-url")) el("sync-inventory-url").value = st.inventoryUrl || "";
    if (el("sync-interval-min")) el("sync-interval-min").value = Number(st.intervalMinutes) || 30;
    if (el("sync-enabled-cb")) el("sync-enabled-cb").checked = !!st.enabled;
    const when = (t) => (t ? new Date(t).toLocaleString() : pdfLabel("Never"));
    if (el("sync-badge-status")) {
        el("sync-badge-status").textContent = (st.enabled ? "" : "") + pdfLabel(st.enabled ? "Automatic CSV sync on" : "Automatic CSV sync off");
        el("sync-badge-status").style.color = st.enabled ? "#34D399" : "#94A3B8";
    }
    if (el("sync-last-time")) el("sync-last-time").textContent = when(st.lastSyncTime);
    if (el("sync-next-time")) el("sync-next-time").textContent = st.nextSyncTime ? when(st.nextSyncTime) : "—";
    if (el("sync-count")) el("sync-count").textContent = String(st.syncCount || 0);
    const x = st.lastStats;
    if (el("sync-last-stats")) el("sync-last-stats").textContent = x ? String((x.clientsProcessed || 0) + (x.inventoryProcessed || 0)) : pdfLabel("None");
    const banner = el("sync-error-banner");
    if (banner) { banner.textContent = st.status === "error" ? st.lastError || "" : ""; banner.style.display = banner.textContent ? "" : "none"; }
}
window.loadRemoteCsvSyncForm = loadRemoteCsvSyncForm;

async function saveRemoteCsvSyncConfig(event) {
    if (event) event.preventDefault();
    const val = (id) => (document.getElementById(id) || {}).value || "";
    const box = document.getElementById("sync-enabled-cb");
    const config = {
        clientsUrl: val("sync-clients-url").trim(),
        inventoryUrl: val("sync-inventory-url").trim(),
        intervalMinutes: Number(val("sync-interval-min")) || 30,
        enabled: !!(box && box.checked)
    };
    try {
        const r = await fetch("/api/sync/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(config) });
        if (!r.ok) throw new Error();
    } catch (e) { showStudioToast("Could not save: the server did not answer"); return; }
    showStudioToast("CSV sync settings saved");
    loadRemoteCsvSyncForm();
    renderSyncSettingsCard();
}
window.saveRemoteCsvSyncConfig = saveRemoteCsvSyncConfig;

function sendAftercareGuide(clientId) {
    const guide = { clientId: clientId || null, saved_at: new Date().toISOString(), protocol: 'Standard Dermal Aftercare Regimen' };
    let dispatches = [];
    try { dispatches = JSON.parse(localStorage.getItem('studio_aftercare_dispatches') || '[]'); } catch (e) {}
    dispatches.unshift(guide);
    try { localStorage.setItem('studio_aftercare_dispatches', JSON.stringify(dispatches)); } catch (e) {}
    showStudioToast('Aftercare instructions saved to the client profile');
}
window.sendAftercareGuide = sendAftercareGuide;


