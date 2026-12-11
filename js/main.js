import { db, save, getAbogado, mensajesSinLeer, proximosPlazos, actividad, resetDemo, importar } from './store.js';
import { on, esc, toast, iniciales, modal, closeModal, formData, descargar } from './ui.js';
import { getSettings, setSettings, hasKey, probarKey, errorHumano, MODELOS, investigar } from './ai.js';
import { diasRestantes } from './plazos.js';
import { marca, logoSVG, setFavicon } from './brand.js';
import { renderDashboard, renderAsuntos, renderNuevo, renderInvestigacion, renderTerminos } from './views/despacho.js';
import { renderAgenda } from './views/agenda.js';
import { renderExpedientes } from './views/expedientes.js';
import { renderClientes } from './views/clientes.js';
import { renderCotizaciones } from './views/cotizaciones.js';
import { renderAsunto } from './views/asunto.js';
import { renderPortal } from './views/portal.js';
import { initSwift, syncSwift } from './swift.js';
import { GOOGLE_CLIENT_ID } from './config.js';
import { gEntrar, gSesion, gPermiso, gConScopes, gSalir, gDesconectar, gUsuarioActual, gCorreo, gErrorHumano } from './google.js';
import { monitorearDrive, exportarControlSheets } from './agenda.js';
import { nubeActiva, observarSesion, entrarConGoogle, entrarConUsuario, salir, iniciarAbogado, iniciarCliente, errorNube, cambiarContrasena, usuarioActual, esCuentaUsuario, usuarioDeCorreo, leerAjustesNube, guardarAjustesNube } from './nube.js';
import { renderAccesos } from './views/accesos.js';
import { emo } from './emojis.js';
import { enNube, setDB } from './store.js';

