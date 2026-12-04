/**
 * Sparsh 2027 — public registration
 */
(function () {
  'use strict';

  var CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  var state = defaultState();
  var lastRecord = null;

  function defaultState() {
    return {
      step: 1,
      firstName: '',
      lastName: '',
      phone: '',
      email: '',
      city: '',
      organization: '',
      designation: '',
      photo: '',
      food: '',
      additionalMembers: 0,
      guests: [],
      childrenCount: 0,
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
    if (value === 'jain') return 'Jain';
    if (value === 'non-jain') return 'Non-Jain';
    return '—';
  }

  function totalAttendees() {
    return 1 + Number(state.additionalMembers || 0) + Number(state.childrenCount || 0);
  }

  function ageLabel(age) {
    if (age === '0' || age === 0) return 'Below 1 year';
    return String(age);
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

  function readFormBasics() {
    state.firstName = $('firstName').value.trim();
    state.lastName = $('lastName').value.trim();
    state.phone = $('phone').value;
    state.email = $('email').value.trim();
    state.city = $('city').value.trim();
    state.organization = $('organization').value.trim();
    state.designation = $('designation').value.trim();
  }

  function foodRadios(name, selected, onChange) {
    var wrap = document.createElement('div');
    wrap.className = 'choice-grid';
    wrap.setAttribute('role', 'radiogroup');
    ['jain', 'non-jain'].forEach(function (val) {
      var label = document.createElement('label');
      label.className = 'choice-card';
      var input = document.createElement('input');
      input.type = 'radio';
      input.name = name;
      input.value = val;
      input.checked = selected === val;
      input.addEventListener('change', onChange);
      var body = document.createElement('span');
      body.className = 'choice-card-body';
      var strong = document.createElement('strong');
      strong.textContent = foodLabel(val);
      body.appendChild(strong);
      label.appendChild(input);
      label.appendChild(body);
      wrap.appendChild(label);
    });
    return wrap;
  }

  function renderGuests() {
    var n = state.additionalMembers;
    while (state.guests.length < n) state.guests.push({ name: '', food: '' });
    if (state.guests.length > n) state.guests.length = n;
    var mount = $('guest-fields');
    mount.innerHTML = '';
    state.guests.forEach(function (guest, i) {
      var card = document.createElement('div');
      card.className = 'repeat-card';
      var h = document.createElement('h3');
      h.textContent = 'Guest ' + (i + 1);
      card.appendChild(h);
      var field = document.createElement('div');
      field.className = 'field';
      var lab = document.createElement('label');
      lab.setAttribute('for', 'guest-name-' + i);
      lab.textContent = 'Name (optional)';
      var input = document.createElement('input');
      input.id = 'guest-name-' + i;
      input.type = 'text';
      input.maxLength = 80;
      input.value = guest.name;
      input.addEventListener('input', function () {
        state.guests[i].name = input.value;
      });
      field.appendChild(lab);
      field.appendChild(input);
      card.appendChild(field);
      var foodLab = document.createElement('span');
      foodLab.className = 'field-label';
      foodLab.textContent = 'Food preference';
      foodLab.innerHTML += ' <span class="req">*</span>';
      card.appendChild(foodLab);
      card.appendChild(
        foodRadios('guest-food-' + i, guest.food, function (ev) {
          state.guests[i].food = ev.target.value;
        })
      );
      mount.appendChild(card);
    });
  }

  function renderChildren() {
    var n = state.childrenCount;
    while (state.children.length < n) state.children.push({ name: '', age: '', food: '' });
    if (state.children.length > n) state.children.length = n;
    var mount = $('child-fields');
    mount.innerHTML = '';
    state.children.forEach(function (child, i) {
      var card = document.createElement('div');
      card.className = 'repeat-card';
      var h = document.createElement('h3');
      h.textContent = 'Child ' + (i + 1);
      card.appendChild(h);

      var nameField = document.createElement('div');
      nameField.className = 'field';
      var nameLab = document.createElement('label');
      nameLab.setAttribute('for', 'child-name-' + i);
      nameLab.textContent = "Child's name (optional)";
      var nameInput = document.createElement('input');
      nameInput.id = 'child-name-' + i;
      nameInput.type = 'text';
      nameInput.maxLength = 80;
      nameInput.value = child.name;
      nameInput.addEventListener('input', function () {
        state.children[i].name = nameInput.value;
      });
      nameField.appendChild(nameLab);
      nameField.appendChild(nameInput);
      card.appendChild(nameField);

      var ageField = document.createElement('div');
      ageField.className = 'field';
      var ageLab = document.createElement('label');
      ageLab.setAttribute('for', 'child-age-' + i);
      ageLab.innerHTML = 'Age <span class="req">*</span>';
      var sel = document.createElement('select');
      sel.id = 'child-age-' + i;
      var blank = document.createElement('option');
      blank.value = '';
      blank.textContent = 'Select age';
      sel.appendChild(blank);
      var below = document.createElement('option');
      below.value = '0';
      below.textContent = 'Below 1 year';
      sel.appendChild(below);
      for (var a = 1; a <= 17; a++) {
        var opt = document.createElement('option');
        opt.value = String(a);
        opt.textContent = String(a);
        sel.appendChild(opt);
      }
      sel.value = child.age;
      sel.addEventListener('change', function () {
        state.children[i].age = sel.value;
      });
      ageField.appendChild(ageLab);
      ageField.appendChild(sel);
      card.appendChild(ageField);

      var foodLab = document.createElement('span');
      foodLab.className = 'field-label';
      foodLab.innerHTML = 'Food preference <span class="req">*</span>';
      card.appendChild(foodLab);
      card.appendChild(
        foodRadios('child-food-' + i, child.food, function (ev) {
          state.children[i].food = ev.target.value;
        })
      );
      mount.appendChild(card);
    });
  }

  function setCount(kind, value) {
    var n = Math.max(0, Math.min(10, value));
    if (kind === 'guest') {
      state.additionalMembers = n;
      $('guest-count').textContent = String(n);
      renderGuests();
    } else {
      state.childrenCount = n;
      $('child-count').textContent = String(n);
      renderChildren();
    }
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
        if (savedLocally && result && (result.ok || result.opaque)) {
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
          if (result && (result.ok || result.opaque)) {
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
      1: 'Step 1 of 3 — Personal details',
      2: 'Step 2 of 3 — Food and attendees',
      3: 'Step 3 of 3 — Review'
    };
    $('step-label').textContent = labels[step];
    if (step === 3) renderReview();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function validateStep1() {
    readFormBasics();
    var ok = true;
    ok = showError('err-firstName', state.firstName ? '' : 'Please enter a first name.') && ok;
    ok = showError('err-lastName', state.lastName ? '' : 'Please enter a last name.') && ok;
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
    ok = showError('err-photo', state.photo ? '' : 'Please add a professional photo.') && ok;
    return ok;
  }

  function validateStep2() {
    var food = document.querySelector('input[name="food"]:checked');
    state.food = food ? food.value : '';
    state.special = $('special').value.trim();
    var ok = showError('err-food', state.food ? '' : 'Please choose a food preference.');
    var guestMsg = '';
    state.guests.forEach(function (g, i) {
      if (!g.food) guestMsg = 'Please choose a food preference for guest ' + (i + 1) + '.';
    });
    ok = showError('err-guests', guestMsg) && ok;
    var childMsg = '';
    state.children.forEach(function (c, i) {
      if (!c.age) childMsg = 'Please select an age for child ' + (i + 1) + '.';
      else if (!c.food) childMsg = 'Please choose a food preference for child ' + (i + 1) + '.';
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
    readFormBasics();
    var food = document.querySelector('input[name="food"]:checked');
    state.food = food ? food.value : state.food;
    state.special = $('special').value.trim();
    var mount = $('review-mount');
    mount.innerHTML = '';

    mount.appendChild(
      reviewSection('Personal details', 1, function (block) {
        var grid = document.createElement('dl');
        grid.className = 'review-grid';
        grid.appendChild(dl('Name', state.firstName + ' ' + state.lastName));
        grid.appendChild(dl('WhatsApp', normalizePhone(state.phone)));
        grid.appendChild(dl('Email', state.email));
        grid.appendChild(dl('City', state.city));
        grid.appendChild(dl('Organization', state.organization));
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
        grid.appendChild(dl('Your food', foodLabel(state.food)));
        grid.appendChild(dl('Additional members', String(state.additionalMembers)));
        grid.appendChild(dl('Children', String(state.childrenCount)));
        grid.appendChild(dl('Total attendees', String(totalAttendees())));
        if (state.guests.length) {
          var guestText = state.guests
            .map(function (g, i) {
              return (g.name || 'Guest ' + (i + 1)) + ' · ' + foodLabel(g.food);
            })
            .join('; ');
          grid.appendChild(dl('Guests', guestText));
        }
        if (state.children.length) {
          var childText = state.children
            .map(function (c, i) {
              return (c.name || 'Child ' + (i + 1)) + ' · ' + ageLabel(c.age) + ' · ' + foodLabel(c.food);
            })
            .join('; ');
          grid.appendChild(dl('Children details', childText));
        }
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
    $('reg-form').reset();
    $('photo-preview').textContent = 'Photo';
    $('photo-preview').querySelector('img') && $('photo-preview').querySelector('img').remove();
    $('guest-count').textContent = '0';
    $('child-count').textContent = '0';
    $('guest-fields').innerHTML = '';
    $('child-fields').innerHTML = '';
    lastRecord = null;
    clearErrors();
    showScreen('attend');
    showStep(1);
  }

  function persistRegistration(record) {
    return SparshDB.add(record)
      .then(function (saved) {
        SparshBackup.sendRegistration(saved).then(function (result) {
          if (result && (result.ok || result.opaque) && saved.id) {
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
          if (result && (result.ok || result.opaque)) {
            record.synced = true;
            return { record: record, local: false };
          }
          return Promise.reject(err);
        });
      });
  }

  function submitRegistration() {
    clearErrors();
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
        if (existing) {
          showError('err-submit', 'This number is already registered for Sparsh 2027.');
          throw new Error('duplicate');
        }
        return uniqueCode();
      })
      .then(function (code) {
        var record = {
          id: crypto.randomUUID(),
          registrationCode: code,
          firstName: state.firstName,
          lastName: state.lastName,
          phone: phone,
          email: state.email,
          city: state.city,
          organization: state.organization,
          designation: state.designation,
          photo: state.photo,
          foodPreference: state.food,
          additionalMembers: state.additionalMembers,
          guests: state.guests.map(function (g) {
            return { name: g.name.trim(), foodPreference: g.food };
          }),
          childrenCount: state.childrenCount,
          children: state.children.map(function (c) {
            return { name: c.name.trim(), age: c.age, foodPreference: c.food };
          }),
          specialRequirements: state.special,
          totalAttendees: totalAttendees(),
          createdAt: new Date().toISOString(),
          checkedIn: false,
          checkedInAt: null,
          synced: false
        };
        return persistRegistration(record);
      })
      .then(function (result) {
        if (result && result.record) showSuccess(result.record);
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

    $('btn-yes').addEventListener('click', function () {
      showScreen('form');
      showStep(1);
    });
    $('btn-no').addEventListener('click', function () {
      showScreen('decline');
    });
    $('btn-back-attend').addEventListener('click', function () {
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

    $('guest-minus').addEventListener('click', function () {
      setCount('guest', state.additionalMembers - 1);
    });
    $('guest-plus').addEventListener('click', function () {
      setCount('guest', state.additionalMembers + 1);
    });
    $('child-minus').addEventListener('click', function () {
      setCount('child', state.childrenCount - 1);
    });
    $('child-plus').addEventListener('click', function () {
      setCount('child', state.childrenCount + 1);
    });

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
