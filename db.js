import pg from 'pg';
const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  console.warn(
    '\n  Peringatan: DATABASE_URL belum diisi di .env — server tidak akan bisa membaca atau menulis data.\n'
  );
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('localhost') ? false : { rejectUnauthorized: true },
  max: process.env.VERCEL ? 1 : 10
});

pool.on('error', (err) => {
  console.error('Koneksi database bermasalah tanpa terduga:', err.message);
});

async function query(text, params) {
  return pool.query(text, params);
}

const DEFAULT_SITE = {
  name: 'Nama Kamu',
  role: 'Desainer & Pengembang Web',
  tagline: 'Saya merancang dan membangun produk digital yang rapi, cepat, dan enak dipakai.',
  about:
    'Tulis cerita singkat tentang dirimu di sini. Apa yang kamu kerjakan, bagaimana cara kamu bekerja, dan hal apa yang sedang kamu pelajari sekarang.',
  location: 'Jakarta, Indonesia',
  available: 'Terbuka untuk proyek freelance',
  email: 'halo@contoh.com',
  avatar: '',
  heroCover: '',
  heroCoverOpacity: 20,
  socials: [
    { label: 'Instagram', url: 'https://instagram.com/' },
    { label: 'LinkedIn', url: 'https://linkedin.com/' },
    { label: 'GitHub', url: 'https://github.com/' }
  ],
  skills: ['Desain antarmuka', 'HTML & CSS', 'JavaScript', 'Branding', 'Fotografi'],
  projects: [
    {
      title: 'Nama proyek pertama',
      year: '2025',
      summary: 'Ringkasan singkat proyek: masalahnya apa, dan apa yang kamu kerjakan.',
      tags: ['Web', 'Desain'],
      url: '',
      image: ''
    }
  ],
  experience: [
    {
      period: '2023 — sekarang',
      title: 'Peran kamu',
      org: 'Nama perusahaan',
      note: 'Satu kalimat soal tanggung jawabmu.'
    }
  ],
  translations: {
    en: {
      role: 'Designer & Web Developer',
      tagline: 'I design and build digital products that feel calm, fast, and thoughtful.',
      about:
        'Write a short story about yourself here. What you work on, how you approach craft, and what you are exploring right now.',
      location: 'Jakarta, Indonesia',
      available: 'Open for freelance projects',
      skills: ['Interface Design', 'HTML & CSS', 'JavaScript', 'Branding', 'Photography'],
      projects: [
        {
          title: 'First project title',
          summary: 'A short summary of the project: the problem and what you built.',
          tags: ['Web', 'Design']
        }
      ],
      experience: [
        {
          period: '2023 — present',
          title: 'Your role',
          org: 'Company name',
          note: 'One concise sentence describing your work.'
        }
      ]
    }
  }
};

