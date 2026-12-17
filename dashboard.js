/* VERSIE 0.6.0 */
/* Techniek – dashboard voor het bureau (SPEC deel 18 en 20). Opbouw en uiterlijk: proef/dashboard-mock.html.
 * Alles in het geheugen; handelingen gaan zonder wachtrij als één gebeurtenis via sync (contract A2 §5). */
(function () {
  'use strict';
  var VERSIE = '0.6.0';
  var L = window.TechniekLogic, N = window.Net, Z = window.ZoekLogic, C = window.CONFIG, T = L.T, B = L.B, URG = L.URGENTIES;
  var DAG = 86400000, UUR = 3600000, SLEUTEL = 'techniek.dashboard';
  var NIET_GEDRUKT = ['wacht op pdf', "wacht op foto's", 'wacht'];
  var NIET_BEWERKBAAR = L.NIET_BEWERKBAAR;

  /* ======================= Hulp ======================= */
  function $(s, el) { return (el || document).querySelector(s); }
  function plat(a, u) { u = u || []; for (var i = 0; i < a.length; i++) { if (Array.isArray(a[i])) plat(a[i], u); else u.push(a[i]); } return u; }
  /** Element maken. Tekst van de server gaat altijd via textContent, nooit als HTML. */
  function h(tag, attrs) {
    var el = document.createElement(tag), kids = Array.prototype.slice.call(arguments, 2);
    if (attrs && (attrs.nodeType || typeof attrs !== 'object' || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (k === 'text') el.textContent = v == null ? '' : String(v);
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k.slice(0, 5) === 'aria-' && typeof v === 'boolean') el.setAttribute(k, String(v));
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    }
    plat(kids).forEach(function (c) { if (c != null && c !== false) el.appendChild(c.nodeType ? c : document.createTextNode(String(c))); });
    return el;
  }
  function kopie(o) { var u = {}; for (var k in o) u[k] = o[k]; return u; }
  function met(q, k, v) { var n = kopie(q || {}); n[k] = v; return n; }
  function uniek(a) { return a.filter(function (v, i) { return v !== '' && v != null && a.indexOf(v) === i; }); }
  function leeg(v) { return v === undefined || v === null || v === ''; }

  /* Tijd: altijd Belgische tijd, ook op een pc die anders staat. */
  var KLOK = new Intl.DateTimeFormat('nl-BE', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function delen(ms) { var p = {}; KLOK.formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; }); return p; }
  function klok(ms) { if (!(ms > 0)) return ''; var p = delen(ms); return p.day + '/' + p.month + ' ' + p.hour + ':' + p.minute; }
  function uur(ms) { var p = delen(ms); return p.hour + ':' + p.minute; }
  function lokaal(ms) { if (!(ms > 0)) return ''; var p = delen(ms); return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute; }
  /** 'JJJJ-MM-DDTHH:MM' in Belgische tijd → ms (twee keer bijstellen volstaat rond de zomertijd). */
  function vanLokaal(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s);
    if (!m) return NaN;
    var w = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]), ms = w;
    for (var i = 0; i < 2; i++) { var p = delen(ms); ms = w - (Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(ms / 60000) * 60000); }
    return ms;
  }
  function vandaag() { return L.datumBrussel(Date.now()); }
  function datum(iso) { return L.dmj(iso); }
  function dagen(ms) { return ms > 0 ? Math.max(0, Math.floor((Date.now() - ms) / DAG)) : ''; }
  function duur(ms) { var u = Math.floor((Date.now() - ms) / UUR); return u < 1 ? Math.max(1, Math.round((Date.now() - ms) / 60000)) + ' min' : u < 48 ? u + ' u' : Math.floor(u / 24) + ' d ' + (u % 24) + ' u'; }
  function komma(n) { return String(Math.round(n * 10) / 10).replace('.', ','); }

  /* ======================= Opslag en toestand ======================= */
  function inst() { try { return JSON.parse(localStorage.getItem(SLEUTEL)) || {}; } catch (e) { return {}; } }
  function zetInst(o) { localStorage.setItem(SLEUTEL, JSON.stringify(o)); }

  var st = { data: null, g: null, opgehaald: 0, fout: '', bezig: false, uitgesteld: false, printscript: null, scriptVersie: '', scriptFout: false,
    extra: {}, gesch: {}, fotos: {}, bericht: null, gebruikers: null, cijfers: {}, log: null, beheer: null, selectie: null, pd: null, teBeoordelen: null };
  // Versiecontrole bij het laden: elk JS-bestand tegen dashboard.html (SPEC 18).
  var versieFout = [VERSIE !== C.APP_VERSION ? 'dashboard.js' : '', N.VERSIE !== C.APP_VERSION ? 'net.js' : '', L.VERSIE !== C.REGELS_VERSIE ? 'technieklogic.js' : '', (Z && Z.VERSIE) !== C.APP_VERSION ? 'zoeklogic.js' : ''].filter(Boolean);

  function g() { return st.g; }
  function beheerOk() { return L.isBeheer(st.g) && st.g.soort === 'dashboard'; }
  function verbonden() { return navigator.onLine !== false && !st.fout; }
  /** Waarom handelingen nu niet kunnen, of ''. */
  function uitReden() {
    if (versieFout.length) return 'Nieuwe versie wordt nog verspreid: herlaad over enkele minuten.';
    if (!verbonden()) return 'Geen verbinding: handelingen gaan pas weer als de verbinding terug is.';
    return '';
  }

  /* ======================= Gegevens ======================= */
  function items() {
    if (!st.data) return [];
    var u = st.data.concepten.concat(st.data.herstellingen), ids = {};
    u.forEach(function (x) { ids[x.id] = 1; });
    for (var k in st.extra) if (!ids[k]) u.push(st.extra[k]);
    return u;
  }
  function vind(id) { return items().filter(function (x) { return x.id === id; })[0] || null; }
  // Bestellingen staan apart: anders komen ze in de herstellingentabel, Overzicht en Cijfers.
  function bestellingen() { return st.data ? st.data.bestellingen : []; }
  function vindB(id) { return bestellingen().filter(function (b) { return b.id === id; })[0] || null; }
  function isBestelling(x) { return !!x && 'onderdeel' in x; }   // alleen tabblad Bestellingen heeft die kolom
  var perH = { data: null, m: {} };
  /** De bestellingen bij een herstelling of concept (één keer per verversing opgebouwd). */
  function gekoppeld(id) {
    if (perH.data !== st.data) {
      perH = { data: st.data, m: {} };
      bestellingen().forEach(function (b) { if (b.herstelling) (perH.m[b.herstelling] = perH.m[b.herstelling] || []).push(b); });
    }
    return perH.m[id] || [];
  }
  /** Een lopende bestelling bij een lopende blokkerende herstelling: rode rand en bovenaan. */
  function rood(b) { var x = b.herstelling ? vind(b.herstelling) : null; return !!x && x.blokkerend === true && !L.isAfgesloten(x) && !L.isBestellingAfgesloten(b); }
  /** 'H-2026-0042 · L7 · Open', 'concept · L7' of ''. Nummer en lijn uit de rij als de herstelling niet geladen is. */
  function herTekst(b) {
    if (!b.herstelling) return '';
    var x = vind(b.herstelling) || b;
    return [x.nummer || 'concept', x.lijn || '', x !== b && x.nummer ? x.toestand : ''].filter(Boolean).join(' · ');
  }
  function lijnen() { return st.data ? st.data.lijnen : []; }
  function lijnNamen() { return lijnen().map(function (l) { return l.naam; }); }
  function zoneVan(lijn) { var l = lijnen().filter(function (x) { return x.naam === lijn; })[0]; return l ? l.zone || '' : ''; }
  function zones() { return uniek(lijnen().map(function (l) { return l.zone; })); }
  function techs() { return st.data ? st.data.techniekers.map(function (t) { return t.initialen; }) : []; }
  function sinds(x) { return x.inToestandSinds || x.aangemaaktOp; }   // Concepten heeft geen kolom In toestand sinds
  function lopend() { return items().filter(function (x) { return !L.isAfgesloten(x); }); }

  var GROEP = {
    concept: function (x) { return x.toestand === T.CONCEPT; },
    open: function (x) { return x.toestand === T.OPEN && !x.opvolgingVan; },
    vrijgave: function (x) { return x.toestand === T.GEMELD && x.vrijgaveNodig === true && !x.vrijgegevenDoor; },
    controle: function (x) { return x.toestand === T.GEMELD && !GROEP.vrijgave(x); },
    opvolging: function (x) { return !!x.opvolgingVan && !L.isAfgesloten(x); },
    afgesloten: function (x) { return L.isAfgesloten(x); }
  };
  function opvolgingKrap(x) { return GROEP.opvolging(x) && !!x.einddatum && x.einddatum <= L.datumBrussel(Date.now() + 7 * DAG); }

  /* Afdrukken: het laatste verzoek dat niet vervangen is, zegt hoe het blad ervoor staat. */
  function verzoeken(it) {
    return ((st.data && st.data.afdrukverzoeken) || []).filter(function (v) { return v.herstelling === it.id; })
      .sort(function (a, b) { return (a.aangevraagdOp || 0) - (b.aangevraagdOp || 0); });
  }
  function blad(it) { var v = verzoeken(it).filter(function (x) { return x.toestand !== 'vervangen'; }); return v[v.length - 1] || null; }
  function wachtLang(v) { return NIET_GEDRUKT.indexOf(v.toestand) >= 0 && Date.now() - (v.aangevraagdOp || Date.now()) > 10 * 60000; }
  function afdrukProbleem(it) { var v = blad(it); return !!v && (v.toestand === 'mislukt' || wachtLang(v)); }
  function bladTekst(it) { var v = blad(it); return !v ? '' : v.toestand === 'geprint' ? 'v' + v.bladversie + ' ✓' : v.toestand === 'mislukt' ? 'v' + v.bladversie + ' ✗ mislukt' : v.toestand; }

  /* ======================= Verbinding ======================= */
  function verzoek(actie, extra, ms) {
    var i = inst(), b = { key: i.key, actie: actie, gebruiker: i.gebruiker, sessie: i.sessie, toestel: i.toestel };
    for (var k in extra) b[k] = extra[k];
    return N.postJson(i.url, b, ms).then(function (r) {
      // Leesactie met een verlopen sessie: naar aanmelden. Na de .then van de aanroeper (die zet nog zijn fout), en niet als er intussen opnieuw aangemeld is.
      if (!r.ok && r.error === 'sessie' && actie !== 'sync') setTimeout(function () { if (i.sessie && inst().sessie === i.sessie) sessieWeg(N.foutTekst('sessie') + '.'); }, 0);
      return r;
    });
  }
  function sessieWeg(tekst) {
    var i = inst(); delete i.sessie; zetInst(i);
    st.data = null; st.g = null; st.extra = {}; st.gesch = {}; st.log = null; st.beheer = null; st.pd = null; st.teBeoordelen = null; st.cijfers = {}; st.gebruikers = null; st.bericht = null;
    st.aanmeldMelding = tekst || '';
    teken();
  }
  /** Een geslaagd sync-antwoord overnemen. true = er zijn nieuwe gegevens. */
  function neemOver(r) {
    st.g = r.gebruiker || st.g; st.opgehaald = Date.now(); st.fout = '';
    if ('printscript' in r) st.printscript = r.printscript;
    // Alleen in een volledig antwoord en voor wie Reviewen heeft; bij ongewijzigd blijft het oude getal. Een ander getal: de voorstellen opnieuw ophalen bij de volgende tekening
    // (oud, niet null: een paneel dat nog open staat, werkt verder met de geladen gegevens; het script weigert een verouderde versie).
    if ('teBeoordelen' in r) { if (st.pd && !st.pd.laden && r.teBeoordelen !== st.teBeoordelen) st.pd.oud = true; st.teBeoordelen = r.teBeoordelen; }
    if (!r.ongewijzigd && r.herstellingen) {
      st.data = { concepten: r.concepten || [], herstellingen: r.herstellingen, bestellingen: r.bestellingen || [], afdrukverzoeken: r.afdrukverzoeken || [], lijnen: r.lijnen || [],
        techniekers: r.techniekers || [], stand: r.stand, sheet: r.sheet || (st.data && st.data.sheet) || '' };
      st.cijfers = {};
      // Geschiedenis van geladen items opnieuw ophalen; die van oude items (st.extra) hoort bij hun eigen ophaling.
      for (var k in st.gesch) if (!st.extra[k]) delete st.gesch[k];
      return true;
    }
    if (st.data) st.data.stand = r.stand;
    return false;
  }
  // Zonder bestellingen (gegevens van vóór v0.3) geen stand: dan komt de volledige lijst. undefined valt weg in JSON; null zou 0 worden.
  function stand() { return st.data && st.data.bestellingen ? st.data.stand : undefined; }
  function sync(stil) {
    var i = inst();
    if (st.bezig || !i.sessie || !i.url) return Promise.resolve();
    st.bezig = true;
    return verzoek('sync', { gebeurtenissen: [], stand: stand() }).then(function (r) {
      st.bezig = false;
      if (!r.ok) {
        if (r.error === 'sessie') return sessieWeg(N.foutTekst('sessie') + '.');
        st.fout = N.foutTekst(r.error);
        if (st.data) hertekenAlsVrij(); else teken();
        return;
      }
      var hersteld = !!st.fout;   // neemOver wist st.fout: de knoppen moeten weer aan, ook op Beheer en Log
      if (neemOver(r) || !stil || hersteld) hertekenAlsVrij(hersteld); else balk();
    });
  }
  /** Wie in een formulier of veld bezig is, verliest zijn invoer niet aan een verversing op de achtergrond. ookPagina: ook Log en Beheer. */
  function hertekenAlsVrij(ookPagina) {
    var tab = route().tab, a = document.activeElement, werk = $('#werk');
    var bezig = $('#werk .formulier') || $('#werk .pinform') || (a && werk.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
    // Log, Beheer, Productdata en Voorstellen laden hun eigen gegevens; alleen hertekenen als ze nog op "… laden" staan.
    if (bezig || (!ookPagina && /^(beheer|log|productdata|voorstellen)$/.test(tab) && !$('#werk > .laden'))) { st.uitgesteld = !!bezig; balk(); return; }
    teken();
  }
  /** Eén handeling: één gebeurtenis via sync, en wachten op het antwoord. → { ok, nummer } | { ok:false, reden, opnieuw } */
  function stuur(ev) {
    return verzoek('sync', { gebeurtenissen: [ev], stand: stand() }).then(function (r) {
      if (!r.ok) {
        if (r.error === 'sessie') { setTimeout(function () { sessieWeg(N.foutTekst('sessie') + '.'); }, 0); return { ok: false, reden: N.foutTekst('sessie') }; }
        // Geen uitsluitsel: opnieuw proberen met hetzelfde ID; het script herkent het als dubbel.
        if (/^(netwerk|antwoord|bezig|server|wacht)$/.test(r.error)) return { ok: false, opnieuw: true, reden: N.foutTekst(r.error).replace(/: nieuwe poging volgt$/, '') };
        return { ok: false, reden: N.foutTekst(r.error) + (r.detail ? ' (' + r.detail + ')' : '') };
      }
      neemOver(r);
      var w = (r.geweigerd || []).filter(function (x) { return x.id === ev.id; })[0];
      if (w) return { ok: false, reden: w.reden, code: w.code };
      if (r.verwerkt.indexOf(ev.id) >= 0 || r.dubbel.indexOf(ev.id) >= 0) {
        var t = (r.toegekend || []).filter(function (x) { return x.id === ev.id; })[0];
        return { ok: true, nummer: t ? t.nummer : '' };
      }
      return { ok: false, opnieuw: true, reden: 'Geen uitsluitsel van de server' };
    });
  }
  /** Knop die één handeling verstuurt. maak() → { soort, doel, data } of een fouttekst. Het ID blijft tot er een antwoord is. */
  function verzender(o) {
    var ev = null, tekst = o.knop.textContent;
    function toon(t, soort) { o.meld.hidden = !t; o.meld.className = 'melding ' + (soort || ''); o.meld.setAttribute('role', soort === 'ok' ? 'status' : 'alert'); o.meld.textContent = t || ''; }
    function slot(aan) { Array.prototype.forEach.call(o.vak.querySelectorAll('input, textarea, select, button'), function (e) { if (e === o.knop) return; if (aan) { e.dataset.was = e.disabled ? '1' : ''; e.disabled = true; } else if (e.dataset.was !== undefined) { e.disabled = e.dataset.was === '1'; delete e.dataset.was; } }); }
    return function () {
      toon('');
      if (!ev) {
        var m = o.maak();
        if (typeof m === 'string') { toon(m, 'fout'); return; }
        ev = { id: N.nieuwId(), ts: Date.now(), soort: m.soort, doel: m.doel, data: m.data };
      }
      o.knop.disabled = true; o.knop.textContent = 'Bezig…'; slot(true);
      stuur(ev).then(function (u) {
        o.knop.disabled = false;
        if (u.opnieuw) { o.knop.textContent = 'Opnieuw proberen'; toon(u.reden + '. Je invoer staat er nog; opnieuw proberen stuurt dezelfde handeling.', 'waarsch'); return; }
        ev = null; o.knop.textContent = tekst; slot(false);
        if (u.ok) o.klaar(u);
        else toon('Geweigerd: ' + u.reden, 'fout');
      });
    };
  }

  /* ======================= Adressen: #tab?filter ======================= */
  function route() {
    var r = (location.hash || '#overzicht').slice(1), i = r.indexOf('?'), tab = i < 0 ? r : r.slice(0, i), q = {};
    if (i >= 0) r.slice(i + 1).split('&').forEach(function (p) { var kv = p.split('='); if (kv[0]) q[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || ''); });
    return { tab: tab || 'overzicht', q: q };
  }
  function adres(tab, q) { var s = Object.keys(q || {}).filter(function (k) { return q[k] !== '' && q[k] != null; }).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(q[k]); }).join('&'); return '#' + tab + (s ? '?' + s : ''); }
  function ga(tab, q) { var a = adres(tab, q); if (location.hash === a) teken(); else location.hash = a; }

  /* ======================= Bovenbalk ======================= */
  function balk() {
    var i = inst(), aan = !!(i.sessie && st.data), r = route();
    $('#tabs').hidden = !aan; $('#rechts').hidden = !i.sessie;
    Array.prototype.forEach.call(document.querySelectorAll('.tabs a'), function (a) {
      var t = a.getAttribute('href').slice(1);
      if (t === 'log' || t === 'beheer') a.hidden = !beheerOk();
      if (t === 'voorstellen') a.hidden = !L.heeftRecht(st.g, 'Reviewen');
      if (t === r.tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var v = $('#vers'), oud = Date.now() - st.opgehaald, weg = st.fout || (navigator.onLine === false ? 'geen verbinding' : '');
    v.textContent = st.opgehaald ? 'gegevens ' + uur(st.opgehaald) + (weg ? ' · ' + weg : '') : 'gegevens –' + (weg ? ' · ' + weg : '');
    v.className = 'vers' + (!st.opgehaald || oud > 60 * 60000 ? ' rood' : weg || oud > C.STALE_MINUTES * 60000 ? ' oud' : '');
    $('#wie').textContent = st.g ? st.g.naam : (i.gebruiker || '');
    var b = $('#banner');
    b.textContent = '';
    b.hidden = !versieFout.length && !st.scriptFout && !onlineVersie;
    b.className = 'banner ' + (versieFout.length ? 'rood' : 'oranje');
    if (!b.hidden) {
      b.appendChild(document.createTextNode(versieFout.length ? 'Nieuwe versie wordt nog verspreid: herlaad over enkele minuten (' + versieFout.join(', ') + ').'
        : st.scriptFout ? 'Script en dashboard verschillen: herlaad.' : 'Nieuwe versie beschikbaar: v' + onlineVersie + '. Herlaad om bij te werken (instellingen en aanmelding blijven).'));
      b.appendChild(h('button', { type: 'button', class: 'knop', text: 'Herladen', onclick: function () { location.reload(); } }));
    }
    $('#voetversie').textContent = 'dashboard v' + C.APP_VERSION + (st.scriptVersie ? ' · script v' + st.scriptVersie : '');
  }

  // Nieuwe versie online (sinds 0.5.2): elke 10 minuten en bij terugkeren naar het venster de versie in dashboard.html
  // op de server lezen (zonder cache). Verschilt ze, dan een balk met Herladen. Het dashboard gaat niet via de service
  // worker: herladen haalt de nieuwe bestanden. Instellingen en aanmelding staan in localStorage en blijven.
  var onlineVersie = '', versieGelezen = 0;
  function leesOnlineVersie() {
    if (Date.now() - versieGelezen < 60000 || typeof fetch !== 'function') return;
    versieGelezen = Date.now();
    fetch('dashboard.html', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
      var m = /APP_VERSION:\s*'([^']+)'/.exec(t || ''), v = m && m[1] !== C.APP_VERSION ? m[1] : '';
      if (v !== onlineVersie) { onlineVersie = v; balk(); }
    }).catch(function () {});
  }
  setInterval(leesOnlineVersie, 10 * 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) leesOnlineVersie(); });
  setTimeout(leesOnlineVersie, 5000);

  var SCHERM = {};
  function teken() {
    var r = route(), i = inst(), werk = $('#werk');
    st.uitgesteld = false;
    balk();
    werk.textContent = '';
    if (r.tab === 'instellen' || !i.url || !i.key || !i.toestel) { schermInstellen(werk); return; }
    if (!i.sessie) { schermAanmelden(werk); return; }
    if (!st.data) { werk.appendChild(h('p', { class: 'laden', text: st.fout ? 'Gegevens niet geladen: ' + st.fout + '. Probeer ↻ Verversen.' : 'Gegevens laden…' })); return; }
    if (((r.tab === 'log' || r.tab === 'beheer') && !beheerOk()) || (r.tab === 'voorstellen' && !L.heeftRecht(st.g, 'Reviewen'))) { ga('overzicht'); return; }
    (SCHERM[r.tab] || SCHERM.overzicht)(werk, r.q);
  }

  /* ======================= Instellen en aanmelden ======================= */
  function veldje(naam, attrs) { return [h('label', { for: attrs.id, text: naam }), h('input', attrs)]; }
  function schermInstellen(werk) {
    var i = inst(), meld = h('div', { class: 'melding', hidden: true });
    var f = h('form', { onsubmit: function (e) {
      e.preventDefault();
      var n = inst(); n.url = f.querySelector('#i-url').value.trim(); n.key = f.querySelector('#i-key').value.trim(); n.toestel = f.querySelector('#i-toestel').value.trim();
      if (!/^https?:\/\//.test(n.url) || !n.key || !n.toestel) { meld.hidden = false; meld.className = 'melding fout'; meld.textContent = 'Vul adres (https://…), sleutel en naam van dit toestel in.'; return; }
      knop.disabled = true; knop.textContent = 'Verbinding testen…';
      N.postJson(n.url, { key: n.key, actie: 'ping' }).then(function (r) {
        knop.disabled = false; knop.textContent = 'Bewaren';
        if (!r.ok) { meld.hidden = false; meld.className = 'melding fout'; meld.textContent = N.foutTekst(r.error); return; }
        zetInst(n); st.scriptVersie = r.versie || ''; st.scriptFout = !!r.versie && r.versie !== C.REGELS_VERSIE;
        ga('overzicht');
      });
    } },
      veldje('Adres van het script', { id: 'i-url', type: 'url', required: true, value: i.url || C.ENDPOINT_URL || '', placeholder: 'https://script.google.com/macros/s/…/exec' }),
      veldje('Sleutel', { id: 'i-key', type: 'password', required: true, autocomplete: 'off', value: i.key || C.APP_KEY || '' }),
      veldje('Naam van dit toestel', { id: 'i-toestel', type: 'text', required: true, maxlength: 40, value: i.toestel || '', placeholder: 'bv. PC-NDV' }),
      meld);
    var knop = h('button', { type: 'submit', class: 'knop zwart', text: 'Bewaren' });
    f.appendChild(knop);
    if (i.url && i.key && i.toestel) f.appendChild(h('a', { href: '#overzicht', text: 'Terug zonder wijzigen', style: 'margin-top:12px' }));
    werk.appendChild(h('div', { class: 'instel' }, h('h1', { text: 'Dashboard instellen' }),
      h('p', { class: 'uitleg', text: 'Eén keer per pc. Adres en sleutel krijg je van de beheerder; ze blijven alleen in deze browser.' }), f));
  }
  function schermAanmelden(werk) {
    var i = inst(), meld = h('div', { class: 'melding fout', role: 'alert', hidden: !st.aanmeldMelding, text: st.aanmeldMelding || '' });
    var vak = h('div', { class: 'instel' }, h('h1', { text: 'Aanmelden' }), meld);
    werk.appendChild(vak);
    function fout(t) { meld.hidden = false; meld.textContent = t; }
    if (!st.gebruikers) {
      vak.appendChild(h('p', { class: 'laden', text: 'Namen laden…' }));
      N.postJson(i.url, { key: i.key, actie: 'gebruikers' }).then(function (r) {
        if (r.ok) { st.gebruikers = r.gebruikers; if (route().tab !== 'instellen' && !inst().sessie) teken(); return; }
        fout(N.foutTekst(r.error) + '.');
      });
      vak.appendChild(h('p', h('a', { href: '#instellen', text: 'Instellingen wijzigen' })));
      return;
    }
    var gekozen = st.aanmeldNaam || '';
    vak.appendChild(h('p', { class: 'uitleg', text: 'Wie ben je? (toestel ' + i.toestel + ')' }));
    vak.appendChild(h('div', { class: 'namen' }, st.gebruikers.map(function (u) {
      return h('button', { type: 'button', class: 'knop' + (u.naam === gekozen ? ' aan' : ''), 'aria-pressed': u.naam === gekozen, text: u.naam, onclick: function () { st.aanmeldNaam = u.naam; st.aanmeldMelding = ''; teken(); var p = $('#pin'); if (p) p.focus(); } });
    })));
    if (gekozen) {
      var knop = h('button', { type: 'submit', class: 'knop zwart', text: 'Aanmelden als ' + gekozen });
      var f = h('form', { onsubmit: function (e) {
        e.preventDefault();
        var pin = f.querySelector('#pin').value;
        if (!/^\d{4,6}$/.test(pin)) { fout('De pincode heeft 4 tot 6 cijfers.'); return; }
        knop.disabled = true; knop.textContent = 'Aanmelden…';
        N.postJson(i.url, { key: i.key, actie: 'aanmelden', naam: gekozen, pin: pin, toestel: i.toestel, soort: 'dashboard' }).then(function (r) {
          knop.disabled = false; knop.textContent = 'Aanmelden als ' + gekozen;
          if (r.ok) {
            var n = inst(); n.gebruiker = gekozen; n.sessie = r.sessie; zetInst(n);
            st.g = r.gebruiker; st.aanmeldNaam = ''; st.aanmeldMelding = '';
            teken(); sync(false); return;
          }
          if (r.error === 'pin') fout(Number(r.detail) > 0 ? 'Verkeerde pincode. Nog ' + r.detail + ' pogingen.' : 'Verkeerde pincode, of ' + gekozen + ' heeft nog geen pincode: vraag de beheerder.');
          else if (r.error === 'geblokkeerd') fout('Te veel foute pincodes. Geblokkeerd tot ' + uur(Number(r.detail)) + '.');
          else fout(N.foutTekst(r.error).replace(/: nieuwe poging volgt$/, ': probeer opnieuw') + '.');
        });
      } }, veldje('Pincode van ' + gekozen, { id: 'pin', type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: 6, required: true }), knop);
      vak.appendChild(f);
    }
    vak.appendChild(h('p', { style: 'margin-top:16px' }, h('a', { href: '#instellen', text: 'Instellingen wijzigen' })));
  }

  /* ======================= Overzicht ======================= */
  SCHERM.overzicht = function (werk) {
    var lop = lopend(), gb = g(), nu = Date.now();
    function oudste(lijst, tab) { return typeof lijst !== 'number' && lijst.length ? 'oudste ' + dagen(Math.min.apply(null, lijst.map(tab === 'bestellingen' ? L.bestelSinds : sinds))) + ' d' : ''; }
    function teller(naam, lijst, q, extra, slecht, tab) {
      tab = tab || 'herstellingen';
      var n = typeof lijst === 'number' ? lijst : lijst.length;
      return h('button', { type: 'button', class: 'teller' + (n ? (slecht ? ' slecht' : '') : ' nul'), onclick: function () { ga(tab, q); } },
        h('span', { class: 'n', text: n }), h('span', { class: 'w', text: naam }), h('span', { class: 'o', text: [extra, oudste(lijst, tab)].filter(Boolean).join(' · ') }));
    }
    function inToestand(t) { return bestellingen().filter(function (b) { return b.toestand === t; }); }
    var jou = [];
    if (L.heeftRecht(gb, 'Lanceren')) {
      var conc = lop.filter(GROEP.concept), nOpv = conc.filter(function (x) { return x.opvolgingVan; }).length;
      jou.push(teller('Te lanceren', conc, { toestand: 'concept' }, nOpv ? 'waarvan ' + nOpv + ' opvolging' : ''));
    }
    if (L.heeftRecht(gb, 'Goedkeuren')) jou.push(teller('Te controleren', lop.filter(function (x) { return x.toestand === T.GEMELD && L.kan('goedgekeurd', x, gb).ok; }), { toestand: 'controle' }));
    if (L.heeftRecht(gb, 'Vrijgeven')) jou.push(teller('Wacht op lijnvrijgave', lop.filter(GROEP.vrijgave), { toestand: 'vrijgave' }));
    if (L.heeftRecht(gb, 'Lanceren')) {
      jou.push(teller('Opvolging: over datum of binnen 7 d', lop.filter(opvolgingKrap), { toestand: 'opvolging' }, '', true));
      var mis = lop.filter(afdrukProbleem), vs = lop.map(blad).filter(Boolean);
      var wacht = vs.filter(function (v) { return NIET_GEDRUKT.indexOf(v.toestand) >= 0; }), p = st.printscript;
      var stil = wacht.length && (!p || nu - p.ts > 10 * 60000);
      jou.push(teller('Afdruk', mis, { blad: 'probleem' }, [
        vs.filter(function (v) { return v.toestand === 'mislukt'; }).length + ' mislukt',
        wacht.filter(wachtLang).length + ' wacht > 10 min',
        wacht.length > 50 ? wacht.length + ' wachten' : '',
        p ? 'printscript ' + duur(p.ts) + ' geleden' : 'printscript nog niet gehoord'].filter(Boolean).join(' · '), true));
      if (stil) jou[jou.length - 1].classList.add('slecht');
    }
    if (L.heeftRecht(gb, 'Bestellen')) jou.push(teller('Te bestellen', inToestand(B.AANGEVRAAGD), { toestand: B.AANGEVRAAGD }, '', false, 'bestellingen'));
    // Alle open voorstellen, ook de eigen (contract module B §4): het getal uit sync.
    if (L.heeftRecht(gb, 'Reviewen') && typeof st.teBeoordelen === 'number') jou.push(teller('Te beoordelen', st.teBeoordelen, {}, '', false, 'voorstellen'));
    var aandacht = h('aside', { class: 'aandacht', 'aria-label': 'Aandacht' },
      h('h2', { text: 'Wacht op jou' }),
      jou.length ? jou : h('p', { class: 'uitleg', text: 'Niets: je rechten laten hier geen handelingen toe.' }),
      h('h2', { text: 'Wacht op anderen' }),
      URG.map(function (u) { return teller('Open · ' + u, lop.filter(function (x) { return GROEP.open(x) && x.urgentie === u; }), { toestand: 'open', urgentie: u }); }),
      teller('Besteld', inToestand(B.BESTELD), { toestand: B.BESTELD }, '', false, 'bestellingen'),
      teller('Nieuw (7 d)', lop.filter(function (x) { return nu - x.aangemaaktOp < 7 * DAG; }), { periode: '7' }));

    // Per lijn: eerst of er een blokkerende herstelling loopt, verder alleen dringend en niet dringend (review 07/12).
    var midden = h('div', { class: 'ovmidden' });
    // Een herstelling voor meerdere lijnen staat op elke lijn (0.6.0); de rij Totaal telt ze één keer.
    function vanLijn(x, l) { return l === '–' ? !L.lijnenVan(x.lijn).length : L.heeftLijn(x, l); }
    var namen = lijnNamen(), andere = uniek([].concat.apply([], lop.map(function (x) { var a = L.lijnenVan(x.lijn); return a.length ? a : ['–']; })).filter(function (l) { return namen.indexOf(l) < 0; }));
    var blok = lop.filter(function (x) { return x.blokkerend === true; }).sort(function (a, b) { return a.aangemaaktOp - b.aangemaaktOp; });
    var stil2 = namen.concat(andere).filter(function (l) { return blok.some(function (x) { return vanLijn(x, l); }); });
    midden.appendChild(h('div', { class: 'lkop' }, h('h2', { text: 'Per lijn' }),
      stil2.length ? h('span', { class: 'lab rood', text: stil2.length + (stil2.length === 1 ? ' lijn' : ' lijnen') + ' met een blokkerende herstelling: ' + stil2.join(', ') }) : h('span', { class: 'uitleg', text: 'Geen blokkerende herstellingen.' })));
    function aantal(lijst, q, dr) {
      return h('td', { class: 'num' }, h('button', { type: 'button', class: lijst.length ? (dr ? 'dr' : '') : 'leeg', onclick: function () { ga('herstellingen', q); } }, String(lijst.length)));
    }
    var tb = h('tbody');
    function rij(naam, van, q) {
      var bl = van.filter(function (x) { return x.blokkerend === true; });
      var cel = h('td', { class: 'st' }, bl.length ? bl.map(function (x) {
        return h('button', { type: 'button', class: 'bl', onclick: function () { ga('herstellingen', { id: x.id }); } },
          h('span', { class: 'lab rood', text: 'BLOKKEREND' }), h('b', { text: x.nummer || 'concept' }), h('span', { text: (x.nummer ? x.toestand + ' · ' : '') + duur(x.aangemaaktOp) }),
          h('span', { class: 'wat', text: x.beschrijving }), h('span', { class: 'wo', text: 'wacht op ' + L.wachtOp(x) }));
      }) : h('span', { class: 'geen', text: '–' }));
      tb.appendChild(h('tr', { class: bl.length ? 'stil' : '' }, h('th', { scope: 'row', text: naam }), cel,
        aantal(van.filter(function (x) { return x.urgentie === 'Dringend'; }), met(q, 'urgentie', 'Dringend'), true),
        aantal(van.filter(function (x) { return x.urgentie !== 'Dringend'; }), met(q, 'urgentie', 'niet'))));
    }
    // Alle actieve lijnen in vaste volgorde, ook zonder iets lopends; daarna lijnen die niet (meer) actief zijn.
    namen.concat(andere).forEach(function (l) { rij(l, lop.filter(function (x) { return vanLijn(x, l); }), { lijn: l === '–' ? '' : l }); });
    midden.appendChild(h('table', { class: 'perlijn' },
      h('thead', h('tr', h('th', { scope: 'col', text: 'Lijn' }), h('th', { scope: 'col', text: 'Blokkerend' }), h('th', { scope: 'col', class: 'num', text: 'Dringend' }), h('th', { scope: 'col', class: 'num', text: 'Niet dringend' }))), tb,
      h('tfoot', h('tr', h('th', { scope: 'row', text: 'Totaal' }), h('td'), aantal(lop.filter(function (x) { return x.urgentie === 'Dringend'; }), { urgentie: 'Dringend' }, true), aantal(lop.filter(function (x) { return x.urgentie !== 'Dringend'; }), { urgentie: 'niet' })))));
    midden.appendChild(h('p', { class: 'uitleg', text: 'Lopend = alles wat niet afgesloten is, concepten inbegrepen. Niet dringend = Gewoon en Nice-to-have. Een herstelling voor meerdere lijnen telt op elke lijn mee, in Totaal één keer. Een klik opent Herstellingen met die filter.' }));
    werk.appendChild(h('div', { class: 'ov' }, aandacht, midden));
  };

  /* ======================= Herstellingen ======================= */
  var KOLS = [
    ['Nummer', function (x) { return x.nummer || 'concept'; }], ['Lijn', function (x) { return x.lijn || ''; }], ['Machine/onderdeel', function (x) { return x.machine || ''; }],
    ['Beschrijving', function (x) { return x.beschrijving || ''; }], ['Urgentie', function (x) { return URG.indexOf(x.urgentie); }], ['Blokk.', function (x) { return x.blokkerend === true ? 0 : 1; }],
    ['Toestand', function (x) { return x.toestand; }], ['Wacht op', function (x) { return L.wachtOp(x); }], ['In toestand (d)', function (x) { return -sinds(x); }],
    ['Ouderdom (d)', function (x) { return -x.aangemaaktOp; }], ['Einddatum', function (x) { return x.einddatum || ''; }], ['Blad', bladTekst], ['Afk.', function (x) { return x.afkeuringen || 0; }],
    ['Best.', bestTekst]
  ];
  /** '2 lopend · 1 geweigerd', of ''. */
  function bestTekst(x) {
    var bs = gekoppeld(x.id), lop = bs.filter(function (b) { return !L.isBestellingAfgesloten(b); }).length, gew = bs.filter(function (b) { return b.toestand === B.GEWEIGERD; }).length;
    return [lop ? lop + ' lopend' : '', gew ? gew + ' geweigerd' : ''].filter(Boolean).join(' · ');
  }
  function filterVan(q) {
    return function (x) {
      var s = q.toestand || 'lopend';
      if (s === 'lopend' ? L.isAfgesloten(x) : GROEP[s] && !GROEP[s](x)) return false;
      if (q.lijn && !L.heeftLijn(x, q.lijn)) return false;   // meerdere lijnen: telt mee op elke lijn
      if (q.urgentie && (q.urgentie === 'niet' ? x.urgentie === 'Dringend' : x.urgentie !== q.urgentie)) return false;
      if (q.blok === 'ja' && x.blokkerend !== true) return false;
      if (q.wacht && L.wachtOp(x).indexOf(q.wacht) !== 0) return false;
      if (q.door && L.gebruikerVan(x.aangemaaktDoor) !== q.door) return false;
      if (q.periode && Date.now() - x.aangemaaktOp > Number(q.periode) * DAG) return false;
      if (q.blad && (q.blad === 'probleem' ? !afdrukProbleem(x) : bladTekst(x) !== q.blad)) return false;
      if (q.toegewezen && (q.toegewezen === 'niemand' ? !!x.toegewezen : x.toegewezen !== q.toegewezen)) return false;
      if (q.uitgevoerd && x.uitgevoerdDoor !== q.uitgevoerd) return false;
      if (q.zone && !inZone(x, q.zone)) return false;
      return true;
    };
  }
  /** Een item dat niet geladen is (ouder dan 90 dagen, of via Log): ophalen met 'geschiedenis'. */
  function haalOp(doel, klaar) {
    verzoek('geschiedenis', { doel: doel }).then(function (r) {
      if (!r.ok) { klaar(N.foutTekst(r.error) + (r.detail ? ' (' + r.detail + ')' : '')); return; }
      if (!r.item) { klaar('"' + doel + '" is niet gevonden.'); return; }
      st.extra[r.item.id] = r.item; st.gesch[r.item.id] = r;
      klaar('', r.item);
    });
  }
  function openItem(id) {
    if (vind(id)) { ga('herstellingen', { id: id }); return; }
    haalOp(id, function (fout, it) { if (fout) { st.bericht = { id: '*', tekst: fout, fout: true }; teken(); } else ga('herstellingen', { toestand: L.isAfgesloten(it) ? 'afgesloten' : '', id: it.id }); });
  }
  function urgLab(x) { return x.urgentie === 'Dringend' ? h('span', { class: 'lab rood', text: 'Dringend' }) : h('span', { text: x.urgentie || '' }); }
  function toestLab(x) { return h('span', { class: 'lab' + (L.isAfgesloten(x) ? ' groen' : x.toestand === T.GEMELD ? ' oranje' : ''), text: x.toestand }); }
  function berichtEl(id) {
    if (!st.bericht || (st.bericht.id !== id && st.bericht.id !== '*')) return null;
    var b = st.bericht; st.bericht = null;
    return h('div', { class: 'melding ' + (b.fout ? 'fout' : 'ok'), role: b.fout ? 'alert' : 'status', text: b.tekst });
  }

  SCHERM.herstellingen = function (werk, q) {
    var alle = items(), sk = q.sort != null ? Number(q.sort) : -1, op = q.op === 'op';
    var lijst = alle.filter(filterVan(q));
    if (q.zoek) lijst = L.zoek(lijst, q.zoek);
    if (sk >= 0 && KOLS[sk]) lijst.sort(function (a, b) { var x = KOLS[sk][1](a), y = KOLS[sk][1](b); return (x < y ? -1 : x > y ? 1 : 0) * (op ? 1 : -1) || L.vergelijk(a, b); });
    else lijst.sort(L.vergelijk);
    var gekozen = q.id ? vind(q.id) : null;
    if (gekozen) st.selectie = gekozen.id;
    function zet(k, v) { var n = met(q, k, v); delete n.id; ga('herstellingen', n); }
    function sel(naam, k, opties) {
      return [h('label', { for: 'flt-' + k, text: naam }), h('select', { id: 'flt-' + k, onchange: function () { zet(k, this.value); } },
        opties.map(function (o) { o = Array.isArray(o) ? o : [o, o]; return h('option', { value: o[0], text: o[1], selected: (q[k] || '') === o[0] }); }))];
    }
    var zn = zones();
    var filters = h('aside', { class: 'filters', 'aria-label': 'Filters' },
      sel('Toestand', 'toestand', [['', 'Niet afgesloten'], ['concept', 'Concept'], ['open', 'Open'], ['vrijgave', 'Wacht op vrijgave'], ['controle', 'Te controleren'], ['opvolging', 'Opvolging lopend'], ['afgesloten', 'Afgesloten (90 d)']]),
      sel('Lijn', 'lijn', [['', 'Alle lijnen']].concat(uniek(lijnNamen().concat(q.lijn ? [q.lijn] : [])))),
      sel('Urgentie', 'urgentie', [['', 'Alle']].concat(URG, [['niet', 'Niet dringend']])),
      sel('Blokkerend', 'blok', [['', 'Alle'], ['ja', 'Alleen blokkerend']]),
      sel('Wacht op', 'wacht', [['', 'Iedereen'], 'lanceren', 'technieker', 'vrijgave', 'controle']),
      zn.length ? sel('Zone', 'zone', [['', 'Alle zones']].concat(zn)) : null,
      sel('Toegewezen aan', 'toegewezen', [['', 'Iedereen'], ['niemand', 'niemand']].concat(techs())),
      sel('Uitgevoerd door', 'uitgevoerd', [['', 'Iedereen']].concat(uniek(alle.map(function (x) { return x.uitgevoerdDoor; })).sort())),
      sel('Aangemaakt door', 'door', [['', 'Iedereen']].concat(uniek(alle.map(function (x) { return L.gebruikerVan(x.aangemaaktDoor); })).sort())),
      sel('Periode', 'periode', [['', 'Altijd'], ['7', '7 dagen'], ['30', '30 dagen'], ['90', '90 dagen']]),
      q.blad ? sel('Blad', 'blad', [['', 'Alle'], ['probleem', 'Afdrukprobleem']]) : null,
      h('button', { type: 'button', class: 'knop' + (q.periode === '7' ? ' aan' : ''), 'aria-pressed': q.periode === '7', onclick: function () { zet('periode', q.periode === '7' ? '' : '7'); }, text: 'Nieuw (7 d)' }),
      h('button', { type: 'button', class: 'knop', onclick: function () { ga('herstellingen'); }, text: 'Filters wissen' }));

    function zoekNu() {
      var v = zoekveld.value.trim();
      // Een volledig nummer dat niet geladen is: ophalen met 'geschiedenis' (SPEC 18).
      if (/^H-\d{4}-\d{4,}$/i.test(v) && !alle.some(function (x) { return (x.nummer || '').toUpperCase() === v.toUpperCase(); })) {
        zoekMeld.textContent = 'Ophalen…';
        haalOp(v.toUpperCase(), function (fout, it) { if (fout) zoekMeld.textContent = fout; else ga('herstellingen', { toestand: L.isAfgesloten(it) ? 'afgesloten' : '', id: it.id }); });
        return;
      }
      zet('zoek', v);
    }
    var zoekMeld = h('span', { class: 'uitleg', role: 'status' });
    var zoekveld = h('input', { type: 'search', id: 'zoek', placeholder: 'Zoek op nummer of tekst  ( / )', value: q.zoek || '', 'aria-label': 'Zoeken',
      onkeydown: function (e) { if (e.key === 'Enter') zoekNu(); if (e.key === 'Escape') this.blur(); } });
    var thead = h('tr');
    KOLS.forEach(function (k, i) {
      var th = h('th', { scope: 'col' }, h('button', { type: 'button', text: k[0], onclick: function () { var n = met(q, 'sort', i); n.op = sk === i && !op ? 'op' : ''; ga('herstellingen', n); } }));
      if (sk === i) th.setAttribute('aria-sort', op ? 'ascending' : 'descending');
      thead.appendChild(th);
    });
    var tbody = h('tbody');
    lijst.forEach(function (x) {
      var bt = bladTekst(x), wo = L.wachtOp(x);
      tbody.appendChild(h('tr', { 'aria-selected': st.selectie === x.id ? 'true' : 'false', 'data-id': x.id, onclick: function () { open(x.id); } },
        h('td', h('b', { text: x.nummer || 'concept' })), h('td', { text: x.lijn || '' }), h('td', { text: x.machine || '' }),
        h('td', { class: 'besch', title: x.beschrijving || '' }, h('div', { class: 'k2', text: x.beschrijving || '' })),
        h('td', urgLab(x), x.blokkerend === true ? h('span', { class: 'lab zwart inurg', text: 'BLOKK.' }) : null), h('td', x.blokkerend === true ? h('span', { class: 'lab zwart', text: 'BLOKK.' }) : ''),
        h('td', toestLab(x)), h('td', { class: 'wacht', text: wo, title: wo }),
        h('td', { class: 'num', text: dagen(sinds(x)) }), h('td', { class: 'num', text: dagen(x.aangemaaktOp) }), h('td', { text: datum(x.einddatum) }),
        h('td', /mislukt/.test(bt) ? h('span', { class: 'lab rood', text: bt }) : bt), h('td', { class: 'num', text: x.afkeuringen || '' }), h('td', { class: 'best', text: bestTekst(x) })));
    });
    var sheet = st.data.sheet;
    var vak = h('section', { class: 'tabelvak' },
      h('div', { class: 'zoek' }, zoekveld, h('button', { type: 'button', class: 'knop', text: 'Zoek', onclick: zoekNu }), zoekMeld, h('span', { class: 'n', text: lijst.length + ' van ' + alle.length })),
      berichtEl(gekozen ? null : '-'),
      h('div', { class: 'scroll' }, h('table', { class: 'lijst', 'aria-label': 'Herstellingen' }, h('thead', thead), tbody),
        lijst.length ? null : h('p', { class: 'grens', text: 'Niets met deze filters. Wis een filter, of typ een volledig nummer: een oude herstelling wordt dan opgehaald.' }),
        h('p', { class: 'grens' }, 'Afgesloten: laatste 90 dagen; ouder: zie ',
          sheet ? h('a', { href: sheet, target: '_blank', rel: 'noopener', text: 'de Sheet, tabblad Herstellingen' }) : 'de Sheet, tabblad Herstellingen', ', of typ het volledige nummer.')));
    var her = h('div', { class: 'her' + (gekozen ? ' open' : '') }, filters, vak);
    if (gekozen) her.appendChild(paneel(gekozen, q));
    else if (q.id) vak.insertBefore(h('div', { class: 'melding fout', role: 'alert', text: 'Deze herstelling is niet (meer) geladen.' }), vak.children[1]);
    werk.appendChild(her);
    function open(id) { if (!vrijLaten()) return; history.replaceState(null, '', adres('herstellingen', met(q, 'id', id))); teken(); }
    var r = tbody.querySelector('[aria-selected="true"]'); if (r) r.scrollIntoView({ block: 'nearest' });
    SCHERM.herstellingen.toets = function (e) {
      if (!e.target.matches || e.target.matches('input, textarea, select, button')) return;
      if (e.key === '/') { e.preventDefault(); zoekveld.focus(); return; }
      var i = lijst.map(function (x) { return x.id; }).indexOf(st.selectie);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); var j = Math.max(0, Math.min(lijst.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))); if (!lijst[j]) return; if (gekozen) open(lijst[j].id); else { st.selectie = lijst[j].id; teken(); } }
      if (e.key === 'Enter' && !gekozen && lijst.length) { e.preventDefault(); open((lijst[i] || lijst[0]).id); }
      if (e.key === 'Escape' && gekozen && vrijLaten()) { var n = kopie(q); delete n.id; history.replaceState(null, '', adres('herstellingen', n)); teken(); }
    };
  };
  document.addEventListener('keydown', function (e) { if (route().tab === 'herstellingen' && SCHERM.herstellingen.toets && !$('.groot-foto')) SCHERM.herstellingen.toets(e); });

  /* ======================= Bestellingen (deel 17) ======================= */
  /** Een bestelling openen; een afgesloten bestelling onder haar eigen toestand, anders valt de rij weg in de standaardfilter. */
  function openB(id) { var b = vindB(id); ga('bestellingen', { toestand: b && L.isBestellingAfgesloten(b) ? b.toestand : '', id: id }); }
  function bestLab(b) { return h('span', { class: 'lab' + (b.toestand === B.AANGEVRAAGD ? ' oranje' : b.toestand === B.GELEVERD ? ' groen' : b.toestand === B.GEWEIGERD ? ' rood' : ''), text: b.toestand }); }
  var KOPB = ['Onderdeel', 'Info', 'Toestand', 'Aanvrager', 'Aangevraagd op', 'Dagen in toestand', 'Herstelling', 'Besteld door/op'];
  SCHERM.bestellingen = function (werk, q) {
    var alle = bestellingen(), s = q.toestand || '', uit = uitReden(), mag = L.kanBestelling('bestelling_aangevraagd', null, g()).ok;
    var lijst = alle.filter(function (b) { return s ? b.toestand === s : !L.isBestellingAfgesloten(b); });
    if (q.zoek) lijst = L.zoekBestelling(lijst, q.zoek);
    var rd = {};
    lijst.forEach(function (b) { rd[b.id] = rood(b); });
    // Eerst de rode rand, dan Aangevraagd, dan de oudste.
    lijst.sort(function (a, b) { return (rd[b.id] - rd[a.id]) || ((b.toestand === B.AANGEVRAAGD) - (a.toestand === B.AANGEVRAAGD)) || (L.bestelSinds(a) - L.bestelSinds(b)); });
    var gekozen = q.id ? vindB(q.id) : null;
    if (gekozen) st.selectie = gekozen.id;
    function zet(k, v) { var n = met(q, k, v); delete n.id; delete n.nieuw; ga('bestellingen', n); }
    function open(id) { if (!vrijLaten()) return; var n = met(q, 'id', id); delete n.nieuw; history.replaceState(null, '', adres('bestellingen', n)); teken(); }
    var filters = h('aside', { class: 'filters', 'aria-label': 'Filters' }, h('label', { for: 'flt-toestand', text: 'Toestand' }),
      keuze('flt-toestand', [['', 'Niet afgesloten'], B.AANGEVRAAGD, B.BESTELD, [B.GELEVERD, 'Geleverd (90 d)'], [B.GEWEIGERD, 'Geweigerd (90 d)']], s, { onchange: function () { zet('toestand', this.value); } }),
      h('button', { type: 'button', class: 'knop', onclick: function () { ga('bestellingen'); }, text: 'Filters wissen' }));
    var zoekveld = h('input', { type: 'search', id: 'zoek', placeholder: 'Zoek in onderdeel, info, nummer, lijn of aanvrager', value: q.zoek || '', 'aria-label': 'Zoeken',
      onkeydown: function (e) { if (e.key === 'Enter') zet('zoek', this.value.trim()); } });
    var tbody = h('tbody');
    lijst.forEach(function (b) {
      tbody.appendChild(h('tr', { 'aria-selected': st.selectie === b.id ? 'true' : 'false', 'data-id': b.id, onclick: function () { open(b.id); } },
        h('td', { class: 'besch' + (rd[b.id] ? ' rand' : ''), title: b.onderdeel || '' }, h('div', { class: 'k2' }, h('b', { text: b.onderdeel || '' }))),
        h('td', { class: 'info', text: b.info || '', title: b.info || '' }), h('td', bestLab(b)), h('td', { text: b.aangevraagdDoor || '' }),
        h('td', { text: klok(b.aangevraagdOp) }), h('td', { class: 'num', text: dagen(L.bestelSinds(b)) }),
        h('td', rd[b.id] ? h('span', { class: 'lab rood', text: 'BLOKK.' }) : null, rd[b.id] ? ' ' : null, herTekst(b)),
        h('td', { text: b.besteldOp ? (b.besteldDoor || '') + ' · ' + klok(b.besteldOp) : '' })));
    });
    var vak = h('section', { class: 'tabelvak' },
      h('div', { class: 'zoek' }, zoekveld, h('button', { type: 'button', class: 'knop', text: 'Zoek', onclick: function () { zet('zoek', zoekveld.value.trim()); } }),
        mag ? h('button', { type: 'button', class: 'knop zwart', text: '+ Bestelling', disabled: !!uit, title: uit || null,
          onclick: function () { if (!vrijLaten()) return; var n = kopie(q); delete n.id; n.nieuw = '1'; ga('bestellingen', n); } }) : null,
        h('span', { class: 'n', text: lijst.length + ' van ' + alle.length })),
      berichtEl(gekozen ? null : '-'),
      h('div', { class: 'scroll' }, h('table', { class: 'lijst', 'aria-label': 'Bestellingen' },
        h('thead', h('tr', KOPB.map(function (k) { return h('th', { scope: 'col', style: 'padding:8px', text: k }); }))), tbody),
        lijst.length ? null : h('p', { class: 'grens', text: 'Niets met deze filters.' }),
        h('p', { class: 'grens', text: 'Geleverd en Geweigerd: laatste 90 dagen; ouder: zie de Sheet, tabblad Bestellingen.' })));
    var nieuw = !gekozen && q.nieuw && mag;
    var bes = h('div', { class: 'her bes' + (gekozen || nieuw ? ' open' : '') }, filters, vak);
    if (gekozen) bes.appendChild(bestelPaneel(gekozen, q));
    else if (nieuw) bes.appendChild(nieuwPaneel(q));
    else if (q.id) vak.insertBefore(h('div', { class: 'melding fout', role: 'alert', text: 'Deze bestelling is niet (meer) geladen.' }), vak.children[1]);
    werk.appendChild(bes);
    if (nieuw) $('#f-onderdeel').focus();
    var r = tbody.querySelector('[aria-selected="true"]'); if (r) r.scrollIntoView({ block: 'nearest' });
  };
  function nieuwPaneel(q) {
    var vak = h('div');
    formulier('bestelling_aangevraagd', null, vak, q);
    return h('section', { class: 'paneel', 'aria-label': 'Nieuwe bestelling' },
      h('div', { class: 'pkop' }, h('span', { class: 'nr', text: 'Nieuwe bestelling' }), h('span', { class: 'labs' }),
        h('button', { type: 'button', class: 'knop sluit', text: 'Sluiten', onclick: function () { if (vrijLaten()) sluitNieuw(q); } })), vak);
  }
  function sluitNieuw(q) { var n = kopie(q); delete n.nieuw; ga('bestellingen', n); }
  var BKNOP = { bestelling_besteld: ['BESTELD', 'zwart'], bestelling_geleverd: ['GELEVERD', 'groen'], bestelling_geweigerd: ['GEWEIGERD', 'rood'], bestelling_gewijzigd: ['WIJZIGEN', ''] };
  function bestelPaneel(b, q) {
    var p = h('section', { class: 'paneel', 'aria-label': 'Detail bestelling' }), gb = g(), uit = uitReden(), formvak = h('div');
    p.appendChild(h('div', { class: 'pkop' }, h('span', { class: 'nr', text: 'Bestelling' }),
      h('span', { class: 'labs' }, bestLab(b), rood(b) ? h('span', { class: 'lab rood', text: 'BLOKKERENDE HERSTELLING' }) : null),
      h('button', { type: 'button', class: 'knop sluit', text: 'Sluiten', onclick: function () { if (vrijLaten()) { var n = kopie(q); delete n.id; ga('bestellingen', n); } } })));
    var be = berichtEl(b.id); if (be) p.appendChild(be);
    p.appendChild(b.foto ? h('div', { class: 'fotos' }, foto(b, 'bestelfoto', b.foto)) : h('p', { class: 'uitleg', text: 'Geen foto op de server.' }));
    var v = [['Aangevraagd', klok(b.aangevraagdOp) + ' · ' + (b.aangevraagdDoor || '')], ['In toestand', dagen(L.bestelSinds(b)) + ' d']];
    if (b.besteldOp) v.push(['Besteld', klok(b.besteldOp) + ' · ' + (b.besteldDoor || '')]);
    if (b.geleverdOp) v.push(['Geleverd', klok(b.geleverdOp) + ' · ' + (b.geleverdDoor || '')]);
    if (b.geweigerdOp) v.push(['Geweigerd', klok(b.geweigerdOp) + ' · ' + (b.geweigerdDoor || '')], ['Reden', b.weigerreden || '']);
    var dl = h('dl', { class: 'velden' }, h('dt', { text: 'Onderdeel' }), h('dd', { class: 'breed', text: b.onderdeel || '' }), h('dt', { text: 'Info' }), h('dd', { class: 'breed', text: b.info || '—' }));
    v.forEach(function (r) { dl.appendChild(h('dt', { text: r[0] })); dl.appendChild(h('dd', { text: r[1] })); });
    p.appendChild(h('h2', { text: 'Velden' })); p.appendChild(dl);
    p.appendChild(h('h2', { text: 'Herstelling' }));
    // Nummer en lijn uit de rij als de herstelling niet geladen is; openItem haalt ze dan op.
    p.appendChild(b.herstelling ? h('p', h('button', { type: 'button', class: 'doel', text: herTekst(b), onclick: function () { if (vrijLaten()) openItem(b.herstelling); } }))
      : h('p', { class: 'uitleg', text: 'Niet gekoppeld aan een herstelling.' }));
    var knoppen = L.bestelActies(b, gb).map(function (s) {
      return h('button', { type: 'button', class: 'knop ' + BKNOP[s][1], text: BKNOP[s][0], disabled: !!uit, title: uit || null, onclick: function () { formulier(s, b, formvak, q); } });
    });
    p.appendChild(h('h2', { text: 'Doen' }));
    p.appendChild(h('div', { class: 'acties' }, knoppen.length ? knoppen : h('span', { class: 'uitleg', text: L.isBestellingAfgesloten(b) ? 'Afgesloten: niets meer te doen.' : 'Alleen lezen: ' + gb.naam + ' heeft hier geen recht voor.' })));
    if (uit && knoppen.length) p.appendChild(h('p', { class: 'uitleg', text: uit }));
    beheerKnoppen(p, b, formvak, q, uit);
    p.appendChild(formvak);
    p.appendChild(h('h2', { text: 'Geschiedenis' }));
    p.appendChild(geschiedenis(b));
    return p;
  }

  /* ---------------- Detailpaneel ---------------- */
  // Foto's: eerst het voorbeeld (±240 px, enkele kB), de volledige foto pas bij een klik. Pas na 0,3 s ophalen en alleen als het
  // vak dan nog in beeld staat: snel door de lijst klikken stuurt zo geen reeks grote verzoeken. Eén verzoek per foto tegelijk.
  var FOTO_WACHT_MS = 300, fotoBezig = {};
  function haalBestand(k, velden) {
    if (fotoBezig[k]) return fotoBezig[k];
    fotoBezig[k] = verzoek('bestand', velden, 60000).then(function (r) {
      delete fotoBezig[k];
      var url = r.ok ? URL.createObjectURL(N.uitBase64(r.data, r.mime)) : null;
      // Tijdelijke fout: niet bewaren, zodat een volgende tekening het opnieuw probeert.
      if (r.ok || !/^(netwerk|antwoord|bezig|server|wacht|sessie)$/.test(r.error)) st.fotos[k] = url;
      // Een oud script kent 'mini' niet en stuurt meteen de volledige foto: die geldt dan ook als groot.
      if (r.ok && velden.mini && r.mini !== true) st.fotos[k.replace(/\|k$/, '|g')] = url;
      return url;
    });
    return fotoBezig[k];
  }
  function grootTekst(img, t) { var e = img.parentNode && img.parentNode.querySelector('.groot-tekst'); if (e) { e.textContent = t; e.hidden = !t; } }
  function laterAlsZichtbaar(el, f) { setTimeout(function () { if (el.isConnected) f(); }, FOTO_WACHT_MS); }
  function foto(it, soort, drive) {
    var k = it.id + '|' + soort + '|' + drive, kk = k + '|k', kg = k + '|g', fig = h('figure', { tabindex: 0 }, h('div', { class: 'leeg', text: 'foto laden…' }), h('figcaption', { text: (soort === 'resultaat' ? 'Resultaat' : soort === 'bestelfoto' ? 'Foto' : 'Foto ' + soort.slice(-1)) + ' · klik = volledig scherm' }));
    function open() {
      if (st.fotos[kg]) { groot(st.fotos[kg]); return; }
      var img = groot(st.fotos[kk], 'volledige foto laden…');
      haalBestand(kg, { doel: it.id, soort: soort }).then(function (url) {
        if (!img.isConnected) return;
        if (url) { img.src = url; grootTekst(img, ''); } else grootTekst(img, 'volledige foto niet geladen');
      });
    }
    function zet(url) {
      fig.replaceChild(url ? h('img', { src: url, alt: soort }) : h('div', { class: 'leeg', text: 'foto niet geladen' }), fig.firstChild);
      if (url) { fig.onclick = open; fig.onkeydown = function (e) { if (e.key === 'Enter') open(); }; }
    }
    var al = st.fotos[kg] !== undefined && st.fotos[kg] ? kg : kk;
    if (st.fotos[al] !== undefined) zet(st.fotos[al]);
    else laterAlsZichtbaar(fig, function () { haalBestand(kk, { doel: it.id, soort: soort, mini: true }).then(function (url) { if (fig.isConnected) zet(url); }); });
    return fig;
  }
  var SPRAAK = { wacht: 'nog niet omgezet', grens: 'nog niet omgezet (maandgrens)', mislukt: 'omzetten mislukt', klaar: 'omgezet' };
  /** De opname (afspelen via 'bestand', bewaard zoals de foto's), de toestand van de omzetting en de ruwe transcriptie. */
  function opname(x) {
    var tt = x.transcriptieToestand, uit = uitReden(), k = x.id + '|opname|' + x.spraak, knop = null, meld = h('div', { class: 'melding fout', role: 'alert', hidden: true });
    var speler = x.spraak ? h('span', { class: 'uitleg', text: 'opname laden…' }) : null;
    function zet(url) { var n = url ? h('audio', { controls: true, src: url }) : h('span', { class: 'uitleg', text: 'opname niet geladen' }); speler.parentNode.replaceChild(n, speler); speler = n; }
    if (tt === 'mislukt' && L.kanOmzetten(x, g()).ok) {
      knop = h('button', { type: 'button', class: 'knop', text: 'Opnieuw omzetten', disabled: !!uit, title: uit || null, onclick: function () {
        knop.disabled = true; knop.textContent = 'Bezig…'; meld.hidden = true;
        // Geen gebeurtenis maar een eigen online actie; het antwoord komt pas na één poging (spraakdienst en taalmodel).
        verzoek('omzetten', { doel: x.id }, 150000).then(function (r) {
          knop.disabled = false; knop.textContent = 'Opnieuw omzetten';
          if (!r.ok) { meld.textContent = 'Opnieuw omzetten geweigerd: ' + (r.detail || N.foutTekst(r.error)); meld.hidden = false; return; }
          delete st.gesch[x.id]; delete st.extra[x.id];   // sync ververst st.extra niet
          sync(false).then(function () {   // het bericht pas na de tekening van sync, anders is het al opgebruikt
            st.bericht = { id: x.id, tekst: 'Opnieuw omzetten: ' + (SPRAAK[r.transcriptieToestand] || 'verwerkt') + '.' };
            if (vind(x.id)) hertekenAlsVrij(); else openItem(x.id);
          });
        });
      } });
    }
    var vak = h('div', { class: 'opname' }, speler, SPRAAK[tt] && tt !== 'klaar' ? h('span', { class: 'lab' + (tt === 'mislukt' ? ' rood' : ''), text: SPRAAK[tt] }) : null, knop,
      x.transcriptie ? h('span', { class: 'breed', text: 'Transcriptie: "' + x.transcriptie + '"' }) : null, meld);
    if (!speler) return vak;
    if (st.fotos[k] !== undefined) zet(st.fotos[k]);
    else laterAlsZichtbaar(vak, function () { haalBestand(k, { doel: x.id, soort: 'opname' }).then(function (url) { if (speler.isConnected) zet(url); }); });
    return vak;
  }
  /** Tekst met elke [onduidelijk…] van het taalmodel als opvallend label (textContent, nooit HTML). */
  function onduidelijk(s) {
    var u = [], re = /\[onduidelijk[^\]]*\]/g, m, i = 0;
    s = s || '';
    while ((m = re.exec(s))) { u.push(s.slice(i, m.index), h('mark', { class: 'onduidelijk', text: m[0] })); i = re.lastIndex; }
    u.push(s.slice(i));
    return u.filter(function (t) { return t !== ''; });
  }
  function groot(url, tekst) {
    var img = h('img', { src: url, alt: 'foto' }), d = h('div', { class: 'groot-foto', role: 'dialog', 'aria-label': 'Foto groot', tabindex: 0 }, img, h('span', { class: 'groot-tekst', text: tekst || '', hidden: !tekst }));
    function weg() { d.remove(); document.removeEventListener('keydown', esc, true); }
    function esc(e) { if (e.key === 'Escape') { e.stopPropagation(); weg(); } }
    d.addEventListener('click', weg); document.addEventListener('keydown', esc, true);
    document.body.appendChild(d); d.focus();
    return img;
  }
  function velden(x) {
    var v = [[L.lijnenVan(x.lijn).length > 1 ? 'Lijnen' : 'Lijn', x.lijn || '—'], ['Machine', x.machine || '—'], ['Urgentie', x.urgentie], ['Blokkerend', x.blokkerend === true ? 'ja' : 'nee'],
      ['Toegewezen', x.toegewezen || '—'], ['Wacht op', L.wachtOp(x)], ['Aangemaakt', klok(x.aangemaaktOp) + ' · ' + (x.aangemaaktDoor || '')], ['In toestand', dagen(sinds(x)) + ' d']];
    if (x.gelanceerdOp) v.push(['Gelanceerd', klok(x.gelanceerdOp) + ' · ' + x.gelanceerdDoor]);
    if (x.einddatum) v.push([x.opvolgingVan ? 'Definitief tegen' : 'Einddatum', datum(x.einddatum)]);
    if (x.opvolgingVan) v.push(['Opvolging van', x.opvolgingVan]);
    if (x.afkeuringen) v.push(['Afgekeurd', x.afkeuringen + '× · ' + (x.afkeurreden || '')]);
    if (x.gemeldOp) {
      v.push(['Hersteld gemeld', klok(x.gemeldOp) + ' · ' + x.gemeldDoor], ['Uitgevoerd', datum(x.uitgevoerdOp) + ' · ' + (x.uitgevoerdDoor || '—')],
        ['Tijdelijk', x.tijdelijk === true ? 'ja' + (x.einddatum ? ', definitief tegen ' + datum(x.einddatum) : '') : 'nee']);
      if (x.nogTeDoen) v.push(['Nog te doen', x.nogTeDoen]);
      v.push(['Lijnvrijgave', x.vrijgaveNodig !== true ? 'n.v.t.' : x.vrijgegevenDoor ? 'gegeven · ' + klok(x.vrijgegevenOp) + ' · ' + x.vrijgegevenDoor : 'nodig, nog niet gegeven']);
      if (x.opmerking) v.push(['Opmerking', x.opmerking]);
    }
    if (x.gecontroleerdOp) v.push(['Gecontroleerd', klok(x.gecontroleerdOp) + ' · ' + x.gecontroleerdDoor]);
    if (x.opgevolgdDoor) v.push(['Opgevolgd door', x.opgevolgdDoor]);
    if (x.annuleerreden) v.push(['Annuleerreden', x.annuleerreden]);
    return v;
  }
  var KNOP = { gelanceerd: ['LANCEER', 'zwart'], hersteld_gemeld: ['Hersteld melden', 'groen'], vrijgegeven: ['Lijn vrijgeven', 'groen'], goedgekeurd: ['Goedkeuren', 'groen'],
    afgekeurd: ['Afkeuren', 'rood'], toegewezen: ['Toewijzen', ''], gewijzigd: ['Concept bewerken', ''], herzien: ['Herzien', ''], afdruk_opnieuw: ['Opnieuw afdrukken', ''],
    geannuleerd: ['Annuleren', 'rood'], verwijderd: ['Concept verwijderen', 'rood'] };
  function paneel(x, q) {
    var p = h('section', { class: 'paneel', 'aria-label': 'Detail ' + (x.nummer || 'concept') }), gb = g();
    function sluit() { var n = kopie(q); delete n.id; ga('herstellingen', n); }
    p.appendChild(h('div', { class: 'pkop' }, h('span', { class: 'nr', text: x.nummer || 'Concept' }),
      h('span', { class: 'labs' }, toestLab(x), x.blokkerend === true ? h('span', { class: 'lab zwart', text: 'BLOKKEREND' }) : null, urgLab(x)),
      h('button', { type: 'button', class: 'knop sluit', text: 'Sluiten (Esc)', onclick: function () { if (vrijLaten()) sluit(); } })));
    var be = berichtEl(x.id); if (be) p.appendChild(be);
    var fs = [['foto1', x.foto1], ['foto2', x.foto2], ['resultaat', x.fotoResultaat]].filter(function (f) { return f[1]; });
    p.appendChild(fs.length ? h('div', { class: 'fotos' }, fs.map(function (f) { return foto(x, f[0], f[1]); })) : h('p', { class: 'uitleg', text: 'Geen foto op de server.' }));
    if (x.transcriptie || x.spraak) p.appendChild(opname(x));
    var dl = h('dl', { class: 'velden' });
    velden(x).forEach(function (r) { dl.appendChild(h('dt', { text: r[0] })); dl.appendChild(h('dd', { text: r[1] })); });
    dl.appendChild(h('dt', { text: 'Beschrijving' })); dl.appendChild(h('dd', { class: 'breed' }, onduidelijk(x.beschrijving)));
    p.appendChild(h('h2', { text: 'Velden' })); p.appendChild(dl);

    // Handelingen volgen toestand en rechten (kan uit de regels); vier ogen en vrijgave tonen we grijs met de reden.
    var uit = uitReden(), formvak = h('div'), knoppen = [], waarom = [];
    Object.keys(KNOP).forEach(function (s) {
      var k = L.kan(s, x, gb);
      if (!k.ok && k.code !== 'vierogen' && k.code !== 'vrijgave') return;
      var reden = !k.ok ? k.reden : uit;
      if (!k.ok && waarom.indexOf(k.reden) < 0) waarom.push(k.reden);
      knoppen.push(h('button', { type: 'button', class: 'knop ' + KNOP[s][1], text: KNOP[s][0], disabled: !!reden, title: reden || null, onclick: function () { formulier(s, x, formvak, q); } }));
    });
    // + Bestelling bij Concept, Open en Hersteld gemeld: precies de toestanden die niet afgesloten zijn.
    if (!L.isAfgesloten(x) && L.kanBestelling('bestelling_aangevraagd', null, gb).ok)
      knoppen.push(h('button', { type: 'button', class: 'knop', text: '+ Bestelling', disabled: !!uit, title: uit || null, onclick: function () { formulier('bestelling_aangevraagd', null, formvak, q, x); } }));
    p.appendChild(h('h2', { text: 'Doen' }));
    p.appendChild(h('div', { class: 'acties' }, knoppen.length ? knoppen : h('span', { class: 'uitleg', text: L.isAfgesloten(x) ? 'Afgesloten: niets meer te doen.' : 'Alleen lezen: ' + gb.naam + ' heeft hier geen recht voor.' })));
    if (uit && knoppen.length) waarom.unshift(uit);
    if (waarom.length) p.appendChild(h('p', { class: 'uitleg', text: waarom.join(' · ') }));
    beheerKnoppen(p, x, formvak, q, uit);
    p.appendChild(formvak);

    var bs = gekoppeld(x.id);
    if (bs.length) {
      p.appendChild(h('h2', { text: 'Bestellingen' }));
      p.appendChild(h('div', { class: 'bladen' }, bs.map(function (b) {
        return h('div', bestLab(b), h('button', { type: 'button', class: 'doel', text: b.onderdeel || '(zonder onderdeel)', onclick: function () { if (vrijLaten()) openB(b.id); } }),
          b.toestand === B.GEWEIGERD ? h('span', { class: 'geweigerd', text: b.weigerreden || '' }) : null);
      })));
    }

    if (x.nummer) {
      p.appendChild(h('h2', { text: 'Bladversies' }));
      var vs = verzoeken(x), bl = h('div', { class: 'bladen' });
      for (var v = 1; v <= (x.bladversie || 1); v++) {
        var vv = vs.filter(function (r) { return r.bladversie === v && r.toestand !== 'vervangen'; }).pop();
        bl.appendChild(h('div', h('b', { text: 'Blad ' + v }), v < x.bladversie ? h('span', { class: 'lab', text: 'vervallen' }) :
          !vv ? h('span', { class: 'lab', text: 'geen afdrukverzoek geladen' }) :
          vv.toestand === 'mislukt' ? h('span', { class: 'lab rood', text: 'mislukt' + (vv.fout ? ': ' + vv.fout : '') + ' (' + (vv.pogingen || 0) + ' pogingen)' }) :
          vv.toestand === 'geprint' ? h('span', { class: 'lab groen', text: 'geprint ' + klok(vv.geprintOp) }) : h('span', { class: 'lab' + (wachtLang(vv) ? ' oranje' : ''), text: vv.toestand + ' sinds ' + klok(vv.aangevraagdOp) })));
      }
      p.appendChild(bl);
    }
    p.appendChild(h('h2', { text: 'Geschiedenis' }));
    p.appendChild(geschiedenis(x));
    return p;
  }
  function beheerKnoppen(p, x, formvak, q, uit) {
    if (beheerOk()) p.appendChild(h('div', { class: 'acties bh' }, h('span', { class: 'uitleg', text: 'Beheer:' }),
      [['BEWERKEN', 'beheer_bewerkt'], ['VERWIJDEREN', 'beheer_verwijderd']].map(function (a) { return h('button', { type: 'button', class: 'knop', text: a[0], disabled: !!uit, title: uit || null, onclick: function () { formulier(a[1], x, formvak, q); } }); })));
  }
  /** Log.Inhoud leesbaar: oud → nieuw per veld, tijden als datum en uur, ja/nee. In toestand sinds volgt uit de toestand en valt weg. */
  var SOORT = {};
  ['Concepten', 'Herstellingen', 'Bestellingen'].forEach(function (t) { L.KOLOMMEN[t].forEach(function (k) { SOORT[k[1]] = k[2]; }); });
  function waardeTekst(k, v) { return leeg(v) ? '–' : SOORT[k] === 'tijd' && typeof v === 'number' ? klok(v) : v === true ? 'ja' : v === false ? 'nee' : SOORT[k] === 'datum' ? datum(v) : String(v); }
  function leesbaar(s) {
    var o; try { o = typeof s === 'string' ? JSON.parse(s || '{}') : s; } catch (e) { return String(s); }
    if (!o || typeof o !== 'object') return String(o == null ? '' : o);
    return Object.keys(o).filter(function (k) { return k !== 'inToestandSinds'; }).map(function (k) {
      var v = o[k];
      // velden van een voorstel: { Naam: { oud, nieuw } }, dus per veld oud → nieuw.
      return v && typeof v === 'object' && 'nieuw' in v ? k + ': ' + waardeTekst(k, v.oud) + ' → ' + waardeTekst(k, v.nieuw) : k === 'velden' && v && typeof v === 'object' ? leesbaar(v) : k + ': ' + (typeof v === 'object' ? JSON.stringify(v) : v);
    }).filter(Boolean).join(' · ');
  }
  function geschiedenis(x) {
    var vak = h('div');
    function vul(r) {
      vak.textContent = '';
      if (r.ok && r.log && r.log.length) {
        vak.appendChild(h('ul', { class: 'tijd' }, r.log.map(function (e) {
          var res = String(e.resultaat || ''), inh = leesbaar(e.inhoud);
          return h('li', h('time', { text: klok(e.tsServer || e.tsToestel) }), e.soort + ' door ' + e.gebruiker + (res && res !== 'verwerkt' ? ' · ' + res : '') + (inh && res === 'verwerkt' ? ' · ' + inh : ''));
        })));
        return;
      }
      // Zonder log: de tijdlijn uit de kolommen van de rij zelf, zoals de app offline.
      vak.appendChild(h('p', { class: 'uitleg', text: r.ok ? 'Geen rijen in Log; uit de velden:' : 'Volledige geschiedenis niet geladen (' + r.fout + '); uit de velden:' }));
      var t = [[x.aangemaaktOp, 'Aangemaakt door ' + x.aangemaaktDoor], [x.gelanceerdOp, 'Gelanceerd door ' + x.gelanceerdDoor], [x.gemeldOp, 'Hersteld gemeld door ' + x.gemeldDoor],
        [x.vrijgegevenOp, 'Lijn vrijgegeven door ' + x.vrijgegevenDoor], [x.gecontroleerdOp, 'Gecontroleerd door ' + x.gecontroleerdDoor], [x.inToestandSinds, 'Sindsdien: ' + x.toestand],
        [x.aangevraagdOp, 'Aangevraagd door ' + x.aangevraagdDoor], [x.besteldOp, 'Besteld door ' + x.besteldDoor], [x.geweigerdOp, 'Geweigerd door ' + x.geweigerdDoor + ' · ' + x.weigerreden],
        [x.geleverdOp, 'Geleverd door ' + x.geleverdDoor]]
        .filter(function (a) { return a[0] > 0; }).sort(function (a, b) { return a[0] - b[0]; });
      vak.appendChild(h('ul', { class: 'tijd' }, t.map(function (a) { return h('li', h('time', { text: klok(a[0]) }), a[1]); })));
    }
    if (st.gesch[x.id]) vul(st.gesch[x.id]);
    else {
      vak.appendChild(h('p', { class: 'uitleg', text: 'Geschiedenis laden…' }));
      verzoek('geschiedenis', { doel: x.id }).then(function (r) {
        var u = r.ok ? r : { ok: false, fout: N.foutTekst(r.error) };
        if (r.ok) st.gesch[x.id] = r;
        vul(u);
      });
    }
    return vak;
  }

  /* ---------------- Formulieren in het paneel ---------------- */
  function veld(naam, invoer) { return h('div', h('label', { for: invoer.id, text: naam }), invoer); }
  function keuze(id, opties, waarde, attrs) {
    var a = kopie(attrs || {}); a.id = id;
    return h('select', a, opties.map(function (o) { o = Array.isArray(o) ? o : [o, o]; return h('option', { value: o[0], text: o[1], selected: o[0] === waarde }); }));
  }
  function lijnOpties(huidig) { return uniek(lijnNamen().concat(L.lijnenVan(huidig))); }
  /** Lijnen aanvinken (0.6.0, LVH 16-12-2026): één of meer lijnen voor één herstelling. "Overige" staat alleen.
      Het element heeft een .value zoals een select: de lijnen als tekst ("L1, L2"), in de volgorde van Lijnen. */
  function lijnVinken(id, huidig) {
    var namen = lijnOpties(huidig), gekozen = L.lijnenVan(huidig);
    var vakjes = namen.map(function (l) {
      return h('label', { class: 'keuze vink' }, h('input', { type: 'checkbox', value: l, checked: gekozen.indexOf(l) >= 0, onchange: function () {
        var dit = this;
        if (dit.checked) vakjes.forEach(function (v) { var i = v.querySelector('input'); if (i !== dit && (l === L.OVERIGE || i.value === L.OVERIGE)) i.checked = false; });
      } }), l);
    });
    var el = h('div', { id: id, class: 'lijnvinken', role: 'group', 'aria-label': 'Lijn of lijnen' }, vakjes);
    Object.defineProperty(el, 'value', { get: function () {
      return L.lijnTekst(vakjes.map(function (v) { return v.querySelector('input'); }).filter(function (i) { return i.checked; }).map(function (i) { return i.value; }), namen);
    } });
    return el;
  }
  /** Geldt x voor een lijn van deze zone? Met meerdere lijnen: voor minstens één. */
  function inZone(x, zone) { return L.lijnenVan(x.lijn).some(function (l) { return zoneVan(l) === zone; }); }
  function techOpties(huidig) { return [['', '— niemand —']].concat(uniek(techs().concat(huidig ? [huidig] : []))); }
  /** Lokaal nakijken met dezelfde regels als het script: geen verbruikt ID voor een fout die we al zien. */
  function vooraf(x, soort, data, doel) {
    var ev = { id: 'vooraf', ts: Date.now(), soort: soort, doel: doel, data: data }, r;
    if (soort.indexOf('bestelling_') === 0) {
      var hh = vind(data.herstelling || (x && x.herstelling));
      r = L.verwerkBestelling(vindB(doel), ev, g(), { nu: Date.now(), herstelling: hh ? { nummer: hh.nummer || '', lijn: hh.lijn || '' } : null });
    } else r = L.verwerk(x, ev, g(), { nu: Date.now(), lijnen: lijnNamen(), techniekers: techs(), nummer: 'H-0000-0000' });
    return r.ok ? null : r.reden;
  }
  /** her: de herstelling of het concept bij + Bestelling vanuit haar paneel (x is dan null). */
  function formulier(soort, x, vak, q, her) {
    vak.textContent = '';
    var f = h('form', { class: 'formulier', novalidate: true }), meld = h('div', { class: 'melding', hidden: true });
    var $f = function (s) { return f.querySelector(s); };
    var waarde = function (s) { var e = $f(s); return e ? e.value : ''; };
    var reden = function (tekst) { return veld(tekst, h('textarea', { id: 'fr', maxlength: 500 })); };
    var kn = KNOP[soort] || BKNOP[soort] || [], bouw = [], maak, knop = kn[0], klasse = kn[1] || '';
    var isB = soort.indexOf('bestelling_') === 0 || isBestelling(x), doel = x ? x.id : N.nieuwId();
    function inhoud(velden) {   // alleen wat wijzigde
      var d = {};
      velden.forEach(function (k) {
        var e = $f('#f-' + k); if (!e) return;
        var v = k === 'blokkerend' ? e.value === 'ja' : e.value;
        if (k === 'lijn' ? v !== L.lijnTekst(x.lijn, lijnOpties(x.lijn)) : v !== (k === 'blokkerend' ? x.blokkerend === true : (x[k] || ''))) d[k] = v;
      });
      return d;
    }
    function inhoudVelden(metBlok, metEind) {
      var blokNu = x.blokkerend === true;
      var urg = keuze('f-urgentie', URG, x.urgentie, { disabled: blokNu, title: blokNu ? 'Blokkerend: altijd Dringend' : null });
      return h('div', { class: 'rooster' },
        h('div', h('span', { class: 'lbl', text: 'Lijn (meerdere kan)' }), lijnVinken('f-lijn', x.lijn)), veld('Machine/onderdeel', h('input', { type: 'text', id: 'f-machine', maxlength: 80, value: x.machine || '' })),
        veld('Urgentie', urg),
        metBlok ? veld('Blokkerend', keuze('f-blokkerend', [['nee', 'Niet blokkerend'], ['ja', 'Blokkerend: lijn staat stil']], blokNu ? 'ja' : 'nee',
          { onchange: function () { urg.disabled = this.value === 'ja'; if (this.value === 'ja') urg.value = 'Dringend'; } })) : h('div'),
        metEind ? veld('Einddatum (opvolging)', h('input', { type: 'date', id: 'f-einddatum', value: x.einddatum || '' })) : null,
        h('div', { class: 'breed' }, veld('Beschrijving', h('textarea', { id: 'f-beschrijving', text: x.beschrijving || '' }))));
    }
    var nr = x ? x.nummer || 'dit concept' : '';
    switch (soort) {
      case 'bestelling_aangevraagd':
        bouw.push(her ? h('p', h('b', { text: 'Voor ' + [her.nummer || 'concept', her.lijn].filter(Boolean).join(' · ') })) :
          veld('Herstelling (optioneel)', keuze('f-herstelling', [['', '— geen —']].concat(lopend().map(function (y) { return [y.id, [y.nummer || 'concept', y.lijn, y.machine].filter(Boolean).join(' · ')]; })), '')),
          veld('Onderdeel (verplicht)', h('input', { type: 'text', id: 'f-onderdeel', maxlength: L.MAX.onderdeel })),
          veld('Info: waar te bestellen, artikelnummer, aantal…', h('textarea', { id: 'f-info' })),
          g().gedeeld ? veld('Initialen', h('input', { type: 'text', id: 'f-ini', maxlength: L.MAX.initialen })) : null,
          h('p', { class: 'uitleg', text: 'Een foto voeg je toe vanaf de smartphone.' }));
        maak = function () {
          var d = { onderdeel: waarde('#f-onderdeel'), info: waarde('#f-info'), herstelling: her ? her.id : waarde('#f-herstelling') };
          if (g().gedeeld) d.initialen = waarde('#f-ini');
          return d;
        };
        knop = 'Bewaren'; klasse = 'zwart';
        break;
      case 'bestelling_gewijzigd':
        bouw.push(veld('Onderdeel', h('input', { type: 'text', id: 'f-onderdeel', maxlength: L.MAX.onderdeel, value: x.onderdeel || '' })),
          veld('Info', h('textarea', { id: 'f-info', text: x.info || '' })));
        maak = function () { var d = inhoud(['onderdeel', 'info']); return Object.keys(d).length ? d : 'Er is niets gewijzigd.'; };
        knop = 'Bewaren';
        break;
      case 'bestelling_besteld': case 'bestelling_geleverd':
        bouw.push(h('p', { text: kn[0] + ': "' + (x.onderdeel || '') + '"? De toestand wordt ' + (soort === 'bestelling_besteld' ? B.BESTELD : B.GELEVERD) + '.' }));
        maak = function () { return {}; };
        break;
      case 'bestelling_geweigerd':
        bouw.push(reden('Weigeren: reden (verplicht), bv. te duur, leverancier kan niet leveren, per vergissing'));
        maak = function () { return { reden: waarde('#fr') }; };
        break;
      case 'gelanceerd':
        bouw.push(h('p', { text: 'Lanceren: het concept krijgt een nummer en het blad gaat naar de printer.' }), veld('Toegewezen aan', keuze('f-toegewezen', techOpties(x.toegewezen), x.toegewezen || '')));
        maak = function () { return inhoud(['toegewezen']); };
        break;
      case 'toegewezen':
        bouw.push(veld('Toegewezen aan', keuze('f-toegewezen', techOpties(x.toegewezen), x.toegewezen || '')));
        maak = function () { return { toegewezen: waarde('#f-toegewezen') }; };
        break;
      case 'gewijzigd':
        bouw.push(inhoudVelden(true, x.soort === 'opvolging'));
        if (x.naTeLezen) bouw.push(h('p', h('span', { class: 'lab oranje', text: 'Na te lezen' }), ' ', onduidelijk(x.naTeLezen)));
        if (/\[onduidelijk/.test(x.beschrijving || '')) bouw.push(h('p', { class: 'uitleg' }, h('mark', { class: 'onduidelijk', text: '[onduidelijk]' }), ' in de beschrijving: beluister de opname en vul het aan.'));
        if (x.opgeschoond) bouw.push(h('div', { class: 'ruw' }, h('span', { class: 'uitleg' }, 'Opgeschoond uit de opname: "', onduidelijk(x.opgeschoond), '"'),
          h('button', { type: 'button', class: 'knop', text: 'overnemen', title: 'De opgeschoonde tekst in de beschrijving zetten', onclick: function () { $f('#f-beschrijving').value = x.opgeschoond; } })));
        maak = function () { var d = inhoud(['lijn', 'machine', 'urgentie', 'blokkerend', 'beschrijving', 'einddatum']); return Object.keys(d).length ? d : 'Er is niets gewijzigd.'; };
        knop = 'Bewaren';
        break;
      case 'herzien':
        bouw.push(reden('Herzien: reden (verplicht)'), inhoudVelden(false, !!x.opvolgingVan),
          h('p', { class: 'uitleg', text: 'Herzien wijzigt alleen lijn, machine, urgentie, beschrijving' + (x.opvolgingVan ? ' en einddatum' : '') + (x.blokkerend === true ? '; blokkerend blijft Dringend' : '') + '. Blad v' + ((x.bladversie || 1) + 1) + ' wordt gedrukt; blad ' + (x.bladversie || 1) + ' vervalt.' }));
        maak = function () { var d = inhoud(['lijn', 'machine', 'urgentie', 'beschrijving', 'einddatum']); d.reden = waarde('#fr'); return d; };
        break;
      case 'geannuleerd':
        bouw.push(reden('Annuleren: reden (verplicht)'));
        maak = function () { return { reden: waarde('#fr') }; };
        break;
      case 'afgekeurd':
        bouw.push(reden('Afkeuren: reden (verplicht)'), veld('Beschrijving (aanpasbaar, komt op blad v' + ((x.bladversie || 1) + 1) + ')', h('textarea', { id: 'f-beschrijving', text: x.beschrijving || '' })));
        maak = function () { var d = inhoud(['beschrijving']); d.reden = waarde('#fr'); return d; };
        break;
      case 'hersteld_gemeld': {
        var tijd = h('div', { class: 'rooster breed', hidden: true }, veld('Einddatum definitief (na vandaag)', h('input', { type: 'date', id: 'f-eind', min: L.datumBrussel(Date.now() + DAG) })), veld('Nog te doen', h('input', { type: 'text', id: 'f-nog' })));
        bouw.push(h('div', { class: 'rooster' },
          veld('Uitgevoerd door (initialen)', h('input', { type: 'text', id: 'f-ini', maxlength: 40, value: (g().initialen || g().naam || '') })),
          veld('Datum van uitvoering', h('input', { type: 'date', id: 'f-datum', value: vandaag(), max: vandaag(), min: x.gelanceerdOp ? L.datumBrussel(x.gelanceerdOp) : null })),
          h('fieldset', { class: 'breed' }, h('legend', { text: 'Tijdelijk?' }), h('label', { class: 'keuze' }, h('input', { type: 'checkbox', id: 'f-tijdelijk', onchange: function () { tijd.hidden = !this.checked; } }), 'ja, tijdelijk hersteld')),
          tijd,
          h('fieldset', { class: 'breed' }, h('legend', { text: x.blokkerend === true ? 'Lijnvrijgave nodig? (blokkerend: ja voorgeselecteerd)' : 'Lijnvrijgave nodig? (bewust kiezen)' }),
            h('label', { class: 'keuze' }, h('input', { type: 'radio', name: 'fv', value: 'ja', checked: x.blokkerend === true }), L.lijnenVan(x.lijn).length > 1 ? 'ja, de lijnen moeten vrijgegeven worden' : 'ja, de lijn moet vrijgegeven worden'), h('label', { class: 'keuze' }, h('input', { type: 'radio', name: 'fv', value: 'nvt' }), 'n.v.t.')),
          h('div', { class: 'breed' }, veld('Opmerking (optioneel)', h('textarea', { id: 'f-opm' }))),
          h('p', { class: 'uitleg breed', text: 'Een resultaatfoto voeg je toe vanaf de smartphone.' })));
        maak = function () {
          var fv = $f('input[name="fv"]:checked'), t = $f('#f-tijdelijk').checked, d = { initialen: waarde('#f-ini'), uitgevoerdOp: waarde('#f-datum'), tijdelijk: t, vrijgaveNodig: fv ? fv.value === 'ja' : null, opmerking: waarde('#f-opm') };
          if (t) { d.einddatum = waarde('#f-eind'); d.nogTeDoen = waarde('#f-nog'); }
          return d;
        };
        break;
      }
      case 'goedgekeurd':
        bouw.push(h('p', { text: 'Goedkeuren voor ' + nr + '? ' + (x.tijdelijk === true ? 'De melding is tijdelijk: er komt in dezelfde stap een opvolgconcept.' : 'Toestand wordt Goedgekeurd.') }));
        maak = function () { return {}; };
        break;
      case 'vrijgegeven': case 'afdruk_opnieuw': case 'verwijderd':
        bouw.push(h('p', { text: KNOP[soort][0] + ' voor ' + nr + '?' + (soort === 'afdruk_opnieuw' ? ' Blad v' + (x.bladversie || 1) + ' wordt opnieuw gedrukt.' : soort === 'verwijderd' ? ' Het concept verdwijnt; de foto\'s blijven in Drive.' : '') }));
        maak = function () { return {}; };
        break;
      case 'beheer_bewerkt':
        maak = beheerForm(x, bouw);
        knop = 'Bewaren'; klasse = 'zwart';
        break;
      case 'beheer_verwijderd':
        bouw.push(h('div', { class: 'melding waarsch', text: 'Verwijdert de rij' + (isB ? '' : ' en de niet-gedrukte afdrukverzoeken') + '. Wat anderen in Log schreven, blijft. Niet in Log, wel in het beheerlog.' }),
          h('label', { class: 'keuze' }, h('input', { type: 'checkbox', id: 'f-bestanden' }), 'Ook de bestanden in Drive naar de prullenbak (30 dagen terug te halen)'));
        maak = function () { return { bestanden: $f('#f-bestanden').checked }; };
        knop = 'VERWIJDEREN'; klasse = 'rood';
        break;
    }
    var verstuur = h('button', { type: 'submit', class: 'knop ' + klasse, text: knop });
    bouw.forEach(function (b) { if (b) f.appendChild(b); });
    f.appendChild(meld);
    // Een nieuwe bestelling vanuit de tab heeft een eigen paneel: Terug sluit dat.
    f.appendChild(h('div', { class: 'rij' }, verstuur, h('button', { type: 'button', class: 'knop', text: 'Terug', onclick: function () { if (!x && !her) sluitNieuw(q); else vak.textContent = ''; } })));
    var los = verzender({ knop: verstuur, meld: meld, vak: f,
      maak: function () {
        var d = maak();
        if (typeof d === 'string') return d;
        if (soort.indexOf('beheer_') !== 0) { var fout = vooraf(x, soort, d, doel); if (fout) return fout; }
        return { soort: soort, doel: doel, data: d };
      },
      klaar: function (u) {
        delete st.gesch[doel];
        var weg = soort === 'verwijderd' || soort === 'beheer_verwijderd';
        delete st.extra[doel];   // weg, of een oud item: opnieuw ophalen bij het openen
        var t = soort === 'gelanceerd' && u.nummer ? 'Gelanceerd als ' + u.nummer + '.' : soort === 'bestelling_aangevraagd' ? 'Bestelling aangevraagd.' : (kn[0] || (soort === 'beheer_bewerkt' ? 'Bewerken' : 'Verwijderen')) + ': verwerkt.';
        if (her) { st.bericht = { id: her.id, tekst: t }; teken(); return; }   // + Bestelling vanuit een herstelling: haar paneel blijft open
        st.bericht = { id: weg ? '-' : doel, tekst: t };
        var tab = isB ? 'bestellingen' : 'herstellingen';
        if (weg) { var n = kopie(q); delete n.id; ga(tab, n); }
        else if (isB) { if (q.nieuw || !vindB(doel)) openB(doel); else teken(); }
        else if (vind(doel)) teken(); else openItem(doel);
      } });
    f.addEventListener('submit', function (e) { e.preventDefault(); los(); });
    vak.appendChild(f);
    var eerste = f.querySelector('textarea, input, select'); if (eerste) eerste.focus();
    f.scrollIntoView({ block: 'nearest' });
  }

  /* Beheer: elk veld vrij (deel 20). 'oud' wordt hier vastgelegd, bij het openen van het formulier. */
  var LANG = ['beschrijving', 'transcriptie', 'naTeLezen', 'opgeschoond', 'nogTeDoen', 'opmerking', 'annuleerreden', 'afkeurreden', 'info', 'weigerreden'];
  /** Een invoer per soort uit KOLOMMEN; lees() → { veranderd, nieuw } of { fout }. */
  function invoer(k, soort, v, id, tab) {
    var el, begin, TT = tab === 'Bestellingen' ? B : T;
    if (soort === 'jn') el = keuze(id, [['', '—'], ['ja', 'ja'], ['nee', 'nee']], v === true ? 'ja' : v === false ? 'nee' : '');
    else if (k === 'toestand') el = keuze(id, Object.keys(TT).map(function (t) { return TT[t]; }), v);
    else if (k === 'urgentie') el = keuze(id, [['', '—']].concat(URG), v || '');
    else if (k === 'lijn') el = lijnVinken(id, v || '');
    else if (k === 'toegewezen') el = keuze(id, techOpties(v), v || '');
    else if (soort === 'tijd') el = h('input', { type: 'datetime-local', id: id, value: lokaal(v) });
    else if (soort === 'datum') el = h('input', { type: 'date', id: id, value: v || '' });
    else if (soort === 'getal') el = h('input', { type: 'number', id: id, step: 'any', value: leeg(v) ? '' : String(v) });
    else if (LANG.indexOf(k) >= 0) el = h('textarea', { id: id, text: leeg(v) ? '' : String(v) });
    else el = h('input', { type: 'text', id: id, value: leeg(v) ? '' : String(v) });
    begin = el.value;
    return { el: el, lees: function () {
      var s = el.value;
      if (s === begin) return { veranderd: false };
      if (s === '') return { veranderd: true, nieuw: '' };
      if (soort === 'jn') return { veranderd: true, nieuw: s === 'ja' };
      if (soort === 'tijd') { var ms = vanLokaal(s); return isNaN(ms) ? { fout: k + ': geen geldig tijdstip' } : { veranderd: true, nieuw: ms }; }
      if (soort === 'getal') return isFinite(Number(s)) ? { veranderd: true, nieuw: Number(s) } : { fout: k + ': geen getal' };
      return { veranderd: true, nieuw: s };
    } };
  }
  function beheerForm(x, bouw) {
    var tab = isBestelling(x) ? 'Bestellingen' : x.toestand === T.CONCEPT && !x.nummer && !x.gelanceerdOp ? 'Concepten' : 'Herstellingen';
    var oud = JSON.parse(JSON.stringify(x));   // vastgelegd bij het openen
    var kols = L.KOLOMMEN[tab].filter(function (c) { return NIET_BEWERKBAAR.indexOf(c[1]) < 0; });
    if (tab === 'Concepten') kols = [['Toestand', 'toestand', 'tekst']].concat(kols);
    var inv = kols.map(function (c) { var i = invoer(c[1], c[2], oud[c[1]], 'b-' + c[1], tab); i.k = c[1]; i.naam = c[0]; return i; });
    var nb = tab === 'Herstellingen' ? keuze('b-nieuwblad', [['ja', 'Ja (standaard): nieuw blad met HERZIEN'], ['nee', 'Nee: papier en app verschillen']], 'ja') : null;
    bouw.push(h('div', { class: 'melding waarsch', text: 'Beheer: elk veld is vrij bewerkbaar, zonder de gewone regels en gevolgen. Niet in Log, wel in het beheerlog. Tabblad ' + tab + '.' }),
      h('div', { class: 'rooster' }, inv.map(function (i) { return h('div', { class: LANG.indexOf(i.k) >= 0 ? 'breed' : null }, h('label', { for: i.el.id, text: i.naam }), i.el); })),
      nb ? h('div', { style: 'margin-top:10px' }, veld('Verandert er een veld op het blad terwijl de herstelling Open of Hersteld gemeld is: nieuw blad drukken?', nb)) : null);
    return function () {
      var v = {}, n = 0;
      for (var j = 0; j < inv.length; j++) {
        var r = inv[j].lees();
        if (r.fout) return r.fout;
        if (!r.veranderd) continue;
        v[inv[j].k] = { oud: leeg(oud[inv[j].k]) ? '' : oud[inv[j].k], nieuw: r.nieuw }; n++;
      }
      if (!n) return 'Er is niets gewijzigd.';
      return { velden: v, nieuwBlad: nb ? nb.value === 'ja' : false };
    };
  }
  /** Wie in een formulier al iets typte, krijgt eerst de vraag of dat weg mag. */
  function vrijLaten() {
    var vuil = Array.prototype.some.call(document.querySelectorAll('.formulier textarea, .formulier input[type="text"]'), function (e) { return e.value.trim() && e.value !== e.defaultValue; })
      // Keuzelijsten (J/N en keuze bij Aanpassen en goedkeuren): alleen die met een beginwaarde (vsInvoer zet ze).
      || Array.prototype.some.call(document.querySelectorAll('.formulier select'), function (e) { return e.dataset.begin !== undefined && e.value !== e.dataset.begin; });
    return !vuil || confirm('Wat je in het formulier typte, gaat verloren. Toch verder?');
  }

  /* ======================= Productdata en Voorstellen (module B, SPEC 18 punt 4 en 5) ======================= */
  var V = L.V, NETFOUT = /^(netwerk|antwoord|bezig|server|wacht)$/;
  /** De leesactie productdata (buiten sync): één keer per bezoek, opnieuw na ↻, na een beoordeling of als het getal Te beoordelen verandert. */
  function laadPd(nu) {
    verzoek('productdata', { vernieuw: nu === true }, 90000).then(function (r) {
      if (!r.ok) st.pd = { fout: r.error === 'instelling' ? 'module B is nog niet ingesteld: de scripteigenschap ' + (r.detail || '') + ' ontbreekt' : N.foutTekst(r.error) + (r.detail ? ' (' + r.detail + ')' : '') };
      else {
        var rijen = Z.prepare(r.producten || []), per = {};
        rijen.forEach(function (p) { per[L.normKey(p.sleutel)] = p; });
        // alle: ook de inactieve velden (een voorstel kan er nog een hebben); velden: de kolommen en het formulier.
        st.pd = { alle: r.velden || [], velden: (r.velden || []).filter(function (v) { return v.actief; }), rijen: rijen, per: per, voorstellen: r.voorstellen || [], van: r.productenVan };
      }
      if (/^(productdata|voorstellen)$/.test(route().tab)) hertekenAlsVrij(true);
    });
  }
  /** true als st.pd klaar is; anders staat er "laden" of de fout in werk. */
  function pdKlaar(werk) {
    if (!st.pd || st.pd.oud) { st.pd = { laden: true }; laadPd(); }
    if (st.pd.laden) { werk.appendChild(h('p', { class: 'laden', text: 'Productdata laden…' })); return false; }
    if (st.pd.fout) {
      werk.appendChild(h('div', { class: 'pagina' }, h('div', { class: 'melding fout', role: 'alert', text: 'Productdata niet geladen: ' + st.pd.fout + '.' }),
        h('button', { type: 'button', class: 'knop', text: 'Opnieuw laden', onclick: function () { st.pd = null; teken(); } })));
      return false;
    }
    return true;
  }
  /** Een waarde zoals de app ze toont: aantal 0 = "Nee", 2 = "Ja, 2"; een getal met een komma. Een cel met de hand ingevuld ("ja") blijft zoals ze is. */
  function pdTekst(v, w) {
    if (leeg(w)) return '';
    if (typeof w !== 'number') return String(w);
    return v && v.type === 'aantal' ? (w === 0 ? 'Nee' : 'Ja, ' + w) : String(w).replace('.', ',');
  }
  function productVan(sleutel) { return st.pd.per[L.normKey(sleutel)] || null; }
  function productNaam(v) { var p = productVan(v.sleutel); return p ? p.klant + ' · ' + p.product : v.sleutel; }

  SCHERM.productdata = function (werk, q) {
    if (!pdKlaar(werk)) return;
    var pd = st.pd, sk = q.sort != null && q.sort !== '' ? Number(q.sort) : -1, op = q.op === 'op', zk = Z.classify(q.zoek);
    var lijst = zk.kind === 'text' ? Z.search(pd.rijen, q.zoek).text : pd.rijen.slice().sort(Z.compareRows);
    if (q.klant) lijst = lijst.filter(function (r) { return Z.fold(r.klant) === Z.fold(q.klant); });
    lijst = Z.metLijn(lijst, q.lijn);   // Lijn (beslist door LVH 10-12-2026)
    var lijnKeuzes = Z.lijnOpties(pd.rijen, lijnNamen());
    if (q.lijn && !lijnKeuzes.some(function (l) { return Z.fold(l) === Z.fold(q.lijn); })) lijnKeuzes.push(q.lijn);
    var KOL = [['Klant', function (r) { return Z.fold(r.klant); }], ['Product', function (r) { return Z.fold(r.product); }],
      ['Lijn', function (r) { return r.lijnen.length ? Z.fold(Z.lijnTekst(r)) : null; }], ['Actief', function (r) { return r.actief ? 0 : 1; }]]
      .concat(pd.velden.map(function (v) { return [v.naam + (v.eenheid ? ' (' + v.eenheid + ')' : ''), function (r) { var w = r.waarden[v.naam]; return leeg(w) ? null : typeof w === 'number' ? w : Z.fold(w); }]; }));
    if (sk >= 0 && KOL[sk]) lijst.sort(function (a, b) {
      var x = KOL[sk][1](a), y = KOL[sk][1](b);
      if (x === null || y === null) return ((x === null) - (y === null)) || Z.compareRows(a, b);   // leeg altijd onderaan
      if (typeof x !== typeof y) { x = String(x); y = String(y); }   // "ja" met de hand in een getalkolom
      return (x < y ? -1 : x > y ? 1 : 0) * (op ? 1 : -1) || Z.compareRows(a, b);
    });
    function zet(k, v) { ga('productdata', met(q, k, v)); }
    var filters = h('aside', { class: 'filters', 'aria-label': 'Filters' },
      h('label', { for: 'flt-klant', text: 'Klant' }),
      keuze('flt-klant', [['', 'Alle klanten']].concat(Z.groupByKlant(pd.rijen).map(function (gr) { return gr.klant; })), q.klant || '', { onchange: function () { zet('klant', this.value); } }),
      h('label', { for: 'flt-lijn', text: 'Lijn' }),
      keuze('flt-lijn', [['', 'Alle lijnen']].concat(lijnKeuzes), q.lijn || '', { onchange: function () { zet('lijn', this.value); } }),
      h('button', { type: 'button', class: 'knop', onclick: function () { ga('productdata'); }, text: 'Filters wissen' }),
      // Leest Producten opnieuw (het script doet dat hoogstens één keer per minuut); anders elke 10 minuten vanzelf.
      h('button', { type: 'button', class: 'knop', style: 'margin-top:8px', text: 'Nu vernieuwen uit Producten', onclick: function () { if (!vrijLaten()) return; st.pd = { laden: true }; laadPd(true); teken(); } }),
      h('p', { class: 'uitleg', text: 'Klik op een product om een voorstel in te dienen. Wie het recht Reviewen heeft, keurt het goed in Voorstellen (ook zijn eigen voorstel).' + (pd.van ? ' Productlijst van ' + klok(pd.van) + '.' : '') }));
    var zoekveld = h('input', { type: 'search', id: 'zoek', placeholder: 'Zoek op klant of product', value: q.zoek || '', 'aria-label': 'Zoeken',
      onkeydown: function (e) { if (e.key === 'Enter') zet('zoek', this.value.trim()); } });
    var thead = h('tr');
    KOL.forEach(function (k, i) {
      // Eerste klik oplopend (A–Z, klein naar groot), tweede aflopend.
      var th = h('th', { scope: 'col', class: i < 2 ? 'vast' + i : null }, h('button', { type: 'button', text: k[0], onclick: function () { var n = met(q, 'sort', i); n.op = sk === i && op ? '' : 'op'; ga('productdata', n); } }));
      if (sk === i) th.setAttribute('aria-sort', op ? 'ascending' : 'descending');
      thead.appendChild(th);
    });
    function merk(t) { return Z.highlight(t, zk.terms).map(function (s) { return s.m ? h('mark', { text: s.t }) : s.t; }); }
    var tbody = h('tbody');
    var gekozen = q.p ? productVan(q.p) : null;
    lijst.forEach(function (r) {
      var aan = !!gekozen && L.normKey(gekozen.sleutel) === L.normKey(r.sleutel);
      tbody.appendChild(h('tr', { class: r.actief ? null : 'inactief', 'aria-selected': aan ? 'true' : 'false', onclick: function () { if (vrijLaten()) ga('productdata', met(q, 'p', r.sleutel)); } },
        h('td', { class: 'vast0', title: r.klant }, merk(r.klant)), h('td', { class: 'vast1', title: r.product }, h('b', merk(r.product))),
        h('td', { text: Z.lijnTekst(r) }),
        h('td', !r.inProducten ? h('span', { class: 'lab oranje', text: 'niet meer in Producten' }) : r.actief ? 'Ja' : h('span', { class: 'lab', text: 'niet actief' })),
        pd.velden.map(function (v) {
          var w = r.waarden[v.naam], t = pdTekst(v, w);
          return h('td', { class: typeof w === 'number' ? 'num' : /tekst/.test(v.type) ? 'lang' : null, title: t || null, text: t });
        })));
    });
    var vak = h('section', { class: 'tabelvak' },
      h('div', { class: 'zoek' }, zoekveld, h('button', { type: 'button', class: 'knop', text: 'Zoek', onclick: function () { zet('zoek', zoekveld.value.trim()); } }),
        h('span', { class: 'n', text: lijst.length + ' van ' + pd.rijen.length })),
      h('div', { class: 'scroll' }, h('table', { class: 'lijst pd', 'aria-label': 'Productdata' }, h('thead', thead), tbody),
        lijst.length ? null : h('p', { class: 'grens', text: 'Niets gevonden. Wis de zoekterm of kies een andere klant of lijn.' })));
    werk.appendChild(h('div', { class: 'her pdh' + (q.p ? ' open' : '') }, filters, vak, q.p ? productPaneel(gekozen, q) : null));
    var sel = tbody.querySelector('[aria-selected="true"]'); if (sel) sel.scrollIntoView({ block: 'nearest' });
  };
  /** Rechts in Productdata: alle actieve velden met de waarde van nu en een invoer per veld; VOORSTEL INDIENEN stuurt
      'voorstel_ingediend' via sync, zoals de app (zelfde regels, Log en vier ogen: goedkeuren gebeurt in Voorstellen). */
  function productPaneel(p, q) {
    var gb = g(), sluit = h('button', { type: 'button', class: 'knop sluit', text: 'Sluiten', onclick: function () { if (vrijLaten()) { var n = kopie(q); delete n.p; ga('productdata', n); } } });
    if (!p) return h('section', { class: 'paneel' }, h('div', { class: 'pkop' }, h('span', { class: 'nr', text: q.p }), sluit),
      h('div', { class: 'melding fout', role: 'alert', text: 'Dit product staat niet (meer) in de productlijst.' }));
    var nu = p.waarden || {}, per = {}, inv = {};
    st.pd.alle.forEach(function (f) { per[f.naam] = f; });
    var open = st.pd.voorstellen.filter(function (v) { return v.toestand === V.OPEN && L.normKey(v.sleutel) === L.normKey(p.sleutel); });
    var k = L.kanVoorstel('voorstel_ingediend', null, gb);
    var tb = h('tbody');
    st.pd.velden.forEach(function (f, i) {
      var cel = k.ok ? (inv[f.naam] = vsInvoer(f, nu[f.naam], 'pv-' + i)) : '';
      tb.appendChild(h('tr', h('th', { scope: 'row', text: f.naam }), h('td', { text: f.eenheid || '' }), h('td', { text: pdTekst(f, nu[f.naam]) || '–' }), k.ok ? h('td', cel) : null));
    });
    var tabel = h('table', { class: 'lijst compact vstab', 'aria-label': 'Velden van ' + p.product },
      h('thead', h('tr', ['Veld', 'Eenheid', 'Nu'].concat(k.ok ? ['Nieuw'] : []).map(function (t) { return h('th', { scope: 'col', style: 'padding:8px', text: t }); }))), tb);
    var sec = h('section', { class: 'paneel', 'aria-label': 'Product ' + p.klant + ' · ' + p.product },
      h('div', { class: 'pkop' }, h('span', { class: 'nr', text: p.klant + ' · ' + p.product }),
        h('span', { class: 'labs' }, p.actief ? null : h('span', { class: 'lab', text: 'niet actief' }), p.inProducten === false ? h('span', { class: 'lab oranje', text: 'niet meer in Producten' }) : null,
          open.length ? h('span', { class: 'lab oranje', text: open.length === 1 ? '1 open voorstel' : open.length + ' open voorstellen' }) : null), sluit),
      berichtEl('pd:' + L.normKey(p.sleutel)));
    if (open.length) sec.appendChild(h('p', { class: 'uitleg', text: 'Open voorstel(len) van ' + open.map(function (v) { return v.indiener; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(', ') + '. ' +
      (L.heeftRecht(gb, 'Reviewen') ? 'Beoordeel ze in de tab Voorstellen.' : 'Een reviewer beoordeelt ze.') }));
    if (!k.ok) { sec.appendChild(tabel); sec.appendChild(h('p', { class: 'uitleg', text: k.reden })); return sec; }
    var f = h('form', { class: 'formulier', novalidate: true }), meld = h('div', { class: 'melding', hidden: true });
    var knop = h('button', { type: 'submit', class: 'knop zwart', text: 'Voorstel indienen' });
    f.appendChild(h('p', { class: 'uitleg', text: 'Pas in de kolom Nieuw alleen aan wat moet veranderen. Leegmaken = onbekend. Het voorstel gaat naar Voorstellen; daar keurt een reviewer het goed (dat mag ook de indiener zelf).' }));
    f.appendChild(tabel);
    // Beheer: meteen toepassen, zonder voorstel en zonder tweede persoon; de reden komt in Log.
    var redenEl = beheerOk() ? h('textarea', { id: 'pd-reden', maxlength: 500, placeholder: 'verplicht bij Direct wijzigen' }) : null;
    var direct = beheerOk() ? h('button', { type: 'button', class: 'knop rood', text: 'Direct wijzigen (Beheer)' }) : null;
    if (redenEl) f.appendChild(veld('Reden (Beheer, voor Direct wijzigen)', redenEl));
    f.appendChild(meld);
    f.appendChild(h('div', { class: 'rij' }, knop, direct));
    if (direct) direct.addEventListener('click', function () {
      var m = maak();
      function toon(t, soort) { meld.hidden = !t; meld.className = 'melding ' + (soort || 'fout'); meld.setAttribute('role', 'alert'); meld.textContent = t || ''; }
      if (typeof m === 'string') { toon(m); return; }
      var reden = redenEl.value.trim();
      if (!reden) { toon('Geef de reden van de directe wijziging.'); redenEl.focus(); return; }
      toon(''); direct.disabled = true; direct.textContent = 'Bezig…';
      verzoek('product_wijzigen', { sleutel: p.sleutel, velden: m.data.velden, reden: reden }).then(function (r) {
        direct.disabled = false; direct.textContent = 'Direct wijzigen (Beheer)';
        if (r.ok) {
          st.bericht = { id: 'pd:' + L.normKey(p.sleutel), tekst: r.dubbel ? 'Stond al zo: niets gewijzigd.' : 'Gewijzigd in Producten (en Technische data). De reden staat in Log.' };
          Array.prototype.forEach.call(f.querySelectorAll('input, textarea, select'), function (e) { e.dataset.begin = e.value; e.defaultValue = e.value; });
          st.pd = null; teken(); return;
        }
        if (r.error === 'sessie') return;
        if (NETFOUT.test(r.error)) { toon(N.foutTekst(r.error).replace(/: nieuwe poging volgt$/, '') + '. Opnieuw proberen kan.', 'waarsch'); return; }
        if (r.error === 'conflict') { toon((r.detail || 'Intussen gewijzigd.') + ' ' + (r.conflicten || []).map(function (c) { return c.veld + ': nu ' + (pdTekst(per[c.veld], c.nu) || '(leeg)'); }).join('; ') + '. Kies "Nu vernieuwen uit Producten" en probeer opnieuw.'); return; }
        toon('Geweigerd: ' + (r.detail || N.foutTekst(r.error)));
      });
    });
    function maak() {
      var w = {}, oud = {}, n = 0;
      for (var naam in inv) {
        var el = inv[naam];
        if (el.value === el.dataset.begin) continue;
        var x = L.veldWaarde(per[naam], el.value);
        if (!x.ok) return L.veldFout(per[naam]);
        if (L.zelfdeWaarde(x.waarde, nu[naam])) continue;
        w[naam] = x.waarde; oud[naam] = leeg(nu[naam]) ? '' : nu[naam]; n++;
      }
      if (!n) return 'Je wijzigde niets.';
      return { soort: 'voorstel_ingediend', doel: N.nieuwId(), data: { sleutel: p.sleutel, velden: L.voorstelInzending(w, oud, st.pd.alle).velden } };
    }
    var verstuur = verzender({ knop: knop, meld: meld, vak: f, maak: maak, klaar: function () {
      st.bericht = { id: 'pd:' + L.normKey(p.sleutel), tekst: 'Voorstel ingediend. Het staat nu in Voorstellen en wacht op goedkeuring.' };
      Array.prototype.forEach.call(f.querySelectorAll('input, textarea, select'), function (e) { e.dataset.begin = e.value; e.defaultValue = e.value; });   // niet als "niet bewaard" tellen
      st.pd = null; sync(true); teken();
    } });
    f.addEventListener('submit', function (e) { e.preventDefault(); verstuur(); });
    sec.appendChild(f);
    return sec;
  }

  SCHERM.voorstellen = function (werk, q) {
    if (!pdKlaar(werk)) return;
    var gb = g(), open = st.pd.voorstellen.filter(function (v) { return v.toestand === V.OPEN; }).sort(function (a, b) { return (a.tijdstip || 0) - (b.tijdstip || 0); });
    var gekozen = q.id ? open.filter(function (v) { return v.id === q.id; })[0] || null : null;
    function kies(id) { if (!vrijLaten()) return; history.replaceState(null, '', adres('voorstellen', met(q, 'id', id))); teken(); }
    var tbody = h('tbody');
    open.forEach(function (v) {
      var eigen = L.isEigenVoorstel(v, gb);
      tbody.appendChild(h('tr', { 'aria-selected': gekozen === v ? 'true' : 'false', onclick: function () { kies(v.id); } },
        h('td', { class: 'besch', title: productNaam(v) }, h('div', { class: 'k2' }, h('b', { text: productNaam(v) }))),
        h('td', v.indiener, eigen ? h('div', { class: 'uitleg', text: 'door jou ingediend' }) : null), h('td', { text: klok(v.tijdstip) }),
        h('td', { class: 'num', text: v.versie }), h('td', { class: 'num', text: Object.keys(v.velden || {}).length })));
    });
    var links = h('section', { class: 'tabelvak' },
      h('div', { class: 'zoek' }, h('h2', { text: 'Open voorstellen' }), h('span', { class: 'n', text: open.length + ' open' })),
      berichtEl(gekozen ? null : '-'),
      q.id && !gekozen ? h('div', { class: 'melding fout', role: 'alert', text: 'Dit voorstel is niet (meer) open.' }) : null,
      h('div', { class: 'scroll' }, h('table', { class: 'lijst', 'aria-label': 'Open voorstellen' },
        h('thead', h('tr', ['Product', 'Indiener', 'Ingediend op', 'Versie', 'Velden'].map(function (k) { return h('th', { scope: 'col', style: 'padding:8px', text: k }); }))), tbody),
        open.length ? null : h('p', { class: 'grens', text: 'Geen open voorstellen.' })));
    werk.appendChild(h('div', { class: 'vs' }, links, gekozen ? voorstelPaneel(gekozen, q, '') :
      h('section', { class: 'paneel' }, h('p', { class: 'uitleg', style: 'margin-top:16px', text: 'Kies links een voorstel.' }))));
    var r = tbody.querySelector('[aria-selected="true"]'); if (r) r.scrollIntoView({ block: 'nearest' });
  };
  /** Rechts: Veld · Eenheid · Groep · Nu · Voorstel. modus: '' | 'goedkeuren' | 'afkeuren' | 'aanpassen' (dan is de kolom Voorstel bewerkbaar). */
  function voorstelPaneel(v, q, modus) {
    var gb = g(), p = productVan(v.sleutel), nu = p ? p.waarden : {}, alle = q.alle === '1', uit = uitReden(), per = {}, inv = {}, sec;
    st.pd.alle.forEach(function (f) { per[f.naam] = f; });
    var k = L.kanBeoordelen(v, gb), eigen = L.isEigenVoorstel(v, gb);
    // Conflicten vooraf, met dezelfde regels als het script (het script beslist bij het versturen).
    var cf = {};
    (L.beoordeel(v, { besluit: 'goedgekeurd', versie: v.versie }, gb, { nu: Date.now(), velden: st.pd.alle, huidig: nu, dashboard: true }).conflicten || []).forEach(function (c) { cf[c.veld] = c; });
    function opnieuw(m) { var n = voorstelPaneel(v, q, m); sec.parentNode.replaceChild(n, sec); var e = n.querySelector('.formulier textarea, .formulier input, .formulier select'); if (e) e.focus(); }
    // De velden in de volgorde van Velden; een veld dat niet meer in Velden staat, achteraan.
    var namen = st.pd.alle.map(function (f) { return f.naam; }).filter(function (n) { return n in v.velden || (alle && per[n].actief); })
      .concat(Object.keys(v.velden).filter(function (n) { return !per[n]; }));
    var tb = h('tbody');
    namen.forEach(function (n) {
      var f = per[n] || { naam: n, type: 'tekst' }, x = v.velden[n], c = cf[n], cel;
      if (x && modus === 'aanpassen' && per[n]) cel = (inv[n] = vsInvoer(f, x.nieuw, 'a-' + Object.keys(inv).length));
      else cel = x ? h('b', { text: pdTekst(f, x.nieuw) || '(leegmaken)' }) : '';
      tb.appendChild(h('tr', { class: c ? 'conflict' : x ? 'gewijzigd' : null },
        h('th', { scope: 'row', text: n }), h('td', { text: f.eenheid || '' }), h('td', { text: f.groep || '' }),
        h('td', pdTekst(f, nu[n]) || '–', c ? h('div', { class: 'klein', text: 'Conflict: de indiener zag ' + (pdTekst(f, c.oud) || '(leeg)') + '.' }) : null),
        h('td', cel)));
    });
    var tabel = h('table', { class: 'lijst compact vstab', 'aria-label': 'Velden van het voorstel' },
      h('thead', h('tr', ['Veld', 'Eenheid', 'Groep', 'Nu', modus === 'aanpassen' ? 'Voorstel (aanpasbaar)' : 'Voorstel'].map(function (t) { return h('th', { scope: 'col', style: 'padding:8px', text: t }); }))), tb);
    var nC = Object.keys(cf).length;
    sec = h('section', { class: 'paneel', 'aria-label': 'Voorstel ' + productNaam(v) },
      h('div', { class: 'pkop' }, h('span', { class: 'nr', text: productNaam(v) }),
        h('span', { class: 'labs' }, h('span', { class: 'lab', text: 'versie ' + v.versie }), nC ? h('span', { class: 'lab rood', text: nC === 1 ? '1 conflict' : nC + ' conflicten' }) : null,
          p && !p.inProducten ? h('span', { class: 'lab oranje', text: 'niet meer in Producten' }) : null),
        h('button', { type: 'button', class: 'knop sluit', text: 'Sluiten', onclick: function () { if (vrijLaten()) { var n = kopie(q); delete n.id; ga('voorstellen', n); } } })),
      berichtEl(v.id),
      h('dl', { class: 'velden' }, h('dt', { text: 'Indiener' }), h('dd', { text: v.indiener + (eigen ? ' (door jou ingediend)' : '') }),
        h('dt', { text: 'Ingediend op' }), h('dd', { text: klok(v.tijdstip) + (v.versie > 1 ? ' (versie ' + v.versie + ')' : '') }),
        h('dt', { text: 'Sleutel' }), h('dd', { class: 'breed', text: v.sleutel }),
        p ? null : h('dd', { class: 'breed', text: 'Dit product staat niet in de productlijst en nog niet in Technische data.' })),
      h('div', { class: 'acties bh' }, h('h2', { text: alle ? 'Alle velden' : 'Gewijzigde velden', style: 'margin:0' }),
        h('button', { type: 'button', class: 'knop' + (alle ? ' aan' : ''), 'aria-pressed': alle, text: 'alle velden', onclick: function () { if (vrijLaten()) ga('voorstellen', met(q, 'alle', alle ? '' : '1')); } })));
    if (nC) sec.appendChild(h('div', { class: 'melding fout', role: 'alert', text: 'Intussen gewijzigd in Technische data: ' + Object.keys(cf).join(', ') + '. Goedkeuren zoals voorgesteld wordt geweigerd. Afkeuren kan; Aanpassen en goedkeuren ook, als je dat veld op de waarde van nu zet.' }));
    if (!modus || modus === 'afkeuren' || modus === 'goedkeuren') sec.appendChild(tabel);

    if (!k.ok) { sec.appendChild(h('p', { class: 'uitleg', text: k.reden })); return sec; }
    if (!modus) {
      sec.appendChild(h('div', { class: 'acties' }, [['Goedkeuren', 'groen', 'goedkeuren'], ['Afkeuren', 'rood', 'afkeuren'], ['Aanpassen en goedkeuren', '', 'aanpassen']].map(function (a) {
        return h('button', { type: 'button', class: 'knop ' + a[1], text: a[0], disabled: !!uit, title: uit || null, onclick: function () { opnieuw(a[2]); } });
      })));
      if (uit) sec.appendChild(h('p', { class: 'uitleg', text: uit }));
      return sec;
    }
    // Het formulier: online, zonder wachtrij (een conflict moet meteen zichtbaar zijn).
    var f = h('form', { class: 'formulier', novalidate: true }), meld = h('div', { class: 'melding', hidden: true });
    var tekst = { goedkeuren: 'Goedkeuren', afkeuren: 'Afkeuren', aanpassen: 'Aanpassen en goedkeuren' }[modus];
    var knop = h('button', { type: 'submit', class: 'knop ' + (modus === 'afkeuren' ? 'rood' : modus === 'goedkeuren' ? 'groen' : 'zwart'), text: tekst });
    if (modus === 'aanpassen') f.appendChild(h('p', { class: 'uitleg', text: 'Pas de waarden in de kolom Voorstel aan. Alleen de velden uit het voorstel; wat je aanpast, komt in Technische data en in Aanpassingen reviewer.' }));
    if (modus === 'aanpassen') f.appendChild(tabel);
    if (modus === 'goedkeuren') f.appendChild(h('p', { text: 'Goedkeuren: ' + Object.keys(v.velden).length + ' veld(en) gaan naar Technische data, met ' + gb.naam + ' als Laatst gewijzigd door.' }));
    if (modus === 'afkeuren') f.appendChild(veld('Afkeuren: reden (verplicht)', h('textarea', { id: 'fr', maxlength: 500 })));
    f.appendChild(meld);
    f.appendChild(h('div', { class: 'rij' }, knop, h('button', { type: 'button', class: 'knop', text: 'Terug', onclick: function () { if (vrijLaten()) opnieuw(''); } })));
    function toon(t, soort) { meld.hidden = !t; meld.className = 'melding ' + (soort || 'fout'); meld.setAttribute('role', 'alert'); meld.textContent = t || ''; }
    function maak() {
      if (modus === 'goedkeuren') return { besluit: 'goedgekeurd' };
      if (modus === 'afkeuren') { var rd = f.querySelector('#fr').value.trim(); return rd ? { besluit: 'afgekeurd', reden: rd } : 'Geef de reden van de afkeuring.'; }
      var a = {}, n = 0;
      for (var naam in inv) {
        var el = inv[naam];
        if (el.value === el.dataset.begin) continue;
        var w = L.veldWaarde(per[naam], el.value);
        if (!w.ok) return L.veldFout(per[naam]);
        a[naam] = w.waarde; n++;   // de opgeslagen vorm: '8,5' gaat als 8.5
      }
      return n ? { besluit: 'aangepast', aanpassingen: a } : 'Je paste niets aan: kies dan Goedkeuren.';
    }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var b = maak();
      if (typeof b === 'string') { toon(b); return; }
      b.id = v.id; b.versie = v.versie;   // het getal uit het geladen voorstel: het script vergelijkt strikt
      toon(''); knop.disabled = true; knop.textContent = 'Bezig…';
      verzoek('beoordelen', b).then(function (r) {
        knop.disabled = false; knop.textContent = tekst;
        if (r.ok) {
          st.bericht = { id: '-', tekst: productNaam(v) + ': ' + r.voorstel.toestand + (r.dubbel ? ' (was al verwerkt)' : '') + '.' };
          st.pd = null; ga('voorstellen', q.alle ? { alle: q.alle } : {}); sync(true);
          return;
        }
        if (r.error === 'sessie') return;   // verzoek meldt af
        if (NETFOUT.test(r.error)) { toon(N.foutTekst(r.error).replace(/: nieuwe poging volgt$/, '') + (r.detail ? ' (' + r.detail + ')' : '') + '. Opnieuw proberen kan: dezelfde beoordeling wordt herkend.', 'waarsch'); return; }
        // Verouderde versie, conflict, al beoordeeld: de gegevens opnieuw laden, de melding bij dit voorstel (of in de lijst).
        if (/^(versie|conflict|toestand|onbekend)$/.test(r.error)) { st.bericht = { id: r.error === 'versie' || r.error === 'conflict' ? v.id : '-', tekst: r.detail || N.foutTekst(r.error), fout: true }; st.pd = null; teken(); return; }
        toon('Geweigerd: ' + (r.detail || N.foutTekst(r.error)));
      });
    });
    sec.appendChild(f);
    return sec;
  }
  /** Een invoer voor Aanpassen en goedkeuren, per veldtype. Een getal met een komma: leesGetal leest '8.5' niet en '0.125' als 125. */
  function vsInvoer(f, w, id) {
    var s = leeg(w) ? '' : typeof w === 'number' ? String(w).replace('.', ',') : String(w), el;
    if (f.type === 'J/N' || f.type === 'keuze') {
      var opties = f.type === 'J/N' ? ['Ja', 'Nee'] : (f.toegelaten || []).slice();
      if (s && opties.indexOf(s) < 0) opties.push(s);
      el = keuze(id, [['', '(leeg)']].concat(opties), s, { 'aria-label': f.naam });
    } else if (f.type === 'lange tekst') el = h('textarea', { id: id, 'aria-label': f.naam, text: s });
    else el = h('input', { type: 'text', id: id, 'aria-label': f.naam, value: s, inputmode: f.type === 'getal' || f.type === 'aantal' ? 'decimal' : null });
    el.dataset.begin = el.value;
    return el;
  }

  /* ======================= Cijfers ======================= */
  var tip = $('#tip'), SVG = 'http://www.w3.org/2000/svg';
  function toonTip(e, tekst) { tip.textContent = tekst; tip.hidden = false; tip.style.left = (e.clientX + 14) + 'px'; tip.style.top = (e.clientY + 12) + 'px'; }
  function verbergTip() { tip.hidden = true; }
  function s(tag, at, tekst) { var el = document.createElementNS(SVG, tag); for (var k in at) el.setAttribute(k, at[k]); if (tekst != null) el.textContent = tekst; return el; }
  function tabelVan(kop, rijen) {
    return h('details', h('summary', { text: 'Tabel met de getallen' }), h('table', h('thead', h('tr', kop.map(function (k) { return h('th', { text: k }); }))),
      h('tbody', rijen.map(function (r) { return h('tr', r.map(function (c) { return h('td', { text: c }); })); }))));
  }
  /** Liggende gestapelde balken: rijen [{naam, delen:[n...], extra, q}], één kleur per deel. */
  function liggend(rijen, kleuren, namen, opts) {
    var W = opts.W || 640, rh = 24, gap = 8, links = 92, rechts = opts.rechts || 70;
    var max = Math.max.apply(null, rijen.map(function (r) { return r.delen.reduce(function (a, b) { return a + b; }, 0); }).concat([1]));
    var H = rijen.length * (rh + gap) + 24, sv = s('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.titel }), schaal = (W - links - rechts) / max;
    for (var t = 0; t <= max; t += Math.max(1, Math.ceil(max / 5))) {
      var xx = links + t * schaal;
      sv.appendChild(s('line', { x1: xx, x2: xx, y1: 0, y2: H - 20, stroke: '#ececea' }));
      sv.appendChild(s('text', { x: xx, y: H - 6, 'text-anchor': 'middle' }, t));
    }
    rijen.forEach(function (r, i) {
      var y = i * (rh + gap), x = links, hit = s('rect', { x: 0, y: y - 2, width: W, height: rh + 4, class: 'hit' });
      sv.appendChild(hit);
      sv.appendChild(s('text', { x: links - 8, y: y + rh / 2 + 4, 'text-anchor': 'end', class: 'naam' }, r.naam));
      r.delen.forEach(function (n, j) {
        if (!n) return;
        var w = n * schaal, last = r.delen.slice(j + 1).every(function (v) { return !v; });
        sv.appendChild(s('path', { d: last ? 'M' + x + ' ' + y + 'h' + Math.max(0, w - 4) + 'a4 4 0 0 1 4 4v' + (rh - 8) + 'a4 4 0 0 1 -4 4h-' + Math.max(0, w - 4) + 'z' : 'M' + x + ' ' + y + 'h' + w + 'v' + rh + 'h-' + w + 'z', fill: kleuren[j], stroke: '#fff', 'stroke-width': 2 }));
        x += w;
      });
      var tot = r.delen.reduce(function (a, b) { return a + b; }, 0);
      sv.appendChild(s('text', { x: x + 6, y: y + rh / 2 + 4, class: 'naam' }, (r.tekst != null ? r.tekst : komma(tot)) + (r.extra ? ' · ' + r.extra : '')));
      hit.addEventListener('mousemove', function (e) { toonTip(e, r.naam + ': ' + r.delen.map(function (n, j) { return namen[j] + ' ' + komma(n); }).join(' · ') + (r.extra ? ' · ' + r.extra : '')); });
      hit.addEventListener('mouseleave', verbergTip);
      if (r.q) hit.addEventListener('click', function () { verbergTip(); ga('herstellingen', r.q); });
    });
    return sv;
  }
  /** Lijnen per week: reeksen [{naam, kleur, waarden}], één as. */
  function lijnen2(weken, reeksen, opts) {
    var W = 640, H = 220, l = 36, r = 110, b = 26, t = 10;
    var max = Math.ceil(Math.max.apply(null, reeksen.map(function (x) { return Math.max.apply(null, x.waarden); }).concat([1])) / 5) * 5;
    var sv = s('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.titel });
    function X(i) { return l + i * (W - l - r) / (weken.length - 1); } function Y(v) { return t + (H - t - b) * (1 - v / max); }
    for (var v = 0; v <= max; v += max / 5) { sv.appendChild(s('line', { x1: l, x2: W - r, y1: Y(v), y2: Y(v), stroke: '#ececea' })); sv.appendChild(s('text', { x: l - 6, y: Y(v) + 4, 'text-anchor': 'end' }, Math.round(v))); }
    weken.forEach(function (w, i) { if (i % Math.ceil(weken.length / 7) === 0 || i === weken.length - 1) sv.appendChild(s('text', { x: X(i), y: H - 6, 'text-anchor': 'middle' }, w)); });
    reeksen.forEach(function (x) {
      sv.appendChild(s('path', { d: x.waarden.map(function (v, i) { return (i ? 'L' : 'M') + X(i) + ' ' + Y(v); }).join(''), fill: 'none', stroke: x.kleur, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
      var lv = x.waarden[x.waarden.length - 1];
      sv.appendChild(s('circle', { cx: X(x.waarden.length - 1), cy: Y(lv), r: 4, fill: x.kleur, stroke: '#fff', 'stroke-width': 2 }));
      sv.appendChild(s('text', { x: X(x.waarden.length - 1) + 8, y: Y(lv) + 4, class: 'naam' }, x.naam + ' ' + lv));
    });
    var kruis = s('line', { y1: t, y2: H - b, stroke: '#000', 'stroke-width': 1, visibility: 'hidden' }); sv.appendChild(kruis);
    var vlak = s('rect', { x: l, y: t, width: W - l - r, height: H - t - b, fill: 'transparent' }); sv.appendChild(vlak);
    vlak.addEventListener('mousemove', function (e) {
      var bb = sv.getBoundingClientRect(), px = (e.clientX - bb.left) * W / bb.width, i = Math.max(0, Math.min(weken.length - 1, Math.round((px - l) / ((W - l - r) / (weken.length - 1)))));
      kruis.setAttribute('x1', X(i)); kruis.setAttribute('x2', X(i)); kruis.setAttribute('visibility', 'visible');
      toonTip(e, 'week ' + weken[i] + ': ' + reeksen.map(function (x) { return x.naam + ' ' + x.waarden[i]; }).join(' · '));
    });
    vlak.addEventListener('mouseleave', function () { kruis.setAttribute('visibility', 'hidden'); verbergTip(); });
    if (opts.q) { vlak.style.cursor = 'pointer'; vlak.addEventListener('click', function () { verbergTip(); ga('herstellingen', opts.q); }); }
    return sv;
  }
  function legende(paren) { return h('div', { class: 'legende' }, paren.map(function (p) { return h('span', h('span', { class: 'staal', style: 'background:' + p[1] }), p[0]); })); }
  var MAANDEN = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  SCHERM.cijfers = function (werk, q) {
    var per = /^(4|13|52)$/.test(q.periode) ? q.periode : '13', perZone = q.per === 'zone', zn = zones();
    function zet(k, v) { var n = met(q, k, v); if (k === 'lijn' && v) delete n.zone; if (k === 'zone' && v) delete n.lijn; ga('cijfers', n); }
    function filt(o) { if (q.lijn) o.lijn = q.lijn; if (q.zone) o.zone = q.zone; return o; }
    var sleutel = per + ':' + (q.lijn || '') + ':' + (q.zone || ''), c = st.cijfers[sleutel];
    if (!c) {
      st.cijfers[sleutel] = c = { laden: true };
      verzoek('cijfers', { periode: per, lijn: q.lijn || '', zone: q.zone || '' }).then(function (r) {
        st.cijfers[sleutel] = r.ok ? { cijfers: r.cijfers } : { fout: N.foutTekst(r.error) + (r.detail ? ' (' + r.detail + ')' : '') };
        if (route().tab === 'cijfers') teken();
      });
    }
    var balkje = h('div', { class: 'cijbalk' },
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Periode' }, [['4', '4 weken'], ['13', '13 weken'], ['52', '1 jaar']].map(function (p) { return h('button', { type: 'button', 'aria-pressed': per === p[0], text: p[1], onclick: function () { zet('periode', p[0]); } }); })),
      keuze('c-lijn', [['', 'Alle lijnen']].concat(lijnNamen()), q.lijn || '', { 'aria-label': 'Lijn', onchange: function () { zet('lijn', this.value); } }),
      zn.length ? keuze('c-zone', [['', 'Alle zones']].concat(zn), q.zone || '', { 'aria-label': 'Zone', onchange: function () { zet('zone', this.value); } }) : null,
      h('span', { class: 'uitleg', text: 'Elke grafiek is klikbaar en opent Herstellingen met die filter. Tellingen per week komen uit de leesactie cijfers (10 min bewaard).' }));
    var lop = lopend().filter(function (x) { return (!q.lijn || L.heeftLijn(x, q.lijn)) && (!q.zone || inZone(x, q.zone)); });
    var URGK = ['--u-dringend', '--u-gewoon', '--u-nice'].map(function (v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); });
    function wacht(sectie) { sectie.appendChild(h('p', { class: c.fout ? 'fout' : 'uitleg', text: c.fout ? 'Cijfers niet geladen: ' + c.fout : 'Cijfers laden…' })); return sectie; }
    // 1. Niet afgesloten per lijn of zone (uit wat het dashboard al heeft)
    var groepen = perZone ? zn.concat(['zonder zone']) : uniek(lijnNamen().concat([].concat.apply([], lop.map(function (x) { var a = L.lijnenVan(x.lijn); return a.length ? a : ['–']; }))));
    var rijen = groepen.map(function (gr) {
      // Meerdere lijnen: de herstelling telt op elke lijn (en in elke zone) één keer mee.
      var van = lop.filter(function (x) {
        var a = L.lijnenVan(x.lijn);
        if (!perZone) return gr === '–' ? !a.length : a.indexOf(gr) >= 0;
        var z = a.map(function (l) { return zoneVan(l) || 'zonder zone'; }); if (!z.length) z = ['zonder zone'];
        return z.indexOf(gr) >= 0;
      });
      var b = van.filter(function (x) { return x.blokkerend === true; }).length;
      return { naam: gr, delen: URG.map(function (u) { return van.filter(function (x) { return x.urgentie === u; }).length; }), extra: b ? b + ' blokk.' : '', q: perZone ? (gr === 'zonder zone' ? null : { zone: gr }) : { lijn: gr === '–' ? '' : gr } };
    }).filter(function (r) { return r.delen.some(Boolean); });
    var g1 = h('section', { class: 'gr' }, h('h3', { text: 'Niet afgesloten per ' + (perZone ? 'zone' : 'lijn') }),
      h('div', { class: 'sub' }, 'Nu, niet afgesloten', zn.length ? [' · ', h('button', { type: 'button', class: 'doel', text: perZone ? 'per lijn' : 'per zone', onclick: function () { zet('per', perZone ? '' : 'zone'); } })] : null),
      legende(URG.map(function (u, i) { return [u, URGK[i]]; })),
      rijen.length ? liggend(rijen, URGK, URG, { titel: 'Niet afgesloten per ' + (perZone ? 'zone' : 'lijn') }) : h('p', { class: 'uitleg', text: 'Niets lopend.' }),
      tabelVan([perZone ? 'Zone' : 'Lijn'].concat(URG, ['Blokkerend']), rijen.map(function (r) { return [r.naam].concat(r.delen, [r.extra || '0']); })));
    // 2. Dringend tegenover niet dringend
    // Zelfde telling als de weekreeks van het script: alleen gelanceerde, geen concepten.
    var gel = lop.filter(function (x) { return x.toestand !== 'Concept'; }), drNu = gel.filter(function (x) { return x.urgentie === 'Dringend'; }).length;
    var g2 = h('section', { class: 'gr' }, h('h3', { text: 'Dringend tegenover niet dringend' }), h('div', { class: 'sub', text: 'Gelanceerd en niet afgesloten nu (zonder concepten), en het verloop aan het eind van elke week' }),
      h('div', { class: 'groot' }, h('div', h('b', { text: drNu }), h('span', { text: 'Dringend, niet afgesloten' })), h('div', h('b', { text: gel.length - drNu }), h('span', { text: 'Gewoon en Nice-to-have, niet afgesloten' }))));
    // 3. Per technieker
    var T3 = uniek(techs().concat(lop.map(function (x) { return x.toegewezen; })));
    var perT = T3.map(function (t) { return { naam: t, delen: [lop.filter(function (x) { return x.toestand === T.OPEN && x.toegewezen === t; }).length], q: filt({ toestand: 'open', toegewezen: t }) }; });
    perT.push({ naam: 'niet toeg.', delen: [lop.filter(function (x) { return x.toestand === T.OPEN && !x.toegewezen; }).length], q: filt({ toestand: 'open', toegewezen: 'niemand' }) });
    var g3 = h('section', { class: 'gr' }, h('h3', { text: 'Per technieker' }), h('div', { class: 'sub', text: 'Open per toegewezen technieker (nu) · uitgevoerd in de periode, op de initialen van "Uitgevoerd door"' }));
    var g3open = h('div', h('div', { class: 'uitleg', text: 'Open, toegewezen' }), liggend(perT, ['#6f6f69'], ['open'], { titel: 'Open per technieker', W: 400 }));
    // 4. Instroom en uitstroom, 5. Doorlooptijd
    var g4 = h('section', { class: 'gr' }, h('h3', { text: 'Instroom en uitstroom per week' }), h('div', { class: 'sub', text: 'Gelanceerd tegenover goedgekeurd; daaronder het aantal open aan het eind van de week' }));
    var g5 = h('section', { class: 'gr' }, h('h3', { text: 'Doorlooptijd' }), h('div', { class: 'sub', text: 'Mediaan van lanceren tot goedkeuren, in dagen, per maand (Dringend apart)' }));
    if (c.cijfers) {
      var k = c.cijfers, wk = k.weeknr.map(function (n) { return 'w' + n; });
      var nd = k.open.map(function (n, i) { return n - k.openDringend[i]; });
      g2.appendChild(lijnen2(wk, [{ naam: 'Dringend', kleur: URGK[0], waarden: k.openDringend }, { naam: 'Niet dringend', kleur: '#6f6f69', waarden: nd }], { titel: 'Dringend per week', q: filt({ urgentie: 'Dringend' }) }));
      g2.appendChild(tabelVan(['Week', 'Maandag', 'Dringend', 'Niet dringend'], wk.map(function (w, i) { return [w, datum(k.weken[i]), k.openDringend[i], nd[i]]; })));
      var uitT = uniek(T3.concat(Object.keys(k.uitgevoerd))).map(function (t) { return { naam: t, delen: [k.uitgevoerd[t] || 0], q: filt({ toestand: 'afgesloten', uitgevoerd: t }) }; });
      g3.appendChild(h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:16px' }, g3open,
        h('div', h('div', { class: 'uitleg', text: 'Uitgevoerd in de periode' }), liggend(uitT, ['#6f6f69'], ['uitgevoerd'], { titel: 'Uitgevoerd per technieker', W: 400 }))));
      g3.appendChild(tabelVan(['Technieker', 'Open', 'Uitgevoerd'], uitT.map(function (r) { var o = perT.filter(function (p) { return p.naam === r.naam; })[0]; return [r.naam, o ? o.delen[0] : 0, r.delen[0]]; }).concat([['niet toegewezen', perT[perT.length - 1].delen[0], '']])));
      g4.appendChild(lijnen2(wk, [{ naam: 'Gelanceerd', kleur: '#141414', waarden: k.gelanceerd }, { naam: 'Goedgekeurd', kleur: '#6f6f69', waarden: k.goedgekeurd }], { titel: 'Instroom en uitstroom', q: filt({ toestand: 'afgesloten' }) }));
      g4.appendChild(h('div', { class: 'uitleg', text: 'Open aan het eind van de week' }));
      g4.appendChild(lijnen2(wk, [{ naam: 'Open', kleur: '#141414', waarden: k.open }], { titel: 'Open aan het eind van de week', q: filt({}) }));
      g4.appendChild(tabelVan(['Week', 'Gelanceerd', 'Goedgekeurd', 'Open'], wk.map(function (w, i) { return [w, k.gelanceerd[i], k.goedgekeurd[i], k.open[i]]; })));
      var mn = function (m) { return MAANDEN[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4); };
      if (k.doorloop.length) {
        g5.appendChild(liggend(k.doorloop.map(function (d) { return { naam: mn(d.maand), delen: [d.mediaan || 0], tekst: komma(d.mediaan || 0) + ' d', extra: 'n = ' + d.n + ' · Dringend ' + (d.mediaanDringend == null ? '–' : komma(d.mediaanDringend) + ' d'), q: filt({ toestand: 'afgesloten' }) }; }),
          ['#6f6f69'], ['mediaan (d)'], { titel: 'Doorlooptijd per maand', rechts: 220 }));
        g5.appendChild(tabelVan(['Maand', 'Aantal', 'Mediaan (d)', 'Dringend', 'Mediaan dringend (d)'], k.doorloop.map(function (d) { return [mn(d.maand), d.n, komma(d.mediaan || 0), d.nDringend, d.mediaanDringend == null ? '–' : komma(d.mediaanDringend)]; })));
      } else g5.appendChild(h('p', { class: 'uitleg', text: 'Geen goedgekeurde herstellingen in deze periode.' }));
    } else { wacht(g2); g3.appendChild(g3open); wacht(g3); wacht(g4); wacht(g5); }
    werk.appendChild(h('div', { class: 'cij' }, h('h1', { text: 'Cijfers' }), balkje, h('div', { class: 'grafieken' }, g1, g2, g3, g4, g5)));
  };

  /* ======================= Log (alleen Beheer) ======================= */
  function laadLog(voor) {
    verzoek('log', voor ? { voor: voor, aantal: 200 } : { aantal: 200 }).then(function (r) {
      // Fout: wat er al stond blijft (ook van en meer, voor 'Ouder'); alleen de fout erbij.
      var oud = st.log || {};
      if (!r.ok) st.log = { rijen: oud.rijen || [], van: oud.van, meer: !!oud.meer, fout: N.foutTekst(r.error) + (r.detail ? ' (' + r.detail + ')' : '') };
      else st.log = { rijen: (voor && st.log ? st.log.rijen : []).concat(r.rijen), van: r.van, meer: r.meer };
      if (route().tab === 'log') teken();
    });
  }
  SCHERM.log = function (werk, q) {
    var pag = h('div', { class: 'pagina' }, h('h1', { text: 'Log' }), berichtEl('*'));
    werk.appendChild(pag);
    if (!st.log) { st.log = { rijen: [], laden: true }; laadLog(); }
    if (st.log.fout) pag.appendChild(h('div', { class: 'melding fout', role: 'alert', text: 'Log niet geladen: ' + st.log.fout }));
    if (st.log.laden) { pag.appendChild(h('p', { class: 'laden', text: 'Log laden…' })); return; }
    var rijen = st.log.rijen;
    function zet(k, v) { ga('log', met(q, k, v)); }
    function vals(k) { return uniek(rijen.map(function (r) { return r[k]; })).sort(); }
    function sel(naam, k) { return h('label', naam, keuze('l-' + k, [['', 'Alle']].concat(vals(k)), q[k] || '', { onchange: function () { zet(k, this.value); } })); }
    var geweigerd = function (r) { return /^geweigerd|^foute|^geblokkeerd/.test(String(r.resultaat || '')); };
    var zicht = rijen.filter(function (r) { return (!q.soort || r.soort === q.soort) && (!q.gebruiker || r.gebruiker === q.gebruiker) && (!q.toestel || r.toestel === q.toestel) && (!q.geweigerd || geweigerd(r)); });
    pag.appendChild(h('div', { class: 'balkje' }, sel('Soort', 'soort'), sel('Gebruiker', 'gebruiker'), sel('Toestel', 'toestel'),
      h('label', { class: 'vink' }, h('input', { type: 'checkbox', checked: !!q.geweigerd, onchange: function () { zet('geweigerd', this.checked ? '1' : ''); } }), ' alleen geweigerd'),
      h('span', { class: 'uitleg', text: rijen.length + ' rijen geladen. Alleen lezen. Beheerhandelingen staan niet hier maar in het beheerlog.' })));
    pag.appendChild(h('table', { class: 'lijst compact' }, h('thead', h('tr', ['Tijdstip', 'Soort', 'Doel', 'Gebruiker', 'Toestel', 'Resultaat', 'Inhoud'].map(function (k) { return h('th', { style: 'padding:8px', text: k }); }))),
      h('tbody', zicht.map(function (r) {
        var doel = String(r.doel || ''), bes = vindB(doel), isB = !!bes || /^bestelling_/.test(r.soort), naam = isB ? bes && bes.onderdeel : (vind(doel) || {}).nummer;
        var isV = /^voorstel_/.test(r.soort);   // een voorstel heeft geen paneel bij Herstellingen: naar Voorstellen (Log vraagt Beheer, dus ook Reviewen; toont alleen open voorstellen)
        return h('tr', h('td', { text: klok(r.tsServer || r.tsToestel) }), h('td', { text: r.soort }),
          h('td', !doel || /^(gebruiker|lijn|technieker|sessie):/.test(doel) ? doel : h('button', { type: 'button', class: 'doel', text: naam || doel, onclick: function (e) { e.stopPropagation(); if (isV) ga('voorstellen', { id: doel }); else if (isB) openB(doel); else openItem(doel); } })),
          h('td', { text: r.gebruiker }), h('td', { text: r.toestel }), h('td', { class: geweigerd(r) ? 'geweigerd' : '', text: r.resultaat }), h('td', { class: 'inhoud', text: leesbaar(r.inhoud), title: String(r.inhoud || '') }));
      }))));
    if (!zicht.length) pag.appendChild(h('p', { class: 'grens', text: 'Geen rijen met deze filters.' }));
    if (st.log.meer) pag.appendChild(h('div', { style: 'margin-top:12px' }, h('button', { type: 'button', class: 'knop', text: 'Ouder (volgende 200)', onclick: function () { this.disabled = true; this.textContent = 'Laden…'; laadLog(st.log.van); } })));
  };

  /* ======================= Beheer (alleen Beheer) ======================= */
  function laadBeheer() {
    verzoek('beheer', {}).then(function (r) {
      st.beheer = r.ok ? r : { fout: N.foutTekst(r.error) + (r.detail ? ' (' + r.detail + ')' : '') };
      if (route().tab === 'beheer') teken();
    });
  }
  /** Een bewerkbare tabelrij voor Gebruikers, Techniekers of Lijnen. cellen: [{k, soort:'tekst'|'getal'|'vink', oud}]; meldingen in o.meld (boven de tabel). */
  function beheerRij(o) {
    var tr = h('tr', { class: o.nieuw ? 'nieuw' : null }), invoer = {};
    o.cellen.forEach(function (c) {
      var lab = c.k + (o.label ? ' ' + o.label : '');
      var el = c.soort === 'vink' ? h('input', { type: 'checkbox', checked: c.oud === true || (o.nieuw && c.k === 'actief'), 'aria-label': lab, disabled: !!c.slot, title: c.slot || null, onchange: c.wijzig || null })
        : h('input', { type: c.soort === 'getal' ? 'number' : 'text', value: leeg(c.oud) ? '' : String(c.oud), 'aria-label': lab, placeholder: o.nieuw ? c.k : null });
      el.dataset.begin = c.soort === 'vink' ? String(el.checked) : el.value;
      invoer[c.k] = el;
      tr.appendChild(h('td', el));
    });
    var knop = h('button', { type: 'button', class: 'knop', text: o.nieuw ? 'Toevoegen' : 'Bewaren', disabled: !!uitReden(), title: uitReden() || null });
    tr.appendChild(h('td', knop, o.na || null));
    var los = verzender({ knop: knop, meld: o.meld, vak: tr, maak: function () {
      var v = {}, n = 0;
      o.cellen.forEach(function (c) {
        var el = invoer[c.k], nu = c.soort === 'vink' ? String(el.checked) : el.value;
        var nieuw = c.soort === 'vink' ? (el.checked ? true : (c.k.indexOf('recht:') === 0 || o.nieuw ? '' : false)) : c.soort === 'getal' ? (el.value === '' ? '' : Number(el.value)) : el.value.trim();
        if (o.nieuw ? (nieuw === '' || nieuw === false) : nu === el.dataset.begin) return;
        v[c.k] = { oud: o.nieuw ? '' : (leeg(c.oud) ? '' : c.oud), nieuw: nieuw }; n++;
      });
      if (!n) return 'Er is niets gewijzigd.';
      var doel = o.doel(v);
      if (!doel) return 'Vul eerst de ' + o.sleutel + ' in.';
      return { soort: 'beheer_bewerkt', doel: doel, data: { velden: v } };
    }, klaar: function () { st.bericht = { id: '*', tekst: (o.nieuw ? 'Toegevoegd' : 'Bewaard') + ': verwerkt.' }; st.beheer = null; teken(); } });
    knop.addEventListener('click', los);
    return tr;
  }
  /** Verwijderen of intrekken: één bevestiging, dan één gebeurtenis. */
  function wisKnop(tekst, doel, vraag, meldEl) {
    var b = h('button', { type: 'button', class: 'knop', text: tekst, disabled: !!uitReden(), title: uitReden() || null });
    var los = verzender({ knop: b, meld: meldEl, vak: h('div'), maak: function () { return { soort: 'beheer_verwijderd', doel: doel, data: {} }; },
      klaar: function () { st.bericht = { id: '*', tekst: tekst + ': verwerkt.' }; st.beheer = null; teken(); } });
    b.addEventListener('click', function () { if (b.textContent === 'Opnieuw proberen' || confirm(vraag)) los(); });
    return b;
  }
  SCHERM.beheer = function (werk) {
    var pag = h('div', { class: 'pagina' }, h('h1', { text: 'Beheer' }),
      h('p', { class: 'uitleg', text: 'Alleen met het recht Beheer, alleen online. Handelingen hier komen niet in Log, wel in het beheerlog.' }));
    werk.appendChild(pag);
    if (!st.beheer) { st.beheer = { laden: true }; laadBeheer(); }
    var b = st.beheer;
    if (b.laden) { pag.appendChild(h('p', { class: 'laden', text: 'Beheer laden…' })); return; }
    if (b.fout) { pag.appendChild(h('div', { class: 'melding fout', role: 'alert', text: 'Beheer niet geladen: ' + b.fout }), h('button', { type: 'button', class: 'knop', text: 'Opnieuw laden', onclick: function () { st.beheer = null; teken(); } })); return; }
    var be = berichtEl('*'); if (be) pag.appendChild(be); // pas na het laden, anders verdwijnt het bericht bij de tweede tekening
    var uitleg = uitReden();
    if (uitleg) pag.appendChild(h('div', { class: 'melding waarsch', text: uitleg }));
    var RECHTEN = L.RECHTEN, meldG = h('div', { class: 'melding', hidden: true });
    var waarsch = h('div', { class: 'melding waarsch', hidden: true, text: 'Wie Beheer krijgt, kan alles: vrij bewerken, verwijderen, en zijn handelingen komen niet in Log. Bewaren om te bevestigen.' });
    function beheerVink() { if (this.checked) waarsch.hidden = false; }
    var tbG = h('tbody');
    b.gebruikers.concat([null]).forEach(function (u) {
      var nieuw = !u; u = u || { naam: '', initialen: '', actief: '', gedeeld: '', rechten: [] };
      var cellen = [{ k: 'naam', soort: 'tekst', oud: u.naam }, { k: 'initialen', soort: 'tekst', oud: u.initialen }, { k: 'actief', soort: 'vink', oud: u.actief }, { k: 'gedeeld', soort: 'vink', oud: u.gedeeld }]
        .concat(RECHTEN.map(function (r) { return { k: 'recht:' + r, soort: 'vink', oud: u.rechten.indexOf(r) >= 0 ? true : '', wijzig: r === 'Beheer' ? beheerVink : null }; }));
      var pinKnop = nieuw ? null : h('button', { type: 'button', class: 'knop', text: u.pincode ? 'Wijzigen…' : 'Instellen…', 'aria-expanded': false, onclick: function () { pinRij(this, u); } });
      var wis = nieuw ? null : wisKnop('Verwijderen', 'gebruiker:' + u.naam, 'Gebruiker ' + u.naam + ' verwijderen? De naam blijft als tekst staan in de "… door"-kolommen en in Log.', meldG);
      var rij = beheerRij({ cellen: cellen, nieuw: nieuw, meld: meldG, label: u.naam, sleutel: 'naam', doel: function (v) { var n = nieuw ? (v.naam && v.naam.nieuw) : u.naam; return n ? 'gebruiker:' + n : ''; }, na: wis });
      rij.insertBefore(h('td', pinKnop || ''), rij.lastChild);
      tbG.appendChild(rij);
    });
    function pinRij(knop, u) {
      var tr = knop.closest('tr'), volg = tr.nextElementSibling;
      if (volg && volg.classList.contains('pinrij')) { volg.remove(); knop.setAttribute('aria-expanded', 'false'); return; }
      var lengte = u.rechten.indexOf('Beheer') >= 0 ? '6' : '4–6', eigen = u.naam === g().naam, meld = h('span', { class: 'uitleg', role: 'status' });
      var pin = h('input', { id: 'pin-' + u.naam, type: 'password', inputmode: 'numeric', autocomplete: 'new-password', maxlength: 6, required: true, style: 'width:9em' });
      var huidig = eigen ? h('input', { id: 'pinh-' + u.naam, type: 'password', inputmode: 'numeric', autocomplete: 'current-password', maxlength: 6, required: true, style: 'width:9em' }) : null;
      var ok = h('button', { type: 'submit', class: 'knop zwart', text: 'Instellen' });
      var f = h('form', { class: 'pinform', onsubmit: function (e) {
        e.preventDefault();
        var w = pin.value, re = lengte === '6' ? /^\d{6}$/ : /^\d{4,6}$/;
        if (!re.test(w)) { meld.textContent = lengte === '6' ? 'Precies 6 cijfers (Beheer).' : '4 tot 6 cijfers.'; return; }
        if (uitReden()) { meld.textContent = uitReden(); return; }   // bij het verzenden: een open pinrij wordt niet hertekend
        ok.disabled = true; meld.textContent = 'Bezig…';
        verzoek('pincode_instellen', huidig ? { naam: u.naam, pin: w, huidige: huidig.value } : { naam: u.naam, pin: w }).then(function (r) {
          ok.disabled = false; pin.value = ''; if (huidig) huidig.value = '';
          if (r.ok) { meld.textContent = 'Ingesteld. ' + (r.sessiesWeg || 0) + ' sessies ingetrokken.' + (eigen ? ' Meld je opnieuw aan.' : ''); if (eigen) setTimeout(function () { sessieWeg('Pincode gewijzigd: meld opnieuw aan.'); }, 1500); return; }
          meld.textContent = r.error === 'pin' ? 'Je huidige pincode klopt niet.' : r.error === 'sessie' ? N.foutTekst('sessie') : N.foutTekst(r.error) + (r.detail ? ' (' + r.detail + ')' : '');
        });
      } },
        h('label', { for: pin.id, text: 'Nieuwe pincode voor ' + u.naam + ' (' + lengte + ' cijfers' + (lengte === '6' ? ', Beheer' : '') + ')' }), pin,
        huidig ? [h('label', { for: huidig.id, text: 'Je huidige pincode' }), huidig] : null, ok, meld,
        h('p', { class: 'uitleg', text: 'Alle sessies van ' + u.naam + ' vervallen; aanmelden opnieuw met de nieuwe pincode. De pincode komt nooit in een log.' }));
      tr.after(h('tr', { class: 'pinrij' }, h('td', { colspan: RECHTEN.length + 7 }, f)));
      knop.setAttribute('aria-expanded', 'true'); pin.focus();
    }
    var kopG = ['Naam', 'Initialen', 'Actief', 'Gedeeld'].concat(RECHTEN, ['Pincode', '']);
    var gebruikers = h('section', { class: 'breed' }, h('h2', { text: 'Gebruikers' }), waarsch, meldG,
      h('div', { class: 'tabelwrap' }, h('table', { class: 'lijst compact' }, h('thead', h('tr', kopG.map(function (k) { return RECHTEN.indexOf(k) >= 0 ? h('th', { class: 'recht' }, h('span', { text: k })) : h('th', { style: 'padding:8px', text: k }); }))), tbG)),
      h('p', { class: 'uitleg', text: 'De laatste rij is een nieuwe gebruiker. Hernoemen of verwijderen: de naam blijft als tekst staan in de "… door"-kolommen en in Log. Inactief zetten trekt de sessies in. De laatste actieve beheerder houdt Beheer.' }));

    var meldS = h('div', { class: 'melding', hidden: true });
    var sessies = h('section', h('h2', { text: 'Sessies' }), meldS, h('table', { class: 'lijst compact' },
      h('thead', h('tr', ['Gebruiker', 'Toestel', 'Soort', 'Aangemaakt', 'Laatst gezien', ''].map(function (k) { return h('th', { style: 'padding:8px', text: k }); }))),
      h('tbody', b.sessies.map(function (x) {
        return h('tr', h('td', h('b', { text: x.gebruiker })), h('td', { text: x.toestel }), h('td', { text: x.soort }), h('td', { text: klok(x.aangemaakt) }), h('td', { text: klok(x.laatstGezien) }),
          h('td', wisKnop('Intrekken', 'sessie:' + x.id, 'Sessie van ' + x.gebruiker + ' op ' + x.toestel + ' intrekken? Daar moet opnieuw aangemeld worden.', meldS)));
      }))));

    var meldT = h('div', { class: 'melding', hidden: true }), tbT = h('tbody');
    b.techniekers.concat([null]).forEach(function (t) {
      var nieuw = !t; t = t || { initialen: '', naam: '', actief: '' };
      tbT.appendChild(beheerRij({ cellen: [{ k: 'initialen', soort: 'tekst', oud: t.initialen }, { k: 'naam', soort: 'tekst', oud: t.naam }, { k: 'actief', soort: 'vink', oud: t.actief }], nieuw: nieuw, meld: meldT, label: t.initialen, sleutel: 'initialen',
        doel: function (v) { var n = nieuw ? (v.initialen && v.initialen.nieuw) : t.initialen; return n ? 'technieker:' + n : ''; },
        na: nieuw ? null : wisKnop('Verwijderen', 'technieker:' + t.initialen, 'Technieker ' + t.initialen + ' verwijderen? Bestaande toewijzingen houden de initialen als tekst.', meldT) }));
    });
    var techniekers = h('section', h('h2', { text: 'Techniekers' }), meldT, h('table', { class: 'lijst compact' },
      h('thead', h('tr', ['Initialen', 'Naam', 'Actief', ''].map(function (k) { return h('th', { style: 'padding:8px', text: k }); }))), tbT),
      h('p', { class: 'uitleg', text: 'De keuzelijst voor Toegewezen aan. De laatste rij is een nieuwe technieker.' }));

    var tbL = h('tbody'), meldL = h('div', { class: 'melding', hidden: true });
    b.lijnen.concat([null]).forEach(function (l) {
      var nieuw = !l; l = l || { naam: '', zone: '', volgorde: '', actief: '' };
      tbL.appendChild(beheerRij({ cellen: [{ k: 'naam', soort: 'tekst', oud: l.naam }, { k: 'zone', soort: 'tekst', oud: l.zone }, { k: 'volgorde', soort: 'getal', oud: l.volgorde }, { k: 'actief', soort: 'vink', oud: l.actief }], nieuw: nieuw, meld: meldL, label: l.naam, sleutel: 'naam',
        doel: function (v) { var n = nieuw ? (v.naam && v.naam.nieuw) : l.naam; return n ? 'lijn:' + n : ''; } }));
    });
    var lijnenS = h('section', h('h2', { text: 'Lijnen' }), meldL, h('table', { class: 'lijst compact' },
      h('thead', h('tr', ['Naam', 'Zone', 'Volgorde', 'Actief', ''].map(function (k) { return h('th', { style: 'padding:8px', text: k }); }))), tbL),
      h('p', { class: 'uitleg', text: 'Een lijn wis je niet: zet ze op niet actief. Hernoemen: bestaande herstellingen houden de oude naam. Een naam zonder komma (de komma scheidt de lijnen van één herstelling). De laatste rij is een nieuwe lijn.' }));

    var t = b.toestand || {}, pr = t.printscript, dr = t.drive, sp = t.spraak || {};
    function gb(n) { return komma(n / 1073741824) + ' GB'; }
    var toestand = h('section', { class: 'toestand' }, h('h2', { text: 'Toestand' }), h('dl',
      h('dt', { text: 'Scriptversie' }), h('dd', { text: (t.versie || '?') + (t.versie === C.REGELS_VERSIE ? ' (gelijk aan het dashboard)' : ' (dashboard ' + C.REGELS_VERSIE + ')') }),
      h('dt', { text: 'Spraakdienst' }), h('dd', { text: (sp.deepgram ? 'sleutel aanwezig' : 'sleutel ontbreekt') + ' · ' + komma(sp.minuten || 0) + ' van ' + (sp.maxMinuten || '?') + ' min deze maand' }),
      h('dt', { text: 'Taalmodel' }), h('dd', { text: (sp.taalmodel ? 'sleutel aanwezig' : 'sleutel ontbreekt') + ' · ' + (sp.aanroepen || 0) + ' van ' + (sp.maxAanroepen || '?') + ' aanroepen deze maand' }),
      h('dt', { text: 'Printscript' }), h('dd', pr ? h('span', { class: 'lab ' + (Date.now() - pr.ts > 10 * 60000 ? 'oranje' : 'groen'), text: (pr.agent || '?') + ' · ' + duur(pr.ts) + ' geleden' }) : 'nog niet gehoord'),
      h('dt', { text: 'Beheerlog' }), h('dd', { text: t.beheerlog ? 'aan' : 'uit (BEHEERLOG = uit)' }),
      h('dt', { text: 'Vrije ruimte in Drive' }), h('dd', !(dr && dr.grens) ? 'onbekend' : dr.grens - dr.gebruikt < 2 * 1073741824   // SPEC 13.3: waarschuwen onder 2 GB
        ? h('span', { class: 'lab rood', text: gb(dr.grens - dr.gebruikt) + ' vrij van ' + gb(dr.grens) + ': minder dan 2 GB' }) : gb(dr.grens - dr.gebruikt) + ' vrij van ' + gb(dr.grens))));
    var ml = t.mail || { herstellingen: [], bestellingen: [], fout: '', quotum: null }, meldM = h('span', { class: 'uitleg', role: 'status' });
    toestand.querySelector('dl').append(h('dt', { text: 'Mail' }), h('dd', ml.fout ? h('span', { class: 'lab rood', text: 'laatste fout: ' + ml.fout })
      : (ml.herstellingen.length || ml.bestellingen.length ? 'aan' : 'uit (geen ontvangers)') + (ml.quotum != null ? ' · nog ' + ml.quotum + ' ontvangers vandaag' : '')));
    var vakH = h('textarea', { id: 'mail-h', rows: 3, style: 'width:100%', spellcheck: 'false', placeholder: 'naam@voorbeeld.be' });
    var vakB = h('textarea', { id: 'mail-b', rows: 3, style: 'width:100%', spellcheck: 'false', placeholder: 'naam@voorbeeld.be' });
    vakH.value = ml.herstellingen.join('\n'); vakB.value = ml.bestellingen.join('\n');
    function mailKnop(tekst, data, gelukt) {
      return h('button', { type: 'button', class: 'knop', text: tekst, disabled: !!uitReden(), title: uitReden() || null, onclick: function () {
        var k = this; if (uitReden()) { meldM.textContent = uitReden(); return; }
        k.disabled = true; meldM.textContent = 'Bezig…';
        verzoek('mail_instellen', data()).then(function (r) {
          k.disabled = false;
          if (r.ok) { meldM.textContent = gelukt(r); if (r.mail) { st.beheer.toestand.mail = r.mail; } return; }
          meldM.textContent = N.foutTekst(r.error) + (r.detail ? ' (' + r.detail + ')' : '');
        });
      } });
    }
    var mailS = h('section', h('h2', { text: 'Mail bij een nieuw item' }),
      h('p', { class: 'uitleg', text: 'Bij elke nieuwe herstelling (bij het lanceren) en elke nieuwe bestelling krijgen deze adressen een korte mail met een link naar het item in het dashboard. Eén adres per regel; leeg = geen mail. Items die met TEST beginnen, gaan alleen naar de eigenaar van het script.' }),
      h('label', { for: 'mail-h', text: 'Herstellingen' }), vakH, h('label', { for: 'mail-b', text: 'Bestellingen' }), vakB,
      h('div', { style: 'margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap' },
        mailKnop('Bewaren', function () { return { herstellingen: vakH.value, bestellingen: vakB.value }; }, function () { return 'Bewaard.'; }),
        mailKnop('Testmail sturen', function () { return { test: true }; }, function (r) { return 'Testmail verstuurd naar ' + r.verstuurd + ' adres(sen). Bewaar eerst als je iets wijzigde.'; }),
        meldM));
    pag.appendChild(h('div', { class: 'beheer' }, gebruikers, sessies, toestand, mailS, techniekers, lijnenS));
  };

  /* ======================= Start ======================= */
  window.addEventListener('hashchange', function () { if (route().tab !== 'cijfers') verbergTip(); teken(); });
  $('#ververs').addEventListener('click', function () {
    var tab = route().tab;
    if (tab === 'log') st.log = null;
    if (tab === 'beheer') st.beheer = null;
    if (tab === 'productdata' || tab === 'voorstellen') st.pd = null;
    st.cijfers = {}; st.gesch = {};
    if (/^(log|beheer|cijfers|productdata|voorstellen)$/.test(tab)) teken();
    sync(false);
  });
  $('#afmelden').addEventListener('click', function () { if (vrijLaten()) { st.aanmeldNaam = inst().gebruiker || ''; sessieWeg(''); } });
  window.addEventListener('online', function () { balk(); hertekenAlsVrij(true); sync(true); });   // ook Beheer en Log: de knoppen weer aan
  window.addEventListener('offline', function () { balk(); hertekenAlsVrij(); });
  window.addEventListener('focus', function () { sync(true); });
  setInterval(function () { if (document.visibilityState === 'visible') sync(true); else balk(); }, (C.SYNC_SEC || 60) * 1000);
  // Een uitgestelde verversing volgt zodra het formulier dicht is.
  document.addEventListener('click', function () { setTimeout(function () { if (st.uitgesteld && !$('#werk .formulier') && !$('#werk .pinform')) teken(); }, 0); });

  (function start() {
    var i = inst();
    teken();
    if (!i.url || !i.key) return;
    N.postJson(i.url, { key: i.key, actie: 'ping' }).then(function (r) {
      if (r.ok) { st.scriptVersie = r.versie || ''; st.scriptFout = !!r.versie && r.versie !== C.REGELS_VERSIE; if ('printscript' in r) st.printscript = r.printscript; balk(); }
    });
    if (i.sessie) sync(false);
  })();
})();
