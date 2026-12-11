// Motor de cómputo de términos procesales (determinista, auditable).
// La IA identifica el plazo y su fundamento; este módulo hace la aritmética de calendario.

export const CALENDARIOS = {
  amparo: {
    nombre: 'Amparo / PJF (Ley de Amparo art. 19 + vacaciones judiciales)',
    fijos: ['01-01', '02-05', '03-21', '05-01', '05-05', '09-14', '09-16', '10-12', '11-20', '12-25'],
    lunes: [],
    vacaciones: [['07-16', '07-31'], ['12-16', '12-31']],
    nota: 'Art. 19 LA: sábados, domingos y días señalados. Se suman los periodos de receso del PJF (2a. quincena de julio y diciembre). Verifica acuerdos del CJF/Órgano de Administración Judicial sobre suspensión de labores.'
  },
  fiscal: {
    nombre: 'Fiscal / Administrativo federal (CFF art. 12)',
    fijos: ['01-01', '05-01', '09-16', '12-25'],
    lunes: [[2, 1], [3, 3], [11, 3]],
    vacaciones: [],
    nota: 'CFF art. 12: no se computan sábados, domingos ni días de descanso obligatorio. Las vacaciones generales del SAT/TFJA se publican cada año: agrégalas como días inhábiles adicionales.'
  },
  laboral: {
    nombre: 'Laboral (LFT art. 74)',
    fijos: ['01-01', '05-01', '09-16', '12-25'],
    lunes: [[2, 1], [3, 3], [11, 3]],
    vacaciones: [],
    sexenal: '10-01',
    nota: 'LFT art. 74 (incluye el 1o. de octubre de cada seis años por la transmisión del Ejecutivo Federal: 2030, 2036…). Los tribunales laborales pueden declarar días inhábiles adicionales; verifica su calendario.'
  },
  jalisco: {
    nombre: 'Local Jalisco – Poder Judicial (aprox.)',
    fijos: ['01-01', '05-01', '09-16', '11-02', '12-12', '12-25'],
    lunes: [[2, 1], [3, 3], [11, 3]],
    vacaciones: [['07-16', '07-31'], ['12-16', '12-31']],
    nota: 'Aproximación. El Consejo de la Judicatura de Jalisco publica su calendario anual: confirma vacaciones y días inhábiles.'
  }
};

const pad = (n) => String(n).padStart(2, '0');
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
/** Valida AAAA-MM-DD real (sin desbordes como 2026-02-30). */
export function esFechaValida(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  return toISO(fromISO(s)) === s;
}
export const TIPOS_DIAS = { habiles: 'días hábiles', naturales: 'días naturales', meses: 'meses', anios: 'años' };
export const unidad = (n, tipo, sentido) => (sentido === 'antes' ? unidadBase(n, tipo) + ' antes' : unidadBase(n, tipo));
const unidadBase = (n, tipo) => (tipo === 'meses' ? (+n === 1 ? 'mes' : 'meses') : tipo === 'anios' ? (+n === 1 ? 'año' : 'años') : (tipo === 'naturales' ? (+n === 1 ? 'día natural' : 'días naturales') : (+n === 1 ? 'día hábil' : 'días hábiles')));
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

function nthMonday(year, month, n) {
  const d = new Date(year, month - 1, 1);
  while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
  d.setDate(d.getDate() + 7 * (n - 1));
  return d;
}

/** Devuelve el motivo por el que un día es inhábil, o null si es hábil. */
export function motivoInhabil(date, calKey, extras = []) {
  const cal = CALENDARIOS[calKey] || CALENDARIOS.amparo;
  const iso = toISO(date);
  const md = iso.slice(5);
  const dow = date.getDay();
  if (dow === 0) return 'Domingo';
  if (dow === 6) return 'Sábado';
  if (cal.fijos.includes(md)) return 'Día inhábil por ley';
  for (const [m, n] of cal.lunes) if (toISO(nthMonday(date.getFullYear(), m, n)) === iso) return 'Lunes conmemorativo';
  for (const [a, b] of cal.vacaciones) if (md >= a && md <= b) return 'Vacaciones / receso';
  if (cal.sexenal && md === cal.sexenal && (date.getFullYear() - 2024) % 6 === 0) return 'Transmisión del Ejecutivo Federal';
  if (extras.includes(iso)) return 'Inhábil adicional';
  return null;
}

const siguienteHabil = (d, cal, extras) => { let x = addDays(d, 1); while (motivoInhabil(x, cal, extras)) x = addDays(x, 1); return x; };

/**
 * Calcula el vencimiento de un plazo.
 * @param {object} p { fechaNotificacion:'YYYY-MM-DD', dias:number, tipoDias:'habiles'|'naturales', calendario, surteSiguiente:boolean, extras:string[] }
 */
