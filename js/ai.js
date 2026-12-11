// Capa de IA: Claude (Anthropic) llamado directamente desde el navegador con la API key del usuario.
// La clave se guarda SOLO en localStorage de quien usa la app; nunca en el repositorio.
import Anthropic from 'https://esm.sh/@anthropic-ai/sdk@1.15.0';
import { ETAPAS, MATERIAS, hoyISO } from './store.js';
import { CALENDARIOS, unidad } from './plazos.js';

const SETTINGS_KEY = 'nucleo.settings';
export const MODELOS = [
  { id: 'claude-opus-5-5', nombre: 'Claude Opus 5.5 (recomendado)' },
  { id: 'claude-sonnet-5-5', nombre: 'Claude Sonnet 5.5 (más rápido y económico)' }
];

export function getSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); } catch (e) { /* noop */ }
  return { apiKey: '', model: 'claude-opus-5-5', googleClientId: '', zoomUrl: '', ...s };
}
export function setSettings(patch) { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...getSettings(), ...patch })); }
export const hasKey = () => !!getSettings().apiKey;

function client() {
  const { apiKey } = getSettings();
  if (!apiKey) throw new Error('NO_KEY');
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
}

export function errorHumano(e) {
  if (e?.message === 'NO_KEY') return 'Configura tu API key de Claude en Ajustes para usar la IA.';
  if (e?.message === 'REFUSAL') return 'El modelo no pudo completar esta solicitud. Reformúlala e inténtalo de nuevo.';
  if (e instanceof Anthropic.AuthenticationError) return 'La API key no es válida. Revísala en Ajustes.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'Tu API key no tiene permiso para este modelo o función.';
  if (e instanceof Anthropic.RateLimitError) return 'Límite de uso alcanzado. Espera un momento e inténtalo de nuevo.';
  if (e instanceof Anthropic.BadRequestError) {
    const m = e.error?.error?.message || e.message || '';
    console.error('[DENVER] Solicitud rechazada por la API:', m);
    if (/credit balance|billing/i.test(m)) return 'Tu cuenta de Claude no tiene saldo. Recárgala en console.anthropic.com → Billing.';
    if (/thinking|signature|block_binding/i.test(m)) return 'La conversación quedó desfasada. Pulsa ↺ (nueva conversación) y vuelve a intentarlo.';
    if (/too long|prompt is too long|context/i.test(m)) return 'El expediente o los archivos son demasiado grandes para una sola consulta. Prueba con menos documentos.';
    return 'Claude no pudo procesar esta solicitud. Inténtalo de nuevo; si se repite, avísale al administrador (detalle en la consola).';
  }
  if (e instanceof Anthropic.APIConnectionError) return 'Sin conexión con la API de Claude. Revisa tu internet.';
  if (e?.status >= 500) return 'Claude está saturado en este momento. Inténtalo en un minuto.';
  if (e instanceof Anthropic.APIError) { console.error('[DENVER] Error de la API:', e.status, e.message); return `Claude no respondió (error ${e.status}). Inténtalo de nuevo en un momento.`; }
  return e?.message || String(e);
}

const SISTEMA_BASE_F = () => `Eres el motor jurídico de DENVER, el sistema operativo de un despacho de abogados en México. Trabajas para abogados titulados que revisan todo lo que produces.
Reglas:
- Aplica derecho mexicano (federal y, cuando sea relevante, local de Jalisco) y cita el fundamento legal (ley y artículo).
- Nunca inventes tesis, jurisprudencias, registros digitales, números de expediente ni datos. Si no tienes certeza de un criterio, dilo y márcalo como [VERIFICAR].
- Escribe en español jurídico claro y preciso. Usa Markdown cuando el formato lo permita.
- La fecha de hoy es ${hoyISO()}.
- DENVER prioriza rapidez y fiabilidad: sé concreto, ve al punto y no rellenes.`;

/**
 * Llamada genérica con streaming. Maneja pause_turn de las herramientas de servidor (búsqueda web).
 */
/** Métricas de las últimas llamadas (auditoría interna de rapidez y costo). */
export const metricas = [];