const G_ICON = `<svg class="g-logo" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;
export { G_ICON };

const SESSION_KEY = 'nucleo.session';
export const session = {
  get() { try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { return null; } },
  set(s) { sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); },
  clear() { sessionStorage.removeItem(SESSION_KEY); }
};

export const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
window.addEventListener('hashchange', () => render());
// Tiempo real: si los datos cambian en otra pestaña (p. ej. el cliente acepta una cotización en su portal),
// se redibuja la vista, salvo que el usuario esté escribiendo.
window.addEventListener('db-cambio', (e) => {
  if (e.detail?.origen !== 'remoto') return;
  const f = document.activeElement;
  if (f && /INPUT|TEXTAREA|SELECT/.test(f.tagName) && f.closest('#root')) { pendienteRender = true; return; }
  render();
});
let pendienteRender = false;
document.addEventListener('focusout', () => { if (pendienteRender) { pendienteRender = false; setTimeout(() => { if (!document.activeElement || !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) render(); }, 50); } });

// ---------------------------------------------------------------------------
// Render principal y control de acceso por rol
// ---------------------------------------------------------------------------
export function render() {
  const root = document.getElementById('root');
  const s = session.get();
  const [, ruta = '', ...params] = (location.hash || '#/').split('/');
  queueMicrotask(syncSwift);
  if (nubeActiva() && cargandoNube) { root.innerHTML = `<div class="boot-screen" role="status" aria-live="polite"><div class="boot-logo">${logoSVG(84)}</div><b>DENVER</b><small>Legal AI</small><p>${esc(cargandoNube)}</p><span class="boot-bar"><i></i></span></div>`; return; }
  if (!s) { root.innerHTML = loginView(); return; }

  if (s.rol === 'cliente') {
    // El cliente solo puede ver su portal y únicamente su asunto.
    if (ruta !== 'portal') { history.replaceState(null, '', '#/portal'); }
    root.innerHTML = renderPortal(s.asuntoId);
    return;
  }

  const ab = getAbogado(s.abogadoId);
  let main;
  switch (ruta) {
    case 'asuntos': main = renderAsuntos(); break;
    case 'asunto': main = renderAsunto(params[0], params[1] || 'resumen'); break;
    case 'nuevo': main = renderNuevo(); break;
    case 'investigacion': main = renderInvestigacion(); break;
    case 'terminos': main = renderTerminos(); break;
    case 'agenda': main = renderAgenda(); break;
    case 'expedientes': main = renderExpedientes(); break;
    case 'clientes': main = renderClientes(); break;
    case 'cotizaciones': main = renderCotizaciones(params[0], params[1]); break;
    case 'accesos': main = nubeActiva() ? renderAccesos() : renderDashboard(ab); break;
    default: main = renderDashboard(ab);
  }
  const activo = (r) => (ruta === r || (r === 'dashboard' && !ruta) || (r === 'asuntos' && ruta === 'asunto') ? 'active' : '');
  const urg = proximosPlazos().filter((p) => diasRestantes(p.vence) <= 7 && diasRestantes(p.vence) >= 0).length;
  const sinLeer = mensajesSinLeer();
  root.innerHTML = `<div class="app">
    <aside class="sidebar">
      ${marca(esc(db.despacho.nombre), '#/dashboard')}
      <nav class="nav">
        <a href="#/dashboard" class="${activo('dashboard')}"><span class="ico">${emo('inicio')}</span>Dashboard</a>
        <a href="#/asuntos" class="${activo('asuntos')}"><span class="ico">${emo('asuntos')}</span>Asuntos ${sinLeer ? `<span class="pill">${sinLeer}</span>` : ''}</a>
        <a href="#/nuevo" class="${activo('nuevo')}"><span class="ico">${emo('nuevo')}</span>Recepción de asunto</a>
        <div class="nav-label">Herramientas</div>
        <a href="#/expedientes" class="${activo('expedientes')}"><span class="ico">${emo('expedientes')}</span>Expedientes</a>
        <a href="#/clientes" class="${activo('clientes')}"><span class="ico">${emo('clientes')}</span>Clientes</a>
        <a href="#/cotizaciones" class="${activo('cotizaciones')}"><span class="ico">${emo('cotizacion')}</span>Cotizaciones ${db.cotizaciones.filter((c) => c.estado === 'enviada').length ? `<span class="pill">${db.cotizaciones.filter((c) => c.estado === 'enviada').length}</span>` : ''}</a>
        <a href="#/terminos" class="${activo('terminos')}"><span class="ico">${emo('termino')}</span>Términos ${urg ? `<span class="pill">${urg}</span>` : ''}</a>
        <a href="#/investigacion" class="${activo('investigacion')}"><span class="ico">${emo('balanza')}</span>Investigación jurídica</a>
        <a href="#/agenda" class="${activo('agenda')}"><span class="ico">${emo('agenda')}</span>Agenda y reuniones</a>
        ${nubeActiva() ? `<div class="nav-label">Despacho</div><a href="#/accesos" class="${activo('accesos')}"><span class="ico">${emo('llave')}</span>Usuarios y accesos</a>` : ''}
        <div class="nav-label">Google Workspace</div>
        ${gConScopes() ? `<a href="#" data-act="g-sheets"><span class="ico">${emo('sheets')}</span>Control en Sheets</a><a href="#" data-act="g-drive-sync"><span class="ico">${emo('drive')}</span>Revisar Drive</a>${db.google?.raizLink ? `<a href="${db.google.raizLink}" target="_blank" rel="noopener"><span class="ico">${emo('carpeta')}</span>Abrir Drive del despacho</a>` : ''}`
          : `<a href="#" data-act="g-conectar" class="g-conectar"><span class="ico">${G_ICON}</span><span>Conectar Google<small>Un clic · solo se pide una vez</small></span></a>`}
      </nav>
      <div class="side-foot">
        <a href="#" class="ai-status ${hasKey() ? 'on' : 'off'}" data-act="ajustes" style="color:inherit;text-decoration:none">${hasKey() ? 'IA conectada · ' + esc(getSettings().model) : 'IA sin configurar: Ajustes'}</a>
        ${gConScopes() ? `<div class="g-status">${G_ICON}<span>${esc(gCorreo())}</span><button class="g-x" data-act="g-desconectar" title="Desconectar Google de DENVER">✕</button></div>` : ''}
        <div class="side-user">${(gSesion() || gPermiso())?.foto ? `<img class="avatar" src="${esc((gSesion() || gPermiso()).foto)}" referrerpolicy="no-referrer" alt="">` : `<div class="avatar">${iniciales(ab.nombre)}</div>`}<div><b>${esc(ab.nombre)}</b><small>${esc(ab.rol)} · Abogado</small></div></div>
        ${nubeActiva() ? `<div class="g-status" title="Datos guardados en la nube en tiempo real"><span class="live" style="padding:3px 9px"><i></i>Nube en vivo</span><span>${esc(usuarioDeCorreo(s.correo || ''))}</span></div>` : ''}
        <div class="row"><button class="btn sm ghost" data-act="ajustes">⚙ Ajustes</button>${nubeActiva() && esCuentaUsuario(s.correo) ? '<button class="btn sm ghost" data-act="cambiar-pass">🔒</button>' : ''}<button class="btn sm ghost" data-act="logout">Salir</button></div>
      </div>
    </aside>
    <main class="view" id="view">${main}</main>
  </div>`;
  window.dispatchEvent(new CustomEvent('rendered', { detail: { ruta, params } }));
}

// ---------------------------------------------------------------------------
// Login con dos accesos: abogado y cliente
// ---------------------------------------------------------------------------
let loginModo = 'abogado';
let cargandoNube = nubeActiva() ? 'Conectando…' : '';
function loginView() {
  if (nubeActiva()) return loginNubeView();
  const ab = loginModo === 'abogado';
  return `<div class="login">
    <section class="login-hero">
      ${marca('Legal AI')}
      <h1>You can see <em>everything</em>. Miss nothing.</h1><div class="slogan-firma">— DENVER Legal AI</div>
      <p>Desde la recepción del cliente hasta la sentencia: expediente vivo, términos computados, escritos, jurisprudencia y un portal para que el cliente vea solo lo que debe ver.</p>
      <div class="features">
        <div>✦ Recepción con IA y alta del expediente</div><div>⏱ Términos en días hábiles con calendario</div>
        <div>🧠 Memoria y análisis de documentos</div><div>⚖ Jurisprudencia con búsqueda en vivo</div>
        <div>✍ Demandas, promociones y escritos</div><div>🔐 Portal del cliente con acceso separado</div>
        <div>📅 Google Calendar, Meet, Drive, Docs y Sheets</div><div>👽 Swift, tu asistente que agenda y responde</div>
      </div>
    </section>
    <section class="login-panel">
      <div class="login-card">
        <h2 style="font-size:24px;font-weight:800;margin-bottom:6px">Bienvenido</h2>
        <p class="muted" style="margin:0 0 20px">Elige cómo quieres entrar.</p>
        <div class="seg"><button class="${ab ? 'on' : ''}" data-act="login-modo" data-m="abogado">Soy abogado</button><button class="${!ab ? 'on' : ''}" data-act="login-modo" data-m="cliente">Soy cliente</button></div>
        <button class="btn google lg" style="width:100%;margin-bottom:6px" data-act="login-google" data-rol="${loginModo}">${G_ICON} Continuar con Google</button>
        <div class="divider">o entra con tus datos</div>
        ${ab ? `<form class="stack" data-submit="login-abogado">
            <div class="field"><label>Correo</label><input class="input" name="email" value="abogado@demo.mx" autocomplete="username"></div>
            <div class="field"><label>PIN</label><input class="input" name="pin" type="password" value="2026" autocomplete="current-password"></div>
            <button class="btn primary lg">Entrar al despacho</button>
            <div class="demo-hint">Demo: <b>abogado@demo.mx</b> · PIN <b>2026</b> (o daniel@demo.mx)</div>
          </form>`
        : `<form class="stack" data-submit="login-cliente">
            <div class="field"><label>Folio del asunto</label><input class="input" name="folio" placeholder="NL-2026-001" value="NL-2026-001"></div>
            <div class="field"><label>Código de acceso (6 dígitos)</label><input class="input" name="codigo" placeholder="••••••" inputmode="numeric" maxlength="6" value="482915"></div>
            <button class="btn primary lg">Ver mi asunto</button>
            <div class="demo-hint">Tu abogado te comparte el folio y el código. Solo verás la información que el despacho decida compartir contigo.<br>Demo: NL-2026-001 · 482915</div>
          </form>`}
      </div>
    </section>
  </div>`;
}

function loginNubeView() {
  return `<div class="login">
    <section class="login-hero">
      ${marca('Legal AI')}
      <h1>You can see <em>everything</em>. Miss nothing.</h1><div class="slogan-firma">— DENVER Legal AI</div>
      <p>Abogados y clientes entran con su cuenta de Google o con su usuario. Cada quien ve solo lo que le corresponde, actualizado en tiempo real.</p>
      <div class="features">
        <div>✦ Recepción con IA y alta del expediente</div><div>⏱ Términos en días hábiles con calendario</div>
        <div>🧠 Memoria y análisis de documentos</div><div>⚖ Jurisprudencia con búsqueda en vivo</div>
        <div>🔐 Portal del cliente con acceso separado</div><div>👽 Swift, tu asistente que agenda y responde</div>
      </div>
    </section>
    <section class="login-panel">
      <div class="login-card">
        <h2 style="font-size:24px;font-weight:800;margin-bottom:6px">Bienvenido</h2>
        <p class="muted" style="margin:0 0 20px">Abogados y clientes entran por aquí.</p>
        <button class="btn google lg" style="width:100%;margin-bottom:6px" data-act="login-google-nube">${G_ICON} Continuar con Google</button>
        <div class="divider">o con tu usuario</div>
        <form class="stack" data-submit="login-nube">
          <div class="field"><label>Usuario</label><input class="input" name="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="tu usuario" required></div>
          <div class="field"><label>Contraseña</label><input class="input" name="contrasena" type="password" autocomplete="current-password" required></div>
          <button class="btn primary lg">Entrar</button>
          <div class="demo-hint">Tu despacho te da tu usuario y contraseña. Si eres cliente, verás solo la información de tu asunto que el despacho comparte contigo.</div>
        </form>
        <a class="btn lg demo-link" href="?demo" style="width:100%;margin-top:14px;justify-content:center">✦ Probar DENVER sin cuenta (demo con datos ficticios)</a>
      </div>
    </section>
  </div>`;
}

on({
  'login-google-nube': async () => { try { await entrarConGoogle(); } catch (e) { toast(errorNube(e), 'error', 7000); } },
  'login-nube': async (f) => {
    const { usuario, contrasena } = formData(f);
    const b = f.querySelector('button'); b.disabled = true; b.innerHTML = '<span class="spin"></span> Entrando…';
    try { await entrarConUsuario(usuario, contrasena); }
    catch (e) { toast(errorNube(e), 'error', 6000); b.disabled = false; b.textContent = 'Entrar'; }
  },
  'cambiar-pass': () => modal({
    title: 'Cambiar mi contraseña',
    body: '<form class="stack" data-submit="cambiar-pass-ok" id="f-pass"><div class="field"><label>Nueva contraseña (mínimo 8 caracteres)</label><input class="input" type="password" name="p1" autocomplete="new-password" required minlength="8"></div><div class="field"><label>Repítela</label><input class="input" type="password" name="p2" autocomplete="new-password" required></div></form>',
    foot: '<button class="btn" data-act="modal-close">Cancelar</button><button class="btn primary" type="submit" form="f-pass">Guardar</button>'
  }),
  'cambiar-pass-ok': async (f) => {
    const { p1, p2 } = formData(f);
    if (p1.length < 8) return toast('Mínimo 8 caracteres', 'error');
    if (p1 !== p2) return toast('Las contraseñas no coinciden', 'error');
    try { await cambiarContrasena(p1); closeModal(); toast('Contraseña actualizada ✓', 'ok'); } catch (e) { toast(errorNube(e), 'error', 7000); }
  },
  'login-modo': (el) => { loginModo = el.dataset.m; render(); },
  'login-abogado': (f) => {
    const { email, pin } = formData(f);
    const ab = db.abogados.find((a) => a.email.toLowerCase() === email.trim().toLowerCase() && a.pin === pin.trim());
    if (!ab) return toast('Correo o PIN incorrectos', 'error');
    session.set({ rol: 'abogado', abogadoId: ab.id, nombre: ab.nombre });
    location.hash = '#/dashboard';
    render();
    monitoreoProgramado();
  },
  'login-cliente': (f) => {
    const { folio, codigo } = formData(f);
    const a = db.asuntos.find((x) => x.folio.toUpperCase() === folio.trim().toUpperCase() && x.cliente.codigo === codigo.trim());
    if (!a) return toast('Folio o código incorrectos', 'error');
    session.set({ rol: 'cliente', asuntoId: a.id, nombre: a.cliente.contacto || a.cliente.nombre });
    location.hash = '#/portal';
    render();
  },
  'login-google': async (el) => {
    const rol = el.dataset.rol;
    try {
      const g = await gEntrar(rol);
      const email = g.email.toLowerCase();
      if (rol === 'abogado') {
        let ab = db.abogados.find((a) => a.email.toLowerCase() === email);
        if (!ab) {
          // Primer acceso con Google: se da de alta como abogado del despacho.
          ab = { id: 'ab' + Date.now(), nombre: g.nombre, email: g.email, pin: '', rol: 'Abogado' };
          db.abogados.push(ab); actividad(`Alta de ${g.nombre} con Google`); save();
        }
        session.set({ rol: 'abogado', abogadoId: ab.id, nombre: ab.nombre });
        location.hash = '#/dashboard'; render(); monitoreoProgramado(); syncDrive();
      } else {
        const a = db.asuntos.find((x) => (x.cliente.email || '').toLowerCase() === email);
        if (!a) { gSalir(); return toast(`${g.email} no está registrado como cliente. Pide a tu abogado que lo agregue, o entra con folio y código.`, 'error', 8000); }
        session.set({ rol: 'cliente', asuntoId: a.id, nombre: a.cliente.contacto || a.cliente.nombre });
        location.hash = '#/portal'; render();
      }
      toast(`Sesión iniciada con Google: ${g.email}`, 'ok');
    } catch (e) {
      if (e.message === 'GOOGLE_SIN_CLIENT_ID') { toast(gErrorHumano(e), 'error', 6000); abrirAjustes(); }
      else toast(gErrorHumano(e), 'error', 7000);
    }
  },
  'g-conectar': async () => {
    const c = session.get()?.correo || '';
    try { const g = await gEntrar('abogado', esCuentaUsuario(c) ? '' : c); toast(`Google conectado: ${g.email}. Ya no te lo volverá a pedir.`, 'ok', 6000); render(); syncDrive(); }
    catch (e) { toast(gErrorHumano(e), 'error', 7000); if (e.message === 'GOOGLE_SIN_CLIENT_ID') abrirAjustes(); }
  },
  'g-sheets': async () => {
    toast('Actualizando control de expedientes en Google Sheets…');
    try { const r = await exportarControlSheets(); toast('Sheets actualizado ✓', 'ok'); window.open(r.url, '_blank', 'noopener'); render(); }
    catch (e) { toast(gErrorHumano(e), 'error', 7000); }
  },
  'g-drive-sync': async () => { await syncDrive(true); },
  'g-desconectar': (el, ev) => { ev?.preventDefault?.(); if (!confirm('¿Desconectar Google de DENVER? Calendar y Drive dejarán de sincronizarse y Google te pedirá permiso otra vez al reconectar.')) return; gDesconectar(); toast('Google desconectado', 'ok'); render(); },
  logout: async () => { gSalir(); session.clear(); if (nubeActiva()) { await salir().catch(() => {}); location.hash = '#/'; location.reload(); return; } location.hash = '#/'; render(); },
  ajustes: () => abrirAjustes(),
  'guardar-ajustes': async () => {
    const m = document.querySelector('.modal');
    const apiKey = m.querySelector('[name=apiKey]').value.trim();
    const model = m.querySelector('[name=model]').value;
    const nombre = m.querySelector('[name=despacho]').value.trim();
    const googleClientId = m.querySelector('[name=googleClientId]').value.trim();
    const zoomUrl = m.querySelector('[name=zoomUrl]').value.trim();
    if (zoomUrl && !/^https:\/\/([\w-]+\.)?zoom\.us\//.test(zoomUrl)) return toast('El enlace de Zoom debe empezar con https://…zoom.us/', 'error');
    setSettings({ apiKey, model, googleClientId, zoomUrl });
    if (nombre) { db.despacho.nombre = nombre; save(); }
    if (nubeActiva()) guardarAjustesNube({ apiKey, model, googleClientId, zoomUrl }).catch((e) => toast('No se guardaron los ajustes en la nube: ' + errorNube(e), 'error'));
    if (!apiKey) { closeModal(); render(); return toast('Ajustes guardados (sin API key la IA queda desactivada).'); }
    const btn = m.querySelector('[data-act=guardar-ajustes]');
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Probando conexión…';
    try { await probarKey(); toast('IA conectada correctamente ✓', 'ok'); closeModal(); render(); }
    catch (e) { toast(errorHumano(e), 'error', 7000); btn.disabled = false; btn.textContent = 'Guardar y probar'; }
  },
  'exportar-datos': () => descargar(`denver-respaldo-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(db, null, 2), 'application/json'),
  'importar-datos': () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json';
    inp.onchange = async () => { try { importarDatos(JSON.parse(await inp.files[0].text())); closeModal(); render(); } catch (e) { toast('Archivo inválido', 'error'); } };
    inp.click();
  },
  'reset-demo': () => { if (confirm('¿Restaurar los datos de demostración? Se perderán los cambios hechos en este navegador.')) { resetDemo(); closeModal(); toast('Datos de demostración restaurados', 'ok'); render(); } }
});

