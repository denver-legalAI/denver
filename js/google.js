// Integración con Google Workspace desde el navegador (Google Identity Services + REST).
// Requiere un "ID de cliente OAuth" (Web) creado en Google Cloud y configurado en Ajustes.
import { getSettings } from './ai.js';
import { GOOGLE_CLIENT_ID, FIREBASE } from './config.js';

const KEY = 'denver.google';      // token vigente (dura ~1 h)
const OK = 'denver.google.ok';    // permiso ya otorgado: {email, scope} → no se vuelve a pedir
const TZ = 'America/Mexico_City';
const BASICO = 'openid email profile';
export const SCOPES = {
  abogado: [BASICO,
    'https://www.googleapis.com/auth/calendar.events',
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/drive.readonly'
  ].join(' '),
  // El cliente solo puede elegir archivos de su Drive para enviarlos (drive.file: únicamente los que elija).
  cliente: BASICO + ' https://www.googleapis.com/auth/drive.file'
};
const clientId = () => (GOOGLE_CLIENT_ID || getSettings().googleClientId || '').trim();
const leer = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };

// ---------------------------------------------------------------------------
// Sesión de Google: se pide permiso UNA vez; después el token se renueva solo.
// ---------------------------------------------------------------------------
export function gSesion() {
  const s = leer(KEY);
  return s && s.exp > Date.now() + 60000 ? s : null;
}
export const gPermiso = () => leer(OK);
export const gConectado = () => !!(gSesion() || gPermiso());
/** ¿Hay acceso a Calendar/Drive del despacho? (permiso otorgado, aunque el token se renueve después). */
export const gConScopes = () => { const p = gPermiso(); return !!(p && p.scope && p.scope.includes('calendar')); };
export const gConDrive = () => { const p = gPermiso(); return !!(p && p.scope && p.scope.includes('drive')); };
export const gCorreo = () => gSesion()?.email || gPermiso()?.email || '';

/** Al cambiar de usuario en DENVER se olvida el permiso de la cuenta anterior. */
export function gUsuarioActual(email) {
  const p = gPermiso();
  if (p && email && p.email && p.email.toLowerCase() !== String(email).toLowerCase()) { localStorage.removeItem(OK); localStorage.removeItem(KEY); }
  correoEsperado = email || '';
}
let correoEsperado = '';
/** Cerrar sesión: borra el token de este equipo pero conserva el permiso (no se vuelve a pedir). */
export function gSalir() { localStorage.removeItem(KEY); }
/** Desconectar de verdad: revoca el permiso en Google. */
export function gDesconectar() {
  const s = gSesion();
  localStorage.removeItem(KEY); localStorage.removeItem(OK);
  if (s && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(s.token, () => {});
}

const scripts = {};
function cargarScript(src) {
  if (!scripts[src]) {
    scripts[src] = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = () => res(); s.onerror = () => { delete scripts[src]; rej(new Error('No se pudo cargar Google. Revisa tu conexión.')); };
      document.head.appendChild(s);
    });
  }
  return scripts[src];
}
const cargarGIS = () => (window.google?.accounts?.oauth2 ? Promise.resolve() : cargarScript('https://accounts.google.com/gsi/client'));
// Se precarga para que el clic abra la ventana de Google al instante (los navegadores bloquean ventanas tardías).
if (typeof window !== 'undefined') setTimeout(() => { if (clientId()) cargarGIS().catch(() => {}); }, 1500);