async function run({ system, messages, tools, effort = 'medium', schema, maxTokens = 32000, onText, etiqueta = 'llamada' }) {
  const c = client();
  const t0 = performance.now();
  let ttft = null;
  const uso = { in: 0, out: 0, cacheRead: 0, busquedas: 0 };
  const { model } = getSettings();
  const msgs = [...messages];
  let text = '';
  let final;
  let container;
  const allBlocks = [];
  for (let i = 0; i < 6; i++) {
    const params = {
      model,
      max_tokens: maxTokens,
      system,
      messages: msgs,
      output_config: { effort },
      // Si el modelo declina, la API reintenta en un modelo de respaldo dentro de la misma llamada.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default'
    };
    if (schema) params.output_config.format = { type: 'json_schema', schema };
    if (tools) params.tools = tools;
    if (container) params.container = container;
    const stream = c.beta.messages.stream(params);
    for await (const ev of stream) {
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
        if (ttft === null) ttft = performance.now() - t0;
        text += ev.delta.text;
        onText?.(text);
      }
    }
    final = await stream.finalMessage();
    uso.in += final.usage?.input_tokens || 0; uso.out += final.usage?.output_tokens || 0;
    uso.cacheRead += final.usage?.cache_read_input_tokens || 0; uso.busquedas += final.usage?.server_tool_use?.web_search_requests || 0;
    allBlocks.push(...final.content);
    if (final.container?.id) container = final.container.id;
    if (final.stop_reason === 'pause_turn') { msgs.push({ role: 'assistant', content: final.content }); continue; }
    break;
  }
  metricas.unshift({ etiqueta, modelo: final.model, segundos: +((performance.now() - t0) / 1000).toFixed(1), primerTexto: ttft === null ? null : +(ttft / 1000).toFixed(1), ...uso, fin: final.stop_reason });
  metricas.length = Math.min(metricas.length, 50);
  if (final.stop_reason === 'refusal') throw new Error('REFUSAL');
  if (final.stop_reason === 'max_tokens') throw new Error('La respuesta de la IA quedó incompleta (límite de longitud). Pide algo más acotado o inténtalo de nuevo.');
  // Texto final = bloques de texto posteriores a la última búsqueda (evita narración intermedia).
  let lastTool = -1;
  allBlocks.forEach((b, i) => { if (b.type === 'server_tool_use' || b.type === 'web_search_tool_result' || b.type === 'web_fetch_tool_result') lastTool = i; });
  const finalText = allBlocks.slice(lastTool + 1).filter((b) => b.type === 'text').map((b) => b.text).join('') || text;
  return { text, finalText, blocks: allBlocks, message: final };
}

async function runJSON(opts) {
  const r = await run({ effort: 'medium', ...opts });
  try { return JSON.parse(r.finalText); }
  catch (e) {
    const m = r.finalText.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error('La respuesta de la IA no tuvo el formato esperado. Intenta de nuevo.');
  }
}

const WEB_SEARCH = (maxUses = 6, soloMexico = false) => ({
  type: 'web_search_20260318',
  name: 'web_search',
  max_uses: maxUses,
  // Investigación jurídica: solo fuentes mexicanas (gob.mx cubre SJF, SCJN, DOF, Diputados, TFJA y tribunales locales).
  ...(soloMexico ? { allowed_domains: ['gob.mx', 'unam.mx', 'scielo.org.mx'] } : {}),
  user_location: { type: 'approximate', city: 'Guadalajara', region: 'Jalisco', country: 'MX', timezone: 'America/Mexico_City' }
});

function fuentesDe(blocks) {
  const vistas = new Map();
  for (const b of blocks) {
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
      for (const r of b.content) if (r.url && !vistas.has(r.url)) vistas.set(r.url, { url: r.url, titulo: r.title || r.url });
    }
    if (b.type === 'text' && Array.isArray(b.citations)) {
      for (const c of b.citations) if (c.url && !vistas.has(c.url)) vistas.set(c.url, { url: c.url, titulo: c.title || c.url });
    }
  }
  return [...vistas.values()];
}

