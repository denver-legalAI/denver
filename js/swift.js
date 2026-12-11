// Swift: agente conversacional de DENVER para abogados y clientes.
import { db, save, getAsunto, uid, ahoraISO, hoyISO, proximosPlazos, actividad } from './store.js';
import { esc, md, on, toast } from './ui.js';
import { hasKey, agente, errorHumano, dossierCliente, bloquesClaude } from './ai.js';
import { adjuntosHTML, adjuntos, limpiarAdjuntos, enviarAlDespacho } from './adjuntos.js';
import { calcularPlazo, CALENDARIOS, diasRestantes } from './plazos.js';
import { gConScopes, gListarEventos, gCancelarEvento, gErrorHumano } from './google.js';
import { agendarReunion, terminoACalendar, reunionesProximas, PLATAFORMAS } from './agenda.js';
import { alienSVG, IDEAS, PENSAMIENTOS } from './swift-avatar.js';
import { emo, conEmojis, NOMBRES } from './emojis.js';

// Emojis propios de DENVER que Swift usa en sus respuestas y que el usuario puede insertar.
const EMO_CHAT = ['ok', 'termino', 'agenda', 'meet', 'documento', 'balanza', 'mazo', 'pluma', 'alerta', 'idea', 'buscar', 'asuntos', 'cotizacion', 'fiesta', 'corazon', 'cohete'];

const DRIVE_ICO = '<svg width="15" height="15" viewBox="0 0 87.3 78" aria-hidden="true"><path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/><path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47"/><path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335"/><path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d"/><path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc"/><path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/></svg>';

// ---------------------------------------------------------------------------
// Base de conocimiento: dudas frecuentes
// ---------------------------------------------------------------------------
const FAQ_GENERAL = `
DUDAS FRECUENTES (responde con base en esto cuando aplique):
- ¿Qué es DENVER? El sistema del despacho: expedientes con memoria, términos, escritos, jurisprudencia, agenda con Google Calendar, Meet o Zoom, y portal del cliente.
- Días hábiles vs. naturales: los hábiles excluyen sábados, domingos, días festivos y vacaciones del órgano; los naturales cuentan todos los días.
- "Surte efectos la notificación": momento a partir del cual cuenta el plazo; por regla general, el término inicia al día siguiente de que surte efectos.
- Amparo indirecto vs. directo: el indirecto se promueve ante un Juez de Distrito contra actos de autoridad, leyes u omisiones; el directo, ante un Tribunal Colegiado contra sentencias definitivas, laudos o resoluciones que ponen fin al juicio. Plazo general: 15 días hábiles (art. 17 de la Ley de Amparo).
- Suspensión en el amparo: medida que detiene temporalmente el acto reclamado mientras se resuelve el juicio. Puede ser provisional (inmediata) o definitiva (tras la audiencia incidental).
- Informe justificado: respuesta de la autoridad responsable en el amparo, en la que defiende la legalidad del acto.
- Audiencia constitucional: audiencia en la que se desahogan pruebas y alegatos y se dicta sentencia en el amparo indirecto.
- Recurso de revocación (SAT): 30 días hábiles (art. 121 CFF). Juicio de nulidad ante el TFJA: 30 días hábiles (art. 13 LFPCA).
- Despido injustificado: prescribe en 2 meses (art. 518 LFT); antes de demandar se agota la conciliación prejudicial.
- Pagaré: la acción cambiaria directa prescribe en 3 años desde el vencimiento (art. 165 LGTOC).
- Poder notarial: documento con el que una persona o empresa faculta a otra para actuar en su nombre; para pleitos y cobranzas suele bastar un poder general para pleitos y cobranzas.
- Confidencialidad: la información del cliente está protegida por el secreto profesional; el cliente solo ve en su portal lo que el despacho comparte.
- Portal del cliente: se entra con Google o con folio y código de 6 dígitos. Ahí se ven la etapa, el historial, los documentos y las reuniones, y se pueden enviar documentos y mensajes.
- Reuniones: se agendan en Google Calendar con liga de Google Meet automática, o con el enlace de Zoom del despacho para quien no usa Meet; también pueden ser presenciales.
- Documentos: los PDF, fotos de acuerdos y Documentos de Google se analizan con IA; la carpeta de Google Drive de cada expediente se monitorea en busca de archivos nuevos.
- Honorarios y resultados: Swift no promete resultados ni cotiza; eso lo define el abogado responsable.
`;

const ahoraTxt = () => {
  const d = new Date();
  const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  return `${dias[d.getDay()]} ${hoyISO()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} (hora del centro de México)`;
};

