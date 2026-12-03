// Cálculos puros sobre las sesiones: fechas, tiempos, historial por ejercicio, récords y semanas.
import { PRUEBAS } from './datos.js';
import { MUSCULOS, musculosDe } from './musculos.js';

export const hoyISO = () => new Date().toLocaleDateString('sv-SE');
export const normal = s => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const aFecha = iso => { const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d); };

export function fechaCorta(iso) {
  const f = aFecha(iso);
  return `${DIAS[f.getDay()]} ${f.getDate()} ${MESES[f.getMonth()]}`;
}
export function fechaMini(iso) {
  const f = aFecha(iso);
  return `${f.getDate()}/${f.getMonth() + 1}`;
}
export function mesLargo(iso) {
  const f = aFecha(iso);
  return f.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
}

// Lunes de la semana de una fecha, como ISO.
export function lunes(iso) {
  const f = aFecha(iso);
  f.setDate(f.getDate() - ((f.getDay() + 6) % 7));
  return f.toLocaleDateString('sv-SE');
}
export function sumarDias(iso, n) {
  const f = aFecha(iso);
  f.setDate(f.getDate() + n);
  return f.toLocaleDateString('sv-SE');
}

export function tiempoTexto(seg) {
  if (seg === null || seg === undefined) return '—';
  const s = Math.round(seg);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const dos = v => String(v).padStart(2, '0');
  return h ? `${h}:${dos(m)}:${dos(r)}` : `${m}:${dos(r)}`;
}

export const kg = v => (v === null || v === undefined ? '—' : `${String(Math.round(v * 10) / 10).replace('.', ',')} kg`);
export const num = v => String(Math.round(v * 10) / 10).replace('.', ',');

// 1RM estimado (Epley). Sirve para comparar series con distinto peso y reps; no es un máximo real.
export const unoRM = (peso, reps) => (peso > 0 && reps > 0 ? peso * (1 + Math.min(reps, 20) / 30) : 0);

// Resumen de un ejercicio en una sesión.
export function resumenEjercicio(e) {
  const series = e.series.filter(s => s.reps > 0);
  if (!series.length) return null;
  const pesoMax = Math.max(...series.map(s => s.peso));
  const repsAlMax = Math.max(...series.filter(s => s.peso === pesoMax).map(s => s.reps));
  return {
    pesoMax, repsAlMax,
    repsMax: Math.max(...series.map(s => s.reps)),
    rm: Math.max(...series.map(s => unoRM(s.peso, s.reps))),
    volumen: series.reduce((t, s) => t + s.peso * s.reps, 0),
    repsTotal: series.reduce((t, s) => t + s.reps, 0),
    series,
  };
}

export const seriesTexto = series => series.map(s => (s.peso > 0 ? `${num(s.peso)}×${s.reps}` : `${s.reps}`)).join(' · ');

// Separador entre el ejercicio y el agarre en el nombre guardado: "Jalón al pecho · abierto".
export const SEP_AGARRE = ' · ';

// Series que cuenta una sesión por ejercicio. Los agarres de una misma serie cuentan una sola vez
// (se toma el agarre con más series) y se reconocen por el nombre del ejercicio, no del agarre.
export function seriesPorEjercicio(s) {
  const salida = [];
  const grupos = new Map();
  for (const e of s.ejercicios) {
    const series = e.series.filter(x => x.reps > 0).length;
    if (!e.grupo) { salida.push({ nombre: e.nombre, series }); continue; }
    const k = normal(e.grupo);
    if (!grupos.has(k)) { grupos.set(k, { nombre: e.grupo, series: 0 }); salida.push(grupos.get(k)); }
    grupos.get(k).series = Math.max(grupos.get(k).series, series);
  }
  return salida;
}
export const seriesDeSesion = s => seriesPorEjercicio(s).reduce((t, e) => t + e.series, 0);

// Historial de cada ejercicio, de la sesión más vieja a la más nueva.
export function historialEjercicios(sesiones) {
  const mapa = new Map();
  for (const s of [...sesiones].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    for (const e of s.ejercicios) {
      const r = resumenEjercicio(e);
      if (!r) continue;
      const clave = normal(e.nombre);
      if (!mapa.has(clave)) mapa.set(clave, { clave, nombre: e.nombre, puntos: [] });
      const h = mapa.get(clave);
      h.nombre = e.nombre;
      h.puntos.push({ fecha: s.fecha, sesion: s.id, ...r });
    }
  }
  return mapa;
}

// La última vez que se hizo un ejercicio, sin contar la sesión que se está editando.
export function ultimaVez(sesiones, nombre, excepto) {
  const clave = normal(nombre);
  for (const s of sesiones) {
    if (s.id === excepto) continue;
    const e = s.ejercicios.find(x => normal(x.nombre) === clave);
    const r = e && resumenEjercicio(e);
    if (r) return { fecha: s.fecha, ...r };
  }
  return null;
}

