// Settings, AI (your own key) (1.0.70, src/ai.js): the provider, the key (never shown back), the model, the
// monthly cap, a test call, and this month's calls. Administrators only: for anyone else the group is hidden.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var tr = function (en, a, b) {
    var t = (window.i18nPhrases && window.i18nPhrases.translate(en)) || en;
    return t.replace('{0}', a == null ? '' : a).replace('{1}', b == null ? '' : b);
  };
  var usd = function (n) { n = Number(n) || 0; return '$' + (n > 0 && n < 0.01 ? n.toFixed(4) : n.toFixed(2)); };
  var NOTES = {
    anthropic: 'Make a key at console.anthropic.com (API keys). claude-haiku-5-5 is the cheapest Claude model and is enough for drafts.',
    gemini: "Make a key at aistudio.google.com. Google's free tier may use what is sent to improve its products: use a paid key for anything with client details, and check Google's terms.",
    openai: "Make a key at platform.openai.com. Enter the model's name and prices from OpenAI's pricing page.",
    openrouter: 'One key for many models, at openrouter.ai. Enter the model name as OpenRouter writes it, and its prices.',
    deepseek: 'Make a key at platform.deepseek.com, and enter the model name and prices from its pricing page.',
    mistral: 'Make a key at console.mistral.ai, and enter the model name and prices from its pricing page.',
    local: 'Ollama runs a model on this computer: nothing leaves the building, and it costs nothing. It needs a fairly strong computer, and the drafts are simpler.',
    lmstudio: 'LM Studio runs a model on this computer: nothing leaves the building, and it costs nothing. Start its local server first.',
    custom: 'Any provider that offers an OpenAI-style address. Enter its address, the model name and its prices.',
  };
  // Which model to choose for reading documents (1.0.71): named for Claude; for the others the studio's own provider
  // lists its models (List the models), since their names and prices change every few months.
  var DOC_ADVICE = {
    anthropic: 'Recommended: claude-haiku-5-5 reads clear photos and PDFs for under a tenth of a US cent a page. For poor photos or handwriting: claude-sonnet-5-5, about 1.5 US cents a page.',
    gemini: 'Recommended: a Gemini "Flash" model for clear photos and PDFs, a "Pro" model for poor photos. Press List the models for the names your key can use, and enter the prices from Google\'s price page. Use a paid key for certificates: the free tier may use what you send.',
    openai: 'Recommended: a "mini" model for clear photos and PDFs, the full model for poor photos. Press List the models for the names your key can use, and enter the prices from OpenAI\'s price page.',
    openrouter: 'Choose a model that reads images (OpenRouter lists "image" among its inputs). Press List the models to see them all.',
    deepseek: 'DeepSeek\'s own models may not read images. If a reading fails, choose another provider.',
    mistral: 'Choose a Mistral model that reads images. Press List the models for the names your key can use.',
    local: 'Choose a model that reads images (often "vision" or "vl" in its name). Slower and less accurate than the online ones, but nothing leaves the building.',
    lmstudio: 'Choose a model that reads images (often "vision" or "vl" in its name). Slower and less accurate than the online ones, but nothing leaves the building.',
    custom: 'The model must read images. Press List the models to see what the address offers.',
  };
  var current = null;
  var status = function (text, bad) { var p = $('ai-status'); if (p) { p.textContent = text; p.style.color = bad ? 'var(--ti-alert-ink, #F87171)' : 'var(--ti-text2, #D1D5DB)'; } };

  function showFor(id) {
    var p = (current && current.providers[id]) || {};
    $('ai-key-box').style.display = p.keyless ? 'none' : '';
    $('ai-base-box').style.display = p.kind === 'anthropic' ? 'none' : '';
    $('ai-provider-note').textContent = tr(NOTES[id] || '');
    $('ai-doc-advice').textContent = tr(DOC_ADVICE[id] || '');
  }
  function fill(s) {
    current = s;
    var sel = $('ai-provider');
    sel.innerHTML = Object.keys(s.providers).map(function (k) { return '<option value="' + esc(k) + '">' + esc(tr(s.providers[k].label)) + '</option>'; }).join('');
    sel.value = s.provider;
    $('ai-key').value = '';
    $('ai-key').placeholder = s.key_set ? tr('Saved: type a new one to change it') : '';
    $('ai-base').value = s.base_url || '';
    $('ai-model').value = s.model || '';
    $('ai-cap').value = s.cap;
    $('ai-price-in').value = s.price_in == null ? '' : s.price_in;
    $('ai-price-out').value = s.price_out == null ? '' : s.price_out;
    [].forEach.call(document.querySelectorAll('.ai-price-box'), function (b) { b.style.display = s.price_known ? 'none' : ''; });
    $('ai-forget-btn').style.display = s.key_set ? '' : 'none';
    $('ai-doc-model').value = s.doc_model || '';
    $('ai-doc-price-in').value = s.doc_price_in == null ? '' : s.doc_price_in;
    $('ai-doc-price-out').value = s.doc_price_out == null ? '' : s.doc_price_out;
    [].forEach.call(document.querySelectorAll('.ai-doc-price-box'), function (b) { b.style.display = s.doc_price_known ? 'none' : ''; });
    // each feature: its switch, and what it sends
    $('ai-features').innerHTML = Object.keys(s.features_list || {}).map(function (k) {
      var f = s.features_list[k];
      return '<label style="display:flex;gap:8px;align-items:flex-start;cursor:pointer;"><input type="checkbox" data-ai-feature="' + esc(k) + '"' + (s.features[k] ? ' checked' : '') +
        ' style="margin-top:3px;"><span><strong>' + esc(tr(f.name)) + '</strong><br><span style="color:var(--ti-muted, #9CA3AF);font-size:0.8rem;">' + esc(tr('It sends: {0}', tr(f.sends))) + '</span></span></label>';
    }).join('');
    $('ai-facts').value = s.studio_facts || '';
    showFor(s.provider);
  }
  function renderUsage(u) {
    $('ai-month').textContent = tr('Spent this month: {0} of {1}.', usd(u.month_cost), usd(u.cap));
    var OUT = { ok: 'Used', refused: 'Declined by the provider', error: 'Failed' };
    $('ai-log').innerHTML = u.calls.length ? '<table style="width:100%;border-collapse:collapse;"><thead><tr>' +
      ['When', 'Feature', 'Model', 'Tokens', 'Cost', 'Result'].map(function (h) { return '<th style="text-align:left;padding:3px 6px;border-bottom:1px solid var(--ti-line2, #475569);">' + esc(tr(h)) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + u.calls.slice(0, 10).map(function (c) {
        return '<tr>' + [new Date(c.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }), tr({ test: 'Test', message: 'Write a message', help: 'How do I...?', invoice: 'Read an invoice', certificate: 'Read a certificate', autoclave: 'Read an autoclave printout' }[c.feature] || c.feature), c.model,
          c.tokens_in + ' + ' + c.tokens_out, usd(c.cost), tr(OUT[c.outcome] || c.outcome) + (c.accepted_by ? ' (' + c.accepted_by + ')' : '')].map(function (v) { return '<td style="padding:3px 6px;">' + esc(v) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table>' : esc(tr('No AI call yet.'));
  }
  function load() {
    var card = $('ai-settings-card');
    if (!card) return;
    fetch('/api/ai/settings').then(function (r) {
      if (r.status === 403) { var g = $('settings-g-ai'), b = document.querySelector('button[data-goto="settings-g-ai"]'); if (g) g.style.display = 'none'; if (b) b.style.display = 'none'; return null; }
      return r.ok ? r.json() : null;
    }).then(function (s) { if (s) { fill(s); loadUsage(); } }, function () {});
  }
  function loadUsage() { fetch('/api/ai/usage').then(function (r) { return r.ok ? r.json() : null; }).then(function (u) { if (u) renderUsage(u); }, function () {}); }
  function put(body) {
    return fetch('/api/ai/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); });
  }

  window.aiProviderChanged = function () {
    // on screen only: the new provider's address and model; Save keeps them (the key stays)
    var id = $('ai-provider').value, p = current.providers[id] || {};
    $('ai-base').value = p.base || '';
    $('ai-model').value = p.model || '';
    $('ai-doc-model').value = '';
    $('ai-model-list').innerHTML = '';
    var known = { 'claude-haiku-5-5': 1, 'claude-sonnet-5-5': 1, 'claude-opus-5-5': 1 }[p.model];
    [].forEach.call(document.querySelectorAll('.ai-price-box'), function (b) { b.style.display = known ? 'none' : ''; });
    showFor(id);
    status('');
    if (!p.model) $('ai-model').focus();
  };
  window.saveAiSettings = function (e) {
    if (e) e.preventDefault();
    var body = { provider: $('ai-provider').value, base_url: $('ai-base').value, model: $('ai-model').value, cap: $('ai-cap').value,
      price_in: $('ai-price-in').value, price_out: $('ai-price-out').value, studio_facts: $('ai-facts').value, features: {},
      doc_model: $('ai-doc-model').value, doc_price_in: $('ai-doc-price-in').value, doc_price_out: $('ai-doc-price-out').value };
    [].forEach.call(document.querySelectorAll('[data-ai-feature]'), function (c) { body.features[c.getAttribute('data-ai-feature')] = c.checked; });
    if ($('ai-key').value) body.key = $('ai-key').value;
    return put(body).then(function (x) {
      if (!x.ok) { status(tr(x.j.error || 'Could not save'), true); return false; }
      fill(x.j); status(tr('Saved')); if (window.refreshAiButtons) window.refreshAiButtons(); return x.j;
    }, function () { status(tr('Could not save'), true); return false; });
  };
  window.testAiSettings = function () {
    status(tr('Asking the AI...'));
    window.saveAiSettings().then(function (saved) {
      if (!saved) return;
      // no key yet: say so here, without a call the server would refuse
      if (!saved.key_set && !(saved.providers[saved.provider] || {}).keyless) { status(tr('Enter the key from your AI provider in Settings, AI first.'), true); return; }
      if (!saved.model) { status(tr('Enter the name of the model.'), true); $('ai-model').focus(); return; }
      var lang = (window.i18n && window.i18n.getLanguage && window.i18n.getLanguage()) || 'en';
      fetch('/api/ai/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: lang }) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (x) {
          status(x.ok ? tr('It works. The AI answered: "{0}" (cost {1}).', x.j.words, usd(x.j.cost)) : tr(x.j.error || 'The AI did not answer'), !x.ok);
          loadUsage();
        }, function () { status(tr('The AI did not answer'), true); });
    });
  };
  // the provider's own list, offered in both model boxes
  window.listAiModels = function () {
    status(tr('Asking the provider...'));
    window.saveAiSettings().then(function (saved) {
      if (!saved) return;
      if (!saved.key_set && !(saved.providers[saved.provider] || {}).keyless) { status(tr('Enter the key from your AI provider in Settings, AI first.'), true); return; }
      fetch('/api/ai/models').then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
        if (!x.ok) { status(tr(x.j.error || 'The provider did not answer'), true); return; }
        $('ai-model-list').innerHTML = x.j.models.map(function (m) { return '<option value="' + esc(m) + '">'; }).join('');
        status(tr('{0} models: choose one in a Model box (click it, or start typing).', x.j.models.length));
      }, function () { status(tr('The provider did not answer'), true); });
    });
  };
  window.forgetAiKey = function () {
    put({ forget_key: true }).then(function (x) { if (x.ok) { fill(x.j); status(tr('The key is forgotten: the AI is off.')); } });
  };

  window.renderAiSettingsCard = load;
})();
