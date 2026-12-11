import { marked } from 'https://cdn.jsdelivr.net/npm/marked@15.0.7/lib/marked.esm.js';
import DOMPurify from 'https://cdn.jsdelivr.net/npm/dompurify@3.2.4/dist/purify.es.mjs';

marked.setOptions({ gfm: true, breaks: false });

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const md = (s) => {
  const html = DOMPurify.sanitize(marked.parse(String(s || '')), { ADD_ATTR: ['target'] });
  return html.replace(/<a /g, '<a target="_blank" rel="noopener" ');
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function fFecha(iso, conAnio = true) {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MESES[m - 1]}${conAnio ? ' ' + y : ''}`;
}
export function fHora(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${fFecha(iso.slice(0, 10) === iso ? iso : d.toISOString().slice(0, 10))} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
export function hace(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'hace un momento';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `hace ${Math.floor(s / 86400)} d`;
}
export const iniciales = (n) => String(n || '?').replace(/^(Lic\.|Mtro\.|Dr\.)\s*/i, '').split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();

export function toast(msg, type = 'info', ms = 4200) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), ms);
}

export function modal({ title, body, foot = '', wide = false }) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-bg" data-act="modal-bg"><div class="modal" style="${wide ? 'width:min(900px,100%)' : ''}">
    <div class="modal-head"><h3>${title}</h3><button class="btn ghost sm" data-act="modal-close">✕</button></div>
    <div class="modal-body">${body}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div></div>`;
  return root.querySelector('.modal');
}
export const closeModal = () => { document.getElementById('modal-root').innerHTML = ''; };

// Delegación de eventos: data-act="nombre" en cualquier elemento.
export const actions = {};
export const on = (map) => Object.assign(actions, map);
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  if (el.dataset.act === 'modal-bg' && e.target !== el) return;
  const fn = actions[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el && actions[el.dataset.change]) actions[el.dataset.change](el, e);
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-submit]');
  if (f && actions[f.dataset.submit]) { e.preventDefault(); actions[f.dataset.submit](f, e); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && e.target.matches('textarea[data-enter]')) {
    e.preventDefault();
    actions[e.target.dataset.enter]?.(e.target, e);
  }
  if (e.key === 'Escape') closeModal();
});
on({ 'modal-close': closeModal, 'modal-bg': closeModal });

export const formData = (form) => Object.fromEntries(new FormData(form).entries());

export function fileToBase64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}
export function fileToText(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsText(file); });
}

export function descargar(nombre, contenido, mime = 'text/plain') {
  const blob = new Blob([contenido], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/** Exporta markdown a un .doc que Word abre con formato. */
export function exportarWord(nombre, markdown) {
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(nombre)}</title>
  <style>body{font-family:'Times New Roman';font-size:12pt;line-height:1.5} h1,h2,h3{text-align:center} p{text-align:justify}</style></head><body>${md(markdown)}</body></html>`;
  descargar(nombre.replace(/[^\w\-áéíóúñÁÉÍÓÚÑ ]+/g, '').trim() + '.doc', '﻿' + html, 'application/msword');
}

export const spin = (t = '') => `<span class="working"><span class="spin"></span>${esc(t)}</span>`;

/** Cola global de tareas de IA en curso (para spinners que sobreviven a la navegación). */
export const busy = new Map();
const busyStart = new Map();
export function setBusy(key, label) {
  if (label) { busy.set(key, label); if (!busyStart.has(key)) busyStart.set(key, Date.now()); }
  else { busy.delete(key); busyStart.delete(key); }
}
/** Contador de segundos transcurridos para una tarea en curso. */
export const elapsed = (key) => `<span class="tiny muted mono" data-since="${busyStart.get(key) || Date.now()}"></span>`;
setInterval(() => {
  document.querySelectorAll('[data-since]').forEach((el) => { el.textContent = ` · ${Math.round((Date.now() - +el.dataset.since) / 1000)} s`; });
}, 1000);
