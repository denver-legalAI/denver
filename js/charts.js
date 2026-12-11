// Gráficas SVG ligeras (sin librerías): rápidas y se redibujan en cada cambio de datos.
import { ETAPAS, hoyISO } from './store.js';
import { esc, fFecha } from './ui.js';
import { fromISO, semaforo, diasRestantes } from './plazos.js';

export const PALETA = ['#6d28d9', '#f97316', '#8b5cf6', '#f59e0b', '#a855f7', '#fb923c', '#4c1d95', '#c2410c', '#c4b5fd', '#fdba74'];
export const COLOR_ETAPA = ['#c4b5fd', '#a78bfa', '#8b5cf6', '#7c3aed', '#f97316', '#059669'];
const SEM = { rojo: '#dc2626', amarillo: '#f59e0b', verde: '#059669', gris: '#9ca3af' };

export const mxn = (n) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(n || 0);

/** Indicador "en vivo" con hora del último cambio. */
export const enVivo = () => `<span class="live"><i></i>En vivo · ${new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>`;

export function donut(datos, { size = 150, grosor = 22, centro = '', sub = '' } = {}) {
  const total = datos.reduce((s, d) => s + d.valor, 0);
  const r = (size - grosor) / 2; const c = size / 2; const per = 2 * Math.PI * r;
  let acc = 0;
  const arcos = total ? datos.filter((d) => d.valor > 0).map((d, i) => {
    const len = (d.valor / total) * per;
    const seg = `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${d.color || PALETA[i % PALETA.length]}" stroke-width="${grosor}" stroke-dasharray="${len} ${per - len}" stroke-dashoffset="${-acc}" transform="rotate(-90 ${c} ${c})" class="ch-arc"><title>${esc(d.etiqueta)}: ${d.valor}</title></circle>`;
    acc += len; return seg;
  }).join('') : `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#eee" stroke-width="${grosor}"/>`;
  return `<div class="ch-donut"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${arcos}
    <text x="${c}" y="${c - 2}" text-anchor="middle" class="ch-big">${esc(String(centro || total))}</text><text x="${c}" y="${c + 16}" text-anchor="middle" class="ch-small">${esc(sub)}</text></svg>
    <ul class="ch-legend">${datos.map((d, i) => `<li><i style="background:${d.color || PALETA[i % PALETA.length]}"></i>${esc(d.etiqueta)}<b>${d.fmt ? d.fmt(d.valor) : d.valor}</b></li>`).join('')}</ul></div>`;
}

export function barras(datos, { fmt = (v) => v, alto = 22 } = {}) {
  const max = Math.max(1, ...datos.map((d) => d.valor));
  return `<div class="ch-bars">${datos.map((d, i) => `<div class="ch-bar-row"><span class="ch-bar-label" title="${esc(d.etiqueta)}">${esc(d.etiqueta)}</span>
    <div class="ch-bar-track" style="height:${alto}px"><div class="ch-bar" style="width:${(d.valor / max) * 100}%;background:${d.color || PALETA[i % PALETA.length]}"></div></div><b>${fmt(d.valor)}</b></div>`).join('') || '<div class="empty">Sin datos</div>'}</div>`;
}

/** Barra de progreso por etapa procesal. */
export function progresoEtapa(etapa, { mini = false } = {}) {
  const idx = Math.max(0, ETAPAS.indexOf(etapa));
  return `<div class="ch-stage ${mini ? 'mini' : ''}" title="${esc(etapa)}">${ETAPAS.map((e, i) => `<span class="${i < idx ? 'done' : i === idx ? 'now' : ''}" style="${i <= idx ? `background:${COLOR_ETAPA[i]}` : ''}">${mini ? '' : esc(e)}</span>`).join('')}</div>`;
}

