import { useEffect } from 'preact/hooks';
import { Link } from '../lib/router.jsx';
import { t } from '../lib/i18n.js';

export function NotFoundPage({ lang }) {
  useEffect(() => {
    document.title = t(lang, 'notFound');
  }, [lang]);

  return (
    <section class="not-found">
      <div>
        <h1>{t(lang, 'notFound')}</h1>
        <p>{t(lang, 'notFoundDetail')}</p>
        <Link class="btn" href="/">
          {t(lang, 'backHome')}
        </Link>
      </div>
    </section>
  );
}
