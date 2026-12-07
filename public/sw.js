/*
 * 시세나침반 — minimal service worker, ONLY for notification clicks (browser condition alerts, /alerts).
 * Registered after the user allowed notifications. No fetch handler, no caching, no push:
 * alerts are evaluated by an open tab of the site; this file just makes a click on the notification
 * focus that tab (or open the page) — needed on Android Chrome, where page-level `new Notification()` is not allowed.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = event.notification.data && event.notification.data.url;
  // internal paths only
  const path = typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/alerts";
  const target = new URL(path, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of all) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        await client.focus();
        if (client.url !== target) {
          try {
            await client.navigate(target);
          } catch {
            // tab opened before this worker existed (uncontrolled): ask the page to navigate itself
            client.postMessage({ type: "st-open", url: path });
          }
        }
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
