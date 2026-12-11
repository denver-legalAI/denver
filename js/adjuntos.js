// Adjuntos de DENVER: un mismo componente para subir archivos desde la computadora (botón o arrastrar)
// o desde Google Drive. Se usa en Recepción, Redacción, Swift y el portal del cliente.
import { esc, toast, on, fileToBase64, fileToText } from './ui.js';
import { gElegirDeDrive, gErrorHumano } from './google.js';
import { save, actividad, uid, hoyISO, ahoraISO } from './store.js';

export const MAX_MB = 15;
const bandejas = new Map(); // clave → [{id, nombre, kind, mime, data, tam, origen, driveLink}]
const opciones = new Map(); // clave → {rol, alCambiar}

export const adjuntos = (k) => bandejas.get(k) || [];
export const limpiarAdjuntos = (k) => { bandejas.delete(k); refrescar(k); };

/** Lee un archivo local como {kind, mime, data, nombre}. PDF, imágenes y texto. */
export async function leerLocal(file) {
  if (file.size > MAX_MB * 1024 * 1024) throw new Error(`"${file.name}" pesa más de ${MAX_MB} MB.`);
  const mime = file.type || '';
  if (mime === 'application/pdf' || /\.pdf$/i.test(file.name)) return { kind: 'pdf', mime: 'application/pdf', data: await fileToBase64(file), nombre: file.name, tam: file.size };
  if (/^image\/(png|jpe?g|gif|webp)$/.test(mime)) return file.size > 450 * 1024 ? { ...(await reducirFoto(file)), nombre: file.name } : { kind: 'image', mime, data: await fileToBase64(file), nombre: file.name, tam: file.size };
  if (/^text\//.test(mime) || /\.(txt|md|csv|json|html?)$/i.test(file.name)) return { kind: 'text', mime: 'text/plain', data: await fileToText(file), nombre: file.name, tam: file.size };
  throw new Error(`"${file.name}": formato no soportado. Usa PDF, imagen (JPG/PNG) o texto. Un Word guárdalo como PDF o súbelo a Drive como Documento de Google.`);
}

/** Las fotos del celular se reducen (máx. 1800 px, JPEG) para que viajen rápido y quepan en la nube. */
async function reducirFoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 1800 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL('image/jpeg', 0.82).split(',')[1];
    return { kind: 'image', mime: 'image/jpeg', data, tam: Math.round(data.length * 0.75) };
  } finally { URL.revokeObjectURL(url); }
}

/** El cliente envía archivos a su despacho: quedan como documentos pendientes de análisis y con aviso en Mensajes. */
export const LIMITE_CLIENTE = 900 * 1024; // caracteres base64 por archivo (límite de la nube por registro)
export function enviarAlDespacho(a, lista, { ckId = '', via = 'portal' } = {}) {
  const ck = a.checklist.find((c) => c.id === ckId);
  const enviados = [], pesados = [];
  for (const x of lista) {
    if (x.data.length > LIMITE_CLIENTE) { pesados.push(x.nombre); continue; }
    a.documentos.unshift({ id: uid('dc'), nombre: x.nombre, tipo: ck ? ck.item : 'Enviado por el cliente', fecha: hoyISO(), origen: 'cliente', visibleCliente: true, pendiente: true, analisis: '', resumenCliente: 'Documento recibido. Tu abogado lo revisará.', archivo: { kind: x.kind, mime: x.mime, data: x.data } });
    enviados.push(x.nombre);
  }
  if (enviados.length) {
    if (ck) ck.hecho = true;
    a.mensajes.push({ id: uid('ms'), de: 'cliente', texto: `📎 Envié ${enviados.length === 1 ? 'el documento' : 'los documentos'} ${enviados.map((n) => `"${n}"`).join(', ')}${ck ? ' (' + ck.item + ')' : ''}${via === 'swift' ? ' desde el chat con Swift' : ''}.`, fecha: ahoraISO(), leido: false });
    actividad(`El cliente envió ${enviados.length} documento(s) en ${a.folio}`, a.id);
    save();
  }
  return { enviados, pesados };
}

/** Convierte un adjunto en un documento del expediente (se guarda el archivo si es ligero, o el vínculo de Drive). */
export const LIMITE_GUARDAR = 700 * 1024;
export function comoDocumento(a, extra = {}) {
  const hoy = new Date(); const f = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
  const d = { id: 'dc' + Math.random().toString(36).slice(2, 10), nombre: a.nombre, tipo: 'Adjunto', fecha: f, origen: a.origen === 'drive' ? 'drive' : 'abogado', visibleCliente: false, pendiente: true, analisis: '', ...extra };
  if (a.driveId) Object.assign(d, { driveId: a.driveId, driveLink: a.driveLink, driveMime: a.driveMime || a.mime });
  else if (a.data.length <= LIMITE_GUARDAR) d.archivo = { kind: a.kind, mime: a.mime, data: a.data };
  return d;
}

