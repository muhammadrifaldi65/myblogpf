/* Helper yang dipakai semua halaman */

const api = {
  async get(url) {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Gagal memuat data.');
    return res.json();
  },
  async send(method, url, body) {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Permintaan gagal.');
    return data;
  }
};

const esc = (value = '') =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const formatDate = (value) =>
  new Date(value).toLocaleDateString(document.documentElement.lang === 'en' ? 'en-US' : 'id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

const shortDate = (value) =>
  new Date(value).toLocaleDateString(document.documentElement.lang === 'en' ? 'en-US' : 'id-ID', { day: '2-digit', month: 'short', year: 'numeric' });

/* Gambar ImageKit bisa diminta dalam ukuran tertentu lewat parameter tr */
function thumb(url, width = 900) {
  if (!url) return '';
  if (!url.includes('imagekit.io')) return url;
  /* Lewat domain sendiri (/img/...) supaya tidak kena DNS ISP yang salah arah.
     vercel.json meneruskan /img/* ke ImageKit. */
  url = url.replace(/^https?:\/\/ik\.imagekit\.io\/[^/]+\//, '/img/');
  return url + (url.includes('?') ? '&' : '?') + `tr=w-${width},q-80,f-auto`;
}

const translations = {
  id: { skip: 'Lompat ke konten', about: 'Tentang', projects: 'Proyek', blog: 'Tulisan', contact: 'Kontak', menu: 'Menu', close: 'Tutup', projectNote: 'Pekerjaan dan eksperimen yang saya kerjakan.', latest: 'Tulisan terbaru', allPosts: 'Semua tulisan', loading: 'Memuat tulisan…', footer: 'Punya proyek atau ingin menyapa?', blogNote: 'Catatan proses, percobaan, dan hal yang sedang dipelajari.', search: 'Cari judul atau isi tulisan', all: 'Semua', read: 'menit baca', noProjects: 'Belum ada proyek', noProjectsDetail: 'Proyek akan tampil di sini setelah diterbitkan.', noPosts: 'Belum ada tulisan', noPostsDetail: 'Tulisan akan muncul di sini setelah diterbitkan.', noMatch: 'Tidak ada yang cocok', noMatchDetail: 'Coba kata kunci lain atau hapus filter topik.', loadError: 'Tulisan gagal dimuat', loadErrorDetail: 'Periksa koneksi lalu muat ulang halaman.', back: 'Kembali ke daftar tulisan', previous: 'Tulisan sebelumnya', next: 'Tulisan berikutnya', newest: 'Ini yang paling baru', oldest: 'Ini yang paling lama', draft: 'Draf — hanya terlihat olehmu', notFound: 'Tulisan tidak ditemukan', notFoundDetail: 'Alamatnya mungkin salah atau tulisannya sudah dihapus.' },
  en: { skip: 'Skip to content', about: 'About', projects: 'Projects', blog: 'Writing', contact: 'Contact', menu: 'Menu', close: 'Close', projectNote: 'Work and experiments I have made.', latest: 'Latest writing', allPosts: 'All writing', loading: 'Loading writing…', footer: 'Have a project or just want to say hello?', blogNote: 'Notes on process, experiments, and what I am learning.', search: 'Search titles or writing', all: 'All', read: 'min read', noProjects: 'No projects yet', noProjectsDetail: 'Projects will appear here when published.', noPosts: 'No writing yet', noPostsDetail: 'Writing will appear here when published.', noMatch: 'No matches', noMatchDetail: 'Try another search or remove the topic filter.', loadError: 'Could not load writing', loadErrorDetail: 'Check your connection and reload the page.', back: 'Back to writing', previous: 'Previous article', next: 'Next article', newest: 'This is the newest', oldest: 'This is the oldest', draft: 'Draft — only visible to you', notFound: 'Article not found', notFoundDetail: 'The address may be incorrect or the article was removed.' }
};
let language = 'id';
try { language = localStorage.getItem('language') === 'en' ? 'en' : 'id'; } catch {}
document.documentElement.lang = language;
const t = (key) => translations[document.documentElement.lang][key];
function paintLanguage() {
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); el.setAttribute('aria-label', t(el.dataset.i18nPlaceholder)); });
  document.querySelectorAll('[data-lang]').forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.lang === document.documentElement.lang)));
  const toggle = document.querySelector('.nav__toggle');
  if (toggle) toggle.textContent = document.getElementById('nav').dataset.open === 'true' ? t('close') : t('menu');
}
document.addEventListener('DOMContentLoaded', () => {
  paintLanguage();
  document.querySelectorAll('[data-lang]').forEach((button) => button.addEventListener('click', () => {
    document.documentElement.lang = button.dataset.lang;
    try { localStorage.setItem('language', button.dataset.lang); } catch {}
    paintLanguage();
    document.dispatchEvent(new Event('languagechange'));
  }));
});

/* Menu mobile */
document.addEventListener('DOMContentLoaded', () => {
  const toggle = document.querySelector('.nav__toggle');
  const nav = document.getElementById('nav');
  if (toggle && nav) {
    toggle.addEventListener('click', () => {
      const open = nav.dataset.open === 'true';
      nav.dataset.open = String(!open);
      toggle.setAttribute('aria-expanded', String(!open));
      toggle.textContent = open ? t('menu') : t('close');
    });
    nav.addEventListener('click', (e) => {
      if (e.target.tagName === 'A') {
        nav.dataset.open = 'false';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.textContent = t('menu');
      }
    });
  }

  const year = document.querySelector('[data-year]');
  if (year) year.textContent = new Date().getFullYear();
});

/* Isi elemen bertanda data-site="field" dengan data profil */
function paintSite(site) {
  document.querySelectorAll('[data-site]').forEach((el) => {
    const value = site[el.dataset.site];
    if (value) el.textContent = value;
  });
  document.querySelectorAll('[data-site-email]').forEach((el) => {
    el.textContent = site.email || '';
    el.href = `mailto:${site.email || ''}`;
  });
  if (site.name) document.title = document.title.replace(/^Portofolio/, site.name);
}