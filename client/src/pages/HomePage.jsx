import { useEffect, useState } from 'preact/hooks';
import { Link } from '../lib/router.jsx';
import { t, shortDate } from '../lib/i18n.js';
import { api, fetchPosts, getCachedPosts, prefetchPost, prefetchPosts, thumb } from '../lib/api.js';

export function HomePage({ site, lang, siteLoading, onPrefetchBlog, onPrefetchPost }) {
  const [posts, setPosts] = useState(() => getCachedPosts(lang, 4));
  const [postsError, setPostsError] = useState(false);

  // Formulir kontak
  const [cName, setCName] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cMessage, setCMessage] = useState('');
  const [cHoneypot, setCHoneypot] = useState('');
  const [sending, setSending] = useState(false);
  const [contactStatus, setContactStatus] = useState(null); // { type: 'ok'|'err', text }

  useEffect(() => {
    let active = true;
    const cached = getCachedPosts(lang, 4);
    if (cached) setPosts(cached);
    setPostsError(false);

    fetchPosts(lang, 4)
      .then((list) => {
        if (active) setPosts(list);
      })
      .catch(() => {
        if (active && !cached) setPostsError(true);
      });

    return () => {
      active = false;
    };
  }, [lang]);

  useEffect(() => {
    if (site?.name) {
      document.title = site.name;
    }
  }, [site?.name]);

  async function handleContactSubmit(e) {
    e.preventDefault();
    setContactStatus(null);
    setSending(true);
    try {
      await api.send('POST', '/api/contact', {
        name: cName,
        email: cEmail,
        message: cMessage,
        website: cHoneypot
      });
      setCName('');
      setCEmail('');
      setCMessage('');
      setContactStatus({ type: 'ok', text: t(lang, 'contactSent') });
    } catch (err) {
      setContactStatus({ type: 'err', text: err.message });
    } finally {
      setSending(false);
    }
  }

  const paragraphs = String(site?.about || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const projects = Array.isArray(site?.projects) ? site.projects : [];
  const experience = Array.isArray(site?.experience) ? site.experience : [];
  const skills = Array.isArray(site?.skills) ? site.skills : [];
  const rawOpacity = Number(site?.heroCoverOpacity);
  const heroOpacity = Number.isFinite(rawOpacity)
    ? Math.min(100, Math.max(0, rawOpacity)) / 100
    : 0.2;

  return (
    <>
      <section class="hero">
        {site?.heroCover && (
          <>
            <div
              class="hero__cover"
              style={{
                backgroundImage: `url("${thumb(site.heroCover, 1800)}")`,
                '--hero-opacity': heroOpacity
              }}
              aria-hidden="true"
            />
            <div class="hero__veil" aria-hidden="true" />
          </>
        )}

        <div class="container">
          <div class="hero__grid">
            <div>
              {(site?.location || site?.available) && (
                <div class="hero__meta">
                  <span class="status-dot" aria-hidden="true" />
                  <span>{[site.location, site.available].filter(Boolean).join(' · ')}</span>
                </div>
              )}

              {siteLoading && !site ? (
                <div class="skeleton-stack">
                  <div class="skeleton skeleton--lg" />
                  <div class="skeleton" style={{ maxWidth: '32rem' }} />
                  <div class="skeleton" style={{ maxWidth: '24rem' }} />
                </div>
              ) : (
                <>
                  <h1 class="hero__title">
                    {site?.name || 'Portofolio'}
                    {site?.role && <span class="hero__role">{site.role}</span>}
                  </h1>
                  {site?.tagline && <p class="hero__tagline">{site.tagline}</p>}
                  <div class="hero__actions">
                    <Link
                      class="btn"
                      href="/blog"
                      onMouseEnter={() => {
                        prefetchPosts(lang);
                        onPrefetchBlog?.();
                      }}
                    >
                      {t(lang, 'readWriting')}
                    </Link>
                    <a class="btn btn--ghost" href="#kontak">
                      {t(lang, 'getInTouch')}
                    </a>
                  </div>
                </>
              )}
            </div>

            {site?.avatar && (
              <figure class="portrait">
                <img
                  src={thumb(site.avatar, 640)}
                  alt={t(lang, 'portraitAlt', site.name)}
                  width="320"
                  height="400"
                  decoding="async"
                  fetchpriority="high"
                />
              </figure>
            )}
          </div>
        </div>

        <a class="hero__scroll" href="#tentang" aria-label={t(lang, 'about')}>
          <span>{t(lang, 'scroll')}</span>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 5v14M5 12l7 7 7-7" />
          </svg>
        </a>
      </section>

      <section class="section section--tint" id="tentang">
        <div class="container">
          <div class="section__split">
            <h2 class="section__eyebrow">{t(lang, 'about')}</h2>
            <div>
              {paragraphs.length > 0 && (
                <div class="about-copy">
                  {paragraphs.map((p, idx) => (
                    <p key={idx}>{p}</p>
                  ))}
                </div>
              )}

              {skills.length > 0 && (
                <ul class="skill-list">
                  {skills.map((skill, idx) => (
                    <li key={idx}>{skill}</li>
                  ))}
                </ul>
              )}

              {experience.length > 0 && (
                <ul class="exp-list" aria-label={t(lang, 'experience')}>
                  {experience.map((item, idx) => (
                    <li class="exp-item" key={idx}>
                      <span class="exp-item__period">{item.period}</span>
                      <div>
                        <h3 class="exp-item__title">
                          {item.title}
                          {item.org && <span class="exp-item__org"> · {item.org}</span>}
                        </h3>
                        {item.note && <p class="exp-item__note">{item.note}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>

      <section class="section" id="proyek">
        <div class="container">
          <div class="section__head">
            <h2 class="section__title">{t(lang, 'selectedWork')}</h2>
          </div>

          {projects.length > 0 ? (
            <div class={`projects-grid ${projects.length === 1 ? 'projects-grid--single' : ''}`}>
              {projects.map((project, idx) => {
                const content = (
                  <>
                    {project.image && (
                      <div class="project-card__media">
                        <img
                          src={thumb(project.image, 900)}
                          alt={project.title || ''}
                          loading="lazy"
                          decoding="async"
                        />
                      </div>
                    )}
                    <div class="project-card__body">
                      <div class="project-card__top">
                        <span>{project.year || ''}</span>
                        {project.url && (
                          <span class="project-card__arrow" aria-hidden="true">
                            ↗
                          </span>
                        )}
                      </div>
                      <h3 class="project-card__title">{project.title}</h3>
                      {project.summary && <p class="project-card__summary">{project.summary}</p>}
                      {Array.isArray(project.tags) && project.tags.length > 0 && (
                        <ul class="project-card__tags">
                          {project.tags.map((tag, ti) => (
                            <li key={ti}>{tag}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </>
                );

                return project.url ? (
                  <a
                    key={idx}
                    class="project-card"
                    href={project.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {content}
                  </a>
                ) : (
                  <article key={idx} class="project-card">
                    {content}
                  </article>
                );
              })}
            </div>
          ) : (
            <div class="empty-state">
              <h3>{t(lang, 'noProjects')}</h3>
              <p>{t(lang, 'noProjectsDetail')}</p>
            </div>
          )}
        </div>
      </section>

      <section class="section section--tint" id="tulisan">
        <div class="container">
          <div class="section__head">
            <h2 class="section__title">{t(lang, 'latest')}</h2>
            <Link
              class="section__link"
              href="/blog"
              onMouseEnter={() => {
                prefetchPosts(lang);
                onPrefetchBlog?.();
              }}
            >
              {t(lang, 'allPosts')} →
            </Link>
          </div>

          {postsError ? (
            <div class="empty-state">
              <h3>{t(lang, 'loadError')}</h3>
              <p>{t(lang, 'loadErrorDetail')}</p>
            </div>
          ) : posts === null ? (
            <div class="skeleton-stack">
              <div class="skeleton skeleton--row" />
              <div class="skeleton skeleton--row" />
              <div class="skeleton skeleton--row" />
            </div>
          ) : posts.length > 0 ? (
            <div class="post-list">
              {posts.map((post) => (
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
                      <h3 class="post-row__title">{post.title}</h3>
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
          ) : (
            <div class="empty-state">
              <h3>{t(lang, 'noPosts')}</h3>
              <p>{t(lang, 'noPostsDetail')}</p>
            </div>
          )}
        </div>
      </section>

      <section class="section" id="kontak">
        <div class="container">
          <div class="contact-grid">
            <div>
              <p class="section__eyebrow" style={{ marginBottom: '0.75rem' }}>
                {t(lang, 'contact')}
              </p>
              <h2 class="section__title" style={{ marginBottom: '0.85rem' }}>
                {t(lang, 'contactTitle')}
              </h2>
              <p class="contact-sub">{t(lang, 'contactSub')}</p>
              {site?.email && (
                <a class="contact-direct-mail" href={`mailto:${site.email}`}>
                  {site.email} ↗
                </a>
              )}
            </div>

            <form class="contact-form" onSubmit={handleContactSubmit}>
              {/* Field honeypot tersembunyi untuk anti-spam */}
              <div class="hp-field" aria-hidden="true">
                <label htmlFor="c-website">Website</label>
                <input
                  id="c-website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={cHoneypot}
                  onInput={(e) => setCHoneypot(e.currentTarget.value)}
                />
              </div>

              <div class="contact-form__row">
                <div class="cfield">
                  <label htmlFor="c-name">{t(lang, 'contactName')}</label>
                  <input
                    id="c-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    placeholder={t(lang, 'contactNamePlaceholder')}
                    value={cName}
                    onInput={(e) => setCName(e.currentTarget.value)}
                  />
                </div>
                <div class="cfield">
                  <label htmlFor="c-email">{t(lang, 'contactEmail')}</label>
                  <input
                    id="c-email"
                    type="email"
                    required
                    maxLength={180}
                    placeholder={t(lang, 'contactEmailPlaceholder')}
                    value={cEmail}
                    onInput={(e) => setCEmail(e.currentTarget.value)}
                  />
                </div>
              </div>

              <div class="cfield">
                <label htmlFor="c-message">{t(lang, 'contactMessage')}</label>
                <textarea
                  id="c-message"
                  rows="4"
                  required
                  minLength={5}
                  maxLength={3000}
                  placeholder={t(lang, 'contactMessagePlaceholder')}
                  value={cMessage}
                  onInput={(e) => setCMessage(e.currentTarget.value)}
                />
              </div>

              {contactStatus && (
                <div class={`contact-alert contact-alert--${contactStatus.type}`} role="status">
                  {contactStatus.text}
                </div>
              )}

              <button class="btn" type="submit" disabled={sending}>
                {sending ? t(lang, 'contactSending') : t(lang, 'contactSend')}
              </button>
            </form>
          </div>
        </div>
      </section>
    </>
  );
}