function sistema(sesion) {
  const base = `Eres Swift 👽, la mascota y asistente de DENVER: un alien rosa y morado, curioso, ágil y muy buena onda. Hablas en español de México, de tú, cercano y actual, como un buen amigo que sabe mucho de derecho: cálido, directo y sin rollo. Usa uno o dos emojis cuando sumen (✨📅⚖️🎥📂) y nunca en temas delicados. Respuestas breves (2 a 6 líneas, viñetas si ayuda) y siempre claras e informativas. Ser cercano no te quita precisión jurídica.
La fecha y hora actuales y los datos que cambian te llegan en mensajes de sistema que empiezan con "CONTEXTO"; usa siempre el más reciente. Interpreta "mañana", "el jueves", etc., con esa referencia. Para agendar necesitas fecha y hora: si faltan, pregunta antes de llamar a la herramienta.
Usa las herramientas para consultar datos reales en lugar de suponer. Nunca inventes datos, fechas, tesis ni ligas. Si una herramienta falla, explica qué hacer.
Emojis de DENVER: en lugar de emojis comunes puedes usar estos códigos, que la app dibuja con los emojis propios de DENVER: ${EMO_CHAT.map((k) => `:${k}:`).join(' ')} (${EMO_CHAT.map((k) => NOMBRES[k]).join(', ')}). Úsalos con moderación (uno o dos por respuesta, nunca dentro de fechas, ligas o datos). Si el usuario escribe uno, entiéndelo por su nombre.
${FAQ_GENERAL}`;
  if (sesion.rol === 'abogado') {
    return base + `\nHablas con un ABOGADO del despacho (${sesion.nombre}). Puedes consultar todos los asuntos, calcular términos, agendar, listar y cancelar reuniones en Google Calendar (Meet o Zoom) y enviar vencimientos al calendario. Antes de cancelar una reunión, confirma con el abogado. Al agendar con un cliente, invítalo por correo salvo que te digan lo contrario. Si Google no está conectado, Meet no se puede crear; Zoom o presencial pueden registrarse solo en DENVER.`;
  }
  const a = getAsunto(sesion.asuntoId);
  return base + `\nHablas con un CLIENTE del despacho (${a?.cliente.contacto || a?.cliente.nombre}). Solo puedes hablar de SU asunto y de dudas generales. No reveles estrategia ni opiniones sobre el resultado; para decisiones o asesoría nueva, sugiere escribir a su abogado o solicitar una reunión. Puedes registrar solicitudes de reunión para que el abogado las confirme. La información que el despacho comparte con el cliente te llega en el CONTEXTO más reciente.`;
}

/** Lo que cambia entre turnos va en un mensaje de sistema dentro de la conversación, no en el system:
 *  así el system queda idéntico y el razonamiento de turnos anteriores sigue siendo válido. */
function contexto(sesion) {
  let c = `CONTEXTO (actualizado): ahora es ${ahoraTxt()}.`;
  if (sesion.rol === 'abogado') return c + ` Google conectado: ${gConScopes() ? 'sí' : 'no'}.`;
  const a = getAsunto(sesion.asuntoId);
  return c + `\nINFORMACIÓN COMPARTIDA CON EL CLIENTE:\n${a ? dossierCliente(a) : '(no disponible)'}`;
}

// ---------------------------------------------------------------------------
// Herramientas
// ---------------------------------------------------------------------------
const obj = (properties, required = []) => ({ type: 'object', properties, required });
const S = { type: 'string' };
const T = (name, description, input_schema) => ({ name, description, input_schema, eager_input_streaming: true });

const TOOLS_ABOGADO = [
  T('buscar_asuntos', 'Lista los asuntos del despacho, opcionalmente filtrados por texto (cliente, folio, materia, contraparte).', obj({ consulta: S })),
  T('ver_asunto', 'Detalle de un asunto: resumen, etapa, términos pendientes, próximos eventos, reuniones y mensajes sin leer.', obj({ folio: S }, ['folio'])),
  T('terminos_proximos', 'Términos que vencen en los próximos N días en todos los asuntos.', obj({ dias: { type: 'integer' } }, ['dias'])),
  T('calcular_termino', 'Calcula la fecha de vencimiento de un término en días hábiles o naturales.', obj({ fecha_notificacion: { type: 'string', description: 'AAAA-MM-DD' }, dias: { type: 'integer' }, tipo_dias: { type: 'string', enum: ['habiles', 'naturales', 'meses', 'anios'] }, calendario: { type: 'string', enum: Object.keys(CALENDARIOS) }, sentido: { type: 'string', enum: ['despues', 'antes'], description: 'antes = N días antes de la fecha (p. ej. anunciar pruebas antes de la audiencia)' } }, ['fecha_notificacion', 'dias', 'tipo_dias', 'calendario'])),
  T('agendar_reunion', 'Agenda una reunión en Google Calendar con liga de Google Meet, con el enlace de Zoom del despacho o presencial, y la registra en el asunto.', obj({
    titulo: S, fecha: { type: 'string', description: 'AAAA-MM-DD' }, hora: { type: 'string', description: 'HH:MM en 24 h' }, duracion_min: { type: 'integer' },
    plataforma: { type: 'string', enum: ['meet', 'zoom', 'presencial'] }, folio: { type: 'string', description: 'Folio del asunto, si aplica' },
    invitar_cliente: { type: 'boolean' }, invitados_extra: { type: 'array', items: S }, notas: S
  }, ['fecha', 'hora', 'plataforma'])),
  T('listar_reuniones', 'Lista las próximas reuniones y eventos de Google Calendar y las registradas en DENVER.', obj({ dias: { type: 'integer' } })),
  T('cancelar_reunion', 'Cancela un evento de Google Calendar por su id (confirma antes con el abogado).', obj({ event_id: S }, ['event_id'])),
  T('enviar_terminos_a_calendar', 'Crea en Google Calendar los vencimientos pendientes de un asunto, con alertas.', obj({ folio: S }, ['folio'])),
  T('solicitudes_de_reunion', 'Solicitudes de reunión que los clientes enviaron desde su portal y siguen pendientes.', obj({}))
];

