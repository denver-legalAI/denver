// Expedientes: tablero gráfico de todos los asuntos, con línea de tiempo en vivo.
import { db, ETAPAS, MATERIAS, getAsunto, getAbogado, hoyISO } from '../store.js';
import { esc, fFecha, on } from '../ui.js';
import { diasRestantes, semaforo } from '../plazos.js';
import { donut, barras, gantt, filaAsunto, lineaAsunto, progresoEtapa, enVivo, COLOR_ETAPA, PALETA } from '../charts.js';
import { render } from '../main.js';

let filtro = { materia: '', abogado: '', q: '' };
let seleccionado = null;

function proximo(a) { return a.plazos.filter((p) => !p.cumplido && p.vence >= hoyISO()).sort((x, y) => x.vence.localeCompare(y.vence))[0]; }

export function renderExpedientes() {
  const todos = db.asuntos.filter((a) => !a.archivado);
  const lista = todos.filter((a) => (!filtro.materia || a.materia === filtro.materia) && (!filtro.abogado || a.abogadoId === filtro.abogado)
    && (!filtro.q || `${a.folio} ${a.titulo} ${a.cliente.nombre} ${a.expediente} ${a.juzgado}`.toLowerCase().includes(filtro.q.toLowerCase())));
  if (seleccionado && !getAsunto(seleccionado)) seleccionado = null;
  const sel = getAsunto(seleccionado) || lista[0];
  const pend = lista.flatMap((a) => a.plazos.filter((p) => !p.cumplido && diasRestantes(p.vence) >= 0));
  const materias = MATERIAS.map((m) => ({ etiqueta: m, valor: lista.filter((a) => a.materia === m).length })).filter((d) => d.valor);
  return `<div class="page-head"><div><h1>Expedientes</h1><p>Vista gráfica de todos los expedientes: etapa, carga y línea de tiempo. Se actualiza sola con cada cambio.</p></div>${enVivo()}</div>
  <div class="grid g4" style="margin-bottom:16px">
    <div class="card kpi"><div class="label">Expedientes activos</div><div class="value">${lista.length}</div><div class="foot">${lista.filter((a) => a.prioridad === 'alta').length} de prioridad alta</div></div>
    <div class="card kpi red"><div class="label">Términos en ≤ 5 días</div><div class="value">${pend.filter((p) => diasRestantes(p.vence) <= 5).length}</div><div class="foot">${pend.filter((p) => diasRestantes(p.vence) <= 15).length} en 15 días</div></div>
    <div class="card kpi amber"><div class="label">Documentos en expediente</div><div class="value">${lista.reduce((s, a) => s + a.documentos.length, 0)}</div><div class="foot">${lista.reduce((s, a) => s + a.documentos.filter((d) => d.pendiente).length, 0)} pendientes de análisis</div></div>
    <div class="card kpi green"><div class="label">Escritos elaborados</div><div class="value">${lista.reduce((s, a) => s + a.escritos.length, 0)}</div><div class="foot">${lista.reduce((s, a) => s + a.escritos.filter((e) => e.estado === 'Presentado').length, 0)} presentados</div></div>
  </div>
  <div class="grid g3" style="margin-bottom:16px">
    <div class="card card-pad"><h3 class="ch-title">Por etapa procesal</h3>${donut(ETAPAS.map((e, i) => ({ etiqueta: e, valor: lista.filter((a) => a.etapa === e).length, color: COLOR_ETAPA[i] })), { sub: 'expedientes' })}</div>
    <div class="card card-pad"><h3 class="ch-title">Por materia</h3>${barras(materias)}</div>
    <div class="card card-pad"><h3 class="ch-title">Carga por abogado</h3>${barras(db.abogados.map((ab, i) => ({ etiqueta: ab.nombre.replace(/^Lic\.\s*/, ''), valor: lista.filter((a) => a.abogadoId === ab.id).length, color: PALETA[i * 2 % PALETA.length] })))}</div>
  </div>
  <div class="card" style="margin-bottom:16px"><div class="card-head"><div><h3>Línea de tiempo de los expedientes</h3><span class="sub">Eventos, reuniones y vencimientos de cada asunto respecto a hoy</span></div>
    <div class="row" style="gap:8px;flex-wrap:wrap;flex-direction:row"><input class="input sm" style="width:180px" placeholder="Buscar…" value="${esc(filtro.q)}" data-change="exp-q">
      <select class="input sm" style="width:auto" data-change="exp-materia"><option value="">Todas las materias</option>${MATERIAS.map((m) => `<option ${m === filtro.materia ? 'selected' : ''}>${m}</option>`).join('')}</select>
      <select class="input sm" style="width:auto" data-change="exp-abogado"><option value="">Todos los abogados</option>${db.abogados.map((ab) => `<option value="${ab.id}" ${ab.id === filtro.abogado ? 'selected' : ''}>${esc(ab.nombre)}</option>`).join('')}</select></div></div>
    <div class="card-pad">${lista.length ? gantt(lista.map((a) => filaAsunto(a))) : '<div class="empty">Sin expedientes con ese filtro</div>'}</div></div>
  <div class="stack">
    <div class="card"><div class="card-head"><h3>Expedientes</h3><span class="sub">${lista.length} resultado(s)</span></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Folio</th><th>Cliente / asunto</th><th>Órgano y expediente</th><th>Etapa</th><th>Próximo término</th><th></th></tr></thead><tbody>
      ${lista.map((a) => { const p = proximo(a); return `<tr class="click ${sel && sel.id === a.id ? 'sel' : ''}" data-act="exp-sel" data-id="${a.id}">
        <td class="mono">${esc(a.folio)}</td><td><b>${esc(a.cliente.nombre)}</b><div class="tiny muted">${esc(a.titulo)}</div></td>
        <td class="small">${esc(a.juzgado || '—')}<div class="tiny muted">${esc(a.expediente || 'sin número')}</div></td>
        <td style="min-width:120px">${progresoEtapa(a.etapa, { mini: true })}<div class="tiny muted">${esc(a.etapa)}</div></td>
        <td class="small">${p ? `<span class="dot ${semaforo(p.vence)}"></span> ${fFecha(p.vence)}<div class="tiny muted">faltan ${diasRestantes(p.vence)} d</div>` : '<span class="muted">—</span>'}</td>
        <td><a class="btn sm" href="#/asunto/${a.id}" onclick="event.stopPropagation()">Abrir</a></td></tr>`; }).join('')}
      </tbody></table></div></div>
    <div class="card">${sel ? `<div class="card-head"><div><h3>${esc(sel.folio)} · ${esc(sel.cliente.nombre)}</h3><span class="sub">${esc(sel.materia)} · ${esc(getAbogado(sel.abogadoId).nombre)}</span></div><a class="btn sm primary" href="#/asunto/${sel.id}">Abrir expediente</a></div>
      <div class="card-pad">${progresoEtapa(sel.etapa)}
        <div class="grid g3 mini-stats" style="max-width:520px"><div><b>${sel.eventos.length}</b><span>eventos</span></div><div><b>${sel.documentos.length}</b><span>documentos</span></div><div><b>${sel.plazos.filter((p) => !p.cumplido).length}</b><span>términos vivos</span></div></div>
        ${lineaAsunto(sel, { ancho: 1100 })}
        ${sel.drive?.link ? `<a class="btn sm" href="${esc(sel.drive.link)}" target="_blank" rel="noopener">📁 Carpeta en Drive</a>` : ''}</div>` : '<div class="empty">Selecciona un expediente</div>'}</div>
  </div>`;
}

on({
  'exp-sel': (el) => { seleccionado = el.dataset.id; render(); },
  'exp-materia': (el) => { filtro.materia = el.value; render(); },
  'exp-abogado': (el) => { filtro.abogado = el.value; render(); },
  'exp-q': (el) => { filtro.q = el.value; render(); }
});
