/* VERSIE 0.6.0 */
/*
 * Techniek – zoeken in de productlijst (module B).
 * Eigen kopie van stockzoeker/zoeklogic.js (niet gedeeld), zonder het palletdeel (B-INVENTARIS deel 4),
 * met foldChars en highlight uit stockzoeker/index.html, hier zonder DOM: highlight geeft stukken terug,
 * de app en het dashboard zetten ze zelf op het scherm. Zuivere functies, zodat de tests exact de code testen
 * die in de browser draait (window.ZoekLogic) en in Node.js (module.exports).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ZoekLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var VERSIE = '0.6.0';

  /* Tekst vergelijkbaar maken: kleine letters, accenten weg ("Délices" = "delices"), ´ en ’ een gewone apostrof, witruimte samen. */
  function fold(s) {
    s = String(s == null ? '' : s);
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) {}
    return s.toLowerCase().replace(/[´`’]/g, "'").replace(/\s+/g, ' ').trim();
  }

  /* Wat heeft de gebruiker getypt? empty: niets; text: elk woord moet ergens in klant of product voorkomen.
     Cijfers zijn hier gewone tekst ("519" vindt "B204-519"). */
  function classify(raw) {
    var s = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!s) return { kind: 'empty', terms: [] };
    return { kind: 'text', terms: fold(s).split(' ').filter(Boolean) };
  }

  /* Productrijen ({ sleutel, klant, product, actief, … }) klaarmaken: alle velden blijven, erbij komen
     i (volgorde in de lijst) en _s (de zoektekst). Klant leeg wordt '?'; actief is alleen false als het false is. */
  function prepare(rows) {
    var out = [];
    (rows || []).forEach(function (r, i) {
      if (!r || typeof r !== 'object') return;
      var u = {};
      for (var k in r) if (Object.prototype.hasOwnProperty.call(r, k)) u[k] = r[k];
      u.klant = clean(r.klant) || '?';
      u.product = clean(r.product);
      u.actief = r.actief !== false;
      u.lijnen = Array.isArray(r.lijnen) ? r.lijnen.map(clean).filter(Boolean) : [];   // een script van vóór de lijnen: geen lijn
      u.i = i;
      u._s = fold(u.klant + ' ' + u.product);
      out.push(u);
    });
    return out;
  }
  function clean(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }

  function matchText(row, terms) {
    for (var i = 0; i < terms.length; i++) if (row._s.indexOf(terms[i]) < 0) return false;
    return true;
  }

  /* Zoeken: { q, text: [treffers, gesorteerd] }. */
  function search(rows, raw) {
    var q = classify(raw), res = { q: q, text: [] };
    if (q.kind === 'text') res.text = rows.filter(function (r) { return matchText(r, q.terms); }).sort(compareRows);
    return res;
  }

  /* Sorteren: actief vóór inactief, dan klant, dan product (gevouwen), dan de volgorde in de lijst. */
  function compareRows(a, b) {
    if (a.actief !== b.actief) return a.actief ? -1 : 1;
    var ka = fold(a.klant), kb = fold(b.klant);
    if (ka !== kb) return ka < kb ? -1 : 1;
    var pa = fold(a.product), pb = fold(b.product);
    if (pa !== pb) return pa < pb ? -1 : 1;
    return a.i - b.i;
  }

  /* Groeperen per klant. "Groenwerf" en "groenwerf" zijn dezelfde klant; de eerste schrijfwijze wordt getoond.
     Klanten met minstens één actief product eerst, dan die met alleen inactieve, telkens alfabetisch; "?" helemaal achteraan. */
  function groupByKlant(rows) {
    var map = Object.create(null), groups = [];
    rows.forEach(function (r) {
      var k = fold(r.klant);
      if (!map[k]) { map[k] = { key: k, klant: r.klant, rows: [], actief: false }; groups.push(map[k]); }
      map[k].rows.push(r);
      if (r.actief) map[k].actief = true;
    });
    groups.sort(function (a, b) {
      if ((a.key === '?') !== (b.key === '?')) return a.key === '?' ? 1 : -1;
      if (a.actief !== b.actief) return a.actief ? -1 : 1;
      return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    });
    groups.forEach(function (g) { g.rows.sort(compareRows); });
    return groups;
  }

  /* Lijn (beslist door LVH 10-12-2026): een product heeft nul, één of meer lijnen; het script vertaalde al MUL → MULTI. */
  function heeftLijn(row, lijn) {
    if (!lijn) return true;
    var f = fold(lijn);
    return (row.lijnen || []).some(function (l) { return fold(l) === f; });
  }
  function metLijn(rows, lijn) { return lijn ? rows.filter(function (r) { return heeftLijn(r, lijn); }) : rows; }
  function lijnTekst(row) { return (row.lijnen || []).join(', '); }
  /* De lijnen die in de productlijst voorkomen, elk één keer (eerste schrijfwijze): eerst in de volgorde van volgorde
     (de namen uit het tabblad Lijnen), daarna de andere alfabetisch, met cijfers als getal (L2 vóór L10). */
  function lijnOpties(rows, volgorde) {
    var per = Object.create(null), uit = [], plek = Object.create(null);
    (volgorde || []).forEach(function (n, i) { var f = fold(n); if (!(f in plek)) plek[f] = i; });
    (rows || []).forEach(function (r) { (r.lijnen || []).forEach(function (l) { var f = fold(l); if (f && !per[f]) { per[f] = true; uit.push({ f: f, naam: l }); } }); });
    uit.sort(function (a, b) {
      var pa = a.f in plek, pb = b.f in plek;
      if (pa !== pb) return pa ? -1 : 1;
      if (pa) return plek[a.f] - plek[b.f];
      return a.f.localeCompare(b.f, 'nl', { numeric: true });
    });
    return uit.map(function (x) { return x.naam; });
  }

  /* Zijn de gegevens oud? */
  function isStale(fetchedAt, now, staleMs) {
    if (!fetchedAt) return true;
    return (now - fetchedAt) > staleMs;
  }

  /* Gevouwen per teken, zodat de plaats van een treffer in de gevouwen tekst ook die in de echte tekst is.
     Een teken dat bij het vouwen langer wordt, blijft (in kleine letters) staan. */
  function foldChars(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i], f;
      try { f = c.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { f = c; }
      f = f.toLowerCase().replace(/[´`’]/g, "'");
      out += f.length === 1 ? f : c.toLowerCase();
    }
    return out;
  }
  /* De tekst in stukken [{ t, m }]: m = true is een treffer (in de app een <mark>). Lukt het vouwen per teken niet, dan één stuk. */
  function highlight(text, terms) {
    text = String(text == null ? '' : text);
    var folded = foldChars(text), marks = [];
    if (terms && terms.length && folded.length === text.length) {
      terms.forEach(function (t) {
        if (!t) return;
        var from = 0, at;
        while ((at = folded.indexOf(t, from)) >= 0) { marks.push([at, at + t.length]); from = at + t.length; }
      });
    }
    if (!marks.length) return text ? [{ t: text, m: false }] : [];
    marks.sort(function (a, b) { return a[0] - b[0]; });
    var uit = [], pos = 0;
    marks.forEach(function (m) {
      if (m[0] < pos) { if (m[1] > pos) m[0] = pos; else return; }
      if (m[0] > pos) uit.push({ t: text.slice(pos, m[0]), m: false });
      uit.push({ t: text.slice(m[0], m[1]), m: true });
      pos = m[1];
    });
    if (pos < text.length) uit.push({ t: text.slice(pos), m: false });
    return uit;
  }

  return {
    VERSIE: VERSIE, fold: fold, classify: classify, prepare: prepare, matchText: matchText, search: search,
    compareRows: compareRows, groupByKlant: groupByKlant, isStale: isStale, foldChars: foldChars, highlight: highlight,
    heeftLijn: heeftLijn, metLijn: metLijn, lijnTekst: lijnTekst, lijnOpties: lijnOpties
  };
});
