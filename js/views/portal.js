// Portal del cliente: solo muestra lo marcado como visible por el despacho.
import { db, save, ETAPAS, getAsunto, getAbogado, actividad, uid, hoyISO, ahoraISO } from '../store.js';
import { esc, md, fFecha, fHora, on, toast, formData, spin, busy, setBusy, iniciales } from '../ui.js';
import { hasKey, chatCliente, errorHumano } from '../ai.js';
import { diasRestantes } from '../plazos.js';
import { render, session } from '../main.js';
import { esCuentaUsuario } from '../nube.js';
import { adjuntosHTML, adjuntos, limpiarAdjuntos, enviarAlDespacho } from '../adjuntos.js';
import { logoSVG } from '../brand.js';
import { alienSVG } from '../swift-avatar.js';
import { platBadge, ligaReunion } from './agenda.js';
import { PLATAFORMAS } from '../agenda.js';
import { portalCotizacionesHTML } from './cotizaciones.js';


export function renderPortal(id, preview = false) {
  const a = getAsunto(id);
  if (!a) return '<div class="empty">Asunto no disponible</div>';
  const ab = getAbogado(a.abogadoId);
  const idx = ETAPAS.indexOf(a.etapa);
  const eventos = a.eventos.filter((e) => e.visibleCliente);
  const docs = a.documentos.filter((d) => d.visibleCliente);
  const fechas = a.plazos.filter((p) => p.visibleCliente && !p.cumplido);
  const futuros = [...eventos.filter((e) => e.fecha >= hoyISO()).map((e) => ({ fecha: e.fecha, titulo: e.titulo })), ...fechas.map((p) => ({ fecha: p.vence, titulo: p.descripcion }))].sort((x, y) => x.fecha.localeCompare(y.fecha));
  const pendientes = a.checklist.filter((c) => !c.hecho);
  const reuniones = (a.reuniones || []).filter((r) => r.fecha >= hoyISO()).sort((x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora));
  const solicitud = (a.solicitudesReunion || []).find((x) => x.estado === 'pendiente');
  return `
  ${preview ? '' : `<header class="portal-top"><a href="#/portal" class="brand brand-link" title="Ir al inicio">${logoSVG(36)}<div><b>DENVER</b><small>${esc(db.despacho.nombre)} · Portal del cliente</small></div></a><span class="spacer"></span>
    <span class="privacy-note">🔒 Conexión privada · ${esc(a.cliente.contacto || a.cliente.nombre)}</span>${session.get()?.correo && esCuentaUsuario(session.get().correo) ? '<button class="btn sm ghost" data-act="cambiar-pass">🔒 Contraseña</button>' : ''}<button class="btn sm" data-act="logout">Salir</button></header>`}
  <div class="portal-wrap">
    <div class="card portal-hero" style="margin-bottom:18px">
      <div class="tiny" style="opacity:.75;letter-spacing:.08em;text-transform:uppercase">Tu asunto · ${esc(a.folio)}</div>
      <h1>${esc(a.titulo)}</h1>
      <div class="small" style="opacity:.8;margin-top:6px">Abogado responsable: <b>${esc(ab.nombre)}</b> · Etapa actual: <b>${esc(a.etapa)}</b></div>
      <div class="stepper">${ETAPAS.map((e, i) => `<div class="step ${i < idx ? 'done' : i === idx ? 'current' : ''}" style="cursor:default">${esc(e)}</div>`).join('')}</div>
    </div>
    <div class="grid g-main">
      <div class="stack">
        <div class="card card-pad"><h3 style="margin-bottom:8px">¿Cómo va mi asunto?</h3><div class="md">${md(a.resumenCliente || a.resumen)}</div></div>
        <div class="card"><div class="card-head"><h3>Historial</h3></div>
          <div class="timeline">${eventos.map((e) => `<div class="tl-item ${e.fecha > hoyISO() ? 'futuro' : ''}"><div class="tl-date">${fFecha(e.fecha)}</div><div class="tl-title">${esc(e.titulo)}</div>${e.descripcion ? `<div class="tl-desc">${esc(e.descripcion)}</div>` : ''}</div>`).join('') || '<div class="empty">Aún no hay movimientos compartidos.</div>'}</div></div>
        <div class="card"><div class="card-head"><h3>Documentos de tu asunto</h3></div>
          <div class="list">${docs.map((d) => `<div class="list-item"><div class="file-ico">${esc((d.nombre.split('.').pop() || 'DOC').toUpperCase().slice(0, 4))}</div><div class="li-main"><b>${esc(d.nombre)}</b><span>${fFecha(d.fecha)}${d.origen === 'cliente' ? ' · enviado por ti' : ''}</span>${d.resumenCliente ? `<div class="small" style="margin-top:4px;color:var(--ink-2)">${esc(d.resumenCliente)}</div>` : ''}</div>${d.driveLink ? `<a class="btn sm" href="${esc(d.driveLink)}" target="_blank" rel="noopener">Ver ↗</a>` : ''}</div>`).join('') || '<div class="empty">Sin documentos compartidos.</div>'}</div></div>
        <div class="card"><div class="card-head"><h3>🎥 Mis reuniones</h3></div>
          <div class="list">${reuniones.map((r) => `<div class="list-item"><div class="file-ico">🤝</div><div class="li-main"><b>${fFecha(r.fecha)} · ${esc(r.hora)} h</b><span>${esc(r.titulo)} · ${r.duracion} min</span></div>${platBadge(r.plataforma)} ${ligaReunion(r)}</div>`).join('') || '<div class="empty">No tienes reuniones próximas.</div>'}</div>
          ${solicitud ? `<div class="banner info" style="margin:0 20px 16px">⏳ Solicitaste una reunión (${esc(solicitud.motivo)}). Tu abogado te enviará la invitación con la liga.</div>`
          : `<form class="stack" style="padding:4px 20px 18px" data-submit="cliente-solicitar" data-id="${a.id}">
            <div class="field"><label>Solicitar reunión con tu abogado</label><input class="input" name="motivo" placeholder="¿Sobre qué quieres hablar?" required></div>
            <div class="grid g3" style="gap:8px"><input class="input" type="date" name="fecha" min="${hoyISO()}"><input class="input" type="time" name="hora"><select class="input" name="plataforma"><option value="meet">Google Meet</option><option value="zoom">Zoom</option><option value="presencial">Presencial</option></select></div>
            <button class="btn">📅 Solicitar reunión</button></form>`}</div>
        ${portalCotizacionesHTML(a, preview)}
        <div class="card card-pad swift-cta" ${preview ? '' : 'data-act="swift-abrir"'} style="cursor:pointer;display:flex;gap:14px;align-items:center;background:linear-gradient(120deg,#fdf2f8,#faf5ff);border-color:#f5d0fe">${alienSVG(56)}<div><b style="color:#86198f">¿Tienes dudas? Pregúntale a Swift 👽</b><div class="small muted">Te explica tu asunto en palabras sencillas, te dice qué falta y te ayuda a pedir una reunión. Para decisiones, escríbele a tu abogado.</div></div></div>
      </div>
      <div class="stack">
        <div class="card"><div class="card-head"><h3>📅 Próximas fechas</h3></div><div class="list">${futuros.map((f) => `<div class="list-item"><div class="li-main"><b>${esc(f.titulo)}</b><span>${fFecha(f.fecha)} · ${diasRestantes(f.fecha) === 0 ? 'hoy' : 'en ' + diasRestantes(f.fecha) + ' días'}</span></div></div>`).join('') || '<div class="empty">Sin fechas próximas</div>'}</div></div>
        <div class="card"><div class="card-head"><h3>📎 Lo que necesitamos de ti</h3><span class="badge ${pendientes.length ? 'media' : 'baja'}">${pendientes.length} pendiente(s)</span></div>
          <div class="list">${a.checklist.map((c) => `<div class="list-item"><span>${c.hecho ? '✅' : '⬜'}</span><div class="li-main"><span style="color:var(--ink);font-size:13px;${c.hecho ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(c.item)}</span></div></div>`).join('')}</div>
          ${preview ? '' : `<form class="stack" style="padding:12px 20px 16px" data-submit="cliente-subir" data-id="${a.id}">
            <select class="input" name="ck"><option value="">${pendientes.length ? '¿Qué documento envías? (opcional)' : 'Otro documento'}</option>${pendientes.map((c) => `<option value="${c.id}">${esc(c.item)}</option>`).join('')}</select>
            ${adjuntosHTML('cliente:' + a.id, { rol: 'cliente', texto: 'Arrastra aquí tus documentos o fotos' })}
            <button class="btn primary" ${busy.has('subir:' + a.id) ? 'disabled' : ''}>${busy.has('subir:' + a.id) ? '<span class="spin"></span> Enviando…' : '⬆ Enviar a mi abogado'}</button></form>`}</div>
        <div class="card"><div class="card-head"><h3>💬 Mensajes con tu abogado</h3></div>
          <div class="chat-log" style="max-height:340px">${a.mensajes.map((m) => `<div class="msg ${m.de === 'cliente' ? 'user' : 'assistant'}"><div class="who">${m.de === 'cliente' ? 'Tú' : esc(iniciales(ab.nombre)) + ' · Despacho'} · ${fHora(m.fecha)}</div>${esc(m.texto)}</div>`).join('') || '<div class="empty">Sin mensajes</div>'}</div>
          <form class="chat-input" data-submit="msg-cliente" data-id="${a.id}"><textarea class="input" name="texto" placeholder="Escribe a tu abogado…"></textarea><button class="btn primary">Enviar</button></form></div>
        <div class="privacy-note" style="padding:0 4px">🔒 Solo ves la información que tu despacho comparte contigo. Tus datos están protegidos por el secreto profesional.</div>
      </div>
    </div>
  </div>`;
}

async function enviarChatCliente(id, texto) {
  if (!texto.trim()) return;
  if (!hasKey()) return toast('El asistente no está disponible en este momento. Escríbele a tu abogado en Mensajes.', 'error');
  let a = getAsunto(id); const key = 'cchat:' + id;
  if (busy.has(key)) return;
  a.chatCliente.push({ role: 'user', content: texto.trim() }); save();
  setBusy(key, 1); render();
  try {
    const r = await chatCliente(a, a.chatCliente, (t) => { const el = document.getElementById('cchat-stream'); if (el && el.dataset.key === key) { el.innerHTML = md(t); } });
    a = getAsunto(id); a.chatCliente.push({ role: 'assistant', content: r }); save();
  } catch (e) { a.chatCliente.pop(); toast(errorHumano(e), 'error', 7000); }
  setBusy(key); render();
  const l = document.getElementById('cchat-log'); if (l) l.scrollTop = l.scrollHeight;
}

on({
  'cliente-solicitar': (f) => {
    const a = getAsunto(f.dataset.id); const d = formData(f);
    if (!d.motivo.trim()) return;
    a.solicitudesReunion = a.solicitudesReunion || [];
    a.solicitudesReunion.push({ id: uid('sr'), fecha_preferida: d.fecha || '', hora_preferida: d.hora || '', plataforma: d.plataforma, motivo: d.motivo.trim(), estado: 'pendiente', creado: ahoraISO() });
    a.mensajes.push({ id: uid('ms'), de: 'cliente', texto: `📅 Solicitud de reunión (${PLATAFORMAS[d.plataforma]}): ${d.motivo.trim()}${d.fecha ? ` · Prefiero ${d.fecha} ${d.hora || ''}` : ''}`, fecha: ahoraISO(), leido: false });
    actividad(`Solicitud de reunión del cliente en ${a.folio}`, a.id);
    save(); toast('Solicitud enviada a tu abogado ✓', 'ok'); render();
  },
  'cchat-send': (el) => enviarChatCliente(el.dataset.id, document.getElementById('cchat-in').value),
  'cchat-sug': (el) => enviarChatCliente(el.dataset.id, el.dataset.t),
  'msg-cliente': (f) => {
    const a = getAsunto(f.dataset.id); const { texto } = formData(f);
    if (!texto.trim()) return;
    a.mensajes.push({ id: uid('ms'), de: 'cliente', texto: texto.trim(), fecha: ahoraISO(), leido: false });
    actividad(`Nuevo mensaje del cliente en ${a.folio}`, a.id); save();
    toast('Mensaje enviado a tu abogado ✓', 'ok'); render();
  },
  'cliente-subir': (f) => {
    const a = getAsunto(f.dataset.id); const k = 'cliente:' + a.id;
    const lista = adjuntos(k);
    if (!lista.length) return toast('Elige un archivo de tu computadora o de Google Drive', 'error');
    const { enviados, pesados } = enviarAlDespacho(a, lista, { ckId: f.ck?.value });
    limpiarAdjuntos(k);
    if (enviados.length) toast(`${enviados.length === 1 ? 'Documento enviado' : enviados.length + ' documentos enviados'} ✓ Tu abogado ya puede verlo.`, 'ok');
    if (pesados.length) toast(`${pesados.join(', ')}: es muy pesado para el portal (máx. ~650 KB por PDF). Compártelo con tu abogado por Drive o correo.`, 'error', 9000);
    render();
  }
});
