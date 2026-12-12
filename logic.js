// Bestellsystem Bergwiesenhof – Rechenlogik
// Übersetzung der Excel-Formeln und VBA-Makros (Bestellsystem_Makros.bas) nach JavaScript.
// Reine Funktionen auf dem Datenstand "S" (state) – keine Oberfläche.
'use strict';

const ORGANE = ['Leber', 'Nieren', 'Herz', 'Zunge', 'Bäckle'];
// Ochsenschwanz: nach Stück bestellt, läuft aber über Metzgerauftrag und Kisten (gemeinsam mit den Beinscheiben)
const OCHS = 'Ochsenschwanz';
// Ochsenschwanz der Bestellung ganz lassen? (Häkchen „am Stück“)
const ochsGanz = (S, o) => { const a = S.artikel.find(x => x.name === OCHS); const p = o.pos && o.pos[OCHS]; return !!(a && a.amStueck && p && p.amStueck); };
const BEIN = 'Beinscheiben';
const HACK = 'Hackfleisch';
const GULASCH = 'Gulasch geschnitten';
const BRATEN = 'Braten';
const SK = 'Suppenknochen (SK)';
const FK = 'Soßenknochen (FK)';

// ---------- Hilfen ----------
const num = v => {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  const n = parseFloat(String(v).replace(/\s/g, '').replace(',', '.'));
  return isFinite(n) ? n : 0;
};
const has = v => !(v === null || v === undefined || v === '' || (typeof v === 'number' && !isFinite(v)));
const r1 = x => Math.round(x * 10) / 10;
const r2 = x => Math.round(x * 100) / 100;
const r3 = x => Math.round(x * 1000) / 1000;
const roundUp = x => Math.ceil(x - 1e-7);
const todayISO = () => { const d = new Date(); return isoOf(d); };
const isoOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
function fmtNum(x, maxDec = 2, minDec = 0) {
  if (!has(x)) return '';
  return Number(x).toLocaleString('de-DE', { minimumFractionDigits: minDec, maximumFractionDigits: maxDec });
}
// für Eingabefelder: ohne Tausenderpunkt (sonst wird „2.500“ beim Ändern als 2,5 gelesen)
function fmtIn(x, maxDec = 2, minDec = 0) {
  if (!has(x)) return '';
  return Number(x).toLocaleString('de-DE', { minimumFractionDigits: minDec, maximumFractionDigits: maxDec, useGrouping: false });
}
const fmtKg = x => fmtNum(x, 2);
const fmtEur = x => has(x) ? Number(x).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' }) : '';
function fmtDate(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}
// "7.12.26", "07.12.2026", "2026-12-07" -> ISO; '' bei leer; null bei ungültig
function parseDate(t) {
  t = String(t || '').trim();
  if (!t) return '';
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return isoOf(new Date(+m[1], +m[2] - 1, +m[3]));
  m = /^(\d{1,2})\.(\d{1,2})\.?(\d{2,4})?$/.exec(t);
  if (m) {
    let y = m[3] ? +m[3] : new Date().getFullYear();
    if (y < 100) y += 2000;
    const d = new Date(y, +m[2] - 1, +m[1]);
    if (d.getMonth() !== +m[2] - 1) return null;
    return isoOf(d);
  }
  return null;
}
const sameText = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// ---------- Artikel / Preisliste ----------
const art = (S, name) => S.artikel.find(a => a.name === name);
const istOrgan = name => ORGANE.includes(name);
// seit 3.7.28 (Wunsch Nutzer 11.12.): Filet ohne geschätztes Stückgewicht. Anzahl + Haken „am Stück“ = ganze Filets (Sonderwunsch ganz, je die Hälfte der Filet-Ausbeute),
// ohne Haken nur Anzahl × g (Abschnitt). Alte Bestellungen „2 Filet“ ohne g rechnen weiter mit dem Stückgewicht.
// Dasselbe beim Braten, wenn in der Zeile Bürgermeisterstück oder Falsches Filet gewählt ist (Wunsch Nutzer 11.12.).
const GANZ_ZEILE = ['Filet'], GANZ_TEILE = ['Bürgermeisterstück', 'Falsches Filet (Buglende)', 'Wade (Hesse)']; // Wade seit 3.7.30
const ganzZeileSonder = (o, name) => (o && o.sonder || []).find(s => s && s.art === name && s.zeile && num(s.ganz) > 0);
const ganzZeileMoeglich = (o, name) => GANZ_ZEILE.includes(name) || (name === 'Braten' && (o && o.sonder || []).some(s => s && s.art === name && s.zeile && GANZ_TEILE.includes(s.teil)));
const einheitForm = a => a.beutelG > 0 ? 'Btl' : a.einheit; // wie im Eingabeblatt: kg / Btl / Stk
// Anteil am Schlachtgewicht: Bulle = a.anteil; Rind = a.anteilRind (oder Bulle-Werte, wenn „Werte übernehmen“)
// ---------- Genusspaket: feste Zusammensetzung (Einstellungen → Genusspaket) ----------
const paketListe = S => Array.isArray(S.settings.paket) ? S.settings.paket.filter(p => p && p.art) : [];
// Einzelgewicht eines Artikels (Stückgewicht bzw. Beutelgröße aus der Preisliste) – gilt auch im Genusspaket
const einzelGewicht = (S, name) => { const a = art(S, name); return !a ? 0 : num(a.beutelG) > 0 ? num(a.beutelG) : num(a.stueckG) > 0 ? num(a.stueckG) : 0; };
const paketG = (S, p) => einzelGewicht(S, p.art) || num(p.g);
// Beinscheiben „am Stück“ = ganze Wade (Anzahl = Waden)
// seit 3.7.30 (Entscheidung Nutzer 11.12.): die ganze Wade läuft als Braten (Teilstück „Wade (Hesse)“, Haken „am Stück“), 2 je Tier, in der Kiste als
// Braten/Wade – sie geht NICHT mehr von den Beinscheiben ab. „Beinscheiben am Stück“ gibt es nur noch bei alten Bestellungen (rechnen wie bisher).
const istWade = (a, p) => a && a.name === BEIN && p && p.amStueck;
// Gewicht einer Wade = Beinscheiben-Ausbeute des Tiers ÷ Waden je Tier (ohne Tier: Standard-Rind)
const wadeKg = (S, tierName) => {
  const t = (tierName && S.tiere.find(x => sameText(x.name, tierName))) || { typ: 'Rind', sg: null };
  return yieldArt(S, t, BEIN) / 4; // Schätzgewicht (wie bisher ein Viertel der Beinscheiben-Ausbeute) – gewogen wird beim Kommissionieren
};
const wadenJeTier = S => has(S.settings.maxWaden) && num(S.settings.maxWaden) > 0 ? num(S.settings.maxWaden) : 2;
const posStueckG = (S, a, p, o) => istWade(a, p) ? wadeKg(S, o && o.tier) * 1000 : ganzZeileSonder(o, a.name) ? ((ganzStueckKg(S, o.tier, a.name, ganzZeileSonder(o, a.name).teil) || { kg: 0 }).kg * 1000) : num(a.stueckG);
const gText = g => g >= 1000 ? fmtNum(g / 1000, 2) + ' kg' : fmtNum(g) + ' g';
const paketKgArt = (S, name) => paketListe(S).filter(p => p.art === name).reduce((s, p) => s + num(p.anzahl) * paketG(S, p) / 1000, 0);
const paketGewicht = S => paketListe(S).reduce((s, p) => s + num(p.anzahl) * paketG(S, p) / 1000, 0);
// Hack im Paket: offen = 1 Tüte, vakuumiert = Portionen à hackPaketG
function hackPaketText(S, pakete, pakVak) {
  const kg = paketKgArt(S, HACK), hp = num(S.settings.hackPaketG) || 500;
  const v = Math.min(num(pakVak), num(pakete)), o = num(pakete) - v, t = [];
  if (o > 0) t.push(`${fmtNum(o)} Tüte${o > 1 ? 'n' : ''} à ${fmtNum(kg, 2)} kg`);
  if (v > 0) t.push(`${fmtNum(Math.round(v * kg * 1000 / hp))} × ${fmtNum(hp)} g vakuumiert`);
  return t.join(' + ');
}
// ---------- Braten: gewachsene Stücke (Einstellungen → Ausbeute & Kisten) ----------
const bratenTeile = S => Array.isArray(S.settings.bratenTeile) ? S.settings.bratenTeile.filter(x => x && x.name && num(x.stueck) > 0 && num(x.kg) > 0) : [];
// Auswahl Teilstück (seit 3.7.7, Wunsch Nutzer): zusätzlich „Hals“ – nur zum Beschriften, zählt nicht zur Braten-Ausbeute
const WADE_TEIL = 'Wade (Hesse)';
const BRATEN_EXTRA = ['Hals', WADE_TEIL];
// Braten aus der Wade (seit 3.7.11, Wunsch Nutzer 27.11.): die Wade wird ausgebeint und geht von den Beinscheiben ab.
// settings.wadeFleisch = Fleischanteil der Wade nach dem Ausbeinen in % (Standard 70) – 1 kg Wadenbraten braucht 1/0,7 kg Beinscheiben-Ausbeute
const wadeFleisch = S => { const v = num(S.settings.wadeFleisch); return v > 0 && v <= 100 ? v / 100 : 0.7; };
const wadeWunsch = (S, o) => sonderOf(S, o).filter(s => s.art === BRATEN && s.teil && sameText(s.teil, WADE_TEIL)).reduce((t, s) => t + num(s.menge), 0);
const bratenAuswahl = S => { const n = bratenTeile(S).map(x => x.name); return n.concat(BRATEN_EXTRA.filter(e => !n.some(x => sameText(x, e)))); };
// Teilstücke je Artikel zur Auswahl (Siedfleisch seit 3.7.8, Wunsch Nutzer: Brustkern, Zwerchrippe – nur Beschriftung, ohne Ausbeute)
const SIED_TEILE = ['Brustkern', 'Zwerchrippe'];
const teilAuswahl = (S, artName) => artName === BRATEN ? bratenAuswahl(S) : artName === 'Siedfleisch' ? SIED_TEILE : [];
// kg je Stück nach Tiertyp (Bulle: eigene Werte, sonst Rind-Werte)
const teilKgRef = (x, typ) => typ === 'Bulle' && num(x.kgBulle) > 0 ? num(x.kgBulle) : num(x.kg);
// gemessener Wert aus dem Archiv (ab 3 Tieren) geht vor
const teilKg = (x, typ, S) => { const g = S ? gemessen(S, typ, 'teil', x.name) : null; return g ? g.wert : S ? bugAltKg(S, x, typ) || teilKgRef(x, typ) : teilKgRef(x, typ); };
// 3.7.13: gemessene Werte des alten, gemeinsamen Bugs (vor 3.7.11 gewogen) gelten nach der Trennung für Bug + Bugblatt weiter –
// Gesamtgewicht wie gemessen, aufgeteilt im Verhältnis der eingestellten Gewichte (sonst sank die Braten-Ausbeute beim Trennen)
function bugAltKg(S, x, typ) {
  if (!x || !(sameText(x.name, 'Bug (dickes Bugstück)') || sameText(x.name, 'Bugblatt (Schaufelstück)'))) return 0;
  const g = gemessen(S, typ, 'teil', 'Bug (dickes Bugstück & Schaufelstück)'); if (!g) return 0;
  const beide = (Array.isArray(S.settings.bratenTeile) ? S.settings.bratenTeile : []).filter(b => b && (sameText(b.name, 'Bug (dickes Bugstück)') || sameText(b.name, 'Bugblatt (Schaufelstück)')) && num(b.stueck) > 0);
  const ref = beide.reduce((t, b) => t + num(b.stueck) * teilKgRef(b, typ), 0), n = beide.reduce((t, b) => t + num(b.stueck), 0);
  return ref > 0 && num(x.stueck) > 0 ? g.wert * n * teilKgRef(x, typ) / ref : 0;
}
const bratenTeileKg = (S, typ) => bratenTeile(S).reduce((s, x) => s + num(x.stueck) * teilKg(x, typ, S), 0);
// Schulter-Anteil (Bug, falsches Filet) am Braten – darf bei Bedarf ins Hack
// Gulasch-Reserve (seit 3.7.11, Wunsch Nutzer 27.11.): Braten-Teilstücke mit Haken „bei Bedarf ins Gulasch“ (x.gulasch)
const gulAnteilVon = (S, typ, nurBug) => { const g = bratenTeileKg(S, typ); return g > 0 ? bratenTeile(S).filter(x => x.gulasch && (nurBug === undefined || !!x.bug === nurBug)).reduce((s, x) => s + num(x.stueck) * teilKg(x, typ, S), 0) / g : 0; };
// Unterschale zu Rouladen (seit 3.7.18, Wunsch Nutzer 09.12.): Haken im Metzgerauftrag je Abholgruppe (an allen Tieren des Topfs).
// Reichen die Rouladen (Oberschale) nicht, wird so viel Unterschale zu Rouladen geschnitten, wie fehlt – nur Braten, der nicht bestellt ist.
const ROUL = 'Rouladen', US_TEIL = 'Unterschale';
function usRouladen(S, t) { const t0 = t && t.glieder ? tier(S, t.glieder[0]) : t; return !!(t0 && t0.usRouladen); }
function usRouladenSetzen(S, tierName, wert) { const T = topfTier(S, tierName); if (!T) return; for (const n of T.glieder || [T.name]) { const x = tier(S, n); if (!x) continue; if (wert) x.usRouladen = true; else delete x.usRouladen; } }
const bugAnteilVon = (S, typ) => { const g = bratenTeileKg(S, typ); return g > 0 ? bratenTeile(S).filter(x => x.bug).reduce((s, x) => s + num(x.stueck) * teilKg(x, typ, S), 0) / g : (has(S.settings.bugAnteilBraten) ? num(S.settings.bugAnteilBraten) : 0.5); };
// Referenzspannen (Anteil am Schlachtgewicht, Stückgewicht) – nur zur Prüfung beim Eintragen
const ausserhalb = (v, min, max) => has(min) && has(max) && num(max) > 0 && (v < num(min) - 1e-6 || v > num(max) + 1e-6);
const refText = (min, max, f = 100, dec = 1, eh = '%') => has(min) && has(max) && num(max) > 0 ? `${fmtNum(num(min) * f, dec)}–${fmtNum(num(max) * f, dec)} ${eh}` : '';
const rindEigene = S => S.settings.rindWieBulle === false;
// Anteil laut Einstellungen (Referenz) – und wirksamer Anteil: gemessener Durchschnitt aus dem Archiv, sobald genug Tiere erfasst sind
const anteilRef = (S, a, typ) => num(typ === 'Bulle' || !rindEigene(S) ? a.anteil : a.anteilRind);
const anteilVon = (S, a, typ) => { const g = S && S.tiere ? gemessen(S, typ, 'art', a.name) : null; return g ? g.wert : anteilRef(S, a, typ); };

// ---------- Gemessene Ausbeute (Wiegen beim Kommissionieren, Statistik aus dem Tier-Archiv) ----------
// tier.erfassung = [{ art, teil (Braten-Teilstück oder ''), kg, nr (Bestell-Nr. oder 0 = Rest/Hofladen), zeit }]
const STAT_MIN_TIERE = 3;
const statCache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
// Hackfleisch, Suppen- und Soßenknochen werden nicht einzeln gewogen: ihre Ausbeute = Summe der gewogenen Kisten
// (Kisten & Ladeplan, Kistengewicht = Inhalt). Beim Hack wird abgezogen, was laut Plan an Gulasch/Bug ins Hack ging.
const KISTEN_AUSBEUTE = [HACK, SK, FK];
const kisteGewogen = k => k.art === OCHS ? has(k.gew) : k.gewogen !== undefined ? !!k.gewogen : (has(k.plan) && has(k.kg) && Math.abs(num(k.kg) - num(k.plan)) > 0.001);
function hackAbzugPlan(S, t) {
  try { const T = topfTier(S, t.name) || t; const b = fleischBilanz(S, T, ordersOfTopf(S, T)); return Math.max(0, num(b.gul.insHack) + num(b.hack.ausBug) + num(b.hack.ausSied)); } catch (e) { return 0; }
}
function kistenAusbeute(t, S) {
  let rows, abzug = 0, f = 1; // f = Anteil des Tiers an gemeinsamen Kisten (Topf)
  if (t && t.abschluss && Array.isArray(t.abschluss.kisten)) { rows = t.abschluss.kisten; abzug = num(t.abschluss.hackAbzug); if (has(t.abschluss.anteil)) f = num(t.abschluss.anteil); }
  else if (t && S && !t.archiv) {
    const ctx = kistenKontext(S, t.name); rows = ctx.rows;
    if (ctx.topf) { const ges = sgRechnung(S, ctx.t); f = ges > 0 ? sgRechnung(S, t) / ges : 1; }
    if (rows.some(k => k.art === HACK && kisteGewogen(k))) abzug = hackAbzugPlan(S, t) * f;
  }
  else return {};
  const out = {};
  for (const k of rows) if (KISTEN_AUSBEUTE.includes(k.art) && kisteGewogen(k) && num(k.kg) > 0) { const x = out[k.art] = out[k.art] || { kg: 0, teile: 0, kisten: true }; x.kg += num(k.kg) * f; x.teile++; }
  if (out[HACK]) { out[HACK].kg = Math.max(0, out[HACK].kg - abzug); out[HACK].abzug = abzug; }
  return out;
}
// geplante Umleitung ins Sonder-Hack je Tier (Topf: anteilig nach Schlachtgewicht)
function umleitung(t, S) {
  if (!t) return {};
  if (t.abschluss) return t.abschluss.umleitung || {};
  if (!S || t.archiv) return {};
  try {
    const T = topfTier(S, t.name) || t, b = fleischBilanz(S, T, ordersOfTopf(S, T));
    const f = T.glieder ? sgRechnung(S, t) / (sgRechnung(S, T) || 1) : 1;
    const u = {}; const sd = num(b.hack.fettSied) + num(b.hack.ausSied); if (sd > 0) u[SIED] = r2(sd * f); if (num(b.braten.bugMager) > 0) u[BRATEN] = r2(b.braten.bugMager * f);
    // seit 3.7.11: Braten, der zu Gulasch wurde, wurde als Gulasch gewogen → beim Braten dazu, beim Gulasch ab
    if (num(b.braten.ausWade) > 0) { u[BEIN] = r2(b.braten.ausWade * f); u[BRATEN] = r2((u[BRATEN] || 0) - b.braten.ausWade * wadeFleisch(S) * f); }
    if (num(b.gul.ausBraten) > 0) { u[BRATEN] = r2((u[BRATEN] || 0) + b.gul.ausBraten * f); u[GULASCH] = -r2(b.gul.ausBraten * f); }
    if (num(b.braten.zuRouladen) > 0) { u[BRATEN] = r2((u[BRATEN] || 0) + b.braten.zuRouladen * f); u[ROUL] = -r2(b.braten.zuRouladen * f); } // seit 3.7.18
    return u;
  } catch (e) { return {}; }
}
function erfassungSumme(t, S) {
  const art = {}, teil = {};
  let kg = 0, teile = 0;
  const ki = kistenAusbeute(t, S);
  for (const [n, v] of Object.entries(ki)) { art[n] = { kg: v.kg, teile: v.teile, kisten: true, abzug: v.abzug }; kg += v.kg; teile += v.teile; }
  // Ausbeute-Statistik: was ins fettige/magere Hack ging (Siedfleisch, Bug), wurde nicht als Siedfleisch/Braten gewogen –
  // geplante Menge wieder dazuzählen, sonst wirken diese Teilstücke zu klein
  const um = umleitung(t, S);
  for (const e of (t && t.erfassung) || []) {
    const w = num(e.kg); if (!(w > 0)) continue;
    if (ki[e.art]) continue; // Kistengewicht hat Vorrang (alte, einzeln gewogene Hack-/Knochen-Teile)
    const a = art[e.art] = art[e.art] || { kg: 0, teile: 0 }; a.kg += w; a.teile++;
    if (e.teil) { const x = teil[e.teil] = teil[e.teil] || { kg: 0, teile: 0 }; x.kg += w; x.teile++; }
    kg += w; teile++;
  }
  for (const [n, w] of Object.entries(um)) if (art[n] && !art[n].kisten && Math.abs(w) > 0.05) { const d = Math.max(w, -art[n].kg); art[n].kg += d; art[n].umleitung = d; kg += d; }
  return { art, teil, kg, teile };
}
// Artikel, die bei einem archivierten Tier nicht vollständig gewogen wurden (seit 3.3) – zählen nicht für die Statistik.
// Festgehalten beim „Tier abgeschlossen“ (t.abschluss.unvollstaendig); ältere Abschlüsse ohne Angabe gelten als vollständig.
const unvollstaendig = t => (t && t.abschluss && Array.isArray(t.abschluss.unvollstaendig)) ? t.abschluss.unvollstaendig : [];
// Topf aus Rind UND Bulle (seit 3.3): gemeinsame Kisten lassen sich nicht nach Tiertyp trennen → zählt nicht für die Statistik
const topfPartner = (S, t) => Array.isArray(t.topfMit) ? t.topfMit.map(n => ((S && S.tiere) || []).find(x => x.name === n)).filter(Boolean) : [t];
const topfGemischt = (S, t) => !!(t && Array.isArray(t.topfMit)) && new Set(topfPartner(S, t).concat([t]).map(x => x.typ === 'Bulle' ? 'Bulle' : 'Rind')).size > 1;
// zählt für die Statistik: archiviert, nicht ausgeblendet, echtes Schlachtgewicht, etwas gewogen, nicht nur unvollständig, kein gemischter Topf
function zaehltStatistik(t, S) {
  if (!(t && t.archiv) || t.ohneStatistik || !(num(t.sg) > 0)) return false;
  if (S && topfGemischt(S, t)) return false;
  if (t.ohneAbschluss) return false;
  if (!((t.erfassung || []).length > 0 || Object.keys(kistenAusbeute(t)).length > 0)) return false;
  return true;
}
// Grund, warum ein archiviertes Tier nicht (oder nur teilweise) zählt – für die Anzeige
function statistikGrund(S, t, au) {
  if (!t.archiv) return 'zählt erst nach dem Archivieren';
  if (t.ohneStatistik) return 'aus der Statistik ausgeblendet';
  if (!(num(t.sg) > 0)) return 'zählt nicht – echtes Schlachtgewicht fehlt';
  if (topfGemischt(S, t)) return 'zählt nicht – Rind und Bulle gemeinsam abgeholt (nicht trennbar)';
  if (t.ohneAbschluss) return 'zählt nicht – ohne „Tier abgeschlossen“ ins Archiv (Reste nicht gewogen)';
  if (au && !au.anzahl) return 'zählt nicht – nichts gewogen';
  const u = unvollstaendig(t);
  return 'zählt für die Ausbeute-Statistik' + (u.length ? ` – außer ${u.join(', ')} (nicht vollständig gewogen)` : '');
}
// Fingerabdruck für den Statistik-Zwischenspeicher (seit 3.3 ohne Nachrechnen – vorher wurde bei JEDEM Zugriff über alle
// Archiv-Tiere gerechnet, mit vollem Archiv mehrere Sekunden je Seite). Archivierte Tiere ändern sich nur noch über
// Abschließen/Zurückholen, Schlachtgewicht, „ohne Statistik“ oder Löschen gewogener Teile – das erfasst der Abdruck.
// seit 3.6: Fingerabdruck je Datenstand nur einmal pro Arbeitsschritt bauen – vorher bei JEDER Ausbeute-Rechnung (yieldArt,
// anteilVon …) über alle Archiv-Tiere; mit 3 Jahren Archiv kostete das am Tablet Sekunden (Termin-Seite 4 s, Tippen 3 s Stillstand).
// Gelöscht wird er nach jedem Speichern (statSigNeu in speichern()) und spätestens im nächsten Arbeitsschritt (setTimeout 0).
const statSigMemo = new Map();
let statSigTimer = null;
function statSigNeu() { statSigMemo.clear(); }
function statSig(S) {
  const m = statSigMemo.get(S);
  if (m !== undefined) return m;
  const sig = statSigRoh(S);
  statSigMemo.set(S, sig);
  if (!statSigTimer && typeof setTimeout === 'function') statSigTimer = setTimeout(() => { statSigTimer = null; statSigMemo.clear(); }, 0);
  return sig;
}
function statSigRoh(S) {
  let s = '';
  for (const t of S.tiere || []) if (t && t.archiv) s += t.name + '|' + t.typ + '|' + t.sg + '|' + (t.ohneStatistik ? 1 : 0) + '|' + (t.erfassung || []).length + '|' + (t.abschluss ? (t.abschluss.kisten || []).length + '/' + unvollstaendig(t).length : '-') + (t.ohneAbschluss ? '|oA' : '') + '|' + (t.topfMit || []).join('+') + ';';
  return s + '#' + (S.settings.bratenTeile || []).map(x => x && x.name + ':' + x.stueck + ':' + x.kg + ':' + x.kgBulle).join(',');
}
function ausbeuteStatistik(S) {
  const sig = statSig(S);
  const c = statCache && statCache.get(S);
  if (c && c.sig === sig) return c.stat;
  const tiere = (S.tiere || []).filter(t => zaehltStatistik(t, S));
  const roh = { Rind: { art: {}, teil: {} }, Bulle: { art: {}, teil: {} } };
  for (const t of tiere) {
    const typ = t.typ === 'Bulle' ? 'Bulle' : 'Rind';
    // Topf (gemeinsame Kisten): beim Kommissionieren lässt sich nicht trennen, was von welchem Tier kam –
    // jedes Tier des Topfs zählt mit dem gemeinsamen Wert (Summe gewogen ÷ Summe Schlachtgewicht); gemischte Töpfe zählen nicht (s. o.)
    const partner = Array.isArray(t.topfMit) ? topfPartner(S, t).filter(x => x.archiv && num(x.sg) > 0) : [t];
    const gl = partner.length ? partner : [t];
    const sg = gl.reduce((s, x) => s + num(x.sg), 0), nT = gl.length;
    // nicht vollständig gewogene Artikel (bei einem Tier des Topfs) fallen für dieses Tier weg
    const ohne = new Set(gl.flatMap(unvollstaendig));
    const su = { art: {}, teil: {} };
    for (const x of gl) { const e = erfassungSumme(x, S); for (const k of ['art', 'teil']) for (const [n, v] of Object.entries(e[k])) { const z = su[k][n] = su[k][n] || { kg: 0 }; z.kg += v.kg; } }
    for (const [n, v] of Object.entries(su.art)) if (!ohne.has(n)) (roh[typ].art[n] = roh[typ].art[n] || []).push({ tier: t.name, wert: v.kg / sg });
    if (!ohne.has(BRATEN)) for (const x of bratenTeile(S)) { const v = su.teil[x.name]; if (v) (roh[typ].teil[x.name] = roh[typ].teil[x.name] || []).push({ tier: t.name, wert: v.kg / (num(x.stueck) * nT) }); }
    // 3.7.13: vor der Bugblatt-Trennung gewogener gemeinsamer Bug zählt weiter (je Stück über Bug + Bugblatt), siehe bugAltKg
    const vAlt = su.teil[BUG_ALT];
    if (!ohne.has(BRATEN) && vAlt && !bratenTeile(S).some(x => sameText(x.name, BUG_ALT))) {
      const nAlt = bratenTeile(S).filter(x => sameText(x.name, BUG_NEU) || sameText(x.name, BUGBLATT)).reduce((z, x) => z + num(x.stueck), 0);
      if (nAlt > 0) (roh[typ].teil[BUG_ALT] = roh[typ].teil[BUG_ALT] || []).push({ tier: t.name, wert: vAlt.kg / (nAlt * nT) });
    }
  }
  const stat = { Rind: { art: {}, teil: {} }, Bulle: { art: {}, teil: {} } };
  for (const typ of ['Rind', 'Bulle']) for (const k of ['art', 'teil']) for (const [n, l] of Object.entries(roh[typ][k]))
    stat[typ][k][n] = { n: l.length, wert: l.reduce((s, v) => s + v.wert, 0) / l.length, tiere: l.map(v => v.tier) };
  if (statCache) statCache.set(S, { sig, stat });
  return stat;
}
// Messwert, der verwendet wird (erst ab STAT_MIN_TIERE Tieren), sonst null
const gemessen = (S, typ, kind, name) => { const s = ausbeuteStatistik(S)[typ === 'Bulle' ? 'Bulle' : 'Rind'][kind][name]; return s && s.n >= STAT_MIN_TIERE ? s : null; };
const gemessenRoh = (S, typ, kind, name) => ausbeuteStatistik(S)[typ === 'Bulle' ? 'Bulle' : 'Rind'][kind][name] || null;
// Teile, die am Ende je Artikel zur Verfügung standen (für das Archiv)
function ausbeuteTier(S, t) {
  const su = erfassungSumme(t, S), sg = num(t.sg);
  const rows = ausbeuteArtikel(S).map(a => {
    const v = su.art[a.name];
    return { art: a.name, unvoll: unvollstaendig(t).includes(a.name), kg: v ? v.kg : 0, teile: v ? v.teile : 0, kisten: !!(v && v.kisten), abzug: v && v.abzug ? v.abzug : 0, anteil: v && sg > 0 ? v.kg / sg : null, ref: anteilRef(S, a, t.typ), plan: t.archiv && t.archivStand && t.archivStand.plan && has(t.archivStand.plan[a.name]) ? num(t.archivStand.plan[a.name]) : yieldArt(S, t, a.name) };
  }).concat(Object.keys(su.art).filter(n => !ausbeuteArtikel(S).some(a => a.name === n)).map(n => ({ art: n, kg: su.art[n].kg, teile: su.art[n].teile, anteil: sg > 0 ? su.art[n].kg / sg : null, ref: null, plan: null })));
  const teile = bratenTeile(S).map(x => { const v = su.teil[x.name]; return { teil: x.name, kg: v ? v.kg : 0, teile: v ? v.teile : 0, jeStueck: v ? v.kg / num(x.stueck) : null, stueck: num(x.stueck), ref: teilKgRef(x, t.typ) }; });
  return { rows, teile, kg: su.kg, anzahl: su.teile, sg };
}
const ausbeuteArtikel = S => S.artikel.filter(a => num(a.anteil) > 0 || (rindEigene(S) && num(a.anteilRind) > 0));

