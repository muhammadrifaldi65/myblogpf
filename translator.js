/**
 * Layanan penerjemahan otomatis ringan (ID <-> EN) yang menjaga format Markdown.
 * Tidak memerlukan API key eksternal secara bawaan, dengan fallback otomatis
 * dan perlindungan untuk blok kode, inline code, serta tautan/gambar.
 */

const MAX_CHUNK = 1350;
const REQUEST_TIMEOUT_MS = 8500;

function protectMarkdown(text) {
  const tokens = [];
  const hold = (match) => {
    const id = tokens.length;
    tokens.push(match);
    return `XZPH${id}ZX`;
  };

  let out = String(text || '');
  // 1. Blok kode berpagar ```...```
  out = out.replace(/```[\s\S]*?```/g, hold);
  // 2. Inline code `...`
  out = out.replace(/`[^`\n]+`/g, hold);
  // 3. Tujuan tautan & gambar Markdown ](url)
  out = out.replace(/\]\(([^)\s]+(?:\s+"[^"]*")?)\)/g, (m, url) => `](${hold(url)})`);
  // 4. URL mentah http(s)://...
  out = out.replace(/https?:\/\/[^\s)>\]]+/g, hold);
  // 5. Tag HTML mentah
  out = out.replace(/<\/?[a-zA-Z][^>]*>/g, hold);

  return { text: out, tokens };
}

function restoreMarkdown(text, tokens) {
  if (!tokens.length) return text;
  return String(text || '').replace(/XZPH\s*(\d+)\s*ZX/gi, (_, idx) => {
    const value = tokens[Number(idx)];
    return value !== undefined ? value : '';
  });
}

function splitIntoChunks(text, maxLen = MAX_CHUNK) {
  if (text.length <= maxLen) return [text];

  const blocks = text.split(/(\n{2,})/);
  const chunks = [];
  let buffer = '';

  for (const block of blocks) {
    if ((buffer + block).length <= maxLen) {
      buffer += block;
      continue;
    }

    if (buffer) {
      chunks.push(buffer);
      buffer = '';
    }

    if (block.length <= maxLen) {
      buffer = block;
      continue;
    }

    // Pecah per baris kalau satu paragraf sangat panjang
    const lines = block.split(/(\n)/);
    for (const line of lines) {
      if ((buffer + line).length <= maxLen) {
        buffer += line;
      } else {
        if (buffer) chunks.push(buffer);
        if (line.length <= maxLen) {
          buffer = line;
        } else {
          // Pecah per kalimat sebagai upaya terakhir
          const parts = line.match(new RegExp(`.{1,${maxLen}}(?:\\s|$)|.{1,${maxLen}}`, 'g')) || [line];
          chunks.push(...parts.slice(0, -1));
          buffer = parts[parts.length - 1] || '';
        }
      }
    }
  }

  if (buffer) chunks.push(buffer);
  return chunks;
}

async function translateViaGoogle(text, from, to) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(from)}&tl=${encodeURIComponent(to)}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!res.ok) throw new Error(`Google Translate HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error('Format respons Google Translate tidak valid');
  }
  return data[0].map((part) => (Array.isArray(part) ? part[0] || '' : '')).join('');
}

async function translateViaMyMemory(text, from, to) {
  if (text.length > 480) throw new Error('Teks terlalu panjang untuk MyMemory');
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(`${from}|${to}`)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
  const data = await res.json();
  const translated = data?.responseData?.translatedText;
  if (!translated || data?.responseStatus >= 400) {
    throw new Error('MyMemory gagal menerjemahkan');
  }
  return translated;
}

async function translateChunk(chunk, from, to) {
  if (!chunk || !chunk.trim()) return chunk;
  // Pertahankan whitespace pembuka/penutup persis seperti aslinya
  const lead = chunk.match(/^\s*/)[0];
  const trail = chunk.match(/\s*$/)[0];
  const core = chunk.trim();
  if (!core) return chunk;

  try {
    const out = await translateViaGoogle(core, from, to);
    return lead + out + trail;
  } catch {
    try {
      const subChunks = splitIntoChunks(core, 440);
      const translatedParts = [];
      for (const sub of subChunks) {
        translatedParts.push(await translateViaMyMemory(sub.trim(), from, to));
      }
      return lead + translatedParts.join(' ') + trail;
    } catch {
      return null;
    }
  }
}

