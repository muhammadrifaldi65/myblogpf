import { useEffect, useRef, useState } from 'preact/hooks';
import '../styles/admin.css';
import { api, clearClientCache, thumb } from '../lib/api.js';
import { shortDate } from '../lib/i18n.js';

const slugify = (text = '') =>
  String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 80);

const splitComma = (str = '') =>
  String(str)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const EMPTY_POST = () => ({
  id: null,
  slug: '',
  title: '',
  excerpt: '',
  content: '',
  tagsText: '',
  status: 'draft',
  date: new Date().toISOString().slice(0, 10),
  cover: '',
  en: {
    title: '',
    excerpt: '',
    content: '',
    tagsText: ''
  }
});

function normalizeSiteState(raw = {}) {
  const projects = Array.isArray(raw.projects) ? raw.projects : [];
  const experience = Array.isArray(raw.experience) ? raw.experience : [];
  const enRaw = raw.translations?.en || {};

  return {
    name: raw.name || '',
    email: raw.email || '',
    avatar: raw.avatar || '',
    heroCover: raw.heroCover || '',
    heroCoverOpacity: Number.isFinite(Number(raw.heroCoverOpacity))
      ? Math.min(100, Math.max(0, Number(raw.heroCoverOpacity)))
      : 20,
    socials: Array.isArray(raw.socials) ? raw.socials : [],
    role: raw.role || '',
    tagline: raw.tagline || '',
    about: raw.about || '',
    location: raw.location || '',
    available: raw.available || '',
    skillsText: (raw.skills || []).join(', '),
    projects: projects.map((p, i) => ({
      year: p.year || '',
      url: p.url || '',
      image: p.image || '',
      title: p.title || '',
      summary: p.summary || '',
      tagsText: (p.tags || []).join(', '),
      enTitle: enRaw.projects?.[i]?.title || '',
      enSummary: enRaw.projects?.[i]?.summary || '',
      enTagsText: (enRaw.projects?.[i]?.tags || []).join(', ')
    })),
    experience: experience.map((e, i) => ({
      period: e.period || '',
      title: e.title || '',
      org: e.org || '',
      note: e.note || '',
      enPeriod: enRaw.experience?.[i]?.period || '',
      enTitle: enRaw.experience?.[i]?.title || '',
      enOrg: enRaw.experience?.[i]?.org || '',
      enNote: enRaw.experience?.[i]?.note || ''
    })),
    en: {
      role: enRaw.role || '',
      tagline: enRaw.tagline || '',
      about: enRaw.about || '',
      location: enRaw.location || '',
      available: enRaw.available || '',
      skillsText: (enRaw.skills || []).join(', ')
    }
  };
}

