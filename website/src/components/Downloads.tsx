import { useEffect, useState } from 'react';
import { ArrowDownToLine } from 'lucide-react';
import { downloads, preferredDownload, SITE_CONFIG } from '../config';
import { WindowsLogo, AndroidLogo, LinuxLogo } from '../BrandLogos';
import AnimatedContent from './AnimatedContent';

export type Release = { name: string; assets: { name: string; size: number; updated_at: string }[] };
export function useRelease() {
  const [release, setRelease] = useState<Release>();
  useEffect(() => {
    const controller = new AbortController();
    fetch('https://api.github.com/repos/quntaniks/veilora/releases/tags/latest', {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.tag_name === 'latest' && Array.isArray(data.assets)) setRelease(data);
      })
      .catch(() => {
        /* Keep the stable download links if GitHub is unavailable. */
      });
    return () => controller.abort();
  }, []);
  return release;
}
const logos = { Windows: WindowsLogo, Android: AndroidLogo, Linux: LinuxLogo };
const preferred = preferredDownload(navigator.userAgent);
export const releases = SITE_CONFIG.githubUrl + '/releases/tag/latest';

function Package({ os, release }: { os: keyof typeof logos; release?: Release }) {
  const choices = downloads.filter((d) => d.os === os);
  const [choice, setChoice] = useState(preferred?.os === os ? preferred : choices[0]);
  const asset = release?.assets.find((a) => a.name === choice.file);
  const Logo = logos[os];
  return (
    <article className={preferred?.os === os ? 'suggested' : ''}>
      {preferred?.os === os && <span className="platform-match">For your device</span>}
      <Logo style={{ width: 34, height: 34 }} />
      <h3>{os}</h3>
      {choices.length > 1 ? (
        <select
          aria-label={os + ' package'}
          value={choice.file}
          onChange={(e) => setChoice(choices.find((c) => c.file === e.target.value)!)}
        >
          {choices.map((c) => (
            <option key={c.file} value={c.file}>
              {c.label.slice(os.length + 1)}
            </option>
          ))}
        </select>
      ) : (
        <div>Universal APK</div>
      )}
      <a
        className="solid"
        aria-label={release && !asset ? 'Check releases for ' + os : 'Download ' + choice.label}
        href={release && !asset ? releases : choice.url}
      >
        {release && !asset ? 'Check releases' : 'Download'} <ArrowDownToLine size={16} />
      </a>
      <small>
        {asset
          ? (asset.size / 1048576).toFixed(1) +
            ' MB · ' +
            new Date(asset.updated_at).toLocaleDateString()
          : release
            ? 'Package unavailable'
            : 'See release notes for details'}
      </small>
    </article>
  );
}

export function Downloads({ release }: { release?: Release }) {
  return (
    <section id="downloads" className="packages vl-wrap">
      <h2>
        Get <em>Veilora.</em>
      </h2>
      <div>
        <AnimatedContent distance={24} duration={0.45} stagger={0.07} threshold={0.12}>
          {(Object.keys(logos) as (keyof typeof logos)[]).map((os) => (
            <Package key={os} os={os} release={release} />
          ))}
        </AnimatedContent>
      </div>
      <p>
        <a href={releases}>{release?.name || 'Latest release'} ↗</a>
        {(!release || release.assets.some((a) => a.name === 'SHA256SUMS.txt')) && (
          <a href={SITE_CONFIG.githubUrl + '/releases/download/latest/SHA256SUMS.txt'}>
            SHA-256 checksums ↓
          </a>
        )}
      </p>
    </section>
  );
}
