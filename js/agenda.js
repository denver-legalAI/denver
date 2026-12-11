// Operaciones de negocio que combinan los datos de DENVER con Google Workspace y Zoom.
import { db, save, getAsunto, addEvento, actividad, uid, ahoraISO, proximosPlazos, getAbogado } from './store.js';
import { getSettings } from './ai.js';
import { gConScopes, gCrearReunion, gEventoTermino, gCrearCarpeta, gListarArchivos, gCrearDoc, gExportarSheet } from './google.js';
import { md } from './ui.js';
import { unidad } from './plazos.js';

export const PLATAFORMAS = { meet: 'Google Meet', zoom: 'Zoom', presencial: 'Presencial' };

/**
 * Agenda una reunión: la crea en Google Calendar (con Meet o Zoom) si Google está conectado,
 * y la registra en el asunto (línea de tiempo + portal del cliente).
 */
export async function agendarReunion({ folio, titulo, fecha, hora, duracion = 60, plataforma = 'meet', invitarCliente = true, invitados = [], notas = '' }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) throw new Error('Fecha inválida: usa AAAA-MM-DD.');
  if (!/^\d{1,2}:\d{2}$/.test(hora || '')) throw new Error('Hora inválida: usa HH:MM (24 h).');
  if (!PLATAFORMAS[plataforma]) plataforma = 'meet';
  const a = folio ? db.asuntos.find((x) => x.folio.toUpperCase() === String(folio).toUpperCase()) : null;
  if (folio && !a) throw new Error(`No existe el asunto ${folio}.`);
  const zoomUrl = (getSettings().zoomUrl || '').trim();
  if (plataforma === 'zoom' && !zoomUrl) throw new Error('No hay un enlace de Zoom configurado en Ajustes. Usa Meet o agrega tu enlace personal de Zoom.');
  const lista = [...invitados];
  if (a && invitarCliente && a.cliente.email) lista.push(a.cliente.email);
  const nombre = titulo || (a ? `Reunión · ${a.folio} · ${a.cliente.nombre}` : 'Reunión');
  let cal = null;
  if (gConScopes()) {
    cal = await gCrearReunion({ titulo: nombre, fecha, hora, duracion, plataforma, invitados: lista, zoomUrl, descripcion: [notas, a ? `Asunto: ${a.folio} – ${a.titulo}` : ''].filter(Boolean).join('\n') });
  } else if (plataforma === 'meet') {
    throw new Error('Para crear la liga de Google Meet primero conecta Google (botón "Conectar Google").');
  }
  const r = { id: uid('rn'), titulo: nombre, fecha, hora, duracion: +duracion, plataforma, link: cal?.link || (plataforma === 'zoom' ? zoomUrl : ''), htmlLink: cal?.htmlLink || '', eventId: cal?.id || '', invitados: lista, notas, creado: ahoraISO() };
  if (a) {
    a.reuniones = a.reuniones || [];
    a.reuniones.push(r);
    addEvento(a, { fecha, titulo: `Reunión (${PLATAFORMAS[plataforma]}) · ${hora} h`, descripcion: notas || nombre, visibleCliente: true, tipo: 'reunion' });
    (a.solicitudesReunion || []).forEach((s) => { if (s.estado === 'pendiente') s.estado = 'agendada'; });
    actividad(`Reunión agendada en ${a.folio}: ${fecha} ${hora} (${PLATAFORMAS[plataforma]})`, a.id);
  } else {
    db.reunionesGenerales = db.reunionesGenerales || [];
    db.reunionesGenerales.push(r);
    actividad(`Reunión agendada: ${nombre} · ${fecha} ${hora}`);
  }
  save();
  return { ...r, enGoogleCalendar: !!cal, invitacionEnviadaA: cal ? lista : [] };
}

export async function terminoACalendar(a, p) {
  const ev = await gEventoTermino({ titulo: `${a.folio} · ${p.descripcion}`, fecha: p.vence, descripcion: `${a.titulo}\nFundamento: ${p.fundamento || '—'}\n${p.dias} ${unidad(p.dias, p.tipoDias, p.sentido)}.` });
  p.calendarId = ev.id;
  p.calendarLink = ev.htmlLink;
  save();
  return ev;
}