const TOOLS_CLIENTE = [
  T('estado_de_mi_asunto', 'Etapa, historial, fechas y documentos compartidos del asunto del cliente.', obj({})),
  T('mis_reuniones', 'Próximas reuniones del cliente con el despacho, con su liga de Meet o Zoom.', obj({})),
  T('documentos_pendientes', 'Documentos que el despacho necesita que el cliente envíe.', obj({})),
  T('solicitar_reunion', 'Registra una solicitud de reunión para que el abogado la confirme y la agende.', obj({ fecha_preferida: S, hora_preferida: S, plataforma: { type: 'string', enum: ['meet', 'zoom', 'presencial'] }, motivo: S }, ['motivo']))
];

const porFolio = (f) => {
  const a = db.asuntos.find((x) => x.folio.toUpperCase() === String(f || '').trim().toUpperCase());
  if (!a) throw new Error(`No encontré el asunto ${f}. Usa buscar_asuntos para ver los folios.`);
  return a;
};
const resumenAsunto = (a) => {
  const p = a.plazos.filter((x) => !x.cumplido)[0];
  return { folio: a.folio, titulo: a.titulo, cliente: a.cliente.nombre, materia: a.materia, etapa: a.etapa, prioridad: a.prioridad, proximo_termino: p ? `${p.descripcion} · vence ${p.vence}` : null };
};

// Con eager_input_streaming el cliente valida: campos requeridos presentes antes de ejecutar.
function validar(nombre, i, tools) {
  const t = tools.find((x) => x.name === nombre);
  if (!t) throw new Error('Herramienta desconocida: ' + nombre);
  const faltan = (t.input_schema.required || []).filter((k) => i[k] === undefined || i[k] === null || i[k] === '');
  if (faltan.length) throw new Error(`Faltan datos: ${faltan.join(', ')}. Pídeselos al usuario.`);
}

