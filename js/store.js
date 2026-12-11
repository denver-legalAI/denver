// Estado de la aplicación. Prototipo: persiste en localStorage del navegador.
// En producción esto se reemplaza por un backend con autenticación y cifrado.
import { calcularPlazo, toISO } from './plazos.js';

const KEY = 'nucleo.v1';
export const ETAPAS = ['Recepción', 'Estudio', 'Presentación', 'Trámite', 'Resolución', 'Ejecución / Cierre'];
export const MATERIAS = ['Amparo', 'Administrativo', 'Fiscal', 'Civil', 'Familiar', 'Mercantil', 'Laboral', 'Penal', 'Corporativo', 'Propiedad intelectual', 'Notarial', 'Otra'];

export const uid = (p = '') => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
export const hoyISO = () => toISO(new Date());
export const ahoraISO = () => new Date().toISOString();

export let db = load();

/** Completa campos de versiones anteriores para que todas las herramientas funcionen con datos viejos. */
function migrar(d) {
  if (!d.cotizaciones) d.cotizaciones = (d.asuntos || []).some((a) => a.id === 'as_demo1') ? seedCotizaciones(d.asuntos) : [];
  d.reunionesGenerales = d.reunionesGenerales || [];
  for (const a of d.asuntos || []) {
    a.reuniones = a.reuniones || []; a.solicitudesReunion = a.solicitudesReunion || [];
    a.cliente = { nombre: '', contacto: '', email: '', telefono: '', tipo: '', rfc: '', ...a.cliente };
    for (const p of a.plazos || []) {
      // Corrección de fiabilidad: prescripción laboral de "dos meses" guardada como 60 días naturales.
      if (/despido injustificado/i.test(p.descripcion) && +p.dias === 60 && p.tipoDias === 'naturales' && p.fechaNotificacion) {
        Object.assign(p, { dias: 2, tipoDias: 'meses', fundamento: 'LFT art. 518', vence: calcularPlazo({ fechaNotificacion: p.fechaNotificacion, dias: 2, tipoDias: 'meses', calendario: p.calendario }).vence });
      }
      if (/pagar[eé]|cambiaria/i.test(p.descripcion) && +p.dias === 3 && p.tipoDias === 'naturales' && p.fechaNotificacion) {
        Object.assign(p, { tipoDias: 'anios', manual: false, vence: calcularPlazo({ fechaNotificacion: p.fechaNotificacion, dias: 3, tipoDias: 'anios', calendario: p.calendario }).vence });
      }
      if (/Anunciar prueba/i.test(p.descripcion) && !p.fechaNotificacion && p.vence === '2027-01-19') Object.assign(p, { fechaNotificacion: '2027-01-27', sentido: 'antes', manual: false });
    }
  }
  return d;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrar(JSON.parse(raw));
  } catch (e) { console.warn(e); }
  const s = migrar(seed());
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* noop */ }
  return s;
}

// Persistencia intercambiable: localStorage (demo) o la nube (Firebase) cuando hay sesión real.
let persistir = (d) => localStorage.setItem(KEY, JSON.stringify(d));
let modoNube = false;
export function usarNube(fn) { persistir = fn; modoNube = true; }
export const enNube = () => modoNube;
/** Sustituye todos los datos (al cargar desde la nube). No dispara guardado. */
export function setDB(d, origen = 'remoto') { db = migrar(d); window.dispatchEvent(new CustomEvent('db-cambio', { detail: { origen } })); }

export function save() {
  try { persistir(db); window.dispatchEvent(new CustomEvent('db-cambio', { detail: { origen: 'local' } })); return true; }
  catch (e) { console.error('No se pudo guardar', e); return false; }
}

// Tiempo real entre pestañas del modo demo. En modo nube lo hace Firestore.
window.addEventListener('storage', (e) => {
  if (modoNube || e.key !== KEY || !e.newValue) return;
  try { db = migrar(JSON.parse(e.newValue)); window.dispatchEvent(new CustomEvent('db-cambio', { detail: { origen: 'remoto' } })); } catch (err) { /* noop */ }
});

/** Datos vacíos para un despacho real (sin demo). */
export function despachoVacio(abogado) {
  return migrar({ version: 1, despacho: { nombre: 'Mi despacho' }, abogados: abogado ? [abogado] : [], asuntos: [], cotizaciones: [], investigacionesLibres: [], revisionCartera: null, actividad: [] });
}