// ---------------------------------------------------------------------------
// Contexto ("memoria") de cada asunto
// ---------------------------------------------------------------------------
export function dossier(a) {
  const lista = (arr) => (arr && arr.length ? arr.map((x) => `- ${x}`).join('\n') : '- (sin registros)');
  return `# EXPEDIENTE ${a.folio}: ${a.titulo}
- Materia: ${a.materia} | Vía: ${a.via || 'por definir'} | Etapa: ${a.etapa} | Prioridad: ${a.prioridad}
- Cliente: ${a.cliente.nombre}${a.cliente.contacto ? ' (contacto: ' + a.cliente.contacto + ')' : ''}
- Contraparte / autoridad: ${a.contraparte || '—'}
- Órgano: ${a.juzgado || '—'} | Expediente: ${a.expediente || '—'}

## Resumen
${a.resumen || '(sin resumen)'}

## Memoria del asunto
${a.memoria || '(vacía)'}

## Riesgos identificados
${lista(a.riesgos)}

## Línea de tiempo
${lista(a.eventos.map((e) => `${e.fecha} — ${e.titulo}: ${e.descripcion || ''}`))}

## Términos y plazos
${lista(a.plazos.map((p) => `${p.descripcion} → vence ${p.vence} (${p.dias} ${unidad(p.dias, p.tipoDias, p.sentido)}; ${p.fundamento || 's/f'})${p.cumplido ? ' [CUMPLIDO]' : ''}`))}

## Documentos analizados
${a.documentos.length ? a.documentos.map((d) => `### ${d.nombre} (${d.tipo || 'documento'}, ${d.fecha})\n${d.analisis || '(sin analizar)'}`).join('\n\n') : '(ninguno)'}

## Escritos elaborados
${lista(a.escritos.map((e) => `${e.fecha} — ${e.titulo} [${e.estado}]`))}

## Investigación jurídica previa
${a.investigaciones.length ? a.investigaciones.slice(0, 2).map((i) => `### ${i.consulta} (${i.fecha.slice(0, 10)})\n${i.resultado.slice(0, 6000)}`).join('\n\n') : '(ninguna)'}`;
}

/** Lo único que la IA del portal del cliente puede ver. */
export function dossierCliente(a) {
  const visibles = (arr) => arr.filter((x) => x.visibleCliente);
  return `Asunto ${a.folio}: ${a.titulo}
Materia: ${a.materia}. Etapa actual: ${a.etapa} (etapas: ${ETAPAS.join(' → ')}).
Resumen para el cliente: ${a.resumenCliente || a.resumen}
Eventos compartidos:
${visibles(a.eventos).map((e) => `- ${e.fecha}: ${e.titulo}. ${e.descripcion || ''}`).join('\n') || '- (ninguno)'}
Fechas importantes compartidas:
${visibles(a.plazos).map((p) => `- ${p.vence}: ${p.descripcion}`).join('\n') || '- (ninguna)'}
Documentos compartidos:
${visibles(a.documentos).map((d) => `- ${d.nombre}: ${d.resumenCliente || ''}`).join('\n') || '- (ninguno)'}
Documentos que el despacho necesita del cliente:
${a.checklist.filter((c) => !c.hecho).map((c) => `- ${c.item}`).join('\n') || '- (nada pendiente)'}`;
}

const conMemoria = (a, extra = '') => [
  { type: 'text', text: SISTEMA_BASE_F() },
  { type: 'text', text: dossier(a) + extra, cache_control: { type: 'ephemeral' } }
];

// ---------------------------------------------------------------------------
// Esquemas JSON (salidas estructuradas)
// ---------------------------------------------------------------------------
const S = (properties) => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) });
const str = { type: 'string' };
const arrStr = { type: 'array', items: str };
const evento = S({ fecha: { type: 'string', description: 'YYYY-MM-DD' }, titulo: str, descripcion: str });
const plazoSchema = S({
  descripcion: str,
  dias: { type: 'integer', description: 'Cantidad en la unidad indicada en tipoDias' },
  tipoDias: { type: 'string', enum: ['habiles', 'naturales', 'meses', 'anios'], description: 'Usa meses o anios cuando la ley fija el plazo así (p. ej. prescripción de 2 meses o 3 años); no los conviertas a días' },
  fechaBase: { type: 'string', description: 'Fecha de notificación o de inicio YYYY-MM-DD; si sentido=antes, la fecha del acto de referencia (p. ej. la audiencia). Cadena vacía si se desconoce' },
  sentido: { type: 'string', enum: ['despues', 'antes'], description: 'despues = corre a partir de fechaBase; antes = se cuenta hacia atrás desde fechaBase (p. ej. anunciar pruebas 5 días hábiles antes de la audiencia)' },
  calendario: { type: 'string', enum: Object.keys(CALENDARIOS) },
  fundamento: str,
  urgente: { type: 'boolean' }
});

const INTAKE_SCHEMA = S({
  titulo: str,
  materia: { type: 'string', enum: MATERIAS },
  via: str,
  prioridad: { type: 'string', enum: ['alta', 'media', 'baja'] },
  resumen: str,
  resumenCliente: str,
  contraparte: str,
  hechos: arrStr,
  pretensiones: arrStr,
  estrategia: str,
  riesgos: arrStr,
  plazos: { type: 'array', items: plazoSchema },
  eventos: { type: 'array', items: evento },
  documentosRequeridos: arrStr,
  preguntasCliente: arrStr,
  temasInvestigacion: arrStr,
  mensajeBienvenida: str
});

const DOC_SCHEMA = S({
  tipoDocumento: str,
  fechaDocumento: { type: 'string', description: 'YYYY-MM-DD o cadena vacía' },
  analisis: { type: 'string', description: 'Análisis jurídico en Markdown para el abogado' },
  eventos: { type: 'array', items: evento },
  plazos: { type: 'array', items: plazoSchema },
  riesgos: arrStr,
  resumenCliente: { type: 'string', description: 'Explicación en lenguaje sencillo para el cliente' },
  memoriaNueva: { type: 'string', description: 'Solo lo NUEVO que aporta este documento a la memoria, en viñetas Markdown (máximo 80 palabras)' }
});

export const GRUPOS_DIAGRAMA = ['cliente', 'contraparte', 'autoridad', 'tercero', 'acto', 'etapa_cumplida', 'etapa_actual', 'etapa_futura', 'objetivo', 'accion', 'riesgo', 'escenario'];
const DIAGRAMA_SCHEMA = S({
  explicacion: { type: 'string', description: '2 a 4 líneas que interpreten el diagrama' },
  nodos: { type: 'array', items: S({
    id: { type: 'string', description: 'id corto único: n1, n2…' },
    etiqueta: { type: 'string', description: 'máximo 5 palabras' },
    detalle: { type: 'string', description: 'máximo 25 palabras: fecha, fundamento o dato clave' },
    grupo: { type: 'string', enum: GRUPOS_DIAGRAMA },
    importancia: { type: 'string', enum: ['alta', 'media', 'baja'] }
  }) },
  enlaces: { type: 'array', items: S({
    de: str, a: str,
    etiqueta: { type: 'string', description: 'verbo o relación de máximo 4 palabras' },
    tipo: { type: 'string', enum: ['relacion', 'secuencia', 'conflicto', 'apoyo'] }
  }) }
});

const CARTERA_SCHEMA = S({
  resumenGeneral: str,
  asuntos: {
    type: 'array',
    items: S({ folio: str, semaforo: { type: 'string', enum: ['rojo', 'amarillo', 'verde'] }, diagnostico: str, siguientesPasos: arrStr })
  }
});

// ---------------------------------------------------------------------------
// Funciones de IA
// ---------------------------------------------------------------------------

/** Bloques de contenido para Claude a partir de adjuntos {kind, mime, data, nombre}. */
export function bloquesClaude(lista = []) {
  return lista.map((a) => a.kind === 'pdf' ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: a.data }, title: a.nombre }
    : a.kind === 'image' ? { type: 'image', source: { type: 'base64', media_type: a.mime, data: a.data } }
      : { type: 'text', text: `Archivo adjunto "${a.nombre}":\n\"\"\"\n${a.data}\n\"\"\"` });
}

