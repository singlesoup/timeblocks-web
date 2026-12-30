/* Keeps the phone app at /app working without internet. It sits at the top of the site
   because a service worker can only look after pages at or below its own folder, and the
   page is /app, not /app/. It leaves every other page alone.
   With internet the newest files are used, so there is no version to raise for a new release. */
'use strict';

var CACHE = 'timeblocks-phone';
var WAIT = 3000; // on a slow connection, use the saved copy after this many ms
var FILES = [
  '/app', '/app/app.css', '/app/app.js', '/app/core.js', '/app/tags.js', '/app/backup.js', '/app/drive.js',
  '/app/manifest.webmanifest', '/app/fonts/inter.woff2', '/app/fonts/plex-mono-medium.woff2',
  '/app/icons/icon-192.png', '/app/icons/icon-512.png', '/app/icons/apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return cache.addAll(FILES.map(function (file) { return new Request(file, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', function (event) {
  var url = new URL(event.request.url);
  var path = url.pathname === '/app/' ? '/app' : url.pathname;
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || FILES.indexOf(path) === -1) return;

  var saved = caches.open(CACHE).then(function (cache) { return cache.match(path); });
  if (/\/(fonts|icons)\//.test(path)) {
    event.respondWith(saved.then(function (hit) { return hit || fetch(event.request); }));
    return;
  }

  var fresh = fetch(path, { cache: 'no-cache', credentials: 'same-origin' }).then(function (response) {
    if (!response.ok || response.redirected) return response;
    var copy = response.clone();
    return caches.open(CACHE).then(function (cache) { return cache.put(path, copy); })
      .then(function () { return response; }, function () { return response; });
  });
  event.waitUntil(fresh.catch(function () {}));
  event.respondWith(saved.then(function (hit) {
    if (!hit) return fresh;
    var late = new Promise(function (resolve) { setTimeout(resolve, WAIT, hit); });
    return Promise.race([fresh.then(function (r) { return r.ok && !r.redirected ? r : hit; }, function () { return hit; }), late]);
  }));
});
