// Capa de datos: Firebase (nube, sincroniza PC y celu) si hay configuración, o el navegador si no.
// Las sesiones y el plan se escuchan en vivo; las fotos van aparte y se leen solo cuando se abren,
// así el historial no descarga todas las imágenes cada vez.
import { firebaseConfig } from '../config.js';
import { datosDemo, PLAN_BASE } from './datos.js';
import { sanearSesion, sanearSesiones, sanearPlan, sanearPerfil, fotoSegura } from './sanear.js';

const SDK = 'https://www.gstatic.com/firebasejs/11.0.2';

// ?demo abre la app con datos de ejemplo, guardados aparte y sin tocar la nube.
export const modoDemo = new URLSearchParams(location.search).has('demo');
export const modoNube = !modoDemo && Boolean(firebaseConfig?.apiKey);
const CLAVE_LOCAL = modoDemo ? 'forja:demo' : 'forja:datos';
const BASE_FOTOS = modoDemo ? 'forja-fotos-demo' : 'forja-fotos';
// La app se llamaba Marca: si quedaron datos con la clave vieja, se pasan a la nueva una sola vez.
if (!modoDemo && !localStorage.getItem(CLAVE_LOCAL) && localStorage.getItem('marca:datos')) {
  localStorage.setItem(CLAVE_LOCAL, localStorage.getItem('marca:datos'));
}

let estado = { listo: false, usuario: null, plan: sanearPlan(PLAN_BASE), perfil: sanearPerfil(null), sesiones: [] };
const oyentes = new Set();
const oyentesError = new Set();
let backend = null;

export function suscribir(fn) {
  oyentes.add(fn);
  fn(estado);
}
export function alError(fn) { oyentesError.add(fn); }
export const leer = () => estado;

function emitir(cambios) {
  const c = { ...cambios };
  if ('sesiones' in c) c.sesiones = sanearSesiones(c.sesiones).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id.localeCompare(a.id));
  if ('plan' in c) c.plan = sanearPlan(c.plan);
  if ('perfil' in c) c.perfil = sanearPerfil(c.perfil);
  estado = { ...estado, ...c };
  oyentes.forEach(fn => fn(estado));
}
function avisarError(err) {
  console.error(err);
  oyentesError.forEach(fn => fn(err));
}
function seguro(promesa) { return Promise.resolve(promesa).catch(avisarError); }

export const nuevoId = () => crypto.randomUUID();

// Firestore no acepta undefined ni NaN.
function limpiar(obj) {
  if (Array.isArray(obj)) return obj.map(limpiar);
  if (!obj || typeof obj !== 'object') return typeof obj === 'number' && !Number.isFinite(obj) ? null : obj;
  const salida = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) salida[k] = limpiar(v);
  return salida;
}

