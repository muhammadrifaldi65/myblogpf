const cache = new Map();
const inflight = new Map();

function readInitialData() {
  try {
    const el = document.getElementById('__INITIAL_DATA__');
    if (!el) return null;
    return JSON.parse(el.textContent || '{}');
  } catch {
    return null;
  }
}

export const INITIAL_DATA = readInitialData();

if (INITIAL_DATA && INITIAL_DATA.lang) {
  const lang = INITIAL_DATA.lang === 'en' ? 'en' : 'id';
  if (INITIAL_DATA.site) cache.set(`site:${lang}`, INITIAL_DATA.site);
  if (INITIAL_DATA.posts) cache.set(`posts:${lang}`, INITIAL_DATA.posts);
  if (INITIAL_DATA.latestPosts) cache.set(`posts:${lang}:limit:4`, INITIAL_DATA.latestPosts);
  if (INITIAL_DATA.post) cache.set(`post:${INITIAL_DATA.post.slug}:${lang}`, INITIAL_DATA.post);
}

export function clearClientCache() {
  cache.clear();
}

export const api = {
  async get(url) {
    const res = await fetch(url, { credentials: 'same-origin' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Gagal memuat data.');
    return data;
  },
  async send(method, url, body) {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Permintaan gagal.');
    return data;
  }
};

function dedupedGet(key, url) {
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  if (inflight.has(key)) return inflight.get(key);
  const req = api
    .get(url)
    .then((data) => {
      cache.set(key, data);
      return data;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, req);
  return req;
}

export function getCachedSite(lang) {
  return cache.get(`site:${lang}`) || null;
}

export function fetchSite(lang = 'id') {
  return dedupedGet(`site:${lang}`, `/api/site?lang=${lang}`);
}

export function getCachedPosts(lang, limit = 0) {
  if (limit && cache.has(`posts:${lang}:limit:${limit}`)) {
    return cache.get(`posts:${lang}:limit:${limit}`);
  }
  const all = cache.get(`posts:${lang}`);
  if (all) return limit ? all.slice(0, limit) : all;
  return null;
}

export function fetchPosts(lang = 'id', limit = 0) {
  if (limit && cache.has(`posts:${lang}`)) {
    return Promise.resolve(cache.get(`posts:${lang}`).slice(0, limit));
  }
  const key = limit ? `posts:${lang}:limit:${limit}` : `posts:${lang}`;
  const url = limit ? `/api/posts?lang=${lang}&limit=${limit}` : `/api/posts?lang=${lang}`;
  return dedupedGet(key, url);
}

export function getCachedPost(slug, lang) {
  return cache.get(`post:${slug}:${lang}`) || null;
}

export function fetchPost(slug, lang = 'id') {
  return dedupedGet(`post:${slug}:${lang}`, `/api/posts/${encodeURIComponent(slug)}?lang=${lang}`);
}

export function prefetchPosts(lang = 'id') {
  fetchPosts(lang).catch(() => {});
}

export function prefetchPost(slug, lang = 'id') {
  if (!slug) return;
  fetchPost(slug, lang).catch(() => {});
}

export function thumb(url, width = 900) {
  if (!url) return '';
  if (!url.includes('imagekit.io')) return url;
  const proxied = url.replace(/^https?:\/\/ik\.imagekit\.io\/[^/]+\//, '/img/');
  return proxied + (proxied.includes('?') ? '&' : '?') + `tr=w-${width},q-82,f-auto`;
}
