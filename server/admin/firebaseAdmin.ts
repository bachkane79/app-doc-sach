import { initializeApp, getApps, App } from "firebase-admin/app";
import { getFirestore, Firestore } from "firebase-admin/firestore";
import { getAuth, Auth } from "firebase-admin/auth";
import firebaseConfig from "../../firebase-applet-config.json";

let initializedApp: App | null = null;

export function getFirebaseAdmin(): App {
  if (initializedApp) {
    return initializedApp;
  }

  const projectId = firebaseConfig.projectId || "optimum-charter-f61jg";

  const existingApps = getApps();
  if (existingApps.length === 0) {
    initializedApp = initializeApp({
      projectId,
      storageBucket: `${projectId}.firebasestorage.app`,
    });
  } else {
    initializedApp = existingApps[0]!;
  }

  return initializedApp;
}

export function getAdminFirestore(): Firestore {
  const app = getFirebaseAdmin();
  const databaseId = firebaseConfig.firestoreDatabaseId || "(default)";

  if (databaseId && databaseId !== "(default)") {
    return getFirestore(app, databaseId);
  }
  return getFirestore(app);
}

export function getAdminAuth(): Auth {
  const app = getFirebaseAdmin();
  return getAuth(app);
}
