// 1.0.60: the Calendar as a grid (day: one column per artist or per station; week: one column per day),
// the list staying as a third view; and Today on the Dashboard: the day's appointments, each with its next step.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (s) { return (window.pdfLabel ? window.pdfLabel(s) : s); };
  // quotes too: esc is used inside title="..." (security audit 2026-12-20: a service name broke out of the attribute)
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var getJSON = function (u) { return fetch(u).then(function (r) { return r.ok ? r.json() : []; }, function () { return []; }); };
  var dayKey = function (d) { return d.toLocaleDateString('sv'); };           // the studio day, as the server counts it
  var hhmm = function (d) { return d.toTimeString().slice(0, 5); };
  var PX = 48;                                                                 // one hour, in pixels
  var COLOURS = { scheduled: '#3B82F6', confirmed: '#0D9488', completed: '#10B981', cancelled: '#64748B', 'no-show': '#64748B' };
  var FREE = { cancelled: 1, 'no-show': 1 };

  // ---- Calendar grid -------------------------------------------------------------------------
  var view = localStorage.getItem('studio_crm_cal_view') || 'day';
  var by = localStorage.getItem('studio_crm_cal_by') || 'artist';
  var cursor = new Date(); cursor.setHours(0, 0, 0, 0);

  function weekStart(d) { var s = new Date(d); s.setDate(s.getDate() - ((s.getDay() + 6) % 7)); return s; }   // Monday
  function addDays(d, n) { var s = new Date(d); s.setDate(s.getDate() + n); return s; }

  function toolbar() {
    var bar = $('cal-grid-bar');
    if (!bar) return;
    bar.querySelectorAll('[data-cal-view]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-cal-view') === view)); });
    bar.querySelectorAll('[data-cal-by]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-cal-by') === by)); b.style.display = view === 'day' ? '' : 'none'; });
    var label = view === 'week'
      ? weekStart(cursor).toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' - ' + addDays(weekStart(cursor), 6).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })
      : cursor.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    $('cal-grid-label').textContent = label;
    $('cal-grid-nav').style.display = view === 'list' ? 'none' : '';
    $('cal-grid').style.display = view === 'list' ? 'none' : '';
    var list = $('appointments-widget');
    if (list) list.style.display = view === 'list' ? '' : 'none';
  }

  // side by side when two appointments in one column overlap; a clash is marked
  function lanes(items) {
    items.sort(function (a, b) { return a.s - b.s; });
    var ends = [];
    items.forEach(function (it) {
      var lane = ends.findIndex(function (e) { return e <= it.s; });
      if (lane < 0) { lane = ends.length; ends.push(0); }
      ends[lane] = it.e; it.lane = lane;
    });
    items.forEach(function (it) {
      var over = items.filter(function (o) { return o !== it && o.s < it.e && it.s < o.e; });
      it.lanes = 1 + Math.max(0, over.length ? Math.max.apply(null, over.map(function (o) { return o.lane; })) : 0, it.lane);
      it.clash = !it.free && over.some(function (o) { return !o.free; });
    });
    return items;
  }

  function render() {
    toolbar();
    var grid = $('cal-grid');
    if (!grid || view === 'list') return Promise.resolve();
    return Promise.all([getJSON('/api/appointments'), getJSON('/api/staff'), getJSON('/api/stations')]).then(function (r) {
      var appts = (Array.isArray(r[0]) ? r[0] : []).filter(function (a) { return a && a.datetime && !a.archived; });
      var days = view === 'week' ? [0, 1, 2, 3, 4, 5, 6].map(function (i) { return addDays(weekStart(cursor), i); }) : [cursor];
      var keys = days.map(dayKey);
      var shown = appts.filter(function (a) { return keys.indexOf(dayKey(new Date(a.datetime))) >= 0; });
      // the columns
      var cols;
      if (view === 'week') cols = days.map(function (d) { return { key: dayKey(d), title: d.toLocaleDateString([], { weekday: 'short', day: 'numeric' }), day: d, match: function (a) { return dayKey(new Date(a.datetime)) === dayKey(d); } }; });
      else if (by === 'station') {
        cols = (Array.isArray(r[2]) ? r[2] : []).map(function (s) { return { title: s.name, station: s.name, match: function (a) { return a.station === s.name; } }; });
        if (!cols.length || shown.some(function (a) { return !a.station; })) cols.push({ title: tr('No station'), station: '', match: function (a) { return !a.station; } });
      } else {
        var staff = (Array.isArray(r[1]) ? r[1] : []).filter(function (p) { return !p.archived && p.status !== 'archived'; });
        // the artists, as in the booking form (a manager only when alone), and anyone booked that day
        var people = staff.filter(function (p) { return p.role !== 'manager' || staff.length === 1 || shown.some(function (a) { return a.staff_name === p.name; }); });
        cols = people.map(function (p) { return { title: p.name, artist: p.name, match: function (a) { return a.staff_name === p.name; } }; });
        var named = people.map(function (p) { return p.name; });
        if (shown.some(function (a) { return named.indexOf(a.staff_name) < 0; })) cols.push({ title: tr('No artist'), artist: '', match: function (a) { return named.indexOf(a.staff_name) < 0; } });
      }
      // the hours: 8 to 22, longer when an appointment is outside them
      var from = 8, to = 22;
      shown.forEach(function (a) {
        var d = new Date(a.datetime), h = d.getHours() + d.getMinutes() / 60;
        from = Math.min(from, Math.floor(h)); to = Math.max(to, Math.ceil(h + (Number(a.duration_minutes) || 60) / 60));
      });
      to = Math.min(to, 24);
      var height = (to - from) * PX;
      var hours = '';
      for (var h = from; h < to; h++) hours += '<div style="height:' + PX + 'px;border-top:1px solid var(--ti-panel2, #1E293B);font-size:0.7rem;color:var(--ti-muted, #94A3B8);padding-right:6px;text-align:right;">' + String(h).padStart(2, '0') + ':00</div>';
      var html = '<div style="display:grid;grid-template-columns:52px repeat(' + cols.length + ', minmax(110px, 1fr));min-width:' + (52 + cols.length * 110) + 'px;">'
        + '<div></div>' + cols.map(function (c) { return '<div style="padding:6px 4px;font-size:0.78rem;font-weight:800;color:var(--ti-text, #F8FAFC);text-align:center;border-bottom:1px solid var(--ti-line, #334155);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(c.title) + '</div>'; }).join('')
        + '<div>' + hours + '</div>';
      cols.forEach(function (c, ci) {
        var items = lanes(shown.filter(c.match).map(function (a) {
          var d = new Date(a.datetime), s = d.getHours() * 60 + d.getMinutes();
          return { a: a, s: s, e: s + (Number(a.duration_minutes) || 60), free: !!FREE[a.status] };
        }));
        html += '<div data-cal-col="' + ci + '" style="position:relative;height:' + height + 'px;border-left:1px solid var(--ti-panel2, #1E293B);background:repeating-linear-gradient(to bottom, transparent 0, transparent ' + (PX - 1) + 'px, var(--ti-panel2, #1E293B) ' + (PX - 1) + 'px, var(--ti-panel2, #1E293B) ' + PX + 'px);cursor:copy;">'
          + items.map(function (it) {
            var a = it.a, w = 100 / it.lanes;
            var label = hhmm(new Date(a.datetime)) + ' ' + (a.client_name || '') + (a.service_type ? ', ' + a.service_type : '') + (view === 'week' && a.staff_name ? ' (' + a.staff_name + ')' : '');
            return '<button type="button" data-appt="' + Number(a.id) + '" title="' + esc(label + ' - ' + tr(a.status || 'scheduled') + (it.clash ? ' - ' + tr('Clash: booked twice at this time') : '')) + '"'
              + ' style="position:absolute;top:' + ((it.s / 60 - from) * PX) + 'px;height:' + Math.max(18, (it.e - it.s) / 60 * PX - 2) + 'px !important;left:calc(' + (it.lane * w) + '% + 2px);width:calc(' + w + '% - 4px);'
              + 'background:' + (COLOURS[a.status] || COLOURS.scheduled) + ';opacity:' + (it.free ? '0.55' : '1') + ';color:#FFF;border:' + (it.clash ? '2px solid #F87171' : 'none') + ';border-radius:6px;padding:2px 5px;font-size:0.72rem;text-align:left;overflow:hidden;cursor:pointer;line-height:1.25;' + (it.free ? 'text-decoration:line-through;' : '') + '">'
              + (it.clash ? '<strong>! </strong>' : '') + esc(label) + '</button>';
          }).join('') + '</div>';
      });
      grid.innerHTML = html + '</div>' + (shown.length ? '' : '<p style="margin:8px 0 0;font-size:0.8rem;color:var(--ti-muted, #94A3B8);">' + esc(tr('Nothing booked. Click a time to book it.')) + '</p>');
      grid._cols = cols; grid._from = from;
    });
  }

  function bookAt(col, minutes) {
    var c = $('cal-grid')._cols[col];
    var day = view === 'week' ? c.day : cursor;
    window.openNewAppointmentModal();
    var set = function (id, v) { var el = $(id); if (el) el.value = v; };
    set('new-appt-date', dayKey(day));
    set('new-appt-time', String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0'));
    if (c.artist) set('new-appt-artist', c.artist);
    if (c.station !== undefined && c.station !== '') {
      // the station list is filled when the form opens: choose it once it is there
      var tries = 0, pick = function () { var s = $('new-appt-station'); if (s && [].some.call(s.options, function (o) { return o.value === c.station; })) s.value = c.station; else if (tries++ < 20) setTimeout(pick, 100); };
      pick();
    }
  }

  function wire() {
    var bar = $('cal-grid-bar'), grid = $('cal-grid');
    if (!bar || !grid) return;
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.calView) { view = b.dataset.calView; localStorage.setItem('studio_crm_cal_view', view); }
      if (b.dataset.calBy) { by = b.dataset.calBy; localStorage.setItem('studio_crm_cal_by', by); }
      if (b.dataset.calMove) {
        var step = view === 'week' ? 7 : 1, m = b.dataset.calMove;
        if (m === 'today') { cursor = new Date(); cursor.setHours(0, 0, 0, 0); } else cursor = addDays(cursor, m === 'next' ? step : -step);
      }
      render();
    });
    grid.addEventListener('click', function (e) {
      var appt = e.target.closest('[data-appt]');
      if (appt) { window.openEditAppointment(Number(appt.dataset.appt)); return; }
      var col = e.target.closest('[data-cal-col]');
      if (!col) return;
      var y = e.clientY - col.getBoundingClientRect().top;
      var minutes = Math.floor((grid._from * 60 + y / PX * 60) / 30) * 30;   // to the half hour
      bookAt(Number(col.dataset.calCol), Math.max(0, Math.min(minutes, 23 * 60 + 30)));
    });
  }

  // ---- Today ---------------------------------------------------------------------------------
  var STEP = {
    arrived: ['Arrived', 'Arrived'], form: ['Form signed', 'Sign the form'], lots: ['Lots used', 'Record lots used'], done: ['Session done', 'Session done'],
    paid: ['Paid', 'Take payment'], aftercare: ['Aftercare given', 'Give aftercare'], followup: ['Follow-up booked', 'Book follow-up'],
  };
  var today = [];
  function renderToday() {
    var box = $('today-list');
    if (!box) return Promise.resolve();
    return Promise.all([getJSON('/api/today'), getJSON('/api/balances')]).then(function (got) {
      var l = got[0];
      today = Array.isArray(l) ? l : [];
      // a balance promised for today or before stays here until it is paid (Henry, 2026-12-20)
      var d = new Date(), day = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      var dues = (Array.isArray(got[1]) ? got[1] : []).filter(function (b) { return b.due && b.due <= day; }).map(function (b) {
        return '<div data-balance-row="' + Number(b.appointment_id) + '" style="display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:8px 0;border-top:1px solid var(--ti-line, #374151);font-size:0.85rem;">'
          + '<strong style="color:var(--ti-alert, #EF4444);">' + esc(tr('Balance due')) + '</strong>'
          + '<span style="font-weight:700;">' + esc(b.client_name) + '</span>'
          + '<span style="color:var(--ti-muted, #94A3B8);">' + esc(b.due) + '</span>'
          + '<strong style="color:var(--ti-alert, #EF4444);">' + esc(window.StudioSettings ? window.StudioSettings.format(Number(b.owed)) : Number(b.owed).toFixed(2)) + '</strong>'
          + '<span style="margin-left:auto;"><button type="button" onclick="payBalance(' + Number(b.appointment_id) + ')" style="padding:5px 12px;background:var(--ti-green, #10B981);color:#FFF;border:none;border-radius:6px;font-size:0.8rem;font-weight:700;cursor:pointer;">' + esc(tr('Take payment')) + '</button></span></div>';
      }).join('');
      if (!today.length) { box.innerHTML = dues + '<p style="margin:0;font-size:0.85rem;color:var(--ti-muted, #94A3B8);">' + esc(tr('No appointments today.')) + '</p>'; return; }
      box.innerHTML = dues + today.map(function (t, i) {
        var off = !!FREE[t.status];
        var chips = Object.keys(STEP).map(function (k) {
          var done = t.steps[k];
          var name = tr(k === 'followup' && t.no_followup ? 'No follow-up needed' : STEP[k][0]);
          return '<span title="' + esc(name) + '" aria-label="' + esc(name + ': ' + tr(done ? 'done' : 'not yet')) + '" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + (done ? 'var(--ti-green, #10B981)' : 'transparent') + ';border:1px solid ' + (done ? 'var(--ti-green, #10B981)' : 'var(--ti-line2, #475569)') + ';"></span>';
        }).join('');
        var action = off ? '<span style="color:var(--ti-muted, #94A3B8);">' + esc(tr(t.status)) + '</span>'
          : t.next ? '<button type="button" data-today="' + i + '" style="padding:5px 12px;background:var(--ti-blue, #3B82F6);color:#FFF;border:none;border-radius:6px;font-size:0.8rem;font-weight:700;cursor:pointer;">' + esc(tr(STEP[t.next][1])) + '</button>'
          : '<span style="color:var(--ti-green, #34D399);font-weight:700;">' + esc(tr('All done')) + '</span>';
        if (t.next === 'followup') action = '<button type="button" onclick="noFollowUp(' + Number(t.id) + ')" style="padding:4px 8px;border-radius:6px;font-size:0.72rem;font-weight:700;cursor:pointer;background:transparent;color:var(--ti-text, #E2E8F0);border:1px solid var(--ti-line2, #475569);">' + esc(tr('No follow-up needed')) + '</button>' + action;
        // did not come, called to cancel, or another day (Henry, 2026-12-21); Undo for a wrong press
        if (window.apptOpen(t)) action = '<button type="button" onclick="openEditAppointment(' + Number(t.id) + ')" style="padding:4px 8px;border-radius:6px;font-size:0.72rem;font-weight:700;cursor:pointer;background:transparent;color:var(--ti-text, #E2E8F0);border:1px solid var(--ti-line2, #475569);">' + esc(tr('Reschedule')) + '</button>' + window.apptStatusButtons(t.id, t.status) + action;
        else action = window.apptStatusButtons(t.id, t.status, t.deposit_paid) + action;
        return '<div data-today-row="' + Number(t.id) + '" style="display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:8px 0;border-top:1px solid var(--ti-line, #374151);font-size:0.85rem;' + '' + '">'
          + '<strong style="min-width:3.2em;">' + esc(hhmm(new Date(t.datetime))) + '</strong>'
          + '<span style="font-weight:700;">' + esc(t.client_name) + '</span>'
          + '<span style="color:var(--ti-muted, #94A3B8);">' + esc([t.service_type, t.staff_name, t.station].filter(Boolean).join(' · ')) + '</span>'
          + '<span style="display:flex;gap:4px;">' + chips + '</span>'
          + '<span style="margin-left:auto;display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:flex-end;">' + action + '</span></div>';
      }).join('');
    });
  }

  window.noFollowUp = function (id) {
    fetch('/api/appointments/' + id + '/no-followup', { method: 'POST' }).then(function (r) { if (!r.ok) throw new Error(); return renderToday(); })
      .catch(function () { window.showStudioToast('Could not save: the server did not answer'); });
  };

  function nextStep(i) {
    var t = today[i];
    if (!t) return;
    if (t.next === 'arrived') fetch('/api/appointments/' + t.id + '/arrived', { method: 'POST' }).then(renderToday);
    // the form itself, as Clients, Sign Waiver opens it: the profile left the desk guessing which form (Henry, 2026-12-17)
    else if (t.next === 'form') window.openFormBuilderModal(t.client_id, t.client_name);
    else if (t.next === 'aftercare') window.openClientProfileModal(t.client_id);
    else if (t.next === 'lots') window.openVisit(t.id);
    else if (t.next === 'done') window.setAppointmentStatus(t.id, 'completed');
    else if (t.next === 'paid') window.openQuickRecordPaymentModal({ clientId: t.client_id, staffId: t.staff_id, appointmentId: t.id, amount: t.to_pay == null ? Math.max(0, t.price - t.deposit_paid) : t.to_pay });
    else if (t.next === 'followup') {
      window.openNewAppointmentModal();
      var c = $('new-appt-client'), id = $('new-appt-client-id');
      if (c) c.value = t.client_name;
      if (id) id.value = String(t.client_id);
      if (window.flagClientDebt) window.flagClientDebt($('new-appt-debt'), { clientId: t.client_id });
    }
  }

  // every change to an appointment (booked, moved, completed, removed) goes through renderAppointmentsList
  function hook() {
    var list = window.renderAppointmentsList;
    if (typeof list !== 'function' || list.__dayViews) return;
    var wrapped = function () { var p = list.apply(this, arguments); render(); renderToday(); return p; };
    wrapped.__dayViews = true;
    window.renderAppointmentsList = wrapped;
    // a payment, an aftercare sheet or a signed form changes a step without touching the appointment: when its window closes
    var hide = window.forceHideModal;
    if (typeof hide === 'function') window.forceHideModal = function () { var r = hide.apply(this, arguments); renderToday(); return r; };
    // the consent form builder closes itself without forceHideModal: Today waited a minute for the signed form (1.0.79)
    var closeFb = window.closeFormBuilderModal;
    if (typeof closeFb === 'function') window.closeFormBuilderModal = function () { var r = closeFb.apply(this, arguments); renderToday(); return r; };
  }

  document.addEventListener('DOMContentLoaded', function () {
    hook(); wire(); render(); renderToday();
    var box = $('today-list');
    if (box) box.addEventListener('click', function (e) { var b = e.target.closest('[data-today]'); if (b) nextStep(Number(b.dataset.today)); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) renderToday(); });
    setInterval(renderToday, 60 * 1000);
  });
  // the dates are in the CRM's language: drawn again when it changes
  window.addEventListener('studioLanguageChanged', function () { render(); });
  window.renderCalendarGrid = render;
  window.renderToday = renderToday;
})();