/** En la nube, importar AGREGA (o actualiza) asuntos y cotizaciones sin borrar lo demás. */
export function importarDatos(json) {
  if (!enNube()) { importar(json); toast('Datos importados', 'ok'); return; }
  let n = 0;
  for (const a of json.asuntos || []) { const i = db.asuntos.findIndex((x) => x.id === a.id); if (i >= 0) db.asuntos[i] = a; else db.asuntos.push(a); n++; }
  for (const c of json.cotizaciones || []) { const i = db.cotizaciones.findIndex((x) => x.id === c.id); if (i >= 0) db.cotizaciones[i] = c; else db.cotizaciones.push(c); }
  for (const ab of json.abogados || []) if (!db.abogados.some((x) => x.id === ab.id)) db.abogados.push(ab);
  actividad(`Importación: ${n} asunto(s)`); save(); setDB(db);
  toast(`${n} asunto(s) importado(s) a la nube ✓`, 'ok');
}
window.__denverImportar = (json) => importarDatos(json);

function abrirAjustes() {
  const s = getSettings();
  modal({
    title: 'Ajustes',
    body: `<div class="stack">
      <div class="field"><label>Nombre del despacho</label><input class="input" name="despacho" value="${esc(db.despacho.nombre)}"></div>
      <div class="field"><label>API key de Claude (Anthropic)</label><input class="input mono" name="apiKey" type="password" placeholder="sk-ant-…" value="${esc(s.apiKey)}">
        <span class="tiny muted">${nubeActiva() ? 'Se guarda cifrada en tránsito en la nube del despacho, visible solo para abogados, y se envía directo a api.anthropic.com.' : 'Se guarda solo en este navegador (localStorage) y se envía directo a api.anthropic.com.'} Consíguela en console.anthropic.com → API Keys.</span></div>
      <div class="field"><label>ID de cliente de Google (OAuth)</label><input class="input mono" name="googleClientId" placeholder="123456-abc.apps.googleusercontent.com" value="${esc(s.googleClientId || GOOGLE_CLIENT_ID)}">
        <span class="tiny muted">${GOOGLE_CLIENT_ID ? '✓ Ya viene configurado para este despacho: no tienes que cambiar nada. ' : ''}Habilita "Continuar con Google", Calendar + Meet, Drive, Docs y Sheets. Se crea en console.cloud.google.com → Clientes OAuth (Aplicación web). Origen autorizado: <code>${esc(location.origin)}</code></span></div>
      <div class="field"><label>Enlace de Zoom del despacho (opcional)</label><input class="input mono" name="zoomUrl" placeholder="https://us05web.zoom.us/j/1234567890?pwd=…" value="${esc(s.zoomUrl)}">
        <span class="tiny muted">Tu sala personal de Zoom, para clientes que no usan Google Meet.</span></div>
      <div class="field"><label>Modelo</label><select class="input" name="model">${MODELOS.map((m) => `<option value="${m.id}" ${m.id === s.model ? 'selected' : ''}>${m.nombre}</option>`).join('')}</select></div>
      ${nubeActiva() ? '<div class="banner info">☁ Los expedientes se guardan en la nube del despacho (Firebase) y se sincronizan en tiempo real. La API key se comparte solo con los abogados del despacho.</div>' : '<div class="banner info">🔐 Modo demo: los expedientes se guardan en este navegador.</div>'}
      <div class="row"><button class="btn sm" data-act="exportar-datos">⬇ Exportar respaldo</button><button class="btn sm" data-act="importar-datos">⬆ Importar</button><span class="spacer"></span>${nubeActiva() ? '' : '<button class="btn sm danger" data-act="reset-demo">Restaurar demo</button>'}</div>
    </div>`,
    foot: '<button class="btn" data-act="modal-close">Cancelar</button><button class="btn primary" data-act="guardar-ajustes">Guardar y probar</button>'
  });
}

