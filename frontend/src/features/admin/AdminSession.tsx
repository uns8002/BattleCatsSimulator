import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';

type Session = { can_edit: boolean; authenticated: boolean; available: boolean; local: boolean };
const locked: Session = { can_edit: false, authenticated: false, available: false, local: false };
const Context = createContext({ ...locked, loading: true, refresh: async () => {} });
export function AdminSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(locked);
  const [loading, setLoading] = useState(true);
  const { pathname } = useLocation();
  const requestId = useRef(0);
  async function refresh() {
    const id = ++requestId.current;
    try {
      const response = await fetch('/api/admin/session', { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const next = await response.json();
      if (id === requestId.current) setSession(next);
    } catch {
      if (id === requestId.current) setSession(locked);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, [pathname]);
  useEffect(() => {
    const onFocus = () => {
      void refresh();
    };
    window.addEventListener('focus', onFocus);
    const timer = window.setInterval(onFocus, 60_000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(timer);
    };
  }, []);
  return <Context.Provider value={{ ...session, loading, refresh }}>{children}</Context.Provider>;
}
export const useAdminSession = () => useContext(Context);
export function RequireEditor({ children }: { children: ReactNode }) {
  const session = useAdminSession();
  const [admitted, setAdmitted] = useState(false);
  useEffect(() => {
    if (session.can_edit) setAdmitted(true);
  }, [session.can_edit]);
  if (session.loading) return <p role="status">編集権限を確認中です。</p>;
  if (!session.can_edit && !admitted)
    return (
      <section className="card standalone">
        <h1>管理者認証が必要です</h1>
        <p>ログイン画面から編集モードを解除してください。</p>
        <Link to="/login">ログイン画面へ</Link>
      </section>
    );
  // Preserve unsaved form state if the cookie expires or a status request fails.
  // The server still checks authorization on every read/write.
  return (
    <>
      {!session.can_edit && (
        <p role="alert">
          編集権限を確認できません。入力内容は保持しています。別タブの
          <Link to="/login" target="_blank" rel="noopener noreferrer">
            ログイン画面
          </Link>
          で再認証してから保存してください。
        </p>
      )}
      {children}
    </>
  );
}