// ---------- Bestellung: Mengen ----------
// Menge je Artikel wie in Blatt "Bestellungen" (kg; Beutel-Artikel in kg; Stück-Artikel in Stk)
function qty(S, o, name) {
  if (o.fest && o.fest.kg && has(o.preisFest)) return num(o.fest.kg[name]); // seit 3.7.30: abgeholt/Archiv = Menge wie damals
  const p = o.pos && o.pos[name];
  if (!p) return 0;
  const a = art(S, name);
  if (!a) return 0;
  if (a.beutelG > 0) return r3(num(p.menge) * a.beutelG / 1000);
  if (a.einheit === 'Stk') return num(p.menge);
  if (num(p.menge) > 0) return num(p.menge);
  if (num(p.anzahl) > 0) {
    const g = num(p.g) > 0 ? num(p.g) : posStueckG(S, a, p, o);
    if (g > 0) return r3(num(p.anzahl) * g / 1000);
  }
  return 0;
}
// Sonderwünsche einer Bestellung (eingetragene + automatisch "am Stück")
function sonderOf(S, o) {
  const out = [];
  for (const a of S.artikel) {
    const p = o.pos && o.pos[a.name];
    if (p && p.amStueck && (a.amStueck || istWade(a, p)) && a.name !== OCHS) {
      const q = qty(S, o, a.name);
      if (!(q > 0) && !(istWade(a, p) && num(p.anzahl) > 0)) continue; // seit 3.7.17: nur Haken ohne Menge → keine leere Zeile
      let w = istWade(a, p) ? 'Wade am Stück' : 'am Stück';
      if (istWade(a, p)) { if (num(p.anzahl) > 0) w = `${fmtNum(p.anzahl)} ${num(p.anzahl) > 1 ? 'Waden' : 'Wade'} am Stück`; }
      else if (num(p.anzahl) > 0) w += ` (${fmtNum(p.anzahl)} Stück${num(p.g) > 0 ? ' à ' + fmtNum(p.g) + ' g' : ''})`;
      out.push({ art: a.name, menge: q > 0 ? q : null, wunsch: w, auto: true, metzger: false, ...(num(p.anzahl) > 0 && !(num(p.g) > 0) ? { stkBest: true } : {}) }); // stkBest (seit 3.7.29): in Stück bestellt → keine kg anzeigen // seit 3.7.22 (Nutzer 11.12.): alles kommt am Stück, der Hof schneidet selbst
    }
  }
  for (const s of (o.sonder || [])) if (s && s.art) {
    const teil = s.teil && teilAuswahl(S, s.art).includes(s.teil) ? s.teil : '';
    const nG = num(s.ganz) > 0 && ganzArt(S, s.art) && (s.art !== BRATEN || teil) ? Math.round(num(s.ganz)) : 0;
    let menge = has(s.menge) ? num(s.menge) : null, ca = false, soll = null;
    if (nG) {
      const g = ganzStueckKg(S, o.tier, s.art, teil);
      if (g) {
        menge = r3(nG * g.kg); ca = true;
        // Ganze Stücke (Filet/Tafelspitz seit 3.2.5, Braten-Teilstücke seit 3.2.6, Wunsch Nutzer): ist das der einzige Sonderwunsch dieses Artikels, ist die rechts
        // bestellte Menge (z. B. 2000 g für „1 ganzes Filet“) das Soll beim Kommissionieren. Kistenplan/Mengencheck ziehen weiter
        // das geschätzte Stück ab (es geht ja genau ein ganzes Stück weg)
        const q = qty(S, o, s.art);
        if ((o.sonder || []).filter(x => x && x.art === s.art).length === 1 && q >= nG * g.min - 0.05) soll = r3(q); // seit 3.2.6 auch Braten
      }
    }
    const teilTxt = nG ? (s.art === BRATEN ? `${nG === 1 ? '1 ganzes Stück' : nG + '× ganzes Stück'} ${teil}` : `${nG === 1 ? '1 ganzes' : nG + '× ganzes'} ${s.art}`) : teil ? 'aus ' + teil : '';
    out.push({ art: s.art, menge, ca, soll, teil, ganz: nG, frei: s.wunsch || '', teilTxt, sorte: s.art === HACK && HACK_SORTEN[s.sorte] ? s.sorte : '', metzger: false, // seit 3.7.22 (Wunsch Nutzer 11.12.): Sonderwünsche gehen nicht mehr an den Metzger, der Hof macht sie selbst
      wunsch: [s.art === HACK && HACK_SORTEN[s.sorte] ? HACK_SORTEN[s.sorte] : '', teilTxt, s.wunsch || ''].filter(Boolean).join(' – ') });
  }
  return out;
}
// Braten-Teilstück / ganzes Stück beim Sonderwunsch (seit 3.2, Wunsch Nutzer): Braten aus einem bestimmten Teilstück (kg oder
// ganzes Stück), dazu ganze Stücke bei Artikeln mit „ganzeStuecke“ (Filet, Tafelspitz). Gewicht eines ganzen Stücks geschätzt.
const ganzArt = (S, name) => { const a = art(S, name); return !!a && (name === BRATEN ? bratenTeile(S).length > 0 : num(a.ganzeStuecke) > 0); };
// Mindestgewicht eines ganzen Stücks fürs Prüfen der Bestellmenge (seit 3.2.3): Einstellungs-Minimum, wenn es deutlich unter
// dem Schätzwert liegt, sonst 80 % des Schätzwerts – Stücke streuen, ein kleineres Tier darf nicht schon an der Schätzung scheitern
const mindestStueck = (min, kg) => min > 0 && min < kg * 0.8 ? min : kg * 0.8;
function ganzStueckKg(S, tierName, artName, teil) {
  const t0 = tierName && tierName !== 'Warteliste' ? tier(S, tierName) : null, typ = t0 && t0.typ ? t0.typ : 'Rind';
  if (artName === BRATEN) {
    if (teil === WADE_TEIL) { const kg = wadeKg(S, t0 ? t0.name : null); return kg > 0 ? { kg, min: mindestStueck(0, kg) } : null; } // seit 3.7.30
    const x = bratenTeile(S).find(x => x.name === teil); if (!x) return null;
    const g = bratenTeileKg(S, typ), f = t0 && g > 0 ? yieldArt(S, t0, BRATEN) / g : 1;
    const kg = teilKg(x, typ, S) * (f > 0 ? f : 1);
    return { kg, min: mindestStueck(num(x.kgMin), kg) };
  }
  const a = art(S, artName); if (!a || !(num(a.ganzeStuecke) > 0)) return null;
  let kg = t0 ? yieldArt(S, t0, artName) / num(a.ganzeStuecke) : 0;
  if (!(kg > 0)) kg = num(a.stkMin) > 0 && num(a.stkMax) > 0 ? (num(a.stkMin) + num(a.stkMax)) / 2 : 1;
  return { kg, min: mindestStueck(num(a.stkMin), kg) };
}
// Teilstück-/Ganz-Wünsche gegen das, was das Tier (der Topf) hergibt – der Reihe nach: {nr: [Text]}
function ganzWunschFehlt(S, t, ords) {
  const out = {}, nT = topfN(t), typ = t.typ || 'Rind', used = {};
  const g = bratenTeileKg(S, typ) * nT, fB = g > 0 ? yieldArt(S, t, BRATEN) / g : 1;
  for (const o of ords) for (const s of sonderOf(S, o)) {
    let key, maxN, stKg, txt;
    if (s.art === BRATEN && s.teil === WADE_TEIL) { // seit 3.7.30: Waden nach Anzahl je Tier, unabhängig von Braten und Beinscheiben
      key = 'B|' + WADE_TEIL; maxN = wadenJeTier(S) * nT; stKg = yieldArt(S, t, BEIN) / 4 / nT;
      txt = s.ganz ? `ganze Wade (max. ${fmtNum(maxN)} Stück${t.glieder ? '' : ' je Tier'})` : `Braten aus Wade (max. ca. ${fmtNum(maxN * stKg, 1)} kg)`;
    } else if (s.art === BRATEN && s.teil) {
      const x = bratenTeile(S).find(x => x.name === s.teil); if (!x) continue;
      key = 'B|' + x.name; maxN = num(x.stueck) * nT; stKg = teilKg(x, typ, S) * fB;
      txt = s.ganz ? `ganzes Stück ${x.name} (max. ${fmtNum(maxN)} Stück)` : `Braten aus ${x.name} (max. ca. ${fmtNum(maxN * stKg, 1)} kg)`;
    } else if (s.ganz) {
      const a = art(S, s.art); key = 'G|' + s.art; maxN = num(a.ganzeStuecke) * nT; stKg = maxN > 0 ? yieldArt(S, t, s.art) / maxN : 0;
      txt = `ganzes ${s.art} (max. ${fmtNum(maxN)} Stück)`;
    } else continue;
    const u = used[key] = used[key] || { n: 0, kg: 0 };
    if (s.ganz) { u.n += s.ganz; u.kg += s.ganz * stKg; } else u.kg += num(s.menge);
    if (u.n > maxN || u.kg > maxN * stKg + 0.001) { const l = out[o.nr] = out[o.nr] || []; if (!l.includes(txt)) l.push(txt); }
  }
  return out;
}
// kg Braten, die eine Bestellung ausdrücklich aus dem Bug (Bug-Teilstück) wünscht
const bugWunsch = (S, o) => sonderOf(S, o).filter(s => s.art === BRATEN && s.teil && (bratenTeile(S).find(x => x.name === s.teil) || {}).bug).reduce((t, s) => t + num(s.menge), 0);
// je Bestellung: was davon als Sonderfall kommt (seit 3.2.5 bei ganzem Filet/Tafelspitz die rechts bestellte Menge – s.soll)
// Sonderwünsche, die der Metzger vorbereitet (seit 3.5.1, Wunsch Nutzer: Häkchen „auf die Metzgerliste“; „am Stück“ immer).
// Ohne Haken macht der Hof es selbst: die Menge kommt aus der normalen Kiste, beim Kommissionieren steht der Wunsch als Hinweis.
const sonderMetzger = (S, o) => sonderOf(S, o).filter(s => s.metzger);
// ganzes Stück schwerer als rechts bestellt: geht trotzdem ganz weg (seit 3.6 in der Mengenprüfung mitgezählt)
const ganzMehr = (S, o, name) => name === HACK ? 0 : Math.max(0, sonderMetzger(S, o).filter(s => s.art === name && s.ganz).reduce((t, s) => t + num(s.menge), 0) - qty(S, o, name));
const specSum = (S, o, name) => sonderMetzger(S, o).filter(s => s.art === name).reduce((t, s) => t + num(s.soll != null ? s.soll : s.menge), 0);
// Hack-Sorte beim Sonderwunsch (seit 3.0.5, Regel Nutzer): „fettig“ = Siedfleisch-Anteil (Standard 50 %) + Rest Hack-Material,
// „mager“ = reines Bugstück (aus dem Bug des Bratens). Die Menge bleibt Hackfleisch in der Bestellung (Preis, Sonderfall),
// gerechnet wird sie aber gegen das Material, aus dem sie wirklich gemacht wird.
const SIED = 'Siedfleisch';
const HACK_SORTEN = { mager: 'besonders mager', fettig: 'besonders fettig' };
// Siedfleisch als letzte Hack-Reserve (seit 3.5, Entscheidung Nutzer 25.11.): höchstens ein Drittel des Siedfleischs,
// und nur was nicht bestellt ist (einzeln, Pakete, fettiges Hack) – sonst wird das Hack zu fett
const siedHackAnteil = S => { const p = S && S.settings && has(S.settings.siedHackProzent) ? num(S.settings.siedHackProzent) : 33; return Math.min(100, Math.max(0, p)) / 100; };
const fettSiedAnteil = S => { const p = S && S.settings && has(S.settings.fettSiedProzent) ? num(S.settings.fettSiedProzent) : 50; return Math.min(100, Math.max(0, p)) / 100; };
function hackSorten(S, o) {
  let fett = 0, mager = 0;
  for (const s of (o.sonder || [])) if (s && s.art === HACK && num(s.menge) > 0) { if (s.sorte === 'fettig') fett += num(s.menge); else if (s.sorte === 'mager') mager += num(s.menge); }
  const sied = fett * fettSiedAnteil(S);
  return { fett, mager, sied }; // sied = Siedfleisch-Anteil; Hack-Material sinkt um sied + mager, Bug um mager
}
// Verschiebung je Artikel durch Hack-Sorten (für Mengencheck/Mengenprüfung)
function sortenAdj(S, o, name) {
  const h = hackSorten(S, o);
  if (name === HACK) return -(h.sied + h.mager);
  if (name === SIED) return h.sied;
  return 0;
}
const sonderText = (S, s) => {
  const a = art(S, s.art);
  return (has(s.menge) && !s.stkBest && !(num(s.ganz) > 0) ? (s.ca ? 'ca. ' + fmtNum(s.menge, 1) : fmtNum(s.menge, 3)) + ' ' + (a ? a.einheit : '') + ' ' : '') + s.art + (s.wunsch ? ' – ' + s.wunsch : '');
};
// Packungen frei eingeben (seit 2.3): „2x500+2x700“ (g), „1500+1700“, „1,5kg+1,7kg“, „4+4 Stk“ oder „2x4 Stk“ (Stück je Packung).
// Ganze Zahlen unter 20 ohne Einheit gelten als Stück, ab 20 als Gramm, Kommazahlen unter 20 als kg.
function packParse(S, a, txt) {
  const t = String(txt || '').trim().toLowerCase().replace(/\s+/g, '').replace(/[×*]/g, 'x');
  if (!t) return null;
  const allesStk = /(stk|stück|stueck|st)\.?$/.test(t);
  const jeStkG = a ? num(a.stueckG) : 0;
  const teile = [];
  for (const teil of t.split('+')) {
    const m = /^(?:(\d+)x)?(\d+(?:[.,]\d+)?)(g|kg|stk\.?|stück|stueck|st\.?)?$/.exec(teil);
    if (!m) return { fehler: `„${teil}“ nicht verstanden` };
    const n = m[1] ? +m[1] : 1, z = parseFloat(m[2].replace(',', '.'));
    let eh = (m[3] || '').replace('.', '');
    if (!eh) eh = allesStk ? 'stk' : /[.,]/.test(m[2]) && z < 20 ? 'kg' : z < 20 ? 'stk' : 'g';
    if (!(n > 0) || !(z > 0)) return { fehler: `„${teil}“ nicht verstanden` };
    if (eh === 'kg') teile.push({ n, g: Math.round(z * 1000) });
    else if (eh === 'g') teile.push({ n, g: Math.round(z) });
    else { if (!(jeStkG > 0)) return { fehler: 'Stück nur bei Artikeln mit Stückgewicht – bitte in g angeben' }; teile.push({ n, stk: Math.round(z) }); }
  }
  // gleiche Packungen zusammenfassen (Reihenfolge bleibt)
  const zus = [];
  for (const x of teile) { const y = zus.find(q => q.g === x.g && q.stk === x.stk); if (y) y.n += x.n; else zus.push({ ...x }); }
  const kg = r3(zus.reduce((s, x) => s + x.n * (x.g ? x.g : x.stk * jeStkG) / 1000, 0));
  const stk = zus.reduce((s, x) => s + (x.stk ? x.n * x.stk : 0), 0);
  const packungen = zus.reduce((s, x) => s + x.n, 0);
  const text = zus.map(x => x.g ? `${fmtNum(x.n)} × ${fmtNum(x.g)} g` : `${fmtNum(x.n)} ${x.n === 1 ? 'Packung' : 'Packungen'} à ${fmtNum(x.stk)} Stück`).join(' + ');
  // seit 3.7.30 (Entscheidung Nutzer 11.12.): Stück und Gramm gemischt („2x4+500“) wird im Formular nicht mehr angenommen (alte Bestellungen bleiben lesbar)
  const gemischt = zus.some(x => x.stk) && zus.some(x => x.g);
  return { teile: zus, kg, stk, packungen, text, ...(gemischt ? { gemischt: true } : {}) };
}
// seit 3.7.29 (Fehler Nutzer 11.12.): Packungen nur in Stück („3x5“) gelten auch, wenn das Stückgewicht in den Einstellungen inzwischen anders ist
// (Menge war mit dem alten Stückgewicht gerechnet) – Stückzahl zählt, kg bleibt die gespeicherte Menge
const PACK_GEMISCHT = 'Stück und Gramm bitte nicht mischen – alles in Stück (z. B. 2x4) oder alles in g (z. B. 2x500+700)';
const packGilt = (S, a, p) => { if (!p || !p.pack) return null; const r = packParse(S, a, p.pack); if (!r || r.fehler) return null; if (Math.abs(r.kg - num(p.menge)) < 0.006) return r; return r.teile.every(x => x.stk) && num(p.menge) > 0 ? Object.assign({}, r, { kg: num(p.menge) }) : null; };
// seit 3.7.30 (Stresstest 11.12.): Packungen einzeln auflisten, damit eine Bestellung in ganzen Packungen geteilt/gekürzt werden kann
// (vorher blieb „3x5“ an der Bestellung stehen, obwohl ein Teil der Menge verschoben war → Kunde bekam zu viel)
function packListe(S, a, p) {
  const r = a && !(a.beutelG > 0) && a.einheit !== 'Stk' ? packGilt(S, a, p) : null; if (!r) return null;
  const roh = packParse(S, a, p.pack), f = roh.kg > 0 ? r.kg / roh.kg : 1, jeStkG = num(a.stueckG), l = [];
  for (const x of r.teile) for (let i = 0; i < x.n; i++) l.push({ g: x.g || 0, stk: x.stk || 0, kg: (x.g ? x.g : x.stk * jeStkG) / 1000 * f });
  return l;
}
function packSchreiben(l) {
  const zus = [];
  for (const x of l) { const y = zus.find(q => q.g === x.g && q.stk === x.stk); if (y) y.n++; else zus.push({ n: 1, g: x.g, stk: x.stk }); }
  return zus.map(x => x.g ? `${x.n}x${x.g}g` : `${x.n}x${x.stk}Stk`).join('+');
}
// die letzten m Packungen abtrennen: { bleibt: {pack, menge, stk, n}, weg: {…} }
function packTeilen(S, a, p, m) {
  const l = packListe(S, a, p); if (!l) return null;
  m = Math.max(0, Math.min(l.length, Math.round(num(m))));
  const b = l.slice(0, l.length - m), w = l.slice(l.length - m), nurStk = l.every(x => x.stk);
  const teil = x => ({ pack: packSchreiben(x), menge: r3(x.reduce((s, y) => s + y.kg, 0)), stk: x.reduce((s, y) => s + y.stk, 0), n: x.length });
  const bleibt = teil(b), weg = teil(w);
  if (nurStk && b.length) bleibt.menge = r3(num(p.menge) - weg.menge); // Summe bleibt genau die gespeicherte Menge
  return { bleibt, weg, nurStk };
}
// Portionierung: [{art, anzahl, g, text, kg}]
function portionenOf(S, o) {
  const out = [];
  for (const a of S.artikel) {
    const p = o.pos && o.pos[a.name];
    if (!p) continue;
    const pk = a.beutelG > 0 || a.einheit === 'Stk' ? null : packGilt(S, a, p);
    if (pk) { out.push({ art: a.name, anzahl: pk.packungen, g: pk.teile.length === 1 && pk.teile[0].g ? pk.teile[0].g : null, text: pk.text, kg: pk.kg, pack: true, stk: pk.teile.every(x => x.stk) ? pk.stk : 0 }); continue; }
    if (a.beutelG > 0 && num(p.menge) > 0) {
      out.push({ art: a.name, anzahl: num(p.menge), g: a.beutelG, text: `${fmtNum(p.menge)} × ${fmtNum(a.beutelG)} g`, kg: r3(num(p.menge) * a.beutelG / 1000) });
    } else if (a.einheit !== 'Stk' && num(p.anzahl) > 0) {
      const g = num(p.g);
      const kgG = g > 0 ? g : posStueckG(S, a, p, o);
      out.push({ art: a.name, anzahl: num(p.anzahl), g: g || null, stk: !(g > 0) && !istWade(a, p) ? num(p.anzahl) : 0, text: g > 0 ? `${fmtNum(p.anzahl)} × ${fmtNum(g)} g` : istWade(a, p) ? `${fmtNum(p.anzahl)} ${num(p.anzahl) > 1 ? 'Waden' : 'Wade'} am Stück` : `${fmtNum(p.anzahl)} Stück`, kg: kgG > 0 ? r3(num(p.anzahl) * kgG / 1000) : 0 });
    }
  }
  return out;
}
const portionOf = (S, o, name) => portionenOf(S, o).find(p => p.art === name);
// Vakuum-Artikel – seit 1.8.1 Standard: vakuumiert, außer ausdrücklich abgewählt (vak: false)
const istVak = p => !!p && p.vak !== false;
// Standard-Haken „vakuumieren“ für neue Positionen (seit 3.7.15, Wunsch Nutzer 08.12.): Suppen- und Soßenknochen ohne Haken
const VAK_NEIN = ['Suppenknochen (SK)', 'Soßenknochen (FK)'];
const vakStandard = name => !VAK_NEIN.includes(name);
const vakArtikel = (S, o) => S.artikel.filter(a => { const p = o.pos && o.pos[a.name]; return istVak(p) && qty(S, o, a.name) > 0; }).map(a => a.name);
// Ausnahmen vom Standard „vakuumiert“ (seit 2.2 ersetzt das die Tüten-Zählung)
const nichtVak = (S, o) => S.artikel.filter(a => { const p = o.pos && o.pos[a.name]; return p && !istVak(p) && qty(S, o, a.name) > 0 && !istOrgan(a.name); }).map(a => a.name);
// ---------- Preislisten mit „gültig ab“ ----------
// settings.preislisten = [{ ab: 'JJJJ-MM-TT', preise: { Artikel: €/kg }, preisPaketKg, preisVakPaket }]
// Maßgeblich für eine Bestellung ist der Abholtermin ihres Tiers (die Kasse rechnet ab dem Stichtag mit den neuen Preisen).
// artikel.preis und settings.preisPaketKg/preisVakPaket zeigen immer die heute gültige Preisliste (preiseAbgleichen).
const preislisten = S => (Array.isArray(S.settings.preislisten) ? S.settings.preislisten.filter(p => p && /^\d{4}-\d{2}-\d{2}$/.test(p.ab)) : []).slice().sort((a, b) => a.ab.localeCompare(b.ab));
function preislisteAm(S, iso) {
  const l = preislisten(S);
  if (!l.length) return null;
  let r = l[0];
  for (const p of l) if (p.ab <= (iso || todayISO())) r = p;
  return r;
}
// Stichtag einer Bestellung: Abholtermin des Tiers; Warteliste/ohne Termin: Wunschtermin, sonst heute
function preisDatum(S, o) {
  const t = o && o.tier && o.tier !== 'Warteliste' ? tier(S, o.tier) : null;
  if (t && t.abhol) return t.abhol;
  const x = istTerminWarte(o) && S.termine ? terminById(S, o.termin) : null; // Abholtermin ohne Tier (seit 3.5)
  if (x) return x.datum;
  if (o && o.wunsch) return o.wunsch;
  return todayISO();
}
// Genusspaket einzeln gekauft (seit 3.0.7): was der Inhalt zu Einzelpreisen dieser Preisliste kosten würde – gesamt und je kg
function paketEinzelwert(S, pl) {
  let eur = 0;
  for (const p of paketListe(S)) { const a = art(S, p.art); if (a) eur += num(p.anzahl) * paketG(S, p) / 1000 * artPreis(S, a, pl); }
  const kg = paketGewicht(S);
  return { eur, kg, jeKg: kg > 0 ? eur / kg : 0 };
}
const artPreis = (S, a, pl) => pl && pl.preise && has(pl.preise[a.name]) ? num(pl.preise[a.name]) : num(a.preis);
const paketPreisKg = (S, pl) => pl && has(pl.preisPaketKg) ? num(pl.preisPaketKg) : num(S.settings.preisPaketKg);
const vakPreisPaket = (S, pl) => pl && has(pl.preisVakPaket) ? num(pl.preisVakPaket) : num(S.settings.preisVakPaket);
function preiseAbgleichen(S, heute = todayISO()) {
  const pl = preislisteAm(S, heute);
  if (!pl) return;
  for (const a of S.artikel) if (pl.preise && has(pl.preise[a.name])) a.preis = num(pl.preise[a.name]);
  if (has(pl.preisPaketKg)) S.settings.preisPaketKg = num(pl.preisPaketKg);
  if (has(pl.preisVakPaket)) S.settings.preisVakPaket = num(pl.preisVakPaket);
  S.settings.preiseAb = fmtDate(pl.ab);
  werteAuffrischen(S);
}
// 3.7.14: nach Änderungen an Preisen, Stückgewichten oder Genusspaket die automatischen Bestellwerte der noch nicht abgeholten
// Bestellungen neu rechnen (vorher zeigte z. B. das Abholfenster den alten Betrag)
function werteAuffrischen(S) {
  for (const o of S.bestellungen || []) if (o && o.endAuto && (o.status || 'offen') === 'offen' && !(tier(S, o.tier) || {}).archiv) wertAktualisieren(S, o); // seit 3.7.30: Wert gepackter Bestellungen bleibt
}
function preislisteAus(S, ab) { return { ab, preise: Object.fromEntries(S.artikel.map(a => [a.name, num(a.preis)])), preisPaketKg: num(S.settings.preisPaketKg), preisVakPaket: num(S.settings.preisVakPaket) }; }
// Abgeholte Bestellungen und Bestellungen archivierter Tiere behalten ihren Schätzpreis (o.preisFest) –
// spätere Preisänderungen verfälschen weder Archiv noch Statistik
// seit 3.7.30 (Stresstest 11.12.): zusammen mit dem Preis auch Bestelltext und Menge je Artikel festhalten (o.fest) – spätere Änderungen
// an Stückgewicht, Beutelgröße oder Tiergewicht ändern alte Bestellungen nicht mehr. o.fest gilt nur zusammen mit o.preisFest.
function preisFestsetzen(S, o) {
  delete o.preisFest; delete o.fest; o.preisFest = schaetzpreis(S, o);
  const kg = {}; for (const a of S.artikel) { const q = qty(S, o, a.name); if (q > 0) kg[a.name] = q; }
  const text = bestellText(S, Object.assign({}, o, { preisFest: null }));
  o.fest = { text, kg };
  return o.preisFest;
}
const ohneFest = o => o && o.fest ? Object.assign({}, o, { fest: null }) : o;
const preisBleibtFest = (S, o) => (o.status || 'offen') === 'abgeholt' || !!(tier(S, o.tier) || {}).archiv;
// Schätzpreis wie Spalte AC – mit der Preisliste, die am Abholtermin gilt
function schaetzpreis(S, o) {
  if (has(o.preisFest)) return num(o.preisFest);
  const pl = preislisteAm(S, preisDatum(S, o));
  let p = num(o.pakete) * paketGewicht(S) * paketPreisKg(S, pl) + num(o.pakVak) * vakPreisPaket(S, pl);
  // alle Preise in €/kg; Stück-Artikel (Nieren, Herz, Zunge, Bäckle, Ochsenschwanz): Anzahl × Stückgewicht × €/kg
  for (const a of S.artikel) p += kgVon(S, o, a) * artPreis(S, a, pl);
  return r2(p);
}
// Bestellwert aus den Gewichten beim Kommissionieren (seit 3.7.13, Entscheidung Nutzer 28.11.): keine Handeingabe mehr –
// je Artikel wird die bestellte Menge (einzeln + aus Paketen) mit dem Verhältnis gewogen/Soll der gewogenen Zeilen hochgerechnet,
// nicht gewogene Teile (Hack, Innereien nur abgehakt) zählen mit der bestellten Menge; Preise wie beim Schätzpreis.
// Richtwert für die Hofladen-Kasse (Waage nicht geeicht, exakte Preise macht die Kasse) und Grundlage für Umsatz/Statistik.
function gewogenerWert(S, o) {
  const komm = Object.values((o && o.komm) || {}).filter(e => e && e.art && num(e.kg) > 0);
  if (!komm.length && !(o && o.fehltBeimPacken)) return null;
  const pl = preislisteAm(S, preisDatum(S, o)), pkg = paketPreisKg(S, pl);
  let p = num(o.pakVak) * vakPreisPaket(S, pl);
  for (const a of S.artikel) {
    const E = kgVon(S, o, a), P = num(o.pakete) * paketKgArt(S, a.name), B = E + P;
    if (!(B > 0)) continue;
    const w = komm.filter(e => e.art === a.name);
    const sollKg = w.reduce((t, e) => t + (e.einheit === 'Stk' ? num(e.soll) * num(a.stueckG) / 1000 : num(e.soll)), 0);
    const istKg = w.reduce((t, e) => t + num(e.kg), 0);
    // 3.7.14: beim Packen fehlende Ware (o.fehltBeimPacken, kg je Artikel) zählt nicht mit – nur vom nicht gewogenen Rest abziehen
    const fk = Math.min(num(((o && o.fehltBeimPacken) || {})[a.name]), Math.max(0, B - (w.length ? Math.min(sollKg, B) : 0)));
    const f = w.length && sollKg > 0 ? Math.max(0, (B - Math.min(sollKg, B) - fk + istKg) / B) : Math.max(0, (B - fk) / B);
    p += f * (E * artPreis(S, a, pl) + P * pkg);
  }
  return r2(p);
}
// o.endbetrag = gewogener Wert (o.endAuto); ein alter, von Hand eingetragener Endbetrag (ohne endAuto) bleibt stehen
// 3.7.14: bei „abgeholt“ bleibt der Wert stehen (Preisänderungen danach ändern ihn nicht mehr) – außer neu = true (Gewogenes/Artikel geändert, gerade abgeholt)
function wertAktualisieren(S, o, neu) {
  if (!o || (has(o.endbetrag) && !o.endAuto)) return;
  if (!neu && (o.status || 'offen') !== 'offen' && has(o.endbetrag)) return; // seit 3.7.30 (Entscheidung Nutzer 11.12.): schon ab „gepackt“ fest
  const w = gewogenerWert(S, o);
  if (w === null) { o.endbetrag = null; delete o.endAuto; } else { o.endbetrag = w; o.endAuto = true; }
}
// Bestelltext wie Spalte AJ
function bestellText(S, o) {
  if (o.fest && has(o.fest.text) && has(o.preisFest)) return o.fest.text; // seit 3.7.30: abgeholt/Archiv = Text wie damals
  const t = [];
  if (num(o.pakete) > 0) t.push(`${fmtNum(o.pakete)}x Genusspaket${num(o.pakVak) > 0 ? ` (${fmtNum(o.pakVak)} vakuumiert)` : ''}`);
  for (const a of S.artikel) {
    const q = qty(S, o, a.name);
    if (q > 0) {
      const po = portionOf(S, o, a.name);
      const ochsTxt = a.name === OCHS ? (o.pos[a.name] && o.pos[a.name].amStueck && a.amStueck ? ' (ganz)' : ' (geschnitten)') : '';
      if (po && po.stk > 0) t.push(`${fmtNum(po.stk)} ${a.name}${po.pack ? ' (' + po.text + ')' : ''}`); // nach Stück bestellt: nur Stückzahl (seit 3.7.29 ohne kg, Wunsch Nutzer)
      else t.push(`${fmtNum(q, 3)} ${a.einheit === 'Stk' ? 'Stk' : 'kg'} ${a.name}${po ? ' (' + po.text + ')' : ''}${ochsTxt}`);
    }
  }
  const nv = nichtVak(S, o);
  if (nv.length) t.push(`nicht vakuumieren: ${nv.join(', ')}`);
  return t.join(', ');
}
// Gewicht einer Position in kg (Stück-Artikel über das geschätzte Stückgewicht)
const kgVon = (S, o, a) => a.einheit === 'Stk' ? qty(S, o, a.name) * num(a.stueckG) / 1000 : qty(S, o, a.name);
const einzelKg = (S, o) => S.artikel.reduce((t, a) => t + kgVon(S, o, a), 0);

// Prüfung im Formular (PortionsText / Stückgewicht fehlt)
function formFehler(S, o) {
  const f = [];
  // seit 3.4.1: keine negativen/ungültigen Zahlen (vorher wurden z. B. −2 Nieren gespeichert → negativer Schätzpreis, Tier hatte mehr frei)
  for (const [k, t] of [['pakete', 'Genusspakete'], ['pakVak', 'vakuumierte Pakete']]) { const v = o[k]; if (has(v) && (!isFinite(Number(String(v).replace(',', '.'))) || num(v) < 0 || num(v) !== Math.round(num(v)))) f.push(`${t}: bitte eine ganze Zahl ab 0 eintragen`); }
  for (const a of S.artikel) {
    const p = o.pos && o.pos[a.name]; if (!p) continue;
    for (const [k, t] of [['menge', 'Menge'], ['anzahl', 'Anzahl'], ['g', 'g je Stück']]) if (has(p[k]) && num(p[k]) < 0) f.push(`${a.name}: ${t} darf nicht negativ sein`);
    if ((a.einheit === 'Stk' || a.beutelG > 0) && has(p.menge) && num(p.menge) > 0 && num(p.menge) !== Math.round(num(p.menge))) f.push(`${a.name}: bitte ganze ${a.beutelG > 0 ? 'Beutel' : 'Stück'} eintragen`);
  }
  for (const a of S.artikel) {
    if (a.beutelG > 0 || a.einheit === 'Stk') continue;
    const p = o.pos && o.pos[a.name];
    if (!p) continue;
    const m = num(p.menge), an = num(p.anzahl), g = num(p.g);
    if (p.pack) { const r = packParse(S, a, p.pack); if (r && r.fehler) f.push(`${a.name} – Packungen: ${r.fehler} (Beispiele: 2x500+2x700, 1500+1700, 4+4 Stk)`);
      else if (r && r.gemischt) { const altO = o.nr ? S.bestellungen.find(x => x.nr === o.nr) : null, altP = altO && altO.pos && altO.pos[a.name]; if (!(altP && altP.pack === p.pack)) f.push(`${a.name} – Packungen: ${PACK_GEMISCHT}`); } }
    if (m > 0 && an > 0 && g > 0 && Math.abs(an * g / 1000 - m) > 0.01)
      f.push(`${a.name}: ${fmtNum(an)} × ${fmtNum(g)} g = ${fmtNum(an * g / 1000, 3)} kg, eingetragen sind aber ${fmtNum(m, 3)} kg`);
    if (istWade(a, p) && !(an > 0)) f.push(`${a.name} am Stück (Wade): bitte die Anzahl Waden eintragen`);
    if (ganzZeileMoeglich(o, a.name) && !(m > 0) && !(g > 0) && an > 0 && !ganzZeileSonder(o, a.name) && !(o.nr && (S.bestellungen.find(x => x.nr === o.nr) || { pos: {} }).pos[a.name] && num(S.bestellungen.find(x => x.nr === o.nr).pos[a.name].anzahl) === an))
      f.push(`${a.name}: ${fmtNum(an)} Stück – bitte g je Stück eintragen (Abschnitt) oder Haken „am Stück“ (ganzes Stück)`); // seit 3.7.28
    else if (!(m > 0) && !(g > 0) && an > 0 && !(posStueckG(S, a, p, o) > 0))
      f.push(`${a.name}: ${fmtNum(an)} Stück, aber kein Stückgewicht in der Preisliste – bitte g je Stück oder Menge in kg eintragen`);
  }
  // Sonderwünsche müssen durch die Bestellung gedeckt sein (die Menge gehört auch rechts in die Bestellung)
  const geprueft = new Set();
  for (const s of (o.sonder || [])) {
    if (!s || !s.art) continue;
    if (s.art === BRATEN && num(s.ganz) > 0 && !s.teil) f.push('Sonderwunsch Braten „ganzes Stück“: bitte das Teilstück wählen');
    const a = art(S, s.art);
    if (!a) { f.push(`Sonderwunsch: Artikel „${s.art}“ unbekannt`); continue; }
    if (geprueft.has(s.art)) continue;
    geprueft.add(s.art);
    const q = qty(S, o, s.art);
    const eh = a.beutelG > 0 ? 'kg' : a.einheit;
    if (!(q > 0)) { f.push(`Sonderwunsch ${s.art}: der Artikel ist in der Bestellung nicht eingetragen – bitte die Menge auch rechts bei „${s.art}“ eintragen`); continue; }
    // eingetragene Sonderwünsche + „am Stück“; ganze Stücke zählen mit ihrem Mindestgewicht
    const L = sonderOf(S, o).filter(x => x.art === s.art), mitGanz = L.some(x => x.ganz);
    const sum = L.reduce((t, x) => t + (x.ganz ? x.ganz * ((ganzStueckKg(S, o.tier, x.art, x.teil) || {}).min || 0) : num(x.menge)), 0);
    if (sum > q + (mitGanz ? 0.05 : 0.001)) {
      const amSt = o.pos && o.pos[s.art] && o.pos[s.art].amStueck && a.amStueck;
      f.push(`Sonderwunsch ${s.art}: ${fmtNum(sum, mitGanz ? 1 : 3)} ${eh} als Sonderfall${mitGanz ? ' (ganze Stücke mit Mindestgewicht)' : ''}, bestellt sind aber nur ${fmtNum(q, 3)} ${eh}` +
        (amSt ? ' („am Stück“ zählt schon die ganze Menge als Sonderfall)' : '') + (mitGanz ? ` – bitte rechts bei „${s.art}“ mindestens ${fmtNum(Math.ceil(sum * 10) / 10, 1)} kg eintragen` : ''));
    }
  }
  if (num(o.pakVak) > num(o.pakete)) f.push('Mehr vakuumierte Pakete als Genusspakete');
  // seit 3.6: keine leeren Bestellungen (z. B. nach „Auf verfügbare Menge kürzen“, wenn nichts mehr da ist)
  if (!(num(o.pakete) > 0) && !S.artikel.some(a => qty(S, o, a.name) > 0 || istWade(a, o.pos && o.pos[a.name]) && num(o.pos[a.name].anzahl) > 0)) f.push('Die Bestellung ist leer – bitte etwas eintragen, auf einen anderen Termin legen oder die Bestellung löschen');
  return f;
}

// Nach „Auf verfügbare Menge kürzen“ (seit 3.6): Sonderwünsche der gekürzten Artikel an die neue Menge anpassen – sonst
// lehnte das Formular die gekürzte Bestellung ab („ganzes Filet … mindestens 1,8 kg“). Ganze Stücke, die nicht mehr
// hineinpassen, fallen weg; Wünsche in kg werden auf die neue Menge begrenzt. Liefert Texte für die Meldung.
function sonderAnpassen(S, o, arts) {
  const txt = [];
  for (const art of arts) {
    const q = qty(S, o, art);
    const L = (o.sonder || []).filter(s => s && s.art === art);
    if (!L.length) continue;
    let rest = q;
    for (const s of L.filter(s => num(s.ganz) > 0)) {
      const g = ganzStueckKg(S, o.tier, s.art, s.art === BRATEN ? s.teil : '');
      const min = g ? num(s.ganz) * g.min : 0;
      if (rest + 0.05 >= min && min > 0) { rest -= min; continue; }
      o.sonder.splice(o.sonder.indexOf(s), 1); txt.push(`Sonderwunsch ${num(s.ganz) > 1 ? s.ganz + ' ganze Stücke' : 'ganzes Stück'} ${s.art === BRATEN && s.teil ? s.teil : s.art} entfernt (reicht nicht mehr)`);
    }
    for (const s of L.filter(s => !(num(s.ganz) > 0) && o.sonder.includes(s))) {
      const m = num(s.menge);
      if (m <= rest + 0.001) { rest -= m; continue; }
      if (rest > 0.05) { s.menge = r3(rest); txt.push(`Sonderwunsch ${s.art} auf ${fmtNum(rest, 2)} kg verkleinert`); rest = 0; }
      else { o.sonder.splice(o.sonder.indexOf(s), 1); txt.push(`Sonderwunsch ${s.art} entfernt`); }
    }
  }
  return txt;
}
// ---------- Bestellungen allgemein ----------
const sortNr = list => list.slice().sort((a, b) => a.nr - b.nr);
// Reihenfolge innerhalb eines Tiers: „rang“ = Zeitpunkt, zu dem die Bestellung diesem Tier zugeordnet wurde
// (neue Bestellung, Tier geändert, von der Warteliste geholt). Ohne rang gilt die Bestell-Nr.
const rangVon = o => has(o.rang) ? num(o.rang) : num(o.nr);
const ordersOfTier = (S, tierName) => S.bestellungen.filter(o => o.tier === tierName && o.name).sort((a, b) => rangVon(a) - rangVon(b) || a.nr - b.nr);
// seit 3.7.30 (Stresstest 11.12.): höchste je vergebene Nummer merken (S.letzteNr) – nach dem Löschen der neuesten Bestellung wurde ihre Nummer wieder vergeben
const nextNr = S => S.bestellungen.reduce((m, o) => Math.max(m, o.nr), num(S.letzteNr)) + 1;
const nrVergeben = S => { const n = nextNr(S); S.letzteNr = n; return n; };
const nextRang = S => S.bestellungen.reduce((m, o) => Math.max(m, rangVon(o)), 0) + 1;

// ---------- Bestellung teilen ----------
// Zeilen, die man verschieben kann: Pakete + jede Position mit Menge. „einheit“ = Eingabeeinheit beim Verschieben.
function teilZeilen(S, o) {
  // Genusspakete sind nicht teilbar und bleiben immer beim Tier (Vorrang) – sie werden nie verschoben.
  const z = [];
  for (const a of S.artikel) {
    const p = o.pos && o.pos[a.name];
    const q = qty(S, o, a.name);
    if (!p || !(q > 0)) continue;
    const eh = einheitForm(a);
    // eingetragene Sonderwünsche bleiben bei dieser Bestellung → diese Menge muss hier bleiben
    const res = (o.sonder || []).filter(s => s && s.art === a.name).reduce((t, s) => t + num(s.menge), 0);
    let r;
    const pl = eh === 'kg' ? packListe(S, a, p) : null;
    if (pl && pl.length) { // seit 3.7.30: mit Packungen bestellt → nur in ganzen Packungen teilen
      const x0 = pl[0], gleich = pl.every(x => x.g === x0.g && x.stk === x0.stk), nurStk = pl.every(x => x.stk);
      r = { key: a.name, text: a.name, bestellt: pl.length, einheit: gleich ? (x0.g ? `Pack. à ${fmtNum(x0.g)} g` : `Pack. à ${fmtNum(x0.stk)} Stk`) : 'Packungen', ganz: true, feld: 'pack',
        packText: nurStk ? `${fmtNum(pl.reduce((s, x) => s + x.stk, 0))} Stk` : packGilt(S, a, p).text };
      r.max = r.bestellt;
      if (res > 0) { let kg = q; r.max = 0; for (let i = pl.length - 1; i >= 0; i--) { kg -= pl[i].kg; if (kg + 1e-9 < res) break; r.max++; } }
    } else if (eh === 'kg' && num(p.anzahl) > 0 && !(num(p.menge) > 0)) {
      const g = num(p.g) > 0 ? num(p.g) : 0;
      const jeStk = q / num(p.anzahl);
      r = { key: a.name, text: a.name, bestellt: num(p.anzahl), einheit: g ? `× ${fmtNum(g)} g` : 'Stück', ganz: true, feld: 'anzahl' };
      r.max = res > 0 && jeStk > 0 ? Math.max(0, Math.floor((q - res) / jeStk + 1e-9)) : r.bestellt;
    } else {
      r = { key: a.name, text: a.name, bestellt: num(p.menge), einheit: eh, ganz: eh !== 'kg', feld: 'menge' };
      const resEh = eh === 'Btl' ? res * 1000 / a.beutelG : res;
      r.max = Math.max(0, r.bestellt - resEh);
      if (r.ganz) r.max = Math.floor(r.max + 1e-9); else r.max = Math.floor(r.max * 10 + 1e-9) / 10;
    }
    if (res > 0) r.sonderRest = `${fmtNum(res, 3)} ${a.einheit === 'Stk' ? 'Stk' : 'kg'} Sonderwunsch bleibt`;
    z.push(r);
  }
  return z;
}
// Fehlmenge je Artikel, die bei dieser Bestellung nicht mehr aus dem Tier kommt (in Eingabeeinheit der Zeile)
function teilFehlmengen(S, o) {
  if (istTerminWarte(o) && S.termine) return terminFehlmengen(S, o); // Termin ohne Tier (seit 3.5)
  const t0 = tier(S, o.tier);
  if (!t0) return {};
  // seit 3.3: gemeinsame Abholung = ein Topf – Fehlmenge wie im Mengencheck über alle Tiere des Topfs
  const t = t0.archiv ? t0 : (topfTier(S, t0.name) || t0);
  const bil = fleischBilanz(S, t, ordersOfTopf(S, t));
  return Object.assign({}, bil.fehlt[o.nr] || {}); // kg je Artikel, die bei dieser Bestellung fehlen
}
// in Eingabeeinheit umrechnen und sinnvoll runden
function teilRunden(zeile, wert) {
  const v = Math.max(0, Math.min(zeile.max !== undefined ? zeile.max : zeile.bestellt, num(wert)));
  return zeile.ganz ? Math.round(v) : Math.round(v * 10) / 10;
}
function teilVorschlag(S, o, prozent) {
  const z = teilZeilen(S, o), v = {};
  if (prozent === 'fehl') {
    const f = teilFehlmengen(S, o);
    for (const r of z) {
      if (!f[r.key]) { v[r.key] = 0; continue; }
      const q = qty(S, o, r.key);
      const anteil = q > 0 ? f[r.key] / q : 0;
      v[r.key] = r.ganz ? Math.min(r.max, Math.ceil(r.bestellt * anteil - 1e-9)) : Math.min(r.max, Math.ceil(r.bestellt * anteil * 10 - 1e-9) / 10);
    }
  } else for (const r of z) v[r.key] = teilRunden(r, r.bestellt * prozent / 100);
  return v;
}
// Bleibt nach dem Teilen noch etwas in der Bestellung? (seit 3.6 – sonst blieb eine leere Bestellung am vollen Termin)
function teilBleibtEtwas(S, o, mengen) {
  if (num(o.pakete) > 0) return true;
  for (const r of teilZeilen(S, o)) if (r.bestellt - teilRunden(r, (mengen || {})[r.key]) > 1e-9) return true;
  return false;
}
// führt die Teilung aus: verschiebt die angegebenen Mengen in eine neue Bestellung für „ziel“
// Bliebe nichts übrig, wird nicht geteilt (null) – dann die ganze Bestellung verschieben
function bestellungTeilen(S, o, mengen, ziel) {
  if (!teilBleibtEtwas(S, o, mengen)) return null;
  const z = teilZeilen(S, o);
  const wurzel = o.teilVon || o.nr; // Rest bekommt die Nummer mit Zusatz: 112-2, 112-3 … (seit 3.5, Wunsch Nutzer)
  const neu = { nr: nrVergeben(S), teilVon: wurzel, teilNr: naechsteTeilNr(S, wurzel), rang: nextRang(S), eingang: o.eingang, tier: ziel, name: o.name, frueher: !!o.frueher, wunsch: '', tel: o.tel, mail: o.mail, weg: o.weg, notiz: '', packNotiz: [o.packNotiz || '', `Teil von Nr. ${nrText(o)}`].filter(Boolean).join('\n'), pakete: 0, pakVak: 0, tuetenManuell: null, pos: {}, sonder: [], endbetrag: null, status: 'offen' };
  let bewegt = 0;
  for (const r of z) {
    const m = teilRunden(r, mengen[r.key]);
    if (!(m > 0)) continue;
    bewegt++;
    if (r.key === '__pakete') {
      neu.pakete = m;
      const bleibt = num(o.pakete) - m;
      neu.pakVak = Math.max(0, num(o.pakVak) - bleibt);
      o.pakVak = Math.min(num(o.pakVak), bleibt);
      o.pakete = bleibt;
      continue;
    }
    const p = o.pos[r.key];
    const np = neu.pos[r.key] = { menge: null, anzahl: null, g: p.g || null, amStueck: !!p.amStueck, vak: istVak(p) };
    if (r.feld === 'pack') { // seit 3.7.30: ganze Packungen wandern, Packungs-Angabe und Menge stimmen in beiden Bestellungen
      const t = packTeilen(S, art(S, r.key), p, m);
      np.menge = t.weg.menge; np.pack = t.weg.pack;
      if (t.bleibt.n > 0) { p.menge = t.bleibt.menge; p.pack = t.bleibt.pack; } else delete o.pos[r.key];
    } else if (r.feld === 'anzahl') { np.anzahl = m; p.anzahl = r3(num(p.anzahl) - m); if (!(p.anzahl > 0)) delete o.pos[r.key]; }
    else { np.menge = m; p.menge = r3(num(p.menge) - m); if (!(p.menge > 0)) delete o.pos[r.key]; }
  }
  if (!bewegt) return null;
  // Ziel Abholtermin ohne Tier (seit 3.5): „termin:<id>“
  if (String(ziel).startsWith('termin:')) { neu.tier = 'Warteliste'; neu.termin = String(ziel).slice(7); const x = S.termine && terminById(S, neu.termin); ziel = x ? 'Termin ' + fmtDate(x.datum) : 'Warteliste'; if (!x) delete neu.termin; }
  o.packNotiz = ((o.packNotiz ? o.packNotiz + '\n' : '') + `Teil verschoben → Nr. ${nrText(neu)} (${ziel})`).trim(); // seit 3.7.16 nur noch ein Notizfeld
  S.bestellungen.push(neu);
  return neu;
}