export function calcularPlazo(p) {
  if (!esFechaValida(p.fechaNotificacion)) throw new Error(`Fecha inválida: "${p.fechaNotificacion || '(vacía)'}". Usa AAAA-MM-DD.`);
  const cal = CALENDARIOS[p.calendario] ? p.calendario : 'amparo';
  const extras = p.extras || [];
  const dias = Math.max(1, parseInt(p.dias, 10) || 1);
  const notif = fromISO(p.fechaNotificacion);
  if (p.sentido === 'antes') {
    // Plazo hacia atrás (p. ej. art. 119 LA: anunciar pruebas N días hábiles antes de la audiencia,
    // sin contar el de la audiencia ni el del anuncio). Vence el día hábil anterior a los N días completos.
    const habiles = p.tipoDias !== 'naturales';
    let d = notif; let n = 0; const detalle = [{ fecha: toISO(notif), estado: 'efectos', motivo: 'Fecha de referencia (no se cuenta)' }];
    while (n < dias) {
      d = addDays(d, -1);
      const motivo = habiles ? motivoInhabil(d, cal, extras) : null;
      if (motivo) { detalle.push({ fecha: toISO(d), estado: 'inh', motivo }); continue; }
      n++; detalle.push({ fecha: toISO(d), estado: 'cuenta', n });
    }
    let vence = addDays(d, -1);
    while (motivoInhabil(vence, cal, extras)) vence = addDays(vence, -1);
    detalle.push({ fecha: toISO(vence), estado: 'vence' });
    return { inicio: toISO(d), efectos: toISO(notif), vence: toISO(vence), detalle: detalle.reverse(), calendario: cal, antes: true };
  }
  if (p.tipoDias === 'meses' || p.tipoDias === 'anios') {
    // Plazos por meses o años: vencen el día equivalente del mes/año (o el último día si no existe); si es inhábil, el siguiente hábil.
    const meses = p.tipoDias === 'anios' ? dias * 12 : dias;
    const objetivo = new Date(notif.getFullYear(), notif.getMonth() + meses, 1);
    const ultimo = new Date(objetivo.getFullYear(), objetivo.getMonth() + 1, 0).getDate();
    let vence = new Date(objetivo.getFullYear(), objetivo.getMonth(), Math.min(notif.getDate(), ultimo));
    const original = toISO(vence);
    while (motivoInhabil(vence, cal, extras)) vence = addDays(vence, 1);
    return { inicio: toISO(addDays(notif, 1)), efectos: toISO(notif), vence: toISO(vence), detalle: [{ fecha: original, estado: original === toISO(vence) ? 'vence' : 'inh', motivo: original === toISO(vence) ? null : 'Inhábil: se corre al siguiente hábil' }, ...(original === toISO(vence) ? [] : [{ fecha: toISO(vence), estado: 'vence' }])], corrido: original !== toISO(vence), calendario: cal };
  }
  const efectos = p.surteSiguiente ? siguienteHabil(notif, cal, extras) : notif;
  const detalle = [];
  let vence;
  if (p.tipoDias === 'naturales') {
    vence = addDays(efectos, dias);
    let corrido = false;
    while (motivoInhabil(vence, cal, extras)) { vence = addDays(vence, 1); corrido = true; }
    for (let d = addDays(notif, 1), i = 0; d <= vence && i < 400; d = addDays(d, 1), i++) {
      const iso = toISO(d);
      const n = Math.round((d - efectos) / 864e5);
      detalle.push({ fecha: iso, estado: iso === toISO(vence) ? 'vence' : (iso === toISO(efectos) ? 'efectos' : (n > 0 ? 'cuenta' : 'inh')), n: n > 0 ? n : null, motivo: n > 0 ? null : 'Antes del cómputo' });
    }
    return { inicio: toISO(addDays(efectos, 1)), efectos: toISO(efectos), vence: toISO(vence), detalle, corrido, calendario: cal };
  }
  let count = 0;
  let d = notif;
  let inicio = null;
  let guard = 0;
  while (count < dias && guard++ < 800) {
    d = addDays(d, 1);
    const iso = toISO(d);
    const motivo = motivoInhabil(d, cal, extras);
    if (iso <= toISO(efectos)) {
      detalle.push({ fecha: iso, estado: iso === toISO(efectos) && p.surteSiguiente ? 'efectos' : 'inh', motivo: motivo || 'Surte efectos la notificación' });
      continue;
    }
    if (motivo) { detalle.push({ fecha: iso, estado: 'inh', motivo }); continue; }
    count++;
    if (!inicio) inicio = iso;
    detalle.push({ fecha: iso, estado: count === dias ? 'vence' : 'cuenta', n: count });
  }
  vence = d;
  return { inicio, efectos: toISO(efectos), vence: toISO(vence), detalle, calendario: cal };
}

/** Días naturales que faltan desde hoy hasta la fecha (negativo si ya pasó). */
export function diasRestantes(iso, hoy = new Date()) {
  const a = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return Math.round((fromISO(iso) - a) / 864e5);
}

export function semaforo(iso) {
  const r = diasRestantes(iso);
  if (r < 0) return 'gris';
  if (r <= 5) return 'rojo';
  if (r <= 15) return 'amarillo';
  return 'verde';
}

/** Genera un archivo .ics para el calendario del abogado. */
export function ics({ titulo, fecha, descripcion = '' }) {
  const f = fecha.replace(/-/g, '');
  const fin = toISO(addDays(fromISO(fecha), 1)).replace(/-/g, '');
  const esc = (s) => String(s).replace(/[,;]/g, '\\$&').replace(/\n/g, '\\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DENVER//ES', 'BEGIN:VEVENT',
    `UID:${Date.now()}@denver`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${f}`, `DTEND;VALUE=DATE:${fin}`, `SUMMARY:${esc('⚖️ VENCE: ' + titulo)}`, `DESCRIPTION:${esc(descripcion)}`,
    'BEGIN:VALARM', 'TRIGGER:-P3D', 'ACTION:DISPLAY', 'DESCRIPTION:Vence término en 3 días', 'END:VALARM',
    'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:Vence término mañana', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n');
}