/** Recepción: convierte el relato del cliente en un expediente estructurado. */
export async function intake({ cliente, relato, materiaSugerida, archivos = [] }, onText) {
  return runJSON({ onText,
    system: SISTEMA_BASE_F() + `\nActúas como abogado de recepción (intake). Recibes el relato de un cliente y estructuras el asunto.
- Identifica la materia, la vía procesal idónea y los plazos críticos con su fundamento, sobre todo los de caducidad y prescripción.
- Para cada plazo indica la fecha base si el relato la permite deducir (YYYY-MM-DD), el número de días, si son hábiles o naturales y el calendario aplicable: ${Object.entries(CALENDARIOS).map(([k, v]) => `${k} = ${v.nombre}`).join('; ')}.
- Las fechas de "eventos" deben salir del relato; no inventes fechas.
- "resumenCliente" y "mensajeBienvenida" van dirigidos al cliente: lenguaje sencillo, cálido y sin tecnicismos.
- "estrategia" en Markdown, con pasos concretos.
- Sé conciso: resumen de máximo 150 palabras, estrategia de máximo 300 palabras, hasta 8 documentos requeridos, 7 preguntas, 6 riesgos y 4 temas de investigación.`,
    messages: [{
      role: 'user',
      content: [...bloquesClaude(archivos), { type: 'text', text: `Cliente: ${cliente.nombre} (${cliente.tipo || 'persona'}).\n${materiaSugerida ? 'Materia sugerida por el abogado: ' + materiaSugerida + '\n' : ''}${archivos.length ? `\nSe adjuntan ${archivos.length} documento(s) del cliente (${archivos.map((x) => x.nombre).join(', ')}): úsalos como fuente de hechos, fechas y plazos, y no pidas en "documentosRequeridos" lo que ya viene adjunto.\n` : ''}\nRelato del cliente:\n"""\n${relato || '(sin relato: arma el expediente a partir de los documentos adjuntos)'}\n"""` }]
    }],
    schema: INTAKE_SCHEMA,
    effort: 'low',
    etiqueta: 'recepción'
  });
}