export function rango(texto) {
  const n = String(texto ?? '').match(/\d+/g)?.map(Number) || [];
  if (!n.length) return null;
  return { min: n[0], max: n[1] && n[1] > n[0] ? n[1] : n[0] };
}

// Doble progresión: si la última vez llegaste al máximo del rango en todas las series, toca subir el peso.
export function consejo(ultima, planEj) {
  if (!ultima || !planEj) return null;
  const r = rango(planEj.reps);
  if (!r) return null;
  const todas = ultima.series.length >= planEj.series && ultima.series.every(s => s.reps >= r.max);
  if (todas && ultima.pesoMax > 0) return { tipo: 'subir', texto: `Llegaste a ${r.max} en todas: subí el peso` };
  return { tipo: 'reps', texto: `Mismo peso, buscá sumar reps (hasta ${r.max})` };
}

// Récords que trae una sesión nueva frente a todo lo anterior.
export function recordsNuevos(sesiones, sesion) {
  const previas = sesiones.filter(s => s.id !== sesion.id && s.fecha <= sesion.fecha);
  const salida = [];
  for (const e of sesion.ejercicios) {
    const r = resumenEjercicio(e);
    if (!r) continue;
    const clave = normal(e.nombre);
    const antes = previas.flatMap(s => s.ejercicios.filter(x => normal(x.nombre) === clave)).map(resumenEjercicio).filter(Boolean);
    if (!antes.length) continue;
    if (r.pesoMax > 0 && r.pesoMax > Math.max(...antes.map(a => a.pesoMax))) salida.push(`${e.nombre}: ${kg(r.pesoMax)} × ${r.repsAlMax}`);
    else if (r.pesoMax > 0 && r.rm > Math.max(...antes.map(a => a.rm)) + 0.01) salida.push(`${e.nombre}: más reps con ${kg(r.pesoMax)}`);
    else if (r.pesoMax === 0 && r.repsMax > Math.max(...antes.map(a => a.repsMax))) salida.push(`${e.nombre}: ${r.repsMax} reps`);
  }
  const c = sesion.crono;
  if (c?.nombre && c.termino && c.tiempo) {
    const tiempos = previas.filter(s => normal(s.crono?.nombre) === normal(c.nombre) && s.crono.termino && s.crono.tiempo).map(s => s.crono.tiempo);
    if (tiempos.length && c.tiempo < Math.min(...tiempos)) salida.push(`${c.nombre}: ${tiempoTexto(c.tiempo)}`);
  }
  for (const m of sesion.marcas) {
    const tiempos = previas.flatMap(s => s.marcas.filter(x => x.prueba === m.prueba).map(x => x.tiempo));
    if (tiempos.length && m.tiempo < Math.min(...tiempos)) salida.push(`${PRUEBAS[m.prueba].nombre}: ${tiempoTexto(m.tiempo)}`);
  }
  return salida;
}

// Entrenamientos por tiempo agrupados por nombre (para comparar el mismo "plan" repetido).
export function cronos(sesiones) {
  const mapa = new Map();
  for (const s of [...sesiones].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const c = s.crono;
    if (!c || (!c.tiempo && !c.reps && !c.foto)) continue;
    const nombre = c.nombre || 'Sin nombre';
    const clave = normal(nombre);
    if (!mapa.has(clave)) mapa.set(clave, { clave, nombre, intentos: [] });
    mapa.get(clave).intentos.push({ fecha: s.fecha, sesion: s.id, tipo: s.tipo, ...c });
  }
  for (const g of mapa.values()) {
    const validos = g.intentos.filter(i => i.termino && i.tiempo);
    g.mejor = validos.length ? Math.min(...validos.map(i => i.tiempo)) : null;
    g.ultimo = g.intentos.at(-1);
  }
  return [...mapa.values()].sort((a, b) => b.ultimo.fecha.localeCompare(a.ultimo.fecha));
}

// Marcas de rendimiento por prueba, de la más vieja a la más nueva.
export function marcas(sesiones) {
  const mapa = new Map();
  for (const s of [...sesiones].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    for (const m of s.marcas) {
      if (!mapa.has(m.prueba)) mapa.set(m.prueba, []);
      mapa.get(m.prueba).push({ fecha: s.fecha, sesion: s.id, ...m });
    }
  }
  return mapa;
}

