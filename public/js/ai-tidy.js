// 1.0.75, BYOK C part 2 (src/ai-features.js): Tidy with AI under the note boxes, Translate with AI in the aftercare
// sheet editor, and a pasted message filling a new enquiry. Nothing here saves: the person checks, then saves as usual.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (en) { return (window.i18nPhrases && window.i18nPhrases.translate(en)) || en; };
  var post = function (url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); },
        function () { return { ok: false, j: { error: 'The AI did not answer' } }; });
  };
  var put = function (el, v) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  var say = function (m) { if (typeof showStudioToast === 'function') showStudioToast(tr(m)); };

  // Tidy with AI: the client's staff note, a work's session notes, a piercing's notes, an appointment's notes.
  // The button is added under the box the first time it is used (the staff note box is drawn later, by the profile).
  var NOTES = ['sn-note-text', 'work-notes-input', 'piercing-notes', 'new-appt-notes', 'fire-notes', 'doc-notes'];   // the fire and document notes too (1.0.85)
  document.addEventListener('focusin', function (e) {
    var box = e.target;
    if (!box || NOTES.indexOf(box.id) < 0 || $(box.id + '-tidy')) return;
    var row = document.createElement('div');
    row.id = box.id + '-tidy';
    row.setAttribute('data-ai', 'tidy');
    row.style.cssText = 'display:none;margin-top:4px;font-size:0.8rem;';
    row.innerHTML = '<button type="button" class="ai-tidy-btn" style="padding:3px 10px;background:var(--ti-panel2, #1E293B);color:var(--ti-text2, #D1D5DB);border:1px solid var(--ti-line2, #475569);border-radius:6px;font-weight:700;cursor:pointer;"></button> <button type="button" class="ai-tidy-undo" style="display:none;background:none;border:none;color:var(--ti-blue, #38BDF8);text-decoration:underline;cursor:pointer;font:inherit;"></button> <span class="ai-tidy-status" role="status" style="color:var(--ti-muted, #94A3B8);"></span>';
    row.querySelector('.ai-tidy-btn').textContent = tr('Tidy with AI');
    row.querySelector('.ai-tidy-undo').textContent = tr('Undo');
    box.parentNode.insertBefore(row, box.nextSibling);
    var before = '';
    row.querySelector('.ai-tidy-btn').onclick = function () {
      var st = row.querySelector('.ai-tidy-status');
      st.textContent = tr('Asking the AI...');
      post('/api/ai/tidy', { text: box.value }).then(function (x) {
        if (!x.ok) { st.textContent = tr(x.j.error || 'The AI did not answer'); return; }
        before = box.value;
        put(box, x.j.text);
        st.textContent = tr('Check the note, then save it.');
        row.querySelector('.ai-tidy-undo').style.display = '';
      });
    };
    row.querySelector('.ai-tidy-undo').onclick = function () {
      put(box, before);
      this.style.display = 'none';
      row.querySelector('.ai-tidy-status').textContent = '';
    };
    if (window.refreshAiButtons) window.refreshAiButtons();
  });

  // Translate with AI: the English sheet into the language chosen in the editor; Save sheet keeps it, marked unchecked
  window.aiTranslateSheet = function () {
    var id = ($('aftercare-edit-template') || {}).value, lang = ($('aftercare-edit-lang') || {}).value || 'en';
    if (lang === 'en') { say('Choose the language to translate into first.'); return; }
    var btn = $('aftercare-translate-btn');
    btn.disabled = true;
    say('Asking the AI...');
    post('/api/ai/translate', { template_id: id, lang: lang }).then(function (x) {
      btn.disabled = false;
      if (!x.ok) { say(x.j.error || 'The AI did not answer'); return; }
      put($('aftercare-edit-title'), x.j.title);
      put($('aftercare-edit-description'), x.j.description);
      put($('aftercare-edit-steps'), x.j.steps.join('\n'));
      $('aftercare-edit-checked').checked = false;
      say('Translated by AI: check it, then Save sheet. It is marked as not checked until a native speaker ticks Checked.');
    });
  };

  // Message to enquiry: fills the new-enquiry form; the person checks and presses Save
  window.aiIntake = function () {
    var st = $('enquiry-intake-status');
    st.textContent = tr('Asking the AI...');
    post('/api/ai/intake', { text: $('enquiry-intake-text').value }).then(function (x) {
      if (!x.ok) { st.textContent = tr(x.j.error || 'The AI did not answer'); return; }
      var f = x.j.fields;
      ['name', 'email', 'phone', 'language', 'wants', 'source', 'notes'].forEach(function (k) { if (f[k]) put($('enquiry-' + k), f[k]); });
      st.textContent = tr(f.name ? 'Check every field, then save.' : 'No name in the message: type it, check every field, then save.');
    });
  };
})();
