// Gráficos SVG sin librerías: una línea (evolución de un ejercicio o de un tiempo) y barras (semanas).
// Una sola serie por gráfico, así que no llevan leyenda: el título dice qué se mide.
// Al tocar o pasar el dedo por el gráfico aparece el valor de la fecha más cercana.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ANCHO = 340, ALTO = 170;
const M = { izq: 40, der: 14, arr: 24, aba: 24 };
const registro = new Map();
let siguiente = 0;

function escala(min, max) {
  if (min === max) { min -= 1; max += 1; }
  const paso0 = (max - min) / 3;
  const pot = 10 ** Math.floor(Math.log10(paso0));
  const paso = [1, 2, 2.5, 5, 10].map(k => k * pot).find(p => p >= paso0) || paso0;
  const desde = Math.floor(min / paso) * paso;
  const hasta = Math.ceil(max / paso) * paso;
  const marcas = [];
  for (let v = desde; v <= hasta + paso / 2; v += paso) marcas.push(Math.round(v * 1000) / 1000);
  return { desde, hasta, marcas };
}

// puntos: [{ x: 'etiqueta corta', y: número, info: 'texto del globo' }]
export function linea(puntos, { formato = v => String(v), menosEsMejor = false } = {}) {
  if (!puntos.length) return '<p class="vacio">Todavía no hay datos.</p>';
  const id = `g${++siguiente}`;
  const ys = puntos.map(p => p.y);
  const { desde, hasta, marcas } = escala(Math.min(...ys), Math.max(...ys));
  const w = ANCHO - M.izq - M.der, h = ALTO - M.arr - M.aba;
  const px = i => M.izq + (puntos.length === 1 ? w / 2 : (i / (puntos.length - 1)) * w);
  const py = v => M.arr + h - ((v - desde) / (hasta - desde)) * h;
  const camino = puntos.map((p, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(p.y).toFixed(1)}`).join('');
  const mejor = menosEsMejor ? Math.min(...ys) : Math.max(...ys);
  const iMejor = ys.lastIndexOf(mejor);
  const ultimo = puntos.length - 1;
  registro.set(id, { puntos: puntos.map((p, i) => ({ ...p, cx: px(i), cy: py(p.y) })), formato });
  // Un número directo solo en el último punto; el mejor va marcado con un anillo.
  const etiquetaUlt = `<text class="g-dato" x="${Math.min(px(ultimo), ANCHO - M.der)}" y="${py(puntos[ultimo].y) - 10}" text-anchor="${puntos.length > 1 ? 'end' : 'middle'}">${esc(formato(puntos[ultimo].y))}</text>`;
  return `<div class="grafico" data-g="${id}">
    <svg viewBox="0 0 ${ANCHO} ${ALTO}" role="img" aria-label="Evolución: ${puntos.length} registros, último ${esc(formato(puntos[ultimo].y))}">
      ${marcas.map(v => `<line class="g-grilla" x1="${M.izq}" x2="${ANCHO - M.der}" y1="${py(v)}" y2="${py(v)}"/><text class="g-eje" x="${M.izq - 6}" y="${py(v) + 3.5}" text-anchor="end">${esc(formato(v))}</text>`).join('')}
      <text class="g-eje" x="${px(0)}" y="${ALTO - 6}" text-anchor="${puntos.length > 1 ? 'start' : 'middle'}">${esc(puntos[0].x)}</text>
      ${puntos.length > 1 ? `<text class="g-eje" x="${px(ultimo)}" y="${ALTO - 6}" text-anchor="end">${esc(puntos[ultimo].x)}</text>` : ''}
      <path class="g-linea" d="${camino}"/>
      ${puntos.map((p, i) => `<circle class="g-punto${i === iMejor ? ' mejor' : ''}" cx="${px(i)}" cy="${py(p.y)}" r="${i === iMejor ? 5 : 4}"/>`).join('')}
      ${etiquetaUlt}
      <line class="g-guia" x1="0" x2="0" y1="${M.arr}" y2="${M.arr + h}" hidden/>
    </svg>
    <div class="g-globo" hidden></div>
  </div>`;
}

// barras: [{ x: 'etiqueta', y: número, info }]
export function barras(datos, { formato = v => String(v) } = {}) {
  if (!datos.length) return '<p class="vacio">Todavía no hay datos.</p>';
  const id = `g${++siguiente}`;
  const max = Math.max(1, ...datos.map(d => d.y));
  const { hasta, marcas } = escala(0, max);
  const w = ANCHO - M.izq - M.der, h = ALTO - M.arr - M.aba;
  const banda = w / datos.length;
  const ancho = Math.max(4, banda - 2);
  const py = v => M.arr + h - (v / hasta) * h;
  registro.set(id, { puntos: datos.map((d, i) => ({ ...d, cx: M.izq + banda * i + banda / 2, cy: py(d.y) })), formato, barras: true });
  const barra = (d, i) => {
    if (d.y <= 0) return '';
    const x = M.izq + banda * i + 1, y = py(d.y), alto = M.arr + h - y, r = Math.min(4, ancho / 2, alto);
    // Esquinas redondeadas solo arriba; la base queda recta sobre el eje.
    return `<path class="g-barra${i === datos.length - 1 ? ' actual' : ''}" d="M${x},${M.arr + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + ancho - r}Q${x + ancho},${y} ${x + ancho},${y + r}V${M.arr + h}Z"/>`;
  };
  return `<div class="grafico" data-g="${id}">
    <svg viewBox="0 0 ${ANCHO} ${ALTO}" role="img" aria-label="Barras por semana">
      ${marcas.map(v => `<line class="g-grilla" x1="${M.izq}" x2="${ANCHO - M.der}" y1="${py(v)}" y2="${py(v)}"/><text class="g-eje" x="${M.izq - 6}" y="${py(v) + 3.5}" text-anchor="end">${esc(formato(v))}</text>`).join('')}
      ${datos.map(barra).join('')}
      <text class="g-eje" x="${M.izq}" y="${ALTO - 6}">${esc(datos[0].x)}</text>
      <text class="g-eje" x="${ANCHO - M.der}" y="${ALTO - 6}" text-anchor="end">${esc(datos.at(-1).x)}</text>
      <line class="g-guia" x1="0" x2="0" y1="${M.arr}" y2="${M.arr + h}" hidden/>
    </svg>
    <div class="g-globo" hidden></div>
  </div>`;
}

// Se llama antes de dibujar una pantalla nueva: los gráficos viejos ya no están.
export function reiniciar() { registro.clear(); }

// Engancha el globo a los gráficos que haya dentro de raiz.
export function activar(raiz) {
  for (const el of raiz.querySelectorAll('.grafico[data-g]')) {
    const datos = registro.get(el.dataset.g);
    if (!datos) continue;
    const svg = el.querySelector('svg');
    const guia = el.querySelector('.g-guia');
    const globo = el.querySelector('.g-globo');
    const mostrar = ev => {
      const caja = svg.getBoundingClientRect();
      const x = ((ev.clientX - caja.left) / caja.width) * ANCHO;
      let cerca = datos.puntos[0];
      for (const p of datos.puntos) if (Math.abs(p.cx - x) < Math.abs(cerca.cx - x)) cerca = p;
      guia.setAttribute('x1', cerca.cx); guia.setAttribute('x2', cerca.cx);
      guia.hidden = false;
      globo.innerHTML = `<b>${esc(datos.formato(cerca.y))}</b><span>${esc(cerca.info || cerca.x)}</span>`;
      globo.hidden = false;
      // El globo no se sale del gráfico por los costados.
      const izq = (cerca.cx / ANCHO) * caja.width;
      const medio = globo.offsetWidth / 2;
      globo.style.left = `${Math.min(Math.max(izq, medio), caja.width - medio)}px`;
      globo.style.top = `${(cerca.cy / ALTO) * caja.height}px`;
    };
    const ocultar = () => { guia.hidden = true; globo.hidden = true; };
    el.addEventListener('pointermove', mostrar);
    el.addEventListener('pointerdown', mostrar);
    el.addEventListener('pointerleave', ocultar);
  }
}

// Línea mínima para las listas: sin ejes, solo la forma de la evolución y el último punto.
export function sparkline(valores, { menosEsMejor = false } = {}) {
  if (valores.length < 2) return '<svg class="spark" viewBox="0 0 64 24" aria-hidden="true"></svg>';
  const v = valores.slice(-12);
  const min = Math.min(...v), max = Math.max(...v);
  const y = x => (max === min ? 12 : 3 + (1 - (x - min) / (max - min)) * 18);
  const px = i => 2 + (i / (v.length - 1)) * 58;
  const d = v.map((x, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${y(x).toFixed(1)}`).join('');
  const mejora = menosEsMejor ? v.at(-1) <= v[0] : v.at(-1) >= v[0];
  return `<svg class="spark${mejora ? '' : ' baja'}" viewBox="0 0 64 24" aria-hidden="true"><path d="${d}"/><circle cx="${px(v.length - 1)}" cy="${y(v.at(-1))}" r="2.5"/></svg>`;
}

