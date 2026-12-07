/**
 * Sparsh 2027 — Google Drive + Sheets backup
 *
 * 1. Copy google-backup.gs into a new Google Apps Script project.
 * 2. Deploy → Web app (Execute as: Me, Who has access: Anyone).
 * 3. Paste the web-app URL below. Keep BACKUP_KEY the same in both files.
 *
 * Online backups never block registration. If IndexedDB fails, Google is used
 * as the fallback so the signup is not lost.
 */
(function (global) {
  'use strict';

  var GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzt6Vnf_fR-q1mFG2NXqwg7b2Qq_vy435cGwIdIKnYvssQMqISPt_j3cqc_x2wfLwP9lA/exec';
  var BACKUP_KEY = 'sparsh2027-backup';

  function configured() {
    return !!GOOGLE_SCRIPT_URL;
  }

  function post(payload) {
    if (!GOOGLE_SCRIPT_URL) {
      return Promise.resolve({ skipped: true });
    }
    if (!navigator.onLine) {
      return Promise.resolve({ offline: true });
    }

    payload = Object.assign({ key: BACKUP_KEY, event: 'Sparsh 2027' }, payload);
    var body = JSON.stringify(payload);
    var opts = {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: body
    };

    return fetch(GOOGLE_SCRIPT_URL, opts)
      .then(function (res) {
        return res.text().then(function (text) {
          try {
            return JSON.parse(text);
          } catch (e) {
            return { ok: res.ok, raw: text };
          }
        });
      })
      .catch(function () {
        return fetch(GOOGLE_SCRIPT_URL, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: body
        }).then(function () {
          return { ok: true, opaque: true };
        });
      });
  }

  function isSuccess(result) {
    return !!(result && result.ok === true && !result.raw && !result.skipped && !result.offline);
  }

  var SparshBackup = {
    configured: configured,

    sendRegistration: function (record) {
      return post({ type: 'registration', record: record });
    },

    sendSuggestion: function (suggestion) {
      return post({ type: 'suggestion', suggestion: suggestion });
    },

    countRegistrations: function () {
      return post({ type: 'count' });
    },

    lookupRegistration: function (query) {
      query = query || {};
      return post({
        type: 'lookup',
        phone: query.phone || '',
        registrationCode: query.registrationCode || ''
      });
    },

    sendBatch: function (records, suggestions) {
      records = records || [];
      suggestions = suggestions || [];
      if (!records.length && !suggestions.length) {
        return Promise.resolve({ ok: true, count: 0 });
      }

      var chain = Promise.resolve({ ok: true, count: 0, ids: [], suggestionIds: [], spreadsheetUrl: '' });

      records.forEach(function (record) {
        chain = chain.then(function (acc) {
          return SparshBackup.sendRegistration(record).then(function (result) {
            if (isSuccess(result)) {
              acc.ids.push(record.id);
              acc.count += 1;
              if (result.spreadsheetUrl) acc.spreadsheetUrl = result.spreadsheetUrl;
            } else if (result && result.error === 'duplicate') {
              acc.ids.push(record.id);
            } else if (result && result.skipped) {
              acc.skipped = true;
            } else if (result && result.offline) {
              acc.offline = true;
            } else {
              acc.ok = false;
            }
            return acc;
          });
        });
      });

      suggestions.forEach(function (suggestion) {
        chain = chain.then(function (acc) {
          return SparshBackup.sendSuggestion(suggestion).then(function (result) {
            if (isSuccess(result) || (result && result.error === 'duplicate')) {
              acc.suggestionIds.push(suggestion.id);
            } else if (result && result.skipped) {
              acc.skipped = true;
            } else if (result && result.offline) {
              acc.offline = true;
            } else {
              acc.ok = false;
            }
            return acc;
          });
        });
      });

      return chain;
    }
  };

  global.SparshBackup = SparshBackup;
})(window);
