// Dónde se guardan los datos. De momento, en este aparato.
// El resto de la app solo usa «estado» y «guardar()»: si más adelante los datos
// pasan a la nube, solo hay que cambiar este archivo.

import { datosVacios, empaquetarCopia, revisarCopia, normalizarDatos } from '../nucleo/copia.js';

const CLAVE = 'cdm.datos.v1';
// Copias de seguridad automáticas antes de restaurar: «cdm.datos.v1.anterior.<fecha y hora>».
// Se guardan varias (no una sola que se sobrescribe), las más recientes.
const ANTERIOR = `${CLAVE}.anterior`;
export const MAXIMO_ANTERIORES = 5;
const DESHECHO = `${CLAVE}.deshecho`;
const clavesCon = (prefijo) => {
  const claves = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith(`${prefijo}.`)) claves.push(k);
  }
  return claves.sort();
};

function cargar() {
  const texto = localStorage.getItem(CLAVE);
  if (!texto) return datosVacios();
  try {
    return normalizarDatos(JSON.parse(texto));
  } catch {
    // Datos ilegibles: se apartan sin borrarlos, para poder recuperarlos a mano
    localStorage.setItem(`${CLAVE}.ilegible.${Date.now()}`, texto);
    return datosVacios();
  }
}

export const estado = cargar();

// Si otra ventana (otra pestaña, o la app instalada y el navegador) guarda datos, esta ventana tiene
// datos viejos en memoria: guardar ahora borraría lo que apuntó la otra. Se deja de guardar hasta recargar.
let cambiadoFuera = false;
globalThis.addEventListener?.('storage', (e) => {
  if (e.key === CLAVE || e.key === null) cambiadoFuera = true;
});
export const cambiadoEnOtraVentana = () => cambiadoFuera;

// Guarda todo. Devuelve false si el aparato no ha podido guardar (sin espacio, modo privado,
// o los datos se han cambiado en otra ventana: ver cambiadoEnOtraVentana).
export function guardar() {
  if (cambiadoFuera) return false;
  try {
    localStorage.setItem(CLAVE, JSON.stringify(estado));
    return true;
  } catch {
    return false;
  }
}

// Pide al navegador que no borre los datos por su cuenta para liberar espacio
export function protegerDatos() {
  navigator.storage?.persist?.().catch(() => {});
}

export function descargarCopia() {
  // Con los datos cambiados en otra ventana, la copia saldría sin ellos: no se descarga
  if (cambiadoFuera) return false;
  const ahora = new Date();
  const blob = new Blob([JSON.stringify(empaquetarCopia(estado, ahora), null, 2)], { type: 'application/json' });
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(blob);
  enlace.download = `caja-dona-mencia-${ahora.toISOString().slice(0, 10)}.json`;
  enlace.click();
  URL.revokeObjectURL(enlace.href);
  estado.ajustes.ultimaCopia = ahora.toISOString();
  return guardar();
}

// Lee un archivo de copia. Devuelve { datos, fecha } o { error }, sin cambiar nada todavía.
export async function leerCopia(archivo) {
  try {
    return revisarCopia(JSON.parse(await archivo.text()));
  } catch {
    return { error: 'El archivo no se puede leer. Comprueba que es una copia descargada desde esta app.' };
  }
}

// Las claves de las copias de seguridad automáticas, de la más antigua a la más reciente.
// La de versiones anteriores de la app («…anterior», sin fecha) va la primera.
function clavesAnteriores() {
  const claves = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k === ANTERIOR || k?.startsWith(`${ANTERIOR}.`)) claves.push(k);
  }
  return claves.sort();
}

// Las copias de seguridad automáticas, de la más reciente a la más antigua: [{ clave, cuando, dias }]
export function copiasAnteriores() {
  return clavesAnteriores().reverse().map((clave) => {
    let dias = [];
    try { dias = Object.keys(JSON.parse(localStorage.getItem(clave)).dias || {}).sort(); } catch { /* dañada */ }
    return { clave, cuando: clave.slice(ANTERIOR.length + 1) || null, dias };
  });
}

// Clave nueva con la fecha y la hora, que no pise ninguna copia que ya exista
function claveNueva(prefijo = ANTERIOR) {
  const base = `${prefijo}.${new Date().toISOString()}`;
  let n = 0;
  while (localStorage.getItem(`${base}.${String(n).padStart(3, '0')}`) != null) n++;
  return `${base}.${String(n).padStart(3, '0')}`;
}