// ---------------------------------------------------------------------------
// Drive: carpeta por expediente y monitoreo de documentos nuevos
// ---------------------------------------------------------------------------
export async function carpetaRaiz() {
  db.google = db.google || {};
  if (!db.google.raizId) {
    const f = await gCrearCarpeta(`DENVER · ${db.despacho.nombre}`);
    db.google.raizId = f.id;
    db.google.raizLink = f.webViewLink;
    save();
  }
  return db.google.raizId;
}

export async function carpetaAsunto(a) {
  if (!a.drive?.folderId) {
    const raiz = await carpetaRaiz();
    const f = await gCrearCarpeta(`${a.folio} · ${a.titulo}`.slice(0, 120), raiz);
    a.drive = { folderId: f.id, link: f.webViewLink, vistos: [] };
    actividad(`Carpeta de Google Drive creada para ${a.folio}`, a.id);
    save();
  }
  return a.drive;
}

/** Revisa la carpeta de Drive del asunto y registra como pendientes los archivos nuevos. Devuelve cuántos. */
export async function revisarDrive(a) {
  if (!a.drive?.folderId) return 0;
  const files = await gListarArchivos(a.drive.folderId);
  a.drive.vistos = a.drive.vistos || [];
  let nuevos = 0;
  for (const f of files) {
    if (a.drive.vistos.includes(f.id)) continue;
    a.drive.vistos.push(f.id);
    if (a.documentos.some((d) => d.driveId === f.id)) continue;
    a.documentos.unshift({ id: uid('dc'), nombre: f.name, tipo: 'Desde Google Drive', fecha: (f.modifiedTime || ahoraISO()).slice(0, 10), origen: 'drive', visibleCliente: false, pendiente: true, driveId: f.id, driveMime: f.mimeType, driveLink: f.webViewLink, analisis: '' });
    nuevos++;
  }
  a.drive.ultimaRevision = ahoraISO();
  if (nuevos) actividad(`${nuevos} documento(s) nuevo(s) en Drive · ${a.folio}`, a.id);
  save();
  return nuevos;
}

export async function monitorearDrive() {
  if (!gConScopes()) return 0;
  let total = 0;
  for (const a of db.asuntos) if (a.drive?.folderId && !a.archivado) { try { total += await revisarDrive(a); } catch (e) { console.warn(e); } }
  return total;
}

export async function escritoADocs(a, e) {
  const drive = await carpetaAsunto(a);
  const html = `<html><head><meta charset="utf-8"></head><body style="font-family:'Times New Roman';font-size:12pt">${md(e.contenido)}</body></html>`;
  const f = await gCrearDoc(`${a.folio} · ${e.titulo}`.slice(0, 120), html, drive.folderId);
  e.docLink = f.webViewLink;
  if (!a.drive.vistos.includes(f.id)) a.drive.vistos.push(f.id);
  actividad(`Escrito guardado en Google Docs · ${a.folio}`, a.id);
  save();
  return f;
}

export async function exportarControlSheets() {
  const filas = [['Folio', 'Asunto', 'Cliente', 'Materia', 'Etapa', 'Prioridad', 'Responsable', 'Próximo término', 'Vence', 'Mensajes sin leer', 'Carpeta Drive']];
  for (const a of db.asuntos) {
    const p = a.plazos.filter((x) => !x.cumplido).sort((x, y) => x.vence.localeCompare(y.vence))[0];
    filas.push([a.folio, a.titulo, a.cliente.nombre, a.materia, a.etapa, a.prioridad, getAbogado(a.abogadoId).nombre, p?.descripcion || '', p?.vence || '', a.mensajes.filter((m) => m.de === 'cliente' && !m.leido).length, a.drive?.link || '']);
  }
  filas.push([], ['Actualizado desde DENVER', new Date().toLocaleString('es-MX')]);
  db.google = db.google || {};
  let raiz = null;
  try { raiz = await carpetaRaiz(); } catch (e) { /* opcional */ }
  const r = await gExportarSheet(db.google.sheetId, filas, raiz);
  db.google.sheetId = r.id;
  db.google.sheetUrl = r.url;
  actividad('Control de expedientes actualizado en Google Sheets');
  save();
  return r;
}

export const reunionesProximas = () => {
  const hoy = new Date().toISOString().slice(0, 10);
  const out = [];
  for (const a of db.asuntos) for (const r of a.reuniones || []) if (r.fecha >= hoy) out.push({ ...r, asunto: a });
  for (const r of db.reunionesGenerales || []) if (r.fecha >= hoy) out.push({ ...r });
  return out.sort((x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora));
};
export { proximosPlazos, getAsunto };