/** Análisis de un documento (PDF, imagen o texto) con actualización de la memoria del asunto. */
export async function analizarDocumento(a, archivo, onText) {
  const content = [];
  if (archivo.kind === 'pdf') content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: archivo.data }, title: archivo.nombre });
  else if (archivo.kind === 'image') content.push({ type: 'image', source: { type: 'base64', media_type: archivo.mime, data: archivo.data } });
  else content.push({ type: 'text', text: `Contenido del documento "${archivo.nombre}":\n"""\n${archivo.data}\n"""` });
  content.push({ type: 'text', text: `Analiza el documento "${archivo.nombre}" en el contexto del expediente.
1. Identifica qué es, su fecha y su efecto jurídico en el asunto.
2. Extrae eventos para la línea de tiempo y cualquier plazo o término que corra a partir de él, con fundamento.
3. Señala riesgos y oportunidades procesales.
4. En "memoriaNueva" anota solo lo nuevo que este documento aporta a la memoria del asunto.
En "plazos" incluye SOLO términos nuevos que nazcan de este documento; no repitas los que ya están en el expediente. En "eventos", solo hechos con fecha cierta del documento. Análisis de máximo 250 palabras, directo al punto.` });
  return runJSON({ system: conMemoria(a), messages: [{ role: 'user', content }], schema: DOC_SCHEMA, effort: 'low', onText, etiqueta: 'análisis de documento' });
}

export const TIPOS_DIAGRAMA = {
  partes: 'Mapa de partes y relaciones (quién es quién, actos, vínculos)',
  ruta: 'Ruta procesal: etapas cumplidas, etapa actual y próximas, con plazos',
  estrategia: 'Árbol de estrategia: objetivos, acciones, riesgos y escenarios'
};

const GUIA_DIAGRAMA = {
  partes: 'Nodos: las personas e instituciones del asunto (grupos cliente, contraparte, autoridad, tercero) y, si aportan, 2 a 4 actos clave (grupo acto). Enlaces: quién hace qué a quién (tipo relacion, apoyo o conflicto).',
  ruta: 'Nodos: las etapas y actuaciones del procedimiento EN ORDEN CRONOLÓGICO, desde la primera hasta la resolución final esperada (grupos etapa_cumplida, etapa_actual —solo una— y etapa_futura). Pon la fecha y el plazo en "detalle". Enlaces tipo secuencia entre etapas consecutivas; puedes añadir 1 a 3 nodos riesgo enlazados a la etapa que afectan.',
  estrategia: 'Nodos: 1 objetivo central (grupo objetivo, importancia alta), las acciones para lograrlo (accion), los riesgos (riesgo) y 2 o 3 escenarios de resultado (escenario). Enlaces: objetivo→acciones (apoyo), riesgos→acciones que amenazan (conflicto), acciones→escenarios (secuencia).'
};

