import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function initNativeBridge(onBackButton: () => boolean): Promise<() => void> {
  if (!isNativeApp()) {
    return () => {};
  }

  try {
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: '#07080D' });
    await SplashScreen.hide({ fadeOutDuration: 280 });
  } catch {
    // Ignore native plugin errors on unsupported devices
  }

  let removeBackListener: (() => void) | undefined;
  try {
    const handle = await CapApp.addListener('backButton', () => {
      const handled = onBackButton();
      if (!handled) {
        CapApp.exitApp();
      }
    });
    removeBackListener = () => {
      handle.remove().catch(() => {});
    };
  } catch {
    // Ignore listener registration errors
  }

  return () => {
    removeBackListener?.();
  };
}
