// QuirófanoHH — Service Worker v8.1
// Cambiar el número de versión fuerza que todos los navegadores
// descarguen de nuevo el index.html.
const CACHE_NAME = 'quirofanohh-v8-1';
const ASSETS = ['/'];

self.addEventListener('install', e => {
  // Activar de inmediato, sin esperar a que se cierren las pestañas anteriores
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
  );
});

self.addEventListener('activate', e => {
  // Eliminar todos los cachés de versiones anteriores
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => {
            console.log('[SW] Eliminando caché antiguo:', key);
            return caches.delete(key);
          })
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // ══════════════════════════════════════════════════════════════
  // REGLA 1 — No tocar nada que venga de otro dominio.
  //
  // Una petición hecha desde código cuenta como connect-src en la
  // política de seguridad, no como script-src ni font-src. Si el
  // Service Worker interceptara los recursos externos (Supabase, los
  // íconos, las tipografías), terminaría bloqueando cosas que la
  // página sí tiene permitido cargar.
  //
  // Al no llamar a respondWith(), la petición sigue su curso normal.
  // ══════════════════════════════════════════════════════════════
  if (url.origin !== self.location.origin) return;

  // REGLA 2 — Solo se gestionan peticiones GET.
  if (e.request.method !== 'GET') return;

  // REGLA 3 — Las funciones del servidor nunca se cachean.
  if (url.pathname.startsWith('/.netlify/')) return;

  // ── HTML principal: primero la red, para que las actualizaciones
  //    se vean de inmediato; el caché queda solo como respaldo. ──
  if (e.request.mode === 'navigate' ||
      url.pathname === '/' ||
      url.pathname.endsWith('.html')) {
    e.respondWith(
      fetch(e.request)
        .then(response => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(e.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  // ── Resto de archivos propios: primero el caché, y si no está,
  //    se pide a la red y se guarda para la próxima vez. ──
  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) return cached;
      return fetch(e.request)
        .then(response => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(e.request, copy));
          }
          return response;
        })
        .catch(() => cached);
    })
  );
});

// Permite al cliente pedir la activación inmediata de una versión nueva
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
