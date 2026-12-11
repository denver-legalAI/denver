import { db, save, ETAPAS, MATERIAS, proximosPlazos, mensajesSinLeer, getAsunto, getAbogado, nuevoAsuntoBase, addEvento, addPlazo, actividad, uid, hoyISO, ahoraISO } from '../store.js';
import { esc, md, fFecha, hace, on, toast, formData, spin, descargar, busy, setBusy, elapsed } from '../ui.js';
import { hasKey, intake, investigar, revisarCartera, errorHumano } from '../ai.js';
import { CALENDARIOS, calcularPlazo, diasRestantes, semaforo, ics, unidad, esFechaValida } from '../plazos.js';
import { render, go } from '../main.js';
import { adjuntosHTML, adjuntos, limpiarAdjuntos, comoDocumento } from '../adjuntos.js';

const restanteTxt = (iso) => {
  const r = diasRestantes(iso);
  if (r < 0) return `venció hace ${-r} d`;
  if (r === 0) return '¡vence hoy!';
  if (r === 1) return 'vence mañana';
  return `faltan ${r} días`;
};
export const plazoRow = (p, conAsunto = true) => `<div class="list-item ${conAsunto ? 'click' : ''}" ${conAsunto ? `data-act="ir" data-href="#/asunto/${p.asunto.id}/plazos"` : ''}>
  <span class="dot ${semaforo(p.vence)}"></span>
  <div class="li-main"><b>${esc(p.descripcion)}</b><span>${conAsunto ? `${esc(p.asunto.folio)} · ${esc(p.asunto.titulo)} · ` : ''}${esc(p.fundamento || '')}</span></div>
  <div style="text-align:right"><b>${fFecha(p.vence)}</b><div class="tiny muted">${restanteTxt(p.vence)}</div></div>
</div>`;

on({ ir: (el) => go(el.dataset.href) });

/** Muestra qué sección del JSON va escribiendo la IA. */
const SECCIONES = { titulo: 'título', materia: 'materia', via: 'vía procesal', resumen: 'resumen', hechos: 'hechos', pretensiones: 'pretensiones', estrategia: 'estrategia', riesgos: 'riesgos', plazos: 'plazos', eventos: 'línea de tiempo', documentosRequeridos: 'documentos', preguntasCliente: 'preguntas al cliente', temasInvestigacion: 'temas de investigación', mensajeBienvenida: 'mensaje al cliente', analisis: 'análisis', memoriaNueva: 'memoria del asunto', resumenCliente: 'explicación al cliente', tipoDocumento: 'tipo de documento' };
export function progreso(t) {
  const keys = [...t.matchAll(/"(\w+)"\s*:/g)].map((m) => m[1]).filter((k) => SECCIONES[k]);
  const k = keys[keys.length - 1];
  return k ? `sección: ${SECCIONES[k]} (${Math.round(t.length / 100) / 10}k caracteres)` : '';
}