// ---------- Tiere ----------
const tier = (S, name) => S.tiere.find(t => sameText(t.name, name));
function sgRechnung(S, t) {
  if (num(t.sg) > 0) return num(t.sg);
  return t.typ === 'Bulle' ? num(S.settings.sgBulle) : num(S.settings.sgRind);
}
const yieldArt = (S, t, name) => { if (t && t.glieder) return t.glieder.reduce((s, n) => s + yieldArt(S, tier(S, n), name), 0); const a = art(S, name); return t && a ? sgRechnung(S, t) * anteilVon(S, a, t.typ) : 0; };
// ---------- Topf (seit 3.0): Tiere mit demselben Abholtag laufen als EIN Topf ----------
// Mengencheck über die Summe der Tiere, gemeinsame Kisten (auch gleiche Artikel zusammen), eine Reihenfolge über alle Bestellungen.
// Die Bestellung behält ihr Tier (o.tier) – angezeigt wird „Hanni + Hias“. Archiv/Ausbeute bleiben je Tier.
const TOPF_SEP = ' + ';
function topfAus(S, namen) {
  const gl = namen.map(n => tier(S, n)).filter(Boolean);
  if (gl.length < 2) return gl[0] || null;
  return { name: gl.map(t => t.name).join(TOPF_SEP), glieder: gl.map(t => t.name), topf: true, typ: gl[0].typ, abhol: gl[0].abhol, schlacht: gl[0].schlacht,
    sg: gl.reduce((s, t) => s + sgRechnung(S, t), 0) };
}
function topfTier(S, name) { const t = tier(S, name); if (!t || t.archiv) return t || null; return topfAus(S, abholGruppe(S, t.name)); }
const topfN = t => t && t.glieder ? t.glieder.length : 1;
const ordersOfTopf = (S, t) => !t ? [] : !t.glieder ? ordersOfTier(S, t.name)
  : S.bestellungen.filter(o => o.name && t.glieder.includes(o.tier)).sort((a, b) => rangVon(a) - rangVon(b) || a.nr - b.nr);
// Anzeige des Tiers einer Bestellung: bei gemeinsamer Abholung „Hanni + Hias“
const tierAnzeige = (S, name) => { const t = name && name !== 'Warteliste' ? topfTier(S, name) : null; return t ? t.name : name || ''; };
const keyNamen = k => String((k && k.tier) || '').split(TOPF_SEP);
function tierInfo(S, t) {
  const fest = t.archiv && t.archivStand ? t.archivStand : null; // Archiv ist Archiv: Werte vom Zeitpunkt des Archivierens
  const sg = fest ? num(fest.sg) : sgRechnung(S, t);
  const paketKg = fest ? num(fest.paketKg) : paketGewicht(S);
  const ords = t.glieder ? ordersOfTopf(S, t) : ordersOfTier(S, t.name);
  const pak = ords.reduce((s, o) => s + num(o.pakete), 0);
  const checks = t.glieder ? mengencheckT(S, t) : mengencheckTier(S, t.name);
  const reichtNicht = ords.filter(o => (checks[o.nr] || '').startsWith('reicht') && !o.ueberbelegt).length;
  const ueberbelegt = ords.filter(o => (checks[o.nr] || '').startsWith('reicht') && o.ueberbelegt).length;
  const maxPak = fest ? num(fest.maxPak) : maxPakete(S, t);
  return { sg, paketKg, pakete: pak, maxPak, frei: maxPak - pak, anzahl: ords.length, reichtNicht, ueberbelegt };
}
// Wie viele Genusspakete gibt das Tier her? (kleinster Wert über alle Paket-Teilstücke; Hack inkl. Gulasch;
// zusätzlich begrenzt durch „max. Genusspakete je Tier“)
function maxPakete(S, t) {
  let m = (num(S.settings.nenner) > 0 ? num(S.settings.nenner) : 16) * topfN(t);
  for (const a of ausbeuteArtikel(S)) {
    const pk = paketKgArt(S, a.name);
    if (!(pk > 0)) continue;
    const y = yieldArt(S, t, a.name) + (a.name === HACK ? yieldArt(S, t, GULASCH) : 0);
    m = Math.min(m, Math.floor(y / pk + 1e-9));
  }
  return Math.max(0, m);
}
// Fleischbilanz und Zuteilung eines Tiers.
// 1) Genusspakete haben Vorrang: ihre feste Zusammensetzung wird zuerst reserviert.
// 2) Danach bekommen die Einzelartikel ihre Mengen in der Reihenfolge, in der die Bestellungen dem Tier
//    zugeordnet wurden (ordersOfTier).
// 3) Hackfleisch ist „dehnbar“: nicht bestelltes Gulasch (Kamm/Hals) geht ins Hack; reicht das nicht,
//    werden Schulterstücke (Bug) aufgelöst. Braten kommt zuerst aus der Keule, dann aus dem Bug.
function fleischBilanz(S, t, ords) {
  const pak = ords.reduce((s, o) => s + num(o.pakete), 0);
  const calc = name => {
    const einzeln = ords.reduce((s, o) => s + qty(S, o, name), 0);
    const separat = ords.reduce((s, o) => s + specSum(S, o, name), 0);
    const ausPak = pak * paketKgArt(S, name);
    return { einzeln, separat, ausPak, bestellt: einzeln + ausPak, ausbeute: yieldArt(S, t, name) };
  };
  const hack = calc(HACK), gul = calc(GULASCH), braten = calc(BRATEN), sied = calc(SIED);
  // Hack-Sorten: fettig/mager kommt nicht (ganz) aus dem Hack-Material
  const sorten = ords.reduce((a, o) => { const h = hackSorten(S, o); a.sied += h.sied; a.mager += h.mager; return a; }, { sied: 0, mager: 0 });
  hack.einzeln -= sorten.sied + sorten.mager; hack.separat -= sorten.sied + sorten.mager; hack.bestellt -= sorten.sied + sorten.mager;
  // Gulasch bleibt grundsätzlich Gulasch. Nur wenn KEIN Gulasch einzeln bestellt ist und das Hack nicht reicht,
  // geht Gulasch (Kamm/Hals) ins Hack – so viel wie fehlt; der Paket-Anteil bleibt Gulasch.
  const hackMehr = Math.max(0, hack.bestellt - hack.ausbeute);
  gul.insHack = gul.einzeln <= 0.001 && hackMehr > 0.001 ? Math.min(hackMehr, Math.max(0, gul.ausbeute - gul.ausPak)) : 0;
  gul.vorgabe = Math.max(0, r1(gul.ausbeute - gul.insHack - gul.separat));
  const bugAnteil = bugAnteilVon(S, t.typ);
  braten.bugKg = braten.ausbeute * bugAnteil;
  hack.ausbeuteMitGulasch = hack.ausbeute + gul.insHack;
  // dritte Hack-Reserve (seit 3.5): Siedfleisch – höchstens siedHackAnteil der Ausbeute und nur, was nicht bestellt ist
  sied.reserve = Math.max(0, Math.min(sied.ausbeute * siedHackAnteil(S), sied.ausbeute - sied.bestellt - sorten.sied));
  let siedFrei = sied.reserve, siedInsHack = 0;
  // Gulasch-Reserve (seit 3.7.11): angehakte Bratenstücke – nur Braten, der nicht bestellt ist
  const gulKeuleKg = braten.ausbeute * gulAnteilVon(S, t.typ, false), gulBugKg = braten.ausbeute * gulAnteilVon(S, t.typ, true);
  gul.reserve = Math.max(0, Math.min(gulKeuleKg + gulBugKg, braten.ausbeute - braten.bestellt));
  let gulFrei = gul.reserve, gulKeuleFrei = gulKeuleKg, gulBugFrei = gulBugKg, gulAusKeule = 0, gulAusBug = 0;
  // Unterschale-Reserve für Rouladen (seit 3.7.18): Gewicht der Unterschale ohne Sonderwünsche aus der Unterschale; Gulasch und Rouladen
  // teilen sich den nicht bestellten Braten (bratenFrei), damit nichts doppelt vergeben wird
  let bratenFrei = Math.max(0, braten.ausbeute - braten.bestellt), usFrei = 0, roulAusUs = 0;
  const usX = bratenTeile(S).find(x => sameText(x.name, US_TEIL) && !x.bug), gBrT = bratenTeileKg(S, t.typ);
  if (usRouladen(S, t) && usX && gBrT > 0 && art(S, ROUL)) {
    const usSonder = ords.reduce((s0, o) => s0 + sonderMetzger(S, o).filter(s => s.art === BRATEN && s.teil && sameText(s.teil, US_TEIL)).reduce((a, s) => a + num(s.menge), 0), 0);
    usFrei = Math.max(0, Math.min(braten.ausbeute * num(usX.stueck) * teilKg(usX, t.typ, S) / gBrT - usSonder, bratenFrei));
  }
  // Töpfe nach Abzug der Paket-Anteile
  const topf = {};
  for (const a of ausbeuteArtikel(S)) topf[a.name] = yieldArt(S, t, a.name) - pak * paketKgArt(S, a.name);
  // Paket-Anteil kommt anteilig aus Keule und Bug
  let bug = topf[BRATEN] === undefined || !(braten.ausbeute > 0) ? 0 : braten.bugKg * Math.max(0, topf[BRATEN]) / braten.ausbeute;
  let keule = Math.max(0, topf[BRATEN] || 0) - bug;
  let hackTopf = (topf[HACK] || 0) + gul.insHack;
  if (topf[GULASCH] !== undefined) topf[GULASCH] -= gul.insHack;
  let bugInsHack = 0, bugFuerBraten = 0, bugMager = 0, beinFuerWade = 0;
  const fehlt = {}, pakUeber = {};
  // reicht ein Teilstück nicht einmal für alle Pakete: die zuletzt zugeordneten Paket-Bestellungen markieren
  const pakFehlt = {};
  for (const a of ausbeuteArtikel(S)) {
    const pk = paketKgArt(S, a.name); if (!(pk > 0)) continue;
    const y = yieldArt(S, t, a.name) + (a.name === HACK ? yieldArt(S, t, GULASCH) + braten.bugKg + sied.reserve : 0) + (a.name === ROUL ? usFrei : 0);
    let c = 0;
    for (const o of ords) { c += num(o.pakete) * pk; if (num(o.pakete) > 0 && c > y + 0.001) (pakFehlt[o.nr] = pakFehlt[o.nr] || []).push(a.name); }
  }
  for (const k of Object.keys(topf)) topf[k] = Math.max(0, topf[k]);
  // Sonderwünsche, die der Metzger separat vorbereitet (ganze Stücke, kg aus einem Teilstück, am Stück …), liegen zuerst
  // beim Sonderfall – genau wie im Kistenplan (seit 3.6, vorher fehlte die Ware dann einer „ok“-Bestellung, wenn eine überbelegte
  // Bestellung mit ganzem Filet weiter hinten stand). Ganze Stücke zählen mit dem ganzen (geschätzten) Stück.
  // Hack hat eigene Regeln (fettig/mager), Braten aus dem Bug läuft wie bisher über den Bug.
  const resv = {};
  const nTp = topfN(t), gBr = bratenTeileKg(S, t.typ) * nTp, fBr = gBr > 0 ? yieldArt(S, t, BRATEN) / gBr : 1;
  // ganzes Stück: Gewicht wie im Kistenplan (Durchschnitt über alle Tiere des Topfs), sonst die Schätzung der Bestellung
  const stueckKg = s => { if (s.art === BRATEN) { const x = bratenTeile(S).find(x => x.name === s.teil); return x ? teilKg(x, t.typ, S) * fBr : 0; } const a = art(S, s.art), n = a ? num(a.ganzeStuecke) * nTp : 0; return n > 0 ? yieldArt(S, t, s.art) / n : 0; };
  for (const o of ords) for (const s of sonderMetzger(S, o)) {
    const name = s.art, want = s.ganz && stueckKg(s) > 0 ? s.ganz * stueckKg(s) : num(s.menge);
    if (name === HACK || topf[name] === undefined || !(want > 0)) continue;
    if (name === BRATEN && s.teil && (bratenTeile(S).find(x => x.name === s.teil) || {}).bug) continue;
    if (name === BRATEN && s.teil && sameText(s.teil, WADE_TEIL)) continue; // Wade: aus den Beinscheiben (unten)
    let got;
    if (name === BRATEN) { const a = Math.min(want, Math.max(0, keule)); keule -= a; const b = Math.min(want - a, Math.max(0, bug)); bug -= b; bugFuerBraten += b; got = a + b; }
    else { got = Math.min(want, Math.max(0, topf[name])); topf[name] -= got; }
    const r = resv[o.nr + '|' + name] = resv[o.nr + '|' + name] || { want: 0, got: 0 }; r.want += want; r.got += got;
  }
  let pakCum = 0, wadeSumme = 0;
  const nen = (num(S.settings.nenner) > 0 ? num(S.settings.nenner) : 16) * topfN(t);
  for (const o of ords) {
    const f = {};
    pakCum += num(o.pakete);
    if (num(o.pakete) > 0 && pakCum > nen + 1e-9) pakUeber[o.nr] = ['mehr als ' + nen];
    if (pakFehlt[o.nr]) pakUeber[o.nr] = (pakUeber[o.nr] || []).concat(pakFehlt[o.nr]);
    // mageres Hack: reines Bugstück – kommt zuerst aus dem Bug
    const hs = hackSorten(S, o);
    if (hs.mager > 0) { const b = Math.min(hs.mager, Math.max(0, bug)); bug -= b; bugMager += b; if (hs.mager - b > 0.001) f[HACK] = (f[HACK] || 0) + hs.mager - b; }
    // Braten ausdrücklich aus dem Bug (Teilstück-Wunsch): kommt aus dem Bug, nicht aus der Keule
    let bratenBug = 0;
    const bw = Math.min(bugWunsch(S, o), qty(S, o, BRATEN));
    if (bw > 0) { bratenBug = Math.min(bw, Math.max(0, bug)); bug -= bratenBug; bugFuerBraten += bratenBug; }
    // Braten aus der Wade: eigenes Stück, nicht aus der Keule
    let bratenWade = 0;
    const ww = Math.min(wadeWunsch(S, o), Math.max(0, qty(S, o, BRATEN) - bratenBug));
    if (ww > 0) { bratenWade = ww; wadeSumme += ww; } // seit 3.7.30: Wade zählt weder zu den Beinscheiben noch zur Braten-Ausbeute (Grenze: Anzahl je Tier, ganzWunschFehlt)
    for (const name of Object.keys(topf)) {
      let q = qty(S, o, name) + (name === HACK ? -(hs.sied + hs.mager) : name === SIED ? hs.sied : 0);
      if (!(q > 0)) continue;
      const rv = resv[o.nr + '|' + name];
      if (rv) { const teil = Math.min(q, rv.want), fe = Math.max(0, Math.min(teil, rv.want - rv.got)); if (fe > 0.001) f[name] = (f[name] || 0) + fe; q -= teil; if (!(q > 0.001)) continue; }
      if (name === HACK) {
        const a = Math.min(q, Math.max(0, hackTopf)); hackTopf -= a; q -= a;
        const b = Math.min(q, Math.max(0, bug)); bug -= b; bugInsHack += b; q -= b;
        const c = Math.min(q, Math.max(0, siedFrei)); siedFrei -= c; siedInsHack += c; q -= c; // zuletzt Siedfleisch (max. ein Drittel)
      } else if (name === BRATEN) {
        q -= bratenBug + Math.min(ww, q - bratenBug); // Wade oben schon zugeteilt (Fehlmenge dort vermerkt)
        const a = Math.min(q, Math.max(0, keule)); keule -= a; q -= a;
        const b = Math.min(q, Math.max(0, bug)); bug -= b; bugFuerBraten += b; q -= b;
      } else {
        const a = Math.min(q, Math.max(0, topf[name])); topf[name] -= a; q -= a;
        if (name === GULASCH && q > 0.001 && gulFrei > 0.001) { // reicht Gulasch nicht: angehakte Bratenstücke (seit 3.7.11)
          const b = Math.min(q, gulFrei, gulKeuleFrei, bratenFrei, Math.max(0, keule)); keule -= b; gulKeuleFrei -= b; gulFrei -= b; bratenFrei -= b; gulAusKeule += b; q -= b;
          const c = Math.min(q, gulFrei, gulBugFrei, bratenFrei, Math.max(0, bug)); bug -= c; gulBugFrei -= c; gulFrei -= c; bratenFrei -= c; gulAusBug += c; q -= c;
        }
        if (name === ROUL && q > 0.001 && usFrei > 0.001) { // reichen die Rouladen nicht: Unterschale (seit 3.7.18, Haken im Metzgerauftrag)
          const b = Math.min(q, usFrei, bratenFrei, Math.max(0, keule)); keule -= b; usFrei -= b; bratenFrei -= b; roulAusUs += b; q -= b;
        }
      }
      if (q > 0.001) f[name] = (f[name] || 0) + q;
    }
    fehlt[o.nr] = f;
  }
  hack.ausBug = bugInsHack;
  braten.ausWade = beinFuerWade; // kg Beinscheiben-Ausbeute, die für Wadenbraten ausgebeint wird (seit 3.7.11)
  gul.ausBraten = gulAusKeule + gulAusBug; gul.ausBug = gulAusBug; // Braten, der zu Gulasch wird (seit 3.7.11)
  braten.zuRouladen = roulAusUs; // Unterschale, die zu Rouladen wird (seit 3.7.18)
  hack.ueberAusbeute = bugInsHack > 0.001;
  braten.bugFuerBraten = bugFuerBraten;
  braten.bugMager = bugMager; // Bug für mageres Hack (Sonderfall)
  hack.fettSied = sorten.sied; // Siedfleisch für fettiges Hack (Sonderfall)
  hack.ausSied = siedInsHack; // Siedfleisch als Hack-Reserve (seit 3.5)
  hack.siedReserve = sied.reserve;
  // Obergrenzen (für die Anzeige in der Mengenprüfung)
  const kap = {};
  // 3.7.13: Bug, der zu Gulasch wird, steht dem Hack nicht mehr zur Verfügung; Gulasch zählt nur den Braten, der wirklich zu Gulasch wird
  // (vorher die ganze Reserve, obwohl der Braten unverändert blieb – Mengenprüfung zählte dasselbe Fleisch doppelt)
  kap[HACK] = hack.ausbeuteMitGulasch + braten.bugKg - bugFuerBraten - bugMager - gulAusBug + sied.reserve;
  kap[BRATEN] = braten.ausbeute - bugInsHack - gul.ausBraten - roulAusUs + wadeSumme; // Waden kommen zur Braten-Ausbeute dazu (seit 3.7.30)
  braten.wade = wadeSumme;
  if (roulAusUs > 0.001) kap[ROUL] = yieldArt(S, t, ROUL) + roulAusUs;
  if (beinFuerWade > 0.001) kap[BEIN] = yieldArt(S, t, BEIN) - beinFuerWade;
  if (gul.ausBraten > 0.001) kap[GULASCH] = gul.ausbeute - gul.insHack + gul.ausBraten;
  if (siedInsHack > 0.001) kap[SIED] = sied.ausbeute - siedInsHack;
  return { hack, gul, braten, kap, fehlt, pakUeber };
}
// Archiv ist Archiv: beim Archivieren Mengencheck, Pakete und Plan-Ausbeute festhalten – danach wird nichts mehr nachgerechnet
// (sonst würden alte Bestellungen mit der späteren Ausbeute-Statistik nachträglich „reicht nicht“ zeigen)
function archivStandFesthalten(S, t) {
  const a0 = t.archiv, s0 = t.archivStand;
  t.archiv = null; t.archivStand = null;
  try {
    for (const o of ordersOfTier(S, t.name)) if (!has(o.preisFest)) preisFestsetzen(S, o);
    t.archivStand = { checks: mengencheckTier(S, t.name), maxPak: maxPakete(S, t), paketKg: r2(paketGewicht(S)), sg: sgRechnung(S, t),
      plan: Object.fromEntries(ausbeuteArtikel(S).map(a => [a.name, r2(yieldArt(S, t, a.name))])) };
  } catch (e) { t.archivStand = s0 || null; }
  t.archiv = a0;
  return t.archivStand;
}
const kapazitaet = (S, t, bil, name) => bil.kap[name] !== undefined ? bil.kap[name] : yieldArt(S, t, name);

