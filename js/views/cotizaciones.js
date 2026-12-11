// Cotizaciones de honorarios: editor con cálculo fiscal en vivo, propuesta con IA y aceptación desde el portal.
import { db, save, getAsunto, uid, hoyISO, ahoraISO, actividad, nuevoFolioCot, clientes } from '../store.js';
import { esc, md, fFecha, on, toast, busy, setBusy, elapsed, spin } from '../ui.js';
import { hasKey, proponerCotizacion, errorHumano } from '../ai.js';
import { donut, barras, enVivo, mxn } from '../charts.js';
import { render, go } from '../main.js';

export const ESTADOS = ['borrador', 'enviada', 'aceptada', 'rechazada'];
const COLOR_EST = { borrador: '#c4b5fd', enviada: '#f59e0b', aceptada: '#059669', rechazada: '#dc2626' };
export const ESQUEMAS = ['Por evento', 'Por etapa', 'Iguala mensual', 'Por hora', 'Mixto (fijo + cuota litis)'];

/** Subtotal, IVA 16 % y retenciones (cliente persona moral: ISR 10 % y 2/3 del IVA). */
export function totalesCot(c) {
  const subtotal = (c.conceptos || []).reduce((s, x) => s + (+x.cantidad || 0) * (+x.precio || 0), 0);
  const iva = c.iva ? subtotal * 0.16 : 0;
  const retIsr = c.retenciones ? subtotal * 0.10 : 0;
  const retIva = c.retenciones && c.iva ? iva * (2 / 3) : 0;
  const r = (n) => Math.round(n * 100) / 100;
  return { subtotal: r(subtotal), iva: r(iva), retIsr: r(retIsr), retIva: r(retIva), total: r(subtotal + iva - retIsr - retIva) };
}
const vence = (c) => { const d = new Date(c.fecha + 'T12:00:00'); d.setDate(d.getDate() + (+c.vigencia || 15)); return d.toISOString().slice(0, 10); };
const vencida = (c) => c.estado === 'enviada' && vence(c) < hoyISO();

let borrador = null; // cotización en edición

/** Persona moral por tipo capturado o, si falta, por la razón social (S.A., S.C., S. de R.L., A.C., SAPI…). */
export const esMoral = (nombre, tipo) => tipo ? tipo === 'moral' : /\b(S\.?\s?A\.?|S\.?\s?C\.?|S\.?\s?de\s?R\.?\s?L\.?|A\.?\s?C\.?|SAPI|SAS)\b/i.test(nombre || '');

function nueva(clienteId = '') {
  const cl = clientes().find((x) => x.id === clienteId);
  const a = cl?.asuntos[0];
  return { id: uid('ct'), folio: nuevoFolioCot(), fecha: hoyISO(), cliente: cl?.nombre || '', email: cl?.email || '', tipoCliente: esMoral(cl?.nombre, cl?.tipo) ? 'moral' : 'fisica', asuntoId: a?.id || '', titulo: a ? a.titulo : '', esquema: 'Por etapa',
    conceptos: [{ concepto: '', cantidad: 1, precio: 0 }], iva: true, retenciones: esMoral(cl?.nombre, cl?.tipo), vigencia: 15, alcance: '', condiciones: '50 % al firmar y 50 % contra entrega.', estado: 'borrador', visibleCliente: false, historial: [], _nueva: true };
}

