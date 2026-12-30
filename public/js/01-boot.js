// Ensure global jsPDF reference alias
    if (window.jspdf && window.jspdf.jsPDF && !window.jsPDF) {
        window.jsPDF = window.jspdf.jsPDF;
    }
    // Suppress ResizeObserver loop errors which are benign browser notifications
    window.addEventListener('error', function(e) {
        if (e && e.message && (
            e.message.indexOf('ResizeObserver loop completed with undelivered notifications') !== -1 ||
            e.message.indexOf('ResizeObserver loop limit exceeded') !== -1
        )) {
            if (e.stopImmediatePropagation) e.stopImmediatePropagation();
            if (e.stopPropagation) e.stopPropagation();
            if (e.preventDefault) e.preventDefault();
            return true;
        }
    });
    window.addEventListener('unhandledrejection', function(e) {
        if (e && e.reason && e.reason.message && (
            e.reason.message.indexOf('ResizeObserver loop completed with undelivered notifications') !== -1 ||
            e.reason.message.indexOf('ResizeObserver loop limit exceeded') !== -1
        )) {
            if (e.preventDefault) e.preventDefault();
        }
    });
    // Immediate anti-flicker theme initialization on page load
    (function() {
        try {
            // Anodised Titanium is dark only (Patrick, 2026-10-20); prints, PDFs and the kiosk stay light.
            document.documentElement.classList.add('dark-mode');
            document.documentElement.setAttribute('data-theme', 'dark');
        } catch (e) {}
    })();

// A double tap on Save sent every form twice: two clients, two bookings. The same form
// sent again with the same content within a moment is dropped before it reaches the form;
// different content (add a person, then edit them in the same form) goes through.
// ponytail: time window, not request tracking; resending the same failed save waits 1.5 s.
document.addEventListener('submit', function (e) {
  var form = e.target, sent = '';
  try { sent = JSON.stringify(Array.from(new FormData(form).entries())) + [].map.call(form.elements, function (f) { return f.value; }).join('|'); } catch (err) {}
  if (form.__sent === sent && Date.now() - form.__sentAt < 1500) { e.preventDefault(); e.stopPropagation(); return; }
  form.__sent = sent;
  form.__sentAt = Date.now();
}, true);

// Screen readers: most fields have a placeholder or a caption in front of them but no
// label tied to them, so they were read out as "edit text". Give each one that name.
function nameUnlabelledField(f) {
  if (!f.matches || !f.matches('input:not([type=hidden]),select,textarea')) return;
  if ((f.labels && f.labels.length) || f.getAttribute('aria-label') || f.getAttribute('aria-labelledby') || f.title) return;
  var prev = f.previousElementSibling;
  var text = (f.placeholder || (prev && /^(LABEL|SPAN|STRONG|B|DIV|P)$/.test(prev.tagName) ? prev.innerText : '') || '').trim();
  if (text) f.setAttribute('aria-label', text.slice(0, 80));
}
document.addEventListener('DOMContentLoaded', function () { document.querySelectorAll('input,select,textarea').forEach(nameUnlabelledField); });
document.addEventListener('focusin', function (e) { nameUnlabelledField(e.target); });

