// Caja Doña Mencía — Pescaderías Adolfo
// Arranque de la app, navegación entre secciones.

import { $ } from './ui.js';
import { protegerDatos } from './datos/almacen.js';
import { pintarMas, prepararMas, abrirPaginaMas } from './vistas/mas.js';
import { pintarDia, prepararDia, irAlDia } from './vistas/dia.js';
import { pintarCongelado, prepararCongelado } from './vistas/congelado.js';
import { pintarResumen, prepararResumen } from './vistas/resumen.js';

export const VERSION = '0.9.9';

// ---------- Navegación ----------

const VISTAS = ['dia', 'congelado', 'resumen', 'mas'];

function mostrarVista(nombre) {
  document.querySelectorAll('.nav-btn').forEach((b) => {
    if (b.dataset.vista === nombre) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  for (const v of VISTAS) $('vista-' + v).hidden = v !== nombre;
  if (nombre === 'dia') pintarDia();
  if (nombre === 'mas') pintarMas(VERSION);
  if (nombre === 'congelado') pintarCongelado();
  if (nombre === 'resumen') pintarResumen();
  window.scrollTo(0, 0);
}

document.querySelectorAll('.nav-btn').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.vista === 'mas') abrirPaginaMas('menu'); // el botón de abajo siempre lleva al menú, no a una subpágina
  mostrarVista(b.dataset.vista);
}));

// Accesos cruzados desde Resumen, Congelado y Cierre.
document.addEventListener('click', (e) => {
  const boton = e.target.closest('[data-ir]');
  const destino = boton?.dataset.ir;
  if (destino === 'cierre' || destino === 'cuadre') {
    irAlDia(boton.dataset.fecha, destino === 'cierre' ? 2 : 3);
    mostrarVista('dia');
  } else if (destino === 'congelado') {
    mostrarVista('congelado');
  } else if (destino === 'productos') {
    abrirPaginaMas('productos');
    mostrarVista('mas');
  }
});

// ---------- Arranque ----------

prepararMas();
prepararDia();
prepararCongelado();
prepararResumen();
protegerDatos();
mostrarVista('dia');

// Instalable en el móvil y usable sin conexión
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
