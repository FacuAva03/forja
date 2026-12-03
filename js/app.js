// Forja: cargar cada sesión del gym (pesos y reps, o la foto del plan y el tiempo) y ver cómo progreso.
import * as store from './store.js';
import { TIPOS, PRUEBAS, MARGENES, DIAS_SEMANA } from './datos.js';
import { MAX_FOTO, sanearAgarres } from './sanear.js';
import * as C from './calculos.js';
import * as G from './grafico.js';
import * as R from './rangos.js';
import { MUSCULOS } from './musculos.js';
import { cuerpo as dibujoCuerpo, insignia } from './cuerpo.js';

const $ = (s, r = document) => r.querySelector(s);
const vista = $('#vista');
const tabbar = $('#tabbar');
const hoja = $('#hoja');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CLAVE_BORRADOR = store.modoDemo ? 'forja:borrador-demo' : 'forja:borrador';

let datos = store.leer();
let ruta = 'hoy';
let editorMontado = null;     // id de la sesión que está abierta en el editor
let filtroTipo = null;        // historial
let seccionProgreso = 'resumen';
let rangoMusculos = 4;         // semanas que promedia el gráfico de series por músculo (1 = esta semana)
let metrica = 'peso';
let busqueda = '';
let rangoElegido = null;       // clave del ejercicio marcado en Rangos
let musculoElegido = null;
let ejAbierto = null;          // ejercicio abierto en el editor de sesión (null = la lista del día)
let datosAbiertos = false;     // fecha, día, título y tipo de la sesión, plegados por defecto

// ---------- Utilidades ----------
let tAviso = 0;
function avisar(texto, largo = false) {
  const el = $('#aviso');
  el.textContent = texto;
  el.hidden = false;
  clearTimeout(tAviso);
  tAviso = setTimeout(() => { el.hidden = true; }, largo ? 4200 : 2400);
}

function chip(tipo) {
  const t = TIPOS[tipo] || TIPOS.rendimiento;
  return `<span class="chip" style="--c:${t.color}">${esc(t.nombre)}</span>`;
}

function energiaTexto(e) {
  if (!e) return '';
  return `<span class="energia" aria-label="Energía ${e} de 5">${'●'.repeat(e)}<i>${'●'.repeat(5 - e)}</i></span>`;
}

function reducirFoto(archivo) {
  return new Promise((ok, mal) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      // El plan tiene que poder leerse: se achica hasta que entra en un documento de la base.
      for (const [lado, calidad] of [[1600, 0.74], [1400, 0.7], [1200, 0.66], [1000, 0.62], [800, 0.6]]) {
        const k = Math.min(1, lado / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * k);
        cv.height = Math.round(img.height * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        const data = cv.toDataURL('image/jpeg', calidad);
        if (data.length < MAX_FOTO) { ok(data); return; }
      }
      mal(new Error('La foto es demasiado grande.'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); mal(new Error('No se pudo leer la imagen.')); };
    img.src = url;
  });
}

