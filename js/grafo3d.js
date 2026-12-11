// Diagramas de flujo de DENVER: canvas propio (sin librerías), fondo negro, cajas con volumen,
// flechas con flujo animado, orientación horizontal o vertical, paralaje con el cursor,
// resaltado de rutas al pasar el mouse, arrastre para mover y rueda para acercar.

export const COLORES = {
  cliente: ['#a855f7', 'Cliente'], contraparte: ['#f43f5e', 'Contraparte'], autoridad: ['#0ea5e9', 'Autoridad'],
  tercero: ['#eab308', 'Tercero'], acto: ['#f97316', 'Acto clave'],
  etapa_cumplida: ['#10b981', 'Etapa cumplida'], etapa_actual: ['#f97316', 'Etapa actual'], etapa_futura: ['#6366f1', 'Etapa por venir'],
  objetivo: ['#d946ef', 'Objetivo'], accion: ['#14b8a6', 'Acción'], riesgo: ['#ef4444', 'Riesgo'], escenario: ['#8b5cf6', 'Escenario']
};
const COLOR_ENLACE = { conflicto: '#f43f5e', apoyo: '#34d399', secuencia: '#fbbf24', relacion: '#c4b5fd' };
const BW = 178, BH = 62, GAP_CAPA = 96, GAP_FILA = 34;

