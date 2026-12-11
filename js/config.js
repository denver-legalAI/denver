// Configuración del despliegue real. Si FIREBASE es null, DENVER corre en modo demo (datos ficticios en el navegador).
// La configuración web de Firebase no es secreta: la seguridad la dan las reglas de Firestore (firestore.rules).
// Con ?demo en la URL, DENVER abre el modo demo (datos ficticios, sin cuenta) aunque haya nube configurada.
const DEMO = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');
export const FIREBASE = DEMO ? null : {
  apiKey: 'AIzaSyB_tYBeUK10R5B0frvpTfuaUbjVlrTMVIs',
  authDomain: 'denver-despacho.firebaseapp.com',
  projectId: 'denver-despacho',
  storageBucket: 'denver-despacho.firebasestorage.app',
  messagingSenderId: '486911948400',
  appId: '1:486911948400:web:07aac0a962913378aba6b5'
};

// Client ID de OAuth (tipo "Aplicación web") del mismo proyecto de Google Cloud, para Calendar, Meet, Drive, Docs y Sheets.
export const GOOGLE_CLIENT_ID = '486911948400-3vmrp4pfmju7cs6k479dr5rlr8om9222.apps.googleusercontent.com'; // público: ID de cliente OAuth web del proyecto

// Dominio interno para cuentas con nombre de usuario (no recibe correos): "mgarcia" → mgarcia@denver.invalid
export const DOMINIO_USUARIOS = 'denver.invalid';
