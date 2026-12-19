const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function isValidHttpUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  const host = parsed.hostname;
  if (!host) return false;
  if (host === 'localhost') return true;
  if (host.startsWith('[') && host.endsWith(']')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;

  if (!host.includes('.') || host.startsWith('.') || host.endsWith('.')) {
    return false;
  }
  return true;
}

export function getDisplayHost(shortUrl) {
  if (shortUrl) {
    try {
      return new URL(shortUrl).host;
    } catch {
      // fall through
    }
  }
  if (typeof window !== 'undefined' && window.location.host) {
    return window.location.port === '5173' ? 'localhost:3000' : window.location.host;
  }
  return 'localhost:3000';
}

export function formatDisplayUrl(item) {
  if (!item) return '';
  if (item.shortUrl) {
    return item.shortUrl.replace(/^https?:\/\//, '');
  }
  return `${getDisplayHost()}/${item.shortCode}`;
}

export function getLinkStatus(item) {
  if (item && item.status) return item.status;
  if (!item || !item.expiresAt) return 'active';
  const diff = new Date(item.expiresAt).getTime() - Date.now();
  if (diff <= 0) return 'expired';
  if (diff <= DAY_MS) return 'expiring';
  return 'active';
}

export function formatExpiryCountdown(item) {
  if (!item || !item.expiresAt) return 'Never';
  const diff = new Date(item.expiresAt).getTime() - Date.now();
  if (diff <= 0) {
    const agoDays = Math.max(1, Math.floor(Math.abs(diff) / DAY_MS));
    return `Expired ${agoDays}d ago`;
  }
  const hours = Math.floor(diff / HOUR_MS);
  if (hours < 1) {
    const mins = Math.max(1, Math.floor(diff / 60000));
    return `${mins}m left`;
  }
  if (hours < 24) return `${hours}h left`;
  return `${Math.floor(hours / 24)}d left`;
}

export function toDatetimeLocal(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function buildSparklinePoints(values = []) {
  const arr = Array.isArray(values) && values.length === 7 ? values : [0, 0, 0, 0, 0, 0, 0];
  const max = Math.max(1, ...arr);
  return arr
    .map((v, i) => `${i * 7 + 1},${13 - Math.round((v / max) * 11)}`)
    .join(' ');
}

export async function copyToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to legacy textarea copy
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

export function computeExpiresAtFromPreset(preset, customValue) {
  if (preset === '24h') return new Date(Date.now() + 24 * HOUR_MS).toISOString();
  if (preset === '7d') return new Date(Date.now() + 7 * DAY_MS).toISOString();
  if (preset === '30d') return new Date(Date.now() + 30 * DAY_MS).toISOString();
  if (preset === 'custom' && customValue) {
    const parsed = new Date(customValue);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  return null;
}

export function computeCompression(originalUrl, displayHost, aliasText) {
  const origLen = (originalUrl || '').trim().length;
  const slugLen = (aliasText || '').trim().length || 6;
  const shortLen = `${displayHost}/`.length + slugLen;
  const pct = origLen > 0 ? Math.max(0, Math.round(((origLen - shortLen) / origLen) * 100)) : 0;
  return { origLen, shortLen, pct };
}