// ---------- Fotos en el navegador (IndexedDB: localStorage no alcanza para imágenes) ----------
function baseFotos() {
  return new Promise((ok, mal) => {
    const req = indexedDB.open(BASE_FOTOS, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('fotos');
    req.onsuccess = () => ok(req.result);
    req.onerror = () => mal(req.error);
  });
}
async function operarFoto(modo, fn) {
  const db = await baseFotos();
  return new Promise((ok, mal) => {
    const tx = db.transaction('fotos', modo);
    const req = fn(tx.objectStore('fotos'));
    tx.oncomplete = () => ok(req?.result ?? null);
    tx.onerror = () => mal(tx.error);
  });
}

async function crearLocal() {
  let datos = null;
  try { datos = JSON.parse(localStorage.getItem(CLAVE_LOCAL)); } catch { datos = null; }
  if (!datos) {
    if (modoDemo) {
      const demo = datosDemo();
      datos = { plan: demo.plan, perfil: demo.perfil, sesiones: demo.sesiones };
      await Promise.all(Object.entries(demo.fotos).map(([id, f]) => operarFoto('readwrite', s => s.put(f, id))));
    } else {
      datos = { plan: PLAN_BASE, sesiones: [] };
    }
  }
  datos.plan = sanearPlan(datos.plan);
  datos.perfil = sanearPerfil(datos.perfil);
  datos.sesiones = sanearSesiones(datos.sesiones);

  function escribir() {
    try { localStorage.setItem(CLAVE_LOCAL, JSON.stringify(datos)); } catch (err) { avisarError(err); }
  }
  function publicar() {
    emitir({ listo: true, usuario: { email: null, local: true, demo: modoDemo }, plan: datos.plan, perfil: datos.perfil, sesiones: datos.sesiones });
  }
  function guardarVarias(lista) {
    for (const s of lista) {
      const i = datos.sesiones.findIndex(x => x.id === s.id);
      if (i >= 0) datos.sesiones[i] = s; else datos.sesiones.push(s);
    }
    escribir(); publicar();
  }
  escribir();
  publicar();
  return {
    guardarSesion: s => guardarVarias([s]),
    guardarVarias,
    borrarSesion(id) { datos.sesiones = datos.sesiones.filter(x => x.id !== id); escribir(); publicar(); },
    guardarPlan(plan) { datos.plan = plan; escribir(); publicar(); },
    guardarPerfil(perfil) { datos.perfil = perfil; escribir(); publicar(); },
    leerFoto: id => operarFoto('readonly', s => s.get(id)),
    guardarFoto: (id, f) => operarFoto('readwrite', s => s.put(f, id)),
    borrarFoto: id => operarFoto('readwrite', s => s.delete(id)),
    reiniciar() { localStorage.removeItem(CLAVE_LOCAL); indexedDB.deleteDatabase(BASE_FOTOS); },
  };
}

async function crearNube() {
  const [appMod, auth, fs] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
    import(`${SDK}/firebase-firestore.js`),
  ]);
  const app = appMod.initializeApp(firebaseConfig);
  const sesion = auth.getAuth(app);
  let db;
  try {
    db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  } catch { db = fs.getFirestore(app); }

  const uid = () => sesion.currentUser?.uid;
  const coleccion = col => fs.collection(db, 'usuarios', uid(), col);
  const docPlan = () => fs.doc(db, 'usuarios', uid(), 'ajustes', 'plan');
  const docPerfil = () => fs.doc(db, 'usuarios', uid(), 'ajustes', 'perfil');
  let cortes = [];

  auth.onAuthStateChanged(sesion, usuario => {
    cortes.forEach(cortar => cortar());
    cortes = [];
    if (!usuario) { emitir({ listo: true, usuario: null, sesiones: [] }); return; }
    emitir({ listo: true, usuario: { email: usuario.email, uid: usuario.uid } });
    cortes.push(fs.onSnapshot(coleccion('sesiones'),
      snap => emitir({ sesiones: snap.docs.map(d => ({ ...d.data(), id: d.id })) }), avisarError));
    cortes.push(fs.onSnapshot(docPlan(),
      snap => emitir({ plan: snap.exists() ? snap.data() : PLAN_BASE }), avisarError));
    cortes.push(fs.onSnapshot(docPerfil(), snap => emitir({ perfil: snap.data() || null }), avisarError));
  });

  return {
    entrar: (email, clave) => auth.signInWithEmailAndPassword(sesion, email, clave),
    registrarse: (email, clave) => auth.createUserWithEmailAndPassword(sesion, email, clave),
    recuperar: email => auth.sendPasswordResetEmail(sesion, email),
    salir: () => auth.signOut(sesion),
    guardarSesion({ id, ...resto }) { return fs.setDoc(fs.doc(coleccion('sesiones'), id), resto); },
    async guardarVarias(lista) {
      for (let i = 0; i < lista.length; i += 200) {
        const lote = fs.writeBatch(db);
        for (const { id, ...resto } of lista.slice(i, i + 200)) lote.set(fs.doc(coleccion('sesiones'), id), resto);
        await lote.commit();
      }
    },
    borrarSesion: id => fs.deleteDoc(fs.doc(coleccion('sesiones'), id)),
    guardarPlan: plan => fs.setDoc(docPlan(), plan),
    guardarPerfil: perfil => fs.setDoc(docPerfil(), perfil),
    async leerFoto(id) {
      const snap = await fs.getDoc(fs.doc(coleccion('fotos'), id));
      return snap.exists() ? snap.data().data : null;
    },
    guardarFoto: (id, data) => fs.setDoc(fs.doc(coleccion('fotos'), id), { data }),
    borrarFoto: id => fs.deleteDoc(fs.doc(coleccion('fotos'), id)),
  };
}

