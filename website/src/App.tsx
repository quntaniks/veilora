import { useEffect, useState } from 'react';
import { ArrowDown, Menu, X } from 'lucide-react';
import { SITE_CONFIG } from './config';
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

const links = [
  ['ad-blocker', 'Features'],
  ['about', 'Android'],
  ['exit-nodes', 'VPN network'],
  ['privacy', 'Privacy'],
];
function Navigation() {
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
  useEffect(() => {
    const sections = links.map(([id]) => document.getElementById(id)!);
    function scroll() {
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
      className="mast"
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
          {open ? <X /> : <Menu />}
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
          <a
            href={SITE_CONFIG.githubUrl}
            onPointerEnter={() => setPreview('github')}
            onFocus={() => setPreview('github')}
          >
            {preview === 'github' && <Selection />}GitHub ↗
          </a>
        </nav>
        <a className="solid" href="#downloads" onClick={closeMenu}>
          Download <ArrowDown size={15} />
        </a>
      </div>
    </header>
  );
}

export function App() {
  const release = useRelease();
  useEffect(() => {
    // React mounts the sections after the browser's first fragment lookup.
    const target = document.getElementById(window.location.hash.slice(1));
    if (target) target.scrollIntoView({ behavior: 'instant' });
  }, []);
  return (
    <>
      <Navigation />
      <main>
        <section className="intro">
          <div className="hero-frame">
            <RelayArtwork />
            <MorphHero release={release} />
          </div>
          <Product />
        </section>
        <div className="vl-story">
          <div id="ad-blocker">
            <Comparison />
          </div>
          <div className="demo-stage">
            <div className="vl-wrap stage-heading">
              <h2>
                What gets through.
                <br />
                <em>Where it goes.</em>
              </h2>
              <p>Try the controls here. Your device settings stay the same.</p>
            </div>
            <Features />
          </div>
          <div id="about">
            <AboutSection release={release} />
          </div>
          <div id="exit-nodes">
            <VpnMapSection />
          </div>
          <Privacy />
          <Downloads release={release} />
          <div id="opensource">
            <OpenSourceSection version={release?.name} />
          </div>
        </div>
      </main>
    </>
  );
}
