/* Pantalla de «Novedades»: se muestra UNA vez a cada usuario al abrir el calendario.
 *
 * Para cambiar el contenido: edita ITEMS y sube VERSION (así vuelve a salir a todos).
 * Para quitarla del todo: borra este archivo, su <script> en calendar.html
 * y la línea «CalWhatsNew» al final de js/calendar.js.
 * Para verla otra vez al probar: añade ?novedades=1 a la URL del calendario. */
(function () {
  'use strict';
  var T = window.CalI18n.t;

  var VERSION = '2026-11-30-comentarios';
  var KEY = 'novedades';

  var ITEMS = [
    { ico: '✍️', t: 'Texto con formato',
      d: 'La descripción y los comentarios se escriben como en Trello: negrita, cursiva, títulos, listas, citas, enlaces y @menciones, con la barra de arriba o ⌘B / ⌘I / ⌘K.' },
    { ico: '💬', t: 'Edita o borra tus comentarios',
      d: 'Pasa el ratón por un comentario tuyo y verás «Editar» y «Eliminar».' },
    { ico: '🗄', t: 'Archivar desde el calendario',
      d: 'Botón de archivar en la cabecera de la tarjeta y en la vista rápida. Si te equivocas, pulsa «Deshacer».' },
    { ico: '🏷', t: 'Etiquetas en la vista Semana',
      d: 'Cada tarjeta muestra sus etiquetas junto a la hora.' },
    { ico: '🎬', t: 'Miniatura de los vídeos',
      d: 'Los vídeos sin portada enseñan su primer fotograma en el calendario. Las tarjetas completadas ya no se tachan: se atenúan y la lista se sigue leyendo bien.' }
  ];

  var CSS = '' +
    '.wn-wrap{position:fixed;inset:0;z-index:40;background:rgba(9,30,66,.5);display:flex;align-items:center;justify-content:center;padding:16px}' +
    '.wn{background:var(--surface);color:var(--text);border-radius:14px;max-width:460px;width:100%;max-height:calc(100% - 32px);overflow:auto;' +
      'box-shadow:0 16px 40px rgba(0,0,0,.4);padding:22px 22px 18px}' +
    '.wn-k{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--accent);margin:0 0 4px}' +
    '.wn h2{font-size:20px;margin:0 0 14px}' +
    '.wn ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}' +
    '.wn li{display:flex;gap:12px;align-items:flex-start}' +
    '.wn-i{flex:none;width:34px;height:34px;border-radius:9px;background:var(--accent-soft);display:grid;place-items:center;font-size:17px}' +
    '.wn li strong{display:block;font-size:14px;margin-bottom:1px}' +
    '.wn li span{font-size:13px;color:var(--muted);line-height:1.4}' +
    '.wn-f{display:flex;justify-content:flex-end;margin-top:18px}';

  function read(t) {
    var force = /[?&]novedades=1/.test(location.search);
    if (force) return Promise.resolve(null);
    var local = null;
    try { local = localStorage.getItem('cal-' + KEY); } catch (e) {}
    if (local === VERSION) return Promise.resolve(VERSION);
    return Promise.resolve(t && t.get ? t.get('member', 'private', KEY) : null).catch(function () { return null; });
  }
  function markSeen(t) {
    try { localStorage.setItem('cal-' + KEY, VERSION); } catch (e) {}
    if (t && t.set) Promise.resolve(t.set('member', 'private', KEY, VERSION)).catch(function () {});
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function show(t) {
    if (document.querySelector('.wn-wrap')) return;
    if (!document.getElementById('wn-css')) {
      var st = document.createElement('style'); st.id = 'wn-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    var w = document.createElement('div');
    w.className = 'wn-wrap';
    w.innerHTML = '<div class="wn" role="dialog" aria-modal="true" aria-labelledby="wn-t">' +
      '<p class="wn-k">' + T('Novedades') + '</p><h2 id="wn-t">' + T('El calendario se ha renovado') + '</h2><ul>' +
      ITEMS.map(function (it) {
        return '<li><span class="wn-i" aria-hidden="true">' + it.ico + '</span><div><strong>' + esc(T(it.t)) + '</strong><span>' + esc(T(it.d)) + '</span></div></li>';
      }).join('') +
      '</ul><div class="wn-f"><button class="btn primary" data-wn-ok>' + T('Entendido') + '</button></div></div>';
    function close() { w.remove(); document.removeEventListener('keydown', onKey, true); markSeen(t); }
    function onKey(e) { if (e.key === 'Escape' || e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); close(); } }
    w.addEventListener('click', function (e) { if (e.target === w || e.target.closest('[data-wn-ok]')) close(); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(w);
    var ok = w.querySelector('[data-wn-ok]'); if (ok) ok.focus();
  }

  window.CalWhatsNew = {
    maybeShow: function (t) {
      read(t).then(function (seen) { if (seen !== VERSION) show(t); });
    },
    show: show
  };
})();
