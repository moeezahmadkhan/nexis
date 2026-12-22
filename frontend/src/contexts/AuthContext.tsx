// src/contexts/AuthContext.tsx
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  ReactNode,
} from 'react';
import { authService } from '../services/authService';
import { STORAGE } from '../services/api';
import type { User, StartupRoleType, InvestorRoleType } from '../types/user';
import { UserRole } from '../types/user';
import { dealService } from '../services/dealService';
import { claimFounderInvite } from '../services/pitchDeckService';

const LOGOUT_EVENT_KEY = 'app-logout-event';

type RoleTags = {
  isAdmin: boolean;
  isStartup: boolean;
  isInvestor: boolean;
  isConnector: boolean;
  isFounder: boolean;
};

type AuthContextType = {
  user: User | null;
  token: string | null;
  initializing: boolean;
  adoptTokenSession: (t: string) => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  logout: () => void;
  refreshMe: () => Promise<void>;
  getRedirectPath: (u?: User | null) => string; // single sync API you can keep using
  roleTags: RoleTags;
};

const EXPIRY_KEY = `${STORAGE.TOKEN_EXP}`;
const AuthContext = createContext<AuthContextType | undefined>(undefined);

// ---- helpers ----
const now = () => Date.now();
const ONE_WEEK = 7 * 24 * 60 * 60 * 1000;

const isExpired = () => {
  const exp = localStorage.getItem(EXPIRY_KEY);
  return !exp || now() > Number(exp);
};

export const deriveRoleTags = (user: User | null): RoleTags => {
  const roles = new Set<UserRole>(user?.roles ?? []);

  // Look up role_types via enum keys
  const types = (role: UserRole) =>
    new Set((user?.role_types?.[role] ?? []) as string[]);

  const startupTypes = types(UserRole.STARTUP) as Set<StartupRoleType>;
  const investorTypes = types(UserRole.INVESTOR) as Set<InvestorRoleType>;

  return {
    isAdmin: roles.has(UserRole.ADMIN),
    isStartup: roles.has(UserRole.STARTUP),
    isInvestor: roles.has(UserRole.INVESTOR),
    isConnector: roles.has(UserRole.CONNECTOR),
    isFounder: startupTypes.has('founder'), // StartupRoleType union still 'founder'
  };
};

/**
 * Baseline redirect (used only when we truly can't determine founder's deal count).
 * We try to never rely on this for founders by holding `initializing` until ready.
 */
