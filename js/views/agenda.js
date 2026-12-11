// Agenda y reuniones: Google Calendar + Meet, Zoom o presencial.
import { db, hoyISO } from '../store.js';
import { esc, on, toast, formData, fFecha } from '../ui.js';
import { getSettings } from '../ai.js';
import { gConScopes, gListarEventos, gErrorHumano } from '../google.js';
import { agendarReunion, reunionesProximas, PLATAFORMAS } from '../agenda.js';
import { abrirSwift } from '../swift.js';
import { render } from '../main.js';

let eventosG = null; // null = sin cargar, [] = cargado, string = error
let cargando = false;

async function cargarGoogle() {
  if (cargando || !gConScopes()) return;
  cargando = true;
  try { eventosG = await gListarEventos(21); } catch (e) { eventosG = gErrorHumano(e); }
  cargando = false;
  if (location.hash.startsWith('#/agenda')) render();
}

export const platBadge = (p) => `<span class="plat ${p}">${PLATAFORMAS[p] || p}</span>`;
export const ligaReunion = (r) => (r.link ? `<a class="meet-link" href="${esc(r.link)}" target="_blank" rel="noopener">${r.plataforma === 'zoom' ? '🎥 Unirse por Zoom' : '🎥 Unirse a Meet'}</a>` : '');

export function formReunionHTML(folio = '') {
  const zoom = !!getSettings().zoomUrl;
  const manana = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  return `<form class="stack" data-submit="agendar">
    <div class="field"><label>Asunto</label><select class="input" name="folio"><option value="">— Reunión general —</option>${db.asuntos.map((a) => `<option value="${a.folio}" ${a.folio === folio ? 'selected' : ''}>${a.folio} · ${esc(a.cliente.nombre)}</option>`).join('')}</select></div>
    <div class="field"><label>Título (opcional)</label><input class="input" name="titulo" placeholder="Revisión de estrategia"></div>
    <div class="grid g3" style="gap:10px">
      <div class="field"><label>Fecha</label><input class="input" type="date" name="fecha" value="${manana}" required></div>
      <div class="field"><label>Hora</label><input class="input" type="time" name="hora" value="10:00" required></div>
      <div class="field"><label>Duración</label><select class="input" name="duracion"><option value="30">30 min</option><option value="45">45 min</option><option value="60" selected>1 h</option><option value="90">1 h 30</option></select></div>
    </div>
    <div class="field"><label>Plataforma</label><select class="input" name="plataforma">
      <option value="meet">Google Meet (liga automática)</option>
      <option value="zoom" ${zoom ? '' : 'disabled'}>Zoom${zoom ? '' : ' (configura tu enlace en Ajustes)'}</option>
      <option value="presencial">Presencial</option></select></div>
    <label class="check"><input type="checkbox" name="invitarCliente" checked> Enviar invitación por correo al cliente</label>
    <div class="field"><label>Notas</label><textarea class="input" name="notas" rows="2" placeholder="Temas a tratar"></textarea></div>
    <button class="btn primary">📅 Agendar ${gConScopes() ? 'en Google Calendar' : ''}</button>
    ${gConScopes() ? '' : '<div class="tiny muted">Sin Google conectado solo puedes registrar reuniones por Zoom o presenciales. Conecta Google para crear ligas de Meet.</div>'}
  </form>`;
}

