import { MD3DarkTheme, MD3LightTheme, MD3Theme, configureFonts } from "react-native-paper";

import colors from "@/constants/colors";

const fontConfig = {
  fontFamily: "sans-serif",
};

export const veiloraLightTheme: MD3Theme = {
  ...MD3LightTheme,
  roundness: 3,
  fonts: configureFonts({ config: fontConfig }),
  colors: {
    ...MD3LightTheme.colors,
    primary: colors.light.primary,
    onPrimary: colors.light.primaryForeground,
    primaryContainer: colors.light.badgeBg,
    onPrimaryContainer: colors.light.primary,
    secondary: colors.light.secondary,
    onSecondary: colors.light.secondaryForeground,
    secondaryContainer: colors.light.secondary,
    onSecondaryContainer: colors.light.foreground,
    background: colors.light.background,
    onBackground: colors.light.foreground,
    surface: colors.light.card,
    onSurface: colors.light.foreground,
    surfaceVariant: colors.light.muted,
    onSurfaceVariant: colors.light.mutedForeground,
    outline: colors.light.border,
    outlineVariant: colors.light.border,
    error: colors.light.destructive,
    onError: colors.light.destructiveForeground,
    elevation: {
      ...MD3LightTheme.colors.elevation,
      level0: colors.light.background,
      level1: colors.light.card,
      level2: colors.light.card,
      level3: colors.light.muted,
      level4: colors.light.muted,
      level5: colors.light.secondary,
    },
  },
};

export const veiloraDarkTheme: MD3Theme = {
  ...MD3DarkTheme,
  roundness: 3,
  fonts: configureFonts({ config: fontConfig }),
  colors: {
    ...MD3DarkTheme.colors,
    primary: colors.dark.primary,
    onPrimary: colors.dark.primaryForeground,
    primaryContainer: colors.dark.badgeBg,
    onPrimaryContainer: colors.dark.primary,
    secondary: colors.dark.secondary,
    onSecondary: colors.dark.secondaryForeground,
    secondaryContainer: colors.dark.secondary,
    onSecondaryContainer: colors.dark.foreground,
    background: colors.dark.background,
    onBackground: colors.dark.foreground,
    surface: colors.dark.card,
    onSurface: colors.dark.foreground,
    surfaceVariant: colors.dark.muted,
    onSurfaceVariant: colors.dark.mutedForeground,
    outline: colors.dark.border,
    outlineVariant: colors.dark.border,
    error: colors.dark.destructive,
    onError: colors.dark.destructiveForeground,
    elevation: {
      ...MD3DarkTheme.colors.elevation,
      level0: colors.dark.background,
      level1: colors.dark.card,
      level2: colors.dark.card,
      level3: colors.dark.muted,
      level4: colors.dark.muted,
      level5: colors.dark.secondary,
    },
  },
};
