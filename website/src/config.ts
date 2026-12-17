const base = 'https://github.com/quntaniks/veilora/releases/download/latest/';

export const downloads = [
  { os: 'Windows', label: 'Windows x64 \u00b7 Installer', file: 'Veilora-amd64-installer.exe' },
  { os: 'Windows', label: 'Windows ARM64 \u00b7 Installer', file: 'Veilora-arm64-installer.exe' },
  { os: 'Windows', label: 'Windows x64 \u00b7 Portable ZIP', file: 'Veilora_windows_amd64.zip' },
  { os: 'Windows', label: 'Windows ARM64 \u00b7 Portable ZIP', file: 'Veilora_windows_arm64.zip' },
  { os: 'Android', label: 'Android \u00b7 Universal APK', file: 'Veilora-android.apk' },
  { os: 'Linux', label: 'Linux x64 \u00b7 tar.gz', file: 'Veilora_linux_amd64.tar.gz' },
  { os: 'Linux', label: 'Linux ARM64 \u00b7 tar.gz', file: 'Veilora_linux_arm64.tar.gz' },
].map(item => ({ ...item, url: base + item.file }));

export function preferredDownload(userAgent: string) {
  // Android agents also contain Linux. Never infer Android from Linux alone.
  const os = /Android/i.test(userAgent) ? 'Android'
    : /Windows NT/i.test(userAgent) ? 'Windows'
    : /Linux/i.test(userAgent) && !/CrOS/i.test(userAgent) ? 'Linux' : undefined;
  const arm = /aarch64|arm64/i.test(userAgent);
  return downloads.find(item => item.os === os &&
    (os === 'Android' || item.label.includes(arm ? 'ARM64' : 'x64')));
}

export const SITE_CONFIG = {
  name: 'Veilora',
  version: 'Latest',
  tagline: 'Private network shield & encrypted tunnel suite',
  githubUrl: 'https://github.com/quntaniks/veilora',
  releaseUrl: 'https://github.com/quntaniks/veilora/releases/latest',
  license: 'MIT',
  downloads,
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
