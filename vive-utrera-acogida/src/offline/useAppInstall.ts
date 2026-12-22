import { useEffect, useRef, useState } from 'react';

type InstallPrompt = Event & {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

function launchedAsApp() {
  const apple = navigator as Navigator & { standalone?: boolean };
  return apple.standalone === true || window.matchMedia?.('(display-mode: standalone)')?.matches === true;
}

export function useAppInstall() {
  const deferred = useRef<InstallPrompt>();
  const [installed, setInstalled] = useState(launchedAsApp);

  useEffect(() => {
    function remember(event: Event) {
      const install = event as InstallPrompt;
      if (typeof install.prompt !== 'function') return;
      install.preventDefault();
      deferred.current = install;
    }

    function complete() {
      deferred.current = undefined;
      setInstalled(true);
    }

    window.addEventListener('beforeinstallprompt', remember);
    window.addEventListener('appinstalled', complete);
    return () => {
      window.removeEventListener('beforeinstallprompt', remember);
      window.removeEventListener('appinstalled', complete);
    };
  }, []);

  async function request() {
    const install = deferred.current;
    if (!install) return false;
    deferred.current = undefined;
    try {
      const choice = await install.prompt();
      if (choice?.outcome === 'accepted') setInstalled(true);
      return true;
    } catch {
      return false;
    }
  }

  return { installed, request };
}

export type AppInstall = ReturnType<typeof useAppInstall>;
