import { initializeApp } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, GoogleAuthProvider, signInWithRedirect, getRedirectResult } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyC8cJ_CavNj-4lIGR--r8PFUFsegDZZ8Ds",
  authDomain: "dadosdobanco.firebaseapp.com",
  projectId: "dadosdobanco",
  storageBucket: "dadosdobanco.firebasestorage.app",
  messagingSenderId: "193046774163",
  appId: "1:193046774163:web:de95a7fc16fdf845926866"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

window.FirebaseAuth = {
  login: async (email, password) => {
    return await signInWithEmailAndPassword(auth, email, password);
  },
  register: async (email, password) => {
    return await createUserWithEmailAndPassword(auth, email, password);
  },
  loginWithGoogle: async () => {
    const provider = new GoogleAuthProvider();
    await signInWithRedirect(auth, provider);
  },
  logout: async () => {
    return await signOut(auth);
  },
  saveData: async (uid, stateData) => {
    await setDoc(doc(db, "users", uid), stateData);
  },
  loadData: async (uid) => {
    const d = await getDoc(doc(db, "users", uid));
    if (d.exists()) return d.data();
    return null;
  }
};

// Auth State Observer
onAuthStateChanged(auth, (user) => {
  if (window.handleAuthStateChange) {
    window.handleAuthStateChange(user);
  }
});

// Captura erros no retorno da página do Google
getRedirectResult(auth).catch((error) => {
  console.error("Erro no retorno do Google:", error);
  const errContainer = document.getElementById('authError');
  if (errContainer) {
    errContainer.textContent = `Erro Firebase Redirect: ${error.message || error.code}`;
    errContainer.style.display = 'block';
  }
});
