/* VERSIE 0.6.0 */
/*
 * Techniek – regels.
 * Zuivere functies, zonder scherm, netwerk of opslag, zodat de tests exact de
 * code testen die op het toestel en in het Apps Script draait.
 * Werkt in de browser (window.TechniekLogic), in Node (module.exports) en in
 * Apps Script: Code.gs bevat een letterlijke kopie van het blok tussen de
 * markeringen REGELS-BEGIN en REGELS-EINDE (een test controleert dat).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TechniekLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // ===== REGELS-BEGIN =====
  var VERSIE = '0.6.0';

  var T = {
    CONCEPT: 'Concept', OPEN: 'Open', GEMELD: 'Hersteld gemeld',
    GOEDGEKEURD: 'Goedgekeurd', GOEDGEKEURD_TIJDELIJK: 'Goedgekeurd (tijdelijk)', GEANNULEERD: 'Geannuleerd'
  };
  var URGENTIES = ['Dringend', 'Gewoon', 'Nice-to-have'];
  var RECHTEN = ['Aanmaken', 'Lanceren', 'Melden', 'Goedkeuren', 'Vrijgeven', 'Reviewen', 'Bestelling aanvragen', 'Bestellen', 'Beheer'];
  var SOORTEN = ['aangemaakt', 'verwijderd', 'gewijzigd', 'gelanceerd', 'hersteld_gemeld', 'vrijgegeven', 'goedgekeurd', 'afgekeurd', 'herzien', 'geannuleerd', 'afdruk_opnieuw', 'toegewezen'];
  var MAX = { kort: 80, initialen: 40, tekst: 4000, reden: 500, onderdeel: 200 };
  var B = { AANGEVRAAGD: 'Aangevraagd', BESTELD: 'Besteld', GELEVERD: 'Geleverd', GEWEIGERD: 'Geweigerd' };
  var BESTEL_SOORTEN = ['bestelling_aangevraagd', 'bestelling_gewijzigd', 'bestelling_besteld', 'bestelling_geweigerd', 'bestelling_geleverd'];
  var ID_VORM = /^[A-Za-z0-9_-]{1,80}$/;   // vorm van een herstellings-ID (= ID_RE van Code.gs)

  /* ---------------- Tabbladen: kolomkop, sleutel, soort ----------------
     soort: tekst · tijd (ms, in de Sheet een datum-tijd) · datum ('JJJJ-MM-DD', in de Sheet een datum)
            · getal · jn (true/false, in de Sheet 'ja'/'nee'/leeg) · json */
  var KOLOMMEN = {
    Herstellingen: [
      ['Nummer', 'nummer', 'tekst'], ['ID', 'id', 'tekst'], ['Toestand', 'toestand', 'tekst'], ['In toestand sinds', 'inToestandSinds', 'tijd'],
      ['Toegewezen aan', 'toegewezen', 'tekst'], ['Lijn', 'lijn', 'tekst'], ['Machine/onderdeel', 'machine', 'tekst'], ['Urgentie', 'urgentie', 'tekst'],
      ['Blokkerend', 'blokkerend', 'jn'], ['Beschrijving', 'beschrijving', 'tekst'], ['Transcriptie', 'transcriptie', 'tekst'], ['Transcriptie-toestand', 'transcriptieToestand', 'tekst'],
      ['Aangemaakt door', 'aangemaaktDoor', 'tekst'], ['Aangemaakt op', 'aangemaaktOp', 'tijd'], ['Gelanceerd door', 'gelanceerdDoor', 'tekst'], ['Gelanceerd op', 'gelanceerdOp', 'tijd'],
      ['Uitgevoerd door (initialen)', 'uitgevoerdDoor', 'tekst'], ['Uitgevoerd op', 'uitgevoerdOp', 'datum'], ['Hersteld gemeld door', 'gemeldDoor', 'tekst'], ['Hersteld gemeld op', 'gemeldOp', 'tijd'],
      ['Tijdelijk', 'tijdelijk', 'jn'], ['Einddatum definitief', 'einddatum', 'datum'], ['Nog te doen', 'nogTeDoen', 'tekst'],
      ['Lijnvrijgave nodig', 'vrijgaveNodig', 'jn'], ['Lijn vrijgegeven door', 'vrijgegevenDoor', 'tekst'], ['Lijn vrijgegeven op', 'vrijgegevenOp', 'tijd'],
      ['Gecontroleerd door', 'gecontroleerdDoor', 'tekst'], ['Gecontroleerd op', 'gecontroleerdOp', 'tijd'], ['Aantal afkeuringen', 'afkeuringen', 'getal'], ['Laatste afkeurreden', 'afkeurreden', 'tekst'],
      ['Bladversie', 'bladversie', 'getal'], ['Opvolging van', 'opvolgingVan', 'tekst'], ['Opgevolgd door', 'opgevolgdDoor', 'tekst'], ['Opmerking', 'opmerking', 'tekst'], ['Annuleerreden', 'annuleerreden', 'tekst'],
      ['Foto 1', 'foto1', 'tekst'], ['Foto 2', 'foto2', 'tekst'], ['Foto resultaat', 'fotoResultaat', 'tekst'], ['Spraaknotitie', 'spraak', 'tekst'],
      ['Laatst geprint op', 'laatstGeprint', 'tijd'], ['Laatst gewijzigd', 'laatstGewijzigd', 'tijd'], ['Laatste gebeurtenis', 'laatsteGebeurtenis', 'tekst'],
      ['Onderhoudsregister', 'register', 'tekst']
    ],
    Concepten: [
      ['ID', 'id', 'tekst'], ['Soort', 'soort', 'tekst'], ['Toegewezen aan', 'toegewezen', 'tekst'], ['Lijn', 'lijn', 'tekst'], ['Machine/onderdeel', 'machine', 'tekst'],
      ['Urgentie', 'urgentie', 'tekst'], ['Blokkerend', 'blokkerend', 'jn'], ['Beschrijving', 'beschrijving', 'tekst'], ['Transcriptie', 'transcriptie', 'tekst'],
      ['Transcriptie-toestand', 'transcriptieToestand', 'tekst'], ['Na te lezen', 'naTeLezen', 'tekst'], ['Opgeschoond', 'opgeschoond', 'tekst'], ['Einddatum definitief', 'einddatum', 'datum'], ['Opvolging van', 'opvolgingVan', 'tekst'],
      ['Aangemaakt door', 'aangemaaktDoor', 'tekst'], ['Aangemaakt op', 'aangemaaktOp', 'tijd'], ['Foto 1', 'foto1', 'tekst'], ['Foto 2', 'foto2', 'tekst'], ['Spraaknotitie', 'spraak', 'tekst'],
      ['Veldtijden', 'veldtijden', 'json'], ['Laatst gewijzigd', 'laatstGewijzigd', 'tijd'], ['Laatste gebeurtenis', 'laatsteGebeurtenis', 'tekst']
    ],
    Bestellingen: [
      ['ID', 'id', 'tekst'], ['Toestand', 'toestand', 'tekst'], ['Onderdeel', 'onderdeel', 'tekst'], ['Info', 'info', 'tekst'], ['Foto', 'foto', 'tekst'],
      ['Herstelling (ID)', 'herstelling', 'tekst'], ['Herstelling (nummer)', 'nummer', 'tekst'], ['Lijn', 'lijn', 'tekst'],
      ['Aangevraagd door', 'aangevraagdDoor', 'tekst'], ['Aangevraagd op', 'aangevraagdOp', 'tijd'], ['Besteld door', 'besteldDoor', 'tekst'], ['Besteld op', 'besteldOp', 'tijd'],
      ['Geweigerd door', 'geweigerdDoor', 'tekst'], ['Geweigerd op', 'geweigerdOp', 'tijd'], ['Reden weigering', 'weigerreden', 'tekst'],
      ['Geleverd door', 'geleverdDoor', 'tekst'], ['Geleverd op', 'geleverdOp', 'tijd'], ['Laatst gewijzigd', 'laatstGewijzigd', 'tijd'], ['Laatste gebeurtenis', 'laatsteGebeurtenis', 'tekst']
    ],
    Afdrukverzoeken: [
      ['ID', 'id', 'tekst'], ['Herstelling (nummer)', 'nummer', 'tekst'], ['Herstelling (ID)', 'herstelling', 'tekst'], ['Bladversie', 'bladversie', 'getal'],
      ['Reden', 'reden', 'tekst'], ['Toelichting', 'toelichting', 'tekst'], ['Blokkerend', 'blokkerend', 'jn'], ['Dringend', 'dringend', 'jn'],
      ['Aangevraagd door', 'aangevraagdDoor', 'tekst'], ['Aangevraagd op', 'aangevraagdOp', 'tijd'], ['Pdf', 'pdf', 'tekst'], ['Toestand', 'toestand', 'tekst'],
      ['Pogingen', 'pogingen', 'getal'], ['Laatste fout', 'fout', 'tekst'], ['Geprint op', 'geprintOp', 'tijd'], ['Printscript', 'printscript', 'tekst']
    ],
    Log: [
      ['Tijdstip toestel', 'tsToestel', 'tijd'], ['Tijdstip server', 'tsServer', 'tijd'], ['Gebeurtenis-ID', 'id', 'tekst'], ['Doel', 'doel', 'tekst'],
      ['Soort', 'soort', 'tekst'], ['Gebruiker', 'gebruiker', 'tekst'], ['Toestel', 'toestel', 'tekst'], ['Resultaat', 'resultaat', 'tekst'], ['Inhoud', 'inhoud', 'tekst']
    ],
    Gebruikers: [['Naam', 'naam', 'tekst'], ['Initialen', 'initialen', 'tekst'], ['Actief', 'actief', 'jn'], ['Gedeeld', 'gedeeld', 'jn']]
      .concat(RECHTEN.map(function (r) { return [r, 'recht:' + r, 'jn']; })),
    Sessies: [['ID', 'id', 'tekst'], ['Sessie-hash', 'hash', 'tekst'], ['Gebruiker', 'gebruiker', 'tekst'], ['Toestel', 'toestel', 'tekst'], ['Soort', 'soort', 'tekst'], ['Aangemaakt', 'aangemaakt', 'tijd'], ['Laatst gezien', 'laatstGezien', 'tijd']],
    Lijnen: [['Naam', 'naam', 'tekst'], ['Zone', 'zone', 'tekst'], ['Volgorde', 'volgorde', 'getal'], ['Actief', 'actief', 'jn']],
    Techniekers: [['Initialen', 'initialen', 'tekst'], ['Naam', 'naam', 'tekst'], ['Actief', 'actief', 'jn']]
  };
  var BEGIN_LIJNEN = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10', 'STICKS', 'MULTI', 'VOLPAK', 'GELPACK 1', 'GELPACK 2', 'PREMADE', 'Overige'];

  /* ---------------- Hulpfuncties ---------------- */
  function heeft(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function kopie(o) { var u = {}; for (var k in o) if (heeft(o, k)) u[k] = o[k]; return u; }
  function leeg(v) { return v === undefined || v === null || v === ''; }

  /** Tekst opschonen: stuurtekens weg, witruimte samen, lengte begrensd. Lege tekst blijft ''. */
  function schoon(v, max) {
    if (v === undefined || v === null) return '';
    var s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\r\n?/g, '\n');
    s = s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    return s.length > max ? s.slice(0, max) : s;
  }

  /** Belgische kalenderdatum 'JJJJ-MM-DD' van een tijdstip (ms), zonder Intl: zomertijd van de
      laatste zondag van maart tot de laatste zondag van oktober, telkens om 01:00 UTC. */
  function laatsteZondag(jaar, maand) { var d = new Date(Date.UTC(jaar, maand + 1, 0)); return d.getUTCDate() - d.getUTCDay(); }
  function datumBrussel(ms) {
    var j = new Date(ms).getUTCFullYear();
    var zomer = ms >= Date.UTC(j, 2, laatsteZondag(j, 2), 1) && ms < Date.UTC(j, 9, laatsteZondag(j, 9), 1);
    var d = new Date(ms + (zomer ? 2 : 1) * 3600000);
    return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
  }
  function isDatum(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return d.getUTCMonth() === +p[1] - 1 && d.getUTCDate() === +p[2];
  }

  function heeftRecht(g, recht) {
    if (!g || !g.rechten) return false;
    return g.rechten.indexOf('Beheer') >= 0 || g.rechten.indexOf(recht) >= 0;
  }
  function isBeheer(g) { return !!(g && g.rechten && g.rechten.indexOf('Beheer') >= 0); }
  /** Wie iets deed, zoals het in de Sheet komt: "GV", of "Techniekers (AB)" voor de gedeelde tablet. */
  function wie(g, initialen) { return g.gedeeld ? g.naam + ' (' + initialen + ')' : g.naam; }
  /** De gebruiker achter "Techniekers (AB)" is "Techniekers". */
  function gebruikerVan(tekst) { return String(tekst || '').replace(/ \(.*\)$/, ''); }
  function isAfgesloten(item) { return item.toestand === T.GOEDGEKEURD || item.toestand === T.GOEDGEKEURD_TIJDELIJK || item.toestand === T.GEANNULEERD; }
  function isBestellingAfgesloten(b) { return b.toestand === B.GELEVERD || b.toestand === B.GEWEIGERD; }
  /** Sinds wanneer een bestelling in haar toestand staat (geen eigen kolom). */
  function bestelSinds(b) { return b.geleverdOp || b.geweigerdOp || b.besteldOp || b.aangevraagdOp || 0; }

  function nee(code, reden) { return { ok: false, code: code, reden: reden }; }

  /* ---------------- Wat mag, in welke toestand, door wie ----------------
     kan(soort, item, g) kijkt alleen naar toestand, rechten en vier ogen, niet naar de ingevulde velden.
     De app gebruikt het om knoppen te tonen; het script om te weigeren. */
  function kan(soort, item, g) {
    if (SOORTEN.indexOf(soort) < 0) return nee('soort', 'Onbekende handeling "' + soort + '".');
    if (soort === 'aangemaakt') {
      if (item) return nee('bestaat', 'Dit concept bestaat al.');
      return heeftRecht(g, 'Aanmaken') ? { ok: true } : nee('recht', 'Je mag geen herstelling aanmaken.');
    }
    if (!item) return nee('onbekend', 'Deze herstelling bestaat niet (meer).');
    // Alleen op het toestel: een lancering in de wachtrij legt het concept vast tot ze verzonden is.
    if (item.lanceringWacht) return nee('toestand', 'De lancering wacht op verbinding: het concept ligt vast.');
    var t = item.toestand;
    function in_() { for (var i = 0; i < arguments.length; i++) if (t === arguments[i]) return true; return false; }
    function toestandFout() { return nee('toestand', 'Kan niet: de herstelling staat op "' + t + '".'); }
    switch (soort) {
      case 'verwijderd':
        if (!in_(T.CONCEPT)) return toestandFout();
        if (item.soort === 'opvolging') return nee('toestand', 'Een opvolgconcept kan alleen geannuleerd worden, met een reden.');
        if (!heeftRecht(g, 'Aanmaken') || (item.aangemaaktDoor !== g.naam && !isBeheer(g))) return nee('recht', 'Alleen wie het concept maakte, mag het verwijderen.');
        return { ok: true };
      case 'gewijzigd':
        if (!in_(T.CONCEPT)) return nee('toestand', 'Na het lanceren ligt de inhoud vast; gebruik "Herzien".');
        if (heeftRecht(g, 'Lanceren') || (heeftRecht(g, 'Aanmaken') && item.aangemaaktDoor === g.naam)) return { ok: true };
        return nee('recht', 'Je mag dit concept niet bewerken.');
      case 'gelanceerd':
        if (!in_(T.CONCEPT)) return in_(T.OPEN, T.GEMELD, T.GOEDGEKEURD, T.GOEDGEKEURD_TIJDELIJK) ? nee('toestand', 'Al gelanceerd als ' + (item.nummer || '?') + '.') : toestandFout();
        return heeftRecht(g, 'Lanceren') ? { ok: true } : nee('recht', 'Je mag niet lanceren.');
      case 'hersteld_gemeld':
        if (!in_(T.OPEN)) return t === T.GEMELD ? nee('toestand', 'Al hersteld gemeld door ' + item.gemeldDoor + '.') : toestandFout();
        return heeftRecht(g, 'Melden') ? { ok: true } : nee('recht', 'Je mag geen herstelling melden.');
      case 'vrijgegeven':
        if (!in_(T.GEMELD)) return toestandFout();
        if (item.vrijgaveNodig !== true) return nee('toestand', 'Voor deze herstelling is geen lijnvrijgave nodig.');
        if (item.vrijgegevenDoor) return nee('toestand', 'De lijn is al vrijgegeven door ' + item.vrijgegevenDoor + '.');
        return heeftRecht(g, 'Vrijgeven') ? { ok: true } : nee('recht', 'Je mag de lijn niet vrijgeven.');
      case 'goedgekeurd':
      case 'afgekeurd':
        if (!in_(T.GEMELD)) return in_(T.GOEDGEKEURD, T.GOEDGEKEURD_TIJDELIJK) ? nee('toestand', 'Al goedgekeurd door ' + item.gecontroleerdDoor + '.') : toestandFout();
        if (!heeftRecht(g, 'Goedkeuren')) return nee('recht', 'Je mag niet goed- of afkeuren.');
        if (gebruikerVan(item.gemeldDoor) === g.naam && !isBeheer(g)) return nee('vierogen', 'Je hebt deze herstelling zelf gemeld; iemand anders moet ze controleren.');
        if (soort === 'goedgekeurd' && item.vrijgaveNodig === true && !item.vrijgegevenDoor) return nee('vrijgave', 'De lijn is nog niet vrijgegeven.');
        return { ok: true };
      case 'herzien':
        if (!in_(T.OPEN)) return toestandFout();
        return heeftRecht(g, 'Lanceren') ? { ok: true } : nee('recht', 'Je mag niet herzien.');
      case 'geannuleerd':
        if (!in_(T.CONCEPT, T.OPEN)) return toestandFout();
        return heeftRecht(g, 'Lanceren') ? { ok: true } : nee('recht', 'Je mag niet annuleren.');
      case 'afdruk_opnieuw':
        if (!in_(T.OPEN, T.GEMELD)) return toestandFout();
        return heeftRecht(g, 'Lanceren') ? { ok: true } : nee('recht', 'Je mag niet laten afdrukken.');
      case 'toegewezen':
        if (!in_(T.CONCEPT, T.OPEN)) return toestandFout();
        return heeftRecht(g, 'Lanceren') ? { ok: true } : nee('recht', 'Je mag niet toewijzen.');
    }
    return nee('soort', 'Onbekende handeling.');
  }

  /** Welke handelingen deze gebruiker nu op dit item kan doen (voor de knoppen). */
  function acties(item, g) {
    return SOORTEN.filter(function (s) { return s !== 'aangemaakt' && kan(s, item, g).ok; });
  }

  /* ---------------- Meerdere lijnen (0.6.0, vraag LVH 16-12-2026) ----------------
     Een herstelling kan voor meerdere lijnen gelden. Het veld Lijn blijft één tekst: de lijnen met ", " ertussen, in de volgorde
     van het tabblad Lijnen ("L1, L2, L7"). Eén lijn blijft gewoon "L1", dus bestaande gegevens hoeven niet omgezet te worden.
     Toestand, melding, vrijgave en goedkeuring gelden voor alle lijnen samen (beslist LVH 16-12-2026). "Overige" staat altijd alleen.
     Een lijnnaam mag daarom geen komma bevatten (Beheer weigert dat). */
  var LIJN_SCHEIDING = ', ', OVERIGE = 'Overige', MAX_LIJN_TEKST = 400;
  /** De lijnen van een herstelling, concept of bestelling als lijst (zonder dubbels): "L1, L2" → ['L1', 'L2']; leeg → []. */
  function lijnenVan(v) {
    var a = Array.isArray(v) ? v : String(v == null ? '' : v).split(',');
    var u = [];
    a.forEach(function (x) { var s = schoon(x, MAX.kort); if (s && u.indexOf(s) < 0) u.push(s); });
    return u;
  }
  /** Lijst → tekst voor het veld Lijn, in de volgorde van `volgorde` (de namen uit Lijnen); onbekende achteraan in hun volgorde. */
  function lijnTekst(lijst, volgorde) {
    var a = lijnenVan(lijst), v = volgorde || [];
    a = a.map(function (x, i) { var k = v.indexOf(x); return { x: x, k: k < 0 ? v.length + i : k }; })
      .sort(function (p, q) { return p.k - q.k; }).map(function (o) { return o.x; });
    return a.join(LIJN_SCHEIDING);
  }
  /** Geldt dit item (veld lijn) voor lijn `l`? Met een lijst: voor minstens één ervan. */
  function heeftLijn(item, l) {
    var mijn = lijnenVan(item && item.lijn), want = Array.isArray(l) ? l : [l];
    return want.some(function (x) { return mijn.indexOf(x) >= 0; });
  }
  /** Lijnen voor op het scherm en het blad, zonder "Overige": [] als er geen echte lijn is. */
  function echteLijnen(v) { return lijnenVan(v).filter(function (x) { return x !== OVERIGE; }); }

  /* ---------------- Velden nakijken ----------------
     ctx: { nu (ms), lijnen: [namen], techniekers: [initialen], lijnenUit: [namen van uitgezette lijnen] } */
  function veldLijn(v, ctx, ookUit) {
    // v: een tekst ("L1" of "L1, L2") of een lijst. Elke lijn moet bestaan.
    // ookUit: een toestel dat zonder verbinding werkte, kan een lijn kiezen die intussen uitgezet is. Die geldt, met een notitie in Log.
    var a = lijnenVan(v), notities = [];
    if (a.length > 1 && a.indexOf(OVERIGE) >= 0) return { fout: '"' + OVERIGE + '" kan niet samen met een lijn.' };
    for (var i = 0; i < a.length; i++) {
      var s = a[i];
      if (s.indexOf(',') >= 0) return { fout: 'Onbekende lijn "' + s + '".' };
      if (ctx.lijnen && ctx.lijnen.indexOf(s) < 0) {
        if (ookUit && (ctx.lijnenUit || []).indexOf(s) >= 0) notities.push('Lijn "' + s + '" staat intussen uit.');
        else return { fout: 'Onbekende lijn "' + s + '".' };
      }
    }
    var t = lijnTekst(a, (ctx.lijnen || []).concat(ctx.lijnenUit || []));
    if (t.length > MAX_LIJN_TEKST) return { fout: 'Te veel lijnen gekozen.' };
    return notities.length ? { waarde: t, notitie: notities.join(' ') } : { waarde: t };
  }
  function veldUrgentie(v) {
    if (leeg(v)) return { waarde: 'Gewoon' };
    return URGENTIES.indexOf(v) >= 0 ? { waarde: v } : { fout: 'Onbekende urgentie "' + v + '".' };
  }
  function veldToegewezen(v, ctx) {
    var s = schoon(v, MAX.initialen);
    if (s && ctx.techniekers && ctx.techniekers.indexOf(s) < 0) return { fout: 'Onbekende technieker "' + s + '".' };
    return { waarde: s };
  }

  /* ---------------- Een gebeurtenis toepassen ----------------
     verwerk(item, ev, g, ctx) → { ok:false, code, reden }
       of { ok:true, item (nieuw, of null bij verwijderen), afdruk: {reden, toelichting} | null,
            opvolg: nieuw concept | null, koppel: {nummer, opgevolgdDoor} | null, inhoud: {veld:{oud,nieuw}} }
     ev: { id, ts, soort, doel, data }. ctx: { nu, lijnen, techniekers, nummer (alleen bij gelanceerd) }.
     Het script schrijft de uitkomst weg; de app gebruikt dezelfde functie om een handeling vooraf te tonen. */
  function verwerk(item, ev, g, ctx) {
    var k = kan(ev.soort, item, g);
    if (!k.ok) return k;
    var d = ev.data || {}, ts = ev.ts, n = item ? kopie(item) : {}, afdruk = null, opvolg = null, koppel = null, annuleerAfdruk = false, notitie = '', r;
    function zet(veld, waarde) { n[veld] = waarde; }
    function verplicht(v, max) { var s = schoon(v, max); return s ? s : null; }

    switch (ev.soort) {
      case 'aangemaakt':
        if (!(d.fotos >= 1)) return nee('veld', 'Een herstelling heeft minstens één foto.');
        n = { id: ev.doel, toestand: T.CONCEPT, soort: 'gewoon', aangemaaktDoor: g.naam, aangemaaktOp: ts, veldtijden: {}, afkeuringen: 0 };
        r = veldLijn(d.lijn, ctx); zet('lijn', r.fout ? '' : r.waarde);   // uitgezette lijn: leeg, lanceren vraagt ze opnieuw
        if ((r = veldUrgentie(d.urgentie)).fout) return nee('veld', r.fout); zet('urgentie', r.waarde);
        if ((r = veldToegewezen(d.toegewezen, ctx)).fout) return nee('veld', r.fout); zet('toegewezen', r.waarde);
        zet('machine', schoon(d.machine, MAX.kort));
        zet('beschrijving', schoon(d.beschrijving, MAX.tekst));
        zet('blokkerend', d.blokkerend === true);
        break;

      case 'verwijderd':
        return { ok: true, item: null, afdruk: null, opvolg: null, koppel: null, inhoud: {} };

      case 'gewijzigd': {
        // Laatste wijziging wint per veld: een veld dat intussen door een latere wijziging gezet werd, blijft.
        var tijden = kopie(n.veldtijden || {}), velden = ['lijn', 'machine', 'urgentie', 'blokkerend', 'beschrijving'];
        if (n.soort === 'opvolging') velden.push('einddatum');
        var iets = false;
        for (var i = 0; i < velden.length; i++) {
          var f = velden[i];
          if (!heeft(d, f)) continue;
          iets = true;
          if ((tijden[f] || 0) > ts) continue;
          if (f === 'lijn') { if ((r = veldLijn(d.lijn, ctx, true)).fout) return nee('veld', r.fout); zet('lijn', r.waarde); if (r.notitie) notitie = r.notitie; }
          else if (f === 'urgentie') { if ((r = veldUrgentie(d.urgentie)).fout) return nee('veld', r.fout); zet('urgentie', r.waarde); }
          else if (f === 'blokkerend') zet('blokkerend', d.blokkerend === true);
          else if (f === 'einddatum') { if (!isDatum(d.einddatum)) return nee('veld', 'Einddatum ongeldig.'); zet('einddatum', d.einddatum); }
          else zet(f, schoon(d[f], f === 'machine' ? MAX.kort : MAX.tekst));
          // Wie de beschrijving aanpaste (of het voorstel overnam), las ze: de punten en het voorstel uit spraak vervallen.
          if (f === 'beschrijving') { zet('naTeLezen', ''); zet('opgeschoond', ''); }
          tijden[f] = ts;
        }
        if (!iets) return nee('veld', 'Niets gewijzigd.');
        zet('veldtijden', tijden);
        break;
      }

      case 'gelanceerd':
        if (heeft(d, 'toegewezen')) { if ((r = veldToegewezen(d.toegewezen, ctx)).fout) return nee('veld', r.fout); zet('toegewezen', r.waarde); }
        if (!lijnenVan(n.lijn).length) return nee('veld', 'Kies eerst een lijn.');
        if (!n.beschrijving) return nee('veld', 'Vul eerst een beschrijving in.');
        if (n.soort === 'opvolging' && !isDatum(n.einddatum)) return nee('veld', 'Een opvolging heeft een einddatum nodig.');
        if (!ctx.nummer) return nee('server', 'Lanceren kan alleen met verbinding.');
        zet('nummer', ctx.nummer); zet('toestand', T.OPEN); zet('inToestandSinds', ts);
        zet('gelanceerdDoor', g.naam); zet('gelanceerdOp', ts); zet('bladversie', 1);
        if (!(n.afkeuringen >= 0)) zet('afkeuringen', 0);
        afdruk = { reden: n.soort === 'opvolging' ? 'opvolging' : 'lancering', toelichting: '' };
        if (n.opvolgingVan) koppel = { nummer: n.opvolgingVan, opgevolgdDoor: ctx.nummer };
        delete n.soort; delete n.veldtijden; delete n.naTeLezen; delete n.opgeschoond;   // de omzetting van een opname kan nog lopen: Transcriptie-toestand blijft
        break;

      case 'hersteld_gemeld': {
        var ini = verplicht(d.initialen, MAX.initialen);
        if (ini) ini = ini.toUpperCase();   // "ab" en "AB" zijn dezelfde technieker
        if (!ini) return nee('veld', 'Vul de initialen in van wie hersteld heeft.');
        if (!isDatum(d.uitgevoerdOp)) return nee('veld', 'Vul de datum van uitvoering in.');
        var vandaag = datumBrussel(ctx.nu);
        if (d.uitgevoerdOp > vandaag) return nee('veld', 'De datum van uitvoering ligt in de toekomst.');
        if (n.gelanceerdOp && d.uitgevoerdOp < datumBrussel(n.gelanceerdOp)) return nee('veld', 'De datum van uitvoering ligt vóór het lanceren.');
        if (d.vrijgaveNodig !== true && d.vrijgaveNodig !== false) return nee('veld', 'Kies of lijnvrijgave nodig is.');
        zet('tijdelijk', d.tijdelijk === true);
        if (d.tijdelijk === true) {
          if (!isDatum(d.einddatum) || d.einddatum <= datumBrussel(Math.min(ts, ctx.nu))) return nee('veld', 'Een tijdelijke herstelling heeft een einddatum na vandaag nodig.');
          var nog = verplicht(d.nogTeDoen, MAX.tekst);
          if (!nog) return nee('veld', 'Beschrijf wat er nog moet gebeuren.');
          zet('einddatum', d.einddatum); zet('nogTeDoen', nog);
        } else { if (!n.opvolgingVan) zet('einddatum', ''); zet('nogTeDoen', ''); }
        if (g.gedeeld && d.fotoResultaat) return nee('veld', 'Op de gedeelde tablet kan geen resultaatfoto.');
        zet('uitgevoerdDoor', ini); zet('uitgevoerdOp', d.uitgevoerdOp);
        zet('gemeldDoor', wie(g, ini)); zet('gemeldOp', ts);
        zet('vrijgaveNodig', d.vrijgaveNodig); zet('vrijgegevenDoor', ''); zet('vrijgegevenOp', '');
        zet('opmerking', schoon(d.opmerking, MAX.tekst));
        zet('toestand', T.GEMELD); zet('inToestandSinds', ts);
        break;
      }

      case 'vrijgegeven':
        if (g.gedeeld && !verplicht(d.initialen, MAX.initialen)) return nee('veld', 'Vul je initialen in.');
        zet('vrijgegevenDoor', wie(g, schoon(d.initialen, MAX.initialen).toUpperCase())); zet('vrijgegevenOp', ts);
        break;

      case 'goedgekeurd':
        zet('gecontroleerdDoor', g.naam); zet('gecontroleerdOp', ts); zet('inToestandSinds', ts);
        if (n.tijdelijk === true) {
          zet('toestand', T.GOEDGEKEURD_TIJDELIJK);
          opvolg = {
            id: 'opv-' + ev.id, toestand: T.CONCEPT, soort: 'opvolging', opvolgingVan: n.nummer,
            lijn: n.lijn, machine: n.machine, urgentie: 'Gewoon', blokkerend: false, beschrijving: n.nogTeDoen,
            einddatum: n.einddatum, foto1: n.foto1 || '', foto2: n.foto2 || '', toegewezen: '',
            aangemaaktDoor: g.naam, aangemaaktOp: ts, veldtijden: {}, afkeuringen: 0, laatstGewijzigd: ctx.nu, laatsteGebeurtenis: ev.id
          };
          zet('opgevolgdDoor', opvolg.id);
        } else zet('toestand', T.GOEDGEKEURD);
        break;

      case 'afgekeurd': {
        var reden = verplicht(d.reden, MAX.reden);
        if (!reden) return nee('veld', 'Geef de reden van de afkeuring.');
        if (heeft(d, 'beschrijving')) {
          var b = schoon(d.beschrijving, MAX.tekst);
          if (!b) return nee('veld', 'De beschrijving mag niet leeg zijn.');
          zet('beschrijving', b);
        }
        if (!n.opvolgingVan) zet('einddatum', '');   // de deadline van een opvolging blijft
        ['uitgevoerdDoor', 'uitgevoerdOp', 'gemeldDoor', 'gemeldOp', 'nogTeDoen', 'vrijgegevenDoor', 'vrijgegevenOp', 'opmerking', 'fotoResultaat'].forEach(function (f) { zet(f, ''); });
        zet('tijdelijk', false); zet('vrijgaveNodig', '');
        zet('afkeuringen', (n.afkeuringen || 0) + 1); zet('afkeurreden', reden);
        zet('bladversie', (n.bladversie || 1) + 1); zet('toestand', T.OPEN); zet('inToestandSinds', ts);
        afdruk = { reden: 'herzien', toelichting: 'Afgekeurd: ' + reden };
        break;
      }

      case 'herzien': {
        var redenH = verplicht(d.reden, MAX.reden);
        if (!redenH) return nee('veld', 'Geef de reden van de herziening.');
        var gewijzigd = false;
        if (heeft(d, 'lijn')) { if ((r = veldLijn(d.lijn, ctx)).fout || !r.waarde) return nee('veld', r.fout || 'Kies een lijn.'); gewijzigd = gewijzigd || r.waarde !== lijnTekst(n.lijn, ctx.lijnen); zet('lijn', r.waarde); }
        if (heeft(d, 'machine')) { var m = schoon(d.machine, MAX.kort); gewijzigd = gewijzigd || m !== (n.machine || ''); zet('machine', m); }
        if (heeft(d, 'urgentie')) {
          if ((r = veldUrgentie(d.urgentie)).fout) return nee('veld', r.fout);
          var u = n.blokkerend === true ? 'Dringend' : r.waarde;   // blokkerend blijft Dringend
          gewijzigd = gewijzigd || u !== n.urgentie; zet('urgentie', u);
        }
        if (heeft(d, 'beschrijving')) { var bh = schoon(d.beschrijving, MAX.tekst); if (!bh) return nee('veld', 'De beschrijving mag niet leeg zijn.'); gewijzigd = gewijzigd || bh !== n.beschrijving; zet('beschrijving', bh); }
        if (heeft(d, 'einddatum')) {
          if (!n.opvolgingVan) return nee('veld', 'Alleen een opvolging heeft een einddatum.');
          if (!isDatum(d.einddatum)) return nee('veld', 'Einddatum ongeldig.');
          gewijzigd = gewijzigd || d.einddatum !== n.einddatum; zet('einddatum', d.einddatum);
        }
        if (!gewijzigd) return nee('veld', 'Er is niets gewijzigd.');
        zet('bladversie', (n.bladversie || 1) + 1);
        afdruk = { reden: 'herzien', toelichting: 'Herzien: ' + redenH };
        break;
      }

      case 'geannuleerd': {
        var redenA = verplicht(d.reden, MAX.reden);
        if (!redenA) return nee('veld', 'Geef de reden van de annulering.');
        zet('annuleerreden', redenA); zet('toestand', T.GEANNULEERD); zet('inToestandSinds', ts);
        annuleerAfdruk = true;
        break;
      }

      case 'afdruk_opnieuw':
        afdruk = { reden: 'opnieuw', toelichting: schoon(d.reden, MAX.reden) };
        break;

      case 'toegewezen':
        if ((r = veldToegewezen(d.toegewezen, ctx)).fout) return nee('veld', r.fout);
        if (r.waarde === (n.toegewezen || '')) return nee('veld', 'Er is niets gewijzigd.');
        zet('toegewezen', r.waarde);
        break;
    }
    // Blokkerend betekent altijd Dringend (beslist 23-11).
    if (n.blokkerend === true) n.urgentie = 'Dringend';
    n.laatstGewijzigd = ctx.nu;
    n.laatsteGebeurtenis = ev.id;
    return { ok: true, item: n, afdruk: afdruk, opvolg: opvolg, koppel: koppel, annuleerAfdruk: annuleerAfdruk, inhoud: verschil(item || {}, n), notitie: notitie };
  }

  /* ---------------- Bestellingen (deel 17) ----------------
     kanBestelling(soort, b, g): alleen toestand en rechten, zoals kan(). */
  function kanBestelling(soort, b, g) {
    if (BESTEL_SOORTEN.indexOf(soort) < 0) return nee('soort', 'Onbekende handeling "' + soort + '".');
    if (soort === 'bestelling_aangevraagd') {
      if (b) return nee('bestaat', 'Deze bestelling bestaat al.');
      return heeftRecht(g, 'Bestelling aanvragen') ? { ok: true } : nee('recht', 'Je mag geen bestelling aanvragen.');
    }
    if (!b) return nee('onbekend', 'Deze bestelling bestaat niet (meer).');
    var t = b.toestand, bestellen = heeftRecht(g, 'Bestellen');
    function toestandFout() { return nee('toestand', 'Kan niet: de bestelling staat op "' + t + '".'); }
    switch (soort) {
      case 'bestelling_gewijzigd':
        if (t !== B.AANGEVRAAGD && t !== B.BESTELD && t !== B.GELEVERD) return toestandFout();
        if (bestellen) return { ok: true };
        // De aanvrager zelf, zolang niemand besteld heeft; niet op de gedeelde tablet.
        if (t === B.AANGEVRAAGD && heeftRecht(g, 'Bestelling aanvragen') && !g.gedeeld && gebruikerVan(b.aangevraagdDoor) === g.naam) return { ok: true };
        return nee('recht', 'Je mag deze bestelling niet wijzigen.');
      case 'bestelling_besteld':
        if (t !== B.AANGEVRAAGD) return toestandFout();
        return bestellen ? { ok: true } : nee('recht', 'Je mag niet bestellen.');
      case 'bestelling_geweigerd':
        if (t !== B.AANGEVRAAGD && t !== B.BESTELD) return toestandFout();
        return bestellen ? { ok: true } : nee('recht', 'Je mag geen bestelling weigeren.');
      case 'bestelling_geleverd':
        if (t !== B.BESTELD) return toestandFout();
        return bestellen ? { ok: true } : nee('recht', 'Je mag een bestelling niet als geleverd melden.');
    }
    return nee('soort', 'Onbekende handeling.');
  }

  /** Welke handelingen deze gebruiker nu op deze bestelling kan doen (voor de knoppen). */
  function bestelActies(b, g) {
    return BESTEL_SOORTEN.filter(function (s) { return s !== 'bestelling_aangevraagd' && kanBestelling(s, b, g).ok; });
  }

  /** Het onderdeel: verplicht en hoogstens MAX.onderdeel tekens; te lang wordt geweigerd, niet afgekapt. */
  function veldOnderdeel(v) {
    var s = schoon(v, MAX.tekst);
    if (!s) return { fout: 'Vul het onderdeel in.' };
    if (s.length > MAX.onderdeel) return { fout: 'Het onderdeel is te lang (hoogstens ' + MAX.onderdeel + ' tekens).' };
    return { waarde: s };
  }

  /** verwerkBestelling(b, ev, g, ctx) → nee(...) of { ok, item, inhoud }. ctx: { nu, herstelling: {nummer, lijn} | null }. */
  function verwerkBestelling(b, ev, g, ctx) {
    var k = kanBestelling(ev.soort, b, g);
    if (!k.ok) return k;
    var d = ev.data || {}, ts = ev.ts, n = b ? kopie(b) : {}, r;
    switch (ev.soort) {
      case 'bestelling_aangevraagd': {
        if ((r = veldOnderdeel(d.onderdeel)).fout) return nee('veld', r.fout);
        var her = leeg(d.herstelling) ? '' : d.herstelling;
        if (her !== '' && (typeof her !== 'string' || !ID_VORM.test(her))) return nee('veld', 'Ongeldige herstelling.');
        var ini = '';
        if (g.gedeeld) {
          ini = schoon(d.initialen, MAX.initialen).toUpperCase();
          if (!ini) return nee('veld', 'Vul je initialen in.');
          if (d.foto === true) return nee('veld', 'Op de gedeelde tablet kan geen foto.');
        }
        var h = ctx.herstelling;
        n = {
          id: ev.doel, toestand: B.AANGEVRAAGD, onderdeel: r.waarde, info: schoon(d.info, MAX.tekst), foto: '', herstelling: her,
          nummer: h ? h.nummer || '' : '', lijn: h ? h.lijn || '' : '', aangevraagdDoor: wie(g, ini), aangevraagdOp: ts
        };
        break;
      }
      case 'bestelling_gewijzigd':
        // Geen veldtijden: wat het laatst bij het script aankomt, wint.
        if (!heeft(d, 'onderdeel') && !heeft(d, 'info')) return nee('veld', 'Niets gewijzigd.');
        if (heeft(d, 'onderdeel')) { if ((r = veldOnderdeel(d.onderdeel)).fout) return nee('veld', r.fout); n.onderdeel = r.waarde; }
        if (heeft(d, 'info')) n.info = schoon(d.info, MAX.tekst);
        if (!Object.keys(verschil(b, n)).length) return nee('veld', 'Er is niets gewijzigd.');
        break;
      case 'bestelling_besteld':
        n.besteldDoor = g.naam; n.besteldOp = ts; n.toestand = B.BESTELD;
        break;
      case 'bestelling_geweigerd': {
        var reden = schoon(d.reden, MAX.reden);
        if (!reden) return nee('veld', 'Geef de reden van de weigering.');
        n.weigerreden = reden; n.geweigerdDoor = g.naam; n.geweigerdOp = ts; n.toestand = B.GEWEIGERD;
        break;
      }
      case 'bestelling_geleverd':
        n.geleverdDoor = g.naam; n.geleverdOp = ts; n.toestand = B.GELEVERD;
        break;
    }
    n.laatstGewijzigd = ctx.nu;
    // De laatste 5 ID's: een herhaling na uitval blijft herkenbaar, ook als iemand anders intussen schreef.
    n.laatsteGebeurtenis = [ev.id].concat(String((b && b.laatsteGebeurtenis) || '').split(',').filter(Boolean)).slice(0, 5).join(',');
    return { ok: true, item: n, inhoud: verschil(b || {}, n) };
  }

  /** Mag deze gebruiker deze foto of opname bij dit item opladen? foto1/foto2/opname: bij een concept, door wie het mag bewerken.
      resultaat: door wie de melding deed, niet op de gedeelde tablet. Een foto die nog onderweg was toen iemand anders
      de volgende stap zette (lanceren, goedkeuren), mag nog binnenkomen zolang de cel leeg is; vervangen kan dan niet meer. */
  function kanUpload(soort, item, g) {
    if (!item) return nee('onbekend', soort === 'bestelfoto' ? 'Deze bestelling bestaat niet (meer).' : 'Deze herstelling bestaat niet (meer).');
    if (soort === 'bestelfoto') {
      if (g.gedeeld) return nee('recht', 'Op de gedeelde tablet kan geen foto.');
      if (item.toestand === B.GEWEIGERD) return nee('toestand', 'Een geweigerde bestelling krijgt geen foto meer.');
      if (kanBestelling('bestelling_gewijzigd', item, g).ok) return { ok: true };
      // De foto van de aanvraag mag nog binnenkomen zolang de cel leeg is, ook als iemand intussen bestelde.
      if (!item.foto && gebruikerVan(item.aangevraagdDoor) === g.naam) return { ok: true };
      return nee('recht', 'Je mag geen foto bij deze bestelling zetten.');
    }
    if (soort === 'foto1' || soort === 'foto2' || soort === 'opname') {
      // Een foto of opname die bij het lanceren nog onderweg was, mag nog binnenkomen zolang die cel leeg is; vervangen kan na het lanceren niet.
      if (item.toestand === T.OPEN && !item[soort === 'opname' ? 'spraak' : soort] && (item.aangemaaktDoor === g.naam || heeftRecht(g, 'Lanceren'))) return { ok: true };
      if (item.toestand !== T.CONCEPT) return nee('toestand', soort === 'opname' ? 'Opnemen kan alleen bij een concept.' : "Foto's kunnen alleen bij een concept.");
      return kan('gewijzigd', item, g);
    }
    if (soort === 'resultaat') {
      var laat = (item.toestand === T.GOEDGEKEURD || item.toestand === T.GOEDGEKEURD_TIJDELIJK) && !item.fotoResultaat;
      if (item.toestand !== T.GEMELD && !laat) return nee('toestand', 'Een resultaatfoto hoort bij een herstelling die hersteld gemeld is.');
      if (g.gedeeld) return nee('recht', 'Op de gedeelde tablet kan geen resultaatfoto.');
      if (gebruikerVan(item.gemeldDoor) !== g.naam) return nee('recht', 'Alleen wie de herstelling meldde, voegt de resultaatfoto toe.');
      return { ok: true };
    }
    return nee('soort', 'Onbekende soort foto.');
  }

  /** Mag deze gebruiker de opname opnieuw laten omzetten (online actie 'omzetten')? Wie het concept mag wijzigen, of wie mag lanceren. */
  function kanOmzetten(item, g) {
    if (!item) return nee('onbekend', 'Deze herstelling bestaat niet (meer).');
    if (!item.spraak) return nee('toestand', 'Er is geen opname.');
    if (heeftRecht(g, 'Lanceren') || kan('gewijzigd', item, g).ok) return { ok: true };
    return nee('recht', 'Je mag deze opname niet laten omzetten.');
  }

  /** Oud en nieuw per gewijzigd veld, voor Log.Inhoud. Zonder laatstGewijzigd en veldtijden. */
  function verschil(oud, nieuw) {
    var u = {}, ks = {}, k;
    for (k in oud) if (heeft(oud, k)) ks[k] = 1;
    for (k in nieuw) if (heeft(nieuw, k)) ks[k] = 1;
    for (k in ks) {
      if (k === 'laatstGewijzigd' || k === 'veldtijden' || k === 'laatsteGebeurtenis') continue;
      var a = leeg(oud[k]) ? '' : oud[k], b = leeg(nieuw[k]) ? '' : nieuw[k];
      if (a !== b) u[k] = { oud: a, nieuw: b };
    }
    return u;
  }
  /** Log.Inhoud als tekst, hoogstens 2000 tekens (of max: module B, waar Log de enige geschiedenis van oud en nieuw is). */
  function inhoudTekst(inhoud, max) {
    var s = JSON.stringify(inhoud || {});
    max = max || 2000;
    return s.length > max ? s.slice(0, max - 11) + '…(afgekapt)' : s;
  }

  /* ---------------- Beheer: vrij bewerken (deel 20) ----------------
     Alleen de vorm wordt nagekeken: geen regels van deel 4, geen gevolgen, geen koppeling blokkerend → Dringend.
     velden: { sleutel: { oud, nieuw } }. Een veld dat al op 'nieuw' staat, is geen botsing (herhaling na een verloren antwoord).
     opties: { nu, id (gebeurtenis-ID) }. → nee(code, reden) of { ok, item, gewijzigd: [sleutels], blad, inhoud } */
  var BLAD_VELDEN = ['nummer', 'lijn', 'machine', 'urgentie', 'blokkerend', 'beschrijving', 'einddatum', 'opvolgingVan', 'aangemaaktOp', 'aangemaaktDoor'];
  var BEHEER_TABS = ['Herstellingen', 'Concepten', 'Bestellingen', 'Gebruikers', 'Lijnen', 'Techniekers'];
  // Foto- en spraakkolommen niet: 'bestand' levert de Drive-ID uit de cel, dus geen willekeurige ID via Beheer.
  var NIET_BEWERKBAAR = ['id', 'laatstGewijzigd', 'laatsteGebeurtenis', 'veldtijden', 'inToestandSinds', 'foto1', 'foto2', 'fotoResultaat', 'spraak', 'foto'];
  function waardeTekst(v) { return JSON.stringify(leeg(v) ? '' : v); }
  // ja/nee: een lege cel geldt als nee (beheerLees_ en het dashboard geven dan false).
  function vergelijkWaarde(soort, v) { return soort === 'jn' ? String(v === true) : waardeTekst(v); }
  function beheerVeld(soort, v) {
    if (leeg(v)) return { waarde: '' };
    switch (soort) {
      case 'tijd': return typeof v === 'number' && v > 0 && v < 4102444800000 ? { waarde: v } : { fout: 'geen geldig tijdstip' };
      case 'datum': return isDatum(v) ? { waarde: v } : { fout: 'geen geldige datum' };
      case 'getal': return typeof v === 'number' && isFinite(v) ? { waarde: v } : { fout: 'geen getal' };
      case 'jn': return v === true || v === false ? { waarde: v } : { fout: 'moet ja of nee zijn' };
      default: return typeof v === 'string' || typeof v === 'number' ? { waarde: schoon(v, MAX.tekst) } : { fout: 'geen tekst' };
    }
  }
  function beheerToepassen(item, tab, velden, opties) {
    if (BEHEER_TABS.indexOf(tab) < 0) return nee('veld', 'Dit kan de beheerder niet bewerken.');
    if (!velden || typeof velden !== 'object' || Array.isArray(velden) || !Object.keys(velden).length) return nee('veld', 'Er is niets gewijzigd.');
    var isBest = tab === 'Bestellingen', isHerst = tab === 'Herstellingen' || tab === 'Concepten', isItem = isHerst || isBest, soorten = {};
    KOLOMMEN[tab].forEach(function (k) { soorten[k[1]] = k[2]; });
    if (tab === 'Concepten') soorten.toestand = 'tekst';   // geen kolom: een andere toestand laat de rij verhuizen
    var n = item ? kopie(item) : {}, gewijzigd = [], inhoud = {}, toestanden = [], TS = isBest ? B : T;
    for (var t in TS) if (heeft(TS, t)) toestanden.push(TS[t]);
    for (var k in velden) {
      if (!heeft(velden, k)) continue;
      if (!heeft(soorten, k) || NIET_BEWERKBAAR.indexOf(k) >= 0) return nee('veld', 'Het veld "' + k + '" kan niet bewerkt worden.');
      var v = velden[k];
      if (!v || typeof v !== 'object' || !heeft(v, 'nieuw')) return nee('veld', 'Het veld "' + k + '" heeft geen nieuwe waarde.');
      var r = beheerVeld(soorten[k], v.nieuw);
      if (r.fout) return nee('veld', k + ': ' + r.fout + '.');
      if (k === 'toestand' && toestanden.indexOf(r.waarde) < 0) return nee('veld', 'Onbekende toestand "' + r.waarde + '".');
      if (k === 'urgentie' && r.waarde && URGENTIES.indexOf(r.waarde) < 0) return nee('veld', 'Onbekende urgentie "' + r.waarde + '".');
      if (k === 'nummer' && r.waarde && !/^H-\d{4}-\d{4,}$/.test(r.waarde)) return nee('veld', 'Een nummer ziet eruit als H-2026-0042.');
      if ((k === 'naam' && tab !== 'Techniekers') || (k === 'initialen' && tab === 'Techniekers')) { if (!r.waarde) return nee('veld', 'De ' + k + ' mag niet leeg zijn.'); }
      var nu = item ? item[k] : '';
      if (vergelijkWaarde(soorten[k], nu) === vergelijkWaarde(soorten[k], r.waarde)) continue;   // staat er al
      if (vergelijkWaarde(soorten[k], nu) !== vergelijkWaarde(soorten[k], v.oud)) return nee('botsing', 'Intussen gewijzigd: "' + k + '" is nu "' + (leeg(nu) ? '' : nu) + '". Herlaad en probeer opnieuw.');
      inhoud[k] = { oud: leeg(nu) ? '' : nu, nieuw: r.waarde };
      n[k] = r.waarde;
      gewijzigd.push(k);
    }
    if (isItem && gewijzigd.length) {
      // Een bestelling heeft geen kolom In toestand sinds (bestelSinds); een concept dat verhuist, wel.
      if (isHerst && gewijzigd.indexOf('toestand') >= 0) n.inToestandSinds = opties.nu;
      n.laatstGewijzigd = opties.nu;
      n.laatsteGebeurtenis = opties.id;
    }
    var blad = isHerst && (n.toestand === T.OPEN || n.toestand === T.GEMELD) && gewijzigd.some(function (x) { return BLAD_VELDEN.indexOf(x) >= 0; });
    return { ok: true, item: n, gewijzigd: gewijzigd, blad: blad, inhoud: inhoud };
  }

  /* ---------------- Cijfers (deel 18): tellingen per week, nooit rijen ----------------
     rijen: [{ toestand, lijn, urgentie, gelanceerdOp, gecontroleerdOp, inToestandSinds, uitgevoerdDoor, uitgevoerdOp }]
     opts: { nu, weken (4, 13 of 52), lijnen: [namen] of null }. Weken beginnen op maandag, Belgische kalender. */
  var DAG_MS_ = 86400000;
  function plusDagen(iso, n) { return new Date(Date.parse(iso + 'T00:00:00Z') + n * DAG_MS_).toISOString().slice(0, 10); }
  /** De maandag van de week van een kalenderdatum 'JJJJ-MM-DD'. */
  function weekVan(iso) { return plusDagen(iso, -((new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7)); }
  /** ISO-weeknummer van een maandag: de week met de eerste donderdag van het jaar is week 1. */
  function weekNummer(maandag) {
    var don = plusDagen(maandag, 3), jan4 = don.slice(0, 4) + '-01-04';
    return 1 + Math.floor((Date.parse(don + 'T00:00:00Z') - Date.parse(weekVan(jan4) + 'T00:00:00Z')) / (7 * DAG_MS_));
  }
  function mediaan(a) {
    if (!a.length) return null;
    a.sort(function (x, y) { return x - y; });
    var m = a.length % 2 ? a[a.length >> 1] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
    return Math.round(m * 10) / 10;
  }
  function telCijfers(rijen, opts) {
    var laatste = weekVan(datumBrussel(opts.nu)), weken = [], i;
    for (i = opts.weken - 1; i >= 0; i--) weken.push(plusDagen(laatste, -7 * i));
    function nul() { return weken.map(function () { return 0; }); }
    function week(ms) { return typeof ms === 'number' && ms > 0 ? weekVan(datumBrussel(ms)) : ''; }
    var u = { weken: weken, weeknr: weken.map(weekNummer), gelanceerd: nul(), goedgekeurd: nul(), open: nul(), openDringend: nul(), uitgevoerd: {}, doorloop: [] };
    var eerste = weken[0], maanden = {};
    rijen.forEach(function (r) {
      if (opts.lijnen && !heeftLijn(r, opts.lijnen)) return;   // meerdere lijnen: telt mee als één ervan gekozen is
      var goed = r.toestand === T.GOEDGEKEURD || r.toestand === T.GOEDGEKEURD_TIJDELIJK, af = isAfgesloten(r);
      var wl = week(r.gelanceerdOp), wg = goed ? week(r.gecontroleerdOp) : '';
      // Afgesloten op: de goedkeuring, anders In toestand sinds (annuleren); zonder tijdstip geldt de week van het lanceren.
      var ws = af ? (wg || week(r.inToestandSinds) || wl) : '';
      for (var j = 0; j < weken.length; j++) {
        var w = weken[j];
        if (wl === w) u.gelanceerd[j]++;
        if (wg === w) u.goedgekeurd[j]++;
        if (wl && wl <= w && !(af && ws <= w)) { u.open[j]++; if (r.urgentie === 'Dringend') u.openDringend[j]++; }
      }
      if (r.uitgevoerdDoor && isDatum(r.uitgevoerdOp) && r.uitgevoerdOp >= eerste) u.uitgevoerd[r.uitgevoerdDoor] = (u.uitgevoerd[r.uitgevoerdDoor] || 0) + 1;
      if (goed && r.gelanceerdOp > 0 && r.gecontroleerdOp > 0 && wg >= eerste) {
        var m = datumBrussel(r.gecontroleerdOp).slice(0, 7), d = (r.gecontroleerdOp - r.gelanceerdOp) / DAG_MS_;
        if (!maanden[m]) maanden[m] = { alle: [], dringend: [] };
        maanden[m].alle.push(d);
        if (r.urgentie === 'Dringend') maanden[m].dringend.push(d);
      }
    });
    u.doorloop = Object.keys(maanden).sort().map(function (m) {
      var x = maanden[m];
      return { maand: m, n: x.alle.length, mediaan: mediaan(x.alle), nDringend: x.dringend.length, mediaanDringend: mediaan(x.dringend) };
    });
    return u;
  }

  /* ---------------- Het blad (deel 8) ----------------
     bladGegevens zegt wat er op het blad staat; bladHtml maakt er A4-HTML van. Het script zet die HTML om naar een pdf,
     de app toont dezelfde HTML als reserve-afdruk. */
  function dmj(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : ''; }

  /** Het verzoek dat de huidige bladversie maakte (niet 'opnieuw'): daar staan wie, wanneer en waarom op. */
  function bladVerzoek(verzoeken, item) {
    var best = null;
    (verzoeken || []).forEach(function (v) {
      if (v.herstelling === item.id && v.bladversie === item.bladversie && v.reden !== 'opnieuw' && (!best || (v.aangevraagdOp || 0) >= (best.aangevraagdOp || 0))) best = v;
    });
    return best;
  }

  /** De balk BLOKKEREND: met één lijn "– LIJN L7 STAAT STIL", met meer "– LIJNEN L1, L2 STAAN STIL", zonder echte lijn (Overige) alleen BLOKKEREND. */
  function blokTekst(lijn) {
    var e = echteLijnen(lijn);
    if (!e.length) return 'BLOKKEREND';
    return 'BLOKKEREND – ' + (e.length > 1 ? 'LIJNEN ' : 'LIJN ') + e.join(LIJN_SCHEIDING).toUpperCase() + (e.length > 1 ? ' STAAN STIL' : ' STAAT STIL');
  }

  function bladGegevens(item, verzoek, appUrl) {
    var v = item.bladversie || 1, t = verzoek && verzoek.reden === 'herzien' ? String(verzoek.toelichting || '') : '';
    var b = {
      nummer: item.nummer || '', bladversie: v, urgentie: item.urgentie || 'Gewoon', dringend: item.urgentie === 'Dringend',
      blokkerend: item.blokkerend === true ? blokTekst(item.lijn) : '',
      datum: item.aangemaaktOp ? dmj(datumBrussel(item.aangemaaktOp)) : '', lijn: item.lijn || '', machine: item.machine || '', door: item.aangemaaktDoor || '',
      titel: v > 1 ? 'HERZIEN' : item.opvolgingVan ? 'OPVOLGING' : '', herzien: null, opvolging: null,
      qr: appUrl + '#h=' + encodeURIComponent(item.nummer || item.id)
    };
    // Herzien door de beheerder (zonder toelichting): alleen HERZIEN, zonder naam of reden (deel 20).
    if (t) b.herzien = {
      kop: (t.indexOf('Afgekeurd: ') === 0 ? 'AFGEKEURD' : 'HERZIEN') + ' DOOR ' + (verzoek.aangevraagdDoor || '') + ' OP ' + dmj(datumBrussel(verzoek.aangevraagdOp || 0)) + ' – blad ' + (v - 1) + ' is vervallen',
      reden: t.replace(/^(Afgekeurd|Herzien): /, '')
    };
    if (item.opvolgingVan) b.opvolging = { einddatum: dmj(item.einddatum || ''), van: item.opvolgingVan };
    // Elk extra vak kost ruimte: de beschrijving krimpt mee, zodat het blad één A4 blijft (proef c: 800 tekens met één vak).
    var extra = (b.blokkerend ? 1 : 0) + (b.herzien ? 1 : 0) + (b.opvolging ? 1 : 0), grens = 800 - 150 * Math.max(0, extra - 1);
    var s = String(item.beschrijving || ''), n = s.length;
    b.pt = n <= 260 ? 13 : n <= 600 ? 11 : 9;
    b.beschrijving = n <= grens ? s : s.slice(0, grens - 40) + ' … (volledige tekst in de app)';
    return b;
  }

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pas(w, h, maxW, maxH) { var s = Math.min(maxW / w, maxH / h); return { w: Math.round(w * s), h: Math.round(h * s) }; }

  /** Het blad als { css, html } uit bladGegevens. fotos: [{ src, w, h }] (0 tot 2); qrSrc: een beeld van de QR-code.
      Opbouw zoals proef c (23-11): tabellen en pt-maten, want de omzetter van Apps Script kent geen flex of grid.
      Alle regels hangen onder .blad, zodat de reserve-afdruk in de app de rest van de app niet verandert. */
  function bladDelen(b, fotos, qrSrc) {
    var MARGE = 28, W = 595.28 - 2 * MARGE, ZONE = 400, celW = fotos.length > 1 ? (W - 8) / 2 : W;
    var exact = '-webkit-print-color-adjust:exact;print-color-adjust:exact;';
    var img = fotos.map(function (f) {
      // Eén staande foto: 90° tegen de klok, zodat ze de volle breedte vult (beslist 23-11).
      if (fotos.length === 1 && f.h > f.w) {
        var r = pas(f.h, f.w, celW, ZONE), mv = (r.h - r.w) / 2, mh = (r.w - r.h) / 2;
        return '<td align="center" valign="middle" width="' + Math.round(celW) + 'pt"><img src="' + f.src + '" width="' + r.h + 'pt" height="' + r.w + 'pt" style="width:' + r.h + 'pt;height:' + r.w + 'pt;transform:rotate(-90deg);-webkit-transform:rotate(-90deg);margin:' + mv + 'pt ' + mh + 'pt"></td>';
      }
      var p = pas(f.w, f.h, celW, ZONE);
      return '<td align="center" valign="middle" width="' + Math.round(celW) + 'pt"><img src="' + f.src + '" width="' + p.w + 'pt" height="' + p.h + 'pt" style="width:' + p.w + 'pt;height:' + p.h + 'pt"></td>';
    }).join('') || '<td align="center" valign="middle" style="font-size:14pt">(geen foto)</td>';
    var urg = b.dringend
      ? '<td align="center" width="150pt" bgcolor="#c00000" style="background-color:#c00000;color:#fff;' + exact + 'font-size:22pt;font-weight:bold;padding:6pt 10pt">' + esc(b.urgentie.toUpperCase()) + '</td>'
      : '<td align="center" width="150pt" style="border:2pt solid #000;font-size:22pt;font-weight:bold;padding:6pt 10pt">' + esc(b.urgentie.toUpperCase()) + '</td>';
    var css = '@page { size: A4; margin: ' + MARGE + 'pt; }'
      + '.blad { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; width: ' + W + 'pt; }'
      + '.blad table { border-collapse: collapse; width: 100%; }'
      + '.blad .vak td { border: 1.5pt solid #000; padding: 4pt 6pt; vertical-align: top; font-size: 10pt; }'
      + '.blad .lbl { font-size: 8pt; font-weight: bold; text-transform: uppercase; }';
    var html = '<div class="blad"><table style="height:' + ZONE + 'pt"><tr style="height:' + ZONE + 'pt">' + img + '</tr></table>'
      + '<table style="margin-top:8pt"><tr>'
      + '<td style="font-size:36pt;font-weight:bold;white-space:nowrap">' + esc(b.nummer) + '</td>'
      + '<td style="font-size:12pt;font-weight:bold" valign="bottom">blad ' + b.bladversie + (b.titel ? '<div style="margin-top:6pt;font-size:20pt;border:2pt solid #000;padding:1pt 6pt">' + b.titel + '</div>' : '') + '</td>'
      + urg + '</tr></table>'
      + (b.blokkerend ? '<table style="margin-top:6pt"><tr><td bgcolor="#000" style="background-color:#000;color:#fff;' + exact + 'font-size:16pt;font-weight:bold;padding:5pt 8pt">' + esc(b.blokkerend) + '</td></tr></table>' : '')
      + '<table class="vak" style="margin-top:6pt"><tr>'
      + '<td width="20%"><div class="lbl">Datum</div>' + esc(b.datum) + '</td>'
      + '<td width="15%"><div class="lbl">' + (lijnenVan(b.lijn).length > 1 ? 'Lijnen' : 'Lijn') + '</div><b style="font-size:' + (b.lijn.length > 10 ? (b.lijn.length > 24 ? 9 : 11) : 14) + 'pt">' + esc(b.lijn) + '</b></td>'
      + '<td width="40%"><div class="lbl">Machine / onderdeel</div>' + esc(b.machine) + '</td>'
      + '<td width="25%"><div class="lbl">Opgemaakt door</div>' + esc(b.door) + '</td>'
      + '</tr></table>'
      + (b.herzien ? '<table class="vak" style="margin-top:6pt"><tr><td><div class="lbl">' + esc(b.herzien.kop) + '</div><b>' + esc(b.herzien.reden) + '</b></td></tr></table>' : '')
      + (b.opvolging ? '<table class="vak" style="margin-top:6pt"><tr><td><b style="font-size:24pt">DEFINITIEF TEGEN ' + esc(b.opvolging.einddatum) + '</b><div>opvolging van ' + esc(b.opvolging.van) + '</div></td></tr></table>' : '')
      + '<div style="margin-top:6pt;font-size:' + b.pt + 'pt;line-height:1.25;white-space:pre-wrap">' + esc(b.beschrijving) + '</div>'
      // QR 100 pt (±35 mm): wordt vanop afstand gescand (proef c).
      + '<table class="vak" style="margin-top:8pt"><tr><td colspan="3" style="height:46pt"><div class="lbl">Opmerkingen</div></td></tr>'
      + '<tr><td style="height:104pt" width="45%"><div class="lbl">Uitgevoerd door (initialen)</div></td><td width="30%"><div class="lbl">Datum</div></td>'
      + '<td width="25%" align="center" valign="middle"><img src="' + qrSrc + '" width="100pt" height="100pt" style="width:100pt;height:100pt;image-rendering:pixelated"></td></tr></table></div>';
    return { css: css, html: html };
  }
  /** Het blad als volledige HTML-pagina, voor de omzetting naar pdf. */
  function bladHtml(b, fotos, qrSrc) {
    var d = bladDelen(b, fotos, qrSrc);
    return '<html><head><meta charset="utf-8"><title>' + esc(b.nummer) + ' blad ' + b.bladversie + '</title><style>body { margin: 0; }' + d.css + '</style></head><body>' + d.html + '</body></html>';
  }

  /* ---------------- Module B: technische productdata (B-INVENTARIS deel 1 en 3) ---------------- */
  var VELD_TYPES = ['tekst', 'lange tekst', 'getal', 'aantal', 'J/N', 'keuze'];
  var JN_JA = ['ja', 'j', 'x', 'true', 'waar', '1'], JN_NEE = ['nee', 'neen', 'n', 'false', 'onwaar', '0'];

  /** De productsleutel vergelijken zoals Opstartcontrole (normKey_): kleine letters, witruimte samen, buitenkant weg. */
  function normKey(s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim(); }
  /** Voor J/N en ACTIEF: zonder hoofdletters of accenten. */
  function jnVorm(s) {
    s = String(s == null ? '' : s).trim().toLowerCase();
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) {}
    return s;
  }
  /** Een getal in Belgische notatie ('1.200', '8,5', '200 mm') of een JS-getal → getal, anders null. */
  function leesGetal(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).replace(/\s+/g, '').replace(/(mm|°c|°|c|\/min)$/i, '');
    if (!/^-?\d{1,3}(\.\d{3})*(,\d+)?$/.test(s) && !/^-?\d+(,\d+)?$/.test(s)) return null;
    return Number(s.replace(/\./g, '').replace(',', '.'));
  }

  /** Een waarde naar de opgeslagen vorm van een veld uit Velden ({ type, toegelaten, min, max }).
      → { ok: true, waarde } ('' = leeg, onbekend) of { ok: false }: niet om te zetten.
      getal: een getal binnen Min–Max · aantal: een geheel getal ≥ 0 binnen Min–Max; TRUE/WAAR is 1, FALSE/ONWAAR 0 (Checkweger)
      · J/N: 'Ja' of 'Nee' · keuze: de toegelaten waarde zoals ze in Velden staat · tekst: zonder spaties voor en achter.
      #N/A, #REF! en dergelijke zijn leeg (zoals clean_ in Opstartcontrole). */
  function veldWaarde(veld, v) {
    if (v === undefined || v === null) return { ok: true, waarde: '' };
    var s = typeof v === 'number' ? String(v) : String(v).replace(/\r\n?/g, '\n').trim();
    if (s === '' || /^#(N\/A|REF!|VALUE!|NAME\?|DIV\/0!)$/.test(s)) return { ok: true, waarde: '' };
    function binnen(n) { return n !== null && !(typeof veld.min === 'number' && n < veld.min) && !(typeof veld.max === 'number' && n > veld.max); }
    switch (veld.type) {
      case 'getal': var g = leesGetal(v); return binnen(g) ? { ok: true, waarde: g } : { ok: false };
      case 'aantal':
        var j = jnVorm(s);
        if (j === 'true' || j === 'waar') return { ok: true, waarde: 1 };
        if (j === 'false' || j === 'onwaar') return { ok: true, waarde: 0 };   // een niet aangevinkt vakje: 0 = geen (beslist door LVH 10-12-2026, B-INVENTARIS deel 5, punt 1)
        var a = leesGetal(v);
        return a !== null && a >= 0 && Math.floor(a) === a && binnen(a) ? { ok: true, waarde: a } : { ok: false };
      case 'J/N':
        var jn = jnVorm(s);
        return JN_JA.indexOf(jn) >= 0 ? { ok: true, waarde: 'Ja' } : JN_NEE.indexOf(jn) >= 0 ? { ok: true, waarde: 'Nee' } : { ok: false };
      case 'keuze':
        var k = (veld.toegelaten || []).filter(function (x) { return jnVorm(x) === jnVorm(s); })[0];
        return k === undefined ? { ok: false } : { ok: true, waarde: k };
      case 'tekst': case 'lange tekst':
        s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
        return s.length > MAX.tekst ? { ok: false } : { ok: true, waarde: s };
      default: return { ok: false };
    }
  }
  /** De uitleg bij een waarde die veldWaarde niet aanvaardt, voor het formulier en de weigering. */
  function veldFout(veld) {
    var grens = typeof veld.min === 'number' && typeof veld.max === 'number' ? ' tussen ' + veld.min + ' en ' + veld.max
      : typeof veld.min === 'number' ? ' vanaf ' + veld.min : typeof veld.max === 'number' ? ' tot ' + veld.max : '';
    switch (veld.type) {
      case 'getal': return veld.naam + ': geef een getal' + grens + '.';
      case 'aantal': return veld.naam + ': geef een geheel getal' + (grens || ' vanaf 0') + '.';
      case 'J/N': return veld.naam + ': Ja of Nee.';
      case 'keuze': return veld.naam + ': kies ' + (veld.toegelaten || []).join(' of ') + '.';
      case 'tekst': case 'lange tekst': return veld.naam + ': hoogstens ' + MAX.tekst + ' tekens.';
      default: return veld.naam + ': onbekend type "' + veld.type + '" in Velden.';
    }
  }

  /* ---------------- Module B: voorstellen en beoordeling (B2, B3) ----------------
     Een voorstel: { id, versie, sleutel, indiener, tijdstip, velden: { Naam: { oud, nieuw } }, toestand, reviewer,
     aanpassingen: { Naam: { voorstel, reviewer } }, reden }. Indienen en bewerken gaan via sync; beoordelen is online. */
  var V = { OPEN: 'Open', GOEDGEKEURD: 'Goedgekeurd', AANGEPAST: 'Aangepast en goedgekeurd', AFGEKEURD: 'Afgekeurd' };
  var VOORSTEL_SOORTEN = ['voorstel_ingediend', 'voorstel_gewijzigd'];
  var BESLUITEN = ['goedgekeurd', 'afgekeurd', 'aangepast'];
  var MAX_VOORSTEL = 45000;   // tekens JSON in de cel Velden: onder de 50.000 van een cel
  var MAX_LOG_B = 49000;      // Log.Inhoud van module B: de velden van een versie (≤ MAX_VOORSTEL) met versie en sleutel, onder de 50.000

  /** Dezelfde waarde in de opgeslagen vorm: leeg is leeg, 0 is een waarde, 8.5 en '8.5' zijn gelijk. */
  function zelfdeWaarde(a, b) { return leeg(a) ? leeg(b) : !leeg(b) && String(a) === String(b); }
  /** Eigen voorstel: "Techniekers (AB)" is van Techniekers (zoals de leesactie de eigen voorstellen kiest). */
  function isEigenVoorstel(v, g) { return !!(v && g) && gebruikerVan(v.indiener) === g.naam; }

  /** Mag deze gebruiker een voorstel indienen of dit voorstel bewerken? Indienen: met het recht Melden.
      Bewerken: zolang het Open is, alleen door de indiener zelf; op de gedeelde tablet met dezelfde initialen (wie(g, initialen)). */
  function kanVoorstel(soort, v, g, initialen) {
    if (VOORSTEL_SOORTEN.indexOf(soort) < 0) return nee('soort', 'Onbekende handeling "' + soort + '".');
    if (!heeftRecht(g, 'Melden')) return nee('recht', 'Je mag geen voorstel indienen.');
    if (soort === 'voorstel_ingediend') return v ? nee('bestaat', 'Dit voorstel bestaat al.') : { ok: true };
    if (!v) return nee('onbekend', 'Dit voorstel bestaat niet (meer).');
    if (v.toestand !== V.OPEN) return nee('toestand', 'Het voorstel is al beoordeeld: ' + v.toestand + '.');
    var ini = schoon(initialen, MAX.initialen).toUpperCase();
    if (g.gedeeld ? v.indiener !== wie(g, ini) : v.indiener !== g.naam) return nee('recht', 'Alleen ' + v.indiener + ' kan dit voorstel bewerken.');
    return { ok: true };
  }

  /** De gewijzigde velden nakijken met Velden (lijst): { Naam: { oud, nieuw } } → { ok, velden } in de opgeslagen vorm, zonder
      de velden waar nieuw gelijk is aan oud, of nee('veld', …). Alleen actieve velden. */
  function voorstelVelden(velden, lijst) {
    if (!velden || typeof velden !== 'object' || Array.isArray(velden)) return nee('veld', 'Geen gewijzigde velden.');
    var per = {}, u = {}, n = 0;
    (lijst || []).forEach(function (v) { per[v.naam] = v; });
    for (var k in velden) {
      if (!heeft(velden, k)) continue;
      var v = heeft(per, k) ? per[k] : null, x = velden[k];
      if (!v || !v.actief) return nee('veld', 'Onbekend veld "' + schoon(k, MAX.kort) + '".');
      if (!x || typeof x !== 'object' || !heeft(x, 'nieuw')) return nee('veld', k + ': geen nieuwe waarde.');
      if (!leeg(x.nieuw) && typeof x.nieuw !== 'string' && typeof x.nieuw !== 'number') return nee('veld', veldFout(v));
      if (!leeg(x.oud) && typeof x.oud !== 'string' && typeof x.oud !== 'number') return nee('veld', k + ': oude waarde ongeldig.');
      var w = veldWaarde(v, x.nieuw), wo = veldWaarde(v, x.oud);
      if (!w.ok) return nee('veld', veldFout(v));
      var oud = wo.ok ? wo.waarde : x.oud;   // "oud" is wat de indiener zag; buiten Min–Max blijft het zoals het was
      if (zelfdeWaarde(oud, w.waarde)) continue;
      u[k] = { oud: oud, nieuw: w.waarde }; n++;
    }
    if (!n) return nee('veld', 'Er is niets gewijzigd.');
    if (JSON.stringify(u).length > MAX_VOORSTEL) return nee('veld', 'Het voorstel is te groot: maak het korter of splits het.');
    return { ok: true, velden: u };
  }

  /** verwerkVoorstel(v, ev, g, ctx) → nee(…) of { ok, item, inhoud, ongewijzigd }.
      ev.data: { sleutel (alleen bij indienen), velden: { Naam: { oud, nieuw } }, initialen (gedeelde tablet) }.
      ctx: { velden: [Velden], product: { sleutel } | null (bij indienen: het product uit de productlijst of Technische data) }.
      Bewerken vervangt de velden en verhoogt de versie. ongewijzigd: de rij staat er al zo (herhaling na een uitval). */
  function verwerkVoorstel(v, ev, g, ctx) {
    var d = ev.data || {}, nieuwV = ev.soort === 'voorstel_ingediend', ini = schoon(d.initialen, MAX.initialen).toUpperCase(), r;
    if (VOORSTEL_SOORTEN.indexOf(ev.soort) >= 0 && v && v.indiener === wie(g, ini)) {
      r = voorstelVelden(d.velden, ctx.velden);
      if (r.ok && JSON.stringify(r.velden) === JSON.stringify(v.velden) && (!nieuwV || (v.versie === 1 && normKey(d.sleutel) === normKey(v.sleutel)))) return { ok: true, item: v, inhoud: {}, ongewijzigd: true };
    }
    if (g.gedeeld && !ini && heeftRecht(g, 'Melden')) return nee('veld', 'Vul je initialen in.');
    var k = kanVoorstel(ev.soort, v, g, ini);
    if (!k.ok) return k;
    if (!(r = voorstelVelden(d.velden, ctx.velden)).ok) return r;
    var n;
    if (nieuwV) {
      if (!ctx.product) return nee('veld', 'Onbekend product.');
      n = { id: ev.doel, versie: 1, sleutel: ctx.product.sleutel, indiener: wie(g, ini), tijdstip: ev.ts, velden: r.velden, toestand: V.OPEN, reviewer: '', aanpassingen: {}, reden: '' };
    } else {
      n = kopie(v); n.versie = (v.versie || 1) + 1; n.tijdstip = ev.ts; n.velden = r.velden;
    }
    // Log is de geschiedenis van de versies (de rij in Voorstellen wordt overschreven): de velden van deze versie, niet het oude object.
    return { ok: true, item: n, inhoud: { versie: { oud: v ? v.versie : '', nieuw: n.versie }, sleutel: n.sleutel, velden: n.velden } };
  }

  /** Mag deze gebruiker dit voorstel beoordelen? Open en het recht Reviewen. Ook het eigen voorstel (beslist door LVH 13-12-2026:
      geen vier ogen bij productdata; wie het goedkeurde, staat in Reviewer en Log). */
  function kanBeoordelen(v, g) {
    if (!v) return nee('onbekend', 'Dit voorstel bestaat niet (meer).');
    if (!heeftRecht(g, 'Reviewen')) return nee('recht', 'Je mag geen voorstellen beoordelen.');
    if (v.toestand !== V.OPEN) return nee('toestand', 'Al beoordeeld: ' + v.toestand + (v.reviewer ? ' door ' + v.reviewer : '') + '.');
    return { ok: true };
  }

  /** beoordeel(v, b, g, ctx). b: { besluit: 'goedgekeurd' | 'afgekeurd' | 'aangepast', versie, reden, aanpassingen: { Naam: waarde } }.
      ctx: { nu, velden: [Velden], huidig: { Naam: waarde nu in Technische data }, dashboard: true/false }.
      → nee(code, reden), bij een conflict met conflicten: [{ veld, oud, nu, nieuw }], of
        { ok, item (het beoordeelde voorstel), schrijf: { Naam: waarde }, inhoud: { Naam: { oud, nieuw } }, soort, dubbel }.
      Conflict: "oud" van het voorstel verschilt van wat nu in Technische data staat. Staat er al de nieuwe waarde, dan is het
      geen conflict (herhaling na een uitval) en wordt dat veld niet opnieuw geschreven. */
  function beoordeel(v, b, g, ctx) {
    b = b || {};
    if (BESLUITEN.indexOf(b.besluit) < 0) return nee('invoer', 'Onbekend besluit.');
    // Antwoord verloren: dezelfde beoordeling nog eens is geen fout.
    if (v && v.toestand !== V.OPEN && v.reviewer === g.naam && v.versie === b.versie && (b.besluit === 'afgekeurd') === (v.toestand === V.AFGEKEURD)) return { ok: true, item: v, schrijf: {}, inhoud: {}, soort: '', dubbel: true };
    var k = kanBeoordelen(v, g);
    if (!k.ok) return k;
    if (b.versie !== v.versie) return nee('versie', 'Het voorstel is intussen bewerkt (versie ' + v.versie + '): bekijk eerst de nieuwe versie.');
    var n = kopie(v);
    n.reviewer = g.naam; n.tijdstip = ctx.nu;
    if (b.besluit === 'afgekeurd') {
      var reden = schoon(b.reden, MAX.reden);
      if (!reden) return nee('invoer', 'Geef de reden van de afkeuring.');
      n.toestand = V.AFGEKEURD; n.reden = reden;
      return { ok: true, item: n, schrijf: {}, inhoud: verschil(v, n), soort: 'voorstel_afgekeurd' };
    }
    if (b.besluit === 'aangepast' && !ctx.dashboard) return nee('recht', 'Aanpassen en goedkeuren kan alleen op het dashboard.');
    var per = {}, a = b.besluit === 'aangepast' ? b.aanpassingen : {}, aan = {}, schrijf = {}, inhoud = {}, conflicten = [], x;
    (ctx.velden || []).forEach(function (f) { per[f.naam] = f; });
    if (!a || typeof a !== 'object' || Array.isArray(a)) return nee('invoer', 'Aanpassingen ongeldig.');
    for (x in a) {
      if (!heeft(a, x)) continue;
      if (!heeft(v.velden, x) || !heeft(per, x)) return nee('invoer', '"' + schoon(x, MAX.kort) + '" staat niet in het voorstel.');
      if (!leeg(a[x]) && typeof a[x] !== 'string' && typeof a[x] !== 'number') return nee('invoer', veldFout(per[x]));
      var w = veldWaarde(per[x], a[x]);
      if (!w.ok) return nee('invoer', veldFout(per[x]));
      if (!zelfdeWaarde(w.waarde, v.velden[x].nieuw)) aan[x] = { voorstel: v.velden[x].nieuw, reviewer: w.waarde };
    }
    for (x in v.velden) {
      if (!heeft(v.velden, x)) continue;
      if (!heeft(per, x)) return nee('invoer', 'Het veld "' + x + '" staat niet meer in Velden.');
      // Opnieuw nakijken met Velden van nu: een type, Min/Max of keuze kan intussen gewijzigd zijn (anders tekst in een getalkolom).
      var wv = heeft(aan, x) ? { ok: true, waarde: aan[x].reviewer } : veldWaarde(per[x], v.velden[x].nieuw);
      if (!wv.ok) return nee('invoer', veldFout(per[x]) + ' Velden is gewijzigd: laat het voorstel bewerken of afkeuren.');
      var oud = v.velden[x].oud, nieuw = wv.waarde, ruw = ctx.huidig && !leeg(ctx.huidig[x]) ? ctx.huidig[x] : '';
      var wn = veldWaarde(per[x], ruw), nu = wn.ok ? wn.waarde : ruw;   // zoals "oud" in voorstelVelden: "ja" in de cel is Ja
      if (zelfdeWaarde(nu, nieuw)) continue;
      if (!zelfdeWaarde(nu, oud)) conflicten.push({ veld: x, oud: oud, nu: ruw, nieuw: nieuw });
      schrijf[x] = nieuw; inhoud[x] = { oud: ruw, nieuw: nieuw };
    }
    if (conflicten.length) {
      var c = nee('conflict', 'Intussen gewijzigd in Technische data: ' + conflicten.map(function (f) { return f.veld; }).join(', ') + '. Er is niets geschreven.');
      c.conflicten = conflicten;
      return c;
    }
    n.toestand = Object.keys(aan).length ? V.AANGEPAST : V.GOEDGEKEURD; n.aanpassingen = aan; n.reden = '';
    return { ok: true, item: n, schrijf: schrijf, inhoud: inhoud, soort: n.toestand === V.AANGEPAST ? 'voorstel_aangepast' : 'voorstel_goedgekeurd' };
  }
  // ===== REGELS-EINDE =====

  /* ======================================================================
     Alleen voor de app: tellers, lijsten, een gebeurtenis-ID.
     ====================================================================== */
  var DAG = 86400000;

  function wachtOp(item) {
    switch (item.toestand) {
      case T.CONCEPT: return 'lanceren';
      case T.OPEN: return 'technieker';
      case T.GEMELD:
        if (item.vrijgaveNodig === true && !item.vrijgegevenDoor) return 'vrijgave';
        return 'controle, niet ' + gebruikerVan(item.gemeldDoor);
      default: return 'niemand';
    }
  }

  /** Tellers voor het blok Herstellingen op Start. alle = concepten + herstellingen. */
  function tegels(alle, g, nu) {
    var u = { concepten: 0, open: 0, teControleren: 0, wachtOpVrijgave: 0, opvolgingVervalt: 0, blokkerend: 0 };
    var grens = datumBrussel(nu + 7 * DAG);
    alle.forEach(function (it) {
      if (it.toestand === T.CONCEPT) u.concepten++;
      if (it.toestand === T.OPEN) u.open++;
      if (it.toestand === T.GEMELD && kan('goedgekeurd', it, g).ok) u.teControleren++;
      if (it.toestand === T.GEMELD && it.vrijgaveNodig === true && !it.vrijgegevenDoor) u.wachtOpVrijgave++;
      if (it.opvolgingVan && !isAfgesloten(it) && it.einddatum && it.einddatum <= grens) u.opvolgingVervalt++;
      if (it.blokkerend === true && !isAfgesloten(it)) u.blokkerend++;
    });
    return u;
  }

  /** Ouderdom in hele dagen sinds het aanmaken. */
  function ouderdom(item, nu) { return Math.max(0, Math.floor((nu - (item.aangemaaktOp || nu)) / DAG)); }

  /** Volgorde in lijsten: blokkerend, dan dringend, dan de oudste eerst. */
  function vergelijk(a, b) {
    if (!!a.blokkerend !== !!b.blokkerend) return a.blokkerend ? -1 : 1;
    var ua = URGENTIES.indexOf(a.urgentie), ub = URGENTIES.indexOf(b.urgentie);
    if (ua !== ub) return ua - ub;
    return (a.aangemaaktOp || 0) - (b.aangemaaktOp || 0);
  }

  /** Zoeken: elk woord moet voorkomen in nummer, lijn, machine of beschrijving (hoofdletters en accenten tellen niet). */
  function plooi(s) {
    s = String(s == null ? '' : s);
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) {}
    return s.toLowerCase();
  }
  function zoek(alle, tekst) {
    var woorden = plooi(tekst).split(/\s+/).filter(Boolean);
    if (!woorden.length) return alle.slice();
    return alle.filter(function (it) {
      var h = plooi([it.nummer, it.lijn, it.machine, it.beschrijving, it.toegewezen].join(' '));
      return woorden.every(function (w) { return h.indexOf(w) >= 0; });
    });
  }

  /** Eigen ID voor een gebeurtenis, concept of bestand: tijd in base36 + 8 willekeurige tekens. */
  function maakId(ms, willekeurig) { return ms.toString(36) + '-' + willekeurig; }

  /** De toestand van de server, met de handelingen die nog in de wachtrij staan er alvast op.
      Een handeling die lokaal niet past, wordt overgeslagen (de server beslist). Elke gebeurtenis geldt voor de
      gebruiker die ze maakte (ev.door: { naam, rechten, gedeeld }), want op een gedeeld toestel kan dat iemand anders zijn. */
  function metWachtrij(lijst, wachtrij, g, ctx) {
    var map = {}, volgorde = [];
    lijst.forEach(function (it) { map[it.id] = it; volgorde.push(it.id); });
    wachtrij.forEach(function (ev) {
      if (ev.soort.indexOf('bestelling_') === 0) return;   // die komen in bestellingenMetWachtrij
      if (ev.soort === 'gelanceerd') {
        // Lancering in de wachtrij: het concept blijft een concept tot de server het nummer geeft, maar ligt vast.
        var c = map[ev.doel];
        if (c && c.toestand === T.CONCEPT && !c.lanceringWacht && kan('gelanceerd', c, ev.door || g).ok) map[ev.doel] = Object.assign(kopie(c), { wacht: true, lanceringWacht: ev.ts, lanceringEv: ev.id });
        return;
      }
      var r = verwerk(map[ev.doel] || null, ev, ev.door || g, { nu: ev.ts, lijnen: ctx.lijnen, techniekers: ctx.techniekers });
      if (!r.ok) return;
      if (!map[ev.doel] && r.item) volgorde.push(ev.doel);
      if (r.item) { r.item.wacht = true; map[ev.doel] = r.item; } else delete map[ev.doel];
      if (r.opvolg) { r.opvolg.wacht = true; map[r.opvolg.id] = r.opvolg; volgorde.push(r.opvolg.id); }
    });
    return volgorde.filter(function (id, i) { return map[id] && volgorde.indexOf(id) === i; }).map(function (id) { return map[id]; });
  }

  /** Hetzelfde voor bestellingen. herstellingen: de lijst van het toestel, voor nummer en lijn bij een nieuwe aanvraag. */
  function bestellingenMetWachtrij(lijst, wachtrij, g, herstellingen) {
    var map = {}, volgorde = [];
    lijst.forEach(function (b) { map[b.id] = b; volgorde.push(b.id); });
    wachtrij.forEach(function (ev) {
      if (ev.soort.indexOf('bestelling_') !== 0) return;
      var h = null, hid = ev.data && ev.data.herstelling;
      if (hid) (herstellingen || []).forEach(function (x) { if (x.id === hid) h = { nummer: x.nummer || '', lijn: x.lijn || '' }; });
      var r = verwerkBestelling(map[ev.doel] || null, ev, ev.door || g, { nu: ev.ts, herstelling: h });
      if (!r.ok) return;
      if (!map[ev.doel]) volgorde.push(ev.doel);
      r.item.wacht = true; map[ev.doel] = r.item;
    });
    return volgorde.map(function (id) { return map[id]; });
  }

  /** Tellers voor het blok Bestellingen op Start. */
  function bestelTegels(lijst, g) {
    var u = { aangevraagd: 0, besteld: 0, teBestellen: 0 };
    lijst.forEach(function (b) {
      if (b.toestand === B.AANGEVRAAGD) u.aangevraagd++;
      if (b.toestand === B.BESTELD) u.besteld++;
    });
    if (heeftRecht(g, 'Bestellen')) u.teBestellen = u.aangevraagd;
    return u;
  }

  /** Zoeken in bestellingen: elk woord in onderdeel, info, nummer, lijn of aanvrager (zoals zoek). */
  function zoekBestelling(lijst, tekst) {
    var woorden = plooi(tekst).split(/\s+/).filter(Boolean);
    return lijst.filter(function (b) {
      var h = plooi([b.onderdeel, b.info, b.nummer, b.lijn, b.aangevraagdDoor].join(' '));
      return woorden.every(function (w) { return h.indexOf(w) >= 0; });
    });
  }

  /** Wat het voorstelformulier verstuurt. w: { Naam: nieuw } wat de gebruiker invulde; oud: { Naam: oud } zoals het formulier het
      toonde toen de gebruiker het veld wijzigde (of "oud" uit het voorstel dat bewerkt wordt); velden: Velden.
      Een veld dat niet meer actief is, valt weg (de server weigert het anders). → { velden: { Naam: { oud, nieuw } }, weg: [Naam] } */
  function voorstelInzending(w, oud, velden) {
    var actief = {}, u = {}, weg = [];
    (velden || []).forEach(function (f) { if (f.actief) actief[f.naam] = 1; });
    Object.keys(w).forEach(function (n) {
      if (!actief[n]) weg.push(n);
      else u[n] = { oud: heeft(oud, n) && !leeg(oud[n]) ? oud[n] : '', nieuw: w[n] };
    });
    return { velden: u, weg: weg };
  }

  return {
    VERSIE: VERSIE, T: T, LIJN_SCHEIDING: LIJN_SCHEIDING, OVERIGE: OVERIGE, lijnenVan: lijnenVan, lijnTekst: lijnTekst, heeftLijn: heeftLijn, echteLijnen: echteLijnen, blokTekst: blokTekst, veldLijn: veldLijn, URGENTIES: URGENTIES, RECHTEN: RECHTEN, SOORTEN: SOORTEN, KOLOMMEN: KOLOMMEN, BEGIN_LIJNEN: BEGIN_LIJNEN, MAX: MAX,
    schoon: schoon, datumBrussel: datumBrussel, isDatum: isDatum, heeftRecht: heeftRecht, isBeheer: isBeheer, gebruikerVan: gebruikerVan,
    isAfgesloten: isAfgesloten, kan: kan, acties: acties, verwerk: verwerk, kanUpload: kanUpload, kanOmzetten: kanOmzetten, verschil: verschil, inhoudTekst: inhoudTekst,
    wachtOp: wachtOp, tegels: tegels, ouderdom: ouderdom, vergelijk: vergelijk, zoek: zoek, plooi: plooi, maakId: maakId, metWachtrij: metWachtrij,
    bladVerzoek: bladVerzoek, bladGegevens: bladGegevens, bladHtml: bladHtml, bladDelen: bladDelen, dmj: dmj,
    BLAD_VELDEN: BLAD_VELDEN, beheerToepassen: beheerToepassen, telCijfers: telCijfers, weekVan: weekVan, weekNummer: weekNummer,
    BEHEER_TABS: BEHEER_TABS, NIET_BEWERKBAAR: NIET_BEWERKBAAR,
    B: B, BESTEL_SOORTEN: BESTEL_SOORTEN, ID_VORM: ID_VORM, isBestellingAfgesloten: isBestellingAfgesloten, bestelSinds: bestelSinds,
    kanBestelling: kanBestelling, bestelActies: bestelActies, verwerkBestelling: verwerkBestelling,
    bestellingenMetWachtrij: bestellingenMetWachtrij, bestelTegels: bestelTegels, zoekBestelling: zoekBestelling,
    VELD_TYPES: VELD_TYPES, normKey: normKey, veldWaarde: veldWaarde, veldFout: veldFout,
    V: V, VOORSTEL_SOORTEN: VOORSTEL_SOORTEN, BESLUITEN: BESLUITEN, zelfdeWaarde: zelfdeWaarde, isEigenVoorstel: isEigenVoorstel,
    kanVoorstel: kanVoorstel, voorstelVelden: voorstelVelden, verwerkVoorstel: verwerkVoorstel, kanBeoordelen: kanBeoordelen, beoordeel: beoordeel,
    voorstelInzending: voorstelInzending
  };
});
