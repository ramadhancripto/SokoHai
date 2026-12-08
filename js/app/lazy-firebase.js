/* ==== js/app/lazy-firebase.js ==== */
// SOKOHAI Firebase Accessor (thin adapter over the single canonical instance in 00-bootstrap.js).
// Note: Firebase app initialization MUST happen exclusively in js/app/00-bootstrap.js after
// the fail-closed skhResolveFirebaseEnv() gate (enforced by tools/test_firebase_env.mjs).
// This module avoids duplicate app initialization while preserving async getter helpers.

function requireBootstrap() {
    const s = (typeof window !== 'undefined' && window.skh) || null;
    if (!s || !s.fApp) {
        throw new Error('Firebase has not been initialized by js/app/00-bootstrap.js');
    }
    return s;
}

const skhFirebase = {
    async getApp() {
        return requireBootstrap().fApp;
    },

    async getAuth() {
        const s = requireBootstrap();
        if (!s.auth) throw new Error('Firebase Auth is unavailable');
        return s.auth;
    },

    async getFirestore() {
        const s = requireBootstrap();
        if (!s.db) throw new Error('Firebase Firestore is unavailable');
        return s.db;
    },

    async getFunctions() {
        const s = requireBootstrap();
        if (!s._fnInstance && typeof s.getFunctions === 'function') {
            s._fnInstance = s.getFunctions(s.fApp, s._functionsRegion || 'europe-west1');
        }
        return s._fnInstance || null;
    },

    async getStorage() {
        const s = requireBootstrap();
        if (s._storageInstance) return s._storageInstance;
        const { getStorage } = await import("https://www.gstatic.com/firebasejs/10.8.1/firebase-storage.js");
        s._storageInstance = getStorage(s.fApp);
        return s._storageInstance;
    },

    async getAppCheck() {
        return requireBootstrap().appCheck || null;
    },

    async getAll() {
        const [app, auth, firestore, functions, appCheck] = await Promise.all([
            this.getApp(),
            this.getAuth(),
            this.getFirestore(),
            this.getFunctions(),
            this.getAppCheck()
        ]);
        return { app, auth, firestore, functions, appCheck };
    },

    isInitialized(service) {
        const s = (typeof window !== 'undefined' && window.skh) || null;
        if (!s) return false;
        if (service === 'app' || service === 'initialized') return !!s.fApp;
        if (service === 'auth') return !!s.auth;
        if (service === 'firestore' || service === 'db') return !!s.db;
        if (service === 'functions') return !!s._fnInstance;
        if (service === 'storage') return !!s._storageInstance;
        if (service === 'appCheck') return !!s.appCheck;
        return false;
    }
};

if (typeof window !== 'undefined') {
    window.skhFirebase = skhFirebase;
    window.skhGetFirebaseAuth = () => skhFirebase.getAuth();
    window.skhGetFirebaseFirestore = () => skhFirebase.getFirestore();
    window.skhGetFirebaseFunctions = () => skhFirebase.getFunctions();
    window.skhGetFirebaseAppCheck = () => skhFirebase.getAppCheck();
}

export { skhFirebase };
export default skhFirebase;
