'use strict';
(() => {
/* The page as it arrived, taken before anything changes it. Copies of the file are made from this. */
const DOCTEXT = document.getElementById('onesheet-doc').textContent;
const SOURCE = window.ONESHEET_SOURCE || '<!doctype html>\n' + document.documentElement.outerHTML + '\n';

/* ---------- addresses, dates, errors ---------- */
const COLS = 16384, MAXR = 1048576;
const K = (r, c) => r * COLS + c, kr = k => Math.floor(k / COLS), kc = k => k % COLS;
const colName = c => { let s = ''; for (c++; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s; };
const colNum = s => { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const addr = (r, c) => colName(c) + (r + 1);
class XErr { constructor(e, why) { this.e = e; this.why = why || ''; } toString() { return this.e; } }
const E = {
  DIV: new XErr('#DIV/0!', 'Division by zero'), VAL: new XErr('#VALUE!', 'A value has the wrong type'),
  REF: new XErr('#REF!', 'Points to a cell or sheet that no longer exists'), NAME: new XErr('#NAME?', 'Unknown function or name'),
  NUM: new XErr('#NUM!', 'Number out of range'), NA: new XErr('#N/A', 'No match found'),
  CYC: new XErr('#CYCLE!', 'The formula depends on its own cell'), SYN: new XErr('#ERROR!', 'The formula could not be read'),
};
const DAY = 864e5, EPOCH = 25569;
const serial = (y, m, d) => { const t = new Date(0); t.setUTCFullYear(y, m, d); return t.getTime() / DAY + EPOCH; };
const toDate = n => new Date(Math.round((n - EPOCH) * DAY / 1000) * 1000);
const nowSerial = () => { const d = new Date(); return serial(d.getFullYear(), d.getMonth(), d.getDate()) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_FIRST = (() => { try { return new Intl.DateTimeFormat().formatToParts(new Date()).find(p => p.type === 'day' || p.type === 'month').type === 'day'; } catch { return false; } })();

/* ---------- turning typed text into values ---------- */
const CUR = '$€£¥₩₹';
function parseInput(text) {
  const t = text.trim();
  if (t === '') return { v: text === '' ? undefined : text };
  if (/^(true|false)$/i.test(t)) return { v: t.toLowerCase() === 'true' };
  let m = /^([-+]?)\s*([$€£¥₩₹]|RM\s?)?\s*([-+]?)((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(e[-+]?\d+)?\s*(%?)$/i.exec(t);
  if (m && !(m[1] && m[3])) {
    let n = parseFloat(m[4].replace(/,/g, '') + (m[5] || ''));
    if (!isFinite(n)) return { v: text };
    if (m[1] === '-' || m[3] === '-') n = -n;
    const d = (m[4].split('.')[1] || '').length, dec = d ? '.' + '0'.repeat(d) : '';
    if (m[6]) return { v: +(n / 100).toPrecision(15), nf: '0' + dec + '%' };
    if (m[2]) return { v: n, nf: curCode(m[2].trim(), d ? 2 : 0) };
    if (m[4].includes(',')) return { v: n, nf: '#,##0' + dec };
    return { v: n };
  }
  const time = s => { if (!s) return 0; const q = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(s.trim()); if (!q) return NaN;
    let h = +q[1]; if (q[4]) { if (h < 1 || h > 12) return NaN; h = h % 12 + (/pm/i.test(q[4]) ? 12 : 0); }
    return h > 23 || +q[2] > 59 || +(q[3] || 0) > 59 ? NaN : (h * 3600 + q[2] * 60 + +(q[3] || 0)) / 86400; };
  const mk = (y, mo, d, tm) => { y = +y; if (y < 100) y += y < 50 ? 2000 : 1900; mo = +mo - 1; d = +d; const n = serial(y, mo, d), D = toDate(n), f = time(tm);
    if (y < 1900 || y > 9999 || D.getUTCMonth() !== mo || D.getUTCDate() !== d || isNaN(f)) return null;
    return { v: n + f, nf: tm ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd' }; };
  const T = '(?:[ T]+(\\d{1,2}:\\d{2}(?::\\d{2})?\\s*(?:am|pm)?))?$';
  let o = null;
  if (m = new RegExp('^(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})' + T, 'i').exec(t)) o = mk(m[1], m[2], m[3], m[4]);
  else if (m = new RegExp('^(\\d{1,2})[-/](\\d{1,2})[-/](\\d{4}|\\d{2})' + T, 'i').exec(t)) o = DAY_FIRST ? mk(m[3], m[2], m[1], m[4]) : mk(m[3], m[1], m[2], m[4]);
  else if (m = /^(\d{1,2})[ -]([a-z]{3,9})\.?,?[ -](\d{4})$/i.exec(t)) { const i = monthIdx(m[2]); if (i >= 0) o = mk(m[3], i + 1, m[1]); }
  else if (m = /^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/i.exec(t)) { const i = monthIdx(m[1]); if (i >= 0) o = mk(m[3], i + 1, m[2]); }
  else if (/^\d{1,2}:\d{2}/.test(t)) { const f = time(t); if (!isNaN(f)) o = { v: f, nf: 'hh:mm' }; }
  return o || { v: text };
}
const monthIdx = s => MONTHS.findIndex(m => m.toLowerCase() === s.toLowerCase() || m.slice(0, 3).toLowerCase() === s.toLowerCase());
const curCode = (sym, d) => (sym.length > 1 ? '"' + sym + ' "' : sym) + '#,##0' + (d ? '.' + '0'.repeat(d) : '');

/* ---------- number formats (Excel codes, e.g. "#,##0.00", "yyyy-mm-dd") ---------- */
const nfCache = new Map();
function nfParse(code) {
  let p = nfCache.get(code); if (p) return p;
  const secs = []; let cur = [], i = 0;
  while (i < code.length) {
    const rest = code.slice(i); let m;
    if (rest[0] === ';') { secs.push(cur); cur = []; i++; }
    else if (m = /^"([^"]*)"?/.exec(rest)) { cur.push(['s', m[1]]); i += m[0].length; }
    else if (rest[0] === '\\') { cur.push(['s', rest[1] || '']); i += 2; }
    else if (rest[0] === '_') { cur.push(['s', ' ']); i += 2; }
    else if (rest[0] === '*') i += 2;
    else if (m = /^\[\$([^\]-]*)[^\]]*\]/.exec(rest)) { cur.push(['s', m[1]]); i += m[0].length; }
    else if (m = /^\[(h+|m+|s+)\]/i.exec(rest)) { cur.push(['el', m[1][0].toLowerCase()]); i += m[0].length; }
    else if (m = /^\[[^\]]*\]/.exec(rest)) i += m[0].length;
    else if (m = /^general/i.exec(rest)) { cur.push(['g']); i += 7; }
    else if (m = /^(am\/pm|a\/p)/i.exec(rest)) { cur.push(['ap']); i += m[0].length; }
    else if (m = /^(y+|m+|d+|h+|s+)/i.exec(rest)) { cur.push(['d', m[1][0].toLowerCase(), m[1].length]); i += m[0].length; }
    else if (m = /^[#0?][#0?,]*(?:\.[#0?]*)?(?:e[+-]0+)?|^\.[#0?]+/i.exec(rest)) { cur.push(['n', m[0]]); i += m[0].length; }
    else { cur.push(['s', rest[0]]); i++; }
  }
  secs.push(cur);
  for (const s of secs) {
    s.date = s.some(t => t[0] === 'd' || t[0] === 'el'); s.pct = s.filter(t => t[0] === 's' && t[1] === '%').length; s.ap = s.some(t => t[0] === 'ap');
    const d = s.filter(t => t[0] === 'd' || t[0] === 'el');
    d.forEach((t, j) => { if (t[1] === 'm' && t[0] === 'd' && t[2] < 3 && ((d[j - 1] && d[j - 1][1] === 'h') || (d[j + 1] && d[j + 1][1] === 's'))) t[1] = 'M'; });
  }
  nfCache.set(code, p = secs); return p;
}
const isDateFmt = nf => !!nf && nfParse(nf)[0].date;
const isTextFmt = nf => nf === '@';
const general = n => { if (!isFinite(n)) return '#NUM!'; const a = Math.abs(n); if (a !== 0 && (a >= 1e15 || a < 1e-9)) return n.toExponential(5).replace(/\.?0+e/, 'e').replace('e', 'E'); return String(+n.toPrecision(12)); };
function fixed(n, d) { // rounds halves away from zero, as spreadsheets do
  const p = Math.min(d, 20); if (n < 1e21 && p < 16) { const e = Number(Math.round(Number(n + 'e' + p)) + 'e-' + p); if (isFinite(e)) return e.toFixed(p); } return n.toFixed(p);
}
function numPart(n, f) {
  const em = /^(.*?)e([+-])(0+)$/i.exec(f);
  if (em) { const d = ((em[1].split('.')[1]) || '').length, [a, b] = n.toExponential(d).split('e'); return a + 'E' + (b[0] === '-' ? '-' : em[2] === '+' ? '+' : '') + b.slice(1).padStart(em[3].length, '0'); }
  let [ip, dp = ''] = f.split('.'); const trail = /,+$/.exec(ip); if (trail) { n /= 1000 ** trail[0].length; ip = ip.slice(0, -trail[0].length); }
  let [a, b = ''] = fixed(n, dp.length).split('.');
  const min = (ip.match(/0/g) || []).length; a = a === '0' && !min ? '' : a.padStart(min, '0');
  if (ip.includes(',')) a = a.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const keep = dp.replace(/[#?]+$/, '').length; while (b.length > keep && b.endsWith('0')) b = b.slice(0, -1);
  return a + (b || (dp && keep) ? '.' + b : '');
}
function fmtCode(v, code) {
  const S = nfParse(code);
  if (typeof v === 'string') { const s = S[3] || (code.includes('@') ? S[S.length - 1] : null); return s ? s.map(t => t[0] === 's' ? (t[1] === '@' ? v : t[1]) : '').join('') : v; }
  if (code === '@') return general(v);
  let s = S[0], n = v, sign = '';
  if (v < 0 && S[1] && S[1].length) { s = S[1]; n = -v; } else if (v === 0 && S[2] && S[2].length) s = S[2]; else if (v < 0 && !s.date) { n = -v; sign = '-'; }
  if (s.date) {
    if (v < 0 || v > 2958466) return '#NUM!';
    const D = toDate(v), h = D.getUTCHours(), z = (x, l) => String(x).padStart(l, '0');
    return s.map(([k, a, l]) => {
      if (k === 's') return a; if (k === 'ap') return h < 12 ? 'AM' : 'PM';
      if (k === 'el') return Math.floor(v * (a === 'h' ? 24 : a === 'm' ? 1440 : 86400) + 1e-7);
      if (k !== 'd') return '';
      const mo = D.getUTCMonth(), d = D.getUTCDate(), w = DAYS[D.getUTCDay()];
      switch (a) {
        case 'y': return l > 2 ? z(D.getUTCFullYear(), 4) : z(D.getUTCFullYear() % 100, 2);
        case 'm': return l > 3 ? MONTHS[mo] : l === 3 ? MONTHS[mo].slice(0, 3) : z(mo + 1, l);
        case 'd': return l > 3 ? w : l === 3 ? w.slice(0, 3) : z(d, l);
        case 'h': return z(s.ap ? h % 12 || 12 : h, l);
        case 'M': return z(D.getUTCMinutes(), l);
        case 's': return z(D.getUTCSeconds(), l);
      }
    }).join('');
  }
  for (let i = 0; i < s.pct; i++) n = +(n * 100).toPrecision(15);
  const out = s.map(t => t[0] === 's' ? t[1] : t[0] === 'g' ? general(n) : t[0] === 'n' ? numPart(n, t[1]) : '').join('');
  return sign && /[1-9]/.test(out) ? sign + out : out;
}
function show(v, st) {
  if (v === null || v === undefined) return '';
  if (v instanceof XErr) return v.e;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (st && st.nf) return fmtCode(v, st.nf);
  return typeof v === 'number' ? general(v) : v;
}
function shiftDecimals(nf, d, v) {
  if (nf && isDateFmt(nf)) return nf;
  if (!nf || nf === '@') { const n = typeof v === 'number' ? (general(v).split('.')[1] || '').length : 0; const x = Math.max(0, n + d); return x ? '0.' + '0'.repeat(x) : '0'; }
  return nf.replace(/([#0?][#0?,]*)(?:\.([#0?]*))?/g, (_, a, b = '') => { const n = Math.max(0, Math.min(10, b.length + d)); return a + (n ? '.' + '0'.repeat(n) : ''); });
}

/* ---------- formula text: tokens and reference rewriting ---------- */
const RX = {
  ws: /\s+/uy, str: /"(?:[^"]|"")*"/uy, err: /#(?:REF!|N\/A|DIV\/0!|VALUE!|NAME\?|NUM!)/iuy,
  ref: /(?:('(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?(?:(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?::(\$?)([A-Z]{1,3})(\$?)(\d{1,7}))?|(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})|(\$?)(\d{1,7}):(\$?)(\d{1,7}))(?![\p{L}\p{N}_(.!])/iuy,
  num: /(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iuy, fn: /[\p{L}_][\p{L}\p{N}_.]*(?=\s*\()/uy, id: /[\p{L}_][\p{L}\p{N}_.]*/uy, op: /<=|>=|<>|[-+*/^&=<>%(),;:]/uy,
};
const tokCache = new Map();
function tokens(src) { // src without the leading "="
  let out = tokCache.get(src); if (out) return out;
  out = []; let i = 0;
  scan: while (i < src.length) {
    for (const t in RX) {
      const rx = RX[t]; rx.lastIndex = i; const m = rx.exec(src); if (!m) continue;
      const k = { t, x: m[0], s: i, e: i + m[0].length };
      if (t === 'ref') {
        k.sheet = m[1] ? (m[1][0] === "'" ? m[1].slice(1, -1).replace(/''/g, "'") : m[1]) : null;
        if (m[3]) { k.kind = m[7] ? 'range' : 'cell'; k.a = { c: colNum(m[3]), r: m[5] - 1, ac: !!m[2], ar: !!m[4] }; k.b = m[7] ? { c: colNum(m[7]), r: m[9] - 1, ac: !!m[6], ar: !!m[8] } : k.a; }
        else if (m[11]) { k.kind = 'cols'; k.a = { c: colNum(m[11]), ac: !!m[10], r: 0 }; k.b = { c: colNum(m[13]), ac: !!m[12], r: MAXR - 1 }; }
        else { k.kind = 'rows'; k.a = { r: m[15] - 1, ar: !!m[14], c: 0 }; k.b = { r: m[17] - 1, ar: !!m[16], c: COLS - 1 }; }
        if (Math.min(k.a.r, k.b.r) < 0 || Math.max(k.a.r, k.b.r) >= MAXR || Math.max(k.a.c, k.b.c) >= COLS) continue;
      }
      out.push(k); i = k.e; continue scan;
    }
    out.push({ t: 'bad', x: src[i], s: i, e: ++i });
  }
  if (tokCache.size > 50000) tokCache.clear();
  tokCache.set(src, out); return out;
}
const qSheet = n => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(n) && !/^[A-Z]{1,3}\d+$/i.test(n) ? n : "'" + n.replace(/'/g, "''") + "'";
function refText(k) {
  const C = p => (p.ac ? '$' : '') + colName(p.c), R = p => (p.ar ? '$' : '') + (p.r + 1), pre = k.sheet != null ? qSheet(k.sheet) + '!' : '';
  if (k.kind === 'cell') return pre + C(k.a) + R(k.a);
  if (k.kind === 'cols') return pre + C(k.a) + ':' + C(k.b);
  if (k.kind === 'rows') return pre + R(k.a) + ':' + R(k.b);
  return pre + C(k.a) + R(k.a) + ':' + C(k.b) + R(k.b);
}
/* fn(ref copy) returns a ref, null for #REF!, or undefined to leave it alone */
function rewrite(f, fn) {
  let hit = false;
  const s = tokens(f.slice(1)).map(k => {
    if (k.t !== 'ref') return k.x;
    const n = fn({ ...k, a: { ...k.a }, b: { ...k.b } }); if (n === undefined) return k.x;
    hit = true; return n === null ? '#REF!' : refText(n);
  }).join('');
  return hit ? '=' + s : f;
}
const shiftF = (f, dr, dc) => (!dr && !dc) ? f : rewrite(f, k => {
  for (const p of k.kind === 'cell' ? [k.a] : [k.a, k.b]) {
    if (k.kind !== 'cols' && !p.ar) p.r += dr; if (k.kind !== 'rows' && !p.ac) p.c += dc;
    if (p.r < 0 || p.c < 0 || p.r >= MAXR || p.c >= COLS) return null;
  }
  return k;
});
function tidy(f) { // upper-case names and references, close open brackets
  let open = 0;
  let s = tokens(f.slice(1)).map(k => { if (k.x === '(') open++; if (k.x === ')') open--; return k.t === 'ref' ? refText(k) : k.t === 'fn' || (k.t === 'id' && /^(true|false)$/i.test(k.x)) ? k.x.toUpperCase() : k.x; }).join('');
  return '=' + s.trimEnd() + ')'.repeat(Math.max(0, open));
}

/* ---------- parser: formula text to closures ---------- */
class Arr { constructor(h, w, get) { this.h = h; this.w = w; this.get = get; } *[Symbol.iterator]() { for (let i = 0; i < this.h; i++) for (let j = 0; j < this.w; j++) yield this.get(i, j); } }
const one = v => { if (v instanceof Arr) { if (v.h !== 1 || v.w !== 1) throw E.VAL; v = v.get(0, 0); } if (v instanceof XErr) throw v; return v; };
const num = v => { v = one(v); if (typeof v === 'number') return v; if (v === null) return 0; if (typeof v === 'boolean') return +v; const p = parseInput(v).v; if (typeof p !== 'number') throw E.VAL; return p; };
const str = v => { v = one(v); return v === null ? '' : show(v); };
const bool = v => { v = one(v); if (typeof v === 'string') { if (/^true$/i.test(v)) return true; if (/^false$/i.test(v)) return false; throw E.VAL; } return !!v; };
const fin = n => { if (typeof n !== 'number' || isNaN(n) || !isFinite(n)) throw E.NUM; return n; };
const rank = v => typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2;
function cmp(a, b) {
  if (a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
  if (b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (typeof a === 'string') { a = a.toLowerCase(); b = b.toLowerCase(); }
  return a < b ? -1 : a > b ? 1 : 0;
}
const OPS = {
  '+': (a, b) => { const x = num(a), y = num(b), s = x + y; return Math.abs(s) < 1e-15 * Math.abs(x) * 4 ? 0 : fin(s); }, '*': (a, b) => fin(num(a) * num(b)),
  '-': (a, b) => { const x = num(a), y = num(b), s = x - y; return Math.abs(s) < 1e-15 * Math.abs(x) * 4 ? 0 : fin(s); },
  '/': (a, b) => { const d = num(b), n = num(a); if (!d) throw E.DIV; return fin(n / d); }, '^': (a, b) => fin(num(a) ** num(b)), '&': (a, b) => str(a) + str(b),
  '=': (a, b) => cmp(one(a), one(b)) === 0, '<>': (a, b) => cmp(one(a), one(b)) !== 0, '<': (a, b) => cmp(one(a), one(b)) < 0, '>': (a, b) => cmp(one(a), one(b)) > 0,
  '<=': (a, b) => cmp(one(a), one(b)) <= 0, '>=': (a, b) => cmp(one(a), one(b)) >= 0,
};
const lift = f => (a, b) => { // element-wise on ranges
  if (a instanceof Arr && a.h === 1 && a.w === 1) a = one(a); if (b instanceof Arr && b.h === 1 && b.w === 1) b = one(b);
  if (!(a instanceof Arr) && !(b instanceof Arr)) return f(a, b);
  const g = (x, i, j) => { if (!(x instanceof Arr)) return x; if (x.h === 1) i = 0; if (x.w === 1) j = 0; return i < x.h && j < x.w ? x.get(i, j) : E.NA; };
  const h = Math.max(a instanceof Arr ? a.h : 1, b instanceof Arr ? b.h : 1), w = Math.max(a instanceof Arr ? a.w : 1, b instanceof Arr ? b.w : 1), out = [];
  for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { let v; try { v = f(g(a, i, j), g(b, i, j)); } catch (e) { if (!(e instanceof XErr)) throw e; v = e; } out.push(v); }
  return new Arr(h, w, (i, j) => out[i * w + j]);
};
for (const o in OPS) OPS[o] = lift(OPS[o]);
const NEG = lift(a => -num(a)), PCT = lift(a => num(a) / 100);
const LEVELS = [['=', '<>', '<', '>', '<=', '>='], ['&'], ['+', '-'], ['*', '/'], ['^']];
const astCache = new Map();
function compile(src) {
  let f = astCache.get(src); if (f) return f;
  const T = tokens(src).filter(k => k.t !== 'ws'); let i = 0;
  const is = x => T[i] && T[i].t === 'op' && T[i].x === x, eat = x => { if (!is(x)) throw E.SYN; i++; };
  const bin = l => { if (l === LEVELS.length) return unary(); let a = bin(l + 1); while (T[i] && T[i].t === 'op' && LEVELS[l].includes(T[i].x)) { const op = OPS[T[i++].x], x = a, y = bin(l + 1); a = c => op(x(c), y(c)); } return a; };
  const unary = () => { if (is('-')) { i++; const a = unary(); return c => NEG(a(c)); } if (is('+')) { i++; return unary(); } let a = atom(); while (is('%')) { i++; const b = a; a = c => PCT(b(c)); } return a; };
  const atom = () => {
    const k = T[i++]; if (!k) throw E.SYN;
    if (k.t === 'num') { const n = +k.x; return () => n; }
    if (k.t === 'str') { const s = k.x.slice(1, -1).replace(/""/g, '"'); return () => s; }
    if (k.t === 'err') { const e = Object.values(E).find(e => e.e === k.x.toUpperCase()); return () => { throw e; }; }
    if (k.t === 'ref') { const g = c => deref(k, c); g.ref = k; return g; }
    if (k.t === 'id') { if (/^true$/i.test(k.x)) return () => true; if (/^false$/i.test(k.x)) return () => false; return () => { throw E.NAME; }; }
    if (k.t === 'fn') {
      const name = k.x.toUpperCase().replace(/^_XLFN\.(_XLWS\.)?/, ''), F = FN[name], args = []; eat('(');
      if (!is(')')) for (;;) { args.push(is(',') || is(';') || is(')') ? () => null : bin(0)); if (is(',') || is(';')) i++; else break; }
      eat(')'); if (!F) return () => { throw new XErr('#NAME?', 'Unknown function ' + name); };
      if (args.length < F.min || args.length > F.max) return () => { throw new XErr('#N/A', name + ' expects ' + F.sig); };
      return F.lazy ? c => F.run(args, c) : c => F.run(args.map(a => a(c)), c);
    }
    if (k.x === '(') { const a = bin(0); eat(')'); return a; }
    throw E.SYN;
  };
  try { f = bin(0); if (i < T.length) throw E.SYN; } catch (e) { if (!(e instanceof XErr)) throw e; f = () => { throw e; }; }
  if (astCache.size > 50000) astCache.clear();
  astCache.set(src, f); return f;
}

/* ---------- evaluation: lazy, cached until the next change ---------- */
let doc = { sheets: [] };
const findSheet = n => doc.sheets.find(s => s.name.toLowerCase() === n.toLowerCase());
const isF = v => typeof v === 'string' && v.length > 1 && v[0] === '=';
const lit = v => typeof v === 'string' && v[0] === "'" ? v.slice(1) : v;
function used(S) { if (!S.used) { let r = 0, c = 0; for (const k of S.cells.keys()) { r = Math.max(r, kr(k)); c = Math.max(c, kc(k)); } S.used = { r, c }; } return S.used; }
function deref(k, ctx) {
  const S = k.sheet == null ? ctx.S : findSheet(k.sheet); if (!S) throw E.REF;
  if (k.kind === 'cell') { return new Rng(S, k.a.r, k.a.c, k.a.r, k.a.c); }
  let r1 = Math.min(k.a.r, k.b.r), r2 = Math.max(k.a.r, k.b.r), c1 = Math.min(k.a.c, k.b.c), c2 = Math.max(k.a.c, k.b.c);
  if (k.kind === 'cols') r2 = Math.max(0, used(S).r); if (k.kind === 'rows') c2 = Math.max(0, used(S).c);
  return new Rng(S, r1, c1, r2, c2);
}
class Rng extends Arr { constructor(S, r1, c1, r2, c2) { super(r2 - r1 + 1, c2 - c1 + 1, (i, j) => getVal(S, r1 + i, c1 + j)); this.r1 = r1; this.c1 = c1; } }
let depth = 0;
function getVal(S, r, c) {
  const k = K(r, c), raw = S.cells.get(k);
  if (raw === undefined) return null; if (!isF(raw)) return lit(raw);
  if (S.cache.has(k)) return S.cache.get(k); if (S.busy.has(k)) return E.CYC;
  if (depth > 100) throw { need: [S, k] };          // long chains continue from the outer loop, so they cannot overflow the stack
  if (depth) return calc(S, k);
  const st = [[S, k]];
  while (st.length) {
    const [s, q] = st[st.length - 1];
    try { if (!s.cache.has(q)) calc(s, q); st.pop(); }
    catch (e) { if (!e.need) throw e; const [ns, nk] = e.need; if (st.some(x => x[0] === ns && x[1] === nk)) ns.cache.set(nk, E.CYC); else st.push(e.need); }
  }
  return S.cache.get(k);
}
function calc(S, k) {
  let v; S.busy.add(k); depth++;
  try { v = one(compile(S.cells.get(k).slice(1))({ S, r: kr(k), c: kc(k) })); if (v === null) v = 0; if (typeof v === 'number' && !isFinite(v)) v = E.NUM; }
  catch (e) { if (!(e instanceof XErr)) throw e; v = e; }
  finally { depth--; S.busy.delete(k); }
  S.cache.set(k, v); return v;
}
const clearCalc = () => { for (const S of doc.sheets) { S.cache = new Map(); S.busy = new Set(); S.used = null; } };

/* ---------- functions ---------- */
const FN = {};
const def = (spec, run, lazy) => { const [name, sig, desc] = spec.split('|'), a = sig ? sig.split(', ') : []; FN[name] = { sig: name + '(' + sig + ')', desc, run, lazy, min: a.filter(x => x[0] !== '[').length, max: /…/.test(sig) ? 999 : a.length }; };
const each = function* (args) { for (const a of args) { if (a instanceof Arr) { for (const v of a) if (v !== null) { if (v instanceof XErr) throw v; yield [v, true]; } } else yield [one(a), false]; } };
const nums = args => { const o = []; for (const [v, inR] of each(args)) { if (inR) { if (typeof v === 'number') o.push(v); } else o.push(num(v)); } return o; };
const sum = a => { let s = 0, c = 0; for (const x of a) { const y = x - c, t = s + y; c = t - s - y; s = t; } return s; };
const asArr = v => v instanceof Arr ? v : new Arr(1, 1, () => v);
const vari = (a, p) => { const n = a.length - (p ? 0 : 1); if (n < 1) throw E.DIV; const m = sum(a) / a.length; return sum(a.map(x => (x - m) ** 2)) / n; };
const wild = s => { let o = ''; for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '~' && /[*?~]/.test(s[i + 1] || '')) o += '\\' + s[++i]; else if (c === '*') o += '[^]*'; else if (c === '?') o += '[^]'; else o += c.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'); } return o; };
function crit(c) {
  c = one(c); if (c === null) c = 0; if (typeof c !== 'string') return v => v !== null && !(v instanceof XErr) && rank(v) === rank(c) && cmp(v, c) === 0;
  const [, op, rest] = /^(<=|>=|<>|=|<|>)?([^]*)$/.exec(c), p = parseInput(rest).v;
  if (op && /[<>]/.test(op) && op !== '<>') { const t = p === undefined ? '' : p; return v => { if (v === null || v instanceof XErr || rank(v) !== rank(t)) return false; const d = cmp(v, t); return op === '<' ? d < 0 : op === '>' ? d > 0 : op === '<=' ? d <= 0 : d >= 0; }; }
  let eq;
  if (rest === '') eq = op ? v => v === null : v => v === null || v === '';
  else if (typeof p !== 'string') eq = v => v !== null && !(v instanceof XErr) && (rank(v) === rank(p) ? cmp(v, p) === 0 : typeof v === 'string' && v.toLowerCase() === rest.toLowerCase());
  else { const rx = new RegExp('^' + wild(rest) + '$', 'i'); eq = v => typeof v === 'string' && rx.test(v); }
  return op === '<>' ? v => !eq(v) : eq;
}
function matchIdx(pairs) { const P = []; for (let i = 0; i < pairs.length; i += 2) P.push([asArr(pairs[i]), crit(pairs[i + 1])]); if (pairs.length % 2) throw E.VAL; const { h, w } = P[0][0]; if (P.some(p => p[0].h !== h || p[0].w !== w)) throw E.VAL;
  const o = []; for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) if (P.every(([a, f]) => f(a.get(i, j)))) o.push([i, j]); return o; }
const pick = (rng, idx) => { rng = asArr(rng); return idx.filter(([i, j]) => i < rng.h && j < rng.w).map(([i, j]) => { const v = rng.get(i, j); if (v instanceof XErr) throw v; return v; }).filter(v => typeof v === 'number'); };
const avg = a => { if (!a.length) throw E.DIV; return sum(a) / a.length; };
const round = (n, d, f) => { d = Math.trunc(d); const m = Number(Math.abs(n) + 'e' + d); const x = isNaN(m) ? Math.abs(n) * 10 ** d : m; return Math.sign(n) * (Number(f(+x.toPrecision(15)) + 'e' + -d) || 0) || 0; };
const pctl = (a, p) => { if (!a.length || p < 0 || p > 1) throw E.NUM; a.sort((x, y) => x - y); const i = (a.length - 1) * p, f = Math.floor(i); return a[f] + (i - f) * ((a[f + 1] ?? a[f]) - a[f]); };
const D = v => toDate(Math.floor(num(v)));
const addMonths = (v, n, end) => { const d = D(v), y = d.getUTCFullYear(), m = d.getUTCMonth() + n; const last = toDate(serial(y, m + 1, 0)).getUTCDate(); return serial(y, m, end ? last : Math.min(d.getUTCDate(), last)); };
const lookup = (v, n, get, mode) => { // 0 exact, 1 next smaller, -1 next larger
  v = one(v); if (mode === 0) { const rx = typeof v === 'string' && /[*?]/.test(v) ? new RegExp('^' + wild(v) + '$', 'i') : null; for (let i = 0; i < n; i++) { const x = get(i); if (x === null || x instanceof XErr) continue; if (rx ? typeof x === 'string' && rx.test(x) : rank(x) === rank(v ?? 0) && cmp(x, v) === 0) return i; } throw E.NA; }
  let best = -1; for (let i = 0; i < n; i++) { const x = get(i); if (x === null || x instanceof XErr || rank(x) !== rank(v ?? 0)) continue; const d = cmp(x, v) * mode; if (d <= 0 && (best < 0 || cmp(x, get(best)) * mode >= 0)) best = i; } if (best < 0) throw E.NA; return best;
};
const holidays = h => new Set(h === undefined || h === null ? [] : nums([h]).map(Math.floor));
const isWork = (n, H) => { const d = toDate(n).getUTCDay(); return d && d !== 6 && !H.has(n); };
const agg = { 1: a => avg(nums(a)), 2: a => nums(a).length, 3: a => [...each(a)].length, 4: a => nums(a).reduce((x, y) => Math.max(x, y), -Infinity), 5: a => nums(a).reduce((x, y) => Math.min(x, y), Infinity), 6: a => nums(a).reduce((x, y) => x * y, 1), 9: a => sum(nums(a)) };
const pmt = (r, n, pv, fv = 0, t = 0) => r === 0 ? -(pv + fv) / n : -(r * (fv + pv * (1 + r) ** n)) / ((1 + r * t) * ((1 + r) ** n - 1));
const fvf = (r, n, p, pv = 0, t = 0) => r === 0 ? -(pv + p * n) : -(pv * (1 + r) ** n + p * (1 + r * t) * ((1 + r) ** n - 1) / r);
const solve = (f, x) => { for (let i = 0; i < 100; i++) { const y = f(x), d = (f(x + 1e-6) - y) / 1e-6, n = x - y / d; if (!isFinite(n)) break; if (Math.abs(n - x) < 1e-10) return n; x = n; } throw E.NUM; };
const opt = (v, d) => v === undefined || v === null ? d : num(v);

def('SUM|number1, [number2…]|Adds numbers', a => sum(nums(a)));
def('AVERAGE|number1, [number2…]|Mean of the numbers', a => avg(nums(a)));
def('MIN|number1, [number2…]|Smallest number', a => { const n = nums(a); return n.length ? n.reduce((x, y) => Math.min(x, y)) : 0; });
def('MAX|number1, [number2…]|Largest number', a => { const n = nums(a); return n.length ? n.reduce((x, y) => Math.max(x, y)) : 0; });
def('COUNT|value1, [value2…]|How many cells hold numbers', a => { let n = 0; for (const x of a) for (const v of asArr(x)) if (typeof v === 'number') n++; return n; });
def('COUNTA|value1, [value2…]|How many cells are not empty', a => { let n = 0; for (const x of a) for (const v of asArr(x)) if (v !== null) n++; return n; });
def('COUNTBLANK|range|How many cells are empty', ([a]) => { let n = 0; for (const v of asArr(a)) if (v === null || v === '') n++; return n; });
def('PRODUCT|number1, [number2…]|Multiplies numbers', a => nums(a).reduce((x, y) => x * y, 1));
def('MEDIAN|number1, [number2…]|Middle value', a => pctl(nums(a), .5));
def('MODE|number1, [number2…]|Most frequent number', a => { const m = new Map(); let b = null, bn = 1; for (const x of nums(a)) { const n = (m.get(x) || 0) + 1; m.set(x, n); if (n > bn) { bn = n; b = x; } } if (b === null) throw E.NA; return b; });
def('STDEV|number1, [number2…]|Standard deviation of a sample', a => Math.sqrt(vari(nums(a))));
def('STDEVP|number1, [number2…]|Standard deviation of a population', a => Math.sqrt(vari(nums(a), 1)));
def('VAR|number1, [number2…]|Variance of a sample', a => vari(nums(a)));
def('VARP|number1, [number2…]|Variance of a population', a => vari(nums(a), 1));
def('LARGE|range, k|k-th largest value', ([a, k]) => { const n = nums([a]).sort((x, y) => y - x)[num(k) - 1]; if (n === undefined) throw E.NUM; return n; });
def('SMALL|range, k|k-th smallest value', ([a, k]) => { const n = nums([a]).sort((x, y) => x - y)[num(k) - 1]; if (n === undefined) throw E.NUM; return n; });
def('RANK|number, range, [ascending]|Position of a number in a list', ([v, a, o]) => { const n = num(v), L = nums([a]); if (!L.includes(n)) throw E.NA; return 1 + L.filter(x => opt(o, 0) ? x < n : x > n).length; });
def('PERCENTILE|range, k|Value at a percentile from 0 to 1', ([a, k]) => pctl(nums([a]), num(k)));
def('QUARTILE|range, quart|Value at a quartile from 0 to 4', ([a, k]) => pctl(nums([a]), num(k) / 4));
def('SUMIF|range, criterion, [sum_range]|Adds cells that match a condition', ([a, c, s]) => sum(pick(s ?? a, matchIdx([a, c]))));
def('SUMIFS|sum_range, range1, criterion1, [more…]|Adds cells that match every condition', ([s, ...p]) => sum(pick(s, matchIdx(p))));
def('COUNTIF|range, criterion|Counts cells that match a condition', a => matchIdx(a).length);
def('COUNTIFS|range1, criterion1, [more…]|Counts rows that match every condition', a => matchIdx(a).length);
def('AVERAGEIF|range, criterion, [average_range]|Mean of cells that match', ([a, c, s]) => avg(pick(s ?? a, matchIdx([a, c]))));
def('AVERAGEIFS|average_range, range1, criterion1, [more…]|Mean of cells that match every condition', ([s, ...p]) => avg(pick(s, matchIdx(p))));
def('MINIFS|min_range, range1, criterion1, [more…]|Smallest matching value', ([s, ...p]) => { const n = pick(s, matchIdx(p)); return n.length ? n.reduce((x, y) => Math.min(x, y)) : 0; });
def('MAXIFS|max_range, range1, criterion1, [more…]|Largest matching value', ([s, ...p]) => { const n = pick(s, matchIdx(p)); return n.length ? n.reduce((x, y) => Math.max(x, y)) : 0; });
def('SUMPRODUCT|array1, [array2…]|Multiplies arrays and adds the results', a => { const A = a.map(asArr), { h, w } = A[0]; if (A.some(x => x.h !== h || x.w !== w)) throw E.VAL; const o = []; for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { let p = 1; for (const x of A) { const v = x.get(i, j); if (v instanceof XErr) throw v; p *= typeof v === 'number' ? v : 0; } o.push(p); } return sum(o); });
def('SUBTOTAL|function_code, range1, [range2…]|Aggregate by code: 1 average, 2 count, 4 max, 5 min, 9 sum', ([f, ...a]) => { const g = agg[num(f) % 100]; if (!g) throw E.VAL; return g(a); });
def('IF|condition, value_if_true, [value_if_false]|Chooses by a condition', (a, c) => bool(a[0](c)) ? a[1](c) : a[2] ? a[2](c) : false, 1);
def('IFS|condition1, value1, [more…]|First value whose condition is true', (a, c) => { for (let i = 0; i + 1 < a.length; i += 2) if (bool(a[i](c))) return a[i + 1](c); throw E.NA; }, 1);
def('IFERROR|value, value_if_error|Replaces an error', (a, c) => { try { return one(a[0](c)); } catch (e) { if (!(e instanceof XErr)) throw e; return a[1](c); } }, 1);
def('IFNA|value, value_if_na|Replaces #N/A', (a, c) => { try { return one(a[0](c)); } catch (e) { if (!(e instanceof XErr) || e.e !== '#N/A') throw e; return a[1](c); } }, 1);
def('SWITCH|value, case1, result1, [more…]|Chooses the matching case', (a, c) => { const v = one(a[0](c)); let i = 1; for (; i + 1 < a.length; i += 2) if (cmp(one(a[i](c)), v) === 0) return a[i + 1](c); if (i < a.length) return a[i](c); throw E.NA; }, 1);
def('CHOOSE|index, value1, [value2…]|Chooses by position', (a, c) => { const i = Math.trunc(num(a[0](c))); if (i < 1 || i >= a.length) throw E.VAL; return a[i](c); }, 1);
def('AND|condition1, [condition2…]|True if all are true', a => { let ok = true; for (const [v, r] of each(a)) if (!(r && typeof v === 'string') && !bool(v)) ok = false; return ok; });
def('OR|condition1, [condition2…]|True if any is true', a => { let ok = false; for (const [v, r] of each(a)) if (!(r && typeof v === 'string') && bool(v)) ok = true; return ok; });
def('XOR|condition1, [condition2…]|True if an odd number are true', a => { let ok = false; for (const [v] of each(a)) if (bool(v)) ok = !ok; return ok; });
def('NOT|condition|Reverses true and false', ([a]) => !bool(a));
def('TRUE||The value TRUE', () => true); def('FALSE||The value FALSE', () => false);
def('ROUND|number, [digits]|Rounds to a number of digits', ([a, d]) => round(num(a), opt(d, 0), Math.round));
def('ROUNDUP|number, [digits]|Rounds away from zero', ([a, d]) => round(num(a), opt(d, 0), Math.ceil));
def('ROUNDDOWN|number, [digits]|Rounds toward zero', ([a, d]) => round(num(a), opt(d, 0), Math.floor));
def('TRUNC|number, [digits]|Cuts off decimals', ([a, d]) => round(num(a), opt(d, 0), Math.floor));
def('INT|number|Rounds down to an integer', ([a]) => Math.floor(num(a)));
def('CEILING|number, [multiple]|Rounds up to a multiple', ([a, m]) => { const s = Math.abs(opt(m, 1)); return s ? +(Math.ceil(+(num(a) / s).toPrecision(15)) * s).toPrecision(15) : 0; });
def('FLOOR|number, [multiple]|Rounds down to a multiple', ([a, m]) => { const s = Math.abs(opt(m, 1)); if (!s) throw E.DIV; return +(Math.floor(+(num(a) / s).toPrecision(15)) * s).toPrecision(15); });
def('MROUND|number, multiple|Rounds to the nearest multiple', ([a, m]) => { const s = num(m), n = num(a); if (!s) return 0; if (n * s < 0) throw E.NUM; return +(Math.round(n / s) * s).toPrecision(15); });
def('ABS|number|Absolute value', ([a]) => Math.abs(num(a))); def('SIGN|number|-1, 0 or 1', ([a]) => Math.sign(num(a)));
def('SQRT|number|Square root', ([a]) => fin(Math.sqrt(num(a)))); def('POWER|number, exponent|Raises to a power', ([a, b]) => fin(num(a) ** num(b)));
def('MOD|number, divisor|Remainder', ([a, b]) => { const n = num(a), d = num(b); if (!d) throw E.DIV; return n - d * Math.floor(n / d); });
def('QUOTIENT|number, divisor|Whole part of a division', ([a, b]) => { const d = num(b); if (!d) throw E.DIV; return Math.trunc(num(a) / d); });
def('EXP|number|e to a power', ([a]) => fin(Math.exp(num(a)))); def('LN|number|Natural logarithm', ([a]) => fin(Math.log(num(a))));
def('LOG|number, [base]|Logarithm', ([a, b]) => fin(b === undefined ? Math.log10(num(a)) : Math.log(num(a)) / Math.log(num(b)))); def('LOG10|number|Base-10 logarithm', ([a]) => fin(Math.log10(num(a))));
def('PI||3.14159…', () => Math.PI);
for (const f of ['SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN']) def(f + '|number|' + (f[0] === 'A' ? 'Inverse ' + f.slice(1).toLowerCase() + ', in radians' : f[0] + f.slice(1).toLowerCase() + ' of an angle in radians'), ([a]) => fin(Math[f.toLowerCase()](num(a))));
def('ATAN2|x, y|Angle of a point, in radians', ([x, y]) => Math.atan2(num(y), num(x)));
def('DEGREES|radians|Radians to degrees', ([a]) => num(a) * 180 / Math.PI); def('RADIANS|degrees|Degrees to radians', ([a]) => num(a) * Math.PI / 180);
def('RAND||Random number from 0 to 1', () => Math.random()); def('RANDBETWEEN|low, high|Random integer', ([a, b]) => { const l = Math.ceil(num(a)), h = Math.floor(num(b)); if (h < l) throw E.NUM; return l + Math.floor(Math.random() * (h - l + 1)); });
def('FACT|number|Factorial', ([a]) => { const n = Math.floor(num(a)); if (n < 0 || n > 170) throw E.NUM; let x = 1; for (let i = 2; i <= n; i++) x *= i; return x; });
const gcd = (a, b) => b ? gcd(b, a % b) : a;
def('GCD|number1, [number2…]|Greatest common divisor', a => nums(a).map(x => Math.abs(Math.trunc(x))).reduce(gcd, 0)); def('LCM|number1, [number2…]|Least common multiple', a => nums(a).map(x => Math.abs(Math.trunc(x))).reduce((x, y) => x && y ? x * y / gcd(x, y) : 0));
def('CONCAT|text1, [text2…]|Joins text', a => [...each(a)].map(x => str(x[0])).join('')); def('CONCATENATE|text1, [text2…]|Joins text', a => a.map(str).join(''));
def('TEXTJOIN|separator, skip_empty, text1, [text2…]|Joins text with a separator', ([d, s, ...a]) => { const o = []; for (const x of a) for (const v of asArr(x)) { const t = str(v); if (t !== '' || !bool(s)) o.push(t); } return o.join(str(d)); });
def('LEFT|text, [count]|First characters', ([a, n]) => str(a).slice(0, Math.max(0, opt(n, 1)))); def('RIGHT|text, [count]|Last characters', ([a, n]) => { const s = str(a), k = Math.max(0, Math.trunc(opt(n, 1))); return k ? s.slice(-k) : ''; });
def('MID|text, start, count|Characters from the middle', ([a, s, n]) => { const i = num(s) - 1; if (i < 0 || num(n) < 0) throw E.VAL; return str(a).substr(i, num(n)); });
def('LEN|text|Number of characters', ([a]) => str(a).length); def('TRIM|text|Removes extra spaces', ([a]) => str(a).trim().replace(/ +/g, ' '));
def('UPPER|text|Upper case', ([a]) => str(a).toUpperCase()); def('LOWER|text|Lower case', ([a]) => str(a).toLowerCase()); def('PROPER|text|Capitalises each word', ([a]) => str(a).toLowerCase().replace(/(^|[^\p{L}'])(\p{L})/gu, (_, x, y) => x + y.toUpperCase()));
def('SUBSTITUTE|text, find, replacement, [occurrence]|Replaces text', ([a, f, t, n]) => { const s = str(a), x = str(f), y = str(t); if (!x) return s; if (n === undefined) return s.split(x).join(y); let i = -1; for (let q = num(n); q > 0; q--) { i = s.indexOf(x, i + 1); if (i < 0) return s; } return s.slice(0, i) + y + s.slice(i + x.length); });
def('REPLACE|text, start, count, new_text|Replaces by position', ([a, s, n, t]) => { const x = str(a), i = num(s) - 1; if (i < 0) throw E.VAL; return x.slice(0, i) + str(t) + x.slice(i + num(n)); });
def('FIND|find, text, [start]|Position of text, case-sensitive', ([f, a, s]) => { const i = str(a).indexOf(str(f), opt(s, 1) - 1); if (i < 0) throw E.VAL; return i + 1; });
def('SEARCH|find, text, [start]|Position of text, any case, * and ? allowed', ([f, a, s]) => { const k = opt(s, 1) - 1, i = str(a).slice(k).search(new RegExp(wild(str(f)), 'i')); if (i < 0) throw E.VAL; return i + k + 1; });
def('TEXT|value, format|Formats a value, e.g. "0.00" or "yyyy-mm-dd"', ([a, f]) => { a = one(a); if (typeof a === 'boolean') return show(a); if (typeof a === 'string') { const p = parseInput(a).v; if (typeof p === 'number') a = p; } return fmtCode(a ?? 0, str(f)); });
def('VALUE|text|Turns text into a number', ([a]) => num(a)); def('REPT|text, times|Repeats text', ([a, n]) => { const t = str(a), k = Math.trunc(num(n)); if (k < 0 || t.length * k > 32767) throw E.VAL; return t.repeat(k); });
def('EXACT|text1, text2|Same text, including case', ([a, b]) => str(a) === str(b)); def('CHAR|code|Character for a code', ([a]) => { const n = num(a); if (n < 1 || n > 1114111) throw E.VAL; return String.fromCodePoint(n); }); def('CODE|text|Code of the first character', ([a]) => { const s = str(a); if (!s) throw E.VAL; return s.codePointAt(0); });
def('TODAY||Today’s date', () => Math.floor(nowSerial())); def('NOW||Current date and time', () => nowSerial());
def('DATE|year, month, day|Builds a date', ([y, m, d]) => serial(Math.trunc(num(y)), Math.trunc(num(m)) - 1, Math.trunc(num(d)))); def('TIME|hour, minute, second|Builds a time', ([h, m, s]) => (num(h) * 3600 + num(m) * 60 + num(s)) / 86400 % 1);
def('YEAR|date|Year', ([a]) => D(a).getUTCFullYear()); def('MONTH|date|Month, 1 to 12', ([a]) => D(a).getUTCMonth() + 1); def('DAY|date|Day of the month', ([a]) => D(a).getUTCDate());
def('HOUR|time|Hour', ([a]) => toDate(num(a)).getUTCHours()); def('MINUTE|time|Minute', ([a]) => toDate(num(a)).getUTCMinutes()); def('SECOND|time|Second', ([a]) => toDate(num(a)).getUTCSeconds());
def('WEEKDAY|date, [type]|Day of the week (type 2: Monday is 1)', ([a, t]) => { const d = D(a).getUTCDay(), k = opt(t, 1); return k === 1 ? d + 1 : k === 2 ? (d + 6) % 7 + 1 : (d + 6) % 7; });
def('WEEKNUM|date, [type]|Week of the year', ([a, t]) => { const n = Math.floor(num(a)), y = serial(D(a).getUTCFullYear(), 0, 1), off = (toDate(y).getUTCDay() + (opt(t, 1) === 2 ? 6 : 0)) % 7; return Math.floor((n - y + off) / 7) + 1; });
def('ISOWEEKNUM|date|ISO week of the year', ([a]) => { const n = Math.floor(num(a)), th = n + 3 - (D(a).getUTCDay() + 6) % 7; return Math.floor((th - serial(toDate(th).getUTCFullYear(), 0, 1)) / 7) + 1; });
def('EDATE|date, months|Moves a date by months', ([a, n]) => addMonths(a, Math.trunc(num(n)))); def('EOMONTH|date, months|Last day of a month', ([a, n]) => addMonths(a, Math.trunc(num(n)), 1));
def('DAYS|end, start|Days between two dates', ([a, b]) => Math.floor(num(a)) - Math.floor(num(b)));
def('DATEDIF|start, end, unit|Difference in "D", "M" or "Y"', ([a, b, u]) => { const x = D(a), y = D(b), t = str(u).toUpperCase(); if (y < x) throw E.NUM; if (t === 'D') return Math.floor(num(b)) - Math.floor(num(a)); let m = (y.getUTCFullYear() - x.getUTCFullYear()) * 12 + y.getUTCMonth() - x.getUTCMonth(); if (y.getUTCDate() < x.getUTCDate()) m--; if (t === 'M') return m; if (t === 'Y') return Math.floor(m / 12); if (t === 'YM') return m % 12; throw E.NUM; });
def('NETWORKDAYS|start, end, [holidays]|Working days between dates', ([a, b, h]) => { let x = Math.floor(num(a)), y = Math.floor(num(b)); const s = x > y ? -1 : 1, H = holidays(h); if (s < 0) [x, y] = [y, x]; if (y - x > 4e5) throw E.NUM; let n = 0; for (; x <= y; x++) if (isWork(x, H)) n++; return n * s; });
def('WORKDAY|start, days, [holidays]|Date after a number of working days', ([a, n, h]) => { let x = Math.floor(num(a)), k = Math.trunc(num(n)); const s = Math.sign(k), H = holidays(h); if (Math.abs(k) > 3e5) throw E.NUM; for (k = Math.abs(k); k > 0;) { x += s; if (isWork(x, H)) k--; } return x; });
def('DATEVALUE|text|Turns text into a date', ([a]) => { const p = parseInput(str(a)); if (typeof p.v !== 'number' || !isDateFmt(p.nf)) throw E.VAL; return Math.floor(p.v); });
def('VLOOKUP|value, table, column, [approximate]|Looks down the first column (use FALSE for an exact match)', ([v, t, c, a]) => { t = asArr(t); const j = Math.trunc(num(c)) - 1; if (j < 0) throw E.VAL; if (j >= t.w) throw E.REF; return t.get(lookup(v, t.h, i => t.get(i, 0), a === undefined || (a !== null && bool(a)) ? 1 : 0), j); });
def('HLOOKUP|value, table, row, [approximate]|Looks along the first row', ([v, t, r, a]) => { t = asArr(t); const j = Math.trunc(num(r)) - 1; if (j < 0) throw E.VAL; if (j >= t.h) throw E.REF; return t.get(j, lookup(v, t.w, i => t.get(0, i), a === undefined || (a !== null && bool(a)) ? 1 : 0)); });
def('XLOOKUP|value, lookup_range, return_range, [if_missing], [match_mode]|Finds a value and returns the matching one', (a, c) => { const L = asArr(a[1](c)), R = asArr(a[2](c)), col = L.w === 1, n = col ? L.h : L.w; if (n !== (col ? R.h : R.w)) throw E.VAL; const m = a[4] ? num(a[4](c)) : 0; let i; try { i = lookup(a[0](c), n, i => col ? L.get(i, 0) : L.get(0, i), m === 2 ? 0 : -m); } catch (e) { if (e !== E.NA || !a[3]) throw e; const d = a[3](c); if (d === null) throw e; return d; } return col ? R.get(i, 0) : R.get(0, i); }, 1);
def('MATCH|value, range, [type]|Position of a value (type 0: exact)', ([v, a, t]) => { a = asArr(a); const col = a.w === 1; if (!col && a.h !== 1) throw E.NA; return lookup(v, col ? a.h : a.w, i => col ? a.get(i, 0) : a.get(0, i), Math.sign(opt(t, 1))) + 1; });
def('INDEX|range, row, [column]|Value at a position', ([a, r, c]) => { a = asArr(a); let i = num(r), j = opt(c, a.h === 1 ? 0 : 1); if (c === undefined && a.h === 1 && a.w > 1) { j = i; i = 1; } if (!i && a.h === 1) i = 1; if (!j && a.w === 1) j = 1; if (i > a.h || j > a.w || i < 0 || j < 0) throw E.REF; if (!i) return new Arr(a.h, 1, x => a.get(x, j - 1)); if (!j) return new Arr(1, a.w, (_, y) => a.get(i - 1, y)); return a.get(i - 1, j - 1); });
def('ROW|[reference]|Row number', ([a], c) => a instanceof Rng ? a.r1 + 1 : c.r + 1); def('COLUMN|[reference]|Column number', ([a], c) => a instanceof Rng ? a.c1 + 1 : c.c + 1);
def('ROWS|range|Number of rows', ([a]) => asArr(a).h); def('COLUMNS|range|Number of columns', ([a]) => asArr(a).w);
const test = f => (a, c) => { let v; try { v = one(a[0](c)); } catch (e) { if (!(e instanceof XErr)) throw e; v = e; } return f(v); };
def('ISBLANK|value|Is the cell empty?', test(v => v === null), 1); def('ISNUMBER|value|Is it a number?', test(v => typeof v === 'number'), 1); def('ISTEXT|value|Is it text?', test(v => typeof v === 'string'), 1); def('ISLOGICAL|value|Is it TRUE or FALSE?', test(v => typeof v === 'boolean'), 1);
def('ISERROR|value|Is it an error?', test(v => v instanceof XErr), 1); def('ISNA|value|Is it #N/A?', test(v => v instanceof XErr && v.e === '#N/A'), 1);
def('ISEVEN|number|Is it even?', ([a]) => Math.trunc(num(a)) % 2 === 0); def('ISODD|number|Is it odd?', ([a]) => Math.trunc(num(a)) % 2 !== 0); def('NA||The error #N/A', () => { throw E.NA; });
def('PMT|rate, periods, present_value, [future_value], [type]|Loan payment per period', ([r, n, p, f, t]) => fin(pmt(num(r), num(n), num(p), opt(f, 0), opt(t, 0))));
def('IPMT|rate, period, periods, present_value|Interest part of a payment', ([r, k, n, p]) => { r = num(r); return fin(fvf(r, num(k) - 1, pmt(r, num(n), num(p)), num(p)) * r); });
def('PPMT|rate, period, periods, present_value|Principal part of a payment', ([r, k, n, p]) => { r = num(r); const m = pmt(r, num(n), num(p)); return fin(m - fvf(r, num(k) - 1, m, num(p)) * r); });
def('FV|rate, periods, payment, [present_value], [type]|Future value', ([r, n, p, v, t]) => fin(fvf(num(r), num(n), num(p), opt(v, 0), opt(t, 0))));
def('PV|rate, periods, payment, [future_value], [type]|Present value', ([r, n, p, f, t]) => { r = num(r); n = num(n); p = num(p); f = opt(f, 0); return fin(r === 0 ? -(f + p * n) : -(f + p * (1 + r * opt(t, 0)) * ((1 + r) ** n - 1) / r) / (1 + r) ** n); });
def('NPER|rate, payment, present_value, [future_value]|Number of periods', ([r, p, v, f]) => { r = num(r); p = num(p); v = num(v); f = opt(f, 0); return fin(r === 0 ? -(v + f) / p : Math.log((p - f * r) / (p + v * r)) / Math.log(1 + r)); });
def('RATE|periods, payment, present_value, [future_value]|Interest rate per period', ([n, p, v, f]) => { n = num(n); p = num(p); v = num(v); f = opt(f, 0); return solve(r => v * (1 + r) ** n + (Math.abs(r) < 1e-12 ? p * n : p * ((1 + r) ** n - 1) / r) + f, .05); });
def('NPV|rate, value1, [value2…]|Net present value', ([r, ...a]) => { r = num(r); return fin(sum(nums(a).map((x, i) => x / (1 + r) ** (i + 1)))); });
def('IRR|range, [guess]|Internal rate of return', ([a, g]) => { const n = nums([a]); if (!n.some(x => x > 0) || !n.some(x => x < 0)) throw E.NUM; return solve(r => n.reduce((s, x, i) => s + x / (1 + r) ** i, 0), opt(g, .1)); });

/* ---------- document model: load, serialize, change, undo ---------- */
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
const DEF_W = 100, DEF_H = 25;
function newSheet(name, o = {}) { return { name, rows: 1000, cols: 26, fr: 0, fc: 0, cells: new Map(), styles: new Map(), colW: new Map(), rowH: new Map(), filter: null, gantt: null, cache: new Map(), busy: new Set(), used: null, geo: null, view: { r: 0, c: 0, hr: 0, hc: 0, x: 0, y: 0 }, ...o }; }
const parseA1 = s => { const m = /^\$?([A-Z]{1,3})\$?(\d{1,7})(?::\$?([A-Z]{1,3})\$?(\d{1,7}))?$/i.exec(s.trim()); if (!m) return null; const a = { r: m[2] - 1, c: colNum(m[1]) }, b = m[3] ? { r: m[4] - 1, c: colNum(m[3]) } : a;
  if (Math.min(a.r, b.r) < 0 || Math.max(a.r, b.r) >= MAXR || Math.max(a.c, b.c) >= COLS) return null; return { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) }; };
const boxA1 = b => addr(b.r1, b.c1) + (b.r1 === b.r2 && b.c1 === b.c2 ? '' : ':' + addr(b.r2, b.c2));

function fromJSON(j) {
  if (!j || j.format !== 'onesheet/workbook' || !Array.isArray(j.sheets) || !j.sheets.length) throw Error('This is not a Onesheet workbook.');
  if (j.version > 1) throw Error('This workbook was made by a newer version of Onesheet.');
  const names = new Set(), D = { id: String(j.id || uid()), title: String(j.title || 'Untitled'), saved: j.saved || '', active: 0, sheets: [] };
  for (const s of j.sheets) {
    let name = String(s.name || 'Sheet').slice(0, 60), base = name, n = 2; while (names.has(name.toLowerCase())) name = base + ' ' + n++; names.add(name.toLowerCase());
    const S = newSheet(name), int = (v, d, m) => Math.min(m, Math.max(1, v | 0 || d));
    S.rows = int(s.rows, 1000, MAXR); S.cols = int(s.cols, 26, COLS); S.fr = Math.max(0, (s.freeze || [])[0] | 0); S.fc = Math.max(0, (s.freeze || [])[1] | 0);
    for (const a in s.cells || {}) { const p = parseA1(a), v = s.cells[a]; if (!p || !['string', 'number', 'boolean'].includes(typeof v) || v === '') continue; S.cells.set(K(p.r1, p.c1), v); S.rows = Math.max(S.rows, p.r1 + 1); S.cols = Math.max(S.cols, p.c1 + 1); }
    for (const [a, st] of s.styles || []) { const p = parseA1(a); if (!p || !st || typeof st !== 'object') continue; const o = Object.freeze({ ...st }); for (let r = p.r1; r <= Math.min(p.r2, S.rows - 1); r++) for (let c = p.c1; c <= Math.min(p.c2, S.cols - 1); c++) S.styles.set(K(r, c), o); }
    for (const c in s.colW || {}) if (/^[A-Z]{1,3}$/.test(c)) S.colW.set(colNum(c), Math.max(20, +s.colW[c] || DEF_W));
    for (const r in s.rowH || {}) if (r > 0) S.rowH.set(r - 1, Math.max(12, +s.rowH[r] || DEF_H));
    if (s.filter && parseA1(s.filter.range || '')) { const h = {}; for (const c in s.filter.hide || {}) h[colNum(c)] = s.filter.hide[c].map(String); S.filter = { ...parseA1(s.filter.range), hide: h }; }
    if (s.gantt && typeof s.gantt === 'object') { const x = s.gantt, c = v => typeof v === 'string' && /^[A-Z]{1,3}$/i.test(v) ? colNum(v) : -1, G = { r: int(x.header, 1, MAXR) - 1, task: c(x.task), start: c(x.start), end: c(x.end), days: c(x.days), prog: c(x.progress), dep: c(x.depends), id: c(x.id), zoom: /^(day|week|month)$/.test(x.zoom) ? x.zoom : 'week', show: x.show !== false, push: x.push !== false, w: +x.width || .5 }; if (G.start >= 0) S.gantt = G; }
    D.sheets.push(S);
  }
  D.active = Math.min(D.sheets.length - 1, Math.max(0, j.active | 0)); return D;
}
function stylesOut(S) { // [["A1:C1",{…}],…]: runs down each column, then merged across
  const by = new Map(); for (const k of [...S.styles.keys()].sort((a, b) => a - b)) { const c = kc(k); if (!by.has(c)) by.set(c, []); by.get(c).push(k); }
  const runs = [], js = new Map(), J = s => { let x = js.get(s); if (!x) js.set(s, x = JSON.stringify(s)); return x; };
  for (const c of [...by.keys()].sort((a, b) => a - b)) { let cur = null; for (const k of by.get(c)) { const r = kr(k), j = J(S.styles.get(k)); if (cur && cur.j === j && cur.r2 === r - 1) cur.r2 = r; else runs.push(cur = { r1: r, r2: r, c1: c, c2: c, j }); } }
  const open = new Map(), out = [];
  for (const u of runs) { const key = u.r1 + ':' + u.r2 + u.j, p = open.get(key); if (p && p.c2 === u.c1 - 1) p.c2 = u.c1; else { open.set(key, u); out.push(u); } }
  return out.map(u => [boxA1(u), JSON.parse(u.j)]);
}
function serialize(D = doc) { // one spreadsheet row per line, so diffs and scripts stay simple
  const q = JSON.stringify, sheets = D.sheets.map(S => {
    const rows = new Map(); for (const k of [...S.cells.keys()].sort((a, b) => a - b)) { const r = kr(k); if (!rows.has(r)) rows.set(r, []); rows.get(r).push(q(addr(r, kc(k))) + ':' + q(S.cells.get(k))); }
    const f = S.filter, head = { name: S.name, rows: S.rows, cols: S.cols };
    if (S.fr || S.fc) head.freeze = [S.fr, S.fc];
    if (S.colW.size) head.colW = Object.fromEntries([...S.colW].sort((a, b) => a[0] - b[0]).map(([c, w]) => [colName(c), w])); if (S.rowH.size) head.rowH = Object.fromEntries([...S.rowH].map(([r, h]) => [r + 1, h]));
    if (f) head.filter = { range: boxA1(f), hide: Object.fromEntries(Object.entries(f.hide).map(([c, v]) => [colName(+c), v])) };
    if (S.gantt) { const G = S.gantt, o = { header: G.r + 1 }; for (const [k, n] of [['task', 'task'], ['start', 'start'], ['end', 'end'], ['days', 'days'], ['prog', 'progress'], ['dep', 'depends'], ['id', 'id']]) if (G[k] >= 0) o[n] = colName(G[k]); head.gantt = { ...o, zoom: G.zoom, show: G.show, push: G.push, width: G.w }; }
    return q(head).slice(0, -1) + ',\n"cells":{' + (rows.size ? '\n' + [...rows.values()].map(r => r.join(',')).join(',\n') + '\n' : '') + '},\n"styles":[' + stylesOut(S).map(x => '\n' + q(x)).join(',') + ']}';
  });
  const h = q({ format: 'onesheet/workbook', version: 1, id: D.id, title: D.title, saved: D.saved, active: D.active });
  return (h.slice(0, -1) + ',"sheets":[\n' + sheets.join(',\n') + '\n]}').replace(/</g, '\\u003c');
}

let tx = null, undo = [], redo = [];
const cur = () => doc.sheets[doc.active];
function put(m, k, v) { const o = m.get(k); if (o === v) return; tx.push([m, k, o, v]); v === undefined ? m.delete(k) : m.set(k, v); }
function prop(o, k, v) { if (o[k] === v) return; tx.push([o, k, o[k], v]); o[k] = v; }
function replay(ops, back) { for (let i = 0; i < ops.length; i++) { const [m, k, o, n] = ops[back ? ops.length - 1 - i : i], v = back ? o : n; if (m instanceof Map) v === undefined ? m.delete(k) : m.set(k, v); else m[k] = v; } }
function act(fn) { // every change goes through here, as one undo step
  if (tx) return fn();
  const before = { a: doc.active, v: { ...cur().view } }; tx = [];
  try { fn(); } catch (e) { replay(tx, true); tx = null; refresh(); throw e; }
  const ops = tx; tx = null; if (!ops.length) return refresh();
  undo.push({ ops, before, after: { a: doc.active, v: { ...cur().view } } }); if (undo.length > 300) undo.shift(); redo = []; changed();
}
function step(from, to, back) { const u = from.pop(); if (!u) return; replay(u.ops, back); to.push(u); const s = back ? u.before : u.after; doc.active = Math.min(s.a, doc.sheets.length - 1); const x = cur().view; Object.assign(x, s.v, { x: x.x, y: x.y }); changed(); reveal(); }

const setCell = (S, r, c, v) => { if (r >= S.rows) prop(S, 'rows', Math.min(MAXR, r + 1)); if (c >= S.cols) prop(S, 'cols', Math.min(COLS, c + 1)); put(S.cells, K(r, c), v); };
const styleOf = (S, r, c) => S.styles.get(K(r, c));
const stylePool = new Map();
function setStyle(S, r, c, patch, whole) { const o = whole ? { ...patch } : { ...styleOf(S, r, c), ...patch }; for (const k in o) if (o[k] === undefined || o[k] === null || o[k] === false || o[k] === '') delete o[k];
  const ks = Object.keys(o).sort(); if (!ks.length) return put(S.styles, K(r, c), undefined); const j = JSON.stringify(ks.map(k => [k, o[k]])); let p = stylePool.get(j); if (!p) stylePool.set(j, p = Object.freeze(o)); put(S.styles, K(r, c), p); }

const eachFormula = fn => { for (const S of doc.sheets) for (const [k, v] of [...S.cells]) if (isF(v)) { const n = fn(v, S, k); if (n !== v) put(S.cells, k, n); } };
/* n > 0 inserts before `at`, n < 0 deletes -n rows/columns starting at `at` */
function insDel(S, axis, at, n) {
  const row = axis === 'r', lim = row ? 'rows' : 'cols', del = n < 0 ? -n : 0, end = at + del;
  if (del >= S[lim]) return toast('A sheet needs at least one ' + (row ? 'row' : 'column') + '.');
  if (S[lim] + n > (row ? MAXR : COLS)) return toast('The sheet is at its size limit.');
  const mv = i => del ? (i < at ? i : i < end ? -1 : i - del) : i >= at ? i + n : i;
  const span = (a, b) => { if (!del) return [mv(a), mv(b)]; const x = a < at ? a : a < end ? at : a - del, y = b < at ? b : b < end ? at - 1 : b - del; return y < x ? null : [x, y]; };
  eachFormula((f, W) => rewrite(f, k => {
    if ((k.sheet == null ? W : findSheet(k.sheet)) !== S || k.kind === (row ? 'cols' : 'rows')) return undefined;
    const lo = k.a[axis] <= k.b[axis] ? k.a : k.b, hi = lo === k.a ? k.b : k.a, s = span(lo[axis], k.kind === 'cell' ? lo[axis] : hi[axis]);
    if (!s) return null; if (k.kind !== 'cell') hi[axis] = s[1]; lo[axis] = s[0]; return k;
  }));
  const remap = m => { const o = new Map(); for (const [k, v] of m) { const i = mv(row ? kr(k) : kc(k)); if (i >= 0) o.set(row ? K(i, kc(k)) : K(kr(k), i), v); } return o; };
  const cells = remap(S.cells), styles = remap(S.styles);
  if (n > 0 && at > 0) for (const [k, v] of S.styles) if ((row ? kr(k) : kc(k)) === at - 1) for (let i = 0; i < n; i++) styles.set(row ? K(at + i, kc(k)) : K(kr(k), at + i), v); // new lines look like their neighbour
  prop(S, 'cells', cells); prop(S, 'styles', styles);
  const sz = row ? 'rowH' : 'colW', o = new Map(); for (const [i, v] of S[sz]) if (mv(i) >= 0) o.set(mv(i), v); prop(S, sz, o);
  const fz = row ? 'fr' : 'fc'; if (S[fz] > at) prop(S, fz, del ? Math.max(at, S[fz] - del) : S[fz] + n);
  if (S.filter) { const f = S.filter, s = row ? span(f.r1, f.r2) : span(f.c1, f.c2), gone = row && del && f.r1 >= at && f.r1 < end;
    if (!s || gone) prop(S, 'filter', null); else { const h = {}; for (const c in f.hide) { const x = row ? +c : mv(+c); if (x >= 0) h[x] = f.hide[c]; } prop(S, 'filter', row ? { ...f, r1: s[0], r2: s[1], hide: h } : { ...f, c1: s[0], c2: s[1], hide: h }); } }
  if (S.gantt) { const G = { ...S.gantt }; if (row) G.r = mv(G.r); else for (const k of ['task', 'start', 'end', 'days', 'prog', 'dep', 'id']) if (G[k] >= 0) G[k] = mv(G[k]); prop(S, 'gantt', G.r < 0 || G.start < 0 ? null : G); }
  prop(S, lim, S[lim] + n);
}
function renameSheet(S, name) {
  name = name.trim().slice(0, 60); if (!name || name === S.name) return true; const o = findSheet(name);
  if (o && o !== S) { toast('There is already a sheet called “' + name + '”.'); return false; } if (/[[\]*?:/\\]/.test(name)) { toast('Sheet names cannot contain [ ] * ? : / or \\'); return false; }
  act(() => { const old = S.name.toLowerCase(); eachFormula(f => rewrite(f, k => { if (k.sheet == null || k.sheet.toLowerCase() !== old) return undefined; k.sheet = name; return k; })); prop(S, 'name', name); }); return true;
}
const freeName = b => { let n = b, i = 2; while (findSheet(n)) n = b + ' ' + i++; return n; };
/* moves a block (cut and paste): formulas that pointed at it follow it */
function moveBlock(S, b, T, r0, c0) {
  const dr = r0 - b.r1, dc = c0 - b.c1, inB = (r, c) => r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2, items = [];
  eachFormula((f, W, key) => { const moving = W === S && inB(kr(key), kc(key)), home = moving ? T : W; return rewrite(f, k => {
    const R = k.sheet == null ? W : findSheet(k.sheet);
    if (R === S && (k.kind === 'cell' || k.kind === 'range') && inB(k.a.r, k.a.c) && inB(k.b.r, k.b.c)) { for (const p of k.kind === 'cell' ? [k.a] : [k.a, k.b]) { p.r += dr; p.c += dc; } if (S !== T || k.sheet != null) k.sheet = home === T && S !== T ? null : T.name; return k; }
    if (moving && S !== T && k.sheet == null) { k.sheet = S.name; return k; } return undefined; }); });
  for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) { const k = K(r, c); items.push([r, c, S.cells.get(k), S.styles.get(k)]); put(S.cells, k, undefined); put(S.styles, k, undefined); }
  for (const [r, c, v, s] of items) { setCell(T, r + dr, c + dc, v); put(T.styles, K(r + dr, c + dc), s); }
}
function sortRows(S, b, col, desc) {
  const rows = []; for (let r = b.r1; r <= b.r2; r++) { const v = getVal(S, r, col); rows.push({ r, v: v instanceof XErr ? v.e : v, cells: [], n: 0 }); }
  for (const o of rows) for (let c = b.c1; c <= b.c2; c++) { const k = K(o.r, c), v = S.cells.get(k); o.cells.push([v, S.styles.get(k)]); }
  const blank = o => o.v === null || o.v === ''; rows.sort((x, y) => blank(x) - blank(y) || (blank(x) ? 0 : (desc ? -1 : 1) * (typeof x.v === 'string' && typeof y.v === 'string' ? x.v.localeCompare(y.v, undefined, { numeric: true, sensitivity: 'base' }) : cmp(x.v, y.v))) || x.r - y.r);
  rows.forEach((o, i) => { const r = b.r1 + i; o.cells.forEach(([v, s], j) => { const k = K(r, b.c1 + j); put(S.cells, k, isF(v) ? shiftF(v, r - o.r, 0) : v); put(S.styles, k, s); }); });
}
function region(S, r, c) { // the block of filled cells around a cell
  let b = { r1: r, r2: r, c1: c, c2: c }; const U = used(S), has = (r1, c1, r2, c2) => { for (let i = Math.max(0, r1); i <= Math.min(r2, U.r); i++) for (let j = Math.max(0, c1); j <= Math.min(c2, U.c); j++) if (S.cells.has(K(i, j))) return true; return false; };
  for (let go = true; go;) { go = false; if (b.r1 > 0 && has(b.r1 - 1, b.c1 - 1, b.r1 - 1, b.c2 + 1)) { b.r1--; go = true; } if (has(b.r2 + 1, b.c1 - 1, b.r2 + 1, b.c2 + 1)) { b.r2++; go = true; } if (b.c1 > 0 && has(b.r1 - 1, b.c1 - 1, b.r2 + 1, b.c1 - 1)) { b.c1--; go = true; } if (has(b.r1 - 1, b.c2 + 1, b.r2 + 1, b.c2 + 1)) { b.c2++; go = true; } }
  b.r2 = Math.min(b.r2, S.rows - 1); b.c2 = Math.min(b.c2, S.cols - 1); return b;
}
function hasHeader(S, b) { if (b.r2 <= b.r1) return false; let diff = false; for (let c = b.c1; c <= b.c2; c++) { const h = getVal(S, b.r1, c); if (h !== null && typeof h !== 'string') return false; const x = getVal(S, b.r1 + 1, c), s = styleOf(S, b.r1, c), t = styleOf(S, b.r1 + 1, c); if (h !== null && ((x !== null && typeof x !== 'string') || (s && s.b && !(t && t.b)))) diff = true; } return diff; }
function series(vals, n) { // continues a run of source cells by n cells
  const N = vals.length, out = [], nm = vals.every(v => typeof v.v === 'number'), dt = nm && vals.every(v => isDateFmt(v.nf));
  if (nm && (N > 1 || dt)) {
    if (dt && N > 1) { const p = vals.map(v => toDate(v.v)), mo = p.map(d => d.getUTCFullYear() * 12 + d.getUTCMonth()), g = mo[1] - mo[0]; if (g && p.every((d, i) => d.getUTCDate() === p[0].getUTCDate() && (!i || mo[i] - mo[i - 1] === g))) { for (let i = 1; i <= n; i++) out.push(addMonths(vals[N - 1].v, g * i)); return out; } }
    const s = N > 1 ? vals[1].v - vals[0].v : 1; if (vals.every((v, i) => !i || Math.abs(v.v - vals[i - 1].v - s) < 1e-9)) { for (let i = 1; i <= n; i++) out.push(+(vals[N - 1].v + s * i).toPrecision(14)); return out; }
  }
  for (const L of [MONTHS, DAYS, MONTHS.map(m => m.slice(0, 3)), DAYS.map(d => d.slice(0, 3))]) { const ix = vals.map(v => L.indexOf(v.v)); if (ix.every(i => i >= 0)) { const s = N > 1 ? ix[1] - ix[0] : 1; for (let i = 1; i <= n; i++) out.push(L[(((ix[N - 1] + s * i) % L.length) + L.length) % L.length]); return out; } }
  const m = vals.map(v => typeof v.v === 'string' && !isF(v.v) ? /^(.*?)(\d{1,9})$/.exec(v.v) : null);
  if (m.every(x => x && x[1] && x[1] === m[0][1])) { const s = N > 1 ? m[1][2] - m[0][2] : 1; if (m.every((x, i) => !i || x[2] - m[i - 1][2] === s)) { for (let i = 1; i <= n; i++) out.push(m[0][1] + String(Math.max(0, +m[N - 1][2] + s * i)).padStart(m[0][2][0] === '0' ? m[0][2].length : 0, '0')); return out; } }
  return null;
}
function fill(S, src, dst) { // dst contains src and extends it in one direction
  const down = dst.r2 > src.r2, up = dst.r1 < src.r1, vert = down || up, back = up || dst.c1 < src.c1;
  const L = vert ? src.r2 - src.r1 + 1 : src.c2 - src.c1 + 1, n = (vert ? dst.r2 - dst.r1 : dst.c2 - dst.c1) + 1 - L;
  for (let x = vert ? src.c1 : src.r1; x <= (vert ? src.c2 : src.r2); x++) {
    const at = i => vert ? [src.r1 + i, x] : [x, src.c1 + i], ids = [...Array(L).keys()]; if (back) ids.reverse();
    const vals = ids.map(i => { const [r, c] = at(i), s = styleOf(S, r, c); return { v: S.cells.get(K(r, c)), nf: s && s.nf, r, c, s }; }), ser = series(vals, n);
    for (let i = 0; i < n; i++) { const [r, c] = at(back ? -1 - i : L + i), o = vals[i % L]; setCell(S, r, c, ser ? ser[i] : isF(o.v) ? shiftF(o.v, r - o.r, c - o.c) : o.v); put(S.styles, K(r, c), o.s); }
  }
}
function toCSV(S, sep = ',') { const U = used(S), o = []; for (let r = 0; r <= U.r; r++) { const l = []; for (let c = 0; c <= U.c; c++) { const s = show(getVal(S, r, c), styleOf(S, r, c)); l.push(/["\n\r]/.test(s) || s.includes(sep) ? '"' + s.replace(/"/g, '""') + '"' : s); } o.push(l.join(sep)); } return o.join('\r\n'); }
function parseDelim(t, sep) { const rows = [[]]; let i = 0, f = '', q = false; t = t.replace(/^\ufeff/, '');
  for (; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"' && f === '') q = true; else if (c === sep) { rows[rows.length - 1].push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; rows[rows.length - 1].push(f); f = ''; rows.push([]); } else f += c; }
  rows[rows.length - 1].push(f); const l = rows[rows.length - 1]; if (rows.length > 1 && l.length === 1 && l[0] === '') rows.pop(); return rows; }
/* typed or pasted text into a cell; "=" starts a formula, a leading ' keeps text as it is */
function enter(S, r, c, text, plainFormula) {
  const st = styleOf(S, r, c) || {}; let v, nf;
  if (text === '') return setCell(S, r, c, undefined);
  if (text[0] === "'") { const t = text.slice(1); v = t && /^[=']/.test(t) ? "'" + t : t; if (v && typeof parseInput(v).v !== 'string') v = t; if (v === '') v = undefined; }
  else if (isTextFmt(st.nf)) v = /^[=']/.test(text) ? "'" + text : text;
  else if (text[0] === '=' && text.length > 1 && !plainFormula) { v = tidy(text); if (!st.nf) nf = inheritNf(S, v); }
  else { const p = parseInput(text); v = p.v; nf = p.nf; if (typeof v === 'string' && /^['=]/.test(v)) v = "'" + v; if (typeof v === 'number' && !p.nf && st.nf && /%/.test(st.nf)) v = +(v / 100).toPrecision(15); }
  setCell(S, r, c, v); if (nf && (!st.nf || (isDateFmt(nf) !== isDateFmt(st.nf)))) setStyle(S, r, c, { nf });
}
function inheritNf(S, f) { const T = tokens(f.slice(1)), fn = T.filter(k => k.t === 'fn').map(k => k.x);
  if (/^=(TODAY|DATE|EDATE|EOMONTH|WORKDAY|DATEVALUE)\(/.test(f)) return 'yyyy-mm-dd'; if (/^=NOW\(\)/.test(f)) return 'yyyy-mm-dd hh:mm';
  if (fn.some(x => !/^(SUM|SUMIFS?|AVERAGE|AVERAGEIFS?|MIN|MAX|MEDIAN|ROUND|ABS|IF|IFERROR)$/.test(x)) || T.some(k => /^[/^&]$/.test(k.x))) return;
  const k = T.find(k => k.t === 'ref'), R = k && (k.sheet == null ? S : findSheet(k.sheet)), s = R && styleOf(R, k.kind === 'cols' ? 1 : k.a.r, k.a.c); if (s && s.nf && !isTextFmt(s.nf) && !(isDateFmt(s.nf) && (fn.length ? !/^(MIN|MAX)$/.test(fn[0]) : T.some(k => k.t === 'op')))) return s.nf; }
function editText(S, r, c) { const v = S.cells.get(K(r, c)), st = styleOf(S, r, c); if (v === undefined) return ''; if (isF(v)) return v;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') { if (st && isDateFmt(st.nf)) { const f = v % 1, d = v >= 1; return fmtCode(v, (d ? 'yyyy-mm-dd' : '') + (d && f ? ' ' : '') + (f || !d ? (Math.round(f * 86400) % 60 ? 'hh:mm:ss' : 'hh:mm') : '')); } if (st && /%/.test(st.nf || '')) return general(+(v * 100).toPrecision(15)) + '%'; return String(v); }
  const t = lit(v); return !isTextFmt(st && st.nf) && (/^['=]/.test(t) || typeof parseInput(t).v !== 'string') ? "'" + t : t; }

/* ---------- .xlsx in and out, without a library ---------- */
const COLORS = { // name: [light text, light fill, dark text, dark fill]
  gray: ['#6b6f76', '#eceef0', '#a4a8ae', '#33363a'], red: ['#c2372f', '#fbe3e0', '#f0877d', '#532a28'], orange: ['#b85a0c', '#fde8d3', '#e89b58', '#523319'], yellow: ['#8f6a00', '#fbf0c4', '#dcb94c', '#4a3d14'],
  green: ['#22774a', '#dcf1e2', '#72c493', '#1f412e'], blue: ['#1f69b3', '#dceafa', '#7db3ea', '#1c3a58'], purple: ['#7a4bb0', '#ebe2f7', '#b897e0', '#3c2e52'], pink: ['#b53a78', '#fae1ed', '#e58bb7', '#502a3e'],
};
const colorHex = (c, fill, dark) => COLORS[c] ? COLORS[c][(dark ? 2 : 0) + (fill ? 1 : 0)] : /^#[0-9a-f]{6}$/i.test(c || '') ? c : null;
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c; } return t; })();
const crc32 = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
async function pipe(b, S) { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(S)).arrayBuffer()); }
async function zip(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), raw = enc.encode(text), data = await pipe(raw, new CompressionStream('deflate-raw')), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46)), crc = crc32(raw);
    h.setUint32(0, 0x04034b50, true); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true);
    [[h, 4], [c, 6]].forEach(([v, o]) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 4, 8, true); v.setUint16(o + 8, 0x5a21, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, raw.length, true); v.setUint16(o + 22, n.length, true); });
    c.setUint32(42, off, true); parts.push(h, n, data); cen.push(c, n); off += 30 + n.length + data.length;
  }
  const size = cen.reduce((a, x) => a + x.byteLength, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, e], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf); let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw Error('This is not a valid .xlsx file.');
  const out = {}, dec = new TextDecoder(); let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) { const m = v.getUint16(p + 10, true), cs = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), lo = v.getUint32(p + 42, true), name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    const st = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), d = u8.subarray(st, st + cs); out[name.replace(/^\//, '')] = async () => dec.decode(m ? await pipe(d, new DecompressionStream('deflate-raw')) : d);
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); }
  return out;
}
const X = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '');
const mixWhite = (h, k) => '#' + [1, 3, 5].map(i => Math.round(255 - (255 - parseInt(h.slice(i, i + 2), 16)) * k).toString(16).padStart(2, '0')).join('');
/* The Gantt chart as an Excel sheet: cells linked to the task table, with bars drawn by conditional formatting, so it follows date changes in Excel */
function ganttXml(S, src, H, NS, sid, dxf) {
  const G = S.gantt, R = gRead(S), T0 = [...R.values()]; if (!T0.length) return null;
  const last = Math.min(S.rows - 1, Math.max(...R.keys()) + 20), ref = (c, r) => `${src}!${addr(r, c)}`, lo = Math.min(...T0.map(t => t.s)), hi = Math.max(...T0.map(t => t.e)), day0 = lo - (toDate(lo).getUTCDay() + 6) % 7;
  const u = hi - day0 > 186 ? 7 : 1, grp = u === 1 ? 7 : 4, n = Math.min(728, Math.ceil(((hi - day0) / u + (u === 1 ? 28 : 8)) / grp) * grp), C0 = 6, F0 = 4, end = F0 + last - G.r - 1, green = '#157a5b';
  const st = { title: { b: true, fs: 20 }, note: { c: 'gray' }, head: { b: true, bg: 'green', bb: 1 }, headr: { b: true, bg: 'green', bb: 1, al: 'center' }, wk: { b: true, bg: 'green', al: 'left', nf: 'd mmm yyyy', fs: 11 }, d: { bg: 'green', bb: 1, al: 'center', nf: 'd', fs: 9 }, date: { nf: 'd mmm yyyy', al: 'left' }, pct: { nf: '0%', al: 'center' }, ms: { al: 'center', c: green, fs: 12 } }, colored = new Map();
  const cell = (r, c, f, v, s) => `<c r="${addr(r, c)}"${s ? ` s="${sid(s)}"` : ''}${typeof v === 'string' ? (f ? ' t="str"' : ' t="inlineStr"') : typeof v === 'boolean' ? ' t="b"' : ''}>${f ? `<f>${X(f)}</f>` : ''}${typeof v === 'string' && !f ? `<is><t>${X(v)}</t></is>` : `<v>${X(typeof v === 'boolean' ? +v : v)}</v>`}</c>`;
  const row = (r, cs, h) => `<row r="${r + 1}"${h ? ` ht="${h}" customHeight="1"` : ''}>${cs.join('')}</row>`, cols = [...Array(n).keys()], starts = `${src}!$${colName(G.start)}$${G.r + 2}:$${colName(G.start)}$${last + 1}`, merges = [];
  const wk = cols.map(i => { if (i % grp) return `<c r="${addr(2, C0 + i)}" s="${sid(st.wk)}"/>`; merges.push(boxA1({ r1: 2, r2: 2, c1: C0 + i, c2: C0 + i + grp - 1 })); return cell(2, C0 + i, addr(3, C0 + i), day0 + i * u, st.wk); });
  const head = ['Task', 'Start', 'End', 'Done', 'Depends on', 'Milestone'].map((h, c) => cell(3, c, '', h, c === 3 ? st.headr : st.head)), rows = [row(0, [cell(0, 0, '', S.name + ': Gantt chart', st.title)], 30), row(1, [cell(1, 0, '', 'Drawn from the ' + S.name + ' sheet. Change dates there and the bars follow.', st.note)]), row(2, [...head.map((_, c) => `<c r="${addr(2, c)}" s="${sid(st.head)}"/>`), ...wk]), row(3, [...head, ...cols.map(i => cell(3, C0 + i, i ? `${addr(3, C0 + i - 1)}+${u}` : `INT(MIN(${starts}))-WEEKDAY(MIN(${starts}),2)+1`, day0 + i * u, st.d))])];
  for (let r = G.r + 1; r <= last; r++) {
    const t = R.get(r), y = F0 + r - G.r - 1, N = y + 1, txt = c => c < 0 ? null : getVal(S, r, c), link = c => c < 0 ? null : [`IF(${ref(c, r)}="","",${ref(c, r)})`, (v => v === null || v instanceof XErr ? '' : v)(txt(c))], E1 = G.end >= 0 && `ISNUMBER(${ref(G.end, r)})`, D1 = G.days >= 0 && `N(${ref(G.days, r)})`;
    const days = D1 ? `IF(${D1}>0,B${N}+ROUNDUP(${D1},0)-1,B${N})` : `B${N}`, endF = `IF(B${N}="","",${E1 ? `IF(${E1},MAX(B${N},INT(${ref(G.end, r)})),${days})` : days})`, none = [E1 && `NOT(${E1})`, D1 && `${D1}<=0`].filter(Boolean), msF = `AND(B${N}<>"",${none.length ? `OR(AND(${none.join(',')})${D1 ? `,AND(ISNUMBER(${ref(G.days, r)}),${ref(G.days, r)}=0)` : ''})` : 'TRUE'})`, P = G.prog >= 0 && `N(${ref(G.prog, r)})`;
    const a = link(G.task), dep = link(G.dep), s = t && G.task >= 0 && styleOf(S, r, G.task), k = s && s.bg && (COLORS[s.bg] ? colorHex(s.bg, 0) : colorHex(s.bg, 1)); if (k) { if (!colored.has(k)) colored.set(k, { rows: [], ms: { ...st.ms, c: k } }); colored.get(k).rows.push(N); }
    rows.push(row(y, [...(a ? [cell(y, 0, ...a)] : []), cell(y, 1, `IF(ISNUMBER(${ref(G.start, r)}),INT(${ref(G.start, r)}),"")`, t ? t.s : '', st.date), cell(y, 2, endF, t ? t.e : '', st.date), cell(y, 3, P ? `IF(B${N}="","",MAX(0,MIN(1,IF(${P}>1,${P}/100,${P}))))` : `IF(B${N}="","",0)`, t ? t.p : '', st.pct), ...(dep ? [cell(y, 4, ...dep)] : []), cell(y, 5, msF, !!(t && t.ms)),
      ...cols.map(i => { const c = colName(C0 + i), d = day0 + i * u; return cell(y, C0 + i, `IF(AND($F${N},${c}$4<=$B${N},${c}$4+${u}>$B${N}),"\u25c6","")`, t && t.ms && d <= t.s && d + u > t.s ? '\u25c6' : '', k ? colored.get(k).ms : st.ms); })]));
  }
  const a = colName(C0), z = colName(C0 + n - 1), N = F0 + 1, box = `${a}${N}:${z}${end + 1}`, inBar = `$B${N}<>"",NOT($F${N}),${a}$4+${u - 1}>=$B${N},${a}$4<=$C${N}`; let pr = 1;
  const solid = h => dxf(`<dxf><fill><patternFill patternType="solid"><fgColor rgb="FF${h.slice(1).toUpperCase()}"/><bgColor rgb="FF${h.slice(1).toUpperCase()}"/></patternFill></fill></dxf>`), rule = (f, id, stop) => `<cfRule type="expression" dxfId="${id}" priority="${pr++}"${stop ? ' stopIfTrue="1"' : ''}><formula>${X(f)}</formula></cfRule>`, cf = (q, r) => `<conditionalFormatting sqref="${q}">${r.join('')}</conditionalFormatting>`;
  const now = rule(`AND(${a}$4<=TODAY(),${a}$4+${u}>TODAY())`, dxf('<dxf><border><left style="thin"><color rgb="FFC2372F"/></left></border></dxf>')), bars = (h, r) => [[h, `,${a}$4<$B${r}+($C${r}-$B${r}+1)*$D${r}`], [mixWhite(h, .4), '']].map(([c, more]) => rule(`AND(${inBar.replace(/(\$[BCF])\d+/g, '$1' + r)}${more})`, solid(c), true));
  const rules = cf(`${a}4:${z}${end + 1}`, [now]) + [...colored].flatMap(([h, o]) => o.rows.map(r => cf(`${a}${r}:${z}${r}`, bars(h, r)))).join('') + cf(box, [...bars(green, N), ...(u === 1 ? [rule(`WEEKDAY(${a}$4,2)>5`, solid('#f0f3f2'))] : [])]);
  const w = [150, 92, 92, 52, 170, 80].map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${((x - 5) / 7).toFixed(2)}" customWidth="1"${i === 5 || (i === 4 && G.dep < 0) ? ' hidden="1"' : ''}/>`).join('');
  return `${H}<worksheet ${NS}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="1" ySplit="4" topLeftCell="B5" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18.75"/><cols>${w}<col min="${C0 + 1}" max="${C0 + n}" width="2.9" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData><mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>${rules}<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}
const GKEYS = ['r', 'task', 'start', 'end', 'days', 'prog', 'dep', 'id'];
const NEWFN = /^(XLOOKUP|IFS|SWITCH|CONCAT|TEXTJOIN|MINIFS|MAXIFS|IFNA|DAYS|XOR|ISOWEEKNUM)$/;
async function toXlsx() {
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', RN = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PR = 'http://schemas.openxmlformats.org/package/2006';
  const pool = first => { const a = [first]; return [a, x => { let i = a.indexOf(x); if (i < 0) i = a.push(x) - 1; return i; }]; };
  const [fonts, fo] = pool('<font><sz val="11"/><name val="Calibri"/></font>'), [fills, fi] = pool('<fill><patternFill patternType="none"/></fill>'), [bords, bo] = pool('<border><left/><right/><top/><bottom/><diagonal/></border>'), [xfs, xf] = pool('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>'), nfs = [];
  fi('<fill><patternFill patternType="gray125"/></fill>'); const memo = new Map();
  const sid = s => { if (!s) return 0; if (memo.has(s)) return memo.get(s); const rgb = h => 'FF' + h.slice(1).toUpperCase(), c = colorHex(s.c, 0), b = colorHex(s.bg, 1);
    const F = fo('<font>' + (s.b ? '<b/>' : '') + (s.i ? '<i/>' : '') + (s.s ? '<strike/>' : '') + (s.u ? '<u/>' : '') + `<sz val="${s.fs ? Math.round(s.fs * 11 / 13) : 11}"/>` + (c ? `<color rgb="${rgb(c)}"/>` : '') + '<name val="Calibri"/></font>');
    const I = b ? fi(`<fill><patternFill patternType="solid"><fgColor rgb="${rgb(b)}"/><bgColor indexed="64"/></patternFill></fill>`) : 0, e = (n, k) => s[k] ? `<${n} style="thin"><color rgb="FF8A8F96"/></${n}>` : `<${n}/>`, B = bo('<border>' + e('left', 'bl') + e('right', 'br') + e('top', 'bt') + e('bottom', 'bb') + '<diagonal/></border>');
    let N = 0; if (s.nf) { N = nfs.indexOf(s.nf); if (N < 0) N = nfs.push(s.nf) - 1; N += 164; }
    const id = xf(`<xf numFmtId="${N}" fontId="${F}" fillId="${I}" borderId="${B}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${s.al ? ` horizontal="${s.al}"` : ''}${s.w ? ' wrapText="1"' : ''}/></xf>`); memo.set(s, id); return id; };
  const names = new Map(), seen = new Set(); for (const S of doc.sheets) { let n = S.name.slice(0, 31), i = 2; while (seen.has(n.toLowerCase())) { const t = ' ' + i++; n = S.name.slice(0, 31 - t.length) + t; } seen.add(n.toLowerCase()); names.set(S, n); }
  const xF = f => { f = rewrite(f, k => { const S = k.sheet != null && findSheet(k.sheet); if (!S || names.get(S) === S.name) return undefined; k.sheet = names.get(S); return k; }); return tokens(f.slice(1)).map(k => k.t === 'fn' && NEWFN.test(k.x) ? '_xlfn.' + k.x : k.x === ';' ? ',' : k.x).join(''); };
  const sheets = doc.sheets.map((S, n) => {
    const rows = new Map(); for (const k of new Set([...S.cells.keys(), ...S.styles.keys()])) { const r = kr(k); if (!rows.has(r)) rows.set(r, []); rows.get(r).push(kc(k)); } const hid = geo(S).hidden; for (const r of [...S.rowH.keys(), ...hid]) if (!rows.has(r)) rows.set(r, []);
    let x = `${H}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"${n === doc.active ? ' tabSelected="1"' : ''}>`;
    if (S.fr || S.fc) x += `<pane${S.fc ? ` xSplit="${S.fc}"` : ''}${S.fr ? ` ySplit="${S.fr}"` : ''} topLeftCell="${addr(S.fr, S.fc)}" activePane="${S.fr && S.fc ? 'bottomRight' : S.fr ? 'bottomLeft' : 'topRight'}" state="frozen"/>`;
    x += '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18.75"/>'; if (S.colW.size) x += '<cols>' + [...S.colW].sort((a, b) => a[0] - b[0]).map(([c, w]) => `<col min="${c + 1}" max="${c + 1}" width="${((w - 5) / 7).toFixed(2)}" customWidth="1"/>`).join('') + '</cols>';
    x += '<sheetData>'; for (const r of [...rows.keys()].sort((a, b) => a - b)) { x += `<row r="${r + 1}"${S.rowH.has(r) ? ` ht="${S.rowH.get(r) * .75}" customHeight="1"` : ''}${hid.has(r) ? ' hidden="1"' : ''}>`;
      for (const c of rows.get(r).sort((a, b) => a - b)) { const raw = S.cells.get(K(r, c)), s = sid(styleOf(S, r, c)), a = `<c r="${addr(r, c)}"${s ? ` s="${s}"` : ''}`; if (raw === undefined) { x += a + '/>'; continue; }
        const v = getVal(S, r, c), f = isF(raw) ? `<f>${X(xF(raw))}</f>` : '';
        x += v instanceof XErr ? `${a} t="e">${f}<v>${/ERROR|CYCLE/.test(v.e) ? '#VALUE!' : v.e}</v></c>` : typeof v === 'number' ? `${a}>${f}<v>${v}</v></c>` : typeof v === 'boolean' ? `${a} t="b">${f}<v>${+v}</v></c>` : f ? `${a} t="str">${f}<v>${X(v)}</v></c>` : `${a} t="inlineStr"><is><t xml:space="preserve">${X(v)}</t></is></c>`; } x += '</row>'; }
    x += '</sheetData>'; if (S.filter) x += `<autoFilter ref="${boxA1(S.filter)}"/>`; return x + '</worksheet>'; });
  // each Gantt chart becomes its own sheet after its table; a hidden name lets Onesheet turn it back into a chart on import
  const parts = [], defs = [], [dxfs, dxf] = pool(''); dxfs.length = 0; let tab = 0;
  doc.sheets.forEach((S, i) => { if (i === doc.active) tab = parts.length; const nm = names.get(S), G = S.gantt; parts.push([nm, sheets[i]]); if (!G) return; let gn = ''; const x = G.show && ganttXml(S, qSheet(nm), H, NS, sid, dxf);
    if (x) { let k = 1; do { const t = ' Gantt' + (k > 1 ? ' ' + k : ''); gn = nm.slice(0, 31 - t.length) + t; k++; } while (seen.has(gn.toLowerCase())); seen.add(gn.toLowerCase()); parts.push([gn, x]); }
    defs.push(`<definedName name="_onesheet_gantt_${defs.length + 1}" hidden="1">${X('"' + [[...GKEYS.map(k => G[k]), G.zoom, +G.show, +G.push, G.w].join(','), nm, gn].join('/').replace(/"/g, '""') + '"')}</definedName>`); });
  const wrap = (t, a) => `<${t} count="${a.length}">${a.join('')}</${t}>`;
  return zip([
    ['[Content_Types].xml', `${H}<Types xmlns="${PR}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${parts.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${H}<Relationships xmlns="${PR}/relationships"><Relationship Id="rId1" Type="${RN}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${H}<workbook ${NS} xmlns:r="${RN}"><bookViews><workbookView activeTab="${tab}"/></bookViews><sheets>${parts.map(([n], i) => `<sheet name="${X(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${defs.length ? '<definedNames>' + defs.join('') + '</definedNames>' : ''}<calcPr calcId="0" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${H}<Relationships xmlns="${PR}/relationships">${parts.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${RN}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${parts.length + 1}" Type="${RN}/styles" Target="styles.xml"/></Relationships>`],
    ...parts.map(([, x], i) => [`xl/worksheets/sheet${i + 1}.xml`, x]),
    ['xl/styles.xml', `${H}<styleSheet ${NS}>${nfs.length ? wrap('numFmts', nfs.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${X(f)}"/>`)) : ''}${wrap('fonts', fonts)}${wrap('fills', fills)}${wrap('borders', bords)}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${wrap('cellXfs', xfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${dxfs.length ? wrap('dxfs', dxfs) : ''}</styleSheet>`],
  ]);
}
const BUILTIN = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 14: 'yyyy-mm-dd', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'yyyy-mm-dd h:mm', 37: '#,##0', 38: '#,##0', 39: '#,##0.00', 40: '#,##0.00', 45: 'mm:ss', 46: '[h]:mm:ss', 49: '@' };
async function fromXlsx(buf) {
  const Z = await unzip(buf), xml = async p => Z[p] ? new DOMParser().parseFromString(await Z[p](), 'application/xml') : null, all = (n, t) => n ? [...n.getElementsByTagNameNS('*', t)] : [], kid = (n, t) => n && [...n.children].find(x => x.localName === t), txt = n => all(n, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
  const wb = await xml('xl/workbook.xml'); if (!wb) throw Error('This .xlsx file has no workbook in it.');
  const rel = {}; for (const r of all(await xml('xl/_rels/workbook.xml.rels'), 'Relationship')) rel[r.getAttribute('Id')] = r.getAttribute('Target').replace(/^\/xl\/|^\//, '');
  const ss = all(await xml('xl/sharedStrings.xml'), 'si').map(txt), st = await xml('xl/styles.xml'), off = all(wb, 'workbookPr').some(n => /^(1|true)$/.test(n.getAttribute('date1904') || '')) ? 1462 : 0;
  const on = n => !!n && !/^(0|false|none)$/.test(n.getAttribute('val') || '1'), hex = n => { const v = n && n.getAttribute('rgb'); return v && v.length === 8 ? '#' + v.slice(2).toLowerCase() : undefined; };
  const cf = {}; for (const n of all(st, 'numFmt')) cf[n.getAttribute('numFmtId')] = n.getAttribute('formatCode');
  const kids = t => { const p = all(st, t)[0]; return p ? [...p.children] : []; }, fonts = kids('fonts').map(f => { const z = +(kid(f, 'sz')?.getAttribute('val') || 11); return { b: on(kid(f, 'b')), i: on(kid(f, 'i')), u: on(kid(f, 'u')), s: on(kid(f, 'strike')), c: hex(kid(f, 'color')), fs: z >= 14 ? Math.min(40, Math.round(z * 13 / 11)) : undefined }; });
  const fills = kids('fills').map(f => { const p = kid(f, 'patternFill'); return p && p.getAttribute('patternType') === 'solid' ? hex(kid(p, 'fgColor')) : undefined; }), bords = kids('borders').map(b => { const e = t => { const n = kid(b, t); return !!(n && n.getAttribute('style') && n.getAttribute('style') !== 'none'); }; return { bl: e('left'), br: e('right'), bt: e('top'), bb: e('bottom') }; });
  const xfs = kids('cellXfs').map(x => { const g = a => +(x.getAttribute(a) || 0), al = kid(x, 'alignment'), h = al && al.getAttribute('horizontal'), id = g('numFmtId'), nf = cf[id] || BUILTIN[id], f = { ...fonts[g('fontId')] }; if (f.c === '#000000') delete f.c; return { ...f, bg: fills[g('fillId')], ...bords[g('borderId')], nf: nf && !/^general$/i.test(nf) ? nf : undefined, al: /^(left|center|right)$/.test(h || '') ? h : undefined, w: !!(al && /^(1|true)$/.test(al.getAttribute('wrapText') || '')) }; });
  const out = [], charts = []; let merged = 0; for (const d of all(wb, 'definedName')) if (/^_onesheet_gantt_/.test(d.getAttribute('name') || '')) { const [c, s, g] = d.textContent.replace(/^"|"$/g, '').replace(/""/g, '"').split('/'); charts.push({ c: (c || '').split(','), s, g }); }
  for (const s of all(wb, 'sheet')) {
    if (charts.some(c => c.g && c.g === s.getAttribute('name'))) continue;
    const x = await xml('xl/' + rel[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || s.getAttribute('r:id')]); if (!x || x.documentElement.localName !== 'worksheet') continue;
    const S = newSheet(s.getAttribute('name')), sh = {}, tmp = []; merged += all(x, 'mergeCell').length;
    for (const c of all(x, 'col')) { const w = Math.round(+c.getAttribute('width') * 7 + 5), a = +c.getAttribute('min') - 1, b = Math.min(+c.getAttribute('max'), a + 200); if (w > 5) for (let i = a; i < b; i++) S.colW.set(i, Math.max(20, w)); }
    for (const r of all(x, 'row')) if (/^(1|true)$/.test(r.getAttribute('customHeight') || '') && +r.getAttribute('ht') > 0) S.rowH.set(+r.getAttribute('r') - 1, Math.max(12, Math.round(r.getAttribute('ht') / .75)));
    for (const c of all(x, 'c')) { const p = parseA1(c.getAttribute('r') || ''); if (!p) continue; const { r1: r, c1: q } = p, t = c.getAttribute('t'), v = kid(c, 'v'), f = kid(c, 'f'), sty = xfs[+(c.getAttribute('s') || 0)]; let o;
      if (t === 's') o = ss[+v?.textContent]; else if (t === 'inlineStr') o = txt(c); else if (v) o = t === 'str' || t === 'e' || t === 'd' ? v.textContent : t === 'b' ? v.textContent === '1' : +v.textContent + (off && isDateFmt(sty?.nf) ? off : 0);
      if (typeof o === 'string' && /^['=]/.test(o)) o = "'" + o;
      if (f && f.getAttribute('t') !== 'dataTable') { let y = f.textContent; const si = f.getAttribute('si'); if (f.getAttribute('t') === 'shared') { if (y) sh[si] = { y, r, q }; else if (sh[si]) y = shiftF('=' + sh[si].y, r - sh[si].r, q - sh[si].q).slice(1); } if (y) o = '=' + y.replace(/_xlfn\.(_xlws\.)?/g, ''); }
      if (o !== undefined && o !== '' && !(typeof o === 'number' && isNaN(o))) S.cells.set(K(r, q), o); if (sty) tmp.push([r, q, sty]); S.rows = Math.max(S.rows, r + 1); S.cols = Math.max(S.cols, q + 1); }
    const keep = tx; tx = []; for (const [r, c, o] of tmp) setStyle(S, r, c, o, 1); tx = keep;
    const pane = all(x, 'pane')[0]; if (pane && /^frozen/.test(pane.getAttribute('state') || '')) { S.fr = pane.getAttribute('ySplit') | 0; S.fc = pane.getAttribute('xSplit') | 0; }
    const af = all(x, 'autoFilter')[0], fb = af && parseA1(af.getAttribute('ref') || ''); if (fb) S.filter = { ...fb, hide: {} }; out.push(S);
  }
  for (const { c, s } of charts) { const S = out.find(o => o.name === s), v = c.slice(0, 8).map(Number); if (!S || v.length < 8 || v.some(n => !Number.isInteger(n) || n < -1 || n >= MAXR) || v[0] < 0 || v[2] < 0) continue; S.gantt = { ...Object.fromEntries(GKEYS.map((k, i) => [k, v[i]])), zoom: PPD[c[8]] ? c[8] : 'week', show: c[9] !== '0', push: c[10] !== '0', w: +c[11] || .5 }; }
  if (!out.length) throw Error('No sheets were found in this file.'); return { sheets: out, merged };
}

/* ---------- app state ---------- */
const $ = id => document.getElementById(id), el = (t, p = {}, ...c) => { const e = Object.assign(document.createElement(t), p); e.append(...c); return e; };
const cv = $('cv'), g = cv.getContext('2d'), scr = $('scr'), ed = $('ed'), fbox = $('fin'); let HH = 24;
const MAC = /Mac|iP/.test(navigator.platform), MOD = MAC ? '⌘' : 'Ctrl+', store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); return true; } catch { return false; } } };
let edit = null, clip = null, drag = null, dark = false, T = {}, W = 0, H = 0, HW = 46, found = null;
function toast(msg, ...acts) { const t = el('div', { className: 'toast' }, el('span', { textContent: msg })), kill = () => t.remove(); for (const [l, f] of acts) t.append(el('button', { textContent: l, onclick: () => { kill(); f(); } })); $('toasts').append(t); while ($('toasts').children.length > 3) $('toasts').firstChild.remove(); setTimeout(kill, acts.length ? 12000 : 4500); }
function ask(title, body, btns) { return new Promise(res => { const d = $('dlg'); d.replaceChildren(el('h2', { textContent: title }), ...(typeof body === 'string' ? [el('p', { textContent: body })] : [body]), el('div', { className: 'row' }, ...btns.map((b, i) => el('button', { textContent: b, className: i === btns.length - 1 ? 'primary' : '', onclick: () => d.close(b) })))); d.returnValue = ''; d.onclose = () => { res(d.returnValue); grab(); }; d.showModal(); d.querySelector('.primary')?.focus(); }); }
const COARSE = matchMedia('(pointer:coarse)').matches;
const grab = () => { if (!edit && !COARSE && !$('dlg').open) ed.focus({ preventScroll: true }); };

/* ---------- geometry ---------- */
function geo(S) {
  if (S.geo) return S.geo; const hidden = new Set(), f = S.filter;
  if (f) { const cols = Object.keys(f.hide).filter(c => f.hide[c].length).map(c => [+c, new Set(f.hide[c])]); if (cols.length) for (let r = f.r1 + 1; r <= Math.min(f.r2, S.rows - 1); r++) if (cols.some(([c, s]) => s.has(show(getVal(S, r, c), styleOf(S, r, c))))) hidden.add(r); }
  const y = new Float64Array(S.rows + 1), x = new Float64Array(S.cols + 1);
  for (let i = 0; i < S.rows; i++) y[i + 1] = y[i] + (hidden.has(i) ? 0 : S.rowH.get(i) || DEF_H); for (let i = 0; i < S.cols; i++) x[i + 1] = x[i] + (S.colW.get(i) || DEF_W);
  return S.geo = { x, y, hidden, fr: Math.min(S.fr, S.rows), fc: Math.min(S.fc, S.cols) };
}
const at = (a, p) => { let l = 0, h = a.length - 2; while (l < h) { const m = (l + h + 1) >> 1; a[m] <= p ? l = m : h = m - 1; } return l; };
const sx = () => scr.scrollLeft, sy = () => scr.scrollTop;
const colX = (S, c) => { const q = geo(S); return HW + q.x[c] - (c < q.fc ? 0 : sx()); }, rowY = (S, r) => { const q = geo(S); return HH + q.y[r] - (r < q.fr ? 0 : sy()); };
function cellAt(px, py) { const S = cur(), q = geo(S), X = px - HW, Y = py - HH, c = X < q.x[q.fc] ? at(q.x, Math.max(0, X)) : at(q.x, X + sx()), r = Y < q.y[q.fr] ? at(q.y, Math.max(0, Y)) : at(q.y, Y + sy()); return { r, c }; }
const rect = (v = cur().view) => ({ r1: Math.min(v.r, v.hr), r2: Math.max(v.r, v.hr), c1: Math.min(v.c, v.hc), c2: Math.max(v.c, v.hc) });
function* cellsIn(S, b) { const h = geo(S).hidden; for (let r = b.r1; r <= b.r2; r++) if (!h.has(r)) for (let c = b.c1; c <= b.c2; c++) yield [r, c]; }
const fullCols = (S, b) => b.r1 === 0 && b.r2 === S.rows - 1, fullRows = (S, b) => b.c1 === 0 && b.c2 === S.cols - 1;

/* ---------- drawing ---------- */
let queued = false; const draw = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paint(); }); } };
function readTheme() { const t = store.get('onesheet-theme'); dark = t ? t === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches; document.documentElement.dataset.theme = dark ? 'dark' : 'light'; const s = getComputedStyle(document.documentElement); for (const k of ['bg', 'head', 'headsel', 'fg', 'muted', 'line', 'grid', 'strong', 'accent', 'sel', 'danger', 'font']) T[k] = s.getPropertyValue('--' + k).trim(); }
const REFC = ['#2f6fd0', '#b0479b', '#c2670f', '#7a4bb0', '#1d8a8a', '#c2372f'];
const fontOf = s => (s && s.i ? 'italic ' : '') + (s && s.b ? '600 ' : '') + ((s && s.fs) || 13) + 'px ' + T.font;
const lum = h => { const n = parseInt(h.slice(1), 16); return (.299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255)) / 255; };
function wrapLines(t, w) { const out = []; for (const p of t.split('\n')) { if (w === Infinity || g.measureText(p).width <= w) { out.push(p); continue; } let l = ''; for (let word of p.split(/(?<=\s)/)) { if (l && g.measureText((l + word).trimEnd()).width > w) { out.push(l.trimEnd()); l = ''; } while (g.measureText(word.trimEnd()).width > w && word.length > 1) { let n = word.length - 1; while (n > 1 && g.measureText(word.slice(0, n)).width > w) n--; out.push(word.slice(0, n)); word = word.slice(n); } l += word; } out.push(l); } return out; }
function paint() {
  gLayout(); const S = cur(), q = geo(S), d = devicePixelRatio || 1, b = rect(), v = S.view, vw = scr.clientWidth, vh = scr.clientHeight;
  HW = Math.max(46, 18 + String(S.rows).length * 8); const sw = HW + q.x[S.cols] + 60, sh = HH + q.y[S.rows] + 40, z = $('size').style; if (z.width !== sw + 'px') z.width = sw + 'px'; if (z.height !== sh + 'px') z.height = sh + 'px';
  W = scr.offsetWidth; H = scr.offsetHeight; if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
  g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = T.bg; g.fillRect(0, 0, W, H); g.textBaseline = 'middle';
  const fx = q.x[q.fc], fy = q.y[q.fr], X = sx(), Y = sy();
  const cr = [[0, q.fc - 1, 0, HW, HW + fx], [Math.max(q.fc, at(q.x, X + fx)), at(q.x, X + vw - HW), X, HW + fx, vw]], rr = [[0, q.fr - 1, 0, HH, HH + fy], [Math.max(q.fr, at(q.y, Y + fy)), at(q.y, Y + vh - HH), Y, HH + fy, vh]];
  for (const [r0, r1, oy, ya, yb] of rr) for (const [c0, c1, ox, xa, xb] of cr) { if (r1 < r0 || c1 < c0 || yb <= ya || xb <= xa) continue; g.save(); g.beginPath(); g.rect(xa, ya, xb - xa, yb - ya); g.clip(); paneCells(S, q, r0, r1, c0, c1, HW - ox, HH - oy); g.restore(); }
  const box = (n, fn) => { for (const [r0, r1, oy, ya, yb] of rr) for (const [c0, c1, ox, xa, xb] of cr) { if (r1 < r0 || c1 < c0) continue; if (n.r2 < r0 || n.r1 > r1 || n.c2 < c0 || n.c1 > c1) continue; g.save(); g.beginPath(); g.rect(xa, ya, xb - xa, yb - ya); g.clip(); const x = HW - ox + q.x[n.c1], y = HH - oy + q.y[n.r1]; fn(x, y, HW - ox + q.x[Math.min(n.c2, S.cols - 1) + 1] - x, HH - oy + q.y[Math.min(n.r2, S.rows - 1) + 1] - y); g.restore(); } };
  const line = (n, col, dash) => box(n, (x, y, w, h) => { g.strokeStyle = col; g.lineWidth = 2; g.setLineDash(dash || []); g.strokeRect(x, y, w - 1, h - 1); });
  if (b.r1 !== b.r2 || b.c1 !== b.c2) { box(b, (x, y, w, h) => { g.fillStyle = T.sel; g.fillRect(x, y, w, h); g.strokeStyle = T.accent; g.lineWidth = 1; g.strokeRect(x - .5, y - .5, w, h); }); }
  if (!edit || edit.S === S) line({ r1: v.r, r2: v.r, c1: v.c, c2: v.c }, T.accent);
  if (!edit && !COARSE) box({ r1: b.r1, r2: b.r2, c1: b.c1, c2: b.c2 }, (x, y, w, h) => { g.fillStyle = T.bg; g.fillRect(x + w - 5, y + h - 5, 7, 7); g.fillStyle = T.accent; g.fillRect(x + w - 4, y + h - 4, 6, 6); });
  if (drag && drag.fill) line(drag.fill, T.accent, [4, 3]); if (clip && clip.S === S && clip.live) line(clip.b, T.accent, [5, 4]);
  if (edit && ed.value[0] === '=') { let i = 0; const seen = new Map(); for (const k of tokens(ed.value.slice(1))) if (k.t === 'ref') { const t = refText(k).replace(/\$/g, ''); if (!seen.has(t)) seen.set(t, REFC[i++ % REFC.length]); if ((k.sheet == null ? edit.S : findSheet(k.sheet)) === S) { const n = { r1: Math.min(k.a.r, k.b.r), r2: Math.max(k.a.r, k.b.r), c1: Math.min(k.a.c, k.b.c), c2: Math.max(k.a.c, k.b.c) }, col = seen.get(t); box(n, (x, y, w, h) => { g.globalAlpha = .1; g.fillStyle = col; g.fillRect(x, y, w, h); }); line(n, col); } } }
  // headers
  g.font = '12px ' + T.font; g.textAlign = 'center'; g.fillStyle = T.head; g.fillRect(0, 0, W, HH); g.fillRect(0, 0, HW, H);
  const fc = fullCols(S, b), fr = fullRows(S, b);
  for (const [c0, c1, ox, xa, xb] of cr) { if (xb <= xa) continue; g.save(); g.beginPath(); g.rect(xa, 0, xb - xa, HH); g.clip(); for (let c = c0; c <= c1; c++) { const x = HW - ox + q.x[c], w = q.x[c + 1] - q.x[c], on = c >= b.c1 && c <= b.c2; if (on) { g.fillStyle = fc ? T.accent : T.headsel; g.fillRect(x, 0, w, HH); } g.fillStyle = on && fc ? T.bg : on ? T.fg : T.muted; g.fillText(colName(c), x + w / 2, HH / 2 + 1); g.fillStyle = T.line; g.fillRect(x + w - 1, 0, 1, HH); } g.restore(); }
  for (const [r0, r1, oy, ya, yb] of rr) { if (yb <= ya) continue; g.save(); g.beginPath(); g.rect(0, ya, HW, yb - ya); g.clip(); for (let r = r0; r <= r1; r++) { const y = HH - oy + q.y[r], h = q.y[r + 1] - q.y[r]; if (!h) continue; const on = r >= b.r1 && r <= b.r2; if (on) { g.fillStyle = fr ? T.accent : T.headsel; g.fillRect(0, y, HW, h); } g.fillStyle = on && fr ? T.bg : on ? T.fg : S.filter && r > S.filter.r1 && r <= S.filter.r2 && q.hidden.size ? T.accent : T.muted; g.fillText(r + 1, HW / 2, y + h / 2 + 1); g.fillStyle = T.line; g.fillRect(0, y + h - 1, HW, 1); } g.restore(); }
  g.fillStyle = T.line; g.fillRect(0, HH - 1, W, 1); g.fillRect(HW - 1, 0, 1, H); g.fillStyle = T.head; g.fillRect(0, 0, HW - 1, HH - 1);
  g.fillStyle = T.strong; if (q.fr) g.fillRect(0, HH + fy - 1, vw, 1); if (q.fc) g.fillRect(HW + fx - 1, 0, 1, vh);
  if (drag && drag.size) { g.fillStyle = T.accent; drag.size === 'c' ? g.fillRect(drag.pos, 0, 1, H) : g.fillRect(0, drag.pos, W, 1); }
  placeEd(); gPaint();
}
function paneCells(S, q, r0, r1, c0, c1, dx, dy) {
  g.fillStyle = T.grid; const x9 = dx + q.x[c1 + 1], y9 = dy + q.y[r1 + 1], x0 = dx + q.x[c0], y0 = dy + q.y[r0];
  for (let c = c0; c <= c1; c++) g.fillRect(dx + q.x[c + 1] - 1, y0, 1, y9 - y0); for (let r = r0; r <= r1; r++) if (q.y[r + 1] > q.y[r]) g.fillRect(x0, dy + q.y[r + 1] - 1, x9 - x0, 1);
  const c00 = Math.max(0, c0 - 8), f = S.filter;
  for (let r = r0; r <= r1; r++) { const h = q.y[r + 1] - q.y[r]; if (!h) continue; const y = dy + q.y[r];
    for (let c = c0; c <= c1; c++) { const s = styleOf(S, r, c); if (!s) continue; const x = dx + q.x[c], w = q.x[c + 1] - q.x[c]; if (s.bg) { const k = colorHex(s.bg, 1, dark); if (k) { g.fillStyle = k; g.fillRect(x - 1, y - 1, w + 1, h + 1); } } }
    for (let c = c00; c <= c1; c++) { const s = styleOf(S, r, c), x = dx + q.x[c], w = q.x[c + 1] - q.x[c];
      if (s && (s.bt || s.bb || s.bl || s.br)) { g.fillStyle = T.strong; if (s.bt) g.fillRect(x - 1, y - 1, w + 1, 1); if (s.bb) g.fillRect(x - 1, y + h - 1, w + 1, 1); if (s.bl) g.fillRect(x - 1, y - 1, 1, h + 1); if (s.br) g.fillRect(x + w - 1, y - 1, 1, h + 1); }
      const v = getVal(S, r, c), btn = f && r === f.r1 && c >= f.c1 && c <= f.c2; if (v !== null && v !== '') cellText(S, r, c, v, s, x, y, w - (btn ? 18 : 0), h);
      if (btn) { const on = f.hide[c] && f.hide[c].length, X = x + w - 19, Y = y + h - 19; if (h >= 18) { g.fillStyle = on ? T.accent : T.head; g.beginPath(); g.roundRect(X, Y, 16, 16, 4); g.fill(); g.fillStyle = on ? T.bg : T.muted; g.beginPath(); g.moveTo(X + 4.5, Y + 6.5); g.lineTo(X + 11.5, Y + 6.5); g.lineTo(X + 8, Y + 10.5); g.fill(); } } } }
}
function cellText(S, r, c, v, s, x, y, w, h) {
  let t = show(v, s); if (!t) return; const n = typeof v === 'number', err = v instanceof XErr; g.font = fontOf(s); const pad = 5, al = (s && s.al) || (n ? 'right' : err || typeof v === 'boolean' ? 'center' : 'left');
  const bg = s && s.bg && colorHex(s.bg, 1, dark), fill = err ? T.danger : (s && s.c && colorHex(s.c, 0, dark)) || (bg && !COLORS[s.bg] ? lum(bg) > .55 ? '#1c2421' : '#fff' : T.fg);
  let lx = x, lw = w, lines; const wrap = s && s.w && !n;
  if (n) { let tw = g.measureText(t).width; if (tw > w - 6) { if (!s || !s.nf) { for (let p = 11; p > 2 && tw > w - 6; p--) { t = general(+v.toPrecision(p)); tw = g.measureText(t).width; } } if (tw > w - 4) t = '#'.repeat(Math.max(1, Math.floor((w - 8) / g.measureText('#').width))); } lines = [t]; }
  else if (wrap || t.includes('\n')) lines = wrapLines(t, wrap ? w - pad * 2 : Infinity);
  else { lines = [t]; const tw = g.measureText(t).width + pad * 2; if (tw > w && !err) { const free = i => i >= 0 && i < S.cols && !S.cells.has(K(r, i)) && !(S.filter && S.filter.r1 === r && i - 1 >= S.filter.c1 && i - 1 <= S.filter.c2), X = geo(S).x; let need = tw - w; if (al !== 'right') for (let i = c + 1; need > 0 && free(i); i++) { const k = X[i + 1] - X[i]; lw += k; need -= k; } if (al !== 'left') { need = tw - w; for (let i = c - 1; need > 0 && free(i); i--) { const k = X[i + 1] - X[i]; lx -= k; lw += k; need -= k; } } } }
  g.save(); g.beginPath(); g.rect(lx, y, lw - 1, h - 1); g.clip(); if (lw > w || lx < x) { /* text runs over empty neighbours: hide the grid lines under it */ const tw = g.measureText(t).width; g.fillStyle = bg || T.bg; if (al === 'left' && !bg) g.fillRect(x + w - 1, y, Math.min(tw + pad * 2 - w, lw - w), h - 1); }
  g.fillStyle = fill; g.textAlign = al; const tx = al === 'left' ? x + pad : al === 'right' ? x + w - pad : x + w / 2, lh = Math.round(((s && s.fs) || 13) * 1.35); let ty = lines.length * lh <= h ? y + h / 2 - (lines.length - 1) * lh / 2 + .5 : y + lh / 2 + 2;
  for (const l of lines) { g.fillText(l, tx, ty); if (s && (s.u || s.s)) { const m = g.measureText(l).width, X = al === 'left' ? tx : al === 'right' ? tx - m : tx - m / 2, fs = s.fs || 13; if (s.u) g.fillRect(X, Math.round(ty + fs * .48), m, 1); if (s.s) g.fillRect(X, Math.round(ty), m, 1); } ty += lh; }
  g.restore();
}
function autoRow(S, r) { // grows a row to fit wrapped text, line breaks and larger fonts
  let h = DEF_H, any = false; for (let c = 0; c <= Math.max(used(S).c, 0); c++) { const s = styleOf(S, r, c), v = getVal(S, r, c); if (v === null) continue; const t = show(v, s), big = s && s.fs > 15; if (!big && !(s && s.w) && !t.includes('\n')) continue; any = true; g.font = fontOf(s); const n = typeof v === 'number' ? 1 : wrapLines(t, s && s.w ? (S.colW.get(c) || DEF_W) - 10 : Infinity).length; h = Math.max(h, n * Math.round(((s && s.fs) || 13) * 1.35) + 7); }
  if (any || S.rowH.has(r)) put(S.rowH, r, h === DEF_H ? undefined : h);
}
function autoCol(S, c) { let w = 0; const U = used(S); for (let r = 0; r <= U.r; r++) { const v = getVal(S, r, c); if (v === null) continue; const s = styleOf(S, r, c); g.font = fontOf(s); if (typeof v === 'string' && (s && s.fs > 15)) continue; w = Math.max(w, ...show(v, s).split('\n').map(l => g.measureText(l).width + 14 + (S.filter && S.filter.r1 === r ? 18 : 0))); } put(S.colW, c, w ? Math.min(520, Math.max(36, Math.ceil(w))) : undefined); }

/* ---------- after a change, moving around ---------- */
function refresh() { clearCalc(); for (const S of doc.sheets) S.geo = null; found = null; draw(); ui(); }
function changed() { refresh(); markDirty(); }
let uiQ = false; function ui() { if (!uiQ) { uiQ = true; requestAnimationFrame(() => { uiQ = false; paintUI(); }); } }
function paintUI() {
  const S = cur(), v = S.view, b = rect(), s = styleOf(S, v.r, v.c) || {}; v.r = Math.min(v.r, S.rows - 1); v.c = Math.min(v.c, S.cols - 1);
  if (document.activeElement !== $('name')) $('name').value = b.r1 === b.r2 && b.c1 === b.c2 ? addr(v.r, v.c) : boxA1(b); if (!edit) { fbox.value = editText(S, v.r, v.c); sizeFin(); }
  if (document.activeElement !== $('title')) $('title').value = doc.title; document.title = doc.title + ' · Onesheet';
  for (const k of ['b', 'i', 'u', 's', 'w']) $('t-' + k).setAttribute('aria-pressed', !!s[k]); for (const k of ['left', 'center', 'right']) $('t-' + k).setAttribute('aria-pressed', s.al === k); $('t-filter').setAttribute('aria-pressed', !!S.filter); $('t-gantt').setAttribute('aria-pressed', !!gantt()); $('t-undo').disabled = !undo.length; $('t-redo').disabled = !redo.length; for (const i of ['t-undo', 't-redo']) $(i).style.opacity = $(i).disabled ? .35 : 1;
  $('nf').textContent = nfLabel(s.nf);
  const tabs = $('tabs'); if (!tabs.querySelector('input')) { tabs.replaceChildren(...doc.sheets.map((t, i) => el('button', { textContent: t.name, role: 'tab', ariaSelected: String(i === doc.active), onclick: () => goSheet(i), ondblclick: () => renameTab(i), oncontextmenu: e => { e.preventDefault(); goSheet(i); tabMenu(e.clientX, e.clientY); } }))); if (tabs.dataset.a !== String(doc.active)) { tabs.dataset.a = doc.active; tabs.children[doc.active].scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }
  let n = 0, cnt = 0, sm = [], mn = Infinity, mx = -Infinity; const add = x => { if (x === null) return; cnt++; if (typeof x === 'number') { n++; sm.push(x); mn = Math.min(mn, x); mx = Math.max(mx, x); } };
  if ((b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1) > S.cells.size) { const h = geo(S).hidden; for (const k of S.cells.keys()) { const r = kr(k), c = kc(k); if (r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2 && !h.has(r)) add(getVal(S, r, c)); } } else for (const [r, c] of cellsIn(S, b)) add(getVal(S, r, c));
  const val = getVal(S, v.r, v.c), F = x => show(+x.toPrecision(12), s.nf && !isDateFmt(s.nf) ? s : null), out = [];
  if (cnt > 1) { if (n) out.push(['Sum', F(sum(sm))], ['Average', F(sum(sm) / n)], ['Min', F(mn)], ['Max', F(mx)]); out.push(['Count', cnt]); } else if (val instanceof XErr) out.push([val.e, val.why]); else if (S.filter && geo(S).hidden.size) out.push(['Filtered', geo(S).hidden.size + ' rows hidden']);
  $('stats').replaceChildren(...out.map(([k, x]) => el('span', {}, k + ' ', el('b', { textContent: x })))); if (!edit) $('live').textContent = addr(v.r, v.c) + ' ' + show(val, s);
}
function reveal(r = cur().view.hr, c = cur().view.hc) {
  const S = cur(), q = geo(S), vw = scr.clientWidth - HW, vh = scr.clientHeight - HH; const need = q.y[S.rows] + HH + 40 + 'px'; if ($('size').style.height !== need) { $('size').style.height = need; $('size').style.width = HW + q.x[S.cols] + 60 + 'px'; }
  if (r >= q.fr) { const t = q.y[r], b = q.y[r + 1], f = q.y[q.fr]; if (t < sy() + f) scr.scrollTop = t - f; else if (b > sy() + vh) scr.scrollTop = b - vh + 1; } if (c >= q.fc) { const l = q.x[c], e = q.x[c + 1], f = q.x[q.fc]; if (l < sx() + f) scr.scrollLeft = l - f; else if (e > sx() + vw) scr.scrollLeft = Math.min(l - f, e - vw + 1); }
}
function select(r, c, ext, noReveal) { const S = cur(), v = S.view; r = Math.max(0, Math.min(S.rows - 1, r)); c = Math.max(0, Math.min(S.cols - 1, c)); if (!ext) { v.r = r; v.c = c; } v.hr = r; v.hc = c; if (!noReveal) reveal(); draw(); ui(); }
function selBox(b) { const v = cur().view; Object.assign(v, { r: b.r1, c: b.c1, hr: b.r2, hc: b.c2 }); draw(); ui(); }
const skip = (S, r, d) => { const h = geo(S).hidden; let x = r; while (h.has(x)) x += d; return x < 0 || x >= S.rows ? r - d : x; };
function move(dr, dc, ext, jump) {
  const S = cur(), v = S.view; let r = ext ? v.hr : v.r, c = ext ? v.hc : v.c;
  if (jump) { const U = used(S), has = (a, b) => S.cells.has(K(a, b)), lim = dr > 0 ? S.rows - 1 : dc > 0 ? S.cols - 1 : 0; let i = dr ? r : c; const d = dr + dc, f = x => dr ? has(x, c) : has(r, x), stop = d > 0 ? Math.min(lim, (dr ? U.r : U.c) + 1) : 0, inB = x => d > 0 ? x <= stop : x >= stop;
    if (d > 0 && i >= (dr ? U.r : U.c)) i = lim; else if (f(i) && f(i + d)) while (inB(i + d) && f(i + d)) i += d; else { i += d; while (inB(i) && !f(i)) i += d; if (!inB(i) || !f(i)) i = lim; } i = Math.max(0, Math.min(lim || i, i)); dr ? r = i : c = i; } else { r += dr; c += dc; }
  if (dr) r = skip(S, Math.max(0, Math.min(S.rows - 1, r)), dr > 0 ? 1 : -1); select(r, c, ext);
}
function goSheet(i) { if (i === doc.active) return; if (edit) { if (ed.value[0] !== '=' || !canPick()) { if (!commit()) return; } else edit.away = true; } const o = cur().view; o.x = sx(); o.y = sy(); doc.active = i; paint(); const v = cur().view; scr.scrollLeft = v.x; scr.scrollTop = v.y; draw(); ui(); grab(); }

/* ---------- editing a cell ---------- */
function begin(text, mode) { const S = cur(), v = S.view; v.hr = v.r; v.hc = v.c; reveal(); edit = { S, i: doc.active, r: v.r, c: v.c, enter: mode === 'type', pick: null }; ed.value = text ?? editText(S, v.r, v.c); fbox.value = ed.value; ed.classList.remove('idle'); clip && (clip.live = false); if (mode !== 'bar') { ed.focus(); ed.setSelectionRange(ed.value.length, ed.value.length); } sizeFin(); draw(); suggest(); }
function finish() { edit = null; ed.value = ''; ed.classList.add('idle'); $('sugg').hidden = true; }
function commit(area) { if (!edit) return true; const { S, r, c, i } = edit, t = ed.value, same = t === editText(S, r, c); finish(); if (doc.active !== i) goSheet(i);
  if (!same || area) act(() => { const b = area ? rect() : { r1: r, r2: r, c1: c, c2: c }; for (const [y, x] of cellsIn(S, b)) { enter(S, y, x, t); const v = S.cells.get(K(y, x)); if (isF(v) && (y !== r || x !== c)) setCell(S, y, x, shiftF(tidy(t), y - r, x - c)); clearCalc(); if (t.includes('\n') || (styleOf(S, y, x) || {}).w) autoRow(S, y); } }); else { draw(); ui(); }
  grab(); return true; }
function cancel() { const i = edit.i; finish(); if (doc.active !== i) goSheet(i); draw(); ui(); grab(); }
function placeEd() {
  const S = cur(), v = S.view, q = geo(S), st = ed.style, on = edit && edit.S === S, r = on ? edit.r : v.r, c = on ? edit.c : v.c;
  if (edit && !on) { st.left = '-9999px'; return; } let x = colX(S, c), y = rowY(S, r), w = q.x[c + 1] - q.x[c], h = Math.max(DEF_H, q.y[r + 1] - q.y[r]);
  if (!edit) { x = Math.max(HW, Math.min(W - 60, x)); y = Math.max(HH, Math.min(H - 40, y)); st.cssText = `left:${x}px;top:${y}px;width:20px;height:20px`; return; }
  const s = styleOf(S, r, c) || {}; g.font = fontOf(s); const lines = ed.value.split('\n'), tw = Math.max(...lines.map(l => g.measureText(l).width)) + 18; const mw = Math.max(w, W - x - 24); st.cssText = `left:${x - 1}px;top:${y - 1}px;width:${Math.min(mw, Math.max(w + 1, s.w ? w + 1 : tw))}px;height:${h + 1}px;font:${COARSE ? '16px ' + T.font : fontOf(s)};line-height:${Math.round((s.fs || 13) * 1.35)}px;padding-top:${Math.max(2, (h - Math.round((s.fs || 13) * 1.35)) / 2)}px`; if (ed.scrollHeight > h + 2) st.height = Math.min(H - y - 10, ed.scrollHeight + 2) + 'px';
}
const sizeFin = () => { fbox.style.height = '30px'; if (fbox.scrollHeight > 31) fbox.style.height = Math.min(132, fbox.scrollHeight) + 'px'; };
const box = () => document.activeElement === fbox ? fbox : ed;
function canPick() { if (!edit || ed.value[0] !== '=') return false; const b = box(), p = b.selectionStart; if (edit.pick && p === edit.pick.e) return true; return /[=(,+\-*/^&<>;:]\s*$/.test(b.value.slice(0, p)); }
function pickRef(r0, c0, r1, c1, kind) {
  const b = box(), P = edit.pick, s = P ? P.s : b.selectionStart, e = P ? P.e : b.selectionEnd, S = cur(), n = { r1: Math.min(r0, r1), r2: Math.max(r0, r1), c1: Math.min(c0, c1), c2: Math.max(c0, c1) };
  const t = (S !== edit.S ? qSheet(S.name) + '!' : '') + (kind === 'c' ? colName(n.c1) + ':' + colName(n.c2) : kind === 'r' ? n.r1 + 1 + ':' + (n.r2 + 1) : boxA1(n)), v = b.value.slice(0, s) + t + b.value.slice(e); ed.value = fbox.value = v; edit.pick = { s, e: s + t.length, r0, c0, r1, c1 }; b.focus(); b.setSelectionRange(s + t.length, s + t.length); draw(); suggest();
}
let sugI = 0, sugL = [];
function suggest() {
  const p = $('sugg'), b = box(); sugL = []; if (!edit || b.value[0] !== '=') return void (p.hidden = true); const pre = b.value.slice(0, b.selectionStart), m = /(?:^=|[=(,+\-*/^&<>;:\s])([A-Za-z][A-Za-z0-9]*)$/.exec(pre);
  if (m && (pre.split('"').length & 1)) { const q = m[1].toUpperCase(); sugL = Object.keys(FN).filter(n => n.startsWith(q)).sort((a, z) => a.length - z.length || (a < z ? -1 : 1)).slice(0, 8); if (sugL.length === 1 && sugL[0] === q) sugL = sugL; }
  let rows = [];
  if (sugL.length) { sugI = Math.min(sugI, sugL.length - 1); rows = sugL.map((n, i) => el('div', { ariaSelected: String(i === sugI), onpointerdown: e => { e.preventDefault(); sugI = i; takeSug(); } }, el('b', { textContent: n }), el('small', { textContent: FN[n].desc }))); }
  else { const st = []; for (const k of tokens(pre.slice(1))) { if (k.t === 'fn') st.push(k.x.toUpperCase()); else if (k.x === '(' && k.t === 'op') st.push('('); else if (k.x === ')') { st.pop(); if (st.length && st[st.length - 1] !== '(') st.pop(); } } while (st.length && (st[st.length - 1] === '(' ? !FN[st[st.length - 2]] : true)) st.pop(); const F = FN[st[st.length - 2]]; if (F) rows = [el('div', { style: 'cursor:default' }, el('b', { textContent: F.sig }), el('small', { textContent: F.desc }))]; }
  if (!rows.length) return void (p.hidden = true); p.replaceChildren(...rows); p.hidden = false; const R = (edit.S === cur() && b === ed ? ed : fbox).getBoundingClientRect(); let y = R.bottom + 5; if (y + p.offsetHeight > innerHeight - 8) y = Math.max(8, R.top - p.offsetHeight - 5); p.style.left = Math.max(8, Math.min(R.left, innerWidth - p.offsetWidth - 8)) + 'px'; p.style.top = y + 'px';
}
function takeSug() { const b = box(), n = sugL[sugI], c = b.selectionStart, pre = b.value.slice(0, c).replace(/[A-Za-z0-9]+$/, '') + n + '('; const rest = b.value.slice(c).replace(/^\(/, ''); ed.value = fbox.value = pre + rest; b.setSelectionRange(pre.length, pre.length); edit.pick = null; sugI = 0; draw(); suggest(); }
ed.addEventListener('input', e => { if (!edit) { const t = ed.value; if (!t) return; if (e.isComposing) { const S = cur(), v = S.view; v.hr = v.r; v.hc = v.c; edit = { S, i: doc.active, r: v.r, c: v.c, enter: true, pick: null }; ed.classList.remove('idle'); } else begin(t, 'type'); } fbox.value = ed.value; edit.pick = null; sugI = 0; sizeFin(); draw(); suggest(); });
fbox.addEventListener('focus', () => { if (!edit) { const p = fbox.selectionStart; begin(null, 'bar'); fbox.setSelectionRange(p, p); } });
fbox.addEventListener('input', () => { if (!edit) begin(null, 'bar'); ed.value = fbox.value; edit.pick = null; sugI = 0; sizeFin(); draw(); suggest(); });
for (const b of [ed, fbox]) { b.addEventListener('keydown', onKey); b.addEventListener('pointerup', () => { if (edit) { edit.enter = false; edit.pick = null; suggest(); } }); }

let tabCol = null;
function onKey(e) {
  if (e.isComposing) return; const m = MAC ? e.metaKey : e.ctrlKey, k = e.key, dir = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k], S = cur(), v = S.view, stop = () => e.preventDefault();
  if (edit) {
    if (!$('sugg').hidden && sugL.length) { if (k === 'ArrowDown' || k === 'ArrowUp') { stop(); sugI = (sugI + (k === 'ArrowDown' ? 1 : -1) + sugL.length) % sugL.length; return suggest(); } if (k === 'Tab' || (k === 'Enter' && !FN[(/[A-Za-z0-9]+$/.exec(box().value.slice(0, box().selectionStart)) || [''])[0].toUpperCase()])) { stop(); return takeSug(); } }
    if (k === 'Escape') { stop(); return cancel(); }
    if (k === 'Enter' && e.altKey) { stop(); const b = box(); b.setRangeText('\n', b.selectionStart, b.selectionEnd, 'end'); return b.dispatchEvent(new Event('input')); }
    if (k === 'Enter') { stop(); if (m) return commit(true); commit(); return after(e.shiftKey ? -1 : 1); }
    if (k === 'Tab') { stop(); if (tabCol === null) tabCol = edit.c; commit(); return move(0, e.shiftKey ? -1 : 1); }
    if (k === 'F4') { stop(); return cycleAbs(); } if (k === 'F2') { stop(); edit.enter = !edit.enter; return; }
    if (dir && edit.enter && box() === ed) { stop(); if (canPick()) { const P = edit.pick || { r0: edit.r, c0: edit.c, r1: edit.r, c1: edit.c }, lim = (x, n) => Math.max(0, Math.min(n - 1, x)), r = lim(P.r1 + dir[0], S.rows), c = lim(P.c1 + dir[1], S.cols); e.shiftKey && edit.pick ? pickRef(P.r0, P.c0, r, c) : pickRef(r, c, r, c); return reveal(r, c); } commit(); tabCol = null; return move(...dir); }
    if (m && k.toLowerCase() === 's') { stop(); commit(); saveNow(); } return;
  }
  if (k !== 'Tab' && k !== 'Enter' && k !== 'Shift' && !dir) { /* keeps the Tab return column while typing */ } else if (dir) tabCol = null;
  if (dir) { stop(); return move(...dir, e.shiftKey, m); }
  const page = Math.max(1, Math.floor((scr.clientHeight - HH) / DEF_H) - 1);
  switch (k) {
    case 'Enter': stop(); return after(e.shiftKey ? -1 : 1); case 'Tab': stop(); if (tabCol === null) tabCol = v.c; return move(0, e.shiftKey ? -1 : 1);
    case 'F2': stop(); return begin(null, 'f2'); case 'Escape': if (clip) clip.live = false; closePop(); $('find').hidden = true; return draw();
    case 'Delete': case 'Backspace': stop(); return clearSel(); case 'PageDown': stop(); return e.altKey ? move(0, 8, e.shiftKey) : move(page, 0, e.shiftKey); case 'PageUp': stop(); return e.altKey ? move(0, -8, e.shiftKey) : move(-page, 0, e.shiftKey);
    case 'Home': stop(); return select(m ? 0 : e.shiftKey ? v.hr : v.r, 0, e.shiftKey); case 'End': stop(); { const U = used(S); return select(m ? U.r : e.shiftKey ? v.hr : v.r, U.c, e.shiftKey); }
    case ' ': if (e.ctrlKey) { stop(); const b = rect(); Object.assign(v, { r: 0, hr: S.rows - 1, c: b.c1, hc: b.c2 }); draw(); return ui(); } if (e.shiftKey) { stop(); const b = rect(); Object.assign(v, { c: 0, hc: S.cols - 1, r: b.r1, hr: b.r2 }); draw(); return ui(); } return;
  }
  if (!m || e.altKey) return; const q = k.toLowerCase(), run = { b: () => toggle('b'), i: () => toggle('i'), u: () => toggle('u'), z: () => e.shiftKey ? step(redo, undo, false) : step(undo, redo, true), y: () => step(redo, undo, false), s: saveNow, a: selAll, d: () => fillSel('d'), r: () => fillSel('r'), f: openFind, h: openFind, ';': () => act(() => { setCell(S, v.r, v.c, Math.floor(nowSerial())); setStyle(S, v.r, v.c, { nf: 'yyyy-mm-dd' }); }) }[q];
  if (q === 'v' && e.shiftKey) { pasteVals = true; setTimeout(() => pasteVals = false, 300); return; } if (e.shiftKey && !/^[zs]$/.test(q)) return; if (run) { stop(); run(); }
}
function after(d) { const S = cur(), v = S.view, c = tabCol ?? v.c; tabCol = null; const r = skip(S, Math.max(0, Math.min(S.rows - 1, v.r + d)), d); select(r, c); }
function cycleAbs() { const b = box(), p = b.selectionStart, k = tokens(ed.value.slice(1)).find(k => k.t === 'ref' && p - 1 >= k.s && p - 1 <= k.e); if (ed.value[0] !== '=' || !k) return; const n = { ...k, a: { ...k.a }, b: { ...k.b } }, st = (k.a.ac ? 2 : 0) + (k.a.ar ? 1 : 0), [ac, ar] = { 0: [1, 1], 3: [0, 1], 1: [1, 0], 2: [0, 0] }[st]; for (const q of [n.a, n.b]) { q.ac = !!ac; q.ar = !!ar; } const t = refText(n); ed.value = fbox.value = ed.value.slice(0, k.s + 1) + t + ed.value.slice(k.e + 1); b.setSelectionRange(k.s + 1 + t.length, k.s + 1 + t.length); edit.pick = null; draw(); }
function selAll() { const S = cur(), v = S.view, b = region(S, v.r, v.c), o = rect(); S.cells.has(K(v.r, v.c)) && !(o.r1 <= b.r1 && o.r2 >= b.r2 && o.c1 <= b.c1 && o.c2 >= b.c2) ? selBox(b) : selBox({ r1: 0, c1: 0, r2: S.rows - 1, c2: S.cols - 1 }); }
function clearSel() { const S = cur(), b = rect(), h = geo(S).hidden; act(() => { for (const k of [...S.cells.keys()]) { const r = kr(k), c = kc(k); if (r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2 && !h.has(r)) put(S.cells, k, undefined); } }); }
function fillSel(d) { const S = cur(), b = rect(); act(() => { const f = d === 'd'; if (f ? b.r1 === b.r2 : b.c1 === b.c2) { if ((f ? b.r1 : b.c1) === 0) return; f ? b.r1-- : b.c1--; } for (const [r, c] of cellsIn(S, b)) { const a = f ? b.r1 : r, z = f ? c : b.c1; if (a === r && z === c) continue; const v = S.cells.get(K(a, z)); setCell(S, r, c, isF(v) ? shiftF(v, r - a, c - z) : v); put(S.styles, K(r, c), styleOf(S, a, z)); } }); }

/* ---------- styles ---------- */
function styleSel(patch) { if (edit) commit(); const S = cur(), b = rect(); act(() => { const f = typeof patch === 'function' ? patch : () => patch, rows = new Set(); for (const [r, c] of cellsIn(S, b)) { setStyle(S, r, c, f(r, c, b)); if ('w' in f(r, c, b) || 'fs' in f(r, c, b)) rows.add(r); } if (rows.size < 2000) { clearCalc(); for (const r of rows) if (r <= used(S).r) autoRow(S, r); } }); grab(); }
const toggle = k => { const S = cur(), on = !(styleOf(S, S.view.r, S.view.c) || {})[k]; styleSel({ [k]: on || undefined }); };
const curSym = () => store.get('onesheet-cur') || '$';
const NFS = () => [['Automatic', undefined, '1234.5'], ['Number', '#,##0.00', '1,234.50'], ['Whole number', '#,##0', '1,235'], ['Percent', '0%', '12%'], ['Currency', curCode(curSym(), 2), fmtCode(1234.5, curCode(curSym(), 2))], ['Currency, rounded', curCode(curSym(), 0), fmtCode(1235, curCode(curSym(), 0))], ['Scientific', '0.00E+00', '1.23E+03'], null, ['Date', 'yyyy-mm-dd', '2026-01-31'], ['Date, long', 'd mmm yyyy', '31 Jan 2026'], ['Date and time', 'yyyy-mm-dd hh:mm', '2026-01-31 14:30'], ['Time', 'hh:mm', '14:30'], ['Duration', '[h]:mm', '26:30'], null, ['Text', '@', '0012']];
const nfLabel = nf => !nf ? 'Automatic' : nf === '@' ? 'Text' : isDateFmt(nf) ? (/^\[?h/i.test(nf) ? 'Time' : 'Date') : /%/.test(nf) ? 'Percent' : /[$€£¥₩₹"]/.test(nf) ? 'Currency' : /e\+/i.test(nf) ? 'Scientific' : 'Number';
const I = { undo: '<path d="M7 5 3 9l4 4"/><path d="M3 9h9a5 5 0 0 1 0 10h-2"/>', redo: '<path d="m17 5 4 4-4 4"/><path d="M21 9h-9a5 5 0 0 0 0 10h2"/>', left: '<path d="M4 6h16M4 12h10M4 18h13"/>', center: '<path d="M4 6h16M7 12h10M5.500 18h13"/>', right: '<path d="M4 6h16M10 12h10M7 18h13"/>', wrap: '<path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4m2-2-2 2 2 2M4 18h5"/>', fill: '<path d="m5 11 7-7 7 7-6 6a2 2 0 0 1-3 0z"/><path d="M4 21h16" stroke-width="3"/>', border: '<path d="M4 4h16v16H4zM4 12h16M12 4v16"/>', sort: '<path d="M7 4v16m-3-3 3 3 3-3M14 6h7M14 12h5M14 18h3"/>', filter: '<path d="M4 5h16l-6.500 8v6l-3-1.500V13z"/>', sum: '<path d="M18 7V4H6l7 8-7 8h12v-3"/>', freeze: '<path d="M4 4h16v16H4zM4 10h16M10 4v16" /><path d="M4 7h16" stroke-width="1"/>' };
I.gantt = '<path d="M4 4v16h16"/><path d="M7.500 7h6M10 11.500h7M13 16h6" stroke-width="2.600"/>';
const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
function buildTools() {
  const t = $('tools'), b = (id, label, html, fn, pop) => { const e = el('button', { id, title: label, ariaLabel: label, innerHTML: html }); if (pop) e.setAttribute('aria-haspopup', 'menu'); e.onpointerdown = x => { if (x.pointerType === 'mouse') x.preventDefault(); }; e.onclick = () => { if (edit) commit(); fn(e); if (!pop) grab(); }; t.append(e); }, sep = () => t.append(el('i'));
  b('t-undo', `Undo (${MOD}Z)`, svg('undo'), () => step(undo, redo, true)); b('t-redo', `Redo (${MOD}Y)`, svg('redo'), () => step(redo, undo, false)); sep();
  b('nf', 'Number format', 'Automatic', e => menu(e, NFS().map(n => n && [n[0], () => styleSel({ nf: n[1] }), n[2]]).concat([null, ['Currency symbol…', () => menu(e, ['$', '€', '£', '¥', '₩', '₹', 'RM', 'CHF', 'kr', 'R$'].map(c => [c, () => { store.set('onesheet-cur', c); styleSel({ nf: curCode(c, 2) }); }]))]])), 1);
  b('t-dec', 'Fewer decimals', '.0', () => decimals(-1)); b('t-inc', 'More decimals', '.00', () => decimals(1)); sep();
  b('t-fs', 'Text size', 'Aa', e => menu(e, [['Small', 11], ['Normal', undefined], ['Large', 16], ['Heading', 20], ['Title', 26]].map(([n, z]) => [n, () => styleSel({ fs: z })])), 1);
  b('t-b', `Bold (${MOD}B)`, '<b>B</b>', () => toggle('b')); b('t-i', `Italic (${MOD}I)`, '<em>I</em>', () => toggle('i')); b('t-u', `Underline (${MOD}U)`, '<u>U</u>', () => toggle('u')); b('t-s', 'Strikethrough', '<s>S</s>', () => toggle('s'));
  b('t-c', 'Text color', '<b style="border-bottom:3px solid var(--danger);line-height:16px">A</b>', e => swatches(e, 'c'), 1); b('t-bg', 'Fill color', svg('fill'), e => swatches(e, 'bg'), 1); b('t-bd', 'Borders', svg('border'), e => menu(e, [['All borders', () => ({ bt: 1, bb: 1, bl: 1, br: 1 })], ['Outline', (r, c, b) => ({ ...(r === b.r1 && { bt: 1 }), ...(r === b.r2 && { bb: 1 }), ...(c === b.c1 && { bl: 1 }), ...(c === b.c2 && { br: 1 }) })], ['Top', (r, c, b) => r === b.r1 ? { bt: 1 } : {}], ['Bottom', (r, c, b) => r === b.r2 ? { bb: 1 } : {}], ['No borders', () => ({ bt: 0, bb: 0, bl: 0, br: 0 })]].map(([n, f]) => [n, () => styleSel(f)])), 1); sep();
  for (const a of ['left', 'center', 'right']) b('t-' + a, 'Align ' + a, svg(a), () => styleSel({ al: (styleOf(cur(), cur().view.r, cur().view.c) || {}).al === a ? undefined : a })); b('t-w', 'Wrap text', svg('wrap'), () => toggle('w')); sep();
  b('t-sum', 'Sum', svg('sum'), e => menu(e, ['SUM', 'AVERAGE', 'COUNT', 'MIN', 'MAX'].map(f => [f, () => quick(f), FN[f].desc])), 1); b('t-sort', 'Sort', svg('sort'), e => menu(e, [['Sort A → Z, 0 → 9', () => sortSel(false)], ['Sort Z → A, 9 → 0', () => sortSel(true)]]), 1); b('t-filter', 'Filter', svg('filter'), toggleFilter); b('t-freeze', 'Freeze rows and columns', svg('freeze'), e => freezeMenu(e), 1); sep(); b('t-gantt', 'Gantt chart from this table', svg('gantt') + 'Gantt', gToggle);
}
function decimals(d) { const S = cur(), v = S.view, b = rect(); styleSel((r, c) => ({ nf: shiftDecimals((styleOf(S, r, c) || {}).nf, d, getVal(S, b.r1 === b.r2 && b.c1 === b.c2 ? r : v.r, c)) })); }
function quick(fn) { // =SUM() next to the numbers
  const S = cur(), v = S.view, b = rect(), isN = (r, c) => typeof getVal(S, r, c) === 'number'; if (b.r1 !== b.r2) { let last = b.r2, full = true; for (let c = b.c1; c <= b.c2; c++) if (S.cells.has(K(b.r2, c))) full = false; const out = full ? b.r2 : b.r2 + 1; if (full) last--; return act(() => { for (let c = b.c1; c <= b.c2; c++) enter(S, out, c, `=${fn}(${boxA1({ r1: b.r1, r2: last, c1: c, c2: c })})`); Object.assign(v, { r: out, hr: out, c: b.c1, hc: b.c1 }); }); }
  let r = v.r - 1; while (r >= 0 && isN(r, v.c)) r--; let c = v.c - 1; if (r === v.r - 1) while (c >= 0 && isN(v.r, c)) c--; const a = r < v.r - 1 ? { r1: r + 1, r2: v.r - 1, c1: v.c, c2: v.c } : c < v.c - 1 ? { r1: v.r, r2: v.r, c1: c + 1, c2: v.c - 1 } : null; begin(`=${fn}(${a ? boxA1(a) + ')' : ''}`, 'f2');
}
function sortSel(desc) { const S = cur(), v = S.view; let b = rect(); const f = S.filter; if (b.r1 === b.r2) b = f && v.r >= f.r1 && v.r <= f.r2 && v.c >= f.c1 && v.c <= f.c2 ? { ...f } : region(S, v.r, v.c); b = { r1: b.r1, r2: Math.min(b.r2, used(S).r), c1: b.c1, c2: Math.min(b.c2, used(S).c) }; if (hasHeader(S, b)) b.r1++; if (b.r2 <= b.r1) return toast('There is nothing to sort here. Select a cell in a table.'); act(() => sortRows(S, b, v.c, desc)); toast(`Sorted rows ${b.r1 + 1} to ${b.r2 + 1} by column ${colName(v.c)}.`); }
function toggleFilter() { const S = cur(), v = S.view; if (S.filter) return act(() => prop(S, 'filter', null)); let b = rect(); if (b.r1 === b.r2) b = region(S, v.r, v.c); b.r2 = Math.min(b.r2, Math.max(used(S).r, b.r1)); if (b.r1 === b.r2) return toast('Select a cell in a table with a header row, then turn on the filter.'); act(() => prop(S, 'filter', { ...b, hide: {} })); }
function freezeMenu(e, x, y) { const S = cur(), v = S.view, f = (r, c) => () => act(() => { prop(S, 'fr', r); prop(S, 'fc', c); }); menu(e, [['Freeze first row', f(1, 0)], ['Freeze first column', f(0, 1)], [`Freeze up to ${addr(v.r, v.c)}`, f(v.r + 1, v.c + 1)], null, ['Unfreeze', f(0, 0)]], x, y); }

/* ---------- menus ---------- */
let popFrom = null; function closePop() { $('pop').hidden = true; popFrom?.setAttribute?.('aria-expanded', 'false'); popFrom = null; }
function openPop(anchor, nodes, x, y) { const p = $('pop'); if (popFrom && popFrom !== anchor) popFrom.setAttribute('aria-expanded', 'false'); popFrom = anchor || null; anchor?.setAttribute('aria-expanded', 'true'); p.replaceChildren(...nodes); p.hidden = false; if (anchor && x === undefined) { const r = anchor.getBoundingClientRect(); x = r.left; y = r.bottom + 4; if (y + p.offsetHeight > innerHeight - 8) y = r.top - p.offsetHeight - 4; } p.style.left = Math.max(8, Math.min(x, innerWidth - p.offsetWidth - 8)) + 'px'; p.style.top = Math.max(8, Math.min(y, innerHeight - p.offsetHeight - 8)) + 'px'; }
function menu(a, items, x, y) { const its = items.map(i => i ? el('button', { className: 'it', role: 'menuitem', onclick: () => { closePop(); i[1](); if ($('pop').hidden) grab(); } }, el('span', { textContent: i[0] }), ...(i[2] ? [el('kbd', { textContent: i[2] })] : [])) : el('hr')); openPop(a, its, x, y); its.find(i => i.tagName === 'BUTTON').focus({ preventScroll: true }); }
function swatches(a, k) { const d = el('div', { className: 'sw' }), S = cur(); d.append(el('button', { textContent: '⌀', title: 'None', ariaLabel: 'No color', onclick: () => { closePop(); styleSel({ [k]: undefined }); } })); for (const n in COLORS) { const b = el('button', { title: n, ariaLabel: n, textContent: k === 'c' ? 'A' : '', onclick: () => { closePop(); styleSel({ [k]: n }); } }); k === 'c' ? b.style.color = colorHex(n, 0, dark) : b.style.background = colorHex(n, 1, dark); d.append(b); } const v = (styleOf(S, S.view.r, S.view.c) || {})[k], c = el('input', { type: 'color', ariaLabel: 'Custom color', value: colorHex(v, k === 'bg', dark) || '#157a5b' }); c.style.cssText = 'grid-column:1/-1;width:100%'; c.onchange = () => { closePop(); styleSel({ [k]: c.value }); }; d.append(c); openPop(a, [d]); }
$('pop').addEventListener('keydown', e => { const L = [...$('pop').querySelectorAll('button,input')], i = L.indexOf(document.activeElement); if (e.key === 'Escape') { closePop(); grab(); } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && $('pop').querySelector('.it')) { e.preventDefault(); L[(i + (e.key === 'ArrowDown' ? 1 : -1) + L.length) % L.length].focus(); } });
addEventListener('pointerdown', e => { if (!$('pop').hidden && !$('pop').contains(e.target) && !popFrom?.contains(e.target)) closePop(); }, true);
function filterPop(c, x, y) {
  const S = cur(), f = S.filter, vals = new Set(), hid = new Set(f.hide[c] || []); for (let r = f.r1 + 1; r <= f.r2; r++) vals.add(show(getVal(S, r, c), styleOf(S, r, c)));
  const L = [...vals].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b, undefined, { numeric: true })), list = el('div', { className: 'list' }), q = el('input', { type: 'search', placeholder: 'Search values', ariaLabel: 'Search values' }), sel = new Set(L.filter(v => !hid.has(v)));
  const all = el('input', { type: 'checkbox' }), shown = () => L.filter(v => v.toLowerCase().includes(q.value.toLowerCase())), fillL = () => { const s = shown(); all.checked = s.every(v => sel.has(v)); list.replaceChildren(el('label', {}, all, 'All'), ...s.slice(0, 500).map(v => el('label', {}, el('input', { type: 'checkbox', checked: sel.has(v), onchange: e => { e.target.checked ? sel.add(v) : sel.delete(v); all.checked = shown().every(v => sel.has(v)); } }), v || '(empty)')), ...(s.length > 500 ? [el('label', { textContent: `${s.length - 500} more. Search to narrow the list.` })] : [])); };
  all.onchange = () => { for (const v of shown()) all.checked ? sel.add(v) : sel.delete(v); fillL(); }; q.oninput = fillL; fillL(); const sort = d => () => { closePop(); act(() => sortRows(S, { ...f, r1: f.r1 + 1 }, c, d)); grab(); }; const done = () => { const keep = q.value ? new Set(shown().filter(v => sel.has(v))) : sel, hide = L.filter(v => !keep.has(v)); if (hide.length === L.length) return toast('Keep at least one value checked.'); closePop(); act(() => { const h = { ...f.hide }; hide.length ? h[c] = hide : delete h[c]; prop(S, 'filter', { ...f, hide: h }); }); grab(); }; q.onkeydown = e => { if (e.key === 'Enter') done(); };
  openPop(null, [el('button', { className: 'it', textContent: 'Sort A → Z, 0 → 9', onclick: sort(false) }), el('button', { className: 'it', textContent: 'Sort Z → A, 9 → 0', onclick: sort(true) }), el('div', { className: 'flt' }, q, list, el('div', { className: 'row' }, el('button', { textContent: 'Clear', onclick: () => { for (const v of L) sel.add(v); q.value = ''; done(); } }), el('button', { className: 'primary', textContent: 'Apply', onclick: done })))], x, y); q.focus();
}
function cellMenu(x, y) {
  const S = cur(), b = rect(), R = b.r2 - b.r1 + 1, C = b.c2 - b.c1 + 1, n = (k, w) => k === 1 ? w : k + ' ' + w + 's', fc = fullCols(S, b), fr = fullRows(S, b), it = [['Cut', () => viaMenu('cut'), MOD + 'X'], ['Copy', () => viaMenu('copy'), MOD + 'C'], ['Paste', () => pasteMenu(), MOD + 'V'], null];
  if (!fc) it.push([`Insert ${n(R, 'row')} above`, () => act(() => insDel(S, 'r', b.r1, R))], [`Insert ${n(R, 'row')} below`, () => act(() => insDel(S, 'r', b.r2 + 1, R))], [`Delete ${n(R, 'row')}`, () => act(() => insDel(S, 'r', b.r1, -R))], null); if (!fr) it.push([`Insert ${n(C, 'column')} left`, () => act(() => insDel(S, 'c', b.c1, C))], [`Insert ${n(C, 'column')} right`, () => act(() => insDel(S, 'c', b.c2 + 1, C))], [`Delete ${n(C, 'column')}`, () => act(() => insDel(S, 'c', b.c1, -C))], null);
  it.push(['Fit column width', () => act(() => { for (let c = b.c1; c <= b.c2; c++) autoCol(S, c); })], ['Clear contents', clearSel, 'Del'], ['Clear formatting', () => act(() => { for (const [r, c] of cellsIn(S, b)) put(S.styles, K(r, c), undefined); })]); menu(null, it, x, y);
}
function tabMenu(x, y) { const i = doc.active, S = cur(), mv = d => () => act(() => { const a = [...doc.sheets]; a.splice(i + d, 0, a.splice(i, 1)[0]); prop(doc, 'sheets', a); doc.active = i + d; }); menu(null, [['Rename', () => renameTab(i)], ['Duplicate', () => { const n = freeName(S.name + ' copy'); act(() => { const c = { ...newSheet(n), rows: S.rows, cols: S.cols, fr: S.fr, fc: S.fc, cells: new Map(S.cells), styles: new Map(S.styles), colW: new Map(S.colW), rowH: new Map(S.rowH), filter: S.filter, gantt: S.gantt }, a = [...doc.sheets]; a.splice(i + 1, 0, c); prop(doc, 'sheets', a); doc.active = i + 1; }); }], ...(i ? [['Move left', mv(-1)]] : []), ...(i < doc.sheets.length - 1 ? [['Move right', mv(1)]] : []), ...(doc.sheets.length > 1 ? [null, ['Delete', () => { act(() => { prop(doc, 'sheets', doc.sheets.filter(s => s !== S)); doc.active = Math.max(0, i - 1); }); toast(`Deleted “${S.name}”.`, ['Undo', () => step(undo, redo, true)]); }]] : [])], x, y); }
function renameTab(i) { const S = doc.sheets[i], b = $('tabs').children[i], inp = el('input', { value: S.name, ariaLabel: 'Sheet name' }); let done = false; const end = (ok, stay) => { if (done) return; if (ok && !renameSheet(S, inp.value) && stay) return inp.select(); done = true; inp.remove(); paintUI(); if (stay || !ok) grab(); }; b.replaceWith(inp); inp.focus(); inp.select(); inp.onblur = () => end(true, false); inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') end(true, true); if (e.key === 'Escape') end(false); }; }
$('add').onclick = () => { if (edit) commit(); act(() => { const a = [...doc.sheets]; a.splice(doc.active + 1, 0, newSheet(freeName('Sheet ' + (doc.sheets.length + 1)))); prop(doc, 'sheets', a); doc.active++; }); scr.scrollTo(0, 0); grab(); };

/* ---------- mouse and touch ---------- */
const pt = e => { const r = scr.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function hit(px, py) {
  const S = cur(), q = geo(S), b = rect(); if (px >= scr.clientWidth || py >= scr.clientHeight) return { t: 'bar' }; const p = cellAt(px, py);
  if (py < HH && px < HW) return { t: 'all' };
  if (py < HH) { const x = colX(S, p.c), e = x + q.x[p.c + 1] - q.x[p.c]; return { t: 'col', ...p, size: e - px < 5 ? p.c : px - x < 5 && p.c ? p.c - 1 : -1 }; } if (px < HW) { const y = rowY(S, p.r), e = y + q.y[p.r + 1] - q.y[p.r]; return { t: 'row', ...p, size: e - py < 4 ? p.r : py - y < 4 && p.r ? p.r - 1 : -1 }; }
  const ex = colX(S, b.c2) + q.x[b.c2 + 1] - q.x[b.c2], ey = rowY(S, b.r2) + q.y[b.r2 + 1] - q.y[b.r2]; if (!edit && !COARSE && Math.abs(px - ex) < 6 && Math.abs(py - ey) < 6) return { t: 'fill', ...p };
  const f = S.filter; if (f && p.r === f.r1 && p.c >= f.c1 && p.c <= f.c2) { const x = colX(S, p.c) + q.x[p.c + 1] - q.x[p.c], y = rowY(S, p.r) + q.y[p.r + 1] - q.y[p.r]; if (px > x - 20 && py > y - 20) return { t: 'filter', ...p, x: x - 19, y }; } return { t: 'cell', ...p };
}
scr.addEventListener('pointerdown', e => {
  const [px, py] = pt(e), h = hit(px, py); if (h.t === 'bar' || e.pointerType === 'touch') return; if (e.button === 2) { const b = rect(), p = h; e.preventDefault(); if (edit) commit(); if (h.t === 'col' && !(fullCols(cur(), b) && p.c >= b.c1 && p.c <= b.c2)) selBox({ r1: 0, r2: cur().rows - 1, c1: p.c, c2: p.c }); else if (h.t === 'row' && !(fullRows(cur(), b) && p.r >= b.r1 && p.r <= b.r2)) selBox({ r1: p.r, r2: p.r, c1: 0, c2: cur().cols - 1 }); else if (h.t === 'cell' && !(p.r >= b.r1 && p.r <= b.r2 && p.c >= b.c1 && p.c <= b.c2)) select(p.r, p.c); return; }
  if (e.button) return; e.preventDefault(); press(h, e, px, py);
});
function press(h, e, px, py) {
  const S = cur(), v = S.view; tabCol = null; const kind = h.t === 'col' ? 'c' : h.t === 'row' ? 'r' : null;
  if (edit && canPick() && (h.t === 'cell' || (kind && h.size < 0))) { const r0 = kind === 'c' ? 0 : h.r, c0 = kind === 'r' ? 0 : h.c; if (e.shiftKey && edit.pick) pickRef(edit.pick.r0, edit.pick.c0, h.r, h.c); else pickRef(r0, c0, kind === 'c' ? 0 : h.r, kind === 'r' ? 0 : h.c, kind); drag = { t: 'pick', r0, c0, kind }; return startDrag(e); }
  if (edit) { if (edit.S === S && h.t === 'cell' && h.r === edit.r && h.c === edit.c) return ed.focus(); if (!commit()) return; if (cur() !== S) return; }
  if (h.t === 'filter') return filterPop(h.c, scr.getBoundingClientRect().left + h.x, scr.getBoundingClientRect().top + h.y + 4);
  if (kind && h.size >= 0) { drag = { t: 'size', size: kind, i: h.size, pos: kind === 'c' ? px : py }; return startDrag(e); } if (h.t === 'all') { selBox({ r1: 0, c1: 0, r2: S.rows - 1, c2: S.cols - 1 }); return grab(); }
  if (h.t === 'fill') { drag = { t: 'fill', src: rect(), fill: null }; return startDrag(e); }
  if (kind === 'c') { Object.assign(v, e.shiftKey ? { r: 0, hr: S.rows - 1, hc: h.c } : { r: 0, hr: S.rows - 1, c: h.c, hc: h.c }); } else if (kind === 'r') Object.assign(v, e.shiftKey ? { c: 0, hc: S.cols - 1, hr: h.r } : { c: 0, hc: S.cols - 1, r: h.r, hr: h.r }); else { if (!e.shiftKey) { v.r = h.r; v.c = h.c; } v.hr = h.r; v.hc = h.c; } drag = { t: 'sel', kind }; draw(); ui(); grab(); startDrag(e);
}
let last = null, auto = 0; function startDrag(e) { try { scr.setPointerCapture(e.pointerId); } catch {} draw(); }
function dragTo(px, py) {
  const S = cur(), v = S.view, p = cellAt(Math.max(HW, Math.min(scr.clientWidth - 1, px)), Math.max(HH, Math.min(scr.clientHeight - 1, py)));
  if (drag.t === 'size') { drag.pos = drag.size === 'c' ? Math.max(colX(S, drag.i) + 20, px) : Math.max(rowY(S, drag.i) + 12, py); } else if (drag.t === 'pick') pickRef(drag.r0, drag.c0, drag.kind === 'c' ? 0 : p.r, drag.kind === 'r' ? 0 : p.c, drag.kind);
  else if (drag.t === 'sel') { if (drag.kind !== 'c') v.hr = p.r; if (drag.kind !== 'r') v.hc = p.c; ui(); }
  else { const s = drag.src, dv = p.r > s.r2 ? p.r - s.r2 : p.r < s.r1 ? p.r - s.r1 : 0, dh = p.c > s.c2 ? p.c - s.c2 : p.c < s.c1 ? p.c - s.c1 : 0; drag.fill = !dv && !dh ? null : Math.abs(dv) * DEF_H >= Math.abs(dh) * DEF_W * .6 && dv ? { ...s, r1: Math.min(s.r1, p.r), r2: Math.max(s.r2, p.r) } : dh ? { ...s, c1: Math.min(s.c1, p.c), c2: Math.max(s.c2, p.c) } : null; } draw();
}
scr.addEventListener('pointermove', e => { const [px, py] = pt(e); if (drag) { last = [px, py]; dragTo(px, py); if (!auto && drag.t !== 'size') auto = requestAnimationFrame(function f() { auto = 0; if (!drag || !last) return; const [x, y] = last, dx = x > scr.clientWidth - 8 ? 1 : x < HW ? -1 : 0, dy = y > scr.clientHeight - 8 ? 1 : y < HH ? -1 : 0; if ((dx && drag.kind !== 'r') || (dy && drag.kind !== 'c')) { scr.scrollBy(drag.kind === 'r' ? 0 : dx * 14, drag.kind === 'c' ? 0 : dy * 14); dragTo(x, y); auto = requestAnimationFrame(f); } }); return; } if (e.pointerType === 'touch') return; const h = hit(px, py); scr.style.cursor = h.t === 'fill' ? 'crosshair' : h.size >= 0 ? (h.t === 'col' ? 'col-resize' : 'row-resize') : h.t === 'filter' ? 'pointer' : 'cell'; });
function drop() { if (!drag) return; const S = cur(), d = drag; drag = null; last = null; if (d.t === 'size') { const n = Math.round(d.size === 'c' ? d.pos - colX(S, d.i) : d.pos - rowY(S, d.i)), b = rect(), many = d.size === 'c' ? fullCols(S, b) && d.i >= b.c1 && d.i <= b.c2 : fullRows(S, b) && d.i >= b.r1 && d.i <= b.r2, cn = geo(S)[d.size === 'c' ? 'x' : 'y']; if (n !== cn[d.i + 1] - cn[d.i]) act(() => { for (let i = many ? (d.size === 'c' ? b.c1 : b.r1) : d.i, e = many ? (d.size === 'c' ? b.c2 : b.r2) : d.i; i <= e; i++) put(d.size === 'c' ? S.colW : S.rowH, i, n); }); } else if (d.fill) { act(() => fill(S, d.src, d.fill)); selBox(d.fill); } draw(); }
scr.addEventListener('pointerup', drop); scr.addEventListener('pointercancel', () => { drag = null; draw(); });
scr.addEventListener('dblclick', e => { const h = hit(...pt(e)), S = cur(); if (h.size >= 0) return act(() => { if (h.t === 'col') { const b = rect(); if (fullCols(S, b) && h.size >= b.c1 && h.size <= b.c2) for (let c = b.c1; c <= b.c2; c++) autoCol(S, c); else autoCol(S, h.size); } else autoRow(S, h.size); }); if (h.t === 'cell' && !(edit && canPick())) { if (!edit) begin(null, 'dbl'); } else if (h.t === 'fill') { const b = rect(), side = b.c1 > 0 ? b.c1 - 1 : b.c2 + 1; let r = b.r2; while (S.cells.has(K(r + 1, side))) r++; if (r > b.r2) { act(() => fill(S, b, { ...b, r2: r })); selBox({ ...b, r2: r }); } } });
scr.addEventListener('click', e => { if (e.pointerType !== 'touch') return; const h = hit(...pt(e)); if (h.t === 'bar') return; if (h.t === 'cell' && !edit && h.r === cur().view.r && h.c === cur().view.c && cur().view.hr === h.r && cur().view.hc === h.c) return begin(null, 'dbl'); h.size = -1; press(h, e, 0, 0); drag = null; });
scr.addEventListener('contextmenu', e => { e.preventDefault(); const h = hit(...pt(e)); if (h.t === 'bar') return; if (e.pointerType === 'touch' && h.t === 'cell') select(h.r, h.c); cellMenu(e.clientX, e.clientY); });
scr.addEventListener('scroll', () => { draw(); if (!$('sugg').hidden) requestAnimationFrame(suggest); }); scr.addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false }); new ResizeObserver(() => { paint(); }).observe($('grid'));
addEventListener('scroll', () => scrollTo(0, 0));

/* ---------- clipboard ---------- */
let pasteVals = false, menuCopy = false;
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function tableHTML(S, b) { let o = '<table>', h = geo(S).hidden; for (let r = b.r1; r <= b.r2; r++) { if (h.has(r)) continue; o += '<tr>'; for (let c = b.c1; c <= b.c2; c++) { const s = styleOf(S, r, c) || {}, v = getVal(S, r, c), k = colorHex(s.c, 0), f = colorHex(s.bg, 1), al = s.al || (typeof v === 'number' ? 'right' : ''); o += '<td style="' + (s.b ? 'font-weight:600;' : '') + (s.i ? 'font-style:italic;' : '') + (s.u || s.s ? `text-decoration:${s.u ? 'underline ' : ''}${s.s ? 'line-through' : ''};` : '') + (k ? `color:${k};` : '') + (f ? `background:${f};` : '') + (al ? `text-align:${al};` : '') + (s.fs ? `font-size:${s.fs}px;` : '') + '">' + esc(show(v, s)).replace(/\n/g, '<br>') + '</td>'; } o += '</tr>'; } return o + '</table>'; }
const clampB = (S, b) => { const U = used(S); return { ...b, r2: fullCols(S, b) ? Math.max(b.r1, Math.min(b.r2, U.r)) : b.r2, c2: fullRows(S, b) ? Math.max(b.c1, Math.min(b.c2, U.c)) : b.c2 }; };
function onCopy(e, cut) { if (edit) return; const S = cur(), b = clampB(S, rect()), rows = []; e.preventDefault(); const h = geo(S).hidden, src = []; for (let r = b.r1; r <= b.r2; r++) { if (h.has(r)) continue; const l = [], k = []; for (let c = b.c1; c <= b.c2; c++) { const s = styleOf(S, r, c), t = show(getVal(S, r, c), s); l.push(/["\n\t]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t); k.push({ r, c, v: S.cells.get(K(r, c)), s, val: getVal(S, r, c) }); } rows.push(l.join('\t')); src.push(k); } const text = rows.join('\n'); e.clipboardData.setData('text/plain', text); e.clipboardData.setData('text/html', tableHTML(S, b)); clip = { S, b, cut: cut && src.length === b.r2 - b.r1 + 1, src, text, live: true }; if (cut && !clip.cut) toast('Some rows are hidden by the filter, so this was copied, not cut.'); draw(); }
document.addEventListener('copy', e => { if (document.activeElement === ed || menuCopy) onCopy(e, false); }); document.addEventListener('cut', e => { if (document.activeElement === ed || menuCopy) onCopy(e, true); });
document.addEventListener('paste', e => { if (document.activeElement !== ed || edit) return; e.preventDefault(); paste(e.clipboardData.getData('text/plain'), pasteVals); pasteVals = false; });
function viaMenu(k) { menuCopy = true; ed.focus(); if (!document.execCommand(k)) toast(`Press ${MOD}${k === 'cut' ? 'X' : 'C'} instead.`); menuCopy = false; }
async function pasteMenu() { try { paste(await navigator.clipboard.readText()); } catch { if (clip) paste(clip.text); else toast(`The browser blocked reading the clipboard. Press ${MOD}V instead.`); } }
function paste(text, vals) {
  text = text.replace(/\r\n?/g, '\n'); const S = cur(), sel = rect(), own = clip && clip.text.replace(/\r\n?/g, '\n') === text ? clip : null; if (!text && !own) return;
  if (own && own.cut && doc.sheets.includes(own.S)) { const h = own.b.r2 - own.b.r1, w = own.b.c2 - own.b.c1; act(() => { if (sel.r1 + h >= S.rows) prop(S, 'rows', sel.r1 + h + 1); if (sel.c1 + w >= S.cols) prop(S, 'cols', sel.c1 + w + 1); moveBlock(own.S, own.b, S, sel.r1, sel.c1); }); clip = null; return selBox({ r1: sel.r1, c1: sel.c1, r2: sel.r1 + h, c2: sel.c1 + w }); }
  const D = own ? own.src : parseDelim(text, '\t'), h = D.length, w = Math.max(...D.map(l => l.length)), R = sel.r2 - sel.r1 + 1, C = sel.c2 - sel.c1 + 1, H2 = R % h === 0 ? R : h, W2 = C % w === 0 ? C : w; if (sel.r1 + H2 > MAXR || sel.c1 + W2 > COLS) return toast('That does not fit on the sheet from here.');
  act(() => { for (let i = 0; i < H2; i++) for (let j = 0; j < W2; j++) { const r = sel.r1 + i, c = sel.c1 + j, x = D[i % h][j % w]; if (x === undefined) continue; if (own) { if (vals) setCell(S, r, c, x.val === null ? undefined : x.val instanceof XErr ? x.val.e : typeof x.val === 'string' && /^['=]/.test(x.val) ? "'" + x.val : x.val); else { setCell(S, r, c, isF(x.v) ? shiftF(x.v, r - x.r, c - x.c) : x.v); put(S.styles, K(r, c), x.s); } } else enter(S, r, c, x); } }); selBox({ r1: sel.r1, c1: sel.c1, r2: sel.r1 + H2 - 1, c2: sel.c1 + W2 - 1 });
}

/* ---------- find and replace ---------- */
function openFind() { $('find').hidden = false; $('fq').focus(); $('fq').select(); findAll(); }
function findAll() { const q = $('fq').value.toLowerCase(), S = cur(); found = []; if (q) for (const k of [...S.cells.keys()].sort((a, b) => a - b)) { const r = kr(k), c = kc(k); if (show(getVal(S, r, c), styleOf(S, r, c)).toLowerCase().includes(q) || (isF(S.cells.get(k)) && S.cells.get(k).toLowerCase().includes(q))) found.push(k); } const i = found.indexOf(K(S.view.r, S.view.c)); $('fn').textContent = q ? found.length ? (i + 1 || '–') + ' of ' + found.length : 'None' : ''; }
function findGo(d) { findAll(); if (!found.length) return; const k = K(cur().view.r, cur().view.c); let i = d > 0 ? found.findIndex(x => x > k) : found.findLastIndex(x => x < k); if (i < 0) i = d > 0 ? 0 : found.length - 1; select(kr(found[i]), kc(found[i])); findAll(); }
function replaceIn(ks) { const q = $('fq').value, S = cur(), rx = new RegExp(q.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'), 'gi'); let n = 0, skipd = 0; act(() => { for (const k of ks) { const r = kr(k), c = kc(k), o = editText(S, r, c), t = o.replace(rx, () => $('fr').value); if (t !== o) { enter(S, r, c, t); n++; } else skipd++; } }); return n; }
$('find').onclick = e => { const f = e.target.dataset?.f; if (!f) return; if (f === 'x') { $('find').hidden = true; return grab(); } if (f === 'next' || f === 'prev') return findGo(f === 'next' ? 1 : -1); findAll(); if (f === 'all') { const n = replaceIn(found); findAll(); return toast(n ? `Replaced in ${n} cell${n > 1 ? 's' : ''}.` : 'Nothing to replace.'); } const k = K(cur().view.r, cur().view.c); if (found.includes(k)) replaceIn([k]); findGo(1); };
$('fq').oninput = findAll; $('find').onkeydown = e => { if (e.key === 'Escape') { $('find').hidden = true; grab(); } if (e.key === 'Enter' && e.target.id === 'fq') { e.preventDefault(); findGo(e.shiftKey ? -1 : 1); } };
$('name').onfocus = () => $('name').select(); $('name').onkeydown = e => { if (e.key === 'Escape') { $('name').blur(); ui(); grab(); } if (e.key !== 'Enter') return; const t = $('name').value.trim(), i = t.lastIndexOf('!'), n = i > 0 ? t.slice(0, i).replace(/^'|'$/g, '') : null, S = n ? findSheet(n) : cur(), b = parseA1(t.slice(i + 1)); if (!S || !b) { toast('Type a cell such as B12, or a range such as A1:C9.'); return $('name').select(); } if (edit) commit(); goSheet(doc.sheets.indexOf(S)); if (b.r2 >= S.rows || b.c2 >= S.cols) act(() => { prop(S, 'rows', Math.max(S.rows, b.r2 + 1)); prop(S, 'cols', Math.max(S.cols, b.c2 + 1)); }); $('name').blur(); selBox(b); reveal(b.r1, b.c1); grab(); };
$('title').onchange = () => act(() => prop(doc, 'title', $('title').value.trim() || 'Untitled')); $('title').onkeydown = e => { if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape') $('title').value = doc.title; $('title').blur(); grab(); } };
addEventListener('keydown', e => { const m = MAC ? e.metaKey : e.ctrlKey; if (m && !e.defaultPrevented && document.activeElement !== ed && document.activeElement !== fbox && /^[sf]$/i.test(e.key)) { e.preventDefault(); e.key.toLowerCase() === 's' ? saveNow() : openFind(); } });

/* ---------- Gantt: a pane beside the grid, one bar per row, drawn from ordinary cells ----------
   sheet.gantt = { r: header row, task, start, end, days, prog, dep, id: column numbers or -1, zoom, show, push, w }
   End dates are inclusive. A row with a start and no end (or 0 days) is a milestone. */
const gscr = $('gscr'), gcv = $('gcv'), gx = gcv.getContext('2d'), GCOLS = [['task', 'Task name'], ['start', 'Start date'], ['end', 'End date'], ['days', 'Days, if there is no end date'], ['prog', 'Progress'], ['dep', 'Depends on'], ['id', 'Task ID']];
const PPD = { day: 28, week: 11, month: 3.6 }, GRX = { start: /^(planned )?(start|begin|from)/i, end: /^(planned )?(end|finish|due|deadline|until|to$)/i, days: /^(days|duration|length)/i, prog: /^(progress|done|%|percent|complet)/i, dep: /^(depend|after|predecessor|blocked|waits? )/i, id: /^(id|#|no\.?|wbs)$/i, task: /^(task|name|title|activity|what|item|step|phase|milestone|project)/i };
let gdrag = null, gTop = 0, gOrg = null, gFocus = null;
const gantt = () => { const G = cur().gantt; return G && G.show ? G : null; };
const isDay = v => typeof v === 'number' && v >= 1 && v < 2958466;
function gRead(S) { // tasks by row, with dependencies resolved to rows
  const G = S.gantt, rows = new Map(), names = new Map(), at = (r, c) => c < 0 ? null : getVal(S, r, c), key = v => v === null || v instanceof XErr ? '' : show(v).trim().toLowerCase();
  for (let r = G.r + 1, z = used(S).r; r <= z; r++) {
    for (const c of [G.id, G.task]) { const k = key(at(r, c)); if (k && !names.has(k)) names.set(k, r); }
    const a = at(r, G.start); if (!isDay(a)) continue; const s = Math.floor(a), z2 = at(r, G.end), n = at(r, G.days), e = isDay(z2) ? Math.max(s, Math.floor(z2)) : typeof n === 'number' && n > 0 ? s + Math.ceil(n) - 1 : null, p = at(r, G.prog);
    rows.set(r, { r, name: G.task < 0 ? '' : show(at(r, G.task)), s, e: e ?? s, ms: e === null || (G.days >= 0 && n === 0), p: typeof p === 'number' ? Math.max(0, Math.min(1, p > 1 ? p / 100 : p)) : p === true ? 1 : 0, deps: [], miss: [] });
  }
  if (G.dep >= 0) for (const t of rows.values()) { const v = at(t.r, G.dep), all = key(v); if (!all) continue; for (const k of names.has(all) ? [all] : all.split(/[,;\n]/)) { const n = k.trim(), d = names.get(n); if (!n) continue; if (d === undefined || d === t.r) t.miss.push(n); else if (rows.has(d)) t.deps.push(d); } }
  return rows;
}
const gRows = S => { const q = geo(S); return q.tasks || (q.tasks = gRead(S)); };
const need = (p, t) => p.ms ? p.s : t.ms ? p.e : p.e + 1; // first day a dependent task may start
function gSpan(S) { // first and last day on the timeline
  if (gdrag) return gOrg; let a = Infinity, b = -Infinity; for (const t of gRows(S).values()) { a = Math.min(a, t.s); b = Math.max(b, t.e); } const now = Math.floor(nowSerial()); if (a === Infinity) a = b = now; if (now > a - 45 && now < b + 45) { a = Math.min(a, now); b = Math.max(b, now); }
  const u = PPD[S.gantt.zoom], pad = Math.ceil(90 / u); a -= pad; a -= (toDate(a).getUTCDay() + 6) % 7; return { a, n: Math.max(b + pad * 2 - a, Math.ceil(gscr.clientWidth / u)) };
}
function gLayout() { // called before the grid is measured
  const G = gantt(), p = $('gantt'); HH = G ? 40 : 24; p.hidden = !G; const w = G ? Math.round($('grid').clientWidth * Math.min(.85, Math.max(.15, G.w || .5))) + 'px' : '0px'; if (p.style.width !== w) { p.style.width = w; scr.style.right = w; }
}
function gPaint() {
  const S = cur(), G = gantt(); if (!G) return; const q = geo(S), u = PPD[G.zoom], R = gRows(S), sp = gSpan(S), W = gscr.offsetWidth, H = gscr.offsetHeight, d = devicePixelRatio || 1, z = $('gsize').style, w = sp.n * u + 'px', h = HH + q.y[S.rows] + 60 + 'px';
  if (z.width !== w) z.width = w; if (z.height !== h) z.height = h;
  if (gOrg && gOrg.S === S && gOrg.u === u && gOrg.a !== sp.a) gscr.scrollLeft += (gOrg.a - sp.a) * u; const first = !gOrg || gOrg.S !== S || gOrg.u !== u; if (!gdrag) gOrg = { S, u, a: sp.a, n: sp.n };
  if (first) { const f = gFocus ?? Math.min(...[...R.values()].map(t => t.s), Infinity); gFocus = null; gscr.scrollLeft = isFinite(f) ? (f - sp.a) * u - 40 : 0; }
  if (Math.abs(gscr.scrollTop - sy()) > 1) gscr.scrollTop = sy(); gTop = gscr.scrollTop;
  if (gcv.width !== Math.round(W * d) || gcv.height !== Math.round(H * d)) { gcv.width = Math.round(W * d); gcv.height = Math.round(H * d); gcv.style.width = W + 'px'; gcv.style.height = H + 'px'; }
  const c = gx, X = v => (v - sp.a) * u - gscr.scrollLeft, d0 = Math.floor(sp.a + gscr.scrollLeft / u), d1 = Math.ceil(sp.a + (gscr.scrollLeft + W) / u), now = Math.floor(nowSerial());
  c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = T.bg; c.fillRect(0, 0, W, H); c.textBaseline = 'middle'; c.textAlign = 'left';
  // days, weeks or months
  c.fillStyle = T.head; if (G.zoom !== 'month') for (let i = d0; i <= d1; i++) if (toDate(i).getUTCDay() % 6 === 0) c.fillRect(X(i), HH, u, H);
  c.fillRect(0, 0, W, HH); c.font = '12px ' + T.font; const mon = G.zoom === 'month';
  for (let i = d0 - 370; i <= d1; i++) {
    const D = toDate(i), dd = D.getUTCDate(), m = D.getUTCMonth(), y = D.getUTCFullYear(), x = X(i), major = mon ? dd === 1 && m === 0 : dd === 1;
    if (major || i === d0 - 370) { const nx = X(mon ? serial(y + 1, 0, 1) : serial(y, m + 1, 1)); if (nx > 0) { c.fillStyle = T.strong; c.fillRect(x, 0, 1, 20); const t = mon ? String(y) : MONTHS[m] + ' ' + y, tw = c.measureText(t).width; c.fillStyle = T.fg; const tx = Math.max(x, 0) + 6; if (tx + tw < nx) c.fillText(t, tx, 11); } }
    if (i < d0 - 31) continue; const minor = G.zoom === 'day' || (mon ? dd === 1 : D.getUTCDay() === 1); if (!minor) continue;
    c.fillStyle = T.grid; c.fillRect(x, 20, 1, H); const on = i === now && G.zoom === 'day'; if (on) { c.fillStyle = T.accent; c.beginPath(); c.roundRect(x + 3, 22, u - 5, 16, 5); c.fill(); }
    c.fillStyle = on ? T.bg : T.muted; if (G.zoom === 'day') { c.textAlign = 'center'; c.fillText(dd, x + u / 2 + .5, 31); c.textAlign = 'left'; } else c.fillText(mon ? MONTHS[m].slice(0, 3) : dd, x + 5, 31);
  }
  const fy = HH + q.y[q.fr], act = S.view.r, geom = t => { const o = gdrag && gdrag.t && gdrag.t.r === t.r ? gdrag : t, y = rowY(S, t.r), hh = q.y[t.r + 1] - q.y[t.r], b = Math.min(18, hh - 6); return { x: X(o.s), x2: X(o.e + 1), y: y + (hh - b) / 2, b, m: y + hh / 2, on: hh > 8 }; };
  for (const [r0, r1, ya, yb] of [[0, q.fr - 1, HH, fy], [Math.max(q.fr, at(q.y, sy() + q.y[q.fr])), at(q.y, sy() + H - HH), fy, H]]) {
    if (r1 < r0) continue; c.save(); c.beginPath(); c.rect(0, ya, W, yb - ya); c.clip();
    for (let r = r0; r <= r1; r++) { const y = rowY(S, r), hh = q.y[r + 1] - q.y[r]; if (!hh) continue; if (r === act) { c.fillStyle = T.sel; c.fillRect(0, y, W, hh); } c.fillStyle = T.grid; c.fillRect(0, y + hh - 1, W, 1); }
    c.fillStyle = T.danger; if (X(now) > -2) c.fillRect(X(now) + (G.zoom === 'day' ? u / 2 : 0), ya, 1.5, yb - ya);
    if (ya === fy) for (const t of R.values()) for (const p of t.deps) { // arrows
      const P = R.get(p); if (!P || q.hidden.has(p) || q.hidden.has(t.r) || Math.max(p, t.r) < r0 || Math.min(p, t.r) > r1) continue; const a = geom(P), b = geom(t), o1 = gdrag && gdrag.t && gdrag.t.r === p ? { ...P, s: gdrag.s, e: gdrag.e } : P, o2 = gdrag && gdrag.t && gdrag.t.r === t.r ? { ...t, s: gdrag.s } : t, bad = o2.s < need(o1, o2);
      const x1 = P.ms ? a.x + u / 2 + 7 : a.x2 - 1, x2 = t.ms ? b.x + u / 2 - 8 : b.x, dn = t.r > p ? 1 : -1, mid = b.m - dn * (q.y[t.r + 1] - q.y[t.r]) / 2; c.strokeStyle = c.fillStyle = bad ? T.danger : T.strong; c.lineWidth = 1.3; c.beginPath(); c.moveTo(x1, a.m); if (x2 - x1 >= 14) { c.lineTo(x1 + 7, a.m); c.lineTo(x1 + 7, b.m); } else { c.lineTo(x1 + 7, a.m); c.lineTo(x1 + 7, mid); c.lineTo(x2 - 9, mid); c.lineTo(x2 - 9, b.m); } c.lineTo(x2 - 3, b.m); c.stroke(); c.beginPath(); c.moveTo(x2, b.m); c.lineTo(x2 - 6, b.m - 3.5); c.lineTo(x2 - 6, b.m + 3.5); c.fill(); }
    for (let r = r0; r <= r1; r++) { const t = R.get(r); if (!t || q.hidden.has(r)) continue; const k = geom(t); if (!k.on) continue; const s = G.task >= 0 && styleOf(S, r, G.task), col = (s && s.bg && colorHex(s.bg, COLORS[s.bg] ? 0 : 1, dark)) || T.accent; let end = k.x2; c.fillStyle = col;
      if (t.ms) { const cx = k.x + u / 2; c.beginPath(); c.moveTo(cx, k.m - 8); c.lineTo(cx + 8, k.m); c.lineTo(cx, k.m + 8); c.lineTo(cx - 8, k.m); c.fill(); end = cx + 8; }
      else { const bw = Math.max(3, k.x2 - k.x - 1); c.save(); c.beginPath(); c.roundRect(k.x, k.y, bw, k.b, Math.min(5, bw / 2)); c.clip(); c.fillStyle = T.bg; c.fillRect(k.x, k.y, bw, k.b); c.fillStyle = col; c.globalAlpha = .38; c.fillRect(k.x, k.y, bw, k.b); c.globalAlpha = 1; c.fillRect(k.x, k.y, bw * t.p, k.b); c.restore(); end = k.x + bw; }
      const lab = gdrag && gdrag.t && gdrag.t.r === r ? gLabel(gdrag) : t.name; if (lab) { c.font = '12px ' + T.font; const lx = end + (R.size && [...R.values()].some(o => o.deps.includes(r)) ? 13 : 6), tw = c.measureText(lab).width; c.fillStyle = T.bg; c.globalAlpha = .8; c.fillRect(lx - 2, k.m - 8, tw + 4, 16); c.globalAlpha = 1; c.fillStyle = T.fg; c.fillText(lab, lx, k.m + .5); } }
    if (gdrag && gdrag.mode === 'new' && gdrag.r >= r0 && gdrag.r <= r1) { const y = rowY(S, gdrag.r), hh = q.y[gdrag.r + 1] - q.y[gdrag.r]; c.fillStyle = T.accent; c.globalAlpha = .5; c.beginPath(); c.roundRect(X(gdrag.s), y + 4, (gdrag.e - gdrag.s + 1) * u - 1, hh - 8, 5); c.fill(); c.globalAlpha = 1; c.fillStyle = T.fg; c.fillText(gLabel(gdrag), X(gdrag.e + 1) + 6, y + hh / 2); }
    c.restore();
  }
  c.fillStyle = T.line; c.fillRect(0, HH - 1, W, 1); if (q.fr) { c.fillStyle = T.strong; c.fillRect(0, fy - 1, W, 1); }
  if (!R.size) { c.fillStyle = T.muted; c.font = '13px ' + T.font; c.fillText('No start dates yet. Fill in a date, or drag here on a task’s row.', 16, HH + q.y[Math.min(S.rows, G.r + 1)] + 60 - sy()); }
  for (const b of $('gbar').querySelectorAll('[data-z]')) b.setAttribute('aria-pressed', b.dataset.z === G.zoom);
}
const gDate = n => fmtCode(n, 'd mmm'), gLabel = o => o.t && o.t.ms ? gDate(o.s) : `${gDate(o.s)} – ${gDate(o.e)}, ${o.e - o.s + 1} day${o.e > o.s ? 's' : ''}`;
function gHit(e) {
  const S = cur(), G = gantt(), b = gscr.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top; if (px >= gscr.clientWidth || py >= gscr.clientHeight || py < HH) return null;
  const q = geo(S), Y = py - HH, r = Y < q.y[q.fr] ? at(q.y, Y) : at(q.y, Y + sy()), u = PPD[G.zoom], day = Math.floor(gOrg.a + (px + gscr.scrollLeft) / u), t = gRows(S).get(r), X = v => (v - gOrg.a) * u - gscr.scrollLeft; if (!t) return { r, day };
  if (t.ms) return Math.abs(px - X(t.s) - u / 2) < 11 ? { r, day, t, mode: 'move' } : { r, day, near: t }; const x = X(t.s), x2 = X(t.e + 1), g = Math.min(7, (x2 - x) / 4); return px < x - 3 || px > x2 + 5 ? { r, day, near: t } : { r, day, t, mode: px > x2 - g ? 'end' : px < x + g ? 'start' : 'move' };
}
/* Writes a drag back to the cells. Cells that hold formulas are never overwritten. */
function gApply(S, r, mode, d) {
  const G = S.gantt, raw = c => c < 0 ? undefined : S.cells.get(K(r, c)), nb = c => typeof raw(c) === 'number', add = (c, n) => setCell(S, r, c, raw(c) + n), no = c => { toast(`${addr(r, c)} is worked out by a formula (${String(raw(c)).slice(0, 40)}), so the chart leaves it alone. Change it in the cell.`); return false; };
  if (mode === 'move') { if (!nb(G.start)) return no(G.start); add(G.start, d); if (nb(G.end)) add(G.end, d); return true; }
  if (mode === 'start') { if (!nb(G.start)) return no(G.start); add(G.start, d); if (!nb(G.end) && nb(G.days)) add(G.days, -d); return true; }
  if (nb(G.end)) { add(G.end, d); return true; } if (nb(G.days)) { add(G.days, d); return true; } return no(isF(raw(G.end)) ? G.end : isF(raw(G.days)) ? G.days : G.end);
}
function gPush(S, from) { // moves dependent tasks that would now start too early; returns how many
  const moved = new Set(), queue = [from], n = new Map(); clearCalc(); let R = gRead(S);
  while (queue.length) { const p = queue.shift(); for (const id of R.keys()) { const t = R.get(id), P = R.get(p); if (!t || !P || !t.deps.includes(p)) continue; const by = need(P, t) - t.s; if (by <= 0 || typeof S.cells.get(K(id, S.gantt.start)) !== 'number') { if (moved.has(p) && by <= 0) queue.includes(id) || (isF(S.cells.get(K(id, S.gantt.start))) && !n.has(id) && (n.set(id, 1), queue.push(id))); continue; }
    n.set(id, (n.get(id) || 0) + 1); if (id === from || n.get(id) > R.size) { toast('These tasks depend on each other in a circle, so some were not moved.'); return moved.size; } gApply(S, id, 'move', by); moved.add(id); clearCalc(); R = gRead(S); queue.push(id); } }
  return moved.size;
}
gscr.addEventListener('pointerdown', e => {
  if (edit) commit(); const h = gHit(e); if (!h || e.button) return; const S = cur(), G = gantt(); $('gtip').hidden = true; if (h.r > G.r || !h.t) select(h.r, G.task >= 0 ? G.task : G.start, false, true); if (e.pointerType === 'touch') return h.t && gTip(h, e); e.preventDefault(); grab();
  if (h.t) gdrag = { ...h, d0: h.day, s: h.t.s, e: h.t.e }; else if (!h.near && h.r > G.r && !S.cells.has(K(h.r, G.start)) && (G.end < 0 || !S.cells.has(K(h.r, G.end)) || isF(S.cells.get(K(h.r, G.end)))) && G.task >= 0 && S.cells.has(K(h.r, G.task))) gdrag = { mode: 'new', r: h.r, d0: h.day, s: h.day, e: h.day }; else return;
  try { gscr.setPointerCapture(e.pointerId); } catch {} draw();
});
gscr.addEventListener('pointermove', e => {
  if (!gdrag) { const h = e.pointerType === 'touch' ? null : gHit(e); gscr.style.cursor = !h || !h.t ? 'default' : h.mode === 'move' ? 'grab' : 'ew-resize'; return h && h.t ? gTip(h, e) : void ($('gtip').hidden = true); }
  const b = gscr.getBoundingClientRect(), day = Math.floor(gOrg.a + (e.clientX - b.left + gscr.scrollLeft) / PPD[gantt().zoom]), d = day - gdrag.d0, t = gdrag.t; if (gdrag.mode === 'new') { gdrag.s = Math.min(gdrag.d0, day); gdrag.e = Math.max(gdrag.d0, day); } else { if (gdrag.mode !== 'end') gdrag.s = gdrag.mode === 'start' ? Math.min(t.e, t.s + d) : t.s + d; if (gdrag.mode !== 'start') gdrag.e = gdrag.mode === 'end' ? Math.max(t.s, t.e + d) : t.e + d; } draw();
});
gscr.addEventListener('pointerup', () => {
  if (!gdrag) return; const g = gdrag, S = cur(), G = S.gantt; gdrag = null; if (g.mode === 'new') { act(() => { const put1 = (c, v) => { setCell(S, g.r, c, v); if (!isDateFmt((styleOf(S, g.r, c) || {}).nf)) setStyle(S, g.r, c, { nf: (styleOf(S, G.r + 1, G.start) || {}).nf || 'yyyy-mm-dd' }); }; put1(G.start, g.s); if (G.end >= 0 && !isF(S.cells.get(K(g.r, G.end)))) put1(G.end, g.e); else if (G.days >= 0 && !isF(S.cells.get(K(g.r, G.days)))) setCell(S, g.r, G.days, g.e - g.s + 1); }); return; }
  const d = g.mode === 'end' ? g.e - g.t.e : g.s - g.t.s; if (!d) return draw(); let n = 0; act(() => { if (gApply(S, g.r, g.mode, d) && G.push) n = gPush(S, g.r); }); if (n) toast(`Also moved ${n} dependent task${n > 1 ? 's' : ''}.`, ['Undo', () => step(undo, redo, true)]);
});
gscr.addEventListener('pointercancel', () => { gdrag = null; draw(); }); gscr.addEventListener('pointerleave', () => { $('gtip').hidden = true; });
gscr.addEventListener('scroll', () => { $('gtip').hidden = true; if (Math.abs(gscr.scrollTop - gTop) > 1) { gTop = gscr.scrollTop; scr.scrollTop = gTop; } draw(); });
function gTip(h, e) { const t = h.t, S = cur(), p = $('gtip'), early = t.deps.filter(d => t.s < need(gRows(S).get(d), t)); p.replaceChildren(el('b', { textContent: t.name || 'Row ' + (t.r + 1) }), el('div', { textContent: t.ms ? fmtCode(t.s, 'ddd d mmm yyyy') + ', milestone' : `${fmtCode(t.s, 'ddd d mmm')} – ${fmtCode(t.e, 'ddd d mmm yyyy')}, ${t.e - t.s + 1} day${t.e > t.s ? 's' : ''}` }), ...(S.gantt.prog >= 0 && !t.ms ? [el('div', { textContent: Math.round(t.p * 100) + '% done' })] : []), ...early.map(d => el('div', { className: 'bad', textContent: `Starts before “${gRows(S).get(d).name}” is finished` })), ...t.miss.map(m => el('div', { className: 'bad', textContent: `Depends on “${m}”, which is not a task here` }))); p.hidden = false; p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, e.clientX + 12)) + 'px'; p.style.top = (e.clientY + 20 + p.offsetHeight > innerHeight ? e.clientY - p.offsetHeight - 12 : e.clientY + 20) + 'px'; }

/* setting it up */
function gGuess(S, b) { const G = { r: b.r1, zoom: 'week', show: true, push: true, w: .5 }; for (const [k] of GCOLS) G[k] = -1; const taken = new Set(); for (const k in GRX) for (let c = b.c1; c <= b.c2; c++) { const h = getVal(S, b.r1, c); if (!taken.has(c) && typeof h === 'string' && GRX[k].test(h.trim())) { G[k] = c; taken.add(c); break; } } if (G.task < 0) for (let c = b.c1; c <= b.c2; c++) if (!taken.has(c) && typeof getVal(S, b.r1 + 1, c) === 'string') { G.task = c; break; } return G; }
function gFind(S) { const v = S.view, b = region(S, v.r, v.c); for (let r = b.r1; r <= Math.min(b.r2, b.r1 + 5); r++) { const G = gGuess(S, { ...b, r1: r }); if (G.start >= 0 && (G.end >= 0 || G.days >= 0)) return G; } return null; }
async function gSetup(G) {
  const S = cur(), b = G ? { r1: G.r, c1: 0, c2: used(S).c } : region(S, S.view.r, S.view.c); G = G || gGuess(S, b); const f = el('div', { className: 'gset' }), sel = {}, row = el('input', { type: 'number', min: 1, max: S.rows, value: G.r + 1, ariaLabel: 'Header row' });
  const fillS = () => { const r = Math.max(0, Math.min(S.rows, +row.value || 1) - 1); for (const [k] of GCOLS) { const was = sel[k].value || String(G[k]); sel[k].replaceChildren(el('option', { value: '-1', textContent: 'None' })); for (let c = 0; c <= used(S).c; c++) { const h = show(getVal(S, r, c)); sel[k].append(el('option', { value: String(c), textContent: colName(c) + (h ? ' · ' + h.slice(0, 30) : '') })); } sel[k].value = was; if (sel[k].selectedIndex < 0) sel[k].value = '-1'; } };
  f.append(el('label', {}, 'Header row', row)); for (const [k, t] of GCOLS) f.append(el('label', {}, t, sel[k] = el('select'))); row.onchange = fillS; fillS();
  const a = await ask('Columns for the Gantt chart', f, ['Cancel', 'Show chart']); if (a !== 'Show chart') return; const N = { ...G, r: Math.max(0, Math.min(S.rows, +row.value || 1) - 1), show: true }; for (const [k] of GCOLS) N[k] = +sel[k].value; if (N.start < 0) return toast('Choose a start date column to draw the chart.'); gOrg = null; act(() => prop(S, 'gantt', N));
}
async function gToggle() {
  const S = cur(); if (S.gantt) return gSet({ show: !S.gantt.show }); const G = gFind(S); if (G) { gOrg = null; act(() => prop(S, 'gantt', G)); return toast('Drag bars to move or stretch tasks. The dates in the cells change with them.'); }
  const a = await ask('Make a Gantt chart', 'A chart needs a table with a task name, a start date, and an end date or number of days. Click a cell in such a table first, choose the columns yourself, or start from a ready-made plan.', ['Cancel', 'Choose columns', 'New project plan']); if (a === 'Choose columns') gSetup(); else if (a === 'New project plan') gNew();
}
const gSet = p => { const S = cur(); S.gantt = { ...S.gantt, ...p }; markDirty(); paint(); ui(); grab(); };
function gNew() {
  const t = Math.floor(nowSerial()), m = t - (toDate(t).getUTCDay() + 6) % 7, S = newSheet(freeName('Project plan')), P = [['Research', 0, 4, 1, ''], ['Design', 7, 16, .4, 'Research'], ['Build', 17, 34, 0, 'Design'], ['Write the guide', 24, 34, 0, 'Design'], ['Test', 35, 41, 0, 'Build, Write the guide'], ['Launch', 42, null, 0, 'Test']];
  act(() => { const a = [...doc.sheets]; a.splice(doc.active + 1, 0, S); prop(doc, 'sheets', a); doc.active++; ['Task', 'Start', 'End', 'Days', 'Done', 'Depends on'].forEach((h, c) => { setCell(S, 0, c, h); setStyle(S, 0, c, { b: true, bg: 'green', bb: 1, ...(c === 3 || c === 4 ? { al: 'right' } : {}) }); });
    for (let r = 1; r <= 40; r++) { const p = P[r - 1]; for (const c of [1, 2]) setStyle(S, r, c, { nf: 'yyyy-mm-dd', al: 'left' }); setStyle(S, r, 4, { nf: '0%' }); if (p) { setCell(S, r, 0, p[0]); setCell(S, r, 1, m + p[1]); if (p[2] !== null) setCell(S, r, 2, m + p[2]); setCell(S, r, 4, p[3]); if (p[4]) setCell(S, r, 5, p[4]); } setCell(S, r, 3, `=IF(C${r + 1}="","",C${r + 1}-B${r + 1}+1)`); }
    [[0, 150], [1, 96], [2, 96], [3, 56], [4, 60], [5, 170]].forEach(([c, w]) => S.colW.set(c, w)); S.fr = 1; S.view.r = S.view.hr = 1; S.gantt = gGuess(S, { r1: 0, c1: 0, c2: 5 }); }); gOrg = null; scr.scrollTo(0, 0); draw(); grab();
}
$('gbar').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (edit) commit(); const G = gantt(), x = b.dataset, u = PPD[G.zoom]; if (x.z) { gFocus = gOrg.a + (gscr.scrollLeft + gscr.clientWidth / 2) / u - gscr.clientWidth / 2 / PPD[x.z] + 40 / PPD[x.z]; return gSet({ zoom: x.z }); }
  if (x.g === 'now') { const n = Math.floor(nowSerial()); if (n < gOrg.a || n > gOrg.a + gOrg.n) return toast('Today is outside this plan’s dates.'); gscr.scrollLeft = (n - gOrg.a) * u - gscr.clientWidth / 2; return grab(); } if (x.g === 'x') return gSet({ show: false });
  menu(b, [['Choose columns…', () => gSetup(G)], [(G.push ? '✓ ' : '') + 'Move dependent tasks when dragging', () => gSet({ push: !G.push })], null, ['Remove chart', () => { const S = cur(); act(() => prop(S, 'gantt', null)); toast('Chart removed. Your cells are unchanged.', ['Undo', () => step(undo, redo, true)]); }]]); };
{ const s = $('gsplit'); s.onpointerdown = e => { e.preventDefault(); s.setPointerCapture(e.pointerId); s.onpointermove = m => { const b = $('grid').getBoundingClientRect(); cur().gantt = { ...cur().gantt, w: +Math.min(.85, Math.max(.15, (b.right - m.clientX) / b.width)).toFixed(3) }; paint(); }; }; s.onpointerup = s.onpointercancel = () => { if (s.onpointermove) { s.onpointermove = null; markDirty(); grab(); } }; s.onkeydown = e => { const d = { ArrowLeft: .04, ArrowRight: -.04 }[e.key]; if (d) { e.preventDefault(); cur().gantt = { ...cur().gantt, w: Math.min(.85, Math.max(.15, cur().gantt.w + d)) }; markDirty(); paint(); } }; }

/* ---------- the file: this page saves its workbook into its own HTML ---------- */
const OPEN = '<scr' + 'ipt type="application/onesheet+json" id="onesheet-doc">', CLOSE = '</' + 'script>';
let handle = null, stamp = 0, dirty = false, saving = null, saveT = 0, draftT = 0, conflict = false, saveErr = '', baseText = '';   // baseText: the workbook text this page last read from or wrote to the file
/* In the browser extension the workbook lives in the browser's storage. This stands in for a file, so saving and conflict checks are the same everywhere */
const EXT = location.protocol === 'chrome-extension:', PANEL = EXT && location.search === '?panel';
const browserFile = { name: 'this browser', getFile: async () => ({ lastModified: (await chrome.storage.local.get('at')).at, text: async () => OPEN + (await chrome.storage.local.get('book')).book + CLOSE }), createWritable: async () => { let t = ''; return { write: async s => { t += s; }, abort: async () => {}, close: () => chrome.storage.local.set({ book: textOf(t), at: Date.now() }) }; } };
const HERE = location.protocol + location.pathname, fileName = () => (doc.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim() || 'Untitled');
const cutDoc = html => { const i = html.lastIndexOf(OPEN); if (i < 0) return null; const s = i + OPEN.length, e = html.indexOf(CLOSE, s); return e < 0 ? null : [s, e]; };
const withDoc = (html, json) => { const c = cutDoc(html); if (!c) throw Error('This HTML file does not contain a Onesheet workbook.'); return html.slice(0, c[0]) + '\n' + json + '\n' + html.slice(c[1]); };
const textOf = html => { const c = cutDoc(html); if (!c) throw Error('This HTML file does not contain a Onesheet workbook.'); return html.slice(...c).replace(/\r\n/g, '\n').trim(); }, jsonOf = html => JSON.parse(textOf(html));
const baseId = () => baseText.length + ':' + crc32(new TextEncoder().encode(baseText));
const pageHTML = json => withDoc(SOURCE, json);
function status() { const s = $('status'), c = $('connect'); s.className = conflict || saveErr ? 'bad' : dirty && !handle ? 'warn' : ''; s.title = saveErr;
  s.textContent = conflict ? 'Changed elsewhere' : saveErr ? 'Could not save' : saving || (dirty && handle) ? 'Saving…' : handle ? '● Saved' + (EXT ? '' : ' · ' + handle.name) : dirty ? (draftOK ? 'Unsaved · kept in this browser' : 'Unsaved changes') : '';
  c.hidden = !!handle && !saveErr && !conflict; c.textContent = conflict ? 'Choose a version' : saveErr ? 'Try again' : !window.showOpenFilePicker ? 'Download copy' : pending ? 'Resume saving' : location.protocol === 'file:' ? 'Save to this file' : 'Save a copy'; }
let draftOK = true, pending = null; const DK = () => 'onesheet-draft:' + HERE + ':' + doc.id;
function markDirty() { dirty = true; if (handle && !conflict) { clearTimeout(saveT); saveT = setTimeout(write, 500); } clearTimeout(draftT); draftT = setTimeout(draft, 400); status(); }
function draft() { clearTimeout(draftT); if (dirty) draftOK = store.set(DK(), JSON.stringify({ base: baseId(), at: Date.now(), doc: serialize() })); status(); }
async function write() {
  clearTimeout(saveT); if (!handle || conflict) return; if (saving) { await saving; if (!dirty) return; }
  saving = (async () => { try {
    const f = await handle.getFile(); const html = await f.text(); if (textOf(html) !== baseText) { conflict = true; return; }
    const w = await handle.createWritable(); let json; try { dirty = false; doc.saved = new Date().toISOString(); json = serialize(); await w.write(withDoc(html, json)); await w.close(); } catch (e) { try { await w.abort(); } catch {} throw e; }
    baseText = json; stamp = (await handle.getFile()).lastModified; saveErr = ''; if (!dirty) store.set(DK(), null);
  } catch (e) { dirty = true; saveErr = e.message || String(e); draft(); } })(); status(); await saving; saving = null; status(); if (conflict) return resolveConflict(); if (dirty && !saveErr) { clearTimeout(saveT); saveT = setTimeout(write, 500); }
}
async function resolveConflict() { const a = await ask('This file was changed somewhere else', 'Another window or program saved a different version while you had unsaved changes here. Which one do you want to keep?', ['Decide later', 'Use the file’s version', 'Keep mine']); if (a === 'Keep mine') { try { baseText = textOf(await (await handle.getFile()).text()); } catch {} conflict = false; dirty = true; write(); } else if (a) { conflict = false; await pull(); } status(); }
async function pull() { const f = await handle.getFile(), t = textOf(await f.text()), D = fromJSON(JSON.parse(t)); stamp = f.lastModified; baseText = t; load(D, true); store.set(DK(), null); }
function load(D, keep) { if (edit) cancel(); if (keep) D.sheets.forEach(S => { const o = findSheet(S.name); if (o) S.view = { ...o.view }; }), D.active = Math.max(0, D.sheets.findIndex(S => S.name === cur().name)); doc = D; undo = []; redo = []; clip = null; dirty = false; saveErr = ''; refresh(); paint(); const v = cur().view; scr.scrollTo(v.x, v.y); status(); }
async function connect() {
  if (conflict) return resolveConflict(); if (handle) return write(); if (!window.showOpenFilePicker) return download();
  try {
    let h = pending; if (h) { if (await h.requestPermission({ mode: 'readwrite' }) !== 'granted') return; }
    else { if (location.protocol !== 'file:') { const a = await ask('Save your own copy', 'This page was opened from a web address, so it cannot write to itself. Save a copy to your computer and it will keep that copy up to date from here.', ['Cancel', 'Choose where to save']); if (!a || a === 'Cancel') return; return saveAs(); }
      toast('Pick the HTML file you have open: ' + decodeURIComponent(location.pathname.split('/').pop())); [h] = await showOpenFilePicker({ id: 'onesheet', types: [{ description: 'Onesheet workbook', accept: { 'text/html': ['.html'] } }] }); }
    const f = await h.getFile(), t = textOf(await f.text()), j = JSON.parse(t); if (j.id !== doc.id) return ask('That is a different workbook', `“${f.name}” holds “${j.title}”. Pick the same file that is open here, or choose File › Save as… to make a new one.`, ['OK']);
    if (await h.requestPermission({ mode: 'readwrite' }) !== 'granted') return toast('Without permission to write, changes stay in this browser only.');
    handle = h; pending = null; stamp = f.lastModified; remember(h); if (t !== baseText) { if (dirty) { conflict = true; status(); return resolveConflict(); } await pull(); toast('Loaded the newer version from the file.'); } else if (dirty) await write(); status(); grab();
  } catch (e) { if (e.name === 'AbortError') return; pending = null; status(); toast(e.name === 'NotFoundError' ? 'The file was moved or renamed. Click “Save to this file” and pick it again.' : e.message); }
}
async function saveAs() { if (!window.showSaveFilePicker) return download(); try { const h = await showSaveFilePicker({ id: 'onesheet', suggestedName: fileName() + '.html', types: [{ description: 'Onesheet workbook', accept: { 'text/html': ['.html'] } }] }); const at = new Date().toISOString(), old = doc.saved; doc.saved = at; const json = serialize(), html = pageHTML(json); try { const w = await h.createWritable(); await w.write(html); await w.close(); } catch (e) { doc.saved = old; throw e; } store.set(DK(), null); handle = h; pending = null; conflict = false; saveErr = ''; dirty = false; baseText = json; stamp = (await h.getFile()).lastModified; status(); toast('Saved. Changes now go to ' + h.name + '.'); } catch (e) { if (e.name !== 'AbortError') toast(e.message); } }
function blobDown(data, name, type) { const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); el('a', { href: u, download: name }).click(); setTimeout(() => URL.revokeObjectURL(u), 20000); }
function download() { blobDown(pageHTML(serialize({ ...doc, saved: new Date().toISOString() })), fileName() + '.html', 'text/html'); toast(EXT ? 'Downloaded a copy. It opens in any browser, without the extension.' : 'Downloaded a copy with your changes. Open that one next time.'); }
function saveNow() { if (edit) commit(); if (handle) { dirty ? write() : toast('Everything is saved in ' + handle.name + '.'); } else connect(); }
const DB = mode => new Promise((ok, no) => { const r = indexedDB.open('onesheet', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onerror = () => no(r.error); r.onsuccess = () => ok(r.result.transaction('h', mode).objectStore('h')); });
async function remember(h) { if (location.protocol !== 'file:') return; try { (await DB('readwrite')).put(h, HERE); } catch {} }
async function recall() { if (location.protocol !== 'file:' || !window.showOpenFilePicker) return; try { const s = await DB('readonly'), h = await new Promise((ok, no) => { const r = s.get(HERE); r.onsuccess = () => ok(r.result); r.onerror = no; }); if (!h) return; pending = h; status(); if (await h.queryPermission({ mode: 'readwrite' }) === 'granted') connect(); } catch {} }
async function look() { if (!handle || saving || conflict || document.hidden) return; const h = handle; try { const f = await h.getFile(); if (h !== handle || saving || f.lastModified === stamp) return; const t = textOf(await f.text()); if (saving || h !== handle) return; if (t === baseText) { stamp = f.lastModified; return; } if (!dirty && !edit) { const D = fromJSON(JSON.parse(t)); stamp = f.lastModified; baseText = t; load(D, true); toast('Loaded changes from the file.'); } else if (dirty) { conflict = true; status(); resolveConflict(); } } catch (e) { if (e.name === 'NotFoundError') { handle = null; pending = null; saveErr = ''; dirty = true; draft(); toast('The file was moved or deleted. Use File › Save as… to save again.'); } } }
setInterval(look, 1500); if (EXT) chrome.storage.onChanged.addListener(look);
addEventListener('pagehide', () => { if (dirty) draft(); }); document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); else if (dirty) { draft(); write(); } }); addEventListener('beforeunload', e => { if (edit) commit(); if (dirty) { draft(); if (!draftOK || (handle && !EXT)) e.preventDefault(); } });

/* ---------- import, export, print ---------- */
async function importFile(f) {
  if (!f) return; if (edit) commit(); try {
    let add, note = ''; const base = f.name.replace(/\.[^.]+$/, '').replace(/[[\]*?:/\\]/g, ' ').slice(0, 50) || 'Import';
    if (/\.xlsx$/i.test(f.name)) { const r = await fromXlsx(await f.arrayBuffer()); add = r.sheets; if (r.merged) note = ` ${r.merged} merged area${r.merged > 1 ? 's were' : ' was'} split into single cells.`; }
    else if (/\.xls$/i.test(f.name)) throw Error('Old .xls files cannot be read. Save it as .xlsx first.');
    else if (/\.html?$/i.test(f.name)) add = fromJSON(jsonOf(await f.text())).sheets;
    else { const t = await f.text(), l = t.split('\n', 1)[0], n = c => l.split(c).length, sep = /\.tsv$/i.test(f.name) || n('\t') > n(',') ? '\t' : n(';') > n(',') ? ';' : ',', S = newSheet(base); tx = []; try { parseDelim(t, sep).forEach((row, r) => row.forEach((x, c) => { if (x !== '' && r < MAXR && c < COLS) enter(S, r, c, x, true); })); } finally { tx = null; } S.cache = new Map(); for (let c = 0; c < Math.min(S.cols, 60); c++) { tx = []; if (used(S).c >= c) autoCol(S, c); tx = null; } add = [S]; }
    const names = new Set(doc.sheets.map(s => s.name.toLowerCase())), ren = new Map(); for (const S of add) { let n = S.name, i = 2; while (names.has(n.toLowerCase())) n = S.name + ' ' + i++; names.add(n.toLowerCase()); if (n !== S.name) { ren.set(S.name.toLowerCase(), n); S.name = n; } S.used = S.geo = null; S.cache = new Map(); }
    if (ren.size) for (const S of add) for (const [k, v] of S.cells) if (isF(v)) S.cells.set(k, rewrite(v, r => { const n = r.sheet != null && ren.get(r.sheet.toLowerCase()); if (!n) return undefined; r.sheet = n; return r; }));
    act(() => { prop(doc, 'sheets', [...doc.sheets, ...add]); doc.active = doc.sheets.length - add.length; }); scr.scrollTo(0, 0); const un = new Set(); for (const S of add) for (const v of S.cells.values()) if (isF(v)) for (const k of tokens(v.slice(1))) if (k.t === 'fn' && !FN[k.x.toUpperCase()]) un.add(k.x.toUpperCase()); if (un.size) note += ` Not supported here: ${[...un].slice(0, 4).join(', ')}.`;
    toast(`Added ${add.length} sheet${add.length > 1 ? 's' : ''} from ${f.name}.` + note, ['Undo', () => step(undo, redo, true)]);
  } catch (e) { toast(`Could not import ${f.name}. ${e.message}`); }
}
$('pick').onchange = () => { importFile($('pick').files[0]); $('pick').value = ''; };
addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); }); addEventListener('drop', async e => { if (e.dataTransfer.files.length) { e.preventDefault(); for (const f of [...e.dataTransfer.files]) await importFile(f); } });
addEventListener('beforeprint', () => { const S = cur(), U = used(S); $('print').innerHTML = '<h1>' + esc(S.name) + '</h1>' + tableHTML(S, { r1: 0, c1: 0, r2: U.r, c2: U.c }); }); addEventListener('afterprint', () => $('print').replaceChildren());
async function newBook() { const D = { id: uid(), title: 'Untitled', saved: '', active: 0, sheets: [newSheet('Sheet 1')] }; blobDown(pageHTML(serialize(D)), 'Untitled.html', 'text/html'); toast('Downloaded a blank workbook. Open Untitled.html to start on it.'); }
function helpBox() { const d = el('dl'); for (const [k, t] of [[MOD + 'S', 'Save'], [MOD + 'Z / ' + MOD + 'Y', 'Undo / redo'], ['F2 or double-click', 'Edit the cell'], ['Alt+Enter', 'New line inside a cell'], [MOD + 'Enter', 'Put the entry in every selected cell'], ['F4', 'While editing a formula: switch A1, $A$1, A$1, $A1'], [MOD + 'arrow', 'Jump to the edge of the data (add Shift to select)'], ['Ctrl+Space / Shift+Space', 'Select the column / row'], [MOD + 'A', 'Select the table, then the sheet'], [MOD + 'D / ' + MOD + 'R', 'Fill down / right'], [MOD + 'Shift+V', 'Paste values only'], [MOD + ';', 'Insert today’s date'], [MOD + 'F', 'Find and replace']]) d.append(el('dt', { textContent: k }), el('dd', { textContent: t })); ask('Keyboard shortcuts', d, ['Close']); }
function fnBox() { const q = el('input', { type: 'search', placeholder: 'Search functions', ariaLabel: 'Search functions' }), d = el('dl'); d.style.gridTemplateColumns = '1fr'; q.style.cssText = 'width:100%;margin-bottom:12px'; q.oninput = () => d.replaceChildren(...Object.keys(FN).sort().filter(n => (n + FN[n].desc).toLowerCase().includes(q.value.toLowerCase())).map(n => el('div', {}, el('b', { textContent: FN[n].sig }), el('dd', { textContent: FN[n].desc })))); q.oninput(); ask(Object.keys(FN).length + ' functions', el('div', {}, q, d), ['Close']); q.focus(); }
$('file').onclick = e => { if (edit) commit(); menu($('file'), [['Save', saveNow, MOD + 'S'], ...(EXT ? [] : [['Save as…', saveAs]]), ['Download a copy', download], ['New blank workbook', newBook], ...(PANEL ? [['Open in a full tab', () => chrome.tabs.create({ url: chrome.runtime.getURL('sheet.html') })]] : []), null, ['Import .xlsx, .csv or .html…', () => $('pick').click()], ['Export to Excel (.xlsx)', async () => { try { blobDown(await toXlsx(), fileName() + '.xlsx'); if (doc.sheets.some(S => S.gantt && S.gantt.show && gRead(S).size)) toast('Exported. Each Gantt chart is on its own sheet, and its bars follow the dates in Excel. Dependency arrows are not included.'); } catch (x) { toast('Could not export. ' + x.message); } }], ['Export this sheet (.csv)', () => blobDown('\ufeff' + toCSV(cur()), fileName() + ' - ' + cur().name + '.csv', 'text/csv')], ['Print…', () => print(), MOD + 'P'], null, [dark ? 'Light theme' : 'Dark theme', () => { store.set('onesheet-theme', dark ? 'light' : 'dark'); readTheme(); paint(); }], ['Functions', fnBox], ['Keyboard shortcuts', helpBox]]); };
$('connect').onclick = () => { if (edit) commit(); connect(); }; matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => { readTheme(); paint(); });

/* ---------- scripting: window.onesheet ---------- */
window.onesheet = {
  version: '1.0.0', doc: () => JSON.parse(serialize()), load: j => { load(fromJSON(typeof j === 'string' ? JSON.parse(j) : j)); markDirty(); },
  get: (a, sheet) => { const S = sheet ? findSheet(sheet) : cur(), p = parseA1(a), v = getVal(S, p.r1, p.c1); return v instanceof XErr ? v.e : v; }, text: (a, sheet) => { const S = sheet ? findSheet(sheet) : cur(), p = parseA1(a); return show(getVal(S, p.r1, p.c1), styleOf(S, p.r1, p.c1)); },
  raw: (a, sheet) => { const p = parseA1(a); return (sheet ? findSheet(sheet) : cur()).cells.get(K(p.r1, p.c1)); },
  set: (a, text, sheet) => { const S = sheet ? findSheet(sheet) : cur(), p = parseA1(a); act(() => enter(S, p.r1, p.c1, String(text))); }, select: a => { selBox(parseA1(a)); reveal(cur().view.r, cur().view.c); }, undo: () => step(undo, redo, true), redo: () => step(redo, undo, false),
  html: () => pageHTML(serialize()), xlsx: toXlsx, csv: () => toCSV(cur()), importFile, saveAs, flush: write, status: () => ({ connected: !!handle, dirty, conflict, error: saveErr }),
};

/* ---------- start ---------- */
readTheme(); buildTools(); ed.classList.add('idle');
try { doc = fromJSON(JSON.parse(DOCTEXT)); } catch (e) { doc = fromJSON({ format: 'onesheet/workbook', sheets: [{ name: 'Sheet 1' }] }); ask('The workbook in this file could not be read', e.message + ' A blank sheet is shown instead. Your file has not been changed.', ['OK']); }
baseText = DOCTEXT.replace(/\r\n/g, '\n').trim(); if (EXT) handle = browserFile; refresh(); paint(); paintUI(); status(); grab();
{ const d = store.get(DK()); if (d) try { const j = JSON.parse(d), D = fromJSON(JSON.parse(j.doc)), use = () => { load(D); markDirty(); }; if (j.base === baseId()) { use(); EXT || toast('Restored changes that were not saved to the file yet.', ['Discard', () => { store.set(DK(), null); dirty = false; location.reload(); }]); } else ask('Unsaved changes from ' + new Date(j.at).toLocaleString(), 'This browser kept changes that never reached the file, and the file has changed since. Restore them?', ['Delete them', 'Restore']).then(a => { if (a === 'Restore') use(); else if (a) store.set(DK(), null); }); } catch { store.set(DK(), null); } }
recall();

})();