// Mengencheck aller Bestellungen eines Tiers: {nr: text}
function mengencheckTier(S, tierName) {
  const t = tier(S, tierName);
  const out = {};
  if (!t) return out;
  if (t.archiv && t.archivStand && t.archivStand.checks) { for (const o of ordersOfTier(S, t.name)) out[o.nr] = t.archivStand.checks[o.nr] || 'ok'; return out; }
  return mengencheckT(S, topfTier(S, t.name) || t);
}
// Mengencheck eines Tiers oder Topfs (t real oder virtuell)
function mengencheckT(S, t) {
  const out = {};
  const ords = ordersOfTopf(S, t);
  const bil = fleischBilanz(S, t, ords), gw = ganzWunschFehlt(S, t, ords);
  const maxW = wadenJeTier(S) * topfN(t);
  let waden = 0;
  for (const o of ords) {
    const f = Object.keys(bil.fehlt[o.nr] || {});
    if (gw[o.nr]) f.push(...gw[o.nr]);
    const pw = o.pos && o.pos[BEIN], w = istWade(art(S, BEIN), pw) ? num(pw.anzahl) : 0;
    waden += w;
    if (w > 0 && waden > maxW) f.push(`Wade am Stück (max. ${maxW}${t.glieder ? ' bei ' + t.name : ' je Tier'})`);
    if (bil.pakUeber[o.nr]) f.unshift('Genusspakete (' + bil.pakUeber[o.nr].join(', ') + ')');
    const fk = bil.fehlt[o.nr] || {};
    out[o.nr] = f.length ? 'reicht nicht: ' + f.map(n => fk[n] > 0 ? `${n} −${fehlTextO(S, o, n, fk[n])}` : n).join(', ') : 'ok';
  }
  return out;
}
// Fehlmenge als Text: unter 1 kg auf 0,05 kg genau, sonst 0,1 kg
const fehlKgText = kg => fmtNum(kg < 1 ? Math.max(0.05, Math.round(kg * 20) / 20) : Math.round(kg * 10) / 10, 2) + ' kg';
// seit 3.7.29 (Wunsch Nutzer 11.12.): in Stück bestellt → nur Stück zeigen, nach kg bestellt → nur kg. Stückzahl, wenn in Stück bestellt (sonst 0)
const stkBestellt = (S, o, name) => { const a = art(S, name); if (!a || !o.pos || !o.pos[name]) return 0; if (a.einheit === 'Stk') return num(o.pos[name].menge); const po = portionOf(S, o, name); return po && po.stk > 0 ? po.stk : 0; };
// Fehlmenge einer Bestellung: in Stück bestellt → „2 Stk“, sonst kg
const fehlTextO = (S, o, name, kg) => { const n = stkBestellt(S, o, name), q = qty(S, o, name); return n > 0 && q > 0 ? `${fmtNum(Math.min(n, Math.max(1, Math.ceil(kg / (q / n) - 0.01))))} Stk` : fehlKgText(kg); };
// Fehlmengen einer Bestellung im Detail – auch für das offene Formular (o = Formular-Kopie, ersetzt die gespeicherte Fassung).
// Je Artikel: bestellt / verfügbar / fehlt in kg, dazu Stück bzw. Beutel und der Wert, auf den man kürzen könnte.
function fehlDetail(S, o) {
  const t0 = o && o.tier && o.tier !== 'Warteliste' ? tier(S, o.tier) : null;
  if (!t0 || t0.archiv) return null;
  const t = topfTier(S, t0.name) || t0, gl = t.glieder || [t0.name];
  const key = o.nr || -1;
  const kopie = Object.assign({}, o, { nr: key, tier: t0.name });
  const alt = o.nr ? S.bestellungen.find(x => x.nr === o.nr) : null;
  kopie.rang = alt && gl.some(n => sameText(alt.tier, n)) ? rangVon(alt) : 1e12; // neu oder Tier/Topf gewechselt → hinten anstellen
  const ords = S.bestellungen.filter(x => x.name && gl.some(n => sameText(x.tier, n)) && x.nr !== o.nr).concat([kopie])
    .sort((a, b) => rangVon(a) - rangVon(b) || a.nr - b.nr);
  const bil = fleischBilanz(S, t, ords);
  const f = bil.fehlt[key] || {};
  const zeilen = [];
  for (const r of teilZeilen(S, kopie)) {
    const fe0 = f[r.key];
    if (!(fe0 > 0.001)) continue;
    const a = art(S, r.key), p = kopie.pos[r.key];
    const q = qty(S, kopie, r.key), fe = Math.min(q, fe0), v = Math.max(0, q - fe);
    const z = { art: r.key, bestelltKg: q, fehltKg: fe, verfuegbarKg: v, feld: r.feld };
    if (r.feld === 'pack') { // seit 3.7.30: so viele ganze Packungen, wie noch reichen
      const pl = packListe(S, a, p); let kg = 0, k = 0;
      while (k < pl.length && kg + pl[k].kg <= v + 1e-9) { kg += pl[k].kg; k++; }
      z.packBestellt = pl.length; z.packVerf = k; z.neu = k;
      if (pl.every(x => x.stk)) { z.stkBestellt = pl.reduce((s, x) => s + x.stk, 0); z.stkVerf = pl.slice(0, k).reduce((s, x) => s + x.stk, 0); z.stkText = 'Stück'; }
    } else if (r.feld === 'anzahl') {
      const je = q / num(p.anzahl);
      z.stkBestellt = num(p.anzahl); z.stkVerf = je > 0 ? Math.floor(v / je + 1e-9) : 0; z.neu = z.stkVerf;
      z.stkText = num(p.g) > 0 ? `× ${fmtNum(p.g)} g` : 'Stück';
    } else if (num(a.beutelG) > 0) {
      const je = a.beutelG / 1000;
      z.btlBestellt = num(p.menge); z.btlVerf = Math.floor(v / je + 1e-9); z.neu = z.btlVerf;
    } else z.neu = Math.floor(v * 10 + 1e-9) / 10;
    zeilen.push(z);
  }
  const sonst = [];
  // Fehlmengen ohne eigene Zeile (z. B. Siedfleisch für fettiges Hack)
  for (const [k, fe] of Object.entries(f)) if (fe > 0.001 && !zeilen.some(z => z.art === k)) sonst.push(`${k} −${fmtNum(fe, 1)} kg${k === SIED ? ' (für fettiges Hack)' : ''}`);
  if (bil.pakUeber[key]) sonst.push('Genusspakete (' + bil.pakUeber[key].join(', ') + ')');
  sonst.push(...(ganzWunschFehlt(S, t, ords)[key] || []));
  const maxW = wadenJeTier(S) * topfN(t);
  let waden = 0;
  for (const x of ords) {
    const pw = x.pos && x.pos[BEIN], w = istWade(art(S, BEIN), pw) ? num(pw.anzahl) : 0;
    waden += w;
    if (x === kopie && w > 0 && waden > maxW) sonst.push(`Wade am Stück (max. ${maxW}${t.glieder ? ' bei ' + t.name : ' je Tier'}, davor schon ${waden - w})`);
  }
  return { tier: t.name, zeilen, sonst, ok: !zeilen.length && !sonst.length };
}
function mengencheck(S, o) {
  if (!o.name || !o.tier) return '';
  if (istTerminWarte(o)) { const x = terminById(S, o.termin); return x ? `Abholtermin ${fmtDate(x.datum)} – noch kein Tier` : 'Warteliste – noch kein Tier'; }
  if (o.tier === 'Warteliste') return 'Warteliste – noch kein Tier';
  if (!tier(S, o.tier)) return 'Tier unbekannt';
  return mengencheckTier(S, o.tier)[o.nr] || '';
}
// TierVorschlag: Wunschtermin leer = frühestes Tier ab heute, gesetzt = letztes Tier mit Abholung vor/an dem Wunschtermin.
// Bevorzugt wird ein Tier, bei dem die GANZE Bestellung „ok“ ist; passt keins, das erste mit genug freien Paketen.
function tierVorschlag(S, wunschISO, pakete, ohneNr, best0) {
  const heute = todayISO();
  const pk = num(pakete);
  const nen = num(S.settings.nenner) || 16;
  const kand = S.tiere.filter(t => {
    if (t.archiv) return false;
    if (!t.abhol || t.abhol < heute) return false;
    if (kistenRows(S, t.name).length) return false; // Kistenplan fertig → nur noch von Hand (seit 3.4.1, Entscheidung Nutzer)
    if (wunschISO && t.abhol > wunschISO) return false;
    // wie beim Neu-Verteilen: höchstens … Tage vor dem Wunschtermin, sonst Warteliste
    if (wunschISO && tageZwischen(t.abhol, wunschISO) > (has(S.settings.verteilenMaxTage) && num(S.settings.verteilenMaxTage) >= 0 ? num(S.settings.verteilenMaxTage) : 5)) return false;
    if (pk > 0) {
      const T = topfTier(S, t.name) || t, gl = T.glieder || [t.name];
      const bestellt = S.bestellungen.filter(o => gl.includes(o.tier) && o.name && o.nr !== ohneNr).reduce((s, o) => s + num(o.pakete), 0);
      if (maxPakete(S, T) - bestellt < pk) return false;
    }
    return true;
  }).sort((a, b) => wunschISO ? b.abhol.localeCompare(a.abhol) : a.abhol.localeCompare(b.abhol));
  if (!kand.length) return 'Warteliste';
  if (best0) {
    const passt = kand.find(t => {
      const alt = S.bestellungen.find(x => x.nr === ohneNr && x.nr);
      const probe = Object.assign({}, best0, { nr: ohneNr || -1, name: best0.name || '?', tier: t.name,
        rang: alt && alt.tier === t.name ? rangVon(alt) : nextRang(S) });
      const T = Object.assign({}, S, { bestellungen: S.bestellungen.filter(x => x.nr !== probe.nr).concat([probe]) });
      const vor = mengencheckTier(S, t.name), nach = mengencheckTier(T, t.name);
      // die ganze Bestellung passt UND keine andere Bestellung des Tiers kippt dadurch (Genusspakete haben Vorrang)
      return nach[probe.nr] === 'ok' && !Object.keys(nach).some(nr => +nr !== probe.nr && vor[nr] === 'ok' && nach[nr] !== 'ok');
    });
    if (passt) return passt.name;
  }
  return kand[0].name;
}
// ---------- Offene Bestellungen neu verteilen ----------
// Wenn Tiere dazukommen (oder sich Termine ändern): alle offenen Bestellungen, deren Tier noch keine Kisten hat
// (dazu die Warteliste), in Eingangsreihenfolge neu auf die Tiere ohne Kisten verteilen – jeweils das erste Tier
// (bzw. mit Bezugstermin das letzte davor), bei dem die ganze Bestellung reicht und keine andere kippt.
// Bezugstermin (seit 3.3, Regel Nutzer: Abholung höchstens … Tage vor dem Termin, nie danach): der Wunschtermin – ohne
// Wunschtermin der Abholtermin des bisherigen Tiers. So landet eine Januar-Bestellung nie auf einem Tier im November.
// Nur Warteliste-Bestellungen ohne Wunschtermin gehen „so früh wie möglich“. Bestellungen auf einem Tier ohne Abholtermin bleiben.
// Gemeinsame Abholung (Topf) ist EIN Ziel – innerhalb des Topfs wird nichts verschoben.
// Fest bleiben: gepackte/abgeholte Bestellungen, Tiere mit Kistenplan, bewusst überbelegte Bestellungen.
// Passt eine Bestellung nirgends, bleibt sie, wo sie war. Ergebnis nur als Vorschlag (S bleibt unverändert).
const tageZwischen = (von, bis) => Math.round((new Date(bis + 'T12:00:00') - new Date(von + 'T12:00:00')) / 864e5);
// Bezugstermin einer Bestellung fürs Verteilen: { datum, quelle: 'wunsch' | 'tier' | '' }
function bezugstermin(S, o, tierName) {
  if (o.wunsch) return { datum: o.wunsch, quelle: 'wunsch' };
  if (istTerminWarte(o) && S.termine) { const x = terminById(S, o.termin); if (x) return { datum: x.datum, quelle: 'termin' }; }
  const t = tierName && tierName !== 'Warteliste' ? tier(S, tierName) : null;
  if (t && t.abhol) return { datum: t.abhol, quelle: 'tier' };
  return { datum: '', quelle: t ? 'ohneTermin' : '' };
}
function wartelistePassend(S, t) {
  if (!t.abhol || t.abhol < todayISO()) return [];
  return S.bestellungen.filter(o => o.tier === 'Warteliste' && o.name && !istTerminWarte(o) && (!o.wunsch || t.abhol <= o.wunsch));
}
// =====================================================================
// ---------- Abholtermine (seit 3.5, Entscheidung Nutzer 25.11.) ----------
// Umgekehrte Logik: Wir sagen „nächste Woche gibt es Fleisch“, die Leute bestellen auf einen Abholtermin,
// danach suchen wir das passende Tier (Rind oder Bulle, größer oder kleiner) und legen es über den Termin.
// Umsetzung ohne Umbau der übrigen Rechnung: ein Termin ist ein Datum (S.termine). Tiere gehören über ihr
// Abholdatum (t.abhol) zum Termin – mehrere Tiere am selben Termin sind der Topf aus 3.0. Bestellungen auf einem
// Termin OHNE Tier stehen auf „Warteliste“ mit o.termin = id; sobald ein Tier zum Termin kommt, gehen sie auf dieses
// Tier (terminBinden). Kisten, Metzgerauftrag, Kommissionieren usw. laufen dadurch unverändert über die Tiere.
const terminId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const termine = S => (Array.isArray(S.termine) ? S.termine : []).filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(x.datum)).slice().sort((a, b) => a.datum.localeCompare(b.datum));
const terminById = (S, id) => termine(S).find(x => x.id === id) || null;
const terminAm = (S, datum) => termine(S).find(x => x.datum === datum) || null;
const istTerminWarte = o => !!o && o.tier === 'Warteliste' && !!o.termin;
// Anzeige „Tier“ einer Bestellung: Topf-Name, bei Termin ohne Tier „Termin 04.12.“
const tierText = (S, o) => istTerminWarte(o) && terminById(S, o.termin) ? 'Termin ' + fmtDate(terminById(S, o.termin).datum) + ' (noch ohne Tier)' : tierAnzeige(S, o.tier);
// aktive Tiere eines Termins (gleiches Abholdatum) – in der Reihenfolge der Abholgruppe
function terminTiere(S, x) {
  if (!x) return [];
  const t0 = S.tiere.find(t => !t.archiv && t.abhol === x.datum);
  return t0 ? abholGruppe(S, t0.name).map(n => tier(S, n)) : [];
}
// archivierte Tiere des Termins (nur zur Anzeige)
const terminArchivTiere = (S, x) => x ? S.tiere.filter(t => t.archiv && t.abhol === x.datum) : [];
// abgearbeitet (seit 3.5.3): alle Tiere des Termins abgeschlossen/archiviert, kein aktives Tier und keine Bestellung ohne Tier mehr
// seit 3.7.13 (Wunsch Nutzer 28.11.): erst abgeschlossen, wenn auch alle Bestellungen abgeholt und bezahlt sind
const terminArchivBestellungen = (S, x) => { const n = new Set(terminArchivTiere(S, x).map(t => t.name)); return S.bestellungen.filter(o => o.name && n.has(o.tier)); };
// abgearbeitet = alle Tiere im Archiv, keine Bestellung ohne Tier – nimmt keine neuen Bestellungen mehr an (Planung); abgeschlossen erst, wenn auch alles abgeholt/bezahlt
const terminAbgearbeitet = (S, x) => !!x && !terminTiere(S, x).length && terminArchivTiere(S, x).length > 0 && !S.bestellungen.some(o => istTerminWarte(o) && o.termin === x.id);
const terminNochOffen = (S, x) => terminArchivBestellungen(S, x).filter(nochOffenNachAbschluss);
const terminAbgeschlossen = (S, x) => terminAbgearbeitet(S, x) && !terminNochOffen(S, x).length;
// alle Tiere des Termins im Archiv, aber noch Bestellungen im Lager oder unbezahlt
const terminNurNochAbholung = (S, x) => terminAbgearbeitet(S, x) && terminNochOffen(S, x).length > 0;
const nochOffenText = os => { const g = os.filter(o => (o.status || 'offen') === 'gepackt').length, z = os.filter(zahlungOffen).length; return [g ? `${g} nicht abgeholt` : '', z ? `${z} Zahlung${z === 1 ? '' : 'en'} offen` : ''].filter(Boolean).join(' · '); };
// Zusagen Schlachter / Metzger (seit 3.5.3): x.zusageSchlachter / x.zusageMetzger = Datum der Zusage (ISO) oder leer
const zusageText = (x, f) => x && x[f] ? '✓ ' + fmtDate(x[f]) : 'offen';
function zusageSetzen(S, id, f, ja) { const x = terminById(S, id); if (!x || !['zusageSchlachter', 'zusageMetzger'].includes(f)) return; if (ja) x[f] = todayISO(); else delete x[f]; }
// Termin einer Bestellung: o.termin (noch ohne Tier) oder über das Abholdatum ihres Tiers
function terminVon(S, o) {
  if (!o) return null;
  if (istTerminWarte(o)) return terminById(S, o.termin);
  const t = o.tier && o.tier !== 'Warteliste' ? tier(S, o.tier) : null;
  return t && t.abhol ? terminAm(S, t.abhol) : null;
}
// alle Bestellungen eines Termins (gebundene ohne Tier + die der Tiere), Reihenfolge wie beim Tier (rang)
function ordersOfTermin(S, x) {
  if (!x) return [];
  const gl = terminTiere(S, x).map(t => t.name);
  return S.bestellungen.filter(o => o.name && ((istTerminWarte(o) && o.termin === x.id) || gl.includes(o.tier)))
    .sort((a, b) => rangVon(a) - rangVon(b) || a.nr - b.nr);
}
// Termine anlegen für alle aktiven Tiere mit Abholdatum, die noch keinen haben (Umstellung, auch nach dem Einspielen).
// Bestellungen auf einem unbekannten Termin kommen auf die normale Warteliste.
function termineAbgleichen(S) {
  if (!Array.isArray(S.termine)) S.termine = [];
  let neu = 0;
  for (const t of S.tiere) if (!t.archiv && t.abhol && !terminAm(S, t.abhol)) { S.termine.push({ id: terminId(), datum: t.abhol, notiz: '' }); neu++; }
  const ids = new Set(S.termine.map(x => x.id));
  for (const o of S.bestellungen) if (o.termin && (o.tier !== 'Warteliste' || !ids.has(o.termin))) delete o.termin;
  return neu;
}
// Bestellungen eines Termins ohne Tier auf das (erste) Tier des Termins legen, sobald eins da ist
function terminBinden(S) {
  const out = [];
  for (const x of termine(S)) {
    const gl = terminTiere(S, x); if (!gl.length) continue;
    const liste = S.bestellungen.filter(o => istTerminWarte(o) && o.termin === x.id).sort((a, b) => rangVon(a) - rangVon(b) || a.nr - b.nr);
    for (const o of liste) { o.tier = gl[0].name; delete o.termin; out.push(o.nr); }
  }
  return out;
}
function terminAnlegen(S, datum, notiz) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum || '')) throw new Error('Bitte ein Datum wählen.');
  if (terminAm(S, datum)) throw new Error(`Am ${fmtDate(datum)} gibt es schon einen Abholtermin.`);
  if (!Array.isArray(S.termine)) S.termine = [];
  const x = { id: terminId(), datum, notiz: String(notiz || '').trim() };
  S.termine.push(x); return x;
}
// Datum ändern: Tiere des Termins gehen mit (Kistenplan fertig → nicht mehr)
function terminDatumAendern(S, id, datum) {
  const x = terminById(S, id); if (!x) throw new Error('Termin nicht gefunden.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum || '')) throw new Error('Bitte ein Datum wählen.');
  if (datum === x.datum) return x;
  if (terminAm(S, datum)) throw new Error(`Am ${fmtDate(datum)} gibt es schon einen Abholtermin.`);
  const gl = terminTiere(S, x);
  if (gl.some(t => kistenRows(S, t.name).length)) throw new Error('Für diesen Termin gibt es schon einen Kistenplan – das Datum lässt sich nicht mehr ändern.');
  gl.forEach(t => { t.abhol = datum; });
  // Wunschtermine, die nicht mehr passen (Abholung nach dem Wunsch oder mehr als … Tage davor)
  const maxT = has(S.settings.verteilenMaxTage) && num(S.settings.verteilenMaxTage) >= 0 ? num(S.settings.verteilenMaxTage) : 5;
  x.datum = datum;
  return ordersOfTermin(S, x).filter(o => o.wunsch && (datum > o.wunsch || tageZwischen(datum, o.wunsch) > maxT));
}
function terminLoeschen(S, id) {
  const x = terminById(S, id); if (!x) return;
  if (terminTiere(S, x).length) throw new Error('Der Termin hat noch Tiere – erst die Tiere einem anderen Termin geben.');
  S.bestellungen.forEach(o => { if (istTerminWarte(o) && o.termin === id) delete o.termin; }); // → normale Warteliste
  S.termine = S.termine.filter(y => y.id !== id);
}
// Tier zum Termin nehmen (Abholdatum = Termin) und die Bestellungen des Termins darauf legen
function terminTierZuordnen(S, id, tierName) {
  const x = terminById(S, id), t = tier(S, tierName);
  if (!x || !t || t.archiv) throw new Error('Tier oder Termin nicht gefunden.');
  if (kistenRows(S, t.name).length && t.abhol !== x.datum) throw new Error(`${t.name} hat schon einen Kistenplan – der Abholtermin lässt sich nicht mehr ändern.`);
  t.abhol = x.datum;
  return terminBinden(S);
}
// Termin-Vorschlag für eine Bestellung ohne passendes Tier: wie die Tier-Wahl (Wunschtermin-Regel) –
// mit Wunschtermin der letzte Termin am/vor dem Wunsch (höchstens … Tage davor), sonst der früheste ab heute.
function terminVorschlag(S, wunschISO) {
  const heute = todayISO();
  const maxT = has(S.settings.verteilenMaxTage) && num(S.settings.verteilenMaxTage) >= 0 ? num(S.settings.verteilenMaxTage) : 5;
  const kand = termine(S).filter(x => x.datum >= heute && !terminTiere(S, x).length && !terminAbgearbeitet(S, x) && (!wunschISO || (x.datum <= wunschISO && tageZwischen(x.datum, wunschISO) <= maxT)));
  if (!kand.length) return null;
  return wunschISO ? kand[kand.length - 1] : kand[0];
}

// ---------- Gewichtsvorschlag und Mengenliste je Termin (seit 3.5, Wunsch Nutzer 25.11.) ----------
// Aus den Bestellungen eines Termins: welches Schlachtgewicht braucht ein Rind bzw. ein Bulle MINDESTENS, damit jede
// Bestellung reicht – je Artikel einzeln (Hack mit Reserven: erst nicht bestelltes Gulasch, dann Bug, zuletzt höchstens
// ein Drittel Siedfleisch; falsches Filet und Keule bleiben Braten). Gerechnet wird mit genau derselben Zuteilung wie im
// Mengencheck (fleischBilanz) an einem Probe-Tier – das Ergebnis passt also zum späteren Mengencheck mit echtem Tier.
const PROBE = '\u0000Probe';
const PROBE_MAX_SG = 1000; // kg je Tier – darüber gilt: ein Tier reicht nicht
// Probe-Stand: n gleiche Probe-Tiere (Topf bei n > 1), alle Bestellungen darauf, Reihenfolge bleibt
function probeStand(S, ords, typ, n) {
  const namen = Array.from({ length: n }, (_, i) => PROBE + ' ' + typ + ' ' + (i + 1));
  const tiere = namen.map(name => ({ name, typ, sg: 1, abhol: n > 1 ? '9999-12-31' : '', probe: true }));
  const best = ords.map(o => Object.assign({}, o, { tier: namen[0], rang: rangVon(o) }));
  const T = Object.assign({}, S, { tiere: S.tiere.filter(t => t.archiv).concat(tiere), bestellungen: best, kisten: [], packplaene: {} });
  // gleiche Archiv-Tiere → Ausbeute-Statistik nicht neu rechnen (auf dem Tablet teuer)
  if (statCache) { ausbeuteStatistik(S); const c = statCache.get(S); if (c) statCache.set(T, c); }
  return { T, namen, tiere, best };
}
function probeRechnen(P, sg) {
  // gleiche Gewichte werden nur einmal gerechnet (seit 3.5.4 – die Suchen je Artikel laufen über dieselben Zwischenwerte)
  P.memo = P.memo || new Map();
  if (P.memo.has(sg)) return P.memo.get(sg);
  const r = probeRechnenRoh(P, sg); P.memo.set(sg, r); return r;
}
function probeRechnenRoh(P, sg) {
  P.tiere.forEach(t => { t.sg = sg; });
  const t = P.namen.length > 1 ? topfAus(P.T, P.namen) : P.tiere[0];
  const bil = fleischBilanz(P.T, t, P.best), gw = ganzWunschFehlt(P.T, t, P.best);
  return { t, bil, gw };
}
// reicht es für Artikel name? (Fehlmenge bei keiner Bestellung, auch nicht bei den Genusspaketen)
const probeArtOk = (r, name) => !Object.values(r.bil.fehlt).some(f => (f[name] || 0) > 0.001) && !Object.values(r.bil.pakUeber).some(l => l.includes(name));
// Fehler, die nicht vom Gewicht abhängen (Stückzahlen je Tier): Pakete über „max. je Tier“, ganze Stücke, Waden am Stück
function probeStueckFehler(S, P, r) {
  const f = [];
  const nen = (num(S.settings.nenner) > 0 ? num(S.settings.nenner) : 16) * P.namen.length;
  const pak = P.best.reduce((s, o) => s + num(o.pakete), 0);
  if (pak > nen) f.push(`${fmtNum(pak)} Genusspakete (höchstens ${fmtNum(nen)})`);
  const maxW = wadenJeTier(S) * P.namen.length;
  const waden = P.best.reduce((s, o) => { const p = o.pos && o.pos[BEIN]; return s + (istWade(art(S, BEIN), p) ? num(p.anzahl) : 0); }, 0);
  if (waden > maxW) f.push(`${fmtNum(waden)} Waden am Stück (höchstens ${fmtNum(maxW)})`);
  // ganze Stücke nach Anzahl (z. B. 3 ganze Filets bei 2 je Tier) – auch bei sehr schwerem Tier
  for (const l of Object.values(r.gw)) for (const txt of l) if (/^ganz/.test(txt) && !f.includes(txt)) f.push(txt);
  return f;
}
// kleinstes Schlachtgewicht (ganze kg, je Tier), bei dem ok(r) gilt – null, wenn auch PROBE_MAX_SG nicht reicht
function probeMinSG(P, ok, obergrenze) {
  let hi = obergrenze && ok(probeRechnen(P, obergrenze)) ? obergrenze : PROBE_MAX_SG;
  if (hi === PROBE_MAX_SG && !ok(probeRechnen(P, PROBE_MAX_SG))) return null;
  let lo = 0;
  while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if (ok(probeRechnen(P, m))) hi = m; else lo = m; }
  return hi;
}
// Mindest-Schlachtgewicht je Artikel und gesamt für einen Tiertyp (n Tiere gleicher Größe)
function mindestGewicht(S, ords, typ, n = 1) {
  const P = probeStand(S, ords, typ, n);
  const artikel = [];
  // erst das Gesamt-Minimum (alle Artikel), dann je Artikel nur noch darunter suchen (seit 3.5.4, schneller)
  const arts = ausbeuteArtikel(S).filter(a => P.best.reduce((s, o) => s + qty(S, o, a.name), 0) + P.best.reduce((s, o) => s + num(o.pakete), 0) * paketKgArt(S, a.name) > 0.0001);
  const alleOk = r => arts.every(a => probeArtOk(r, a.name));
  const gesamt = probeMinSG(P, alleOk);
  for (const a of arts) {
    const best = P.best.reduce((s, o) => s + qty(S, o, a.name), 0) + P.best.reduce((s, o) => s + num(o.pakete), 0) * paketKgArt(S, a.name);
    artikel.push({ art: a.name, bestellt: best, minSG: probeMinSG(P, r => probeArtOk(r, a.name), gesamt) });
  }
  // Fettiges Hack braucht Siedfleisch, mageres den Bug – zählen über Hack/Siedfleisch/Braten oben mit.
  // Teilstück-Wünsche in kg (z. B. 3 kg aus der Kugel) hängen am Gewicht:
  const teilOk = r => !Object.values(r.gw).some(l => l.some(txt => !/^ganz/.test(txt)));
  const mitTeil = P.best.some(o => sonderOf(S, o).some(s => s.art === BRATEN && s.teil && !s.ganz));
  if (mitTeil) artikel.push({ art: 'Braten-Teilstücke (Wünsche in kg)', bestellt: null, minSG: probeMinSG(P, teilOk), teil: true });
  const stueck = probeStueckFehler(S, P, probeRechnen(P, PROBE_MAX_SG));
  const offen = artikel.filter(x => x.minSG === null);
  const mind = offen.length || stueck.length ? null : artikel.reduce((m, x) => Math.max(m, x.minSG || 0), 0);
  const grenze = mind ? artikel.filter(x => x.minSG === mind).map(x => x.art) : [];
  return { typ, n, mindest: mind, sgGesamt: mind ? mind * n : null, grenze, artikel: artikel.sort((x, y) => (y.minSG === null) - (x.minSG === null) || (y.minSG || 0) - (x.minSG || 0)), stueck, nichtMoeglich: offen.map(x => x.art) };
}
// Vorschlag für Rind und Bulle: erst ein Tier; reicht eins nicht (Stückzahlen oder mehr als PROBE_MAX_SG), zwei, drei …
function gewichtsvorschlag(S, ords, nMin = 1) { // nMin: Termin hat schon so viele Tiere (Topf) – je Tier rechnen
  const out = {};
  for (const typ of ['Rind', 'Bulle']) {
    // erst grob (nur beim Höchstgewicht) die Anzahl Tiere bestimmen, dann genau rechnen – auf dem Tablet sonst zu langsam
    let n = Math.max(1, Math.min(4, nMin));
    for (; n < 4; n++) {
      const P = probeStand(S, ords, typ, n), r = probeRechnen(P, PROBE_MAX_SG);
      if (!probeStueckFehler(S, P, r).length && ausbeuteArtikel(S).every(a => probeArtOk(r, a.name)) && !Object.values(r.gw).some(l => l.length)) break;
    }
    const v = mindestGewicht(S, ords, typ, n);
    const std = typ === 'Bulle' ? num(S.settings.sgBulle) : num(S.settings.sgRind);
    v.std = std;
    v.ueberStd = v.mindest && std > 0 ? v.mindest / std : null;
    out[typ] = v;
  }
  const pak = ords.reduce((s, o) => s + num(o.pakete), 0);
  const hinweis = [];
  const R = out.Rind, B = out.Bulle;
  if (!ords.length) hinweis.push('Noch keine Bestellungen auf diesem Termin.');
  else {
    const tx = v => v.mindest ? `${v.n > 1 ? v.n + ' Tiere je ' : ''}mind. ${fmtNum(v.mindest)} kg Schlachtgewicht` : 'nicht mit bis zu 4 Tieren';
    hinweis.push(`Rind: ${tx(R)} · Bulle: ${tx(B)}.`);
    if (nMin > 1) hinweis.push(`Gerechnet für ${nMin} Tiere gleicher Größe (wie beim Termin), Schlachtgewicht je Tier.`);
    else if (R.mindest && R.n === 1 && R.mindest <= R.std * 1.15) hinweis.push(`Ein Rind in üblicher Größe (Standard ${fmtNum(R.std)} kg) reicht${R.mindest > R.std ? ' knapp – eher ein schwereres Rind' : ''}.`);
    else if (B.mindest && B.n === 1 && B.mindest <= B.std * 1.15) hinweis.push(`Ein Rind müsste ungewöhnlich schwer sein – eher einen Bullen (Standard ${fmtNum(B.std)} kg) nehmen.`);
    else if (R.n > 1 || B.n > 1) hinweis.push(`Ein Tier reicht nicht – ${Math.min(R.n, B.n) === 2 ? 'zwei' : Math.min(R.n, B.n)} Tiere zum Termin nehmen (laufen wie ein Topf) oder Bestellungen auf einen anderen Termin legen.`);
    else if (R.mindest || B.mindest) hinweis.push('Ein Tier reicht nur, wenn es deutlich schwerer ist als üblich – Probe-Gewicht unten eintragen und die Mengenliste prüfen.');
    const gR = R.grenze.join(', '), gB = B.grenze.join(', ');
    if (gR && gR === gB) hinweis.push(`Begrenzt durch: ${gR}.`);
    else if (gR || gB) hinweis.push(`Begrenzt durch: ${[gR ? 'Rind – ' + gR : '', gB ? 'Bulle – ' + gB : ''].filter(Boolean).join(' · ')}.`);
  }
  return { anzahl: ords.length, pakete: pak, rind: R, bulle: B, hinweis };
}
// Mengenliste für ein konkretes (Probe-)Tier: was theoretisch aus einem Tier mit sg kg kommt, gegen die Bestellungen.
// Gleiche Zeilen wie die Mengenprüfung (bestellt / verfügbar / fehlt), Hack mit Reserven.
function terminMengenliste(S, ords, typ, sg, n = 1, mg0) {
  const P = probeStand(S, ords, typ, n);
  P.tiere.forEach(t => { t.sg = num(sg) > 0 ? num(sg) : null; });
  const mp = mengenpruefung(P.T, P.namen[0]);
  const checks = mengencheckTier(P.T, P.namen[0]);
  const r = probeRechnen(P, num(sg) > 0 ? num(sg) : sgRechnung(S, { typ }));
  const fehltArt = {};
  for (const f of Object.values(r.bil.fehlt)) for (const [k, v] of Object.entries(f)) fehltArt[k] = (fehltArt[k] || 0) + v;
  // mg0 === false: ohne „reicht ab“ (Termin mit Tier, Gewichtsvorschlag nicht angefordert – seit 3.5.4)
  const mg = mg0 === false ? null : mg0 && mg0.typ === typ && mg0.n === n ? mg0 : mindestGewicht(S, ords, typ, n);
  const minArt = mg ? Object.fromEntries(mg.artikel.map(x => [x.art, x.minSG])) : {};
  const rows = mp.rows.filter(x => x.gesamt > 0.0001 || x.ausbeute > 0).map(x => Object.assign({}, x, { fehlt: fehltArt[x.art] || 0, minSG: !mg ? undefined : minArt[x.art] !== undefined ? minArt[x.art] : null }));
  const nicht = ords.filter(o => (checks[o.nr] || '').startsWith('reicht')).map(o => ({ nr: o.nr, nrT: nrText(o), name: o.name, text: checks[o.nr] }));
  const hk = r.bil.hack;
  return { typ, sg: n * (num(sg) > 0 ? num(sg) : sgRechnung(S, { typ })), sgJe: num(sg) > 0 ? num(sg) : sgRechnung(S, { typ }), n, rows, summen: mp.summen, nicht, checks, mindest: mg,
    reserven: { gulasch: num(r.bil.gul.insHack), bug: num(hk.ausBug), sied: num(hk.ausSied), siedReserve: num(hk.siedReserve) }, stueck: probeStueckFehler(S, P, r) };
}
// ---------- Ergänzungen Abholtermine (Entscheidungen Nutzer 25.11.) ----------
// Termine ca. 3 Monate im Voraus; Warteliste bleibt für unverbindliche Anfragen. Ist ein Termin beim Eintragen voll,
// wird NICHT still verschoben – die Oberfläche meldet es (alles auf den nächsten Termin, dort gleich geprüft, oder
// Teilbestellung + Rest als eigene Bestellung „112-2“ auf einen späteren Termin). Häkchen „früher möglich“ (o.frueher):
// Kandidaten zum Vorziehen für ein ungeplantes Tier – nur als Liste, nie automatisch.
// Ziel einer Bestellung als Text-Schlüssel: Tiername | 'termin:<id>' | 'Warteliste'
const zielVon = o => istTerminWarte(o) ? 'termin:' + o.termin : (o.tier || '');
const zielTermin = (S, ziel) => String(ziel || '').startsWith('termin:') ? terminById(S, String(ziel).slice(7)) : (tier(S, ziel) && tier(S, ziel).abhol ? terminAm(S, tier(S, ziel).abhol) : null);
function zielText(S, ziel) {
  if (!ziel || ziel === 'Warteliste') return 'Warteliste';
  const x = zielTermin(S, ziel);
  if (String(ziel).startsWith('termin:')) return x ? `Abholtermin ${fmtDate(x.datum)} (noch ohne Tier)` : 'Warteliste';
  const t = tier(S, ziel);
  return t ? `Abholtermin ${t.abhol ? fmtDate(t.abhol) : 'offen'} – ${tierAnzeige(S, t.name)}` : ziel;
}
function zielSetzen(o, ziel) {
  if (String(ziel).startsWith('termin:')) { o.tier = 'Warteliste'; o.termin = String(ziel).slice(7); }
  else { o.tier = ziel || 'Warteliste'; delete o.termin; }
}
// Termin ohne Tier gilt als „voll“, wenn selbst ein Bulle mit Standard-Schlachtgewicht nicht mehr reicht (Obergrenze)
const terminObergrenze = S => ({ typ: 'Bulle', sg: num(S.settings.terminMaxSG) > 0 ? num(S.settings.terminMaxSG) : num(S.settings.sgBulle) || 420 });
// Passt die Bestellung (Formular-Kopie o) auf das Ziel? → fehlDetail-Ergebnis (zeilen/sonst/ok) oder null (Warteliste)
function passtAufZiel(S, o, ziel) {
  if (!ziel || ziel === 'Warteliste') return null;
  if (String(ziel).startsWith('termin:')) {
    const x = terminById(S, String(ziel).slice(7)); if (!x) return null;
    const gl = terminTiere(S, x);
    if (gl.length) return passtAufZiel(S, o, gl[0].name);
    const og = terminObergrenze(S);
    const P = probeStand(S, ordersOfTermin(S, x), og.typ, 1); P.tiere[0].sg = og.sg;
    const alt = o.nr ? S.bestellungen.find(y => y.nr === o.nr) : null;
    const kopie = Object.assign({}, o, { tier: P.namen[0] });
    // gleiche Reihenfolge wie später: schon auf diesem Termin → bisheriger Platz, sonst hinten
    if (!(alt && istTerminWarte(alt) && alt.termin === x.id)) { P.T.bestellungen = P.T.bestellungen.filter(y => y.nr !== o.nr); kopie.rang = 1e12; }
    const fd = fehlDetail(P.T, kopie);
    if (fd) { fd.tier = `Abholtermin ${fmtDate(x.datum)}`; fd.obergrenze = og; }
    return fd;
  }
  const t = tier(S, ziel); if (!t || t.archiv) return null;
  return fehlDetail(S, Object.assign({}, o, { tier: t.name }));
}
// Termin-Ziele in Datumsreihenfolge (je Termin ein Ziel: erstes Tier oder der Termin selbst); fest = Kistenplan schon da
function terminZiele(S, abDatum) {
  return termine(S).filter(x => x.datum >= (abDatum || todayISO()) && !terminAbgearbeitet(S, x)).map(x => {
    const gl = terminTiere(S, x);
    return { x, ziel: gl.length ? gl[0].name : 'termin:' + x.id, fest: gl.some(t => kistenRows(S, t.name).length) };
  });
}
// automatische Wahl: der Termin nach der Wunschtermin-Regel – OHNE nach Platz zu suchen (kein stilles Verschieben)
function terminAuto(S, wunschISO) {
  const maxT = has(S.settings.verteilenMaxTage) && num(S.settings.verteilenMaxTage) >= 0 ? num(S.settings.verteilenMaxTage) : 5;
  const k = terminZiele(S).filter(z => !z.fest && (!wunschISO || (z.x.datum <= wunschISO && tageZwischen(z.x.datum, wunschISO) <= maxT)));
  if (!k.length) return 'Warteliste';
  return (wunschISO ? k[k.length - 1] : k[0]).ziel;
}
// nächster (späterer) Termin nach dem Ziel – für „alles auf den nächsten Termin“ bzw. den Rest einer Teilbestellung
function naechsterTermin(S, ziel) {
  const x = zielTermin(S, ziel);
  const ab = x ? x.datum : todayISO();
  const k = terminZiele(S, ab).filter(z => !z.fest && (!x || z.x.datum > x.datum));
  return k.length ? k[0].ziel : null;
}
// Fehlmengen je Artikel einer Bestellung auf einem Termin ohne Tier (gegen die Obergrenze)
function terminFehlmengen(S, o) {
  const x = terminById(S, o.termin); if (!x) return {};
  const og = terminObergrenze(S), P = probeStand(S, ordersOfTermin(S, x), og.typ, 1); P.tiere[0].sg = og.sg;
  const t = P.tiere[0], b = fleischBilanz(P.T, t, P.best);
  return Object.assign({}, b.fehlt[o.nr] || {});
}
// Nummer zur Anzeige: Teilbestellungen „112-2“ (o.teilVon = Ursprungs-Nr., o.teilNr = 2, 3 …); intern bleibt o.nr eine Zahl
const nrText = o => o && o.teilVon ? `${o.teilVon}-${o.teilNr || 2}` : String(o && o.nr !== undefined && o.nr !== null ? o.nr : '');
const naechsteTeilNr = (S, wurzel) => S.bestellungen.filter(o => o.teilVon === wurzel).reduce((m, o) => Math.max(m, num(o.teilNr) || 2), 1) + 1;
// Kandidaten zum Vorziehen auf einen Termin (z. B. ungeplantes Tier): Bestellungen mit „früher möglich“ von späteren Terminen,
// dazu die Warteliste (unverbindlich). Je Kandidat: passt er allein dazu? Nur Anzeige – vorgezogen wird nur von Hand.
function vorziehKandidaten(S, x) {
  if (!x || terminAbgearbeitet(S, x)) return [];
  const gl = terminTiere(S, x), ziel = gl.length ? gl[0].name : 'termin:' + x.id;
  if (gl.some(t => kistenRows(S, t.name).length)) return [];
  const out = [];
  for (const o of S.bestellungen) {
    if (!o.name || (o.status || 'offen') !== 'offen') continue;
    const y = terminVon(S, o);
    const warte = o.tier === 'Warteliste' && !istTerminWarte(o);
    if (!(warte || (o.frueher && y && y.datum > x.datum))) continue;
    if (!warte) { const t = tier(S, o.tier); if (t && (kistenRows(S, t.name).length || kommissionierBegonnen(S, [t.name]))) continue; }
    if (warte && o.wunsch && o.wunsch < x.datum) continue; // Wunsch schon vorbei
    const fd = passtAufZiel(S, Object.assign({}, o, { nr: o.nr }), ziel);
    out.push({ o, von: warte ? 'Warteliste' : `Abholtermin ${fmtDate(y.datum)}`, vonDatum: warte ? '9999' : y.datum, warte, passt: !fd || fd.ok, fd });
  }
  return out.sort((a, b) => (a.warte - b.warte) || a.vonDatum.localeCompare(b.vonDatum) || rangVon(a.o) - rangVon(b.o));
}
// Hofladen-Rest (seit 3.7.8, Wunsch Nutzer 27.11.): Bestellungen mit „früher möglich“, deren Abholtermin in den nächsten 14 Tagen liegt –
// passt sie GANZ aus dem, was in den Kisten übrig ist, ohne einer Bestellung dieses Tiers etwas wegzunehmen? Nur Vorschlag, vorgezogen wird von Hand.
function hofVorziehKandidaten(S, tierName, tage = 14) {
  const t = tier(S, tierName); if (!t || t.archiv || !t.abhol) return [];
  const gl = abholGruppe(S, t.name), heute = todayISO(), bis = isoOf(new Date(new Date((heute > t.abhol ? heute : t.abhol) + 'T12:00:00').getTime() + tage * 864e5));
  const kand = S.bestellungen.filter(o => o.name && o.frueher && (o.status || 'offen') === 'offen' && !gl.includes(o.tier)).map(o => ({ o, y: terminVon(S, o) }))
    .filter(c => c.y && c.y.datum > t.abhol && c.y.datum <= bis && !(tier(S, c.o.tier) && kommissionierBegonnen(S, [c.o.tier])))
    .sort((a, b) => a.y.datum.localeCompare(b.y.datum) || rangVon(a.o) - rangVon(b.o));
  if (!kand.length) return [];
  const memoAlt = handZuteilungMemo; handZuteilungMemo = new Map();
  try { return hofVorziehRechnen(S, t, gl, kand); } finally { handZuteilungMemo = memoAlt; }
}
function hofVorziehRechnen(S, t, gl, kand) {
  const fehltVon = nr => { const h = handFehltSumme(S, nr); if (h !== null) return h; const k = kommissionierung(S, nr); return k ? k.rows.reduce((s, r) => s + num(r.fehlt), 0) : 0; };
  const eigene = () => S.bestellungen.filter(o => o.name && gl.includes(o.tier) && (o.status || 'offen') !== 'abgeholt');
  const basis = new Map(eigene().map(o => [o.nr, fehltVon(o.nr)]));
  const knapp = () => { const z = handZuteilung(S, t.name), m = {}; for (const [k, v] of Object.entries(z.ueber || {})) m[k] = (m[k] || 0) + v; for (const [k, v] of Object.entries(z.fehlt || {})) if (!istOrgan(k)) m['f|' + k] = v; return m; }; // Innereien liegen nicht in Kisten – prüft der Nutzer selbst (seit 3.7.10)
  const knappBasis = knapp();
  return kand.map(({ o, y }) => {
    const grund = [];
    if (sonderMetzger(S, o).length) grund.push('Sonderwunsch beim Metzger');
    const organe = [...ORGANE, OCHS].filter(n => qty(S, o, n) > 0);
    let fehlt = [], stoert = false;
    if (!grund.length) {
      const alt = { tier: o.tier, termin: o.termin, rang: o.rang };
      try {
        zielSetzen(o, t.name); o.rang = nextRang(S); handZuteilungMemo.clear();
        const k = kommissionierung(S, o.nr);
        fehlt = k ? k.rows.filter(r => r.fehlt > 0.05).map(r => `${r.art} −${r.einheit === 'Stk' ? fmtNum(r.fehlt, 0) + ' Stk' : stkBestellt(S, o, r.art) > 0 ? fehlTextO(S, o, r.art, r.fehlt) : fmtNum(r.fehlt, 1) + ' kg'}`) : ['nicht berechenbar'];
        stoert = [...basis].some(([nr, f]) => fehltVon(nr) > f + 0.05);
        // Kisten von Hand: mehr zugeteilt als in den Kisten steht → reicht nicht aus dem Rest
        const kn = knapp();
        for (const [k, v] of Object.entries(kn)) if (v > num(knappBasis[k]) + 0.01) { const n = k.replace(/^f\|/, ''), stk = !k.startsWith('f|') && handStueckweise(S, n); if (!fehlt.some(x => x.startsWith(n + ' '))) fehlt.push(`${n} −${fmtNum(v - num(knappBasis[k]), stk ? 0 : 1)} ${stk ? 'Stk' : 'kg'}`); }
      } finally {
        o.tier = alt.tier; if (alt.termin === undefined) delete o.termin; else o.termin = alt.termin; if (alt.rang === undefined) delete o.rang; else o.rang = alt.rang;
        handZuteilungMemo.clear();
      }
      if (fehlt.length) grund.push('reicht nicht: ' + fehlt.join(', '));
      if (stoert) grund.push('nähme einer Bestellung dieses Tiers etwas weg (Genusspakete haben Vorrang)');
    }
    return { o, termin: y, passt: !grund.length, grund: grund.join(' · '), organe };
  });
}
// Summe „fehlt“ einer Bestellung wie kommissionierung(…).rows, aber nur aus der Zuteilung (Kisten von Hand) – ohne Pickliste und Texte.
// null = kein Kisten-von-Hand-Tier (dann über kommissionierung rechnen)
function handFehltSumme(S, nr) {
  const o = S.bestellungen.find(x => x.nr === nr); if (!o) return 0;
  const t0 = tier(S, o.tier); if (!t0) return 0;
  const ctx = kistenKontext(S, t0.name); if (!handModus(ctx.rows)) return null;
  if (!ctx.ords.some(x => x.nr === nr)) return 0;
  const z = handZuteilung(S, t0.name), mein = z.proNr[nr] || {};
  let f = 0;
  for (const a of S.artikel) {
    if (istOrgan(a.name)) continue;
    const bedarf = Math.max(0, qty(S, o, a.name) - specSum(S, o, a.name)) + num(o.pakete) * (ctx.t ? anteilJePaket(S, ctx.t, a.name) : 0);
    const aus = (mein[a.name] || []).reduce((s, x) => s + x.kg, 0);
    if (bedarf - aus > 0.05) f += bedarf - aus;
  }
  return f;
}
function vorziehen(S, nr, x) {
  const o = S.bestellungen.find(y => y.nr === nr); if (!o || !x) return null;
  const gl = terminTiere(S, x);
  zielSetzen(o, gl.length ? gl[0].name : 'termin:' + x.id);
  o.rang = nextRang(S); delete o.ueberbelegt; delete o.preisFest;
  return o;
}
// ---------- Prüfliste Warteliste ----------
// Alle Bestellungen auf der Warteliste zusammengezählt und probeweise einem Rind und einem Bullen
// (Standard-Schlachtgewicht) zugeordnet – als Entscheidungshilfe: schlachten ja/nein, Rind oder Bulle.
function wartelistePruefung(S) {
  const ords = S.bestellungen.filter(o => o.tier === 'Warteliste' && o.name && !istTerminWarte(o)).sort((a, b) => rangVon(a) - rangVon(b) || a.nr - b.nr);
  const pak = ords.reduce((s, o) => s + num(o.pakete), 0);
  const schwelle = has(S.settings.wlSchwelle) && num(S.settings.wlSchwelle) > 0 ? num(S.settings.wlSchwelle) : 60;
  const wuensche = ords.map(o => o.wunsch).filter(Boolean).sort();
  // Probe-Tiere
  const sim = typ => {
    const t = { name: '\u0000Probe ' + typ, typ, sg: null };
    const T = Object.assign({}, S, { tiere: S.tiere.concat([t]), bestellungen: S.bestellungen.filter(o => o.tier !== 'Warteliste' || istTerminWarte(o)).concat(ords.map(o => Object.assign({}, o, { tier: t.name }))) });
    const ch = mengencheckTier(T, t.name);
    const bil = fleischBilanz(T, t, ordersOfTier(T, t.name));
    const nicht = ords.filter(o => (ch[o.nr] || '').startsWith('reicht'));
    const engpass = {};
    for (const o of nicht) {
      if (bil.pakUeber[o.nr]) engpass['Genusspakete'] = (engpass['Genusspakete'] || 0) + 1;
      for (const k of Object.keys(bil.fehlt[o.nr] || {})) engpass[k] = (engpass[k] || 0) + 1;
      if (/Wade/.test(ch[o.nr])) engpass['Waden am Stück'] = (engpass['Waden am Stück'] || 0) + 1;
    }
    // verkauft = je Artikel höchstens die Ausbeute; Hack darf sich aus übrigem Gulasch und Bug bedienen
    let ausbeute = 0;
    const best = {}, y = {};
    for (const a of ausbeuteArtikel(S)) {
      y[a.name] = yieldArt(S, t, a.name); ausbeute += y[a.name];
      best[a.name] = ords.reduce((s, o) => s + qty(S, o, a.name), 0) + pak * paketKgArt(S, a.name);
    }
    let verkauft = 0;
    for (const k in y) verkauft += Math.min(best[k], y[k]);
    const v = k => y[k] || 0, bq = k => best[k] || 0;
    const hackMehr = Math.max(0, bq(HACK) - v(HACK));
    const frei = Math.max(0, v(GULASCH) - bq(GULASCH)) + Math.min(v(BRATEN) * bugAnteilVon(S, typ), Math.max(0, v(BRATEN) - bq(BRATEN)))
      + Math.min(v(SIED) * siedHackAnteil(S), Math.max(0, v(SIED) - bq(SIED)));
    verkauft = Math.min(ausbeute, verkauft + Math.min(hackMehr, frei));
    return { typ, t, sg: sgRechnung(S, t), maxPak: maxPakete(S, t), ok: ords.length - nicht.length, nicht: nicht.map(o => o.nr), engpass,
      ausbeute, verkauft, auslastung: ausbeute > 0 ? verkauft / ausbeute : 0, rest: Math.max(0, ausbeute - verkauft) };
  };
  const R = sim('Rind'), B = sim('Bulle');
  // Mengen je Artikel
  const vorhStk = { Nieren: num(S.settings.nierenStk), Herz: num(S.settings.herzStk), Zunge: num(S.settings.zungeStk), 'Bäckle': has(S.settings.baeckleStk) ? num(S.settings.baeckleStk) : 2, [OCHS]: has(S.settings.ochsStk) ? num(S.settings.ochsStk) : 1, Leber: num(S.settings.leberKg) };
  const rows = [];
  for (const a of S.artikel) {
    const einzeln = ords.reduce((s, o) => s + qty(S, o, a.name), 0);
    const ausPak = pak * paketKgArt(S, a.name);
    const ges = einzeln + ausPak;
    if (!(ges > 0.0001)) continue;
    const mitAusbeute = ausbeuteArtikel(S).some(x => x.name === a.name);
    const kap = x => {
      if (!mitAusbeute) return has(vorhStk[a.name]) ? vorhStk[a.name] : null;
      const y = yieldArt(S, x.t, a.name);
      // Hack ist dehnbar: Gulasch (Kamm/Hals) und Bug können dazukommen
      return { y, max: a.name === HACK ? y + yieldArt(S, x.t, GULASCH) + yieldArt(S, x.t, BRATEN) * bugAnteilVon(S, x.typ) + yieldArt(S, x.t, SIED) * siedHackAnteil(S) : a.name === GULASCH ? y + yieldArt(S, x.t, BRATEN) * gulAnteilVon(S, x.typ) : y };
    };
    const kr = kap(R), kb = kap(B);
    const yR = kr === null ? null : typeof kr === 'object' ? kr.y : kr, yB = kb === null ? null : typeof kb === 'object' ? kb.y : kb;
    const mR = kr === null ? null : typeof kr === 'object' ? kr.max : kr, mB = kb === null ? null : typeof kb === 'object' ? kb.max : kb;
    const status = mR === null ? '' : ges <= mR + 0.001 ? 'passt bei Rind' : mB !== null && ges <= mB + 0.001 ? 'nur beim Bullen' : 'zu viel für 1 Tier';
    rows.push({ art: a.name, einheit: a.einheit === 'Stk' ? 'Stk' : 'kg', einzeln, ausPak, gesamt: ges, rind: yR, bulle: yB, dehnbar: a.name === HACK || (a.name === GULASCH && mR !== null && mR > yR + 0.001), status, organ: !mitAusbeute, rindMax: mR, bulleMax: mB });
  }
  const kgGesamt = ords.reduce((s, o) => s + S.artikel.reduce((t, a) => t + kgVon(S, o, a), 0), 0) + pak * paketGewicht(S);
  // Empfehlung
  const emp = [];
  let wahl = null;
  if (!ords.length) emp.push('Keine offenen Bestellungen auf der Warteliste.');
  else {
    const passtR = R.ok === ords.length, passtB = B.ok === ords.length;
    wahl = passtR ? R : passtB ? B : (B.ok > R.ok || (B.ok === R.ok && B.auslastung > R.auslastung)) ? B : R;
    const pz = x => fmtNum(x.auslastung * 100, 0) + ' %';
    const dat = x => x.typ === 'Bulle' ? 'Bullen' : 'Rind';
    const eng = x => Object.entries(x.engpass).sort((a, b) => b[1] - a[1]).map(e => e[0]).join(', ');
    if (passtR && passtB) emp.push(`Rind reicht für alle ${ords.length} Bestellungen (verkauft ca. ${pz(R)} der Ausbeute, Bulle nur ${pz(B)}) – ein Rind ist besser ausgelastet.`);
    else if (passtB) emp.push(`Ein Rind reicht nicht für alle Bestellungen (${R.nicht.length} würden nicht passen – Engpass: ${eng(R)}). Ein Bulle reicht für alle – verkauft ca. ${pz(B)} der Ausbeute.`);
    else {
      emp.push(`Selbst ein Bulle reicht nicht für alle Bestellungen (${B.nicht.length} passen nicht – Engpass: ${eng(B)}). Bei einem ${dat(wahl)} passen ${wahl.ok} von ${ords.length}.`);
      // grob: wie viele Tiere bräuchte die ganze Warteliste?
      const n = typ => { const x = typ === 'Rind' ? R : B; let m = x.maxPak > 0 ? pak / x.maxPak : (pak > 0 ? 99 : 0);
        for (const r of rows) { const y = typ === 'Rind' ? r.rindMax : r.bulleMax; if (y > 0) m = Math.max(m, r.gesamt / y); } return Math.ceil(m - 1e-9); };
      emp.push(`Für die ganze Warteliste bräuchte es rechnerisch ca. ${n('Bulle')} Bullen oder ${n('Rind')} Rinder – sonst einen Teil auf ein späteres Tier legen oder mit den Kunden sprechen.`);
    }
    const ziel = x => x.auslastung * 100 >= schwelle;
    // Bulle nötig für alle, aber erst ein Rind lohnt sich: Rind schlachten, Rest bleibt auf der Warteliste
    if (wahl === B && !ziel(B) && ziel(R) && R.ok > 0) {
      emp.push(`Empfehlung: schlachten – Rind. Damit sind ca. ${pz(R)} verkauft (${fmtNum(R.verkauft, 0)} von ${fmtNum(R.ausbeute, 0)} kg); ${R.nicht.length} Bestellung${R.nicht.length === 1 ? '' : 'en'} (Nr. ${R.nicht.map(nr => nrText(ords.find(o => o.nr === nr) || { nr })).join(', ')}) bleiben auf der Warteliste fürs nächste Tier. Ein Bulle wäre nur zu ${pz(B)} verkauft.`);
      wahl = R;
    } else if (ziel(wahl)) emp.push(`Empfehlung: schlachten – ${wahl.typ}. Ca. ${fmtNum(wahl.verkauft, 0)} kg von ${fmtNum(wahl.ausbeute, 0)} kg sind verkauft, ca. ${fmtNum(wahl.rest, 0)} kg gehen in den Hofladen.`);
    else {
      emp.push(`Empfehlung: noch warten. Bei einem ${dat(wahl)} wären erst ca. ${pz(wahl)} verkauft (Ziel ab ${fmtNum(schwelle)} %) – ca. ${fmtNum(wahl.rest, 0)} kg müssten über den Hofladen gehen.`);
      if (wahl === B && R.auslastung > B.auslastung) emp.push(`Zum Vergleich: ein Rind wäre zu ${pz(R)} verkauft, dann passen aber nur ${R.ok} von ${ords.length} Bestellungen.`);
    }
    const pFrei = wahl.maxPak - pak;
    if (pFrei > 0) emp.push(`Beim ${dat(wahl)} wären noch ca. ${fmtNum(pFrei)} Genusspakete frei.`);
    else if (pFrei < 0) emp.push(`Achtung: ${fmtNum(pak)} Genusspakete bestellt, ein ${wahl.typ} gibt nur ca. ${fmtNum(wahl.maxPak)} her.`);
    if (wuensche.length) emp.push(`Frühester Wunschtermin: ${fmtDate(wuensche[0])}.`);
    const heute = todayISO();
    const geplant = S.tiere.filter(t => !t.archiv && t.abhol && t.abhol >= heute).map(t => ({ t, n: wartelistePassend(S, t).length })).filter(x => x.n > 0);
    if (geplant.length) emp.push(`Schon geplant: ${geplant.map(x => `${x.t.name} (Abholung ${fmtDate(x.t.abhol)}, ${x.n} Bestellung${x.n === 1 ? '' : 'en'} würden passen)`).join('; ')} – erst prüfen, ob die Warteliste dort Platz hat.`);
  }
  return { anzahl: ords.length, pakete: pak, kgGesamt, rows, rind: R, bulle: B, wahl: wahl ? wahl.typ : '', emp, schwelle, ords };
}
function tierUmbenennen(S, alt, neu) {
  S.bestellungen.forEach(o => { if (o.tier === alt) o.tier = neu; });
  S.kisten.forEach(k => { if (k.tier === alt) k.tier = neu; });
  if (S.metzgerManuell[alt]) { S.metzgerManuell[neu] = S.metzgerManuell[alt]; delete S.metzgerManuell[alt]; }
  if (S.packplaene[alt]) { S.packplaene[neu] = S.packplaene[alt]; S.packplaene[neu].tier = neu; delete S.packplaene[alt]; }
}