export async function iniciar() {
  try {
    backend = modoNube ? await crearNube() : await crearLocal();
  } catch (err) {
    avisarError(err);
    emitir({ listo: true, error: 'No se pudo conectar con la nube. Revisá tu conexión y volvé a abrir la app.' });
  }
}

export const entrar = (email, clave) => backend.entrar(email, clave);
export const registrarse = (email, clave) => backend.registrarse(email, clave);
export const recuperar = email => backend.recuperar(email);
export const salir = () => seguro(backend.salir());

export function guardarSesion(s) {
  const v = sanearSesion(s);
  if (v) seguro(backend.guardarSesion(limpiar(v)));
  return v;
}
export function borrarSesion(id) {
  seguro(backend.borrarSesion(id));
  seguro(backend.borrarFoto(id));
}
export function guardarPlan(p) { seguro(backend.guardarPlan(limpiar(sanearPlan(p)))); }
export function guardarPerfil(p) { seguro(backend.guardarPerfil(limpiar(sanearPerfil(p)))); }

// Caché de fotos ya leídas en esta visita.
const fotos = new Map();
export async function leerFoto(id) {
  if (fotos.has(id)) return fotos.get(id);
  const f = fotoSegura(await backend.leerFoto(id).catch(err => { avisarError(err); return null; }));
  if (f) fotos.set(id, f);
  return f;
}
export function guardarFoto(id, data) {
  const f = fotoSegura(data);
  if (!f) return Promise.reject(new Error('La foto quedó demasiado grande.'));
  fotos.set(id, f);
  return seguro(backend.guardarFoto(id, f));
}
export function borrarFoto(id) {
  fotos.delete(id);
  return seguro(backend.borrarFoto(id));
}

export function reiniciarLocal() {
  backend?.reiniciar?.();
  location.reload();
}

export async function exportar(conFotos) {
  const salida = { formato: 'forja', version: 1, exportado: new Date().toISOString(), plan: estado.plan, perfil: estado.perfil, sesiones: estado.sesiones };
  if (conFotos) {
    salida.fotos = {};
    for (const s of estado.sesiones.filter(x => x.crono?.foto)) {
      const f = await leerFoto(s.id);
      if (f) salida.fotos[s.id] = f;
    }
  }
  return salida;
}

// Combina por id: reimportar no duplica.
export async function importar(archivo) {
  if (!['forja', 'marca'].includes(archivo?.formato) || !Array.isArray(archivo.sesiones)) {
    throw new Error('El archivo no es un respaldo de Forja.');
  }
  const sesiones = sanearSesiones(archivo.sesiones).map(limpiar);
  if (sesiones.length) await seguro(backend.guardarVarias(sesiones));
  if (archivo.plan) guardarPlan(archivo.plan);
  if (archivo.perfil) guardarPerfil(archivo.perfil);
  let nFotos = 0;
  for (const [id, f] of Object.entries(archivo.fotos || {})) {
    if (sesiones.some(s => s.id === id) && fotoSegura(f)) { await guardarFoto(id, f); nFotos++; }
  }
  return { sesiones: sesiones.length, fotos: nFotos };
}