// ---------------------------------------------------------------------------
// DASHBOARD
// ---------------------------------------------------------------------------
export function renderDashboard(ab) {
  const activos = db.asuntos.filter((a) => !a.archivado);
  const plazos = proximosPlazos(8);
  const urgentes = proximosPlazos().filter((p) => { const r = diasRestantes(p.vence); return r >= 0 && r <= 7; });
  const sinLeer = mensajesSinLeer();
  const docs = activos.reduce((n, a) => n + a.documentos.length, 0);
  const rev = db.revisionCartera;
  const hora = new Date().getHours();
  const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
  return `
  <div class="page-head">
    <div><div class="crumbs">${fFecha(hoyISO())}</div><h1>${saludo}, ${esc(ab.nombre.split(' ').slice(0, 2).join(' '))}</h1><p>Este es el estado del despacho hoy.</p></div>
    <div class="row"><a class="btn" href="#/terminos">⏱ Calcular término</a><a class="btn primary" href="#/nuevo">＋ Recibir nuevo asunto</a></div>
  </div>
  ${!hasKey() ? `<div class="banner warn" style="margin-bottom:18px"><span>⚠ La IA no está configurada. <a href="#" data-act="ajustes"><b>Agrega tu API key de Claude</b></a> para usar la recepción inteligente, el análisis de documentos, la redacción y la investigación.</span></div>` : ''}
  <div class="grid g4" style="margin-bottom:18px">
    <div class="card kpi"><div class="label">Asuntos activos</div><div class="value">${activos.length}</div><div class="hint">${activos.filter((a) => a.prioridad === 'alta').length} de prioridad alta</div></div>
    <div class="card kpi red"><div class="label">Términos en ≤ 7 días</div><div class="value" style="color:var(--bad)">${urgentes.length}</div><div class="hint">${plazos[0] ? 'Próximo: ' + fFecha(plazos[0].vence) : 'Sin términos próximos'}</div></div>
    <div class="card kpi amber"><div class="label">Mensajes de clientes</div><div class="value">${sinLeer}</div><div class="hint">sin responder</div></div>
    <div class="card kpi green"><div class="label">Documentos en memoria</div><div class="value">${docs}</div><div class="hint">analizados en expedientes</div></div>
  </div>
  <div class="grid g-main" style="margin-bottom:18px">
    <div class="card">
      <div class="card-head"><h3>Próximos vencimientos</h3><a href="#/terminos" class="small">Ver todos →</a></div>
      <div class="list">${plazos.length ? plazos.map((p) => plazoRow(p)).join('') : '<div class="empty">Sin términos pendientes</div>'}</div>
    </div>
    <div class="card">
      <div class="card-head"><h3>Actividad reciente</h3></div>
      <div class="list">${db.actividad.slice(0, 7).map((x) => `<div class="list-item ${x.asuntoId ? 'click' : ''}" ${x.asuntoId ? `data-act="ir" data-href="#/asunto/${x.asuntoId}"` : ''}><div class="li-main"><b style="font-weight:500">${esc(x.texto)}</b><span>${hace(x.fecha)}</span></div></div>`).join('') || '<div class="empty">Sin actividad</div>'}</div>
    </div>
  </div>
  <div class="card" style="margin-bottom:18px">
    <div class="card-head"><h3>Asuntos por etapa</h3><span class="sub">Embudo del despacho</span></div>
    <div class="pipeline">${ETAPAS.map((et) => {
      const xs = activos.filter((a) => a.etapa === et);
      return `<div class="pipe-col"><h4>${et}<span>${xs.length}</span></h4>${xs.map((a) => `<div class="pipe-card" data-act="ir" data-href="#/asunto/${a.id}"><b>${esc(a.titulo)}</b><div class="row" style="gap:4px"><span class="badge ${a.prioridad}">${a.prioridad}</span><span class="badge">${esc(a.materia)}</span></div></div>`).join('')}</div>`;
    }).join('')}</div>
  </div>
  <div class="card">
    <div class="card-head"><div><h3>Revisión inteligente de cartera</h3><span class="sub">La IA revisa todos los asuntos como lo haría un socio director: riesgos, asuntos estancados y clientes desatendidos.</span></div>
      <button class="btn primary" data-act="revisar-cartera" ${busy.has('cartera') ? 'disabled' : ''}>${busy.has('cartera') ? '<span class="spin"></span> Revisando…' + elapsed('cartera') : '✦ Revisar cartera'}</button></div>
    <div class="card-pad" id="cartera">${rev ? carteraHTML(rev) : '<div class="muted small">Aún no hay una revisión. Pulsa "Revisar cartera".</div>'}</div>
  </div>`;
}

