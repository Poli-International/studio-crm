// Enquiries (1.0.66): the list by stage, one form to add or change an enquiry, the message of its stage, and
// "Book appointment", which makes the person a client and opens the booking form filled in (src/enquiries.js).
(function () {
  'use strict';
  var STAGES = ['enquiry', 'consultation', 'quote', 'deposit', 'booked', 'lost'];
  var NAMES = { enquiry: 'Enquiry', consultation: 'Consultation', quote: 'Quote', deposit: 'Deposit', booked: 'Booked', lost: 'Lost' };
  var list = [], filter = 'open', editing = null;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var say = function (m) { if (typeof showStudioToast === 'function') showStudioToast(m); };
  var money = function (n) { return n == null ? '' : (window.StudioSettings ? window.StudioSettings.format(Number(n) || 0) : Number(n).toFixed(2)); };
  var tr = function (en, a, b) { var t = (window.i18nPhrases && window.i18nPhrases.translate(en)) || en; return t.replace('{0}', a == null ? '' : a).replace('{1}', b == null ? '' : b); };
  var when = function (s) { var d = new Date(s); return s && !isNaN(d) ? d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''; };

  async function api(url, method, body) {
    var r = await fetch(url, { method: method || 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    var j = {};
    try { j = await r.json(); } catch (e) { /* no body */ }
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    return j;
  }

  // what is next for this enquiry, in a few words
  function nextOf(e) {
    if (e.stage === 'lost') return e.lost_reason || '';
    if (e.stage === 'booked') return e.appointment_id ? tr('Appointment booked') : '';
    if (e.stage === 'deposit') return e.deposit_paid ? tr('Deposit {0}, paid {1}', money(e.deposit), money(e.deposit_paid)) : tr('Deposit {0}, not paid yet', money(e.deposit));
    if (e.stage === 'quote') return e.quote != null ? tr('Quote {0}', money(e.quote)) : tr('No price yet');
    if (e.stage === 'consultation') return e.consultation_at ? when(e.consultation_at) : tr('No date yet');
    return e.email || e.phone || '';
  }

  async function loadEnquiries() {
    try { list = await api('/api/enquiries'); } catch (e) { list = []; }
    render();
  }

  function render() {
    var bar = $('enquiry-filter');
    if (!bar) return;
    var count = function (s) { return list.filter(function (e) { return s === 'open' ? !['booked', 'lost'].includes(e.stage) : e.stage === s; }).length; };
    bar.innerHTML = ['open'].concat(STAGES).map(function (s) {
      return '<button type="button" class="enquiry-chip" data-stage="' + s + '" aria-pressed="' + (filter === s) + '">' +
        esc(s === 'open' ? 'In progress' : NAMES[s]) + ' <span>' + count(s) + '</span></button>';
    }).join('');
    var rows = list.filter(function (e) { return filter === 'open' ? !['booked', 'lost'].includes(e.stage) : e.stage === filter; });
    var body = $('enquiry-rows');
    body.innerHTML = rows.length ? rows.map(function (e) {
      return '<tr data-id="' + e.id + '"><td data-no-phrase><strong>' + esc(e.name) + '</strong></td><td data-no-phrase>' + esc(e.wants || '') +
        '</td><td><span class="enquiry-stage enquiry-stage-' + esc(e.stage) + '">' + esc(NAMES[e.stage] || e.stage) + '</span></td><td data-no-phrase>' +
        esc(nextOf(e)) + '</td><td><button type="button" class="enquiry-open" data-id="' + e.id + '">Open</button></td></tr>';
    }).join('') : '<tr><td colspan="5" style="color:var(--ti-muted, #9CA3AF);">' +
      (list.length ? 'Nothing at this stage.' : 'No enquiries yet. When someone asks about a tattoo or a piercing, add them here with New enquiry.') + '</td></tr>';
  }

  var formWas = null;   // an edit sends only what changed (changedFields in app-features.js)
  function fillForm(e) {
    editing = e || null;
    var f = $('enquiry-form');
    f.reset();
    ['name', 'email', 'phone', 'language', 'wants', 'source', 'notes', 'stage', 'estimate', 'quote', 'deposit', 'deposit_paid', 'lost_reason'].forEach(function (k) {
      var el = $('enquiry-' + k);
      if (el && e && e[k] != null) el.value = e[k];
    });
    if (e && e.consultation_at) {
      var d = new Date(e.consultation_at);
      if (!isNaN(d)) $('enquiry-consultation_at').value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    }
    $('enquiry-form-title').textContent = e ? e.name : 'New enquiry';
    if (window.flagClientDebt) window.flagClientDebt($('enquiry-debt'), e ? { clientId: e.client_id, phone: e.phone, email: e.email } : null);
    $('enquiry-stage-fields').style.display = e ? '' : 'none';
    ['enquiry-message-btn', 'enquiry-book-btn', 'enquiry-delete-btn'].forEach(function (id) { $(id).style.display = e ? '' : 'none'; });
    $('enquiry-book-btn').style.display = e && !['booked', 'lost'].includes(e.stage) ? '' : 'none';
    if (window.refreshAiButtons) window.refreshAiButtons();
    showStageFields();
    formWas = e ? formData() : null;
    $('enquiry-editor').style.display = '';
    $('enquiry-name').focus();
  }

  // only the fields of the stage it is at, and of the stages before
  function showStageFields() {
    var at = STAGES.indexOf($('enquiry-stage').value);
    document.querySelectorAll('#enquiry-stage-fields [data-from]').forEach(function (el) {
      var from = el.getAttribute('data-from');
      el.style.display = from === 'lost' ? ($('enquiry-stage').value === 'lost' ? '' : 'none') : (at >= STAGES.indexOf(from) ? '' : 'none');
    });
  }

  function closeForm() { $('enquiry-editor').style.display = 'none'; editing = null; }

  function formData() {
    var out = {};
    ['name', 'email', 'phone', 'language', 'wants', 'source', 'notes'].forEach(function (k) { out[k] = $('enquiry-' + k).value; });
    if (editing) {
      ['stage', 'estimate', 'quote', 'deposit', 'deposit_paid', 'lost_reason'].forEach(function (k) { out[k] = $('enquiry-' + k).value; });
      var c = $('enquiry-consultation_at').value;
      out.consultation_at = c ? new Date(c).toISOString() : '';
      if (out.stage === editing.stage) delete out.stage;
      // the estimate typed now becomes the quote, unless the quote was changed by hand
      if (String(out.quote) === String(editing.quote == null ? '' : editing.quote) && String(out.estimate) !== String(editing.estimate == null ? '' : editing.estimate)) delete out.quote;
    }
    return out;
  }

  async function save(ev) {
    if (ev) ev.preventDefault();
    try {
      var e = editing ? await api('/api/enquiries/' + editing.id, 'PATCH', changedFields(formWas, formData())) : await api('/api/enquiries', 'POST', formData());
      say(editing ? 'Enquiry saved' : 'Enquiry added');
      await loadEnquiries();
      fillForm(e);
    } catch (err) { say(err.message); }
  }

  async function message() {
    if (!editing) return;
    try { await save(); await api('/api/enquiries/' + editing.id + '/message', 'POST'); } catch (err) { say(err.message); }
  }

  async function book() {
    if (!editing) return;
    var e = editing;
    try {
      var r = await api('/api/enquiries/' + e.id + '/client', 'POST');
      openNewAppointmentModal();
      window.bookingEnquiryId = e.id;
      var set = function (id, v) { var el = $(id); if (el && v != null && v !== '') el.value = v; };
      set('new-appt-client-id', String(r.client.id));
      set('new-appt-client', r.client.name);
      if (window.flagClientDebt) window.flagClientDebt($('new-appt-debt'), { clientId: r.client.id });
      set('new-appt-price', e.quote);
      set('new-appt-deposit', e.deposit_paid);
      set('new-appt-notes', e.wants);
    } catch (err) { say(err.message); }
  }

  async function remove() {
    if (!editing) return;
    if (!window.confirm(tr('Delete the enquiry of {0}? Their details go with it.', editing.name))) return;
    try { await api('/api/enquiries/' + editing.id, 'DELETE'); closeForm(); say('Enquiry deleted'); loadEnquiries(); } catch (err) { say(err.message); }
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('.enquiry-chip, .enquiry-open');
    if (!t) return;
    if (t.classList.contains('enquiry-chip')) { filter = t.getAttribute('data-stage'); render(); return; }
    var e = list.find(function (x) { return String(x.id) === t.getAttribute('data-id'); });
    if (e) fillForm(e);
  });
  document.addEventListener('DOMContentLoaded', function () {
    if (!$('enquiry-form')) return;
    $('enquiry-form').addEventListener('submit', save);
    $('enquiry-stage').addEventListener('change', showStageFields);
  });

  window.loadEnquiries = loadEnquiries;
  window.openNewEnquiry = function () { fillForm(null); };
  window.closeEnquiryForm = closeForm;
  window.sendEnquiryMessage = message;
  window.currentEnquiry = function () { return editing; };
  window.enquiryIsNew = function () { return !editing; };   // Message to enquiry (1.0.75)
  window.bookEnquiry = book;
  window.deleteEnquiry = remove;
})();