// ---------- Kunden ----------
function kundePflegen(S, name, tel, mail, eingang) {
  name = String(name || '').trim();
  if (!name || sameText(name, ANONYM)) return false;
  const k = S.kunden.find(x => sameText(x.name, name));
  if (k) {
    if (!k.tel && tel) k.tel = tel;
    if (!k.mail && mail) k.mail = mail;
    if (eingang && eingang > (k.letzte || '')) k.letzte = eingang;
    return false;
  }
  S.kunden.push({ nr: S.kunden.reduce((m, x) => Math.max(m, x.nr), 0) + 1, name, tel: tel || '', mail: mail || '', notiz: '', angelegt: todayISO(), letzte: eingang || '' });
  return true;
}
// Kunden-Vorschläge fürs Namensfeld: jedes getippte Wort muss einen Namensteil anfangen (Groß/klein, Umlaute egal);
// ab 3 Ziffern wird auch die Telefonnummer durchsucht. Sortierung: Name beginnt mit Eingabe, dann viele Bestellungen, dann Alphabet.
function kundenVorschlaege(S, q, max = 8) {
  const n1 = s => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
  const n2 = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
  const woerter = s => s.split(/[\s,;.\-\/()]+/).filter(Boolean);
  const roh = String(q || '').trim();
  if (!roh) return [];
  const ziffern = roh.replace(/\D/g, '');
  const treffer = [];
  for (const k of S.kunden || []) {
    if (sameText(k.name, roh)) continue; // genau dieser Name steht schon im Feld
    let ok = false, start = false;
    for (const n of [n1, n2]) {
      const qw = woerter(n(roh)), nw = woerter(n(k.name));
      if (qw.length && qw.every(w => nw.some(x => x.startsWith(w)))) { ok = true; if (n(k.name).startsWith(n(roh))) start = true; }
    }
    if (!ok && ziffern.length >= 3 && /^[\d\s\/+\-()]+$/.test(roh) && String(k.tel || '').replace(/\D/g, '').includes(ziffern)) ok = true;
    if (!ok) continue;
    const os = (S.bestellungen || []).filter(o => sameText(o.name, k.name));
    const lo = os.reduce((m, o) => (!m || num(o.nr) > num(m.nr) ? o : m), null);
    treffer.push({ k, start, anzahl: os.length, letzteNr: lo ? lo.nr : null, letzteNrT: lo ? nrText(lo) : null });
  }
  return treffer.sort((a, b) => (b.start - a.start) || (b.anzahl - a.anzahl) || a.k.name.localeCompare(b.k.name, 'de')).slice(0, max);
}
// Bestellungen je Kunde (Name ohne Groß/klein und Leerzeichen am Rand) – für Listen mit vielen Kunden einmal aufbauen
const nameKey = s => String(s || '').trim().toLowerCase();
function bestellIndex(S) {
  const m = new Map();
  for (const o of S.bestellungen || []) { const k = nameKey(o.name); if (!m.has(k)) m.set(k, []); m.get(k).push(o); }
  return m;
}
const ordersVonKunde = (S, k, idx) => idx ? (idx.get(nameKey(k.name)) || []) : (S.bestellungen || []).filter(o => sameText(o.name, k.name));
function kundenStat(S, k, idx) {
  const os = ordersVonKunde(S, k, idx);
  // seit 3.7.12 (Wunsch Nutzer 28.11.): Bestellungen ohne Endbetrag zählen im Umsatz mit ihrem Schätzpreis
  const ohne = os.filter(o => !has(o.endbetrag));
  const endbetraege = r2(os.reduce((s, o) => s + (has(o.endbetrag) ? num(o.endbetrag) : 0), 0));
  const schaetzTeil = r2(ohne.reduce((s, o) => s + num(schaetzpreis(S, o)), 0));
  return {
    anzahl: os.length,
    letzte: os.reduce((m, o) => (o.eingang > m ? o.eingang : m), ''),
    pakete: os.reduce((s, o) => s + num(o.pakete), 0),
    endbetraege, schaetzTeil, ohneEnd: ohne.length,
    umsatz: r2(endbetraege + schaetzTeil)
  };
}

// ---------- Datenschutz: inaktive Kunden anonymisieren ----------
// Maßgeblich ist das letzte Lebenszeichen: letzte Bestellung (wird zusätzlich am Kunden gespeichert, falls Bestellungen gelöscht werden) oder Anlagedatum.
const ANONYM = 'anonymisiert';
function kundeLetzte(S, k, idx) {
  return ordersVonKunde(S, k, idx).reduce((m, o) => (o.eingang || '') > m ? o.eingang : m, k.letzte || k.angelegt || '');
}
function kundenFrist(S) { const j = num(S.settings.kundenFristJahre); return j >= 1 ? Math.round(j) : 3; }
function inaktiveKunden(S, heute = todayISO()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(heute) || /^(\d{4})-(\d{2})-(\d{2})/.exec(todayISO());
  const grenze = isoOf(new Date(+m[1] - kundenFrist(S), +m[2] - 1, +m[3]));
  const archiviert = n => { const t = (S.tiere || []).find(x => x.name === n); return !!(t && t.archiv); };
  const idx = bestellIndex(S);
  return (S.kunden || []).map(k => ({ k, letzte: kundeLetzte(S, k, idx) }))
    .filter(x => x.letzte && x.letzte < grenze)
    // Bestellungen, die noch laufen (nicht abgeholt, Tier nicht im Archiv), schützen den Kunden
    .filter(x => !ordersVonKunde(S, x.k, idx).some(o => ((o.status || 'offen') !== 'abgeholt' && !archiviert(o.tier)) || zahlungOffen(o) || roteKisteAus(o)))
    .sort((a, b) => a.letzte.localeCompare(b.letzte));
}
// Kunde aus der Kundenliste löschen; seine Bestellungen bleiben für Statistik und Ausbeute, aber ohne Name, Telefon, Mail und Notiz.
function kundeAnonymisieren(S, k) {
  let n = 0;
  for (const o of S.bestellungen) if (sameText(o.name, k.name)) { o.name = ANONYM; o.tel = ''; o.mail = ''; o.notiz = ''; o.packNotiz = ''; o.anonym = true; n++; }
  S.kunden = S.kunden.filter(x => x !== k && x.nr !== k.nr);
  return n;
}

// ---------- Mengenprüfung (Blatt "Mengenprüfung") ----------
function mengenpruefung(S, tierName) {
  const t = topfTier(S, tierName);
  if (!t) return null;
  const ords = ordersOfTopf(S, t);
  const pak = ords.reduce((s, o) => s + num(o.pakete), 0);
  const bil = fleischBilanz(S, t, ords);
  const ist = mengeIst(S, t, tierName);
  const rows = ausbeuteArtikel(S).map(a => {
    const y = kapazitaet(S, t, bil, a.name);
    const einzel = ords.reduce((s, o) => s + qty(S, o, a.name) + sortenAdj(S, o, a.name) + ganzMehr(S, o, a.name), 0) + (a.name === BRATEN ? num(bil.braten.bugMager) : 0);
    const ausPak = pak * paketKgArt(S, a.name);
    const ges = einzel + ausPak;
    return { art: a.name, ausbeute: y, ausbeuteStd: a.name === HACK ? yieldArt(S, t, HACK) : y, ist: has(ist[a.name]) ? ist[a.name] : null, einzel, ausPak, gesamt: ges, frei: y - ges, auslastung: y > 0 ? ges / y : null,
      status: y === 0 ? '' : ges > y + 0.001 ? 'reicht nicht' : ges > 0.9 * y ? 'knapp' : 'ok' };
  });
  // Summen für die Gesamtübersicht. Hack zählt mit der normalen Ausbeute – was der Bug/Gulasch fürs Hack hergibt,
  // steckt schon in deren Zeilen (sonst doppelt gezählt). „noch frei“ = geht voraussichtlich in den Hofladen.
  const gruppe = f => {
    const rs = rows.filter(f);
    const aus = rs.reduce((s, r) => s + r.ausbeuteStd, 0), best = rs.reduce((s, r) => s + r.gesamt, 0);
    const mitIst = rs.filter(r => r.ist !== null);
    return { ausbeute: aus, ist: mitIst.length ? mitIst.reduce((s, r) => s + r.ist, 0) : null, einzel: rs.reduce((s, r) => s + r.einzel, 0), ausPak: rs.reduce((s, r) => s + r.ausPak, 0), bestellt: best, frei: aus - best, quote: aus > 0 ? best / aus : null };
  };
  const knochen = r => r.art === SK || r.art === FK;
  const sum = { fleisch: gruppe(r => !knochen(r)), knochen: gruppe(knochen), gesamt: gruppe(() => true) };
  sum.anteilSG = num(sgRechnung(S, t)) > 0 ? sum.gesamt.ausbeute / num(sgRechnung(S, t)) : null;
  sum.schaetz = ords.reduce((s, o) => s + num(schaetzpreis(S, o)), 0);
  const mitEnd = ords.filter(o => has(o.endbetrag));
  sum.endbetrag = mitEnd.reduce((s, o) => s + num(o.endbetrag), 0); sum.mitEnd = mitEnd.length;
  sum.engpass = rows.filter(r => r.status === 'reicht nicht').map(r => r.art);
  sum.knapp = rows.filter(r => r.status === 'knapp').map(r => r.art);
  sum.innereien = [...ORGANE, OCHS].map(n => { const a = art(S, n); const q = ords.reduce((s, o) => s + qty(S, o, n), 0); return q > 0 ? `${fmtNum(q, a && a.einheit === 'Stk' ? 0 : 2)} ${a && a.einheit === 'Stk' ? 'Stk' : 'kg'} ${n}` : ''; }).filter(Boolean);
  return { tier: t, info: tierInfo(S, t), rows, bilanz: bil, summen: sum };
}

// Ist-Werte für die Mengenprüfung (seit 3.7.25, Wunsch Nutzer 11.12.): je Artikel die Summe der in „Kisten & Ladeplan“
// gewogenen kg (Handeingabe „gewogen kg“, ältere Kistenpläne: gewogenes Kistengewicht). Nicht gewogen = kein Eintrag.
function mengeIst(S, t, tierName) {
  let rows = [], f = 1;
  if (t && t.abschluss && Array.isArray(t.abschluss.kisten)) { rows = t.abschluss.kisten; if (has(t.abschluss.anteil)) f = num(t.abschluss.anteil); }
  else if (t && !t.archiv) rows = kistenKontext(S, tierName).rows;
  const out = {};
  for (const k of rows) {
    if (!k || k.art === SONDERKISTE) continue;
    const kg = num(k.kgIst) > 0 ? num(k.kgIst) : !k.hand && kisteGewogen(k) ? num(k.art === OCHS ? k.gew : k.kg) : 0;
    if (kg > 0) out[k.art] = (out[k.art] || 0) + kg * f;
  }
  return out;
}

// Mengenprüfung im Detail (seit 3.7.6, Wunsch Nutzer): alle Bestellungen zu einem Teilstück – wie bestellt, kg einzeln/aus Paketen, Fehlmenge
function mengeArtikelDetail(S, tierName, artName) {
  const t = topfTier(S, tierName); if (!t) return null;
  const ords = ordersOfTopf(S, t), bil = fleischBilanz(S, t, ords), a = art(S, artName), pk = paketKgArt(S, artName);
  const rows = [];
  for (const o of ords) {
    const q = qty(S, o, artName), einzel = q + sortenAdj(S, o, artName) + ganzMehr(S, o, artName), ausPak = num(o.pakete) * pk;
    const sonder = sonderMetzger(S, o).filter(x => x.art === artName);
    if (!(einzel > 0.0005) && !(ausPak > 0.0005) && !sonder.length) continue;
    const po = q > 0 ? portionOf(S, o, artName) : null;
    let wie = '';
    if (q > 0) wie = po && po.stk > 0 ? `${fmtNum(po.stk)} Stk${po.pack ? ' (' + po.text + ')' : ''}` : `${fmtNum(q, 3)} ${a && a.einheit === 'Stk' ? 'Stk' : 'kg'}${po ? ' (' + po.text + ')' : ''}`;
    if (num(o.pakete) > 0 && pk > 0) wie += (wie ? ' + ' : '') + `${fmtNum(o.pakete)} Genusspaket${num(o.pakete) === 1 ? '' : 'e'}`;
    const fehlt = num((bil.fehlt[o.nr] || {})[artName]);
    rows.push({ nr: o.nr, nrT: nrText(o), name: o.name, tier: o.tier, status: o.status || 'offen', wie, einzel, ausPak, gesamt: einzel + ausPak,
      sonder: sonder.map(x => x.wunsch || '').filter(Boolean).join('; '), fehlt, ueberbelegt: !!o.ueberbelegt });
  }
  return { tier: t, art: artName, rows, summe: rows.reduce((s, r) => s + r.gesamt, 0) };
}

// ---------- Metzgerauftrag ----------
function metzgerauftrag(S, tierName, hackKisteKg) {
  const t = topfTier(S, tierName);
  if (!t) return null;
  const ords = ordersOfTopf(S, t);
  const pak = ords.reduce((s, o) => s + num(o.pakete), 0);
  const { hack, gul, braten } = fleischBilanz(S, t, ords);
  if (num(gul.ausBraten) > 0.001) { gul.vorgabe = Math.max(0, r1(gul.vorgabe + gul.ausBraten)); gul.ausBratenTeile = bratenTeile(S).filter(x => x.gulasch).map(x => x.name); }
  // Hackfleisch: Ausbeute + nicht bestelltes Gulasch – oder mehr, wenn mehr bestellt ist (dann Bug auflösen).
  // Separat vorbereitetes Hack (z. B. besonders mager) steht unten bei den Sonderfällen und geht hier ab.
  hack.vorgabe = Math.max(0, roundUp(hack.ausbeuteMitGulasch + hack.ausBug + num(hack.ausSied) - hack.separat));
  const hk = num(hackKisteKg) > 0 ? num(hackKisteKg) : num(S.settings.hackKiste) || 20;
  // gleiche Aufteilung wie im Ladeplan (kein neuer Hack-Kiste für einen kleinen Rest)
  const hTeile = hackAufteilung(hack.vorgabe, hk, num(S.settings.kisteAusnahme) || 25);
  hack.kisten = hTeile.length;
  hack.kistenText = hackKistenText(hTeile);
  const separat = [];
  // Kistennummer je Sonderfall aus dem gespeicherten Kistenplan (seit 3.2.1, Wunsch Nutzer) – wie beim Kommissionieren
  const skAlle = kistenKontext(S, tierName).rows.filter(k => k.art === SONDERKISTE), mitPlan = skAlle.some(k => !k.hand || (k.sonder || []).length);
  for (const o of ords) for (const s of sonderMetzger(S, o)) {
    const a = art(S, s.art);
    const sk = num(s.menge) > 0 && !istOrgan(s.art) ? skAlle.find(k => k.sonder && k.sonder.includes(o.nr + '|' + s.art)) || skAlle.find(k => !k.sonder) || null : null;
    separat.push({ nr: o.nr, nrT: nrText(o), name: o.name, art: s.art, kiste: sk ? sk.nr : null, // ganze Stücke ohne Gewicht (seit 3.2.4, Wunsch Nutzer): der Metzger gibt das ganze Stück, das Gewicht ist nur eine Schätzung
      menge: s.ganz ? s.ganz + ' Stück' : has(s.menge) ? (s.ca ? 'ca. ' + fmtNum(s.menge, 1) : fmtNum(s.menge, 3)) + ' ' + (a ? a.einheit : '') : '', hinweis: s.wunsch });
  }
  const waden = ords.reduce((s, o) => { const p = o.pos && o.pos[BEIN]; return s + (istWade(art(S, BEIN), p) ? num(p.anzahl) : 0) + sonderOf(S, o).filter(x => x.art === BRATEN && x.teil === WADE_TEIL).reduce((z, x) => z + num(x.ganz), 0); }, 0);
  const ochsB = ords.reduce((s, o) => s + qty(S, o, OCHS), 0);
  // Ochsenschwanz: nur „am Stück“ bestellte bleiben ganz (Zeile im Metzgerauftrag), alle anderen schneidet der Metzger wie gewohnt
  const ochsGanzListe = ords.filter(o => qty(S, o, OCHS) > 0 && ochsGanz(S, o)).map(o => ({ nr: o.nr, nrT: nrText(o), name: o.name, stk: qty(S, o, OCHS) }));
  const ochs = { bestellt: ochsB, vorhanden: (has(S.settings.ochsStk) ? num(S.settings.ochsStk) : 1) * topfN(t), ganz: ochsGanzListe.reduce((s, x) => s + x.stk, 0), ganzListe: ochsGanzListe };
  // „davon bestellt“ (seit 3.3.2): was aus den Hack-/Gulasch-Kisten an die Bestellungen geht – einzeln + aus Paketen,
  // OHNE Sonderwünsche (die bereitet der Metzger separat vor, sie stecken auch nicht in der Vorgabe oben)
  const ausKiste = name => ords.reduce((s, o) => s + Math.max(0, qty(S, o, name) - specSum(S, o, name)), 0) + pak * paketKgArt(S, name);
  hack.bestelltKiste = ausKiste(HACK); gul.bestelltKiste = ausKiste(GULASCH);
  gul.mitSonder = ords.some(o => specSum(S, o, GULASCH) > 0.001);
  // Rouladen-Anzahl (seit 3.7.22, Wunsch Nutzer 11.12.): Stück wie bestellt, nach kg bestellte über das Stückgewicht, dazu die Pakete
  const ra = art(S, ROUL), rG = ra && num(ra.stueckG) > 0 ? num(ra.stueckG) : 200;
  const roulKg = ords.reduce((s0, o) => s0 + qty(S, o, ROUL), 0) + pak * paketKgArt(S, ROUL);
  const roulStk = ords.reduce((s0, o) => { const p = o.pos && o.pos[ROUL]; if (!p) return s0; return s0 + (num(p.anzahl) > 0 ? num(p.anzahl) : Math.ceil(qty(S, o, ROUL) * 1000 / rG - 0.01)); }, 0)
    + pak * paketListe(S).filter(x => x.art === ROUL).reduce((s0, x) => s0 + num(x.anzahl), 0);
  const rouladen = { stk: roulStk, kg: roulKg };
  return { tier: t, anzahl: ords.length, pakete: pak, hack, gulasch: gul, separat, rouladen, mitPlan, waden, ochs, wadeBraten: num(braten.ausWade), usRouladen: usRouladen(S, t), usZuRouladen: num(braten.zuRouladen), bugMager: num(braten.bugMager), fettSied: num(hack.fettSied), siedInsHack: num(hack.ausSied) };
}

// ---------- Packplan (Makro PackplanFuer) ----------
// Diese Artikel kommen immer in genau eine eigene Kiste (sortenrein) – geht in der Praxis immer auf
const EINE_KISTE = ['Rouladen', 'Steak', 'Rostbraten', 'Beinscheiben', 'Suppenknochen (SK)', 'Soßenknochen (FK)'];
function mischGruppe(a) {
  if (a === 'Filet' || a === 'Braten' || a === 'Tafelspitz') return 2;
  return 0;
}
function kisteGruppe(items) {
  let g = -1;
  for (const it of items) {
    const g1 = mischGruppe(it.art);
    if (g1 === 0) return 0;
    if (g === -1) g = g1; else if (g !== g1) return 0;
  }
  return g === -1 ? 0 : g;
}
const kistenTxt = items => items.map(i => i.art === OCHS ? `${OCHS} ${fmtNum(i.kg)} Stk${i.info ? ' (' + i.info + ')' : ''}` : `${i.art}${i.info ? ' (' + i.info + ')' : ''} ~${Math.round(i.kg)} kg`).join(' + ');
// Abholgruppe: aktive Tiere mit demselben Abholtermin werden gemeinsam geholt (ein Ladeplan, eine Kistennummerierung, ein Metzgerauftrag)
function abholGruppe(S, tierName) {
  const t = tier(S, tierName);
  if (!t) return [];
  if (t.archiv || !t.abhol) return [t.name];
  const g = S.tiere.filter(x => !x.archiv && x.abhol === t.abhol);
  return g.sort((a, b) => String(a.schlacht || '').localeCompare(String(b.schlacht || '')) || S.tiere.indexOf(a) - S.tiere.indexOf(b)).map(x => x.name);
}
const PP_BIG = 100000;
// ---------- Kommissionieren mit Ist-Gewicht (seit 3.1, Wunsch Nutzer) ----------
// Jede Pick-Zeile wird gewogen (Summe der Teile der Zeile, z. B. 6 Steaks zusammen); Hack und Innereien sind vorgepackt → nur abhaken.
// Abweichung über der Toleranz (Standard ±35 %, bis 3.7.2 ±15 %) braucht einen Vermerk an der Bestellung (Standard seit 3.7.3: ±35 %). Preis bleibt bei der Waage beim Abholen –
// die Ist-Gewichte sind für die Ausbeute-Statistik und die Referenz-Einzelgewichte.
const ohneWiegen = name => name === HACK || istOrgan(name);
const kommToleranz = S => (has(S.settings.kommToleranz) ? num(S.settings.kommToleranz) : 35) / 100;
const mitStueck = (S, name) => name === OCHS || (art(S, name) && num(art(S, name).stueckG) > 0 && !(num(art(S, name).beutelG) > 0));
function stkSoll(S, p) {
  if (p.einheit === 'Stk') return Math.round(num(p.menge));
  const a = art(S, p.art);
  if (!a || !mitStueck(S, p.art)) return null;
  return Math.max(1, Math.round(num(p.menge) * 1000 / num(a.stueckG)));
}
// Abweichung Ist zu Soll (Anteil); bei Stück-Artikeln zählt die Stückzahl
function kommAbweichung(S, p, ist) {
  if (p.einheit === 'Stk') return num(p.menge) > 0 ? Math.abs(num(ist.stk) - num(p.menge)) / num(p.menge) : 0;
  return num(p.menge) > 0 ? Math.abs(num(ist.kg) - num(p.menge)) / num(p.menge) : 0;
}
function kommSetzen(S, o, p, ist) {
  o.komm = o.komm || {};
  const e = { kg: has(ist.kg) ? r3(num(ist.kg)) : null, stk: has(ist.stk) ? num(ist.stk) : null, soll: p.menge, einheit: p.einheit, art: p.art, kiste: p.kiste, zeit: new Date().toISOString() };
  if (ist.vermerk) e.vermerk = String(ist.vermerk).trim();
  if (ist.ok) e.ok = true;
  o.komm[p.key] = e;
  if (o.spaeter && o.spaeter[p.key]) spaeterSetzen(o, p.key, '', false); // jetzt drin → nicht mehr „später“
  wertAktualisieren(S, o, true);
  // Statistik: als Erfassung beim Tier der Bestellung (ersetzt die Karte „Ausbeute wiegen“)
  const t = tier(S, o.tier);
  if (t) {
    const k = 'K' + o.nr + '|' + p.key;
    t.erfassung = (t.erfassung || []).filter(x => x.key !== k);
    if (p.wiegen && num(e.kg) > 0) t.erfassung.push({ art: p.art, teil: '', kg: e.kg, nr: o.nr, key: k, zeit: e.zeit });
  }
}
function kommLoeschen(S, o, p) {
  if (o.komm) delete o.komm[p.key];
  wertAktualisieren(S, o, true);
  const t = tier(S, o.tier); if (t && t.erfassung) t.erfassung = t.erfassung.filter(x => x.key !== 'K' + o.nr + '|' + p.key);
}
// Teilen/Verschieben beim Kommissionieren (seit 3.7.11, Wunsch Nutzer 27.11.): schon gewogene/abgehakte Zeilen der Bestellung
// verwerfen (arten = nur diese Artikel, sonst alle) – samt Erfassung beim Tier; die Ware muss am neuen Termin neu gewogen werden
function kommEntfernen(S, o, arten) {
  if (!o || !o.komm) return 0;
  const set = arten ? new Set(arten) : null; let n = 0;
  const nn = [...new Set([o.tier].concat(tier(S, o.tier) && !tier(S, o.tier).archiv ? abholGruppe(S, o.tier) : []))];
  for (const [key, e] of Object.entries(o.komm)) {
    if (set && !(e && set.has(e.art))) continue;
    delete o.komm[key]; n++;
    for (const tn of nn) { const t = tier(S, tn); if (t && t.erfassung) t.erfassung = t.erfassung.filter(x => x.key !== 'K' + o.nr + '|' + key); }
  }
  if (!Object.keys(o.komm).length) delete o.komm;
  wertAktualisieren(S, o, true);
  return n;
}
// ganze Bestellung auf ein anderes Ziel (Tier, Termin ohne Tier, Warteliste) – Nummer bleibt (seit 3.7.11 auch beim Kommissionieren)
// seit 3.7.30 (Stresstest 11.12.): Bestellung im Formular auf „offen“ und auf ein anderes Tier/einen anderen Termin gelegt →
// Gewogenes vom alten Tier verwerfen wie bei „Ganz auf anderen Termin“ (vorher standen beim neuen Tier alle Zeilen schon auf erledigt).
// alt = gespeicherte Fassung (noch beim alten Tier), o = Formular-Fassung. Gleiche Abholung (Topf) = gleiche Kisten → nichts verwerfen.
function formUmzugAufraeumen(S, alt, o) {
  if (!alt || (o.status || 'offen') !== 'offen' || zielVon(alt) === zielVon(o)) return false;
  const tA = tier(S, alt.tier);
  if (tA && !tA.archiv && abholGruppe(S, alt.tier).some(n => sameText(n, o.tier))) return false;
  const hatte = !!(alt.komm && Object.keys(alt.komm).length);
  kommEntfernen(S, alt);
  delete o.komm; delete o.innOk; delete o.hackOk; delete o.spaeter; delete o.fehltBeimPacken;
  return hatte;
}
function bestellungVerschieben(S, o, ziel) {
  kommEntfernen(S, o);
  o.lagerOrt = ''; o.lagerPlatz = ''; delete o.innOk; delete o.hackOk;
  zielSetzen(o, ziel); o.rang = nextRang(S); delete o.ueberbelegt;
  if (!preisBleibtFest(S, o)) delete o.preisFest;
  terminBinden(S);
  return o;
}
// Gepackte, nicht abgeholte Bestellung auflösen (seit 3.7.30, Wunsch Nutzer 11.12.: Kunde kommt nicht oder überlegt es sich anders).
// ziel leer = Bestellung löschen, sonst neu terminieren (wieder offen, Nummer bleibt). Die gepackte Ware geht an den Hofladen:
// Tier noch nicht abgeschlossen → sie zählt wieder als Rest in den Kisten (kommt beim „Tier abschließen“ zum Hofladen);
// Tier schon abgeschlossen → sie wird sofort unter Hofladen eingetragen (mit den gewogenen Mengen). Ergebnis: Anzahl Hofladen-Einträge.
function bestellungAufloesen(S, o, ziel) {
  const t = tier(S, o.tier), archiv = !!(t && t.archiv); let n = 0;
  if (archiv) {
    for (const e of Object.values(o.komm || {})) {
      const a = e && e.art ? art(S, e.art) : null; if (!a) continue;
      const stkEh = e.einheit === 'Stk', kg = num(e.kg), stk = num(e.stk);
      const rest = stkEh ? (stk || num(e.soll)) : r3(kg || num(e.soll));
      if (!(rest > 0)) continue;
      S.hofladen.push({ datum: todayISO(), tier: t.name, kiste: 'Nr. ' + nrText(o), art: e.art, rest, einheit: stkEh ? 'Stk' : 'kg', ...(stk && !stkEh ? { stk } : {}), ...(stkEh && kg ? { kg } : {}), paeckchen: true }); n++;
    }
    delete o.komm; // Statistik des abgeschlossenen Tiers bleibt (die Ware gab es ja)
  }
  if (!ziel) { kommEntfernen(S, o); S.letzteNr = Math.max(num(S.letzteNr), num(o.nr)); S.bestellungen = S.bestellungen.filter(x => x !== o); return n; }
  statusSetzen(S, o, 'offen'); delete o.spaeter;
  bestellungVerschieben(S, o, ziel);
  return n;
}
// Innereien wie Hack (seit 3.4.4, Wunsch Nutzer): Häkchen auf dem Innereien-Zettel = dort verpackt, liegt am Lagerplatz Innereien;
// die Pick-Zeile wird beim Kommissionieren eigenständig abgehakt (vorher waren beide gekoppelt → Zeile stand schon auf erledigt)
function innPickAbgleich() { /* seit 3.4.4 ohne Wirkung (keine Kopplung mehr) */ }
function innOkUmschalten(S, o) { if (o.innOk) delete o.innOk; else o.innOk = true; }
// Artikel auf später (seit 3.7.15, Wunsch Nutzer 08.12.): o.spaeter[Pick-Schlüssel] = Artikelname. Typisch Knochen: liegen hinten im
// Auto (vorne links) und werden beim Abholen im Laden dazugeholt. Die Bestellung wird ohne diese Zeilen gepackt; Zettel, Abholliste und
// Abholen zeigen „beim Abholen dazu“. Wird die Zeile doch noch gewogen/abgehakt, ist „später“ erledigt.
function spaeterSetzen(o, key, artName, wert) { o.spaeter = o.spaeter || {}; if (wert) o.spaeter[key] = artName || true; else delete o.spaeter[key]; if (!Object.keys(o.spaeter).length) delete o.spaeter; }
const spaeterOffen = o => Object.keys((o && o.spaeter) || {}).filter(k => !((o.komm || {})[k]));
const spaeterArtikel = o => spaeterOffen(o).map(k => typeof o.spaeter[k] === 'string' ? o.spaeter[k] : k.split('|').slice(1).join('|'));
const beimAbholenDazu = o => !!o && (o.status || 'offen') !== 'abgeholt' && spaeterOffen(o).length > 0;
const kommVermerke = o => Object.values(o.komm || {}).filter(e => e.vermerk).map(e => `${e.art}: ${e.vermerk}`);

// ---------- Hofladen-Päckchen beim Kommissionieren (seit 3.1) ----------
// Was nach allen Bestellungen in den Kisten übrig ist, wird vakuumiert und gewogen; Lagerplatz Kühlhaus-Kiste je Päckchen.
const HOF_REGELN = {
  Beinscheiben: { r: 'stk', n: 1 }, Rostbraten: { r: 'stk', n: 2 }, Steak: { r: 'stk', n: 2 }, Rouladen: { r: 'stk', n: 4 },
  Braten: { r: 'kg', von: 1, bis: 1.5 }, Tafelspitz: { r: 'kg', von: 1.5, bis: 2 }, Filet: { r: 'halb' }, 'Gulasch geschnitten': { r: 'kg', von: 1, bis: 1 },
  Siedfleisch: { r: 'kg', von: 1, bis: 1.5 }, Ochsenschwanz: { r: 'ganz' }, 'Suppenknochen (SK)': { r: 'kiste' }, 'Soßenknochen (FK)': { r: 'kiste' }
};
function hofRegel(S, name) { const x = (S.settings.hofPack || {})[name]; return Object.assign({}, HOF_REGELN[name] || { r: 'kg', von: 1, bis: 1.5 }, x || {}); }
function hofRegelText(S, name) {
  const g = hofRegel(S, name);
  let t = g.r === 'stk' ? `je ${fmtNum(g.n)} Stück vakuumieren` : g.r === 'kg' ? (num(g.von) === num(g.bis) ? `je ${fmtNum(g.von, 2)} kg vakuumieren` : `je ${fmtNum(g.von, 2)}–${fmtNum(g.bis, 2)} kg vakuumieren, Reste kleiner`)
    : g.r === 'ganz' ? 'ganz lassen, vakuumieren' : g.r === 'halb' ? 'ganze Stücke halbieren, vakuumieren' : 'bleibt in der Kiste';
  if (name === BRATEN) t += ' · Teilstück angeben · Bürgermeisterstück ganz (oder Rest)';
  return t;
}
// Träger der Hofladen-Daten: Tier bzw. bei gemeinsamer Abholung das erste Tier des Topfs
function hofTraeger(S, tierName) { const c = kistenKontext(S, tierName); return c.topf ? tier(S, c.t.glieder[0]) : tier(S, tierName); }
function hofListe(S, tierName) {
  const T = hofTraeger(S, tierName); if (!T) return [];
  const packs = T.hofPacks || [], fertig = T.hofFertig || {};
  // Kisten von Hand (seit 3.7): Rest geschätzt (ohne Menge: unbekannt → trotzdem anzeigen), Zeilen derselben Kiste + Artikel zusammen
  const out = [];
  for (const c of kistenCalc(S, tierName)) {
    if (c.k.art === HACK || c.k.art === SONDERKISTE || istOrgan(c.k.art) || c.k.leer) continue;
    if (!(c.rest > 0.05) && !(c.hand && c.ohneMenge) && !(c.restStk > 0)) continue;
    const key = c.k.nr + '|' + c.k.art, pk = packs.filter(x => x.key === key);
    const da = out.find(x => x.key === key);
    if (da) { da.rest = da.rest === null || c.rest === null ? null : da.rest + c.rest; if (has(c.restStk)) da.restStk = num(da.restStk) + c.restStk; if (c.k.teil && !da.teile.includes(c.k.teil)) da.teile.push(c.k.teil); continue; }
    out.push({ key, kiste: c.k.nr, art: c.k.art, rest: c.rest, restStk: has(c.restStk) ? c.restStk : null, teile: c.k.teil ? [c.k.teil] : [], einheit: c.einheit, platz: c.k.platz || '', regel: hofRegel(S, c.k.art), regelText: hofRegelText(S, c.k.art),
      packs: pk, kg: pk.reduce((s, x) => s + num(x.kg), 0), fertig: !!fertig[key] });
  }
  return out;
}
function hofPackDazu(S, tierName, key, p) {
  const T = hofTraeger(S, tierName); if (!T) return null;
  T.hofPacks = T.hofPacks || [];
  const id = (T.hofPacks.reduce((m, x) => Math.max(m, num(x.id)), 0) || 0) + 1;
  const [kiste, ...an] = key.split('|'), artName = an.join('|');
  const e = { id, key, kiste: +kiste, art: artName, teil: p.teil || '', kg: has(p.kg) ? r3(num(p.kg)) : null, stk: has(p.stk) ? num(p.stk) : null, kh: has(p.kh) && num(p.kh) > 0 ? num(p.kh) : null, zeit: new Date().toISOString() };
  T.hofPacks.push(e);
  if (num(e.kg) > 0 && !ohneWiegen(artName)) { T.erfassung = T.erfassung || []; T.erfassung.push({ art: artName, teil: '', kg: e.kg, nr: 0, key: 'H' + id, zeit: e.zeit }); }
  return e;
}
function hofPackWeg(S, tierName, id) {
  const T = hofTraeger(S, tierName); if (!T) return;
  T.hofPacks = (T.hofPacks || []).filter(x => x.id !== id);
  T.erfassung = (T.erfassung || []).filter(x => x.key !== 'H' + id);
}
function hofFertigSetzen(S, tierName, key, wert) { const T = hofTraeger(S, tierName); if (!T) return; T.hofFertig = T.hofFertig || {}; if (wert) T.hofFertig[key] = true; else delete T.hofFertig[key]; }
// Vorauswahl Kühlhaus-Kiste: wie beim letzten Päckchen desselben Artikels
function hofLetzteKiste(S, tierName, artName) { const T = hofTraeger(S, tierName); const l = (T && T.hofPacks || []).filter(x => x.art === artName && x.kh).pop(); return l ? l.kh : null; }

