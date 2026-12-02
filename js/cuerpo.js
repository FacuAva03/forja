// Cuerpo de frente y de espalda en SVG, con cada músculo pintado del color de su rango,
// y la insignia de cada rango. Se dibuja la mitad izquierda y se espeja.
import { RANGOS } from './rangos.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Partes sin músculo asignado (cabeza, manos, articulaciones): van en gris de fondo.
const NEUTRO_FRENTE = [
  'M100,8C89,8 83,17 83,29C83,41 90,50 100,50Z',                                   // cabeza
  'M91,46L100,48L100,62L88,62Z',                                                     // cuello
  'M62,140C57,154 52,170 50,186L59,188C63,172 67,156 70,140Z',                      // antebrazo
  'M50,190C45,194 44,204 48,210C53,212 57,208 58,202C59,196 56,190 50,190Z',        // mano
  'M70,104C69,124 71,146 77,166L86,168L86,106Z',                                     // oblicuo
  'M77,170L100,172L100,190L73,192Z',                                                 // cadera
  'M72,276C70,284 72,292 78,294C84,294 88,288 87,280Z',                              // rodilla
  'M70,350C64,354 62,360 66,364L84,364C86,358 84,352 80,350Z',                       // pie
];
const NEUTRO_ESPALDA = [
  'M100,8C89,8 83,17 83,29C83,41 90,50 100,50Z',
  'M62,140C57,154 52,170 50,186L59,188C63,172 67,156 70,140Z',
  'M50,190C45,194 44,204 48,210C53,212 57,208 58,202C59,196 56,190 50,190Z',
  'M84,150L100,152L100,174L80,172Z',                                                 // lumbares
  'M72,276C70,284 72,292 78,294C84,294 88,288 87,280Z',
  'M70,350C64,354 62,360 66,364L84,364C86,358 84,352 80,350Z',
];

// [músculo, camino] de la mitad izquierda.
const MUSCULOS_FRENTE = [
  ['deltLateral', 'M74,62C63,61 55,68 54,80C53,90 56,98 60,102C64,90 70,80 79,73C80,67 78,63 74,62Z'],
  ['pecho', 'M99,64L80,65C71,70 66,80 66,92C70,103 84,107 99,105Z'],
  ['biceps', 'M60,104C56,114 54,126 56,138C60,142 66,141 69,136C71,124 70,112 67,104C65,101 62,101 60,104Z'],
  ['abdominales', 'M89,108H99V123H88Z M88,126H99V141H88Z M88,144H99V159H88Z M88,162H99V170L88,169Z'],
  ['cuadriceps', 'M74,194C66,214 64,240 67,266C72,276 82,276 88,268C91,248 92,224 94,200L97,194Z'],
  ['aductores', 'M99,196L96,198C94,214 93,232 92,250C96,236 99,218 100,200Z'],
  ['gemelos', 'M68,298C64,312 64,330 68,346L80,348C83,330 85,314 84,298Z'],
];
const MUSCULOS_ESPALDA = [
  ['trapecio', 'M100,46L90,56L76,63C86,70 93,84 100,104Z'],
  ['deltPosterior', 'M74,62C63,61 55,68 54,80C53,90 56,98 60,102C64,90 70,80 79,73C80,67 78,63 74,62Z'],
  ['espalda', 'M96,104C88,98 81,88 76,78C69,90 68,106 72,122C76,134 84,144 92,152L96,150Z'],
  ['triceps', 'M60,104C56,114 54,126 56,138C60,142 66,141 69,136C71,124 70,112 67,104C65,101 62,101 60,104Z'],
  ['gluteos', 'M99,176C88,174 77,178 73,190C71,203 78,214 91,214C97,214 99,208 100,202Z'],
  ['isquios', 'M73,216C67,236 67,256 70,272C76,278 84,278 89,272C92,254 94,234 96,216Z'],
  ['gemelos', 'M68,294C62,308 62,326 67,340C73,346 81,344 83,336C86,322 86,306 84,294Z'],
];

const ESPEJO = 'translate(200,0) scale(-1,1)';

// colores: { músculo: color }; elegido: músculo marcado.
export function cuerpo(lado, colores, elegido) {
  const neutro = lado === 'frente' ? NEUTRO_FRENTE : NEUTRO_ESPALDA;
  const musculos = lado === 'frente' ? MUSCULOS_FRENTE : MUSCULOS_ESPALDA;
  const mitad = (transformar) => `<g${transformar ? ` transform="${ESPEJO}"` : ''}>
    ${neutro.map(d => `<path class="c-neutro" d="${d}"/>`).join('')}
    ${musculos.map(([m, d]) => `<path class="c-musculo${m === elegido ? ' elegido' : ''}" data-acc="musculo" data-m="${m}" d="${d}" style="fill:${colores[m] || 'var(--sin-rango)'}"/>`).join('')}
  </g>`;
  return `<svg class="cuerpo" viewBox="40 0 120 372" role="img" aria-label="Cuerpo ${lado === 'frente' ? 'de frente' : 'de espalda'} con el rango de cada músculo">
    ${mitad(false)}${mitad(true)}
  </svg>`;
}

// Insignia: un hexágono con el color del rango, un brillo y un símbolo que crece con el nivel.
export function insignia(nivel, tam = 48) {
  const r = RANGOS[nivel];
  const marcas = [
    '<path d="M24 15l6 11H18z"/>',                                                 // triángulo
    '<path d="M24 14l8 8-8 8-8-8z"/>',                                              // rombo
    '<path d="M24 13l3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/>',                      // estrella
    '<path d="M16 20l4 4 4-8 4 8 4-4-2 10H18z"/>',                                  // corona
    '<path d="M24 12l3 9h9l-7 5 3 9-8-6-8 6 3-9-7-5h9z"/>',                         // estrella grande
    '<path d="M17 17h14l4 6-11 12-11-12z"/>',                                       // diamante
    '<path d="M24 11l4 8 9 1-6 6 2 9-9-4-9 4 2-9-6-6 9-1z"/><circle cx="24" cy="24" r="3"/>', // estrella con centro
  ];
  return `<svg class="insignia" width="${tam}" height="${tam}" viewBox="0 0 48 48" role="img" aria-label="Rango ${esc(r.nombre)}">
    <path d="M24 3l18 10v22L24 45 6 35V13z" fill="${r.color}"/>
    <path d="M24 3l18 10v22L24 45z" fill="#000" opacity=".18"/>
    <path d="M24 8l14 8v16l-14 8-14-8V16z" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/>
    <g fill="#fff" fill-opacity=".92">${marcas[nivel]}</g>
  </svg>`;
}
