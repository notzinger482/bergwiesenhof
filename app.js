// Bestellsystem Bergwiesenhof – Oberfläche (Teil 1: Grundgerüst, Start, Bestellung, Listen)
'use strict';

const APP_VERSION = '3.7.31';
let S = null;                 // Datenstand
const ui = { acts: {}, ins: {}, formDirty: false, filter: { q: '', tier: '', status: '', archiv: false }, kfilter: '', tierWahl: '', ticks: {}, letzteNr: null };
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const inhalt = () => $('#inhalt');

// ---------- Speichern ----------
let speicherTimer = null, speicherFehler = false;
async function jetztSchreiben() {
  speicherTimer = null;
  try { S.gespeichert = new Date().toISOString(); await idbSet('stand', JSON.stringify(S)); speicherFehler = false; kopfStatus(); }
  catch (e) { speicherFehler = true; kopfStatus('SPEICHERN FEHLGESCHLAGEN', true); meldung('Speichern fehlgeschlagen: ' + e.message, true); }
}
function speichern() {
  statSigNeu(); // Statistik-Fingerabdruck nach jeder Änderung neu (seit 3.6)
  clearTimeout(speicherTimer);
  kopfStatus('speichert …');
  speicherTimer = setTimeout(jetztSchreiben, 250);
  if (/^#\/einstellungen/.test(location.hash)) werteAuffrischen(S); // 3.7.14: Preise/Stückgewichte/Paket geändert → Bestellwerte neu
}
// 3.7.14: steht noch ein Speichern aus, sofort schreiben (App wird verlassen, ausgeblendet oder neu gestartet) – vorher konnte die letzte Änderung fehlen
function speichernSofort() { if (speicherTimer) { clearTimeout(speicherTimer); return jetztSchreiben(); } return Promise.resolve(); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') speichernSofort(); });
window.addEventListener('pagehide', () => { speichernSofort(); });
function kopfStatus(txt, warn) {
  const el = $('#kopf .status');
  if (!el) return;
  if (txt) { el.textContent = txt; el.classList.toggle('warn', !!warn); return; }
  const ls = letzteSicherungZeit();
  const tage = ls ? Math.floor((Date.now() - ls) / 864e5) : null;
  const warnTage = S.settings.sicherungUrl ? 3 : 7;
  el.classList.toggle('warn', tage === null ? S.bestellungen.length > 0 : tage >= warnTage);
  el.innerHTML = `gespeichert ✓<br>${tage === null ? 'noch keine Sicherung' : 'Sicherung: ' + (tage === 0 ? 'heute' : 'vor ' + tage + ' Tag' + (tage === 1 ? '' : 'en'))}${autoMeta.fehler && S.settings.sicherungUrl ? ' ⚠' : ''}`;
}

// ---------- Meldungen / Dialoge ----------
let meldTimer;
function meldung(txt, rot) {
  const m = $('#meldung'); m.onclick = null; m.textContent = txt; m.className = 'auf' + (rot ? ' rot' : '');
  clearTimeout(meldTimer); meldTimer = setTimeout(() => { m.className = ''; }, rot ? 6000 : 3200);
}
// seit 3.7.27 (Wunsch Nutzer 11.12.): nach „abgeholt“ 8 Sekunden Hinweis mit Lagerplatz (groß) und Knopf „Rückgängig“ –
// falls zu schnell getippt und der Lagerplatz nicht gelesen wurde. Rückgängig = Bestellung wieder genau wie vorher (gepackt, Lagerplatz bleibt).
function meldungRueckgaengig(html, rueck) {
  const m = $('#meldung');
  m.innerHTML = `<div class="platz">${html}</div><button class="btn" type="button">Rückgängig</button>`;
  m.className = 'auf mitknopf';
  const zu = () => { clearTimeout(meldTimer); m.className = ''; m.onclick = null; };
  m.onclick = e => { if (!e.target.closest('button')) return; zu(); rueck(); };
  clearTimeout(meldTimer); meldTimer = setTimeout(zu, 8000);
}
// knöpfe: [{k:'ja', t:'Ja', cls:'haupt'}] -> Promise<key|null>
function dialog(titel, html, knoepfe = [{ k: 'ok', t: 'OK', cls: 'haupt' }]) {
  return new Promise(res => {
    const d = $('#dialog');
    d.innerHTML = `<div class="box"><h2>${esc(titel)}</h2><div>${html}</div><div class="knopfleiste">${knoepfe.map(b => `<button class="btn ${b.cls || ''}" data-k="${b.k}">${esc(b.t)}</button>`).join('')}</div></div>`;
    // Fenster mit Eingabefeldern (seit 3.4, Tablet): oben statt in der Mitte – sonst verdeckt die Bildschirmtastatur die Knöpfe;
    // Tipp neben das Fenster schließt es dann NICHT (Eingabe ginge verloren); Enter/„Fertig“ auf der Tastatur = Hauptknopf
    const mitEingabe = !!$('input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea', d);
    d.classList.toggle('oben', mitEingabe);
    d.classList.add('auf');
    const fertig = k => { d.classList.remove('auf', 'oben'); d.innerHTML = ''; d.onkeydown = null; res(k); };
    d.onclick = e => { const b = e.target.closest('[data-k]'); if (b) fertig(b.dataset.k); else if (e.target === d && !mitEingabe) fertig(null); };
    $$('input:not([type=checkbox]):not([type=radio]):not([type=file])', d).forEach(i => i.setAttribute('enterkeyhint', 'done'));
    d.onkeydown = e => {
      if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
      const h = $('.knopfleiste [data-k].haupt', d); if (!h) return;
      e.preventDefault(); e.target.blur(); h.click();
    };
    const f = $('input:not([type=checkbox]),select', d); if (f) setTimeout(() => f.focus(), 50);
  });
}
// Dialog mit Eingabefeldern: liefert den Knopf und die Werte aller Felder mit id (vor dem Schließen gelesen)
async function dialogFelder(titel, html, knoepfe) {
  const d = $('#dialog'), werte = {};
  const merk = () => $$('input,textarea,select', d).forEach(f => { if (f.id) werte[f.id] = f.type === 'checkbox' ? f.checked : f.value; });
  d.addEventListener('click', merk, true);
  const k = await dialog(titel, html, knoepfe);
  d.removeEventListener('click', merk, true);
  return { k, werte };
}
const frage = (titel, text, ja = 'Ja', nein = 'Abbrechen', jaCls = 'haupt') =>
  dialog(titel, `<p>${text}</p>`, [{ k: 'nein', t: nein }, { k: 'ja', t: ja, cls: jaCls }]).then(k => k === 'ja');

// ---------- Router ----------
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [pfad, q] = h.split('?');
  return { teile: pfad.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(q || '') };
}
function gehe(hash) { if (location.hash === hash) render(); else location.hash = hash; }
let letzterHash = location.hash;
window.addEventListener('hashchange', async () => {
  if (ui.formDirty && !ui.ignoriereHash) {
    const neu = location.hash;
    ui.ignoriereHash = true; history.replaceState(null, '', letzterHash); ui.ignoriereHash = false;
    if (!(await frage('Nicht gespeichert', 'Die Bestellung ist noch nicht gespeichert. Änderungen verwerfen?', 'Verwerfen', 'Zurück zum Formular', 'rot'))) return;
    ui.formDirty = false; location.hash = neu; return;
  }
  letzterHash = location.hash;
  ui.abholSuche = ''; // 3.7.14: Abholen-Suche beim Seitenwechsel leeren (sonst wirkte die Liste später leer)
  render();
});
window.addEventListener('beforeunload', e => { if (ui.formDirty) { e.preventDefault(); e.returnValue = ''; } });

const NAV = [
  ['neu', 'Bestellung', '<path d="M12 5v14M5 12h14"/>', 'neu'],
  ['start', 'Übersicht', '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'],
  ['bestellungen', 'Bestel&shy;lungen', '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'],
  ['kunden', 'Kunden', '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 1 0 0-6M22 21c0-3-2-5-5-5.5"/>'],
  ['termine', 'Abhol&shy;termine', '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 15h3"/>'],
  ['schlachttag', 'Schlacht&shy;tag', '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12h18"/>'],
  ['kommissionierung', 'Kommissio&shy;nieren', '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>'],
  ['einstellungen', 'Einstel&shy;lungen', '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>']
];
function navRender(aktiv) {
  $('#nav').innerHTML = NAV.map(([k, t, svg, cls]) => `<a href="#/${k}" class="${cls || ''} ${aktiv === k ? 'aktiv' : ''}"><svg viewBox="0 0 24 24">${svg}</svg><span>${t}</span></a>`).join('');
}
function titel(t) { $('#kopf .titel').textContent = t; document.title = t + ' – Bergwiesenhof'; }

function render() {
  const { teile, q } = route();
  const seite = teile[0] || 'start';
  ui.renderY = window.scrollY;
  ui.acts = {}; ui.ins = {}; clearTimeout(ui.qTimer);
  if (seite !== 'neu' && seite !== 'bestellung') ui.formDirty = false;
  const navKey = seite === 'bestellung' ? 'bestellungen' : seite === 'kunde' ? 'kunden' : seite === 'tier' || seite === 'archiv' || seite === 'tiere' || seite === 'hofladen' ? 'termine' : seite === 'termin' ? 'termine' : seite === 'warteliste' ? 'bestellungen' : seite === 'vordrucke' ? 'start' : seite;
  navRender(navKey);
  const V = {
    start: viewStart, neu: () => viewBestellung(null, q), bestellung: () => viewBestellung(+teile[1], q), bestellungen: viewBestellungen,
    kunden: viewKunden, kunde: () => viewKunde(teile[1]), tiere: viewTiere, archiv: viewArchiv, tier: () => viewTier(teile[1], q), termine: viewTermine, termin: () => viewTermin(teile[1]),
    schlachttag: () => viewSchlachttag(teile[1] || 'menge', q), kommissionierung: () => viewKommissionierung(q),
    hofladen: viewHofladen, warteliste: viewWarteliste, vordrucke: viewVordrucke, einstellungen: () => viewEinstellungen(teile[1] || 'daten')
  };
  try { (V[seite] || viewStart)(); }
  catch (e) { console.error(e); inhalt().innerHTML = `<div class="fehlerbox">Fehler beim Anzeigen: ${esc(e.message)}</div>`; }
  // gleiche Seite neu aufgebaut (z. B. nach Wiegen/Abhaken): Position halten (seit 3.4) – sonst sprang die Seite nach jedem Tipp nach oben
  if (ui.renderHash === location.hash) window.scrollTo(0, ui.renderY || 0); else window.scrollTo(0, 0);
  ui.renderHash = location.hash;
}

// Ereignisse (delegiert)
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && ui.acts[el.dataset.act]) { e.preventDefault(); ui.acts[el.dataset.act](el, e); }
  else if (el && ui.globalActs && ui.globalActs[el.dataset.act]) { e.preventDefault(); ui.globalActs[el.dataset.act](el, e); }
});
document.addEventListener('input', e => { const el = e.target.closest('[data-in]'); if (el && ui.ins[el.dataset.in]) ui.ins[el.dataset.in](el, e); });
document.addEventListener('change', e => { const el = e.target.closest('[data-ch]'); if (el && ui.acts[el.dataset.ch]) ui.acts[el.dataset.ch](el, e); });

// „Offene Bestellungen neu verteilen“ entfällt seit 3.7.16 (Keep it simple): stammte aus der Zeit vor den Abholterminen.
// Warteliste-Bestellungen kommen einzeln in der Bestellung auf einen Termin.

