/* Idioma de las páginas públicas: ?lang=es|en, lo último elegido o el idioma del navegador. */
(function () {
  var q = /[?&]lang=(es|en)/.exec(location.search), saved = null;
  try { saved = localStorage.getItem('cal-lang'); } catch (e) {}
  var lang = q ? q[1] : saved || (/^es\b/i.test(navigator.language || '') ? 'es' : 'en');
  function set(l) {
    lang = l;
    document.documentElement.setAttribute('data-lang', l);
    document.documentElement.setAttribute('lang', l);
    var t = document.querySelector('title[data-' + l + ']');
    if (t) document.title = t.getAttribute('data-' + l);
    [].forEach.call(document.querySelectorAll('.langs button'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-l') === l));
    });
    try { localStorage.setItem('cal-lang', l); } catch (e) {}
  }
  set(lang);
  document.addEventListener('DOMContentLoaded', function () {
    set(lang);
    [].forEach.call(document.querySelectorAll('.langs button'), function (b) {
      b.addEventListener('click', function () { set(b.getAttribute('data-l')); });
    });
  });
})();
