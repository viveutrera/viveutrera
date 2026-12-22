import { Download } from 'lucide-react';
import { useId, useState } from 'react';
import type { AppInstall } from './useAppInstall';

type Props = { install: AppInstall; t: (key: string) => string };

export function InstallAppButton({ install, t }: Props) {
  const [showHelp, setShowHelp] = useState(false);
  const [prompting, setPrompting] = useState(false);
  const helpId = useId();
  const agent = navigator.userAgent;
  const appleMobile = /iPhone|iPad|iPod/i.test(agent) || (/Macintosh/i.test(agent) && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(agent);

  if (install.installed) return null;

  async function onInstall() {
    if (showHelp) {
      setShowHelp(false);
      return;
    }

    setPrompting(true);
    const opened = !appleMobile && await install.request();
    setPrompting(false);
    setShowHelp(!opened);
  }

  return (
    <div className="offline-install">
      <button className="button install-app-button" type="button" disabled={prompting}
        aria-expanded={showHelp} aria-controls={helpId} onClick={() => void onInstall()}>
        <Download size={19} aria-hidden="true" />{t('install.button')}
      </button>
      <div id={helpId} className="install-help" hidden={!showHelp} role="status">
        {appleMobile ? (
          <ol>
            {['appleOpen', 'appleShare', 'appleAdd'].map((key) => <li key={key}>{t('install.' + key)}</li>)}
          </ol>
        ) : <p>{t(android ? 'install.android' : 'install.browser')}</p>}
      </div>
    </div>
  );
}
