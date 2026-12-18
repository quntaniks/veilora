import { useEffect, useState } from 'react';
import { ArrowUpRight, Users } from 'lucide-react';
import { SITE_CONFIG } from '../config';
import { Footer } from './Footer';
import CountUp from './CountUp';

interface Contributor {
  login: string;
  avatar_url: string;
  type: string;
}

function Branches() {
  return (
    <svg className="vl-branches" viewBox="0 0 340 300" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="2">
        <path d="M0 150H340" />
        <path d="M0 52H75C143 52 140 150 213 150" />
        <path d="M0 248H129C197 248 194 150 267 150" />
        <path d="M0 199H60C98 199 101 150 142 150" />
        {[
          [75, 52],
          [44, 150],
          [142, 150],
          [60, 199],
          [129, 248],
          [267, 150],
        ].map(([cx, cy]) => (
          <circle key={cx} cx={cx} cy={cy} r="6" fill="white" />
        ))}
      </g>
      <circle cx="213" cy="150" r="17" fill="#2684ff" opacity=".12" />
      <circle cx="213" cy="150" r="8" fill="#2684ff" stroke="white" strokeWidth="3" />
    </svg>
  );
}

export function OpenSourceSection({ version, stars }: { version?: string; stars?: number }) {
  const [contributors, setContributors] = useState<Contributor[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch('https://api.github.com/repos/quntaniks/veilora/contributors?per_page=12', {
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : []))
      .then((data) => {
        if (Array.isArray(data))
          setContributors(data.filter((user: Contributor) => user.type === 'User').slice(0, 4));
      })
      .catch(() => {
        /* The contributors link works without the preview. */
      });
    return () => controller.abort();
  }, []);

  return (
    <div className="vl-end">
      <section className="vl-source" aria-labelledby="vl-source-title">
        <div className="vl-source-art" aria-hidden="true">
          <Branches />
          <Branches />
        </div>
        <a
          className={contributors.length ? 'vl-contributors has-names' : 'vl-contributors'}
          href={SITE_CONFIG.githubUrl + '/graphs/contributors'}
        >
          <span className="vl-avatars">
            {contributors.length ? (
              contributors.map((user, i) => (
                <span className="vl-avatar-item" key={user.login}>
                  <img
                    src={user.avatar_url}
                    onError={(e) => {
                      setContributors((list) => list.filter((c) => c.login !== user.login));
                    }}
                    alt=""
                    loading="lazy"
                    width="28"
                    height="28"
                  />
                  <span className="vl-avatar-name-wrap">
                    <span className="vl-avatar-name">
                      {user.login}
                      {i < contributors.length - 1 ? ',' : ''}
                    </span>
                  </span>
                </span>
              ))
            ) : (
              <Users size={18} aria-hidden="true" />
            )}
          </span>
          <span className="vl-contrib-default-wrap">
            <span className="vl-contrib-default">Meet the contributors</span>
          </span>
          <ArrowUpRight size={15} className="vl-contrib-arrow" aria-hidden="true" />
        </a>
        <h2 id="vl-source-title">
          Open source. <em>Built together.</em>
        </h2>
        <p className="vl-copy">
          Veilora builds on <a href="https://github.com/irbis-sh/zen-desktop">Zen</a>. See how it filters
          requests, report a bug, or contribute a change on GitHub.
        </p>
        <div className="vl-actions">
          <a href={SITE_CONFIG.githubUrl} aria-label={stars !== undefined ? `GitHub (${stars} stars)` : 'GitHub'}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 1.27a11 11 0 0 0-3.48 21.46c.55.09.73-.28.73-.55v-1.84c-3.03.64-3.67-1.46-3.67-1.46-.55-1.29-1.28-1.65-1.28-1.65-.92-.65.1-.65.1-.65 1.1 0 1.73 1.1 1.73 1.1.92 1.65 2.57 1.2 3.21.92a2.16 2.16 0 0 1 .64-1.47c-2.47-.27-5.04-1.19-5.04-5.5 0-1.1.46-2.1 1.2-2.84a3.76 3.76 0 0 1 0-2.93s.91-.28 3.11 1.1c1.8-.49 3.7-.49 5.5 0 2.1-1.38 3.02-1.1 3.02-1.1a3.76 3.76 0 0 1 0 2.93c.83.74 1.2 1.74 1.2 2.94 0 4.21-2.57 5.13-5.04 5.4.45.37.82.92.82 2.02v3.03c0 .27.18.64.73.55A11 11 0 0 0 12 1.27" />
            </svg>
            <span>GitHub</span>
            {stars !== undefined && (
              <span className="vl-gh-stars">
                <svg className="vl-gh-star" aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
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
                />
              </span>
            )}
          </a>
          <a href={SITE_CONFIG.githubUrl + '/blob/main/CONTRIBUTING.md'}>
            <Users size={17} aria-hidden="true" />
            Contribute
          </a>
        </div>
      </section>
      <Footer version={version} />
    </div>
  );
}
