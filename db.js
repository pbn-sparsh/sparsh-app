/**
 * Sparsh 2027 — IndexedDB layer
 * Shared by the public registration page and the admin dashboard.
 */
(function (global) {
  'use strict';

  var DB_NAME = 'sparsh2027';
  var DB_VERSION = 2;
  var STORE = 'registrations';
  var SUGGESTIONS = 'suggestions';

  var dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (event) {
        var db = event.target.result;
        var store;
        if (!db.objectStoreNames.contains(STORE)) {
          store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('phone', 'phone', { unique: true });
          store.createIndex('registrationCode', 'registrationCode', { unique: true });
        }
        if (!db.objectStoreNames.contains(SUGGESTIONS)) {
          db.createObjectStore(SUGGESTIONS, { keyPath: 'id' });
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        dbPromise = null;
        reject(req.error);
      };
    });
    return dbPromise;
  }

  function txStore(mode) {
    return openDB().then(function (db) {
      var tx = db.transaction(STORE, mode);
      return tx.objectStore(STORE);
    });
  }

  function reqToPromise(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () {
        resolve(request.result);
      };
      request.onerror = function () {
        reject(request.error);
      };
    });
  }

  var SparshDB = {
    open: openDB,

    add: function (record) {
      return openDB().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE, 'readwrite');
          tx.oncomplete = function () {
            resolve(record);
          };
          tx.onerror = function () {
            reject(tx.error);
          };
          tx.objectStore(STORE).add(record);
        });
      });
    },

    put: function (record) {
      return openDB().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE, 'readwrite');
          tx.oncomplete = function () {
            resolve(record);
          };
          tx.onerror = function () {
            reject(tx.error);
          };
          tx.objectStore(STORE).put(record);
        });
      });
    },

    remove: function (id) {
      return openDB().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE, 'readwrite');
          tx.oncomplete = function () {
            resolve();
          };
          tx.onerror = function () {
            reject(tx.error);
          };
          tx.objectStore(STORE).delete(id);
        });
      });
    },

    getAll: function () {
      return txStore('readonly').then(function (store) {
        return reqToPromise(store.getAll());
      });
    },

    getById: function (id) {
      return txStore('readonly').then(function (store) {
        return reqToPromise(store.get(id));
      });
    },

    getByPhone: function (phone) {
      return txStore('readonly').then(function (store) {
        return reqToPromise(store.index('phone').get(phone));
      });
    },

    getByCode: function (code) {
      return txStore('readonly').then(function (store) {
        return reqToPromise(store.index('registrationCode').get(code));
      });
    },

    codeExists: function (code) {
      return SparshDB.getByCode(code).then(function (row) {
        return !!row;
      });
    },

    getUnsynced: function () {
      return SparshDB.getAll().then(function (rows) {
        return rows.filter(function (r) {
          return !r.synced;
        });
      });
    },

    markSynced: function (ids) {
      var idSet = {};
      ids.forEach(function (id) {
        idSet[id] = true;
      });
      return openDB().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE, 'readwrite');
          var store = tx.objectStore(STORE);
          var req = store.openCursor();
          req.onsuccess = function (event) {
            var cursor = event.target.result;
            if (!cursor) return;
            if (idSet[cursor.value.id] && !cursor.value.synced) {
              var next = Object.assign({}, cursor.value, { synced: true, syncedAt: new Date().toISOString() });
              cursor.update(next);
            }
            cursor.continue();
          };
          tx.oncomplete = function () {
            resolve();
          };
          tx.onerror = function () {
            reject(tx.error);
          };
        });
      });
    },

    addSuggestion: function (record) {
      return openDB().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(SUGGESTIONS, 'readwrite');
          tx.oncomplete = function () {
            resolve(record);
          };
          tx.onerror = function () {
            reject(tx.error);
          };
          tx.objectStore(SUGGESTIONS).add(record);
        });
      });
    },

    putSuggestion: function (record) {
      return openDB().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(SUGGESTIONS, 'readwrite');
          tx.oncomplete = function () {
            resolve(record);
          };
          tx.onerror = function () {
            reject(tx.error);
          };
          tx.objectStore(SUGGESTIONS).put(record);
        });
      });
    },

    getSuggestions: function () {
      return openDB().then(function (db) {
        return reqToPromise(db.transaction(SUGGESTIONS, 'readonly').objectStore(SUGGESTIONS).getAll());
      });
    },

    getUnsyncedSuggestions: function () {
      return SparshDB.getSuggestions().then(function (rows) {
        return (rows || []).filter(function (r) {
          return !r.synced;
        });
      });
    },

    markSuggestionsSynced: function (ids) {
      var idSet = {};
      ids.forEach(function (id) {
        idSet[id] = true;
      });
      return openDB().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(SUGGESTIONS, 'readwrite');
          var store = tx.objectStore(SUGGESTIONS);
          var req = store.openCursor();
          req.onsuccess = function (event) {
            var cursor = event.target.result;
            if (!cursor) return;
            if (idSet[cursor.value.id] && !cursor.value.synced) {
              var next = Object.assign({}, cursor.value, { synced: true, syncedAt: new Date().toISOString() });
              cursor.update(next);
            }
            cursor.continue();
          };
          tx.oncomplete = function () {
            resolve();
          };
          tx.onerror = function () {
            reject(tx.error);
          };
        });
      });
    }
  };

  function requestPersistentStorage() {
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(function () {
        /* persist() is best-effort */
      });
    }
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(function () {
        /* SW registration is best-effort (e.g. file://) */
      });
    }
  }

  function bootShared() {
    requestPersistentStorage();
    registerServiceWorker();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootShared);
  } else {
    bootShared();
  }

  global.SparshDB = SparshDB;
})(window);
