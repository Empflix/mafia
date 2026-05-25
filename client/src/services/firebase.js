import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported, logEvent } from 'firebase/analytics';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyD78gd7MN1ORWEHAasreHkPgj9TjujQ74U',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'mafia-20487.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'mafia-20487',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'mafia-20487.firebasestorage.app',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '196085729261',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID || '1:196085729261:web:4e0b62b3ed1f40187a09e4',
  measurementId:
    import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-4W5PCB4S4M',
};

export const app = initializeApp(firebaseConfig);

let analyticsInstance = null;

if (typeof window !== 'undefined') {
  isSupported()
    .then((ok) => {
      if (ok) analyticsInstance = getAnalytics(app);
    })
    .catch(() => {
      analyticsInstance = null;
    });
}

export function trackEvent(name, params = {}) {
  if (!analyticsInstance) return;
  try {
    logEvent(analyticsInstance, name, params);
  } catch {
    // silent
  }
}

export default app;