export function renderAgenda() {
  if (gConScopes() && eventosG === null) queueMicrotask(cargarGoogle);
  const locales = reunionesProximas();
  const solicitudes = [];
  for (const a of db.asuntos) for (const s of a.solicitudesReunion || []) if (s.estado === 'pendiente') solicitudes.push({ a, s });
  return `<div class="page-head"><div><h1>Agenda y reuniones</h1><p>Citas con clientes en Google Calendar, con liga de Meet automática o tu sala de Zoom.</p></div>
    <div class="row"><button class="btn" data-act="swift-abrir" data-t="¿Qué reuniones tengo próximas?">👽 Preguntar a Swift</button>${gConScopes() ? '<button class="btn" data-act="agenda-refrescar">⟳ Actualizar</button>' : '<button class="btn google" data-act="g-conectar">Conectar Google</button>'}</div></div>
  ${solicitudes.length ? `<div class="card" style="margin-bottom:16px;border-color:#fed7aa"><div class="card-head"><h3>📨 Solicitudes de reunión de clientes</h3><span class="sub">${solicitudes.length} pendiente(s)</span></div><div class="list">
    ${solicitudes.map(({ a, s }) => `<div class="list-item"><div class="file-ico">📅</div><div class="li-main"><b>${esc(a.cliente.nombre)} · ${a.folio}</b><span>${esc(s.motivo)}${s.fecha_preferida ? ` · prefiere ${esc(s.fecha_preferida)} ${esc(s.hora_preferida || '')}` : ''} · ${PLATAFORMAS[s.plataforma] || ''}</span></div>
      <button class="btn sm primary" data-act="swift-abrir" data-t="${esc(`Agenda la reunión que pidió el cliente de ${a.folio} (${s.motivo}${s.fecha_preferida ? `, prefiere ${s.fecha_preferida} ${s.hora_preferida || ''}` : ''}) por ${PLATAFORMAS[s.plataforma] || 'Meet'}`)}">Agendar con Swift</button></div>`).join('')}
  </div></div>` : ''}
  <div class="grid g2">
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Google Calendar · próximas 3 semanas</h3></div>
        ${!gConScopes() ? '<div class="empty">Conecta tu cuenta de Google para ver tu calendario aquí.</div>'
          : eventosG === null || cargando ? '<div class="empty"><span class="spin"></span> Cargando calendario…</div>'
          : typeof eventosG === 'string' ? `<div class="banner warn">${esc(eventosG)}</div>`
          : `<div class="list">${eventosG.map((e) => `<div class="list-item"><div class="file-ico">${e.link ? '🎥' : '📅'}</div><div class="li-main"><b>${esc(e.titulo)}</b><span>${e.todoElDia ? fFecha(e.inicio) + ' · todo el día' : new Date(e.inicio).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${e.invitados.length ? ' · ' + e.invitados.length + ' invitado(s)' : ''}</span></div>${e.link ? `<a class="btn sm" href="${esc(e.link)}" target="_blank" rel="noopener">Unirse</a>` : ''}<a class="btn sm ghost" href="${esc(e.htmlLink)}" target="_blank" rel="noopener">↗</a></div>`).join('') || '<div class="empty">Sin eventos próximos</div>'}</div>`}
      </div>
      <div class="card"><div class="card-head"><h3>Reuniones registradas en DENVER</h3></div><div class="list">
        ${locales.map((r) => `<div class="list-item"><div class="file-ico">🤝</div><div class="li-main"><b>${esc(r.titulo)}</b><span>${fFecha(r.fecha)} · ${r.hora} h · ${r.duracion} min ${r.asunto ? '· ' + r.asunto.folio : ''}</span></div>${platBadge(r.plataforma)} ${ligaReunion(r)}</div>`).join('') || '<div class="empty">Sin reuniones próximas</div>'}
      </div></div>
    </div>
    <div class="card"><div class="card-head"><h3>Nueva reunión</h3></div>${formReunionHTML()}</div>
  </div>`;
}

on({
  agendar: async (f) => {
    const d = formData(f);
    const btn = f.querySelector('button.primary');
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Agendando…';
    try {
      const r = await agendarReunion({ folio: d.folio, titulo: d.titulo, fecha: d.fecha, hora: d.hora, duracion: +d.duracion, plataforma: d.plataforma, invitarCliente: !!f.querySelector('[name=invitarCliente]')?.checked, notas: d.notas });
      toast(`Reunión agendada ${r.enGoogleCalendar ? 'en Google Calendar ' : ''}✓${r.link ? ' · liga lista' : ''}`, 'ok', 6000);
      eventosG = null;
      render();
    } catch (e) { toast(gErrorHumano(e), 'error', 7000); btn.disabled = false; btn.textContent = '📅 Agendar'; }
  },
  'agenda-refrescar': () => { eventosG = null; render(); }
});
export { abrirSwift, hoyISO };