// ---------------------------------------------------------------------------
// Monitoreo programado de jurisprudencia: al entrar, actualiza los asuntos con
// monitoreo activo cuya última investigación tenga más de 7 días.
// ---------------------------------------------------------------------------
let monitoreando = false;
export async function monitoreoProgramado() {
  if (monitoreando || !hasKey()) return;
  const semana = 7 * 864e5;
  const pendientes = db.asuntos.filter((a) => a.monitoreo && !a.archivado && a.temas?.length && a.ultimaInvestigacion && Date.now() - new Date(a.ultimaInvestigacion).getTime() > semana);
  if (!pendientes.length) return;
  monitoreando = true;
  toast(`Monitoreo jurisprudencial: actualizando ${pendientes.length} asunto(s) en segundo plano…`);
  for (const a of pendientes) {
    try {
      const consulta = `Actualización semanal: criterios nuevos o relevantes sobre ${a.temas.join('; ')}`;
      const r = await investigar(a, consulta);
      a.investigaciones.unshift({ id: 'inv' + Date.now(), fecha: new Date().toISOString(), consulta, ...r, automatica: true });
      a.ultimaInvestigacion = new Date().toISOString();
      actividad(`Monitoreo automático de jurisprudencia completado en ${a.folio}`, a.id);
      save();
    } catch (e) { console.warn(e); }
  }
  monitoreando = false;
  toast('Monitoreo jurisprudencial completado ✓', 'ok');
}

