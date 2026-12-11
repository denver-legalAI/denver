// DENVER en la nube: Firebase Auth (Google + usuario/contraseña) y Firestore en tiempo real.
//
// Modelo de datos (ver firestore.rules):
//   accesos/{correo}            rol 'abogado' | 'cliente', asuntoId, uid (cuentas con usuario), nombre
//   despacho/estado             { json } todo lo que no es asunto (abogados, cotizaciones, actividad…)
//   asuntos/{id}                { json } expediente completo (solo abogados)
//   portal/{asuntoId}           { json } versión para el cliente: solo lo que el despacho comparte
//   portal/{asuntoId}/entradas  lo que el cliente envía (mensajes, documentos, citas, respuesta a cotizaciones)
//   privado/ajustes             API key de Claude y ajustes del despacho (solo abogados)
// Se guarda JSON como texto para conservar la estructura exacta (Firestore no admite arreglos anidados).
import { FIREBASE, DOMINIO_USUARIOS } from './config.js';
import { db, setDB, usarNube, despachoVacio, uid, ahoraISO } from './store.js';

const V = '13.5.0';
const CDN = `https://www.gstatic.com/firebasejs/${V}`;
export const nubeActiva = () => !!FIREBASE;

let F = null; // módulos de Firebase cargados bajo demanda
let app, auth, fs;
async function cargar() {
  if (F) return F;
  const [a, b, c] = await Promise.all([import(`${CDN}/firebase-app.js`), import(`${CDN}/firebase-auth.js`), import(`${CDN}/firebase-firestore.js`)]);
  F = { ...a, ...b, ...c };
  app = F.initializeApp(FIREBASE);
  auth = F.getAuth(app);
  fs = F.getFirestore(app);
  return F;
}

/** "mgarcia" → mgarcia@denver.invalid ; si ya es correo, se respeta. */
export const correoDeUsuario = (u) => { const t = String(u || '').trim().toLowerCase(); return t.includes('@') ? t : `${t}@${DOMINIO_USUARIOS}`; };
export const esCuentaUsuario = (correo) => String(correo || '').endsWith('@' + DOMINIO_USUARIOS);
export const usuarioDeCorreo = (c) => esCuentaUsuario(c) ? c.split('@')[0] : c;

// ---------------------------------------------------------------------------
// Autenticación
// ---------------------------------------------------------------------------
export async function entrarConGoogle() {
  await cargar();
  const p = new F.GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  const r = await F.signInWithPopup(auth, p);
  return r.user;
}
export async function entrarConUsuario(usuario, contrasena) {
  await cargar();
  const r = await F.signInWithEmailAndPassword(auth, correoDeUsuario(usuario), contrasena);
  return r.user;
}
export async function salir() { await cargar(); detener(); await F.signOut(auth); }
export async function cambiarContrasena(nueva) { await cargar(); await F.updatePassword(auth.currentUser, nueva); }
export const usuarioActual = () => auth?.currentUser || null;

/** Escucha la sesión de Firebase. cb(null) sin sesión; cb({user, acceso}) con sesión y acceso; cb({user, acceso:null}) sin permiso. */
export async function observarSesion(cb) {
  await cargar();
  F.onAuthStateChanged(auth, async (user) => {
    if (!user) return cb(null);
    try { cb({ user, acceso: await resolverAcceso(user) }); }
    catch (e) { console.warn(e); cb({ user, acceso: null, error: e }); }
  });
}

async function resolverAcceso(user) {
  const correo = (user.email || '').toLowerCase();
  const ref = F.doc(fs, 'accesos', correo);
  const snap = await F.getDoc(ref).catch(() => null);
  if (snap?.exists()) return { correo, ...snap.data() };
  // Primer ingreso del administrador: las reglas solo le permiten a él crear su propio acceso.
  try {
    const acc = { rol: 'abogado', nombre: user.displayName || correo, abogadoId: 'ab_' + user.uid.slice(0, 8), alta: ahoraISO() };
    await F.setDoc(ref, acc);
    return { correo, ...acc };
  } catch (e) { return null; }
}

