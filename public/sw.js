
const CACHE_NAME = "lunas-static-v2";
const OFFLINE_URL = "/offline.html";

const STATIC_DESTINATIONS = [
  "script",
  "style",
  "font",
  "image",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.add(OFFLINE_URL);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();

      await Promise.all(
        cacheNames
          .filter(
            (name) =>
              name.startsWith("lunas-static-") &&
              name !== CACHE_NAME
          )
          .map((name) => caches.delete(name))
      );

      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const requestUrl = new URL(request.url);

  // Development: jangan intervensi request localhost.
  // Next.js dev server dan Turbopack harus menangani
  // seluruh asset, HMR, dan navigation secara langsung.
  // Service Worker tetap terdaftar untuk kebutuhan Web Push.
  const isLocalDevelopment =
    self.location.hostname === "localhost" ||
    self.location.hostname === "127.0.0.1";

  if (isLocalDevelopment) {
    return;
  }

  if (requestUrl.origin !== self.location.origin) return;

  const pathname = requestUrl.pathname;

  // Jangan cache API, data Next.js, image optimization,
  // atau Service Worker script itu sendiri.
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next/data/") ||
    pathname.startsWith("/_next/image") ||
    pathname === "/sw.js"
  ) {
    return;
  }

  // Navigation: network-first.
  // HTML tidak pernah disimpan ke Cache Storage.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          const cache = await caches.open(CACHE_NAME);
          const offlinePage = await cache.match(OFFLINE_URL);

          return (
            offlinePage ||
            new Response("Kamu sedang offline.", {
              status: 503,
              headers: {
                "Content-Type": "text/plain; charset=utf-8",
              },
            })
          );
        }
      })()
    );

    return;
  }

  if (!STATIC_DESTINATIONS.includes(request.destination)) {
    return;
  }

  const isHashedNextAsset =
    pathname.startsWith("/_next/static/");

  // Next.js hashed assets: cache-first.
  // File dengan nama hash aman disimpan karena versi baru
  // akan memiliki URL berbeda.
  if (isHashedNextAsset) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cachedResponse = await cache.match(request);

        if (cachedResponse) {
          return cachedResponse;
        }

        try {
          const networkResponse = await fetch(request);

          if (networkResponse.ok) {
            await cache.put(
              request,
              networkResponse.clone()
            );
          }

          return networkResponse;
        } catch {
          return new Response("", {
            status: 503,
            statusText: "Asset unavailable offline",
          });
        }
      })()
    );

    return;
  }

  // Public assets: network-first.
  // Versi terbaru selalu diminta dari server terlebih dahulu.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      try {
        const networkResponse = await fetch(request);

        if (networkResponse.ok) {
          await cache.put(
            request,
            networkResponse.clone()
          );
        }

        return networkResponse;
      } catch {
        const cachedResponse = await cache.match(request);

        return (
          cachedResponse ||
          new Response("", {
            status: 503,
            statusText: "Asset unavailable offline",
          })
        );
      }
    })()
  );
});

/**
 * WEB PUSH — STAGE 12
 */
self.addEventListener("push", (event) => {
  let payload = {};

  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = {
        body: event.data.text(),
      };
    }
  }

  const title = payload.title || "LUNAS";

  const options = {
    body: payload.body || "Ada aktivitas baru pada tagihan kamu.",
    icon: "/icon/lunas-icon-512.png",
    badge: "/icon/lunas-badge-96.png",
    data: {
      url: payload.url || "/",
    },
    vibrate: [100, 50, 100],
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  event.waitUntil(
    (async () => {
      const notificationUrl =
        event.notification.data?.url || "/";

      const targetUrl = new URL(
        notificationUrl,
        self.location.origin
      );

      if (targetUrl.origin !== self.location.origin) {
        return;
      }

      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        const clientUrl = new URL(client.url);

        if (clientUrl.origin === self.location.origin) {
          await client.navigate(targetUrl.href);
          await client.focus();
          return;
        }
      }

      await self.clients.openWindow(targetUrl.href);
    })()
  );
});
