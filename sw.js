const name="ensemble-b1cc7848d27574",list=["./Ensemble-Panel-Trio.zip","./START HERE.txt","./Soundcheck.html","./art/Neon-Shift.glsl","./art/Origin.glsl","./art/Saturn-Eclipse.glsl","./art/neon.webp","./art/origin.webp","./art/saturn.webp","./art/weave.webp","./art/winter.webp","./assets/index-B3G3nXhl.css","./assets/index-Bo5huYOo.js","./authoring/ai.schema.json","./authoring/example.json","./examples/72454a20cf4a38/Christmas Eve.pfensemble","./examples/72454a20cf4a38/Neon Shift.pfensemble","./examples/72454a20cf4a38/Origin.pfensemble","./examples/72454a20cf4a38/Saturn Eclipse.pfensemble","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest","./mark-ink.svg","./mark.svg","./read.js","./rig/3f277c65c7972f/Core/LICENSE.md","./rig/3f277c65c7972f/Core/app.js","./rig/3f277c65c7972f/Core/bridge.js","./rig/3f277c65c7972f/Core/graph.js","./rig/3f277c65c7972f/Core/pfe_sim.wasm.js","./rig/3f277c65c7972f/Core/pfs.js","./rig/3f277c65c7972f/Core/screen.js","./rig/3f277c65c7972f/Sound/shell.css","./rig/3f277c65c7972f/Studio/ensemble.css","./rig/3f277c65c7972f/Studio/ensemble.js","./rig/3f277c65c7972f/Studio/midi.css","./rig/3f277c65c7972f/Studio/midi.js","./rig/3f277c65c7972f/Studio/panels.css","./rig/3f277c65c7972f/Studio/project.css","./rig/3f277c65c7972f/index.html","./runtime/6dc3bf013ec68f/engine.js","./runtime/6dc3bf013ec68f/graph.js","./runtime/6dc3bf013ec68f/library.js","./runtime/6dc3bf013ec68f/mixer.js","./runtime/6dc3bf013ec68f/pfs.js","./runtime/6dc3bf013ec68f/set-reader.js","./runtime/6dc3bf013ec68f/stage.js","./runtime/6dc3bf013ec68f/synth.js","./show-guide.html"];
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
