import { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import logoUrl from '../../assets/logo.webp';
const navigation = [
  ['ホーム', '/'],
  ['キャラクター一覧', '/characters'],
  ['敵キャラ一覧', '/enemies'],
  ['所持キャラ管理', '/owned'],
  ['編成シミュレーター', '/formations'],
  ['設定', '/settings'],
  ['ログイン', '/login'],
];
export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const menuTitleRef = useRef<HTMLHeadingElement>(null);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const update = () => {
      setOpen(false);
      setDesktop(media.matches);
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (!desktop || !open) return;
    const closeOutside = (event: Event) => {
      const target = event.target as Node;
      if (!dropdownRef.current?.contains(target) && !menuButtonRef.current?.contains(target))
        setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        menuButtonRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [desktop, open]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (desktop) {
      dialog.close();
      return;
    }
    if (open) {
      dialog.showModal();
      menuTitleRef.current?.focus({ preventScroll: true });
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = previousOverflow;
      };
    }
    const timeout = window.setTimeout(() => dialog.close(), 220);
    return () => window.clearTimeout(timeout);
  }, [open, desktop]);
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link to="/" className="brand">
          <span className="logo" aria-hidden="true">
            <img src={logoUrl} alt="" width={54} height={54} />
          </span>
          <span>
            <strong>Battle Cats Simulator</strong>
            <small>にゃんこ大戦争 シミュレーター</small>
          </span>
        </Link>
        <button
          ref={menuButtonRef}
          className="menu-button"
          aria-label="メニュー"
          aria-expanded={open}
          aria-controls={desktop ? 'desktop-menu' : 'site-menu'}
          aria-haspopup={desktop ? undefined : 'dialog'}
          onClick={() => setOpen((previous) => !previous)}
        >
          ☰
        </button>
        {desktop && open && (
          <div ref={dropdownRef} id="desktop-menu" className="menu-dropdown">
            <nav aria-label="メインメニュー">
              {navigation.map(([label, path]) => (
                <NavLink key={path} to={path} end={path === '/'} onClick={() => setOpen(false)}>
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
          </div>
        )}
      </div>
      <dialog
        ref={dialogRef}
        id="site-menu"
        className="menu-drawer"
        data-open={open}
        aria-labelledby="menu-title"
        onCancel={(event) => {
          event.preventDefault();
          setOpen(false);
        }}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}
      >
        <div className="menu-drawer-panel">
          <div className="menu-drawer-heading">
            <h2 ref={menuTitleRef} id="menu-title" className="menu-drawer-title" tabIndex={-1}>
              メニュー
            </h2>
            <button
              className="menu-close"
              aria-label="メニューを閉じる"
              onClick={() => setOpen(false)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="m6 6 12 12M18 6 6 18"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
          <nav aria-label="メインメニュー">
            {navigation.map(([label, path]) => (
              <NavLink key={path} to={path} end={path === '/'} onClick={() => setOpen(false)}>
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
          <p className="menu-drawer-footer">Battle Cats Simulator</p>
        </div>
      </dialog>
    </header>
  );
}
