'use strict';
// Ayvo Watch: Schwachstellen melden und bearbeiten. Daten und Rechte prüft der Bot bei jeder Anfrage (src/watch.js in ayvo-web-bot).
const ICON = {
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  bug: '<path d="m8 2 1.9 1.9M14.1 3.9 16 2M9 7.1v-1a3 3 0 1 1 6 0v1"/><path d="M12 20a6 6 0 0 1-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3a6 6 0 0 1-6 6zM12 20v-9M6.5 9A4.5 4.5 0 0 1 3 5M6 13H2M3 21a4.5 4.5 0 0 1 3.8-4M21 5a4.5 4.5 0 0 1-3.5 4M22 13h-4M17.2 17a4.5 4.5 0 0 1 3.8 4"/>',
  check: '<path d="M20 6 9 17l-5-5"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>', shield: '<path d="M20 13c0 5-3.5 7.5-7.7 8.9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z"/>',
};
const $ = (s) => document.querySelector(s);
const DAY = 86_400_000, DONE = new Set(['behoben', 'abgelehnt']);
const SEV_TEXT = { kritisch: 'Jeder kann an fremde Daten oder Systeme', hoch: 'Schaden ist gut möglich', mittel: 'Nur unter bestimmten Umständen', niedrig: 'Kleiner Mangel, kaum Schaden' };
let D = null, tab = 'offen', open = null, busy = false;

/** Element bauen. Texte landen immer als Text im Dokument, nie als HTML. */
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && !k.startsWith('aria') && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat().filter((k) => k != null && k !== false));
  return e;
}
function ico(name) { const t = document.createElement('template'); t.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`; return t.content.firstChild; }
const when = (t) => new Date(t).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const day = (t) => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const days = (n) => (n === 1 ? '1 Tag' : `${n} Tage`);
function toast(text) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3500); }
async function call(path, body) {
  let r; try { r = await fetch(`/api/watch/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); } catch { throw new Error('Keine Verbindung. Bitte prüf dein Internet.'); }
  const out = await r.json().catch(() => ({}));
  if (r.status === 401) { showLogin(); throw Object.assign(new Error('Bitte melde dich neu an.'), { status: 401 }); }
  if (!r.ok) throw Object.assign(new Error(out.error || 'Das hat nicht geklappt. Bitte versuch es noch einmal.'), { field: out.field });
  return out;
}

// ---------- Frist ----------
function due(i) {
  if (DONE.has(i.status)) return { text: D.status[i.status], late: false, part: 1, done: true };
  const left = i.due - Date.now(), all = D.severity[i.sev].days * DAY, n = Math.floor(Math.abs(left) / DAY);
  return { late: left < 0, part: Math.min(1, Math.max(0.03, 1 - left / all)), text: left < 0 ? (n ? `${days(n)} drüber` : 'heute abgelaufen') : n ? `noch ${days(n)}` : 'endet heute' };
}
/** Kennung des Fehlers: Tippen kopiert sie. */
const chip = (c) => c && h('button', { class: 'w-code', type: 'button', 'aria-label': `Kennung ${c} kopieren`, onclick: () => navigator.clipboard.writeText(c).then(() => toast('Kennung kopiert'), () => toast('Kopieren hat nicht geklappt')) }, h('span', {}, c), ico('copy'));
function bar(i) { const d = due(i), fill = h('i', { class: d.done ? 's-ok' : `s-${d.late ? 'kritisch' : i.sev}` }); requestAnimationFrame(() => { fill.style.width = `${d.part * 100}%`; }); return h('span', { class: 'w-bar', 'aria-hidden': 'true' }, fill); }
const tile = (i) => h('span', { class: `w-tile ${i.status === 'behoben' ? 's-ok' : `s-${i.sev}`}` }, ico(i.status === 'behoben' ? 'check' : ['kritisch', 'hoch'].includes(i.sev) ? 'alert' : 'bug'));

