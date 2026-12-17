import { useEffect, useState } from 'react';
import { ArrowUpRight, Code2, Users } from 'lucide-react';
import { SITE_CONFIG } from '../config';
import { Footer } from './Footer';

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

export function OpenSourceSection({ version }: { version?: string }) {
  const [stars, setStars] = useState<number>();
  const [contributors, setContributors] = useState<Contributor[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch('https://api.github.com/repos/quntaniks/veilora', { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.stargazers_count === 'number') setStars(data.stargazers_count);
      })
      .catch(() => {});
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
        <a className="vl-contributors" href={SITE_CONFIG.githubUrl + '/graphs/contributors'}>
          <span className="vl-avatars">
            {contributors.length ? (
              contributors.map((user) => (
                <img
                  key={user.login}
                  src={user.avatar_url}
                  onError={(e) => {
                    setContributors((list) => list.filter((c) => c.login !== user.login));
                  }}
                  alt=""
                  loading="lazy"
                  width="29"
                  height="29"
                />
              ))
            ) : (
              <Users size={18} aria-hidden="true" />
            )}
          </span>
          Meet the contributors <ArrowUpRight size={15} aria-hidden="true" />
        </a>
        <h2 id="vl-source-title">
          Open source. <em>Built together.</em>
        </h2>
        <p className="vl-copy">
          Veilora builds on <a href="https://github.com/irbis-sh/zen-desktop">Zen</a>. See how it filters
          requests, report a bug, or contribute a change on GitHub.
        </p>
        <div className="vl-actions">
          <a href={SITE_CONFIG.githubUrl}>
            <Code2 size={19} aria-hidden="true" />
            GitHub {stars !== undefined && `· ★ ${stars}`}
          </a>
          <a href={SITE_CONFIG.githubUrl + '/blob/main/CONTRIBUTING.md'}>
            <ArrowUpRight size={17} aria-hidden="true" />
            Contribute
          </a>
        </div>
      </section>
      <Footer version={version} />
    </div>
  );
}