/** Diagrama como datos (nodos y enlaces): DENVER lo dibuja en 3D, así nunca falla por sintaxis. */
export async function generarDiagrama(a, tipo) {
  const r = await runJSON({
    system: conMemoria(a),
    messages: [{
      role: 'user',
      content: `Diagrama del asunto: ${TIPOS_DIAGRAMA[tipo]}.
${GUIA_DIAGRAMA[tipo]}
Entre 6 y 18 nodos. Usa solo hechos de la memoria del expediente; no inventes. Etiquetas breves y claras para un abogado. Cada enlace debe unir ids existentes.`
    }],
    schema: DIAGRAMA_SCHEMA,
    effort: 'low',
    etiqueta: 'diagrama'
  });
  // Saneamiento: ids únicos, enlaces válidos, tope de nodos.
  const vistos = new Set();
  r.nodos = (r.nodos || []).filter((n) => n.id && !vistos.has(n.id) && vistos.add(n.id)).slice(0, 24);
  const ids = new Set(r.nodos.map((n) => n.id));
  r.enlaces = (r.enlaces || []).filter((e) => ids.has(e.de) && ids.has(e.a) && e.de !== e.a);
  if (r.nodos.length < 2) throw new Error('La IA no devolvió suficientes elementos para el diagrama. Inténtalo de nuevo.');
  return r;
}

/** Investigación de leyes y jurisprudencia con búsqueda web en vivo. */
export async function investigar(a, consulta, onText) {
  const r = await run({
    system: a ? conMemoria(a) : SISTEMA_BASE_F(),
    messages: [{
      role: 'user',
      content: `Investiga para ${a ? 'este asunto' : 'el despacho'}: ${consulta}

Busca en fuentes oficiales mexicanas: el Semanario Judicial de la Federación (sjf2.scjn.gob.mx), scjn.gob.mx, la Cámara de Diputados (diputados.gob.mx/LeyesBiblio), el DOF y los portales oficiales de los estados. Prioriza jurisprudencia vigente de la undécima y décima épocas.

Entrega un informe en Markdown, sin narrar tus búsquedas, con estas secciones:
## Conclusión ejecutiva
## Legislación aplicable (artículos clave y qué disponen)
## Jurisprudencia y tesis relevantes
Para cada criterio: **rubro**, registro digital, época, instancia, tipo (jurisprudencia o aislada), enlace y en una línea cómo sirve al asunto. Solo incluye criterios que hayas encontrado en las búsquedas; si no confirmaste el registro, márcalo [VERIFICAR].
## Criterios en contra o riesgos
## Cómo usarlo en el expediente (argumentos sugeridos)`
    }],
    tools: [WEB_SEARCH(5, true)],
    effort: 'medium',
    onText,
    etiqueta: 'investigación'
  });
  return { resultado: r.finalText, fuentes: fuentesDe(r.blocks) };
}

export const TIPOS_ESCRITO = [
  'Demanda', 'Demanda de amparo indirecto', 'Denuncia / querella', 'Contestación de demanda', 'Promoción simple',
  'Ampliación de demanda', 'Ofrecimiento de pruebas', 'Recurso (revisión, queja, apelación, revocación)', 'Alegatos',
  'Escrito de desahogo de vista', 'Carta o informe al cliente'
];

