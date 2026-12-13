// Caja Doña Mencía — permite instalar la app y usarla sin conexión.
// Primero intenta la red (para recibir siempre la última versión) y, si no hay, usa lo guardado.

// Solo se tocan las cachés de esta app (empiezan por PREFIJO): en el mismo github.io puede haber
// otras apps (la de Luque, por ejemplo) con sus propias cachés.
const PREFIJO = 'caja-dona-mencia-v';
const CACHE = `${PREFIJO}21`;
// Solo las peticiones de la ruta de esta app (no las de otras apps del mismo origen)
const RUTA = self.registration?.scope || new URL('./', self.location.href).href;
const ARCHIVOS = [
  './',
  'index.html',
  'css/estilos.css',
  'js/app.js',
  'js/nucleo/apertura.js',
  'js/vistas/apertura.js',
  'js/nucleo/inventario.js',
  'js/vistas/inventario.js',
  'js/vistas/buzon.js',
  'js/nucleo/reparto.js',
  'js/nucleo/enlace.js',
  'js/nucleo/recibir.js',
  'js/ui.js',
  'js/datos/almacen.js',
  'js/vistas/mas.js',
  'js/vistas/dia.js',
  'js/vistas/cierre.js',
  'js/vistas/cuadre.js',
  'js/vistas/congelado.js',
  'js/vistas/resumen.js',
  'js/vistas/rapido.js',
  'js/nucleo/dia.js',
  'js/nucleo/cierre.js',
  'js/nucleo/congelado.js',
  'js/nucleo/resumen.js',
  'js/nucleo/dictado.js',
  'js/nucleo/fechas.js',
  'js/nucleo/productos.js',
  'js/nucleo/habituales.js',
  'js/nucleo/copia.js',
  'js/nucleo/numeros.js',
  'js/nucleo/cuadre.js',
  'manifest.webmanifest',
  'assets/logo-adolfo.png',
  'assets/icono-192.png',
  'assets/icono-512.png',
  'assets/iconos/frescura.svg',
  'assets/iconos/preparacion.svg',
  'assets/iconos/calidad.svg',
  'assets/iconos/frio.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => /^caja-dona-mencia-v\d+$/.test(k) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const propia = url.origin === self.location.origin && url.href.startsWith(RUTA);
  const fuentes = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!propia && !fuentes) return;

  e.respondWith(
    fetch(e.request, propia ? { cache: 'no-cache' } : undefined)
      .then((r) => {
        if (r.ok || r.type === 'opaque') {
          const copia = r.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copia));
        }
        return r;
      })
      // Sin conexión: solo de la caché propia; al navegar, el index.html de esta ruta
      .catch(() => caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })
        .then((r) => r || (e.request.mode === 'navigate' ? c.match(new URL('index.html', RUTA).href) : undefined)))),
  );
});
