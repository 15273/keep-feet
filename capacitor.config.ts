import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Native iOS shell for the AVIVFIT PWA.
 *
 * API base URL is baked into the web build via VITE_API_URL (see docs/ios-testflight.md).
 * Default is an empty placeholder so a TestFlight build never silently hits relative /api.
 */
const config: CapacitorConfig = {
  appId: "com.avivfit.app",
  appName: "AVIVFIT",
  webDir: "apps/web/dist",
  server: {
    iosScheme: "capacitor",
    hostname: "localhost",
  },
  ios: {
    contentInset: "automatic",
    preferredContentMode: "mobile",
    scheme: "AVIVFIT",
    limitsNavigationsToAppBoundDomains: true,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: "#0B0D0F",
      showSpinner: false,
      launchFadeOutDuration: 200,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#121417",
    },
    Keyboard: {
      resize: "body",
      resizeOnFullScreen: true,
    },
  },
};

export default config;
