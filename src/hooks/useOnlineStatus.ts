import { Network } from '@capacitor/network';
import { useEffect, useState } from 'react';
import { isNativeApp } from '../lib/native';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    let removeCapListener: (() => void) | undefined;
    if (isNativeApp()) {
      Network.getStatus()
        .then((status) => setIsOnline(status.connected))
        .catch(() => {});

      Network.addListener('networkStatusChange', (status) => {
        setIsOnline(status.connected);
      })
        .then((handle) => {
          removeCapListener = () => {
            handle.remove().catch(() => {});
          };
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      removeCapListener?.();
    };
  }, []);

  return isOnline;
}
