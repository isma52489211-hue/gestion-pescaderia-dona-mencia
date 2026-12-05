// Service worker: solo toca sus propias cachés y su propia ruta. Simulado en Node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const BASE = 'https://ejemplo.github.io/gestion-pescaderia-dona-mencia/';
function montar(cachesIniciales) {
  const almacen = new Map(Object.entries(cachesIniciales).map(([k, v]) => [k, new Map(Object.entries(v))]));
  const abrir = (n) => { if (!almacen.has(n)) almacen.set(n, new Map()); const m = almacen.get(n);
    return { match: async (r) => m.get(typeof r === 'string' ? r : r.url.split('?')[0]), put: async (r, v) => m.set(r.url, v), addAll: async () => {} }; };
  const caches = { keys: async () => [...almacen.keys()], delete: async (k) => almacen.delete(k), open: async (n) => abrir(n),
    match: async (r) => { for (const m of almacen.values()) { const x = m.get(typeof r === 'string' ? r : r.url); if (x) return x; } } };
  const oyentes = {};
  const self = { location: new URL(`${BASE}sw.js`), registration: { scope: BASE }, addEventListener: (t, f) => { oyentes[t] = f; }, skipWaiting() {}, clients: { claim: async () => {} } };
  vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), { self, caches, URL, fetch: async () => { throw new Error('sin conexión'); }, Promise });
  return { almacen, oyentes };
}
const evento = () => { let p; return { e: { waitUntil: (x) => { p = x; }, respondWith: (x) => { p = x; } }, fin: () => p }; };

test('al actualizar se borran solo las cachés viejas de Doña Mencía (Luque y otras se conservan)', async () => {
  const { almacen, oyentes } = montar({ 'caja-dona-mencia-v15': {}, 'caja-dona-mencia-v3': {}, 'caja-luque-v9': {}, 'otra-app': {}, 'caja-dona-mencia-copia': {} });
  const { e, fin } = evento(); oyentes.activate(e); await fin();
  assert.deepEqual([...almacen.keys()].sort(), ['caja-dona-mencia-copia', 'caja-luque-v9', 'otra-app']);
});

test('sin conexión, la navegación usa el index.html de su ruta, no el de otra caché', async () => {
  const propio = `${BASE}index.html`;
  const { oyentes } = montar({ 'caja-dona-mencia-v16': { [propio]: 'INDEX DOÑA MENCÍA' }, 'caja-luque-v9': { 'https://ejemplo.github.io/gestion-pescaderia-luque/index.html': 'INDEX LUQUE', [`${BASE}pagina`]: 'AJENA' } });
  const { e, fin } = evento();
  oyentes.fetch({ ...e, request: { method: 'GET', url: `${BASE}pagina`, mode: 'navigate' } });
  assert.equal(await fin(), 'INDEX DOÑA MENCÍA');
});

test('las peticiones de otra ruta del mismo origen no las atiende', () => {
  const { oyentes } = montar({});
  let atendida = false;
  oyentes.fetch({ request: { method: 'GET', url: 'https://ejemplo.github.io/gestion-pescaderia-luque/index.html', mode: 'navigate' }, respondWith: () => { atendida = true; } });
  assert.equal(atendida, false);
});
