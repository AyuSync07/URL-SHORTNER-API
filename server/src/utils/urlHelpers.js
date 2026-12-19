const crypto = require('crypto');

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

const SHORT_CODE_CHARS = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALIAS_REGEX = /^[a-zA-Z0-9_-]{3,32}$/;
const RESERVED_SLUGS = new Set([
  'api',
  'assets',
  'health',
  'favicon.ico',
  'robots.txt',
]);

function isValidHttpUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (/\s/.test(trimmed)) return false;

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

  // Allow localhost, IPv4, IPv6 bracketed, or hostnames with a valid dot-separated TLD
  if (host === 'localhost') return true;
  if (host.startsWith('[') && host.endsWith(']')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return host.split('.').every((octet) => {
      const n = Number(octet);
      return Number.isInteger(n) && n >= 0 && n <= 255;
    });
  }

  if (!host.includes('.') || host.startsWith('.') || host.endsWith('.') || host.includes('..')) {
    return false;
  }

  const labels = host.split('.');
  const tld = labels[labels.length - 1];
  if (!/^[a-zA-Z0-9-]{2,}$/.test(tld)) return false;

  return labels.every(
    (label) =>
      label.length > 0 &&
      label.length <= 63 &&
      /^[a-zA-Z0-9-]+$/.test(label) &&
      !label.startsWith('-') &&
      !label.endsWith('-')
  );
}

function normalizeOriginHost(urlStr) {
  try {
    const u = new URL(urlStr);
    const defaultPort = u.protocol === 'https:' ? '443' : '80';
    const port = u.port || defaultPort;
    return `${u.hostname.toLowerCase()}:${port}`;
  } catch {
    return '';
  }
}

function isSelfReferencingUrl(targetUrl, baseUrl) {
  if (!baseUrl) return false;
  const targetHost = normalizeOriginHost(targetUrl);
  const baseHost = normalizeOriginHost(baseUrl);
  return Boolean(targetHost && baseHost && targetHost === baseHost);
}

function isReservedSlug(slug) {
  if (typeof slug !== 'string') return false;
  return RESERVED_SLUGS.has(slug.trim().toLowerCase());
}

function validateCustomAlias(raw) {
  if (typeof raw !== 'string') {
    return { valid: false, reason: 'Custom alias must be a string.' };
  }
  const alias = raw.trim();
  if (!ALIAS_REGEX.test(alias)) {
    return {
      valid: false,
      reason: 'Alias must be 3–32 characters using letters, numbers, hyphens, or underscores.',
    };
  }
  if (isReservedSlug(alias)) {
    return { valid: false, reason: `Alias "${alias}" is reserved and cannot be used.` };
  }
  return { valid: true, alias };
}

function generateShortCode(length = 6) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += SHORT_CODE_CHARS[bytes[i] % SHORT_CODE_CHARS.length];
  }
  return out;
}

async function generateUniqueShortCode(UrlModel, length = 6, maxAttempts = 12) {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidate = generateShortCode(length);
    if (isReservedSlug(candidate)) continue;
    const exists = await UrlModel.exists({ shortCode: candidate });
    if (!exists) return candidate;
  }
  throw new Error('Failed to generate a unique short code. Please try again.');
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getBaseUrl(req) {
  const envBase = process.env.BASE_URL ? process.env.BASE_URL.trim() : '';
  if (envBase) return envBase.replace(/\/+$/, '');
  if (process.env.VERCEL_URL) {
    const vercelHost = process.env.VERCEL_URL.trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '');
    return `https://${vercelHost}`;
  }
  return `${req.protocol}://${req.get('host')}`.replace(/\/+$/, '');
}

function buildShortUrl(req, shortCode) {
  return `${getBaseUrl(req)}/${shortCode}`;
}

function getLinkStatus(doc, nowMs = Date.now()) {
  if (!doc || !doc.expiresAt) return 'active';
  const expMs = new Date(doc.expiresAt).getTime();
  if (Number.isNaN(expMs)) return 'active';
  const diff = expMs - nowMs;
  if (diff <= 0) return 'expired';
  if (diff <= DAY_MS) return 'expiring';
  return 'active';
}

function buildSparkline(clickHistory = [], nowMs = Date.now()) {
  const buckets = [0, 0, 0, 0, 0, 0, 0];
  if (!Array.isArray(clickHistory)) return buckets;

  for (const event of clickHistory) {
    const ts = event && event.timestamp ? new Date(event.timestamp).getTime() : NaN;
    if (Number.isNaN(ts)) continue;
    const ageDays = Math.floor((nowMs - ts) / DAY_MS);
    if (ageDays >= 0 && ageDays < 7) {
      buckets[6 - ageDays] += 1;
    }
  }
  return buckets;
}

