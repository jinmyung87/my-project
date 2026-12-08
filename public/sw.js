/*
 * 시세나침반 — minimal service worker for condition alerts (/alerts). No fetch handler, no caching.
 * Registered after the user allowed notifications.
 *  - notificationclick: focus an open tab of the site (or open the page) — also needed on Android Chrome, where
 *    page-level `new Notification()` is not allowed.
 *  - push: web push from the server's scheduled check ("브라우저를 닫아도 받기"). Payload JSON
 *    { title, body, url, tag } — short descriptive text; the click brings the user to the page.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

function internalPath(raw) {
  return typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") && !/[\s<>"'\\]/.test(raw) ? raw : "/alerts";
}

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = {};
  }
  const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  const title = str(d.title, 80) || "시세나침반 알림";
  const tag = /^[\w-]{1,64}$/.test(str(d.tag, 64)) ? d.tag : "st-push";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: str(d.body, 240) || "설정한 알림 조건이 맞았습니다 — 눌러서 확인하기",
      tag,
      renotify: true,
      icon: "/apple-icon",
      badge: "/icon.svg",
      lang: "ko",
      data: { url: internalPath(d.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = event.notification.data && event.notification.data.url;
  // internal paths only
  const path = internalPath(raw);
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