export function renderCotizaciones(param, extra) {
  if (param === 'nueva') { if (!borrador || !borrador._nueva || borrador._para !== (extra || '')) { borrador = nueva(decodeURIComponent(extra || '')); borrador._para = extra || ''; } return editor(); }
  if (param) { const c = db.cotizaciones.find((x) => x.id === param); if (!c) return '<div class="empty">Cotización no encontrada</div>'; if (!borrador || borrador.id !== c.id) borrador = JSON.parse(JSON.stringify(c)); return editor(); }
  borrador = null;
  const L = db.cotizaciones;
  const suma = (est) => L.filter((c) => c.estado === est).reduce((s, c) => s + totalesCot(c).total, 0);
  const decididas = L.filter((c) => c.estado === 'aceptada' || c.estado === 'rechazada').length;
  return `<div class="page-head"><div><h1>Cotizaciones</h1><p>Propuestas de honorarios con IVA y retenciones calculados al instante. El cliente las acepta desde su portal.</p></div><div class="row">${enVivo()}<a class="btn primary" href="#/cotizaciones/nueva">＋ Nueva cotización</a></div></div>
  <div class="grid g4" style="margin-bottom:16px">
    <div class="card kpi"><div class="label">Cotizado (total)</div><div class="value" style="font-size:24px">${mxn(L.reduce((s, c) => s + totalesCot(c).total, 0))}</div><div class="foot">${L.length} cotización(es)</div></div>
    <div class="card kpi green"><div class="label">Aceptado</div><div class="value" style="font-size:24px">${mxn(suma('aceptada'))}</div><div class="foot">${L.filter((c) => c.estado === 'aceptada').length} aceptada(s)</div></div>
    <div class="card kpi amber"><div class="label">En espera del cliente</div><div class="value" style="font-size:24px">${mxn(suma('enviada'))}</div><div class="foot">${L.filter(vencida).length} con vigencia vencida</div></div>
    <div class="card kpi red"><div class="label">Tasa de cierre</div><div class="value">${decididas ? Math.round((L.filter((c) => c.estado === 'aceptada').length / decididas) * 100) : 0}%</div><div class="foot">aceptadas / decididas</div></div>
  </div>
  <div class="grid g-main">
    <div class="card"><div class="card-head"><h3>Todas las cotizaciones</h3></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Folio</th><th>Cliente</th><th>Concepto</th><th>Fecha</th><th>Total</th><th>Estado</th></tr></thead><tbody>
      ${L.slice().sort((x, y) => y.fecha.localeCompare(x.fecha)).map((c) => `<tr class="click" data-act="cot-abrir" data-id="${c.id}"><td class="mono">${esc(c.folio)}</td><td><b>${esc(c.cliente)}</b></td><td class="small">${esc(c.titulo)}<div class="tiny muted">${esc(c.esquema)}</div></td><td class="small">${fFecha(c.fecha)}${vencida(c) ? '<div class="tiny" style="color:var(--bad)">vigencia vencida</div>' : ''}</td><td><b>${mxn(totalesCot(c).total)}</b></td><td><span class="badge est-${c.estado}">${c.estado}</span>${c.visibleCliente ? ' <span class="tiny muted" title="Visible en el portal">👁</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Sin cotizaciones</td></tr>'}
      </tbody></table></div></div>
    <div class="stack">
      <div class="card card-pad"><h3 class="ch-title">Embudo de cotizaciones</h3>${donut(ESTADOS.map((e) => ({ etiqueta: e[0].toUpperCase() + e.slice(1), valor: L.filter((c) => c.estado === e).length, color: COLOR_EST[e] })), { sub: 'cotizaciones' })}</div>
      <div class="card card-pad"><h3 class="ch-title">Monto por estado</h3>${barras(ESTADOS.map((e) => ({ etiqueta: e[0].toUpperCase() + e.slice(1), valor: suma(e), color: COLOR_EST[e] })), { fmt: mxn })}</div>
    </div>
  </div>`;
}

function editor() {
  const c = borrador; const t = totalesCot(c);
  const cls = clientes();
  const key = 'cotia:' + c.id;
  return `<div class="page-head"><div><a class="small" href="#/cotizaciones">← Cotizaciones</a><h1>${esc(c.folio)} ${c._nueva ? '<span class="badge">nueva</span>' : `<span class="badge est-${c.estado}">${c.estado}</span>`}</h1><p>${c._nueva ? 'Llena los conceptos o deja que la IA proponga una base a partir del asunto.' : `Creada el ${fFecha(c.fecha)} · vigente hasta el ${fFecha(vence(c))}`}</p></div>
    <div class="row"><button class="btn" data-act="cot-ia" ${busy.has(key) ? 'disabled' : ''}>${busy.has(key) ? '<span class="spin"></span> Proponiendo…' : '✦ Proponer con IA'}</button><button class="btn" data-act="cot-pdf">🖨 PDF</button><button class="btn primary" data-act="cot-guardar">Guardar</button></div></div>
  ${busy.has(key) ? `<div class="banner info" style="margin-bottom:14px">${spin('La IA arma alcance, conceptos y montos sugeridos con base en el asunto…')}${elapsed(key)}</div>` : ''}
  <div class="grid g-main" id="cot-editor">
    <div class="stack">
      <div class="card card-pad"><div class="grid g2" style="gap:12px">
        <div class="field"><label>Cliente</label><input class="input" name="cliente" list="dl-clientes" value="${esc(c.cliente)}" placeholder="Nombre o razón social"><datalist id="dl-clientes">${cls.map((x) => `<option value="${esc(x.nombre)}">`).join('')}</datalist></div>
        <div class="field"><label>Correo del cliente</label><input class="input" type="email" name="email" value="${esc(c.email)}"></div>
        <div class="field"><label>Asunto relacionado</label><select class="input" name="asuntoId"><option value="">— Sin asunto (prospecto) —</option>${db.asuntos.map((a) => `<option value="${a.id}" ${a.id === c.asuntoId ? 'selected' : ''}>${a.folio} · ${esc(a.cliente.nombre)}</option>`).join('')}</select></div>
        <div class="field"><label>Servicio</label><input class="input" name="titulo" value="${esc(c.titulo)}" placeholder="Juicio de amparo indirecto…"></div>
        <div class="field"><label>Esquema de honorarios</label><select class="input" name="esquema">${ESQUEMAS.map((e) => `<option ${e === c.esquema ? 'selected' : ''}>${e}</option>`).join('')}</select></div>
        <div class="field"><label>Vigencia (días)</label><input class="input" type="number" min="1" name="vigencia" value="${c.vigencia}"></div>
      </div></div>
      <div class="card"><div class="card-head"><h3>Conceptos</h3><button class="btn sm" data-act="cot-fila">＋ Concepto</button></div>
        <div class="table-wrap"><table class="table cot-table"><thead><tr><th>Concepto</th><th style="width:80px">Cant.</th><th style="width:150px">Precio unitario</th><th style="width:130px">Importe</th><th style="width:40px"></th></tr></thead><tbody>
        ${c.conceptos.map((x, i) => `<tr><td><input class="input" name="concepto-${i}" value="${esc(x.concepto)}" placeholder="Descripción del servicio"></td><td><input class="input" type="number" min="0" step="1" name="cantidad-${i}" value="${x.cantidad}"></td><td><input class="input" type="number" min="0" step="100" name="precio-${i}" value="${x.precio}"></td><td class="importe" data-i="${i}"><b>${mxn((+x.cantidad || 0) * (+x.precio || 0))}</b></td><td><button class="btn sm ghost" data-act="cot-quitar" data-i="${i}">✕</button></td></tr>`).join('')}
        </tbody></table></div></div>
      <div class="card card-pad"><div class="field"><label>Alcance del servicio</label><textarea class="input" name="alcance" rows="5" placeholder="Qué incluye y qué no incluye…">${esc(c.alcance)}</textarea></div>
        <div class="field" style="margin-top:10px"><label>Condiciones de pago</label><textarea class="input" name="condiciones" rows="2">${esc(c.condiciones)}</textarea></div></div>
    </div>
    <div class="stack">
      <div class="card card-pad cot-total"><h3 class="ch-title">Resumen</h3>
        <label class="check"><input type="checkbox" name="iva" ${c.iva ? 'checked' : ''}> Trasladar IVA 16 %</label>
        <label class="check"><input type="checkbox" name="retenciones" ${c.retenciones ? 'checked' : ''}> Cliente persona moral: retiene ISR 10 % e IVA (2/3)</label>
        <div id="cot-totales">${totalesHTML(t)}</div></div>
      <div class="card card-pad"><h3 class="ch-title">Estado</h3>
        <div class="row" style="flex-wrap:wrap;gap:6px">${ESTADOS.map((e) => `<button class="btn sm ${c.estado === e ? 'primary' : ''}" data-act="cot-estado" data-e="${e}">${e[0].toUpperCase() + e.slice(1)}</button>`).join('')}</div>
        <label class="check" style="margin-top:12px"><input type="checkbox" name="visibleCliente" ${c.visibleCliente ? 'checked' : ''} ${c.asuntoId ? '' : 'disabled'}> Mostrar en el portal del cliente para que la acepte</label>
        ${c.asuntoId ? '' : '<div class="tiny muted">Relaciona un asunto para compartirla en el portal.</div>'}
        <div class="list small" style="margin-top:10px">${(c.historial || []).slice().reverse().map((h) => `<div class="row" style="padding:3px 0"><span class="muted tiny">${new Date(h.fecha).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span><span>${esc(h.texto)}</span></div>`).join('')}</div>
        ${!c._nueva ? '<button class="btn sm ghost danger" style="margin-top:10px" data-act="cot-del">Eliminar cotización</button>' : ''}</div>
      ${c.supuestos?.length ? `<div class="card card-pad ai-box"><div class="ai-tag">Supuestos de la propuesta IA</div><div class="small md">${md(c.supuestos.map((x) => '- ' + x).join('\n'))}</div></div>` : ''}
    </div>
  </div>`;
}

const totalesHTML = (t) => `<div class="cot-lines"><div><span>Subtotal</span><b>${mxn(t.subtotal)}</b></div>${t.iva ? `<div><span>IVA 16 %</span><b>${mxn(t.iva)}</b></div>` : ''}${t.retIsr ? `<div><span>Retención ISR 10 %</span><b>− ${mxn(t.retIsr)}</b></div>` : ''}${t.retIva ? `<div><span>Retención IVA</span><b>− ${mxn(t.retIva)}</b></div>` : ''}<div class="tot"><span>Total a pagar</span><b>${mxn(t.total)}</b></div></div>`;

/** Lee el formulario del editor al borrador (para no perder lo escrito al re-renderizar). */
function leer() {
  const f = document.getElementById('cot-editor'); if (!f || !borrador) return;
  const v = (n) => f.querySelector(`[name="${n}"]`);
  for (const k of ['cliente', 'email', 'asuntoId', 'titulo', 'esquema', 'alcance', 'condiciones']) if (v(k)) borrador[k] = v(k).value;
  borrador.vigencia = Math.max(1, +v('vigencia').value || 15);
  borrador.iva = v('iva').checked; borrador.retenciones = v('retenciones').checked; borrador.visibleCliente = !!(v('visibleCliente').checked && borrador.asuntoId);
  borrador.conceptos = borrador.conceptos.map((x, i) => ({ concepto: v('concepto-' + i)?.value ?? x.concepto, cantidad: Math.max(0, +(v('cantidad-' + i)?.value ?? x.cantidad) || 0), precio: Math.max(0, +(v('precio-' + i)?.value ?? x.precio) || 0) }));
}

// Totales en tiempo real mientras se escribe (sin re-render completo).
document.addEventListener('input', (e) => {
  if (!e.target.closest('#cot-editor')) return;
  if (e.target.name === 'cliente' && borrador?._nueva) {
    const m = esMoral(e.target.value, clientes().find((x) => x.nombre === e.target.value)?.tipo);
    borrador.tipoCliente = m ? 'moral' : 'fisica';
    const r = document.querySelector('#cot-editor [name="retenciones"]'); if (r) r.checked = m;
  }
  leer();
  const t = totalesCot(borrador);
  const box = document.getElementById('cot-totales'); if (box) box.innerHTML = totalesHTML(t);
  document.querySelectorAll('#cot-editor .importe').forEach((td) => { const x = borrador.conceptos[+td.dataset.i]; if (x) td.innerHTML = `<b>${mxn(x.cantidad * x.precio)}</b>`; });
});
document.addEventListener('change', (e) => { if (e.target.closest('#cot-editor') && e.target.type === 'checkbox') e.target.dispatchEvent(new Event('input', { bubbles: true })); });

function guardar(texto) {
  leer();
  const c = borrador;
  if (!c.cliente.trim()) { toast('Indica el cliente', 'error'); return false; }
  if (!c.conceptos.some((x) => x.concepto.trim() && x.precio > 0)) { toast('Agrega al menos un concepto con precio', 'error'); return false; }
  c.conceptos = c.conceptos.filter((x) => x.concepto.trim());
  const nuevaC = c._nueva; delete c._nueva; delete c._para;
  c.historial = c.historial || [];
  if (nuevaC) c.historial.push({ fecha: ahoraISO(), texto: 'Creada' });
  if (texto) c.historial.push({ fecha: ahoraISO(), texto });
  const i = db.cotizaciones.findIndex((x) => x.id === c.id);
  const copia = JSON.parse(JSON.stringify(c)); delete copia.supuestos;
  if (i >= 0) db.cotizaciones[i] = { ...copia, supuestos: c.supuestos }; else db.cotizaciones.push({ ...copia, supuestos: c.supuestos });
  if (nuevaC) actividad(`Cotización ${c.folio} creada para ${c.cliente} (${mxn(totalesCot(c).total)})`, c.asuntoId || null);
  save();
  return true;
}

function imprimir(c) {
  const t = totalesCot(c);
  const w = window.open('', '_blank');
  if (!w) return toast('Permite ventanas emergentes para generar el PDF.', 'error');
  w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(c.folio)} · ${esc(c.cliente)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;800&display=swap" rel="stylesheet">
  <style>body{font-family:Poppins,sans-serif;color:#1e1236;margin:40px;font-size:13px}h1{font-weight:800;font-size:24px;margin:0}.top{display:flex;justify-content:space-between;border-bottom:3px solid #6d28d9;padding-bottom:14px;margin-bottom:20px}.muted{color:#6e6787}table{width:100%;border-collapse:collapse;margin:16px 0}th{background:#f3edff;text-align:left;padding:8px}td{padding:8px;border-bottom:1px solid #ece8f5}.r{text-align:right}.tot td{font-weight:800;font-size:15px;border-top:2px solid #1e1236}.box{background:#faf8ff;border-radius:10px;padding:12px 16px;margin:12px 0}@media print{body{margin:16mm}}</style></head><body>
  <div class="top"><div><h1>Cotización de honorarios</h1><div class="muted">${esc(db.despacho.nombre)}</div></div><div class="r"><b>${esc(c.folio)}</b><div class="muted">${fFecha(c.fecha)} · vigente hasta ${fFecha(vence(c))}</div></div></div>
  <p><b>Cliente:</b> ${esc(c.cliente)}${c.email ? ' · ' + esc(c.email) : ''}<br><b>Servicio:</b> ${esc(c.titulo)}<br><b>Esquema:</b> ${esc(c.esquema)}</p>
  <table><thead><tr><th>Concepto</th><th class="r">Cant.</th><th class="r">Precio</th><th class="r">Importe</th></tr></thead><tbody>
  ${c.conceptos.map((x) => `<tr><td>${esc(x.concepto)}</td><td class="r">${x.cantidad}</td><td class="r">${mxn(x.precio)}</td><td class="r">${mxn(x.cantidad * x.precio)}</td></tr>`).join('')}
  <tr><td colspan="3" class="r">Subtotal</td><td class="r">${mxn(t.subtotal)}</td></tr>${t.iva ? `<tr><td colspan="3" class="r">IVA 16 %</td><td class="r">${mxn(t.iva)}</td></tr>` : ''}${t.retIsr ? `<tr><td colspan="3" class="r">Retención ISR 10 %</td><td class="r">− ${mxn(t.retIsr)}</td></tr>` : ''}${t.retIva ? `<tr><td colspan="3" class="r">Retención IVA</td><td class="r">− ${mxn(t.retIva)}</td></tr>` : ''}
  <tr class="tot"><td colspan="3" class="r">Total</td><td class="r">${mxn(t.total)}</td></tr></tbody></table>
  ${c.alcance ? `<div class="box"><b>Alcance</b>${md(c.alcance)}</div>` : ''}${c.condiciones ? `<div class="box"><b>Condiciones de pago</b><p>${esc(c.condiciones)}</p></div>` : ''}
  <p class="muted" style="font-size:11px">Los honorarios no incluyen gastos, derechos ni costas. Cotización sujeta a la documentación que proporcione el cliente.</p>
  <script>setTimeout(()=>print(),400)<\/script></body></html>`);
  w.document.close();
}

