import { db, save, ETAPAS, getAsunto, getAbogado, addEvento, addPlazo, actividad, uid, hoyISO, ahoraISO, codigoAcceso } from '../store.js';
import { esc, md, fFecha, fHora, hace, on, toast, formData, spin, descargar, exportarWord, busy, setBusy, elapsed, fileToBase64, fileToText, modal, closeModal } from '../ui.js';
import { hasKey, analizarDocumento, generarDiagrama, redactar, chatAsunto, errorHumano, TIPOS_DIAGRAMA, TIPOS_ESCRITO } from '../ai.js';
import { calcularPlazo, diasRestantes, semaforo, ics, CALENDARIOS, unidad, esFechaValida } from '../plazos.js';
import { render, go } from '../main.js';
import { plazoRow, calculadoraHTML, lanzarInvestigacion, investigacionHTML, progreso } from './despacho.js';
import { renderPortal } from './portal.js';
import { gConScopes, gDescargar, gElegirDeDrive, gErrorHumano } from '../google.js';
import { adjuntosHTML, adjuntos, limpiarAdjuntos } from '../adjuntos.js';
import { carpetaAsunto, revisarDrive, terminoACalendar, escritoADocs, PLATAFORMAS } from '../agenda.js';
import { formReunionHTML, platBadge, ligaReunion } from './agenda.js';
import { montarGrafo } from '../grafo3d.js';

const TABS = [
  ['resumen', 'Resumen y memoria'], ['linea', 'Línea de tiempo'], ['diagrama', 'Diagramas'], ['documentos', 'Documentos'],
  ['plazos', 'Términos'], ['redaccion', 'Redacción'], ['investigacion', 'Jurisprudencia'], ['asistente', 'Asistente IA'], ['cliente', 'Portal del cliente']
];

const eye = (on_, act, id) => `<button class="eye-btn ${on_ ? 'on' : ''}" data-act="${act}" data-id="${id}" title="Visibilidad para el cliente">${on_ ? '👁 Visible al cliente' : '🔒 Solo despacho'}</button>`;

export function renderAsunto(id, tab) {
  const a = getAsunto(id);
  if (!a) return '<div class="empty">Asunto no encontrado</div>';
  const ab = getAbogado(a.abogadoId);
  const idx = ETAPAS.indexOf(a.etapa);
  const sinLeer = a.mensajes.filter((m) => m.de === 'cliente' && !m.leido).length;
  if (tab === 'vista-cliente') {
    return `<div class="banner info no-print" style="margin-bottom:14px">👁 Vista previa: esto es exactamente lo que ve el cliente en su portal. <span class="spacer"></span><a class="btn sm" href="#/asunto/${a.id}/cliente">← Volver al expediente</a></div>
    <div class="card" style="overflow:hidden">${renderPortal(a.id, true)}</div>`;
  }
  let body = '';
  switch (tab) {
    case 'linea': body = tabLinea(a); break;
    case 'diagrama': body = tabDiagrama(a); break;
    case 'documentos': body = tabDocumentos(a); break;
    case 'plazos': body = tabPlazos(a); break;
    case 'redaccion': body = tabRedaccion(a); break;
    case 'investigacion': body = tabInvestigacion(a); break;
    case 'asistente': body = tabAsistente(a); break;
    case 'cliente': body = tabCliente(a); break;
    default: body = tabResumen(a);
  }
  return `
  <div class="crumbs"><a href="#/asuntos">Asuntos</a> / ${esc(a.folio)}</div>
  <div class="card case-head" style="margin-bottom:18px">
    <div>
      <div class="row" style="gap:6px;margin-bottom:8px"><span class="badge dark mono">${esc(a.folio)}</span><span class="badge accent">${esc(a.materia)}</span><span class="badge ${a.prioridad}">Prioridad ${a.prioridad}</span>${a.monitoreo ? '<span class="badge verde">⚖ Monitoreo jurisprudencial activo</span>' : ''}</div>
      <h1>${esc(a.titulo)}</h1>
      <div class="meta">
        <span><b>Cliente</b>${esc(a.cliente.nombre)}</span><span><b>Contraparte</b>${esc(a.contraparte || '—')}</span>
        <span><b>Vía</b>${esc(a.via || '—')}</span><span><b>Órgano</b>${esc(a.juzgado || '—')}</span><span><b>Exp.</b>${esc(a.expediente || '—')}</span><span><b>Responsable</b>${esc(ab.nombre)}</span>
      </div>
      <div class="stepper">${ETAPAS.map((e, i) => `<div class="step ${i < idx ? 'done' : i === idx ? 'current' : ''}" data-act="etapa" data-id="${a.id}" data-etapa="${esc(e)}" title="Mover a ${esc(e)}">${esc(e)}</div>`).join('')}</div>
    </div>
    <div class="stack" style="align-items:flex-end">
      <button class="btn sm" data-act="editar-asunto" data-id="${a.id}">✎ Editar datos</button>
      <a class="btn sm" href="#/asunto/${a.id}/vista-cliente">👁 Ver como cliente</a>
    </div>
  </div>
  <div class="tabs">${TABS.map(([k, l]) => `<a href="#/asunto/${a.id}/${k}" class="${k === tab ? 'active' : ''}">${l}${k === 'cliente' && sinLeer ? ` <span class="badge alta">${sinLeer}</span>` : ''}${k === 'investigacion' && busy.has('inv:' + a.id) ? ' <span class="spin" style="width:11px;height:11px"></span>' : ''}</a>`).join('')}</div>
  ${body}`;
}

