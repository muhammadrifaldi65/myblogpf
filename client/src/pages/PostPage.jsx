import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { Link } from '../lib/router.jsx';
import { t, formatDate } from '../lib/i18n.js';
import { fetchPost, getCachedPost, prefetchPost, thumb } from '../lib/api.js';

marked.setOptions({
  breaks: true,
  gfm: true
});

function slugHeading(text = '') {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 64);
}

function renderSafeMarkdown(md = '') {
  const html = marked.parse(String(md || ''));
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true }
  });
}

export default function PostPage({ slug, site, lang }) {
  const [post, setPost] = useState(() => getCachedPost(slug, lang));
  const [loading, setLoading] = useState(!getCachedPost(slug, lang));
  const [notFound, setNotFound] = useState(false);
  const [progress, setProgress] = useState(0);
  const [headings, setHeadings] = useState([]);
  const [activeHeading, setActiveHeading] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [views, setViews] = useState(() => getCachedPost(slug, lang)?.views || 0);
  const proseRef = useRef(null);
  const mobileTocRef = useRef(null);

  useEffect(() => {
    let active = true;
    const cached = getCachedPost(slug, lang);
    if (cached) {
      setPost(cached);
      setViews(cached.views || 0);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setNotFound(false);

    fetchPost(slug, lang)
      .then((data) => {
        if (active) {
          setPost(data);
          setViews(data.views || 0);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setNotFound(true);
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [slug, lang]);

  // Hitung view ringan sekali setelah 1.2 detik membaca artikel terbit
  useEffect(() => {
    if (!post || post.status !== 'published') return;
    const timer = setTimeout(() => {
      fetch(`/api/posts/${encodeURIComponent(slug)}/view`, {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: true
      })
        .then((r) => r.json())
        .then((data) => {
          if (data?.views) setViews(data.views);
        })
        .catch(() => {});
    }, 1200);
    return () => clearTimeout(timer);
  }, [slug, post?.id, post?.status]);

  useEffect(() => {
    if (post?.title) {
      document.title = `${post.title} — ${site?.name || t(lang, 'blog')}`;
    } else if (notFound) {
      document.title = t(lang, 'articleNotFound');
    }
  }, [post?.title, notFound, site?.name, lang]);

  useEffect(() => {
    const onScroll = () => {
      const total = document.documentElement.scrollHeight - window.innerHeight;
      if (total <= 0) {
        setProgress(0);
        return;
      }
      setProgress(Math.min(100, Math.max(0, (window.scrollY / total) * 100)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [slug]);

  const html = useMemo(() => (post ? renderSafeMarkdown(post.content) : ''), [post?.content]);

  // Perkaya elemen DOM di dalam .prose: TOC, tombol Salin kode, gambar responsif, & tabel scroll
  useEffect(() => {
    const el = proseRef.current;
    if (!el || !html) {
      setHeadings([]);
      return;
    }

    // 1. Gambar: lazy load + ImageKit responsive
    el.querySelectorAll('img').forEach((img) => {
      img.loading = 'lazy';
      img.decoding = 'async';
      const src = img.getAttribute('src');
      if (src) img.src = thumb(src, 1280);
    });

    // 2. Tautan eksternal buka di tab baru
    el.querySelectorAll('a[href^="http"]').forEach((a) => {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    });

    // 3. Tabel: bungkus agar bisa di-scroll horizontal dengan rapi di HP
    el.querySelectorAll('table').forEach((table) => {
      if (table.parentElement?.classList.contains('table-scroll')) return;
      const wrap = document.createElement('div');
      wrap.className = 'table-scroll';
      table.parentNode.insertBefore(wrap, table);
      wrap.appendChild(table);
    });

    // 4. Blok kode: tambah header bahasa + tombol Salin kode
    const copyText = t(lang, 'copyCode');
    const copiedText = t(lang, 'copiedCode');
    el.querySelectorAll('pre').forEach((pre) => {
      if (pre.parentElement?.classList.contains('code-block')) return;
      const code = pre.querySelector('code');
      const langClass = (code?.className || '').match(/language-([a-z0-9#+-]+)/i);
      const langLabel = langClass ? langClass[1] : 'code';

      const wrap = document.createElement('div');
      wrap.className = 'code-block';

      const head = document.createElement('div');
      head.className = 'code-block__head';

      const tag = document.createElement('span');
      tag.className = 'code-block__lang';
      tag.textContent = langLabel;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'code-block__copy';
      btn.textContent = copyText;
      btn.addEventListener('click', async () => {
        const raw = code ? code.textContent || '' : pre.textContent || '';
        try {
          await navigator.clipboard.writeText(raw);
          btn.textContent = copiedText;
          btn.dataset.copied = 'true';
          setTimeout(() => {
            btn.textContent = copyText;
            btn.dataset.copied = 'false';
          }, 1800);
        } catch {}
      });

      head.appendChild(tag);
      head.appendChild(btn);
      pre.parentNode.insertBefore(wrap, pre);
      wrap.appendChild(head);
      wrap.appendChild(pre);
    });

    // 5. Kumpulkan H2 & H3 untuk Daftar Isi (TOC)
    const usedIds = new Set();
    const list = [];
    el.querySelectorAll('h2, h3').forEach((node) => {
      const text = (node.textContent || '').trim();
      if (!text) return;
      let id = slugHeading(text) || `bagian-${list.length + 1}`;
      let suffix = 2;
      while (usedIds.has(id)) {
        id = `${id}-${suffix++}`;
      }
      usedIds.add(id);
      node.id = id;
      list.push({ id, text, level: node.tagName === 'H3' ? 3 : 2 });
    });

    setHeadings(list);
    setActiveHeading(list[0]?.id || '');

    if (list.length < 2 || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((e) => e.isIntersecting);
        if (visible?.target?.id) {
          setActiveHeading(visible.target.id);
        }
      },
      { rootMargin: '-84px 0px -65% 0px', threshold: 0 }
    );

    list.forEach((h) => {
      const node = document.getElementById(h.id);
      if (node) observer.observe(node);
    });

    return () => observer.disconnect();
  }, [html, lang]);

  function handleJump(e, id) {
    e.preventDefault();
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveHeading(id);
    }
    if (mobileTocRef.current) mobileTocRef.current.open = false;
  }

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {}
  }

  async function handleNativeShare() {
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: post?.title || document.title,
          text: post?.excerpt || post?.title || '',
          url: shareUrl
        });
        return;
      } catch {
        return;
      }
    }
    const wa = `https://wa.me/?text=${encodeURIComponent(`${post?.title || ''} — ${shareUrl}`)}`;
    window.open(wa, '_blank', 'noopener,noreferrer');
  }

  const showToc = headings.length >= 2;

  return (
    <>
      <div class="reading-progress" style={{ width: `${progress}%` }} aria-hidden="true" />
      <article class="article-page">
        <div class={showToc ? 'container' : 'container--reading'}>
          {loading && !post ? (
            <div class="container--reading" style={{ width: '100%' }}>
              <div class="skeleton-stack">
                <div class="skeleton" style={{ maxWidth: '10rem' }} />
                <div class="skeleton skeleton--lg" />
                <div class="skeleton" style={{ maxWidth: '18rem' }} />
                <div class="skeleton skeleton--row" style={{ marginTop: '1.5rem' }} />
                <div class="skeleton skeleton--row" />
              </div>
            </div>
          ) : notFound || !post ? (
            <div class="empty-state">
              <h3>{t(lang, 'articleNotFound')}</h3>
              <p>{t(lang, 'articleNotFoundDetail')}</p>
              <div style={{ marginTop: '1.25rem' }}>
                <Link class="btn btn--ghost" href="/blog">
                  {t(lang, 'allPosts')}
                </Link>
              </div>
            </div>
          ) : (
            <div class={showToc ? 'article-layout article-layout--toc' : 'article-layout'}>
              <div class="article-column">
                <Link class="article-back" href="/blog">
                  ← {t(lang, 'backToBlog')}
                </Link>

                <header class="article-header">
                  <h1 class="article-title">{post.title}</h1>
                  {post.excerpt && <p class="article-lede">{post.excerpt}</p>}

                  <div class="article-meta">
                    <time dateTime={post.date}>{formatDate(post.date, lang)}</time>
                    <span class="meta-sep" aria-hidden="true">·</span>
                    <span>
                      {post.readingTime} {t(lang, 'read')}
                    </span>
                    {views > 0 && (
                      <>
                        <span class="meta-sep" aria-hidden="true">·</span>
                        <span>{t(lang, 'views', views)}</span>
                      </>
                    )}
                    {post.status !== 'published' && (
                      <span class="article-draft-badge">{t(lang, 'draft')}</span>
                    )}
                  </div>

                  {Array.isArray(post.tags) && post.tags.length > 0 && (
                    <ul class="article-tags">
                      {post.tags.map((tag) => (
                        <li key={tag}>
                          <Link href={`/blog?tag=${encodeURIComponent(tag)}`}>#{tag}</Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </header>

                {post.cover && (
                  <figure class="article-cover">
                    <img
                      src={thumb(post.cover, 1360)}
                      alt={post.title || ''}
                      decoding="async"
                      fetchpriority="high"
                    />
                  </figure>
                )}

                {showToc && (
                  <details class="toc-mobile" ref={mobileTocRef}>
                    <summary>
                      <span>{t(lang, 'toc')}</span>
                      <span class="toc-mobile__count">{headings.length}</span>
                    </summary>
                    <ol class="toc-list">
                      {headings.map((h) => (
                        <li key={h.id} class={h.level === 3 ? 'toc-list__sub' : ''}>
                          <a href={`#${h.id}`} onClick={(e) => handleJump(e, h.id)}>
                            {h.text}
                          </a>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}

                <div
                  ref={proseRef}
                  class="prose"
                  dangerouslySetInnerHTML={{ __html: html }}
                />

                <div class="article-share">
                  <span class="article-share__label">{t(lang, 'sharePrompt')}</span>
                  <div class="article-share__actions">
                    <button type="button" class="share-btn" onClick={handleCopyUrl}>
                      {copiedLink ? t(lang, 'copiedLink') : t(lang, 'copyLink')}
                    </button>
                    <button type="button" class="share-btn" onClick={handleNativeShare}>
                      {t(lang, 'share')} ↗
                    </button>
                    <button
                      type="button"
                      class="share-btn share-btn--ghost"
                      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    >
                      ↑ {t(lang, 'backToTop')}
                    </button>
                  </div>
                </div>

                <nav class="article-pager" aria-label="Article navigation">
                  {post.prev ? (
                    <Link
                      class="article-pager__item"
                      href={`/blog/${post.prev.slug}`}
                      onMouseEnter={() => prefetchPost(post.prev.slug, lang)}
                    >
                      <span class="article-pager__label">← {t(lang, 'previous')}</span>
                      <span class="article-pager__title">{post.prev.title}</span>
                    </Link>
                  ) : (
                    <div class="article-pager__item">
                      <span class="article-pager__label">{t(lang, 'previous')}</span>
                      <span class="article-pager__title" style={{ color: 'var(--ink-3)' }}>
                        {t(lang, 'newest')}
                      </span>
                    </div>
                  )}

                  {post.next ? (
                    <Link
                      class="article-pager__item article-pager__item--next"
                      href={`/blog/${post.next.slug}`}
                      onMouseEnter={() => prefetchPost(post.next.slug, lang)}
                    >
                      <span class="article-pager__label">{t(lang, 'next')} →</span>
                      <span class="article-pager__title">{post.next.title}</span>
                    </Link>
                  ) : (
                    <div class="article-pager__item article-pager__item--next">
                      <span class="article-pager__label">{t(lang, 'next')}</span>
                      <span class="article-pager__title" style={{ color: 'var(--ink-3)' }}>
                        {t(lang, 'oldest')}
                      </span>
                    </div>
                  )}
                </nav>
              </div>

              {showToc && (
                <aside class="toc-desktop" aria-label={t(lang, 'toc')}>
                  <div class="toc-desktop__inner">
                    <p class="toc-desktop__title">{t(lang, 'toc')}</p>
                    <ol class="toc-list">
                      {headings.map((h) => (
                        <li key={h.id} class={h.level === 3 ? 'toc-list__sub' : ''}>
                          <a
                            href={`#${h.id}`}
                            aria-current={activeHeading === h.id ? 'location' : undefined}
                            onClick={(e) => handleJump(e, h.id)}
                          >
                            {h.text}
                          </a>
                        </li>
                      ))}
                    </ol>
                  </div>
                </aside>
              )}
            </div>
          )}
        </div>
      </article>
    </>
  );
}
