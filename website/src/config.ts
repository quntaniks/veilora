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
      url: 'https://github.com/quntaniks/veilora/releases/latest/download/Veilora-amd64-installer.exe',
      recommended: true,
    },
    {
      os: 'Windows',
      arch: 'x64 Portable',
      format: '.zip',
      filename: 'Veilora_windows_amd64.zip',
      size: '64 MB',
      sha256: '',
      url: 'https://github.com/quntaniks/veilora/releases/latest/download/Veilora_windows_amd64.zip',
    },
    {
      os: 'Windows',
      arch: 'ARM64 (11)',
      format: '.exe (Installer)',
      filename: 'Veilora-arm64-installer.exe',
      size: '60 MB',
      sha256: '',
      url: 'https://github.com/quntaniks/veilora/releases/latest/download/Veilora-arm64-installer.exe',
    },
    {
      os: 'Windows',
      arch: 'ARM64 Portable',
      format: '.zip',
      filename: 'Veilora_windows_arm64.zip',
      size: '60 MB',
      sha256: '',
      url: 'https://github.com/quntaniks/veilora/releases/latest/download/Veilora_windows_arm64.zip',
    },
    {
      os: 'Android',
      arch: 'Universal (arm64 / x86_64)',
      format: '.apk',
      filename: 'Veilora-android.apk',
      size: '55 MB',
      sha256: '125f685a1fe4549c6021bc57bda93d51c9e1965a2926f1d6ec02a3e62f09958b',
      url: 'https://github.com/quntaniks/veilora/releases/latest/download/Veilora-android.apk',
    },
    {
      os: 'Linux',
      arch: 'AMD64',
      format: '.tar.gz',
      filename: 'Veilora_linux_amd64.tar.gz',
      size: '45 MB',
      sha256: '',
      url: 'https://github.com/quntaniks/veilora/releases/latest/download/Veilora_linux_amd64.tar.gz',
    },
    {
      os: 'Linux',
      arch: 'ARM64',
      format: '.tar.gz',
      filename: 'Veilora_linux_arm64.tar.gz',
      size: '44 MB',
      sha256: '',
      url: 'https://github.com/quntaniks/veilora/releases/latest/download/Veilora_linux_arm64.tar.gz',
    },
  ] as DownloadItem[],
  metrics: [
    { value: '352,410', label: 'Loaded Filter Rules', sub: 'Compiled into memory Radix tree' },
    { value: '< 0.4 ms', label: 'Local DNS Latency', sub: 'Sub-millisecond loopback resolver' },
    { value: '940 Mbps', label: 'SoftEther Throughput', sub: 'Layer-2 Ethernet over HTTPS' },
    { value: '0 Bytes', label: 'Outbound Telemetry', sub: '100% on-device & open source' },
  ],
  faqs: [
    {
      q: 'How does Veilora block ads across the entire operating system?',
      a: 'Veilora binds a lightning-fast DNS server to 127.0.0.1:53 on your machine and sets the active network adapter to use this loopback address. Every DNS resolution query from any browser, background process, game, or desktop application is checked against 350,000+ rules in memory before any socket connection is attempted. Blocked tracker queries return NXDOMAIN in under 0.4ms, saving bandwidth and preventing tracker connections entirely.'
    },
    {
      q: 'What is the advantage of SoftEther VPN over standard VPN protocols?',
      a: 'SoftEther VPN encapsulates Ethernet frames inside high-speed HTTPS (Layer 2 over SSL-VPN). This provides two massive benefits: first, it bypasses restrictive enterprise and ISP firewalls that actively block standard IPsec or WireGuard UDP packets; second, its multithreaded TCP engine delivers high throughput with minimal packet drop on jittery connections.'
    },
    {
      q: 'Does Veilora collect or log my browsing history?',
      a: 'Never. Veilora has zero tracking, zero analytics SDKs, and zero cloud reporting endpoints. Query history is stored solely in a bounded in-memory circular ring buffer (up to 500 entries) in RAM for the desktop UI live inspector. The moment you close the app or flush the log, all memory is instantly reclaimed.'
    },
    {
      q: 'Can I use Veilora alongside my browser ad blocker?',
      a: 'Yes! Veilora acts at the operating system DNS layer, blocking network requests before they leave your device. Browser extensions operate at the DOM layer inside web pages (cleaning up whitespace and cosmetic CSS). They complement each other flawlessly, with Veilora protecting non-browser apps, desktop clients, and system telemetry that browser extensions cannot touch.'
    },
    {
      q: 'Which operating systems and architectures are supported?',
      a: 'Veilora supports Windows 10 and 11 (x64 & ARM64), Linux (AMD64 & ARM64 tarballs), and Android 7.0+ (universal APK with built-in OpenVPN via Android VpnService across arm64-v8a, armeabi-v7a, x86, and x86_64).'
    },
    {
      q: 'Is Veilora free and open source?',
      a: 'Yes, 100%. Veilora is licensed under the MIT License, with bundled third-party OpenVPN (GPLv2 with OpenSSL exception) and SoftEther (Apache-2.0) runtimes and full corresponding source available on GitHub.'
    }
  ]
};