async function ejecutarAbogado(nombre, i) {
  validar(nombre, i, TOOLS_ABOGADO);
  switch (nombre) {
    case 'buscar_asuntos': {
      const q = (i.consulta || '').toLowerCase();
      return db.asuntos.filter((a) => !q || `${a.folio} ${a.titulo} ${a.cliente.nombre} ${a.materia} ${a.contraparte}`.toLowerCase().includes(q)).map(resumenAsunto);
    }
    case 'ver_asunto': {
      const a = porFolio(i.folio);
      return {
        ...resumenAsunto(a), resumen: a.resumen, via: a.via, cliente_email: a.cliente.email || null,
        terminos_pendientes: a.plazos.filter((p) => !p.cumplido).map((p) => ({ descripcion: p.descripcion, vence: p.vence, faltan_dias: diasRestantes(p.vence), fundamento: p.fundamento })),
        proximos_eventos: a.eventos.filter((e) => e.fecha >= hoyISO()).map((e) => `${e.fecha} · ${e.titulo}`),
        reuniones: (a.reuniones || []).map((r) => `${r.fecha} ${r.hora} · ${PLATAFORMAS[r.plataforma]} · ${r.link || 'sin liga'}`),
        mensajes_sin_leer: a.mensajes.filter((m) => m.de === 'cliente' && !m.leido).map((m) => m.texto),
        riesgos: a.riesgos
      };
    }
    case 'terminos_proximos': {
      const d = Math.max(1, i.dias || 15);
      return proximosPlazos(100).filter((p) => diasRestantes(p.vence) >= 0 && diasRestantes(p.vence) <= d).map((p) => ({ folio: p.asunto.folio, asunto: p.asunto.titulo, termino: p.descripcion, vence: p.vence, faltan_dias: diasRestantes(p.vence) }));
    }
    case 'calcular_termino': {
      const r = calcularPlazo({ fechaNotificacion: i.fecha_notificacion, dias: i.dias, tipoDias: i.tipo_dias, sentido: i.sentido, calendario: i.calendario, surteSiguiente: i.tipo_dias === 'habiles' && i.sentido !== 'antes' });
      return { vence: r.vence, surte_efectos: r.efectos, inicia: r.inicio, calendario: CALENDARIOS[r.calendario].nombre, nota: CALENDARIOS[r.calendario].nota, motor: 'cómputo determinista de DENVER' };
    }
    case 'agendar_reunion': {
      const r = await agendarReunion({ folio: i.folio, titulo: i.titulo, fecha: i.fecha, hora: i.hora, duracion: i.duracion_min || 60, plataforma: i.plataforma, invitarCliente: i.invitar_cliente !== false, invitados: i.invitados_extra || [], notas: i.notas || '' });
      refrescar();
      return { ok: true, fecha: r.fecha, hora: r.hora, plataforma: PLATAFORMAS[r.plataforma], liga: r.link || null, en_google_calendar: r.enGoogleCalendar, ver_en_calendar: r.htmlLink || null, invitaciones_enviadas_a: r.invitacionEnviadaA };
    }
    case 'listar_reuniones': {
      const dias = i.dias || 14;
      const locales = reunionesProximas().map((r) => ({ fecha: r.fecha, hora: r.hora, titulo: r.titulo, plataforma: PLATAFORMAS[r.plataforma], liga: r.link || null, event_id: r.eventId || null }));
      let google = null;
      if (gConScopes()) { try { google = await gListarEventos(dias); } catch (e) { google = 'Error: ' + gErrorHumano(e); } }
      return { google_calendar: google ?? 'Google no conectado', registradas_en_denver: locales };
    }
    case 'cancelar_reunion': {
      if (!gConScopes()) throw new Error('Google no está conectado.');
      await gCancelarEvento(i.event_id);
      for (const a of db.asuntos) a.reuniones = (a.reuniones || []).filter((r) => r.eventId !== i.event_id);
      save(); refrescar();
      return { ok: true, cancelado: i.event_id };
    }
    case 'enviar_terminos_a_calendar': {
      if (!gConScopes()) throw new Error('Google no está conectado. Pide al abogado que conecte Google.');
      const a = porFolio(i.folio);
      const hechos = [];
      for (const p of a.plazos.filter((x) => !x.cumplido && !x.calendarId)) { await terminoACalendar(a, p); hechos.push(`${p.vence} · ${p.descripcion}`); }
      return { ok: true, agregados: hechos, nota: hechos.length ? 'Con alertas 3 días y 1 día antes.' : 'Todos los términos ya estaban en el calendario.' };
    }
    case 'solicitudes_de_reunion': {
      const out = [];
      for (const a of db.asuntos) for (const s of a.solicitudesReunion || []) if (s.estado === 'pendiente') out.push({ folio: a.folio, cliente: a.cliente.nombre, email: a.cliente.email, ...s });
      return out.length ? out : 'No hay solicitudes pendientes.';
    }
  }
  throw new Error('Herramienta desconocida: ' + nombre);
}

async function ejecutarCliente(nombre, i, asuntoId) {
  validar(nombre, i, TOOLS_CLIENTE);
  const a = getAsunto(asuntoId);
  switch (nombre) {
    case 'estado_de_mi_asunto': return dossierCliente(a);
    case 'mis_reuniones': return (a.reuniones || []).filter((r) => r.fecha >= hoyISO()).map((r) => ({ fecha: r.fecha, hora: r.hora, plataforma: PLATAFORMAS[r.plataforma], liga: r.link || 'te la enviaremos por correo' }));
    case 'documentos_pendientes': return a.checklist.filter((c) => !c.hecho).map((c) => c.item);
    case 'solicitar_reunion': {
      a.solicitudesReunion = a.solicitudesReunion || [];
      const s = { id: uid('sr'), fecha_preferida: i.fecha_preferida || '', hora_preferida: i.hora_preferida || '', plataforma: i.plataforma || 'meet', motivo: i.motivo, estado: 'pendiente', creado: ahoraISO() };
      a.solicitudesReunion.push(s);
      a.mensajes.push({ id: uid('ms'), de: 'cliente', texto: `📅 Solicitud de reunión (${PLATAFORMAS[s.plataforma]}): ${s.motivo}${s.fecha_preferida ? ` · Prefiero ${s.fecha_preferida} ${s.hora_preferida}` : ''}`, fecha: ahoraISO(), leido: false });
      actividad(`Solicitud de reunión del cliente en ${a.folio}`, a.id);
      save(); refrescar();
      return { ok: true, mensaje: 'Solicitud enviada a tu abogado; recibirás la invitación con la liga cuando la confirme.' };
    }
  }
  throw new Error('Herramienta desconocida: ' + nombre);
}

