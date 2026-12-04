import { useState } from 'preact/hooks';
import { Link } from '../lib/router.jsx';
import { t } from '../lib/i18n.js';
import { prefetchPosts } from '../lib/api.js';

export function Layout({
  site,
  lang,
  onLangChange,
  theme,
  onThemeToggle,
  pathname,
  onPrefetchBlog,
  children
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const year = new Date().getFullYear();
  const isBlog = pathname === '/blog' || pathname.startsWith('/blog/');

  const closeMenu = () => setMenuOpen(false);

  return (
    <div class="app-shell">
      <a class="skip-link" href="#main">
        {t(lang, 'skip')}
      </a>

      <header class="site-header">
        <div class="container site-header__inner">
          <Link class="brand" href="/" onClick={closeMenu}>
            {site?.name || 'Portofolio'}
          </Link>

          <nav class="site-nav" id="primary-nav" data-open={String(menuOpen)} aria-label="Main">
            <Link href="/#tentang" onClick={closeMenu}>
              {t(lang, 'about')}
            </Link>
            <Link href="/#proyek" onClick={closeMenu}>
              {t(lang, 'projects')}
            </Link>
            <Link
              href="/blog"
              aria-current={isBlog ? 'page' : undefined}
              onClick={closeMenu}
              onMouseEnter={() => {
                prefetchPosts(lang);
                onPrefetchBlog?.();
              }}
            >
              {t(lang, 'blog')}
            </Link>
            <Link href="/#kontak" onClick={closeMenu}>
              {t(lang, 'contact')}
            </Link>
          </nav>

          <div class="header-controls">
            <div class="lang-switch" role="group" aria-label="Language">
              <button
                type="button"
                aria-pressed={String(lang === 'id')}
                onClick={() => onLangChange('id')}
              >
                ID
              </button>
              <button
                type="button"
                aria-pressed={String(lang === 'en')}
                onClick={() => onLangChange('en')}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              class="icon-btn"
              onClick={onThemeToggle}
              aria-label={theme === 'dark' ? t(lang, 'themeLight') : t(lang, 'themeDark')}
              title={theme === 'dark' ? t(lang, 'themeLight') : t(lang, 'themeDark')}
            >
              {theme === 'dark' ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z" />
                </svg>
              )}
            </button>

            <button
              type="button"
              class="menu-btn"
              aria-expanded={String(menuOpen)}
              aria-controls="primary-nav"
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? t(lang, 'close') : t(lang, 'menu')}
            </button>
          </div>
        </div>
      </header>

      <main id="main" class="app-main">
        {children}
      </main>

      <footer class="site-footer">
        <div class="container">
          {pathname !== '/' && pathname !== '/index.html' && (
            <>
              <p class="footer__intro">{t(lang, 'footer')}</p>
              {site?.email && (
                <a class="footer__email" href={`mailto:${site.email}`}>
                  {site.email}
                </a>
              )}
            </>
          )}
          <div class={`footer__bottom ${pathname === '/' || pathname === '/index.html' ? 'footer__bottom--compact' : ''}`}>
            <span>
              © {year} {site?.name || ''}
            </span>
            <ul class="footer__socials">
              {Array.isArray(site?.socials) &&
                site.socials
                  .filter((s) => s.label && s.url)
                  .map((s, idx) => (
                    <li key={idx}>
                      <a href={s.url} target="_blank" rel="noopener noreferrer">
                        {s.label}
                      </a>
                    </li>
                  ))}
              <li>
                <a href={`/rss.xml${lang === 'en' ? '?lang=en' : ''}`} target="_blank" rel="noopener noreferrer">
                  RSS
                </a>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
