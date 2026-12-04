import 'dotenv/config';

import express from 'express';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ImageKit from 'imagekit';
import db from './db.js';
import translator from './translator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'ubah-password-ini';
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const IS_PROD = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
const PUBLIC_DIR = path.join(__dirname, 'public');
const AUTH_CONFIGURED = Boolean(
  process.env.ADMIN_PASSWORD &&
    process.env.ADMIN_PASSWORD !== 'ubah-password-ini' &&
    process.env.JWT_SECRET
);

const SESSION_COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'lax',
  secure: IS_PROD,
  path: '/'
};

const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' https: data: blob:",
  "connect-src 'self' https://upload.imagekit.io",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'"
].join('; ');

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.set('etag', 'strong');
app.use(compression({ threshold: 512 }));

// Security headers standar untuk semua respons
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', CSP_POLICY);
  if (IS_PROD) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Batas body ketat (64 KB) untuk rute publik; 2 MB khusus rute editor admin
const jsonSmall = express.json({ limit: '64kb' });
const jsonLarge = express.json({ limit: '2mb' });
app.use((req, res, next) => {
  const isAdminWrite =
    (req.method === 'POST' || req.method === 'PUT') &&
    !req.path.endsWith('/view') &&
    (req.path === '/api/site' ||
      req.path === '/api/translate' ||
      req.path === '/api/posts' ||
      req.path.startsWith('/api/posts/'));
  return isAdminWrite ? jsonLarge(req, res, next) : jsonSmall(req, res, next);
});
app.use(cookieParser());

// Proteksi CSRF same-origin untuk semua mutasi API
app.use('/api', (req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const originHeader = req.headers.origin || req.headers.referer;
  if (!originHeader) return next();

  try {
    const reqOriginHost = new URL(originHeader).host.toLowerCase();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (expectedHost && reqOriginHost !== expectedHost) {
      return res.status(403).json({ error: 'Permintaan lintas domain ditolak.' });
    }
  } catch {
    return res.status(403).json({ error: 'Origin tidak valid.' });
  }
  next();
});

/* ---------------------------------------------------------------
   Cache memori singkat (dibatasi maks 250 entri, reset saat admin simpan)
---------------------------------------------------------------- */

const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 250;
const memCache = new Map();

function getCached(key) {
  const entry = memCache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt < Date.now()) {
    memCache.delete(key);
    return undefined;
  }
  return entry.value;
}

function setCached(key, value, ttl = CACHE_TTL_MS) {
  if (memCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = memCache.keys().next().value;
    if (oldestKey !== undefined) memCache.delete(oldestKey);
  }
  memCache.set(key, { value, expiresAt: Date.now() + ttl });
  return value;
}

function clearCache() {
  memCache.clear();
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(value) {
  return UUID_RE.test(String(value || ''));
}

function sanitizeUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return raw;
  } catch {}
  return '';
}

/* ---------------------------------------------------------------
   Utilitas umum
---------------------------------------------------------------- */

function normalizeLang(value) {
  return String(value || '').toLowerCase() === 'en' ? 'en' : 'id';
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 80);
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function hashObject(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex').slice(0, 16);
}

