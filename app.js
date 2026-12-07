/**
 * Sparsh 2027 — public registration
 */
(function () {
  'use strict';

  var CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var MAX_CHILDREN = 8;
  var COMPANIONS = { spouse: 'Spouse', fiance: 'Fiancé', parent: 'Parent' };
  var AGE_GROUPS = [
    { id: '0-3', label: '0 - 3 Year' },
    { id: '4-8', label: '4 - 8 Year' },
    { id: '9-15', label: '9 - 15 Year' },
    { id: '16+', label: 'More than 16 Year' }
  ];

  var state = defaultState();
  var lastRecord = null;

  function defaultState() {
    return {
      step: 1,
      draftId: '',
      draftCode: '',
      firstName: '',
      lastName: '',
      chapterName: '',
      phone: '',
      email: '',
      city: '',
      organization: '',
      designation: '',
      photo: '',
      food: '',
      companion: '',
      children: [],
      special: ''
    };
  }

  function $(id) {
    return document.getElementById(id);
  }

  function setHidden(el, hidden) {
    el.classList.toggle('hidden', hidden);
  }

  function showError(id, message) {
    var node = $(id);
    var fieldId = id.replace(/^err-/, '');
    var field = $(fieldId);
    if (!node) return !message;
    node.textContent = message || '';
    node.classList.toggle('is-visible', !!message);
    if (field) field.classList.toggle('is-invalid', !!message);
    if (field && message) field.setAttribute('aria-invalid', 'true');
    else if (field) field.removeAttribute('aria-invalid');
    return !message;
  }

  function clearErrors() {
    document.querySelectorAll('.error').forEach(function (el) {
      el.textContent = '';
      el.classList.remove('is-visible');
    });
    document.querySelectorAll('.is-invalid').forEach(function (el) {
      el.classList.remove('is-invalid');
      el.removeAttribute('aria-invalid');
    });
  }

  function updateNetBadge() {
    var el = $('net-badge');
    if (!el) return;
    var on = navigator.onLine;
    el.textContent = on ? 'Online' : 'Offline';
    el.classList.toggle('is-offline', !on);
  }

  function normalizePhone(input) {
    var d = String(input || '').replace(/\D/g, '');
    if (d.length > 10 && d.slice(0, 2) === '91') d = d.slice(2);
    if (d.length === 11 && d.charAt(0) === '0') d = d.slice(1);
    if (d.length > 10) d = d.slice(-10);
    return d;
  }

  function randomCode() {
    var buf = new Uint32Array(6);
    crypto.getRandomValues(buf);
    var out = '';
    for (var i = 0; i < 6; i++) out += CODE_CHARS[buf[i] % CODE_CHARS.length];
    return 'SP27-' + out;
  }

  function uniqueCode() {
    function attempt(n) {
      var code = randomCode();
      return SparshDB.codeExists(code).then(
        function (exists) {
          if (!exists) return code;
          if (n <= 0) return Promise.reject(new Error('Could not generate a unique registration code.'));
          return attempt(n - 1);
        },
        function () {
          return code;
        }
      );
    }
    return attempt(24);
  }

  function foodLabel(value) {
    if (value === 'regular') return 'Regular';
    if (value === 'no-onion-garlic') return 'No onion-garlic';
    if (value === 'jain') return 'Jain';
    if (value === 'non-jain') return 'Non-Jain';
    return '—';
  }

  function companionLabel(value) {
    return COMPANIONS[value] || '';
  }

  function ageLabelById(id) {
    var found = '';
    AGE_GROUPS.forEach(function (group) {
      if (group.id === id) found = group.label;
    });
    return found;
  }

  function completeChildren() {
    return state.children.filter(function (child) {
      return child.relation && child.ageGroup;
    });
  }

  function relationWord(relation, count) {
    if (relation === 'son') return count === 1 ? 'son' : 'sons';
    return count === 1 ? 'daughter' : 'daughters';
  }

  function totalAttendees() {
    return 1 + (state.companion ? 1 : 0) + completeChildren().length;
  }

  function childrenSummary() {
    var kids = completeChildren();
    if (!kids.length) return '';
    var sons = 0;
    var daughters = 0;
    kids.forEach(function (child) {
      if (child.relation === 'son') sons += 1;
      else daughters += 1;
    });
    var who = [];
    if (sons) who.push(sons + ' ' + relationWord('son', sons));
    if (daughters) who.push(daughters + ' ' + relationWord('daughter', daughters));
    return kids.length + (kids.length === 1 ? ' child' : ' children') + ' (' + who.join(', ') + ')';
  }

  function childDetailList() {
    var groups = [];
    completeChildren().forEach(function (child) {
      var found = null;
      groups.forEach(function (group) {
        if (group.relation === child.relation && group.ageGroup === child.ageGroup) found = group;
      });
      if (!found) {
        found = { relation: child.relation, ageGroup: child.ageGroup, count: 0 };
        groups.push(found);
      }
      found.count += 1;
    });
    return groups
      .map(function (group) {
        return group.count + ' ' + relationWord(group.relation, group.count) + ' (' + ageLabelById(group.ageGroup) + ')';
      })
      .join(', ');
  }

  function totalBreakdown() {
    var parts = [];
    if (state.companion) parts.push('1 ' + companionLabel(state.companion));
    var detail = childDetailList();
    if (detail) parts.push(detail);
    return parts.length ? parts.join(', ') : 'Just you';
  }

  function comingWithLabel() {
    var bits = [];
    if (state.companion) bits.push('1 ' + companionLabel(state.companion));
    if (childrenSummary()) bits.push(childrenSummary());
    return bits.length ? bits.join(', ') : 'No one else';
  }

  function updateTotal() {
    var total = $('total-persons');
    var breakdown = $('total-breakdown');
    if (total) total.textContent = String(totalAttendees());
    if (breakdown) breakdown.textContent = totalBreakdown();
  }

  function readCompanion() {
    var picked = document.querySelector('input[name="companion"]:checked');
    state.companion = picked ? picked.value : '';
    updateTotal();
  }

  var MAX_PER_CELL = 4;

  function countKids(age, rel) {
    return state.children.filter(function (child) {
      return child.ageGroup === age && child.relation === rel;
    }).length;
  }

  function setKidCount(age, rel, next) {
    next = Math.max(0, Math.min(MAX_PER_CELL, next));
    var kept = state.children.filter(function (child) {
      return !(child.ageGroup === age && child.relation === rel);
    });
    if (kept.length + next > MAX_CHILDREN) next = MAX_CHILDREN - kept.length;
    if (next < 0) next = 0;
    var added = [];
    var i;
    for (i = 0; i < next; i++) added.push({ relation: rel, ageGroup: age });
    var ageOrder = { '0-3': 0, '4-8': 1, '9-15': 2, '16+': 3 };
    var relOrder = { son: 0, daughter: 1 };
    state.children = kept.concat(added).sort(function (a, b) {
      var byAge = (ageOrder[a.ageGroup] || 0) - (ageOrder[b.ageGroup] || 0);
      if (byAge) return byAge;
      return (relOrder[a.relation] || 0) - (relOrder[b.relation] || 0);
    });
    syncChildCounts();
    updateTotal();
  }

  function syncChildCounts() {
    var mount = $('child-list');
    if (!mount) return;
    mount.querySelectorAll('output[data-age]').forEach(function (out) {
      var n = countKids(out.getAttribute('data-age'), out.getAttribute('data-rel'));
      out.textContent = String(n);
    });
    var full = state.children.length >= MAX_CHILDREN;
    mount.querySelectorAll('button[data-age]').forEach(function (btn) {
      var n = countKids(btn.getAttribute('data-age'), btn.getAttribute('data-rel'));
      var dir = Number(btn.getAttribute('data-dir'));
      btn.disabled = dir < 0 ? n <= 0 : n >= MAX_PER_CELL || full;
    });
  }

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file) {
        reject(new Error('Please add a professional photo.'));
        return;
      }
      if (!file.type || file.type.indexOf('image/') !== 0) {
        reject(new Error('Please choose an image file.'));
        return;
      }
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 600;
        var w = img.width;
        var h = img.height;
        if (w > h && w > max) {
          h = Math.round((h * max) / w);
          w = max;
        } else if (h >= w && h > max) {
          w = Math.round((w * max) / h);
          h = max;
        }
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read that image. Please try another photo.'));
      };
      img.src = url;
    });
  }

  function readIdentity() {
    state.firstName = $('firstName').value.trim();
    state.lastName = $('lastName').value.trim();
    state.chapterName = $('chapterName').value.trim();
  }

  function readContact() {
    state.phone = $('phone').value;
    state.email = $('email').value.trim();
    state.city = $('city').value.trim();
    state.organization = $('organization').value.trim();
    state.designation = $('designation').value.trim();
  }

  function showScreen(name) {
    setHidden($('screen-attend'), name !== 'attend');
    setHidden($('screen-decline'), name !== 'decline');
    setHidden($('screen-form'), name !== 'form');
    setHidden($('screen-success'), name !== 'success');
    setHidden($('suggestion-box'), name === 'success');
  }

  function sendSuggestion() {
    var text = $('suggestion-text').value.trim();
    var name = $('suggestion-name').value.trim();
    var msg = $('suggestion-msg');
    showError('err-suggestion', text ? '' : 'Please write a suggestion before sending.');
    if (!text) return;

    var btn = $('btn-send-suggestion');
    btn.disabled = true;
    var suggestion = {
      id: crypto.randomUUID(),
      name: name,
      text: text,
      createdAt: new Date().toISOString(),
      synced: false
    };

    function afterLocalSave(savedLocally) {
      return SparshBackup.sendSuggestion(suggestion).then(function (result) {
        if (savedLocally && result && result.ok === true && !result.raw) {
          suggestion.synced = true;
          return SparshDB.putSuggestion(suggestion);
        }
        return result;
      }).then(function () {
        $('suggestion-text').value = '';
        $('suggestion-name').value = '';
        msg.textContent = savedLocally
          ? 'Thank you — your suggestion has been saved.'
          : 'Thank you — your suggestion was saved to Google Sheets.';
      });
    }

    SparshDB.addSuggestion(suggestion)
      .then(function () {
        return afterLocalSave(true);
      }, function () {
        return SparshBackup.sendSuggestion(suggestion).then(function (result) {
          if (result && result.ok === true && !result.raw) {
            $('suggestion-text').value = '';
            $('suggestion-name').value = '';
            msg.textContent = 'Thank you — your suggestion was saved to Google Sheets.';
            return;
          }
          msg.textContent = 'Could not save that suggestion. Please try again.';
        });
      })
      .then(function () {
        btn.disabled = false;
      });
  }

  function showStep(step) {
    state.step = step;
    setHidden($('step-1'), step !== 1);
    setHidden($('step-2'), step !== 2);
    setHidden($('step-3'), step !== 3);
    ['prog-1', 'prog-2', 'prog-3'].forEach(function (id, i) {
      var el = $(id);
      el.classList.toggle('is-current', i + 1 === step);
      el.classList.toggle('is-done', i + 1 < step);
    });
    var labels = {
      1: 'Step 1 of 3 — Contact details',
      2: 'Step 2 of 3 — Food and attendees',
      3: 'Step 3 of 3 — Review'
    };
    $('step-label').textContent = labels[step];
    if (step === 3) renderReview();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function validateIdentity() {
    readIdentity();
    var ok = true;
    ok = showError('err-firstName', state.firstName ? '' : 'Please enter a first name.') && ok;
    ok = showError('err-lastName', state.lastName ? '' : 'Please enter a last name.') && ok;
    ok = showError('err-chapterName', state.chapterName ? '' : "Please enter your chapter's name.") && ok;
    ok = showError('err-photo', state.photo ? '' : 'Please add a photograph.') && ok;
    return ok;
  }

  function validateStep1() {
    readContact();
    var ok = true;
    var phone = normalizePhone(state.phone);
    var phoneMsg = '';
    if (!phone) phoneMsg = 'Please enter a WhatsApp number.';
    else if (!/^[6-9]\d{9}$/.test(phone)) phoneMsg = 'Enter a valid 10-digit Indian mobile number.';
    ok = showError('err-phone', phoneMsg) && ok;
    var emailMsg = '';
    if (!state.email) emailMsg = 'Please enter an email address.';
    else if (!EMAIL_RE.test(state.email)) emailMsg = 'Enter a valid email address.';
    ok = showError('err-email', emailMsg) && ok;
    ok = showError('err-city', state.city ? '' : 'Please enter a city.') && ok;
    return ok;
  }

  function validateStep2() {
    var food = document.querySelector('input[name="food"]:checked');
    state.food = food ? food.value : '';
    state.special = $('special').value.trim();
    readCompanion();
    var ok = showError('err-food', state.food ? '' : 'Please choose a food preference.');
    var childMsg = '';
    state.children.forEach(function (child, i) {
      if (!child.relation || !child.ageGroup) {
        childMsg = 'Choose son or daughter and an age for child ' + (i + 1) + ', or remove that child.';
      }
    });
    ok = showError('err-children', childMsg) && ok;
    return ok;
  }

  function dl(term, def) {
    var wrap = document.createElement('div');
    var dt = document.createElement('dt');
    dt.textContent = term;
    var dd = document.createElement('dd');
    dd.textContent = def || '—';
    wrap.appendChild(dt);
    wrap.appendChild(dd);
    return wrap;
  }

  function reviewSection(title, step, builder) {
    var block = document.createElement('div');
    block.className = 'review-block';
    var head = document.createElement('div');
    head.className = 'review-head';
    var h = document.createElement('h3');
    h.textContent = title;
    var edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'link-btn';
    edit.textContent = 'Edit';
    edit.addEventListener('click', function () {
      showStep(step);
    });
    head.appendChild(h);
    head.appendChild(edit);
    block.appendChild(head);
    builder(block);
    return block;
  }

  function renderReview() {
    readIdentity();
    readContact();
    var food = document.querySelector('input[name="food"]:checked');
    state.food = food ? food.value : state.food;
    state.special = $('special').value.trim();
    readCompanion();
    var mount = $('review-mount');
    mount.innerHTML = '';

    mount.appendChild(
      reviewSection('Personal details', 1, function (block) {
        var grid = document.createElement('dl');
        grid.className = 'review-grid';
        grid.appendChild(dl('Name', state.firstName + ' ' + state.lastName));
        grid.appendChild(dl("Chapter's name", state.chapterName));
        grid.appendChild(dl('WhatsApp', normalizePhone(state.phone)));
        grid.appendChild(dl('Email', state.email));
        grid.appendChild(dl('City', state.city));
        grid.appendChild(dl('Business / company name', state.organization));
        grid.appendChild(dl('Designation', state.designation));
        block.appendChild(grid);
      })
    );

    mount.appendChild(
      reviewSection('Photo', 1, function (block) {
        var img = document.createElement('img');
        img.src = state.photo;
        img.alt = 'Your photo';
        img.width = 72;
        img.height = 72;
        img.style.borderRadius = '50%';
        img.style.objectFit = 'cover';
        img.style.border = '2px solid #d4af37';
        block.appendChild(img);
      })
    );

    mount.appendChild(
      reviewSection('Food and attendees', 2, function (block) {
        var grid = document.createElement('dl');
        grid.className = 'review-grid';
        grid.appendChild(dl('Food preference', foodLabel(state.food)));
        grid.appendChild(dl('Coming with you', comingWithLabel()));
        grid.appendChild(dl('Children', childDetailList() || 'None'));
        grid.appendChild(dl('Total persons', String(totalAttendees())));
        grid.appendChild(dl('Special requirements', state.special));
        block.appendChild(grid);
      })
    );
  }

  function burstConfetti() {
    var root = $('confetti');
    root.innerHTML = '';
    var colors = ['#d4af37', '#e8c547', '#6b1d32', '#faf6ef', '#c9a227', '#fff4c4'];
    for (var i = 0; i < 64; i++) {
      var p = document.createElement('i');
      p.style.setProperty('--x', Math.random() * 100 + 'vw');
      p.style.setProperty('--d', 1.8 + Math.random() * 2.4 + 's');
      p.style.setProperty('--c', colors[i % colors.length]);
      p.style.setProperty('--r', Math.random() * 360 + 'deg');
      root.appendChild(p);
    }
    setTimeout(function () {
      root.innerHTML = '';
    }, 4200);
  }

  function drawQr(code) {
    var mount = $('pass-qr');
    mount.innerHTML = '';
    if (typeof QRCode === 'undefined') {
      mount.textContent = code;
      return Promise.resolve();
    }
    return new Promise(function (resolve) {
      QRCode.toCanvas(
        code,
        { width: 176, margin: 1, color: { dark: '#1a0a2e', light: '#ffffff' } },
        function (err, canvas) {
          if (!err && canvas) mount.appendChild(canvas);
          else mount.textContent = code;
          resolve();
        }
      );
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        resolve(img);
      };
      img.onerror = reject;
      img.src = src;
    });
  }

  function downloadPass(record) {
    var width = 720;
    var height = 1120;
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');

    var qrPromise =
      typeof QRCode !== 'undefined'
        ? new Promise(function (resolve, reject) {
            QRCode.toDataURL(
              record.registrationCode,
              { width: 360, margin: 1, color: { dark: '#1a0a2e', light: '#ffffff' } },
              function (err, url) {
                if (err) reject(err);
                else loadImage(url).then(resolve, reject);
              }
            );
          })
        : Promise.resolve(null);

    return Promise.all([
      document.fonts.ready.catch(function () {}),
      qrPromise,
      loadImage(record.photo),
      loadImage('images/bg.jpg').catch(function () {
        return null;
      }),
      loadImage('images/logo.png').catch(function () {
        return null;
      })
    ])
      .then(function (parts) {
        var qrImg = parts[1];
        var photo = parts[2];
        var bg = parts[3];
        var logo = parts[4];

        ctx.fillStyle = '#5c0e18';
        ctx.fillRect(0, 0, width, height);
        if (bg) {
          var scale = Math.max(width / bg.width, height / bg.height);
          var dw = bg.width * scale;
          var dh = bg.height * scale;
          ctx.drawImage(bg, (width - dw) / 2, (height - dh) / 2, dw, dh);
        }

        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = 4;
        roundRect(ctx, 28, 28, width - 56, height - 56, 28);
        ctx.stroke();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(232,197,71,0.35)';
        roundRect(ctx, 48, 48, width - 96, height - 96, 18);
        ctx.stroke();

        ctx.fillStyle = '#e8c547';
        ctx.font = '16px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ENTRY PASS', width / 2, 92);

        var photoTop = 250;
        if (logo) {
          var lw = 460;
          var lh = lw * (logo.height / logo.width);
          ctx.drawImage(logo, (width - lw) / 2, 108, lw, lh);
          photoTop = 108 + lh + 16;
        } else {
          ctx.fillStyle = '#faf6ef';
          ctx.font = '700 54px "Playfair Display", Georgia, serif';
          ctx.fillText('Sparsh 2027', width / 2, 168);
        }

        var cx = width / 2;
        var cy = photoTop + 78;
        var r = 78;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(photo, cx - r, cy - r, r * 2, r * 2);
        ctx.restore();
        ctx.beginPath();
        ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = 5;
        ctx.stroke();

        var textY = cy + r + 48;
        ctx.fillStyle = '#fffdf8';
        ctx.font = '700 32px "Playfair Display", Georgia, serif';
        ctx.fillText(record.firstName + ' ' + record.lastName, width / 2, textY);

        ctx.fillStyle = '#f0d978';
        ctx.font = '700 28px Inter, sans-serif';
        ctx.fillText(record.registrationCode, width / 2, textY + 44);

        ctx.fillStyle = 'rgba(250,246,239,0.85)';
        ctx.font = '20px Inter, sans-serif';
        ctx.fillText('Attendees: ' + record.totalAttendees, width / 2, textY + 82);

        if (qrImg) {
          var qs = 260;
          var qx = (width - qs) / 2;
          var qy = Math.min(textY + 110, height - qs - 90);
          ctx.fillStyle = '#ffffff';
          roundRect(ctx, qx - 16, qy - 16, qs + 32, qs + 32, 16);
          ctx.fill();
          ctx.drawImage(qrImg, qx, qy, qs, qs);
        }

        ctx.fillStyle = 'rgba(250,246,239,0.7)';
        ctx.font = '16px Inter, sans-serif';
        ctx.fillText('Show this QR at the registration desk', width / 2, 1060);

        return new Promise(function (resolve) {
          canvas.toBlob(function (blob) {
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'Sparsh2027-' + record.registrationCode + '.png';
            a.click();
            setTimeout(function () {
              URL.revokeObjectURL(a.href);
            }, 1500);
            resolve();
          }, 'image/png');
        });
      });
  }

  function showSuccess(record) {
    lastRecord = record;
    $('thanks-title').textContent =
      'Thank you, ' + record.firstName + "! You're registered for Sparsh 2027.";
    $('pass-photo').src = record.photo;
    $('pass-name').textContent = record.firstName + ' ' + record.lastName;
    $('pass-code').textContent = record.registrationCode;
    $('pass-meta').textContent = 'Attendees: ' + record.totalAttendees;
    showScreen('success');
    burstConfetti();
    drawQr(record.registrationCode);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetAll() {
    state = defaultState();
    $('identity-form').reset();
    $('reg-form').reset();
    $('photo-preview').textContent = 'Photo';
    var previewImg = $('photo-preview').querySelector('img');
    if (previewImg) previewImg.remove();
    lastRecord = null;
    clearErrors();
    syncChildCounts();
    updateTotal();
    showScreen('attend');
    showStep(1);
  }

  function agesFromChildren(children) {
    var ages = { '0-3': 0, '4-8': 0, '9-15': 0, '16+': 0 };
    children.forEach(function (child) {
      if (ages[child.ageGroup] != null) ages[child.ageGroup] += 1;
    });
    return ages;
  }

  function buildRecord(code, attending) {
    var children = attending ? completeChildren() : [];
    var record = {
      id: state.draftId || crypto.randomUUID(),
      registrationCode: code,
      attending: attending,
      firstName: state.firstName,
      lastName: state.lastName,
      chapterName: state.chapterName,
      email: attending ? state.email : '',
      city: attending ? state.city : '',
      organization: attending ? state.organization : '',
      designation: attending ? state.designation : '',
      photo: state.photo,
      foodPreference: attending ? state.food : '',
      companion: attending ? state.companion : '',
      withSpouse: attending ? !!state.companion : false,
      additionalMembers: attending && state.companion ? 1 : 0,
      guests: attending && state.companion ? [{ name: companionLabel(state.companion) }] : [],
      childrenByAge: attending ? agesFromChildren(children) : { '0-3': 0, '4-8': 0, '9-15': 0, '16+': 0 },
      childrenCount: children.length,
      children: children.map(function (child) {
        return {
          relation: child.relation,
          ageGroup: child.ageGroup,
          label: ageLabelById(child.ageGroup)
        };
      }),
      specialRequirements: attending ? state.special : '',
      totalAttendees: attending ? 1 + (state.companion ? 1 : 0) + children.length : 0,
      createdAt: state.draftCreatedAt || new Date().toISOString(),
      checkedIn: false,
      checkedInAt: null,
      synced: false
    };
    if (attending) record.phone = normalizePhone(state.phone);
    return record;
  }

  function persistRegistration(record, updating) {
    var write = updating ? SparshDB.put(record) : SparshDB.add(record);
    return write
      .then(function (saved) {
        SparshBackup.sendRegistration(saved).then(function (result) {
          if (result && result.ok === true && !result.raw && saved.id) {
            saved.synced = true;
            SparshDB.put(saved);
          }
        });
        return { record: saved, local: true };
      })
      .catch(function (err) {
        if (err && (err.message === 'duplicate' || err.name === 'ConstraintError')) {
          return Promise.reject(err);
        }
        return SparshBackup.sendRegistration(record).then(function (result) {
          if (result && result.error === 'duplicate') {
            return Promise.reject({ name: 'ConstraintError' });
          }
          if (result && result.ok === true && !result.raw) {
            record.synced = true;
            return { record: record, local: false };
          }
          return Promise.reject(err);
        });
      });
  }

  function rememberDraft(record) {
    state.draftId = record.id;
    state.draftCode = record.registrationCode;
    state.draftCreatedAt = record.createdAt;
  }

  function setAttendButtons(disabled) {
    $('btn-yes').disabled = disabled;
    $('btn-no').disabled = disabled;
  }

  function openRegistration() {
    if (!validateIdentity()) return;
    showError('err-attend', '');
    var line = $('registrant-line');
    if (line) line.textContent = state.firstName + ' ' + state.lastName + ' · ' + state.chapterName;
    showScreen('form');
    showStep(1);
  }

  function saveDecline() {
    if (!validateIdentity()) return;
    showError('err-attend', '');
    setAttendButtons(true);
    var codePromise = state.draftCode ? Promise.resolve(state.draftCode) : uniqueCode();
    codePromise
      .then(function (code) {
        var record = buildRecord(code, false);
        return persistRegistration(record, !!state.draftId);
      })
      .then(function (result) {
        var saved = result && result.record ? result.record : null;
        if (!saved) return;
        rememberDraft(saved);
        $('decline-saved').textContent =
          saved.firstName +
          ' ' +
          saved.lastName +
          ' · ' +
          saved.chapterName +
          '. Your name, chapter, and photo have been saved.';
        showScreen('decline');
      })
      .catch(function () {
        showError('err-attend', 'Could not save these details. Please try again.');
      })
      .then(function () {
        setAttendButtons(false);
      });
  }

  function submitRegistration() {
    clearErrors();
    if (!validateIdentity()) {
      showError('err-attend', 'Please add your name, chapter, and photo before submitting.');
      showScreen('attend');
      return;
    }
    if (!validateStep1() || !validateStep2()) {
      showError('err-submit', 'Please complete the highlighted fields before submitting.');
      if (!validateStep1()) showStep(1);
      else showStep(2);
      return;
    }

    var phone = normalizePhone(state.phone);
    var btn = $('btn-submit');
    btn.disabled = true;
    btn.textContent = 'Saving…';

    SparshDB.getByPhone(phone)
      .catch(function () {
        return null;
      })
      .then(function (existing) {
        if (existing && existing.id !== state.draftId) {
          showError('err-submit', 'This number is already registered for Sparsh 2027.');
          throw new Error('duplicate');
        }
        return state.draftCode ? state.draftCode : uniqueCode();
      })
      .then(function (code) {
        var record = buildRecord(code, true);
        return persistRegistration(record, !!state.draftId);
      })
      .then(function (result) {
        if (result && result.record) {
          rememberDraft(result.record);
          showSuccess(result.record);
        }
      })
      .catch(function (err) {
        if (err && err.message === 'duplicate') return;
        var msg = 'Could not save this registration. Please try again.';
        if (err && err.name === 'ConstraintError') {
          msg = 'This number is already registered for Sparsh 2027.';
        }
        showError('err-submit', msg);
      })
      .then(function () {
        btn.disabled = false;
        btn.textContent = 'Submit Registration';
      });
  }

  function bind() {
    updateNetBadge();
    window.addEventListener('online', updateNetBadge);
    window.addEventListener('offline', updateNetBadge);

    $('btn-yes').addEventListener('click', openRegistration);
    $('btn-no').addEventListener('click', saveDecline);
    $('btn-back-attend').addEventListener('click', function () {
      showScreen('attend');
    });
    $('btn-back-identity').addEventListener('click', function () {
      showScreen('attend');
    });

    $('btn-to-step-2').addEventListener('click', function () {
      if (validateStep1()) showStep(2);
    });
    $('btn-back-1').addEventListener('click', function () {
      showStep(1);
    });
    $('btn-to-step-3').addEventListener('click', function () {
      if (validateStep2()) showStep(3);
    });
    $('btn-back-2').addEventListener('click', function () {
      showStep(2);
    });

    document.querySelectorAll('input[name="companion"]').forEach(function (input) {
      input.addEventListener('click', function () {
        if (state.companion === input.value) {
          input.checked = false;
          state.companion = '';
        } else {
          state.companion = input.value;
        }
        updateTotal();
      });
    });
    $('child-list').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-age]');
      if (!btn || btn.disabled) return;
      var age = btn.getAttribute('data-age');
      var rel = btn.getAttribute('data-rel');
      setKidCount(age, rel, countKids(age, rel) + Number(btn.getAttribute('data-dir')));
    });
    syncChildCounts();
    updateTotal();

    $('photo').addEventListener('change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      showError('err-photo', '');
      if (!file) return;
      compressImage(file)
        .then(function (dataUrl) {
          state.photo = dataUrl;
          var preview = $('photo-preview');
          preview.textContent = '';
          var img = document.createElement('img');
          img.src = dataUrl;
          img.alt = 'Photo preview';
          preview.appendChild(img);
        })
        .catch(function (err) {
          state.photo = '';
          ev.target.value = '';
          showError('err-photo', err.message || 'Please choose an image file.');
        });
    });

    $('identity-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
    });
    $('reg-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      submitRegistration();
    });

    $('btn-download').addEventListener('click', function () {
      if (lastRecord) downloadPass(lastRecord);
    });
    $('btn-another').addEventListener('click', resetAll);
    $('btn-send-suggestion').addEventListener('click', sendSuggestion);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();
