import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppearanceContext, AppearanceMode } from "@/hooks/useColors";
import { StatusBar } from "expo-status-bar";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";
import { Appearance, AppState, useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { PaperProvider } from "react-native-paper";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { veiloraDarkTheme, veiloraLightTheme } from "@/constants/md3Theme";
import { BlockerProvider } from "@/context/BlockerContext";
import { VPNProvider } from "@/context/VPNContext";
import { checkForAppUpdate } from "@/services/updateChecker";

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

function RootLayoutNav() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const [mode, setMode] = React.useState<AppearanceMode>("dark");
  const dark = mode === "system" ? scheme !== "light" : mode === "dark";
  useEffect(() => {
    void AsyncStorage.getItem("@veilora/appearance")
      .then((saved) => {
        if (saved === "light" || saved === "system") setMode(saved);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    Appearance.setColorScheme(mode === "system" ? null : mode);
  }, [mode]);
  const change = (next: AppearanceMode) => {
    setMode(next);
    void AsyncStorage.setItem("@veilora/appearance", next).catch(() => {});
  };
  const theme = dark ? veiloraDarkTheme : veiloraLightTheme;

  useEffect(() => {
    void SplashScreen.hideAsync();
    const check = () =>
      void checkForAppUpdate({ notify: true, respectThrottle: true });
    check();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => subscription.remove();
  }, []);

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <KeyboardProvider>
              <AppearanceContext.Provider value={{ mode, dark, change }}>
                <StatusBar style={dark ? "light" : "dark"} />
                <PaperProvider theme={theme}>
                  <BottomSheetModalProvider>
                    <VPNProvider>
                      <BlockerProvider>
                        <RootLayoutNav />
                      </BlockerProvider>
                    </VPNProvider>
                  </BottomSheetModalProvider>
                </PaperProvider>
              </AppearanceContext.Provider>
            </KeyboardProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