function readingTime(markdown = '') {
  const words = String(markdown || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

function setPublicCache(res) {
  res.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
}

function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

function requireAdmin(req, res, next) {
  const payload = verifyToken(req.cookies.session);
  if (!payload) return res.status(401).json({ error: 'Kamu perlu masuk dulu.' });
  req.admin = payload;
  next();
}

/* ---------------------------------------------------------------
   Helper lokalisasi & terjemahan otomatis dengan cache ke Postgres
---------------------------------------------------------------- */

function siteSourceSignature(site) {
  return hashObject({
    role: site.role || '',
    tagline: site.tagline || '',
    about: site.about || '',
    location: site.location || '',
    available: site.available || '',
    skills: site.skills || [],
    projects: (site.projects || []).map((p) => ({
      title: p.title || '',
      summary: p.summary || '',
      tags: p.tags || []
    })),
    experience: (site.experience || []).map((e) => ({
      period: e.period || '',
      title: e.title || '',
      org: e.org || '',
      note: e.note || ''
    }))
  });
}

function postSummarySignature(post) {
  return hashObject({
    title: post.title || '',
    excerpt: post.excerpt || '',
    tags: post.tags || []
  });
}

function postFullSignature(post) {
  return hashObject({
    title: post.title || '',
    excerpt: post.excerpt || '',
    content: post.content || '',
    tags: post.tags || []
  });
}

function applySiteLocale(site, lang) {
  const clean = { ...site };
  delete clean.translations;

  if (lang !== 'en') return clean;

  const en = site.translations?.en;
  if (!en || typeof en !== 'object') return clean;

  return {
    ...clean,
    role: en.role || clean.role,
    tagline: en.tagline || clean.tagline,
    about: en.about || clean.about,
    location: en.location || clean.location,
    available: en.available || clean.available,
    skills: Array.isArray(en.skills) && en.skills.length ? en.skills : clean.skills,
    projects: (clean.projects || []).map((p, i) => {
      const ep = en.projects?.[i];
      if (!ep) return p;
      return {
        ...p,
        title: ep.title || p.title,
        summary: ep.summary || p.summary,
        tags: Array.isArray(ep.tags) && ep.tags.length ? ep.tags : p.tags
      };
    }),
    experience: (clean.experience || []).map((e, i) => {
      const ee = en.experience?.[i];
      if (!ee) return e;
      return {
        ...e,
        period: ee.period || e.period,
        title: ee.title || e.title,
        org: ee.org || e.org,
        note: ee.note || e.note
      };
    })
  };
}

function isSiteEnComplete(site) {
  const en = site.translations?.en;
  if (!en) return false;
  if (site.role && !en.role) return false;
  if (site.tagline && !en.tagline) return false;
  if ((site.projects || []).length !== (en.projects || []).length) return false;
  if ((site.experience || []).length !== (en.experience || []).length) return false;
  return true;
}

const inflightTranslations = new Map();

async function runSingleFlight(key, fn) {
  if (inflightTranslations.has(key)) return inflightTranslations.get(key);
  const promise = fn().finally(() => inflightTranslations.delete(key));
  inflightTranslations.set(key, promise);
  return promise;
}

async function getLocalizedSite(lang) {
  const cacheKey = `site:${lang}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  let site = await db.getSite();

  if (lang === 'en') {
    const sig = siteSourceSignature(site);
    const en = site.translations?.en;
    const needsAuto =
      !isSiteEnComplete(site) || (!en?.manual && en?.sourceHash && en.sourceHash !== sig);

    if (needsAuto) {
      site = await runSingleFlight('translate:site:en', async () => {
        const fresh = await db.getSite();
        const translated = await translator.translateSiteFields(fresh, 'id', 'en');
        if (translated) {
          const next = {
            ...fresh,
            translations: {
              ...(fresh.translations || {}),
              en: { ...translated, sourceHash: siteSourceSignature(fresh), manual: false }
            }
          };
          await db.saveSite(next).catch(() => {});
          return next;
        }
        return fresh;
      });
    }
  }

  const localized = applySiteLocale(site, lang);
  return setCached(cacheKey, localized);
}

function applyPostLocale(post, lang, { includeContent = false } = {}) {
  const en = lang === 'en' ? post.translations?.en : null;
  const out = {
    id: post.id,
    slug: post.slug,
    title: en?.title || post.title,
    excerpt: en?.excerpt || post.excerpt,
    cover: post.cover,
    tags: Array.isArray(en?.tags) && en.tags.length ? en.tags : post.tags || [],
    status: post.status,
    date: post.date,
    updatedAt: post.updatedAt,
    readingTime: post.readingTime || readingTime(post.content || ''),
    views: Number(post.views) || 0
  };
  if (includeContent) {
    out.content = en?.content || post.content || '';
    out.readingTime = readingTime(out.content);
  }
  return out;
}

async function ensurePostSummaryEn(post) {
  const en = post.translations?.en;
  if (en && en.title) return post;

  return runSingleFlight(`translate:post-summary:${post.id}`, async () => {
    const translated = await translator.translatePostFields(post, 'id', 'en', { includeContent: false });
    if (!translated) return post;

    const patch = {
      ...translated,
      sourceHash: postSummarySignature(post),
      manual: false
    };
    await db.patchPostTranslations(post.id, 'en', patch).catch(() => {});
    return {
      ...post,
      translations: {
        ...(post.translations || {}),
        en: { ...(post.translations?.en || {}), ...patch }
      }
    };
  });
}

async function ensurePostFullEn(post) {
  const en = post.translations?.en;
  const hasFull = en && en.title && (!post.content || en.content);
  if (hasFull) return post;

  return runSingleFlight(`translate:post-full:${post.id}`, async () => {
    const translated = await translator.translatePostFields(post, 'id', 'en', { includeContent: true });
    if (!translated) return post;

    const patch = {
      ...translated,
      sourceHash: postFullSignature(post),
      manual: false
    };
    await db.patchPostTranslations(post.id, 'en', patch).catch(() => {});
    return {
      ...post,
      translations: {
        ...(post.translations || {}),
        en: { ...(post.translations?.en || {}), ...patch }
      }
    };
  });
}

async function getPublishedPosts(lang) {
  const cacheKey = `posts:${lang}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const summaries = (await db.getPostSummaries()).filter((p) => p.status === 'published');
  const resolved =
    lang === 'en' ? await Promise.all(summaries.map((p) => ensurePostSummaryEn(p))) : summaries;
  const localized = resolved.map((p) => applyPostLocale(p, lang, { includeContent: false }));

  return setCached(cacheKey, localized);
}

async function getPublicPostBySlug(slug, lang, isAdmin = false) {
  const cacheKey = !isAdmin ? `post:${slug}:${lang}` : null;
  if (cacheKey) {
    const cached = getCached(cacheKey);
    if (cached) return cached;
  }

  let post = await db.getPostBySlug(slug);
  if (!post) return null;
  if (post.status !== 'published' && !isAdmin) return null;

  if (lang === 'en') {
    post = await ensurePostFullEn(post);
  }

  const navRaw = await db.getPostNavigation(post.slug);
  const nav = {
    prev: navRaw.prev
      ? { slug: navRaw.prev.slug, title: (lang === 'en' && navRaw.prev.titleEn) || navRaw.prev.title }
      : null,
    next: navRaw.next
      ? { slug: navRaw.next.slug, title: (lang === 'en' && navRaw.next.titleEn) || navRaw.next.title }
      : null
  };

  const result = {
    ...applyPostLocale(post, lang, { includeContent: true }),
    ...nav
  };

  if (cacheKey) setCached(cacheKey, result);
  return result;
}

/* ---------------------------------------------------------------
   Autentikasi admin (rate-limit persisten di Postgres + fail-closed prod)
---------------------------------------------------------------- */

app.post('/api/auth/login', async (req, res, next) => {
  try {
    if (IS_PROD && !AUTH_CONFIGURED) {
      return res.status(503).json({
        error: 'Konfigurasi ADMIN_PASSWORD dan JWT_SECRET (min 16 karakter) belum disetel di environment.'
      });
    }

    const ip = getClientIp(req);
    const attempt = process.env.DATABASE_URL
      ? await db.getLoginAttempt(ip).catch(() => ({ count: 0, lockedUntil: 0 }))
      : { count: 0, lockedUntil: 0 };

    if (attempt.lockedUntil > Date.now()) {
      const wait = Math.ceil((attempt.lockedUntil - Date.now()) / 1000);
      return res.status(429).json({ error: `Terlalu banyak percobaan. Coba lagi ${wait} detik.` });
    }

    const { username = '', password = '' } = req.body || {};
    const ok = safeEqual(username, ADMIN_USERNAME) && safeEqual(password, ADMIN_PASSWORD);

    if (!ok) {
      if (process.env.DATABASE_URL) {
        await db.recordLoginFailure(ip, 5, 120_000).catch(() => {});
      }
      return res.status(401).json({ error: 'Username atau password salah.' });
    }

    if (process.env.DATABASE_URL) {
      await db.clearLoginAttempt(ip).catch(() => {});
    }
    const token = jwt.sign({ username: ADMIN_USERNAME, role: 'admin' }, JWT_SECRET, { expiresIn: '7d' });
    res.cookie('session', token, {
      ...SESSION_COOKIE_OPTS,
      maxAge: 7 * 24 * 60 * 60 * 1000
    });
    res.json({ username: ADMIN_USERNAME });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('session', SESSION_COOKIE_OPTS);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAdmin, (req, res) => {
  res.json({ username: req.admin.username });
});

/* ---------------------------------------------------------------
   Endpoint terjemahan langsung untuk panel admin
---------------------------------------------------------------- */

app.post('/api/translate', requireAdmin, async (req, res, next) => {
  try {
    const { type = 'text', from = 'id', to = 'en', data, text, markdown = false } = req.body || {};
    const srcLang = normalizeLang(from);
    const dstLang = normalizeLang(to);

    if (type === 'post') {
      const result = await translator.translatePostFields(data || {}, srcLang, dstLang, {
        includeContent: true
      });
      if (!result) return res.status(502).json({ error: 'Layanan terjemahan sedang sibuk. Coba lagi sebentar.' });
      return res.json(result);
    }

    if (type === 'site') {
      const result = await translator.translateSiteFields(data || {}, srcLang, dstLang);
      if (!result) return res.status(502).json({ error: 'Layanan terjemahan sedang sibuk. Coba lagi sebentar.' });
      return res.json(result);
    }

    const translated = await translator.translateText(text || '', srcLang, dstLang, { markdown });
    if (translated === null) {
      return res.status(502).json({ error: 'Layanan terjemahan sedang sibuk. Coba lagi sebentar.' });
    }
    res.json({ text: translated });
  } catch (err) {
    next(err);
  }
});

/* ---------------------------------------------------------------
   Konten situs (profil, proyek, pengalaman)
---------------------------------------------------------------- */

app.get('/api/site', async (req, res, next) => {
  try {
    const isAdmin = Boolean(verifyToken(req.cookies.session));
    if (req.query.raw === '1' && isAdmin) {
      res.set('Cache-Control', 'no-store');
      return res.json(await db.getSite());
    }

    const lang = normalizeLang(req.query.lang || req.cookies.lang);
    setPublicCache(res);
    res.json(await getLocalizedSite(lang));
  } catch (err) {
    next(err);
  }
});

app.put('/api/site', requireAdmin, async (req, res, next) => {
  try {
    const current = await db.getSite();
    const body = { ...(req.body || {}) };
    const autoTranslate = body.autoTranslate !== false;
    delete body.autoTranslate;

    const merged = { ...current, ...body };
    merged.avatar = sanitizeUrl(merged.avatar);
    merged.heroCover = sanitizeUrl(merged.heroCover);
    if (Array.isArray(merged.socials)) {
      merged.socials = merged.socials.map((s) => ({
        label: String(s?.label || '').trim(),
        url: sanitizeUrl(s?.url)
      }));
    }
    if (Array.isArray(merged.projects)) {
      merged.projects = merged.projects.map((p) => ({
        ...p,
        url: sanitizeUrl(p?.url),
        image: sanitizeUrl(p?.image)
      }));
    }
    const providedEn = body.translations?.en;

    const hasManualEn =
      providedEn &&
      typeof providedEn === 'object' &&
      Boolean(providedEn.role || providedEn.tagline || providedEn.about);

    let nextEn = providedEn ? { ...providedEn } : { ...(current.translations?.en || {}) };

    if (autoTranslate && (!hasManualEn || body.forceTranslate)) {
      delete merged.forceTranslate;
      const auto = await translator.translateSiteFields(merged, 'id', 'en').catch(() => null);
      if (auto) {
        nextEn = { ...auto, sourceHash: siteSourceSignature(merged), manual: false };
      }
    } else if (hasManualEn) {
      nextEn = { ...nextEn, sourceHash: siteSourceSignature(merged), manual: true };
    }

    merged.translations = {
      ...(current.translations || {}),
      ...(body.translations || {}),
      ...(Object.keys(nextEn).length ? { en: nextEn } : {})
    };

    await db.saveSite(merged);
    clearCache();
    res.json(merged);
  } catch (err) {
    next(err);
  }
});

/* ---------------------------------------------------------------
   Tulisan blog
---------------------------------------------------------------- */

app.get('/api/posts', async (req, res, next) => {
  try {
    const isAdmin = Boolean(verifyToken(req.cookies.session));
    const lang = normalizeLang(req.query.lang || req.cookies.lang);

    if (isAdmin && req.query.all === '1') {
      res.set('Cache-Control', 'no-store');
      const all = await db.getPostSummaries();
      return res.json(
        all.map((p) => ({
          ...applyPostLocale(p, 'id', { includeContent: false }),
          hasEn: Boolean(p.translations?.en?.title)
        }))
      );
    }

    let list;
    if (req.query.q) {
      const q = String(req.query.q).toLowerCase().trim();
      const all = (await db.getAllPosts()).filter((p) => p.status === 'published');
      const resolved = lang === 'en' ? await Promise.all(all.map((p) => ensurePostSummaryEn(p))) : all;
      list = resolved
        .filter((p) => {
          const en = p.translations?.en || {};
          const haystack = [
            p.title,
            p.excerpt,
            p.content,
            (p.tags || []).join(' '),
            en.title,
            en.excerpt,
            en.content,
            (en.tags || []).join(' ')
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return haystack.includes(q);
        })
        .map((p) => applyPostLocale(p, lang, { includeContent: false }));
    } else {
      list = await getPublishedPosts(lang);
    }

    if (req.query.tag) {
      const tag = String(req.query.tag).toLowerCase();
      list = list.filter((p) => (p.tags || []).some((t) => t.toLowerCase() === tag));
    }

    const limit = Number(req.query.limit) || 0;
    setPublicCache(res);
    res.json(limit ? list.slice(0, limit) : list);
  } catch (err) {
    next(err);
  }
});

app.get('/api/posts/:slug', async (req, res, next) => {
  try {
    const isAdmin = Boolean(verifyToken(req.cookies.session));
    if (req.query.raw === '1' && isAdmin) {
      const rawPost = await db.getPostBySlug(req.params.slug);
      if (!rawPost) return res.status(404).json({ error: 'Tulisan tidak ditemukan.' });
      res.set('Cache-Control', 'no-store');
      return res.json(rawPost);
    }

    const lang = normalizeLang(req.query.lang || req.cookies.lang);
    const post = await getPublicPostBySlug(req.params.slug, lang, isAdmin);
    if (!post) return res.status(404).json({ error: 'Tulisan tidak ditemukan.' });

    if (!isAdmin) setPublicCache(res);
    res.json(post);
  } catch (err) {
    next(err);
  }
});

async function resolvePostTranslations(payload, existingTranslations = {}) {
  const autoTranslate = payload.autoTranslate !== false;
  const incomingEn = payload.translations?.en;
  const hasManualEn = Boolean(incomingEn && (incomingEn.title?.trim() || incomingEn.content?.trim()));

  let en = incomingEn ? { ...incomingEn } : { ...(existingTranslations?.en || {}) };

  if (autoTranslate && (!hasManualEn || payload.forceTranslate)) {
    const auto = await translator
      .translatePostFields(payload, 'id', 'en', { includeContent: true })
      .catch(() => null);
    if (auto) {
      en = { ...auto, sourceHash: postFullSignature(payload), manual: false };
    }
  } else if (hasManualEn) {
    en = {
      title: String(en.title || '').trim(),
      excerpt: String(en.excerpt || '').trim(),
      content: String(en.content || ''),
      tags: Array.isArray(en.tags) ? en.tags : [],
      sourceHash: postFullSignature(payload),
      manual: true
    };
  }

  return {
    ...(existingTranslations || {}),
    ...(payload.translations || {}),
    ...(en && (en.title || en.content) ? { en } : {})
  };
}

app.post('/api/posts', requireAdmin, async (req, res, next) => {
  try {
    const body = req.body || {};
    if (!body.title) return res.status(400).json({ error: 'Judul belum diisi.' });

    let slug = slugify(body.slug || body.title) || `tulisan-${Date.now()}`;
    while (await db.slugExists(slug)) slug = `${slug}-${Math.floor(Math.random() * 900 + 100)}`;

    const basePost = {
      id: crypto.randomUUID(),
      slug,
      title: body.title,
      excerpt: body.excerpt || '',
      content: body.content || '',
      cover: sanitizeUrl(body.cover || ''),
      tags: Array.isArray(body.tags) ? body.tags : [],
      status: body.status === 'published' ? 'published' : 'draft',
      date: body.date || new Date().toISOString(),
      readingTime: readingTime(body.content || '')
    };

    const translations = await resolvePostTranslations({ ...basePost, ...body }, {});
    const post = await db.insertPost({ ...basePost, translations });

    clearCache();
    res.status(201).json(post);
  } catch (err) {
    next(err);
  }
});

app.put('/api/posts/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'ID tulisan tidak valid.' });
    const body = req.body || {};
    const current = await db.getPostById(req.params.id);
    if (!current) return res.status(404).json({ error: 'Tulisan tidak ditemukan.' });

    let slug = current.slug;
    if (body.slug && slugify(body.slug) !== slug) {
      slug = slugify(body.slug);
      while (await db.slugExists(slug, current.id)) {
        slug = `${slug}-${Math.floor(Math.random() * 900 + 100)}`;
      }
    }

    const nextBase = {
      slug,
      title: body.title ?? current.title,
      excerpt: body.excerpt ?? current.excerpt,
      content: body.content ?? current.content,
      cover: body.cover !== undefined ? sanitizeUrl(body.cover) : current.cover,
      tags: Array.isArray(body.tags) ? body.tags : current.tags,
      status: body.status === 'published' ? 'published' : 'draft',
      date: body.date || current.date,
      readingTime: readingTime(body.content ?? current.content)
    };

    const translations = await resolvePostTranslations(
      { ...nextBase, ...body },
      current.translations || {}
    );

    const updated = await db.updatePost(current.id, { ...nextBase, translations });
    clearCache();
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

app.delete('/api/posts/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'ID tulisan tidak valid.' });
    const ok = await db.deletePost(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Tulisan tidak ditemukan.' });
    clearCache();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/* ---------------------------------------------------------------
   Statistik pembaca ringan (tanpa cookie pelacak pihak ketiga)
---------------------------------------------------------------- */

const viewHistory = new Map();
const VIEW_DEDUP_MS = 6 * 60 * 60 * 1000;

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim();
  return req.ip || 'unknown';
}

app.post('/api/posts/:slug/view', async (req, res) => {
  try {
    // Jangan hitung kunjungan pemilik situs yang sedang login admin
    if (verifyToken(req.cookies.session)) return res.json({ counted: false });

    const slug = String(req.params.slug || '').trim();
    if (!slug) return res.status(400).json({ counted: false });

    const now = Date.now();
    const key = `${getClientIp(req)}::${slug}`;
    const last = viewHistory.get(key) || 0;
    if (now - last < VIEW_DEDUP_MS) {
      return res.json({ counted: false });
    }

    // Bersihkan memori berkala jika peta membesar
    if (viewHistory.size > 4000) {
      for (const [k, ts] of viewHistory.entries()) {
        if (now - ts > VIEW_DEDUP_MS) viewHistory.delete(k);
      }
    }

    viewHistory.set(key, now);
    const views = await db.incrementPostViews(slug);
    if (views === null) return res.status(404).json({ counted: false });

    // Perbarui cache post tunggal jika ada agar angka views segar
    ['id', 'en'].forEach((l) => {
      const cached = getCached(`post:${slug}:${l}`);
      if (cached) cached.views = views;
    });

    res.json({ counted: true, views });
  } catch {
    res.status(200).json({ counted: false });
  }
});

/* ---------------------------------------------------------------
   Formulir kontak publik & inbox pesan admin
---------------------------------------------------------------- */

const contactLimiter = new Map();

app.post('/api/contact', async (req, res, next) => {
  try {
    const body = req.body || {};
    // Honeypot anti-spam: bot yang mengisi field tersembunyi dianggap sukses diam-diam
    if (body.website && String(body.website).trim() !== '') {
      return res.status(201).json({ ok: true });
    }

    const ip = getClientIp(req);
    const now = Date.now();
    const windowMs = 10 * 60 * 1000;
    const recent = (contactLimiter.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= 3) {
      return res
        .status(429)
        .json({ error: 'Terlalu banyak pesan dalam waktu singkat. Coba lagi beberapa menit lagi.' });
    }

    const name = String(body.name || '').trim().slice(0, 120);
    const email = String(body.email || '').trim().slice(0, 180);
    const message = String(body.message || '').trim().slice(0, 3000);

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Nama belum diisi.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Alamat email tidak valid.' });
    }
    if (!message || message.length < 5) {
      return res.status(400).json({ error: 'Pesan terlalu singkat.' });
    }

    recent.push(now);
    contactLimiter.set(ip, recent);

    await db.insertMessage({
      id: crypto.randomUUID(),
      name,
      email,
      message
    });

    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.get('/api/messages', requireAdmin, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const messages = await db.getMessages();
    const unread = messages.filter((m) => !m.read).length;
    res.json({ messages, unread });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/messages/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'ID pesan tidak valid.' });
    const updated = await db.markMessageRead(req.params.id, req.body?.read !== false);
    if (!updated) return res.status(404).json({ error: 'Pesan tidak ditemukan.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

app.delete('/api/messages/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'ID pesan tidak valid.' });
    const ok = await db.deleteMessage(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Pesan tidak ditemukan.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/* ---------------------------------------------------------------
   SEO Otomatis: robots.txt, sitemap.xml, rss.xml
---------------------------------------------------------------- */

const SAFE_HOST_RE = /^[a-z0-9.-]+(?::\d{1,5})?$/i;

function getOrigin(req) {
  if (process.env.SITE_URL) {
    try {
      return new URL(process.env.SITE_URL).origin;
    } catch {}
  }
  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const proto = rawProto === 'http' ? 'http' : 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
  const host = SAFE_HOST_RE.test(rawHost) ? rawHost : `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

app.get('/robots.txt', (req, res) => {
  const origin = getOrigin(req);
  setPublicCache(res);
  res
    .type('text/plain')
    .send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`);
});

app.get('/sitemap.xml', async (req, res, next) => {
  try {
    const origin = getOrigin(req);
    const cacheKey = `sitemap:${origin}`;
    const cached = getCached(cacheKey);
    if (cached) {
      setPublicCache(res);
      return res.type('application/xml').send(cached);
    }

    const posts = process.env.DATABASE_URL ? await getPublishedPosts('id') : [];
    const urls = [
      { loc: `${origin}/`, lastmod: new Date().toISOString().slice(0, 10), priority: '1.0' },
      { loc: `${origin}/blog`, lastmod: new Date().toISOString().slice(0, 10), priority: '0.9' },
      ...posts.map((p) => ({
        loc: `${origin}/blog/${encodeURIComponent(p.slug)}`,
        lastmod: (p.updatedAt || p.date || new Date().toISOString()).slice(0, 10),
        priority: '0.8'
      }))
    ];

    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      urls
        .map(
          (u) =>
            `  <url><loc>${escapeXml(u.loc)}</loc><lastmod>${escapeXml(u.lastmod)}</lastmod><priority>${u.priority}</priority></url>`
        )
        .join('\n') +
      `\n</urlset>\n`;

    setCached(cacheKey, xml, 300_000);
    setPublicCache(res);
    res.type('application/xml').send(xml);
  } catch (err) {
    next(err);
  }
});

app.get('/rss.xml', async (req, res, next) => {
  try {
    const lang = normalizeLang(req.query.lang);
    const origin = getOrigin(req);
    const cacheKey = `rss:${origin}:${lang}`;
    const cached = getCached(cacheKey);
    if (cached) {
      setPublicCache(res);
      return res.type('application/rss+xml; charset=utf-8').send(cached);
    }

    const [site, posts] = process.env.DATABASE_URL
      ? await Promise.all([getLocalizedSite(lang), getPublishedPosts(lang)])
      : [{ name: 'Portofolio', tagline: '' }, []];

    const feedTitle = site.name || 'Portofolio';
    const feedDesc = site.tagline || (lang === 'en' ? 'Personal writing and notes.' : 'Catatan dan tulisan pribadi.');

    const items = posts
      .slice(0, 30)
      .map((p) => {
        const link = `${origin}/blog/${encodeURIComponent(p.slug)}`;
        const pubDate = new Date(p.date || Date.now()).toUTCString();
        const cats = (p.tags || []).map((tg) => `<category>${escapeXml(tg)}</category>`).join('');
        return `    <item>
      <title>${escapeXml(p.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${escapeXml(p.excerpt || p.title)}</description>
      ${cats}
    </item>`;
      })
      .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="/rss.xsl"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(feedTitle)}</title>
    <link>${escapeXml(origin)}</link>
    <atom:link href="${escapeXml(`${origin}/rss.xml${lang === 'en' ? '?lang=en' : ''}`)}" rel="self" type="application/rss+xml"/>
    <description>${escapeXml(feedDesc)}</description>
    <language>${lang}</language>
${items}
  </channel>
</rss>
`;

    setCached(cacheKey, xml, 300_000);
    setPublicCache(res);
    res.type('application/rss+xml; charset=utf-8').send(xml);
  } catch (err) {
    next(err);
  }
});

/* ---------------------------------------------------------------
   ImageKit
---------------------------------------------------------------- */

const imagekitReady = Boolean(
  process.env.IMAGEKIT_PUBLIC_KEY &&
    process.env.IMAGEKIT_PRIVATE_KEY &&
    process.env.IMAGEKIT_URL_ENDPOINT
);

const imagekit = imagekitReady
  ? new ImageKit({
      publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
      privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
      urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT
    })
  : null;

app.get('/api/imagekit/config', requireAdmin, (req, res) => {
  res.json({
    ready: imagekitReady,
    publicKey: process.env.IMAGEKIT_PUBLIC_KEY || '',
    urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT || '',
    folder: process.env.IMAGEKIT_FOLDER || '/blog'
  });
});

app.get('/api/imagekit/auth', requireAdmin, (req, res) => {
  if (!imagekit) {
    return res.status(503).json({ error: 'Kunci ImageKit belum diisi di file .env.' });
  }
  res.json(imagekit.getAuthenticationParameters());
});

app.delete('/api/imagekit/files/:fileId', requireAdmin, async (req, res) => {
  if (!imagekit) return res.status(503).json({ error: 'Kunci ImageKit belum diisi di file .env.' });
  try {
    await imagekit.deleteFile(req.params.fileId);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Gambar gagal dihapus.' });
  }
});

// Fallback lokal untuk /img/* (di Vercel diteruskan langsung oleh vercel.json)
app.get('/img/*', (req, res) => {
  const endpoint = (process.env.IMAGEKIT_URL_ENDPOINT || 'https://ik.imagekit.io/coohd0rjhx').replace(/\/$/, '');
  const rest = String(req.params[0] || '');
  if (!rest || rest.includes('..') || rest.includes('\\') || /^\/|^[a-z]+:/i.test(rest)) {
    return res.status(400).send('Path gambar tidak valid.');
  }
  const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
  res.redirect(302, `${endpoint}/${rest}${qs}`);
});

/* ---------------------------------------------------------------
   Aset statis + SPA HTML dengan SSR Metadata & Initial Data
---------------------------------------------------------------- */

app.use(
  '/assets',
  express.static(path.join(PUBLIC_DIR, 'assets'), {
    maxAge: IS_PROD ? '1y' : 0,
    immutable: IS_PROD
  })
);

app.use(
  express.static(PUBLIC_DIR, {
    index: false,
    maxAge: IS_PROD ? '1d' : 0
  })
);

let cachedTemplate = null;
function getHtmlTemplate() {
  if (IS_PROD && cachedTemplate) return cachedTemplate;
  const file = path.join(PUBLIC_DIR, 'index.html');
  if (!fs.existsSync(file)) return null;
  const html = fs.readFileSync(file, 'utf8');
  if (IS_PROD) cachedTemplate = html;
  return html;
}

function escapeAttr(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeJsonScript(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

async function renderSpa(req, res, next) {
  try {
    const template = getHtmlTemplate();
    if (!template) {
      return res
        .status(503)
        .send('Frontend belum dibangun. Jalankan "npm run build" terlebih dahulu.');
    }

    const lang = normalizeLang(req.query.lang || req.cookies.lang);
    const pathname = req.path;
    const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');

    let title = 'Portofolio';
    let description = lang === 'en' ? 'Personal portfolio and writing.' : 'Portofolio dan catatan pribadi.';
    let ogImage = '';
    let initialData = { lang };
    let statusCode = 200;

    if (isAdminRoute) {
      title = lang === 'en' ? 'Admin Panel' : 'Panel Admin';
    } else if (process.env.DATABASE_URL) {
      try {
        if (pathname === '/' || pathname === '/index.html') {
          const [site, posts] = await Promise.all([
            getLocalizedSite(lang),
            getPublishedPosts(lang)
          ]);
          title = site.name || title;
          description = site.tagline || description;
          ogImage = site.avatar || site.heroCover || '';
          initialData = { lang, site, latestPosts: posts.slice(0, 4) };
        } else if (pathname === '/blog' || pathname === '/blog/') {
          const [site, posts] = await Promise.all([
            getLocalizedSite(lang),
            getPublishedPosts(lang)
          ]);
          const blogLabel = lang === 'en' ? 'Writing' : 'Tulisan';
          title = site.name ? `${blogLabel} — ${site.name}` : blogLabel;
          description =
            lang === 'en'
              ? 'Notes on process, craft, and things being explored.'
              : 'Catatan proses, eksperimen, dan hal-hal yang sedang dipelajari.';
          initialData = { lang, site, posts };
        } else if (pathname.startsWith('/blog/')) {
          const slug = decodeURIComponent(pathname.slice('/blog/'.length).replace(/\/$/, ''));
          const isAdmin = Boolean(verifyToken(req.cookies.session));
          const [site, post] = await Promise.all([
            getLocalizedSite(lang),
            getPublicPostBySlug(slug, lang, isAdmin)
          ]);
          if (post) {
            const blogLabel = lang === 'en' ? 'Writing' : 'Tulisan';
            title = `${post.title} — ${site.name || blogLabel}`;
            description = post.excerpt || post.title;
            ogImage = post.cover || '';
            initialData = { lang, site, post };
          } else {
            statusCode = 404;
            title = lang === 'en' ? 'Not found' : 'Halaman tidak ditemukan';
            initialData = { lang, site };
          }
        } else {
          statusCode = 404;
          const site = await getLocalizedSite(lang).catch(() => null);
          title = lang === 'en' ? 'Page not found' : 'Halaman tidak ditemukan';
          initialData = { lang, site };
        }
      } catch (err) {
        console.error('SSR data preload skipped:', err.message);
      }
    }

    const origin = getOrigin(req);
    const canonicalUrl = `${origin}${pathname === '/index.html' ? '/' : pathname}`;
    let jsonLd = null;

    if (!isAdminRoute && initialData.site) {
      if (pathname.startsWith('/blog/') && initialData.post) {
        const p = initialData.post;
        jsonLd = {
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          headline: p.title,
          description: p.excerpt || p.title,
          datePublished: p.date,
          dateModified: p.updatedAt || p.date,
          url: canonicalUrl,
          inLanguage: lang,
          ...(p.cover ? { image: p.cover } : {}),
          author: {
            '@type': 'Person',
            name: initialData.site.name || 'Author',
            url: origin
          }
        };
      } else if (pathname === '/' || pathname === '/index.html') {
        const s = initialData.site;
        jsonLd = {
          '@context': 'https://schema.org',
          '@type': 'Person',
          name: s.name || '',
          jobTitle: s.role || '',
          description: s.tagline || '',
          url: origin,
          ...(s.avatar ? { image: s.avatar } : {}),
          sameAs: (s.socials || []).map((x) => x.url).filter(Boolean)
        };
      }
    }

    const metaTags = [
      `<title>${escapeAttr(title)}</title>`,
      `<meta name="description" content="${escapeAttr(description)}">`,
      `<link rel="canonical" href="${escapeAttr(canonicalUrl)}">`,
      `<link rel="alternate" type="application/rss+xml" title="${escapeAttr(title)} RSS" href="/rss.xml">`,
      `<meta property="og:title" content="${escapeAttr(title)}">`,
      `<meta property="og:description" content="${escapeAttr(description)}">`,
      `<meta property="og:url" content="${escapeAttr(canonicalUrl)}">`,
      `<meta property="og:type" content="${pathname.startsWith('/blog/') ? 'article' : 'website'}">`,
      `<meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}">`,
      ogImage ? `<meta property="og:image" content="${escapeAttr(ogImage)}">` : '',
      isAdminRoute ? `<meta name="robots" content="noindex, nofollow">` : '',
      jsonLd ? `<script type="application/ld+json">${safeJsonScript(jsonLd)}</script>` : ''
    ]
      .filter(Boolean)
      .join('\n  ');

    let html = template
      .replace(/<html lang="[^"]*">/, `<html lang="${lang}">`)
      .replace(/<title>[\s\S]*?<\/title>/, metaTags)
      .replace(
        '</head>',
        `<script id="__INITIAL_DATA__" type="application/json">${safeJsonScript(initialData)}</script>\n</head>`
      );

    if (isAdminRoute || statusCode === 404) {
      res.set('Cache-Control', 'no-store');
    } else {
      setPublicCache(res);
    }

    res.status(statusCode).type('html').send(html);
  } catch (err) {
    next(err);
  }
}

app.get(['/', '/blog', '/blog/*', '/admin', '/admin/*'], renderSpa);

app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Endpoint tidak ada.' });
  }
  return renderSpa(req, res, next);
});

app.use((err, req, res, next) => {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return res.status(413).json({ error: 'Ukuran data terlalu besar.' });
  }
  if (err?.type === 'entity.parse.failed' || err?.status === 400) {
    return res.status(400).json({ error: 'Format JSON tidak valid.' });
  }
  console.error(err);
  if (req.path.startsWith('/api/')) {
    return res.status(500).json({ error: 'Terjadi masalah di server. Coba lagi sebentar lagi.' });
  }
  res.status(500).send('Terjadi masalah di server.');
});

const isMain = Boolean(process.argv[1] && path.resolve(process.argv[1]) === __filename);
if (isMain) {
  db.ensureSchema()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`\n  Situs jalan di http://localhost:${PORT}`);
        console.log(`  Panel admin  di http://localhost:${PORT}/admin`);
        if (!imagekitReady) console.log('  Catatan: kunci ImageKit belum diisi, upload gambar belum aktif.');
        if (!process.env.DATABASE_URL) console.log('  Catatan: DATABASE_URL belum diisi, situs tidak bisa membaca data.\n');
        else console.log('');
      });
    })
    .catch((err) => {
      console.error('Gagal menyiapkan database:', err.message);
      process.exit(1);
    });
}

export default app;