/** Mensaje entendible para errores de Firebase. */
export function errorNube(e) {
  const c = e?.code || '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return 'Usuario o contraseña incorrectos.';
  if (/too-many-requests/.test(c)) return 'Demasiados intentos. Espera unos minutos.';
  if (/popup-closed|cancelled-popup/.test(c)) return 'Se cerró la ventana de Google antes de terminar.';
  if (/popup-blocked/.test(c)) return 'El navegador bloqueó la ventana de Google. Permite ventanas emergentes.';
  if (/unauthorized-domain/.test(c)) return 'Este dominio no está autorizado en Firebase (Authentication → Configuración → Dominios autorizados).';
  if (/weak-password/.test(c)) return 'La contraseña debe tener al menos 6 caracteres.';
  if (/email-already-in-use/.test(c)) return 'Ese usuario ya existe.';
  if (/requires-recent-login/.test(c)) return 'Por seguridad, vuelve a iniciar sesión y repite el cambio.';
  if (/permission-denied/.test(c)) return 'No tienes permiso para esta acción.';
  if (/operation-not-allowed/.test(c)) return 'Ese método de acceso no está activado en Firebase.';
  return e?.message || String(e);
}

// ---------------------------------------------------------------------------
// Sincronización del ABOGADO
// ---------------------------------------------------------------------------
let desuscribir = [];
const ultimo = new Map(); // ruta → json escrito/recibido (evita ecos)
function detener() { desuscribir.forEach((f) => f()); desuscribir = []; ultimo.clear(); }

const SIN_ASUNTOS = (d) => { const { asuntos, ...resto } = d; return resto; };
const LIMITE = 900_000;

/** Proyección para el portal del cliente: solo lo compartido. Nada de memoria, estrategia, escritos ni investigaciones. */
export function proyectar(a, d = db) {
  const ab = d.abogados.find((x) => x.id === a.abogadoId);
  const sinArchivo = (doc) => { const { archivo, texto, analisis, driveLink, driveId, ...r } = doc; if (doc.enlaceCliente) r.driveLink = doc.enlaceCliente; return { ...r, analisis: doc.analisis ? { explicacionCliente: doc.analisis.explicacionCliente || '' } : undefined }; };
  const p = {
    id: a.id, folio: a.folio, titulo: a.titulo, materia: a.materia, etapa: a.etapa, juzgado: a.juzgado, expediente: a.expediente, abogadoId: a.abogadoId, creado: a.creado,
    resumenCliente: a.resumenCliente || '', resumen: a.resumenCliente || '',
    cliente: { nombre: a.cliente.nombre, contacto: a.cliente.contacto, email: a.cliente.email || '', telefono: a.cliente.telefono || '' },
    eventos: a.eventos.filter((e) => e.visibleCliente),
    plazos: a.plazos.filter((x) => x.visibleCliente).map(({ id, descripcion, vence, cumplido, visibleCliente }) => ({ id, descripcion, vence, cumplido, visibleCliente })),
    documentos: a.documentos.filter((x) => x.visibleCliente || x.origen === 'cliente').map(sinArchivo),
    mensajes: a.mensajes, checklist: a.checklist, reuniones: a.reuniones || [], solicitudesReunion: a.solicitudesReunion || [], chatCliente: []
  };
  return {
    version: 1, despacho: { nombre: d.despacho.nombre }, abogados: ab ? [{ id: ab.id, nombre: ab.nombre, email: ab.email, rol: ab.rol }] : [],
    asuntos: [p], cotizaciones: d.cotizaciones.filter((c) => c.asuntoId === a.id && c.visibleCliente && c.estado !== 'borrador'),
    investigacionesLibres: [], revisionCartera: null, actividad: []
  };
}

async function escribir(ruta, obj) {
  let json = JSON.stringify(obj);
  if (json.length > LIMITE && obj.documentos) {
    // Expediente muy pesado: se guardan los documentos sin el archivo original (queda su análisis).
    json = JSON.stringify({ ...obj, documentos: obj.documentos.map(({ archivo, ...r }) => r) });
  }
  if (ultimo.get(ruta) === json) return;
  ultimo.set(ruta, json);
  const [col, id] = ruta.split('/');
  await F.setDoc(F.doc(fs, col, id), { json, actualizado: F.serverTimestamp() });
}

