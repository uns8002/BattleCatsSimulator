export const AD_ID = '73ff6ed74620b1fac30b15ce2cbb8dc7';

export function adMode(): 'off' | 'preview' | 'live' {
  if (import.meta.env.VITE_ADS_ENABLED !== 'true') return 'off';
  if ((import.meta.env.VITE_ADS_PROVIDER ?? 'ninja_admax') !== 'ninja_admax') return 'off';
  if (
    !/iPhone|iPod|Android.*Mobile/i.test(navigator.userAgent) ||
    Math.min(innerWidth, innerHeight) > 767
  )
    return 'off';
  const hostname = location.hostname;
  const local =
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname === '[::1]' ||
    !hostname.includes('.') ||
    /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname);
  if (import.meta.env.DEV || local)
    return import.meta.env.VITE_ADS_PREVIEW === 'true' ? 'preview' : 'off';
  const hosts = (import.meta.env.VITE_ADS_LIVE_HOSTS ?? '')
    .split(',')
    .map((host: string) => host.trim());
  return import.meta.env.PROD && location.protocol === 'https:' && hosts.includes(hostname)
    ? 'live'
    : 'off';
}
