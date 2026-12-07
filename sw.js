/* Sparsh 2027 service worker — caches the full app for offline use. */
var CACHE = 'sparsh-2027-v27';

var ASSETS = [
  './',
  './index.html',
  './admin.html',
  './app.js',
  './admin.js',
  './backup.js',
  './db.js',
  './style.css',
  './manifest.json',
  './manifest-admin.json',
  './lib/qrcode.min.js',
  './lib/jsQR.js',
  './fonts/inter-400.woff2',
  './fonts/inter-600.woff2',
  './fonts/inter-700.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './images/bg.jpg',
  './images/logo.png',
  './images/pbn-logo.png'
];

function cacheAsset(cache, url) {
  return fetch(url, { cache: 'reload', redirect: 'follow' })
    .then(function (response) {
      if (!response || !response.ok) return;
      return cache.put(url, response);
    })
    .catch(function () {
      /* skip missing files so install still completes */
    });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(ASSETS.map(function (url) {
        return cacheAsset(cache, url);
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (key) {
            return key !== CACHE;
          })
          .map(function (key) {
            return caches.delete(key);
          })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isAdminRequest(request) {
  try {
    return new URL(request.url).pathname.indexOf('admin') !== -1;
  } catch (e) {
    return false;
  }
}

function offlinePage(request) {
  var fallback = isAdminRequest(request) ? './admin.html' : './index.html';
  return caches.match(request).then(function (exact) {
    if (exact) return exact;
    return caches.match(fallback).then(function (page) {
      return (
        page ||
        caches.match('./') ||
        new Response('Sparsh 2027 is offline on this device.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        })
      );
    });
  });
}

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then(function (response) {
          if (response && response.ok) {
            var copy = response.clone();
            caches.open(CACHE).then(function (cache) {
              cache.put(event.request, copy);
            });
          }
          return response;
        })
        .catch(function () {
          return offlinePage(event.request);
        })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(function (cached) {
      if (cached) return cached;
      return fetch(event.request)
        .then(function (response) {
          if (response && response.ok && response.type !== 'opaque') {
            var copy = response.clone();
            caches.open(CACHE).then(function (cache) {
              cache.put(event.request, copy);
            });
          }
          return response;
        })
        .catch(function () {
          return new Response('', { status: 504 });
        });
    })
  );
});
