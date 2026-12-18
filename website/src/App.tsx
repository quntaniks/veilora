import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { SITE_CONFIG } from './config';
import CountUp from './components/CountUp';
import { RelayArtwork } from './components/RelayArtwork';
import { MorphHero } from './components/MorphHero';
import { AboutSection } from './components/AboutSection';
import { VpnMapSection } from './components/VpnMapSection';
import { OpenSourceSection } from './components/OpenSourceSection';
import { Product, Comparison, Features, Privacy } from './components/Product';
import { Downloads, useRelease } from './components/Downloads';
import '@fontsource-variable/geist/index.css';
import './showcase.css';
import './landing.css';
import './features.css';
import './story.css';
import './interactions.css';
import { Selection } from './components/Selection';
import { Agentation } from 'agentation';
import AnimatedContent from './components/AnimatedContent';

const links = [
  ['ad-blocker', 'Features'],
  ['about', 'Android'],
  ['exit-nodes', 'VPN network'],
  ['privacy', 'Privacy'],
];
function Navigation({ stars }: { stars?: number }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia('(min-width: 951px)');
    const close = () => setOpen(false);
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('.mast')) close();
    };
    desktop.addEventListener('change', close);
    document.addEventListener('pointerdown', outside);
    return () => {
      desktop.removeEventListener('change', close);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);
  const [preview, setPreview] = useState('');
  function closeMenu() {
    setPreview('');
    setOpen(false);
  }
  const [active, setActive] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const sections = links.map(([id]) => document.getElementById(id)!);
    let lastY = window.scrollY;
    function scroll() {
      const y = window.scrollY;
      setScrolled(y > 24);
      if (y <= 120 || y < lastY - 4) setHidden(false);
      else if (y > lastY + 4) setHidden(true);
      lastY = y;
      const current = sections.filter((el) => el.getBoundingClientRect().top <= 145).pop();
      const bottom = current?.id === 'ad-blocker' ? document.getElementById('features') : current;
      setActive(current && bottom && bottom.getBoundingClientRect().bottom > 105 ? current.id : '');
    }
    scroll();
    window.addEventListener('scroll', scroll, { passive: true });
    return () => window.removeEventListener('scroll', scroll);
  }, []);
  return (
    <header
      className={`mast${scrolled ? ' scrolled' : ''}${open ? ' open' : ''}${hidden && !open ? ' hidden' : ''}`}
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          setOpen(false);
          document.getElementById('menu-btn')?.focus();
        }
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <div className="vl-wrap">
        <a className="vl-brand" href="#" onClick={closeMenu}>
          <img src="./veilora.png" alt="" width="32" />
          Veilora
        </a>
        <button
          id="menu-btn"
          aria-label="Toggle navigation"
          aria-expanded={open}
          aria-controls="links"
          onClick={() => {
            setPreview('');
            setOpen(!open);
          }}
        >
          <span className="menu-icon" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </button>
        <nav
          onPointerLeave={() => setPreview('')}
          onBlur={(e) => {
            setPreview('');
            if (
              e.relatedTarget &&
              !e.currentTarget.contains(e.relatedTarget) &&
              e.relatedTarget.id !== 'menu-btn'
            )
              setOpen(false);
          }}
          aria-label="Main navigation"
          id="links"
          className={open ? 'expanded' : ''}
        >
          <div className="nav-inner">
            {links.map(([id, name]) => (
              <a
                key={id}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') setPreview(id);
                }}
                onFocus={() => setPreview(id)}
                aria-current={active === id ? 'location' : undefined}
                href={'#' + id}
                onClick={closeMenu}
              >
                {(preview || active) === id && <Selection />}
                {name}
              </a>
            ))}
          </div>
        </nav>
        <div className="mast-actions">
          <a
            className="mast-gh"
            href={SITE_CONFIG.githubUrl}
            target="_blank"
            rel="noreferrer noopener"
            aria-label="GitHub"
            onClick={closeMenu}
          >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 1.27a11 11 0 0 0-3.48 21.46c.55.09.73-.28.73-.55v-1.84c-3.03.64-3.67-1.46-3.67-1.46-.55-1.29-1.28-1.65-1.28-1.65-.92-.65.1-.65.1-.65 1.1 0 1.73 1.1 1.73 1.1.92 1.65 2.57 1.2 3.21.92a2.16 2.16 0 0 1 .64-1.47c-2.47-.27-5.04-1.19-5.04-5.5 0-1.1.46-2.1 1.2-2.84a3.76 3.76 0 0 1 0-2.93s.91-.28 3.11 1.1c1.8-.49 3.7-.49 5.5 0 2.1-1.38 3.02-1.1 3.02-1.1a3.76 3.76 0 0 1 0 2.93c.83.74 1.2 1.74 1.2 2.94 0 4.21-2.57 5.13-5.04 5.4.45.37.82.92.82 2.02v3.03c0 .27.18.64.73.55A11 11 0 0 0 12 1.27" />
            </svg>
            <span>GitHub</span>
            {stars !== undefined && (
              <span className="mast-gh-stars">
                <svg
                  className="mast-gh-star"
                  aria-hidden="true"
                  fill="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    clipRule="evenodd"
                    d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z"
                    fillRule="evenodd"
                  />
                </svg>
                <CountUp
                  from={0}
                  to={stars}
                  mode="count"
                  easing="easeOut"
                  format="standard"
                  separator=","
                  duration={0.8}
                  trigger="view"
                  className="mast-gh-count"
                />
              </span>
            )}
          </a>
          <a className="solid" href="#downloads" onClick={closeMenu}>
            <Download size={16} aria-hidden="true" />
            Download
          </a>
        </div>
      </div>
    </header>
  );
}