export async function redactar(a, tipo, instrucciones, onText, archivos = []) {
  const r = await run({
    system: conMemoria(a),
    messages: [{
      role: 'user',
      content: [...bloquesClaude(archivos), { type: 'text', text: `Redacta un(a) **${tipo}** para este asunto, listo para que el abogado lo revise y firme.
Instrucciones del abogado: ${instrucciones || '(ninguna adicional)'}${archivos.length ? `\nDocumentos adjuntos para este escrito: ${archivos.map((x) => x.nombre).join(', ')}. Úsalos como base (hechos, fechas, datos de la resolución o promoción que se contesta) y relaciónalos como anexos.` : ''}

Requisitos:
- Estructura formal mexicana: rubro y datos del expediente, órgano al que se dirige, proemio con la personalidad, hechos o antecedentes numerados, fundamentos de derecho, puntos petitorios, protesta y firma.
- Usa los hechos, fechas y documentos de la memoria del asunto. Lo que falte, déjalo como [DATO POR COMPLETAR] en lugar de inventarlo.
- Cita los artículos aplicables. Si invocas jurisprudencia, usa solo la de la investigación previa del expediente; si no hay, indica [INSERTAR JURISPRUDENCIA VERIFICADA].
- Formato Markdown. Entrega solo el documento.` }]
    }],
    effort: 'high',
    maxTokens: 48000,
    onText,
    etiqueta: 'redacción'
  });
  return r.finalText;
}

export async function chatAsunto(a, historial, onText, buscarWeb = false) {
  const r = await run({
    system: conMemoria(a, '\n\nResponde como un asociado senior que conoce a fondo el expediente. Sé concreto y accionable.'),
    messages: historial.map((m) => ({ role: m.role, content: m.content })),
    tools: buscarWeb ? [WEB_SEARCH(3, true)] : undefined,
    effort: 'low',
    onText,
    etiqueta: 'asistente del asunto'
  });
  return r.finalText;
}

export async function chatCliente(a, historial, onText) {
  const r = await run({
    system: `Eres el asistente del portal de clientes de un despacho de abogados en México. Hablas con el cliente del asunto, no con un abogado.
- Usa SOLO la información de abajo: es lo que el despacho decidió compartir. No especules sobre la estrategia ni sobre resultados.
- Lenguaje sencillo, cálido y breve. Explica los términos legales con palabras simples.
- Si te pide asesoría nueva, una opinión sobre el resultado o algo que no está aquí, dile que lo consulte con su abogado mediante "Mensajes".
- Hoy es ${hoyISO()}.

INFORMACIÓN COMPARTIDA:
${dossierCliente(a)}`,
    messages: historial.map((m) => ({ role: m.role, content: m.content })),
    effort: 'low',
    maxTokens: 4000,
    onText
  });
  return r.finalText;
}

export async function revisarCartera(asuntos) {
  const resumen = asuntos.map((a) => `### ${a.folio} · ${a.titulo}\nMateria: ${a.materia} | Etapa: ${a.etapa} | Prioridad: ${a.prioridad}\nResumen: ${a.resumen}\nPlazos: ${a.plazos.filter((p) => !p.cumplido).map((p) => `${p.descripcion} (vence ${p.vence})`).join('; ') || 'ninguno'}\nÚltimo evento: ${a.eventos.filter((e) => e.fecha <= hoyISO()).slice(-1).map((e) => e.fecha + ' ' + e.titulo)[0] || '—'}\nMensajes del cliente sin responder: ${a.mensajes.filter((m) => m.de === 'cliente' && !m.leido).length}\nDocumentos pendientes del cliente: ${a.checklist.filter((c) => !c.hecho).map((c) => c.item).join('; ') || 'ninguno'}`).join('\n\n');
  return runJSON({
    system: SISTEMA_BASE_F() + '\nEres el socio director revisando la cartera del despacho. Detecta riesgos de vencimiento, asuntos estancados y clientes desatendidos.',
    messages: [{ role: 'user', content: `Revisa la cartera y asigna un semáforo a cada asunto con un diagnóstico breve y 2 o 3 siguientes pasos concretos.\n\n${resumen}` }],
    schema: CARTERA_SCHEMA,
    effort: 'low',
    etiqueta: 'revisión de cartera'
  });
}

const COT_SCHEMA = S({
  titulo: str,
  esquema: { type: 'string', enum: ['Por evento', 'Por etapa', 'Iguala mensual', 'Por hora', 'Mixto (fijo + cuota litis)'] },
  alcance: { type: 'string', description: 'Qué incluye y qué NO incluye, en Markdown breve' },
  conceptos: { type: 'array', items: S({ concepto: str, cantidad: { type: 'integer' }, precio: { type: 'number', description: 'Precio unitario sugerido en MXN antes de IVA' } }) },
  condiciones: str,
  supuestos: arrStr
});

