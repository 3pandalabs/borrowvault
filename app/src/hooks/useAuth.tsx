import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import {
  ApiError,
  friendlyError,
  getMe,
  hasSession,
  login as apiLogin,
  logout as apiLogout,
  setSessionExpiredHandler,
  signup as apiSignup,
} from "../lib/api";
import { setDisplayTimezone } from "../lib/format";
import { registerForPush, unregisterForPush } from "../lib/push";
import { countryOf, setCopyCountry } from "../lib/terms";
import type { Country, Membership, User } from "../lib/types";

type AuthContextValue = {
  user: User | null;
  memberships: Membership[];
  approved: Membership[];
  /** Whose words and money to use: the society's country, else the phone's, else the device clock's. */
  country: Country;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (input: { email: string; password: string; displayName: string; phone: string }) => Promise<{
    error: string | null;
  }>;
  signOut: () => Promise<void>;
  /** Re-fetch GET /me (memberships, trust, upiVpa). */
  refresh: () => Promise<void>;
  setUser: (u: User) => void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const me = await getMe();
      setUser(me.user);
      setMemberships(me.memberships);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setMemberships([]);
      }
      // offline: keep what we have
    }
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      setMemberships([]);
    });
    (async () => {
      if (await hasSession()) await refresh();
      setIsLoading(false);
    })();
    return () => setSessionExpiredHandler(null);
  }, [refresh]);

  // Unverified email: re-fetch /me whenever the app comes back to the foreground,
  // so the "Verify your email" banner clears after the link is opened in the browser.
  const unverified = user ? !user.emailVerified : false;
  useEffect(() => {
    if (!unverified) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => sub.remove();
  }, [unverified, refresh]);

  // App start (session restored) and every sign-in: (re)register this device for push.
  const userId = user?.id;
  useEffect(() => {
    if (userId) void registerForPush(userId);
  }, [userId]);

  async function signIn(email: string, password: string) {
    try {
      await apiLogin(email.trim(), password);
      await refresh();
      return { error: null };
    } catch (err) {
      return { error: friendlyError(err) };
    }
  }

  async function signUp(input: { email: string; password: string; displayName: string; phone: string }) {
    try {
      await apiSignup(input);
      await refresh();
      return { error: null };
    } catch (err) {
      return { error: friendlyError(err) };
    }
  }

  async function signOut() {
    // Before logout, while the access token still works: stop pushes to this device.
    await unregisterForPush();
    await apiLogout();
    setUser(null);
    setMemberships([]);
  }

  const approved = memberships.filter((m) => m.status === "approved");
  const country = countryOf(memberships, user?.phone);
  // Before the children render, so their copy and times are right on the first paint.
  setCopyCountry(country);
  setDisplayTimezone(approved[0]?.timezone ?? memberships[0]?.timezone ?? (country === "US" ? "America/New_York" : "Asia/Kolkata"));

  return (
    <AuthContext.Provider
      value={{ user, memberships, approved, country, isLoading, signIn, signUp, signOut, refresh, setUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