export function App() {
  const release = useRelease();
  const [stars, setStars] = useState<number>();
  useEffect(() => {
    const controller = new AbortController();
    fetch('https://api.github.com/repos/quntaniks/veilora', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (typeof data?.stargazers_count === 'number') setStars(data.stargazers_count);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    // React mounts the sections after the browser's first fragment lookup.
    const target = document.getElementById(window.location.hash.slice(1));
    if (target) target.scrollIntoView({ behavior: 'instant' });
  }, []);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = document.querySelector('main');
    if (!el) return;
    let pull = 0;
    let timer: number | undefined;
    let touchY = 0;
    const damp = (raw: number) => Math.sign(raw) * 36 * (1 - Math.exp(-Math.abs(raw) / 200));
    const snapBack = () => {
      pull = 0;
      el.style.transition = 'transform 0.36s cubic-bezier(0.23, 1, 0.32, 1)';
      el.style.transform = '';
    };
    const apply = (raw: number) => {
      el.style.transition = 'none';
      el.style.transform = `translate3d(0, ${damp(raw).toFixed(1)}px, 0)`;
    };
    const onWheel = (e: WheelEvent) => {
      const y = window.scrollY;
      const maxY = document.documentElement.scrollHeight - window.innerHeight;
      const atTop = y <= 0 && e.deltaY < 0;
      const atBottom = y >= maxY - 1 && e.deltaY > 0;
      if (!atTop && !atBottom) {
        if (pull !== 0) snapBack();
        return;
      }
      pull += -e.deltaY * 0.45;
      apply(pull);
      window.clearTimeout(timer);
      timer = window.setTimeout(snapBack, 110);
    };
    const onTouchStart = (e: TouchEvent) => {
      touchY = e.touches[0].clientY;
    };
    const onTouchMove = (e: TouchEvent) => {
      const dy = e.touches[0].clientY - touchY;
      const y = window.scrollY;
      const maxY = document.documentElement.scrollHeight - window.innerHeight;
      if ((y <= 0 && dy > 0) || (y >= maxY - 1 && dy < 0)) {
        pull = dy;
        apply(pull);
      }
    };
    const onTouchEnd = () => {
      if (pull !== 0) snapBack();
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      el.style.transition = '';
      el.style.transform = '';
    };
  }, []);
  return (
    <>
      <Navigation stars={stars} />
      <main>
        <section className="intro">
          <div className="hero-frame">
            <RelayArtwork />
            <MorphHero release={release} />
          </div>
          <AnimatedContent distance={26} duration={0.48} threshold={0.08}>
            <Product />
          </AnimatedContent>
        </section>
        <div className="vl-story">
          <div id="ad-blocker">
            <AnimatedContent distance={26} duration={0.45} threshold={0.1}>
              <Comparison />
            </AnimatedContent>
          </div>
          <div className="demo-stage">
            <AnimatedContent distance={26} duration={0.45} stagger={0.07} threshold={0.1}>
              <div className="vl-wrap stage-heading">
                <h2>
                  What gets through.
                  <br />
                  <em>Where it goes.</em>
                </h2>
                <p>Try the controls here. Your device settings stay the same.</p>
              </div>
              <Features />
            </AnimatedContent>
          </div>
          <AnimatedContent tilt distance={44} duration={0.55} threshold={0.12}>
            <div id="about">
              <AboutSection release={release} />
            </div>
          </AnimatedContent>
          <div id="exit-nodes">
            <AnimatedContent distance={26} duration={0.45} threshold={0.1}>
              <VpnMapSection />
            </AnimatedContent>
          </div>
          <Privacy />
          <Downloads release={release} />
          <div id="opensource">
            <AnimatedContent distance={26} duration={0.45} threshold={0.1}>
              <OpenSourceSection version={release?.name} stars={stars} />
            </AnimatedContent>
          </div>
        </div>
      </main>
      {import.meta.env.DEV && <Agentation />}
    </>
  );
}
