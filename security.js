'use strict';

const crypto = require('crypto');
const { ENV } = require('./config');

// Ephemeral per-process salt for hashing client IPs in memory (never written to disk)
const IP_HASH_SALT = crypto.randomBytes(24).toString('hex');

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function hmacSign(value) {
  return crypto.createHmac('sha256', ENV.sessionSecret).update(String(value)).digest('base64url');
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function getClientKey(req, prefix) {
  const forwarded = req.headers['x-forwarded-for'];
  const rawIp =
    typeof forwarded === 'string' && forwarded.length > 0
      ? forwarded.split(',')[0].trim()
      : req.ip || req.socket?.remoteAddress || 'unknown';
  return `${prefix}:${sha256(IP_HASH_SALT + ':' + rawIp)}`;
}

// Privacy-friendly in-memory sliding-window rate limiter (no raw IPs persisted)
function createRateLimiter({ windowMs, max, keyPrefix, message }) {
  const buckets = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) buckets.delete(key);
      else buckets.set(key, fresh);
    }
  }, Math.min(windowMs, 5 * 60 * 1000));
  cleanup.unref();

  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    const key = getClientKey(req, keyPrefix);
    const existing = buckets.get(key) || [];
    const recent = existing.filter((ts) => now - ts < windowMs);

    if (recent.length >= max) {
      const retrySec = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        error: message || 'تم إرسال عدد كبير من المحاولات. يرجى الانتظار قليلاً ثم إعادة المحاولة.',
        retryAfter: retrySec,
      });
    }

    recent.push(now);
    buckets.set(key, recent);
    return next();
  };
}

// Lightweight anti-spam math challenge + minimum fill-time HMAC token (no third-party cookies)
const usedNonces = new Map();
const CHALLENGE_TTL_MS = 2 * 60 * 60 * 1000;
const MIN_FILL_MS = 1800;

const nonceCleanup = setInterval(() => {
  const now = Date.now();
  for (const [nonce, exp] of usedNonces.entries()) {
    if (now > exp) usedNonces.delete(nonce);
  }
}, 10 * 60 * 1000);
nonceCleanup.unref();

function createChallenge() {
  const a = crypto.randomInt(2, 10);
  const b = crypto.randomInt(1, 9);
  const sum = a + b;
  const nonce = crypto.randomBytes(12).toString('base64url');
  const iat = Date.now();
  const exp = iat + CHALLENGE_TTL_MS;
  const answerHash = sha256(`${ENV.sessionSecret}:${nonce}:${sum}`);
  const payload = Buffer.from(JSON.stringify({ n: nonce, iat, exp, h: answerHash })).toString('base64url');
  const sig = hmacSign(payload);
  return { a, b, token: `${payload}.${sig}` };
}

function normalizeDigits(str) {
  return String(str || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function verifyChallenge(token, rawAnswer, lang = 'ar') {
  const msgs =
    lang === 'fr'
      ? {
          expired: 'Le code de vérification a expiré. Veuillez répondre à la nouvelle question.',
          invalid: 'Code de vérification invalide.',
          replayed: 'Ce code a déjà été utilisé. Veuillez répondre à la nouvelle question.',
          too_fast: 'Veuillez vérifier vos informations puis réessayer dans un instant.',
          wrong: 'Réponse de vérification incorrecte.',
        }
      : lang === 'en'
      ? {
          expired: 'Verification expired. Please answer the new question.',
          invalid: 'Invalid verification code.',
          replayed: 'Code already used. Please answer the new question.',
          too_fast: 'Please review your details and try again in a moment.',
          wrong: 'Incorrect verification answer.',
        }
      : {
          expired: 'انتهت صلاحية رمز التحقق، يرجى الإجابة على السؤال الجديد.',
          invalid: 'رمز التحقق غير صالح، يرجى إعادة المحاولة.',
          replayed: 'تم استخدام رمز التحقق مسبقاً، يرجى الإجابة على السؤال الجديد.',
          too_fast: 'يرجى التأكد من المعلومات ثم المحاولة مرة أخرى بعد ثوانٍ.',
          wrong: 'إجابة التحقق غير صحيحة، يرجى المحاولة مجدداً.',
        };

  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return { ok: false, reason: 'expired', message: msgs.expired };
  }
  const [payload, sig] = token.split('.');
  if (!payload || !sig || !safeEqual(hmacSign(payload), sig)) {
    return { ok: false, reason: 'invalid', message: msgs.invalid };
  }

  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch (_) {
    return { ok: false, reason: 'invalid', message: msgs.invalid };
  }

  const now = Date.now();
  if (!data || typeof data.exp !== 'number' || now > data.exp) {
    return { ok: false, reason: 'expired', message: msgs.expired };
  }
  if (usedNonces.has(data.n)) {
    return { ok: false, reason: 'replayed', message: msgs.replayed };
  }
  if (now - data.iat < MIN_FILL_MS) {
    return { ok: false, reason: 'too_fast', message: msgs.too_fast };
  }

  const cleaned = normalizeDigits(rawAnswer).trim();
  if (!/^\d{1,3}$/.test(cleaned)) {
    return { ok: false, reason: 'wrong_answer', message: msgs.wrong };
  }

  const candidateHash = sha256(`${ENV.sessionSecret}:${data.n}:${Number(cleaned)}`);
  if (!safeEqual(candidateHash, data.h)) {
    return { ok: false, reason: 'wrong_answer', message: msgs.wrong };
  }

  usedNonces.set(data.n, data.exp);
  return { ok: true };
}

// Short-lived signed token allowing ONLY an admin who triggered "Preview" to view drafts
function createPreviewToken(ttlMs = 20 * 60 * 1000) {
  const payload = Buffer.from(
    JSON.stringify({ t: 'preview', exp: Date.now() + ttlMs, r: crypto.randomBytes(6).toString('hex') })
  ).toString('base64url');
  return `${payload}.${hmacSign(payload)}`;
}

function verifyPreviewToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig || !safeEqual(hmacSign(payload), sig)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Boolean(data && data.t === 'preview' && typeof data.exp === 'number' && Date.now() <= data.exp);
  } catch (_) {
    return false;
  }
}