// ---------- Übersicht ----------
const inTab = (i) => (tab === 'fertig') === DONE.has(i.status);
function rank(a, b) { return tab === 'fertig' ? (b.closedAt ?? 0) - (a.closedAt ?? 0) : a.due - b.due; }
function renderList() {
  const sec = D.me.security, live = D.items.filter((i) => !DONE.has(i.status));
  $('#title').textContent = sec ? 'Schwachstellen' : 'Deine Meldungen';
  $('#intro').textContent = sec ? 'Was zuerst fällig ist, steht oben.' : 'Nur du und Cyber Security können lesen, was hier steht.';
  $('#numbers').replaceChildren(...[['Offen', live.length], ['Überfällig', live.filter((i) => i.due < Date.now()).length, 'late'], ['In Arbeit', live.filter((i) => i.status === 'arbeit').length], ['Behoben', D.items.filter((i) => i.status === 'behoben').length]]
    .map(([k, n, c]) => h('div', { class: n && c }, h('dt', {}, k), h('dd', {}, String(n)))));
  const tabs = [['offen', 'Offen', live.length], ['fertig', 'Erledigt', D.items.length - live.length], ...(sec ? [['auto', 'Automatisch', D.scan.items.length]] : [])];
  $('#tabs').replaceChildren(...tabs.map(([k, name, n], x) => h('button', { type: 'button', role: 'tab', id: `tab-${k}`, 'aria-selected': String(tab === k), 'aria-controls': 'list', tabIndex: tab === k ? 0 : -1, onclick: () => { tab = k; renderList(); $(`#tab-${k}`).focus(); },
    onkeydown: (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { tab = tabs[(x + d + tabs.length) % tabs.length][0]; renderList(); $(`#tab-${tab}`).focus(); } } }, name, h('span', {}, String(n)))));
  $('#list').setAttribute('aria-labelledby', `tab-${tab}`);
  if (tab === 'auto') return $('#list').replaceChildren(autoList());
  const list = D.items.filter(inTab).sort(rank);
  $('#list').replaceChildren(list.length ? h('ul', { class: 'w-list' }, list.map((i) => { const d = due(i);
    return h('li', {}, h('button', { class: 'w-row', type: 'button', 'aria-current': String(open === i.nr), onclick: () => go(i.nr) }, tile(i),
      h('span', {}, h('b', {}, i.title), h('small', {}, i.code && h('span', { class: 'w-id' }, i.code), `W-${i.nr}, ${i.system}${sec ? `, von ${i.by}` : ''}`)),
      h('span', { class: 'w-side' }, h('span', { class: `w-due${d.late ? ' late' : ''}` }, d.done ? d.text : `${D.status[i.status]}, ${d.text}`), bar(i)))); }))
    : empty(tab === 'fertig' ? ['Noch nichts erledigt', 'Behobene Meldungen und solche, die sich als harmlos herausgestellt haben, findest du später hier.'] : sec ? ['Nichts offen', 'Sobald jemand eine Schwachstelle meldet, steht sie hier und in #security-news.'] : ['Noch nichts gemeldet', 'Dir ist etwas aufgefallen, zum Beispiel eine Seite, die zu viel zeigt? Melde es lieber einmal zu viel.']));
}
const empty = ([a, b]) => h('div', { class: 'w-empty' }, h('span', { class: 'w-tile s-ok' }, ico('shield')), h('h2', {}, a), h('p', {}, b));
function autoList() {
  if (!D.scan.items.length) return empty(['Keine offenen Funde', D.scan.at ? `Zuletzt geprüft: ${when(D.scan.at)}. Der Bot prüft alle 6 Stunden.` : 'Es lief noch keine Prüfung.']);
  const order = Object.keys(D.severity);
  return h('ul', { class: 'w-list' }, [...D.scan.items].sort((a, b) => order.indexOf(a.sev) - order.indexOf(b.sev)).map((f) => h('li', { class: 'w-auto' }, h('span', { class: `w-tile s-${f.sev}` }, ico('shield')),
    h('div', {}, h('b', {}, f.title), chip(f.code), h('p', {}, f.fix, ' ', f.url && h('a', { class: 'w-link', href: f.url, target: '_blank', rel: 'noopener noreferrer' }, 'Mehr dazu')),
      h('button', { class: 'btn', type: 'button', onclick: (e) => (f.nr ? go(f.nr) : act(e.currentTarget, 'adopt', { key: f.key }, 'Übernommen', (i) => { tab = 'offen'; go(i.nr); })) }, f.nr ? `W-${f.nr} öffnen` : 'Ich kümmere mich darum')))));
}