// ---------- Referenz-Einzelgewichte aus den Ist-Werten (seit 3.1) ----------
// g je Stück aus allen gewogenen Zeilen mit Stückzahl (Bestellungen und Hofladen-Päckchen, auch Archiv)
function kommReferenz(S) {
  const r = {};
  const dazu = (name, kg, stk) => { if (!(num(kg) > 0) || !(num(stk) > 0) || !mitStueck(S, name)) return; const x = r[name] = r[name] || { kg: 0, stk: 0, n: 0 }; x.kg += num(kg); x.stk += num(stk); x.n++; };
  for (const o of S.bestellungen) for (const e of Object.values(o.komm || {})) if (e.einheit !== 'Stk' || e.art === OCHS) dazu(e.art, e.kg, e.stk);
  for (const t of S.tiere || []) for (const p of t.hofPacks || []) dazu(p.art, p.kg, p.stk);
  for (const x of Object.values(r)) x.g = x.stk > 0 ? x.kg * 1000 / x.stk : 0;
  return r;
}

// Hack-Kisten (seit 3.0.3, Wunsch Nutzer): jede Kiste auf hk kg (20 kg) füllen. Eine weitere Kiste wird nur angefangen,
// wenn der Rest nicht mehr auf die vollen Kisten passt, ohne dass eine über „max“ (25 kg) kommt –
// bei 4 vollen Kisten also erst, wenn noch mehr als 20 kg offen sind. Sonst wird der Rest gleichmäßig auf die vollen Kisten verteilt.
function hackAufteilung(kg, hk, max) {
  if (!(kg > 0.05) || !(hk > 0)) return [];
  max = Math.min(30, Math.max(max || 25, hk + 5)); // normal 20 → bis 25 kg; überladen (z. B. 24) → bis 29 kg, höchstens 30
  const voll = Math.floor((kg + 1e-9) / hk), rest = kg - voll * hk;
  if (voll === 0) return [kg];
  if (rest < 0.05) return Array(voll).fill(hk);
  if (kg <= voll * max + 1e-9) return Array(voll).fill(kg / voll); // Rest auf die vollen Kisten verteilen
  return Array(voll).fill(hk).concat([rest]);
}
function hackKistenText(teile) {
  const g = [];
  for (const w of teile.map(x => r1(x))) { const l = g[g.length - 1]; if (l && l.w === w) l.n++; else g.push({ w, n: 1 }); }
  return g.map(x => `${x.n} × ${fmtNum(x.w)} kg`).join(' + ');
}
const SONDERKISTE = 'Sonderfälle (beschriftet)';
const SONDER_MAX = 30; // Kiste mit Sonderfällen: höchstens 30 kg
// Sonderfälle einer Bestellung als Teile (ganze Bestellung, wenn sie in eine Kiste passt, sonst je Artikel)
function sonderTeile(S, ords) {
  const T = [];
  ords.forEach((o, k) => {
    const L = sonderMetzger(S, o).filter(s => { const a = art(S, s.art); return a && a.einheit === 'kg' && num(s.menge) > 0 && !istOrgan(s.art); })
      .map(s => ({ key: o.nr + '|' + s.art, nr: o.nr, nrT: nrText(o), kg: num(s.menge) }));
    if (!L.length) return;
    const sum = L.reduce((x, s) => x + s.kg, 0);
    const gruppen = sum <= SONDER_MAX + 0.001 ? [L] : [];
    if (!gruppen.length) for (const s of L.sort((a, b) => b.kg - a.kg)) {
      let g = gruppen.find(g => g.reduce((x, y) => x + y.kg, 0) + s.kg <= SONDER_MAX + 0.001);
      if (!g) { g = []; gruppen.push(g); }
      g.push(s);
    }
    for (const g of gruppen) T.push({ need: k + 1, nr: o.nr, nrT: nrText(o), kg: g.reduce((x, y) => x + y.kg, 0), keys: g.map(s => s.key) });
  });
  return T;
}
function sonderItem(c) { let it = c.items.find(i => i.art === SONDERKISTE); if (!it) { it = { art: SONDERKISTE, kg: 0, info: '', sonder: [], nrn: [] }; c.items.push(it); } return it; }
function sonderVerteilen(S, ords, C, maxKg, warn) {
  const T = sonderTeile(S, ords);
  const hatHack = c => c.items.some(i => i.art === HACK);
  let eigene = 0;
  for (const p of T) {
    // 1) normale Kiste, die bei dieser Bestellung schon in Gebrauch ist (need ≤ Bestellung), mit Platz bis zur normalen Füllgrenze
    let best = null;
    for (const c of C) {
      if (hatHack(c) || c.nurSonder || c.need > p.need) continue;
      const neuItem = !c.items.some(i => i.art === SONDERKISTE);
      if (neuItem && c.items.length >= 3) continue;
      if (c.w + p.kg > maxKg + 0.001) continue;
      if (!best || c.need > best.need || (c.need === best.need && c.w < best.w)) best = c; // die zuletzt geöffnete Kiste zuerst
    }
    // 2) sonst eine eigene Sonderfälle-Kiste mit Platz (bis 30 kg), 3) sonst eine neue
    if (!best) best = C.find(c => c.nurSonder && c.w + p.kg <= SONDER_MAX + 0.001) || null;
    if (!best) { best = { items: [], w: 0, need: p.need, nurSonder: true }; C.push(best); eigene++; }
    const it = sonderItem(best);
    it.kg = r1(it.kg + p.kg); it.sonder.push(...p.keys); if (!it.nrn.includes(p.nrT || p.nr)) it.nrn.push(p.nrT || p.nr);
    it.info = 'Nr. ' + it.nrn.join(', ');
    best.w += p.kg;
    if (p.need < best.need) best.need = p.need;
    if (p.kg > SONDER_MAX + 0.001) warn.push(`Sonderfall Nr. ${p.nrT || p.nr}: ein Stück mit ca. ${fmtNum(p.kg, 1)} kg – Kiste über ${SONDER_MAX} kg.`);
  }
  return eigene;
}

// ---------- Kisten ----------
// Kistenzeilen eines Tiers – bei einem Topf die gemeinsamen Zeilen (k.tier = „Hanni + Hias“)
function kistenRows(S, tierName) {
  return S.kisten.filter(k => k.tier === tierName || keyNamen(k).includes(tierName)).map((k, i) => ({ k, i })).sort((a, b) => a.k.nr - b.k.nr || a.i - b.i).map(x => x.k);
}
function kistenZuruecksetzen(S, namen) {
  const nn = namen.flatMap(n => String(n).split(TOPF_SEP));
  S.kisten = S.kisten.filter(k => !keyNamen(k).some(n => nn.includes(n)));
  for (const n of nn) delete S.packplaene[n];
}
const kistenGewogenAnzahl = (S, namen) => { const nn = namen.flatMap(n => String(n).split(TOPF_SEP)); return S.kisten.filter(k => keyNamen(k).some(n => nn.includes(n)) && kisteGewogen(k)).length; };
const kistenTiere = S => [...new Set(S.kisten.flatMap(keyNamen))];
// seit 3.1.1 (Wunsch Nutzer): sobald kommissioniert wird (erste gewogene/abgehakte Zeile, gepackte Bestellung oder Hofladen-Päckchen),
// ist der Kistenplan des Tiers bzw. Topfs gesperrt – kein Neuberechnen/Zurücksetzen, kein automatisches Umplanen
function kommissionierBegonnen(S, namen) {
  const nn = [...new Set(namen.flatMap(n => String(n).split(TOPF_SEP)).flatMap(n => tier(S, n) && !tier(S, n).archiv ? abholGruppe(S, n) : [n]))];
  if (S.bestellungen.some(o => nn.includes(o.tier) && (Object.keys(o.komm || {}).length || o.status === 'gepackt' || o.status === 'abgeholt'))) return true;
  return nn.some(n => ((tier(S, n) || {}).hofPacks || []).length > 0);
}
// Zu welchen Bestellungen gehören die Kisten eines Tiers? Gemeinsame Kisten (Topf) → alle Bestellungen des Topfs
function kistenKontext(S, tierName) {
  const rows = kistenRows(S, tierName);
  const key = (rows.find(k => String(k.tier).includes(TOPF_SEP)) || {}).tier;
  // seit 3.7.5: direkt ausgelieferte Bestellungen (beim Metzger extra gerichtet, o.ohneKisten) bekommen nichts aus den Kisten
  const ausKisten = o => !o.ohneKisten;
  if (key) { const t = topfAus(S, key.split(TOPF_SEP)); const alle = ordersOfTopf(S, t); return { t, ords: alle.filter(ausKisten), ordsAlle: alle, rows: rows.filter(k => k.tier === key), key, topf: !!(t && t.glieder) }; }
  const t = tier(S, tierName);
  const alle = t ? ordersOfTier(S, t.name) : [];
  return { t, ords: alle.filter(ausKisten), ordsAlle: alle, rows, key: tierName, topf: false };
}
// Menge je Genusspaket (feste Zusammensetzung aus den Einstellungen)
function anteilJePaket(S, t, artName) { return paketKgArt(S, artName); }
// Berechnung Kistenblatt: je Zeile Start, Bedarf, verplant, Rest
function kistenCalc(S, tierName) {
  const { t, rows, ords } = kistenKontext(S, tierName);
  if (handModus(rows)) return kistenCalcHand(S, tierName, rows, ords);
  const pak = ords.reduce((s, o) => s + num(o.pakete), 0);
  const startMap = {};
  return rows.map(k => {
    const start = startMap[k.art] || 0;
    startMap[k.art] = start + num(k.kg);
    const anteil = t ? anteilJePaket(S, t, k.art, true) : 0;
    const bedarf = ords.reduce((s, o) => s + qty(S, o, k.art) - specSum(S, o, k.art), 0) + pak * anteil;
    // Sonderfälle-Kisten gehören ganz den Kunden (beschriftet) – kein Rest (seit 3.4.2; vorher stand das volle Gewicht als „Rest“)
    const sk = k.art === SONDERKISTE;
    const verplant = sk ? num(k.kg) : Math.max(0, Math.min(start + num(k.kg), bedarf) - start);
    const a = art(S, k.art);
    const sonderInhalt = k.art === SONDERKISTE ? ords.flatMap(o => sonderMetzger(S, o).filter(s => num(s.menge) > 0 && !istOrgan(s.art) && (!k.sonder || k.sonder.includes(o.nr + '|' + s.art))).map(s => `Nr. ${nrText(o)}: ${s.art} ${fmtNum(s.menge, 3)} ${(art(S, s.art) || {}).einheit || 'kg'}${s.wunsch ? ' ' + s.wunsch : ''}`)).join(' · ') : '';
    return { k, start, anteil, bedarf: sk ? num(k.kg) : bedarf, verplant, rest: num(k.kg) - verplant, einheit: a ? a.einheit : '', teile: sonderInhalt || (k.info ? k.info : a && k.art !== HACK ? a.teile : '') };
  });
}
// ---------- Kisten von Hand (seit 3.7, Wunsch Nutzer 26.11. nach dem ersten echten Abholtermin) ----------
// Beim Metzger ist keine Zeit zum Wiegen, die automatische Verteilung passte nicht. Der Nutzer füllt die Kisten selbst
// (Gleichartiges zusammen, Sonderfälle der Reihe nach), trägt Zeile für Zeile ein „Kiste 1 – 1 Filet“, „Kiste 1 – 2 Rolle“ …
// und teilt danach jeder Kiste einen Platz im Auto zu. Kistenzeile: { hand: true, nr, art, menge, einh, teil (Braten), platz,
// leer (beim Kommissionieren „Kiste leer“), sonder (Sonderfälle-Kiste: [„nr|Artikel“]) }. k.kg = geschätzte kg (für Hofladen-Rest,
// Hack-Zettel, Archiv) – nicht gewogen.
const istHandZeile = k => !!(k && k.hand);
const handModus = rows => rows.length > 0 && rows.every(istHandZeile);
// Zählweise je Artikel: Stück (Steak, Rouladen, Rostbraten, Beinscheiben, Filet/Tafelspitz ganz, Braten-Teilstücke, Ochsenschwanz),
// Beutel (SK/FK), sonst kg (geschätzt)
function handEinheit(S, name) {
  if (name === SONDERKISTE) return '';
  const a = art(S, name); if (!a) return 'kg';
  if (num(a.beutelG) > 0) return 'Btl';
  if (name === BRATEN || a.einheit === 'Stk' || num(a.ganzeStuecke) > 0 || num(a.stueckG) > 0) return 'Stk';
  return 'kg';
}
// stückweise zuteilen (ganze Stücke werden nie zerrissen): Artikel mit Stückgewicht und Stk-Artikel
const handStueckweise = (S, name) => name === OCHS || (handEinheit(S, name) === 'Stk' && name !== BRATEN && !(num((art(S, name) || {}).ganzeStuecke) > 0));
// geschätzte kg einer Kistenzeile (Stk-Artikel wie Ochsenschwanz: in Stück, wie qty)
function handKg(S, k, tierName) {
  const n = num(k.menge); if (!(n > 0) || k.art === SONDERKISTE) return 0;
  const a = art(S, k.art); if (!a) return n;
  const e = k.einh || handEinheit(S, k.art);
  if (a.einheit === 'Stk') return n;
  if (e === 'kg') return n;
  if (e === 'Btl') return n * num(a.beutelG) / 1000;
  if (k.art === BRATEN) { const g = k.teil ? ganzStueckKg(S, tierName, BRATEN, k.teil) : null; return n * (g ? g.kg : 1.5); }
  if (num(a.ganzeStuecke) > 0 && !(num(a.stueckG) > 0 && handStueckweise(S, k.art))) { const g = ganzStueckKg(S, tierName, k.art); return n * (g ? g.kg : 1); }
  return n * num(a.stueckG) / 1000;
}
function handZeileText(S, k) {
  if (k.art === SONDERKISTE) return 'Sonderfälle' + (k.sonder && k.sonder.length ? ` (${k.sonder.length})` : '') + (k.info ? ' – ' + k.info : '');
  const e = k.einh || handEinheit(S, k.art), n = num(k.menge);
  return `${n > 0 ? fmtNum(n, e === 'kg' ? 1 : 0) + ' ' + (e === 'kg' ? 'kg' : e === 'Btl' ? 'Btl' : 'Stk') + ' ' : ''}${k.art}${k.teil ? ' ' + k.teil : ''}${k.info ? ' – ' + k.info : ''}${num(k.kgIst) > 0 ? ` (gewogen ${fmtNum(k.kgIst, 1)} kg)` : ''}`;
}
// Nutzer-Eingabe übernehmen: Einheit + geschätzte kg neu rechnen
function handZeileRechnen(S, k, tierName) {
  if (k.art === SONDERKISTE) { k.einh = ''; k.kg = 0; delete k.teil; k.sonder = k.sonder || []; return k; }
  delete k.sonder;
  k.einh = handEinheit(S, k.art);
  if (k.teil && !teilAuswahl(S, k.art).length) delete k.teil;
  // seit 3.7.19 (Fehler Nutzer 10.12.): neue Zeile ist erst Braten (Hochrippe) – auf Siedfleisch umgestellt blieb „Hochrippe“ hängen
  if (k.teil && k.art !== BRATEN && !teilAuswahl(S, k.art).includes(k.teil)) delete k.teil;
  // Kistengewicht freiwillig (Wunsch Nutzer 26.11.): gewogen → k.kg = Gewicht, zählt (Hack/SK/FK) für die Ausbeute-Statistik
  const ist = num(k.kgIst) > 0 ? num(k.kgIst) : 0;
  if (k.art === OCHS) { k.kg = r3(handKg(S, k, tierName)); k.gew = ist || null; k.gewogen = !!ist; }
  else { k.kg = ist ? r3(ist) : r3(handKg(S, k, tierName)); k.gewogen = !!ist; }
  k.plan = null;
  return k;
}
function handNeueZeile(S, tierKey, nr, artName) {
  const id = S.kisten.reduce((m, k) => Math.max(m, k.id || 0), 0) + 1;
  const name = artName || BRATEN;
  const k = { id, hand: true, tier: tierKey, nr, art: name, menge: name === HACK ? (num(S.settings.hackKiste) || 20) : null, platz: '', info: '', ...(name === BRATEN && bratenTeile(S).length ? { teil: bratenTeile(S)[0].name } : {}) };
  S.kisten.push(handZeileRechnen(S, k, String(tierKey).split(TOPF_SEP)[0]));
  return k;
}
// alten (automatischen) Kistenplan auf Kisten von Hand umstellen: Nummer, Artikel, Platz bleiben; Menge aus den kg geschätzt
function handUmstellen(S, tierName) {
  const ctx = kistenKontext(S, tierName);
  for (const k of ctx.rows) {
    if (k.hand) continue;
    const warGewogen = k.art !== SONDERKISTE && kisteGewogen(k);
    if (warGewogen) k.kgIst = k.art === OCHS ? num(k.gew) : num(k.kg); // gewogene kg bleiben als freiwilliges Gewicht
    k.hand = true;
    if (k.art !== SONDERKISTE) {
      const a = art(S, k.art), e = handEinheit(S, k.art), kg = num(k.kg);
      k.menge = !(kg > 0) ? null : a && a.einheit === 'Stk' ? Math.round(kg) : e === 'kg' ? r2(kg) : e === 'Btl' ? Math.max(1, Math.round(kg * 1000 / num(a.beutelG))) :
        handStueckweise(S, k.art) ? Math.max(1, Math.round(kg * 1000 / num(a.stueckG))) : k.art === BRATEN ? null : Math.max(1, Math.round(kg / ((ganzStueckKg(S, tierName, k.art) || { kg: 1 }).kg || 1)));
      if (k.art === BRATEN) k.teil = '';
    }
    k.einh = handEinheit(S, k.art); k.plan = null; k.gewogen = false;
    if (k.art === SONDERKISTE) { k.kg = 0; k.sonder = k.sonder || []; }
    else if (warGewogen || has(k.menge)) handZeileRechnen(S, k, tierName);
    else k.kg = r3(num(k.kg)); // Braten ohne Menge: Planwert als Schätzung für den Rest
  }
  for (const n of abschlussNamen(S, tierName)) delete S.packplaene[n];
}
// bei: Bestell-Nr., bei der die Kiste leer wurde – diese Bestellung behält ihre Zeile aus der Kiste
function kisteLeerSetzen(S, tierName, nr, artName, wert, bei) {
  for (const k of kistenKontext(S, tierName).rows) if (k.hand && k.nr === nr && k.art === artName) { if (wert) { k.leer = true; if (bei) k.leerBei = bei; } else { delete k.leer; delete k.leerBei; } }
}
// Zuteilung: welche Bestellung nimmt aus welcher Kiste wie viel. Der Reihe nach wie bisher (zuerst alle Genusspakete, dann die
// Einzelartikel nach Bestell-Reihenfolge). Je Bedarf zuerst die Kiste, aus der die Bestellung schon genommen hat, dann die erste
// Kiste (kleinste Nummer), in die der ganze Bedarf passt – nur wenn keine reicht, wird auf mehrere Kisten aufgeteilt.
// Kisten mit „leer“ bekommen nichts mehr (außer Bestellungen, die schon daraus kommissioniert sind). Ohne Menge = unbegrenzt.
// Ergebnis: { proNr: {nr: {art: [{k, kg, stk}]}}, proZeile: {id: {kg, stk}}, fehlt: {art: kg} }
// Zwischenspeicher nur während einer Rechnung ohne Änderungen am Stand (seit 3.7.10: „früher möglich“ rechnete die Zuteilung
// je Kandidat für jede Bestellung neu – auf dem Tablet mehrere Sekunden Stillstand beim Öffnen von „Hofladen – Reste verpacken“)
let handZuteilungMemo = null;
function handZuteilung(S, tierName) {
  if (handZuteilungMemo) { const m = handZuteilungMemo.get(tierName); if (m) return m; const r = handZuteilungRoh(S, tierName); handZuteilungMemo.set(tierName, r); return r; }
  return handZuteilungRoh(S, tierName);
}
function handZuteilungRoh(S, tierName) {
  const ctx = kistenKontext(S, tierName), t = ctx.t, ords = ctx.ords;
  const rows = ctx.rows.filter(k => k.hand && k.art !== SONDERKISTE);
  const proNr = {}, proZeile = {}, fehlt = {}, ueber = {}; // ueber: mehr zugeteilt als in den Kisten eingetragen (Stk bzw. kg)
  rows.forEach(k => { proZeile[k.id] = { kg: 0, stk: 0 }; });
  const pakGes = ords.reduce((s, o) => s + num(o.pakete), 0);
  for (const a of S.artikel) {
    const ks = rows.filter(k => k.art === a.name).map((k, i) => ({ k, i })).sort((x, y) => x.k.nr - y.k.nr || x.i - y.i).map(x => x.k);
    const stw = handStueckweise(S, a.name);
    const D = t && pakGes > 0 ? anteilJePaket(S, t, a.name) : 0;
    const pakStk = stw ? paketListe(S).filter(x => x.art === a.name).reduce((s, x) => s + num(x.anzahl), 0) : 0;
    // je Bestellung EIN Bedarf (Paket + einzeln zusammen, damit alles aus einer Kiste kommt); Bestellungen mit Genusspaketen zuerst (Vorrang)
    const bedarfe = [];
    for (const o of ords) {
      const F = num(o.pakete) > 0 && D > 0 ? num(o.pakete) * D : 0;
      const E = Math.max(0, qty(S, o, a.name) - specSum(S, o, a.name));
      if (!(E + F > 0.0001)) continue;
      let stk = 0;
      if (stw) {
        const p = o.pos && o.pos[a.name];
        const eStk = !(E > 0.0001) ? 0 : a.einheit === 'Stk' ? Math.round(E) : p && num(p.anzahl) > 0 && !(specSum(S, o, a.name) > 0) ? Math.round(num(p.anzahl)) : p && p.pack && !(specSum(S, o, a.name) > 0) && (portionOf(S, o, a.name) || {}).stk > 0 ? portionOf(S, o, a.name).stk : Math.max(1, Math.round(E * 1000 / num(a.stueckG))); // seit 3.7.29: Packungen in Stück zählen genau
        const fStk = F > 0 ? Math.max(1, Math.round(num(o.pakete) * (pakStk || F * 1000 / num(o.pakete) / num(a.stueckG || 1)))) : 0;
        stk = eStk + fStk;
      }
      // Braten: „selbst zuschneiden aus Kugel“ o. ä. → zuerst Kisten mit diesem Teilstück
      const teil = a.name === BRATEN ? (sonderOf(S, o).find(x => x.art === BRATEN && x.teil && !x.metzger) || {}).teil || '' : '';
      bedarfe.push({ o, kg: E + F, stk, pak: F > 0, teil });
    }
    bedarfe.sort((x, y) => (y.pak ? 1 : 0) - (x.pak ? 1 : 0));
    if (!bedarfe.length) continue;
    const kap = k => { const n = num(k.menge); return stw ? (n > 0 ? n : Infinity) : n > 0 || num(k.kgIst) > 0 ? num(k.kg) : Infinity; };
    const frei = k => kap(k) - (stw ? proZeile[k.id].stk : proZeile[k.id].kg);
    for (const b of bedarfe) {
      const genommen = new Set(Object.entries(b.o.komm || {}).filter(([key, e]) => /^\d+\|/.test(key) && e && e.art === a.name).map(([key]) => +key.split('|')[0]));
      const darf = k => (!k.leer || genommen.has(k.nr) || k.leerBei === b.o.nr) && (k.teil !== WADE_TEIL || b.teil === WADE_TEIL || genommen.has(k.nr)); // seit 3.7.30: Waden-Kiste nur für Waden
      const rang = k => (genommen.has(k.nr) || (k.leer && k.leerBei === b.o.nr) ? 2 : 0) + (b.teil && k.teil === b.teil ? 1 : 0);
      const kand = ks.filter(darf).sort((x, y) => rang(y) - rang(x));
      let rest = stw ? b.stk : b.kg;
      const teile = [];
      const nimm = (k, m) => { if (!(m > 1e-9)) return; teile.push({ k, m }); if (stw) proZeile[k.id].stk += m; else proZeile[k.id].kg += m; rest -= m; };
      const ganz = kand.find(k => frei(k) >= rest - 1e-9);
      if (ganz) nimm(ganz, rest);
      else {
        for (const k of kand) { if (rest <= 1e-9) break; const f = frei(k); if (f > 1e-9) nimm(k, Math.min(f, rest)); }
        // mehr bestellt als eingetragen: der Rest kommt aus der letzten Kiste (Schätzung zu knapp) – erst „leer“ schiebt weiter
        if (rest > 1e-9 && kand.length) { ueber[a.name] = (ueber[a.name] || 0) + rest; nimm(kand[kand.length - 1], rest); }
      }
      if (rest > 1e-9) fehlt[a.name] = (fehlt[a.name] || 0) + (stw && b.stk > 0 ? b.kg * rest / b.stk : rest);
      const L = ((proNr[b.o.nr] = proNr[b.o.nr] || {})[a.name] = proNr[b.o.nr][a.name] || []);
      for (const x of teile) {
        const kg = stw ? (b.stk > 0 ? b.kg * x.m / b.stk : 0) : x.m;
        if (stw) proZeile[x.k.id].kg += kg;
        const vorh = L.find(y => y.k.nr === x.k.nr);
        if (vorh) { vorh.kg += kg; vorh.stk += stw ? x.m : 0; if (!vorh.zeilen.includes(x.k)) vorh.zeilen.push(x.k); }
        else L.push({ k: x.k, zeilen: [x.k], kg, stk: stw ? x.m : 0 });
      }
    }
  }
  // seit 3.7.23 (Hinweis Nutzer 11.12.): was beim Kommissionieren wirklich gewogen/gezählt wurde, zählt für den Rest in der Kiste
  // (z. B. 2,5 kg statt bestellter 1,95 kg). Die Zuteilung und das Soll auf der Pickliste bleiben, wie bestellt.
  for (const o of ords) for (const [key, e] of Object.entries(o.komm || {})) {
    if (!e || !/^\d+\|/.test(key)) continue;
    const L = ((proNr[o.nr] || {})[e.art] || []).find(x => x.k.nr === +key.split('|')[0]); if (!L) continue;
    const id = L.zeilen[0].id; if (!proZeile[id]) continue;
    if (has(e.kg) && num(e.kg) > 0) proZeile[id].kg += num(e.kg) - L.kg;
    if (handStueckweise(S, e.art) && has(e.stk) && num(e.stk) > 0) proZeile[id].stk += num(e.stk) - L.stk;
  }
  return { proNr, proZeile, fehlt, ueber };
}
// Summen je Artikel für die Übersicht „Kisten füllen“: eingetragen vs. gebraucht
function handSummen(S, tierName) {
  const ctx = kistenKontext(S, tierName), rows = ctx.rows.filter(k => k.hand && k.art !== SONDERKISTE), ords = ctx.ords, t = ctx.t;
  const pak = ords.reduce((s, o) => s + num(o.pakete), 0);
  const out = [];
  for (const a of S.artikel) {
    if (istOrgan(a.name)) continue;
    const ks = rows.filter(k => k.art === a.name), e = handEinheit(S, a.name), stw = handStueckweise(S, a.name);
    const bedarfKg = ords.reduce((s, o) => s + Math.max(0, qty(S, o, a.name) - specSum(S, o, a.name)), 0) + (t ? pak * anteilJePaket(S, t, a.name) : 0);
    if (!ks.length && !(bedarfKg > 0.001)) continue;
    const eingetragen = ks.reduce((s, k) => s + num(k.menge), 0), kg = ks.reduce((s, k) => s + num(k.kg), 0);
    const zaehlt = stw || e === 'Btl'; // Vergleich in Stück/Beuteln, sonst in kg (ganze Stücke/Braten: Stück + ca. kg)
    const bedarf = stw && a.einheit !== 'Stk' ? Math.round(bedarfKg * 1000 / num(a.stueckG)) : e === 'Btl' ? Math.round(bedarfKg * 1000 / num(a.beutelG)) : bedarfKg;
    const einT = !ks.length ? '' : a.name === HACK ? `${fmtNum(kg, 0)} kg in ${new Set(ks.map(k => k.nr)).size} ${new Set(ks.map(k => k.nr)).size === 1 ? 'Kiste' : 'Kisten'}`
      : zaehlt ? `${fmtNum(eingetragen, 0)} ${e}` : e === 'Stk' ? `${fmtNum(eingetragen, 0)} Stk (ca. ${fmtNum(kg, 1)} kg)` : `${fmtNum(kg, 1)} kg`;
    out.push({ art: a.name, eingetragenText: einT, bedarfText: bedarfKg > 0.001 ? (zaehlt ? `ca. ${fmtNum(bedarf, 0)} ${e}` : `ca. ${fmtNum(bedarfKg, 1)} kg`) : '',
      zuWenig: a.name !== HACK && ks.length > 0 && !ks.some(k => !(num(k.menge) > 0)) && (zaehlt ? eingetragen : kg) + 1e-6 < bedarf * 0.98,
      kisten: [...new Set(ks.map(k => k.nr))], ohneMenge: ks.some(k => !(num(k.menge) > 0)), hack: a.name === HACK });
  }
  return out;
}
// offene Metzger-Sonderfälle (für die Auswahl der Sonderfälle-Kisten): [{key: „nr|Artikel“, text, kiste}]
function handSonderListe(S, tierName) {
  const ctx = kistenKontext(S, tierName), sk = ctx.rows.filter(k => k.art === SONDERKISTE), out = [];
  for (const o of ctx.ords) for (const s of sonderMetzger(S, o)) {
    if (!(num(s.menge) > 0 || s.ganz) || istOrgan(s.art)) continue;
    const key = o.nr + '|' + s.art; if (out.some(x => x.key === key)) continue;
    const k = sk.find(k => (k.sonder || []).includes(key));
    out.push({ key, nrT: nrText(o), name: o.name, text: `Nr. ${nrText(o)} ${o.name}: ${s.art}${s.ganz ? ' ' + s.ganz + ' Stück' : ' ' + fmtNum(s.menge, 2) + ' ' + ((art(S, s.art) || {}).einheit || 'kg')}${s.wunsch ? ' – ' + s.wunsch : ''}`, kiste: k ? k.nr : null });
  }
  return out;
}
// Kisten von Hand (seit 3.7): verplant = was die Zuteilung den Bestellungen gibt; Rest = geschätzte Menge minus verplant („leer“ → 0)
function kistenCalcHand(S, tierName, rows, ords) {
  const z = handZuteilung(S, tierName);
  return rows.map(k => {
    const a = art(S, k.art), sk = k.art === SONDERKISTE, u = z.proZeile[k.id] || { kg: 0, stk: 0 }, stw = handStueckweise(S, k.art);
    const ohneMenge = !sk && !(num(k.menge) > 0) && !(num(k.kgIst) > 0); // 3.7.23: gewogen = Menge bekannt (auch Stückartikel)
    const rest = sk || k.leer ? 0 : ohneMenge ? null : Math.max(0, num(k.kg) - u.kg);
    const restStk = stw && !sk && !k.leer && !ohneMenge ? Math.max(0, num(k.menge) - u.stk) : null;
    const sonderInhalt = sk ? ords.flatMap(o => sonderMetzger(S, o).filter(s => num(s.menge) > 0 && !istOrgan(s.art) && (k.sonder || []).includes(o.nr + '|' + s.art)).map(s => `Nr. ${nrText(o)}: ${s.art} ${fmtNum(s.menge, 3)} ${(art(S, s.art) || {}).einheit || 'kg'}${s.wunsch ? ' ' + s.wunsch : ''}`)).join(' · ') : '';
    return { k, hand: true, start: 0, anteil: 0, bedarf: sk ? 0 : u.kg, verplant: sk ? 0 : u.kg, verplantStk: stw ? u.stk : null, rest, restStk, ohneMenge, einheit: a ? a.einheit : '',
      teile: sonderInhalt || (k.teil ? k.teil : k.info || '') };
  });
}
// Auto beladen per Ziehen (seit 3.7.1): Kisten stapeln sich im Feld von unten nach oben.
// Platztext wie bisher: „Feld, 1. v. u.“ … oberste mögliche Ebene = „Feld, oben“.
const platzFeld = p => String(p || '').split(',')[0].trim();
const platzEbeneRoh = p => /oben/.test(p || '') ? 99 : num((/(\d+)\./.exec(p || '') || [])[1]);
const platzText = (feld, ebene, hoehe) => ebene >= hoehe ? `${feld}, oben` : `${feld}, ${ebene}. v. u.`;
// Kistennummern eines Felds von unten nach oben
function autoStapel(S, rows, feldName) {
  const m = new Map();
  for (const k of rows) if (k.platz && sameText(platzFeld(k.platz), feldName)) { const e = platzEbeneRoh(k.platz); if (!m.has(k.nr) || e < m.get(k.nr)) m.set(k.nr, e); }
  return [...m.entries()].sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(x => x[0]);
}
function autoStapelSchreiben(S, rows, feldName, nrs) {
  const f = S.auto.find(x => sameText(x.name, feldName)); const h = Math.max(1, Math.round(num(f && f.hoehe)) || 4);
  nrs.forEach((nr, i) => { for (const k of rows) if (k.nr === nr) k.platz = platzText(f ? f.name : feldName, i + 1, h); });
}
// Kiste nr ins Feld stellen: ohne anNr oben drauf, mit anNr an deren Stelle (die Kiste anNr und alles darüber rutscht eins hoch).
// feldName leer = aus dem Auto nehmen. Gibt einen Fehlertext zurück oder null.
function kisteStellen(S, rows, nr, feldName, anNr) {
  const alt = (rows.find(k => k.nr === nr && k.platz) || {}).platz || '';
  const altFeld = alt ? (S.auto.find(x => sameText(x.name, platzFeld(alt))) || null) : null;
  if (feldName) {
    const f = S.auto.find(x => sameText(x.name, feldName)); if (!f) return 'Feld nicht gefunden.';
    const h = Math.max(1, Math.round(num(f.hoehe)) || 4);
    const st = autoStapel(S, rows, f.name).filter(n => n !== nr);
    if (st.length >= h) return `${f.name} ist voll (${h} Kisten).`;
    const j = anNr ? st.indexOf(anNr) : -1, i = j >= 0 ? j : st.length;
    st.splice(i, 0, nr);
    for (const k of rows) if (k.nr === nr) k.platz = '';
    if (altFeld && altFeld !== f) autoStapelSchreiben(S, rows, altFeld.name, autoStapel(S, rows, altFeld.name));
    autoStapelSchreiben(S, rows, f.name, st);
  } else {
    for (const k of rows) if (k.nr === nr) k.platz = '';
    if (altFeld) autoStapelSchreiben(S, rows, altFeld.name, autoStapel(S, rows, altFeld.name));
  }
  return null;
}
// ---------- Kommissionier-Reihenfolge nach Auto (seit 3.7.15, Wunsch Nutzer 08.12.) ----------
// Haken „Auto gepackt“ je Abholgruppe (an allen Tieren des Topfs, wie innRestOk). Erst dann sortiert das Kommissionieren nach dem Auto.
function autoGepackt(S, tierName) { const c = kistenKontext(S, tierName), t0 = c.t && c.t.glieder ? tier(S, c.t.glieder[0]) : c.t; return !!(t0 && t0.autoGepackt); }
function autoGepacktSetzen(S, tierName, wert) {
  const c = kistenKontext(S, tierName); if (!c.t) return;
  for (const n of c.t.glieder || [c.t.name]) { const x = tier(S, n); if (!x) continue; if (wert) x.autoGepackt = new Date().toISOString(); else delete x.autoGepackt; }
}
// Kisten (Nummern) ohne Platz im Auto – Haken geht erst, wenn jede Kiste steht
function kistenOhnePlatz(S, tierName) { const rows = kistenKontext(S, tierName).rows; return [...new Set(rows.filter(k => !k.platz).map(k => k.nr))].sort((a, b) => a - b); }
// Zugang eines Felds aus den Einstellungen: „wenn hinten rechts leer“ → Feld hinten rechts; „wenn hinten leer“ → alle Felder „hinten …“;
// „wenn vorne rechts oder hinten rechts leer“ → einer der beiden Wege reicht. Ergebnis: Liste der Wege (je Weg die Felder, die leer sein
// müssen); [] = direkt erreichbar.
function autoSperrFelder(S, i) {
  const m = /wenn\s+(.+)\s+leer/i.exec(String((S.auto[i] || {}).zugang || '')); if (!m) return [];
  const wege = m[1].split(/\s+oder\s+/i).map(w => w.replace(/\s+leer$/i, '').trim()).filter(Boolean).map(w => {
    const genau = S.auto.findIndex(f => sameText(f.name, w));
    if (genau >= 0) return genau === i ? [] : [genau];
    return S.auto.map((f, j) => j).filter(j => j !== i && String(S.auto[j].name || '').toLowerCase().split(/\s+/)[0] === w.toLowerCase());
  });
  return wege.some(w => !w.length) ? [] : wege;
}
// Reihenfolge der offenen Bestellungen: zuerst die, die nichts aus dem Auto brauchen (nur Hack und/oder Innereien – Hack-Kisten
// sind am Packtag zuerst raus, die Hackliste ist fertig), danach immer die Bestellung, für die am wenigsten Kisten umgestellt
// werden müssen (Kisten darüber im Stapel, gesperrte Felder davor). Eine Kiste ist erst draußen, wenn sie wirklich leer ist
// (Wunsch Nutzer 08.12.): alle Zeilen „Kiste leer“ oder laut Zuteilung nichts übrig und keine offene Bestellung braucht sie mehr.
// Kisten mit Rest für den Hofladen oder ohne Menge bleiben stehen und müssen ggf. umgestellt werden. Gleichstand: Bestellung, die Kisten leer macht, dann vorderes Feld (Entnahme-Reihenfolge), dann Bestell-Nr.
// Ergebnis: { aktiv, liste: [{ o, schritt, kisten: [nr], umstellen: [nr], nurTisch }] } – nur offene Bestellungen, gepackte nicht.
// vorzug: diese Bestellung als nächste rechnen (z. B. außer der Reihe gewählt) – Umstellen dann vom echten Stand aus
function kommReihenfolge(S, tierName, vorzug) {
  const ctx = kistenKontext(S, tierName);
  if (!ctx.t || !ctx.rows.length || !handModus(ctx.rows) || !autoGepackt(S, tierName)) return { aktiv: false, liste: [] };
  const offen = ctx.ordsAlle.filter(o => (o.status || 'offen') === 'offen');
  const z = handZuteilung(S, tierName);
  // Lage jeder Kiste: Feld und Stapel (unten → oben)
  const stapel = S.auto.map(f => autoStapel(S, ctx.rows, f.name));
  const lage = new Map(); stapel.forEach((st, i) => st.forEach((nr, j) => lage.set(nr, { i, j })));
  const nurHack = nr => ctx.rows.filter(k => k.nr === nr).every(k => k.art === HACK);
  const braucht = new Map();
  for (const o of offen) {
    const s = new Set();
    if (!o.ohneKisten) {
      const sp = (o.spaeter || {}); // „später“ (beim Abholen dazu): diese Kiste braucht die Bestellung jetzt nicht
      for (const xs of Object.values(z.proNr[o.nr] || {})) for (const x of xs) if (!nurHack(x.k.nr) && !sp[x.k.nr + '|' + x.k.art]) s.add(x.k.nr);
      for (const k of ctx.rows) if (k.art === SONDERKISTE && (k.sonder || []).some(key => key.startsWith(o.nr + '|'))) s.add(k.nr);
    }
    braucht.set(o.nr, s);
  }
  const offenVon = new Map(); // Kiste → Anzahl offener Bestellungen, die daraus nehmen
  for (const s of braucht.values()) for (const nr of s) offenVon.set(nr, (offenVon.get(nr) || 0) + 1);
  // leer nach allen Bestellungen: jede Zeile „Kiste leer“ oder Rest 0 (Menge bekannt, alles zugeteilt); Sonderfälle-Kiste leer, wenn
  // ihre Bestellungen gepackt sind. Hack-Kisten sind am Packtag zuerst ausgeladen.
  const calc = kistenCalcHand(S, tierName, ctx.rows, ctx.ords);
  // Kisten mit Ware „beim Abholen dazu“ bleiben im Auto, bis abgeholt ist
  const fuerAbholen = new Set();
  for (const o of ctx.ordsAlle) if (beimAbholenDazu(o)) for (const k of spaeterOffen(o)) { const n = +k.split('|')[0]; if (n > 0) fuerAbholen.add(n); }
  const wirdLeer = nr => !fuerAbholen.has(nr) && calc.filter(c => c.k.nr === nr).every(c => c.k.art === SONDERKISTE || c.k.leer || (num(c.k.kgIst) > 0 ? c.rest !== null && c.rest < 0.2 : c.restStk !== null ? c.restStk < 0.5 : c.rest !== null && c.rest < 0.05));
  // seit 3.7.23 (Wunsch Nutzer 11.12.): Kiste beim Metzger gewogen → sauber in kg: Kistengewicht minus gewogene Mengen, unter 0,2 kg = leer.
  // Ohne Kistengewicht wie bisher (Stückartikel nach Stück, sonst kg).
  const imAuto = new Set([...lage.keys()].filter(nr => !nurHack(nr) && !(wirdLeer(nr) && !(offenVon.get(nr) > 0))));
  const draussen = [...lage.keys()].filter(nr => !imAuto.has(nr)); // Hack-Kisten und wirklich leere: stehen nicht mehr im Auto
  const sperr = S.auto.map((f, i) => autoSperrFelder(S, i));
  const ordW = i => (num(S.auto[i].reihenfolge) > 0 ? num(S.auto[i].reihenfolge) : 99) * 100 + i;
  const lageNeu = () => { lage.clear(); stapel.forEach((st, i) => st.forEach((nr, j) => lage.set(nr, { i, j }))); };
  // Kisten, die weg müssen, damit man an Feld i herankommt (günstigster Weg; Kisten in „ohne“ zählen nicht)
  const zugangWeg = (i, pfad, ohne) => {
    if (!sperr[i].length) return new Set();
    let best = null;
    for (const felder of sperr[i]) {
      if (felder.some(j => pfad.has(j))) continue;
      const w = new Set();
      for (const j of felder) {
        stapel[j].forEach(n => { if (imAuto.has(n) && !ohne.has(n)) w.add(n); });
        zugangWeg(j, new Set([...pfad, j]), ohne).forEach(n => w.add(n));
      }
      if (!best || w.size < best.size) best = w;
    }
    return best || new Set();
  };
  // Kisten, die für die Kisten in „ziel“ weg müssen (ohne die Zielkisten selbst)
  const umstellenFuer = ziel => {
    const weg = new Set();
    for (const nr of ziel) {
      const l = lage.get(nr); if (!l || !imAuto.has(nr)) continue;
      zugangWeg(l.i, new Set([l.i]), ziel).forEach(n => weg.add(n));
      stapel[l.i].slice(l.j + 1).forEach(n => { if (imAuto.has(n) && !ziel.has(n)) weg.add(n); });
    }
    return weg;
  };
  // Wohin mit den Kisten im Weg (seit 3.7.15, Wunsch Nutzer 08.12.): oberste zuerst, je Kiste ein Feld, das gerade erreichbar und nicht
  // voll ist und wo sie nicht wieder im Weg steht. Am liebsten auf leere Felder oder Kisten, die keiner mehr braucht, und nicht vor
  // Feldern mit noch gebrauchten Kisten. Kein Feld frei → „beiseite“ (feld ''). Die Umstellung wird für die weiteren Schritte übernommen.
  const umstellenPlanen = (ziel, weg) => {
    const out = [], offenWeg = new Set(weg);
    const wegL = [...weg].sort((a, b) => lage.get(b).j - lage.get(a).j || a - b);
    for (const nr of wegL) {
      const von = lage.get(nr).i;
      offenWeg.delete(nr);
      let bestF = null;
      for (let f = 0; f < S.auto.length; f++) {
        const h = Math.round(num(S.auto[f].hoehe)); if (f === von || !(h > 0)) continue;
        if (stapel[f].filter(n => imAuto.has(n)).length >= h) continue;
        if (zugangWeg(f, new Set([f]), new Set([...ziel, ...offenWeg])).size) continue;
        const idx = stapel[von].indexOf(nr);
        stapel[von].splice(idx, 1); stapel[f].push(nr); lageNeu();
        const stoert = umstellenFuer(ziel).has(nr);
        stapel[f].pop(); stapel[von].splice(idx, 0, nr); lageNeu();
        if (stoert) continue;
        const deckt = stapel[f].filter(n => imAuto.has(n) && offenVon.get(n) > 0).length;
        const vorFeld = S.auto.reduce((s, g, gi) => s + (sperr[gi].some(w => w.includes(f)) ? stapel[gi].filter(n => imAuto.has(n) && offenVon.get(n) > 0).length : 0), 0);
        const w = [deckt, vorFeld, stapel[f].filter(n => imAuto.has(n)).length, ordW(f)];
        const d = bestF ? w.findIndex((x, i) => x !== bestF.w[i]) : -1;
        if (!bestF || (d >= 0 && w[d] < bestF.w[d])) bestF = { f, w };
      }
      if (bestF) { stapel[von].splice(stapel[von].indexOf(nr), 1); stapel[bestF.f].push(nr); lageNeu(); out.push({ nr, feld: S.auto[bestF.f].name }); }
      else out.push({ nr, feld: '' });
    }
    return out;
  };
  const nrSort = o => (o.teilVon || o.nr) + (o.teilVon ? (o.teilNr || 2) / 1000 : 0);
  // ohne Kisten (seit 3.7.23, Wunsch Nutzer 11.12.): erst reine Hackbestellungen, dann reine Innereien, dann Hack + Innereien
  const tischGruppe = o => { const h = qty(S, o, HACK) > 0, i = ORGANE.some(n => qty(S, o, n) > 0); return h && !i ? 0 : i && !h ? 1 : 2; };
  const tisch = offen.filter(o => !braucht.get(o.nr).size).sort((a, b) => tischGruppe(a) - tischGruppe(b) || nrSort(a) - nrSort(b));
  const mitKiste = offen.filter(o => braucht.get(o.nr).size);
  const stapel0 = stapel.map(a => a.slice()), imAuto0 = new Set(imAuto), offenVon0 = new Map(offenVon);
  const zurueck = () => { stapel.forEach((a, i) => { a.length = 0; a.push(...stapel0[i]); }); lageNeu(); imAuto.clear(); imAuto0.forEach(n => imAuto.add(n)); offenVon.clear(); offenVon0.forEach((v, k) => offenVon.set(k, v)); };
  const schritt = o => { const ziel = braucht.get(o.nr), weg = umstellenFuer(ziel); const uz = weg.size ? umstellenPlanen(ziel, weg) : [];
    for (const nr of ziel) { offenVon.set(nr, offenVon.get(nr) - 1); if (!(offenVon.get(nr) > 0) && wirdLeer(nr)) imAuto.delete(nr); }
    return { o, kisten: [...ziel].sort((a, b) => a - b), umstellen: [...weg].sort((a, b) => a - b), umstellenZiel: uz, nurTisch: false, kosten: weg.size + uz.filter(u => !u.feld).length }; };
  // immer die Bestellung mit den wenigsten Kistenbewegungen
  let folge = [], rest = mitKiste.slice();
  zurueck();
  // zuletzt gepackte Bestellung: deren Kisten sind gerade offen (bei Gleichstand dort weitermachen)
  const zuletzt = ctx.ordsAlle.filter(o => (o.status || 'offen') !== 'offen' && o.gepacktAm && braucht.get(o.nr) === undefined).sort((a, b) => String(b.gepacktAm).localeCompare(String(a.gepacktAm)))[0];
  let letzte = null;
  if (zuletzt && !zuletzt.ohneKisten) { letzte = new Set(); for (const xs of Object.values(z.proNr[zuletzt.nr] || {})) for (const x of xs) letzte.add(x.k.nr); }
  while (rest.length) {
    let best = null;
    const vz = vorzug && !folge.length ? rest.find(o => o.nr === vorzug) : null;
    for (const o of vz ? [vz] : rest) {
      const ziel = braucht.get(o.nr), weg = umstellenFuer(ziel);
      const frei = [...ziel].filter(nr => offenVon.get(nr) === 1).length;
      const vorne = Math.min(...[...ziel].map(nr => lage.has(nr) ? ordW(lage.get(nr).i) : 99999));
      const gleich = letzte ? -[...ziel].filter(n => letzte.has(n)).length : 0; // seit 3.7.23: bei Gleichstand bei den offenen Kisten bleiben
      const w = [weg.size, gleich, -frei, vorne, nrSort(o)];
      const d = best ? w.findIndex((x, i) => x !== best.w[i]) : -1;
      if (!best || (d >= 0 && w[d] < best.w[d])) best = { o, w };
    }
    folge.push(best.o); letzte = braucht.get(best.o.nr); schritt(best.o); rest = rest.filter(o => o !== best.o);
  }
  zurueck();
  const liste = tisch.map(o => ({ o, kisten: [], umstellen: [], nurTisch: true })).concat(folge.map(schritt));
  liste.forEach((x, i) => { x.schritt = i + 1; });
  return { aktiv: true, liste, draussen };
}
// Umstellen übernehmen (seit 3.7.15): Kisten, die schon draußen sind (Hack, leer), verlieren ihren Platz im Ziel-Feld, dann kommen die
// umgestellten Kisten oben drauf. Gibt Fehlertexte zurück.
function umstellenUebernehmen(S, tierName, umstellenZiel, draussen) {
  const rows = kistenKontext(S, tierName).rows, fehler = [], raus = new Set(draussen || []);
  const felder = new Set((umstellenZiel || []).filter(u => u.feld).map(u => u.feld));
  for (const f of felder) for (const nr of autoStapel(S, rows, f)) if (raus.has(nr)) kisteStellen(S, rows, nr, '');
  for (const u of umstellenZiel || []) if (u.feld) { const e = kisteStellen(S, rows, u.nr, u.feld); if (e) fehler.push(`K${u.nr}: ${e}`); }
  return fehler;
}
// Tier abgeschlossen: Reste an Hofladen, Kisten leeren
// Topf (gemeinsame Kisten): alle Tiere des Topfs werden zusammen abgeschlossen
const abschlussNamen = (S, tierName) => { const c = kistenKontext(S, tierName); return c.topf ? c.t.glieder.slice() : [tierName]; };
// Vollständig gewogen? (seit 3.3) – je Ausbeute-Artikel: Hack/SK/FK alle Kisten gewogen; sonst alle Pick-Zeilen der Bestellungen
// mit Gewicht und alle Hofladen-Reste als „fertig“ verpackt. Was fehlt, zählt bei diesem Tier nicht für die Ausbeute-Statistik
// (sonst würde z. B. Braten mit 8 % statt 19 % gemessen, und ab 3 solchen Tieren ersetzt das die Einstellungen).
function erfassungLuecken(S, tierName) {
  const ctx = kistenKontext(S, tierName), rows = ctx.rows, luecken = [];
  const dazu = (art, grund) => { if (!luecken.some(l => l.art === art && l.grund === grund)) luecken.push({ art, grund }); };
  let picks = [];
  for (const o of ctx.ords) { const k = kommissionierung(S, o.nr); if (k) picks = picks.concat(k.picks); }
  const hof = hofListe(S, tierName);
  for (const a of ausbeuteArtikel(S)) {
    const ks = rows.filter(k => k.art === a.name);
    if (KISTEN_AUSBEUTE.includes(a.name)) {
      if (!ks.length) dazu(a.name, 'keine Kiste');
      else if (ks.some(k => !kisteGewogen(k))) dazu(a.name, 'Kiste nicht gewogen');
      continue;
    }
    if (!ks.length && !picks.some(p => p.art === a.name)) { dazu(a.name, 'keine Kiste'); continue; }
    if (picks.some(p => p.art === a.name && p.wiegen && !(p.ist && num(p.ist.kg) > 0))) dazu(a.name, 'nicht alle Bestellungen gewogen');
    if (hof.some(h => h.art === a.name && !h.fertig)) dazu(a.name, 'Hofladen-Reste nicht fertig verpackt');
  }
  return luecken;
}
function tierAbschliessen(S, tierName) {
  const ctx = kistenKontext(S, tierName);
  const namen = ctx.topf ? ctx.t.glieder : [tierName];
  const calc = kistenCalc(S, tierName);
  const luecken = [...new Set(erfassungLuecken(S, tierName).map(l => l.art))]; // vor dem Leeren der Kisten
  let n = 0;
  const heute = todayISO();
  // seit 3.1: gewogene Hofladen-Päckchen (mit Kühlhaus-Kiste) statt rechnerischem Rest, wo es sie gibt
  const T0 = hofTraeger(S, tierName), packs = (T0 && T0.hofPacks) || [];
  const hofName = ctx.topf ? ctx.key : tierName;
  for (const c of calc) {
    if (c.k.art === 'Sonderfälle (beschriftet)') continue;
    const pk = packs.filter(x => x.key === c.k.nr + '|' + c.k.art);
    if (pk.length) { for (const x of pk) { S.hofladen.push({ datum: heute, tier: hofName, kiste: c.k.nr, art: c.k.art, ...(x.teil ? { teil: x.teil } : {}), rest: c.einheit === 'Stk' ? num(x.stk) || 1 : r3(num(x.kg)), einheit: c.einheit, ...(x.stk && c.einheit !== 'Stk' ? { stk: x.stk } : {}), ...(c.einheit === 'Stk' && x.kg ? { kg: x.kg } : {}), ...(x.kh ? { kuehlhaus: x.kh } : {}), paeckchen: true }); n++; } }
    else if (c.rest > 0.0001) { S.hofladen.push({ datum: heute, tier: hofName, kiste: c.k.nr, art: c.k.art, rest: r2(c.rest), einheit: c.einheit }); n++; }
  }
  // Archiv: Stand der Kisten am Ende festhalten, Tier(e) archivieren (wird nicht gelöscht).
  // Topf: erst für alle Tiere festhalten, dann archivieren (sonst zerfällt der Topf mittendrin).
  // Gewogene Kisten (Hack/Knochen) zählen für die Ausbeute anteilig nach Schlachtgewicht.
  const tiere = namen.map(x => tier(S, x)).filter(Boolean);
  const sgSum = tiere.reduce((s, t) => s + sgRechnung(S, t), 0);
  const hackGes = tiere.length ? hackAbzugPlan(S, tiere[0]) : 0;
  const kisten = calc.map(c => ({ nr: c.k.nr, art: c.k.art, kg: r2(num(c.k.kg)), gewogen: kisteGewogen(c.k), plan: has(c.k.plan) ? r2(num(c.k.plan)) : null, gew: has(c.k.gew) ? num(c.k.gew) : null, info: c.k.info || '', bedarf: r2(c.bedarf), verplant: r2(c.verplant), rest: r2(c.rest), einheit: c.einheit }));
  const umlAlle = Object.fromEntries(tiere.map(t => [t.name, umleitung(t, S)]));
  tiere.forEach(t => archivStandFesthalten(S, t));
  for (const t of tiere) {
    const anteil = ctx.topf && sgSum > 0 ? sgRechnung(S, t) / sgSum : 1;
    t.abschluss = { datum: heute, hackAbzug: r2(hackGes * anteil), kisten, unvollstaendig: luecken.slice() };
    delete t.ohneAbschluss;
    if (Object.keys(umlAlle[t.name] || {}).length) t.abschluss.umleitung = umlAlle[t.name];
    if (ctx.topf) { t.abschluss.anteil = r3(anteil); t.abschluss.topf = namen.slice(); t.topfMit = namen.slice(); }
  }
  tiere.forEach(t => { t.archiv = heute; });
  S.kisten = S.kisten.filter(k => !(k.tier === tierName || (ctx.topf && k.tier === ctx.key)));
  return n;
}

