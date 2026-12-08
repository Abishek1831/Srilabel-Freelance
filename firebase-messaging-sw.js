// ═══════════════════════════════════════
//  SriLabel — Firebase Messaging Service Worker
//  Handles background push notifications
// ═══════════════════════════════════════

importScripts('https://www.gstatic.com/firebasejs/9.22.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.22.0/firebase-messaging-compat.js');

const firebaseConfig = {
  apiKey: "AIzaSyCWL3I5JUSlQHo9Ldi-TYbiVt6OtA3DoVQ",
  authDomain: "srilabel-eea4d.firebaseapp.com",
  projectId: "srilabel-eea4d",
  storageBucket: "srilabel-eea4d.firebasestorage.app",
  messagingSenderId: "126318717688",
  appId: "1:126318717688:web:01b3adca9777230f37290d"
};

firebase.initializeApp(firebaseConfig);

const messaging = firebase.messaging();

// Background message handler — when app is closed or in background
messaging.onBackgroundMessage((payload) => {
  console.log('[SW] Background message received:', payload);

  const title = payload.notification?.title || '🛍️ New Order — SriLabel';
  const body  = payload.notification?.body  || 'You have a new order!';

  self.registration.showNotification(title, {
    body,
    icon:  '/icons/icon-192.png',   // add your icon here if you have one
    badge: '/icons/badge-72.png',
    tag:   'srilabel-order',        // replaces previous notification of same type
    data:  payload.data || {},
    actions: [
      { action: 'view', title: 'View Orders' }
    ]
  });
});

// Notification click handler
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = '/admin.html#orders';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes('admin.html') && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});