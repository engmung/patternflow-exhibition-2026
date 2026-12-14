// offline.mjs prepends the cache name and complete list of assets.
const root = self.registration.scope
const immutable = /^(?:(?:rig|runtime|examples)\/[0-9a-f]{14}\/|assets\/index-[\w-]+\.(?:js|css)$)/

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(name)
  await cache.addAll(list.map(path => new Request(path, {cache: 'reload'})))
  // Only make a complete build available. Never navigate a running show.
  await self.skipWaiting()
})()))

self.addEventListener('activate', event => event.waitUntil((async () => {
  const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true})
  const inUse = windows.some(client => client.url.startsWith(root))
  const previous = []
  for (const key of await caches.keys()) {
    if (key === name || !/^ensemble-[0-9a-f]{14}$/.test(key)) continue
    const cache = await caches.open(key)
    if (await cache.match(root + 'index.html')) previous.push(key)
  }
  // A previous deck may still need an older sample or console while offline.
  if (inUse) previous.pop()
  await Promise.all(previous.map(key => caches.delete(key)))
  await self.clients.claim()
})()))

self.addEventListener('fetch', event => {
  const r = event.request
  if (r.method !== 'GET' || !r.url.startsWith(root)) return
  const path = new URL(r.url).pathname.slice(new URL(root).pathname.length)
  event.respondWith((async () => {
    const cache = await caches.open(name)
    const current = await cache.match(!path && r.mode === 'navigate' ? root + 'index.html' : r, {ignoreSearch: true})
    if (current) return current
    if (immutable.test(path)) {
      const old = await caches.match(r, {ignoreSearch: true})
      if (old) return old
    }
    return fetch(r)
  })())
})
