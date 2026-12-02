// Datos fijos de la app: tipos de sesión, el plan de partida, las pruebas de rendimiento y los datos de ejemplo (?demo).

// Dos tipos de sesión: hipertrofia (ganar músculo) y rendimiento (todo lo demás: fuerza, potencia,
// resistencia, cardio). El color solo acompaña: siempre va con su nombre al lado.
export const TIPOS = {
  hipertrofia: { nombre: 'Hipertrofia', color: '#c9f24b' },
  rendimiento: { nombre: 'Rendimiento', color: '#ffb02e' },
};

// Cuánto margen dejar antes del fallo en cada ejercicio del plan.
export const MARGENES = {
  '': '—',
  rir2: '2 reps de margen',
  fallo: 'Última al fallo',
};

export const DIAS_SEMANA = ['Sin día fijo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

// Pruebas de referencia de rendimiento: se cargan como "marcas" dentro de una sesión.
export const PRUEBAS = {
  run1k: { nombre: '1 km corriendo', peso: false },
  ski: { nombre: 'SkiErg 1000 m', peso: false },
  remo: { nombre: 'Remo 1000 m', peso: false },
  empuje: { nombre: 'Trineo empuje 50 m', peso: true },
  tiron: { nombre: 'Trineo tirón 50 m', peso: true },
  burpees: { nombre: 'Burpees con salto 80 m', peso: false },
  farmer: { nombre: 'Farmer carry 200 m', peso: true },
  estocadas: { nombre: 'Estocadas con bolsa 100 m', peso: true },
  wallballs: { nombre: 'Wall balls 100', peso: true },
  completo: { nombre: 'Simulación completa', peso: false },
};

const ej = (nombre, series, reps, margen = 'fallo') => ({ nombre, series, reps, margen });

// El plan de la bóveda (Áreas/Entrenamiento/Plan de entrenamiento) como punto de partida. Se edita en Ajustes.
export const PLAN_BASE = {
  dias: [
    {
      id: 'd1', nombre: 'Día 1 Lower', tipo: 'hipertrofia', semana: 1, ejercicios: [
        ej('Crunch en polea', 3, '10–12'),
        ej('Camilla isquios', 2, '10–12 + parciales'),
        ej('Sentadilla hack', 3, '6–8', 'rir2'),
        ej('Hip Thrust', 3, '6–8', 'rir2'),
        ej('Peso muerto rumano', 2, '8–10', 'rir2'),
        ej('Sillón cuádriceps', 3, '12 + 3 isométricas'),
        ej('Aductores', 2, '10–12'),
        ej('Abductores', 2, '10–12'),
        ej('Gemelos de pie', 4, '12–15'),
        ej('Gemelos sentado', 3, '15–20'),
      ],
    },
    {
      id: 'd2', nombre: 'Día 2 Upper', tipo: 'hipertrofia', semana: 2, ejercicios: [
        ej('Crunch en polea', 3, '10–12'),
        ej('Press inclinado Smith', 3, '6–8', 'rir2'),
        ej('Remo máquina discos', 3, '6–8', 'rir2'),
        ej('Mariposa', 3, '10–12'),
        ej('Elevaciones laterales máquina', 4, '12–15'),
        ej('Remo máquina cerrada', 3, '8–10', 'rir2'),
        ej('Posteriores + trapecios', 4, '12–15'),
        ej('Tríceps tras nuca', 4, '10–12'),
        ej('Bíceps Scott mancuernas', 4, '10–12'),
        ej('Gemelos en prensa horizontal', 3, '15–20'),
      ],
    },
    {
      id: 'd3', nombre: 'Día 3 Rendimiento moderado', tipo: 'rendimiento', semana: 3, ejercicios: [],
      nota: 'El día liviano: técnica de estaciones con poco peso, potencia (saltos, lanzamientos) o cardio suave a ritmo de charla. Terminar sintiendo que podías hacer bastante más: al día siguiente hay Full body.',
    },
    {
      id: 'd4', nombre: 'Día 4 Full body', tipo: 'hipertrofia', semana: 4, ejercicios: [
        ej('Crunch en polea', 3, '10–12'),
        ej('Jalón al pecho', 2, '8–10', 'rir2'),
        ej('Hammer pecho inclinado', 2, '10–12', 'rir2'),
        ej('Dorsal diagonal polea', 2, '10–12'),
        ej('Face pull + laterales', 3, '12–15'),
        ej('Máquina pecho plano', 2, '10–12', 'rir2'),
        ej('Sentadilla con mancuerna talones elevados', 2, '10–12', 'rir2'),
        ej('Sillón isquios', 2, '10–12'),
        ej('Extensión tríceps', 3, '10–12'),
        ej('Bíceps polea', 3, '10–12'),
        ej('Gemelos sentado', 3, '15–20'),
      ],
    },
    {
      id: 'd5', nombre: 'Día 5 Rendimiento fuerte', tipo: 'rendimiento', semana: 5, ejercicios: [],
      nota: 'El día exigente: simulación parcial con carrera entre estaciones, intervalos a ritmo alto o estaciones con el peso de competencia. Después está el finde para recuperar.',
    },
  ],
};

// ---------- Datos de ejemplo (?demo) ----------
function fechaHace(dias) {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  return d.toLocaleDateString('sv-SE');
}

// Una "foto" de pizarrón dibujada en el momento, para probar el visor sin fotos reales.
export function fotoDemo(lineas) {
  const cv = document.createElement('canvas');
  cv.width = 720; cv.height = 900;
  const c = cv.getContext('2d');
  c.fillStyle = '#eef0ec'; c.fillRect(0, 0, cv.width, cv.height);
  c.fillStyle = '#1d3b8a'; c.font = 'bold 54px "Segoe Print", "Comic Sans MS", cursive';
  lineas.forEach((t, i) => c.fillText(t, 50, 110 + i * 92));
  return cv.toDataURL('image/jpeg', 0.7);
}

// Pesos de partida creíbles para alguien de ~75 kg, así los rangos de la demo quedan variados.
const PESOS_DEMO = [
  [/gemelos en prensa/, 100], [/gemelos de pie/, 70], [/gemelo/, 40], [/crunch/, 35], [/face pull/, 20],
  [/posterior/, 22.5], [/lateral/, 17.5], [/scott/, 12], [/biceps/, 22.5], [/triceps/, 25], [/hack/, 80],
  [/hip thrust/, 90], [/rumano/, 70], [/sentadilla con mancuerna/, 24], [/cuadriceps/, 50], [/isquio/, 35],
  [/abductor/, 45], [/aductor/, 50], [/jalon/, 55], [/dorsal/, 45], [/remo/, 50], [/inclinado/, 50],
  [/hammer|maquina pecho/, 55], [/mariposa/, 45],
];
function pesoDemo(nombre) {
  const n = nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return PESOS_DEMO.find(([r]) => r.test(n))?.[1] ?? 30;
}

export function datosDemo() {
  const sesiones = [];
  const plan = PLAN_BASE;
  const fotos = {};
  let n = 0;
  // 8 semanas hacia atrás con progresión suave en los ejercicios principales.
  for (let semana = 7; semana >= 0; semana--) {
    for (const dia of plan.dias) {
      const hace = semana * 7 + (5 - dia.semana) + 2;
      const fecha = fechaHace(hace);
      const id = `demo-${++n}`;
      const avance = 7 - semana;
      if (dia.tipo === 'hipertrofia') {
        sesiones.push({
          id, fecha, tipo: 'hipertrofia', dia: dia.id, titulo: dia.nombre,
          minutos: 85 + (n % 4) * 8, energia: 3 + (n % 3 === 0 ? 1 : 0) - (n % 5 === 0 ? 1 : 0), nota: '',
          ejercicios: dia.ejercicios.map((e, i) => {
            const base = pesoDemo(e.nombre);
            const peso = Math.round((base + avance * 2.5 * (i % 3 === 0 ? 1 : 0.5)) / 2.5) * 2.5;
            const [min, max] = (e.reps.match(/\d+/g) || [8, 10]).map(Number);
            const reps = Math.min(max ?? min, min + (avance % 3));
            return { nombre: e.nombre, series: Array.from({ length: e.series }, (_, k) => ({ peso, reps: Math.max(min, reps - (k === e.series - 1 ? 1 : 0)) })) };
          }),
          crono: null, marcas: [],
        });
      } else {
        const fuerte = dia.id === 'd5';
        const nombre = fuerte ? 'Simulación 4 estaciones' : 'Técnica + 5 km suave';
        const tiempo = fuerte ? 32 * 60 + 40 - avance * 35 : 38 * 60 - avance * 20;
        const conFoto = semana < 3;
        if (conFoto) fotos[id] = fotoDemo(fuerte
          ? ['FOR TIME', '1 km run', '50 m sled push', '1 km run', '50 m sled pull', '1 km run', '80 m burpee BJ', '1 km run · 100 WB']
          : ['EASY', '5 km run Z2', 'técnica wall balls', '3 x 20', 'farmer 4 x 50 m']);
        sesiones.push({
          id, fecha, tipo: 'rendimiento', dia: dia.id, titulo: dia.nombre,
          minutos: fuerte ? 60 : 50, energia: fuerte ? 3 : 4, nota: '',
          ejercicios: [],
          crono: { nombre, tiempo, termino: true, reps: null, cap: null, foto: conFoto },
          marcas: fuerte && semana % 2 === 0 ? [
            { prueba: 'run1k', tiempo: 4 * 60 + 25 - avance * 3, peso: null },
            { prueba: 'empuje', tiempo: 2 * 60 + 50 - avance * 4, peso: 102 },
          ] : [],
        });
      }
    }
  }
  sesiones.push({
    id: 'demo-pot', fecha: fechaHace(3), tipo: 'rendimiento', dia: null, titulo: 'Saltos y lanzamientos',
    minutos: 40, energia: 4, nota: 'Descanso largo entre series.',
    ejercicios: [{ nombre: 'Salto al cajón', series: [{ peso: 0, reps: 5 }, { peso: 0, reps: 5 }, { peso: 0, reps: 5 }] },
      { nombre: 'Lanzamiento balón medicinal', series: [{ peso: 6, reps: 6 }, { peso: 6, reps: 6 }, { peso: 6, reps: 6 }] }],
    crono: null, marcas: [],
  });
  return { plan, perfil: { pesoCorporal: 75 }, sesiones, fotos };
}