// ---------- Eine Meldung ----------
function put(i) { const x = D.items.findIndex((o) => o.nr === i.nr); if (x < 0) D.items.unshift(i); else D.items[x] = i; }
async function act(btn, path, body, done, then) {
  if (btn) btn.disabled = true;
  try { const i = await call(path, body); if (i.nr) put(i); if (done) toast(done); if (path === 'adopt') await load(true); then ? then(i) : render(); return true; } catch (e) { toast(e.message); if (btn) btn.disabled = false; return false; }
}
function go(nr) { open = nr; history.pushState(null, '', nr ? `#W-${nr}` : location.pathname); render(); if (nr) { if (matchMedia('(max-width: 1023px)').matches) scrollTo(0, 0); $('#detail h2')?.focus({ preventScroll: true }); } }
const field = (label, input, hint) => h('label', { class: 'w-f' }, h('span', {}, label), input, hint && h('small', {}, hint));
const select = (options, value, props = {}) => h('select', { class: 'w-in', ...props }, options.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
function renderDetail() {
  const box = $('#detail'), i = D.items.find((x) => x.nr === open);
  $('#main').classList.toggle('open', !!i);
  document.title = i ? `W-${i.nr} ${i.title}` : 'Ayvo Watch';
  if (!i) return box.replaceChildren(D.items.length ? h('div', { class: 'w-empty' }, h('h2', {}, 'Keine Meldung ausgewählt'), h('p', {}, 'Wähl links eine Meldung aus, um sie zu lesen oder etwas zu ergänzen.')) : '');
  const sec = D.me.security, d = due(i), at = `${i.nr}/`;
  const part = (name, text) => text && [h('h3', {}, name), h('p', { class: 'w-text' }, text)];
  const label = h('input', { class: 'w-in', maxLength: 60, placeholder: 'Bezeichnung, z. B. Version', 'aria-label': 'Bezeichnung', autocomplete: 'off' }), value = h('input', { class: 'w-in', maxLength: 1000, placeholder: 'Wert', 'aria-label': 'Wert', autocomplete: 'off' });
  const text = h('textarea', { class: 'w-in', maxLength: 3000, placeholder: sec && !i.own ? 'Rückfrage oder Ergebnis' : 'Etwas ergänzen oder antworten', 'aria-label': 'Nachricht' }), intern = h('input', { type: 'checkbox', role: 'switch' });
  const removeBtn = h('button', { class: 'btn btn-danger', type: 'button', onclick: (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Wirklich endgültig löschen?'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Meldung löschen'; }, 4000); return; } act(b, `${at}remove`, {}, 'Gelöscht', () => { D.items = D.items.filter((x) => x.nr !== i.nr); go(null); }); } }, 'Meldung löschen');
  box.replaceChildren(h('button', { class: 'btn w-back', type: 'button', onclick: () => go(null) }, ico('back'), 'Alle Meldungen'),
    h('article', { class: 'w-sheet' },
      h('header', { class: 'w-title' }, tile(i), h('div', {}, h('h2', { tabIndex: -1 }, i.title), h('p', {}, `W-${i.nr}, ${i.system}, ${i.kind}`), h('p', {}, `Gemeldet von ${i.by} am ${day(i.at)}`), chip(i.code))),
      h('div', { class: 'w-frist' }, h('span', {}, `${D.severity[i.sev].name}, ${D.status[i.status]}`), h('span', { class: d.late ? 'late' : '' }, d.done ? (i.closedAt ? `seit ${day(i.closedAt)}` : '') : d.text)), bar(i),
      sec ? h('div', { class: 'w-work' }, field('Status', select(Object.entries(D.status), i.status, { onchange: (e) => act(e.target, `${at}change`, { status: e.target.value }, 'Status gespeichert').then((ok) => ok || render()) })),
        field('Stufe', select(Object.entries(D.severity).map(([k, s]) => [k, s.name]), i.sev, { onchange: (e) => act(e.target, `${at}change`, { sev: e.target.value }, 'Stufe gespeichert').then((ok) => ok || render()) })),
        h('button', { class: `btn${i.owner ? '' : ' btn-primary'}`, type: 'button', onclick: (e) => act(e.currentTarget, `${at}change`, { take: !i.ownerMe }, i.ownerMe ? 'Abgegeben' : 'Du kümmerst dich darum') }, i.ownerMe ? 'Du kümmerst dich darum, abgeben' : i.owner ? `${i.owner} kümmert sich, übernehmen` : 'Ich kümmere mich darum'))
        : h('p', { class: 'w-note' }, i.owner ? `${i.owner} kümmert sich darum.` : 'Cyber Security hat deine Meldung bekommen.'),
      part('Beschreibung', i.text), part('So lässt es sich nachstellen', i.steps), part('Mögliche Folgen', i.impact),
      i.links.length > 0 && [h('h3', {}, 'Links'), h('ul', {}, i.links.map((l) => h('li', {}, h('a', { class: 'w-link', href: l, target: '_blank', rel: 'noopener noreferrer nofollow' }, l))))],
      h('h3', {}, 'Daten'), i.data.length > 0 && h('ul', { class: 'w-data' }, i.data.map((x) => h('li', {}, h('span', {}, x.label), h('span', { title: `${x.by}, ${when(x.at)}` }, x.value), h('span', { class: 'w-tools' },
        h('button', { class: 'w-round', type: 'button', 'aria-label': `${x.label} kopieren`, onclick: () => navigator.clipboard.writeText(x.value).then(() => toast('Kopiert'), () => toast('Kopieren hat nicht geklappt')) }, ico('copy')),
        (sec || x.own) && h('button', { class: 'w-round', type: 'button', 'aria-label': `${x.label} entfernen`, onclick: (e) => act(e.currentTarget, `${at}undata`, { id: x.id }, 'Entfernt') }, ico('x')))))),
      h('form', { class: 'w-add', onsubmit: (e) => { e.preventDefault(); if (!label.value.trim() || !value.value.trim()) return toast('Bitte Bezeichnung und Wert eintragen.'); act(e.target.querySelector('button'), `${at}data`, { label: label.value, value: value.value }, 'Eingetragen'); } }, label, value, h('button', { class: 'btn' }, 'Eintragen')),
      h('h3', {}, 'Verlauf'), h('ul', { class: 'w-talk' }, i.talk.map((t) => (t.kind ? h('li', { class: 'verlauf' }, `${t.text} (${when(t.at)})`) : h('li', { class: `${t.own ? 'own' : ''}${t.intern ? ' intern' : ''}` }, h('small', {}, `${t.by}${t.team ? ', Cyber Security' : ''}, ${when(t.at)}${t.intern ? ', nur intern' : ''}`), h('p', {}, t.text))))),
      h('form', { class: 'w-write', onsubmit: (e) => { e.preventDefault(); if (!text.value.trim()) return text.focus(); act(e.target.querySelector('button'), `${at}talk`, { text: text.value, intern: intern.checked }, 'Gesendet'); } }, text,
        h('div', {}, sec ? h('label', { class: 'w-switch' }, intern, 'Nur für Cyber Security') : h('span'), h('button', { class: 'btn btn-primary' }, 'Senden'))),
      D.me.remove && h('div', { class: 'w-foot' }, removeBtn)));
}
function render() { renderList(); renderDetail(); }