const dias = (a, b) => (fromISO(b) - fromISO(a)) / 864e5;
const addISO = (iso, n) => { const d = fromISO(iso); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

/**
 * Línea de tiempo multi-expediente (tipo Gantt): eventos (●), reuniones (◆ naranja), términos (▲ semáforo) y la línea de HOY.
 * filas: [{ etiqueta, sub, eventos:[{fecha,titulo}], plazos:[{vence,descripcion,cumplido}], reuniones:[{fecha,titulo}], href }]
 */
export function gantt(filas, { ancho = 900 } = {}) {
  const hoy = hoyISO();
  const fechas = [hoy];
  for (const f of filas) { f.eventos.forEach((e) => e.fecha && fechas.push(e.fecha)); f.plazos.forEach((p) => p.vence && fechas.push(p.vence)); (f.reuniones || []).forEach((r) => r.fecha && fechas.push(r.fecha)); }
  fechas.sort();
  let ini = fechas[0]; let fin = fechas[fechas.length - 1];
  // Ventana útil: no más de 120 días atrás ni 240 adelante (lo lejano se marca en el borde).
  if (dias(ini, hoy) > 120) ini = addISO(hoy, -120);
  if (dias(hoy, fin) > 240) fin = addISO(hoy, 240);
  ini = addISO(ini, -7); fin = addISO(fin, 14);
  const L = 190; const W = ancho - L - 20; const H = 46; const top = 30;
  const span = Math.max(1, dias(ini, fin));
  const x = (iso) => { const v = dias(ini, iso); return L + Math.min(W, Math.max(0, (v / span) * W)); };
  const fuera = (iso) => iso < ini || iso > fin;
  // Marcas de mes
  const meses = []; const d = fromISO(ini); d.setDate(1); d.setMonth(d.getMonth() + 1);
  while (d.toISOString().slice(0, 10) <= fin) { meses.push(d.toISOString().slice(0, 10)); d.setMonth(d.getMonth() + 1); }
  const h = top + filas.length * H + 10;
  const nombreMes = (iso) => fromISO(iso).toLocaleDateString('es-MX', { month: 'short', year: '2-digit' });
  return `<div class="ch-gantt"><svg viewBox="0 0 ${ancho} ${h}" width="100%" preserveAspectRatio="xMinYMin meet">
    ${meses.map((m) => `<line x1="${x(m)}" y1="${top - 6}" x2="${x(m)}" y2="${h}" class="g-grid"/><text x="${x(m) + 4}" y="${top - 12}" class="g-month">${nombreMes(m)}</text>`).join('')}
    ${filas.map((f, i) => {
      const y = top + i * H + H / 2;
      const pts = [...f.eventos.map((e) => e.fecha), ...f.plazos.map((p) => p.vence), ...(f.reuniones || []).map((r) => r.fecha)].filter(Boolean).sort();
      const a0 = pts[0] || hoy; const a1 = pts[pts.length - 1] || hoy;
      return `<g class="g-row">
        <rect x="0" y="${top + i * H}" width="${ancho}" height="${H}" class="g-band ${i % 2 ? 'odd' : ''}"/>
        <a href="${f.href || '#'}"><text x="10" y="${y - 3}" class="g-label">${esc(f.etiqueta.length > 26 ? f.etiqueta.slice(0, 25) + '…' : f.etiqueta)}</text><text x="10" y="${y + 12}" class="g-sub">${esc(f.sub || '')}</text></a>
        <line x1="${x(a0)}" y1="${y}" x2="${x(a1)}" y2="${y}" class="g-track"/>
        <line x1="${x(a0)}" y1="${y}" x2="${Math.min(x(hoy), x(a1))}" y2="${y}" class="g-done"/>
        ${f.eventos.filter((e) => e.fecha).map((e) => `<circle cx="${x(e.fecha)}" cy="${y}" r="5.5" class="g-ev ${e.fecha > hoy ? 'fut' : ''} ${fuera(e.fecha) ? 'edge' : ''}"><title>${esc(fFecha(e.fecha))} · ${esc(e.titulo)}</title></circle>`).join('')}
        ${(f.reuniones || []).filter((r) => r.fecha).map((r) => `<rect x="${x(r.fecha) - 5}" y="${y - 5}" width="10" height="10" transform="rotate(45 ${x(r.fecha)} ${y})" class="g-meet"><title>${esc(fFecha(r.fecha))} · ${esc(r.titulo)}</title></rect>`).join('')}
        ${f.plazos.filter((p) => p.vence).map((p) => `<path d="M${x(p.vence)} ${y - 9} l7 12 h-14 z" fill="${p.cumplido ? SEM.gris : SEM[semaforo(p.vence)]}" class="g-pl"><title>Vence ${esc(fFecha(p.vence))} · ${esc(p.descripcion)}${p.cumplido ? ' (cumplido)' : ` · faltan ${diasRestantes(p.vence)} días`}</title></path>`).join('')}
      </g>`;
    }).join('')}
    <line x1="${x(hoy)}" y1="${top - 6}" x2="${x(hoy)}" y2="${h}" class="g-today"/><rect x="${x(hoy) - 18}" y="${top - 24}" width="36" height="15" rx="7" class="g-today-tag"/><text x="${x(hoy)}" y="${top - 13}" text-anchor="middle" class="g-today-txt">HOY</text>
  </svg>
  <div class="ch-gantt-legend"><span><i class="lg-ev"></i>Evento</span><span><i class="lg-meet"></i>Reunión</span><span><i class="lg-pl" style="border-bottom-color:${SEM.rojo}"></i>Término ≤ 5 días</span><span><i class="lg-pl" style="border-bottom-color:${SEM.amarillo}"></i>≤ 15 días</span><span><i class="lg-pl" style="border-bottom-color:${SEM.verde}"></i>Más de 15</span></div></div>`;
}

/** Fila de gantt a partir de un asunto. */
export const filaAsunto = (a, sub) => ({ etiqueta: `${a.folio} · ${a.cliente.nombre}`, sub: sub ?? `${a.materia} · ${a.etapa}`, eventos: a.eventos, plazos: a.plazos, reuniones: a.reuniones || [], href: `#/asunto/${a.id}/linea` });

/** Línea de tiempo detallada de un asunto, con etiquetas. */
export function lineaAsunto(a, { ancho = 900 } = {}) {
  const hoy = hoyISO();
  const items = [
    ...a.eventos.filter((e) => e.fecha).map((e) => ({ fecha: e.fecha, t: e.titulo, k: 'ev' })),
    ...(a.reuniones || []).map((r) => ({ fecha: r.fecha, t: 'Reunión ' + (r.hora || ''), k: 'meet' })),
    ...a.plazos.filter((p) => !p.cumplido && p.vence).map((p) => ({ fecha: p.vence, t: 'Vence: ' + p.descripcion, k: 'pl', c: SEM[semaforo(p.vence)] }))
  ].sort((x, y) => x.fecha.localeCompare(y.fecha)).slice(-14);
  if (!items.length) return '<div class="empty">Sin eventos todavía</div>';
  const ini = addISO([items[0].fecha, hoy].sort()[0], -5); const fin = addISO([items[items.length - 1].fecha, hoy].sort()[1], 5);
  const span = Math.max(1, dias(ini, fin)); const pad = 40; const W = ancho - pad * 2;
  const x = (iso) => pad + (dias(ini, iso) / span) * W;
  // Etiquetas sin encimarse: cada una ocupa una caja (ancho estimado del texto) y se acomoda en el primer
  // carril libre, alternando arriba/abajo y alejándose del eje solo cuando hace falta.
  const MAXC = 26, FILA = 36, GAP = 14, CARRILES = 5;
  const anchoTxt = (t, px) => t.length * px;
  const ocupado = { arriba: [], abajo: [] }; // por carril: lista de [x0, x1]
  const pos = items.map((it) => {
    const px = x(it.fecha);
    const titulo = it.t.length > MAXC ? it.t.slice(0, MAXC - 1) + '…' : it.t;
    const w = Math.max(anchoTxt(titulo, 6.4), anchoTxt(fFecha(it.fecha), 5.6)) + 8;
    const anc = px + w / 2 > ancho - 8 ? 'end' : px - w / 2 < 8 ? 'start' : 'middle';
    const x0 = anc === 'start' ? px - 4 : anc === 'end' ? px - w + 4 : px - w / 2; const x1 = x0 + w;
    const libre = (lado, c) => !(ocupado[lado][c] || []).some(([a, b]) => x0 < b + GAP && x1 > a - GAP);
    let lado = 'arriba', carril = 0, hallado = false;
    for (let c = 0; c < CARRILES && !hallado; c++) for (const l of ['arriba', 'abajo']) if (libre(l, c)) { lado = l; carril = c; hallado = true; break; }
    if (!hallado) { // sin espacio: el carril con menos choques
      let mejor = Infinity;
      for (let c = 0; c < CARRILES; c++) for (const l of ['arriba', 'abajo']) { const n = (ocupado[l][c] || []).filter(([a, b]) => x0 < b && x1 > a).length; if (n < mejor) { mejor = n; lado = l; carril = c; } }
    }
    (ocupado[lado][carril] ||= []).push([x0, x1]);
    return { ...it, px, titulo, anc, lado, carril };
  });
  const nArr = Math.max(0, ...pos.filter((p) => p.lado === 'arriba').map((p) => p.carril + 1));
  const nAba = Math.max(0, ...pos.filter((p) => p.lado === 'abajo').map((p) => p.carril + 1));
  const y = 46 + nArr * FILA; const h = y + 30 + nAba * FILA;
  const halo = 'paint-order="stroke" stroke="#fff" stroke-width="5" stroke-linejoin="round"';
  const marcas = pos.map((p) => {
    const ty = p.lado === 'abajo' ? y + 34 + p.carril * FILA : y - 26 - p.carril * FILA;
    const color = p.k === 'pl' ? p.c : p.k === 'meet' ? '#f97316' : (p.fecha > hoy ? '#c4b5fd' : '#6d28d9');
    return { p, ty, color };
  });
  return `<div class="ch-line"><svg viewBox="0 0 ${ancho} ${h}" width="100%">
    <line x1="${pad}" y1="${y}" x2="${ancho - pad}" y2="${y}" class="l-axis"/>
    <line x1="${pad}" y1="${y}" x2="${Math.min(x(hoy), ancho - pad)}" y2="${y}" class="l-done"/>
    <line x1="${x(hoy)}" y1="22" x2="${x(hoy)}" y2="${h - 6}" class="g-today"/><text x="${x(hoy)}" y="16" text-anchor="middle" class="g-today-txt dark">HOY</text>
    ${marcas.map(({ p, ty }) => `<line x1="${p.px}" y1="${y}" x2="${p.px}" y2="${ty + (p.lado === 'abajo' ? -12 : 4)}" class="l-stem"/>`).join('')}
    ${marcas.map(({ p, color }) => p.k === 'pl' ? `<path d="M${p.px} ${y - 8} l7 12 h-14 z" fill="${color}"><title>${esc(p.t)}</title></path>` : p.k === 'meet' ? `<rect x="${p.px - 5}" y="${y - 5}" width="10" height="10" fill="${color}" transform="rotate(45 ${p.px} ${y})"><title>${esc(p.t)}</title></rect>` : `<circle cx="${p.px}" cy="${y}" r="6" fill="${color}" stroke="#fff" stroke-width="2"><title>${esc(fFecha(p.fecha) + ' · ' + p.t)}</title></circle>`).join('')}
    ${marcas.map(({ p, ty }) => `<g><title>${esc(fFecha(p.fecha) + ' · ' + p.t)}</title><text x="${p.px}" y="${ty - 2}" text-anchor="${p.anc}" class="l-date" ${halo}>${esc(fFecha(p.fecha))}</text>
      <text x="${p.px}" y="${ty + 11}" text-anchor="${p.anc}" class="l-title" ${halo}>${esc(p.titulo)}</text></g>`).join('')}
  </svg></div>`;
}

/** Mini sparkline de actividad (eventos por mes, últimos 6 meses). */
export function sparkActividad(asuntos) {
  const meses = []; const d = new Date(); d.setDate(1);
  for (let i = 5; i >= 0; i--) { const m = new Date(d.getFullYear(), d.getMonth() - i, 1); meses.push(m.toISOString().slice(0, 7)); }
  const cuenta = meses.map((m) => asuntos.reduce((s, a) => s + a.eventos.filter((e) => (e.fecha || '').startsWith(m)).length, 0));
  const max = Math.max(1, ...cuenta);
  return `<svg class="spark" viewBox="0 0 120 30" width="120" height="30">${cuenta.map((c, i) => `<rect x="${i * 20 + 2}" y="${28 - (c / max) * 26}" width="14" height="${(c / max) * 26 + 1}" rx="3" fill="${i === 5 ? '#f97316' : '#c4b5fd'}"><title>${meses[i]}: ${c} evento(s)</title></rect>`).join('')}</svg>`;
}
