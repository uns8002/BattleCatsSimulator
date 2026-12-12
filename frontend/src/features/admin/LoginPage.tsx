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
      setMessage(
        method === 'POST'
          ? '編集モードを解除しました。有効期限は4時間です。'
          : '編集モードを終了しました。',
      );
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
            <p>編集モードが有効です。キャラクター詳細から登録内容を編集できます。</p>
            <Link className="button" to="/characters">
              キャラクター一覧へ
            </Link>{' '}
            <button disabled={busy} onClick={() => void change('DELETE')}>
              編集モード終了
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
                <p>管理者キーを入力すると、このブラウザーで4時間、登録内容を編集できます。</p>
                {session.loading ? (
                  <p role="status">確認中です。</p>
                ) : !session.available ? (
                  <p>管理者機能は現在利用できません。</p>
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
                      {busy ? '確認中…' : '編集モードを解除'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </>
        )}
        {session.local && <p className="muted">ローカル開発環境では編集機能が有効です。</p>}
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
      </div>
    </section>
  );
}