function carteraHTML(rev) {
  return `<div class="ai-box" style="margin-bottom:14px"><div class="ai-tag">Diagnóstico general · ${hace(rev.fecha)}</div><div class="md">${md(rev.resumenGeneral)}</div></div>
  <div class="grid g3">${rev.asuntos.map((x) => {
    const a = db.asuntos.find((y) => y.folio === x.folio);
    return `<div class="card card-pad ${a ? 'click' : ''}" ${a ? `data-act="ir" data-href="#/asunto/${a.id}" style="cursor:pointer"` : ''}>
      <div class="row" style="margin-bottom:6px"><span class="dot ${x.semaforo}"></span><b class="small">${esc(x.folio)}</b><span class="badge ${x.semaforo}">${x.semaforo}</span></div>
      <div style="font-weight:600;margin-bottom:6px">${esc(a?.titulo || '')}</div>
      <div class="small" style="color:var(--ink-2)">${esc(x.diagnostico)}</div>
      <ul class="small" style="padding-left:18px;margin:8px 0 0">${x.siguientesPasos.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>`;
  }).join('')}</div>`;
}

on({
  'revisar-cartera': async () => {
    if (!hasKey()) return toast('Configura tu API key en Ajustes', 'error');
    setBusy('cartera', 1); render();
    try {
      const r = await revisarCartera(db.asuntos.filter((a) => !a.archivado));
      db.revisionCartera = { ...r, fecha: ahoraISO() };
      actividad('Revisión inteligente de cartera completada');
      save();
    } catch (e) { toast(errorHumano(e), 'error', 7000); }
    setBusy('cartera'); render();
  }
});

// ---------------------------------------------------------------------------
// LISTA DE ASUNTOS
// ---------------------------------------------------------------------------
let filtro = { q: '', materia: '', etapa: '' };
export function renderAsuntos() {
  const xs = db.asuntos.filter((a) => (!filtro.materia || a.materia === filtro.materia) && (!filtro.etapa || a.etapa === filtro.etapa)
    && (!filtro.q || `${a.folio} ${a.titulo} ${a.cliente.nombre} ${a.contraparte}`.toLowerCase().includes(filtro.q.toLowerCase())));
  return `<div class="page-head"><div><h1>Asuntos</h1><p>${db.asuntos.length} expedientes en el despacho</p></div><a class="btn primary" href="#/nuevo">＋ Recibir nuevo asunto</a></div>
  <div class="card">
    <div class="card-head"><div class="row" style="flex:1">
      <input class="input" style="max-width:280px" placeholder="Buscar por folio, cliente, contraparte…" value="${esc(filtro.q)}" data-change="filtro" data-k="q">
      <select class="input" style="max-width:180px" data-change="filtro" data-k="materia"><option value="">Todas las materias</option>${MATERIAS.map((m) => `<option ${m === filtro.materia ? 'selected' : ''}>${m}</option>`).join('')}</select>
      <select class="input" style="max-width:180px" data-change="filtro" data-k="etapa"><option value="">Todas las etapas</option>${ETAPAS.map((m) => `<option ${m === filtro.etapa ? 'selected' : ''}>${m}</option>`).join('')}</select>
    </div></div>
    <table class="tbl"><thead><tr><th>Folio</th><th>Asunto</th><th>Cliente</th><th>Materia</th><th>Etapa</th><th>Próximo término</th><th>Responsable</th></tr></thead><tbody>
    ${xs.map((a) => {
      const p = a.plazos.find((x) => !x.cumplido);
      const nm = a.mensajes.filter((m) => m.de === 'cliente' && !m.leido).length;
      return `<tr class="click" data-act="ir" data-href="#/asunto/${a.id}">
        <td class="mono small">${esc(a.folio)}</td>
        <td><b>${esc(a.titulo)}</b> ${nm ? `<span class="badge alta">${nm} msj</span>` : ''}<div class="tiny muted">${esc(a.via || '')}</div></td>
        <td class="small">${esc(a.cliente.nombre)}</td>
        <td><span class="badge">${esc(a.materia)}</span></td>
        <td><span class="badge accent">${esc(a.etapa)}</span></td>
        <td class="small">${p ? `<span class="row" style="gap:6px"><span class="dot ${semaforo(p.vence)}"></span>${fFecha(p.vence)}</span>` : '<span class="muted">—</span>'}</td>
        <td class="small">${esc(getAbogado(a.abogadoId).nombre)}</td></tr>`;
    }).join('') || '<tr><td colspan="7" class="empty">Sin resultados</td></tr>'}
    </tbody></table>
  </div>`;
}
on({ filtro: (el) => { filtro[el.dataset.k] = el.value; render(); } });

// ---------------------------------------------------------------------------
// RECEPCIÓN / ONBOARDING DE ASUNTO
// ---------------------------------------------------------------------------
let borradorIntake = null; // resultado de la IA pendiente de confirmar
let datosIntake = null;
const RELATO_DEMO = `Soy dueño de una empresa de importación en Guadalajara. El 2 de diciembre de 2026 el SAT me notificó en mi buzón tributario una resolución que determina un crédito fiscal de $1,850,000 pesos por supuestamente haber deducido facturas de un proveedor que luego apareció en la lista de "empresas fantasma" (EFOS) del artículo 69-B. Nosotros sí recibimos la mercancía: tenemos contratos, pedimentos, transferencias bancarias y fotos de las entregas. Además, el SAT ya me congeló una de mis cuentas bancarias. No sé si conviene un recurso de revocación o ir directo al tribunal. También me preocupa que me sigan inmovilizando cuentas porque tengo que pagar la nómina el día 15.`;

export function renderNuevo() {
  const d = datosIntake || {};
  if (busy.has('intake')) {
    return `<div class="page-head"><div><div class="crumbs">Recepción de asunto</div><h1>Analizando el caso…</h1><p>La IA está estructurando el expediente: materia, vía, plazos críticos, estrategia y documentos requeridos.</p></div></div>
    <div class="card card-pad">${spin('Estudiando el relato del cliente, identificando plazos y preparando el expediente…')}${elapsed('intake')}<div class="small muted" id="intake-prog"></div></div>`;
  }
  if (borradorIntake) return previewIntake();
  return `<div class="page-head"><div><div class="crumbs">Recepción de asunto · Onboarding</div><h1>Recibir un nuevo asunto</h1><p>Captura el relato del cliente tal como lo cuenta. La IA arma el expediente y tú lo revisas antes de crearlo.</p></div></div>
  <form class="grid g-main" data-submit="intake">
    <div class="card card-pad stack">
      <h3>Relato del cliente</h3>
      <textarea class="input" name="relato" style="min-height:240px" placeholder="¿Qué pasó? ¿Cuándo? ¿Quiénes intervienen? ¿Qué documentos tiene? ¿Qué quiere lograr?">${esc(d.relato || '')}</textarea>
      ${adjuntosHTML('intake', { texto: 'Adjunta el expediente o los documentos del cliente' })}
      <div class="row"><button type="button" class="btn sm" data-act="relato-demo">✦ Usar relato de ejemplo</button><span class="spacer"></span>
      <button class="btn primary lg">✦ Analizar y armar expediente</button></div>
    </div>
    <div class="card card-pad stack">
      <h3>Datos del cliente</h3>
      <div class="field"><label>Nombre o razón social</label><input class="input" name="nombre" required value="${esc(d.nombre || '')}" placeholder="Importadora Ejemplo, S.A. de C.V."></div>
      <div class="field"><label>Persona de contacto</label><input class="input" name="contacto" value="${esc(d.contacto || '')}"></div>
      <div class="form-grid">
        <div class="field"><label>Correo</label><input class="input" name="email" type="email" value="${esc(d.email || '')}"></div>
        <div class="field"><label>Teléfono</label><input class="input" name="telefono" value="${esc(d.telefono || '')}"></div>
      </div>
      <div class="field"><label>Tipo</label><select class="input" name="tipo"><option>Persona moral</option><option ${d.tipo === 'Persona física' ? 'selected' : ''}>Persona física</option></select></div>
      <div class="field"><label>Materia (opcional: la IA la sugiere)</label><select class="input" name="materia"><option value="">Que la IA la determine</option>${MATERIAS.map((m) => `<option ${d.materia === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
      <div class="field"><label>Abogado responsable</label><select class="input" name="abogadoId">${db.abogados.map((a) => `<option value="${a.id}">${esc(a.nombre)}</option>`).join('')}</select></div>
      <div class="banner info small">Al crear el asunto se genera un <b>folio</b> y un <b>código de acceso</b> para el portal del cliente.</div>
    </div>
  </form>`;
}

function previewIntake() {
  const r = borradorIntake;
  const plazosCalc = r.plazos.map((p) => ({ ...p, calc: esFechaValida(p.fechaBase) && +p.dias > 0 ? calcularPlazo({ fechaNotificacion: p.fechaBase, dias: p.dias, tipoDias: p.tipoDias, sentido: p.sentido, calendario: p.calendario, surteSiguiente: p.tipoDias === 'habiles' && p.sentido !== 'antes' }) : null }));
  return `<div class="page-head"><div><div class="crumbs">Recepción de asunto · Revisión</div><h1>${esc(r.titulo)}</h1><p>Revisa el expediente que propone la IA. Al confirmar se crea el asunto, el portal del cliente y la investigación jurisprudencial inicial.</p></div>
    <div class="row"><button class="btn" data-act="intake-descartar">← Editar relato</button><button class="btn primary lg" data-act="intake-crear">✓ Crear asunto</button></div></div>
  <div class="grid g-main">
    <div class="stack">
      <div class="card card-pad"><div class="row" style="margin-bottom:10px"><span class="badge accent">${esc(r.materia)}</span><span class="badge ${r.prioridad}">Prioridad ${r.prioridad}</span><span class="badge">${esc(r.via)}</span></div>
        <div class="md">${md(r.resumen)}</div></div>
      <div class="card"><div class="card-head"><h3>⏱ Plazos críticos detectados</h3><span class="sub">Calculados con el motor de términos y su calendario</span></div>
        <div class="list">${plazosCalc.map((p) => `<div class="list-item"><span class="dot ${p.calc ? semaforo(p.calc.vence) : 'gris'}"></span><div class="li-main"><b>${esc(p.descripcion)} ${p.urgente ? '<span class="badge alta">urgente</span>' : ''}</b><span>${p.dias} ${unidad(p.dias, p.tipoDias, p.sentido)} · ${esc(p.fundamento)}${p.fechaBase ? ' · desde ' + fFecha(p.fechaBase) : ''}</span></div><div style="text-align:right">${p.calc ? `<b>${fFecha(p.calc.vence)}</b><div class="tiny muted">${restanteTxt(p.calc.vence)}</div>` : '<span class="tiny muted">Falta fecha base</span>'}</div></div>`).join('') || '<div class="empty">Sin plazos detectados</div>'}</div></div>
      <div class="card card-pad"><h3 style="margin-bottom:8px">Estrategia preliminar</h3><div class="md">${md(r.estrategia)}</div></div>
      <div class="grid g2">
        <div class="card card-pad"><h3 style="margin-bottom:8px">Hechos</h3><ul class="small">${r.hechos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
        <div class="card card-pad"><h3 style="margin-bottom:8px">Riesgos</h3><ul class="small">${r.riesgos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      </div>
    </div>
    <div class="stack">
      <div class="card card-pad"><h3 style="margin-bottom:8px">📎 Documentos a solicitar al cliente</h3><ul class="small">${r.documentosRequeridos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div class="card card-pad"><h3 style="margin-bottom:8px">❓ Preguntas pendientes para el cliente</h3><ul class="small">${r.preguntasCliente.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div class="card card-pad"><h3 style="margin-bottom:8px">⚖ Temas a investigar</h3><ul class="small">${r.temasInvestigacion.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div class="ai-box"><div class="ai-tag">Mensaje de bienvenida al cliente</div><div class="small">${esc(r.mensajeBienvenida)}</div></div>
    </div>
  </div>`;
}

on({
  'relato-demo': () => {
    const f = document.querySelector('form[data-submit=intake]');
    f.relato.value = RELATO_DEMO;
    f.nombre.value = 'Importadora del Pacífico, S.A. de C.V.';
    f.contacto.value = 'Ing. Roberto Salas (director general)';
    f.email.value = 'roberto@demo.mx';
    f.telefono.value = '33 2222 9090';
  },
  intake: async (f) => {
    if (!hasKey()) return toast('Configura tu API key en Ajustes para usar la recepción inteligente', 'error');
    datosIntake = formData(f);
    if ((!datosIntake.relato.trim() && !adjuntos('intake').length) || !datosIntake.nombre.trim()) return toast('Captura el nombre del cliente y su relato, o adjunta sus documentos', 'error');
    setBusy('intake', 1); render();
    try {
      borradorIntake = await intake({ cliente: datosIntake, relato: datosIntake.relato, materiaSugerida: datosIntake.materia, archivos: adjuntos('intake') }, (t) => {
        const el = document.getElementById('intake-prog');
        if (el) el.textContent = `Redactando el expediente… ${progreso(t)}`;
      });
    }
    catch (e) { toast(errorHumano(e), 'error', 8000); }
    setBusy('intake'); render();
  },
  'intake-descartar': () => { borradorIntake = null; render(); },
  'intake-crear': () => {
    const r = borradorIntake; const d = datosIntake;
    const a = nuevoAsuntoBase({
      titulo: r.titulo, materia: r.materia, via: r.via, prioridad: r.prioridad, resumen: r.resumen, resumenCliente: r.resumenCliente,
      contraparte: r.contraparte, abogadoId: d.abogadoId, riesgos: r.riesgos, temas: r.temasInvestigacion,
      cliente: { nombre: d.nombre, contacto: d.contacto, email: d.email, telefono: d.telefono, codigo: String(Math.floor(100000 + Math.random() * 900000)) },
      relatoOriginal: d.relato,
      memoria: `### Hechos clave\n${r.hechos.map((x) => '- ' + x).join('\n')}\n\n### Pretensiones del cliente\n${r.pretensiones.map((x) => '- ' + x).join('\n')}\n\n### Estrategia\n${r.estrategia}\n\n### Preguntas pendientes para el cliente\n${r.preguntasCliente.map((x) => '- ' + x).join('\n')}`
    });
    addEvento(a, { fecha: hoyISO(), titulo: 'Recepción del asunto', descripcion: 'Entrevista inicial con el cliente y apertura del expediente.', visibleCliente: true });
    for (const e of r.eventos) if (/^\d{4}-\d{2}-\d{2}$/.test(e.fecha)) addEvento(a, { ...e, visibleCliente: true });
    for (const p of r.plazos) {
      if (!esFechaValida(p.fechaBase) || !(+p.dias > 0)) { a.riesgos.push(`Plazo por precisar: ${p.descripcion} (${p.dias} ${unidad(p.dias, p.tipoDias, p.sentido)}, ${p.fundamento})`); continue; }
      const c = calcularPlazo({ fechaNotificacion: p.fechaBase, dias: p.dias, tipoDias: p.tipoDias, sentido: p.sentido, calendario: p.calendario, surteSiguiente: p.tipoDias === 'habiles' && p.sentido !== 'antes' });
      addPlazo(a, { descripcion: p.descripcion, fechaNotificacion: p.fechaBase, dias: p.dias, tipoDias: p.tipoDias, sentido: p.sentido, calendario: p.calendario, fundamento: p.fundamento, vence: c.vence });
    }
    a.checklist = r.documentosRequeridos.map((item) => ({ id: uid('ck'), item, hecho: false }));
    // Los documentos adjuntos en la recepción quedan en el expediente, listos para su análisis detallado.
    for (const x of adjuntos('intake')) a.documentos.push(comoDocumento(x, { tipo: 'Recibido en la recepción', resumenCliente: '' }));
    limpiarAdjuntos('intake');
    a.mensajes.push({ id: uid('ms'), de: 'abogado', texto: r.mensajeBienvenida, fecha: ahoraISO(), leido: true });
    db.asuntos.unshift(a);
    actividad(`Nuevo asunto recibido: ${a.folio} · ${a.titulo}`, a.id);
    save();
    borradorIntake = null; datosIntake = null;
    toast(`Asunto ${a.folio} creado. Código del portal del cliente: ${a.cliente.codigo}`, 'ok', 7000);
    go(`#/asunto/${a.id}`);
    // Investigación jurisprudencial inicial, en segundo plano.
    if (a.temas.length) lanzarInvestigacion(a, `Marco legal y jurisprudencia sobre: ${a.temas.join('; ')}`, true);
  }
});

/** Lanza una investigación en segundo plano y la guarda en el asunto (o en investigaciones libres si a=null). */
export async function lanzarInvestigacion(a, consulta, automatica = false) {
  const key = 'inv:' + (a ? a.id : 'libre');
  if (busy.has(key)) return;
  setBusy(key, consulta);
  render();
  try {
    const r = await investigar(a, consulta, (t) => {
      const el = document.getElementById('inv-stream');
      if (el && el.dataset.key === key) { el.innerHTML = md(t); el.classList.add('typing'); }
    });
    const item = { id: uid('inv'), fecha: ahoraISO(), consulta, ...r, automatica };
    if (a) { a = getAsunto(a.id); a.investigaciones.unshift(item); a.ultimaInvestigacion = item.fecha; actividad(`Investigación jurídica lista en ${a.folio}`, a.id); }
    else db.investigacionesLibres.unshift(item);
    save();
    toast(`Investigación lista${a ? ' · ' + a.folio : ''} ✓`, 'ok');
  } catch (e) { toast(errorHumano(e), 'error', 8000); }
  setBusy(key);
  render();
}

// ---------------------------------------------------------------------------
// INVESTIGACIÓN JURÍDICA (libre)
// ---------------------------------------------------------------------------
export function investigacionHTML(i) {
  return `<details class="doc" ${i._open ? 'open' : ''}><summary><div class="file-ico">⚖</div><div class="li-main"><b>${esc(i.consulta)}</b><span>${fFecha(i.fecha.slice(0, 10))} · ${i.fuentes?.length || 0} fuentes${i.automatica ? ' · automática' : ''}</span></div><span class="muted small">Ver</span></summary>
    <div class="doc-body"><div class="md">${md(i.resultado)}</div>
    ${i.fuentes?.length ? `<h4 style="margin:16px 0 8px">Fuentes consultadas</h4><div class="sources">${i.fuentes.map((f) => `<div class="source"><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.titulo)}</a></div>`).join('')}</div>` : ''}
    <div class="banner warn small" style="margin-top:14px">Verifica cada tesis en el Semanario Judicial de la Federación antes de citarla.</div></div></details>`;
}

export function renderInvestigacion() {
  const key = 'inv:libre';
  return `<div class="page-head"><div><h1>Investigación jurídica</h1><p>Leyes, jurisprudencia y tesis con búsqueda en vivo en fuentes oficiales (SJF, SCJN, Cámara de Diputados, DOF).</p></div></div>
  <form class="card card-pad stack" data-submit="inv-libre" style="margin-bottom:18px">
    <textarea class="input" name="consulta" placeholder="Ej.: Jurisprudencia sobre la suspensión en amparo contra la inmovilización de cuentas bancarias por el SAT" style="min-height:80px"></textarea>
    <div class="row"><span class="muted small">La IA busca, lee y sintetiza; cada criterio lleva su enlace para verificarlo.</span><span class="spacer"></span><button class="btn primary" ${busy.has(key) ? 'disabled' : ''}>${busy.has(key) ? '<span class="spin"></span> Investigando…' : '⚖ Investigar'}</button></div>
  </form>
  ${busy.has(key) ? `<div class="ai-box" style="margin-bottom:18px"><div class="ai-tag">Investigando: ${esc(busy.get(key))}</div>${spin('Buscando en fuentes oficiales…')}${elapsed(key)}<div class="md" id="inv-stream" data-key="${key}"></div></div>` : ''}
  <div>${db.investigacionesLibres.map((i, n) => investigacionHTML({ ...i, _open: n === 0 })).join('') || '<div class="card empty">Aún no hay investigaciones.</div>'}</div>`;
}
on({
  'inv-libre': (f) => {
    if (!hasKey()) return toast('Configura tu API key en Ajustes', 'error');
    const { consulta } = formData(f);
    if (!consulta.trim()) return;
    lanzarInvestigacion(null, consulta.trim());
  }
});

// ---------------------------------------------------------------------------
// TÉRMINOS: calculadora + agenda global
// ---------------------------------------------------------------------------
let ultimoCalculo = null;
export function calculadoraHTML(asuntoId = '') {
  const c = ultimoCalculo && ultimoCalculo.asuntoId === asuntoId ? ultimoCalculo : null;
  const v = c?.input || { fechaNotificacion: hoyISO(), dias: 15, tipoDias: 'habiles', calendario: 'amparo', surteSiguiente: true, extras: '' };
  return `<form class="card card-pad stack" data-submit="calcular" data-asunto="${esc(asuntoId)}">
    <h3>Calculadora de términos</h3>
    <div class="form-grid">
      <div class="field full"><label>Descripción del término</label><input class="input" name="descripcion" value="${esc(c?.input.descripcion || '')}" placeholder="Ej.: Interponer recurso de revisión contra la sentencia"></div>
      <div class="field"><label>Fecha de notificación</label><input class="input" type="date" name="fechaNotificacion" value="${esc(v.fechaNotificacion)}"></div>
      <div class="field"><label>Días</label><input class="input" type="number" min="1" name="dias" value="${esc(v.dias)}"></div>
      <div class="field"><label>Unidad</label><select class="input" name="tipoDias"><option value="habiles" ${v.tipoDias === 'habiles' ? 'selected' : ''}>Hábiles</option><option value="naturales" ${v.tipoDias === 'naturales' ? 'selected' : ''}>Naturales</option><option value="meses" ${v.tipoDias === 'meses' ? 'selected' : ''}>Meses</option><option value="anios" ${v.tipoDias === 'anios' ? 'selected' : ''}>Años</option></select></div>
      <div class="field"><label>Calendario</label><select class="input" name="calendario">${Object.entries(CALENDARIOS).map(([k, x]) => `<option value="${k}" ${k === v.calendario ? 'selected' : ''}>${x.nombre}</option>`).join('')}</select></div>
      <div class="field full"><label>Fundamento</label><input class="input" name="fundamento" value="${esc(c?.input.fundamento || '')}" placeholder="Ej.: Ley de Amparo, art. 86"></div>
      <div class="field full"><label>Días inhábiles adicionales (YYYY-MM-DD, separados por coma)</label><input class="input" name="extras" value="${esc(v.extras || '')}" placeholder="2027-01-06, 2027-02-03"></div>
      <div class="field full"><label>Sentido del cómputo</label><select class="input" name="sentido"><option value="despues" ${v.sentido !== 'antes' ? 'selected' : ''}>A partir de la fecha (notificación)</option><option value="antes" ${v.sentido === 'antes' ? 'selected' : ''}>Hacia atrás: N días antes de la fecha (p. ej. audiencia, art. 119 LA)</option></select></div>
      <label class="check full"><input type="checkbox" name="surteSiguiente" ${v.surteSiguiente ? 'checked' : ''}> La notificación surte efectos al día hábil siguiente</label>
    </div>
    <div class="row"><span class="spacer"></span><button class="btn primary">Calcular vencimiento</button></div>
    ${c ? resultadoCalculo(c, asuntoId) : ''}
  </form>`;
}

function resultadoCalculo(c, asuntoId) {
  const r = c.resultado;
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const cal = CALENDARIOS[r.calendario];
  return `<div class="ai-box">
    <div class="row"><div><div class="tiny muted">VENCE</div><div style="font-size:24px;font-weight:800;color:var(--bad)">${fFecha(r.vence)}</div><div class="small muted">${restanteTxt(r.vence)} · surte efectos: ${fFecha(r.efectos)} · inicia: ${fFecha(r.inicio)}</div></div><span class="spacer"></span>
      <button type="button" class="btn sm" data-act="ics-calc">📅 .ics</button>${asuntoId ? '<button type="button" class="btn sm primary" data-act="agregar-plazo">＋ Agregar al asunto</button>' : ''}</div>
    <div class="cal-strip" style="margin-top:14px">${r.detalle.slice(-70).map((d) => { const [y, m, dd] = d.fecha.split('-').map(Number); const dt = new Date(y, m - 1, dd); return `<div class="cal-day ${d.estado}" title="${esc(d.motivo || (d.n ? 'Día ' + d.n : ''))}"><span>${DIAS[dt.getDay()]}</span><b>${dd}</b><span>${d.n ? d.n : d.estado === 'efectos' ? 'efec.' : '·'}</span></div>`; }).join('')}</div>
    <div class="tiny muted" style="margin-top:10px">${esc(cal.nota)}</div>
  </div>`;
}

on({
  calcular: (f) => {
    const v = formData(f);
    const input = { ...v, surteSiguiente: !!f.surteSiguiente.checked && v.sentido !== 'antes', extras: v.extras };
    const crudos = (v.extras || '').split(',').map((s) => s.trim()).filter(Boolean);
    const extras = crudos.filter(esFechaValida);
    if (crudos.length !== extras.length) toast(`Se ignoraron fechas inválidas en inhábiles adicionales: ${crudos.filter((x) => !esFechaValida(x)).join(', ')}`, 'error', 6000);
    if (!(+v.dias > 0)) return toast('Indica un número de días mayor a 0', 'error');
    let resultado;
    try { resultado = calcularPlazo({ ...input, extras }); } catch (e) { return toast(e.message, 'error'); }
    ultimoCalculo = { asuntoId: f.dataset.asunto, input, resultado };
    render();
  },
  'ics-calc': () => {
    const c = ultimoCalculo;
    descargar('vencimiento.ics', ics({ titulo: c.input.descripcion || 'Término procesal', fecha: c.resultado.vence, descripcion: `${c.input.dias} ${unidad(c.input.dias, c.input.tipoDias, c.input.sentido)}. ${c.input.fundamento || ''}` }), 'text/calendar');
  },
  'agregar-plazo': () => {
    const c = ultimoCalculo; const a = getAsunto(c.asuntoId);
    if (!c.input.descripcion) return toast('Agrega una descripción al término', 'error');
    addPlazo(a, { descripcion: c.input.descripcion, fechaNotificacion: c.input.fechaNotificacion, dias: +c.input.dias, tipoDias: c.input.tipoDias, sentido: c.input.sentido, calendario: c.input.calendario, fundamento: c.input.fundamento, vence: c.resultado.vence });
    addEvento(a, { fecha: c.input.fechaNotificacion, titulo: 'Notificación: ' + c.input.descripcion, descripcion: `Inicia el término de ${c.input.dias} ${unidad(c.input.dias, c.input.tipoDias, c.input.sentido)}. Vence el ${fFecha(c.resultado.vence)}.` });
    actividad(`Término agregado en ${a.folio}: vence ${fFecha(c.resultado.vence)}`, a.id);
    save(); ultimoCalculo = null; toast('Término agregado al asunto ✓', 'ok'); render();
  }
});

export function renderTerminos() {
  const todos = proximosPlazos(200);
  return `<div class="page-head"><div><h1>Términos y vencimientos</h1><p>Agenda de todos los asuntos y calculadora en días hábiles con calendario judicial.</p></div></div>
  <div class="grid g2">
    <div class="card"><div class="card-head"><h3>Agenda de vencimientos</h3><span class="sub">${todos.length} términos</span></div>
      <div class="list">${todos.map((p) => plazoRow(p)).join('') || '<div class="empty">Sin términos</div>'}</div></div>
    ${calculadoraHTML('')}
  </div>`;
}