// ---------- Kommissionierung ----------
// Menge einer Pick-Zeile in der Form der Bestellung: { gross, klein, nachStk }
function pickAnzeige(S, o, p, picks, rows) {
  const a = art(S, p.art), pos = o.pos && o.pos[p.art], r = rows.find(x => x.art === p.art);
  const kgTxt = (kg, ca) => `${ca ? 'ca. ' : ''}${fmtNum(kg, 2)} kg`;
  if (!a || p.einheit === 'Stk') return { gross: `${fmtNum(p.menge)} ${p.einheit}`, klein: '', nachStk: true };
  const po = portionOf(S, o, p.art);
  const nachStk = !!(po && po.stk > 0);
  const stk = p.stkSoll || null;
  const allein = picks.filter(x => x.art === p.art && !x.hackTisch && !x.innTisch && !x.sonderfall).length === 1 && !(r && r.ausPak > 0.0001);
  if (allein && pos) {
    // ganze Einzelbestellung aus einer Kiste: genau wie bestellt
    const pk = packGilt(S, a, pos);
    if (pk) {
      const t = pk.teile.map(x => x.stk ? `${fmtNum(x.n)} × ${fmtNum(x.stk)} Stk` : `${fmtNum(x.n)} × ${fmtNum(x.g)} g`).join(' + ');
      return { gross: t, klein: pk.stk > 0 ? (pk.teile.every(x => x.stk) ? `${fmtNum(pk.stk)} Stk` : `${fmtNum(pk.stk)} Stk, ${kgTxt(pk.kg)}`) : kgTxt(pk.kg), nachStk, ...(pk.teile.every(x => x.stk) ? { stkGenau: pk.stk } : {}) };
    }
    if (a.beutelG > 0 && num(pos.menge) > 0) return { gross: `${fmtNum(pos.menge)} Btl`, klein: `à ${fmtNum(a.beutelG)} g, ${kgTxt(p.menge)}`, nachStk: false };
    if (po && po.stk > 0) return { gross: `${fmtNum(po.stk)} Stk`, klein: '', nachStk, stkGenau: po.stk }; // seit 3.7.29: in Stück bestellt → keine kg
    if (po && po.g > 0) return { gross: `${fmtNum(po.anzahl)} × ${fmtNum(po.g)} g`, klein: kgTxt(p.menge), nachStk: false };
    if (po && po.text) return { gross: po.text, klein: '', nachStk: false };
    return { gross: kgTxt(num(pos.menge) > 0 ? num(pos.menge) : p.menge), klein: '', nachStk: false }; // seit 3.7.29: nach kg bestellt → keine Stückzahl
  }
  // auf mehrere Kisten verteilt oder mit Genusspaket: Teilmenge in der Einheit der Bestellung, dazu die Bestellung klein
  const best = po && po.stk > 0 ? `${fmtNum(po.stk)} Stk` : po && po.text ? po.text : pos && num(qty(S, o, p.art)) > 0 ? kgTxt(qty(S, o, p.art)) : '';
  const mitPak = r && r.ausPak > 0.0001;
  const extra = mitPak ? (best ? `${best} einzeln + Paket` : 'für das Paket') : best ? 'bestellt ' + best + ', auf mehrere Kisten' : '';
  // Genusspaket wird nach Stück gerichtet, wo es geht (seit 3.7.5, Wunsch Nutzer): Steak, Rostbraten, Rouladen, Beinscheiben – Knochen in Beuteln
  if (a.beutelG > 0 && (mitPak || (pos && num(pos.menge) > 0))) { const n = Math.max(1, Math.round(p.menge * 1000 / a.beutelG)); return { gross: `${fmtNum(n)} Btl`, klein: [`à ${fmtNum(a.beutelG)} g, ${kgTxt(p.menge)}`, extra].filter(Boolean).join(' · '), nachStk: false }; }
  let stkG = stk;
  const einzig = picks.filter(x => x.art === p.art && !x.hackTisch && !x.innTisch && !x.sonderfall).length === 1;
  // Paket in Stück + einzeln nach kg bestellt (z. B. 8 Rouladen fürs Paket + 1 kg einzeln): beides so hinschreiben
  if (mitPak && stk && einzig && !(po && po.stk > 0) && qty(S, o, p.art) - specSum(S, o, p.art) > 0.0001) {
    const pakStk = paketListe(S).filter(x => x.art === p.art).reduce((t, x) => t + num(x.anzahl), 0) * num(o.pakete);
    if (pakStk > 0) return { gross: `${fmtNum(pakStk)} Stk + ${kgTxt(qty(S, o, p.art) - specSum(S, o, p.art))}`, klein: `${fmtNum(pakStk)} Stk fürs Paket + ${kgTxt(qty(S, o, p.art) - specSum(S, o, p.art))} einzeln`, nachStk: true };
  }
  if (mitPak && stk && einzig && !(has(p.stkHand) && p.stkHand > 0)) { // ganze Menge aus einer Kiste: Stückzahl genau aus der Paket-Zusammensetzung
    const pakStk = paketListe(S).filter(x => x.art === p.art).reduce((t, x) => t + num(x.anzahl), 0) * num(o.pakete);
    const einzStk = po && po.stk > 0 ? po.stk : qty(S, o, p.art) > 0 ? null : 0;
    if (pakStk > 0 && einzStk !== null) stkG = pakStk + einzStk;
  }
  if ((nachStk || mitPak) && stkG) return { gross: `${fmtNum(stkG)} Stk`, klein: extra, nachStk: true };
  return { gross: kgTxt(p.menge), klein: extra, nachStk: false };
}
function kommissionierung(S, nr) {
  const o = S.bestellungen.find(x => x.nr === nr);
  if (!o) return null;
  const t0 = tier(S, o.tier);
  const ctx = t0 ? kistenKontext(S, t0.name) : null; // Topf: gemeinsame Kisten, Reihenfolge über alle Bestellungen
  const t = ctx ? ctx.t : null;
  const alle = ctx ? ctx.ords : [];
  const idx = alle.findIndex(x => x.nr === nr);
  const vorher = idx > 0 ? alle.slice(0, idx) : [];
  const pakGes = alle.reduce((s, x) => s + num(x.pakete), 0);
  const hand = ctx && handModus(ctx.rows);
  // Aufteilung der Kisten: zuerst alle Genusspaket-Anteile (Vorrang), dann die Einzelartikel nach Bestell-Nr.
  // Kisten von Hand: die kg-Bereiche der vorigen Bestellungen braucht es nicht (Zuteilung über handZuteilung) – seit 3.7.10
  // nicht mehr gerechnet, das war je Bestellung alle Bestellungen × alle Artikel
  const rows = S.artikel.map(a => {
    const D = t ? anteilJePaket(S, t, a.name, false) : 0;
    const E = Math.max(0, qty(S, o, a.name) - specSum(S, o, a.name));
    const F = num(o.pakete) * D;
    const G = E + F;
    const pakVorher = hand ? 0 : vorher.reduce((s, x) => s + num(x.pakete) * D, 0);
    const einzVorher = hand ? 0 : pakGes * D + vorher.reduce((s, x) => s + Math.max(0, qty(S, x, a.name) - specSum(S, x, a.name)), 0);
    return { art: a.name, einheit: a.einheit, anteil: D, einzeln: E, ausPak: F, bedarf: G, vorher: pakVorher + (einzVorher - pakGes * D),
      bereiche: [[pakVorher, pakVorher + F], [einzVorher, einzVorher + E]] };
  });
  const picks = [];
  if (t) {
    // Kisten von Hand (seit 3.7): Zuteilung je Kiste statt kg-Bereichen – ganze Stücke werden nicht auf Kisten zerrissen
    const quellen = hand ? (() => { const z = handZuteilung(S, t0.name), L = []; for (const [an, xs] of Object.entries(z.proNr[nr] || {})) for (const x of xs) {
        const kopf = x.zeilen[0]; L.push({ c: { k: kopf, einheit: (art(S, an) || {}).einheit || 'kg' }, m: x.kg, stk: handStueckweise(S, an) && (art(S, an) || {}).einheit !== 'Stk' ? x.stk : null, teile: [...new Set(x.zeilen.map(k => k.teil).filter(Boolean))], leer: x.zeilen.every(k => k.leer), hand: true }); } return L; })()
      : kistenCalc(S, t0.name).map(c => { const r = rows.find(x => x.art === c.k.art); if (!r) return null; const von = c.start, bis = c.start + num(c.k.kg);
        return { c, m: r.bereiche.reduce((s, [a0, a1]) => s + Math.max(0, Math.min(bis, a1) - Math.max(von, a0)), 0) }; }).filter(Boolean);
    for (const q of quellen) {
      const c = q.c, m = q.m;
      if (m > 0.0001) {
        let verp = '';
        if (c.k.art === HACK) verp = 'vom Hack-Tisch (fertig verpackt)';
        else if (c.k.art === OCHS) verp = ochsGanz(S, o) ? 'ganz – wiegen, Preis nach kg' : 'geschnitten – wiegen, Preis nach kg';
        else {
          const po = portionOf(S, o, c.k.art); if (po) verp = po.stk > 0 ? `einzeln ${fmtNum(po.stk)} Stück${po.pack ? ' (' + po.text + ')' : ''}` : (po.kg > 0 ? `einzeln ${fmtNum(po.kg, 2)} kg als ` : '') + po.text;
          const pz = num(o.pakete) > 0 ? paketListe(S).filter(x => x.art === c.k.art) : [];
          if (pz.length) verp += (verp ? ' · ' : '') + 'Paket: ' + pz.map(x => mitStueck(S, x.art) && num(x.anzahl) >= 1 ? `${fmtNum(num(o.pakete) * num(x.anzahl))} Stk` : `${fmtNum(num(o.pakete) * num(x.anzahl))} × ${gText(paketG(S, x))}`).join(' + '); // seit 3.7.29: Stückartikel im Paket nur in Stück
        }
        if (c.k.info && c.k.art !== OCHS) verp = `${c.k.hand ? 'Notiz Kiste' : 'Kiste enthält'}: ${c.k.info}` + (verp ? ' · ' + verp : '');
        const basis = verp; // ohne „aus Teilstück“ (für den Braten-Sonderwunsch, seit 3.7.19)
        if (q.teile && q.teile.length) verp = `aus ${q.teile.join(' / ')}` + (verp ? ' · ' + verp : '');
        picks.push({ kiste: c.k.nr, menge: r2(m + 1e-9), roh: m, einheit: c.einheit, art: c.k.art, verpacken: verp, basis, teile: q.teile || [], platz: c.k.platz || '', ...(q.hand ? { hand: true, stkHand: q.stk, kisteLeer: q.leer } : {}) });
      }
    }
    // Hackfleisch packt die Hilfsperson vorab am Hack-Tisch – hier nur als fertige Tüten, ohne Kistennummer
    const hp = picks.filter(p => p.art === HACK);
    if (hp.length) {
      const r = rows.find(x => x.art === HACK), teile = [];
      if (r.einzeln > 0) { const po = portionOf(S, o, HACK); teile.push(hackPortionText(po, r.einzeln, qty(S, o, HACK))); } // seit 3.7.5: ohne den Sonderfall-Teil
      if (r.ausPak > 0) teile.push('Paket: ' + hackPaketText(S, o.pakete, o.pakVak));
      const roh = hp.reduce((s, p) => s + p.roh, 0), summe = r2(roh + 1e-9);
      for (const p of hp) picks.splice(picks.indexOf(p), 1);
      picks.push({ kiste: null, hackTisch: true, menge: summe, roh, einheit: 'kg', art: HACK, verpacken: 'vom Hack-Tisch, fertig verpackt: ' + teile.join(' + '), platz: '' });
    }
    // nicht vakuumieren direkt an der Zeile (seit 3.4.3, Wunsch Nutzer – vorher nur klein im Kopf); gilt für die Einzel-Bestellung,
    // Genusspakete werden nach o.pakVak verpackt
    const nvL = nichtVak(S, o);
    for (const p of picks) if (nvL.includes(p.art)) { const r = rows.find(x => x.art === p.art); p.nichtVak = r && r.ausPak > 0 ? 'einzeln' : 'ja'; } // „(einzeln)“ nur, wenn dieser Artikel auch aus dem Paket kommt
    // Innereien auf der Pickliste direkt unter dem Hack (seit 3.2.7, Wunsch Nutzer): je Innerei eine Zeile, nur abhaken –
    // seit 3.4.4 wie Hack: vom Lagerplatz Innereien holen, unabhängig vom Häkchen auf dem Innereien-Zettel
    const iz = ORGANE.filter(n => qty(S, o, n) > 0);
    if (iz.length) {
      const inn = innereienZettel(S, t0.name), ir = inn ? inn.rows.find(x => x.nr === o.nr) : null, vk = vakArtikel(S, o);
      for (const n of iz) {
        const a = art(S, n), po = n === 'Leber' ? portionOf(S, o, n) : null, f = ir && ir.fehlt[n];
        picks.push({ kiste: null, innTisch: true, key: 'I|' + n, menge: r3(qty(S, o, n)), roh: 0, einheit: a ? a.einheit : 'kg', art: n,
          verpacken: 'vom Lagerplatz Innereien, fertig verpackt' + (po ? ' – ' + po.text : '') + (vk.includes(n) ? ' · vakuumiert' : ' · nicht vakuumiert') + (f ? ` · FEHLT ${fmtNum(f, 3)} ${a ? a.einheit : ''} (nach dem Zuschnitt)` : ''), platz: '' });
      }
    }
    // Sonderfälle vom Metzger (beschriftet mit der Bestell-Nr.) liegen in der Sonderfälle-Kiste
    const skAlle = ctx.rows.filter(k => k.art === SONDERKISTE);
    let si = 0;
    for (const s of sonderOf(S, o)) {
      si++;
      if (!(num(s.menge) > 0) || istOrgan(s.art)) continue;
      if (!s.metzger) { // mache ich selbst: aus der normalen Kiste, Hinweis an die Pick-Zeile dieses Artikels
        const pz = picks.find(p => p.art === s.art && !p.sonderfall && !p.hackTisch && !p.innTisch) || picks.find(p => p.art === s.art && !p.sonderfall);
        const txt = `SELBST: ${s.stkBest || num(s.ganz) > 0 ? '' : fmtNum(s.menge, 3) + ' ' + ((art(S, s.art) || {}).einheit || 'kg') + ' '}${s.wunsch ? '„' + s.wunsch + '“ ' : ''}zuschneiden`; // seit 3.7.29: in Stück → ohne kg
        // Braten aus einem bestimmten Teilstück (seit 3.7.19, Fehler Nutzer 10.12.): das gewünschte Teilstück steht vorne statt
        // „aus Bürgermeisterstück · SELBST: … „aus Falsches Filet““; passt die Kiste nicht, steht dabei, wo das Teilstück liegt
        if (pz && s.teil && pz.teile) {
          const ganz = num(pz.menge) - num(s.menge) < 0.05, passt = !pz.teile.length || pz.teile.includes(s.teil); // ohne Teilstück an der Kiste (Kistenplan automatisch): kein Hinweis
          const wo = passt ? '' : (() => { const nrs = [...new Set(ctx.rows.filter(k => k.art === s.art && k.teil === s.teil && k.nr !== pz.kiste).map(k => k.nr))];
            return ` – NICHT in Kiste ${pz.kiste}` + (nrs.length ? ` (liegt in Kiste ${nrs.join(', ')})` : ''); })();
          const kopf = `Sonderwunsch: ${ganz ? '' : 'davon ' + fmtNum(s.menge, 3) + ' kg '}${s.teilTxt}${wo}`;
          const rest = ganz ? pz.basis : pz.verpacken;
          pz.verpacken = [kopf, rest, s.frei ? `SELBST: „${s.frei}“` : ''].filter(Boolean).join(' · ');
          continue;
        }
        if (pz) pz.verpacken = (pz.verpacken ? pz.verpacken + ' · ' : '') + txt;
        continue;
      }
      const a = art(S, s.art);
      const sk = skAlle.find(k => k.sonder && k.sonder.includes(o.nr + '|' + s.art)) || skAlle.find(k => !k.sonder) || null;
      picks.push({ kiste: sk ? sk.nr : null, sonderfall: true, key: 'S' + si + '|' + s.art, menge: r2(num(s.soll != null ? s.soll : s.menge)), roh: 0, einheit: a ? a.einheit : 'kg', art: s.art,
        verpacken: `Sonderfall${s.wunsch ? ' „' + s.wunsch + '“' : ''} – beim Metzger mit Nr. ${nrText(o)} beschriftet${sk ? '' : hand ? ' (noch keiner Sonderfälle-Kiste zugeordnet)' : ' (keine Kiste dafür im Plan)'}`, platz: sk ? sk.platz || '' : '' });
    }
    picks.sort((a, b) => (a.kiste === null ? -1 : a.kiste) - (b.kiste === null ? -1 : b.kiste));
  }
  rows.forEach(r => { r.ausKisten = picks.filter(p => p.art === r.art).reduce((s, p) => s + p.roh, 0); r.fehlt = istOrgan(r.art) ? 0 : (r.bedarf - r.ausKisten > 0.05 ? r.bedarf - r.ausKisten : 0); });
  const innereien = ORGANE.map(n => { const q = qty(S, o, n); const a = art(S, n); return q > 0 ? `${fmtNum(q, 3)} ${a ? a.einheit : ''} ${n}` : ''; }).filter(Boolean);
  const sonder = sonderOf(S, o).map(s => sonderText(S, s) + (s.metzger ? '' : ' (selbst)'));
  // Ist-Werte (seit 3.1): je Pick-Zeile gespeichert (o.komm[key]); Hack/Innereien nur abhaken
  for (const p of picks) {
    if (!p.key) p.key = (p.hackTisch ? 'H' : p.kiste === null ? '-' : p.kiste) + '|' + p.art;
    p.wiegen = !ohneWiegen(p.art);
    p.ist = (o.komm || {})[p.key] || null;
    p.spaeter = !p.ist && !!(o.spaeter || {})[p.key];
    p.fehlt = !p.ist && !p.spaeter && (o.status || 'offen') !== 'offen'; // seit 3.7.19: beim Packen offen geblieben = fehlt
    p.stkSoll = has(p.stkHand) && p.stkHand > 0 ? Math.round(p.stkHand) : stkSoll(S, p);
  }
  // Anzeige der Menge so, wie bestellt (seit 3.7.3, Wunsch Nutzer): 2 kg → „2 kg“, 4x4 → „4 × 4 Stk“, 16 Stück → „16 Stk“
  for (const p of picks) if (!p.hackTisch && !p.innTisch && !p.sonderfall) { p.anz = pickAnzeige(S, o, p, picks, rows); if (p.anz.stkGenau && !(has(p.stkHand) && p.stkHand > 0)) p.stkSoll = p.anz.stkGenau; } // seit 3.7.29: in Stück bestellt → Soll-Stück genau so
  // Sonderfall mit portionierter Bestellung (seit 3.7.5, Fehler Nutzer: „6 × 500 g“ Hack ging verloren): Portionierung groß bzw. als Hinweis
  for (const p of picks) if (p.sonderfall) {
    const po = portionOf(S, o, p.art);
    if (!po || !po.text || !(po.g > 0 || po.stk > 0 || po.pack)) continue;
    if (Math.abs(num(po.kg) - num(p.menge)) < 0.011) p.anz = { gross: po.text.replace(/ Stück$/, ' Stk'), klein: po.stk > 0 ? 'Sonderfall' : `${fmtNum(p.menge, 3)} ${p.einheit} · Sonderfall`, nachStk: po.stk > 0 };
    else if (po.g > 0 && Math.abs(num(p.menge) * 1000 / po.g - Math.round(num(p.menge) * 1000 / po.g)) < 0.01) p.anz = { gross: `${fmtNum(Math.round(num(p.menge) * 1000 / po.g))} × ${fmtNum(po.g)} g`, klein: `${fmtNum(p.menge, 3)} ${p.einheit} · Sonderfall`, nachStk: false };
    else p.verpacken += ` · Bestellung portioniert: ${po.text}`;
  }
  return { o, tier: t, rows, picks, innereien, sonder, nichtVak: nichtVak(S, o) };
}

