import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, set, get, update, onValue, remove } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

// Keep your Firebase config here (Firebase Console > Project settings > Your apps)
export const firebaseConfig = {
  apiKey: "AIzaSyCvyaoU9_ukGTujOmaQB8xqjY8ux9JwO_U",
  authDomain: "friends-games-48059.firebaseapp.com",
  databaseURL: "https://friends-games-48059-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "friends-games-48059",
  appId: "1:461452065271:web:e374268171199111c016f2"
};

export const isConfigured = !firebaseConfig.databaseURL.startsWith("PASTE");

let db = null;
let initError = null;

if (isConfigured) {
  try {
    db = getDatabase(initializeApp(firebaseConfig));
  } catch (err) {
    initError = err;
  }
}

export { db, initError, ref, set, get, update, onValue, remove };

export function roomRef(code, path = "") {
  if (!db) throw new Error("Firebase database is not initialized.");
  return ref(db, "rooms/" + code + (path ? "/" + path : ""));
}
