/* VERSIE 0.5.0 */
/* Techniek – foto verkleinen buiten de hoofddraad: die wordt na de camera geremd (proef a, v0.2).
   In: { file, max, q, thumb, tq }. Uit: { ok, blob, thumb, w, h } of { ok:false, error }. */
'use strict';
function maat(w, h, max) { var s = Math.min(1, max / Math.max(w, h)); return { w: Math.round(w * s), h: Math.round(h * s) }; }
function jpeg(bmp, max, q) {
  var m = maat(bmp.width, bmp.height, max), c = new OffscreenCanvas(m.w, m.h), ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, m.w, m.h);
  return c.convertToBlob({ type: 'image/jpeg', quality: q }).then(function (blob) { return { blob: blob, w: m.w, h: m.h }; });
}
onmessage = function (e) {
  var d = e.data, bmp;
  createImageBitmap(d.file, { imageOrientation: 'from-image' }).then(function (b) {
    bmp = b;
    return Promise.all([jpeg(bmp, d.max, d.q), jpeg(bmp, d.thumb, d.tq)]);
  }).then(function (r) {
    bmp.close();
    postMessage({ ok: true, blob: r[0].blob, w: r[0].w, h: r[0].h, thumb: r[1].blob });
  }).catch(function (err) { if (bmp) bmp.close(); postMessage({ ok: false, error: String(err && err.message || err) }); });
};
