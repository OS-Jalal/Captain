// Keeps the app shell available when the connection drops. API data is never stored.
const CACHE = 'captain-shell-1'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name)
  await self.clients.claim()
})()))

async function keep(request, response) {
  if (response.ok) {
    const cache = await caches.open(CACHE)
    await cache.put(request, response.clone())
    const keys = await cache.keys()
    // Old builds leave hashed files behind, so only the newest entries stay.
    for (const old of keys.slice(0, -80)) await cache.delete(old)
  }
  return response
}

self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin) return
  const path = url.pathname.slice(new URL(self.registration.scope).pathname.length - 1)
  if (path.startsWith('/api') || path.startsWith('/socket.io')) return
  if (path.startsWith('/assets/')) {
    // File names change with their content, so a stored copy is always right.
    event.respondWith(caches.match(request).then(hit => hit ?? fetch(request).then(r => keep(request, r))))
  } else {
    event.respondWith(fetch(request).then(r => keep(request, r)).catch(async () => await caches.match(request) ?? Response.error()))
  }
})
