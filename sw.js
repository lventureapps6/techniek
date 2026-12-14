/* VERSIE 0.5.2 */
/*
 * Techniek – service worker (zoals Palletscan). Eén worker = één versie = één cache 'techniek-v' + VERSIE.
 * Installeren haalt alle bestanden samen op en bewaart ze alleen als ze ALLEMAAL binnen zijn en elk de verwachte
 * versie dragen; anders mislukt de installatie en probeert de browser het later opnieuw. De CDN van GitHub Pages
 * kan ±10 min een oud bestand naast een nieuw geven (SPEC deel 11).
 * Een geïnstalleerde nieuwe versie wacht: de draaiende app blijft bij haar eigen cache, zodat foto-worker.js altijd
 * uit dezelfde versie komt als app.js. Pas als alle vensters van de app dicht zijn, neemt de browser de nieuwe worker
 * in gebruik: de volgende start opent de nieuwe versie en 'activate' ruimt de oudere 'techniek-'-caches op.
 * Geen skipWaiting uit zichzelf: overnemen terwijl er nog een venster openstaat, gaf in de proef een oud document zonder
 * zijn cache (half bijgewerkt). Wel op vraag van de app (⚙ > Bijwerken), die dan meteen herlaadt (zie 'message'). Het dashboard (dashboard.html) en verzendingen naar het script gaan nooit via deze worker.
 */
var VERSIE = '0.5.2';
var CACHE = 'techniek-v' + VERSIE;
// technieklogic.js draagt de versie van de regels (gelijk met de kopie in Code.gs), niet die van de app. zoeklogic.js volgt de app (het dashboard vergelijkt het met APP_VERSION).
var EIGEN_VERSIE = { './technieklogic.js': '0.5.0', './qrcode.js': '1.4.4' };   // qrcode.js: qrcode-generator, MIT
var SHELL = ['./', './index.html', './technieklogic.js', './zoeklogic.js', './qrcode.js', './net.js', './opslag.js', './sync.js', './app.js', './foto-worker.js',
  './manifest.webmanifest', './icon-192.png', './icon-512.png'];

function versieVan(url, tekst) {
  var m = /\.js$/.test(url) ? /^\/\* VERSIE (\S+) \*\//.exec(tekst) : /APP_VERSION:\s*"([^"]+)"/.exec(tekst);
  return m ? m[1] : null;
}
function haalShell() {
  return Promise.all(SHELL.map(function (u) {
    return fetch(u, { cache: 'no-cache' }).then(function (res) {
      if (!res.ok || res.redirected) throw new Error('niet opgehaald: ' + u);
      if (!/(\.js|\.html|\/)$/.test(u)) return [u, res];
      return res.clone().text().then(function (t) {
        // Een half bijgewerkte app nooit bewaren.
        var v = versieVan(u, t), verwacht = EIGEN_VERSIE[u] || VERSIE;
        if (v !== verwacht) throw new Error(u + ' heeft versie ' + v + ', verwacht ' + verwacht);
        return [u, res];
      });
    });
  }));
}
function isDashboard(req) {
  return /\/dashboard\.html$/.test(new URL(req.url).pathname) || /\/dashboard\.html(\?|#|$)/.test(req.referrer || '');
}

self.addEventListener('install', function (event) {
  event.waitUntil(haalShell().then(function (paren) {
    return caches.open(CACHE).then(function (cache) { return Promise.all(paren.map(function (p) { return cache.put(p[0], p[1]); })); });
  }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    // Alleen de eigen oude caches: andere apps op hetzelfde adres hebben hun eigen.
    return Promise.all(keys.filter(function (k) { return k.indexOf('techniek-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Bijwerken op vraag (⚙ > Bijwerken, sinds 0.5.2): de app vraagt de wachtende worker zelf om over te nemen en herlaadt
// daarna elk venster (controllerchange). Zo krijgt geen enkel venster een oud document met de nieuwe cache, en
// hoeft niemand de app volledig te sluiten of sitegegevens te wissen. Gegevens (IndexedDB) blijven onaangeroerd.
// 'versie' antwoordt via de meegegeven poort, zodat ⚙ kan tonen welke versie klaarstaat.
self.addEventListener('message', function (event) {
  var d = event.data || {};
  if (d.actie === 'versie' && event.ports && event.ports[0]) event.ports[0].postMessage({ versie: VERSIE });
  if (d.actie === 'bijwerken') self.skipWaiting();
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;
  if (isDashboard(req)) return;
  event.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(req, { ignoreSearch: true });
  }).then(function (hit) { return hit || fetch(req); }));
});