// Barras horizontales apiladas en dos tonos del mismo color (parte firme + parte tenue),
// con una línea de referencia. filas: [{ nombre, a, b }]; a = parte firme, b = parte tenue.
export function barrasH(filas, { referencia = null, formato = v => String(v), max = null } = {}) {
  const tope = max ?? Math.max(referencia ?? 0, ...filas.map(f => f.a + f.b), 1);
  const pct = v => `${(v / tope) * 100}%`;
  return `<div class="barras-h">
    ${filas.map(f => `<div class="bh-fila">
      <span class="bh-nombre">${esc(f.nombre)}</span>
      <div class="bh-pista">
        ${f.a > 0 ? `<i class="bh-a" style="width:${pct(f.a)}"></i>` : ''}${f.b > 0 ? `<i class="bh-b" style="width:${pct(f.b)}"></i>` : ''}
        ${referencia ? `<b class="bh-ref" style="left:${pct(referencia)}"></b>` : ''}
      </div>
      <span class="bh-valor">${esc(formato(f.a + f.b))}</span>
    </div>`).join('')}
  </div>`;
}

// Calendario de constancia: una columna por semana (lunes arriba) y un cuadradito por día,
// más intenso cuantas más sesiones hubo. porDia: Map fecha → cantidad.
export function calendario(porDia, { semanas = 16, hoy, lunesDe, sumar, mesCorto }) {
  const inicio = sumar(lunesDe(hoy), -7 * (semanas - 1));
  const columnas = [];
  let mesAnterior = '';
  for (let s = 0; s < semanas; s++) {
    const lun = sumar(inicio, 7 * s);
    const mes = mesCorto(lun);
    columnas.push(`<div class="cal-col">
      <small class="cal-mes">${mes !== mesAnterior ? esc(mes) : ''}</small>
      ${Array.from({ length: 7 }, (_, d) => {
        const f = sumar(lun, d);
        if (f > hoy) return '<span class="cal-dia futuro"></span>';
        const n = porDia.get(f) || 0;
        return `<button class="cal-dia n${Math.min(n, 2)}${f === hoy ? ' hoy' : ''}" data-acc="cal" data-f="${f}" aria-label="${f}: ${n} sesiones"></button>`;
      }).join('')}
    </div>`);
    mesAnterior = mes;
  }
  return `<div class="calendario">
    <div class="cal-letras"><small></small>${['L', '', 'M', '', 'V', '', 'D'].map(l => `<small>${l}</small>`).join('')}</div>
    ${columnas.join('')}
  </div>
  <div class="cal-ley"><span>Menos</span><i class="cal-dia n0"></i><i class="cal-dia n1"></i><i class="cal-dia n2"></i><span>Más</span></div>`;
}