export default function AdminPage({ theme, onThemeToggle }) {
  const [authState, setAuthState] = useState('checking'); // checking | guest | authed
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [tab, setTab] = useState('posts'); // posts | editor | profile | messages
  const [posts, setPosts] = useState([]);
  const [postFilter, setPostFilter] = useState('');
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [messages, setMessages] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [ikConfig, setIkConfig] = useState({ ready: false });

  // Editor state
  const [editor, setEditor] = useState(EMPTY_POST);
  const [editorLang, setEditorLang] = useState('id');
  const [autoTranslatePost, setAutoTranslatePost] = useState(true);
  const [savingPost, setSavingPost] = useState(false);
  const [translatingPost, setTranslatingPost] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [previewHtml, setPreviewHtml] = useState('');
  const [coverProgress, setCoverProgress] = useState(0);
  const [pendingBackup, setPendingBackup] = useState(null);
  const [autosavedAt, setAutosavedAt] = useState('');
  const contentRef = useRef(null);
  const editorDirtyRef = useRef(false);

  // Profile / Site state
  const [siteForm, setSiteForm] = useState(null);
  const [siteLang, setSiteLang] = useState('id');
  const [autoTranslateSite, setAutoTranslateSite] = useState(true);
  const [savingSite, setSavingSite] = useState(false);
  const [translatingSite, setTranslatingSite] = useState(false);
  const [heroProgress, setHeroProgress] = useState(0);
  const [avatarProgress, setAvatarProgress] = useState(0);

  // Toast
  const [toastMsg, setToastMsg] = useState('');
  const [toastOpen, setToastOpen] = useState(false);
  const toastTimer = useRef(null);

  function showToast(msg) {
    setToastMsg(msg);
    setToastOpen(true);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastOpen(false), 3000);
  }

  useEffect(() => {
    document.title = 'Panel Admin';
    api
      .get('/api/auth/me')
      .then(() => {
        setAuthState('authed');
        bootstrapAdmin();
      })
      .catch(() => {
        setAuthState('guest');
      });
  }, []);

  async function bootstrapAdmin() {
    setLoadingPosts(true);
    try {
      const [cfg, postList, rawSite, msgRes] = await Promise.all([
        api.get('/api/imagekit/config').catch(() => ({ ready: false })),
        api.get('/api/posts?all=1'),
        api.get('/api/site?raw=1'),
        api.get('/api/messages').catch(() => ({ messages: [], unread: 0 }))
      ]);
      setIkConfig(cfg);
      setPosts(postList);
      setSiteForm(normalizeSiteState(rawSite));
      setMessages(msgRes.messages || []);
      setUnreadCount(msgRes.unread || 0);
    } catch (err) {
      showToast(err.message);
    } finally {
      setLoadingPosts(false);
    }
  }

  async function reloadMessages() {
    const res = await api.get('/api/messages');
    setMessages(res.messages || []);
    setUnreadCount(res.unread || 0);
  }

  async function toggleMessageRead(msg) {
    try {
      await api.send('PATCH', `/api/messages/${msg.id}`, { read: !msg.read });
      await reloadMessages();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function removeMessage(msg) {
    if (!confirm(`Hapus pesan dari ${msg.name}?`)) return;
    try {
      await api.send('DELETE', `/api/messages/${msg.id}`);
      showToast('Pesan dihapus');
      await reloadMessages();
    } catch (err) {
      showToast(err.message);
    }
  }

  const draftStorageKey = (id) => `portfolio_admin_draft:${id || 'new'}`;

  function readDraftBackup(id) {
    try {
      const raw = localStorage.getItem(draftStorageKey(id));
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function clearDraftBackup(id) {
    try {
      localStorage.removeItem(draftStorageKey(id));
    } catch {}
    setPendingBackup(null);
    setAutosavedAt('');
  }

  // Autosave draf lokal (debounced 800ms) saat mengetik di tab Editor
  useEffect(() => {
    if (authState !== 'authed' || tab !== 'editor' || !editorDirtyRef.current) return;
    const hasContent = Boolean(editor.title.trim() || editor.content.trim() || editor.en.title.trim());
    if (!hasContent) return;

    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          draftStorageKey(editor.id),
          JSON.stringify({ savedAt: Date.now(), data: editor })
        );
        const now = new Date();
        setAutosavedAt(
          now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        );
      } catch {}
    }, 800);

    return () => clearTimeout(timer);
  }, [editor, tab, authState]);

  // Shortcut Ctrl+S / Cmd+S untuk simpan cepat
  const saveHandlersRef = useRef({});
  useEffect(() => {
    if (authState !== 'authed') return;
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (tab === 'editor' || tab === 'profile') {
          e.preventDefault();
          if (tab === 'editor') saveHandlersRef.current.savePost?.();
          if (tab === 'profile') saveHandlersRef.current.saveSite?.();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authState, tab]);

  async function reloadPosts() {
    const list = await api.get('/api/posts?all=1');
    setPosts(list);
  }

  async function handleLogin(e) {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      await api.send('POST', '/api/auth/login', {
        username: loginUser,
        password: loginPass
      });
      setAuthState('authed');
      await bootstrapAdmin();
    } catch (err) {
      setLoginError(err.message);
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    await api.send('POST', '/api/auth/logout');
    setAuthState('guest');
    setLoginPass('');
  }

  /* ---------------- ImageKit Upload ---------------- */

  async function uploadToImageKit(file, onProgress) {
    if (!ikConfig.ready) throw new Error('Kunci ImageKit belum diisi di file .env.');
    if (!file.type.startsWith('image/')) throw new Error('Berkas ini bukan gambar.');
    if (file.size > 20 * 1024 * 1024) throw new Error('Ukuran gambar maksimal 20 MB.');

    const auth = await api.get('/api/imagekit/auth');
    const form = new FormData();
    form.append('file', file);
    form.append('fileName', file.name.replace(/\s+/g, '-'));
    form.append('publicKey', ikConfig.publicKey);
    form.append('signature', auth.signature);
    form.append('expire', auth.expire);
    form.append('token', auth.token);
    form.append('folder', ikConfig.folder || '/blog');
    form.append('useUniqueFileName', 'true');

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', 'https://upload.imagekit.io/api/v1/files/upload');
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          onProgress(Math.round((e.loaded / e.total) * 100));
        }
      };
      xhr.onload = () => {
        let data = {};
        try {
          data = JSON.parse(xhr.responseText);
        } catch {}
        if (xhr.status >= 200 && xhr.status < 300 && data.url) resolve(data);
        else reject(new Error(data.message || 'Gambar gagal diunggah ke ImageKit.'));
      };
      xhr.onerror = () => reject(new Error('Koneksi ke ImageKit terputus.'));
      xhr.send(form);
    });
  }

  async function handleFileUpload(file, setProgress, onUrl) {
    if (!file) return;
    setProgress(5);
    try {
      const result = await uploadToImageKit(file, (p) => setProgress(p));
      onUrl(result.url);
      showToast('Gambar berhasil diunggah');
    } catch (err) {
      showToast(err.message);
    } finally {
      setTimeout(() => setProgress(0), 500);
    }
  }

  /* ---------------- Post Editor ---------------- */

  async function openPostEditor(postSummary) {
    setPreviewMode(false);
    setEditorLang('id');
    editorDirtyRef.current = false;
    setAutosavedAt('');

    if (!postSummary) {
      setEditor(EMPTY_POST());
      setPendingBackup(readDraftBackup(null));
      setTab('editor');
      return;
    }

    try {
      const full = await api.get(`/api/posts/${encodeURIComponent(postSummary.slug)}?raw=1`);
      const en = full.translations?.en || {};
      const loaded = {
        id: full.id,
        slug: full.slug || '',
        title: full.title || '',
        excerpt: full.excerpt || '',
        content: full.content || '',
        tagsText: (full.tags || []).join(', '),
        status: full.status || 'draft',
        date: (full.date || new Date().toISOString()).slice(0, 10),
        cover: full.cover || '',
        en: {
          title: en.title || '',
          excerpt: en.excerpt || '',
          content: en.content || '',
          tagsText: (en.tags || []).join(', ')
        }
      };
      setEditor(loaded);
      setPendingBackup(readDraftBackup(full.id));
      setTab('editor');
    } catch (err) {
      showToast(err.message);
    }
  }

  function updateEditor(updater) {
    editorDirtyRef.current = true;
    setEditor(updater);
  }

  async function toggleMarkdownPreview() {
    if (previewMode) {
      setPreviewMode(false);
      return;
    }
    const source = editorLang === 'en' ? editor.en.content : editor.content;
    const [{ marked }, { default: DOMPurify }] = await Promise.all([
      import('marked'),
      import('dompurify')
    ]);
    setPreviewHtml(DOMPurify.sanitize(marked.parse(source || '')));
    setPreviewMode(true);
  }

  function insertMarkdown(kind) {
    const ta = contentRef.current;
    if (!ta) return;
    const patterns = {
      h2: (s) => `\n## ${s || 'Judul bagian'}\n`,
      bold: (s) => `**${s || 'teks tebal'}**`,
      italic: (s) => `*${s || 'teks miring'}*`,
      link: (s) => `[${s || 'teks tautan'}](https://)`,
      quote: (s) => `\n> ${s || 'kutipan'}\n`,
      list: (s) => `\n- ${s || 'butir pertama'}\n- butir kedua\n`,
      code: (s) => `\n\`\`\`\n${s || 'kode'}\n\`\`\`\n`
    };
    const { selectionStart: a, selectionEnd: b, value } = ta;
    const inserted = patterns[kind](value.slice(a, b));
    const next = value.slice(0, a) + inserted + value.slice(b);

    if (editorLang === 'en') {
      updateEditor((prev) => ({ ...prev, en: { ...prev.en, content: next } }));
    } else {
      updateEditor((prev) => ({ ...prev, content: next }));
    }

    requestAnimationFrame(() => {
      ta.focus();
      ta.selectionStart = ta.selectionEnd = a + inserted.length;
    });
  }

  function insertImageToMarkdown() {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'image/*';
    picker.onchange = async () => {
      const file = picker.files?.[0];
      if (!file) return;
      showToast('Mengunggah gambar…');
      try {
        const result = await uploadToImageKit(file);
        const ta = contentRef.current;
        const alt = file.name.replace(/\.[^.]+$/, '');
        const snippet = `\n![${alt}](${result.url})\n`;
        const at = ta ? ta.selectionStart : (editorLang === 'en' ? editor.en.content : editor.content).length;
        const val = editorLang === 'en' ? editor.en.content : editor.content;
        const next = val.slice(0, at) + snippet + val.slice(at);
        if (editorLang === 'en') {
          updateEditor((prev) => ({ ...prev, en: { ...prev.en, content: next } }));
        } else {
          updateEditor((prev) => ({ ...prev, content: next }));
        }
        showToast('Gambar disisipkan');
      } catch (err) {
        showToast(err.message);
      }
    };
    picker.click();
  }

  async function translateCurrentPost() {
    if (!editor.title.trim() && !editor.content.trim()) {
      return showToast('Isi konten Bahasa Indonesia terlebih dahulu.');
    }
    setTranslatingPost(true);
    try {
      const translated = await api.send('POST', '/api/translate', {
        type: 'post',
        from: 'id',
        to: 'en',
        data: {
          title: editor.title,
          excerpt: editor.excerpt,
          content: editor.content,
          tags: splitComma(editor.tagsText)
        }
      });
      setEditor((prev) => ({
        ...prev,
        en: {
          title: translated.title || '',
          excerpt: translated.excerpt || '',
          content: translated.content || '',
          tagsText: (translated.tags || []).join(', ')
        }
      }));
      setEditorLang('en');
      showToast('Terjemahan EN siap! Kamu bisa review lalu simpan.');
    } catch (err) {
      showToast(err.message);
    } finally {
      setTranslatingPost(false);
    }
  }

  async function savePost() {
    if (!editor.title.trim()) return showToast('Judul (ID) belum diisi.');
    setSavingPost(true);

    const hasEn = Boolean(editor.en.title.trim() || editor.en.content.trim());
    const payload = {
      title: editor.title.trim(),
      excerpt: editor.excerpt.trim(),
      content: editor.content,
      slug: editor.slug.trim() || slugify(editor.title),
      tags: splitComma(editor.tagsText),
      status: editor.status,
      date: new Date(editor.date || Date.now()).toISOString(),
      cover: editor.cover,
      autoTranslate: autoTranslatePost,
      translations: hasEn
        ? {
            en: {
              title: editor.en.title.trim(),
              excerpt: editor.en.excerpt.trim(),
              content: editor.en.content,
              tags: splitComma(editor.en.tagsText)
            }
          }
        : {}
    };

    try {
      const saved = editor.id
        ? await api.send('PUT', `/api/posts/${editor.id}`, payload)
        : await api.send('POST', '/api/posts', payload);
      const en = saved.translations?.en || {};
      setEditor({
        id: saved.id,
        slug: saved.slug,
        title: saved.title,
        excerpt: saved.excerpt || '',
        content: saved.content || '',
        tagsText: (saved.tags || []).join(', '),
        status: saved.status,
        date: (saved.date || new Date().toISOString()).slice(0, 10),
        cover: saved.cover || '',
        en: {
          title: en.title || '',
          excerpt: en.excerpt || '',
          content: en.content || '',
          tagsText: (en.tags || []).join(', ')
        }
      });
      clearDraftBackup(editor.id);
      clearDraftBackup(saved.id);
      editorDirtyRef.current = false;
      clearClientCache();
      await reloadPosts();
      showToast(saved.status === 'published' ? 'Tulisan diterbitkan (ID & EN)' : 'Draf disimpan');
    } catch (err) {
      showToast(err.message);
    } finally {
      setSavingPost(false);
    }
  }

  async function deletePostById(id, title) {
    if (!confirm(`Hapus “${title}”? Tindakan ini tidak bisa dibatalkan.`)) return;
    try {
      await api.send('DELETE', `/api/posts/${id}`);
      clearClientCache();
      showToast('Tulisan dihapus');
      await reloadPosts();
      if (editor.id === id) {
        setEditor(EMPTY_POST());
        setTab('posts');
      }
    } catch (err) {
      showToast(err.message);
    }
  }

  /* ---------------- Profile & Projects ---------------- */

  function buildSitePayload() {
    const idProjects = siteForm.projects.map((p) => ({
      title: p.title.trim(),
      year: p.year.trim(),
      summary: p.summary.trim(),
      tags: splitComma(p.tagsText),
      url: p.url.trim(),
      image: p.image.trim()
    }));

    const enProjects = siteForm.projects.map((p) => ({
      title: p.enTitle.trim(),
      summary: p.enSummary.trim(),
      tags: splitComma(p.enTagsText)
    }));

    const idExperience = siteForm.experience.map((e) => ({
      period: e.period.trim(),
      title: e.title.trim(),
      org: e.org.trim(),
      note: e.note.trim()
    }));

    const enExperience = siteForm.experience.map((e) => ({
      period: e.enPeriod.trim(),
      title: e.enTitle.trim(),
      org: e.enOrg.trim(),
      note: e.enNote.trim()
    }));

    const hasEn = Boolean(
      siteForm.en.role.trim() ||
        siteForm.en.tagline.trim() ||
        siteForm.en.about.trim() ||
        enProjects.some((p) => p.title || p.summary) ||
        enExperience.some((e) => e.title || e.note)
    );

    return {
      name: siteForm.name.trim(),
      role: siteForm.role.trim(),
      tagline: siteForm.tagline.trim(),
      about: siteForm.about,
      location: siteForm.location.trim(),
      available: siteForm.available.trim(),
      email: siteForm.email.trim(),
      skills: splitComma(siteForm.skillsText),
      avatar: siteForm.avatar,
      heroCover: siteForm.heroCover,
      heroCoverOpacity: Math.min(100, Math.max(0, Number(siteForm.heroCoverOpacity) || 0)),
      socials: siteForm.socials.map((s) => ({
        label: (s.label || '').trim(),
        url: (s.url || '').trim()
      })),
      projects: idProjects,
      experience: idExperience,
      autoTranslate: autoTranslateSite,
      translations: hasEn
        ? {
            en: {
              role: siteForm.en.role.trim(),
              tagline: siteForm.en.tagline.trim(),
              about: siteForm.en.about,
              location: siteForm.en.location.trim(),
              available: siteForm.en.available.trim(),
              skills: splitComma(siteForm.en.skillsText),
              projects: enProjects,
              experience: enExperience
            }
          }
        : {}
    };
  }

  async function translateEntireSite() {
    if (!siteForm) return;
    setTranslatingSite(true);
    try {
      const payload = buildSitePayload();
      const translated = await api.send('POST', '/api/translate', {
        type: 'site',
        from: 'id',
        to: 'en',
        data: payload
      });
      setSiteForm((prev) => ({
        ...prev,
        en: {
          role: translated.role || '',
          tagline: translated.tagline || '',
          about: translated.about || '',
          location: translated.location || '',
          available: translated.available || '',
          skillsText: (translated.skills || []).join(', ')
        },
        projects: prev.projects.map((p, i) => ({
          ...p,
          enTitle: translated.projects?.[i]?.title || p.enTitle,
          enSummary: translated.projects?.[i]?.summary || p.enSummary,
          enTagsText: (translated.projects?.[i]?.tags || []).join(', ') || p.enTagsText
        })),
        experience: prev.experience.map((e, i) => ({
          ...e,
          enPeriod: translated.experience?.[i]?.period || e.enPeriod,
          enTitle: translated.experience?.[i]?.title || e.enTitle,
          enOrg: translated.experience?.[i]?.org || e.enOrg,
          enNote: translated.experience?.[i]?.note || e.enNote
        }))
      }));
      setSiteLang('en');
      showToast('Terjemahan EN profil & proyek siap! Cek lalu klik Simpan.');
    } catch (err) {
      showToast(err.message);
    } finally {
      setTranslatingSite(false);
    }
  }

  async function saveSite() {
    if (!siteForm) return;
    setSavingSite(true);
    try {
      const saved = await api.send('PUT', '/api/site', buildSitePayload());
      setSiteForm(normalizeSiteState(saved));
      clearClientCache();
      showToast('Profil & proyek tersimpan (ID & EN)');
    } catch (err) {
      showToast(err.message);
    } finally {
      setSavingSite(false);
    }
  }

  function uploadProjectImage(index) {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'image/*';
    picker.onchange = async () => {
      const file = picker.files?.[0];
      if (!file) return;
      showToast('Mengunggah gambar proyek…');
      try {
        const res = await uploadToImageKit(file);
        setSiteForm((prev) => ({
          ...prev,
          projects: prev.projects.map((p, i) => (i === index ? { ...p, image: res.url } : p))
        }));
        showToast('Gambar proyek terunggah, jangan lupa simpan');
      } catch (err) {
        showToast(err.message);
      }
    };
    picker.click();
  }

  /* ---------------- Render Gate / Checking ---------------- */

  if (authState === 'checking') {
    return (
      <div class="admin-gate">
        <div class="admin-gate__card">
          <div class="skeleton-stack">
            <div class="skeleton skeleton--lg" />
            <div class="skeleton" />
            <div class="skeleton" />
          </div>
        </div>
      </div>
    );
  }

  if (authState === 'guest') {
    return (
      <section class="admin-gate">
        <div class="admin-gate__card">
          <h1>Masuk</h1>
          <p class="admin-gate__sub">Panel ini khusus untuk mengelola portofolio dan tulisan.</p>
          {loginError && <div class="notice">{loginError}</div>}
          <form onSubmit={handleLogin}>
            <div class="field">
              <label htmlFor="admin-username">Username</label>
              <input
                id="admin-username"
                autoComplete="username"
                value={loginUser}
                onInput={(e) => setLoginUser(e.currentTarget.value)}
                required
              />
            </div>
            <div class="field">
              <label htmlFor="admin-password">Password</label>
              <input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                value={loginPass}
                onInput={(e) => setLoginPass(e.currentTarget.value)}
                required
              />
            </div>
            <button class="btn" type="submit" disabled={loggingIn} style={{ width: '100%', marginTop: '0.5rem' }}>
              {loggingIn ? 'Memeriksa…' : 'Masuk'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  saveHandlersRef.current = { savePost, saveSite };

  const slugPreview = slugify(editor.slug || editor.title);
  const hasPostEn = Boolean(editor.en.title.trim() || editor.en.content.trim());
  const hasSiteEn = Boolean(
    siteForm && (siteForm.en.role.trim() || siteForm.en.tagline.trim() || siteForm.en.about.trim())
  );

  const publishedCount = posts.filter((p) => p.status === 'published').length;
  const draftCount = posts.length - publishedCount;
  const totalViews = posts.reduce((acc, p) => acc + (Number(p.views) || 0), 0);
  const filteredPosts = postFilter.trim()
    ? posts.filter((p) =>
        `${p.title} ${p.slug} ${(p.tags || []).join(' ')}`
          .toLowerCase()
          .includes(postFilter.trim().toLowerCase())
      )
    : posts;

  return (
    <div class="admin-wrap">
      <header class="admin-bar">
        <div class="container admin-bar__inner">
          <div class="admin-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={String(tab === 'posts')}
              onClick={() => setTab('posts')}
            >
              Tulisan
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={String(tab === 'editor')}
              onClick={() => setTab('editor')}
            >
              Editor
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={String(tab === 'profile')}
              onClick={() => setTab('profile')}
            >
              Profil &amp; Proyek
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={String(tab === 'messages')}
              onClick={() => setTab('messages')}
            >
              Pesan{unreadCount > 0 && <span class="tab-dot">{unreadCount}</span>}
            </button>
          </div>

          <div class="admin-bar__right">
            <button
              type="button"
              class="icon-btn"
              onClick={onThemeToggle}
              aria-label="Toggle theme"
              title="Ubah tema"
            >
              {theme === 'dark' ? '☀' : '☾'}
            </button>
            <a class="btn btn--ghost" href="/" target="_blank" rel="noopener noreferrer">
              Lihat situs ↗
            </a>
            <button type="button" class="btn btn--subtle" onClick={handleLogout}>
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main class="admin-main">
        <div class="container">
          {/* ---------------- TAB 1: DAFTAR TULISAN ---------------- */}
          {tab === 'posts' && (
            <section>
              <div class="admin-head">
                <h1>Tulisan</h1>
                <button type="button" class="btn" onClick={() => openPostEditor(null)}>
                  + Tulis baru
                </button>
              </div>

              <div class="stat-strip">
                <div class="stat-card">
                  <span class="stat-card__label">Tulisan terbit</span>
                  <strong class="stat-card__value">{publishedCount}</strong>
                  <span class="stat-card__sub">{draftCount} draf tersimpan</span>
                </div>
                <div class="stat-card">
                  <span class="stat-card__label">Total pembaca</span>
                  <strong class="stat-card__value">{totalViews.toLocaleString('id-ID')}</strong>
                  <span class="stat-card__sub">tanpa skrip pelacak eksternal</span>
                </div>
                <button type="button" class="stat-card" onClick={() => setTab('messages')}>
                  <span class="stat-card__label">Pesan masuk</span>
                  <strong class="stat-card__value">{unreadCount}</strong>
                  <span class="stat-card__sub">
                    {messages.length} total pesan · klik untuk buka
                  </span>
                </button>
              </div>

              {posts.length > 0 && (
                <div class="admin-search">
                  <input
                    type="search"
                    value={postFilter}
                    onInput={(e) => setPostFilter(e.currentTarget.value)}
                    placeholder="Cari tulisan berdasarkan judul atau topik…"
                  />
                </div>
              )}

              {loadingPosts ? (
                <div class="skeleton-stack">
                  <div class="skeleton skeleton--row" />
                  <div class="skeleton skeleton--row" />
                </div>
              ) : filteredPosts.length > 0 ? (
                <div class="admin-rows">
                  {filteredPosts.map((p) => (
                    <div class="admin-row" key={p.id}>
                      <div>
                        <h3 class="admin-row__title">{p.title}</h3>
                        <p class="admin-row__meta">
                          {shortDate(p.date, 'id')} · /blog/{p.slug}
                        </p>
                      </div>
                      <div class="admin-row__actions">
                        <span class="pill" title="Jumlah pembaca">
                          {(Number(p.views) || 0).toLocaleString('id-ID')} dibaca
                        </span>
                        {p.hasEn && <span class="pill pill--lang">EN ✓</span>}
                        <span class={`pill ${p.status === 'published' ? 'pill--published' : ''}`}>
                          {p.status === 'published' ? 'Terbit' : 'Draf'}
                        </span>
                        <button type="button" class="row-btn" onClick={() => openPostEditor(p)}>
                          Ubah
                        </button>
                        <button
                          type="button"
                          class="row-btn"
                          onClick={() => window.open(`/blog/${p.slug}`, '_blank')}
                        >
                          Buka
                        </button>
                        <button
                          type="button"
                          class="row-btn row-btn--danger"
                          onClick={() => deletePostById(p.id, p.title)}
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : posts.length > 0 ? (
                <div class="empty-state">
                  <h3>Tidak ada yang cocok</h3>
                  <p>Coba kata kunci pencarian lain.</p>
                </div>
              ) : (
                <div class="empty-state">
                  <h3>Belum ada tulisan</h3>
                  <p>Mulai menulis lewat tombol “+ Tulis baru” di atas.</p>
                </div>
              )}
            </section>
          )}

          {/* ---------------- TAB 2: EDITOR TULISAN ---------------- */}
          {tab === 'editor' && (
            <section>
              <div class="admin-head">
                <div>
                  <h1>{editor.id ? 'Ubah tulisan' : 'Tulisan baru'}</h1>
                  <span class="autosave-note">
                    {autosavedAt
                      ? `Cadangan lokal tersimpan ${autosavedAt} · Ctrl+S untuk simpan cepat`
                      : 'Tip: tekan Ctrl+S untuk simpan cepat'}
                  </span>
                </div>
                <span class={`pill ${editor.status === 'published' ? 'pill--published' : ''}`}>
                  {editor.status === 'published' ? 'Terbit' : 'Draf'}
                </span>
              </div>

              {pendingBackup && (
                <div class="autosave-bar">
                  <span>
                    Ditemukan cadangan draf lokal yang belum tersimpan (
                    {new Date(pendingBackup.savedAt).toLocaleString('id-ID')}).
                  </span>
                  <div style={{ display: 'flex', gap: '0.45rem' }}>
                    <button
                      type="button"
                      class="row-btn"
                      onClick={() => {
                        setEditor(pendingBackup.data);
                        editorDirtyRef.current = true;
                        setPendingBackup(null);
                        showToast('Cadangan lokal dipulihkan');
                      }}
                    >
                      Pulihkan
                    </button>
                    <button
                      type="button"
                      class="row-btn"
                      onClick={() => clearDraftBackup(editor.id)}
                    >
                      Abaikan
                    </button>
                  </div>
                </div>
              )}

              <div class="lang-banner">
                <div class="lang-tabs" role="tablist" aria-label="Bahasa tulisan">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={String(editorLang === 'id')}
                    onClick={() => {
                      setEditorLang('id');
                      setPreviewMode(false);
                    }}
                  >
                    Bahasa Indonesia (Utama)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={String(editorLang === 'en')}
                    onClick={() => {
                      setEditorLang('en');
                      setPreviewMode(false);
                    }}
                  >
                    English (EN) {hasPostEn && <span class="lang-badge" title="Terisi" />}
                  </button>
                </div>

                <div class="lang-banner__actions">
                  <label class="checkbox-inline">
                    <input
                      type="checkbox"
                      checked={autoTranslatePost}
                      onChange={(e) => setAutoTranslatePost(e.currentTarget.checked)}
                    />
                    Auto-translate saat simpan bila EN kosong
                  </label>
                  <button
                    type="button"
                    class="btn btn--ghost"
                    disabled={translatingPost}
                    onClick={translateCurrentPost}
                  >
                    {translatingPost ? 'Menerjemahkan…' : 'Terjemahkan ID → EN'}
                  </button>
                </div>
              </div>

              <div class="admin-grid">
                <div class="admin-card">
                  {editorLang === 'id' ? (
                    <>
                      <div class="field">
                        <label htmlFor="post-title-id">Judul (ID)</label>
                        <input
                          id="post-title-id"
                          value={editor.title}
                          onInput={(e) => updateEditor({ ...editor, title: e.currentTarget.value })}
                          placeholder="Judul tulisan dalam Bahasa Indonesia"
                        />
                      </div>
                      <div class="field">
                        <label htmlFor="post-excerpt-id">Ringkasan (ID)</label>
                        <textarea
                          id="post-excerpt-id"
                          rows="2"
                          value={editor.excerpt}
                          onInput={(e) => updateEditor({ ...editor, excerpt: e.currentTarget.value })}
                          placeholder="Satu atau dua kalimat singkat untuk daftar tulisan."
                        />
                      </div>
                      <div class="field">
                        <label htmlFor="post-tags-id">Topik / Tag (ID)</label>
                        <input
                          id="post-tags-id"
                          value={editor.tagsText}
                          onInput={(e) => updateEditor({ ...editor, tagsText: e.currentTarget.value })}
                          placeholder="desain, catatan, teknologi"
                        />
                        <p class="field__hint">Pisahkan dengan koma.</p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div class="field">
                        <label htmlFor="post-title-en">Title (EN)</label>
                        <input
                          id="post-title-en"
                          value={editor.en.title}
                          onInput={(e) =>
                            updateEditor({ ...editor, en: { ...editor.en, title: e.currentTarget.value } })
                          }
                          placeholder="English title (or click Terjemahkan ID → EN)"
                        />
                      </div>
                      <div class="field">
                        <label htmlFor="post-excerpt-en">Summary (EN)</label>
                        <textarea
                          id="post-excerpt-en"
                          rows="2"
                          value={editor.en.excerpt}
                          onInput={(e) =>
                            updateEditor({ ...editor, en: { ...editor.en, excerpt: e.currentTarget.value } })
                          }
                          placeholder="Short summary shown in the writing list."
                        />
                      </div>
                      <div class="field">
                        <label htmlFor="post-tags-en">Topics / Tags (EN)</label>
                        <input
                          id="post-tags-en"
                          value={editor.en.tagsText}
                          onInput={(e) =>
                            updateEditor({ ...editor, en: { ...editor.en, tagsText: e.currentTarget.value } })
                          }
                          placeholder="design, notes, engineering"
                        />
                      </div>
                    </>
                  )}

                  <div class="field field--mono">
                    <div class="md-bar">
                      <label htmlFor="post-content" style={{ margin: 0 }}>
                        {editorLang === 'id' ? 'Isi tulisan (Markdown · ID)' : 'Article body (Markdown · EN)'}
                      </label>
                      <div class="md-tools">
                        <button type="button" onClick={() => insertMarkdown('h2')}>H2</button>
                        <button type="button" onClick={() => insertMarkdown('bold')}>Tebal</button>
                        <button type="button" onClick={() => insertMarkdown('italic')}>Miring</button>
                        <button type="button" onClick={() => insertMarkdown('link')}>Tautan</button>
                        <button type="button" onClick={() => insertMarkdown('quote')}>Kutipan</button>
                        <button type="button" onClick={() => insertMarkdown('list')}>Daftar</button>
                        <button type="button" onClick={() => insertMarkdown('code')}>Kode</button>
                        <button type="button" onClick={insertImageToMarkdown}>+ Gambar</button>
                        <button
                          type="button"
                          aria-pressed={String(previewMode)}
                          onClick={toggleMarkdownPreview}
                        >
                          {previewMode ? 'Edit' : 'Pratinjau'}
                        </button>
                      </div>
                    </div>

                    {previewMode ? (
                      <div class="md-preview prose" dangerouslySetInnerHTML={{ __html: previewHtml }} />
                    ) : (
                      <textarea
                        id="post-content"
                        ref={contentRef}
                        value={editorLang === 'en' ? editor.en.content : editor.content}
                        onInput={(e) => {
                          const val = e.currentTarget.value;
                          if (editorLang === 'en') {
                            updateEditor((prev) => ({ ...prev, en: { ...prev.en, content: val } }));
                          } else {
                            updateEditor((prev) => ({ ...prev, content: val }));
                          }
                        }}
                        placeholder={
                          editorLang === 'en'
                            ? 'Write in Markdown or auto-translate from Indonesian…'
                            : 'Tulis dengan format Markdown…'
                        }
                      />
                    )}
                    <p class="field__hint">
                      Format Markdown: ## judul bagian, **tebal**, *miring*, &gt; kutipan, - daftar.
                    </p>
                  </div>
                </div>

                <aside class="admin-card admin-side">
                  <div class="field">
                    <label htmlFor="post-status">Status</label>
                    <select
                      id="post-status"
                      value={editor.status}
                      onChange={(e) => setEditor({ ...editor, status: e.currentTarget.value })}
                    >
                      <option value="draft">Draf</option>
                      <option value="published">Terbit</option>
                    </select>
                  </div>

                  <div class="field">
                    <label htmlFor="post-date">Tanggal</label>
                    <input
                      id="post-date"
                      type="date"
                      value={editor.date}
                      onInput={(e) => setEditor({ ...editor, date: e.currentTarget.value })}
                    />
                  </div>

                  <div class="field">
                    <label htmlFor="post-slug">Alamat (slug)</label>
                    <input
                      id="post-slug"
                      value={editor.slug}
                      onInput={(e) => setEditor({ ...editor, slug: e.currentTarget.value })}
                      placeholder="otomatis-dari-judul"
                    />
                    <p class="field__hint">{slugPreview ? `/blog/${slugPreview}` : '/blog/…'}</p>
                  </div>

                  <div class="field">
                    <label>Gambar sampul</label>
                    <label
                      class="dropzone"
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.currentTarget.dataset.drag = 'true';
                      }}
                      onDragLeave={(e) => {
                        e.currentTarget.dataset.drag = 'false';
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.currentTarget.dataset.drag = 'false';
                        handleFileUpload(e.dataTransfer.files?.[0], setCoverProgress, (url) =>
                          setEditor((prev) => ({ ...prev, cover: url }))
                        );
                      }}
                    >
                      Taruh gambar di sini atau klik untuk memilih
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          handleFileUpload(e.currentTarget.files?.[0], setCoverProgress, (url) =>
                            setEditor((prev) => ({ ...prev, cover: url }))
                          );
                          e.currentTarget.value = '';
                        }}
                      />
                    </label>
                    {coverProgress > 0 && (
                      <div class="progress-bar">
                        <span style={{ width: `${coverProgress}%` }} />
                      </div>
                    )}
                    {editor.cover && (
                      <>
                        <div class="thumb-preview">
                          <img src={thumb(editor.cover, 600)} alt="" />
                        </div>
                        <button
                          type="button"
                          class="row-btn"
                          style={{ marginTop: '0.5rem' }}
                          onClick={() => setEditor((prev) => ({ ...prev, cover: '' }))}
                        >
                          Hapus sampul
                        </button>
                      </>
                    )}
                    {!ikConfig.ready && (
                      <p class="field__hint">Kunci ImageKit belum diisi di .env.</p>
                    )}
                  </div>

                  <div class="actions-row">
                    <button type="button" class="btn" disabled={savingPost} onClick={savePost}>
                      {savingPost ? 'Menyimpan…' : 'Simpan'}
                    </button>
                    {editor.slug && (
                      <button
                        type="button"
                        class="btn btn--ghost"
                        onClick={() => window.open(`/blog/${editor.slug}`, '_blank')}
                      >
                        Buka
                      </button>
                    )}
                    {editor.id && (
                      <button
                        type="button"
                        class="row-btn row-btn--danger"
                        onClick={() => deletePostById(editor.id, editor.title)}
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </aside>
              </div>
            </section>
          )}

          {/* ---------------- TAB 3: PROFIL & PROYEK ---------------- */}
          {tab === 'profile' && siteForm && (
            <section>
              <div class="admin-head">
                <h1>Profil &amp; Proyek</h1>
                <button type="button" class="btn" disabled={savingSite} onClick={saveSite}>
                  {savingSite ? 'Menyimpan…' : 'Simpan perubahan'}
                </button>
              </div>

              <div class="lang-banner">
                <div class="lang-tabs" role="tablist" aria-label="Bahasa profil">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={String(siteLang === 'id')}
                    onClick={() => setSiteLang('id')}
                  >
                    Bahasa Indonesia (Utama)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={String(siteLang === 'en')}
                    onClick={() => setSiteLang('en')}
                  >
                    English (EN) {hasSiteEn && <span class="lang-badge" title="Terisi" />}
                  </button>
                </div>

                <div class="lang-banner__actions">
                  <label class="checkbox-inline">
                    <input
                      type="checkbox"
                      checked={autoTranslateSite}
                      onChange={(e) => setAutoTranslateSite(e.currentTarget.checked)}
                    />
                    Auto-translate saat simpan bila EN kosong
                  </label>
                  <button
                    type="button"
                    class="btn btn--ghost"
                    disabled={translatingSite}
                    onClick={translateEntireSite}
                  >
                    {translatingSite ? 'Menerjemahkan…' : 'Terjemahkan profil ID → EN'}
                  </button>
                </div>
              </div>

              <div class="admin-grid">
                <div class="admin-card">
                  <div class="grid-2">
                    <div class="field">
                      <label htmlFor="s-name">Nama (tampil di ID &amp; EN)</label>
                      <input
                        id="s-name"
                        value={siteForm.name}
                        onInput={(e) => setSiteForm({ ...siteForm, name: e.currentTarget.value })}
                      />
                    </div>
                    <div class="field">
                      <label htmlFor="s-role">{siteLang === 'id' ? 'Peran (ID)' : 'Role (EN)'}</label>
                      <input
                        id="s-role"
                        value={siteLang === 'id' ? siteForm.role : siteForm.en.role}
                        onInput={(e) => {
                          const v = e.currentTarget.value;
                          if (siteLang === 'id') setSiteForm({ ...siteForm, role: v });
                          else setSiteForm({ ...siteForm, en: { ...siteForm.en, role: v } });
                        }}
                      />
                    </div>
                  </div>

                  <div class="field">
                    <label htmlFor="s-tagline">
                      {siteLang === 'id' ? 'Kalimat pembuka (ID)' : 'Tagline (EN)'}
                    </label>
                    <textarea
                      id="s-tagline"
                      rows="2"
                      value={siteLang === 'id' ? siteForm.tagline : siteForm.en.tagline}
                      onInput={(e) => {
                        const v = e.currentTarget.value;
                        if (siteLang === 'id') setSiteForm({ ...siteForm, tagline: v });
                        else setSiteForm({ ...siteForm, en: { ...siteForm.en, tagline: v } });
                      }}
                    />
                  </div>

                  <div class="field">
                    <label htmlFor="s-about">{siteLang === 'id' ? 'Tentang (ID)' : 'About (EN)'}</label>
                    <textarea
                      id="s-about"
                      rows="5"
                      value={siteLang === 'id' ? siteForm.about : siteForm.en.about}
                      onInput={(e) => {
                        const v = e.currentTarget.value;
                        if (siteLang === 'id') setSiteForm({ ...siteForm, about: v });
                        else setSiteForm({ ...siteForm, en: { ...siteForm.en, about: v } });
                      }}
                    />
                  </div>

                  <div class="grid-2">
                    <div class="field">
                      <label htmlFor="s-location">
                        {siteLang === 'id' ? 'Lokasi (ID)' : 'Location (EN)'}
                      </label>
                      <input
                        id="s-location"
                        value={siteLang === 'id' ? siteForm.location : siteForm.en.location}
                        onInput={(e) => {
                          const v = e.currentTarget.value;
                          if (siteLang === 'id') setSiteForm({ ...siteForm, location: v });
                          else setSiteForm({ ...siteForm, en: { ...siteForm.en, location: v } });
                        }}
                      />
                    </div>
                    <div class="field">
                      <label htmlFor="s-avail">
                        {siteLang === 'id' ? 'Status ketersediaan (ID)' : 'Availability (EN)'}
                      </label>
                      <input
                        id="s-avail"
                        value={siteLang === 'id' ? siteForm.available : siteForm.en.available}
                        onInput={(e) => {
                          const v = e.currentTarget.value;
                          if (siteLang === 'id') setSiteForm({ ...siteForm, available: v });
                          else setSiteForm({ ...siteForm, en: { ...siteForm.en, available: v } });
                        }}
                      />
                    </div>
                    <div class="field">
                      <label htmlFor="s-email">Surel</label>
                      <input
                        id="s-email"
                        type="email"
                        value={siteForm.email}
                        onInput={(e) => setSiteForm({ ...siteForm, email: e.currentTarget.value })}
                      />
                    </div>
                    <div class="field">
                      <label htmlFor="s-skills">
                        {siteLang === 'id' ? 'Keahlian (ID, pisah koma)' : 'Skills (EN, comma separated)'}
                      </label>
                      <input
                        id="s-skills"
                        value={siteLang === 'id' ? siteForm.skillsText : siteForm.en.skillsText}
                        onInput={(e) => {
                          const v = e.currentTarget.value;
                          if (siteLang === 'id') setSiteForm({ ...siteForm, skillsText: v });
                          else setSiteForm({ ...siteForm, en: { ...siteForm.en, skillsText: v } });
                        }}
                      />
                    </div>
                  </div>

                  <div class="grid-2" style={{ marginTop: '0.5rem' }}>
                    <div class="field">
                      <label>Foto profil</label>
                      <label class="dropzone">
                        Unggah foto profil
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            handleFileUpload(e.currentTarget.files?.[0], setAvatarProgress, (url) =>
                              setSiteForm((prev) => ({ ...prev, avatar: url }))
                            );
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                      {avatarProgress > 0 && (
                        <div class="progress-bar">
                          <span style={{ width: `${avatarProgress}%` }} />
                        </div>
                      )}
                      {siteForm.avatar && (
                        <>
                          <div class="thumb-preview">
                            <img src={thumb(siteForm.avatar, 500)} alt="" />
                          </div>
                          <button
                            type="button"
                            class="row-btn"
                            style={{ marginTop: '0.45rem' }}
                            onClick={() => setSiteForm((prev) => ({ ...prev, avatar: '' }))}
                          >
                            Hapus foto
                          </button>
                        </>
                      )}
                    </div>

                    <div class="field">
                      <label>Sampul latar hero (opsional)</label>
                      <label class="dropzone">
                        Unggah latar samar hero
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            handleFileUpload(e.currentTarget.files?.[0], setHeroProgress, (url) =>
                              setSiteForm((prev) => ({ ...prev, heroCover: url }))
                            );
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                      {heroProgress > 0 && (
                        <div class="progress-bar">
                          <span style={{ width: `${heroProgress}%` }} />
                        </div>
                      )}
                      {siteForm.heroCover && (
                        <>
                          <div class="hero-opacity-box">
                            <div class="hero-opacity-preview">
                              <div
                                class="hero-opacity-preview__img"
                                style={{
                                  backgroundImage: `url("${thumb(siteForm.heroCover, 800)}")`,
                                  opacity: (Number(siteForm.heroCoverOpacity) || 0) / 100
                                }}
                              />
                              <div class="hero-opacity-preview__veil" />
                              <div class="hero-opacity-preview__copy">
                                <strong>{siteForm.name || 'Portofolio'}</strong>
                                <span>{siteForm.role || 'Pratinjau latar hero'}</span>
                              </div>
                            </div>

                            <div class="range-control">
                              <div class="range-control__head">
                                <label htmlFor="s-hero-opacity">Opasitas latar hero</label>
                                <span class="pill">{siteForm.heroCoverOpacity}%</span>
                              </div>
                              <input
                                id="s-hero-opacity"
                                type="range"
                                min="0"
                                max="100"
                                step="1"
                                value={siteForm.heroCoverOpacity}
                                onInput={(e) =>
                                  setSiteForm((prev) => ({
                                    ...prev,
                                    heroCoverOpacity: Number(e.currentTarget.value)
                                  }))
                                }
                              />
                              <p class="field__hint">
                                Disarankan 15%–45% agar latar tetap terasa lembut dan teks mudah dibaca.
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            class="row-btn"
                            style={{ marginTop: '0.55rem' }}
                            onClick={() => setSiteForm((prev) => ({ ...prev, heroCover: '' }))}
                          >
                            Hapus sampul
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Tautan Sosial */}
                <aside class="admin-card admin-side">
                  <div class="admin-head" style={{ marginBottom: '1rem' }}>
                    <h2>Tautan sosial</h2>
                  </div>
                  <div class="card-stack">
                    {siteForm.socials.map((s, idx) => (
                      <div class="subcard" key={idx}>
                        <div class="subcard__head">
                          <span class="subcard__label">Tautan {idx + 1}</span>
                          <button
                            type="button"
                            class="row-btn row-btn--danger"
                            onClick={() =>
                              setSiteForm((prev) => ({
                                ...prev,
                                socials: prev.socials.filter((_, i) => i !== idx)
                              }))
                            }
                          >
                            Hapus
                          </button>
                        </div>
                        <div class="field">
                          <label>Nama</label>
                          <input
                            value={s.label}
                            onInput={(e) => {
                              const v = e.currentTarget.value;
                              setSiteForm((prev) => ({
                                ...prev,
                                socials: prev.socials.map((item, i) =>
                                  i === idx ? { ...item, label: v } : item
                                )
                              }));
                            }}
                          />
                        </div>
                        <div class="field">
                          <label>URL</label>
                          <input
                            value={s.url}
                            onInput={(e) => {
                              const v = e.currentTarget.value;
                              setSiteForm((prev) => ({
                                ...prev,
                                socials: prev.socials.map((item, i) =>
                                  i === idx ? { ...item, url: v } : item
                                )
                              }));
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div class="actions-row">
                    <button
                      type="button"
                      class="btn btn--ghost"
                      onClick={() =>
                        setSiteForm((prev) => ({
                          ...prev,
                          socials: [...prev.socials, { label: '', url: '' }]
                        }))
                      }
                    >
                      + Tambah tautan
                    </button>
                  </div>
                </aside>
              </div>

              {/* Daftar Proyek */}
              <div style={{ marginTop: '2.25rem' }}>
                <div class="admin-head">
                  <h2>Proyek ({siteLang.toUpperCase()})</h2>
                  <button
                    type="button"
                    class="btn btn--ghost"
                    onClick={() =>
                      setSiteForm((prev) => ({
                        ...prev,
                        projects: [
                          ...prev.projects,
                          {
                            year: String(new Date().getFullYear()),
                            url: '',
                            image: '',
                            title: '',
                            summary: '',
                            tagsText: '',
                            enTitle: '',
                            enSummary: '',
                            enTagsText: ''
                          }
                        ]
                      }))
                    }
                  >
                    + Tambah proyek
                  </button>
                </div>

                <div class="card-stack">
                  {siteForm.projects.map((p, idx) => (
                    <div class="subcard" key={idx}>
                      <div class="subcard__head">
                        <span class="subcard__label">Proyek {idx + 1}</span>
                        <button
                          type="button"
                          class="row-btn row-btn--danger"
                          onClick={() =>
                            setSiteForm((prev) => ({
                              ...prev,
                              projects: prev.projects.filter((_, i) => i !== idx)
                            }))
                          }
                        >
                          Hapus proyek
                        </button>
                      </div>

                      <div class="grid-2">
                        <div class="field">
                          <label>{siteLang === 'id' ? 'Judul (ID)' : 'Title (EN)'}</label>
                          <input
                            value={siteLang === 'id' ? p.title : p.enTitle}
                            onInput={(e) => {
                              const v = e.currentTarget.value;
                              setSiteForm((prev) => ({
                                ...prev,
                                projects: prev.projects.map((item, i) =>
                                  i === idx
                                    ? siteLang === 'id'
                                      ? { ...item, title: v }
                                      : { ...item, enTitle: v }
                                    : item
                                )
                              }));
                            }}
                          />
                        </div>
                        <div class="field">
                          <label>Tahun</label>
                          <input
                            value={p.year}
                            onInput={(e) => {
                              const v = e.currentTarget.value;
                              setSiteForm((prev) => ({
                                ...prev,
                                projects: prev.projects.map((item, i) =>
                                  i === idx ? { ...item, year: v } : item
                                )
                              }));
                            }}
                          />
                        </div>
                      </div>

                      <div class="field">
                        <label>{siteLang === 'id' ? 'Ringkasan (ID)' : 'Summary (EN)'}</label>
                        <textarea
                          rows="2"
                          value={siteLang === 'id' ? p.summary : p.enSummary}
                          onInput={(e) => {
                            const v = e.currentTarget.value;
                            setSiteForm((prev) => ({
                              ...prev,
                              projects: prev.projects.map((item, i) =>
                                i === idx
                                  ? siteLang === 'id'
                                    ? { ...item, summary: v }
                                    : { ...item, enSummary: v }
                                  : item
                              )
                            }));
                          }}
                        />
                      </div>

                      <div class="grid-2">
                        <div class="field">
                          <label>{siteLang === 'id' ? 'Label (ID, koma)' : 'Tags (EN, comma)'}</label>
                          <input
                            value={siteLang === 'id' ? p.tagsText : p.enTagsText}
                            onInput={(e) => {
                              const v = e.currentTarget.value;
                              setSiteForm((prev) => ({
                                ...prev,
                                projects: prev.projects.map((item, i) =>
                                  i === idx
                                    ? siteLang === 'id'
                                      ? { ...item, tagsText: v }
                                      : { ...item, enTagsText: v }
                                    : item
                                )
                              }));
                            }}
                          />
                        </div>
                        <div class="field">
                          <label>Tautan proyek</label>
                          <input
                            value={p.url}
                            placeholder="https://…"
                            onInput={(e) => {
                              const v = e.currentTarget.value;
                              setSiteForm((prev) => ({
                                ...prev,
                                projects: prev.projects.map((item, i) =>
                                  i === idx ? { ...item, url: v } : item
                                )
                              }));
                            }}
                          />
                        </div>
                      </div>

                      <div class="field">
                        <label>Gambar proyek</label>
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <input
                            style={{ flex: '1 1 240px' }}
                            value={p.image}
                            placeholder="URL gambar ImageKit"
                            onInput={(e) => {
                              const v = e.currentTarget.value;
                              setSiteForm((prev) => ({
                                ...prev,
                                projects: prev.projects.map((item, i) =>
                                  i === idx ? { ...item, image: v } : item
                                )
                              }));
                            }}
                          />
                          <button
                            type="button"
                            class="btn btn--ghost"
                            onClick={() => uploadProjectImage(idx)}
                          >
                            Unggah gambar
                          </button>
                        </div>
                        {p.image && (
                          <div class="thumb-preview thumb-preview--sm">
                            <img src={thumb(p.image, 600)} alt="" />
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Daftar Riwayat */}
              <div style={{ marginTop: '2.25rem' }}>
                <div class="admin-head">
                  <h2>Riwayat ({siteLang.toUpperCase()})</h2>
                  <button
                    type="button"
                    class="btn btn--ghost"
                    onClick={() =>
                      setSiteForm((prev) => ({
                        ...prev,
                        experience: [
                          ...prev.experience,
                          {
                            period: '',
                            title: '',
                            org: '',
                            note: '',
                            enPeriod: '',
                            enTitle: '',
                            enOrg: '',
                            enNote: ''
                          }
                        ]
                      }))
                    }
                  >
                    + Tambah riwayat
                  </button>
                </div>

                <div class="card-stack">
                  {siteForm.experience.map((exp, idx) => (
                    <div class="subcard" key={idx}>
                      <div class="subcard__head">
                        <span class="subcard__label">Riwayat {idx + 1}</span>
                        <button
                          type="button"
                          class="row-btn row-btn--danger"
                          onClick={() =>
                            setSiteForm((prev) => ({
                              ...prev,
                              experience: prev.experience.filter((_, i) => i !== idx)
                            }))
                          }
                        >
                          Hapus riwayat
                        </button>
                      </div>

                      <div class="grid-2">
                        <div class="field">
                          <label>{siteLang === 'id' ? 'Periode (ID)' : 'Period (EN)'}</label>
                          <input
                            value={siteLang === 'id' ? exp.period : exp.enPeriod}
                            onInput={(e) => {
                              const v = e.currentTarget.value;
                              setSiteForm((prev) => ({
                                ...prev,
                                experience: prev.experience.map((item, i) =>
                                  i === idx
                                    ? siteLang === 'id'
                                      ? { ...item, period: v }
                                      : { ...item, enPeriod: v }
                                    : item
                                )
                              }));
                            }}
                          />
                        </div>
                        <div class="field">
                          <label>{siteLang === 'id' ? 'Peran (ID)' : 'Role (EN)'}</label>
                          <input
                            value={siteLang === 'id' ? exp.title : exp.enTitle}
                            onInput={(e) => {
                              const v = e.currentTarget.value;
                              setSiteForm((prev) => ({
                                ...prev,
                                experience: prev.experience.map((item, i) =>
                                  i === idx
                                    ? siteLang === 'id'
                                      ? { ...item, title: v }
                                      : { ...item, enTitle: v }
                                    : item
                                )
                              }));
                            }}
                          />
                        </div>
                        <div class="field">
                          <label>{siteLang === 'id' ? 'Organisasi (ID)' : 'Organization (EN)'}</label>
                          <input
                            value={siteLang === 'id' ? exp.org : exp.enOrg}
                            onInput={(e) => {
                              const v = e.currentTarget.value;
                              setSiteForm((prev) => ({
                                ...prev,
                                experience: prev.experience.map((item, i) =>
                                  i === idx
                                    ? siteLang === 'id'
                                      ? { ...item, org: v }
                                      : { ...item, enOrg: v }
                                    : item
                                )
                              }));
                            }}
                          />
                        </div>
                      </div>

                      <div class="field">
                        <label>{siteLang === 'id' ? 'Catatan (ID)' : 'Notes (EN)'}</label>
                        <input
                          value={siteLang === 'id' ? exp.note : exp.enNote}
                          onInput={(e) => {
                            const v = e.currentTarget.value;
                            setSiteForm((prev) => ({
                              ...prev,
                              experience: prev.experience.map((item, i) =>
                                i === idx
                                  ? siteLang === 'id'
                                    ? { ...item, note: v }
                                    : { ...item, enNote: v }
                                  : item
                              )
                            }));
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}
          {/* ---------------- TAB 4: PESAN KONTAK (INBOX) ---------------- */}
          {tab === 'messages' && (
            <section>
              <div class="admin-head">
                <div>
                  <h1>Pesan masuk</h1>
                  <span class="autosave-note">
                    {unreadCount > 0
                      ? `${unreadCount} pesan belum dibaca dari ${messages.length} total pesan`
                      : `${messages.length} total pesan`}
                  </span>
                </div>
                <button type="button" class="btn btn--ghost" onClick={reloadMessages}>
                  Muat ulang
                </button>
              </div>

              {messages.length > 0 ? (
                <div class="card-stack">
                  {messages.map((msg) => (
                    <article
                      key={msg.id}
                      class={`msg-card ${msg.read ? '' : 'msg-card--unread'}`}
                    >
                      <div class="msg-card__head">
                        <div>
                          <h3 class="msg-card__sender">
                            {msg.name}
                            <a class="msg-card__email" href={`mailto:${msg.email}`}>
                              {msg.email}
                            </a>
                          </h3>
                        </div>
                        <span class="msg-card__time">
                          {new Date(msg.createdAt).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                      </div>

                      <p class="msg-card__body">{msg.message}</p>

                      <div class="admin-row__actions">
                        {!msg.read && <span class="pill pill--lang">Baru</span>}
                        <a
                          class="row-btn"
                          href={`mailto:${msg.email}?subject=${encodeURIComponent(`Balasan untuk ${msg.name}`)}`}
                        >
                          Balas email ↗
                        </a>
                        <button
                          type="button"
                          class="row-btn"
                          onClick={() => toggleMessageRead(msg)}
                        >
                          {msg.read ? 'Tandai belum dibaca' : 'Tandai dibaca'}
                        </button>
                        <button
                          type="button"
                          class="row-btn row-btn--danger"
                          onClick={() => removeMessage(msg)}
                        >
                          Hapus
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div class="empty-state">
                  <h3>Belum ada pesan masuk</h3>
                  <p>Pesan dari formulir kontak di beranda akan langsung tampil di sini.</p>
                </div>
              )}
            </section>
          )}
        </div>
      </main>

      <div class="toast" data-show={String(toastOpen)} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </div>
  );
}