function descargar(nombre, contenido) {
  const url = URL.createObjectURL(new Blob([contenido], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function verFoto(data, titulo) {
  hoja.innerHTML = `<div class="foto-grande">
    <header><b>${esc(titulo || 'Plan del día')}</b><button class="btn chico" data-acc="cerrar">Cerrar</button></header>
    <img src="${esc(data)}" alt="Foto del plan">
  </div>`;
  hoja.showModal();
}

// ---------- Borrador: la sesión que se está cargando no se pierde si se cierra la app ----------
let borrador = null;
try { borrador = JSON.parse(localStorage.getItem(CLAVE_BORRADOR)); } catch { borrador = null; }
borrador?.ejercicios?.forEach(e => { e.agarres ||= []; });
// tocar = false cuando solo se abre una sesión para mirarla: así no aparece como "sin guardar".
function guardarBorrador(tocar = true) {
  if (borrador && tocar) borrador.tocado = true;
  try {
    if (borrador) localStorage.setItem(CLAVE_BORRADOR, JSON.stringify(borrador));
    else localStorage.removeItem(CLAVE_BORRADOR);
  } catch {
    // Sin lugar (foto grande): se guarda sin la foto nueva, que igual sigue en memoria.
    try { localStorage.setItem(CLAVE_BORRADOR, JSON.stringify({ ...borrador, fotoNueva: null })); } catch { /* nada */ }
  }
}

const planDia = id => datos.plan.dias.find(d => d.id === id);
const planEjercicio = (s, nombre) => planDia(s.dia)?.ejercicios.find(e => C.normal(e.nombre) === C.normal(nombre));

// Agarres: en el editor, un ejercicio con agarres tiene rondas (series) y cada ronda una parte por agarre.
// Al guardar, cada agarre pasa a ser su propio ejercicio ("Jalón al pecho · abierto") con `grupo`.
const cap = t => String(t).charAt(0).toUpperCase() + String(t).slice(1);
const nombreAgarre = (nombre, agarre) => `${nombre}${C.SEP_AGARRE}${agarre.toLowerCase()}`;
const conReps = x => x && x.reps !== '' && x.reps !== null && Number(x.reps) > 0;
const rondaHecha = x => (x.partes ? x.partes.every(conReps) : conReps(x));
const tieneReps = e => e.series.some(x => (x.partes ? x.partes.some(conReps) : conReps(x)));

function ejercicioNuevo(nombre, planEj, agarres = planEj?.agarres || []) {
  if (agarres.length) {
    const pesos = agarres.map(a => C.ultimaVez(datos.sesiones, nombreAgarre(nombre, a), null)?.pesoMax ?? '');
    const n = planEj?.series || 3;
    return { nombre, agarres: [...agarres], series: Array.from({ length: n }, () => ({ partes: pesos.map(peso => ({ peso, reps: '' })) })) };
  }
  const ultima = nombre ? C.ultimaVez(datos.sesiones, nombre, null) : null;
  const n = planEj?.series || ultima?.series.length || 3;
  return { nombre, agarres: [], series: Array.from({ length: n }, () => ({ peso: ultima?.pesoMax ?? '', reps: '' })) };
}

// Ejercicios guardados -> editor: junta los agarres de un mismo grupo en rondas.
function aEditor(ejercicios) {
  const salida = [];
  const grupos = new Map();
  for (const e of ejercicios) {
    if (!e.grupo) { salida.push({ nombre: e.nombre, agarres: [], series: e.series.map(x => ({ peso: x.peso || '', reps: x.reps })) }); continue; }
    const k = C.normal(e.grupo);
    let g = grupos.get(k);
    if (!g) { g = { nombre: e.grupo, agarres: [], porAgarre: [] }; grupos.set(k, g); salida.push(g); }
    const prefijo = e.grupo + C.SEP_AGARRE;
    g.agarres.push(e.nombre.startsWith(prefijo) ? e.nombre.slice(prefijo.length) : e.nombre);
    g.porAgarre.push(e.series);
  }
  for (const g of grupos.values()) {
    const n = Math.max(...g.porAgarre.map(x => x.length));
    g.series = Array.from({ length: n }, (_, j) => ({ partes: g.porAgarre.map(x => (x[j] ? { peso: x[j].peso || '', reps: x[j].reps } : { peso: '', reps: '' })) }));
    delete g.porAgarre;
  }
  return salida;
}

// Editor -> ejercicios guardados. En una ronda, un agarre sin peso usa el peso del agarre de arriba.
function deEditor(ejercicios) {
  const serie = x => ({ peso: Number(x.peso) || 0, reps: Number(x.reps) });
  return ejercicios.flatMap(e => {
    const nombre = e.nombre.trim();
    if (!nombre) return [];
    if (!e.agarres?.length) return [{ nombre, series: e.series.filter(conReps).map(serie) }];
    const rondas = e.series.map(r => {
      let anterior = '';
      return r.partes.map(x => {
        const peso = x.peso === '' || x.peso === null ? anterior : x.peso;
        anterior = peso;
        return { peso, reps: x.reps };
      });
    });
    return e.agarres.map((a, k) => ({ nombre: nombreAgarre(nombre, a), grupo: nombre, series: rondas.map(r => r[k]).filter(conReps).map(serie) }));
  }).filter(e => e.series.length);
}

// Pasar un ejercicio a agarres, quitárselos o cambiar cuántos son, sin perder lo cargado.
function cambiarAgarres(e, agarres) {
  const antes = e.agarres.length;
  if (!agarres.length) {
    if (antes) e.series = e.series.map(r => ({ ...r.partes[0] }));
  } else if (!antes) {
    e.series = e.series.map(x => ({ partes: agarres.map((_, k) => ({ peso: x.peso, reps: k ? '' : x.reps })) }));
  } else {
    e.series = e.series.map(r => ({ partes: agarres.map((_, k) => r.partes[k] || { peso: r.partes.at(-1)?.peso ?? '', reps: '' }) }));
  }
  e.agarres = agarres;
}

// Agarres que se usaron la última vez que se hizo este ejercicio (ninguno si esa vez fue sin agarres).
function agarresPrevios(nombre) {
  const k = C.normal(nombre);
  for (const s of datos.sesiones) {
    const partes = s.ejercicios.filter(x => x.grupo && C.normal(x.grupo) === k);
    if (partes.length) return aEditor(partes)[0].agarres;
    if (s.ejercicios.some(x => !x.grupo && C.normal(x.nombre) === k)) return [];
  }
  return [];
}

// Un ejercicio del plan: con sus agarres o, si el plan no tiene, con los de la última vez.
const desdePlan = e => ejercicioNuevo(e.nombre, e, e.agarres?.length ? e.agarres : agarresPrevios(e.nombre));

// "30/11: 52,5×11 · 52,5×11" o, con agarres, "30/11: 45 kg · 10/8/6 · 10/7/6".
function ultimaTexto(e, excepto) {
  if (!e.nombre.trim()) return '';
  if (!e.agarres.length) {
    const u = C.ultimaVez(datos.sesiones, e.nombre, excepto);
    return u ? `${C.fechaMini(u.fecha)}: ${C.seriesTexto(u.series)}` : 'Primera vez';
  }
  const k = C.normal(e.nombre);
  for (const s of datos.sesiones) {
    if (s.id === excepto) continue;
    const partes = s.ejercicios.filter(x => x.grupo && C.normal(x.grupo) === k);
    if (!partes.length) continue;
    const rondas = aEditor(partes)[0].series;
    const peso = rondas[0]?.partes.find(x => x.peso)?.peso;
    return `${C.fechaMini(s.fecha)}: ${peso ? `${C.num(peso)} kg · ` : ''}${rondas.map(r => r.partes.map(x => x.reps || '–').join('/')).join(' · ')}`;
  }
  return 'Primera vez';
}

// Solo se avisa cuando toca subir el peso (doble progresión): en todos los agarres, si los hay.
function tocaSubir(e, planEj, excepto) {
  if (!planEj || !e.nombre.trim()) return false;
  const nombres = e.agarres.length ? e.agarres.map(a => nombreAgarre(e.nombre, a)) : [e.nombre];
  return nombres.every(n => C.consejo(C.ultimaVez(datos.sesiones, n, excepto), planEj)?.tipo === 'subir');
}

function sesionNueva({ dia = null, tipo = null, crono = false } = {}) {
  const d = dia ? planDia(dia) : null;
  return {
    id: store.nuevoId(), nueva: true, fecha: C.hoyISO(),
    tipo: d?.tipo || tipo || 'rendimiento', dia: d?.id || null, titulo: d?.nombre || (tipo ? TIPOS[tipo].nombre : ''),
    minutos: null, energia: null, nota: '',
    ejercicios: (d?.ejercicios || []).map(desdePlan),
    crono: crono || (d && !d.ejercicios.length) ? { nombre: '', tiempo: null, termino: true, reps: null, cap: null, foto: false } : null,
    marcas: [],
  };
}

function abrirSesion(s) {
  borrador = s;
  guardarBorrador(false);
  location.hash = `sesion/${s.id}`;
}

// ---------- Pantalla: Hoy ----------
function vistaHoy() {
  const hoy = C.hoyISO();
  const sugerido = datos.plan.dias.find(d => d.semana === ((new Date().getDay() + 6) % 7) + 1);
  const deHoy = datos.sesiones.filter(s => s.fecha === hoy);
  const desde = C.lunes(hoy);
  const semana = Array.from({ length: 7 }, (_, i) => {
    const f = C.sumarDias(desde, i);
    return { f, ses: datos.sesiones.filter(s => s.fecha === f) };
  });
  const letras = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  const pendiente = borrador?.tocado;
  return `
    <header class="cabeza">
      <div><h1>Forja</h1><p class="sub">${esc(C.fechaCorta(hoy))}</p></div>
      ${datos.usuario?.demo ? '<span class="etq">Demo</span>' : ''}
    </header>
    ${pendiente ? `<section class="aviso-borrador">
      <div><b>Sesión sin guardar</b><span>${esc(borrador.titulo || 'Sin título')} · ${esc(C.fechaCorta(borrador.fecha))}</span></div>
      <div class="fila"><button class="btn" data-acc="seguir">Seguir</button><button class="btn chico fantasma" data-acc="descartar">Descartar</button></div>
    </section>` : ''}
    ${deHoy.length ? `<section class="tarjeta hecho">
      <h2>Hoy ya cargaste</h2>
      ${deHoy.map(tarjetaSesion).join('')}
    </section>` : ''}
    <section>
      <h2>¿Qué entrenás hoy?</h2>
      ${sugerido ? `<button class="dia-sugerido" data-acc="nueva-dia" data-dia="${esc(sugerido.id)}" style="--c:${TIPOS[sugerido.tipo].color}">
        <small>Toca hoy</small><b>${esc(sugerido.nombre)}</b>
        <span>${sugerido.ejercicios.length ? `${sugerido.ejercicios.length} ejercicios · ${sugerido.ejercicios.reduce((t, e) => t + e.series, 0)} series` : 'Foto del plan + tiempo'}</span>
      </button>` : ''}
      <div class="grilla-dias">
        ${datos.plan.dias.filter(d => d !== sugerido).map(d => `<button class="dia" data-acc="nueva-dia" data-dia="${esc(d.id)}" style="--c:${TIPOS[d.tipo].color}"><b>${esc(d.nombre)}</b></button>`).join('')}
      </div>
      <h3 class="mini-titulo">Otra cosa</h3>
      <div class="grilla-tipos">
        <button class="tipo destacado" data-acc="nueva-crono"><b>Por tiempo</b><span>Foto del plan + cuánto tardé</span></button>
        <button class="tipo" data-acc="nueva-tipo" data-tipo="hipertrofia" style="--c:${TIPOS.hipertrofia.color}"><b>Hipertrofia</b><span>Pesas fuera del plan</span></button>
        <button class="tipo" data-acc="nueva-tipo" data-tipo="rendimiento" style="--c:${TIPOS.rendimiento.color}"><b>Rendimiento</b><span>Fuerza, potencia, resistencia, cardio</span></button>
      </div>
    </section>
    <section>
      <h2>Esta semana</h2>
      <div class="semana">
        ${semana.map((d, i) => `<div class="sem-dia${d.f === hoy ? ' hoy' : ''}">
          <small>${letras[i]}</small>
          <div class="puntos">${d.ses.length ? d.ses.map(s => `<i style="--c:${TIPOS[s.tipo].color}" title="${esc(s.titulo)}"></i>`).join('') : '<i class="nada"></i>'}</div>
        </div>`).join('')}
      </div>
      <p class="sub">${semana.reduce((t, d) => t + d.ses.length, 0)} sesiones · ${semana.flatMap(d => d.ses).reduce((t, s) => t + (s.minutos || 0), 0)} min</p>
    </section>
    <section>
      <h2>Últimas sesiones</h2>
      ${datos.sesiones.filter(s => s.fecha !== hoy).slice(0, 3).map(tarjetaSesion).join('') || '<p class="vacio">Todavía no cargaste ninguna. Elegí el día de arriba para empezar.</p>'}
    </section>`;
}

function resumenSesion(s) {
  const partes = [];
  if (s.ejercicios.length) partes.push(`${C.seriesPorEjercicio(s).length} ejercicios · ${C.seriesDeSesion(s)} series`);
  if (s.crono?.tiempo) partes.push(`${s.crono.termino ? '' : 'cap '}${C.tiempoTexto(s.crono.tiempo)}${s.crono.nombre ? ` · ${s.crono.nombre}` : ''}`);
  else if (s.crono?.reps) partes.push(`${s.crono.reps} reps`);
  if (s.marcas.length) partes.push(`${s.marcas.length} ${s.marcas.length === 1 ? 'marca' : 'marcas'}`);
  if (s.minutos) partes.push(`${s.minutos} min`);
  return partes.join(' · ');
}

function tarjetaSesion(s) {
  return `<button class="sesion" data-acc="abrir" data-id="${esc(s.id)}">
    <div class="ses-arriba">${chip(s.tipo)}<small>${esc(C.fechaCorta(s.fecha))}</small>${s.crono?.foto ? '<span class="icono-foto" aria-label="Tiene foto"></span>' : ''}</div>
    <b>${esc(s.titulo || TIPOS[s.tipo].nombre)}</b>
    <span class="sub">${esc(resumenSesion(s))}</span>
    ${energiaTexto(s.energia)}
  </button>`;
}

// ---------- Pantalla: editor de sesión ----------
function campoTiempo(prefijo, seg) {
  const m = seg ? Math.floor(seg / 60) : '';
  const s = seg ? Math.round(seg % 60) : '';
  return `<div class="tiempo">
    <label><input type="number" inputmode="numeric" min="0" data-t="${prefijo}" data-p="min" value="${m}" placeholder="0"><span>min</span></label>
    <label><input type="number" inputmode="numeric" min="0" max="59" data-t="${prefijo}" data-p="seg" value="${s === '' ? '' : String(s).padStart(2, '0')}" placeholder="00"><span>seg</span></label>
  </div>`;
}

function nombresEjercicios() {
  return [...new Set([
    ...datos.plan.dias.flatMap(d => d.ejercicios.map(e => e.nombre)),
    ...datos.sesiones.flatMap(s => s.ejercicios.map(e => e.grupo || e.nombre)),
  ])].sort();
}

function vistaEditor() {
  const b = borrador;
  if (ejAbierto !== null && b.ejercicios[ejAbierto]) return vistaEjercicio(ejAbierto);
  ejAbierto = null;
  const nombresCrono = [...new Set(datos.sesiones.map(s => s.crono?.nombre).filter(Boolean))];
  const previos = b.crono?.nombre ? C.cronos(datos.sesiones.filter(s => s.id !== b.id)).find(g => g.clave === C.normal(b.crono.nombre)) : null;

  const filaEj = (e, i) => {
    const total = e.series.length;
    const hechas = e.series.filter(rondaHecha).length;
    const estado = total && hechas >= total ? ' hecho' : hechas ? ' curso' : '';
    return `<li><button class="fila-ej${estado}" data-acc="ej-abrir" data-ej="${i}">
      <i class="estado-ej" aria-hidden="true"></i>
      <span class="fe-nombre">${esc(e.nombre || 'Sin nombre')}${e.agarres.length ? `<em>${e.agarres.length} agarres</em>` : ''}</span>
      <span class="fe-cuenta">${hechas}/${total}</span>
    </button></li>`;
  };

  const c = b.crono;
  const foto = b.fotoNueva || (c?.foto && !b.fotoBorrar ? 'cargar' : null);
  const conCuenta = b.energia || b.minutos || b.nota;
  return `
    <header class="barra-editor">
      <button class="btn chico fantasma" data-acc="volver">← Volver</button>
      <b>${b.nueva ? 'Nueva sesión' : 'Editar sesión'}</b>
      <button class="btn chico" data-acc="guardar">Guardar</button>
    </header>
    <button class="ses-datos" data-acc="ses-datos" aria-expanded="${datosAbiertos}">
      <span><b>${esc(b.titulo || 'Sin título')}</b><small>${esc(C.fechaCorta(b.fecha))} · ${esc(TIPOS[b.tipo].nombre)}</small></span>
      <em>${datosAbiertos ? 'Listo' : 'Editar'}</em>
    </button>
    ${datosAbiertos ? `<section class="form ses-form">
      <div class="dos">
        <label>Fecha<input type="date" data-campo="fecha" value="${esc(b.fecha)}"></label>
        <label>Día del plan<select data-campo="dia">
          <option value="">Ninguno</option>
          ${datos.plan.dias.map(d => `<option value="${esc(d.id)}"${d.id === b.dia ? ' selected' : ''}>${esc(d.nombre)}</option>`).join('')}
        </select></label>
      </div>
      <label>Título<input data-campo="titulo" value="${esc(b.titulo)}" placeholder="Ej.: Día 1 Lower, Intervalos 8 × 400"></label>
      <div class="chips-tipo" role="radiogroup" aria-label="Tipo">
        ${Object.entries(TIPOS).map(([k, t]) => `<button class="chip-btn${b.tipo === k ? ' activo' : ''}" role="radio" aria-checked="${b.tipo === k}" data-acc="tipo" data-tipo="${k}" style="--c:${t.color}">${esc(t.nombre)}</button>`).join('')}
      </div>
    </section>` : ''}

    <section>
      ${b.ejercicios.length ? `<ol class="lista-ej">${b.ejercicios.map(filaEj).join('')}</ol>` : ''}
      <button class="btn fantasma ancho" data-acc="ejercicio">+ Agregar ejercicio</button>
    </section>

    ${c ? `<section>
      <h2>Por tiempo</h2>
      <div class="crono tarjeta">
        <div class="foto-plan">
          ${foto ? `<button class="miniatura" data-acc="ver-foto" ${foto === 'cargar' ? `data-cargar="${esc(b.id)}"` : ''}>${foto === 'cargar' ? '<span class="cargando-foto">Cargando foto…</span>' : `<img src="${esc(foto)}" alt="Foto del plan">`}</button>
            <div class="fila"><label class="btn chico fantasma">Cambiar foto<input type="file" accept="image/*" data-acc="foto" hidden></label><button class="btn chico fantasma" data-acc="quitar-foto">Quitar</button></div>`
          : `<label class="subir-foto"><input type="file" accept="image/*" data-acc="foto" hidden><b>Foto del plan</b><span>Sacala al pizarrón o elegila de la galería</span></label>`}
        </div>
        <label>Nombre del entrenamiento<input list="lista-crono" data-crono="nombre" value="${esc(c.nombre)}" placeholder="Para comparar cuando lo repitas"></label>
        <datalist id="lista-crono">${nombresCrono.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
        ${previos ? `<p class="previo">Ya lo hiciste ${previos.intentos.length} ${previos.intentos.length === 1 ? 'vez' : 'veces'}${previos.mejor ? ` · tu mejor: <b>${C.tiempoTexto(previos.mejor)}</b>` : ''}</p>` : ''}
        <div class="segmentado" role="radiogroup">
          <button class="${c.termino ? 'activo' : ''}" data-acc="termino" data-v="1">Lo terminé</button>
          <button class="${c.termino ? '' : 'activo'}" data-acc="termino" data-v="0">Llegué al time cap</button>
        </div>
        ${c.termino
          ? `<div class="campo"><span>Tiempo</span>${campoTiempo('crono', c.tiempo)}</div>`
          : `<div class="dos"><label>Time cap (min)<input type="number" inputmode="numeric" data-crono="cap" value="${esc(c.cap ?? '')}"></label><label>Reps hechas<input type="number" inputmode="numeric" data-crono="reps" value="${esc(c.reps ?? '')}"></label></div>`}
        <button class="btn chico fantasma" data-acc="quitar-crono">Quitar esta parte</button>
      </div>
    </section>` : ''}

    ${b.marcas.length ? `<section>
      <h2>Marcas de rendimiento</h2>
      ${b.marcas.map((m, i) => `<div class="marca tarjeta">
        <div class="fila"><select data-marca="${i}" data-k="prueba">${Object.entries(PRUEBAS).map(([k, p]) => `<option value="${k}"${k === m.prueba ? ' selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select>
        <button class="x" data-acc="quitar-marca" data-marca="${i}" aria-label="Quitar marca">✕</button></div>
        <div class="fila">${campoTiempo(`marca-${i}`, m.tiempo)}
        ${PRUEBAS[m.prueba]?.peso ? `<label class="peso-marca"><input type="number" inputmode="decimal" data-marca="${i}" data-k="peso" value="${esc(m.peso ?? '')}" placeholder="kg"><span>kg</span></label>` : ''}</div>
      </div>`).join('')}
    </section>` : ''}

    <div class="extras">
      ${c ? '' : '<button class="btn chico fantasma" data-acc="crono">+ Foto y tiempo</button>'}
      <button class="btn chico fantasma" data-acc="marca">+ Marca</button>
    </div>

    <details class="como-fue"${conCuenta ? ' open' : ''}>
      <summary>Cómo fue <span>energía, minutos y notas</span></summary>
      <div class="form">
        <div class="campo"><span>Energía</span><div class="energia-sel">
          ${[1, 2, 3, 4, 5].map(n => `<button class="${b.energia === n ? 'activo' : ''}" data-acc="energia" data-v="${n}" aria-label="Energía ${n}">${n}</button>`).join('')}
        </div></div>
        <label>Minutos<input type="number" inputmode="numeric" data-campo="minutos" value="${esc(b.minutos ?? '')}" placeholder="Duración de la sesión"></label>
        <label>Notas<textarea data-campo="nota" rows="3" placeholder="Cómo te sentiste, qué cambiar la próxima">${esc(b.nota)}</textarea></label>
      </div>
    </details>
    <div class="pie-editor">
      <button class="btn grande" data-acc="guardar">Guardar sesión</button>
      ${b.nueva ? '' : '<button class="btn fantasma peligro" data-acc="borrar">Borrar sesión</button>'}
    </div>`;
}

// Un ejercicio por pantalla: lo último que hiciste, las series y pasar al siguiente.
function vistaEjercicio(i) {
  const b = borrador;
  const e = b.ejercicios[i];
  const planEj = planEjercicio(b, e.nombre);
  const ultima = !e.agarres.length && e.nombre ? C.ultimaVez(datos.sesiones, e.nombre, b.id) : null;
  const ultimo = i === b.ejercicios.length - 1;
  const campo = (j, k, que, valor, ph) => `<label><input type="number" inputmode="${que === 'peso' ? 'decimal' : 'numeric'}"${que === 'peso' ? ' step="0.5"' : ''} min="0" data-ej="${i}" data-serie="${j}"${k === null ? '' : ` data-parte="${k}"`} data-k="${que}" value="${esc(valor)}" placeholder="${esc(ph)}"><span>${que === 'peso' ? 'kg' : 'reps'}</span></label>`;
  const series = e.series.map((x, j) => (e.agarres.length
    ? `<div class="ronda${rondaHecha(x) ? ' hecha' : ''}">
        <div class="ronda-cab"><span>Serie ${j + 1}</span><button class="x" data-acc="quitar-serie" data-ej="${i}" data-serie="${j}" aria-label="Quitar serie ${j + 1}">✕</button></div>
        ${x.partes.map((pt, k) => `<div class="parte"><span class="agarre">${esc(cap(e.agarres[k]))}</span>${campo(j, k, 'peso', pt.peso, k ? x.partes[k - 1].peso : '')}${campo(j, k, 'reps', pt.reps, '')}</div>`).join('')}
      </div>`
    : `<div class="serie${rondaHecha(x) ? ' hecha' : ''}">
        <span class="n">${j + 1}</span>${campo(j, null, 'peso', x.peso, ultima?.pesoMax ?? '')}<span class="por">×</span>${campo(j, null, 'reps', x.reps, ultima?.series[j]?.reps ?? '')}
        <button class="x" data-acc="quitar-serie" data-ej="${i}" data-serie="${j}" aria-label="Quitar serie ${j + 1}">✕</button>
      </div>`)).join('');
  const ult = ultimaTexto(e, b.id);
  return `
    <header class="barra-editor">
      <button class="btn chico fantasma" data-acc="ej-lista">← Ejercicios</button>
      <b>${i + 1} de ${b.ejercicios.length}</b>
      <button class="btn chico" data-acc="guardar">Guardar</button>
    </header>
    <section class="ej-solo">
      <input class="ej-nombre" list="lista-ej" data-ej="${i}" data-k="nombre" value="${esc(e.nombre)}" placeholder="Nombre del ejercicio" aria-label="Nombre del ejercicio">
      <datalist id="lista-ej">${nombresEjercicios().map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      ${planEj || ult ? `<p class="ej-info">${planEj ? `<b>${planEj.series} × ${esc(planEj.reps || '—')}</b>${planEj.margen ? ` · ${esc(MARGEN_CORTO[planEj.margen])}` : ''}` : ''}${planEj && ult ? '<br>' : ''}${ult ? esc(ult === 'Primera vez' ? ult : `Última ${ult}`) : ''}</p>` : ''}
      ${tocaSubir(e, planEj, b.id) ? '<p class="ej-subir">Llegaste al tope de reps: toca subir el peso</p>' : ''}
      <div class="series">${series}</div>
      <div class="ej-botones">
        <button class="btn fantasma" data-acc="serie" data-ej="${i}">+ Serie</button>
        <button class="btn" data-acc="${ultimo ? 'ej-lista' : 'ej-siguiente'}">${ultimo ? 'Listo' : 'Siguiente →'}</button>
      </div>
      <details class="ej-opciones"${e.agarres.length ? ' open' : ''}>
        <summary>Agarres y opciones</summary>
        <label>Agarres en la misma serie<input data-ej="${i}" data-k="agarres" value="${esc(e.agarres.map(cap).join(', '))}" placeholder="Ej.: abierto, neutro, supino"></label>
        <p class="sub">Separalos con comas (hasta 4). Cada serie tiene una fila por agarre y cada agarre se sigue por separado en Progreso.</p>
        <button class="btn chico fantasma peligro" data-acc="quitar-ej" data-ej="${i}">Quitar ejercicio</button>
      </details>
    </section>`;
}

function leerTiempo(prefijo) {
  const m = Number(vista.querySelector(`[data-t="${prefijo}"][data-p="min"]`)?.value || 0);
  const s = Number(vista.querySelector(`[data-t="${prefijo}"][data-p="seg"]`)?.value || 0);
  const total = m * 60 + s;
  return total > 0 ? total : null;
}

// Lo que se escribe va al borrador sin redibujar, así no se pierde el foco del teclado.
function alEscribir(ev) {
  const el = ev.target;
  const b = borrador;
  if (!b || !ruta.startsWith('sesion/')) return;
  if (el.dataset.campo) {
    const k = el.dataset.campo;
    if (k === 'minutos') b.minutos = el.value === '' ? null : Number(el.value);
    else if (k === 'dia') {
      b.dia = el.value || null;
      const d = planDia(b.dia);
      // Si la sesión todavía está vacía, elegir un día del plan la completa.
      if (d && !b.ejercicios.some(tieneReps)) {
        b.ejercicios = d.ejercicios.map(desdePlan);
        b.tipo = d.tipo;
        if (!b.titulo || datos.plan.dias.some(x => x.nombre === b.titulo)) b.titulo = d.nombre;
        if (!d.ejercicios.length && !b.crono) b.crono = sesionNueva({ crono: true }).crono;
      }
      guardarBorrador();
      redibujarEditor();
      return;
    } else b[k] = el.value;
  } else if (el.dataset.ej !== undefined && el.dataset.k) {
    const i = Number(el.dataset.ej);
    const e = b.ejercicios[i];
    if (el.dataset.k === 'nombre') {
      e.nombre = el.value;
      if (ev.type === 'change') {
        // Un ejercicio todavía vacío se completa con el plan o con la última vez (pesos y agarres).
        const nombre = e.nombre.trim();
        if (nombre && !tieneReps(e)) {
          const planEj = planEjercicio(b, nombre);
          b.ejercicios[i] = ejercicioNuevo(nombre, planEj, planEj?.agarres?.length ? planEj.agarres : agarresPrevios(nombre));
        }
        guardarBorrador(); redibujarEditor(); return;
      }
    } else if (el.dataset.k === 'agarres') {
      if (ev.type !== 'change') return;
      cambiarAgarres(e, sanearAgarres(el.value.split(',')));
      guardarBorrador(); redibujarEditor(); return;
    } else {
      const j = Number(el.dataset.serie);
      const que = el.dataset.k;
      const parte = el.dataset.parte;
      const filas = parte === undefined ? e.series : e.series[j].partes;
      const desde = parte === undefined ? j : Number(parte);
      const antes = filas[desde][que];
      const valor = el.value === '' ? '' : Number(el.value);
      filas[desde][que] = valor;
      // Cambiar el peso lo copia a las filas de abajo que tenían el mismo peso: en una serie normal, a las
      // series siguientes; con agarres, a los agarres de abajo y, en cada uno, a las series siguientes.
      if (que === 'peso' && ev.type === 'input') {
        const mostrar = (r, k, v) => {
          const otro = vista.querySelector(k === null
            ? `[data-ej="${i}"][data-serie="${r}"][data-k="peso"]`
            : `[data-ej="${i}"][data-serie="${r}"][data-parte="${k}"][data-k="peso"]`);
          if (otro) otro.value = v;
        };
        const igual = x => String(x.peso) === String(antes);
        if (parte === undefined) {
          for (let r = j + 1; r < e.series.length && igual(e.series[r]); r++) { e.series[r].peso = valor; mostrar(r, null, valor); }
        } else {
          const columnas = [desde];
          for (let k = desde + 1; k < filas.length && igual(filas[k]); k++) { filas[k].peso = valor; mostrar(j, k, valor); columnas.push(k); }
          for (const k of columnas) {
            for (let r = j + 1; r < e.series.length && e.series[r].partes[k] && igual(e.series[r].partes[k]); r++) {
              e.series[r].partes[k].peso = valor; mostrar(r, k, valor);
            }
          }
        }
      }
      el.closest('.serie, .ronda')?.classList.toggle('hecha', rondaHecha(e.series[j]));
    }
  } else if (el.dataset.crono) {
    const k = el.dataset.crono;
    b.crono[k] = k === 'nombre' ? el.value : (el.value === '' ? null : Number(el.value));
    if (k === 'nombre' && ev.type === 'change') { guardarBorrador(); redibujarEditor(); return; }
  } else if (el.dataset.t) {
    if (el.dataset.t === 'crono') b.crono.tiempo = leerTiempo('crono');
    else b.marcas[Number(el.dataset.t.split('-')[1])].tiempo = leerTiempo(el.dataset.t);
  } else if (el.dataset.marca !== undefined) {
    const m = b.marcas[Number(el.dataset.marca)];
    if (el.dataset.k === 'prueba') { m.prueba = el.value; guardarBorrador(); redibujarEditor(); return; }
    m.peso = el.value === '' ? null : Number(el.value);
  } else return;
  guardarBorrador();
}

function redibujarEditor() {
  const y = window.scrollY;
  vista.innerHTML = vistaEditor();
  cargarFotoEditor();
  window.scrollTo(0, y);
}

async function cargarFotoEditor() {
  const btn = vista.querySelector('[data-cargar]');
  if (!btn) return;
  const f = await store.leerFoto(btn.dataset.cargar);
  btn.innerHTML = f ? `<img src="${esc(f)}" alt="Foto del plan">` : '<span class="cargando-foto">No se encontró la foto</span>';
}

function guardarSesion() {
  const b = borrador;
  const limpia = {
    ...b,
    ejercicios: deEditor(b.ejercicios),
    marcas: b.marcas.filter(m => m.tiempo),
  };
  if (limpia.crono) {
    limpia.crono = { ...limpia.crono, foto: Boolean(b.fotoNueva || (b.crono.foto && !b.fotoBorrar)) };
    const cr = limpia.crono;
    if (!cr.foto && !cr.tiempo && !cr.reps && !cr.nombre) limpia.crono = null;
  }
  if (!limpia.ejercicios.length && !limpia.crono && !limpia.marcas.length && !limpia.nota.trim()) {
    avisar('Cargá al menos un ejercicio con reps, un tiempo o una nota.');
    return;
  }
  if (!limpia.titulo.trim()) limpia.titulo = limpia.crono?.nombre || TIPOS[limpia.tipo].nombre;
  delete limpia.nueva; delete limpia.fotoNueva; delete limpia.fotoBorrar; delete limpia.tocado;
  const records = C.recordsNuevos(datos.sesiones, { ...limpia, ejercicios: limpia.ejercicios, marcas: limpia.marcas });
  const subidas = subidasDeRango(limpia);
  const guardada = store.guardarSesion(limpia);
  if (!guardada) { avisar('No se pudo guardar: revisá la fecha.'); return; }
  if (b.fotoNueva) store.guardarFoto(guardada.id, b.fotoNueva).catch(err => avisar(err.message));
  else if (b.fotoBorrar) store.borrarFoto(guardada.id);
  borrador = null;
  guardarBorrador();
  editorMontado = null;
  if (subidas.length) avisar(`¡Subiste a ${subidas[0].rango} en ${subidas[0].nombre}!${subidas.length > 1 ? ` y ${subidas.length - 1} más` : ''}`, true);
  else avisar(records.length ? `¡Récord! ${records.slice(0, 2).join(' · ')}${records.length > 2 ? ` y ${records.length - 2} más` : ''}` : 'Sesión guardada', records.length > 0);
  location.hash = 'hoy';
}

// ---------- Pantalla: Historial ----------
function vistaHistorial() {
  const lista = datos.sesiones.filter(s => !filtroTipo || s.tipo === filtroTipo);
  const usados = Object.keys(TIPOS).filter(t => datos.sesiones.some(s => s.tipo === t));
  const grupos = new Map();
  for (const s of lista) {
    const k = C.lunes(s.fecha);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(s);
  }
  return `
    <header class="cabeza"><div><h1>Historial</h1><p class="sub">${datos.sesiones.length} sesiones</p></div></header>
    ${usados.length > 1 ? `<div class="filtros">
      <button class="chip-btn${filtroTipo ? '' : ' activo'}" data-acc="filtro" data-tipo="">Todas</button>
      ${usados.map(t => `<button class="chip-btn${filtroTipo === t ? ' activo' : ''}" data-acc="filtro" data-tipo="${t}" style="--c:${TIPOS[t].color}">${esc(TIPOS[t].nombre)}</button>`).join('')}
    </div>` : ''}
    ${[...grupos.entries()].map(([lun, ses]) => `<section>
      <h3 class="mini-titulo">Semana del ${esc(C.fechaCorta(lun).replace(/^\S+ /, ''))} · ${ses.length} ${ses.length === 1 ? 'sesión' : 'sesiones'}</h3>
      ${ses.map(tarjetaSesion).join('')}
    </section>`).join('') || '<p class="vacio">No hay sesiones todavía.</p>'}`;
}

// ---------- Pantalla: Progreso ----------
function vistaProgreso() {
  const partes = ruta.split('/');
  if (partes[1] === 'ej') return detalleEjercicio(decodeURIComponent(partes[2] || ''));
  if (partes[1] === 'crono') return detalleCrono(decodeURIComponent(partes[2] || ''));
  if (partes[1] === 'marca') return detalleMarca(partes[2]);
  const secciones = [['resumen', 'Resumen'], ['rangos', 'Rangos'], ['ejercicios', 'Ejercicios'], ['rendimiento', 'Rendimiento']];
  let cuerpo = '';
  if (seccionProgreso === 'ejercicios') cuerpo = listaEjercicios();
  else if (seccionProgreso === 'rangos') cuerpo = vistaRangos();
  else if (seccionProgreso === 'rendimiento') cuerpo = `<h3 class="mini-titulo">Entrenamientos por tiempo</h3>${listaCronos()}<h3 class="mini-titulo">Marcas</h3>${listaMarcas()}`;
  else cuerpo = vistaResumen();
  return `
    <header class="cabeza"><div><h1>Progreso</h1></div></header>
    <div class="segmentado pestañas">${secciones.map(([k, n]) => `<button class="${seccionProgreso === k ? 'activo' : ''}" data-acc="seccion" data-v="${k}">${n}</button>`).join('')}</div>
    ${cuerpo}`;
}

// ---------- Rangos de fuerza ----------
const rangosActuales = () => R.rangosEjercicios(datos.sesiones, datos.perfil?.pesoCorporal, C.hoyISO());

// [etiqueta, unidad, mínimo, máximo, ejemplo]
const CAMPOS_PERFIL = {
  pesoCorporal: ['Peso', 'kg', 30, 250, '75'],
  altura: ['Altura', 'cm', 120, 230, '178'],
  grasa: ['Grasa', '%', 3, 60, '15'],
};

function campoPerfil(claves) {
  return `<div class="fila campo-perfil">
    ${claves.map(k => {
      const [etq, unidad, , , ej] = CAMPOS_PERFIL[k];
      const v = datos.perfil?.[k];
      return `<label class="con-unidad"><small>${etq}</small><div><input data-perfil="${k}" type="text" inputmode="decimal" autocomplete="off" value="${v ? esc(C.num(v)) : ''}" placeholder="${ej}"><span>${unidad}</span></div></label>`;
    }).join('')}
    <button class="btn chico" data-acc="guardar-perfil">Guardar</button>
  </div>`;
}

function guardarPerfilDesde(raiz) {
  if (!raiz) return;
  const nuevo = { ...datos.perfil };
  for (const input of raiz.querySelectorAll('[data-perfil]')) {
    const k = input.dataset.perfil;
    const [etq, , min, max] = CAMPOS_PERFIL[k];
    const texto = input.value.trim();
    if (!texto) { if (k !== 'pesoCorporal') nuevo[k] = null; continue; }
    const v = Number(texto.replace(',', '.'));
    if (!(v >= min && v <= max)) { avisar(`${etq}: poné un número entre ${min} y ${max}.`); return; }
    nuevo[k] = v;
  }
  if (['pesoCorporal', 'altura', 'grasa'].every(k => (nuevo[k] ?? null) === (datos.perfil?.[k] ?? null))) return;
  store.guardarPerfil(nuevo);
  avisar('Guardado');
}

// IMC, masa magra y FFMI (masa magra por altura, ajustado a 1,80 m), si hay datos para calcularlos.
function resumenCuerpo() {
  const p = datos.perfil || {};
  if (!p.pesoCorporal || !p.altura) return '';
  const m = p.altura / 100;
  const celdas = [['IMC', C.num(p.pesoCorporal / m ** 2)]];
  if (p.grasa) {
    const magra = p.pesoCorporal * (1 - p.grasa / 100);
    celdas.push(['Masa magra', C.kg(magra)], ['FFMI', C.num(magra / m ** 2 + 6.1 * (1.8 - m))]);
  }
  return `<div class="cuerpo-datos">${celdas.map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join('')}</div>
    ${p.grasa ? '<p class="nota-pie">FFMI: cuánto músculo tenés para tu altura. En hombres que entrenan, 19–21 es lo común, 22–23 es mucho y más de 25 es muy raro sin ayuda.</p>'
      : '<p class="nota-pie">Con el % de grasa también te muestro la masa magra y el FFMI.</p>'}`;
}

// Rangos que sube la sesión que se está guardando (comparado con lo que había antes).
function subidasDeRango(nueva) {
  const peso = datos.perfil?.pesoCorporal;
  if (!peso) return [];
  const hoy = C.hoyISO();
  const antes = new Map(R.rangosEjercicios(datos.sesiones, peso, hoy).map(r => [C.normal(r.nombre), r.nivel]));
  const despues = R.rangosEjercicios([...datos.sesiones.filter(s => s.id !== nueva.id), nueva], peso, hoy);
  return despues
    .filter(r => r.nivel > (antes.get(C.normal(r.nombre)) ?? 0))
    .map(r => ({ nombre: r.nombre, rango: R.RANGOS[r.nivel].nombre }));
}

// Con qué peso, a las mismas reps de tu mejor serie, llegarías al próximo rango.
function objetivoRango(r) {
  if (r.nivel >= R.RANGOS.length - 1) return null;
  const meta = r.umbrales[r.nivel] * datos.perfil.pesoCorporal;
  const reps = Math.min(r.serie.reps, 20);
  return { reps: r.serie.reps, peso: Math.ceil((meta / (1 + reps / 30) / R.factorPeso(r.base || r.nombre)) * 2) / 2 };
}

function tarjetaRango(r) {
  const rg = R.RANGOS[r.nivel];
  const sig = R.RANGOS[r.nivel + 1];
  const obj = objetivoRango(r);
  const porMano = R.factorPeso(r.base || r.nombre) > 1;
  return `<section class="tarjeta rango-card" id="rango-card" style="--r:${rg.color}">
    <div class="rc-arriba">
      ${insignia(r.nivel, 64)}
      <div><small class="rc-nivel">${esc(rg.nombre)}</small><b>${esc(r.nombre)}</b>
        <span>${musculoElegido ? `Tu mejor ejercicio de ${esc((MUSCULOS[musculoElegido] || '').toLowerCase())}` : esc(C.fechaCorta(r.fecha))}</span></div>
    </div>
    <div class="rc-datos">
      <div><small>Kg${porMano ? ' (c/u)' : ''}</small><b>${esc(C.num(r.serie.peso))}</b></div>
      <div><small>Reps</small><b>${r.serie.reps}</b></div>
      <div><small>1RM est.</small><b>${esc(C.num(Math.round(r.rm)))}</b></div>
      <div><small>× tu peso</small><b>${esc(C.num(Math.round(r.ratio * 100) / 100))}</b></div>
    </div>
    ${sig ? `<div class="rc-barra" role="img" aria-label="${Math.round(r.avance * 100)} % del camino a ${esc(sig.nombre)}"><span style="width:${Math.max(3, Math.round(r.avance * 100))}%"></span></div>
      <p class="rc-falta">Para <b style="color:${sig.color}">${esc(sig.nombre)}</b>: ${esc(C.kg(obj.peso))}${porMano ? ' por mano' : ''} × ${obj.reps}
        <small>(${esc(C.kg(Math.round(r.faltan * 2) / 2))} más de 1RM${porMano ? ' por mano' : ''})</small></p>`
      : '<p class="rc-falta">Llegaste al rango máximo en este ejercicio.</p>'}
  </section>`;
}

function vistaRangos() {
  const peso = datos.perfil?.pesoCorporal;
  if (!peso) {
    return `<section class="tarjeta pedir-peso">
      <h2>¿Cuánto pesás?</h2>
      <p class="sub">Los rangos comparan lo que levantás con tu peso corporal. Cargalo una vez; lo cambiás cuando quieras en Ajustes.</p>
      ${campoPerfil(['pesoCorporal'])}
    </section>`;
  }
  const ej = rangosActuales();
  if (!ej.length) return '<p class="vacio">Cuando cargues ejercicios con peso, acá vas a ver tu rango en cada uno y en cada músculo.</p>';
  const mus = R.rangosMusculos(ej);
  const colores = Object.fromEntries(Object.entries(mus).map(([m, r]) => [m, R.RANGOS[r.nivel].color]));
  const sel = ej.find(r => C.normal(r.nombre) === rangoElegido) || ej[0];
  const marcado = musculoElegido || null;
  const niveles = new Set(ej.map(r => r.nivel));
  return `
    <section class="tarjeta cuerpos">
      <div class="cuerpo-par">
        <figure>${dibujoCuerpo('frente', colores, marcado)}<figcaption>Frente</figcaption></figure>
        <figure>${dibujoCuerpo('espalda', colores, marcado)}<figcaption>Espalda</figcaption></figure>
      </div>
      <p class="nota-pie">Tocá un músculo para ver de qué ejercicio sale su rango.</p>
    </section>
    ${tarjetaRango(sel)}
    <div class="leyenda-rangos">${R.RANGOS.map((r, i) => `<span class="${niveles.has(i) ? 'tiene' : ''}">${insignia(i, 26)}<small>${esc(r.nombre)}</small></span>`).join('')}</div>
    <section>
      <h3 class="mini-titulo">Músculos</h3>
      <div class="musculos-rango">
        ${Object.keys(MUSCULOS).map(m => {
          const r = mus[m];
          return `<button class="${m === marcado ? 'activo' : ''}" data-acc="musculo" data-m="${m}" style="--r:${r ? R.RANGOS[r.nivel].color : 'var(--sin-rango)'}">
            <i></i><span>${esc(MUSCULOS[m])}</span><b>${r ? esc(R.RANGOS[r.nivel].nombre) : 'Sin datos'}</b></button>`;
        }).join('')}
      </div>
    </section>
    <section>
      <h3 class="mini-titulo">Ejercicios</h3>
      ${ej.map(r => `<button class="fila-rango${r === sel ? ' activo' : ''}" data-acc="rango-ej" data-k="${esc(C.normal(r.nombre))}" style="--r:${R.RANGOS[r.nivel].color}">
        ${insignia(r.nivel, 34)}
        <div><b>${esc(r.nombre)}</b><small>${esc(R.RANGOS[r.nivel].nombre)} · 1RM ${esc(C.kg(Math.round(r.rm)))}</small>
          <div class="rc-barra fina"><span style="width:${Math.max(3, Math.round(r.avance * 100))}%"></span></div></div>
      </button>`).join('')}
    </section>
    <p class="nota-pie">Rangos orientativos: el mejor 1RM estimado de las últimas 12 semanas dividido tu peso (${esc(C.kg(peso))}), con estándares aproximados para hombres. En máquinas el peso cambia de un gimnasio a otro, así que sirven más para compararte con vos mismo. Con mancuernas se cuenta el peso de las dos.</p>`;
}

// Fila chica con la insignia, arriba del detalle de un ejercicio.
function filaRangoEjercicio(clave) {
  const r = rangosActuales().find(x => C.normal(x.nombre) === clave);
  if (!r) return '';
  const sig = R.RANGOS[r.nivel + 1];
  return `<button class="fila-rango suelta" data-acc="ver-rango" data-k="${esc(clave)}" style="--r:${R.RANGOS[r.nivel].color}">
    ${insignia(r.nivel, 34)}
    <div><b>Rango ${esc(R.RANGOS[r.nivel].nombre)}</b><small>${sig ? `Te faltan ${esc(C.kg(Math.round(r.faltan * 2) / 2))} de 1RM para ${esc(sig.nombre)}` : 'Rango máximo'}</small>
      <div class="rc-barra fina"><span style="width:${Math.max(3, Math.round(r.avance * 100))}%"></span></div></div>
  </button>`;
}

function listaEjercicios() {
  const hist = [...C.historialEjercicios(datos.sesiones).values()]
    .filter(h => !busqueda || C.normal(h.nombre).includes(C.normal(busqueda)))
    .sort((a, b) => b.puntos.at(-1).fecha.localeCompare(a.puntos.at(-1).fecha));
  const hace8 = C.sumarDias(C.hoyISO(), -56);
  return `
    <input class="buscar" type="search" data-acc="buscar" value="${esc(busqueda)}" placeholder="Buscar ejercicio">
    ${hist.map(h => {
      const ult = h.puntos.at(-1);
      const base = h.puntos.find(p => p.fecha >= hace8) || h.puntos[0];
      const conPeso = ult.pesoMax > 0;
      const delta = conPeso ? ult.pesoMax - base.pesoMax : ult.repsMax - base.repsMax;
      return `<button class="fila-ej" data-acc="ir" data-ruta="progreso/ej/${encodeURIComponent(h.clave)}">
        <div><b>${esc(h.nombre)}</b><small>${esc(C.fechaMini(ult.fecha))} · ${esc(C.seriesTexto(ult.series))}</small></div>
        ${G.sparkline(h.puntos.map(p => (conPeso ? p.rm : p.repsMax)))}
        <div class="dato">${conPeso ? esc(C.kg(ult.pesoMax)) : `${ult.repsMax} reps`}
          ${delta > 0 ? `<small class="sube">▲ ${conPeso ? esc(C.kg(delta)) : `${delta} reps`}</small>` : delta < 0 ? `<small class="baja">▼ ${conPeso ? esc(C.kg(-delta)) : `${-delta} reps`}</small>` : '<small>igual</small>'}
        </div>
      </button>`;
    }).join('') || '<p class="vacio">Cuando cargues sesiones con ejercicios, acá vas a ver cómo sube cada uno.</p>'}
    ${hist.length ? '<p class="nota-pie">La flecha compara con hace 8 semanas.</p>' : ''}`;
}

function detalleEjercicio(clave) {
  const h = C.historialEjercicios(datos.sesiones).get(clave);
  if (!h) return '<p class="vacio">No hay datos de este ejercicio.</p>';
  const conPeso = h.puntos.some(p => p.pesoMax > 0);
  const metricas = conPeso
    ? [['peso', 'Peso máx.', p => p.pesoMax, C.kg], ['rm', '1RM est.', p => p.rm, C.kg], ['reps', 'Reps', p => p.repsTotal, v => `${C.num(v)}`], ['volumen', 'Volumen', p => p.volumen, v => `${Math.round(v)} kg`]]
    : [['reps', 'Reps máx.', p => p.repsMax, v => `${C.num(v)}`], ['repsTotal', 'Reps totales', p => p.repsTotal, v => `${C.num(v)}`]];
  const m = metricas.find(x => x[0] === metrica) || metricas[0];
  const puntos = h.puntos.map(p => ({ x: C.fechaMini(p.fecha), y: m[2](p), info: `${C.fechaCorta(p.fecha)} · ${C.seriesTexto(p.series)}` }));
  const mejorPeso = h.puntos.reduce((a, p) => (p.pesoMax > a.pesoMax || (p.pesoMax === a.pesoMax && p.repsAlMax > a.repsAlMax) ? p : a));
  const mejorRm = h.puntos.reduce((a, p) => (p.rm > a.rm ? p : a));
  const mejorReps = h.puntos.reduce((a, p) => (p.repsMax > a.repsMax ? p : a));
  const cambio = C.cambioPct(puntos.map(p => p.y));
  return `
    <header class="barra-editor"><button class="btn chico fantasma" data-acc="ir" data-ruta="progreso">← Progreso</button><b>${esc(h.nombre)}</b><span></span></header>
    ${filaRangoEjercicio(clave)}
    <div class="segmentado">${metricas.map(x => `<button class="${x[0] === m[0] ? 'activo' : ''}" data-acc="metrica" data-v="${x[0]}">${x[1]}</button>`).join('')}</div>
    <section class="tarjeta">
      <h3 class="mini-titulo">${esc(m[1])} por sesión</h3>
      ${G.linea(puntos, { formato: m[3] })}
      ${m[0] === 'rm' ? '<p class="nota-pie">El 1RM estimado junta peso y reps en un número para comparar sesiones; no es un máximo real.</p>' : ''}
    </section>
    <div class="records">
      ${conPeso ? `<div><small>Mejor peso</small><b>${esc(C.kg(mejorPeso.pesoMax))} × ${mejorPeso.repsAlMax}</b><span>${esc(C.fechaCorta(mejorPeso.fecha))}</span></div>
      <div><small>Mejor 1RM est.</small><b>${esc(C.kg(mejorRm.rm))}</b><span>${esc(C.fechaCorta(mejorRm.fecha))}</span></div>`
      : `<div><small>Más reps</small><b>${mejorReps.repsMax}</b><span>${esc(C.fechaCorta(mejorReps.fecha))}</span></div>`}
      <div><small>Sesiones</small><b>${h.puntos.length}</b><span>desde ${esc(C.fechaMini(h.puntos[0].fecha))}</span></div>
      ${cambio !== null ? `<div><small>Cambio en ${esc(m[1].toLowerCase())}</small><b class="${cambio > 0 ? 'sube' : cambio < 0 ? 'baja' : ''}">${cambio > 0 ? '+' : ''}${C.num(cambio)} %</b><span>primera vs. última</span></div>` : ''}
    </div>
    <section>
      <h3 class="mini-titulo">Todas las veces</h3>
      <table class="tabla"><thead><tr><th>Fecha</th><th>Series</th></tr></thead><tbody>
        ${[...h.puntos].reverse().map(p => `<tr data-acc="abrir" data-id="${esc(p.sesion)}"><td>${esc(C.fechaCorta(p.fecha))}</td><td>${esc(C.seriesTexto(p.series))}</td></tr>`).join('')}
      </tbody></table>
    </section>`;
}

function listaCronos() {
  const grupos = C.cronos(datos.sesiones);
  return grupos.map(g => `<button class="fila-ej" data-acc="ir" data-ruta="progreso/crono/${encodeURIComponent(g.clave)}">
      <div><b>${esc(g.nombre)}</b><small>${g.intentos.length} ${g.intentos.length === 1 ? 'vez' : 'veces'} · última ${esc(C.fechaMini(g.ultimo.fecha))}</small></div>
      ${G.sparkline(g.intentos.filter(i => i.termino && i.tiempo).map(i => i.tiempo), { menosEsMejor: true })}
      <div class="dato">${g.mejor ? esc(C.tiempoTexto(g.mejor)) : '—'}<small>mejor</small></div>
    </button>`).join('') || '<p class="vacio">Cuando cargues un entrenamiento por tiempo (foto del plan + tiempo), acá los vas a poder comparar. Ponele el mismo nombre cada vez que lo repitas.</p>';
}

function detalleCrono(clave) {
  const g = C.cronos(datos.sesiones).find(x => x.clave === clave);
  if (!g) return '<p class="vacio">No hay datos de este entrenamiento.</p>';
  const terminados = g.intentos.filter(i => i.termino && i.tiempo);
  const puntos = terminados.map(i => ({ x: C.fechaMini(i.fecha), y: i.tiempo, info: C.fechaCorta(i.fecha) }));
  return `
    <header class="barra-editor"><button class="btn chico fantasma" data-acc="ir" data-ruta="progreso">← Progreso</button><b>${esc(g.nombre)}</b><span></span></header>
    <section class="tarjeta">
      <h3 class="mini-titulo">Tiempo de cada vez · menos es mejor</h3>
      ${G.linea(puntos, { formato: C.tiempoTexto, menosEsMejor: true })}
    </section>
    <div class="records">
      <div><small>Mejor</small><b>${esc(C.tiempoTexto(g.mejor))}</b><span>${terminados.length ? esc(C.fechaCorta(terminados.find(i => i.tiempo === g.mejor).fecha)) : ''}</span></div>
      <div><small>Última</small><b>${esc(g.ultimo.termino ? C.tiempoTexto(g.ultimo.tiempo) : `${g.ultimo.reps ?? '—'} reps`)}</b><span>${esc(C.fechaCorta(g.ultimo.fecha))}</span></div>
      <div><small>Veces</small><b>${g.intentos.length}</b><span></span></div>
    </div>
    <section>
      <h3 class="mini-titulo">Cada intento</h3>
      ${[...g.intentos].reverse().map(i => `<div class="intento">
        ${i.foto ? `<button class="miniatura chica" data-acc="ver-foto" data-cargar="${esc(i.sesion)}" aria-label="Ver foto del plan"><span class="cargando-foto">…</span></button>` : '<div class="miniatura chica vacia"></div>'}
        <button class="intento-datos" data-acc="abrir" data-id="${esc(i.sesion)}">
          <b>${i.termino ? esc(C.tiempoTexto(i.tiempo)) : `Time cap ${i.cap ?? '—'} min · ${i.reps ?? '—'} reps`}${i.termino && i.tiempo === g.mejor ? ' <span class="etq oro">Mejor</span>' : ''}</b>
          <small>${esc(C.fechaCorta(i.fecha))}</small>
        </button>
      </div>`).join('')}
    </section>`;
}

function listaMarcas() {
  const m = C.marcas(datos.sesiones);
  const filas = Object.entries(PRUEBAS).filter(([k]) => m.has(k)).map(([k, p]) => {
    const lista = m.get(k);
    const mejor = lista.reduce((a, x) => (x.tiempo < a.tiempo ? x : a));
    return `<button class="fila-ej" data-acc="ir" data-ruta="progreso/marca/${k}">
      <div><b>${esc(p.nombre)}</b><small>${lista.length} ${lista.length === 1 ? 'vez' : 'veces'}${mejor.peso ? ` · ${esc(C.kg(mejor.peso))}` : ''}</small></div>
      <div class="dato">${esc(C.tiempoTexto(mejor.tiempo))}<small>mejor</small></div>
    </button>`;
  });
  return filas.join('') || '<p class="vacio">Cargá marcas desde una sesión (sección "Marcas de rendimiento"): 1 km, SkiErg, trineos, wall balls…</p>';
}

function detalleMarca(k) {
  const lista = C.marcas(datos.sesiones).get(k);
  if (!lista || !PRUEBAS[k]) return '<p class="vacio">No hay marcas de esta prueba.</p>';
  const mejor = lista.reduce((a, x) => (x.tiempo < a.tiempo ? x : a));
  return `
    <header class="barra-editor"><button class="btn chico fantasma" data-acc="ir" data-ruta="progreso">← Progreso</button><b>${esc(PRUEBAS[k].nombre)}</b><span></span></header>
    <section class="tarjeta">
      <h3 class="mini-titulo">Tiempo · menos es mejor</h3>
      ${G.linea(lista.map(x => ({ x: C.fechaMini(x.fecha), y: x.tiempo, info: `${C.fechaCorta(x.fecha)}${x.peso ? ` · ${C.kg(x.peso)}` : ''}` })), { formato: C.tiempoTexto, menosEsMejor: true })}
    </section>
    <div class="records"><div><small>Mejor</small><b>${esc(C.tiempoTexto(mejor.tiempo))}</b><span>${esc(C.fechaCorta(mejor.fecha))}${mejor.peso ? ` · ${esc(C.kg(mejor.peso))}` : ''}</span></div>
    <div><small>Veces</small><b>${lista.length}</b><span></span></div></div>
    <table class="tabla"><thead><tr><th>Fecha</th><th>Tiempo</th><th>Peso</th></tr></thead><tbody>
      ${[...lista].reverse().map(x => `<tr data-acc="abrir" data-id="${esc(x.sesion)}"><td>${esc(C.fechaCorta(x.fecha))}</td><td>${esc(C.tiempoTexto(x.tiempo))}</td><td>${x.peso ? esc(C.kg(x.peso)) : '—'}</td></tr>`).join('')}
    </tbody></table>`;
}

function vistaResumen() {
  const hoy = C.hoyISO();
  const mes = hoy.slice(0, 7);
  const delMes = datos.sesiones.filter(s => s.fecha.startsWith(mes));
  const recMes = C.historialRecords(datos.sesiones).filter(x => x.fecha.startsWith(mes)).length;
  const racha = C.racha(datos.sesiones);
  const porDia = new Map();
  for (const s of datos.sesiones) porDia.set(s.fecha, (porDia.get(s.fecha) || 0) + 1);

  // Esta semana: de lunes a hoy. Promedios: las semanas completas anteriores.
  const lunesHoy = C.lunes(hoy);
  const mus = rangoMusculos === 1
    ? C.seriesPorMusculo(datos.sesiones, lunesHoy, C.sumarDias(lunesHoy, 6))
    : C.seriesPorMusculo(datos.sesiones, C.sumarDias(lunesHoy, -7 * rangoMusculos), C.sumarDias(lunesHoy, -1));
  const filasMus = mus.filas.filter(f => f.directas + f.indirectas > 0)
    .sort((a, b) => (b.directas + b.indirectas) - (a.directas + a.indirectas));

  const sem = C.semanas(datos.sesiones, 12);
  const etiqueta = s => C.fechaMini(s.desde);
  const info = s => `Semana del ${C.fechaCorta(s.desde)}`;
  const meses = C.recordsPorMes(datos.sesiones, 6);
  const ult4 = datos.sesiones.filter(s => s.fecha >= C.sumarDias(lunesHoy, -21));
  const porTipo = Object.keys(TIPOS).map(t => [t, ult4.filter(s => s.tipo === t).length]).filter(([, n]) => n);
  const conEnergia = sem.filter(s => s.energia);
  const rangos = [[1, 'Esta semana'], [4, 'Prom. 4 sem.'], [8, 'Prom. 8 sem.']];
  return `
    <div class="records tres">
      <div><small>Este mes</small><b>${delMes.length}</b><span>sesiones · ${delMes.reduce((t, s) => t + (s.minutos || 0), 0)} min</span></div>
      <div><small>Racha</small><b>${racha} sem.</b><span>con 3 o más sesiones</span></div>
      <div><small>Récords</small><b>${recMes}</b><span>este mes</span></div>
    </div>

    <section class="tarjeta"><h3 class="mini-titulo">Constancia · últimas 16 semanas</h3>
      ${G.calendario(porDia, { semanas: 16, hoy, lunesDe: C.lunes, sumar: C.sumarDias, mesCorto: f => C.mesLargo(f).slice(0, 3) })}
      <p class="cal-info" id="cal-info">Tocá un día para ver qué hiciste.</p>
    </section>

    <section class="tarjeta">
      <h3 class="mini-titulo">Series por músculo por semana</h3>
      <div class="segmentado chico">${rangos.map(([v, n]) => `<button class="${rangoMusculos === v ? 'activo' : ''}" data-acc="rango-mus" data-v="${v}">${n}</button>`).join('')}</div>
      ${filasMus.length
        ? G.barrasH(filasMus.map(f => ({ nombre: f.nombre, a: f.directas, b: f.indirectas })), { referencia: 10, formato: v => C.num(Math.round(v * 2) / 2) })
        : '<p class="vacio">Sin series en este período.</p>'}
      <div class="ley"><span><i class="bh-a"></i>Directas</span><span><i class="bh-b"></i>Indirectas (valen ½)</span><span><i class="ref"></i>10 series</span></div>
      <p class="nota-pie">${rangoMusculos === 1 ? 'La semana en curso, hasta hoy.' : `Promedio de las ${rangoMusculos} semanas completas anteriores.`} Unas 10 series por semana o más es un buen rango para crecer.${mus.sinAsignar.length ? ` No cuentan: ${esc(mus.sinAsignar.slice(0, 4).join(', '))}${mus.sinAsignar.length > 4 ? '…' : ''}.` : ''}</p>
    </section>

    <section class="tarjeta"><h3 class="mini-titulo">Récords por mes</h3>
      ${G.barras(meses.map(m => ({ x: m.etiqueta, y: m.n, info: m.n ? `${m.que.slice(0, 3).join(', ')}${m.n > 3 ? '…' : ''}` : 'Sin récords' })), { formato: v => `${C.num(v)}` })}</section>
    <section class="tarjeta"><h3 class="mini-titulo">Sesiones por semana</h3>
      ${G.barras(sem.map(s => ({ x: etiqueta(s), y: s.sesiones, info: info(s) })), { formato: v => `${C.num(v)}` })}</section>
    <section class="tarjeta"><h3 class="mini-titulo">Minutos por semana</h3>
      ${G.barras(sem.map(s => ({ x: etiqueta(s), y: s.minutos, info: info(s) })), { formato: v => `${Math.round(v)}` })}</section>
    <section class="tarjeta"><h3 class="mini-titulo">Series de fuerza por semana</h3>
      ${G.barras(sem.map(s => ({ x: etiqueta(s), y: s.series, info: info(s) })), { formato: v => `${Math.round(v)}` })}</section>
    ${conEnergia.length > 1 ? `<section class="tarjeta"><h3 class="mini-titulo">Energía promedio (1 a 5)</h3>
      ${G.linea(conEnergia.map(s => ({ x: etiqueta(s), y: Math.round(s.energia * 10) / 10, info: info(s) })), { formato: v => C.num(v) })}</section>` : ''}
    ${porTipo.length ? `<section><h3 class="mini-titulo">Últimas 4 semanas por tipo</h3>
      <div class="por-tipo">${porTipo.map(([t, n]) => `<div>${chip(t)}<b>${n}</b></div>`).join('')}</div></section>` : ''}`;
}

// ---------- Pantalla: Plan (verlo y modificarlo) ----------
let planSel = null;            // día que se ve en Plan: 1-7 (lunes-domingo) o el id de un día sin día fijo; null = hoy
let planEdit = null;          // { id, nuevo, dia } mientras se edita un día
const MARGEN_CORTO = { rir2: 'RIR 2', fallo: 'Al fallo' };
const seriesDia = d => d.ejercicios.reduce((t, e) => t + e.series, 0);
const ordenDias = dias => [...dias].sort((a, b) => (a.semana || 8) - (b.semana || 8));

const hoySemana = () => ((new Date().getDay() + 6) % 7) + 1;

// Plan: la semana arriba (se toca para elegir) y abajo solo el día elegido; arranca en el de hoy.
function vistaPlan() {
  const dias = ordenDias(datos.plan.dias);
  const hiper = dias.filter(d => d.tipo === 'hipertrofia');
  const mus = C.seriesDelPlan(datos.plan);
  const filasMus = mus.filas.filter(f => f.directas + f.indirectas > 0)
    .sort((a, b) => (b.directas + b.indirectas) - (a.directas + a.indirectas));
  const letras = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  const hoyN = hoySemana();
  const sel = planSel ?? hoyN;
  const sinFijo = dias.filter(d => !d.semana);
  const elegido = typeof sel === 'number' ? dias.find(d => d.semana === sel) : dias.find(d => d.id === sel);
  let tarjeta;
  if (planEdit?.nuevo) tarjeta = editorDia();
  else if (elegido) tarjeta = planEdit?.id === elegido.id ? editorDia() : tarjetaDia(elegido);
  else {
    // Día libre: decir qué viene después.
    const n = typeof sel === 'number' ? sel : hoyN;
    const proximo = [1, 2, 3, 4, 5, 6, 7].map(k => dias.find(d => d.semana === ((n - 1 + k) % 7) + 1)).find(Boolean);
    tarjeta = `<article class="dia-card libre">
      <header><div><small>${esc(DIAS_SEMANA[n])}${n === hoyN ? ' · hoy' : ''}</small><h2>Día libre</h2></div></header>
      <p class="sub">No hay nada en el plan para este día.${proximo ? ` Lo próximo es <b>${esc(proximo.nombre)}</b>, el ${esc(DIAS_SEMANA[proximo.semana].toLowerCase())}.` : ''}</p>
    </article>`;
  }
  return `
    <header class="cabeza"><div><h1>Mi plan</h1>
      <p class="sub">${hiper.length} de hipertrofia · ${dias.length - hiper.length} de rendimiento · ${dias.reduce((t, d) => t + seriesDia(d), 0)} series por semana</p></div></header>
    <div class="semana plan-semana">
      ${letras.map((l, i) => {
        const d = dias.find(x => x.semana === i + 1);
        const clases = `sem-dia${d ? '' : ' libre'}${i + 1 === hoyN ? ' hoy' : ''}${sel === i + 1 ? ' activo' : ''}`;
        return `<button class="${clases}" data-acc="plan-ver" data-v="${i + 1}" aria-pressed="${sel === i + 1}"><small>${l}</small>${d ? `<i style="--c:${TIPOS[d.tipo].color}"></i><span>${esc(d.nombre.replace(/^Día \d+\s*/, '').replace(/^rendimiento\b/i, 'Rend.').replace(/^hipertrofia\b/i, 'Hiper.'))}</span>` : '<span>Libre</span>'}</button>`;
      }).join('')}
    </div>
    ${sinFijo.length ? `<div class="filtros sin-fijo">${sinFijo.map(d => `<button class="chip-btn${sel === d.id ? ' activo' : ''}" data-acc="plan-ver" data-v="${esc(d.id)}" style="--c:${TIPOS[d.tipo].color}">${esc(d.nombre)}</button>`).join('')}</div>` : ''}
    ${tarjeta}
    ${planEdit?.nuevo ? '' : '<button class="btn fantasma ancho" data-acc="plan-nuevo-dia">+ Agregar día</button>'}
    ${filasMus.length ? `<section class="tarjeta">
      <h3 class="mini-titulo">Series por músculo que pide el plan</h3>
      ${G.barrasH(filasMus.map(f => ({ nombre: f.nombre, a: f.directas, b: f.indirectas })), { referencia: 10, formato: v => C.num(v) })}
      <div class="ley"><span><i class="bh-a"></i>Directas</span><span><i class="bh-b"></i>Indirectas (valen ½)</span><span><i class="ref"></i>10 series</span></div>
      ${mus.sinAsignar.length ? `<p class="nota-pie">No cuentan: ${esc(mus.sinAsignar.join(', '))}.</p>` : ''}
    </section>` : ''}`;
}

function tarjetaDia(d) {
  const n = seriesDia(d);
  return `<article class="dia-card" style="--c:${TIPOS[d.tipo].color}">
    <header>
      <div><small>${esc(DIAS_SEMANA[d.semana || 0])}${d.semana === hoySemana() ? ' · hoy' : ''}</small><h2>${esc(d.nombre)}</h2></div>
      <button class="btn chico fantasma" data-acc="plan-editar" data-id="${esc(d.id)}">Editar</button>
    </header>
    ${d.ejercicios.length ? `<ol class="plan-lista">
      ${d.ejercicios.map(e => `<li><span>${esc(e.nombre)}${e.agarres?.length ? `<small class="pl-agarres">${esc(e.agarres.map(cap).join(' · '))}</small>` : ''}</span><div class="pl-dato"><b>${e.series} × ${esc(e.reps || '—')}</b>${e.margen ? `<em class="${e.margen}">${MARGEN_CORTO[e.margen]}</em>` : ''}</div></li>`).join('')}
    </ol>` : ''}
    ${d.nota ? `<p class="nota-dia">${esc(d.nota)}</p>` : ''}
    <footer>
      ${chip(d.tipo)}<span class="sub">${d.ejercicios.length ? `${d.ejercicios.length} ejercicios · ${n} series` : 'Foto del plan + tiempo'}</span>
      <button class="btn chico" data-acc="nueva-dia" data-dia="${esc(d.id)}">Empezar</button>
    </footer>
  </article>`;
}

function editorDia() {
  const d = planEdit.dia;
  const nombres = [...new Set([
    ...datos.plan.dias.flatMap(x => x.ejercicios.map(e => e.nombre)),
    ...datos.sesiones.flatMap(s => s.ejercicios.map(e => e.grupo || e.nombre)),
  ])].sort();
  return `<article class="dia-card editando" id="editor-dia" style="--c:${TIPOS[d.tipo].color}">
    <div class="form">
      <label>Nombre<input data-pd="nombre" value="${esc(d.nombre)}" placeholder="Ej.: Día 1 Lower"></label>
      <div class="dos">
        <label>Día de la semana<select data-pd="semana">${DIAS_SEMANA.map((n, j) => `<option value="${j}"${j === (d.semana || 0) ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Tipo<select data-pd="tipo">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}"${k === d.tipo ? ' selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select></label>
      </div>
      <label>Nota<textarea data-pd="nota" rows="2" placeholder="Qué hacer este día (sirve para los de rendimiento)">${esc(d.nota || '')}</textarea></label>
    </div>
    <h3 class="mini-titulo">Ejercicios</h3>
    ${d.ejercicios.map((e, j) => `<div class="pe">
      <div class="pe-arriba">
        <span class="n">${j + 1}</span>
        <input class="pe-nombre" list="lista-ej-plan" data-pe="${j}" data-k="nombre" value="${esc(e.nombre)}" placeholder="Ejercicio" aria-label="Ejercicio">
        <button class="x" data-acc="pe-quitar" data-pe="${j}" aria-label="Quitar ejercicio">✕</button>
      </div>
      <div class="pe-abajo">
        <div class="orden">
          <button data-acc="pe-mover" data-pe="${j}" data-v="-1" aria-label="Subir"${j === 0 ? ' disabled' : ''}>↑</button>
          <button data-acc="pe-mover" data-pe="${j}" data-v="1" aria-label="Bajar"${j === d.ejercicios.length - 1 ? ' disabled' : ''}>↓</button>
        </div>
        <label>Series<input type="number" inputmode="numeric" min="1" max="20" data-pe="${j}" data-k="series" value="${e.series}"></label>
        <label>Margen<select data-pe="${j}" data-k="margen">${Object.entries(MARGENES).map(([k, n]) => `<option value="${k}"${k === (e.margen || '') ? ' selected' : ''}>${k ? MARGEN_CORTO[k] : '—'}</option>`).join('')}</select></label>
        <label class="pe-reps">Reps<input data-pe="${j}" data-k="reps" value="${esc(e.reps)}" placeholder="8–10, 12 + 3 isométricas…"></label>
        <label class="pe-reps">Agarres en la misma serie<input data-pe="${j}" data-k="agarres" value="${esc((e.agarres || []).map(cap).join(', '))}" placeholder="Opcional: abierto, neutro, supino"></label>
      </div>
    </div>`).join('')}
    <datalist id="lista-ej-plan">${nombres.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <button class="btn fantasma ancho" data-acc="pe-agregar">+ Ejercicio</button>
    <div class="fila acciones">
      <button class="btn" data-acc="plan-guardar-dia">Guardar día</button>
      <button class="btn fantasma" data-acc="plan-cancelar">Cancelar</button>
      ${planEdit.nuevo ? '' : '<button class="btn fantasma peligro" data-acc="plan-quitar-dia">Quitar día</button>'}
    </div>
  </article>`;
}

function editarDiaPlan(el) {
  if (!planEdit) return;
  const d = planEdit.dia;
  if (el.dataset.pd) {
    const k = el.dataset.pd;
    d[k] = k === 'semana' ? Number(el.value) : el.value;
    if (k === 'tipo') vista.querySelector('#editor-dia')?.style.setProperty('--c', TIPOS[d.tipo].color);
  } else {
    const e = d.ejercicios[Number(el.dataset.pe)];
    const k = el.dataset.k;
    e[k] = k === 'series' ? Math.max(1, Math.min(20, Number(el.value) || 1)) : k === 'agarres' ? sanearAgarres(el.value.split(',')) : el.value;
  }
}

function guardarDiaPlan() {
  const d = { ...planEdit.dia, nombre: planEdit.dia.nombre.trim(), ejercicios: planEdit.dia.ejercicios.filter(e => e.nombre.trim()) };
  if (!d.nombre) { avisar('Ponele un nombre al día.'); return; }
  const dias = planEdit.nuevo ? [...datos.plan.dias, d] : datos.plan.dias.map(x => (x.id === d.id ? d : x));
  store.guardarPlan({ dias });
  planEdit = null;
  planSel = d.semana || d.id;
  avisar('Plan guardado');
  dibujar();
}

// ---------- Pantalla: Ajustes (cuenta y respaldo) ----------
function vistaAjustes() {
  const u = datos.usuario;
  return `
    <header class="cabeza"><div><h1>Ajustes</h1></div></header>
    <section class="tarjeta">
      <h2>Cuenta</h2>
      ${u?.demo ? '<p>Estás viendo <b>datos de ejemplo</b>. Nada de esto se guarda en tu cuenta.</p>'
        : u?.local ? '<p><b>Modo local:</b> los datos quedan solo en este navegador. Para tenerlos en la compu y el celu, completá <code>config.js</code> con Firebase (ver README).</p>'
        : `<p>Entraste como <b>${esc(u?.email)}</b>. Los datos se sincronizan entre tus dispositivos.</p><button class="btn chico fantasma" data-acc="salir">Cerrar sesión</button>`}
    </section>
    <section class="tarjeta">
      <h2>Tu cuerpo</h2>
      <p class="sub">El peso lo usan los rangos de fuerza. Con la altura y el % de grasa la app calcula tu masa magra.</p>
      ${campoPerfil(['pesoCorporal', 'altura', 'grasa'])}
      ${resumenCuerpo()}
    </section>
    <section class="tarjeta">
      <h2>Plan</h2>
      <p class="sub">Tu plan se ve y se modifica en la pestaña <a href="#plan">Plan</a>.</p>
    </section>
    <section class="tarjeta">
      <h2>Respaldo</h2>
      <p class="sub">Un archivo con todas tus sesiones, por las dudas. Con fotos pesa bastante más.</p>
      <div class="fila">
        <button class="btn chico fantasma" data-acc="exportar">Exportar</button>
        <button class="btn chico fantasma" data-acc="exportar-fotos">Exportar con fotos</button>
        <label class="btn chico fantasma">Importar<input type="file" accept="application/json,.json" data-acc="importar" hidden></label>
      </div>
      ${u?.local ? '<button class="btn chico fantasma peligro" data-acc="reiniciar">Borrar los datos de este navegador</button>' : ''}
    </section>`;
}

// ---------- Login ----------
function vistaLogin() {
  return `<section class="login">
    <h1>Forja</h1>
    <p class="sub">Tu progreso en el gym, en la compu y en el celu.</p>
    <form id="form-login" class="form">
      <label>Email<input type="email" name="email" autocomplete="username" required></label>
      <label>Contraseña<input type="password" name="clave" autocomplete="current-password" required minlength="6"></label>
      <button class="btn grande" type="submit">Entrar</button>
      <div class="fila">
        <button class="btn chico fantasma" type="button" data-acc="recuperar">Olvidé la contraseña</button>
      </div>
      <p class="error" id="error-login" hidden></p>
    </form>
  </section>`;
}

function errorLogin(err) {
  const el = $('#error-login');
  const c = err?.code || '';
  el.textContent = c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found') ? 'Email o contraseña incorrectos.'
    : c.includes('too-many-requests') ? 'Demasiados intentos. Probá en unos minutos.'
    : c.includes('invalid-email') || c.includes('missing-email') ? 'El email no es válido.'
    : c.includes('missing-password') ? 'Escribí la contraseña.'
    : c.includes('network-request-failed') ? 'No se pudo entrar. Revisá la conexión.'
    : `No se pudo entrar (${c || err?.message || 'error desconocido'}).`;
  el.hidden = false;
}

// ---------- Ruteo y dibujo ----------
function dibujar() {
  if (!datos.listo) return;
  if (datos.error) { vista.innerHTML = `<p class="vacio">${esc(datos.error)}</p>`; return; }
  if (store.modoNube && !datos.usuario) {
    tabbar.hidden = true;
    editorMontado = null;
    vista.innerHTML = vistaLogin();
    return;
  }
  tabbar.hidden = false;
  const tab = ruta.split('/')[0];
  for (const a of tabbar.querySelectorAll('a')) a.classList.toggle('activo', a.dataset.tab === (tab === 'sesion' ? 'hoy' : tab));

  if (tab === 'sesion') {
    const id = ruta.split('/')[1];
    if (editorMontado === id) return;           // no se redibuja mientras se escribe
    if (!borrador || borrador.id !== id) {
      const s = datos.sesiones.find(x => x.id === id);
      if (!s) { vista.innerHTML = '<div class="cargando"><span></span></div>'; return; }
      borrador = { ...structuredClone(s), ejercicios: aEditor(s.ejercicios) };
      guardarBorrador(false);
    }
    editorMontado = id;
    ejAbierto = null;
    datosAbiertos = false;
    vista.innerHTML = vistaEditor();
    cargarFotoEditor();
    window.scrollTo(0, 0);
    return;
  }
  editorMontado = null;
  G.reiniciar();
  if (tab === 'historial') vista.innerHTML = vistaHistorial();
  else if (tab === 'progreso') vista.innerHTML = vistaProgreso();
  else if (tab === 'ajustes') vista.innerHTML = vistaAjustes();
  else if (tab === 'plan') vista.innerHTML = vistaPlan();
  else vista.innerHTML = vistaHoy();
  G.activar(vista);
  for (const b of vista.querySelectorAll('.miniatura[data-cargar]')) {
    store.leerFoto(b.dataset.cargar).then(f => { b.innerHTML = f ? `<img src="${esc(f)}" alt="Foto del plan">` : ''; });
  }
}

function alCambiarRuta() {
  const nueva = decodeURIComponent(location.hash.slice(1)) || 'hoy';
  const cambioTab = nueva.split('/')[0] !== ruta.split('/')[0] || nueva.split('/')[1] !== ruta.split('/')[1];
  ruta = nueva;
  if (!ruta.startsWith('sesion/')) {
    editorMontado = null;
    // Salir del editor sin haber tocado nada no deja un borrador colgado.
    if (borrador && !borrador.tocado) { borrador = null; guardarBorrador(false); }
  }
  dibujar();
  if (cambioTab && !ruta.startsWith('sesion/')) window.scrollTo(0, 0);
}

// ---------- Acciones ----------
vista.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-acc]');
  if (!el || el.tagName === 'INPUT') return;
  const acc = el.dataset.acc;
  const b = borrador;
  switch (acc) {
    case 'nueva-dia': abrirSesion(sesionNueva({ dia: el.dataset.dia })); break;
    case 'nueva-tipo': abrirSesion(sesionNueva({ tipo: el.dataset.tipo })); break;
    case 'nueva-crono': abrirSesion(sesionNueva({ tipo: 'rendimiento', crono: true })); break;
    case 'seguir': location.hash = `sesion/${b.id}`; break;
    case 'descartar':
      if (confirm('¿Descartar lo que cargaste y no guardaste?')) { borrador = null; guardarBorrador(); dibujar(); }
      break;
    case 'abrir': {
      const s = datos.sesiones.find(x => x.id === el.dataset.id);
      if (s && (!borrador || borrador.id !== s.id)) {
        if (borrador?.tocado && !confirm('Tenés otra sesión sin guardar. ¿Descartarla y abrir esta?')) break;
        borrador = null;
      }
      location.hash = `sesion/${el.dataset.id}`;
      break;
    }
    case 'volver': history.length > 1 ? history.back() : (location.hash = 'hoy'); break;
    case 'guardar': guardarSesion(); break;
    case 'borrar':
      if (confirm('¿Borrar esta sesión? No se puede deshacer.')) {
        store.borrarSesion(b.id);
        borrador = null; guardarBorrador(); editorMontado = null;
        avisar('Sesión borrada');
        location.hash = 'historial';
      }
      break;
    case 'tipo': b.tipo = el.dataset.tipo; guardarBorrador(); redibujarEditor(); break;
    case 'ejercicio':
      b.ejercicios.push(ejercicioNuevo('', null));
      ejAbierto = b.ejercicios.length - 1;
      guardarBorrador(); redibujarEditor(); window.scrollTo(0, 0);
      $('.ej-nombre', vista)?.focus();
      break;
    case 'ej-abrir': ejAbierto = Number(el.dataset.ej); redibujarEditor(); window.scrollTo(0, 0); break;
    case 'ej-siguiente': ejAbierto += 1; redibujarEditor(); window.scrollTo(0, 0); break;
    case 'ej-lista': ejAbierto = null; redibujarEditor(); window.scrollTo(0, 0); break;
    case 'ses-datos': datosAbiertos = !datosAbiertos; redibujarEditor(); break;
    case 'quitar-ej': {
      const e = b.ejercicios[Number(el.dataset.ej)];
      if (!tieneReps(e) || confirm(`¿Quitar ${e.nombre || 'este ejercicio'}?`)) {
        b.ejercicios.splice(Number(el.dataset.ej), 1); ejAbierto = null; guardarBorrador(); redibujarEditor(); window.scrollTo(0, 0);
      }
      break;
    }
    case 'serie': {
      const e = b.ejercicios[Number(el.dataset.ej)];
      const ult = e.series.at(-1);
      if (e.agarres.length) e.series.push({ partes: e.agarres.map((_, k) => ({ peso: ult?.partes[k]?.peso ?? '', reps: '' })) });
      else e.series.push({ peso: ult?.peso ?? '', reps: '' });
      guardarBorrador(); redibujarEditor(); break;
    }
    case 'quitar-serie': b.ejercicios[Number(el.dataset.ej)].series.splice(Number(el.dataset.serie), 1); guardarBorrador(); redibujarEditor(); break;
    case 'crono': b.crono = sesionNueva({ crono: true }).crono; guardarBorrador(); redibujarEditor(); break;
    case 'quitar-crono':
      if (confirm('¿Quitar la foto y el tiempo de esta sesión?')) { b.crono = null; b.fotoNueva = null; b.fotoBorrar = true; guardarBorrador(); redibujarEditor(); }
      break;
    case 'termino': b.crono.termino = el.dataset.v === '1'; guardarBorrador(); redibujarEditor(); break;
    case 'quitar-foto': b.fotoNueva = null; b.fotoBorrar = true; guardarBorrador(); redibujarEditor(); break;
    case 'ver-foto': {
      const f = (ruta.startsWith('sesion/') && b?.fotoNueva) || (el.dataset.cargar ? await store.leerFoto(el.dataset.cargar) : null);
      if (f) verFoto(f, b?.crono?.nombre || 'Plan del día');
      break;
    }
    case 'marca': b.marcas.push({ prueba: 'run1k', tiempo: null, peso: null }); guardarBorrador(); redibujarEditor(); break;
    case 'quitar-marca': b.marcas.splice(Number(el.dataset.marca), 1); guardarBorrador(); redibujarEditor(); break;
    case 'energia': b.energia = b.energia === Number(el.dataset.v) ? null : Number(el.dataset.v); guardarBorrador(); redibujarEditor(); break;
    case 'filtro': filtroTipo = el.dataset.tipo || null; dibujar(); break;
    case 'seccion': seccionProgreso = el.dataset.v; dibujar(); break;
    case 'metrica': metrica = el.dataset.v; dibujar(); break;
    case 'rango-mus': rangoMusculos = Number(el.dataset.v); dibujar(); break;
    case 'rango-ej': rangoElegido = el.dataset.k; musculoElegido = null; dibujar(); $('#rango-card')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); break;
    case 'musculo': {
      const r = R.rangosMusculos(rangosActuales())[el.dataset.m];
      if (!r) { avisar(`Todavía no hay ejercicios con peso para ${MUSCULOS[el.dataset.m] || 'ese músculo'}.`); break; }
      musculoElegido = el.dataset.m; rangoElegido = C.normal(r.nombre); dibujar();
      break;
    }
    case 'guardar-perfil': guardarPerfilDesde(el.closest('.campo-perfil')); break;
    case 'plan-ver': {
      if (planEdit && !confirm('Estás editando un día. ¿Dejar esos cambios sin guardar?')) break;
      planEdit = null;
      planSel = /^\d+$/.test(el.dataset.v) ? Number(el.dataset.v) : el.dataset.v;
      dibujar();
      break;
    }
    case 'ver-rango': seccionProgreso = 'rangos'; rangoElegido = el.dataset.k; musculoElegido = null; location.hash = 'progreso'; break;
    case 'cal': {
      const del = datos.sesiones.filter(s => s.fecha === el.dataset.f);
      vista.querySelectorAll('.cal-dia.elegido').forEach(x => x.classList.remove('elegido'));
      el.classList.add('elegido');
      $('#cal-info').innerHTML = `<b>${esc(C.fechaCorta(el.dataset.f))}</b> · ${del.length ? del.map(s => esc(s.titulo || TIPOS[s.tipo].nombre)).join(', ') : 'descanso'}`;
      break;
    }
    case 'ir': location.hash = el.dataset.ruta; break;
    case 'salir': store.salir(); break;
    case 'plan-editar': {
      const d = datos.plan.dias.find(x => x.id === el.dataset.id);
      if (planEdit && !confirm('Estás editando otro día. ¿Dejar esos cambios sin guardar?')) break;
      planEdit = { id: d.id, nuevo: false, dia: structuredClone(d) };
      dibujar();
      $('#editor-dia')?.scrollIntoView({ block: 'start' });
      break;
    }
    case 'plan-nuevo-dia':
      if (planEdit && !confirm('Estás editando otro día. ¿Dejar esos cambios sin guardar?')) break;
      planEdit = { id: `d${Date.now().toString(36)}`, nuevo: true, dia: { id: `d${Date.now().toString(36)}`, nombre: `Día ${datos.plan.dias.length + 1}`, tipo: 'hipertrofia', semana: 0, nota: '', ejercicios: [] } };
      planEdit.id = planEdit.dia.id;
      dibujar();
      $('#editor-dia')?.scrollIntoView({ block: 'start' });
      break;
    case 'pe-agregar':
      planEdit.dia.ejercicios.push({ nombre: '', series: 3, reps: '10–12', margen: 'fallo', agarres: [] });
      dibujar();
      vista.querySelectorAll('.pe-nombre').item(planEdit.dia.ejercicios.length - 1)?.focus();
      break;
    case 'pe-quitar': planEdit.dia.ejercicios.splice(Number(el.dataset.pe), 1); dibujar(); break;
    case 'pe-mover': {
      const lista = planEdit.dia.ejercicios;
      const i = Number(el.dataset.pe), j = i + Number(el.dataset.v);
      if (j >= 0 && j < lista.length) [lista[i], lista[j]] = [lista[j], lista[i]];
      dibujar();
      break;
    }
    case 'plan-guardar-dia': guardarDiaPlan(); break;
    case 'plan-cancelar': planEdit = null; dibujar(); break;
    case 'plan-quitar-dia':
      if (confirm(`¿Quitar ${planEdit.dia.nombre} del plan? Las sesiones ya cargadas no se borran.`)) {
        store.guardarPlan({ dias: datos.plan.dias.filter(x => x.id !== planEdit.id) });
        planEdit = null; avisar('Día quitado'); dibujar();
      }
      break;
    case 'exportar':
    case 'exportar-fotos': {
      avisar('Armando el respaldo…');
      const archivo = await store.exportar(acc === 'exportar-fotos');
      descargar(`forja-respaldo-${C.hoyISO()}.json`, JSON.stringify(archivo));
      break;
    }
    case 'reiniciar': if (confirm('¿Borrar todas las sesiones y fotos guardadas en este navegador?')) store.reiniciarLocal(); break;
    case 'recuperar': {
      const f = $('#form-login');
      const email = f.email.value.trim();
      // Este botón no envía el formulario, así que el navegador no valida el email: se valida acá.
      if (!f.email.checkValidity() || !email) { errorLogin({ code: 'invalid-email' }); break; }
      try {
        await store.recuperar(email);
        avisar('Te mandamos un email para cambiar la contraseña.');
      } catch (err) { errorLogin(err); }
      break;
    }
  }
});

vista.addEventListener('input', ev => {
  if (ev.target.dataset.pd || ev.target.dataset.pe !== undefined) { editarDiaPlan(ev.target); return; }
  if (ev.target.dataset.acc === 'buscar') {
    busqueda = ev.target.value;
    const pos = ev.target.selectionStart;
    dibujar();
    const nuevo = vista.querySelector('[data-acc="buscar"]');
    nuevo.focus(); nuevo.setSelectionRange(pos, pos);
    return;
  }
  alEscribir(ev);
});

vista.addEventListener('change', async ev => {
  const el = ev.target;
  if (el.dataset.pd || el.dataset.pe !== undefined) { editarDiaPlan(el); return; }
  if (el.dataset.acc === 'foto' && el.files?.[0]) {
    try {
      avisar('Procesando la foto…');
      borrador.fotoNueva = await reducirFoto(el.files[0]);
      borrador.fotoBorrar = false;
      guardarBorrador(); redibujarEditor();
      avisar('Foto lista. Se sube al guardar la sesión.');
    } catch (err) { avisar(err.message); }
    return;
  }
  if (el.dataset.perfil) { guardarPerfilDesde(el.closest('.campo-perfil')); return; }
  if (el.dataset.acc === 'importar' && el.files?.[0]) {
    try {
      const r = await store.importar(JSON.parse(await el.files[0].text()));
      avisar(`Importadas ${r.sesiones} sesiones y ${r.fotos} fotos.`);
    } catch (err) { avisar(err.message || 'No se pudo leer el archivo.'); }
    el.value = '';
    return;
  }
  if (el.dataset.ej !== undefined && (el.dataset.k === 'nombre' || el.dataset.k === 'agarres')) { alEscribir(ev); return; }
  if (el.dataset.crono === 'nombre') { alEscribir(ev); return; }
  if (el.dataset.marca !== undefined && el.dataset.k === 'prueba') { alEscribir(ev); return; }
  if (el.dataset.campo === 'dia') alEscribir(ev);
});

vista.addEventListener('submit', async ev => {
  if (ev.target.id !== 'form-login') return;
  ev.preventDefault();
  const f = ev.target;
  try { await store.entrar(f.email.value.trim(), f.clave.value); } catch (err) { errorLogin(err); }
});

hoja.addEventListener('click', ev => {
  if (ev.target === hoja || ev.target.closest('[data-acc="cerrar"]')) hoja.close();
});

// Los inputs del editor que redibujan (selects y nombres) usan "change"; el resto, "input". El select del día va por change.
vista.addEventListener('input', ev => { if (ev.target.dataset.campo === 'dia') ev.stopImmediatePropagation(); }, true);

store.alError(err => avisar(err?.code === 'permission-denied' ? 'Sin permiso para guardar: revisá las reglas de Firebase.' : 'Algo falló al guardar. Probá de nuevo.'));
store.suscribir(nuevo => {
  datos = nuevo;
  dibujar();
});
window.addEventListener('hashchange', alCambiarRuta);
ruta = decodeURIComponent(location.hash.slice(1)) || 'hoy';
store.iniciar();

if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
