// =========================================================================
// STAFF: the team list (add, edit, remove) and who is at the screen
// =========================================================================
// "At the screen" is a name shown in the top bar, so the team can see whose turn
// it is on a shared PC. It is not a login: the optional studio password (below,
// and src/access.js) is what keeps other people on the network out.
let staffList = [];
let editingStaffId = null;
const STAFF_FORM_FIELDS = { name: 'staff-form-name', title: 'staff-form-title', role: 'staff-form-role',
    email: 'staff-form-email', phone: 'staff-form-phone', specialties: 'staff-form-specialties' };

function activeStaff() {
    try { return JSON.parse(localStorage.getItem('studio_active_staff') || 'null'); } catch (e) { return null; }
}

function showActiveStaff() {
    const el = document.getElementById('topbar-user-name');
    const who = activeStaff();
    if (el) el.textContent = who ? who.name : 'Staff Login';
}
document.addEventListener('DOMContentLoaded', showActiveStaff);

// Who is signed in, whether staff logins are on, and this device's role (from /api/access).
let accessInfo = {};
// the areas a role can be given (src/access.js PERMISSIONS), as Team, Roles shows them
const ROLE_AREAS = [['clients', 'Clients and bookings'], ['stock', 'Stock and suppliers'], ['compliance', 'Sterilization and compliance'],
    ['rota', 'Shift rota'], ['forms', 'Consent forms and aftercare sheets'], ['finance', 'Money and reports'], ['delete', 'Delete records']];
// the screens a role opens only with an area (Settings: administrators only)
const SCREEN_NEEDS = { clients: 'clients', enquiries: 'clients', counter: 'clients', calendar: 'clients', inventory: 'stock', compliance: 'compliance', finance: 'finance', team: 'admin', settings: 'admin' };
let accessLoaded = false;   // until /api/access answers, the role is not known: no screen that needs one
function screenAllowed(dest) {
    const need = SCREEN_NEEDS[dest];
    if (!need) return true;
    if (!accessLoaded) return false;
    if (!accessInfo.level || accessInfo.level === 'admin') return true;
    return need !== 'admin' && !!(accessInfo.role && accessInfo.role.perms.includes(need));
}
window.screenAllowed = screenAllowed;
function roleName(id) {
    if (id === 'admin') return 'Administrator';
    const r = (accessInfo.roles || []).find((x) => x.id === id);
    return r ? r.name : '';
}
async function loadAccessInfo() {
    try { accessInfo = await (await fetch('/api/access')).json(); } catch (e) { accessInfo = {}; }
    accessLoaded = true;
    // a role sees only the screens of its areas (the server refuses the rest anyway)
    document.body.dataset.level = accessInfo.level || 'admin';
    document.body.dataset.money = screenAllowed('finance') ? 'yes' : 'no';   // shows what has the class money-only (index.html)
    for (const dest of Object.keys(SCREEN_NEEDS)) {
        const el = document.getElementById('nav-dest-' + dest);
        // the nav styles say display:flex !important, so the hiding needs !important too
        if (el) el.style.setProperty('display', screenAllowed(dest) ? '' : 'none', 'important');
    }
    // signed in with a staff login: that person is at the screen
    if (accessInfo.staffLogins && accessInfo.me) {
        try { localStorage.setItem('studio_active_staff', JSON.stringify({ id: 0, name: accessInfo.me + ' (' + ((accessInfo.role && accessInfo.role.name) || '') + ')' })); } catch (e) { /* private window */ }
        showActiveStaff();
    } else if (activeStaff() && activeStaff().id === 0) {
        // signed in with the studio password after someone's own login: their name leaves the top bar
        try { localStorage.removeItem('studio_active_staff'); } catch (e) { /* private window */ }
        showActiveStaff();
    }
    return accessInfo;
}
document.addEventListener('DOMContentLoaded', loadAccessInfo);

