/* Vista de tarjeta dentro del calendario (sin salir del modal).
 * Se usa con CalCardView.init(ctx) y CalCardView.open(card).
 * ctx: { api(method, path, body), canWrite(), askAuth(msg), board(), lists(), onChange(card),
 *        openInTrello(card), locale, defaultHour, labelColor(color), textOn(hex) } */
(function () {
  'use strict';

  var ctx, card, full, root, busy = 0;
  var sp = { tab: 'details', net: null, slide: 0, expanded: false, editing: false }; // pestaña y estado de la vista previa
  var $ = function (sel) { return root.querySelector(sel); };
  var T = window.CalI18n.t;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toLocalInput(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function toDateInput(iso) { return iso ? toLocalInput(iso).slice(0, 10) : ''; }
  function fmtDateTime(iso) {
    var d = new Date(iso);
    return d.toLocaleDateString(ctx.locale, { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' +
      d.toLocaleTimeString(ctx.locale, { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  // Markdown de Trello: títulos, negrita, cursiva, tachado, listas, citas, separadores,
  // bloques de código, enlaces, menciones y caracteres escapados (\* \#…).
  function mdInline(text) {
    var keep = [];
    function put(html) { keep.push(html); return '\u0000' + (keep.length - 1) + '\u0000'; }
    var s = String(text == null ? '' : text);
    s = s.replace(/`([^`\n]+)`/g, function (m, c) { return put('<code>' + esc(c) + '</code>'); });
    s = s.replace(/\\([\\`*_{}\[\]()#+\-.!~>|])/g, function (m, c) { return put(esc(c)); });
    // Imágenes (las que se pegan en un comentario de Trello son adjuntos de la tarjeta).
    s = s.replace(/!\[([^\]]*)\]\(((?:https?:\/\/|\.\/)[^\s)]+)(?:\s+"[^"]*")?\)/g, function (m, alt, u) { return put(cmtImg(u, alt)); });
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, function (m, t, u) {
      return put('<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(t) + '</a>');
    });
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, function (m, pre, u) {
      return pre + put('<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(u) + '</a>');
    });
    var h = esc(s);
    h = h.replace(/\*\*(?=\S)([\s\S]+?)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/(^|[^\w])__(?=\S)([\s\S]+?)__(?!\w)/g, '$1<strong>$2</strong>');
    h = h.replace(/~~(?=\S)([\s\S]+?)~~/g, '<del>$1</del>');
    h = h.replace(/(^|[^*\w])\*(?=\S)([^*\n]+?)\*(?![*\w])/g, '$1<em>$2</em>');
    h = h.replace(/(^|[^\w])_(?=\S)([^_\n]+?)_(?!\w)/g, '$1<em>$2</em>');
    h = h.replace(/(^|[\s(>])@([a-z0-9_]{2,})/gi, function (all, pre, u) {
      var m = memberByUsername(u);
      return pre + '<span class="cv-mention"' + (m ? ' title="' + esc(m.fullName) + '"' : '') + '>@' + u + '</span>';
    });
    for (var i = 0; i < 3 && h.indexOf('\u0000') !== -1; i++) {
      h = h.replace(/\u0000(\d+)\u0000/g, function (m, n) { return keep[+n]; });
    }
    return h;
  }
  function attIdFromUrl(u) { var m = String(u).match(/\/attachments\/([0-9a-f]{24})(?:\/previews\/[0-9a-f]{24})?\/download\//i); return m ? m[1] : ''; }
  function cmtImg(u, alt) {
    return '<img class="cv-cimg" data-cimg="' + esc(u) + '" data-att="' + esc(attIdFromUrl(u)) + '" alt="' + esc(alt || T('imagen')) + '" title="' + esc(alt || '') + '">';
  }
  function md(text) {
    var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n'), out = [], para = [], i = 0;
    function flush() { if (para.length) { out.push('<p>' + para.map(mdInline).join('<br>') + '</p>'); para = []; } }
    var LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
    while (i < lines.length) {
      var l = lines[i], m;
      if (/^\s*```/.test(l)) {
        flush(); var code = []; i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
        out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>'); i++; continue;
      }
      if (!l.trim()) { flush(); i++; continue; }
      if (/^\s*(-\s*){3,}$|^\s*(\*\s*){3,}$|^\s*(_\s*){3,}$/.test(l)) { flush(); out.push('<hr>'); i++; continue; }
      if ((m = l.match(/^\s*(#{1,6})\s+(.*?)\s*#*\s*$/))) {
        flush(); out.push('<h' + m[1].length + ' class="cv-md-h">' + mdInline(m[2]) + '</h' + m[1].length + '>'); i++; continue;
      }
      if (/^\s*>/.test(l)) {
        flush(); var q = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
        out.push('<blockquote>' + md(q.join('\n')) + '</blockquote>'); continue;
      }
      if ((m = l.match(LIST))) {
        flush(); var ordered = /\d/.test(m[2]), items = [];
        while (i < lines.length && (m = lines[i].match(LIST)) && /\d/.test(m[2]) === ordered) {
          var lvl = Math.min(3, Math.floor(m[1].replace(/\t/g, '  ').length / 2));
          items.push('<li' + (lvl ? ' style="margin-left:' + (lvl * 18) + 'px"' : '') + '>' + mdInline(m[3]) + '</li>'); i++;
        }
        out.push((ordered ? '<ol>' : '<ul>') + items.join('') + (ordered ? '</ol>' : '</ul>')); continue;
      }
      para.push(l); i++;
    }
    flush();
    return out.join('');
  }

  // ───── Editor con formato (como el de Trello): se edita en visual y se guarda en Markdown ─────
  // No escapa los caracteres del texto: el copy de redes se lee tal cual desde la descripción.
  var RTE_TOOLS = [
    ['block', 'Aa ▾', 'Tipo de texto'], ['|'],
    ['bold', '<b>B</b>', 'Negrita (⌘B)'], ['italic', '<i>I</i>', 'Cursiva (⌘I)'], ['strike', '<s>S</s>', 'Tachado'],
    ['code', '&lt;/&gt;', 'Código'], ['|'],
    ['ul', '•≡', 'Lista con viñetas'], ['ol', '1≡', 'Lista numerada'], ['quote', '❝', 'Cita'], ['|'],
    ['link', '🔗', 'Enlace (⌘K)'], ['mention', '@', 'Mencionar'], ['hr', '―', 'Separador'],
    ['image', '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>', 'Añadir imagen (también puedes pegarla con ⌘V)']
  ];
  function rteHtml(key, text, placeholder, rows) {
    var isCmt = /^(comment|cmt-)/.test(key);
    return '<div class="rte" data-rte="' + key + '"><div class="rte-tb" role="toolbar">' + RTE_TOOLS.filter(function (b) { return b[0] !== 'image' || isCmt; }).map(function (b) {
      return b[0] === '|' ? '<span class="rte-sep"></span>' : '<button type="button" class="rte-b" data-rte-cmd="' + b[0] + '" title="' + T(b[2]) + '" tabindex="-1">' + b[1] + '</button>';
    }).join('') + '<div class="rte-menu" hidden>' +
      '<button type="button" data-rte-cmd="p">' + T('Texto normal') + '</button><button type="button" data-rte-cmd="h1" class="h1">' + T('Título grande') + '</button>' +
      '<button type="button" data-rte-cmd="h2" class="h2">' + T('Título mediano') + '</button><button type="button" data-rte-cmd="h3" class="h3">' + T('Título pequeño') + '</button>' +
      '<button type="button" data-rte-cmd="pre">' + T('Bloque de código') + '</button></div></div>' +
      '<div class="rte-ed cv-md" contenteditable="true" data-mention data-keep="' + key + '" data-ph="' + esc(placeholder || '') + '"' +
      (rows ? ' style="min-height:' + (rows * 20) + 'px"' : '') + '>' + md(text) + '</div></div>';
  }
  function rteEmpty(ed) { return !ed.textContent.replace(/​/g, '').trim() && !ed.querySelector('hr, img'); }
  function rteMd(ed) {
    var BLOCK = /^(p|div|h[1-6]|ul|ol|li|blockquote|pre|hr)$/;
    function wrap(s, m) { var x = s.match(/^(\s*)([\s\S]*?)(\s*)$/); return x[2] ? x[1] + m + x[2] + m + x[3] : s; }
    function inline(node) {
      var out = '';
      node.childNodes.forEach(function (n) {
        if (n.nodeType === 3) { out += n.nodeValue.replace(/​/g, '').replace(/ /g, ' ').replace(/\n/g, ' '); return; }
        if (n.nodeType !== 1) return;
        var t = n.tagName.toLowerCase(), st = n.style || {};
        if (t === 'br') { out += '\n'; return; }
        if (t === 'img') { var src = n.getAttribute('data-cimg'); if (src) out += '![' + (n.getAttribute('alt') || '').replace(/[\[\]]/g, '') + '](' + src + ')'; return; }
        if (n.hasAttribute('data-cimg-up')) return;
        if (BLOCK.test(t)) { out += '\n' + blocks(n).join('\n') + '\n'; return; }
        if (t === 'code') { out += n.textContent ? '`' + n.textContent + '`' : ''; return; }
        var s = inline(n);
        if (t === 'a') { var href = n.getAttribute('href') || ''; s = !href || s === href ? s : '[' + s + '](' + href + ')'; }
        if (t === 'strong' || t === 'b' || /^(bold|[6-9]00)$/.test(st.fontWeight)) s = wrap(s, '**');
        if (t === 'em' || t === 'i' || st.fontStyle === 'italic') s = wrap(s, '*');
        if (t === 'del' || t === 's' || t === 'strike' || /line-through/.test(st.textDecoration || st.textDecorationLine || '')) s = wrap(s, '~~');
        out += s;
      });
      return out;
    }
    function para(s) { return s.replace(/[ \t]+\n/g, '\n').replace(/^\n+|\n+$/g, ''); }
    function list(n, depth) {
      var ordered = n.tagName === 'OL', i = 0, out = [];
      n.childNodes.forEach(function (li) {
        if (li.nodeType !== 1) return;
        if (/^(UL|OL)$/.test(li.tagName)) { out = out.concat(list(li, depth + 1)); return; }
        var lvl = depth + Math.round((parseInt(li.style.marginLeft, 10) || 0) / 18);
        var own = document.createElement('div'), sub = [];
        li.childNodes.forEach(function (c) { if (c.nodeType === 1 && /^(UL|OL)$/.test(c.tagName)) sub.push(c); else own.appendChild(c.cloneNode(true)); });
        i++;
        out.push(new Array(lvl + 1).join('  ') + (ordered ? i + '. ' : '- ') + para(inline(own)).replace(/\n/g, ' '));
        sub.forEach(function (s) { out = out.concat(list(s, lvl + 1)); });
      });
      return out;
    }
    function blocks(el) {
      var out = [], run = document.createElement('div');
      function flush() { var s = para(inline(run)); if (s) out.push(s); run = document.createElement('div'); }
      el.childNodes.forEach(function (n) {
        var t = n.nodeType === 1 ? n.tagName.toLowerCase() : '';
        if (!BLOCK.test(t)) { run.appendChild(n.cloneNode(true)); return; }
        flush();
        if (t === 'hr') out.push('---');
        else if (/^h[1-6]$/.test(t)) { var hs = para(inline(n)).replace(/\n/g, ' ').trim(); if (hs) out.push(new Array(+t[1] + 1).join('#') + ' ' + hs); }
        else if (t === 'ul' || t === 'ol') { var l = list(n, 0); if (l.length) out.push(l.join('\n')); }
        else if (t === 'blockquote') { var q = blocks(n).join('\n\n'); if (q) out.push(q.split('\n').map(function (x) { return '> ' + x; }).join('\n')); }
        else if (t === 'pre') out.push('```\n' + n.textContent.replace(/\n$/, '') + '\n```');
        else if (t === 'li') out.push('- ' + para(inline(n)));
        else { var inner = blocks(n); if (inner.length) out.push(inner.join('\n\n')); }
      });
      flush();
      return out;
    }
    return blocks(ed).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function rteInBlock(ed, tag) {
    var s = window.getSelection(), n = s.rangeCount ? s.getRangeAt(0).startContainer : null;
    while (n && n !== ed) { if (n.nodeType === 1 && n.tagName.toLowerCase() === tag) return n; n = n.parentNode; }
    return null;
  }
  function rteCmd(ed, cmd, btn) {
    ed.focus();
    var ex = function (c, v) { try { document.execCommand(c, false, v == null ? null : v); } catch (e) {} };
    var menu = btn && btn.closest('.rte') && btn.closest('.rte').querySelector('.rte-menu');
    if (cmd === 'block') { if (menu) menu.hidden = !menu.hidden; return; }
    if (menu) menu.hidden = true;
    if (cmd === 'bold') ex('bold');
    else if (cmd === 'italic') ex('italic');
    else if (cmd === 'strike') ex('strikeThrough');
    else if (cmd === 'ul') ex('insertUnorderedList');
    else if (cmd === 'ol') ex('insertOrderedList');
    else if (cmd === 'hr') ex('insertHorizontalRule');
    else if (/^(p|h[1-3]|pre)$/.test(cmd)) ex('formatBlock', '<' + cmd + '>');
    else if (cmd === 'quote') ex('formatBlock', rteInBlock(ed, 'blockquote') ? '<p>' : '<blockquote>');
    else if (cmd === 'code') {
      var s = window.getSelection();
      var c = rteInBlock(ed, 'code');
      if (c) { c.replaceWith(document.createTextNode(c.textContent)); return; }
      var txt = s.toString() || T('código');
      ex('insertHTML', '<code>' + esc(txt) + '</code>​');
    } else if (cmd === 'link') {
      var sel = window.getSelection(), r = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      var url = prompt(T('Dirección del enlace (https://…)'), 'https://');
      if (!url || url === 'https://') return;
      if (!/^[a-z]+:/i.test(url)) url = 'https://' + url;
      ed.focus();
      if (r) { sel.removeAllRanges(); sel.addRange(r); }
      if (sel.toString()) ex('createLink', url);
      else ex('insertHTML', '<a href="' + esc(url) + '">' + esc(url) + '</a>&nbsp;');
    } else if (cmd === 'image') {
      pickCmtImage(ed); return;
    } else if (cmd === 'mention') {
      ex('insertText', ' @');
      mm.sel = 0; updateMention(ed);
    }
    rteSync(ed);
  }
  function rteSync(ed) { ed.classList.toggle('is-empty', rteEmpty(ed)); }
  function rteFocusEnd(ed) {
    if (!ed) return;
    ed.focus();
    var r = document.createRange(); r.selectNodeContents(ed); r.collapse(false);
    var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }

  function avatar(m, size) {
    var s = size || 28;
    var url = m.avatarUrl || (m.avatar ? m.avatar : null);
    if (url && !/\.png$/.test(url)) url += '/50.png';
    return '<span class="cv-av" style="width:' + s + 'px;height:' + s + 'px" title="' + esc(m.fullName || m.username) + '">' +
      (url ? '<img src="' + esc(url) + '" alt="">' : esc(m.initials || (m.fullName || '?').charAt(0))) + '</span>';
  }
  function labelChip(l) {
    var bg = ctx.labelColor(l.color);
    return '<span class="cv-label" style="background:' + bg + ';color:' + ctx.textOn(bg) + '">' + esc(l.name || ' ') + '</span>';
  }

  // ───────────────────────── Guardar cambios ─────────────────────────
  function needWrite() {
    if (ctx.canWrite()) return true;
    ctx.askAuth(T('Para editar tarjetas desde el calendario, autoriza una vez el calendario.'));
    return false;
  }
  function setBusy(on) { busy += on ? 1 : -1; root.classList.toggle('cv-busy', busy > 0); }
  function save(method, path, body, apply, okMsg) {
    if (!needWrite()) { paint(); return Promise.resolve(false); }
    var backup = JSON.parse(JSON.stringify(card));
    if (apply) apply(card);
    paint(); ctx.onChange(card);
    setBusy(true);
    return ctx.api(method, path, body).then(function (res) {
      if (okMsg) ctx.toast(okMsg);
      return res || true;
    }).catch(function (err) {
      Object.keys(card).forEach(function (k) { delete card[k]; });
      Object.keys(backup).forEach(function (k) { card[k] = backup[k]; });
      paint(); ctx.onChange(card);
      ctx.toast(T('No se pudo guardar: {e}', { e: err && err.message ? err.message : err }), true);
      return false;
    }).then(function (r) { setBusy(false); return r; });
  }

  // ───────────────────────── Pintado ─────────────────────────
  var ignoreWarn = {};
  function normS(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function listName(id) { return ((ctx.lists() || []).filter(function (l) { return l.id === id; })[0] || {}).name || ''; }
  function sameDay(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  function relDay(d) {
    var a = new Date(); a.setHours(0, 0, 0, 0);
    var b = new Date(d); b.setHours(0, 0, 0, 0);
    var n = Math.round((b - a) / 864e5);
    return n === 0 ? T('hoy') : n === 1 ? T('mañana') : n === -1 ? T('ayer') : n > 0 ? T('en {n} días', { n: n }) : T('hace {n} días', { n: -n });
  }
  function fmtLong(iso, withTime) {
    var d = new Date(iso), s = d.toLocaleDateString(ctx.locale, { weekday: 'short', day: 'numeric', month: 'short' });
    s = s.replace(',', '');
    s = s.charAt(0).toUpperCase() + s.slice(1);
    return withTime ? s + ' · ' + d.toLocaleTimeString(ctx.locale, { hour: '2-digit', minute: '2-digit', hour12: false }) : s;
  }
  // Líneas «Estado:» y «Publicación:» de la descripción que no cuadran con la tarjeta.
  var RE_EST = /(Estado[\s*_]*:[\s*_]*)(.*)$/i, RE_PUB = /(Publicaci[oó]n[\s*_]*:[\s*_]*)(.*)$/i;
  function descIssues(c) {
    var out = [], lines = String(c.desc || '').split('\n');
    lines.forEach(function (l, i) {
      var m;
      if ((m = l.match(RE_EST)) && /^\W*\**\s*estado/i.test(l.replace(/\*/g, ''))) {
        var v = m[2].replace(/[*_]/g, '').trim(), ln = listName(c.idList);
        if (v && ln && normS(v) !== normS(ln)) out.push({ kind: 'estado', line: i, from: v, to: ln });
      } else if ((m = l.match(RE_PUB)) && c.due && /^\W*\**\s*(fecha de )?publicaci/i.test(l.replace(/\*/g, ''))) {
        var d = m[2].replace(/[*_]/g, '').match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\D+(\d{1,2}):(\d{2}))?/);
        if (!d) return;
        var y = +d[3] < 100 ? 2000 + +d[3] : +d[3], due = new Date(c.due);
        var pd = new Date(y, +d[2] - 1, +d[1], d[4] != null ? +d[4] : due.getHours(), d[5] != null ? +d[5] : due.getMinutes());
        if (!sameDay(pd, due) || (d[4] != null && (pd.getHours() !== due.getHours() || pd.getMinutes() !== due.getMinutes()))) {
          out.push({ kind: 'pub', line: i, from: d[0], to: pad(due.getDate()) + '/' + pad(due.getMonth() + 1) + '/' + due.getFullYear() + ' ' + pad(due.getHours()) + ':' + pad(due.getMinutes()) });
        }
      }
    });
    return out;
  }
  function fixDesc(c, issues) {
    var lines = String(c.desc || '').split('\n');
    issues.forEach(function (x) {
      lines[x.line] = lines[x.line].replace(x.kind === 'estado' ? RE_EST : RE_PUB, function (all, pre) { return pre + x.to; });
    });
    return lines.join('\n');
  }
  function richText(t) {
    return esc(t).replace(/(^|\s)([#@][\wáéíóúñü.]+)/gi, '$1<span class="cv-tag">$2</span>').replace(/\n/g, '<br>');
  }
  function countEmoji(t) { return (String(t).match(/\p{Extended_Pictographic}/gu) || []).length; }
  function countTags(t) { return (String(t).match(/(^|\s)#[\wáéíóúñü]+/gi) || []).length; }
  function fmtN(n) { return n.toLocaleString(window.CalI18n.locale); }
  function actionsOf() { return (full && full.actions) || []; }
  function isComment(a) { return !a.type || a.type === 'commentCard'; }
  function actText(a) {
    var d = a.data || {}, who = '<b>' + esc((a.memberCreator || {}).fullName || T('Alguien')) + '</b>';
    switch (a.type) {
      case 'updateCard':
        if (d.listAfter) return T('{who} movió la tarjeta a <b>{list}</b>', { who: who, list: esc(d.listAfter.name) }) + (d.listBefore ? ' <span class="cv-muted">' + T('(desde {list})', { list: esc(d.listBefore.name) }) + '</span>' : '');
        if (d.card && 'dueComplete' in d.card) return T(d.card.dueComplete ? '{who} marcó la tarjeta como completada' : '{who} marcó la tarjeta como pendiente', { who: who });
        if (d.card && 'due' in d.card) return d.card.due ? T('{who} cambió la fecha a <b>{date}</b>', { who: who, date: esc(fmtLong(d.card.due, true)) }) : T('{who} quitó la fecha', { who: who });
        return T('{who} editó la tarjeta', { who: who });
      case 'addAttachmentToCard': return T('{who} adjuntó <b>{name}</b>', { who: who, name: esc((d.attachment || {}).name || T('un archivo')) });
      case 'createCard': return T('{who} creó la tarjeta', { who: who });
      case 'updateCheckItemStateOnCard': return T(d.checkItem && d.checkItem.state === 'complete' ? '{who} completó <b>{name}</b>' : '{who} desmarcó <b>{name}</b>', { who: who, name: esc((d.checkItem || {}).name || '') });
      default: return null;
    }
  }
  function fmtAgo(iso) {
    var d = new Date(iso), mins = Math.round((Date.now() - d) / 6e4);
    if (mins < 1) return T('ahora');
    if (mins < 60) return T('hace {n} min', { n: mins });
    if (sameDay(d, new Date())) return T('hoy {time}', { time: d.toLocaleTimeString(ctx.locale, { hour: '2-digit', minute: '2-digit', hour12: false }) });
    return fmtDateTime(iso);
  }

  function paint() {
    if (!card) return;
    var w = ctx.canWrite(), lists = ctx.lists(), board = ctx.board() || {};
    var checklists = (full && full.checklists) || card.checklists || [];
    var attachments = (full && full.attachments) || card.attachments || [];
    var nets = window.CalSocial ? CalSocial.detect(card) : [];
    if (!nets.length && sp.tab === 'preview') sp.tab = 'details';
    // Conservar borradores y desplazamiento al repintar
    var keep = {};
    root.querySelectorAll('[data-keep]').forEach(function (el) {
      keep[el.getAttribute('data-keep')] = el.isContentEditable ? { html: el.innerHTML, f: document.activeElement === el }
        : { v: el.value, f: document.activeElement === el, s: el.selectionStart };
    });
    var scr = {};
    ['.cv-main', '.cv-side-scroll', '.cv-conv', '.cv-files'].forEach(function (k) { var el = $(k); if (el) scr[k] = el.scrollTop; });

    var lab = card.labels || [];
    var stripBg = lab.length ? 'linear-gradient(90deg,' + lab.slice(0, 3).map(function (l) { return ctx.labelColor(l.color); }).join(',') + (lab.length === 1 ? ',' + ctx.labelColor(lab[0].color) : '') + ')' : 'var(--line)';
    var h = '<div class="cv-strip" style="background:' + stripBg + '"></div>';

    // Barra superior: tablero, navegación entre tarjetas del día y acciones
    var sib = ctx.siblings ? ctx.siblings(card) : null;
    // Cabecera compacta: título, navegación y acciones en una sola fila
    h += '<div class="cv-top">' + (w ? '<textarea class="cv-title" rows="1" data-f="name">' + esc(card.name) + '</textarea>'
           : '<h2 class="cv-title ro">' + esc(card.name) + '</h2>');
    if (sib && sib.ids.length > 1) {
      h += '<span class="cv-navc"><button data-act="nav" data-d="-1" title="' + T('Anterior (K)') + '"' + (sib.i === 0 ? ' disabled' : '') + '>‹</button>' +
        '<span>' + T('{i} de {n}', { i: sib.i + 1, n: sib.ids.length }) + ' · ' + esc(sib.label) + '</span>' +
        '<button data-act="nav" data-d="1" title="' + T('Siguiente (J)') + '"' + (sib.i === sib.ids.length - 1 ? ' disabled' : '') + '>›</button></span>';
    }
    if (!w) h += '<button class="btn primary cv-sm" data-act="auth">' + T('Autorizar edición') + '</button>';
    else if (card.due) h += '<button class="btn cv-sm ' + (card.dueComplete ? '' : 'primary') + '" data-act="toggle-done">' + (card.dueComplete ? T('↺ Pendiente') : T('✓ Completar')) + '</button>';
    h += '<button class="btn cv-sm" data-act="trello" title="' + T('Abrir en Trello') + '">Trello ↗</button>' +
      '<button class="btn cv-sm icon" data-act="copy" title="' + T('Copiar enlace') + '">🔗</button>' +
      (w ? '<button class="btn cv-sm icon" data-act="archive" title="' + T('Archivar tarjeta') + '" aria-label="' + T('Archivar tarjeta') + '">' +
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/></svg></button>' : '') +
      '<button class="cv-x" data-act="close" aria-label="' + T('Cerrar') + '" title="' + T('Cerrar (Esc)') + '">✕</button></div>';

    // Propiedades
    var lc = ctx.listColor ? ctx.listColor(card.idList) : 'var(--accent)';
    h += '<div class="cv-props">';
    h += '<span class="cv-pp"><span class="cv-k">' + T('Estado') + '</span><span class="cv-v">' + (w
      ? '<label class="cv-status" style="--lc:' + lc + '"><i></i><select data-f="idList">' + lists.map(function (l) {
          return '<option value="' + esc(l.id) + '"' + (l.id === card.idList ? ' selected' : '') + '>' + esc(l.name) + '</option>';
        }).join('') + '</select>▾</label>'
      : '<span class="cv-status" style="--lc:' + lc + '"><i></i>' + esc(listName(card.idList)) + '</span>') + '</span></span>';
    var dateLbl = nets.length ? T('Publicación') : T('Vencimiento');
    var rel = '';
    if (card.due) {
      if (card.dueComplete) rel = '<span class="cv-rel ok">' + T('✓ Completada') + '</span>';
      else if (new Date(card.due) < new Date()) rel = '<span class="cv-rel late">' + T('Vencida') + ' · ' + relDay(card.due) + '</span>';
      else rel = '<span class="cv-rel' + ((new Date(card.due) - new Date()) < 3 * 864e5 ? ' soon' : '') + '">' + relDay(card.due) + '</span>';
    }
    h += '<span class="cv-pp"><span class="cv-k">' + dateLbl + '</span><span class="cv-v cv-datev">' +
      (w ? '<button class="cv-chipbtn" data-act="date-pop">' + (card.due ? esc(fmtLong(card.due, true)) : T('Añadir fecha')) + ' ▾</button>'
         : '<span class="cv-chipbtn ro">' + (card.due ? esc(fmtLong(card.due, true)) : T('Sin fecha')) + '</span>') + rel +
      (card.start ? '<span class="cv-muted">' + T('Inicio:') + ' ' + esc(fmtLong(card.start, false)) + '</span>' : (w ? '<button class="cv-ghost" data-act="date-pop">' + T('+ inicio') + '</button>' : '')) +
      (w ? '<div class="cv-pop cv-datepop" data-pop="date" hidden>' +
        '<label>' + dateLbl + '<span><input type="date" data-d="due-d" value="' + toDateInput(card.due) + '"><input type="time" data-d="due-t" value="' + (card.due ? toLocalInput(card.due).slice(11) : pad(ctx.defaultHour) + ':00') + '"></span></label>' +
        '<label>' + T('Inicio') + '<span><input type="date" data-d="start-d" value="' + toDateInput(card.start) + '"></span></label>' +
        '<label class="cv-chk"><input type="checkbox" data-d="done"' + (card.dueComplete ? ' checked' : '') + '> ' + T('Completada') + '</label>' +
        '<div class="cv-pop-f"><button class="btn cv-sm" data-act="date-clear">' + T('Quitar fechas') + '</button><span class="cv-sp"></span>' +
        '<button class="btn cv-sm" data-act="pop-close">' + T('Cancelar') + '</button><button class="btn primary cv-sm" data-act="date-save">' + T('Guardar') + '</button></div></div>' : '') +
      '</span></span>';
    var mem = card.members || [];
    h += '<span class="cv-pp"><span class="cv-k">' + T('Responsable') + '</span><span class="cv-v cv-rel-pos">' +
      mem.map(function (m) { return '<span class="cv-person">' + avatar(m, 24) + (mem.length <= 2 ? esc((m.fullName || m.username || '').split(' ')[0]) : '') + '</span>'; }).join('') +
      (w ? '<button class="cv-add" data-act="pick-members" title="' + T('Responsables') + '">+</button>' : (mem.length ? '' : '<span class="cv-muted">—</span>'));
    if (w) {
      var memberIds = mem.map(function (m) { return m.id; });
      h += '<div class="cv-picker cv-pop" data-picker="members" hidden>' + (board.members || []).map(function (m) {
        return '<label class="cv-pick"><input type="checkbox" data-member="' + esc(m.id) + '"' +
          (memberIds.indexOf(m.id) !== -1 ? ' checked' : '') + '>' + avatar(m, 22) + esc(m.fullName || m.username) + '</label>';
      }).join('') + '</div>';
    }
    h += '</span></span>';
    h += '<span class="cv-pp"><span class="cv-k">' + T('Etiquetas') + '</span><span class="cv-v cv-rel-pos">' + lab.map(labelChip).join('') +
      (w ? '<button class="cv-add sq" data-act="pick-labels" title="' + T('Etiquetas') + '">+</button>' : (lab.length ? '' : '<span class="cv-muted">—</span>'));
    if (w) {
      var labelIds = lab.map(function (l) { return l.id; });
      h += '<div class="cv-picker cv-pop" data-picker="labels" hidden>' + (board.labels || []).map(function (l) {
        return '<label class="cv-pick"><input type="checkbox" data-label="' + esc(l.id) + '"' +
          (labelIds.indexOf(l.id) !== -1 ? ' checked' : '') + '>' + labelChip(l) + '</label>';
      }).join('') + '</div>';
    }
    h += '</span></span>';
    if (nets.length) {
      h += '<span class="cv-pp"><span class="cv-k">' + T('Redes') + '</span><span class="cv-v">' + nets.map(function (d) {
        return '<span class="cv-net"><span class="cv-ni n-' + d.net + '"></span>' + esc(d.label) + '</span>';
      }).join('') + '</span></span>';
    }
    var tot = 0, dn = 0;
    checklists.forEach(function (cl) { (cl.checkItems || []).forEach(function (it) { tot++; if (it.state === 'complete') dn++; }); });
    if (!tot && card.badges && card.badges.checkItems) { tot = card.badges.checkItems; dn = card.badges.checkItemsChecked || 0; }
    if (tot) {
      var pend = [];
      checklists.forEach(function (cl) { (cl.checkItems || []).forEach(function (it) { if (it.state !== 'complete') pend.push(it.name); }); });
      h += '<span class="cv-pp" title="' + esc(pend.length ? T('Pendiente:') + ' ' + pend.join(', ') : T('Todo hecho')) + '"><span class="cv-k">Checklist</span><span class="cv-v"><span class="cv-prog2"><i style="width:' + Math.round(dn * 100 / tot) + '%"></i></span><b>' + dn + '/' + tot + '</b></span></span>';
    }
    h += '</div>';

    // Aviso: la descripción contradice a la tarjeta
    var issues = ignoreWarn[card.id] ? [] : descIssues(card);
    if (issues.length) {
      // «Estado» y «Publicación» se citan tal cual: son las líneas que hay escritas en la descripción.
      h += '<div class="cv-warn">⚠️ <span>' + T('La descripción dice {a}, pero la tarjeta {b}.', { a: issues.map(function (x) {
        return '<b>«' + (x.kind === 'estado' ? 'Estado' : 'Publicación') + ': ' + esc(x.from) + '»</b>';
      }).join(T(' y ')), b: issues.map(function (x) {
        return x.kind === 'estado' ? T('está en <b>{x}</b>', { x: esc(x.to) }) : T('se publica el <b>{x}</b>', { x: esc(x.to) });
      }).join(T(' y ')) }) + '</span><span class="cv-sp"></span>' +
        (w ? '<button class="btn cv-sm" data-act="fix-desc">' + T('Actualizar descripción') + '</button>' : '') +
        '<button class="btn cv-sm ghost" data-act="ignore-warn">' + T('Ignorar') + '</button></div>';
    }

    // Pestañas
    var acts = actionsOf(), nComments = acts.filter(isComment).length;
    var nAct = acts.filter(function (a) { return isComment(a) || actText(a); }).length;
    h += '<div class="cv-tabs" role="tablist">' +
      '<button role="tab" class="cv-tab' + (sp.tab === 'details' ? ' on' : '') + '" data-act="cv-tab" data-tab="details">' + T('Contenido') + '</button>' +
      (nets.length ? '<button role="tab" class="cv-tab' + (sp.tab === 'preview' ? ' on' : '') + '" data-act="cv-tab" data-tab="preview">' + T('Vista previa en redes') + ' <span class="cv-tab-n">' + nets.length + '</span></button>' : '') +
      '<button role="tab" class="cv-tab' + (sp.tab === 'activity' ? ' on' : '') + '" data-act="cv-tab" data-tab="activity">' + T('Actividad') + (full ? ' <span class="cv-tab-n">' + nAct + '</span>' : '') + '</button>' +
      '<span class="cv-kb">' + (sib && sib.ids.length > 1 ? '<kbd>J</kbd><kbd>K</kbd> ' + T('tarjeta') + ' · ' : '') + '<kbd>Esc</kbd> ' + T('cerrar') + '</span></div>';

    h += '<div class="cv-body' + (sp.tab === 'preview' ? ' is-preview' : '') + '"><div class="cv-main">';
    if (sp.tab === 'preview') h += previewMain(nets, attachments);
    else if (sp.tab === 'activity') h += activityMain(acts);
    else h += '<div class="cv-files-top">' + filesSection(attachments, w) + '</div>' + contentMain(nets, checklists, w);
    h += '</div><aside class="cv-side">';
    h += sp.tab === 'preview' ? previewSide(nets, attachments, w) : filesAndConversation(attachments, acts, nComments, w, sp.tab === 'details');
    h += '</aside></div>';

    closeMention();
    root.querySelector('.cv').innerHTML = h;
    hydrateMedia(attachments);
    var ta = $('.cv-title');
    if (ta && ta.tagName === 'TEXTAREA') autosize(ta);
    Object.keys(keep).forEach(function (k) {
      var el = root.querySelector('[data-keep="' + k + '"]');
      if (!el) return;
      if (el.isContentEditable) { if (keep[k].html != null) el.innerHTML = keep[k].html; rteSync(el); if (keep[k].f) rteFocusEnd(el); return; }
      el.value = keep[k].v;
      if (el.tagName === 'TEXTAREA') autosize(el);
      if (keep[k].f) { el.focus(); try { el.setSelectionRange(keep[k].s, keep[k].s); } catch (e) {} }
    });
    root.querySelectorAll('.rte-ed').forEach(rteSync);
    Object.keys(scr).forEach(function (k) { var el = $(k); if (el) el.scrollTop = scr[k]; });
    var conv = $('.cv-conv');
    if (conv && sp.scrollConv) { conv.scrollTop = conv.scrollHeight; sp.scrollConv = false; }
  }

  // ───── Pestaña Contenido ─────
  function contentMain(nets, checklists, w) {
    var h = '', desc = card.desc || '';
    var sec = window.CalSocial ? CalSocial.sections(desc) : { list: [] };
    var copySecs = sec.list;
    // Copy
    if (copySecs.length || nets.length) {
      var gen = copySecs.filter(function (x) { return !x.net; })[0];
      var own = copySecs.filter(function (x) { return x.net; });
      var ownNets = own.map(function (x) { return x.net; });
      var usesGen = nets.filter(function (d) { return ownNets.indexOf(d.net) === -1; }).map(function (d) { return CalSocial.NETS[d.net].name; })
        .filter(function (v, i, a) { return a.indexOf(v) === i; });
      var missing = nets.map(function (d) { return d.net; }).filter(function (n, i, a) { return a.indexOf(n) === i && ownNets.indexOf(n) === -1; });
      h += '<section class="cv-sec"><div class="cv-sec-h"><h3>' + T('Copy') + '</h3><span class="cv-muted">' + T('Lo que se publica. Un bloque por red solo si cambia.') + '</span><span class="cv-sp"></span>';
      if (w && missing.length && gen) {
        h += '<label class="btn cv-sm cv-selbtn">' + T('+ Copy para otra red') + '<select data-act-sel="add-copy"><option value="">—</option>' + missing.map(function (n) {
          return '<option value="' + n + '">' + CalSocial.NETS[n].name + '</option>';
        }).join('') + '</select></label>';
      }
      h += '</div>';
      if (gen || sp.editCopy === 'gen') h += copyBlock(null, gen ? gen.text : '', usesGen, w, nets);
      else if (w) h += '<div class="cv-empty-copy">' + T('Esta tarjeta no tiene una sección de copy: la vista previa usa toda la descripción.') + ' <button class="btn cv-sm" data-act="copy-edit" data-net="gen">' + T('+ Crear copy') + '</button></div>';
      own.forEach(function (x) { h += copyBlock(x.net, x.text, [CalSocial.NETS[x.net].name], w, nets); });
      if (sp.editCopy && sp.editCopy !== 'gen' && ownNets.indexOf(sp.editCopy) === -1) {
        h += copyBlock(sp.editCopy, gen ? gen.text : '', [CalSocial.NETS[sp.editCopy].name], w, nets, true);
      }
      h += '</section>';
    }
    // Checklists
    checklists.forEach(function (cl) {
      var items = (cl.checkItems || []).slice().sort(function (a, b) { return a.pos - b.pos; });
      var done = items.filter(function (i) { return i.state === 'complete'; }).length;
      var pct = items.length ? Math.round(done * 100 / items.length) : 0;
      var members = (ctx.board() || {}).members || [];
      h += '<section class="cv-sec"><div class="cv-sec-h"><h3>' + esc(cl.name) + '</h3><span class="cv-muted">' + T('{i} de {n}', { i: done, n: items.length }) + '</span>' +
        '<span class="cv-prog2 wide"><i class="' + (pct === 100 ? 'full' : '') + '" style="width:' + pct + '%"></i></span></div>' +
        items.map(function (it) {
          var m = it.idMember && members.filter(function (x) { return x.id === it.idMember; })[0];
          var due = it.due ? new Date(it.due) : null, late = due && it.state !== 'complete' && due < new Date();
          return '<label class="cv-ck' + (it.state === 'complete' ? ' done' : '') + '"><input type="checkbox" data-check="' + esc(it.id) +
            '" data-cl="' + esc(cl.id) + '"' + (it.state === 'complete' ? ' checked' : '') + (w ? '' : ' disabled') + '><span class="cv-ck-l">' + mdInline(it.name) + '</span>' +
            '<span class="cv-ck-m">' + (m ? avatar(m, 18) : '') + (due ? '<span class="' + (late ? 'late' : '') + '">' + esc(relDay(it.due) === T('mañana') ? T('vence mañana') : fmtLong(it.due, false)) + '</span>' : '') + '</span></label>';
        }).join('') +
        (w ? '<form class="cv-additem" data-cl="' + esc(cl.id) + '"><input type="text" placeholder="' + T('+ Añadir un elemento') + '" data-keep="add-' + esc(cl.id) + '"></form>' : '') +
        '</section>';
    });
    if (!full && card.badges && card.badges.checkItems && !checklists.some(function (c) { return (c.checkItems || []).length; })) {
      h += '<section class="cv-sec"><div class="cv-muted">' + T('Checklist') + ': ' + card.badges.checkItemsChecked + '/' + card.badges.checkItems +
        (ctx.canWrite() ? '' : ' · ' + T('autoriza el calendario para ver los elementos')) + '</div></section>';
    }
    // Notas (la descripción sin las secciones de copy)
    var rest = copySecs.length ? CalSocial.removeSections(sec, copySecs).trim() : desc;
    h += '<section class="cv-sec"><div class="cv-sec-h"><h3>' + (copySecs.length ? T('Notas y briefing') : T('Descripción')) + '</h3><span class="cv-sp"></span>' +
      (w && !sp.editDesc ? '<button class="btn cv-sm" data-act="edit-desc">' + (copySecs.length ? T('Editar descripción completa') : T('Editar')) + '</button>' : '') + '</div>' +
      '<div class="cv-desc cv-md cv-notes" data-desc' + (sp.editDesc ? ' hidden' : '') + '>' + (rest ? md(rest) : '<span class="cv-muted">' + (w ? T('Añade notas, briefing o instrucciones…') : T('Sin descripción')) + '</span>') + '</div>' +
      (w ? '<div class="cv-desc-edit"' + (sp.editDesc ? '' : ' hidden') + '>' + (sp.editDesc ? rteHtml('desc', desc, T('Añade notas, briefing o instrucciones…'), 8) : '') +
        '<div class="cv-actions"><button class="btn primary cv-sm" data-act="save-desc">' + T('Guardar') + '</button>' +
        '<button class="btn cv-sm" data-act="cancel-desc">' + T('Cancelar') + '</button><span class="cv-muted">' + (copySecs.length ? T('El copy está en las secciones «Contenido / Copy» y «Copy · Red».') : '<kbd>⌘</kbd> <kbd>Enter</kbd> ' + T('guardar')) + '</span></div></div>' : '') +
      '</section>';
    return h;
  }
  function copyBlock(net, text, users, w, nets, isNew) {
    var key = net || 'gen', editing = sp.editCopy === key;
    var limit = Infinity;
    (net ? [net] : nets.map(function (d) { return d.net; })).forEach(function (n) { limit = Math.min(limit, CalSocial.NETS[n].limit); });
    if (!isFinite(limit)) limit = 2200;
    var t = CalSocial.plain(text);
    var h = '<div class="cv-copy' + (editing ? ' editing' : '') + '" data-copy="' + key + '"><div class="cv-copy-h">' +
      (net ? '<span class="cv-ni n-' + net + '"></span>' + esc(CalSocial.NETS[net].name) + ' <span class="cv-tagp">' + T('Personalizado') + '</span>'
           : T('General') + (users.length ? ' <span class="cv-muted">· ' + esc(users.join(T(' y '))) + '</span>' : '')) + '</div>';
    if (editing) {
      h += '<textarea class="cv-copy-ta" rows="4" data-keep="copy-' + key + '" data-copy-ta data-limit="' + limit + '">' + esc(text) + '</textarea>';
    } else {
      h += '<div class="cv-copy-tx">' + (t ? richText(t) : '<span class="cv-muted">' + T('Vacío') + '</span>') + '</div>';
    }
    h += '<div class="cv-copy-f"><span data-copy-count>' + fmtN(t.length) + ' / ' + fmtN(limit) + '</span><span>' + T('{n} hashtags', { n: countTags(t) }) + '</span>' +
      (countEmoji(t) ? '<span>' + T('{n} emoji', { n: countEmoji(t) }) + '</span>' : '') + '<span class="cv-sp"></span>';
    if (editing) {
      h += '<span class="cv-muted"><kbd>⌘</kbd> <kbd>Enter</kbd> ' + T('guardar') + '</span><button class="btn cv-sm" data-act="copy-cancel">' + T('Cancelar') + '</button>' +
        '<button class="btn primary cv-sm" data-act="copy-save" data-net="' + key + '">' + T('Guardar') + '</button>';
    } else {
      if (w) h += (net ? '<button class="cv-lnk muted" data-act="copy-reset" data-net="' + net + '">' + T('Usar el general') + '</button>' : '') +
        '<button class="cv-lnk" data-act="copy-edit" data-net="' + key + '">' + T('Editar') + '</button>';
      h += '<button class="cv-lnk" data-act="copy-clip" data-net="' + key + '">' + T('Copiar') + '</button>';
    }
    return h + '</div></div>';
  }

  // ───── Pestaña Actividad ─────
  function activityMain(acts) {
    if (!full) return '<div class="cv-muted">' + (ctx.canWrite() ? T('Cargando…') : T('Autoriza el calendario para ver la actividad.')) + '</div>';
    var list = acts.filter(function (a) { return isComment(a) || actText(a); });
    if (!list.length) return '<div class="cv-muted">' + T('Sin actividad todavía.') + '</div>';
    return '<div class="cv-log">' + list.map(function (a) {
      var m = a.memberCreator || {};
      if (isComment(a)) {
        return '<div class="cv-log-i" data-cmt="' + esc(a.id) + '">' + avatar(m, 26) + '<div><div class="cv-cmt-h"><strong>' + esc(m.fullName || '') + '</strong> ' + T('comentó') +
          '<span class="cv-muted">' + esc(fmtAgo(a.date)) + (a.data && a.data.edited ? ' · ' + T('editado') : '') + '</span>' + cmtTools(a) + '</div>' + cmtBody(a, 'cv-cmt-b') + '</div></div>';
      }
      return '<div class="cv-log-i act">' + avatar(m, 26) + '<div>' + actText(a) + ' <span class="cv-muted">· ' + esc(fmtAgo(a.date)) + '</span></div></div>';
    }).join('') + '</div>';
  }

  // ───── Columna derecha: archivos + conversación ─────
  function filesAndConversation(attachments, acts, nComments, w, noFiles) {
    var h = '<div class="cv-side-scroll cv-side-split' + (noFiles ? ' no-files' : '') + '">';
    if (!noFiles) h += filesSection(attachments, w);
    return h + conversation(acts, nComments, w);
  }
  // Archivos: en la pestaña Contenido van arriba de la columna izquierda; en Actividad, a la derecha.
  function filesSection(attachments, w) {
    var h = '';
    var canUp = w && ((upInfo && upInfo.ok) || bigToDrive()), myUps = uploads.filter(function (u) { return u.card === card.id; });
    h += '<section class="cv-files"><div class="cv-side-h"><h3>' + T('Archivos') + (attachments.length ? ' <span class="cv-muted">' + attachments.length + '</span>' : '') + '</h3><span class="cv-side-btns">' +
      (attachments.length > 1 ? '<button class="btn cv-sm" data-act="dl-all" title="' + T('Descargar todos los adjuntos') + '">' + T('⤓ Todo') + '</button>' : '') +
      (canUp ? '<button class="btn cv-sm" data-act="upload" title="' + T('Subir archivos') + '">' + T('+ Subir') + '</button>' : '') + '</span></div>';
    h += myUps.map(function (u) {
      return '<div class="cv-up' + (u.err ? ' err' : '') + '" data-up="' + u.id + '"><div class="cv-up-t"><span title="' + esc(u.name) + '">' + esc(u.name) + '</span>' +
        '<span class="cv-muted" data-up-pct>' + (u.err ? esc(u.err) : upLabel(u)) + '</span></div>' +
        (u.err ? '<button class="cv-sa-del" data-act="up-dismiss" data-up="' + u.id + '" aria-label="' + T('Quitar') + '">×</button>'
          : u.wait ? '<button class="btn primary cv-sm" data-act="drive-connect">' + T('Permitir subida') + '</button>' +
            '<button class="cv-sa-del" data-act="up-dismiss" data-up="' + u.id + '" aria-label="' + T('Cancelar') + '">×</button>'
          : '<div class="cv-up-bar"><i style="width:' + Math.round(u.pct * 100) + '%"></i></div>') + '</div>';
    }).join('');
    if (attachments.length) {
      var cov = card.cover && card.cover.idAttachment;
      // Más recientes primero, con la fecha en que se añadieron y «Último» en el más nuevo.
      var shown = attachments.slice().sort(function (x, y) { return attTime(y) - attTime(x); });
      var newest = shown.length > 1 ? shown[0].id : null;
      h += '<div class="cv-files-g">' + shown.map(function (a) {
        var k = kindOf(a), df = driveFile(a), ext = ((a.name || a.url || '').match(/\.([a-z0-9]{1,5})(\?|$)/i) || [, ''])[1].toUpperCase();
        var thumb = k === 'image' || df || k === 'video', vidFrame = k === 'video' && !df && !bestPreview(a);
        var open = k === 'image' ? 'lightbox' : df ? 'drive-view' : k === 'video' ? 'play-v' : 'open-url';
        var meta = a.bytes ? fmtBytes(a.bytes) : (a.drive || a.r2 ? '' : (a.isUpload === false ? T('Enlace') : ''));
        var when = attTime(a) ? fmtAdded(attTime(a)) : '';
        meta = [meta, when].filter(Boolean).join(' · ');
        var dl = a.drive && !driveDl(a)
          ? '<a class="cv-fa" href="' + esc(a.url) + '" target="_blank" rel="noopener" title="' + T('Abrir') + '">↗</a>'
          : viaWorker(a) || viaScriptDl(a) ? '<button class="cv-fa" data-act="dl-one" data-att="' + esc(a.id) + '" title="' + T('Descargar') + '">↓</button>'
          : '<a class="cv-fa" href="' + esc(dlUrl(a)) + '" target="_blank" rel="noopener" download="' + esc(a.name || '') + '" title="' + (a.r2 || driveDl(a) ? T('Descargar') : T('Para descargar: clic derecho → Guardar enlace como…')) + '">↓</a>';
        return '<div class="cv-file' + (a.id === cov ? ' is-cover' : '') + '">' +
          '<button class="cv-fth k-' + k + '" data-act="' + open + '" data-att="' + esc(a.id) + '" title="' + esc(a.name) + '">' +
          (vidFrame ? '<video data-media="' + esc(a.id) + '" data-size="thumb" muted playsinline preload="metadata" tabindex="-1"></video>'
            : thumb ? '<img data-media="' + esc(a.id) + '" data-size="thumb" alt="">' : '<span class="cv-fext">' + esc(ext || 'FILE') + '</span>') +
          (k === 'video' ? '<span class="cv-fplay">▶</span>' : '') + (a.id === cov ? '<span class="cv-fcov">' + T('Portada') + '</span>' : '') +
          (a.id === newest ? '<span class="cv-fnew">' + T('Último') + '</span>' : '') + '</button>' +
          '<div class="cv-fn" title="' + esc(a.name) + (attTime(a) ? '\n' + T('Añadido el {date}', { date: esc(fmtDateTime(new Date(attTime(a)).toISOString())) }) : '') + '">' + esc(a.name || a.url) + '<small>' + esc(meta) + '</small></div>' +
          '<div class="cv-facts">' + dl +
          (w && k === 'image' && a.isUpload !== false && !a.drive && a.id !== cov ? '<button class="cv-fa" data-act="set-cover" data-att="' + esc(a.id) + '" title="' + T('Usar como portada') + '">★</button>' : '') +
          (w ? '<button class="cv-fa del" data-act="del-att" data-att="' + esc(a.id) + '" title="' + T('Eliminar') + '" aria-label="' + T('Eliminar') + '">' +
            '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>' : '') +
          '</div></div>';
      }).join('') + '</div>';
    }
    if (canUp) h += '<div class="cv-drop" data-act="upload">' + T('Suelta archivos aquí o pega con <kbd>⌘V</kbd>') + '</div>';
    else if (!attachments.length) h += '<div class="cv-muted">' + T('Sin archivos.') + '</div>';
    h += '</section>';
    return h;
  }

  // Comentarios propios: se pueden editar y borrar (Trello solo deja hacerlo a quien los escribió).
  function isMine(a) {
    var me = ctx.me && ctx.me();
    if (!me || !me.id || String(a.id).indexOf('tmp') === 0) return false;
    return a.idMemberCreator === me.id || (a.memberCreator && a.memberCreator.id === me.id);
  }
  function cmtTools(a) {
    if (!ctx.canWrite() || !isMine(a) || sp.editCmt === a.id) return '';
    return '<span class="cv-cmt-tools"><button class="cv-lnk" data-act="cmt-edit" data-cmt="' + esc(a.id) + '">' + T('Editar') + '</button>' +
      '<button class="cv-lnk muted" data-act="cmt-del" data-cmt="' + esc(a.id) + '">' + T('Eliminar') + '</button></span>';
  }
  function cmtBody(a, cls) {
    if (sp.editCmt === a.id) {
      return '<div class="cv-cmt-edit">' + rteHtml('cmt-' + a.id, (a.data && a.data.text) || '', T('Comentario')) +
        '<div class="cv-actions"><button class="btn primary cv-sm" data-act="cmt-save" data-cmt="' + esc(a.id) + '">' + T('Guardar') + '</button>' +
        '<button class="btn cv-sm" data-act="cmt-cancel">' + T('Cancelar') + '</button><span class="cv-muted"><kbd>⌘</kbd> <kbd>Enter</kbd> ' + T('guardar') + '</span></div></div>';
    }
    return '<div class="' + cls + ' cv-md">' + md(a.data && a.data.text) + '</div>';
  }
  function actById(id) { return actionsOf().filter(function (a) { return a.id === id; })[0]; }
  function saveComment(id, ed) {
    var a = actById(id);
    if (!a || !ed) return;
    if (ed.querySelector('[data-cimg-up]')) { ctx.toast(T('Espera a que termine de subir la imagen')); return; }
    var txt = rteMd(ed);
    if (!txt) { deleteComment(id); return; }
    if (txt === ((a.data && a.data.text) || '')) { sp.editCmt = null; paint(); return; }
    if (!needWrite()) return;
    var old = a.data ? a.data.text : '';
    a.data = Object.assign({}, a.data, { text: txt, edited: true });
    sp.editCmt = null; paint(); setBusy(true);
    ctx.api('PUT', '/actions/' + id, { text: txt }).then(function () { ctx.toast(T('Comentario editado')); }).catch(function (err) {
      a.data.text = old; paint();
      ctx.toast(T('No se pudo editar el comentario: {e}', { e: err && err.message || err }), true);
    }).then(function () { setBusy(false); });
  }
  function deleteComment(id) {
    var a = actById(id);
    if (!a || !needWrite()) return;
    if (!confirm(T('¿Eliminar este comentario? No se puede deshacer.'))) return;
    var before = full.actions.slice();
    full.actions = full.actions.filter(function (x) { return x.id !== id; });
    if (sp.editCmt === id) sp.editCmt = null;
    paint(); setBusy(true);
    ctx.api('DELETE', '/actions/' + id).then(function () { ctx.toast(T('Comentario eliminado')); }).catch(function (err) {
      full.actions = before; paint();
      ctx.toast(T('No se pudo eliminar el comentario: {e}', { e: err && err.message || err }), true);
    }).then(function () { setBusy(false); });
  }

  // Conversación: comentarios y movimientos, del más antiguo al más reciente
  function conversation(acts, nComments, w) {
    var h = '<section class="cv-conv"><div class="cv-side-h"><h3>' + T('Conversación') + (full ? ' <span class="cv-muted">' + T(nComments === 1 ? '{n} comentario' : '{n} comentarios', { n: nComments }) + '</span>' : '') + '</h3></div>';
    if (full) {
      var list = acts.filter(function (a) { return isComment(a) || (a.type === 'updateCard' && a.data && a.data.listAfter) || a.type === 'addAttachmentToCard'; }).slice(0, 40).reverse();
      h += list.length ? list.map(function (a) {
        var m = a.memberCreator || {};
        if (!isComment(a)) return '<div class="cv-act">' + actText(a) + ' <span>· ' + esc(fmtAgo(a.date)) + '</span></div>';
        return '<div class="cv-msg" data-cmt="' + esc(a.id) + '">' + avatar(m, 28) + '<div><div class="cv-msg-h"><strong>' + esc(m.fullName || '') + '</strong><span class="cv-muted">' + esc(fmtAgo(a.date)) +
          (a.data && a.data.edited ? ' · ' + T('editado') : '') + '</span>' + cmtTools(a) + '</div>' + cmtBody(a, 'cv-bub') + '</div></div>';
      }).join('') : '<div class="cv-muted">' + T('Sin comentarios todavía.') + '</div>';
    } else if (!w) {
      h += '<div class="cv-muted">' + ((card.badges && card.badges.comments) ? T('{n} comentario(s).', { n: card.badges.comments }) + ' ' : '') + T('Autoriza el calendario para ver y escribir comentarios.') + '</div>';
    } else h += '<div class="cv-muted">' + T('Cargando…') + '</div>';
    h += '</section></div>';
    if (w) {
      h += '<form class="cv-comment">' + rteHtml('comment', '', T('Escribe un comentario… @ para mencionar')) +
        '<div class="cv-comment-f"><span class="cv-muted"><kbd>⌘</kbd> <kbd>Enter</kbd> ' + T('para enviar') + '</span><button class="btn primary cv-sm">' + T('Enviar') + '</button></div></form>';
    }
    return h;
  }

  // ───── Pestaña Vista previa en redes ─────
  function spOpts(attachments) {
    var board = ctx.board() || {};
    var bname = ((board && board.name) || T('Tu marca')).replace(/\s*\(.*?\)\s*/g, ' ').trim();
    return {
      card: card, attachments: attachments, slide: sp.slide, expanded: sp.expanded,
      kindOf: kindOf, bestPreview: bestPreview, esc: esc,
      when: card.due ? fmtDateTime(card.due) : T('Sin fecha'),
      whenShort: card.due ? new Date(card.due).toLocaleTimeString(ctx.locale, { hour: '2-digit', minute: '2-digit', hour12: false }) : '',
      account: {
        name: bname,
        handle: bname.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 24) || 'tumarca',
        initials: bname.split(/\s+/).map(function (x) { return x.charAt(0); }).join('').slice(0, 2).toUpperCase()
      }
    };
  }
  function curNet(nets) { return nets.filter(function (d) { return d.key === sp.net; })[0] || nets[0]; }
  function previewMain(nets, attachments) {
    var cur = curNet(nets), o = spOpts(attachments), one = sp.layout === 'one' || nets.length === 1;
    var media = attachments.filter(function (a) { return kindOf(a) !== 'file'; });
    var h = '<div class="pv-bar"><b>' + T('Cómo se verá') + '</b><span class="cv-muted">' + (media.length ? esc(media.map(function (a) { return a.name; }).slice(0, 2).join(', ')) + (media.length > 2 ? '…' : '') + ' · ' : T('Sin imagen ni vídeo') + ' · ') +
      esc(card.due ? fmtLong(card.due, true) : T('sin fecha')) + '</span><span class="cv-sp"></span>' +
      (nets.length > 1 ? '<div class="cv-seg"><button class="' + (one ? '' : 'on') + '" data-act="pv-layout" data-l="side">' + T('Lado a lado') + '</button><button class="' + (one ? 'on' : '') + '" data-act="pv-layout" data-l="one">' + T('Una a una') + '</button></div>' : '') + '</div>';
    if (one && nets.length > 1) {
      h += '<div class="sp-tabs">' + nets.map(function (d) {
        return '<button class="sp-tab' + (d.key === cur.key ? ' on' : '') + '" data-act="sp-net" data-net="' + d.key + '">' + esc(d.label) + '</button>';
      }).join('') + '</div>';
    }
    var show = one ? [cur] : nets;
    h += '<div class="pv-phones' + (one ? ' one' : '') + '">' + show.map(function (d) {
      var rv = CalSocial.review(Object.assign({}, o, { text: sp.draftNet === d.net ? sp.draft : null }), d.key);
      var bad = rv.filter(function (x) { return x.lvl !== 'ok'; }).length;
      var cp = CalSocial.copyFor(card.desc, d.net);
      return '<div class="pv-ph"><div class="sp-phone' + (d.key === cur.key && !one ? ' sel' : '') + '" data-act="sp-net" data-net="' + d.key + '" data-phone="' + d.key + '">' +
        CalSocial.phone(Object.assign({}, o, { text: sp.draftNet === d.net ? sp.draft : null }), d.key) + '</div>' +
        '<div class="pv-lab"><span class="cv-ni n-' + d.net + '"></span>' + esc(d.label) + '</div>' +
        '<div class="pv-st"><span>' + (cp.own ? T('Copy personalizado') : T('Copy general')) + '</span>' +
        (bad ? '<span class="w">⚠ ' + T(bad > 1 ? '{n} avisos' : '{n} aviso', { n: bad }) + '</span>' : '<span class="ok">' + T('✓ todo bien') + '</span>') + '</div></div>';
    }).join('') + '</div>';
    return h;
  }
  function previewSide(nets, attachments, w) {
    var cur = curNet(nets), net = cur.net, name = CalSocial.NETS[net].name, o = spOpts(attachments);
    var cp = CalSocial.copyFor(card.desc, net);
    var users = nets.filter(function (d) { return !CalSocial.copyFor(card.desc, d.net).own; }).map(function (d) { return CalSocial.NETS[d.net].name; })
      .filter(function (v, i, a) { return a.indexOf(v) === i; });
    var draft = sp.draftNet === net ? sp.draft : cp.text, dirty = sp.draftNet === net && sp.draft !== cp.text;
    var t = CalSocial.plain(draft), fold = CalSocial.NETS[net].fold, limit = CalSocial.NETS[net].limit;
    var h = '<div class="cv-side-scroll pv-side">';
    h += '<section><div class="cv-side-h"><h3>' + T('Copy para {name}', { name: esc(name) }) + '</h3>' +
      (w ? '<button class="switch' + (cp.own ? ' on' : '') + '" data-act="pv-own" role="switch" aria-checked="' + cp.own + '"><i></i>' + T('Personalizado') + '</button>' : '') + '</div>';
    h += '<p class="cv-muted pv-hint">' + (cp.own ? T('Solo para {name}. Las demás redes no cambian.', { name: esc(name) }) : T('Es el copy general') + (users.length > 1 ? T(': lo usan {list}', { list: esc(users.join(T(' y '))) }) : '') + '. ' + T('Activa «Personalizado» para cambiarlo solo en {name}.', { name: esc(name) })) + '</p>';
    if (w) h += '<textarea class="pv-ta" rows="6" data-pv-ta data-keep="pv-' + net + '" data-mention>' + esc(draft) + '</textarea>';
    else h += '<div class="cv-copy-tx">' + richText(t) + '</div>';
    h += '<div class="pv-meta"><span data-pv-count>' + fmtN(t.length) + ' / ' + fmtN(limit) + '</span><span>' + T('{n} hashtags', { n: countTags(t) }) + '</span><span class="cv-sp"></span>' +
      (dirty ? '<button class="btn cv-sm" data-act="pv-discard">' + T('Descartar') + '</button><button class="btn primary cv-sm" data-act="pv-save">' + T('Guardar') + '</button>' : '') + '</div>';
    if (t.length > fold && net !== 'x') {
      var cut = t.slice(0, fold).replace(/\s+\S*$/, '');
      h += '<div class="pv-fold"><span>' + T('En el feed se corta aquí:') + '</span> «…' + esc(cut.slice(-40)) + '» <b>… ' + T('más') + '</b></div>';
    }
    h += '</section>';
    var rv = CalSocial.review(Object.assign({}, o, { text: sp.draftNet === net ? sp.draft : null }), cur.key);
    h += '<section><div class="cv-side-h"><h3>' + T('Revisión antes de publicar') + '</h3></div><div class="pv-review">' + rv.map(function (x) {
      return '<div class="' + x.lvl + '"><span>' + (x.lvl === 'ok' ? '✓' : x.lvl === 'warn' ? '!' : '✕') + '</span>' + esc(x.text) + '</div>';
    }).join('') + '</div></section>';
    var media = attachments.filter(function (a) { return kindOf(a) !== 'file'; });
    var sched = (ctx.lists() || []).filter(function (l) { return /programad|publicad|scheduled/i.test(l.name) && l.id !== card.idList; })[0];
    h += '<section class="pv-acts"><button class="btn cv-sm" data-act="copy-clip" data-net="' + (cp.own ? net : 'gen') + '">' + T('⧉ Copiar copy') + '</button>' +
      (media.length ? '<button class="btn cv-sm" data-act="pv-dl">' + T(kindOf(media[0]) === 'video' ? '⤓ Descargar vídeo' : media.length > 1 ? '⤓ Descargar imágenes' : '⤓ Descargar imagen') + '</button>' : '') +
      (w && sched ? '<button class="btn cv-sm" data-act="pv-move" data-list="' + esc(sched.id) + '">→ ' + esc(sched.name) + '</button>' : '') + '</section>';
    return h + '</div>';
  }


  function autosize(ta) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }

  // ───────────────────────── Imágenes y vídeos ─────────────────────────
  var IMG_EXT = /\.(png|jpe?g|gif|webp|bmp|svg|avif|heic)(\?|$)/i, VID_EXT = /\.(mp4|mov|webm|m4v|ogv)(\?|$)/i;
  function kindOf(a) {
    var mt = (a.mimeType || '').toLowerCase();
    // El nombre y la URL por separado: la extensión tiene que estar al final de uno de los dos.
    var has = function (re) { return re.test(a.name || '') || re.test(a.url || ''); };
    if (mt.indexOf('image/') === 0 || (!mt && has(IMG_EXT)) || (mt === 'application/octet-stream' && has(IMG_EXT))) return 'image';
    if (mt.indexOf('video/') === 0 || (!mt && has(VID_EXT)) || (mt === 'application/octet-stream' && has(VID_EXT))) return 'video';
    return 'file';
  }
  // Enlace de descarga: los adjuntos subidos a Trello se descargan con tu sesión de Trello.
  function dlUrl(a) { return a.r2 ? a.url + '?dl=1' : driveDl(a) ? window.CalDrive.dlUrl(a.drive.id) : a.url; }
  // Adjuntos de Google Drive (js/drive.js): archivos con miniatura (no carpetas) y si se pueden descargar tal cual.
  function driveFile(a) { return !!(a.drive && a.drive.type !== 'folder'); }
  function driveDl(a) { return !!(a.drive && a.drive.type === 'file'); }
  function bigToDrive() { return !!(window.CalDrive && window.CalDrive.enabled()); }
  // Cuándo se añadió un adjunto: su fecha o, si no viene, la que lleva su id de Trello.
  function attTime(a) {
    var t = a && a.date ? Date.parse(a.date) : NaN;
    if (isNaN(t) && a && /^[0-9a-f]{24}$/i.test(a.id || '')) t = parseInt(a.id.slice(0, 8), 16) * 1000;
    return isNaN(t) ? 0 : t;
  }
  function fmtAdded(t) {
    var d = new Date(t), now = new Date(), day = 864e5;
    var start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var hm = d.toLocaleTimeString(ctx.locale, { hour: '2-digit', minute: '2-digit', hour12: false });
    if (t >= start) return T('hoy {time}', { time: hm });
    if (t >= start - day) return T('ayer {time}', { time: hm });
    return d.toLocaleDateString(ctx.locale, d.getFullYear() === now.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' + hm;
  }
  function fmtBytes(b) { return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  function bestPreview(a, minW) {
    var p = (a.previews || []).filter(function (x) { return x.url; }).sort(function (x, y) { return x.width - y.width; });
    if (!p.length) return null;
    var ok = p.filter(function (x) { return x.width >= (minW || 360); })[0];
    return ok || p[p.length - 1];
  }
  function urlFor(a, size) {
    if (a.drive && size === 'full' && kindOf(a) === 'image') return window.CalDrive.thumbUrl(a.drive.id, 2000);
    if (size === 'full' || kindOf(a) === 'video') return a.url;
    var p = bestPreview(a, size === 'cover' ? 700 : 360);
    return p ? p.url : a.url;
  }
  // Caché de URLs ya resueltas (los adjuntos subidos a Trello necesitan el token).
  var mediaCache = {};
  function resolveMedia(a, size) {
    var url = urlFor(a, size);
    if (mediaCache[url]) return mediaCache[url];
    var p = a.isUpload === false ? Promise.resolve(url) : ctx.mediaUrl(url, { w: size === 'full' ? 1600 : size === 'cover' ? 800 : 400, full: kindOf(a) === 'video' });
    mediaCache[url] = p.catch(function (err) { delete mediaCache[url]; throw err; });
    return mediaCache[url];
  }
  function attById(id) {
    var list = (full && full.attachments) || (card && card.attachments) || [];
    return list.filter(function (a) { return a.id === id; })[0];
  }
  // Carga un <img>/<video>: 1) la URL de Trello tal cual (usa tu sesión de Trello, como hace Trello),
  // 2) si falla y es un adjunto subido, descarga con el token. Llama a onFail si nada funciona.
  var directOk = {};
  function loadInto(el, a, size, onOk, onFail) {
    var url = urlFor(a, size), triedToken = false;
    function tryToken() {
      if (a.drive && !triedToken && window.CalDrive.viaScript()) {
        // Miniatura servida por el script de subidas (vale para quien no es dueño del archivo).
        triedToken = true;
        window.CalDrive.scriptThumb(a.drive.id, size === 'full' ? 1600 : size === 'cover' ? 800 : 400)
          .then(function (src) { el.src = src; }).catch(function () { onFail(); });
        return;
      }
      if (a.drive && !triedToken && window.CalDrive.hasToken()) {
        // El navegador no mandó la sesión de Google (p. ej. Safari dentro de Trello): miniatura vía API.
        triedToken = true;
        window.CalDrive.apiThumb(a.drive.id).then(function (src) { el.src = src; }).catch(function () { onFail(); });
        return;
      }
      if (triedToken || a.isUpload === false || !ctx.canWrite()) { onFail(); return; }
      triedToken = true;
      resolveMedia(a, size).then(function (src) { el.src = src; }).catch(function () { onFail(); });
    }
    el.onerror = function () { if (!triedToken) tryToken(); else onFail(); };
    el.onload = el.onloadeddata = function () { directOk[url] = true; onOk && onOk(); };
    el.src = mediaCacheSync[url] || url;
  }
  var mediaCacheSync = {};
  function hydrateCmtImgs() {
    root.querySelectorAll('img[data-cimg]').forEach(function (img) {
      if (img.getAttribute('data-ok') || img.classList.contains('loading')) return;
      var url = img.getAttribute('data-cimg');
      var a = attById(img.getAttribute('data-att')) ||
        { id: '', url: url, name: img.alt, mimeType: 'image/png', isUpload: /^https:\/\/(api\.)?trello\.com\//.test(url) };
      img.classList.add('loading'); img.classList.remove('failed');
      loadInto(img, a, 'cover',
        function () { img.classList.remove('loading'); img.setAttribute('data-ok', '1'); },
        function () {
          img.classList.remove('loading'); img.classList.add('failed');
          img.title = a.isUpload && !ctx.canWrite() ? T('Autoriza el calendario para ver la imagen') : T('No se pudo cargar la imagen');
        });
    });
  }
  function hydrateMedia(attachments) {
    hydrateCmtImgs();
    root.querySelectorAll('img[data-media], video[data-media]').forEach(function (img) {
      var a = attById(img.getAttribute('data-media'));
      if (!a) return;
      var box = img.parentNode;
      box.classList.add('loading');
      firstFrame(img);
      loadInto(img, a, img.getAttribute('data-size'),
        function () { box.classList.remove('loading'); },
        function () { mediaFail(img, a, a.isUpload !== false && !ctx.canWrite()); });
    });
  }
  // Vídeos de la vista previa: enseña el primer fotograma en cuanto hay datos.
  function firstFrame(v) {
    if (v.tagName !== 'VIDEO') return;
    v.addEventListener('loadedmetadata', function () { if (v.paused && v.currentTime === 0) { try { v.currentTime = 0.1; } catch (e) {} } }, { once: true });
  }
  function spCount(ta) {
    var c = $('[data-sp-count]'); if (c) c.textContent = T('{n} caracteres', { n: ta.value.trim().length.toLocaleString(window.CalI18n.locale) });
  }
  function mediaFail(img, a, needAuth) {
    var box = img.parentNode;
    if (!box) return;
    box.classList.remove('loading'); box.classList.add('failed');
    img.remove();
    if (!box.querySelector('.cv-miss')) {
      var s = document.createElement('span');
      s.className = 'cv-miss';
      s.textContent = needAuth ? T('Autoriza para ver') : T('Sin vista previa');
      box.insertBefore(s, box.firstChild);
    }
  }

  // Visor de Google Drive (vídeos, PDF, documentos…) a pantalla completa.
  var dv = null;
  function openDriveViewer(id) {
    var a = attById(id);
    if (!a || !a.drive) return;
    if (!dv) {
      dv = document.createElement('div');
      dv.className = 'cv-lb cv-dv';
      dv.innerHTML = '<div class="cv-dv-box"><div class="cv-dv-h"><span></span><a target="_blank" rel="noopener">' + T('Abrir en otra pestaña ↗') + '</a>' +
        '<button class="cv-lb-x" aria-label="' + T('Cerrar') + '">×</button></div><iframe allow="autoplay; fullscreen" allowfullscreen></iframe>' +
        '<p class="cv-dv-tip">' + T('¿No se ve? Ábrelo en otra pestaña. Los vídeos recién subidos tardan unos minutos en estar listos.') + '</p></div>';
      document.body.appendChild(dv);
      var closeDv = function () { dv.hidden = true; dv.querySelector('iframe').src = 'about:blank'; };
      dv.addEventListener('click', function (e) { if (e.target === dv || e.target.closest('.cv-lb-x')) closeDv(); });
      document.addEventListener('keydown', function (e) { if (dv && !dv.hidden && e.key === 'Escape') { e.stopPropagation(); closeDv(); } }, true);
    }
    dv.querySelector('.cv-dv-h span').textContent = a.name || T('Archivo');
    dv.querySelector('.cv-dv-h a').href = a.url;
    dv.querySelector('iframe').src = window.CalDrive.viewUrl(a.drive.id);
    dv.hidden = false;
  }

  function playVideo(id) {
    var a = attById(id), box = root.querySelector('[data-vid="' + id + '"]');
    if (!a || !box) return;
    var btn = box.querySelector('.cv-play');
    var v = document.createElement('video');
    v.controls = true; v.autoplay = true; v.playsInline = true; v.preload = 'metadata'; v.className = 'cv-video';
    btn.replaceWith(v);
    loadInto(v, a, 'full', null, function () {
      var p = document.createElement('div');
      p.className = 'cv-miss';
      p.innerHTML = T('No se pudo reproducir aquí.') + ' <a href="' + esc(a.url) + '" target="_blank" rel="noopener">' + T('Abrir el vídeo') + '</a>';
      v.replaceWith(p);
    });
  }

  // Visor a pantalla completa con navegación entre imágenes.
  var lb = null, lbList = [], lbIdx = 0;
  function openLightbox(id) {
    var list = ((full && full.attachments) || card.attachments || []).filter(function (a) { return kindOf(a) === 'image'; });
    lbList = list; lbIdx = Math.max(0, list.map(function (a) { return a.id; }).indexOf(id));
    if (!lb) {
      lb = document.createElement('div');
      lb.className = 'cv-lb';
      lb.innerHTML = '<button class="cv-lb-x" aria-label="' + T('Cerrar') + '">×</button><button class="cv-lb-p" aria-label="' + T('Anterior') + '">‹</button>' +
        '<figure><img alt=""><figcaption></figcaption></figure><button class="cv-lb-n" aria-label="' + T('Siguiente') + '">›</button>';
      document.body.appendChild(lb);
      lb.addEventListener('click', function (e) {
        if (e.target.closest('.cv-lb-p')) showLb(lbIdx - 1);
        else if (e.target.closest('.cv-lb-n')) showLb(lbIdx + 1);
        else if (e.target.closest('.cv-lb-x') || e.target === lb || e.target.tagName === 'FIGURE') closeLightbox();
      });
      document.addEventListener('keydown', function (e) {
        if (!lb || lb.hidden) return;
        if (e.key === 'Escape') { e.stopPropagation(); closeLightbox(); }
        else if (e.key === 'ArrowLeft') showLb(lbIdx - 1);
        else if (e.key === 'ArrowRight') showLb(lbIdx + 1);
      }, true);
    }
    lb.hidden = false;
    showLb(lbIdx);
  }
  function showLb(i) {
    if (!lbList.length) return;
    lbIdx = (i + lbList.length) % lbList.length;
    var a = lbList[lbIdx], img = lb.querySelector('img'), cap = lb.querySelector('figcaption');
    lb.querySelector('.cv-lb-p').hidden = lb.querySelector('.cv-lb-n').hidden = lbList.length < 2;
    cap.innerHTML = esc(a.name) + (lbList.length > 1 ? ' · ' + (lbIdx + 1) + '/' + lbList.length : '') +
      ' · <a href="' + esc(a.url) + '" target="_blank" rel="noopener">' + T('Abrir original') + '</a>';
    img.removeAttribute('src'); lb.classList.add('loading');
    loadInto(img, a, 'full', function () { lb.classList.remove('loading'); }, function () {
      lb.classList.remove('loading');
      cap.innerHTML = esc(a.name) + ' · ' + T('No se pudo mostrar') + ' · <a href="' + esc(a.url) + '" target="_blank" rel="noopener">' + T('Abrir original') + '</a>';
    });
  }
  function closeLightbox() { if (lb) lb.hidden = true; }

  // ───────────────────────── @menciones ─────────────────────────
  // Trello notifica a quien aparezca como @usuario en un comentario: aquí sugerimos los miembros del tablero.
  function normTxt(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function memberByUsername(u) {
    if (!ctx) return null;
    u = String(u).toLowerCase();
    return ((ctx.board() || {}).members || []).filter(function (m) { return (m.username || '').toLowerCase() === u; })[0] || null;
  }
  var mm = { menu: null, ta: null, start: 0, items: [], sel: 0 };
  function mentionCandidates(q) {
    q = normTxt(q);
    var cardIds = (card && card.members || []).map(function (m) { return m.id; });
    var list = ((ctx.board() || {}).members || []).filter(function (m) { return m.username; }).map(function (m) {
      return { username: m.username, fullName: m.fullName || m.username, m: m, onCard: cardIds.indexOf(m.id) !== -1 };
    });
    list.sort(function (a, b) { return (b.onCard - a.onCard) || a.fullName.localeCompare(b.fullName); });
    list = list.concat([
      { username: 'card', fullName: T('Todos los miembros de la tarjeta'), special: true },
      { username: 'board', fullName: T('Todos los miembros del tablero'), special: true }
    ]);
    if (!q) return list.slice(0, 8);
    return list.filter(function (x) {
      var words = normTxt(x.fullName).split(/\s+/);
      return normTxt(x.username).indexOf(q) === 0 || words.some(function (w) { return w.indexOf(q) === 0; }) ||
        normTxt(x.fullName).indexOf(q) !== -1;
    }).slice(0, 8);
  }
  function closeMention() {
    if (mm.menu) mm.menu.remove();
    mm.menu = null; mm.ta = null; mm.items = [];
  }
  // Texto antes del cursor: en un <textarea> o en el editor visual (nodo de texto donde está el cursor).
  function caretCtx(ta) {
    if (!ta.isContentEditable) return ta.selectionStart === ta.selectionEnd ? { before: ta.value.slice(0, ta.selectionStart), caret: ta.selectionStart } : null;
    var s = window.getSelection();
    if (!s.rangeCount || !s.isCollapsed) return null;
    var r = s.getRangeAt(0), n = r.startContainer;
    if (n.nodeType !== 3 || !ta.contains(n)) return null;
    return { before: n.nodeValue.slice(0, r.startOffset), caret: r.startOffset, node: n, rect: r.getBoundingClientRect() };
  }
  function updateMention(ta) {
    var cx = caretCtx(ta);
    if (!cx) { closeMention(); return; }
    var caret = cx.caret;
    var m = cx.before.replace(/\u00a0/g, ' ').match(/(^|[\s(])@([\w.\-\u00C0-\u017F]{0,30})$/);
    if (!m) { closeMention(); return; }
    var items = mentionCandidates(m[2]);
    if (!items.length) { closeMention(); return; }
    if (mm.ta !== ta || !mm.menu) {
      closeMention();
      mm.menu = document.createElement('div');
      mm.menu.className = 'cv-mmenu'; mm.menu.setAttribute('role', 'listbox');
      mm.menu.addEventListener('mousedown', function (e) {
        var it = e.target.closest('[data-i]');
        if (!it) return;
        e.preventDefault(); pickMention(+it.getAttribute('data-i'));
      });
      ta.parentNode.style.position = 'relative';
      ta.parentNode.appendChild(mm.menu);
    }
    mm.ta = ta; mm.start = caret - m[2].length - 1; mm.items = items; mm.node = cx.node || null;
    if (mm.sel >= items.length) mm.sel = 0;
    if (cx.rect && cx.rect.height) {
      var pr = ta.parentNode.getBoundingClientRect();
      mm.menu.style.top = (cx.rect.bottom - pr.top + 4) + 'px';
      mm.menu.style.left = Math.max(0, Math.min(cx.rect.left - pr.left - 8, pr.width - 240)) + 'px';
    } else {
      mm.menu.style.top = (ta.offsetTop + ta.offsetHeight + 2) + 'px';
      mm.menu.style.left = ta.offsetLeft + 'px';
    }
    renderMention();
    // Sin sitio debajo (caja de comentarios al pie): se abre hacia arriba.
    if (cx.rect && cx.rect.height && cx.rect.bottom + mm.menu.offsetHeight + 8 > window.innerHeight) {
      mm.menu.style.top = (cx.rect.top - ta.parentNode.getBoundingClientRect().top - mm.menu.offsetHeight - 4) + 'px';
    }
  }
  function renderMention() {
    mm.menu.innerHTML = '<div class="cv-mmenu-h">' + T('Mencionar') + '</div>' + mm.items.map(function (x, i) {
      var av = x.special ? '<span class="cv-av" style="width:24px;height:24px">@</span>' : avatar(x.m, 24);
      return '<div class="cv-mitem' + (i === mm.sel ? ' sel' : '') + '" role="option" data-i="' + i + '">' + av +
        '<span class="cv-mname">' + esc(x.fullName) + '</span><span class="cv-muser">@' + esc(x.username) + '</span></div>';
    }).join('');
  }
  function pickMention(i) {
    var x = mm.items[i], ta = mm.ta;
    if (!x || !ta) return;
    if (ta.isContentEditable) {
      var cx = caretCtx(ta);
      if (!cx || cx.node !== mm.node) { closeMention(); return; }
      var r = document.createRange();
      r.setStart(cx.node, mm.start); r.setEnd(cx.node, cx.caret);
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      document.execCommand('insertText', false, '@' + x.username + '\u00a0');
      closeMention(); ta.focus();
      return;
    }
    var caret = ta.selectionStart, ins = '@' + x.username + ' ';
    ta.value = ta.value.slice(0, mm.start) + ins + ta.value.slice(caret);
    var pos = mm.start + ins.length;
    ta.setSelectionRange(pos, pos);
    closeMention();
    ta.focus();
  }

  // ───────────────────────── Eventos ─────────────────────────
  function bind() {
    root.addEventListener('click', function (e) {
      if (e.target === root) { close(); return; }
      var ci = e.target.closest && e.target.closest('img.cv-cimg');
      if (ci && !ci.closest('.rte-ed')) {
        var cia = attById(ci.getAttribute('data-att'));
        if (cia) openLightbox(cia.id); else window.open(ci.getAttribute('data-cimg'), '_blank', 'noopener');
        return;
      }
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (b.tagName === 'SELECT') return;
      if (act !== 'date-pop' && act !== 'pick-members' && act !== 'pick-labels' && !b.closest('.cv-pop')) closePops();
      if (act === 'close') close();
      else if (act === 'nav') navCard(+b.getAttribute('data-d'));
      else if (act === 'date-pop') { var dp = $('[data-pop="date"]'); if (dp) { var was = dp.hidden; closePops(); dp.hidden = !was; } }
      else if (act === 'pop-close') closePops();
      else if (act === 'date-save' || act === 'date-clear') saveDates(act === 'date-clear');
      else if (act === 'fix-desc') {
        var nd0 = fixDesc(card, descIssues(card));
        save('PUT', '/cards/' + card.id, { desc: nd0 }, function (c) { c.desc = nd0; }, T('Descripción actualizada'));
      }
      else if (act === 'ignore-warn') { ignoreWarn[card.id] = true; paint(); }
      else if (act === 'copy-edit') {
        if (!needWrite()) return;
        sp.editCopy = b.getAttribute('data-net'); paint();
        var cta = $('[data-copy-ta]'); if (cta) { cta.focus(); autosize(cta); }
      }
      else if (act === 'copy-cancel') { sp.editCopy = null; paint(); }
      else if (act === 'copy-save') saveCopy(b.getAttribute('data-net'), $('[data-copy-ta]').value);
      else if (act === 'copy-reset') {
        var rn = b.getAttribute('data-net');
        if (!confirm(T('¿Quitar el copy propio de {name} y volver a usar el copy general?', { name: CalSocial.NETS[rn].name }))) return;
        saveCopy(rn, '');
      }
      else if (act === 'copy-clip') {
        var cn = b.getAttribute('data-net'), ctext = CalSocial.copyFor(card.desc, cn === 'gen' ? null : cn).text;
        if (sp.tab === 'preview' && sp.draftNet && (cn === 'gen' || cn === sp.draftNet)) ctext = sp.draft;
        clip(CalSocial.plain(ctext), T('Copy copiado'));
      }
      else if (act === 'set-cover') {
        var cid0 = b.getAttribute('data-att');
        save('PUT', '/cards/' + card.id, { idAttachmentCover: cid0 }, function (c) { c.cover = Object.assign({}, c.cover || {}, { idAttachment: cid0 }); }, T('Portada cambiada'));
      }
      else if (act === 'play-v') openVideo(b.getAttribute('data-att'));
      else if (act === 'open-url') { var ua = attById(b.getAttribute('data-att')); if (ua) window.open(ua.url, '_blank', 'noopener'); }
      else if (act === 'pv-layout') { sp.layout = b.getAttribute('data-l'); try { localStorage.setItem('cal-pv-layout', sp.layout); } catch (e2) {} paint(); }
      else if (act === 'pv-own') togglePvOwn();
      else if (act === 'pv-save') savePv();
      else if (act === 'pv-discard') { sp.draftNet = null; sp.draft = null; paint(); }
      else if (act === 'pv-dl') pvDownload();
      else if (act === 'pv-move') { var lid0 = b.getAttribute('data-list'); save('PUT', '/cards/' + card.id, { idList: lid0 }, function (c) { c.idList = lid0; }, T('Tarjeta movida')); }
      else if (act === 'trello') ctx.openInTrello(card);
      else if (act === 'auth') ctx.askAuth(T('Autoriza una vez el calendario para editar tarjetas.'));
      else if (act === 'copy') copyLink();
      else if (act === 'cv-tab') { sp.tab = b.getAttribute('data-tab'); paint(); }
      else if (act === 'dl-all') downloadAll();
      else if (act === 'upload') pickFiles();
      else if (act === 'drive-view') openDriveViewer(b.getAttribute('data-att'));
      else if (act === 'drive-connect') connectDrive();
      else if (act === 'up-dismiss') { var uid = b.getAttribute('data-up'); uploads = uploads.filter(function (x) { return x.id !== uid; }); paint(); }
      else if (act === 'dl-one') { var oa = attById(b.getAttribute('data-att')); if (oa) { if (viaWorker(oa)) workerDownload([oa], false); else scriptDownload([oa]); } }
      else if (act === 'del-att') deleteAttachment(b.getAttribute('data-att'));
      else if (act === 'sp-net') {
        if (e.target.closest('[data-act]') !== b) return; // botones dentro del móvil (carrusel, vídeo)
        var nk = b.getAttribute('data-net');
        if (nk !== sp.net) { sp.net = nk; sp.slide = 0; sp.expanded = false; if (sp.draftNet && sp.draft === null) sp.draftNet = null; paint(); }
      }
      else if (act === 'sp-play') { if (b.paused) b.play().catch(function () {}); else b.pause(); b.parentNode.classList.toggle('playing', !b.paused); }
      else if (act === 'sp-edit') {
        if (!needWrite()) return;
        sp.editing = true; paint();
        var sta = $('[data-sp-copy]'); if (sta) { sta.focus(); spCount(sta); }
      }
      else if (act === 'sp-cancel') { sp.editing = false; paint(); }
      else if (act === 'sp-save' || act === 'sp-reset') {
        var cur = CalSocial.current(card, sp.net), nm = CalSocial.NETS[cur.net].name;
        if (act === 'sp-reset' && !confirm(T('¿Quitar el copy propio de {name} y volver a usar el copy general?', { name: nm }))) return;
        var val = act === 'sp-save' ? $('[data-sp-copy]').value : '';
        var nd = CalSocial.setCopy(card.desc || '', cur.net, val);
        sp.editing = false;
        save('PUT', '/cards/' + card.id, { desc: nd }, function (c) { c.desc = nd; },
          val.trim() ? T('Copy de {name} guardado', { name: nm }) : T('Ahora {name} usa el copy general', { name: nm }));
      }
      else if (act === 'sp-slide') { sp.slide = +b.getAttribute('data-to'); paint(); }
      else if (act === 'sp-more') { sp.expanded = true; paint(); }
      else if (act === 'lightbox') openLightbox(b.getAttribute('data-att'));
      else if (act === 'play') playVideo(b.getAttribute('data-att'));
      else if (act === 'play-side') {
        if (sp.tab !== 'details') { sp.tab = 'details'; paint(); }
        var vid = root.querySelector('[data-vid="' + b.getAttribute('data-att') + '"]');
        if (vid) { vid.scrollIntoView({ behavior: 'smooth', block: 'center' }); playVideo(b.getAttribute('data-att')); }
      }
      else if (act === 'pick-members' || act === 'pick-labels') {
        var p = $('[data-picker="' + act.slice(5) + '"]');
        if (p) { var wasH = p.hidden; closePops(); p.hidden = !wasH; }
      } else if (act === 'edit-desc') {
        if (!needWrite()) return;
        sp.editDesc = true; paint();
        rteFocusEnd($('[data-keep="desc"]'));
      } else if (act === 'cancel-desc') { var kd = $('[data-keep="desc"]'); if (kd) kd.removeAttribute('data-keep'); sp.editDesc = false; paint(); }
      else if (act === 'save-desc') saveDesc();
      else if (act === 'cmt-edit') {
        if (!needWrite()) return;
        sp.editCmt = b.getAttribute('data-cmt'); paint();
        rteFocusEnd($('[data-keep="cmt-' + sp.editCmt + '"]'));
      }
      else if (act === 'cmt-cancel') { sp.editCmt = null; paint(); }
      else if (act === 'cmt-save') { var cid = b.getAttribute('data-cmt'); saveComment(cid, $('[data-keep="cmt-' + cid + '"]')); }
      else if (act === 'cmt-del') deleteComment(b.getAttribute('data-cmt'));
      else if (act === 'archive') archiveCard();
      else if (act === 'toggle-done') {
        var nv = !card.dueComplete;
        save('PUT', '/cards/' + card.id, { dueComplete: nv }, function (c) { c.dueComplete = nv; });
      }
    });

    root.addEventListener('change', function (e) {
      var el = e.target, f = el.getAttribute('data-f');
      if (el.getAttribute('data-act-sel') === 'add-copy' && el.value) {
        if (!needWrite()) return;
        sp.editCopy = el.value; paint();
        var nta = $('[data-copy-ta]'); if (nta) { nta.focus(); autosize(nta); }
        return;
      }
      if (f === 'idList') {
        var v = el.value;
        save('PUT', '/cards/' + card.id, { idList: v }, function (c) { c.idList = v; }, T('Tarjeta movida'));
      } else if (f === 'due') {
        var due = el.value ? new Date(el.value).toISOString() : null;
        save('PUT', '/cards/' + card.id, { due: due }, function (c) { c.due = due; if (!due) c.dueComplete = false; });
      } else if (f === 'start') {
        var st = null;
        if (el.value) { var p = el.value.split('-'); st = new Date(+p[0], +p[1] - 1, +p[2], ctx.defaultHour).toISOString(); }
        save('PUT', '/cards/' + card.id, { start: st }, function (c) { c.start = st; });
      } else if (f === 'dueComplete') {
        var dc = el.checked;
        save('PUT', '/cards/' + card.id, { dueComplete: dc }, function (c) { c.dueComplete = dc; });
      } else if (el.hasAttribute('data-label')) {
        var lid = el.getAttribute('data-label'), lab = (ctx.board().labels || []).filter(function (l) { return l.id === lid; })[0];
        if (el.checked) {
          save('POST', '/cards/' + card.id + '/idLabels', { value: lid }, function (c) { c.labels = (c.labels || []).concat([lab]); })
            .then(reopenPicker('labels'));
        } else {
          save('DELETE', '/cards/' + card.id + '/idLabels/' + lid, null, function (c) {
            c.labels = (c.labels || []).filter(function (l) { return l.id !== lid; });
          }).then(reopenPicker('labels'));
        }
        reopenPicker('labels')();
      } else if (el.hasAttribute('data-member')) {
        var mid = el.getAttribute('data-member'), mem = (ctx.board().members || []).filter(function (m) { return m.id === mid; })[0];
        if (el.checked) {
          save('POST', '/cards/' + card.id + '/idMembers', { value: mid }, function (c) { c.members = (c.members || []).concat([mem]); });
        } else {
          save('DELETE', '/cards/' + card.id + '/idMembers/' + mid, null, function (c) {
            c.members = (c.members || []).filter(function (m) { return m.id !== mid; });
          });
        }
        reopenPicker('members')();
      } else if (el.hasAttribute('data-check')) {
        var iid = el.getAttribute('data-check'), state = el.checked ? 'complete' : 'incomplete';
        setCheck(iid, state);
        save('PUT', '/cards/' + card.id + '/checkItem/' + iid, { state: state }, null).then(function (ok) {
          if (!ok) setCheck(iid, state === 'complete' ? 'incomplete' : 'complete');
        });
      }
    });

    // Título: guardar al salir o con Enter
    root.addEventListener('keydown', function (e) {
      if (mm.menu && e.target === mm.ta) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          mm.sel = (mm.sel + (e.key === 'ArrowDown' ? 1 : -1) + mm.items.length) % mm.items.length;
          renderMention(); return;
        }
        if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickMention(mm.sel); return; }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMention(); return; }
      }
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.target.hasAttribute && e.target.hasAttribute('data-copy-ta')) {
        e.preventDefault(); saveCopy(sp.editCopy, e.target.value); return;
      }
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.target.hasAttribute && e.target.hasAttribute('data-pv-ta')) {
        e.preventDefault(); savePv(); return;
      }
      if ((e.key === 'j' || e.key === 'k') && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.isContentEditable && !e.target.matches('input, textarea, select')) {
        e.preventDefault(); navCard(e.key === 'j' ? 1 : -1); return;
      }
      if (e.target.classList && e.target.classList.contains('rte-ed') && (e.metaKey || e.ctrlKey)) {
        var key = e.target.getAttribute('data-keep') || '';
        if (e.key === 'k' || e.key === 'K') { e.preventDefault(); rteCmd(e.target, 'link'); return; }
        if (e.key === 'Enter' && key === 'desc') { e.preventDefault(); saveDesc(); return; }
        if (e.key === 'Enter' && key.indexOf('cmt-') === 0) { e.preventDefault(); saveComment(key.slice(4), e.target); return; }
      }
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.target.closest && e.target.closest('.cv-comment')) {
        e.preventDefault();
        var f = e.target.closest('.cv-comment');
        if (f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
        return;
      }
      if (e.target.classList.contains('cv-title') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
      if (e.key === 'Escape') {
        if (lb && !lb.hidden) return;
        e.stopPropagation();
        if (root.querySelector('.cv-pop:not([hidden])')) { closePops(); return; }
        if (sp.editCopy && e.target.hasAttribute && e.target.hasAttribute('data-copy-ta')) { sp.editCopy = null; paint(); return; }
        if (e.target.isContentEditable) { var rm = e.target.closest('.rte').querySelector('.rte-menu'); if (rm && !rm.hidden) { rm.hidden = true; return; } }
        if (e.target.matches('textarea, input') || e.target.isContentEditable) e.target.blur(); else close();
      }
    });
    // Barra de formato: mousedown para no perder la selección del texto.
    root.addEventListener('mousedown', function (e) {
      var tb = e.target.closest && e.target.closest('[data-rte-cmd]');
      if (!tb) return;
      e.preventDefault();
      var ed = tb.closest('.rte').querySelector('.rte-ed');
      rteCmd(ed, tb.getAttribute('data-rte-cmd'), tb);
    });
    // Pegar: solo texto, sin estilos de otras webs.
    root.addEventListener('paste', function (e) {
      var ped = e.target.closest && e.target.closest('.rte-ed');
      if (!ped) return;
      var dt = e.clipboardData, txt = dt && dt.getData('text/plain');
      var pimgs = [].slice.call((dt && dt.files) || []).filter(isImgFile);
      if (pimgs.length && isCmtEd(ped)) { e.preventDefault(); e.stopPropagation(); cmtImages(ped, pimgs); return; }
      if (!txt || (dt.files && dt.files.length)) return;
      e.preventDefault(); e.stopPropagation();
      document.execCommand('insertText', false, txt);
    }, true);
    root.addEventListener('input', function (e) {
      if (e.target.classList.contains('rte-ed')) rteSync(e.target);
      if (e.target.classList.contains('cv-title')) autosize(e.target);
      if (e.target.hasAttribute && e.target.hasAttribute('data-sp-copy')) spCount(e.target);
      if (e.target.hasAttribute && e.target.hasAttribute('data-copy-ta')) {
        autosize(e.target);
        var cc = e.target.closest('.cv-copy').querySelector('[data-copy-count]'), pl = CalSocial.plain(e.target.value);
        if (cc) { cc.textContent = fmtN(pl.length) + ' / ' + fmtN(+e.target.getAttribute('data-limit')); cc.classList.toggle('bad', pl.length > +e.target.getAttribute('data-limit')); }
      }
      if (e.target.hasAttribute && e.target.hasAttribute('data-pv-ta')) {
        var curK = curNet(CalSocial.detect(card));
        var wasClean = sp.draftNet !== curK.net || sp.draft === CalSocial.copyFor(card.desc, curK.net).text;
        sp.draftNet = curK.net; sp.draft = e.target.value;
        clearTimeout(pvTimer); pvTimer = setTimeout(livePreview, wasClean ? 0 : 200);
      }
      if (e.target.hasAttribute && e.target.hasAttribute('data-mention')) { mm.sel = mm.ta === e.target ? mm.sel : 0; updateMention(e.target); }
    });
    root.addEventListener('keyup', function (e) {
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') &&
          e.target.hasAttribute && e.target.hasAttribute('data-mention')) updateMention(e.target);
    });
    root.addEventListener('focusout', function (e) {
      if (mm.ta && e.target === mm.ta) setTimeout(function () { if (document.activeElement !== mm.ta) closeMention(); }, 120);
    });
    root.addEventListener('focusout', function (e) {
      if (!e.target.classList.contains('cv-title')) return;
      var v = e.target.value.replace(/\s+/g, ' ').trim();
      if (!v || v === card.name) { e.target.value = card.name; return; }
      save('PUT', '/cards/' + card.id, { name: v }, function (c) { c.name = v; });
    });

    root.addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target;
      if (f.classList.contains('cv-comment')) {
        var ced = f.querySelector('.rte-ed'), txt = ced ? rteMd(ced) : '';
        if (ced && ced.querySelector('[data-cimg-up]')) { ctx.toast(T('Espera a que termine de subir la imagen')); return; }
        if (!txt || !needWrite()) return;
        setBusy(true);
        ctx.api('POST', '/cards/' + card.id + '/actions/comments', { text: txt }).then(function (a) {
          full = full || {};
          full.actions = [a && a.id ? a : { id: 'tmp' + Date.now(), date: new Date().toISOString(), data: { text: txt }, memberCreator: ctx.me() || {} }]
            .concat(full.actions || []);
          var kc = root.querySelector('[data-keep="comment"]'); if (kc) kc.innerHTML = '';
          sp.scrollConv = true;
          paint();
          var nt = root.querySelector('.cv-comment .rte-ed');
          if (nt) nt.focus();
        }).catch(function (err) { ctx.toast(T('No se pudo comentar: {e}', { e: err && err.message || err }), true); })
          .then(function () { setBusy(false); });
      } else if (f.classList.contains('cv-additem')) {
        var name = f.querySelector('input').value.trim(), clId = f.getAttribute('data-cl');
        if (!name || !needWrite()) return;
        setBusy(true);
        ctx.api('POST', '/checklists/' + clId + '/checkItems', { name: name }).then(function (it) {
          var cl = ((full && full.checklists) || card.checklists || []).filter(function (c) { return c.id === clId; })[0];
          if (cl) { cl.checkItems = (cl.checkItems || []).concat([it && it.id ? it : { id: 'tmp' + Date.now(), name: name, state: 'incomplete', pos: 1e12 }]); }
          paint();
          var inp = root.querySelector('.cv-additem[data-cl="' + clId + '"] input');
          if (inp) inp.focus();
        }).catch(function (err) { ctx.toast(T('No se pudo añadir: {e}', { e: err && err.message || err }), true); })
          .then(function () { setBusy(false); });
      }
    });
  }

  function saveDesc() {
    var ed = $('[data-keep="desc"]');
    if (!ed) return;
    var v = rteMd(ed);
    ed.removeAttribute('data-keep');
    sp.editDesc = false;
    if (v === String(card.desc || '').trim()) { paint(); return; }
    save('PUT', '/cards/' + card.id, { desc: v }, function (c) { c.desc = v; }, T('Descripción guardada'));
  }
  // Archivar: la tarjeta desaparece del calendario (en Trello se puede recuperar desde «Elementos archivados»).
  function archiveCard() {
    if (!needWrite()) return;
    var c = card, name = c.name;
    c.closed = true;
    ctx.onChange(c);
    close();
    ctx.api('PUT', '/cards/' + c.id, { closed: true }).then(function () {
      ctx.toast(T('Tarjeta archivada: «{name}»', { name: name }), false, { label: T('Deshacer'), fn: function () {
        c.closed = false; ctx.onChange(c);
        ctx.api('PUT', '/cards/' + c.id, { closed: false }).then(function () { ctx.toast(T('Tarjeta recuperada')); })
          .catch(function (err) { c.closed = true; ctx.onChange(c); ctx.toast(T('No se pudo recuperar: {e}', { e: err && err.message || err }), true); });
      } });
    }).catch(function (err) {
      c.closed = false; ctx.onChange(c);
      ctx.toast(T('No se pudo archivar: {e}', { e: err && err.message || err }), true);
    });
  }
  function closePops() { root.querySelectorAll('.cv-pop').forEach(function (p) { p.hidden = true; }); }
  function navCard(d) {
    var sib = ctx.siblings && ctx.siblings(card);
    if (!sib) return;
    var id = sib.ids[sib.i + d];
    if (id) ctx.openCard(id);
  }
  function saveDates(clear) {
    var dd = clear ? '' : $('[data-d="due-d"]').value, dt = clear ? '' : $('[data-d="due-t"]').value;
    var sd = clear ? '' : $('[data-d="start-d"]').value, done = !clear && $('[data-d="done"]').checked;
    var due = null, start = null;
    if (dd) { var a = dd.split('-'), tm = (dt || pad(ctx.defaultHour) + ':00').split(':'); due = new Date(+a[0], +a[1] - 1, +a[2], +tm[0], +tm[1]).toISOString(); }
    if (sd) { var b2 = sd.split('-'); start = new Date(+b2[0], +b2[1] - 1, +b2[2], ctx.defaultHour).toISOString(); }
    var body = { due: due, start: start, dueComplete: due ? done : false };
    save('PUT', '/cards/' + card.id, body, function (c) { c.due = due; c.start = start; c.dueComplete = body.dueComplete; }, clear ? T('Fechas quitadas') : T('Fechas guardadas'));
  }
  function saveCopy(key, val) {
    var net = key === 'gen' ? null : key, desc = card.desc || '';
    var hasSecs = CalSocial.sections(desc).list.length;
    var nd = CalSocial.setCopy(desc, net, val);
    sp.editCopy = null;
    var k = $('[data-copy-ta]'); if (k) k.removeAttribute('data-keep');
    save('PUT', '/cards/' + card.id, { desc: nd }, function (c) { c.desc = nd; },
      !val.trim() && net ? T('Ahora {name} usa el copy general', { name: CalSocial.NETS[net].name }) : T('Copy guardado'));
  }
  function clip(text, msg) {
    var ok = function () { ctx.toast(msg || T('Copiado')); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, fb); else fb();
    function fb() {
      var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ok(); } catch (e) { ctx.toast(T('No se pudo copiar'), true); }
      ta.remove();
    }
  }
  // Vista previa en vivo mientras se escribe el copy (sin recargar imágenes ni vídeos).
  var pvTimer = null;
  function livePreview() {
    if (!card || sp.tab !== 'preview') return;
    var nets = CalSocial.detect(card), atts = (full && full.attachments) || card.attachments || [];
    var tmp = document.createElement('div');
    tmp.innerHTML = '<div class="m">' + previewMain(nets, atts) + '</div><div class="s">' + previewSide(nets, atts, ctx.canWrite()) + '</div>';
    nets.forEach(function (d) {
      var live = root.querySelector('[data-phone="' + d.key + '"]'), fresh = tmp.querySelector('[data-phone="' + d.key + '"]');
      if (!live || !fresh) return;
      var lc = live.querySelectorAll('.sp-cap'), fc = fresh.querySelectorAll('.sp-cap');
      for (var i = 0; i < lc.length && i < fc.length; i++) lc[i].innerHTML = fc[i].innerHTML;
      var lst = live.parentNode.querySelector('.pv-st'), fst = fresh.parentNode.querySelector('.pv-st');
      if (lst && fst) lst.innerHTML = fst.innerHTML;
    });
    ['.pv-meta', '.pv-review'].forEach(function (sel) { var l = $(sel), f = tmp.querySelector('.s ' + sel); if (l && f) l.innerHTML = f.innerHTML; });
    var lf = $('.pv-fold'), ff = tmp.querySelector('.s .pv-fold');
    if (lf && ff) lf.innerHTML = ff.innerHTML;
    else if (lf && !ff) lf.remove();
    else if (!lf && ff) { var m = $('.pv-meta'); if (m) m.insertAdjacentElement('afterend', ff); }
  }
  function savePv() {
    var nets = CalSocial.detect(card), cur = curNet(nets), cp = CalSocial.copyFor(card.desc, cur.net);
    if (sp.draftNet !== cur.net) return;
    var val = sp.draft, desc = card.desc || '', nd;
    if (cp.own) nd = CalSocial.setCopy(desc, cur.net, val);
    else if (CalSocial.sections(desc).list.some(function (x) { return !x.net; })) nd = CalSocial.setCopy(desc, null, val);
    else nd = val; // sin secciones: el copy es toda la descripción
    sp.draftNet = null; sp.draft = null;
    var k = $('[data-pv-ta]'); if (k) k.removeAttribute('data-keep');
    save('PUT', '/cards/' + card.id, { desc: nd }, function (c) { c.desc = nd; }, T('Copy de {name} guardado', { name: CalSocial.NETS[cur.net].name }));
  }
  function togglePvOwn() {
    if (!needWrite()) return;
    var nets = CalSocial.detect(card), cur = curNet(nets), name = CalSocial.NETS[cur.net].name;
    var cp = CalSocial.copyFor(card.desc, cur.net), nd;
    if (cp.own) {
      if (!confirm(T('¿Quitar el copy propio de {name} y volver a usar el copy general?', { name: name }))) return;
      nd = CalSocial.setCopy(card.desc || '', cur.net, '');
    } else {
      var start = sp.draftNet === cur.net ? sp.draft : cp.text;
      nd = CalSocial.setCopy(card.desc || '', cur.net, start || ' ');
    }
    sp.draftNet = null; sp.draft = null;
    var k = $('[data-pv-ta]'); if (k) k.removeAttribute('data-keep');
    save('PUT', '/cards/' + card.id, { desc: nd }, function (c) { c.desc = nd; }, cp.own ? T('{name} usa el copy general', { name: name }) : T('Copy propio de {name} creado', { name: name }));
  }
  function pvDownload() {
    var atts = ((full && full.attachments) || card.attachments || []).filter(function (a) { return kindOf(a) !== 'file'; });
    if (!atts.length) return;
    var a = atts[0];
    if (a.drive && !driveDl(a)) window.open(a.url, '_blank', 'noopener');
    else if (viaWorker(a)) workerDownload(atts.filter(viaWorker), atts.filter(viaWorker).length > 1);
    else clickDownload(a);
  }
  // Reproductor de vídeo a pantalla completa (adjuntos de Trello y Cloudflare).
  var vv = null;
  function openVideo(id) {
    var a = attById(id);
    if (!a) return;
    if (a.drive) { openDriveViewer(id); return; }
    if (!vv) {
      vv = document.createElement('div');
      vv.className = 'cv-lb cv-vv';
      vv.innerHTML = '<button class="cv-lb-x" aria-label="' + T('Cerrar') + '">×</button><figure><video controls autoplay playsinline></video><figcaption></figcaption></figure>';
      document.body.appendChild(vv);
      var closeV = function () { vv.hidden = true; var v = vv.querySelector('video'); v.pause(); v.removeAttribute('src'); v.load(); };
      vv.addEventListener('click', function (e) { if (e.target === vv || e.target.closest('.cv-lb-x') || e.target.tagName === 'FIGURE') closeV(); });
      document.addEventListener('keydown', function (e) { if (vv && !vv.hidden && e.key === 'Escape') { e.stopPropagation(); closeV(); } }, true);
    }
    vv.hidden = false;
    var v = vv.querySelector('video'), cap = vv.querySelector('figcaption');
    cap.innerHTML = esc(a.name) + ' · <a href="' + esc(a.url) + '" target="_blank" rel="noopener">' + T('Abrir original') + '</a>';
    loadInto(v, a, 'full', null, function () { cap.innerHTML = esc(a.name) + ' · ' + T('No se pudo reproducir aquí') + ' · <a href="' + esc(a.url) + '" target="_blank" rel="noopener">' + T('Abrir el vídeo') + '</a>'; });
  }
  // Subir arrastrando archivos a la tarjeta o pegándolos con ⌘V.
  function bindDropPaste() {
    var depth = 0;
    function hasFiles(e) { return e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], 'Files') !== -1; }
    function canUp() { return card && ctx.canWrite() && ((upInfo && upInfo.ok) || bigToDrive()); }
    root.addEventListener('dragenter', function (e) { if (!hasFiles(e) || !canUp()) return; depth++; root.classList.add('cv-dropping'); });
    root.addEventListener('dragleave', function (e) { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) root.classList.remove('cv-dropping'); });
    root.addEventListener('dragover', function (e) { if (hasFiles(e) && canUp()) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    root.addEventListener('drop', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault(); depth = 0; root.classList.remove('cv-dropping');
      if (!canUp()) { needWrite(); return; }
      var ded = e.target.closest && e.target.closest('.rte-ed'), dfs = [].slice.call(e.dataTransfer.files || []);
      if (ded && isCmtEd(ded) && dfs.some(isImgFile)) {
        var ri = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY);
        if (ri && ded.contains(ri.startContainer)) { var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(ri); }
        cmtImages(ded, dfs.filter(isImgFile)); dfs = dfs.filter(function (f) { return !isImgFile(f); });
      }
      dfs.forEach(function (f) { uploadFile(card, f); });
    });
    document.addEventListener('paste', function (e) {
      if (!isOpen() || !canUp()) return;
      var files = [].slice.call((e.clipboardData && e.clipboardData.files) || []);
      if (!files.length) return;
      e.preventDefault();
      files.forEach(function (f) {
        uploadFile(card, pastedName(f));
      });
    });
  }

  function reopenPicker(which) {
    return function () { var p = $('[data-picker="' + which + '"]'); if (p) p.hidden = false; };
  }
  function setCheck(iid, st) {
    ((full && full.checklists) || card.checklists || []).forEach(function (cl) {
      (cl.checkItems || []).forEach(function (it) { if (it.id === iid) it.state = st; });
    });
    paint();
  }
  function deleteAttachment(id) {
    var a = attById(id);
    if (!a || !needWrite()) return;
    if (!confirm(a.drive
      ? T('¿Quitar «{name}» de la tarjeta?', { name: a.name || T('este adjunto') })
      : T('¿Eliminar «{name}» de la tarjeta?', { name: a.name || T('este adjunto') }) + '\n\n' + T('Se borra también en Trello y no se puede deshacer.'))) return;
    var cid = card.id;
    setBusy(true);
    ctx.api('DELETE', '/cards/' + cid + '/attachments/' + id).then(function () {
      if (a.r2) {
        ctx.authHeader().then(function (auth) {
          return fetch(a.url, { method: 'DELETE', headers: { Authorization: auth } });
        }).then(function (r) { if (!r.ok) throw new Error(); })
          .catch(function () { ctx.toast(T('Quitado de la tarjeta, pero no se pudo borrar el archivo de Cloudflare'), true); });
      }
      var drop = function (list) { return (list || []).filter(function (x) { return x.id !== id; }); };
      if (full && full.attachments) full.attachments = drop(full.attachments);
      if (card && card.id === cid) {
        if (card.attachments) card.attachments = drop(card.attachments);
        if (card.cover && card.cover.idAttachment === id) card.cover = null;
        if (card.badges && card.badges.attachments) card.badges.attachments--;
        sp.slide = 0;
        paint(); ctx.onChange(card);
      }
      ctx.toast(T('Adjunto eliminado'));
    }).catch(function (err) {
      ctx.toast(T('No se pudo eliminar: {e}', { e: err && err.message ? err.message : err }), true);
    }).then(function () { setBusy(false); });
  }
  // ───── Descargas ─────
  // Trello no deja descargar los adjuntos subidos desde una página de fuera, solo abrirlos.
  // Con el intermediario (ctx.downloadBase, carpeta worker/) se descargan de verdad.
  function viaWorker(a) { return !!(ctx.downloadBase && ctx.downloadBase()) && a.isUpload !== false; }
  function workerDownload(list, all) {
    var base = ctx.downloadBase();
    if (!ctx.canWrite()) { ctx.askAuth(T('Para descargar adjuntos desde el calendario, autoriza una vez el calendario.')); return; }
    // La pestaña se abre ya (dentro del clic) para que el navegador no la bloquee; luego se le da la dirección.
    var w = window.open('', '_blank');
    if (w) { try { w.document.write('<meta charset="utf-8"><title>' + T('Descargando…') + '</title><p style="font:15px sans-serif;margin:40px">' + T('Preparando la descarga…') + '</p>'); } catch (e) {} }
    var files = list.map(function (a) {
      var m = String(a.url || '').match(/\/download\/([^?#]+)/);
      return { card: card.id, att: a.id, name: m ? decodeURIComponent(m[1]) : (a.name || T('archivo')) };
    });
    ctx.authHeader().then(function (auth) {
      if (!auth) throw new Error(T('Falta la autorización'));
      return fetch(base + '/ticket', { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ files: files }) });
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (x) { throw new Error(x || ('HTTP ' + r.status)); });
      return r.json();
    }).then(function (res) {
      var url = base + (all ? '/all?t=' : '/dl?t=') + encodeURIComponent(res.ticket) + (all ? '' : '&i=0');
      if (w) { try { w.opener = null; } catch (e) {} w.location.href = url; } else window.open(url, '_blank', 'noopener');
      if (all) ctx.toast(T('Descargando {n} adjuntos en una pestaña nueva. Si el navegador pregunta, permite descargar varios archivos.', { n: files.length }));
    }).catch(function (err) {
      if (w) try { w.close(); } catch (e) {}
      ctx.toast(T('No se pudo preparar la descarga: {e}', { e: err && err.message ? err.message : err }), true);
    });
  }
  // «Descargar todo». Con intermediario, una pestaña que guarda cada archivo. Sin él, Trello no deja que el
  // calendario guarde sus archivos (solo abrirlos, y en pestañas que el navegador bloquea): se enseña una
  // lista con un enlace por archivo para guardarlo con clic derecho → «Guardar enlace como…».
  function downloadAll() {
    var atts = (full && full.attachments) || card.attachments || [];
    if (!atts.length) return;
    var up = atts.filter(viaWorker), r2 = atts.filter(function (a) { return a.r2 || driveDl(a); });
    var links = atts.filter(function (a) { return !viaWorker(a) && !a.r2 && !driveDl(a); });
    if (!up.length && atts.some(viaScriptDl)) {
      scriptDownload(atts.filter(viaScriptDl));
      r2.forEach(function (a, i) { setTimeout(function () { clickDownload(a); }, 400 + i * 600); });
      var nl = atts.length - atts.filter(viaScriptDl).length - r2.length;
      if (nl) ctx.toast(T('{n} adjunto(s) son enlaces y no se descargan.', { n: nl }));
      return;
    }
    if (up.length) {
      workerDownload(up, true);
      r2.forEach(function (a, i) { setTimeout(function () { clickDownload(a); }, 400 + i * 600); });
      if (links.length) ctx.toast(T('{n} adjunto(s) son enlaces y no se descargan; ábrelos desde la lista.', { n: links.length }));
      return;
    }
    openDlList(atts);
  }
  // ───── Descargas con el script de Google (js/drive.js → trelloFile): se bajan de una en una y se guardan ─────
  function viaScriptDl(a) { return !a.drive && !a.r2 && a.isUpload !== false && !!(window.CalDrive && window.CalDrive.viaScript()); }
  function attFileName(a) { var m = String(a.url || '').match(/\/download\/([^?#]+)/); return m ? decodeURIComponent(m[1]) : (a.name || T('archivo')); }
  function saveBlob(blob, name) {
    var u = URL.createObjectURL(blob), el = document.createElement('a');
    el.href = u; el.download = name; el.style.display = 'none';
    document.body.appendChild(el); el.click(); el.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 120000);
  }
  var dlq = [], dlBusy = false, dlBox = null, dlHide = null;
  function scriptDownload(list) {
    list.forEach(function (a) {
      if (dlq.some(function (j) { return j.a.id === a.id && !j.done && !j.err; })) return;
      dlq.push({ a: a, card: card.id, name: attFileName(a), pct: 0, total: a.bytes || 0 });
    });
    dlPaint(); dlRun();
  }
  function dlRun() {
    if (dlBusy) return;
    var j = dlq.filter(function (x) { return !x.started; })[0];
    if (!j) { clearTimeout(dlHide); dlHide = setTimeout(function () { if (dlq.every(function (x) { return x.done; })) { dlq = []; dlPaint(); } }, 5000); return; }
    dlBusy = true; j.started = true; dlPaint();
    var o = { card: j.card, att: j.a.id, onProgress: function (d, t) { j.pct = t ? d / t : 0; j.total = t || j.total; dlPaint(); } };
    // Primero con el justificante de Trello (sin autorizar nada); si no se puede, con la autorización de quien descarga.
    var viaAuth = function (err) {
      // Un servidor puesto en los ajustes del tablero nunca recibe la autorización de Trello de quien descarga.
      if (!ctx.canWrite() || !window.CalDrive.trusted()) throw err || new Error(T('Falta la autorización'));
      return ctx.authHeader().then(function (auth) {
        if (!auth) throw err || new Error(T('Falta la autorización'));
        return window.CalDrive.trelloFile(Object.assign({ auth: auth }, o));
      });
    };
    (ctx.jwt ? ctx.jwt() : Promise.reject(null)).then(function (jwt) {
      return window.CalDrive.trelloFile(Object.assign({ jwt: jwt }, o)).catch(viaAuth);
    }, function () { return viaAuth(); }).then(function (blob) { saveBlob(blob, j.name); j.done = true; })
      .catch(function (err) { j.err = String(err && err.message || err).slice(0, 140); })
      .then(function () { dlBusy = false; dlPaint(); dlRun(); });
  }
  function dlPaint() {
    if (!dlBox) {
      dlBox = document.createElement('div'); dlBox.className = 'cv-dlq'; document.body.appendChild(dlBox);
      dlBox.addEventListener('click', function (e) {
        if (e.target.closest('.cv-dlq-x')) { dlq = dlq.filter(function (j) { return j.started && !j.done && !j.err; }); dlq.forEach(function (j) { j.hidden = true; }); dlPaint(); }
      });
    }
    var list = dlq.filter(function (j) { return !j.hidden; });
    dlBox.hidden = !list.length;
    if (!list.length) { dlBox.innerHTML = ''; return; }
    var left = dlq.filter(function (j) { return !j.done && !j.err; }).length;
    dlBox.innerHTML = '<div class="cv-dlq-h"><strong>' + (left ? T(left === 1 ? 'Descargando {n} archivo…' : 'Descargando {n} archivos…', { n: left }) : T('Descargas terminadas')) + '</strong>' +
      '<button class="cv-dlq-x" aria-label="' + T('Cerrar') + '" title="' + T('Cerrar') + '">×</button></div>' +
      (left > 1 ? '<p class="cv-dlq-n">' + T('Si el navegador pregunta, permite descargar varios archivos.') + '</p>' : '') +
      '<ol>' + list.map(function (j) {
        var st = j.done ? '<span class="ok">' + T('✓ Descargado') + '</span>'
          : j.err ? '<span class="bad" title="' + esc(j.err) + '">' + T('No se pudo.') + '</span> <a href="' + esc(dlUrl(j.a)) + '" target="_blank" rel="noopener" title="' + T('Clic derecho → Guardar enlace como…') + '">' + T('Abrir') + '</a>'
          : !j.started ? '<span>' + T('En cola') + '</span>'
          : '<span>' + (j.total ? T('{p}% de {size}', { p: Math.round(j.pct * 100), size: fmtBytes(j.total) }) : Math.round(j.pct * 100) + '%') + '</span>';
        return '<li><div class="cv-dlq-t" title="' + esc(j.name) + '">' + esc(j.name) + '</div><div class="cv-dlq-s">' + st + '</div>' +
          (j.started && !j.done && !j.err ? '<div class="cv-up-bar"><i style="width:' + Math.round(j.pct * 100) + '%"></i></div>' : '') + '</li>';
      }).join('') + '</ol>';
  }
  var dlo = null;
  function openDlList(atts) {
    if (!dlo) {
      dlo = document.createElement('div');
      dlo.className = 'cv-dlo';
      dlo.hidden = true;
      document.body.appendChild(dlo);
      var closeDl = function () { dlo.hidden = true; dlo.innerHTML = ''; };
      dlo.addEventListener('click', function (e) { if (e.target === dlo || e.target.closest('.cv-dlo-x')) closeDl(); });
      document.addEventListener('keydown', function (e) { if (dlo && !dlo.hidden && e.key === 'Escape') { e.stopPropagation(); closeDl(); } }, true);
    }
    var mac = /Mac/.test(navigator.platform || navigator.userAgent);
    var files = atts.filter(function (a) { return a.isUpload !== false || a.r2 || driveDl(a); });
    var other = atts.filter(function (a) { return files.indexOf(a) === -1; });
    var row = function (a) {
      var direct = a.r2 || driveDl(a);
      var ext = ((a.name || a.url || '').match(/\.([a-z0-9]{1,5})(\?|$)/i) || [, ''])[1].toUpperCase();
      return '<li><span class="cv-dlo-ext k-' + kindOf(a) + '">' + esc(ext || (a.drive ? 'DRIVE' : 'FILE')) + '</span>' +
        '<a href="' + esc(direct || a.isUpload !== false ? dlUrl(a) : a.url) + '" target="_blank" rel="noopener"' +
        (direct ? ' download="' + esc(a.name || '') + '"' : '') + '>' + esc(a.name || a.url) + '</a>' +
        '<small>' + (a.bytes ? esc(fmtBytes(a.bytes)) : '') + (direct ? (a.bytes ? ' · ' : '') + T('se descarga con un clic') : '') + '</small></li>';
    };
    dlo.innerHTML = '<div class="cv-dlo-box" role="dialog" aria-modal="true" aria-labelledby="cvDloT">' +
      '<button class="cv-dlo-x" aria-label="' + T('Cerrar') + '">×</button>' +
      '<h3 id="cvDloT">' + T(files.length === 1 ? 'Descargar {n} archivo' : 'Descargar {n} archivos', { n: files.length }) + '</h3>' +
      '<p class="cv-dlo-how">' + T('Haz <b>clic derecho</b> en cada archivo y elige <b>«Guardar enlace como…»</b>') +
      (mac ? ' ' + T('(en Safari, «Descargar archivo enlazado»)') : '') + '. ' + T('Con un clic normal, Trello solo lo abre para verlo.') + '</p>' +
      (files.length ? '<ol class="cv-dlo-l">' + files.map(row).join('') + '</ol>' : '') +
      (other.length ? '<p class="cv-dlo-sub">' + T('Enlaces (no son archivos)') + '</p><ol class="cv-dlo-l">' + other.map(row).join('') + '</ol>' : '') +
      '</div>';
    dlo.hidden = false;
    var first = dlo.querySelector('.cv-dlo-l a'); if (first) first.focus();
  }
  function clickDownload(a) {
    var el = document.createElement('a');
    el.href = dlUrl(a); el.download = a.name || ''; el.target = '_blank'; el.rel = 'noopener';
    document.body.appendChild(el); el.click(); el.remove();
  }

  // ───── Subidas ─────
  // Hasta TRELLO_MAX_MB van a Trello como siempre (con su portada y vista previa). Lo que pasa de ahí
  // se sube por trozos a Cloudflare R2 (worker/) con una miniatura hecha aquí, y la tarjeta recibe un enlace.
  var TRELLO_MAX_MB = (window.CAL_CONFIG && window.CAL_CONFIG.TRELLO_MAX_MB) || 10;
  var upInfo = null, uploads = [], upSeq = 0;
  function loadUpInfo() {
    var base = ctx.downloadBase && ctx.downloadBase();
    if (!base || upInfo) return;
    upInfo = { ok: false };
    fetch(base + '/up/info').then(function (r) { return r.ok ? r.json() : { ok: false }; })
      .then(function (res) { upInfo = res || { ok: false }; if (upInfo.ok && card) paint(); })
      .catch(function () { upInfo = { ok: false }; });
  }
  function upLabel(u) {
    if (u.wait) return fmtBytes(u.size) + ' · ' + T('falta dar permiso para subirlo');
    return u.pct >= 1 ? T('Guardando en la tarjeta…') : T('{p}% de {size}', { p: Math.round(u.pct * 100), size: fmtBytes(u.size) });
  }
  function upPaint(u) {
    var el = root.querySelector('[data-up="' + u.id + '"]');
    if (!el) return;
    var bar = el.querySelector('.cv-up-bar i'), txt = el.querySelector('[data-up-pct]');
    if (bar) bar.style.width = Math.round(u.pct * 100) + '%';
    if (txt) txt.textContent = upLabel(u);
  }
  function pickFiles() {
    if (!needWrite()) return;
    var inp = document.createElement('input');
    inp.type = 'file'; inp.multiple = true; inp.style.display = 'none';
    inp.onchange = function () { [].slice.call(inp.files || []).forEach(function (f) { uploadFile(card, f); }); inp.remove(); };
    document.body.appendChild(inp); inp.click();
  }
  // ───── Imágenes en comentarios: se suben como adjunto de la tarjeta (igual que en Trello) y se enlazan con ![nombre](url) ─────
  function isImgFile(f) { return /^image\//.test(f.type || ''); }
  function isCmtEd(ed) { return /^(comment|cmt-)/.test(ed.getAttribute('data-keep') || ''); }
  function pastedName(f) {
    return f.name && f.name !== 'image.png' ? f : new File([f], T('pegado-') + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.' + ((f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')), { type: f.type });
  }
  var cimgSeq = 0;
  function pickCmtImage(ed) {
    var sel = window.getSelection(), r = sel.rangeCount && ed.contains(sel.getRangeAt(0).startContainer) ? sel.getRangeAt(0).cloneRange() : null;
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true; inp.style.display = 'none';
    inp.onchange = function () {
      var key = ed.getAttribute('data-keep'), cur = root.querySelector('[data-keep="' + key + '"]') || ed;
      cur.focus();
      if (r && cur === ed) { sel.removeAllRanges(); sel.addRange(r); } else rteFocusEnd(cur);
      cmtImages(cur, [].slice.call(inp.files || []).filter(isImgFile));
      inp.remove();
    };
    document.body.appendChild(inp); inp.click();
  }
  function cmtImages(ed, files) {
    if (!files.length) return;
    if (!needWrite()) return;
    var key = ed.getAttribute('data-keep');
    files.forEach(function (f0) {
      var f = pastedName(f0);
      if (f.size > TRELLO_MAX_MB * 1048576) { ctx.toast(T('«{name}» pesa más de {mb} MB: súbela en Archivos.', { name: f.name, mb: TRELLO_MAX_MB }), true); return; }
      var id = 'ci' + (++cimgSeq);
      ed.focus();
      document.execCommand('insertHTML', false, '<span class="cv-cimg-up" contenteditable="false" data-cimg-up="' + id + '">' + T('Subiendo {name}…', { name: esc(f.name) }) + '</span>&nbsp;');
      rteSync(ed);
      var ph = function () { return root.querySelector('[data-cimg-up="' + id + '"]'); };
      uploadFile(card, f, {
        done: function (att) {
          var el = ph(); if (!el) return;
          var tmp = document.createElement('span');
          tmp.innerHTML = cmtImg(att.url, f.name);
          el.replaceWith(tmp.firstChild);
          var e2 = root.querySelector('[data-keep="' + key + '"]'); if (e2) rteSync(e2);
          hydrateCmtImgs();
        },
        fail: function () { var el = ph(); if (el) el.remove(); }
      });
    });
  }
  // Destino: Trello (pequeños) · Google Drive (grandes, si hay GOOGLE_CLIENT_ID) · Cloudflare R2 (grandes, si no).
  function uploadFile(c, file, cb) {
    var big = file.size > TRELLO_MAX_MB * 1048576;
    var u = { id: 'u' + (++upSeq), card: c.id, c: c, file: file, name: file.name, size: file.size, pct: 0, cb: cb,
      dest: !big ? 'trello' : bigToDrive() ? 'drive' : 'r2' };
    if (u.dest === 'r2' && !(upInfo && upInfo.ok)) { ctx.toast(T('«{name}» pasa de {mb} MB y no hay dónde guardarlo.', { name: file.name, mb: TRELLO_MAX_MB }), true); return; }
    if (u.dest === 'r2' && file.size > upInfo.maxBytes) {
      ctx.toast(T('«{name}» pasa del máximo de {mb} MB.', { name: file.name, mb: Math.round(upInfo.maxBytes / 1048576) }), true); return;
    }
    // Drive sin conectar: se queda en espera hasta que se pulse «Conectar Google Drive» (la ventana de Google necesita un clic).
    u.wait = u.dest === 'drive' && !window.CalDrive.viaScript() && !window.CalDrive.hasToken();
    uploads.push(u); paint();
    if (!u.wait) startUpload(u);
  }
  function connectDrive() {
    window.CalDrive.connect().then(function () {
      uploads.filter(function (u) { return u.wait; }).forEach(function (u) { u.wait = false; startUpload(u); });
      paint();
    }).catch(function (err) { ctx.toast(T('No se pudo subir: {e}', { e: err && err.message ? err.message : err }), true); });
  }
  function startUpload(u) {
    var c = u.c, file = u.file;
    var job = u.dest === 'drive' ? uploadDrive(c, file, u) : u.dest === 'r2' ? uploadR2(c, file, u) : uploadTrello(c, file, u);
    job.then(function (att) {
      uploads = uploads.filter(function (x) { return x !== u; });
      if (window.CalShared) window.CalShared.fixAtt(att);
      var add = function (list) { return list.some(function (x) { return x.id === att.id; }) ? list : list.concat([att]); };
      if (full && full.attachments && card && card.id === c.id) full.attachments = add(full.attachments);
      c.attachments = add(c.attachments || []);
      if (c.badges) c.badges.attachments = (c.badges.attachments || 0) + 1;
      if (card && card.id === c.id) paint();
      ctx.onChange(c);
      if (u.cb) u.cb.done(att); else ctx.toast(T('Subido: {name}', { name: file.name }));
    }).catch(function (err) {
      if (u.cb) u.cb.fail(err);
      // El permiso de Google caduca a la hora: se vuelve a pedir con el botón y la subida se reintenta.
      if (u.dest === 'drive' && !window.CalDrive.viaScript() && !window.CalDrive.hasToken()) { u.wait = true; u.pct = 0; if (card && card.id === c.id) paint(); return; }
      u.err = T('Error:') + ' ' + (err && err.message ? err.message : err).slice(0, 120);
      if (card && card.id === c.id) paint();
      ctx.toast(T('No se pudo subir «{name}»', { name: file.name }), true);
    });
  }
  // Subida con progreso (fetch no informa del progreso de envío).
  function xhr(method, url, body, headers, onProgress) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open(method, url);
      Object.keys(headers || {}).forEach(function (k) { x.setRequestHeader(k, headers[k]); });
      if (onProgress && x.upload) x.upload.onprogress = function (e) { onProgress(e.loaded); };
      x.onload = function () {
        if (x.status >= 200 && x.status < 300) {
          try { resolve(x.responseText ? JSON.parse(x.responseText) : null); } catch (e) { resolve(null); }
        } else reject(new Error((x.responseText || '').slice(0, 200) || ('HTTP ' + x.status)));
      };
      x.onerror = function () { reject(new Error(T('Fallo de red'))); };
      x.send(body);
    });
  }
  function uploadDrive(c, file, u) {
    var b = ctx.board() || {};
    if (window.CalDrive.viaScript()) {
      // Servidor de la agencia: con la autorización de Trello. Servidor del tablero: solo con el justificante de Trello.
      var who = window.CalDrive.trusted()
        ? ctx.authHeader().then(function (auth) { if (!auth) throw new Error(T('Falta la autorización')); return { auth: auth }; })
        : (ctx.jwt ? ctx.jwt() : Promise.reject(new Error(T('Sin justificante de Trello')))).then(function (jwt) { return { jwt: jwt }; });
      return who.then(function (w) {
        return window.CalDrive.uploadShared(file, {
          auth: w.auth, jwt: w.jwt, card: c.id, thumb: makeThumb(file, file.type || guessType(file.name)), board: { id: b.id || c.idBoard, name: b.name }, type: file.type || guessType(file.name),
          onProgress: function (n) { u.pct = Math.min(0.99, n / Math.max(1, file.size)); upPaint(u); }
        });
      }).then(function (f) {
        u.pct = 1; upPaint(u);
        if (f.shared === 'none') ctx.toast(T('«{name}» se ha subido, pero no se ha podido compartir: los demás no lo verán.', { name: file.name }), true);
        return ctx.api('POST', '/cards/' + c.id + '/attachments', { url: f.url, name: file.name, mimeType: f.mimeType });
      });
    }
    return window.CalDrive.upload(file, {
      board: { id: b.id || c.idBoard || 'tablero', name: b.name }, type: file.type || guessType(file.name),
      onProgress: function (n) { u.pct = Math.min(0.99, n / Math.max(1, file.size)); upPaint(u); }
    }).then(function (f) {
      u.pct = 1; upPaint(u);
      if (f.shared === 'none') ctx.toast(T('«{name}» se ha subido, pero no se ha podido compartir: los demás no lo verán.', { name: file.name }), true);
      return ctx.api('POST', '/cards/' + c.id + '/attachments', { url: f.url, name: file.name, mimeType: f.mimeType });
    });
  }
  function uploadTrello(c, file, u) {
    return ctx.authHeader().then(function (auth) {
      if (!auth) throw new Error(T('Falta la autorización'));
      var fd = new FormData();
      fd.append('file', file, file.name); fd.append('name', file.name);
      return xhr('POST', 'https://api.trello.com/1/cards/' + c.id + '/attachments', fd, { Authorization: auth },
        function (n) { u.pct = Math.min(0.99, n / Math.max(1, file.size)); upPaint(u); });
    });
  }
  function uploadR2(c, file, u) {
    var base = ctx.downloadBase(), auth, tk, done = [];
    var type = file.type || guessType(file.name);
    return Promise.all([ctx.authHeader(), makeThumb(file, type)]).then(function (r) {
      auth = r[0];
      if (!auth) throw new Error(T('Falta la autorización'));
      var thumb = r[1];
      return fetch(base + '/up/start', {
        method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ card: c.id, name: file.name, type: type, size: file.size, thumb: !!thumb })
      }).then(okJson).then(function (res) {
        tk = res;
        return thumb ? fetch(base + '/up/thumb?t=' + encodeURIComponent(tk.ticket), { method: 'PUT', body: thumb }).catch(function () {}) : null;
      });
    }).then(function () {
      // Trozos de 8 MB, tres a la vez, con hasta 3 reintentos cada uno.
      var sent = {}, next = 1, total = tk.parts;
      function report() {
        var n = 0; Object.keys(sent).forEach(function (k) { n += sent[k]; });
        u.pct = Math.min(0.99, n / file.size); upPaint(u);
      }
      function sendPart(n, tries) {
        var blob = file.slice((n - 1) * tk.partSize, Math.min(file.size, n * tk.partSize));
        return xhr('PUT', base + '/up/part?t=' + encodeURIComponent(tk.ticket) + '&n=' + n, blob,
          { 'Content-Type': 'application/octet-stream' }, function (b) { sent[n] = b; report(); })
          .catch(function (err) {
            sent[n] = 0; report();
            if (tries >= 3) throw err;
            return new Promise(function (ok) { setTimeout(ok, 1000 * tries); }).then(function () { return sendPart(n, tries + 1); });
          });
      }
      function worker() {
        if (next > total) return Promise.resolve();
        var n = next++;
        return sendPart(n, 1).then(function (res) { done.push({ n: res.n, etag: res.etag }); sent[n] = blobLen(n); report(); return worker(); });
      }
      function blobLen(n) { return Math.min(file.size, n * tk.partSize) - (n - 1) * tk.partSize; }
      return Promise.all([worker(), worker(), worker()]);
    }).then(function () {
      return fetch(base + '/up/done?t=' + encodeURIComponent(tk.ticket), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ parts: done })
      }).then(okJson);
    }).then(function (res) {
      u.pct = 1; upPaint(u);
      return ctx.api('POST', '/cards/' + c.id + '/attachments', { url: res.url, name: file.name, mimeType: type });
    }).catch(function (err) {
      if (tk) fetch(base + '/up/abort?t=' + encodeURIComponent(tk.ticket), { method: 'POST' }).catch(function () {});
      throw err;
    });
  }
  function okJson(r) {
    if (!r.ok) return r.text().then(function (x) { throw new Error(x || ('HTTP ' + r.status)); });
    return r.json();
  }
  function guessType(name) {
    var ext = (String(name).match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
    return { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', jpg: 'image/jpeg', jpeg: 'image/jpeg',
      png: 'image/png', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf', zip: 'application/zip' }[ext] || 'application/octet-stream';
  }
  // Miniatura JPEG (máx. 640 px) de imágenes y vídeos, hecha en el navegador. null si no se puede.
  function makeThumb(file, type) {
    var kind = /^image\//.test(type) ? 'image' : /^video\//.test(type) ? 'video' : null;
    if (!kind) return Promise.resolve(null);
    var src = URL.createObjectURL(file);
    function draw(el, w, h) {
      var k = Math.min(1, 640 / Math.max(w, h)), cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
      cv.getContext('2d').drawImage(el, 0, 0, cv.width, cv.height);
      return new Promise(function (ok) { cv.toBlob(ok, 'image/jpeg', 0.8); });
    }
    var p = new Promise(function (resolve, reject) {
      if (kind === 'image') {
        var img = new Image();
        img.onload = function () { draw(img, img.naturalWidth, img.naturalHeight).then(resolve, reject); };
        img.onerror = reject; img.src = src;
      } else {
        var v = document.createElement('video');
        v.muted = true; v.playsInline = true; v.preload = 'auto';
        v.onloadedmetadata = function () { v.currentTime = Math.min(1, (v.duration || 2) / 10); };
        v.onseeked = function () { draw(v, v.videoWidth, v.videoHeight).then(resolve, reject); };
        v.onerror = reject; v.src = src;
      }
    });
    var timeout = new Promise(function (ok) { setTimeout(function () { ok(null); }, 10000); });
    return Promise.race([p, timeout]).catch(function () { return null; })
      .then(function (b) { URL.revokeObjectURL(src); return b && b.size ? b : null; });
  }

  function copyLink() {
    var url = card.shortUrl || card.url;
    var ok = function () { ctx.toast(T('Enlace copiado')); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(ok, fallback);
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ok(); } catch (e) { ctx.toast(url); }
      ta.remove();
    }
  }

  function loadFull() {
    if (!ctx.canWrite()) return;
    var id = card.id;
    ctx.api('GET', '/cards/' + id + '?fields=name,desc,due,start,dueComplete,idList,url,shortUrl' +
      '&checklists=all&attachments=true&attachment_fields=name,url,date,mimeType,isUpload,bytes,previews' +
      '&actions=commentCard,updateCard:idList,updateCard:dueComplete,updateCard:due,addAttachmentToCard,createCard,updateCheckItemStateOnCard' +
      '&actions_limit=100&action_fields=type,date,data,idMemberCreator&action_memberCreator_fields=fullName,initials,avatarUrl')
      .then(function (res) {
        if (!card || card.id !== id || !res) return;
        full = { checklists: res.checklists || [], attachments: res.attachments || [], actions: res.actions || [] };
        if (window.CalShared) full.attachments.forEach(window.CalShared.fixAtt);
        if (res.desc != null) card.desc = res.desc;
        if (res.shortUrl) card.shortUrl = res.shortUrl;
        sp.scrollConv = true;
        paint();
      })
      .catch(function () { full = { checklists: card.checklists || [], attachments: card.attachments || [], actions: [] }; paint(); });
  }

  // ───────────────────────── API pública ─────────────────────────
  function open(c) {
    var lay = 'side'; try { lay = localStorage.getItem('cal-pv-layout') || 'side'; } catch (e) {}
    var keepTab = card && sp.tab && sp.tab !== 'details' && c.id !== card.id ? sp.tab : 'details';
    card = c; full = null;
    sp = { tab: keepTab, net: null, slide: 0, expanded: false, editing: false, editCopy: null, draftNet: null, draft: null, layout: lay, scrollConv: true };
    root.hidden = false;
    loadUpInfo();
    if (window.CalDrive) window.CalDrive.warmUp();
    paint();
    loadFull();
    setTimeout(function () { var x = $('.cv-x'); if (x && !root.contains(document.activeElement)) x.focus(); }, 30);
  }
  function close() {
    closeLightbox();
    var ae = document.activeElement;
    if (ae && ae.classList && ae.classList.contains('cv-title')) ae.blur();
    root.hidden = true; card = null; full = null;
  }
  function isOpen() { return root && !root.hidden; }
  function refresh() { if (isOpen()) paint(); }

  window.CalCardView = {
    init: function (c) {
      ctx = c;
      root = document.createElement('div');
      root.className = 'cv-wrap'; root.hidden = true;
      root.innerHTML = '<div class="cv" role="dialog" aria-modal="true" aria-label="' + T('Tarjeta') + '"></div>';
      document.body.appendChild(root);
      bind();
      bindDropPaste();
    },
    open: open, close: close, isOpen: isOpen, refresh: refresh,
    // Tras recargar datos del tablero, apunta a la versión nueva de la tarjeta abierta.
    sync: function (cards) {
      if (!card) return;
      var nc = cards.filter(function (c) { return c.id === card.id; })[0];
      if (!nc) { close(); return; }
      if (nc.desc == null && card.desc != null) nc.desc = card.desc;
      if (card.shortUrl) nc.shortUrl = card.shortUrl;
      card = nc;
      var ae = document.activeElement;
      if (!(ae && root.contains(ae) && (ae.matches('textarea, input') || ae.isContentEditable))) paint();
    },
    current: function () { return card; }
  };
})();
