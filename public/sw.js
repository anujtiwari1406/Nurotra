// Nurotra Web Push Service Worker
self.addEventListener('push', (event) => {
    let payload = {};
    try {
        payload = event.data ? event.data.json() : {};
    } catch (e) {
        payload = {
            title: 'Nurotra Notification',
            body: event.data ? event.data.text() : 'You have a new update.'
        };
    }

    const title = payload.title || 'Nurotra Alert';
    const options = {
        body: payload.body || 'You have an update from Nurotra.',
        icon: payload.icon || '/icon.png',
        badge: payload.badge || '/icon.png',
        vibrate: [200, 100, 200],
        data: payload.data || { url: '/' },
        actions: payload.actions || [
            { action: 'open', title: 'Open Nurotra' }
        ]
    };

    event.waitUntil(
        self.registration.showNotification(title, options)
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const targetUrl = event.notification.data && event.notification.data.url ? event.notification.data.url : '/';

    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
            for (let client of clientList) {
                if (client.url && 'focus' in client) {
                    client.navigate(targetUrl);
                    return client.focus();
                }
            }
            if (clients.openWindow) {
                return clients.openWindow(targetUrl);
            }
        })
    );
});