// Sustituye los datos actuales por los de una copia ya revisada (revisarCopia).
// Pasos, y qué pasa si falla cada uno:
//   1. Lo que hay se guarda en una copia de seguridad nueva. Si falla: no se ha cambiado nada.
//   2. Los datos de la copia se escriben de una sola vez (una sola clave: el aparato la escribe
//      entera o no la escribe). Si falla: lo guardado sigue siendo lo de antes, completo, y en
//      pantalla se deja también lo de antes.
//   3. Solo si todo ha ido bien, se quitan las copias de seguridad más antiguas (se guardan 5).
//      Nunca se borra una copia para hacer hueco antes de saber que la restauración ha salido.
// Devuelve { ok: true } o { ok: false, error, sinCambios: true } (los datos no se han cambiado).
export function restaurarCopia(datos) {
  if (cambiadoFuera) return { ok: false, error: 'otra-ventana', sinCambios: true };
  let texto;
  try {
    texto = JSON.stringify(datos);
  } catch {
    return { ok: false, error: 'copia-mala', sinCambios: true };
  }
  const claves = clavesAnteriores();
  const nueva = claveNueva();
  try {
    localStorage.setItem(nueva, JSON.stringify(estado));
  } catch {
    return { ok: false, error: 'sin-copia', sinCambios: true };
  }
  try {
    localStorage.setItem(CLAVE, texto);
  } catch {
    // Lo guardado no ha cambiado. La copia de seguridad recién hecha es igual a lo de ahora: sobra.
    try { localStorage.removeItem(nueva); } catch { /* si no se puede quitar, es una copia más de lo mismo */ }
    return { ok: false, error: 'sin-guardar', sinCambios: true };
  }
  for (const k of Object.keys(estado)) delete estado[k];
  Object.assign(estado, JSON.parse(texto));
  // Solo las más recientes: se quitan las más antiguas (la nueva ya cuenta)
  for (const k of claves.slice(0, Math.max(0, claves.length + 1 - MAXIMO_ANTERIORES))) {
    try { localStorage.removeItem(k); } catch { /* se queda: mejor una copia de más */ }
  }
  return { ok: true };
}

// Vuelve a los datos de antes de la última restauración (si se repite, un paso más atrás).
// Lo de ahora (con lo que se haya apuntado después de restaurar) se guarda antes aparte,
// en «cdm.datos.v1.deshecho.<fecha y hora>» (las 5 últimas), para que nunca se pierda.
// Si esa copia no se puede guardar, no se deshace nada.
export function deshacerRestauracion() {
  if (cambiadoFuera) return { ok: false, error: 'otra-ventana' };
  const clave = clavesAnteriores().pop();
  if (!clave) return { ok: false, error: 'sin-copia' };
  let datos;
  try {
    datos = normalizarDatos(JSON.parse(localStorage.getItem(clave)));
  } catch {
    return { ok: false, error: 'danada' };
  }
  const nueva = claveNueva(DESHECHO);
  try {
    localStorage.setItem(nueva, JSON.stringify(estado));
  } catch {
    return { ok: false, error: 'sin-copia' };
  }
  const antes = JSON.parse(JSON.stringify(estado));
  for (const k of Object.keys(estado)) delete estado[k];
  Object.assign(estado, datos);
  if (!guardar()) {
    // No se ha podido guardar: se deja todo como estaba
    for (const k of Object.keys(estado)) delete estado[k];
    Object.assign(estado, antes);
    localStorage.removeItem(nueva);
    return { ok: false, error: 'sin-guardar' };
  }
  localStorage.removeItem(clave);
  const deshechos = clavesCon(DESHECHO);
  for (const k of deshechos.slice(0, Math.max(0, deshechos.length - MAXIMO_ANTERIORES))) localStorage.removeItem(k);
  return { ok: true };
}

// Las copias guardadas al deshacer, de la más reciente a la más antigua: [{ clave, dias }]
export const copiasDeshechas = () => clavesCon(DESHECHO).reverse().map((clave) => {
  let dias = [];
  try { dias = Object.keys(JSON.parse(localStorage.getItem(clave)).dias || {}).sort(); } catch { /* dañada */ }
  return { clave, dias };
});

// La copia que usaría «deshacer» (la más reciente), ya revisada, o null
export function datosParaDeshacer() {
  const clave = clavesAnteriores().pop();
  if (!clave) return null;
  try { return normalizarDatos(JSON.parse(localStorage.getItem(clave))); } catch { return null; }
}
