import React, { useEffect, useState } from 'react';
import { TextMorph } from 'torph/react';
import { downloads, preferredDownload } from '../config';
import { Button } from './Button';
import {
  WindowsLogo,
  LinuxLogo,
  AndroidLogo,
  SpotifyLogo,
  YouTubeLogo,
  SlackLogo,
  BrowserAdsLogo,
  ZeroTelemetryLogo
} from '../BrandLogos';

interface MorphItem {
  label: string;
  icon: React.ReactNode;
}

const PLATFORMS: MorphItem[] = [
  {
    label: 'Windows',
    icon: <WindowsLogo style={{ width: '22px', height: '22px' }} />
  },
  {
    label: 'Android',
    icon: <AndroidLogo style={{ width: '22px', height: '22px' }} />
  },
  {
    label: 'Linux',
    icon: <LinuxLogo style={{ width: '22px', height: '22px' }} />
  }
];

const TARGETS: MorphItem[] = [
  {
    label: 'YouTube Ads',
    icon: <YouTubeLogo style={{ width: '22px', height: '22px' }} />
  },
  {
    label: 'Browser Ads',
    icon: <BrowserAdsLogo style={{ width: '22px', height: '22px' }} />
  },
  {
    label: 'Spotify Audio Ads',
    icon: <SpotifyLogo style={{ width: '22px', height: '22px' }} />
  },
  {
    label: 'Slack Tracking',
    icon: <SlackLogo style={{ width: '22px', height: '22px' }} />
  }
];

const PROTOCOLS: MorphItem[] = [
  {
    label: 'SoftEther',
    icon: <img src="./logos/softether.png" alt="SoftEther" style={{ width: '22px', height: '22px', objectFit: 'contain' }} />
  },
  {
    label: 'OpenVPN',
    icon: <img src="./logos/openvpn.png" alt="OpenVPN" style={{ width: '22px', height: '22px', objectFit: 'contain' }} />
  },
  {
    label: 'WireGuard',
    icon: <img src="./logos/wireguard.png" alt="WireGuard" style={{ width: '22px', height: '22px', objectFit: 'contain' }} />
  },
  {
    label: 'Zero Logs',
    icon: <ZeroTelemetryLogo style={{ width: '22px', height: '22px' }} />
  }
];

interface InlineChipProps {
  item: MorphItem;
}

const InlineChip: React.FC<InlineChipProps> = ({ item }) => {
  return (
    <span
      className="inline-morph-chip"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        backgroundColor: '#E5E5EA', // Apple System Gray
        borderRadius: '9999px',
        padding: '4px 14px 4px 4px', // Equal 4px space on top, bottom, and left
        verticalAlign: 'middle',
        margin: '0 4px',
        lineHeight: 1,
        transition: 'all 0.2s ease',
      }}
    >
      {/* Icon Badge - Equal spacing on top, bottom, and left */}
      <span
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '36px',
          height: '36px',
          borderRadius: '50%',
          backgroundColor: '#ffffff',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
          flexShrink: 0,
        }}
      >
        {item.icon}
      </span>

      {/* Morphing Label using Torph */}
      <span
        style={{
          fontWeight: 600,
          color: '#1c1c1e',
          whiteSpace: 'nowrap',
          fontSize: '0.82em',
          lineHeight: 1,
          display: 'inline-flex',
          alignItems: 'center',
        }}
      >
        <TextMorph ease={{ stiffness: 220, damping: 22 }}>
          {item.label}
        </TextMorph>
      </span>
    </span>
  );
};

export const MorphHero: React.FC = () => {
  const [selected, setSelected] = useState(() => preferredDownload(navigator.userAgent));
  const Logo = selected?.os === 'Windows' ? WindowsLogo : selected?.os === 'Android' ? AndroidLogo : LinuxLogo;
  const [platformIndex, setPlatformIndex] = useState(0);
  const [targetIndex, setTargetIndex] = useState(0);
  const [protocolIndex, setProtocolIndex] = useState(0);

  // Staggered transitions with brisk, engaging cadence
  useEffect(() => {
    const t1 = setInterval(() => {
      setPlatformIndex((prev) => (prev + 1) % PLATFORMS.length);
    }, 2800);

    const t2 = setInterval(() => {
      setTargetIndex((prev) => (prev + 1) % TARGETS.length);
    }, 2400);

    const t3 = setInterval(() => {
      setProtocolIndex((prev) => (prev + 1) % PROTOCOLS.length);
    }, 3200);

    return () => {
      clearInterval(t1);
      clearInterval(t2);
      clearInterval(t3);
    };
  }, []);

  return (
    <div
      style={{
        position: 'relative',
        zIndex: 1,
        width: '100%',
        maxWidth: '1160px',
        margin: '0 auto',
        padding: '56px 24px 40px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
      }}
    >
      {/* Hero Typography Sentence with Inline Torph Chips */}
      <h1
          style={{
            fontSize: 'clamp(28px, 3.6vw, 48px)',
            fontWeight: 500,
            lineHeight: 1.35,
            color: '#0f172a',
            letterSpacing: '-0.02em',
            margin: 0,
            maxWidth: '980px',
          }}
        >
          A private shield for{' '}
          <InlineChip item={PLATFORMS[platformIndex]} />
          {', '}
          <br style={{ display: 'none' }} className="responsive-br" />
          blocks{' '}
          <InlineChip item={TARGETS[targetIndex]} />
          {', and routes '}
          <br style={{ display: 'none' }} className="responsive-br" />
          encrypted traffic with{' '}
          <InlineChip item={PROTOCOLS[protocolIndex]} />
          {'.'}
        </h1>

        {/* Concise Description */}
        <p
          style={{
            fontSize: 'clamp(16px, 1.5vw, 19px)',
            lineHeight: 1.55,
            color: '#6e6e73',
            maxWidth: '640px',
            margin: '24px auto 32px',
            fontWeight: 400,
            letterSpacing: '-0.01em',
          }}
        >
          Veilora is a lightweight, open-source privacy client that stops ads, telemetry, and trackers at the DNS layer, with built-in encrypted VPN tunneling.
        </p>

        <div id="downloads"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: '12px',
            }}
          >
            <select
              aria-label="Operating system and package"
              value={selected?.file ?? ''}
              onChange={event => setSelected(downloads.find(item => item.file === event.target.value))}
              style={{ background: '#f5f5f7', color: '#252528', border: '1px solid #d2d2d7',
                borderRadius: 24, padding: '12px 16px', fontSize: 15, maxWidth: '100%' }}
            >
              {!selected && <option value="" disabled>Choose your platform</option>}
              {downloads.map(item => <option key={item.file} value={item.file}>{item.label}</option>)}
            </select>
            {selected && (
              <Button size="lg" href={selected.url}
                icon={<Logo style={{ width: 18, height: 18 }} />}>
                {selected.os === 'Android' ? 'Download APK' : 'Download for ' + selected.os}
              </Button>
            )}
          </div>
          <span
            style={{
              fontSize: '12px',
              color: '#86868b',
              fontWeight: 400,
              letterSpacing: '-0.005em',
            }}
          >
            Windows 10 / 11 · Linux · Android 7.0+ APK · Free & Open Source
          </span>
        </div>
    </div>
  );
};