// ---------- Hilfen für Formulare ----------
const opt = (v, t, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(t)}</option>`;
const tiereSortiert = () => S.tiere.filter(t => !t.archiv).sort((a, b) => (a.abhol || '9999').localeCompare(b.abhol || '9999') || a.name.localeCompare(b.name));
// mitArchiv (seit 3.7.13): Schlachttag darf ein abgeschlossenes Tier mit noch nicht abgeholten/bezahlten Bestellungen zeigen (nur Abholliste)
function standardTier(mitArchiv) {
  if (ui.tierWahl && tier(S, ui.tierWahl) && (!tier(S, ui.tierWahl).archiv || (mitArchiv && archivTiereOffen(S).includes(tier(S, ui.tierWahl))))) return ui.tierWahl;
  const heute = todayISO();
  const t = tiereSortiert().find(t => t.abhol && t.abhol >= isoOf(new Date(Date.now() - 10 * 864e5)));
  const aktiv = tiereSortiert();
  const ao = mitArchiv && !t && !aktiv.length ? archivTiereOffen(S)[0] : null;
  return t ? t.name : (aktiv[0] ? aktiv[0].name : ao ? ao.name : '');
}
// Sortieren per Spaltenkopf (seit 3.5.3, Wunsch Nutzer): unabhängig von Suche/Filtern, erneutes Antippen dreht die Richtung
const thSort = (st, k, t, cls = '') => `<th class="${cls} sortierbar" data-act="sort" data-k="${k}">${t}${st.k === k ? (st.d > 0 ? ' ▲' : ' ▼') : ''}</th>`;
function sortiere(liste, st, wert) {
  const v = x => wert(x, st.k), leer = x => x === '' || x === null || x === undefined;
  return liste.map((x, i) => ({ x, w: v(x), i })).sort((a, b) => {
    if (leer(a.w) !== leer(b.w)) return leer(a.w) ? 1 : -1; // Leere immer ans Ende
    const c = typeof a.w === 'number' && typeof b.w === 'number' ? a.w - b.w : String(a.w).localeCompare(String(b.w), 'de', { numeric: true, sensitivity: 'base' });
    return (c || a.i - b.i) * (c ? st.d : 1);
  }).map(z => z.x);
}
function sortKlick(st, k, absteigend = []) { if (st.k === k) st.d = -st.d; else { st.k = k; st.d = absteigend.includes(k) ? -1 : 1; } }
const zahlMarke = o => zahlungOffen(o) ? ' <span class="marke rot">Zahlung offen</span>' : '';
const statusMarke = s => s === 'abgeholt' ? '<span class="marke blau">abgeholt</span>' : s === 'gepackt' ? '<span class="marke gruen">gepackt</span>' : '<span class="marke">offen</span>';
// bewusst überbelegt (Bestellung bleibt trotz „reicht nicht“ bei diesem Tier): gelb statt rot
const rotZeile = (ch, o) => String(ch || '').startsWith('reicht') && !(o && o.ueberbelegt);
function checkMarke(txt, o) {
  if (!txt) return '';
  if (o && o.ueberbelegt && txt.startsWith('reicht')) return `<span class="marke gelb">bewusst überbelegt</span> <span class="klein">${esc(txt.replace(/^reicht nicht: /, ''))}</span>`;
  if (txt === 'ok') return '<span class="marke gruen">ok</span>';
  if (txt.startsWith('Warteliste')) return '<span class="marke gelb">Warteliste</span>';
  if (txt.startsWith('Abholtermin')) return '<span class="marke gelb">Termin – noch kein Tier</span>';
  return `<span class="marke rot">${esc(txt)}</span>`;
}
function tierOptionen(gewaehlt, mitAuto, vorschlag) {
  let h = mitAuto ? opt('', `automatisch${vorschlag ? ' → ' + vorschlag : ''}`, !gewaehlt) : '';
  for (const t of tiereSortiert()) { const tp = topfTier(S, t.name); h += opt(t.name, `${t.name}${t.abhol ? ' – Abholung ' + fmtDate(t.abhol) : ''}${tp && tp.glieder ? ' (ein Topf: ' + tp.name + ')' : ''}`, gewaehlt === t.name); }
  // Abholtermine ohne Tier (seit 3.5): Bestellung auf den Termin, das Tier kommt später
  for (const x of termine(S).filter(x => x.datum >= todayISO() && !terminTiere(S, x).length && !terminAbgearbeitet(S, x))) h += opt('termin:' + x.id, `Abholtermin ${fmtDate(x.datum)} – noch ohne Tier${x.notiz ? ' (' + x.notiz + ')' : ''}`, gewaehlt === 'termin:' + x.id);
  if (String(gewaehlt).startsWith('termin:') && !termine(S).some(x => 'termin:' + x.id === gewaehlt && x.datum >= todayISO() && !terminTiere(S, x).length)) { const x = terminById(S, gewaehlt.slice(7)); if (x) h += opt(gewaehlt, `Abholtermin ${fmtDate(x.datum)}`, true); }
  h += opt('Warteliste', 'Warteliste', gewaehlt === 'Warteliste');
  if (gewaehlt && gewaehlt !== 'Warteliste' && !String(gewaehlt).startsWith('termin:') && !tier(S, gewaehlt)) h += opt(gewaehlt, gewaehlt + ' (unbekannt)', true);
  else if (gewaehlt && tier(S, gewaehlt) && tier(S, gewaehlt).archiv) h += opt(gewaehlt, gewaehlt + ' (Archiv)', true);
  return h;
}

// =====================================================================
//  Übersicht
// =====================================================================
function viewStart() {
  titel('Übersicht');
  const heute = todayISO();
  const kommende = tiereSortiert().filter(t => !t.abhol || t.abhol >= isoOf(new Date(Date.now() - 14 * 864e5)));
  const ls = letzteSicherungZeit();
  const tage = ls ? Math.floor((Date.now() - ls) / 864e5) : null;
  let h = '';
  // seit 3.7.16 (Keep it simple): oben das, was das Team braucht – Abholen und Bezahlung offen; danach Hinweise.
  // Zahlenkästen, doppelter Knopf „+ Neue Bestellung“ (steht links im Menü) und „Abholtermine ohne Tier“ (stehen unter Abholtermine) entfallen.
  // Abholen / Noch nicht abgeholt (seit 3.7.13, Wunsch Nutzer 28.11.): alle gepackten Bestellungen – auch von abgeschlossenen Tieren –,
  // Suche nach Name oder Nr. → Lagerplatz, Nr., Wert gewogen (Richtwert für die Kasse); gelb nach x Tagen seit dem Packen (Einstellung)
  const na = nichtAbgeholt(S);
  if (na.length) {
    const gelbT = abholGelbTage(S), nGelb = na.filter(o => abholUeberfaellig(S, o)).length;
    const terminTxtO = o => { const t = tier(S, o.tier); return t && t.abhol ? fmtDate(t.abhol) + (t.archiv ? ' <span class="klein">(abgeschlossen)</span>' : '') : ''; };
    h += `<div class="karte" id="abholkarte"><h3 style="margin-top:0">Abholen – noch nicht abgeholt <span class="marke blau">${na.length}</span>${nGelb ? ` <span class="marke gelb">${nGelb} seit ${gelbT} Tagen oder länger</span>` : ''}</h3>
      <input class="feld" id="abholSuche" type="search" placeholder="Name oder Nr. eintippen" value="${esc(ui.abholSuche || '')}" style="max-width:420px;font-size:21px;margin-bottom:8px" autocomplete="off"> <span class="klein" id="abholTreffer"></span>
      <div class="tabwrap"><table class="tab" id="abholTab"><thead><tr><th class="r">Nr.</th><th>Name</th><th>Lagerplatz</th><th class="r">Wert gewogen</th><th>Notiz</th><th>Abholtermin</th><th>gepackt</th><th></th></tr></thead><tbody>
      ${na.map(o => { const gelb = abholUeberfaellig(S, o), tg = gepacktSeitTagen(o); return `<tr class="${gelb ? 'gelb' : ''}" data-nr="${o.nr}" data-such="${esc([nrText(o), o.nr, o.name].join(' ').toLowerCase())}">
        <td class="r fett" style="font-size:20px"><a href="#/bestellung/${o.nr}">${esc(nrText(o))}</a></td><td class="fett" style="font-size:19px">${esc(o.name)}${o.tel ? `<div class="klein"><a href="tel:${esc(o.tel)}" data-act="anrufen">${esc(o.tel)}</a></div>` : ''}</td>
        <td class="fett" style="font-size:20px">${esc(lagerText(o) || '–')}</td>
        <td class="r fett" style="font-size:20px">${has(o.endbetrag) ? fmtEur(o.endbetrag) : `<span class="klein">ca.</span> ${fmtEur(schaetzpreis(S, o))}`}</td>
        <td class="klein" style="max-width:260px">${o.packNotiz ? `<div class="packnotiz-k">${esc(o.packNotiz)}</div>` : ''}</td>
        <td>${terminTxtO(o)}</td><td class="klein">${o.gepacktAm ? fmtDate(o.gepacktAm) + (tg ? ` <span class="${gelb ? 'warn' : ''}">(seit ${tg} Tag${tg === 1 ? '' : 'en'})</span>` : '') : ''}</td>
        <td class="r"><button class="btn haupt" data-act="abgeholtNa" data-nr="${o.nr}">abgeholt …</button> <button class="btn klein" data-act="aufloesenNa" data-nr="${o.nr}">kommt nicht …</button></td></tr>`; }).join('')}
      </tbody></table></div><p class="klein" style="margin:6px 0 0">Nicht dabei? Dann ist die Bestellung noch nicht gepackt.</p></div>`;
  }
  // Bezahlung offen: abgeholte Bestellungen, die noch nicht bezahlt sind
  const zo = offeneZahlungen(S);
  if (zo.length) {
    const summe = zo.reduce((s, o) => s + (has(o.endbetrag) ? num(o.endbetrag) : schaetzpreis(S, o)), 0);
    h += `<div class="karte zahlkarte"><h3 style="margin-top:0">Bezahlung offen <span class="marke rot">${zo.length}</span> <span class="klein">– zusammen ca. ${fmtEur(summe)}</span></h3>
      <div class="tabwrap"><table class="tab"><thead><tr><th class="r">Nr.</th><th>Name</th><th>Telefon</th><th>Tier</th><th>abgeholt am</th><th class="r">Betrag</th><th></th></tr></thead><tbody>
      ${zo.map(o => `<tr class="klick" data-act="zbest" data-nr="${o.nr}"><td class="r fett">${nrText(o)}</td><td class="fett">${esc(o.name)}</td><td>${o.tel ? `<a href="tel:${esc(o.tel)}" data-act="anrufen">${esc(o.tel)}</a>` : ''}</td><td>${esc(tierAnzeige(S, o.tier))}</td><td>${fmtDate(o.abgeholtAm)}</td>
        <td class="r">${has(o.endbetrag) ? fmtEur(o.endbetrag) : `<span class="klein">ca.</span> ${fmtEur(schaetzpreis(S, o))}`}</td><td class="r"><button class="btn klein haupt" data-act="zbezahlt" data-nr="${o.nr}">bezahlt ✓</button></td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  // Rote Metzgerkiste ausgeliehen (seit 3.7.31, Wunsch Nutzer 12.12.): wie „Bezahlung offen“, auch nach „Tier abschließen“
  const rk = roteKisten(S);
  if (rk.length) {
    h += `<div class="karte kistekarte"><h3 style="margin-top:0">Rote Metzgerkiste ausgeliehen <span class="marke rot">${rk.length}</span></h3>
      <div class="tabwrap"><table class="tab"><thead><tr><th class="r">Nr.</th><th>Name</th><th>Telefon</th><th>Tier</th><th>abgeholt am</th><th></th></tr></thead><tbody>
      ${rk.map(o => `<tr class="klick" data-act="zbest" data-nr="${o.nr}"><td class="r fett">${nrText(o)}</td><td class="fett">${esc(o.name)}</td><td>${o.tel ? `<a href="tel:${esc(o.tel)}" data-act="anrufen">${esc(o.tel)}</a>` : ''}</td><td>${esc(tierAnzeige(S, o.tier))}</td><td>${o.abgeholtAm ? fmtDate(o.abgeholtAm) : ''}</td>
        <td class="r"><button class="btn klein haupt" data-act="kistezurueck" data-nr="${o.nr}">zurückgegeben ✓</button></td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  if (S.bestellungen.length && (tage === null || tage >= (S.settings.sicherungUrl ? 3 : 7)))
    h += `<div class="hinweis zeile"><div class="platz"><b>Datensicherung:</b> ${tage === null ? 'Es gibt noch keine Sicherung.' : `Letzte Sicherung vor ${tage} Tagen.`} ${S.settings.sicherungUrl ? 'Die automatische Sicherung hat nicht geklappt' + (autoMeta.fehler ? ' (' + esc(autoMeta.fehler) + ')' : '') + '. Bitte ins WLAN gehen oder unter Einstellungen prüfen.' : 'Bitte zu Hause im WLAN eine Sicherung erstellen.'}</div><button class="btn haupt" data-act="sichern">Jetzt sichern</button></div>`;
  if (!sicherungPw) h += `<div class="hinweis zeile"><div class="platz"><b>Sicherungs-Passwort fehlt:</b> Sicherungen werden jetzt verschlüsselt. Bis ein Passwort festgelegt ist, wird nichts gesichert.</div><a class="btn haupt" href="#/einstellungen/daten">Passwort festlegen</a></div>`;
  const inaktiv = inaktiveKunden(S).length;
  if (inaktiv) h += `<div class="hinweis zeile"><div class="platz"><b>Datenschutz:</b> ${inaktiv} Kunde${inaktiv > 1 ? 'n haben' : ' hat'} seit über ${kundenFrist(S)} Jahren nicht bestellt und ${inaktiv > 1 ? 'sollten' : 'sollte'} anonymisiert werden.</div><a class="btn" href="#/einstellungen/daten">Ansehen</a></div>`;
  // Preislisten: kommende neue Bestellzettel / gerade gewechselte Preise
  const plAkt = preislisteAm(S, heute), plNeu = preislisten(S).find(p => p.ab > heute);
  if (plNeu) h += `<div class="hinweis zeile"><div class="platz"><b>Neue Preise ab ${fmtDate(plNeu.ab)}:</b> Die Bestellzettel mit den neuen Preisen sind fertig und können schon gedruckt werden.</div><a class="btn" href="#/vordrucke">Vordrucke</a></div>`;
  else if (plAkt && preislisten(S).length > 1 && plAkt.ab <= heute && plAkt.ab >= isoOf(new Date(Date.now() - 14 * 864e5)))
    h += `<div class="hinweis zeile"><div class="platz"><b>Seit ${fmtDate(plAkt.ab)} gelten neue Preise:</b> Bitte die neuen Bestellzettel drucken – die alten liegen im Archiv unter Vordrucke.</div><a class="btn" href="#/vordrucke">Vordrucke</a></div>`;
  if (!ui.dauerhaft) h += `<div class="hinweis klein">Hinweis: Der dauerhafte Speicher ist noch nicht bestätigt. Bitte die App über „Zum Startbildschirm hinzufügen“ installieren – dann löscht Android die Daten nicht von selbst.</div>`;
  // Zusagen fehlen bei Terminen in den nächsten 21 Tagen
  const ohneZusage = termine(S).filter(x => x.datum >= heute && x.datum <= isoOf(new Date(Date.now() + 21 * 864e5)) && !terminAbgearbeitet(S, x) && (!x.zusageSchlachter || !x.zusageMetzger) && (terminTiere(S, x).length || ordersOfTermin(S, x).length));
  if (ohneZusage.length) h += `<div class="hinweis"><b>Zusagen fehlen:</b> ${ohneZusage.map(x => `<a class="btn klein" href="#/termin/${esc(x.id)}">${fmtDate(x.datum)}</a> – ${[!x.zusageSchlachter ? 'Schlachter' : '', !x.zusageMetzger ? 'Metzger' : ''].filter(Boolean).join(' und ')}`).join(' · ')}</div>`;
  if (ui.letzteNr) h += `<p class="klein">Zuletzt gespeichert: <a href="#/bestellung/${ui.letzteNr}">Bestellung Nr. ${esc(nrText(S.bestellungen.find(x => x.nr === ui.letzteNr) || { nr: ui.letzteNr }))}</a></p>`;
  h += `<h2>Tiere</h2>`;
  if (!kommende.length) h += `<div class="karte">Noch keine Tiere angelegt. <a href="#/tier/neu">Tier anlegen</a></div>`;
  h += '<div class="raster">' + kommende.map(tierKarte).join('') + '</div>';
  h += `<p style="margin-top:16px"><a class="btn" href="#/vordrucke">🖨 Vordrucke drucken</a></p>`;
  inhalt().innerHTML = h;
  ui.acts.sichern = async () => { if (S.settings.sicherungUrl) { const r = await autoSicherung(true); if (r.ok) { meldung('Sicherung in Google Drive abgelegt: ' + r.datei); render(); return; } meldung('Google-Drive-Sicherung fehlgeschlagen: ' + (r.fehler || r.uebersprungen), true); } sicherungErstellen(true); };
  ui.acts.tier = el => gehe('#/schlachttag/menge?tier=' + encodeURIComponent(el.dataset.t));
  ui.acts.termin = el => gehe('#/termin/' + encodeURIComponent(el.dataset.id));
  ui.acts.zbest = el => gehe('#/bestellung/' + el.dataset.nr);
  // seit 3.7.30 (Wunsch Nutzer 11.12.): nicht abgeholte Bestellung auflösen – löschen oder neu terminieren, Ware geht an den Hofladen
  ui.acts.aufloesenNa = async el => {
    const o = S.bestellungen.find(x => x.nr === +el.dataset.nr); if (!o) return;
    const t = tier(S, o.tier), archiv = !!(t && t.archiv), zielStd = naechsterTermin(S, zielVon(o)) || 'Warteliste';
    const { k, werte } = await dialogFelder(`Nr. ${nrText(o)} wird nicht abgeholt`, `<p style="font-size:19px"><b>${esc(o.name)}</b>${o.tel ? ' (' + esc(o.tel) + ')' : ''}${o.lagerOrt ? ' · ' + esc(lagerText(o)) : ''}</p>
      <p>${esc(bestellText(S, o))}</p>
      <p class="hinweis">Die gepackte Ware geht an den <b>Hofladen</b>: ${archiv ? 'Sie wird gleich unter „Hofladen“ eingetragen (mit den gewogenen Mengen).' : 'Sie zählt wieder als Rest in den Kisten und kommt beim „Tier abschließen“ zum Hofladen.'}</p>
      <label class="f" style="margin-bottom:10px">Falls neu terminieren: auf<select class="feld" id="auziel">${teilZielOptionen(o, zielStd, true)}</select></label>
      <p class="klein">Neu terminieren: Die Bestellung ist dort wieder offen (Nummer bleibt) und wird neu gepackt. Löschen kann nicht rückgängig gemacht werden.</p>`,
      [{ k: 'x', t: 'Abbrechen' }, { k: 'weg', t: 'Bestellung löschen', cls: 'rot' }, { k: 'neu', t: 'Neu terminieren', cls: 'haupt' }]);
    if (k !== 'weg' && k !== 'neu') return;
    const nrT = nrText(o);
    if (k === 'weg' && !(await frage('Bestellung löschen', `Bestellung Nr. ${esc(nrT)} von <b>${esc(o.name)}</b> wirklich löschen? Die Ware geht an den Hofladen.`, 'Löschen', 'Abbrechen', 'rot'))) return;
    const ziel = k === 'neu' ? ((werte && werte.auziel) || zielStd) : '';
    const n = bestellungAufloesen(S, o, ziel); speichern(); render();
    meldung(k === 'weg' ? `Nr. ${nrT} gelöscht – Ware an den Hofladen${n ? ` (${n} Einträge)` : ''}.` : `Nr. ${nrT} ist jetzt offen bei ${zielText(S, zielVon(o))} – Ware an den Hofladen${n ? ` (${n} Einträge)` : ''}.`);
  };
  ui.acts.abgeholtNa = async el => { const o = S.bestellungen.find(x => x.nr === +el.dataset.nr); if (!o) return; if (await abholDialog(o)) { ui.abholSuche = ''; speichern(); render(); } };
  const aSuch = $('#abholSuche');
  if (aSuch) {
    const filtern = () => {
      const w = String(ui.abholSuche || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      let n = 0; const trs = [...document.querySelectorAll('#abholTab tbody tr[data-nr]')];
      for (const tr of trs) { const ok = w.every(x => /^\d+$/.test(x) ? tr.dataset.such.split(/[\s.\-–,/]+/).includes(x) : tr.dataset.such.includes(x)); tr.style.display = ok ? '' : 'none'; if (ok) n++; }
      $('#abholTreffer').textContent = w.length ? `${n} von ${trs.length}` : '';
    };
    aSuch.addEventListener('input', () => { ui.abholSuche = aSuch.value; filtern(); }); filtern();
  }
  ui.acts.anrufen = el => { location.href = el.getAttribute('href'); };
  ui.acts.zbezahlt = async el => {
    const o = S.bestellungen.find(x => x.nr === +el.dataset.nr); if (!o) return;
    if (!(await frage('Bezahlt', `Nr. ${nrText(o)} – <b>${esc(o.name)}</b>${has(o.endbetrag) ? ' (' + fmtEur(o.endbetrag) + ')' : ''} als bezahlt markieren?`, 'Bezahlt ✓', 'Abbrechen'))) return;
    o.zahlungOffen = false; speichern(); meldung(`Nr. ${nrText(o)}: bezahlt.`); render();
  };
  ui.acts.kistezurueck = async el => {
    const o = S.bestellungen.find(x => x.nr === +el.dataset.nr); if (!o) return;
    if (!(await frage('Kiste zurück', `Nr. ${nrText(o)} – <b>${esc(o.name)}</b>: rote Metzgerkiste zurückgegeben?`, 'Zurückgegeben ✓', 'Abbrechen'))) return;
    delete o.roteKiste; speichern(); meldung(`Nr. ${nrText(o)}: rote Kiste zurück.`); render();
  };
}
// Zusagen Schlachter/Metzger eines Abholtermins (seit 3.5.3)
const zusageZeile = x => `<div class="klein">Zusage Schlachter: ${x.zusageSchlachter ? '<b class="ok">✓</b>' : '<b class="warn">offen</b>'} · Metzger: ${x.zusageMetzger ? '<b class="ok">✓</b>' : '<b class="warn">offen</b>'}</div>`;
function tierKarte(t) {
  const i = tierInfo(S, t);
  const nen = i.maxPak || 1;
  // Balken = verkauft (Fleisch + Knochen) wie in der Mengenprüfung; bei gemeinsamer Abholung für den ganzen Topf
  const mp = mengenpruefung(S, t.name), q = mp && mp.summen && mp.summen.gesamt.quote !== null ? mp.summen.gesamt.quote : 0;
  const pct = Math.min(100, q * 100), topf = mp && mp.tier && mp.tier.glieder ? mp.tier.name : '';
  return `<div class="karte tierkarte" data-act="tier" data-t="${esc(t.name)}">
    <div class="kopfz"><span class="name">${esc(t.name)}</span><span class="klein">${esc(t.typ || '')}</span></div>
    <div class="klein">Abholung: <b>${t.abhol ? fmtDate(t.abhol) : 'offen'}</b>${t.schlacht ? ' · Schlachtung ' + fmtDate(t.schlacht) : ''}</div>
    <div class="balken ${q > 1.0001 ? 'ueber' : q >= 0.9999 ? 'voll' : ''}"><div style="width:${pct}%"></div></div>
    <div class="klein">verkauft: <b>${fmtNum(q * 100, 0)} %</b>${topf ? ` <span class="klein">(${esc(topf)} zusammen)</span>` : ''}</div>
    <div class="klein">Genusspakete: <b>${fmtNum(i.pakete)}</b> von ${nen} · frei ${fmtNum(i.frei)}</div>
    <div class="klein">${i.anzahl} Bestellungen${i.reichtNicht ? ` · <span class="warn">${i.reichtNicht} reicht nicht</span>` : ''}${i.ueberbelegt ? ` · <span class="klein">${i.ueberbelegt} bewusst überbelegt</span>` : ''}</div>${t.abhol && terminAm(S, t.abhol) ? zusageZeile(terminAm(S, t.abhol)) : ''}</div>`;
}

// =====================================================================
//  Bestellformular
// =====================================================================
// Fehlmengen-Tabelle (bestellt / verfügbar / fehlt) – Formular und Meldung „Termin voll“
function mcheckTabelle(fd) {
  return `${fd.zeilen.length ? `<table class="tab mcheck-tab"><thead><tr><th>Artikel</th><th class="r">bestellt</th><th class="r">verfügbar</th><th class="r">fehlt</th></tr></thead><tbody>${fd.zeilen.map(z => {
        const stk = n => z.stkBestellt !== undefined ? ` <span class="klein">(${fmtNum(n)} ${esc(z.stkText)})</span>` : z.btlBestellt !== undefined ? ` <span class="klein">(${fmtNum(n)} Btl)</span>` : '';
        const nB = z.stkBestellt !== undefined ? z.stkBestellt : z.btlBestellt, nV = z.stkVerf !== undefined ? z.stkVerf : z.btlVerf;
        if (z.stkText === 'Stück') return `<tr><td class="fett">${esc(z.art)}</td><td class="r">${fmtNum(z.stkBestellt)} Stk</td><td class="r">ca. ${fmtNum(z.stkVerf)} Stk</td><td class="r warn">${fmtNum(z.stkBestellt - z.stkVerf)} Stk</td></tr>`; // seit 3.7.29: in Stück bestellt → nur Stück
        return `<tr><td class="fett">${esc(z.art)}</td><td class="r">${fmtNum(z.bestelltKg, 2)} kg${stk(nB)}</td><td class="r">ca. ${fmtNum(z.verfuegbarKg, 2)} kg${stk(nV)}</td><td class="r warn">${fehlKgText(z.fehltKg)}${nB !== undefined ? ` <span class="klein">(${fmtNum(nB - nV)} ${z.stkBestellt !== undefined ? 'Stk' : 'Btl'})</span>` : ''}</td></tr>`; }).join('')}</tbody></table>` : ''}
      ${fd.sonst.length ? `<p style="margin:6px 0">${fd.sonst.map(esc).join('<br>')}</p>` : ''}`;
}
// Rest einer Bestellung, der auf dem Ziel nicht mehr reicht – in Eingabeeinheit je Zeile (für die Teilbestellung)
function restMengen(fd) {
  const m = {};
  for (const z of (fd && fd.zeilen) || []) {
    if (z.packBestellt !== undefined) m[z.art] = z.packBestellt - z.packVerf; // seit 3.7.30: ganze Packungen
    else if (z.stkBestellt !== undefined) m[z.art] = z.stkBestellt - z.stkVerf;
    else if (z.btlBestellt !== undefined) m[z.art] = z.btlBestellt - z.btlVerf;
    else m[z.art] = Math.max(0, Math.ceil((z.bestelltKg - z.neu) * 10 - 1e-9) / 10);
  }
  return m;
}
// Termin voll beim Eintragen (seit 3.5, Entscheidung Nutzer 25.11.): nicht still verschieben, sondern melden und wählen lassen.
// gespeichert = die Bestellung steht schon in S (Rest einer Teilbestellung). Ergebnis: 'ok' | 'zurueck' | { teil: ziel, mengen }
async function terminVollDialog(o, gespeichert) {
  for (let runde = 0; runde < 20; runde++) {
    const ziel = zielVon(o);
    const fd = passtAufZiel(S, o, ziel);
    if (!fd || fd.ok) return 'ok';
    const next = naechsterTermin(S, ziel), xN = next ? zielTermin(S, next) : null, x = zielTermin(S, ziel);
    const rest = restMengen(fd), mitRest = Object.values(rest).some(v => v > 0) && teilBleibtEtwas(S, o, rest); // seit 3.6: nicht, wenn nichts übrig bliebe
    const wurzel = o.teilVon || o.nr || nextNr(S), teilNr = wurzel ? `${wurzel}-${S.bestellungen.filter(y => y.teilVon === wurzel).reduce((m, y) => Math.max(m, num(y.teilNr) || 2), 1) + 1}` : '…-2';
    const spaet = (z, xx) => xx && o.wunsch && xx.datum > o.wunsch ? ` <span class="warn">(nach dem Wunschtermin ${fmtDate(o.wunsch)})</span>` : '';
    const html = `<p><b>${esc(zielText(S, ziel))}</b> ist für ${gespeichert ? `den Rest Nr. ${esc(nrText(o))}` : 'diese Bestellung'} zu voll – ${fd.zeilen.length ? 'nur eine Teilbestellung möglich' : 'passt nicht mehr'}.</p>
      ${fd.obergrenze ? `<p class="klein">Tier steht noch nicht fest – gerechnet mit einem ${esc(fd.obergrenze.typ)}n mit ${fmtNum(fd.obergrenze.sg)} kg (größtes übliches Tier).</p>` : ''}${mcheckTabelle(fd)}
      ${next ? `<p>Nächster Termin: <b>${esc(zielText(S, next))}</b>${spaet(next, xN)}.</p>` : '<p class="warn">Es gibt keinen späteren Abholtermin – bitte unter „Abholtermine“ anlegen.</p>'}
      <p class="klein">Bitte mit dem Kunden absprechen. Es wird nichts automatisch verschoben.</p>`;
    const kn = [{ k: 'zurueck', t: gespeichert ? 'So lassen' : 'Zurück zum Formular' }, { k: 'ueber', t: 'Bewusst überbelegen', cls: 'braun' }];
    if (next && mitRest && !gespeichert) kn.push({ k: 'teil', t: `Teilbestellung – Rest als Nr. ${teilNr} auf ${fmtDate(xN.datum)}`, cls: '' });
    if (next) kn.push({ k: 'naechst', t: `Alles auf ${fmtDate(xN.datum)}`, cls: 'haupt' });
    const k = await dialog(`Termin ${x ? fmtDate(x.datum) : ''} voll`, html, kn);
    if (k === 'naechst') { zielSetzen(o, next); delete o.ueberbelegt; if (gespeichert) o.rang = nextRang(S); continue; } // dort gleich wieder prüfen
    if (k === 'teil') return { teil: next, mengen: rest };
    if (k === 'ueber') { o.ueberbelegt = true; return 'ok'; }
    return gespeichert ? 'ok' : 'zurueck';
  }
  return 'ok';
}
function leereBestellung() {
  return { nr: null, eingang: todayISO(), tier: '', name: '', tel: '', mail: '', weg: '', notiz: '', wunsch: '', pakete: 0, pakVak: 0, pos: {}, sonder: [], endbetrag: null, status: 'offen' };
}
function viewBestellung(nr, q, vorlage) {
  let o;
  if (vorlage) o = vorlage;
  else if (nr) {
    const vorh = S.bestellungen.find(x => x.nr === nr);
    if (!vorh) { inhalt().innerHTML = `<div class="fehlerbox">Bestellung Nr. ${nr} gibt es nicht.</div>`; return; }
    o = JSON.parse(JSON.stringify(vorh));
  } else {
    o = leereBestellung();
    if (q && q.get('kunde')) { const k = S.kunden.find(x => x.nr === +q.get('kunde')); if (k) { o.name = k.name; o.tel = k.tel; o.mail = k.mail; } }
    if (q && q.get('tier')) o.tier = q.get('tier');
    // Termin hat schon ein Tier → Bestellung gleich auf das Tier (seit 3.6; vorher landete sie als „Termin ohne Tier“ und fehlte beim Tier)
    if (q && q.get('termin') && terminById(S, q.get('termin'))) { const gl = terminTiere(S, terminById(S, q.get('termin'))); if (gl.length) o.tier = gl[0].name; else { o.tier = 'Warteliste'; o.termin = q.get('termin'); } }
  }
  // seit 3.7.28: alte Filet-Bestellung „2 Filet“ (Anzahl ohne g, ohne ganz) im Formular in kg umrechnen (Stückgewicht wie bisher) – gespeichert wird erst mit „Speichern“
  for (const n of GANZ_ZEILE) { const p = o.pos && o.pos[n]; if (p && num(p.anzahl) > 0 && !(num(p.g) > 0) && !(num(p.menge) > 0) && !ganzZeileSonder(o, n)) { const kg = qty(S, o, n); p.menge = kg > 0 ? r3(kg) : null; p.anzahl = null; } }
  delete o.fest; // seit 3.7.30: im Formular immer mit den echten Feldern rechnen (festgehaltener Text/Menge kommt beim Speichern wieder)
  ui.o = o; ui.formDirty = false; ui.packZeigen = false; ui.formVors = null; clearTimeout(ui.formTimer);
  titel(nr ? `Bestellung Nr. ${nrText(o)}` : 'Neue Bestellung');
  const st = S.settings;
  const artRows = S.artikel.map((a, i) => {
    const p = o.pos[a.name] || {};
    const eh = einheitForm(a);
    const kgArt = eh === 'kg';
    return `<tr data-i="${i}">
      <td class="name">${esc(a.name)}${teilAuswahl(S, a.name).length ? teilZeileHtml(o, a.name) : ''}</td>
      <td style="width:76px">${kgArt ? `<input class="feld zahl" inputmode="numeric" data-in="pos" data-f="anzahl" value="${has(p.anzahl) ? fmtIn(p.anzahl, 3) : ''}" placeholder="Anz.">` : ''}</td>
      <td style="width:86px">${kgArt ? `<input class="feld zahl" inputmode="numeric" data-in="pos" data-f="g" value="${has(p.g) ? fmtIn(p.g, 0) : ''}" placeholder="g">` : ''}</td>
      <td style="width:96px"><input class="feld zahl${kgArt ? ' auto' : ''}" inputmode="decimal" data-in="pos" data-f="menge" value="${has(p.menge) ? fmtIn(p.menge, 3) : ''}" placeholder="${eh === 'kg' ? 'kg' : eh}"${kgArt ? ' readonly' : ''}></td>
      <td class="einh">${eh === 'Btl' ? `Btl<br><span class="klein" style="white-space:nowrap">à ${fmtNum(a.beutelG)} g</span>` : eh}</td>
      <td class="packspalte" style="width:150px">${kgArt ? `<input class="feld klein" data-in="pos" data-f="pack" value="${esc(p.pack || '')}" placeholder="${a.name === HACK ? 'z. B. 2x500+700' : a.name === 'Rouladen' ? 'z. B. 4+4 Stk' : ''}"><div class="klein packinfo">${(() => { const r = p.pack ? packParse(S, a, p.pack) : null; return r ? esc(r.fehler || '= ' + r.text) : ''; })()}</div>` : ''}</td>
      <td class="c">${a.amStueck ? `<label class="check"><input type="checkbox" data-in="pos" data-f="amStueck"${p.amStueck ? ' checked' : ''}></label>` : GANZ_ZEILE.includes(a.name) || a.name === BRATEN ? `<label class="check ganzzeile"${ganzZeileMoeglich(o, a.name) ? '' : ' style="display:none"'}><input type="checkbox" data-in="ganzzeile"${ganzZeileSonder(o, a.name) ? ' checked' : ''}></label>` : ''}</td>
      <td class="c"><label class="check"><input type="checkbox" data-in="pos" data-f="vak"${istVak(o.pos[a.name] || { vak: vakStandard(a.name) }) ? ' checked' : ''}></label></td>
    </tr>`;
  }).join('');
  // „Packungen“ (z. B. 2x500+700) nur auf Antippen bzw. wenn schon etwas drinsteht (seit 3.7.16, Keep it simple)
  const packAn = ui.packZeigen || Object.values(o.pos || {}).some(p => p && p.pack);
  const sonderRows = () => (o.sonder.length ? o.sonder : []).map((s, i) => sonderZeile(s, i)).join('');
  const letzte = !nr && o.name ? letzteBestellungVon(o.name) : null;
  inhalt().innerHTML = `
  <div class="zeile" style="margin-bottom:10px"><h1 class="platz" style="margin:0;white-space:nowrap">${nr ? `Bestellung Nr. ${nrText(o)}` : 'Neue Bestellung'}</h1>
    ${nr ? `${o.lagerOrt ? `<span class="marke blau" style="font-size:15px;padding:6px 12px">${esc(lagerText(o))}</span>` : ''}<button class="btn" data-act="lager">Lagerplatz …</button><select class="feld" style="width:auto" data-in="kopf" data-f="status">${['offen', 'gepackt', 'abgeholt'].map(s => opt(s, s, (o.status || 'offen') === s)).join('')}</select><label class="check zahlcheck" id="zahlbox" style="${(o.status || 'offen') === 'abgeholt' ? '' : 'display:none'}"><input type="checkbox" id="zahloffen"${o.zahlungOffen ? ' checked' : ''}> Bezahlung offen</label><label class="check zahlcheck" id="kistebox" style="${(o.status || 'offen') === 'abgeholt' ? '' : 'display:none'}"><input type="checkbox" id="rotekiste"${o.roteKiste ? ' checked' : ''}> rote Kiste ausgeliehen</label>
    <button class="btn" data-act="teilen">Teilen …</button><button class="btn rot" data-act="loeschen">Löschen</button>` : ''}
    ${ui.letzteNr && !nr ? `<a class="btn klein" href="#/bestellung/${ui.letzteNr}">Zuletzt: Nr. ${esc(nrText(S.bestellungen.find(x => x.nr === ui.letzteNr) || { nr: ui.letzteNr }))} öffnen</a>` : ''}</div>
  <div id="fehler"></div>
  <div id="mcheck"></div>
  <div class="spalten2">
    <div>
      <div class="karte"><h3 style="margin-top:0">Kunde</h3>
        <div class="formraster">
          <div class="f ganz kdsuche"><label class="f">Name<input class="feld" data-in="kopf" data-f="name" id="kdname" value="${esc(o.name)}" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Nachname, Vorname – Vorschläge aus der Kundenliste"></label><div id="kdvorschlag" class="kdvorschlag"></div></div>
          <div class="ganz klein" id="kdinfo"></div>
          <label class="f">Telefon<input class="feld" type="tel" data-in="kopf" data-f="tel" value="${esc(o.tel)}"></label>
          <label class="f">Mail<input class="feld" type="email" data-in="kopf" data-f="mail" value="${esc(o.mail)}"></label>
          <label class="f">Bestellweg<select class="feld" data-in="kopf" data-f="weg">${opt('', '–', !o.weg)}${S.wege.map(w => opt(w, w, o.weg === w)).join('')}</select></label>
          <label class="f">Eingang<input class="feld" type="date" data-in="kopf" data-f="eingang" value="${esc(o.eingang)}"></label>
        </div>
      </div>
      <div class="karte"><h3 style="margin-top:0">Tier & Termin</h3>
        <div class="formraster">
          <label class="f">Wunschtermin <span class="klein">(leer = nächster Termin)</span><input class="feld" type="date" data-in="kopf" data-f="wunsch" value="${esc(o.wunsch)}"></label>
          <label class="f">Abholtermin / Tier<select class="feld" id="tierwahl" data-in="kopf" data-f="tier"></select></label>
          <label class="zeile ganz" style="gap:10px;align-items:center"><input type="checkbox" data-in="frueher" style="width:32px;height:32px"${o.frueher ? ' checked' : ''}> <b>früher möglich</b> <span class="klein">– Kunde könnte auch früher abholen</span></label>
          <div class="ganz klein" id="tierinfo"></div>
        </div>
      </div>
      <div class="karte"><h3 style="margin-top:0">Genusspakete <span class="klein">(ca. ${fmtNum(paketGewicht(S), 1)} kg, ${fmtEur(paketPreisKg(S, preislisteAm(S, preisDatum(S, o))))}/kg)</span></h3><div class="klein" style="margin:-4px 0 8px">${esc(paketListe(S).map(p => (num(p.anzahl) > 1 ? fmtNum(p.anzahl) + ' ' : fmtNum(num(p.anzahl) * paketG(S, p) / 1000, 2) + ' kg ') + p.art).join(' · '))}</div>
        <div class="zeile">
          <div><div class="klein fett">Anzahl</div><div class="stepper"><button data-act="step" data-f="pakete" data-d="-1">−</button><input class="feld zahl" inputmode="numeric" data-in="kopf" data-f="pakete" value="${num(o.pakete) || ''}"><button data-act="step" data-f="pakete" data-d="1">+</button></div></div>
          <div><div class="klein fett">davon vakuumiert (${fmtEur(vakPreisPaket(S, preislisteAm(S, preisDatum(S, o))))})</div><div class="stepper"><button data-act="step" data-f="pakVak" data-d="-1">−</button><input class="feld zahl" inputmode="numeric" data-in="kopf" data-f="pakVak" value="${num(o.pakVak) || ''}"><button data-act="step" data-f="pakVak" data-d="1">+</button></div></div>
        </div>
      </div>
      <div class="karte"><label class="f ganz"><span class="fett">Notiz</span> <span class="klein">– steht beim Kommissionieren und auf der Abholliste</span><textarea class="feld notizfeld" rows="4" data-in="kopf" data-f="packNotiz" placeholder="z. B. „Steak in 2er-Packungen“, „holt Nachbar ab“ – keine Gesundheitsangaben">${esc(o.packNotiz || '')}</textarea></label>${kommVermerke(o).length ? `<div class="packnotiz" style="margin-top:10px"><span class="klein">Vermerke vom Kommissionieren (Abweichung zum Soll)</span><div>${kommVermerke(o).map(esc).join('<br>')}</div></div>` : ''}</div>
      <div class="karte"><h3 style="margin-top:0">Sonderwünsche <span class="klein">– macht der Metzger separat</span></h3>
        <div class="klein" style="margin-bottom:6px">z. B. Hackfleisch 2000 g „besonders mager“. Menge trotzdem rechts mitbestellen. Keine Gründe wie Krankheiten.</div>
        <div id="sonderliste">${sonderRows()}</div>
        <button class="btn klein" data-act="sonderNeu">+ Sonderwunsch</button>
      </div>
    </div>
    <div class="karte">
      <h3 style="margin-top:0">Einzelartikel</h3>
      <div class="zeile klein" style="margin-bottom:6px;gap:10px;align-items:center"><span class="platz">Anzahl × g eintragen, die Menge rechnet sich selbst (Beutel und Stück direkt; ganzes Filet: Anzahl + „am Stück“). „vak.“ ist vorbelegt (kostenlos).</span>${packAn ? '' : '<button class="btn klein" data-act="packZeigen">Verschiedene Packungen …</button>'}</div>
      <table class="tab art-tab${packAn ? '' : ' ohnepack'}"><thead><tr><th>Artikel</th><th class="r">Anzahl</th><th class="r">× g</th><th class="r">= Menge</th><th></th><th class="packspalte">Packungen</th><th class="c">am Stück</th><th class="c">vak.</th></tr></thead><tbody>${artRows}</tbody></table>
      <div class="summenleiste"><div class="platz" id="summe"></div>
        <button class="btn" data-act="leeren">${nr ? 'Abbrechen' : 'Leeren'}</button>
        <button class="btn" data-act="bestDruck">Drucken</button>
        <button class="btn haupt" data-act="speichern" style="min-width:160px">Speichern</button></div>
    </div>
  </div>`;

  // --- Live-Berechnung ---
  const aktualisieren = () => {
    // seit 3.4.1: Mengen/Summen sofort, Tierwahl + Mengencheck erst nach kurzer Tipp-Pause (mit vollem Datenstand sonst träge)
    const vors = ui.formVors || o.tier || '';
    // Positionen: automatische Menge bei Anzahl × g bzw. Schätzung
    $$('.art-tab tbody tr').forEach(tr => {
      const a = S.artikel[+tr.dataset.i];
      const p = o.pos[a.name] || {};
      const mF = $('[data-f=menge]', tr);
      if (einheitForm(a) === 'kg') {
        const an = num(p.anzahl), g = num(p.g);
        // vorher automatisch berechnet/geschätzt? (muss VOR dem Entfernen der Klassen gemerkt werden)
        const warAuto = mF.classList.contains('auto') || mF.classList.contains('schaetz');
        const gesperrt = !!$('[data-f=anzahl]', tr); // seit 3.7.28 (Wunsch Patrick 11.12.): wo es Anzahl × g gibt, ist „= Menge“ nur Ergebnis
        mF.classList.remove('auto', 'schaetz', 'fehlt'); mF.readOnly = gesperrt; if (gesperrt) mF.classList.add('auto'); mF.placeholder = 'kg';
        const gF = $('[data-f=g]', tr); if (gF && (GANZ_ZEILE.includes(a.name) || a.name === BRATEN)) { const gz = !!ganzZeileSonder(o, a.name); gF.readOnly = gz; gF.classList.toggle('auto', gz); if (gz) gF.value = ''; } // Filet am Stück: „× g“ leer und gesperrt (seit 3.7.28)
        if (an > 0 && g > 0) { mF.value = fmtIn(an * g / 1000, 3); mF.classList.add('auto'); mF.readOnly = true; }
        else if (an > 0 && !(num(p.menge) > 0)) {
          const sg = posStueckG(S, a, p, Object.assign({}, o, { tier: o.tier || vors }));
          if (sg > 0) { mF.value = ''; mF.placeholder = 'Stk'; mF.classList.add('schaetz'); mF.readOnly = true; } // seit 3.7.29: in Stück bestellt → keine kg
          else { mF.value = ''; mF.classList.add('fehlt'); }
        } else if (warAuto) mF.value = has(p.menge) ? fmtIn(p.menge, 3) : ''; // Anzahl/g gelöscht → berechneten Wert entfernen
      }
      tr.classList.toggle('hat', qty(S, o, a.name) > 0);
    });
    clearTimeout(ui.formTimer); ui.formTimer = setTimeout(() => { if ($('#tierwahl') && ui.o === o) tierUndCheck(); }, 300);
    // Kunde
    const k = S.kunden.find(x => sameText(x.name, o.name));
    const lb = !o.nr && o.name ? letzteBestellungVon(o.name) : null;
    $('#kdinfo').innerHTML = !o.name ? '' : k ? `Kd-Nr. ${k.nr}${k.notiz ? ' – ' + esc(k.notiz) : ''}${lb ? ` · <a href="#" data-act="uebernehmen">letzte Bestellung (Nr. ${nrText(lb)}) übernehmen</a>` : ''}` : '<span class="ok">neuer Kunde – wird beim Speichern angelegt</span>';
    // Summe
    const ek = einzelKg(S, o);
    $('#summe').innerHTML = `Einzelartikel ca. <b>${fmtNum(ek, 2)} kg</b>${num(o.pakete) ? ` + ${fmtNum(o.pakete)} Genusspaket${num(o.pakete) > 1 ? 'e' : ''}` : ''} · Schätzpreis <b>${fmtEur(schaetzpreis(S, o))}</b>`;
  };
  // Tier & Mengencheck (rechnet die automatische Tierwahl – einmal je Pause)
  const tierUndCheck = () => {
    // automatisch (seit 3.5): Termin nach der Wunschtermin-Regel – ohne nach Platz zu suchen; ist er voll, kommt beim Speichern die Meldung
    const vors = terminAuto(S, o.wunsch), tv = String(vors).startsWith('termin:') ? terminById(S, vors.slice(7)) : null; ui.formVors = vors;
    $('#tierwahl').innerHTML = tierOptionen(o.termin && o.tier === 'Warteliste' ? 'termin:' + o.termin : o.tier, true, vors === 'Warteliste' ? 'Warteliste' : zielText(S, vors));
    const tn = o.tier || vors, t = tier(S, tn);
    let ti = '';
    // Abholtermin ohne Tier (seit 3.5): Gewichtsvorschlag des Termins mit dieser Bestellung
    const xT = o.termin && o.tier === 'Warteliste' ? terminById(S, o.termin) : !o.tier && tv ? tv : null;
    if (xT) {
      const ords = ordersOfTermin(S, xT).filter(x => x.nr !== o.nr).concat([Object.assign({}, o, { nr: o.nr || -1, name: o.name || '?', rang: o.nr && S.bestellungen.find(x => x.nr === o.nr && x.termin === xT.id) ? rangVon(S.bestellungen.find(x => x.nr === o.nr)) : 1e12 })]);
      const gv = gewichtsvorschlag(S, ords), w = v => v.mindest ? `${v.n > 1 ? v.n + ' × ' : ''}mind. <b>${fmtNum(v.mindest)} kg</b>` : '<span class="warn">zu viel</span>';
      ti = `${o.tier ? '' : 'Vorschlag: '}<b>Abholtermin ${fmtDate(xT.datum)}</b> – noch ohne Tier · ${ords.length} Bestellungen · Schlachtgewicht dann: Rind ${w(gv.rind)}, Bulle ${w(gv.bulle)} <a href="#/termin/${esc(xT.id)}">Termin ansehen</a>`;
    }
    else if (t) { const inf = tierInfo(S, t); const eigen = o.nr && S.bestellungen.find(x => x.nr === o.nr && x.tier === t.name); const frei = inf.frei + (eigen ? num(eigen.pakete) : 0) - num(o.pakete);
      ti = `${o.tier ? '' : 'Vorschlag: '}<b>${esc(t.name)}</b> – Abholung ${t.abhol ? fmtDate(t.abhol) : 'offen'} · nach dieser Bestellung noch <b class="${frei < 0 ? 'warn' : ''}">${fmtNum(frei)}</b> Pakete frei, ${inf.anzahl} Bestellungen`; }
    else if (tn === 'Warteliste') ti = '<span class="knapp">Kein passendes Tier – Bestellung kommt auf die Warteliste.</span>';
    $('#tierinfo').innerHTML = ti;
    // Mengencheck live: wie viel fehlt bei diesem Tier bzw. Termin (Termin ohne Tier: gegen einen Bullen mit Standardgewicht)
    const fd = xT ? passtAufZiel(S, o, 'termin:' + xT.id) : t && !t.archiv ? fehlDetail(S, Object.assign({}, o, { tier: t.name })) : null;
    ui.fehlDetail = fd;
    if (fd && fd.ok && ti) $('#tierinfo').innerHTML = ti + ' · Mengencheck <span class="ok">ok</span>';
    const ueb = !!o.ueberbelegt && !!fd && !fd.ok;
    $('#mcheck').innerHTML = !fd || fd.ok ? '' : `<div class="${ueb ? 'hinweis' : 'fehlerbox'} mcheck"><b>${ueb ? `Bewusst überbelegt bei ${esc(fd.tier)}` : `Mengencheck ${esc(fd.tier)}: reicht nicht`}</b>${ueb ? ' <span class="klein">– bleibt bei diesem Tier</span>' : ''}
      ${fd.obergrenze ? `<div class="klein">Tier steht noch nicht fest – gerechnet mit einem ${esc(fd.obergrenze.typ)}n mit ${fmtNum(fd.obergrenze.sg)} kg (größtes übliches Tier).</div>` : ''}${mcheckTabelle(fd)}
      <div class="zeile" style="gap:8px;margin-top:8px;flex-wrap:wrap">${ueb ? '<button class="btn" data-act="ueberbelegen" data-w="0">Überbelegung aufheben</button>' : `${fd.zeilen.length ? '<button class="btn" data-act="kuerzen">Auf verfügbare Menge kürzen</button>' : ''}${nr && fd.zeilen.length ? '<button class="btn" data-act="teilen">Rest auf späteren Termin (Teilen …)</button>' : ''}<button class="btn braun" data-act="ueberbelegen" data-w="1">Bewusst überbelegen – hier lassen</button><span class="klein platz">Ist der Kunde mit weniger einverstanden, kürzen und speichern – sonst beim Speichern: alles auf den nächsten Termin oder Teilbestellung mit Rest auf einem späteren Termin.</span>`}</div></div>`;
  };
  ui.ins.frueher = el => { if (el.checked) o.frueher = true; else delete o.frueher; ui.formDirty = true; };
  ui.ins.kopf = el => {
    const f = el.dataset.f; let v = el.value;
    if (['pakete', 'pakVak'].includes(f)) v = num(v);
    if (f === 'tier' && String(v).startsWith('termin:')) { o.termin = v.slice(7); v = 'Warteliste'; } else if (f === 'tier') delete o.termin;
    o[f] = v; ui.formDirty = true;
    if (f === 'tier') delete o.ueberbelegt;
    if (f === 'status') { for (const id of ['#zahlbox', '#kistebox']) { const zb = $(id); if (zb) zb.style.display = v === 'abgeholt' ? '' : 'none'; } }
    if (f === 'name') {
      const k = S.kunden.find(x => sameText(x.name, v));
      if (k) { if (!o.tel && k.tel) { o.tel = k.tel; $('[data-f=tel]').value = k.tel; } if (!o.mail && k.mail) { o.mail = k.mail; $('[data-f=mail]').value = k.mail; } }
      kdVorschlaege(v);
    }
    aktualisieren();
  };
  // ---- Kunden-Vorschläge beim Namen ----
  let kdTreffer = [], kdAktiv = -1;
  const kdBox = () => $('#kdvorschlag');
  const kdZu = () => { kdTreffer = []; kdAktiv = -1; const b = kdBox(); if (b) { b.innerHTML = ''; b.classList.remove('auf'); } };
  function kdVorschlaege(q) {
    kdTreffer = kundenVorschlaege(S, q); kdAktiv = -1;
    const b = kdBox(); if (!b) return;
    if (!kdTreffer.length) return kdZu();
    b.innerHTML = kdTreffer.map((t, i) => `<div class="kdv" data-i="${i}"><div class="fett">${esc(t.k.name)}</div><div class="klein">${[t.k.tel, t.anzahl ? `${t.anzahl} Bestellung${t.anzahl > 1 ? 'en' : ''}${t.letzteNr ? ', zuletzt Nr. ' + (t.letzteNrT || t.letzteNr) : ''}` : 'noch keine Bestellung'].filter(Boolean).map(esc).join(' · ')}</div></div>`).join('');
    b.classList.add('auf');
  }
  function kdWaehlen(i) {
    const t = kdTreffer[i]; if (!t) return;
    const k = t.k, el = $('#kdname');
    o.name = k.name; el.value = k.name;
    if (k.tel && !o.tel) { o.tel = k.tel; $('[data-f=tel]').value = k.tel; }
    if (k.mail && !o.mail) { o.mail = k.mail; $('[data-f=mail]').value = k.mail; }
    ui.formDirty = true; kdZu(); aktualisieren();
  }
  const kdEl = $('#kdname');
  kdEl.addEventListener('focus', () => { if (kdEl.value.trim()) kdVorschlaege(kdEl.value); });
  kdEl.addEventListener('blur', () => setTimeout(kdZu, 200));
  kdEl.addEventListener('keydown', e => {
    if (!kdTreffer.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); kdAktiv = (kdAktiv + (e.key === 'ArrowDown' ? 1 : -1) + kdTreffer.length) % kdTreffer.length; $$('.kdv', kdBox()).forEach((d, i) => d.classList.toggle('aktiv', i === kdAktiv)); }
    else if (e.key === 'Enter') { e.preventDefault(); kdWaehlen(kdAktiv >= 0 ? kdAktiv : 0); }
    else if (e.key === 'Escape') kdZu();
  });
  kdBox().addEventListener('pointerdown', e => { const d = e.target.closest('.kdv'); if (d) { e.preventDefault(); kdWaehlen(+d.dataset.i); } });
  ui.ins.pos = el => {
    const a = S.artikel[+el.closest('tr').dataset.i]; const f = el.dataset.f;
    const p = o.pos[a.name] = o.pos[a.name] || { vak: vakStandard(a.name) };
    const tr = el.closest('tr'), feldEl = n => $(`[data-f=${n}]`, tr);
    if (el.type === 'checkbox') p[f] = el.checked;
    else if (f === 'pack') {
      // Packungen frei: Menge daraus berechnen, Anzahl/g leeren
      const txt = el.value.trim(), r0 = txt ? packParse(S, a, txt) : null, r = r0 && r0.gemischt ? { fehler: PACK_GEMISCHT } : r0; // seit 3.7.30: gemischt nicht mehr zulassen
      el.classList.toggle('fehlerfeld', !!(r && r.fehler)); el.title = r && r.fehler ? r.fehler : r ? r.text : '';
      { const pi = el.parentElement.querySelector('.packinfo'); if (pi) { pi.textContent = r ? (r.fehler || '= ' + r.text) : ''; pi.classList.toggle('warn', !!(r && r.fehler)); } }
      if (!txt) delete p.pack;
      else { p.pack = txt; if (r && !r.fehler) { p.menge = r.kg; p.anzahl = null; p.g = null; feldEl('menge').value = fmtIn(r.kg, 3); if (feldEl('anzahl')) feldEl('anzahl').value = ''; if (feldEl('g')) feldEl('g').value = ''; } }
    }
    else {
      p[f] = el.value.trim() === '' ? null : num(el.value);
      // seit 3.7.28: „= Menge“ ist gesperrt – alte Menge (nur kg, ohne Anzahl) beim Eintippen von Anzahl/g merken und ersetzen; Anzahl und g wieder leer → alte Menge zurück
      // Filet am Stück (seit 3.7.28): Anzahl = Zahl der ganzen Filets (Sonderwunsch zieht mit; Anzahl leer = Haken weg)
      { const gs = f === 'anzahl' ? ganzZeileSonder(o, a.name) : null;
        if (gs) { if (num(p.anzahl) > 0) { gs.ganz = Math.max(1, Math.round(num(p.anzahl))); gs.eingabe = String(gs.ganz); gs.menge = sonderMengeIntern(gs); } else { gs.ganz = 0; if (gs.teil) zeileMenge(o, gs); else o.sonder.splice(o.sonder.indexOf(gs), 1); } $('#sonderliste').innerHTML = o.sonder.map(sonderZeile).join(''); teilZeilenAuffrischen(o); } }
      if ((f === 'anzahl' || f === 'g') && feldEl('anzahl')) {
        if (has(p.menge) && p.mengeAlt === undefined && !p.pack) p.mengeAlt = p.menge;
        if (has(p.anzahl) || has(p.g)) p.menge = null; else if (p.mengeAlt !== undefined) { p.menge = p.mengeAlt; delete p.mengeAlt; }
      }
      if (['menge', 'anzahl', 'g'].includes(f) && p.pack) { delete p.pack; if (feldEl('pack')) { feldEl('pack').value = ''; feldEl('pack').classList.remove('fehlerfeld'); } }
    }
    if (!has(p.menge) && !has(p.anzahl) && !has(p.g) && !p.pack && !p.amStueck && istVak(p) === vakStandard(a.name)) delete o.pos[a.name];
    if (zeilenSonderSync(o, a.name)) $('#sonderliste').innerHTML = o.sonder.map(sonderZeile).join('');
    ui.formDirty = true; aktualisieren();
  };
  ui.acts.step = el => {
    const f = el.dataset.f; o[f] = Math.max(0, num(o[f]) + num(el.dataset.d));
    $(`[data-in=kopf][data-f=${f}]`).value = o[f] || ''; ui.formDirty = true; aktualisieren();
  };
  // Teilstück direkt in der Artikelzeile (seit 3.7.21, Wunsch Patrick): legt den Sonderwunsch selbst an bzw. ändert ihn
  ui.ins.teilzeile = el => {
    const a = S.artikel[+el.closest('tr').dataset.i], L = o.sonder.filter(x => x.art === a.name);
    let s = L[0];
    if (!el.value) { if (s) { s.teil = ''; if (s.zeile && !String(s.wunsch || '').trim()) o.sonder.splice(o.sonder.indexOf(s), 1); } }
    else { if (!s) { s = { art: a.name, menge: null, wunsch: '', zeile: true }; o.sonder.push(s); } s.teil = el.value; if (s.zeile && num(s.ganz) > 0 && !GANZ_TEILE.includes(s.teil)) s.ganz = 0; if (s.zeile && num(s.ganz) > 0) { s.eingabe = String(s.ganz); s.menge = sonderMengeIntern(s); } else if (s.zeile) zeileMenge(o, s); }
    $('#sonderliste').innerHTML = o.sonder.map(sonderZeile).join(''); teilZeilenAuffrischen(o);
    ui.formDirty = true; aktualisieren();
  };
  // „am Stück“ in der Artikelzeile (seit 3.7.28, Wunsch Patrick 11.12.): Filet, Braten mit Bürgermeisterstück/Falschem Filet –
  // Haken = ganze Stücke: Anzahl (leer → 1), „× g“ geleert und gesperrt; Sonderwunsch „ganz“ (Anzahl Stücke), Menge = Anzahl × geschätztes Stückgewicht
  ui.ins.ganzzeile = el => {
    const a = S.artikel[+el.closest('tr').dataset.i], tr = el.closest('tr');
    let s = o.sonder.find(x => x.art === a.name && x.zeile);
    if (el.checked) {
      const p = o.pos[a.name] = o.pos[a.name] || { vak: vakStandard(a.name) };
      if (has(p.menge) && p.mengeAlt === undefined) p.mengeAlt = p.menge;
      p.anzahl = Math.max(1, Math.round(num(p.anzahl))); p.g = null; p.menge = null; delete p.pack;
      $('[data-f=anzahl]', tr).value = fmtIn(p.anzahl, 0); $('[data-f=g]', tr).value = '';
      if (!s) { s = { art: a.name, menge: null, wunsch: '', zeile: true }; o.sonder.push(s); }
      s.ganz = p.anzahl; s.eingabe = String(p.anzahl); s.menge = sonderMengeIntern(s);
    } else if (s) { s.ganz = 0; if (s.teil) zeileMenge(o, s); else if (!String(s.wunsch || '').trim()) o.sonder.splice(o.sonder.indexOf(s), 1); }
    $('#sonderliste').innerHTML = o.sonder.map(sonderZeile).join('');
    ui.formDirty = true; aktualisieren();
  };
  ui.acts.packZeigen = el => { ui.packZeigen = true; $('.art-tab').classList.remove('ohnepack'); el.remove(); };
  ui.acts.sonderNeu = () => { o.sonder.push({ art: '', menge: null, wunsch: '' }); $('#sonderliste').innerHTML = o.sonder.map(sonderZeile).join(''); teilZeilenAuffrischen(o); ui.formDirty = true; };
  ui.acts.sonderWeg = async el => { const s0 = o.sonder[+el.dataset.i]; if (s0 && s0.art && !(await frage('Sonderwunsch entfernen', `Sonderwunsch <b>${esc(s0.art)}</b>${s0.wunsch ? ' – ' + esc(s0.wunsch) : ''} aus der Bestellung nehmen?`, 'Entfernen', 'Abbrechen', 'rot'))) return; o.sonder.splice(+el.dataset.i, 1); $('#sonderliste').innerHTML = o.sonder.map(sonderZeile).join(''); teilZeilenAuffrischen(o); ui.formDirty = true; aktualisieren(); };
  ui.ins.sonder = el => {
    const i = +el.closest('[data-si]').dataset.si, s = o.sonder[i], f = el.dataset.f;
    // gespeicherte Sonderwünsche: angezeigte Menge übernehmen, sonst ginge sie beim Ändern von Text/Artikel verloren
    if (s.eingabe === undefined) s.eingabe = ($('[data-f=menge]', el.closest('[data-si]')) || {}).value || '';
    let neuZeichnen = false;
    if (f === 'art') { s.art = el.value; s.zeile = false; if (!ganzArt(S, s.art)) { if (s.ganz) s.eingabe = ''; s.ganz = 0; } if (!teilAuswahl(S, s.art).includes(s.teil)) s.teil = ''; if (s.art !== HACK) s.sorte = ''; neuZeichnen = true; }
    else if (f === 'ganz') { s.zeile = false; s.ganz = el.checked ? Math.max(1, Math.round(num(s.ganz))) : 0; s.eingabe = s.ganz ? String(s.ganz) : ''; neuZeichnen = true; }
    else if (f === 'menge') { s.eingabe = el.value; s.zeile = false; if (s.ganz) s.ganz = Math.max(0, Math.round(num(el.value))); }
    else { s[f] = el.value; if (f === 'teil' && s.ganz) neuZeichnen = true; }
    s.menge = sonderMengeIntern(s);
    // ganzes Stück: steht rechts noch nichts, die geschätzte Menge dort eintragen
    if (s.ganz && s.menge > 0 && !(qty(S, o, s.art) > 0)) {
      const p = o.pos[s.art] = o.pos[s.art] || { vak: vakStandard(s.art) }; p.menge = r1(Math.max(0.1, s.menge)); p.anzahl = null; p.g = null;
      const inp = $(`tr[data-i="${S.artikel.findIndex(a => a.name === s.art)}"] [data-f=menge]`); if (inp) inp.value = fmtIn(p.menge, 3);
    }
    if (neuZeichnen) $('#sonderliste').innerHTML = o.sonder.map(sonderZeile).join('');
    if (f === 'teil' || f === 'art' || f === 'ganz' || f === 'menge') teilZeilenAuffrischen(o);
    ui.formDirty = true; aktualisieren();
  };
  ui.acts.uebernehmen = () => {
    const lb = letzteBestellungVon(o.name); if (!lb) return;
    o.pos = JSON.parse(JSON.stringify(lb.pos)); o.pakete = lb.pakete; o.pakVak = lb.pakVak; o.sonder = JSON.parse(JSON.stringify(lb.sonder || [])); o.weg = o.weg || lb.weg;
    viewBestellung(null, null, o); ui.formDirty = true;
  };
  ui.acts.leeren = async () => {
    if (ui.formDirty && !(await frage('Verwerfen?', 'Eingaben verwerfen?', 'Verwerfen', 'Zurück', 'rot'))) return;
    ui.formDirty = false; if (nr) history.back(); else render();
  };
  ui.acts.loeschen = async () => {
    if (!(await frage('Bestellung löschen', `Bestellung Nr. ${nrText(o)} von <b>${esc(o.name)}</b> wirklich löschen? Das kann nicht rückgängig gemacht werden.`, 'Löschen', 'Abbrechen', 'rot'))) return;
    S.bestellungen = S.bestellungen.filter(x => x.nr !== nr); speichern(); ui.formDirty = false; meldung(`Bestellung Nr. ${nrText(o)} gelöscht.`); gehe('#/bestellungen');
  };
  ui.acts.speichern = () => bestellungSpeichern(o);
  // seit 3.7.26: Drucken – Ungespeichertes wird vorher gespeichert (sonst stünde auf dem Zettel nicht, was im Formular steht)
  ui.acts.bestDruck = async () => { if ((ui.formDirty || !o.nr) && !(await bestellungSpeichern(o))) return; docDrucken(docBestellung(o)); };
  for (const id of ['#zahloffen', '#rotekiste']) { const zc = $(id); if (zc) zc.addEventListener('change', () => { ui.formDirty = true; }); }
  ui.acts.ueberbelegen = el => { if (el.dataset.w === '1') o.ueberbelegt = true; else delete o.ueberbelegt; ui.formDirty = true; aktualisieren(); meldung(el.dataset.w === '1' ? 'Als bewusst überbelegt markiert – bitte speichern.' : 'Überbelegung aufgehoben – bitte speichern.'); };
  // Auf die verfügbare Menge kürzen (nur im Formular – erst „Speichern“ übernimmt es)
  ui.acts.kuerzen = () => {
    const fd = ui.fehlDetail; if (!fd || !fd.zeilen.length) return;
    const txt = [];
    for (const z of fd.zeilen) {
      const p = o.pos[z.art]; if (!p) continue;
      const pkT = z.feld === 'pack' && z.neu > 0 ? packTeilen(S, art(S, z.art), p, z.packBestellt - z.neu) : null; // seit 3.7.30: auf ganze Packungen kürzen, Packungs-Angabe bleibt richtig
      if (pkT) { p.menge = pkT.bleibt.menge; p.pack = pkT.bleibt.pack; }
      else if (z.neu > 0) { p[z.feld] = z.neu; if (z.feld === 'anzahl') p.menge = null; delete p.pack; } // Packungs-Angabe passt nach dem Kürzen nicht mehr (seit 3.4.1)
      else delete o.pos[z.art];
      const i = S.artikel.findIndex(a => a.name === z.art), tr = $(`.art-tab tbody tr[data-i="${i}"]`);
      if (tr) { const pf = $('[data-f=pack]', tr), pi = $('.packinfo', tr); if (pf) { pf.value = pkT ? pkT.bleibt.pack : ''; pf.classList.remove('fehlerfeld'); } if (pi) pi.textContent = pkT ? '= ' + packParse(S, art(S, z.art), pkT.bleibt.pack).text : ''; }
      if (tr) { const pp = o.pos[z.art] || {}; for (const f of ['anzahl', 'menge']) { const el = $(`[data-f=${f}]`, tr); if (el) el.value = has(pp[f]) && num(pp[f]) > 0 ? fmtIn(pp[f], 3) : ''; } }
      txt.push(`${z.art} ${z.neu > 0 ? 'auf ' + fmtNum(z.neu, 1) + (z.feld === 'pack' ? (z.neu === 1 ? ' Packung' : ' Packungen') : z.feld === 'anzahl' ? ' Stück' : z.btlBestellt !== undefined ? ' Btl' : ' kg') : 'entfernt'}`);
    }
    const sw = sonderAnpassen(S, o, fd.zeilen.map(z => z.art)); // seit 3.6: Sonderwünsche passend zur gekürzten Menge
    if (sw.length) $('#sonderliste').innerHTML = o.sonder.map(sonderZeile).join('');
    ui.formDirty = true; aktualisieren();
    meldung('Gekürzt: ' + txt.concat(sw).join(', ') + ' – bitte speichern.');
  };
  ui.acts.lager = async () => {
    if (ui.formDirty) return meldung('Bitte die Änderungen zuerst speichern.', true);
    const echt = S.bestellungen.find(x => x.nr === nr);
    if (await lagerDialog(echt)) { meldung(`Nr. ${nrText(echt)}: ${lagerText(echt)}`); render(); }
  };
  ui.acts.teilen = () => { if (ui.formDirty) return meldung('Bitte die Änderungen zuerst speichern, dann teilen.', true); teilenDialog(nr); };
  aktualisieren(); clearTimeout(ui.formTimer); tierUndCheck(); // beim Öffnen sofort vollständig
}
// Teilstück-Auswahl in der Artikelzeile (seit 3.7.21): zeigt das Teilstück des einzigen Sonderwunschs dieses Artikels;
// bei mehreren Sonderwünschen nur Hinweis (dann unten bei den Sonderwünschen ändern)
function teilZeileHtml(o, artName) {
  const L = (o.sonder || []).filter(x => x.art === artName);
  if (L.length > 1) return `<div class="klein teilzeile">Teilstück: siehe Sonderwünsche</div>`;
  const cur = L[0] ? L[0].teil || '' : '';
  return `<select class="feld klein teilzeile" data-in="teilzeile">${opt('', 'Teilstück egal', !cur)}${teilAuswahl(S, artName).map(n => opt(n, n, n === cur)).join('')}</select>`;
}
function teilZeilenAuffrischen(o) {
  $$('.art-tab [data-in=ganzzeile]').forEach(cb => { const a = S.artikel[+cb.closest('tr').dataset.i]; cb.checked = !!ganzZeileSonder(o, a.name); cb.closest('label').style.display = ganzZeileMoeglich(o, a.name) ? '' : 'none'; }); // Filet am Stück (seit 3.7.28)
  $$('.art-tab tbody tr').forEach(tr => { const a = S.artikel[+tr.dataset.i], td = $('td.name', tr); if (a && td && teilAuswahl(S, a.name).length) td.innerHTML = esc(a.name) + teilZeileHtml(o, a.name); });
}
// automatisch angelegter Sonderwunsch (s.zeile) bekommt immer die ganze bestellte Menge
function zeileMenge(o, s) { const q = qty(S, o, s.art); s.eingabe = q > 0 ? fmtIn(q * 1000, 0) : ''; s.menge = sonderMengeIntern(s); }
function zeilenSonderSync(o, artName) {
  const L = (o.sonder || []).filter(x => x.art === artName);
  if (L.length !== 1 || !L[0].zeile || num(L[0].ganz) > 0) return false; // ganzes Stück (Filet am Stück, seit 3.7.28) bleibt 1 Stück
  const vor = L[0].menge; zeileMenge(o, L[0]); return vor !== L[0].menge;
}
function letzteBestellungVon(name) {
  return S.bestellungen.filter(x => sameText(x.name, name)).sort((a, b) => b.nr - a.nr)[0] || null;
}
const sonderEinheit = a => !a ? '' : (einheitForm(a) === 'kg' ? 'g' : einheitForm(a));
function sonderMengeIntern(s) {
  if (num(s.ganz) > 0) { const g = ganzStueckKg(S, (ui.o || {}).tier, s.art, s.teil); return g ? r3(num(s.ganz) * g.kg) : null; }
  const a = art(S, s.art); const v = String(s.eingabe === undefined ? '' : s.eingabe).trim();
  if (!v) return null;
  if (!a) return num(v);
  const eh = einheitForm(a);
  if (eh === 'kg') return num(v) / 1000;
  if (eh === 'Btl') return r3(num(v) * a.beutelG / 1000);
  return num(v);
}
function sonderAnzeige(s) {
  const a = art(S, s.art);
  if (s.eingabe !== undefined) return s.eingabe;
  if (num(s.ganz) > 0) return String(Math.round(num(s.ganz)));
  if (!has(s.menge)) return '';
  if (!a) return fmtIn(s.menge, 3);
  const eh = einheitForm(a);
  if (eh === 'kg') return fmtIn(s.menge * 1000, 0);
  if (eh === 'Btl') return fmtIn(s.menge * 1000 / a.beutelG, 1);
  return fmtIn(s.menge, 2);
}
function sonderZeile(s, i) {
  const a = art(S, s.art);
  // zwei Reihen: Artikel · Menge · ✕ – darunter Hack-Sorte (nur bei Hackfleisch) und Wunsch
  return `<div data-si="${i}" style="margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #eee">
    <div class="zeile" style="flex-wrap:nowrap;margin-bottom:6px">
    <select class="feld" style="flex:1" data-in="sonder" data-f="art">${opt('', 'Artikel …', !s.art)}${S.artikel.map(x => opt(x.name, x.name, s.art === x.name)).join('')}</select>
    <input class="feld zahl" style="width:92px" inputmode="decimal" data-in="sonder" data-f="menge" value="${esc(sonderAnzeige(s))}" placeholder="${num(s.ganz) > 0 ? 'Anzahl' : 'Menge'}">
    <span class="klein sonder-eh" style="width:26px">${num(s.ganz) > 0 ? 'Stk' : sonderEinheit(a)}</span>
    <button class="btn klein rot" data-act="sonderWeg" data-i="${i}">✕</button></div>
    ${teilAuswahl(S, s.art).length || ganzArt(S, s.art) ? `<div class="zeile" style="flex-wrap:nowrap;margin-bottom:6px;gap:12px;align-items:center">
    ${teilAuswahl(S, s.art).length ? `<select class="feld" style="flex:1;min-width:0" data-in="sonder" data-f="teil" title="Teilstück für den Metzger">${opt('', 'Teilstück egal', !s.teil)}${teilAuswahl(S, s.art).map(n => opt(n, n, s.teil === n)).join('')}</select>` : ''}
    ${ganzArt(S, s.art) ? `<label style="white-space:nowrap;flex:none;display:inline-flex;align-items:center;gap:6px;height:46px;padding-right:4px"><input type="checkbox" style="width:32px;height:32px;accent-color:var(--gruen-d)" data-in="sonder" data-f="ganz"${num(s.ganz) > 0 ? ' checked' : ''}> ganz</label>` : ''}</div>
    ${num(s.ganz) > 0 ? `<div class="klein" style="margin:-2px 0 6px;color:#777">${(() => { const g = ganzStueckKg(S, (ui.o || {}).tier, s.art, s.teil); return g ? `ganzes Stück je ca. ${fmtNum(g.kg, 1)} kg (mind. ${fmtNum(g.min, 1)} kg) – ${s.zeile ? 'aus „am Stück“ in der Artikelzeile' : 'rechts die Menge passend eintragen'}` : 'bitte das Teilstück wählen'; })()}</div>` : ''}` : ''}
    <div class="zeile" style="flex-wrap:nowrap">
    <select class="feld sonder-sorte" style="width:250px;${s.art === HACK ? '' : 'display:none'}" data-in="sonder" data-f="sorte" title="fettig: zählt zur Hälfte als Siedfleisch · mager: zählt als Bugstück">${opt('', 'Hack normal', !s.sorte)}${opt('fettig', 'besonders fettig (½ Siedfleisch)', s.sorte === 'fettig')}${opt('mager', 'besonders mager (Bugstück)', s.sorte === 'mager')}</select>
    <input class="feld" style="flex:1" data-in="sonder" data-f="wunsch" value="${esc(s.wunsch || '')}" placeholder="Wunsch / Vorgabe"></div></div>`;
}
async function bestellungSpeichern(o) {
  o.name = String(o.name || '').trim();
  const fb = $('#fehler');
  if (!o.name) { fb.innerHTML = '<div class="fehlerbox">Bitte einen Namen eintragen.</div>'; $('[data-f=name]').focus(); window.scrollTo(0, 0); return; }
  const f = formFehler(S, o);
  if (f.length) { fb.innerHTML = `<div class="fehlerbox"><b>Bitte korrigieren – nicht gespeichert:</b><br>${f.map(esc).join('<br>')}</div>`; window.scrollTo(0, 0); return; }
  fb.innerHTML = '';
  const alt0 = o.nr ? S.bestellungen.find(x => x.nr === o.nr) : null, altL = ohneFest(alt0); // altL: alte Fassung mit den echten Feldern (seit 3.7.30)
  if (alt0 && (alt0.status || 'offen') !== 'offen' && (o.status || 'offen') === 'offen' && !(await frage('Status zurücksetzen', `Nr. ${nrText(o)} war <b>${esc(alt0.status)}</b> und wird wieder <b>offen</b>.<br><span class="klein">Lagerplatz${alt0.status === 'abgeholt' ? ', Abholdatum und „Bezahlung offen“' : ''} werden dabei gelöscht.</span>`, 'Auf offen setzen', 'Abbrechen', 'rot'))) return;
  // aufräumen
  for (const n of [BRATEN, SIED]) zeilenSonderSync(o, n);
  o.sonder = (o.sonder || []).filter(s => s.art).map(s => ({ ...(s.zeile ? { zeile: true } : {}), art: s.art, menge: has(s.menge) ? s.menge : null, wunsch: (s.wunsch || '').trim(), ...(s.art === HACK && (s.sorte === 'fettig' || s.sorte === 'mager') ? { sorte: s.sorte } : {}), ...(s.teil && teilAuswahl(S, s.art).length ? { teil: s.teil } : {}), ...(num(s.ganz) > 0 && ganzArt(S, s.art) ? { ganz: Math.round(num(s.ganz)) } : {}) })); // seit 3.7.22: kein Haken „auf die Metzgerliste“ mehr – alle Sonderwünsche macht der Hof selbst
  for (const [k, p] of Object.entries(o.pos)) {
    const a = art(S, k);
    if (!a) { delete o.pos[k]; continue; }
    delete p.mengeAlt; // nur fürs Formular (seit 3.7.28)
    if (a.einheit !== 'Stk' && !a.beutelG && num(p.anzahl) > 0 && num(p.g) > 0) p.menge = null; // automatisch
    if (!has(p.menge) && !has(p.anzahl) && !p.amStueck) delete o.pos[k];
  }
  o.pakete = num(o.pakete); o.pakVak = num(o.pakVak);
  if (!o.eingang) o.eingang = todayISO();
  // Artikel geändert, nachdem schon gepackt/abgeholt war (seit 3.7.11, Wunsch Nutzer 27.11.: Tafelspitz aufgeschrieben, Kundin wollte Siedfleisch):
  // Gewogenes der geänderten Artikel verwerfen (sonst zählt es falsch in der Ausbeute-Statistik); Bestellwert rechnet sich seit 3.7.13 aus den Gewichten neu
  let kommWeg = null, artGeaendert = !alt0;
  if (alt0) artGeaendert = S.artikel.some(a => Math.abs(qty(S, altL, a.name) - qty(S, o, a.name)) > 1e-6) || num(alt0.pakete) !== num(o.pakete) || num(alt0.pakVak) !== num(o.pakVak);
  if (alt0 && (alt0.status || 'offen') !== 'offen' && (o.status || 'offen') !== 'offen') {
    const anders = S.artikel.map(a => a.name).filter(n => Math.abs(qty(S, altL, n) - qty(S, o, n)) > 1e-6);
    const gew = [...new Set(Object.values(o.komm || {}).map(e => e && e.art).filter(n => n && anders.includes(n)))];
    const neuArt = anders.filter(n => !(qty(S, altL, n) > 0) && qty(S, o, n) > 0), wegArt = anders.filter(n => qty(S, altL, n) > 0 && !(qty(S, o, n) > 0));
    const geaendert = anders.filter(n => !neuArt.includes(n) && !wegArt.includes(n));
    if (anders.length) {
      const zeile = (t, l) => l.length ? `<tr><td>${t}</td><td class="fett">${esc(l.join(', '))}</td></tr>` : '';
      const { k, werte } = await dialogFelder(`Nr. ${nrText(o)} – Artikel geändert`, `<p>Die Bestellung ist schon <b>${esc(alt0.status)}</b>.</p>
        <table class="doc-kv">${zeile('entfernt', wegArt)}${zeile('neu', neuArt)}${zeile('Menge geändert', geaendert)}</table>
        ${gew.length ? `<p>Schon gewogen/abgehakt: <b>${esc(gew.join(', '))}</b> – diese Zeilen verwerfen? Sonst zählen sie in der Ausbeute-Statistik, als wäre die alte Menge rausgegangen.</p>` : ''}
        <p class="klein" style="margin-top:8px">Der Bestellwert wird aus den Gewichten beim Kommissionieren neu gerechnet – Schätzpreis vorher ${fmtEur(schaetzpreis(S, Object.assign({}, alt0, { preisFest: null })))}, jetzt ca. ${fmtEur(schaetzpreis(S, Object.assign({}, o, { preisFest: null })))}.</p>`,
        [{ k: 'x', t: 'Zurück' }].concat(gew.length ? [{ k: 'ok', t: 'Speichern, Gewogenes verwerfen', cls: 'rot' }, { k: 'behalten', t: 'Speichern, Gewogenes behalten', cls: 'haupt' }] : [{ k: 'ok', t: 'Speichern', cls: 'haupt' }]));
      if (k !== 'ok' && k !== 'behalten') return;
      if (k === 'ok' && gew.length) kommWeg = gew;
    }
  }
  let auto = false;
  if (!o.tier) { zielSetzen(o, terminAuto(S, o.wunsch)); auto = true; }
  if (o.tier !== 'Warteliste') delete o.termin;
  // Termin hat inzwischen ein Tier (seit 3.6): Bestellung auf das Tier legen
  if (istTerminWarte(o)) { const xT = terminById(S, o.termin), gl = xT ? terminTiere(S, xT) : []; if (gl.length) zielSetzen(o, gl[0].name); }
  // Termin voll? (seit 3.5) – Meldung mit Wahl statt stillem Verschieben; nur offene, nicht bewusst überbelegte Bestellungen
  let teilung = null;
  if ((o.status || 'offen') === 'offen' && !o.ueberbelegt && (o.tier !== 'Warteliste' || istTerminWarte(o))) {
    const zielVorher = zielVon(o);
    const r = await terminVollDialog(o, false);
    if (r === 'zurueck') { if (auto) { o.tier = ''; delete o.termin; } else zielSetzen(o, zielVorher); return; }
    if (r && r.teil) teilung = r;
    if (zielVon(o) !== zielVorher) auto = false; // in der Meldung bewusst gewählt
  }
  const neu = !o.nr; let umzugKomm = false;
  // Mengencheck der anderen Bestellungen dieses Tiers vorher merken (eine neue Bestellung mit Genusspaket hat Vorrang und kann ihnen etwas wegnehmen)
  const vorher = tier(S, o.tier) ? mengencheckTier(S, o.tier) : {};
  // Reihenfolge beim Tier: neu oder Tier gewechselt → hinten anstellen
  if (neu) { o.nr = nrVergeben(S); o.rang = nextRang(S); S.bestellungen.push(o); }
  else {
    const i = S.bestellungen.findIndex(x => x.nr === o.nr);
    if (S.bestellungen[i].tier !== o.tier || (S.bestellungen[i].termin || '') !== (o.termin || '')) o.rang = nextRang(S);
    if (formUmzugAufraeumen(S, S.bestellungen[i], o)) umzugKomm = true; // seit 3.7.30: offen + anderes Tier → Gewogenes vom alten Tier verwerfen
    S.bestellungen[i] = o;
  }
  if (kommWeg) kommEntfernen(S, o, kommWeg);
  // 3.7.14: Artikel geändert → ein alter, von Hand eingetragener Endbetrag passt nicht mehr und wird durch den gewogenen Wert ersetzt;
  // bei „abgeholt“ ohne Artikeländerung bleibt der Wert stehen (z. B. nur Telefonnummer geändert)
  if (artGeaendert && has(o.endbetrag) && !o.endAuto) o.endbetrag = null;
  wertAktualisieren(S, o, artGeaendert || !!kommWeg || umzugKomm || (alt0 && (alt0.status || 'offen') !== (o.status || 'offen'))); // seit 3.7.13: Bestellwert aus den Gewichten (keine Handeingabe)
  // bewusst überbelegt: gilt nur für das Tier, bei dem es entschieden wurde, und nur solange es nicht reicht
  if (o.ueberbelegt) { const fdS = passtAufZiel(S, o, zielVon(o)); if (!fdS || fdS.ok) delete o.ueberbelegt; }
  // Bezahlung: nur bei „abgeholt“ (Haken „Bezahlung offen“ im Formular)
  if ((o.status || 'offen') === 'abgeholt') { o.abgeholtAm = o.abgeholtAm || todayISO(); const zc = $('#zahloffen'); if (zc) o.zahlungOffen = zc.checked;
    const rc = $('#rotekiste'); if (rc) { if (rc.checked) o.roteKiste = true; else delete o.roteKiste; } } // seit 3.7.31: rote Metzgerkiste auch im Formular
  else { delete o.abgeholtAm; delete o.zahlungOffen; }
  // zurück auf „offen“: Lagerplatz wie in der Packliste löschen (seit 3.4.1, vorher blieb er stehen)
  if ((o.status || 'offen') === 'offen') { o.lagerOrt = ''; o.lagerPlatz = ''; o.gepacktAm = null; delete o.fehltBeimPacken; }
  // 3.7.14: wie in der Abholliste – „direkt ausgeliefert“ gilt nur bei abgeholt; gepackt bekommt ein Datum (für „gelb nach x Tagen“)
  if ((o.status || 'offen') !== 'abgeholt') { delete o.direkt; delete o.ohneKisten; }
  if ((o.status || 'offen') === 'gepackt' && !o.gepacktAm) o.gepacktAm = todayISO();
  // Schätzpreis abgeholter/archivierter Bestellungen festhalten (bei Änderung neu berechnet), sonst mit der Preisliste am Abholtermin
  // 3.7.14: fester Preis abgeholter/archivierter Bestellungen nur bei Artikel- oder Statusänderung neu (nicht z. B. bei geänderter Telefonnummer)
  if (preisBleibtFest(S, o)) { if (artGeaendert || !has(o.preisFest) || !alt0 || (alt0.status || 'offen') !== (o.status || 'offen')) preisFestsetzen(S, o); else if (alt0 && alt0.fest) o.fest = alt0.fest; } else delete o.preisFest;
  const kundeNeu = kundePflegen(S, o.name, o.tel, o.mail, o.eingang);
  terminBinden(S); // Sicherheitsnetz (seit 3.6): keine Bestellung bleibt ohne Tier an einem Termin mit Tier
  // Teilbestellung: Rest als eigene Bestellung „Nr-2“ auf den späteren Termin, dort gleich prüfen
  let restO = null;
  if (teilung) {
    const wegT = Object.keys(teilung.mengen || {}).filter(k => num(teilung.mengen[k]) > 0);
    restO = bestellungTeilen(S, o, teilung.mengen, teilung.teil);
    if (restO) { if (o.komm) kommEntfernen(S, o, wegT); if (wegT.includes(HACK)) delete o.hackOk; if (wegT.some(n => ORGANE.includes(n))) delete o.innOk; wertAktualisieren(S, o, true); wertAktualisieren(S, restO, true); }
    if (restO) await terminVollDialog(restO, true);
  }
  speichern();
  ui.formDirty = false; ui.letzteNr = o.nr;
  const check = mengencheck(S, o);
  const nachher = tier(S, o.tier) ? mengencheckTier(S, o.tier) : {};
  const gekippt = Object.keys(nachher).filter(nr => +nr !== o.nr && vorher[nr] === 'ok' && nachher[nr] !== 'ok').map(nr => S.bestellungen.find(x => x.nr === +nr)).filter(Boolean);
  const txt = `Bestellung Nr. ${nrText(o)} für ${o.name} ${neu ? 'gespeichert' : 'geändert'} – ${zielText(S, zielVon(o))}${auto ? ' (automatisch)' : ''}${restO ? ` · Rest als Nr. ${nrText(restO)} auf ${zielText(S, zielVon(restO))}` : ''}${kundeNeu ? ' – neuer Kunde angelegt' : ''}`;
  const gekipptHtml = gekippt.length ? `<p class="warn"><b>Dadurch reicht es bei ${gekippt.length === 1 ? 'einer anderen Bestellung' : gekippt.length + ' anderen Bestellungen'} von ${esc(o.tier)} nicht mehr:</b><br>${gekippt.map(x => `Nr. ${nrText(x)} – ${esc(x.name)}: ${esc(nachher[x.nr])}`).join('<br>')}</p><p class="klein">Genusspakete haben Vorrang und nehmen den früheren Einzelbestellungen etwas weg. Bitte diese Bestellung oder die genannten auf ein anderes Tier umstellen (Mengenprüfung).</p>` : '';
  const warnSelbst = check && check !== 'ok' && !check.startsWith('Warteliste') && !check.startsWith('Abholtermin') && !o.ueberbelegt;
  if (warnSelbst || gekippt.length) {
    await dialog('Achtung – Mengencheck', `<p>${esc(txt)}</p>${warnSelbst ? `<p class="warn">${esc(check)}</p><p>Die Bestellung ist gespeichert. Bitte prüfen, ob sie aufs nächste Tier umgestellt werden soll (Tier im Formular ändern).</p>` : ''}${gekipptHtml}`);
  } else meldung(txt + (check ? ' – Mengencheck: ' + (o.ueberbelegt && check !== 'ok' ? 'bewusst überbelegt' : check) : ''));
  if (neu) { ui.renderHash = null; render(); } else history.back();
  return true;
}

// =====================================================================
//  Bestellungen (Liste)
// =====================================================================
function viewBestellungen() {
  titel('Bestellungen');
  const F = ui.filter;
  const SB = ui.sortB = ui.sortB || { k: 'nr', d: -1 }; // Standard wie bisher: neueste Nummer oben
  const liste = () => {
    const q = F.q.trim().toLowerCase();
    let os = S.bestellungen.slice();
    if (F.tier && F.tier.startsWith('termin:')) { const x = terminById(S, F.tier.slice(7)); const ids = new Set(ordersOfTermin(S, x).map(o => o.nr)); os = os.filter(o => ids.has(o.nr)); }
    else if (F.tier === 'Warteliste') os = os.filter(o => o.tier === 'Warteliste' && !istTerminWarte(o));
    else if (F.tier) { const gl = (topfTier(S, F.tier) || {}).glieder || [F.tier]; os = os.filter(o => gl.includes(o.tier)); }
    if (F.status === 'zahlung') os = os.filter(zahlungOffen); else if (F.status) os = os.filter(o => (o.status || 'offen') === F.status);
    if (q) os = os.filter(o => String(o.nr) === q || nrText(o) === q || (o.teilVon && String(o.teilVon) === q) || (o.name || '').toLowerCase().includes(q) || (o.tel || '').includes(q));
    // seit 3.3: Bestellungen archivierter Tiere nur mit Häkchen „mit Archiv“ (volle Liste ist auf dem Tablet zu langsam)
    const archivNamen = new Set(S.tiere.filter(t => t.archiv).map(t => t.name));
    const mitArchiv = F.archiv || F.status === 'zahlung'; // offene Zahlungen immer ganz
    const imArchiv = mitArchiv ? 0 : os.filter(o => archivNamen.has(o.tier)).length;
    if (!mitArchiv) os = os.filter(o => !archivNamen.has(o.tier));
    const checks = {}; [...new Set(os.map(o => o.tier))].forEach(t => Object.assign(checks, mengencheckTier(S, t)));
    const chOf = o => o.tier === 'Warteliste' ? mengencheck(S, o) : tier(S, o.tier) ? (checks[o.nr] || '') : 'Tier unbekannt';
    const ST = { offen: 1, gepackt: 2, abgeholt: 3 };
    os = sortiere(os, SB, (o, k) => k === 'nr' ? (o.teilVon || o.nr) + (o.teilVon ? (o.teilNr || 2) / 1000 : 0) : k === 'eingang' ? o.eingang || '' : k === 'wunsch' ? o.wunsch || '' : k === 'name' ? o.name || ''
      : k === 'tier' ? ((terminVon(S, o) || {}).datum || '9999') + ' ' + tierText(S, o) : k === 'pakete' ? num(o.pakete) : k === 'preis' ? num(schaetzpreis(S, o)) : k === 'status' ? (ST[o.status || 'offen'] || 0) + (zahlungOffen(o) ? 0.5 : 0)
      : k === 'check' ? (rotZeile(chOf(o), o) ? 0 : chOf(o) === 'ok' ? 2 : 1) : '');
    $('#liste').innerHTML = !os.length ? '<div class="karte">Keine Bestellungen gefunden.</div>' :
      `<div class="tabwrap"><table class="tab"><thead><tr>${thSort(SB, 'nr', 'Nr.', 'r')}${thSort(SB, 'eingang', 'Eingang')}${thSort(SB, 'wunsch', 'Wunschtermin')}${thSort(SB, 'name', 'Name')}${thSort(SB, 'tier', 'Abholung / Tier')}${thSort(SB, 'pakete', 'Pakete', 'r')}<th>Bestellung</th>${thSort(SB, 'preis', 'Schätzpreis', 'r')}${thSort(SB, 'status', 'Status')}${thSort(SB, 'check', 'Mengencheck')}</tr></thead><tbody>` +
      os.map(o => {
        const ch = chOf(o);
        return `<tr class="klick ${rotZeile(ch, o) ? 'rot' : ''}" data-act="oeffnen" data-nr="${o.nr}"><td class="r fett">${nrText(o)}</td><td>${fmtDate(o.eingang)}</td><td>${o.wunsch ? fmtDate(o.wunsch) : ''}</td><td>${esc(o.name)}</td><td>${esc(tierText(S, o))}</td><td class="r">${num(o.pakete) || ''}</td><td class="klein" style="max-width:380px">${esc(kurzText(o))}</td><td class="r">${fmtEur(schaetzpreis(S, o))}</td><td>${statusMarke(o.status)}${zahlMarke(o)}${o.lagerOrt ? `<div class="klein">${esc(lagerText(o))}</div>` : ''}</td><td>${checkMarke(ch, o)}</td></tr>`;
      }).join('') + '</tbody></table></div>';
    $('#anzahl').textContent = `${os.length} Bestellung${os.length === 1 ? '' : 'en'}` + (imArchiv ? ` · ${imArchiv} weitere im Archiv (Häkchen „mit Archiv“)` : '');
  };
  inhalt().innerHTML = `<div class="zeile" style="margin-bottom:10px"><h1 class="platz" style="margin:0">Bestellungen</h1></div>
    <div class="suchzeile">
      <input class="feld" type="search" placeholder="Suchen: Name, Telefon oder Nr." data-in="q" value="${esc(F.q)}">
      <select class="feld" data-ch="ft" style="max-width:260px">${opt('', 'alle Tiere', !F.tier)}${termine(S).filter(x => x.datum >= isoOf(new Date(Date.now() - 14 * 864e5))).map(x => opt('termin:' + x.id, 'Abholtermin ' + fmtDate(x.datum), F.tier === 'termin:' + x.id)).join('')}${tiereSortiert().map(t => opt(t.name, t.name, F.tier === t.name)).join('')}${opt('Warteliste', 'Warteliste (ohne Termin)', F.tier === 'Warteliste')}</select>
      <select class="feld" data-ch="fs" style="max-width:170px">${opt('', 'jeder Status', !F.status)}${['offen', 'gepackt', 'abgeholt'].map(s => opt(s, s, F.status === s)).join('')}${opt('zahlung', 'Zahlung offen', F.status === 'zahlung')}</select>
      <label class="zeile" style="gap:8px;white-space:nowrap;align-items:center"><input type="checkbox" data-ch="fa" style="width:24px;height:24px"${F.archiv ? ' checked' : ''}> mit Archiv</label>
    </div><div class="klein" id="anzahl" style="margin-bottom:6px"></div><div id="liste"></div>`;
  ui.ins.q = el => { F.q = el.value; clearTimeout(ui.qTimer); ui.qTimer = setTimeout(() => { if ($('#liste')) liste(); }, 250); }; // Seite gewechselt → nichts tun (Fehler bis 3.4) // erst nach kurzer Tipp-Pause neu aufbauen
  ui.acts.fa = el => { F.archiv = el.checked; liste(); };
  ui.acts.ft = el => { F.tier = el.value; liste(); };
  ui.acts.fs = el => { F.status = el.value; liste(); };
  ui.acts.oeffnen = el => gehe('#/bestellung/' + el.dataset.nr);
  ui.acts.sort = el => { sortKlick(SB, el.dataset.k, ['nr', 'eingang', 'pakete', 'preis']); liste(); };
  liste();
}
function kurzText(o) {
  const t = bestellText(S, o);
  return t.length > 120 ? t.slice(0, 118) + ' …' : t;
}

// =====================================================================
//  Kunden
// =====================================================================
function viewKunden() {
  titel('Kunden');
  const liste = () => {
    const q = ui.kfilter.trim().toLowerCase();
    const idx = bestellIndex(S);
    const SK = ui.sortK = ui.sortK || { k: 'name', d: 1 };
    const stat = new Map(S.kunden.map(k => [k, kundenStat(S, k, idx)]));
    const ks = sortiere(S.kunden.filter(k => !q || k.name.toLowerCase().includes(q) || (k.tel || '').includes(q)), SK, (k, f) => f === 'nr' ? num(k.nr) : f === 'name' ? k.name || '' : f === 'tel' ? k.tel || '' : f === 'mail' ? k.mail || ''
      : f === 'anzahl' ? stat.get(k).anzahl : f === 'letzte' ? kundeLetzte(S, k, idx) || '' : f === 'pakete' ? num(stat.get(k).pakete) : f === 'umsatz' ? num(stat.get(k).umsatz) : '');
    $('#liste').innerHTML = !ks.length ? '<div class="karte">Keine Kunden gefunden. Neue Kunden entstehen automatisch beim Speichern einer Bestellung.</div>' :
      `<div class="tabwrap"><table class="tab"><thead><tr>${thSort(SK, 'nr', 'Kd-Nr.', 'r')}${thSort(SK, 'name', 'Name')}${thSort(SK, 'tel', 'Telefon')}${thSort(SK, 'mail', 'Mail')}${thSort(SK, 'anzahl', 'Bestellungen', 'r')}${thSort(SK, 'letzte', 'letzte')}${thSort(SK, 'pakete', 'Pakete', 'r')}${thSort(SK, 'umsatz', 'Umsatz', 'r')}</tr></thead><tbody>` +
      ks.map(k => { const s = stat.get(k); return `<tr class="klick" data-act="oeffnen" data-nr="${k.nr}"><td class="r">${k.nr}</td><td class="fett">${esc(k.name)}</td><td>${esc(k.tel)}</td><td>${esc(k.mail)}</td><td class="r">${s.anzahl}</td><td>${fmtDate(kundeLetzte(S, k, idx))}</td><td class="r">${s.pakete || ''}</td><td class="r"${s.schaetzTeil ? ` title="davon ${fmtEur(s.schaetzTeil)} geschätzt (${s.ohneEnd} ohne Endbetrag)"` : ''}>${s.umsatz ? (s.schaetzTeil ? 'ca. ' : '') + fmtEur(s.umsatz) : ''}</td></tr>`; }).join('') + '</tbody></table></div>' +
      '<p class="klein" style="margin-top:6px">Umsatz = Bestellwert aus den Gewichten beim Kommissionieren (ältere: eingetragener Endbetrag); Bestellungen ohne gewogenen Wert zählen mit dem Schätzpreis (dann „ca.“).</p>';
  };
  inhalt().innerHTML = `<div class="zeile" style="margin-bottom:10px"><h1 class="platz" style="margin:0">Kunden</h1><a class="btn" href="#/kunde/neu">+ Kunde anlegen</a></div>
    <div class="suchzeile"><input class="feld" type="search" placeholder="Suchen: Name oder Telefon" data-in="q" value="${esc(ui.kfilter)}"></div><div id="liste"></div>`;
  ui.ins.q = el => { ui.kfilter = el.value; liste(); };
  ui.acts.oeffnen = el => gehe('#/kunde/' + el.dataset.nr);
  ui.acts.sort = el => { sortKlick(ui.sortK, el.dataset.k, ['anzahl', 'letzte', 'pakete', 'umsatz']); liste(); };
  liste();
}
function viewKunde(id) {
  const neu = id === 'neu';
  const k0 = neu ? { nr: null, name: '', tel: '', mail: '', notiz: '' } : S.kunden.find(k => k.nr === +id);
  if (!k0) { inhalt().innerHTML = '<div class="fehlerbox">Kunde nicht gefunden.</div>'; return; }
  const k = { ...k0 };
  titel(neu ? 'Neuer Kunde' : k.name);
  const os = neu ? [] : S.bestellungen.filter(o => sameText(o.name, k.name)).sort((a, b) => b.nr - a.nr);
  const st = neu ? null : kundenStat(S, k);
  const fld = (f, t, typ = 'text') => `<label class="f">${t}<input class="feld" type="${typ}" data-in="k" data-f="${f}" value="${esc(k[f] || '')}"></label>`;
  inhalt().innerHTML = `<h1>${neu ? 'Neuer Kunde' : `Kd-Nr. ${k.nr}: ${esc(k.name)}`}</h1>
    <div class="spalten2"><div class="karte"><div class="formraster">
      <div class="ganz">${fld('name', 'Name (genau so wie in den Bestellungen)')}</div>${fld('tel', 'Telefon', 'tel')}${fld('mail', 'Mail', 'email')}
      <label class="f ganz">Notiz (Vorlieben, Hinweise)<textarea class="feld" data-in="k" data-f="notiz" placeholder="z. B. mag Hack mager, holt immer samstags">${esc(k.notiz || '')}</textarea>
        <span class="klein">Nur was für Bestellung und Abholung wichtig ist. <b>Keine Gesundheitsangaben</b> (Allergien, Krankheiten) und nichts Privates.</span></label></div>
      <div class="knopfleiste" style="margin-top:14px"><button class="btn haupt" data-act="speichern">Speichern</button>${neu ? '' : `<a class="btn" href="#/neu?kunde=${k.nr}">+ Neue Bestellung</a>`}${!neu && !os.length ? '<button class="btn rot" data-act="loeschen">Löschen</button>' : ''}${!neu && os.length ? '<button class="btn rot" data-act="anonym">Anonymisieren …</button>' : ''}</div>
      ${neu ? '' : `<p class="klein" style="margin-top:10px">Angelegt: ${fmtDate(k.angelegt) || '–'} · letzte Bestellung: ${fmtDate(kundeLetzte(S, k)) || '–'}</p>`}</div>
    <div>${neu ? '' : `<div class="karte"><b>${st.anzahl}</b> Bestellungen · <b>${st.pakete}</b> Genusspakete · Umsatz <b>${st.schaetzTeil ? 'ca. ' : ''}${fmtEur(st.umsatz)}</b>${st.schaetzTeil ? `<div class="klein">gewogen ${fmtEur(st.endbetraege)} + geschätzt ${fmtEur(st.schaetzTeil)} (${st.ohneEnd} ${st.ohneEnd === 1 ? 'Bestellung' : 'Bestellungen'} noch nicht gewogen)</div>` : ''}</div>
      <div class="tabwrap"><table class="tab"><thead><tr><th class="r">Nr.</th><th>Eingang</th><th>Tier</th><th>Bestellung</th><th>Status</th></tr></thead><tbody>${os.map(o => `<tr class="klick" data-act="best" data-nr="${o.nr}"><td class="r">${nrText(o)}</td><td>${fmtDate(o.eingang)}</td><td>${esc(o.tier)}</td><td class="klein">${esc(kurzText(o))}</td><td>${statusMarke(o.status)}${zahlMarke(o)}</td></tr>`).join('') || '<tr><td colspan="5" class="klein">noch keine Bestellungen</td></tr>'}</tbody></table></div>`}</div></div>`;
  ui.ins.k = el => { k[el.dataset.f] = el.value; };
  ui.acts.best = el => gehe('#/bestellung/' + el.dataset.nr);
  ui.acts.speichern = async () => {
    k.name = k.name.trim();
    if (!k.name) return meldung('Bitte einen Namen eintragen.', true);
    const doppelt = S.kunden.find(x => sameText(x.name, k.name) && x.nr !== k.nr);
    if (doppelt) return meldung(`Den Namen „${k.name}“ gibt es schon (Kd-Nr. ${doppelt.nr}). Bei gleichen Namen z. B. den Ort ergänzen.`, true);
    if (sameText(k.name, ANONYM)) return meldung('„anonymisiert“ ist als Name reserviert.', true);
    if (neu) { k.nr = S.kunden.reduce((m, x) => Math.max(m, x.nr), 0) + 1; k.angelegt = todayISO(); S.kunden.push(k); }
    else {
      if (k0.name !== k.name) {
        const n = S.bestellungen.filter(o => sameText(o.name, k0.name)).length;
        if (n && !(await frage('Kunde umbenennen', `„${esc(k0.name)}“ in „${esc(k.name)}“ umbenennen? ${n} Bestellung(en) werden mit umgestellt.`))) return;
        S.bestellungen.forEach(o => { if (sameText(o.name, k0.name)) o.name = k.name; });
      }
      Object.assign(k0, k);
    }
    speichern(); meldung('Kunde gespeichert.'); gehe('#/kunde/' + k.nr);
  };
  ui.acts.loeschen = async () => {
    if (!(await frage('Kunde löschen', `Kunde „${esc(k.name)}“ löschen?`, 'Löschen', 'Abbrechen', 'rot'))) return;
    S.kunden = S.kunden.filter(x => x.nr !== k.nr); speichern(); gehe('#/kunden');
  };
  ui.acts.anonym = async () => {
    if (!(await frage('Kunde anonymisieren', `„${esc(k0.name)}“ aus der Kundenliste löschen? Die ${os.length} Bestellung(en) bleiben für Statistik und Ausbeute erhalten, aber <b>ohne Name, Telefon, Mail und Notiz</b>.${os.some(o => (o.status || 'offen') !== 'abgeholt') ? '<br><br><span class="warn">Achtung: Es gibt noch Bestellungen, die nicht abgeholt sind.</span>' : ''}<br><br>Das kann nicht rückgängig gemacht werden.`, 'Anonymisieren', 'Abbrechen', 'rot'))) return;
    const n = kundeAnonymisieren(S, k0); speichern(); meldung(`Kunde anonymisiert (${n} Bestellungen ohne Namen behalten).`); gehe('#/kunden');
  };
}

// =====================================================================
//  Tiere
// =====================================================================
function viewTiere() {
  titel('Tiere');
  // Suche + Sortieren per Spaltenüberschrift (seit 3.5.5, Wunsch Nutzer)
  const ST = ui.sortTiere = ui.sortTiere || { k: 'abhol', d: 1 };
  ui.tfilter = ui.tfilter || '';
  const liste = () => {
    const q = ui.tfilter.trim().toLowerCase();
    const info = new Map(tiereSortiert().map(t => [t, tierInfo(S, t)]));
    let ts = tiereSortiert().filter(t => !q || [t.name, t.typ, t.notiz, t.kommentar, fmtDate(t.abhol), fmtDate(t.schlacht)].some(v => String(v || '').toLowerCase().includes(q)));
    ts = sortiere(ts, ST, (t, k) => { const i = info.get(t); return k === 'name' ? t.name : k === 'typ' ? t.typ || '' : k === 'notiz' ? t.notiz || '' : k === 'schlacht' ? t.schlacht || '' : k === 'abhol' ? t.abhol || '' : k === 'sg' ? num(i.sg) : k === 'paket' ? num(i.paketKg) : k === 'frei' ? num(i.frei) : k === 'anzahl' ? i.anzahl : k === 'mengen' ? (i.reichtNicht ? -i.reichtNicht : i.anzahl ? 1 : 2) : ''; });
    $('#liste').innerHTML = !ts.length ? `<div class="karte">${q ? 'Kein Tier gefunden.' : 'Keine aktiven Tiere angelegt.'}</div>` : `<div class="tabwrap"><table class="tab"><thead><tr>${thSort(ST, 'name', 'Tier')}${thSort(ST, 'typ', 'Typ')}${thSort(ST, 'notiz', 'Ohrmarke / Notiz')}${thSort(ST, 'schlacht', 'Schlachtung')}${thSort(ST, 'abhol', 'Abholung')}${thSort(ST, 'sg', 'SG (kg)', 'r')}${thSort(ST, 'paket', 'Paket ca.', 'r')}${thSort(ST, 'frei', 'Pakete bestellt / frei', 'r')}${thSort(ST, 'anzahl', 'Bestellungen', 'r')}${thSort(ST, 'mengen', 'Mengen')}</tr></thead><tbody>
    ${ts.map(t => { const i = info.get(t); return `<tr class="klick ${i.reichtNicht ? 'rot' : ''}" data-act="oeffnen" data-t="${esc(t.name)}"><td class="fett">${esc(t.name)}</td><td>${esc(t.typ)}</td><td>${esc(t.notiz)}</td><td>${fmtDate(t.schlacht)}</td><td>${fmtDate(t.abhol) || 'offen'}</td><td class="r">${fmtNum(i.sg)}${num(t.sg) ? '' : ' <span class="klein">(Std.)</span>'}</td><td class="r">${fmtNum(i.paketKg, 1)} kg</td><td class="r">${fmtNum(i.pakete)} / <b class="${i.frei < 0 ? 'warn' : ''}">${fmtNum(i.frei)}</b></td><td class="r">${i.anzahl}</td><td>${i.reichtNicht ? `<span class="marke rot">${i.reichtNicht} reicht nicht</span>` : i.anzahl ? '<span class="marke gruen">ok</span>' : ''}</td></tr>`; }).join('')}
    </tbody></table></div>`;
  };
  inhalt().innerHTML = `<div class="zeile" style="margin-bottom:10px"><h1 class="platz" style="margin:0">Tiere</h1><a class="btn" href="#/termine">Abholtermine</a><a class="btn" href="#/archiv">Archiv (${S.tiere.filter(t => t.archiv).length})</a><a class="btn haupt" href="#/tier/neu">+ Neues Tier</a></div>
    <div class="suchzeile"><input class="feld" type="search" placeholder="Suchen: Name, Ohrmarke, Notiz, Typ oder Datum" data-in="tq" value="${esc(ui.tfilter)}"></div><div id="liste"></div>`;
  ui.ins.tq = el => { ui.tfilter = el.value; clearTimeout(ui.qTimer); ui.qTimer = setTimeout(() => { if ($('#liste')) liste(); }, 250); };
  ui.acts.sort = el => { sortKlick(ST, el.dataset.k, ['sg', 'paket', 'frei', 'anzahl']); liste(); };
  ui.acts.oeffnen = el => gehe('#/tier/' + encodeURIComponent(el.dataset.t));
  liste();
}
function viewTier(name, q) {
  const neu = name === 'neu';
  const t0 = neu ? null : tier(S, name);
  if (!neu && !t0) { inhalt().innerHTML = '<div class="fehlerbox">Tier nicht gefunden.</div>'; return; }
  const t = t0 ? { ...t0 } : { name: '', notiz: '', typ: (q && q.get('typ')) || 'Rind', sg: q && num(q.get('sg')) > 0 ? num(q.get('sg')) : null, schlacht: '', abhol: (q && q.get('abhol')) || '', kommentar: '' };
  titel(neu ? 'Neues Tier' : (t0.archiv ? 'Archiv – ' : 'Tier ') + t.name);
  const info = () => {
    if (neu) return 'Neues Tier – Name eintragen und speichern.';
    const i = tierInfo(S, t0);
    return `Rechnung mit <b>${fmtNum(i.sg)} kg</b> Schlachtgewicht · Paket ca. <b>${fmtNum(i.paketKg, 1)} kg</b><br>Pakete bestellt: <b>${fmtNum(i.pakete)}</b> · noch frei: <b class="${i.frei < 0 ? 'warn' : ''}">${fmtNum(i.frei)}</b><br>Bestellungen: <b>${i.anzahl}</b> · davon reicht nicht: <b class="${i.reichtNicht ? 'warn' : ''}">${i.reichtNicht}</b>`;
  };
  inhalt().innerHTML = `<h1>${neu ? 'Neues Tier' : 'Tier ' + esc(t.name)}${t0 && t0.archiv ? ` <span class="marke blau" style="font-size:15px">Archiv seit ${fmtDate(t0.archiv)}</span>` : ''}</h1>
   <div class="spalten2"><div class="karte"><div class="formraster">
    <label class="f ganz">Name / Nr.<input class="feld" data-in="t" data-f="name" value="${esc(t.name)}"></label>
    <label class="f ganz">Ohrmarke / Notiz<input class="feld" data-in="t" data-f="notiz" value="${esc(t.notiz || '')}"></label>
    <label class="f">Typ<select class="feld" data-in="t" data-f="typ">${['Rind', 'Bulle'].map(x => opt(x, x, t.typ === x)).join('')}</select></label>
    <label class="f">Schlachtgewicht (kg, leer = Standard ${fmtNum(t.typ === 'Bulle' ? S.settings.sgBulle : S.settings.sgRind)})<input class="feld zahl" inputmode="decimal" data-in="t" data-f="sg" value="${has(t.sg) ? fmtIn(t.sg, 1) : ''}"></label>
    <label class="f">Schlachttermin<input class="feld" type="date" data-in="t" data-f="schlacht" value="${esc(t.schlacht || '')}"></label>
    ${(() => { // seit 3.7.16 (Keep it simple): Abholtermin nur noch als Auswahl (vorher Datumsfeld + Auswahl)
      const zuk = termine(S).filter(x => x.datum >= todayISO()), hat = !t.abhol || zuk.some(x => x.datum === t.abhol);
      return `<label class="f">Abholtermin<select class="feld" id="tabhol" data-ch="tterm"${t0 && t0.archiv ? ' disabled' : ''}>${opt('', '– noch offen –', !t.abhol)}${hat ? '' : opt(t.abhol, fmtDate(t.abhol), true)}${zuk.map(x => { const n = terminTiere(S, x).filter(y => y !== t0); return opt(x.datum, `${fmtDate(x.datum)}${n.length ? ' – mit ' + n.map(y => y.name).join(' + ') : ' – noch ohne Tier'}${x.notiz ? ' (' + x.notiz + ')' : ''}`, x.datum === t.abhol); }).join('')}${t0 && t0.archiv ? '' : opt('neu', 'anderes Datum …', false)}</select></label>`; })()}
    <label class="f ganz">Kommentar / Notizen<textarea class="feld" rows="3" data-in="t" data-f="kommentar" placeholder="z. B. sehr fett, Bug klein ausgefallen">${esc(t.kommentar || '')}</textarea></label>
    ${neu ? '' : `<label class="zeile ganz" style="gap:10px"><input type="checkbox" data-in="t" data-f="ohneStatistik" style="width:24px;height:24px"${t.ohneStatistik ? ' checked' : ''}> nicht in die Ausbeute-Statistik übernehmen <span class="klein">(z. B. Ausreißer)</span></label>`}
   </div><div class="hinweis" style="margin-top:14px;margin-bottom:0">${info()}</div>
   <div class="knopfleiste" style="margin-top:14px"><button class="btn haupt" data-act="speichern">Speichern</button>${neu ? '' : t0.archiv ? `<button class="btn" data-act="zurueck">Aus dem Archiv holen</button><button class="btn rot" data-act="loeschen">Löschen</button>` : `<a class="btn" href="#/schlachttag/menge?tier=${encodeURIComponent(t.name)}">Mengenprüfung</a><a class="btn" href="#/neu?tier=${encodeURIComponent(t.name)}">+ Bestellung für dieses Tier</a><button class="btn" data-act="archiv">Ins Archiv</button><button class="btn rot" data-act="loeschen">Löschen</button>`}</div></div>
   <div>${neu ? '' : tierBestellListe(t.name)}</div></div>
   ${neu ? '' : tierAusbeuteHtml(t0)}`;
  ui.acts.tterm = async el => {
    if (el.value !== 'neu') { t.abhol = el.value; return; }
    const { k, werte } = await dialogFelder('Anderes Abholdatum', '<label class="f">Datum der Abholung<input class="feld" type="date" id="tneu"></label>', [{ k: 'x', t: 'Abbrechen' }, { k: 'ok', t: 'Übernehmen', cls: 'haupt' }]);
    if (k === 'ok' && werte.tneu) { t.abhol = werte.tneu; if (![...el.options].some(o => o.value === t.abhol)) el.insertAdjacentHTML('afterbegin', opt(t.abhol, fmtDate(t.abhol), false)); }
    el.value = t.abhol || '';
  };
  ui.ins.t = el => { const f = el.dataset.f; t[f] = el.type === 'checkbox' ? el.checked : f === 'sg' ? (el.value.trim() ? num(el.value) : null) : el.value; };
  ui.acts.archiv = async () => {
    if (!(num(t0.sg) > 0)) return dialog('Schlachtgewicht fehlt', '<p>Bitte zuerst das echte Schlachtgewicht eintragen und speichern – es wird für die Ausbeute-Statistik gebraucht.</p>');
    if (kistenRows(S, t0.name).length) return dialog('Noch Kisten offen', '<p>Für dieses Tier sind noch Kisten eingetragen. Bitte unter Schlachttag → Kisten & Ladeplan „Tier abgeschlossen“ verwenden (Reste gehen dann an den Hofladen).</p>');
    const offen = ordersOfTier(S, t0.name).filter(o => (o.status || 'offen') === 'offen');
    if (offen.length && !(await frage('Ins Archiv', `${offen.length} Bestellung(en) sind noch offen. Trotzdem ins Archiv?`, 'Ins Archiv', 'Abbrechen'))) return;
    archivStandFesthalten(S, t0); t0.archiv = todayISO(); t0.ohneAbschluss = true; speichern(); meldung(`${t0.name} ist im Archiv.`); render();
  };
  ui.acts.zurueck = async () => {
    if (!(await frage('Aus dem Archiv holen', `${esc(t0.name)} wieder zu den aktiven Tieren nehmen? Es zählt dann nicht mehr für die Ausbeute-Statistik.`, 'Zurückholen', 'Abbrechen'))) return;
    t0.archiv = null; delete t0.archivStand; delete t0.ohneAbschluss; ordersOfTier(S, t0.name).forEach(o => { if (!preisBleibtFest(S, o)) delete o.preisFest; }); speichern(); meldung(`${t0.name} ist wieder aktiv.`); render();
  };
  ui.acts.erfWeg = async el => { if (!(await frage('Gewogenes Teil löschen', 'Diesen Eintrag löschen?', 'Löschen', 'Abbrechen', 'rot'))) return; t0.erfassung.splice(+el.dataset.i, 1); speichern(); render(); };
  ui.acts.best = el => gehe('#/bestellung/' + el.dataset.nr);
  ui.acts.speichern = async () => {
    t.name = String(t.name || '').trim();
    if (!t.name) return meldung('Bitte einen Namen für das Tier eintragen.', true);
    if (t.name === 'Warteliste') return meldung('„Warteliste“ ist als Name reserviert.', true);
    const anderes = S.tiere.find(x => sameText(x.name, t.name) && x !== t0);
    if (anderes) return meldung(`Ein Tier mit dem Namen „${t.name}“ gibt es schon.`, true);
    if (neu) S.tiere.push(t);
    else {
      if (t0.name !== t.name) {
        if (!(await frage('Tier umbenennen', `Tier „${esc(t0.name)}“ in „${esc(t.name)}“ umbenennen? Alle Bestellungen und Kisten werden mit umgestellt.`))) return;
        tierUmbenennen(S, t0.name, t.name);
      }
      Object.assign(t0, t);
    }
    // Abholtermine (seit 3.5): Termin zum Datum anlegen, Bestellungen des Termins aufs Tier legen
    termineAbgleichen(S);
    const geb = terminBinden(S);
    speichern();
    const tt = tier(S, t.name);
    meldung('Tier gespeichert.' + (geb.length ? ` ${geb.length} Bestellung${geb.length === 1 ? '' : 'en'} vom Abholtermin ${fmtDate(tt.abhol)} ${geb.length === 1 ? 'ist' : 'sind'} jetzt bei ${tt.name}.` : ''));
    history.replaceState(null, '', '#/tier/' + encodeURIComponent(tt.name)); letzterHash = location.hash; render();
  };
  ui.acts.loeschen = async () => {
    // seit 3.7.30 (Stresstest 11.12.): nicht löschen, sobald etwas gepackt/abgeholt/gewogen ist oder das Tier abgeschlossen ist
    { const fertig = S.bestellungen.filter(o => o.tier === t0.name && ((o.status || 'offen') !== 'offen' || (o.komm && Object.keys(o.komm).length))).length;
      if (fertig || t0.archiv) return void dialog('Tier kann nicht gelöscht werden', `<p>${t0.archiv ? `„${esc(t0.name)}“ ist abgeschlossen (Archiv).` : `Für „${esc(t0.name)}“ ${fertig === 1 ? 'ist schon 1 Bestellung' : `sind schon ${fertig} Bestellungen`} gepackt, gewogen oder abgeholt.`}</p><p class="klein">Sonst gingen Gewichte, Lagerplätze und Statistik verloren.</p>`); }
    const n = S.bestellungen.filter(o => o.tier === t0.name).length;
    if (!(await frage('Tier löschen', `Tier „${esc(t0.name)}“ löschen?${n ? ` ${n} Bestellung(en) bleiben auf dem Abholtermin${t0.abhol ? ' ' + fmtDate(t0.abhol) : ''} (ohne Termin: Warteliste).` : ''} Kisten dieses Tiers werden geleert.`, 'Löschen', 'Abbrechen', 'rot'))) return;
    // Bestellungen bleiben auf dem Abholtermin (seit 3.5) – hat der Termin noch ein Tier (Topf), gehen sie dorthin
    const xT = !t0.archiv && t0.abhol ? terminAm(S, t0.abhol) : null;
    S.bestellungen.forEach(o => { if (o.tier === t0.name) { o.tier = 'Warteliste'; if (xT) o.termin = xT.id; } });
    S.kisten = S.kisten.filter(k => k.tier !== t0.name);
    delete S.packplaene[t0.name]; delete S.metzgerManuell[t0.name];
    S.tiere = S.tiere.filter(x => x !== t0); terminBinden(S); speichern(); gehe('#/tiere');
  };
}
function viewArchiv() {
  titel('Tier-Archiv');
  const liste = S.tiere.filter(t => t.archiv).sort((a, b) => String(b.archiv).localeCompare(String(a.archiv)) || a.name.localeCompare(b.name));
  inhalt().innerHTML = `<div class="zeile" style="margin-bottom:10px"><h1 class="platz" style="margin:0">Tier-Archiv</h1><a class="btn" href="#/tiere">◀ aktive Tiere</a></div>
    <p class="klein">Abgeschlossene Tiere mit ihren Bestellungen, der gewogenen Ausbeute und dem Kistenstand am Ende. Tiere mit echtem Schlachtgewicht und gewogenen Teilen fließen in die Ausbeute (Einstellungen), sobald ${STAT_MIN_TIERE} Tiere eines Typs erfasst sind – außer „nicht in die Statistik“.</p>
    ${liste.length ? '' : '<div class="karte">Noch keine Tiere im Archiv. Tiere kommen hierher über Schlachttag → Kisten & Ladeplan → „Tier abgeschlossen“ oder über „Ins Archiv“ beim Tier.</div>'}
    ${liste.length ? `<div class="tabwrap"><table class="tab"><thead><tr><th>Tier</th><th>Typ</th><th>Abholung</th><th>Archiv seit</th><th class="r">SG (kg)</th><th class="r">Bestellungen</th><th class="r">gewogen</th><th>Statistik</th><th>Kommentar</th></tr></thead><tbody>
    ${liste.map(t => { const su = erfassungSumme(t, S); return `<tr class="klick" data-act="oeffnen" data-t="${esc(t.name)}"><td class="fett">${esc(t.name)}</td><td>${esc(t.typ)}</td><td>${fmtDate(t.abhol)}</td><td>${fmtDate(t.archiv)}</td><td class="r">${num(t.sg) > 0 ? fmtNum(t.sg) : '<span class="warn">fehlt</span>'}</td><td class="r">${ordersOfTier(S, t.name).length}</td><td class="r">${su.teile ? `${fmtNum(su.kg, 1)} kg · ${su.teile} ${su.teile === 1 ? 'Teil' : 'Teile'}` : '–'}</td><td>${zaehltStatistik(t, S) ? (unvollstaendig(t).length ? `<span class="marke gelb">zählt teilweise</span><div class="klein">ohne ${esc(unvollstaendig(t).join(', '))}</div>` : '<span class="marke gruen">zählt</span>') : t.ohneStatistik ? '<span class="marke">ausgeblendet</span>' : '<span class="marke gelb">zählt nicht</span>'}</td><td class="klein">${esc(t.kommentar || '')}</td></tr>`; }).join('')}
    </tbody></table></div>` : ''}`;
  ui.acts.oeffnen = el => gehe('#/tier/' + encodeURIComponent(el.dataset.t));
}
// Ausbeute (gewogen) und Kistenstand am Ende – im Tier-Detail und im Archiv
function tierAusbeuteHtml(t) {
  const au = ausbeuteTier(S, t);
  const er = (t.erfassung || []).map((e, i) => ({ e, i }));
  const grund = statistikGrund(S, t, au);
  let h = `<div class="karte"><h3 style="margin-top:0">Ausbeute gewogen <span class="klein">– ${au.anzahl} Teile, ${fmtNum(au.kg, 2)} kg${au.sg > 0 ? ` · ${fmtNum(au.kg / au.sg * 100, 1)} % vom SG ${fmtNum(au.sg)} kg` : ''} · ${grund}</span></h3>
    <p class="klein">Gewogen wird beim Kommissionieren (jede Pick-Zeile in Gramm) und beim Verpacken der Hofladen-Reste (Päckchen). Hackfleisch, Suppen- und Soßenknochen kommen aus den gewogenen Kisten (beim Hack abzüglich dessen, was laut Plan an Gulasch/Bug ins Hack ging). Ein Artikel zählt für die Statistik nur, wenn er beim Abschluss vollständig gewogen war (alle Bestellungen und alle Hofladen-Reste) – sonst wäre die Ausbeute zu klein.</p>
    <div class="spalten2"><div class="tabwrap"><table class="tab"><thead><tr><th>Artikel</th><th class="r">Teile</th><th class="r">kg</th><th class="r">% vom SG</th><th class="r">Einstellung</th><th class="r">Plan kg</th></tr></thead><tbody>
    ${au.rows.map(r => `<tr${r.unvoll ? ' class="klein" title="nicht vollständig gewogen – zählt nicht"' : ''}><td>${esc(r.art)}${r.unvoll ? ' <span class="marke gelb">unvollständig</span>' : ''}${r.kisten ? ` <span class="klein">(${r.teile} ${r.teile === 1 ? 'Kiste' : 'Kisten'}${r.abzug > 0.05 ? `, − ${fmtNum(r.abzug, 1)} kg Gulasch/Bug` : ''})</span>` : ''}</td><td class="r">${r.kisten ? '' : r.teile || ''}</td><td class="r">${r.kg ? fmtNum(r.kg, 2) : '–'}</td><td class="r">${r.anteil !== null ? fmtNum(r.anteil * 100, 2) + ' %' : ''}</td><td class="r klein">${r.ref !== null ? fmtNum(r.ref * 100, 2) + ' %' : ''}</td><td class="r klein">${r.plan !== null ? fmtNum(r.plan, 1) : ''}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="tabwrap"><table class="tab"><thead><tr><th>Braten-Teilstück</th><th class="r">Teile</th><th class="r">kg</th><th class="r">kg je gewachsenes Stück</th><th class="r">Einstellung</th></tr></thead><tbody>
    ${au.teile.map(r => `<tr><td>${esc(r.teil)}</td><td class="r">${r.teile || ''}</td><td class="r">${r.kg ? fmtNum(r.kg, 2) : '–'}</td><td class="r">${r.jeStueck !== null ? `${fmtNum(r.jeStueck, 2)} <span class="klein">(÷ ${r.stueck})</span>` : ''}</td><td class="r klein">${fmtNum(r.ref, 2)}</td></tr>`).join('') || '<tr><td colspan="5" class="klein">keine Braten-Teilstücke in den Einstellungen</td></tr>'}
    </tbody></table></div></div>
    ${er.length ? `<details style="margin-top:10px"><summary class="fett">Alle gewogenen Teile (${er.length})</summary><div class="tabwrap" style="margin-top:8px"><table class="tab"><thead><tr><th>Artikel</th><th class="r">g</th><th>für</th><th></th></tr></thead><tbody>
      ${er.map(({ e, i }) => `<tr><td>${esc(e.teil ? e.art + ': ' + e.teil : e.art)}</td><td class="r">${fmtNum(num(e.kg) * 1000, 0)}</td><td>${num(e.nr) ? 'Nr. ' + esc(nrText(S.bestellungen.find(o => o.nr === num(e.nr)) || { nr: e.nr })) + ' ' + esc((S.bestellungen.find(o => o.nr === num(e.nr)) || {}).name || '') : 'Rest (Hofladen)'}</td><td style="width:44px"><button class="btn klein rot" data-act="erfWeg" data-i="${i}">✕</button></td></tr>`).join('')}
    </tbody></table></div></details>` : ''}</div>`;
  if (t.abschluss && t.abschluss.kisten && t.abschluss.kisten.length) {
    const ks = t.abschluss.kisten, stk = k => k.einheit === 'Stk';
    h += `<div class="karte"><h3 style="margin-top:0">Kisten am Ende <span class="klein">– Stand beim Abschluss am ${fmtDate(t.abschluss.datum)} (Rest ging an den Hofladen)</span></h3>
      <div class="tabwrap"><table class="tab"><thead><tr><th class="r">Kiste</th><th>Inhalt</th><th class="r">kg</th><th class="r">Plan</th><th class="r">an Bestellungen</th><th class="r">Rest</th><th>Teilstücke</th></tr></thead><tbody>
      ${ks.map(k => `<tr><td class="r">${k.nr}</td><td>${esc(k.art)}</td><td class="r">${stk(k) ? fmtNum(k.kg, 0) + ' Stk' + (has(k.gew) ? ' · ' + fmtNum(k.gew, 2) + ' kg' : '') : fmtNum(k.kg, 1)}</td><td class="r klein">${has(k.plan) ? fmtNum(k.plan, 1) : ''}</td><td class="r">${fmtNum(k.verplant, stk(k) ? 0 : 1)}</td><td class="r fett">${fmtNum(k.rest, stk(k) ? 0 : 1)}</td><td class="klein">${esc(k.info || '')}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  return h;
}
function tierBestellListe(name) {
  const os = ordersOfTier(S, name); const ch = mengencheckTier(S, name);
  return `<div class="tabwrap"><table class="tab"><thead><tr><th class="r">Nr.</th><th>Name</th><th class="r">Pakete</th><th>Bestellung</th><th>Mengencheck</th></tr></thead><tbody>${os.map(o => `<tr class="klick ${rotZeile(ch[o.nr], o) ? 'rot' : ''}" data-act="best" data-nr="${o.nr}"><td class="r">${nrText(o)}</td><td>${esc(o.name)}</td><td class="r">${num(o.pakete) || ''}</td><td class="klein">${esc(kurzText(o))}</td><td>${checkMarke(ch[o.nr], o)}</td></tr>`).join('') || '<tr><td colspan="5" class="klein">noch keine Bestellungen</td></tr>'}</tbody></table></div>`;
}

// =====================================================================
//  Bestellung teilen
// =====================================================================
// Ziele zum Teilen/Verschieben: alle offenen Abholtermine außer dem jetzigen. Beim Kommissionieren (komm) auch Termine,
// für die schon Kisten eingetragen sind (von Hand ist das erlaubt) – sonst wie bisher nur Termine ohne Kisten.
function teilZielOptionen(o, zielStd, komm) {
  const xJ = zielTermin(S, zielVon(o));
  return terminZiele(S).filter(z => (komm || !z.fest) && (!xJ || z.x.id !== xJ.id)).map(z => opt(z.ziel, zielText(S, z.ziel) + (z.fest ? ' – Kisten schon gefüllt' : ''), z.ziel === zielStd)).join('') + opt('Warteliste', 'Warteliste', zielStd === 'Warteliste');
}
async function teilenDialog(nr, komm) {
  const o = S.bestellungen.find(x => x.nr === nr);
  const zeilen = teilZeilen(S, o);
  if (!zeilen.length) return meldung(num(o.pakete) > 0 ? 'Nichts zum Verschieben – Genusspakete bleiben immer bei diesem Tier.' : 'Die Bestellung enthält nichts zum Verschieben.', true);
  const fehl = teilFehlmengen(S, o);
  const hatFehl = Object.keys(fehl).length > 0;
  // Ziel: nächstes Tier nach dem jetzigen, sonst Warteliste
  // Ziel (seit 3.5): der nächste spätere Abholtermin, sonst Warteliste
  const zielStd = naechsterTermin(S, zielVon(o)) || 'Warteliste';
  const start = teilVorschlag(S, o, hatFehl ? 'fehl' : komm ? 0 : 20);
  const gewogen = komm ? Object.values(o.komm || {}).filter(e => e && e.art) : [];
  const html = `<p>Bestellung Nr. ${nrText(o)} – <b>${esc(o.name)}</b> (jetzt: ${esc(zielText(S, zielVon(o)))}). Die eingetragenen Mengen kommen in eine <b>neue Bestellung Nr. ${esc(String(o.teilVon || o.nr))}-…</b> auf den gewählten Termin, der Rest bleibt hier.</p>
    ${hatFehl ? `<p class="warn">Reicht nicht: ${Object.entries(fehl).map(([k, v]) => `${esc(k)} ${stkBestellt(S, o, k) > 0 ? esc(fehlTextO(S, o, k, v)) : fmtNum(v, 1) + ' kg'}`).join(', ')}</p>` : '<p class="ok">Mengencheck ist ok – Teilen ist trotzdem möglich.</p>'}
    <label class="f" style="margin-bottom:10px">verschieben zu<select class="feld" id="tzziel">${teilZielOptionen(o, zielStd, komm)}</select></label>
    <div class="knopfleiste" style="margin-bottom:8px">${hatFehl ? '<button class="btn klein" data-p="fehl">nur Fehlmenge</button>' : ''}<button class="btn klein" data-p="20">20 %</button><button class="btn klein" data-p="40">40 %</button><button class="btn klein" data-p="50">50 %</button><button class="btn klein" data-p="0">nichts</button></div>
    <table class="tab"><thead><tr><th>Artikel</th><th class="r">bestellt</th><th class="r">verschieben</th><th></th><th class="r">bleibt</th></tr></thead><tbody>
    ${zeilen.map(r => `<tr data-row="${esc(r.key)}"><td>${esc(r.text)}</td><td class="r">${fmtNum(r.bestellt, 3)}${r.packText ? `<div class="klein">= ${esc(r.packText)}</div>` : ''}${r.max < r.bestellt ? `<div class="klein">max. ${fmtNum(r.max, 3)}</div>` : ''}${r.sonderRest ? `<div class="klein">${esc(r.sonderRest)}</div>` : ''}</td><td style="width:110px"><input class="feld zahl tz" inputmode="decimal" data-key="${esc(r.key)}" value="${fmtIn(start[r.key] || 0, 3)}"></td><td class="klein">${esc(r.einheit)}</td><td class="r tzb"></td></tr>`).join('')}
    </tbody></table><p class="klein">${num(o.pakete) > 0 ? `<b>${fmtNum(o.pakete)} ${num(o.pakete) > 1 ? 'Genusspakete bleiben' : 'Genusspaket bleibt'} bei ${esc(o.tier)}</b> – Pakete sind nicht teilbar und haben Vorrang. ` : ''}Stück, Beutel, Portionen und Packungen werden auf ganze Zahlen gerundet, kg auf 0,1 kg. Sonderwünsche bleiben bei der ursprünglichen Bestellung.</p>${gewogen.length ? `<p class="hinweis klein">Schon gewogen/abgehakt: ${esc([...new Set(gewogen.map(e => e.art))].join(', '))}. Wird von einem dieser Artikel etwas verschoben, gilt seine Zeile wieder als offen (neu wiegen).</p>` : ''}`;
  const d = $('#dialog');
  let werte = null, ziel = zielStd;
  const bleibt = () => $$('#dialog tbody tr').forEach(tr => {
    const r = zeilen.find(x => x.key === tr.dataset.row); const inp = $('input', tr);
    const zuViel = num(inp.value) > r.max + 1e-9; inp.classList.toggle('fehlt', zuViel);
    $('.tzb', tr).textContent = fmtNum(r.bestellt - Math.min(r.max, num(inp.value)), 3);
  });
  const presets = e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    e.stopPropagation(); e.preventDefault();
    const v = teilVorschlag(S, o, b.dataset.p === 'fehl' ? 'fehl' : num(b.dataset.p));
    $$('#dialog input.tz').forEach(i => { i.value = fmtIn(v[i.dataset.key] || 0, 3); }); bleibt();
  };
  const merk = e => { if (e.target.closest('[data-k="ok"]')) { werte = {}; $$('#dialog input.tz').forEach(i => { werte[i.dataset.key] = num(i.value); }); ziel = $('#tzziel').value; } };
  const inp = e => { if (e.target.classList.contains('tz')) bleibt(); };
  d.addEventListener('click', presets, true); d.addEventListener('click', merk, true); d.addEventListener('input', inp);
  const p = dialog(`Bestellung Nr. ${nrText(o)} teilen`, html, [{ k: 'x', t: 'Abbrechen' }, { k: 'ok', t: 'Teilen', cls: 'haupt' }]);
  bleibt();
  const k = await p;
  d.removeEventListener('click', presets, true); d.removeEventListener('click', merk, true); d.removeEventListener('input', inp);
  if (k !== 'ok' || !werte) return;
  if (!teilBleibtEtwas(S, o, werte)) { // seit 3.6: keine leere Bestellung zurücklassen
    if (!(await frage('Ganze Bestellung verschieben', `Es bliebe nichts in Nr. ${esc(nrText(o))}. Die <b>ganze Bestellung</b> auf <b>${esc(zielText(S, ziel))}</b> verschieben (Nummer bleibt)?`, 'Ganz verschieben', 'Abbrechen'))) return;
    bestellungVerschieben(S, o, ziel); speichern();
    meldung(`Nr. ${nrText(o)} ist jetzt bei ${zielText(S, zielVon(o))}.`); ui.formDirty = false; if (komm) return 'weg'; render(); return;
  }
  // 3.7.14: auch beim Teilen aus dem Formular Gewogenes der verschobenen Artikel verwerfen und den Bestellwert neu rechnen (vorher blieb er zu hoch)
  const verschoben = teilZeilen(S, o).filter(r => teilRunden(r, werte[r.key]) > 0).map(r => r.key);
  const neu = bestellungTeilen(S, o, werte, ziel);
  if (!neu) return meldung('Nichts zum Verschieben eingetragen.', true);
  if (verschoben.length) kommEntfernen(S, o, verschoben);
  wertAktualisieren(S, o, true); wertAktualisieren(S, neu, true);
  // 3.7.13: Teil des Hacks/der Innereien verschoben → fertig verpackter Beutel passt nicht mehr, Häkchen auf dem Zettel zurücksetzen
  if (verschoben.includes(HACK)) delete o.hackOk;
  if (verschoben.some(n => ORGANE.includes(n))) delete o.innOk;
  speichern();
  const c1 = mengencheck(S, o), c2 = mengencheck(S, neu);
  await dialog('Bestellung geteilt', `<p>Nr. ${esc(nrText(o))} bleibt bei <b>${esc(zielText(S, zielVon(o)))}</b> – Mengencheck: <b>${esc(c1 || '–')}</b><br>Neu: <b>Nr. ${esc(nrText(neu))}</b> bei <b>${esc(tierText(S, neu))}</b> – Mengencheck: <b>${esc(c2 || '–')}</b></p><p class="klein">Beide Bestellungen sind miteinander vermerkt (Notiz).</p>`);
  ui.formDirty = false; render();
}
// Ganze Bestellung auf einen anderen Abholtermin (seit 3.7.11, Wunsch Nutzer 27.11.: beim Kommissionieren „bei Bedarf schieben“)
async function verschiebenDialog(nr) {
  const o = S.bestellungen.find(x => x.nr === nr); if (!o) return;
  if ((o.status || 'offen') !== 'offen') return meldung('Nur offene Bestellungen lassen sich verschieben – bitte zuerst auf „offen“ setzen.', true);
  const zielStd = naechsterTermin(S, zielVon(o)) || 'Warteliste';
  const gew = Object.keys(o.komm || {}).length;
  const { k, werte } = await dialogFelder(`Nr. ${nrText(o)} verschieben`, `<p>Ganze Bestellung Nr. ${esc(nrText(o))} – <b>${esc(o.name)}</b>${o.tel ? ' (' + esc(o.tel) + ')' : ''} (jetzt: ${esc(zielText(S, zielVon(o)))}) auf einen anderen Abholtermin legen. Nummer, Genusspakete und Sonderwünsche gehen mit.</p>
    <label class="f" style="margin-bottom:10px">verschieben zu<select class="feld" id="vzziel" data-f="ziel">${teilZielOptionen(o, zielStd, true)}</select></label>
    ${gew ? `<p class="hinweis klein">${gew} ${gew === 1 ? 'Zeile ist' : 'Zeilen sind'} schon gewogen/abgehakt – das wird verworfen; die Ware geht zurück in die Kisten bzw. an den Hofladen-Rest.</p>` : ''}
    <p class="klein">Mit dem Kunden geklärt? Die Kisten hier rechnen danach ohne diese Bestellung.</p>`, [{ k: 'x', t: 'Abbrechen' }, { k: 'ok', t: 'Verschieben', cls: 'haupt' }]);
  if (k !== 'ok') return;
  const ziel = (werte && werte.vzziel) || ($('#vzziel') || {}).value || zielStd;
  bestellungVerschieben(S, o, ziel); speichern();
  const c = mengencheck(S, o);
  meldung(`Nr. ${nrText(o)} ist jetzt bei ${zielText(S, zielVon(o))}${c ? ' – Mengencheck: ' + c : ''}.`);
  return 'weg';
}
