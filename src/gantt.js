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
