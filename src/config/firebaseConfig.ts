// Firebase Web App configuration for Bulavka (bulavka-5bae5)
export const FIREBASE_CONFIG = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCqGhVor1ylM1i2764OjnyW6CI_ddb8r9Q',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'bulavka-5bae5.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'bulavka-5bae5',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'bulavka-5bae5.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '548693616298',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:548693616298:web:91f13208c1d9f30a0852d3',
};

// Yandex OAuth ClientID (https://oauth.yandex.ru/client/new)
export const YANDEX_CLIENT_ID = import.meta.env.VITE_YANDEX_CLIENT_ID || 'fc323ec09b4e4b70a1489cc1b5d0c0a9';

export function isFirebaseConfigured(): boolean {
  return Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.appId);
}
