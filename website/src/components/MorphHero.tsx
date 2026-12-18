import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { releases, type Release } from './Downloads';
import { downloads } from '../config';
import { Button } from './Button';
import { WindowsLogo, AndroidLogo, BrowserAdsLogo, ZeroTelemetryLogo } from '../BrandLogos';

const windowsDownloads = downloads.filter((item) => item.os === 'Windows');
const androidDownload = downloads.find((item) => item.os === 'Android')!;

export function MorphHero({ release }: { release?: Release }) {
  const [selectedWin, setSelectedWin] = useState(windowsDownloads[0]);
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  const winMissing = (file: string) =>
    release && !release.assets.some((asset) => asset.name === file);
  const androidMissing =
    release && !release.assets.some((asset) => asset.name === androidDownload.file);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !dropdownRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="hero-content">
      <h1
        aria-label="Veilora for Windows and Android blocks web ads and trackers and routes traffic through SoftEther and OpenVPN."
      >
        Veilora for{' '}
        <span className="inline-morph-chip rotating-target rotating-platform">
          <b>
            <i>
              <WindowsLogo />
            </i>
            Windows
          </b>
          <b>
            <i>
              <AndroidLogo />
            </i>
            Android
          </b>
        </span>
        <br />
        blocks{' '}
        <span className="inline-morph-chip rotating-target">
          <b>
            <i>
              <BrowserAdsLogo />
            </i>
            Web ads
          </b>
          <b>
            <i>
              <ZeroTelemetryLogo />
            </i>
            Trackers
          </b>
        </span>{' '}
        and routes
        <br />
        traffic through{' '}
        <span className="inline-morph-chip rotating-target rotating-protocol">
          <b>
            <i>
              <img alt="" src="./logos/softether.png" />
            </i>
            SoftEther
          </b>
          <b>
            <i>
              <img alt="" src="./logos/openvpn.png" />
            </i>
            OpenVPN
          </b>
        </span>
      </h1>
      <p>An open-source VPN and ad blocker for Windows, Linux and Android.</p>

      <div id="quick-download">
        <div>
          <div className="win-dropdown" ref={dropdownRef}>
            <button
              type="button"
              className="win-dropdown-trigger"
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={() => setOpen((prev) => !prev)}
            >
              <WindowsLogo className="win-dropdown-logo" />
              <span>{selectedWin.label}</span>
              <ChevronDown
                size={16}
                aria-hidden="true"
                className={open ? 'win-chevron open' : 'win-chevron'}
              />
            </button>
            <AnimatePresence>
              {open && (
                <motion.div
                  role="menu"
                  aria-label="Windows downloads"
                  className="win-dropdown-menu"
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                  style={{ transformOrigin: 'top center' }}
                >
                  {windowsDownloads.map((item) => {
                    const isSelected = item.file === selectedWin.file;
                    return (
                      <a
                        key={item.file}
                        role="menuitem"
                        href={winMissing(item.file) ? releases : item.url}
                        className={isSelected ? 'win-dropdown-item selected' : 'win-dropdown-item'}
                        onClick={() => {
                          setSelectedWin(item);
                          setOpen(false);
                        }}
                      >
                        <WindowsLogo className="win-dropdown-logo" />
                        <span>{item.label}</span>
                        {isSelected && <Check size={15} aria-hidden="true" className="win-check" />}
                      </a>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <Button
            size="lg"
            href={androidMissing ? releases : androidDownload.url}
            icon={<img alt="" src="./logos/android-button.png" />}
          >
            {androidMissing ? 'Check releases' : 'Download for Android'}
          </Button>
        </div>
      </div>
    </div>
  );
}
