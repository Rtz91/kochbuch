'use strict';
/* Kochbuch: Oberfläche ohne Framework.
   Ansichten hängen am Hash: (leer) Übersicht, #plus Hinzufügen, #pizzen Pizza-Seite, #pizza Teigrechner, #r-ID Rezept, #koch-ID Kochansicht, #neu, #edit-ID,
   #woche oder #woche-DATUM Wochenplan, #einkauf Einkaufsliste, #kauf-ID und #kauf-DATUM Zutaten auswählen, #ki Rezeptideen, #zettel Einkaufszettel auswerten, #mehr, #timer laufende Timer, #https sichere Verbindung, #waage Küchenwaage, #ofen Pizzaofen, #papierkorb */

if (window !== top) document.documentElement.classList.add('framed');
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const app = $('#app');

const CATEGORIES = ['Frühstück', 'Vorspeise', 'Suppe', 'Salat', 'Hauptgericht', 'Beilage', 'Dessert',
  'Kuchen & Gebäck', 'Brot', 'Soße & Dip', 'Getränk', 'Grundrezept'];

const ICONS = {
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', back: 'M15 5l-7 7 7 7', x: 'M6 6l12 12M18 6L6 18',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16.2 16.2L21 21',
  heart: 'M12 20S3.5 15 3.5 9A4.6 4.6 0 0112 6.6 4.6 4.6 0 0120.500 9c0 6-8.500 11-8.500 11z',
  pen: 'M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19zM14 6.500l3.500 3.500',
  clock: 'M12 7a7 7 0 100 14 7 7 0 000-14zM12 10.500V14l2 1.500M9.500 3h5',
  dice: 'M5 4h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1zM8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01',
  pizza: 'M12 21L3.500 6.500C9 3 15 3 20.500 6.500zM5.200 9.400c4.500-2.500 9.100-2.500 13.600 0M10 12h.01M13.500 14h.01',
  flame: 'M12 3c.5 3.500 5.500 5.500 5.500 11a5.500 5.500 0 01-11 0c0-2.200 1-3.800 2.300-5 .2 1.700 1 2.600 1.900 3C10.300 9 10.500 5.500 12 3z',
  camera: 'M4 8h3.500L9 5.500h6L16.500 8H20a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1zM12 10a3.500 3.500 0 100 7 3.500 3.500 0 000-7z',
};
Object.assign(ICONS, {
  scale: 'M4 4.500h16M12 4.500V8M6.500 8h11L20 20H4zM12 17.200a3.200 3.200 0 100-6.400 3.200 3.200 0 000 6.400zM12 14l1-1',
  book: 'M5 4.500h11a3 3 0 013 3V20H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11',
  week: 'M5 6h14a1 1 0 011 1v12a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1zM4 10.500h16M8.500 3.500V7M15.500 3.500V7',
  cart: 'M3 4h2.500l2.200 11h10.300L20.500 7.500H6.200M9 19.500h.01M17 19.500h.01',
  more: 'M4 7h16M4 12h16M4 17h16',
  star: 'M12 3.800l2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z',
  trash: 'M4.500 7h15M9.500 7V4.500h5V7M6.500 7l1 13h9l1-13M10 11v5.500M14 11v5.500',
  spark: 'M10.500 5l1.900 5.100 5.100 1.900-5.100 1.900-1.900 5.100-1.900-5.100L3.500 12l5.100-1.900zM18.500 3.500v5M16 6h5M18.500 16.500v4M16.500 18.500h4',
  up: 'M6 14.500l6-6 6 6', down: 'M6 9.500l6 6 6-6',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 017 0v3',
  save: 'M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14',
});
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;

/* ---------- Server ---------- */
const APP = '1.13.0';               // gleiche Nummer wie VERSION in server.py
const noNet = () => Object.assign(new Error('Keine Verbindung zum Kochbuch. Bist du im Heimnetz?'), { offline: true });
const serverApi = {
  // Unterwegs wartet der Browser mitunter eine Minute auf die Adresse von zu Hause. Eine kurze Anfrage klärt das schneller.
  near(answer) {
    const there = fetch('health', { cache: 'no-store', signal: AbortSignal.timeout?.(4000) }).then(res => res.ok, () => false);
    return Promise.race([answer, there.then(ok => { if (!ok) throw noNet(); return answer; })]);
  },
  async call(method, path, body, raw) {
    let res;
    try {
      res = await fetch(path, {
        method, cache: 'no-store',
        headers: { 'X-Kochbuch': '1', ...(raw ? {} : { 'Content-Type': 'application/json' }) },
        body: raw || (method === 'GET' ? undefined : JSON.stringify(body ?? {})),
      });
    } catch {
      throw noNet();
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !locked) { locked = true; render(); }
    if (!res.ok) throw Object.assign(new Error(data.fehler || `Fehler ${res.status}`), { status: res.status, data });
    return data;
  },
  list() { return this.call('GET', 'api/recipes'); },
  save(r) { return r.id ? this.call('PUT', `api/recipes/${r.id}`, r) : this.call('POST', 'api/recipes', r); },
  favorite(id, favorite) { return this.call('PATCH', `api/recipes/${id}`, { favorite }); },
  remove(id) { return this.call('DELETE', `api/recipes/${id}`); },
  restore(id) { return this.call('POST', `api/recipes/${id}/restore`); },
  removeExamples() { return this.call('DELETE', 'api/examples'); },
  rate(id, stars, text) { return this.call('POST', `api/recipes/${id}/ratings`, { stars, text }); },
  unrate(id, rating) { return this.call('DELETE', `api/recipes/${id}/ratings/${rating}`); },
  trash() { return this.call('GET', 'api/trash'); },
  purge(id) { return this.call('DELETE', id ? `api/trash/${id}` : 'api/trash'); },
  plan() { return this.call('GET', 'api/plan'); },
  planAdd(entry) { return this.call('POST', 'api/plan', entry); },
  planChange(id, entry) { return this.call('PATCH', `api/plan/${id}`, entry); },
  planRemove(id) { return this.call('DELETE', `api/plan/${id}`); },
  shopping() { return this.near(this.call('GET', 'api/shopping')); },
  shoppingAdd(items) { return this.near(this.call('POST', 'api/shopping', { items })); },
  shoppingRename(uid, text) { return this.near(this.call('PATCH', 'api/shopping', { uid, text })); },
  shoppingRemove(uid) { return this.near(this.call('DELETE', 'api/shopping', { uid })); },
  shoppingStaples(staples) { return this.call('PUT', 'api/shopping/staples', { staples }); },
  shoppingAisle(key, aisle) { return this.near(this.call('PUT', 'api/shopping/aisle', { key, aisle })); },
  shoppingTick(uid, done) { return this.near(this.call('PATCH', 'api/shopping', { uid, done })); },
  shoppingRefresh() { return this.call('POST', 'api/shopping/refresh'); },
  shoppingForget(key) { return this.call('DELETE', 'api/shopping/often', { key }); },
  shoppingClear() { return this.near(this.call('DELETE', 'api/shopping/done')); },
  shoppingList(list) { return this.call('PUT', 'api/shopping', { list }); },
  // panel ist die Seite des Kochbuchs in Home Assistant. Gebraucht wird sie unterwegs, darum merkt sie sich das Handy.
  async access() { const a = await this.call('GET', 'api/access'); store.set('panel', a.panel || null); return a; },
  unlock(pin) { return this.call('POST', 'api/access', { pin }); },
  setPin(pin) { return this.call('PUT', 'api/access', { pin }); },
  setCloudflare(account, token) { return this.call('PUT', 'api/cloudflare', { account, token }); },
  backup: 'api/backup',
  restoreBackup(file) { return this.call('POST', 'api/backup', null, file); },
  async upload(blob) { return (await this.call('POST', 'api/images', null, blob)).image; },
  url: name => name.startsWith('beispiele/') ? `${name}?2` : `bilder/${name}`,
  async canRead() { return (await this.call('GET', 'api/import')).ki; },
  // Liefert einen Vorschlag, gespeichert wird erst nach dem Prüfen.
  async read({ images = [], text = '' }, signal, what = 'import') {
    const names = [];
    for (const blob of images) names.push(await this.upload(blob));
    return this.wait(await this.call('POST', `api/${what}`, { images: names, text }), signal);
  },
  readList(material, signal) { return this.read(material, signal, 'lists'); },
  async canCook() { return (await this.call('GET', 'api/import')).ideen; },
  async suggest(text, signal) { return this.wait(await this.call('POST', 'api/ideas', { text }), signal); },
  async estimate(id, signal) { return this.wait(await this.call('POST', `api/recipes/${id}/nutrition`), signal); },
  scale() { return this.call('GET', 'api/scale'); },
  setScale(id, fine) { return this.call('PUT', 'api/scale', { id, fine }); },
  weight(fine) { return this.call('GET', `api/scale/${fine ? 'fine' : 'now'}`); },
  climate() { return this.call('GET', 'api/climate'); },
  setClimate(id) { return this.call('PUT', 'api/climate', { id }); },
  https() { return this.call('GET', 'api/https'); },
  setHttps(host) { return this.call('PUT', 'api/https', { host }); },
  oven() { return this.call('GET', 'api/oven'); },
  ovenNow() { return this.call('GET', 'api/oven/now'); },
  setOven(sensor) { return this.call('PUT', 'api/oven', { sensor }); },
  ovenStart(oven) { return this.call('POST', 'api/oven', oven); },
  ovenAgain() { return this.call('POST', 'api/oven/timer'); },
  ovenStop() { return this.call('DELETE', 'api/oven'); },
  phones() { return this.call('GET', 'api/phones'); },
  phoneTest(phone, loud) { return this.call('POST', 'api/phones/test', { phone, loud }); },
  phoneQuiet(phone) { return this.call('POST', 'api/phones/quiet', { phone }); },
  timers() { return this.call('GET', 'api/timers'); },
  async timerStart(timer) { return (await this.call('POST', 'api/timers', timer)).id; },
  timerStop(id) { return this.call('DELETE', `api/timers/${id}`); },
  async canDraw() { return (await this.call('GET', 'api/import')).bilder; },
  // Die KI liefert große Bilder, deshalb werden sie wie ein eigenes Foto verkleinert.
  async draw({ title, intro, ingredients }, signal) {
    const made = await this.wait(await this.call('POST', 'api/pictures', { title, intro, ingredients }), signal);
    if (!made) return null;
    const res = await fetch(this.url(made.image));
    if (!res.ok) throw new Error('Das neue Bild ließ sich nicht laden. Versuche es noch einmal.');
    return this.upload(await shrink(await res.blob()));
  },
  async wait({ job }, signal) {
    for (let misses = 0; ;) {
      await new Promise(done => setTimeout(done, 1200));
      if (signal.aborted) return null;
      let state;
      try { state = await this.call('GET', `api/import/${job}`); misses = 0; } catch (err) {
        if (err.status || ++misses > 8) throw err;   // kurze Aussetzer im WLAN überstehen
        continue;
      }
      if (state.state === 'fertig') return state.recipe;
      if (state.state === 'fehler') throw new Error(state.fehler);
    }
  },
};
const api = window.KOCHBUCH_API || serverApi;

/* ---------- Zustand ---------- */
let recipes = [];
let plan = [];
let locked = false;                  // Familien-PIN fehlt auf diesem Gerät
let loadError = '';
const view = { query: '', filter: 'Alle', scroll: 0 };
const servings = new Map();          // gewählte Portionen je Rezept
const ticked = new Map();            // abgehakte Zutaten je Rezept
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* ohne Speicher geht es auch */ } },
};
const find = id => recipes.find(r => r.id === id);
const put = r => { recipes = [r, ...recipes.filter(x => x.id !== r.id)].sort((a, b) => b.created - a.created); };

async function refresh() {
  try { [recipes, plan] = await Promise.all([api.list(), api.plan()]); loadError = ''; } catch (err) { loadError = err.message; }
}

/* ---------- Mengen verstehen und umrechnen ---------- */
const GLYPH = { '½': .5, '¼': .25, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': .125 };
const PLURAL = { Zehe: 'Zehen', Dose: 'Dosen', Scheibe: 'Scheiben', Prise: 'Prisen', Tasse: 'Tassen', Stange: 'Stangen',
  Packung: 'Packungen', Flasche: 'Flaschen', Tüte: 'Tüten', Kugel: 'Kugeln', Knolle: 'Knollen', Zweig: 'Zweige', Blatt: 'Blätter', Glas: 'Gläser' };
const UNITS = ['kg', 'mg', 'g', 'ml', 'cl', 'dl', 'l', 'Liter', 'Gramm', 'EL', 'TL', 'Pck.', 'Pck', 'Pkg.', 'Päckchen', 'Bund', 'Stück', 'Stk.', 'Stk',
  'Becher', 'Würfel', 'Handvoll', 'Msp.', 'Msp', 'Messerspitze', 'Tropfen', 'Schuss', 'Spritzer', 'Beutel', 'Riegel', 'cm',
  ...Object.keys(PLURAL), ...Object.values(PLURAL)].sort((a, b) => b.length - a.length);
const NUM = '(?:\\d+\\s*[½¼¾⅓⅔⅛]|\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?|[½¼¾⅓⅔⅛])';
const LINE = new RegExp(`^(ca\\.?\\s*|etwa\\s+)?(${NUM})(?:\\s*(?:-|–|bis)\\s*(${NUM}))?(?:\\s*(${UNITS.map(u => u.replace('.', '\\.')).join('|')})(?=\\s|$))?\\s*(.*)$`, 'i');

function toNumber(s) {
  s = s.trim();
  const glyph = s.match(/^(\d*)\s*([½¼¾⅓⅔⅛])$/);
  if (glyph) return Number(glyph[1] || 0) + GLYPH[glyph[2]];
  const frac = s.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (frac) return Number(frac[3]) ? Number(frac[1] || 0) + frac[2] / frac[3] : NaN;
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(s)) return Number(s.replace('.', ''));   // 1.500 g
  return Number(s.replace(',', '.'));
}

function parseIngredients(text) {
  return String(text || '').split('\n').map(l => l.trim().replace(/^[-•*]\s+/, '')).filter(Boolean).map(line => {
    if (line.endsWith(':')) return { head: line.slice(0, -1) };
    const m = line.match(LINE);
    if (!m || !m[5] || !Number.isFinite(toNumber(m[2]))) return { name: line };
    let unit = m[4] || '';
    unit = UNITS.find(u => u === unit) || UNITS.find(u => u.toLowerCase() === unit.toLowerCase()) || unit;
    return { about: Boolean(m[1]), a: toNumber(m[2]), b: m[3] ? toNumber(m[3]) : null, unit, name: m[5] };
  });
}

function showNumber(n, unit) {
  if (/^(g|ml|mg|Gramm)$/.test(unit) && n >= 10) n = Math.round(n);
  const whole = Math.floor(n + 1e-6), rest = n - whole;
  if (rest < .03 && whole) return String(whole);
  if (!/^(g|kg|mg|ml|cl|dl|l|Liter|Gramm|cm)$/.test(unit)) {
    const g = Object.entries(GLYPH).find(([, v]) => Math.abs(rest - v) < .04);
    if (g) return (whole || '') + g[0];
  }
  return n.toLocaleString('de-DE', { maximumFractionDigits: n < 1 ? 2 : unit === 'kg' || unit === 'l' ? 2 : 1, useGrouping: false });
}

function amount(item, factor) {
  if (item.a == null) return '';
  let { unit } = item;
  const top = (item.b ?? item.a) * factor;
  const single = Object.keys(PLURAL).find(k => k === unit || PLURAL[k] === unit);
  if (single) unit = top > 1.01 ? PLURAL[single] : single;
  const num = showNumber(item.a * factor, unit) + (item.b != null ? `–${showNumber(item.b * factor, unit)}` : '');
  return `${item.about ? 'ca. ' : ''}${num}${unit ? ` ${unit}` : ''}`;
}

const stepsOf = r => String(r.steps || '').split('\n').map(s => s.trim().replace(/^(\d+[.)]\s+|[-•*]\s+)/, '')).filter(Boolean);
const factorOf = r => (servings.get(r.id) || r.servings) / r.servings;