let cola = null;
function persistirAbogado(d) {
  clearTimeout(cola);
  cola = setTimeout(async () => {
    try {
      await escribir('despacho/estado', SIN_ASUNTOS(d));
      const vivos = new Set();
      for (const a of d.asuntos) {
        vivos.add(a.id);
        await escribir(`asuntos/${a.id}`, a);
        await escribir(`portal/${a.id}`, proyectar(a, d));
      }
      for (const ruta of [...ultimo.keys()]) {
        const [col, id] = ruta.split('/');
        if ((col === 'asuntos' || col === 'portal') && !vivos.has(id)) { ultimo.delete(ruta); await F.deleteDoc(F.doc(fs, col, id)).catch(() => {}); }
      }
      window.dispatchEvent(new CustomEvent('nube-estado', { detail: { ok: true } }));
    } catch (e) {
      console.error(e);
      window.dispatchEvent(new CustomEvent('nube-estado', { detail: { ok: false, error: errorNube(e) } }));
    }
  }, 350);
}

/** Carga el despacho desde la nube y deja escuchando cambios. Resuelve cuando hay datos. */
export async function iniciarAbogado(acceso, user) {
  await cargar();
  detener();
  usarNube(persistirAbogado);
  const estadoRef = F.doc(fs, 'despacho', 'estado');
  const [est, asuntos] = await Promise.all([F.getDoc(estadoRef), F.getDocs(F.collection(fs, 'asuntos'))]);
  let base;
  if (est.exists()) {
    base = JSON.parse(est.data().json);
    ultimo.set('despacho/estado', est.data().json);
  } else {
    base = SIN_ASUNTOS(despachoVacio());
  }
  base.asuntos = [];
  asuntos.forEach((s) => { base.asuntos.push(JSON.parse(s.data().json)); ultimo.set(`asuntos/${s.id}`, s.data().json); });
  // El abogado que entra siempre existe en el despacho.
  if (!base.abogados.some((x) => x.id === acceso.abogadoId)) base.abogados.push({ id: acceso.abogadoId, nombre: acceso.nombre || user.displayName || user.email, email: user.email, rol: 'Abogado', pin: '' });
  setDB(base, 'nube');
  persistirAbogado(db);

  // Cambios hechos por otros abogados u otras pestañas.
  desuscribir.push(F.onSnapshot(estadoRef, (s) => {
    if (!s.exists() || s.metadata.hasPendingWrites) return;
    const json = s.data().json; if (ultimo.get('despacho/estado') === json) return;
    ultimo.set('despacho/estado', json);
    setDB({ ...JSON.parse(json), asuntos: db.asuntos });
  }));
  desuscribir.push(F.onSnapshot(F.collection(fs, 'asuntos'), (qs) => {
    if (qs.metadata.hasPendingWrites) return;
    let cambio = false; const lista = [...db.asuntos];
    qs.docChanges().forEach((ch) => {
      const ruta = `asuntos/${ch.doc.id}`;
      if (ch.type === 'removed') { const i = lista.findIndex((a) => a.id === ch.doc.id); if (i >= 0 && ultimo.has(ruta)) { lista.splice(i, 1); ultimo.delete(ruta); cambio = true; } return; }
      const json = ch.doc.data().json; if (ultimo.get(ruta) === json) return;
      ultimo.set(ruta, json); cambio = true;
      const a = JSON.parse(json); const i = lista.findIndex((x) => x.id === a.id);
      if (i >= 0) lista[i] = a; else lista.push(a);
    });
    if (cambio) setDB({ ...db, asuntos: lista });
  }));
  // Bandeja de entrada del portal: lo que envían los clientes se integra al expediente.
  desuscribir.push(F.onSnapshot(F.collectionGroup(fs, 'entradas'), (qs) => {
    const nuevas = qs.docChanges().filter((c) => c.type === 'added');
    if (!nuevas.length) return;
    let aplicadas = 0;
    for (const ch of nuevas) {
      const e = ch.doc.data(); const asuntoId = ch.doc.ref.parent.parent.id;
      if (aplicarEntrada(asuntoId, e)) aplicadas++;
      F.deleteDoc(ch.doc.ref).catch(() => {});
    }
    if (aplicadas) { persistirAbogado(db); setDB(db); window.dispatchEvent(new CustomEvent('nube-entrada', { detail: { n: aplicadas } })); }
  }));
  return db;
}