async function translateText(text, from = 'id', to = 'en', { markdown = false } = {}) {
  const raw = String(text || '');
  if (!raw.trim() || from === to) return raw;

  const { text: safe, tokens } = markdown ? protectMarkdown(raw) : { text: raw, tokens: [] };
  const chunks = splitIntoChunks(safe);

  // Terjemahkan secara paralel terbatas (maks 3 bersamaan) agar cepat namun sopan
  const results = new Array(chunks.length);
  const concurrency = 3;
  let index = 0;

  async function worker() {
    while (index < chunks.length) {
      const i = index++;
      const translated = await translateChunk(chunks[i], from, to);
      if (translated === null) {
        results[i] = null;
      } else {
        results[i] = translated;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, chunks.length) }, worker));

  if (results.some((r) => r === null)) return null;
  const joined = results.join('');
  return markdown ? restoreMarkdown(joined, tokens) : joined;
}

const ARRAY_SEP = '\nXZSEPZX\n';

async function translateStringList(items = [], from = 'id', to = 'en') {
  const clean = (Array.isArray(items) ? items : []).map((s) => String(s || '').trim());
  if (!clean.length || from === to) return clean;

  const joined = clean.join(ARRAY_SEP);
  const translated = await translateText(joined, from, to);
  if (!translated) return null;

  const parts = translated.split(/\s*XZSEPZX\s*/i).map((s) => s.trim());
  if (parts.length === clean.length) return parts;

  // Fallback jika jumlah item tidak cocok
  const individual = await Promise.all(clean.map((item) => translateText(item, from, to)));
  return individual.map((v, i) => (v && v.trim() ? v.trim() : clean[i]));
}

async function translatePostFields(post, from = 'id', to = 'en', { includeContent = true } = {}) {
  const [title, excerpt, tags, content] = await Promise.all([
    post.title ? translateText(post.title, from, to) : '',
    post.excerpt ? translateText(post.excerpt, from, to) : '',
    Array.isArray(post.tags) && post.tags.length ? translateStringList(post.tags, from, to) : [],
    includeContent && post.content ? translateText(post.content, from, to, { markdown: true }) : ''
  ]);

  if (post.title && title === null) return null;

  const result = {
    title: title || post.title || '',
    excerpt: excerpt !== null ? excerpt : post.excerpt || '',
    tags: Array.isArray(tags) ? tags : post.tags || []
  };

  if (includeContent) {
    if (post.content && content === null) return null;
    result.content = content !== null ? content : post.content || '';
  }

  return result;
}

async function translateSiteFields(site, from = 'id', to = 'en') {
  const baseFields = [
    site.role || '',
    site.tagline || '',
    site.location || '',
    site.available || ''
  ];

  const projects = Array.isArray(site.projects) ? site.projects : [];
  const experience = Array.isArray(site.experience) ? site.experience : [];

  const [baseTranslated, aboutTranslated, skillsTranslated, projectsTranslated, expTranslated] =
    await Promise.all([
      translateStringList(baseFields, from, to),
      site.about ? translateText(site.about, from, to) : '',
      Array.isArray(site.skills) && site.skills.length
        ? translateStringList(site.skills, from, to)
        : [],
      Promise.all(
        projects.map(async (p) => {
          const [texts, tags] = await Promise.all([
            translateStringList([p.title || '', p.summary || ''], from, to),
            Array.isArray(p.tags) && p.tags.length ? translateStringList(p.tags, from, to) : []
          ]);
          return {
            title: texts?.[0] ?? p.title ?? '',
            summary: texts?.[1] ?? p.summary ?? '',
            tags: Array.isArray(tags) ? tags : p.tags || []
          };
        })
      ),
      Promise.all(
        experience.map(async (e) => {
          const texts = await translateStringList(
            [e.period || '', e.title || '', e.org || '', e.note || ''],
            from,
            to
          );
          return {
            period: texts?.[0] ?? e.period ?? '',
            title: texts?.[1] ?? e.title ?? '',
            org: texts?.[2] ?? e.org ?? '',
            note: texts?.[3] ?? e.note ?? ''
          };
        })
      )
    ]);

  if (!baseTranslated && (site.role || site.tagline)) return null;

  return {
    role: baseTranslated?.[0] ?? site.role ?? '',
    tagline: baseTranslated?.[1] ?? site.tagline ?? '',
    about: aboutTranslated !== null ? aboutTranslated : site.about || '',
    location: baseTranslated?.[2] ?? site.location ?? '',
    available: baseTranslated?.[3] ?? site.available ?? '',
    skills: Array.isArray(skillsTranslated) ? skillsTranslated : site.skills || [],
    projects: projectsTranslated,
    experience: expTranslated
  };
}

export {
  translateText,
  translateStringList,
  translatePostFields,
  translateSiteFields
};

export default {
  translateText,
  translateStringList,
  translatePostFields,
  translateSiteFields
};
