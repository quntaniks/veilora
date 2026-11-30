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