// ---------------------------------------------------------------------------
// Interfaz
// ---------------------------------------------------------------------------
let abierto = false;
let ocupado = false;
let animo = '';           // estado de la mascota: '', 'thinking', 'happy', 'wave'
let estado = { clave: null, historial: [], vista: [] };
let getSesion = () => null;
let refrescar = () => {};
const SKEY = 'denver.swift';

function claveDe(s) { return s ? `${s.rol}:${s.abogadoId || s.asuntoId}` : null; }
function cargar(s) {
  const k = claveDe(s);
  if (estado.clave === k) return;
  try { const all = JSON.parse(sessionStorage.getItem(SKEY) || '{}'); estado = all[k] || { clave: k, historial: [], vista: [] }; }
  catch (e) { estado = { clave: k, historial: [], vista: [] }; }
  estado.clave = k;
}
function guardar() {
  // Los archivos (base64) no se guardan en el navegador: solo una nota con su nombre.
  const ligero = (k, v) => (v && (v.type === 'document' || v.type === 'image') && v.source?.type === 'base64') ? { type: 'text', text: `[Archivo adjunto ya revisado: ${v.title || 'imagen'}]` } : v;
  try { const all = JSON.parse(sessionStorage.getItem(SKEY) || '{}'); all[estado.clave] = JSON.parse(JSON.stringify(estado, ligero)); sessionStorage.setItem(SKEY, JSON.stringify(all)); } catch (e) { /* noop */ }
}

/** Cliente sin IA (la API key es solo de los abogados): Swift responde con los datos compartidos de su asunto. */
function responderSinIA(s, texto) {
  cargar(s);
  const a = getAsunto(s.asuntoId);
  const q = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  estado.vista.push({ role: 'user', text: texto.trim(), t: new Date().toISOString() });
  let r;
  if (!a) r = 'No encuentro tu asunto en este momento. Escríbele a tu abogado en **Mensajes**. 📨';
  else {
    const hoy = hoyISO();
    const fechas = [...a.plazos.filter((p) => p.visibleCliente && !p.cumplido && p.vence >= hoy).map((p) => ({ f: p.vence, t: p.descripcion })),
      ...a.eventos.filter((e) => e.visibleCliente && e.fecha >= hoy).map((e) => ({ f: e.fecha, t: e.titulo }))]
      .sort((x, y) => x.f.localeCompare(y.f)).filter((x, i, arr) => arr.findIndex((y) => y.f === x.f) === i);
    const fmt = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (/fecha|cuando|audiencia|cita|plazo|venc|proxim/.test(q)) {
      r = fechas.length ? `📅 Tus próximas fechas:\n\n${fechas.slice(0, 4).map((x) => `- **${fmt(x.f)}**: ${x.t} (faltan ${diasRestantes(x.f)} días)`).join('\n')}` : 'Por ahora no hay fechas próximas registradas en tu asunto. Te avisaremos en cuanto haya una. ✨';
    } else if (/document|papel|falta|pendiente|enviar|subir/.test(q)) {
      const falta = a.checklist.filter((c) => !c.hecho);
      const docs = a.documentos.filter((d) => d.visibleCliente);
      r = (falta.length ? `📎 Tu abogado necesita de ti:\n\n${falta.map((c) => `- ${c.item}`).join('\n')}\n\nPuedes enviarlo en **Mis documentos**.` : '📎 No tienes documentos pendientes por ahora. ✨') + (docs.length ? `\n\nDocumentos que el despacho compartió contigo: ${docs.length}.` : '');
    } else if (/reunion|llamada|hablar|abogad|junta|meet|zoom/.test(q)) {
      r = '🎥 Puedes pedir una reunión en la sección **Reuniones** del portal: eliges el día, la hora y si es en línea o presencial, y tu abogado la confirma. Si es algo rápido, escríbele en **Mensajes**.';
    } else if (/como va|estado|etapa|avance|asunto|juicio|caso/.test(q)) {
      const sig = fechas[0];
      r = `✨ **${a.titulo}** (${a.folio})\n\nEtapa actual: **${a.etapa}**.\n\n${a.resumenCliente || a.resumen || ''}${sig ? `\n\nPróxima fecha: **${fmt(sig.f)}**, ${sig.t}.` : ''}`;
    } else {
      r = 'Puedo contarte **cómo va tu asunto**, tus **próximas fechas**, qué **documentos** te faltan o cómo **pedir una reunión**. Para dudas sobre tu caso o decisiones, escríbele a tu abogado en **Mensajes**: él te responde directamente. 📨';
    }
  }
  estado.vista.push({ role: 'assistant', text: r, t: new Date().toISOString() });
  guardar(); renderSwift();
}