function generateSessionTokens() {
  return {
    token: crypto.randomBytes(32).toString('base64url'),
    csrfToken: crypto.randomBytes(24).toString('base64url'),
    expiresAt: Date.now() + ENV.sessionTtlMs,
  };
}

function isSecureRequest(req) {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  const origin = String(req.headers.origin || '').trim().toLowerCase();
  if (origin.startsWith('https://')) return true;
  const referer = String(req.headers.referer || '').trim().toLowerCase();
  if (referer.startsWith('https://')) return true;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim().toLowerCase();
  if (/\.(e2b\.app|netlify\.app)(?::\d+)?$/.test(host)) return true;
  return false;
}

function getSessionCookieOptions(req) {
  const isHttps = isSecureRequest(req);
  const crossSiteAllowed = !ENV.strictFrameProtection && isHttps;
  const opts = {
    httpOnly: true,
    sameSite: crossSiteAllowed ? 'none' : 'lax',
    secure: isHttps,
    path: '/',
  };
  if (crossSiteAllowed) {
    opts.partitioned = true;
  }
  return opts;
}

function setSessionCookie(req, res, token) {
  res.cookie(ENV.sessionCookieName, token, {
    ...getSessionCookieOptions(req),
    maxAge: ENV.sessionTtlMs,
  });
}

function clearSessionCookie(req, res) {
  res.clearCookie(ENV.sessionCookieName, getSessionCookieOptions(req));
}

function getRequestSessionTokens(req) {
  const tokens = [];
  const add = (val) => {
    if (typeof val === 'string' && val.length >= 20 && val.length <= 512 && !tokens.includes(val)) {
      tokens.push(val);
    }
  };

  if (!ENV.strictFrameProtection) {
    add(String(req.headers['x-clinic-session'] || '').trim());
    const auth = String(req.headers.authorization || '');
    if (auth.startsWith('Bearer ')) {
      add(auth.slice(7).trim());
    }
  }

  const rawCookie = String(req.headers.cookie || '');
  const prefix = `${ENV.sessionCookieName}=`;
  if (rawCookie) {
    for (const part of rawCookie.split(';')) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        try {
          add(decodeURIComponent(trimmed.slice(prefix.length).trim()));
        } catch (_) {
          add(trimmed.slice(prefix.length).trim());
        }
      }
    }
  }
  add(req.cookies?.[ENV.sessionCookieName]);
  return tokens;
}

function makeAuthMiddleware(store) {
  return async function requireAuth(req, res, next) {
    try {
      const tokens = getRequestSessionTokens(req);
      let session = null;
      for (const token of tokens) {
        session = await store.getSessionByToken(token);
        if (session) break;
      }
      if (!session) {
        return res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة.' });
      }
      req.session = session;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function requireCsrf(req, res, next) {
  const headerToken = req.headers['x-csrf-token'];
  if (!req.session || !headerToken || !safeEqual(headerToken, req.session.csrf_token)) {
    return res.status(403).json({ error: 'انتهت صلاحية الجلسة، يرجى تحديث الصفحة وإعادة المحاولة.' });
  }
  return next();
}

module.exports = {
  sha256,
  safeEqual,
  hashPassword,
  verifyPassword,
  createRateLimiter,
  createChallenge,
  verifyChallenge,
  createPreviewToken,
  verifyPreviewToken,
  normalizeDigits,
  generateSessionTokens,
  isSecureRequest,
  getSessionCookieOptions,
  setSessionCookie,
  clearSessionCookie,
  getRequestSessionTokens,
  makeAuthMiddleware,
  requireCsrf,
};
