// Messages that go out by themselves (1.0.59, src/email.js): Settings, Email and reminders (administrators),
// and the Dashboard's To send today list (what a person sends by hand: no email address, or an email that failed).
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (s) { return (window.pdfLabel ? window.pdfLabel(s) : s); };
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };
  var KINDS = ['reminder', 'aftercare', 'checkin', 'deposit', 'downsize', 'balance'];
  var UNIT = { reminder: 'hours', aftercare: 'hours', checkin: 'days', deposit: 'link', downsize: 'days', balance: 'days' };
  var NAME = { reminder: 'Appointment reminder', aftercare: 'Aftercare sheet', checkin: 'Healing check-in', deposit: 'Deposit request', downsize: 'Downsize reminder', balance: 'Balance reminder' };
  var status = function (text, bad) { var p = $('email-status'); if (p) { p.textContent = tr(text); p.style.color = bad ? 'var(--ti-alert-ink, #F87171)' : 'var(--ti-text2, #D1D5DB)'; } };

  function fill(s) {
    $('email-host').value = s.host || '';
    $('email-port').value = s.port || '';
    $('email-secure').checked = !!s.secure;
    $('email-user').value = s.user || '';
    $('email-password').value = '';
    $('email-password').placeholder = s.password_set ? tr('Saved: type a new one to change it') : '';
    $('email-from-name').value = s.from_name || '';
    $('email-from-email').value = s.from_email || '';
    $('email-lang').value = s.lang || 'en';
    KINDS.forEach(function (k) { $('email-' + k + '-on').checked = !!(s[k] && s[k].on); $('email-' + k + '-n').value = s[k] ? s[k][UNIT[k]] : ''; });
  }

  function loadSettings() {
    var card = $('email-settings-card');
    if (!card) return;
    fetch('/api/email/settings').then(function (r) {
      if (r.status === 403) { card.style.display = 'none'; return null; }   // the email account is for administrators
      return r.ok ? r.json() : null;
    }).then(function (s) { if (s) fill(s); }, function () {});
  }

  window.saveEmailSettings = function (e) {
    if (e) e.preventDefault();
    var body = {
      host: $('email-host').value, port: $('email-port').value, secure: $('email-secure').checked, user: $('email-user').value,
      from_name: $('email-from-name').value, from_email: $('email-from-email').value, lang: $('email-lang').value,
    };
    if ($('email-password').value) body.password = $('email-password').value;
    KINDS.forEach(function (k) { var o = { on: $('email-' + k + '-on').checked }; o[UNIT[k]] = $('email-' + k + '-n').value; body[k] = o; });
    return fetch('/api/email/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) { status(x.j.error || 'Could not save', true); return false; }
        fill(x.j); status('Saved'); loadToday(); return x.j;   // the saved settings (no password in them)
      }, function () { status('Could not save', true); return false; });
  };

  window.sendTestEmail = function () {
    status('Sending a test message...');
    window.saveEmailSettings().then(function (saved) {
      if (!saved) return;
      // not set up yet: say what is missing here rather than asking the server for a refusal
      if (!saved.host || !saved.from_email || (saved.user && !saved.password_set)) { status('Fill in the server, the sender address and the password first.', true); return; }
      fetch('/api/email/test', { method: 'POST' }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (x) { status(x.ok ? tr('Test message sent to {0}. Check that inbox.').replace('{0}', x.j.to) : (x.j.error || 'The test message was not sent'), !x.ok); },
          function () { status('The test message was not sent', true); });
    });
  };

  // ---- To send today -------------------------------------------------------------------------
  var items = [], owing = {};   // client id -> still owed from an earlier visit (Patrick 2026-12-20)
  function digits(p) { return String(p || '').replace(/[^\d]/g, ''); }
  function render() {
    var box = $('to-send-today'), list = $('to-send-today-list');
    if (!box || !list) return;
    box.style.display = items.length ? 'block' : 'none';
    list.innerHTML = items.map(function (m, i) {
      var text = encodeURIComponent(m.subject + '\n\n' + m.body);
      var links = [];
      if (m.phone) links.push('<a href="https://wa.me/' + digits(m.phone) + '?text=' + text + '" target="_blank" rel="noopener" style="color:var(--ti-green, #34D399);font-weight:700;">WhatsApp</a>');
      links.push('<a href="https://line.me/R/share?text=' + text + '" target="_blank" rel="noopener" style="color:var(--ti-green, #34D399);font-weight:700;">LINE</a>');
      if (m.email) links.push('<a href="mailto:' + encodeURIComponent(m.email) + '?subject=' + encodeURIComponent(m.subject) + '&body=' + encodeURIComponent(m.body) + '" style="color:var(--ti-blue, #38BDF8);font-weight:700;">' + esc(tr('Email')) + '</a>');
      return '<div data-to-send="' + i + '" style="display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;font-size:0.85rem;border-top:1px solid var(--ti-line, #374151);padding-top:8px;">'
        + '<strong>' + esc(m.client_name) + '</strong><span style="color:var(--ti-muted, #9CA3AF);">' + esc(tr(NAME[m.kind])) + '</span>'
        + (m.error ? '<span style="color:var(--ti-alert-ink, #F87171);">' + esc(tr(m.error)) + '</span>' : '')
        + (owing[m.client_id] > 0 ? '<span data-owes style="color:var(--ti-alert, #EF4444);font-weight:800;">' + esc(tr('Still owes {0} from an earlier visit').replace('{0}', window.StudioSettings ? window.StudioSettings.format(owing[m.client_id]) : owing[m.client_id].toFixed(2))) + '</span>' : '')
        + '<span style="display:flex;gap:12px;">' + links.join('') + '</span>'
        + '<button type="button" onclick="markMessageSent(' + i + ')" style="margin-left:auto;padding:4px 10px;background:transparent;color:var(--ti-text, #F8FAFC);border:1px solid var(--ti-line2, #475569);border-radius:6px;font-size:0.8rem;font-weight:700;cursor:pointer;">' + esc(tr('Sent')) + '</button>'
        + '</div>';
    }).join('');
  }
  function loadToday() {
    if (!$('to-send-today')) return;
    var get = function (u) { return fetch(u).then(function (r) { return r.ok ? r.json() : []; }, function () { return []; }); };
    Promise.all([get('/api/client-messages/today'), get('/api/balances')]).then(function (got) {
      items = Array.isArray(got[0]) ? got[0] : [];
      owing = {};
      (Array.isArray(got[1]) ? got[1] : []).forEach(function (b) { owing[b.client_id] = (owing[b.client_id] || 0) + Number(b.owed || 0); });
      render();
    });
  }
  window.markMessageSent = function (i) {
    var m = items[i];
    if (!m) return;
    fetch('/api/client-messages/done', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appointment_id: m.appointment_id, kind: m.kind }) })
      .then(function () { loadToday(); });
  };
  window.loadToSendToday = loadToday;

  document.addEventListener('DOMContentLoaded', function () {
    loadSettings();
    loadToday();
    setInterval(loadToday, 5 * 60 * 1000);
  });
})();
