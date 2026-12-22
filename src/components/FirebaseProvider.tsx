import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { collection, doc, limit, onSnapshot, query, where } from "firebase/firestore";
import { toast } from "sonner";
import {
  getCachedCalendarToken,
  getFirebaseClient,
  handleFirestoreError,
  OperationType,
  setCachedCalendarToken,
} from "@/lib/firebase";
import { ensureUserProfile } from "@/lib/tasky-data";
import {
  timestampToMs,
  type ProjectRecord,
  type TaskRecord,
  type ThemePreference,
  type UserProfile,
} from "@/lib/tasky-types";

interface FirebaseContextValue {
  authReady: boolean;
  dataLoading: boolean;
  user: User | null;
  profile: UserProfile | null;
  projects: ProjectRecord[];
  tasks: TaskRecord[];
  theme: ThemePreference;
  resolvedTheme: "light" | "dark";
  setThemeLocal: (theme: ThemePreference) => void;
  calendarToken: string | null;
  connectGoogleCalendar: () => Promise<string | null>;
  clearCalendarToken: () => void;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  signingIn: boolean;
  syncError: string | null;
  clearSyncError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function applyThemeClass(theme: ThemePreference): "light" | "dark" {
  if (typeof window === "undefined") return "dark";
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolved: "light" | "dark" =
    theme === "system" ? (prefersDark ? "dark" : "light") : theme;
  const root = document.documentElement;
  root.setAttribute("data-theme", resolved);
  if (resolved === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", resolved === "dark" ? "#050c07" : "#f3f5ee");
  }
  return resolved;
}

const THEME_STORAGE_KEY = "tasky_theme_pref";

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [calendarToken, setCalendarToken] = useState<string | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [theme, setTheme] = useState<ThemePreference>(() => {
    if (typeof window === "undefined") return "dark";
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark" || saved === "system") return saved;
    } catch {
      // Ignore storage failures
    }
    return "dark";
  });

  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("dark");

  const setThemeLocal = useCallback((next: ThemePreference) => {
    setTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures
    }
  }, []);

  useEffect(() => {
    setResolvedTheme(applyThemeClass(theme));
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => setResolvedTheme(applyThemeClass("system"));
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, [theme]);

  useEffect(() => {
    const client = getFirebaseClient();
    if (!client) {
      setAuthReady(true);
      return;
    }
    const unsubscribe = onAuthStateChanged(client.auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setProjects([]);
        setTasks([]);
        setCalendarToken(null);
        setCachedCalendarToken(null);
        setDataLoading(false);
        setSyncError(null);
      } else {
        setCalendarToken(getCachedCalendarToken());
      }
    });
    return unsubscribe;
  }, []);

  const uid = user?.uid ?? null;
  const userEmail = user?.email ?? "";
  const userDisplayName = user?.displayName ?? "";

  useEffect(() => {
    if (!authReady || !uid) return;
    const client = getFirebaseClient();
    if (!client) return;

    let cancelled = false;
    setDataLoading(true);
    setSyncError(null);

    let profileLoaded = false;
    let projectsLoaded = false;
    let tasksLoaded = false;

    const markLoaded = () => {
      if (!cancelled && profileLoaded && projectsLoaded && tasksLoaded) {
        setDataLoading(false);
      }
    };

    void ensureUserProfile(uid, userEmail, userDisplayName).catch((error) => {
      if (!cancelled) {
        const message = error instanceof Error ? error.message : String(error);
        setSyncError(message);
        setDataLoading(false);
      }
    });

    const unsubProfile = onSnapshot(
      doc(client.db, "users", uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          if (data.theme === "light" || data.theme === "dark" || data.theme === "system") {
            setThemeLocal(data.theme);
          }
        }
        profileLoaded = true;
        markLoaded();
      },
      (error) => {
        profileLoaded = true;
        markLoaded();
        if (error.message.includes("Quota exceeded")) {
          setSyncError("Limite diário gratuito do Firestore atingido.");
          return;
        }
        try {
          handleFirestoreError(error, OperationType.GET, `users/${uid}`);
        } catch (wrapped) {
          setSyncError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      },
    );

    const projectsQuery = query(
      collection(client.db, "projects"),
      where("ownerId", "==", uid),
      limit(50),
    );
    const unsubProjects = onSnapshot(
      projectsQuery,
      (snapshot) => {
        const next: ProjectRecord[] = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<ProjectRecord, "id">),
        }));
        next.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
        setProjects(next);
        projectsLoaded = true;
        markLoaded();
      },
      (error) => {
        projectsLoaded = true;
        markLoaded();
        if (error.message.includes("Quota exceeded")) {
          setSyncError("Limite diário gratuito do Firestore atingido.");
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, "projects");
        } catch (wrapped) {
          setSyncError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      },
    );

    const tasksQuery = query(
      collection(client.db, "tasks"),
      where("ownerId", "==", uid),
      limit(200),
    );
    const unsubTasks = onSnapshot(
      tasksQuery,
      (snapshot) => {
        const next: TaskRecord[] = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<TaskRecord, "id">),
        }));
        next.sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
        setTasks(next);
        tasksLoaded = true;
        markLoaded();
      },
      (error) => {
        tasksLoaded = true;
        markLoaded();
        if (error.message.includes("Quota exceeded")) {
          setSyncError("Limite diário gratuito do Firestore atingido.");
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, "tasks");
        } catch (wrapped) {
          setSyncError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      },
    );

    return () => {
      cancelled = true;
      unsubProfile();
      unsubProjects();
      unsubTasks();
    };
  }, [authReady, uid, userEmail, userDisplayName, setThemeLocal]);

  const clearCalendarToken = useCallback(() => {
    setCachedCalendarToken(null);
    setCalendarToken(null);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const client = getFirebaseClient();
    if (!client) return;
    setSigningIn(true);
    try {
      const result = await signInWithPopup(client.auth, client.googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        setCachedCalendarToken(credential.accessToken);
        setCalendarToken(credential.accessToken);
      }
      toast.success("Sessão iniciada com sucesso.");
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes("popup-closed-by-user")) {
        return;
      }
      toast.error("Não foi possível entrar com o Google. Tente novamente.");
      console.error("Google sign-in error:", error);
    } finally {
      setSigningIn(false);
    }
  }, []);

  const connectGoogleCalendar = useCallback(async (): Promise<string | null> => {
    const client = getFirebaseClient();
    if (!client) return null;
    setSigningIn(true);
    try {
      const result = await signInWithPopup(client.auth, client.googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = credential?.accessToken ?? null;
      if (token) {
        setCachedCalendarToken(token);
        setCalendarToken(token);
        toast.success("Google Calendar conectado!");
      }
      return token;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (!msg.includes("popup-closed-by-user")) {
        toast.error("Não foi possível conectar ao Google Calendar.");
      }
      return null;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    const client = getFirebaseClient();
    if (!client) return;
    try {
      setCachedCalendarToken(null);
      setCalendarToken(null);
      await signOut(client.auth);
      toast.success("Você saiu da sua conta.");
    } catch (error) {
      toast.error("Não foi possível encerrar a sessão.");
      console.error("Sign out error:", error);
    }
  }, []);

  const clearSyncError = useCallback(() => setSyncError(null), []);

  const value = useMemo<FirebaseContextValue>(
    () => ({
      authReady,
      dataLoading,
      user,
      profile,
      projects,
      tasks,
      theme,
      resolvedTheme,
      setThemeLocal,
      calendarToken,
      connectGoogleCalendar,
      clearCalendarToken,
      signInWithGoogle,
      signOutUser,
      signingIn,
      syncError,
      clearSyncError,
    }),
    [
      authReady,
      dataLoading,
      user,
      profile,
      projects,
      tasks,
      theme,
      resolvedTheme,
      setThemeLocal,
      calendarToken,
      connectGoogleCalendar,
      clearCalendarToken,
      signInWithGoogle,
      signOutUser,
      signingIn,
      syncError,
      clearSyncError,
    ],
  );

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
}

export function useFirebase() {
  const context = useContext(FirebaseContext);
  if (!context) {
    throw new Error("useFirebase deve ser usado dentro de FirebaseProvider.");
  }
  return context;
}
