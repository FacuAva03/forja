// Validación de los datos que entran a la app (respaldos importados, base de datos, almacenamiento local).
// Todo lo que se muestra pasa por acá: fechas con formato fijo, números acotados, textos cortos sin caracteres
// de control y fotos solo como data:image. Lo que no cumple se descarta o se reemplaza por un valor seguro.
import { PRUEBAS, PLAN_BASE, MARGENES } from './datos.js';

// Lo que no es hipertrofia es rendimiento (también los tipos viejos de versiones anteriores: fuerza, potencia, resistencia, otro).
const tipoSeguro = t => (t === 'hipertrofia' ? 'hipertrofia' : 'rendimiento');

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const FOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
export const MAX_FOTO = 950_000;                    // caracteres: entra holgado en un documento de Firestore (1 MB)

const texto = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);
export const idSeguro = v => (typeof v === 'string' && v.length > 0 && v.length <= 80 ? v.replace(/[^\w\-.:]/g, '_') : null);
const numero = (v, min, max) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};
export const fotoSegura = v => (typeof v === 'string' && v.length < MAX_FOTO && FOTO.test(v) ? v : null);

function sanearSerie(s) {
  if (!s || typeof s !== 'object') return null;
  const reps = numero(s.reps, 0, 1000);
  const peso = numero(s.peso, 0, 1000);
  if (reps === null) return null;
  return { peso: peso ?? 0, reps: Math.round(reps) };
}

function sanearEjercicio(e) {
  if (!e || typeof e !== 'object') return null;
  const nombre = texto(e.nombre, 80).trim();
  if (!nombre) return null;
  const series = Array.isArray(e.series) ? e.series.map(sanearSerie).filter(Boolean).slice(0, 20) : [];
  // Con varios agarres en la misma serie, cada agarre se guarda como su propio ejercicio
  // ("Jalón al pecho · abierto") y `grupo` dice a qué ejercicio pertenece.
  const grupo = texto(e.grupo, 80).trim();
  return grupo ? { nombre, grupo, series } : { nombre, series };
}

function sanearCrono(c) {
  if (!c || typeof c !== 'object') return null;
  return {
    nombre: texto(c.nombre, 80).trim(),
    tiempo: numero(c.tiempo, 0, 24 * 3600),
    termino: c.termino !== false,
    reps: numero(c.reps, 0, 100000),
    cap: numero(c.cap, 0, 600),
    foto: !!c.foto,
  };
}

function sanearMarca(m) {
  if (!m || typeof m !== 'object' || !PRUEBAS[m.prueba]) return null;
  const tiempo = numero(m.tiempo, 1, 24 * 3600);
  if (tiempo === null) return null;
  return { prueba: m.prueba, tiempo, peso: PRUEBAS[m.prueba].peso ? numero(m.peso, 0, 500) : null };
}

export function sanearSesion(s) {
  if (!s || typeof s !== 'object') return null;
  const id = idSeguro(s.id);
  if (!id || typeof s.fecha !== 'string' || !FECHA.test(s.fecha)) return null;
  return {
    id, fecha: s.fecha,
    tipo: tipoSeguro(s.tipo),
    dia: idSeguro(s.dia),
    titulo: texto(s.titulo, 80),
    minutos: numero(s.minutos, 0, 600),
    energia: numero(s.energia, 1, 5),
    nota: texto(s.nota, 1000),
    ejercicios: Array.isArray(s.ejercicios) ? s.ejercicios.map(sanearEjercicio).filter(Boolean).slice(0, 30) : [],
    crono: sanearCrono(s.crono),
    marcas: Array.isArray(s.marcas) ? s.marcas.map(sanearMarca).filter(Boolean).slice(0, 12) : [],
  };
}

export function sanearPlan(p) {
  const dias = Array.isArray(p?.dias) ? p.dias : PLAN_BASE.dias;
  return {
    dias: dias.slice(0, 12).map((d, i) => ({
      id: idSeguro(d?.id) || `d${i + 1}`,
      nombre: texto(d?.nombre, 60).trim() || `Día ${i + 1}`,
      tipo: tipoSeguro(d?.tipo),
      semana: numero(d?.semana, 0, 7),
      nota: texto(d?.nota, 600),
      ejercicios: Array.isArray(d?.ejercicios) ? d.ejercicios.slice(0, 30).map(e => ({
        nombre: texto(e?.nombre, 80).trim(),
        series: numero(e?.series, 1, 20) ?? 3,
        reps: texto(e?.reps, 30).trim(),
        margen: Object.hasOwn(MARGENES, e?.margen ?? '') ? (e?.margen ?? '') : '',
        agarres: sanearAgarres(e?.agarres),
      })).filter(e => e.nombre) : [],
    })),
  };
}

// Agarres o variantes que se hacen seguidos en una misma serie (ej.: abierto, neutro, supino). Hasta 4.
export const sanearAgarres = lista => (Array.isArray(lista)
  ? [...new Set(lista.map(a => texto(a, 30).replace(/·/g, '-').trim()).filter(Boolean))].slice(0, 4)
  : []);

// Perfil: peso (lo usan los rangos de fuerza), altura en cm y % de grasa.
export function sanearPerfil(p) {
  return {
    pesoCorporal: numero(p?.pesoCorporal, 30, 250),
    altura: numero(p?.altura, 120, 230),
    grasa: numero(p?.grasa, 3, 60),
  };
}

export const sanearSesiones = lista => (Array.isArray(lista) ? lista.map(sanearSesion).filter(Boolean) : []);