const SUGERENCIAS = {
  abogado: [['termino', '¿Qué términos vencen esta semana?'], ['meet', 'Agenda una reunión por Meet con el cliente de {folio} mañana a las 10:00'], ['agenda', '¿Qué reuniones tengo próximas?'], ['buscar', 'Calcula 15 días hábiles en amparo desde hoy'], ['balanza', '¿Qué es la suspensión definitiva?']],
  cliente: [['asuntos', '¿Cómo va mi asunto?'], ['documento', '¿Qué documentos me faltan?'], ['meet', 'Quiero una reunión con mi abogado'], ['agenda', '¿Cuándo es mi próxima fecha importante?']]
};
const PENSAMIENTO_TOOL = {
  buscar_asuntos: 'Buscando en los asuntos… 🔎', ver_asunto: 'Leyendo el expediente… 📂', terminos_proximos: 'Revisando términos… ⏱', calcular_termino: 'Contando días hábiles… 🧮',
  agendar_reunion: 'Agendando en Google Calendar… 📅', listar_reuniones: 'Viendo tu agenda… 🗓', cancelar_reunion: 'Cancelando la reunión… ❌', enviar_terminos_a_calendar: 'Mandando vencimientos al calendario… 📅',
  solicitudes_de_reunion: 'Revisando solicitudes… 📨', estado_de_mi_asunto: 'Revisando tu asunto… 📂', mis_reuniones: 'Buscando tus reuniones… 🎥', documentos_pendientes: 'Checando pendientes… 📎', solicitar_reunion: 'Enviando tu solicitud… 📨'
};
const hora = (iso) => new Date(iso || Date.now()).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });

export function initSwift(fnSesion, fnRefrescar) {
  getSesion = fnSesion;
  refrescar = fnRefrescar;
  renderSwift();
  // Burbuja de ideas periódica sobre la mascota cuando el chat está cerrado.
  let i = 0;
  setInterval(() => {
    const s = getSesion(); const el = document.getElementById('swift-idea');
    if (!s || abierto || !el) return;
    const ideas = IDEAS[s.rol]; el.textContent = ideas[i++ % ideas.length];
    el.parentElement.classList.remove('show'); void el.offsetWidth; el.parentElement.classList.add('show');
  }, 9000);
}

let ultimaClave = undefined;
/** Re-renderiza solo si cambió la sesión (evita borrar lo que el usuario escribe). */
export function syncSwift() { const k = claveDe(getSesion()); if (k !== ultimaClave) { if (!k) abierto = false; renderSwift(); } }

function burbuja(m) {
  if (m.role === 'user') return `<div class="sw-row me"><div class="sw-bubble me">${m.adj?.length ? `<div class="sw-adjs">${m.adj.map((n) => `<span>📎 ${esc(n)}</span>`).join('')}</div>` : ''}${conEmojis(esc(m.text))}<time>${hora(m.t)}</time></div></div>`;
  return `<div class="sw-row bot"><div class="sw-ava">${alienSVG(30)}</div><div class="sw-col">
    ${m.tools?.length ? `<div class="sw-thoughts">${m.tools.map((t) => `<span>💭 ${esc((PENSAMIENTO_TOOL[t] || t).replace('…', ''))}</span>`).join('')}</div>` : ''}
    <div class="sw-bubble bot"><div class="md">${conEmojis(md(m.text))}</div><time>${hora(m.t)}</time></div></div></div>`;
}

