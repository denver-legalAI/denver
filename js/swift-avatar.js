// Mascota de Swift: alien rosa y morado con ojos grandes y animaciones (CSS).
// Estados: '' (reposo), 'thinking' (pensando), 'happy' (respondió), 'wave' (saluda).

let n = 0;
export function alienSVG(size = 64, estado = '') {
  const id = 'al' + (++n);
  return `<svg class="alien ${estado}" width="${size}" height="${size}" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-label="Swift">
  <defs>
    <radialGradient id="${id}h" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#FBCFE8"/><stop offset=".45" stop-color="#F472B6"/><stop offset="1" stop-color="#A855F7"/></radialGradient>
    <linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C084FC"/><stop offset="1" stop-color="#7C3AED"/></linearGradient>
    <radialGradient id="${id}g"><stop offset="0" stop-color="#FDF4FF"/><stop offset=".5" stop-color="#F0ABFC"/><stop offset="1" stop-color="#F0ABFC" stop-opacity="0"/></radialGradient>
  </defs>
  <ellipse class="al-shadow" cx="60" cy="116" rx="22" ry="3.5" fill="#7C3AED" opacity=".18"/>
  <g class="al-body">
    <g class="al-ant al-ant-l"><path d="M44 30 Q36 18 30 10" stroke="#C084FC" stroke-width="4" fill="none" stroke-linecap="round"/><circle class="al-glow" cx="29" cy="9" r="9" fill="url(#${id}g)"/><circle cx="29" cy="9" r="4.5" fill="#F0ABFC"/></g>
    <g class="al-ant al-ant-r"><path d="M76 30 Q84 18 90 10" stroke="#C084FC" stroke-width="4" fill="none" stroke-linecap="round"/><circle class="al-glow" cx="91" cy="9" r="9" fill="url(#${id}g)"/><circle cx="91" cy="9" r="4.5" fill="#F0ABFC"/></g>
    <path class="al-arm al-arm-l" d="M38 92 Q26 96 24 86" stroke="#A855F7" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path class="al-arm al-arm-r" d="M82 92 Q94 96 98 84" stroke="#A855F7" stroke-width="7" fill="none" stroke-linecap="round"/>
    <ellipse cx="60" cy="100" rx="22" ry="14" fill="url(#${id}b)"/>
    <ellipse cx="60" cy="58" rx="40" ry="35" fill="url(#${id}h)"/>
    <circle cx="34" cy="40" r="3.5" fill="#fff" opacity=".35"/><circle cx="84" cy="34" r="2.5" fill="#fff" opacity=".3"/><circle cx="90" cy="70" r="3" fill="#A855F7" opacity=".25"/>
    <g class="al-eyes">
      <ellipse cx="45" cy="58" rx="13" ry="15.5" fill="#fff"/><ellipse cx="75" cy="58" rx="13" ry="15.5" fill="#fff"/>
      <g class="al-pupils">
        <ellipse cx="46" cy="60" rx="8" ry="9.5" fill="#2E1065"/><ellipse cx="76" cy="60" rx="8" ry="9.5" fill="#2E1065"/>
        <circle cx="49" cy="55.5" r="3.4" fill="#fff"/><circle cx="79" cy="55.5" r="3.4" fill="#fff"/>
        <circle cx="43.5" cy="64" r="1.5" fill="#fff" opacity=".8"/><circle cx="73.5" cy="64" r="1.5" fill="#fff" opacity=".8"/>
      </g>
    </g>
    <ellipse cx="31" cy="73" rx="6" ry="3.5" fill="#FB7185" opacity=".45"/><ellipse cx="89" cy="73" rx="6" ry="3.5" fill="#FB7185" opacity=".45"/>
    <path class="al-mouth" d="M53 79 Q60 85 67 79" stroke="#2E1065" stroke-width="3" fill="none" stroke-linecap="round"/>
    <ellipse class="al-mouth-o" cx="60" cy="81" rx="4" ry="4.5" fill="#2E1065"/>
  </g>
</svg>`;
}

// Ideas que Swift "piensa" en burbujas mientras espera.
export const IDEAS = {
  abogado: ['¿Vemos los términos de la semana? ⏱', 'Puedo agendarte una reunión por Meet 🎥', '¿Calculamos un plazo en días hábiles? 📅', 'Pregúntame lo que quieras de amparo ⚖️', '¿Revisamos un expediente? 📂'],
  cliente: ['¿Quieres saber cómo va tu asunto? ✨', 'Te digo qué documentos faltan 📎', '¿Agendamos una reunión con tu abogado? 🎥', 'Pregúntame lo que no entiendas 💬']
};

export const PENSAMIENTOS = ['Pensando…', 'Conectando ideas…', 'Revisando la información…', 'Casi listo…'];