// ---------- Melden ----------
function report() {
  const dlg = $('#form'), rows = h('div', { class: 'w-rows' }), err = h('span', { class: 'w-err', role: 'alert' });
  const addRow = (focus) => { if (rows.children.length >= 20) return; const r = h('div', { class: 'w-pair' }, h('input', { class: 'w-in', maxLength: 60, placeholder: 'z. B. Adresse', 'aria-label': 'Bezeichnung', autocomplete: 'off' }), h('input', { class: 'w-in', maxLength: 1000, placeholder: 'Wert', 'aria-label': 'Wert', autocomplete: 'off' }), h('button', { class: 'w-round', type: 'button', 'aria-label': 'Zeile entfernen', onclick: () => r.remove() }, ico('x'))); rows.append(r); if (focus) r.firstChild.focus(); };
  addRow();
  const pick = (list) => [['', 'Bitte wählen'], ...list.map((x) => [x, x])];
  const f = h('form', { noValidate: true, onsubmit: async (e) => {
    e.preventDefault(); if (busy) return; busy = true; const b = f.querySelector('.btn-primary'); b.disabled = true; b.textContent = 'Wird gesendet'; err.textContent = '';
    f.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
    const v = (n) => f.elements[n].value;
    try {
      const i = await call('report', { title: v('title'), system: v('system'), kind: v('kind'), sev: v('sev'), text: v('text'), steps: v('steps'), impact: v('impact'), links: v('links').split(/\s+/).filter(Boolean), data: [...rows.children].map((r) => ({ label: r.children[0].value, value: r.children[1].value })) });
      put(i); f.dataset.sent = '1'; dlg.close(); tab = 'offen'; go(i.nr); toast('Danke, deine Meldung ist angekommen');
    } catch (x) { err.textContent = x.message; const t = x.field && f.elements[x.field]; if (t) { const el = t.length && !t.tagName ? t[0] : t; el.setAttribute('aria-invalid', 'true'); el.focus(); } } finally { busy = false; b.disabled = false; b.textContent = 'Meldung senden'; }
  } },
    h('header', { class: 'w-dhead' }, h('div', {}, h('h2', { id: 'form-title' }, 'Schwachstelle melden'), h('p', {}, 'Bitte keine echten Passwörter oder Schlüssel eintragen.')), h('button', { class: 'w-round', type: 'button', 'aria-label': 'Schließen', onclick: () => leave() }, ico('x'))),
    h('div', { class: 'w-dbody' }, field('Was ist das Problem?', h('input', { class: 'w-in', name: 'title', maxLength: 120, placeholder: 'Kurz in einem Satz', autocomplete: 'off' })),
      h('div', { class: 'w-two' }, field('Wo?', select(pick(D.systems), '', { name: 'system' })), field('Art', select(pick(D.kinds), '', { name: 'kind' }))),
      h('fieldset', { class: 'w-f' }, h('legend', {}, 'Wie schlimm ist es?'), h('div', { class: 'w-sev' }, Object.entries(D.severity).map(([k, s]) => h('label', {}, h('input', { type: 'radio', name: 'sev', value: k }), h('i', { class: `s-${k}` }), h('span', {}, h('b', {}, s.name), h('small', {}, SEV_TEXT[k])))))),
      field('Beschreibung', h('textarea', { class: 'w-in', name: 'text', maxLength: 6000, placeholder: 'Was hast du gesehen, was hättest du erwartet?' })),
      field('So lässt es sich nachstellen', h('textarea', { class: 'w-in', name: 'steps', maxLength: 4000, placeholder: 'Schritt für Schritt, wenn du es weißt' })),
      field('Mögliche Folgen', h('textarea', { class: 'w-in', name: 'impact', maxLength: 2000, placeholder: 'Was könnte jemand damit anstellen?' })),
      h('div', { class: 'w-f', role: 'group', 'aria-label': 'Daten' }, h('span', {}, 'Daten'), h('small', {}, 'Zum Beispiel Adresse, Version, Gerät, Uhrzeit oder Fehlermeldung.'), rows, h('button', { class: 'btn', type: 'button', onclick: () => addRow(true) }, ico('plus'), 'Weitere Angabe')),
      field('Links', h('textarea', { class: 'w-in', name: 'links', rows: 2, placeholder: 'https://…', autocapitalize: 'none', spellcheck: false }), 'Ein Link je Zeile, höchstens fünf.')),
    h('footer', { class: 'w-dfoot' }, err, h('button', { class: 'btn', type: 'button', onclick: () => leave() }, 'Abbrechen'), h('button', { class: 'btn btn-primary' }, 'Meldung senden')));
  let warned = false;
  const filled = () => ['title', 'text', 'steps', 'impact', 'links'].some((n) => f.elements[n].value.trim());
  function leave() { if (filled() && !warned) { warned = true; err.textContent = 'Noch einmal drücken, dann ist der Text weg.'; setTimeout(() => { warned = false; if (/Noch einmal/.test(err.textContent)) err.textContent = ''; }, 4000); return; } dlg.close(); }
  dlg.oncancel = (e) => { e.preventDefault(); leave(); };
  dlg.replaceChildren(f); dlg.showModal(); f.elements.title.focus();
}

