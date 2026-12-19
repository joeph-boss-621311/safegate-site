/* SafeGate service worker — push notifications only.
   It deliberately does NOT cache pages or intercept requests, so it cannot break the site. */

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// A push arrived from the server (even if SafeGate is closed)
self.addEventListener('push', (event) => {
  let d = {}
  try { d = event.data ? event.data.json() : {} }
  catch (e) { d = { title: 'SafeGate', body: event.data ? event.data.text() : '' } }

  const title = d.title || 'SafeGate'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: d.body || '',
      icon: '/android-chrome-192x192.png',
      badge: '/favicon-48x48.png',
      tag: d.tag || undefined,          // same tag = replaces the older notification instead of stacking
      renotify: !!d.tag,
      data: { url: d.url || '/' },
    })
  )
})

// Tapping a notification opens (or focuses) the right page
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (w.url === target && 'focus' in w) return w.focus()
      }
      for (const w of wins) {
        if ('navigate' in w && 'focus' in w) return w.navigate(target).then((c) => c && c.focus())
      }
      return self.clients.openWindow(target)
    })
  )
})