const plain = s => String(s || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const FILLER = /^(frisch|gross|klein|reif|weich|fein|gehackt|gerieben|gemahlen|gemischt|sauerlich|trocken|und|oder|zum|fur|nach|etwas|bio|tiefgekuhlt)/;
const LATER = /^wasser \(zum anrühren\)/i;
// Steht eine Zutat zweimal in der Liste, etwa 600 ml Wasser für den Reis und 150 ml für die Soße, entscheidet die Menge im Schritt.
const twinKey = it => plain(it.name).split(/[,(]| fur | zum | zur /)[0].trim();
const SMALL = { kg: ['g', 1000], Gramm: ['g', 1], l: ['ml', 1000], Liter: ['ml', 1000], dl: ['ml', 100], cl: ['ml', 10] };
const inSmall = it => { const [unit, n] = SMALL[it.unit] || [it.unit, 1]; return [it.a * n, Object.keys(PLURAL).find(k => PLURAL[k] === unit) || unit]; };
const AMOUNT = new RegExp(`(^|[^\\d.,/])${NUM}`, 'g');
function namedIn(step, twins) {
  const found = [...step.matchAll(AMOUNT)].map(m => parseIngredients(step.slice(m.index + m[1].length).split(/,\s|[;:]|\.\s|\sund\s|\n/)[0])[0]).filter(x => x?.a != null);
  return twins.filter(it => it.a != null && found.some(x => {
    const [a, unit] = inSmall(it), [b, other] = inSmall(x);
    return Math.abs(a - b) < .01 && unit === other && plain(x.name).includes(twinKey(it));
  }));
}
// Für jeden Schritt die Zutaten, die er braucht.
const GRAIN = /(reis|nudeln?|pasta|spaghetti|penne|kartoffeln?|couscous|bulgur|linsen|quinoa|hirse|polenta|graupen)$/, BOIL = /^(auf|vor|gar)?(koch|garen$|gart$|gegart$|quell|kochel)|^gar$/;
function neededIn(steps, items) {
  const out = steps.map(s => neededFor(s, items, steps));
  // Nennt kein Schritt das Wasser, gehört es dorthin, wo Reis, Nudeln oder Ähnliches kochen. Sonst ginge es verloren.
  for (const it of items) {
    if (!it.name || out.some(need => need.includes(it))) continue;
    const at = twinKey(it) !== 'wasser' ? -1 : steps.findIndex((s, i) => {
      const words = plain(s).split(/[^a-z0-9]+/);
      return words.some(w => GRAIN.test(w)) && words.some(w => BOIL.test(w)) && !out[i].some(x => twinKey(x) === 'wasser');
    });
    // Ohne so einen Schritt steht eine doppelte Zutat lieber einmal zu viel da als gar nicht.
    steps.forEach((s, i) => { if (at < 0 ? matching(s, items).includes(it) : i === at) out[i] = items.filter(x => x === it || out[i].includes(x)); });
    if (at >= 0 && !/wasser/i.test(steps[at])) out[at].missing = it;   // der Text sagt nicht, dass es hineinkommt
  }
  return out;
}
function neededFor(step, items, steps) {
  const all = matching(step, items);
  return all.filter(it => {
    const twins = items.filter(x => x.name && twinKey(x) === twinKey(it));
    if (twins.length < 2) return true;
    const named = namedIn(step, twins);
    if (named.length) return named.includes(it);
    // Nennt der Schritt keine Menge, bleibt, was kein anderer Schritt mit Menge nennt.
    const taken = steps.filter(s => s !== step).flatMap(s => namedIn(s, twins));
    return !taken.includes(it) || twins.every(x => taken.includes(x));
  });
}
function matching(step, items) {
  const wordsIn = plain(step).split(/[^a-z0-9]+/);
  // Bei der Autolyse gibt es zweimal Wasser. Jeder Schritt zeigt nur das, was er braucht.
  const later = /anrühren/i.test(step), both = later && /übrigen Wasser/i.test(step), split = !both && items.some(it => LATER.test(it.name));
  return items.filter(it => it.name && !(split && /^wasser/i.test(it.name) && LATER.test(it.name) !== later) && plain(it.name).split(/[,(]/)[0].split(/[^a-z0-9]+/).some(w => {
    if (FILLER.test(w)) return false;
    if (/^ei(er)?$/.test(w)) return wordsIn.some(x => /^ei(er|ern)?$/.test(x));
    if (/(^|[^h])ol$/.test(w) && wordsIn.includes('ol')) return true;   // „Öl“ im Schritt meint auch Olivenöl
    const stem = w.replace(/(en|n|e)$/, '');
    return stem.length >= 3 && wordsIn.some(x => (x.startsWith(stem) && x.length - stem.length <= 3) || (x.length >= 4 && w.endsWith(x)));
  }));
}

const TIME = /(\d+)(?:\s*(?:-|–|bis)\s*\d+)?\s*(Minuten|Minute|Min\.?|Stunden|Stunde|Std\.?|Sekunden|Sekunde)(?![\wäöü])/gi;
function withTimers(step, label, dish = '') {
  let out = '', at = 0;
  for (const m of step.matchAll(TIME)) {
    const u = m[2].toLowerCase();
    const sec = m[1] * (u.startsWith('s') && u.includes('ek') ? 1 : u.startsWith('st') ? 3600 : 60);
    out += esc(step.slice(at, m.index));
    out += sec > 0 && sec <= 604800
      ? `<button class="time" data-timer="${sec}" data-label="${esc(label)}" data-dish="${esc(dish)}" aria-label="Timer starten: ${esc(m[0])}">${icon('clock')}${esc(m[0])}</button>` : esc(m[0]);
    at = m.index + m[0].length;
  }
  return out + esc(step.slice(at));
}

const linked = s => esc(s).replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}</a>`);
const minutes = n => n < 60 ? `${n} Min.` : `${Math.floor(n / 60)} Std.${n % 60 ? ` ${n % 60} Min.` : ''}`;

/* ---------- Bausteine ---------- */
const COVERS = [['#bfe9dd', '#1d5a4b'], ['#d3f25a', '#23272b'], ['#f5d9b8', '#23272b'], ['#23272b', '#d3f25a']];
function picture(r, eager) {
  if (r.image) return `<img src="${esc(api.url(r.image))}" alt="" decoding="sync" ${eager ? '' : 'loading="lazy"'}>`;
  const [bg, fg] = COVERS[[...r.title].reduce((n, c) => n + c.charCodeAt(0), 0) % COVERS.length];
  return `<div class="blank" style="background:${bg};color:${fg}" aria-hidden="true"><b>${esc([...r.title][0].toUpperCase())}</b></div>`;
}

function ingredientList(r, items, factor) {
  const done = ticked.get(r.id) || new Set();
  return items.map((it, i) => it.head
    ? `<li><h3>${esc(it.head)}</h3></li>`
    : `<li><label><input type="checkbox" data-tick="${i}" ${done.has(i) ? 'checked' : ''}><b>${esc(amount(it, factor))}</b><span>${esc(it.name)}</span></label></li>`).join('');
}

let toastTimer;
function toast(text, label, action) {
  const box = $('#toast');
  box.innerHTML = `<div><span>${esc(text)}</span>${label ? `<button>${esc(label)}</button>` : ''}</div>`;
  if (label) $('button', box).onclick = () => { box.innerHTML = ''; action(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.innerHTML = ''; }, label ? 9000 : 4000);
}

// Freier Dialog. setup bekommt den Dialog und eine Funktion zum Schließen mit Ergebnis.
function sheet(html, setup) {
  const box = $('#ask');
  box.innerHTML = html;
  box.returnValue = '';
  let result = null;
  const close = value => { result = value; box.close(); };
  setup(box, close);
  $$('[data-close]', box).forEach(b => b.onclick = () => close(null));
  box.showModal();
  return new Promise(done => box.addEventListener('close', () => done(result), { once: true }));
}

function ask(title, text, yes, no = 'Abbrechen', bad = false) {
  const box = $('#ask');
  box.innerHTML = `<h2>${esc(title)}</h2><p>${esc(text)}</p><form method="dialog"><button class="btn" value="no">${esc(no)}</button><button class="btn ${bad ? 'bad' : 'main'}" value="yes">${esc(yes)}</button></form>`;
  box.returnValue = '';
  box.showModal();
  return new Promise(done => box.addEventListener('close', () => done(box.returnValue === 'yes'), { once: true }));
}

// Wechselt die Ansicht im selben Moment. Ein gewöhnlicher Sprung zu #… zeigt in Safari erst noch
// einmal die alte Seite, bei # sogar nach oben gerollt.
const go = hash => {
  if (location.hash.slice(1) !== hash) history.pushState({ d: ++depth }, '', `#${hash}`);
  render();
};
addEventListener('click', e => {
  const a = e.target.closest?.('a[href^="#"]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(a.getAttribute('href').slice(1));
});
// Baut eine Ansicht auf. Der Kopf bleibt dabei dasselbe Element, damit er nicht kurz verschwindet.
function mount(html) {
  const next = document.createElement('template');
  next.innerHTML = html;
  const old = app.firstElementChild, head = next.content.firstElementChild;
  if (old?.tagName !== 'HEADER' || head?.tagName !== 'HEADER') { app.replaceChildren(next.content); return; }
  old.className = head.className;
  old.replaceChildren(...head.childNodes);
  head.remove();
  while (old.nextSibling) old.nextSibling.remove();
  old.after(next.content);
}
// Zurück im Verlauf, damit die Zurück-Taste des Handys nicht im Kreis führt.
// Jeder Eintrag merkt sich in history.state, wie tief er liegt.
let depth = history.state?.d || 0;
function track() {
  if (history.state?.d == null) history.replaceState({ d: ++depth }, ''); else depth = history.state.d;
}
const TABS = [['', 'book', 'Rezepte'], ['pizzen', 'pizza', 'Pizza'], ['woche', 'week', 'Woche'], ['ki', 'spark', 'KI-Koch'], ['einkauf', 'cart', 'Einkauf'], ['mehr', 'more', 'Mehr']];
// Die Leiste bleibt beim Seitenwechsel stehen und wird nicht neu gebaut.
const bar = document.createElement('nav');
bar.className = 'tabs';
bar.setAttribute('aria-label', 'Bereiche');
// Reihenfolge und Auswahl gelten je Gerät. „Mehr“ steht immer rechts, sonst käme niemand mehr an die Einstellung.
const MORE = TABS.at(-1);
function tabOrder() {
  const saved = store.get('tabs') || {}, known = TABS.slice(0, -1);
  const order = (saved.order || []).map(h => known.find(t => t[0] === h)).filter(Boolean);
  return [...new Set([...order, ...known])].map(t => ({ tab: t, on: !(saved.off || []).includes(t[0]) }));
}
const saveTabs = list => { store.set('tabs', { order: list.map(t => t.tab[0]), off: list.filter(t => !t.on).map(t => t.tab[0]) }); drawTabs(); };
function drawTabs() {
  const list = [...tabOrder().filter(t => t.on).map(t => t.tab), MORE];
  bar.innerHTML = list.map(([h, i, n]) => `<a href="#${h}">${icon(i)}<span>${n}</span></a>`).join('');
}
drawTabs();
bar.hidden = true;
app.after(bar);
// Die Timerzeile liegt direkt auf der Leiste und braucht deren echte Höhe.
new ResizeObserver(() => { const { height } = bar.getBoundingClientRect(); if (height) document.documentElement.style.setProperty('--tabs', `${height}px`); }).observe(bar);
// Auch die Timerleiste misst sich selbst: Mit fertigen Timern hat sie mehrere Zeilen, und Knöpfe müssen darüber bleiben.
new ResizeObserver(([{ target }]) => document.documentElement.style.setProperty('--timers', `${target.getBoundingClientRect().height}px`)).observe($('#timers'));
function markTab(hash, shown) {
  bar.hidden = !shown;
  const links = $$('a', bar), here = `#${hash.split('-')[0]}`;
  // Ausgeblendete Bereiche erreicht man über „Mehr“, also leuchtet dort „Mehr“.
  const now = links.find(a => a.getAttribute('href') === here) || links.at(-1);
  links.forEach(a => { if (a === now) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}

// Schon geladene Fotos wandern in die neue Ansicht, statt noch einmal aufgebaut zu werden.
const photos = new Map();
function reusePhotos() {
  for (const img of $$('img', app)) {
    const known = photos.get(img.src);
    if (known === img) continue;
    if (known && !known.isConnected && known.complete && known.naturalWidth) { known.alt = img.alt; img.replaceWith(known); }
    else if (!known?.isConnected) photos.set(img.src, img);
  }
  for (const [src, img] of photos) { if (photos.size <= 120) break; if (!img.isConnected) photos.delete(src); }
}
const goBack = fallback => { if (depth > 0) history.back(); else replace(fallback); };
function replace(hash) { history.replaceState({ d: depth }, '', `#${hash}`); render(); }

const scoreOf = r => {
  const stars = (r.ratings || []).map(x => x.stars).filter(Boolean);
  return stars.length ? stars.reduce((a, b) => a + b, 0) / stars.length : 0;
};
const starred = n => `<span class="stars" role="img" aria-label="${n.toLocaleString('de-DE', { maximumFractionDigits: 1 })} von 5 Sternen">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= Math.round(n) ? 'on' : ''}">${icon('star')}</i>`).join('')}</span>`;

/* ---------- Übersicht ---------- */
function matches() {
  const parts = plain(view.query).split(/\s+/).filter(Boolean);
  return recipes.filter(r => {
    const total = r.prep + r.cook;
    if (view.filter === 'Favoriten' && !r.favorite) return false;
    if (view.filter === 'Lieblinge' && scoreOf(r) < 4) return false;
    if (view.filter === 'Bis 30 Min.' && !(total && total <= 30)) return false;
    if (!['Alle', 'Favoriten', 'Lieblinge', 'Bis 30 Min.'].includes(view.filter) && !r.categories.includes(view.filter)) return false;
    const hay = plain([r.title, r.from, ...r.categories, ...r.tags, r.ingredients, r.intro].join(' '));
    return parts.every(p => hay.includes(p));
  });
}

function home() {
  const used = new Set(recipes.flatMap(r => r.categories));
  const filters = ['Alle', 'Favoriten', ...(recipes.some(r => scoreOf(r) >= 4) ? ['Lieblinge'] : []), 'Bis 30 Min.', ...CATEGORIES.filter(c => used.has(c)), ...[...used].filter(c => !CATEGORIES.includes(c))];
  if (!filters.includes(view.filter)) view.filter = 'Alle';
  mount(`
    <header class="top"><div>
      <div class="bar"><h1>Kochbuch</h1><i class="gap"></i><a class="round" href="#timer" aria-label="Timer" title="Timer">${icon('clock')}</a><a class="round" href="#waage" aria-label="Küchenwaage" title="Küchenwaage">${icon('scale')}</a></div>
      <div class="search">${icon('search')}<input id="q" type="search" enterkeyhint="search" autocomplete="off" placeholder="Rezept oder Zutat suchen" aria-label="Rezept oder Zutat suchen" value="${esc(view.query)}"></div>
    </div></header>
    <main>
      <div class="wrap"><nav class="chips" style="padding-inline:var(--gut)" aria-label="Filter">${filters.map(f => `<button class="chip" data-filter="${esc(f)}" aria-pressed="${f === view.filter}">${esc(f)}</button>`).join('')}</nav></div>
      <div class="list"><div class="wrap">${cookingRows()}<div id="results"></div></div></div>
    </main>
    <a class="btn main fab" href="#plus">${icon('plus')}Rezept</a>`);
  results();
  wireCooking();
  $('#q').oninput = e => { view.query = e.target.value; results(); };
  $$('[data-filter]').forEach(b => b.onclick = () => {
    view.filter = b.dataset.filter;
    $$('[data-filter]').forEach(x => x.setAttribute('aria-pressed', x === b));
    results();
  });
}

const cards = (list, line) => list.map((r, i) => {
  const time = r.prep + r.cook, score = scoreOf(r);
  const sub = [score ? `★ ${score.toLocaleString('de-DE', { maximumFractionDigits: 1 })}` : '', time ? minutes(time) : '', r.from ? `von ${r.from}` : r.categories[0]].filter(Boolean).join(', ');
  return `<a class="card" href="#r-${r.id}"><div class="pic">${picture(r, i < 4)}${r.example ? '<span class="badge">Beispiel</span>' : ''}${r.favorite ? `<span class="heart"><span class="vh">Favorit</span>${icon('heart')}</span>` : ''}</div><h2>${esc(r.title)}</h2><p>${esc(line ? line(r) : sub)}</p></a>`;
}).join('');

function results() {
  const found = matches();
  const examples = recipes.some(r => r.example);
  const box = $('#results');
  let html = api.note ? `<div class="error">${esc(api.note)}</div>` : '';
  html += loadError ? `<div class="error"><p>${esc(loadError)}</p><button class="link" id="retry">Erneut versuchen</button></div>` : '';
  if (found.length) {
    html += `<div class="note"><span>${found.length === 1 ? '1 Rezept' : `${found.length} Rezepte`}</span>${examples ? '<button class="link" id="noex">Beispiele entfernen</button>' : ''}</div>
      <div class="grid">${cards(found)}</div>`;
  } else if (recipes.length) {
    html += `<div class="empty"><h2>Nichts gefunden</h2><p>Versuche ein anderes Wort oder einen anderen Filter. Die Suche schaut auch in die Zutaten.</p><button class="btn" id="reset">Alle Rezepte zeigen</button></div>`;
  } else if (!loadError) {
    html += `<div class="empty"><h2>Noch ist alles leer</h2><p>Fang mit dem Gericht an, das bei euch am häufigsten gewünscht wird.</p><a class="btn main" href="#plus">Erstes Rezept anlegen</a></div>`;
  }
  box.innerHTML = html;
  reusePhotos();
  if ($('#retry')) $('#retry').onclick = async () => { await refresh(); render(); };
  if ($('#reset')) $('#reset').onclick = () => { view.query = ''; view.filter = 'Alle'; home(); };
  if ($('#noex')) $('#noex').onclick = async () => {
    if (!await ask('Beispiele entfernen?', 'Alle Rezepte mit dem Schild „Beispiel“ verschwinden. Eure eigenen Rezepte bleiben.', 'Entfernen')) return;
    try { await api.removeExamples(); await refresh(); render(); } catch (err) { toast(err.message); }
  };
}

/* ---------- Rezept ---------- */
let canDraw = false;                 // zuletzt bekannt: ein KI-Dienst kann Bilder erzeugen
const checkDraw = () => api.canDraw?.().then(ok => { canDraw = Boolean(ok); return canDraw; }).catch(() => canDraw);
const drawing = new Set();           // Rezepte, für die gerade ein Bild entsteht
async function drawFor(id) {
  if (drawing.has(id)) return;
  const show = () => { if (location.hash === `#r-${id}` && !$('#ask').open) repaint(); };
  drawing.add(id); show();
  toast('Das Bild entsteht. Du kannst im Kochbuch weiterblättern.');
  try {
    const image = await api.draw(find(id), new AbortController().signal);
    const r = find(id);   // inzwischen kann jemand das Rezept geändert oder ein Foto gemacht haben
    if (r && !r.image) { put(await api.save({ ...r, image })); toast(`Das Bild für ${r.title} ist fertig.`); }
  } catch (err) { toast(err.message); } finally { drawing.delete(id); show(); }
}

const estimating = new Set();        // Rezepte, deren Nährwerte gerade geschätzt werden
async function estimateFor(id) {
  if (estimating.has(id)) return;
  const show = () => { if (location.hash === `#r-${id}` && !$('#ask').open) repaint(); };
  estimating.add(id); show();
  try {
    const done = await api.estimate(id, new AbortController().signal);
    if (done && find(id)) put(done);
  } catch (err) { toast(err.message); } finally { estimating.delete(id); show(); }
}
const PER = { Portionen: 'pro Portion', Portion: 'pro Portion', Stück: 'pro Stück', Stücke: 'pro Stück', Gläser: 'pro Glas', Bleche: 'pro Blech' };
function food(r) {
  const n = r.nutrition, busy = estimating.has(r.id);
  if (!n) return noService || !api.estimate ? '' : `<button class="btn wide" id="food" ${busy ? 'disabled' : ''}>${icon('spark')}${busy ? 'Nährwerte werden geschätzt …' : 'Nährwerte schätzen'}</button>`;
  return `<div class="tip food"><h2>Nährwerte</h2><p>${PER[r.unit] || `Eins von ${r.servings} ${esc(r.unit)}`}</p>
    <dl class="facts"><div><dt>Kilokalorien</dt><dd>${n.kcal.toLocaleString('de-DE')}</dd></div><div><dt>Eiweiß</dt><dd>${n.protein} g</dd></div><div><dt>Kohlenhydrate</dt><dd>${n.carbs} g</dd></div><div><dt>Fett</dt><dd>${n.fat} g</dd></div></dl>
    <p class="hint">Von der KI geschätzt. <button class="link" id="food" ${busy ? 'disabled' : ''}>${busy ? 'Wird geschätzt …' : 'Neu schätzen'}</button></p></div>`;
}

function detail(r) {
  const items = parseIngredients(r.ingredients);
  const steps = stepsOf(r);
  const facts = [['Vorbereiten', r.prep && minutes(r.prep)], ['Kochen oder Backen', r.cook && minutes(r.cook)], ['Aufwand', r.difficulty], ['Rezept von', r.from]].filter(f => f[1]);
  const tags = [...r.categories, ...r.tags];
  mount(`<article>
    <div class="hero">${picture(r, true)}
      <div class="over"><button class="round" id="back" aria-label="Zurück">${icon('back')}</button><i class="gap"></i>
        <button class="round ${r.favorite ? 'on' : ''}" id="fav" aria-pressed="${r.favorite}" aria-label="Favorit">${icon('heart')}</button>
        <a class="round" href="#edit-${r.id}" aria-label="Bearbeiten">${icon('pen')}</a></div></div>
    <div class="rec"><div class="wrap">
      <h1>${esc(r.title)}</h1>
      ${r.intro ? `<p class="intro">${esc(r.intro)}</p>` : ''}
      ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
      <p class="tags">${esc([r.example ? 'Beispielrezept' : '', ...tags].filter(Boolean).join(', '))}</p>
      <div class="cols">
        ${items.length ? `<section><h2>Zutaten</h2>
          <div class="serv"><button id="less" aria-label="Weniger">${icon('minus')}</button><output id="count"></output><button id="more" aria-label="Mehr">${icon('plus')}</button></div>
          <ul class="ing" id="ing"></ul><a class="btn wide" href="#kauf-${r.id}">${icon('cart')}Auf die Einkaufsliste</a>${food(r)}</section>` : ''}
        <section>${steps.length ? `<h2>Zubereitung</h2><ol class="steps">${steps.map((s, i) => `<li><div>${withTimers(s, `${r.title}, Schritt ${i + 1}`)}</div></li>`).join('')}</ol>` : ''}
          ${r.notes ? `<div class="tip"><h2>Notizen</h2>${linked(r.notes)}</div>` : ''}
          <div class="rated"><h2>Wie war’s?</h2>${scoreOf(r) ? `<p class="score">${starred(scoreOf(r))}<b>${scoreOf(r).toLocaleString('de-DE', { maximumFractionDigits: 1 })}</b></p>` : ''}
            ${(r.ratings || []).map(x => `<div class="rating"><div>${x.stars ? starred(x.stars) : ''}<time>${new Date(x.created).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}</time>${x.text ? `<p>${esc(x.text)}</p>` : ''}</div><button class="link" data-unrate="${x.id}" aria-label="Bewertung löschen">${icon('trash')}</button></div>`).join('')}
            <button class="btn" id="rate">${icon('star')}Bewerten</button></div>
          <div class="acts"><button class="btn" id="toplan">${icon('week')}Einplanen</button>${!r.image && canDraw ? `<button class="btn" id="draw" ${drawing.has(r.id) ? 'disabled' : ''}>${icon('camera')}${drawing.has(r.id) ? 'Bild entsteht …' : 'Bild erzeugen'}</button>` : ''}<a class="btn" href="#edit-${r.id}">${icon('pen')}Bearbeiten</a><button class="btn bad" id="del">Löschen</button></div></section>
      </div></div></div>
    ${steps.length ? `<a class="btn main fab" href="#koch-${r.id}">${cookingStep(r) ? `Weiter bei Schritt ${cookingStep(r).step}` : 'Kochen starten'}</a>` : ''}</article>`);

  const paint = () => {
    if (!$('#ing')) return;
    const n = servings.get(r.id) || r.servings;
    $('#count').textContent = `${n} ${r.unit}`;
    $('#less').disabled = n <= 1;
    $('#ing').innerHTML = ingredientList(r, items, n / r.servings);
  };
  const step = d => { servings.set(r.id, Math.min(200, Math.max(1, (servings.get(r.id) || r.servings) + d))); paint(); };
  paint();
  if ($('#less')) { $('#less').onclick = () => step(-1); $('#more').onclick = () => step(1); }
  $('#back').onclick = () => goBack('');
  $('#rate').onclick = () => rate(r);
  $('#toplan').onclick = () => schedule(r);
  if ($('#draw')) $('#draw').onclick = () => drawFor(r.id);
  if ($('#food')) $('#food').onclick = () => estimateFor(r.id);
  $$('[data-unrate]').forEach(b => b.onclick = async () => {
    if (!await ask('Bewertung löschen?', 'Sie verschwindet für alle.', 'Löschen', 'Behalten', true)) return;
    try { put(await api.unrate(r.id, b.dataset.unrate)); repaint(); } catch (err) { toast(err.message); }
  });
  $('#fav').onclick = async () => {
    try { put(await api.favorite(r.id, !r.favorite)); repaint(); } catch (err) { toast(err.message); }
  };
  $('#del').onclick = async () => {
    if (!await ask('Rezept löschen?', `„${r.title}“ verschwindet für alle und liegt noch 30 Tage im Papierkorb.`, 'Löschen', 'Behalten', true)) return;
    try {
      await api.remove(r.id);
      recipes = recipes.filter(x => x.id !== r.id);
      goBack('');
      toast('Rezept gelöscht', 'Rückgängig', async () => {
        try { put(await api.restore(r.id)); render(); } catch (err) { toast(err.message); }
      });
    } catch (err) { toast(err.message); }
  };
}

function repaint() { const y = scrollY; render(); scrollTo(0, y); }

async function rate(r) {
  const done = await sheet(`<h2>Wie war’s?</h2><form id="rform"><fieldset class="pick"><legend class="vh">Sterne</legend>${[1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="stars" value="${n}"><span class="vh">${n} ${n === 1 ? 'Stern' : 'Sterne'}</span>${icon('star')}</label>`).join('')}</fieldset>
    <label class="f" for="f-rate"><span>Notiz</span><textarea id="f-rate" rows="3" maxlength="1000" placeholder="Zum Beispiel: beim nächsten Mal weniger Salz"></textarea></label>
    <div class="row"><button type="button" class="btn" data-close>Abbrechen</button><button class="btn main">Speichern</button></div></form>`, (box, close) => {
    const paint = () => { const n = Number($(':checked', box)?.value || 0); $$('.pick label', box).forEach((l, i) => l.classList.toggle('on', i < n)); };
    $('.pick', box).onchange = paint;
    $('form', box).onsubmit = async e => {
      e.preventDefault();
      const stars = Number($(':checked', box)?.value || 0), text = $('#f-rate').value.trim();
      if (!stars && !text) { $('.pick input', box).focus(); return; }
      try { put(await api.rate(r.id, stars, text)); close(true); } catch (err) { toast(err.message); }
    };
  });
  if (done) { if (location.hash === `#r-${r.id}`) repaint(); toast('Danke, ist notiert'); }
}

/* ---------- Wochenplan ---------- */
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOf = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const plus = (s, n) => { const d = dayOf(s); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
const monday = s => plus(s, -((dayOf(s).getDay() + 6) % 7));
const dayName = (s, long) => s === today() ? 'Heute' : s === plus(today(), 1) ? 'Morgen' : dayOf(s).toLocaleDateString('de-DE', long ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'long' });
const dayChips = on => `<div class="chips wrapd">${[...new Set([...Array.from({ length: 8 }, (_, i) => plus(today(), i)), on])].sort().map(d => `<button type="button" class="chip" data-day="${d}" aria-pressed="${d === on}">${d === today() || d === plus(today(), 1) ? dayName(d) : dayOf(d).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })}</button>`).join('')}</div>`;
const stepper = `<div class="serv"><button type="button" id="p-less" aria-label="Weniger">${icon('minus')}</button><output id="p-count"></output><button type="button" id="p-more" aria-label="Mehr">${icon('plus')}</button></div>`;

