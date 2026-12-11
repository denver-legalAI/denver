// Identidad visual de DENVER: pomerania minimalista en morado y naranja.

// Carita de pomerania estilo clipart: contorno grueso, orejas grandes, mancha blanca y sonrisa con lengua.
const INK = '#4A1033';
const CABEZA = 'M50 30 Q57 30 61 31 C66 24 72 15 77 11.5 Q82 9.5 82.5 14.5 C83.5 24 82.5 36 79.5 44 Q82 49 85.5 53 Q81 54 79.5 56.5 Q83.5 61 84.5 66.5 Q79 66.5 76.5 68.5 Q76.5 74.5 72 78.5 Q62 87 50 87 Q38 87 28 78.5 Q23.5 74.5 23.5 68.5 Q21 66.5 15.5 66.5 Q16.5 61 20.5 56.5 Q19 54 14.5 53 Q18 49 20.5 44 C17.5 36 16.5 24 17.5 14.5 Q18 9.5 23 11.5 C28 15 34 24 39 31 Q43 30 50 30 Z';
const POM = `
  <path d="${CABEZA}" fill="#FDBA74"/>
  <path d="M23.5 17.5 C28 21.5 33 27.5 36.5 33 Q30 35.5 26 42 C24 34 23 25.5 23.5 17.5 Z" fill="#FBCFE8"/>
  <path d="M76.5 17.5 C72 21.5 67 27.5 63.5 33 Q70 35.5 74 42 C76 34 77 25.5 76.5 17.5 Z" fill="#FBCFE8"/>
  <path d="M46.5 30.5 Q50 30 53.5 30.5 C54.5 38 55.5 44 58.5 48 C66 49.5 74 52 80.5 55.5 Q78.5 57 78 58.5 Q81.5 61.5 82.5 65 Q77.5 65.5 75.5 67.8 Q75.5 73.5 71 77.5 Q62 85.5 50 85.5 Q38 85.5 29 77.5 Q24.5 73.5 24.5 67.8 Q22.5 65.5 17.5 65 Q18.5 61.5 22 58.5 Q21.5 57 19.5 55.5 C26 52 34 49.5 41.5 48 C44.5 44 45.5 38 46.5 30.5 Z" fill="#fff"/>
  <path d="M41 77 Q50 80.5 59 77" stroke="#FDE7D3" stroke-width="2.2" fill="none" stroke-linecap="round"/>
  <path d="${CABEZA}" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round"/>
  <circle cx="37" cy="51.5" r="4" fill="${INK}"/><circle cx="63" cy="51.5" r="4" fill="${INK}"/>
  <circle cx="38.3" cy="50" r="1.3" fill="#fff"/><circle cx="64.3" cy="50" r="1.3" fill="#fff"/>
  <ellipse cx="50" cy="58.5" rx="5" ry="3.6" fill="${INK}"/>
  <path d="M43.6 65.4 Q50 67.2 56.4 65.4 Q56 75.5 50 75.5 Q44 75.5 43.6 65.4 Z" fill="${INK}"/>
  <path d="M45.6 70 Q50 67.8 54.4 70 Q54 74.8 50 74.8 Q46 74.8 45.6 70 Z" fill="#FB7185"/>
  <path d="M37.5 62.8 Q43 67.8 50 65.6 Q57 67.8 62.5 62.8" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;

export function logoSVG(size = 40, { badge = true } = {}) {
  const id = 'dvg' + Math.random().toString(36).slice(2, 7);
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="DENVER">
  <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F9A8D4"/><stop offset=".55" stop-color="#EC4899"/><stop offset="1" stop-color="#BE185D"/></linearGradient></defs>
  ${badge ? `<rect width="100" height="100" rx="26" fill="url(#${id})"/>` : ''}
  ${POM}
</svg>`;
}

/** Logo + nombre. Con `inicio` (p. ej. '#/dashboard') el logo es un enlace a la página de inicio. */
export const marca = (sub = '', inicio = '') => {
  const tag = inicio ? `a href="${inicio}" title="Ir al inicio" aria-label="DENVER: ir al inicio"` : 'div';
  return `<${tag} class="brand${inicio ? ' brand-link' : ''}">${logoSVG(38)}<div><b>DENVER</b>${sub ? `<small>${sub}</small>` : ''}</div></${inicio ? 'a' : 'div'}>`;
};

export function setFavicon() {
  const link = document.querySelector('link[rel=icon]') || document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'icon' }));
  link.href = 'data:image/svg+xml,' + encodeURIComponent(logoSVG(64));
}
