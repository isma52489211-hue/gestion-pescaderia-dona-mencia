// Copia de seguridad: empaquetar los datos y comprobar una copia antes de restaurarla.

import { completarCierres } from './cierre.js';
import { esFecha } from './fechas.js';

export const APP = 'caja-dona-mencia';
export const VERSION_DATOS = 1;

export const datosVacios = () => ({ version: VERSION_DATOS, productos: [], dias: {}, ajustes: {} });

const esObjeto = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// Deja unos datos leídos (del aparato o de una copia) con todos sus apartados.
// «ajustes» dañado (null, una lista…) se deja vacío: así la sección «Más» no se rompe.
export function normalizarDatos(d) {
  const datos = { ...datosVacios(), ...d };
  if (!esObjeto(datos.ajustes)) datos.ajustes = {};
  return completarCierres(datos);
}

export function empaquetarCopia(datos, fecha = new Date()) {
  return { app: APP, fecha: fecha.toISOString(), datos };
}

// Cantidades y dinero: siempre enteros (milésimas y céntimos) o sin dato
const enteroONulo = (v) => v == null || Number.isInteger(v);

// Lo que está mal en un día de la copia, o null si está bien
function revisarDia(dia) {
  if (!esObjeto(dia)) return 'está vacío o dañado';
  for (const [id, l] of Object.entries(dia.genero ?? {})) {
    if (!esObjeto(l)) return `el género de «${id}» está dañado`;
    for (const c of ['inicio', 'sobra', 'pvp', 'coste']) if (!enteroONulo(l[c])) return `«${id}» tiene ${c} con decimales o mal escrito`;
    if (l.cambios != null && (!Array.isArray(l.cambios) || l.cambios.some((c) => !esObjeto(c) || !enteroONulo(c.quedaban) || !enteroONulo(c.pvp)))) {
      return `los cambios de precio de «${id}» están dañados`;
    }
  }
  if (dia.salidas != null && (!Array.isArray(dia.salidas) || dia.salidas.some((s) => !esObjeto(s) || !Number.isInteger(s.cantidad)))) {
    return 'las retiradas y mermas están dañadas';
  }
  if (dia.caja != null) {
    if (!esObjeto(dia.caja)) return 'la caja está dañada';
    for (const c of ['fondo', 'contado', 'tarjeta', 'bizum']) if (!enteroONulo(dia.caja[c])) return `la caja tiene ${c} con decimales o mal escrito`;
    const m = dia.caja.movimientos;
    if (m != null && (!Array.isArray(m) || m.some((x) => !esObjeto(x) || !Number.isInteger(x.importe)))) return 'los gastos de caja están dañados';
  }
  for (const [id, c] of Object.entries(dia.congelado ?? {})) {
    if (!esObjeto(c)) return `el congelado «${id}» está dañado`;
    for (const k of ['llega', 'queda', 'pvp', 'coste', 'habia', 'aperturaReal']) if (!enteroONulo(c[k])) return `el congelado «${id}» tiene ${k} con decimales o mal escrito`;
  }
  return null;
}

// Devuelve { datos } si la copia vale, o { error } explicando por qué no.
// Las copias antiguas (sin versión, sin ajustes, sin hora u orden en las salidas) se siguen aceptando.
export function revisarCopia(copia) {
  if (!copia || typeof copia !== 'object') return { error: 'El archivo no es una copia de esta app.' };
  if (copia.app !== APP) return { error: 'El archivo no es una copia de la app de Doña Mencía.' };
  const d = copia.datos;
  if (!d || !Array.isArray(d.productos) || !esObjeto(d.dias)) {
    return { error: 'La copia está incompleta o dañada.' };
  }
  if (d.version > VERSION_DATOS) return { error: 'La copia es de una versión más nueva de la app. Actualiza la app y vuelve a intentarlo.' };
  if (d.productos.some((p) => !p || typeof p.id !== 'string' || typeof p.nombre !== 'string')) {
    return { error: 'La copia tiene productos dañados.' };
  }
  for (const [fecha, dia] of Object.entries(d.dias)) {
    if (!esFecha(fecha)) return { error: `La copia tiene un día con la fecha mal escrita («${fecha}»). No se ha cambiado nada.` };
    const fallo = revisarDia(dia);
    if (fallo) return { error: `La copia está dañada: el día ${fecha} ${fallo}. No se ha cambiado nada.` };
  }
  return { datos: normalizarDatos(d), fecha: copia.fecha || null };
}

// Lo que se perdería al sustituir los datos actuales por los de una copia
//   perdidos          días que hay en el aparato y no en la copia
//   cerradosPerdidos  de ellos, los que tienen el cierre terminado
//   distintos         días que están en los dos, pero con datos distintos (se quedan los de la copia)
//   copiaMasAntigua   el último día de la copia es anterior al último día del aparato
export function diferenciasCopia(actual, copia) {
  const diasActual = actual?.dias || {};
  const diasCopia = copia?.dias || {};
  const perdidos = Object.keys(diasActual).filter((f) => !(f in diasCopia)).sort();
  const distintos = Object.keys(diasActual)
    .filter((f) => f in diasCopia && JSON.stringify(diasActual[f]) !== JSON.stringify(diasCopia[f]))
    .sort();
  const ultimo = (dias) => Object.keys(dias).sort().pop() || '';
  const productosPerdidos = (actual?.productos || []).filter((p) => !(copia?.productos || []).some((x) => x.id === p.id)).map((p) => p.nombre);
  return {
    perdidos,
    cerradosPerdidos: perdidos.filter((f) => diasActual[f]?.cerrado),
    distintos,
    productosPerdidos,
    copiaMasAntigua: ultimo(diasCopia) < ultimo(diasActual),
    hayPerdida: perdidos.length > 0 || distintos.length > 0 || productosPerdidos.length > 0,
  };
}