// ---------- Hackfleisch-Zettel ----------
// Portionierung für den Hack-Zettel: geht ein Teil als Sonderwunsch separat (z. B. mager), nur den Rest portionieren
function hackPortionText(po, ein, gesamt) {
  if (!po) return `${fmtNum(ein, 3)} kg in 1 Tüte`;
  if (ein >= gesamt - 0.0005) return po.text;
  if (po.g > 0) {
    const n = Math.round(ein * 1000 / po.g);
    if (n > 0 && Math.abs(n * po.g / 1000 - ein) < 0.0005) return `${fmtNum(n)} × ${fmtNum(po.g)} g`;
    return `${fmtNum(ein, 3)} kg (Portionen à ${fmtNum(po.g)} g)`;
  }
  return `${fmtNum(ein, 3)} kg in 1 Tüte`;
}
// Hack insgesamt: gewogene/geplante Hack-Kisten, sonst Metzger-Vorgabe
function hackGesamt(S, tierName) {
  const ctx = kistenKontext(S, tierName), hk = ctx.rows.filter(k => k.art === HACK);
  if (hk.length) return { kg: hk.reduce((s, k) => s + num(k.kg), 0), gewogen: hk.every(k => kisteGewogen(k)), quelle: 'kisten' };
  const pp = S.packplaene && S.packplaene[tierName];
  const ma = metzgerauftrag(S, tierName, pp && pp.gruppe ? pp.hackKisteKg : null);
  return { kg: ma ? num(ma.hack.vorgabe) : 0, gewogen: false, quelle: 'plan' };
}
function hackHofladen(S, tierName, t, bestellt) {
  const g = hackGesamt(S, tierName), rest = g.kg - bestellt;
  const T = t && t.glieder ? tier(S, t.glieder[0]) : t;
  const out = { gesamt: g.kg, gewogen: g.gewogen, rest, n500: 0, n1000: 0, restG: 0, text: '', ok: !!(T && T.hackHofOk) };
  if (!(rest > 0.25)) return out;
  const p = Math.min(100, Math.max(0, has(S.settings.hackHof500Prozent) ? num(S.settings.hackHof500Prozent) : 50)) / 100;
  let g500 = Math.floor(rest * p / 0.5 + 1e-9);
  let n1000 = Math.floor((rest - g500 * 0.5) + 1e-9);
  let uebrig = rest - g500 * 0.5 - n1000;
  const dazu = Math.floor(uebrig / 0.5 + 1e-9); g500 += dazu; uebrig -= dazu * 0.5; // was für 1 kg nicht reicht, in 500-g-Päckchen
  out.n500 = g500; out.n1000 = n1000; out.restG = Math.round(uebrig * 1000);
  out.text = [g500 ? `${g500} × 500 g` : '', n1000 ? `${n1000} × 1 kg` : ''].filter(Boolean).join(' + ') + (out.restG >= 50 ? ` + Rest ca. ${out.restG} g` : '');
  return out;
}
function hackHofUmschalten(S, tierName) {
  const T = topfTier(S, tierName); if (!T) return;
  const neu = !hackHofladen(S, tierName, T, 0).ok;
  for (const n of T.glieder || [T.name]) { const x = tier(S, n); if (x) { if (neu) x.hackHofOk = true; else delete x.hackHofOk; } }
}
function hackZettel(S, tierName) {
  const t = topfTier(S, tierName);
  if (!t) return null;
  const hackPk = paketKgArt(S, HACK);
  const rows = [];
  for (const o of ordersOfTopf(S, t)) {
    const ein = qty(S, o, HACK) - specSum(S, o, HACK);
    const pak = num(o.pakete);
    if (!(ein > 0) && !(pak > 0)) continue;
    const po = portionOf(S, o, HACK);
    const vak = vakArtikel(S, o).includes(HACK);
    const ausPak = pak > 0 && hackPk > 0 ? r3(pak * hackPk) : null;
    const pv = num(o.pakVak);
    rows.push({
      nr: o.nr, nrT: nrText(o), name: o.name,
      einzeln: ein > 0 ? r3(ein) : null,
      einzelnAls: ein > 0 ? hackPortionText(po, ein, qty(S, o, HACK)) : '',
      einzelnVak: ein > 0 ? (vak ? 'VAKUUM' : 'Tüte') : '',
      pakete: pak > 0 ? pak : null,
      ausPak,
      ausPakAls: ausPak ? hackPaketText(S, pak, pv) : '',
      pakVak: pak > 0 ? (pv >= pak ? 'VAKUUM' : pv > 0 ? `${pv} Paket(e) VAKUUM, Rest Tüte` : 'Tüte') : '',
      ok: !!o.hackOk,
      ...(o.ohneKisten ? { ohneKisten: true } : {})
    });
  }
  const sumEinzeln = rows.reduce((s, r) => s + num(r.einzeln), 0), sumPak = rows.reduce((s, r) => s + num(r.ausPak), 0);
  // seit 3.7.10: direkt ausgelieferte Bestellungen „Ware nicht aus den Kisten“ nehmen kein Hack aus den Hack-Kisten
  const ohneK = rows.filter(r => r.ohneKisten).reduce((s, r) => s + num(r.einzeln) + num(r.ausPak), 0);
  // Hofladen (seit 3.0.8): was an Hack nach allen Bestellungen übrig bleibt – alles vakuumiert, x % in 500-g-, Rest in 1-kg-Päckchen
  const hof = hackHofladen(S, tierName, t, sumEinzeln + sumPak - ohneK);
  return { tier: t, rows, sumEinzeln, sumPak, hof };
}

// ---------- Innereien ----------
// Abhaken (seit 3.0.6): erledigt-Häkchen auf Hack-Zettel (o.hackOk) und Innereien (o.innOk, Rest je Tier t.innRestOk)
// Topf: Rest-Häkchen stehen bei allen Tieren des Topfs gleich
function innRestOk(S, t, art) { const t0 = t && t.glieder ? tier(S, t.glieder[0]) : t; return !!(t0 && t0.innRestOk && t0.innRestOk[art]); }
function innRestUmschalten(S, tierName, art) {
  const T = topfTier(S, tierName); if (!T) return;
  const neu = !innRestOk(S, T, art);
  for (const n of T.glieder || [T.name]) { const x = tier(S, n); if (!x) continue; x.innRestOk = x.innRestOk || {}; if (neu) x.innRestOk[art] = true; else delete x.innRestOk[art]; }
}
// Nach dem Zuschnitt (seit 3.0.6): tatsächlich vorhandene Innereien (Leber kg gewogen, sonst Stück) – Topf: gilt für alle Tiere zusammen
function innIst(S, t) { const t0 = t && t.glieder ? tier(S, t.glieder[0]) : t; return (t0 && t0.innIst) || {}; }
function innIstSetzen(S, tierName, art, wert) {
  const T = topfTier(S, tierName); if (!T) return;
  for (const n of T.glieder || [T.name]) { const x = tier(S, n); if (!x) continue; x.innIst = x.innIst || {}; if (wert === null) delete x.innIst[art]; else x.innIst[art] = wert; if (!Object.keys(x.innIst).length) delete x.innIst; }
}
function innereien(S, tierName) { return innereienZettel(S, tierName); }
function innereienZettel(S, tierName) {
  const t = topfTier(S, tierName);
  if (!t) return null;
  const st = S.settings;
  const ords = ordersOfTopf(S, t);
  const lp = num(st.leberPortionG) || 500;
  const nT = topfN(t);
  const schaetz = { Leber: num(st.leberKg) * nT, Nieren: num(st.nierenStk) * nT, Herz: num(st.herzStk) * nT, Zunge: num(st.zungeStk) * nT, 'Bäckle': (has(st.baeckleStk) ? num(st.baeckleStk) : 2) * nT };
  const ist = innIst(S, t), vorh = {};
  for (const n of ORGANE) vorh[n] = has(ist[n]) ? num(ist[n]) : schaetz[n];
  const uebersicht = ORGANE.map(n => {
    const best = ords.reduce((s, o) => s + qty(S, o, n), 0);
    const rest = vorh[n] - best;
    let txt;
    if (rest < -1e-9) txt = 'ZU VIEL BESTELLT';
    else if (n === 'Leber') {
      if (rest < 0.05) txt = '–';
      else { const g = Math.round(rest * 1000); txt = `${Math.floor(g / lp)} × ${lp} g vakuumieren` + (g % lp > 0 ? ` + Rest ca. ${g % lp} g` : ''); }
    } else if (Math.abs(rest) < 1e-9) txt = '–';
    else if (n === 'Nieren') txt = `${fmtNum(rest)} × einzeln vakuumieren`;
    else txt = `${fmtNum(rest)} × vakuumieren`;
    return { art: n, vorhanden: vorh[n], schaetz: schaetz[n], gewogen: has(ist[n]), bestellt: best, rest, txt, einheit: n === 'Leber' ? 'kg' : 'Stk', ok: innRestOk(S, t, n) };
  });
  // Zuteilung in Reihenfolge der Bestellungen: reicht es nicht (z. B. nach dem Zuschnitt), fehlt es den letzten
  const pool = Object.assign({}, vorh);
  const rows = ords.filter(o => ORGANE.some(n => qty(S, o, n) > 0)).map(o => {
    const v = vakArtikel(S, o).filter(n => ORGANE.includes(n));
    const po = portionOf(S, o, 'Leber');
    const lq = qty(S, o, 'Leber');
    const fehlt = {};
    for (const n of ORGANE) { const q = qty(S, o, n); if (!(q > 0)) continue; const a = Math.min(q, Math.max(0, pool[n])); pool[n] -= q; if (q - a > 0.001) fehlt[n] = q - a; }
    return { nr: o.nr, nrT: nrText(o), name: o.name, fehlt, leber: lq || null, leberAls: lq > 0 ? (po ? po.text : fmtNum(lq, 3) + ' kg') + (o.pos.Leber && o.pos.Leber.amStueck && (art(S, 'Leber') || {}).amStueck ? ' – am Stück (nicht schneiden)' : '') : '', // seit 3.7.28
      nieren: qty(S, o, 'Nieren') || null, herz: qty(S, o, 'Herz') || null, zunge: qty(S, o, 'Zunge') || null, baeckle: qty(S, o, 'Bäckle') || null,
      vak: v.length ? v.join(' ') : 'nein', ok: !!o.innOk };
  });
  return { tier: t, uebersicht, rows };
}

// ---------- Packliste Kühlhaus ----------
function packliste(S, tierName) {
  const t = topfTier(S, tierName);
  if (!t) return null;
  return { tier: t, rows: ordersOfTopf(S, t).map(o => ({
    nr: o.nr, nrT: nrText(o), name: o.name, tel: o.tel, text: bestellText(S, o), sonder: sonderOf(S, o).map(s => sonderText(S, s)).join('; '),
    schaetz: schaetzpreis(S, o), endbetrag: has(o.endbetrag) ? num(o.endbetrag) : null, status: o.status || 'offen', notiz: o.packNotiz || '', zahlOffen: zahlungOffen(o), lager: lagerText(o), lagerVorschlag: lagerOrtText(lagerVorschlag(S, o).ort) })) };
}

// ---------- Lagerplatz nach dem Packen ----------
// Regel: weniger als X Artikel UND leichter als Y kg -> Kühlschrank, sonst Metzgerkiste im Kühlraum
const LAGER = ['Kühlschrank', 'Kühlraum'];
function lagerVorschlag(S, o) {
  const st = S.settings;
  const maxArt = num(st.lagerMaxArtikel) || 3, maxKg = num(st.lagerMaxKg) || 5;
  let artikel = S.artikel.filter(a => qty(S, o, a.name) > 0).length + (num(o.pakete) > 0 ? 1 : 0);
  const t = tier(S, o.tier);
  const paketKg = paketGewicht(S);
  const kg = einzelKg(S, o) + num(o.pakete) * paketKg;
  const klein = artikel < maxArt && kg < maxKg;
  return { ort: klein ? 'Kühlschrank' : 'Kühlraum', artikel, kg, grund: `${artikel} Artikel, ca. ${fmtNum(kg, 1)} kg` };
}
// Lagerplatz-Nummer (seit 1.9.7 nur Zahl): Kühlschrank → „Fach n“, Kühlraum → „Kiste n“; alte Freitexte bleiben lesbar
const lagerNr = o => { const m = String((o && o.lagerPlatz) || '').match(/\d+/); return m ? +m[0] : null; };
const lagerPlatzText = o => { const p = String(o.lagerPlatz || '').trim(); if (!p) return ''; return /^\d+$/.test(p) ? (o.lagerOrt === 'Kühlschrank' ? 'Fach ' : 'Kiste ') + p : p; };
// Bezahlung (seit 1.9.7): abgeholt, aber noch nicht bezahlt → Erinnerung auf der Übersicht
const zahlungOffen = o => !!o && (o.status || 'offen') === 'abgeholt' && !!o.zahlungOffen;
// rote Metzgerkiste ausgeliehen (seit 3.7.31, Wunsch Nutzer 12.12.): Haken beim Abholen, bleibt bis „zurückgegeben“ – unabhängig von Status und Tier-Abschluss
const roteKisteAus = o => !!o && !!o.name && !!o.roteKiste;
const roteKisten = S => (S.bestellungen || []).filter(roteKisteAus).sort((a, b) => String(a.abgeholtAm || '').localeCompare(String(b.abgeholtAm || '')) || a.nr - b.nr);
const offeneZahlungen = S => (S.bestellungen || []).filter(zahlungOffen).sort((a, b) => String(a.abgeholtAm || '').localeCompare(String(b.abgeholtAm || '')) || a.nr - b.nr);
// Noch nicht abgeholt (seit 3.7.13, Wunsch Nutzer 28.11.): gepackte Bestellungen aller Tiere – auch aus dem Archiv –
// bleiben sichtbar, bis sie abgeholt sind. Gelb nach x Tagen seit dem Packen (Einstellung abholGelbTage, Standard 3; kein Wochentag).
const abholGelbTage = S => { const n = num(S && S.settings && S.settings.abholGelbTage); return n >= 1 ? Math.round(n) : 3; };
const gepacktSeitTagen = o => o && o.gepacktAm ? Math.max(0, tageZwischen(o.gepacktAm, todayISO())) : 0;
const abholUeberfaellig = (S, o) => !!o && (o.status || 'offen') === 'gepackt' && !!o.gepacktAm && gepacktSeitTagen(o) >= abholGelbTage(S);
const nichtAbgeholt = S => (S.bestellungen || []).filter(o => o.name && (o.status || 'offen') === 'gepackt')
  .sort((a, b) => String(a.gepacktAm || '').localeCompare(String(b.gepacktAm || '')) || a.nr - b.nr);
// Bestellungen, die nach dem Tier-Abschluss noch etwas brauchen: nicht abgeholt (gepackt) oder Bezahlung offen
const nochOffenNachAbschluss = o => !!o && o.name && ((o.status || 'offen') === 'gepackt' || zahlungOffen(o));
// archivierte Tiere, bei denen noch Bestellungen nicht abgeholt oder nicht bezahlt sind (Abholliste bleibt erreichbar)
const archivTiereOffen = S => S.tiere.filter(t => t.archiv && S.bestellungen.some(o => o.tier === t.name && nochOffenNachAbschluss(o)))
  .sort((a, b) => (a.abhol || '').localeCompare(b.abhol || '') || a.name.localeCompare(b.name));
// Status setzen mit allem, was dazugehört (abgeholt am, fester Preis, Lager leeren bei „offen“)
function statusSetzen(S, o, neu, zahlungOffenJa) {
  o.status = neu;
  if (neu === 'offen') { o.lagerOrt = ''; o.lagerPlatz = ''; o.gepacktAm = null; delete o.fehltBeimPacken; }
  // 3.7.13: „direkt ausgeliefert“ gilt nur bei „abgeholt“ – zurück auf gepackt/offen rechnen Kisten und Hofladen wieder mit der Bestellung
  if (neu !== 'abgeholt') { delete o.ohneKisten; delete o.direkt; }
  if (neu === 'abgeholt') { o.abgeholtAm = o.abgeholtAm || todayISO(); if (zahlungOffenJa !== undefined) o.zahlungOffen = !!zahlungOffenJa; preisFestsetzen(S, o); }
  else { delete o.abgeholtAm; delete o.zahlungOffen; if (!preisBleibtFest(S, o)) delete o.preisFest; }
  wertAktualisieren(S, o, true);
}
// Direkt ausgeliefert (seit 3.7.5, Wunsch Nutzer 27.11.): ohne Kommissionieren gleich „abgeholt“.
// ausKisten=false: Ware war nicht in den Kisten (beim Metzger extra gerichtet) → Kisten und Hofladen-Reste rechnen ohne diese Bestellung.
function direktAbgeholt(S, o, zahlungOffenJa, ausKisten) {
  if (ausKisten) delete o.ohneKisten; else o.ohneKisten = true;
  o.direkt = true;
  statusSetzen(S, o, 'abgeholt', zahlungOffenJa);
}
// Anzeige (seit 3.7.11, Wunsch Nutzer 27.11.): gespeichert bleibt „Kühlraum“, angezeigt wird „Kühlauto“ – es gibt nach dem Metzger kein Kühlhaus/Kühlraum
const lagerOrtText = ort => ort === 'Kühlraum' ? 'Kühlauto' : ort || '';
const lagerText = o => o.lagerOrt ? (o.lagerOrt === 'Kühlraum' ? 'Kühlauto (Metzgerkiste)' : o.lagerOrt) + (o.lagerPlatz ? ' – ' + lagerPlatzText(o) : '') : '';

// ---------- Hofladen ----------
function hofladenSummen(S, jahr) {
  const m = {};
  for (const h of S.hofladen) {
    if (jahr && !String(h.datum).startsWith(String(jahr))) continue;
    const key = h.art + '|' + h.einheit;
    m[key] = (m[key] || 0) + num(h.rest);
  }
  return Object.entries(m).map(([k, v]) => ({ art: k.split('|')[0], einheit: k.split('|')[1], summe: r2(v) }));
}

// ---------- Datenstand ----------
function leererStand() {
  const d = JSON.parse(JSON.stringify(DEFAULTS));
  const S0 = {
    app: 'Bestellsystem Bergwiesenhof', version: 1, schema: 10, gespeichert: null,
    artikel: d.artikel, settings: d.settings, auto: d.auto, wege: d.wege,
    kunden: [], tiere: [], bestellungen: [], kisten: [], hofladen: [], termine: [],
    metzgerManuell: {}, packplaene: {}, letzteSicherung: null
  };
  S0.settings.preislisten = [preislisteAus(S0, parseDate(S0.settings.preiseAb) || '2000-01-01')];
  return S0;
}
function bewegungsdatenLeeren(S, mitKunden) {
  delete S.letzteNr; S.bestellungen = []; S.tiere = []; S.termine = []; S.kisten = []; S.hofladen = []; S.metzgerManuell = {}; S.packplaene = {};
  if (mitKunden) S.kunden = [];
}
// Teilstück „Bug (dickes Bugstück & Schaufelstück)“ in Bug + Bugblatt (Schaufelstück) trennen (seit 3.7.11)
const BUG_ALT = 'Bug (dickes Bugstück & Schaufelstück)', BUG_NEU = 'Bug (dickes Bugstück)', BUGBLATT = 'Bugblatt (Schaufelstück)';
function bugblattTrennen(x) {
  const L = x.settings && Array.isArray(x.settings.bratenTeile) ? x.settings.bratenTeile : null; if (!L) return false;
  const i = L.findIndex(b => b && sameText(b.name, BUG_ALT)); if (i < 0) return false;
  if (L.some(b => b && sameText(b.name, BUGBLATT))) return false;
  const b = L[i], n = num(b.stueck) || 4, hb = Math.max(1, Math.round(n / 2)), kgR = num(b.kg) * n, kgB = has(b.kgBulle) && num(b.kgBulle) > 0 ? num(b.kgBulle) * n : null;
  // Gewichte: dickes Bugstück ca. 5/8, Schaufelstück ca. 3/8 des bisherigen Bugs (Rind 2 × 5 kg + 2 × 3 kg = 16 kg wie bisher)
  const teil = (f, name) => ({ name, stueck: hb, kg: r3(kgR * f / hb), bug: !!b.bug, kgBulle: kgB ? r3(kgB * f / hb) : null,
    refMin: has(b.refMin) ? r3(num(b.refMin) * f * 1000) / 1000 : undefined, refMax: has(b.refMax) ? r3(num(b.refMax) * f * 1000) / 1000 : undefined,
    kgMin: has(b.kgMin) ? r2(num(b.kgMin) * n * f / hb) : undefined, kgMax: has(b.kgMax) ? r2(num(b.kgMax) * n * f / hb) : undefined });
  const bug = teil(5 / 8, BUG_NEU), blatt = teil(3 / 8, BUGBLATT);
  for (const o of [bug, blatt]) for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  L.splice(i, 1, bug, blatt);
  // offene Verweise auf das alte Teilstück → Bug (archivierte Tiere bleiben, wie sie sind)
  const archiv = new Set((x.tiere || []).filter(t => t && t.archiv).map(t => t.name));
  const um = v => v && sameText(v, BUG_ALT) ? BUG_NEU : v;
  // 3.7.13: „ganzes Stück Bug“ (altes Stück ca. 4 kg) passt nicht mehr auf das dicke Bugstück (5 kg) → wird zum kg-Wunsch mit dem bisherigen
  // geschätzten Gewicht (höchstens die bestellte Braten-Menge). Je Tier wird zuerst das dicke Bugstück belegt (was dort schon als kg-Wunsch steht,
  // ist abgezogen), der Rest kommt aus dem Bugblatt – die alten Stücke waren ja beides gemischt. Vermerk im Wunschtext.
  const typVon = nm => { const t = (x.tiere || []).find(t => t && t.name === nm); return t && t.typ === 'Bulle' ? 'Bulle' : 'Rind'; };
  const kgAlt = typ => typ === 'Bulle' && kgB ? kgB / n : kgR / n;
  const platzVon = (o, typ) => bug.stueck * (typ === 'Bulle' && bug.kgBulle ? bug.kgBulle : bug.kg);
  const offen = (x.bestellungen || []).filter(o => o && !archiv.has(o.tier) && Array.isArray(o.sonder)).sort((p, q) => rangVon(p) - rangVon(q) || num(p.nr) - num(q.nr));
  const frei = {};
  for (const o of offen) {
    for (const s of o.sonder.slice()) {
      if (!s || !s.teil || !sameText(s.teil, BUG_ALT)) continue;
      s.teil = BUG_NEU;
      const tn = String(o.tier || ''), typ = typVon(tn.split(TOPF_SEP)[0]), q = qty(x, o, BRATEN), nG = Math.round(num(s.ganz));
      if (!(tn in frei)) frei[tn] = platzVon(o, typ);
      let kg;
      if (nG > 0) {
        kg = r2(q > 0 ? Math.min(nG * kgAlt(typ), q) : nG * kgAlt(typ));
        delete s.ganz;
        s.wunsch = [s.wunsch || '', `vorher ${nG === 1 ? '1 ganzes Stück' : nG + ' ganze Stücke'} Bug`].filter(Boolean).join(' – ');
      } else kg = num(s.menge);
      if (!(kg > 0)) continue;
      const aufBug = r2(Math.max(0, Math.min(kg, frei[tn] - 0.05)));
      frei[tn] -= aufBug;
      if (aufBug > 0.001) { s.menge = aufBug; if (kg - aufBug > 0.001) o.sonder.splice(o.sonder.indexOf(s) + 1, 0, Object.assign({}, s, { teil: BUGBLATT, menge: r2(kg - aufBug) })); }
      else { s.teil = BUGBLATT; s.menge = kg; }
    }
  }
  // Kisten: nur nicht archivierte Tiere (alle Tiere einer gemeinsamen Abholung archiviert → bleibt, wie es ist)
  for (const k of x.kisten || []) { if (k && k.teil && !keyNamen(k).every(t => archiv.has(t))) k.teil = um(k.teil); }
  for (const t of x.tiere || []) { if (!t || t.archiv) continue; for (const h of t.hofPacks || []) if (h && h.teil) h.teil = um(h.teil); for (const e of t.erfassung || []) if (e && e.teil) e.teil = um(e.teil); }
  return true;
}
function standPruefen(x) {
  if (!x || typeof x !== 'object' || !Array.isArray(x.bestellungen) || !Array.isArray(x.artikel)) throw new Error('Keine gültige Sicherungsdatei des Bestellsystems.');
  const base = leererStand();
  const altSchema = num(x.schema);
  if (!(altSchema >= 8)) throw new Error('Die Sicherung stammt aus einer Version vor 1.9.0 und kann nicht mehr eingespielt werden.');
  const hattePreislisten = !!(x.settings && Array.isArray(x.settings.preislisten) && x.settings.preislisten.length);
  const tolNeu = !(x.settings && x.settings.kommTol35); // vor dem Mischen mit den Standardwerten merken
  const autoNeu = !(x.settings && x.settings.autoH375);
  const bugNeu = !(x.settings && x.settings.bugblatt3711);
  for (const k of Object.keys(base)) if (x[k] === undefined) x[k] = base[k];
  x.settings = Object.assign({}, base.settings, x.settings);
  // letzte Bestellung und Anlagedatum je Kunde (für die Löschfrist; bleibt auch erhalten, wenn Bestellungen gelöscht werden)
  const kIdx = bestellIndex(x); // seit 3.6: Index statt Kunden × Bestellungen (App-Start mit 3 Jahren Daten ~2 s schneller)
  (x.kunden || []).forEach(k => {
    k.letzte = (kIdx.get(nameKey(k.name)) || []).reduce((m, o) => (o.eingang || '') > m ? o.eingang : m, k.letzte || '');
    if (!k.angelegt) k.angelegt = k.letzte || todayISO();
  });
  // Version 1.9.6: Sicherungen vor 1.9.0 werden nicht mehr umgebaut (alte Umbauschritte entfernt)
  ['preislisteTitel', 'skKg', 'fkKg', 'preisTuete'].forEach(f => delete x.settings[f]);
  // Toleranz beim Kommissionieren (seit 3.7.3, Wunsch Nutzer 26.11.): Standard ±35 % statt ±15 % – einmalig umstellen, eigener anderer Wert bleibt
  if (tolNeu) { if (!has(x.settings.kommToleranz) || num(x.settings.kommToleranz) === 15) x.settings.kommToleranz = 35; x.settings.kommTol35 = true; }
  // Stapelhöhen im Auto (seit 3.7.5, Korrektur Nutzer 27.11.): vorne/hinten links+rechts und Mitte Mitte 5, vorne Mitte 4 – einmalig, nur wo noch der alte Standard steht
  if (autoNeu) { const neu = { 'hinten links': [4, 5], 'hinten rechts': [4, 5], 'vorne rechts': [4, 5], 'Mitte Mitte': [4, 5], 'vorne Mitte': [3, 4], 'vorne links': [4, 5] };
    (Array.isArray(x.auto) ? x.auto : []).forEach(f => { const n = Object.keys(neu).find(k => sameText(k, f.name)); if (n && num(f.hoehe) === neu[n][0]) f.hoehe = neu[n][1]; }); x.settings.autoH375 = true; }
  // Bugblatt (seit 3.7.11, Wunsch Nutzer 27.11.): das Schaufelstück hing am Bug – jetzt eigenes Teilstück „Bugblatt (Schaufelstück)“.
  // Einmalig, nur wenn noch das alte gemeinsame Teilstück in der Liste steht; offene Verweise (Sonderwünsche, Kisten) zeigen danach auf den Bug.
  if (bugNeu) { bugblattTrennen(x); x.settings.bugblatt3711 = true; }
  // seit 3.7.13: Bestellwert aus den Kommissionier-Gewichten – einmalig für Bestellungen ohne Endbetrag nachtragen (Hand-Endbeträge bleiben)
  // Zugang im Auto (seit 3.7.15, Angabe Nutzer 08.12.): Hack (vorne rechts) ist zuerst raus, dann kommt man über die rechte Tür
  // direkt an Mitte rechts und vorne Mitte – einmalig, nur wo noch der alte Standardtext steht
  // seit 3.7.19: Teilstück, das nicht zum Artikel gehört (z. B. Siedfleisch „Hochrippe“), entfernen – bei jedem Laden, kostet nichts
  (Array.isArray(x.kisten) ? x.kisten : []).forEach(k => { if (k && k.teil && k.art !== BRATEN && !teilAuswahl(x, k.art).includes(k.teil)) delete k.teil; });
  if (!x.settings.zugang3715) { const neu = { 'Mitte rechts': ['wenn hinten rechts leer', 'wenn vorne rechts oder hinten rechts leer'], 'vorne Mitte': ['wenn Mitte leer', 'wenn vorne rechts leer'] };
    (Array.isArray(x.auto) ? x.auto : []).forEach(f => { const n = Object.keys(neu).find(k => sameText(k, f.name)); if (n && sameText(f.zugang || '', neu[n][0])) f.zugang = neu[n][1]; }); x.settings.zugang3715 = true; }
  // seit 3.7.16 (Keep it simple): nur noch ein Notizfeld je Bestellung – die alte „Notiz intern“ wandert einmalig in die Notiz zur Bestellung
  if (!x.settings.notiz3716) { (x.bestellungen || []).forEach(o => { const n = String(o.notiz || '').trim(); if (n) { const p = String(o.packNotiz || '').trim(); o.packNotiz = p && p.includes(n) ? p : [p, n].filter(Boolean).join('\n'); } o.notiz = ''; }); x.settings.notiz3716 = true; }
  // seit 3.7.16 (Keep it simple): der alte, berechnete Kistenplan (vor 3.7) ist entfernt – noch vorhandene alte Kistenzeilen einmalig auf
  // „Kisten von Hand“ umstellen (wie früher der Knopf „Auf Kisten von Hand umstellen“; gewogene kg bleiben als Gewicht erhalten)
  // seit 3.7.28 (Wunsch Nutzer 11.12.): Leber auch „am Stück“ (ganzes Stück zum selber Schneiden) – einmalig einschalten, in der Preisliste änderbar
  if (!x.settings.leberAmStueck3728) { const l = (x.artikel || []).find(a => a.name === 'Leber'); if (l) l.amStueck = true; x.settings.leberAmStueck3728 = true; }
  if (!x.settings.kistenHand3716) { const alt = [...new Set((x.kisten || []).filter(k => !k.hand).map(k => k.tier))]; for (const n of alt) { try { handUmstellen(x, String(n).split(TOPF_SEP)[0]); } catch (e) { console.warn('Umstellen Kisten', n, e); } } x.packplaene = {}; x.settings.kistenHand3716 = true; }
  if (!x.settings.wert3713) { (x.bestellungen || []).forEach(o => { if (!has(o.endbetrag)) wertAktualisieren(x, o); }); x.settings.wert3713 = true; }
  if (!(altSchema >= 9)) {
    // Bäckle bekommt einen Preis (15 €/kg) in der aktuellen und allen kommenden Preislisten, falls dort noch 0 €/kg
    const heute = todayISO(), akt = Array.isArray(x.settings.preislisten) && x.settings.preislisten.length ? preislisteAm(x, heute) : null;
    (x.settings.preislisten || []).forEach(p => { if ((p === akt || p.ab > heute) && p.preise && !(num(p.preise['Bäckle']) > 0)) p.preise['Bäckle'] = 15; });
    const bk = (x.artikel || []).find(a => a.name === 'Bäckle'); if (bk && !(num(bk.preis) > 0)) bk.preis = 15;
    x.schema = 9;
  }
  // Version 3.5 (Schema 10): Abholtermine – je Abholdatum der aktiven Tiere ein Termin (Bestellungen bleiben bei ihren Tieren)
  if (!(altSchema >= 10)) x.schema = 10;
  termineAbgleichen(x);
  terminBinden(x); // seit 3.6: Bestellungen, die über die Termin-Seite an einem Termin MIT Tier hängen geblieben sind, aufs Tier legen
  // Version 1.9.5: Preislisten mit „gültig ab“ – bisherige Preise werden die erste Preisliste
  if (!hattePreislisten) {
    const ab = parseDate(x.settings.preiseAb) || '2000-01-01';
    x.settings.preislisten = [preislisteAus(x, ab)];
  }
  preiseAbgleichen(x);
  (x.bestellungen || []).forEach(o => { if ((!has(o.preisFest) || !o.fest) && o.name && preisBleibtFest(x, o)) { const pf = o.preisFest; preisFestsetzen(x, o); if (has(pf)) o.preisFest = pf; } }); // 3.7.30: o.fest nachtragen, alter fester Preis bleibt
  // seit 3.7.30: Wade läuft als Braten. „Beinscheiben am Stück“ wird abgeschaltet; offene, noch nicht gewogene Bestellungen damit werden
  // umgestellt (Braten, Teilstück Wade, am Stück). Gepackte/abgeholte bleiben, wie sie sind.
  if (!x.settings.wade3730) {
    const b = (x.artikel || []).find(a => a.name === BEIN);
    if (b && b.amStueck) for (const o of x.bestellungen || []) {
      const p = o && o.pos && o.pos[BEIN]; if (!p || !p.amStueck || !(num(p.anzahl) > 0)) continue;
      if ((o.status || 'offen') !== 'offen' || (o.komm && Object.keys(o.komm).length) || (tier(x, o.tier) || {}).archiv) continue;
      o.sonder = o.sonder || [];
      if (o.sonder.some(s => s && s.art === BRATEN && s.zeile && num(s.ganz) > 0)) continue;
      const n = Math.round(num(p.anzahl)), kg = wadeKg(x, o.tier), br = o.pos[BRATEN];
      if (!br) { o.pos[BRATEN] = { menge: null, anzahl: n, g: null, vak: p.vak !== false }; o.sonder.push({ zeile: true, art: BRATEN, menge: r3(n * kg), wunsch: '', teil: WADE_TEIL, ganz: n }); }
      else {
        const q = qty(x, o, BRATEN);
        if (!(num(br.menge) > 0) || br.pack) o.packNotiz = [o.packNotiz || '', `Braten war: ${(portionOf(x, o, BRATEN) || { text: fmtNum(q, 3) + ' kg' }).text}, dazu ${n === 1 ? '1 Wade' : n + ' Waden'} am Stück`].filter(Boolean).join('\n');
        br.menge = r3(q + n * kg); br.anzahl = null; br.g = null; delete br.pack;
        o.sonder.push({ art: BRATEN, menge: r3(n * kg), wunsch: '', teil: WADE_TEIL, ganz: n });
      }
      delete o.pos[BEIN];
    }
    if (b) b.amStueck = false;
    if (!has(x.settings.maxWaden) || num(x.settings.maxWaden) === 4) x.settings.maxWaden = 2;
    x.settings.wade3730 = true;
  }
  // Version 1.9.3: Archiv ist Archiv – Stand archivierter Tiere einmalig festhalten (falls noch nicht geschehen)
  (x.tiere || []).forEach(t => { if (t.archiv && !t.archivStand) archivStandFesthalten(x, t); });
  return x;
}

if (typeof module !== 'undefined') module.exports = {
  direktAbgeholt, autoStapel, kisteStellen, autoGepackt, autoGepacktSetzen, usRouladen, usRouladenSetzen, kistenOhnePlatz, autoSperrFelder, kommReihenfolge, umstellenUebernehmen, vakStandard, spaeterSetzen, spaeterOffen, spaeterArtikel, beimAbholenDazu, platzText, num, has, r1, r2, r3, roundUp, fmtNum, fmtIn, fmtKg, fmtEur, fmtDate, parseDate, todayISO, sameText,
  art, einheitForm, istOrgan, statSigNeu, teilBleibtEtwas, sonderAnpassen, ganzMehr, nameKey, bezugstermin, erfassungLuecken, statistikGrund, unvollstaendig, topfGemischt, innPickAbgleich, innOkUmschalten, ausbeuteArtikel, qty, sonderOf, specSum, sonderText, ganzArt, ganzStueckKg, ganzWunschFehlt, bugWunsch, bratenTeile, portionenOf, portionOf, vakArtikel, istVak,
  nichtVak, wadeKg, wadenJeTier, bestellungAufloesen, packParse, packGilt, PACK_GEMISCHT, nrVergeben, ohneFest, packListe, packTeilen, formUmzugAufraeumen, schaetzpreis, bestellText, einzelKg, formFehler, ordersOfTier, nextNr, tier, sgRechnung, yieldArt,
  tierInfo, lagerVorschlag, lagerOrtText, lagerText, zahlungOffen, offeneZahlungen, roteKisteAus, roteKisten, statusSetzen, lagerNr, lagerPlatzText, anteilVon, teilZeilen, teilFehlmengen, fehlDetail, fehlKgText, teilVorschlag, bestellungTeilen, mengencheckTier, mengencheck, tierVorschlag, wartelistePassend, wartelistePruefung, tierUmbenennen, kundePflegen, kundenStat, kundenVorschlaege, bestellIndex, ANONYM, kundeLetzte, kundenFrist, inaktiveKunden, kundeAnonymisieren,
  mengenpruefung, metzgerauftrag, topfTier, topfAus, topfN, ordersOfTopf, tierAnzeige, kistenKontext, abschlussNamen, mengencheckT, TOPF_SEP, abholGruppe, kistenRows, kistenTiere, SONDERKISTE, kistenZuruecksetzen, kistenGewogenAnzahl, kistenCalc, tierAbschliessen,
  wadeFleisch, wadeWunsch, WADE_TEIL, gulAnteilVon, kommEntfernen, bestellungVerschieben, bugblattTrennen, BUGBLATT, kommissionierung, hackZettel, innereien, packliste, hofladenSummen, leererStand, bewegungsdatenLeeren, standPruefen,
  gewogenerWert, wertAktualisieren, werteAuffrischen, terminAbgearbeitet, terminAbgeschlossen, terminArchivBestellungen, terminNochOffen, terminNurNochAbholung, nochOffenText, abholGelbTage, gepacktSeitTagen, abholUeberfaellig, nichtAbgeholt, nochOffenNachAbschluss, archivTiereOffen, zusageText, zusageSetzen, sonderMetzger, terminZiele, zielTermin, zielVon, zielText, zielSetzen, passtAufZiel, terminAuto, naechsterTermin, terminFehlmengen, nrText, vorziehKandidaten, vorziehen, terminObergrenze,
  tierText, termine, terminById, terminAm, istTerminWarte, terminTiere, terminArchivTiere, terminVon, ordersOfTermin, termineAbgleichen, terminBinden, terminAnlegen, terminDatumAendern, terminLoeschen, terminTierZuordnen, terminVorschlag,
  gewichtsvorschlag, mindestGewicht, terminMengenliste, siedHackAnteil, fleischBilanz, SIED, BRATEN,
  HACK, GULASCH, ORGANE, OCHS, ochsGanz, anteilRef, teilKgRef, ausbeuteStatistik, gemessen, gemessenRoh, ausbeuteTier, erfassungSumme, preislisten, preislisteAm, preisFestsetzen, preisBleibtFest, preisDatum, artPreis, paketPreisKg, vakPreisPaket, preiseAbgleichen, preislisteAus, kistenAusbeute, kisteGewogen, KISTEN_AUSBEUTE, archivStandFesthalten, zaehltStatistik, STAT_MIN_TIERE, setDefaults: d => { global.DEFAULTS = d; }
};