// Sesiones, minutos y energía por semana (lunes a domingo), de las últimas n semanas.
export function semanas(sesiones, n = 12) {
  const actual = lunes(hoyISO());
  const lista = [];
  for (let i = n - 1; i >= 0; i--) {
    const desde = sumarDias(actual, -7 * i);
    const hasta = sumarDias(desde, 6);
    const de = sesiones.filter(s => s.fecha >= desde && s.fecha <= hasta);
    const conEnergia = de.filter(s => s.energia);
    lista.push({
      desde, sesiones: de.length,
      minutos: de.reduce((t, s) => t + (s.minutos || 0), 0),
      energia: conEnergia.length ? conEnergia.reduce((t, s) => t + s.energia, 0) / conEnergia.length : null,
      series: de.reduce((t, s) => t + seriesDeSesion(s), 0),
    });
  }
  return lista;
}

// Series por músculo por semana, promediadas entre desde y hasta (directas + indirectas a la mitad).
// Solo cuentan las series con reps; los ejercicios que no se reconocen van aparte.
export function seriesPorMusculo(sesiones, desde, hasta) {
  const dias = (new Date(`${hasta}T00:00`) - new Date(`${desde}T00:00`)) / 864e5 + 1;
  const semanasN = Math.max(1, Math.round(dias / 7));
  const lista = sesiones.filter(s => s.fecha >= desde && s.fecha <= hasta)
    .flatMap(seriesPorEjercicio);
  return { ...sumarMusculos(lista, semanasN), semanas: semanasN };
}

// Lo mismo, pero con las series que pide el plan en una semana.
export const seriesDelPlan = plan => sumarMusculos(plan.dias.flatMap(d => d.ejercicios), 1);

function sumarMusculos(lista, semanasN) {
  const total = Object.fromEntries(Object.keys(MUSCULOS).map(m => [m, { directas: 0, indirectas: 0 }]));
  const sinAsignar = new Set();
  for (const { nombre, series } of lista) {
    if (!series) continue;
    const aporte = musculosDe(nombre);
    if (!aporte) { sinAsignar.add(nombre); continue; }
    for (const [m, f] of Object.entries(aporte)) total[m][f >= 1 ? 'directas' : 'indirectas'] += series * f;
  }
  const filas = Object.entries(MUSCULOS).map(([m, nombre]) => ({
    m, nombre,
    directas: total[m].directas / semanasN,
    indirectas: total[m].indirectas / semanasN,
  }));
  return { filas, sinAsignar: [...sinAsignar] };
}

// Cada vez que un ejercicio superó su mejor marca anterior (peso máximo o 1RM estimado), y cada mejor tiempo.
export function historialRecords(sesiones) {
  const mejores = new Map();
  const tiempos = new Map();
  const salida = [];
  for (const s of [...sesiones].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    for (const e of s.ejercicios) {
      const r = resumenEjercicio(e);
      if (!r) continue;
      const k = normal(e.nombre);
      const antes = mejores.get(k);
      const valor = r.pesoMax > 0 ? r.rm : r.repsMax;
      if (antes !== undefined && valor > antes + 0.01) salida.push({ fecha: s.fecha, que: e.nombre });
      mejores.set(k, Math.max(antes ?? 0, valor));
    }
    const c = s.crono;
    if (c?.nombre && c.termino && c.tiempo) {
      const k = normal(c.nombre);
      const antes = tiempos.get(k);
      if (antes !== undefined && c.tiempo < antes) salida.push({ fecha: s.fecha, que: c.nombre });
      tiempos.set(k, Math.min(antes ?? Infinity, c.tiempo));
    }
  }
  return salida;
}

// Récords por mes, de los últimos n meses (incluido el actual).
export function recordsPorMes(sesiones, n = 6) {
  const lista = historialRecords(sesiones);
  const hoy = new Date();
  const meses = [];
  for (let i = n - 1; i >= 0; i--) {
    const f = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
    const clave = f.toLocaleDateString('sv-SE').slice(0, 7);
    const del = lista.filter(r => r.fecha.startsWith(clave));
    meses.push({ clave, etiqueta: f.toLocaleDateString('es-AR', { month: 'short' }).replace('.', ''), n: del.length, que: del.map(r => r.que) });
  }
  return meses;
}

// Semanas seguidas (hasta la actual, que puede estar en curso) con al menos `minimo` sesiones.
export function racha(sesiones, minimo = 3) {
  const actual = lunes(hoyISO());
  const cuenta = desde => sesiones.filter(s => s.fecha >= desde && s.fecha <= sumarDias(desde, 6)).length;
  let n = 0;
  let semana = actual;
  // La semana en curso suma si ya llegó al mínimo; si no, todavía no corta la racha.
  if (cuenta(semana) >= minimo) n++;
  for (semana = sumarDias(actual, -7); cuenta(semana) >= minimo; semana = sumarDias(semana, -7)) n++;
  return n;
}

// Cambio entre el primer y el último valor de una lista, en porcentaje.
export const cambioPct = valores => (valores.length > 1 && valores[0] > 0 ? ((valores.at(-1) - valores[0]) / valores[0]) * 100 : null);
