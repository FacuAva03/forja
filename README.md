# Forja

Seguimiento del gym en forma de PWA (se instala en el celular y funciona sin conexión): cada sesión con sus
pesos y reps, o con la foto del plan del día y el tiempo en que lo hice, para ver cómo progreso.

- **Dos tipos de sesión:** *Hipertrofia* y *Rendimiento* (todo lo demás: fuerza, potencia, resistencia,
  cardio). Datos viejos con otros tipos se leen como Rendimiento.
- **Hoy:** el día del plan que toca según el día de la semana, el resto de los días y sesiones libres
  (Hipertrofia o Rendimiento). *Por tiempo* abre directo la foto del plan + el tiempo.
- **Plan:** la semana arriba y abajo solo el día elegido (arranca en el de hoy; tocando la semana se ve otro). Cada día con sus ejercicios (series × reps y margen: RIR 2 o al fallo) y
  una nota. *Editar* cambia nombre, día de la semana, tipo, nota y ejercicios (agregar, quitar, ordenar con ↑↓).
  Abajo, las series por músculo que pide el plan. *Empezar* abre la sesión de ese día.
- **Cargar una sesión:**
  - Primero aparece la lista del día con el avance de cada ejercicio (2/3, ✓).
  - Tocás uno y se abre solo ese, con el plan (series × reps), lo que hiciste la última vez y el aviso
    "toca subir el peso" cuando llegaste al máximo del rango en todas las series. *Siguiente* pasa al próximo.
  - Fecha, día, título y tipo quedan plegados en una línea, y lo mismo *Cómo fue* (energía, minutos y notas).
  - Los pesos arrancan con los de la última vez, así en el gym solo hay que escribir las reps. Cambiar un peso
    lo copia a las series de abajo que tenían el mismo.
- **Agarres en la misma serie** (ej.: jalón al pecho abierto → neutro → supino):
  - Se definen en el plan, o en *Agarres y opciones* del ejercicio, y la próxima vez se acuerdan solos.
  - Cada serie tiene una fila por agarre, con su peso y sus reps.
  - Cada agarre se guarda como su propio ejercicio, "Jalón al pecho · abierto", con `grupo: "Jalón al pecho"`.
    Así Progreso y Rangos siguen cada agarre por separado.
  - En las series por músculo, cada serie con todos sus agarres cuenta una vez.
  Lo que se va cargando se guarda como borrador: si se cierra la app, aparece *Sesión sin guardar → Seguir*.
- **Por tiempo:** foto del plan (del pizarrón o de la galería), nombre del entrenamiento, tiempo, o time cap +
  reps hechas si no se terminó. Con el mismo nombre, la app compara cada intento y marca el mejor.
- **Marcas de rendimiento:** 1 km, SkiErg, remo, trineos, burpees, farmer, estocadas, wall balls y simulación completa.
- **Récords:** al guardar avisa si hubo récord (más peso, más reps con el mismo peso, mejor tiempo).
- **Progreso → Resumen:** sesiones, racha y récords del mes; calendario de constancia de 16 semanas; series por
  músculo por semana (directas + indirectas a la mitad, con la referencia de 10 series; el mapa de ejercicios a
  músculos está en `js/musculos.js`); récords por mes; sesiones, minutos, series y energía por semana.
- **Progreso → Rangos:** cada ejercicio con peso recibe un rango (Hierro, Bronce, Plata, Oro, Platino, Diamante,
  Élite) según su mejor 1RM estimado de las últimas 12 semanas dividido el peso corporal. Un cuerpo de frente y de
  espalda pinta cada músculo con el mejor rango de los ejercicios que lo trabajan directo; tocar un músculo muestra
  la tarjeta de ese ejercicio (kg × reps, 1RM, × tu peso) y con qué peso, a esas reps, llegás al próximo rango.
  Al guardar una sesión avisa si subiste de rango. Los estándares son orientativos (`js/rangos.js`); el cuerpo y
  las insignias se dibujan en `js/cuerpo.js`.
- **Progreso → Ejercicios / Rendimiento:** listas con una mini-línea de tendencia (Rendimiento junta los
  entrenamientos por tiempo y las marcas); el detalle de cada ejercicio
  tiene peso máximo, 1RM estimado, reps y volumen por sesión, récords y el % de cambio.
- **Ajustes:** tu cuerpo (peso para los rangos, altura y % de grasa → IMC, masa magra y FFMI), respaldo para exportar e importar, y la cuenta.

Stack: HTML + CSS + JavaScript sin build ni librerías (gráficos en SVG propio). Firebase Spark (login con email
y Firestore) para sincronizar compu y celu, y GitHub Pages. Costo: $0.

## Correrlo en la compu

```bash
python -m http.server 8772 --bind 127.0.0.1
```

Abrir <http://localhost:8772>. Sin `config.js` completo la app va en **modo local** (los datos quedan solo en ese
navegador; las fotos, en IndexedDB). `?demo` abre 8 semanas de datos de ejemplo sin tocar nada.

## Sincronizar compu y celu (Firebase)

1. En [Firebase](https://console.firebase.google.com) crear un proyecto **forja** (sin Analytics).
2. **Authentication → Método de acceso → Correo/contraseña.**
3. **Firestore Database** en modo producción, región `southamerica-east1`.
4. **Configuración del proyecto → Tus apps → Web** y pegar el bloque `firebaseConfig` en `config.js`
   (no es secreto: lo protegen las reglas).
5. Pegar `firestore.rules` en **Firestore → Reglas**.
6. Abrir la app, **crear la cuenta** una vez, copiar el UID (Authentication → Usuarios), ponerlo en la línea
   comentada de `firestore.rules` y publicar las reglas de nuevo. Después, en Authentication → Configuración,
   desactivar la creación de cuentas y quitar el botón *Crear cuenta* de la app.

Datos en Firestore: `usuarios/{uid}/sesiones/{id}`, `usuarios/{uid}/ajustes/plan` y `usuarios/{uid}/fotos/{id}`.
Las fotos van aparte (comprimidas a menos de ~700 KB, porque Firebase Storage ya no es gratis) y se leen solo
cuando se abren, así el historial no descarga todas las imágenes.

## Publicar (GitHub Pages)

El workflow `.github/workflows/publicar.yml` revisa la sintaxis y publica en cada push a `main`. Cuando cambien
archivos, subir la versión de la caché en `sw.js` (`forja-v1` → `forja-v2`).
