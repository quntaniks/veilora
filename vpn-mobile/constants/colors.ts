// Apple Human Interface Guidelines (HIG) Semantic Palette
const colors = {
  light: {
    text: "#000000",
    tint: "#00875A",
    background: "#F2F2F7", // iOS systemGroupedBackground
    foreground: "#000000", // iOS label
    card: "#FFFFFF", // iOS secondarySystemGroupedBackground
    cardForeground: "#000000",
    primary: "#00875A", // Apple HIG calibrated emerald/mint
    primaryForeground: "#FFFFFF",
    secondary: "#E5E5EA", // iOS systemGray6
    secondaryForeground: "#000000",
    muted: "#E5E5EA",
    mutedForeground: "#6C6C70", // iOS secondaryLabel
    accent: "#00875A",
    accentForeground: "#FFFFFF",
    destructive: "#FF3B30", // iOS systemRed
    destructiveForeground: "#FFFFFF",
    border: "#C6C6C8", // iOS separator
    input: "#E5E5EA", // iOS tertiarySystemFill
    connected: "#34C759", // iOS systemGreen
    connecting: "#FF9500", // iOS systemOrange
    disconnected: "#FF3B30",
    cyan: "#00C7BE", // iOS systemTeal / mint
  },
  dark: {
    text: "#FFFFFF",
    tint: "#30D158",
    background: "#000000", // iOS systemGroupedBackground (dark)
    foreground: "#FFFFFF", // iOS label (dark)
    card: "#1C1C1E", // iOS secondarySystemGroupedBackground (dark)
    cardForeground: "#FFFFFF",
    primary: "#30D158", // iOS systemGreen (dark)
    primaryForeground: "#000000",
    secondary: "#2C2C2E", // iOS systemGray5 (dark)
    secondaryForeground: "#FFFFFF",
    muted: "#2C2C2E",
    mutedForeground: "#8E8E93", // iOS secondaryLabel (dark)
    accent: "#30D158",
    accentForeground: "#000000",
    destructive: "#FF453A", // iOS systemRed (dark)
    destructiveForeground: "#FFFFFF",
    border: "#38383A", // iOS separator (dark)
    input: "#2C2C2E",
    connected: "#30D158",
    connecting: "#FF9F0A", // iOS systemOrange (dark)
    disconnected: "#FF453A",
    cyan: "#63E6E2", // iOS systemMint (dark)
  },
  radius: 12, // Apple Inset Grouped card corner radius
};

export default colors;
