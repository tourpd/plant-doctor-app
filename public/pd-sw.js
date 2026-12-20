// 포토닥터 농사일지 알림 (휴대폰 알림창에 바로 뜬다)
self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch (e) {
    d = { title: "포토닥터 농사일지", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(d.title || "포토닥터 농사일지", {
      body: d.body || "",
      icon: "/logo-photodoctor.png",
      badge: "/logo-photodoctor.png",
      tag: d.tag || "pd2",
      data: { url: d.url || "/v2" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/v2";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.includes("/v2") && "focus" in c) return c.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});
