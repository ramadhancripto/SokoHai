/* ==== js/app/lazy-firebase.js ==== */
// SOKOHAI Lazy Firebase Initialization
// Dynamically loads Firebase services on demand to reduce initial bundle size.

const skhFirebaseCache = {
    app: null,
    auth: null,
    firestore: null,
    functions: null,
    storage: null,
    appCheck: null,
    initialized: false,
    initializing: false
};

const skhFirebasePromises = {};

window.skhFirebase = {
    // Initialize Firebase app (must be called first)
    async initializeApp() {
        if (skhFirebaseCache.initialized) return skhFirebaseCache.app;
        if (skhFirebaseCache.initializing) {
            // Wait for existing initialization
            while (skhFirebaseCache.initializing) {
                await new Promise(r => setTimeout(r, 10));
            }
            return skhFirebaseCache.app;
        }

        skhFirebaseCache.initializing = true;
        try {
            const { initializeApp } = await import("https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js");
            skhFirebaseCache.app = initializeApp(window.skh.firebaseConfig);
            skhFirebaseCache.initialized = true;
            console.log('[SokoHai] Firebase app initialized');
            return skhFirebaseCache.app;
        } catch (error) {
            skhFirebaseCache.initializing = false;
            throw error;
        } finally {
            skhFirebaseCache.initializing = false;
        }
    },

    // Get Auth (initialized with app)
    async getAuth() {
        if (skhFirebaseCache.auth) return skhFirebaseCache.auth;

        const app = await this.initializeApp();
        const { getAuth, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword,
                createUserWithEmailAndPassword, signInWithCustomToken, signOut, updateProfile,
                signInWithPopup, GoogleAuthProvider, sendPasswordResetEmail, sendEmailVerification,
                verifyPasswordResetCode, confirmPasswordReset } = await import(
            "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js"
        );

        skhFirebaseCache.auth = getAuth(app);

        // Connect emulator if needed
        if (window.skh.emulator && window.skh.emulator.authUrl) {
            connectAuthEmulator(skhFirebaseCache.auth, window.skh.emulator.authUrl, { disableWarnings: true });
        }

        // Mirror to skh for backward compatibility
        window.skh.auth = skhFirebaseCache.auth;
        window.skh.getAuth = getAuth;
        window.skh.onAuthStateChanged = onAuthStateChanged;
        window.skh.signInWithEmailAndPassword = signInWithEmailAndPassword;
        window.skh.createUserWithEmailAndPassword = createUserWithEmailAndPassword;
        window.skh.signInWithCustomToken = signInWithCustomToken;
        window.skh.signOut = signOut;
        window.skh.updateProfile = updateProfile;
        window.skh.signInWithPopup = signInWithPopup;
        window.skh.GoogleAuthProvider = GoogleAuthProvider;
        window.skh.sendPasswordResetEmail = sendPasswordResetEmail;
        window.skh.sendEmailVerification = sendEmailVerification;
        window.skh.verifyPasswordResetCode = verifyPasswordResetCode;
        window.skh.confirmPasswordReset = confirmPasswordReset;

        return skhFirebaseCache.auth;
    },

    // Get Firestore (lazy loaded)
    async getFirestore() {
        if (skhFirebaseCache.firestore) return skhFirebaseCache.firestore;

        const app = await this.initializeApp();
        const { getFirestore, connectFirestoreEmulator, collection, addDoc, onSnapshot, query,
                orderBy, limit, where, updateDoc, doc, increment, arrayUnion, arrayRemove,
                getDocs, getDoc, getCountFromServer, startAfter, setDoc, deleteDoc, runTransaction,
                writeBatch, serverTimestamp, deleteField, documentId } = await import(
            "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js"
        );

        skhFirebaseCache.firestore = getFirestore(app);

        // Connect emulator if needed
        if (window.skh.emulator && window.skh.emulator.firestore) {
            connectFirestoreEmulator(skhFirebaseCache.firestore, window.skh.emulator.firestore.host, Number(window.skh.emulator.firestore.port));
        }

        // Mirror to skh for backward compatibility
        window.skh.db = skhFirebaseCache.firestore;
        window.skh.getFirestore = getFirestore;
        window.skh.collection = collection;
        window.skh.addDoc = addDoc;
        window.skh.onSnapshot = onSnapshot;
        window.skh.query = query;
        window.skh.orderBy = orderBy;
        window.skh.limit = limit;
        window.skh.where = where;
        window.skh.documentId = documentId;
        window.skh.updateDoc = updateDoc;
        window.skh.doc = doc;
        window.skh.increment = increment;
        window.skh.arrayUnion = arrayUnion;
        window.skh.arrayRemove = arrayRemove;
        window.skh.getDocs = getDocs;
        window.skh.getDoc = getDoc;
        window.skh.getCountFromServer = getCountFromServer;
        window.skh.startAfter = startAfter;
        window.skh.setDoc = setDoc;
        window.skh.deleteDoc = deleteDoc;
        window.skh.runTransaction = runTransaction;
        window.skh.serverTimestamp = serverTimestamp;
        window.skh.deleteField = deleteField;
        window.skh.writeBatch = writeBatch;

        return skhFirebaseCache.firestore;
    },

    // Get Functions (lazy loaded)
    async getFunctions() {
        if (skhFirebaseCache.functions) return skhFirebaseCache.functions;

        const app = await this.initializeApp();
        const { getFunctions, httpsCallable, httpsCallableFromURL } = await import(
            "https://www.gstatic.com/firebasejs/10.8.1/firebase-functions.js"
        );

        skhFirebaseCache.functions = getFunctions(app, window.skh._functionsRegion || 'europe-west1');

        // Mirror to skh for backward compatibility
        window.skh.getFunctions = getFunctions;
        window.skh.httpsCallable = httpsCallable;
        window.skh.httpsCallableFromURL = httpsCallableFromURL;

        return skhFirebaseCache.functions;
    },

    // Get Storage (lazy loaded)
    async getStorage() {
        if (skhFirebaseCache.storage) return skhFirebaseCache.storage;

        const app = await this.initializeApp();
        const { getStorage } = await import("https://www.gstatic.com/firebasejs/10.8.1/firebase-storage.js");

        skhFirebaseCache.storage = getStorage(app);

        return skhFirebaseCache.storage;
    },

    // Get App Check (lazy loaded)
    async getAppCheck() {
        if (skhFirebaseCache.appCheck) return skhFirebaseCache.appCheck;

        const app = await this.initializeApp();
        const { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken } = await import(
            "https://www.gstatic.com/firebasejs/10.8.1/firebase-app-check.js"
        );

        const acKey = (typeof window.skh.firebaseEnvAppCheckKey === 'string')
            ? window.skh.firebaseEnvAppCheckKey
            : ((window.SOKOHAI_CONFIG && window.SOKOHAI_CONFIG.APP_CHECK_SITE_KEY) || '');

        if (acKey && !window.skh.emulator) {
            skhFirebaseCache.appCheck = initializeAppCheck(app, {
                provider: new ReCaptchaEnterpriseProvider(acKey),
                isTokenAutoRefreshEnabled: true
            });
        }

        // Mirror to skh for backward compatibility
        window.skh.appCheck = skhFirebaseCache.appCheck;
        window.skhAppCheckHeaders = async function () {
            if (!skhFirebaseCache.appCheck) return {};
            try {
                const { getToken } = await import("https://www.gstatic.com/firebasejs/10.8.1/firebase-app-check.js");
                const r = await getToken(skhFirebaseCache.appCheck, false);
                return r && r.token ? { 'X-Firebase-AppCheck': r.token } : {};
            } catch (e) { return {}; }
        };

        return skhFirebaseCache.appCheck;
    },

    // Initialize all services at once (for backward compatibility)
    async initializeAll() {
        await Promise.all([
            this.getAuth(),
            this.getFirestore(),
            this.getFunctions(),
            this.getAppCheck()
        ]);
        return {
            app: skhFirebaseCache.app,
            auth: skhFirebaseCache.auth,
            firestore: skhFirebaseCache.firestore,
            functions: skhFirebaseCache.functions,
            appCheck: skhFirebaseCache.appCheck
        };
    },

    // Check if a service is already initialized
    isInitialized(service) {
        return !!skhFirebaseCache[service];
    },

    // Clear cache (for testing/logout)
    clearCache() {
        skhFirebaseCache.app = null;
        skhFirebaseCache.auth = null;
        skhFirebaseCache.firestore = null;
        skhFirebaseCache.functions = null;
        skhFirebaseCache.storage = null;
        skhFirebaseCache.appCheck = null;
        skhFirebaseCache.initialized = false;
        skhFirebaseCache.initializing = false;
    }
};

// Backward compatibility: expose synchronous getters that return promises
window.skhGetFirebaseAuth = () => window.skhFirebase.getAuth();
window.skhGetFirebaseFirestore = () => window.skhFirebase.getFirestore();
window.skhGetFirebaseFunctions = () => window.skhFirebase.getFunctions();
window.skhGetFirebaseAppCheck = () => window.skhFirebase.getAppCheck();

console.log('[SokoHai] Lazy Firebase loader initialized');

export { window.skhFirebase as default };