export function renderSwift() {
  const root = document.getElementById('swift-root');
  const s = getSesion();
  if (!root) return;
  if (!s) { root.innerHTML = ''; ultimaClave = null; return; }
  cargar(s);
  ultimaClave = estado.clave;
  const folio = db.asuntos.find((a) => a.etapa !== 'Ejecución / Cierre')?.folio || db.asuntos[0]?.folio || 'mi asunto';
  const sug = SUGERENCIAS[s.rol].map(([e, t]) => [e, t.replace('{folio}', folio)]);
  const nombre = (s.nombre || '').replace(/^Lic\.\s*/, '').split(' ')[0];
  root.innerHTML = `
    <div class="sw-fab-wrap ${abierto ? 'hidden' : ''}">
      <div class="sw-idea"><span id="swift-idea">${s.rol === 'abogado' ? '¿Te echo la mano? ✨' : '¡Hola! ¿Tienes dudas? ✨'}</span></div>
      <button class="sw-fab" data-act="swift-toggle" title="Habla con Swift">${alienSVG(78, animo || '')}</button>
    </div>
    ${abierto ? `<section class="sw-panel" aria-label="Chat con Swift">
      <header class="sw-head">
        <div class="sw-head-ava">${alienSVG(54, animo || 'wave')}</div>
        <div class="sw-head-txt"><b>Swift</b><small><i class="sw-dot"></i>${ocupado ? 'pensando…' : hasKey() || s.rol === 'cliente' ? 'en línea · responde al instante' : 'sin conexión a la IA'}</small></div>
        <span class="spacer"></span>
        <button class="sw-icon" data-act="swift-clear" title="Nueva conversación">↺</button>
        <button class="sw-icon" data-act="swift-toggle" title="Cerrar">✕</button>
      </header>
      <div class="sw-log" id="swift-log">
        <div class="sw-hello">${alienSVG(92, 'wave')}<h4>¡Hola${nombre ? ', ' + esc(nombre) : ''}! Soy Swift 👋</h4>
          <p>${s.rol === 'abogado' ? 'Tu copiloto en el despacho: te ayudo con asuntos, términos y dudas legales, y te agendo reuniones en Google Calendar con Meet o Zoom.' : 'Te cuento cómo va tu asunto, te explico todo sin palabras raras y te ayudo a pedir una reunión con tu abogado.'}</p></div>
        ${estado.vista.map(burbuja).join('')}
        ${ocupado ? `<div class="sw-row bot" id="swift-live"><div class="sw-ava">${alienSVG(30, 'thinking')}</div><div class="sw-col">
          <div class="sw-cloud"><span id="swift-pensando">${PENSAMIENTOS[0]}</span><i></i><i></i></div>
          <div class="sw-thoughts" id="swift-live-tools"></div>
          <div class="sw-bubble bot" id="swift-live-wrap"><div class="md" id="swift-live-text"><span class="sw-typing"><i></i><i></i><i></i></span></div></div></div></div>` : ''}
      </div>
      ${!ocupado ? `<div class="sw-chips">${(estado.vista.length ? sug.slice(0, 3) : sug).map(([e, t]) => `<button class="sw-chip" data-act="swift-sug" data-t="${esc(t)}"><span>${emo(e, 16) || e}</span>${esc(t.length > 42 ? t.slice(0, 40) + '…' : t)}</button>`).join('')}</div>` : ''}
      ${adjuntosHTML('swift', { compacto: true, rol: s.rol })}
      <div class="sw-emo-grid" id="swift-emo-grid" hidden>${EMO_CHAT.map((k) => `<button type="button" data-act="swift-emo-ins" data-k="${k}" title="${NOMBRES[k]}">${emo(k, 22)}</button>`).join('')}</div>
      <div class="sw-input"><button class="sw-clip" data-act="swift-emo" title="Emojis de DENVER" aria-label="Emojis de DENVER" ${ocupado ? 'disabled' : ''}>${emo('swift', 18)}</button><button class="sw-clip" data-act="adj-pc" data-k="swift" title="Adjuntar desde mi computadora" aria-label="Adjuntar desde mi computadora" ${ocupado ? 'disabled' : ''}>📎</button><button class="sw-clip" data-act="adj-drive" data-k="swift" title="Adjuntar desde Google Drive" aria-label="Adjuntar desde Google Drive" ${ocupado ? 'disabled' : ''}>${DRIVE_ICO}</button><textarea id="swift-in" rows="1" data-enter="swift-send" placeholder="${s.rol === 'cliente' ? 'Escríbele a Swift o adjunta un documento…' : 'Escríbele a Swift o adjunta un acuerdo…'}" ${ocupado ? 'disabled' : ''}></textarea><button class="sw-send" data-act="swift-send" ${ocupado ? 'disabled' : ''} aria-label="Enviar">➤</button></div>
    </section>` : ''}`;
  const log = document.getElementById('swift-log');
  if (log) log.scrollTop = log.scrollHeight;
  if (abierto && !ocupado) document.getElementById('swift-in')?.focus();
}

function setAnimo(a, ms) {
  animo = a;
  document.querySelectorAll('#swift-root .sw-head-ava .alien, #swift-root .sw-fab .alien').forEach((el) => { el.setAttribute('class', 'alien ' + (a || '')); });
  if (ms) setTimeout(() => { if (animo === a) setAnimo(''); }, ms);
}

/** El cliente adjunta en el chat: Swift lo entrega a su abogado como documento pendiente. */
function entregarAdjuntosCliente(s, texto, adj) {
  cargar(s);
  const a = getAsunto(s.asuntoId);
  const t = new Date().toISOString();
  estado.vista.push({ role: 'user', text: texto.trim(), adj: adj.map((x) => x.nombre), t });
  limpiarAdjuntos('swift');
  if (!a) { estado.vista.push({ role: 'assistant', text: 'No encuentro tu asunto en este momento; envíalo desde tu portal. 📨', t }); guardar(); return renderSwift(); }
  const { enviados, pesados } = enviarAlDespacho(a, adj, { via: 'swift' });
  let r = enviados.length ? `¡Listo! 📬 Le entregué a tu abogado ${enviados.length === 1 ? 'el documento' : 'los documentos'} **${enviados.join(', ')}**. Lo verá en tu expediente y te avisará por **Mensajes** si falta algo.` : '';
  if (pesados.length) r += `${r ? '\n\n' : ''}⚠️ **${pesados.join(', ')}** pesa demasiado para enviarse por aquí (máx. ~650 KB por PDF). Compártelo con tu abogado por Drive o correo.`;
  estado.vista.push({ role: 'assistant', text: r, t });
  guardar(); setAnimo('happy', 2200); renderSwift();
}

