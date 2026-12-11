// Clientes: directorio con su historial gráfico, asuntos, cotizaciones y pendientes.
import { db, save, clientes, actividad, hoyISO } from '../store.js';
import { esc, fFecha, hace, on, toast, formData, iniciales } from '../ui.js';
import { diasRestantes } from '../plazos.js';
import { gantt, filaAsunto, progresoEtapa, sparkActividad, enVivo, mxn, barras } from '../charts.js';
import { totalesCot } from './cotizaciones.js';
import { render } from '../main.js';

let sel = null;
let q = '';

export function renderClientes() {
  const todos = clientes();
  const lista = todos.filter((c) => !q || `${c.nombre} ${c.contacto} ${c.email} ${c.rfc}`.toLowerCase().includes(q.toLowerCase()));
  const c = todos.find((x) => x.id === sel) || lista[0];
  const aceptado = (cl) => cl.cotizaciones.filter((x) => x.estado === 'aceptada').reduce((s, x) => s + totalesCot(x).total, 0);
  return `<div class="page-head"><div><h1>Clientes</h1><p>Cada cliente con sus asuntos, su historial en el tiempo, cotizaciones y lo que tiene pendiente.</p></div>${enVivo()}</div>
  <div class="grid g4" style="margin-bottom:16px">
    <div class="card kpi"><div class="label">Clientes</div><div class="value">${todos.length}</div><div class="foot">${todos.filter((x) => x.asuntos.length).length} con asuntos activos</div></div>
    <div class="card kpi amber"><div class="label">Mensajes sin responder</div><div class="value">${db.asuntos.reduce((s, a) => s + a.mensajes.filter((m) => m.de === 'cliente' && !m.leido).length, 0)}</div><div class="foot">de todos los clientes</div></div>
    <div class="card kpi red"><div class="label">Documentos que faltan</div><div class="value">${db.asuntos.reduce((s, a) => s + a.checklist.filter((k) => !k.hecho).length, 0)}</div><div class="foot">solicitados a clientes</div></div>
    <div class="card kpi green"><div class="label">Honorarios aceptados</div><div class="value" style="font-size:24px">${mxn(todos.reduce((s, x) => s + aceptado(x), 0))}</div><div class="foot">cotizaciones aceptadas</div></div>
  </div>
  <div class="grid" style="grid-template-columns:minmax(260px,340px) 1fr;align-items:start">
    <div class="card"><div class="card-head"><input class="input sm" style="width:100%" placeholder="Buscar cliente, RFC o correo…" value="${esc(q)}" data-change="cl-q"></div>
      <div class="list">${lista.map((x) => `<div class="list-item click ${c && c.id === x.id ? 'sel' : ''}" data-act="cl-sel" data-id="${esc(x.id)}">
        <div class="avatar">${iniciales(x.nombre)}</div><div class="li-main"><b>${esc(x.nombre)}</b><span>${x.asuntos.length} asunto(s) · ${x.cotizaciones.length} cotización(es)</span></div>${sparkActividad(x.asuntos)}</div>`).join('') || '<div class="empty">Sin clientes</div>'}</div></div>
    ${c ? fichaCliente(c, aceptado(c)) : '<div class="card empty">Aún no hay clientes. Se crean al recibir un asunto o al hacer una cotización.</div>'}
  </div>`;
}