// Monitoreo de las carpetas de Drive de cada expediente (al entrar y cada 5 minutos).
export async function syncDrive(manual = false) {
  if (!gConScopes()) { if (manual) toast('Conecta Google primero.', 'error'); return; }
  try {
    const n = await monitorearDrive();
    if (n) { toast(`📁 ${n} documento(s) nuevo(s) en Google Drive. Están en la pestaña Documentos de cada asunto.`, 'ok', 7000); render(); }
    else if (manual) toast('Drive revisado: sin documentos nuevos.', 'ok');
  } catch (e) { if (manual) toast(gErrorHumano(e), 'error'); }
}
setInterval(() => { if (session.get()?.rol === 'abogado') syncDrive(); }, 5 * 60 * 1000);

setFavicon();
initSwift(() => session.get(), () => render());
if (nubeActiva()) {
  session.clear();
  render();
  window.addEventListener('nube-estado', (e) => { if (!e.detail.ok) toast('Sin guardar en la nube: ' + e.detail.error, 'error', 8000); });
  window.addEventListener('nube-entrada', (e) => toast(`📥 ${e.detail.n} novedad(es) del portal de clientes`, 'ok', 6000));
  observarSesion(async (r) => {
    if (!r) { session.clear(); cargandoNube = ''; render(); return; }
    if (!r.acceso) { cargandoNube = ''; session.clear(); render(); toast(`${r.user.email} no tiene acceso a DENVER. Pide a tu despacho que te dé de alta.`, 'error', 9000); await salir().catch(() => {}); return; }
    const acc = r.acceso; const correo = (r.user.email || '').toLowerCase();
    gUsuarioActual(esCuentaUsuario(correo) ? '' : correo);
    try {
      cargandoNube = acc.rol === 'cliente' ? 'Cargando tu asunto…' : 'Cargando el despacho…'; render();
      if (acc.rol === 'cliente') {
        await iniciarCliente(acc);
        session.set({ rol: 'cliente', asuntoId: acc.asuntoId, nombre: acc.nombre || r.user.displayName || usuarioDeCorreo(correo), correo });
        cargandoNube = ''; location.hash = '#/portal';
      } else {
        // Ajustes y expedientes se piden a la vez (antes iban uno tras otro).
        const [aj] = await Promise.all([leerAjustesNube().catch(() => null), iniciarAbogado(acc, r.user)]);
        if (aj) { const s = getSettings(); setSettings({ apiKey: s.apiKey || aj.apiKey || '', model: aj.model || s.model, googleClientId: s.googleClientId || aj.googleClientId || '', zoomUrl: s.zoomUrl || aj.zoomUrl || '' }); }
        const ab = db.abogados.find((x) => x.id === acc.abogadoId);
        session.set({ rol: 'abogado', abogadoId: acc.abogadoId, nombre: ab?.nombre || acc.nombre, correo });
        cargandoNube = ''; if (!location.hash || location.hash === '#/' || location.hash === '#/portal') location.hash = '#/dashboard';
        monitoreoProgramado();
      }
      render();
      toast(`Hola, ${(acc.nombre || r.user.displayName || usuarioDeCorreo(correo)).split(' ')[0]} 👋`, 'ok');
    } catch (e) { console.error(e); cargandoNube = ''; session.clear(); render(); toast(errorNube(e), 'error', 9000); }
  });
} else {
  render();
  if (session.get()?.rol === 'abogado') { monitoreoProgramado(); syncDrive(); }
}