const baseRedirectByRole = (u: User | null, tags: RoleTags): string => {
  if (!u) return '/login';
  if (tags.isAdmin) return '/analytics';
  if (tags.isStartup) {
    // Fallback for startup (non-founder) or unknown founder state
    return '/deals';
  }
  if (tags.isInvestor || tags.isConnector) return '/deals';
  return '/deals';
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(() => {
    // Only hydrate user if a token also exists — if token was cleared by logout,
    // treat any stale STORAGE.USER as unauthenticated.
    if (!localStorage.getItem(STORAGE.TOKEN)) return null;
    const raw = localStorage.getItem(STORAGE.USER);
    try { return raw ? (JSON.parse(raw) as User) : null; } catch { return null; }
  });

  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(STORAGE.TOKEN)
  );

  const [initializing, setInitializing] = useState(true);

  // Tri-state: null = unknown/pending, true/false = computed
  const [founderHasDeals, setFounderHasDeals] = useState<boolean | null>(null);

  const roleTags = useMemo(() => deriveRoleTags(user), [user]);

  const logout = async () => {
    try {
      // await api('/auth/logout', { method: 'POST' }).catch(() => {});
    } finally {
      setUser(null);
      setToken(null);
      setFounderHasDeals(null);
      [STORAGE.USER, STORAGE.TOKEN, EXPIRY_KEY].forEach((k) => localStorage.removeItem(k));
      try { (window as any).google?.accounts?.id?.disableAutoSelect?.(); } catch { }
      localStorage.setItem(LOGOUT_EVENT_KEY, String(Date.now()));
    }
  };


  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOGOUT_EVENT_KEY) {
        setUser(null);
        setToken(null);
        setFounderHasDeals(null);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const persistSession = (t: string, u: User) => {
    const exp = now() + ONE_WEEK;
    localStorage.setItem(STORAGE.TOKEN, t);
    localStorage.setItem(EXPIRY_KEY, String(exp));
    localStorage.setItem(STORAGE.USER, JSON.stringify(u));
    setToken(t);
    setUser(u);
  };

  const computeFounderHasDeals = async (u: User | null, force = false) => {
    if (!u) {
      setFounderHasDeals(null);
      return;
    }
    const tags = deriveRoleTags(u);
    if (!(tags.isStartup && tags.isFounder)) {
      setFounderHasDeals(null); // not a founder — not applicable
      return;
    }
    if (!force && founderHasDeals !== null) {
      return; // already known
    }
    try {
      const rows = await dealService.getDealsByUser(u.id);
      setFounderHasDeals(rows.length > 0);
    } catch (e) {
      console.warn('[Auth] failed to fetch deals for founder:', e);
      // Conservative default: treat as no deals; you can flip this if preferred.
      setFounderHasDeals(false);
    }
  };

  const adoptTokenSession = async (t: string) => {
    // hydrate user with the provided token
    const fresh = await authService.meWithToken(t);
    persistSession(t, fresh as User);
  };

  const refreshMe = async () => {
    // Always read from localStorage (ground truth), not the potentially-stale React state closure.
    const t = localStorage.getItem(STORAGE.TOKEN);
    if (!t) return;
    try {
      const fresh = await authService.meWithToken(t);  // <- use explicit token
      // Guard: if the token was cleared while the request was in-flight (e.g. user logged out),
      // discard the result instead of restoring the user.
      if (!localStorage.getItem(STORAGE.TOKEN)) return;
      localStorage.setItem(STORAGE.USER, JSON.stringify(fresh));
      localStorage.setItem(EXPIRY_KEY, String(now() + ONE_WEEK));
      setUser(fresh);
      // On general refreshes (focus, etc), only compute if we don't know yet
      await computeFounderHasDeals(fresh, false);
    } catch (err: any) {
      const status = err?.status;
      // Only force logout on clear auth failures; keep the session for
      // transient/network issues so we don't bounce users to /login mid-flow.
      if (status === 401 || status === 403) {
        await logout();
      } else {
        // eslint-disable-next-line no-console
        console.warn('[Auth] refreshMe failed; keeping existing session:', err);
      }
    }
  };

  // ---- App start: hydrate (robust to missing/old expiry) ----
  useEffect(() => {
    (async () => {
      try {
        const storedToken = localStorage.getItem(STORAGE.TOKEN);
        if (!storedToken) {
          // Purge any stale user/expiry data left from an incomplete logout
          // (e.g. refreshMe wrote STORAGE.USER back after the token was cleared).
          setUser(null);
          [STORAGE.USER, EXPIRY_KEY].forEach((k) => localStorage.removeItem(k));
          setInitializing(false);
          return;
        }

        if (isExpired()) {
          // hydrate using the stored token explicitly
          await adoptTokenSession(storedToken);
        } else {
          setToken(storedToken); // make sure api client sees it
          const fresh = await authService.meWithToken(storedToken);
          localStorage.setItem(STORAGE.USER, JSON.stringify(fresh));
          localStorage.setItem(EXPIRY_KEY, String(now() + ONE_WEEK));
          setUser(fresh);
          // IMPORTANT: for founders, compute "has deals" BEFORE ending initializing
          await computeFounderHasDeals(fresh, true);
        }
      } catch (err: any) {
        const status = err?.status;
        // eslint-disable-next-line no-console
        console.error('[Auth] init failed:', err);
        // Only clear the session on definite auth failures. For network /
        // transient errors we keep whatever session we had so the user
        // isn't kicked out unexpectedly.
        if (status === 401 || status === 403) {
          await logout();
        }
      } finally {
        setInitializing(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-sync when tab gains focus
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        refreshMe().catch(() => void 0);
      }
    };
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('focus', onFocus);
    };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  // Whenever the user changes and they are a founder, (re)compute "has deals" once and cache it.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!user) {
        setFounderHasDeals(null);
        return;
      }
      const tags = deriveRoleTags(user);
      if (!(tags.isStartup && tags.isFounder)) {
        setFounderHasDeals(null);
        return;
      }
      try {
        const rows = await dealService.getDealsByUser(user.id);
        if (!cancelled) setFounderHasDeals(rows.length > 0);
      } catch (e) {
        console.warn('[Auth] failed to fetch deals for founder:', e);
        if (!cancelled) setFounderHasDeals(false); // safe fallback
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  // 🚀 GLOBAL INVITE CLAIM: if a user is logged in and we have a token stashed
  useEffect(() => {
    if (!user || initializing) return;
    const inviteToken = localStorage.getItem('dx.inviteToken');
    if (!inviteToken) return;

    (async () => {
      try {
        console.log('[Auth] Found stashed invite token, claiming...');
        await claimFounderInvite(inviteToken, localStorage.getItem('dx.inviteDeck') ?? undefined);
        localStorage.removeItem('dx.inviteToken');
        localStorage.removeItem('dx.inviteDeck');
        // Refresh me to get the new STARTUP role immediately
        await refreshMe();
      } catch (e) {
        console.error('[Auth] Failed to claim stashed invite:', e);
        // Remove anyway if it's invalid/expired to avoid infinite retry loops
        localStorage.removeItem('dx.inviteToken');
        localStorage.removeItem('dx.inviteDeck');
      }
    })();
  }, [user?.id, initializing]);

  const login = async (email: string, password: string): Promise<User> => {
    const { token, user: thin } = await authService.login(email, password);
    if (!token) throw new Error('No token returned from server');

    localStorage.setItem(STORAGE.TOKEN, token);
    const fresh = await authService.me().catch(async () => {
      if (!thin?.id) throw new Error('Cannot hydrate user (no id)');
      return authService.getUserById(thin.id);
    });

    persistSession(token, fresh);

    // Warm the founderHasDeals cache right after login (synchronously before caller renders).
    try {
      await computeFounderHasDeals(fresh, true);
    } catch {
      // already handled inside computeFounderHasDeals
    }

    return fresh;
  };

  /**
   * Single sync redirect function (smart for founders).
   * Because we hold `initializing` until founderHasDeals is known (for founders),
   * this can safely return a final string used by <Navigate to={getRedirectPath()} />.
   */
  const getRedirectPath = (u?: User | null): string => {
    const target = u ?? user;
    const tags = deriveRoleTags(target ?? null);

    if (!target) return '/login';

    // Admins first — keep them in admin land
    if (tags.isAdmin) {
      return '/stats';
    }

    // If they have no roles at all, they MUST go through role selection (step 2)
    if (target.onboarding_completed === false && (!target.roles || target.roles.length === 0)) {
      return '/signup?step=2';
    }

    if (tags.isStartup) {
      if (tags.isFounder) {
        // At this point, initializing will be true until this value is resolved.
        if (founderHasDeals === true) return '/deals';
        if (founderHasDeals === false) return '/deals/new';
        // Shouldn't happen because we gate on `initializing`, but fall back safely:
        return '/deals/new';
      }
      return '/deals';
    }

    if (tags.isInvestor || tags.isConnector) return '/deals';
    return '/deals';
  };

  const value: AuthContextType = {
    user,
    token,
    initializing,
    adoptTokenSession,
    login,
    logout,
    refreshMe,
    getRedirectPath, // the only redirect helper you need to call
    roleTags,
  };

  return (
    <AuthContext.Provider value={value}>
      {initializing ? (
        <div style={{ textAlign: 'center', marginTop: 80 }}>Loading…</div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
};
