import { useEffect, useState } from 'preact/hooks';
import { useLocation } from './lib/router.jsx';
import { getInitialLang, persistLang } from './lib/i18n.js';
import { fetchSite, getCachedSite } from './lib/api.js';
import { Layout } from './components/Layout.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';

const loadBlogPage = () => import('./pages/BlogPage.jsx').then((m) => m.default);
const loadPostPage = () => import('./pages/PostPage.jsx').then((m) => m.default);
const loadAdminPage = () => import('./pages/AdminPage.jsx').then((m) => m.default);

function LazyRoute({ loader, props }) {
  const [Component, setComponent] = useState(null);

  useEffect(() => {
    let mounted = true;
    loader().then((Comp) => {
      if (mounted) setComponent(() => Comp);
    });
    return () => {
      mounted = false;
    };
  }, [loader]);

  if (!Component) {
    return (
      <div class="container" style={{ paddingBlock: '4rem' }}>
        <div class="skeleton-stack">
          <div class="skeleton skeleton--lg" />
          <div class="skeleton skeleton--row" />
          <div class="skeleton skeleton--row" />
        </div>
      </div>
    );
  }

  return <Component {...props} />;
}

export function App() {
  const { pathname, search } = useLocation();
  const [lang, setLang] = useState(getInitialLang);
  const [theme, setTheme] = useState(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
  );
  const [site, setSite] = useState(() => getCachedSite(lang));
  const [siteLoading, setSiteLoading] = useState(!getCachedSite(lang));

  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/');

  useEffect(() => {
    persistLang(lang);
  }, [lang]);

  useEffect(() => {
    if (isAdmin) return;
    let active = true;
    const cached = getCachedSite(lang);
    if (cached) {
      setSite(cached);
      setSiteLoading(false);
    } else {
      setSiteLoading(true);
    }

    fetchSite(lang)
      .then((data) => {
        if (active) {
          setSite(data);
          setSiteLoading(false);
        }
      })
      .catch(() => {
        if (active) setSiteLoading(false);
      });

    return () => {
      active = false;
    };
  }, [lang, isAdmin]);

  function handleThemeToggle() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (next === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem('theme', next);
    } catch {}
  }

  function handleLangChange(nextLang) {
    if (nextLang === lang) return;
    persistLang(nextLang);
    setLang(nextLang);
  }

  if (isAdmin) {
    return <LazyRoute loader={loadAdminPage} props={{ theme, onThemeToggle: handleThemeToggle }} />;
  }

  const normalized = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  let page;

  if (normalized === '/' || normalized === '/index.html') {
    page = (
      <HomePage
        site={site}
        lang={lang}
        siteLoading={siteLoading}
        onPrefetchBlog={loadBlogPage}
        onPrefetchPost={loadPostPage}
      />
    );
  } else if (normalized === '/blog') {
    page = (
      <LazyRoute
        loader={loadBlogPage}
        props={{ site, lang, search, onPrefetchPost: loadPostPage }}
      />
    );
  } else if (normalized.startsWith('/blog/')) {
    const slug = decodeURIComponent(normalized.slice('/blog/'.length));
    page = <LazyRoute loader={loadPostPage} props={{ slug, site, lang }} />;
  } else {
    page = <NotFoundPage lang={lang} />;
  }

  return (
    <Layout
      site={site}
      lang={lang}
      onLangChange={handleLangChange}
      theme={theme}
      onThemeToggle={handleThemeToggle}
      pathname={normalized}
      onPrefetchBlog={loadBlogPage}
    >
      {page}
    </Layout>
  );
}
