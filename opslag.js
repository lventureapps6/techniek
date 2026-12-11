/* VERSIE 0.5.0 */
/*
 * Techniek – opslag op het toestel (IndexedDB "techniek").
 * Elke schrijfbewerking is pas klaar als ze op schijf staat (durability strict); pas dan bevestigt het scherm.
 * Stores: wachtrij (gebeurtenissen, op seq), geweigerd, bestanden (foto's en opnames als blob), meta (server, sessies, huidig, gebruikers, productdata).
 * Toestand van een bestand: ontwerp (resultaat- of bestelfoto, nog niet bewaard) · te-uploaden · te-wissen (concept verwijderd,
 * wacht op de server) · geweigerd · geüpload · opgehaald. Alleen geüpload en opgehaald staan ook op de server.
 */
(function () {
  'use strict';
  var dbP = null;
  function open() {
    if (dbP) return dbP;
    var p = new Promise(function (resolve, reject) {
      var req;
      try { req = indexedDB.open('techniek', 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        db.createObjectStore('wachtrij', { keyPath: 'seq', autoIncrement: true });
        db.createObjectStore('geweigerd', { keyPath: 'id' });
        db.createObjectStore('bestanden', { keyPath: 'id' }).createIndex('doel', 'doel');
        db.createObjectStore('meta', { keyPath: 'k' });
      };
      req.onsuccess = function () {
        var db = req.result;
        db.onversionchange = function () { db.close(); dbP = null; };
        db.onclose = function () { dbP = null; };
        resolve(db);
      };
      req.onerror = function () { reject(req.error || new Error('IndexedDB niet beschikbaar')); };
      req.onblocked = function () { reject(new Error('IndexedDB geblokkeerd')); };
    });
    dbP = p;
    p.catch(function () { if (dbP === p) dbP = null; });
    return p;
  }

  // work(stores) loopt in één transactie; de belofte is pas vervuld als die op schijf staat.
  function tx(namen, mode, work) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t, out;
        try {
          try { t = db.transaction(namen, mode, { durability: 'strict' }); } catch (e) { t = db.transaction(namen, mode); }
          t.oncomplete = function () { resolve(out); };
          t.onerror = function () { reject(t.error || new Error('opslagfout')); };
          t.onabort = function () { reject(t.error || new Error('opslag afgebroken')); };
          var s = {}; namen.forEach(function (n) { s[n] = t.objectStore(n); });
          out = work(s) || {};
        } catch (e) { try { if (t) t.abort(); } catch (e2) {} reject(e); }
      });
    });
  }
  function alles(store, out, veld) { store.getAll().onsuccess = function (e) { out[veld] = e.target.result || []; }; }
  function grootte(v) { return (v.blob ? v.blob.size : 0) + (v.thumb ? v.thumb.size : 0); }
  function opServer(v) { return v.toestand === 'geüpload' || v.toestand === 'opgehaald'; }
  // Elk bestand van een doel in toestand 'van' gaat door fn(record): terug een record = bijwerken, null = wissen.
  function perBestand(store, doel, van, fn) {
    store.index('doel').openCursor(doel).onsuccess = function (e) {
      var c = e.target.result; if (!c) return;
      if (c.value.toestand === van) { var u = fn(c.value); if (u) c.update(u); else c.delete(); }
      c.continue();
    };
  }
  function elkBestand(store, fn) {
    store.openCursor().onsuccess = function (e) {
      var c = e.target.result; if (!c) return;
      var u = fn(c.value); if (u === null) c.delete(); else if (u) c.update(u);
      c.continue();
    };
  }

  var Opslag = {
    tx: tx,
    /** Alles wat het scherm nodig heeft, behalve de blobs zelf. */
    lees: function () {
      return tx(['wachtrij', 'geweigerd', 'meta'], 'readonly', function (s) {
        var o = { wachtrij: [], geweigerd: [], meta: [] };
        alles(s.wachtrij, o, 'wachtrij'); alles(s.geweigerd, o, 'geweigerd'); alles(s.meta, o, 'meta');
        return o;
      }).then(function (o) {
        var m = {}; o.meta.forEach(function (r) { m[r.k] = r.v; });
        return { wachtrij: o.wachtrij, geweigerd: o.geweigerd, meta: m };
      });
    },
    /** Bestanden zonder blob (voor tellers en de uploadwachtrij). */
    bestandenLijst: function () {
      return tx(['bestanden'], 'readonly', function (s) {
        var o = { lijst: [] };
        s.bestanden.openCursor().onsuccess = function (e) {
          var c = e.target.result; if (!c) return;
          var v = c.value; o.lijst.push({ id: v.id, doel: v.doel, soort: v.soort, toestand: v.toestand, gebruiker: v.gebruiker, bestand: v.bestand, grootte: grootte(v), fout: v.fout || '', ts: v.ts || 0 });
          c.continue();
        };
        return o;
      }).then(function (o) { return o.lijst; });
    },
    bestand: function (id) {
      return tx(['bestanden'], 'readonly', function (s) { var o = {}; s.bestanden.get(id).onsuccess = function (e) { o.v = e.target.result; }; return o; }).then(function (o) { return o.v || null; });
    },
    bestandenVan: function (doel) {
      return tx(['bestanden'], 'readonly', function (s) { var o = { v: [] }; s.bestanden.index('doel').getAll(doel).onsuccess = function (e) { o.v = e.target.result || []; }; return o; }).then(function (o) { return o.v; });
    },
    /** Een handeling: bestanden en gebeurtenis samen op schijf. wisDoel: de nog niet geüploade foto's van een concept
        dat verwijderd wordt, worden gemarkeerd; ze gaan pas weg als de server het verwijderen verwerkte. */
    handeling: function (ev, bestanden, wisDoel) {
      return tx(['wachtrij', 'bestanden'], 'readwrite', function (s) {
        if (wisDoel) perBestand(s.bestanden, wisDoel, 'te-uploaden', function (v) { v.toestand = 'te-wissen'; return v; });
        (bestanden || []).forEach(function (b) { s.bestanden.put(b); });
        if (ev) s.wachtrij.add(ev);
      });
    },
    /** Resultaat- of bestelfoto meteen op schijf, als ontwerp bij haar doel; een vorig ontwerp van dezelfde soort gaat weg. */
    zetOntwerp: function (rec) {
      return tx(['bestanden'], 'readwrite', function (s) {
        // De cursor loopt pas na de put: het nieuwe record zelf overslaan.
        perBestand(s.bestanden, rec.doel, 'ontwerp', function (v) { return v.soort === rec.soort && v.id !== rec.id ? null : v; });
        s.bestanden.put(rec);
      });
    },
    /** Een opname bij haar doel, te uploaden; een vorige opname van dat doel die nog niet verzonden is, gaat weg. */
    zetOpname: function (rec) {
      return tx(['bestanden'], 'readwrite', function (s) {
        perBestand(s.bestanden, rec.doel, 'te-uploaden', function (v) { return v.soort === 'opname' && v.id !== rec.id ? null : v; });
        s.bestanden.put(rec);
      });
    },
    /** Een foto-ontwerp dat niet meer nodig is (bv. een nieuwe bestelling verlaten zonder BEWAAR) weg. */
    wisOntwerp: function (doel) { return tx(['bestanden'], 'readwrite', function (s) { perBestand(s.bestanden, doel, 'ontwerp', function () { return null; }); }); },
    /** Eén gebeurtenis uit de wachtrij (een lancering intrekken). */
    wisGebeurtenis: function (seq) { return tx(['wachtrij'], 'readwrite', function (s) { s.wachtrij.delete(seq); }); },
    zetMeta: function (k, v) { return tx(['meta'], 'readwrite', function (s) { s.meta.put({ k: k, v: v }); }); },
    zetBestand: function (rec) { return tx(['bestanden'], 'readwrite', function (s) { s.bestanden.put(rec); }); },
    /** Antwoord van sync in één stap: wachtrij, geweigerde, de foto's die erbij horen en (indien nieuw) de serverlijsten.
        klaar: verwerkte of dubbele gebeurtenissen; geweigerd: idem, met code en reden. */
    verwerkAntwoord: function (klaar, geweigerd, server) {
      return tx(['wachtrij', 'geweigerd', 'meta', 'bestanden'], 'readwrite', function (s) {
        klaar.forEach(function (e) {
          s.wachtrij.delete(e.seq);
          if (e.soort === 'verwijderd') perBestand(s.bestanden, e.doel, 'te-wissen', function () { return null; });
        });
        geweigerd.forEach(function (g) {
          s.wachtrij.delete(g.seq); s.geweigerd.put(g);
          if (g.soort === 'verwijderd') perBestand(s.bestanden, g.doel, 'te-wissen', function (v) { v.toestand = 'te-uploaden'; return v; });
          // De foto's van een geweigerde aanmaak, aanvraag of melding zou de server ook weigeren: mee apart, met de reden.
          if (g.soort === 'aangemaakt' || g.soort === 'bestelling_aangevraagd' || g.soort === 'hersteld_gemeld') perBestand(s.bestanden, g.doel, 'te-uploaden', function (v) {
            if (g.soort === 'hersteld_gemeld' && v.soort !== 'resultaat') return v;
            v.toestand = 'geweigerd'; v.fout = 'hoort bij geweigerde ' + g.soort + ': ' + g.reden; return v;
          });
        });
        if (server) s.meta.put({ k: 'server', v: server });
      });
    },
    /** Een geweigerde upload apart zetten, met de reden. */
    weigerBestand: function (id, reden) {
      return tx(['bestanden'], 'readwrite', function (s) {
        s.bestanden.get(id).onsuccess = function (e) { var v = e.target.result; if (v) { v.toestand = 'geweigerd'; v.fout = reden; s.bestanden.put(v); } };
      });
    },
    /** Geweigerde opnieuw in de wachtrij, met een nieuw ID: het oude staat als geweigerd in Log en zou zo terugkomen.
        Geweigerde foto's gaan terug naar de uploadwachtrij (de server herkent een upload aan zijn ID alleen als hij lukte). */
    opnieuw: function (nieuwId) {
      return tx(['wachtrij', 'geweigerd', 'bestanden'], 'readwrite', function (s) {
        s.geweigerd.getAll().onsuccess = function (e) {
          (e.target.result || []).sort(function (a, b) { return a.seq - b.seq; }).forEach(function (g) {
            s.wachtrij.add({ id: nieuwId(), ts: g.ts, soort: g.soort, doel: g.doel, data: g.data, gebruiker: g.gebruiker, door: g.door });
          });
          s.geweigerd.clear();
        };
        elkBestand(s.bestanden, function (v) { if (v.toestand !== 'geweigerd') return; v.toestand = 'te-uploaden'; v.fout = ''; return v; });
      });
    },
    wisGeweigerd: function () {
      return tx(['geweigerd', 'bestanden'], 'readwrite', function (s) {
        s.geweigerd.clear();
        elkBestand(s.bestanden, function (v) { return v.toestand === 'geweigerd' ? null : undefined; });
      });
    },
    /** Serverlijsten (ook de productdata) en de foto's die ook op de server staan weg; wat alleen op het toestel staat blijft. Stand gaat mee weg. */
    wisCache: function () {
      return tx(['meta', 'bestanden'], 'readwrite', function (s) {
        s.meta.delete('server'); s.meta.delete('productdata');
        elkBestand(s.bestanden, function (v) { return opServer(v) ? null : undefined; });
      });
    },
    /** Opslaggrens: foto's die ook op de server staan, samen hoogstens max bytes; de langst niet geopende eerst weg.
        geopend: { id: tijdstip }. Wat alleen op het toestel staat, telt niet mee en blijft altijd. */
    ruimOp: function (max, geopend) {
      return tx(['bestanden'], 'readwrite', function (s) {
        var lijst = [];
        s.bestanden.openCursor().onsuccess = function (e) {
          var c = e.target.result;
          if (c) { if (opServer(c.value)) lijst.push({ id: c.value.id, n: grootte(c.value), t: geopend[c.value.id] || c.value.ts || 0 }); c.continue(); return; }
          var tot = lijst.reduce(function (t, x) { return t + x.n; }, 0);
          lijst.sort(function (a, b) { return a.t - b.t; });
          for (var i = 0; i < lijst.length && tot > max; i++) { s.bestanden.delete(lijst[i].id); tot -= lijst[i].n; }
        };
      });
    }
  };
  window.Opslag = Opslag;
})();