async function renderStaffList() {
    const body = document.getElementById('staff-list-body');
    if (!body) return;
    try {
        const res = await fetch('/api/staff');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        staffList = await res.json();
    } catch (e) {
        body.innerHTML = '<div style="padding:16px;color:var(--ti-alert, #EF4444);text-align:center;">Could not load the team: the server did not answer</div>';
        return;
    }
    if (!staffList.length) {
        body.innerHTML = '<div style="padding:16px;color:var(--ti-muted, #94A3B8);text-align:center;">No staff yet. Add your first team member.</div>';
        return;
    }
    const who = activeStaff();
    const btn = 'padding:6px 10px;border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;';
    // with staff logins, the person at the screen is the one signed in: changing person is Sign out, then
    // their name and password (Select only changed the name shown: Henry, 2026-10-19). Only an administrator
    // changes the team.
    const logins = !!accessInfo.staffLogins;
    const admin = !accessInfo.level || accessInfo.level === 'admin';
    const out = document.getElementById('staff-signout-btn');
    if (out) out.style.display = accessInfo.passwordSet ? '' : 'none';
    const add = document.getElementById('staff-add-btn');
    if (add) add.style.display = admin ? '' : 'none';
    body.innerHTML = staffList.map((s) => {
        const id = Number(s.id);
        const here = who && Number(who.id) === id;
        const details = [s.title, s.email, s.phone].filter(Boolean).map(escapeHtml).join(' · ');
        const level = accessInfo.logins && accessInfo.logins[id];
        return `<div class="staff-row" style="padding:12px 14px;background:var(--ti-panel2, #1E293B);border:1px solid ${here ? '#10B981' : '#475569'};border-radius:10px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <div style="min-width:0;">
                <div style="font-weight:800;font-size:0.9rem;">${escapeHtml(s.name || '')}${here ? ' <span style="color:var(--ti-green, #10B981);font-size:0.72rem;">● at the screen</span>' : ''}${level ? ` <span class="staff-level-badge" style="background:var(--ti-purple-deep, #312E81);color:var(--ti-blue-ink, #C7D2FE);border-radius:6px;padding:1px 6px;font-size:0.7rem;"><svg class=ti-i width=16 height=16 aria-hidden=true><use href=#i-key></use></svg> ${escapeHtml(roleName(level))}</span>` : ''}</div>
                <div style="font-size:0.75rem;color:var(--ti-muted, #94A3B8);">${details}</div>
            </div>
            <div style="display:flex;gap:6px;">
                ${logins ? '' : `<button type="button" onclick="selectActiveStaff(${id})" style="${btn}background:var(--ti-green, #10B981);color:#FFF;border:none;">Select</button>`}
                ${admin ? `<button type="button" onclick="showCalendarAddress(${id}, this)" title="${escapeHtml(pdfLabel('A private address their phone calendar subscribes to'))}" style="${btn}background:transparent;color:var(--ti-text, #F8FAFC);border:1px solid var(--ti-line2, #475569);">${escapeHtml(pdfLabel('Calendar'))}</button>` : ''}
                ${admin ? `<button type="button" onclick="openStaffFormModal(${id})" style="${btn}background:var(--ti-blue, #2563EB);color:#FFF;border:none;">Edit</button>
                <button type="button" onclick="removeStaffMember(${id})" style="${btn}background:transparent;color:var(--ti-alert-ink, #FCA5A5);border:1px solid rgba(239,68,68,0.5);">Remove</button>` : ''}
            </div>
        </div>`;
    }).join('');
}

// An artist's calendar address (1.0.64, src/calendar-feed.js): Google, Apple or Outlook calendar subscribes to it.
// Shown under the row, with Copy, a new address (the old one stops) and Stop. Administrators only.
async function calendarBase() {
    if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return location.origin;
    try { const a = await (await fetch('/api/kiosk/addresses')).json(); if (a.http && a.http[0]) return a.http[0].replace(/\/kiosk$/, ''); } catch (e) { /* none known */ }
    return location.origin;
}
async function showCalendarAddress(id, btn, change) {
    const row = btn.closest('.staff-row');
    let panel = row.nextElementSibling && row.nextElementSibling.classList.contains('staff-cal') ? row.nextElementSibling : null;
    if (panel && !change) { panel.remove(); return; }
    const call = (method) => fetch('/api/staff/' + id + '/calendar-address', { method }).then((r) => r.json());
    let j = change ? await call(change) : await call('GET');
    if (!change && !j.path) j = await call('POST');
    if (!panel) { panel = document.createElement('div'); panel.className = 'staff-cal'; row.after(panel); }
    panel.style.cssText = 'margin:-4px 0 8px;padding:10px 12px;background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:10px;font-size:0.8rem;';
    const b = 'padding:4px 10px;border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;background:transparent;color:var(--ti-text, #F8FAFC);border:1px solid var(--ti-line2, #475569);';
    if (!j.path) { panel.innerHTML = escapeHtml(pdfLabel(j.error || 'No calendar address: the old one no longer works.')); return; }   // j.error: the server (or the online demo) says why
    const url = (await calendarBase()) + j.path;
    panel.innerHTML = `<div style="margin-bottom:6px;color:var(--ti-muted, #94A3B8);">${escapeHtml(pdfLabel('Add this address as a subscribed calendar: iPhone (Settings, Calendar, Accounts, Add Subscribed Calendar), Android with a free app such as ICSx⁵, or a computer\'s calendar. It updates while the device is on the studio Wi-Fi; Google Calendar\'s From URL does not work. Whoever has it sees this artist\'s bookings.'))}</div>
        <input readonly class="staff-cal-url" value="${escapeHtml(url)}" aria-label="${escapeHtml(pdfLabel('Calendar address'))}" style="width:100%;box-sizing:border-box;padding:6px 8px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F8FAFC);font-family:monospace;font-size:0.75rem;margin-bottom:6px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="staff-cal-copy" style="${b}">${escapeHtml(pdfLabel('Copy'))}</button>
            <button type="button" class="staff-cal-new" style="${b}">${escapeHtml(pdfLabel('New address'))}</button>
            <button type="button" class="staff-cal-stop" style="${b}color:var(--ti-alert-ink, #FCA5A5);border-color:rgba(239,68,68,0.5);">${escapeHtml(pdfLabel('Stop'))}</button>
        </div>`;
    panel.querySelector('.staff-cal-copy').onclick = () => { const i = panel.querySelector('.staff-cal-url'); i.select(); (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).catch(() => document.execCommand('copy')); showStudioToast(pdfLabel('Copied')); };
    panel.querySelector('.staff-cal-new').onclick = () => showCalendarAddress(id, btn, 'POST');
    panel.querySelector('.staff-cal-stop').onclick = () => showCalendarAddress(id, btn, 'DELETE');
}
window.showCalendarAddress = showCalendarAddress;

async function openStaffLoginModal() {
    forceShowModal('staff-login-modal-overlay');
    await loadAccessInfo();
    renderStaffList();
}
window.openStaffLoginModal = openStaffLoginModal;

function closeStaffLoginModal() {
    forceHideModal('staff-login-modal-overlay');
}
window.closeStaffLoginModal = closeStaffLoginModal;

function selectActiveStaff(id) {
    const member = staffList.find((s) => Number(s.id) === Number(id));
    if (!member || accessInfo.staffLogins) return;   // with logins: sign out, then sign in as that person
    try { localStorage.setItem('studio_active_staff', JSON.stringify({ id: member.id, name: member.name })); } catch (e) { /* private window */ }
    showActiveStaff();
    renderStaffList();
    showStudioToast('At the screen now: ' + member.name);
}
window.selectActiveStaff = selectActiveStaff;

function openStaffFormModal(id) {
    const member = id ? staffList.find((s) => Number(s.id) === Number(id)) : null;
    editingStaffId = member ? member.id : null;
    const form = document.getElementById('staff-form');
    if (form) form.reset();
    const title = document.getElementById('staff-form-modal-title');
    if (title) title.textContent = member ? 'Edit Staff Member: ' + member.name : 'New Staff Member';
    if (member) {
        for (const [field, elId] of Object.entries(STAFF_FORM_FIELDS)) {
            const el = document.getElementById(elId);
            if (el) el.value = Array.isArray(member[field]) ? member[field].join(', ') : (member[field] || '');
        }
    }
    // the login fields: an administrator, once the studio password is set
    const access = document.getElementById('staff-form-access');
    if (access) access.style.display = accessInfo.passwordSet && accessInfo.level === 'admin' ? '' : 'none';
    const levelEl = document.getElementById('staff-form-level');
    if (levelEl) {
        // the studio's roles, Administrator last
        levelEl.innerHTML = '<option value="">No login</option>' + (accessInfo.roles || []).map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`).join('')
            + '<option value="admin">Administrator</option>';
        levelEl.value = (member && accessInfo.logins && accessInfo.logins[member.id]) || '';
    }
    staffFormWas = readStaffForm();
    forceShowModal('staff-form-modal-overlay');
}
window.openStaffFormModal = openStaffFormModal;

