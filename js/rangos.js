// Rangos de fuerza: cada ejercicio recibe un rango según su 1RM estimado dividido el peso corporal,
// y cada músculo toma el mejor rango de los ejercicios que lo trabajan directo.
// Los umbrales son orientativos (estándares aproximados para hombres). En máquinas el peso cambia
// según el gimnasio, así que sirven sobre todo para compararte con vos mismo.
import { normal, unoRM, sumarDias } from './calculos.js';
import { musculosDe } from './musculos.js';

export const RANGOS = [
  { id: 'hierro', nombre: 'Hierro', color: '#8b939e' },
  { id: 'bronce', nombre: 'Bronce', color: '#c8834f' },
  { id: 'plata', nombre: 'Plata', color: '#cdd5df' },
  { id: 'oro', nombre: 'Oro', color: '#f2c14e' },
  { id: 'platino', nombre: 'Platino', color: '#45d0c0' },
  { id: 'diamante', nombre: 'Diamante', color: '#6fa8ff' },
  { id: 'elite', nombre: 'Élite', color: '#c47dff' },
];

// Desde qué múltiplo del peso corporal empieza cada rango, de Bronce a Élite (Hierro arranca en 0).
// Se revisan en orden: la primera regla que coincide gana.
const ESTANDARES = [
  [/gemelo|pantorrilla/, [0.5, 0.8, 1.1, 1.5, 2.0, 2.5]],
  [/crunch/, [0.3, 0.5, 0.7, 0.9, 1.1, 1.4]],
  [/face pull/, [0.2, 0.3, 0.45, 0.6, 0.75, 0.9]],
  [/posterior/, [0.15, 0.25, 0.35, 0.5, 0.65, 0.8]],
  [/lateral/, [0.1, 0.2, 0.3, 0.4, 0.5, 0.65]],
  [/press (militar|hombro)/, [0.35, 0.5, 0.65, 0.8, 1.0, 1.2]],
  [/press (banca|plano)/, [0.5, 0.75, 1.0, 1.25, 1.5, 1.85]],
  [/press inclinado/, [0.4, 0.6, 0.85, 1.05, 1.3, 1.6]],
  [/maquina pecho|hammer pecho|press pecho|chest press/, [0.45, 0.7, 0.95, 1.2, 1.5, 1.8]],
  [/mariposa|pec deck|apertura/, [0.3, 0.5, 0.7, 0.9, 1.1, 1.35]],
  [/hack/, [0.75, 1.1, 1.5, 1.9, 2.3, 2.8]],
  [/sentadilla con mancuerna|goblet/, [0.25, 0.4, 0.55, 0.7, 0.85, 1.0]],
  [/sentadilla/, [0.75, 1.0, 1.25, 1.6, 2.0, 2.4]],
  [/prensa/, [1.0, 1.5, 2.0, 2.75, 3.5, 4.5]],
  [/peso muerto rumano/, [0.6, 0.9, 1.2, 1.5, 1.8, 2.2]],
  [/peso muerto/, [1.0, 1.25, 1.6, 2.0, 2.5, 3.0]],
  [/hip thrust/, [0.75, 1.1, 1.5, 2.0, 2.5, 3.0]],
  [/sillon cuadriceps|extension (de )?cuadriceps/, [0.35, 0.55, 0.75, 1.0, 1.25, 1.5]],
  [/isquio|femoral/, [0.25, 0.4, 0.6, 0.8, 1.0, 1.2]],
  [/aductor|abductor/, [0.3, 0.5, 0.75, 1.0, 1.25, 1.5]],
  [/jalon|dorsal|pulldown|dominada/, [0.4, 0.6, 0.8, 1.0, 1.2, 1.45]],
  [/remo/, [0.4, 0.6, 0.8, 1.0, 1.25, 1.5]],
  [/triceps|frances/, [0.2, 0.35, 0.5, 0.65, 0.8, 1.0]],
  [/biceps|curl/, [0.2, 0.35, 0.5, 0.65, 0.8, 1.0]],
];

export function estandarDe(nombre) {
  const n = normal(nombre);
  return ESTANDARES.find(([regla]) => regla.test(n))?.[1] || null;
}

// Con "mancuernas" (en plural) el peso anotado es el de cada mano.
export const factorPeso = nombre => (/mancuernas/.test(normal(nombre)) ? 2 : 1);

export function nivelDe(ratio, umbrales) {
  let i = 0;
  while (i < umbrales.length && ratio >= umbrales[i]) i++;
  return i;
}

// Rango actual de cada ejercicio con estándar: el mejor 1RM estimado de las últimas `semanas` semanas.
export function rangosEjercicios(sesiones, pesoCorporal, hoy, semanas = 12) {
  if (!pesoCorporal) return [];
  const desde = sumarDias(hoy, -7 * semanas);
  const mejores = new Map();
  for (const s of sesiones) {
    if (s.fecha < desde || s.fecha > hoy) continue;
    for (const e of s.ejercicios) {
      // Con agarres, el estándar y los músculos salen del ejercicio ("Jalón al pecho"), no del agarre.
      const base = e.grupo || e.nombre;
      const umbrales = estandarDe(base);
      if (!umbrales) continue;
      const k = normal(e.nombre);
      for (const serie of e.series) {
        if (!(serie.peso > 0 && serie.reps > 0)) continue;
        const rm = unoRM(serie.peso * factorPeso(base), serie.reps);
        if (rm > (mejores.get(k)?.rm ?? 0)) mejores.set(k, { nombre: e.nombre, base, rm, serie, fecha: s.fecha, umbrales });
      }
    }
  }
  return [...mejores.values()].map(m => {
    const ratio = m.rm / pesoCorporal;
    const nivel = nivelDe(ratio, m.umbrales);
    const proximo = nivel < m.umbrales.length ? m.umbrales[nivel] * pesoCorporal : null;
    const actual = nivel > 0 ? m.umbrales[nivel - 1] * pesoCorporal : 0;
    return {
      ...m, ratio, nivel,
      faltan: proximo !== null ? Math.max(0, proximo - m.rm) / factorPeso(m.base) : null,
      avance: proximo !== null ? (m.rm - actual) / (proximo - actual) : 1,
      musculos: Object.entries(musculosDe(m.base) || {}).filter(([, f]) => f >= 1).map(([mu]) => mu),
    };
  }).sort((a, b) => b.nivel - a.nivel || b.avance - a.avance);
}

// Mejor rango de cada músculo y el ejercicio que lo da.
export function rangosMusculos(rangosEj) {
  const salida = {};
  for (const r of rangosEj) {
    for (const m of r.musculos) {
      if (!salida[m] || r.nivel > salida[m].nivel || (r.nivel === salida[m].nivel && r.avance > salida[m].avance)) salida[m] = r;
    }
  }
  return salida;
}