function planForm(box, start, unit) {
  const now = { ...start };
  const paint = () => {
    $$('[data-day]', box).forEach(b => b.setAttribute('aria-pressed', b.dataset.day === now.day));
    if ($('#p-count')) { $('#p-count').textContent = `${now.servings} ${unit}`; $('#p-less').disabled = now.servings <= 1; }
  };
  $$('[data-day]', box).forEach(b => b.onclick = () => { now.day = b.dataset.day; paint(); });
  if ($('#p-less')) { $('#p-less').onclick = () => { now.servings--; paint(); }; $('#p-more').onclick = () => { now.servings = Math.min(200, now.servings + 1); paint(); }; }
  paint();
  return now;
}
async function changePlan(action, message) {
  try { await action(); plan = await api.plan(); if (/^#woche/.test(location.hash)) repaint(); if (message) toast(message); return true; } catch (err) { toast(err.message); return false; }
}

async function schedule(r) {
  const picked = await sheet(`<h2>Wann gibt es das?</h2>${dayChips(today())}${stepper}<div class="row"><button class="btn" data-close>Abbrechen</button><button class="btn main" id="ok">Einplanen</button></div>`, (box, close) => {
    const now = planForm(box, { day: today(), servings: servings.get(r.id) || r.servings }, r.unit);
    $('#ok').onclick = () => close(now);
  });
  if (picked && await changePlan(() => api.planAdd({ ...picked, recipe: r.id }))) toast(`Eingeplant: ${dayName(picked.day)}`, 'Zur Woche', () => go(monday(picked.day) === monday(today()) ? 'woche' : `woche-${monday(picked.day)}`));
}

async function planDay(day) {
  const picked = await sheet(`<h2>${esc(dayName(day, true))}</h2><label class="f" for="f-dish"><span class="vh">Gericht suchen</span><input id="f-dish" type="search" autocomplete="off" placeholder="Rezept suchen oder etwas eintragen"></label><div class="choose" id="choose"></div><div class="row"><button class="btn" data-close>Abbrechen</button></div>`, (box, close) => {
    const paint = () => {
      const q = $('#f-dish').value.trim(), parts = plain(q).split(/\s+/).filter(Boolean);
      const hits = recipes.filter(r => parts.every(p => plain([r.title, ...r.categories, ...r.tags].join(' ')).includes(p)));
      $('#choose').innerHTML = `${q ? `<button data-free><span class="mini">${icon('pen')}</span><b>„${esc(q)}“ eintragen</b></button>` : ''}${hits.map(r => `<button data-id="${r.id}"><span class="mini">${picture(r)}</span><b>${esc(r.title)}</b></button>`).join('')}`;
      $$('[data-id]', box).forEach(b => b.onclick = () => { const r = find(b.dataset.id); close({ recipe: r.id, servings: servings.get(r.id) || r.servings }); });
      if ($('[data-free]', box)) $('[data-free]', box).onclick = () => close({ title: q });
    };
    $('#f-dish').oninput = paint;
    paint();
  });
  if (picked) await changePlan(() => api.planAdd({ ...picked, day }));
}

async function planItem(p) {
  const r = find(p.recipe);
  const done = await sheet(`<h2>${esc(r?.title || p.title)}</h2>${r ? `<a class="btn main wide" id="open" href="#r-${r.id}">Rezept öffnen</a>` : ''}<fieldset><legend>Tag</legend>${dayChips(p.day)}</fieldset>${r ? `<fieldset><legend>Menge</legend>${stepper}</fieldset>` : ''}
    <div class="row"><button class="btn bad" id="gone">Entfernen</button><button class="btn" id="ok">Fertig</button></div>`, (box, close) => {
    const now = planForm(box, { day: p.day, servings: p.servings }, r?.unit);
    $('#ok').onclick = () => close(now);
    $('#gone').onclick = () => close('weg');
    if (r) $('#open').onclick = () => { servings.set(r.id, now.servings); close(now); };
  });
  if (done === 'weg') await changePlan(() => api.planRemove(p.id), 'Aus dem Plan entfernt');
  else if (done && (done.day !== p.day || done.servings !== p.servings)) await changePlan(() => api.planChange(p.id, done));
}

function week(start) {
  const first = monday(start), days = Array.from({ length: 7 }, (_, i) => plus(first, i)), now = monday(today());
  const label = d => dayOf(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
  const link = d => d === now ? 'woche' : `woche-${d}`;
  const open = plan.filter(p => days.includes(p.day) && p.day >= today() && find(p.recipe));
  mount(`
    <header class="top slim"><div><div class="bar"><h1>Wochenplan</h1></div>
      <div class="flip"><button class="round" id="before" aria-label="Vorige Woche">${icon('back')}</button><p><b>${first === now ? 'Diese Woche' : first === plus(now, 7) ? 'Nächste Woche' : 'Woche'}</b><span>${label(first)} bis ${label(days[6])}</span></p><button class="round next" id="after" aria-label="Nächste Woche">${icon('back')}</button></div></div></header>
    <main class="page"><ul class="days">${days.map(d => `<li class="${d === today() ? 'now' : d < today() ? 'past' : ''}"><div class="dayhead"><h2>${esc(dayName(d))}</h2><span>${label(d)}</span><button class="round" data-add="${d}" aria-label="Gericht für ${esc(dayName(d, true))} eintragen">${icon('plus')}</button></div>
      ${plan.filter(p => p.day === d).map(p => { const r = find(p.recipe); return `<button class="meal" data-meal="${p.id}">${r ? `<span class="mini">${picture(r)}</span>` : `<span class="mini">${icon('pen')}</span>`}<span><b>${esc(r?.title || p.title)}</b>${r ? `<small>${p.servings} ${esc(r.unit)}</small>` : ''}</span></button>`; }).join('')}</li>`).join('')}</ul>
      ${open.length ? `<a class="btn main wide" href="#kauf-${first}">${icon('cart')}Einkaufsliste daraus machen</a>` : '<p class="hint">Trage Gerichte ein, dann wird daraus mit einem Tipp eine gemeinsame Einkaufsliste.</p>'}
    </main>`);
  $('#before').onclick = () => replace(link(plus(first, -7)));
  $('#after').onclick = () => replace(link(plus(first, 7)));
  $$('[data-add]').forEach(b => b.onclick = () => planDay(b.dataset.add));
  $$('[data-meal]').forEach(b => b.onclick = () => planItem(plan.find(p => p.id === b.dataset.meal)));
}

/* ---------- Einkaufen ---------- */
const METRIC = { kg: ['g', 1000], Gramm: ['g', 1], l: ['ml', 1000], Liter: ['ml', 1000], dl: ['ml', 100], cl: ['ml', 10], 'Stk.': ['Stück', 1], Stk: ['Stück', 1], Pck: ['Pck.', 1], 'Pkg.': ['Pck.', 1], Päckchen: ['Pck.', 1], Packung: ['Pck.', 1], Packungen: ['Pck.', 1], Msp: ['Msp.', 1], Messerspitze: ['Msp.', 1] };
const LOOKS = /^((weich|kalt|reif|lauwarm|zimmerwarm|gross|klein|mittelgross)(e|er|es|en)? )+/;   // beim Einkaufen egal
const sameWord = w => /^ei(er)?$/.test(w) ? 'ei' : w.length > 3 ? w.replace(/(en|n|e)$/, '') : w;

const keyOf = name => plain(name).replace(LOOKS, '').split(/[^a-z0-9]+/).filter(Boolean).map(sameWord).join(' ') || name;
const upper = name => name[0].toUpperCase() + name.slice(1);

function addPart(parts, unit, n) {
  if (METRIC[unit]) { n *= METRIC[unit][1]; unit = METRIC[unit][0]; }
  unit = Object.keys(PLURAL).find(k => PLURAL[k] === unit) || unit;
  parts.set(unit, (parts.get(unit) || 0) + n);
}
const partsText = parts => [...parts].map(([unit, n]) => {
  if (unit !== 'g' && unit !== 'ml') n = Math.ceil(n * (unit ? 2 : 1) - .01) / (unit ? 2 : 1);   // halbe Eier kann man nicht kaufen
  const big = { g: 'kg', ml: 'l' }[unit];
  return amount(big && n >= 1000 ? { a: n / 1000, unit: big } : { a: n, unit }, 1);
}).join(' + ');
const entryText = (name, amount) => name + (amount ? ` (${amount})` : '');

// Liest einen Eintrag der Liste: "Mehl (500 g)" aus dem Kochbuch oder "500 g Mehl" von Hand.
function readEntry(text) {
  text = text.trim();
  const parts = new Map(), split = text.match(/^(.*\S)\s*\(([^()]*)\)$/);
  if (split) {
    const inside = split[2].split(' + ').map(x => parseIngredients(`${x} x`)[0]);
    if (inside.every(i => i?.a != null && i.b == null && i.name === 'x')) {
      inside.forEach(i => addPart(parts, i.unit, i.a));
      return { name: split[1], key: keyOf(split[1]), parts, amount: split[2] };
    }
    return { name: split[1], key: keyOf(split[1]), parts, amount: split[2], loose: true };
  }
  const it = parseIngredients(text)[0];
  if (it?.a == null) return { name: text, key: keyOf(text), parts, amount: '' };
  addPart(parts, it.unit, Math.max(it.a, it.b ?? 0));
  return { name: it.name, key: keyOf(it.name), parts, amount: partsText(parts) };
}

// Fasst gleiche Zutaten aus mehreren Rezepten zusammen: 200 g Mehl und 1 kg Mehl werden 1,2 kg Mehl.
function shoppingItems(entries) {
  const all = new Map();
  for (const { r, factor } of entries) for (const it of parseIngredients(r.ingredients)) {
    if (it.head) continue;
    const name = it.name.split(/,\s/)[0].replace(/\s*\([^)]*\)?$/, '').trim() || it.name, key = keyOf(name);
    if (!all.has(key)) all.set(key, { key, name: upper(name), parts: new Map(), from: new Set() });
    const item = all.get(key);
    if (name.length < item.name.length) item.name = upper(name);
    item.from.add(r.title);
    if (it.a != null) addPart(item.parts, it.unit, Math.max(it.a, it.b ?? 0) * factor);
  }
  return [...all.values()].map(item => ({ ...item, amount: partsText(item.parts) }));
}

// Vorräte wie "Salz" treffen auch "Salz und Pfeffer" und "lauwarmes Wasser", aber nicht "Salzgurken".
function inStock(key, staples) {
  const have = staples.map(keyOf), parts = key.split(/ (?:und|oder) /).map(p => p.replace(/^(etwas|heiss(es)?|kochendes|warmes|kaltes|frisch\w*) /, ''));
  return parts.every(p => have.includes(p));
}

/* Änderungen an der Einkaufsliste stehen sofort auf dem Bildschirm und gehen danach der Reihe nach an
   Home Assistant. Hängt dort Apple Erinnerungen dran, dauert jede einige Sekunden, und auch danach kann
   Home Assistant kurz noch den alten Stand melden. Darum gilt eine Änderung, bis sie dort zu sehen ist.
   Ohne Verbindung wird sie geparkt (parked) und übertragen, sobald das Kochbuch wieder erreichbar ist.
   Liste und Änderungen liegen dafür im Speicher des Handys und überstehen auch das Schließen. */
let shopping = null, reported = null, changes = [], sending = Promise.resolve(), asked = 0, answered = 0, offline = false;
const newId = () => `neu-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;   // daran erkennt der Server auch Wiederholungen
const born = new Map(), idOf = uid => born.get(uid) ?? uid;     // vorläufige Kennung -> die von Home Assistant
const HOLD = 60000;

const CHANGE = {
  add: { show: (l, c) => [...l, { uid: c.uid, text: c.text, done: false, wait: !c.sent }] },
  tick: { show: (l, c) => l.map(i => i.uid === idOf(c.uid) ? { ...i, done: c.done } : i), seen: i => c => !i || i.done === c.done },
  text: { show: (l, c) => l.map(i => i.uid === idOf(c.uid) ? { ...i, text: c.text } : i), seen: i => c => !i || i.text === c.text },
  gone: { show: (l, c) => l.filter(i => i.uid !== idOf(c.uid)), seen: i => () => !i },
  aisle: { show: l => l },             // uid ist hier das Stichwort der Zutat
};
function arrived(c) {
  if (c.kind === 'add') {
    const taken = new Set(born.values()), item = reported.items.find(i => i.text === c.text && !c.known.has(i.uid) && !taken.has(i.uid));
    if (item) born.set(c.uid, item.uid);
    return !!item;
  }
  if (c.kind === 'aisle') return reported.aisles[c.uid] === c.aisle;
  return !!c.sent && CHANGE[c.kind].seen(reported.items.find(i => i.uid === idOf(c.uid)))(c);
}
// Baut die sichtbare Liste aus dem gemeldeten Stand und dem, was noch unterwegs ist.
function overlay() {
  const aisles = Object.fromEntries(changes.filter(c => c.kind === 'aisle').map(c => [c.uid, c.aisle]));
  shopping = { ...reported, aisles: { ...reported.aisles, ...aisles }, items: changes.reduce((l, c) => CHANGE[c.kind].show(l, c), reported.items) };
}
function remember() {
  if (window.KOCHBUCH_API || !reported) return;
  store.set('einkauf', { reported, changes: changes.map(c => c.known ? { ...c, known: [...c.known] } : c), born: [...born].slice(-200) });
}
function recall() {
  const saved = !window.KOCHBUCH_API && store.get('einkauf');
  if (!saved) return;
  // Was beim Schließen noch unterwegs war, ist vielleicht nicht angekommen und wird wiederholt.
  changes = saved.changes.map(c => ({ ...c, parked: !c.sent, ...(c.known ? { known: new Set(c.known) } : {}) }));
  saved.born.forEach(([a, b]) => born.set(a, b));
  reported = saved.reported;
  overlay();
}
const parked = () => changes.filter(c => c.parked);
async function fetchShopping() {
  const turn = ++asked;
  let next;
  try { next = await api.shopping(); } catch (err) { if (err.offline) offline = true; throw err; }
  offline = false;
  if (turn < answered) return shopping;             // eine später gestellte Frage ist schon beantwortet
  answered = turn; reported = next;
  if (parked().length) setTimeout(catchUp);
  changes = changes.filter(c => !arrived(c) && !(c.sent && Date.now() > c.sent + HOLD));
  overlay(); remember();
  return shopping;
}
const showShop = () => { if (reported) overlay(); if ($('#shop') && shopping) paintShop(); };

// Überträgt eine einzelne geparkte Änderung. false: Es gibt nichts mehr zu tun.
async function deliver(c) {
  if (c.kind === 'aisle') return api.shoppingAisle(c.uid, c.aisle);
  if (c.kind === 'add') return api.shoppingAdd([{ id: c.uid, key: c.key, name: c.name, text: c.text }]);
  const uid = await realId(c.uid);
  if (!reported.items.some(i => i.uid === uid)) {
    // Inzwischen hat jemand den Eintrag gelöscht. Eine neu eingetragene Menge darf dabei nicht verloren gehen.
    if (c.kind !== 'text' || !c.key) return false;
    Object.assign(c, { kind: 'add', uid: newId(), known: new Set(reported.items.map(i => i.uid)) });
    return deliver(c);
  }
  if (c.kind === 'tick') return api.shoppingTick(uid, c.done);
  if (c.kind === 'gone') return api.shoppingRemove(uid);
  return c.key ? api.shoppingAdd([{ uid, key: c.key, name: c.name, text: c.text }]) : api.shoppingRename(uid, c.text);
}
let catching = false;
async function catchUp() {
  if (catching || !parked().length) return;
  catching = true;
  let n = 0;
  const lost = [], run = sending.then(async () => {
    for (const c of parked()) {
      if (!changes.includes(c)) continue;
      try {
        const done = await deliver(c);
        c.parked = false; c.sent = Date.now(); n++;
        if (done === false) changes = changes.filter(x => x !== c);
      } catch (err) {
        if (err.offline) { offline = true; break; }
        // Home Assistant startet vielleicht gerade neu. Erst nach mehreren Versuchen gilt eine Änderung als gescheitert.
        if (err.status === 401 || (c.tries = (c.tries || 0) + 1) < 5) break;
        changes = changes.filter(x => x !== c); lost.push(c);
      } finally { remember(); }
    }
  });
  sending = run.catch(() => {});
  await sending;
  catching = false;
  showShop();
  if (lost.length) toast(`Nicht übertragen: ${lost.map(c => c.text || reported.items.find(i => i.uid === idOf(c.uid))?.text || 'eine Änderung').join(', ')}`);
  else if (n && !parked().length) toast('Einkaufsliste ist wieder abgeglichen');
  if (n) loadShop();
}

// send bekommt nichts und überträgt; news beschreibt, was sich dadurch auf der Liste ändert.
function change(news, send) {
  const known = new Set(reported.items.map(i => i.uid));
  news.forEach(n => { if (n.kind === 'add') n.known = known; });
  changes = changes.filter(c => c.kind === 'add' || !news.some(n => n.kind === c.kind && idOf(n.uid) === idOf(c.uid))).concat(news);
  // Geparkte Änderungen gehen der Reihe nach raus, deshalb stellt sich eine neue hinten an.
  const wait = offline || parked().length > 0;
  if (wait) news.forEach(n => { n.parked = true; });
  remember(); showShop();
  if (wait) { loadShop(); return Promise.resolve(); }
  const run = sending.then(async () => {
    try { await send(); news.forEach(n => { n.sent = Date.now(); }); } catch (err) {
      if (err.offline) { offline = true; news.forEach(n => { n.parked = true; }); return; }
      const ok = err.data?.added || 0;
      news.forEach((n, i) => { if (i < ok) n.sent = Date.now(); });
      changes = changes.filter(c => c.sent || !news.includes(c));
      throw err;
    } finally { remember(); showShop(); loadShop(); }
  });
  sending = run.catch(() => {});
  return run;
}
// Ein eben erst angelegter Eintrag hat seine richtige Kennung erst, wenn Home Assistant ihn meldet.
async function realId(uid) {
  for (let i = 0; uid.startsWith('neu-') && !born.has(uid); i++) {
    if (i > 15 || !changes.some(c => c.kind === 'add' && c.uid === uid)) throw new Error('Der Eintrag ist noch nicht in Home Assistant angekommen. Versuche es gleich noch einmal.');
    if (i) await new Promise(ok => setTimeout(ok, 2500));
    await fetchShopping();
  }
  return idOf(uid);
}

// Schickt Zutaten auf die Liste. Was dort noch offen steht, wird ergänzt statt doppelt eingetragen.
async function sendToList(items) {
  if (!reported) await fetchShopping();
  if (!shopping.list) throw Object.assign(new Error('Wähle zuerst unter Mehr eine Liste aus.'), { status: 409 });
  const ops = items.map(it => {
    const op = { key: it.key, name: it.name, text: entryText(it.name, it.amount) };
    const old = shopping.canTick && shopping.items.find(o => !o.done && readEntry(o.text).key === it.key);
    if (!old) return op;
    const was = readEntry(old.text);
    if (was.loose) return it.amount ? op : { ...op, uid: old.uid, text: old.text };
    it.parts.forEach((n, unit) => addPart(was.parts, unit, n));
    return { ...op, uid: old.uid, text: entryText(was.name, partsText(was.parts)) };
  });
  const runs = [];
  // Nicht alles in einer Anfrage: Das iPhone bricht nach einer Minute ohne Antwort ab.
  for (let i = 0; i < ops.length; i += 20) {
    const part = ops.slice(i, i + 20);
    const news = part.map(o => o.uid ? { kind: 'text', uid: o.uid, key: o.key, name: o.name, text: o.text } : { kind: 'add', uid: newId(), key: o.key, name: o.name, text: o.text });
    runs.push(change(news, async () => {
      const ready = [];
      for (const [k, o] of part.entries()) ready.push(o.uid ? { ...o, uid: await realId(o.uid) } : { ...o, id: news[k].uid });
      await api.shoppingAdd(ready);
    }));
  }
  return { joined: ops.filter(o => o.uid).length, sent: Promise.all(runs) };
}

/* Abteilungen in der Reihenfolge, in der man sie in vielen Supermärkten abläuft. */
const AISLES = {
  'Obst & Gemüse': 'apfel birne banane orange mandarine zitrone limette traube beere erdbeere himbeere heidelbeere kirsche pfirsich nektarine aprikose pflaume melone ananas mango kiwi avocado granatapfel tomate gurke paprika zucchini aubergine kurbis kartoffel susskartoffel karotte mohre zwiebel schalotte knoblauch lauch porree fruhlingszwiebel sellerie brokkoli blumenkohl kohl kohlrabi rosenkohl wirsing spinat mangold salat rucola feldsalat radieschen rettich rote-bete fenchel spargel pilz champignon mais ingwer chili bohne erbse krauter petersilie basilikum schnittlauch dill koriander minze rosmarin thymian salbei suppengrun obst gemuse rhabarber feige',
  'Brot & Backwaren': 'brot toast brotchen baguette ciabatta croissant wrap tortilla fladenbrot knackebrot zwieback laugenstange breze brezel semmel paniermehl semmelbrosel',
  'Fleisch & Fisch': 'fleisch hackfleisch hack rind schwein hahnchen huhn pute lamm schnitzel steak filet gulasch braten wurst wurstchen bratwurst salami schinken speck mortadella leberwurst aufschnitt fisch lachs thunfischsteak forelle garnele kabeljau seelachs sardelle chorizo pancetta bacon',
  Kühlregal: 'milch butter margarine sahne schmand quark joghurt skyr kase bergkase parmesan mozzarella feta gouda emmentaler frischkase ricotta mascarpone creme-fraiche creme ei hefe tofu buttermilch kefir pudding pizzateig blatterteig burrata gnocchi',
  Tiefkühl: 'tiefkuhl tk eis pommes fischstabchen tiefkuhlpizza eiswurfel',
  'Backen & Frühstück': 'mehl zucker puderzucker vanillezucker backpulver natron starke speisestarke trockenhefe kakao kuvertüre schokoladenstreusel mandel haselnuss walnuss nuss kokosraspel rosine gelatine vanille marzipan honig marmelade konfiture nutella haferflocke musli cornflakes ahornsirup sirup griess backpapier sauerteig nougat leinsamen sesam',
  'Nudeln, Reis & Vorrat': 'nudel pasta spaghetti penne lasagneplatte lasagneblatt fusilli tagliatelle reis risotto couscous bulgur quinoa linse kichererbse kidneybohne tomatenmark passata dosentomate thunfisch konserve suppe bruhe tomatensauce tomatensosse apfelmark gemusebruhe huhnerbruhe kokosmilch polenta olive kaper essiggurke gurkenglas apfelmus sauerkraut maiskolben',
  'Gewürze, Öl & Soßen': 'salz pfeffer paprikapulver currypulver curry kreuzkummel kummel zimt muskat muskatnuss oregano lorbeer lorbeerblatt kurkuma nelke gewurz olivenol rapsol sonnenblumenol sesamol speiseol bratol kokosol kurbiskernol leinol ol essig balsamico senf ketchup mayonnaise mayo sojasosse sosse sauce pesto tabasco knoblauchpulver chilipulver chiliflocke',
  Getränke: 'wasser mineralwasser sprudel saft apfelsaft orangensaft zitronensaft limonade cola bier wein rotwein weisswein sekt kaffee espresso tee schorle hafermilch mandelmilch sojamilch spezi',
  'Süßes & Snacks': 'schokolade keks chips gummibarchen bonbon salzstange cracker riegel lakritz popcorn waffel praline kaugummi',
  'Drogerie & Haushalt': 'klopapier toilettenpapier kuchenrolle taschentuch spulmittel spultab waschmittel weichspuler mullbeutel seife duschgel shampoo zahnpasta zahnburste deo windel feuchttucher schwamm alufolie frischhaltefolie gefrierbeutel batterie putzmittel reiniger creme-dusche kerze serviette katzenfutter hundefutter katzenstreu pflaster entkalker gluhbirne',
};
const REST = 'Sonstiges';
const AISLE_WORDS = Object.entries(AISLES).flatMap(([aisle, words]) => words.split(' ').map(w => [sameWord(plain(w).replace('-', ' ').split(' ').pop()), aisle]));
function aisleOf(key, own = {}) {
  if (own[key] && (AISLES[own[key]] || own[key] === REST)) return own[key];
  let best = REST, score = 0;
  if (/(^| )(tk|tiefkuhl)/.test(key)) return 'Tiefkühl';
  if (/[a-z]te$/.test(key)) key = 'tee'; // Tigertee, Eistee: sameWord hat das letzte e schon gekürzt
  // Im Deutschen entscheidet das Wortende: Tomatenmark steht nicht beim Gemüse, Kartoffelchips auch nicht.
  key.split(' ').forEach((word, i) => AISLE_WORDS.forEach(([w, aisle]) => {
    const fits = word === w ? 200 : w.length < 4 ? 0 : word.endsWith(w) ? 100 : word.startsWith(w) ? 1 : 0;
    if (fits && fits + w.length - i / 100 > score) { best = aisle; score = fits + w.length - i / 100; }
  }));
  return best;
}

async function choose(entries, title, back) {
  const place = location.hash;
  let staples = ['Salz', 'Pfeffer', 'Wasser'];
  // Ohne Verbindung zur Liste geht das Auswählen trotzdem, der Fehler kommt dann beim Hinzufügen.
  try { staples = (await fetchShopping()).staples; } catch { /* siehe oben */ }
  if (location.hash !== place || locked) return;
  const items = shoppingItems(entries).map(it => ({ ...it, home: inStock(it.key, staples) })), many = entries.length > 1;
  mount(`
    <header class="ehead"><div><button class="round" id="cancel" aria-label="Schließen">${icon('x')}</button><h1>Auf die Einkaufsliste</h1></div></header>
    <main class="edit"><p class="lead">${esc(title)}</p><p class="hint">Tippe an, was ihr noch zu Hause habt. ${items.some(i => i.home) ? 'Eure Vorräte sind schon abgewählt.' : ''}</p>
      <ul class="buy">${items.map((it, i) => `<li><label><input type="checkbox" data-buy="${i}" ${it.home ? '' : 'checked'}><span class="tickbox"></span><span><b>${esc(it.name)}</b>${it.amount ? ` ${esc(it.amount)}` : ''}${many ? `<small>${esc([...it.from].join(', '))}</small>` : ''}</span></label></li>`).join('')}</ul>
      <div class="stick"><button class="btn main wide" id="put"></button></div></main>`);
  const chosen = () => $$('[data-buy]:checked').map(b => b);
  const paint = () => { const n = chosen().length; $('#put').disabled = !n; $('#put').textContent = n ? `${n} ${n === 1 ? 'Zutat' : 'Zutaten'} hinzufügen` : 'Nichts ausgewählt'; };
  $('.buy').onchange = paint;
  paint();
  $('#cancel').onclick = () => goBack(back);
  $('#put').onclick = async () => {
    $('#put').disabled = true;
    if (!await putOnList(chosen().map(b => items[b.dataset.buy]), back, ['Zutat', 'Zutaten']) && $('#put')) paint();
  };
}

// Schickt eine Auswahl auf die Liste, geht zurück und sagt Bescheid.
async function putOnList(picked, back, [one, many]) {
  try {
    const { joined, sent } = await sendToList(picked), n = picked.length;
    sent.catch(err => toast(`Nicht alle ${many} sind angekommen. ${err.message}`, 'Ansehen', () => go('einkauf')));
    goBack(back);
    toast(`${n} ${n === 1 ? `${one} ist` : `${many} sind`} auf der Liste${joined ? `, ${joined} davon ergänzt` : ''}`, 'Ansehen', () => go('einkauf'));
    return true;
  } catch (err) {
    if (err.status === 409) toast(err.message, 'Auswählen', () => go('mehr')); else toast(err.message);
    return false;
  }
}

/* ---------- Einkaufszettel, Screenshot oder Text auswerten ---------- */
let slip = null;                     // erkannte Zeilen, bis sie auf der Liste sind
const SNAPS = 4;
function slipFrame(html) {
  mount(`<header class="ehead"><div><button class="round" id="cancel" aria-label="Schließen">${icon('x')}</button><h1>Zettel auswerten</h1></div></header><main class="edit" id="slip">${html}</main>`);
  $('#cancel').onclick = () => { slip = null; goBack('einkauf'); };
}
function readSlip(problem = '', typed = '') {
  running?.abort();
  if (slip) { checkSlip(); return; }
  slipFrame(`${problem ? `<div class="error" role="alert" style="margin:18px 0 0"><p>${esc(problem)}</p></div>` : ''}
    <label class="photo snap">${icon('camera')}<b>Foto oder Screenshot</b><small>Ein Einkaufszettel, ein Chat oder eine Liste aus einer anderen App. Bis zu ${SNAPS} Bilder.</small><input type="file" id="f-snap" accept="image/*" multiple aria-label="Bilder auswerten"></label>
    <div class="error" id="noai" hidden><p><b>Bilder brauchen einen KI-Dienst, der sie lesen kann.</b> Richte ihn in Home Assistant unter Einstellungen &gt; Geräte &amp; Dienste ein. Text mit einem Artikel pro Zeile geht auch ohne.</p></div>
    <form id="paste"><label class="f" for="f-paste"><span>Oder Text einfügen</span><textarea id="f-paste" rows="4" maxlength="8000" placeholder="Zum Beispiel: Bring bitte 2 l Milch, Brot und 6 Eier mit">${esc(typed)}</textarea></label><button class="btn main wide">Auswerten</button></form>
    <p class="hint">Bild oder Text gehen an den KI-Dienst, der in Home Assistant eingerichtet ist. Du prüfst die Artikel, bevor sie auf die Liste kommen.</p>`);
  api.canRead().then(ok => { if ($('#slip') && $('#noai')) $('#noai').hidden = ok; }).catch(() => {});
  $('#f-snap').onchange = e => {
    const files = [...e.target.files];
    if (files.length > SNAPS) toast(`Ich nehme die ersten ${SNAPS} Bilder.`);
    if (files.length) scanSlip(files.slice(0, SNAPS), '');
  };
  $('#paste').onsubmit = e => {
    e.preventDefault();
    const text = $('#f-paste').value.trim();
    if (text) scanSlip([], text); else { toast('Füge zuerst einen Text ein.'); $('#f-paste').focus(); }
  };
}
async function scanSlip(files, text) {
  const control = running = new AbortController(), shown = files.length ? URL.createObjectURL(files[0]) : '';
  slipFrame(`<div class="wait" role="status">${shown ? `<div class="scan"><img src="${shown}" alt=""></div>` : ''}<h2>${files.length ? 'Ich lese den Zettel' : 'Ich lese den Text'}</h2><p>Das dauert meist unter einer Minute. Lass das Kochbuch so lange offen.</p><button class="btn" id="stop">Abbrechen</button></div>`);
  $('#stop').onclick = () => { control.abort(); readSlip('', text); };
  try {
    const images = [];
    for (const file of files) images.push(await shrink(file));
    let lines;
    if (text && !await api.canCook()) lines = text.split('\n').map(l => l.replace(/^\s*(?:[-*•]|\d+[.)](?=\s))\s*/, '').trim().slice(0, 150)).filter(Boolean).slice(0, 100);
    else lines = await api.readList({ images, text }, control.signal);
    if (control.signal.aborted || !lines) return;
    // Ein Fragezeichen am Ende heißt: schlecht zu lesen.
    slip = lines.map(l => ({ text: l.replace(/\s*\?+$/, ''), on: true, unsure: /\?$/.test(l) })).filter(l => l.text);
    checkSlip(); scrollTo(0, 0);
  } catch (err) {
    if (!control.signal.aborted) readSlip(err.message, text);
  } finally { if (shown) URL.revokeObjectURL(shown); }
}
function checkSlip() {
  const doubt = slip.some(l => l.unsure);
  slipFrame(`<p class="lead">${slip.length === 1 ? '1 Artikel erkannt' : `${slip.length} Artikel erkannt`}</p><p class="hint">Nimm den Haken weg, wenn ihr etwas nicht braucht. Tippe auf einen Text, um ihn zu ändern.${doubt ? ' Markierte Artikel waren schlecht zu lesen.' : ''}</p>
    <ul class="buy slips">${slip.map((l, i) => `<li class="${l.unsure ? 'unsure' : ''}"><label><input type="checkbox" data-on="${i}" ${l.on ? 'checked' : ''} aria-label="${esc(l.text)} übernehmen"><span class="tickbox"></span></label><input class="line" id="f-line${i}" data-line="${i}" maxlength="150" autocomplete="off" value="${esc(l.text)}" aria-label="Artikel ${i + 1}${l.unsure ? ', schlecht zu lesen' : ''}"></li>`).join('')}</ul>
    <div class="stick"><button class="btn main wide" id="put"></button><button class="btn wide" id="again">Anderen Zettel auswerten</button></div>`);
  const chosen = () => slip.filter(l => l.on && l.text.trim());
  const paint = () => { const n = chosen().length; $('#put').disabled = !n; $('#put').textContent = n ? `${n} Artikel hinzufügen` : 'Nichts ausgewählt'; };
  $$('[data-on]').forEach(b => b.onchange = () => { slip[b.dataset.on].on = b.checked; paint(); });
  $$('[data-line]').forEach(b => b.oninput = () => { slip[b.dataset.line].text = b.value; paint(); });
  $('#again').onclick = () => { slip = null; readSlip(); scrollTo(0, 0); };
  $('#put').onclick = async () => {
    $('#put').disabled = true;
    const items = new Map();
    for (const { text } of chosen()) {
      const e = readEntry(text), same = items.get(e.key);
      if (same && !same.loose && !e.loose) { e.parts.forEach((n, unit) => addPart(same.parts, unit, n)); same.amount = partsText(same.parts); }
      else items.set(same ? `${e.key}/${items.size}` : e.key, { ...e, name: upper(e.name) });
    }
    if (await putOnList([...items.values()], 'einkauf', ['Artikel', 'Artikel'])) slip = null; else if ($('#put')) paint();
  };
  paint();
}

let soon = 0;
async function shop() {
  mount(`<header class="top slim"><div><div class="bar"><h1>Einkauf</h1></div></div></header><main class="page" id="shop"></main>`);
  if (shopping) paintShop();
  await loadShop();
  askAgain();
}
// Was jemand in Apple Erinnerungen geändert hat, holt Home Assistant von sich aus nur alle fünf Minuten.
async function askAgain() {
  if (location.hash !== '#einkauf' || document.visibilityState !== 'visible' || locked || !shopping?.list) return;
  try { if ((await api.shoppingRefresh?.())?.fresh) await loadShop(); } catch { /* der letzte bekannte Stand bleibt stehen */ }
}
async function loadShop() {
  const before = JSON.stringify(shopping);
  try {
    await fetchShopping();
    if ($('#shop') && !(JSON.stringify(shopping) === before && $('#shop').children.length)) paintShop();
    clearTimeout(soon);
    if (changes.some(c => c.sent)) soon = setTimeout(loadShop, 3000);
  } catch (err) {
    if (err.offline && reported) { showShop(); return; }
    if ($('#shop')) { $('#shop').innerHTML = `<div class="error"><p>${esc(err.message)}</p><button class="link" id="again">Erneut versuchen</button></div>`; $('#again').onclick = shop; shopping = reported = null; }
  }
}
function paintShop() {
  const s = shopping, open = s.items.filter(i => !i.done), done = s.items.filter(i => i.done), typed = $('#f-item')?.value || '', focus = document.activeElement?.id === 'f-item';
  const row = i => {
    const e = readEntry(i.text);
    return `<li${i.wait ? ' class="sending"' : ''}><label><input type="checkbox" data-uid="${esc(i.uid)}" ${i.done ? 'checked' : ''} ${s.canTick ? '' : 'disabled'}><span class="tickbox"></span><span><b>${esc(e.name)}</b>${e.amount ? ` ${esc(e.amount)}` : ''}</span></label>${!i.done && s.canTick ? `<button class="link" data-change="${esc(i.uid)}" aria-label="${esc(e.name)} ändern">${icon('pen')}</button>` : ''}</li>`;
  };
  const groups = new Map([...Object.keys(AISLES), REST].map(a => [a, []]));
  open.forEach(i => groups.get(aisleOf(readEntry(i.text).key, s.aisles)).push(i));
  const there = new Set(open.map(i => readEntry(i.text).key));
  const often = s.often.filter(o => !there.has(o.key) && !inStock(o.key, s.staples)).slice(0, 10);
  const waiting = parked().length;
  $('#shop').innerHTML = `
    ${offline ? `<div class="tip away" role="status"><b>Ohne Verbindung</b><p>Du kannst abhaken und eintragen. ${waiting ? `${waiting === 1 ? 'Eine Änderung wird' : `${waiting} Änderungen werden`} übertragen, sobald du das Kochbuch zu Hause öffnest.` : 'Das Kochbuch überträgt es, sobald du es zu Hause öffnest.'}</p>${store.get('panel') ? `<a class="btn" href="homeassistant://navigate/${esc(store.get('panel'))}?server=default">Live in Home Assistant öffnen</a><p class="hint">Dafür braucht Home Assistant einen Fernzugriff.</p>` : ''}</div>` : ''}
${s.lists.length && !s.list ? '<div class="empty"><h2>Welche Liste?</h2><p>In Home Assistant gibt es mehrere Listen. Wähle einmal aus, welche ihr zum Einkaufen benutzt.</p><a class="btn main" href="#mehr">Liste auswählen</a></div>' : ''}
    ${!s.lists.length ? '<div class="empty"><h2>Keine Liste gefunden</h2><p>Lege in Home Assistant unter „To-do-Listen“ eine Liste mit dem Namen „Einkaufsliste“ an. Danach erscheint sie hier.</p></div>' : ''}
    ${s.list ? `<form class="additem" id="additem"><label class="vh" for="f-item">Etwas hinzufügen</label><input id="f-item" autocomplete="off" enterkeyhint="done" maxlength="150" placeholder="Zum Beispiel: 2 l Milch"><button class="round" aria-label="Hinzufügen">${icon('plus')}</button></form>
      ${offline ? '' : `<a class="btn wide scanbtn" href="#zettel">${icon('camera')}Zettel oder Screenshot auswerten</a>`}
      ${often.length ? `<div class="aislehead"><h2 class="aisle">Oft gekauft</h2>${offline ? '' : '<button class="link" id="forget">Bearbeiten</button>'}</div><div class="chips often">${often.map(o => `<button class="chip" data-often="${esc(o.key)}">${icon('plus')}${esc(o.name)}</button>`).join('')}</div>` : ''}
      ${open.length ? [...groups].filter(([, l]) => l.length).map(([a, l]) => `<h2 class="aisle">${esc(a)}</h2><ul class="buy live">${l.map(row).join('')}</ul>`).join('') : `<div class="empty"><h2>${done.length ? 'Alles eingekauft' : 'Die Liste ist leer'}</h2><p>In jedem Rezept und im Wochenplan kannst du Zutaten mit einem Tipp hierher schicken.</p></div>`}
      ${done.length ? `<div class="note"><span>Erledigt</span>${s.canClear ? '<button class="link" id="clear">Erledigte entfernen</button>' : ''}</div><ul class="buy live done">${done.map(row).join('')}</ul>` : ''}
      ${offline ? '' : '<button class="btn wide" id="stock">Vorräte festlegen</button>'}` : ''}`;
  if ($('#f-item')) { $('#f-item').value = typed; if (focus) $('#f-item').focus(); }
  const act = async f => { try { await f(); } catch (err) { toast(err.message); } await loadShop(); };
  const push = (news, send) => change(news, send).catch(err => toast(err.message));
  const add = async (item, typed) => {
    try {
      const { joined, sent } = await sendToList([item]);
      if (joined) toast(item.amount ? `${item.name} ergänzt` : `${item.name} steht schon auf der Liste`);
      await sent;
    } catch (err) { toast(err.message); if (typed && $('#f-item') && !$('#f-item').value) $('#f-item').value = typed; }
  };
  if ($('#additem')) $('#additem').onsubmit = e => {
    e.preventDefault();
    const text = $('#f-item').value.trim();
    if (!text) return;
    $('#f-item').value = '';
    const entry = readEntry(text);
    add({ ...entry, name: upper(entry.name) }, text);
  };
  $$('[data-often]').forEach(b => b.onclick = () => { b.disabled = true; const { key, name } = often.find(o => o.key === b.dataset.often); add({ key, name, parts: new Map(), amount: '' }); });
  $$('[data-uid]').forEach(b => b.onchange = () => {
    const uid = b.dataset.uid, done = b.checked;
    push([{ kind: 'tick', uid, done }], async () => api.shoppingTick(await realId(uid), done));
  });
  $$('[data-change]').forEach(b => b.onclick = () => changeItem(shopping.items.find(i => i.uid === b.dataset.change), push));
  if ($('#clear')) $('#clear').onclick = () => push(done.map(i => ({ kind: 'gone', uid: i.uid })), () => api.shoppingClear());
  if ($('#forget')) $('#forget').onclick = () => forget(act);
  if ($('#stock')) $('#stock').onclick = () => stock(act);
}

async function changeItem(item, push) {
  const e = readEntry(item.text), aisle = aisleOf(e.key, shopping.aisles);
  const done = await sheet(`<h2>Eintrag ändern</h2><form id="cform"><div class="two"><label class="f" for="f-cname"><span>Was</span><input id="f-cname" maxlength="120" autocomplete="off" required value="${esc(e.name)}"></label><label class="f" for="f-camount"><span>Menge</span><input id="f-camount" maxlength="40" autocomplete="off" placeholder="500 g" value="${esc(e.amount)}"></label></div>
    <label class="f" for="f-caisle"><span>Abteilung</span><select id="f-caisle">${[...Object.keys(AISLES), REST].map(a => `<option ${a === aisle ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></label>
    <div class="row">${shopping.canClear ? '<button type="button" class="btn bad" id="gone">Löschen</button>' : '<button type="button" class="btn" data-close>Abbrechen</button>'}<button class="btn main">Speichern</button></div></form>`, (box, close) => {
    $('form', box).onsubmit = ev => { ev.preventDefault(); const name = $('#f-cname').value.trim(); if (name) close({ name, amount: $('#f-camount').value.trim().replace(/[()]/g, ''), aisle: $('#f-caisle').value }); };
    if ($('#gone')) $('#gone').onclick = () => close('weg');
  });
  if (done === 'weg') push([{ kind: 'gone', uid: item.uid }], async () => api.shoppingRemove(await realId(item.uid)));
  else if (done) {
    const text = entryText(done.name, done.amount), key = keyOf(done.name);
    if (done.aisle !== aisleOf(key, shopping.aisles)) {
      push([{ kind: 'aisle', uid: key, aisle: done.aisle }], () => api.shoppingAisle(key, done.aisle));
    }
    if (text !== item.text) push([{ kind: 'text', uid: item.uid, text }], async () => api.shoppingRename(await realId(item.uid), text));
  }
}

async function forget(act) {
  const gone = [];
  const save = await sheet(`<h2>Oft gekauft</h2><p>Tippe an, was hier nicht mehr erscheinen soll. Trägst du es wieder mehrmals ein, kommt es zurück.</p><div class="chips wrapd" id="have"></div>
    <div class="row"><button class="btn" data-close>Abbrechen</button><button class="btn main" id="ok">Speichern</button></div>`, (box, close) => {
    const paint = () => {
      const left = shopping.often.filter(o => !gone.includes(o.key));
      $('#have').innerHTML = left.map(o => `<button class="chip" data-drop="${esc(o.key)}" aria-label="${esc(o.name)} entfernen">${esc(o.name)}${icon('x')}</button>`).join('') || '<p class="hint">Keine Vorschläge mehr.</p>';
      $$('[data-drop]', box).forEach(b => b.onclick = () => { gone.push(b.dataset.drop); paint(); });
    };
    $('#ok').onclick = () => close(true);
    paint();
  });
  if (save && gone.length) act(async () => { for (const key of gone) await api.shoppingForget(key); });
}

async function stock(act) {
  const list = [...shopping.staples];
  const save = await sheet(`<h2>Vorräte</h2><p>Was hier steht, habt ihr immer da. Es ist beim Übernehmen aus Rezepten schon abgewählt.</p><div class="chips wrapd" id="have"></div>
    <form class="additem" id="sform"><label class="vh" for="f-stock">Vorrat hinzufügen</label><input id="f-stock" autocomplete="off" maxlength="60" placeholder="Zum Beispiel: Mehl"><button class="round" aria-label="Hinzufügen">${icon('plus')}</button></form>
    <div class="row"><button class="btn" data-close>Abbrechen</button><button class="btn main" id="ok">Speichern</button></div>`, (box, close) => {
    const paint = () => {
      $('#have').innerHTML = list.map((x, i) => `<button class="chip" data-drop="${i}" aria-label="${esc(x)} entfernen">${esc(x)}${icon('x')}</button>`).join('') || '<p class="hint">Noch nichts eingetragen.</p>';
      $$('[data-drop]', box).forEach(b => b.onclick = () => { list.splice(b.dataset.drop, 1); paint(); });
    };
    const take = () => { const x = $('#f-stock').value.trim(); if (x && !list.some(l => keyOf(l) === keyOf(x))) list.push(upper(x)); $('#f-stock').value = ''; paint(); };
    $('form', box).onsubmit = e => { e.preventDefault(); take(); };
    $('#ok').onclick = () => { take(); close(true); };
    paint();
  });
  if (save) act(() => api.shoppingStaples(list));
}
// Im Laden sehen alle Handys denselben Stand.
setInterval(() => { if (location.hash === '#einkauf' && document.visibilityState === 'visible' && !locked && !$('#ask').open) loadShop(); }, 15000);
setInterval(askAgain, 60000);
document.addEventListener('visibilitychange', askAgain);
// Zu Hause gehen geparkte Änderungen raus, egal welche Seite gerade offen ist.
const homeAgain = () => { if (parked().length && document.visibilityState === 'visible' && !locked) loadShop(); };
addEventListener('online', homeAgain);
document.addEventListener('visibilitychange', homeAgain);
setInterval(() => { if (location.hash !== '#einkauf') homeAgain(); }, 30000);

/* ---------- Mehr, Papierkorb, Familien-PIN ---------- */
async function pickList() {
  if (shopping) paintLists(shopping);
  let s;
  const before = shopping;
  try { s = await fetchShopping(); } catch { return; }   // die Meldung dazu steht unter Einkauf
  const same = before && JSON.stringify([s.lists, s.list]) === JSON.stringify([before.lists, before.list]);
  if (!same) paintLists(s);
}
function paintLists(s) {
  if (!$('#lists') || !s.lists.length) return;
  $('#lists').innerHTML = `<section class="tip plainbox"><h2>Einkaufsliste</h2><label class="f" for="f-list"><span>Liste in Home Assistant</span><select id="f-list">${s.list ? '' : '<option value="">Bitte auswählen</option>'}${s.lists.map(l => `<option value="${esc(l.id)}" ${l.id === s.list ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label></section>`;
  $('#f-list').onchange = async e => {
    if (!e.target.value) return;
    try { const id = e.target.value; await sending; await api.shoppingList(id); shopping = reported = null; changes = []; store.set('einkauf', null); toast('Liste gewählt'); } catch (err) { toast(err.message); pickList(); }
  };
}

let phones = null;                   // zuletzt bekannte Handys
async function pickPhone() {
  if (!api.phones) return;
  if (phones) paintPhones();
  const before = JSON.stringify(phones);
  try { phones = await api.phones(); } catch { return; }
  if (JSON.stringify(phones) !== before) paintPhones();
}
let climate = null;                  // zuletzt bekannte Temperatursensoren und der gewählte
const loadClimate = async () => { if (api.climate) try { climate = await api.climate(); } catch { /* der letzte Stand bleibt */ } return climate; };
const sensor = () => climate?.sensors.find(s => s.id === climate.chosen);
const celsius = n => `${n.toLocaleString('de-DE', { maximumFractionDigits: 1 })} °C`;
async function pickClimate() {
  if (climate) paintClimate();
  const before = JSON.stringify(climate);
  await loadClimate();
  if (climate && JSON.stringify(climate) !== before && document.activeElement !== $('#f-climate')) paintClimate();
}
function paintClimate() {
  if (!$('#climate')) return;
  const { sensors, chosen } = climate, gone = chosen && !sensor();
  $('#climate').innerHTML = `<section class="tip plainbox"><h2>Küchentemperatur</h2>${sensors.length || gone ? `<label class="f" for="f-climate"><span>Sensor in der Küche</span><select id="f-climate"><option value="">Selbst eintragen</option>${gone ? `<option value="${esc(chosen)}" selected>${esc(chosen)} (nicht gefunden)</option>` : ''}${sensors.map(s => `<option value="${esc(s.id)}" ${s.id === chosen ? 'selected' : ''}>${esc(s.name)}${s.value == null ? '' : ` (${celsius(s.value)})`}</option>`).join('')}</select></label>
    <p class="hint">Der Pizzateig-Rechner übernimmt den Wert und passt die Hefe daran an. Die Wahl gilt für alle Geräte.</p>` : '<p>In Home Assistant gibt es noch keinen Temperatursensor.</p>'}</section>`;
  if ($('#f-climate')) $('#f-climate').onchange = async e => {
    const id = e.target.value;
    try {
      await api.setClimate(id); climate.chosen = id;
      const dough = store.get('kochbuch-pizza');
      if (dough && id) store.set('kochbuch-pizza', { ...dough, hand: false });
      toast(id ? 'Sensor gewählt' : 'Temperatur trägst du selbst ein');
    } catch (err) { toast(err.message); }
    paintClimate();
  };
}

/* ---------- Küchenwaage ---------- */
let scale = null;                    // Gewichtssensoren aus Home Assistant und der gewählte
const loadScale = async () => {
  if (api.scale) try { scale = await api.scale(); } catch { /* der letzte Stand bleibt */ }
  document.body.classList.toggle('hasscale', Boolean(scale?.chosen || scale?.fine));
};
// Zwei Waagen teilen sich die Arbeit: Hefe und Salz auf die feine, Mehl und Wasser auf die große.
const FINE_MAX = 30;                 // Gramm. Ein Schälchen muss auf eine 100-g-Waage noch mit drauf.
const onFine = goal => Boolean(scale?.fine) && (!scale.chosen || goal <= FINE_MAX);
const twoScales = () => Boolean(scale?.fine && scale.chosen);
async function pickScale() {
  paintScale(true);
  const before = JSON.stringify(scale);
  await loadScale();
  if ((!scale || scale.away || JSON.stringify(scale) !== before) && !document.activeElement?.matches('#f-scale, #f-fine')) paintScale();
}
// Der Abschnitt steht immer da. Fehlt die Verbindung, sagt er das, statt zu verschwinden.
function paintScale(loading) {
  if (!$('#scale') || !api.scale) return;
  if (!scale || scale.away) {
    const known = scale?.chosen || scale?.fine;
    $('#scale').innerHTML = `<section class="tip plainbox"><h2>Küchenwaage</h2>${loading ? '<p>Einen Moment, die Waagen werden gesucht.</p>' : `<p>Die Waagen lassen sich gerade nicht aus Home Assistant laden.${known ? ' Deine gewählte Waage bleibt gespeichert.' : ''}</p><div class="acts"><button class="btn" id="scaleagain">Nochmal versuchen</button></div>`}</section>`;
    if ($('#scaleagain')) $('#scaleagain').onclick = pickScale;
    return;
  }
  const { sensors, chosen, fine } = scale;
  const pick = (id, name, value, none) => {
    const gone = value && !sensors.some(s => s.id === value);
    return `<label class="f" for="${id}"><span>${name}</span><select id="${id}"><option value="">${none}</option>${gone ? `<option value="${esc(value)}" selected>${esc(value)} (nicht gefunden)</option>` : ''}${sensors.map(s => `<option value="${esc(s.id)}" ${s.id === value ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>`;
  };
  $('#scale').innerHTML = `<section class="tip plainbox"><h2>Küchenwaage</h2>${sensors.length || chosen || fine ? `${pick('f-scale', 'Waage aus Home Assistant', chosen, 'Keine')}${sensors.length > 1 || fine ? pick('f-fine', 'Feinwaage für kleine Mengen (optional)', fine, 'Keine') : ''}
    <p class="hint">Das Gewicht siehst du über die Waage oben auf der Startseite. Beim Kochen steht unter den Zutaten „Abwiegen“.${sensors.length > 1 || fine ? ` Mit einer Feinwaage wiegst du Mengen bis ${FINE_MAX} g dort ab, alles andere auf der großen.` : ''} Die Wahl gilt für alle Geräte.</p>` : '<p>In Home Assistant gibt es noch keine Waage. Sobald dort eine eingerichtet ist, wählst du sie hier aus.</p>'}</section>`;
  for (const [q, key] of [['#f-scale', 'chosen'], ['#f-fine', 'fine']]) if ($(q)) $(q).onchange = async e => {
    const id = e.target.value;
    if (id && id === scale[key === 'fine' ? 'chosen' : 'fine']) { toast('Diese Waage ist schon im anderen Feld gewählt.'); paintScale(); return; }
    try {
      await api.setScale(id, key === 'fine'); scale[key] = id;
      document.body.classList.toggle('hasscale', Boolean(scale.chosen || scale.fine));
      toast(id ? 'Waage gewählt' : key === 'fine' ? 'Ohne Feinwaage' : 'Ohne Waage');
    } catch (err) { toast(err.message); }
    paintScale();
  };
}
// Zielgewicht in Gramm. Milliliter zählen nur bei Zutaten, die etwa so schwer sind wie Wasser.
function gramsOf(it, factor) {
  const unit = String(it.unit || '').toLowerCase(), n = (it.a ?? 0) * factor;
  if (!(n > 0)) return null;
  if (['g', 'gramm', 'kg'].includes(unit)) return unit === 'kg' ? n * 1000 : n;
  const liquid = { ml: 1, cl: 10, dl: 100, l: 1000, liter: 1000 }[unit];
  return liquid && /(wasser|milch|bruhe|fond|sahne)\b/.test(plain(it.name)) ? n * liquid : null;
}
const weighable = (list, factor) => list.filter(it => gramsOf(it, factor)).sort((a, b) => LATER.test(b.name) - LATER.test(a.name));
const weighButton = (list, factor, step) => weighable(list, factor).length ? `<button class="btn weigh" data-weigh="${step}">${icon('scale')}Abwiegen</button>` : '';
// Hefe wiegt oft unter 2 g, da zählen Hundertstel. Entsprechend enger ist dort, was als getroffen gilt.
const slackOf = goal => Math.max(.05, Math.min(.2, goal * .05), Math.min(5, goal * .01));
const grammage = n => `${(Math.abs(n) < 10 ? Math.round(n * 100) / 100 : Math.abs(n) < 20 ? Math.round(n * 10) / 10 : Math.round(n)).toLocaleString('de-DE', { useGrouping: false })} g`;

/* Führt Zutat für Zutat durchs Abwiegen. zero ist das Gewicht, das nicht zählt: Schüssel und alles davor. */
function weigh(r, items, list, factor) {
  const todo = weighable(list, factor);
  let at = 0, zero = null, raw = null, live = false, problem = '';
  return sheet(`<div class="weighing"><p id="w-count"></p><p id="w-which" hidden></p><h2 id="w-name"></h2><output id="w-left"></output><div class="wbar" aria-hidden="true"><i></i></div><p id="w-now"></p>
    <div class="row"><button type="button" class="btn" id="w-zero">Auf null</button><button type="button" class="btn main" id="w-next"></button></div><button type="button" class="link" data-close>Schließen</button></div>`, (box, close) => {
    const paint = () => {
      const it = todo[at], goal = gramsOf(it, factor), net = live ? raw - zero : 0, left = goal - net;
      const slack = slackOf(goal), state = !live ? 'wait' : Math.abs(left) <= slack ? 'good' : left < 0 ? 'over' : '';
      $('.weighing', box).dataset.state = state;
      $('#w-count').textContent = `Zutat ${at + 1} von ${todo.length}`;
      $('#w-name').textContent = it.name;
      $('#w-which').hidden = !twoScales();
      $('#w-which').textContent = onFine(goal) ? 'Auf der Feinwaage' : 'Auf der großen Waage';
      $('#w-left').textContent = !live ? grammage(goal) : state === 'good' ? 'Passt' : left > 0 ? `Noch ${grammage(left)}` : `${grammage(-left)} zu viel`;
      $('#w-now').textContent = live ? `${grammage(net)} von ${grammage(goal)}` : problem || 'Schalte die Waage ein. Bis sie verbunden ist, kann es eine halbe Minute dauern.';
      $('.wbar i', box).style.width = `${Math.min(100, Math.max(0, net / goal * 100))}%`;
      $('#w-zero').disabled = !live;
      $('#w-next').textContent = at === todo.length - 1 ? 'Fertig' : 'Nächste Zutat';
    };
    const read = async () => {
      if (!box.open || !box.contains(count)) return;
      if (document.visibilityState === 'visible') {
        const fine = onFine(gramsOf(todo[at], factor));
        try {
          const now = await api.weight(fine);
          // Beim Weitertippen kann inzwischen die andere Waage dran sein, dann gilt dieser Wert nicht.
          if (box.open && fine !== onFine(gramsOf(todo[at], factor))) { setTimeout(read); return; }
          ({ live } = now); problem = '';
          if (live) {
            raw = now.grams;
            // Beim ersten Wert steht die Schüssel schon da. Weniger als null heißt: Sie wurde weggenommen oder die Waage selbst auf null gestellt.
            if (zero == null || raw < zero - 2) zero = raw;
          }
        } catch (err) { live = false; problem = err.message; }
        if (!box.open || !box.contains(count)) return;
        paint();
      }
      setTimeout(read, live ? 400 : 1500);
    };
    const count = $('#w-count', box);
    $('#w-zero').onclick = () => { zero = raw; paint(); };
    $('#w-next').onclick = () => {
      const i = items.indexOf(todo[at]), done = ticked.get(r.id) || new Set();
      done.add(i); ticked.set(r.id, done);
      $$(`[data-tick="${i}"]`).forEach(x => { x.checked = true; });
      if (at === todo.length - 1) { close(true); return; }
      const before = onFine(gramsOf(todo[at], factor));
      at++;
      if (before !== onFine(gramsOf(todo[at], factor))) { zero = raw = null; live = false; }   // andere Waage, fängt neu an
      else if (live) zero = raw;
      paint();
    };
    paint();
    setTimeout(read);
  });
}

/* Die Waage als eigene Ansicht. bowls merkt sich über die Ansicht hinaus, was nicht zählt: Schüssel und alles davor. */
const bowls = { big: { zero: 0, seen: 0, goal: 0 }, fine: { zero: 0, seen: 0, goal: 0 } };
let useFine = false;                 // welche der beiden Waagen die Ansicht zeigt
const signed = n => `${n < 0 ? '−' : ''}${grammage(Math.abs(n))}`;
async function scalePage() {
  mount(`<header class="ehead"><div><button class="round" id="cancel" aria-label="Zurück">${icon('back')}</button><h1>Waage</h1></div></header><main class="edit" id="balance"></main>`);
  $('#cancel').onclick = () => goBack('');
  const box = $('#balance');
  if (!scale) await loadScale();
  if (!box.isConnected) return;
  if (!scale?.chosen && !scale?.fine) {
    box.innerHTML = `<section class="tip plainbox noscale">${icon('scale')}<h2>Noch keine Waage gewählt</h2><p>Sobald deine Waage in Home Assistant eingerichtet ist, wählst du sie unter „Mehr“ aus.</p><a class="btn main" href="#mehr">Waage wählen</a></section>`;
    return;
  }
  if (!twoScales()) useFine = Boolean(scale.fine);
  const fine = useFine, bowl = bowls[fine ? 'fine' : 'big'], turn = fine ? 100 : 1000;   // ohne Zielgewicht läuft der Ring je 1 kg oder 100 g einmal herum
  const ticks = Array.from({ length: 40 }, (_, i) => `<line x1="100" y1="${i % 10 ? 20 : 18}" x2="100" y2="${i % 10 ? 24 : 28}" transform="rotate(${i * 9} 100 100)"/>`).join('');
  box.innerHTML = `${twoScales() ? `<div class="chips wrapd both"><button class="chip" data-fine="" aria-pressed="${!fine}">Große Waage</button><button class="chip" data-fine="1" aria-pressed="${fine}">Feinwaage</button></div>` : ''}<div class="dial" data-state="wait"><svg viewBox="0 0 200 200" aria-hidden="true"><g>${ticks}</g><circle cx="100" cy="100" r="92"/><circle id="s-ring" cx="100" cy="100" r="92" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90 100 100)"/></svg><div><small id="s-top"></small><output id="s-now"></output><small id="s-sum"></small></div></div>
    <p class="hint" id="s-hint" role="status"></p>
    <button class="btn main wide" id="s-zero">Auf null</button>
    <label class="f" for="s-goal"><span>Zielgewicht in Gramm (optional)</span><input id="s-goal" inputmode="decimal" autocomplete="off" placeholder="z. B. ${fine ? '1,5' : '500'}" value="${bowl.goal ? String(bowl.goal).replace('.', ',') : ''}"></label>`;
  const dial = $('.dial', box);
  $$('[data-fine]', box).forEach(b => b.onclick = () => { useFine = Boolean(b.dataset.fine); scalePage(); });
  let raw = null, live = false, problem = '';
  const paint = () => {
    const net = live ? Math.round((raw - bowl.zero) * 100) / 100 : 0, left = bowl.goal - net;
    const slack = slackOf(bowl.goal);
    const state = !live ? 'wait' : !bowl.goal ? '' : Math.abs(left) <= slack ? 'good' : left < 0 ? 'over' : '';
    const share = bowl.goal ? net / bowl.goal : net % turn / turn;
    $('.dial', box).dataset.state = state;
    $('#s-now').textContent = live ? signed(net) : '– g';
    $('#s-top').textContent = !live || !bowl.goal ? '' : state === 'good' ? 'Passt' : left > 0 ? `Noch ${grammage(left)}` : `${grammage(-left)} zu viel`;
    $('#s-sum').textContent = live && bowl.zero ? `Gesamt ${signed(raw)}` : '';
    $('#s-hint').textContent = live ? '' : problem || 'Schalte die Waage ein. Bis sie verbunden ist, kann es eine halbe Minute dauern.';
    $('#s-ring').setAttribute('stroke-dasharray', `${Math.min(100, Math.max(0, share * 100)).toFixed(1)} 100`);
    $('#s-zero').disabled = !live;
  };
  const read = async () => {
    if (!box.isConnected || !dial.isConnected) return;
    if (document.visibilityState === 'visible') {
      try {
        const now = await api.weight(fine);
        if (!dial.isConnected) return;   // inzwischen auf die andere Waage gewechselt
        ({ live } = now); problem = '';
        if (live) {
          raw = now.grams;
          // Nach einer längeren Pause war die Waage aus und fängt selbst wieder bei null an.
          if (Date.now() - bowl.seen > 60e3) bowl.zero = 0;
          bowl.seen = Date.now();
        }
      } catch (err) { live = false; problem = err.message; }
      if (!dial.isConnected) return;
      paint();
    }
    setTimeout(read, live ? 400 : 1500);
  };
  $('#s-zero').onclick = () => { bowl.zero = raw; paint(); };
  $('#s-goal').oninput = e => { const n = Number(e.target.value.trim().replace(',', '.')); bowl.goal = n > 0 && n < 1e5 ? n : 0; paint(); };
  stayAwake(true);
  paint();
  read();
}
/* ---------- Pizzaofen ----------
   Der Server misst und führt die Karte auf dem Sperrbildschirm nach. Diese Ansicht zeigt nur denselben Stand. */
let oven = null;                     // zuletzt bekannte Auswahl und Fühler
async function ovenPage() {
  mount(`<header class="ehead"><div><button class="round" id="cancel" aria-label="Zurück">${icon('back')}</button><h1>Pizzaofen</h1></div></header><main class="edit" id="ofen"><p class="hint">Einen Moment, das Thermometer wird gesucht.</p></main>`);
  $('#cancel').onclick = () => goBack('pizzen');
  const box = $('#ofen');
  try { [oven] = await Promise.all([api.oven(), phones ? null : api.phones().then(p => { phones = p; }).catch(() => {})]); } catch (err) {
    if (!box.isConnected) return;
    box.innerHTML = `<section class="tip plainbox"><h2>Gerade nicht erreichbar</h2><p>${esc(err.message)}</p><div class="acts"><button class="btn" id="o-again">Nochmal versuchen</button></div></section>`;
    $('#o-again').onclick = ovenPage;
    return;
  }
  if (!box.isConnected) return;
  const { sensors, sensor } = oven, gone = sensor && !sensors.some(s => s.id === sensor);
  if (!sensors.length && !gone) {
    box.innerHTML = `<section class="tip plainbox noscale">${icon('flame')}<h2>Noch kein Thermometer</h2><p>Sobald dein Ofenthermometer in Home Assistant eingerichtet ist, erscheint es hier. Für das von Ooni gibt es dort eine fertige Erweiterung.</p><a class="btn main" href="https://github.com/RookieIVG/ha-ooni" target="_blank" rel="noopener noreferrer">Erweiterung ansehen</a></section>`;
    return;
  }
  const mine = store.get('handy');
  box.innerHTML = `<section class="heat" id="o-card" data-state="wait"><small id="o-top" role="status"></small><output id="o-now">– °C</output><small id="o-sub"></small><i><b id="o-bar"></b></i></section>
    <div id="o-run" hidden><button class="btn main wide" id="o-timer">Timer neu starten</button><button class="btn wide" id="o-stop">Beenden</button></div>
    <form id="o-form" novalidate hidden>
      <div class="own two"><label class="f" for="o-goal"><span>Wunsch in °C</span><input id="o-goal" inputmode="numeric" autocomplete="off" maxlength="3" value="${oven.target}"></label><label class="f" for="o-min"><span>Timer in Min.</span><input id="o-min" inputmode="numeric" autocomplete="off" maxlength="3" value="${oven.minutes || ''}" placeholder="Ohne"></label></div>
      <label class="f" for="o-sensor"><span>Thermometer</span><select id="o-sensor"><option value="">Bitte wählen</option>${gone ? `<option value="${esc(sensor)}" selected>${esc(sensor)} (nicht gefunden)</option>` : ''}${sensors.map(s => `<option value="${esc(s.id)}" ${s.id === sensor ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
      ${mine?.id ? '' : '<p class="hint">Damit die Temperatur auf dem Sperrbildschirm erscheint, wähle einmal dein Handy unter <a href="#timer">Timer</a>.</p>'}
      <button class="btn main wide" ${mine?.id ? '' : 'disabled'}>Auf dem Sperrbildschirm zeigen</button>
      <p class="hint">Die Anzeige ist gelb, bis die Wunschtemperatur erreicht ist. Dann wird sie rot, und der Timer startet von selbst.</p>
    </form>`;
  let temp = null, run = oven.run, problem = '', end = 0;
  const paint = () => {
    const goal = run?.target || Number($('#o-goal').value) || 0, live = temp != null, left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    $('#o-card').dataset.state = run?.reached ? 'hot' : run ? 'heat' : live ? '' : 'wait';
    $('#o-now').textContent = live ? `${Math.round(temp)} °C` : '– °C';
    $('#o-top').textContent = problem || (!live ? 'Keine Verbindung zum Thermometer' : run?.reached ? `${goal} °C erreicht` : run ? `Ziel ${goal} °C` : 'Jetzt im Ofen');
    $('#o-sub').textContent = run?.left && left ? `Timer ${countdown(left)}` : run?.done || (run?.left && !left) ? 'Timer fertig' : run && !run.reached && live ? `Noch ${Math.max(1, Math.round(goal - temp))} °C` : '';
    $('#o-bar').style.width = `${live && goal ? Math.min(100, Math.max(0, temp / goal * 100)) : 0}%`;
    $('#o-form').hidden = Boolean(run); $('#o-run').hidden = !run;
    $('#o-timer').hidden = !run?.reached || !run.minutes;
  };
  const take = next => { run = next; end = run?.left ? Date.now() + run.left * 1000 : 0; paint(); };
  const read = async () => {
    try { const now = await api.ovenNow(); temp = now.temp; problem = ''; if (!busy) take(now.run); } catch (err) { temp = null; problem = err.message; }
    if (box.isConnected) paint();
  };
  let busy = false;
  const act = async (work, done) => {
    if (busy) return;
    busy = true;
    try { take(await work()); if (done) toast(done); } catch (err) { toast(err.message); } finally { busy = false; }
    read();
  };
  $('#o-form').onsubmit = e => {
    e.preventDefault();
    const [target, minutes] = ['#o-goal', '#o-min'].map(q => { const v = $(q).value.trim(); return /^\d*$/.test(v) ? Number(v) : NaN; });
    if (!(target >= 30 && target <= 600)) { toast('Trag eine Wunschtemperatur zwischen 30 und 600 °C ein.'); return; }
    if (!(minutes >= 0 && minutes <= 600)) { toast('Der Timer läuft höchstens 600 Minuten.'); return; }
    if (!$('#o-sensor').value) { toast('Wähle zuerst das Thermometer aus.'); return; }
    document.activeElement?.blur();
    act(() => api.ovenStart({ sensor: $('#o-sensor').value, target, minutes, phone: mine.id, loud: alertOf(mine).loud }), 'Läuft. Du kannst das Handy jetzt sperren.');
  };
  $('#o-goal').oninput = paint;
  $('#o-sensor').onchange = e => act(async () => { await api.setOven(e.target.value); temp = null; return run; });
  $('#o-timer').onclick = () => act(() => api.ovenAgain(), 'Timer läuft wieder');
  $('#o-stop').onclick = () => act(async () => { await api.ovenStop(); return null; });
  take(run);
  // Ein gefundenes Ooni ist schon vorgewählt, der Server soll es dann auch lesen.
  if (sensor && !gone && !run) await api.setOven(sensor).catch(() => {});
  let turn = 0;
  const loop = () => {
    if (!box.isConnected || !$('#o-card')) return;
    if (document.visibilityState === 'visible') { paint(); if (turn++ % 3 === 0) read(); }
    setTimeout(loop, 1000);
  };
  loop();
}

/* Wie sich ein Timer am Ende meldet. Eine Auswahl setzt alle drei Angaben. Wer noch nichts gewählt hat, behält seine alten. */
const ENDINGS = {
  kurz: ['Eine Meldung', { live: true, island: false, loud: false }, 'Die Zeit läuft auf dem Sperrbildschirm und in der Dynamic Island. Am Ende kommt eine Meldung mit Ton.'],
  island: ['Island klingelt', { live: true, island: true, loud: false }, 'Die Zeit läuft in der Dynamic Island und dort klingelt es am Ende einmal. Nach rund 10 Sekunden geht sie von selbst aus. Ist das iPhone stumm, bleibt sie still.'],
  laut: ['Auch wenn stumm', { live: true, island: true, loud: true }, 'Die Dynamic Island klingelt, dazu kommt eine laute Meldung, selbst bei stummem iPhone. Dafür muss die App von Home Assistant kritische Hinweise senden dürfen.'],
  ohne: ['Ohne Countdown', { live: false, island: false, loud: false }, 'Es kommt nur am Ende eine Meldung. Der Name des Rezepts steht vorher nicht auf dem Sperrbildschirm.'],
};
const alertOf = phone => ({ loud: Boolean(phone.loud), live: phone.live !== false, island: Boolean(phone.island) });
const endingOf = phone => { const a = alertOf(phone); return a.loud ? 'laut' : !a.live ? 'ohne' : a.island ? 'island' : 'kurz'; };
function phoneSetup() {
  location.hash = 'timer';
  setTimeout(() => $('#phones')?.scrollIntoView(), 300);
}
function paintPhones() {
  if (!$('#phones')) return;
  const mine = store.get('handy') || {};
  const known = phones.some(p => p.id === mine.id), chosen = endingOf(mine);
  $('#phones').innerHTML = `<section class="tip plainbox"><h2>Aufs Handy melden</h2>${phones.length ? `<label class="f" for="f-phone"><span>Dieses Gerät ist</span><select id="f-phone"><option value="">Kein Handy benachrichtigen</option>${phones.map(p => `<option value="${esc(p.id)}" ${p.id === mine.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    ${known ? `<div class="f" role="group" aria-labelledby="endhead"><span id="endhead">Wenn die Zeit um ist</span><div class="chips wrapd">${Object.entries(ENDINGS).map(([k, [name]]) => `<button class="chip" data-ending="${k}" aria-pressed="${k === chosen}">${name}</button>`).join('')}</div></div><p class="hint">${ENDINGS[chosen][2]}</p><div class="acts"><button class="btn" id="ring">Ausprobieren</button></div>`
    : '<p class="hint">Wähle dein Handy, dann meldet sich ein Timer auch bei gesperrtem Bildschirm.</p>'}`
    : '<p>Damit sich Timer auch bei gesperrtem Handy melden, öffne auf dem Handy die App von Home Assistant und erlaube dort Mitteilungen.</p>'}</section>`;
  if (!phones.length) return;
  $('#f-phone').onchange = e => {
    const { value } = e.target;
    store.set('handy', { ...mine, id: value });
    paintPhones();
    if (value) timers.forEach(tellPhone);   // schon laufende Timer melden sich dann auch dort
  };
  if (!known) return;
  $$('[data-ending]').forEach(b => b.onclick = () => { store.set('handy', { id: mine.id, ...ENDINGS[b.dataset.ending][1] }); paintPhones(); $(`[data-ending="${b.dataset.ending}"]`).focus(); });
  $('#ring').onclick = async () => {
    $('#ring').disabled = true;
    const how = alertOf(mine);
    try {
      if (how.island && how.live) {
        // Die Island zeigt nichts, solange die App von Home Assistant selbst offen ist.
        await api.timerStart({ seconds: 15, phone: mine.id, ...how, label: 'Probe' });
        toast('Geh jetzt auf den Homescreen, in 15 Sekunden klingelt es.');
      } else {
        await api.phoneTest(mine.id, how.loud);
        toast('Gesendet. Dein Handy sollte sich gleich melden.');
      }
    } catch (err) { toast(err.message); }
    if ($('#ring')) $('#ring').disabled = false;
  };
}

/* ---------- Sichere Verbindung ---------- */
const onHome = () => Boolean(navigator.standalone || matchMedia('(display-mode: standalone)').matches);
const inSidebar = () => location.pathname.includes('hassio_ingress');
async function securePage() {
  const page = html => {
    mount(`<header class="ehead"><div><button class="round" id="cancel" aria-label="Zurück">${icon('back')}</button><h1>Sichere Verbindung</h1></div></header><main class="edit" id="secure">${html}</main>`);
    $('#cancel').onclick = () => goBack('mehr');
  };
  if (location.protocol === 'https:' && !inSidebar()) {
    page(onHome() ? `<section class="tip plainbox"><h2>Alles fertig</h2><p>Dieses Kochbuch läuft verschlüsselt.${navigator.wakeLock ? ' Das Display bleibt beim Kochen über die offizielle Funktion des Browsers an.' : ''}</p></section>`
      : `<section class="tip plainbox"><h2>Fast fertig</h2><p>Diese Seite ist schon verschlüsselt. Lege sie jetzt neu auf den Homescreen:</p><ol class="how"><li>Tippe in Safari auf <b>Teilen</b>.</li><li>Wähle <b>Zum Home-Bildschirm</b>.</li><li>Öffne das neue Symbol und lösche danach das alte.</li><li>Wähle im neuen Symbol unter <b>Mehr > Timer</b> dein Handy noch einmal aus. Die Einstellungen vom alten Symbol gelten dort nicht.</li></ol><p class="hint">Rezepte, Wochenplan und Einkaufsliste sind dieselben.</p></section>`);
    return;
  }
  if (onHome() || inSidebar()) {
    // In der Seitenleiste zeigt der Browser die Adresse von Home Assistant, die Website hat ihren eigenen Port.
    const host = /^[\d.]+$|\.local$|^homeassistant$/.test(location.hostname) ? location.hostname : 'homeassistant.local';
    page(`<section class="tip plainbox"><h2>Weiter in Safari</h2><p>Ein Zertifikat lässt sich auf dem iPhone nur in Safari laden. Öffne dort diese Adresse:</p><p class="address">${esc(inSidebar() ? `http://${host}:8099` : location.origin)}/#https</p><p class="hint">Halte die Adresse gedrückt, um sie zu kopieren.</p></section>`);
    return;
  }
  page('<p class="hint">Einen Moment, das Zertifikat wird vorbereitet.</p>');
  try { await api.setHttps(location.hostname); } catch (err) {
    if ($('#secure')) page(`<section class="tip plainbox"><h2>Das hat nicht geklappt</h2><p>${esc(err.message)}</p></section>`);
    return;
  }
  if (!$('#secure')) return;
  const safe = `https://${location.host}`;
  page(`<section class="tip plainbox"><h2>Auf diesem iPhone einrichten</h2><p>Das geht einmal je Handy und dauert ein paar Minuten.</p>
      <ol class="how"><li><a href="kochbuch.crt">Zertifikat laden</a> und auf <b>Zulassen</b> tippen.</li>
      <li>In den iPhone-Einstellungen oben auf <b>Profil geladen</b> tippen, dann auf <b>Installieren</b>. iOS warnt dabei, dass das Profil nicht überprüft ist. Es kommt von deinem eigenen Kochbuch.</li>
      <li>In den Einstellungen <b>Allgemein > Info > Zertifikatsvertrauenseinstellungen</b> öffnen und <b>Kochbuch Heimnetz</b> einschalten.</li>
      <li>Hierher zurückkommen.</li></ol>
      <p id="trust" role="status"></p><div class="acts"><a class="btn main" id="go" href="${esc(safe)}/#https" hidden>Sicher öffnen</a><button class="btn" id="check">Prüfen</button></div>
      <p class="hint">Das Zertifikat gilt nur für Adressen im Heimnetz. Der Schlüssel dazu bleibt auf eurem Home Assistant.</p></section>`);
  const check = async asked => {
    let ok = true;
    // Der Browser verrät nur, ob die Verbindung klappt. Genau das ist hier die Frage.
    try { await fetch(`${safe}/health`, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout?.(6000) }); } catch { ok = false; }
    if (!$('#trust')) return;
    $('#go').hidden = !ok; $('#check').hidden = ok;
    $('#trust').textContent = ok ? 'Geschafft, dieses Handy vertraut dem Kochbuch.' : asked ? 'Noch nicht. Prüfe, ob der Schalter in Schritt 3 an ist.' : $('#trust').textContent;
  };
  $('#check').onclick = () => check(true);
  securePage.check = check;
  check(false);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && $('#trust')) securePage.check(false); });

let access = null;                   // zuletzt bekannter Stand, damit die Seite sofort vollständig ist
const THEMES = [['', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']];   // beim Start gesetzt in index.html
async function more() {
  mount(`<header class="top slim"><div><div class="bar"><h1>Mehr</h1></div></div></header><main class="page"><nav class="menu"><div id="hiddentabs"></div>
      <a href="#timer">${icon('clock')}<span><b>Timer</b><small>Timer starten, alle laufenden sehen und beenden</small></span></a>
      <a href="#papierkorb">${icon('trash')}<span><b>Papierkorb</b><small>Gelöschte Rezepte zurückholen</small></span></a>
      ${api.https ? `<a href="#https">${icon('lock')}<span><b>Sichere Verbindung</b><small>${location.protocol === 'https:' ? 'HTTPS ist an' : 'HTTPS im Heimnetz einrichten'}</small></span></a>` : ''}</nav>
      <section class="tip plainbox"><h2>Aussehen</h2><div class="chips wrapd">${THEMES.map(([k, name]) => `<button class="chip" data-look="${k}" aria-pressed="${k === (store.get('look') || '')}">${name}</button>`).join('')}</div><p class="hint">Automatisch richtet sich nach deinem Gerät. Die Wahl gilt nur auf diesem Gerät.</p></section>
      <section class="tip plainbox" id="tabset"></section>
      <div id="climate"></div><div id="scale"></div><div id="lists"></div><div id="house"></div></main>`);
  $$('[data-look]').forEach(b => b.onclick = () => {
    const look = b.dataset.look;
    store.set('look', look || null);
    if (look) document.documentElement.dataset.theme = look; else delete document.documentElement.dataset.theme;
    $$('[data-look]').forEach(x => x.setAttribute('aria-pressed', x === b));
  });
  paintTabs(); pickList(); pickClimate(); pickScale();
  if (!api.access) return;
  if (access) paintHouse(access);
  const before = JSON.stringify(access);
  try { access = await api.access(); } catch (err) { toast(err.message); return; }
  if (JSON.stringify(access) !== before) paintHouse(access);
}
function paintTabs(focus) {
  const list = tabOrder(), hint = { '': 'Alle Rezepte und die Suche', pizzen: 'Pizzarezepte und Teigrechner', woche: 'Wochenplan', ki: 'Rezepte nach Wunsch', einkauf: 'Einkaufsliste' };
  $('#hiddentabs').innerHTML = list.filter(t => !t.on).map(({ tab: [h, i, n] }) => `<a href="#${h}">${icon(i)}<span><b>${n}</b><small>${hint[h]}</small></span></a>`).join('');
  $('#tabset').innerHTML = `<h2>Reiter unten</h2><ul class="order">${list.map(({ tab: [, , n], on }, i) => `<li><label><input type="checkbox" data-show="${i}" ${on ? 'checked' : ''}><span class="tickbox"></span><b>${n}</b></label>
      <button class="btn" data-move="${i}" data-by="-1" aria-label="${n} nach vorn" ${i ? '' : 'disabled'}>${icon('up')}</button><button class="btn" data-move="${i}" data-by="1" aria-label="${n} nach hinten" ${i < list.length - 1 ? '' : 'disabled'}>${icon('down')}</button></li>`).join('')}</ul>
    <p class="hint">Oben in der Liste heißt links in der Leiste. Was du ausblendest, findest du ganz oben auf dieser Seite. „Mehr“ bleibt immer da. Das gilt nur auf diesem Gerät.</p>
    ${store.get('tabs') ? '<div class="acts"><button class="btn" id="tabreset">Zurücksetzen</button></div>' : ''}`;
  // Oben kommt beim Ausblenden eine Zeile dazu. Die Liste soll dabei unter dem Finger stehen bleiben.
  const redraw = next => {
    const top = $('#tabset').getBoundingClientRect().top;
    drawTabs(); markTab('mehr', true); paintTabs(next);
    scrollBy({ top: $('#tabset').getBoundingClientRect().top - top, behavior: 'instant' });
  };
  $$('[data-show]').forEach(box => box.onchange = () => {
    list[box.dataset.show].on = box.checked;
    saveTabs(list); redraw(`[data-show="${box.dataset.show}"]`);
  });
  $$('[data-move]').forEach(b => b.onclick = () => {
    const from = +b.dataset.move, to = from + +b.dataset.by;
    [list[from], list[to]] = [list[to], list[from]];
    saveTabs(list); redraw(`[data-move="${to}"][data-by="${b.dataset.by}"]`);
  });
  if ($('#tabreset')) $('#tabreset').onclick = () => { store.set('tabs', null); redraw('[data-show]'); };
  const el = focus && $(focus);
  if (el) (el.disabled ? $(`[data-move="${el.dataset.move}"]:enabled`) : el).focus({ preventScroll: true });
}
function paintHouse(a) {
  if (!$('#house')) return;
  $('#house').innerHTML = `
    <section class="tip plainbox"><h2>Familien-PIN</h2><p>${a.pin ? 'Eingeschaltet. Jedes Gerät fragt auf der Website einmal nach der PIN.' : 'Ausgeschaltet. Jeder in eurem WLAN kann auf der Website Rezepte ansehen, ändern und löschen.'}</p>
      ${a.inside ? `<div class="acts"><button class="btn main" id="pin">${a.pin ? 'PIN ändern' : 'PIN festlegen'}</button>${a.pin ? '<button class="btn bad" id="nopin">Ausschalten</button>' : ''}</div>` : '<p class="hint">Ändern kannst du das in Home Assistant, wenn du das Kochbuch über die Seitenleiste öffnest.</p>'}</section>
    ${api.setCloudflare ? `<section class="tip plainbox"><h2>Rezeptbilder</h2><p>${a.cloudflare ? 'Verbunden mit Cloudflare. In Rezepten ohne Foto steht unten „Bild erzeugen“.' : 'Die KI kann Bilder zu euren Rezepten erzeugen. Bei Cloudflare geht das kostenlos, das Tageskontingent reicht für viele Bilder.'}</p>
      <div class="acts"><button class="btn ${a.cloudflare ? '' : 'main'}" id="cf">${a.cloudflare ? 'Zugang ändern' : 'Kostenlos einrichten'}</button>${a.cloudflare ? '<button class="btn bad" id="nocf">Trennen</button>' : ''}</div></section>` : ''}
    <section class="tip plainbox"><h2>Sicherung</h2><p>Eine Datei mit allen Rezepten, Fotos, Bewertungen und dem Wochenplan. Damit kann das Kochbuch auch umziehen.</p>
      <div class="acts"><a class="btn" href="${api.backup}" download>${icon('save')}Herunterladen</a><label class="btn filebtn">Einspielen<input type="file" id="f-backup" accept=".zip,application/zip" aria-label="Sicherung einspielen"></label></div></section>
    <p class="hint">Version ${esc(a.version)}</p>`;
  if ($('#pin')) $('#pin').onclick = async () => {
    const pin = await sheet(`<h2>Familien-PIN</h2><p>4 bis 8 Ziffern. Alle Geräte müssen sie auf der Website einmal neu eingeben.</p><form id="pform"><label class="f" for="f-pin"><span>Neue PIN</span><input id="f-pin" inputmode="numeric" autocomplete="off" pattern="[0-9]{4,8}" maxlength="8" required></label><div class="row"><button type="button" class="btn" data-close>Abbrechen</button><button class="btn main">Speichern</button></div></form>`, (box, close) => {
      $('form', box).onsubmit = e => { e.preventDefault(); close($('#f-pin').value); };
    });
    if (pin) try { await api.setPin(pin); more(); toast('PIN gespeichert'); } catch (err) { toast(err.message); }
  };
  if ($('#nopin')) $('#nopin').onclick = async () => {
    if (!await ask('PIN ausschalten?', 'Danach kommt wieder jeder in eurem WLAN ohne PIN ins Kochbuch.', 'Ausschalten', 'Behalten', true)) return;
    try { await api.setPin(''); more(); } catch (err) { toast(err.message); }
  };
  if ($('#cf')) $('#cf').onclick = async () => {
    const saved = await sheet(`<h2>Bilder mit Cloudflare</h2><ol class="how"><li><a href="https://dash.cloudflare.com/?to=/:account/ai/workers-ai" target="_blank" rel="noopener">Workers AI bei Cloudflare öffnen</a> und anmelden oder ein kostenloses Konto anlegen.</li><li><b>Use REST API</b> wählen, dann <b>Create a Workers AI API Token</b> und <b>Create API Token</b>.</li><li>Token und Account ID kopieren und hier einfügen.</li></ol>
      <form id="cform"><label class="f" for="f-account"><span>Account ID</span><input id="f-account" autocomplete="off" autocapitalize="off" spellcheck="false" required></label><label class="f" for="f-token"><span>API-Token</span><input id="f-token" type="password" autocomplete="off" required></label><p class="hint" id="cwrong" role="alert"></p><div class="row"><button type="button" class="btn" data-close>Abbrechen</button><button class="btn main">Verbinden</button></div></form>`, (box, close) => {
      $('form', box).onsubmit = async e => {
        e.preventDefault();
        const go = $('.main', box);
        go.disabled = true; $('#cwrong').textContent = 'Der Zugang wird geprüft …';
        try { await api.setCloudflare($('#f-account').value.trim(), $('#f-token').value.trim()); close(true); }
        catch (err) { $('#cwrong').textContent = err.message; go.disabled = false; }
      };
    });
    if (saved) { canDraw = true; more(); toast('Verbunden. Du kannst jetzt Bilder erzeugen.'); }
  };
  if ($('#nocf')) $('#nocf').onclick = async () => {
    if (!await ask('Cloudflare trennen?', 'Der Zugang wird aus dem Kochbuch gelöscht. Vorhandene Bilder bleiben.', 'Trennen', 'Behalten', true)) return;
    try { await api.setCloudflare('', ''); checkDraw(); more(); } catch (err) { toast(err.message); }
  };
  $('#f-backup').onchange = async e => {
    const file = e.target.files[0];
    if (!file || !await ask('Sicherung einspielen?', 'Fehlende Rezepte kommen dazu. Was schon da ist, bleibt unverändert.', 'Einspielen')) { e.target.value = ''; return; }
    toast('Sicherung wird eingespielt …');
    try { const { added } = await api.restoreBackup(file); await refresh(); toast(added === 1 ? '1 Rezept ist dazugekommen' : `${added} Rezepte sind dazugekommen`); } catch (err) { toast(err.message); }
    if ($('#f-backup')) $('#f-backup').value = '';
  };
}

async function bin() {
  mount(`<header class="ehead"><div><button class="round" id="cancel" aria-label="Zurück">${icon('back')}</button><h1>Papierkorb</h1></div></header><main class="edit" id="bin"></main>`);
  $('#cancel').onclick = () => goBack('mehr');
  let gone;
  try { gone = await api.trash(); } catch (err) { toast(err.message); return; }
  if (!$('#bin')) return;
  const left = r => Math.max(1, Math.ceil((r.deleted + 30 * 86400_000 - Date.now()) / 86400_000));
  $('#bin').innerHTML = gone.length ? `<p class="hint" style="margin-top:20px">Nach 30 Tagen werden die Rezepte endgültig gelöscht.</p>${gone.map(r => `<div class="gone"><span class="mini">${picture(r)}</span><span><b>${esc(r.title)}</b><small>noch ${left(r)} ${left(r) === 1 ? 'Tag' : 'Tage'}</small></span><button class="btn" data-back="${r.id}">Zurückholen</button><button class="link" data-purge="${r.id}" aria-label="${esc(r.title)} endgültig löschen">${icon('trash')}</button></div>`).join('')}<button class="btn bad wide" id="empty">Papierkorb leeren</button>`
    : '<div class="empty"><h2>Der Papierkorb ist leer</h2><p>Gelöschte Rezepte kannst du hier 30 Tage lang zurückholen.</p></div>';
  const act = async (f, text) => { try { await f(); if (text) toast(text); } catch (err) { toast(err.message); } bin(); };
  $$('[data-back]').forEach(b => b.onclick = () => act(async () => put(await api.restore(b.dataset.back)), 'Wieder im Kochbuch'));
  $$('[data-purge]').forEach(b => b.onclick = async () => { if (await ask('Endgültig löschen?', 'Das lässt sich nicht rückgängig machen.', 'Löschen', 'Behalten', true)) act(() => api.purge(b.dataset.purge)); });
  if ($('#empty')) $('#empty').onclick = async () => { if (await ask('Papierkorb leeren?', 'Alle Rezepte darin werden endgültig gelöscht. Das lässt sich nicht rückgängig machen.', 'Leeren', 'Behalten', true)) act(() => api.purge()); };
}

function lockScreen() {
  stayAwake(false);
  mount(`<main class="lock"><form id="unlock">${icon('lock')}<h1>Kochbuch</h1><label class="f" for="f-pin"><span>Familien-PIN</span><input id="f-pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8" required></label><p id="wrong" role="alert"></p><button class="btn main wide">Öffnen</button><p class="hint">PIN vergessen? In Home Assistant kannst du sie über die Seitenleiste unter „Mehr“ neu festlegen.</p></form></main>`);
  $('#unlock').onsubmit = async e => {
    e.preventDefault();
    try { await api.unlock($('#f-pin').value); locked = false; await refresh(); reopenCooking(); render(); } catch (err) { $('#wrong').textContent = err.message; $('#f-pin').select(); }
  };
}

app.addEventListener('change', e => {
  const i = e.target.dataset?.tick, m = location.hash.match(/^#(?:r|koch)-(\w+)$/);
  if (i == null || !m) return;
  if (!ticked.has(m[1])) ticked.set(m[1], new Set());
  ticked.get(m[1])[e.target.checked ? 'add' : 'delete'](Number(i));
});

/* ---------- Kochansicht ---------- */
/* Display anlassen. Die Sperre des Browsers gibt es nur über HTTPS. Ohne HTTPS schickt sich das Kochbuch selbst ein
   schwarzes Bild, wie bei einem Videoanruf ohne Ton. Dafür lässt iOS das Display an (auf dem iPhone bestätigt), und
   ohne Tonspur läuft die Musik anderer Apps weiter. Ein Video mit stummer Tonspur hält sie dagegen an. */
let wake = null, awake = false;
// ambient mischt die Töne vom Kochbuch unter laufende Musik, statt sie anzuhalten.
if (navigator.audioSession) navigator.audioSession.type = 'ambient';
async function stayAwake(on) {
  awake = on;
  if (!on) stopCall();
  if (!navigator.wakeLock) { if (on) startCall(); return; }
  try {
    if (on && !wake) {
      const lock = await navigator.wakeLock.request('screen');
      if (!awake || wake) { await lock.release(); return; }
      wake = lock; lock.addEventListener('release', () => { if (wake === lock) wake = null; });
    }
    if (!on && wake) await wake.release();
  } catch { if (awake && !wake) startCall(); }   // zum Beispiel iOS vor 18.4 auf dem Homescreen
}
let call = null;
async function startCall() {
  if (call && !/failed|closed|disconnected/.test(call.near.connectionState)) {
    if (call.video.paused) call.video.play()?.catch(() => { /* der nächste Fingertipp startet es */ });
    return;
  }
  stopCall();
  if (!window.RTCPeerConnection || !HTMLCanvasElement.prototype.captureStream) return;
  const near = new RTCPeerConnection(), far = new RTCPeerConnection(), video = document.createElement('video'), canvas = document.createElement('canvas');
  const mine = call = { near, far, video };
  canvas.width = canvas.height = 16;
  const pen = canvas.getContext('2d');
  // Ohne neue Bilder gilt der Anruf als stehengeblieben, deshalb wechselt das Schwarz unmerklich.
  const draw = () => { mine.odd = !mine.odd; pen.fillStyle = mine.odd ? '#000' : '#010101'; pen.fillRect(0, 0, 16, 16); };
  draw(); mine.timer = setInterval(draw, 500);
  Object.assign(video, { className: 'clip call', muted: true, playsInline: true, disableRemotePlayback: true, tabIndex: -1 });
  video.setAttribute('aria-hidden', 'true');
  document.body.append(video);
  near.onicecandidate = e => far.addIceCandidate(e.candidate || undefined).catch(() => {});
  far.onicecandidate = e => near.addIceCandidate(e.candidate || undefined).catch(() => {});
  far.ontrack = e => { video.srcObject = new MediaStream([e.track]); video.play()?.catch(() => { /* der nächste Fingertipp startet es */ }); };
  try {
    mine.stream = canvas.captureStream(2);
    near.addTrack(mine.stream.getVideoTracks()[0], mine.stream);
    await near.setLocalDescription(await near.createOffer());
    await far.setRemoteDescription(near.localDescription);
    await far.setLocalDescription(await far.createAnswer());
    await near.setRemoteDescription(far.localDescription);
  } catch { if (call === mine) stopCall(); }
}
function stopCall() {
  if (!call) return;
  const { near, far, video, timer, stream } = call;
  call = null;
  clearInterval(timer);
  stream?.getTracks().forEach(t => t.stop());
  near.close(); far.close();
  video.srcObject = null; video.remove();
}
document.addEventListener('click', () => { if (call) startCall(); }, true);

/* Angefangenes Kochen. Je Rezept merkt sich das Gerät Schritt und Portionen, vier Tage lang, denn ein Teig geht
   gern über Nacht. open heißt: Die Kochansicht stand noch offen, als die App verschwand. */
const COOKING = 'kochbuch-kochen';
const cooking = () => Object.fromEntries(Object.entries(store.get(COOKING) || {}).filter(([, c]) => c.at > Date.now() - 4 * 86400_000 && c.count));
const keepCooking = all => store.set(COOKING, Object.keys(all).length ? all : null);
function setCooking(id, entry) {
  const all = cooking();
  if (entry) all[id] = entry; else delete all[id];
  keepCooking(all);
}
for (const [id, c] of Object.entries(cooking())) if (c.servings) servings.set(id, c.servings);
// Beim Verlassen der Kochansicht. Wer nur kurz hineingeschaut hat, findet danach keinen Hinweis.
function closeCooking() {
  const all = cooking();
  if (Object.values(all).some(c => c.open || !c.n)) keepCooking(Object.fromEntries(Object.entries(all).filter(([, c]) => c.n).map(([id, c]) => [id, { ...c, open: false }])));
}
// Nach einem Neustart der App geht es dort weiter, wo die Kochansicht offen war.
function reopenCooking() {
  if (location.hash.length > 1) return;
  const [id] = Object.entries(cooking()).filter(([id, c]) => c.open && c.at > Date.now() - 12 * 3600_000 && find(id) && cookingStep(find(id))).sort((a, b) => b[1].at - a[1].at)[0] || [];
  if (id) history.replaceState({ d: 0 }, '', `#koch-${id}`);
}
function cookingStep(r) {
  const c = cooking()[r.id], count = stepsOf(r).length;
  if (!c?.n || c.count !== count) return null;   // nach dem Bearbeiten passt die Stelle nicht mehr
  return { step: Math.min(count, c.n + (parseIngredients(r.ingredients).length ? 0 : 1)), count };
}
function cookingRows() {
  return Object.entries(cooking()).sort((a, b) => b[1].at - a[1].at).map(([id]) => {
    const r = find(id), s = r && cookingStep(r);
    return s ? `<div class="resume"><a href="#koch-${id}"><span><b>${esc(r.title)}</b><small>Weiter bei Schritt ${s.step} von ${s.count}</small></span></a><button class="round" data-stopcook="${id}" aria-label="${esc(r.title)} nicht weiterkochen">${icon('x')}</button></div>` : '';
  }).join('');
}
function wireCooking() {
  $$('[data-stopcook]').forEach(b => b.onclick = () => {
    const id = b.dataset.stopcook, old = cooking()[id];
    setCooking(id, null); b.closest('.resume').remove();
    toast('Kochen beendet', 'Rückgängig', () => { setCooking(id, old); repaint(); });
  });
}

function cook(r) {
  const items = parseIngredients(r.ingredients), factor = factorOf(r), steps = stepsOf(r), needs = neededIn(steps, items);
  const pages = steps.length + (items.length ? 1 : 0), off = items.length ? 1 : 0;
  mount(`<div class="cook">
    <header><button class="round" id="quit" aria-label="Kochansicht schließen">${icon('x')}</button><p>${esc(r.title)}</p><span style="width:46px"></span></header>
    <div class="prog" aria-hidden="true">${'<i></i>'.repeat(pages)}</div>
    <div class="slides" tabindex="0" aria-label="Schritte">
      ${items.length ? `<section><div><h2>Bereitlegen für ${servings.get(r.id) || r.servings} ${esc(r.unit)}</h2><ul class="ing">${ingredientList(r, items, factor)}</ul>${weighButton(items, factor, -1)}</div></section>` : ''}
      ${steps.map((s, i) => {
        const need = needs[i];
        return `<section><div><h2>Schritt ${i + 1} von ${steps.length}</h2><p class="say${s.length > 130 ? ' long' : ''}">${withTimers(s, `Schritt ${i + 1}`, r.title)}</p>${need.missing ? `<p class="missing"><b>${esc([amount(need.missing, factor), need.missing.name].filter(Boolean).join(' '))} dazugeben.</b> Das fehlt im Rezepttext.</p>` : ''}${need.length ? `<ul class="need" aria-label="Zutaten für diesen Schritt">${need.map(n => `<li><b>${esc(amount(n, factor))}</b> ${esc(n.name)}</li>`).join('')}</ul>${weighButton(need, factor, i)}` : ''}</div></section>`;
      }).join('')}
    </div>
    <footer><button class="btn" id="prev">Zurück</button><button class="btn main" id="next"></button></footer></div>`);
  const box = $('.slides'), bars = $$('.prog i');
  let at = Math.min(cookingStep(r) ? cooking()[r.id].n : 0, pages - 1);
  const paint = () => {
    bars.forEach((b, i) => b.classList.toggle('on', i <= at));
    $('#prev').disabled = at === 0;
    $('#next').textContent = at === pages - 1 ? 'Fertig' : at === 0 && off ? 'Los geht’s' : 'Weiter';
    setCooking(r.id, { n: at, count: steps.length, at: Date.now(), servings: servings.get(r.id), open: true });
  };
  const to = (n, smooth = true) => { at = Math.min(pages - 1, Math.max(0, n)); paint(); box.scrollTo({ left: at * box.clientWidth, behavior: smooth && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'instant' }); };
  let settle;
  box.onscroll = () => { clearTimeout(settle); settle = setTimeout(() => { if (!box.isConnected) return; const n = Math.round(box.scrollLeft / box.clientWidth); if (n !== at) { at = n; paint(); } }, 90); };
  $$('[data-weigh]').forEach(b => b.onclick = () => weigh(r, items, b.dataset.weigh < 0 ? items : needs[b.dataset.weigh], factor));
  const leave = () => goBack(`r-${r.id}`);
  $('#quit').onclick = leave;
  $('#prev').onclick = () => to(at - 1);
  $('#next').onclick = () => { if (at === pages - 1) { setCooking(r.id, null); leave(); toast('Guten Appetit!', 'Bewerten', () => rate(find(r.id) || r)); } else to(at + 1); };
  box.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); to(at + d); } };
  to(at, false);
  box.focus({ preventScroll: true });
  stayAwake(true);
}

/* ---------- Timer ---------- */
let timers = store.get('kochbuch-timer') || [];
let audio;
app.addEventListener('click', e => {
  const b = e.target.closest('[data-timer]');
  if (b) startTimer(Number(b.dataset.timer), b.dataset.label, b.dataset.dish);
});
function startTimer(seconds, label, dish) {
  // Der Ton muss beim Antippen freigeschaltet werden, sonst bleibt er auf dem Handy stumm.
  try { audio ||= new AudioContext(); audio.resume(); } catch { /* dann ohne Ton */ }
  const timer = { id: Date.now(), end: Date.now() + seconds * 1000, label, dish };
  timers.push(timer);
  tick();
  if (store.get('handy')) tellPhone(timer); else offerPhone();
}
/* Der Server meldet sich über die App von Home Assistant, auch wenn das Handy gesperrt ist. */
async function tellPhone(timer) {
  const phone = store.get('handy');
  if (!phone?.id || timer.push || !api.timerStart) return;
  const seconds = Math.ceil((timer.end - Date.now()) / 1000);
  if (seconds < 1) return;
  timer.push = 'neu';
  try {
    const how = alertOf(phone);
    timer.push = await api.timerStart({ seconds, phone: phone.id, ...how, label: [timer.dish, timer.label].filter(Boolean).join(', ') });
    timer.island = how.island && how.live;
    if (!timers.includes(timer)) api.timerStop(timer.push).catch(() => {});   // inzwischen beendet
    else { tick(); if ($('#running')) loadTimers(); }   // zeigt gleich, welches Handy klingelt
  } catch { timer.push = ''; toast('Der Timer läuft hier, aber dein Handy kann sich gerade nicht melden.'); }
}
function endTimer(id) {
  const t = timers.find(x => x.id === id);
  timers = timers.filter(x => x !== t);
  if (t?.push && t.push !== 'neu' && t.end > Date.now() - 180_000) api.timerStop(t.push).catch(() => toast('Dein Handy meldet sich vielleicht trotzdem noch.'));
  tick();
}
async function offerPhone() {
  if (!api.phones || store.get('handy-gefragt')) return;
  try { if (!(await api.phones()).length) return; } catch { return; }
  store.set('handy-gefragt', true);
  toast('Soll dein Handy klingeln, auch wenn es gesperrt ist?', 'Einrichten', phoneSetup);
}
function beep() {
  navigator.vibrate?.([300, 150, 300]);
  if (!audio) return;
  for (const t of [0, .25, .5]) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880; o.connect(g).connect(audio.destination);
    g.gain.setValueAtTime(.35, audio.currentTime + t); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + t + .2);
    o.start(audio.currentTime + t); o.stop(audio.currentTime + t + .22);
  }
}
const nameOf = t => [t.label, t.dish].filter(Boolean).join(', ');
function tick() {
  // Hat die Island geklingelt, geht der Timer auch hier von selbst weg. Sonst wartet er auf „Beenden“, höchstens eine Stunde.
  timers = timers.filter(t => t.end > Date.now() - (t.island ? 15_000 : 3600_000));
  store.set('kochbuch-timer', timers.length ? timers : null);
  const box = $('#timers');
  const shown = $$('.timer', box).map(n => Number(n.dataset.id));
  if (shown.join() !== timers.map(t => t.id).join()) {
    box.innerHTML = timers.map(t => `<div class="timer" data-id="${t.id}">${icon('clock')}<b></b><a href="#timer" aria-label="${esc(nameOf(t))}, alle Timer ansehen">${esc(nameOf(t))}</a><i class="plus"></i><button>Beenden</button></div>`).join('');
    $$('.timer', box).forEach((n, i) => { const { id } = timers[i]; $('button', n).onclick = () => endTimer(id); });
  }
  let ringing = false;
  // Außerhalb vom Kochen zeigt die Leiste nur den nächsten Timer und wie viele noch laufen.
  const going = timers.filter(t => t.end > Date.now()), next = going.reduce((a, t) => (!a || t.end < a.end ? t : a), null);
  timers.forEach((t, i) => {
    const left = Math.max(0, Math.ceil((t.end - Date.now()) / 1000)), node = box.children[i];
    $('b', node).textContent = left ? countdown(left) : 'Fertig';
    node.classList.toggle('done', !left);
    node.classList.toggle('next', t === next);
    $('.plus', node).textContent = t === next && going.length > 1 ? `+${going.length - 1}` : '';
    if (!left && !t.heard && Date.now() - t.end < 60_000) ringing = true;
  });
  if (ringing && Date.now() - (tick.last || 0) > 1900) { tick.last = Date.now(); beep(); }
  if ($('#running')) paintRunning();
}
const countdown = left => {
  const h = Math.floor(left / 3600), m = Math.floor(left / 60) % 60, s = String(left % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};
setInterval(tick, 500);

/* Wer auf die klingelnde Island tippt oder das Kochbuch öffnet, hat den Timer gehört. Die Island öffnet das Kochbuch
   in der App von Home Assistant, dort ist oft kein Handy gewählt. Dann entscheidet der Server. */
function hushPhone() {
  if (document.visibilityState !== 'visible' || !api.phoneQuiet) return;
  const phone = store.get('handy')?.id;
  if (!phone && !(inSidebar() && /Home ?Assistant/i.test(navigator.userAgent))) return;
  timers.forEach(t => { if (t.push && t.push !== 'neu' && t.end <= Date.now()) t.heard = true; });
  api.phoneQuiet(phone || '').catch(() => {});
}
document.addEventListener('visibilitychange', hushPhone);
hushPhone();

/* Alle laufenden Timer: die von diesem Gerät und die, die der Server für ein Handy der Familie stellt. */
let remote = [], remoteAt = 0;       // zuletzt bekannter Stand vom Server
async function loadTimers() {
  if (!api.timers) return;
  remoteAt = Date.now();
  const asked = timers.map(t => t.push);
  let found;
  try { found = await api.timers(); } catch { return; }
  remote = found.map(t => ({ ...t, end: Date.now() + t.left * 1000 }));   // die Uhren müssen nicht gleich gehen
  // Hat jemand einen Timer auf einem anderen Gerät beendet, hört er hier auch auf.
  timers = timers.filter(t => !t.push || !asked.includes(t.push) || t.push === 'neu' || t.end < Date.now() + 5000 || remote.some(r => r.id === t.push));
  if ($('#running')) paintRunning();
}
function activeTimers() {
  const mine = timers.map(t => ({ key: `t${t.id}`, end: t.end, title: [t.dish, t.label].filter(Boolean).join(', '), phone: remote.find(r => r.id === t.push)?.phone, stop: () => endTimer(t.id) }));
  const others = remote.filter(r => r.end > Date.now() && !timers.some(t => t.push === r.id)).map(r => ({
    key: `s${r.id}`, end: r.end, title: r.title === 'Timer fertig' ? r.label : `${r.title}: ${r.label}`, phone: r.phone,
    stop: async () => {
      try { await api.timerStop(r.id); remote = remote.filter(x => x.id !== r.id); paintRunning(); } catch (err) { toast(err.message); }
    } }));
  return [...mine, ...others].sort((a, b) => a.end - b.end);
}
function paintRunning() {
  const box = $('#running'), all = activeTimers(), key = JSON.stringify(all.map(t => [t.key, t.title, t.phone, new Date(t.end).getMinutes()]));
  if (!box) return;
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    const name = id => phones?.find(p => p.id === id)?.name;
    box.innerHTML = all.length ? all.map(t => `<div class="run"><b></b><span><strong>${esc(t.title)}</strong><small>${clock(t.end)}${t.phone ? ` auf ${esc(name(t.phone) || 'dem Handy')}` : ', nur auf diesem Gerät'}</small></span><button class="btn" aria-label="${esc(t.title)} beenden">Beenden</button></div>`).join('')
      : '<div class="empty"><h2>Gerade läuft kein Timer</h2><p>Starte oben einen, tippe in einem Rezept auf eine Zeit oder lass dich im Pizzateig-Rechner erinnern.</p></div>';
    $$('.run button', box).forEach((b, i) => b.onclick = () => { b.disabled = true; all[i].stop(); });
  }
  $$('.run', box).forEach((n, i) => { const left = Math.max(0, Math.ceil((all[i].end - Date.now()) / 1000)); $('b', n).textContent = left ? countdown(left) : 'Fertig'; n.classList.toggle('over0', !left); });
  if (Date.now() - remoteAt > 10_000 && document.visibilityState === 'visible') loadTimers();
}
const QUICK = [1, 3, 5, 8, 10, 15, 20, 30];   // Minuten, ein Tipp startet sofort
function timerPage() {
  mount(`<header class="ehead"><div><button class="round" id="cancel" aria-label="Zurück">${icon('back')}</button><h1>Timer</h1></div></header><main class="edit">
    <form class="newtimer" id="newtimer" novalidate><h2>Neuer Timer</h2>
      <label class="f" for="t-name"><span>Wofür (optional)</span><input id="t-name" autocomplete="off" maxlength="60" enterkeyhint="done" placeholder="z. B. Nudeln"></label>
      <div class="quick" role="group" aria-label="Sofort starten">${QUICK.map(m => `<button type="button" class="chip" data-minutes="${m}">${m} Min.</button>`).join('')}</div>
      <div class="own"><label class="f" for="t-hours"><span>Std.</span><input id="t-hours" inputmode="numeric" autocomplete="off" maxlength="3" placeholder="0"></label><label class="f" for="t-minutes"><span>Min.</span><input id="t-minutes" inputmode="numeric" autocomplete="off" maxlength="4" placeholder="0"></label><button class="btn main">Starten</button></div>
    </form>
    <div id="running"></div><div id="phones"></div></main>`);
  pickPhone();
  $('#cancel').onclick = () => goBack('mehr');
  const begin = minutes => {
    const h = Math.floor(minutes / 60), m = minutes % 60;
    startTimer(minutes * 60, $('#t-name').value.trim() || `Timer ${[h && `${h} Std.`, m && `${m} Min.`].filter(Boolean).join(' ')}`);
    document.activeElement?.blur();
    $('#newtimer').reset();
  };
  $$('[data-minutes]').forEach(b => b.onclick = () => begin(Number(b.dataset.minutes)));
  $('#newtimer').onsubmit = e => {
    e.preventDefault();
    const [hours, minutes] = ['#t-hours', '#t-minutes'].map(q => { const v = $(q).value.trim(); return /^\d*$/.test(v) ? Number(v) : NaN; });
    const all = hours * 60 + minutes;
    if (!(all > 0)) { toast('Trag Stunden oder Minuten als ganze Zahl ein.'); return; }
    if (all > 7 * 1440) { toast('Ein Timer läuft höchstens sieben Tage.'); return; }
    begin(all);
  };
  paintRunning(); loadTimers();
}

/* ---------- Hinzufügen: Foto, Link, Text ---------- */
let running = null;
function add() {
  running?.abort();
  mount(`
    <header class="ehead"><div><button class="round" id="cancel" aria-label="Schließen">${icon('x')}</button><h1>Rezept hinzufügen</h1></div></header>
    <main class="edit" id="ways">
      <label class="photo snap">${icon('camera')}<b>Foto auswerten</b><small>Ein fertiges Gericht, eine Kochbuchseite, Omas Zettel oder ein Screenshot. Bis zu 4 Bilder für ein Rezept.</small><input type="file" id="f-snap" accept="image/*" multiple aria-label="Fotos auswerten"></label>
      <div class="error" id="noai" hidden><p><b>Fotos und freier Text brauchen einen KI-Dienst.</b> Richte ihn in Home Assistant unter Einstellungen &gt; Geräte &amp; Dienste ein, zum Beispiel Google Gemini oder OpenAI. Links von vielen Rezeptseiten gehen auch ohne.</p></div>
      <form id="paste"><label class="f" for="f-paste"><span>Link oder Rezepttext</span><textarea id="f-paste" rows="3" placeholder="https://… oder kopierter Text"></textarea></label><button class="btn main wide">Übernehmen</button></form>
      <button class="btn wide" id="typed">${icon('pen')}Selbst eintippen</button>
      <a class="btn wide" href="#pizza">${icon('pizza')}Pizzateig berechnen</a>
    </main>`);
  $('#cancel').onclick = () => goBack('');
  $('#typed').onclick = () => replace('neu');
  api.canRead().then(ok => { if ($('#noai')) $('#noai').hidden = ok; }).catch(() => {});
  $('#f-snap').onchange = e => {
    const files = [...e.target.files];
    if (files.length > 4) toast('Ich nehme die ersten 4 Bilder.');
    if (files.length) work(files.slice(0, 4), '');
  };
  $('#paste').onsubmit = e => {
    e.preventDefault();
    const text = $('#f-paste').value.trim();
    if (text) work([], text); else { toast('Füge zuerst einen Link oder Text ein.'); $('#f-paste').focus(); }
  };
}

async function mayReplaceDraft() {
  const old = store.get('kochbuch-entwurf-neu');
  return !(old && (old.title || old.ingredients || old.steps))
    || ask('Angefangenes Rezept ersetzen?', `Du hast noch einen Entwurf${old.title ? ` „${old.title}“` : ''}, der nicht gespeichert ist.`, 'Ersetzen');
}

async function work(files, text) {
  const control = running = new AbortController();
  if (!await mayReplaceDraft()) { add(); return; }
  const shown = files.length ? URL.createObjectURL(files[0]) : '';
  $('#ways').innerHTML = `<div class="wait" role="status">${shown ? `<div class="scan"><img src="${shown}" alt=""></div>` : ''}<h2>${files.length ? 'Ich schaue mir das Foto an' : 'Ich lese das Rezept'}</h2><p>Das dauert meist unter einer Minute. Lass das Kochbuch so lange offen.</p><button class="btn" id="stop">Abbrechen</button></div>`;
  $('#stop').onclick = () => { control.abort(); add(); if (text) $('#f-paste').value = text; };
  try {
    const images = [];
    for (const file of files) images.push(await shrink(file));
    const recipe = await api.read({ images, text }, control.signal);
    if (control.signal.aborted || !recipe) return;
    store.set('kochbuch-entwurf-neu', { ...EMPTY, ...recipe, imported: files.length ? 'foto' : 'text' });
    replace('neu');
  } catch (err) {
    if (control.signal.aborted) return;
    add();
    if (text) $('#f-paste').value = text;
    $('#ways').insertAdjacentHTML('afterbegin', `<div class="error" role="alert" style="margin:18px 0 0"><p>${esc(err.message)}</p></div>`);
  } finally { if (shown) URL.revokeObjectURL(shown); }
}

/* ---------- KI-Koch: Rezept nach Wunsch oder Vorräten ---------- */
const WISHES = {
  lust: { name: 'Lust auf …', label: 'Was möchtet ihr essen?', line: 'Gewünscht', ph: 'Zum Beispiel: etwas Cremiges mit Nudeln, aber ohne Fleisch' },
  da: { name: 'Zu Hause ist …', label: 'Was habt ihr zu Hause?', line: 'Vorhanden', ph: 'Zum Beispiel: Zucchini, Feta, 4 Eier, Kartoffeln' },
};
const WISH_OPTIONS = ['Bis 30 Minuten', 'Vegetarisch', 'Kindertauglich', 'Wenig Abwasch'];
const idea = { mode: 'lust', lust: '', da: '', options: [], servings: 4, tweak: '', recipe: null, seen: [], ...store.get('kochbuch-idee') };
let noService = false;               // zuletzt bekannt: kein KI-Dienst eingerichtet
let thinking = null;                 // läuft weiter, wenn man den Reiter wechselt
let ideaError = '';
const keepIdea = () => store.set('kochbuch-idee', idea);

// Was der KI-Dienst zu lesen bekommt. Anweisungen und Vorräte ergänzt der Server.
function wishText(change) {
  const { recipe: r, mode } = idea;
  return [`${WISHES[mode].line}: ${idea[mode].trim()}`,
    idea.options.length ? `Vorgaben: ${idea.options.join(', ')}` : '',
    `Portionen: ${idea.servings}`,
    r && change ? `Bisheriges Rezept: ${r.title}\n${r.ingredients}\n${r.steps}\nÄnderungswunsch: ${change}` : '',
    !change && idea.seen.length ? `Nicht noch einmal: ${idea.seen.join(', ')}` : ''].filter(Boolean).join('\n');
}

async function think(change = '') {
  if (thinking) return;
  const control = thinking = new AbortController();
  const wish = wishText(change);
  ideaError = '';
  ideas(); scrollTo(0, 0);
  try {
    const recipe = await api.suggest(wish, control.signal);
    if (control.signal.aborted || !recipe) return;
    idea.recipe = { ...EMPTY, ...recipe }; idea.tweak = '';
    idea.seen = [...new Set([...idea.seen, recipe.title])].slice(-8);
    keepIdea();
  } catch (err) {
    if (control.signal.aborted) return;
    ideaError = err.message;
  } finally { if (thinking === control) thinking = null; }
  if (location.hash === '#ki') { ideas(); scrollTo(0, 0); }
  else if (ideaError) toast(ideaError);
  else toast(`Die KI schlägt vor: ${idea.recipe.title}`, 'Ansehen', () => go('ki'));
}

function ideas() {
  const r = idea.recipe, alert = ideaError ? `<div class="error" role="alert"><p>${esc(ideaError)}</p></div>` : '';
  const frame = html => { mount(`<header class="top slim"><div><div class="bar"><h1>KI-Koch</h1></div></div></header><main class="page idea">${html}</main>`); };
  if (thinking) {
    frame(`<div class="wait" role="status"><div class="stir">${icon('spark')}</div><h2>Ich denke mir etwas aus</h2><p>Das dauert meist unter einer Minute. Du kannst solange weiterblättern.</p><button class="btn" id="stop">Abbrechen</button></div>`);
    $('#stop').onclick = () => { thinking?.abort(); thinking = null; ideas(); };
    return;
  }
  if (r) { proposal(r, alert, frame); return; }
  const kind = WISHES[idea.mode];
  frame(`${alert}<div class="error" id="noai" ${noService ? '' : 'hidden'}><p><b>Dafür braucht Home Assistant einen KI-Dienst.</b> Richte ihn unter Einstellungen &gt; Geräte &amp; Dienste ein, zum Beispiel Anthropic, Google Gemini oder OpenAI.</p></div>
    <form id="wish"><div class="chips wrapd" role="group" aria-label="Womit soll es losgehen?">${Object.entries(WISHES).map(([k, w]) => `<button type="button" class="chip" data-mode="${k}" aria-pressed="${k === idea.mode}">${w.name}</button>`).join('')}</div>
      <label class="f" for="f-wish"><span>${kind.label}</span><textarea id="f-wish" rows="4" maxlength="1500" placeholder="${kind.ph}">${esc(idea[idea.mode])}</textarea></label>
      <fieldset><legend>Vorgaben</legend><div class="chips wrapd">${WISH_OPTIONS.map(o => `<button type="button" class="chip" data-option="${o}" aria-pressed="${idea.options.includes(o)}">${o}</button>`).join('')}</div></fieldset>
      <fieldset><legend>Für wie viele?</legend>${stepper}</fieldset>
      <button class="btn main wide">${icon('spark')}Rezept vorschlagen</button></form>
    <a class="btn wide" href="#zettel">${icon('camera')}Einkaufszettel auswerten</a>
    <p class="hint">Deine Eingabe und eure Vorräte gehen an den KI-Dienst, der in Home Assistant eingerichtet ist. Eure Rezepte bleiben hier.</p>`);
  api.canCook().then(ok => { noService = !ok; if (location.hash === '#ki' && $('#noai')) $('#noai').hidden = ok; }).catch(() => {});
  const count = () => { $('#p-count').textContent = idea.servings === 1 ? '1 Portion' : `${idea.servings} Portionen`; $('#p-less').disabled = idea.servings <= 1; $('#p-more').disabled = idea.servings >= 20; };
  const step = d => { idea.servings = Math.min(20, Math.max(1, idea.servings + d)); keepIdea(); count(); };
  count();
  $('#p-less').onclick = () => step(-1);
  $('#p-more').onclick = () => step(1);
  $('#f-wish').oninput = e => { idea[idea.mode] = e.target.value; idea.seen = []; keepIdea(); };
  $$('[data-mode]').forEach(b => b.onclick = () => { idea.mode = b.dataset.mode; idea.seen = []; ideaError = ''; keepIdea(); ideas(); });
  $$('[data-option]').forEach(b => b.onclick = () => {
    const on = !idea.options.includes(b.dataset.option);
    idea.options = WISH_OPTIONS.filter(o => o === b.dataset.option ? on : idea.options.includes(o));
    b.setAttribute('aria-pressed', on); keepIdea();
  });
  $('#wish').onsubmit = e => {
    e.preventDefault();
    if (idea[idea.mode].trim()) think(); else { toast(idea.mode === 'da' ? 'Schreib zuerst auf, was da ist.' : 'Schreib zuerst auf, worauf ihr Lust habt.'); $('#f-wish').focus(); }
  };
}

function proposal(r, alert, frame) {
  const facts = [['Vorbereiten', r.prep && minutes(r.prep)], ['Kochen oder Backen', r.cook && minutes(r.cook)], ['Aufwand', r.difficulty]].filter(f => f[1]);
  frame(`${alert}<article><h2 class="dish">${esc(r.title)}</h2>${r.intro ? `<p class="lead">${esc(r.intro)}</p>` : ''}
      ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
      <div class="acts"><button class="btn main" id="keep">${icon('book')}Ins Kochbuch</button><button class="btn" id="other">${icon('dice')}Anderer Vorschlag</button></div>
      <h3>Zutaten für ${esc(r.servings)} ${esc(r.unit)}</h3><ul class="ing">${parseIngredients(r.ingredients).map(it => it.head ? `<li><h3>${esc(it.head)}</h3></li>` : `<li><label><b>${esc(amount(it, 1))}</b><span>${esc(it.name)}</span></label></li>`).join('')}</ul>
      <h3>Zubereitung</h3><ol class="steps">${stepsOf(r).map(s => `<li><div>${esc(s)}</div></li>`).join('')}</ol>
      ${r.notes ? `<div class="tip">${esc(r.notes)}</div>` : ''}
      <form id="tweak"><label class="f" for="f-tweak"><span>Etwas ändern?</span><textarea id="f-tweak" rows="2" maxlength="500" placeholder="Zum Beispiel: ohne Sahne, dafür schärfer">${esc(idea.tweak)}</textarea></label><button class="btn wide">Rezept anpassen</button></form>
      <button class="btn wide" id="fresh">${icon('pen')}Neuer Wunsch</button>
      <p class="hint">Mengen und Zeiten stammen von der KI. Bei Allergien prüfe die Zutaten bitte selbst.</p></article>`);
  const forget = () => { idea.recipe = null; idea.seen = []; idea.tweak = ''; ideaError = ''; keepIdea(); };
  $('#keep').onclick = async () => {
    $('#keep').disabled = true;
    try {
      const done = await api.save(r);
      put(done); forget(); go(`r-${done.id}`);
      toast('Im Kochbuch gespeichert');
    } catch (err) { if ($('#keep')) $('#keep').disabled = false; toast(err.message); }
  };
  $('#other').onclick = () => think();
  $('#fresh').onclick = () => { forget(); ideas(); scrollTo(0, 0); };
  $('#f-tweak').oninput = e => { idea.tweak = e.target.value; keepIdea(); };
  $('#tweak').onsubmit = e => {
    e.preventDefault();
    const change = $('#f-tweak').value.trim();
    if (change) think(change); else { toast('Schreib zuerst auf, was anders sein soll.'); $('#f-tweak').focus(); }
  };
}

/* ---------- Pizzateig-Rechner ---------- */
// Alle Anteile in Prozent der Mehlmenge (Bäckerprozent).
const NEAPEL = { weight: 250, water: 63, salt: 2.8, oil: 0 };
// Frischhefe-Richtwerte für eine Küche mit 20 bis 22 °C oder einen Kühlschrank mit 4 bis 6 °C.
const RISE = {
  24: { name: '1 Tag kühl', yeast: .25, cold: '24 Stunden' },
  48: { name: '2 Tage kühl', yeast: .15, cold: '48 Stunden' },
};
const COLD = [[24, .25], [48, .15], [72, .1]], ROOM = [[2, 3], [4, 1.1], [8, .45], [24, .07], [48, .033]];   // [Stunden, Prozent]
// wet: Wasser je Teil Mehl im Sauerteig. Mehl und Wasser daraus zählen zum Teig dazu.
const LEAVEN = {
  fresh: { name: 'Frische Hefe', part: 'Frischhefe', item: 'frische Hefe' },
  dry: { name: 'Trockenhefe', part: 'Trockenhefe', item: 'Trockenhefe' },
  sour: { name: 'Sauerteig, weich', part: 'Sauerteig', item: 'aktiver Weizensauerteig (Mehl und Wasser 1:1)', wet: 1 },
  madre: { name: 'Lievito Madre, fest', part: 'Lievito Madre', item: 'aktive Lievito Madre (2 Teile Mehl, 1 Teil Wasser)', wet: .5 },
};
const SOUR = 20;   // Prozent der gesamten Mehlmenge, bei mehr als 8 Stunden in der Küche weniger

// Wie viel Hefe es bei anderer Küchentemperatur braucht, als Zweierpotenz gegenüber 22 °C:
// bei 17 °C doppelt so viel, bei 25 °C die Hälfte, bei 30 °C ein Sechstel.
const WARMTH = [[17, 1], [22, 0], [25, -1], [30, -2.585]];
function warmth(t) {
  const i = t < 22 ? 0 : t < 25 ? 1 : 2;
  const [[a, x], [b, y]] = WARMTH.slice(i, i + 2);
  return x + (y - x) * (t - a) / (b - a);
}
/* Gehen nach Uhrzeit: p.start und p.end stehen als Ortszeit (JJJJ-MM-TTThh:mm). Zwischen den Richtwerten
   oben wird doppelt logarithmisch gerechnet, weil Hefe bei doppelter Zeit um einen festen Anteil sinkt. */
const HOUR = 3600_000;
/* Teigführung. Autolyse: Mehl und Wasser ruhen vor dem Kneten ohne Hefe und Salz.
   Biga: fester Vorteig aus einem Teil des Mehls (p.biga in Prozent), 45 % Wasser und der ganzen Hefe. */
const METHOD = { direct: 'Direkt', auto: 'Autolyse', biga: 'Biga' };
const BIGA_WATER = 45;
const isBiga = p => p.method === 'biga';
// Frischhefe in Prozent vom Mehl in der Biga: Richtwert 1 % für 16 Stunden bei 17 °C.
const bigaYeast = (p, hours) => 2 ** (warmth(p.temp) - warmth(17)) * (16 / hours) ** 1.2;
const BIGA_RISE = {
  24: { biga: 16, first: '1 Stunde', second: '4 Stunden', long: '5 Stunden' },
  48: { biga: 16, cold: '24 Stunden', long: '24 Stunden' },
};
const kneadTime = p => (10 + p.phases.reduce((a, b) => a + b)) * 60_000;
const between = (points, x) => {
  let i = points.findIndex(([a]) => x <= a);
  i = Math.min(points.length - 1, Math.max(1, i < 0 ? points.length : i));
  const [[a, y], [b, z]] = [points[i - 1], points[i]];
  return y * (x / a) ** (Math.log(z / y) / Math.log(b / a));
};
const localTime = t => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const lasting = h => h >= 2 ? `${Math.round(h)} Stunden` : `${Math.round(h * 12) * 5} Minuten`;
const asleep = t => { const h = new Date(t).getHours(); return h >= 23 || h < 6; };
const lastSteps = (end, cold) => [...(cold ? [[end - 3 * HOUR, 'Teig aus dem Kühlschrank nehmen']] : []),
  [end - 30 * 60_000, 'Pizzaofen aufheizen'], [end, 'Teig ist fertig, belegen und backen']];
/* Mit Biga: Reife 12 bis 24 Stunden, 1 Stunde Ruhe nach dem Kneten, dann 3 bis 6 Stunden in der Küche
   oder 5 bis 48 Stunden im Kühlschrank. Gesucht ist die Aufteilung nahe an 16 Stunden ohne Arbeit in der Nacht. */
function scheduledBiga(p) {
  const start = +new Date(p.start), end = +new Date(p.end), work = kneadTime(p), rest = (end - start - work) / HOUR - 1;
  let best = null;
  for (let biga = 12; biga <= 24; biga += .25) for (const cold of [false, true]) {
    const last = rest - biga - (cold ? 3 : 0);
    if (last < (cold ? 5 : 3) || last > (cold ? 48 : 6)) continue;
    const knead = start + biga * HOUR, shape = knead + work + HOUR;
    const cost = 100 * (asleep(knead) + asleep(shape)) + Math.abs(biga - 16) + (cold ? 4 : Math.abs(last - 4));
    if (!best || cost < best.cost) best = { cost, biga, cold, last, knead, shape };
  }
  const problem = !(end > start) ? 'Der Teig muss nach dem Start fertig werden.'
    : !best && rest < 15 ? `Das ist zu knapp. Mit Biga braucht der Teig ab dem Start mindestens ${minutes(Math.ceil((16 * HOUR + work) / 300_000) * 5)}`
    : !best ? 'Mehr als rund 3 Tage hält ein Teig mit Biga nicht gut durch. Starte später.' : '';
  const { biga, cold, last, knead, shape } = best || { biga: 16, last: 4, knead: start, shape: start };
  const steps = [[start, 'Biga ansetzen'], [knead, 'Biga mit den übrigen Zutaten verkneten'],
    [shape, `Kugeln formen${cold ? ' und in den Kühlschrank stellen' : ''}`], ...lastSteps(end, cold)].sort((a, b) => a[0] - b[0]);
  return { problem, steps, night: steps.some(([t]) => asleep(t)), biga, cold: cold ? lasting(last) : '', first: '1 Stunde', second: lasting(last), long: lasting(last + 1) };
}
function scheduled(p) {
  if (isBiga(p)) return scheduledBiga(p);
  const sour = Boolean(LEAVEN[p.leaven].wet), start = +new Date(p.start), end = +new Date(p.end), soak = p.method === 'auto' ? p.auto * 60_000 : 0;
  const kneaded = start + soak + kneadTime(p), least = sour ? 8 : 1.5, wanted = (end - kneaded) / HOUR;
  const problem = !(end > start) ? 'Der Teig muss nach dem Start fertig werden.'
    : wanted < least ? `Das ist zu knapp. ${sour ? 'Mit Sauerteig braucht der Teig' : 'Der Teig braucht'} ab dem Start mindestens ${minutes(Math.ceil((least * HOUR + kneaded - start) / 300_000) * 5)}`
    : wanted > 100 ? 'Mehr als 4 Tage hält der Teig nicht gut durch. Starte später.' : '';
  const h = Math.min(100, Math.max(least, wanted || least)), before = sour ? 4 : 1, fridge = h - before - 3;
  const cold = fridge >= 10, round = 'Kugeln formen';
  let shape = cold ? kneaded + before * HOUR : end - Math.max(.5, Math.min(6, h * .4)) * HOUR;
  if (!cold && asleep(shape)) {   // lieber morgens früh oder abends vor dem Schlafen
    const morning = new Date(shape), evening = new Date(shape);
    if (morning.getHours() >= 23) morning.setDate(morning.getDate() + 1); else evening.setDate(evening.getDate() - 1);
    morning.setHours(6, 30); evening.setHours(22, 45);
    if (+morning <= end - 1.5 * HOUR) shape = +morning; else if (+evening >= kneaded + HOUR / 2) shape = +evening;
  }
  const steps = [...(soak ? [[start, 'Mehl und Wasser für die Autolyse mischen'], [start + soak + 300_000, `${sour ? 'Sauerteig' : 'Hefe'} und Salz zugeben und kneten`]] : [[start, 'Teig mischen und kneten']]), [shape, cold ? `${round} und in den Kühlschrank stellen` : round],
    ...lastSteps(end, cold)].sort((a, b) => a[0] - b[0]);
  return { problem, steps, night: steps.some(([t]) => asleep(t)), cold: cold ? lasting(fridge) : '', first: lasting((shape - kneaded) / HOUR), second: lasting((end - shape) / HOUR),
    long: lasting(h), yeast: between(cold ? COLD : ROOM, cold ? fridge : h), sour: Math.round(cold ? (fridge > 60 ? 15 : SOUR) : SOUR * (8 / h) ** .8) };
}
/* Drei frei gewählte Zeiten: Ruhen nach dem Kneten, Kühlschrank, draußen vor dem Backen. Für die Hefe zählt
   der Kühlschrank als kürzere Zeit in der Küche. Wie kurz, folgt aus den Richtwerten: 1 Stunde Ruhe, 24 Stunden kalt
   und 3 Stunden draußen brauchen 0,25 %, so viel wie rund 11 Stunden in der Küche. */
const inHours = h => `${h.toLocaleString('de-DE')} ${h === 1 ? 'Stunde' : 'Stunden'}`;
const forTimer = h => h % 1 ? span(h * 60) : inHours(h);   // Timer im Rezept verstehen nur ganze Zahlen
const KITCHEN = ROOM.map(([h, y]) => [y, h]).reverse();
const CHILL = COLD.map(([h, y]) => [h, between(KITCHEN, y) - 4]);
function threeTimes(p) {
  const { rest, fridge, out } = p, warm = rest + out, like = warm + (fridge && between(CHILL, fridge)), slow = warm + fridge * .04;
  const total = rest + fridge + out;
  return { times: true, warm, total, long: total ? `${inHours(total)} (${[rest && `${inHours(rest)} Ruhe`, fridge && `${inHours(fridge)} Kühlschrank`, out && `${inHours(out)} vor dem Backen draußen`].filter(Boolean).join(', ')})` : inHours(0),
    yeast: like ? between(ROOM, like) * 2 ** ((warmth(p.temp) - warmth(21)) * warm / like) : MAX_YEAST * 2,
    sour: Math.round(Math.min(30, Math.max(5, SOUR * (8 / Math.max(1, slow)) ** .8))) };
}
const riseOf = p => p.rise === 'plan' ? scheduled(p) : p.rise === 'hours' ? { ...threeTimes(p), biga: 16 } : isBiga(p) ? BIGA_RISE[p.rise] : { ...RISE[p.rise], sour: SOUR, long: `${p.rise} Stunden` };
function clock(t, full) {
  const d = new Date(t), time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), days = Math.round((new Date(t).setHours(12, 0, 0, 0) - new Date().setHours(12, 0, 0, 0)) / 86400_000);
  const day = d.toLocaleDateString('de-DE', full ? { weekday: 'short', day: 'numeric', month: 'numeric' } : { weekday: 'long' });
  return `${full ? day : days === 0 ? 'Heute' : days === 1 ? 'Morgen' : day}, ${time}`;
}
const MAX_YEAST = 4;   // Prozent Frischhefe, mehr bringt nur Hefegeschmack
// Empfohlener Anteil in Prozent vom Mehl, auf zwei Stellen gerundet, wie er auch angezeigt wird.
function advised(p) {
  const rise = riseOf(p);
  if (LEAVEN[p.leaven].wet) return { share: rise.sour };
  const fresh = isBiga(p) ? bigaYeast(p, rise.biga) * p.biga / 100 : rise.yeast * (rise.cold || rise.times ? 1 : 2 ** (warmth(p.temp) - warmth(21)));
  return { share: Math.max(.01, Math.round(Math.min(MAX_YEAST, fresh) * (p.leaven === 'dry' ? 1 / 3 : 1) * 100) / 100), capped: fresh > MAX_YEAST };
}
const percent = n => `${n.toLocaleString('de-DE', { maximumFractionDigits: 2 })} %`;

function doughFor(p) {
  const total = p.count * p.weight, { wet } = LEAVEN[p.leaven];
  const share = p.own ?? advised(p).share;
  const all = total / (1 + (p.water + p.salt + p.oil + (wet ? 0 : share)) / 100), lift = all * share / 100;
  const inFlour = wet ? lift / (1 + wet) : 0;
  const first = isBiga(p) ? all * p.biga / 100 : 0;
  return { total, first, firstWater: first * BIGA_WATER / 100, flour: all - inFlour, water: all * p.water / 100 - inFlour * (wet || 0), salt: all * p.salt / 100, oil: all * p.oil / 100, lift };
}
const grams = n => (n >= 20 ? Math.round(n) : n >= 1 ? Math.round(n * 10) / 10 : Math.max(.01, Math.round(n * 100) / 100)).toLocaleString('de-DE', { useGrouping: false });

// Backen im Pizzaofen, die letzten beiden Schritte. Je Pizza rechnen wir 2 Minuten.
const BAKE = ['Den Pizzaofen aufheizen, bis der Stein 400 bis 450 °C heiß ist. Die Kugeln von der Mitte nach außen flach drücken, den Rand dick lassen und belegen.', '90 Sekunden backen und die Pizza dabei alle 20 bis 30 Sekunden drehen, bis der Rand braune Flecken hat.'];

// p.phases wechselt ab: kneten, Pause, kneten … in Minuten.
const span = n => n === 1 ? '1 Minute' : `${n} Minuten`;
const pauses = p => p.phases.reduce((sum, n, i) => sum + (i % 2 ? n : 0), 0);
function kneading(p, extra) {
  return p.phases.map((n, i) => {
    if (i % 2) return `Abgedeckt ${span(n)} ruhen lassen.`;
    const last = i === p.phases.length - 1;
    return `${i ? 'Noch einmal' : `Salz${extra} zugeben und`} ${span(n)} kneten${last ? ', bis der Teig glatt und elastisch ist. Er ist fertig, wenn du ein kleines Stück dünn ausziehen kannst, ohne dass es gleich reißt.' : i ? '.' : '. Der Teig darf noch rau sein.'}`;
  });
}

// Ein Schritt reicht bis zur nächsten Wartezeit. So blättert man beim Kochen nur, wenn wirklich etwas Neues kommt.
const WAITS = /^(Abgedeckt|Vor dem Backen|Den Sauerteig auffrischen) /;
const inStages = lines => lines.reduce((all, line, i) => { if (!i || WAITS.test(lines[i - 1])) all.push(line); else all[all.length - 1] += ` ${line}`; return all; }, []);

function pizzaRecipe(p) {
  const d = doughFor(p), rise = riseOf(p), leaven = LEAVEN[p.leaven], sour = Boolean(leaven.wet);
  const later = p.method === 'auto' ? Math.round(d.water / 10) : 0;   // Wasser, das vor der Autolyse beiseitesteht
  const shape = `Den Teig in ${p.count} ${p.count === 1 ? 'Kugel' : 'Kugeln'} zu je ${p.weight} g teilen und straff rund formen.`;
  return {
    ...EMPTY, title: 'Neapolitanischer Pizzateig' + (sour ? ' mit Sauerteig' : isBiga(p) ? ' mit Biga' : ''), categories: ['Grundrezept'], tags: ['Pizza'],
    servings: p.count, unit: 'Pizzen', prep: (isBiga(p) ? 25 : 15) + p.phases.reduce((a, b) => a + b) - pauses(p), cook: 2 * p.count, difficulty: 'einfach',
    ingredients: [`${grams(d.flour)} g Pizzamehl (Tipo 00)`, `${grams(d.water - later)} ml Wasser`, later ? `${later} ml Wasser (zum Anrühren)` : '', `${grams(d.salt)} g Salz`,
      `${grams(d.lift)} g ${leaven.item}`, d.oil ? `${grams(d.oil)} g Olivenöl` : ''].filter(Boolean).join('\n'),
    steps: inStages([...(sour ? ['Den Sauerteig auffrischen und warten, bis er sich verdoppelt hat. Das dauert bei Raumtemperatur meist 4 bis 6 Stunden.'] : []),
      ...(isBiga(p) ? [`Für die Biga ${grams(d.lift)} g ${leaven.part} in ${grams(d.firstWater)} ml Wasser auflösen und mit ${grams(d.first)} g Mehl nur kurz vermischen, bis grobe Streusel entstehen. Nicht kneten.`,
        `Abgedeckt ${lasting(rise.biga)} bei etwa ${p.temp} °C reifen lassen. Die Biga ist fertig, wenn sie deutlich aufgegangen ist und angenehm säuerlich riecht.`,
        `Die Biga in kleine Stücke zupfen. ${p.biga < 100 ? 'Das übrige Mehl zugeben und die' : 'Die'} übrigen ${grams(d.water - d.firstWater)} ml Wasser nach und nach untermischen.`]
      : p.method === 'auto' ? ['Das Wasser zum Anrühren abmessen und beiseitestellen.',
        'Das Mehl mit dem übrigen Wasser grob vermischen, bis kein trockenes Mehl mehr zu sehen ist.',
        `Abgedeckt ${span(p.auto)} ruhen lassen (Autolyse).`,
        `${sour ? 'Den Sauerteig' : 'Die Hefe'} mit dem beiseitegestellten Wasser anrühren und in den Teig einarbeiten.`]
      : sour ? ['Den Sauerteig im Wasser verrühren und mit dem Mehl grob vermischen.'] : ['Die Hefe im Wasser auflösen und mit dem Mehl grob verrühren.']),
      ...kneading(p, d.oil ? ' und Olivenöl' : ''),
      ...(rise.cold ? [sour ? 'Abgedeckt 4 Stunden bei Raumtemperatur gehen lassen, bis der Teig deutlich gewachsen ist. In der ersten Stunde zweimal dehnen und falten.' : 'Abgedeckt 1 Stunde bei Raumtemperatur ruhen lassen.', shape, `Abgedeckt ${rise.cold} in den Kühlschrank stellen.`, 'Vor dem Backen 3 Stunden bei Raumtemperatur warm werden lassen.']
        : rise.times ? [p.rest && `Abgedeckt ${forTimer(p.rest)} bei Raumtemperatur ruhen lassen.${sour && p.rest >= 2 ? ' In der ersten Stunde zweimal dehnen und falten.' : ''}`, shape,
          p.fridge && `Abgedeckt ${forTimer(p.fridge)} in den Kühlschrank stellen.`,
          p.out && (p.fridge ? `Vor dem Backen ${forTimer(p.out)} bei Raumtemperatur warm werden lassen.` : `Abgedeckt weitere ${forTimer(p.out)} gehen lassen.`)].filter(Boolean)
        : [`Abgedeckt ${rise.first} bei Raumtemperatur gehen lassen.`, shape, `Abgedeckt weitere ${rise.second} gehen lassen.`]),
      ...BAKE]).join('\n'),
    notes: `Berechnet mit ${p.water} % Wasser, ${showNumber(p.salt, 'g')} % Salz, ${percent(p.own ?? advised(p).share)} ${leaven.part} und einer Gehzeit von ${rise.cold || rise.long}${rise.cold ? ' im Kühlschrank' : ''}. ${isBiga(p) ? `In der Biga stecken ${p.biga} % vom Mehl. Die Mengen in den Schritten gelten für ${p.count} ${p.count === 1 ? 'Pizza' : 'Pizzen'}. ` : ''}${sour ? 'Jeder Sauerteig ist anders stark. Richte dich nach dem Teig, nicht nach der Uhr.' : `Die Hefemenge ist ein Richtwert${rise.cold && !isBiga(p) ? '' : ` für ${p.temp} °C${isBiga(p) ? '' : ' in der Küche'}`}.`}${rise.steps ? `\n\nZeitplan:\n${rise.steps.map(([t, what]) => `${clock(t, true)}: ${what}`).join('\n')}` : ''}`,
  };
}

// Eine gehaltene Taste für alle: Das iPhone meldet das Loslassen nicht immer, deshalb beendet
// jede andere Berührung das Weiterzählen.
let holding = null;
const release = () => { clearTimeout(holding); holding = null; };
['pointerdown', 'pointerup', 'pointercancel', 'touchend', 'touchcancel', 'focusin', 'scroll', 'blur'].forEach(type => addEventListener(type, release, { capture: true, passive: true }));

// Die gemessene Küchentemperatur gilt, solange niemand sie von Hand ändert (p.hand).
function measured(p) {
  const value = sensor()?.value;
  if (value != null && !p.hand) p.temp = Math.min(32, Math.max(16, Math.round(value)));
}
// Zuletzt eingestellter Teig, auch aus älteren Ständen.
function savedDough() {
  const base = { count: 4, rise: 24, rest: 1, fridge: 24, out: 3, leaven: 'fresh', temp: 21, own: null, method: 'direct', auto: 20, biga: 50, phases: [5, 15, 8], ...NEAPEL };
  const saved = store.get('kochbuch-pizza');
  if ([2, 4, 8].includes(saved?.rise)) Object.assign(saved, { hours: saved.rise, rise: 'hours' });   // bis 0.23.0 feste Stunden
  if (saved?.hours != null) {   // 0.24.0: eine Zahl für die ganze Zeit in der Küche
    const h = saved.hours, out = h <= 2 ? Math.min(.5, h) : Math.max(1, Math.min(6, Math.round(h * .4)));
    if (saved.rise === 'hours') Object.assign(saved, { rest: h - out, fridge: 0, out });
    saved.hours = undefined;
  }
  if (saved?.rise === 72) Object.assign(saved, { rise: 48, own: null });
  const p = saved && (RISE[saved.rise] || ['plan', 'hours'].includes(saved.rise)) ? { ...base, ...saved, leaven: LEAVEN[saved.leaven] ? saved.leaven : saved.dry ? 'dry' : 'fresh' } : base;
  if (p.style && p.style !== 'neapel') Object.assign(p, NEAPEL, { own: null });   // bis 0.22.0 gab es andere Pizzaarten
  p.style = undefined;
  measured(p);
  if (saved?.rounds) {   // Stand 0.11.0: gleiche Zeit für alle Runden
    p.phases = Array.from({ length: saved.rounds * 2 - 1 }, (_, i) => i % 2 ? saved.rest : saved.knead);
    p.rounds = undefined;
  }
  return p;
}

/* Hydration und Führung eines Teigrezepts, aus Zutaten und Text gelesen. Sauerteig zählt mit Mehl und Wasser
   (fest: 2 zu 1, sonst 1 zu 1). Lässt sich nichts ausrechnen, bleibt die Hydration weg. */
function doughLine(r) {
  let flour = 0, water = 0;
  const text = plain([r.title, r.ingredients, r.steps, r.notes].join(' ')), sour = /sauerteig|lievito|madre/.test(plain(r.ingredients));
  for (const { a, unit, name } of parseIngredients(r.ingredients)) {
    const n = a * { kg: 1000, l: 1000, liter: 1000, dl: 100, cl: 10, g: 1, gramm: 1, ml: 1 }[String(unit).toLowerCase()], what = plain(name);
    if (!(n > 0)) continue;
    if (/sauerteig|lievito|madre/.test(what)) { const wet = /madre|lievito|2 teile mehl/.test(what) ? 1 / 3 : 1 / 2; water += n * wet; flour += n * (1 - wet); }
    else if (/mehl|tipo|semola/.test(what)) flour += n;
    else if (/wasser/.test(what)) water += n;
  }
  const share = Math.round(water / flour * 100), way = /\bbiga\b/.test(text) ? 'Biga' : /poolish/.test(text) ? 'Poolish' : /autolyse/.test(text) ? 'Autolyse' : 'Direkt';
  return [share >= 40 && share <= 120 ? `${share} % Hydration` : '', way + (sour ? ' mit Sauerteig' : '')].filter(Boolean).join(', ');
}

/* Die Pizza-Seite: Teig, laufender Zeitplan und alle Rezepte rund um Pizza. */
function pizzaPage() {
  const p = savedDough(), d = doughFor(p), known = Boolean(store.get('kochbuch-pizza'));
  const live = store.get('kochbuch-pizza-erinnerung'), planned = live?.last > Date.now() ? JSON.parse(live.key) : null;   // nur ein Teig, der wirklich läuft
  const soon = planned?.find(([t]) => t > Date.now());
  const about = recipes.filter(r => plain([r.title, ...r.categories, ...r.tags].join(' ')).includes('pizza'));
  const isDough = r => r.categories.includes('Grundrezept') || /teig/.test(plain(r.title));
  const group = (name, list, line) => list.length ? `<h2 class="share">${name}</h2><div class="grid even">${cards(list, line)}</div>` : '';
  const what = [`${p.count} × ${p.weight} g`, `${percent(p.water)} Hydration`, METHOD[p.method]].join(', ');
  mount(`<header class="top slim"><div><div class="bar"><h1>Pizza</h1></div></div></header><main class="page">${cookingRows()}
    <section class="tip plainbox"><h2>${known ? 'Dein Teig' : 'Pizzateig'}</h2><p>${esc(what)}</p>
      <dl class="facts">${[['Mehl', d.flour, 'g'], ['Wasser', d.water, 'ml'], ['Salz', d.salt, 'g'], [LEAVEN[p.leaven].part, d.lift, 'g'], ...(d.oil ? [['Olivenöl', d.oil, 'g']] : [])].map(([n, v, u]) => `<div><dt>${n}</dt><dd>${grams(v)} ${u}</dd></div>`).join('')}</dl>
      <a class="btn main wide" href="#pizza">${icon('pizza')}Teig berechnen</a></section>
    ${api.oven ? `<nav class="menu"><a href="#ofen">${icon('flame')}<span><b>Pizzaofen</b><small>Temperatur live, Timer ab Wunschtemperatur</small></span></a></nav>` : ''}
    ${planned ? `<details class="extra" id="ablauf"><summary><span><b>${esc(soon[1])}</b><small>Nächster Schritt: ${clock(soon[0])}</small></span></summary><ol class="times">${planned.map(([t, step]) => `<li class="${t < Date.now() ? 'past' : ''}"><time>${clock(t)}</time><span>${esc(step)}</span></li>`).join('')}</ol><button type="button" class="btn wide" id="stopplan">Ablauf beenden</button></details>` : ''}
    ${group('Pizzarezepte', about.filter(r => !isDough(r)))}${group('Teige', about.filter(isDough), doughLine)}
    ${about.length ? '' : '<h2 class="share">Pizzarezepte</h2>'}<p class="hint" id="pizzahint">Hier erscheint jedes Rezept mit „Pizza“ im Namen, in den Kategorien oder den Stichworten.</p>
    <a class="btn wide" href="#plus">${icon('plus')}Rezept hinzufügen</a></main>`);
  wireCooking();
  if (planned) $('#stopplan').onclick = async () => {
    if (!await ask('Ablauf beenden?', 'Der Ablauf verschwindet, und dein Handy erinnert dich nicht mehr an die übrigen Schritte. Die Teigmengen bleiben.', 'Beenden')) return;
    $('#stopplan').disabled = true;
    try {
      for (const id of live.ids) await api.timerStop(id);
      store.set('kochbuch-pizza-erinnerung', null);
      toast('Ablauf beendet');
      if (location.hash === '#pizzen') repaint();
    } catch (err) { toast(err.message); if ($('#stopplan')) $('#stopplan').disabled = false; }
  };
}

function pizza() {
  const p = savedDough();
  const freshPlan = () => {
    const begin = new Date(Math.ceil(Date.now() / 900_000) * 900_000);
    if (begin.getHours() >= 21) begin.setDate(begin.getDate() + 1);
    if (begin.getHours() >= 21 || begin.getHours() < 7) begin.setHours(10, 0);   // spät am Abend fängt kaum jemand an
    const evening = new Date(begin);
    evening.setDate(evening.getDate() + 1); evening.setHours(18, 0);
    Object.assign(p, { start: localTime(begin), end: localTime(evening) });
  };
  if (p.rise === 'plan' && !(+new Date(p.end) > Date.now() - 6 * HOUR)) freshPlan();
  const chips = (key, list) => `<div class="chips wrapd">${list.map(([v, n]) => `<button type="button" class="chip" data-set="${key}" data-v="${v}">${esc(n)}</button>`).join('')}</div>`;
  const num = (id, label, min, max, step) => `<div class="f num"><label for="p-${id}">${label}</label><div><button type="button" data-nudge="${id}" data-dir="-1" aria-label="Weniger">${icon('minus')}</button><input id="p-${id}" inputmode="decimal" autocomplete="off" data-min="${min}" data-max="${max}" data-step="${step}"><button type="button" data-nudge="${id}" data-dir="1" aria-label="Mehr">${icon('plus')}</button></div></div>`;
  mount(`
    <header class="ehead"><div><button class="round" id="cancel" aria-label="Schließen">${icon('x')}</button><h1>Pizzateig-Rechner</h1></div></header>
    <main class="edit pizza">
      <section class="dough" aria-live="polite"><dl id="dough"></dl><p id="small"></p></section>
      <p id="split" hidden></p><p id="tiny" hidden></p>
      <fieldset><legend>Wie viele Pizzen?</legend><div class="serv"><button type="button" id="less" aria-label="Weniger">${icon('minus')}</button><output id="count"></output><button type="button" id="more" aria-label="Mehr">${icon('plus')}</button></div></fieldset>
      <fieldset><legend>Wie willst du den Teig führen?</legend>${chips('method', Object.entries(METHOD))}<span class="hint" id="methodinfo"></span></fieldset>
      <div id="autobox">${num('auto', 'Dauer der Autolyse', 10, 60, 5)}</div>
      <div id="bigabox">${num('biga', 'Mehl in der Biga', 30, 100, 5)}</div>
      <fieldset><legend>Wie lange darf der Teig gehen?</legend>${chips('rise', [['hours', 'Stunden wählen'], ...Object.entries(RISE).map(([k, v]) => [k, v.name]), ['plan', 'Nach Uhrzeit']])}
        <div id="hourbox">${num('rest', 'Ruhen nach dem Kneten', 0, 48, .5)}${num('fridge', 'Im Kühlschrank', 0, 48, 1)}${num('out', 'Vor dem Backen draußen', 0, 48, .5)}<p id="sum" aria-live="polite"></p></div>
        <div class="when" id="when" hidden><label class="f" for="f-start"><span>Teig ansetzen</span><input type="datetime-local" id="f-start"></label><label class="f" for="f-end"><span>Teig soll fertig sein</span><input type="datetime-local" id="f-end"></label></div>
        <span class="hint" id="riseinfo"></span>
        <div id="plan" hidden><ol class="times" id="times"></ol><button type="button" class="btn wide" id="remind" hidden></button></div></fieldset>
      <fieldset><legend>Womit soll er gehen?</legend>${chips('leaven', Object.entries(LEAVEN).map(([k, v]) => [k, v.name]))}</fieldset>
      <div id="warm">${num('temp', '<span id="tempname"></span>', 16, 32, 1)}<p class="hint" id="tempinfo"></p><button type="button" class="link" id="follow" hidden>Messwert übernehmen</button></div>
      ${num('weight', 'Teig pro Stück', 100, 1500, 5)}
      <h2 class="share">Prozent vom Mehl</h2>
      ${num('own', '<span id="ownname"></span>', 0, 0, 0)}<p class="hint" id="owninfo"></p><button type="button" class="link" id="advise">Empfehlung übernehmen</button>
      ${num('water', 'Wasser (Hydration)', 50, 90, 1)}
      ${num('salt', 'Salz', 0, 5, .1)}
      ${num('oil', 'Olivenöl', 0, 10, .5)}
      <details class="extra" id="extra"><summary><span><b>Erweitert</b><small id="phases"></small></span></summary>
        <div id="phasebox"></div>
        <div class="acts"><button type="button" class="btn" id="addround">${icon('plus')}Runde</button><button type="button" class="btn" id="cutround">${icon('minus')}Letzte Runde</button></div></details>
      <button class="btn main wide" id="keep">Als Rezept speichern</button>
      <button class="btn wide" id="back0">Zurücksetzen</button>
    </main>`);
  const show = { weight: n => `${n} g`, temp: n => `${n} °C`, rest: inHours, fridge: inHours, out: inHours, auto: n => `${n} Min.` };
  const phase = k => /^ph\d$/.test(k) ? Number(k[2]) : -1;
  const value = k => (phase(k) >= 0 ? p.phases[phase(k)] : k === 'own' ? p.own ?? advised(p).share : p[k]);
  const limits = k => { const box = $(`#p-${k}`).dataset; return k !== 'own' ? [Number(box.min), Number(box.max), Number(box.step)]
    : LEAVEN[p.leaven].wet ? [5, 50, 1] : [.01, 5, null]; };
  const change = (k, n) => {
    const [min, max] = limits(k);
    n = Math.round(Math.min(max, Math.max(min, n)) * 100) / 100;
    if (phase(k) >= 0) p.phases[phase(k)] = Math.round(n);
    else if (k === 'own') p.own = n === advised(p).share ? null : n; else p[k] = n;
    if (['rest', 'fridge', 'out'].includes(k)) p[k] = Math.round(n / limits(k)[2]) * limits(k)[2];
    if (k === 'temp') p.hand = true;
    if (['temp', 'biga', 'rest', 'fridge', 'out'].includes(k)) p.own = null;   // die Empfehlung gilt neu
    paint();
  };
  const timesHint = rise => {
    const sour = Boolean(LEAVEN[p.leaven].wet);
    return !rise.total ? 'Ohne Gehzeit wird der Boden flach und fest. Schon 2 Stunden machen ihn deutlich luftiger.'
      : sour && rise.warm < 6 ? 'Sauerteig arbeitet im Kühlschrank kaum. Plane zusammen mindestens 6 Stunden draußen ein. Das Auffrischen vorher kommt noch dazu.'
      : p.fridge && p.out < 1 ? 'Kalter Teig lässt sich schlecht ausziehen. Lass ihn vor dem Backen mindestens 1 Stunde draußen.'
      : !p.fridge && rise.warm < 2 ? 'Das ist sehr kurz. Der Teig bleibt eher flach und schmeckt stärker nach Hefe.'
      : rise.warm >= (sour ? 17 : 24) ? 'So lange ohne Kühlschrank reagiert der Teig stark auf Wärme. Miss die Temperatur, und schau zwischendurch nach ihm.'
      : sour ? 'Das Auffrischen vom Sauerteig kommt vorher noch dazu.' : isBiga(p) ? 'Die Hefe steckt in der Biga und richtet sich nach deren Reife, nicht nach diesen Zeiten.' : 'Die Hefe passt sich an alle drei Zeiten an.';
  };
  const nudge = (k, dir) => {
    const now = value(k), step = limits(k)[2] ?? (now < 1 || (now === 1 && dir < 0) ? .01 : .1), at = now / step;
    change(k, (dir > 0 ? Math.floor(at + 1e-6) + 1 : Math.ceil(at - 1e-6) - 1) * step);
  };
  const paint = () => {
    const d = doughFor(p), sour = Boolean(LEAVEN[p.leaven].wet);
    $('#dough').innerHTML = [['Mehl', d.flour, 'g'], ['Wasser', d.water, 'ml'], ['Salz', d.salt, 'g'], [LEAVEN[p.leaven].part, d.lift, 'g'], ...(d.oil ? [['Olivenöl', d.oil, 'g']] : [])]
      .map(([n, v, u]) => `<div><dt>${n}</dt><dd>${grams(v)} ${u}</dd></div>`).join('');
    const biga = isBiga(p);
    $('#split').hidden = !biga;
    if (biga) $('#split').innerHTML = `<b>Biga:</b> ${grams(d.first)} g Mehl, ${grams(d.firstWater)} ml Wasser, ${grams(d.lift)} g ${LEAVEN[p.leaven].part}<br><b>Später dazu:</b> ${d.flour - d.first > .5 ? `${grams(d.flour - d.first)} g Mehl, ` : ''}${grams(d.water - d.firstWater)} ml Wasser, ${grams(d.salt)} g Salz${d.oil ? `, ${grams(d.oil)} g Olivenöl` : ''}`;
    $('#methodinfo').textContent = { direct: 'Alle Zutaten kommen auf einmal zusammen.', auto: 'Mehl und Wasser ruhen zuerst ohne Hefe und Salz. Der Teig wird dehnbarer und braucht oft weniger Kneten.',
      biga: 'Ein fester Vorteig reift über Nacht. Das gibt mehr Aroma und einen luftigen Rand. Nimm kräftiges Pizzamehl mit etwa 13 % Eiweiß.' }[p.method];
    $('#autobox').hidden = p.method !== 'auto'; $('#bigabox').hidden = !biga;
    const s = sensor(), off = s?.value != null && (s.value < 15.5 || s.value >= 32.5);
    $('#follow').hidden = s?.value == null || !p.hand;
    $('#tempinfo').innerHTML = s ? s.value == null ? `${esc(s.name)} liefert gerade keinen Wert.`
      : `${p.hand ? 'Selbst eingestellt. Gemessen' : 'Gemessen'}: ${celsius(s.value)} (${esc(s.name)}).${off ? ' Der Rechner kennt nur 16 bis 32 °C.' : ''}`
      : climate?.sensors.length ? '<a href="#mehr">Unter Mehr</a> kannst du dafür einen Sensor wählen.' : '';
    $('#tempname').textContent = biga ? 'Temperatur, wo die Biga reift' : 'Temperatur in der Küche';
    $('[data-set=rise][data-v="24"]').textContent = biga ? '1 Tag' : RISE[24].name;
    $$('[data-set=leaven]').forEach(b => { b.disabled = biga && Boolean(LEAVEN[b.dataset.v].wet); });
    $('#small').textContent = `Zusammen ${Math.round(d.total)} g Teig.`;
    $('#tiny').hidden = d.lift >= 1;
    $('#tiny').textContent = `So wenig Hefe wiegt kaum eine Küchenwaage. ${biga ? `Löse 1 g in 40 ml Wasser auf und nimm davon ${Math.max(1, Math.round(d.lift * 40))} ml. Zieh diese Menge vom Wasser für die Biga ab.`
      : `Löse 1 g in 100 ml vom Wasser auf und nimm davon ${Math.max(1, Math.round(d.lift * 100))} ml. Den Rest wegschütten und das Wasser wieder auffüllen.`}`;
    $('#count').textContent = p.count; $('#less').disabled = p.count <= 1;
    $$('[data-set]').forEach(b => b.setAttribute('aria-pressed', String(p[b.dataset.set]) === b.dataset.v));
    const rise = riseOf(p), timed = p.rise === 'plan';
    $('#hourbox').hidden = p.rise !== 'hours';
    if (rise.times) $('#sum').innerHTML = `<b>Zusammen ${inHours(rise.total)}</b>${biga ? '<br>Dazu kommen vorher 16 Stunden für die Biga.' : ''}`;
    $('#when').hidden = !timed; $('#plan').hidden = !timed || Boolean(rise.problem);
    $('#keep').disabled = Boolean(rise.problem);
    $('#riseinfo').classList.toggle('bad', Boolean(rise.problem));
    if (timed) {
      if (document.activeElement !== $('#f-start')) $('#f-start').value = p.start;
      if (document.activeElement !== $('#f-end')) $('#f-end').value = p.end;
      $('#times').innerHTML = rise.steps.map(([t, what]) => `<li class="${t < Date.now() ? 'past' : ''}"><time>${clock(t)}</time><span>${esc(what)}</span></li>`).join('');
      paintRemind(rise);
    }
    $('#riseinfo').textContent = rise.problem || (timed ? `${biga ? `Die Biga reift ${lasting(rise.biga)}. ` : ''}${rise.cold ? `Der Teig geht ${rise.cold} im Kühlschrank.` : `Der Teig geht ${rise.long} bei Raumtemperatur.`}${rise.night ? ' Ein Schritt liegt in der Nacht. Verschiebe Start oder Ende, wenn dir das nicht passt.' : ''}${sour ? ' Das Auffrischen vom Sauerteig kommt vorher noch dazu.' : ''}`
      : ''); if (!timed) $('#riseinfo').textContent = rise.times ? timesHint(rise) : biga ? `Die Biga reift 16 Stunden, am besten bei 16 bis 18 °C. Danach geht der Teig noch ${rise.cold ? `${rise.cold} im Kühlschrank` : `${rise.long} bei Raumtemperatur`}.` : sour ? 'Das Auffrischen vom Sauerteig kommt vorher noch dazu.' : 'Je länger, desto weniger Hefe und desto mehr Geschmack.';
    const cold = Boolean(rise.cold);
    $('#warm').hidden = !biga && (cold || sour);
    const tip = advised(p);
    $('#ownname').textContent = LEAVEN[p.leaven].part;
    $('#owninfo').textContent = `Unsere Empfehlung: ${percent(tip.share)}${!biga && (cold || sour) ? '' : ` bei ${p.temp} °C`}.${biga ? ` Das sind ${percent(tip.share * 100 / p.biga)} vom Mehl in der Biga.` : ''} ${tip.capped ? 'Mehr Hefe bringt hier nichts mehr. Gib dem Teig lieber mehr Zeit oder einen wärmeren Platz.' : 'Ging der Teig zu langsam, nimm etwas mehr. War er zu schnell reif, nimm weniger.'}`;
    $('#advise').hidden = p.own == null;
    $('#phases').textContent = p.phases.map((n, i) => `${n} Min. ${i % 2 ? 'Pause' : 'kneten'}`).join(', ');
    $('#addround').disabled = p.phases.length >= 7;
    $('#cutround').disabled = p.phases.length <= 1;
    p.phases.forEach((n, i) => { $(`#p-ph${i}`).value = `${n} Min.`; });
    ['auto', 'biga', 'rest', 'fridge', 'out', 'temp', 'weight', 'own', 'water', 'salt', 'oil'].forEach(k => { $(`#p-${k}`).value = (show[k] || percent)(value(k)); });
    store.set('kochbuch-pizza', p);
  };
  $$('[data-set]').forEach(b => b.onclick = () => {
    const { set, v } = b.dataset;
    p.own = null;
    if (set === 'method') {
      p.method = v;
      if (v === 'biga') { if (LEAVEN[p.leaven].wet) p.leaven = 'fresh'; }
    } else if (set === 'leaven') { p.leaven = v; if (LEAVEN[v].wet) p.rest = Math.max(p.rest, 7 - p.out); }
    else { p.rise = Number(v) || v; if (v === 'plan' && !(+new Date(p.end) > Date.now())) freshPlan(); }
    paint();
  });
  for (const k of ['start', 'end']) $(`#f-${k}`).onchange = e => {
    if (!e.target.value) { e.target.value = p[k]; return; }
    // Wandert der Start, wandert das Ende mit, wenn es sonst nicht mehr passt.
    const gap = new Date(p.end) - new Date(p.start);
    p[k] = e.target.value.slice(0, 16); p.own = null;
    if (k === 'start' && new Date(p.end) <= new Date(p.start) && gap > 0) { p.end = localTime(+new Date(p.start) + gap); $('#f-end').value = p.end; }
    paint();
  };
  // Erinnerungen laufen wie Timer auf dem Server. Hier steht nur, welche zu welchem Zeitplan gehören.
  const planKey = rise => JSON.stringify(rise.steps);
  const paintRemind = rise => {
    const set = store.get('kochbuch-pizza-erinnerung'), live = set && set.last > Date.now(), b = $('#remind');
    b.hidden = !api.timerStart || rise.steps.at(-1)[0] < Date.now();
    b.dataset.does = !live ? 'set' : set.key === planKey(rise) ? 'stop' : 'change';
    b.innerHTML = icon('clock') + { set: 'Aufs Handy erinnern', stop: 'Erinnerungen ausschalten', change: 'Erinnerungen anpassen' }[b.dataset.does];
  };
  $('#remind').onclick = async () => {
    const phone = store.get('handy'), { does } = $('#remind').dataset, rise = riseOf(p), old = store.get('kochbuch-pizza-erinnerung');
    if (does !== 'stop' && !phone?.id) { toast('Wähle zuerst dein Handy aus.', 'Einrichten', phoneSetup); return; }
    $('#remind').disabled = true;
    const ids = [];
    try {
      for (const id of old?.ids || []) await api.timerStop(id);
      store.set('kochbuch-pizza-erinnerung', null);
      if (does !== 'stop') {
        for (const [t, what] of rise.steps) {
          const seconds = Math.round((t - Date.now()) / 1000);
          if (seconds > 5) ids.push(await api.timerStart({ seconds, title: 'Pizzateig', label: what, phone: phone.id, ...alertOf(phone) }));
        }
        toast(ids.length === 1 ? 'Dein Handy erinnert dich einmal.' : `Dein Handy erinnert dich ${ids.length}-mal.`, 'Ansehen', () => { location.hash = 'timer'; });
      } else toast('Erinnerungen ausgeschaltet');
    } catch (err) { toast(err.message); }
    if (ids.length) store.set('kochbuch-pizza-erinnerung', { ids, key: planKey(rise), last: rise.steps.at(-1)[0] });
    if ($('#remind')) { $('#remind').disabled = false; paintRemind(riseOf(p)); }
  };
  const wire = root => {
    $$('.num input', root).forEach(box => {
      const k = box.id.slice(2);
      box.onfocus = () => box.select();
      box.onchange = () => { const n = parseFloat(box.value.replace(',', '.')); if (Number.isFinite(n)) change(k, n); else paint(); };
      box.onkeydown = e => { if (e.key === 'Enter') box.blur(); };
    });
    // Gedrückt halten zählt weiter.
    $$('[data-nudge]', root).forEach(b => {
      const k = b.dataset.nudge, run = () => nudge(k, Number(b.dataset.dir));
      let heldAt = 0;
      const again = () => {
        const before = value(k);
        run(); heldAt = Date.now();
        if (b.isConnected && value(k) !== before) holding = setTimeout(again, 80);   // am Anschlag ist Schluss
      };
      b.onpointerdown = () => { release(); heldAt = 0; holding = setTimeout(again, 450); };
      b.onpointerleave = release;
      b.oncontextmenu = e => e.preventDefault();
      b.onclick = () => { release(); if (Date.now() - heldAt > 400) run(); heldAt = 0; };
    });
  };
  const drawPhases = () => {
    $('#phasebox').innerHTML = p.phases.map((_, i) => i % 2 ? num(`ph${i}`, 'Pause', 1, 120, 1) : num(`ph${i}`, `${i / 2 + 1}. Kneten`, 1, 30, 1)).join('');
    wire($('#phasebox'));
  };
  wire(app);
  drawPhases();
  $('#addround').onclick = () => { p.phases.push(15, 5); drawPhases(); paint(); };
  $('#cutround').onclick = () => { p.phases.length -= 2; drawPhases(); paint(); };
  $('#advise').onclick = () => { p.own = null; paint(); };
  $('#follow').onclick = () => { p.hand = false; p.own = null; measured(p); paint(); };
  const mine = $('#tempinfo');
  loadClimate().then(() => {
    if (!mine.isConnected || document.activeElement === $('#p-temp')) return;
    measured(p);
    if (!document.activeElement?.matches('.num input')) paint();   // sonst ginge verloren, was gerade getippt wird
  });
  $('#less').onclick = () => { p.count = Math.max(1, p.count - 1); paint(); };
  $('#more').onclick = () => { p.count = Math.min(60, p.count + 1); paint(); };
  $('#cancel').onclick = () => goBack('pizzen');
  $('#back0').onclick = () => { store.set('kochbuch-pizza', null); pizza(); };
  $('#keep').onclick = async () => {
    if (!await mayReplaceDraft()) return;
    store.set('kochbuch-entwurf-neu', { ...pizzaRecipe(p), imported: 'pizza' });
    replace('neu');
  };
  paint();
}

/* ---------- Bearbeiten ---------- */
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(done => c.toBlob(done, 'image/jpeg', .84));
    if (!blob) throw new Error();
    return blob;
  } catch {
    throw new Error('Dieses Bild kann der Browser nicht öffnen. Versuche es mit JPG oder PNG.');
  } finally { URL.revokeObjectURL(url); }
}

