export interface DownloadItem {
  os: string;
  arch: string;
  format: string;
  filename: string;
  size: string;
  sha256: string;
  url: string;
  recommended?: boolean;
}

export const SITE_CONFIG = {
  name: 'Veilora',
  version: 'Latest',
  tagline: 'Private network shield & encrypted tunnel suite',
  githubUrl: 'https://github.com/quntaniks/veilora',
  releaseUrl: 'https://github.com/quntaniks/veilora/releases/latest',
  license: 'MIT',
  downloads: [
    {
      os: 'Windows',
      arch: 'x64 (10/11)',
      format: '.exe (Installer)',
      filename: 'Veilora-amd64-installer.exe',
      size: '64 MB',
      sha256: '',
      url: 'https://github.com/quntaniks/veilora/releases/download/latest/Veilora-amd64-installer.exe',
      recommended: true,
    },
    {
      os: 'Windows',
      arch: 'x64 Portable',
      format: '.zip',
      filename: 'Veilora_windows_amd64.zip',
      size: '64 MB',
      sha256: '',
      url: 'https://github.com/quntaniks/veilora/releases/download/latest/Veilora_windows_amd64.zip',
    },
    {
      os: 'Windows',
      arch: 'ARM64 (11)',
      format: '.exe (Installer)',
      filename: 'Veilora-arm64-installer.exe',
      size: '60 MB',
      sha256: '',
      url: 'https://github.com/quntaniks/veilora/releases/download/latest/Veilora-arm64-installer.exe',
    },
    {
      os: 'Windows',
      arch: 'ARM64 Portable',
      format: '.zip',
      filename: 'Veilora_windows_arm64.zip',
      size: '60 MB',
      sha256: '',
      url: 'https://github.com/quntaniks/veilora/releases/download/latest/Veilora_windows_arm64.zip',
    },
    {
      os: 'Android',
      arch: 'Universal (arm64 / x86_64)',
      format: '.apk',
      filename: 'app.apk',
      size: 'See release',
      sha256: '',
      url: 'https://github.com/quntaniks/veilora/releases?q=android-v',
    },
    {
      os: 'Linux',
      arch: 'AMD64',
      format: '.tar.gz',
      filename: 'Veilora_linux_amd64.tar.gz',
      size: '45 MB',
      sha256: '',
      url: 'https://github.com/quntaniks/veilora/releases/download/latest/Veilora_linux_amd64.tar.gz',
    },
    {
      os: 'Linux',
      arch: 'ARM64',
      format: '.tar.gz',
      filename: 'Veilora_linux_arm64.tar.gz',
      size: '44 MB',
      sha256: '',
      url: 'https://github.com/quntaniks/veilora/releases/download/latest/Veilora_linux_arm64.tar.gz',
    },
  ] as DownloadItem[],
  metrics: [
    { value: '352,410', label: 'Loaded Filter Rules', sub: 'Compiled into memory Radix tree' },
    { value: '< 0.4 ms', label: 'Local DNS Latency', sub: 'Sub-millisecond loopback resolver' },
    { value: '940 Mbps', label: 'SoftEther Throughput', sub: 'Layer-2 Ethernet over HTTPS' },
    { value: '0 Bytes', label: 'Outbound Telemetry', sub: '100% on-device & open source' },
  ],
  faqs: [
    { q: 'How does Veilora filter traffic?', a: 'Desktop uses a local proxy. HTTPS inspection requires trusting a local certificate. Android uses a separate DNS blocking mode. Coverage depends on how applications route their traffic.' },
    { q: 'Which VPN engines are available?', a: 'Windows supports OpenVPN and optional SoftEther. Android uses OpenVPN. Relay performance and availability depend on the provider.' },
    { q: 'What information is stored?', a: 'Configuration, profiles and diagnostic data can be stored locally. The request log can include domains. Review exports before sharing.' },
    { q: 'Can I use a browser extension too?', a: 'Yes. Browser extensions can hide page elements while Veilora filters network requests.' },
    { q: 'Where can I download Veilora?', a: 'Use the Windows and Linux release assets or a published Android release containing app.apk. Preview builds are for testing.' },
    { q: 'Where can I find the source?', a: 'Source code and third-party notices are available in the Veilora repository.' }
  ]
};
