export const DICT = {
  id: {
    skip: 'Lompat ke konten',
    about: 'Tentang',
    experience: 'Riwayat',
    projects: 'Proyek',
    blog: 'Tulisan',
    contact: 'Kontak',
    menu: 'Menu',
    close: 'Tutup',
    readWriting: 'Baca tulisan',
    getInTouch: 'Hubungi',
    selectedWork: 'Proyek pilihan',
    latest: 'Tulisan terbaru',
    allPosts: 'Semua tulisan',
    loading: 'Memuat…',
    translating: 'Menyiapkan versi bahasa…',
    footer: 'Punya proyek, gagasan, atau sekadar ingin menyapa?',
    contactTitle: 'Mari berbincang',
    contactSub: 'Kirim pesan langsung lewat formulir di samping, atau hubungi saya melalui surel.',
    contactName: 'Nama',
    contactNamePlaceholder: 'Nama kamu',
    contactEmail: 'Surel',
    contactEmailPlaceholder: 'nama@email.com',
    contactMessage: 'Pesan',
    contactMessagePlaceholder: 'Ceritakan singkat tentang proyek atau hal yang ingin kamu diskusikan…',
    contactSend: 'Kirim pesan',
    contactSending: 'Mengirim…',
    contactSent: 'Pesan terkirim. Terima kasih sudah menghubungi — saya akan segera membalas.',
    blogNote: 'Catatan proses, eksperimen, dan hal-hal yang sedang saya pelajari.',
    searchPlaceholder: 'Cari judul, topik, atau ringkasan…',
    all: 'Semua',
    read: 'menit baca',
    views: (n) => `${n.toLocaleString('id-ID')} kali dibaca`,
    toc: 'Daftar isi',
    copyCode: 'Salin',
    copiedCode: 'Tersalin ✓',
    copyLink: 'Salin tautan',
    copiedLink: 'Tautan disalin ✓',
    share: 'Bagikan',
    sharePrompt: 'Bermanfaat? Bagikan tulisan ini',
    backToTop: 'Ke atas',
    noProjects: 'Belum ada proyek',
    noProjectsDetail: 'Proyek pilihan akan tampil di sini setelah ditambahkan.',
    noPosts: 'Belum ada tulisan',
    noPostsDetail: 'Tulisan akan muncul di sini setelah diterbitkan.',
    noMatch: 'Tidak ada yang cocok',
    noMatchDetail: 'Coba kata kunci lain atau pilih topik berbeda.',
    loadError: 'Gagal memuat konten',
    loadErrorDetail: 'Periksa koneksi internet lalu muat ulang halaman.',
    backToBlog: 'Semua tulisan',
    previous: 'Tulisan sebelumnya',
    next: 'Tulisan berikutnya',
    newest: 'Ini tulisan paling baru',
    oldest: 'Ini tulisan paling awal',
    draft: 'Draf — hanya terlihat olehmu',
    notFound: 'Halaman tidak ditemukan',
    notFoundDetail: 'Alamat yang kamu buka mungkin keliru atau sudah dipindahkan.',
    articleNotFound: 'Tulisan tidak ditemukan',
    articleNotFoundDetail: 'Alamatnya mungkin keliru atau tulisan ini sudah dihapus.',
    backHome: 'Kembali ke beranda',
    themeLight: 'Ganti ke mode terang',
    themeDark: 'Ganti ke mode gelap',
    postsCount: (n) => `${n} tulisan`,
    portraitAlt: (name) => `Potret ${name || ''}`,
    scroll: 'Gulir'
  },
  en: {
    skip: 'Skip to content',
    about: 'About',
    experience: 'Experience',
    projects: 'Projects',
    blog: 'Writing',
    contact: 'Contact',
    menu: 'Menu',
    close: 'Close',
    readWriting: 'Read writing',
    getInTouch: 'Get in touch',
    selectedWork: 'Selected work',
    latest: 'Latest writing',
    allPosts: 'All writing',
    loading: 'Loading…',
    translating: 'Preparing language version…',
    footer: 'Have a project in mind, or just want to say hello?',
    contactTitle: 'Let’s talk',
    contactSub: 'Send a note directly through the form, or reach out via email anytime.',
    contactName: 'Name',
    contactNamePlaceholder: 'Your name',
    contactEmail: 'Email',
    contactEmailPlaceholder: 'you@example.com',
    contactMessage: 'Message',
    contactMessagePlaceholder: 'Tell me briefly about your project or what you’d like to discuss…',
    contactSend: 'Send message',
    contactSending: 'Sending…',
    contactSent: 'Message sent. Thanks for reaching out — I’ll get back to you soon.',
    blogNote: 'Notes on process, experiments, and things I am learning along the way.',
    searchPlaceholder: 'Search titles, topics, or summaries…',
    all: 'All',
    read: 'min read',
    views: (n) => `${n.toLocaleString('en-US')} ${n === 1 ? 'view' : 'views'}`,
    toc: 'On this page',
    copyCode: 'Copy',
    copiedCode: 'Copied ✓',
    copyLink: 'Copy link',
    copiedLink: 'Link copied ✓',
    share: 'Share',
    sharePrompt: 'Found this useful? Share it',
    backToTop: 'Back to top',
    noProjects: 'No projects yet',
    noProjectsDetail: 'Selected work will appear here once added.',
    noPosts: 'No writing yet',
    noPostsDetail: 'Articles will appear here once published.',
    noMatch: 'No matches found',
    noMatchDetail: 'Try another keyword or clear the topic filter.',
    loadError: 'Could not load content',
    loadErrorDetail: 'Check your connection and try reloading the page.',
    backToBlog: 'All writing',
    previous: 'Previous article',
    next: 'Next article',
    newest: 'This is the newest article',
    oldest: 'This is the earliest article',
    draft: 'Draft — only visible to you',
    notFound: 'Page not found',
    notFoundDetail: 'The address may be mistyped or the page may have moved.',
    articleNotFound: 'Article not found',
    articleNotFoundDetail: 'The link may be incorrect or the article was removed.',
    backHome: 'Back to home',
    themeLight: 'Switch to light mode',
    themeDark: 'Switch to dark mode',
    postsCount: (n) => `${n} ${n === 1 ? 'article' : 'articles'}`,
    portraitAlt: (name) => `Portrait of ${name || ''}`,
    scroll: 'Scroll'
  }
};

export function getInitialLang() {
  try {
    const saved = localStorage.getItem('language');
    if (saved === 'en' || saved === 'id') return saved;
  } catch {}
  return document.documentElement.lang === 'en' ? 'en' : 'id';
}

export function persistLang(lang) {
  const clean = lang === 'en' ? 'en' : 'id';
  document.documentElement.lang = clean;
  try {
    localStorage.setItem('language', clean);
  } catch {}
  try {
    document.cookie = `lang=${clean}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {}
}

export function t(lang, key, ...args) {
  const dict = DICT[lang === 'en' ? 'en' : 'id'];
  const val = dict[key];
  return typeof val === 'function' ? val(...args) : val ?? key;
}

export function formatDate(value, lang = 'id') {
  if (!value) return '';
  return new Date(value).toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

export function shortDate(value, lang = 'id') {
  if (!value) return '';
  return new Date(value).toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}
