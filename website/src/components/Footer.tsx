import { SITE_CONFIG } from '../config';

const repo = SITE_CONFIG.githubUrl;
const groups = {
  Product: [
    ['Ad Shield', '#ad-blocker'],
    ['VPN demo', '#exit-nodes'],
    ['Downloads', '#downloads'],
  ],
  Community: [
    ['Releases', repo + '/releases'],
    ['Report a bug', repo + '/issues/new'],
    ['Contribute', repo + '/blob/main/CONTRIBUTING.md'],
  ],
  Project: [
    ['Privacy', '#privacy'],
    ['Security policy', repo + '/blob/main/SECURITY.md'],
    ['License', repo + '/blob/main/LICENSE'],
    ['Third-party notices', repo + '/blob/main/COPYING.md'],
  ],
};

export function Footer({ version }: { version?: string }) {
  return (
    <footer className="vl-footer vl-wrap">
      <div>
        <a href="#" className="vl-brand">
          <img src="./veilora.png" width="34" height="34" alt="" />
          Veilora
        </a>
        <p>Open-source ad blocking and VPN for Windows, Linux and Android.</p>
        <a href={repo + '/releases/tag/latest'}>{version || 'Release notes'} ↗</a>
      </div>
      {Object.entries(groups).map(([name, links]) => (
        <nav key={name} aria-label={name}>
          <h3>{name}</h3>
          {links.map(([label, url]) => (
            <a key={url} href={url}>
              {label}
            </a>
          ))}
        </nav>
      ))}
      <div className="endline">
        <span>Veilora · Built on Zen</span>
        <a href="#">Back to top ↑</a>
      </div>
      <div className="watermark" aria-hidden="true">
        Veilora
      </div>
    </footer>
  );
}