let enCurso = null;
function pedirToken(scope, hint, silencioso) {
  if (!clientId()) return Promise.reject(new Error('GOOGLE_SIN_CLIENT_ID'));
  if (enCurso) return enCurso;
  const pedir = () => new Promise((resolve, reject) => {
    const tc = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId(), scope, include_granted_scopes: true, prompt: '', ...(hint ? { login_hint: hint } : {}),
      callback: (r) => (r.error ? reject(new Error(r.error_description || r.error)) : resolve(r)),
      error_callback: (e) => reject(new Error(e?.type === 'popup_closed' ? 'Cerraste la ventana de Google.' : e?.type === 'popup_failed_to_open' ? 'GOOGLE_VENTANA_BLOQUEADA' : (e?.message || 'Error de Google')))
    });
    tc.requestAccessToken();
  });
  // Si GIS ya está cargado, la ventana se abre dentro del mismo clic.
  enCurso = (window.google?.accounts?.oauth2 ? pedir() : cargarGIS().then(pedir))
    .then(async (resp) => {
      let email = hint;
      if (!silencioso || !email) {
        const perfil = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + resp.access_token } }).then((r) => r.json()).catch(() => ({}));
        email = perfil.email || hint; var nombre = perfil.name, foto = perfil.picture;
      }
      const prev = gPermiso() || {};
      const s = { token: resp.access_token, exp: Date.now() + (resp.expires_in || 3600) * 1000, scope: resp.scope || scope, email, nombre: nombre || prev.nombre || email, foto: foto || prev.foto || '' };
      localStorage.setItem(KEY, JSON.stringify(s));
      localStorage.setItem(OK, JSON.stringify({ email, scope: s.scope, nombre: s.nombre, foto: s.foto, fecha: new Date().toISOString() }));
      window.dispatchEvent(new CustomEvent('google-conectado', { detail: s }));
      return s;
    })
    .finally(() => { enCurso = null; });
  return enCurso;
}

/** Conecta Google con un clic (la cuenta ya viene elegida). Debe llamarse desde un clic. */
export async function gEntrar(rol = 'abogado', hint = '') {
  return pedirToken(SCOPES[rol] || SCOPES.abogado, hint || gPermiso()?.email || correoEsperado, false);
}

/** Token vigente; si caducó y el permiso ya existe, se renueva sin preguntar nada. */
export async function asegurarToken() {
  const s = gSesion(); if (s) return s;
  const p = gPermiso(); if (!p) throw new Error('GOOGLE_NO_CONECTADO');
  return pedirToken(p.scope, p.email, true);
}

// Renovación anticipada dentro del clic del usuario en cualquier acción que use Google.
const ACCIONES_GOOGLE = /^(g-|drive-|pl-gcal|escrito-gdocs|adj-drive|analizar-pendiente|agenda-|reunion|swift-send)/;
if (typeof document !== 'undefined') {
  const quizaRenovar = (el) => { if (!el || gSesion() || !gPermiso() || !window.google?.accounts?.oauth2) return; asegurarToken().catch(() => {}); };
  document.addEventListener('click', (e) => { const el = e.target.closest?.('[data-act]'); if (el && ACCIONES_GOOGLE.test(el.dataset.act)) quizaRenovar(el); }, true);
  document.addEventListener('submit', (e) => { const f = e.target; if (f?.dataset?.submit && /agend|reunion|gcal/.test(f.dataset.submit)) quizaRenovar(f); }, true);
}

// ---------------------------------------------------------------------------
// Selector de archivos de Google Drive (Google Picker)
// ---------------------------------------------------------------------------
const MIMES_ADJUNTO = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'text/plain', 'text/markdown', 'text/csv',
  'application/vnd.google-apps.document', 'application/vnd.google-apps.spreadsheet', 'application/vnd.google-apps.presentation'].join(',');
/** Abre el selector de Drive y devuelve los archivos elegidos ya descargados ({kind, mime, data, nombre, driveId, driveLink}). */
export async function gElegirDeDrive(rol = 'abogado') {
  let s = gSesion();
  const necesita = rol === 'cliente' ? 'drive' : 'drive.readonly';
  if (!s || !s.scope.includes(necesita)) s = await (gPermiso()?.scope?.includes(necesita) ? asegurarToken() : gEntrar(rol));
  await cargarScript('https://apis.google.com/js/api.js');
  await new Promise((res) => window.gapi.load('picker', res));
  const P = window.google.picker;
  const docs = await new Promise((res) => {
    const vista = new P.DocsView(P.ViewId.DOCS).setMimeTypes(MIMES_ADJUNTO).setIncludeFolders(true).setSelectFolderEnabled(false).setMode(P.DocsViewMode.LIST);
    const picker = new P.PickerBuilder()
      .addView(vista).addView(new P.DocsUploadView())
      .enableFeature(P.Feature.MULTISELECT_ENABLED)
      .setOAuthToken(s.token).setDeveloperKey(FIREBASE?.apiKey || '').setAppId(String(FIREBASE?.messagingSenderId || ''))
      .setLocale('es').setTitle('Elige los archivos para DENVER').setOrigin(location.origin)
      .setCallback((d) => { if (d.action === P.Action.PICKED) res(d.docs || []); else if (d.action === P.Action.CANCEL) res([]); })
      .build();
    picker.setVisible(true);
  });
  const out = [];
  for (const d of docs) {
    const arch = await gDescargar({ id: d.id, name: d.name, mimeType: d.mimeType });
    out.push({ ...arch, driveId: d.id, driveLink: d.url || '', driveMime: d.mimeType, tam: +d.sizeBytes || 0 });
  }
  return out;
}

