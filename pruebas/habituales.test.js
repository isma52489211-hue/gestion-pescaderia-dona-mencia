import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HABITUALES, buscarHabitual } from '../js/nucleo/habituales.js';
import { crearProducto, normalizar } from '../js/nucleo/productos.js';

const elegir = (n) => HABITUALES.find(p => p.nombre === n);
test('29 plantillas distintas: tres boquerones de mostrador y dos fichas de bacalao', () => {
  assert.equal(HABITUALES.length, 29);
  assert.equal(new Set(HABITUALES.map(p => normalizar(p.nombre))).size, 29);
  assert.equal(HABITUALES.filter(p => p.nombre.startsWith('Boquerón')).length, 3);
  assert.ok(elegir('Lomos de bacalao') && elegir('Filete de bacalao gordo'));
  for (const p of HABITUALES) {
    assert.equal(p.unidad, 'kg');
    assert.equal(crearProducto(p).pvp, null);
    assert.equal(crearProducto(p).coste, null);
  }
});
test('reutiliza una ficha equivalente, con su identidad y precio intactos', () => {
  const existente = { id: 'mio', nombre: 'Parrochas', tipo: 'fresco', unidad: 'kg', pvp: 450 };
  assert.equal(buscarHabitual(elegir('Sardina chica (parrocha)'), [existente]).producto, existente);
  const nueva = crearProducto(elegir('Boquerón chico'));
  assert.equal(buscarHabitual(elegir('Boquerón chico'), [nueva]).producto, nueva);
  assert.equal(buscarHabitual(elegir('Boquerón mediano'), [nueva]).producto, undefined);
});
test('no duplica ni modifica fichas archivadas, incompatibles o ambiguas', () => {
  const plantilla = elegir('Boquerón gordo');
  const p = { id: 'mio', nombre: 'Bocarte', tipo: 'fresco', unidad: 'kg' };
  assert.ok(buscarHabitual(plantilla, [{...p, archivado: true}]).error);
  assert.ok(buscarHabitual(plantilla, [{...p, tipo: 'congelado'}]).error);
  assert.ok(buscarHabitual(plantilla, [p, {...p, id: 'otro', nombre: 'Boquerón grande'}]).error);
});
