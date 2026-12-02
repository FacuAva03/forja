// Configuración de Firebase (Consola de Firebase → Configuración del proyecto → Tus apps → Web).
// No es secreta: lo que protege los datos son las reglas de firestore.rules.
// Mientras apiKey esté vacío, la app funciona en modo local: los datos quedan solo en este dispositivo.
export const firebaseConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};