// ---------------------------------------------------------------------------
// RESUMEN Y MEMORIA
// ---------------------------------------------------------------------------
let editandoMemoria = false;
function tabResumen(a) {
  const pend = a.plazos.filter((p) => !p.cumplido).slice(0, 4).map((p) => ({ ...p, asunto: a }));
  return `<div class="grid g-main">
    <div class="stack">
      <div class="card card-pad"><h3 style="margin-bottom:8px">Resumen</h3><div class="md">${md(a.resumen)}</div></div>
      <div class="card">
        <div class="card-head"><div><h3>🧠 Memoria del asunto</h3><span class="sub">Se actualiza sola con cada documento analizado. La IA la usa en todo lo que hace dentro de este expediente.</span></div>
          <button class="btn sm" data-act="memoria-toggle">${editandoMemoria ? 'Cancelar' : '✎ Editar'}</button></div>
        <div class="card-pad">${editandoMemoria
          ? `<textarea class="input" id="memoria-txt" style="min-height:360px;font-family:ui-monospace,monospace;font-size:12.5px">${esc(a.memoria)}</textarea><div class="row" style="margin-top:10px"><span class="spacer"></span><button class="btn primary" data-act="memoria-guardar" data-id="${a.id}">Guardar memoria</button></div>`
          : `<div class="md">${md(a.memoria || '_Sin memoria todavía._')}</div>`}</div>
      </div>
    </div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Próximos términos</h3><a href="#/asunto/${a.id}/plazos" class="small">Calcular →</a></div><div class="list">${pend.map((p) => plazoRow(p, false)).join('') || '<div class="empty">Sin términos</div>'}</div></div>
      <div class="card card-pad"><h3 style="margin-bottom:10px">Acciones rápidas</h3><div class="grid g2" style="gap:8px">
        <a class="btn" href="#/asunto/${a.id}/documentos">📄 Analizar documento</a><a class="btn" href="#/asunto/${a.id}/redaccion">✍ Redactar escrito</a>
        <a class="btn" href="#/asunto/${a.id}/investigacion">⚖ Jurisprudencia</a><a class="btn" href="#/asunto/${a.id}/diagrama">◎ Diagrama</a></div></div>
      <div class="card card-pad"><h3 style="margin-bottom:8px">⚠ Riesgos</h3>${a.riesgos.length ? `<ul class="small" style="padding-left:18px;margin:0">${a.riesgos.map((r) => `<li style="margin-bottom:6px">${esc(r)}</li>`).join('')}</ul>` : '<div class="muted small">Sin riesgos registrados</div>'}</div>
      <div class="card card-pad"><h3 style="margin-bottom:8px">Temas jurídicos</h3><div class="row" style="gap:6px">${a.temas.map((t) => `<span class="badge">${esc(t)}</span>`).join('') || '<span class="muted small">—</span>'}</div></div>
    </div>
  </div>`;
}
on({
  'memoria-toggle': () => { editandoMemoria = !editandoMemoria; render(); },
  'memoria-guardar': (el) => { const a = getAsunto(el.dataset.id); a.memoria = document.getElementById('memoria-txt').value; editandoMemoria = false; save(); toast('Memoria actualizada', 'ok'); render(); },
  etapa: (el) => {
    const a = getAsunto(el.dataset.id); const e = el.dataset.etapa;
    if (a.etapa === e) return;
    const atras = ETAPAS.indexOf(e) < ETAPAS.indexOf(a.etapa);
    if (!confirm(atras ? `¿Regresar ${a.folio} a la etapa "${e}"? Se toma como corrección: se quitan los avisos de etapa de hoy y no se avisa al cliente.` : `¿Avanzar ${a.folio} a la etapa "${e}"? El cliente verá este avance en su portal.`)) return;
    a.etapa = e;
    if (atras) a.eventos = a.eventos.filter((x) => !(x.tipo === 'etapa' && x.fecha === hoyISO()));
    else addEvento(a, { fecha: hoyISO(), titulo: `Avance de etapa: ${e}`, descripcion: `El asunto pasa a la etapa "${e}".`, visibleCliente: true, tipo: 'etapa' });
    actividad(`${a.folio} ${atras ? 'regresó (corrección)' : 'avanzó'} a la etapa ${e}`, a.id);
    save(); toast(`Etapa actualizada: ${e}`, 'ok'); render();
  },
  'editar-asunto': (el) => {
    const a = getAsunto(el.dataset.id);
    modal({
      title: 'Editar datos del asunto',
      body: `<form class="form-grid" id="f-edit">
        <div class="field full"><label>Título</label><input class="input" name="titulo" value="${esc(a.titulo)}"></div>
        <div class="field"><label>Vía</label><input class="input" name="via" value="${esc(a.via)}"></div>
        <div class="field"><label>Prioridad</label><select class="input" name="prioridad">${['alta', 'media', 'baja'].map((p) => `<option ${p === a.prioridad ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
        <div class="field"><label>Órgano / juzgado</label><input class="input" name="juzgado" value="${esc(a.juzgado)}"></div>
        <div class="field"><label>Número de expediente</label><input class="input" name="expediente" value="${esc(a.expediente)}"></div>
        <div class="field full"><label>Contraparte / autoridad</label><input class="input" name="contraparte" value="${esc(a.contraparte)}"></div>
        <div class="field"><label>Responsable</label><select class="input" name="abogadoId">${db.abogados.map((x) => `<option value="${x.id}" ${x.id === a.abogadoId ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></div>
        <div class="field full"><label>Resumen</label><textarea class="input" name="resumen">${esc(a.resumen)}</textarea></div>
      </form>`,
      foot: `<button class="btn" data-act="modal-close">Cancelar</button><button class="btn primary" data-act="guardar-asunto" data-id="${a.id}">Guardar</button>`
    });
  },
  'guardar-asunto': (el) => { const a = getAsunto(el.dataset.id); Object.assign(a, formData(document.getElementById('f-edit'))); save(); closeModal(); toast('Asunto actualizado', 'ok'); render(); }
});

// ---------------------------------------------------------------------------
// LÍNEA DE TIEMPO
// ---------------------------------------------------------------------------
function tabLinea(a) {
  const hoy = hoyISO();
  const items = [
    ...a.eventos.map((e) => ({ ...e, kind: e.fecha > hoy ? 'futuro' : 'evento' })),
    ...a.plazos.filter((p) => !p.cumplido).map((p) => ({ id: p.id, fecha: p.vence, titulo: 'Vence: ' + p.descripcion, descripcion: p.fundamento, kind: 'plazo', esPlazo: true }))
  ].sort((x, y) => x.fecha.localeCompare(y.fecha));
  let marcado = false;
  const html = items.map((e) => {
    let pre = '';
    if (!marcado && e.fecha > hoy) { marcado = true; pre = `<div class="today-mark"><span>HOY · ${fFecha(hoy)}</span></div>`; }
    return `${pre}<div class="tl-item ${e.kind}"><div class="tl-date">${fFecha(e.fecha)}</div><div class="tl-title">${esc(e.titulo)}</div>${e.descripcion ? `<div class="tl-desc">${esc(e.descripcion)}</div>` : ''}
      ${e.esPlazo ? '' : `<div class="tl-actions">${eye(e.visibleCliente, 'ev-vis', e.id)}<button class="btn sm ghost" data-act="ev-del" data-id="${e.id}" title="Eliminar">✕</button></div>`}</div>`;
  }).join('') + (marcado ? '' : `<div class="today-mark"><span>HOY · ${fFecha(hoy)}</span></div>`);
  return `<div class="grid g-main">
    <div class="card"><div class="card-head"><h3>Línea de tiempo del asunto</h3><span class="sub">${a.eventos.length} eventos · ${a.plazos.filter((p) => !p.cumplido).length} vencimientos</span></div><div class="timeline">${html}</div></div>
    <form class="card card-pad stack" data-submit="ev-add" data-id="${a.id}" style="align-self:start">
      <h3>Agregar evento</h3>
      <div class="field"><label>Fecha</label><input class="input" type="date" name="fecha" value="${hoyISO()}" required></div>
      <div class="field"><label>Título</label><input class="input" name="titulo" required placeholder="Ej.: Audiencia incidental"></div>
      <div class="field"><label>Descripción</label><textarea class="input" name="descripcion"></textarea></div>
      <label class="check"><input type="checkbox" name="visible"> Visible para el cliente</label>
      <button class="btn primary">Agregar a la línea de tiempo</button>
      <div class="tiny muted">Los documentos que analizas agregan sus eventos aquí de forma automática.</div>
    </form></div>`;
}
const findEv = (id) => { for (const a of db.asuntos) { const e = a.eventos.find((x) => x.id === id); if (e) return [a, e]; } return []; };
on({
  'ev-add': (f) => { const a = getAsunto(f.dataset.id); const v = formData(f); addEvento(a, { fecha: v.fecha, titulo: v.titulo, descripcion: v.descripcion, visibleCliente: !!v.visible }); save(); toast('Evento agregado', 'ok'); render(); },
  'ev-vis': (el) => { const [, e] = findEv(el.dataset.id); e.visibleCliente = !e.visibleCliente; save(); render(); },
  'ev-del': (el) => { const [a, e] = findEv(el.dataset.id); if (confirm('¿Eliminar este evento?')) { a.eventos = a.eventos.filter((x) => x !== e); save(); render(); } }
});

// ---------------------------------------------------------------------------
// DIAGRAMAS 3D (la IA entrega nodos y enlaces; grafo3d.js los dibuja)
// ---------------------------------------------------------------------------
function montarDiagramas() {
  for (const n of document.querySelectorAll('[data-g3d]')) {
    const [id, tipo] = n.dataset.g3d.split('|'); n.removeAttribute('data-g3d');
    const d = getAsunto(id)?.diagramas?.[tipo]; if (d?.nodos) montarGrafo(n, d, tipo);
  }
}
window.addEventListener('rendered', () => montarDiagramas());

function tabDiagrama(a) {
  return `<div class="stack">
    <div class="card card-pad"><div class="row"><div><h3>Diagramas del asunto</h3><div class="muted small">La IA dibuja el caso a partir de la memoria del expediente.</div></div><span class="spacer"></span>
      ${Object.entries(TIPOS_DIAGRAMA).map(([k, v]) => `<button class="btn ${a.diagramas[k] ? '' : 'primary'}" data-act="diagrama" data-id="${a.id}" data-tipo="${k}" ${busy.has('dg:' + a.id + k) ? 'disabled' : ''} title="${esc(v)}">${busy.has('dg:' + a.id + k) ? '<span class="spin"></span>' : '✦'} ${k === 'partes' ? 'Partes y relaciones' : k === 'ruta' ? 'Ruta procesal' : 'Estrategia'}</button>`).join('')}</div></div>
    ${Object.entries(a.diagramas).map(([k, d]) => `<div class="card"><div class="card-head"><div><h3>${esc(TIPOS_DIAGRAMA[k])}</h3><span class="sub">Generado ${hace(d.fecha)}</span></div><button class="btn sm" data-act="diagrama" data-id="${a.id}" data-tipo="${k}" ${busy.has('dg:' + a.id + k) ? 'disabled' : ''}>${busy.has('dg:' + a.id + k) ? '<span class="spin"></span> Dibujando…' : '↻ Regenerar'}</button></div>
      ${d.nodos ? `<div class="g3d" data-g3d="${a.id}|${k}"></div>` : `<div class="card-pad"><div class="banner info">Este diagrama se hizo con el formato anterior. Pulsa ↻ Regenerar para verlo en 3D.</div></div>`}
      <div class="card-pad" style="border-top:1px solid var(--line)"><div class="ai-tag">Lectura del diagrama</div><div class="small">${esc(d.explicacion)}</div></div></div>`).join('')
    || '<div class="card empty">Elige un tipo de diagrama para generarlo.</div>'}
  </div>`;
}
on({
  diagrama: async (el) => {
    if (!hasKey()) return toast('Configura tu API key en Ajustes', 'error');
    const a = getAsunto(el.dataset.id); const tipo = el.dataset.tipo; const key = 'dg:' + a.id + tipo;
    setBusy(key, 1); render();
    try {
      const r = await generarDiagrama(a, tipo);
      const b = getAsunto(a.id); b.diagramas[tipo] = { ...r, fecha: ahoraISO() }; save();
    }
    catch (e) { toast(errorHumano(e), 'error', 7000); }
    setBusy(key); render();
  }
});

// ---------------------------------------------------------------------------
// DOCUMENTOS
// ---------------------------------------------------------------------------
function tabDocumentos(a) {
  const key = 'doc:' + a.id;
  return `<div class="stack">
    <div class="card card-pad row" style="gap:10px;flex-wrap:wrap">
      <b>📁 Google Drive</b>
      ${!gConScopes() ? '<span class="small muted">Conecta Google para crear la carpeta del expediente y monitorear documentos nuevos.</span><span class="spacer"></span><button class="btn sm google" data-act="g-conectar">Conectar Google</button>'
        : a.drive?.folderId ? `<span class="small muted">Carpeta monitoreada${a.drive.ultimaRevision ? ' · revisada ' + hace(a.drive.ultimaRevision) : ''}. Lo que subas ahí aparece aquí para analizarse.</span><span class="spacer"></span><a class="btn sm" href="${esc(a.drive.link)}" target="_blank" rel="noopener">Abrir carpeta ↗</a><button class="btn sm" data-act="drive-revisar" data-id="${a.id}">⟳ Revisar ahora</button>`
        : '<span class="small muted">Este asunto aún no tiene carpeta.</span><span class="spacer"></span><button class="btn sm primary" data-act="drive-crear" data-id="' + a.id + '">Crear carpeta del expediente</button>'}
    </div>
    ${busy.has(key) ? '' : `<div class="row" style="gap:8px;justify-content:flex-end;margin-bottom:-6px"><button class="btn sm" data-act="subir-doc" data-id="${a.id}">💻 Desde mi computadora</button><button class="btn sm" data-act="doc-drive" data-id="${a.id}">📁 Desde Google Drive</button></div>`}
    <div class="drop" data-act="subir-doc" data-id="${a.id}" id="dropzone">
      ${busy.has(key) ? spin('Analizando "' + busy.get(key) + '": extrayendo fechas, plazos y riesgos y actualizando la memoria…') + elapsed(key) + '<div class="small" id="doc-prog"></div>' : `<b>📄 Sube un acuerdo, notificación, contrato, demanda o prueba</b>PDF, imagen (foto del acuerdo) o texto. La IA lo analiza, agrega eventos y términos y actualiza la memoria del asunto.`}
    </div>
    ${a.documentos.map((d) => `<details class="doc" ${d._nuevo ? 'open' : ''}><summary><div class="file-ico">${esc((d.nombre.split('.').pop() || 'DOC').toUpperCase().slice(0, 4))}</div>
      <div class="li-main"><b>${esc(d.nombre)}</b><span>${esc(d.tipo || '')} · ${fFecha(d.fecha)}${d.origen === 'cliente' ? ' · subido por el cliente' : ''}${d.origen === 'drive' ? ' · desde Google Drive' : ''}</span></div>${d.driveLink ? `<a class="btn sm ghost" href="${esc(d.driveLink)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Drive ↗</a>` : ''}
      ${d.pendiente ? `<button class="btn sm primary" data-act="analizar-pendiente" data-id="${a.id}" data-doc="${d.id}">✦ Analizar</button>` : ''}${eye(d.visibleCliente, 'doc-vis', d.id)}<button class="btn sm ghost" data-act="doc-del" data-id="${d.id}">✕</button></summary>
      <div class="doc-body">${d.pendiente ? `<div class="muted small">${d.origen === 'drive' ? 'Documento nuevo detectado en Google Drive, pendiente de análisis.' : 'Documento recibido del cliente, pendiente de análisis.'}</div>` : `<div class="md">${md(d.analisis)}</div>${d.resumenCliente ? `<div class="ai-box" style="margin-top:12px"><div class="ai-tag">Explicación para el cliente</div><div class="small">${esc(d.resumenCliente)}</div></div>` : ''}`}</div></details>`).join('')}
  </div>`;
}
const findDoc = (id) => { for (const a of db.asuntos) { const d = a.documentos.find((x) => x.id === id); if (d) return [a, d]; } return []; };

export async function leerArchivo(file) {
  const mime = file.type || '';
  if (mime === 'application/pdf' || /\.pdf$/i.test(file.name)) return { kind: 'pdf', mime: 'application/pdf', data: await fileToBase64(file), nombre: file.name };
  if (/^image\/(png|jpe?g|gif|webp)$/.test(mime)) return { kind: 'image', mime, data: await fileToBase64(file), nombre: file.name };
  if (/^text\//.test(mime) || /\.(txt|md|csv|json|html?)$/i.test(file.name)) return { kind: 'text', mime: 'text/plain', data: await fileToText(file), nombre: file.name };
  throw new Error('Formato no soportado. Usa PDF, imagen (JPG/PNG) o texto. Para Word, guárdalo como PDF.');
}

async function procesarDocumento(a, archivo, docExistente = null, docNuevo = null) {
  const key = 'doc:' + a.id;
  setBusy(key, archivo.nombre); render();
  try {
    const r = await analizarDocumento(a, archivo, (t) => { const el = document.getElementById('doc-prog'); if (el) el.textContent = progreso(t); });
    a = getAsunto(a.id);
    const doc = docExistente || docNuevo || { id: uid('dc'), nombre: archivo.nombre, origen: 'abogado', visibleCliente: false };
    Object.assign(doc, { tipo: r.tipoDocumento, fecha: /^\d{4}-\d{2}-\d{2}$/.test(r.fechaDocumento) ? r.fechaDocumento : hoyISO(), analisis: r.analisis, resumenCliente: r.resumenCliente, pendiente: false, _nuevo: true });
    delete doc.archivo;
    if (!docExistente) a.documentos.unshift(doc);
    for (const e of r.eventos) if (/^\d{4}-\d{2}-\d{2}$/.test(e.fecha) && !a.eventos.some((x) => x.fecha === e.fecha && x.titulo === e.titulo)) addEvento(a, { ...e, descripcion: `${e.descripcion} (Fuente: ${archivo.nombre})` });
    let nPlazos = 0;
    for (const p of r.plazos) {
      if (esFechaValida(p.fechaBase) && a.plazos.some((x) => x.fechaNotificacion === p.fechaBase && +x.dias === +p.dias && x.tipoDias === p.tipoDias && (x.sentido || 'despues') === (p.sentido || 'despues'))) continue; // ya registrado
      if (!esFechaValida(p.fechaBase) || !(+p.dias > 0)) { a.riesgos.push(`Término por precisar (${archivo.nombre}): ${p.descripcion}, ${p.dias} ${unidad(p.dias, p.tipoDias, p.sentido)}, ${p.fundamento}`); continue; }
      const c = calcularPlazo({ fechaNotificacion: p.fechaBase, dias: p.dias, tipoDias: p.tipoDias, sentido: p.sentido, calendario: p.calendario, surteSiguiente: p.tipoDias === 'habiles' && p.sentido !== 'antes' });
      addPlazo(a, { descripcion: p.descripcion, fechaNotificacion: p.fechaBase, dias: p.dias, tipoDias: p.tipoDias, sentido: p.sentido, calendario: p.calendario, fundamento: p.fundamento, vence: c.vence, origen: archivo.nombre });
      nPlazos++;
    }
    for (const x of r.riesgos) if (!a.riesgos.includes(x)) a.riesgos.push(x);
    if (r.memoriaNueva?.trim()) a.memoria = `${(a.memoria || '').trim()}\n\n### Actualización ${hoyISO()} · ${archivo.nombre}\n${r.memoriaNueva.trim()}`.trim();
    actividad(`Documento analizado en ${a.folio}: ${archivo.nombre}${nPlazos ? ` (${nPlazos} término(s) nuevo(s))` : ''}`, a.id);
    if (!save()) toast('Almacenamiento del navegador lleno: exporta un respaldo.', 'error');
    toast(`Documento analizado ✓ ${r.eventos.length} evento(s), ${nPlazos} término(s). Memoria actualizada.`, 'ok', 6000);
  } catch (e) { toast(errorHumano(e), 'error', 8000); }
  setBusy(key); render();
  setTimeout(() => { getAsunto(a.id)?.documentos.forEach((d) => delete d._nuevo); }, 100);
}

on({
  'subir-doc': (el) => {
    if (!hasKey()) return toast('Configura tu API key en Ajustes', 'error');
    if (busy.has('doc:' + el.dataset.id)) return;
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.pdf,image/*,.txt,.md';
    inp.onchange = async () => { try { procesarDocumento(getAsunto(el.dataset.id), await leerArchivo(inp.files[0])); } catch (e) { toast(e.message, 'error'); } };
    inp.click();
  },
  'doc-drive': async (el) => {
    if (!hasKey()) return toast('Configura tu API key en Ajustes', 'error');
    if (busy.has('doc:' + el.dataset.id)) return;
    try {
      const lista = await gElegirDeDrive('abogado');
      for (const arch of lista) {
        const doc = { id: uid('dc'), nombre: arch.nombre, origen: 'drive', visibleCliente: false, driveId: arch.driveId, driveLink: arch.driveLink, driveMime: arch.driveMime };
        await procesarDocumento(getAsunto(el.dataset.id), arch, null, doc);
      }
    } catch (e) { toast(gErrorHumano(e), 'error', 8000); }
  },
  'analizar-pendiente': (el, ev) => {
    ev.stopPropagation();
    if (!hasKey()) return toast('Configura tu API key en Ajustes', 'error');
    const a = getAsunto(el.dataset.id); const d = a.documentos.find((x) => x.id === el.dataset.doc);
    if (d.driveId) {
      toast('Descargando de Google Drive…');
      gDescargar({ id: d.driveId, name: d.nombre, mimeType: d.driveMime }).then((arch) => procesarDocumento(a, arch, d)).catch((e) => toast(gErrorHumano(e), 'error', 7000));
      return;
    }
    if (!d.archivo) return toast('El archivo era demasiado grande para guardarse en el navegador; pide al cliente que lo envíe por otro medio.', 'error');
    procesarDocumento(a, { ...d.archivo, nombre: d.nombre }, d);
  },
  'drive-crear': async (el) => { try { await carpetaAsunto(getAsunto(el.dataset.id)); toast('Carpeta creada en Google Drive ✓', 'ok'); render(); } catch (e) { toast(gErrorHumano(e), 'error', 7000); } },
  'drive-revisar': async (el) => { try { const n = await revisarDrive(getAsunto(el.dataset.id)); toast(n ? `${n} documento(s) nuevo(s) desde Drive` : 'Sin documentos nuevos en Drive', 'ok'); render(); } catch (e) { toast(gErrorHumano(e), 'error', 7000); } },
  'doc-vis': (el, ev) => { ev.stopPropagation(); const [, d] = findDoc(el.dataset.id); d.visibleCliente = !d.visibleCliente; save(); render(); },
  'doc-del': (el, ev) => { ev.stopPropagation(); const [a, d] = findDoc(el.dataset.id); if (confirm(`¿Eliminar "${d.nombre}"?`)) { a.documentos = a.documentos.filter((x) => x !== d); save(); render(); } }
});
// Arrastrar y soltar
document.addEventListener('dragover', (e) => { const z = e.target.closest('#dropzone'); if (z) { e.preventDefault(); z.classList.add('over'); } });
document.addEventListener('dragleave', (e) => { const z = e.target.closest('#dropzone'); if (z) z.classList.remove('over'); });
document.addEventListener('drop', async (e) => {
  const z = e.target.closest('#dropzone');
  if (!z) return;
  e.preventDefault(); z.classList.remove('over');
  if (!hasKey()) return toast('Configura tu API key en Ajustes', 'error');
  const f = e.dataTransfer.files[0];
  if (f) { try { procesarDocumento(getAsunto(z.dataset.id), await leerArchivo(f)); } catch (err) { toast(err.message, 'error'); } }
});

// ---------------------------------------------------------------------------
// TÉRMINOS DEL ASUNTO
// ---------------------------------------------------------------------------
function tabPlazos(a) {
  return `<div class="grid g2">
    <div class="card"><div class="card-head"><h3>Términos del asunto</h3><span class="sub">Semáforo por días restantes</span></div>
      <div class="list">${a.plazos.map((p) => `<div class="list-item" style="${p.cumplido ? 'opacity:.55' : ''}">
        <span class="dot ${p.cumplido ? 'gris' : semaforo(p.vence)}"></span>
        <div class="li-main"><b>${esc(p.descripcion)}</b><span>${p.dias} ${unidad(p.dias, p.tipoDias, p.sentido)}${p.calendario && CALENDARIOS[p.calendario] ? ' · ' + esc(CALENDARIOS[p.calendario].nombre.split(' (')[0]) : ''} · ${esc(p.fundamento || '')}${p.fechaNotificacion ? ' · notif. ' + fFecha(p.fechaNotificacion) : ''}</span>
          <div class="row" style="margin-top:6px;gap:6px">${eye(p.visibleCliente, 'pl-vis', p.id)}${p.calendarLink ? `<a class="btn sm" href="${esc(p.calendarLink)}" target="_blank" rel="noopener">✓ En Calendar ↗</a>` : gConScopes() && !p.cumplido ? `<button class="btn sm" data-act="pl-gcal" data-id="${p.id}">📅 Google Calendar</button>` : ''}<button class="btn sm" data-act="pl-ics" data-id="${p.id}">.ics</button><button class="btn sm" data-act="pl-ok" data-id="${p.id}">${p.cumplido ? '↺ Reabrir' : '✓ Cumplido'}</button><button class="btn sm ghost" data-act="pl-del" data-id="${p.id}">✕</button></div></div>
        <div style="text-align:right"><b>${fFecha(p.vence)}</b><div class="tiny muted">${p.cumplido ? 'cumplido' : diasRestantes(p.vence) >= 0 ? `faltan ${diasRestantes(p.vence)} d` : 'vencido'}</div></div></div>`).join('') || '<div class="empty">Sin términos</div>'}</div></div>
    ${calculadoraHTML(a.id)}
  </div>`;
}
const findPl = (id) => { for (const a of db.asuntos) { const p = a.plazos.find((x) => x.id === id); if (p) return [a, p]; } return []; };
on({
  'pl-vis': (el) => { const [, p] = findPl(el.dataset.id); p.visibleCliente = !p.visibleCliente; save(); render(); },
  'pl-ok': (el) => { const [a, p] = findPl(el.dataset.id); p.cumplido = !p.cumplido; if (p.cumplido) actividad(`Término cumplido en ${a.folio}: ${p.descripcion}`, a.id); save(); render(); },
  'pl-del': (el) => { const [a, p] = findPl(el.dataset.id); if (confirm('¿Eliminar este término?')) { a.plazos = a.plazos.filter((x) => x !== p); save(); render(); } },
  'pl-gcal': async (el) => { const [a, p] = findPl(el.dataset.id); el.disabled = true; try { await terminoACalendar(a, p); toast('Vencimiento agregado a Google Calendar con alertas 3 días y 1 día antes ✓', 'ok', 6000); render(); } catch (e) { toast(gErrorHumano(e), 'error', 7000); el.disabled = false; } },
  'pl-ics': (el) => { const [a, p] = findPl(el.dataset.id); descargar(`vence-${a.folio}.ics`, ics({ titulo: `${a.folio} · ${p.descripcion}`, fecha: p.vence, descripcion: `${a.titulo}. ${p.fundamento || ''}` }), 'text/calendar'); }
});

// ---------------------------------------------------------------------------
// REDACCIÓN DE ESCRITOS
// ---------------------------------------------------------------------------
let escritoAbierto = null; let editandoEscrito = false;
function tabRedaccion(a) {
  const key = 'red:' + a.id;
  const abierto = a.escritos.find((e) => e.id === escritoAbierto);
  return `<div class="grid" style="grid-template-columns:minmax(280px,340px) minmax(0,1fr)">
    <div class="stack">
      <form class="card card-pad stack" data-submit="redactar" data-id="${a.id}">
        <h3>✍ Nuevo escrito con IA</h3>
        <div class="field"><label>Tipo de escrito</label><select class="input" name="tipo">${TIPOS_ESCRITO.map((t) => `<option>${t}</option>`).join('')}</select></div>
        <div class="field"><label>Instrucciones (opcional)</label><textarea class="input" name="instrucciones" placeholder="Ej.: Ampliar la demanda contra el oficio DIV/2026/7781; argumentar falta de competencia del firmante."></textarea></div>
        ${adjuntosHTML('redaccion:' + a.id, { texto: 'Adjunta el acuerdo, la promoción contraria o tus anexos' })}
        <button class="btn primary" ${busy.has(key) ? 'disabled' : ''}>${busy.has(key) ? '<span class="spin"></span> Redactando…' : '✦ Redactar con la memoria del asunto'}</button>
        <div class="tiny muted">Usa hechos, fechas, documentos y la jurisprudencia ya investigada en el expediente. Los datos faltantes quedan marcados para completarse.</div>
      </form>
      <div class="card"><div class="card-head"><h3>Escritos del asunto</h3></div><div class="list">${a.escritos.map((e) => `<div class="list-item click" data-act="abrir-escrito" data-id="${e.id}" style="${e.id === escritoAbierto ? 'background:var(--accent-soft)' : ''}"><div class="file-ico">✍</div><div class="li-main"><b>${esc(e.titulo)}</b><span>${fFecha(e.fecha)} · ${esc(e.estado)}</span></div></div>`).join('') || '<div class="empty">Sin escritos</div>'}</div></div>
    </div>
    <div>${busy.has(key)
      ? `<div class="doc-paper"><div class="ai-tag">Redactando: ${esc(busy.get(key))} ${elapsed(key)}</div><div class="md typing" id="red-stream" data-key="${key}">${spin('Leyendo el expediente…')}</div></div>`
      : abierto ? `<div class="row no-print" style="margin-bottom:12px"><h3>${esc(abierto.titulo)}</h3><span class="spacer"></span>
          <select class="input" style="width:auto" data-change="escrito-estado" data-id="${abierto.id}">${['Borrador', 'En revisión', 'Firmado', 'Presentado'].map((s) => `<option ${s === abierto.estado ? 'selected' : ''}>${s}</option>`).join('')}</select>
          <button class="btn sm" data-act="escrito-editar">${editandoEscrito ? 'Ver' : '✎ Editar'}</button>${abierto.docLink ? `<a class="btn sm" href="${esc(abierto.docLink)}" target="_blank" rel="noopener">Abrir en Docs ↗</a>` : gConScopes() ? `<button class="btn sm" data-act="escrito-gdocs" data-id="${abierto.id}">📄 Google Docs</button>` : ''}<button class="btn sm" data-act="escrito-word" data-id="${abierto.id}">⬇ Word</button><button class="btn sm" data-act="escrito-copiar" data-id="${abierto.id}">⧉ Copiar</button><button class="btn sm" onclick="window.print()">🖨 PDF</button><button class="btn sm ghost danger" data-act="escrito-del" data-id="${abierto.id}">✕</button></div>
        ${editandoEscrito ? `<textarea class="input" id="escrito-txt" style="min-height:600px;font-family:ui-monospace,monospace;font-size:12.5px">${esc(abierto.contenido)}</textarea><div class="row" style="margin-top:10px"><span class="spacer"></span><button class="btn primary" data-act="escrito-guardar" data-id="${abierto.id}">Guardar cambios</button></div>` : `<div class="doc-paper md">${md(abierto.contenido)}</div>`}`
      : '<div class="card empty" style="padding:80px 20px">Elige un escrito o redacta uno nuevo.<br><span class="small">La IA redacta con la memoria completa del expediente.</span></div>'}
    </div></div>`;
}
const findEs = (id) => { for (const a of db.asuntos) { const e = a.escritos.find((x) => x.id === id); if (e) return [a, e]; } return []; };
on({
  redactar: async (f) => {
    if (!hasKey()) return toast('Configura tu API key en Ajustes', 'error');
    let a = getAsunto(f.dataset.id); const { tipo, instrucciones } = formData(f); const key = 'red:' + a.id;
    setBusy(key, tipo); render();
    try {
      const adj = adjuntos('redaccion:' + a.id);
      const texto = await redactar(a, tipo, instrucciones, (t) => { const el = document.getElementById('red-stream'); if (el && el.dataset.key === key) el.innerHTML = md(t); }, adj);
      a = getAsunto(a.id);
      const e = { id: uid('es'), tipo, titulo: `${tipo}${instrucciones ? ' – ' + instrucciones.slice(0, 50) : ''}`, fecha: hoyISO(), estado: 'Borrador', contenido: texto, anexos: adj.map((x) => x.nombre) };
      limpiarAdjuntos('redaccion:' + a.id);
      a.escritos.unshift(e); escritoAbierto = e.id; editandoEscrito = false;
      actividad(`Escrito redactado en ${a.folio}: ${tipo}`, a.id); save();
      toast('Escrito listo para revisión ✓', 'ok');
    } catch (e) { toast(errorHumano(e), 'error', 8000); }
    setBusy(key); render();
  },
  'abrir-escrito': (el) => { escritoAbierto = el.dataset.id; editandoEscrito = false; render(); },
  'escrito-editar': () => { editandoEscrito = !editandoEscrito; render(); },
  'escrito-guardar': (el) => { const [, e] = findEs(el.dataset.id); e.contenido = document.getElementById('escrito-txt').value; editandoEscrito = false; save(); toast('Escrito guardado', 'ok'); render(); },
  'escrito-estado': (el) => { const [a, e] = findEs(el.dataset.id); e.estado = el.value; actividad(`${a.folio}: "${e.titulo}" → ${e.estado}`, a.id); save(); render(); },
  'escrito-gdocs': async (el) => { const [a, e] = findEs(el.dataset.id); el.disabled = true; el.innerHTML = '<span class="spin"></span>'; try { const f = await escritoADocs(a, e); toast('Escrito guardado en Google Docs ✓', 'ok'); window.open(f.webViewLink, '_blank', 'noopener'); render(); } catch (err) { toast(gErrorHumano(err), 'error', 7000); render(); } },
  'escrito-word': (el) => { const [, e] = findEs(el.dataset.id); exportarWord(e.titulo, e.contenido); },
  'escrito-copiar': async (el) => { const [, e] = findEs(el.dataset.id); await navigator.clipboard.writeText(e.contenido); toast('Copiado al portapapeles', 'ok'); },
  'escrito-del': (el) => { const [a, e] = findEs(el.dataset.id); if (confirm('¿Eliminar este escrito?')) { a.escritos = a.escritos.filter((x) => x !== e); escritoAbierto = null; save(); render(); } }
});

// ---------------------------------------------------------------------------
// JURISPRUDENCIA DEL ASUNTO
// ---------------------------------------------------------------------------
function tabInvestigacion(a) {
  const key = 'inv:' + a.id;
  return `<div class="stack">
    <div class="card card-pad"><div class="row">
      <div style="flex:1;min-width:240px"><h3>⚖ Investigación jurisprudencial del asunto</h3>
        <div class="muted small">Búsqueda en vivo en el SJF, la SCJN, la Cámara de Diputados y el DOF, enfocada en los temas del expediente.</div></div>
      <label class="check"><input type="checkbox" data-change="monitoreo" data-id="${a.id}" ${a.monitoreo ? 'checked' : ''}> Monitoreo automático semanal</label>
      <span class="tiny muted">${a.ultimaInvestigacion ? 'Última: ' + hace(a.ultimaInvestigacion) : 'Sin investigaciones'}</span>
    </div>
    <form class="row" style="margin-top:14px" data-submit="inv-asunto" data-id="${a.id}">
      <input class="input" name="consulta" style="flex:1" placeholder="Pregunta específica, o deja vacío para investigar todos los temas del asunto">
      <button class="btn primary" ${busy.has(key) ? 'disabled' : ''}>${busy.has(key) ? '<span class="spin"></span> Investigando…' : '⚖ Investigar'}</button>
    </form>
    <div class="row" style="gap:6px;margin-top:10px">${a.temas.map((t) => `<button class="suggest" data-act="inv-tema" data-id="${a.id}" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>
    ${busy.has(key) ? `<div class="ai-box"><div class="ai-tag">Investigando: ${esc(busy.get(key))}</div>${spin('Buscando y leyendo fuentes oficiales…')}${elapsed(key)}<div class="md" id="inv-stream" data-key="${key}"></div></div>` : ''}
    <div>${a.investigaciones.map((i, n) => investigacionHTML({ ...i, _open: n === 0 })).join('') || '<div class="card empty">Aún no hay investigaciones para este asunto.</div>'}</div>
  </div>`;
}
on({
  monitoreo: (el) => { const a = getAsunto(el.dataset.id); a.monitoreo = el.checked; save(); toast(a.monitoreo ? 'Monitoreo semanal activado: se actualizará al entrar al sistema.' : 'Monitoreo desactivado'); render(); },
  'inv-asunto': (f) => {
    if (!hasKey()) return toast('Configura tu API key en Ajustes', 'error');
    const a = getAsunto(f.dataset.id); const { consulta } = formData(f);
    lanzarInvestigacion(a, consulta.trim() || `Marco legal y jurisprudencia aplicable a: ${a.temas.join('; ') || a.titulo}`);
  },
  'inv-tema': (el) => { if (!hasKey()) return toast('Configura tu API key en Ajustes', 'error'); lanzarInvestigacion(getAsunto(el.dataset.id), el.dataset.t); }
});

// ---------------------------------------------------------------------------
// ASISTENTE IA CON MEMORIA DEL ASUNTO
// ---------------------------------------------------------------------------
let chatWeb = false;
function tabAsistente(a) {
  const key = 'chat:' + a.id;
  const sugerencias = ['¿Qué sigue en este asunto y qué debo hacer esta semana?', '¿Qué debilidades tiene nuestra posición?', 'Prepara la lista de pruebas que debemos ofrecer', 'Resume el asunto en 5 líneas para el socio', 'Redacta un mensaje para el cliente explicando el estado actual'];
  return `<div class="card chat">
    <div class="card-head"><div><h3>Asistente del expediente ${esc(a.folio)}</h3><span class="sub">Conoce la memoria, los documentos, los plazos y la investigación del asunto.</span></div>
      <div class="row"><label class="check small"><input type="checkbox" data-change="chat-web" ${chatWeb ? 'checked' : ''}> Buscar en la web</label><button class="btn sm ghost" data-act="chat-clear" data-id="${a.id}">Limpiar</button></div></div>
    <div class="chat-log" id="chat-log">
      ${a.chat.map((m) => `<div class="msg ${m.role}"><div class="who">${m.role === 'user' ? 'Tú' : 'DENVER'}</div>${m.role === 'user' ? esc(m.content) : `<div class="md">${md(m.content)}</div>`}</div>`).join('')}
      ${busy.has(key) ? `<div class="msg assistant"><div class="who">DENVER</div><div class="md typing" id="chat-stream" data-key="${key}">${spin('Pensando…')}</div></div>` : ''}
      ${!a.chat.length && !busy.has(key) ? '<div class="empty">Pregunta lo que quieras sobre este asunto.</div>' : ''}
    </div>
    ${!a.chat.length ? `<div class="suggests">${sugerencias.map((s) => `<button class="suggest" data-act="chat-sug" data-id="${a.id}" data-t="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
    <div class="chat-input"><textarea class="input" id="chat-in" data-enter="chat-send" data-id="${a.id}" placeholder="Escribe tu pregunta… (Enter para enviar)"></textarea><button class="btn primary" data-act="chat-send" data-id="${a.id}" ${busy.has(key) ? 'disabled' : ''}>Enviar</button></div>
  </div>`;
}
async function enviarChat(id, texto) {
  if (!hasKey()) return toast('Configura tu API key en Ajustes', 'error');
  let a = getAsunto(id); const key = 'chat:' + id;
  if (!texto.trim() || busy.has(key)) return;
  a.chat.push({ role: 'user', content: texto.trim() }); save();
  setBusy(key, 1); render();
  try {
    const r = await chatAsunto(a, a.chat, (t) => { const el = document.getElementById('chat-stream'); if (el && el.dataset.key === key) { el.innerHTML = md(t); scrollChat(); } }, chatWeb);
    a = getAsunto(id); a.chat.push({ role: 'assistant', content: r }); save();
  } catch (e) { a.chat.pop(); toast(errorHumano(e), 'error', 8000); }
  setBusy(key); render(); scrollChat();
}
const scrollChat = () => { const l = document.getElementById('chat-log'); if (l) l.scrollTop = l.scrollHeight; };
window.addEventListener('rendered', (e) => { if (e.detail.params?.[1] === 'asistente') scrollChat(); });
on({
  'chat-send': (el) => { const t = document.getElementById('chat-in'); enviarChat(el.dataset.id, t.value); },
  'chat-sug': (el) => enviarChat(el.dataset.id, el.dataset.t),
  'chat-web': (el) => { chatWeb = el.checked; },
  'chat-clear': (el) => { const a = getAsunto(el.dataset.id); a.chat = []; save(); render(); }
});

// ---------------------------------------------------------------------------
// PORTAL DEL CLIENTE (gestión desde el despacho)
// ---------------------------------------------------------------------------
function tabCliente(a) {
  a.mensajes.forEach((m) => { if (m.de === 'cliente') m.leido = true; }); save();
  const vis = (arr) => arr.filter((x) => x.visibleCliente).length;
  return `<div class="grid g-main">
    <div class="stack">
      <div class="card"><div class="card-head"><h3>💬 Mensajes con el cliente</h3><span class="sub">${esc(a.cliente.contacto || a.cliente.nombre)}</span></div>
        <div class="chat-log" style="max-height:420px">${a.mensajes.map((m) => `<div class="msg ${m.de === 'abogado' ? 'user' : 'assistant'}"><div class="who">${m.de === 'abogado' ? 'Despacho' : 'Cliente'} · ${fHora(m.fecha)}</div>${esc(m.texto)}</div>`).join('') || '<div class="empty">Sin mensajes</div>'}</div>
        <form class="chat-input" data-submit="msg-abogado" data-id="${a.id}"><textarea class="input" name="texto" placeholder="Responder al cliente…"></textarea><button class="btn primary">Enviar</button></form></div>
      <div class="card"><div class="card-head"><h3>📎 Documentos solicitados al cliente</h3></div>
        <div class="list">${a.checklist.map((c) => `<div class="list-item"><label class="check" style="flex:1"><input type="checkbox" data-change="ck-toggle" data-id="${a.id}" data-ck="${c.id}" ${c.hecho ? 'checked' : ''}> <span style="${c.hecho ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(c.item)}</span></label><button class="btn sm ghost" data-act="ck-del" data-id="${a.id}" data-ck="${c.id}">✕</button></div>`).join('')}</div>
        <form class="row" style="padding:12px 20px" data-submit="ck-add" data-id="${a.id}"><input class="input" name="item" style="flex:1" placeholder="Agregar documento a solicitar"><button class="btn">Agregar</button></form></div>
    </div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>🎥 Reuniones con el cliente</h3></div>
        ${(a.solicitudesReunion || []).filter((x) => x.estado === 'pendiente').map((x) => `<div class="banner warn" style="margin:0 16px 10px">📨 El cliente pidió reunión: ${esc(x.motivo)}${x.fecha_preferida ? ` (${esc(x.fecha_preferida)} ${esc(x.hora_preferida || '')})` : ''}</div>`).join('')}
        <div class="list">${(a.reuniones || []).slice().reverse().map((r) => `<div class="list-item"><div class="li-main"><b>${fFecha(r.fecha)} · ${r.hora} h</b><span>${esc(r.titulo)}</span></div>${platBadge(r.plataforma)} ${ligaReunion(r)}</div>`).join('') || '<div class="empty">Sin reuniones</div>'}</div>
        <details style="padding:0 20px 16px"><summary class="btn sm" style="margin-top:8px">＋ Agendar reunión</summary><div style="margin-top:12px">${formReunionHTML(a.folio)}</div></details></div>
      <div class="card card-pad"><h3 style="margin-bottom:12px">🔐 Acceso del cliente</h3>
        <div class="field"><label>Folio</label><div class="input mono">${esc(a.folio)}</div></div>
        <div class="field" style="margin-top:10px"><label>Correo de Google del cliente</label><form class="row" data-submit="cliente-email" data-id="${a.id}"><input class="input" name="email" type="email" style="flex:1" placeholder="cliente@gmail.com" value="${esc(a.cliente.email || '')}"><button class="btn sm">Guardar</button></form><span class="tiny muted">Con este correo el cliente entra con "Continuar con Google" y recibe las invitaciones de Calendar.</span></div>
        <div class="field" style="margin-top:10px"><label>Código de acceso</label><div class="row"><div class="input mono" style="flex:1;font-size:18px;letter-spacing:.3em">${esc(a.cliente.codigo)}</div><button class="btn sm" data-act="regen-codigo" data-id="${a.id}">↻ Nuevo</button></div></div>
        <div class="tiny muted" style="margin-top:8px">Dos accesos separados: el abogado entra con su cuenta; el cliente, con Google o con folio y código, y solo ve su asunto.</div>
        <div class="row" style="margin-top:12px"><a class="btn primary" href="#/asunto/${a.id}/vista-cliente">👁 Ver como cliente</a><button class="btn" data-act="copiar-acceso" data-id="${a.id}">⧉ Copiar invitación</button></div></div>
      <div class="card card-pad"><h3 style="margin-bottom:10px">Qué ve el cliente</h3>
        <div class="list small">
          <div class="row" style="padding:5px 0"><span>Eventos de la línea de tiempo</span><span class="spacer"></span><b>${vis(a.eventos)} / ${a.eventos.length}</b></div>
          <div class="row" style="padding:5px 0"><span>Documentos</span><span class="spacer"></span><b>${vis(a.documentos)} / ${a.documentos.length}</b></div>
          <div class="row" style="padding:5px 0"><span>Fechas y términos</span><span class="spacer"></span><b>${vis(a.plazos)} / ${a.plazos.length}</b></div>
          <div class="row" style="padding:5px 0"><span>Memoria, estrategia, escritos e investigación</span><span class="spacer"></span><b style="color:var(--bad)">Nunca</b></div>
        </div>
        <div class="tiny muted" style="margin-top:8px">Controla la visibilidad con 👁 / 🔒 en cada evento, documento y término. La IA del portal del cliente solo recibe lo visible.</div></div>
    </div>
  </div>`;
}
on({
  'msg-abogado': (f) => { const a = getAsunto(f.dataset.id); const { texto } = formData(f); if (!texto.trim()) return; a.mensajes.push({ id: uid('ms'), de: 'abogado', texto: texto.trim(), fecha: ahoraISO(), leido: true }); save(); render(); },
  'ck-toggle': (el) => { const a = getAsunto(el.dataset.id); const c = a.checklist.find((x) => x.id === el.dataset.ck); c.hecho = el.checked; save(); render(); },
  'ck-del': (el) => { const a = getAsunto(el.dataset.id); a.checklist = a.checklist.filter((x) => x.id !== el.dataset.ck); save(); render(); },
  'ck-add': (f) => { const a = getAsunto(f.dataset.id); const { item } = formData(f); if (!item.trim()) return; a.checklist.push({ id: uid('ck'), item: item.trim(), hecho: false }); save(); render(); },
  'cliente-email': (f) => { const a = getAsunto(f.dataset.id); const { email } = formData(f); a.cliente.email = email.trim(); save(); toast('Correo del cliente guardado', 'ok'); render(); },
  'regen-codigo': (el) => { const a = getAsunto(el.dataset.id); if (!confirm('Se generará un nuevo código y el anterior dejará de funcionar. ¿Continuar?')) return; a.cliente.codigo = codigoAcceso(); save(); toast('Nuevo código generado', 'ok'); render(); },
  'copiar-acceso': async (el) => {
    const a = getAsunto(el.dataset.id);
    const url = location.href.split('#')[0];
    await navigator.clipboard.writeText(`Hola ${a.cliente.contacto || a.cliente.nombre}:\n\nPuede consultar el avance de su asunto en ${url}\nElija "Soy cliente" y entre con su cuenta de Google${a.cliente.email ? ` (${a.cliente.email})` : ''}, o ingrese:\nFolio: ${a.folio}\nCódigo: ${a.cliente.codigo}\n\nSaludos,\n${db.despacho.nombre}`);
    toast('Invitación copiada al portapapeles', 'ok');
  }
});