// ---------- Start ----------
function showLogin() { if (/^#W-\d+$/.test(location.hash)) sessionStorage.setItem('ziel', location.hash); $('#app').hidden = true; if ($('#form').open) $('#form').close(); $('#login').hidden = false; const e = new URLSearchParams(location.search).get('fehler'), m = { login: 'Die Anmeldung hat nicht geklappt. Bitte versuch es noch einmal.', server: 'Du bist noch nicht auf dem Ayvo-Discord. Tritt zuerst bei.' }[e]; $('#login-error').hidden = !m; $('#login-error').textContent = m ?? ''; }
async function load(quiet) {
  const d = await call('list'); D = d;
  $('#login').hidden = true; $('#app').hidden = false; $('#me-name').textContent = d.me.name; $('#me-role').textContent = d.me.security ? 'Cyber Security' : 'Mitglied';
  const a = $('#me-avatar'); if (d.me.avatar) { a.src = d.me.avatar; a.hidden = false; }
  if (!quiet) render();
}
const fromHash = () => { const m = /^#W-(\d{1,7})$/.exec(location.hash); open = m ? Number(m[1]) : null; };
addEventListener('popstate', () => { fromHash(); if (D) render(); });
$('#logout').append(ico('out'));
$('#logout').addEventListener('click', async () => { await fetch('/auth/logout', { method: 'POST' }).catch(() => {}); location.replace('/'); });
document.querySelectorAll('[data-new]').forEach((b) => b.addEventListener('click', () => D && report()));
// Neues holen, aber nie, während jemand schreibt oder etwas offen hat
setInterval(() => { const typing = [...document.querySelectorAll('#detail input:not([type=checkbox]), #detail textarea')].some((x) => x.value) || $('#detail').contains(document.activeElement); if (D && !document.hidden && !$('#form').open && !typing) { const y = $('.w-sheet')?.scrollTop ?? 0, was = JSON.stringify(D.items); load(true).then(() => { if (JSON.stringify(D.items) !== was) { render(); const s = $('.w-sheet'); if (s) s.scrollTop = y; } }, () => {}); } }, 30_000);
// Link aus Discord: nach dem Anmelden wieder zu genau dieser Meldung
const goal = sessionStorage.getItem('ziel'); if (goal && location.pathname === '/anmeldung' && !location.search) { sessionStorage.removeItem('ziel'); history.replaceState(null, '', `/${goal}`); }
fromHash();
if (location.pathname === '/anmeldung' && !location.search) history.replaceState(null, '', `/${location.hash}`);
load().catch((e) => { if (e.status !== 401) { showLogin(); $('#login-error').hidden = false; $('#login-error').textContent = e.message; } });
