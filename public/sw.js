importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js");
firebase.initializeApp({
  apiKey: "AIzaSyDMcFJkHOltgoz4zMuQOclL0v5CBOYdfLY",
  authDomain: "nex-ai-71cbe.firebaseapp.com",
  projectId: "nex-ai-71cbe",
  storageBucket: "nex-ai-71cbe.firebasestorage.app",
  messagingSenderId: "168958545230",
  appId: "1:168958545230:web:f0502d082aaf3c6f60e21f"
});
const messaging = firebase.messaging();
messaging.onBackgroundMessage(payload => {
  self.registration.showNotification(payload?.notification?.title || "NEX AI", {
    body: payload?.notification?.body || "لديك تحديث جديد من NEX AI.",
    icon: "/icons/nex-icon.svg",
    badge: "/icons/nex-icon.svg",
    data: { url: payload?.data?.url || "/" }
  });
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = event.notification?.data?.url || "/";
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const client of list) {
      if ("focus" in client) { client.navigate(target); return client.focus(); }
    }
    return clients.openWindow(target);
  }));
});

const CACHE_NAME = "nex-shell-v18";
const APP_SHELL = ["/", "/index.html", "/style.css", "/app.js", "/manifest.webmanifest", "/icons/nex-icon.svg"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  // Never cache API calls or non-GET requests: conversations and responses must stay fresh.
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(request).then(response => {
      if (response.ok && response.type === "basic") {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    }).catch(async () => {
      const cached = await caches.match(request);
      return cached || (request.mode === "navigate" ? caches.match("/index.html") : Response.error());
    })
  );
});