export function gErrorHumano(e) {
  const m = e?.message || String(e);
  if (m === 'GOOGLE_SIN_CLIENT_ID') return 'Falta el ID de cliente de Google: agrégalo en ⚙ Ajustes.';
  if (m === 'GOOGLE_NO_CONECTADO') return 'Conecta tu cuenta de Google (botón "Conectar Google").';
  if (m === 'GOOGLE_EXPIRADO') return 'Google pidió renovar el acceso: vuelve a pulsar el botón.';
  if (m === 'GOOGLE_VENTANA_BLOQUEADA') return 'El navegador bloqueó la ventanita de Google: vuelve a pulsar el botón (o permite ventanas emergentes para DENVER).';
  return m;
}

async function g(url, opts = {}) {
  const s = await asegurarToken();
  const r = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + s.token, ...(opts.headers || {}) } });
  if (r.status === 401) { localStorage.removeItem(KEY); throw new Error('GOOGLE_EXPIRADO'); }
  if (!r.ok) {
    let msg = '';
    try { msg = (await r.json()).error?.message; } catch (e) { /* noop */ }
    throw new Error(`Google (${r.status}): ${msg || r.statusText}`);
  }
  if (opts.raw) return r;
  return r.status === 204 ? null : r.json();
}

// ---------------------------------------------------------------------------
// Google Calendar + Meet
// ---------------------------------------------------------------------------
const pad = (n) => String(n).padStart(2, '0');
function sumarMinutos(fecha, hora, min) {
  const [y, m, d] = fecha.split('-').map(Number);
  const [hh, mm] = hora.split(':').map(Number);
  const x = new Date(y, m - 1, d, hh, mm + min);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}:00`;
}

/**
 * Crea una reunión. plataforma: 'meet' | 'zoom' | 'presencial'.
 * Devuelve { id, htmlLink, link }.
 */
export async function gCrearReunion({ titulo, fecha, hora, duracion = 60, plataforma = 'meet', invitados = [], descripcion = '', zoomUrl = '', lugar = '' }) {
  const body = {
    summary: titulo,
    description: descripcion + (plataforma === 'zoom' && zoomUrl ? `\n\nUnirse por Zoom: ${zoomUrl}` : '') + '\n\nAgendado desde DENVER.',
    start: { dateTime: sumarMinutos(fecha, hora, 0), timeZone: TZ },
    end: { dateTime: sumarMinutos(fecha, hora, +duracion || 60), timeZone: TZ },
    attendees: invitados.filter(Boolean).map((email) => ({ email })),
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }, { method: 'email', minutes: 24 * 60 }] }
  };
  if (plataforma === 'meet') body.conferenceData = { createRequest: { requestId: 'dv' + Date.now(), conferenceSolutionKey: { type: 'hangoutsMeet' } } };
  if (plataforma === 'zoom') body.location = zoomUrl || 'Zoom';
  if (plataforma === 'presencial') body.location = lugar || 'Oficinas del despacho';
  const qs = `conferenceDataVersion=1&sendUpdates=${body.attendees.length ? 'all' : 'none'}`;
  const ev = await g(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${qs}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const link = ev.hangoutLink || ev.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri || (plataforma === 'zoom' ? zoomUrl : '');
  return { id: ev.id, htmlLink: ev.htmlLink, link };
}

/** Evento de día completo para el vencimiento de un término. */
export async function gEventoTermino({ titulo, fecha, descripcion = '' }) {
  const [y, m, d] = fecha.split('-').map(Number);
  const sig = new Date(y, m - 1, d + 1);
  const ev = await g('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      summary: '⚖️ VENCE: ' + titulo, description: descripcion + '\n\nTérmino registrado en DENVER.',
      start: { date: fecha }, end: { date: `${sig.getFullYear()}-${pad(sig.getMonth() + 1)}-${pad(sig.getDate())}` },
      colorId: '11',
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 3 * 24 * 60 }, { method: 'popup', minutes: 24 * 60 }, { method: 'email', minutes: 3 * 24 * 60 }] }
    })
  });
  return { id: ev.id, htmlLink: ev.htmlLink };
}

export async function gListarEventos(dias = 14) {
  const ahora = new Date();
  const fin = new Date(Date.now() + dias * 864e5);
  const r = await g(`https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=25&timeMin=${ahora.toISOString()}&timeMax=${fin.toISOString()}`);
  return (r.items || []).map((e) => ({
    id: e.id, titulo: e.summary || '(sin título)', inicio: e.start?.dateTime || e.start?.date, todoElDia: !!e.start?.date,
    link: e.hangoutLink || (e.location && /zoom\.us/.test(e.location) ? e.location : ''), htmlLink: e.htmlLink,
    invitados: (e.attendees || []).map((a) => a.email)
  }));
}

export async function gCancelarEvento(id) {
  await g(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(id)}?sendUpdates=all`, { method: 'DELETE' });
  return true;
}

