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

// ---------- Restauración que falla a mitad ----------

const recargar = () => import(`../js/datos/almacen.js?prueba=${Math.random()}`); // como volver a abrir la app

function cajaFicticia() {
  return {
    version: 1, ajustes: { ultimaCopia: '2026-12-04T20:00:00.000Z' },
    productos: [{ id: 'boq', nombre: 'Boquerón', tipo: 'fresco', unidad: 'kg', pvp: 800, coste: 400, mermaPct: 0 }],
    dias: {
      '2026-12-04': { genero: { boq: { inicio: 5000, pvp: 800, coste: 400, sobra: 1000, mermaPct: 0 } }, caja: { fondo: 0, contado: 3200, tarjeta: 0, bizum: 0 },
        cerrado: { hora: '13:40', regla: 2, stockFijo: true, firma: { teorico: 3200, cobrado: 3200, diferencia: 0, estado: 'cuadra', ganancia: 1600 } } },
      '2026-12-05': { genero: { boq: { inicio: 3000, pvp: 800, coste: 400 } }, caja: { fondo: 15000 } },
    },
  };
}
const copiaDistinta = () => ({ version: 1, ajustes: {}, productos: [{ id: 'mer', nombre: 'Merluza', tipo: 'fresco', unidad: 'kg', pvp: 1000, coste: 600, mermaPct: 0 }], dias: { '2026-11-20': { genero: { mer: { inicio: 2000 } }, caja: {} } } });

test('restauración que falla al escribir los datos: al volver a abrir, todo sigue como antes (y no se borran copias)', async () => {
  const a = await cargarAlmacen(cajaFicticia());
  for (let i = 1; i <= 5; i++) globalThis.localStorage.setItem(`cdm.datos.v1.anterior.2026-11-0${i}T10:00:00.000Z.000`, JSON.stringify(conDias(`2026-11-0${i}`)));
  const antes = JSON.stringify(cajaFicticia());
  const copiasAntes = a.copiasAnteriores().map((c) => c.clave);
  // El aparato deja guardar la copia de seguridad, pero falla al escribir los datos nuevos
  const ls = globalThis.localStorage;
  const setItem = ls.setItem.bind(ls);
  ls.setItem = (k, v) => { if (k === 'cdm.datos.v1') throw new Error('QuotaExceededError'); return setItem(k, v); };
  const r = a.restaurarCopia(copiaDistinta());
  assert.deepEqual(r, { ok: false, error: 'sin-guardar', sinCambios: true });
  ls.setItem = setItem;
  // En memoria: lo de antes
  assert.deepEqual(Object.keys(a.estado.dias).sort(), ['2026-12-04', '2026-12-05']);
  // Al volver a abrir: lo de antes, completo (catálogo, días, ajustes y cierre firmado)
  const b = await recargar();
  assert.deepEqual(b.estado.productos.map((p) => p.id), ['boq']);
  assert.deepEqual(Object.keys(b.estado.dias).sort(), ['2026-12-04', '2026-12-05']);
  assert.deepEqual(b.estado.dias['2026-12-04'].cerrado, JSON.parse(antes).dias['2026-12-04'].cerrado);
  assert.equal(b.estado.ajustes.ultimaCopia, '2026-12-04T20:00:00.000Z');
  // Las copias de seguridad de antes siguen todas
  const copiasDespues = b.copiasAnteriores().map((c) => c.clave);
  for (const c of copiasAntes) assert.ok(copiasDespues.includes(c), `se ha borrado ${c}`);
});

test('restauración sin espacio para la copia de seguridad: se cancela sin cambiar nada', async () => {
  const a = await cargarAlmacen(cajaFicticia());
  globalThis.localStorage.lleno = true;
  const r = a.restaurarCopia(copiaDistinta());
  assert.deepEqual(r, { ok: false, error: 'sin-copia', sinCambios: true });
  globalThis.localStorage.lleno = false;
  const b = await recargar();
  assert.deepEqual(Object.keys(b.estado.dias).sort(), ['2026-12-04', '2026-12-05']);
  assert.equal(b.copiasAnteriores().length, 0);
});

test('restauración válida: al volver a abrir está la copia nueva completa; deshacer recupera lo de antes y lo apuntado después', async () => {
  const a = await cargarAlmacen(cajaFicticia());
  assert.deepEqual(a.restaurarCopia(copiaDistinta()), { ok: true });
  let b = await recargar();
  assert.deepEqual(b.estado.productos.map((p) => p.id), ['mer']);
  assert.deepEqual(Object.keys(b.estado.dias), ['2026-11-20']);
  b.estado.dias['2026-11-21'] = { genero: {}, caja: { contado: 999 } };
  assert.equal(b.guardar(), true);
  assert.equal(b.deshacerRestauracion().ok, true);
  b = await recargar();
  assert.deepEqual(Object.keys(b.estado.dias).sort(), ['2026-12-04', '2026-12-05']);
  assert.ok(b.copiasDeshechas()[0].dias.includes('2026-11-21'));
});