export function resetDemo() { db = migrar(seed()); save(); }
export function importar(json) { db = migrar(json); save(); }

export const getAsunto = (id) => db.asuntos.find((a) => a.id === id);
export const getAbogado = (id) => db.abogados.find((a) => a.id === id) || db.abogados[0];

export function nuevoFolioCot() {
  const max = db.cotizaciones.reduce((m, c) => Math.max(m, parseInt((c.folio || '').split('-').pop(), 10) || 0), 0);
  return `COT-${new Date().getFullYear()}-${String(max + 1).padStart(3, '0')}`;
}

/** Clientes del despacho, agrupados a partir de los asuntos (y de cotizaciones sin asunto). */
export function clientes() {
  const m = new Map();
  const llave = (n) => (n || '').trim().toLowerCase();
  for (const a of db.asuntos) {
    const k = llave(a.cliente.nombre); if (!k) continue;
    if (!m.has(k)) m.set(k, { id: k, nombre: a.cliente.nombre, contacto: a.cliente.contacto, email: a.cliente.email, telefono: a.cliente.telefono, tipo: a.cliente.tipo, rfc: a.cliente.rfc, asuntos: [], cotizaciones: [] });
    const c = m.get(k); c.asuntos.push(a);
    for (const f of ['contacto', 'email', 'telefono', 'tipo', 'rfc']) if (!c[f] && a.cliente[f]) c[f] = a.cliente[f];
  }
  for (const q of db.cotizaciones) {
    const k = llave(q.cliente); if (!k) continue;
    if (!m.has(k)) m.set(k, { id: k, nombre: q.cliente, contacto: '', email: q.email || '', telefono: '', tipo: q.tipoCliente || '', rfc: '', asuntos: [], cotizaciones: [] });
    m.get(k).cotizaciones.push(q);
  }
  return [...m.values()].sort((x, y) => x.nombre.localeCompare(y.nombre));
}

export function nuevoFolio() {
  const max = db.asuntos.reduce((m, a) => Math.max(m, parseInt((a.folio || '').split('-').pop(), 10) || 0), 0);
  return `NL-${new Date().getFullYear()}-${String(max + 1).padStart(3, '0')}`;
}
export const codigoAcceso = () => String(Math.floor(100000 + Math.random() * 900000));

export function actividad(texto, asuntoId = null) {
  db.actividad.unshift({ id: uid('ac'), fecha: ahoraISO(), texto, asuntoId });
  db.actividad = db.actividad.slice(0, 60);
}

export function addEvento(a, ev) {
  a.eventos.push({ id: uid('ev'), visibleCliente: false, tipo: 'evento', descripcion: '', ...ev });
  a.eventos.sort((x, y) => (x.fecha || '').localeCompare(y.fecha || ''));
}

export function addPlazo(a, p) {
  const pl = { id: uid('pl'), cumplido: false, visibleCliente: false, ...p };
  a.plazos.push(pl);
  a.plazos.sort((x, y) => (x.vence || '').localeCompare(y.vence || ''));
  return pl;
}

export function proximosPlazos(limit = 50) {
  const out = [];
  for (const a of db.asuntos) {
    if (a.archivado) continue;
    for (const p of a.plazos) if (!p.cumplido && p.vence) out.push({ ...p, asunto: a });
  }
  return out.sort((x, y) => x.vence.localeCompare(y.vence)).slice(0, limit);
}

export function mensajesSinLeer() {
  let n = 0;
  for (const a of db.asuntos) for (const m of a.mensajes) if (m.de === 'cliente' && !m.leido) n++;
  return n;
}

export function nuevoAsuntoBase(extra = {}) {
  return {
    id: uid('as'), folio: nuevoFolio(), titulo: '', materia: 'Otra', via: '', etapa: 'Recepción', prioridad: 'media',
    abogadoId: db.abogados[0].id, creado: ahoraISO(), juzgado: '', expediente: '', contraparte: '',
    cliente: { nombre: '', email: '', telefono: '', codigo: codigoAcceso() },
    resumen: '', memoria: '', riesgos: [], eventos: [], documentos: [], plazos: [], escritos: [], investigaciones: [],
    mensajes: [], chat: [], chatCliente: [], checklist: [], temas: [], diagramas: {}, monitoreo: true, ultimaInvestigacion: null,
    ...extra
  };
}

