/* VERSIE 0.6.0 */
/*
 * Techniek – schermen van de smartphone-app (module A, C en B: productdata, voorstellen, beoordelen).
 * De app beslist niets: ze toont alleen knoppen die technieklogic.js toelaat, past een handeling
 * alvast lokaal toe (metWachtrij) en laat het script beslissen.
 */
(function () {
  'use strict';
  var L = window.TechniekLogic, T = L.T, B = L.B, V = L.V, O = window.Opslag, N = window.Net, S = window.Sync, ZL = window.ZoekLogic;
  var $ = function (id) { return document.getElementById(id); };
  var main = $('main');

  /* ---------------- Instellingen per toestel (enige gebruik van localStorage) ---------------- */
  var SET = 'techniek.settings', inst = {};
  try { inst = JSON.parse(localStorage.getItem(SET) || '{}') || {}; } catch (e) { inst = {}; }
  if (typeof inst !== 'object' || Array.isArray(inst)) inst = {};
  if (!inst.toestel) inst.toestel = 'toestel-' + N.willekeurig(4);
  function bewaarInst() { try { localStorage.setItem(SET, JSON.stringify(inst)); return true; } catch (e) { return false; } }
  bewaarInst();
  function instellingen() {
    return { url: (inst.url || CONFIG.ENDPOINT_URL || '').trim(), key: (inst.key || CONFIG.APP_KEY || '').trim(), toestel: inst.toestel,
      intervalMs: Math.max(1, Number(inst.min) || CONFIG.REFRESH_MINUTES) * 60000 };
  }

  /* ---------------- Hulp ---------------- */
  // h('div.klasse', {attr}, kinderen...): kleine DOM-bouwer; tekst gaat altijd als textContent.
  function h(sel, attrs) {
    var p = sel.split('.'), e = document.createElement(p[0] || 'div');
    if (p.length > 1) e.className = p.slice(1).join(' ');
    var start = 1;
    if (attrs && typeof attrs === 'object' && !(attrs instanceof Node) && !Array.isArray(attrs)) {
      start = 2;
      for (var k in attrs) {
        var v = attrs[k];
        if (v === undefined || v === null || v === false) continue;
        if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
        else if (k === 'text') e.textContent = v;
        else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
      }
    }
    for (var i = start; i < arguments.length; i++) voegToe(e, arguments[i]);
    return e;
  }
  function voegToe(e, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { voegToe(e, x); }); return; }
    e.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  var TZ = { timeZone: 'Europe/Brussels', hour12: false };
  function uur(ms) { try { return new Date(ms).toLocaleTimeString('nl-BE', Object.assign({ hour: '2-digit', minute: '2-digit' }, TZ)); } catch (e) { return new Date(ms).toTimeString().slice(0, 5); } }
  function moment(ms) {
    if (!ms) return '';
    var d = L.datumBrussel(ms), v = L.datumBrussel(Date.now());
    if (d === v) return uur(ms);
    if (d === L.datumBrussel(Date.now() - 86400000)) return 'gisteren ' + uur(ms);
    return d.slice(8, 10) + '/' + d.slice(5, 7) + ' ' + uur(ms);
  }
  function datum(s) { return L.isDatum(s) ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : (s || ''); }
  function vandaag() { return L.datumBrussel(Date.now()); }
  // vervang: na een handeling, zodat Terug niet opnieuw in het formulier komt. Zelfde hash: geen hashchange, dus zelf tekenen.
  // Elke nieuwe stap onthoudt het vorige adres in history.state, zodat terugNaar() weet of Terug daar uitkomt.
  function ga(hash, vervang) {
    if ('#' + hash === location.hash) render();
    else if (vervang) location.replace('#' + hash);
    else { var vorige = location.hash; location.hash = hash; history.replaceState({ vorige: vorige }, '', location.href); }
  }
  // Na een handeling: is het doel het vorige scherm, dan echt terug (anders doet Android-Terug daarna één keer niets).
  function terugNaar(hash) {
    if (history.state && history.state.vorige === '#' + hash) { verlaat = null; history.back(); } else ga(hash, true);
  }
  // Knop uit terwijl fn() loopt: een dubbele tik doet niets.
  function vast(knop, fn) {
    if (knop.disabled) return Promise.resolve();
    knop.disabled = true;
    return Promise.resolve().then(fn).then(function (r) { knop.disabled = false; return r; }, function (e) { knop.disabled = false; throw e; });
  }

  /* ---------------- Toestand ---------------- */
  function meta() { return S.snap.meta; }
  function server() { return meta().server || null; }
  function sessies() { return meta().sessies || {}; }
  function wieNaam() { return meta().huidig || ''; }
  function gebruiker() { var s = sessies()[wieNaam()]; return s && s.sessie ? s.gebruiker : null; }
  function lijnNamen() { var s = server(); return s && s.lijnen.length ? s.lijnen.map(function (l) { return l.naam; }) : L.BEGIN_LIJNEN; }   // komen gesorteerd van de server
  function techniekers() { var s = server(); return s ? s.techniekers : []; }
  function ctx(extra) { return Object.assign({ nu: Date.now(), lijnen: lijnNamen(), techniekers: techniekers().map(function (t) { return t.initialen; }) }, extra || {}); }
  var cacheAlle = null;
  function alle() {
    if (cacheAlle) return cacheAlle;
    var s = server(), lijst = s ? s.concepten.concat(s.herstellingen) : [];
    var g = gebruiker() || { naam: '', rechten: [] };
    cacheAlle = L.metWachtrij(lijst, S.snap.wachtrij, g, ctx());
    return cacheAlle;
  }
  var cacheB = null;
  function alleBestellingen() {
    if (cacheB) return cacheB;
    var s = server(), g = gebruiker() || { naam: '', rechten: [] };
    cacheB = L.bestellingenMetWachtrij(s && s.bestellingen || [], S.snap.wachtrij, g, alle());
    return cacheB;
  }
  function vindB(id) { return alleBestellingen().filter(function (b) { return b.id === id; })[0] || null; }
  function vind(sleutel) { var a = alle(); for (var i = 0; i < a.length; i++) if (a[i].id === sleutel || (a[i].nummer && a[i].nummer === sleutel)) return a[i]; return null; }
  var lanceert = {};      // concept-ID → true zolang LANCEER loopt

  /* ---------------- Module B: productdata op het toestel (meta 'productdata', gelezen door Sync.productdata) ---------------- */
  var MODULE_B = { producten: 1, p: 1, vs: 1, vb: 1, v: 1, beoordelen: 1 };   // schermen van de module: daar ververst 'online' de productdata
  function pd() { return meta().productdata || null; }
  function pdVelden() { var p = pd(); return p ? p.velden : []; }
  function veldVan(naam) { return pdVelden().filter(function (f) { return f.naam === naam; })[0] || { naam: naam, type: 'tekst' }; }
  // ZoekLogic.prepare één keer per lezing, niet bij elke toets.
  var pdKlaar = { van: null };   // null: ook zonder productdata één keer klaarmaken (rijen leeg)
  function pdIndex() {
    var p = pd(), van = p ? p.opgehaald + '|' + p.voor : '';
    if (pdKlaar.van !== van) {
      var rijen = p ? ZL.prepare(p.producten) : [], per = {};
      rijen.forEach(function (r) { per[L.normKey(r.sleutel)] = r; });
      pdKlaar = { van: van, rijen: rijen, per: per };
    }
    return pdKlaar;
  }
  function vindProduct(sleutel) { return pdIndex().per[L.normKey(sleutel)] || null; }
  // De voorstellen van de laatste lezing (alleen als die voor deze gebruiker was), met de wachtrij er alvast op, zoals metWachtrij.
  var cacheV = null;
  function voorstellen() {
    if (cacheV) return cacheV;
    var p = pd(), g = gebruiker(), map = {}, volgorde = [];
    if (!p) return (cacheV = []);
    (p.voor === wieNaam() ? p.voorstellen : []).forEach(function (v) { map[v.id] = v; volgorde.push(v.id); });
    S.snap.wachtrij.forEach(function (ev) {
      if (ev.soort.indexOf('voorstel_') !== 0) return;
      var pr = vindProduct((ev.data || {}).sleutel);
      var r = L.verwerkVoorstel(map[ev.doel] || null, ev, ev.door || g, { velden: p.velden, product: pr ? { sleutel: pr.sleutel } : null });
      if (!r.ok) return;
      if (!map[ev.doel]) volgorde.push(ev.doel);
      map[ev.doel] = Object.assign({}, r.item, { wacht: true });
    });
    return (cacheV = volgorde.map(function (id) { return map[id]; }));
  }
  // beoordeeld: wat deze reviewer net beoordeelde; de leesactie geeft hem alleen open en eigen voorstellen, het scherm toont toch de uitkomst.
  var beoordeeld = {};
  function vindVoorstel(id) { return voorstellen().filter(function (v) { return v.id === id; })[0] || beoordeeld[id] || null; }
  // Lezen bij het openen van de module (hoogstens om de 10 min per gebruiker: Producten wordt ook maar om de 10 min gelezen)
  // en op Ververs (forceer); bij 'online' doet Sync het zelf. Ook binnen de 10 min als het getal Te beoordelen van sync niet
  // klopt met de open voorstellen op het toestel: dan is er een voorstel bij of weg. Sinds 0.5.1 is een lezing zonder wijziging kort.
  var pdGevraagd = 0, PD_MIN_MS = 10 * 60000;
  function haalPd(forceer) {
    var p = pd() || {}, g = gebruiker();
    var anders = g && L.heeftRecht(g, 'Reviewen') && ((server() || {}).teBeoordelen || 0) !== (p.voorstellen || []).filter(function (v) { return v.toestand === L.V.OPEN; }).length;
    if (!forceer && !anders && Date.now() - pdGevraagd < PD_MIN_MS && p.voor === wieNaam()) return;   // na een wissel van gebruiker altijd
    pdGevraagd = Date.now();
    S.productdata(!!forceer);
  }

  /* ---------------- Een handeling: lokaal nakijken, dan bestanden + gebeurtenis samen op schijf ---------------- */
  var doeBezig = false;   // één handeling tegelijk: een dubbele tik maakt geen tweede gebeurtenis
  // zonderSessie: alleen voor het bewaren van een concept bij het verlaten; de gebeurtenis wacht dan in de wachtrij op het aanmelden.
  function doe(soort, item, data, bestanden, zonderSessie) {
    if (doeBezig) return Promise.resolve({ ok: false, reden: 'Even geduld: de vorige handeling loopt nog.' });
    var g = gebruiker() || (zonderSessie && (sessies()[wieNaam()] || {}).gebruiker);
    if (!g) return Promise.resolve({ ok: false, reden: 'Niemand aangemeld.' });
    // door: voor wie de gebeurtenis geldt bij het lokaal toepassen (metWachtrij); gaat niet naar de server.
    var ev = { id: N.nieuwId(), ts: Date.now(), soort: soort, doel: item ? item.id : (data && data._doel), data: data || {}, gebruiker: g.naam,
      door: { naam: g.naam, rechten: g.rechten, gedeeld: g.gedeeld } };
    if (!item) delete ev.data._doel;
    var r;
    if (soort.indexOf('voorstel_') === 0) {
      var p = pd(), pr = vindProduct(ev.data.sleutel);
      r = p ? L.verwerkVoorstel(item, ev, g, { velden: p.velden, product: pr ? { sleutel: pr.sleutel } : null }) : { ok: false, reden: 'Geen productdata op dit toestel: ververs met verbinding.' };
    } else if (soort.indexOf('bestelling_') === 0) {
      // De bestelling zoals ze nu op het toestel staat: het scherm kan een oudere kopie vasthouden (geen hertekening tijdens typen).
      var b = vindB(ev.doel), hid = ev.data.herstelling || (b && b.herstelling), hs = hid ? vind(hid) : null;
      r = L.verwerkBestelling(b, ev, g, { nu: Date.now(), herstelling: hs ? { nummer: hs.nummer || '', lijn: hs.lijn || '' } : null });
    } else r = L.verwerk(item, ev, g, ctx());
    if (!r.ok) return Promise.resolve({ ok: false, reden: r.reden });
    doeBezig = true;
    return O.handeling(ev, bestanden, soort === 'verwijderd' ? ev.doel : null).then(function () {
      // Pas vrij als de lokale toestand de gebeurtenis bevat: anders keurt een snelle tweede tik tegen een oude toestand.
      return S.gewijzigd(true).catch(function () {}).then(function () { doeBezig = false; S.flush(); return { ok: true, ev: ev }; });
    }, function () { doeBezig = false; return { ok: false, reden: 'Bewaren op het toestel mislukt. Er is niets verzonden.' }; });
  }

  /* ---------------- Foto's ---------------- */
  var worker = null, fotoDoel = null, fotoBezig = false;
  function verklein(file) {
    if (!worker) worker = new Worker('foto-worker.js');
    return new Promise(function (res, rej) {
      worker.onmessage = function (e) { if (e.data.ok) res(e.data); else rej(new Error(e.data.error)); };
      worker.onerror = function (e) { rej(new Error(e.message || 'fout in de fotoverwerking')); };
      worker.postMessage({ file: file, max: CONFIG.FOTO_MAX, q: CONFIG.FOTO_Q, thumb: CONFIG.MINI_MAX, tq: CONFIG.MINI_Q });
    });
  }
  function neemFoto(doel) { if (fotoBezig) return; fotoDoel = doel; $('cam').value = ''; $('cam').click(); }

  // Tekenen op een net genomen foto (vóór ze bewaard wordt): rode vrije lijn met de vinger, Ongedaan maken, Bewaren.
  // Zonder tekening blijven de bestanden van de worker ongewijzigd (geen tweede JPEG-omzetting). Met tekening: één nieuwe
  // JPEG op dezelfde grootte (FOTO_MAX) en een nieuw voorbeeld; het origineel wordt niet bewaard (beslissing LVH 14-12).
  // Geheugen: één canvas van hoogstens FOTO_MAX × FOTO_MAX (±10 MB bij 1600 px); de lijnen zijn punten, Ongedaan maken tekent opnieuw.
  // Terug (Android) = Bewaren met wat er getekend is: de foto gaat nooit verloren.
  var TEKEN_KLEUR = '#ff1a1a';
  function tekenOp(r) {
    var box = $('teken'), url = URL.createObjectURL(r.blob), img = new Image();
    return new Promise(function (klaar) {
      img.onerror = function () { URL.revokeObjectURL(url); klaar(r); };   // niet te tonen: gewoon de foto bewaren
      img.onload = function () {
        var w = img.naturalWidth, hh = img.naturalHeight, cv = h('canvas', { width: w, height: hh }), cx = cv.getContext('2d');
        var dikte = Math.max(5, Math.round(Math.max(w, hh) / 100)), lijnen = [], nu = null, af = false;
        function stijl() { cx.strokeStyle = TEKEN_KLEUR; cx.fillStyle = TEKEN_KLEUR; cx.lineWidth = dikte; cx.lineCap = 'round'; cx.lineJoin = 'round'; }
        function punt(p) { cx.beginPath(); cx.arc(p[0], p[1], dikte / 2, 0, 2 * Math.PI); cx.fill(); }
        function lijn(l) { if (l.length === 1) { punt(l[0]); return; } cx.beginPath(); cx.moveTo(l[0][0], l[0][1]); for (var i = 1; i < l.length; i++) cx.lineTo(l[i][0], l[i][1]); cx.stroke(); }
        function alles() { cx.drawImage(img, 0, 0); stijl(); lijnen.forEach(lijn); ongedaan.disabled = !lijnen.length; }
        function pos(e) { var b = cv.getBoundingClientRect(); return [Math.round((e.clientX - b.left) * w / b.width), Math.round((e.clientY - b.top) * hh / b.height)]; }
        cv.addEventListener('pointerdown', function (e) {
          if (nu) return;   // één vinger tegelijk
          e.preventDefault(); cv.setPointerCapture(e.pointerId);
          nu = { id: e.pointerId, l: [pos(e)] }; lijnen.push(nu.l); stijl(); punt(nu.l[0]); ongedaan.disabled = false;
        });
        cv.addEventListener('pointermove', function (e) {
          if (!nu || e.pointerId !== nu.id) return;
          var p = pos(e), v = nu.l[nu.l.length - 1];
          if (Math.abs(p[0] - v[0]) + Math.abs(p[1] - v[1]) < 2) return;
          nu.l.push(p); cx.beginPath(); cx.moveTo(v[0], v[1]); cx.lineTo(p[0], p[1]); cx.stroke();
        });
        function los(e) { if (nu && e.pointerId === nu.id) nu = null; }
        cv.addEventListener('pointerup', los); cv.addEventListener('pointercancel', los);
        var ongedaan = h('button.knop.donker', { type: 'button', text: 'Ongedaan maken', disabled: true, onclick: function () { lijnen.pop(); alles(); } });
        var bewaar = h('button.knop.groen', { type: 'button', text: 'Bewaren', onclick: function () { sluit(true); } });
        function sluit(viaKnop) {
          if (af) return; af = true;
          window.removeEventListener('popstate', terug);
          bewaar.disabled = ongedaan.disabled = true;
          // Eerst de eigen stap uit de geschiedenis halen en wachten tot dat gebeurd is: daarna kan de app naar een ander scherm gaan
          // (bv. nieuwe herstelling), en een late history.back() zou dat scherm weer verlaten.
          if (viaKnop && history.state && history.state.teken) {
            var een = false, verder = function () { if (een) return; een = true; window.removeEventListener('popstate', verder); verwerk(); };
            window.addEventListener('popstate', verder); setTimeout(verder, 600); history.back();
          } else verwerk();
        }
        function verwerk() {
          var eind = function (x) { box.hidden = true; box.textContent = ''; URL.revokeObjectURL(url); cv.width = cv.height = 0; klaar(x); };
          if (!lijnen.length) { eind(r); return; }
          bewaar.textContent = 'Bewaren…';
          // Voorbeeld uit dezelfde tekening, op MINI_MAX zoals de worker.
          var f = Math.min(1, CONFIG.MINI_MAX / Math.max(w, hh)), mc = h('canvas', { width: Math.max(1, Math.round(w * f)), height: Math.max(1, Math.round(hh * f)) });
          mc.getContext('2d').drawImage(cv, 0, 0, mc.width, mc.height);
          var naarJpeg = function (c, q) { return new Promise(function (ok) { c.toBlob(function (b) { ok(b); }, 'image/jpeg', q); }); };
          Promise.all([naarJpeg(cv, CONFIG.FOTO_Q), naarJpeg(mc, CONFIG.MINI_Q)]).then(function (b) {
            mc.width = mc.height = 0;
            eind(b[0] ? { blob: b[0], thumb: b[1] || r.thumb, w: w, h: hh } : r);   // omzetten mislukt: foto zonder tekening
          }, function () { eind(r); });
        }
        function terug() { sluit(false); }
        box.textContent = '';
        box.appendChild(h('p', 'Teken met je vinger om iets aan te duiden. Niets tekenen mag ook.'));
        box.appendChild(h('div.vlak', cv));
        box.appendChild(h('div.balk', ongedaan, bewaar));
        alles(); box.hidden = false;
        history.pushState({ teken: 1 }, '', location.href);
        window.addEventListener('popstate', terug);
      };
      img.src = url;
    });
  }
  $('cam').addEventListener('change', function () {
    var f = this.files && this.files[0], doel = fotoDoel; fotoDoel = null;
    if (!f || !doel) return;
    fotoBezig = true; zetMelding('Foto verwerken…', '');
    verklein(f).then(tekenOp).then(function (r) {
      zetMelding('Foto bewaren…', '');
      var rec = { id: N.nieuwId(), doel: doel.id, soort: doel.soort, blob: r.blob, thumb: r.thumb, toestand: 'te-uploaden', gebruiker: wieNaam(), ts: Date.now() };
      // Foto bij een formulier (resultaat, nieuwe bestelling): meteen op schijf als ontwerp, pas dan 'klaar'. Het formulier mag verloren gaan, de foto niet.
      if (doel.ontwerp) { rec.toestand = 'ontwerp'; return O.zetOntwerp(rec).then(function () { melding = null; doel.klaar(rec); }); }
      if (doel.nieuw) {
        var recent = inst.recent || [];
        return doe('aangemaakt', null, { _doel: doel.id, fotos: 1, lijn: lijnNamen().indexOf(recent[0]) >= 0 ? recent[0] : '', machine: '', urgentie: 'Gewoon', blokkerend: false, beschrijving: '', toegewezen: '' }, [rec])
          .then(function (u) { if (!u.ok) throw new Error(u.reden); melding = null; ga('nieuw=' + doel.id); });
      }
      return O.zetBestand(rec).then(function () { return S.gewijzigd(true); }).then(function () { melding = null; S.flush(); render(); });
    }).catch(function (e) { zetMelding('Foto niet bewaard: ' + (e && e.message || e) + '. Neem ze opnieuw.', 'bad'); })
      .then(function () { fotoBezig = false; herlaadAlsKlaar(); });
  });

  var urls = {};
  function blobUrl(key, blob) { if (!urls[key]) urls[key] = URL.createObjectURL(blob); return urls[key]; }
  var SOORT_VELD = { foto1: 'foto1', foto2: 'foto2', resultaat: 'fotoResultaat', bestelfoto: 'foto' };
  // Vult elk element met data-doel en data-soort: eerst wat op het toestel staat, anders via 'bestand'.
  // Een foto komt eerst klein (voorbeeld van ±240 px, enkele kB); de grote pas na een tik (of voor het blad). Een opname altijd volledig.
  // Ophalen per doel|soort|bestand|grootte: elke tekening (start, sync, vangnet) zou anders dezelfde foto opnieuw vragen.
  var ophalen = {}, mislukt = {};
  function haalFoto(doel, soort, drive, groot) {
    groot = groot || soort === 'opname';
    var k = doel + '|' + soort + '|' + drive + '|' + (groot ? 'g' : 'k');
    if (ophalen[k]) return ophalen[k];
    if (mislukt[k] > Date.now() - 30000) return Promise.resolve(null);   // bv. 'wacht': niet bij elke tekening opnieuw
    var i = instellingen(), s = S.sessieVan(wieNaam()), id = 'opg-' + drive;
    var body = { key: i.key, actie: 'bestand', gebruiker: wieNaam(), sessie: s.sessie, doel: doel, soort: soort };
    if (!groot) body.mini = true;
    ophalen[k] = N.postJson(i.url, body, 60000).then(function (r) {
      if (!r.ok) return null;
      var b = N.uitBase64(r.data, r.mime);
      return O.bestand(id).catch(function () { return null; }).then(function (oud) {
        // ID per bestand op de server: een nieuwe foto in dezelfde cel krijgt een eigen record en een eigen blob-URL.
        // Klein antwoord (r.mini): alleen thumb. Groot: blob, met de thumb die er al was. Een oud script kent mini niet en stuurt groot.
        var nieuw = { id: id, doel: doel, soort: soort, toestand: 'opgehaald', bestand: drive, ts: Date.now() };
        if (r.mini) nieuw.thumb = b; else { nieuw.blob = b; if (oud && oud.thumb) nieuw.thumb = oud.thumb; }
        return O.zetBestand(nieuw).then(function () { ruimOp(); return nieuw; });
      });
    }).catch(function () { return null; }).then(function (rec) {
      delete ophalen[k]; if (!rec) mislukt[k] = Date.now();
      return rec;
    });
    return ophalen[k];
  }
  function vulFotos(box) {
    Array.prototype.forEach.call(box.querySelectorAll('[data-doel]'), function (el) {
      var doel = el.getAttribute('data-doel'), soort = el.getAttribute('data-soort'), klein = el.hasAttribute('data-klein');
      O.bestandenVan(doel).then(function (recs) {
        // Een kopie op het toestel geldt alleen als ze bij de cel van de server past. Is de cel leeg (bv. na afkeuren),
        // dan alleen een foto die nog verzonden moet worden: anders zou een oude resultaatfoto bij de nieuwe melding lijken te horen.
        var drive = el.getAttribute('data-server') || '';
        var rec = recs.filter(function (r) { return r.soort === soort && (r.toestand === 'te-uploaden' || (drive && r.bestand === drive)); })
          .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); })[0];
        if (rec && (rec.blob || rec.thumb)) return toon(el, rec, klein);
        if (klein || !drive || !instellingen().url || !S.sessieVan(wieNaam())) return;
        var wat = soort === 'opname' ? 'opname' : 'foto';
        el.textContent = wat + ' ophalen…';
        return haalFoto(doel, soort, drive).then(function (nieuw) {
          // Intussen kan het scherm opnieuw getekend zijn: het vak vullen dat er nu staat.
          var nu = main.querySelector('[data-doel="' + doel + '"][data-soort="' + soort + '"][data-server="' + drive + '"]:not([data-klein])');
          if (!nu) return;
          if (nieuw) toon(nu, nieuw, false); else nu.textContent = wat + ' niet opgehaald';
        });
      }).catch(function () {});
    });
  }
  // Opslaggrens voor wat ook op de server staat; 'geopend' onthoudt wanneer een foto of opname het laatst getoond werd.
  var geopend = null;
  function ruimOp() {
    var g = geopend || {}, ids = {};
    S.bestanden.forEach(function (b) { ids[b.id] = 1; });
    Object.keys(g).forEach(function (id) { if (!ids[id]) delete g[id]; });
    return O.ruimOp(CONFIG.OPSLAG_MB * 1048576, g).then(function () { return O.zetMeta('geopend', g); }).then(function () { return S.lees(); }).catch(function () {});
  }
  var audioUrl = { id: '', u: '' };   // er staat één opname tegelijk in beeld: de blob-URL van de vorige gaat vrij
  function toon(el, rec, klein) {
    el.textContent = '';
    if (rec.soort === 'opname') {
      if (audioUrl.id !== rec.id) { if (audioUrl.u) URL.revokeObjectURL(audioUrl.u); audioUrl = { id: rec.id, u: URL.createObjectURL(rec.blob) }; }
      el.appendChild(h('audio', { controls: true, preload: 'metadata', src: audioUrl.u }));
    } else {
      // Sleutel 'g' alleen voor de grote blob: een record dat later groot wordt, krijgt zo een nieuwe URL.
      var groot = !klein && rec.blob, b = groot ? rec.blob : (rec.thumb || rec.blob), u = blobUrl(rec.id + (groot ? 'g' : 'k'), b);
      el.appendChild(h('img', { src: u, alt: '' }));
      if (!klein) {
        if (el.getAttribute('data-label')) el.appendChild(h('span.soort', { text: el.getAttribute('data-label') }));
        el.onclick = function () {
          if (rec.blob) { toonGroot(blobUrl(rec.id + 'g', rec.blob)); return; }
          // Alleen het voorbeeld op het toestel: dat meteen tonen (wazig), de grote foto ophalen en erover zetten.
          var img = toonGroot(u, 'grote foto ophalen…');
          haalFoto(rec.doel, rec.soort, rec.bestand, true).then(function (r) {
            if (r && r.blob) { rec = r; if (img.isConnected) { img.src = blobUrl(r.id + 'g', r.blob); zetGrootTekst(''); } }
            else if (img.isConnected) zetGrootTekst('grote foto niet opgehaald (geen verbinding?)');
          });
        };
      }
    }
    if (!klein && (rec.toestand === 'geüpload' || rec.toestand === 'opgehaald')) {
      geopend = geopend || Object.assign({}, meta().geopend || {});
      geopend[rec.id] = Date.now();
      O.zetMeta('geopend', geopend).catch(function () {});
    }
  }
  // De vergrote foto is een eigen stap in de geschiedenis (zelfde adres): Terug sluit ze, zonder hashchange.
  function toonGroot(src, tekst) {
    var g = $('groot'), img = h('img', { src: src, alt: 'Foto groot' });
    g.textContent = ''; g.appendChild(img); g.appendChild(h('span.grootTekst', { text: tekst || '', hidden: !tekst })); g.hidden = false;
    history.pushState({ groot: 1 }, '', location.href);
    return img;
  }
  function zetGrootTekst(t) { var e = $('groot').querySelector('.grootTekst'); if (e) { e.textContent = t; e.hidden = !t; } }
  $('groot').addEventListener('click', function () { if (history.state && history.state.groot) history.back(); else this.hidden = true; });
  window.addEventListener('popstate', function () { if (!(history.state && history.state.groot)) $('groot').hidden = true; });
  function fotoVak(item, soort, label) {
    var drive = item[SOORT_VELD[soort]];
    return h('div.foto', { 'data-doel': item.id, 'data-soort': soort, 'data-label': label, 'data-server': drive || null, role: 'button', 'aria-label': label }, drive ? '' : 'geen ' + label.toLowerCase());
  }

  /* ---------------- Opname (één per herstelling) ---------------- */
  // De lopende opname staat hier, niet in het scherm: een nieuwe tekening mag ze niet zonder STOP-knop laten.
  // { doel, vraagt: true } zolang de microfoon gevraagd wordt; daarna { doel, gebruiker, rec, stream, delen, t0, klok, einde }.
  var opn = null;
  function mmss(ms) { var s = Math.floor(ms / 1000); return ('0' + Math.floor(s / 60)).slice(-2) + ':' + ('0' + s % 60).slice(-2); }
  function geenStroom(stream) { stream.getTracks().forEach(function (t) { t.stop(); }); }
  function neemOp(doel) {
    if (opn) return;
    var kan = typeof MediaRecorder !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
    var type = kan ? N.opnameType(function (t) { return MediaRecorder.isTypeSupported(t); }) : '';
    if (!type) { zetMelding('Dit toestel kan hier niet opnemen. Typ de beschrijving.', 'bad'); render(); return; }
    var vraag = opn = { doel: doel, vraagt: true };
    render();
    // Ruisonderdrukking en automatische versterking: spraak naast draaiende machines (proef b).
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }).then(function (stream) {
      // Intussen gestopt, een ander scherm of de app op de achtergrond: niet opnemen zonder STOP-knop in beeld.
      if (opn !== vraag || route().arg !== doel || document.hidden) { geenStroom(stream); if (opn === vraag) opn = null; herteken(); return; }
      var x = { doel: doel, gebruiker: wieNaam(), stream: stream, delen: [], t0: Date.now() };
      try {
        x.rec = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: CONFIG.OPNAME_BPS });
        x.rec.ondataavailable = function (e) { if (e.data && e.data.size) x.delen.push(e.data); };
        x.rec.onstop = function () { bewaarOpname(x, type); };
        x.rec.start(1000);
      } catch (e) { geenStroom(stream); throw e; }
      x.klok = setInterval(function () { var k = $('opKlok'); if (k) k.textContent = mmss(Date.now() - x.t0); }, 500);
      x.einde = setTimeout(stopOpname, CONFIG.OPNAME_MAX_S * 1000);
      // Scherm wakker houden: een scherm dat na 30 s uitvalt, zou de opname midden in een zin stoppen.
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { if (opn === x) x.slot = l; else l.release(); }, function () {});
      opn = x; render();
    }).catch(function (e) {
      if (opn === vraag) opn = null;
      var n = e && e.name || '';
      zetMelding(n === 'NotAllowedError' || n === 'SecurityError' ? 'Geen toegang tot de microfoon. Sta ze toe in de instellingen van de browser (bij de site of de app). De beschrijving kan je altijd typen.'
        : 'Opnemen lukt niet (' + (n || e && e.message || e) + '). De beschrijving kan je altijd typen.', 'bad');
      herteken();
    });
  }
  // STOP, 2 minuten, een ander scherm of de app naar de achtergrond: de opname komt op schijf (bewaarOpname via onstop).
  function stopOpname() {
    if (opn && opn.vraagt) opn = null;
    else if (opn && opn.rec.state !== 'inactive') opn.rec.stop();
  }
  function bewaarOpname(x, type) {
    clearInterval(x.klok); clearTimeout(x.einde); geenStroom(x.stream);
    if (x.slot) { x.slot.release().catch(function () {}); x.slot = null; }
    var mime = x.rec.mimeType || type, blob = new Blob(x.delen, { type: mime });
    var rec = { id: N.nieuwId(), doel: x.doel, soort: 'opname', mime: mime, blob: blob, toestand: 'te-uploaden', gebruiker: x.gebruiker, ts: Date.now() };
    // Eerst op schijf, pas dan de bevestiging. Een vorige opname die nog niet verzonden is, vervalt.
    (blob.size ? O.zetOpname(rec) : Promise.reject(new Error('de opname is leeg'))).then(function () {
      opn = null; zetMelding('Opname bewaard (' + mmss(Date.now() - x.t0) + '). Ze wordt verzonden en omgezet in tekst.', 'ok');
      return S.gewijzigd(true).then(function () { S.flush(); });
    }, function (e) { opn = null; zetMelding('Opname niet bewaard: ' + (e && e.message || e) + '. Neem ze opnieuw op.', 'bad'); })
      .then(herteken, herteken).then(herlaadAlsKlaar);
  }
  function speelt() { return Array.prototype.some.call(main.querySelectorAll('audio'), function (a) { return !a.paused; }); }

  var TT_WOORD = { wacht: 'nog niet omgezet', grens: 'nog niet omgezet (maandgrens)', mislukt: 'omzetten mislukt' };
  var omzet = {};       // doel → true zolang OPNIEUW OMZETTEN loopt
  // Opnemen (mag), afspelen, toestand van de omzetting en de ruwe tekst. null als er niets te tonen is.
  function opnameEl(it, mag) {
    var lokaal = S.bestanden.some(function (b) { return b.doel === it.id && b.soort === 'opname' && b.toestand === 'te-uploaden'; });
    if (!mag && !lokaal && !it.spraak && !it.transcriptie) return null;
    var box = h('div.paneel', h('div.kop', 'Opname')), hier = opn && opn.doel === it.id;
    if (hier && opn.vraagt) box.appendChild(h('p.uitleg', 'Microfoon vragen…'));
    else if (hier) box.appendChild(h('button.knop.rood', { type: 'button', onclick: stopOpname }, '■ STOP · ', h('span.klok', { id: 'opKlok', text: mmss(Date.now() - opn.t0) }),
      h('small', 'stopt vanzelf na ' + Math.round(CONFIG.OPNAME_MAX_S / 60) + ' minuten')));
    else if (mag && !opn) box.appendChild(h('button.knop.donker', { type: 'button', text: lokaal || it.spraak ? '🎤 OPNIEUW OPNEMEN' : '🎤 OPNEMEN', onclick: function () { neemOp(it.id); } }));
    if (lokaal || it.spraak) box.appendChild(h('div.opname', { 'data-doel': it.id, 'data-soort': 'opname', 'data-server': it.spraak || null }));
    var tt = lokaal ? 'wacht op verzending' : TT_WOORD[it.transcriptieToestand];
    if (tt) box.appendChild(h('p.uitleg', tt));
    if (!lokaal && it.transcriptieToestand === 'mislukt' && L.kanOmzetten(it, gebruiker()).ok && navigator.onLine !== false && instellingen().url)
      box.appendChild(h('button.knop.donker', { type: 'button', text: omzet[it.id] ? 'OMZETTEN…' : 'OPNIEUW OMZETTEN', disabled: !!omzet[it.id], onclick: function () { omzetten(it); } }));
    if (it.transcriptie) box.appendChild(h('details', h('summary', 'ruwe tekst'), h('p.uitleg', { text: it.transcriptie })));
    return box;
  }
  // Online actie 'omzetten': het antwoord komt pas na één poging (spraakdienst en taalmodel), dus dezelfde wachttijd als een upload.
  function omzetten(it) {
    var i = instellingen(), s = S.sessieVan(wieNaam()), id = it.id;
    if (omzet[id] || !s) return;
    omzet[id] = true; herteken();
    N.postJson(i.url, { key: i.key, actie: 'omzetten', gebruiker: wieNaam(), sessie: s.sessie, toestel: i.toestel, doel: id }, 120000).then(function (r) {
      delete omzet[id];
      if (r.ok) zetMelding(r.transcriptieToestand === 'klaar' ? 'Opname omgezet.' : 'Opnieuw gevraagd: ' + (TT_WOORD[r.transcriptieToestand] || 'nog niet omgezet') + '.', 'ok');
      else zetMelding('Niet opnieuw omgezet: ' + (r.detail && /^(bezig|recht|invoer)$/.test(r.error) ? String(r.detail) : N.foutTekst(r.error)), 'bad');
      S.flush(); herteken();
    });
  }

  /* ---------------- Bovenbalk, statusregel, voet ---------------- */
  var melding = null, meldingNieuw = false;      // { tekst, soort } bovenaan het volgende scherm
  function zetMelding(tekst, soort) {
    melding = { tekst: tekst, soort: soort, ts: Date.now() }; var m = $('melding');
    if (m) {
      m.textContent = tekst; m.className = 'melding ' + (soort || ''); m.hidden = false;
      // Een fout na een knop onderaan een lang formulier: de melding staat bovenaan en moet in beeld komen (UX-evaluatie, P1).
      if (soort === 'bad' && main.contains(m)) { var r = m.getBoundingClientRect(), mr = main.getBoundingClientRect(); if (r.top < mr.top || r.bottom > mr.bottom) m.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    }
  }
  // Een melding geldt voor het scherm dat meteen volgt, niet voor een scherm dat iemand later opent.
  function meldingEl() {
    var nu = melding && Date.now() - melding.ts < 3000 && (!melding.hash || melding.hash === location.hash) ? melding : null;
    var m = h('div.melding', { id: 'melding', hidden: !nu, 'aria-live': 'polite' });
    if (nu) { if (!nu.hash) meldingNieuw = true; nu.hash = location.hash; m.textContent = nu.tekst; m.className = 'melding ' + (nu.soort || ''); }
    return m;
  }

  function renderBalk(titel) {
    if (titel) $('titel').textContent = titel;
    var s = server(), fr = $('fresh'), opg = meta().opgehaald || (s && s.opgehaald) || 0;
    fr.textContent = s ? moment(opg) : 'GEEN DATA';
    // Zonder verbinding nooit groen: de gegevens kunnen oud zijn, ook als er niets wacht (UX-evaluatie 14-12-2026, P1).
    var offline = navigator.onLine === false;
    fr.className = !s ? 'none' : (offline || Date.now() - opg > CONFIG.STALE_MINUTES * 60000 ? 'stale' : '');
    var st = S.toestand, w = S.snap.wachtrij.length, tu = S.bestanden.filter(function (b) { return b.toestand === 'te-uploaden'; }), gw = aantalGeweigerd();
    var op = tu.filter(function (b) { return b.soort === 'opname'; }).length, f = tu.length - op;
    var wachtOp = S.wachtOpAanmelden(), delen = [];
    if (w) delen.push(w + (w === 1 ? ' wacht' : ' wachten'));
    var lw = S.snap.wachtrij.filter(function (e) { return e.soort === 'gelanceerd'; }).length, bw = (meta().beoordelingen || []).length;
    if (lw) delen.unshift(lw === 1 ? 'LANCERING WACHT OP VERBINDING' : lw + ' LANCERINGEN WACHTEN OP VERBINDING');
    if (bw) delen.push(bw + (bw === 1 ? ' beoordeling wacht' : ' beoordelingen wachten'));
    if (f) delen.push(f + (f === 1 ? ' foto' : " foto's"));
    if (op) delen.push(op + (op === 1 ? ' opname' : ' opnames'));
    if (gw) delen.push(gw + ' geweigerd');
    if (wachtOp.length) delen.push('wacht op aanmelden van ' + wachtOp.join(', '));
    var tekst, slecht = false;
    if (st.opslagFout) { tekst = 'Opslag op het toestel werkt niet'; slecht = true; }
    else if (st.fout) { tekst = st.fout + (delen.length ? ' · ' + delen.join(' · ') : ''); slecht = true; }
    else if (st.bezig === 'bestand') tekst = 'Bestand ' + st.upNr + ' van ' + st.upTot + ' verzenden…';
    else if (st.bezig) tekst = (st.bezig === 'verzenden' ? 'Verzenden…' : 'Ophalen…') + (delen.length ? ' · ' + delen.join(' · ') : '');
    else if (gw || wachtOp.length) { tekst = delen.join(' · ') + (gw ? ': zie ⚙' : ''); slecht = true; }
    else if (offline) { tekst = 'Geen verbinding' + (delen.length ? ' · ' + delen.join(' · ') : '') + (s ? ' · bijgewerkt ' + moment(opg) : ''); slecht = true; }
    else tekst = (delen.length ? delen.join(' · ') : 'Alles verzonden') + (s ? ' · bijgewerkt ' + moment(opg) : '');
    if (swReg && swReg.waiting) tekst = 'Nieuwe versie: ⚙ > Bijwerken · ' + tekst;
    $('net').textContent = tekst; $('net').classList.toggle('bad', slecht || lw > 0);
    $('versie').textContent = 'v' + CONFIG.APP_VERSION;
    var g = gebruiker();
    $('bWie').textContent = g ? g.naam + (g.gedeeld && tabletIni() ? ' (' + tabletIni() + ')' : '') : 'Aanmelden';
  }
  $('bStart').addEventListener('click', function () { ga('start'); });
  $('bWie').addEventListener('click', function () { ga('aanmelden'); });
  $('gear').addEventListener('click', function () { ga('instellingen'); });
  function aantalGeweigerd() { return S.snap.geweigerd.length + S.bestanden.filter(function (b) { return b.toestand === 'geweigerd'; }).length + (meta().beoordelingenGeweigerd || []).length; }
  $('net').addEventListener('click', function () { if (aantalGeweigerd() || S.toestand.fout) ga('instellingen'); else S.flush(); });

  /* ---------------- Gedeelde tablet: initialen 5 min onthouden, daarna terug naar de gedeelde gebruiker ---------------- */
  var actief = Date.now(), ini = { waarde: '', tot: 0 };
  function tabletIni() { return ini.tot > Date.now() ? ini.waarde : ''; }
  ['pointerdown', 'keydown'].forEach(function (t) { document.addEventListener(t, function () { actief = Date.now(); if (ini.waarde && ini.tot > Date.now()) ini.tot = actief + CONFIG.INITIALEN_MINUTEN * 60000; }, true); });
  setInterval(function () {
    if (Date.now() - actief < CONFIG.INITIALEN_MINUTEN * 60000) return;
    var g = gebruiker(), ss = sessies();
    if (g && g.gedeeld) return;
    var gedeeld = Object.keys(ss).filter(function (n) { return ss[n].sessie && ss[n].gebruiker.gedeeld; })[0];
    if (!gedeeld || gedeeld === wieNaam() || terugvallen) return;
    // Eerst een openstaande bewerking bewaren als de huidige gebruiker, pas dan wisselen.
    var v = verlaat; verlaat = null; terugvallen = true;
    (v ? v() : Promise.resolve()).catch(function () {}).then(function () { wisOntwerpen(); return O.zetMeta('huidig', gedeeld); })
      .then(function () { return S.gewijzigd(true); }).then(function () { ga('start', true); }, function () {})
      .then(function () { terugvallen = false; });
  }, 30000);
  var terugvallen = false;

  /* ---------------- Router ---------------- */
  var verlaat = null, naAanmelden = '';
  function route() {
    var r = (location.hash || '#start').slice(1), i = r.indexOf('='), naam = i < 0 ? r : r.slice(0, i), arg = i < 0 ? '' : decodeURIComponent(r.slice(i + 1));
    return { naam: naam || 'start', arg: arg };
  }
  function render() {
    cacheAlle = null; cacheB = null; cacheV = null;
    var r = route();
    $('dlg').hidden = r.naam !== 'instellingen';
    if (r.naam !== 'instellingen') vulInstellingen.open = false;
    if (r.naam === 'instellingen') { vulInstellingen(); renderBalk('Instellingen'); return; }
    // Geopend via een QR-code zonder aanmelding: na het aanmelden naar dat doel.
    if (!gebruiker() && r.naam !== 'aanmelden') { if (r.naam !== 'start') naAanmelden = location.hash.slice(1); ga('aanmelden', true); return; }
    // De module Productdata openen leest ze opnieuw (na de tekening: Sync meldt 'bezig' en tekent dan zelf).
    var inB = !!MODULE_B[r.naam];
    if (inB && !render.inB) setTimeout(haalPd, 0);
    render.inB = inB;
    var scroll = main.scrollTop, zelfde = render.laatst === location.hash;
    render.laatst = location.hash;
    var scherm = SCHERMEN[r.naam] || SCHERMEN.start;
    main.textContent = ''; ververs = null;
    var titel = scherm(r.arg) || 'Techniek';
    renderBalk(titel);
    vulFotos(main);
    zekerNa();
    // Een nieuwe melding staat bovenaan: ook na een knop onderaan het scherm moet ze in beeld komen.
    if (zelfde && !meldingNieuw) main.scrollTop = scroll; else main.scrollTop = 0;
    meldingNieuw = false;
  }
  // Op de achtergrond (sync) niet opnieuw tekenen terwijl iemand in een veld zit: de invoer zou verspringen.
  // Ook niet tijdens een handeling: die tekent zelf daarna, en een tussentijdse tekening zou van het formulier weg vervangen
  // (melden is dan niet meer toegelaten), zodat terugNaar() het vorige adres kwijt is.
  // Ook niet tijdens een opname of terwijl een opname speelt: die zouden weggeveegd worden.
  var ververs = null;   // een scherm dat zichzelf kan bijwerken terwijl iemand in een veld zit (zoeken in productdata)
  function herteken() { var a = document.activeElement; if (doeBezig || opn || speelt() || (a && main.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) { renderBalk(); if (ververs && !doeBezig) ververs(); return; } render(); }
  window.addEventListener('online', herteken);
  window.addEventListener('offline', herteken);
  // Wat iemand in een formulier invult, overleeft een nieuwe tekening van het scherm.
  var ontwerpen = {};
  var blijft = {};      // sleutels van ontwerpen die niet bewaard konden worden: die blijven tot een bewaring lukt
  function ontwerp(sleutel, maak) { return ontwerpen[sleutel] || (ontwerpen[sleutel] = maak()); }
  // Een ontwerp hoort bij één bezoek aan een scherm: anders zou een oud ontwerp later een nieuwere wijziging overschrijven.
  function wisOntwerpen() { var o = ontwerpen; ontwerpen = {}; Object.keys(blijft).forEach(function (k) { if (o[k]) ontwerpen[k] = o[k]; }); }
  window.addEventListener('hashchange', function () {
    stopOpname();
    var v = verlaat; verlaat = null;
    function verder() { wisOntwerpen(); render(); }
    if (v) v().then(verder, verder); else verder();
  });
  // Android sluit een PWA in de achtergrond soms af: wat in een concept getypt is, dan al op schijf zetten.
  // Een lopende opname stopt dan ook: zo staat ze op schijf voor Android de app eventueel afsluit. De vraag om de microfoon
  // niet: een dialoog van het toestel kan de pagina even verbergen.
  document.addEventListener('visibilitychange', function () { if (!document.hidden) return; if (opn && !opn.vraagt) stopOpname(); if (verlaat) verlaat().catch(function () {}); });

  /* ---------------- Schermen ---------------- */
  var SCHERMEN = {};

  /* Aanmelden: naam kiezen, pincode. Offline wisselen kan met de lokale controlewaarde, behalve voor Beheer. */
  var aanmeldNaam = '';
  SCHERMEN.aanmelden = function () {
    var lijst = meta().gebruikers || [], ss = sessies();
    var namen = lijst.map(function (g) { return g.naam; });
    Object.keys(ss).forEach(function (n) { if (namen.indexOf(n) < 0) namen.push(n); });
    main.appendChild(meldingEl());
    var i = instellingen();
    if (!i.url || !i.key) main.appendChild(h('div.melding.warn', { text: 'Dit toestel is nog niet ingesteld. Open ⚙ en vul sleutel en adres in.' }));
    main.appendChild(h('div.kop', 'Wie ben je?'));
    if (!namen.length) main.appendChild(h('p.uitleg', 'De lijst met namen komt van de server. Ze verschijnt zodra er verbinding is.'));
    main.appendChild(h('div.rooster.twee', namen.map(function (n) {
      return h('button.keuze' + (n === aanmeldNaam ? '.aan' : ''), { type: 'button', text: n, onclick: function () { aanmeldNaam = n; render(); setTimeout(function () { var p = $('pin'); if (p) p.focus(); }, 0); } });
    })));
    if (aanmeldNaam) {
      var pin = h('input', { type: 'password', id: 'pin', inputmode: 'numeric', autocomplete: 'off', maxlength: 6, pattern: '[0-9]*', 'aria-label': 'Pincode' });
      var knop = h('button.knop.geel', { type: 'submit', text: 'AANMELDEN ALS ' + aanmeldNaam });
      main.appendChild(h('form', { onsubmit: function (e) { e.preventDefault(); meldAan(aanmeldNaam, pin.value, knop); } },
        h('div.veld', h('label', { for: 'pin', text: 'Pincode van ' + aanmeldNaam }), pin), knop));
    }
    if (gebruiker()) main.appendChild(h('button.knop.donker', { type: 'button', text: 'Terug als ' + gebruiker().naam, onclick: function () { ga('start'); } }));
    laadGebruikers();
    return 'Aanmelden';
  };
  var gebruikersGeladen = false;
  function laadGebruikers() {
    var i = instellingen();
    if (gebruikersGeladen || !i.url || !i.key) return;
    gebruikersGeladen = true;
    N.postJson(i.url, { key: i.key, actie: 'gebruikers' }).then(function (r) {
      if (r.ok) return O.zetMeta('gebruikers', r.gebruikers).then(function () { return S.gewijzigd(true); }).then(function () { if (route().naam === 'aanmelden') herteken(); });
      gebruikersGeladen = false;
      if (r.error !== 'netwerk') zetMelding(N.foutTekst(r.error), 'bad');
    });
  }
  function meldAan(naam, pin, knop) {
    if (!/^\d{4,6}$/.test(pin)) { zetMelding('De pincode heeft 4 tot 6 cijfers.', 'bad'); return; }
    var i = instellingen();
    knop.disabled = true; knop.textContent = 'Aanmelden…';
    N.postJson(i.url, { key: i.key, actie: 'aanmelden', naam: naam, pin: pin, toestel: i.toestel, soort: 'app' }).then(function (r) {
      var ss = sessies();
      if (r.ok) {
        var zout = N.willekeurig(16), beheer = L.isBeheer(r.gebruiker);
        // pinKdf (PBKDF2) en niet meer 'controle' (één SHA-256): een oude waarde telt zo als afwezig, niet als foute pincode.
        return (beheer ? Promise.resolve('') : N.pinControle(zout, pin)).then(function (c) {
          ss[naam] = { sessie: r.sessie, gebruiker: r.gebruiker, zout: zout, pinKdf: c };
          return O.zetMeta('sessies', ss);
        }).then(function () { return klaar(naam); });
      }
      if (r.error === 'netwerk') {
        // Alleen bij geen verbinding: lokaal controleren (nooit na een weigering door de server, nooit voor Beheer).
        var s = ss[naam];
        if (!s || !s.sessie || !s.pinKdf) { zetMelding('Geen verbinding. Aanmelden vraagt verbinding de eerste keer, en altijd voor Beheer.', 'bad'); return; }
        return N.pinControle(s.zout, pin).then(function (c) { if (c === s.pinKdf) return klaar(naam); zetMelding('Verkeerde pincode.', 'bad'); });
      }
      // Zonder pincode op de server telt er niets af: dan geen "Nog 0 pogingen", maar wat er te doen is.
      if (r.error === 'pin') zetMelding(Number(r.detail) > 0 ? 'Verkeerde pincode. Nog ' + r.detail + ' pogingen.' : 'Verkeerde pincode, of ' + naam + ' heeft nog geen pincode: vraag de beheerder.', 'bad');
      else if (r.error === 'geblokkeerd') zetMelding('Te veel foute pincodes. Geblokkeerd tot ' + uur(Number(r.detail)) + '.', 'bad');
      // Aanmelden probeert niet vanzelf opnieuw: geen "nieuwe poging volgt" beloven.
      else zetMelding(N.foutTekst(r.error).replace(/nieuwe poging volgt$/, 'probeer opnieuw') + '.', 'bad');
    }).catch(function () { zetMelding('Aanmelden mislukt op het toestel.', 'bad'); }).then(function () { knop.disabled = false; knop.textContent = 'AANMELDEN ALS ' + naam; });
  }
  function klaar(naam) {
    aanmeldNaam = ''; melding = null;
    var doel = naAanmelden || 'start'; naAanmelden = '';
    return O.zetMeta('huidig', naam).then(function () { return S.gewijzigd(true); }).then(function () { S.flush(); terugNaar(doel); });
  }

  /* Rode balken op Start: lanceringen die op verbinding wachten, en wat zonder verbinding gedaan werd en niet doorging. */
  function wachtBanners() {
    var u = [], lw = alle().filter(function (it) { return it.lanceringWacht; });
    lw.forEach(function (it) {
      u.push(h('button.blokbalk.klein', { type: 'button', text: 'Lancering wacht op verbinding: ' + (it.lijn || '') + (it.machine ? ' · ' + it.machine : '') + (it.blokkerend === true ? ' · BLOKKEREND' : ''), onclick: function () { ga('c=' + it.id); } }));
    });
    S.snap.geweigerd.filter(function (e) { return e.soort === 'gelanceerd'; }).forEach(function (e) {
      // Tot ze in ⚙ gewist worden: ook als het concept intussen geannuleerd of verwijderd is.
      var it = vind(e.doel);
      if (it && it.lanceringWacht) return;   // opnieuw in de wachtrij gezet
      u.push(h('button.blokbalk.klein', { type: 'button', text: 'Lancering ging niet door: ' + e.reden, onclick: function () { ga(it ? (it.toestand === T.CONCEPT ? 'c=' + it.id : 'h=' + (it.nummer || it.id)) : 'instellingen'); } }));
    });
    (meta().beoordelingenGeweigerd || []).filter(function (b) { return b.gebruiker === wieNaam(); }).forEach(function (b) {
      u.push(h('button.blokbalk.klein', { type: 'button', text: 'Beoordeling ging niet door: ' + (b.product || 'voorstel') + ' (' + b.besluit + ')', onclick: function () { ga('v=' + b.id); } }));
    });
    return u;
  }

  /* Start: het hoofdmenu, met de blokken Herstellingen en Bestellingen. */
  /* Start. Op een smal scherm (gsm, beslist door LVH 10-12-2026): een menu met drie blokken, elk naar zijn module, met de
     tellers als korte regel; de rode balken (blokkerend, wachtrij, wat niet doorging) blijven bovenaan. Op een breed scherm
     (pc): alles op één scherm, zoals voorheen. */
  var SMAL = '(max-width: 899px)';
  function smal() { return !!(window.matchMedia && window.matchMedia(SMAL).matches); }
  try { window.matchMedia(SMAL).addEventListener('change', function () { if (route().naam === 'start') render(); }); } catch (e) {}
  function tegelMaker(lijst) {
    return function (n, naam, hash, fel) { lijst.push(h('button.tegel' + (n ? (fel ? '.let' : '') : '.nul'), { type: 'button', onclick: function () { ga(hash); } }, h('span.getal', String(n)), h('span.naam', naam))); };
  }
  function blokBalk(t) {
    return t.blokkerend > 0 ? h('button.blokbalk', { type: 'button', text: 'Blokkerend: ' + t.blokkerend, onclick: function () { filter = { tekst: '', toestand: 'lopend', lijn: '', urgentie: '', blok: 'ja', periode: '' }; ga('overzicht'); } }) : null;
  }
  function fotoKnop(g) {
    return L.heeftRecht(g, 'Aanmaken') ? h('button.knop', { type: 'button', id: 'bFoto', disabled: fotoBezig, onclick: function () { neemFoto({ id: N.nieuwId(), soort: 'foto1', nieuw: true }); } }, '+ HERSTELLING', h('small', 'begint met een foto')) : null;
  }
  function herstelDeel(g, t) {
    var aw = L.heeftRecht(g, 'Lanceren') ? afdrukWaarschuwing() : '';
    if (aw) main.appendChild(h('div.melding.warn', { text: aw }));
    var tegels = [], tegel = tegelMaker(tegels);
    if (L.heeftRecht(g, 'Aanmaken') || L.heeftRecht(g, 'Lanceren')) tegel(t.concepten, 'Concepten', 'concepten', true);
    tegel(t.open, 'Open', 'lijst=open');
    if (L.heeftRecht(g, 'Goedkeuren')) tegel(t.teControleren, 'Te controleren', 'lijst=controle', true);
    tegel(t.wachtOpVrijgave, 'Wacht op lijnvrijgave', 'lijst=vrijgave', L.heeftRecht(g, 'Vrijgeven'));
    tegel(t.opvolgingVervalt, 'Opvolging vervalt', 'lijst=opvolging', true);
    main.appendChild(h('div.tegels', tegels));
    main.appendChild(h('button.knop', { type: 'button', text: 'OVERZICHT', onclick: function () { ga('overzicht'); } }));
  }
  // Bestellingen: voor elke aangemelde gebruiker (NDV leest alleen); + BESTELLING alleen met het recht.
  function bestelDeel(g) {
    var bt = L.bestelTegels(alleBestellingen(), g), tegels = [], tegel = tegelMaker(tegels);
    if (L.heeftRecht(g, 'Bestelling aanvragen')) main.appendChild(h('button.knop.geel', { type: 'button', text: '+ BESTELLING', onclick: function () { ga('nb=' + N.nieuwId() + '.'); } }));
    if (L.heeftRecht(g, 'Bestellen')) tegel(bt.teBestellen, 'Aangevraagd · te bestellen', 'bestellingen=aangevraagd', true);
    else tegel(bt.aangevraagd, 'Aangevraagd', 'bestellingen=aangevraagd');
    tegel(bt.besteld, 'Besteld', 'bestellingen=besteld');
    main.appendChild(h('div.tegels', tegels));
  }
  function teBeoordelenTegel(g) {
    if (!L.heeftRecht(g, 'Reviewen')) return null;
    var tegels = []; tegelMaker(tegels)((server() || {}).teBeoordelen || 0, 'Te beoordelen', 'beoordelen', true);
    return h('div.tegels', tegels);
  }
  function verversKnop() { return h('button.knop.donker', { type: 'button', text: 'Ververs', onclick: function () { S.flush(); } }); }
  function menuBlok(titel, regels, badge, hash, id) {
    return h('button.menublok', { type: 'button', id: id, onclick: function () { ga(hash); } },
      h('span.titel', titel, badge ? h('span.badge', { text: badge }) : null),
      h('span.sub', { text: regels.filter(Boolean).join(' · ') || ' ' }));
  }
  function aantal(n, een, meer) { return n + ' ' + (n === 1 ? een : meer); }

  SCHERMEN.start = function () {
    var g = gebruiker(), t = L.tegels(alle(), g, Date.now());
    main.appendChild(meldingEl());
    // + HERSTELLING (beslist door LVH 10-12-2026, was + FOTO) staat bovenaan, ook op de gsm boven de drie blokken.
    voegToe(main, fotoKnop(g));
    voegToe(main, blokBalk(t));
    wachtBanners().forEach(function (b) { main.appendChild(b); });
    if (smal()) {
      var mag = L.heeftRecht(g, 'Aanmaken') || L.heeftRecht(g, 'Lanceren'), bt = L.bestelTegels(alleBestellingen(), g), tb = (server() || {}).teBeoordelen || 0;
      var lw = alle().filter(function (it) { return it.lanceringWacht; }).length;
      main.appendChild(menuBlok('Herstellingen', [
        mag ? aantal(t.concepten, 'concept', 'concepten') : '', aantal(t.open, 'open', 'open'),
        L.heeftRecht(g, 'Goedkeuren') && t.teControleren ? t.teControleren + ' te controleren' : '',
        t.wachtOpVrijgave ? t.wachtOpVrijgave + ' wacht op lijnvrijgave' : '', t.opvolgingVervalt ? aantal(t.opvolgingVervalt, 'opvolging vervalt', 'opvolgingen vervallen') : ''
      ], lw ? lw + ' wacht' : '', 'herstellingen', 'mHerstel'));
      main.appendChild(menuBlok('Productdata', ['Zoek klant of product', L.heeftRecht(g, 'Reviewen') ? tb + ' te beoordelen' : ''],
        L.heeftRecht(g, 'Reviewen') && tb ? String(tb) : '', 'producten', 'mProduct'));
      main.appendChild(menuBlok('Bestellingen', [aantal(bt.aangevraagd, 'aangevraagd', 'aangevraagd'), bt.besteld + ' besteld'],
        L.heeftRecht(g, 'Bestellen') && bt.teBestellen ? String(bt.teBestellen) : '', 'bestellingen', 'mBestel'));
      main.appendChild(verversKnop());
      return 'Start';
    }
    main.appendChild(h('div.kop', 'Herstellingen'));
    herstelDeel(g, t);
    main.appendChild(h('div.kop', 'Bestellingen'));
    bestelDeel(g);
    // Productdata: het zoekveld opent het zoekscherm; Te beoordelen alleen met Reviewen (getal uit sync).
    main.appendChild(h('div.kop', 'Productdata'));
    main.appendChild(h('button.zoekveld', { type: 'button', text: 'Zoek klant of product', onclick: function () { pFocus = true; ga('producten'); } }));
    voegToe(main, teBeoordelenTegel(g));
    main.appendChild(verversKnop());
    return 'Start';
  };
  /* De modules van het menu op de gsm (op de pc staat dit allemaal op Start). */
  SCHERMEN.herstellingen = function () {
    var g = gebruiker(), t = L.tegels(alle(), g, Date.now());
    main.appendChild(meldingEl());
    voegToe(main, fotoKnop(g));
    voegToe(main, blokBalk(t));
    herstelDeel(g, t);
    return 'Herstellingen';
  };

  /* Lijsten */
  function rij(it, opts) {
    opts = opts || {};
    var badge = h('span.lijn' + (it.blokkerend === true ? '.blok' : it.lijn ? '' : '.geen') + (L.lijnenVan(it.lijn).length > 1 ? '.meer' : ''), { text: it.lijn || 'geen lijn' });
    // Elk stuk in een eigen span: losse tekst zou samenvloeien en de tussenruimte verliezen.
    var metaEl = h('span.meta');
    [it.nummer ? h('b', it.nummer) : (it.toestand === T.CONCEPT ? 'concept' : ''),
      it.toestand !== T.CONCEPT && !opts.toestand ? it.toestand : null,
      it.blokkerend === true ? h('span.label.rood', 'BLOKKEREND') : it.urgentie === 'Dringend' ? h('span.label.oranje', 'Dringend') : it.urgentie === 'Nice-to-have' ? 'nice-to-have' : null,
      it.opvolgingVan ? 'opvolging · tegen ' + datum(it.einddatum) : null,
      it.toegewezen ? '→ ' + it.toegewezen : null,
      L.ouderdom(it, Date.now()) + ' d',
      it.lanceringWacht ? h('span.label.rood', 'lancering wacht op verbinding') : it.wacht ? h('span.label', 'wacht op verzending') : null,
      opts.extra || null].forEach(function (x) { if (x) metaEl.appendChild(x instanceof Node ? x : h('span', { text: x })); });
    var wat = it.machine ? it.machine + ' – ' + (it.beschrijving || '') : (it.beschrijving || '(nog geen beschrijving)');
    return h('button.rij' + (opts.grijs ? '.grijs' : ''), { type: 'button', onclick: function () { ga(it.toestand === T.CONCEPT ? 'c=' + it.id : 'h=' + (it.nummer || it.id)); } },
      badge, h('span.wat', { text: wat }), metaEl);
  }
  function lijstEl(items, opts) {
    if (!items.length) return h('div.leeg', { text: (opts && opts.leeg) || 'Niets.' });
    return h('div', items.map(function (it) { return rij(it, opts && opts.rij ? opts.rij(it) : opts); }));
  }

  SCHERMEN.concepten = function () {
    var c = alle().filter(function (it) { return it.toestand === T.CONCEPT; });
    var opv = c.filter(function (it) { return it.opvolgingVan; }).sort(function (a, b) { return String(a.einddatum).localeCompare(String(b.einddatum)); });
    var gew = c.filter(function (it) { return !it.opvolgingVan; }).sort(L.vergelijk);
    main.appendChild(meldingEl());
    if (opv.length) { main.appendChild(h('div.kop', 'Opvolgingen', h('span.n', String(opv.length)))); main.appendChild(lijstEl(opv)); }
    main.appendChild(h('div.kop', 'Concepten', h('span.n', String(gew.length))));
    main.appendChild(lijstEl(gew, { leeg: 'Geen concepten.' }));
    return 'Concepten';
  };

  var LIJSTEN = {
    open: { titel: 'Open', f: function (it) { return it.toestand === T.OPEN; } },
    controle: { titel: 'Te controleren', f: function (it) { return it.toestand === T.GEMELD && !(it.vrijgaveNodig === true && !it.vrijgegevenDoor); } },
    vrijgave: { titel: 'Wacht op lijnvrijgave', f: function (it) { return it.toestand === T.GEMELD && it.vrijgaveNodig === true && !it.vrijgegevenDoor; } },
    opvolging: { titel: 'Opvolging vervalt', f: function (it) { return it.opvolgingVan && !L.isAfgesloten(it) && it.einddatum && it.einddatum <= L.datumBrussel(Date.now() + 7 * 86400000); } }
  };
  SCHERMEN.lijst = function (soort) {
    var def = LIJSTEN[soort] || LIJSTEN.open, g = gebruiker();
    var items = alle().filter(def.f).sort(L.vergelijk);
    main.appendChild(meldingEl());
    main.appendChild(h('div.kop', def.titel, h('span.n', String(items.length))));
    main.appendChild(lijstEl(items, {
      leeg: 'Niets ' + def.titel.toLowerCase() + '.', toestand: true,
      rij: function (it) {
        if (soort === 'controle' && L.kan('goedgekeurd', it, g).code === 'vierogen') return { grijs: true, toestand: true, extra: h('span.label', 'door jou gemeld') };
        if (soort === 'controle' || soort === 'vrijgave') return { toestand: true, extra: 'gemeld door ' + it.gemeldDoor };
        return { toestand: soort !== 'opvolging' };
      }
    }));
    return def.titel;
  };

  /* Overzicht: zoeken en filteren; blokkerend bovenaan, dan de opvolgingen; ouderdom in dagen.
     De periode (aangemaakt in de laatste n dagen) geldt niet voor die twee blokken: die mogen nooit verdwijnen. */
  var filter = { tekst: '', toestand: 'lopend', lijn: '', urgentie: '', blok: '', periode: '' };
  function opvolgingTeZien(it) { return it.opvolgingVan && !L.isAfgesloten(it) && (it.toestand === T.CONCEPT || LIJSTEN.opvolging.f(it)); }
  SCHERMEN.overzicht = function () {
    var box = h('div');
    function kies(id, label, waarde, opties) {
      return h('div.veld', h('label', { for: id, text: label }), h('select', { id: id, onchange: function () { filter[waarde] = this.value; teken(); } },
        opties.map(function (o) { return h('option', { value: o[0], text: o[1], selected: filter[waarde] === o[0] }); })));
    }
    var zoek = h('input', { type: 'text', id: 'fZoek', value: filter.tekst, placeholder: 'nummer, lijn, machine, tekst', enterkeyhint: 'search', autocomplete: 'off', oninput: function () { filter.tekst = this.value; teken(); } });
    main.appendChild(h('div.veld', h('label', { for: 'fZoek', text: 'Zoeken' }), zoek));
    main.appendChild(h('div.rooster.twee',
      kies('fToestand', 'Toestand', 'toestand', [['lopend', 'Niet afgesloten'], ['', 'Alles']].concat([T.CONCEPT, T.OPEN, T.GEMELD, T.GOEDGEKEURD, T.GOEDGEKEURD_TIJDELIJK, T.GEANNULEERD].map(function (t) { return [t, t]; }))),
      kies('fLijn', 'Lijn', 'lijn', [['', 'Alle lijnen']].concat(lijnNamen().map(function (l) { return [l, l]; }))),
      kies('fUrg', 'Urgentie', 'urgentie', [['', 'Alle']].concat(L.URGENTIES.map(function (u) { return [u, u]; }))),
      kies('fBlok', 'Blokkerend', 'blok', [['', 'Alle'], ['ja', 'Blokkerend'], ['nee', 'Niet blokkerend']]),
      kies('fPer', 'Aangemaakt', 'periode', [['', 'Altijd'], ['7', 'Laatste 7 d'], ['30', 'Laatste 30 d'], ['90', 'Laatste 90 d']])));
    main.appendChild(box);
    function teken() {
      var items = L.zoek(alle(), filter.tekst).filter(function (it) {
        if (filter.toestand === 'lopend' ? L.isAfgesloten(it) : filter.toestand && it.toestand !== filter.toestand) return false;
        if (filter.lijn && !L.heeftLijn(it, filter.lijn)) return false;   // meerdere lijnen: telt mee op elke lijn
        if (filter.urgentie && it.urgentie !== filter.urgentie) return false;
        if (filter.blok && (it.blokkerend === true) !== (filter.blok === 'ja')) return false;
        return true;
      }).sort(L.vergelijk);
      var blok = items.filter(function (it) { return it.blokkerend === true && !L.isAfgesloten(it); });
      var opv = items.filter(function (it) { return blok.indexOf(it) < 0 && opvolgingTeZien(it); })
        .sort(function (a, b) { return String(a.einddatum).localeCompare(String(b.einddatum)); });
      var vanaf = filter.periode ? Date.now() - Number(filter.periode) * 86400000 : 0;
      var rest = items.filter(function (it) { return blok.indexOf(it) < 0 && opv.indexOf(it) < 0 && (it.aangemaaktOp || 0) >= vanaf; });
      box.textContent = '';
      if (blok.length) { box.appendChild(h('div.kop', h('span.label.rood', 'Blokkerend'), h('span.n', String(blok.length)))); box.appendChild(lijstEl(blok)); }
      if (opv.length) { box.appendChild(h('div.kop', h('span.label.oranje', 'Opvolgingen'), h('span.n', String(opv.length)))); box.appendChild(lijstEl(opv)); }
      box.appendChild(h('div.kop', blok.length || opv.length ? 'De rest' : 'Gevonden', h('span.n', String(rest.length))));
      box.appendChild(lijstEl(rest, { leeg: 'Niets gevonden.' }));
    }
    teken();
    return 'Overzicht';
  };

  /* Nieuw en concept bewerken: hetzelfde formulier. Verlaten zonder BEWAAR bewaart wat er al is. */
  var VELDEN_C = ['lijn', 'machine', 'urgentie', 'blokkerend', 'beschrijving', 'einddatum'];
  // Keuzelijst (LVH 14-12-2026, plaats besparen). Tot 0.5.0 stond er bovenaan ook een rij met de laatst gebruikte lijnen,
  // waardoor een lijn twee keer te zien was. Een nieuw concept start nog altijd op de laatst gebruikte lijn (onthoudLijn).
  // Sinds 0.6.0 (LVH 16-12-2026): meerdere lijnen aanvinken voor één herstelling. Een uitklapvak met een vinkje per lijn
  // (een gewone <select multiple> is op de pc een lijst met Ctrl-klik en op de gsm per toestel anders). "Overige" staat alleen:
  // wie het aanvinkt, wist de andere lijnen, en omgekeerd. Het vak blijft open tot Klaar of een tik op de kop.
  // Een lijn die niet (meer) in de lijst staat, blijft als keuze staan: anders zou ze ongemerkt wegvallen.
  var lijnId = 0, lijnOpen = '';
  function lijnKeuze(huidig, opKies, sleutel) {
    var gekozen = L.lijnenVan(huidig), namen = lijnNamen().slice(), id = 'lijnKeuze' + (++lijnId);
    gekozen.slice().reverse().forEach(function (l) { if (namen.indexOf(l) < 0) namen.unshift(l); });
    var tekst = L.lijnTekst(gekozen, namen);
    function zetLijnen(a) { opKies(L.lijnTekst(a, namen)); }
    var vak = h('details.lijnkeuze', { id: id, open: !!sleutel && lijnOpen === sleutel, ontoggle: function () { if (sleutel) lijnOpen = this.open ? sleutel : (lijnOpen === sleutel ? '' : lijnOpen); } },
      h('summary', h('span' + (tekst ? '' : '.leeg'), { text: tekst || '— kies een lijn —' })),
      h('div.vinken', namen.map(function (l) {
        var aan = gekozen.indexOf(l) >= 0;
        return h('label.vink' + (aan ? '.aan' : ''), h('input', { type: 'checkbox', checked: aan, onchange: function () {
          var a = gekozen.slice();
          if (this.checked) a = l === L.OVERIGE ? [l] : a.filter(function (x) { return x !== L.OVERIGE; }).concat([l]);
          else a = a.filter(function (x) { return x !== l; });
          zetLijnen(a);
        } }), h('span', { text: l }));
      })),
      h('div.vinkvoet', h('span.uitleg', { text: gekozen.length > 1 ? gekozen.length + ' lijnen: één herstelling voor alle' : 'Meerdere lijnen kan: vink ze aan.' }),
        h('button.knop.klein', { type: 'button', text: 'Klaar', onclick: function () { lijnOpen = ''; document.getElementById(id).open = false; } })));
    return h('div.veld', h('span.lbl', { text: gekozen.length > 1 ? 'Lijnen' : 'Lijn' }), vak);
  }
  function urgentieKeuze(huidig, blokkerend, opKies) {
    return h('div.veld', h('span.lbl', 'Urgentie'), h('div.rooster.drie', L.URGENTIES.map(function (u) {
      return h('button.keuze' + (u === huidig ? '.aan' : ''), { type: 'button', text: u, disabled: blokkerend && u !== 'Dringend', onclick: function () { opKies(u); } });
    })), blokkerend ? h('p.uitleg', 'Blokkerend is altijd Dringend.') : null);
  }
  // Onthoudt één lijn, ook na een keuze met meerdere: een nieuw concept start nooit per ongeluk op meerdere lijnen.
  function onthoudLijn(v) { var l = L.lijnenVan(v)[0]; if (!l) return; inst.recent = [l].concat((inst.recent || []).filter(function (x) { return x !== l; })).slice(0, 4); bewaarInst(); }

  function conceptScherm(id, nieuw) {
    var it = vind(id), g = gebruiker();
    if (!it) { main.appendChild(h('div.leeg', 'Dit concept bestaat niet (meer).')); return 'Concept'; }
    if (it.toestand !== T.CONCEPT) {
      // Antwoord van LANCEER verloren, maar de sync toont het nummer: niet "tik opnieuw op LANCEER" laten staan op het detail.
      if (it.nummer && melding && /^Nog geen bevestiging/.test(melding.tekst)) zetMelding('Gelanceerd als ' + it.nummer + '.', 'ok');
      ga('h=' + (it.nummer || it.id), true); return;
    }
    var mag = L.kan('gewijzigd', it, g).ok;
    // Het ontwerp bevat alleen de velden die de gebruiker zelf veranderde; de rest toont de huidige waarde. Zo
    // verstuurt BEWAAR geen oude waarden die een wijziging van een ander toestel zouden overschrijven.
    var d = ontwerp('c' + it.id, function () { return {}; });
    function w(f) { return d.hasOwnProperty(f) ? d[f] : f === 'blokkerend' ? it.blokkerend === true : (it[f] === undefined || it[f] === null ? '' : it[f]); }
    function zet(f, v) { d[f] = v; }
    var sleutel = 'c' + it.id;
    function bewaar(zonderSessie) {
      var u = {};
      VELDEN_C.forEach(function (f) { if (d.hasOwnProperty(f) && (f !== 'einddatum' || it.opvolgingVan)) u[f] = d[f]; });
      if (!mag || !Object.keys(u).length) { delete blijft[sleutel]; return Promise.resolve({ ok: true, niets: true }); }
      onthoudLijn(u.lijn);
      // Meteen leeg: BEWAAR en daarna het verlaten van het scherm mogen niet twee keer hetzelfde versturen.
      delete ontwerpen[sleutel]; d = ontwerp(sleutel, function () { return {}; });
      return doe('gewijzigd', vind(it.id) || it, u, null, zonderSessie).then(function (r) {
        // Niet bewaard: invoer terug, en die overleeft het verlaten van het scherm tot een volgende bewaring lukt.
        if (!r.ok) { Object.keys(u).forEach(function (f) { if (!d.hasOwnProperty(f)) d[f] = u[f]; }); blijft[sleutel] = 1; }
        else { delete blijft[sleutel]; it = vind(it.id) || it; }   // het formulier leest daarna de bewaarde waarden (bv. na de achtergrond)
        return r;
      });
    }
    // Verlaten (ook door een verlopen sessie of de achtergrond) bewaart als wie het concept opende.
    verlaat = function () { return bewaar(true).then(function (r) { if (!r.ok) zetMelding('Niet bewaard: ' + r.reden, 'bad'); }); };

    main.appendChild(meldingEl());
    if (it.wacht) main.appendChild(h('div.melding', 'Wacht op verzending.'));
    main.appendChild(h('div.fotos', fotoVak(it, 'foto1', 'Foto 1'), fotoVak(it, 'foto2', 'Foto 2')));
    if (mag) main.appendChild(h('button.knop.donker', { type: 'button', text: 'Tweede foto', onclick: function () { var b = this; vast(b, bewaar).then(function () { neemFoto({ id: it.id, soort: 'foto2' }); }); } }));
    // Opnemen meteen onder de foto's: wie spreekt in plaats van typt, hoeft niet eerst naar onderen te vegen.
    voegToe(main, opnameEl(it, L.kanUpload('opname', it, g).ok));
    if (it.opvolgingVan) main.appendChild(h('div.melding.warn', { text: 'Opvolging van ' + it.opvolgingVan + ' · definitief tegen ' + datum(it.einddatum) }));

    var vorm = h('div');
    main.appendChild(vorm);
    function teken() {
      vorm.textContent = '';
      if (!mag) {
        vorm.appendChild(veldenLijst(it));
        return;
      }
      vorm.appendChild(lijnKeuze(w('lijn'), function (l) { zet('lijn', l); teken(); }, 'c' + it.id));
      vorm.appendChild(h('div.veld', h('label', { for: 'cMach', text: 'Machine / onderdeel' }),
        h('input', { type: 'text', id: 'cMach', value: w('machine'), maxlength: L.MAX.kort, autocomplete: 'off', oninput: function () { zet('machine', this.value); } })));
      vorm.appendChild(h('div.veld', h('span.lbl', 'Lijn staat stil?'), h('div.rooster.twee',
        h('button.keuze' + (!w('blokkerend') ? '.aan' : ''), { type: 'button', text: 'Niet blokkerend', onclick: function () { zet('blokkerend', false); teken(); } }),
        h('button.keuze.rood' + (w('blokkerend') ? '.aan' : ''), { type: 'button', text: 'BLOKKEREND', onclick: function () { zet('blokkerend', true); teken(); } }))));
      vorm.appendChild(urgentieKeuze(w('blokkerend') ? 'Dringend' : (w('urgentie') || 'Gewoon'), w('blokkerend'), function (u) { zet('urgentie', u); teken(); }));
      vorm.appendChild(h('div.veld', h('label', { for: 'cBesch', text: 'Beschrijving' }),
        h('textarea', { id: 'cBesch', maxlength: L.MAX.tekst, value: w('beschrijving'), placeholder: 'Wat is er mis, waar, wat moet er gebeuren?', oninput: function () { zet('beschrijving', this.value); } })));
      if (it.opvolgingVan) vorm.appendChild(h('div.veld', h('label', { for: 'cEind', text: 'Definitief tegen' }),
        h('input', { type: 'date', id: 'cEind', value: w('einddatum'), onchange: function () { zet('einddatum', this.value); } })));
    }
    teken();
    // Uit spraak: wat het model veranderde of niet verstond. [onduidelijk…] houdt lanceren niet tegen, maar valt op.
    if (it.naTeLezen) main.appendChild(h('div.melding.warn', { text: (it.opgeschoond ? 'Na te lezen in het voorstel uit spraak: ' : 'Uit spraak, nog niet nagelezen. Na te lezen: ') + it.naTeLezen }));
    if (/\[onduidelijk/.test(w('beschrijving'))) main.appendChild(h('div.melding.warn', { text: 'De beschrijving bevat [onduidelijk]: vul aan wat bedoeld was. Lanceren kan wel.' }));
    if (mag && it.opgeschoond) main.appendChild(h('div.paneel', h('div.kop', 'Voorstel uit spraak'), h('p.uitleg', { text: it.opgeschoond }),
      h('button.knop.donker', { type: 'button', text: 'OVERNEMEN', onclick: function () {
        var o = it.opgeschoond;
        vast(this, function () { return doe('gewijzigd', vind(it.id) || it, { beschrijving: o }); }).then(function (r) {
          if (!r) return;
          // Een getypte beschrijving die nog niet bewaard was, zou het voorstel bij de volgende BEWAAR overschrijven.
          if (r.ok) delete (ontwerpen[sleutel] || {}).beschrijving;
          zetMelding(r.ok ? 'Voorstel overgenomen.' : 'Niet overgenomen: ' + r.reden, r.ok ? 'ok' : 'bad'); render();
        });
      } })));
    if (mag) main.appendChild(h('button.knop.geel', { type: 'button', text: 'BEWAAR', onclick: function () {
      vast(this, bewaar).then(function (r) {
        if (!r) return;
        if (!r.ok) { zetMelding('Niet bewaard: ' + r.reden, 'bad'); return; }
        verlaat = null; zetMelding(r.niets ? 'Concept staat op het toestel.' : 'Bewaard.', 'ok');
        if (nieuw) terugNaar('start'); else render();
      });
    } }));
    if (!nieuw) conceptActies(it, g, bewaar);
    return nieuw ? 'Nieuw' : 'Concept';
  }
  SCHERMEN.nieuw = function (id) { return conceptScherm(id, true); };
  SCHERMEN.c = function (id) { return conceptScherm(id, false); };

  function conceptActies(it, g, bewaar) {
    main.appendChild(gekoppeldEl(it, g, true));   // het verlaten bewaart het concept eerst
    if (it.lanceringWacht) { lanceringWachtEl(it); return; }
    var kanL = L.kan('gelanceerd', it, g).ok;
    if (kanL) {
      var online = navigator.onLine !== false && !!instellingen().url, wacht = !!lanceert[it.id];
      var knop = online
        ? h('button.knop.groen', { type: 'button', disabled: wacht, onclick: function () { lanceer(it, bewaar, knop); } }, wacht ? 'LANCEREN…' : 'LANCEER')
        : h('button.knop.groen', { type: 'button', onclick: function () {
          var b = this; zeker(b, blokNu(it) ? 'BLOKKEREND, zonder verbinding: tik opnieuw' : 'Tik opnieuw: lanceren zodra er verbinding is', function () { lanceerLater(it, bewaar, b); });
        } }, 'LANCEER', h('small', 'Geen verbinding: gaat in de wachtrij.'));
      main.appendChild(h('div.kop', 'Lanceren'));
      main.appendChild(toewijzenEl(it, g));
      if (!online) {
        main.appendChild(h('p.uitleg', 'Zonder verbinding komt de lancering in de wachtrij. Het concept ligt dan vast. Het nummer en het blad volgen pas als dit toestel weer verbinding heeft.'));
        if (blokNu(it)) main.appendChild(h('div.melding.bad', { text: 'Blokkerend: niemand ziet deze herstelling tot dit toestel verbinding heeft. Verwittig de technische dienst ook mondeling of telefonisch.' }));
      }
      main.appendChild(knop);
      // Met verbinding mislukt (geen antwoord): dezelfde lancering kan ook in de wachtrij, met hetzelfde ID.
      if (online && !wacht && (meta().lanceringen || {})[it.id]) main.appendChild(h('button.knop.donker', { type: 'button', text: 'IN DE WACHTRIJ ZETTEN', onclick: function () { var b = this; zeker(b, 'Tik opnieuw: lanceren zodra er verbinding is', function () { lanceerLater(it, bewaar, b); }); } }));
    } else if (L.kan('toegewezen', it, g).ok) main.appendChild(toewijzenEl(it, g));
    if (L.kan('geannuleerd', it, g).ok) main.appendChild(redenPaneel('an' + it.id, 'Annuleren', 'ANNULEER', 'rood', function (reden) { return doe('geannuleerd', it, { reden: reden }); }, 'Concept geannuleerd.'));
    if (L.kan('verwijderd', it, g).ok) main.appendChild(h('button.knop.donker', { type: 'button', text: 'Concept verwijderen', onclick: function () {
      var b = this; zeker(b, 'Tik opnieuw om te verwijderen', function () { verlaat = null; vast(b, function () { return doe('verwijderd', it, {}); }).then(function (r) { if (!r) return; if (r.ok) { zetMelding('Concept verwijderd.', 'ok'); terugNaar('concepten'); } else zetMelding(r.reden, 'bad'); }); });
    } }));
  }
  // Blokkerend zoals het formulier het nu toont (ook een nog niet bewaarde keuze).
  function blokNu(it) { var d = ontwerpen['c' + it.id] || {}; return d.hasOwnProperty('blokkerend') ? d.blokkerend === true : it.blokkerend === true; }
  /* Zonder verbinding: eerst bewaren (in de wachtrij), dan 'gelanceerd' met data.wachtrij in de wachtrij. Het concept ligt
     daarna vast (kan() weigert alles zolang lanceringWacht). Na een mislukte directe lancering gaat hetzelfde ID mee: kwam die
     toch aan, dan antwoordt de server 'dubbel' met het nummer. */
  function lanceerLater(it, bewaar, knop) {
    if (lanceert[it.id]) return;
    lanceert[it.id] = true; if (knop) knop.disabled = true;
    var g = gebruiker(), lijst = Object.assign({}, meta().lanceringen || {});
    return bewaar().then(function (r) {
      if (!r.ok) throw new Error(r.reden);
      var cur = vind(it.id) || it, oud = lijst[it.id] && lijst[it.id].ev;
      var ev = { id: oud ? oud.id : N.nieuwId(), ts: oud ? oud.ts : Date.now(), soort: 'gelanceerd', doel: it.id, data: { wachtrij: true }, gebruiker: g.naam,
        door: { naam: g.naam, rechten: g.rechten, gedeeld: g.gedeeld } };
      var k = L.verwerk(cur, ev, g, ctx({ nummer: '…' }));   // lijn en beschrijving moeten er zijn
      if (!k.ok) throw new Error(k.reden);
      delete lijst[it.id];
      return O.handeling(ev, null, null).then(function () { return O.zetMeta('lanceringen', lijst); }).then(function () { return S.gewijzigd(true); }).then(function () {
        verlaat = null; S.flush();
        zetMelding('Lancering staat in de wachtrij. Het nummer volgt zodra er verbinding is.', 'warn');
      });
    }).catch(function (e) { zetMelding('Niet in de wachtrij gezet: ' + (e && e.message || e), 'bad'); })
      .then(function () { delete lanceert[it.id]; render(); });
  }
  function lanceringWachtEl(it) {
    main.appendChild(h('div.kop', 'Lanceren'));
    main.appendChild(h('div.melding.bad', { text: 'Lancering wacht op verbinding (getikt om ' + uur(it.lanceringWacht) + '). Het concept ligt vast. Het nummer volgt bij verzending.'
      + (it.blokkerend === true ? ' Blokkerend: verwittig de technische dienst ook mondeling of telefonisch.' : '') }));
    main.appendChild(h('button.knop.donker', { type: 'button', text: 'LANCERING INTREKKEN', onclick: function () {
      var b = this; zeker(b, 'Tik opnieuw om in te trekken', function () {
        vast(b, function () { return S.trekLanceringIn(it.lanceringEv); }).then(function (weg) {
          zetMelding(weg ? 'Lancering ingetrokken: het is weer een concept.' : 'Intrekken lukt nu niet: de app is aan het verzenden. Probeer opnieuw.', weg ? 'ok' : 'bad'); render();
        });
      });
    } }));
  }
  /* LANCEER met verbinding gaat niet via de wachtrij: eerst de eerdere wijzigingen van het concept weg, dan één directe sync.
     Het gebeurtenis-ID blijft 10 min op schijf: een nieuwe tik na een verloren antwoord stuurt hetzelfde ID, en de
     server antwoordt dan 'dubbel' met het toegekende nummer in plaats van een tweede lancering. */
  function lanceer(it, bewaar, knop) {
    if (lanceert[it.id]) return;
    lanceert[it.id] = true; knop.disabled = true; knop.textContent = 'Bewaren…';
    var g = gebruiker(), lijst = Object.assign({}, meta().lanceringen || {}), nu = Date.now();
    Object.keys(lijst).forEach(function (k) { if (!(lijst[k].tot > nu)) delete lijst[k]; });
    function vergeet() { delete lijst[it.id]; return O.zetMeta('lanceringen', lijst).catch(function () {}); }
    function hier() { return route().naam === 'c' && route().arg === it.id; }
    bewaar().then(function (r) {
      if (!r.ok) throw new Error(r.reden);
      var ev = lijst[it.id] ? lijst[it.id].ev : { id: N.nieuwId(), ts: Date.now(), soort: 'gelanceerd', doel: it.id, data: {} };
      // Eerst lokaal nakijken met een voorlopig nummer: lijn en beschrijving moeten er zijn.
      var k = L.verwerk(vind(it.id) || it, ev, g, ctx({ nummer: '…' }));
      if (!k.ok) throw new Error(k.reden);
      lijst[it.id] = { ev: ev, tot: Date.now() + CONFIG.LANCEER_ID_MINUTEN * 60000 };
      return O.zetMeta('lanceringen', lijst).then(function () {
        verlaat = null; knop.textContent = 'Lanceren… wacht op het nummer';
        return S.lanceer(ev, g.naam, CONFIG.LANCEER_TIMEOUT_MS);
      });
    }).then(function (u) {
      if (u.fout) {   // geen (bruikbaar) antwoord: het ID blijft bewaard, een nieuwe tik is veilig
        // Het antwoord kan verloren zijn terwijl de lancering wel lukte: niet "niet gelanceerd" beweren.
        zetMelding('Nog geen bevestiging: ' + String(u.reden).replace(/\.?$/, '.') + ' Tik opnieuw op LANCEER; is het al gelukt, dan krijg je gewoon het nummer.', 'bad'); return;
      }
      return vergeet().then(function () {
        var nr = u.nummer || u.alGelanceerd;
        if (!nr) { zetMelding('Niet gelanceerd: ' + u.reden, 'bad'); return; }
        zetMelding(u.nummer ? 'Gelanceerd als ' + nr + '.' : 'Al gelanceerd als ' + nr + '.', 'ok');
        if (u.alGelanceerd) S.flush();
        if (hier()) ga('h=' + nr, true);
      });
    }).catch(function (e) { zetMelding('Niet gelanceerd: ' + (e && e.message || e), 'bad'); })
      .then(function () { delete lanceert[it.id]; if (hier()) render(); });
  }
  function toewijzenEl(it, g) {
    var opties = [['', '— niemand —']].concat(techniekers().map(function (t) { return [t.initialen, t.initialen + (t.naam ? ' – ' + t.naam : '')]; }));
    if (it.toegewezen && !techniekers().some(function (t) { return t.initialen === it.toegewezen; })) opties.push([it.toegewezen, it.toegewezen]);
    return h('div.veld', h('label', { for: 'toew', text: 'Toegewezen aan' }), h('select', { id: 'toew', onchange: function () {
      var v = this.value;
      vast(this, function () { return doe('toegewezen', vind(it.id) || it, { toegewezen: v }); }).then(function (r) { if (!r) return; zetMelding(r.ok ? (v ? 'Toegewezen aan ' + v + '.' : 'Toewijzing weggehaald.') : r.reden, r.ok ? 'ok' : 'bad'); render(); });
    } }, opties.map(function (o) { return h('option', { value: o[0], text: o[1], selected: (it.toegewezen || '') === o[0] }); })));
  }
  // Twee tikken: de eerste vraagt bevestiging, de tweede binnen 4 s voert uit.
  // De vraag hoort bij het scherm, niet bij de knop: een nieuwe tekening (bv. een mislukte sync zonder verbinding, ±1,3 s)
  // maakt een nieuwe knop. zekerNa() zet de vraag dan terug op de knop met dezelfde inhoud (UX-evaluatie 14-12-2026, P1).
  var zekerStaat = null;   // { hash, html, vraag, tot }
  function zeker(knop, vraag, fn) {
    var nu = Date.now(), z = zekerStaat;
    if (knop.dataset.zeker || (z && z.hash === location.hash && z.vraag === vraag && nu < z.tot)) { zekerStaat = null; zekerUit(knop); fn(); return; }
    zekerStaat = { hash: location.hash, html: knop.innerHTML, vraag: vraag, tot: nu + 4000 };
    zekerAan(knop, zekerStaat);
    setTimeout(function () {
      if (zekerStaat && Date.now() >= zekerStaat.tot) zekerStaat = null;
      // De knop die nu in beeld staat (eventueel een nieuwe) terug normaal.
      Array.prototype.forEach.call(main.querySelectorAll('button[data-zeker]'), function (b) { if (!zekerStaat) zekerUit(b); });
    }, 4050);
  }
  function zekerAan(knop, z) { knop.dataset.zeker = '1'; knop.dataset.oud = z.html; knop.classList.add('zeker'); knop.textContent = z.vraag; }
  function zekerUit(knop) { if (!knop.dataset.zeker) return; delete knop.dataset.zeker; knop.classList.remove('zeker'); knop.innerHTML = knop.dataset.oud; }
  function zekerNa() {
    var z = zekerStaat;
    if (!z || z.hash !== location.hash || Date.now() >= z.tot) return;
    var b = Array.prototype.filter.call(main.querySelectorAll('button'), function (x) { return x.innerHTML === z.html && !x.disabled; })[0];
    if (b) zekerAan(b, z);
  }
  // sleutel: de reden staat in een ontwerp, zodat ze een nieuwe tekening (sync, vangnet) overleeft.
  function redenPaneel(sleutel, titel, knopTekst, kleur, fn, okTekst, extra) {
    var d = ontwerp(sleutel, function () { return { reden: '' }; }), id = 'r' + sleutel;
    var ta = h('textarea', { id: id, maxlength: L.MAX.reden, placeholder: 'Reden (verplicht)', value: d.reden, oninput: function () { d.reden = this.value; } });
    var p = h('div.paneel', h('div.veld', h('label', { for: id, text: titel + ': reden' }), ta), extra || null,
      h('button.knop.' + kleur, { type: 'button', text: knopTekst, onclick: function () {
        vast(this, function () { return fn(ta.value); }).then(function (r) { if (!r) return; if (r.ok) { verlaat = null; delete ontwerpen[sleutel]; zetMelding(okTekst, 'ok'); render(); } else zetMelding(r.reden, 'bad'); });
      } }));
    return p;
  }

  /* Detail van een herstelling */
  function veldenLijst(it) {
    var rijen = [
      [L.lijnenVan(it.lijn).length > 1 ? 'Lijnen' : 'Lijn', it.lijn || '—'], ['Machine', it.machine], ['Urgentie', it.urgentie], ['Blokkerend', it.blokkerend === true ? 'ja' : 'nee'],
      ['Toegewezen', it.toegewezen], ['Beschrijving', it.beschrijving], ['Tijdelijk', it.tijdelijk === true ? 'ja, definitief tegen ' + datum(it.einddatum) : ''],
      ['Nog te doen', it.nogTeDoen], ['Lijnvrijgave', it.vrijgaveNodig === true ? (it.vrijgegevenDoor ? 'gegeven door ' + it.vrijgegevenDoor : 'nodig, nog niet gegeven') : it.vrijgaveNodig === false ? 'n.v.t.' : ''],
      ['Opmerking', it.opmerking], ['Afgekeurd', it.afkeuringen ? it.afkeuringen + '×, laatst: ' + it.afkeurreden : ''], ['Annuleerreden', it.annuleerreden],
      ['Bladversie', it.bladversie], ['Wacht op', L.isAfgesloten(it) ? '' : L.wachtOp(it)]
    ];
    return veldenEl(rijen);
  }
  // [naam, waarde]-paren; lege waarden vallen weg.
  function veldenEl(rijen) {
    var dl = h('dl.velden');
    rijen.forEach(function (r) { if (r[1] === '' || r[1] === undefined || r[1] === null) return; dl.appendChild(h('dt', r[0])); dl.appendChild(h('dd', { text: String(r[1]) })); });
    return dl;
  }
  function isBestelling(it) { return !!it.aangevraagdOp; }
  function tijdlijn(it) {
    var x = isBestelling(it) ? [
      [it.aangevraagdOp, 'Aangevraagd door ' + it.aangevraagdDoor], [it.besteldOp, 'Besteld door ' + it.besteldDoor],
      [it.geweigerdOp, 'Geweigerd door ' + it.geweigerdDoor + ': ' + it.weigerreden], [it.geleverdOp, 'Geleverd door ' + it.geleverdDoor]
    ] : [
      [it.aangemaaktOp, 'Aangemaakt door ' + it.aangemaaktDoor], [it.gelanceerdOp, 'Gelanceerd door ' + it.gelanceerdDoor],
      [it.gemeldOp, 'Hersteld gemeld door ' + it.gemeldDoor + (it.uitgevoerdOp ? ', uitgevoerd ' + datum(it.uitgevoerdOp) + ' door ' + it.uitgevoerdDoor : '')],
      [it.vrijgegevenOp, 'Lijn vrijgegeven door ' + it.vrijgegevenDoor], [it.gecontroleerdOp, (it.toestand === T.OPEN ? 'Gecontroleerd door ' : 'Goedgekeurd door ') + it.gecontroleerdDoor],
      [it.inToestandSinds, 'Sindsdien: ' + it.toestand], [it.laatstGeprint, 'Laatst geprint']
    ];
    x = x.filter(function (r) { return typeof r[0] === 'number' && r[0] > 0; }).sort(function (a, b) { return a[0] - b[0]; });
    return h('ul.tijdlijn', x.map(function (r) { return h('li', h('time', moment(r[0])), h('span', { text: r[1] })); }));
  }
  /* ===== GESCHIEDENIS-BEGIN: volledige geschiedenis uit Log via de leesactie 'geschiedenis' (deel 18); geen wachtrij ===== */
  var SOORT_WOORD = { aangemaakt: 'Aangemaakt', verwijderd: 'Verwijderd', gewijzigd: 'Gewijzigd', gelanceerd: 'Gelanceerd', hersteld_gemeld: 'Hersteld gemeld',
    vrijgegeven: 'Lijn vrijgegeven', goedgekeurd: 'Goedgekeurd', afgekeurd: 'Afgekeurd', herzien: 'Herzien', geannuleerd: 'Geannuleerd',
    afdruk_opnieuw: 'Opnieuw afdrukken gevraagd', toegewezen: 'Toegewezen', bestelling_aangevraagd: 'Aangevraagd', bestelling_gewijzigd: 'Gewijzigd',
    bestelling_besteld: 'Besteld', bestelling_geweigerd: 'Geweigerd', bestelling_geleverd: 'Geleverd' };
  // Tijdstip in Belgische tijd; het jaar erbij als het niet dit jaar is (de geschiedenis gaat verder terug dan 90 dagen).
  function tijdstip(ms) {
    if (typeof ms !== 'number' || !(ms > 0)) return '';
    var d = L.datumBrussel(ms);
    return d.slice(0, 4) === vandaag().slice(0, 4) ? moment(ms) : datum(d) + ' ' + uur(ms);
  }
  // Eén logregel als tekst. 'verwerkt' is de gewone uitkomst en laat ik weg; een weigering staat er in woorden bij.
  function logTekst(r) {
    var res = String(r.resultaat || ''), nee = /^geweigerd/i.test(res);
    var soort = SOORT_WOORD[r.soort] || String(r.soort || '?').replace(/[_.]/g, ' ');
    // Servertijd eerst: de server legt de volgorde vast, de klok van het toestel kan afwijken.
    return { tijd: tijdstip(typeof r.tsServer === 'number' && r.tsServer > 0 ? r.tsServer : r.tsToestel), nee: nee,
      tekst: soort + (r.gebruiker ? ' – ' + r.gebruiker : '') + (nee ? ' – GEWEIGERD' + res.slice(9) : res && res !== 'verwerkt' ? ' – ' + res : '') };
  }
  // Per item: { sleutel, bezig, log, fout, ts }. De sleutel volgt de laatste gebeurtenis en 'wacht', zodat een verwerkte handeling opnieuw ophaalt.
  // shortcut: een logregel die het item niet wijzigt (bv. een weigering van iemand anders) komt pas bij een volgende wijziging mee; een timer als het in de proef stoort.
  var gesch = {};
  function geschSleutel(it) { return (it.laatsteGebeurtenis || '') + (it.wacht ? '|wacht' : ''); }
  function haalGeschiedenis(it) {
    var i = instellingen(), s = S.sessieVan(wieNaam()), sl = geschSleutel(it), g = gesch[it.id], id = it.id;
    if (navigator.onLine === false || !i.url || !s || !s.sessie) return;
    if (g && (g.bezig || (g.sleutel === sl && (g.fout ? Date.now() - g.ts < 30000 : true)))) return;
    var nu = gesch[id] = { sleutel: sl, bezig: true, log: g ? g.log : null, fout: '', ts: Date.now() };
    // N.postJson verwerpt nooit en geeft altijd een object (net.js).
    N.postJson(i.url, { key: i.key, actie: 'geschiedenis', gebruiker: wieNaam(), sessie: s.sessie, doel: id }).then(function (r) {
      if (r.ok && Array.isArray(r.log)) nu.log = r.log;
      else nu.fout = N.foutTekst(r.error || 'antwoord').replace(/: nieuwe poging volgt$/, '');
      nu.bezig = false; nu.ts = Date.now();
      var box = $('gesch');
      if (gesch[id] === nu && box && main.contains(box) && box.getAttribute('data-id') === id) vulGeschiedenis(box, vind(id) || vindB(id) || it);
    }).catch(function () {});
  }
  function vulGeschiedenis(box, it) {
    var g = gesch[it.id] || {};
    box.textContent = '';
    if (g.log && g.log.length) box.appendChild(h('ul.tijdlijn', g.log.map(function (r) {
      var t = logTekst(r);
      return h('li' + (t.nee ? '.geweigerd' : ''), h('time', t.tijd), h('span', { text: t.tekst }));
    })));
    else {
      box.appendChild(tijdlijn(it));
      box.appendChild(h('p.uitleg', { text: g.log ? 'Geen regels in het log voor deze ' + (isBestelling(it) ? 'bestelling.' : 'herstelling.') : 'volledige geschiedenis bij verbinding' }));
    }
    if (g.fout) box.appendChild(h('p.uitleg', { text: 'Volledige geschiedenis niet opgehaald: ' + g.fout + '.' }));
  }
  function geschiedenisEl(it) {
    var box = h('div', { id: 'gesch', 'data-id': it.id });
    try { haalGeschiedenis(it); vulGeschiedenis(box, it); } catch (e) { box.textContent = ''; box.appendChild(tijdlijn(it)); }
    return box;
  }
  /* ===== GESCHIEDENIS-EINDE ===== */
  /* Het blad: afdrukstatus, en de reserve-afdruk vanaf het toestel (deel 8) */
  var NIET_GEDRUKT = ['wacht op pdf', "wacht op foto's", 'wacht'];
  function verzoeken() { return ((server() || {}).afdrukverzoeken || []).slice().sort(function (a, b) { return (a.aangevraagdOp || 0) - (b.aangevraagdOp || 0); }); }
  function bladStatus(it) {
    var v = verzoeken().filter(function (x) { return x.herstelling === it.id && x.toestand !== 'vervangen'; }).pop();
    if (!v) return null;
    var tekst = 'Blad ' + v.bladversie + ': ' + (v.toestand === 'geprint' ? 'geprint ' + moment(v.geprintOp) : v.toestand === 'mislukt' ? 'MISLUKT' + (v.fout ? ' (' + v.fout + ')' : '') : v.toestand);
    return { tekst: tekst, slecht: v.toestand === 'mislukt' };
  }
  function bladEl(it) {
    if (!it.nummer || it.toestand === T.GEANNULEERD) return h('div');
    var st = bladStatus(it);
    return h('div', h('div.kop', 'Blad'), st ? h('p.uitleg' + (st.slecht ? '.rood' : ''), { text: st.tekst }) : null,
      h('button.knop.donker', { type: 'button', text: 'AFDRUKWEERGAVE (reserve)', onclick: function () { ga('blad=' + it.id); } }));
  }
  /** Waarschuwingen voor Start: mislukt, te veel of te lang wachten, printscript stil (deel 7). */
  function afdrukWaarschuwing() {
    var nu = Date.now(), vs = verzoeken(), w = [];
    var mis = vs.filter(function (v) { return v.toestand === 'mislukt'; }).length;
    var wacht = vs.filter(function (v) { return NIET_GEDRUKT.indexOf(v.toestand) >= 0; });
    var p = meta().printscript;
    if (mis) w.push(mis + (mis === 1 ? ' blad niet afgedrukt (mislukt)' : ' bladen niet afgedrukt (mislukt)'));
    if (wacht.length > 50) w.push(wacht.length + ' bladen wachten op de printer');
    else if (wacht.some(function (v) { return nu - (v.aangevraagdOp || nu) > 10 * 60000; })) w.push('Een blad wacht al langer dan 10 minuten op de printer');
    if (wacht.length && (!p || nu - p.ts > 10 * 60000)) w.push('De printer-pc liet ' + (p ? 'sinds ' + moment(p.ts) : 'nog') + ' niets horen');
    return w.length ? w.join(' · ') + '. Druk zo nodig af via AFDRUKWEERGAVE in de herstelling.' : '';
  }
  SCHERMEN.blad = function (id) {
    var it = vind(id);
    if (!it || !it.nummer) { ga(it ? 'h=' + it.id : 'start', true); return; }
    main.appendChild(h('p.uitleg', 'Reserve-afdruk: hetzelfde blad als de printer maakt. Kies in het afdrukvenster A4 en "Achtergrondafbeeldingen".'));
    var knop = h('button.knop.geel', { type: 'button', text: 'AFDRUKKEN', disabled: true, onclick: function () { window.print(); } });
    var vak = h('div', { id: 'bladvak', text: 'blad maken…' });
    main.appendChild(knop); main.appendChild(vak);
    var appUrl = location.href.split('#')[0].replace(/index\.html$/, '');
    var b = L.bladGegevens(it, L.bladVerzoek(verzoeken(), it), appUrl);
    var q = qrcode(0, 'M'); q.addData(b.qr); q.make();
    O.bestandenVan(it.id).then(function (recs) {
      return Promise.all(['foto1', 'foto2'].map(function (soort) {
        var drive = it[soort];
        if (!drive) return null;
        var rec = recs.filter(function (r) { return r.soort === soort && r.blob && (r.bestand === drive || r.toestand === 'te-uploaden'); })[0];
        return (rec ? Promise.resolve(rec) : haalFoto(it.id, soort, drive, true)).then(function (r) {
          if (!r || !r.blob) return null;
          var src = blobUrl(r.id + 'g', r.blob);
          return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok({ src: src, w: im.naturalWidth, h: im.naturalHeight }); }; im.onerror = function () { ok(null); }; im.src = src; });
        });
      }));
    }).then(function (fotos) {
      if (!vak.isConnected) return;
      var d = L.bladDelen(b, fotos.filter(Boolean), q.createDataURL(4));
      vak.textContent = '';
      vak.innerHTML = '<style>' + d.css + '</style>' + d.html;
      // Op het scherm passend in de breedte; bij afdrukken ware grootte (zie @media print).
      vak.style.zoom = String(Math.min(1, (main.clientWidth - 16) / vak.querySelector(".blad").offsetWidth));
      knop.disabled = false;
      if (fotos.some(function (f, i) { return !f && it[i ? 'foto2' : 'foto1']; })) main.insertBefore(h('p.uitleg', 'Niet elke foto staat op dit toestel: het blad heeft er dan een minder.'), knop);
    }).catch(function (e) { vak.textContent = 'Blad niet gemaakt: ' + (e && e.message || e); });
    return 'Blad ' + it.nummer;
  };

  SCHERMEN.h = function (sleutel) {
    var it = vind(sleutel), g = gebruiker();
    if (!it) { main.appendChild(meldingEl()); main.appendChild(h('div.leeg', 'Herstelling ' + sleutel + ' niet gevonden op dit toestel. Ververs met verbinding.')); return sleutel; }
    if (it.toestand === T.CONCEPT) { ga('c=' + it.id, true); return; }
    main.appendChild(meldingEl());
    main.appendChild(h('div.kopblok', h('span.nr', it.nummer || 'zonder nummer'),
      h('span.label' + (L.isAfgesloten(it) ? '.groen' : ''), it.toestand), it.wacht ? h('span.label', 'wacht op verzending') : null));
    if (it.blokkerend === true) main.appendChild(h('div.blokbalk', { text: L.blokTekst(it.lijn) }));
    main.appendChild(h('div.fotos', fotoVak(it, 'foto1', 'Foto 1'), fotoVak(it, 'foto2', 'Foto 2'), it.fotoResultaat || it.toestand !== T.OPEN ? fotoVak(it, 'resultaat', 'Resultaat') : null));
    if (it.opvolgingVan) main.appendChild(h('button.knop.donker', { type: 'button', text: 'Opvolging van ' + it.opvolgingVan, onclick: function () { ga('h=' + it.opvolgingVan); } }));
    if (it.opgevolgdDoor) main.appendChild(h('button.knop.donker', { type: 'button', text: 'Opgevolgd door ' + ((vind(it.opgevolgdDoor) || {}).nummer || it.opgevolgdDoor), onclick: function () { ga('h=' + it.opgevolgdDoor); } }));
    main.appendChild(veldenLijst(it));
    voegToe(main, opnameEl(it, false));

    main.appendChild(bladEl(it));
    main.appendChild(gekoppeldEl(it, g, it.toestand === T.OPEN || it.toestand === T.GEMELD));

    // Lanceren gebeurt in het concept.
    var acties = L.acties(it, g).filter(function (a) { return a !== 'gelanceerd'; });
    if (acties.length) main.appendChild(h('div.kop', 'Doen'));
    acties.forEach(function (a) {
      if (a === 'hersteld_gemeld') main.appendChild(h('button.knop.geel', { type: 'button', text: 'HERSTELD MELDEN', onclick: function () { ga('melden=' + it.id); } }));
      if (a === 'vrijgegeven') {
        // Gedeelde tablet: de regels vragen initialen. Die van de laatste melding (5 min), anders hier invullen.
        var dv = ontwerp('vg' + it.id, function () { return { ini: '' }; });
        if (g.gedeeld && !tabletIni()) main.appendChild(h('div.veld', h('label', { for: 'vgIni', text: 'Jouw initialen (verplicht)' }),
          h('input', { type: 'text', id: 'vgIni', value: dv.ini, maxlength: L.MAX.initialen, autocomplete: 'off', autocapitalize: 'characters', oninput: function () { dv.ini = this.value; } })));
        main.appendChild(h('button.knop.groen', { type: 'button', text: L.lijnenVan(it.lijn).length > 1 ? 'LIJNEN VRIJGEVEN' : 'LIJN VRIJGEVEN', onclick: function () {
          var b = this; zeker(b, 'Tik opnieuw: ' + (L.lijnenVan(it.lijn).length > 1 ? 'lijnen ' : 'lijn ') + (it.lijn || '') + ' vrijgeven', function () {
            var w = tabletIni() || dv.ini;
            vast(b, function () { return doe('vrijgegeven', it, g.gedeeld ? { initialen: w } : {}); }).then(function (r) {
              if (!r) return;
              if (r.ok && g.gedeeld) { delete ontwerpen['vg' + it.id]; ini = { waarde: L.schoon(w, L.MAX.initialen).toUpperCase(), tot: Date.now() + CONFIG.INITIALEN_MINUTEN * 60000 }; }
              zetMelding(r.ok ? (L.lijnenVan(it.lijn).length > 1 ? 'Lijnen vrijgegeven.' : 'Lijn vrijgegeven.') : r.reden, r.ok ? 'ok' : 'bad'); render();
            });
          });
        } }));
      }
      if (a === 'goedgekeurd') main.appendChild(h('button.knop.groen', { type: 'button', text: 'GOEDKEUREN', onclick: function () {
        var b = this; zeker(b, 'Tik opnieuw om goed te keuren', function () { vast(b, function () { return doe('goedgekeurd', it, {}); }).then(function (r) { if (!r) return; zetMelding(r.ok ? 'Goedgekeurd.' : r.reden, r.ok ? 'ok' : 'bad'); render(); }); });
      } }));
      if (a === 'afgekeurd') {
        // Alleen een aangepaste beschrijving in het ontwerp: anders toont het veld de huidige van de server.
        var db = ontwerp('ab' + it.id, function () { return {}; });
        var besch = h('textarea', { id: 'afBesch', maxlength: L.MAX.tekst, value: db.hasOwnProperty('v') ? db.v : it.beschrijving || '', oninput: function () { db.v = this.value; } });
        main.appendChild(redenPaneel('af' + it.id, 'Afkeuren', 'AFKEUREN', 'rood', function (reden) {
          var d = { reden: reden }; if (besch.value.trim() !== (it.beschrijving || '').trim()) d.beschrijving = besch.value;
          return doe('afgekeurd', it, d).then(function (r) { if (r.ok) delete ontwerpen['ab' + it.id]; return r; });
        }, 'Afgekeurd: de herstelling staat terug op Open.', h('div.veld', h('label', { for: 'afBesch', text: 'Beschrijving (aanpasbaar)' }), besch)));
      }
      if (a === 'herzien') main.appendChild(h('button.knop', { type: 'button', text: 'HERZIEN', onclick: function () { ga('herzien=' + it.id); } }));
      if (a === 'afdruk_opnieuw') main.appendChild(h('button.knop.donker', { type: 'button', text: 'OPNIEUW AFDRUKKEN', onclick: function () {
        var b = this; zeker(b, 'Tik opnieuw: blad ' + (it.bladversie || 1) + ' opnieuw afdrukken', function () {
          vast(b, function () { return doe('afdruk_opnieuw', it, {}); }).then(function (r) { if (!r) return; zetMelding(r.ok ? 'Het blad wordt opnieuw gedrukt.' : r.reden, r.ok ? 'ok' : 'bad'); render(); });
        });
      } }));
      if (a === 'toegewezen') main.appendChild(toewijzenEl(it, g));
      if (a === 'geannuleerd') main.appendChild(redenPaneel('an' + it.id, 'Annuleren', 'ANNULEER', 'rood', function (reden) { return doe('geannuleerd', it, { reden: reden }); }, 'Geannuleerd.'));
    });
    if (it.toestand === T.GEMELD && L.kan('goedgekeurd', it, g).code === 'vierogen') main.appendChild(h('p.uitleg', 'Door jou gemeld: iemand anders moet controleren.'));

    main.appendChild(h('div.kop', 'Tijdlijn'));
    main.appendChild(geschiedenisEl(it));
    return it.nummer || 'Herstelling';
  };

  /* Hersteld melden */
  SCHERMEN.melden = function (id) {
    var it = vind(id), g = gebruiker();
    if (!it || !L.kan('hersteld_gemeld', it, g).ok) { ga('h=' + id, true); return; }
    var d = ontwerp('m' + it.id, function () { return { initialen: g.gedeeld ? tabletIni() : (g.initialen || ''), uitgevoerdOp: vandaag(), tijdelijk: false, einddatum: '', nogTeDoen: '', vrijgaveNodig: it.blokkerend === true ? true : null, opmerking: '', resultaat: null }; });
    var box = h('div');
    main.appendChild(meldingEl());
    main.appendChild(h('div.kopblok', h('span.nr', it.nummer), h('span', { text: (it.lijn || '') + (it.machine ? ' · ' + it.machine : '') })));
    main.appendChild(h('p.uitleg', { text: it.beschrijving || '' }));
    main.appendChild(box);
    function teken() {
      box.textContent = '';
      box.appendChild(h('div.veld', h('label', { for: 'mIni', text: 'Initialen van wie hersteld heeft' + (g.gedeeld ? ' (verplicht)' : '') }),
        h('input', { type: 'text', id: 'mIni', value: d.initialen, maxlength: L.MAX.initialen, autocomplete: 'off', autocapitalize: 'characters', oninput: function () { d.initialen = this.value; } })));
      box.appendChild(h('div.veld', h('label', { for: 'mDat', text: 'Uitgevoerd op' }),
        h('input', { type: 'date', id: 'mDat', value: d.uitgevoerdOp, max: vandaag(), onchange: function () { d.uitgevoerdOp = this.value; } })));
      box.appendChild(h('div.veld', h('span.lbl', 'Tijdelijke herstelling?'), h('div.rooster.twee',
        h('button.keuze' + (!d.tijdelijk ? '.aan' : ''), { type: 'button', text: 'Nee, definitief', onclick: function () { d.tijdelijk = false; teken(); } }),
        h('button.keuze' + (d.tijdelijk ? '.aan' : ''), { type: 'button', text: 'Ja, tijdelijk', onclick: function () { d.tijdelijk = true; teken(); } }))));
      if (d.tijdelijk) {
        box.appendChild(h('div.veld', h('label', { for: 'mEind', text: 'Definitief tegen' }),
          h('input', { type: 'date', id: 'mEind', value: d.einddatum, min: L.datumBrussel(Date.now() + 86400000), onchange: function () { d.einddatum = this.value; } })));
        box.appendChild(h('div.veld', h('label', { for: 'mNog', text: 'Wat moet er nog gebeuren?' }),
          h('textarea', { id: 'mNog', value: d.nogTeDoen, maxlength: L.MAX.tekst, oninput: function () { d.nogTeDoen = this.value; } })));
      }
      box.appendChild(h('div.veld', h('span.lbl', 'Lijnvrijgave nodig?'), h('div.rooster.twee',
        h('button.keuze' + (d.vrijgaveNodig === true ? '.aan' : ''), { type: 'button', text: 'JA', onclick: function () { d.vrijgaveNodig = true; teken(); } }),
        h('button.keuze' + (d.vrijgaveNodig === false ? '.aan' : ''), { type: 'button', text: 'N.V.T.', onclick: function () { d.vrijgaveNodig = false; teken(); } }))));
      box.appendChild(h('div.veld', h('label', { for: 'mOpm', text: 'Opmerking: wat is er gedaan?' }),
        h('textarea', { id: 'mOpm', value: d.opmerking, maxlength: L.MAX.tekst, placeholder: 'optioneel; komt in het onderhoudsregister', oninput: function () { d.opmerking = this.value; } })));
      if (!g.gedeeld) {
        if (d.resultaat) box.appendChild(h('div.fotos', h('div.foto', h('img', { src: blobUrl(d.resultaat.id + 'k', d.resultaat.thumb), alt: 'Resultaatfoto' }))));
        box.appendChild(h('button.knop.donker', { type: 'button', text: d.resultaat ? 'Andere resultaatfoto' : '+ Resultaatfoto (optioneel)', onclick: function () {
          neemFoto({ id: it.id, soort: 'resultaat', ontwerp: true, klaar: function (rec) { d.resultaat = rec; zetMelding('Resultaatfoto klaar; ze gaat mee met de melding.', 'ok'); teken(); } });
        } }));
      }
    }
    teken();
    // Is het formulier verloren gegaan (scherm verlaten, app herstart), dan staat de resultaatfoto nog als ontwerp op schijf.
    if (!g.gedeeld && !d.resultaat && !d.gezocht) {
      d.gezocht = true;
      O.bestandenVan(it.id).then(function (recs) {
        var r = recs.filter(function (x) { return x.soort === 'resultaat' && x.toestand === 'ontwerp'; }).sort(function (a, b) { return b.ts - a.ts; })[0];
        if (r && !d.resultaat) { d.resultaat = r; teken(); }
      }).catch(function () {});
    }
    main.appendChild(h('button.knop.geel', { type: 'button', text: 'MELD HERSTELD', onclick: function () {
      if (d.vrijgaveNodig === null) { zetMelding('Kies of lijnvrijgave nodig is.', 'bad'); return; }
      var data = { initialen: d.initialen, uitgevoerdOp: d.uitgevoerdOp, tijdelijk: d.tijdelijk, einddatum: d.tijdelijk ? d.einddatum : '', nogTeDoen: d.tijdelijk ? d.nogTeDoen : '', vrijgaveNodig: d.vrijgaveNodig, opmerking: d.opmerking };
      // Het ontwerp wordt te-uploaden in dezelfde transactie als de melding.
      var foto = d.resultaat ? Object.assign({}, d.resultaat, { toestand: 'te-uploaden', gebruiker: g.naam }) : null;
      vast(this, function () { return doe('hersteld_gemeld', it, data, foto ? [foto] : null); }).then(function (r) {
        if (!r) return;
        if (!r.ok) { zetMelding(r.reden, 'bad'); return; }
        delete ontwerpen['m' + it.id];
        if (g.gedeeld) ini = { waarde: L.schoon(d.initialen, L.MAX.initialen).toUpperCase(), tot: Date.now() + CONFIG.INITIALEN_MINUTEN * 60000 };
        zetMelding('Hersteld gemeld.', 'ok'); terugNaar('h=' + (it.nummer || it.id));
      });
    } }));
    return 'Hersteld melden';
  };

  /* Herzien: reden verplicht; lijn, machine, urgentie, beschrijving (en einddatum bij een opvolging). */
  SCHERMEN.herzien = function (id) {
    var it = vind(id), g = gebruiker();
    if (!it || !L.kan('herzien', it, g).ok) { ga('h=' + id, true); return; }
    var d = ontwerp('hz' + it.id, function () { return { lijn: it.lijn || '', machine: it.machine || '', urgentie: it.urgentie || 'Gewoon', beschrijving: it.beschrijving || '', einddatum: it.einddatum || '', reden: '' }; });
    var box = h('div');
    main.appendChild(meldingEl());
    main.appendChild(h('div.kopblok', h('span.nr', it.nummer), h('span', { text: 'Een herziening drukt een nieuw blad.' })));
    main.appendChild(box);
    function teken() {
      box.textContent = '';
      box.appendChild(h('div.veld', h('label', { for: 'hzRed', text: 'Reden van de herziening' }),
        h('textarea', { id: 'hzRed', value: d.reden, maxlength: L.MAX.reden, placeholder: 'verplicht, bv. "verkeerde lijn"', oninput: function () { d.reden = this.value; } })));
      box.appendChild(lijnKeuze(d.lijn, function (l) { d.lijn = l; teken(); }, 'hz' + it.id));
      box.appendChild(h('div.veld', h('label', { for: 'hzMach', text: 'Machine / onderdeel' }),
        h('input', { type: 'text', id: 'hzMach', value: d.machine, maxlength: L.MAX.kort, oninput: function () { d.machine = this.value; } })));
      box.appendChild(urgentieKeuze(it.blokkerend === true ? 'Dringend' : d.urgentie, it.blokkerend === true, function (u) { d.urgentie = u; teken(); }));
      box.appendChild(h('div.veld', h('label', { for: 'hzBesch', text: 'Beschrijving' }),
        h('textarea', { id: 'hzBesch', value: d.beschrijving, maxlength: L.MAX.tekst, oninput: function () { d.beschrijving = this.value; } })));
      if (it.opvolgingVan) box.appendChild(h('div.veld', h('label', { for: 'hzEind', text: 'Definitief tegen' }),
        h('input', { type: 'date', id: 'hzEind', value: d.einddatum, onchange: function () { d.einddatum = this.value; } })));
    }
    teken();
    main.appendChild(h('button.knop.geel', { type: 'button', text: 'HERZIEN', onclick: function () {
      var data = { reden: d.reden };
      ['lijn', 'machine', 'urgentie', 'beschrijving'].forEach(function (f) { if (f === 'lijn' ? L.lijnTekst(d.lijn, lijnNamen()) !== L.lijnTekst(it.lijn, lijnNamen()) : d[f] !== (it[f] || '')) data[f] = d[f]; });
      if (it.opvolgingVan && d.einddatum !== (it.einddatum || '')) data.einddatum = d.einddatum;
      vast(this, function () { return doe('herzien', it, data); }).then(function (r) {
        if (!r) return;
        if (!r.ok) { zetMelding(r.reden, 'bad'); return; }
        delete ontwerpen['hz' + it.id];
        onthoudLijn(data.lijn); zetMelding('Herzien: er komt een nieuw blad.', 'ok'); terugNaar('h=' + it.nummer);
      });
    } }));
    return 'Herzien';
  };

  /* ---------------- Bestellingen (deel 17) ---------------- */
  var BTABS = [['aangevraagd', B.AANGEVRAAGD], ['besteld', B.BESTELD], ['geleverd', B.GELEVERD], ['geweigerd', B.GEWEIGERD]];
  var bZoek = '';      // zoektekst van de lijst: overleeft het wisselen van tab (dat wist de ontwerpen)
  // Nummer en lijn van de gekoppelde herstelling: van het toestel als ze er staat, anders uit de rij van de bestelling.
  function herstVan(b) {
    var x = b.herstelling ? vind(b.herstelling) : null;
    return { x: x, nr: (x ? x.nummer : b.nummer) || '', lijn: (x ? x.lijn : b.lijn) || '' };
  }
  function herstTekst(b) { var v = herstVan(b); return (v.nr || 'concept') + (v.lijn ? ' · ' + v.lijn : ''); }
  function bestelRij(b, metToestand) {
    var v = herstVan(b), metaEl = h('span.meta');
    [metToestand ? (b.toestand === B.GEWEIGERD ? h('span.label.rood', B.GEWEIGERD) : b.toestand) : null,
      metToestand && b.toestand === B.GEWEIGERD ? b.weigerreden : null,
      b.aangevraagdDoor, b.aangevraagdOp ? datum(L.datumBrussel(b.aangevraagdOp)) : null,
      Math.max(0, Math.floor((Date.now() - (b.aangevraagdOp || Date.now())) / 86400000)) + ' d',
      !metToestand && b.herstelling ? v.nr || 'concept' : null,
      b.wacht ? h('span.label', 'wacht op verzending') : null].forEach(function (x) { if (x) metaEl.appendChild(x instanceof Node ? x : h('span', { text: x })); });
    return h('button.rij', { type: 'button', onclick: function () { ga('b=' + b.id); } },
      h('span.lijn' + (v.lijn ? '' : '.geen') + (L.lijnenVan(v.lijn).length > 1 ? '.meer' : ''), { text: v.lijn || 'geen lijn' }), h('span.wat', { text: b.onderdeel || '' }), metaEl);
  }
  // De bestellingen van een herstelling of concept; + BESTELLING alleen waar het mag.
  function gekoppeldEl(it, g, magNieuw) {
    var lijst = alleBestellingen().filter(function (b) { return b.herstelling === it.id; }), nieuw = magNieuw && L.heeftRecht(g, 'Bestelling aanvragen');
    if (!lijst.length && !nieuw) return h('div');
    return h('div', h('div.kop', 'Bestellingen', h('span.n', String(lijst.length))), lijst.map(function (b) { return bestelRij(b, true); }),
      nieuw ? h('button.knop.donker', { type: 'button', text: '+ BESTELLING', onclick: function () { ga('nb=' + N.nieuwId() + '.' + it.id); } }) : null);
  }
  function bestelVelden(d) {
    return [h('div.veld', h('label', { for: 'bOnd', text: 'Onderdeel' }),
      h('input', { type: 'text', id: 'bOnd', value: d.onderdeel, maxlength: L.MAX.onderdeel, autocomplete: 'off', placeholder: 'verplicht', oninput: function () { d.onderdeel = this.value; } })),
    h('div.veld', h('label', { for: 'bInfo', text: 'Info' }),
      h('textarea', { id: 'bInfo', value: d.info, maxlength: L.MAX.tekst, placeholder: 'waar te bestellen, artikelnummer, aantal…', oninput: function () { d.info = this.value; } }))];
  }

  /* Lijst: vier tabs, lokaal zoeken, laatst gewijzigd bovenaan. Geleverd en Geweigerd: wat de server meegeeft (90 dagen). */
  SCHERMEN.bestellingen = function (tab) {
    var t = BTABS.filter(function (x) { return x[0] === tab; })[0] || BTABS[0], lijst = alleBestellingen(), box = h('div'), g = gebruiker();
    main.appendChild(meldingEl());
    // Op de gsm opent het menu op Start dit scherm: + BESTELLING moet hier ook staan.
    if (L.heeftRecht(g, 'Bestelling aanvragen')) main.appendChild(h('button.knop.geel', { type: 'button', text: '+ BESTELLING', onclick: function () { ga('nb=' + N.nieuwId() + '.'); } }));
    main.appendChild(h('div.rooster.twee', BTABS.map(function (x) {
      var n = lijst.filter(function (b) { return b.toestand === x[1]; }).length;
      return h('button.keuze' + (x === t ? '.aan' : ''), { type: 'button', text: x[1] + ' ' + n, onclick: function () { ga('bestellingen=' + x[0], true); } });
    })));
    main.appendChild(h('div.veld', h('label', { for: 'bZoek', text: 'Zoeken' }),
      h('input', { type: 'text', id: 'bZoek', value: bZoek, placeholder: 'onderdeel, info, nummer, lijn', enterkeyhint: 'search', autocomplete: 'off', oninput: function () { bZoek = this.value; teken(); } })));
    main.appendChild(box);
    function teken() {
      var items = L.zoekBestelling(lijst, bZoek).filter(function (b) { return b.toestand === t[1]; })
        .sort(function (a, b) { return (b.laatstGewijzigd || 0) - (a.laatstGewijzigd || 0); });
      box.textContent = '';
      box.appendChild(h('div.kop', t[1], h('span.n', String(items.length))));
      box.appendChild(items.length ? h('div', items.map(function (b) { return bestelRij(b); })) : h('div.leeg', { text: bZoek ? 'Niets gevonden.' : 'Geen bestellingen.' }));
    }
    teken();
    return 'Bestellingen';
  };

  /* Detail */
  SCHERMEN.b = function (id) {
    var it = vindB(id), g = gebruiker();
    main.appendChild(meldingEl());
    if (!it) { main.appendChild(h('div.leeg', 'Deze bestelling staat niet op dit toestel. Ververs met verbinding.')); return 'Bestelling'; }
    main.appendChild(h('div.kopblok', h('span.nr', 'Bestelling'),
      h('span.label' + (it.toestand === B.GEWEIGERD ? '.rood' : it.toestand === B.GELEVERD ? '.groen' : ''), it.toestand), it.wacht ? h('span.label', 'wacht op verzending') : null));
    main.appendChild(h('div.fotos', fotoVak(it, 'bestelfoto', 'Foto')));
    if (L.kanUpload('bestelfoto', it, g).ok && L.kanBestelling('bestelling_gewijzigd', it, g).ok) {
      var heeft = it.foto || S.bestanden.some(function (x) { return x.doel === it.id && x.soort === 'bestelfoto' && x.toestand === 'te-uploaden'; });
      main.appendChild(h('button.knop.donker', { type: 'button', text: heeft ? 'Andere foto' : '+ Foto', onclick: function () { neemFoto({ id: it.id, soort: 'bestelfoto' }); } }));
    }
    function door(wie, op) { return wie ? wie + ', ' + tijdstip(op) : ''; }
    main.appendChild(veldenEl([['Onderdeel', it.onderdeel], ['Info', it.info], ['Aangevraagd', door(it.aangevraagdDoor, it.aangevraagdOp)],
      ['Besteld', door(it.besteldDoor, it.besteldOp)], ['Geweigerd', door(it.geweigerdDoor, it.geweigerdOp)], ['Reden weigering', it.weigerreden],
      ['Geleverd', door(it.geleverdDoor, it.geleverdOp)]]));
    if (it.herstelling) {
      var v = herstVan(it), tekst = 'Herstelling ' + herstTekst(it);
      main.appendChild(v.x ? h('button.knop.donker', { type: 'button', text: tekst, onclick: function () { ga('h=' + (v.x.nummer || v.x.id)); } })
        : h('p.uitleg', { text: tekst + ' (niet op dit toestel)' }));
    }
    var acties = L.bestelActies(it, g);
    if (acties.length) main.appendChild(h('div.kop', 'Doen'));
    function knop(soort, tekst, vraag, ok) {
      main.appendChild(h('button.knop.groen', { type: 'button', text: tekst, onclick: function () {
        var b = this; zeker(b, vraag, function () { vast(b, function () { return doe(soort, it, {}); }).then(function (r) { if (!r) return; zetMelding(r.ok ? ok : r.reden, r.ok ? 'ok' : 'bad'); render(); }); });
      } }));
    }
    if (acties.indexOf('bestelling_besteld') >= 0) knop('bestelling_besteld', 'BESTELD', 'Tik opnieuw: besteld', 'Besteld.');
    if (acties.indexOf('bestelling_geleverd') >= 0) knop('bestelling_geleverd', 'GELEVERD', 'Tik opnieuw: geleverd', 'Geleverd.');
    if (acties.indexOf('bestelling_gewijzigd') >= 0) main.appendChild(h('button.knop', { type: 'button', text: 'WIJZIGEN', onclick: function () { ga('bw=' + it.id); } }));
    if (acties.indexOf('bestelling_geweigerd') >= 0) main.appendChild(redenPaneel('bg' + it.id, 'Weigeren', 'GEWEIGERD', 'rood', function (reden) { return doe('bestelling_geweigerd', it, { reden: reden }); }, 'Bestelling geweigerd.'));
    main.appendChild(h('div.kop', 'Tijdlijn'));
    main.appendChild(geschiedenisEl(it));
    return 'Bestelling';
  };

  /* Nieuwe bestelling: #nb=<nieuw ID>.<herstelling-ID of leeg>. Het ID staat in het adres: zo vindt het scherm
     na een herstart (Android sluit de app soms tijdens de camera) het foto-ontwerp terug. */
  SCHERMEN.nb = function (arg) {
    var i = arg.indexOf('.'), id = i < 0 ? arg : arg.slice(0, i), hid = i < 0 ? '' : arg.slice(i + 1), g = gebruiker();
    if (vindB(id)) { verlaat = null; ga('b=' + id, true); return; }
    if (!id || !L.heeftRecht(g, 'Bestelling aanvragen')) { ga('start', true); return; }
    var d = ontwerp('nb' + id, function () { return { onderdeel: '', info: '', ini: '', foto: null }; }), box = h('div');
    // Verlaten zonder BEWAAR: het foto-ontwerp weg. Niet als de app alleen verborgen raakt (de camera),
    // en niet als de aanmelding verliep: na opnieuw aanmelden komt de gebruiker hier terug, met foto en velden.
    verlaat = function () {
      if (document.hidden) return Promise.resolve();
      if (naAanmelden === 'nb=' + arg) { blijft['nb' + id] = 1; return Promise.resolve(); }
      delete blijft['nb' + id];
      return O.wisOntwerp(id).catch(function () {});
    };
    main.appendChild(meldingEl());
    if (hid) main.appendChild(h('div.kop', 'voor ' + herstTekst({ herstelling: hid })));
    main.appendChild(box);
    function teken() {
      box.textContent = '';
      voegToe(box, bestelVelden(d));
      if (g.gedeeld && !tabletIni()) box.appendChild(h('div.veld', h('label', { for: 'nbIni', text: 'Jouw initialen (verplicht)' }),
        h('input', { type: 'text', id: 'nbIni', value: d.ini, maxlength: L.MAX.initialen, autocomplete: 'off', autocapitalize: 'characters', oninput: function () { d.ini = this.value; } })));
      if (!g.gedeeld) {
        if (d.foto) box.appendChild(h('div.fotos', h('div.foto', h('img', { src: blobUrl(d.foto.id + 'k', d.foto.thumb), alt: 'Foto van het onderdeel' }))));
        box.appendChild(h('button.knop.donker', { type: 'button', text: d.foto ? 'Andere foto' : '+ Foto (optioneel)', onclick: function () {
          neemFoto({ id: id, soort: 'bestelfoto', ontwerp: true, klaar: function (rec) {
            // Scherm intussen verlaten (dat wiste het ontwerp al): deze late foto ook weg.
            if (route().naam !== 'nb' || route().arg.split('.')[0] !== id) { O.wisOntwerp(id).catch(function () {}); return; }
            d.foto = rec; render();
          } });
        } }));
      }
    }
    teken();
    if (!g.gedeeld && !d.foto && !d.gezocht) {
      d.gezocht = true;
      O.bestandenVan(id).then(function (recs) {
        var r = recs.filter(function (x) { return x.soort === 'bestelfoto' && x.toestand === 'ontwerp'; }).sort(function (a, b) { return b.ts - a.ts; })[0];
        if (r && !d.foto) { d.foto = r; teken(); }
      }).catch(function () {});
    }
    main.appendChild(h('button.knop.geel', { type: 'button', text: 'BEWAAR', onclick: function () {
      if (fotoBezig) { zetMelding('De foto wordt nog verwerkt. Tik zo opnieuw op BEWAAR.', 'bad'); render(); return; }
      var w = g.gedeeld ? tabletIni() || d.ini : '', data = { _doel: id, onderdeel: d.onderdeel, info: d.info, herstelling: hid, foto: !!d.foto };
      if (g.gedeeld) data.initialen = w;
      // Het ontwerp wordt te-uploaden in dezelfde transactie als de aanvraag.
      var foto = d.foto ? Object.assign({}, d.foto, { toestand: 'te-uploaden', gebruiker: g.naam }) : null;
      vast(this, function () { return doe('bestelling_aangevraagd', null, data, foto ? [foto] : null); }).then(function (r) {
        if (!r) return;
        if (!r.ok) { zetMelding(r.reden, 'bad'); if (g.gedeeld) render(); return; }
        delete ontwerpen['nb' + id]; delete blijft['nb' + id]; verlaat = null;
        if (g.gedeeld) ini = { waarde: L.schoon(w, L.MAX.initialen).toUpperCase(), tot: Date.now() + CONFIG.INITIALEN_MINUTEN * 60000 };
        zetMelding('Bestelling bewaard.', 'ok'); ga('b=' + id, true);
      });
    } }));
    return 'Nieuwe bestelling';
  };

  /* Wijzigen: onderdeel en info; alleen wat echt anders is gaat mee. */
  SCHERMEN.bw = function (id) {
    var it = vindB(id), g = gebruiker();
    if (!it || !L.kanBestelling('bestelling_gewijzigd', it, g).ok) { ga('b=' + id, true); return; }
    var d = ontwerp('bw' + id, function () { return { onderdeel: it.onderdeel || '', info: it.info || '', basis: { onderdeel: it.onderdeel || '', info: it.info || '' } }; });
    main.appendChild(meldingEl());
    voegToe(main, bestelVelden(d));
    main.appendChild(h('button.knop.geel', { type: 'button', text: 'BEWAAR', onclick: function () {
      var data = {};
      ['onderdeel', 'info'].forEach(function (f) { if (d[f] !== d.basis[f]) data[f] = d[f]; });
      vast(this, function () { return doe('bestelling_gewijzigd', it, data); }).then(function (r) {
        if (!r) return;
        if (!r.ok) { zetMelding(r.reden, 'bad'); return; }
        delete ontwerpen['bw' + id]; zetMelding('Bewaard.', 'ok'); terugNaar('b=' + id);
      });
    } }));
    return 'Bestelling wijzigen';
  };

  /* ---------------- Module B: productdata, voorstellen, beoordelen (SPEC deel 12, 16, 19) ---------------- */
  function getalTekst(n) { return String(n).replace('.', ','); }
  // Zoals de app een waarde toont: leeg is "onbekend"; een aantal 0 is "Nee", 2 is "Ja, 2"; een getal met komma en eenheid.
  function waardeTekst(f, w) {
    if (w === '' || w === undefined || w === null) return 'onbekend';
    if (f.type === 'aantal' && typeof w === 'number') return w === 0 ? 'Nee' : 'Ja, ' + w;
    // De eenheid alleen achter een getal: tekst die niet omgezet is (bv. "Geen" in Producten) toont zoals ze er staat (UX-evaluatie, P1).
    return typeof w === 'number' ? getalTekst(w) + (f.type === 'getal' && f.eenheid ? ' ' + f.eenheid : '') : String(w);
  }
  function normW(f, w) { var x = L.veldWaarde(f, w); return x.ok ? x.waarde : w; }   // "ja" in de cel is Ja, zoals het script vergelijkt
  function markeer(tekst, terms) { return ZL.highlight(tekst, terms).map(function (d) { return d.m ? h('mark', { text: d.t }) : d.t; }); }
  // Versheid van de productdata, de reden als het ophalen mislukte, en Ververs.
  function pdBalk() {
    var p = pd(), st = S.toestand, box = h('div');
    if (st.pdFout) box.appendChild(h('div.melding.bad', { text: 'Productdata niet opgehaald: ' + st.pdFout }));
    var oud = p && ZL.isStale(p.opgehaald, Date.now(), CONFIG.STALE_MINUTES * 60000);
    if (oud) box.appendChild(h('div.melding.warn', { text: 'Gegevens van ' + moment(p.opgehaald) + ': mogelijk niet meer actueel. Ververs met verbinding.' }));
    box.appendChild(h('div.pdbalk', h('p.uitleg', { text: st.pdBezig ? 'Productdata ophalen…' : p ? 'Gegevens van ' + moment(p.opgehaald) : 'Nog geen productdata op dit toestel.' }),
      h('button.keuze', { type: 'button', text: 'Ververs', disabled: !!st.pdBezig, onclick: function () { haalPd(true); } })));
    return box;
  }
  function toestandLabel(v) { return h('span.label' + (v.toestand === V.AFGEKEURD ? '.rood' : v.toestand === V.OPEN ? '' : '.groen'), v.toestand); }
  function voorstelRij(v, extra, nietGrijs) {
    var pr = vindProduct(v.sleutel), n = Object.keys(v.velden || {}).length, metaEl = h('span.meta');
    [toestandLabel(v), v.indiener, 'versie ' + v.versie, v.tijdstip ? tijdstip(v.tijdstip) : null, n + (n === 1 ? ' veld' : ' velden'),
      v.wacht ? h('span.label', 'wacht op verzending') : null, extra || null].forEach(function (x) { if (x) metaEl.appendChild(x instanceof Node ? x : h('span', { text: String(x) })); });
    return h('button.rij.p' + (extra && !nietGrijs ? '.grijs' : ''), { type: 'button', onclick: function () { ga('v=' + v.id); } },
      h('span.wat', { text: pr ? pr.klant + ' · ' + pr.product : v.sleutel }), metaEl);
  }
  function productRij(r, terms) {
    var metaEl = h('span.meta');
    [ZL.lijnTekst(r) || null, !r.actief ? h('span.label', 'niet actief') : null, r.inProducten === false ? h('span.label.oranje', 'niet meer in Producten') : null,
      !Object.keys(r.waarden || {}).length ? 'nog geen gegevens' : null].forEach(function (x) { if (x) metaEl.appendChild(x instanceof Node ? x : h('span', { text: x })); });
    return h('button.rij.p' + (r.actief ? '' : '.grijs'), { type: 'button', onclick: function () { ga('p=' + encodeURIComponent(r.sleutel)); } },
      h('span.wat', markeer(r.product || r.sleutel, terms)), metaEl);
  }

  /* Zoeken: zoals Stockzoeker (zoeklogic.js), gegroepeerd per klant, actief eerst. Leeg: de eigen voorstellen. */
  var pZoek = '', pLijn = '', pFocus = false, MAX_TREFFERS = 100;
  SCHERMEN.producten = function () {
    var g = gebruiker(), box = h('div'), balk = pdBalk();
    main.appendChild(meldingEl());
    main.appendChild(balk);
    voegToe(main, teBeoordelenTegel(g));   // op de gsm komt men hier via het menu, niet via Start
    // Nieuwe productdata terwijl iemand typt: balk en treffers bijwerken zonder het zoekveld te vervangen.
    ververs = function () { var nb = pdBalk(); balk.parentNode.replaceChild(nb, balk); balk = nb; lijnKeuze(); teken(); };
    main.appendChild(h('div.veld', h('label', { for: 'pZoek', text: 'Zoeken' }),
      h('input', { type: 'text', id: 'pZoek', value: pZoek, placeholder: 'klant of product', enterkeyhint: 'search', autocomplete: 'off', oninput: function () { pZoek = this.value; teken(); } })));
    // Lijn (beslist door LVH 10-12-2026): de lijnen uit de productlijst, in de volgorde van het tabblad Lijnen. Met een lijn en zonder
    // zoektekst: alle producten van die lijn.
    var lijnVak = h('div');
    main.appendChild(lijnVak);
    function lijnKeuze() {
      var opties = ZL.lijnOpties(pdIndex().rijen, lijnNamen());
      if (pLijn && !opties.some(function (l) { return ZL.fold(l) === ZL.fold(pLijn); })) opties.push(pLijn);
      lijnVak.textContent = '';
      if (!opties.length) return;
      lijnVak.appendChild(h('div.veld', h('label', { for: 'pLijn', text: 'Lijn' }), h('select', { id: 'pLijn', onchange: function () { pLijn = this.value; teken(); } },
        [['', 'Alle lijnen']].concat(opties.map(function (l) { return [l, l]; })).map(function (o) { return h('option', { value: o[0], text: o[1], selected: pLijn === o[0] }); }))));
    }
    lijnKeuze();
    main.appendChild(box);
    function teken() {
      var res = ZL.search(pdIndex().rijen, pZoek);
      if (res.q.kind === 'empty' && pLijn) res.text = pdIndex().rijen.slice().sort(ZL.compareRows);
      var tr = ZL.metLijn(res.text, pLijn);
      box.textContent = '';
      if (res.q.kind === 'empty' && !pLijn) {
        var eigen = voorstellen().filter(function (v) { return L.isEigenVoorstel(v, g); }).sort(function (a, b) { return (b.tijdstip || 0) - (a.tijdstip || 0); });
        if (!eigen.length) { box.appendChild(h('p.uitleg', 'Typ een deel van de klant- of productnaam, of kies een lijn.')); return; }
        box.appendChild(h('div.kop', 'Mijn voorstellen', h('span.n', String(eigen.length))));
        eigen.forEach(function (v) { box.appendChild(voorstelRij(v)); });
        return;
      }
      if (!tr.length) { box.appendChild(h('div.leeg', 'Niets gevonden.')); return; }
      box.appendChild(h('p.uitleg', tr.length > MAX_TREFFERS ? 'Eerste ' + MAX_TREFFERS + ' van ' + tr.length + ' producten: typ verder om te verfijnen.' : tr.length + (tr.length === 1 ? ' product' : ' producten')));
      ZL.groupByKlant(tr.slice(0, MAX_TREFFERS)).forEach(function (gr) {
        box.appendChild(h('div.kop', h('span', markeer(gr.klant, res.q.terms))));
        gr.rows.forEach(function (r) { box.appendChild(productRij(r, res.q.terms)); });
      });
    }
    teken();
    if (pFocus) { pFocus = false; setTimeout(function () { var z = $('pZoek'); if (z) z.focus(); }, 0); }
    return 'Productdata';
  };

  /* Product: de velden uit Velden in hun volgorde en groep, wie laatst wijzigde, de voorstellen, en VOORSTEL. */
  function pdVeldenEl(rijen) {
    var dl = h('dl.velden');
    rijen.forEach(function (r) { dl.appendChild(h('dt', { text: r[0] })); dl.appendChild(h('dd' + (r[2] ? '.onb' : ''), { text: r[1] })); });
    return dl;
  }
  function perGroep(velden) {
    var groepen = [], per = {};
    velden.forEach(function (f) { var gn = f.groep || ''; if (!per[gn]) { per[gn] = []; groepen.push(gn); } per[gn].push(f); });
    return groepen.map(function (gn) { return { naam: gn, velden: per[gn] }; });
  }
  SCHERMEN.p = function (sleutel) {
    var pr = vindProduct(sleutel), g = gebruiker();
    main.appendChild(meldingEl());
    main.appendChild(pdBalk());
    if (!pr) { main.appendChild(h('div.leeg', { text: 'Product "' + sleutel + '" staat niet op dit toestel. Ververs met verbinding.' })); return 'Product'; }
    main.appendChild(h('div.kopblok', h('span.nr.lang', { text: pr.product || pr.sleutel }),
      !pr.actief ? h('span.label', 'niet actief') : null, pr.inProducten === false ? h('span.label.oranje', 'niet meer in Producten') : null));
    main.appendChild(h('p.uitleg', { text: pr.klant + ' · ' + (ZL.lijnTekst(pr) ? 'lijn ' + ZL.lijnTekst(pr) + ' · ' : '') + (pr.door ? 'laatst gewijzigd door ' + pr.door + (pr.op ? ', ' + tijdstip(pr.op) : '') : 'nog geen technische gegevens') }));
    perGroep(pdVelden().filter(function (f) { return f.actief; })).forEach(function (gr) {
      if (gr.naam) main.appendChild(h('div.kop', gr.naam));
      main.appendChild(pdVeldenEl(gr.velden.map(function (f) { var w = pr.waarden[f.naam]; return [f.naam, waardeTekst(f, w), w === undefined || w === '']; })));
    });
    var k = L.normKey(pr.sleutel), vs = voorstellen().filter(function (v) {
      return L.normKey(v.sleutel) === k && (L.isEigenVoorstel(v, g) || (v.toestand === V.OPEN && L.heeftRecht(g, 'Reviewen')));
    });
    if (vs.length) { main.appendChild(h('div.kop', 'Voorstellen', h('span.n', String(vs.length)))); vs.forEach(function (v) { main.appendChild(voorstelRij(v)); }); }
    if (L.kanVoorstel('voorstel_ingediend', null, g).ok) main.appendChild(h('button.knop.geel', { type: 'button', text: 'VOORSTEL', onclick: function () { ga('vs=' + encodeURIComponent(pr.sleutel)); } }));
    return 'Product';
  };

  /* Voorstel: formulier uit Velden. Alleen wat de gebruiker aanraakt staat in d.w. "oud" (d.oud) is wat de indiener zag: de waarde
     op het toestel toen hij het veld wijzigde, of bij een bewerking het "oud" van het voorstel. Verschilt dat van wat nu op het
     toestel staat, dan toont het veld "nu: …"; wie het dan wijzigt, vertrekt van die waarde (zo lost een bewerking een conflict op). */
  function magBewerken(v, g) {
    if (!g.gedeeld || tabletIni()) return L.kanVoorstel('voorstel_gewijzigd', v, g, tabletIni()).ok;
    return v.toestand === V.OPEN && L.isEigenVoorstel(v, g) && L.heeftRecht(g, 'Melden');   // de initialen vraagt het formulier
  }
  function voorstelScherm(pr, v) {
    var g = gebruiker(), sl = 'vs' + (v ? v.id : L.normKey(pr.sleutel)), cur = pr.waarden || {}, hier = location.hash.slice(1);
    var d = ontwerp(sl, function () {
      var b = meta().vsOntwerp, w = {}, oud = {};
      if (b && b.sl === sl && b.naam === g.naam && Date.now() - b.ts < 86400000) return b.d;   // na een herstart: het half ingevulde voorstel van vóór de achtergrond (hoogstens een dag oud)
      if (v) Object.keys(v.velden).forEach(function (n) { w[n] = v.velden[n].nieuw; oud[n] = v.velden[n].oud; });   // een bewerking stuurt de hele set opnieuw
      return { id: v ? v.id : N.nieuwId(), w: w, oud: oud, ini: g.gedeeld ? tabletIni() : '', kz: '', van: '' };
    });
    // Een voorstel gaat pas mee bij VERSTUREN. Wat al ingevuld is: naar schijf als de app verborgen raakt (Android sluit ze
    // soms af), en bewaard bij een verlopen aanmelding (zoals een nieuwe bestelling). Wie het scherm zelf verlaat, laat het vallen.
    function bewaarOntwerp(x) { meta().vsOntwerp = x; return O.zetMeta('vsOntwerp', x).catch(function () {}); }
    verlaat = function () {
      if (document.hidden) return bewaarOntwerp({ sl: sl, naam: g.naam, ts: Date.now(), d: d });
      if (naAanmelden === hier) { blijft[sl] = 1; return Promise.resolve(); }
      delete blijft[sl];
      return bewaarOntwerp(null);
    };
    function zieNu(n) { d.oud[n] = cur.hasOwnProperty(n) ? cur[n] : ''; }   // het veld wijzigt nu: oud is wat het formulier toont
    function waarde(n) { return d.w.hasOwnProperty(n) ? d.w[n] : cur.hasOwnProperty(n) ? cur[n] : ''; }
    function anders(f) { return d.w.hasOwnProperty(f.naam) && !L.zelfdeWaarde(normW(f, d.w[f.naam]), normW(f, cur[f.naam])); }
    main.appendChild(meldingEl());
    main.appendChild(h('div.kopblok', h('span.nr.lang', { text: pr.product || pr.sleutel }), v ? h('span.label', 'versie ' + v.versie) : null));
    main.appendChild(h('p.uitleg', { text: pr.klant + ' · alleen wat je wijzigt, gaat mee in het voorstel.' }));
    var vorm = h('div'), nr = 0;
    function invoer(f) {
      var id = 'vf' + (nr++), w = waarde(f.naam), lab = h('label', { for: id });
      function etiket() {
        var nuAnders = d.oud.hasOwnProperty(f.naam) && !L.zelfdeWaarde(normW(f, d.oud[f.naam]), normW(f, cur[f.naam]));
        lab.textContent = f.naam + (f.eenheid ? ' (' + f.eenheid + ')' : '') + (anders(f) ? ' · gewijzigd' : '') + (nuAnders ? ' · nu: ' + waardeTekst(f, cur[f.naam]) : '');
      }
      function zet(x) { d.w[f.naam] = x; zieNu(f.naam); etiket(); }
      etiket();
      if (f.type === 'J/N' || f.type === 'keuze') {
        var opties = (f.type === 'J/N' ? ['Ja', 'Nee'] : f.toegelaten || []).concat(['']), nu = normW(f, w);
        return h('div.veld', h('span.lbl', { text: lab.textContent }), h('div.rooster' + (opties.length === 3 ? '.drie' : opties.length === 2 ? '.twee' : ''), opties.map(function (o) {
          return h('button.keuze' + (L.zelfdeWaarde(nu, o) ? '.aan' : ''), { type: 'button', text: o || 'Onbekend', onclick: function () { zet(o); teken(); } });
        })));
      }
      var tekst = typeof w === 'number' ? getalTekst(w) : String(w), el;
      if (f.type === 'lange tekst') el = h('textarea', { id: id, value: tekst, maxlength: L.MAX.tekst, oninput: function () { zet(this.value); } });
      else el = h('input', { type: 'text', id: id, value: tekst, autocomplete: 'off', maxlength: L.MAX.tekst,
        inputmode: f.type === 'getal' ? 'decimal' : f.type === 'aantal' ? 'numeric' : null,
        placeholder: f.type === 'getal' ? 'bv. 8,5' + (typeof f.min === 'number' && typeof f.max === 'number' ? ' · ' + f.min + ' tot ' + f.max : '') : f.type === 'aantal' ? '0 = nee' : '',
        // Een decimale punt ("8.5") wordt een komma; een punt met drie cijfers blijft het duizendtal ("1.200").
        oninput: function () { zet(f.type === 'getal' ? this.value.replace(/^(\s*-?\d+)\.(\d{1,2})(\s*[^\d.,]*)$/, '$1,$2$3') : this.value); } });
      return h('div.veld', lab, el);
    }
    function teken() {
      vorm.textContent = ''; nr = 0;
      perGroep(pdVelden().filter(function (f) { return f.actief; })).forEach(function (gr) {
        if (gr.naam) vorm.appendChild(h('div.kop', gr.naam));
        gr.velden.forEach(function (f) { vorm.appendChild(invoer(f)); });
      });
    }
    // Kopiëren van een ander product: de ingevulde waarden van dat product komen in het formulier (vertrekpunt, na te kijken).
    var kBox = h('div');
    function kTeken() {
      var res = ZL.search(pdIndex().rijen, d.kz);
      kBox.textContent = '';
      if (d.van) kBox.appendChild(h('p.uitleg', { text: 'Overgenomen van ' + d.van + '.' }));
      res.text.filter(function (r) { return L.normKey(r.sleutel) !== L.normKey(pr.sleutel) && Object.keys(r.waarden || {}).length; }).slice(0, 8).forEach(function (r) {
        kBox.appendChild(h('button.rij.p', { type: 'button', onclick: function () {
          var n = 0;
          pdVelden().forEach(function (f) { var x = r.waarden[f.naam]; if (f.actief && x !== undefined && x !== '') { d.w[f.naam] = x; zieNu(f.naam); n++; } });
          d.van = r.klant + ' · ' + r.product; d.kz = '';
          zetMelding(n + (n === 1 ? ' waarde' : ' waarden') + ' overgenomen van ' + d.van + '. Kijk ze na voor je verstuurt.', 'ok');
          render();
        } }, h('span.wat', markeer(r.klant + ' · ' + r.product, res.q.terms))));
      });
    }
    main.appendChild(h('div.paneel', h('details', h('summary', 'Kopiëren van een ander product'),
      h('div.veld', h('label', { for: 'vsKop', text: 'Zoek het product' }),
        h('input', { type: 'text', id: 'vsKop', value: d.kz, placeholder: 'klant of product', enterkeyhint: 'search', autocomplete: 'off', oninput: function () { d.kz = this.value; kTeken(); } })),
      kBox)));
    kTeken();
    main.appendChild(vorm);
    teken();
    var weg = L.voorstelInzending(d.w, d.oud, pdVelden()).weg;
    if (weg.length) main.appendChild(h('div.melding.warn', { text: 'Valt weg uit het voorstel (niet meer actief in Velden): ' + weg.join(', ') + '.' }));
    if (g.gedeeld) main.appendChild(h('div.veld', h('label', { for: 'vsIni', text: 'Jouw initialen (verplicht)' }),
      h('input', { type: 'text', id: 'vsIni', value: d.ini, maxlength: L.MAX.initialen, autocomplete: 'off', autocapitalize: 'characters', oninput: function () { d.ini = this.value; } })));
    main.appendChild(h('button.knop.geel', { type: 'button', text: v ? 'BEWERKING VERSTUREN' : 'VOORSTEL VERSTUREN', onclick: function () {
      var velden = L.voorstelInzending(d.w, d.oud, pdVelden()).velden;
      var data = v ? { velden: velden } : { _doel: d.id, sleutel: pr.sleutel, velden: velden };
      if (g.gedeeld) data.initialen = d.ini;
      vast(this, function () { return doe(v ? 'voorstel_gewijzigd' : 'voorstel_ingediend', v ? vindVoorstel(v.id) || v : null, data); }).then(function (r) {
        if (!r) return;
        if (!r.ok) { zetMelding(r.reden, 'bad'); return; }
        delete ontwerpen[sl]; delete blijft[sl]; verlaat = null; bewaarOntwerp(null);
        if (g.gedeeld) ini = { waarde: L.schoon(d.ini, L.MAX.initialen).toUpperCase(), tot: Date.now() + CONFIG.INITIALEN_MINUTEN * 60000 };
        zetMelding(v ? 'Voorstel bewerkt. Het wordt verzonden.' : 'Voorstel bewaard. Het wordt verzonden.', 'ok');
        terugNaar(v ? 'v=' + v.id : 'p=' + encodeURIComponent(pr.sleutel));
      });
    } }));
    return v ? 'Voorstel bewerken' : 'Voorstel';
  }
  SCHERMEN.vs = function (sleutel) {
    var pr = vindProduct(sleutel);
    if (!pr || !L.kanVoorstel('voorstel_ingediend', null, gebruiker()).ok) { ga(pr ? 'p=' + encodeURIComponent(pr.sleutel) : 'producten', true); return; }
    return voorstelScherm(pr, null);
  };
  SCHERMEN.vb = function (id) {
    var v = vindVoorstel(id), pr = v && vindProduct(v.sleutel);
    if (!pr || !magBewerken(v, gebruiker())) { ga(v ? 'v=' + id : 'producten', true); return; }
    return voorstelScherm(pr, v);
  };

  /* Te beoordelen: alle open voorstellen (zoals het getal op de tegel); de eigen met een label (ook die mag je zelf beoordelen). */
  SCHERMEN.beoordelen = function () {
    var g = gebruiker(), open = voorstellen().filter(function (v) { return v.toestand === V.OPEN; }).sort(function (a, b) { return (a.tijdstip || 0) - (b.tijdstip || 0); });
    main.appendChild(meldingEl());
    main.appendChild(pdBalk());
    main.appendChild(h('div.kop', 'Te beoordelen', h('span.n', String(open.length))));
    if (!open.length) main.appendChild(h('div.leeg', 'Geen open voorstellen.'));
    open.forEach(function (v) { var iw = inWachtrij(v); main.appendChild(voorstelRij(v, iw ? h('span.label.oranje', 'jouw beoordeling wacht') : L.isEigenVoorstel(v, g) ? h('span.label', 'door jou ingediend') : null, !iw)); });
    return 'Te beoordelen';
  };

  /* Een voorstel: oud naast nieuw per veld. Beoordelen gaat met verbinding rechtstreeks (een conflict is meteen te zien);
     zonder verbinding, of als het antwoord uitblijft, in de wachtrij (Sync.beoordeelLater). De server beslist dan bij aankomst
     op dezelfde manier: de eerste beoordeling wint, de versie en de basiswaarden moeten nog kloppen. */
  var conflicten = {}, beoordeelt = {};   // voorstel-ID → { versie, lijst } van het laatste antwoord 'conflict' · → true zolang het antwoord uitblijft
  function zetVoorstel(nv) {
    var p = pd();
    if (!p || !nv) return Promise.resolve();
    var lijst = p.voorstellen.some(function (x) { return x.id === nv.id; }) ? p.voorstellen.map(function (x) { return x.id === nv.id ? nv : x; }) : p.voorstellen.concat([nv]);
    return O.zetMeta('productdata', Object.assign({}, p, { voorstellen: lijst })).then(function () { return S.gewijzigd(true); }).catch(function () {});
  }
  function inWachtrij(v) { return (meta().beoordelingen || []).filter(function (b) { return b.id === v.id; })[0] || null; }
  function nietDoor(v) { return (meta().beoordelingenGeweigerd || []).filter(function (b) { return b.id === v.id && b.gebruiker === wieNaam(); })[0] || null; }
  function nietDoorEl(nd) {
    return h('div.melding.bad', h('span', { text: 'Je beoordeling (' + nd.besluit + ', zonder verbinding) van ' + (nd.product || 'dit voorstel') + ' ging niet door: ' + nd.reden + ' ' }),
      h('button.knop.donker', { type: 'button', text: 'GELEZEN', onclick: function () { var b = this; vast(b, function () { return S.wisBeoordelingGeweigerd(nd.id); }).then(render); } }));
  }
  function beoordeelLater(v, besluit, reden) {
    var pr = vindProduct(v.sleutel);
    return S.beoordeelLater({ id: v.id, versie: v.versie, besluit: besluit, reden: reden || '', gebruiker: wieNaam(), ts: Date.now(), product: pr ? pr.product : v.sleutel })
      .then(function () { return { ok: true, wacht: true }; }, function (e) { return { ok: false, reden: 'Bewaren op het toestel mislukt: ' + (e && e.message || e) }; });
  }
  function beoordeelNu(v, besluit, reden) {
    var i = instellingen(), s = S.sessieVan(wieNaam());
    if (!s) return Promise.resolve({ ok: false, reden: N.foutTekst('sessie') });
    if (besluit === 'afgekeurd' && !L.schoon(reden, L.MAX.reden)) return Promise.resolve({ ok: false, reden: 'Geef de reden van de afkeuring.' });
    if (navigator.onLine === false) return beoordeelLater(v, besluit, reden);
    beoordeelt[v.id] = true;
    return N.postJson(i.url, { key: i.key, actie: 'beoordelen', gebruiker: wieNaam(), sessie: s.sessie, toestel: i.toestel, id: v.id, versie: v.versie, besluit: besluit, reden: reden || '' }, 60000).then(function (r) {
      delete beoordeelt[v.id];
      // Geen antwoord: in de wachtrij. Kwam de eerste poging toch aan, dan antwoordt de server bij de herhaling 'al gedaan'.
      if (r.error === 'netwerk') return beoordeelLater(v, besluit, reden);
      if (r.error === 'conflict') conflicten[v.id] = { versie: v.versie, lijst: r.conflicten || [] }; else delete conflicten[v.id];
      if (r.ok && r.voorstel) beoordeeld[v.id] = r.voorstel;
      var klaar = r.ok || (r.error === 'versie' && r.voorstel) ? zetVoorstel(r.voorstel) : Promise.resolve();
      return klaar.then(function () {
        if (r.ok || /^(conflict|versie|toestand|onbekend)$/.test(r.error)) S.productdata();   // de nieuwe waarden, of wat er nu staat (al beoordeeld, weg)
        if (r.ok || r.error === 'sessie') S.flush();   // het getal Te beoordelen; een verlopen sessie
        if (r.ok) return { ok: true };
        var eigen = /^(invoer|recht|toestand|vierogen|versie|conflict|onbekend)$/.test(r.error);
        return { ok: false, reden: eigen && r.detail ? String(r.detail) : N.foutTekst(r.error).replace(/: nieuwe poging volgt$/, '') + (r.detail && r.error !== 'netwerk' ? ' (' + String(r.detail) + ')' : '') };
      });
    });
  }
  SCHERMEN.v = function (id) {
    var v = vindVoorstel(id), g = gebruiker();
    main.appendChild(meldingEl());
    main.appendChild(pdBalk());
    if (!v) {
      var ndw = nietDoor({ id: id });
      if (ndw) main.appendChild(nietDoorEl(ndw));
      main.appendChild(h('div.leeg', ndw ? 'Het voorstel is niet meer open en staat daarom niet meer op dit toestel.' : 'Dit voorstel staat niet op dit toestel. Ververs met verbinding.'));
      return 'Voorstel';
    }
    var pr = vindProduct(v.sleutel), cur = pr ? pr.waarden : {}, open = v.toestand === V.OPEN, nuAnders = [];
    main.appendChild(h('div.kopblok', h('span.nr.lang', { text: pr ? pr.product : v.sleutel }), toestandLabel(v), v.wacht ? h('span.label', 'wacht op verzending') : null));
    if (pr) main.appendChild(h('p.uitleg', { text: pr.klant }));
    main.appendChild(veldenEl([['Indiener', v.indiener], ['Versie', v.versie], ['Laatste handeling', tijdstip(v.tijdstip)], ['Beoordeeld door', v.reviewer], ['Reden', v.reden]]));
    main.appendChild(h('div.kop', 'Oud → nieuw'));
    var dl = h('dl.velden');
    Object.keys(v.velden || {}).forEach(function (n) {
      var f = veldVan(n), x = v.velden[n], a = (v.aanpassingen || {})[n], nu = normW(f, cur[n]);
      var anders = open && !L.zelfdeWaarde(nu, x.oud) && !L.zelfdeWaarde(nu, x.nieuw);
      if (anders) nuAnders.push(n);
      dl.appendChild(h('dt', { text: n }));
      dl.appendChild(h('dd', h('span.was', { text: waardeTekst(f, x.oud) }), ' → ', h('b', { text: waardeTekst(f, a ? a.reviewer : x.nieuw) }),
        a ? h('span.was', { text: ' (voorstel: ' + waardeTekst(f, a.voorstel) + ')' }) : null,
        anders ? h('div', h('span.label.oranje', { text: 'nu: ' + waardeTekst(f, cur[n]) })) : null));
    });
    main.appendChild(dl);
    var c = conflicten[v.id];
    if (open && c && c.versie === v.versie && c.lijst.length) main.appendChild(h('div.melding.bad', { text: 'Niet goedgekeurd: intussen gewijzigd in Technische data, er is niets geschreven. '
      + c.lijst.map(function (x) { var f = veldVan(x.veld); return x.veld + ': voorstel ging uit van ' + waardeTekst(f, x.oud) + ', nu ' + waardeTekst(f, x.nu) + ', nieuw ' + waardeTekst(f, x.nieuw); }).join(' · ') + '.' }));
    else if (nuAnders.length) main.appendChild(h('div.melding.warn', { text: 'Intussen gewijzigd in Technische data: ' + nuAnders.join(', ') + '. Goedkeuren geeft een conflict; afkeuren kan, of de indiener bewerkt het voorstel.' }));

    if (magBewerken(v, g)) main.appendChild(h('button.knop', { type: 'button', text: 'BEWERKEN', onclick: function () { ga('vb=' + v.id); } }));
    var kb = L.kanBeoordelen(v, g);
    var nd = nietDoor(v), iw = inWachtrij(v);
    if (nd) main.appendChild(nietDoorEl(nd));
    if (iw) {
      main.appendChild(h('div.kop', 'Beoordelen'));
      main.appendChild(h('div.melding.warn', { text: 'Je beoordeling (' + iw.besluit + (iw.reden ? ': ' + iw.reden : '') + ') wacht op verbinding sinds ' + uur(iw.ts) + '. '
        + 'Bij verzending kijkt de server na of het voorstel nog open is, niet bewerkt werd en de waarden in Technische data niet gewijzigd zijn. Zo niet, dan gaat ze niet door.' }));
      main.appendChild(h('button.knop.donker', { type: 'button', text: 'BEOORDELING INTREKKEN', onclick: function () {
        var b = this; vast(b, function () { return S.trekBeoordelingIn(v.id); }).then(function (weg) {
          zetMelding(weg ? 'Beoordeling ingetrokken.' : 'Intrekken lukt nu niet: ze is onderweg.', weg ? 'ok' : 'bad'); render();
        });
      } }));
    } else if (kb.ok && !v.wacht) {
      var online = navigator.onLine !== false && !!instellingen().url;
      main.appendChild(h('div.kop', 'Beoordelen'));
      if (!online) main.appendChild(h('p.uitleg', 'Geen verbinding: je beoordeling gaat in de wachtrij. De eerste beoordeling die aankomt, wint. Is het voorstel intussen beoordeeld of bewerkt, of zijn de waarden in Technische data gewijzigd, dan gaat ze niet door en zie je waarom.'));
      main.appendChild(h('button.knop.groen', { type: 'button', text: beoordeelt[v.id] ? 'BEZIG…' : 'GOEDKEUREN', disabled: !!beoordeelt[v.id], onclick: function () {
        var b = this; zeker(b, 'Tik opnieuw om goed te keuren', function () {
          vast(b, function () { return beoordeelNu(v, 'goedgekeurd'); }).then(function (r) { if (!r) return; zetMelding(r.wacht ? 'Goedkeuring staat in de wachtrij.' : r.ok ? 'Goedgekeurd: de waarden staan in Technische data.' : r.reden, r.wacht ? 'warn' : r.ok ? 'ok' : 'bad'); render(); });
        });
      } }));
      main.appendChild(redenPaneel('vk' + v.id, 'Afkeuren', 'AFKEUREN', 'rood', function (reden) {
        return beoordeelNu(v, 'afgekeurd', reden).then(function (r) { if (!r.ok || r.wacht) setTimeout(render, 0); return r; });   // bv. een nieuwe versie tonen
      }, online ? 'Voorstel afgekeurd.' : 'Afkeuring staat in de wachtrij.'));
    }
    return 'Voorstel';
  };

  /* ---------------- ⚙ ---------------- */
  function dlgMsg(t, c) { $('dlgmsg').textContent = t; $('dlgmsg').className = c || ''; }
  /* ---------------- Nieuwe versie: zoeken en bijwerken (sinds 0.5.2) ---------------- */
  // De service worker installeert een nieuwe versie op de achtergrond en laat ze wachten (sw.js). ⚙ toont dat en
  // Bijwerken laat ze overnemen. Instellingen (localStorage) en gegevens (IndexedDB) worden daarbij niet aangeraakt.
  var swReg = null, swNieuw = '', swLaatst = 0, herlaadNodig = false, swZoekt = false, swMislukt = false;
  function volgSw(reg) {
    function volg(w) {
      if (!w) return;
      w.addEventListener('statechange', function () {
        if (w.state === 'installed') vraagVersie(w);
        if (w.state === 'redundant' && !reg.waiting) { swMislukt = true; swZoekt = false; renderBalk(); vulVersie(); }   // bv. gemengde set van GitHub
      });
    }
    if (reg.waiting) vraagVersie(reg.waiting);
    volg(reg.installing);
    reg.addEventListener('updatefound', function () { swMislukt = false; volg(reg.installing); vulVersie(); });
  }
  function vraagVersie(w) {
    var k = new MessageChannel();
    k.port1.onmessage = function (e) { swNieuw = (e.data && e.data.versie) || '?'; swZoekt = false; renderBalk(); vulVersie(); };
    w.postMessage({ actie: 'versie' }, [k.port2]);
    setTimeout(function () { if (!swNieuw && swReg && swReg.waiting === w) { swNieuw = '?'; renderBalk(); vulVersie(); } }, 3000);   // een oude worker antwoordt niet
  }
  function zoekUpdate(nu) {
    if (!swReg || (!nu && Date.now() - swLaatst < 30 * 60000)) return Promise.resolve();
    swLaatst = Date.now(); swZoekt = true; swMislukt = false; vulVersie();
    return swReg.update().catch(function () {}).then(function () {
      setTimeout(function () { if (!swReg.installing) { swZoekt = false; vulVersie(); } }, 1500);
    });
  }
  function bijwerkenKan() {
    if (opn) return 'Er loopt een opname. Stop ze eerst.';
    if (fotoBezig) return 'Er wordt een foto verwerkt. Wacht even.';
    if (S.toestand.bezig) return 'Er wordt verzonden of opgehaald. Probeer zo opnieuw.';
    return '';
  }
  function herlaadAlsKlaar() { if (herlaadNodig && !opn && !fotoBezig) location.reload(); }
  function vulVersie() {
    var el = $('sVersie'); if (!el) return;
    var t = 'Deze app: v' + CONFIG.APP_VERSION + '. ';
    if (!swReg) t += 'Bijwerken kan hier niet (geen service worker, bv. zonder https).';
    else if (swReg.waiting) t += 'Nieuwe versie klaar: v' + (swNieuw || '…') + '. Tik op Bijwerken.';
    else if (swReg.installing || swZoekt) t += 'Nieuwe versie zoeken of laden…';
    else if (swMislukt) t += 'Er staat een nieuwe versie online, maar nog niet volledig (GitHub verspreidt ze nog). Probeer over ±10 minuten opnieuw.';
    else t += 'Dit is de nieuwste versie die gevonden is' + (swLaatst ? ' (gezocht om ' + moment(swLaatst) + ').' : '.');
    el.textContent = t;
    $('sUpd').hidden = !(swReg && swReg.waiting);
    $('sZoekUpd').disabled = !swReg || swZoekt;
  }
  $('sZoekUpd').addEventListener('click', function () { zoekUpdate(true); });
  $('sUpd').addEventListener('click', function () {
    var w = swReg && swReg.waiting, waarom = bijwerkenKan();
    if (!w) { vulVersie(); return; }
    if (waarom) { dlgMsg(waarom, 'bad'); return; }
    var n = S.snap.wachtrij.length + S.bestanden.filter(function (b) { return b.toestand === 'te-uploaden'; }).length;
    var b = this;
    zeker(b, n ? 'Tik opnieuw: bijwerken (' + n + ' nog te verzenden, dat blijft)' : 'Tik opnieuw om bij te werken', function () {
      b.disabled = true; dlgMsg('Bijwerken… de app herlaadt zo.', 'ok');
      herlaadNodig = true;
      w.postMessage({ actie: 'bijwerken' });
      // Neemt de worker na 5 s nog niet over (bv. een worker van vóór 0.5.2 die dit bericht niet kent): uitleg.
      setTimeout(function () { if (swReg && swReg.waiting === w) { b.disabled = false; dlgMsg('De wachtende versie reageert niet. Sluit de app één keer volledig (ook uit recente apps) en open ze opnieuw.', 'bad'); } }, 5000);
    });
  });

  function vulInstellingen() {
    if (!vulInstellingen.open) {
      vulInstellingen.open = true;
      $('sKey').value = inst.key || ''; $('sUrl').value = inst.url || ''; $('sToestel').value = inst.toestel || ''; $('sMin').value = inst.min || CONFIG.REFRESH_MINUTES;
      dlgMsg('');
      zoekUpdate(false);
    }
    vulVersie();
    var s = server(), w = S.snap.wachtrij, gw = S.snap.geweigerd, b = S.bestanden;
    var mb = b.reduce(function (t, x) { return t + x.grootte; }, 0) / 1048576, nOp = b.filter(function (x) { return x.soort === 'opname'; }).length;
    $('sData').textContent = (s ? s.concepten.length + ' concepten, ' + s.herstellingen.length + ' herstellingen, ' + (s.bestellingen || []).length + ' bestellingen, opgehaald ' + moment(meta().opgehaald || s.opgehaald) + '. ' : 'Nog geen gegevens. ')
      + (b.length - nOp) + " foto's en " + nOp + (nOp === 1 ? ' opname' : ' opnames') + ' op het toestel (' + mb.toFixed(1) + ' MB), waarvan ' + b.filter(function (x) { return x.toestand === 'te-uploaden'; }).length + ' nog te verzenden.';
    var opslagEl = h('span'); $('sData').appendChild(opslagEl);
    if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(function (e) { opslagEl.textContent = ' Opslag van de app: ' + ((e.usage || 0) / 1048576).toFixed(1) + ' MB.'; }).catch(function () {});
    var regels = [];
    if (S.toestand.fout) regels.push('FOUT      ' + S.toestand.fout);   // de statusregel is te kort voor een reden van de server
    w.forEach(function (e) { regels.push('WACHT     ' + new Date(e.ts).toISOString() + ' ' + e.soort + ' ' + e.doel + ' (' + e.gebruiker + ') ' + JSON.stringify(e.data)); });
    b.filter(function (x) { return x.toestand === 'te-uploaden'; }).forEach(function (x) { regels.push((x.soort === 'opname' ? 'OPNAME    ' : 'FOTO      ') + x.soort + ' ' + x.doel + ' (' + x.gebruiker + ')'); });
    (meta().beoordelingen || []).forEach(function (b) { regels.push('BEOORDEEL ' + new Date(b.ts).toISOString() + ' ' + b.besluit + ' ' + b.id + ' versie ' + b.versie + ' (' + b.gebruiker + ')' + (b.reden ? ' reden: ' + b.reden : '')); });
    (meta().beoordelingenGeweigerd || []).forEach(function (b) { regels.push('GEWEIGERD ' + new Date(b.ts).toISOString() + ' beoordeling ' + b.besluit + ' ' + b.id + ' (' + b.gebruiker + '): [' + b.code + '] ' + b.reden); });
    gw.forEach(function (e) { regels.push('GEWEIGERD ' + new Date(e.ts).toISOString() + ' ' + e.soort + ' ' + e.doel + ' (' + e.gebruiker + '): [' + e.code + '] ' + e.reden + ' ' + JSON.stringify(e.data)); });
    b.filter(function (x) { return x.toestand === 'geweigerd'; }).forEach(function (x) { regels.push('GEWEIGERD ' + (x.soort === 'opname' ? 'opname ' : 'foto ') + x.soort + ' ' + x.doel + ' (' + x.gebruiker + '): ' + x.fout); });
    $('sQueue').value = regels.length ? regels.join('\n') : 'Niets: alles is verzonden.';
    var g = gebruiker();
    $('sWie').textContent = g ? 'Aangemeld als ' + g.naam + ' (' + (g.rechten.join(', ') || 'alleen lezen') + ').' : 'Niemand aangemeld.';
    $('sAfmelden').disabled = !g;
  }
  function leesDlg() {
    inst.key = $('sKey').value.trim(); inst.url = $('sUrl').value.trim(); inst.toestel = $('sToestel').value.trim() || inst.toestel;
    var m = parseInt($('sMin').value, 10); inst.min = m > 0 && m <= 1440 ? m : CONFIG.REFRESH_MINUTES;
    gebruikersGeladen = false;
    return bewaarInst();
  }
  $('sSave').addEventListener('click', function () { dlgMsg(leesDlg() ? 'Bewaard.' : 'Bewaren mislukt.', 'ok'); S.flush(); });
  $('sClose').addEventListener('click', function () { if (history.length > 1) history.back(); else ga('start', true); });
  $('sTest').addEventListener('click', function () {
    leesDlg(); var i = instellingen();
    if (!i.url || !i.key) { dlgMsg('Vul eerst sleutel en adres in.', 'bad'); return; }
    dlgMsg('Testen…');
    N.postJson(i.url, { key: i.key, actie: 'ping' }).then(function (r) {
      if (r.ok && r.pong) { dlgMsg('Verbinding in orde. Script v' + r.versie + (r.versie !== L.VERSIE ? ' (app v' + L.VERSIE + ': versies verschillen)' : '') + '.', r.versie === L.VERSIE ? 'ok' : 'bad'); S.flush(); }
      else dlgMsg(r.error === 'netwerk' ? 'Geen antwoord. Controleer de wifi, het adres, en of de web-app gepubliceerd is voor "Iedereen".' : N.foutTekst(r.error), 'bad');
    });
  });
  $('sFetch').addEventListener('click', function () { leesDlg(); dlgMsg('Ophalen…'); S.flush().then(function () { dlgMsg(S.toestand.fout || 'Opgehaald.', S.toestand.fout ? 'bad' : 'ok'); }); });
  $('sClear').addEventListener('click', function () {
    var b = this; zeker(b, 'Tik opnieuw om de cache te wissen', function () {
      O.wisCache().then(function () { urls = {}; return S.gewijzigd(true); }).then(function () { dlgMsg('Cache gewist. Ophalen…', 'ok'); return S.flush(); }).then(function () { vulInstellingen(); });
    });
  });
  $('sCopy').addEventListener('click', function () {
    var t = $('sQueue').value;
    try { navigator.clipboard.writeText(t).then(function () { dlgMsg('Gekopieerd.', 'ok'); }, function () { $('sQueue').select(); dlgMsg('Selecteer en kopieer de tekst.', 'bad'); }); }
    catch (e) { $('sQueue').select(); dlgMsg('Selecteer en kopieer de tekst.', 'bad'); }
  });
  $('sRetry').addEventListener('click', function () {
    if (!aantalGeweigerd()) { dlgMsg('Er is niets geweigerd.', 'ok'); return; }
    O.opnieuw(N.nieuwId).then(function () { return S.gewijzigd(true); }).then(function () { dlgMsg('Opnieuw in de wachtrij.', 'ok'); S.flush(); });
  });
  $('sDropRej').addEventListener('click', function () {
    var b = this; zeker(b, 'Tik opnieuw: geweigerde definitief wissen', function () { O.wisGeweigerd().then(function () { return S.wisBeoordelingGeweigerd(''); }).then(function () { dlgMsg('Geweigerde gewist.', 'ok'); }); });
  });
  $('sAfmelden').addEventListener('click', function () {
    var naam = wieNaam(), n = S.snap.wachtrij.filter(function (e) { return e.gebruiker === naam; }).length + S.bestanden.filter(function (b) { return b.toestand === 'te-uploaden' && b.gebruiker === naam; }).length;
    if (n) { dlgMsg('Eerst verzenden: er wachten nog ' + n + ' handelingen, foto\'s of opnames van ' + naam + '.', 'bad'); return; }
    var b = this; zeker(b, 'Tik opnieuw om ' + naam + ' af te melden', function () {
      var ss = sessies(); delete ss[naam];
      O.zetMeta('sessies', ss).then(function () { return O.zetMeta('huidig', ''); }).then(function () { return S.gewijzigd(true); }).then(function () { vulInstellingen.open = false; ga('aanmelden', true); });
    });
  });

  /* ---------------- Start ---------------- */
  S.init({
    instellingen: instellingen,
    huidig: wieNaam,
    productdataOpen: function () { return !!MODULE_B[route().naam]; },
    opVerandering: function () { cacheAlle = null; cacheB = null; cacheV = null; if (route().naam === 'instellingen') { vulInstellingen(); renderBalk(); } else herteken(); },
    opGelanceerd: function (nrs) { zetMelding('Lancering uit de wachtrij verzonden: gelanceerd als ' + nrs.join(', ') + '.', 'ok'); },
    opBeoordeeld: function (b, r) {
      if (r.ok) { if (r.voorstel) beoordeeld[b.id] = r.voorstel; zetMelding('Beoordeling uit de wachtrij verzonden: ' + (b.product || 'voorstel') + ' ' + b.besluit + '.', 'ok'); }
      else zetMelding('Beoordeling ging niet door: ' + (b.product || 'voorstel') + '. Zie het voorstel.', 'bad');
    },
    opSessie: function (naam) {
      if (naam !== wieNaam() || route().naam === 'aanmelden') return;
      if (!/^(start|instellingen)$/.test(route().naam)) naAanmelden = location.hash.slice(1);
      zetMelding('Aanmelding van ' + naam + ' is verlopen: meld opnieuw aan.', 'warn'); aanmeldNaam = naam; ga('aanmelden');
    }
  }).then(function () {
    // Geopend via een QR-code (#h=…): eerst #start in de geschiedenis, zodat "terug" daar uitkomt.
    var r = route();
    if (location.hash && r.naam !== 'start') { var doel = location.hash; history.replaceState(null, '', '#start'); history.pushState({ vorige: '#start' }, '', doel); }
    else if (!location.hash) history.replaceState(null, '', '#start');
    render();
    S.flush();
  });
  if (navigator.storage && navigator.storage.persist) { try { navigator.storage.persist().catch(function () {}); } catch (e) {} }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').then(function (reg) { swReg = reg; volgSw(reg); renderBalk(); if ($('dlg') && !$('dlg').hidden) vulVersie(); }).catch(function () {});
    // De nieuwe worker neemt over (na Bijwerken, ook vanuit een ander venster): elk venster herlaadt, anders draait een oud
    // document met de nieuwe cache. Niet tijdens een opname: dan na STOP (zie herlaadAlsKlaar).
    var eerste = !navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (eerste) { eerste = false; return; } herlaadNodig = true; herlaadAlsKlaar(); });
    // Zoeken naar een nieuwe versie: bij het openen en daarna hoogstens om het halfuur als de app in beeld komt.
    document.addEventListener('visibilitychange', function () { if (!document.hidden) zoekUpdate(false); });
  }
  setInterval(function () { renderBalk(); }, 30000);
})();
