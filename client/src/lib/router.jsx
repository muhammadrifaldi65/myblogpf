import { useEffect, useState } from 'preact/hooks';

const listeners = new Set();

function emit() {
  const next = {
    pathname: window.location.pathname,
    search: window.location.search,
    hash: window.location.hash
  };
  listeners.forEach((fn) => fn(next));
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', emit);
}

export function navigate(to, { replace = false } = {}) {
  if (typeof window === 'undefined') return;
  const target = new URL(to, window.location.origin);
  if (target.origin !== window.location.origin) {
    window.location.href = to;
    return;
  }

  const samePath = target.pathname === window.location.pathname && target.search === window.location.search;
  if (!samePath) {
    window.history[replace ? 'replaceState' : 'pushState']({}, '', target.pathname + target.search + target.hash);
    emit();
  } else if (target.hash !== window.location.hash) {
    window.history.replaceState({}, '', target.pathname + target.search + target.hash);
    emit();
  }

  if (target.hash) {
    const id = target.hash.slice(1);
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  } else if (!samePath) {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

export function useLocation() {
  const [loc, setLoc] = useState(() => ({
    pathname: window.location.pathname,
    search: window.location.search,
    hash: window.location.hash
  }));

  useEffect(() => {
    listeners.add(setLoc);
    return () => listeners.delete(setLoc);
  }, []);

  return loc;
}

export function Link({ href, onClick, ...props }) {
  function handleClick(e) {
    if (onClick) onClick(e);
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      props.target === '_blank'
    ) {
      return;
    }
    if (!href || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('tel:')) {
      return;
    }
    e.preventDefault();
    navigate(href);
  }

  return <a href={href} onClick={handleClick} {...props} />;
}