const EMPTY = { title: '', intro: '', from: '', categories: [], tags: [], servings: 4, unit: 'Portionen', prep: 0, cook: 0, difficulty: '', ingredients: '', steps: '', notes: '', image: '' };

function edit(original) {
  const key = `kochbuch-entwurf-${original?.id || 'neu'}`;
  const saved = store.get(key);
  // Ein Entwurf passt nur zu dem Stand, auf dem er begonnen wurde.
  const draft = saved && saved.rev === original?.rev ? saved : null;
  const r = { ...EMPTY, ...original, ...draft };
  const field = (id, label, html, hint = '', cls = '') => `<label class="f ${cls}" for="f-${id}"><span>${label}</span>${html}${hint ? `<small>${hint}</small>` : ''}</label>`;
  const input = (id, attrs = '') => `<input id="f-${id}" value="${esc(r[id] || '')}" ${attrs}>`;
  const area = (id, rows, ph) => `<textarea id="f-${id}" rows="${rows}" placeholder="${esc(ph)}">${esc(r[id])}</textarea>`;
  mount(`
    <header class="ehead"><div><button class="round" id="cancel" type="button" aria-label="Schließen">${icon('x')}</button><h1>${original ? 'Rezept bearbeiten' : 'Neues Rezept'}</h1><button class="btn main" form="form" id="save-top">Speichern</button></div></header>
    <form class="edit" id="form" novalidate>
      ${draft ? `<div class="error" style="margin:16px 0 0"><p>${draft.imported === 'pizza' ? 'Dein Pizzateig ist fertig berechnet. Ergänze ihn, wenn du magst, und speichere ihn dann.' : draft.imported ? 'Das ist ein Vorschlag. Schau kurz drüber, vor allem über die Mengen, und speichere ihn dann.' : 'Dein letzter Entwurf ist wieder da.'}</p><button type="button" class="link" id="drop">Entwurf verwerfen</button></div>` : ''}
      <label class="photo" id="photo"></label>
      <div class="under"><button type="button" class="btn" id="draw" hidden>${icon('camera')}<span></span></button><button type="button" class="link" id="nophoto">Foto entfernen</button></div>
      <p class="hint" id="nodraw" hidden>Die KI kann hier auch ein Bild erzeugen, das geht kostenlos. Richte es einmal unter „Mehr“ bei „Rezeptbilder“ ein.</p>
      ${field('title', 'Name', input('title', 'maxlength="120" autocomplete="off" placeholder="Wie heißt das Gericht?"'), '', 'big')}
      ${field('ingredients', 'Zutaten', area('ingredients', 6, '250 g Mehl\n3 Eier\n1/2 TL Salz'), 'Eine Zutat pro Zeile, Menge zuerst. Eine Zeile mit Doppelpunkt am Ende wird zur Überschrift, zum Beispiel „Für den Teig:“.')}
      <div class="read" id="read" hidden></div>
      <div class="two">${field('servings', 'Ergibt', input('servings', 'type="number" inputmode="numeric" min="1" max="200"'))}${field('unit', 'Einheit', input('unit', 'maxlength="30" list="units"'))}</div>
      <datalist id="units"><option>Portionen</option><option>Stück</option><option>Stücke</option><option>Gläser</option><option>Bleche</option></datalist>
      ${field('steps', 'Zubereitung', area('steps', 7, 'Ofen auf 180 °C vorheizen.\nMehl und Zucker mischen.'), 'Ein Schritt pro Zeile. Zeiten wie „20 Minuten“ werden beim Kochen zum Timer.')}
      <div class="two">${field('prep', 'Vorbereiten (Min.)', input('prep', 'type="number" inputmode="numeric" min="0" max="10080"'))}${field('cook', 'Kochen (Min.)', input('cook', 'type="number" inputmode="numeric" min="0" max="10080"'))}</div>
      <fieldset><legend>Kategorien</legend><div class="chips wrapd">${[...CATEGORIES, ...r.categories.filter(c => !CATEGORIES.includes(c))].map(c => `<button type="button" class="chip" data-cat="${esc(c)}" aria-pressed="${r.categories.includes(c)}">${esc(c)}</button>`).join('')}</div></fieldset>
      ${field('intro', 'Kurz beschrieben', area('intro', 2, 'Was macht es besonders?'))}
      <div class="two">${field('from', 'Rezept von', input('from', 'maxlength="80" placeholder="Oma, Papa …"'))}${field('difficulty', 'Aufwand', `<select id="f-difficulty">${['', 'einfach', 'mittel', 'anspruchsvoll'].map(d => `<option value="${d}" ${d === r.difficulty ? 'selected' : ''}>${d || 'keine Angabe'}</option>`).join('')}</select>`)}</div>
      ${field('tags', 'Schlagwörter', `<input id="f-tags" autocomplete="off" value="${esc(r.tags.join(', '))}" placeholder="vegetarisch, schnell">`, 'Mit Komma trennen.')}
      ${field('notes', 'Notizen', area('notes', 3, 'Tipps, Varianten, was beim nächsten Mal anders soll'))}
      <div class="save"><button class="btn main" id="save">Speichern</button></div>
    </form>`);

  let { image } = r, busy = false, dirty = Boolean(draft);
  const photo = () => {
    $('#photo').innerHTML = `${image ? `<img src="${esc(api.url(image))}" alt="Foto des Gerichts"><em>Foto ändern</em>` : `<span>${icon('camera')}Foto aufnehmen oder auswählen</span>`}<input type="file" id="f-photo" accept="image/*" aria-label="Foto auswählen">`;
    $('#nophoto').hidden = !image;
    $('#draw').hidden = !canDraw; $('#draw span').textContent = image ? 'Neues Bild erzeugen' : 'Bild von der KI erzeugen';
    $('#f-photo').onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      lock(true, 'Foto wird geladen …');
      try { image = await api.upload(await shrink(file)); keep(); } catch (err) { toast(err.message); }
      if (!$('#form')) return;
      lock(false); photo();
    };
  };
  const lock = (on, text) => { busy = on; for (const b of [$('#save'), $('#save-top')]) { b.disabled = on; } $('#draw').disabled = $('#nophoto').disabled = on; $('#save').textContent = on ? text : 'Speichern'; };
  const collect = () => {
    const v = id => $(`#f-${id}`).value.trim(), n = (id, d) => { const x = Math.round(Number(v(id).replace(',', '.'))); return v(id) && Number.isFinite(x) ? x : d; };
    return { title: v('title'), intro: v('intro'), from: v('from'), categories: $$('[data-cat][aria-pressed=true]').map(b => b.dataset.cat),
      tags: v('tags').split(',').map(t => t.trim()).filter(Boolean), servings: Math.max(1, n('servings', 4)), unit: v('unit') || 'Portionen',
      prep: n('prep', 0), cook: n('cook', 0), difficulty: v('difficulty'), ingredients: v('ingredients'), steps: v('steps'), notes: v('notes'), image };
  };
  const keep = () => { dirty = true; store.set(key, { ...collect(), rev: original?.rev, imported: draft?.imported }); };
  const preview = () => {
    const items = parseIngredients($('#f-ingredients').value);
    $('#read').hidden = !items.length;
    $('#read').innerHTML = `<span class="hint" style="margin:0">So verstehe ich die Mengen</span><ul class="ing">${items.map(it => it.head ? `<li><h3>${esc(it.head)}</h3></li>` : `<li><label><b>${esc(amount(it, 1))}</b><span>${esc(it.name)}</span></label></li>`).join('')}</ul>`;
  };
  photo(); preview();
  checkDraw()?.then(ok => { if ($('#nodraw')) { $('#draw').hidden = !ok; $('#nodraw').hidden = ok; } });
  $('#draw').onclick = async () => {
    if (busy) return;
    const { title, intro, ingredients } = collect();
    if (!title) { toast('Gib dem Rezept zuerst einen Namen.'); $('#f-title').focus(); return; }
    const control = running = new AbortController();
    lock(true, 'Bild entsteht …');
    $('#photo').innerHTML = '<span role="status"><i class="pulse"></i>Das Bild entsteht …<small>Meist dauert das unter einer Minute.</small></span>';
    try { image = await api.draw({ title, intro, ingredients }, control.signal) || image; if (!control.signal.aborted) keep(); } catch (err) { if (!control.signal.aborted) toast(err.message); }
    if (control.signal.aborted || !$('#form')) return;
    lock(false); photo();
  };
  $('#nophoto').onclick = () => { image = ''; keep(); photo(); };
  $('#f-ingredients').addEventListener('input', preview);
  $('#form').addEventListener('input', e => { if (e.target.type !== 'file') keep(); });
  $$('[data-cat]').forEach(b => b.onclick = () => { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); keep(); });
  const leave = () => goBack(original ? `r-${original.id}` : '');
  $('#cancel').onclick = async () => {
    if (dirty && !await ask('Änderungen verwerfen?', 'Was du hier eingegeben hast, geht verloren.', 'Verwerfen', 'Weiter bearbeiten', true)) return;
    store.set(key, null); leave();
  };
  if ($('#drop')) $('#drop').onclick = () => { store.set(key, null); edit(original); };
  $('#form').onsubmit = async e => {
    e.preventDefault();
    if (busy) return;
    const data = collect();
    if (!data.title) { toast('Gib dem Rezept noch einen Namen.'); $('#f-title').focus(); return; }
    lock(true, 'Wird gespeichert …');
    try {
      let done;
      try { done = await api.save({ ...data, id: original?.id, rev: original?.rev }); } catch (err) {
        if (err.status !== 409) throw err;
        const mine = await ask('Inzwischen geändert', 'Jemand anderes hat dieses Rezept gespeichert, während du es bearbeitet hast. Welche Fassung soll gelten?', 'Meine speichern', 'Andere behalten');
        done = mine ? await api.save({ ...data, id: original.id, rev: err.data.aktuell.rev }) : err.data.aktuell;
      }
      put(done); store.set(key, null); servings.delete(done.id); ticked.delete(done.id);
      if (original) leave(); else replace(`r-${done.id}`);
      toast('Gespeichert');
    } catch (err) { lock(false); toast(err.message); }
  };
}

