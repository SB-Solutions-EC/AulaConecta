// Service Worker de AulaConecta (T1230-C, RNF-01, V1).
// Estrategia segura:
// - App Shell precargado: '/', '/index.html', '/manifest.webmanifest'.
// - Recursos estáticos (/assets/*, .js, .css, .svg, .png, .woff2): Cache-First.
// - Navegación SPA (mode === 'navigate'): Network-First con respaldo a '/index.html'.
// - Peticiones /api/* y métodos distintos de GET: Network-Only (nunca se cachean datos autenticados ni tokens).

const CACHE_SHELL = 'aulaconecta-shell-v1';
const CACHE_ASSETS = 'aulaconecta-assets-v1';
const PRECACHE_URLS = ['/', '/index.html', '/manifest.webmanifest'];
const EXTENSIONES_ESTATICAS = /\.(?:js|css|svg|png|jpg|jpeg|webp|ico|woff2?)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_SHELL)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const validos = new Set([CACHE_SHELL, CACHE_ASSETS]);
  event.waitUntil(
    caches
      .keys()
      .then((nombres) =>
        Promise.all(
          nombres
            .filter((nombre) => nombre.startsWith('aulaconecta-') && !validos.has(nombre))
            .map((nombre) => caches.delete(nombre)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function borrarCachesAplicacion() {
  const nombres = await caches.keys();
  await Promise.all(
    nombres
      .filter((nombre) => nombre.startsWith('aulaconecta-'))
      .map((nombre) => caches.delete(nombre)),
  );
}

self.addEventListener('message', (event) => {
  const tipo = event.data && event.data.type;
  if (tipo === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (tipo === 'BORRAR_CACHES') {
    event.waitUntil(borrarCachesAplicacion());
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // Seguridad (RNF-01, RNF-04): jamás cachear respuestas de API ni /health
  if (url.pathname.startsWith('/api/') || url.pathname === '/health') {
    return;
  }

  // Navegación SPA: Network-First con respaldo al App Shell cacheado
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((respuesta) => {
          if (respuesta.ok) {
            const copia = respuesta.clone();
            caches.open(CACHE_SHELL).then((cache) => cache.put('/index.html', copia)).catch(() => undefined);
          }
          return respuesta;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_SHELL);
          return (await cache.match('/index.html')) || (await cache.match('/'));
        }),
    );
    return;
  }

  // Recursos estáticos: Cache-First
  if (url.pathname.startsWith('/assets/') || EXTENSIONES_ESTATICAS.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_ASSETS).then(async (cache) => {
        const enCache = await cache.match(request);
        if (enCache) {
          return enCache;
        }
        const respuesta = await fetch(request);
        if (respuesta.ok && respuesta.type === 'basic') {
          cache.put(request, respuesta.clone()).catch(() => undefined);
        }
        return respuesta;
      }),
    );
  }
});
