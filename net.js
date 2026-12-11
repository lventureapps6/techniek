/* VERSIE 0.5.0 */
/* Techniek – verbinding met het Apps Script: postJson, foutteksten, eigen ID's. */
(function () {
  'use strict';
  /** Altijd POST met JSON als text/plain: geen CORS-preflight, die Apps Script niet beantwoordt.
      Netwerkfout of onleesbaar antwoord → { ok:false, error:'netwerk' }. */
  function postJson(url, body, timeoutMs) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, timeoutMs || 30000);
    return fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body),
      redirect: 'follow', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) { return r.text(); }).then(function (t) {
      try { var j = JSON.parse(t); return j && typeof j === 'object' ? j : { ok: false, error: 'antwoord' }; } catch (e) { return { ok: false, error: 'antwoord' }; }
    }, function () { return { ok: false, error: 'netwerk' }; }).then(function (j) { clearTimeout(timer); return j; });
  }

  var FOUT = {
    netwerk: function () { return navigator.onLine === false ? 'Geen verbinding' : 'Geen antwoord van de server'; },
    antwoord: 'Server antwoordt fout: controleer adres en publicatie',
    sleutel: 'Sleutel geweigerd: controleer ⚙',
    sessie: 'Aanmelding verlopen: meld opnieuw aan',
    pin: 'Verkeerde pincode',
    geblokkeerd: 'Te veel foute pincodes: even geblokkeerd',
    bezig: 'Server is bezig: nieuwe poging volgt',
    wacht: 'Wacht op de server: nieuwe poging volgt',
    actie: 'App en script passen niet bij elkaar',
    invoer: 'Geweigerd door de server: zie ⚙',
    recht: 'Geen recht voor deze handeling',
    server: 'Serverfout: nieuwe poging volgt',
    // Module B (productdata, beoordelen): niet opnieuw vanzelf, dus geen "nieuwe poging volgt".
    instelling: 'Productdata is op de server nog niet ingesteld',
    onbekend: 'Bestaat niet (meer)',
    toestand: 'Al beoordeeld',
    vierogen: 'Eigen voorstel: iemand anders moet het beoordelen',
    versie: 'Het voorstel is intussen bewerkt',
    conflict: 'Intussen gewijzigd in Technische data: er is niets geschreven'
  };
  function foutTekst(code) { var f = FOUT[code] || FOUT.server; return typeof f === 'function' ? f() : f; }

  function willekeurig(n) {
    var a = new Uint8Array(n), abc = '0123456789abcdefghijklmnopqrstuvwxyz', s = '';
    crypto.getRandomValues(a);
    for (var i = 0; i < n; i++) s += abc[a[i] % 36];
    return s;
  }
  function nieuwId() { return window.TechniekLogic.maakId(Date.now(), willekeurig(8)); }

  /** Offline controlewaarde van de pincode: PBKDF2 met eigen zout, zodat terugrekenen uit de opslag traag is. */
  function pinControle(zout, pin) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(zout), iterations: 200000 }, k, 256);
    }).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    });
  }

  function naarBase64(blob) {
    return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(String(fr.result).split(',')[1]); }; fr.onerror = function () { rej(fr.error); }; fr.readAsDataURL(blob); });
  }
  function uitBase64(data, mime) {
    var bin = atob(data), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], { type: mime || 'image/jpeg' });
  }

  // Opnameformaat: de voorkeur uit proef b, en alleen wat het script aanneemt (zonder ;codecs). kan(type) = MediaRecorder.isTypeSupported.
  var OPNAME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  function opnameType(kan) { for (var i = 0; i < OPNAME_TYPES.length; i++) { try { if (kan(OPNAME_TYPES[i])) return OPNAME_TYPES[i]; } catch (e) {} } return ''; }

  window.Net = { VERSIE: '0.5.0', opnameType: opnameType, postJson: postJson, foutTekst: foutTekst, nieuwId: nieuwId, willekeurig: willekeurig, pinControle: pinControle, naarBase64: naarBase64, uitBase64: uitBase64 };
})();
