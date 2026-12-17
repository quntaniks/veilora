import { useState } from 'react';
import { releases, type Release } from './Downloads';
import { downloads, preferredDownload } from '../config';
import { Button } from './Button';
import { WindowsLogo, LinuxLogo, AndroidLogo, BrowserAdsLogo, ZeroTelemetryLogo } from '../BrandLogos';

export function MorphHero({ release }: { release?: Release }) {
  const [selected, setSelected] = useState(() => preferredDownload(navigator.userAgent));
  const missing = release && !release.assets.some((asset) => asset.name === selected?.file);
  const Logo =
    selected?.os === 'Windows' ? WindowsLogo : selected?.os === 'Android' ? AndroidLogo : LinuxLogo;

  const protocol =
    selected?.os === 'Windows' && selected.label.includes('x64') ? 'SoftEther' : 'OpenVPN';

  return (
    <div className="hero-content">
      <h1
        aria-label={`Veilora${selected ? ' for ' + selected.os : ''} blocks web ads and trackers and routes traffic through ${protocol}.`}
      >
        Veilora
        {selected && (
          <>
            {' '}
            for{' '}
            <span className="inline-morph-chip">
              <b key={selected.os}>
                <i>
                  <Logo />
                </i>
                {selected.os}
              </b>
            </span>
          </>
        )}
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
        <span className="inline-morph-chip">
          <b key={protocol}>
            <i>
              <img alt="" src={'./logos/' + protocol.toLowerCase() + '.png'} />
            </i>
            {protocol}
          </b>
        </span>
      </h1>
      <p>An open-source VPN and ad blocker for Windows, Linux and Android.</p>

      <div id="quick-download">
        <div>
          <select
            aria-label="Operating system and package"
            value={selected?.file ?? ''}
            onChange={(event) => setSelected(downloads.find((item) => item.file === event.target.value))}
          >
            {!selected && (
              <option value="" disabled>
                Choose your platform
              </option>
            )}
            {downloads.map((item) => (
              <option key={item.file} value={item.file}>
                {item.label}
              </option>
            ))}
          </select>
          {selected && (
            <Button size="lg" href={missing ? releases : selected.url} icon={<Logo />}>
              {missing
                ? 'Check releases'
                : selected.os === 'Android'
                  ? 'Download APK'
                  : 'Download for ' + selected.os}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
