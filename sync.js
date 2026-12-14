/* VERSIE 0.5.2 */
/*
 * Techniek – wachtrijen en ophalen.
 * Eén aanroep 'sync' verzendt de gebeurtenissen (in volgorde, per gebruiker, hoogstens 50) én haalt de toestand op.
 * Foto's en opnames hebben een eigen wachtrij en gaan één per aanroep, pas als de gebeurtenissen van hun doel verwerkt zijn.
 * Na elk bestand gaan eerst de wachtende gebeurtenissen: bestanden houden handelingen niet tegen.
 * Lanceren gaat met verbinding rechtstreeks, met één gebeurtenis (lanceer). Zonder verbinding staat 'gelanceerd' in de wachtrij
 * (data.wachtrij): die gaat pas als de foto's van het concept op de server staan, en niet als een eerdere wijziging van het concept
 * intussen geweigerd werd. Het nummer geeft de server bij aankomst.
 * Module B heeft een eigen leesactie 'productdata' (buiten sync, op schijf in meta 'productdata'); voorstellen gaan via de wachtrij.
 * Beoordelingen zonder verbinding staan in meta 'beoordelingen' en gaan één per aanroep met de actie 'beoordelen', na de
 * gebeurtenissen. De server beslist zoals online: de eerste beoordeling wint, en versie en basiswaarden moeten nog kloppen.
 * Een definitieve weigering gaat naar meta 'beoordelingenGeweigerd'.
 */
