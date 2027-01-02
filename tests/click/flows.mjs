// The jobs a studio does every day, done with real mouse clicks in a real
// browser: add, open, edit and delete a client; add, edit and remove staff;
// export files; clock in; import a CSV; fill, sign and save the tablet form.
// Each step fails loudly, so a button that stops working blocks the release.
//
//   node tests/click/flows.mjs
import { startApp, startFreshServer } from './app.mjs';
import { sleep, launchBrowser } from './cdp.mjs';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';

// "GitHub" for the Updates card: a newer version is out
const feed = http.createServer((req, res) => res.end(JSON.stringify({ tag_name: 'v9.9.9', html_url: 'https://example.invalid/notes',
  assets: [{ name: 'studio-crm-windows-x64.zip', browser_download_url: 'http://127.0.0.1:9/zip' }] }))).listen(0, '127.0.0.1');
await new Promise((r) => feed.on('listening', r));
feed.unref();
process.env.STUDIO_CRM_UPDATE_FEED = 'http://127.0.0.1:' + feed.address().port + '/';
process.env.STUDIO_CRM_FAKE_SCANNER = '1'; // a pretend scanner for the form builder's Scanner field (src/scanner.js)

const { browser: b, url, httpsPort, stop, restart } = await startApp();
const failures = [];
const text = (sel) => b.evaluate(`(document.querySelector(${JSON.stringify(sel)}) || {}).innerText || ''`);
const shown = (id) => b.evaluate(`getComputedStyle(document.getElementById(${JSON.stringify(id)})).display !== 'none'`);
const api = (path) => b.evaluate(`fetch(${JSON.stringify(path)}).then(r => r.json())`);
const rowButton = (rowSel, rowText, label) => b.evaluate(`(() => { const rows = [...document.querySelectorAll(${JSON.stringify(rowSel)})]; const row = rows.find(r => r.innerText.split('\\n').some(l => l.trim() === ${JSON.stringify(rowText)})) || rows.find(r => r.innerText.includes(${JSON.stringify(rowText)})); const el = row && [...row.querySelectorAll('button')].find(x => x.innerText.trim() === ${JSON.stringify(label)}); return el ? window.__ct.key(el) : null; })()`);
function check(ok, what) { if (!ok) throw new Error(what); }
// for something the app shows a moment after the click: looks again for five seconds
// 15 s: a fresh server and a reload on a slow Windows runner can take more than 5 (the check returns as soon as it holds);
// a page caught mid-reload counts as not yet.
async function eventually(fn, what, seconds = 15) {
  for (let i = 0; i < seconds * 5; i++) { if (await Promise.resolve().then(fn).catch(() => false)) return; await sleep(200); }
  throw new Error(typeof what === 'function' ? await what() : what);
}
// A reload: wait for the NEW page. The old one still has every function for a moment after location.reload(),
// so a wait could pass on it and the next step run while the new page loads (macOS runner, 1.0.69).
async function reloadPage() {
  await b.evaluate(`(window.__oldPage = true, location.reload(), true)`);
  await eventually(async () => b.evaluate(`!window.__oldPage && document.readyState !== 'loading'`), 'the page did not reload');
}
// clicks the visible button that runs the given onclick code
async function pressOn(onclick) {
  // in a closed More menu (1.0.65): open it first, as a person would
  await b.evaluate(`(() => { const el = [...document.querySelectorAll('details.more-menu:not([open]) .more-list > *')].find(e => (e.getAttribute('onclick') || '').trim() === ${JSON.stringify(onclick)}); const sm = el && el.closest('details').querySelector('summary'); if (sm && sm.offsetParent) sm.click(); return true; })()`);
  const key = await b.evaluate(`(() => { const el = window.__ct.all().find(e => (e.getAttribute('onclick') || '').trim() === ${JSON.stringify(onclick)}); return el ? window.__ct.key(el) : null; })()`);
  const t = key && await b.click(key);
  check(t && !t.covered, `the button for ${onclick} ` + (t ? 'is covered by ' + t.covered : 'is not on the screen'));
}
// clicks a button found in a table row, and says why when it cannot be clicked
async function press(rowSel, rowText, label) {
  // the appointment rows are in the calendar's List view (1.0.60 opens on the Day grid): choose it, as a person would
  if (rowSel === '.appointment-row') await b.evaluate(`(() => { const v = document.querySelector('[data-cal-view="list"]'); if (v && v.offsetParent && v.getAttribute('aria-pressed') !== 'true') v.click(); return true; })()`);
  const t = await b.click(await rowButton(rowSel, rowText, label));
  check(t && !t.covered, `"${label}" for ${rowText} ` + (t ? 'is covered by ' + t.covered : 'is not on the screen'));
}

// FLOW_RANGE=0-38: only those flows, so the parts can run side by side
const [flowFrom, flowTo] = (process.env.FLOW_RANGE || '0-9999').split('-').map(Number);
let flowNumber = -1;
async function flow(name, fn) {
  flowNumber++;
  if (flowNumber < flowFrom || flowNumber > flowTo) return;
  if (process.env.FLOW && !name.includes(process.env.FLOW)) return;
  b.reset();
  try {
    await b.goto(url);
    await fn();
    check(!b.seen.errors.length, 'script error: ' + b.seen.errors[0]);
    console.log('ok    ' + name);
  } catch (e) {
    failures.push(name);
    // what the page was doing, for whoever reads the log
    console.log('      ' + await b.evaluate(`JSON.stringify({ open: window.__ct.overlays(), calls: window.__ct.sig.fetches.slice(-6).map(f => f.method + ' ' + f.url + ' ' + f.status), said: window.__ct.sig.added.slice(-3), lastClick: window.__ct.sig.lastClick, refused: window.__ct.sig.refused })`).catch(() => ''));
    console.log('FAIL  ' + name + '\n      ' + e.message);
  }
}

// The studio's details, as a studio enters them once in Settings: the consent forms' studio fields are
// required and come from them (they held sample "Poli International" details before 1.0.19)
await b.goto(url);
await b.evaluate(`fetch('/api/app-data/poli_studio_profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: JSON.stringify({ studioName: 'Click Test Studio', studioAddress: '1 Test Street', studioPhone: '555-0100', studioPermit: 'TEST-1' }) }) })`);

await flow('New Client opens the form, saves, and the client is listed', async () => {
  await b.clickText('Clients');
  await b.clickText('New Client');
  check(await shown('new-client-modal-overlay'), 'New Client did not open the new client form');
  await b.type('#new-client-name', 'Flow Client');
  await b.type('#new-client-email', 'flow@example.com');
  await b.clickText('Save client');
  check(!(await shown('new-client-modal-overlay')), 'the form stayed open after Save client');
  await eventually(async () => (await text('#clients-table-tbody')).includes('Flow Client'), 'the new client is not in the list');
});

await flow('View Profile opens the profile, every tab shows, and it closes', async () => {
  await b.clickText('Clients');
  await press('.client-directory-row', 'Flow Client', 'View Profile');
  check(await shown('client-profile-modal-overlay'), 'View Profile opened nothing');
  check((await text('#client-profile-name')) === 'Flow Client', 'the profile shows the wrong client');
  for (const tab of ['Staff notes', 'Appointments', 'Waivers', 'Work and photos', 'Overview']) {
    await b.clickText(tab, '#client-profile-modal-overlay');
    check((await text('#client-profile-modal-body')).trim().length > 20, `the ${tab} tab is empty`);
  }
  await b.clickText('×', '#client-profile-modal-overlay');
  check(!(await shown('client-profile-modal-overlay')), 'the profile cannot be closed');
});

await flow('Work and photos: a photo taken or chosen on the device is added to the client, and deleted', async () => {
  // Henry, 2026-10-19: the profile only had a box for an image address
  const client = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Photo Flow Client' }) }).then(r => r.json())`);
  await b.clickText('Clients');
  await eventually(async () => (await text('#clients-table-tbody')).includes('Photo Flow Client'), 'the client is not listed');
  await press('.client-directory-row', 'Photo Flow Client', 'View Profile');
  await b.clickText('Work and photos', '#client-profile-modal-overlay');
  await eventually(async () => b.evaluate(`!!document.getElementById('tw-photo-input')`), 'there is no photo button in Work and photos');
  check(!(await b.evaluate(`!!document.getElementById('tw-url-input')`)), 'Work and photos still asks for an image address');
  await b.clickText('Take or choose a photo', '#client-profile-modal-overlay');
  // what the camera or the device's pictures hand back
  await b.evaluate(`(async () => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; const g = c.getContext('2d'); g.fillStyle = '#208040'; g.fillRect(0, 0, 40, 30);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png')); const dt = new DataTransfer(); dt.items.add(new File([blob], 'stencil.png', { type: 'image/png' }));
    const input = document.getElementById('tw-photo-input'); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await eventually(async () => b.evaluate(`!!document.querySelector('#tw-photo-preview img')`), 'the photo chosen is not shown');
  await b.type('#tw-title-input', 'Flow Stencil Photo');
  await b.type('#tw-notes-input', 'Flow photo notes');
  await b.clickText('Add to Client Gallery', '#client-profile-modal-overlay');
  await eventually(async () => (await text('#client-profile-modal-body')).includes('Flow Stencil Photo'), 'the photo was not added to the client');
  check(await b.evaluate(`[...document.querySelectorAll('#client-profile-modal-body img')].some(i => i.src.startsWith('data:image/') && i.alt === 'Flow Stencil Photo')`), 'the photo shown is not the one taken');
  check((await text('#client-profile-modal-body')).includes('Flow photo notes'), 'the notes were not kept');
  const work = (await api('/api/clients/' + client.id + '/profile')).tattoo_work || [];
  check(work.some((w) => w.title === 'Flow Stencil Photo' && !w.artist.includes('Jaxon')), 'the photo is credited to a sample artist');
  await press('.gallery-card-interactive', 'Flow Stencil Photo', 'Delete');
  // asked in the page, not in a browser box (the dialog's markup was missing before 1.0.29)
  check(await shown('data-deletion-confirm-modal'), 'Delete did not ask in the page first');
  const boxes = b.seen.dialogs.filter((d) => d !== 'file chooser');
  check(!boxes.length, 'Delete asked in a browser box: ' + boxes[0]);
  await b.clickText('Delete Photo', '#data-deletion-confirm-modal');
  await eventually(async () => !(await text('#client-profile-modal-body')).includes('Flow Stencil Photo'), 'Delete did not remove the photo');
  await b.clickText('×', '#client-profile-modal-overlay');
});

await flow('Profile photo: kept on the CRM computer, so another device shows it too', async () => {
  // until 1.0.47 the photo lived in the browser that took it, and in the shared browser data loaded whole at every page
  const made = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Portrait Flow Client' }) }).then(r => r.json())`);
  const id = (made.client || made).id;
  const openProfile = async () => {
    await b.clickText('Clients');
    await eventually(async () => (await text('#clients-table-tbody')).includes('Portrait Flow Client'), 'the client is not listed');
    await press('.client-directory-row', 'Portrait Flow Client', 'View Profile');
  };
  await openProfile();
  // the camera cannot be driven here: the picture it hands over goes straight to the function that saves it
  await b.evaluate(`(() => { const c = document.createElement('canvas'); c.width = 40; c.height = 40; c.getContext('2d').fillRect(0, 0, 40, 40); return captureAndSaveClientProfilePhoto(${id}, c.toDataURL('image/jpeg')); })()`);
  await eventually(async () => /^\/api\/photos\//.test((await api('/api/clients/' + id)).photo || ''), 'the profile photo did not become a file');
  check(!(await b.evaluate(`Object.keys(localStorage).some(k => k.startsWith('client_photo_'))`)), 'the profile photo is still kept in the browser');
  await b.goto(url);   // another device: goto starts with empty storage
  await openProfile();
  await eventually(async () => b.evaluate(`(() => { const i = document.querySelector('#client-profile-avatar img'); return !!i && i.getAttribute('src').startsWith('/api/photos/') && i.naturalWidth > 0; })()`),
    'another device does not show the profile photo');
});

await flow('Gallery: a photo for a typed client name shows on the profile, a profile photo shows in the gallery, delete removes both', async () => {
  // GitHub issue #14: the gallery and the profile kept separate photos, a typed name linked nothing, no delete
  const client = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Gallery Flow Client' }) }).then(r => r.json())`);
  await b.evaluate(`navigateToDestination('tools')`);
  await pressOn('openGalleryModal()');
  await pressOn('openUploadWorkModal()');
  await b.evaluate(`(async () => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d').fillRect(0, 0, 40, 30);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png')); const dt = new DataTransfer(); dt.items.add(new File([blob], 'work.png', { type: 'image/png' }));
    const i = document.getElementById('work-file-input'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await eventually(async () => b.evaluate(`!!document.querySelector('#work-image-preview-container img')`), 'the chosen photo is not shown');
  await b.type('#work-service-input', 'Gallery Flow Piece');
  await b.type('#work-client-search', 'gallery flow client'); // typed in another case, not picked from the list
  await b.clickText('Save to Portfolio', '#upload-work-modal');
  await eventually(async () => (await text('#gallery-grid')).includes('Gallery Flow Piece'), 'the work is not in the gallery');
  let work = (await api('/api/clients/' + client.id + '/profile')).tattoo_work || [];
  check(work.some((w) => w.title === 'Gallery Flow Piece'), 'the gallery photo is not on the client profile: ' + JSON.stringify(work.map((w) => w.title)));
  // a photo added on the profile shows in the gallery, under its client in the By Client view
  await b.evaluate(`fetch('/api/clients/${client.id}/tattoo-work', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Profile Flow Piece', image_url: 'data:image/png;base64,iVBORw0KGgo=' }) })`);
  await b.evaluate(`loadGalleryData().then(() => { document.getElementById('gallery-mode-select').value = 'client'; renderGalleryGrid(); })`);
  await eventually(async () => (await text('#gallery-grid')).includes('Profile Flow Piece'), 'the profile photo is not in the gallery');
  check((await text('#gallery-grid')).includes('Gallery Flow Client'), 'By Client shows no heading for the client');
  // delete in the gallery: asked in the page, then gone from the gallery and from the profile
  await press('#gallery-grid > div', 'Gallery Flow Piece', 'Delete');
  check(await shown('data-deletion-confirm-modal'), 'Delete did not ask in the page first');
  await b.clickText('Delete Photo', '#data-deletion-confirm-modal');
  await eventually(async () => !(await text('#gallery-grid')).includes('Gallery Flow Piece'), async () => 'Delete did not remove the work from the gallery: ' + JSON.stringify((await api('/api/gallery')).filter((w) => /Flow/.test(w.service_type)).map((w) => w.id + ' ' + w.service_type)));
  work = (await api('/api/clients/' + client.id + '/profile')).tattoo_work || [];
  check(!work.some((w) => w.title === 'Gallery Flow Piece'), 'the deleted work is still on the client profile');
  check(work.some((w) => w.title === 'Profile Flow Piece'), 'Delete removed the wrong photo');
  const boxes = b.seen.dialogs.filter((d) => d !== 'file chooser');
  check(!boxes.length, 'a browser box was used: ' + boxes[0]);
});
await flow('Gallery: Link B&A Pair picks two gallery photos, the pair shows under Before & After Pairs, deleting it keeps the photos', async () => {
  // Henry, 2026-10-25: the pair asked for a web address, saved to the browser only and was never shown
  const add = (title) => b.evaluate(`fetch('/api/gallery', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ service_type: '${title}', image_url: 'data:image/png;base64,iVBORw0KGgo=' }) }).then(r => r.json())`);
  const before = await add('Pair Flow Before'), after = await add('Pair Flow After');
  await b.evaluate(`navigateToDestination('tools')`);
  await pressOn('openGalleryModal()');
  await pressOn('openBeforeAfterLinkModal()');
  await eventually(async () => (await b.evaluate(`document.querySelectorAll('#ba-before-select option').length`)) > 2, 'the Before picker lists no gallery photos');
  await b.type('#ba-set-title', 'Pair Flow Set');
  await b.evaluate(`(() => { for (const [id, v] of [['ba-before-select', ${before.id}], ['ba-after-select', ${after.id}]]) { const s = document.getElementById(id); s.value = String(v); s.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
  check(await b.evaluate(`!!document.querySelector('#ba-after-preview img')`), 'the chosen After photo is not previewed');
  await b.clickText('Link & Save Pair', '#gallery-before-after-modal-overlay');
  await eventually(async () => (await api('/api/gallery-pairs')).some((p) => p.title === 'Pair Flow Set'), 'the pair was not saved by the studio');
  await b.evaluate(`(() => { const m = document.getElementById('gallery-mode-select'); m.value = 'pairs'; m.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await eventually(async () => (await text('#gallery-grid')).includes('Pair Flow Set'), 'the pair is not shown under Before & After Pairs');
  check(!(await text('#gallery-grid')).includes('Pair Flow Before'), 'Before & After Pairs also lists single photos');
  await press('#gallery-grid > div', 'Pair Flow Set', 'Delete pair');
  await b.clickText('Delete Pair', '#data-deletion-confirm-modal');
  await eventually(async () => !(await api('/api/gallery-pairs')).some((p) => p.title === 'Pair Flow Set'), 'Delete pair did not remove the pair');
  const titles = (await api('/api/gallery')).map((w) => w.service_type);
  check(titles.includes('Pair Flow Before') && titles.includes('Pair Flow After'), 'deleting the pair deleted its photos');
});
await flow('Tattoo Removal Estimator: Calculate with every factor chosen shows the estimate', async () => {
  // Henry, 2026-10-25: Calculate did nothing (a script error in the date helper)
  await b.goto(url + 'tools/tattoo-removal-estimator/index.html');
  await eventually(async () => b.evaluate(`!!document.getElementById('calc-btn')`), 'the removal estimator did not open');
  await b.evaluate(`[...document.querySelectorAll('#calc-form select')].forEach((s) => { const o = [...s.options].find((o) => o.value); if (o) { s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); } })`);
  await b.clickText('Calculate Kirby-Desai Estimate');
  await eventually(async () => b.evaluate(`!document.getElementById('results').hidden && getComputedStyle(document.getElementById('results')).display !== 'none'`), async () => 'no estimate shown: ' + (b.seen.errors[0] || await text('#calc-errors')));
});
await flow('Flash: a sheet, a design with no price prints POA, edit, claim for a client with the date, make available, repeatable counts bookings, print and CSV', async () => {
  // roadmap step 15: blank fields were saved as invented figures ($250, 2 h, "3RL Line + 7RM Shading"), claims were a typed name
  const client = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Flash Flow Client' }) }).then(r => r.json())`);
  await b.evaluate(`navigateToDestination('tools')`);
  await pressOn('openGalleryModal()');
  await pressOn("switchGalleryTab('flash')");
  // a sheet with its printed header
  await pressOn('openFlashSheetModal(true)');
  await b.type('#flash-sheet-name', 'Flow Sheet');
  await b.type('#flash-sheet-artist', 'Flow Artist');
  await b.clickText('Save Sheet', '#flash-sheet-modal');
  await eventually(async () => (await b.evaluate(`document.getElementById('flash-filter-sheet').selectedOptions[0].text`)) === 'Flow Sheet', 'the new sheet is not the one shown');
  // a design with only a title: no invented price, time, needles or pigments
  await b.clickText('Upload', '#gallery-modal');
  check(await shown('upload-flash-modal'), 'Upload on the Flash tab did not open the flash form');
  check(await b.evaluate(`document.getElementById('flash-sheet-select').value`) !== '', 'a design added while a sheet is shown does not go in that sheet');
  await b.type('#flash-title-input', 'Flow Moth');
  await b.clickText('Publish Flash Sheet', '#upload-flash-modal');
  await eventually(async () => (await text('#flash-grid')).includes('Flow Moth'), 'the new design is not on the sheet');
  let f = (await api('/api/flash')).find((x) => x.title === 'Flow Moth');
  check(f.price === null && f.deposit === null && f.est_duration_hours === null && !f.needle_specs && !f.pigment_palette,
    'a blank field was saved with a value: ' + JSON.stringify({ price: f.price, deposit: f.deposit, hours: f.est_duration_hours, needles: f.needle_specs, pigments: f.pigment_palette }));
  check((await text('#flash-grid')).includes('POA'), 'a design with no price does not say POA');
  check(!(await text('#flash-grid')).includes('$0.00'), 'a design with no price shows $0.00');
  // edit: a price, a size and the time; the card shows them
  await press('#flash-grid > div', 'Flow Moth', 'Edit');
  check(await b.evaluate(`document.getElementById('flash-title-input').value`) === 'Flow Moth', 'Edit did not open the design');
  await b.type('#flash-price-input', '180');
  await b.type('#flash-size-input', '10 x 8 cm');
  await b.type('#flash-hours-input', '1.5');
  await b.clickText('Save Changes', '#upload-flash-modal');
  await eventually(async () => (await text('#flash-grid')).includes('10 x 8 cm'), 'the edit is not on the card');
  f = (await api('/api/flash')).find((x) => x.title === 'Flow Moth');
  check(f.price === 180 && f.est_duration_hours === 1.5, 'Edit saved ' + JSON.stringify({ price: f.price, hours: f.est_duration_hours }));
  // claim: a client from the list and the date
  await press('#flash-grid > div', 'Flow Moth', 'Claim');
  check(await shown('flash-claim-modal'), 'Claim did not open its window (a browser box was the old way)');
  await b.type('#flash-claim-client-search', 'Flash Flow');
  await eventually(async () => (await text('#flash-claim-client-autocomplete-dropdown')).includes('Flash Flow Client'), 'typing a name does not offer the client');
  await b.evaluate(`document.querySelector('#flash-claim-client-autocomplete-dropdown [data-id="${client.id}"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  await b.clickText('Save Claim', '#flash-claim-modal');
  await eventually(async () => (await text('#flash-grid')).includes('Claimed by Flash Flow Client'), 'the claim is not on the card');
  f = (await api('/api/flash')).find((x) => x.title === 'Flow Moth');
  check(f.claimed_by_client_id === client.id && f.bookings.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(f.bookings[0].date), 'the claim did not keep the client and the date: ' + JSON.stringify(f.bookings));
  // make available again: the reservation goes
  await press('#flash-grid > div', 'Flow Moth', 'Make Available');
  await eventually(async () => !(await text('#flash-grid')).includes('Claimed by Flash Flow Client'), 'Make Available did not free the design');
  f = (await api('/api/flash')).find((x) => x.title === 'Flow Moth');
  check(f.status === 'available' && f.bookings.length === 0, 'Make Available left ' + JSON.stringify({ status: f.status, bookings: f.bookings.length }));
  // repeatable: two claims, still for sale, booked twice
  await press('#flash-grid > div', 'Flow Moth', 'Edit');
  await b.evaluate(`document.getElementById('flash-status-select').value = 'repeatable'`);
  await b.clickText('Save Changes', '#upload-flash-modal');
  // the available card already has a Claim button: wait for the saved status, or a slow runner claims it as available
  await eventually(async () => (await api('/api/flash')).find((x) => x.title === 'Flow Moth').status === 'repeatable' && (await text('#flash-grid')).includes('Repeatable'), 'the design did not become repeatable');
  for (let i = 0; i < 2; i++) {
    await eventually(async () => !!(await rowButton('#flash-grid > div', 'Flow Moth', 'Claim')), 'a repeatable design has no Claim button');
    await press('#flash-grid > div', 'Flow Moth', 'Claim');
    await b.type('#flash-claim-client-search', 'Flash Flow');
    await eventually(async () => (await text('#flash-claim-client-autocomplete-dropdown')).includes('Flash Flow Client'), 'typing a name does not offer the client');
    await b.evaluate(`document.querySelector('#flash-claim-client-autocomplete-dropdown [data-id="${client.id}"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
    // a second booking is another day: the same form sent twice within 1.5 s is dropped as a double tap
    if (i === 1) await b.evaluate(`document.getElementById('flash-claim-date').value = '2030-01-15'`);
    await b.clickText('Save Claim', '#flash-claim-modal');
    const booked = i === 0 ? 'Booked once' : 'Booked 2 times';
    await eventually(async () => (await text('#flash-grid')).includes(booked), 'a repeatable design does not count its bookings');
  }
  await eventually(async () => (await text('#flash-grid')).includes('Booked 2 times'), 'a repeatable design does not count its bookings');
  check((await text('#flash-summary')).includes('Repeatable'), 'no summary strip');
  // print preview of the sheet and the price list, then the CSV
  await pressOn("openFlashPrintModal('sheet')");
  // the preview reloads on every option: read it only once its page is there
  const preview = () => b.evaluate(`((document.getElementById('flash-print-preview').contentDocument || {}).body || {}).innerText || ''`);
  await eventually(async () => (await preview()).includes('Flow Moth'), 'the print preview does not show the sheet');
  const sheetText = await preview();
  check(sheetText.includes('Flow Sheet') && sheetText.includes('Flow Artist') && sheetText.includes('REPEATABLE'), 'the printed sheet lacks its header or the badge: ' + sheetText.slice(0, 200));
  await b.evaluate(`(() => { const s = document.getElementById('flash-print-mode'); s.value = 'list'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await eventually(async () => (await preview()).includes('Flash price list'), 'the price list does not show');
  await b.clickText('Print / Save as PDF', '#flash-print-modal');
  await b.evaluate(`closeFlashPrintModal()`);
  await pressOn('exportFlashCsv()');
  const boxes = b.seen.dialogs.filter((d) => d !== 'file chooser');
  check(!boxes.length, 'a browser box was used: ' + boxes[0]);
});

await flow('Two quick taps on Save make one client, not two', async () => {
  await b.goto(url);
  await b.clickText('Clients');
  await b.clickText('New Client');
  await b.type('#new-client-name', 'Double Tap');
  await b.evaluate(`(() => { const btn = [...document.querySelectorAll('#new-client-modal-overlay button')].find(x => /Save client/.test(x.innerText)); btn.click(); btn.click(); })()`);
  await sleep(1500);
  const copies = (await api('/api/clients')).filter((c) => c.name === 'Double Tap');
  check(copies.length === 1, `two taps saved ${copies.length} clients`);
  await b.evaluate(`fetch('/api/clients/${copies[0] && copies[0].id}', { method: 'DELETE' })`);
});

await flow('On a phone, nothing is cut off on any screen', async () => {
  await b.phone();
  try {
    for (const dest of ['dashboard', 'clients', 'calendar', 'inventory', 'compliance', 'finance', 'team', 'tools', 'settings']) {
      await b.goto(url);
      await b.evaluate(`navigateToDestination('${dest}')`);
      await sleep(400);
      // past the right edge, shown, and not inside a box that scrolls sideways: no finger can reach it
      const cut = await b.evaluate(`(() => { const v = innerWidth;
        const scrolls = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if ((o === 'auto' || o === 'scroll') && p.getBoundingClientRect().right <= v + 2) return true; } return false; };
        const seen = (e) => { for (let p = e; p; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.display === 'none' || cs.visibility === 'hidden') return false; } return true; };
        return [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.left < v && r.right > v + 2 && getComputedStyle(e).position !== 'fixed' && seen(e) && !scrolls(e); })
          .filter((e, i, all) => !all.some(o => o !== e && o.contains(e))).map(e => e.id || e.tagName).slice(0, 3); })()`);
      check(!cut.length, `${dest}: cut off on a phone: ${cut.join(', ')}`);
    }
  } finally { await b.desktop(); }
});

await flow('Edit client saves the change; Archive hides the client, Restore brings it back', async () => {
  await b.clickText('Clients');
  await press('.client-directory-row', 'Flow Client', 'View Profile');
  await b.clickText('Edit client');
  check((await b.evaluate(`document.getElementById('new-client-name').value`)) === 'Flow Client', 'the edit form is not filled with the client');
  await b.type('#new-client-phone', '555-7777');
  await b.clickText('Save changes');
  await eventually(async () => (await text('#client-profile-tags')).includes('555-7777'), 'the profile does not show the edited phone');
  await eventually(async () => (await api('/api/clients')).some((c) => c.name === 'Flow Client' && c.phone === '555-7777'), 'the edit was not saved');
  await b.clickText('Archive', '#client-profile-modal-overlay');
  await eventually(async () => !(await api('/api/clients')).some((c) => c.name === 'Flow Client'), 'the client was not archived');
  check((await api('/api/clients?archived=1')).some((c) => c.name === 'Flow Client'), 'the archived client is not in the archived list');
  await b.clickText('Archived clients');
  await eventually(async () => (await text('#clients-table-tbody')).includes('Flow Client'), 'Archived clients does not show the client');
  await press('.client-directory-row', 'Flow Client', 'Restore');
  await eventually(async () => (await api('/api/clients')).some((c) => c.name === 'Flow Client'), 'the client was not restored');
  await b.clickText('Back to clients');
  await eventually(async () => (await text('#clients-table-tbody')).includes('Flow Client'), 'Back to clients does not show the client');
});

await flow('Erase data: an archived client only, after their name is typed; this browser forgets them too', async () => {
  const c = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Erase Flow Person', email: 'erase.flow@example.com' }) }).then(r => r.json())`);
  await b.evaluate(`localStorage.setItem('studio_tip_records', JSON.stringify([{ client: 'Erase Flow Person', amount: 5 }, { client: 'Someone Else', amount: 7 }]))`);
  await b.clickText('Clients');
  await press('.client-directory-row', 'Erase Flow Person', 'View Profile');
  await eventually(async () => (await text('#client-profile-name')).includes('Erase Flow Person'), 'the profile did not open');
  check((await b.evaluate(`getComputedStyle(document.getElementById('client-profile-erase-btn')).display`)) === 'none', 'Erase data shows on a client who is not archived');
  await b.evaluate(`closeClientProfileModal()`);
  await b.evaluate(`fetch('/api/clients/${c.id}', { method: 'DELETE' })`);
  await b.clickText('Archived clients');
  await eventually(async () => (await text('#clients-table-tbody')).includes('Erase Flow Person'), 'Archived clients does not show the client');
  await press('.client-directory-row', 'Erase Flow Person', 'View Profile');
  await b.clickText('Erase data', '#client-profile-modal-overlay');
  check((await b.evaluate(`document.getElementById('client-erase-keep-until').value`)) === (await b.evaluate(`new Date().toLocaleDateString('sv')`)), 'with no signed forms the date is not today');
  check(await b.evaluate(`document.getElementById('client-erase-btn').disabled`), 'Erase can be pressed before the name is typed');
  await b.type('#client-erase-typed', 'Erase Flow');
  check(await b.evaluate(`document.getElementById('client-erase-btn').disabled`), 'Erase can be pressed with half the name');
  await b.type('#client-erase-typed', 'erase flow person');
  check(!(await b.evaluate(`document.getElementById('client-erase-btn').disabled`)), 'Erase stays off after the name is typed');
  await b.clickText('Erase', '#client-erase-modal-overlay');
  await eventually(async () => !(await api('/api/clients?archived=1')).some((x) => x.name === 'Erase Flow Person'), 'the client was not erased');
  const tips = JSON.parse(await b.evaluate(`localStorage.getItem('studio_tip_records')`));
  check(tips.length === 1 && tips[0].client === 'Someone Else', 'this browser still keeps the erased client in its tip records');
  check((await b.evaluate(`getComputedStyle(document.getElementById('client-erase-modal-overlay')).display`)) === 'none', 'the Erase window stays open');
  await b.clickText('Back to clients');
});

await flow('Settings: the category reorder levels are listed, changed, added and saved', async () => {
  const before = await b.evaluate(`localStorage.getItem('poli_studio_profile')`);
  try {
    await b.evaluate(`StudioSettings.save({ inventory: { categoryThresholds: { Inks: 4 } } })`);
    await b.evaluate(`openVatSettingsModal()`);
    await eventually(async () => (await b.evaluate(`(document.querySelector('[data-category-threshold="Inks"]') || {}).value`)) === '4', 'the card does not list the Inks rule');
    await b.type('[data-category-threshold="Inks"]', '6');
    await b.type('#settings-new-cat-name', 'Disposables');
    await b.type('#settings-new-cat-threshold', '12');
    await b.type('#settings-global-reorder-threshold', '9');
    await b.clickText('Save Category Thresholds');
    const inv = await b.evaluate(`StudioSettings.get().inventory`);
    check(inv.categoryThresholds.Inks === 6 && inv.categoryThresholds.Disposables === 12, 'the levels were not saved: ' + JSON.stringify(inv.categoryThresholds));
    check(inv.reorderThreshold === 9, 'the default level was not saved: ' + inv.reorderThreshold);
    check((await b.evaluate(`(document.querySelector('[data-category-threshold="Disposables"]') || {}).value`)) === '12', 'the new rule is not listed after saving');
    check((await b.evaluate(`document.getElementById('settings-new-cat-name').value`)) === '', 'the new rule stays in the add field');
    await b.type('#settings-new-cat-name', 'Gloves');
    await b.type('#settings-new-cat-threshold', '3');
    await b.clickText('Add Category Rule');
    check((await b.evaluate(`StudioSettings.get().inventory.categoryThresholds.Gloves`)) === 3, 'Add Category Rule did not add the rule');
  } finally {
    await b.evaluate(`localStorage.setItem('poli_studio_profile', ${JSON.stringify(before)} || '{}')`);
  }
});

await flow('Staff: add, edit, select and remove a team member', async () => {
  await b.clickText('Staff Login');
  await eventually(async () => (await text('#staff-list-body')).includes('Select'), 'the staff list is empty');
  await b.clickText('Add staff member');
  await b.type('#staff-form-name', 'Flow Artist');
  await b.clickText('Save staff member');
  await eventually(async () => (await text('#staff-list-body')).includes('Flow Artist'), 'the new staff member is not listed');
  await press('.staff-row', 'Flow Artist', 'Edit');
  await b.type('#staff-form-name', 'Flow Piercer');
  await b.clickText('Save staff member');
  await eventually(async () => (await api('/api/staff')).some((s) => s.name === 'Flow Piercer'), 'the staff edit was not saved');
  await press('.staff-row', 'Flow Piercer', 'Select');
  check((await text('#topbar-user-name')) === 'Flow Piercer', 'Select did not change the name in the top bar');
  check((await b.evaluate(`[...document.getElementById('new-appt-artist').options].map(o => o.textContent).join()`)).includes('Flow Piercer'), 'the new staff member cannot be chosen for an appointment');
  await press('.staff-row', 'Flow Piercer', 'Remove');
  await eventually(async () => !(await api('/api/staff')).some((s) => s.name === 'Flow Piercer'), 'the staff member was not removed');
  await b.clickText('×', '#staff-login-modal-overlay');
  check(!(await shown('staff-login-modal-overlay')), 'the staff window cannot be closed');
});

await flow('Shift rota: add a shift, export it as CSV and PDF, remove it', async () => {
  await b.clickText('Calendar');
  // the demo rota has shifts of its own: this one is told apart by its station
  await b.evaluate(`document.getElementById('rota-date').value = new Date().toLocaleDateString('en-CA')`);
  await b.evaluate(`document.getElementById('rota-station').value = 'Flow Station'`);
  await b.clickText('Add shift');
  await eventually(async () => (await text('#shift-roster-tbody')).includes('Flow Station'), 'the shift is not in the rota');
  for (const [button, file] of [['Download as CSV', 'shift_roster.csv'], ['Export Formatted PDF', 'shift_roster.pdf']]) {
    await b.clickText('Export Shift Roster');
    await b.clickText(button);
    await sleep(1000);
    check(b.seen.downloads.includes(file), `${button} said it exported, but no ${file} was downloaded`);
  }
  await press('#shift-roster-tbody tr', 'Flow Station', 'Remove');
  await eventually(async () => !(await text('#shift-roster-tbody')).includes('Flow Station'), 'the shift was not removed');
});

await flow('Staff shifts: clock in shows on shift, clock out, and the window closes', async () => {
  await b.clickText('Calendar');
  await b.clickText('Staff Shifts');
  await b.clickText('Clock in', '#shift-modal');
  await eventually(async () => (await text('#shift-status-text')).startsWith('On shift'), 'the status did not change after clocking in');
  await b.clickText('Clock out', '#shift-modal');
  check((await text('#shift-status-text')) === 'Off shift', 'the status did not change after clocking out');
  // one button clocks in and out: a double tap must not clock in and straight back out
  await b.evaluate(`(() => { const btn = document.getElementById('shift-toggle-btn'); btn.click(); btn.click(); })()`);
  await eventually(async () => (await text('#shift-status-text')).startsWith('On shift'), 'a double tap on Clock in left the person off shift');
  await sleep(800);
  check((await text('#shift-status-text')).startsWith('On shift'), 'a double tap on Clock in clocked in and straight back out');
  await b.clickText('Clock out', '#shift-modal');
  await b.clickText('×', '#shift-modal');
  check(!(await shown('shift-modal')), 'the shift window cannot be closed');
});

await flow('A waiver signed in the profile can be read back and downloaded', async () => {
  // a client with no waiver yet, as in Henry's report
  await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Waiver Flow' }) })`);
  await b.goto(url);
  await b.clickText('Clients');
  await press('.client-directory-row', 'Waiver Flow', 'View Profile');
  await b.clickText('Waivers', '#client-profile-modal-overlay');
  await b.clickText('Open', '#client-profile-modal-overlay');
  check((await b.evaluate(`document.getElementById('waiver-client-search').value`)) === 'Waiver Flow', 'the signing window does not know which client it is for');
  await b.type('#waiver-service-input', 'Helix piercing');
  await b.scribble('#waiver-sig-canvas');
  // Henry, 2026-10-20: "nothing gets written". The ink is dark: on the dark pad it was invisible.
  check(await b.evaluate(`getComputedStyle(document.getElementById('waiver-sig-canvas')).backgroundColor === 'rgb(255, 255, 255)'`), 'the signature pad is not white, so the dark ink cannot be seen');
  await b.clickText('Sign & Log Waiver', '#waiver-modal');
  await eventually(async () => (await api('/api/waivers')).some((w) => w.client_name === 'Waiver Flow' && w.signature), 'the waiver was not saved');
  await b.goto(url);
  await b.clickText('Clients');
  await press('.client-directory-row', 'Waiver Flow', 'View Profile');
  await b.clickText('Waivers', '#client-profile-modal-overlay');
  await b.clickText('View waiver');
  await eventually(async () => (await text('#waiver-record-modal-overlay')).includes('Helix piercing'), 'View waiver does not show the signed waiver');
  check(await b.evaluate(`!!document.querySelector('#waiver-record-modal-overlay img[alt="Client signature"]')`), 'the signature is not shown');
  b.reset();
  await b.clickText('Download PDF');
  await eventually(async () => b.seen.downloads.some((d) => d.endsWith('.pdf')), 'Download PDF made no file');
});

await flow('A Print button prints its own window, nothing else', async () => {
  // Henry, 2026-10-22: the health directory, artist splits and stock labels each printed 25 to 33 pages of the CRM
  await b.goto(url);
  for (const id of ['client-directory-modal-overlay', 'commission-modal', 'printable-qr-tags-modal-overlay', 'session-duration-report-modal-overlay', 'daily-summary-modal-overlay']) {
    await b.evaluate(`(forceShowModal('${id}'), printWindowOf(document.querySelector('#${id} [onclick="printWindowOf(this)"]')))`);
    await b.media('print');
    const extra = await b.evaluate(`[...document.body.querySelectorAll('*')].filter((e) => e.offsetParent !== null && e.getBoundingClientRect().height > 0 && !e.closest('#${id}') && !e.contains(document.getElementById('${id}'))).length`);
    await b.media('');
    await b.evaluate(`(dispatchEvent(new Event('afterprint')), forceHideModal('${id}'), 1)`);
    check(extra === 0, `printing ${id} also prints ${extra} things from outside it`);
  }
});

await flow('Log Activity saves the activity to the stream', async () => {
  // Henry, 2026-10-22: Log Action closed the window and saved nothing
  await b.goto(url);
  await b.clickText('Log Activity');
  await b.type('#log-title-input', 'Autoclave Cleaned Flow');
  await b.type('#log-details-input', 'Chamber wiped, gasket checked');
  await b.clickText('Log Action', '#quick-log-modal');
  await eventually(async () => JSON.stringify(await api('/api/activity-logs?limit=20')).includes('Chamber wiped, gasket checked'), 'the activity was not saved');
  check(!(await shown('quick-log-modal')), 'the Log Activity window stayed open after saving');
});

await flow('A sanitization checklist is kept by the studio and shown under Past Logs', async () => {
  // Henry, 2026-10-22: the checklist said saved, but it was kept in that browser and shown nowhere
  await b.goto(url);
  // one saved by a browser before 1.0.31 moves to the studio database
  await b.evaluate(`(localStorage.setItem('studio_sanitization_logs', JSON.stringify([{ supervisor: 'Old Tablet', notes: 'Browser Only Flow', items: [{ item: 'Sharps sealed', done: true }], timestamp: '2026-10-20T22:00:00.000Z' }])), 1)`);
  await b.evaluate(`(openSanitizationChecklistModal(), 1)`);
  await b.evaluate(`(document.querySelector('.sani-chk').click(), 1)`);
  await b.type('#sani-autoclave-id', '1042');
  await b.type('#sani-notes', 'Server Kept Flow');
  await b.clickText('Save closing checklist', '#sanitization-checklist-modal-overlay');
  await eventually(async () => JSON.stringify(await api('/api/compliance/sanitization-logs')).includes('Server Kept Flow'), 'the checklist was not saved by the studio');
  await b.evaluate(`(openSanitizationLogsModal(), 1)`);
  await eventually(async () => (await text('#sanitization-logs-modal-overlay')).includes('Server Kept Flow'), 'Past Logs does not show the checklist');
  await eventually(async () => (await text('#sanitization-logs-modal-overlay')).includes('Browser Only Flow'), 'a checklist kept in the browser did not move to the studio');
  check((await b.evaluate(`localStorage.getItem('studio_sanitization_logs')`)) === null, 'the moved checklist is still in the browser');
});

await flow('Check expiry dates lists the stock lots with their expiry', async () => {
  // Henry, 2026-10-22: Open Audit (Alt+O) showed an empty window
  await b.goto(url);
  const items = (await api('/api/inventory/sterile-audit')).audit;
  check(items.length > 0, 'the demo studio has no stock to audit');
  await pressOn('openSterileAuditModal()');
  await eventually(async () => (await b.evaluate(`document.querySelectorAll('#sterile-audit-modal-overlay tbody tr').length`)) === items.length, 'the lot audit does not list every stock item');
  check((await text('#sterile-audit-modal-overlay')).includes(items[0].name), 'the lot audit does not name the items');
});

await flow('The Activity panel exports the activity log as a PDF', async () => {
  // Henry, 2026-10-22: where can this be saved as a PDF? The export window existed, no button opened it
  await b.goto(url);
  await b.evaluate(`(toggleActivityDrawer(), 1)`);
  await sleep(900); // the drawer slides in
  await pressOn('openActivityExportModal()');
  check(await shown('export-csv-modal'), 'Export does not open the export window');
  b.reset();
  await pressOn("confirmActivityExport('pdf')");
  await eventually(async () => b.seen.downloads.some((d) => d.endsWith('.pdf')), 'the activity log PDF was not made');
});

await flow('Health Alerts: View Profile opens the profile in front', async () => {
  await b.goto(url);
  await b.clickText('Clients');
  await pressOn('openClientDirectoryModal()');
  // the client list behind has a View Profile button with the same label and action: name this one
  await b.evaluate(`[...document.querySelectorAll('#client-directory-modal-overlay button')].find(x => /View Profile/.test(x.innerText)).id = 'alerts-view-profile'`);
  const t = await b.click(await b.evaluate(`window.__ct.key(document.getElementById('alerts-view-profile'))`));
  check(t && !t.covered, 'View Profile in Health Alerts cannot be clicked');
  await sleep(500);
  const front = await b.evaluate(`(() => { const r = document.getElementById('client-profile-name').getBoundingClientRect(); return document.getElementById('client-profile-modal-overlay').contains(document.elementFromPoint(r.left + 5, r.top + r.height / 2)); })()`);
  check(front, 'the profile opened behind the alerts window');
});

await flow('Health Alerts: the search box, Latex Allergy and Medical Flags narrow the list', async () => {
  for (const c of [{ name: 'Alertflow Latex', allergies: 'Latex gloves' }, { name: 'Alertflow Heart', allergies: 'None', medical_history: 'Heart condition' }, { name: 'Alertflow Clear', allergies: 'None', medical_history: 'None' }])
    await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(c))} }).then(r => r.status)`);
  await b.goto(url);
  await b.clickText('Clients');
  await pressOn('openClientDirectoryModal()');
  const listed = () => b.evaluate(`[...document.querySelectorAll('#client-directory-modal-body strong')].map(s => s.innerText).filter(n => n.startsWith('Alertflow')).sort().join(',')`);
  const expect = async (want, what) => eventually(async () => (await listed()) === want, async () => what + ': listed ' + (await listed()));
  await b.type('#client-directory-search-input', 'alertflow');
  await expect('Alertflow Clear,Alertflow Heart,Alertflow Latex', 'the search lists all three');
  check(/Allergy: Latex gloves/.test(await text('#client-directory-modal-body')), 'the latex allergy is not shown on the client');
  await b.evaluate(`document.getElementById('client-directory-latex-filter').click()`);
  await expect('Alertflow Latex', 'Latex Allergy');
  await b.evaluate(`document.getElementById('client-directory-latex-filter').click()`);
  await b.evaluate(`document.getElementById('client-directory-medical-filter').click()`);
  await expect('Alertflow Heart,Alertflow Latex', 'Medical Flags');
  await b.type('#client-directory-search-input', 'heart');
  await expect('Alertflow Heart', 'search plus Medical Flags');
  await b.type('#client-directory-search-input', 'zzzq');
  await eventually(async () => /No client matches/.test(await text('#client-directory-modal-body')), 'no "No client matches" for a search that finds nobody');
});

await flow('Record Payment saves a payment', async () => {
  await b.goto(url);
  await b.clickText('Finance');
  const before = (await api('/api/financial')).length;
  await pressOn('openQuickRecordPaymentModal()');
  await b.type('#record-payment-amount', '50');
  await b.clickText('Save payment');
  await eventually(async () => (await api('/api/financial')).length === before + 1, 'Record Payment saved nothing');
  check(!(await b.evaluate(`getComputedStyle(document.getElementById('deposit-ledger-modal-overlay')).display !== 'none'`)), 'Record Payment opened the deposit ledger');
});

await flow('Book an appointment for a client picked from the list, then edit it', async () => {
  await b.goto(url);
  await b.clickText('Calendar');
  await pressOn('openQuickNewAppointmentModal()');
  // a slow studio computer: the client list answers late, after the client is picked (macOS runners
  // showed the answers for "Alex R", "Alex Ri"... clearing the pick, so the booking had no client)
  await b.evaluate(`(() => { const f = window.fetch; let n = 0; window.fetch = (u, o) => String(u).endsWith('/api/clients') ? new Promise((r) => setTimeout(r, 300 + 700 * n++)).then(() => f(u, o)) : f(u, o); })()`);
  await b.type('#new-appt-client', 'Alex Riv');
  await eventually(async () => (await text('#new-appt-client-autocomplete-dropdown')).includes('Alex Rivera'), 'typing a name does not offer the existing client');
  // the suggestion is picked with the mouse, as a person does
  const pick = await b.evaluate(`(() => { const row = [...document.querySelectorAll('#new-appt-client-autocomplete-dropdown [data-id]')].find(r => r.innerText.includes('Alex Rivera')); const r = row.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, id: row.dataset.id }; })()`);
  await b.evaluate(`document.querySelector('#new-appt-client-autocomplete-dropdown [data-id="${pick.id}"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  check((await b.evaluate(`document.getElementById('new-appt-client-id').value`)) === pick.id, 'picking the client did not choose them');
  await sleep(2500); // every late answer is in
  check((await b.evaluate(`document.getElementById('new-appt-client-id').value`)) === pick.id, 'a late answer for an earlier letter forgot the client picked');
  await b.evaluate(`(() => { const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }; set('new-appt-date', '2031-03-04'); set('new-appt-time', '11:00'); set('new-appt-notes', 'Edit check'); })()`);
  await b.clickText('Book appointment', '#new-appointment-modal-overlay');
  let appt;
  await eventually(async () => { appt = (await api('/api/appointments')).find((a) => a.notes === 'Edit check'); return !!appt; }, 'the appointment was not booked');
  check(String(appt.client_id) === pick.id, 'the booking is not linked to the client picked from the list: ' + JSON.stringify({ saved: appt.client_id, name: appt.client_name, picked: pick.id, field: await b.evaluate(`document.getElementById('new-appt-client-id').value`) }));
  // Edit: change the deposit
  await b.goto(url);
  await b.clickText('Calendar');
  await press('.appointment-row', 'Mar 4, 2031', 'Edit');
  check((await text('#new-appt-title')) === 'Edit Appointment', 'Edit did not open the appointment');
  check((await b.evaluate(`document.getElementById('new-appt-notes').value`)) === 'Edit check', 'Edit opened another appointment');
  await b.type('#new-appt-price', '200');
  await b.type('#new-appt-deposit', '75');
  await b.clickText('Save changes', '#new-appointment-modal-overlay');
  await eventually(async () => Number((await api('/api/appointments')).find((a) => a.id === appt.id).deposit_paid) === 75, 'the change was not saved');
  check((await api('/api/appointments')).filter((a) => a.notes === 'Edit check').length === 1, 'Save changes booked a second appointment');
  // the deposit and what is still to pay, at a glance in the list
  await eventually(async () => { const row = await b.evaluate(`[...document.querySelectorAll('.appointment-row')].find(r => r.innerText.includes('Mar 4, 2031'))?.innerText || ''`); return row.includes('75.00') && row.includes('125.00'); }, 'the list does not show the deposit and the amount still to pay');
  // Henry, 2026-10-17: Completed left "Total spent" unchanged. It offers the payment, filled in with the client and price.
  const spentBefore = (await api(`/api/clients/${pick.id}/profile`)).stats.totalSpend;
  await press('.appointment-row', 'Mar 4, 2031', 'Completed');
  await eventually(async () => shown('record-payment-modal-overlay'), 'Completed does not offer to record the payment');
  await eventually(async () => (await b.evaluate(`document.getElementById('record-payment-amount').value`)) === '125.00', 'the payment is not filled in with the price less the deposit');   // 200 - 75, as Today (1.0.86)
  check((await b.evaluate(`document.getElementById('record-payment-client').value`)) === 'Alex Rivera', 'the payment is not filled in with the client');   // the name since 1.0.78
  // 1.0.81 (Henry): the payment carries the appointment's artist, so the month report is not "No artist"
  const artistId = Number((await api('/api/appointments')).find((a) => a.id === appt.id).staff_id) || null;
  check(artistId, 'the appointment has no artist to carry');
  await eventually(async () => (await b.evaluate(`document.getElementById('record-payment-artist').value`)) === String(artistId), 'the payment is not filled in with the artist');
  await b.clickText('Save payment', '#record-payment-modal-overlay');
  await eventually(async () => (await api('/api/financial')).some((f) => Number(f.staff_id) === artistId && Number(f.amount) === 125), 'the payment was saved without its artist');
  await eventually(async () => (await api(`/api/clients/${pick.id}/profile`)).stats.totalSpend === spentBefore + 125, 'the client\'s total spent did not go up');
  // the profile shows the deposit and the staff note of each appointment; paid in full, no balance (it said $125.00 before 1.0.92)
  await b.evaluate(`openClientProfileModal(${pick.id})`);
  await sleep(1200);
  await b.evaluate(`switchClientProfileTab('appointments')`);
  await eventually(async () => { const t = await text('#client-profile-modal-body'); return t.includes('Deposit paid: $75.00') && !t.includes('Balance: $125.00') && t.includes('Edit check'); }, 'the profile does not show the deposit and note, or shows a balance that was paid');
  // Henry looked for the appointment's note under Staff Notes: it is there too, saying where it came from
  await b.evaluate(`switchClientProfileTab('notes')`);
  await eventually(async () => { const t = await text('#client-profile-modal-body'); return t.includes('Edit check') && t.includes('From appointment'); }, 'the appointment note is not in Staff Notes');
  await b.evaluate(`closeClientProfileModal()`);
});

await flow('Booking the same artist at the same time asks first: "no" saves nothing, "yes" saves it', async () => {
  const book = async (client, notes) => {
    await b.goto(url);
    await b.clickText('Calendar');
    await pressOn('openQuickNewAppointmentModal()');
    await b.type('#new-appt-client', client);
    await b.evaluate(`(() => { const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }; set('new-appt-date', '2031-04-02'); set('new-appt-time', '10:00'); set('new-appt-notes', ${JSON.stringify(notes)}); })()`);
  };
  const saved = async (notes) => (await api('/api/appointments')).filter((a) => a.notes === notes).length;
  await book('Clash First', 'Clash first');
  await b.clickText('Book appointment', '#new-appointment-modal-overlay');
  await eventually(async () => (await saved('Clash first')) === 1, 'the first booking was not saved');
  await book('Clash Second', 'Clash second');
  await b.evaluate(`(() => { window.__asked = []; window.confirm = (m) => { window.__asked.push(m); return false; }; })()`);
  await b.clickText('Book appointment', '#new-appointment-modal-overlay');
  await eventually(async () => (await b.evaluate('window.__asked.length')) === 1, 'booking the same artist at the same time did not ask');
  const asked = await b.evaluate('window.__asked[0]');
  check(/already has an appointment at that time: Clash First,/.test(asked) && /Book anyway\?$/.test(asked), 'the question is not the approved one: ' + asked);
  await sleep(1700); // the same form sent again within 1.5 s is dropped (js/01-boot.js): a person takes longer to answer
  check((await saved('Clash second')) === 0, 'answering no still saved the booking');
  check(await shown('new-appointment-modal-overlay'), 'answering no closed the form');
  await b.evaluate(`window.confirm = () => true`);
  await b.clickText('Book appointment', '#new-appointment-modal-overlay');
  await eventually(async () => (await saved('Clash second')) === 1, 'answering yes did not save the booking');
});

await flow('Healing follow-ups lists the clients of completed sessions, with a PDF', async () => {
  const [client] = await api('/api/clients');
  const fiveDaysAgo = new Date(Date.now() - 5 * 86400000).toISOString();
  const appt = await b.evaluate(`fetch('/api/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: ${client.id}, service_type: 'Pipeline Check', datetime: '${fiveDaysAgo}' }) }).then(r => r.json())`);
  await b.evaluate(`fetch('/api/appointments/${appt.id}/status', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'completed' }) })`);
  await b.goto(url);
  await b.clickText('Clients');
  await pressOn('openAftercarePipelineModal()');
  await eventually(async () => (await b.evaluate(`[...document.querySelectorAll('#aftercare-pipeline-modal-body .pipeline-group')].find(g => g.innerText.startsWith('Days 4 to 14'))?.innerText || ''`)).includes('Pipeline Check'),
    'the client of a session completed five days ago is not under Days 4 to 14');
  check(!(await text('#aftercare-pipeline-modal-body')).includes('Saline Soak'), 'the pipeline still shows sample figures');
  b.reset();
  await b.clickText('Download PDF', '#aftercare-pipeline-modal-body');
  await eventually(async () => b.seen.downloads.some((d) => d.endsWith('.pdf')), 'the pipeline PDF was not made');
  await press('#aftercare-pipeline-modal-body .pipeline-client', 'Pipeline Check', 'View Profile');
  await eventually(async () => (await text('#client-profile-name')) === client.name, 'View Profile did not open the client');
});

await flow('Inventory: add a stock item by hand, find it, edit it', async () => {
  await b.goto(url);
  await b.clickText('Inventory');
  await b.clickText('+ Add item');
  await b.type('#inventory-item-name', 'Flow Black Ink 8oz');
  await b.type('#inventory-item-quantity', '5');
  await b.type('#inventory-item-reorder_point', '10');
  await b.type('#inventory-item-supplier', 'Flow Supplies');
  await b.clickText('Add item', '#inventory-item-modal-overlay');
  let item;
  await eventually(async () => { const list = await api('/api/inventory'); item = (Array.isArray(list) ? list : list.items).find((i) => i.name === 'Flow Black Ink 8oz'); return !!item; }, 'the item was not added');
  await b.type('#inventory-items-search', 'Flow Black');
  await eventually(async () => (await b.evaluate(`document.querySelectorAll('.inventory-item-row').length`)) === 1, 'the search does not find the new item alone');
  await press('.inventory-item-row', 'Flow Black Ink 8oz', 'Edit');
  check((await b.evaluate(`document.getElementById('inventory-item-supplier').value`)) === 'Flow Supplies', 'Edit did not open the item');
  await b.type('#inventory-item-quantity', '20');
  await b.clickText('Save changes', '#inventory-item-modal-overlay');
  await eventually(async () => { const list = await api('/api/inventory'); return Number((Array.isArray(list) ? list : list.items).find((i) => i.id === item.id).quantity) === 20; }, 'the change was not saved');
});

await flow('Suppliers: add one by hand and edit it; nothing is made up', async () => {
  await b.goto(url);
  await b.clickText('Inventory');
  await b.clickText('+ Add supplier');
  await b.type('#supplier-name', 'Flow Pigments Ltd');
  await b.type('#supplier-phone', '555-0100');
  await b.clickText('Add supplier', '#supplier-modal-overlay');
  let sp;
  await eventually(async () => { sp = (await api('/api/inventory/suppliers')).find((x) => x.name === 'Flow Pigments Ltd'); return !!sp; }, 'the supplier was not added');
  check(!sp.order_email && !sp.email, 'an email address was invented for the supplier: ' + (sp.order_email || sp.email));
  await press('.supplier-row', 'Flow Pigments Ltd', 'Edit');
  check((await b.evaluate(`document.getElementById('supplier-phone').value`)) === '555-0100', 'Edit did not open the supplier');
  await b.type('#supplier-order_email', 'orders@flowpigments.example');
  await b.clickText('Save changes', '#supplier-modal-overlay');
  await eventually(async () => (await api('/api/inventory/suppliers')).find((x) => x.id === sp.id).order_email === 'orders@flowpigments.example', 'the change was not saved');
});

await flow('Removing an appointment also updates the dashboard count', async () => {
  const [client] = await api('/api/clients');
  const [staff] = await api('/api/staff');
  const when = new Date(Date.now() + 3600000);
  if (when.getDate() !== new Date().getDate()) when.setTime(Date.now()); // late evening: keep it today
  await b.evaluate(`fetch('/api/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: ${client.id}, staff_id: ${staff.id}, service_type: 'Count Check', datetime: '${when.toISOString()}', duration_minutes: 60 }) })`);
  await b.goto(url);
  const today = async () => parseInt(await text('#kpi-revenue-sub'), 10);
  await eventually(async () => (await today()) >= 1, 'the dashboard does not count the appointment booked for today');
  const before = await today();
  const sub = await text('#kpi-revenue-sub');   // 1.0.78: "1 appointment today", never "1 appointments today"
  check(before === 1 ? sub.trim() === '1 appointment today' : sub.includes('appointments today'), `the count reads "${sub}"`);
  await b.clickText('Calendar');
  await press('.appointment-row', 'Count Check', 'Remove');
  await b.clickText('Dashboard');
  await eventually(async () => (await today()) === before - 1, async () => `the dashboard still counts ${await today()} appointments today after one was removed (was ${before})`);
});

await flow('Session lengths opens and closes', async () => {
  await b.clickText('Calendar');
  await b.clickText('Session lengths');
  check(await shown('session-duration-report-modal-overlay'), 'Session lengths opened nothing');
  await b.clickText('×', '#session-duration-report-modal-overlay');
  check(!(await shown('session-duration-report-modal-overlay')), 'the report cannot be closed');
});

await flow('Dashboard: Export CSV downloads the activity log', async () => {
  await b.clickText('Export CSV');
  await b.clickText('Download as CSV');
  await sleep(1000);
  check(b.seen.downloads.includes('activity_log.csv'), 'Export CSV made no file');
});

await flow('Inventory: Export Manifest downloads a CSV and a PDF', async () => {
  await b.clickText('Inventory');
  for (const [button, file] of [['Download as CSV', 'inventory_manifest.csv'], ['Export Formatted PDF', 'inventory_manifest.pdf']]) {
    await b.clickText('Export Manifest');
    await b.clickText(button);
    await sleep(1000);
    check(b.seen.downloads.includes(file), `${button} said it exported, but no ${file} was downloaded`);
  }
});

await flow('Import Data: the window closes, and pasted rows become clients', async () => {
  await b.clickText('Settings');
  await b.clickText('Import Data');
  await b.clickText('×', '#import-modal');
  check(!(await shown('import-modal')), 'the import window cannot be closed');
  await b.clickText('Import Data');
  await b.type('#import-csv-text', 'name,email,phone\nCsv Flow,csv.flow@example.com,555-1212\n"Flow, Second",second@example.com,');
  await b.clickText('Import CSV Rows');
  const clients = await api('/api/clients');
  check(clients.some((c) => c.name === 'Csv Flow' && c.email === 'csv.flow@example.com'), 'the pasted row was not imported');
  check(clients.some((c) => c.name === 'Flow, Second' && !c.phone), 'a quoted name was not imported as written');
  check(new Set(clients.map((c) => c.id)).size === clients.length, 'two clients share an id after the import');
});

await flow('CSV auto-sync: off on a new install, its addresses saved on the server, kept after a restart', async () => {
  // the sync said ACTIVE on every new install, and Save Config kept the addresses in the browser only
  check((await api('/api/sync/status')).enabled === false, 'a new install starts with the CSV sync on');
  await b.clickText('Settings');
  await eventually(async () => (await text('#settings-sync-status-badge')).includes('off'), async () => 'Settings does not say the sync is off: ' + await text('#settings-sync-status-badge'));
  await b.clickText('Import Data');
  await b.clickText('From a link');
  await eventually(async () => (await text('#sync-badge-status')).includes('off'), async () => 'the sync window does not say the sync is off: ' + await text('#sync-badge-status'));
  check(!(await b.evaluate(`document.getElementById('sync-enabled-cb').checked`)), 'the sync window shows the sync on');
  await b.type('#sync-clients-url', 'http://127.0.0.1:9/clients.csv');
  await b.evaluate(`document.getElementById('sync-enabled-cb').click()`); // a tick box: the click helper presses buttons only
  await b.clickText('Save Config');
  await eventually(async () => { const s = await api('/api/sync/status'); return s.enabled && s.clientsUrl === 'http://127.0.0.1:9/clients.csv'; }, async () => 'Save Config did not reach the server: ' + JSON.stringify(await api('/api/sync/status')).slice(0, 160));
  await restart();
  await b.goto(url);
  const after = await api('/api/sync/status');
  check(after.enabled && after.clientsUrl === 'http://127.0.0.1:9/clients.csv', 'a restart lost the CSV sync settings: ' + JSON.stringify(after).slice(0, 160));
  await b.clickText('Settings');
  await eventually(async () => (await text('#settings-sync-status-badge')).includes('on'), 'Settings does not say the sync is on');
  await b.evaluate(`fetch('/api/sync/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: false, clientsUrl: '' }) })`);
});

await flow('CSV: a blank cell is left blank, never filled in or written over an existing value', async () => {
  // the sync gave a client allergies "None" and birth date 1990-01-01, and a blank quantity set stock to 10;
  // the stock import set a blank price to 15.00 on an item that had its own
  const post = (p, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then(r => r.json())`);
  await post('/api/inventory/import-csv', { rows: [{ name: 'Blank Cell Ink', quantity: '7', price: '22.50', reorder_point: '3', category: 'Inks' }] });
  await post('/api/inventory/import-csv', { rows: [{ name: 'Blank Cell Ink', quantity: '', price: '', reorder_point: '', category: '' }] });
  const ink = (await api('/api/inventory')).find((i) => i.name === 'Blank Cell Ink');
  check(ink && ink.quantity === 7 && ink.price === 22.5 && ink.reorder_point === 3 && ink.item_type === 'Inks', 'blank cells in the stock import changed the item: ' + JSON.stringify(ink));

  const csv = http.createServer((req, res) => res.end(req.url.includes('clients')
    ? 'name,email,phone,dob,allergies\nSync Blank Client,,,,\n'
    : 'name,quantity,price\nBlank Cell Ink,,\n')).listen(0, '127.0.0.1');
  await new Promise((r) => csv.on('listening', r));
  const at = 'http://127.0.0.1:' + csv.address().port;
  try {
    await post('/api/sync/config', { clientsUrl: at + '/clients.csv', inventoryUrl: at + '/inventory.csv', enabled: false });
    // the previous flow restarts the CRM with the sync on, and that run (to a closed port) can still be going on a
    // busy computer: the server rightly refuses a second run at the same time, so wait for the first to end
    let run;
    await eventually(async () => { run = await post('/api/sync/trigger', {}); return run.status !== 'already_running'; }, 'the sync started by the previous flow never ended', 30);
    check(run.success, 'the sync from the test CSV failed: ' + JSON.stringify(run).slice(0, 160));
    const c = (await api('/api/clients')).find((x) => x.name === 'Sync Blank Client');
    check(c && !c.dob && !c.allergies && !c.phone && !c.email && !c.medical_history, 'the sync filled in what the CSV left blank: ' + JSON.stringify(c));
    const after = (await api('/api/inventory')).find((i) => i.name === 'Blank Cell Ink');
    check(after.quantity === 7 && after.price === 22.5, 'a blank cell in the synced CSV changed the stock: ' + JSON.stringify(after));
  } finally {
    await post('/api/sync/config', { clientsUrl: '', inventoryUrl: '', enabled: false });
    csv.close();
  }
});

await flow('Backups: a second folder is checked and saved, Back up now copies the backup there too', async () => {
  // backups only went to storage/backups on the same disk, and only when someone clicked
  const second = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'crm-second-backup-'));
  try {
    await b.clickText('Settings');
    await eventually(async () => (await text('#backup-status')).includes('Daily backups kept'), async () => 'the backup card does not say how many daily backups are kept: ' + await text('#backup-status'));
    await b.type('#backup-copy-folder', 'not/a/full/path');
    await b.clickText('Save folder');
    await eventually(async () => (await b.evaluate('window.__ct.sig.added.join(" ")')).includes('full path'), 'a folder that is not a full path was accepted');
    check(!(await api('/api/database/snapshot-status')).copyTo, 'a folder that is not a full path was saved');
    await b.evaluate(`document.getElementById('backup-copy-folder').value = ''`);
    await b.type('#backup-copy-folder', second);
    await b.clickText('Save folder');
    await eventually(async () => (await api('/api/database/snapshot-status')).copyTo === second, 'the second backup folder was not saved');
    await b.clickText('Back up now');
    await eventually(() => fs.readdirSync(second).some((n) => /^studio_crm_.*\.sqlite$/.test(n)), 'Back up now did not copy the backup to the second folder');
    await eventually(async () => (await text('#backup-status')).includes('Last copied to'), async () => 'the card does not say the backup was copied: ' + await text('#backup-status'));
    // the daily backup runs a minute after the start; by now the earlier flows have taken longer than that
    await eventually(async () => (await api('/api/database/snapshot-status')).autoBackups >= 1, 'no daily backup was made', 75);
  } finally {
    await b.evaluate(`fetch('/api/database/backup-folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"copyTo":""}' })`);
    fs.rmSync(second, { recursive: true, force: true });
  }
});

await flow('Under 18: flagged, the ID check is recorded, and a form needs a parent or guardian signature', async () => {
  const call = (p, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then(async (r) => ({ status: r.status, body: await r.json() }))`);
  const born = `${new Date().getFullYear() - 15}-01-02`;
  const minor = (await call('/api/clients', { name: 'Minor Flow', email: 'minor.flow@example.com', dob: born })).body;
  const adultForm = { sections: [{ id: 's', fields: [{ id: 'client_sig', type: 'signature', label: 'Client Signature' }] }] };
  const guardianForm = { sections: [{ id: 's', fields: [{ id: 'client_sig', type: 'signature', label: 'Client Signature' }, { id: 'guardian_sig', type: 'signature', label: 'Parent / Legal Guardian Signature' }] }] };

  // the desk sees it in the client list and the profile, and records the ID check (never the whole number)
  await b.clickText('Clients');
  await eventually(async () => (await text('#clients-table-tbody')).includes('Minor Flow'), 'the new client is not listed');
  check(await b.evaluate(`[...document.querySelectorAll('.client-directory-row')].some(r => r.innerText.includes('Minor Flow') && r.querySelector('.client-minor-tag'))`), 'the client list does not flag the client under 18');
  await press('.client-directory-row', 'Minor Flow', 'View Profile');
  await eventually(async () => (await text('#client-profile-tags')).includes('Under 18 (15)'), async () => 'the profile does not say the client is under 18: ' + await text('#client-profile-tags'));
  check((await text('#client-profile-tags')).includes('ID not checked'), 'the profile does not say the ID is not checked');
  check((await call(`/api/clients/${minor.id}/id-check`, { type: 'Passport', last4: '123456789' })).status === 400, 'a whole ID number was accepted');
  await b.evaluate(`document.getElementById('cp-id-type').value = 'Passport'`);
  await b.type('#cp-id-last4', 'ab12');
  await b.clickText('Save ID check');
  await eventually(async () => (await text('#client-profile-modal-body')).includes('ending AB12'), async () => 'the ID check is not on the profile: ' + (await text('#client-profile-modal-body')).slice(0, 300));
  check((await text('#client-profile-tags')).includes('ID checked'), 'the profile still says the ID is not checked');

  // no form without a guardian signature, from the desk or to the tablet
  const deskNo = await call(`/api/clients/${minor.id}/consent-forms`, { formName: 'Adult form', schema: adultForm, responses: {} });
  check(deskNo.status === 409 && /under 18/.test(deskNo.body.error), 'the desk saved a form with no guardian signature for a client under 18: ' + JSON.stringify(deskNo));
  check((await call('/api/kiosk/send', { kiosk: 'Age Stand', clientId: minor.id, formName: 'Adult form', schema: adultForm })).status === 409, 'a form with no guardian signature was sent to the tablet for a client under 18');
  const deskYes = await call(`/api/clients/${minor.id}/consent-forms`, { formName: 'Minor Consent', schema: guardianForm, responses: { client_sig: 'data:image/png;base64,AA', guardian_sig: 'data:image/png;base64,AA' } });
  check(deskYes.status === 201, 'the guardian form was refused: ' + JSON.stringify(deskYes));
  const saved = await api(`/api/consent-forms/${deskYes.body.id}`);
  check(saved.ageAtSigning === 15 && saved.idCheck && saved.idCheck.last4 === 'AB12', 'the signed form does not keep the age and the ID check: ' + JSON.stringify({ age: saved.ageAtSigning, id: saved.idCheck }));

  // a client whose age the studio did not know writes a birth date under 18 on the tablet: the form is kept, and flagged
  const unknown = (await call('/api/clients', { name: 'Unknown Age Flow' })).body;
  check((await call('/api/kiosk/send', { kiosk: 'Age Stand', clientId: unknown.id, formName: 'Adult form', schema: adultForm })).status === 201, 'a client of unknown age could not be sent a form');
  const queued = await api('/api/kiosk/next?kiosk=Age%20Stand');
  const done = await call('/api/kiosk/submit', { kiosk: 'Age Stand', id: queued.item.id, responses: { dob: born, client_sig: 'data:image/png;base64,AA' } });
  check(done.status === 201, 'the form signed on the tablet was not saved: ' + JSON.stringify(done));
  const prof = await api(`/api/clients/${unknown.id}/profile`);
  check(prof.client.dob === born && prof.client.age === 15, 'the birth date written on the form was not kept on the record');
  check(prof.consent_forms.some((f) => f.minor_without_guardian), 'the form signed by a client under 18 without a guardian is not flagged');
  check((await api('/api/activity-logs?limit=20')).some((a) => a.action === 'MINOR_WITHOUT_GUARDIAN'), 'the studio is not told a client under 18 signed without a guardian');

  // booking the client says so too
  await b.goto(url);
  await b.clickText('Calendar');
  await pressOn('openQuickNewAppointmentModal()');
  await b.type('#new-appt-client', 'Minor Fl');
  await eventually(async () => (await text('#new-appt-client-autocomplete-dropdown')).includes('Minor Flow'), 'the booking form does not offer the client');
  await b.evaluate(`document.querySelector('#new-appt-client-autocomplete-dropdown [data-id="${minor.id}"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  check((await text('#new-appt-age-note')).includes('Under 18'), 'booking a client under 18 says nothing: ' + await text('#new-appt-age-note'));
  await b.evaluate(`closeNewAppointmentModal()`);
});

await flow('Studio details: saved in Settings, on the consent form and on the form sent to a tablet', async () => {
  // Henry, 2026-10-18: the forms showed "Poli International Certified Studio, 104 Studio Plaza"
  await b.clickText('Settings');
  await b.type('#studio-details-name', 'Flow Ink Studio');
  await b.type('#studio-details-address', '12 Flow Road');
  await b.type('#studio-details-phone', '555-0101');
  await b.clickText('Save studio details');
  await eventually(async () => JSON.parse((await api('/api/app-data')).poli_studio_profile || '{}').studioName === 'Flow Ink Studio', 'the studio details were not saved on the server');
  const made = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Studio Details Flow' }) }).then(r => r.json())`);
  await b.evaluate(`fetch('/api/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: ${made.id}, client_name: 'Studio Details Flow', service_type: 'Body Piercing', staff_name: 'Flow Piercer Artist', datetime: '2031-06-07T10:00:00.000Z', status: 'confirmed' }) })`);
  await b.clickText('Clients');
  await eventually(async () => (await text('#clients-table-tbody')).includes('Studio Details Flow'), 'the client is not listed');
  await press('.client-directory-row', 'Studio Details Flow', 'Sign Waiver');
  const f = b.frame('#form-builder-frame');
  for (let i = 0; i < 80 && !(await f.evaluate('!!(window.FormBuilderApp && window.FormBuilderApp.currentForm && document.getElementById("template-select"))').catch(() => false)); i++) await sleep(250);
  await sleep(800);
  const pick = (id) => f.evaluate(`(() => { const s = document.getElementById('template-select'); s.value = ${JSON.stringify(id)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await pick('minor_consent');
  if (await f.evaluate(`getComputedStyle(document.getElementById('preview-interface')).display === 'none'`)) await f.clickText('Preview Form');
  await eventually(async () => (await f.evaluate(`document.getElementById('preview-container').innerText`)).includes('Minor Consent'), 'the preview does not show the form chosen');
  const studioBox = () => f.evaluate(`(() => { const el = [...document.querySelectorAll('#preview-container .form-preview-interactive')].find(e => (e.dataset.id || e.name) === 'studio_name'); return el ? el.value : 'no studio name field'; })()`);
  await eventually(async () => (await studioBox()) === 'Flow Ink Studio', async () => 'the form does not show the studio name: ' + await studioBox());
  check(!(await f.evaluate(`document.getElementById('preview-container').innerText`)).includes('Studio Plaza'), 'the form still shows the sample studio address');
  // another form chosen while the preview is open is the one shown (it stayed on the first form)
  await pick('piercing_consent');
  await eventually(async () => (await f.evaluate(`document.getElementById('preview-container').innerText`)).includes('Piercing Consent'), 'choosing another form in the preview kept the old one');
  // the tablet cannot read the studio settings: the form sent to it carries them
  const schema = await f.evaluate(`window.FormBuilderApp.currentForm`);
  const sent = await b.evaluate(`fetch('/api/kiosk/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kiosk: 'Details Stand', clientId: ${made.id}, formName: 'Piercing', schema: ${JSON.stringify(schema)} }) }).then(r => r.status)`);
  check(sent === 201, 'the form could not be sent to the tablet: ' + sent);
  const waiting = await api('/api/kiosk/next?kiosk=Details%20Stand');
  const fields = waiting.item.schema.sections.flatMap((s) => s.fields || []);
  check(fields.some((x) => x.id === 'studio_name' && x.value === 'Flow Ink Studio'), 'the form on the tablet does not have the studio name');
  check(fields.some((x) => x.id === 'studio_contact' && /12 Flow Road/.test(x.value) && /555-0101/.test(x.value)), 'the form on the tablet does not have the studio address and phone');
  check(fields.some((x) => x.id === 'practitioner_name' && x.value === 'Flow Piercer Artist'), 'the form on the tablet does not have the artist of the client\'s appointment: ' + JSON.stringify(fields.filter((x) => /piercer|practitioner|artist/.test(x.id)).map((x) => [x.id, x.value])));
  await b.evaluate(`fetch('/api/kiosk/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"kiosk":"Details Stand"}' })`);
  await pick('tattoo_consent'); // the form builder remembers the form chosen: later flows start from the Tattoo form
  await sleep(800);
  await b.evaluate(`document.getElementById('form-builder-modal').style.display = 'none'`);
});

await flow('Studio details replace the sample studio in a form saved before 1.0.19', async () => {
  // Henry, 2026-10-19: forms he had edited before 1.0.19 still showed "Poli International", in the preview and on the tablet
  const own = JSON.parse((await api('/api/app-data')).poli_studio_profile || '{}');
  check(own.studioName, 'no studio details are saved');
  const made = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Old Draft Flow' }) }).then(r => r.json())`);
  await b.clickText('Clients');
  await eventually(async () => (await text('#clients-table-tbody')).includes('Old Draft Flow'), 'the client is not listed');
  await press('.client-directory-row', 'Old Draft Flow', 'Sign Waiver');
  const f = b.frame('#form-builder-frame');
  for (let i = 0; i < 80 && !(await f.evaluate('!!(window.FormBuilderApp && window.FormBuilderApp.currentForm && document.getElementById("template-select"))').catch(() => false)); i++) await sleep(250);
  await sleep(800);
  const pick = (id) => f.evaluate(`(() => { const s = document.getElementById('template-select'); s.value = ${JSON.stringify(id)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await pick('piercing_consent');
  await sleep(500);
  // the draft as 1.0.18 saved it: the sample studio typed into the studio fields
  const old = await f.evaluate(`(() => { const form = JSON.parse(JSON.stringify(window.FormBuilderApp.currentForm)); for (const sec of form.sections) for (const x of sec.fields || []) {
    if (x.id === 'studio_name') x.value = 'Poli International Body Piercing Studio';
    if (x.id === 'studio_contact') x.value = '104 Studio Plaza, Suite B | (555) 019-2834 | Permit #PB-8841'; }
    localStorage.setItem('poli_form_builder_autosave:' + form.id, JSON.stringify({ timestamp: Date.now(), form })); return form; })()`);
  check(old.sections.some((sec) => (sec.fields || []).some((x) => x.id === 'studio_name')), 'the Piercing form has no studio name field');
  await pick('tattoo_consent');
  await sleep(500);
  await pick('piercing_consent');
  if (await f.evaluate(`getComputedStyle(document.getElementById('preview-interface')).display === 'none'`)) await f.clickText('Preview Form');
  const box = (id) => f.evaluate(`(() => { const el = [...document.querySelectorAll('#preview-container .form-preview-interactive')].find(e => (e.dataset.id || e.name) === ${JSON.stringify(id)}); return el ? el.value : 'no ' + ${JSON.stringify(id)} + ' field'; })()`);
  await eventually(async () => (await box('studio_name')) === own.studioName, async () => 'the old draft still shows: ' + await box('studio_name'));
  check(!/Studio Plaza/.test(await box('studio_contact')), 'the old draft still shows the sample address');
  check(!/Poli International/.test(JSON.stringify(await f.evaluate('window.FormBuilderApp.currentForm'))), 'the form being edited still holds the sample studio');
  // a form sent to a tablet with the sample studio in it (sent from an older desk page) gets the studio's own details
  const sent = await b.evaluate(`fetch('/api/kiosk/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kiosk: 'Old Draft Stand', clientId: ${made.id}, formName: 'Piercing', schema: ${JSON.stringify(old)} }) }).then(r => r.status)`);
  check(sent === 201, 'the form could not be sent to the tablet: ' + sent);
  const fields = (await api('/api/kiosk/next?kiosk=Old%20Draft%20Stand')).item.schema.sections.flatMap((sec) => sec.fields || []);
  check(fields.some((x) => x.id === 'studio_name' && x.value === own.studioName), 'the tablet still gets the sample studio name: ' + JSON.stringify(fields.find((x) => x.id === 'studio_name')));
  check(!fields.some((x) => /Studio Plaza/.test(x.value || '')), 'the tablet still gets the sample address');
  await b.evaluate(`fetch('/api/kiosk/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"kiosk":"Old Draft Stand"}' })`);
  await f.evaluate(`localStorage.removeItem('poli_form_builder_autosave:piercing_consent')`);
  await pick('tattoo_consent'); // later flows start from the Tattoo form
  await sleep(800);
  await b.evaluate(`document.getElementById('form-builder-modal').style.display = 'none'`);
});

await flow('Stations: added, given a type and a usual artist, offered in the booking form, removed', async () => {
  // Henry, 2026-10-18: always four stations, none could be added or renamed; the booking form listed typed-in ones
  await b.clickText('Settings');
  await b.type('#new-station-name', 'Branding Room');
  await b.clickText('Add station');
  await eventually(async () => (await api('/api/stations')).some((s) => s.name === 'Branding Room'), 'the station was not added');
  const st = (await api('/api/stations')).find((s) => s.name === 'Branding Room');
  // an artist with no usual station yet (the demo studio has some)
  const taken = (await api('/api/stations')).map((s) => s.assignedStaff);
  const artist = (await api('/api/staff')).find((p) => p.role !== 'manager' && !taken.includes(p.name));
  await eventually(async () => b.evaluate(`!!document.querySelector('.settings-station-row[data-id="${st.id}"]')`), 'the new station is not in the list');
  await b.evaluate(`(() => { const row = document.querySelector('.settings-station-row[data-id="${st.id}"]'); row.querySelector('.st-type').value = 'Branding'; row.querySelector('.st-artist').value = ${JSON.stringify(artist.name)}; })()`);
  await pressOn(`saveStudioStation(${st.id})`);
  await eventually(async () => { const s = (await api('/api/stations')).find((x) => x.id === st.id); return s && s.type === 'Branding' && s.assignedStaff === artist.name; }, 'the station type and usual artist were not saved');
  await b.clickText('Calendar');
  await pressOn('openQuickNewAppointmentModal()');
  await eventually(async () => b.evaluate(`[...document.getElementById('new-appt-station').options].some(o => o.value === 'Branding Room')`), 'the booking form does not list the new station');
  check(!(await b.evaluate(`[...document.getElementById('new-appt-station').options].some(o => o.value === 'Piercing Room')`)), 'the booking form still lists a typed-in station');
  await b.evaluate(`(() => { const a = document.getElementById('new-appt-artist'); a.value = ${JSON.stringify(artist.name)}; a.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await eventually(async () => (await b.evaluate(`document.getElementById('new-appt-station').value`)) === 'Branding Room', async () => 'booking the artist did not choose their usual station: ' + await b.evaluate(`JSON.stringify({ artist: document.getElementById('new-appt-artist').value, want: ${JSON.stringify(artist.name)}, options: [...document.getElementById('new-appt-artist').options].map(o => o.value), station: document.getElementById('new-appt-station').value })`));
  await b.evaluate(`closeNewAppointmentModal()`);
  await b.clickText('Settings');
  await eventually(async () => b.evaluate(`!!document.querySelector('.settings-station-row[data-id="${st.id}"]')`), 'the station is not listed in Settings');
  await pressOn(`removeStudioStation(${st.id})`);
  await eventually(async () => !(await api('/api/stations')).some((s) => s.id === st.id), 'the station was not removed');
});

await flow('Aftercare: printed from the profile with the client name, recorded on the appointment; a sheet with no client', async () => {
  // Henry, 2026-10-18: no tattoo aftercare; give it from the client's profile and keep a record of it
  const made = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Aftercare Flow' }) }).then(r => r.json())`);
  const appt = await b.evaluate(`fetch('/api/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: ${made.id}, client_name: 'Aftercare Flow', service_type: 'Custom Tattoo', datetime: '2031-05-06T10:00:00.000Z', status: 'confirmed' }) }).then(r => r.json())`);
  await b.clickText('Clients');
  await eventually(async () => (await text('#clients-table-tbody')).includes('Aftercare Flow'), 'the client is not listed');
  await press('.client-directory-row', 'Aftercare Flow', 'View Profile');
  await eventually(async () => b.evaluate(`!!document.getElementById('cp-aftercare-card')`), 'the profile has no aftercare section');
  check((await text('#cp-aftercare-card')).includes('No aftercare recorded'), 'the appointment does not say no aftercare was given');
  check((await b.evaluate(`document.getElementById('cp-aftercare-template').value`)) === 'tattoo', 'a tattoo appointment does not choose the tattoo sheet');
  await b.clickText('Print and record aftercare');
  await eventually(async () => ((await api(`/api/clients/${made.id}/profile`)).client.aftercare_given || []).some((g) => g.template_id === 'tattoo' && String(g.appointment_id) === String((appt.appointment || appt).id)), 'the aftercare was not recorded on the appointment');
  await eventually(async () => b.evaluate(`(() => { const f = document.getElementById('aftercare-print-frame'); const t = f && f.contentDocument && f.contentDocument.body ? f.contentDocument.body.innerText : ''; return t.includes('Aftercare Flow') && /tattoo/i.test(t); })()`), 'the printed sheet does not have the client name and the tattoo steps');
  await eventually(async () => (await text('#cp-aftercare-card')).includes('Aftercare given'), 'the profile does not show the aftercare was given');
  check((await api('/api/activity-logs?limit=20')).some((a) => a.action === 'AFTERCARE_GIVEN'), 'the activity log does not record the aftercare');
  await b.evaluate(`closeClientProfileModal()`);
  // a sheet for someone who is not a client: nothing recorded
  await b.clickText('Clients');
  await b.clickText('Aftercare sheet');
  await eventually(async () => b.evaluate(`!!document.getElementById('generic-aftercare-template')`), 'the aftercare sheet window did not open');
  await b.evaluate(`document.getElementById('generic-aftercare-template').value = 'piercing'`);
  await b.clickText('Print', '#generic-aftercare-overlay');
  await eventually(async () => b.evaluate(`(() => { const t = document.getElementById('aftercare-print-frame').contentDocument.body.innerText; return /piercing/i.test(t) && !t.includes('Aftercare Flow'); })()`), 'the sheet with no client was not printed');
});

await flow('Aftercare sheets: every language, edited in Settings, printed in the language chosen', async () => {
  // Patrick, 2026-10-19: the sheets fully editable, and in all languages
  const tattoo = (await api('/api/aftercare/templates')).find((t) => t.id === 'tattoo');
  check(['fr', 'it', 'de', 'es', 'nl', 'pt', 'th'].every((l) => tattoo.translations && tattoo.translations[l] && tattoo.translations[l].steps.length === tattoo.steps.length), 'the tattoo sheet is not in every language');
  await b.clickText('Settings');
  await eventually(async () => b.evaluate(`document.getElementById('aftercare-edit-template').options.length > 0`), 'the aftercare sheet editor is empty');
  await b.evaluate(`(() => { const t = document.getElementById('aftercare-edit-template'); t.value = 'tattoo'; t.dispatchEvent(new Event('change')); const l = document.getElementById('aftercare-edit-lang'); l.value = 'de'; l.dispatchEvent(new Event('change')); })()`);
  check((await b.evaluate(`document.getElementById('aftercare-edit-title').value`)).includes('Tattoo-Pflege'), 'the editor does not show the German sheet');
  await b.evaluate(`document.getElementById('aftercare-edit-steps').value = 'Schritt eins vom Studio.\\nSchritt zwei vom Studio.'`);
  await b.clickText('Save sheet');
  await eventually(async () => { const t = (await api('/api/aftercare/templates')).find((x) => x.id === 'tattoo'); return t.translations.de.steps[0] === 'Schritt eins vom Studio.' && t.steps.length === 6; }, 'the German steps were not saved, or the English ones changed');
  // English edited on its own
  await b.evaluate(`(() => { const l = document.getElementById('aftercare-edit-lang'); l.value = 'en'; l.dispatchEvent(new Event('change')); })()`);
  check((await b.evaluate(`document.getElementById('aftercare-edit-steps').value.split('\\n').length`)) === 6, 'the editor does not show the English steps');
  // a new sheet, then deleted
  const before = (await api('/api/aftercare/templates')).length;
  await b.clickText('New sheet');
  await eventually(async () => (await api('/api/aftercare/templates')).length === before + 1, 'no new sheet was added');
  await b.evaluate(`document.getElementById('aftercare-edit-title').value = 'Branding aftercare'`);
  await b.clickText('Save sheet');
  await eventually(async () => (await api('/api/aftercare/templates')).some((t) => t.title === 'Branding aftercare'), 'the new sheet was not saved');
  await b.clickText('Delete sheet');
  await eventually(async () => (await api('/api/aftercare/templates')).length === before, 'the sheet was not deleted');
  // printed in German, with German labels, whatever the screen's language
  await b.clickText('Clients');
  await b.clickText('Aftercare sheet');
  await eventually(async () => b.evaluate(`!!document.getElementById('generic-aftercare-lang')`), 'the aftercare sheet window did not open');
  await b.evaluate(`(() => { document.getElementById('generic-aftercare-template').value = 'tattoo'; document.getElementById('generic-aftercare-lang').value = 'de'; })()`);
  await b.clickText('Print', '#generic-aftercare-overlay');
  await eventually(async () => b.evaluate(`(() => { const t = document.getElementById('aftercare-print-frame').contentDocument.body.innerText; return t.includes('Schritt eins vom Studio.') && t.includes('Datum'); })()`), async () => 'the sheet was not printed in German: ' + await b.evaluate(`document.getElementById('aftercare-print-frame').contentDocument.body.innerText.slice(0, 200)`));
  await b.evaluate(`document.getElementById('generic-aftercare-overlay').style.display = 'none'`);
  // the studio's German wording put back, for the flows after this one
  await b.evaluate(`fetch('/api/aftercare/templates/tattoo', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: 'de', steps: ${JSON.stringify(tattoo.translations.de.steps)} }) })`);
});

await flow('Scanner field: in the form builder, its own button text, a page scanned on the CRM computer lands in the form', async () => {
  // Henry, 2026-10-18: a field that scans from his TWAIN devices, with a button he can name
  await b.clickText('Clients');
  await b.clickText('Consent Form Builder');
  const f = b.frame('#form-builder-frame');
  for (let i = 0; i < 80 && !(await f.evaluate('!!(window.FormBuilderApp && window.FormBuilderApp.currentForm && document.getElementById("btn-preview"))').catch(() => false)); i++) await sleep(250);
  await sleep(800);
  check(await f.evaluate(`window.FormBuilderApp.getAllFieldTypeDefinitions().some(d => d.type === 'scanner')`), 'the form builder does not offer the Scanner field in the CRM');
  // the field, with the studio's own words on its button
  const id = await f.evaluate(`(() => { const app = window.FormBuilderApp; const sec = app.currentForm.sections[0]; app.addField('scanner', sec.id); const fld = sec.fields.find(x => x.type === 'scanner'); fld.buttonText = 'PRESS HERE TO SCAN'; return fld.id; })()`);
  check(id, 'the Scanner field could not be added');
  await f.clickText('Preview Form');
  await eventually(async () => f.evaluate(`!!document.querySelector('#preview-container [data-scan-field="${id}"]')`), 'the preview does not show the scan button');
  check((await f.evaluate(`document.querySelector('#preview-container [data-scan-field="${id}"]').innerText.trim()`)) === 'PRESS HERE TO SCAN', 'the scan button does not show the studio\'s own text');
  await f.evaluate(`document.querySelector('#preview-container [data-scan-field="${id}"]').click()`);
  await eventually(async () => f.evaluate(`(() => { const r = window.ActiveFormPreview.responses[${JSON.stringify(id)}]; return Array.isArray(r) && r.length === 2 && r.every((x) => /^data:image\\//.test(x.dataUrl)); })()`), 'both sides from the duplex feeder did not land in the form');
  check(await f.evaluate(`!!document.querySelector('#photo-gallery-${id} img')`), 'the scanned page is not shown in the form');
  // the scanner answers the server's own endpoints
  check((await api('/api/scanner/devices')).some((d) => d.name === 'Test scanner'), 'the CRM does not list the scanner');
  // put the form back as it was, for the flows after this one
  await f.clickText('Back to Editor');
  await f.evaluate(`(() => { const app = window.FormBuilderApp; const sec = app.currentForm.sections[0]; sec.fields = sec.fields.filter(x => x.id !== ${JSON.stringify(id)}); app.renderCanvas && app.renderCanvas(); })()`);
  await b.evaluate(`document.getElementById('form-builder-modal').style.display = 'none'`);
});

await flow('Scanned pages: readable in the PDF, a fixed DOC ID, a full-size copy in storage/scans', async () => {
  // Henry, 2026-11-01: a scanned health card was a 40 x 30 mm thumbnail in the PDF, too small to read, and he
  // wanted the original scan kept on the CRM computer, named so it is found from the DOC ID on the form
  const made = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Scan Copy Flow' }) }).then(r => r.json())`);
  check(made && made.id, 'the client could not be added');
  const card = await b.evaluate(`(() => { const c = document.createElement('canvas'); c.width = 1000; c.height = 630; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 630); x.fillStyle = '#000'; x.font = '60px sans-serif'; x.fillText('HEALTH CARD 1234', 80, 300); return c.toDataURL('image/jpeg', 0.9); })()`);
  const schema = { sections: [{ id: 's1', title: 'ID', fields: [{ id: 'health_card', type: 'scanner', label: 'Health card' }] }] };
  const responses = { full_name: 'Scan Copy Flow', health_card: [{ id: 'scan_1', name: 'Scanned page 1', type: 'image/jpeg', dataUrl: card }, { id: 'scan_2', name: 'Scanned page 2', type: 'image/jpeg', dataUrl: card }] };
  const saved = await b.evaluate(`fetch('/api/clients/${made.id}/consent-forms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(${JSON.stringify({ formName: 'Scan flow', schema, responses })}) }).then(r => r.json())`);
  check(saved.ok && /^REC-\d{4}-\d{6}$/.test(saved.docId || ''), 'the saved form has no DOC ID: ' + JSON.stringify(saved));
  check((await api('/api/consent-forms/' + saved.id)).docId === saved.docId, 'the form does not keep its DOC ID when opened again');
  // both sides, full size, named by the date, the client and the DOC ID
  const dir = path.join(process.env.CRM_ROOT || decodeURIComponent(new URL('../..', import.meta.url).pathname).replace(/^\/(\w:)/, '$1'), 'storage', 'scans'); // the server's folder (app.mjs)
  const files = (() => { try { return fs.readdirSync(dir).filter((n) => n.includes('_Scan-Copy-Flow_' + saved.docId + '_')); } catch (e) { return []; } })();
  try {
    check(files.length === 2, 'the scanned pages were not saved in storage/scans: ' + JSON.stringify(files));
    check(fs.readFileSync(path.join(dir, files[0])).equals(Buffer.from(card.split(',')[1], 'base64')), 'the saved scan is not the original');
  } finally {
    for (const n of files) fs.rmSync(path.join(dir, n), { force: true });
  }
  // the PDF: each scanned page across the page, its shape kept, and the form's own DOC ID
  await b.evaluate(`openFormBuilderModal()`);
  const f = b.frame('#form-builder-frame');
  for (let i = 0; i < 80 && !(await f.evaluate('!!(window.PDFGenerator && window.jspdf && window.i18n && window.i18n.isLoaded)').catch(() => false)); i++) await sleep(250);
  const drawn = await f.evaluate(`(async () => { const J = window.jspdf.jsPDF, seen = { text: [], images: [] };
    window.jspdf.jsPDF = function (...args) { const d = new J(...args), text = d.text, img = d.addImage;
      d.text = function (t, ...rest) { seen.text.push([].concat(t).join(' ')); return text.call(this, t, ...rest); };
      d.addImage = function (data, fmt, x, y, w, h, ...rest) { if (data === ${JSON.stringify(card)}) seen.images.push([w, h]); return img.call(this, data, fmt, x, y, w, h, ...rest); };
      d.save = function () { return this; }; return d; };
    try { await window.PDFGenerator.generateFormPDF(${JSON.stringify(schema)}, ${JSON.stringify(responses)}, null, { docId: ${JSON.stringify(saved.docId)} }); } finally { window.jspdf.jsPDF = J; }
    return seen; })()`);
  check(drawn.images.length === 2, 'the PDF does not show both scanned pages: ' + JSON.stringify(drawn.images));
  const [w, h] = drawn.images[0];
  check(w > 150 && Math.abs(w / h - 1000 / 630) < 0.02, 'a scanned page is too small or stretched in the PDF: ' + w.toFixed(1) + ' x ' + h.toFixed(1) + ' mm');
  check(drawn.text.some((t) => t.includes(saved.docId)), 'the PDF does not show the form\'s DOC ID');
  await b.evaluate(`document.getElementById('form-builder-modal').style.display = 'none'`);
});

await flow('Scans tab: the client profile shows the scanned pages of the client\'s forms, full size, with the DOC ID', async () => {
  // Henry, 2026-11-01: "a tab in Client's Profile next to Work and Photos named Scans"
  const made = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Scans Tab Flow' }) }).then(r => r.json())`);
  const card = await b.evaluate(`(() => { const c = document.createElement('canvas'); c.width = 1000; c.height = 630; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 630); return c.toDataURL('image/jpeg', 0.9); })()`);
  const schema = { sections: [{ id: 's1', title: 'ID', fields: [{ id: 'health_card', type: 'scanner', label: 'Health card' }] }] };
  const responses = { health_card: [{ id: 'scan_1', dataUrl: card }, { id: 'scan_2', dataUrl: card }] };
  const saved = await b.evaluate(`fetch('/api/clients/${made.id}/consent-forms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(${JSON.stringify({ formName: 'Scans tab form', schema, responses })}) }).then(r => r.json())`);
  check(saved.ok, 'the form was not saved: ' + JSON.stringify(saved));
  const dir = path.join(process.env.CRM_ROOT || decodeURIComponent(new URL('../..', import.meta.url).pathname).replace(/^\/(\w:)/, '$1'), 'storage', 'scans');
  try {
    await b.evaluate(`openClientProfileModal(${made.id})`);
    await eventually(async () => (await text('#cp-count-scans')) === '2', 'the Scans tab does not count the 2 scanned pages: ' + await text('#cp-count-scans'));
    await pressOn(`switchClientProfileTab('scans')`);
    await eventually(async () => b.evaluate(`document.querySelectorAll('#client-profile-modal-body [data-scan] img').length === 2`), 'the Scans tab does not show the 2 pages');
    // the pictures are the scans themselves, at full size
    await eventually(async () => b.evaluate(`[...document.querySelectorAll('#client-profile-modal-body [data-scan] img')].every((i) => i.complete && i.naturalWidth === 1000)`), 'the scanned pages did not load at full size');
    const body = await text('#client-profile-modal-body');
    check(body.includes(saved.docId) && body.includes('Scans tab form') && body.includes('Page 2'), 'a scan does not show its form, page and DOC ID: ' + body.slice(0, 300));
    check((await b.evaluate(`document.querySelector('#client-profile-modal-body [data-scan] a[download]').getAttribute('download')`)).includes('_Scans-Tab-Flow_' + saved.docId + '_Health-card-1.jpg'), 'Download does not give the storage/scans file name');
    // a click opens it in the zoom view
    await b.evaluate(`document.querySelector('#client-profile-modal-body [data-scan] button').click()`);
    await eventually(async () => shown('lightbox-modal') && (await b.evaluate(`document.getElementById('lightbox-img').src`)).includes('/api/consent-forms/' + saved.id + '/scans/0'), 'the scan does not open in the zoom view');
    await b.evaluate(`closeLightboxModal()`);
    check((await b.evaluate(`fetch('/api/consent-forms/${saved.id}/scans/9').then(r => r.status)`)) === 404, 'a scan that does not exist is not a 404');
    await b.evaluate(`closeClientProfileModal()`);
  } finally {
    try { for (const n of fs.readdirSync(dir).filter((n) => n.includes('_' + saved.docId + '_'))) fs.rmSync(path.join(dir, n), { force: true }); } catch (e) {}
  }
});

await flow('Consent form preview: a checkbox shows its text once, beside the box', async () => {
  // Henry, 2026-10-28: every checkbox printed its text twice in Preview and Kiosk, which read as a duplicated question
  await b.clickText('Clients');
  await b.clickText('Consent Form Builder');
  const f = b.frame('#form-builder-frame');
  for (let i = 0; i < 80 && !(await f.evaluate('!!(window.FormBuilderApp && window.FormBuilderApp.currentForm && document.getElementById("btn-preview"))').catch(() => false)); i++) await sleep(250);
  await sleep(800);
  check(await f.evaluate(`window.FormBuilderApp.currentForm.sections.some(s => (s.fields || []).some(x => x.type === 'checkbox'))`), 'the default consent form has no checkbox to test');
  await f.clickText('Preview Form');
  await eventually(async () => f.evaluate(`document.querySelectorAll('#preview-container [data-type="checkbox"]').length > 0`), 'the preview shows no checkbox');
  const doubled = await f.evaluate(`[...document.querySelectorAll('#preview-container [data-type="checkbox"]')].filter(g => g.querySelector('.preview-field-label')).map(g => g.dataset.fieldId)`);
  check(!doubled.length, 'a checkbox still has its text above it as well: ' + doubled.join(', '));
  check(await f.evaluate(`[...document.querySelectorAll('#preview-container [data-type="checkbox"][data-required="true"] .preview-checkbox-label')].every(l => l.textContent.includes('*'))`), 'a required checkbox lost its star');
  await f.clickText('Back to Editor');
  await b.evaluate(`document.getElementById('form-builder-modal').style.display = 'none'`);
});

await flow('Ink mixer: the diluent label is the size chosen, cap sizes change the formula, a reference photo shows; the autoclave tool claims no Google Sheets sync', async () => {
  // Henry, 2026-10-18: every container size gave 60 ml, on screen and on the label
  await b.goto(url.replace(/\/$/, '') + '/tools/ink-mixer/');
  await eventually(async () => b.evaluate(`!!document.getElementById('diluentSizeSelect')`), 'the ink mixer did not open');
  await b.evaluate(`(() => { const s = document.getElementById('diluentSizeSelect'); s.value = '240'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check((await b.evaluate(`document.getElementById('diluentOutTotal').innerText`)).includes('240'), 'the diluent formulator ignores the container size: ' + await b.evaluate(`document.getElementById('diluentOutTotal').innerText`));
  // Henry, 2026-10-19: Gradient Caps gave the same formula for small, medium and large caps
  const capDrops = async (size) => {
    await b.evaluate(`(() => { const s = document.getElementById('gradCapSize'); s.value = '${size}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    return b.evaluate(`[...document.querySelectorAll('.gradient-cap-drops')].map(e => e.innerText).join(' / ')`);
  };
  await b.clickText('Gradient Caps');
  const small = await capDrops('cap_9'), large = await capDrops('cap_16');
  check(small && large && small !== large, 'Gradient Caps gives the same formula for a small and a large cap: ' + small);
  check((await b.evaluate(`[...document.getElementById('gradCapSize').options].map(o => o.value).join()`)) === 'cap_9,cap_12,cap_16', 'a cap size choice is not one the formula knows');
  // Henry, 2026-10-19: a photo chosen in Reference Studio showed nothing
  await b.clickText('Reference Studio');
  await b.evaluate(`(async () => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; const g = c.getContext('2d'); g.fillStyle = '#c01020'; g.fillRect(0, 0, 30, 40); g.fillStyle = '#103080'; g.fillRect(30, 0, 30, 40);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png')); const dt = new DataTransfer(); dt.items.add(new File([blob], 'reference.png', { type: 'image/png' }));
    const input = document.getElementById('refFileInput'); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await eventually(async () => b.evaluate(`!!document.getElementById('refImageCanvas').offsetParent && document.getElementById('refImageCanvas').width > 0`), 'the reference photo is not shown');
  await eventually(async () => (await b.evaluate(`document.querySelectorAll('#refPaletteList .send-to-solver-btn').length`)) > 0, 'no colours were taken from the reference photo');
  // it said "Synced with Google Sheets & Firestore" and sent nothing
  await b.goto(url.replace(/\/$/, '') + '/tools/autoclave-calculator/');
  await eventually(async () => b.evaluate(`document.readyState === 'complete' && document.body.innerText.length > 1000`), 'the autoclave tool did not open');
  check(!/Google Sheets|Firestore/.test(await b.evaluate(`document.body.innerText`)), 'the autoclave tool still offers a Google Sheets sync');
});

await flow('Tools: the USA, Europe and Southeast Asia ink checkers are grouped and each opens; the Thai list flags a banned pigment, not carbon black', async () => {
  await pressOn("navigateToDestination('tools')");
  await eventually(async () => /Ink regulation checkers: USA, Europe \(REACH\), Southeast Asia/.test(await text('#ink-regulation-checkers')), 'no Ink regulation checkers group in Tools');
  for (const [fn, frame] of [['UsTattooInkChecker', 'poli-usinkcheck-frame'], ['ReachSvhcChecker', 'poli-svhccheck-frame'], ['SeaTattooInkChecker', 'poli-seainkcheck-frame']]) {
    await pressOn(`open${fn}Modal()`);
    await eventually(async () => b.evaluate(`(() => { const d = document.getElementById('${frame}').contentDocument; return !!d && d.readyState === 'complete' && d.body.innerText.length > 200; })()`), `${fn} did not open`);
    if (fn === 'SeaTattooInkChecker') {
      // 2026-10-20: the export flagged carbon black and the iron oxides as "restricted"; they are permitted colours in Thailand
      const rows = await b.evaluate(`(async () => {
        const d = document.getElementById('${frame}').contentDocument, w = d.defaultView, ta = d.querySelector('textarea');
        Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype, 'value').set.call(ta, 'Pigment Red 53:1 (CI 15585), Carbon Black CI 77266, Iron Oxide CI 77491, Aqua');
        ta.dispatchEvent(new w.Event('input', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 200));
        [...d.querySelectorAll('button')].find((x) => /Screen Against/.test(x.innerText)).click();
        await new Promise((r) => setTimeout(r, 600));
        return [...d.querySelectorAll('table tbody tr')].map((r) => r.innerText).join(' | ');
      })()`);
      check(/CI 15585/.test(rows) && /399/.test(rows), 'CI 15585 is not flagged with its Royal Gazette entry: ' + rows);
      check(!/77266|77491/.test(rows), 'a permitted colour is flagged: ' + rows);
    }
    await b.evaluate(`close${fn}Modal()`);
  }
});

await flow('Autoclave log: keeps only what was entered, never a passing result nobody recorded', async () => {
  // it filled in 134 °C, 2.1 bar, 18 minutes, spore test PASS and a technician when they were left out
  const post = (body) => b.evaluate(`fetch('/api/compliance/autoclave-logs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then(async r => ({ status: r.status, data: await r.json() }))`);
  check((await post({})).status === 400, 'an empty cycle was saved');
  const partial = await post({ autoclave_id: 'Flow Autoclave', technician: 'Flow Tech' });
  check(partial.status === 201, 'a cycle with some details was refused: ' + partial.status);
  const log = partial.data.log;
  check(log.spore_test_result === null && log.status === 'NOT_RECORDED', 'a spore test nobody recorded was saved as ' + log.spore_test_result);
  check(log.temperature_c === null && log.pressure_bar === null && log.duration_minutes === null && log.cycle_number === null, 'figures nobody entered were filled in: ' + JSON.stringify(log));
  check(log.indicator_strip === null && log.station === '' && log.notes === '', 'details nobody entered were filled in: ' + JSON.stringify(log));
  const failed = (await post({ autoclave_id: 'Flow Autoclave', spore_test_result: 'fail', temperature_c: '121' })).data.log;
  check(failed.spore_test_result === 'FAIL' && failed.status === 'QUARANTINE_WARNING' && failed.temperature_c === 121, 'a failed cycle was not kept as failed: ' + JSON.stringify(failed));
  // the vault shows who ran the cycle (it looked for an "operator" the log never had)
  await b.clickText('Compliance');
  await pressOn('openAutoclaveVaultModal()');
  await eventually(async () => (await text('#autoclave-vault-modal-body')).includes('Flow Tech'), async () => 'the vault does not show the technician: ' + (await text('#autoclave-vault-modal-body')).slice(0, 200));
  check((await text('#autoclave-vault-modal-body')).includes('result not recorded'), 'the vault does not say the spore test was not recorded');
  await b.evaluate(`forceHideModal('autoclave-vault-modal-overlay')`);
});

await flow('A Print button opens the print dialog', async () => {
  await b.clickText('Clients');
  await b.clickText('Health Alerts');
  await b.clickText('Print Client Health Directory');
  check((await b.evaluate('window.__ct.sig.prints')) === 1, 'the print dialog was not opened');
});

await flow('Balance owed (Henry, 1.0.86): part paid on Completed, the rest due today; red on the profile, on Today and in Finance; paid from Finance', async () => {
  const post = (p, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  const c = await post('/api/clients', { name: 'Owing Person', phone: '555-0150' });
  const when = await b.evaluate(`(() => { const d = new Date(); d.setHours(9, 0, 0, 0); return d.toISOString(); })()`);
  const a = await post('/api/appointments', { client_id: c.id, client_name: 'Owing Person', datetime: when, service_type: 'Tattoo', estimated_price: 50 });
  const day = await b.evaluate(`(() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); })()`);
  await b.evaluate(`setAppointmentStatus(${a.id}, 'completed')`);
  await eventually(async () => shown('record-payment-modal-overlay'), 'Completed does not offer the payment');
  await eventually(async () => (await b.evaluate(`document.getElementById('record-payment-amount').value`)) === '50.00', 'the payment is not filled in with the price');
  check(await b.evaluate(`getComputedStyle(document.getElementById('record-payment-due-wrap')).display === 'none'`), 'Rest due on shows when everything is paid');
  await b.evaluate(`(() => { const i = document.getElementById('record-payment-amount'); i.value = '20'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check((await text('#record-payment-owed')).includes('30'), 'paying 20 of 50 does not say 30 is still owed');
  await b.evaluate(`(document.getElementById('record-payment-due').value = '${day}', 1)`);
  await b.clickText('Save payment');
  await eventually(async () => (await api(`/api/balances?client_id=${c.id}`)).some((x) => x.owed === 30 && x.due === day), 'the balance was not saved');
  await b.evaluate(`openClientProfileModal(${c.id})`);
  await eventually(async () => (await text('#client-profile-balance')).includes('30'), 'the profile does not show the balance');
  await b.evaluate(`forceHideModal('client-profile-modal-overlay')`);
  await b.evaluate(`renderToday()`);
  await eventually(async () => (await text(`[data-balance-row="${a.id}"]`)).includes('Owing Person'), 'Today does not show the balance due today');
  await b.evaluate(`refreshBalances()`);
  await eventually(async () => (await text('#still-owed-rows')).includes('Owing Person'), 'Finance does not list the balance');
  await b.evaluate(`(document.querySelector('#still-owed-rows [data-balance="${a.id}"]').click(), 1)`);
  await eventually(async () => shown('record-payment-modal-overlay'), 'Take payment does not open the payment');
  await eventually(async () => (await b.evaluate(`document.getElementById('record-payment-amount').value`)) === '30.00', 'Take payment is not filled in with what is owed');
  await b.clickText('Save payment');
  await eventually(async () => (await api(`/api/balances?client_id=${c.id}`)).length === 0, 'paying the rest did not clear the balance');
});

await flow('No show, Cancel appointment, Undo and Reschedule (Henry, 1.0.92): under Today, in the Calendar and in the appointment window', async () => {
  const post = (p, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  const c = await post('/api/clients', { name: 'Missing Person', phone: '555-0192' });
  const when = await b.evaluate(`(() => { const d = new Date(); d.setHours(7, 0, 0, 0); return d.toISOString(); })()`);
  const a = await post('/api/appointments', { client_id: c.id, client_name: 'Missing Person', datetime: when, service_type: 'Backpiece, part 2', station: 'Old Room', estimated_price: 90, deposit_paid: 30 });
  const status = async () => (await api('/api/appointments')).find((x) => x.id === a.id).status;
  const row = `[data-today-row="${a.id}"]`;
  await b.evaluate('renderToday().then(() => 1)');
  const inToday = async (label) => { const t = await b.click(await b.evaluate(`(() => { const el = [...document.querySelectorAll('${row} button')].find((x) => x.innerText.trim() === ${JSON.stringify(label)}); return el ? window.__ct.key(el) : null; })()`)); check(t && !t.covered, `"${label}" under Today ` + (t ? 'is covered by ' + t.covered : 'is not on the screen')); };
  await inToday('No show');
  await eventually(async () => (await status()) === 'no-show', 'No show was not saved');
  await eventually(async () => shown('deposit-choice-overlay'), 'No show does not ask about the deposit');
  await b.clickText('Decide later', '#deposit-choice-overlay button');
  await eventually(async () => { const t = await text(row); return t.includes('Undo') && !t.includes('Reschedule'); }, 'Today does not offer Undo after No show');
  await inToday('Undo');
  await eventually(async () => (await status()) === 'scheduled', 'Undo did not open it again');
  // Reschedule: the appointment's window, another day, the deposit goes with it
  await eventually(async () => (await text(row)).includes('Reschedule'), 'Today does not offer Reschedule');
  await inToday('Reschedule');
  await eventually(async () => shown('new-appointment-modal-overlay'), 'Reschedule does not open the appointment');
  await b.evaluate(`(document.getElementById('new-appt-date').value = '2031-06-04', 1)`);
  await b.clickText('Save changes');
  await eventually(async () => (await api('/api/appointments')).some((x) => x.id === a.id && x.datetime.startsWith('2031-06-0') && x.deposit_paid === 30), 'the new date was not saved with its deposit');
  const moved = (await api('/api/appointments')).find((x) => x.id === a.id);
  check(moved.service_type === 'Backpiece, part 2' && moved.station === 'Old Room', `saving changed a service or station that is not in the list: ${moved.service_type}, ${moved.station}`);
  // the Calendar list
  await b.clickText('Calendar');
  await press('.appointment-row', 'Missing Person', 'Cancel appointment');
  await eventually(async () => (await status()) === 'cancelled', 'Cancel appointment was not saved');
  await eventually(async () => shown('deposit-choice-overlay'), 'Cancel appointment does not ask about the deposit');
  await b.clickText('Decide later', '#deposit-choice-overlay button');
  await eventually(async () => { const t = await b.evaluate(`[...document.querySelectorAll('.appointment-row')].find((r) => r.innerText.includes('Missing Person')).innerText`); return t.includes('Undo') && !t.includes('Completed'); }, 'a cancelled appointment still offers Completed');
  // and its window closes after Undo
  await press('.appointment-row', 'Missing Person', 'Edit');
  await eventually(async () => (await text('#new-appt-status-actions')).includes('Undo'), 'the appointment window has no Undo');
  await b.evaluate(`(document.querySelector('#new-appt-status-actions button').click(), 1)`);
  await eventually(async () => (await status()) === 'scheduled' && !(await shown('new-appointment-modal-overlay')), 'Undo in the window did not save and close');
  // Remove says what happens to the deposit
  await press('.appointment-row', 'Missing Person', 'Remove');
  await eventually(async () => b.seen.dialogs.some((d) => d.includes('deposit of')), 'Remove does not mention the deposit');
});

await flow('A deposit after No show (Henry, 1.0.93): left as a credit, seen on the profile, used on a new booking; moved; refunded', async () => {
  const post = (p, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  const c = await post('/api/clients', { name: 'Credit Person', phone: '555-0194' });
  const booking = (datetime, deposit_paid) => post('/api/appointments', { client_id: c.id, datetime, service_type: 'Tattoo', estimated_price: 100, deposit_paid });
  const get = async (id) => (await api('/api/appointments')).find((x) => x.id === id);
  const a = await booking('2031-08-01T10:00:00.000Z', 50);
  await b.evaluate(`setAppointmentStatus(${a.id}, 'no-show').then(() => 1)`);
  await eventually(async () => (await text('#deposit-choice-overlay')).includes('50.00'), 'the window does not say how much the deposit is');
  check(!(await text('#deposit-choice-overlay')).includes('Move it'), 'Move is offered with no other appointment');
  await b.clickText('Leave it as a credit', '#deposit-choice-overlay button');
  await eventually(async () => (await get(a.id)).deposit_choice === 'credit' && !(await shown('deposit-choice-overlay')), 'the credit was not saved');
  await b.evaluate(`openClientProfileModal(${c.id})`);
  await eventually(async () => (await text('#client-profile-credit')).includes('50.00'), 'the profile does not show the credit');
  await b.evaluate(`forceHideModal('client-profile-modal-overlay')`);
  await b.evaluate('renderFinanceSummary().then(() => 1)');
  check((await b.evaluate(`document.getElementById('fin-deposits-sub').textContent`)).includes('client credits'), 'Finance does not show the credits');
  // the next booking
  await b.evaluate('openNewAppointmentModal()');
  await b.evaluate(`(() => { const v = (i, x) => { document.getElementById(i).value = x; }; v('new-appt-client', 'Credit Person'); v('new-appt-client-id', '${c.id}'); v('new-appt-date', '2031-08-09'); v('new-appt-price', '30'); showBookingAgeNote({ id: ${c.id} }); })()`);
  await eventually(async () => (await text('#new-appt-credit')).includes('50.00'), 'the booking does not offer the credit');
  await b.evaluate(`(document.getElementById('new-appt-use-credit').click(), 1)`);
  await b.clickText('Book appointment', '#new-appt-save-btn');
  await eventually(async () => (await api('/api/appointments')).some((x) => x.client_id === c.id && x.estimated_price === 30 && x.deposit_paid === 30), 'the credit did not pay the new booking');
  check((await get(a.id)).deposit_paid === 20, 'what was not used did not stay as a credit');
  // moved to another appointment, from the Deposit button
  const d = await booking('2031-08-20T10:00:00.000Z', 0);
  await b.evaluate(`openDepositChoice(${a.id}).then(() => 1)`);
  await b.evaluate(`(document.getElementById('deposit-choice-to').value = '${d.id}', 1)`);
  await b.clickText('Move', '#deposit-choice-overlay [data-choice="move"]');
  await eventually(async () => (await get(d.id)).deposit_paid === 20 && (await get(a.id)).deposit_paid === 0, 'the deposit did not move');
  // refunded
  await b.evaluate(`setAppointmentStatus(${d.id}, 'cancelled').then(() => 1)`);
  await eventually(async () => shown('deposit-choice-overlay'), 'Cancel does not ask about the deposit');
  await b.clickText('Refund it', '#deposit-choice-overlay button');
  await eventually(async () => (await api('/api/financial')).some((f) => f.type === 'refund' && f.amount === 20 && f.appointment_id === d.id), 'the refund is not in Finance');
});

await flow('Warnings (1.0.92): a client already on file, an artist with coming appointments; a purchase order saved as shown', async () => {
  const post = (p, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  await post('/api/clients', { name: 'Twice Person', phone: '555 0193' });
  await b.evaluate('openNewClientModal()');
  await b.type('#new-client-name', 'Twice Again');
  await b.type('#new-client-phone', '555-0193');
  await b.clickText('Save client');
  await eventually(async () => b.seen.dialogs.some((d) => d.includes('already a client on file') && d.includes('Twice Person')), 'a second client with the same phone gives no warning');
  const p = await post('/api/staff', { name: 'Leaving Artist', role: 'artist' });
  await post('/api/appointments', { client_name: 'Someone', staff_id: p.id, datetime: '2031-07-01T10:00:00.000Z', service_type: 'Tattoo' });
  await b.evaluate(`renderStaffList().then(() => removeStaffMember(${p.id})).then(() => 1)`);
  await eventually(async () => b.seen.dialogs.some((d) => d.includes('Leaving Artist') && d.includes('booked with them: 1')), 'removing an artist does not say who is still booked');
  await post('/api/inventory', { name: 'No Price Flow', sku: 'NPF', quantity: 0, reorder_point: 4 });
  await b.evaluate('openPOModal().then(() => 1)');
  const shownTotal = (await text('#po-total-cost')).replace(/[^\d.]/g, ''), units = Number(await text('#po-total-units'));
  await b.evaluate('executePOAndTriggerSupplierEmail()');
  await eventually(async () => { const o = (await api('/api/inventory/purchase-orders'))[0]; return o && o.totalCost.toFixed(2) === Number(shownTotal).toFixed(2) && o.items.reduce((t, i) => t + i.orderQty, 0) === units; }, 'the saved purchase order is not the one shown');
});

await flow('An old debt shows on a new booking and a new enquiry (Patrick, 1.0.86)', async () => {
  const post = (p, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  const c = await post('/api/clients', { name: 'Debt Returner', phone: '555-0912', email: 'debt.returner@example.com' });
  const old = await post('/api/appointments', { client_id: c.id, client_name: 'Debt Returner', datetime: '2026-11-02T10:00:00.000Z', service_type: 'Tattoo', estimated_price: 90 });
  await post('/api/financial', { client_id: c.id, amount: 40, method: 'Cash', appointment_id: old.id });
  // a new booking: the client picked from the list
  await b.evaluate(`openNewAppointmentModal()`);
  await b.type('#new-appt-client', 'Debt Ret');
  await eventually(async () => (await text('#new-appt-client-autocomplete-dropdown')).includes('Debt Returner'), 'typing does not offer the client');
  await b.evaluate(`document.querySelector('#new-appt-client-autocomplete-dropdown [data-id="${c.id}"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  await eventually(async () => (await text('#new-appt-debt')).includes('50'), 'the booking form does not say the client still owes 50');
  await b.evaluate(`forceHideModal('new-appointment-modal-overlay')`);
  // a new enquiry from the same phone, not linked to the client yet
  await post('/api/enquiries', { name: 'D. Returner', phone: '555 0912', wants: 'A second tattoo' });
  await b.clickText('Enquiries');
  await b.evaluate(`loadEnquiries()`);
  await eventually(async () => (await text('#enquiry-rows')).includes('D. Returner'), 'the enquiry is not listed');
  await b.evaluate(`(document.querySelector('#enquiry-rows .enquiry-open[data-id]') && [...document.querySelectorAll('#enquiry-rows .enquiry-open[data-id]')].find((x) => (x.closest('tr,div') || x).innerText.includes('D. Returner')).click(), 1)`);
  await eventually(async () => (await text('#enquiry-debt')).includes('50'), 'the enquiry does not say the client still owes 50');
});

await flow('Security 1.0.86: a tampered signature, a note or an appointment text does not run as script', async () => {
  const post = (p, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  const evil = `x');window.__xss=1;//`;
  const c = await post('/api/clients', { name: 'Xss Person', phone: '555-0186' });
  const form = await post(`/api/clients/${c.id}/consent-forms`, { formName: 'Xss form', schema: { sections: [] }, responses: { sig: 'data:image/x" onerror="window.__xss=1' } });
  await post(`/api/clients/${c.id}/staff-notes`, { note: evil, author: 'Test' });
  await post('/api/appointments', { client_id: c.id, client_name: 'Xss Person', datetime: '2026-12-01T10:00:00.000Z', service_type: 'Tattoo', estimated_price: 50, notes: '&quot;);window.__xss=1;//' });
  await b.evaluate(`(window.__xss = 0, openClientProfileModal(${c.id}))`);
  await eventually(async () => (await text('#client-profile-modal-body')).length > 0, 'the profile did not open');
  await b.evaluate(`viewClientConsentForm(${form.id || (form.form || {}).id})`);
  await sleep(800);
  check(await b.evaluate(`![...document.querySelectorAll('img')].some((i) => (i.getAttribute('onerror') || '').includes('__xss'))`), 'a signature value became an attribute');
  await b.evaluate(`switchClientProfileTab('notes')`);
  await b.evaluate(`(document.querySelector('[data-note]').click(), 1)`);
  await sleep(300);
  await b.evaluate(`switchClientProfileTab('appointments')`);
  await eventually(async () => b.evaluate(`!!document.querySelector('#client-profile-modal-body [data-appt]')`), 'the appointments tab did not show the appointment');
  await b.evaluate(`(document.querySelector('#client-profile-modal-body [data-appt]').click(), 1)`);
  await sleep(800);
  check(await b.evaluate(`window.__xss === 0`), 'stored text ran as script');
  await eventually(async () => b.seen.downloads.some((d) => /receipt/i.test(d) || d.endsWith('.pdf')), 'the Receipt PDF is not made any more: ' + JSON.stringify(b.seen.downloads.slice(-3)));
  await b.goto(url);
});

await flow('Tablet kiosk: fill, sign, complete; the client and the signed form are saved', async () => {
  await b.clickText('Clients');
  await b.clickText('Consent Form Builder');
  const f = b.frame('#form-builder-frame');
  for (let i = 0; i < 80 && !(await f.evaluate('!!(window.__ct && window.FormBuilderApp && window.FormBuilderApp.currentForm && document.getElementById("btn-preview"))').catch(() => false)); i++) await sleep(250);
  await sleep(800);
  await f.clickText('Preview Form');
  await f.clickText('Fill Sample Answers');
    await eventually(async () => f.evaluate(`Object.keys(window.ActiveFormPreview.responses).length > 10 && window.ActiveFormPreview.validateAll().every(e => /signature/i.test(e.fieldLabel + e.message))`), 'the sample answers were not filled in');
  await f.clickText('Tablet Kiosk Mode');
  await f.clickText('Next Step', '#tablet-kiosk-modal');
  await f.type('#tablet-kiosk-modal [name="full_name"]', 'Kiosk Flow');
  await f.type('#tablet-kiosk-modal [name="email"]', 'kiosk.flow@example.com');
  // 1.0.97: day, month and year from three lists; the date box behind them holds the answer
  const pick = (type, v) => f.evaluate(`(() => { const s = [...document.querySelectorAll('#tablet-kiosk-modal .birth-date-lists select')].find((x) => x.options.length === ${{ day: 32, month: 13, year: 112 }[type]}); s.value = '${v}'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const dob = () => f.evaluate(`[document.querySelector('#tablet-kiosk-modal [name="dob"]').value, window.ActiveFormPreview.responses.dob || ''].join()`);
  await pick('year', '1990'); await pick('month', '04'); await pick('day', '31');
  check(await dob() === ',', '31 April was taken: ' + await dob());
  await pick('month', '05'); await pick('day', '04');
  check(await dob() === '1990-05-04,1990-05-04', 'the date of birth lists do not fill the answer: ' + await dob());
  let noneChecked = false;
  for (let i = 0; i < 5; i++) {
    if (await f.evaluate(`!!document.querySelector('#tablet-kiosk-modal input[name="allergies[]"]')`)) {
      // Patrick's tablet test: a client with no allergy ticks None, alone; another box clears it, and None clears the others
      const boxes = (sel) => f.evaluate(`[...document.querySelectorAll('#tablet-kiosk-modal input[name="allergies[]"]')].filter((x) => x.checked).map((x) => x.dataset.none ? 'None' : x.value).join('|')`);
      await f.evaluate(`(document.querySelector('#tablet-kiosk-modal input[name="allergies[]"][data-none]').click(), 1)`);
      check(await boxes() === 'None', 'None did not clear the other allergies: ' + await boxes());
      await f.evaluate(`(document.querySelectorAll('#tablet-kiosk-modal input[name="allergies[]"]')[1].click(), 1)`);
      check(!(await boxes()).includes('None') && (await boxes()).length > 0, 'another allergy did not clear None: ' + await boxes());
      await f.evaluate(`(document.querySelector('#tablet-kiosk-modal input[name="allergies[]"][data-none]').click(), 1)`);
      check(await boxes() === 'None', 'None again did not stand alone: ' + await boxes());
      noneChecked = true;
    }
    await f.clickText('Next Step', '#tablet-kiosk-modal');
  }
  check(noneChecked, 'the allergies page was not met on the way');
  await f.scribble('#tablet-kiosk-modal canvas.signature-pad-canvas');
  check(await f.evaluate('!window.ActiveFormPreview.signatureManagers.client_sig.isEmpty()'), 'the kiosk signature box does not take a signature');
  await f.clickText('Complete', '#tablet-kiosk-modal');
  await sleep(2500);
  check(!(await f.evaluate(`(document.getElementById('validation-summary') || document.body).innerText`)).includes('mandatory fields require attention'), 'the completed form was reported as incomplete');
  check(b.seen.downloads.some((d) => d.endsWith('.pdf')), 'no PDF was produced');
  const client = (await api('/api/clients')).find((c) => c.name === 'Kiosk Flow');
  check(client, 'saving the form did not create the client');
  check(client.dob === '1990-05-04', 'the date of birth was replaced: ' + client.dob);
  const forms = (await api(`/api/clients/${client.id}/profile`)).consent_forms;
  check(forms.length === 1 && forms[0].signed, 'the signed form is not in the client profile');
  // 1.0.97: its time is the studio's, not UTC (Henry, 2026-12-24)
  check(Math.abs(Date.now() - new Date(forms[0].saved_at)) < 10 * 60000, 'the time the form was saved is not now: ' + forms[0].saved_at);
  await b.clickText('Close', '#form-builder-modal button');
  // Henry: the client list still said "0 signed" after a form was signed on the tablet
  await eventually(async () => (await b.evaluate(`[...document.querySelectorAll('.client-directory-row')].find(r => r.innerText.includes('Kiosk Flow'))?.innerText || ''`)).includes('1 Signed'),
    'the client list does not count the form signed on the tablet');
  // the client just served is at the top of the client list (newest activity first), not after thousands
  await b.evaluate(`(renderClientsTable(), 1)`);
  await eventually(async () => (await b.evaluate(`(document.querySelector('#clients-table-tbody tr') || {}).innerText || ''`)).includes('Kiosk Flow'), 'the client just served is not first in the client list');
  // Patrick: the Signed count in the list opens the client's signed forms in one tap
  await press('.client-directory-row', 'Kiosk Flow', '1 Signed');
  await b.clickText('View answers');
  await eventually(async () => (await text('#client-profile-modal-body')).includes('kiosk.flow@example.com'), 'the saved answers cannot be read back');
});

await flow('On a tablet, with fingers: the consent form is filled, signed and saved', async () => {
  await b.tablet();
  try {
    await b.goto(url);
    await b.evaluate(`navigateToDestination('clients')`); // the menu is behind the hamburger on a tablet; tested on its own below
    await b.settle();
    await b.clickText('Consent Form Builder');
    const f = b.frame('#form-builder-frame');
    for (let i = 0; i < 80 && !(await f.evaluate('!!(window.__ct && window.FormBuilderApp && window.FormBuilderApp.currentForm && document.getElementById("btn-preview"))').catch(() => false)); i++) await sleep(250);
    await sleep(800);
    await f.clickText('Preview Form');
    await f.clickText('Fill Sample Answers');
    await eventually(async () => f.evaluate(`Object.keys(window.ActiveFormPreview.responses).length > 10 && window.ActiveFormPreview.validateAll().every(e => /signature/i.test(e.fieldLabel + e.message))`), 'the sample answers were not filled in');
    await f.clickText('Tablet Kiosk Mode');
    await f.clickText('Next Step', '#tablet-kiosk-modal');
    await f.type('#tablet-kiosk-modal [name="full_name"]', 'Tablet Flow');
    for (let i = 0; i < 5; i++) await f.clickText('Next Step', '#tablet-kiosk-modal');
    await f.scribble('#tablet-kiosk-modal canvas.signature-pad-canvas');
    check(await f.evaluate('!window.ActiveFormPreview.signatureManagers.client_sig.isEmpty()'), 'a finger does not sign in the signature box');
    const missing = await f.evaluate(`window.ActiveFormPreview.validateAll().map(e => e.fieldLabel).join(', ')`);
    check(!missing, 'the form still asks for: ' + missing);
    await f.clickText('Complete', '#tablet-kiosk-modal');
    await eventually(async () => (await api('/api/clients')).some((c) => c.name === 'Tablet Flow'),
      async () => 'the form signed on the tablet was not saved. In the form: ' + await f.evaluate(`JSON.stringify({ kiosk: window.ActiveFormPreview.isKioskMode, missing: window.ActiveFormPreview.validateAll().map(e => e.fieldLabel), said: window.__ct.sig.added.slice(-3), lastClick: window.__ct.sig.lastClick })`).catch((e) => e.message)
        + ' | last click on the page: ' + await b.evaluate('window.__ct.sig.lastClick')
        + ' | page calls: ' + await b.evaluate(`window.__ct.sig.fetches.filter(x => x.method !== 'GET').slice(-4).map(x => x.method + ' ' + x.url + ' ' + x.status).join(', ')`), 20);
  } finally { await b.desktop(); }
});

await flow('Kiosk PIN: the client cannot leave the form; a finished form shows Thank you', async () => {
  await b.goto(url);
  await b.clickText('Settings');
  await b.type('#kiosk-pin-next', '4321');
  await b.clickText('Set PIN');
  await eventually(async () => (await text('#kiosk-pin-status')).startsWith('A PIN is set'), 'the kiosk PIN was not saved');
  try {
    await b.goto(url); // a fresh page: the PIN must come back from the studio database
    await b.clickText('Clients');
    await b.clickText('Consent Form Builder');
    const f = b.frame('#form-builder-frame');
    for (let i = 0; i < 80 && !(await f.evaluate('!!(window.__ct && window.FormBuilderApp && window.FormBuilderApp.currentForm && document.getElementById("btn-preview"))').catch(() => false)); i++) await sleep(250);
    await sleep(800);
    await f.clickText('Preview Form');
    await f.clickText('Fill Sample Answers');
    await eventually(async () => f.evaluate(`Object.keys(window.ActiveFormPreview.responses).length > 10`), 'the sample answers were not filled in');
    await f.clickText('Tablet Kiosk Mode');
    const inKiosk = () => f.evaluate(`getComputedStyle(document.getElementById('tablet-kiosk-modal')).display !== 'none'`);
    // ✕ Exit asks for the PIN: a wrong one keeps the client in the form
    await f.clickText('Exit Kiosk', '#tablet-kiosk-modal');
    await f.type('#kiosk-pin-lock input', '1111');
    await f.clickText('Unlock', '#kiosk-pin-lock');
    check((await f.evaluate(`document.querySelector('#kiosk-pin-lock .kiosk-pin-error').innerText`)) === 'Wrong PIN', 'a wrong PIN was not refused');
    check(await inKiosk(), 'a wrong PIN let the client out of the kiosk');
    await f.type('#kiosk-pin-lock input', '4321');
    await f.clickText('Unlock', '#kiosk-pin-lock');
    check(!(await inKiosk()), 'the right PIN did not leave the kiosk');
    // finished form: saved, then a Thank you screen that only the PIN leaves
    await f.clickText('Tablet Kiosk Mode');
    await f.clickText('Next Step', '#tablet-kiosk-modal');
    await f.type('#tablet-kiosk-modal [name="full_name"]', 'Locked Kiosk');
    for (let i = 0; i < 5; i++) await f.clickText('Next Step', '#tablet-kiosk-modal');
    // not signed yet: Complete keeps the client in the form and says what is missing
    await f.clickText('Complete', '#tablet-kiosk-modal');
    check(await inKiosk(), 'an unsigned form let the client out of the locked kiosk');
    check(/Please complete:/.test(await f.evaluate(`document.getElementById('tablet-kiosk-modal').innerText`)), 'the locked kiosk does not say what is missing');
    await f.scribble('#tablet-kiosk-modal canvas.signature-pad-canvas');
    await f.clickText('Complete', '#tablet-kiosk-modal');
    await eventually(async () => (await f.evaluate(`document.getElementById('tablet-kiosk-modal').innerText`)).includes('Your form has been submitted'), 'no Thank you screen after a finished form');
    await eventually(async () => (await api('/api/clients')).some((c) => c.name === 'Locked Kiosk'), 'the form finished in the locked kiosk was not saved');
    await f.clickText('Staff: exit', '#tablet-kiosk-modal');
    await f.type('#kiosk-pin-lock input', '4321');
    await f.clickText('Unlock', '#kiosk-pin-lock');
    check(!(await inKiosk()), 'the PIN did not leave the Thank you screen');
  } finally {
    await b.goto(url);
    await b.evaluate('removeKioskPin()');
  }
});

await flow('On a tablet, the menu button opens the menu and a screen can be chosen', async () => {
  await b.tablet();
  try {
    await b.goto(url);
    await pressOn('toggleSidebar()');
    await b.clickText('Calendar');
    await eventually(async () => (await b.evaluate('window.__ct.state().view')) === 'dest-calendar', 'the Calendar did not open from the tablet menu');
  } finally { await b.desktop(); }
});

await flow('Form builder: changes to one form are still there after opening another form', async () => {
  await b.goto(url + 'tools/form-builder/index.html');
  await sleep(1500);
  const questions = () => b.evaluate('window.FormBuilderApp.currentForm.sections[0].fields.length');
  const open = (i) => b.evaluate(`(() => { const s = document.getElementById('template-select'); s.selectedIndex = ${i}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const before = await questions();
  await b.clickText('Add Question');
  await open(1);
  await sleep(600);
  const second = await questions();
  await b.clickText('Add Question');
  await open(0);
  await sleep(600);
  check((await questions()) === before + 1, 'the question added to the first form was lost');
  // every save to the studio database went through: two at once used to exceed the browser's keepalive limit
  await sleep(800);
  const lost = await b.evaluate(`window.__ct.sig.fetches.filter(f => f.url.includes('/api/app-data/') && f.method === 'PUT' && f.status !== 200).map(f => f.url + ' ' + f.status)`);
  check(!lost.length, 'form designs not saved on the server: ' + lost.join(', '));
  // another device: a browser that has never opened the form builder (goto starts with empty storage)
  await sleep(800);
  await b.goto(url + 'tools/form-builder/index.html');
  await sleep(1500);
  check((await questions()) === before + 1, 'the edited form did not reach a second device');
  // and every other form edited there, each saved under its own name
  await open(1);
  await sleep(600);
  check((await questions()) === second + 1, 'the second edited form did not reach a second device');
});

await flow('New artists: a typed note is kept, the minimum standard gates the trial, the calendar opens the candidate, a plan must-pass question stays on', async () => {
  const post = (p, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then(r => r.json())`);
  const noteOf = (item) => b.evaluate(`(document.querySelector('#assessment-modal-overlay [data-notes-for="${item}"]') || {}).value`);
  const press = (sel) => b.evaluate(`(() => { const el = document.querySelector(${JSON.stringify('#assessment-modal-overlay ' + sel)}); if (!el) return false; el.click(); return true; })()`);
  await b.clickText('Team');
  await pressOn('openNewArtistsModal()');
  await b.clickText('+ New candidate', '#assessment-modal-overlay');
  await b.type('#assessment-modal-overlay #cand-name', 'Flow Candidate');
  await b.clickText('Start the assessment', '#assessment-modal-overlay');
  await eventually(async () => (await b.evaluate(`document.querySelectorAll('#assessment-modal-overlay .assessment-item').length`)) > 3, 'the paper check did not open for the new candidate');
  const id = (await api('/api/assessment/candidates')).find((c) => c.name === 'Flow Candidate').id;

  // a note typed under one item, then another item answered: the whole step is redrawn, the note must still be there
  await b.type('#assessment-modal-overlay [data-notes-for="paper:portfolio"]', 'Healed photos seen');
  check(await press('[data-act="pass"][data-item="paper:licence"][data-passed="1"]'), 'no Yes button on the licence item');
  await eventually(async () => (await api('/api/assessment/candidates/' + id)).items.some((r) => r.item === 'paper:licence' && r.passed === 1), 'the licence answer was not saved');
  check((await noteOf('paper:portfolio')) === 'Healed photos seen', 'a note typed under one item was lost when another item was answered');
  // ...and after looking at another step
  await b.clickText('3. Practical test', '#assessment-modal-overlay');
  await b.clickText('1. Paper check', '#assessment-modal-overlay');
  check((await noteOf('paper:portfolio')) === 'Healed photos seen', 'a typed note was lost when another step was opened');
  // the answer takes the note with it
  check(await press('[data-act="pass"][data-item="paper:portfolio"][data-passed="1"]'), 'no Yes button on the portfolio item');
  await eventually(async () => (await api('/api/assessment/candidates/' + id)).items.some((r) => r.item === 'paper:portfolio' && r.notes === 'Healed photos seen'), 'the note was not saved with its answer');
  // a note typed AFTER the answer is saved when the box is left, on the same answer
  await b.type('#assessment-modal-overlay [data-notes-for="paper:licence"]', 'Seen, valid to 2027');
  await eventually(async () => { const rows = (await api('/api/assessment/candidates/' + id)).items.filter((r) => r.item === 'paper:licence'); return rows.length === 1 && rows[0].notes === 'Seen, valid to 2027'; }, 'a note typed after the answer was not saved on that answer');

  // the questions of the plan, their red flag and the legal notes are in the CRM's language
  await b.clickText('2. Conversation', '#assessment-modal-overlay');
  await b.evaluate(`Promise.resolve(window.i18nPhrases.setLanguage('fr')).then(() => true)`);
  check(await press('[data-act="step"][data-step="conversation"]'), 'no Conversation tab');   // the step writes its texts when it is drawn
  await eventually(async () => { const said = await text('#assessment-modal-overlay'); return said.includes("N'a jamais refusé personne.") && said.includes('Parlez-moi d\'un client que vous avez refusé') && said.includes('TRAVAIL uniquement'); },
    async () => 'the conversation step is not in French: ' + (await text('#assessment-step')).slice(0, 300));
  await b.evaluate(`Promise.resolve(window.i18nPhrases.setLanguage('en')).then(() => true)`);
  check(await press('[data-act="step"][data-step="conversation"]'), 'no Conversation tab');   // the step writes its texts when it is drawn
  await eventually(async () => (await text('#assessment-modal-overlay')).includes('Has never refused anyone.'), 'the conversation step did not come back to English');

  // the minimum standard: Start trial is closed until every must-pass item passed
  await b.clickText('4. Scorecard', '#assessment-modal-overlay');
  check(await b.evaluate(`document.querySelector('#assessment-modal-overlay [data-act="start-trial"]').disabled`), 'Start trial was open with must-pass items not done');
  const plan = (await api('/api/assessment/candidates/' + id)).plan;
  for (const p of plan.filter((x) => x.kind === 'must')) await post('/api/assessment/candidates/' + id + '/items', { item: p.item, passed: 1 });
  await b.clickText('Back to the list', '#assessment-modal-overlay');
  await eventually(async () => (await text('#assessment-candidates-table')).includes('Flow Candidate'), 'the candidate is not in the list');
  check((await text('#assessment-candidates-table')).includes('Met'), 'the list does not say the minimum standard is met');
  await b.clickText('Open', '#assessment-candidates-table');
  await b.clickText('4. Scorecard', '#assessment-modal-overlay');
  await b.clickText('Start trial (observe stage)', '#assessment-modal-overlay');
  await eventually(async () => (await api('/api/assessment/candidates/' + id)).candidate.status === 'trial', 'the trial did not start');
  const staffId = (await api('/api/assessment/candidates/' + id)).candidate.staff_id;
  await b.evaluate('closeNewArtistsModal()');

  // the calendar lists the trial; Open goes to that candidate, not to the list
  await b.clickText('Calendar');
  await eventually(async () => (await text('#trial-checkpoints-tbody')).includes('Flow Candidate'), 'the trial is not on the calendar');
  await b.clickText('Open', '#trial-checkpoints-tbody');
  await eventually(async () => (await b.evaluate(`(document.querySelector('#assessment-modal-overlay #cand-name') || {}).value`)) === 'Flow Candidate', 'Open on the calendar did not show the candidate');
  await sleep(400);
  check(!(await b.evaluate(`!!document.getElementById('assessment-candidates-table')`)), 'Open on the calendar ended on the list of candidates');

  // Questions: a must-pass question of the plan has no Switch off; the others have one
  await b.clickText('Back to the list', '#assessment-modal-overlay');
  await b.clickText('Questions', '#assessment-modal-overlay');
  const qs = (await api('/api/assessment/questions')).questions;
  const fixed = qs.filter((q) => q.must_pass && q.source !== 'studio' && q.active).length;
  check(fixed >= 1, 'the plan has no must-pass question');
  await eventually(async () => (await b.evaluate(`document.querySelectorAll('#assessment-modal-overlay [data-act="toggle-question"]').length`)) === qs.length - fixed, 'a must-pass question of the plan can be switched off');

  // leave the studio as it was
  await b.evaluate('closeNewArtistsModal()');
  await b.evaluate(`fetch('/api/assessment/candidates/${id}', { method: 'DELETE' }).then(r => r.status)`);
  await b.evaluate(`fetch('/api/staff/${staffId}', { method: 'DELETE' }).then(r => r.status)`);
});

await flow('Team board: a message is saved and still there after a reload', async () => {
  await b.clickText('Team');
  await b.clickText('Open team messages');
  await b.type('#mboard-chat-input', 'Flow message for the team');
  await b.clickText('Send', '#team-messenger-overlay');
  await eventually(async () => (await text('#mboard-messages-stream')).includes('Flow message for the team'), 'the message is not on the board');
  await b.goto(url);
  await b.clickText('Team');
  await b.clickText('Open team messages');
  await eventually(async () => (await text('#mboard-messages-stream')).includes('Flow message for the team'), 'the message was gone after a reload');
});

await flow('The sidebar shows the version that is running', async () => {
  const version = (await api('/api/studio-meta')).version;
  // the label may go on with ' · update available' (the test feed always has a newer version)
  await eventually(async () => (await text('#app-version-label')).split(' ')[0] === 'v' + version, 'the version label does not match ' + version);
});

await flow('Over https the scanner button starts the camera, and stops it again', async () => {
  await b.goto(`https://127.0.0.1:${httpsPort}/`);
  check(await b.evaluate('isSecureContext && !!navigator.mediaDevices'), 'the https address does not give the page a camera');
  await b.clickText('Log Activity');
  await b.clickText('Open Camera Scanner');
  await eventually(async () => b.evaluate(`(() => { const v = document.querySelector('#qr-reader video'); return !!v && !v.paused && v.videoWidth > 0 && v.getBoundingClientRect().height > 50; })()`), 'the camera picture did not start, or cannot be seen');
  await eventually(async () => b.evaluate(`(() => { const s = document.getElementById('qr-camera-select'); return !!s && s.style.display !== 'none' && s.options.length > 0 && !!s.value; })()`), 'the camera list is not shown with the camera in use');
  await b.clickText('Open Camera Scanner');
  await eventually(async () => b.evaluate(`!document.querySelector('#qr-reader video')`), 'the second click did not stop the camera');
  // closing the window turns the camera off too (it stayed on; Patrick's phone test, 2026-12-17)
  await b.clickText('Open Camera Scanner');
  await eventually(async () => b.evaluate(`!!document.querySelector('#qr-reader video')`), 'the camera did not start again');
  // Start Camera while it runs changes nothing and says nothing wrong
  await b.evaluate(`(window.__toasts = [], window.__t = window.showStudioToast, window.showStudioToast = (m) => window.__toasts.push(m), startQrCamera())`);
  await sleep(800);
  check(await b.evaluate(`window.__toasts.length === 0 && !!document.querySelector('#qr-reader video')`), 'Start Camera on a running camera showed a message or stopped it');
  // Stop Camera then Start Camera, the buttons under the picture, twice: no error, the picture back each time
  for (let i = 0; i < 2; i++) {
    await b.evaluate(`stopQrCamera()`);
    await eventually(async () => b.evaluate(`!document.querySelector('#qr-reader video')`), 'Stop Camera did not stop it');
    check(await b.evaluate(`document.getElementById('btn-start-camera').getBoundingClientRect().height > 0`), 'after Stop Camera, Start Camera cannot be seen');
    await b.evaluate(`(startQrCamera(), startQrCamera(), 1)`);   // pressed twice quickly
    await eventually(async () => b.evaluate(`(() => { const v = document.querySelector('#qr-reader video'); return !!v && v.videoWidth > 0; })()`), 'Start Camera after Stop did not bring the picture back');
  }
  // as on Patrick's phone: the library's stop never finishes, then Start Camera
  await b.evaluate(`(qrState.scanner.stop = () => new Promise(() => {}), stopQrCamera(), 1)`);
  await eventually(async () => b.evaluate(`!document.querySelector('#qr-reader video')`), 'a half-done stop left the picture');
  await b.evaluate(`(startQrCamera(), 1)`);
  await eventually(async () => b.evaluate(`(() => { const v = document.querySelector('#qr-reader video'); return !!v && v.videoWidth > 0; })()`), 'Start Camera after a half-done stop did nothing');
  // as on Patrick's phone: the library's isScanning flag still false while the camera runs, then Start Camera
  await b.evaluate(`(qrState.scanner.isScanning = false, startQrCamera(), 1)`);
  await sleep(1000);
  check(await b.evaluate(`window.__toasts.filter((m) => !/^Camera on/.test(m)).length === 0`), 'a camera message other than Camera on: ' + await b.evaluate('JSON.stringify(window.__toasts)'));
  await b.evaluate(`(window.showStudioToast = window.__t, 1)`);
  await b.evaluate(`closeQuickLogModal()`);
  await eventually(async () => b.evaluate(`!document.querySelector('#qr-reader video')`), 'closing the window left the camera on');
});

await flow('Back up now writes a real copy of the studio database', async () => {
  await b.clickText('Settings');
  await pressOn('triggerInstantDatabaseSnapshot()');
  await eventually(async () => (await b.evaluate('window.__ct.sig.added.join(" ")')).includes('Backup saved in storage/backups'), 'the backup button did not report a saved file');
  const call = await b.evaluate(`window.__ct.sig.fetches.filter(f => f.url.includes('create-snapshot')).map(f => f.status).join()`);
  check(call === '200', 'the backup request failed: ' + call);
});

await flow('Updates: the menu says an update is out, Settings says what it is, and a copy not from the download is not offered the button', async () => {
  await b.goto(url);
  await eventually(async () => /update available/.test(await text('#app-version-label')), async () => 'the menu does not say an update is out: ' + await text('#app-version-label'));
  await b.evaluate(`document.getElementById('app-version-label').click()`);
  await eventually(async () => shown('dest-settings'), 'the update notice does not open Settings');
  await eventually(async () => /Version 9.9.9 is available/.test(await text('#update-status')), async () => 'Settings does not name the new version: ' + await text('#update-status'));
  // the ready-to-run download (runtime/ folder) offers Update now; a source checkout is updated the way it was
  // installed: no button that cannot work. (The test feed's ZIP does not exist, so nothing is installed here.)
  const download = fs.existsSync(path.join(process.env.CRM_ROOT || '.', 'runtime'));
  if (download && process.platform === 'win32') {
    check(await shown('update-now-btn'), 'the download is not offered Update now');
  } else if (!download) {
    check(!(await shown('update-now-btn')), 'Update now is offered where it cannot work');
    check(/ready-to-run download/.test(await text('#update-status')), 'Settings does not say why there is no Update now button');
    check((await b.evaluate(`fetch('/api/admin/update', { method: 'POST' }).then(r => r.status)`)) === 400, 'the server starts an update without the ready-to-run download');
  }
  await pressOn('checkStudioUpdate(true)');
  await eventually(async () => /9.9.9/.test(await text('#update-status')), 'Check again lost the status');
});

// Last, because it deletes the demo studio: the first thing a real studio does.
await flow('Set up my studio with a name only, then add the first client, staff member and appointment', async () => {
  // 1.0.55: the banner's "Set up my studio" replaced "Start with an empty studio"; every step but the name can stay as it is
  await b.clickText('Set up my studio');
  await b.type('#first-setup-name', 'Flow Ink Studio');
  for (let i = 0; i < 4; i++) await b.clickText('Next', '#first-setup-overlay');
  await b.clickText('Clear the demo and start my studio', '#first-setup-overlay');
  await eventually(async () => (await api('/api/clients')).length === 0, 'the demo clients were not cleared', 10);
  await eventually(async () => b.evaluate(`document.readyState === 'complete' && !document.getElementById('first-setup-overlay')`).catch(() => false), 'the CRM did not open after the set-up', 10);
  await b.goto(url);   // the set-up reloads the page itself: start from a fully loaded one, as every flow does
  check(!(await b.evaluate(`!!document.getElementById('first-setup-btn')`)), 'the set-up is still offered after the demo was cleared');
  await b.clickText('Clients');
  await b.clickText('New Client');
  await b.type('#new-client-name', 'First Client');
  await b.clickText('Save client');
  await eventually(async () => (await text('#clients-table-tbody')).includes('First Client'), 'the first client is not in the list');
  await press('.client-directory-row', 'First Client', 'View Profile');
  check((await text('#client-profile-name')) === 'First Client', 'the first client has no profile');
  await b.clickText('×', '#client-profile-modal-overlay');
  await b.clickText('Staff Login');
  await b.clickText('Add staff member');
  await b.type('#staff-form-name', 'First Artist');
  await b.clickText('Save staff member');
  await eventually(async () => (await api('/api/staff')).some((s) => s.name === 'First Artist'), 'the first staff member was not saved');
  await b.clickText('×', '#staff-login-modal-overlay');
  await b.clickText('Calendar');
  await b.clickText('Book Appointment');
  check((await b.evaluate(`[...document.getElementById('new-appt-artist').options].map(o => o.textContent).join()`)).includes('First Artist'), 'the first staff member cannot be chosen for an appointment');
  // a staff note is written by the studio's own people, not the demo's (the list was typed in: Jaxon Vance, Maya Lin...)
  const firstClient = (await api('/api/clients')).find((c) => c.name === 'First Client');
  await b.evaluate(`openClientProfileModal(${firstClient.id})`);
  await sleep(1200);
  await b.evaluate(`switchClientProfileTab('notes')`);
  await eventually(async () => { const o = await b.evaluate(`[...document.getElementById('sn-author-select').options].map((x) => x.textContent).join()`); return o.includes('First Artist') && !o.includes('Jaxon'); }, async () => 'the staff note authors are not the studio\'s own staff: ' + await b.evaluate(`[...document.getElementById('sn-author-select').options].map((x) => x.textContent).join()`));
  await b.evaluate(`closeClientProfileModal()`);
  await b.goto(url);
  await b.clickText('Calendar');
  await b.clickText('Book Appointment');
  await b.type('#new-appt-client', 'First Client');
  await b.evaluate(`document.getElementById('new-appt-date').value = new Date().toLocaleDateString('en-CA')`);
  await b.clickText('Book appointment');
  check((await api('/api/appointments')).length === 1, 'the first appointment was not saved');
  await eventually(async () => (await text('#schedule-appointments-tbody')).includes('First Client'), 'the booked appointment is not listed on the Calendar');
  await press('.appointment-row', 'First Client', 'Completed');
  check((await api('/api/appointments'))[0].status === 'completed', 'Completed did not change the appointment');
  await press('.appointment-row', 'First Client', 'Remove');
  check((await api('/api/appointments')).length === 0, 'the appointment was not removed');
  // nothing of the demo studio is left, and no screen shows a figure nobody entered
  for (const path of ['financial', 'inventory', 'waivers', 'gallery', 'messages', 'activity-logs?limit=5']) {
    const left = await api('/api/' + path);
    check(Array.isArray(left) && left.filter((x) => !/First (Client|Artist)/.test(JSON.stringify(x))).length === 0, `an emptied studio still has ${path}: ` + JSON.stringify(left).slice(0, 120));
  }
  check((await api('/api/inventory/usage-heatmap')).summary.total_weekly_units === 0, 'the usage heatmap shows supplies nobody used');
  check((await api('/api/stations')).every((st) => !st.autoclaveCycle), 'a station shows an autoclave cycle nobody ran');
  check(!(await api('/api/inventory/sync-status')).lastSuccessfulSyncTime, 'the CSV sync reports a run that never happened');
  // figures typed into the page itself, not only the data: Finance showed "$24,850, 42 completed appointments"
  // and the duration report "148.5 hrs, Maya Lin 98.4%" in every studio, even an empty one
  await b.clickText('Finance');
  await eventually(async () => (await text('#fin-paid')) === '$0.00' && (await text('#fin-deposits')) === '$0.00' && (await text('#fin-due')) === '$0.00' && (await text('#fin-done')) === '0',
    async () => 'Finance shows money an empty studio never took: ' + [await text('#fin-paid'), await text('#fin-deposits'), await text('#fin-due'), await text('#fin-done')].join(' / '));
  await b.evaluate(`openSessionDurationReportModal()`);
  await eventually(async () => (await text('#sd-kpi-total-hours')) === '0.0 h', async () => 'the duration report shows hours nobody worked: ' + await text('#sd-kpi-total-hours'));
  check((await text('#sd-kpi-top-artist')) === '—', 'the duration report names a top artist with no sessions');
  await b.evaluate(`closeSessionDurationReportModal()`);
  // nothing of the demo studio's people or rooms, and the daily summary is for today (it said 2026-07-29)
  await b.clickText('Dashboard');
  await sleep(1500);
  const everything = await b.evaluate(`document.body.innerText`);
  for (const demo of ['VIP Private Suite', 'Kai Thorne', 'Piercing Suite B', 'Admin Manager', 'Jaxon Vance', 'Maya Lin', 'Bugpin Liner', 'True Black 4oz']) check(!everything.includes(demo), 'an emptied studio still shows ' + demo);
  // low stock comes from the studio's stock: three invented items were typed into the page, and the reorder
  // list it copies was four other invented products
  await b.clickText('Inventory');
  await eventually(async () => (await text('#dashboard-low-stock-grid')).includes('No items are below'), async () => 'the low-stock cards show items an empty studio does not have: ' + await text('#dashboard-low-stock-grid'));
  b.reset();
  await pressOn('quickReorderLowStockEmail()');
  await eventually(async () => (await b.evaluate('window.__ct.sig.added.join(" ")')).includes('No items are below their reorder level'), 'the reorder list was made with no low stock');
  await b.evaluate(`openDailyStudioSummaryModal()`);
  await eventually(async () => (await text('#summary-report-timestamp')).includes(new Date().toLocaleDateString('en-CA')), async () => 'the daily summary is not for today: ' + await text('#summary-report-timestamp'));
  await b.evaluate(`forceHideModal('daily-summary-modal-overlay')`);
  await b.clickText('Finance');
  for (const [open, body, expected] of [
    ['openDepositLedgerModal()', '#deposit-ledger-modal-body', 'No deposits are recorded'],
    ['openCommissionModal()', '#commission-table-body', 'No payments are recorded'],
    ['openMarginCalculatorModal()', '#margin-calculator-modal-body', 'Nothing to calculate yet'],
  ]) {
    await b.goto(url);
    await b.clickText('Finance');
    await pressOn(open);
    await eventually(async () => (await text(body)).includes(expected), `${open} does not say that nothing is recorded: ` + (await text(body)).slice(0, 80));
  }
  await b.goto(url);
  await b.clickText('Compliance');
  await pressOn('openAutoclaveVaultModal()');
  await eventually(async () => (await text('#autoclave-vault-modal-body')).includes('No autoclave cycles recorded yet'), 'the autoclave vault shows a cycle nobody ran');
});

// 1.0.57: the incident log (Compliance). The form refuses an entry without what happened or what was done;
// a saved entry shows first, and the server has no way to change or remove one. Erasing the client takes the
// name out of the entry and out of its text; the entry itself stays.
await flow('Incident log: record a needlestick and a reaction; nothing can be changed or removed; erasing the client takes the name out', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 9);
  const inLog = (t) => b.clickText(t, '#incident-log-modal-overlay');
  const set = (id, v) => b.evaluate(`(() => { const e = document.getElementById('${id}'); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => { location.reload(); return true; })`);
    await eventually(async () => b.evaluate(`!!document.getElementById('btn-incident-log')`), 'no incident log on the page', 15);
    const client = (await api('/api/clients'))[0];
    // the menu, not the activity panel's filter of the same name; Compliance shows once the role is known
    await eventually(async () => b.evaluate(`(() => { document.getElementById('nav-dest-compliance').click(); return !!document.getElementById('btn-incident-log').offsetParent; })()`), 'the Compliance screen did not open', 15);
    await b.clickText('Open incident log');
    await eventually(async () => (await text('#incident-log-list')).includes('Felt faint'), 'the demo entry is not listed');
    await inLog('+ Record an incident');
    await eventually(async () => b.evaluate(`document.getElementById('incident-client').options.length > 1`), 'the clients are not in the form');
    await set('incident-when', '2026-12-01T10:30');
    await set('incident-kind', 'needlestick');
    await set('incident-client', String(client.id));
    await set('incident-what', 'Artist pricked a finger with a used needle while taking it down; ' + client.name + ' was in the chair.');
    // the browser stops an empty required box; the server says it too
    const refused = await b.evaluate(`fetch('/api/incidents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ occurred_at: '2026-12-01T10:30', kind: 'needlestick', what_happened: 'x' }) }).then((r) => r.status)`);
    check(refused === 400, 'an entry without what was done was saved: ' + refused);
    await set('incident-done', 'Washed, reported, blood test booked.');
    await inLog('Save the entry');
    await eventually(async () => (await text('#incident-log-list')).includes('Washed, reported'), 'the new entry is not listed');
    const listed = await api('/api/incidents');
    const mine = listed.find((i) => i.kind === 'needlestick');
    check(listed.length === 2 && mine && mine.client_id === client.id && mine.client_name === client.name, 'the entry is not saved with its client: ' + JSON.stringify(mine));
    check(listed[0].occurred_at >= listed[1].occurred_at, 'the newest incident is not first');
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const st = await b.evaluate(`fetch('/api/incidents/${mine.id}', { method: '${method}' }).then((r) => r.status)`);
      check(st === 404, `${method} on an entry answered ${st}`);
    }
    // erase the client: the entry stays, the name goes (from the field and from the text)
    await b.evaluate(`fetch('/api/clients/${client.id}', { method: 'DELETE' }).then((r) => r.status)`);   // archive first
    const erased = await b.evaluate(`fetch('/api/clients/${client.id}/erase', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: ${JSON.stringify(client.name)}, keep_forms_until: '2034-12-01' }) }).then((r) => r.status)`);
    check(erased === 200, 'the client could not be erased: ' + erased);
    const after = (await api('/api/incidents')).find((i) => i.id === mine.id);
    check(after && !JSON.stringify(after).includes(client.name), 'the erased client is still named in the incident log: ' + JSON.stringify(after));
  } finally { await fresh.stop(); }
});

// 1.0.56: Finance, For your accountant: the completed payments and refunds of one month, as a spreadsheet,
// QuickBooks or Sage file (the two last existed with no button to reach them). A client name a spreadsheet
// would read as a formula stays text.
await flow('For your accountant: one month of completed payments and refunds, as a spreadsheet, QuickBooks or Sage file', async () => {
  const post = (body) => b.evaluate(`fetch('/api/financial', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  const made = [
    await post({ amount: 120, method: 'Card', type: 'payment', transaction_date: '2027-11-03', client_name: '=HYPERLINK("http://x")' }),
    await post({ amount: 20, method: 'Cash', type: 'refund', transaction_date: '2027-11-30', client_name: 'Rita Refund' }),
    await post({ amount: 50, method: 'Card', type: 'payment', transaction_date: '2027-12-01', client_name: 'December Dan' }),
    await post({ amount: 999, method: 'Card', type: 'payment', transaction_date: '2027-11-10', status: 'pending', client_name: 'Pending Pat' }),
  ];
  try {
    await b.goto(url);
    await b.clickText('Finance');
    await b.clickText('For your accountant');
    await eventually(async () => b.evaluate(`getComputedStyle(document.getElementById('accountant-export-modal-overlay')).display !== 'none'`), 'the window did not open');
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
    const lastMonth = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    check((await b.evaluate(`document.getElementById('accountant-export-month').value`)) === lastMonth, 'the month is not last month');
    await b.evaluate(`(() => { window.__got = []; window.downloadBlobFile = (name, blob) => blob.text().then((t) => window.__got.push({ name, t })); return true; })()`);
    const download = async (kind) => {
      await b.evaluate(`(() => { document.getElementById('accountant-export-month').value = '2027-11'; document.getElementById('accountant-export-format').value = '${kind}'; window.__got = []; return true; })()`);
      if (!(await b.evaluate(`getComputedStyle(document.getElementById('accountant-export-modal-overlay')).display !== 'none'`))) await b.clickText('For your accountant');
      await b.evaluate(`(() => { document.getElementById('accountant-export-month').value = '2027-11'; document.getElementById('accountant-export-format').value = '${kind}'; return true; })()`);
      await b.clickText('Download', '#accountant-export-modal-overlay');
      await eventually(async () => b.evaluate(`window.__got.length === 1`), `no ${kind} file was made`);
      return b.evaluate(`window.__got[0]`);
    };
    const csv = await download('csv');
    const rows = csv.t.replace(/^\uFEFF/, '').trim().split('\r\n');
    check(csv.name === 'Payments-2027-11.csv', 'the spreadsheet is named ' + csv.name);
    check(rows[0] === 'Date,Client,Payment or refund,Method,Amount,Currency', 'the spreadsheet header is ' + rows[0]);
    check(rows.length === 3, `the spreadsheet has ${rows.length - 1} lines, not the 2 completed ones of November: ` + rows.join(' / '));
    check(rows.some((r) => r.includes(`"'=HYPERLINK(""http://x"")"`) && r.endsWith(',120.00,USD')), 'the formula name is not kept as text, or the payment is wrong: ' + rows[1]);
    check(rows.some((r) => r.includes('"Refund"') && r.includes(',-20.00,')), 'the refund is not negative: ' + rows[2]);
    check(!csv.t.includes('December Dan') && !csv.t.includes('Pending Pat'), 'another month or a pending payment is in the file');
    const qb = await download('quickbooks');
    check(qb.name === 'QuickBooks-2027-11.iif' && (qb.t.match(/^TRNS\t/gm) || []).length === 2, 'the QuickBooks file does not hold the 2 lines of November: ' + qb.name);
    const sage = await download('sage');
    check(sage.name === 'Sage-2027-11.csv' && sage.t.trim().split('\n').length === 5 && !sage.t.includes('December Dan'), 'the Sage file does not hold the 2 lines of November (4 rows)');
  } finally {
    for (const p of made) if (p && p.id) await b.evaluate(`fetch('/api/financial/${p.id}', { method: 'DELETE' }).then(() => true)`);
  }
});

// 1.0.55 (audit D8): the demo studio offers a set-up in five steps; every answer lands where Settings keeps it,
// what the server refuses (a folder) is said before the demo is cleared, and Back keeps what was typed.
await flow('Set up my studio: five steps save the studio, currency, stations, team, password and backup folder, then the demo is gone', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 8);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-setup-backup-'));
  const inSetup = (t) => b.clickText(t, '#first-setup-overlay');
  const msg = () => text('#first-setup-msg');
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => { location.reload(); return true; })`);
    await eventually(async () => b.evaluate(`!!document.getElementById('first-setup-btn')`), 'the demo studio does not offer the set-up', 15);
    // Look around first: the banner goes, and comes back at the next start
    await b.clickText('Look around first');
    check(!(await b.evaluate(`!!document.getElementById('demo-data-banner')`)), 'Look around first left the banner');
    await b.evaluate(`(() => { location.reload(); return true; })()`);
    await eventually(async () => b.evaluate(`!!document.getElementById('first-setup-btn')`), 'the banner did not come back at the next start', 15);
    const demoClients = (await api('/api/clients')).length;

    await b.clickText('Set up my studio');
    await inSetup('Next');
    await eventually(async () => (await msg()).includes('Give the studio a name'), 'the set-up went on without a studio name');
    await b.type('#first-setup-name', 'Setup Test Studio');
    await b.type('#first-setup-phone', '555-0199');
    const country = await b.evaluate(`(() => { const s = document.getElementById('first-setup-country'); s.selectedIndex = s.options.length - 1; return s.value; })()`);
    await inSetup('Next');
    await b.evaluate(`document.getElementById('first-setup-currency').value = 'EUR'`);
    await inSetup('Next');
    await b.type('[data-station="0"]', 'Front chair');
    await b.type('[data-station="1"]', 'Piercing room');
    await inSetup('+ Add a station');
    await b.type('[data-station="2"]', 'Back room');
    await inSetup('Next');
    await b.type('#first-setup-owner', 'Olga Owner');
    await inSetup('+ Add a person');
    await b.type('[data-person="0"]', 'Pia Piercer');
    await b.evaluate(`document.querySelector('[data-role="0"]').value = 'piercer'`);
    await inSetup('Back');
    await inSetup('Next');
    check(await b.evaluate(`document.getElementById('first-setup-owner').value === 'Olga Owner' && document.querySelector('[data-person="0"]').value === 'Pia Piercer'`), 'Back lost what was typed');
    await inSetup('Next');
    // the last step: what is wrong is said, and the demo is still there
    await b.type('#first-setup-password', 'setup-pass-123');
    await b.type('#first-setup-password2', 'setup-pass-124');
    await inSetup('Clear the demo and start my studio');
    await eventually(async () => (await msg()).includes('not the same'), 'two different passwords were accepted');
    await b.type('#first-setup-password2', 'setup-pass-123');
    await b.type('#first-setup-folder', 'not-a-full-path');
    await inSetup('Clear the demo and start my studio');
    await eventually(async () => (await msg()).includes('full path'), async () => 'a folder that is not a full path was accepted: ' + await msg(), 10);
    check((await api('/api/clients')).length === demoClients, 'the demo was cleared although the set-up stopped');
    await b.type('#first-setup-folder', folder);
    await inSetup('Clear the demo and start my studio');
    await eventually(async () => b.evaluate(`document.readyState === 'complete' && !document.getElementById('first-setup-overlay') && !document.getElementById('first-setup-btn')`).catch(() => false), async () => 'the set-up did not finish: ' + await msg().catch(() => ''), 15);

    check((await api('/api/clients')).length === 0, 'the demo clients are still there');
    const profile = JSON.parse((await api('/api/app-data')).poli_studio_profile || '{}');
    check(profile.studioName === 'Setup Test Studio' && profile.studioPhone === '555-0199' && profile.studioCountry === country, 'the studio details were not saved: ' + JSON.stringify(profile).slice(0, 200));
    check(profile.currency && profile.currency.code === 'EUR', 'the currency was not saved: ' + JSON.stringify(profile.currency));
    const stations = (await api('/api/stations')).map((st) => st.name);
    check(stations.join() === 'Front chair,Piercing room,Back room', 'the stations are not the ones typed: ' + stations.join());
    const staff = await api('/api/staff');
    check(staff.length === 2 && staff.some((p) => p.name === 'Olga Owner' && p.role === 'manager') && staff.some((p) => p.name === 'Pia Piercer' && p.role === 'piercer'), 'the team is not the one typed: ' + staff.map((p) => p.name + '/' + p.role).join());
    check((await api('/api/access')).passwordSet, 'the studio password was not set');
    check((await fetch(fresh.url + 'api/clients').then((r) => r.status)) === 401, 'the new password does not protect the data');
    check((await api('/api/database/snapshot-status')).copyTo === folder, 'the backup folder was not saved');
    await b.clickText('Settings');
    await eventually(async () => b.evaluate(`document.getElementById('studio-details-name').value === 'Setup Test Studio'`), 'Settings does not show the studio name from the set-up');
  } finally {
    await fresh.stop();
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

// After everything else: while it runs, the studio is locked.
await flow('Studio password: locks every device out until it signs in, and can be removed', async () => {
  const anon = (p) => fetch(url + p).then((r) => r.status); // a device that has not signed in
  check((await anon('api/clients')) === 200, 'the API was not open before a password was set');
  await b.clickText('Team');
  await b.type('#access-next', 'studio-test-password');
  await b.clickText('Set password');
  await eventually(async () => (await text('#access-status')).startsWith('A password is set'), 'the password was not saved');
  check((await anon('api/clients')) === 401, 'the API still answers a device that has not signed in');
  check((await anon('')) === 401, 'the page still opens for a device that has not signed in');
  await b.clickText('Sign out on this device');
  await eventually(async () => b.evaluate(`!!document.getElementById('login-password')`), 'signing out did not show the sign-in page');
  await b.type('#login-password', 'not the password');
  await b.clickText('Sign in');
  await eventually(async () => (await text('#error')) === 'Wrong password', 'a wrong password was not refused');
  await b.type('#login-password', 'studio-test-password');
  await b.clickText('Sign in');
  await eventually(async () => b.evaluate(`!!document.getElementById('nav-dest-settings')`), 'the right password did not open the CRM');
  // idle lock: 5 minutes, then the clock is wound back instead of waiting
  await b.clickText('Team');
  await b.evaluate(`(() => { const s = document.getElementById('access-idle-minutes'); s.value = '5'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await eventually(async () => (await api('/api/access')).idleMinutes === 5, 'the idle lock was not saved');
  await b.evaluate('idleLastUse = Date.now() - 6 * 60000');
  await eventually(async () => b.evaluate(`!!document.getElementById('login-password')`).catch(() => false), 'a device left unused did not lock', 25);
  await b.type('#login-password', 'studio-test-password');
  await b.clickText('Sign in');
  await eventually(async () => b.evaluate(`!!document.getElementById('nav-dest-settings')`), 'signing in after the idle lock did not open the CRM');
  await b.clickText('Team');
  await b.evaluate(`(() => { const s = document.getElementById('access-idle-minutes'); s.value = '0'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await eventually(async () => (await api('/api/access')).idleMinutes === 0, 'the idle lock could not be turned off');
  await b.type('#access-current', 'studio-test-password');
  await b.clickText('Remove password');
  await eventually(async () => (await text('#access-status')).startsWith('No password is set'), 'the password was not removed');
  check((await anon('api/clients')) === 200, 'the API stayed locked after the password was removed');
});

await flow('Staff levels: each person signs in; front desk cannot delete or see money and settings', async () => {
  const setLevel = async (name, level, password) => {
    await press('.staff-row', name, 'Edit');
    await eventually(async () => b.evaluate(`getComputedStyle(document.getElementById('staff-form-access')).display !== 'none'`), 'the login fields are not shown to the administrator');
    await b.evaluate(`(() => { const s = document.getElementById('staff-form-level'); s.value = '${level}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    if (password) await b.type('#staff-form-login-password', password);
    await b.clickText('Save staff member');
  };
  const signIn = async (name, password) => {
    await eventually(async () => b.evaluate(`!!document.getElementById('login-password')`), 'the sign-in page is not shown');
    await eventually(async () => b.evaluate(`[...document.getElementById('login-who').options].some(o => o.text === ${JSON.stringify(name)})`), `${name} is not on the sign-in page`);
    await b.evaluate(`(() => { const s = document.getElementById('login-who'); s.value = [...s.options].find(o => o.text === ${JSON.stringify(name)}).value; })()`);
    await b.type('#login-password', password);
    await b.clickText('Sign in');
    await eventually(async () => b.evaluate(`!!document.getElementById('nav-dest-dashboard')`), `${name} could not sign in`);
  };
  await b.goto(url);
  await b.clickText('Team');
  await b.type('#access-next', 'studio-test-password');
  await b.clickText('Set password');
  await eventually(async () => (await text('#access-status')).startsWith('A password is set'), 'the studio password was not saved');
  const [admin] = await api('/api/staff');
  try {
    // a new person gets a front desk login, before anyone has an administrator login (Henry, 1.0.20: refused)
    await b.clickText('Staff Login');
    await eventually(async () => (await text('#staff-list-body')).includes(admin.name), 'the staff list is empty');
    await b.clickText('Add staff member');
    await b.type('#staff-form-name', 'Desk Flow');
    await b.evaluate(`(() => { const s = document.getElementById('staff-form-level'); s.value = 'front_desk'; })()`);
    await b.type('#staff-form-login-password', 'desk-pass-123');
    await b.clickText('Save staff member');
    await eventually(async () => (await text('#staff-list-body')).includes('Front desk'), 'the front desk login was not created');
    // front desk: signs in by name; no Settings, no Finance, no deleting, no money reports; clients yes
    await b.evaluate('signOutOfStudio()');
    await signIn('Desk Flow', 'desk-pass-123');
    await eventually(async () => !(await b.evaluate(`!!document.getElementById('nav-dest-settings').offsetParent`)), 'front desk still sees Settings');
    check(!(await b.evaluate(`!!document.getElementById('nav-dest-finance').offsetParent`)), 'front desk still sees Finance');
    check((await b.evaluate(`fetch('/api/financial').then(r => r.status)`)) === 403, 'front desk can read the money reports');
    const [someClient] = await api('/api/clients');
    check((await b.evaluate(`fetch('/api/clients/${someClient.id}', { method: 'DELETE' }).then(r => r.status)`)) === 403, 'front desk can delete a client');
    await eventually(async () => (await b.evaluate('window.__ct.sig.added.join(" ")')).includes('Your level (Front desk) cannot do this'), 'a refused action shows no message');
    await b.clickText('Clients');
    await b.clickText('New Client');
    await b.type('#new-client-name', 'Desk Made Client');
    await b.clickText('Save client');
    await eventually(async () => (await api('/api/clients')).some((cl) => cl.name === 'Desk Made Client'), 'front desk cannot add a client');
    // a wrong password for a person is refused
    await b.evaluate('signOutOfStudio()');
    await eventually(async () => b.evaluate(`!!document.getElementById('login-password')`), 'the sign-in page is not shown');
    await b.type('#login-password', 'not-their-password');
    await b.clickText('Sign in');
    await eventually(async () => (await text('#error')) === 'Wrong password', 'a wrong password was not refused');
    // the studio password (first on the list) still signs in as administrator, who gives themself a login
    await b.type('#login-password', 'studio-test-password');
    await b.clickText('Sign in');
    await eventually(async () => b.evaluate(`!!document.getElementById('nav-dest-settings').offsetParent`), 'the studio password no longer signs in as administrator');
    await eventually(async () => (await text('#topbar-user-name')) === 'Staff Login', async () => 'the top bar still names the person who signed in before: ' + await text('#topbar-user-name'));
    await pressOn('openStaffLoginModal()');
    await eventually(async () => (await text('#staff-list-body')).includes(admin.name), 'the staff list is empty');
    await setLevel(admin.name, 'admin', 'admin-pass-123');
    await eventually(async () => (await text('#staff-list-body')).includes('Administrator'), 'the administrator level is not shown');
    await b.evaluate('signOutOfStudio()');
    await signIn(admin.name, 'admin-pass-123');
    await eventually(async () => b.evaluate(`!!document.getElementById('nav-dest-settings').offsetParent`), 'the administrator does not see Settings');
  } finally {
    // back to a studio without logins or a password, for the flows after this one
    await b.goto(url);
    // the studio password signs in as administrator, whoever was signed in before
    await b.evaluate(`fetch('/api/access/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'studio-test-password' }) })`).catch(() => {});
    for (const p of await b.evaluate(`fetch('/api/staff').then(r => r.json())`).catch(() => [])) {
      await b.evaluate(`fetch('/api/access/staff-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ staff_id: ${p.id}, remove: true }) })`).catch(() => {});
    }
    await b.evaluate(`fetch('/api/access/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current: 'studio-test-password', next: '' }) })`).catch(() => {});
  }
});

await flow('Roles: an administrator makes a role with its own areas; that person sees and changes only those', async () => {
  // Henry, 2026-10-19: "a checkbox for what each role can access", and roles of the studio's own ("Sterilization")
  const anon = (p, init) => b.evaluate(`fetch(${JSON.stringify(p)}, ${JSON.stringify(init || {})}).then(r => r.status)`);
  await b.goto(url);
  await b.clickText('Team');
  await b.type('#access-next', 'studio-test-password');
  await b.clickText('Set password');
  await eventually(async () => (await text('#access-status')).startsWith('A password is set'), 'the studio password was not saved');
  try {
    await eventually(async () => b.evaluate(`getComputedStyle(document.getElementById('roles-card')).display !== 'none'`), 'the Roles card is not shown to the administrator');
    check((await text('#roles-list')).includes('Front desk') && (await text('#roles-list')).includes('Administrator'), 'the Roles card does not list the roles');
    // a new role, Sterilization, with one area; Front desk also gets the stock
    await b.clickText('Add role');
    await b.evaluate(`(() => { const inputs = document.querySelectorAll('#roles-list input[type="text"]'); const el = inputs[inputs.length - 1]; el.value = 'Sterilization'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const tick = (role, area) => b.evaluate(`(() => { const row = [...document.querySelectorAll('#roles-list .role-row')].find(r => (r.querySelector('strong') || {}).innerText === ${JSON.stringify(role)} || (r.querySelector('input[type="text"]') || {}).value === ${JSON.stringify(role)});
      const box = [...row.querySelectorAll('label')].find(l => l.innerText.trim() === ${JSON.stringify(area)}).querySelector('input'); box.click(); return box.checked; })()`);
    check(await tick('Sterilization', 'Sterilization and compliance'), 'the area could not be ticked');
    check(await tick('Front desk', 'Stock and suppliers'), 'the Front desk area could not be ticked');
    await b.clickText('Save roles');
    await eventually(async () => (await api('/api/access')).roles.some((r) => r.name === 'Sterilization' && r.perms.join() === 'compliance'), 'the new role was not saved');
    check((await api('/api/access')).roles.find((r) => r.id === 'front_desk').perms.includes('stock'), 'the Front desk change was not saved');
    // the new person gets the role from the staff list
    await pressOn('openStaffLoginModal()');
    await b.clickText('Add staff member');
    await b.type('#staff-form-name', 'Steri Flow');
    check(await b.evaluate(`[...document.getElementById('staff-form-level').options].some(o => o.text === 'Sterilization')`), 'the staff form does not offer the new role');
    await b.evaluate(`(() => { const s = document.getElementById('staff-form-level'); s.value = [...s.options].find(o => o.text === 'Sterilization').value; })()`);
    await b.type('#staff-form-login-password', 'steri-pass-123');
    await b.clickText('Save staff member');
    await eventually(async () => (await text('#staff-list-body')).includes('Sterilization'), 'the staff list does not show the role');
    // a role someone has cannot be removed
    const roles = (await api('/api/access')).roles.filter((r) => r.name !== 'Sterilization');
    check((await anon('/api/access/roles', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roles }) })) === 400, 'a role still given to someone was removed');
    // signed in as Steri Flow: Compliance yes; Clients, Calendar, Stock, Money, Settings no, and the server agrees
    await b.evaluate('signOutOfStudio()');
    await eventually(async () => b.evaluate(`!!document.getElementById('login-who')`), 'the sign-in page is not shown');
    await eventually(async () => b.evaluate(`[...document.getElementById('login-who').options].some(o => o.text === 'Steri Flow')`), 'Steri Flow is not on the sign-in page');
    await b.evaluate(`(() => { const s = document.getElementById('login-who'); s.value = [...s.options].find(o => o.text === 'Steri Flow').value; })()`);
    await b.type('#login-password', 'steri-pass-123');
    await b.clickText('Sign in');
    await eventually(async () => b.evaluate(`!!document.getElementById('nav-dest-dashboard')`), 'Steri Flow could not sign in');
    await eventually(async () => b.evaluate(`!!document.getElementById('nav-dest-compliance').offsetParent`), 'the role does not see Compliance');
    for (const dest of ['clients', 'calendar', 'inventory', 'finance', 'settings']) {
      check(!(await b.evaluate(`!!document.getElementById('nav-dest-${dest}').offsetParent`)), `the role still sees ${dest}`);
    }
    await b.evaluate(`navigateToDestination('clients')`);
    check(!(await b.evaluate(`document.getElementById('dest-clients').offsetParent`)), 'a shortcut still opens a screen the role does not have');
    check((await anon('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Not Allowed' }) })) === 403, 'the role can add a client');
    check((await anon('/api/inventory', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Not Allowed' }) })) === 403, 'the role can change the stock');
    check((await anon('/api/financial')) === 403, 'the role can read the money reports');
    const logged = await anon('/api/compliance/autoclave-logs', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoclave_id: 'Flow Autoclave', station: 'Flow Room', cycle_number: 7, temperature_c: 134, pressure_bar: 2.1, duration_minutes: 18, spore_test_result: 'PASS', technician: 'Steri Flow' }) });
    check(logged >= 200 && logged < 300, 'the role cannot record a sterilization cycle: ' + logged);
  } finally {
    // back to a studio without logins, roles or a password, for the flows after this one
    await b.goto(url);
    await b.evaluate(`fetch('/api/access/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'studio-test-password' }) })`).catch(() => {});
    for (const p of await b.evaluate(`fetch('/api/staff').then(r => r.json())`).catch(() => [])) {
      await b.evaluate(`fetch('/api/access/staff-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ staff_id: ${p.id}, remove: true }) })`).catch(() => {});
    }
    await b.evaluate(`fetch('/api/access/roles', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roles: [{ id: 'front_desk', perms: ['clients'] }, { id: 'staff', perms: ['clients', 'stock', 'compliance', 'rota', 'forms'] }] }) })`).catch(() => {});
    await b.evaluate(`fetch('/api/access/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current: 'studio-test-password', next: '' }) })`).catch(() => {});
  }
});

await flow('A Staff login cannot reach Finance: not in the second after a reload, not by switching to the administrator', async () => {
  // Henry, 2026-10-19: Maya (Staff) chose the administrator in Switch Staff User, clicked Finance while it
  // still showed, read the money records and recorded $150
  const call = (p, init) => b.evaluate(`fetch(${JSON.stringify(p)}, ${JSON.stringify(init || {})}).then(r => r.status)`);
  const post = (p, body) => call(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  await b.goto(url);
  check((await post('/api/access/password', { next: 'studio-test-password' })) === 200, 'the studio password could not be set');
  const team = await api('/api/staff');
  const maya = team[0], boss = team[1];
  try {
    check((await post('/api/access/staff-login', { staff_id: maya.id, level: 'staff', password: 'maya-pass-123' })) === 200, 'Maya was not given a Staff login');
    check((await post('/api/access/staff-login', { staff_id: boss.id, level: 'admin', password: 'boss-pass-123' })) === 200, 'the administrator login was not made');
    await post('/api/access/logout', {});
    check((await post('/api/access/login', { staff_id: maya.id, password: 'maya-pass-123' })) === 200, 'Maya could not sign in');
    // the server: the ledger and its exports are money reports too (they were open to every login)
    for (const p of ['/api/financial', '/api/accounting/export/quickbooks', '/api/accounting/export/sage']) {
      check((await call(p)) === 403, `Staff can read ${p}`);
    }
    // the screen: from the first paint, no Finance to click before the role is known, and no way in after
    // the page loaded before Maya signed in still thinks it is the administrator's: wait for the new one
    await b.evaluate('(() => { window.__beforeReload = true; location.reload(); })()');
    let early = null;
    for (let i = 0; i < 400 && early === null; i++) {
      early = await b.evaluate(`(() => { const el = document.getElementById('nav-dest-finance'); if (!el || window.__beforeReload) return null; navigateToDestination('finance'); return { menu: !!el.offsetParent, screen: !!document.getElementById('dest-finance').offsetParent }; })()`).catch(() => null);
    }
    check(early && !early.menu, 'Finance shows in the menu before the role is known');
    check(early && !early.screen, 'Finance opens before the role is known');
    await eventually(async () => b.evaluate(`document.body.dataset.level === 'staff'`), 'the role never loaded');
    await b.evaluate(`navigateToDestination('finance')`);
    check(!(await b.evaluate(`!!document.getElementById('dest-finance').offsetParent`)), 'Finance opens for Staff');
    // Switch Staff User: no choosing the administrator without their password; Sign out instead
    await pressOn('openStaffLoginModal()');
    await eventually(async () => (await text('#staff-list-body')).includes(boss.name), 'the staff list is empty');
    check(!(await b.evaluate(`[...document.querySelectorAll('#staff-list-body button')].some(x => ['Select', 'Edit', 'Remove'].includes(x.innerText.trim()))`)), 'Staff can still Select, Edit or Remove a person');
    check(!(await b.evaluate(`!!document.getElementById('staff-add-btn').offsetParent`)), 'Staff can still add a person');
    await b.evaluate(`selectActiveStaff(${boss.id})`);
    check((await text('#topbar-user-name')).includes(maya.name), 'the top bar names someone other than the person signed in: ' + await text('#topbar-user-name'));
    check(await b.evaluate(`!!document.getElementById('staff-signout-btn').offsetParent`), 'there is no Sign out for Staff');
    await b.clickText('Sign out', '#staff-login-modal-overlay');
    await eventually(async () => b.evaluate(`!!document.getElementById('login-who')`), 'Sign out did not bring back the sign-in page');
  } finally {
    await b.goto(url);
    await post('/api/access/login', { password: 'studio-test-password' }).catch(() => {});
    for (const p of [maya, boss]) await post('/api/access/staff-login', { staff_id: p.id, remove: true }).catch(() => {});
    await post('/api/access/password', { current: 'studio-test-password', next: '' }).catch(() => {});
  }
});

await flow('First start: the CRM asks for a studio password before anything loads', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 7);
  try {
    check((await fetch(fresh.url + 'api/clients').then((r) => r.status)) === 401, 'a new studio answers data requests before the first-start choice');
    await b.goto(fresh.url);
    // the page may still be loading (a slow Mac on GitHub read it before it had a body): wait, as a person would
    const says = (t) => `!!document.body && document.body.innerText.includes('${t}')`;
    await eventually(async () => b.evaluate(says('Welcome to Studio CRM')), 'a new studio does not ask for a password');
    // the page speaks the language this device chose in the CRM
    await b.evaluate(`(() => { localStorage.setItem('studio_crm_lang', 'de'); location.reload(); })()`);
    await eventually(async () => b.evaluate(says('Willkommen bei Studio CRM')), 'the first-start page ignores the chosen language');
    await b.evaluate(`(() => { localStorage.setItem('studio_crm_lang', 'en'); location.reload(); })()`);
    await eventually(async () => b.evaluate(says('Welcome to Studio CRM')), 'the first-start page did not go back to English');
    await b.type('#setup-password', 'first-start-pass');
    await b.type('#setup-again', 'not-the-same-pass');
    await b.clickText('Create password and open the CRM');
    await eventually(async () => (await text('#error')).includes('not the same'), 'two different passwords were accepted');
    await b.type('#setup-again', 'first-start-pass');
    await b.clickText('Create password and open the CRM');
    await eventually(async () => b.evaluate(`!!document.getElementById('nav-dest-settings')`), 'creating the password did not open the CRM');
    check((await fetch(fresh.url + 'api/clients').then((r) => r.status)) === 401, 'the new password does not protect the data');
  } finally { await fresh.stop(); }
});

// A client on the kiosk page: types in every box, picks in every list and choice, ticks every box, adds a photo.
const CLIENT_FILLS_PAGE = `(async () => { const m = document.getElementById('tablet-kiosk-modal');
  const ev = (el) => { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  for (const el of m.querySelectorAll('input, textarea, select')) {
    if (el.type === 'file') {
      const c = document.createElement('canvas'); c.width = c.height = 8; c.getContext('2d').fillRect(0, 0, 8, 8);
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const dt = new DataTransfer(); dt.items.add(new File([blob], 'arm.png', { type: 'image/png' })); el.files = dt.files; ev(el); continue;
    }
    if (!el.offsetParent || el.closest('.birth-date-lists')) continue;   // the date box behind the lists gets 1990: the first year in the list is a baby
    if (el.type === 'checkbox') { if (!el.checked) el.click(); }
    else if (el.type === 'radio') { if (!m.querySelector('input[type=radio][name="' + el.name + '"]:checked')) el.click(); }
    else if (el.tagName === 'SELECT') { if (el.options.length > 1) { el.selectedIndex = 1; ev(el); } }
    else if (el.type === 'date') { el.value = '1990-05-04'; ev(el); }
    else if (el.type === 'email') { el.value = 'client@example.com'; ev(el); }
    else if (el.type === 'tel') { el.value = '555-0101'; ev(el); }
    else { el.value = 'Typed ' + (el.name || el.id); ev(el); }
  } })()`;

await flow('Kiosk tablet: signs in with its own password, receives a form from the desk, the signed form lands on the client', async () => {
  // Henry, 2026-10-15: a tablet on a stand waits; the desk sends a form; the client signs; it returns to waiting
  const k = await launchBrowser();          // the tablet: a second device with its own sign-in
  try {
    await b.clickText('Team');
    await b.type('#access-next', 'studio-test-password');
    await b.clickText('Set password');
    await eventually(async () => (await text('#access-status')).startsWith('A password is set'), 'the studio password was not saved');
    await b.clickText('Settings');   // the kiosk password is in Settings, Tablets (1.0.65)
    await eventually(async () => b.evaluate(`getComputedStyle(document.getElementById('kiosk-access-form')).display !== 'none'`), 'the kiosk password field is not shown');
    await b.type('#kiosk-access-next', 'kiosk-pass-1');
    await b.clickText('Set kiosk password');
    await eventually(async () => (await api('/api/access')).kioskPasswordSet, 'the kiosk password was not saved');
    check((await text('#kiosk-address')).endsWith('/kiosk'), 'Settings does not say which address to open on the tablet');
    // Settings may be open on the server itself (localhost): the address shown must be one a tablet can reach
    if ((await api('/api/kiosk/addresses')).http.length) await eventually(async () => !/localhost|127\.0\.0\.1/.test(await text('#kiosk-address')), async () => 'Settings shows a tablet an address it cannot reach: ' + await text('#kiosk-address'));

    await k.tablet();
    await k.goto(url + 'kiosk');
    await eventually(async () => k.evaluate(`document.getElementById('login').classList.contains('on')`), 'the kiosk page does not ask for the kiosk password');
    await k.type('#login-password', 'studio-test-password');
    await k.clickText('Sign in');
    await eventually(async () => (await k.evaluate(`document.getElementById('login-error').innerText`)) === 'Wrong password', 'the studio password was accepted as the kiosk password');
    await k.type('#login-password', 'kiosk-pass-1');
    await k.type('#login-name', 'Front Stand');
    await k.clickText('Sign in');
    await eventually(async () => k.evaluate(`document.getElementById('idle').classList.contains('on')`), 'the signed-in kiosk does not show the waiting screen');
    // a kiosk reaches nothing of the CRM
    check((await k.evaluate(`fetch('/api/clients').then(r => r.status)`)) === 403, 'a kiosk tablet can read the client list');
    check((await k.evaluate(`fetch('/api/kiosk/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(r => r.status)`)) === 403, 'a kiosk tablet can send forms');
    check((await k.evaluate(`fetch('/').then(r => r.url)`)).endsWith('/kiosk'), 'a kiosk tablet can open the CRM page');
    await eventually(async () => (await api('/api/kiosk/devices')).some((d) => d.kiosk === 'Front Stand' && d.online), 'the desk does not see the kiosk', 8);

    // the desk: a new client, the consent form, Send to kiosk
    const made = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Stand Client', email: 'stand@example.com' }) }).then(r => r.json())`);
    await b.goto(url);
    await b.clickText('Clients');
    await press('.client-directory-row', 'Stand Client', 'Sign Waiver');
    const f = b.frame('#form-builder-frame');
    for (let i = 0; i < 80 && !(await f.evaluate('!!(window.__ct && window.FormBuilderApp && window.FormBuilderApp.currentForm && document.getElementById("btn-preview"))').catch(() => false)); i++) await sleep(250);
    await sleep(800);
    await f.clickText('Preview Form');
    await eventually(async () => f.evaluate(`!!document.getElementById('crm-send-kiosk-btn')`), 'there is no Send to kiosk button');
    await f.clickText('Send to kiosk');
    await eventually(async () => (await api('/api/kiosk/devices')).some((d) => d.waiting && d.waiting.clientName === 'Stand Client'), 'the form did not reach the kiosk queue');

    // the tablet: the form opens by itself in kiosk mode; the client fills it in, signs, completes
    const kf = k.frame('#frame');
    await eventually(async () => kf.evaluate(`!!document.getElementById('tablet-kiosk-modal') && getComputedStyle(document.getElementById('tablet-kiosk-modal')).display !== 'none'`).catch(() => false), 'the form did not open on the kiosk', 20);
    check(!(await kf.evaluate(`!!(document.querySelector('.btn-exit-kiosk') || {}).offsetParent`)), 'the client can leave the form on the kiosk');
    // the client fills each page: a page with a required question left empty does not let the client on
    const fillPage = () => kf.evaluate(CLIENT_FILLS_PAGE);
    for (let i = 0; i < 12 && !(await kf.evaluate(`window.ActiveFormPreview.currentKioskStep >= window.ActiveFormPreview.getKioskSections().length - 1`)); i++) { await fillPage(); await kf.clickText('Next Step', '#tablet-kiosk-modal'); }
    check(await kf.evaluate(`window.ActiveFormPreview.currentKioskStep >= window.ActiveFormPreview.getKioskSections().length - 1`), 'the sample answers did not get the client to the last page: ' + await kf.evaluate(`(document.getElementById('kiosk-missing-note') || {}).innerText || 'no note'`));
    await fillPage();
    await kf.scribble('#tablet-kiosk-modal canvas.signature-pad-canvas');
    check(!(await kf.evaluate(`document.getElementById('tablet-kiosk-modal').innerText`)).includes('PDF'), 'the kiosk promises the client a PDF it never shows');
    await kf.clickText('Complete', '#tablet-kiosk-modal');
    await eventually(async () => k.evaluate(`document.getElementById('done').classList.contains('on')`), 'the kiosk did not say Thank you', 8);
    const forms = (await api(`/api/clients/${made.id}/profile`)).consent_forms;
    check(forms.length === 1 && forms[0].signed, 'the signed form is not on the client record');
    check(!k.seen.downloads.length, 'the kiosk saved a file on the tablet: ' + k.seen.downloads.join(', '));
    check((await api('/api/activity-logs?limit=20')).some((a) => a.action === 'KIOSK_FORM_SIGNED'), 'the studio is not told the form was completed');
    await eventually(async () => k.evaluate(`document.getElementById('idle').classList.contains('on')`), 'the kiosk did not go back to waiting', 12);

    // the desk takes a form back (the client left): the tablet returns to waiting
    await f.clickText('Send to kiosk');
    await eventually(async () => kf.evaluate(`!!document.getElementById('tablet-kiosk-modal') && getComputedStyle(document.getElementById('tablet-kiosk-modal')).display !== 'none'`).catch(() => false), 'the second form did not open on the kiosk', 20);
    await f.clickText('Send to kiosk');
    await eventually(async () => b.evaluate(`!!document.getElementById('kiosk-chooser')`), 'with a form waiting, the desk is not asked what to do');
    await b.clickText('Take back');
    await eventually(async () => k.evaluate(`document.getElementById('idle').classList.contains('on') && !document.getElementById('frame').classList.contains('on')`), 'the kiosk kept a form the desk took back', 10);
    check(!(await b.evaluate(`!!document.getElementById('kiosk-chooser')`)), 'the kiosk chooser stayed open after Take back');

    // a form waiting on another tablet stays hidden from this one, whatever name this tablet asks with
    const other = await b.evaluate(`fetch('/api/kiosk/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: ${made.id}, kiosk: 'Back Stand', formName: 'Other form', schema: { sections: [] } }) }).then(r => r.json())`);
    const peek = await k.evaluate(`fetch('/api/kiosk/next?kiosk=Back%20Stand').then(r => r.json())`);
    check(peek.kiosk === 'Front Stand' && !peek.item, 'a kiosk can read the form waiting on another tablet: ' + JSON.stringify(peek).slice(0, 120));
    check((await k.evaluate(`fetch('/api/kiosk/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kiosk: 'Back Stand', id: ${Number(other.id)}, responses: {} }) }).then(r => r.status)`)) === 409, 'a kiosk can complete the form waiting on another tablet');
    check((await api('/api/kiosk/devices')).some((d) => d.kiosk === 'Back Stand' && d.waiting), 'the other tablet lost its form');

    // the CRM restarts (an update, a power cut): the tablet stays signed in and the waiting form is still there
    await restart();
    await b.goto(url);
    await b.evaluate(`fetch('/api/access/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'studio-test-password' }) })`);
    check((await api('/api/kiosk/devices')).some((d) => d.kiosk === 'Back Stand' && d.waiting && d.waiting.clientName === 'Stand Client'), 'a restart dropped the form waiting on a tablet');
    const after = await k.evaluate(`fetch('/api/kiosk/next?kiosk=Back%20Stand').then(r => r.status + ' ' + r.headers.get('content-type'))`);
    check(after.startsWith('200'), 'after a restart the tablet is signed out: ' + after);
    check((await k.evaluate(`fetch('/api/kiosk/next').then(r => r.json())`)).kiosk === 'Front Stand', 'after a restart the tablet lost its own name');
    await sleep(4000);
    check(await k.evaluate(`document.getElementById('idle').classList.contains('on') && !document.getElementById('login').classList.contains('on')`), 'after a restart the tablet asks for the kiosk password again');
    await b.evaluate(`fetch('/api/kiosk/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kiosk: 'Back Stand' }) })`);
    check(!k.seen.errors.length, 'script error on the kiosk: ' + k.seen.errors[0]);
  } finally {
    await k.close().catch(() => {});
    await b.goto(url);
    await b.evaluate(`fetch('/api/access/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'studio-test-password' }) })`).catch(() => {});
    await b.evaluate(`fetch('/api/access/kiosk-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: '' }) })`).catch(() => {});
    await b.evaluate(`fetch('/api/access/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current: 'studio-test-password', next: '' }) })`).catch(() => {});
  }
});

await flow('Kiosk: every kind of answer the client gives (medical boxes, yes/no, photo, signature) is kept, shown and printed', async () => {
  // Henry, 2026-10-17: medical answers missing, a photo shown as [object Object], required questions skipped,
  // the client's medical overview left empty, no PDF of the completed form
  const k = await launchBrowser();
  try {
    // this tablet, not one an earlier flow left in the list
    const before = (await api('/api/kiosk/devices')).map((d) => d.kiosk);
    await k.tablet();
    await k.goto(url + 'kiosk');
    await eventually(async () => k.evaluate(`document.getElementById('login').classList.contains('on') || document.getElementById('idle').classList.contains('on')`), 'the kiosk page did not open', 10);
    await k.goto(url + 'kiosk?name=Side%20Stand');   // the kiosk page takes its name from ?name=
    if (await k.evaluate(`document.getElementById('login').classList.contains('on')`)) { await k.type('#login-name', 'Side Stand'); await k.clickText('Sign in'); }
    await eventually(async () => k.evaluate(`document.getElementById('idle').classList.contains('on')`), 'the kiosk does not wait for a form', 10);
    const made = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Every Answer' }) }).then(r => r.json())`);
    // the Medical History form, with a photo question added, as the desk would build it
    await b.goto(url + 'tools/form-builder/index.html');
    await eventually(async () => b.evaluate(`!!(window.FormTemplates && window.FormBuilderApp)`), 'the form builder did not load', 60);   // a slow Windows runner took longer than 20 tries
    const schema = await b.evaluate(`(() => { const f = JSON.parse(JSON.stringify(window.FormTemplates.formTemplates.medical_history_intake));
      f.sections.find((s) => s.id === 'client_identity').fields.push({ id: 'reference_photo', type: 'photo_id', label: 'Reference photo' }); return f; })()`);
    await b.goto(url);
    let device;
    await eventually(async () => { device = (await api('/api/kiosk/devices')).find((d) => d.online && d.kiosk === 'Side Stand'); return !!device; }, 'the desk does not see this tablet: ' + before.join(', '), 10);
    check(device, 'the desk does not see the kiosk');
    await b.evaluate(`fetch('/api/kiosk/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: ${made.id}, kiosk: ${JSON.stringify(device && device.kiosk)}, formName: ${JSON.stringify(schema.name)}, schema: ${JSON.stringify(schema)} }) })`);
    const kf = k.frame('#frame');
    await eventually(async () => kf.evaluate(`!!document.getElementById('tablet-kiosk-modal') && getComputedStyle(document.getElementById('tablet-kiosk-modal')).display !== 'none'`).catch(() => false), 'the form did not open on the kiosk', 20);
    // page 1 is the studio's own details: no "required" stars the client would read as skipped questions
    check(await kf.evaluate(`/^studio_/.test(window.ActiveFormPreview.getKioskSections()[0].id) && !document.querySelector('#tablet-kiosk-modal .required-star')`), 'the studio page on the kiosk shows required stars');
    // an update while the client fills the form in: the tablet does not reload the form away
    await k.evaluate(`(window.kioskVersion = '0.0.0', window.__stillHere = true)`);
    await sleep(4000);
    check(await k.evaluate(`window.__stillHere === true`), 'an update reloaded the tablet with a client form open');

    // a required question left empty keeps the client on the page
    const page = () => kf.evaluate(`window.ActiveFormPreview.currentKioskStep`);
    const last = await kf.evaluate(`window.ActiveFormPreview.getKioskSections().length - 1`);
    let step = 0, stopped = false;
    // on every page, as a client: type in every box, pick in every list and choice, tick every box, add the photo
    for (let i = 0; i <= last + 2 && step < last; i++) {
      // the studio's own page is not the client's to fill (its practitioner box is empty until the studio fills it)
      if (!stopped && !(await kf.evaluate(`/^studio_/.test((window.ActiveFormPreview.getKioskSections()[window.ActiveFormPreview.currentKioskStep] || {}).id || '')`)) && await kf.evaluate(`[...document.querySelectorAll('#tablet-kiosk-modal input[data-required="true"], #tablet-kiosk-modal textarea[data-required="true"]')].some((el) => el.offsetParent && ['text', 'email', 'tel', 'textarea'].includes(el.type) && !el.value)`)) {
        await kf.clickText('Next Step', '#tablet-kiosk-modal');
        check((await page()) === step && /Please complete/.test(await kf.evaluate(`document.getElementById('tablet-kiosk-modal').innerText`)), 'the kiosk moved on with a required question empty');
        stopped = true;
      }
      await kf.evaluate(CLIENT_FILLS_PAGE);
      await sleep(300);
      await kf.clickText('Next Step', '#tablet-kiosk-modal');
      step = await page();
    }
    check(stopped, 'the form had no required question to test');
    check(step === last, 'the client could not reach the last page');
    await kf.evaluate(CLIENT_FILLS_PAGE);
    await kf.scribble('#tablet-kiosk-modal canvas.signature-pad-canvas');
    await kf.clickText('Complete', '#tablet-kiosk-modal');
    await eventually(async () => k.evaluate(`document.getElementById('done').classList.contains('on')`), 'the kiosk did not save the form: ' + await kf.evaluate(`(document.getElementById('kiosk-missing-note') || {}).innerText || ''`).catch(() => ''), 8);

    // everything the client gave is saved
    const listed = (await api(`/api/clients/${made.id}/profile`)).consent_forms[0];
    check(listed && listed.signed, 'the form is not saved as signed');
    const form = await api('/api/consent-forms/' + listed.id);
    const r = form.responses;
    check(Array.isArray(r.conditions) && r.conditions.length && Array.isArray(r.allergies) && r.allergies.length, 'the medical boxes were lost: ' + JSON.stringify(Object.keys(r)));
    check(r.blood_thinners && r.full_name === 'Typed full_name', 'the yes/no or typed answers were lost');
    // the physician box only shows when clearance is needed; either way it never gets today's date put in it
    check(!/^\d{4}-\d{2}-\d{2}$/.test(String(r.doctor_details || '')), "today's date was put in the physician name box: " + r.doctor_details);
    check(Array.isArray(r.reference_photo) && /^data:image/.test((r.reference_photo[0] || {}).dataUrl || ''), 'the photo was not saved');
    const med = form.schema.sections.find((s) => s.type === 'medical_section');
    check(med && med.fields && med.fields.some((f) => f.id === 'conditions'), 'the medical questions were not saved with the form');

    // the client's record shows what the client declared
    const client = (await api(`/api/clients/${made.id}/profile`)).client;
    check(String(client.allergies).includes(r.allergies[0]) && String(client.medical_history).includes(r.conditions[0]), 'the medical overview did not get the declared allergies and conditions');

    // View answers shows the medical answers, the photo as a picture, nothing as [object Object]
    await b.evaluate(`openClientProfileModal(${made.id})`);
    await sleep(1200);
    await b.evaluate(`switchClientProfileTab('waivers')`);
    await b.evaluate(`viewClientConsentForm(${listed.id})`);
    await eventually(async () => (await text('#client-profile-modal-body')).includes(r.conditions[0]), 'View answers does not show the medical conditions');
    const shown = await text('#client-profile-modal-body');
    check(!shown.includes('[object Object]'), 'View answers shows [object Object]');
    check(await b.evaluate(`!!document.querySelector('#client-profile-modal-body img[alt="arm.png"]')`), 'View answers does not show the photo');
    // the laid-out PDF of the completed form
    b.reset();
    await pressOn(`downloadConsentFormPDF(${listed.id})`);
    await eventually(async () => b.seen.downloads.some((d) => d.endsWith('.pdf')), 'the PDF of the completed form was not made', 25);
    await b.evaluate(`closeClientProfileModal()`);
    // ...and once it waits again, it reloads itself onto the new version (it was told 0.0.0 above)
    await eventually(async () => k.evaluate(`document.getElementById('idle').classList.contains('on') && window.__stillHere === undefined`).catch(() => false), 'after an update the waiting tablet kept the old pages', 20);
    check(!k.seen.errors.length, 'script error on the kiosk: ' + k.seen.errors[0]);
  } finally {
    await k.close().catch(() => {});
  }
});

// 1.0.54: the technical names Patrick replaced (round 2 of audit D3, "names approved" 2026-12-13) stay gone, in
// the page text and in the tooltips, and the dashboard warning reads as a sentence.
await flow('Plain names: no technical name of round 2 is left on the screens', async () => {
  await b.goto(url);
  const OLD = ["STUDIO OPERATIONS DASHBOARD", "Studio Operations", "Practitioner Performance & Station Analytics", "Live Metrics", "Open Audit (Alt+O)", "Compliance auto-check active", "Real-time feed of client check-ins, payments, autoclaves & stock audits.", "Procurement Health & Supplier Analytics", "Total Operations Logged", "Command Palette", "Command Palette & Search (Cmd+K / Alt+D)", "Live Studio Feed", "Instant studio activity stream", "View Full Feed & Log Custom Action", "Focus Search Feed", "Healing Pipeline", "Post-Procedure Healing & Aftercare Milestone Pipeline", "Dispatch Aftercare Email", "Dispatch Guide", "Save & Schedule Automated Email", "Duration Analytics", "Sterile Lot Audit", "Audit Lot Expirations", "Artist Station & Chair Capacity Heatmap Matrix", "Deposit & Split-Payment Installment Ledger", "Autoclave Sterilization Compliance Inspection Vault", "Log Closing Audit", "CSV Data Import & Remote Auto-Sync", "Manual CSV Paste", "Remote CSV Auto-Sync", "Background Remote CSV Sync Engine", "Total Sync Runs:", "Batch Import Audit Log", "Open CSV Import / Auto-Sync", "Open Automated Appointment Scheduler", "IMMEDIATE COMPLIANCE RISK:", "UPCOMING EXPIRATIONS:", "Queue Maintenance:", "Retrying Log Sync...", "Sync Failed:", "Sync Collision:", "Bulk Sync Complete!"];
  const seen = await b.evaluate(`(() => { const c = document.body.cloneNode(true); c.querySelectorAll('script,style').forEach((e) => e.remove());
    return c.textContent.replace(/\\s+/g, ' ') + ' ' + [...document.querySelectorAll('[title]')].map((e) => e.title).join(' '); })()`);
  const left = OLD.filter((w) => seen.includes(w));
  check(!left.length, 'technical names left: ' + left.join(', '));
  check(['Studio overview', 'Healing follow-ups', 'Session lengths', 'Check expiry dates (Alt+O)', 'Import clients from a CSV file'].every((w) => seen.includes(w)), 'a new name is missing');
  // earlier flows may have used up the expired demo stock: then it says there is none, also in plain words
  await eventually(async () => /^\s*(Expired: \d+ sterile items? (is|are) past (its|their) expiry date\.|Expiring soon: |No expired lots: )/.test((await text('#sterile-widget-alert-msg')) || ''),
    async () => 'the expiry warning does not read as a sentence: ' + await text('#sterile-widget-alert-msg'));
});

// 2026-12-13: on a 768 px tablet (iPad held upright) the closed Live Studio Feed covered the right 318 px of every
// screen: on screens up to 768 px the panel is full width, but closing it only moved it 450 px off the edge.
await flow('Tablet 768 px: the closed activity panel is fully off the screen, and opens fully on it', async () => {
  await b.goto(url);
  const where = () => b.evaluate(`(() => { const r = document.getElementById('activity-drawer').getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), W: innerWidth }; })()`);
  try {
    for (const [w, h] of [[768, 1024], [600, 960]]) {
      await b.viewport(w, h); await sleep(600);
      await eventually(async () => { const p = await where(); return p.left >= p.W; }, async () => `at ${w} px the closed panel shows on the screen: ` + JSON.stringify(await where()));
      await b.evaluate(`toggleActivityDrawer()`);
      await eventually(async () => { const p = await where(); return p.left === 0 && p.right === p.W; }, async () => `at ${w} px the open panel does not fill the screen: ` + JSON.stringify(await where()));
      await b.evaluate(`toggleActivityDrawer()`);
      await eventually(async () => { const p = await where(); return p.left >= p.W; }, async () => `at ${w} px the panel did not close: ` + JSON.stringify(await where()));
    }
    // the appointments table fits its card at 768 px: its Remove button was cut off at the screen edge
    await b.viewport(768, 1024); await b.evaluate(`navigateToDestination('calendar')`);
    const fit = () => b.evaluate(`(() => { const t = document.getElementById('appointments-table').getBoundingClientRect(), c = document.getElementById('appointments-widget').getBoundingClientRect(); return { table: Math.round(t.right), card: Math.round(c.right), rows: document.querySelectorAll('#appointments-table tbody tr').length }; })()`);
    await eventually(async () => { const f = await fit(); return f.rows > 0 && f.table <= f.card; }, async () => 'the appointments table is wider than its card: ' + JSON.stringify(await fit()));
  } finally { await b.desktop(); }
});

// 2026-12-13: switched straight from French, the German menu kept "Conformité" and the Dutch one "Tableau de bord":
// the phrase list of the previous language translated the menu while the new list was still loading.
await flow('Languages: switching straight from one language to another leaves no word of the first one in the menu', async () => {
  await b.goto(url);   // a fresh page: no phrase list loaded yet, as for a studio choosing its language
  const menu = () => b.evaluate(`[...document.querySelectorAll('.nav-item .nav-label')].map((e) => e.textContent.trim()).join(' | ')`);
  try {
    await b.evaluate(`setLanguage('fr')`);
    await eventually(async () => (await menu()).includes('Conformité'), async () => 'the menu is not in French: ' + await menu());
    await b.evaluate(`setLanguage('de')`);
    await eventually(async () => { const m = await menu(); return m.includes('Übersicht') && m.includes('Compliance') && !m.includes('Conformité'); }, async () => 'the German menu keeps French: ' + await menu());
    await b.evaluate(`setLanguage('fr')`);
    await eventually(async () => (await menu()).includes('Tableau de bord'), async () => 'the menu is not in French again: ' + await menu());
    await b.evaluate(`setLanguage('nl')`);
    await eventually(async () => { const m = await menu(); return m.includes('Klanten') && m.includes('Dashboard') && !m.includes('Tableau de bord'); }, async () => 'the Dutch menu keeps French: ' + await menu());
    // 1.0.96: dates followed the browser's language, not the CRM's
    await b.evaluate(`setLanguage('pt')`);
    const label = () => b.evaluate(`document.getElementById('cal-grid-label').textContent`);
    await eventually(async () => / de \p{L}+ de 20\d\d/u.test(await label()), async () => 'the calendar date is not in Portuguese: ' + await label());
    await eventually(async () => (await b.evaluate(`window.i18nPhrases.translate('Message copied. Paste it into: WhatsApp')`)) === 'Mensagem copiada. Cole em: WhatsApp', 'a message ending in a name is not translated');
  } finally {
    await b.evaluate(`setLanguage('en')`);
  }
});

await flow('Thai: the form builder, the consent form on the kiosk and the PDFs show Thai', async () => {
  await b.goto(url);
  await b.evaluate(`setLanguage('th')`);
  try {
    await b.evaluate(`openFormBuilderModal()`);
    const f = b.frame('#form-builder-frame');
    for (let i = 0; i < 80 && !(await f.evaluate('!!(window.__ct && window.FormBuilderApp && window.FormBuilderApp.currentForm && document.getElementById("btn-preview"))').catch(() => false)); i++) await sleep(250);
    await sleep(800);
    const thai = (s) => /[฀-๿]/.test(s);
    check((await f.evaluate(`window.i18n.currentLanguage`)) === 'th', 'the form builder did not follow the CRM to Thai');
    check(thai(await f.evaluate(`document.getElementById('btn-preview').innerText`)), 'the form builder buttons are not in Thai');
    await f.evaluate(`document.getElementById('btn-preview').click()`); await sleep(600);
    await f.evaluate(`document.getElementById('btn-toggle-kiosk').click()`); await sleep(600);
    const kiosk = await f.evaluate(`document.getElementById('tablet-kiosk-modal').innerText`);
    check(thai(kiosk), 'the kiosk is not in Thai: ' + kiosk.slice(0, 120));
    check(thai(await f.evaluate(`window.FormBuilderApp.currentForm.sections.map((s) => s.title).join(' ')`)), 'the consent form itself was not translated to Thai');
    // Helvetica has no Thai letters: a PDF with a Thai name must carry a Thai font
    const pdf = await f.evaluate(`(() => { const d = new window.jspdf.jsPDF(); d.text('ลูกค้า: สมชาย ใจดี', 10, 10); return d.output(); })()`);
    check(pdf.includes('/Sarabun'), 'a PDF with Thai text has no Thai font');
    // the fixed wording of the PDFs follows the language too (it is not on the page, so the page translator never saw it)
    const pdfText = (w, run) => w.evaluate(`(async () => { const J = window.jspdf.jsPDF, seen = [];
      window.jspdf.jsPDF = function (...args) { const d = new J(...args), text = d.text;
        d.text = function (t, ...rest) { seen.push([].concat(t).join(' ')); return text.call(this, t, ...rest); };
        d.save = function () { return this; }; return d; };
      try { await (${run})(); } finally { window.jspdf.jsPDF = J; }
      return seen.join(' | '); })()`);
    const consent = await pdfText(f, `() => window.PDFGenerator.generateFormPDF(window.FormBuilderApp.currentForm, {}, null)`);
    check(consent.includes('การรับรองทางกฎหมาย') && consent.includes('หน้า 1 จาก') && !consent.includes('LEGAL CERTIFICATION'), 'the consent form PDF wording is not in Thai: ' + consent.slice(-200));
    await eventually(async () => (await b.evaluate(`pdfLabel('Signed waiver')`)) !== 'Signed waiver', 'the CRM has no Thai for its PDF labels');
    const receipt = await pdfText(b, `() => generateClientAppointmentReceiptPDF({ id: 1, client_name: 'สมชาย', estimated_price: 100 })`);
    check(receipt.includes('ใบเสร็จการนัดหมาย'), 'the receipt PDF title is not in Thai: ' + receipt.slice(0, 160));
  } finally {
    await b.evaluate(`setLanguage('en')`);
  }
});

await flow('Price matrix: the headers name the studio currency, tattoo style multipliers sit with tattoo', async () => {
  // Henry, 2026-10-27: tattoo styles sat under a "Jewelry" header, and every header said $ USD with CAD chosen
  await b.evaluate(`openVatSettingsModal()`);
  await eventually(async () => shown('vat-settings-modal-overlay'), 'Settings did not open');
  const heads = () => b.evaluate(`[...document.querySelectorAll('[data-studio-currency]')].map((s) => s.parentElement.textContent.replace(/\\s+/g, ' ').trim())`);
  check((await heads()).length === 4, 'the matrix has no currency in its headers');
  await b.evaluate(`(() => { const s = document.getElementById('settings-currency-code'); s.value = 'CAD'; s.dispatchEvent(new Event('change')); })()`);
  const now = await heads();
  check(now.every((h) => h.includes('(CAD)')), 'choosing CAD did not change the matrix headers: ' + now.join(' | '));
  const placed = await b.evaluate(`(() => { const t = document.getElementById('settings-tattoo-pricing-grid'), s = document.getElementById('settings-style-pricing-grid');
    return !!(t.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING) && s.previousElementSibling.textContent.includes('Tattoo Style Multipliers'); })()`);
  check(placed, 'the tattoo style multipliers are not under the tattoo base rates');
  check(!(await b.evaluate(`document.getElementById('vat-settings-modal-overlay').textContent.includes('Jewelry Style')`)), 'a Jewelry header is still over the tattoo styles');
});

await flow('Form builder: a form made from Blank Custom Form is listed under its own name and survives a reload', async () => {
  // Henry, 2026-10-30: it kept the name "Blank Custom Form" in the menu, and the next Blank wiped it
  const open = async () => {
    await b.goto(url);
    await b.evaluate(`openFormBuilderModal()`);
    const f = b.frame('#form-builder-frame');
    for (let i = 0; i < 80 && !(await f.evaluate('!!(window.FormBuilderApp && window.FormBuilderApp.currentForm && document.getElementById("form-name-input"))').catch(() => false)); i++) await sleep(250);
    await sleep(800);
    return f;
  };
  const choose = (f, v) => f.evaluate(`(() => { const s = document.getElementById('template-select'); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('change')); })()`);
  const menu = (f) => f.evaluate(`[...document.getElementById('template-select').options].map((o) => o.value + '=' + o.textContent.trim())`);
  let f = await open();
  await choose(f, 'blank');
  await f.evaluate(`(() => { const i = document.getElementById('form-name-input'); i.value = 'Flow Own Form'; i.dispatchEvent(new Event('change')); })()`);
  await eventually(async () => (await menu(f)).some((o) => o.endsWith('=Flow Own Form (Custom)')), async () => 'the new form is not in the menu under its name: ' + (await menu(f)).slice(-3).join(' | '));
  check((await menu(f)).slice(-1)[0].startsWith('blank='), 'Blank Custom Form is not last in the menu, to start another form');
  await choose(f, 'blank');
  await sleep(1200); // an untouched Blank is not kept
  check(!(await menu(f)).some((o) => o.includes('New custom form')), 'opening Blank without changing anything added an empty form');
  f = await open();
  const own = (await menu(f)).find((o) => o.endsWith('=Flow Own Form (Custom)'));
  check(own, 'after a reload the form is gone from the menu');
  await choose(f, own.split('=')[0]);
  await eventually(async () => (await f.evaluate(`document.getElementById('form-name-input').value`)) === 'Flow Own Form', 'the form did not open after a reload');
  await b.evaluate(`document.getElementById('form-builder-modal').style.display = 'none'`);
});

// 1.0.59: Settings, Email and reminders; the Dashboard's To send today list (a client without email).
await flow('Email and reminders: the settings save without showing the password; a client without email is on To send today until Sent', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 10);
  const set = (id, v) => b.evaluate(`(() => { const e = document.getElementById('${id}'); if (e.type === 'checkbox') e.checked = ${JSON.stringify(v)}; else e.value = ${JSON.stringify(v)}; return true; })()`);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => { location.reload(); return true; })`);
    // the menu works once js/04-navigation.js has loaded (it is near the end of the page)
    await eventually(async () => b.evaluate(`!!document.getElementById('email-settings-card') && typeof navigateToDestination === 'function'`), 'no email card on the page', 15);
    await eventually(async () => b.evaluate(`(() => { document.getElementById('nav-dest-settings').click(); return !!document.getElementById('email-settings-card').offsetParent; })()`), 'the email card is not shown in Settings');
    await set('email-host', 'smtp.example.com'); await set('email-port', '587'); await set('email-user', 'studio@example.com');
    await set('email-password', 'click-secret-9'); await set('email-from-email', 'studio@example.com');
    await set('email-reminder-on', true); await set('email-reminder-n', '48');
    await b.clickText('Save', '#email-settings-card');
    await eventually(async () => (await text('#email-status')).includes('Saved'), 'the settings were not saved: ' + await text('#email-status'));
    const saved = await api('/api/email/settings');
    check(saved.password_set === true && !JSON.stringify(saved).includes('click-secret-9') && saved.reminder.hours === 48, 'the settings came back wrong: ' + JSON.stringify(saved));
    check(await b.evaluate(`document.getElementById('email-password').value === ''`), 'the password is still in the box');
    // a client without email, booked in 5 hours: by hand (the demo studio sends nothing, but the list is shown)
    const c = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Nok Hand', phone: '+66 81 222 3333', language: 'th' }) }).then((r) => r.json())`);
    const staffId = (await api('/api/staff'))[0].id;
    const when = new Date(Date.now() + 5 * 3600e3).toISOString();
    await b.evaluate(`fetch('/api/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: ${c.id}, staff_id: ${staffId}, datetime: '${when}', duration_minutes: 30, service_type: 'Piercing' }) }).then((r) => r.status)`);
    await b.evaluate(`(() => { document.getElementById('nav-dest-dashboard').click(); window.loadToSendToday(); return true; })()`);
    await eventually(async () => (await text('#to-send-today')).includes('Nok Hand'), 'the client without email is not on To send today');
    check(await b.evaluate(`!!document.querySelector('#to-send-today a[href^="https://wa.me/66812223333"]')`), 'no WhatsApp link with the number');
    await b.clickText('Sent', '#to-send-today');
    await eventually(async () => !(await text('#to-send-today')).includes('Nok Hand'), 'Sent did not take it off the list');
  } finally { await fresh.stop(); }
});

// 1.0.87 (Henry): the balance reminder, switched on in Settings; a client who owes and has no email is on To send today.
await flow('Balance reminder (Henry, 1.0.87): switched on in Settings, the client who still owes is on To send today with the amount', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 39);
  const post = (p, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => { location.reload(); return true; })`);
    await eventually(async () => b.evaluate(`!!document.getElementById('email-settings-card') && typeof navigateToDestination === 'function'`), 'no email card on the page', 15);
    await eventually(async () => b.evaluate(`(() => { document.getElementById('nav-dest-settings').click(); return !!document.getElementById('email-balance-on').offsetParent; })()`), 'no Balance reminder switch in Settings');
    await b.evaluate(`(() => { document.getElementById('email-balance-on').checked = true; document.getElementById('email-balance-n').value = '5'; return true; })()`);
    await b.clickText('Save', '#email-settings-card');
    await eventually(async () => (await text('#email-status')).includes('Saved'), 'the settings were not saved: ' + await text('#email-status'));
    const saved = await api('/api/email/settings');
    check(saved.balance && saved.balance.on === true && saved.balance.days === 5, 'the balance setting came back wrong: ' + JSON.stringify(saved.balance));
    // a visit last week: 90, 40 paid, the rest due yesterday
    const c = await post('/api/clients', { name: 'Owes Hand', phone: '+66 81 444 5555' });
    const a = await post('/api/appointments', { client_id: c.id, client_name: 'Owes Hand', datetime: new Date(Date.now() - 7 * 864e5).toISOString(), service_type: 'Tattoo', estimated_price: 90 });
    const y = new Date(Date.now() - 864e5); const ymd = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
    await post('/api/financial', { client_id: c.id, amount: 40, method: 'Cash', appointment_id: a.id, balance_due: ymd });
    await b.evaluate(`(() => { document.getElementById('nav-dest-dashboard').click(); window.loadToSendToday(); return true; })()`);
    await eventually(async () => /Owes Hand[\s\S]*Balance reminder/.test(await text('#to-send-today')), 'the client who owes is not on To send today: ' + await text('#to-send-today'));
    check(await b.evaluate(`decodeURIComponent(document.querySelector('#to-send-today a[href^="https://wa.me/66814445555"]').href).includes('50')`), 'the WhatsApp text does not say 50 is still to be paid');
    await b.clickText('Sent', '#to-send-today');
    await eventually(async () => !(await text('#to-send-today')).includes('Owes Hand'), 'Sent did not take it off the list');
    // paid: no more reminders
    await post('/api/financial', { client_id: c.id, amount: 50, method: 'Cash', appointment_id: a.id });
    const items = await api('/api/client-messages/today');
    check(!items.some((m) => m.client_name === 'Owes Hand'), 'a reminder is still due after the client paid');
  } finally { await fresh.stop(); }
});

// 1.0.60: the Calendar grid (a column per artist, a click on a free time books it) and Today (the next step, one button).
await flow('Calendar grid and Today: a booking shows in its artist column; a free time opens the form filled in; Arrived moves Today to the form', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 11);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    const c = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Grid Person' }) }).then((r) => r.json())`);
    const artist = (await api('/api/staff')).find((p) => p.role !== 'manager');
    const when = await b.evaluate(`(() => { const d = new Date(); d.setHours(10, 0, 0, 0); return d.toISOString(); })()`);
    const booked = await b.evaluate(`fetch('/api/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: ${c.id}, staff_id: ${artist.id}, datetime: '${when}', duration_minutes: 60, service_type: 'Tattoo', force: true }) }).then((r) => r.json())`);
    await reloadPage();
    // Today, on the Dashboard
    await eventually(async () => (await text('#today-list')).includes('Grid Person'), 'the booking is not in Today');
    const row = `[data-today-row="${booked.id}"]`;
    check((await text(row)).includes('Arrived'), 'the first step is not Arrived: ' + await text(row));
    await b.evaluate(`(document.querySelector('${row} [data-today]').click(), true)`);
    await eventually(async () => (await text(row)).includes('Sign the form'), 'after Arrived the next step is not the form: ' + await text(row));
    check((await api('/api/appointments')).find((a) => a.id === booked.id).arrived_at, 'the arrival was not saved');
    // 1.0.79 (Henry): Sign the form opens the form for this client, not the profile; a signed waiver moves Today on
    await b.evaluate(`(document.querySelector('${row} [data-today]').click(), true)`);
    await eventually(async () => b.evaluate(`document.getElementById('form-builder-modal').style.display === 'block' && document.getElementById('form-builder-client').textContent.includes('Grid Person')`), async () => 'Sign the form did not open the consent form for the client: ' + await text('#form-builder-client'));
    await b.evaluate(`fetch('/api/waivers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: ${c.id}, client_name: 'Grid Person', signature: 'data:image/png;base64,iVBORw0KGgo=', age_verified: true }) }).then(() => window.closeFormBuilderModal())`);
    await eventually(async () => !(await text(row)).includes('Sign the form'), 'after a signed waiver Today still asks for the form: ' + await text(row));
    // the Calendar, day view, a column per artist
    await eventually(async () => b.evaluate(`(() => { document.getElementById('nav-dest-calendar').click(); document.querySelector('[data-cal-view=day]').click(); return !!document.querySelector('#cal-grid [data-appt="${booked.id}"]'); })()`), 'the booking is not on the grid');
    const col = await b.evaluate(`document.querySelector('#cal-grid [data-appt="${booked.id}"]').parentElement.dataset.calCol`);
    // 1.0.98: a block is as tall as its session is long (the general button style made them all one line)
    const tall = await b.evaluate(`(() => { const e = document.querySelector('#cal-grid [data-appt="${booked.id}"]'); return [e.getBoundingClientRect().height, parseFloat(e.style.height)].join(); })()`);
    check(Math.abs(tall.split(',')[0] - tall.split(',')[1]) < 1, 'the calendar block is not as long as the session: ' + tall);
    const title = await b.evaluate(`document.getElementById('cal-grid')._cols[${col}].title`);
    check(title === artist.name, 'the booking is in the column of ' + title + ', not ' + artist.name);
    // a click on 14:00 in that column: the form opens with today, 14:00 and the artist
    await b.evaluate(`(() => { const el = document.querySelector('#cal-grid [data-cal-col="${col}"]'), r = el.getBoundingClientRect(), g = document.getElementById('cal-grid');
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + 5, clientY: r.top + (14 - g._from) * 48 + 5 })); return true; })()`);
    await eventually(async () => b.evaluate(`document.getElementById('new-appointment-modal-overlay').style.display !== 'none'`), 'the booking form did not open');
    const form = await b.evaluate(`({ date: document.getElementById('new-appt-date').value, time: document.getElementById('new-appt-time').value, artist: document.getElementById('new-appt-artist').value })`);
    const today = await b.evaluate(`new Date().toLocaleDateString('en-CA')`);
    check(form.date === today && form.time === '14:00' && form.artist === artist.name, 'the form is not filled in: ' + JSON.stringify(form));
    // the List view is still there
    await b.evaluate(`(window.forceHideModal('new-appointment-modal-overlay'), document.querySelector('[data-cal-view=list]').click(), true)`);
    check(await b.evaluate(`!!document.getElementById('appointments-widget').offsetParent && !document.getElementById('cal-grid').offsetParent`), 'List does not show the list');
    await b.evaluate(`(document.querySelector('[data-cal-view=day]').click(), true)`);
  } finally { await fresh.stop(); }
});

// 1.0.61: the visit (lots used, from Today) and the recall (Inventory).
await flow('Lots: Record lots used from Today takes the lot out of stock; Recall in Inventory lists the client', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 12);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    const c = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Lot Person', phone: '+66 81 444 5555' }) }).then((r) => r.json())`);
    const artist = (await api('/api/staff')).find((p) => p.role !== 'manager');
    const when = await b.evaluate(`(() => { const d = new Date(); d.setHours(9, 0, 0, 0); return d.toISOString(); })()`);
    const booked = await b.evaluate(`fetch('/api/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: ${c.id}, staff_id: ${artist.id}, datetime: '${when}', duration_minutes: 60, service_type: 'Piercing', force: true }) }).then((r) => r.json())`);
    // arrived and a signed form, so that lots are next
    await b.evaluate(`fetch('/api/appointments/${booked.id}/arrived', { method: 'POST' }).then(() => true)`);
    await b.evaluate(`fetch('/api/clients/${c.id}/consent-forms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ formName: 'Piercing consent', schema: { fields: [] }, responses: { sig: 'data:image/png;base64,iVBORw0KGgo=' } }) }).then((r) => r.status)`);
    await reloadPage();
    const row = `[data-today-row="${booked.id}"]`;
    await eventually(async () => (await text(row)).includes('Record lots used'), 'Today does not ask for the lots: ' + await text(row));
    const lot = (await api('/api/stock/lots'))[0];
    const before = (await api('/api/inventory')).find((i) => i.id === lot.item_id).quantity;
    await b.evaluate(`(document.querySelector('${row} [data-today]').click(), true)`);
    await eventually(async () => b.evaluate(`document.getElementById('visit-modal-overlay').style.display === 'flex'`), 'the visit window did not open');
    await b.evaluate(`(() => { const s = document.getElementById('visit-item'); s.value = '${lot.item_id}'; s.dispatchEvent(new Event('change')); document.getElementById('visit-lot').value = '${lot.id}'; document.getElementById('visit-qty').value = '2'; return true; })()`);
    await b.clickText('Add', '#visit-modal-overlay');
    await eventually(async () => (await text('#visit-used')).includes(lot.lot_number), 'the lot is not listed on the visit');
    check((await api('/api/inventory')).find((i) => i.id === lot.item_id).quantity === before - 2, 'the quantity did not go down by 2');
    await b.evaluate(`(window.forceHideModal('visit-modal-overlay'), true)`);
    await eventually(async () => (await text(row)).includes('Session done'), 'Today did not move on to Session done: ' + await text(row));
    // the recall, in Inventory
    await eventually(async () => b.evaluate(`(() => { document.getElementById('nav-dest-inventory').click(); return !!document.querySelector('#lots-tbody [data-lot="${lot.id}"]'); })()`), 'the lot is not in Lots and recall');
    await b.evaluate(`(document.querySelector('#lots-tbody [data-lot="${lot.id}"] button').click(), true)`);
    await eventually(async () => (await text('#recall-box')).includes('Lot Person'), 'the recall does not list the client');
    check((await text('#recall-box')).includes('+66 81 444 5555'), 'the recall has no phone number');
  } finally { await fresh.stop(); }
});

// 1.0.94 (Henry, 2026-12-22): his steps: an item added with its lot, the lot on the visit, no follow-up, the profile.
await flow('A lot typed on a stock item is offered on the visit; No follow-up needed ends the visit; the profile counts cancellations', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 12);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    const post = (url, body) => b.evaluate(`fetch('${url}', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body || {}))} }).then((r) => r.json())`);
    await reloadPage();
    await b.evaluate(`(document.getElementById('nav-dest-inventory').click(), openInventoryItemForm(), true)`);
    await b.evaluate(`(() => { const set = (k, v) => { document.getElementById('inventory-item-' + k).value = v; }; set('name', 'Click ink'); set('sku', 'CLK-INK'); set('quantity', '5'); set('lot_number', 'HN/22-7'); set('exp_date', '2030-01-31'); document.getElementById('inventory-item-save-btn').click(); return true; })()`);
    await eventually(async () => (await text('#lots-tbody')).includes('HN/22-7'), 'the lot typed on the item is not in Lots and recall');
    const item = (await api('/api/inventory')).find((i) => i.name === 'Click ink');
    const c = await post('/api/clients', { name: 'Follow Person' });
    const at = await b.evaluate(`(() => { const d = new Date(); d.setHours(9, 0, 0, 0); return d.toISOString(); })()`);
    const booked = await post('/api/appointments', { client_id: c.id, datetime: at, duration_minutes: 60, service_type: 'Tattoo', estimated_price: 50, deposit_paid: 50, force: true });
    for (const s of ['cancelled', 'cancelled', 'no-show']) {
      const a = await post('/api/appointments', { client_id: c.id, datetime: '2031-01-05T10:00:00.000Z', duration_minutes: 30, service_type: 'Tattoo', force: true });
      await b.evaluate(`fetch('/api/appointments/${a.id}/status', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: '${s}' }) }).then((r) => r.status)`);
    }
    await post(`/api/appointments/${booked.id}/arrived`);
    await post(`/api/clients/${c.id}/consent-forms`, { formName: 'Consent', schema: { fields: [] }, responses: { sig: 'data:image/png;base64,iVBORw0KGgo=' } });
    await reloadPage();
    const row = `[data-today-row="${booked.id}"]`;
    await eventually(async () => (await text(row)).includes('Record lots used'), 'Today does not ask for the lots: ' + await text(row));
    await b.evaluate(`(document.querySelector('${row} [data-today]').click(), true)`);
    await eventually(async () => b.evaluate(`document.getElementById('visit-modal-overlay').style.display === 'flex'`), 'the visit window did not open');
    await b.evaluate(`(() => { const s = document.getElementById('visit-item'); s.value = '${item.id}'; s.dispatchEvent(new Event('change')); return true; })()`);
    check((await b.evaluate(`document.getElementById('visit-lot').selectedOptions[0].textContent`)).includes('HN/22-7'), 'the lot is not the one offered on the visit');
    await b.clickText('Add', '#visit-modal-overlay');
    await eventually(async () => (await text('#visit-used')).includes('HN/22-7'), 'the lot is not recorded on the visit');
    await b.evaluate(`(window.forceHideModal('visit-modal-overlay'), true)`);
    await b.evaluate(`fetch('/api/appointments/${booked.id}/status', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'completed' }) }).then((r) => r.status)`);
    await post(`/api/clients/${c.id}/aftercare`, { appointment_id: booked.id, template_id: 'tattoo' });
    await reloadPage();
    await eventually(async () => (await text(row)).includes('Book follow-up'), 'Today does not offer the follow-up: ' + await text(row));
    await b.clickText('No follow-up needed', row);
    await eventually(async () => (await text(row)).includes('All done'), 'the visit is not done: ' + await text(row));
    await b.evaluate(`(openClientProfileModal(${c.id}), true)`);
    await eventually(async () => /Cancelled: 2 · No-shows: 1/.test(await text('#client-profile-balance')), 'the profile does not count them: ' + await text('#client-profile-balance'));
    check(await b.evaluate(`document.getElementById('client-profile-modal-overlay').textContent.includes(new Date().toLocaleDateString('sv'))`), 'Client Since is not today');
  } finally { await fresh.stop(); }
});

// 1.0.62: compliance records (the tools' records), what falls due, the inspector pack.
await flow('Compliance records: an old spore test is overdue on Today and Compliance; the inspector pack downloads; the invented sample tests are gone', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 13);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    const old = await b.evaluate(`(() => { const d = new Date(); d.setDate(d.getDate() - 10); return d.toLocaleDateString('sv'); })()`);
    const spores = JSON.stringify([{ id: 'mine', date: old, result: 'pass', operator: 'Maya', autoclaveSerial: 'SN-1' },
      { id: 'spore_1', date: old, result: 'pass', operator: 'Lead Sterilization Tech', autoclaveSerial: 'MD-M11-8841' }]);
    await b.evaluate(`fetch('/api/app-data/autoclave_spore_history_records', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: ${JSON.stringify(spores)} }) }).then((r) => r.status)`);
    const kept = JSON.parse((await api('/api/app-data')).autoclave_spore_history_records);
    check(kept.length === 1 && kept[0].id === 'mine', 'the invented spore test was kept: ' + JSON.stringify(kept));
    await reloadPage();
    await eventually(async () => (await text('#today-due')).includes('Spore test'), 'the overdue spore test is not on Today');
    check((await text('#today-due')).includes('Overdue'), 'it is not marked overdue');
    await eventually(async () => b.evaluate(`(() => { document.getElementById('nav-dest-compliance').click(); return !!document.getElementById('compliance-records-card').offsetParent; })()`), 'the Compliance records card is not shown');
    await eventually(async () => (await text('#compliance-summary')).includes(old), 'the last spore test date is not in the summary');
    await b.evaluate(`(() => { window.__packSaved = ''; window.jspdf.jsPDF.API.save = function (name) { window.__packSaved = name; return this; }; return true; })()`);
    await b.clickText('Download the PDF', '#compliance-records-card');
    await eventually(async () => b.evaluate(`window.__packSaved`), 'no PDF was made');
    check(/^inspector-pack-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.pdf$/.test(await b.evaluate(`window.__packSaved`)), 'the PDF name is wrong: ' + await b.evaluate(`window.__packSaved`));
  } finally { await fresh.stop(); }
});

// 1.0.82 (Henry): the fire safety log: a check is recorded (a problem needs a note), the next checks fall due on Today, the fire pack downloads.
await flow('Fire safety log: record a detector check, a problem needs a note, the next checks show on Today, the fire safety pack downloads', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 35);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`(() => { document.getElementById('nav-dest-compliance').click(); return !!document.getElementById('btn-fire-log').offsetParent; })()`), 'the Fire safety log card is not on Compliance');
    await b.evaluate(`(document.getElementById('btn-fire-log').click(), true)`);
    await eventually(async () => (await text('#fire-list')).includes('No fire safety checks'), 'the fire safety log did not open empty');
    await b.evaluate(`(showFireForm(), true)`);
    await b.evaluate(`(() => { const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('fire-kind', 'extinguisher'); set('fire-by', 'Henry'); document.querySelector('input[name="fire-result"][value="fault"]').checked = true; return true; })()`);
    await b.clickText('Save the check', '#fire-form');
    await sleep(800);
    check((await api('/api/compliance/fire')).length === 0, 'a problem without a note was saved');
    await b.evaluate(`(() => { document.getElementById('fire-notes').value = 'Pin missing, replaced'; return true; })()`);
    await b.clickText('Save the check', '#fire-form');
    await eventually(async () => (await text('#fire-list')).includes('Pin missing, replaced'), 'the check is not in the log');
    const saved = (await api('/api/compliance/fire'))[0];
    check(saved && saved.kind === 'extinguisher' && saved.by === 'Henry' && saved.result === 'fault', 'the check was not saved as typed: ' + JSON.stringify(saved));
    // the log is in use: the two checks never done fall due today, on Today and Compliance
    await reloadPage();
    await eventually(async () => (await text('#today-due')).includes('Smoke and CO detectors: monthly check'), 'the detector check is not due on Today');
    check((await text('#today-due')).includes('Fire extinguisher: yearly inspection'), 'the yearly inspection is not due on Today');
    await b.evaluate(`(() => { document.getElementById('nav-dest-compliance').click(); return true; })()`);
    await b.evaluate(`(openFireLogModal(), true)`);
    await eventually(async () => (await text('#fire-next')).includes('Fire extinguisher: monthly check'), 'the next checks are not shown');
    await b.evaluate(`(() => { window.__fireSaved = ''; window.jspdf.jsPDF.API.save = function (name) { window.__fireSaved = name; return this; }; return true; })()`);
    await b.evaluate(`(document.querySelector('#fire-log-modal-overlay form:last-of-type button[type=submit]').scrollIntoView({ block: 'center' }), true)`);
    await b.clickText('Download the fire safety PDF', '#fire-log-modal-overlay');
    await eventually(async () => b.evaluate(`window.__fireSaved`), 'no fire safety PDF was made');
    check(/^fire-safety-pack-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.pdf$/.test(await b.evaluate(`window.__fireSaved`)), 'the PDF name is wrong: ' + await b.evaluate(`window.__fireSaved`));
  } finally { await fresh.stop(); }
});

// 1.0.83: Licences and documents: a policy is added, it falls due on Today 30 days before it expires, a staff vaccination needs its status.
await flow('Licences and documents: an insurance policy is saved and falls due on Today; a Hepatitis B line needs its status', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 36);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`(() => { document.getElementById('nav-dest-compliance').click(); return !!document.getElementById('btn-documents').offsetParent; })()`), 'the Licences and documents card is not on Compliance');
    await b.evaluate(`(document.getElementById('btn-documents').click(), true)`);
    await eventually(async () => (await text('#documents-list')).includes('No licences or documents'), 'the documents window did not open empty');
    const soon = await b.evaluate(`(() => { const d = new Date(); d.setDate(d.getDate() + 10); return d.toLocaleDateString('sv'); })()`);
    await b.evaluate(`(showDocumentForm(), true)`);
    await b.evaluate(`(() => { const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('doc-kind', 'insurance'); set('doc-title', 'Studio Shield'); set('doc-number', 'POL-77'); set('doc-expiry', '${soon}'); return true; })()`);
    await b.clickText('Save the document', '#document-form');
    await eventually(async () => (await text('#documents-list')).includes('Studio Shield'), 'the policy is not in the list');
    check((await text('#documents-list')).includes('Valid until ' + soon), 'the policy does not show its expiry: ' + await text('#documents-list'));
    // a vaccination line without its status is refused
    await b.evaluate(`(showDocumentForm(), true)`);
    await b.evaluate(`(() => { const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('doc-kind', 'hepb'); set('doc-holder', 'Maya Lin'); document.getElementById('doc-status').value = ''; return true; })()`);
    await b.clickText('Save the document', '#document-form');
    await sleep(800);
    check((await api('/api/compliance/documents')).length === 1, 'a vaccination without its status was saved');
    await reloadPage();
    await eventually(async () => (await text('#today-due')).includes('Insurance policy: Studio Shield'), 'the policy is not due on Today');
  } finally { await fresh.stop(); }
});

// 1.0.84: the studio's own checks (due from today, then recorded like a fire check) and Inspection day (red without a licence).
await flow('Own checks and Inspection day: a first-aid kit check is added, falls due on Today and is recorded; Inspection day says not ready without a licence', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 37);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`(() => { document.getElementById('nav-dest-compliance').click(); return !!document.getElementById('btn-fire-log').offsetParent; })()`), 'the Fire safety log card is not on Compliance');
    await b.evaluate(`(openFireLogModal(), document.getElementById('own-checks').open = true, true)`);
    await eventually(async () => b.evaluate(`!!document.getElementById('own-name') && !!document.getElementById('own-name').offsetParent`), 'Your own checks did not open');
    await b.evaluate(`(() => { document.getElementById('own-name').value = 'First-aid kit'; document.getElementById('own-every').value = 'month'; return true; })()`);
    await b.clickText('Add the check', '#own-checks');
    await eventually(async () => (await text('#own-list')).includes('First-aid kit'), 'the own check is not listed');
    check((await b.evaluate(`[...document.getElementById('fire-kind').options].map(o => o.text).join('|')`)).includes('First-aid kit'), 'the own check cannot be chosen when recording');
    await reloadPage();
    await eventually(async () => (await text('#today-due')).includes('First-aid kit'), 'the own check is not due on Today');
    // recorded like a fire check: no longer due
    const kind = (await api('/api/compliance/check-types'))[0].id;
    await b.evaluate(`fetch('/api/compliance/fire', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'custom:${kind}', date: new Date().toLocaleDateString('sv'), by: 'Henry' }) }).then((r) => r.status)`);
    await reloadPage();
    await eventually(async () => !(await text('#today-due')).includes('First-aid kit'), 'the own check is still due after it was done');
    // Inspection day
    await eventually(async () => b.evaluate(`(() => { document.getElementById('nav-dest-compliance').click(); return !!document.getElementById('btn-inspection-day').offsetParent; })()`), 'no Inspection day button');
    await b.clickText('Inspection day: am I ready?');
    await eventually(async () => (await text('#inspection-day-verdict')).includes('Not ready yet'), 'Inspection day does not say not ready');
    check((await text('#inspection-day-list')).includes('No studio licence or health permit'), 'the missing licence is not listed: ' + await text('#inspection-day-list'));
  } finally { await fresh.stop(); }
});

// 1.0.85: record keeping (the time is saved, the review list opens) and Say it on a fire check (the AI row shows only when the AI is on).
await flow('Record keeping and Say it: the records time is saved and the review list opens; the Say it row stays hidden while the AI is off', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 38);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`(() => { document.getElementById('nav-dest-compliance').click(); return !!document.getElementById('retention-years').offsetParent; })()`), 'the record keeping row is not on Compliance');
    await b.evaluate(`(() => { const s = document.getElementById('retention-years'); s.value = '5'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await eventually(async () => (await api('/api/compliance/retention')).years === 5, 'the records time was not saved');
    await b.clickText('Clients to review');
    await eventually(async () => (await text('#retention-list')).includes('No client is past that time'), 'the review list did not open: ' + await text('#retention-list'));
    await b.evaluate(`(forceHideModal('retention-overlay'), openFireLogModal(), true)`);
    await eventually(async () => b.evaluate(`!!document.getElementById('fire-new')`), 'the fire log did not open');
    await b.evaluate(`(showFireForm(), true)`);
    await sleep(800);
    check(await b.evaluate(`document.querySelector('#fire-form [data-ai="words"]').style.display === 'none'`), 'the Say it row shows while the AI is off');
  } finally { await fresh.stop(); }
});

// 1.0.88 (security audit 2026-12-20): a booking whose service name carries a quote and a handler stays text in the calendar tooltip.
await flow('Security 1.0.88: a quote in a booking name stays inside the calendar tooltip', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 39);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    const artist = (await api('/api/staff')).find((p) => p.role !== 'manager');
    const when = await b.evaluate(`(() => { const d = new Date(); d.setHours(11, 0, 0, 0); return d.toISOString(); })()`);
    const evil = 'Tattoo" onmouseover="window.__pwned=1';
    const booked = await b.evaluate(`fetch('/api/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Q Test', staff_id: ${artist.id}, datetime: '${when}', duration_minutes: 60, service_type: ${JSON.stringify(evil)}, force: true }) }).then((r) => r.json())`);
    await reloadPage();
    await eventually(async () => b.evaluate(`(() => { document.getElementById('nav-dest-calendar').click(); document.querySelector('[data-cal-view=day]').click(); return !!document.querySelector('#cal-grid [data-appt="${booked.id}"]'); })()`), 'the booking is not on the grid');
    const el = `document.querySelector('#cal-grid [data-appt="${booked.id}"]')`;
    check(await b.evaluate(`!${el}.hasAttribute('onmouseover') && ${el}.getAttribute('title').includes('onmouseover="window.__pwned=1')`), 'the quote broke out of the tooltip: ' + await b.evaluate(`${el}.outerHTML.slice(0, 300)`));
    await b.evaluate(`(${el}.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })), true)`);
    check(!(await b.evaluate('window.__pwned')), 'the handler in the booking name ran');
  } finally { await fresh.stop(); }
});

// 1.0.63: one code path opens every tool; a client tool opened from the client's record saves its result there.
await flow('Connected tools: every tool window opens; Aftercare from a client record names the client and Save to client adds a note', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 14);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`Array.isArray(window.studioTools) && typeof navigateToDestination === 'function' && typeof openClientProfileModal === 'function' && document.readyState !== 'loading' && !!document.getElementById('poli-' + window.studioTools[0].key + '-modal')`), 'the tool windows did not load');   // they are built once the page has loaded
    const missing = await b.evaluate(`window.studioTools.filter((t) => !document.getElementById('poli-' + t.key + '-modal') || typeof t.open !== 'function').map((t) => t.key)`);
    check((await b.evaluate(`window.studioTools.length`)) === 36 && !missing.length, 'tool windows missing: ' + missing.join(', '));
    const made = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Tool Client', phone: '0800000001' }) }).then((r) => r.json())`);
    await b.evaluate(`(openClientProfileModal(${made.id}), true)`);
    await eventually(async () => b.evaluate(`!!document.getElementById('client-profile-tool').offsetParent && /Tool Client/.test(document.getElementById('client-profile-name').textContent)`), 'the client record did not open');
    await b.evaluate(`(() => { const s = document.getElementById('client-profile-tool'); s.value = 'aftercare-schedule-generator'; s.dispatchEvent(new Event('change')); return true; })()`);
    check(/Tool Client/.test(await text('#poli-aftercare-client')), 'the tool window does not name the client');
    const inFrame = (js) => b.evaluate(`(() => { const d = document.getElementById('poli-aftercare-frame').contentDocument; return d && d.readyState === 'complete' ? (${js}) : null; })()`);
    await eventually(async () => /Tool Client/.test(await inFrame(`(d.getElementById('crm-client-bar') || {}).innerText || ''`) || ''), 'the tool page shows no client bar', 30);
    // no result yet: nothing saved
    await inFrame(`(d.querySelector('#crm-client-bar button').click(), true)`);
    await eventually(async () => /Nothing to save/.test(await inFrame(`d.getElementById('crm-client-bar').innerText`) || ''), 'an empty result was not refused');
    // a schedule worked out, then saved
    await inFrame(`(() => { const s = d.getElementById('piercing-type'); s.value = s.options[1].value; s.dispatchEvent(new Event('change', { bubbles: true })); d.getElementById('gen-btn').click(); return true; })()`);
    await eventually(async () => (await inFrame(`d.getElementById('result').innerText.trim().length`)) > 50, 'the aftercare schedule was not worked out');
    await inFrame(`(d.querySelector('#crm-client-bar button').click(), true)`);
    await eventually(async () => /Notes/.test(await inFrame(`d.getElementById('crm-client-bar').innerText`) || ''), 'Save to client did not answer: ' + await inFrame(`d.getElementById('crm-client-bar').innerText`));
    const notes = (await api('/api/clients/' + made.id + '/staff-notes')).staff_notes;
    check(notes.length === 1 && notes[0].category === 'Aftercare Schedule Generator' && notes[0].note.startsWith('Aftercare Schedule Generator\n') && !/Save to client/.test(notes[0].note), 'the note is wrong: ' + JSON.stringify(notes).slice(0, 300));
    // opened from the Tools screen, no client: the bar goes
    await b.evaluate(`(closeAftercareModal(), openAftercareModal(), true)`);
    check(!(await text('#poli-aftercare-client')), 'the client stayed on the window');
    await eventually(async () => (await inFrame(`d.getElementById('crm-client-bar').style.display`)) === 'none', 'the client bar stayed in the tool');
    await b.evaluate(`closeAftercareModal()`);
    // Tools screen: search, and pins (a pinned ink checker too, from inside its group) that last after a reload
    await b.evaluate(`(navigateToDestination('tools'), true)`);
    const visible = () => b.evaluate(`[...document.querySelectorAll('#dest-tools [data-family]:not([data-pin-copy])')].filter((c) => c.offsetParent).length`);
    await b.evaluate(`(() => { const q = document.getElementById('tools-search'); q.value = 'needle selector'; q.dispatchEvent(new Event('input')); return true; })()`);
    check((await visible()) === 1, 'searching "needle selector" shows ' + await visible() + ' tools');
    await b.evaluate(`(() => { const q = document.getElementById('tools-search'); q.value = 'zzzz'; q.dispatchEvent(new Event('input')); return true; })()`);
    check((await visible()) === 0 && await b.evaluate(`!!document.getElementById('tools-search-none').offsetParent && !document.getElementById('ink-regulation-checkers').offsetParent`), 'no match: the message or the ink group is wrong');
    await b.evaluate(`(() => { const q = document.getElementById('tools-search'); q.value = ''; q.dispatchEvent(new Event('input')); return true; })()`);
    check((await visible()) === 36, 'clearing the search shows ' + await visible());
    const pin = (fn) => b.evaluate(`(() => { const c = [...document.querySelectorAll('#dest-tools [data-family]:not([data-pin-copy])')].find((x) => x.querySelector('button[onclick^="${fn}("]')); c.querySelector('.tool-pin').click(); return true; })()`);
    await pin('openUsTattooInkCheckerModal'); await pin('openGaugeConverterModal');
    const pinnedNow = () => b.evaluate(`[...document.querySelectorAll('#dest-tools [data-pin-copy]')].map((c) => c.getAttribute('data-pin-copy')).join(',')`);
    check((await pinnedNow()) === 'openUsTattooInkCheckerModal,openGaugeConverterModal' && await b.evaluate(`!!document.getElementById('tools-pinned-heading').offsetParent`), 'pinned: ' + await pinnedNow());
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof navigateToDestination === 'function' && !!document.querySelector('#dest-tools [data-pin-copy]')`), 'the pins did not last after a reload');
    await b.evaluate(`(navigateToDestination('tools'), document.querySelector('#dest-tools [data-pin-copy="openGaugeConverterModal"] .tool-pin').click(), true)`);
    check((await pinnedNow()) === 'openUsTattooInkCheckerModal', 'unpinning from the copy did not work: ' + await pinnedNow());
    await b.evaluate(`(document.querySelector('#dest-tools [data-pin-copy] button[onclick]').click(), true)`);
    check(await b.evaluate(`document.getElementById('poli-usinkcheck-modal').style.display === 'block'`), 'the pinned copy does not open its tool');
    await b.evaluate(`closeUsTattooInkCheckerModal()`);
    // the studio currency: Equipment ROI takes it, the Pricing Benchmark takes its market region
    await b.evaluate(`(StudioSettings.save({ currency: { code: 'EUR', symbol: '€', locale: 'de-DE' } }), true)`);
    for (const [open, frame, sel, want] of [['openEquipmentRoiCalculatorModal', 'poli-equipmentroi-frame', '#currency-select', 'EUR'], ['openStudioPricingBenchmarkModal', 'poli-pricingbench-frame', '#region-select', 'eu']]) {
      await b.evaluate(`(${open}(), true)`);
      await eventually(async () => (await b.evaluate(`(() => { const d = document.getElementById('${frame}').contentDocument; const s = d && d.querySelector('${sel}'); return s ? s.value : ''; })()`)) === want, `${open} did not take the studio's ${want}`, 30);
    }
  } finally { await fresh.stop(); }
});

await flow('Make a stencil (1.0.77): from Work and photos the stencil tool opens on its converter; a converted picture saved to the client appears in Work and photos with its print size', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 34);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`Array.isArray(window.studioTools) && typeof openClientProfileModal === 'function' && document.readyState !== 'loading' && !!document.getElementById('poli-stencil-modal')`), 'the tool windows did not load');
    const made = await b.evaluate(`fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Stencil Client', phone: '0800000002' }) }).then((r) => r.json())`);
    await b.evaluate(`(openClientProfileModal(${made.id}), true)`);
    await eventually(async () => b.evaluate(`/Stencil Client/.test(document.getElementById('client-profile-name').textContent)`), 'the client record did not open');
    check(await b.evaluate(`[...document.getElementById('client-profile-tool').options].some((o) => o.value === 'stencil-calculator')`), 'the stencil tool is not in "Tools for this client"');
    await b.evaluate(`(switchClientProfileTab('tattoo-work'), true)`);
    await eventually(async () => b.evaluate(`!!document.getElementById('tw-make-stencil-btn')`), 'Work and photos has no "Make a stencil"');
    const t = await b.click(await b.evaluate(`window.__ct.key(document.getElementById('tw-make-stencil-btn'))`));
    check(t && !t.covered, '"Make a stencil" ' + (t ? 'is covered by ' + t.covered : 'is not on the screen'));
    check(/Stencil Client/.test(await text('#poli-stencil-client')), 'the stencil window does not name the client');
    const inFrame = (js) => b.evaluate(`(() => { const d = document.getElementById('poli-stencil-frame').contentDocument; return d && d.readyState === 'complete' ? (${js}) : null; })()`);
    // it opens on the converter: the photo box is there
    await eventually(async () => inFrame(`!!d.querySelector('input[type=file]') && /Stencil Client/.test((d.getElementById('crm-client-bar') || {}).innerText || '')`), 'the stencil tool did not open on its converter with the client bar', 30);
    // a drawing (a black square on white) chosen as a person would, then a print width of 120 mm
    await inFrame(`(() => { const c = d.createElement('canvas'); c.width = 300; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 300, 200); x.fillStyle = '#000'; x.fillRect(100, 50, 100, 100);
      c.toBlob((blob) => { const dt = new DataTransfer(); dt.items.add(new File([blob], 'drawing.png', { type: 'image/png' })); const inp = d.querySelector('input[type=file]'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true })); }); return true; })()`);
    await eventually(async () => inFrame(`(() => { const c = d.querySelector('canvas'); return !!c && c.width === 300; })()`), 'the drawing was not converted');
    await inFrame(`(() => { const w = d.querySelector('input[type=number]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(w, '120'); w.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await inFrame(`(d.querySelector('#crm-client-bar button').click(), true)`);
    await eventually(async () => /Work and photos/.test(await inFrame(`d.getElementById('crm-client-bar').innerText`) || ''), async () => 'Save to client did not answer: ' + await inFrame(`d.getElementById('crm-client-bar').innerText`));
    const work = (await api('/api/clients/' + made.id + '/profile')).tattoo_work;
    check(work.length === 1 && work[0].category === 'Stencil Design' && work[0].title === 'Stencil 120 x 80 mm' && /120 mm/.test(work[0].notes) && /^(data:image\/png;base64,|\/api\/photos\/[a-f0-9]{32}\.png$)/.test(work[0].image_url),
      'the stencil in Work and photos is wrong: ' + JSON.stringify(work).slice(0, 300));
    check(!((await api('/api/clients/' + made.id + '/staff-notes')).staff_notes || []).length, 'the stencil also went to Notes');
    await b.evaluate(`closeStencilCalculatorModal()`);
  } finally { await fresh.stop(); }
});

// 1.0.64: the piercing on the visit and the client's Piercings tab; the calendar address; the data export; the month report;
// the deposit link in Email and reminders.
await flow('Visit records: a piercing recorded on the visit shows on the client; a calendar address works and is replaced; Export data; the month report and its PDF; the deposit link', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 15);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof openVisit === 'function' && typeof renderVisitPiercings === 'function' && typeof openClientProfileModal === 'function' && typeof navigateToDestination === 'function'`), 'the 1.0.64 scripts did not load');
    const appt = (await api('/api/appointments')).find((a) => a.client_id);
    // the visit window: refused without a placement, then recorded
    await b.evaluate(`(openVisit(${appt.id}), true)`);
    await eventually(async () => b.evaluate(`!!document.getElementById('piercing-form') && document.getElementById('visit-modal-overlay').style.display !== 'none'`), 'the visit window did not open');
    await b.evaluate(`(document.getElementById('visit-piercings-box').open = true, true)`);
    await b.evaluate(`(() => { const set = (k, v) => { document.getElementById('piercing-' + k).value = v; }; set('placement', 'Helix'); set('material', 'Titanium'); set('gauge', '16g'); set('threading', 'internal'); set('downsize', '2099-01-01'); document.querySelector('#piercing-form [type=submit], #piercing-form button:not([type=button])').click(); return true; })()`);
    await eventually(async () => /Helix/.test(await text('#visit-piercings')), 'the piercing does not show in the visit');
    check(/Internally threaded/.test(await text('#visit-piercings')), 'the threading is not shown in words: ' + await text('#visit-piercings'));
    await b.evaluate(`(forceHideModal('visit-modal-overlay'), true)`);
    // the client's Piercings tab, and Export data for an administrator
    await b.evaluate(`(openClientProfileModal(${appt.client_id}), true)`);
    await eventually(async () => b.evaluate(`!!document.querySelector('[data-cptab="piercings"]') && !!document.querySelector('[data-cptab="piercings"]').offsetParent`), 'no Piercings tab on the client record');
    check((await text('[data-cptab="piercings"]')).trim() === 'Piercings' && (await b.evaluate(`document.querySelectorAll('#cp-count-scans').length`)) === 1, 'the Piercings tab label is wrong');
    await b.evaluate(`(document.querySelector('[data-cptab="piercings"]').click(), true)`);
    await eventually(async () => b.evaluate(`/Helix/.test(document.getElementById('client-profile-modal-body').innerText)`), 'the Piercings tab does not list the piercing');
    check(await b.evaluate(`!!document.getElementById('client-profile-export-btn').offsetParent`), 'no Export data button for an administrator');
    const exp = await api('/api/clients/' + appt.client_id + '/export');
    check(exp.client && exp.client.id === appt.client_id && exp.piercings.some((x) => x.placement === 'Helix'), 'the export does not hold the piercing');
    await b.evaluate(`(closeClientProfileModal ? closeClientProfileModal() : forceHideModal('client-profile-modal-overlay'), true)`);
    // the calendar address from the team list: it answers, a new one stops the old one, Stop turns it off
    await b.evaluate(`(openStaffLoginModal(), true)`);
    await eventually(async () => b.evaluate(`!!document.querySelector('.staff-row button[onclick^="showCalendarAddress"]')`), 'no Calendar button in the team list');
    await b.evaluate(`(document.querySelector('.staff-row button[onclick^="showCalendarAddress"]').click(), true)`);
    const url = async () => b.evaluate(`(document.querySelector('.staff-cal-url') || {}).value || ''`);
    await eventually(async () => /\/calendar\/[a-f0-9]{40}\.ics$/.test(await url()), 'no calendar address shown');
    const first = new URL(await url()).pathname;
    const feedOf = (p) => b.evaluate(`fetch(${JSON.stringify(p)}).then(async (r) => r.status + ' ' + (r.headers.get('content-type') || '') + ' ' + (await r.text()).slice(0, 15))`);
    check(/^200 text\/calendar.*BEGIN:VCALENDAR/.test(await feedOf(first)), 'the feed does not answer: ' + await feedOf(first));
    await b.evaluate(`(document.querySelector('.staff-cal-new').click(), true)`);
    await eventually(async () => (await url()) && new URL(await url()).pathname !== first, 'New address did not change the address');
    check((await feedOf(first)).startsWith('404'), 'the old address still answers');
    await b.evaluate(`(document.querySelector('.staff-cal-stop').click(), true)`);
    await eventually(async () => b.evaluate(`!document.querySelector('.staff-cal-url') && /no longer works/.test(document.querySelector('.staff-cal').innerText)`), 'Stop did not turn the address off');
    await b.evaluate(`(closeStaffLoginModal(), true)`);
    // the month report on Finance: this month, with the PDF
    await b.evaluate(`(navigateToDestination('finance'), true)`);
    const month = await b.evaluate(`new Date().toLocaleDateString('sv').slice(0, 7)`);
    await b.evaluate(`(document.getElementById('month-report-month').value = '${month}', true)`);
    await b.clickText('Show', '#month-report-card');
    await eventually(async () => /Takings/.test(await text('#month-report-body')), 'the month report did not show');
    await b.evaluate(`(() => { window.__reportSaved = ''; window.jspdf.jsPDF.API.save = function (name) { window.__reportSaved = name; return this; }; return true; })()`);
    await b.clickText('PDF', '#month-report-card');
    await eventually(async () => b.evaluate(`window.__reportSaved`), 'no month report PDF was made');
    check((await b.evaluate(`window.__reportSaved`)) === 'month-report-' + month + '.pdf', 'the PDF name is wrong');
    // the deposit link: a page that is not a web address is refused, a web address is kept
    await b.evaluate(`(navigateToDestination('settings'), true)`);
    await b.evaluate(`(() => { document.getElementById('email-deposit-on').checked = true; document.getElementById('email-deposit-n').value = 'pay me'; return true; })()`);
    await b.evaluate(`saveEmailSettings()`);
    check(/https/.test(await text('#email-status')), 'a payment link that is not a web address was accepted: ' + await text('#email-status'));
    await b.evaluate(`(document.getElementById('email-deposit-n').value = 'https://pay.example/studio', true)`);
    await b.evaluate(`saveEmailSettings()`);
    check((await api('/api/email/settings')).deposit.link === 'https://pay.example/studio', 'the payment link was not kept');
  } finally { await fresh.stop(); }
});

// 1.0.65: Team in the menu, Settings with its list, More on the screens, labels and the keyboard.
await flow('Clearer screens: Team gathers the team cards; the Settings list goes to its group; More holds the other actions and opens from the keyboard; a label focuses its field; Enter presses a clickable box', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 16);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof navigateToDestination === 'function' && !!document.querySelector('details.more-menu')`), 'the page did not load');
    check(/tattoo and piercing studios/.test(await text('#studio-tagline')), 'the line under the name is not the new one');
    // Team: in the menu, with the cards that left Settings
    await b.clickText('Team');
    await eventually(async () => b.evaluate(`document.getElementById('dest-team').style.display === 'block'`), 'Team did not open');
    for (const id of ['access-form', 'roles-card', 'btn-new-artists']) check(await b.evaluate(`!!document.querySelector('#dest-team #${id}') && !document.querySelector('#dest-settings #${id}')`), id + ' is not on Team (or is still in Settings)');
    await b.clickText('Open the team list', '#dest-team');
    await eventually(async () => b.evaluate(`document.getElementById('staff-login-modal-overlay').style.display !== 'none' && document.querySelectorAll('.staff-row').length > 0`), 'the team list did not open from Team');
    await b.evaluate(`(closeStaffLoginModal(), true)`);
    // Settings: the list goes to the group, and Team and logins opens Team
    await b.clickText('Settings');
    await b.clickText('Email and messages', '#settings-list');
    await eventually(async () => b.evaluate(`(() => { const r = document.getElementById('settings-g-messages').getBoundingClientRect(); return r.top >= -2 && r.top < 200; })()`), 'the list did not go to Email and messages');
    check(await b.evaluate(`document.querySelector('#settings-list [data-goto="settings-g-messages"]').getAttribute('aria-current') === 'true'`), 'the list does not mark its group');
    await b.clickText('Team and logins', '#settings-list');
    await eventually(async () => b.evaluate(`document.getElementById('dest-team').style.display === 'block'`), 'Team and logins did not open Team');
    // More: one main button, the rest in the menu; opened and closed from the keyboard
    await b.clickText('Finance');
    check(await b.evaluate(`(() => { const r = document.querySelector('#dest-finance button[onclick="openQuickRecordPaymentModal()"]'); return !!r.offsetParent && !r.closest('details'); })()`), 'Record Payment is not the main button');
    check(await b.evaluate(`!document.querySelector('#dest-finance details.more-menu').open && document.querySelector('#dest-finance button[onclick="openDepositLedgerModal()"]').getBoundingClientRect().width === 0`), 'the other actions are not under More: ' + await b.evaluate(`JSON.stringify([document.querySelectorAll('#dest-finance details.more-menu').length, (document.querySelector('#dest-finance details.more-menu') || {}).open, JSON.stringify(document.querySelector('#dest-finance button[onclick="openDepositLedgerModal()"]').getBoundingClientRect())])`));
    await b.evaluate(`(document.querySelector('#dest-finance details.more-menu summary').focus(), true)`);
    await b.key('Enter');
    await eventually(async () => b.evaluate(`document.querySelector('#dest-finance details.more-menu').open`), 'Enter did not open More');
    await b.key('Escape');
    await eventually(async () => b.evaluate(`!document.querySelector('#dest-finance details.more-menu').open && document.activeElement.tagName === 'SUMMARY'`), 'Escape did not close More');
    await b.clickText('For your accountant');
    await eventually(async () => b.evaluate(`!document.querySelector('#dest-finance details.more-menu').open`), 'choosing an action did not close More');
    await b.evaluate(`(document.querySelectorAll('[id$="-modal-overlay"]').forEach((m) => { if (m.style.display !== 'none' && window.forceHideModal) forceHideModal(m.id); }), true)`);
    // a label focuses its field; a clickable box is reached with Tab and pressed with Enter
    check(await b.evaluate(`(() => { const l = document.querySelector('label[for="access-idle-minutes"]'); const f = document.getElementById(l.htmlFor); return !!f; })()`), 'a label is not linked to its field');
    const unnamed = await b.evaluate(`[...document.querySelectorAll('input, select, textarea')].filter((f) => !['hidden', 'submit', 'button', 'reset', 'image'].includes(f.type)).filter((f) => !((f.id && document.querySelector('label[for="' + CSS.escape(f.id) + '"]')) || f.closest('label') || f.getAttribute('aria-label') || f.getAttribute('aria-labelledby'))).map((f) => f.id || f.name).slice(0, 5)`);
    check(!unnamed.length, 'fields without a name: ' + unnamed.join(', '));
    const box = await b.evaluate(`(() => { const e = [...document.querySelectorAll('[onclick]')].find((x) => !['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY', 'LABEL', 'OPTION'].includes(x.tagName) && x.tabIndex < 0); return e ? e.outerHTML.slice(0, 80) : ''; })()`);
    check(!box, 'a clickable box cannot be reached with the keyboard: ' + box);
    await b.evaluate(`(() => { window.__pressed = 0; const e = document.createElement('div'); e.id = 'kbd-box'; e.setAttribute('onclick', 'window.__pressed++'); e.textContent = 'box'; document.body.appendChild(e); return true; })()`);
    await eventually(async () => b.evaluate(`document.getElementById('kbd-box').tabIndex === 0`), 'a clickable box added later is not reachable');
    await b.evaluate(`(document.getElementById('kbd-box').focus(), true)`);
    await b.key('Enter');
    check((await b.evaluate(`window.__pressed`)) === 1, 'Enter did not press the clickable box');
  } finally { await fresh.stop(); }
});

// 1.0.66: enquiries, from the first message to the booking.
await flow('Enquiries: add one with a name and an email; consultation with an estimate that becomes the quote; the message of the stage; Book appointment makes a client and moves it to Booked', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 17);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof loadEnquiries === 'function'`), 'the page did not load');
    const get = async (p) => b.evaluate(`fetch(${JSON.stringify(p)}).then((r) => r.json())`);
    await b.clickText('Enquiries');
    await eventually(async () => b.evaluate(`document.getElementById('dest-enquiries').style.display === 'block' && /No enquiries yet/.test(document.getElementById('enquiry-rows').innerText)`), 'Enquiries did not open empty');
    await b.clickText('New enquiry');
    await b.type('#enquiry-name', 'Nina Click');
    await b.clickText('Save', '#enquiry-form');
    check(!(await get('/api/enquiries')).length, 'an enquiry was saved with no way to reach the person');
    await b.type('#enquiry-email', 'nina.click@example.com');
    await b.type('#enquiry-wants', 'A swallow on the wrist');
    await b.clickText('Save', '#enquiry-form');
    let e;
    await eventually(async () => { e = (await get('/api/enquiries'))[0]; return !!e; }, 'the enquiry was not saved');
    check(await b.evaluate(`/Nina Click/.test(document.getElementById('enquiry-rows').innerText)`), 'the enquiry is not in the list');
    // consultation: a date and an estimate; the estimate becomes the quote
    await b.evaluate(`(() => { const s = document.getElementById('enquiry-stage'); s.value = 'consultation'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    check(await b.evaluate(`document.getElementById('enquiry-estimate').getBoundingClientRect().width > 0 && document.getElementById('enquiry-deposit').getBoundingClientRect().width === 0`), 'the consultation fields are not the ones shown');
    await b.evaluate(`(document.getElementById('enquiry-consultation_at').value = '2031-05-06T15:00', true)`);
    await b.type('#enquiry-estimate', '240');
    await b.clickText('Save', '#enquiry-form');
    await eventually(async () => { e = (await get('/api/enquiries'))[0]; return e.stage === 'consultation' && e.quote === 240; }, 'the estimate did not become the quote');
    // the message of the stage, ready to send from the studio's own app
    await b.clickText('Message for this stage');
    await eventually(async () => b.evaluate(`(() => { const p = document.getElementById('compose-message-panel'); return !!p && /nina.click@example.com/.test(p.innerText); })()`), 'the message of the stage did not open');
    await b.evaluate(`(document.getElementById('compose-message-panel').remove(), true)`);
    // Book appointment: the person becomes a client; the booking form opens filled in; saving moves it to Booked
    await b.clickText('Book appointment', '#enquiry-form');
    await eventually(async () => b.evaluate(`document.getElementById('new-appointment-modal-overlay').style.display !== 'none' && document.getElementById('new-appt-client').value === 'Nina Click' && document.getElementById('new-appt-price').value === '240'`), 'the booking form did not open filled in');
    await b.evaluate(`(() => { const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }; set('new-appt-date', '2031-06-10'); set('new-appt-time', '12:00'); return true; })()`);
    await b.clickText('Book appointment', '#new-appointment-modal-overlay');
    await eventually(async () => { e = (await get('/api/enquiries'))[0]; return e.stage === 'booked' && !!e.appointment_id; }, 'the enquiry did not move to Booked');
    const client = (await get('/api/clients')).find((c) => c.email === 'nina.click@example.com');
    check(client && client.id === e.client_id, 'the person did not become the client of the booking');
    await eventually(async () => b.evaluate(`/Nothing at this stage/.test(document.getElementById('enquiry-rows').innerText)`), 'a booked enquiry is still among the open ones');
    await b.clickText('Booked', '#enquiry-filter');
    check(await b.evaluate(`/Nina Click/.test(document.getElementById('enquiry-rows').innerText)`), 'the booked enquiry is not under Booked');
  } finally { await fresh.stop(); }
});

// 1.0.67: counter sales, the receipt, the cash count.
await flow('Counter sales: a scanned code adds the item; Take payment lowers the stock and records the payment; the receipt; the cash count says how far off the drawer is', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 18);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof loadCounter === 'function'`), 'the page did not load');
    const get = async (p) => b.evaluate(`fetch(${JSON.stringify(p)}).then((r) => r.json())`);
    const item = (await get('/api/inventory')).find((i) => i.sku && i.quantity >= 2);
    await b.clickText('Counter sales');
    await eventually(async () => b.evaluate(`document.getElementById('dest-counter').style.display === 'block' && document.getElementById('counter-pay-btn').disabled`), 'Counter sales did not open, ready for a sale');
    // a scanner types the code and presses Enter
    await b.type('#counter-find', item.sku);
    await b.key('Enter');
    await eventually(async () => b.evaluate(`document.querySelectorAll('#counter-lines .counter-num').length === 2`), 'the scanned code did not add the item');
    await b.type('#counter-find', item.sku);
    await b.key('Enter');
    await eventually(async () => b.evaluate(`document.querySelector('#counter-lines [data-k="qty"]').value === '2'`), 'scanning it again did not make it 2');
    await b.type('#counter-lines [data-k="price"]', '8.5');
    check(/17/.test(await text('#counter-total')), 'the total did not follow the price typed');
    await b.clickText('Take payment');
    await eventually(async () => b.evaluate(`document.getElementById('counter-done').style.display !== 'none'`), 'the sale was not recorded');
    const after = (await get('/api/inventory')).find((i) => i.id === item.id);
    check(after.quantity === item.quantity - 2, 'the stock did not go down by 2: ' + item.quantity + ' to ' + after.quantity);
    const day = await get('/api/sales');
    check(day.sales.length === 1 && day.sales[0].total === 17, 'the sale is not the one made: ' + JSON.stringify(day.sales));
    check((await get('/api/financial')).some((f) => f.source === 'counter' && f.amount === 17 && f.method === 'Cash'), 'the payment is not in the money ledger');
    check(await b.evaluate(`/8\.5|17/.test(document.getElementById('counter-day-rows').innerText) || document.querySelectorAll('#counter-day-rows .counter-reprint').length === 1`), 'the sale is not listed for today');
    // the receipt by email: the message is ready to send
    await b.type('#counter-receipt-email', 'buyer@example.com');
    await b.clickText('Email receipt');
    await eventually(async () => b.evaluate(`(() => { const p = document.getElementById('compose-message-panel'); return !!p && /buyer@example.com/.test(p.innerText); })()`), 'the receipt did not open as a message');
    await b.evaluate(`(document.getElementById('compose-message-panel').remove(), true)`);
    await b.clickText('Print receipt');
    await eventually(async () => b.evaluate(`(() => { const f = document.getElementById('aftercare-print-frame'); return !!f && /17/.test(f.srcdoc || ''); })()`), 'the receipt was not printed');
    // the cash count: 5 short
    const expected = day.cash.taken + 50;
    await b.type('#counter-float', '50');
    await b.type('#counter-counted', String(expected - 5));
    await b.clickText('Save the count');
    await eventually(async () => /Short by/.test(await text('#counter-count-result')), 'the count does not say the drawer is short');
  } finally { await fresh.stop(); }
});

// 1.0.68: booth rent and pay terms.
await flow('Booth rent: an artist on a weekly rent from two weeks ago is late; Rent paid clears it; the statement prints; the Booth Rent tool fills in their rent', async () => {
  const fresh = await startFreshServer(Number(process.env.CLICK_PORT || 3412) + 19);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof loadRent === 'function'`), 'the page did not load');
    const get = async (p) => b.evaluate(`fetch(${JSON.stringify(p)}).then((r) => r.json())`);
    const first = (await get('/api/rent')).team[0];
    await b.clickText('Finance');
    await eventually(async () => b.evaluate(`document.querySelectorAll('#rent-rows tr[data-id]').length > 0`), 'Booth rent and pay terms did not show the team');
    await b.evaluate(`document.querySelector('#rent-rows .rent-btn[data-do="terms"][data-id="${first.staff_id}"]').scrollIntoView({ block: 'center' })`);
    await b.click(await b.evaluate(`window.__ct.key(document.querySelector('#rent-rows .rent-btn[data-do="terms"][data-id="${first.staff_id}"]'))`));
    await eventually(async () => b.evaluate(`!!document.querySelector('.rent-form[data-kind="terms"]')`), 'Terms did not open');
    const start = await b.evaluate(`(() => { const d = new Date(); d.setDate(d.getDate() - 14); return d.toLocaleDateString('en-CA'); })()`);
    await b.evaluate(`(() => { const f = document.querySelector('.rent-form'); const set = (n, v) => { const el = f.elements[n]; el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }; set('pay_type', 'booth_rent'); set('rent_period', 'week'); set('rent_start', '${start}'); return true; })()`);
    check(await b.evaluate(`document.querySelector('.rent-form [name="rent_amount"]').getBoundingClientRect().width > 0 && document.querySelector('.rent-form [name="commission_percent"]').getBoundingClientRect().width === 0`), 'the booth rent fields are not the ones shown');
    await b.type('.rent-form [name="rent_amount"]', '150');
    await b.clickText('Save', '.rent-form');
    await eventually(async () => /Late/.test(await b.evaluate(`document.querySelector('#rent-rows tr[data-id="${first.staff_id}"]').innerText`)), 'two weeks of unpaid rent do not show as late');
    let p = (await get('/api/rent')).team.find((x) => x.staff_id === first.staff_id);
    check(p.charged === 450 && p.late === 300 && p.due_today === 150, 'the rent due is not three weeks: ' + JSON.stringify(p));
    // Rent paid: the amount offered is what is due
    await b.click(await b.evaluate(`window.__ct.key(document.querySelector('#rent-rows .rent-btn[data-do="payment"][data-id="${first.staff_id}"]'))`));
    await eventually(async () => b.evaluate(`document.querySelector('.rent-form[data-kind="payment"] [name="amount"]').value === '450'`), 'the payment does not offer what is due');
    await b.clickText('Record the payment');
    await eventually(async () => /Paid up/.test(await b.evaluate(`document.querySelector('#rent-rows tr[data-id="${first.staff_id}"]').innerText`)), 'the payment did not clear the rent');
    check((await get('/api/financial')).some((f) => f.source === 'booth_rent' && f.amount === 450 && !f.staff_id), 'the rent is not in the money ledger as studio income');
    await b.click(await b.evaluate(`window.__ct.key(document.querySelector('#rent-rows .rent-btn[data-do="statement"][data-id="${first.staff_id}"]'))`));
    await eventually(async () => b.evaluate(`(() => { const f = document.getElementById('aftercare-print-frame'); return !!f && (f.srcdoc || '').includes(${JSON.stringify(first.name)}) && /Rent for the week/.test(f.srcdoc); })()`), 'the statement was not printed');
    // the Booth Rent tool takes their rent
    await b.evaluate(`(openBoothRentCalculatorModal(), true)`);
    await eventually(async () => b.evaluate(`(() => { const d = document.getElementById('poli-boothrent-frame').contentDocument; return !!d && !!d.getElementById('crm-team-terms'); })()`), 'the Booth Rent tool does not offer the team');
    await b.evaluate(`(() => { const d = document.getElementById('poli-boothrent-frame').contentDocument; const sel = d.querySelector('#crm-team-terms select'); sel.value = [...sel.options].find((o) => o.textContent === ${JSON.stringify(first.name)}).value; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await eventually(async () => b.evaluate(`[...document.getElementById('poli-boothrent-frame').contentDocument.querySelectorAll('input[type=number]')].some((e) => e.value === '150')`), 'the tool did not take the weekly rent');
  } finally { await fresh.stop(); }
});

// 1.0.70: AI with the studio's own key, against a pretend provider on this computer.
await flow('AI with your own key: the group in Settings; a key saved and never shown back; Try it answers; Write with AI on an enquiry, used in the message panel; How do I...? in Help; Ollama asks for no key; Forget the key', async () => {
  const base = Number(process.env.CLICK_PORT || 3412);
  const http = (await import('node:http')).default;
  const KEY = 'sk-ant-click-777';
  const fakeAi = http.createServer((req, res) => {
    let raw = ''; req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      res.writeHead(req.headers.authorization === 'Bearer ' + KEY || req.headers['x-api-key'] === KEY ? 200 : 401, { 'Content-Type': 'application/json' });
      const answer = raw.includes('Call the person {client}') ? { subject: 'Votre rose', body: 'Bonjour {client}, une petite rose coûte 3000.', missing: [] }
        : raw.includes('Answer from the user guide') ? { found: true, answer: 'Open Settings, then Backup.', section: 2 } : { ok: true, words: 'Hello to the whole team' };
      res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [{ type: 'text', text: JSON.stringify(answer) }],
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 900, output_tokens: 100 } }));
    });
  });
  await new Promise((r) => fakeAi.listen(base + 21, '127.0.0.1', r));
  const fresh = await startFreshServer(base + 20);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    // the pretend provider's address (the Address field is not shown for Anthropic)
    await b.evaluate(`fetch('/api/ai/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base_url: 'http://127.0.0.1:${base + 21}' }) }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof renderAiSettingsCard === 'function'`), 'the page did not load');
    await b.clickText('Settings');
    await eventually(async () => b.evaluate(`(() => { const x = document.querySelector('#settings-list button[data-goto="settings-g-ai"]'); return !!x && x.getBoundingClientRect().width > 0; })()`), 'Settings did not show the AI group in its list');
    await b.clickText('AI (your own key)', '#settings-list');
    await eventually(async () => b.evaluate(`document.getElementById('ai-provider').options.length === 9 && document.getElementById('ai-provider').value === 'anthropic'`), 'the provider list did not fill in');
    check(/cheapest Claude model/.test(await text('#ai-provider-note')), 'no note for Anthropic');
    check(await b.evaluate(`document.querySelectorAll('#ai-features [data-ai-feature]').length === 16 && /never/i.test(document.getElementById('ai-features').innerText)`), 'no feature switches, or no word on what each sends');
    check(await b.evaluate(`document.getElementById('ai-base-box').style.display === 'none' && document.querySelectorAll('.ai-price-box')[0].style.display === 'none'`), 'Anthropic shows an address or prices to fill in');
    await b.type('#ai-key', KEY);
    await b.clickText('Try it', '#ai-settings-form');
    await eventually(async () => /It works/.test(await text('#ai-status')), async () => 'Try it did not work: ' + await text('#ai-status'));
    check(/Hello to the whole team/.test(await text('#ai-status')), 'the answer is not shown');
    await eventually(async () => /Test/.test(await text('#ai-log')) && /Spent this month/.test(await text('#ai-month')), 'the call is not in this month\'s list');
    check(!(await b.evaluate(`document.documentElement.outerHTML.includes(${JSON.stringify(KEY)}) || document.getElementById('ai-key').value !== ''`)), 'the key is shown back in the page');
    check(/Saved/.test(await b.evaluate(`document.getElementById('ai-key').placeholder`)), 'the key field does not say a key is saved');
    // the two features on, with the studio's prices
    await b.evaluate(`(document.querySelectorAll('#ai-features [data-ai-feature]').forEach((c) => c.click()), true)`);
    await b.type('#ai-facts', 'Small tattoo from 3000.');
    await b.clickText('Save', '#ai-settings-form');
    await eventually(async () => (await text('#ai-status')) === 'Saved', async () => 'the features were not saved: ' + await text('#ai-status'));
    // Write with AI on an enquiry: the draft, changed by the person, goes to the message panel
    await b.evaluate(`fetch('/api/enquiries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Marie Dupont', email: 'marie@example.com', language: 'fr' }) }).then(() => true)`);
    await b.clickText('Enquiries');
    await eventually(async () => b.evaluate(`!!document.querySelector('#enquiry-rows .enquiry-open')`), 'the enquiry is not in the list');
    await b.evaluate(`(document.querySelector('#enquiry-rows .enquiry-open').click(), true)`);
    await eventually(async () => b.evaluate(`document.getElementById('enquiry-ai-btn').getBoundingClientRect().width > 0`), 'no Write with AI on the enquiry');
    await b.clickText('Write with AI', '#enquiry-form');
    await eventually(async () => b.evaluate(`document.getElementById('ai-write-modal').style.display === 'flex'`), 'the AI window did not open');
    await b.type('#ai-write-pasted', 'Hi, how much for a small rose?');
    await b.clickText('Write the draft', '#ai-write-modal');
    await eventually(async () => b.evaluate(`document.getElementById('ai-write-body').value === 'Bonjour Marie, une petite rose coûte 3000.'`), async () => 'no draft: ' + await text('#ai-write-status'));
    await b.evaluate(`(document.getElementById('ai-write-body').value += ' A bientôt.', true)`);
    await b.clickText('Use this', '#ai-write-modal');
    await eventually(async () => b.evaluate(`(() => { const p = document.getElementById('compose-message-panel'); const wa = p && p.querySelector('a[href*="wa.me"]'); return !!wa && decodeURIComponent(wa.href).includes('coûte 3000. A bientôt.') && /marie@example\\.com/.test(p.innerText); })()`), 'the changed draft is not in the message panel');
    await eventually(async () => b.evaluate(`fetch('/api/ai/usage').then((r) => r.json()).then((u) => u.calls[0].feature === 'message' && !!u.calls[0].accepted_by)`), 'the log does not say who used the draft');
    await b.evaluate(`(document.getElementById('compose-message-panel').remove(), true)`);
    // How do I...? in Help
    await b.clickText('Settings');
    await b.clickText('Help', '#settings-list');
    await eventually(async () => b.evaluate(`document.getElementById('ai-help-form').getBoundingClientRect().width > 0`), 'no How do I...? in Help');
    await b.type('#ai-help-q', 'How do I make a backup?');
    await b.clickText('Ask', '#ai-help-form');
    await eventually(async () => /Open Settings, then Backup\./.test(await text('#ai-help-answer')) && /From the guide/.test(await text('#ai-help-answer')), async () => 'no answer: ' + await text('#ai-help-answer'));
    await b.clickText('Settings');
    await b.clickText('AI (your own key)', '#settings-list');
    // Ollama: no key, its address, a model to type, prices to enter
    await b.evaluate(`(() => { const s = document.getElementById('ai-provider'); s.value = 'local'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    check(await b.evaluate(`document.getElementById('ai-key-box').style.display === 'none' && document.getElementById('ai-base').value === 'http://localhost:11434/v1' && document.getElementById('ai-model').value === '' && document.querySelectorAll('.ai-price-box')[0].style.display === ''`), 'Ollama does not show its address, or asks for a key');
    check(/nothing leaves the building/.test(await text('#ai-provider-note')), 'no note for Ollama');
    await b.type('#ai-model', 'llama-test');
    await b.clickText('Save', '#ai-settings-form');
    await eventually(async () => (await text('#ai-status')) === 'Saved', async () => 'Ollama was not saved: ' + await text('#ai-status'));
    // back to Anthropic, then Forget the key
    await b.evaluate(`fetch('/api/ai/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: 'anthropic', base_url: 'http://127.0.0.1:${base + 21}' }) }).then(() => true)`);
    await b.evaluate(`(renderAiSettingsCard(), true)`);
    await eventually(async () => b.evaluate(`document.getElementById('ai-forget-btn').style.display === ''`), 'Forget the key is not offered');
    await b.clickText('Forget the key', '#ai-settings-form');
    await eventually(async () => /forgotten/.test(await text('#ai-status')), 'Forget the key did nothing');
    check(!(await b.evaluate(`fetch('/api/ai/settings').then((r) => r.json()).then((s) => s.key_set)`)), 'the key is still saved');
  } finally { await fresh.stop(); fakeAi.close(); }
});

// 1.0.71: Read with AI, against a pretend provider: an invoice into stock, a certificate into the training records,
// an autoclave printout into the sterilisation log; the model for documents and the provider's list in Settings.
await flow('Read with AI: the model for documents and the provider list in Settings; an invoice photo checked and added to stock with its lot; a certificate to the training records; an autoclave printout to the log', async () => {
  const base = Number(process.env.CLICK_PORT || 3412);
  const http = (await import('node:http')).default;
  const fakeAi = http.createServer((req, res) => {
    let raw = ''; req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url.startsWith('/v1/models')) {
        return res.end(JSON.stringify({ data: ['claude-haiku-5-5', 'claude-sonnet-5-5'].map((id) => ({ id, type: 'model', display_name: id, created_at: '2026-01-01T00:00:00Z' })), has_more: false, first_id: 'a', last_id: 'b' }));
      }
      const answer = raw.includes("supplier's invoice") ? { supplier: 'Needle Co', invoice_date: '2026-12-01', currency: 'EUR', unreadable: ['the price of line 2'], lines: [
          { name: 'Click needles 5RL', code: 'CLK-5RL', quantity: 3, lot_number: 'LOT-CLICK-1', exp_date: '2028-01-31', unit_price: 20 },
          { name: 'Click gloves L', code: '', quantity: 4, lot_number: '', exp_date: '', unit_price: null }] }
        : raw.includes('training certificate') ? { person: 'Click Person', title: 'Bloodborne pathogens', provider: 'Red Cross', completed: '2026-02-01', expiry: '2027-02-01', reference: 'C-1', unreadable: [] }
          : { date: '2026-12-10', time: '09:42', cycle_number: 4321, autoclave: 'Statim', temperature_c: 134, pressure_bar: 2.1, minutes: 4, result: 'pass', unreadable: [] };
      res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: JSON.stringify(answer) }],
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 3000, output_tokens: 800 } }));
    });
  });
  await new Promise((r) => fakeAi.listen(base + 23, '127.0.0.1', r));
  const fresh = await startFreshServer(base + 22);
  // a photo of the document, put in the file box as a person would choose it
  const pick = () => b.evaluate(`(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 400, 300); g.fillStyle = '#000'; g.fillText('DOCUMENT', 20, 40);
    return new Promise((ok) => c.toBlob((blob) => { const dt = new DataTransfer(); dt.items.add(new File([blob], 'doc.png', { type: 'image/png' })); document.getElementById('ai-read-file').files = dt.files; ok(true); }, 'image/png')); })()`);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await b.evaluate(`fetch('/api/ai/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base_url: 'http://127.0.0.1:${base + 23}', key: 'sk-ant-click-888', features: { invoice: true, certificate: true, autoclave: true } }) }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof aiRead === 'function' && typeof renderAiSettingsCard === 'function'`), 'the page did not load');
    // Settings, AI: the advice, the provider's own list, the model for documents
    await b.clickText('Settings');
    await b.clickText('AI (your own key)', '#settings-list');
    await eventually(async () => /claude-sonnet-5-5/.test(await text('#ai-doc-advice')), 'no advice on the model for documents');
    await b.clickText('List the models', '#ai-settings-form');
    await eventually(async () => b.evaluate(`document.querySelectorAll('#ai-model-list option').length === 2`), async () => "the provider's models are not offered: " + await text('#ai-status'));
    await b.type('#ai-doc-model', 'claude-sonnet-5-5');
    await b.clickText('Save', '#ai-settings-form');
    await eventually(async () => (await text('#ai-status')) === 'Saved', async () => 'not saved: ' + await text('#ai-status'));
    check(await b.evaluate(`fetch('/api/ai/settings').then((r) => r.json()).then((s) => s.doc_model === 'claude-sonnet-5-5' && s.doc_price_known)`), 'the model for documents was not saved');
    // an invoice: read, one line changed by the person, added to stock
    await b.clickText('Inventory');
    await eventually(async () => b.evaluate(`document.getElementById('ai-read-invoice-btn').getBoundingClientRect().width > 0`), 'no Read an invoice with AI in Inventory');
    await b.clickText('Read an invoice with AI');
    await eventually(async () => b.evaluate(`document.getElementById('ai-read-modal').style.display === 'flex'`), 'the reading window did not open');
    await pick();
    await b.clickText('Read it', '#ai-read-modal');
    await eventually(async () => b.evaluate(`document.querySelectorAll('.ai-read-line').length === 2 && !!document.querySelector('#ai-read-preview img')`), async () => 'the invoice was not read: ' + await text('#ai-read-status'));
    check(/price of line 2/.test(await text('#ai-read-unreadable')), 'what could not be read is not said');
    await b.evaluate(`(document.querySelectorAll('.ai-read-line')[1].querySelector('.ai-l-qty').value = '5', true)`);
    await b.clickText('Save', '#ai-read-modal');
    await eventually(async () => b.evaluate(`document.getElementById('ai-read-modal').style.display === 'none'`), async () => 'the delivery was not added: ' + await text('#ai-read-status'));
    await eventually(async () => b.evaluate(`fetch('/api/inventory').then((r) => r.json()).then((l) => l.some((i) => i.name === 'Click needles 5RL' && i.quantity === 3 && i.lot_number === 'LOT-CLICK-1') && l.some((i) => i.name === 'Click gloves L' && i.quantity === 5))`), 'the stock is not what was checked');
    await eventually(async () => (await text('#lots-tbody')).includes('LOT-CLICK-1'), 'the new lot is not in the lots list');
    check(await b.evaluate(`fetch('/api/ai/usage').then((r) => r.json()).then((u) => u.calls[0].feature === 'invoice' && u.calls[0].model === 'claude-sonnet-5-5' && !!u.calls[0].accepted_by)`), 'the AI log does not show the invoice, its model and who saved it');
    // a certificate, from Team
    await b.clickText('Team');
    await eventually(async () => b.evaluate(`document.getElementById('ai-read-certificate-btn').getBoundingClientRect().width > 0`), 'no Read a certificate with AI in Team');
    await b.clickText('Read a certificate with AI');
    await pick();
    await b.clickText('Read it', '#ai-read-modal');
    await eventually(async () => b.evaluate(`!!document.getElementById('ai-read-person') && document.getElementById('ai-read-person').value === 'Click Person'`), async () => 'the certificate was not read: ' + await text('#ai-read-status'));
    await b.clickText('Save', '#ai-read-modal');
    await eventually(async () => b.evaluate(`fetch('/api/compliance/records').then((r) => r.json()).then((x) => x.training.some((t) => t.name === 'Click Person' && t.expiry === '2027-02-01'))`), 'the certificate is not in the training records');
    // an autoclave printout, from Compliance
    await b.clickText('Compliance');
    await eventually(async () => b.evaluate(`document.getElementById('ai-read-autoclave-btn').getBoundingClientRect().width > 0`), 'no Read a printout with AI in Compliance');
    await b.clickText('Read a printout with AI');
    await pick();
    await b.clickText('Read it', '#ai-read-modal');
    await eventually(async () => b.evaluate(`!!document.getElementById('ai-read-cycle') && document.getElementById('ai-read-cycle').value === '4321'`), async () => 'the printout was not read: ' + await text('#ai-read-status'));
    await b.clickText('Save', '#ai-read-modal');
    await eventually(async () => b.evaluate(`fetch('/api/compliance/records').then((r) => r.json()).then((x) => x.cycles.some((c) => c.batch === '4321' && c.date === '2026-12-10'))`), 'the cycle is not in the sterilisation log');
  } finally { await fresh.stop(); fakeAi.close(); }
});

// 1.0.72: Read with AI into a tool: an ink label into the US Tattoo Ink Checker's box, a receipt into the Tax
// Deduction Tracker's expense form; the tool keeps its own verdict and its own Add button.
await flow('Read with AI into a tool: an ink label photo fills the ink checker, a receipt photo fills the expense form; nothing is saved by the reading', async () => {
  const base = Number(process.env.CLICK_PORT || 3412);
  const http = (await import('node:http')).default;
  const fakeAi = http.createServer((req, res) => {
    let raw = ''; req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      const answer = raw.includes('ink bottle label') ? { product: 'Brand X, Triple Black', ingredients: 'Aqua\nCI 77266 (1333-86-4)\nGlycerin', unreadable: [] }
        : { date: '2026-12-12', total: 42.5, currency: 'EUR', supplier: 'Click Supply', description: 'Gloves', receipt_ref: 'R-9', unreadable: [] };
      res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: JSON.stringify(answer) }],
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 2000, output_tokens: 300 } }));
    });
  });
  await new Promise((r) => fakeAi.listen(base + 25, '127.0.0.1', r));
  const fresh = await startFreshServer(base + 24);
  const pick = () => b.evaluate(`(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 300, 200);
    return new Promise((ok) => c.toBlob((blob) => { const dt = new DataTransfer(); dt.items.add(new File([blob], 'doc.png', { type: 'image/png' })); document.getElementById('ai-read-file').files = dt.files; ok(true); }, 'image/png')); })()`);
  const inFrame = (key, expr) => b.evaluate(`(() => { const d = document.getElementById('poli-${key}-frame').contentDocument; return d && (${expr}); })()`);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await b.evaluate(`fetch('/api/ai/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base_url: 'http://127.0.0.1:${base + 25}', key: 'sk-ant-click-999', features: { inklabel: true, receipt: true } }) }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof aiRead === 'function' && typeof openUsTattooInkCheckerModal === 'function'`), 'the page did not load');
    // the ink checker
    await b.evaluate(`(openUsTattooInkCheckerModal(), true)`);
    await eventually(async () => inFrame('usinkcheck', `!!d.querySelector('#sds-text-input')`), 'the US ink checker did not load');
    await b.clickText('Read with AI', '#poli-usinkcheck-modal');
    await pick();
    await b.clickText('Read it', '#ai-read-modal');
    await eventually(async () => b.evaluate(`!!document.getElementById('ai-read-ingredients') && /CI 77266/.test(document.getElementById('ai-read-ingredients').value)`), async () => 'the label was not read: ' + await text('#ai-read-status'));
    await b.clickText('Put in the tool', '#ai-read-modal');
    await sleep(600);   // a React box the tool did not take would be set back by now
    check(await inFrame('usinkcheck', `/CI 77266 \\(1333-86-4\\)/.test(d.querySelector('#sds-text-input').value)`), 'the ingredients are not in the ink checker');
    await b.evaluate(`(closeUsTattooInkCheckerModal(), true)`);
    // the other two ink tools: the box the reading fills is there when the tool opens
    for (const [key, open, close, sel] of [['inkdecoder', 'openInkIngredientDecoderModal', 'closeInkIngredientDecoderModal', '#ink_label_raw_input'], ['seainkcheck', 'openSeaTattooInkCheckerModal', 'closeSeaTattooInkCheckerModal', 'textarea']]) {
      await b.evaluate(`(${open}(), true)`);
      await eventually(async () => inFrame(key, `!!d.querySelector('${sel}') && d.querySelector('${sel}').getBoundingClientRect().width > 0`), `the box to fill is not on the first screen of ${key}`);
      await b.evaluate(`(${close}(), true)`);
    }
    // the expense form
    await b.evaluate(`(openTaxDeductionTrackerModal(), true)`);
    await eventually(async () => inFrame('taxtracker', `!!d.querySelector('#expense-amount')`), 'the Tax Deduction Tracker did not load');
    await b.clickText('Read with AI', '#poli-taxtracker-modal');
    await pick();
    await b.clickText('Read it', '#ai-read-modal');
    await eventually(async () => b.evaluate(`!!document.getElementById('ai-read-total') && document.getElementById('ai-read-total').value === '42.5'`), async () => 'the receipt was not read: ' + await text('#ai-read-status'));
    await b.clickText('Put in the tool', '#ai-read-modal');
    check(await inFrame('taxtracker', `d.querySelector('#expense-amount').value === '42.5' && d.querySelector('#expense-supplier').value === 'Click Supply' && d.querySelector('#expense-date').value === '2026-12-12' && d.querySelector('#expense-receipt-ref').value === 'R-9'`), 'the receipt is not in the expense form');
    check(await b.evaluate(`fetch('/api/app-data').then((r) => r.json()).then((a) => !Object.keys(a).some((k) => /^poli-tax-tracker/.test(k)))`), 'the reading saved an expense by itself');
    check(await b.evaluate(`fetch('/api/ai/usage').then((r) => r.json()).then((u) => u.calls[0].feature === 'receipt' && !!u.calls[0].accepted_by)`), 'the AI log does not show who used the receipt');
  } finally { await fresh.stop(); fakeAi.close(); }
});

// 1.0.76, Group A: Read with AI into five more tools; the Sharps tracker's needs its collection window open first.
await flow('Read with AI into five more tools: REACH checker, material certificate checker, BBP tracker, maintenance logbook, sharps tracker; nothing saved by the reading', async () => {
  const base = Number(process.env.CLICK_PORT || 3412);
  const http = (await import('node:http')).default;
  const fakeAi = http.createServer((req, res) => {
    let raw = ''; req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const answer = raw.includes('ink bottle label') ? { product: 'Brand X', ingredients: 'Aqua\nCI 77266 (1333-86-4)', unreadable: [] }
        : raw.includes('body jewellery packet') ? { text: 'ASTM F136\nTi-6Al-4V ELI\nHeat 4471-B', unreadable: [] }
        : raw.includes('training certificate') ? { person: 'Mali Click', title: 'Bloodborne pathogens', provider: 'Safe Course Ltd', completed: '2026-11-02', expiry: '2027-11-02', reference: 'BBP-7', unreadable: [] }
        : raw.includes('repair invoice') ? { date: '2026-12-03', machine: 'Rotary R1', work: 'Motor replaced', parts: 'Motor, bearing', cost: 85, supplier: 'Machine Fix', unreadable: [] }
        : { date: '2026-12-10', carrier: 'Clean Waste Co', reference: 'CN-5512', weight: '2.4 kg', cost: 30, unreadable: [] };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: JSON.stringify(answer) }],
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 2000, output_tokens: 300 } }));
    });
  });
  await new Promise((r) => fakeAi.listen(base + 31, '127.0.0.1', r));
  const fresh = await startFreshServer(base + 30);
  const pick = () => b.evaluate(`(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 300, 200);
    return new Promise((ok) => c.toBlob((blob) => { const dt = new DataTransfer(); dt.items.add(new File([blob], 'doc.png', { type: 'image/png' })); document.getElementById('ai-read-file').files = dt.files; ok(true); }, 'image/png')); })()`);
  const inFrame = (key, expr) => b.evaluate(`(() => { const d = document.getElementById('poli-${key}-frame').contentDocument; return d && (${expr}); })()`);
  const readInto = async (key, open, ready, field, value) => {
    await b.evaluate(`(${open}(), true)`);
    await eventually(async () => inFrame(key, `!!d.querySelector('${ready}')`), `${key} did not load`);
    await b.clickText('Read with AI', `#poli-${key}-modal`);
    await pick();
    await b.clickText('Read it', '#ai-read-modal');
    await eventually(async () => b.evaluate(`!!document.getElementById('ai-read-${field}') && document.getElementById('ai-read-${field}').value === ${JSON.stringify(value)}`), async () => `${key}: not read: ` + await text('#ai-read-status'));
    await b.clickText('Put in the tool', '#ai-read-modal');
    await sleep(600);   // a box the tool did not take would be set back by now
  };
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await b.evaluate(`fetch('/api/ai/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base_url: 'http://127.0.0.1:${base + 31}', key: 'sk-ant-click-999', features: { inklabel: true, packet: true, certificate: true, service: true, collection: true } }) }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof aiRead === 'function' && typeof openReachSvhcCheckerModal === 'function'`), 'the page did not load');
    // REACH: its bulk tab opened, the ingredients in its box
    await readInto('svhccheck', 'openReachSvhcCheckerModal', '#bulk-input', 'ingredients', 'Aqua\nCI 77266 (1333-86-4)');
    check(await inFrame('svhccheck', `/CI 77266/.test(d.querySelector('#bulk-input').value) && d.querySelector('#bulk-input').getBoundingClientRect().width > 0`), 'the ingredients are not in the REACH bulk box, or its tab is not open');
    await b.evaluate(`(closeReachSvhcCheckerModal(), true)`);
    // Material certificate checker: the printed words in its phrasing box
    await readInto('materialcert', 'openMaterialCertificationCheckerModal', '#product-claim', 'text', 'ASTM F136\nTi-6Al-4V ELI\nHeat 4471-B');
    check(await inFrame('materialcert', `/ASTM F136/.test(d.querySelector('#product-claim').value)`), 'the packet text is not in the material checker');
    await b.evaluate(`(closeMaterialCertificationCheckerModal(), true)`);
    // BBP tracker: name, date, provider
    await readInto('bbptraining', 'openBbpTrainingTrackerModal', '#staff-name', 'person', 'Mali Click');
    check(await inFrame('bbptraining', `d.querySelector('#staff-name').value === 'Mali Click' && d.querySelector('#training-date').value === '2026-11-02' && d.querySelector('#training-provider').value === 'Safe Course Ltd'`), 'the certificate did not fill the BBP form');
    await b.evaluate(`(closeBbpTrainingTrackerModal(), true)`);
    // Maintenance logbook: date, work, parts, cost
    await readInto('maintlog', 'openMachineMaintenanceLogbookModal', '#entry-date', 'work', 'Motor replaced');
    check(await inFrame('maintlog', `d.querySelector('#entry-date').value === '2026-12-03' && d.querySelector('#entry-notes').value === 'Motor replaced' && d.querySelector('#entry-parts').value === 'Motor, bearing' && d.querySelector('#entry-cost').value === '85'`), 'the repair invoice did not fill the service entry');
    await b.evaluate(`(closeMachineMaintenanceLogbookModal(), true)`);
    // Sharps tracker: refused until the collection window is open, then filled
    await b.evaluate(`(openSharpsDisposalTrackerModal(), true)`);
    await eventually(async () => inFrame('sharpstracker', `typeof d.defaultView.promptCollectContainer === 'function'`), 'the sharps tracker did not load');
    await b.clickText('Read with AI', '#poli-sharpstracker-modal');
    await sleep(400);
    check(!(await shown('ai-read-modal')), 'Read with AI opened with no collection window to fill');
    await inFrame('sharpstracker', `(d.defaultView.eval("containers.push({ id: 'c-click', station: 'Room 1', containerRef: 'S-1', dateOpened: '2026-12-01', status: 'sealed' }); promptCollectContainer('c-click')"), true)`);
    await eventually(async () => inFrame('sharpstracker', `!!d.querySelector('#modal-collect-date')`), 'the collection window did not open');
    await b.clickText('Read with AI', '#poli-sharpstracker-modal');
    await pick();
    await b.clickText('Read it', '#ai-read-modal');
    await eventually(async () => b.evaluate(`!!document.getElementById('ai-read-reference') && document.getElementById('ai-read-reference').value === 'CN-5512'`), async () => 'the collection note was not read: ' + await text('#ai-read-status'));
    await b.clickText('Put in the tool', '#ai-read-modal');
    check(await inFrame('sharpstracker', `d.querySelector('#modal-collect-date').value === '2026-12-10' && d.querySelector('#modal-carrier').value === 'Clean Waste Co' && d.querySelector('#modal-ref').value === 'CN-5512' && d.querySelector('#modal-weight').value === '2.4 kg' && d.querySelector('#modal-cost').value === '30'`), 'the collection note did not fill the collection window');
    await b.evaluate(`(closeSharpsDisposalTrackerModal(), true)`);
    check(await b.evaluate(`fetch('/api/ai/usage').then((r) => r.json()).then((u) => u.calls.length === 5 && u.calls.every((c) => !!c.accepted_by))`), 'the AI log does not show the five readings, each accepted');
  } finally { await fresh.stop(); fakeAi.close(); }
});

// 1.0.76, Group B: Say it in words sets a tool's own settings (lists and choice buttons); the tool calculates.
await flow('Say it in words: the AI picks among the tool\'s own choices, the CRM sets them, the tool calculates (price estimator, needle selector, power supply troubleshooter, coverage calculator)', async () => {
  const base = Number(process.env.CLICK_PORT || 3412);
  const http = (await import('node:http')).default;
  let lastSettings = '';
  const fakeAi = http.createServer((req, res) => {
    let raw = ''; req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const user = JSON.parse(raw).messages[0].content;
      lastSettings = user;
      const said = user.slice(user.indexOf('Description: ') + 13).toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4);
      const answer = {};
      for (const line of user.split('\n').filter((l) => /^- f\d+: /.test(l))) {
        const key = line.slice(2, line.indexOf(':'));
        const choices = [...line.matchAll(/"([^"]*)" = ([^;]*)/g)].map((m) => [m[1], m[2].toLowerCase()]);
        const hit = choices.find(([, t]) => said.some((w) => t.includes(w)));
        const hours = /hour/i.test(line) && user.match(/Description: .*?(\d+) hours/);
        answer[key] = choices.length ? (hit ? hit[0] : '') : hours ? Number(hours[1]) : null;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: JSON.stringify(answer) }],
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 900, output_tokens: 80 } }));
    });
  });
  await new Promise((r) => fakeAi.listen(base + 33, '127.0.0.1', r));
  const fresh = await startFreshServer(base + 32);
  const inFrame = (key, expr) => b.evaluate(`(() => { const d = document.getElementById('poli-${key}-frame').contentDocument; return d && (${expr}); })()`);
  const say = async (key, words) => {
    await b.clickText('Say it in words', `#poli-${key}-modal`);
    await b.type(`#poli-${key}-words-text`, words);
    await b.clickText('Fill the tool', `#poli-${key}-words`);
    await eventually(async () => /check every setting/.test(await text(`#poli-${key}-words-status`)), async () => `${key}: not set: ` + await text(`#poli-${key}-words-status`));
  };
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof openNeedleSelectorModal === 'function'`), 'the page did not load');
    await b.evaluate(`(openNeedleSelectorModal(), true)`);
    check(!(await shown('poli-needleselector-ai-words')), 'Say it in words shows while its switch is off');
    await b.evaluate(`(closeNeedleSelectorModal(), true)`);
    await b.evaluate(`fetch('/api/ai/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base_url: 'http://127.0.0.1:${base + 33}', key: 'sk-ant-click-999', features: { words: true } }) }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof openNeedleSelectorModal === 'function'`), 'the page did not reload');
    // Needle selector: its three lists
    await b.evaluate(`(openNeedleSelectorModal(), true)`);
    await eventually(async () => inFrame('needleselector', `!!d.querySelector('#technique') && d.querySelector('#technique').options.length > 2`), 'the needle selector did not load');
    await say('needleselector', 'Shading, realism portrait, thin delicate wrist');
    check(await inFrame('needleselector', `d.querySelector('#technique').value === 'shading' && d.querySelector('#style').value === 'realism' && d.querySelector('#skin-type').value === 'thin'`),
      'the needle selector was not set: ' + await inFrame('needleselector', `[d.querySelector('#technique').value, d.querySelector('#style').value, d.querySelector('#skin-type').value].join()`));
    check(/Choices: /.test(lastSettings) && !/language/i.test(lastSettings), 'the settings sent were not the tool\'s own lists');
    await b.evaluate(`(closeNeedleSelectorModal(), true)`);
    // Price estimator (React): a list and five groups of choice buttons; its estimate changes
    await b.evaluate(`(openTattooPriceEstimatorModal(), true)`);
    await eventually(async () => inFrame('price-estimator', `!!d.querySelector('#region-select-input')`), 'the price estimator did not load');
    const before = await inFrame('price-estimator', `d.body.innerText`);
    await say('price-estimator', 'London, large piece, full colour, senior artist');
    check(await inFrame('price-estimator', `d.querySelector('#region-select-input').value === 'london'`), 'the region was not set in the price estimator');
    check((await inFrame('price-estimator', `d.body.innerText`)) !== before, 'the price estimator did not change with the settings');
    check((lastSettings.match(/^- f\d+: /gm) || []).length === 6, 'the price estimator did not send its list and its five groups: ' + lastSettings.slice(0, 300));
    await b.evaluate(`(closeTattooPriceEstimatorModal(), true)`);
    // Power supply troubleshooter: the symptom is opened in its own fault tree
    await b.evaluate(`(openPowerSupplyTroubleshooterModal(), true)`);
    await eventually(async () => inFrame('psutrouble', `!!d.querySelector('#step-options button')`), 'the troubleshooter did not load');
    const step = await inFrame('psutrouble', `d.querySelector('#step-options').innerText`);
    await say('psutrouble', 'The machine keeps overheating');
    await eventually(async () => (await inFrame('psutrouble', `d.querySelector('#step-options') ? d.querySelector('#step-options').innerText : ''`)) !== step, 'the troubleshooter did not open the symptom');
    await b.evaluate(`(closePowerSupplyTroubleshooterModal(), true)`);
    // Coverage calculator: lists and a number box
    await b.evaluate(`(openCoverageCalculatorModal(), true)`);
    await eventually(async () => inFrame('coverage', `!!d.querySelector('#work-speed') && d.querySelector('#work-speed').getBoundingClientRect().width > 0`), 'the coverage calculator did not load');
    await say('coverage', 'Whip, slow, 3 hours');
    check(await inFrame('coverage', `d.querySelector('#technique').value === 'whip-shading' && d.querySelector('#work-speed').value === 'slow' && d.querySelector('#session-hours').value === '3'`),
      'the coverage calculator was not set: ' + await inFrame('coverage', `[d.querySelector('#technique').value, d.querySelector('#work-speed').value, d.querySelector('#session-hours').value].join()`));
    await b.evaluate(`(closeCoverageCalculatorModal(), true)`);
  } finally { await fresh.stop(); fakeAi.close(); }
});

// 1.0.74: Ask the records on the Dashboard (the AI picks the question, the CRM's lists answer, a client opens), and
// In plain words on the Month report (a made-up number is refused).
await flow('Ask the records and In plain words: the question the CRM understood, the answer from the records, a client opened; a summary with a made-up number refused', async () => {
  const base = Number(process.env.CLICK_PORT || 3412);
  const http = (await import('node:http')).default;
  let madeUp = false;
  const fakeAi = http.createServer((req, res) => {
    let raw = ''; req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const user = JSON.parse(raw).messages[0].content;
      let answer;
      if (/^Today: /.test(user)) {
        const today = user.slice(7, 17), d = (n) => { const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
        answer = /cake/.test(user) ? { question: 'none', lot: '', what: '', from: '', to: '', name: '', service: '' }
          : { question: 'appointments', lot: '', what: '', from: d(-60), to: d(60), name: '', service: '' };
      } else {
        const facts = JSON.parse(user.slice(user.indexOf('{')));
        answer = { text: madeUp ? 'Takings rose 987654%.' : `Takings were ${facts.this_month.takings}, with ${facts.this_month.appointments} appointments.` };
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: JSON.stringify(answer) }],
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 500, output_tokens: 60 } }));
    });
  });
  await new Promise((r) => fakeAi.listen(base + 27, '127.0.0.1', r));
  const fresh = await startFreshServer(base + 26);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`!!document.getElementById('ai-ask-form') && typeof askTheRecords === 'function'`), 'the page did not load');
    check(!(await shown('ai-ask-form')), 'Ask the records shows while its switch is off');
    await b.evaluate(`fetch('/api/ai/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base_url: 'http://127.0.0.1:${base + 27}', key: 'sk-ant-click-999', features: { ask: true, month: true } }) }).then(() => true)`);
    await reloadPage();
    await b.evaluate(`(navigateToDestination('dashboard'), true)`);
    await eventually(async () => shown('ai-ask-form'), 'Ask the records did not show once switched on');
    // a question the records cannot answer: said plainly, with examples
    await b.evaluate(`(document.getElementById('ai-ask-q').value = 'Is there cake?', true)`);
    await b.clickText('Ask', '#ai-ask-form');
    await eventually(async () => /cannot answer/.test(await text('#ai-ask-answer')) && /Stock running low/.test(await text('#ai-ask-answer')), async () => 'no "cannot answer" with examples: ' + await text('#ai-ask-answer'));
    // a question it can answer: what it understood first, then the rows from the appointments list
    await b.evaluate(`(document.getElementById('ai-ask-q').value = 'Appointments around now', true)`);
    await b.clickText('Ask', '#ai-ask-form');
    await eventually(async () => /^Appointments from \d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2}/.test(await text('#ai-ask-answer')) && b.evaluate(`document.querySelectorAll('#ai-ask-rows tbody tr').length > 0`),
      async () => 'the appointments did not show: ' + await text('#ai-ask-answer'));
    const name = await b.evaluate(`document.querySelector('#ai-ask-rows .ai-ask-client').textContent`);
    await b.evaluate(`(document.querySelector('#ai-ask-rows .ai-ask-client').click(), true)`);
    await eventually(async () => shown('client-profile-modal-overlay'), 'a client in the answer did not open');
    await eventually(async () => (await text('#client-profile-name')) === name, async () => `the wrong client opened: ${await text('#client-profile-name')}, not ${name}`);
    await b.evaluate(`(closeClientProfileModal ? closeClientProfileModal() : document.getElementById('client-profile-modal-overlay').style.display = 'none', true)`);
    // the month in plain words, on Finance
    await b.evaluate(`(navigateToDestination('finance'), true)`);
    const month = await b.evaluate(`new Date().toLocaleDateString('sv').slice(0, 7)`);
    await b.evaluate(`(document.getElementById('month-report-month').value = '${month}', true)`);
    check(await shown('month-report-words-btn'), 'In plain words is not on the Month report');
    await b.clickText('In plain words', '#month-report-card');
    await eventually(async () => /^Takings were [\d.]+, with \d+ appointments\./.test(await text('#month-report-words')), async () => 'no summary: ' + await text('#month-report-words'));
    madeUp = true;
    await b.clickText('In plain words', '#month-report-card');
    await eventually(async () => /not in the report/.test(await text('#month-report-words')), async () => 'a made-up number was shown: ' + await text('#month-report-words'));
  } finally { await fresh.stop(); fakeAi.close(); }
});

await flow('Tidy, Translate and Message to enquiry: hidden while off; a tidied note with Undo; a translated sheet marked until checked; a message filling a new enquiry', async () => {
  const base = Number(process.env.CLICK_PORT || 3412);
  const http = (await import('node:http')).default;
  const fakeAi = http.createServer((req, res) => {
    let raw = ''; req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const user = JSON.parse(raw).messages[0].content;
      let answer;
      if (/^Into: /.test(user)) {
        const sheet = JSON.parse(user.slice(user.indexOf('{')));
        answer = { title: 'Soins du tatouage (IA)', description: sheet.description, steps: sheet.steps.map((s) => 'FR: ' + s) };
      } else if (/Instagram/.test(user)) {
        answer = { name: 'Lena', email: 'lena.k@example.com', phone: '', language: 'de', wants: 'Ein kleiner Lotus am Handgelenk', source: 'Instagram', notes: '' };
      } else {
        answer = { text: '3RL on the wrist. Back in 6 weeks.' };
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: JSON.stringify(answer) }],
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 500, output_tokens: 60 } }));
    });
  });
  await new Promise((r) => fakeAi.listen(base + 29, '127.0.0.1', r));
  const fresh = await startFreshServer(base + 28);
  try {
    await b.goto(fresh.url);
    await b.evaluate(`fetch('/api/access/skip', { method: 'POST' }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof aiIntake === 'function' && typeof openNewAppointmentModal === 'function'`), 'the page did not load');
    check(!(await shown('aftercare-translate-btn')), 'Translate with AI shows while its switch is off');
    await b.evaluate(`fetch('/api/ai/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base_url: 'http://127.0.0.1:${base + 29}', key: 'sk-ant-click-999', features: { tidy: true, translate: true, intake: true } }) }).then(() => true)`);
    await reloadPage();
    await eventually(async () => b.evaluate(`typeof openNewAppointmentModal === 'function'`), 'the page did not reload');
    // Tidy with AI under the appointment notes, and Undo
    const note = 'so um 3RL on the wrist ehm back in 6 weeks';
    await b.evaluate(`(openNewAppointmentModal(), true)`);
    await b.type('#new-appt-notes', note);
    await eventually(async () => shown('new-appt-notes-tidy'), 'Tidy with AI did not show under the appointment notes');
    await b.clickText('Tidy with AI', '#new-appt-notes-tidy');
    await eventually(async () => (await b.evaluate(`document.getElementById('new-appt-notes').value`)) === '3RL on the wrist. Back in 6 weeks.', 'the note was not tidied');
    await b.clickText('Undo', '#new-appt-notes-tidy');
    check((await b.evaluate(`document.getElementById('new-appt-notes').value`)) === note, 'Undo did not put the note back');
    await b.evaluate(`(closeNewAppointmentModal(), true)`);
    // Translate with AI in Settings, Aftercare sheets: unsaved, then saved unchecked, then checked
    await b.clickText('Settings');
    await eventually(async () => b.evaluate(`document.getElementById('aftercare-edit-template').options.length > 0`), 'the aftercare sheet editor is empty');
    await b.evaluate(`(() => { const t = document.getElementById('aftercare-edit-template'); t.value = 'tattoo'; t.dispatchEvent(new Event('change')); const l = document.getElementById('aftercare-edit-lang'); l.value = 'fr'; l.dispatchEvent(new Event('change')); })()`);
    check(await shown('aftercare-translate-btn'), 'Translate with AI is not in the sheet editor');
    check(await b.evaluate(`document.getElementById('aftercare-edit-checked').checked`), 'the sheet that came with the CRM is not shown as checked');
    await b.clickText('Translate with AI');
    await eventually(async () => (await b.evaluate(`document.getElementById('aftercare-edit-title').value`)) === 'Soins du tatouage (IA)', 'the translation did not fill the editor');
    check(!(await b.evaluate(`document.getElementById('aftercare-edit-checked').checked`)), 'an AI translation is ticked as checked');
    const api = async (p) => b.evaluate(`fetch(${JSON.stringify(p)}).then((r) => r.json())`);
    check(!(await api('/api/aftercare/templates')).find((t) => t.id === 'tattoo').translations.fr.unchecked, 'the translation was saved before Save sheet');
    await b.evaluate(`(document.getElementById('aftercare-edit-template').options[0].dataset.old = '1', true)`);   // gone once the editor is drawn again after saving
    await b.clickText('Save sheet');
    await eventually(async () => (await api('/api/aftercare/templates')).find((t) => t.id === 'tattoo').translations.fr.unchecked === true, 'the saved AI translation is not marked unchecked');
    await eventually(async () => b.evaluate(`!document.querySelector('#aftercare-edit-template option[data-old]')`), 'the editor was not drawn again after saving');
    // ticked and saved in one go: the box is drawn again (unticked) by any refresh of the editor in between
    await b.evaluate(`(document.getElementById('aftercare-edit-checked').checked = true, saveAftercareSheet().then(() => true))`);
    await eventually(async () => !(await api('/api/aftercare/templates')).find((t) => t.id === 'tattoo').translations.fr.unchecked, 'ticking Checked did not clear the mark');
    // Message to enquiry: on a new enquiry only, fills the form, saves nothing
    await b.clickText('Enquiries');
    await b.clickText('New enquiry');
    await eventually(async () => shown('enquiry-intake'), 'the message box is not on a new enquiry');
    await b.type('#enquiry-intake-text', 'Hallo! Lena hier, ich habe euch auf Instagram gesehen. Ein kleiner Lotus am Handgelenk? lena.k@example.com');
    await b.clickText('Fill with AI', '#enquiry-intake');
    await eventually(async () => (await b.evaluate(`document.getElementById('enquiry-name').value`)) === 'Lena', 'the message did not fill the enquiry');
    check((await b.evaluate(`[document.getElementById('enquiry-email').value, document.getElementById('enquiry-language').value].join()`)) === 'lena.k@example.com,de', 'the e-mail or language was not filled');
    check(!(await api('/api/enquiries')).length, 'Fill with AI saved an enquiry');
  } finally { await fresh.stop(); fakeAi.close(); }
});

await flow('Duration Report: Quick Export opens in front of the report, can be clicked, with the report chosen (1.0.95)', async () => {
  await reloadPage();
  await eventually(async () => b.evaluate(`typeof openSessionDurationReportModal === 'function'`), 'the page did not load');
  await b.evaluate(`(openSessionDurationReportModal(), true)`);
  await b.clickText('Quick Export (Alt+E)', '#session-duration-report-modal-overlay');
  await eventually(async () => shown('quick-table-export-modal-overlay'), 'the export window did not open');
  // waited for: the window grows into place while it opens
  await eventually(async () => b.evaluate(`[...document.querySelectorAll('#quick-table-export-modal-overlay button')].every((x) => { const r = x.getBoundingClientRect(); return x.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })`), 'the export window is behind the report');
  check((await b.evaluate(`document.getElementById('quick-export-target-select').value`)) === 'session-duration-breakdown-table', 'the report is not the list chosen');
  await b.evaluate(`(closeQuickTableExportModal(), forceHideModal('session-duration-report-modal-overlay'), true)`);
});

await flow('A busy studio (1.0.98): the Activity list once each and translated, orders for the right supplier, no empty windows', async () => {
  const post = (p, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  await post('/api/clients', { name: 'Once Only' });
  const suppliers = (await api('/api/inventory/suppliers')), names = (Array.isArray(suppliers) ? suppliers : suppliers.suppliers).map((s) => s.name);
  await post('/api/inventory', { name: 'Nearly gone', quantity: 1, reorder_point: 5, supplier: names[names.length - 1] });
  await reloadPage();
  const line = (t) => b.evaluate(`[...document.querySelectorAll('#activity-feed-list .activity-stream-item')].filter((e) => e.textContent.includes(${JSON.stringify(t)})).length`);
  await eventually(async () => (await line('New Client: Once Only')) === 1, 'a new client is not in the Activity list exactly once');
  const newest = (await api('/api/activity-logs?limit=1'))[0];
  check(Math.abs(Date.now() - Date.parse(newest.timestamp)) < 120000, 'the newest activity has the wrong time: ' + newest.timestamp);
  await b.evaluate(`(switchStudioLanguage('fr'), true)`);
  await eventually(async () => (await line('Nouveau client: Once Only')) === 1, 'the Activity list stays in English');
  await b.evaluate(`(switchStudioLanguage('en'), true)`);
  // a supplier's order holds that supplier's items, or items with no known supplier
  await b.evaluate(`(openPOModal(), true)`);
  await eventually(async () => b.evaluate(`poState.items.length > 0`), 'the order window opens without anything to order');
  const wrong = await b.evaluate(`[...document.getElementById('po-supplier-select').options].filter((o) => { document.getElementById('po-supplier-select').value = o.value; onPOSupplierChange(); const s = poState.suppliers.find((x) => String(x.id) === o.value); return poState.items.some((i) => { const it = poState.all.find((a) => a.name === i.name); return poSupplier(it) && poSupplier(it) !== s; }); }).map((o) => o.textContent)`);
  check(!wrong.length, "an order lists another supplier's items: " + wrong);
  await b.evaluate(`(forceHideModal('po-modal'), openSessionDurationReportModal(), true)`);
  await eventually(async () => b.evaluate(`document.getElementById('modal-shift-overview-grid').children.length === 7`), 'the 7-day grid stays on Loading');
  await b.evaluate(`(forceHideModal('session-duration-report-modal-overlay'), true)`);
  // a phone: the client's timeline keeps its height, and the healing groups are not small boxes that scroll
  // its own appointment: by now the flows before may have removed every other one
  const phoneClient = { client_id: (await api('/api/clients')).find((c) => c.name === 'Once Only').id };
  await post('/api/appointments', { client_id: phoneClient.client_id, datetime: new Date(Date.now() + 40 * 864e5).toISOString(), duration_minutes: 60, service_type: 'Timeline', force: true });
  await b.size(390, 800);
  await b.evaluate(`(openClientProfileModal(${phoneClient.client_id}), true)`);
  await eventually(async () => b.evaluate(`((document.querySelector('#client-profile-modal-body #d3-client-appointment-timeline svg') || document.body).getBoundingClientRect().height | 0) === 120`), 'the timeline is squeezed on a phone');
  await b.evaluate(`(closeClientProfileModal(), openAftercarePipelineModal(), true)`);
  await sleep(600);
  check(await b.evaluate(`[...document.querySelectorAll('.pipeline-group')].every((e) => e.scrollHeight <= e.clientHeight + 1)`), 'a healing group is squeezed on a phone');
  await b.evaluate(`(forceHideModal('aftercare-pipeline-modal-overlay'), true)`);
  await b.desktop();
  check(!/chart active/.test(await b.evaluate(`document.getElementById('d3-inventory-trend-chart').textContent`)), 'Running out shows a placeholder');
});

await flow('Lists and tools (1.0.98): an Excel list, refused stock lines named, no {codes} in the tools, a backup restored once', async () => {
  await b.clickText('Settings');
  await b.clickText('Import Data');
  await b.type('#import-csv-text', 'Nom;Prénom;Téléphone;Date de naissance\nExcel;Anne;0612345678;25/12/1980');
  check((await text('#csv-validation-preview')).startsWith('1 '), 'a list with semicolons is not counted: ' + await text('#csv-validation-preview'));
  await b.clickText('Import CSV Rows');
  let anne;
  await eventually(async () => { anne = (await api('/api/clients')).find((c) => c.name === 'Anne Excel'); return !!anne; }, 'a list from Excel (semicolons) was not imported');
  check(anne.phone === '0612345678' && anne.dob === '1980-12-25', 'the phone or birth date was lost: ' + JSON.stringify(anne));
  const said = await b.evaluate(`(async () => { const T = [], o = window.showStudioToast; window.showStudioToast = (m) => T.push(m);
    document.getElementById('import-target-select').value = 'inventory'; document.getElementById('import-csv-text').value = 'name;quantity;price\\nEuro Ink;4;€2,50\\nBig Machine;1;1.250,00\\nBad Ink;-2;3';
    await submitCSVImport(); window.showStudioToast = o; return T.join(' | '); })()`);
  check(said.includes('Bad Ink'), 'a refused stock line is not named: ' + said);
  const stock = await api('/api/inventory'), price = (n) => (stock.find((i) => i.name === n) || {}).price;
  check(price('Euro Ink') === 2.5 && price('Big Machine') === 1250, 'prices read wrong: ' + price('Euro Ink') + ', ' + price('Big Machine'));
  // the tools, each opened for real
  const open = async (t) => { await b.goto(url + 'tools/' + t + '/index.html'); await sleep(700); };
  const codes = () => b.evaluate(`(document.body.innerText.match(/.{0,30}(undefined|\\{\\w+\\}).{0,30}/g) || []).join(' | ')`);
  await open('jewelry-size-visualizer');
  check(await b.evaluate(`/\\d/.test(document.getElementById('load-more-btn').textContent)`) && !(await codes()), 'jewellery: ' + await codes());
  await open('material-certification-checker');
  await b.evaluate(`(() => { const s = document.getElementById('compare-1'); s.selectedIndex = 2; s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
  check(!/undefined/.test(await b.evaluate(`document.querySelector('.compare-notice-badge').textContent`)), 'the material comparison says "undefined"');
  await open('coverage-calculator');
  await b.evaluate(`(document.querySelector('.coverage__tab[data-tab="inventory"]').click(), document.querySelector('.coverage__preset-btn[data-sqin="25"]').click(), document.getElementById('converter-apply-active').click(), 1)`);
  check(Number(await b.evaluate(`document.getElementById('ink-area').value`)) > 0, 'the converted area did not reach the ink form');
  await open('stencil-calculator');
  check(!/bp_/.test(await b.evaluate(`document.body.textContent`)), 'the stencil calculator lists body parts by their code');
  await open('bbp-training-tracker');
  const restore = () => b.evaluate(`(async () => { const wait = (n) => new Promise((r) => setTimeout(r, n)); document.getElementById('restore-json-btn').click();
    const data = { format: 'poli-bbp-tracker-backup', profiles: [{ id: 'default', name: 'S' }], activeProfileId: 'default', studioNames: { default: 'S' }, data: { default: [{ id: 'r1', name: 'Rita Once', role: 'Piercer', trainingDate: '2026-01-05', renewalDate: '2027-01-05' }] } };
    const dt = new DataTransfer(); dt.items.add(new File([JSON.stringify(data)], 'b.json', { type: 'application/json' })); const i = document.getElementById('restore-file-input'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); await wait(400);
    const says = document.getElementById('restore-preview-count-text').textContent; document.getElementById('restore-confirm-btn').click(); await wait(300);
    return says + ' / ' + (document.body.innerText.match(/Rita Once/g) || []).length; })()`);
  const one = await restore(), two = await restore();
  check(/^1 .*\/ 1$/.test(one), 'the training backup: ' + one);
  check(two === one, 'the same backup restored twice doubles the staff: ' + two);
  check(!(await codes()), 'the training tracker shows a code: ' + await codes());
});

await flow('Client profile (1.0.98): every tab translated, a waiver without a signature says so, no order for minus three', async () => {
  const post = (p, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.status)`);
  check((await post('/api/inventory/purchase-orders', { supplier: 'X', items: [{ name: 'Ink', qty: -3, price: 2 }] })) === 400, 'an order for minus three items is accepted');
  // a client of its own, with one appointment and one unsigned waiver
  await post('/api/clients', { name: 'Tabs Client' });
  const id = (await api('/api/clients')).find((c) => c.name === 'Tabs Client').id;
  await post('/api/appointments', { client_id: id, datetime: new Date(Date.now() + 41 * 864e5).toISOString(), duration_minutes: 60, service_type: 'Tabs', force: true });
  await post('/api/waivers', { client_id: id, client_name: 'Tabs Client', service_type: 'Test' });
  await reloadPage();
  await b.evaluate(`(switchStudioLanguage('th'), openClientProfileModal(${id}), true)`);
  await sleep(900);
  for (const tab of ['notes', 'appointments', 'waivers', 'tattoo-work']) {
    await b.evaluate(`(switchClientProfileTab(${JSON.stringify(tab)}), true)`);
    await sleep(500);
    const english = await b.evaluate(`(document.getElementById('client-profile-modal-body').innerText.match(/Staff Note|STAFF|CATEGORY|Oldest|VERIFIED|Artist:|Receipt|View waiver|not signed|Upload|Session Title|Technique|Client Gallery|Archive/g) || []).join(', ')`);
    check(!english, 'the ' + tab + ' tab is still English in Thai: ' + english);
    if (tab === 'waivers') check(await b.evaluate(`document.querySelectorAll('.cp-waiver-unsigned').length`) === 1, 'a waiver without a signature is shown as signed');
  }
  await b.evaluate(`(closeClientProfileModal(), switchStudioLanguage('en'), true)`);
  await b.phone();
  await b.evaluate(`(navigateToDestination('calendar'), document.querySelector('.appointment-row') || renderAppointmentsList(), true)`);
  await sleep(500);
  const tall = await b.evaluate(`Math.max(0, ...[...document.querySelectorAll('.appointment-row')].map((e) => e.offsetHeight))`);
  check(tall < 170, 'a row of the appointment list is ' + tall + ' px high on a phone');
  await b.desktop();
});

await flow('Two computers (1.0.99): saving a window opened earlier keeps what others changed since; a field emptied is emptied', async () => {
  const send = (p, m, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: ${JSON.stringify(m)}, headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  const when = (d) => new Date(Date.now() + d * 864e5).toISOString();
  const c = await send('/api/clients', 'POST', { name: 'Two Desks', phone: '1' });
  const item = await send('/api/inventory', 'POST', { name: 'Two Desks Balm', quantity: 10, price: 3, exp_date: '2031-05-05' });
  const appt = await send('/api/appointments', 'POST', { client_id: c.id, datetime: when(45), duration_minutes: 60, service_type: 'Two Desks', estimated_price: 100, force: true });
  await reloadPage();
  await b.evaluate(`(openClientProfileModal(${c.id}), true)`);
  await sleep(800);
  await b.evaluate(`(openEditClientModal(), true)`);
  await send('/api/clients/' + c.id, 'PATCH', { allergies: 'Latex' });          // the client, on the tablet
  await b.type('#new-client-phone', '222');
  await b.evaluate(`(handleSaveNewClient(), true)`);
  let now;
  await eventually(async () => { now = (await api('/api/clients')).find((x) => x.id === c.id); return now.phone === '222'; }, 'the new phone was not saved');
  check(now.allergies === 'Latex', 'the allergy written on the tablet was erased by the desk');
  await b.evaluate(`(closeClientProfileModal(), openInventoryItemForm(${item.id}), true)`);
  await sleep(600);
  await send('/api/sales', 'POST', { lines: [{ item_id: item.id, qty: 4, price: 3 }], method: 'Cash' });
  await b.evaluate(`(document.getElementById('inventory-item-exp_date').value = '', document.getElementById('inventory-item-form').requestSubmit(), true)`);
  await eventually(async () => { now = (await api('/api/inventory')).find((x) => x.id === item.id); return !now.exp_date; }, 'the expiry date emptied in the form is still there');
  check(now.quantity === 6, 'the stock after 4 sold is ' + now.quantity + ', not 6');
  await b.evaluate(`(openEditAppointment(${appt.id}), true)`);
  await sleep(600);
  await send('/api/appointments/' + appt.id, 'PATCH', { deposit_paid: 30, force: true });
  await b.evaluate(`(document.getElementById('new-appt-notes').value = 'noted', handleSaveNewAppointment(), true)`);
  await eventually(async () => { now = (await api('/api/appointments')).find((x) => x.id === appt.id); return now.notes === 'noted'; }, 'the note was not saved');
  check(now.deposit_paid === 30, 'the deposit taken at the other computer is now ' + now.deposit_paid);
  check((await api('/api/financial')).filter((f) => f.appointment_id === appt.id).length === 1, 'Finance shows a refund nobody made');
});

await flow('Tablet form (1.0.99): an email that is not one, or a signing date in the future, keeps the client on the page', async () => {
  await b.goto(url + 'tools/form-builder/index.html');
  await eventually(async () => b.evaluate(`!!(window.FormBuilderApp && FormBuilderApp.currentForm)`), 'the form builder did not open');
  await b.clickText('Preview Form');
  await eventually(async () => b.evaluate(`!!window.ActiveFormPreview`), 'the preview did not open');
  const said = JSON.parse(await b.evaluate(`(() => {
    const p = window.ActiveFormPreview, box = document.createElement('div');
    box.innerHTML = [['email', 'email', 'email', 'false'], ['phone', 'tel', 'phone', 'true'], ['sig_date', 'date', 'none', 'true'], ['spare', 'text', 'none', 'false']]
      .map(([id, type, rule, req]) => '<div class="preview-field-group" data-field-id="' + id + '" data-type="' + type + '" data-validation="' + rule + '" data-required="' + req + '"><span class="preview-field-label">' + id + '</span><span class="field-error-msg"></span></div>').join('');
    const old = document.getElementById('tablet-kiosk-modal'); if (old) old.remove();
    box.id = 'tablet-kiosk-modal'; document.body.append(box);
    const keep = [p.responses, p.getKioskSections]; p.getKioskSections = () => [{ id: 'x' }];
    const ask = (r) => { p.responses = r; box.querySelectorAll('.field-error-msg').forEach((e) => { e.textContent = ''; }); const stopped = p.kioskMissing(); return [stopped, [...box.querySelectorAll('.preview-field-group')].filter((g) => g.querySelector('.field-error-msg').textContent).map((g) => g.dataset.fieldId).join()]; };
    const today = new Date().toLocaleDateString('en-CA');
    const out = [ask({ email: 'not an email', phone: 'abc', sig_date: '2099-01-01' }), ask({ phone: '+66 81 234 5678', sig_date: today }), ask({ email: 'a@b.co', sig_date: today })];
    [p.responses, p.getKioskSections] = keep; box.remove();
    return JSON.stringify(out);
  })()`));
  check(JSON.stringify(said) === '[[true,"email,phone,sig_date"],[false,""],[true,"phone"]]', 'the tablet page answered ' + JSON.stringify(said));
});

await flow('The CRM computer does not answer (1.0.99): a bar says so, and goes green when it answers again', async () => {
  await b.goto(url);
  await sleep(800);
  const bar = () => b.evaluate(`(document.getElementById('crm-lost-bar') || {}).innerText || ''`);
  await b.offline(true);
  await b.evaluate(`(fetch('/api/clients').catch(() => 0), true)`);
  await eventually(async () => (await bar()).startsWith('The CRM does not answer'), 'nothing says that the CRM does not answer', 12);
  await b.offline(false);
  await eventually(async () => (await bar()).startsWith('The CRM answers again'), 'the bar does not say that the CRM is back', 12);
  await b.clickText('Load the page again');
  await eventually(async () => (await bar()) === '', 'the bar is still there after loading the page again', 12);
  b.seen.errors = b.seen.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(JSON.stringify(e)));
});

await flow('Shared lists (1.0.99): a record added at another computer stays when this page saves its own; a save made while the CRM slept arrives', async () => {
  const KEY = 'studio_tip_records';
  const ids = () => b.evaluate(`fetch('/api/app-data').then((r) => r.json()).then((x) => JSON.parse(x['${KEY}'] || '[]').map((r) => r.id).filter((i) => i > 99000).sort().join())`);
  const add = (id) => b.evaluate(`(() => { const l = JSON.parse(localStorage.getItem('${KEY}') || '[]'); l.push({ id: ${id}, artist: 'x', amount: 1 }); localStorage.setItem('${KEY}', JSON.stringify(l)); return true; })()`);
  // the other computer: straight to the CRM, this page does not know
  await b.evaluate(`fetch('/api/app-data').then((r) => r.json()).then((x) => { const was = x['${KEY}'] || '[]'; return fetch('/api/app-data/${KEY}', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base: was, value: JSON.stringify([...JSON.parse(was), { id: 99001, artist: 'x', amount: 1 }]) }) }); }).then(() => true)`);
  await add(99002);
  await eventually(async () => (await ids()) === '99001,99002', async () => 'the CRM kept only ' + await ids());
  await b.offline(true);
  await add(99003);
  await sleep(500);
  await b.offline(false);
  await eventually(async () => (await ids()) === '99001,99002,99003', async () => 'after the CRM slept it has ' + await ids(), 15);
  await b.evaluate(`(localStorage.setItem('${KEY}', JSON.stringify(JSON.parse(localStorage.getItem('${KEY}')).filter((r) => r.id < 99000))), true)`);
  b.seen.errors = b.seen.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(JSON.stringify(e)));
});

await flow('Two people take the same payment (1.0.99): the second is asked first; "no" saves nothing, "yes" saves it', async () => {
  const send = (p, m, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: ${JSON.stringify(m)}, headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  const c = await send('/api/clients', 'POST', { name: 'Paid Twice' });
  const a = await send('/api/appointments', 'POST', { client_id: c.id, datetime: new Date(Date.now() + 50 * 864e5).toISOString(), service_type: 'Paid Twice', estimated_price: 100, force: true });
  const count = async () => (await api('/api/financial')).filter((f) => f.appointment_id === a.id).length;
  const open = async () => { await b.evaluate(`openQuickRecordPaymentModal({ clientId: ${c.id}, appointmentId: ${a.id}, amount: 100 }).then(() => true)`); };
  await open();
  await send('/api/financial', 'POST', { client_id: c.id, appointment_id: a.id, amount: 100, method: 'Cash' });   // the other computer
  await b.evaluate(`(window.__asked = '', window.__real = window.confirm, window.confirm = (t) => { window.__asked = t; return false; }, true)`);
  await b.clickText('Save payment', '#record-payment-modal-overlay');
  await eventually(async () => (await b.evaluate('window.__asked')).startsWith('This visit already has another payment'), 'the second payment was not questioned');
  check((await count()) === 1, '"no" saved the payment');
  await sleep(1600);   // the same form again within 1.5 s is taken for a double click
  await open();
  await b.evaluate(`(window.confirm = () => true, true)`);
  await b.clickText('Save payment', '#record-payment-modal-overlay');
  await eventually(async () => (await count()) === 2, '"yes" did not save the payment');
  await b.evaluate(`(window.confirm = window.__real, true)`);
});

await flow('Finance: Delete payment (1.0.99): "no" keeps it, "yes" takes it out, with its counter sale back in stock', async () => {
  const send = (p, m, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: ${JSON.stringify(m)}, headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  const item = await send('/api/inventory', 'POST', { name: 'Delete Me Balm', quantity: 5, price: 7 });
  await send('/api/sales', 'POST', { lines: [{ item_id: item.id, qty: 2, price: 7 }], method: 'Cash' });
  const wrong = await send('/api/financial', 'POST', { client_name: 'Typo Payment', amount: 1000, method: 'Cash' });
  await b.clickText('Finance');
  const press1 = (id) => b.evaluate(`(document.querySelector('#recent-payments-rows button[onclick="deletePayment(${id})"]').click(), true)`);
  const there = async (id) => (await api('/api/financial')).some((f) => f.id === id);
  await eventually(async () => (await text('#recent-payments-rows')).includes('Typo Payment'), 'the payment is not in the list');
  await b.evaluate(`(window.__real = window.confirm, window.confirm = (t) => { window.__asked = t; return false; }, true)`);
  await press1(wrong.id);
  await eventually(async () => b.evaluate(`(window.__asked || '').includes('Typo Payment')`), 'the question does not name the payment');
  check(await there(wrong.id), '"no" deleted the payment');
  await b.evaluate(`(window.confirm = (t) => { window.__asked = t; return true; }, true)`);
  await press1(wrong.id);
  await eventually(async () => !(await there(wrong.id)), '"yes" did not delete the payment');
  await eventually(async () => !(await text('#recent-payments-rows')).includes('Typo Payment'), 'the list still shows it');
  const sale = (await api('/api/financial')).filter((f) => f.source === 'counter').sort((x, y) => y.id - x.id)[0];
  await press1(sale.id);
  await eventually(async () => (await api('/api/inventory')).find((i) => i.id === item.id).quantity === 5, 'the items of the deleted sale are not back in stock');
  check((await b.evaluate('window.__asked')).includes('back in stock'), 'the question does not say that the items come back');
  await b.evaluate(`(window.confirm = window.__real, true)`);
});

await flow('A double click (1.0.99): Remove on a visit takes out one lot, not two', async () => {
  const send = (p, m, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: ${JSON.stringify(m)}, headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  const c = await send('/api/clients', 'POST', { name: 'Double Click' });
  const a = await send('/api/appointments', 'POST', { client_id: c.id, datetime: new Date(Date.now() + 55 * 864e5).toISOString(), service_type: 'Double Click', force: true });
  const ids = [];
  for (const n of ['A', 'B', 'C']) {
    const item = await send('/api/inventory', 'POST', { name: 'Double ' + n, quantity: 5, price: 1, lot_number: 'DBL-' + n });
    ids.push(item.id);
    await send(`/api/appointments/${a.id}/used`, 'POST', { item_id: item.id, qty: 1 });
  }
  const used = async () => ((await api('/api/appointments')).find((x) => x.id === a.id).used || []).map((u) => u.item_id);
  check((await used()).length === 3, 'the three items were not recorded on the visit');
  await b.evaluate(`(openVisit(${a.id}), true)`);
  await eventually(async () => b.evaluate(`!!document.querySelector('#visit-used button')`), 'the visit does not list what was used');
  await b.evaluate(`(() => { const x = document.querySelector('#visit-used button'); x.click(); x.click(); return true; })()`);
  await sleep(1200);
  check(JSON.stringify(await used()) === JSON.stringify(ids.slice(1)), 'left on the visit: ' + JSON.stringify(await used()));
  // changed and changed back at once is two changes; the same new record twice at once is one
  await b.evaluate(`Promise.all(['one', 'two', 'one'].map((notes) => fetch('/api/appointments/${a.id}', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notes }) }))).then(() => true)`);
  check((await api('/api/appointments')).find((x) => x.id === a.id).notes === 'one', 'the last of three quick changes was lost');
  await b.evaluate(`Promise.all([1, 2].map(() => fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Pressed Twice' }) }).then((r) => r.json()))).then(() => true)`);
  check((await api('/api/clients')).filter((x) => x.name === 'Pressed Twice').length === 1, 'a double click made two clients');
  // the next line of a list shown before another computer changed it
  const r = await b.evaluate(`fetch('/api/appointments/${a.id}/used/0?of=3', { method: 'DELETE' }).then((r) => r.json())`);
  check(r.used.length === 2, 'a list out of date took out a line');
});

await flow('Client record (1.1.0): a photo is edited, sorted and hidden; an important note is red and first; a signed form is deleted', async () => {
  const send = (p, m, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: ${JSON.stringify(m)}, headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  const c = await send('/api/clients', 'POST', { name: 'Record Flow' });
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  for (const [title, category] of [['Sleeve', 'Tattoo Session'], ['Tpyo', 'Reference']]) await send(`/api/clients/${c.id}/tattoo-work`, 'POST', { title, category, image_url: PNG });
  await send(`/api/clients/${c.id}/consent-forms`, 'POST', { formName: 'Test form', schema: { sections: [{ fields: [{ id: 'sig', type: 'signature', label: 'Signature' }] }] }, responses: { sig: PNG } });
  await reloadPage();
  await b.evaluate(`(openClientProfileModal(${c.id}), true)`);
  await eventually(async () => /Record Flow/.test(await text('#client-profile-name')), 'the profile did not open');
  const titles = () => b.evaluate(`[...document.querySelectorAll('#cp-work-list [data-work]')].map((e) => e.innerText.match(/Sleeve|Tpyo|Typo/)[0]).join()`);
  await b.evaluate(`(switchClientProfileTab('tattoo-work'), true)`);
  await eventually(async () => (await titles()) === 'Tpyo,Sleeve', 'the two photos are not listed');
  // what is typed in the form above stays while the list changes
  await b.type('#tw-title-input', 'half typed');
  await b.clickText('Edit', '#cp-work-list [data-work]');
  await b.type('#cpw-title', 'Typo');
  await b.evaluate(`(() => { const s = document.getElementById('cpw-category'); s.value = '+'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await b.type('#cpw-category-own', 'Cover-ups');
  await b.clickText('Save changes', '#cp-work-edit');
  await eventually(async () => (await titles()) === 'Typo,Sleeve' && !(await b.evaluate(`!!document.getElementById('cp-work-edit')`)), 'the corrected title is not shown');
  check(/Cover-ups/.test(await text('#cp-work-list')), 'the new category is not on the photo');
  check(await b.evaluate(`document.getElementById('tw-title-input').value`) === 'half typed', 'editing a photo emptied the form above');
  const choose = (id, v) => b.evaluate(`(() => { const s = document.getElementById(${JSON.stringify(id)}); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await choose('cp-work-sort', 'category-z');
  check(await titles() === 'Sleeve,Typo', 'the order by category is wrong: ' + await titles());
  await choose('cp-work-category', 'Cover-ups');
  check(await titles() === 'Typo', 'one category only shows: ' + await titles());
  await b.clickText('Hide', '#cp-work-list [data-work]');
  await eventually(async () => (await titles()) === 'Sleeve', 'the hidden photo is still in sight');
  await b.evaluate(`(document.getElementById('cp-work-hidden').click(), true)`);
  await eventually(async () => (await titles()) === 'Sleeve,Typo', '"Show hidden" does not show it');
  await b.evaluate(`(openClientProfileModal(${c.id}), true)`);
  await sleep(800);
  await b.evaluate(`(switchClientProfileTab('tattoo-work'), true)`);
  await eventually(async () => (await titles()) === 'Sleeve', 'the hidden photo is in sight when the profile is opened again');
  // notes
  await b.evaluate(`(switchClientProfileTab('notes'), true)`);
  await b.type('#sn-note-text', 'Faints at needles');
  await b.evaluate(`(document.getElementById('sn-important').click(), true)`);
  await b.clickText('Save Staff Note', '#client-profile-modal-body');
  await eventually(async () => /Faints/.test(await text('#cp-notes-list')), 'the note was not saved');
  await b.type('#sn-note-text', 'Likes tea');
  await b.clickText('Save Staff Note', '#client-profile-modal-body');
  await eventually(async () => /Likes tea/.test(await text('#cp-notes-list')), 'the second note was not saved');
  const first = () => b.evaluate(`document.querySelector('#cp-notes-list .cp-note').innerText`);
  check(/Faints/.test(await first()) && /Important/.test(await first()), 'the important note is not first');
  check(await b.evaluate(`getComputedStyle(document.querySelector('.cp-note-important')).borderLeftColor`) === 'rgb(239, 68, 68)', 'the important note has no red bar');
  await choose('cp-notes-sort', 'newest');
  check(/Likes tea/.test(await first()), 'Newest first does not list the newest first');
  await b.clickText('Delete', '#cp-notes-list .cp-note');
  await sleep(500);   // the question slides in
  await b.clickText('Delete Note', '#data-deletion-confirm-modal');
  await eventually(async () => !/Likes tea/.test(await text('#cp-notes-list')), 'Delete did not remove the note');
  // the signed form
  await b.evaluate(`(switchClientProfileTab('waivers'), true)`);
  await b.clickText('Delete', '#client-profile-modal-body .cp-consent-form-row');
  check(/Test form/.test(await text('#data-deletion-confirm-modal')), 'the question does not name the form');
  await sleep(500);
  await b.clickText('Delete this form', '#data-deletion-confirm-modal');
  await eventually(async () => !(await api('/api/clients/' + c.id + '/profile')).consent_forms.length, 'the form was not deleted');
  await eventually(async () => b.evaluate(`!document.querySelector('.cp-consent-form-row') && document.getElementById('cp-count-waivers').textContent === '0'`), 'the deleted form is still shown or counted');
  await b.evaluate(`(closeClientProfileModal(), true)`);
});

await flow('Ink Color Mixer (1.1.0): every ink name in the inventory is shown in full, on a desk and on a phone', async () => {
  await b.goto(url + 'tools/ink-mixer/index.html');
  const cut = `[...document.querySelectorAll('.inventory-card__name')].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.offsetWidth < 90).length`;
  await eventually(async () => b.evaluate(`(() => { const t = [...document.querySelectorAll('button')].find((x) => /inventory/i.test(x.innerText + x.id + (x.dataset.tab || ''))); if (t) t.click(); return document.querySelectorAll('.inventory-card__name').length > 3 && document.querySelector('.inventory-card__name').offsetWidth > 0; })()`), 'the inventory is not shown');
  check(!(await b.evaluate(cut)), 'names cut on a desk: ' + await b.evaluate(cut));
  check(await b.evaluate(`getComputedStyle(document.querySelector('.btn-github span')).color !== getComputedStyle(document.querySelector('.btn-github')).backgroundColor`), 'the GitHub button is blank');
  await b.phone();
  await sleep(400);
  check(!(await b.evaluate(cut)), 'names cut on a phone: ' + await b.evaluate(cut));
  await b.desktop();
  await b.goto(url);
});

await flow('Without Money and reports (1.1.1): no amounts of finished visits or takings on the screens; the work goes on', async () => {
  const send = (method, p, body) => b.evaluate(`fetch(${JSON.stringify(p)}, { method: ${JSON.stringify(method)}, headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body || {}))} }).then(r => r.json().catch(() => ({})))`);
  const inSight = (sel) => b.evaluate(`[...document.querySelectorAll(${JSON.stringify(sel)})].some((e) => e.getClientRects().length > 0)`);
  const money = (sec) => b.evaluate(`[...document.querySelectorAll('#dest-${sec} .money-only')].filter((e) => getComputedStyle(e).display !== 'none').length`);
  const c = await send('POST', '/api/clients', { name: 'Hidden Prices' });
  const visit = async (status) => { const a = await send('POST', '/api/appointments', { client_id: c.id, client_name: c.name, service_type: 'Hidden ' + status, datetime: new Date(Date.now() - 36e5).toISOString(), estimated_price: 777, deposit_paid: 0, force: true });
    if (status !== 'scheduled') await send('PATCH', '/api/appointments/' + a.id + '/status', { status }); return a; };
  const done = await visit('completed'), open = await visit('scheduled');
  const person = (await api('/api/staff'))[0];
  await send('POST', '/api/access/password', { next: 'studio-test-password' });
  try {
    await reloadPage();
    await eventually(async () => (await money('dashboard')) === 1, 'the administrator does not see the revenue of today');
    await b.evaluate(`(navigateToDestination('calendar'), document.querySelector('[data-cal-view="list"]').click(), true)`);
    await eventually(async () => /777\.00/.test(await text('#appointments-table')) && inSight('#appointments-table th.money-only'), 'the administrator does not see the prices');
    await send('POST', '/api/access/staff-login', { staff_id: person.id, level: 'staff', password: 'staff-pass-123' });
    await send('POST', '/api/access/login', { staff_id: person.id, password: 'staff-pass-123' });
    await reloadPage();
    await eventually(async () => b.evaluate(`document.body.dataset.money === 'no'`), 'the role is not known as one without Money');
    check(!(await money('dashboard')), 'the revenue of today is shown');
    await sleep(1500);
    check(!(await b.evaluate(`[...document.querySelectorAll('body *')].some((e) => !e.children.length && /cannot do this/.test(e.textContent) && e.getClientRects().length)`)), 'opening the Dashboard says that this role cannot do this');
    for (const sec of ['clients', 'calendar', 'inventory']) {
      await b.evaluate(`(navigateToDestination('${sec}'), true)`);
      await sleep(700);
      check(!(await money(sec)), 'amounts are shown on the screen ' + sec);
    }
    await b.evaluate(`(navigateToDestination('calendar'), document.querySelector('[data-cal-view="list"]').click(), true)`);
    await eventually(async () => /Hidden completed/.test(await text('#appointments-table')), 'the appointments are not listed');
    check(!/777/.test(await text('#appointments-table')) && !/777/.test(await text('#session-duration-breakdown-table')), 'a price is in the calendar');
    const field = () => inSight('#new-appt-price');
    await b.evaluate(`(openEditAppointment(${open.id}), true)`);
    await eventually(async () => (await field()) && await b.evaluate(`document.getElementById('new-appt-price').value`) === '777', 'the price of a coming visit cannot be seen or changed');
    await b.evaluate(`(closeNewAppointmentModal(), openEditAppointment(${done.id}), true)`);
    await eventually(async () => b.evaluate(`document.getElementById('new-appt-service').value === 'Hidden completed'`), 'the finished visit does not open');
    check(!(await field()) && !(await inSight('#new-appt-deposit')), 'the price of a finished visit is in its window');
    check(await b.evaluate(`document.getElementById('new-appt-price').value`) === '0', 'the window keeps the price of the visit opened before');
    await b.type('#new-appt-notes', 'A note by the staff');
    await b.evaluate(`(document.getElementById('new-appt-save-btn').click(), true)`);
    await eventually(async () => (await api('/api/appointments')).find((a) => a.id === done.id).notes === 'A note by the staff', 'a finished visit takes no note');
    await b.evaluate(`(openClientProfileModal(${c.id}).then(() => switchClientProfileTab('appointments')), true)`);
    await eventually(async () => /Hidden completed/.test(await text('#client-profile-modal-body')), 'the appointments are not in the profile');
    check(!/777/.test(await text('#client-profile-modal-body')) && !/Spent/.test(await text('#client-profile-modal-overlay')), 'an amount is in the client profile');
    await b.evaluate(`(closeClientProfileModal(), navigateToDestination('counter'), true)`);
    await sleep(700);
    check(!(await text('#counter-cash-taken')), 'the takings of the day are at the counter: ' + await text('#counter-cash-taken'));
  } finally {
    await b.goto(url);
    await send('POST', '/api/access/login', { password: 'studio-test-password' }).catch(() => {});
    await send('POST', '/api/access/staff-login', { staff_id: person.id, remove: true }).catch(() => {});
    await send('POST', '/api/access/password', { current: 'studio-test-password', next: '' }).catch(() => {});
  }
});

await flow('New files behind the old program (1.1.1): the page says to start the CRM again', async () => {
  check(!(await b.evaluate(`!!document.getElementById('crm-version-bar')`)), 'the bar shows although the versions are the same');
  await b.evaluate(`(checkCrmVersion({ version: '1.0.99' }), true)`);
  check(/close the Studio CRM window/.test(await text('#crm-version-bar')), 'the bar does not say what to do');
  await b.evaluate(`(document.getElementById('crm-version-bar').remove(), checkCrmVersion({ version: '99.0.0' }), true)`);
  check(/Load the page again/.test(await text('#crm-version-bar')), 'an old page is not told to load again');
});

await flow('Tools and samples (1.1.2): the chosen jewel is on the try-on ear, the tattoo fonts differ, the sample flash has its pictures', async () => {
  const flash = await b.evaluate(`fetch('/api/flash').then((r) => r.json()).then((l) => Promise.all(l.map((f) => new Promise((r) => { const i = new Image(); i.onload = () => r(''); i.onerror = () => r(f.title); i.src = f.image_url; })))).then((l) => l.filter(Boolean).join(', '))`);
  check(!flash, 'designs without a picture: ' + flash);
  await b.goto(url + 'tools/jewelry-size-visualizer/index.html'); await sleep(900);
  await b.evaluate(`(document.querySelector('.jewelry-card').click(), 1)`); await sleep(500);
  await b.evaluate(`(document.getElementById('try-on-button').click(), 1)`); await sleep(300);
  check(await b.evaluate(`!!(TryOnModule.selectedJewelry && TryOnModule.selectedJewelry.name)`), 'the chosen jewel is lost on the way to the try-on');
  await b.goto(url + 'tools/tattoo-font-previewer/index.html'); await sleep(900);
  const same = await b.evaluate(`(async () => { await Promise.all([...document.fonts].map((f) => f.load().catch(() => 0))); const c = document.createElement('canvas').getContext('2d');
    const w = (n) => { c.font = '60px "' + n + '", monospace'; return c.measureText('Forever Ink').width; }, plain = w('no such font'), names = [...new Set([...document.fonts].map((f) => f.family.replace(/"/g, '')))];
    return names.length + ' ' + names.filter((n) => w(n) === plain).join(', '); })()`);
  check(same.trim() === '107', 'fonts that do not show: ' + same);
  await b.goto(url);
});

await stop();
console.log(failures.length ? `\n${failures.length} flow(s) failed` : '\nAll flows passed');
process.exit(failures.length ? 1 : 0);