const rgba = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const mezcla = (h, k, con = 255) => { const n = parseInt(h.slice(1), 16); const f = (c) => Math.round(c + (con - c) * k); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const escH = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Niveles tipo diagrama de flujo: camino más largo desde las fuentes (se rompen ciclos). */
function capas(nodos, enlaces, tipo) {
  const idx = Object.fromEntries(nodos.map((n, i) => [n.id, i]));
  if (tipo === 'ruta') {
    // La ruta es cronológica: cada etapa en su nivel; los riesgos junto a la etapa que afectan.
    let c = 0; const capa = {};
    nodos.forEach((n) => { if (n.grupo.startsWith('etapa')) capa[n.id] = c++; });
    nodos.forEach((n) => { if (capa[n.id] === undefined) { const e = enlaces.find((l) => l.de === n.id || l.a === n.id); const o = e && (e.de === n.id ? e.a : e.de); capa[n.id] = o !== undefined && capa[o] !== undefined ? capa[o] : c; } });
    return capa;
  }
  const sal = nodos.map(() => []); const grado = nodos.map(() => 0);
  const estado = nodos.map(() => 0); const ady = nodos.map(() => []);
  enlaces.forEach((e) => ady[idx[e.de]].push(idx[e.a]));
  const visitar = (u) => { estado[u] = 1; for (const v of ady[u]) { if (estado[v] === 1) continue; sal[u].push(v); grado[v]++; if (!estado[v]) visitar(v); } estado[u] = 2; };
  nodos.forEach((_, i) => { if (!estado[i]) visitar(i); });
  const nivel = nodos.map(() => 0); const cola = nodos.map((_, i) => i).filter((i) => !grado[i]); const g = [...grado];
  while (cola.length) { const u = cola.shift(); for (const v of sal[u]) { nivel[v] = Math.max(nivel[v], nivel[u] + 1); if (!--g[v]) cola.push(v); } }
  const capa = {}; nodos.forEach((n, i) => { capa[n.id] = nivel[i]; });
  return capa;
}

/** Posiciona por niveles y ordena cada nivel por baricentro para cruzar menos flechas. */
function acomodar(nodos, enlaces, tipo, vertical) {
  const capa = capas(nodos, enlaces, tipo);
  const L = Math.max(...Object.values(capa)) + 1;
  const filas = Array.from({ length: L }, () => []);
  nodos.forEach((n) => filas[capa[n.id]].push(n));
  const porId = Object.fromEntries(nodos.map((n) => [n.id, n]));
  const vec = (n) => enlaces.filter((e) => e.de === n.id || e.a === n.id).map((e) => (e.de === n.id ? e.a : e.de));
  const bar = (n) => { const v = vec(n).map((id) => porId[id]._o).filter((x) => x !== undefined); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : n._o; };
  for (let pasada = 0; pasada < 4; pasada++) {
    filas.forEach((f) => f.forEach((n, i) => { n._o = i - (f.length - 1) / 2; }));
    filas.forEach((f) => f.sort((a, b) => bar(a) - bar(b)));
  }
  filas.forEach((f, k) => f.forEach((n, i) => {
    const off = i - (f.length - 1) / 2;
    if (vertical) { n.x = off * (BW + GAP_FILA); n.y = k * (BH + 62); }
    else { n.x = k * (BW + GAP_CAPA); n.y = off * (BH + GAP_FILA + 6); }
    n.capa = k;
  }));
  const xs = nodos.map((n) => n.x), ys = nodos.map((n) => n.y);
  return { x0: Math.min(...xs) - BW / 2, x1: Math.max(...xs) + BW / 2, y0: Math.min(...ys) - BH / 2, y1: Math.max(...ys) + BH / 2 };
}

/** Monta el diagrama en `cont`. Devuelve una función para desmontarlo. */
export function montarGrafo(cont, datos, tipo = '') {
  const clave = 'denver.dg.orient.' + tipo;
  let vertical = (localStorage.getItem(clave) || (tipo === 'ruta' ? 'v' : 'h')) === 'v';
  const nodos = datos.nodos.map((n) => ({ ...n, grupo: COLORES[n.grupo] ? n.grupo : 'tercero' }));
  const enlaces = datos.enlaces.filter((e) => nodos.some((n) => n.id === e.de) && nodos.some((n) => n.id === e.a));
  const porId = Object.fromEntries(nodos.map((n) => [n.id, n]));

  cont.innerHTML = ''; cont.classList.add('g3d');
  const cv = document.createElement('canvas');
  const tip = document.createElement('div'); tip.className = 'g3d-tip';
  const barra = document.createElement('div'); barra.className = 'g3d-barra';
  barra.innerHTML = '<button data-o="h">↔ Horizontal</button><button data-o="v">↕ Vertical</button><button data-o="c" title="Centrar y restablecer zoom">⤢</button>';
  const leyenda = document.createElement('div'); leyenda.className = 'g3d-leyenda';
  leyenda.innerHTML = [...new Set(nodos.map((n) => n.grupo))].map((g) => `<span><i style="background:${COLORES[g][0]};box-shadow:0 0 8px ${COLORES[g][0]}"></i>${COLORES[g][1]}</span>`).join('');
  const ayuda = document.createElement('div'); ayuda.className = 'g3d-ayuda'; ayuda.textContent = 'Pasa el cursor por una caja · clic para fijar · arrastra para mover · rueda para acercar';
  cont.append(cv, tip, barra, leyenda, ayuda);
  const ctx = cv.getContext('2d');

  let W = 0, H = 0, dpr = 1, caja, escala = 1, panX = 0, panY = 0, zoom = 1;
  let mx = 0.5, my = 0.5, smx = 0.5, smy = 0.5, hover = null, fijo = null, arrastre = null;
  const t0 = performance.now();

  const preparar = () => {
    caja = acomodar(nodos, enlaces, tipo, vertical);
    W = cont.clientWidth;
    const cw = caja.x1 - caja.x0 + 80, ch = caja.y1 - caja.y0 + 120;
    escala = Math.min(1.05, W / cw);
    if (!vertical) escala = Math.max(escala, 0.62); // muy ancho: se arrastra para recorrerlo
    H = Math.round(Math.max(420, Math.min(vertical ? 2600 : 760, ch * escala)));
    escala = Math.max(Math.min(escala, H / ch), 0.62);
    cont.style.height = H + 'px';
    dpr = Math.min(window.devicePixelRatio || 1, 2); cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    panX = 0; panY = 0; zoom = 1;
    barra.querySelectorAll('[data-o]').forEach((b) => b.classList.toggle('on', b.dataset.o !== 'c' && (b.dataset.o === 'v') === vertical));
  };
  preparar();
  const ro = new ResizeObserver(() => { if (Math.abs(cont.clientWidth - W) > 4) preparar(); }); ro.observe(cont);
  barra.addEventListener('click', (e) => {
    const o = e.target.closest('[data-o]')?.dataset.o; if (!o) return;
    if (o === 'c') { panX = 0; panY = 0; zoom = 1; return; }
    vertical = o === 'v'; localStorage.setItem(clave, o); fijo = null; preparar();
  });

  // Mundo → pantalla, con paralaje: lo que está "más alto" se desplaza más con el cursor.
  const S = () => escala * zoom;
  const par = (alto) => ({ dx: (smx - 0.5) * -16 * alto, dy: (smy - 0.5) * -12 * alto });
  const aPant = (x, y, alto = 1) => {
    const cx = W / 2 + panX - ((caja.x0 + caja.x1) / 2) * S(), cy = H / 2 + panY - ((caja.y0 + caja.y1) / 2) * S() + 6; const p = par(alto);
    return { X: cx + x * S() + p.dx, Y: cy + y * S() + p.dy };
  };
  const alturaDe = (n) => (n === hover ? 1.6 : 1);

  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const elegir = (p) => { for (const n of nodos) { const { X, Y } = aPant(n.x, n.y, alturaDe(n)); if (Math.abs(p.x - X) <= BW * S() / 2 && Math.abs(p.y - Y) <= BH * S() / 2) return n; } return null; };
  cv.addEventListener('pointerleave', () => { hover = null; arrastre = null; tip.style.opacity = 0; mx = 0.5; my = 0.5; });
  cv.addEventListener('pointerdown', (e) => { const p = pos(e); arrastre = { ...p, px: panX, py: panY, movio: false }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointerup', (e) => { if (arrastre && !arrastre.movio) fijo = hover && fijo !== hover ? hover : null; arrastre = null; try { cv.releasePointerCapture(e.pointerId); } catch (_) { /* noop */ } });
  cv.addEventListener('pointermove', (e) => {
    const p = pos(e); mx = p.x / W; my = p.y / H;
    if (arrastre) { const dx = p.x - arrastre.x, dy = p.y - arrastre.y; if (Math.abs(dx) + Math.abs(dy) > 4) arrastre.movio = true; panX = arrastre.px + dx; panY = arrastre.py + dy; }
    hover = arrastre?.movio ? null : elegir(p);
    cv.style.cursor = hover ? 'pointer' : arrastre ? 'grabbing' : 'grab';
    if (hover) {
      const c = COLORES[hover.grupo][0];
      tip.innerHTML = `<small style="color:${mezcla(c, 0.35)}">${COLORES[hover.grupo][1]}</small><b>${escH(hover.etiqueta)}</b>${hover.detalle ? `<p>${escH(hover.detalle)}</p>` : ''}`;
      tip.style.borderColor = rgba(c, 0.6); tip.style.opacity = 1; tip.style.left = Math.min(p.x + 18, W - 270) + 'px'; tip.style.top = Math.min(p.y + 16, H - 130) + 'px';
    } else tip.style.opacity = 0;
  });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.max(0.5, Math.min(2.4, zoom * (e.deltaY > 0 ? 0.92 : 1.08))); }, { passive: false });

  // Anclas según orientación y curva bezier tipo diagrama de flujo.
  const puntos = (a, b) => {
    const A = aPant(a.x, a.y, alturaDe(a)), B = aPant(b.x, b.y, alturaDe(b)); const w = BW * S() / 2, h = BH * S() / 2;
    if (vertical) {
      if (b.capa > a.capa) return [A.X, A.Y + h, B.X, B.Y - h, 'v'];
      if (b.capa === a.capa) { const d = B.X > A.X ? 1 : -1; return [A.X + d * w, A.Y, B.X - d * w, B.Y, 'h']; }
      return [A.X + w, A.Y, B.X + w, B.Y, 'back'];
    }
    if (b.capa > a.capa) return [A.X + w, A.Y, B.X - w, B.Y, 'h'];
    if (b.capa === a.capa) { const d = B.Y > A.Y ? 1 : -1; return [A.X, A.Y + d * h, B.X, B.Y - d * h, 'v']; }
    return [A.X, A.Y - h, B.X, B.Y - h, 'back'];
  };
  const curva = ([x1, y1, x2, y2, m]) => {
    if (m === 'v') { const d = Math.sign(y2 - y1) || 1, k = Math.max(26, Math.abs(y2 - y1) / 2); return [x1, y1, x1, y1 + d * k, x2, y2 - d * k, x2, y2]; }
    if (m === 'h') { const d = Math.sign(x2 - x1) || 1, k = Math.max(26, Math.abs(x2 - x1) / 2); return [x1, y1, x1 + d * k, y1, x2 - d * k, y2, x2, y2]; }
    const k = 80 * S(); return vertical ? [x1, y1, x1 + k, y1, x2 + k, y2, x2, y2] : [x1, y1, x1, y1 - k, x2, y2 - k, x2, y2];
  };
  const enCurva = (c, u) => { const v = 1 - u; return [v * v * v * c[0] + 3 * v * v * u * c[2] + 3 * v * u * u * c[4] + u * u * u * c[6], v * v * v * c[1] + 3 * v * v * u * c[3] + 3 * v * u * u * c[5] + u * u * u * c[7]]; };
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  let vivo = true;
  const cuadro = (ahora) => {
    if (!vivo) return;
    if (!cont.isConnected) { desmontar(); return; }
    const t = (ahora - t0) / 1000; smx += (mx - smx) * 0.08; smy += (my - smy) * 0.08;
    const s = S(), k = Math.max(0.8, s);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Fondo negro con un resplandor que sigue al cursor y retícula de puntos (capa profunda).
    const fondo = ctx.createRadialGradient(W * smx, H * smy, 20, W / 2, H / 2, Math.max(W, H) * 0.85);
    fondo.addColorStop(0, '#1d1238'); fondo.addColorStop(0.5, '#0a0715'); fondo.addColorStop(1, '#030206');
    ctx.fillStyle = fondo; ctx.fillRect(0, 0, W, H);
    const pg = par(0.35), paso = 26 * s;
    ctx.fillStyle = 'rgba(167,139,250,.14)';
    for (let x = (((pg.dx + panX) % paso) + paso) % paso; x < W; x += paso) for (let y = (((pg.dy + panY) % paso) + paso) % paso; y < H; y += paso) ctx.fillRect(x, y, 1.4, 1.4);

    const foco = hover || fijo;
    const activos = foco ? new Set([foco.id, ...enlaces.filter((e) => e.de === foco.id || e.a === foco.id).flatMap((e) => [e.de, e.a])]) : null;

    // Flechas con flujo animado.
    for (const e of enlaces) {
      const a = porId[e.de], b = porId[e.a]; const on = !foco || e.de === foco.id || e.a === foco.id;
      const c = curva(puntos(a, b)); const col = COLOR_ENLACE[e.tipo] || COLOR_ENLACE.relacion;
      const g = ctx.createLinearGradient(c[0], c[1], c[6], c[7]); g.addColorStop(0, rgba(COLORES[a.grupo][0], on ? 0.95 : 0.12)); g.addColorStop(1, rgba(COLORES[b.grupo][0], on ? 0.95 : 0.12));
      ctx.strokeStyle = g; ctx.lineWidth = (foco && on ? 3 : 2) * k; ctx.setLineDash(e.tipo === 'conflicto' ? [7, 6] : []);
      if (on) { ctx.shadowColor = col; ctx.shadowBlur = foco ? 14 : 6; }
      ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.bezierCurveTo(c[2], c[3], c[4], c[5], c[6], c[7]); ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0;
      const [px, py] = enCurva(c, 0.95); const ang = Math.atan2(c[7] - py, c[6] - px); const L = 11 * k;
      ctx.fillStyle = rgba(COLORES[b.grupo][0], on ? 1 : 0.15); ctx.beginPath(); ctx.moveTo(c[6], c[7]); ctx.lineTo(c[6] - L * Math.cos(ang - 0.42), c[7] - L * Math.sin(ang - 0.42)); ctx.lineTo(c[6] - L * Math.cos(ang + 0.42), c[7] - L * Math.sin(ang + 0.42)); ctx.closePath(); ctx.fill();
      if (on) for (let q = 0; q < 3; q++) { const [x, y] = enCurva(c, (t * 0.45 + q / 3) % 1); ctx.fillStyle = '#fff'; ctx.shadowColor = col; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(x, y, 2.3 * k, 0, 7); ctx.fill(); ctx.shadowBlur = 0; }
    }
    // Etiquetas de flechas encima de las líneas.
    for (const e of enlaces) {
      const on = !foco || e.de === foco.id || e.a === foco.id; if (!e.etiqueta || !on) continue;
      const c = curva(puntos(porId[e.de], porId[e.a])); const col = COLOR_ENLACE[e.tipo] || COLOR_ENLACE.relacion;
      const [lx, ly] = enCurva(c, 0.5); ctx.font = `600 ${Math.round(10.5 * k)}px Poppins, sans-serif`;
      const w = ctx.measureText(e.etiqueta).width + 14; ctx.fillStyle = 'rgba(8,6,18,.92)'; rr(lx - w / 2, ly - 10 * k, w, 20 * k, 10 * k); ctx.fill();
      ctx.strokeStyle = rgba(col, 0.7); ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = mezcla(col, 0.5); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(e.etiqueta, lx, ly + 0.5);
    }

    // Cajas con volumen: sombra de color, canto inferior (3D), cara con degradado, brillo y tipo.
    for (const n of nodos) {
      const { X, Y } = aPant(n.x, n.y, alturaDe(n)); const w = BW * s, h = BH * s, r = 14 * s; const c = COLORES[n.grupo][0];
      ctx.globalAlpha = activos && !activos.has(n.id) ? 0.22 : 1;
      const prof = (n === hover ? 10 : 6) * s; const sh = par(-0.7);
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.shadowColor = rgba(c, n === foco || n.grupo === 'etapa_actual' ? 0.95 : 0.45);
      ctx.shadowBlur = n === foco ? 36 : n.grupo === 'etapa_actual' ? 22 + Math.sin(t * 3) * 9 : 16;
      rr(X - w / 2 + sh.dx * 0.5, Y - h / 2 + prof + sh.dy * 0.5, w, h, r); ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = mezcla(c, 0.5, 0); rr(X - w / 2, Y - h / 2 + prof, w, h, r); ctx.fill();
      const g = ctx.createLinearGradient(X, Y - h / 2, X, Y + h / 2); g.addColorStop(0, mezcla(c, 0.2)); g.addColorStop(1, mezcla(c, 0.22, 0));
      ctx.fillStyle = g; rr(X - w / 2, Y - h / 2, w, h, r); ctx.fill();
      const br = ctx.createLinearGradient(X, Y - h / 2, X, Y); br.addColorStop(0, 'rgba(255,255,255,.38)'); br.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = br; rr(X - w / 2 + 2, Y - h / 2 + 2, w - 4, h / 2, r - 2); ctx.fill();
      ctx.strokeStyle = n === foco ? '#fff' : 'rgba(255,255,255,.3)'; ctx.lineWidth = n === foco ? 2 : 1; rr(X - w / 2, Y - h / 2, w, h, r); ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = 'rgba(255,255,255,.78)'; ctx.font = `700 ${Math.round(8.5 * k)}px Poppins, sans-serif`;
      ctx.fillText(COLORES[n.grupo][1].toUpperCase(), X, Y - h / 2 + 6 * s);
      const fs = Math.round(12.5 * k); ctx.font = `${n.importancia === 'alta' ? 800 : 700} ${fs}px Poppins, sans-serif`; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
      const ls = lineas(n.etiqueta, 22); ls.forEach((l, i) => ctx.fillText(l, X, Y + 7 * s + (i - (ls.length - 1) / 2) * (fs + 2)));
      ctx.globalAlpha = 1;
    }
    requestAnimationFrame(cuadro);
  };
  const desmontar = () => { vivo = false; ro.disconnect(); };
  requestAnimationFrame(cuadro);
  return desmontar;
}

function lineas(txt, max) {
  const out = []; let l = '';
  for (const w of String(txt).split(/\s+/)) { if ((l + ' ' + w).trim().length > max && l) { out.push(l); l = w; } else l = (l + ' ' + w).trim(); }
  if (l) out.push(l);
  if (out.length > 2) out[1] = out.slice(1).join(' ').slice(0, max - 1) + '…';
  return out.slice(0, 2);
}