// Staff levels: when the server refuses an action for this person's level, say so. The screens
// would otherwise report "the server did not answer".
(function () {
  var realFetch = window.fetch;
  // The CRM computer off or asleep: Calendar said "Nothing booked" and Finance "Nobody owes anything" (1.0.99). A bar says
  // so until it answers again, then offers to load the page again (a button: something may be typed in a window). Asked a second time first: one lost answer is nothing.
  var asking = 0;
  function ask() {
    realFetch('/api/access', { cache: 'no-store' }).then(function () {
      asking = 0;
      var bar = document.getElementById('crm-lost-bar');
      if (!bar) return;
      bar.textContent = 'The CRM answers again.';
      bar.style.background = '#047857';
      var again = document.createElement('button');
      again.type = 'button';
      again.textContent = 'Load the page again';
      again.style.cssText = 'margin-left:12px;padding:6px 12px;border:0;border-radius:6px;font-weight:700;cursor:pointer;';
      again.onclick = function () { location.reload(); };
      bar.appendChild(again);
    }, function () {
      var old = document.getElementById('crm-lost-bar');
      if (!old || old.querySelector('button')) {
        if (old) old.remove();
        var bar = document.createElement('div');
        bar.id = 'crm-lost-bar';
        bar.setAttribute('role', 'alert');
        bar.textContent = 'The CRM does not answer. What you see may be missing or old. Check that the CRM computer is on.';
        bar.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:2147483001;padding:10px 16px;background:#B91C1C;color:#fff;font-weight:700;text-align:center;';
        document.body.appendChild(bar);
      }
      asking = setTimeout(ask, 4000);
    });
  }
  // The page and the program behind it are two versions: the files were replaced while the CRM ran, so new buttons found
  // nothing ("removed meanwhile", Henry, 2026-12-30), or the browser kept an old page. meta: the answer of /api/studio-meta.
  window.checkCrmVersion = function (meta) {
    var tag = document.querySelector('meta[name="crm-version"]'), page = tag && tag.content, running = meta && meta.version;
    if (!page || !running || page === running || document.getElementById('crm-version-bar')) return;
    var p = page.split('.').map(Number), r = running.split('.').map(Number);
    var pageIsNewer = (p[0] - r[0] || p[1] - r[1] || p[2] - r[2]) > 0;
    var bar = document.createElement('div');
    bar.id = 'crm-version-bar';
    bar.setAttribute('role', 'alert');
    bar.style.cssText = 'position:sticky;top:0;z-index:2147483000;padding:10px 16px;background:#B45309;color:#fff;font-weight:700;text-align:center;';
    bar.textContent = pageIsNewer ? 'The old version of the CRM is still running, so some buttons will not work. On the CRM computer, close the Studio CRM window, start it again, then load this page again.'
      : 'This page is from an older version of the CRM. Load the page again.';
    document.body.prepend(bar);
  };
  // a double click: the same new record, change or removal while the first is on its way is one action (1.0.99)
  var running = {};
  window.fetch = function (input, init) {
    var method = String((init && init.method) || 'GET').toUpperCase();
    if (typeof input !== 'string' || !/^(POST|PUT|PATCH|DELETE)$/.test(method)) return checkedFetch.apply(this, arguments);
    var body = (init && init.body) || '', last = running[method + input];
    // only the newest one counts: changed and changed back is two changes
    if (!last || last.body !== body) {
      last = running[method + input] = { body: body, sent: checkedFetch.apply(this, arguments) };
      var free = function () { if (running[method + input] === last) delete running[method + input]; };
      last.sent.then(free, free);
    }
    return last.sent.then(function (res) { return res.clone(); });
  };
  function checkedFetch(input, init) {
    var url = String((input && input.url) || input || '');
    return realFetch.apply(this, arguments).catch(function (e) {
      if (url.indexOf('/api/') !== -1 && e.name !== 'AbortError' && !asking) asking = setTimeout(ask, 1500);
      throw e;
    }).then(function (res) {
      // what is being saved was removed meanwhile: the screens said "the server did not answer" (1.0.99)
      var method = String((init && init.method) || 'GET').toUpperCase();
      if (res.status === 404 && url.indexOf('/api/') !== -1 && /^(PUT|PATCH|DELETE)$/.test(method) && typeof showStudioToast === 'function') {
        setTimeout(function () { showStudioToast('This was removed meanwhile, perhaps at another computer. Load the page again.'); }, 50);
      }
      // said for what a person tries to change; a screen that reads something its role may not see says nothing (1.1.1: Staff
      // got this message at every opening of the Dashboard)
      if (res.status === 403 && method !== 'GET') {
        res.clone().json().then(function (body) {
          if (body && body.level && typeof showStudioToast === 'function') showStudioToast(body.error);
        }).catch(function () {});
      }
      return res;
    });
  }
})();

// Opened from another device (http://the-server:3000) the browser gives the page no
// clipboard: every Copy button then failed. Copy the old way instead.
if (!navigator.clipboard) {
  navigator.clipboard = {
    writeText: function (text) {
      return new Promise(function (resolve, reject) {
        var box = document.createElement('textarea');
        box.value = text;
        box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
        document.body.appendChild(box);
        box.select();
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) {}
        box.remove();
        if (ok) resolve(); else reject(new Error('copy not allowed'));
      });
    }
  };
}