on({
  'cot-abrir': (el) => go('#/cotizaciones/' + el.dataset.id),
  'cot-fila': () => { leer(); borrador.conceptos.push({ concepto: '', cantidad: 1, precio: 0 }); render(); },
  'cot-quitar': (el) => { leer(); borrador.conceptos.splice(+el.dataset.i, 1); if (!borrador.conceptos.length) borrador.conceptos.push({ concepto: '', cantidad: 1, precio: 0 }); render(); },
  'cot-guardar': () => { const era = borrador._nueva; if (guardar()) { toast('Cotización guardada ✓', 'ok'); if (era) go('#/cotizaciones/' + borrador.id); else render(); } },
  'cot-estado': (el) => {
    const e = el.dataset.e;
    const chk = document.querySelector('#cot-editor [name="visibleCliente"]');
    if (e === 'enviada' && chk && !chk.disabled) chk.checked = true; // enviar = publicar en el portal
    leer();
    const antes = borrador.estado; borrador.estado = e;
    if (guardar(antes === e ? '' : `Estado: ${antes} → ${e}${e === 'enviada' && borrador.visibleCliente ? ' (publicada en el portal)' : ''}`)) {
      if (e === 'aceptada') actividad(`Cotización ${borrador.folio} aceptada (${mxn(totalesCot(borrador).total)})`, borrador.asuntoId || null);
      save(); toast(`Cotización ${e} ✓`, 'ok'); go('#/cotizaciones/' + borrador.id);
    }
  },
  'cot-del': () => { if (!confirm('¿Eliminar esta cotización?')) return; db.cotizaciones = db.cotizaciones.filter((x) => x.id !== borrador.id); save(); borrador = null; go('#/cotizaciones'); },
  'cot-pdf': () => { leer(); imprimir(borrador); },
  'cot-ia': async () => {
    if (!hasKey()) return toast('Configura tu API key en Ajustes', 'error');
    leer();
    const c = borrador; const key = 'cotia:' + c.id;
    const a = getAsunto(c.asuntoId);
    if (!a && !c.titulo.trim() && !c.alcance.trim()) return toast('Relaciona un asunto o describe el servicio para que la IA proponga.', 'error');
    setBusy(key, 1); render();
    try {
      const r = await proponerCotizacion({ asunto: a, servicio: c.titulo, notas: c.alcance, tipoCliente: c.tipoCliente, esquema: c.esquema });
      if (borrador && borrador.id === c.id) {
        Object.assign(borrador, { titulo: borrador.titulo || r.titulo, esquema: ESQUEMAS.includes(r.esquema) ? r.esquema : borrador.esquema, alcance: r.alcance, condiciones: r.condiciones, conceptos: r.conceptos.map((x) => ({ concepto: x.concepto, cantidad: Math.max(1, x.cantidad), precio: Math.max(0, Math.round(x.precio / 100) * 100) })), supuestos: r.supuestos });
        toast('Propuesta lista: revisa y ajusta los montos ✓', 'ok');
      }
    } catch (e) { toast(errorHumano(e), 'error', 7000); }
    setBusy(key); render();
  }
});

