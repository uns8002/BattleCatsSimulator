import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AD_ID, adMode } from './config';
import { mountNinjaBanner } from './ninjaAdmax';
import './inlineAd.css';

type Props = { ready?: boolean; error?: boolean };

export function InlineAd(props: Props) {
  const { pathname } = useLocation();
  return <PageAd key={pathname} {...props} />;
}

function PageAd({ ready = true, error = false }: Props) {
  const [mode] = useState(adMode);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [fits, setFits] = useState(true);
  const section = useRef<HTMLElement>(null);
  const show = mode !== 'off' && !failed && !error && (ready || started);

  // Keep the slot mounted during filter requests; only the page lifecycle owns it.
  useEffect(() => {
    if (error) setStarted(false);
    else if (ready) setStarted(true);
  }, [ready, error]);
  useLayoutEffect(() => {
    if (!show || mode !== 'live' || !section.current) return;
    // Do not crop or scale the supplied 320px ad on a narrower screen.
    const available = section.current.clientWidth - 16;
    if (available < 320) setFits(false);
  }, [show, mode]);
  useEffect(() => {
    if (!show || !fits || mode !== 'live') return;
    if (!section.current || section.current.clientWidth - 16 < 320) return;
    return mountNinjaBanner(() => setFailed(true));
  }, [show, fits, mode]);

  if (!show || !fits) return null;

  return (
    <section ref={section} className="inline-ad-section" aria-label="広告">
      <div className="inline-ad-area">
        {mode === 'preview' ? (
          <div className="inline-ad-preview" aria-label="配信なしの広告プレビュー">
            広告プレビュー · 320 × 50
          </div>
        ) : (
          <div className="inline-ad-banner">
            <div className="admax-ads" data-admax-id={AD_ID} style={{ display: 'inline-block' }} />
          </div>
        )}
      </div>
    </section>
  );
}
