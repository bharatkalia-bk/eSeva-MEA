import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import type { Me, Role } from '@eseva/shared';
import { ApiError, get, lastServerContact, post, refreshSession, setSessionEndedHandler } from '../api/client';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

type AuthState = {
  me: Me | null;
  loading: boolean;
  /** Re-reads /me after login */
  reload: () => Promise<Me | null>;
  logout: (reason?: 'expired') => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

/** Session idle timeout (PRD §4.4) – keep in step with SESSION_IDLE_MINUTES on the API. */
const IDLE_MINUTES = Number(import.meta.env.VITE_SESSION_IDLE_MINUTES ?? 15);
const WARN_SECONDS = 120;

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await get<Me>('/me');
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null;
        throw e;
      }
    },
    staleTime: 60_000,
  });
  const me = meQuery.data ?? null;

  const logout = useCallback(
    async (reason?: 'expired') => {
      await post('/auth/logout').catch(() => undefined);
      qc.clear();
      qc.setQueryData(['me'], null);
      navigate(reason === 'expired' ? '/login?expired=1' : '/login?loggedOut=1', { replace: true });
    },
    [qc, navigate],
  );

  useEffect(() => {
    setSessionEndedHandler(() => {
      if (qc.getQueryData(['me'])) {
        qc.setQueryData(['me'], null);
        navigate('/login?expired=1', { replace: true });
      }
    });
  }, [qc, navigate]);

  const reload = useCallback(async () => {
    const data = await qc.fetchQuery({ queryKey: ['me'], queryFn: () => get<Me>('/me'), staleTime: 0 });
    return data;
  }, [qc]);

  const value = useMemo(() => ({ me, loading: meQuery.isLoading, reload, logout }), [me, meQuery.isLoading, reload, logout]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {me && <IdleTimeout onLogout={logout} />}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}

/**
 * Session timeout [BR-C2-01, BR-C2-02]: after 13 idle minutes a dialog counts down 2:00 with
 * "Stay logged in" and "Log out". Activity keeps the server session alive.
 */
function IdleTimeout({ onLogout }: { onLogout: (reason?: 'expired') => Promise<void> }) {
  const lastActivity = useRef(Date.now());
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    const mark = () => {
      lastActivity.current = Date.now();
    };
    const events = ['mousedown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    const timer = window.setInterval(() => {
      const idle = (Date.now() - lastActivity.current) / 1000;
      const left = Math.ceil(IDLE_MINUTES * 60 - idle);
      if (left <= 0) {
        window.clearInterval(timer);
        void onLogout('expired');
      } else if (left <= WARN_SECONDS) {
        setSecondsLeft(left);
      } else {
        setSecondsLeft(null);
        // Active user with no API calls for 5 minutes (e.g. filling a long form): keep the server session alive
        if (idle < 60 && Date.now() - lastServerContact > 5 * 60_000) void refreshSession();
      }
    }, 1000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, mark));
      window.clearInterval(timer);
    };
  }, [onLogout]);

  const stay = async () => {
    lastActivity.current = Date.now();
    setSecondsLeft(null);
    if (!(await refreshSession())) void onLogout('expired');
  };

  const mm = secondsLeft !== null ? `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}` : '';
  return (
    <Modal
      open={secondsLeft !== null}
      title="Your session is about to end"
      onClose={stay}
      tone="warning"
      footer={
        <>
          <Button variant="secondary" onClick={() => void onLogout()}>
            Log out
          </Button>
          <Button onClick={stay}>Stay logged in</Button>
        </>
      }
    >
      <p>
        For your security, you will be logged out because you have not been active. Your session will end in{' '}
        <strong>
          <span aria-hidden="true">{mm}</span>
          <span className="sr-only">{secondsLeft !== null && secondsLeft % 30 === 0 ? mm : ''}</span>
        </strong>
        .
      </p>
      <p className="sr-only" role="status">
        {secondsLeft === WARN_SECONDS ? 'Your session will end in 2 minutes.' : ''}
      </p>
    </Modal>
  );
}

/** Guards a route: logged in, right role, password changed, and (optionally) profile complete. */
export function RequireAuth({ role, children, allowIncompleteProfile }: { role: Role; children: ReactNode; allowIncompleteProfile?: boolean }) {
  const { me, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p style={{ padding: 28 }} role="status">Loading…</p>;
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (me.mustChangePassword) return <Navigate to="/change-password" replace />;
  if (me.role !== role) return <Navigate to={me.role === 'OFFICER' ? '/officer/dashboard' : '/dashboard'} replace />;
  if (role === 'APPLICANT' && !me.profileComplete && !allowIncompleteProfile) return <Navigate to="/profile/complete" replace />;
  return <>{children}</>;
}