// ---------------------------------------------------------------------------
// Datos de demostración (ficticios)
// ---------------------------------------------------------------------------
function seedCotizaciones(asuntos) {
  const a1 = asuntos[0], a2 = asuntos[1];
  return [
    { id: uid('ct'), folio: 'COT-2026-001', fecha: '2026-11-04', cliente: a1.cliente.nombre, email: a1.cliente.email || '', tipoCliente: 'moral', asuntoId: a1.id, titulo: 'Juicio de amparo indirecto contra clausura', esquema: 'Por etapa', conceptos: [{ concepto: 'Estudio del asunto y demanda de amparo con suspensión', cantidad: 1, precio: 45000 }, { concepto: 'Seguimiento del incidente de suspensión y audiencia incidental', cantidad: 1, precio: 18000 }, { concepto: 'Audiencia constitucional y alegatos', cantidad: 1, precio: 22000 }], iva: true, retenciones: true, vigencia: 15, alcance: 'Incluye la demanda de amparo indirecto, la suspensión provisional y definitiva, y la representación hasta la sentencia de primera instancia. No incluye el recurso de revisión.', condiciones: '50 % al firmar y 50 % al admitirse la demanda.', estado: 'aceptada', visibleCliente: true, historial: [{ fecha: '2026-11-04T10:00:00.000Z', texto: 'Creada' }, { fecha: '2026-11-04T12:00:00.000Z', texto: 'Enviada al cliente' }, { fecha: '2026-11-05T09:30:00.000Z', texto: 'Aceptada por el cliente' }] },
    { id: uid('ct'), folio: 'COT-2026-002', fecha: '2026-12-08', cliente: a2.cliente.nombre, email: a2.cliente.email || '', tipoCliente: 'fisica', asuntoId: a2.id, titulo: 'Conciliación y juicio laboral por despido', esquema: 'Mixto (fijo + cuota litis)', conceptos: [{ concepto: 'Conciliación prejudicial ante el Centro de Conciliación', cantidad: 1, precio: 12000 }, { concepto: 'Demanda y juicio ordinario laboral (honorario fijo)', cantidad: 1, precio: 25000 }], iva: true, retenciones: false, vigencia: 10, alcance: 'Conciliación prejudicial y, de no haber acuerdo, el juicio laboral hasta sentencia. Además, 20 % de lo recuperado como cuota de éxito.', condiciones: 'Honorario fijo en dos pagos; la cuota de éxito se paga al cobrar.', estado: 'enviada', visibleCliente: true, historial: [{ fecha: '2026-12-08T16:00:00.000Z', texto: 'Creada' }, { fecha: '2026-12-08T16:20:00.000Z', texto: 'Enviada al cliente' }] }
  ];
}