function fichaCliente(c, aceptado) {
  const pendientes = c.asuntos.flatMap((a) => a.checklist.filter((k) => !k.hecho).map((k) => ({ a, k })));
  const sinLeer = c.asuntos.reduce((s, a) => s + a.mensajes.filter((m) => m.de === 'cliente' && !m.leido).length, 0);
  const reuniones = c.asuntos.flatMap((a) => (a.reuniones || []).map((r) => ({ ...r, a }))).filter((r) => r.fecha >= new Date().toISOString().slice(0, 10));
  const proximos = c.asuntos.flatMap((a) => a.plazos.filter((p) => !p.cumplido && diasRestantes(p.vence) >= 0).map((p) => ({ ...p, a }))).sort((x, y) => x.vence.localeCompare(y.vence)).slice(0, 4);
  return `<div class="stack">
    <div class="card card-pad"><div class="row" style="gap:14px;align-items:flex-start">
      <div class="avatar lg">${iniciales(c.nombre)}</div>
      <div style="flex:1"><h2 style="font-size:20px;font-weight:800">${esc(c.nombre)}</h2>
        <div class="small muted">${esc(c.contacto || 'Sin contacto registrado')}${c.tipo ? ' · persona ' + esc(c.tipo) : ''}${c.rfc ? ' · RFC ' + esc(c.rfc) : ''}</div>
        <div class="small" style="margin-top:4px">${c.email ? `✉ <a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : '✉ —'} &nbsp; ${c.telefono ? `☎ ${esc(c.telefono)}` : '☎ —'}</div></div>
      <div class="row" style="gap:6px"><a class="btn sm" href="#/cotizaciones/nueva/${encodeURIComponent(c.id)}">＋ Cotización</a><a class="btn sm" href="#/nuevo">＋ Asunto</a>${c.asuntos[0] ? `<button class="btn sm primary" data-act="swift-abrir" data-t="${esc(`Agenda una reunión por Meet con el cliente de ${c.asuntos[0].folio}`)}">📅 Reunión</button>` : ''}</div></div>
      <div class="grid g4 mini-stats" style="margin-top:14px"><div><b>${c.asuntos.length}</b><span>asuntos</span></div><div><b>${sinLeer}</b><span>mensajes sin leer</span></div><div><b>${pendientes.length}</b><span>documentos faltantes</span></div><div><b>${mxn(aceptado)}</b><span>honorarios aceptados</span></div></div></div>
    ${c.asuntos.length ? `<div class="card"><div class="card-head"><div><h3>Historial del cliente en el tiempo</h3><span class="sub">Todos sus asuntos en una sola línea de tiempo</span></div></div><div class="card-pad">${gantt(c.asuntos.map((a) => filaAsunto(a, a.etapa)), { ancho: 820 })}</div></div>` : ''}
    <div class="grid g2">
      <div class="card"><div class="card-head"><h3>Asuntos</h3></div><div class="list">${c.asuntos.map((a) => `<a class="list-item click" href="#/asunto/${a.id}"><div class="li-main"><b>${esc(a.folio)} · ${esc(a.titulo)}</b><span>${esc(a.materia)} · último movimiento ${fFecha(a.eventos.filter((e) => e.fecha && e.fecha <= hoyISO()).map((e) => e.fecha).sort().pop() || hoyISO())}</span>${progresoEtapa(a.etapa, { mini: true })}</div></a>`).join('') || '<div class="empty">Sin asuntos</div>'}</div></div>
      <div class="card"><div class="card-head"><h3>Próximas fechas</h3></div><div class="list">
        ${reuniones.map((r) => `<div class="list-item"><div class="file-ico">🎥</div><div class="li-main"><b>${fFecha(r.fecha)} · ${esc(r.hora)} h</b><span>${esc(r.titulo)}</span></div></div>`).join('')}
        ${proximos.map((p) => `<div class="list-item"><span class="dot ${diasRestantes(p.vence) <= 5 ? 'rojo' : diasRestantes(p.vence) <= 15 ? 'amarillo' : 'verde'}"></span><div class="li-main"><b>${fFecha(p.vence)}</b><span>${esc(p.descripcion)} · ${esc(p.a.folio)}</span></div></div>`).join('')}
        ${!reuniones.length && !proximos.length ? '<div class="empty">Sin fechas próximas</div>' : ''}</div></div>
    </div>
    <div class="grid g2">
      <div class="card"><div class="card-head"><h3>Cotizaciones</h3><a class="btn sm" href="#/cotizaciones/nueva/${encodeURIComponent(c.id)}">＋ Nueva</a></div><div class="list">${c.cotizaciones.map((x) => `<a class="list-item click" href="#/cotizaciones/${x.id}"><div class="li-main"><b>${esc(x.folio)} · ${esc(x.titulo)}</b><span>${fFecha(x.fecha)}</span></div><span class="badge est-${x.estado}">${esc(x.estado)}</span><b class="small">${mxn(totalesCot(x).total)}</b></a>`).join('') || '<div class="empty">Sin cotizaciones</div>'}</div></div>
      <div class="card"><div class="card-head"><h3>Datos de contacto</h3></div>
        <form class="stack card-pad" data-submit="cl-guardar" data-id="${esc(c.id)}">
          <div class="grid g2" style="gap:10px"><div class="field"><label>Contacto</label><input class="input" name="contacto" value="${esc(c.contacto || '')}"></div><div class="field"><label>Correo (Google)</label><input class="input" type="email" name="email" value="${esc(c.email || '')}"></div>
          <div class="field"><label>Teléfono</label><input class="input" name="telefono" value="${esc(c.telefono || '')}"></div><div class="field"><label>RFC</label><input class="input" name="rfc" value="${esc(c.rfc || '')}" maxlength="13" style="text-transform:uppercase"></div></div>
          <div class="field"><label>Tipo de persona</label><select class="input" name="tipo"><option value="">—</option><option value="fisica" ${c.tipo === 'fisica' ? 'selected' : ''}>Física</option><option value="moral" ${c.tipo === 'moral' ? 'selected' : ''}>Moral</option></select></div>
          <button class="btn primary">Guardar en todos sus asuntos</button></form></div>
    </div>
  </div>`;
}

on({
  'cl-sel': (el) => { sel = el.dataset.id; render(); },
  'cl-q': (el) => { q = el.value; render(); },
  'cl-guardar': (f) => {
    const v = formData(f); const id = f.dataset.id;
    const rfc = (v.rfc || '').trim().toUpperCase();
    if (rfc && !/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(rfc)) return toast('RFC con formato inválido (12 o 13 caracteres).', 'error');
    if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) return toast('Correo inválido', 'error');
    let n = 0;
    for (const a of db.asuntos) if (a.cliente.nombre.trim().toLowerCase() === id) { Object.assign(a.cliente, { contacto: v.contacto.trim(), email: v.email.trim(), telefono: v.telefono.trim(), rfc, tipo: v.tipo }); n++; }
    for (const qz of db.cotizaciones) if (qz.cliente.trim().toLowerCase() === id) { qz.email = v.email.trim(); if (v.tipo) qz.tipoCliente = v.tipo; }
    actividad(`Datos de contacto actualizados: ${id}`);
    save(); toast(`Cliente actualizado en ${n} asunto(s) ✓`, 'ok'); render();
  }
});
export { barras };
