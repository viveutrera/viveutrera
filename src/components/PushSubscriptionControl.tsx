import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import type { LanguageCode } from '../domain/types';
import { activatePush, deactivatePush, isPushRegistered, pushOptedOut, pushSupport } from '../lib/webPush';
import { Button } from './ui/Button';

const messages = {
  es: {
    title: 'Avisos de Vive Utrera', preferences: 'Preferencias de avisos',
    enable: 'Activar avisos', disable: 'Desactivar avisos', dismiss: 'Ahora no',
    purpose: 'Recibe novedades y actividades en este dispositivo.',
    install: 'Para recibir avisos en iPhone o iPad, añade la web a la pantalla de inicio y ábrela desde allí.',
    denied: 'Notificaciones bloqueadas en los ajustes del dispositivo.',
    retry: 'No se pudieron actualizar los avisos. Revisa los permisos y la conexión.'
  },
  en: {
    title: 'Vive Utrera alerts', preferences: 'Alert preferences',
    enable: 'Enable alerts', disable: 'Disable alerts', dismiss: 'Not now',
    purpose: 'Get news and activity alerts on this device.',
    install: 'To receive alerts on iPhone or iPad, add the site to your Home Screen and open it from there.',
    denied: 'Notifications are blocked in your device settings.',
    retry: 'Could not update alerts. Check permissions and your connection.'
  },
  fr: {
    title: 'Alertes Vive Utrera', preferences: 'Préférences d’alertes',
    enable: 'Activer les alertes', disable: 'Désactiver les alertes', dismiss: 'Pas maintenant',
    purpose: 'Recevez les actualités et activités sur cet appareil.',
    install: 'Sur iPhone ou iPad, ajoutez le site à l’écran d’accueil et ouvrez-le depuis cet écran pour recevoir les alertes.',
    denied: 'Les notifications sont bloquées dans les réglages de l’appareil.',
    retry: 'Impossible de mettre à jour les alertes. Vérifiez les autorisations et la connexion.'
  },
  de: {
    title: 'Mitteilungen von Vive Utrera', preferences: 'Mitteilungseinstellungen',
    enable: 'Mitteilungen aktivieren', disable: 'Mitteilungen deaktivieren', dismiss: 'Jetzt nicht',
    purpose: 'Erhalte Nachrichten zu Neuigkeiten und Aktivitäten auf diesem Gerät.',
    install: 'Füge die Website auf dem iPhone oder iPad zum Home-Bildschirm hinzu und öffne sie dort, um Mitteilungen zu erhalten.',
    denied: 'Mitteilungen sind in den Geräteeinstellungen blockiert.',
    retry: 'Mitteilungen konnten nicht aktualisiert werden. Überprüfe die Berechtigungen und die Verbindung.'
  }
};

const promptStorage = {
  install: 'viveutrera.push.install-message-shown',
  supported: 'viveutrera.push.activation-offer-shown'
};

export function PushSubscriptionControl({ language, placement }: {
  language: LanguageCode;
  placement: 'guide' | 'preferences';
}) {
  const support = pushSupport();
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const copy = messages[language];

  useEffect(() => {
    if (support !== 'supported') return;
    let mounted = true;
    const update = async () => {
      const ready = await navigator.serviceWorker.ready;
      const current = await ready.pushManager.getSubscription();
      if (!mounted) return;
      setRegistration(ready);
      setSubscription(current);
      setEnabled(Boolean(current) && isPushRegistered() && Notification.permission === 'granted');
      setBlocked(Notification.permission === 'denied');
    };
    const refresh = () => { void update().catch(() => undefined); };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('viveutrera-push-change', refresh);
    return () => {
      mounted = false;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('viveutrera-push-change', refresh);
    };
  }, [support]);

  useEffect(() => {
    if (placement !== 'guide' || support === 'unavailable' || pushOptedOut() || isPushRegistered()) return;
    if (support === 'supported' && (!registration || Notification.permission !== 'default')) return;
    const key = promptStorage[support];
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
    setOfferOpen(true);
  }, [placement, registration, support]);

  async function toggle() {
    if (!registration || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (enabled) {
        await deactivatePush(registration);
        setEnabled(false);
      } else {
        await activatePush(registration, subscription);
        setEnabled(true);
      }
    } catch {
      setFailed(true);
    } finally {
      setBlocked(Notification.permission === 'denied');
      try { setSubscription(await registration.pushManager.getSubscription()); }
      catch { setSubscription(null); }
      setBusy(false);
    }
  }

  if (support === 'unavailable' || (support === 'supported' && !registration)) return null;

  const canChange = support === 'supported' && !blocked;
  const action = canChange ? (
    <Button
      type="button"
      variant={placement === 'guide' ? 'primary' : 'secondary'}
      className={enabled ? undefined : 'push-enable-button'}
      aria-label={enabled ? undefined : copy.enable}
      title={enabled ? undefined : copy.enable}
      icon={<Bell aria-hidden="true" size={enabled ? 16 : 20} />}
      disabled={busy}
      onClick={() => void toggle()}
    >
      {enabled ? copy.disable : null}
    </Button>
  ) : null;
  const message = support === 'install' ? copy.install : blocked ? copy.denied : copy.purpose;
  const error = failed && !blocked ? <p role="status">{copy.retry}</p> : null;

  if (placement === 'guide') {
    if (!offerOpen || enabled) return null;
    return (
      <section className="notice push-prompt" aria-label={copy.title}>
        <strong>{copy.title}</strong>
        <p role="status">{message}</p>
        <div className="push-prompt-actions">
          {action}
          <Button type="button" variant="ghost" disabled={busy} onClick={() => setOfferOpen(false)}>{copy.dismiss}</Button>
        </div>
        {error}
      </section>
    );
  }

  return (
    <details className="push-preferences">
      <summary>{copy.preferences}</summary>
      <p>{message}</p>
      {action}
      {error}
    </details>
  );
}