// ---------------------------------------------------------------------------
// Portal del cliente: ver y aceptar cotizaciones compartidas
// ---------------------------------------------------------------------------
export function cotizacionesCliente(a) {
  return db.cotizaciones.filter((c) => c.visibleCliente && c.asuntoId === a.id && c.estado !== 'borrador');
}
export function portalCotizacionesHTML(a, preview) {
  const L = cotizacionesCliente(a);
  if (!L.length) return '';
  return `<div class="card"><div class="card-head"><h3>💼 Propuestas de honorarios</h3></div><div class="list">${L.map((c) => { const t = totalesCot(c); return `<div class="list-item" style="align-items:flex-start"><div class="li-main"><b>${esc(c.folio)} · ${esc(c.titulo)}</b><span>${esc(c.esquema)} · vigente hasta ${fFecha(vence(c))}</span>
    <div class="small" style="margin-top:6px">${c.conceptos.map((x) => `• ${esc(x.concepto)}: ${mxn(x.cantidad * x.precio)}`).join('<br>')}</div><div style="margin-top:6px"><b>Total: ${mxn(t.total)}</b> <span class="tiny muted">(IVA incluido${t.retIsr ? ', menos retenciones' : ''})</span></div></div>
    <div style="text-align:right">${c.estado === 'enviada' && !preview ? `<button class="btn sm primary" data-act="cot-aceptar" data-id="${c.id}">Aceptar</button><br><button class="btn sm ghost" style="margin-top:6px" data-act="cot-rechazar" data-id="${c.id}">No por ahora</button>` : `<span class="badge est-${c.estado}">${c.estado}</span>`}</div></div>`; }).join('')}</div></div>`;
}
function decidir(id, estado) {
  const c = db.cotizaciones.find((x) => x.id === id); if (!c) return;
  c.estado = estado; c.historial = c.historial || []; c.historial.push({ fecha: ahoraISO(), texto: estado === 'aceptada' ? 'Aceptada por el cliente desde el portal' : 'Rechazada por el cliente desde el portal' });
  const a = getAsunto(c.asuntoId);
  if (a) a.mensajes.push({ id: uid('ms'), de: 'cliente', texto: `💼 ${estado === 'aceptada' ? 'Acepté' : 'Por ahora no acepto'} la cotización ${c.folio} (${mxn(totalesCot(c).total)}).`, fecha: ahoraISO(), leido: false });
  actividad(`Cotización ${c.folio} ${estado} por el cliente`, c.asuntoId || null);
  save(); toast(estado === 'aceptada' ? '¡Gracias! Tu abogado ya recibió tu aceptación ✓' : 'Listo, avisamos a tu abogado.', 'ok'); render();
}
on({
  'cot-aceptar': (el) => { if (confirm('¿Confirmas que aceptas esta propuesta de honorarios?')) decidir(el.dataset.id, 'aceptada'); },
  'cot-rechazar': (el) => decidir(el.dataset.id, 'rechazada')
});
