// First start (audit D8, approved by Patrick 2026-12-13): a set-up in five steps that replaces the demo studio
// with the studio's own. Every answer goes where Settings keeps it (studio details and currency in the studio
// profile, stations, staff, the studio password, the second backup folder): nothing new is stored.
// The English text is translated by js/i18n-phrases.js like the rest of the page.
(function () {
  'use strict';
  var STEPS = ['Your studio', 'Currency', 'Stations', 'Team', 'Password and backups'];
  var ROLES = [['artist', 'Artist'], ['piercer', 'Piercer'], ['reception', 'Front desk'], ['manager', 'Manager']];
  var FIELD = 'padding:9px 12px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:8px;color:var(--ti-text, #F8FAFC);font-size:0.9rem;box-sizing:border-box;width:100%;';
  var BTN = 'padding:0.5rem 1rem;border-radius:6px;font-weight:700;font-size:0.85rem;cursor:pointer;';
  var LABEL = 'display:block;font-size:0.75rem;font-weight:700;color:var(--ti-muted, #94A3B8);margin:10px 0 4px;';
  var step, data, box;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function val(id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; }
  // the country and currency lists of Settings, so both places offer the same choices
  function optionsOf(id) { var s = document.getElementById(id); return s ? s.innerHTML : ''; }
  // text written into a box or built from parts is not translated by the page: look it up here (a server message
  // "Something: detail" is looked up whole, then by the part before the colon)
  function tr(s) {
    var look = window.i18nPhrases && window.i18nPhrases.translate, t = look && look(s);
    if (t != null) return t;
    var i = s.indexOf(': '), head = i > 0 && look && look(s.slice(0, i + 1));
    return head != null && head ? head + ' ' + s.slice(i + 2) : s;
  }
  function say(msg) { var m = document.getElementById('first-setup-msg'); if (m) m.textContent = msg ? tr(msg) : ''; }

  function field(id, label, value, type) {
    return '<label for="' + id + '" style="' + LABEL + '">' + label + '</label><input id="' + id + '" type="' + (type || 'text') + '" value="' + esc(value) + '" style="' + FIELD + '">';
  }
  function rowsOf(list, kind) {
    return list.map(function (r, i) {
      var name = kind === 'station' ? r : r.name;
      return '<div style="display:flex;gap:8px;margin-top:8px;">'
        + '<input data-' + kind + '="' + i + '" value="' + esc(name) + '" aria-label="' + (kind === 'station' ? 'Station name' : 'Name') + '" style="' + FIELD + 'flex:1;">'
        + (kind === 'person' ? '<select data-role="' + i + '" aria-label="Role" style="' + FIELD + 'width:auto;">' + ROLES.map(function (o) {
          return '<option value="' + o[0] + '"' + (o[0] === r.role ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' : '')
        + '<button type="button" data-remove-' + kind + '="' + i + '" aria-label="Remove" style="' + BTN + 'background:transparent;color:var(--ti-alert-ink, #F87171);border:1px solid var(--ti-line2, #475569);">×</button></div>';
    }).join('');
  }

  function body() {
    if (step === 0) return '<p style="margin:0;color:var(--ti-text2, #CBD5E1);">These details print on your consent forms.</p>'
      + field('first-setup-name', 'Studio name', data.name) + field('first-setup-address', 'Address', data.address)
      + field('first-setup-phone', 'Phone', data.phone, 'tel') + field('first-setup-email', 'Email', data.email, 'email')
      + '<label for="first-setup-country" style="' + LABEL + '">Country</label><select id="first-setup-country" style="' + FIELD + '">' + optionsOf('studio-details-country') + '</select>';
    if (step === 1) return '<p style="margin:0;color:var(--ti-text2, #CBD5E1);">Prices, deposits and reports use it.</p>'
      + '<label for="first-setup-currency" style="' + LABEL + '">Currency</label><select id="first-setup-currency" style="' + FIELD + '">' + optionsOf('settings-currency-code') + '</select>';
    if (step === 2) return '<p style="margin:0;color:var(--ti-text2, #CBD5E1);">The chairs or rooms where you work. Bookings can be made per station.</p>'
      + rowsOf(data.stations, 'station') + '<button type="button" id="first-setup-add-station" style="' + BTN + 'margin-top:10px;background:var(--ti-line, #334155);color:var(--ti-text, #F8FAFC);border:none;">+ Add a station</button>';
    if (step === 3) return field('first-setup-owner', 'Your name', data.owner)
      + '<p style="margin:12px 0 0;color:var(--ti-text2, #CBD5E1);">The people who work with you. You can add the others later in Settings.</p>'
      + rowsOf(data.team, 'person') + '<button type="button" id="first-setup-add-person" style="' + BTN + 'margin-top:10px;background:var(--ti-line, #334155);color:var(--ti-text, #F8FAFC);border:none;">+ Add a person</button>';
    return (data.passwordSet
        ? '<p style="margin:0;color:var(--ti-text2, #CBD5E1);">Your studio has a password. You can change it in Settings.</p>'
        : '<p style="margin:0;color:var(--ti-text2, #CBD5E1);">Every device then signs in with it. Leave it empty to set it later in Settings.</p>'
          + field('first-setup-password', 'Studio password (at least 8 characters)', data.password, 'password')
          + field('first-setup-password2', 'Type it again', data.password2, 'password'))
      + '<p style="margin:16px 0 0;color:var(--ti-text2, #CBD5E1);">A second copy of each daily backup, for example on a USB drive. Leave it empty to set it later.</p>'
      + field('first-setup-folder', 'Backup folder (full path)', data.folder)
      + '<p style="margin:16px 0 0;color:var(--ti-gold, #FBBF24);font-weight:700;">The demo clients, appointments, payments, stock and logs are deleted. This cannot be undone.</p>';
  }

  // what is on screen goes into data before the step changes
  function collect() {
    if (step === 0) ['name', 'address', 'phone', 'email', 'country'].forEach(function (k) { data[k] = val('first-setup-' + k); });
    if (step === 1) data.currency = val('first-setup-currency');
    if (step === 2) data.stations = Array.prototype.map.call(box.querySelectorAll('[data-station]'), function (e) { return e.value; });
    if (step === 3) {
      data.owner = val('first-setup-owner');
      data.team = Array.prototype.map.call(box.querySelectorAll('[data-person]'), function (e) {
        return { name: e.value, role: (box.querySelector('[data-role="' + e.getAttribute('data-person') + '"]') || {}).value || 'artist' };
      });
    }
    if (step === 4) { data.password = val('first-setup-password'); data.password2 = val('first-setup-password2'); data.folder = val('first-setup-folder'); }
  }

  function render() {
    var last = step === STEPS.length - 1;
    box.querySelector('#first-setup-step').textContent = 'Step ' + (step + 1) + ' of ' + STEPS.length;
    box.querySelector('#first-setup-title').textContent = STEPS[step];
    box.querySelector('#first-setup-body').innerHTML = body();
    if (step === 0) box.querySelector('#first-setup-country').value = data.country;
    if (step === 1) box.querySelector('#first-setup-currency').value = data.currency;
    box.querySelector('#first-setup-back').style.visibility = step ? 'visible' : 'hidden';
    box.querySelector('#first-setup-next').textContent = last ? 'Clear the demo and start my studio' : 'Next';
    say('');
    var first = box.querySelector('#first-setup-body input, #first-setup-body select');
    if (first) first.focus();
  }

  function go(by) {
    collect();
    if (by > 0 && step === 0 && !data.name) { say('Give the studio a name'); return; }
    if (by > 0 && step === STEPS.length - 1) { finish(); return; }
    step += by;
    render();
  }

  async function call(method, url, body) {
    var r = await fetch(url, { method: method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(j.error || j.message || 'The server refused it (' + r.status + ')');
    return j;
  }

  async function finish() {
    if (data.password && data.password !== data.password2) { say('The two passwords are not the same'); return; }
    if (data.password && data.password.length < 8) { say('Use at least 8 characters'); return; }
    var next = box.querySelector('#first-setup-next');
    next.disabled = true;
    say('Saving…');
    try {
      // the two that can be refused come first, while the demo is still there to go back to
      if (data.folder) await call('POST', '/api/database/backup-folder', { copyTo: data.folder });
      if (data.password) await call('POST', '/api/access/password', { current: '', next: data.password });
      var empty = await call('POST', '/api/admin/start-empty');
      window.clearDemoFromBrowser(empty.removedKeys);
      // studio details and currency: the profile Settings reads, saved on the server before the page reloads
      var p = {};
      try { p = JSON.parse(localStorage.getItem('poli_studio_profile') || '{}') || {}; } catch (e) {}
      p.studioName = data.name; p.studioAddress = data.address; p.studioPhone = data.phone; p.studioEmail = data.email; p.studioCountry = data.country;
      if (data.currency) p.currency = Object.assign({}, p.currency, { code: data.currency });
      localStorage.setItem('poli_studio_profile', JSON.stringify(p));
      await call('PUT', '/api/app-data/poli_studio_profile', { value: JSON.stringify(p) });
      // stations: the empty studio keeps the demo's, renamed "Station 1", "Station 2"...: rename, add, remove
      var names = data.stations.map(function (s) { return s.trim(); }).filter(Boolean);
      var have = await call('GET', '/api/stations');
      for (var i = 0; i < Math.max(names.length, have.length) && names.length; i++) {
        if (i < names.length && have[i]) await call('PATCH', '/api/stations/' + have[i].id, { name: names[i] });
        else if (i < names.length) await call('POST', '/api/stations', { name: names[i] });
        else await call('DELETE', '/api/stations/' + have[i].id);
      }
      // team: the empty studio keeps one manager, "Studio owner": it takes the owner's name
      var staff = await call('GET', '/api/staff');
      var owner = (Array.isArray(staff) ? staff : staff.staff || []).find(function (s) { return s.role === 'manager'; });
      if (data.owner) await (owner ? call('PATCH', '/api/staff/' + owner.id, { name: data.owner }) : call('POST', '/api/staff', { name: data.owner, role: 'manager', title: 'Owner' }));
      for (var j = 0; j < data.team.length; j++) {
        if (data.team[j].name.trim()) await call('POST', '/api/staff', { name: data.team[j].name.trim(), role: data.team[j].role });
      }
      window.location.reload();
    } catch (e) {
      next.disabled = false;
      say(tr('Could not save:') + ' ' + tr(e.message));
    }
  }

  async function openFirstSetup() {
    if (document.getElementById('first-setup-overlay')) return;
    var access = await fetch('/api/access').then(function (r) { return r.json(); }).catch(function () { return {}; });
    var cur = document.getElementById('settings-currency-code');
    var country = document.getElementById('studio-details-country');
    step = 0;
    data = { name: '', address: '', phone: '', email: '', country: country ? country.value : '', currency: cur ? cur.value : '',
      stations: [tr('Station 1'), tr('Station 2')], owner: '', team: [], password: '', password2: '', folder: '', passwordSet: !!access.passwordSet };
    var o = document.createElement('div');
    o.id = 'first-setup-overlay';
    o.setAttribute('role', 'dialog');
    o.setAttribute('aria-modal', 'true');
    o.setAttribute('aria-labelledby', 'first-setup-title');
    o.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.7);z-index:1000001;display:flex;align-items:center;justify-content:center;padding:16px;';
    o.innerHTML = '<div style="background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:14px;width:100%;max-width:520px;max-height:92vh;overflow:auto;padding:22px;color:var(--ti-text, #F8FAFC);">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;"><span id="first-setup-step" style="font-size:0.75rem;font-weight:700;color:var(--ti-purple-ink, #A78BFA);"></span>'
      + '<button type="button" id="first-setup-close" aria-label="Close" style="' + BTN + 'background:transparent;color:var(--ti-muted, #94A3B8);border:none;font-size:1.2rem;">×</button></div>'
      + '<h3 id="first-setup-title" style="margin:4px 0 12px;font-size:1.25rem;"></h3>'
      + '<div id="first-setup-body"></div>'
      + '<p id="first-setup-msg" role="alert" style="min-height:1.2em;margin:14px 0 0;color:var(--ti-alert-ink, #F87171);font-size:0.85rem;"></p>'
      + '<div style="display:flex;justify-content:space-between;gap:10px;margin-top:10px;">'
      + '<button type="button" id="first-setup-back" style="' + BTN + 'background:transparent;color:var(--ti-text, #F8FAFC);border:1px solid var(--ti-line2, #475569);">Back</button>'
      + '<button type="button" id="first-setup-next" style="' + BTN + 'background:var(--ti-blue, #3B82F6);color:#FFF;border:none;"></button></div></div>';
    document.body.appendChild(o);
    box = o;
    o.addEventListener('click', function (e) {
      var t = e.target.closest('button');
      if (!t) return;
      if (t.id === 'first-setup-close') { o.remove(); return; }
      if (t.id === 'first-setup-back') { go(-1); return; }
      if (t.id === 'first-setup-next') { go(1); return; }
      collect();
      if (t.id === 'first-setup-add-station') data.stations.push('');
      else if (t.id === 'first-setup-add-person') data.team.push({ name: '', role: 'artist' });
      else if (t.hasAttribute('data-remove-station')) data.stations.splice(+t.getAttribute('data-remove-station'), 1);
      else if (t.hasAttribute('data-remove-person')) data.team.splice(+t.getAttribute('data-remove-person'), 1);
      else return;
      render();
    });
    o.addEventListener('keydown', function (e) { if (e.key === 'Escape') o.remove(); });
    render();
  }
  window.openFirstSetup = openFirstSetup;
})();