function closeStaffFormModal() {
    forceHideModal('staff-form-modal-overlay');
    editingStaffId = null;
}
window.closeStaffFormModal = closeStaffFormModal;

let staffFormWas = null;
function readStaffForm() {
    const member = {};
    for (const [field, elId] of Object.entries(STAFF_FORM_FIELDS)) {
        const el = document.getElementById(elId);
        member[field] = el ? el.value.trim() : '';
    }
    return member;
}
async function handleSaveStaffMember(event) {
    if (event) event.preventDefault();
    const member = readStaffForm();
    if (!member.name) {
        showStudioToast("Please enter the staff member's name");
        return;
    }
    const editedId = editingStaffId;
    let saved;
    try {
        const res = await fetch(editedId ? '/api/staff/' + editedId : '/api/staff', {
            method: editedId ? 'PATCH' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(editedId ? changedFields(staffFormWas, member) : member)
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        saved = await res.json();
    } catch (e) {
        showStudioToast('Could not save the staff member: the server did not answer');
        return;
    }
    const who = activeStaff();
    if (who && Number(who.id) === Number(saved.id)) {
        try { localStorage.setItem('studio_active_staff', JSON.stringify({ id: saved.id, name: saved.name })); } catch (e) { /* private window */ }
        showActiveStaff();
    }
    // their login: level and password (an administrator, with the studio password set)
    const levelEl = document.getElementById('staff-form-level');
    const pwEl = document.getElementById('staff-form-login-password');
    const accessShown = document.getElementById('staff-form-access') && document.getElementById('staff-form-access').style.display !== 'none';
    if (accessShown && levelEl) {
        const had = accessInfo.logins && accessInfo.logins[saved.id];
        const level = levelEl.value, password = (pwEl && pwEl.value) || '';
        if (level || had) {
            const res = await fetch('/api/access/staff-login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(level ? { staff_id: saved.id, level, password } : { staff_id: saved.id, remove: true }) });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) { showStudioToast(data.error || 'Could not save the login'); return; }
            await loadAccessInfo();
        }
    }
    closeStaffFormModal();
    renderStaffList();
    populatePeopleSelects();
    showStudioToast(editedId ? 'Staff member updated: ' + saved.name : 'Staff member added: ' + saved.name);
}
window.handleSaveStaffMember = handleSaveStaffMember;

async function removeStaffMember(id) {
    const member = staffList.find((s) => Number(s.id) === Number(id));
    if (!member) return;
    // their coming bookings stay in the Calendar with nobody to do them: say how many (1.0.92)
    const appts = await fetch('/api/appointments').then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const coming = (Array.isArray(appts) ? appts : []).filter((a) => Number(a.staff_id) === Number(id) && window.apptOpen(a) && new Date(a.datetime).getTime() > Date.now()).length;
    if (!window.confirm(pdfLabel('Remove {0} from the team? Their past appointments and notes are kept.').replace('{0}', () => member.name)
        + (coming ? '\n\n' + pdfLabel('Coming appointments still booked with them: {0}. Give them to another artist in the Calendar first.').replace('{0}', coming) : ''))) return;
    try {
        const res = await fetch('/api/staff/' + member.id, { method: 'DELETE' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
    } catch (e) {
        showStudioToast('Could not remove the staff member: the server did not answer');
        return;
    }
    const who = activeStaff();
    if (who && Number(who.id) === Number(member.id)) {
        try { localStorage.removeItem('studio_active_staff'); } catch (e) { /* private window */ }
        showActiveStaff();
    }
    renderStaffList();
    populatePeopleSelects();
    showStudioToast('Staff member removed: ' + member.name);
}
window.removeStaffMember = removeStaffMember;

// =========================================================================
// SHIFT ROTA: who works when, from this week on
// =========================================================================
async function renderMonthlyShiftSchedule() {
    const body = document.getElementById('shift-roster-tbody');
    if (!body) return;
    let shifts = [];
    try {
        const res = await fetch('/api/staff/monthly-schedule');
        if (res.ok) shifts = await res.json();
    } catch (e) { /* shown as an empty rota */ }
    const monday = new Date();
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const from = monday.toLocaleDateString('en-CA');
    const list = (Array.isArray(shifts) ? shifts : []).filter((x) => x.date >= from)
        .sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
    const cell = (v) => '<td style="padding:8px;">' + escapeHtml(String(v || '')) + '</td>';
    body.innerHTML = list.length ? list.map((x) => '<tr style="border-bottom:1px solid var(--ti-panel2, #1E293B);">' + cell(x.staff_name) + cell(x.date) + cell(x.start_time) + cell(x.end_time) + cell(x.station)
        + `<td style="padding:8px;text-align:right;"><button type="button" onclick="removeRotaShift(${Number(x.id)})" style="padding:4px 8px;background:transparent;color:var(--ti-alert-ink, #FCA5A5);border:1px solid rgba(239,68,68,0.5);border-radius:6px;font-size:0.72rem;font-weight:700;cursor:pointer;">Remove</button></td></tr>`).join('')
        : '<tr><td colspan="6" style="padding:10px;color:var(--ti-muted, #94A3B8);">No shifts planned from this week on. Add the first one above.</td></tr>';
}
window.renderMonthlyShiftSchedule = renderMonthlyShiftSchedule;

async function handleAddRotaShift(event) {
    if (event) event.preventDefault();
    const val = (id) => (document.getElementById(id) || {}).value || '';
    if (!val('rota-staff') || !val('rota-date')) { showStudioToast('Choose a staff member and a date'); return; }
    try {
        const res = await fetch('/api/staff/assign-shift', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ staff_id: val('rota-staff'), date: val('rota-date'), start_time: val('rota-start'), end_time: val('rota-end'), station: val('rota-station') }) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
    } catch (e) { showStudioToast('Could not save the shift: the server did not answer'); return; }
    showStudioToast('Shift saved');
    renderMonthlyShiftSchedule();
}
window.handleAddRotaShift = handleAddRotaShift;

async function removeRotaShift(id) {
    try {
        const res = await fetch('/api/staff/monthly-schedule/' + id, { method: 'DELETE' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
    } catch (e) { showStudioToast('Could not remove the shift: the server did not answer'); return; }
    renderMonthlyShiftSchedule();
}
window.removeRotaShift = removeRotaShift;

// =========================================================================
// STUDIO PASSWORD (Settings): optional, one for the whole studio
// =========================================================================
async function showStudioAccess() {
    const status = document.getElementById('access-status');
    if (!status) return;
    let access;
    try { access = await (await fetch('/api/access')).json(); } catch (e) { return; }
    const on = !!access.passwordSet;
    status.textContent = on ? 'A password is set: every device signs in once before it can open the CRM.'
        : 'No password is set: anyone on the studio network can open the CRM.';
    const show = (id, visible) => { const el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; };
    show('access-current', on);
    show('access-remove-btn', on);
    show('access-signout-btn', on);
    const save = document.getElementById('access-save-btn');
    if (save) save.textContent = on ? 'Change password' : 'Set password';
    show('access-idle-row', on);
    const idle = document.getElementById('access-idle-minutes');
    if (idle) idle.value = String(access.idleMinutes || 0);
    startIdleLock(on ? access.idleMinutes : 0);
    // kiosk tablets: their own password, on top of the studio password
    const addr = document.getElementById('kiosk-address');
    if (addr) addr.textContent = window.location.origin + '/kiosk';
    // the server's own network addresses: on the server PC itself this page is on localhost, which a tablet cannot open
    fetch('/api/kiosk/addresses').then((r) => r.ok ? r.json() : null).then((a) => {
        if (!a) return;
        const secure = a.https.length ? a.https : a.http;
        if (addr && secure.length) addr.textContent = secure.join('  or  ');
        const plain = document.getElementById('kiosk-address-plain');
        if (plain) plain.textContent = a.http.join('  or  ');
        show('kiosk-address-plain-row', a.https.length > 0 && a.http.length > 0);
    }).catch(() => {});
    const kStatus = document.getElementById('kiosk-access-status');
    const kForm = document.getElementById('kiosk-access-form');
    if (kStatus) kStatus.textContent = !on ? 'No studio password is set, so a tablet opens the kiosk page without signing in. Set the studio password to give tablets their own password.'
        : access.kioskPasswordSet ? 'A kiosk password is set: a tablet signs in with it once and can then only receive and return forms.'
        : 'Set a kiosk password: a tablet signs in with it and can then only receive and return forms, never open the CRM.';
    if (kForm) kForm.style.display = on && access.level === 'admin' ? 'flex' : 'none';
    show('kiosk-access-remove-btn', !!access.kioskPasswordSet);
    const kSave = document.getElementById('kiosk-access-save-btn');
    if (kSave) kSave.textContent = access.kioskPasswordSet ? 'Change kiosk password' : 'Set kiosk password';
    showRoles(); // the Roles card comes with the studio password
}
document.addEventListener('DOMContentLoaded', showStudioAccess);

// =========================================================================
// ROLES (Settings, administrators): which areas each role may open and change
// =========================================================================
let rolesDraft = [];
function renderRolesCard() {
    const card = document.getElementById('roles-card');
    const body = document.getElementById('roles-list');
    if (!card || !body) return;
    card.style.display = accessInfo.passwordSet && accessInfo.level === 'admin' ? '' : 'none';
    if (card.style.display === 'none') return;
    const box = (r, i, key) => `<label style="display:flex;align-items:center;gap:6px;font-size:0.78rem;color:var(--ti-text2, #CBD5E1);"><input type="checkbox" ${r === null || r.perms.includes(key) ? 'checked' : ''} ${r === null ? 'disabled' : `onchange="toggleRoleArea(${i}, '${key}', this.checked)"`}> ${escapeHtml(ROLE_AREAS.find((a) => a[0] === key)[1])}</label>`;
    const row = (r, i) => `<div class="role-row" style="padding:12px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:10px;">
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px;">
            ${r === null ? '<strong style="font-size:0.9rem;">Administrator</strong><span style="font-size:0.72rem;color:var(--ti-muted, #94A3B8);">Everything, and the only role that changes Settings, the team, the logins and the roles</span>'
                : r.builtIn ? `<strong style="font-size:0.9rem;">${escapeHtml(r.name)}</strong>`
                : `<input type="text" value="${escapeHtml(r.name)}" maxlength="40" aria-label="Role name" oninput="renameRole(${i}, this.value)" style="flex:1;min-width:0;padding:6px 10px;background:var(--ti-bg2, #0F172A);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F8FAFC);font-size:0.85rem;">
                   <button type="button" onclick="removeRole(${i})" style="flex-shrink:0;white-space:nowrap;padding:6px 10px;background:transparent;color:var(--ti-alert-ink, #FCA5A5);border:1px solid rgba(239,68,68,0.5);border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;">Remove role</button>`}
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:4px 12px;">${ROLE_AREAS.map((a) => box(r, i, a[0])).join('')}</div>
    </div>`;
    body.innerHTML = rolesDraft.map(row).join('') + row(null, -1);
}
async function showRoles() {
    await loadAccessInfo();
    rolesDraft = JSON.parse(JSON.stringify(accessInfo.roles || []));
    renderRolesCard();
}
function toggleRoleArea(i, key, on) {
    const r = rolesDraft[i];
    r.perms = on ? [...new Set([...r.perms, key])] : r.perms.filter((p) => p !== key);
}
window.toggleRoleArea = toggleRoleArea;
function renameRole(i, name) { rolesDraft[i].name = name; }
window.renameRole = renameRole;
function addRole() {
    rolesDraft.push({ name: 'New role', perms: [] });
    renderRolesCard();
    const inputs = document.querySelectorAll('#roles-list input[type="text"]');
    if (inputs.length) { inputs[inputs.length - 1].focus(); inputs[inputs.length - 1].select(); }
}
window.addRole = addRole;
function removeRole(i) { rolesDraft.splice(i, 1); renderRolesCard(); }
window.removeRole = removeRole;
async function saveRoles() {
    try {
        const res = await fetch('/api/access/roles', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roles: rolesDraft }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { showStudioToast(data.error || 'Could not save the roles'); return; }
        showStudioToast('Roles saved');
        await showRoles();
        renderStaffList();
    } catch (e) { showStudioToast('Could not save the roles: the server did not answer'); }
}
window.saveRoles = saveRoles;

// event: the form was submitted (set or change); null: remove
async function saveKioskPassword(event) {
    if (event) event.preventDefault();
    const input = document.getElementById('kiosk-access-next');
    const password = event ? (input ? input.value : '') : '';
    if (event && password.length < 6) { showStudioToast('Use at least 6 characters'); return; }
    try {
        const res = await fetch('/api/access/kiosk-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { showStudioToast(data.error || 'Could not save'); return; }
        if (input) input.value = '';
        showStudioToast(data.kioskPasswordSet ? 'Kiosk password saved: sign each tablet in with it' : 'Kiosk password removed');
        showStudioAccess();
    } catch (e) { showStudioToast('Could not save: the server did not answer'); }
}
window.saveKioskPassword = saveKioskPassword;

// =========================================================================
// IDLE LOCK (Settings, with the studio password): a device left unused signs out
// =========================================================================
// Use anywhere counts, inside the embedded tools and the form builder too. The tablet kiosk is
// never locked: it has its own PIN, and a client filling in a long form is not "idle".
// ponytail: the lock runs in the page; the studio password is what protects the data on the server.
let idleLockTimer = null;
let idleLastUse = Date.now();
const markUsed = () => { idleLastUse = Date.now(); };
['pointerdown', 'keydown', 'touchstart', 'wheel', 'mousemove'].forEach((ev) => window.addEventListener(ev, markUsed, { passive: true, capture: true }));
// the embedded tools are pages of their own: listen inside them as they load
document.addEventListener('load', (e) => {
    const frame = e.target;
    if (!frame || frame.tagName !== 'IFRAME') return;
    try { ['pointerdown', 'keydown', 'touchstart', 'wheel', 'mousemove'].forEach((ev) => frame.contentWindow.addEventListener(ev, markUsed, { passive: true, capture: true })); } catch (err) { /* another site */ }
}, true);

function kioskOpen() {
    for (const frame of document.querySelectorAll('iframe')) {
        try {
            const k = frame.contentDocument && frame.contentDocument.getElementById('tablet-kiosk-modal');
            if (k && k.style.display !== 'none') return true;
        } catch (e) { /* another site */ }
    }
    return false;
}

function startIdleLock(minutes) {
    if (idleLockTimer) clearInterval(idleLockTimer);
    idleLockTimer = null;
    if (!minutes) return;
    markUsed();
    idleLockTimer = setInterval(async () => {
        if (kioskOpen()) { markUsed(); return; }
        if (Date.now() - idleLastUse < minutes * 60000) return;
        clearInterval(idleLockTimer);
        try { await fetch('/api/access/logout', { method: 'POST' }); } catch (e) { /* the reload shows the sign-in page anyway */ }
        window.location.reload();
    }, 15000);
}

async function saveIdleLock(minutes) {
    try {
        const res = await fetch('/api/access/idle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ minutes: Number(minutes) }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { showStudioToast(data.error || 'Could not save'); return; }
        startIdleLock(data.idleMinutes);
        showStudioToast(data.idleMinutes ? 'Devices lock after ' + data.idleMinutes + ' minutes without use' : 'Idle lock is off');
    } catch (e) { showStudioToast('Could not save: the server did not answer'); }
}
window.saveIdleLock = saveIdleLock;

// =========================================================================
// TABLET KIOSK PIN (Settings): asked to leave the consent form kiosk on a tablet
// =========================================================================
// Stored as a short hash in poli_kiosk_exit_pin, which app-data-sync shares with every device.
// ponytail: a deterrent for a client left alone with the tablet, not a security boundary
// (a 4-digit PIN is easy to try out); the studio password protects the data itself.
const KIOSK_PIN_KEY = 'poli_kiosk_exit_pin';
function kioskPinHash(pin) {
    let h = 0;
    for (const c of 'poli-kiosk:' + String(pin)) h = (h * 31 + c.charCodeAt(0)) | 0;
    return 'h' + (h >>> 0).toString(36);
}

function showKioskPin() {
    let set = false;
    try { set = !!localStorage.getItem(KIOSK_PIN_KEY); } catch (e) { /* private window */ }
    const status = document.getElementById('kiosk-pin-status');
    if (status) status.textContent = set
        ? 'A PIN is set: leaving Kiosk Mode, and the "form submitted" screen, needs it.'
        : 'No PIN is set: anyone holding the tablet can leave Kiosk Mode.';
    const save = document.getElementById('kiosk-pin-save-btn');
    if (save) save.textContent = set ? 'Change PIN' : 'Set PIN';
    const remove = document.getElementById('kiosk-pin-remove-btn');
    if (remove) remove.style.display = set ? '' : 'none';
}
document.addEventListener('DOMContentLoaded', showKioskPin);

function saveKioskPin(event) {
    if (event) event.preventDefault();
    const field = document.getElementById('kiosk-pin-next');
    const pin = (field && field.value || '').trim();
    if (!/^[0-9]{4,8}$/.test(pin)) { showStudioToast('Use 4 to 8 digits'); return; }
    try { localStorage.setItem(KIOSK_PIN_KEY, kioskPinHash(pin)); } catch (e) { showStudioToast('This browser could not save the PIN'); return; }
    field.value = '';
    showKioskPin();
    showStudioToast('Tablet kiosk PIN saved');
}
window.saveKioskPin = saveKioskPin;

function removeKioskPin() {
    try { localStorage.removeItem(KIOSK_PIN_KEY); } catch (e) { /* private window */ }
    showKioskPin();
    showStudioToast('Tablet kiosk PIN removed');
}
window.removeKioskPin = removeKioskPin;

async function sendStudioPassword(next) {
    const current = (document.getElementById('access-current') || {}).value || '';
    try {
        const res = await fetch('/api/access/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current, next }) });
        const data = await res.json();
        if (!res.ok) { showStudioToast(data.error || 'Could not save the password'); return false; }
    } catch (e) { showStudioToast('Could not save the password: the server did not answer'); return false; }
    const form = document.getElementById('access-form');
    if (form) form.reset();
    showStudioAccess();
    return true;
}

async function saveStudioPassword(event) {
    if (event) event.preventDefault();
    const next = (document.getElementById('access-next') || {}).value || '';
    if (next.length < 8) { showStudioToast('Use at least 8 characters'); return; }
    if (await sendStudioPassword(next)) showStudioToast('Studio password saved. Other devices must sign in again.');
}
window.saveStudioPassword = saveStudioPassword;

async function removeStudioPassword() {
    if (!window.confirm('Remove the studio password? Anyone on the studio network can then open the CRM.')) return;
    if (await sendStudioPassword('')) showStudioToast('Studio password removed');
}
window.removeStudioPassword = removeStudioPassword;

async function signOutOfStudio() {
    try { await fetch('/api/access/logout', { method: 'POST' }); } catch (e) { /* the reload shows the sign-in page either way */ }
    window.location.reload();
}
window.signOutOfStudio = signOutOfStudio;
