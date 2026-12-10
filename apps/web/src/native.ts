/**
 * Capacitor native shell bootstrap: status bar, keyboard, external links → Safari.
 * No-ops in the browser PWA.
 */
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Keyboard, KeyboardResize } from "@capacitor/keyboard";
import { StatusBar, Style } from "@capacitor/status-bar";
import { SplashScreen } from "@capacitor/splash-screen";

const EXTERNAL = /^(https?:|mailto:|tel:|sms:)/i;

function isExternalHttp(url: string): boolean {
  try {
    const u = new URL(url, window.location.href);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    // Stay inside the Capacitor webview for same-origin app assets
    if (u.origin === window.location.origin) return false;
    return true;
  } catch {
    return false;
  }
}

async function openExternal(url: string) {
  if (!Capacitor.isNativePlatform()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  if (url.startsWith("mailto:") || url.startsWith("tel:") || url.startsWith("sms:")) {
    window.location.href = url;
    return;
  }
  // SFSafariViewController (Safari UI) — keeps http(s) out of the app WKWebView
  await Browser.open({ url });
}

export async function initNativeShell(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  document.documentElement.classList.add("capacitor-native");
  document.documentElement.lang = "he";
  document.documentElement.dir = "rtl";

  try {
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: "#121417" });
    await StatusBar.show();
  } catch {
    /* Simulator / older bridge */
  }

  try {
    await Keyboard.setResizeMode({ mode: KeyboardResize.Body });
    await Keyboard.setScroll({ isDisabled: false });
  } catch {
    /* optional */
  }

  // Intercept <a target=_blank> and window.open for external URLs
  document.addEventListener(
    "click",
    (ev) => {
      const t = ev.target as Element | null;
      const a = t?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      const href = a.getAttribute("href") || "";
      if (!EXTERNAL.test(href) && !href.startsWith("//")) return;
      if (href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("sms:")) return;
      if (!isExternalHttp(href) && !href.startsWith("//")) return;
      ev.preventDefault();
      void openExternal(href.startsWith("//") ? `https:${href}` : href);
    },
    true,
  );

  const origOpen = window.open.bind(window);
  window.open = ((url?: string | URL, target?: string, features?: string) => {
    const href = typeof url === "string" ? url : url?.toString();
    if (href && isExternalHttp(href)) {
      void openExternal(href);
      return null;
    }
    return origOpen(url, target, features);
  }) as typeof window.open;

  App.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else void App.exitApp();
  });

  try {
    await SplashScreen.hide();
  } catch {
    /* already hidden */
  }
}
