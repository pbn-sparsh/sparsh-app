/**
 * Sparsh 2027 — admin dashboard
 *
 * Change ADMIN_PIN before deploying.
 * Google backup URL lives in backup.js (GOOGLE_SCRIPT_URL).
 * API_URL is an optional extra sync endpoint.
 */
(function () {
  'use strict';

  var ADMIN_PIN = '2027';
  var API_URL = '';
  var SESSION_KEY = 'sparsh2027-admin';

  var scanStream = null;
  var scanning = false;
  var scanRaf = 0;
  var allRows = [];
  var allSuggestions = [];
  var lastLookup = null;

  function $(id) {
    return document.getElementById(id);
  }

  function updateNetBadge() {
    var el = $('net-badge');
    if (!el) return;
    var on = navigator.onLine;
    el.textContent = on ? 'Online' : 'Offline';
    el.classList.toggle('is-offline', !on);
  }

  function foodLabel(value) {
    if (value === 'jain') return 'Jain';
    if (value === 'non-jain') return 'Non-Jain';
    return '—';
  }

  function ageLabel(age) {
    if (age === '0' || age === 0) return 'Below 1 year';
    return age == null || age === '' ? '—' : String(age);
  }

  function fmtTime(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString();
    } catch (e) {
      return iso;
    }
  }

  function partySize(row) {
    if (typeof row.totalAttendees === 'number') return row.totalAttendees;
    return 1 + Number(row.additionalMembers || 0) + Number(row.childrenCount || 0);
  }

  function eachPersonFood(row, visit) {
    visit(row.foodPreference);
    (row.guests || []).forEach(function (g) {
      visit(g.foodPreference);
    });
    (row.children || []).forEach(function (c) {
      visit(c.foodPreference);
    });
  }

  function isUnlocked() {
    return sessionStorage.getItem(SESSION_KEY) === '1';
  }

  function setUnlocked(on) {
    if (on) sessionStorage.setItem(SESSION_KEY, '1');
    else sessionStorage.removeItem(SESSION_KEY);
    $('pin-screen').classList.toggle('hidden', on);
    $('dash').classList.toggle('hidden', !on);
    if (!on) stopScan();
  }

  function renderStats(rows) {
    var regs = rows.length;
    var attendees = 0;
    var jain = 0;
    var nonJain = 0;
    var checked = 0;
    rows.forEach(function (r) {
      attendees += partySize(r);
      if (r.checkedIn) checked += 1;
      eachPersonFood(r, function (food) {
        if (food === 'jain') jain += 1;
        else if (food === 'non-jain') nonJain += 1;
      });
    });
    $('stats').innerHTML =
      statCard(regs, 'Registrations') +
      statCard(attendees, 'Total attendees') +
      statCard(jain + ' / ' + nonJain, 'Jain / Non-Jain') +
      statCard(checked, 'Checked in');
  }

  function statCard(num, label) {
    return (
      '<article class="stat"><div class="num">' +
      escapeHtml(String(num)) +
      '</div><div class="lbl">' +
      escapeHtml(label) +
      '</div></article>'
    );
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pill(on, yes, no) {
    return on
      ? '<span class="pill pill-ok">' + yes + '</span>'
      : '<span class="pill pill-muted">' + no + '</span>';
  }

  function matches(row, q) {
    if (!q) return true;
    q = q.toLowerCase();
    var name = (row.firstName + ' ' + row.lastName).toLowerCase();
    return (
      name.indexOf(q) !== -1 ||
      String(row.phone).indexOf(q) !== -1 ||
      String(row.registrationCode).toLowerCase().indexOf(q) !== -1 ||
      String(row.city || '').toLowerCase().indexOf(q) !== -1
    );
  }

  function renderTable() {
    var q = $('search').value.trim();
    var body = $('reg-body');
    body.innerHTML = '';
    var shown = allRows.filter(function (r) {
      return matches(r, q);
    });
    $('table-empty').classList.toggle('hidden', shown.length > 0);
    shown.sort(function (a, b) {
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
    shown.forEach(function (row) {
      var tr = document.createElement('tr');
      tr.innerHTML =
        '<td>' +
        escapeHtml(row.firstName + ' ' + row.lastName) +
        '</td><td>' +
        escapeHtml(row.phone) +
        '</td><td>' +
        escapeHtml(row.registrationCode) +
        '</td><td>' +
        escapeHtml(row.city || '') +
        '</td><td>' +
        partySize(row) +
        '</td><td>' +
        escapeHtml(foodLabel(row.foodPreference)) +
        '</td><td>' +
        pill(!!row.checkedIn, 'Yes', 'No') +
        '</td><td>' +
        pill(!!row.synced, 'Synced', 'Local') +
        '</td>';
      tr.addEventListener('click', function () {
        openDetail(row);
      });
      body.appendChild(tr);
    });
  }

  function openDetail(row) {
    var root = $('modal-root');
    root.innerHTML = '';
    var back = document.createElement('div');
    back.className = 'modal-back';
    back.addEventListener('click', function (ev) {
      if (ev.target === back) closeDetail();
    });
    var modal = document.createElement('div');
    modal.className = 'card modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-labelledby', 'detail-title');

    var guests = (row.guests || [])
      .map(function (g, i) {
        return '<li>' + escapeHtml((g.name || 'Guest ' + (i + 1)) + ' · ' + foodLabel(g.foodPreference)) + '</li>';
      })
      .join('');
    var children = (row.children || [])
      .map(function (c, i) {
        return (
          '<li>' +
          escapeHtml((c.name || 'Child ' + (i + 1)) + ' · ' + ageLabel(c.age) + ' · ' + foodLabel(c.foodPreference)) +
          '</li>'
        );
      })
      .join('');

    modal.innerHTML =
      '<p class="hero-kicker" style="color:var(--gold-700);">Registration</p>' +
      '<h2 id="detail-title" class="serif" style="margin:0 0 12px;color:var(--indigo-900);">' +
      escapeHtml(row.firstName + ' ' + row.lastName) +
      '</h2>' +
      '<img class="detail-photo" src="' +
      escapeHtml(row.photo || '') +
      '" alt="Photo of ' +
      escapeHtml(row.firstName) +
      '">' +
      '<p><strong>' +
      escapeHtml(row.registrationCode) +
      '</strong><br>' +
      escapeHtml(row.phone) +
      ' · ' +
      escapeHtml(row.email) +
      '<br>' +
      escapeHtml(row.city || '') +
      '</p>' +
      '<p>Food: ' +
      escapeHtml(foodLabel(row.foodPreference)) +
      '<br>Guests: ' +
      Number(row.additionalMembers || 0) +
      ' · Children: ' +
      Number(row.childrenCount || 0) +
      ' · Total: ' +
      partySize(row) +
      '</p>' +
      (guests ? '<p><strong>Guests</strong></p><ul>' + guests + '</ul>' : '') +
      (children ? '<p><strong>Children</strong></p><ul>' + children + '</ul>' : '') +
      (row.specialRequirements
        ? '<p><strong>Special requirements</strong><br>' + escapeHtml(row.specialRequirements) + '</p>'
        : '') +
      '<p class="hint">Registered ' +
      escapeHtml(fmtTime(row.createdAt)) +
      (row.checkedIn ? ' · Checked in ' + escapeHtml(fmtTime(row.checkedInAt)) : '') +
      '</p>' +
      '<button type="button" class="btn btn-ghost-dark btn-block" id="detail-close">Close</button>';

    back.appendChild(modal);
    root.appendChild(back);
    $('detail-close').addEventListener('click', closeDetail);
  }

  function closeDetail() {
    $('modal-root').innerHTML = '';
  }

  function renderSuggestions() {
    var mount = $('suggestions-list');
    var empty = $('suggestions-empty');
    mount.innerHTML = '';
    var items = (allSuggestions || []).slice().sort(function (a, b) {
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
    empty.classList.toggle('hidden', items.length > 0);
    items.forEach(function (s) {
      var card = document.createElement('article');
      card.className = 'repeat-card';
      var body = document.createElement('p');
      body.style.margin = '0 0 6px';
      body.textContent = s.text || '';
      var meta = document.createElement('p');
      meta.className = 'hint';
      meta.style.margin = '0';
      meta.textContent = (s.name || 'Anonymous') + ' · ' + fmtTime(s.createdAt);
      card.appendChild(body);
      card.appendChild(meta);
      mount.appendChild(card);
    });
  }

  function refresh() {
    return Promise.all([SparshDB.getAll(), SparshDB.getSuggestions()]).then(function (parts) {
      allRows = parts[0] || [];
      allSuggestions = parts[1] || [];
      renderStats(allRows);
      renderTable();
      renderSuggestions();
    });
  }

  function stopScan() {
    scanning = false;
    if (scanRaf) cancelAnimationFrame(scanRaf);
    scanRaf = 0;
    if (scanStream) {
      scanStream.getTracks().forEach(function (t) {
        t.stop();
      });
      scanStream = null;
    }
    var video = $('scan-video');
    if (video) video.srcObject = null;
  }

  function startScan() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      $('scan-hint').textContent = 'Camera is not available in this browser.';
      return;
    }
    stopScan();
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } } })
      .then(function (stream) {
        scanStream = stream;
        scanning = true;
        var video = $('scan-video');
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        video.muted = true;
        return video.play();
      })
      .then(function () {
        tick();
      })
      .catch(function () {
        $('scan-hint').textContent = 'Could not open the camera. Allow camera access or type the code instead.';
      });
  }

  function tick() {
    if (!scanning) return;
    var video = $('scan-video');
    var canvas = $('scan-canvas');
    if (video.readyState >= 2 && typeof jsQR === 'function') {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      var ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      var imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      var code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert'
      });
      if (code && code.data) {
        lookupCode(String(code.data).trim());
        stopScan();
        return;
      }
    }
    scanRaf = requestAnimationFrame(tick);
  }

  function lookupCode(raw) {
    var code = String(raw || '')
      .trim()
      .toUpperCase();
    var box = $('checkin-result');
    box.innerHTML = '<p class="hint">Looking up…</p>';
    if (!code) {
      box.innerHTML = '<div class="alert alert-danger">Enter a registration code.</div>';
      return;
    }
    SparshDB.getByCode(code).then(function (row) {
      lastLookup = row || null;
      if (!row) {
        box.innerHTML = '<div class="alert alert-danger">Not found on this device</div>';
        return;
      }
      var html =
        '<div class="checkin-person">' +
        '<img src="' +
        escapeHtml(row.photo || '') +
        '" alt="">' +
        '<div><strong>' +
        escapeHtml(row.firstName + ' ' + row.lastName) +
        '</strong><div class="hint">' +
        escapeHtml(row.registrationCode) +
        '</div>' +
        '<div>Guests: ' +
        Number(row.additionalMembers || 0) +
        ' · Children: ' +
        Number(row.childrenCount || 0) +
        '</div></div></div>';
      if (row.checkedIn) {
        html +=
          '<div class="alert alert-warn">Already checked in at ' +
          escapeHtml(fmtTime(row.checkedInAt)) +
          '.</div>';
      } else {
        html += '<button type="button" class="btn btn-gold btn-block" id="btn-mark">Mark as Checked-in</button>';
      }
      box.innerHTML = html;
      var mark = $('btn-mark');
      if (mark) {
        mark.addEventListener('click', function () {
          markCheckedIn(row);
        });
      }
    });
  }

  function markCheckedIn(row) {
    row.checkedIn = true;
    row.checkedInAt = new Date().toISOString();
    row.synced = false;
    SparshDB.put(row).then(function () {
      $('checkin-result').innerHTML =
        '<div class="checkin-person">' +
        '<img src="' +
        escapeHtml(row.photo || '') +
        '" alt="">' +
        '<div><strong>' +
        escapeHtml(row.firstName + ' ' + row.lastName) +
        '</strong><div class="hint">Checked in</div></div></div>' +
        '<div class="alert alert-ok">Checked in at ' +
        escapeHtml(fmtTime(row.checkedInAt)) +
        '.</div>';
      refresh();
    });
  }

  function csvEscape(v) {
    var s = v == null ? '' : String(v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function downloadBlob(filename, mime, text) {
    var blob = new Blob([text], { type: mime });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
    }, 1500);
  }

  function downloadCsv() {
    var headers = [
      'id',
      'registrationCode',
      'firstName',
      'lastName',
      'phone',
      'email',
      'city',
      'organization',
      'designation',
      'foodPreference',
      'additionalMembers',
      'guestNames',
      'guestFood',
      'childrenCount',
      'childrenNames',
      'childrenAges',
      'childrenFood',
      'totalAttendees',
      'specialRequirements',
      'createdAt',
      'checkedIn',
      'checkedInAt',
      'synced'
    ];
    var lines = [headers.join(',')];
    allRows.forEach(function (r) {
      var guests = r.guests || [];
      var children = r.children || [];
      var row = [
        r.id,
        r.registrationCode,
        r.firstName,
        r.lastName,
        r.phone,
        r.email,
        r.city,
        r.organization,
        r.designation,
        r.foodPreference,
        r.additionalMembers,
        guests
          .map(function (g) {
            return g.name;
          })
          .join('; '),
        guests
          .map(function (g) {
            return g.foodPreference;
          })
          .join('; '),
        r.childrenCount,
        children
          .map(function (c) {
            return c.name;
          })
          .join('; '),
        children
          .map(function (c) {
            return ageLabel(c.age);
          })
          .join('; '),
        children
          .map(function (c) {
            return c.foodPreference;
          })
          .join('; '),
        partySize(r),
        r.specialRequirements,
        r.createdAt,
        r.checkedIn,
        r.checkedInAt,
        r.synced
      ];
      lines.push(row.map(csvEscape).join(','));
    });
    downloadBlob('Sparsh2027-registrations.csv', 'text/csv;charset=utf-8', lines.join('\n'));
  }

  function downloadJson() {
    var payload = {
      event: 'Sparsh 2027',
      exportedAt: new Date().toISOString(),
      records: allRows,
      suggestions: allSuggestions
    };
    downloadBlob('Sparsh2027-backup.json', 'application/json', JSON.stringify(payload, null, 2));
  }

  function downloadSuggestionsCsv() {
    var headers = ['id', 'name', 'text', 'createdAt'];
    var lines = [headers.join(',')];
    allSuggestions.forEach(function (s) {
      lines.push([s.id, s.name, s.text, s.createdAt].map(csvEscape).join(','));
    });
    downloadBlob('Sparsh2027-suggestions.csv', 'text/csv;charset=utf-8', lines.join('\n'));
  }

  function syncNow() {
    var msg = $('sync-msg');
    if (!navigator.onLine) {
      msg.textContent = 'No internet, data is safe on this device';
      return;
    }
    var useGoogle = typeof SparshBackup !== 'undefined' && SparshBackup.configured();
    if (!useGoogle && !API_URL) {
      msg.textContent = 'Set GOOGLE_SCRIPT_URL in backup.js (or API_URL in admin.js), then try Sync again.';
      return;
    }
    msg.textContent = 'Syncing…';

    Promise.all([SparshDB.getUnsynced(), SparshDB.getUnsyncedSuggestions()])
      .then(function (parts) {
        var rows = parts[0] || [];
        var suggestions = parts[1] || [];
        if (!rows.length && !suggestions.length) {
          msg.textContent = 'Everything on this device is already synced.';
          return null;
        }

        if (useGoogle) {
          return SparshBackup.sendBatch(rows, suggestions).then(function (result) {
            if (result && result.offline) {
              msg.textContent = 'No internet, data is safe on this device';
              return;
            }
            if (result && result.skipped) {
              msg.textContent = 'Set GOOGLE_SCRIPT_URL in backup.js, then try Sync again.';
              return;
            }
            var jobs = [];
            if (result && result.ids && result.ids.length) {
              jobs.push(SparshDB.markSynced(result.ids));
            }
            if (result && result.suggestionIds && result.suggestionIds.length) {
              jobs.push(SparshDB.markSuggestionsSynced(result.suggestionIds));
            }
            return Promise.all(jobs).then(function () {
              var n = (result.ids ? result.ids.length : 0) + (result.suggestionIds ? result.suggestionIds.length : 0);
              msg.textContent =
                n > 0
                  ? 'Backed up ' + n + ' item(s) to Google Sheets and Drive.'
                  : 'Sync could not complete. Data is still safe on this device.';
              return refresh();
            });
          });
        }

        return fetch(API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event: 'Sparsh 2027', records: rows, suggestions: suggestions })
        }).then(function (res) {
          if (!res.ok) throw new Error('Sync failed');
          return SparshDB.markSynced(
            rows.map(function (r) {
              return r.id;
            })
          ).then(function () {
            msg.textContent = 'Synced ' + rows.length + ' registration(s).';
            return refresh();
          });
        });
      })
      .catch(function () {
        if (!navigator.onLine) {
          msg.textContent = 'No internet, data is safe on this device';
        } else {
          msg.textContent = 'Sync could not complete. Data is still safe on this device.';
        }
      });
  }

  function bind() {
    updateNetBadge();
    window.addEventListener('online', updateNetBadge);
    window.addEventListener('offline', updateNetBadge);

    $('pin-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var err = $('err-pin');
      if ($('pin').value === ADMIN_PIN) {
        err.classList.remove('is-visible');
        err.textContent = '';
        $('pin').value = '';
        setUnlocked(true);
        refresh();
      } else {
        err.textContent = 'Incorrect PIN.';
        err.classList.add('is-visible');
      }
    });

    $('btn-lock').addEventListener('click', function () {
      setUnlocked(false);
    });
    $('search').addEventListener('input', renderTable);
    $('btn-csv').addEventListener('click', downloadCsv);
    $('btn-json').addEventListener('click', downloadJson);
    $('btn-suggestions-csv').addEventListener('click', downloadSuggestionsCsv);
    $('btn-sync').addEventListener('click', syncNow);
    $('btn-scan').addEventListener('click', startScan);
    $('btn-scan-stop').addEventListener('click', stopScan);
    $('manual-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      lookupCode($('manual-code').value);
    });
    window.addEventListener('pagehide', stopScan);

    if (isUnlocked()) {
      setUnlocked(true);
      refresh();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();