const NOMBRE_CAMPO = { mensajes: 'Nuevo mensaje del cliente', solicitudesReunion: 'Solicitud de reunión del cliente', documentos: 'Documento enviado por el cliente' };
function aplicarEntrada(asuntoId, e) {
  const a = db.asuntos.find((x) => x.id === asuntoId); if (!a) return false;
  if (e.tipo === 'item' && NOMBRE_CAMPO[e.campo]) {
    const item = JSON.parse(e.json);
    a[e.campo] = a[e.campo] || [];
    if (a[e.campo].some((x) => x.id === item.id)) return false;
    if (!item || typeof item.id !== 'string') return false;
    if (e.campo === 'documentos') { item.origen = 'cliente'; item.pendiente = true; }
    if (e.campo === 'mensajes') { item.de = 'cliente'; item.leido = false; }
    a[e.campo].push(item);
    db.actividad.unshift({ id: uid('ac'), fecha: ahoraISO(), texto: `${NOMBRE_CAMPO[e.campo]} en ${a.folio}`, asuntoId });
    return true;
  }
  if (e.tipo === 'check') { const ck = (a.checklist || []).find((x) => x.id === e.id); if (!ck || ck.hecho) return false; ck.hecho = true; return true; }
  if (e.tipo === 'cotizacion') {
    const c = db.cotizaciones.find((x) => x.id === e.id);
    if (!c || c.estado !== 'enviada' || !['aceptada', 'rechazada'].includes(e.estado)) return false;
    c.estado = e.estado; c.historial = c.historial || [];
    c.historial.push({ fecha: e.fecha || ahoraISO(), texto: e.estado === 'aceptada' ? 'Aceptada por el cliente desde el portal' : 'Rechazada por el cliente desde el portal' });
    db.actividad.unshift({ id: uid('ac'), fecha: ahoraISO(), texto: `Cotización ${c.folio} ${e.estado} por el cliente`, asuntoId });
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Sincronización del CLIENTE: lee su portal y envía entradas
// ---------------------------------------------------------------------------
let baseCliente = null; // última proyección recibida
let pendientes = [];    // entradas enviadas aún no integradas por el despacho
const enviadas = new Set();

function armarCliente() {
  if (!baseCliente) return;
  const d = JSON.parse(JSON.stringify(baseCliente));
  const a = d.asuntos[0];
  for (const e of pendientes) {
    if (e.tipo === 'item') { const it = JSON.parse(e.json); a[e.campo] = a[e.campo] || []; if (!a[e.campo].some((x) => x.id === it.id)) a[e.campo].push(e.campo === 'documentos' ? { ...it, origen: 'cliente' } : it); }
    if (e.tipo === 'check') { const ck = (a.checklist || []).find((x) => x.id === e.id); if (ck) ck.hecho = true; }
    if (e.tipo === 'cotizacion') { const c = d.cotizaciones.find((x) => x.id === e.id); if (c && c.estado === 'enviada') c.estado = e.estado; }
  }
  setDB(d);
}

function persistirCliente(d) {
  if (!baseCliente) return;
  const a = d.asuntos[0]; const b = baseCliente.asuntos[0];
  const ref = F.collection(fs, 'portal', a.id, 'entradas');
  const nuevas = [];
  for (const campo of ['mensajes', 'solicitudesReunion', 'documentos']) {
    const ids = new Set((b[campo] || []).map((x) => x.id));
    for (const it of a[campo] || []) {
      if (!it.id || ids.has(it.id) || enviadas.has(it.id)) continue;
      let item = { ...it };
      if (item.archivo && item.archivo.length > 700_000) { delete item.archivo; item.nota = 'Archivo demasiado grande para el portal; envíalo por correo a tu abogado.'; }
      nuevas.push({ docId: it.id, data: { tipo: 'item', campo, json: JSON.stringify(item), fecha: ahoraISO(), por: usuarioActual()?.email || '' } });
    }
  }
  for (const ck of a.checklist || []) {
    const o = (b.checklist || []).find((x) => x.id === ck.id); const clave = `ck:${ck.id}`;
    if (o && !o.hecho && ck.hecho && !enviadas.has(clave)) nuevas.push({ docId: clave.replace(/:/g, '_'), clave, data: { tipo: 'check', id: ck.id, fecha: ahoraISO(), por: usuarioActual()?.email || '' } });
  }
  for (const c of d.cotizaciones) {
    const orig = baseCliente.cotizaciones.find((x) => x.id === c.id);
    const clave = `cot:${c.id}:${c.estado}`;
    if (orig && orig.estado === 'enviada' && c.estado !== orig.estado && !enviadas.has(clave)) nuevas.push({ docId: clave.replace(/:/g, '_'), clave, data: { tipo: 'cotizacion', id: c.id, estado: c.estado, fecha: ahoraISO(), por: usuarioActual()?.email || '' } });
  }
  for (const n of nuevas) {
    enviadas.add(n.clave || n.docId);
    F.setDoc(F.doc(ref, n.docId), n.data).catch((e) => { enviadas.delete(n.clave || n.docId); window.dispatchEvent(new CustomEvent('nube-estado', { detail: { ok: false, error: errorNube(e) } })); });
  }
}

export async function iniciarCliente(acceso) {
  await cargar();
  detener();
  usarNube(persistirCliente);
  const ref = F.doc(fs, 'portal', acceso.asuntoId);
  const s = await F.getDoc(ref);
  if (!s.exists()) throw new Error('Tu abogado aún no publica tu asunto en el portal.');
  baseCliente = JSON.parse(s.data().json);
  armarCliente();
  desuscribir.push(F.onSnapshot(ref, (x) => { if (!x.exists()) return; baseCliente = JSON.parse(x.data().json); armarCliente(); }));
  desuscribir.push(F.onSnapshot(F.collection(ref, 'entradas'), (qs) => { pendientes = qs.docs.map((d) => d.data()); armarCliente(); }));
  return db;
}

// ---------------------------------------------------------------------------
// Administración de accesos (solo abogados)
// ---------------------------------------------------------------------------
export async function listarAccesos() {
  await cargar();
  const qs = await F.getDocs(F.collection(fs, 'accesos'));
  return qs.docs.map((d) => ({ correo: d.id, ...d.data() }));
}

/**
 * Da acceso. Con `usuario` + `contrasena` crea la cuenta de usuario (sin cerrar la sesión actual);
 * con `correoGoogle` autoriza esa cuenta de Google. Pueden darse ambos.
 */
export async function crearAcceso({ rol, asuntoId, nombre, usuario, contrasena, correoGoogle, abogadoId }) {
  await cargar();
  const base = { rol, nombre: nombre || '', alta: ahoraISO(), ...(rol === 'cliente' ? { asuntoId } : { abogadoId: abogadoId || 'ab_' + Math.random().toString(36).slice(2, 10) }) };
  const hechos = [];
  if (usuario) {
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw new Error('El usuario debe tener de 3 a 30 caracteres: letras minúsculas, números, punto, guion.');
    const correo = correoDeUsuario(usuario);
    // App secundaria para crear la cuenta sin sacar al abogado de su sesión.
    const sec = F.getApps().find((x) => x.name === 'altas') || F.initializeApp(FIREBASE, 'altas');
    const auth2 = F.getAuth(sec);
    const cred = await F.createUserWithEmailAndPassword(auth2, correo, contrasena);
    await F.updateProfile(cred.user, { displayName: nombre || usuario });
    await F.signOut(auth2);
    await F.setDoc(F.doc(fs, 'accesos', correo), { ...base, uid: cred.user.uid, usuario });
    hechos.push(`usuario «${usuario}»`);
  }
  if (correoGoogle) {
    const c = correoGoogle.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) throw new Error('Correo de Google inválido.');
    await F.setDoc(F.doc(fs, 'accesos', c), { ...base, google: true });
    hechos.push(`Google ${c}`);
  }
  return hechos;
}
export async function quitarAcceso(correo) { await cargar(); await F.deleteDoc(F.doc(fs, 'accesos', correo)); }

// Ajustes del despacho compartidos entre los equipos de los abogados (API key incluida).
export async function leerAjustesNube() { await cargar(); const s = await F.getDoc(F.doc(fs, 'privado', 'ajustes')).catch(() => null); return s?.exists() ? s.data() : null; }
export async function guardarAjustesNube(a) { await cargar(); await F.setDoc(F.doc(fs, 'privado', 'ajustes'), { ...a, actualizado: ahoraISO() }); }
