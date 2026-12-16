import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAdminSession } from './AdminSession';
import './LoginPage.css';

export function LoginPage() {
  const session = useAdminSession();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function change(method: 'POST' | 'DELETE') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/session', {
        method,
        headers: { 'Content-Type': 'application/json', 'X-Character-Editor': '1' },
        body: JSON.stringify(method === 'POST' ? { key } : {}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? '操作に失敗しました。');
      await session.refresh();
      setMessage(method === 'DELETE' ? '管理者ログアウトしました。' : '');
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : '通信に失敗しました。');
    } finally {
      setKey('');
      setBusy(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void change('POST');
  }
  return (
    <section className="card standalone login-page">
      <h1>ログイン</h1>
      <p className="muted">一般ユーザー向けのログイン機能は準備中です。</p>
      <Link to="/characters/138">キャラクター詳細へ</Link>
      <div className="admin-entry">
        {session.authenticated ? (
          <>
            <h2>管理者用</h2>
            <Link className="button" to="/characters">
              キャラクター一覧へ
            </Link>{' '}
            <button disabled={busy} onClick={() => void change('DELETE')}>
              管理者ログアウト
            </button>
          </>
        ) : (
          <>
            <button
              aria-expanded={open}
              aria-controls="admin-unlock"
              onClick={() => {
                setOpen(!open);
                setKey('');
                setError('');
              }}
            >
              管理者用
            </button>
            {open && (
              <div id="admin-unlock">
                {session.loading ? (
                  <p role="status">確認中です。</p>
                ) : (
                  <form onSubmit={submit}>
                    <label htmlFor="admin-key">管理者キー</label>
                    <input
                      id="admin-key"
                      type="password"
                      autoComplete="current-password"
                      required
                      maxLength={1024}
                      value={key}
                      onChange={(e) => setKey(e.target.value)}
                      disabled={busy}
                    />
                    <button type="submit" disabled={busy || !key}>
                      {busy ? '確認中…' : '管理者ログイン'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
      </div>
    </section>
  );
}