// ---------------------------------------------------------------------------
// Google Drive (carpetas por expediente, monitoreo, descarga)
// ---------------------------------------------------------------------------
const FOLDER = 'application/vnd.google-apps.folder';

export async function gCrearCarpeta(nombre, padre) {
  return g('https://www.googleapis.com/drive/v3/files?fields=id,webViewLink', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: nombre, mimeType: FOLDER, ...(padre ? { parents: [padre] } : {}) })
  });
}

export async function gListarArchivos(folderId) {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const r = await g(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=50&fields=files(id,name,mimeType,modifiedTime,webViewLink,size)`);
  return (r.files || []).filter((f) => f.mimeType !== FOLDER);
}

/** Descarga un archivo de Drive como {kind, mime, data(base64|texto), nombre}. Los Docs de Google se exportan a PDF. */
export async function gDescargar(file) {
  let r;
  let mime = file.mimeType;
  if (mime.startsWith('application/vnd.google-apps.')) {
    r = await g(`https://www.googleapis.com/drive/v3/files/${file.id}/export?mimeType=application/pdf`, { raw: true });
    mime = 'application/pdf';
  } else {
    r = await g(`https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`, { raw: true });
  }
  const blob = await r.blob();
  if (mime.startsWith('text/')) return { kind: 'text', mime: 'text/plain', data: await blob.text(), nombre: file.name };
  const data = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
  if (mime === 'application/pdf') return { kind: 'pdf', mime, data, nombre: file.name };
  if (/^image\/(png|jpe?g|gif|webp)$/.test(mime)) return { kind: 'image', mime, data, nombre: file.name };
  throw new Error(`Formato no soportado para análisis: ${file.name}. Usa PDF, imagen o un Documento de Google.`);
}

/** Sube HTML convertido a un Documento de Google. */
export async function gCrearDoc(nombre, html, folderId) {
  const boundary = 'dvb' + Date.now();
  const meta = { name: nombre, mimeType: 'application/vnd.google-apps.document', ...(folderId ? { parents: [folderId] } : {}) };
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n${html}\r\n--${boundary}--`;
  return g('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body
  });
}

// ---------------------------------------------------------------------------
// Google Sheets (control de expedientes)
// ---------------------------------------------------------------------------
export async function gExportarSheet(sheetId, filas, folderId) {
  let id = sheetId;
  let url;
  if (!id) {
    const s = await g('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ properties: { title: 'DENVER · Control de expedientes', timeZone: TZ }, sheets: [{ properties: { title: 'Expedientes' } }] })
    });
    id = s.spreadsheetId;
    url = s.spreadsheetUrl;
    if (folderId) { try { await g(`https://www.googleapis.com/drive/v3/files/${id}?addParents=${folderId}&fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' }); } catch (e) { /* opcional */ } }
  }
  await g(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/Expedientes!A1:Z500:clear`, { method: 'POST' });
  await g(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/Expedientes!A1?valueInputOption=USER_ENTERED`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: filas })
  });
  return { id, url: url || `https://docs.google.com/spreadsheets/d/${id}/edit` };
}
