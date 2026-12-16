import { createContext, useContext } from "react";
import colors from "@/constants/colors";
export type AppearanceMode = "dark" | "light" | "system";
export const AppearanceContext = createContext({
  mode: "dark" as AppearanceMode,
  dark: true,
  change: (_mode: AppearanceMode) => {},
});
// The map fades and vector fills were designed against its original surfaces.
export const MapPalette = createContext(false);
const mapColors = {
  dark: {
    background: "#121316",
    card: "#1C1D22",
    border: "#2C2E38",
    connected: "#22C55E",
    disconnected: "#EF4444",
  },
  light: { background: "#F8F8F6", connected: "#16A34A" },
};
export function useColors() {
  const { dark } = useContext(AppearanceContext);
  const map = useContext(MapPalette);
  const key = dark ? "dark" : "light";
  return {
    ...colors[key],
    ...(map ? mapColors[key] : {}),
    radius: colors.radius,
    dark,
  };
}
