// A qué músculos le suma cada ejercicio, por su nombre. Directo = 1 serie; indirecto = media serie
// (los remos al bíceps, los press al tríceps), que es como lo cuentan los estudios de volumen.

export const MUSCULOS = {
  pecho: 'Pecho',
  espalda: 'Espalda',
  deltLateral: 'Deltoide lateral',
  deltPosterior: 'Deltoide posterior',
  trapecio: 'Trapecio',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  cuadriceps: 'Cuádriceps',
  isquios: 'Isquios',
  gluteos: 'Glúteos',
  aductores: 'Aductores',
  gemelos: 'Gemelos',
  abdominales: 'Abdominales',
};

// Se revisan en orden: la primera regla que coincide gana, así "gemelos en prensa" no cuenta como prensa.
const REGLAS = [
  [/gemelo|pantorrilla/, { gemelos: 1 }],
  [/crunch|abdominal|plancha|rueda/, { abdominales: 1 }],
  [/face pull/, { deltPosterior: 1, deltLateral: /lateral/ }],
  [/posterior/, { deltPosterior: 1, trapecio: /trapecio/ }],
  [/trapecio|encogimiento/, { trapecio: 1 }],
  [/lateral/, { deltLateral: 1 }],
  [/press (militar|hombro)|press arnold/, { deltLateral: 0.5, triceps: 0.5 }],
  [/(camilla|sillon|curl) (isquio|femoral)|isquio|femoral/, { isquios: 1 }],
  [/peso muerto/, { isquios: 1, gluteos: 1 }],
  [/hip thrust|puente de gluteo|patada/, { gluteos: 1, isquios: 0.5 }],
  [/abductor/, { gluteos: 0.5 }],
  [/aductor/, { aductores: 1 }],
  [/sillon cuadriceps|extension de cuadriceps|extension cuadriceps/, { cuadriceps: 1 }],
  [/sentadilla|prensa|estocada|zancada|bulgara/, { cuadriceps: 1, gluteos: 0.5 }],
  [/triceps|frances|fondos/, { triceps: 1 }],
  [/biceps|curl/, { biceps: 1 }],
  [/remo|jalon|dorsal|dominada|pullover|pull/, { espalda: 1, biceps: 0.5 }],
  [/press|pecho|mariposa|apertura|pec deck|flexion/, { pecho: 1, triceps: 0.5 }],
];

const normal = s => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Devuelve { músculo: factor } o null si el nombre no se reconoce.
export function musculosDe(nombre) {
  const n = normal(nombre);
  for (const [regla, aporte] of REGLAS) {
    if (!regla.test(n)) continue;
    const salida = {};
    // Un aporte puede depender de otra palabra del nombre (ej. "Face pull + laterales").
    for (const [m, f] of Object.entries(aporte)) {
      if (f instanceof RegExp) { if (f.test(n)) salida[m] = 1; } else salida[m] = f;
    }
    return salida;
  }
  return null;
}
