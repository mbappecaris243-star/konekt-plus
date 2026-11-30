import {defineConfig} from 'vite'
import {createHash} from 'node:crypto'

export default defineConfig({
  build: {target:'safari12', rollupOptions:{input:{main:'index.html',admin:'admin.html'}}},
  server: {host:'127.0.0.1'},
  plugins: [{
    name:'konekt-offline-shell',
    generateBundle: {order:'post', handler(_options,bundle) {
      const paths = [...Object.keys(bundle).filter(name => name !== 'runtime-config.js').map(name => '/' + name), '/salon.webp', '/site.webmanifest', '/konekt-logo-192.png', '/konekt-logo-512.png']
      if (!paths.includes('/index.html')) paths.push('/index.html')
      if (!paths.includes('/admin.html')) paths.push('/admin.html')
      const shellMaterial = paths.map(path => {
        const asset = bundle[path.slice(1)]
        if (!asset) return path
        const source = asset.type === 'asset' ? asset.source : asset.code
        return path + '\\n' + (typeof source === 'string' ? source : Buffer.from(source).toString('base64'))
      }).join('\\n')
      const version = createHash('sha256').update(shellMaterial).digest('hex').slice(0,16)
      this.emitFile({type:'asset',fileName:'sw.js',source:`
const key = 'konekt-shell-${version}';
const paths = ${JSON.stringify(paths)};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(key).then(cache => cache.addAll(paths)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(name => name.startsWith('konekt-shell-') && name !== key).map(name => caches.delete(name)))).then(() => self.clients.claim()));
});
self.addEventListener('message', event => { if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.open(key).then(cache => cache.match(url.pathname === '/admin.html' ? '/admin.html' : '/index.html'))));
  } else if (paths.includes(url.pathname)) {
    event.respondWith(caches.open(key).then(cache => cache.match(url.pathname)).then(hit => hit || fetch(event.request)));
  }
});
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : 'Tu as une nouvelle notification.' }; }
  const kind = data.kind === 'call' ? 'call' : 'message';
  event.waitUntil(self.registration.showNotification(data.title || (kind === 'call' ? 'Appel entrant sur Konekt+' : 'Nouveau message sur Konekt+'), {
    body: data.body || (kind === 'call' ? 'Un ami essaie de t’appeler.' : 'Tu as reçu un nouveau message.'),
    icon: '/konekt-logo-192.png', badge: '/konekt-logo-192.png', tag: 'konekt-' + kind + '-' + (data.room_id || 'inbox'),
    renotify: true, silent: false, requireInteraction: kind === 'call',
    vibrate: kind === 'call' ? [350, 120, 350, 120, 700] : [120, 80, 120],
    data: { url: '/?open=' + encodeURIComponent(data.room_id || '') }
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
    const target = new URL(event.notification.data && event.notification.data.url || '/', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
    for (const client of clients) if ('focus' in client) { client.navigate(target); return client.focus(); }
    return self.clients.openWindow(target);
  }));
});
`})
    }
  }}]
})

