/**
 * @fileoverview Offline-first Service Worker for Entry in my Pantry PWA.
 * @architecture Caches local static assets (including i18n.js, support-kb.json,
 * and support-widget.js) on install and serves cache-first with network fallback
 * so the app opens reliably without internet connectivity.
 */

const CACHE_NAME = 'entry-in-my-pantry-offline-v4';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './i18n.js',
  './db-indexeddb.js',
  './backup-restore.js',
  './scanner-camera.js',
  './script.js',
  './support-kb.json',
  './support-widget.js'
];

// =================================================================
// INSTALL: PRE-CACHE OFFLINE APP SHELL
// =================================================================
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
    })
  );
  // Why: activate the updated worker immediately so users get the latest offline bundle.
  self.skipWaiting();
});

// =================================================================
// ACTIVATE: PURGE OUTDATED CACHES
// =================================================================
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      );
    })
  );
  self.clients.claim();
});

// =================================================================
// FETCH: CACHE-FIRST WITH NETWORK FALLBACK
// =================================================================
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(event.request).catch(() => {
        if (event.request.mode === 'navigate') {
          return caches.match('./index.html');
        }
      });
    })
  );
});