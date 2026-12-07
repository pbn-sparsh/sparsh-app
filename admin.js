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
    if (value === 'regular') return 'Regular';
    if (value === 'no-onion-garlic') return 'No onion-garlic';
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

  var AGE_GROUP_IDS = ['0-3', '4-8', '9-15', '16+'];

  function isPartyRecord(row) {
    return !!row && (typeof row.withSpouse === 'boolean' || !!row.childrenByAge);
  }

  function childrenInRow(row) {
    if (row.childrenByAge) {
      return AGE_GROUP_IDS.reduce(function (sum, id) {
        return sum + Number(row.childrenByAge[id] || 0);
      }, 0);
    }
    if (row.childrenCount != null && row.childrenCount !== '') return Number(row.childrenCount) || 0;
    return (row.children || []).reduce(function (sum, child) {
      return sum + (child && child.count ? Number(child.count) || 0 : 1);
    }, 0);
  }

  function partySize(row) {
    if (row.attending === false) return 0;
    if (typeof row.totalAttendees === 'number') return row.totalAttendees;
    if (isPartyRecord(row)) return 1 + (row.withSpouse ? 1 : 0) + childrenInRow(row);
    return 1 + Number(row.additionalMembers || 0) + Number(row.childrenCount || 0);
  }

  function ageCount(row, id) {
    if (row.attending === false) return 0;
    if (!row.childrenByAge || row.childrenByAge[id] == null) return '';
    return Number(row.childrenByAge[id]) || 0;
  }

  function companionLabel(value) {
    if (value === 'spouse') return 'Spouse';
    if (value === 'fiance') return 'Fiancé';
    if (value === 'parent') return 'Parent';
    return '';
  }

  function relationChildren(row) {
    return (row.children || []).filter(function (child) {
      return child && (child.relation === 'son' || child.relation === 'daughter');
    });
  }

  function partySummary(row) {
    if (row.attending === false) return 'Not attending';
    var bits = [];
    var comp = companionLabel(row.companion);
    if (comp) bits.push('1 ' + comp);
    var kids = relationChildren(row);
    if (kids.length) {
      var sons = 0;
      var daughters = 0;
      kids.forEach(function (child) {
        if (child.relation === 'son') sons += 1;
        else daughters += 1;
      });
      var who = [];
      if (sons) who.push(sons + (sons === 1 ? ' son' : ' sons'));
      if (daughters) who.push(daughters + (daughters === 1 ? ' daughter' : ' daughters'));
      bits.push(kids.length + (kids.length === 1 ? ' child' : ' children') + ' (' + who.join(', ') + ')');
    }
    if (!bits.length) bits.push('Just them');
    return bits.join(', ') + ' · Total ' + partySize(row);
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
    var checked = 0;
    var unsynced = 0;
    rows.forEach(function (r) {
      attendees += partySize(r);
      if (r.checkedIn) checked += 1;
      if (!r.synced) unsynced += 1;
    });
    $('stats').innerHTML =
      statCard(regs, 'Registrations') +
      statCard(attendees, 'Attendees') +
      statCard(checked, 'Checked in') +
      statCard(unsynced, 'Not yet synced');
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

  function homeAddress(row) {
    return String((row && (row.address || row.city)) || '').trim();
  }

  function matches(row, q) {
    if (!q) return true;
    q = q.toLowerCase();
    var name = (row.firstName + ' ' + row.lastName).toLowerCase();
    return (
      name.indexOf(q) !== -1 ||
      String(row.phone).indexOf(q) !== -1 ||
      String(row.registrationCode).toLowerCase().indexOf(q) !== -1 ||
      homeAddress(row).toLowerCase().indexOf(q) !== -1 ||
      String(row.chapterName || '').toLowerCase().indexOf(q) !== -1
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
        '<td class="cell-name"><span class="cell-strong">' +
        escapeHtml(row.firstName + ' ' + row.lastName) +
        '</span>' +
        (row.chapterName ? '<span class="cell-sub">' + escapeHtml(row.chapterName) + '</span>' : '') +
        '</td><td>' +
        escapeHtml(row.phone || '—') +
        '</td><td><span class="cell-code">' +
        escapeHtml(row.registrationCode) +
        '</span></td><td class="cell-address">' +
        escapeHtml(homeAddress(row) || '—') +
        '</td><td>' +
        (row.attending === false ? 'Not attending' : partySize(row)) +
        '</td><td>' +
        escapeHtml(foodLabel(row.foodPreference) || '—') +
        '</td><td>' +
        pill(!!row.checkedIn, 'In', 'Waiting') +
        '</td><td>' +
        pill(!!row.synced, 'Synced', 'On device') +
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

    var guests = '';
    var children = '';
    var partyHtml = '';
    if (row.attending === false) {
      partyHtml = '<p><strong>Not attending</strong><br>Name, chapter, and photo were saved.</p>';
    } else if (row.companion || relationChildren(row).length) {
      var listed = relationChildren(row)
        .map(function (child) {
          var who = child.relation === 'son' ? 'Son' : 'Daughter';
          var age = child.label || child.ageGroup || '';
          return '<li>' + escapeHtml(who + ' · ' + age) + '</li>';
        })
        .join('');
      var comp = companionLabel(row.companion);
      partyHtml =
        '<p>Food: ' +
        escapeHtml(foodLabel(row.foodPreference)) +
        '<br>Coming with them: ' +
        (comp ? '1 ' + escapeHtml(comp) : 'No one else') +
        '<br>' +
        escapeHtml(partySummary(row)) +
        '</p>' +
        (listed ? '<p><strong>Children</strong></p><ul>' + listed + '</ul>' : '');
    } else if (isPartyRecord(row)) {
      var ageLabels = {
        '0-3': '0 - 3 Year',
        '4-8': '4 - 8 Year',
        '9-15': '9 - 15 Year',
        '16+': 'More than 16 Year'
      };
      var childBits = AGE_GROUP_IDS.map(function (id) {
        var n = Number((row.childrenByAge || {})[id] || 0);
        return n ? escapeHtml(ageLabels[id] + ': ' + n) : '';
      })
        .filter(Boolean)
        .join('<br>');
      partyHtml =
        '<p>Food: ' +
        escapeHtml(foodLabel(row.foodPreference)) +
        '<br>Spouse / Fiancé / Any one parent: ' +
        (row.withSpouse ? 'Yes' : 'No') +
        '<br>Children:<br>' +
        (childBits || 'None') +
        '<br>Total persons: ' +
        partySize(row) +
        '</p>';
    } else {
      guests = (row.guests || [])
        .map(function (g, i) {
          var label = g.name || 'Guest ' + (i + 1);
          if (g.foodPreference) label += ' · ' + foodLabel(g.foodPreference);
          return '<li>' + escapeHtml(label) + '</li>';
        })
        .join('');
      children = (row.children || [])
        .map(function (c, i) {
          if (c.ageGroup || c.label) {
            return '<li>' + escapeHtml((c.label || c.ageGroup) + ' · ' + (c.count || 0)) + '</li>';
          }
          return (
            '<li>' +
            escapeHtml((c.name || 'Child ' + (i + 1)) + ' · ' + ageLabel(c.age) + ' · ' + foodLabel(c.foodPreference)) +
            '</li>'
          );
        })
        .join('');
      partyHtml =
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
        (children ? '<p><strong>Children</strong></p><ul>' + children + '</ul>' : '');
    }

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
      (homeAddress(row)
        ? '<br><strong>Home address</strong><br>' + escapeHtml(homeAddress(row)).replace(/\n/g, '<br>')
        : '') +
      (row.chapterName ? '<br>Chapter: ' + escapeHtml(row.chapterName) : '') +
      (row.organization ? '<br>Business / company: ' + escapeHtml(row.organization) : '') +
      '</p>' +
      partyHtml +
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
        '<div>' +
        escapeHtml(partySummary(row)) +
        (row.chapterName ? '<div class="hint">' + escapeHtml(row.chapterName) + '</div>' : '') +
        '</div></div></div>';
      if (row.attending === false) {
        html += '<div class="alert alert-warn">Not attending. These details are saved, and there is no entry to check in.</div>';
      } else if (row.checkedIn) {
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
      'address',
      'organization',
      'chapterName',
      'attending',
      'companion',
      'foodPreference',
      'withSpouse',
      'children0to3',
      'children4to8',
      'children9to15',
      'children16plus',
      'childrenCount',
      'totalAttendees',
      'guestNames',
      'guestFood',
      'childrenNames',
      'childrenAges',
      'childrenFood',
      'specialRequirements',
      'createdAt',
      'checkedIn',
      'checkedInAt',
      'synced'
    ];
    var lines = [headers.join(',')];
    allRows.forEach(function (r) {
      var coming = r.attending !== false;
      var guests = coming ? r.guests || [] : [];
      var children = coming ? r.children || [] : [];
      var row = [
        r.id,
        r.registrationCode,
        r.firstName,
        r.lastName,
        r.phone,
        r.email,
        homeAddress(r),
        r.organization,
        r.chapterName || '',
        r.attending === false ? 'No' : r.attending === true ? 'Yes' : '',
        coming ? companionLabel(r.companion) : '',
        r.foodPreference,
        coming ? companionLabel(r.companion) || (isPartyRecord(r) ? (r.withSpouse ? 'Yes' : 'No') : '') : '',
        ageCount(r, '0-3'),
        ageCount(r, '4-8'),
        ageCount(r, '9-15'),
        ageCount(r, '16+'),
        coming ? (isPartyRecord(r) ? childrenInRow(r) : r.childrenCount) : 0,
        partySize(r),
        guests
          .map(function (g) {
            return g.name;
          })
          .join('; '),
        guests
          .map(function (g) {
            return g.foodPreference || '';
          })
          .join('; '),
        children
          .map(function (c) {
            if (c.relation === 'son') return 'Son';
            if (c.relation === 'daughter') return 'Daughter';
            return c.name || c.label || c.ageGroup || '';
          })
          .join('; '),
        children
          .map(function (c) {
            if (c.relation) return c.label || c.ageGroup || '';
            if (c.count != null && (c.label || c.ageGroup)) return String(c.count);
            return ageLabel(c.age);
          })
          .join('; '),
        children
          .map(function (c) {
            return c.foodPreference || '';
          })
          .join('; '),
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

    Promise.all([SparshDB.getAll(), SparshDB.getSuggestions()])
      .then(function (parts) {
        var rows = parts[0] || [];
        var suggestions = parts[1] || [];
        if (!rows.length && !suggestions.length) {
          msg.textContent = 'This browser has no saved registrations. Use Sync on the same phone or computer where the form was submitted.';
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
              if (n > 0 && result.spreadsheetUrl) {
                msg.textContent = 'Backed up ' + n + ' item(s). Open the sheet: ' + result.spreadsheetUrl;
              } else if (n > 0) {
                msg.textContent = 'Backed up ' + n + ' item(s) to Google Sheets and Drive.';
              } else {
                msg.textContent = 'Google did not save a sheet. In Apps Script, delete the file backup.js, then deploy a new version.';
              }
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

  function setupInstall() {
    var note = $('install-note');
    var btn = $('btn-install');
    if (!note || !btn) return;

    var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (standalone) {
      note.textContent = 'This desk is saved on your home screen. Open Sparsh 2027 from the icon — the pages stay stored on this phone.';
      btn.classList.add('hidden');
      return;
    }

    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (ios) {
      note.textContent = 'On iPhone or iPad, tap Share, then Add to Home Screen. Sparsh 2027 stays on this phone, so you can open the desk without typing the link.';
      btn.classList.add('hidden');
      return;
    }

    var deferred = null;
    window.addEventListener('beforeinstallprompt', function (ev) {
      ev.preventDefault();
      deferred = ev;
    });

    btn.addEventListener('click', function () {
      if (!deferred) {
        note.textContent = 'In the browser menu, choose Install app or Add to Home Screen. Sparsh 2027 then opens from the icon, with the pages stored on this device.';
        return;
      }
      var promptEvent = deferred;
      deferred = null;
      promptEvent.prompt();
      promptEvent.userChoice.then(function (choice) {
        if (choice && choice.outcome === 'accepted') {
          btn.classList.add('hidden');
          note.textContent = 'Sparsh 2027 is on your home screen. Open it from the icon next time.';
        }
      });
    });
  }

  function bind() {
    setupInstall();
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