(function () {
  'use strict';
  var O = window.Opslag, N = window.Net, L = window.TechniekLogic;
  var opt = null;                 // { instellingen(), huidig(), opVerandering(), opSessie(naam), productdataOpen() }
  var snap = { wachtrij: [], geweigerd: [], meta: {} }, bestanden = [];
  var st = { bezig: '', fout: '', stop: false, upNr: 0, upTot: 0 };
  var loopt = false, nogEens = false, wachtTimer = null, wachttijd = 0;
  var lanceert = false;           // de directe sync van LANCEER is onderweg: geen nieuwe beurt tot ze terug is
  var opnameOnderweg = false;     // de lopende beurt wacht op de upload van een opname (met haar omzetting): LANCEER wacht daar niet op
  var kanaal = null;
  var voorrang = null;            // tijdens een lancering: functie die true geeft zodra ze kan vertrekken; dan stopt de gewone beurt even

  function lees() {
    return Promise.all([O.lees(), O.bestandenLijst()]).then(function (r) { snap = r[0]; bestanden = r[1]; st.opslagFout = false; }, function () { st.opslagFout = true; });
  }
  function gewijzigd(zelf) {
    if (zelf) { try { if (kanaal) kanaal.postMessage('gewijzigd'); } catch (e) {} }
    return lees().then(function () { opt.opVerandering(); });
  }
  function sessieVan(naam) { var s = (snap.meta.sessies || {})[naam]; return s && s.sessie ? s : null; }
  function pauze(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // Een fout die op de server telkens terugkomt (bv. gegevensvalidatie op een kolom), moet leesbaar zijn: toon de reden.
  function serverTekst(r) { return r.error === 'server' && r.detail ? N.foutTekst('server') + ' – ' + String(r.detail) : ''; }
  function fout(code, tekst) {
    st.bezig = '';
    st.fout = tekst || N.foutTekst(code);
    if (code === 'sleutel' || code === 'actie') { st.stop = true; return; }   // blijven proberen heeft geen zin
    wachttijd = Math.min(wachttijd ? wachttijd * 2 : 5000, 120000);
    clearTimeout(wachtTimer);
    wachtTimer = setTimeout(function () { wachtTimer = null; flush(); }, wachttijd);
  }

  /** Wat nu verzonden kan worden, in volgorde. Gebeurtenissen van wie niet (meer) aangemeld is, blijven wachten,
      en dan ook alle latere op hetzelfde doel: anders zou een latere handeling een nog niet verzonden aanmaak inhalen.
      Zo ook een doel dat de server liet liggen (doelLater). */
  var doelLater = {};             // doel → tijdstip: de server verwerkte noch weigerde (module B, tijdelijke fout): een minuut later opnieuw
  function teVerzenden() {
    var vast = {}, nu = Date.now();
    return snap.wachtrij.slice().sort(function (a, b) { return a.seq - b.seq; }).filter(function (e) {
      if (vast[e.doel] || !sessieVan(e.gebruiker) || doelLater[e.doel] > nu || (e.soort === 'gelanceerd' && fotoWacht(e.doel))) { vast[e.doel] = 1; return false; }
      return true;
    });
  }
  /** Een foto van het concept die nog niet op de server staat: een lancering uit de wachtrij wacht erop (de server weigert
      een foto bij een gelanceerde herstelling). Een opname wacht niet: die mag na het lanceren nog binnenkomen. */
  function fotoWacht(doel) {
    return bestanden.some(function (b) { return b.doel === doel && b.toestand === 'te-uploaden' && b.soort !== 'resultaat' && b.soort !== 'opname'; });
  }
  /** Lanceringen in de wachtrij waarvan een eerdere gebeurtenis op hetzelfde concept geweigerd werd nadat er op LANCEER
      getikt werd: niet verzenden, want het concept zou lanceren met andere gegevens dan wie lanceerde zag.
      Een geweigerde toewijzing telt niet: dan gaat de lancering zonder die toewijzing. */
  function lanceringNaWeigering() {
    return snap.wachtrij.filter(function (e) {
      if (e.soort !== 'gelanceerd') return false;
      return snap.geweigerd.some(function (w) { return w.doel === e.doel && w.seq < e.seq && w.soort !== 'toegewezen' && w.op >= e.ts; });
    });
  }
  /** Namen van wie er nog iets wacht maar die niet aangemeld is. */
  function wachtOpAanmelden() {
    var n = {};
    snap.wachtrij.forEach(function (e) { if (!sessieVan(e.gebruiker)) n[e.gebruiker] = 1; });
    (snap.meta.beoordelingen || []).forEach(function (b) { if (!sessieVan(b.gebruiker)) n[b.gebruiker] = 1; });
    bestanden.forEach(function (b) { if (b.toestand === 'te-uploaden' && !sessieVan(b.gebruiker)) n[b.gebruiker] = 1; });
    return Object.keys(n);
  }

  // Een blok gebeurtenissen van dezelfde gebruiker, of geen enkele om alleen op te halen.
  function volgendBlok() {
    var w = teVerzenden(), blok = [];
    if (w.length) {
      var wie = w[0].gebruiker;
      // Een lancering uit de wachtrij gaat alleen: eerst moet blijken of de wijzigingen ervoor aanvaard werden (lanceringNaWeigering).
      for (var i = 0; i < w.length && blok.length < 50 && w[i].gebruiker === wie; i++) {
        if (w[i].soort === 'gelanceerd' && blok.length) break;
        blok.push(w[i]);
        if (w[i].soort === 'gelanceerd') break;
      }
      return { gebruiker: wie, evs: blok };
    }
    var ss = snap.meta.sessies || {}, naam = sessieVan(opt.huidig()) ? opt.huidig() : Object.keys(ss).filter(sessieVan)[0];
    return naam ? { gebruiker: naam, evs: [] } : null;
  }

  // Naar de server gaat alleen { id, ts, soort, doel, data }: niet wie het deed op dit toestel (door) of de volgorde (seq).
  function stuur(naam, evs) {
    var inst = opt.instellingen(), server = snap.meta.server;
    return N.postJson(inst.url, {
      key: inst.key, actie: 'sync', gebruiker: naam, sessie: sessieVan(naam).sessie, toestel: inst.toestel,
      gebeurtenissen: evs.map(function (e) { return { id: e.id, ts: e.ts, soort: e.soort, doel: e.doel, data: e.data }; }),
      // Een cache van vóór v0.3 heeft geen bestellingen: zonder stand krijgt dat toestel één keer de volledige lijst.
      // undefined en niet null: het veld valt dan weg, en Number(null) is 0 en kan gelijk zijn aan de stand.
      // Zo ook voor een reviewer als de cache geen getal Te beoordelen heeft (v0.4, of gevuld door iemand zonder Reviewen).
      stand: server && server.bestellingen && (server.teBeoordelen !== undefined || !L.heeftRecht(sessieVan(naam).gebruiker, 'Reviewen')) ? server.stand : undefined
    });
  }
  function weigering(e, code, reden) {
    return { id: e.id, seq: e.seq, ts: e.ts, soort: e.soort, doel: e.doel, data: e.data, gebruiker: e.gebruiker, door: e.door, code: code, reden: reden, op: Date.now() };
  }
  /** Een geslaagd antwoord op schijf: wachtrij, geweigerde, serverlijsten, eigen rechten. → true als het lukte. */
  function bewaar(r, naam, klaar, gew) {
    var nieuw = null;
    if (!r.ongewijzigd && Array.isArray(r.herstellingen)) {
      nieuw = {
        stand: r.stand, nu: r.nu, opgehaald: Date.now(),
        concepten: r.concepten || [], bestellingen: r.bestellingen || [],
        herstellingen: r.herstellingen, afdrukverzoeken: r.afdrukverzoeken || [], lijnen: r.lijnen || [], techniekers: r.techniekers || [],
        // Alleen voor wie Reviewen heeft, anders undefined. Een script van vóór v0.5 geeft het niet: dan 0, anders blijft elke sync volledig.
        teBeoordelen: r.teBeoordelen !== undefined ? r.teBeoordelen : L.heeftRecht(sessieVan(naam) && sessieVan(naam).gebruiker, 'Reviewen') ? 0 : undefined
      };
    }
    var sessies = snap.meta.sessies || {};
    if (r.gebruiker && sessies[naam]) sessies[naam].gebruiker = r.gebruiker;
    return O.verwerkAntwoord(klaar, gew, nieuw).then(function () {
      // Het teken van het printscript gaat in elk antwoord mee, ook bij ongewijzigd.
      return Promise.all([O.zetMeta('opgehaald', Date.now()), r.gebruiker ? O.zetMeta('sessies', sessies) : null, 'printscript' in r ? O.zetMeta('printscript', r.printscript) : null]);
    }).then(function () {
      wachttijd = 0; st.fout = ''; st.stop = false;
      return gewijzigd(true).then(function () { return true; });
    }, function () { fout('', 'Opslaan op het toestel mislukt'); return false; });
  }
  // Sessie ongeldig: alleen die gebruiker wacht (op aanmelden); de rest gaat gewoon door.
  function sessieWeg(naam) {
    var s = snap.meta.sessies || {};
    if (s[naam]) s[naam].sessie = '';
    return O.zetMeta('sessies', s).then(function () { opt.opSessie(naam); return gewijzigd(true); });
  }

  /** → true als er iets verzonden werd en er misschien meer is. */
  function syncEenmaal() {
    var nw = lanceringNaWeigering();
    if (nw.length) {
      return bewaar({ ongewijzigd: true }, nw[0].gebruiker, [], nw.map(function (e) {
        var w = snap.geweigerd.filter(function (x) { return x.doel === e.doel && x.seq < e.seq && x.soort !== 'toegewezen'; }).pop();
        return weigering(e, 'veld', 'Niet gelanceerd: een eerdere wijziging van dit concept werd geweigerd (' + String(w ? w.reden : '').replace(/\.$/, '') + '). Kijk het concept na en lanceer opnieuw.');
      })).then(function (gelukt) { return gelukt; });
    }
    var blok = volgendBlok();
    if (!blok) { st.bezig = ''; return Promise.resolve(false); }
    st.bezig = blok.evs.length ? 'verzenden' : 'ophalen'; opt.opVerandering();
    return stuur(blok.gebruiker, blok.evs).then(function (r) {
      if (!r.ok) {
        if (r.error === 'sessie') return sessieWeg(blok.gebruiker).then(function () { return blok.evs.length > 0; });
        // Definitief geweigerd: nooit opnieuw proberen, apart zetten en verder met de rest.
        if (r.error === 'invoer' && blok.evs.length) {
          var reden = r.detail ? String(r.detail) : N.foutTekst('invoer');
          return bewaar({ ongewijzigd: true }, blok.gebruiker, [], blok.evs.map(function (e) { return weigering(e, 'invoer', reden); }));
        }
        fout(r.error, serverTekst(r)); return false;
      }
      var klaar = {}, weg = {};
      (r.verwerkt || []).concat(r.dubbel || []).forEach(function (id) { klaar[id] = 1; });
      (r.geweigerd || []).forEach(function (g) { weg[g.id] = g; });
      var ok = [], gew = [];
      blok.evs.forEach(function (e) {
        if (weg[e.id]) gew.push(weigering(e, weg[e.id].code, weg[e.id].reden));
        else if (klaar[e.id]) ok.push(e);
        else doelLater[e.doel] = Date.now() + 60000;   // blijft in de wachtrij; niet meteen opnieuw (ook niet via het vangnet)
      });
      return bewaar(r, blok.gebruiker, ok, gew).then(function (gelukt) {
        // Een lancering uit de wachtrij kreeg haar nummer: zeg het op het scherm.
        var mijn = {}; blok.evs.forEach(function (e) { if (e.soort === 'gelanceerd') mijn[e.id] = 1; });
        var nrs = (r.toegekend || []).filter(function (x) { return mijn[x.id]; }).map(function (x) { return x.nummer; });
        if (gelukt && nrs.length && opt.opGelanceerd) opt.opGelanceerd(nrs);
        // Een verzonden voorstel staat pas na een nieuwe lezing in de productdata: anders verdwijnt het van het scherm.
        if (gelukt && snap.meta.productdata && ok.concat(gew).some(function (e) { return e.soort.indexOf('voorstel_') === 0; })) productdata();
        return gelukt && blok.evs.length > 0 && (ok.length + gew.length) > 0;
      });
    });
  }

  var uitgesteld = {};            // bestand-ID → tijdstip: 'wacht' van de server, eerst de andere foto's
  function teUploaden() {
    var wachtend = {}, nu = Date.now();
    // Een lancering uit de wachtrij houdt de foto's niet tegen: zij wacht op hen (fotoWacht).
    snap.wachtrij.forEach(function (e) { if (e.soort !== 'gelanceerd') wachtend[e.doel] = 1; });
    // Opnames achteraan: de server zet ze om in dezelfde aanroep (3 à 8 s), een foto die LANCEER nodig heeft gaat voor.
    return bestanden.filter(function (b) { return b.toestand === 'te-uploaden' && !wachtend[b.doel] && sessieVan(b.gebruiker) && !(uitgesteld[b.id] > nu); })
      .sort(function (a, b) { return (a.soort === 'opname') - (b.soort === 'opname'); });
  }
  /** → true als er een bestand behandeld werd (verzonden, apart gezet of uitgesteld). */
  function uploadEenmaal() {
    var lijst = teUploaden(), inst = opt.instellingen();
    if (!lijst.length) { st.upNr = st.upTot = 0; return Promise.resolve(false); }
    var b = lijst[0], s = sessieVan(b.gebruiker);
    if (!st.upTot) st.upTot = lijst.length;
    st.upNr = Math.max(1, st.upTot - lijst.length + 1); st.bezig = 'bestand'; opt.opVerandering();
    return O.bestand(b.id).then(function (rec) {
      if (!rec || !rec.blob) return false;
      // Bij een foto gaat ook de kleine versie (thumb) mee: andere toestellen tonen die eerst (snel), de grote pas na een tik.
      var mini = b.soort !== 'opname' && rec.thumb ? N.naarBase64(rec.thumb).catch(function () { return ''; }) : Promise.resolve('');
      return Promise.all([N.naarBase64(rec.blob), mini]).then(function (d) {
        opnameOnderweg = b.soort === 'opname';
        var body = { key: inst.key, actie: 'upload', gebruiker: b.gebruiker, sessie: s.sessie, id: b.id, doel: b.doel, soort: b.soort, mime: b.soort === 'opname' ? String(rec.mime || rec.blob.type).split(';')[0] : 'image/jpeg', data: d[0] };
        if (d[1] && d[1].length <= 200 * 1024) body.mini = d[1];
        return N.postJson(inst.url, body, 120000);
      }).then(function (r) {
        opnameOnderweg = false;
        if (!r.ok) {
          if (r.error === 'sessie') return sessieWeg(b.gebruiker).then(function () { return true; });
          if (r.error === 'wacht') { uitgesteld[b.id] = Date.now() + 60000; st.upTot = 0; return true; }   // later opnieuw; houdt de rest niet tegen
          if (r.error === 'invoer') {
            // Definitief: apart (zichtbaar in ⚙), nooit opnieuw vanzelf.
            return O.weigerBestand(b.id, r.detail ? String(r.detail) : N.foutTekst('invoer')).then(function () { st.upTot = 0; return gewijzigd(true); }).then(function () { return true; });
          }
          fout(r.error, serverTekst(r)); return false;
        }
        rec.toestand = 'geüpload'; rec.bestand = r.bestand;
        nogEens = true;   // daarna nog een sync: pas met de cel van de server toont het scherm de eigen foto

        return O.zetBestand(rec).then(function () { wachttijd = 0; st.fout = ''; return gewijzigd(true).then(function () { return true; }); });
      });
    });
  }

  /** Verzenden en ophalen tot alles weg is. Loopt er al een beurt, dan volgt er daarna nog één. */
  function flush() {
    if (loopt || lanceert) { nogEens = true; return Promise.resolve(); }
    var inst = opt.instellingen();
    if (!inst.url || !inst.key) { st.fout = 'Niet ingesteld: open ⚙'; opt.opVerandering(); return Promise.resolve(); }
    if (st.fout === 'Niet ingesteld: open ⚙') st.fout = '';   // nu wel ingesteld; zonder aangemelde gebruiker volgt er geen verzoek dat de fout wist
    clearTimeout(wachtTimer); wachtTimer = null;
    loopt = true; nogEens = false;
    function beurt() {
      return lees().then(syncEenmaal).then(function (meer) {
        if (lanceert || (voorrang && voorrang())) return;   // nooit een gewone sync naast die van LANCEER
        if (meer && teVerzenden().length) return beurt();
        if (st.fout) return;
        return beo();
      });
    }
    function beo() {
      return beoordeelEenmaal().then(function (m) {
        if (st.fout || lanceert || (voorrang && voorrang())) return;
        if (!m) return up();
        return teVerzenden().length ? beurt() : beo();
      });
    }
    function up() {
      return uploadEenmaal().then(function (m) {
        if (!m || st.fout || lanceert || (voorrang && voorrang())) return;
        return teVerzenden().length ? beurt() : up();
      });
    }
    return beurt().catch(function (e) { fout('', 'Fout in de app: ' + (e && e.message || e)); }).then(function () {
      loopt = false; opnameOnderweg = false; if (!st.fout && !lanceert) st.bezig = '';
      opt.opVerandering();
      if (nogEens && !lanceert) return flush();   // anders start verstuur() de volgende beurt
    });
  }

  /** Lanceren: eerst moeten de eerdere gebeurtenissen en foto's van het concept weg (hoogstens maxWacht ms; een foto
      bij een gelanceerde herstelling zou de server weigeren), dan één directe sync met alleen deze gebeurtenis.
      Een opname wacht niet, ook niet als ze al onderweg is: die mag na het lanceren nog binnenkomen zolang haar cel leeg is.
      → { nummer } | { alGelanceerd: nummer, reden } | { code, reden } (geweigerd) | { fout, reden } (geen antwoord). */
  function lanceer(ev, naam, maxWacht) {
    var tot = Date.now() + maxWacht;
    function blokkeert() {
      return snap.wachtrij.filter(function (e) { return e.doel === ev.doel; })
        .concat(bestanden.filter(function (b) { return b.doel === ev.doel && b.toestand === 'te-uploaden' && b.soort !== 'resultaat' && b.soort !== 'opname'; }));
    }
    function wacht() {
      return lees().then(function () {
        var b = blokkeert();
        if (!b.length && (!loopt || opnameOnderweg)) return verstuur();
        var niet = b.filter(function (x) { return !sessieVan(x.gebruiker); })[0];
        if (niet) return { fout: 'wacht', reden: 'Eerdere wijzigingen van dit concept wachten op aanmelden van ' + niet.gebruiker + '.' };
        if (!loopt && st.fout) return { fout: 'wacht', reden: st.fout };
        if (Date.now() > tot) return { fout: 'wacht', reden: "Eerdere wijzigingen of foto's van dit concept zijn nog niet verzonden." };
        return pauze(500).then(wacht);
      });
    }
    function verstuur() {
      if (!sessieVan(naam)) return { fout: 'sessie', reden: N.foutTekst('sessie') };
      // Loopt er nog een opname, dan loopt die beurt verder en ruimt ze zelf op; zolang dit onderweg is, start er geen nieuwe.
      lanceert = true; if (!loopt) nogEens = false; st.bezig = 'verzenden'; opt.opVerandering();
      return stuur(naam, [ev]).then(function (r) {
        if (!r.ok) {
          if (r.error === 'sessie') return sessieWeg(naam).then(function () { return { fout: 'sessie', reden: N.foutTekst('sessie') }; });
          return { fout: r.error, reden: r.detail && r.error === 'invoer' ? String(r.detail) : N.foutTekst(r.error) };
        }
        var t = (r.toegekend || []).filter(function (x) { return x.id === ev.id; })[0];
        var g = (r.geweigerd || []).filter(function (x) { return x.id === ev.id; })[0];
        return bewaar(r, naam, [], []).then(function () {
          if (t) return { nummer: t.nummer };
          if (g) { var m = /H-\d{4}-\d+/.exec(g.reden || ''); return m && /Al gelanceerd/.test(g.reden) ? { alGelanceerd: m[0], reden: g.reden } : { code: g.code, reden: g.reden }; }
          return { fout: 'antwoord', reden: 'Geen nummer in het antwoord van de server.' };
        });
      }).then(function (u) { return u; }, function (e) { return { fout: 'app', reden: String(e && e.message || e) }; }).then(function (u) {
        voorrang = null; lanceert = false; if (!loopt) st.bezig = ''; opt.opVerandering();
        flush();
        return u;
      });
    }
    voorrang = function () { return !blokkeert().length; };
    wachttijd = 0; st.stop = false; flush();
    return wacht().then(function (u) { voorrang = null; return u; }, function (e) { voorrang = null; throw e; });
  }

  /* ---------------- Beoordelingen zonder verbinding (module B) ----------------
     meta 'beoordelingen': [{ id (voorstel), versie, besluit, reden, gebruiker, ts, product }], één per voorstel.
     meta 'beoordelingenGeweigerd': dezelfde, met code, reden en op: de server wees ze definitief af. */
  var DEFINITIEF = /^(conflict|versie|toestand|vierogen|recht|invoer|onbekend)$/;
  function teBeoordelen() { return (snap.meta.beoordelingen || []).filter(function (b) { return sessieVan(b.gebruiker); }); }
  function zetBeoordelingen(lijst, geweigerd) {
    return Promise.all([O.zetMeta('beoordelingen', lijst), geweigerd ? O.zetMeta('beoordelingenGeweigerd', geweigerd) : null]).then(function () { return gewijzigd(true); });
  }
  /** Een beoordeling in de wachtrij (vervangt een vorige voor hetzelfde voorstel). */
  function beoordeelLater(b) {
    return lees().then(function () {
      var lijst = (snap.meta.beoordelingen || []).filter(function (x) { return x.id !== b.id; }).concat([b]);
      var gw = (snap.meta.beoordelingenGeweigerd || []).filter(function (x) { return x.id !== b.id; });
      return zetBeoordelingen(lijst, gw);
    }).then(function () { wachttijd = 0; st.stop = false; flush(); return { ok: true }; });
  }
  /** Intrekken lukt niet terwijl ze onderweg is: dan beslist de server. → true als ze weg is. */
  var beoOnderweg = '';
  function trekBeoordelingIn(id) {
    if (beoOnderweg === id) return Promise.resolve(false);
    return lees().then(function () { return zetBeoordelingen((snap.meta.beoordelingen || []).filter(function (x) { return x.id !== id; })); }).then(function () { return true; });
  }
  function wisBeoordelingGeweigerd(id) {
    return lees().then(function () { return O.zetMeta('beoordelingenGeweigerd', (snap.meta.beoordelingenGeweigerd || []).filter(function (x) { return id && x.id !== id; })); }).then(function () { return gewijzigd(true); });
  }
  /** Eén beoordeling naar de server. → true als er een behandeld werd (verwerkt of definitief geweigerd). */
  function beoordeelEenmaal() {
    var lijst = teBeoordelen(), inst = opt.instellingen();
    if (!lijst.length) return Promise.resolve(false);
    var b = lijst[0], s = sessieVan(b.gebruiker);
    st.bezig = 'verzenden'; beoOnderweg = b.id; opt.opVerandering();
    return N.postJson(inst.url, { key: inst.key, actie: 'beoordelen', gebruiker: b.gebruiker, sessie: s.sessie, toestel: inst.toestel, id: b.id, versie: b.versie, besluit: b.besluit, reden: b.reden || '' }, 60000).then(function (r) {
      beoOnderweg = '';
      if (!r.ok && r.error === 'sessie') return sessieWeg(b.gebruiker).then(function () { return true; });
      if (!r.ok && !DEFINITIEF.test(r.error)) { fout(r.error, serverTekst(r)); return false; }
      return lees().then(function () {
        var rest = (snap.meta.beoordelingen || []).filter(function (x) { return x.id !== b.id; }), gw = null;
        if (!r.ok) {
          var reden = r.detail ? String(r.detail) : N.foutTekst(r.error);
          if (r.error === 'conflict' && r.conflicten && r.conflicten.length) reden += ' ' + r.conflicten.map(function (c) { return c.veld + ': voorstel ging uit van ' + c.oud + ', nu ' + c.nu; }).join(' · ') + '.';
          gw = (snap.meta.beoordelingenGeweigerd || []).filter(function (x) { return x.id !== b.id; }).concat([Object.assign({}, b, { code: r.error, reden: reden, op: Date.now() })]);
        }
        return zetBeoordelingen(rest, gw);
      }).then(function () {
        wachttijd = 0; st.fout = '';
        if (snap.meta.productdata) productdata();   // de uitkomst, of wat er nu staat
        if (opt.opBeoordeeld) opt.opBeoordeeld(b, r);
        nogEens = true;                             // het getal Te beoordelen via sync
        return true;
      });
    }, function (e) { beoOnderweg = ''; throw e; });
  }

  /** Leesactie van module B (buiten sync): velden, producten met hun technische gegevens en de voorstellen van/voor de
      huidige gebruiker, op schijf in meta 'productdata'. Een fout zet sync niet in de wacht (module A gaat door).
      → { ok: true } of { ok: false, reden }. Loopt er al een lezing, dan dezelfde belofte, en daarna nog één: de lopende kan
      Voorstellen gelezen hebben vóór een sync of beoordeling die net klaar is. */
  var pdLees = null, pdNogEens = false, PD_VOL_MS = 60 * 60000;
  // nu: Ververs in Productdata; het script leest Producten dan opnieuw (hoogstens één keer per minuut, voor iedereen samen).
  function productdata(nu) {
    if (pdLees) { pdNogEens = true; return pdLees; }
    var inst = opt.instellingen(), naam = opt.huidig(), s = sessieVan(naam);
    if (!inst.url || !inst.key) return Promise.resolve({ ok: false, reden: 'Niet ingesteld: open ⚙' });
    if (!s) return Promise.resolve({ ok: false, reden: N.foutTekst('sessie') });
    st.pdBezig = true; opt.opVerandering();
    // De versie van wat op het toestel staat (0.5.1): is er niets gewijzigd, dan antwoordt het script kort, zonder Sheets te openen.
    // Niet bij Ververs, niet voor een andere gebruiker en niet als de laatste volle lezing ouder is dan PD_VOL_MS: een wijziging met
    // de hand in Velden of Technische data verandert de versie niet.
    var oud = snap.meta.productdata, versie = nu !== true && oud && oud.voor === naam && oud.versie && Date.now() - (oud.volledig || 0) < PD_VOL_MS ? oud.versie : undefined;
    // Ruime wachttijd: met een lege cache leest het script Producten (2 à 10 s, soms meer).
    pdLees = N.postJson(inst.url, { key: inst.key, actie: 'productdata', gebruiker: naam, sessie: s.sessie, vernieuw: nu === true, versie: versie }, 90000).then(function (r) {
      if (!r.ok) {
        if (r.error === 'sessie') return sessieWeg(naam).then(function () { return { ok: false, reden: N.foutTekst('sessie') }; });
        return { ok: false, reden: N.foutTekst(r.error).replace(/: nieuwe poging volgt$/, '') + (r.detail && r.error !== 'netwerk' ? ' (' + String(r.detail) + ')' : '') };
      }
      var pd = r.ongewijzigd && oud && versie
        ? Object.assign({}, oud, { opgehaald: Date.now(), productenVan: r.productenVan || oud.productenVan })
        : { opgehaald: Date.now(), volledig: Date.now(), versie: r.versie || '', voor: naam, productenVan: r.productenVan || 0, velden: r.velden || [], producten: r.producten || [], voorstellen: r.voorstellen || [] };
      return O.zetMeta('productdata', pd).then(function () { return gewijzigd(true); }).then(function () { return { ok: true }; });
    }).catch(function (e) { return { ok: false, reden: 'Opslaan op het toestel mislukt: ' + (e && e.message || e) }; }).then(function (u) {
      pdLees = null; st.pdBezig = false; st.pdFout = u.ok ? '' : u.reden; opt.opVerandering();
      if (pdNogEens) { pdNogEens = false; productdata(); }
      return u;
    });
    return pdLees;
  }

  /** Een lancering uit de wachtrij intrekken, zolang er geen beurt loopt (anders kan ze al onderweg zijn). → true als ze weg is. */
  function trekLanceringIn(evId) {
    if (loopt || lanceert) return Promise.resolve(false);
    return lees().then(function () {
      var e = snap.wachtrij.filter(function (x) { return x.id === evId && x.soort === 'gelanceerd'; })[0];
      if (!e) return false;
      return O.wisGebeurtenis(e.seq).then(function () { return gewijzigd(true); }).then(function () { return true; });
    });
  }

  function init(o) {
    opt = o;
    try { if ('BroadcastChannel' in window) { kanaal = new BroadcastChannel('techniek'); kanaal.onmessage = function () { gewijzigd(false); }; } } catch (e) {}
    window.addEventListener('online', function () { wachttijd = 0; flush(); if (opt.productdataOpen && opt.productdataOpen()) productdata(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { wachttijd = 0; flush(); } });
    // Vangnet: elke 5 s kijken of er iets te verzenden of op te halen is.
    setInterval(function () {
      if (loopt || lanceert || wachtTimer || st.stop || document.hidden) return;
      var oud = Date.now() - (snap.meta.opgehaald || 0) >= opt.instellingen().intervalMs;
      if (teVerzenden().length || teUploaden().length || teBeoordelen().length || oud) flush();
    }, 5000);
    return lees();
  }

  window.Sync = {
    init: init, lees: lees, flush: function () { wachttijd = 0; st.stop = false; return flush(); }, gewijzigd: gewijzigd,
    get snap() { return snap; }, get bestanden() { return bestanden; }, get toestand() { return st; },
    sessieVan: sessieVan, wachtOpAanmelden: wachtOpAanmelden, lanceer: lanceer, productdata: productdata,
    beoordeelLater: beoordeelLater, trekBeoordelingIn: trekBeoordelingIn, wisBeoordelingGeweigerd: wisBeoordelingGeweigerd,
    trekLanceringIn: trekLanceringIn
  };
})();