let ensured = null;
function ensureSchema() {
  if (!ensured) {
    ensured = (async () => {
      await query(`
        CREATE TABLE IF NOT EXISTS posts (
          id           UUID PRIMARY KEY,
          slug         TEXT UNIQUE NOT NULL,
          title        TEXT NOT NULL,
          excerpt      TEXT NOT NULL DEFAULT '',
          content      TEXT NOT NULL DEFAULT '',
          cover        TEXT NOT NULL DEFAULT '',
          tags         JSONB NOT NULL DEFAULT '[]',
          status       TEXT NOT NULL DEFAULT 'draft',
          date         TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
          reading_time INT NOT NULL DEFAULT 1,
          views        INT NOT NULL DEFAULT 0,
          translations JSONB NOT NULL DEFAULT '{}'::jsonb
        );
      `);

      await query(`ALTER TABLE posts ADD COLUMN IF NOT EXISTS reading_time INT NOT NULL DEFAULT 0;`);
      await query(`ALTER TABLE posts ADD COLUMN IF NOT EXISTS views INT NOT NULL DEFAULT 0;`);
      await query(`ALTER TABLE posts ADD COLUMN IF NOT EXISTS translations JSONB NOT NULL DEFAULT '{}'::jsonb;`);
      await query(`
        UPDATE posts
        SET reading_time = GREATEST(
          1,
          CEIL(COALESCE(array_length(regexp_split_to_array(BTRIM(content), E'\\s+'), 1), 0) / 200.0)::INT
        )
        WHERE reading_time = 0;
      `);
      await query(`ALTER TABLE posts ALTER COLUMN reading_time SET DEFAULT 1;`);
      await query(`CREATE INDEX IF NOT EXISTS posts_status_date_idx ON posts (status, date DESC);`);

      await query(`
        CREATE TABLE IF NOT EXISTS site (
          id    INT PRIMARY KEY DEFAULT 1,
          data  JSONB NOT NULL,
          CONSTRAINT site_single_row CHECK (id = 1)
        );
      `);
      const existing = await query('SELECT 1 FROM site WHERE id = 1');
      if (existing.rowCount === 0) {
        await query('INSERT INTO site (id, data) VALUES (1, $1)', [JSON.stringify(DEFAULT_SITE)]);
      }

      await query(`
        CREATE TABLE IF NOT EXISTS messages (
          id         UUID PRIMARY KEY,
          name       TEXT NOT NULL,
          email      TEXT NOT NULL,
          message    TEXT NOT NULL,
          read       BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
      await query(`CREATE INDEX IF NOT EXISTS messages_created_idx ON messages (created_at DESC);`);

      await query(`
        CREATE TABLE IF NOT EXISTS login_attempts (
          ip           TEXT PRIMARY KEY,
          count        INT NOT NULL DEFAULT 0,
          locked_until TIMESTAMPTZ
        );
      `);
    })();
  }
  return ensured;
}

/* ---------------- pemetaan baris <-> objek ---------------- */

function rowToPost(row) {
  const post = {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    cover: row.cover,
    tags: Array.isArray(row.tags) ? row.tags : [],
    status: row.status,
    date: row.date.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    readingTime: row.reading_time || 1,
    views: Number(row.views) || 0,
    translations: row.translations && typeof row.translations === 'object' ? row.translations : {}
  };
  if (typeof row.content === 'string') post.content = row.content;
  return post;
}

function rowToMessage(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    message: row.message,
    read: Boolean(row.read),
    createdAt: row.created_at.toISOString()
  };
}

async function getAllPosts() {
  await ensureSchema();
  const { rows } = await query('SELECT * FROM posts ORDER BY date DESC');
  return rows.map(rowToPost);
}

async function getPostSummaries() {
  await ensureSchema();
  const { rows } = await query(`
    SELECT
      id, slug, title, excerpt, cover, tags, status, date, updated_at, reading_time, views,
      CASE
        WHEN translations ? 'en' THEN jsonb_build_object(
          'en',
          jsonb_build_object(
            'title', translations->'en'->'title',
            'excerpt', translations->'en'->'excerpt',
            'tags', translations->'en'->'tags',
            'sourceHash', translations->'en'->'sourceHash'
          )
        )
        ELSE '{}'::jsonb
      END AS translations
    FROM posts
    ORDER BY date DESC
  `);
  return rows.map(rowToPost);
}

async function getPostBySlug(slug) {
  await ensureSchema();
  const { rows } = await query('SELECT * FROM posts WHERE slug = $1', [slug]);
  return rows[0] ? rowToPost(rows[0]) : null;
}

async function getPostById(id) {
  await ensureSchema();
  const { rows } = await query('SELECT * FROM posts WHERE id = $1', [id]);
  return rows[0] ? rowToPost(rows[0]) : null;
}

async function getPostNavigation(slug) {
  await ensureSchema();
  const { rows } = await query(
    `WITH ordered AS (
       SELECT
         slug,
         LAG(slug) OVER (ORDER BY date DESC, id ASC) AS prev_slug,
         LAG(title) OVER (ORDER BY date DESC, id ASC) AS prev_title,
         LAG(translations->'en'->>'title') OVER (ORDER BY date DESC, id ASC) AS prev_title_en,
         LEAD(slug) OVER (ORDER BY date DESC, id ASC) AS next_slug,
         LEAD(title) OVER (ORDER BY date DESC, id ASC) AS next_title,
         LEAD(translations->'en'->>'title') OVER (ORDER BY date DESC, id ASC) AS next_title_en
       FROM posts
       WHERE status = 'published'
     )
     SELECT prev_slug, prev_title, prev_title_en, next_slug, next_title, next_title_en
     FROM ordered
     WHERE slug = $1`,
    [slug]
  );
  const row = rows[0];
  if (!row) return { prev: null, next: null };
  return {
    prev: row.prev_slug
      ? { slug: row.prev_slug, title: row.prev_title, titleEn: row.prev_title_en || '' }
      : null,
    next: row.next_slug
      ? { slug: row.next_slug, title: row.next_title, titleEn: row.next_title_en || '' }
      : null
  };
}

async function slugExists(slug, excludeId) {
  await ensureSchema();
  const { rows } = excludeId
    ? await query('SELECT 1 FROM posts WHERE slug = $1 AND id <> $2', [slug, excludeId])
    : await query('SELECT 1 FROM posts WHERE slug = $1', [slug]);
  return rows.length > 0;
}

async function insertPost(post) {
  await ensureSchema();
  const { rows } = await query(
    `INSERT INTO posts (id, slug, title, excerpt, content, cover, tags, status, date, updated_at, reading_time, translations)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$11)
     RETURNING *`,
    [
      post.id,
      post.slug,
      post.title,
      post.excerpt,
      post.content,
      post.cover,
      JSON.stringify(post.tags || []),
      post.status,
      post.date,
      post.readingTime,
      JSON.stringify(post.translations || {})
    ]
  );
  return rowToPost(rows[0]);
}

async function updatePost(id, patch) {
  await ensureSchema();
  const { rows } = await query(
    `UPDATE posts SET
       slug = $2, title = $3, excerpt = $4, content = $5, cover = $6,
       tags = $7, status = $8, date = $9, updated_at = now(), reading_time = $10,
       translations = $11
     WHERE id = $1
     RETURNING *`,
    [
      id,
      patch.slug,
      patch.title,
      patch.excerpt,
      patch.content,
      patch.cover,
      JSON.stringify(patch.tags || []),
      patch.status,
      patch.date,
      patch.readingTime,
      JSON.stringify(patch.translations || {})
    ]
  );
  return rows[0] ? rowToPost(rows[0]) : null;
}

async function patchPostTranslations(id, lang, langPatch) {
  await ensureSchema();
  await query(
    `UPDATE posts
     SET translations = COALESCE(translations, '{}'::jsonb) ||
       jsonb_build_object($2::text, COALESCE(translations->$2::text, '{}'::jsonb) || $3::jsonb)
     WHERE id = $1`,
    [id, lang, JSON.stringify(langPatch || {})]
  );
}

async function incrementPostViews(slug) {
  await ensureSchema();
  const { rows } = await query(
    `UPDATE posts
     SET views = views + 1
     WHERE slug = $1 AND status = 'published'
     RETURNING views`,
    [slug]
  );
  return rows[0] ? Number(rows[0].views) : null;
}

async function deletePost(id) {
  await ensureSchema();
  const { rowCount } = await query('DELETE FROM posts WHERE id = $1', [id]);
  return rowCount > 0;
}

async function getSite() {
  await ensureSchema();
  const { rows } = await query('SELECT data FROM site WHERE id = 1');
  return { ...DEFAULT_SITE, ...(rows[0]?.data || {}) };
}

async function saveSite(next) {
  await ensureSchema();
  await query('UPDATE site SET data = $1 WHERE id = 1', [JSON.stringify(next)]);
  return next;
}

/* ---------------- pesan kontak (inbox admin) ---------------- */

async function insertMessage(msg) {
  await ensureSchema();
  const { rows } = await query(
    `INSERT INTO messages (id, name, email, message)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [msg.id, msg.name, msg.email, msg.message]
  );
  return rowToMessage(rows[0]);
}

async function getMessages() {
  await ensureSchema();
  const { rows } = await query('SELECT * FROM messages ORDER BY created_at DESC LIMIT 200');
  return rows.map(rowToMessage);
}

async function markMessageRead(id, read) {
  await ensureSchema();
  const { rows } = await query(
    'UPDATE messages SET read = $2 WHERE id = $1 RETURNING *',
    [id, Boolean(read)]
  );
  return rows[0] ? rowToMessage(rows[0]) : null;
}

async function deleteMessage(id) {
  await ensureSchema();
  const { rowCount } = await query('DELETE FROM messages WHERE id = $1', [id]);
  return rowCount > 0;
}

/* ---------------- proteksi brute-force login (tahan cold-start Vercel) ---------------- */

async function getLoginAttempt(ip) {
  await ensureSchema();
  const { rows } = await query('SELECT count, locked_until FROM login_attempts WHERE ip = $1', [ip]);
  if (!rows[0]) return { count: 0, lockedUntil: 0 };
  return {
    count: Number(rows[0].count) || 0,
    lockedUntil: rows[0].locked_until ? new Date(rows[0].locked_until).getTime() : 0
  };
}

async function recordLoginFailure(ip, maxAttempts = 5, lockMs = 120_000) {
  await ensureSchema();
  const cur = await getLoginAttempt(ip);
  const nextCount = cur.count + 1;
  if (nextCount >= maxAttempts) {
    const until = new Date(Date.now() + lockMs);
    await query(
      `INSERT INTO login_attempts (ip, count, locked_until)
       VALUES ($1, 0, $2)
       ON CONFLICT (ip) DO UPDATE SET count = 0, locked_until = $2`,
      [ip, until]
    );
    return { lockedUntil: until.getTime() };
  }
  await query(
    `INSERT INTO login_attempts (ip, count, locked_until)
     VALUES ($1, $2, NULL)
     ON CONFLICT (ip) DO UPDATE SET count = $2, locked_until = NULL`,
    [ip, nextCount]
  );
  return { lockedUntil: 0 };
}

async function clearLoginAttempt(ip) {
  await ensureSchema();
  await query('DELETE FROM login_attempts WHERE ip = $1', [ip]);
}

export default {
  query,
  ensureSchema,
  DEFAULT_SITE,
  getAllPosts,
  getPostSummaries,
  getPostBySlug,
  getPostById,
  getPostNavigation,
  slugExists,
  insertPost,
  updatePost,
  patchPostTranslations,
  incrementPostViews,
  deletePost,
  getSite,
  saveSite,
  insertMessage,
  getMessages,
  markMessageRead,
  deleteMessage,
  getLoginAttempt,
  recordLoginFailure,
  clearLoginAttempt
};
