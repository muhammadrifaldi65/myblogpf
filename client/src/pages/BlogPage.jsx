import { useEffect, useMemo, useState } from 'preact/hooks';
import { Link, navigate } from '../lib/router.jsx';
import { t, shortDate } from '../lib/i18n.js';
import { fetchPosts, getCachedPosts, prefetchPost, thumb } from '../lib/api.js';

export default function BlogPage({ site, lang, search, onPrefetchPost }) {
  const [posts, setPosts] = useState(() => getCachedPosts(lang));
  const [loading, setLoading] = useState(!getCachedPosts(lang));
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');

  const activeTag = useMemo(() => new URLSearchParams(search).get('tag') || '', [search]);

  useEffect(() => {
    const blogTitle = t(lang, 'blog');
    document.title = site?.name ? `${blogTitle} — ${site.name}` : blogTitle;
  }, [lang, site?.name]);

  useEffect(() => {
    let active = true;
    const cached = getCachedPosts(lang);
    if (cached) {
      setPosts(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(false);

    fetchPosts(lang)
      .then((list) => {
        if (active) {
          setPosts(list);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          if (!cached) setError(true);
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [lang]);

  const tags = useMemo(() => {
    if (!Array.isArray(posts)) return [];
    return [...new Set(posts.flatMap((p) => p.tags || []))].sort((a, b) => a.localeCompare(b));
  }, [posts]);

  const filtered = useMemo(() => {
    if (!Array.isArray(posts)) return [];
    const needle = query.trim().toLowerCase();
    return posts.filter((p) => {
      const matchTag =
        !activeTag || (p.tags || []).some((tg) => tg.toLowerCase() === activeTag.toLowerCase());
      const matchQuery =
        !needle ||
        [p.title, p.excerpt, (p.tags || []).join(' ')].join(' ').toLowerCase().includes(needle);
      return matchTag && matchQuery;
    });
  }, [posts, activeTag, query]);

  function selectTag(nextTag) {
    const params = new URLSearchParams(search);
    if (nextTag) params.set('tag', nextTag);
    else params.delete('tag');
    const qs = params.toString();
    navigate(qs ? `/blog?${qs}` : '/blog', { replace: true });
  }

  return (
    <section class="page-intro">
      <div class="container">
        <div class="section__head" style={{ marginBottom: '2rem' }}>
          <div>
            <h1 class="page-intro__title">{t(lang, 'blog')}</h1>
            <p class="page-intro__note">{t(lang, 'blogNote')}</p>
          </div>
          {Array.isArray(posts) && (
            <span class="post-row__meta">{t(lang, 'postsCount', filtered.length)}</span>
          )}
        </div>

        <div class="blog-controls">
          <label class="search-field">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" stroke-linecap="round" />
            </svg>
            <input
              type="search"
              value={query}
              onInput={(e) => setQuery(e.currentTarget.value)}
              placeholder={t(lang, 'searchPlaceholder')}
              aria-label={t(lang, 'searchPlaceholder')}
            />
          </label>

          {tags.length > 0 && (
            <ul class="tag-bar">
              <li>
                <button
                  type="button"
                  aria-pressed={String(activeTag === '')}
                  onClick={() => selectTag('')}
                >
                  {t(lang, 'all')}
                </button>
              </li>
              {tags.map((tag) => (
                <li key={tag}>
                  <button
                    type="button"
                    aria-pressed={String(tag.toLowerCase() === activeTag.toLowerCase())}
                    onClick={() => selectTag(tag)}
                  >
                    {tag}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {error ? (
          <div class="empty-state">
            <h3>{t(lang, 'loadError')}</h3>
            <p>{t(lang, 'loadErrorDetail')}</p>
          </div>
        ) : loading ? (
          <div class="skeleton-stack">
            <div class="skeleton skeleton--row" />
            <div class="skeleton skeleton--row" />
            <div class="skeleton skeleton--row" />
          </div>
        ) : posts && posts.length === 0 ? (
          <div class="empty-state">
            <h3>{t(lang, 'noPosts')}</h3>
            <p>{t(lang, 'noPostsDetail')}</p>
          </div>
        ) : filtered.length === 0 ? (
          <div class="empty-state">
            <h3>{t(lang, 'noMatch')}</h3>
            <p>{t(lang, 'noMatchDetail')}</p>
          </div>
        ) : (
          <div class="post-list">
            {filtered.map((post) => (
              <Link
                key={post.id}
                class="post-row"
                href={`/blog/${post.slug}`}
                onMouseEnter={() => {
                  prefetchPost(post.slug, lang);
                  onPrefetchPost?.();
                }}
              >
                <time class="post-row__date" dateTime={post.date}>
                  {shortDate(post.date, lang)}
                </time>
                <div class="post-row__content">
                  <div class="post-row__text">
                    <h2 class="post-row__title">{post.title}</h2>
                    {post.excerpt && <p class="post-row__excerpt">{post.excerpt}</p>}
                  </div>
                  {post.cover && (
                    <div class="post-row__thumb" aria-hidden="true">
                      <img
                        src={thumb(post.cover, 360)}
                        alt=""
                        width="112"
                        height="74"
                        loading="lazy"
                        decoding="async"
                      />
                    </div>
                  )}
                </div>
                <span class="post-row__meta">
                  {post.readingTime} {t(lang, 'read')}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
