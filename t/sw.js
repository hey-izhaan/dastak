const META_CACHE = "dastak-push-meta-v1";
const META_KEY = "/t/__push_meta__";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("message", (event) => {
  if (!event.data || event.data.type !== "DASTAK_SET_META") return;
  event.waitUntil(
    caches.open(META_CACHE).then((cache) =>
      cache.put(
        META_KEY,
        new Response(JSON.stringify(event.data.payload || {}), {
          headers: { "Content-Type": "application/json" },
        })
      )
    )
  );
});

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let meta = {};
      try {
        const cache = await caches.open(META_CACHE);
        const res = await cache.match(META_KEY);
        if (res) meta = await res.json();
      } catch {
        // Ignore cache read errors
      }

      let bodyText = "The owner replied to your Dastak report. Tap to view.";
      if (meta.relayUrl && meta.sessionId) {
        try {
          const msgRes = await fetch(
            `${meta.relayUrl}/api/messages?sessionId=${encodeURIComponent(meta.sessionId)}`
          );
          if (msgRes.ok) {
            const data = await msgRes.json();
            const ownerMsgs = Array.isArray(data.messages)
              ? data.messages.filter((m) => m.from === "owner")
              : [];
            if (ownerMsgs.length) {
              bodyText = ownerMsgs[ownerMsgs.length - 1].text || bodyText;
            }
          }
        } catch {
          // Fallback to generic notification text
        }
      }

      await self.registration.showNotification("Dastak: Owner replied!", {
        body: bodyText,
        icon: "../assets/brand/favicon.svg",
        badge: "../assets/brand/favicon.svg",
        tag: `dastak-reply-${meta.sessionId || "default"}`,
        renotify: true,
        data: { url: meta.pageUrl || "/t/" },
      });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/t/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientsArr) => {
      for (const client of clientsArr) {
        if (client.url.includes("/t/") && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
