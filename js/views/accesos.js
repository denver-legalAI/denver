// Usuarios y accesos (modo nube): quién entra a DENVER, con qué rol y a qué asunto.
import { db } from '../store.js';
import { esc, on, toast, formData, fFecha } from '../ui.js';
import { listarAccesos, crearAcceso, quitarAcceso, errorNube, esCuentaUsuario, usuarioDeCorreo } from '../nube.js';
import { render, session } from '../main.js';

let lista = null; let cargando = false;
async function cargar() {
  if (cargando) return; cargando = true;
  try { lista = await listarAccesos(); } catch (e) { toast(errorNube(e), 'error'); lista = []; }
  cargando = false; render();
}

export function renderAccesos() {
  if (!lista) { cargar(); }
  const asunto = (id) => db.asuntos.find((a) => a.id === id);
  return `<div class="page-head"><div><h1>Usuarios y accesos</h1><p>Abogados y clientes pueden entrar con su cuenta de Google, con un usuario y contraseña, o con ambos. El cliente solo ve su asunto y lo que el despacho comparte.</p></div></div>
  <div class="grid g-main">
    <div class="card"><div class="card-head"><h3>Accesos activos</h3><button class="btn sm" data-act="acc-recargar">⟳</button></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Entra con</th><th>Nombre</th><th>Rol</th><th>Asunto</th><th>Alta</th><th></th></tr></thead><tbody>
      ${lista ? lista.map((x) => `<tr><td>${esCuentaUsuario(x.correo) ? `👤 <b>${esc(usuarioDeCorreo(x.correo))}</b><div class="tiny muted">usuario y contraseña</div>` : `<span class="g-ico">G</span> ${esc(x.correo)}<div class="tiny muted">cuenta de Google</div>`}</td>
        <td>${esc(x.nombre || '—')}</td><td><span class="badge ${x.rol === 'abogado' ? 'accent' : ''}">${esc(x.rol)}</span></td>
        <td class="small">${x.rol === 'cliente' ? esc(asunto(x.asuntoId)?.folio || x.asuntoId || '—') : '—'}</td><td class="small">${x.alta ? fFecha(x.alta.slice(0, 10)) : '—'}</td>
        <td>${x.correo === session.get()?.correo ? '<span class="tiny muted">tú</span>' : `<button class="btn sm ghost danger" data-act="acc-quitar" data-c="${esc(x.correo)}">Quitar</button>`}</td></tr>`).join('') : '<tr><td colspan="6"><span class="spin"></span> Cargando…</td></tr>'}
      </tbody></table></div></div>
    <div class="card card-pad"><h3 class="ch-title">Dar acceso</h3>
      <form class="stack" data-submit="acc-crear">
        <div class="field"><label>Rol</label><select class="input" name="rol" data-change="acc-rol"><option value="cliente">Cliente</option><option value="abogado">Abogado del despacho</option></select></div>
        <div class="field" id="acc-asunto"><label>Asunto del cliente</label><select class="input" name="asuntoId">${db.asuntos.map((a) => `<option value="${a.id}">${esc(a.folio)} · ${esc(a.cliente.nombre)}</option>`).join('')}</select></div>
        <div class="field" id="acc-abogado" style="display:none"><label>¿Qué abogado es?</label><select class="input" name="abogadoId" data-change="acc-ab"><option value="">Nuevo abogado del despacho</option>${db.abogados.map((ab) => `<option value="${ab.id}">${esc(ab.nombre)} (ya registrado)</option>`).join('')}</select>
          <span class="tiny muted">Elige uno ya registrado para darle otra forma de entrar (por ejemplo, usuario y contraseña además de Google).</span></div>
        <div class="field"><label>Nombre</label><input class="input" name="nombre" placeholder="Nombre completo" required></div>
        <div class="field"><label>Correo de Google (opcional)</label><input class="input" type="email" name="correoGoogle" placeholder="persona@gmail.com">
          <span class="tiny muted">Con esto podrá usar «Continuar con Google» con esa cuenta.</span></div>
        <div class="grid g2" style="gap:10px"><div class="field"><label>Usuario (opcional)</label><input class="input" name="usuario" placeholder="mgarcia" autocapitalize="none" spellcheck="false"></div>
          <div class="field"><label>Contraseña temporal</label><input class="input" type="password" name="contrasena" autocomplete="new-password" placeholder="mín. 8 caracteres"></div></div>
        <span class="tiny muted">La persona puede cambiar su contraseña al entrar (botón 🔒). Comparte el usuario y la contraseña por un medio seguro.</span>
        <button class="btn primary">Dar acceso</button>
      </form></div>
  </div>`;
}

on({
  'acc-recargar': () => { lista = null; render(); },
  'acc-rol': (el) => { const cli = el.value === 'cliente'; const a = document.getElementById('acc-asunto'); const b = document.getElementById('acc-abogado'); if (a) a.style.display = cli ? '' : 'none'; if (b) b.style.display = cli ? 'none' : ''; },
  'acc-ab': (el) => { const ab = db.abogados.find((x) => x.id === el.value); const n = el.form.querySelector('[name=nombre]'); if (ab && n && !n.value) n.value = ab.nombre; },
  'acc-crear': async (f) => {
    const v = formData(f);
    const usuario = (v.usuario || '').trim().toLowerCase();
    const correoGoogle = (v.correoGoogle || '').trim();
    if (!usuario && !correoGoogle) return toast('Indica un correo de Google, un usuario, o ambos.', 'error');
    if (usuario && (v.contrasena || '').length < 8) return toast('La contraseña temporal debe tener al menos 8 caracteres.', 'error');
    if (v.rol === 'cliente' && !v.asuntoId) return toast('Elige el asunto del cliente.', 'error');
    const b = f.querySelector('button.primary'); b.disabled = true; b.innerHTML = '<span class="spin"></span> Dando acceso…';
    try {
      const hechos = await crearAcceso({ rol: v.rol, asuntoId: v.asuntoId, nombre: v.nombre.trim(), usuario, contrasena: v.contrasena, correoGoogle, abogadoId: v.rol === 'abogado' ? v.abogadoId : '' });
      toast(`Acceso creado: ${hechos.join(' y ')} ✓`, 'ok', 7000);
      lista = null; render();
    } catch (e) { toast(errorNube(e), 'error', 8000); b.disabled = false; b.textContent = 'Dar acceso'; }
  },
  'acc-quitar': async (el) => {
    if (!confirm(`¿Quitar el acceso de ${el.dataset.c}? Ya no podrá entrar a DENVER.`)) return;
    try { await quitarAcceso(el.dataset.c); toast('Acceso retirado', 'ok'); lista = null; render(); } catch (e) { toast(errorNube(e), 'error'); }
  }
});
