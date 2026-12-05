// Copias de seguridad al restaurar (js/datos/almacen.js), con un almacenamiento de mentira.
// Antes de la corrección, restaurar dos veces seguidas perdía los datos de la primera vez.
// Datos ficticios.

import test from 'node:test';
import assert from 'node:assert/strict';

class AlmacenFalso {
  constructor() { this.m = new Map(); this.lleno = false; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { if (this.lleno) throw new Error('QuotaExceededError'); this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
  key(i) { return [...this.m.keys()][i] ?? null; }
  get length() { return this.m.size; }
}

const CLAVE = 'cdm.datos.v1';
const conDias = (...fechas) => ({ version: 1, productos: [], ajustes: {}, dias: Object.fromEntries(fechas.map((f) => [f, { genero: { x: { inicio: 1000 } }, caja: {} }])) });

async function cargarAlmacen(inicial) {
  globalThis.localStorage = new AlmacenFalso();
  if (inicial) globalThis.localStorage.setItem(CLAVE, JSON.stringify(inicial));
  return import(`../js/datos/almacen.js?prueba=${Math.random()}`);
}

test('restaurar dos veces no pierde lo que había antes de la primera', async () => {
  const a = await cargarAlmacen(conDias('2026-12-04', '2026-12-05', '2026-12-06'));
  assert.equal(a.restaurarCopia(conDias('2026-12-04', '2026-12-05')).ok, true);
  assert.equal(a.restaurarCopia(conDias('2026-12-04', '2026-12-05')).ok, true);
  const copias = a.copiasAnteriores();
  assert.equal(copias.length, 2);
  // La más antigua sigue teniendo el día 6
  assert.ok(copias.some((c) => c.dias.includes('2026-12-06')));
});

test('deshacer la restauración vuelve a los datos de antes, paso a paso', async () => {
  const a = await cargarAlmacen(conDias('2026-12-04', '2026-12-05', '2026-12-06'));
  a.restaurarCopia(conDias('2026-12-04'));
  a.restaurarCopia(conDias('2026-12-01'));
  assert.equal(a.deshacerRestauracion().ok, true);
  assert.deepEqual(Object.keys(a.estado.dias), ['2026-12-04']);
  assert.equal(a.deshacerRestauracion().ok, true);
  assert.deepEqual(Object.keys(a.estado.dias).sort(), ['2026-12-04', '2026-12-05', '2026-12-06']);
  assert.equal(a.deshacerRestauracion().ok, false);
  assert.equal(a.copiasDeshechas().length, 2);
});

test('si no se puede guardar la copia de seguridad, no se restaura', async () => {
  const a = await cargarAlmacen(conDias('2026-12-06'));
  globalThis.localStorage.lleno = true;
  const r = a.restaurarCopia(conDias('2026-12-01'));
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(a.estado.dias), ['2026-12-06']);
});

test('se guardan como mucho 5 copias de seguridad', async () => {
  const a = await cargarAlmacen(conDias('2026-12-06'));
  for (let i = 1; i <= 7; i++) a.restaurarCopia(conDias(`2026-11-0${i}`));
  assert.equal(a.copiasAnteriores().length, 5);
});

test('datos guardados con ajustes: null se cargan sin romper', async () => {
  const a = await cargarAlmacen({ ...conDias('2026-12-06'), ajustes: null });
  assert.deepEqual(a.estado.ajustes, {});
});

test('deshacer la restauración guarda antes lo de ahora: lo apuntado después no se pierde', async () => {
  const a = await cargarAlmacen(conDias('2026-12-01', '2026-12-02'));
  a.restaurarCopia(conDias('2026-12-01'));
  a.estado.dias['2026-12-03'] = { genero: {}, caja: { contado: 12345 } };
  assert.equal(a.guardar(), true);
  assert.equal(a.deshacerRestauracion().ok, true);
  assert.deepEqual(Object.keys(a.estado.dias).sort(), ['2026-12-01', '2026-12-02']);
  // Lo de antes de deshacer queda guardado aparte, con el día 03 y su importe
  const guardada = a.copiasDeshechas()[0];
  assert.deepEqual(guardada.dias, ['2026-12-01', '2026-12-03']);
  assert.equal(JSON.parse(globalThis.localStorage.getItem(guardada.clave)).dias['2026-12-03'].caja.contado, 12345);
});

test('si no se puede guardar lo de ahora, no se deshace', async () => {
  const a = await cargarAlmacen(conDias('2026-12-01'));
  a.restaurarCopia(conDias('2026-12-05'));
  globalThis.localStorage.lleno = true;
  assert.equal(a.deshacerRestauracion().ok, false);
  assert.deepEqual(Object.keys(a.estado.dias), ['2026-12-05']);
});

test('con los datos cambiados en otra ventana no se guarda ni se descarga una copia vieja', async () => {
  const a = await cargarAlmacen(conDias('2026-12-01'));
  let escuchar;
  globalThis.addEventListener = (tipo, f) => { if (tipo === 'storage') escuchar = f; };
  const b = await import(`../js/datos/almacen.js?prueba=${Math.random()}`);
  escuchar({ key: 'cdm.datos.v1' });
  assert.equal(b.cambiadoEnOtraVentana(), true);
  assert.equal(b.guardar(), false);
  assert.equal(b.descargarCopia(), false); // sin llegar a crear el archivo (no hay document en la prueba)
  delete globalThis.addEventListener;
  assert.equal(a.cambiadoEnOtraVentana(), false);
});
