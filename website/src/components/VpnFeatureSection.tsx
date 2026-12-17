import { useState } from 'react';
import { Plus } from 'lucide-react';
import { SITE_CONFIG } from '../config';

const questions = [
  {
    q: 'Which VPN protocol should I use?',
    a: 'Start with OpenVPN on Windows, Linux or Android. Windows also supports SoftEther when its runtime is available.',
  },
  {
    q: 'Can I use my own server?',
    a: 'Yes. In the Android Servers tab, import a self-contained .ovpn profile with an inline CA certificate. Profiles that require a username and password are unsupported.',
  },
  {
    q: 'Where do the public servers come from?',
    a: 'Veilora uses the VPN Gate directory. Volunteers run the relays, so availability, speed and logging policies vary. Check the operator details before connecting.',
  },
  SITE_CONFIG.faqs[0],
  {
    q: 'Why does Windows ask for permission?',
    a: 'Veilora needs administrator access to configure the VPN network adapter. Check the file and its source before approving the Windows prompt.',
  },
  {
    q: 'What if the VPN won’t connect?',
    a: 'Refresh the server list and try another relay. On Android, allow the VPN permission and check for another active VPN. On Windows, check that the adapter setup completed.',
  },
  {
    q: 'Which Linux download do I need?',
    a: 'Run uname -m in a terminal. Choose x64 for x86_64 or ARM64 for aarch64, then extract the tar.gz archive.',
  },
  {
    q: 'How do I install an update?',
    a: 'On Windows, check for updates in Settings. On Android, install the latest signed APK. If you’re switching from an older debug build, back up your profiles before removing it.',
  },
];

export function VpnFeatureSection() {
  const [query, setQuery] = useState('');
  const matches = questions.filter(({ q, a }) =>
    (q + ' ' + a).toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <section className="vl-help vl-wrap" aria-labelledby="vl-help-heading">
      <div>
        <p className="vl-kicker">Getting started</p>
        <h2 id="vl-help-heading">
          Before you <br />
          connect.
        </h2>
        <a href={SITE_CONFIG.githubUrl + '#readme'}>Read the setup guide ↗</a>
      </div>
      <div>
        <input
          type="search"
          value={query}
          aria-label="Search setup questions"
          placeholder="Search setup questions"
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="help-topics" role="group" aria-label="Filter questions by platform">
          {['All', 'Windows', 'Android', 'Linux'].map((label) => {
            const value = label === 'All' ? '' : label;
            const active = query.trim().toLowerCase() === value.toLowerCase();
            return (
              <button key={label} aria-pressed={active} onClick={() => setQuery(active ? '' : value)}>
                {label}
              </button>
            );
          })}
        </div>
        {!matches.length && <p role="status">No matching questions. Try “Windows” or “VPN”.</p>}
        {matches.map(({ q, a }, i) => (
          <details key={q + Boolean(query.trim())} open={!!query.trim() || i === 0}>
            <summary>
              {q}
              <Plus size={21} />
            </summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