function bucketClicks(clickHistory, count, spanMs, labels, nowMs) {
  const counts = new Array(count).fill(0);
  const bucketMs = spanMs / count;

  if (Array.isArray(clickHistory)) {
    for (const event of clickHistory) {
      const ts = event && event.timestamp ? new Date(event.timestamp).getTime() : NaN;
      if (Number.isNaN(ts)) continue;
      const age = nowMs - ts;
      if (age >= 0 && age <= spanMs) {
        const idx = count - 1 - Math.min(count - 1, Math.floor(age / bucketMs));
        counts[idx] += 1;
      }
    }
  }

  return labels.map((label, idx) => ({
    label,
    count: counts[idx],
  }));
}

function buildAnalyticsBuckets(clickHistory = [], nowMs = Date.now()) {
  return {
    '24H': bucketClicks(
      clickHistory,
      6,
      24 * HOUR_MS,
      ['-20h', '-16h', '-12h', '-8h', '-4h', 'Now'],
      nowMs
    ),
    '7D': bucketClicks(
      clickHistory,
      7,
      7 * DAY_MS,
      ['D-6', 'D-5', 'D-4', 'D-3', 'D-2', 'Yest', 'Today'],
      nowMs
    ),
    '30D': bucketClicks(
      clickHistory,
      6,
      30 * DAY_MS,
      ['W-5', 'W-4', 'W-3', 'W-2', 'W-1', 'Now'],
      nowMs
    ),
  };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderErrorPage({ statusCode, badge, title, message, shortCode }) {
  const safeBadge = escapeHtml(badge);
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const safeCode = shortCode ? escapeHtml(shortCode) : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${statusCode} — ${safeTitle} · SNIP</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500&family=JetBrains+Mono:wght@500;600&family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      background: #F6F5F0;
      color: #111113;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      padding: 24px;
      -webkit-font-smoothing: antialiased;
    }
    .card {
      width: 100%;
      max-width: 500px;
      background: #FFFFFF;
      border: 1px solid #D1CEC4;
      border-radius: 12px;
      padding: 36px;
      box-shadow: 0 2px 0 rgba(17, 17, 19, 0.04);
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 28px;
      text-decoration: none;
      color: #111113;
    }
    .mark {
      width: 32px;
      height: 32px;
      border: 1px solid #D1CEC4;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #F6F5F0;
    }
    .wordmark {
      font-family: 'Space Grotesk', sans-serif;
      font-weight: 700;
      font-size: 18px;
      letter-spacing: -0.02em;
    }
    .meta {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #DC2626;
      background: rgba(220, 38, 38, 0.08);
      padding: 4px 10px;
      border-radius: 4px;
      margin-bottom: 16px;
    }
    .dot {
      width: 6px;
      height: 6px;
      border-radius: 9999px;
      background: #DC2626;
    }
    h1 {
      font-family: 'Space Grotesk', sans-serif;
      font-weight: 700;
      font-size: 30px;
      letter-spacing: -0.02em;
      line-height: 1.15;
      margin-bottom: 12px;
    }
    p {
      font-size: 14px;
      line-height: 1.6;
      color: #63636B;
      margin-bottom: 20px;
    }
    .slug {
      font-family: 'JetBrains Mono', monospace;
      font-size: 12px;
      background: #F6F5F0;
      border: 1px solid #E2E0D8;
      border-radius: 6px;
      padding: 10px 12px;
      margin-bottom: 24px;
      color: #111113;
      word-break: break-all;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      height: 40px;
      padding: 0 18px;
      border-radius: 8px;
      background: #111113;
      color: #FFFFFF;
      text-decoration: none;
      font-family: 'JetBrains Mono', monospace;
      font-size: 12px;
      font-weight: 500;
      transition: background 160ms ease;
    }
    .btn:hover { background: #FF4D1C; }
  </style>
</head>
<body>
  <main class="card">
    <a href="/" class="brand">
      <span class="mark">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M11.5 2L5.5 14" stroke="#FF4D1C" stroke-width="2" stroke-linecap="square" />
          <path d="M13.5 2L7.5 14" stroke="#111113" stroke-width="1.35" stroke-linecap="square" />
        </svg>
      </span>
      <span class="wordmark">SNIP</span>
    </a>
    <div class="meta"><span class="dot"></span>${statusCode} · ${safeBadge}</div>
    <h1>${safeTitle}</h1>
    <p>${safeMessage}</p>
    ${safeCode ? `<div class="slug">/${safeCode}</div>` : ''}
    <a href="/" class="btn">← Return to SNIP Console</a>
  </main>
</body>
</html>`;
}

module.exports = {
  HOUR_MS,
  DAY_MS,
  ALIAS_REGEX,
  RESERVED_SLUGS,
  isValidHttpUrl,
  isSelfReferencingUrl,
  isReservedSlug,
  validateCustomAlias,
  generateShortCode,
  generateUniqueShortCode,
  escapeRegex,
  getBaseUrl,
  buildShortUrl,
  getLinkStatus,
  buildSparkline,
  buildAnalyticsBuckets,
  renderErrorPage,
};