const icono = (a) => a.kind === 'pdf' ? '📄' : a.kind === 'image' ? '🖼️' : '📝';
const peso = (n) => !n ? '' : n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const G = '<svg width="14" height="14" viewBox="0 0 87.3 78" aria-hidden="true"><path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/><path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47"/><path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335"/><path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d"/><path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc"/><path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/></svg>';

const chips = (k) => adjuntos(k).map((a) => `<span class="adj-chip" title="${esc(a.nombre)}">${icono(a)} <span class="adj-nom">${esc(a.nombre)}</span>${a.origen === 'drive' ? ` <i class="adj-src">${G}</i>` : ''}<small>${peso(a.tam)}</small><button type="button" data-act="adj-quitar" data-k="${esc(k)}" data-id="${a.id}" aria-label="Quitar">✕</button></span>`).join('');

/**
 * HTML del componente. rol: 'abogado' | 'cliente' (define el permiso de Drive que se pide).
 * compacto: solo botones pequeños (para el chat).
 */
export function adjuntosHTML(k, { rol = 'abogado', compacto = false, texto = 'Arrastra aquí tus archivos' } = {}) {
  opciones.set(k, { ...(opciones.get(k) || {}), rol });
  const botones = `<button type="button" class="btn sm" data-act="adj-pc" data-k="${esc(k)}">💻 Desde mi computadora</button><button type="button" class="btn sm" data-act="adj-drive" data-k="${esc(k)}">${G} Desde Google Drive</button>`;
  if (compacto) return `<div class="adj adj-compacto" data-adj="${esc(k)}"><div class="adj-lista">${chips(k)}</div></div>`;
  return `<div class="adj" data-adj="${esc(k)}"><div class="adj-zona"><span class="adj-ico">📎</span><div class="adj-txt"><b>${esc(texto)}</b><span>PDF, imágenes o texto · hasta ${MAX_MB} MB · Documentos de Google se convierten a PDF</span></div><div class="adj-bot">${botones}</div></div><div class="adj-lista">${chips(k)}</div></div>`;
}

/** Permite reaccionar cuando cambian los adjuntos de una clave (p. ej. enviar de inmediato). */
export function alCambiarAdjuntos(k, fn) { opciones.set(k, { ...(opciones.get(k) || {}), alCambiar: fn }); }

function refrescar(k) {
  document.querySelectorAll(`[data-adj="${CSS.escape(k)}"] .adj-lista`).forEach((el) => { el.innerHTML = chips(k); });
  opciones.get(k)?.alCambiar?.(adjuntos(k));
}
function agregar(k, lista) {
  const actual = adjuntos(k);
  for (const a of lista) if (!actual.some((x) => x.nombre === a.nombre && x.tam === a.tam)) actual.push({ ...a, id: 'adj' + Math.random().toString(36).slice(2, 9) });
  bandejas.set(k, actual); refrescar(k);
  if (lista.length) toast(lista.length === 1 ? `📎 ${lista[0].nombre} listo` : `📎 ${lista.length} archivos listos`, 'ok');
}

export async function agregarArchivosLocales(k, files) {
  const listos = [];
  for (const f of files) { try { listos.push({ ...(await leerLocal(f)), origen: 'pc' }); } catch (e) { toast(e.message, 'error', 7000); } }
  agregar(k, listos);
}

export function elegirDeComputadora(k) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = '.pdf,image/*,.txt,.md,.csv';
  inp.onchange = () => agregarArchivosLocales(k, [...inp.files]);
  inp.click();
}

export async function elegirDeDrive(k) {
  const rol = opciones.get(k)?.rol || 'abogado';
  try {
    const lista = await gElegirDeDrive(rol);
    const ok = lista.filter((a) => (a.tam || a.data.length * 0.75) <= MAX_MB * 1024 * 1024);
    if (ok.length < lista.length) toast(`Algún archivo pesa más de ${MAX_MB} MB y se omitió.`, 'error');
    agregar(k, ok.map((a) => ({ ...a, origen: 'drive', tam: a.tam || Math.round(a.data.length * 0.75) })));
  } catch (e) { toast(gErrorHumano(e), 'error', 8000); }
}

on({
  'adj-pc': (el) => elegirDeComputadora(el.dataset.k),
  'adj-drive': (el) => elegirDeDrive(el.dataset.k),
  'adj-quitar': (el) => { const k = el.dataset.k; bandejas.set(k, adjuntos(k).filter((a) => a.id !== el.dataset.id)); refrescar(k); }
});

// Arrastrar y soltar sobre cualquier componente de adjuntos.
document.addEventListener('dragover', (e) => { const z = e.target.closest?.('[data-adj]'); if (z) { e.preventDefault(); z.classList.add('over'); } });
document.addEventListener('dragleave', (e) => { const z = e.target.closest?.('[data-adj]'); if (z && !z.contains(e.relatedTarget)) z.classList.remove('over'); });
document.addEventListener('drop', (e) => {
  const z = e.target.closest?.('[data-adj]'); if (!z) return;
  e.preventDefault(); z.classList.remove('over');
  if (e.dataTransfer.files.length) agregarArchivosLocales(z.dataset.adj, [...e.dataTransfer.files]);
});
