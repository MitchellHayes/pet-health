/** Lets the built app open with no connection. The development server has no service worker. */
export function openOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(
    (registration) => {
      // An installed app can stay open for days, and the browser only looks on a page load.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registration.update().catch(() => {})
      })
    },
    // Blocked, or out of reach. The app works without it, as long as there is a connection.
    () => {},
  )
}