/* ---------- Ablauf ---------- */
let last = null, drawn = null;       // drawn: Adresse der gezeigten Ansicht
function render() {
  drawn = location.hash;
  const hash = location.hash.slice(1);
  const tabbed = !locked && /^(|pizzen|ki|einkauf|mehr|woche(-.*)?)$/.test(hash);
  document.body.classList.toggle('tabbed', tabbed);
  document.body.classList.toggle('timing', hash === 'timer');
  markTab(hash, tabbed);
  if ($('#ask').open) $('#ask').close();
  if (locked) { lockScreen(); return; }
  const [, planned] = hash.match(/^(?:woche|kauf)-(\d{4}-\d\d-\d\d)$/) || [];
  const [, kind, id] = hash.match(/^(r|koch|edit|kauf)-(\w+)$/) || [];
  if (last === '') view.scroll = render.y || 0;
  if (kind !== 'koch') { stayAwake(false); closeCooking(); }
  const r = id && find(id);
  if (id && !r) { if (!loadError) toast('Dieses Rezept gibt es nicht mehr.'); last = ''; history.replaceState({ d: depth }, '', '#'); render(); return; }
  document.title = r ? `${r.title} – Kochbuch` : 'Kochbuch';
  if (hash !== 'plus' && hash !== 'zettel') running?.abort();
  if (hash === 'plus') add();
  else if (hash === 'zettel') readSlip();
  else if (hash === 'pizza') pizza();
  else if (hash === 'pizzen') pizzaPage();
  else if (hash === 'woche') week(today());
  else if (planned && hash.startsWith('woche')) week(planned);
  else if (planned) choose(plan.filter(p => p.day >= planned && p.day >= today() && p.day <= plus(planned, 6) && find(p.recipe)).map(p => ({ r: find(p.recipe), factor: p.servings / find(p.recipe).servings })), 'Für alle Gerichte, die diese Woche noch kommen', 'woche');
  else if (kind === 'kauf') choose([{ r, factor: factorOf(r) }], `${r.title}, ${servings.get(r.id) || r.servings} ${r.unit}`, `r-${r.id}`);
  else if (hash === 'einkauf') shop();
  else if (hash === 'ki') ideas();
  else if (hash === 'mehr') more();
  else if (hash === 'papierkorb') bin();
  else if (hash === 'timer') timerPage();
  else if (hash === 'https' && api.https) securePage();
  else if (hash === 'waage') scalePage();
  else if (hash === 'ofen' && api.oven) ovenPage();
  else if (hash === 'neu') edit(null);
  else if (kind === 'edit') edit(r);
  else if (kind === 'koch' && stepsOf(r).length) cook(r);
  else if (r) detail(r);
  else home();
  reusePhotos();
  const key = kind || planned || ['neu', 'plus', 'zettel', 'pizza', 'pizzen', 'ki', 'woche', 'einkauf', 'mehr', 'papierkorb', 'timer', 'waage', 'ofen', 'https'].includes(hash) ? hash : '';
  if (key !== last || key) scrollTo(0, key ? 0 : view.scroll);
  last = key;
}
addEventListener('scroll', () => { if (last === '') render.y = scrollY; }, { passive: true });
history.scrollRestoration = 'manual';   // die Stelle in der Übersicht merkt sich view.scroll
if (history.state?.d == null) history.replaceState({ d: 0 }, '');
const moved = () => { if (location.hash !== drawn) { track(); render(); } };
addEventListener('popstate', moved);
addEventListener('hashchange', moved);
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  if (/^#(koch-|waage)/.test(location.hash)) { stayAwake(true); return; }
  if (/^#(neu|plus|zettel|pizza|ki|edit-|kauf-|mehr|papierkorb|timer|ofen|https)/.test(location.hash) || $('#ask').open) return;
  if (location.hash === '#einkauf') { loadShop(); return; }
  const state = () => JSON.stringify([recipes, plan, loadError]), before = state(), hash = location.hash;
  await refresh();
  if (hash === location.hash && !$('#ask').open && document.activeElement?.id !== 'q' && before !== state()) render();
});
// Vom Homescreen aus lädt das iPhone eine offene Seite nicht neu. Nach einem Update liefe sonst tagelang die alte weiter.
async function renew() {
  if (window.KOCHBUCH_API || document.visibilityState !== 'visible') return;
  let version;
  try { ({ version } = await (await fetch('health', { cache: 'no-store', signal: AbortSignal.timeout?.(4000) })).json()); } catch { return; }
  // Nicht mitten im Kochen, Schreiben oder Übertragen, und je Version nur einmal.
  if (!version || version === APP || sessionStorage.getItem('erneuert') === version || $('#ask').open || slip || running
    || !/^#?(|einkauf|mehr|pizzen|woche.*|timer|papierkorb|r-\w+)$/.test(location.hash) || changes.some(c => !c.sent && !c.parked)
    || document.activeElement?.matches('input, textarea, select')) return;
  sessionStorage.setItem('erneuert', version);
  location.reload();
}
document.addEventListener('visibilitychange', renew);
setInterval(renew, 600000);

recall();
refresh().then(() => {
  reopenCooking(); render(); tick();
  if (locked) return;
  // Im Voraus holen, damit Einkauf, Mehr und KI-Koch beim ersten Öffnen nicht leer erscheinen.
  fetchShopping().catch(() => {});
  api.access?.().then(a => { access ||= a; }).catch(() => {});
  api.canCook().then(ok => { noService = !ok; }).catch(() => {});
  checkDraw();
  api.phones?.().then(p => { phones = p; }).catch(() => {});
  loadClimate(); loadScale();
});
if (!window.KOCHBUCH_API && window === top && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
