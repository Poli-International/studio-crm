// 1.0.70, BYOK A: "Write with AI" (an enquiry, a client record) and "How do I...?" (the Docs tab), src/ai-features.js.
// Each shows only when its switch is on in Settings, AI. A draft opens in boxes the person can change; "Use this"
// writes their name on the AI log and opens the usual message panel (email, WhatsApp, LINE, Copy).
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (en, a) { var t = (window.i18nPhrases && window.i18nPhrases.translate(en)) || en; return t.replace('{0}', a == null ? '' : a); };
  var lang = function () { return (window.i18n && window.i18n.getLanguage && window.i18n.getLanguage()) || 'en'; };
  var post = function (url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); });
  };
  var on = { message: false, help: false };
  var me = null;

  // show the AI buttons whose feature is on
  function refresh() {
    fetch('/api/ai/features').then(function (r) { return r.ok ? r.json() : { message: false, help: false }; }, function () { return { message: false, help: false }; })
      .then(function (f) {
        on = f;
        [].forEach.call(document.querySelectorAll('[data-ai]'), function (el) {
          var need = el.getAttribute('data-ai-when');
          el.style.display = on[el.getAttribute('data-ai')] && (!need || window[need] && window[need]()) ? '' : 'none';
        });
      });
    fetch('/api/access').then(function (r) { return r.ok ? r.json() : {}; }, function () { return {}; }).then(function (a) { me = a.me || null; });
  }
  window.refreshAiButtons = refresh;
  window.aiMe = function () { return me; };   // the person signed in, for the AI log (js/ai-read.js)

  var KINDS = [['reply', 'Reply to their message'], ['reminder', 'Appointment reminder'], ['deposit', 'Ask for the deposit'],
    ['aftercare', 'After the visit'], ['reschedule', 'Change the date'], ['other', 'Something else']];
  var LANGS = [['', 'Their language'], ['en', 'English'], ['fr', 'Français'], ['it', 'Italiano'], ['de', 'Deutsch'], ['es', 'Español'], ['nl', 'Nederlands'], ['pt', 'Português (Brasil)'], ['th', 'ไทย']];
  var who = null, logId = null;

  function field(label, html) { return '<label style="display:block;margin-top:8px;font-size:0.8rem;font-weight:700;color:var(--ti-text2, #D1D5DB);">' + label + html + '</label>'; }
  var box = 'width:100%;box-sizing:border-box;margin-top:3px;padding:8px 10px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F1F5F9);font:inherit;font-weight:400;';
  var btn = 'padding:8px 14px;border-radius:8px;font-weight:800;cursor:pointer;border:1px solid var(--ti-line2, #475569);background:transparent;color:inherit;';

  function build() {
    var m = document.createElement('div');
    m.id = 'ai-write-modal';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'ai-write-title');
    m.style.cssText = 'display:none;position:fixed;inset:0;z-index:2147482000;background:rgba(0,0,0,0.6);align-items:center;justify-content:center;padding:16px;';
    m.innerHTML = '<div style="background:var(--ti-bg2, #0F172A);border:1px solid var(--ti-line, #334155);border-radius:12px;padding:18px;width:560px;max-width:100%;max-height:92vh;overflow:auto;color:var(--ti-text, #F1F5F9);">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;"><h3 id="ai-write-title" style="margin:0;font-size:1.1rem;">' + tr('Write with AI') + '</h3>' +
      '<button type="button" id="ai-write-close" aria-label="' + tr('Close') + '" style="background:none;border:none;color:var(--ti-muted, #94A3B8);font-size:1.4rem;cursor:pointer;">×</button></div>' +
      '<p id="ai-write-for" data-no-phrase style="margin:4px 0 0;color:var(--ti-muted, #94A3B8);font-size:0.85rem;"></p>' +
      field(tr('What to write'), '<select id="ai-write-kind" style="' + box + '">' + KINDS.map(function (k) { return '<option value="' + k[0] + '">' + tr(k[1]) + '</option>'; }).join('') + '</select>') +
      '<div id="ai-write-pasted-box">' + field(tr('Their message (paste it from Instagram, Facebook, WhatsApp, LINE or email)'), '<textarea id="ai-write-pasted" rows="4" maxlength="4000" style="' + box + '"></textarea>') + '</div>' +
      field(tr('Anything to add (optional)'), '<textarea id="ai-write-note" rows="2" maxlength="1000" style="' + box + '"></textarea>') +
      field(tr('Language'), '<select id="ai-write-lang" style="' + box + '">' + LANGS.map(function (l) { return '<option value="' + l[0] + '">' + (l[0] ? l[1] : tr(l[1])) + '</option>'; }).join('') + '</select>') +
      '<p style="margin:8px 0 0;font-size:0.75rem;color:var(--ti-muted, #9CA3AF);">' + tr("The CRM never sends the AI their name, email or phone; only what you paste goes as it is. Check the draft before you send it.") + '</p>' +
      '<div style="margin-top:10px;"><button type="button" id="ai-write-go" style="' + btn + 'background:var(--ti-blue, #2563EB);color:#FFF;border:none;">' + tr('Write the draft') + '</button></div>' +
      '<p id="ai-write-status" role="status" style="margin:8px 0 0;font-size:0.85rem;"></p>' +
      '<div id="ai-write-result" style="display:none;">' +
        field(tr('Subject'), '<input id="ai-write-subject" style="' + box + '">') +
        field(tr('Message'), '<textarea id="ai-write-body" rows="8" style="' + box + '"></textarea>') +
        '<p id="ai-write-missing" style="margin:6px 0 0;font-size:0.8rem;color:var(--ti-warn-ink, #FBBF24);"></p>' +
        '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;"><button type="button" id="ai-write-use" style="' + btn + 'background:var(--ti-ok, #059669);color:#FFF;border:none;">' + tr('Use this') + '</button>' +
        '<button type="button" id="ai-write-again" style="' + btn + '">' + tr('Write another') + '</button></div>' +
      '</div></div>';
    document.body.appendChild(m);
    $('ai-write-close').onclick = close;
    m.addEventListener('click', function (e) { if (e.target === m) close(); });
    m.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    $('ai-write-kind').onchange = function () { $('ai-write-pasted-box').style.display = $('ai-write-kind').value === 'reply' ? '' : 'none'; };
    $('ai-write-go').onclick = write;
    $('ai-write-again').onclick = write;
    $('ai-write-use').onclick = use;
    return m;
  }
  function close() { var m = $('ai-write-modal'); if (m) m.style.display = 'none'; }
  function status(t, bad) { var p = $('ai-write-status'); p.textContent = t; p.style.color = bad ? 'var(--ti-alert-ink, #F87171)' : 'var(--ti-text2, #D1D5DB)'; }

  function open(target, name, kind) {
    var m = $('ai-write-modal') || build();
    who = target;
    $('ai-write-for').textContent = name || '';
    $('ai-write-kind').value = kind;
    $('ai-write-pasted').value = '';
    $('ai-write-note').value = '';
    $('ai-write-lang').value = '';
    $('ai-write-result').style.display = 'none';
    $('ai-write-kind').onchange();
    status('');
    m.style.display = 'flex';
    $(kind === 'reply' ? 'ai-write-pasted' : 'ai-write-kind').focus();
  }
  function write() {
    var body = Object.assign({ kind: $('ai-write-kind').value, pasted: $('ai-write-pasted').value, note: $('ai-write-note').value, lang: $('ai-write-lang').value || undefined }, who);
    status(tr('Asking the AI...'));
    $('ai-write-go').disabled = true;
    post('/api/ai/draft', body).then(function (x) {
      $('ai-write-go').disabled = false;
      if (!x.ok) { status(tr(x.j.error || 'The AI did not answer'), true); return; }
      var d = x.j.draft;
      logId = x.j.log_id;
      who.draft = d;
      $('ai-write-subject').value = d.subject;
      $('ai-write-body').value = d.body;
      $('ai-write-missing').textContent = x.j.missing && x.j.missing.length ? tr('Check and fill in: {0}', x.j.missing.join(', ')) : '';
      $('ai-write-result').style.display = '';
      status('');
      $('ai-write-body').focus();
    }, function () { $('ai-write-go').disabled = false; status(tr('The AI did not answer'), true); });
  }
  function use() {
    var d = who.draft;
    post('/api/ai/accepted', { log_id: logId, who: me || tr('Someone at the studio') });
    close();
    window.showComposeMessage({ to_email: d.to_email, to_phone: d.to_phone, subject: $('ai-write-subject').value, body: $('ai-write-body').value });
  }

  window.aiWriteForEnquiry = function () {
    var e = window.currentEnquiry && window.currentEnquiry();
    if (e) open({ enquiry_id: e.id }, e.name, 'reply');
  };
  window.aiWriteForClient = function () {
    var data = typeof currentActiveProfileClient !== 'undefined' ? currentActiveProfileClient : null;
    var c = data && (data.client || data);
    if (c) open({ client_id: c.id }, c.name, 'reminder');
  };

  // How do I...? on the Docs tab
  window.askAiHelp = function (e) {
    if (e) e.preventDefault();
    var q = $('ai-help-q').value, out = $('ai-help-answer');
    out.textContent = tr('Asking the AI...');
    post('/api/ai/help', { question: q, lang: lang() }).then(function (x) {
      if (!x.ok) { out.textContent = tr(x.j.error || 'The AI did not answer'); return; }
      out.textContent = x.j.answer + (x.j.found && x.j.title ? '\n' + tr('From the guide: {0}', x.j.title) : '');
      // take the guide below to that section
      try {
        var doc = $('user-guide-frame').contentDocument;
        var h = x.j.found && [].find.call(doc.querySelectorAll('h2'), function (n) { return n.textContent.trim() === x.j.title; });
        if (h) h.scrollIntoView();
      } catch (err) { /* the guide is not loaded yet */ }
    }, function () { out.textContent = tr('The AI did not answer'); });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh);
  else refresh();
})();
