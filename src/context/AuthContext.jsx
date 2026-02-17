import { createContext, useContext, useEffect, useState } from "react";
import { supabase, isSupabaseConfigured } from "../lib/supabase";

const CACHED_USER_KEY = "flowtrack_user";
const LOCAL_USER_ID = "local-user-id";

function getCachedUser() {
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return { id: data.id, email: data.email ?? "", user_metadata: data.user_metadata ?? {} };
  } catch {
    return null;
  }
}

function setCachedUser(user) {
  if (!user) {
    localStorage.removeItem(CACHED_USER_KEY);
    return;
  }
  localStorage.setItem(
    CACHED_USER_KEY,
    JSON.stringify({
      id: user.id,
      email: user.email ?? "",
      user_metadata: user.user_metadata ?? {},
    })
  );
}

/**
 * Wraps a promise with a timeout. Rejects if promise doesn't resolve within ms.
 * @param {Promise} promise
 * @param {number} ms
 * @returns {Promise}
 */
function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), ms)
    ),
  ]);
}

const AuthContext = createContext({});

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      // Local-only mode: use cached user or fixed local user
      const cached = getCachedUser();
      setUser(cached ?? { id: LOCAL_USER_ID, email: "Local User", user_metadata: { full_name: "Local User" } });
      setLoading(false);
      return;
    }

    // Supabase: get session with timeout, fallback to cached user if offline
    const sessionPromise = supabase.auth.getSession();
    const timeoutMs = 4000; // 4 seconds timeout for offline detection
    
    withTimeout(sessionPromise, timeoutMs)
      .then(({ data: { session } }) => {
        const u = session?.user ?? null;
        setUser(u);
        if (u) setCachedUser(u);
        setLoading(false);
      })
      .catch(() => {
        // Timeout or network error: use cached user if available
        const cached = getCachedUser();
        setUser(cached);
        setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user ?? null;
      setUser(u);
      if (u) setCachedUser(u);
      else setCachedUser(null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signUp = async (email, password) => {
    if (!isSupabaseConfigured || !supabase) {
      const localUser = { id: LOCAL_USER_ID, email: email || "local@flowtrack.app", user_metadata: { full_name: "Local User" } };
      setUser(localUser);
      setCachedUser(localUser);
      return { data: { user: localUser }, error: null };
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: undefined },
    });
    if (error) throw error;
    if (data?.user) setCachedUser(data.user);
    return { data, error };
  };

  const signIn = async (email, password) => {
    if (!isSupabaseConfigured || !supabase) {
      const localUser = { id: LOCAL_USER_ID, email: email || "local@flowtrack.app", user_metadata: { full_name: "Local User" } };
      setUser(localUser);
      setCachedUser(localUser);
      return { data: { user: localUser }, error: null };
    }

    // Offline sign-in: if offline and cached user email matches, use cached user
    // Note: Password is not verified offline - we trust the device's previous successful login
    if (!navigator.onLine) {
      const cached = getCachedUser();
      if (cached && cached.email === email) {
        setUser(cached);
        return { data: { user: cached }, error: null };
      }
      throw new Error("Cannot sign in offline. Connect to the internet or use the account you used on this device.");
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (data?.user) setCachedUser(data.user);
    return { data, error };
  };

  const signOut = async () => {
    setCachedUser(null);
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    }
    setUser(null);
  };

  const refreshSession = async () => {
    if (!isSupabaseConfigured || !supabase) return;
    const { data: { session } } = await supabase.auth.getSession();
    const u = session?.user ?? null;
    setUser(u);
    if (u) setCachedUser(u);
    else setCachedUser(null);
  };

  const value = {
    user: user ?? getCachedUser(),
    loading,
    signUp,
    signIn,
    signOut,
    refreshSession,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