function seed() {
  const plazo = (descripcion, fechaNotificacion, dias, tipoDias, calendario, fundamento, extra = {}) => {
    const r = calcularPlazo({ fechaNotificacion, dias, tipoDias, calendario, surteSiguiente: tipoDias === 'habiles' });
    return { id: uid('pl'), descripcion, fechaNotificacion, dias, tipoDias, calendario, fundamento, vence: r.vence, cumplido: false, visibleCliente: false, ...extra };
  };
  const ev = (fecha, titulo, descripcion, visibleCliente = true, tipo = 'evento') => ({ id: uid('ev'), fecha, titulo, descripcion, visibleCliente, tipo });

  const a1 = {
    ...baseSeed(), id: 'as_demo1', folio: 'NL-2026-001',
    titulo: 'Amparo indirecto contra clausura de restaurante',
    materia: 'Amparo', via: 'Amparo indirecto (Ley de Amparo, arts. 107 y ss.)', etapa: 'Trámite', prioridad: 'alta', abogadoId: 'ab1',
    juzgado: 'Juzgado Tercero de Distrito en Materia Administrativa (Jalisco) – ficticio', expediente: '1234/2026',
    contraparte: 'Dirección de Inspección y Vigilancia del Municipio (autoridad responsable)',
    cliente: { nombre: 'Restaurantera Los Arcos, S.A. de C.V.', contacto: 'Mariana López (apoderada)', email: 'cliente@demo.mx', telefono: '33 1234 5678', codigo: '482915' },
    resumen: 'La autoridad municipal clausuró el restaurante del cliente el 3 de noviembre de 2026 sin orden escrita fundada y motivada ni previa audiencia. Se promovió amparo indirecto; se concedió la suspensión provisional y después la definitiva, y el restaurante reabrió. Está pendiente la audiencia constitucional.',
    memoria: `### Hechos clave
- 03/11/2026: inspectores municipales colocan sellos de clausura alegando "falta de licencia de giro". El cliente sí tiene licencia vigente (folio ficticio LG-88812).
- No se entregó orden de visita por escrito; el acta carece de fundamentación específica.
- El restaurante pierde aprox. $45,000 MXN diarios de venta.

### Actos reclamados
1. Orden y ejecución de la clausura.
2. Falta de garantía de audiencia previa (art. 14 constitucional).
3. Indebida fundamentación y motivación (art. 16 constitucional).

### Estrategia
- Suspensión definitiva **concedida**: vigilar su cumplimiento.
- Evaluar la **ampliación de demanda** tras el informe justificado (la autoridad exhibió un oficio que no conocíamos).
- Preparar pruebas para la audiencia constitucional: licencia, fotografías, testimonial del gerente.

### Pendientes
- Obtener del cliente copia certificada de la licencia y los pagos de refrendo 2026.
- Revisar el oficio DIV/2026/7781 exhibido con el informe justificado.`,
    riesgos: ['El oficio exhibido con el informe justificado podría actualizar una causal de improcedencia si no se amplía la demanda a tiempo.', 'Posible desacato de la suspensión: documentar cualquier nueva visita.'],
    temas: ['Clausura administrativa sin garantía de audiencia previa', 'Suspensión en amparo contra clausura de establecimiento mercantil', 'Ampliación de la demanda de amparo tras el informe justificado'],
    eventos: [
      ev('2026-11-03', 'Clausura del establecimiento', 'Inspectores municipales colocan sellos de clausura. Acta de inspección sin orden escrita.'),
      ev('2026-11-05', 'Primera reunión con el cliente', 'Recepción del asunto, revisión de la licencia de giro y del acta de clausura.'),
      ev('2026-11-12', 'Presentación de la demanda de amparo', 'Demanda de amparo indirecto con solicitud de suspensión provisional.'),
      ev('2026-11-14', 'Admisión y suspensión provisional', 'El Juzgado admite la demanda y concede la suspensión provisional; se ordena retirar los sellos.'),
      ev('2026-11-25', 'Suspensión definitiva concedida', 'Audiencia incidental: se concede la suspensión definitiva.'),
      ev('2026-12-08', 'Informe justificado de la autoridad', 'La autoridad rinde su informe justificado y exhibe el oficio DIV/2026/7781.', false),
      ev('2026-12-10', 'Notificación: vista con el informe justificado', 'Se notifica el acuerdo que da vista con el informe justificado y sus anexos.', false),
      ev('2027-01-27', 'Audiencia constitucional', 'Fecha señalada para la audiencia constitucional.', true, 'futuro')
    ],
    plazos: [
      plazo('Ampliación de la demanda de amparo (tras conocer el informe justificado)', '2026-12-10', 15, 'habiles', 'amparo', 'Ley de Amparo, arts. 111, fracc. II, y 17'),
      { id: uid('pl'), descripcion: 'Anunciar prueba pericial / testimonial (5 días hábiles antes de la audiencia, sin contar el de ofrecimiento ni el de la audiencia)', fechaNotificacion: '2027-01-27', dias: 5, tipoDias: 'habiles', sentido: 'antes', calendario: 'amparo', fundamento: 'Ley de Amparo, art. 119', vence: '2027-01-19', cumplido: false, visibleCliente: false }
    ],
    documentos: [
      { id: uid('dc'), nombre: 'Acta de inspección y clausura.pdf', tipo: 'Acta administrativa', fecha: '2026-11-05', origen: 'abogado', visibleCliente: true,
        analisis: '**Acta de inspección y clausura** levantada el 03/11/2026.\n\n- Motivo invocado: "falta de licencia de giro".\n- **No** cita la orden de visita ni la autoridad que la emitió.\n- Fundamentación genérica (reglamento municipal sin artículos específicos).\n\n**Vicios detectados:** falta de fundamentación y motivación (art. 16 CPEUM) y ausencia de audiencia previa (art. 14 CPEUM).',
        resumenCliente: 'Es el documento que dejaron los inspectores el día de la clausura. Tiene errores importantes que estamos usando a su favor en el amparo.' },
      { id: uid('dc'), nombre: 'Auto admisorio y suspensión provisional.pdf', tipo: 'Acuerdo judicial', fecha: '2026-11-14', origen: 'abogado', visibleCliente: true,
        analisis: '**Auto admisorio** del 14/11/2026. Admite la demanda, pide informes previos y justificados a la autoridad y **concede la suspensión provisional** para que se retiren los sellos de clausura.',
        resumenCliente: 'El juez aceptó la demanda y ordenó retirar los sellos mientras se resuelve el juicio.' }
    ],
    escritos: [
      { id: uid('es'), tipo: 'Demanda', titulo: 'Demanda de amparo indirecto', fecha: '2026-11-12', estado: 'Presentado', contenido: '# DEMANDA DE AMPARO INDIRECTO\n\n**C. JUEZ DE DISTRITO EN MATERIA ADMINISTRATIVA EN TURNO**\n\nRESTAURANTERA LOS ARCOS, S.A. DE C.V., por conducto de su apoderada…\n\n*(Documento de demostración)*' }
    ],
    mensajes: [
      { id: uid('ms'), de: 'abogado', texto: 'Bienvenida a su portal. Aquí verá el avance de su amparo, los documentos importantes y podrá escribirnos cuando lo necesite.', fecha: '2026-11-05T18:00:00.000Z', leido: true },
      { id: uid('ms'), de: 'cliente', texto: 'Licenciada, ¿qué pasa si vuelven los inspectores? ¿Les enseño algún documento?', fecha: '2026-12-10T16:22:00.000Z', leido: false }
    ],
    checklist: [
      { id: uid('ck'), item: 'Acta constitutiva y poder notarial de la apoderada', hecho: true },
      { id: uid('ck'), item: 'Licencia de giro vigente', hecho: true },
      { id: uid('ck'), item: 'Comprobantes de pago de refrendo 2026', hecho: false },
      { id: uid('ck'), item: 'Fotografías de los sellos de clausura', hecho: true }
    ]
  };

  const a2 = {
    ...baseSeed(), id: 'as_demo2', folio: 'NL-2026-002',
    titulo: 'Despido injustificado – reinstalación o indemnización',
    materia: 'Laboral', via: 'Conciliación prejudicial y, en su caso, juicio ordinario laboral', etapa: 'Presentación', prioridad: 'media', abogadoId: 'ab2',
    juzgado: 'Centro Federal de Conciliación y Registro Laboral (ficticio)', expediente: 'CONC/2026/5521',
    contraparte: 'Logística Occidente, S.A. de C.V. (ficticia)',
    cliente: { nombre: 'Carlos Méndez Ruiz', contacto: 'Carlos Méndez Ruiz', email: 'carlos@demo.mx', telefono: '33 8765 4321', codigo: '715204' },
    resumen: 'Trabajador con 6 años de antigüedad despedido verbalmente el 20/11/2026 sin aviso escrito de rescisión. Busca indemnización constitucional, salarios caídos y prestaciones.',
    memoria: '### Hechos clave\n- Antigüedad: 6 años. Salario diario integrado aprox. $780.\n- Despido verbal del supervisor el 20/11/2026; no recibió el aviso de rescisión (art. 47 LFT).\n\n### Estrategia\n- Agotar la conciliación prejudicial y presentar la demanda antes de la prescripción.\n\n### Pendientes\n- Recibos de nómina y estados de cuenta de los últimos 12 meses.',
    riesgos: ['Prescripción de 2 meses para la acción por despido (art. 518 LFT).'],
    temas: ['Despido verbal sin aviso de rescisión, carga de la prueba', 'Salarios caídos tras la reforma laboral de 2019'],
    eventos: [
      ev('2026-11-20', 'Despido verbal', 'El supervisor comunica el despido sin entregar el aviso escrito.'),
      ev('2026-11-24', 'Recepción del asunto', 'Entrevista inicial y revisión de los recibos de nómina.'),
      ev('2026-12-02', 'Solicitud de conciliación', 'Se presenta la solicitud ante el Centro de Conciliación.'),
      ev('2026-12-17', 'Audiencia de conciliación', 'Primera audiencia de conciliación prejudicial.', true, 'futuro')
    ],
    plazos: [plazo('Prescripción de la acción por despido injustificado', '2026-11-20', 2, 'meses', 'laboral', 'LFT art. 518')],
    mensajes: [{ id: uid('ms'), de: 'abogado', texto: 'Carlos, el 17 de diciembre es la audiencia de conciliación. Lleve su INE original.', fecha: '2026-12-03T17:00:00.000Z', leido: true }],
    checklist: [
      { id: uid('ck'), item: 'Identificación oficial (INE)', hecho: true },
      { id: uid('ck'), item: 'Recibos de nómina de los últimos 12 meses', hecho: false },
      { id: uid('ck'), item: 'Contrato de trabajo (si existe)', hecho: false }
    ]
  };

  const a3 = {
    ...baseSeed(), id: 'as_demo3', folio: 'NL-2026-003',
    titulo: 'Cobro de pagarés – juicio ejecutivo mercantil',
    materia: 'Mercantil', via: 'Juicio ejecutivo mercantil (C. Com. arts. 1391 y ss.)', etapa: 'Estudio', prioridad: 'baja', abogadoId: 'ab1',
    contraparte: 'Comercializadora del Bajío (ficticia)',
    cliente: { nombre: 'Distribuidora Tapatía de Abarrotes, S.A. de C.V.', contacto: 'Jorge Ramírez (director)', email: 'jorge@demo.mx', telefono: '33 5555 0101', codigo: '330981' },
    resumen: 'Tres pagarés vencidos e impagados por $1,240,000 MXN. Se analiza la vía ejecutiva y el embargo precautorio.',
    memoria: '### Hechos clave\n- 3 pagarés suscritos en 2026, vencidos el 30/09/2026.\n- Requerimientos extrajudiciales sin respuesta.\n\n### Pendientes\n- Revisar los requisitos del art. 170 LGTOC en los originales.',
    riesgos: ['Verificar que los pagarés cumplan todos los requisitos del art. 170 LGTOC.'],
    temas: ['Requisitos del pagaré y excepciones personales en la vía ejecutiva'],
    eventos: [ev('2026-09-30', 'Vencimiento de los pagarés', 'Vencen los tres pagarés sin pago.'), ev('2026-12-01', 'Recepción del asunto', 'El cliente entrega copias de los pagarés.')],
    plazos: [{ id: uid('pl'), descripcion: 'Prescripción de la acción cambiaria directa (3 años desde el vencimiento)', fechaNotificacion: '2026-09-30', dias: 3, tipoDias: 'anios', calendario: 'jalisco', fundamento: 'LGTOC art. 165', vence: '2029-10-01', cumplido: false, visibleCliente: false }],
    checklist: [{ id: uid('ck'), item: 'Originales de los 3 pagarés', hecho: false }, { id: uid('ck'), item: 'Acta constitutiva y poder', hecho: true }]
  };

  return {
    version: 1,
    despacho: { nombre: 'Despacho Demo & Asociados' },
    abogados: [
      { id: 'ab1', nombre: 'Lic. Sofía Martínez', email: 'abogado@demo.mx', pin: '2026', rol: 'Socia' },
      { id: 'ab2', nombre: 'Lic. Daniel Ortega', email: 'daniel@demo.mx', pin: '2026', rol: 'Asociado' }
    ],
    asuntos: [a1, a2, a3],
    cotizaciones: seedCotizaciones([a1, a2, a3]),
    investigacionesLibres: [],
    revisionCartera: null,
    actividad: [
      { id: uid('ac'), fecha: '2026-12-10T16:22:00.000Z', texto: 'Nuevo mensaje del cliente en NL-2026-001', asuntoId: 'as_demo1' },
      { id: uid('ac'), fecha: '2026-12-08T19:00:00.000Z', texto: 'Informe justificado registrado en NL-2026-001', asuntoId: 'as_demo1' },
      { id: uid('ac'), fecha: '2026-12-02T15:00:00.000Z', texto: 'Solicitud de conciliación presentada en NL-2026-002', asuntoId: 'as_demo2' }
    ]
  };

  function baseSeed() {
    return {
      creado: '2026-11-05T12:00:00.000Z', juzgado: '', expediente: '', contraparte: '', resumen: '', memoria: '', riesgos: [], eventos: [], documentos: [], plazos: [],
      escritos: [], investigaciones: [], mensajes: [], chat: [], chatCliente: [], checklist: [], temas: [], diagramas: {}, monitoreo: true, ultimaInvestigacion: null
    };
  }
}
