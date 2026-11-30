---
title: Veilora Design Specification
version: 1.0.0
tokens:
  color:
    dark:
      canvas: "#121715"
      rail: "#171D1A"
      surface: "#1D2521"
      raised: "#26312B"
      line: "#303B35"
      accent: "#57D6AE"
      accent_hover: "#6CE0BC"
      accent_ink: "#0B1A14"
      emerald: "#21866B"
      ink: "#E3EAE6"
      muted: "#98A8A0"
      connected: "#10E8A8"
      disconnected: "#6B7280"
      error: "#EF4444"
    light:
      canvas: "#F4F6F4"
      rail: "#EAEFEB"
      surface: "#FFFFFF"
      raised: "#E2E9E4"
      line: "#D8E0DA"
      accent: "#187D61"
      accent_hover: "#105C47"
      accent_ink: "#FFFFFF"
      emerald: "#105C47"
      ink: "#202C26"
      muted: "#55665D"
      connected: "#007858"
      disconnected: "#9CA3AF"
      error: "#DC2626"
  typography:
    family: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    sizes:
      title: "24px"
      subtitle: "14px"
      body: "13px"
      caption: "11px"
  radii:
    sm: "4px"
    md: "6px"
    lg: "12px"
    card: "16px"
---

# Veilora Design Specification

## 1. Principles
- **Fluid Functionalism**: UI responds instantaneously with restrained transitions, clean feedback, and meaningful state changes.
- **Deference & Clarity**: Neutral surfaces let status and telemetry stand out without unnecessary visual clutter.
- **Consistent Tokens**: Light and dark themes follow strict contrast requirements (WCAG AA >= 4.5:1 text, >= 3:1 borders).

## 2. Mobile Shield UI (Blocker Screen)
- **Master Shield Card**: Shows live protection status (`Active` / `Paused`), total ads blocked, trackers blocked, and data saved.
- **Toggle Action**: Prominent interactive button transitioning between "Enable Protection" (emerald/mint) and "Pause Protection" (neutral/line).
- **Telemetry Section**: Real-time probe verification test ("Protection Active - Ad networks sinkholed").

## 3. Apple Human Interface Guidelines (HIG) for Mobile
- **Design Philosophy**: Clarity, Deference, and Depth.
- **Layout Architecture**: Inset Grouped layout with standard 16pt screen margins, 12pt card corner radii, and 44pt minimum touch target heights.
- **Typography (Dynamic Type Scale)**:
  - Large Title: 34pt Bold (letterSpacing: -0.4)
  - Title 2: 22pt Bold (letterSpacing: -0.26)
  - Title 3: 20pt Semibold (letterSpacing: -0.2)
  - Headline: 17pt Semibold (letterSpacing: -0.32)
  - Body: 17pt Regular (letterSpacing: -0.32)
  - Subhead: 15pt Regular (letterSpacing: -0.15)
  - Footnote: 13pt Regular (uppercase section headers, letterSpacing: -0.08)
  - Caption: 11pt Regular (tab labels, fine print)
- **Navigation (Tab Bar)**:
  - Standard 49pt height (+ bottom safe area inset).
  - Single hairline separator (`StyleSheet.hairlineWidth`).
  - Active tab highlighted in primary system accent tint (`colors.primary`).
  - Inactive tab in secondary muted gray (`colors.mutedForeground`).
  - Standard tactile selection haptic feedback (`Haptics.selectionAsync`).
- **Semantic Color Palette**:
  - Light: `systemGroupedBackground` (`#F2F2F7`), `secondarySystemGroupedBackground` (`#FFFFFF`), `separator` (`#C6C6C8`), `label` (`#000000`), `secondaryLabel` (`#6C6C70`).
  - Dark: `systemGroupedBackground` (`#000000`), `secondarySystemGroupedBackground` (`#1C1C1E`), `separator` (`#38383A`), `label` (`#FFFFFF`), `secondaryLabel` (`#8E8E93`).
  - Primary Accent: `#00875A` (light) / `#30D158` or `#10E8A8` (dark) ensuring WCAG AA contrast.