/** Propuesta de cotización de honorarios (montos sugeridos que el abogado ajusta). */
export async function proponerCotizacion({ asunto, servicio, notas, tipoCliente, esquema }) {
  return runJSON({
    system: SISTEMA_BASE_F() + `\nEres el socio que cotiza honorarios en un despacho de Guadalajara, Jalisco. Propones una cotización clara, por etapas procesales reales del tipo de asunto, con montos en MXN antes de IVA razonables para el mercado local de despachos medianos. Los montos son sugerencias que el abogado ajusta: anota en "supuestos" en qué te basaste. Entre 2 y 6 conceptos, alcance de máximo 90 palabras que diga qué no incluye (gastos, derechos, segunda instancia, etc.).`,
    messages: [{ role: 'user', content: `${asunto ? `Asunto: ${asunto.folio} · ${asunto.titulo}\nMateria: ${asunto.materia} | Vía: ${asunto.via || '—'} | Etapa: ${asunto.etapa}\nResumen: ${asunto.resumen}` : ''}\nServicio solicitado: ${servicio || '(según el asunto)'}\nNotas del abogado: ${notas || '—'}\nCliente persona ${tipoCliente || 'física'}. Esquema preferido: ${esquema || 'el más adecuado'}.` }],
    schema: COT_SCHEMA,
    effort: 'low',
    etiqueta: 'cotización'
  });
}

/** Prueba rápida de la API key. */
export async function probarKey() {
  const r = await run({ system: 'Responde solo: OK', messages: [{ role: 'user', content: 'ping' }], effort: 'low', maxTokens: 200, etiqueta: 'probar key' });
  return r.finalText;
}

/**
 * Bucle de agente con herramientas del cliente (usado por Swift).
 * historial: arreglo de mensajes de la API (se modifica en sitio, solo se agregan mensajes).
 * ejecutar(nombre, input) -> resultado serializable. onTool(nombre, input) para mostrar actividad.
 */
export async function agente({ system, historial, tools, ejecutar, onText, onTool }) {
  const c = client();
  const { model } = getSettings();
  let texto = '';
  for (let i = 0; i < 8; i++) {
    const stream = c.beta.messages.stream({
      model, max_tokens: 8000, system, messages: historial, tools,
      output_config: { effort: 'low' },
      // Red de seguridad: si un bloque de razonamiento viejo ya no corresponde (p. ej. historial de una versión anterior), se descarta en vez de fallar.
      thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
      betas: ['server-side-fallback-2026-07-01', 'thinking-binding-controls-2026-08-01'], fallbacks: 'default'
    });
    let parcial = '';
    for await (const ev of stream) {
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') { parcial += ev.delta.text; onText?.(texto + parcial); }
    }
    const final = await stream.finalMessage();
    historial.push({ role: 'assistant', content: final.content });
    texto += parcial;
    metricas.unshift({ etiqueta: 'swift', modelo: final.model, out: final.usage?.output_tokens, in: final.usage?.input_tokens, fin: final.stop_reason });
    if (final.stop_reason === 'refusal') throw new Error('REFUSAL');
    if (final.stop_reason === 'max_tokens') throw new Error('La respuesta quedó incompleta. Pide algo más concreto.');
    if (final.stop_reason === 'pause_turn') continue;
    if (final.stop_reason !== 'tool_use') break;
    const resultados = [];
    for (const b of final.content) {
      if (b.type !== 'tool_use') continue;
      onTool?.(b.name, b.input);
      try {
        if (!b.input || typeof b.input !== 'object') throw new Error('Parámetros inválidos');
        const out = await ejecutar(b.name, b.input);
        resultados.push({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(out ?? { ok: true }) });
      } catch (e) {
        resultados.push({ type: 'tool_result', tool_use_id: b.id, content: String(e?.message || e), is_error: true });
      }
    }
    historial.push({ role: 'user', content: resultados });
    if (texto && !texto.endsWith('\n')) texto += '\n\n';
  }
  return texto;
}
