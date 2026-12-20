/* sw.js: makes the app installable and usable offline. Files come from the network
 * when it is there (so a new release shows at once) and from the cache when offline. */
const CACHE = 'vedic-astro';
const FILES = ['./', 'styles.css', 'manifest.webmanifest', 'icons/icon-192.png',
  'js/app.js',
  'js/charts.js',
  'js/cities.js',
  'js/dasha.js',
  'js/ephemeris.js',
  'js/kundali.js',
  'js/matching.js',
  'js/now.js',
  'js/yantra.js',
  'js/sky3d.js',
  'js/panchang.js',
  'js/predictions.js',
  'js/strength.js',
  'js/timing.js',
  'vendor/astronomy.browser.min.js',
  'vendor/three.min.js',
  'vendor/textures/earth-day.jpg',
  'vendor/textures/earth-night.jpg',
  'vendor/textures/sun.jpg',
  'vendor/textures/moon.jpg',
  'vendor/textures/mercury.jpg',
  'vendor/textures/venus.jpg',
  'vendor/textures/mars.jpg',
  'vendor/textures/jupiter.jpg',
  'vendor/textures/saturn.jpg',
  'vendor/textures/saturn-ring.png',
  'vendor/fonts/eczar-400-800.woff2',
  'vendor/fonts/mukta-400.woff2',
  'vendor/fonts/mukta-600.woff2',
];

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then((cache) => fetch(e.request).then((res) => {
    if (res.ok) cache.put(e.request, res.clone());
    return res;
  }).catch(() => cache.match(e.request))));
});
