import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, type Auth } from "firebase/auth";
import { doc, getDocFromServer, getFirestore, type Firestore } from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";

export const GOOGLE_CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
] as const;

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let appInstance: FirebaseApp | undefined;
let authInstance: Auth | undefined;
let dbInstance: Firestore | undefined;
let googleProviderInstance: GoogleAuthProvider | undefined;
let connectionTested = false;

// In-memory only OAuth access token cache (never stored in localStorage/sessionStorage).
let cachedCalendarToken: string | null = null;

export function setCachedCalendarToken(token: string | null) {
  cachedCalendarToken = token;
}

export function getCachedCalendarToken(): string | null {
  return cachedCalendarToken;
}

function ensureInitialized() {
  if (typeof window === "undefined") {
    return null;
  }
  if (!appInstance) {
    const existingApp = getApps()[0];
    appInstance = existingApp ?? initializeApp(firebaseConfig);
    authInstance = getAuth(appInstance);
    // CRITICAL: Always pass the provisioned firestoreDatabaseId explicitly.
    dbInstance = getFirestore(appInstance, firebaseConfig.firestoreDatabaseId);
    googleProviderInstance = new GoogleAuthProvider();
    for (const scope of GOOGLE_CALENDAR_SCOPES) {
      googleProviderInstance.addScope(scope);
    }
    googleProviderInstance.setCustomParameters({ prompt: "select_account" });
  }
  if (!connectionTested && dbInstance) {
    connectionTested = true;
    void testConnection(dbInstance);
  }
  return {
    app: appInstance,
    auth: authInstance!,
    db: dbInstance!,
    googleProvider: googleProviderInstance!,
  };
}

async function testConnection(database: Firestore) {
  try {
    await getDocFromServer(doc(database, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Verifique a configuração do Firebase — o cliente está offline.");
    }
  }
}

export function getFirebaseClient() {
  return ensureInitialized();
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const client = getFirebaseClient();
  const currentUser = client?.auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId ?? null,
          email: provider.email ?? null,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
