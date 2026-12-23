importScripts('https://www.gstatic.com/firebasejs/12.19.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.19.0/firebase-messaging-compat.js');
importScripts('./firebase-config.js');

const config = globalThis.RIMZA_FIREBASE_CONFIG;

if (config?.apiKey) {
  firebase.initializeApp(config);
  const messaging = firebase.messaging();
  messaging.onBackgroundMessage(payload => {
    const title = payload.notification?.title || 'RIMZA';
    const options = {
      body: payload.notification?.body || 'لديك تحديث جديد.',
      icon: './assets/icon-192.png',
      badge: './assets/icon-192.png',
      data: payload.data || {}
    };
    self.registration.showNotification(title, options);
  });
}