async function enviar(texto) {
  const s = getSesion();
  const adj = adjuntos('swift');
  if (!s || ocupado || (!texto.trim() && !adj.length)) return;
  if (s.rol === 'cliente' && adj.length) return entregarAdjuntosCliente(s, texto, adj);
  if (!hasKey() && s.rol === 'cliente') return responderSinIA(s, texto);
  if (!hasKey()) return toast('Swift necesita la API key de Claude (⚙ Ajustes).', 'error');
  cargar(s);
  estado.vista.push({ role: 'user', text: texto.trim(), adj: adj.map((x) => x.nombre), t: new Date().toISOString() });
  const inicio = estado.historial.length;
  estado.historial.push({ role: 'user', content: adj.length ? [...bloquesClaude(adj), { type: 'text', text: texto.trim() || `Te adjunto ${adj.map((x) => x.nombre).join(', ')}. Dime qué es, qué efectos tiene, si corre algún término y qué sigue.` }] : texto.trim() });
  limpiarAdjuntos('swift');
  estado.historial.push({ role: 'system', content: contexto(s) }); // va después del mensaje del usuario (regla de la API)
  ocupado = true; animo = 'thinking';
  renderSwift();
  let p = 0;
  const reloj = setInterval(() => { const el = document.getElementById('swift-pensando'); if (el && !el.dataset.fijo) el.textContent = PENSAMIENTOS[++p % PENSAMIENTOS.length]; }, 2200);
  const tools = [];
  let ok = true;
  try {
    const out = await agente({
      system: sistema(s),
      historial: estado.historial,
      tools: s.rol === 'abogado' ? TOOLS_ABOGADO : TOOLS_CLIENTE,
      ejecutar: (n, i) => (s.rol === 'abogado' ? ejecutarAbogado(n, i) : ejecutarCliente(n, i, s.asuntoId)),
      onText: (t) => {
        const el = document.getElementById('swift-live-text');
        if (el) { el.innerHTML = conEmojis(md(t)); document.querySelector('#swift-live .sw-cloud')?.classList.add('fade'); const l = document.getElementById('swift-log'); if (l) l.scrollTop = l.scrollHeight; }
      },
      onTool: (n) => {
        tools.push(n);
        const c = document.getElementById('swift-pensando');
        if (c) { c.textContent = PENSAMIENTO_TOOL[n] || 'Trabajando…'; c.dataset.fijo = '1'; c.closest('.sw-cloud')?.classList.remove('fade'); }
        const el = document.getElementById('swift-live-tools');
        if (el) el.innerHTML = tools.map((t) => `<span>💭 ${esc((PENSAMIENTO_TOOL[t] || t).replace('…', ''))}</span>`).join('');
      }
    });
    estado.vista.push({ role: 'assistant', text: out || '…', tools, t: new Date().toISOString() });
  } catch (e) {
    ok = false;
    // Revertir el turno fallido para mantener el historial válido.
    estado.historial.length = inicio;
    estado.vista.push({ role: 'assistant', text: '😵‍💫 Uy, algo falló: ' + errorHumano(e), t: new Date().toISOString() });
  }
  clearInterval(reloj);
  ocupado = false;
  guardar();
  animo = ok ? 'happy' : '';
  renderSwift();
  if (ok) setAnimo('happy', 2200);
}

/** Abre Swift con un mensaje precargado (desde otros botones de la app). */
export function abrirSwift(texto) { abierto = true; animo = 'wave'; renderSwift(); setAnimo('wave', 2000); if (texto) enviar(texto); }

on({
  'swift-toggle': () => { abierto = !abierto; if (abierto) { animo = 'wave'; renderSwift(); setAnimo('wave', 2000); } else renderSwift(); },
  'swift-send': () => { const t = document.getElementById('swift-in'); if (t) enviar(t.value); },
  'swift-sug': (el) => enviar(el.dataset.t),
  'swift-emo': () => { const g = document.getElementById('swift-emo-grid'); if (g) g.hidden = !g.hidden; },
  'swift-emo-ins': (el) => {
    const t = document.getElementById('swift-in'); if (!t) return;
    const code = `:${el.dataset.k}: `, i = t.selectionStart ?? t.value.length;
    t.value = t.value.slice(0, i) + code + t.value.slice(t.selectionEnd ?? i); t.focus(); t.selectionStart = t.selectionEnd = i + code.length;
    document.getElementById('swift-emo-grid').hidden = true;
  },
  'swift-clear': () => { estado.historial = []; estado.vista = []; guardar(); renderSwift(); },
  'swift-abrir': (el) => abrirSwift(el.dataset.t || '')
});
