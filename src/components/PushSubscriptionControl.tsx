import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import type { LanguageCode } from '../domain/types';
import { activatePush, deactivatePush, isPushRegistered, pushSupport } from '../lib/webPush';
import { Button } from './ui/Button';

const messages = {
  es: ['Activar avisos de Vive Utrera', 'Desactivar avisos', 'Recibe novedades y actividades en este dispositivo.', 'Para recibir avisos en iPhone o iPad, añade la web a la pantalla de inicio y ábrela desde allí.', 'Notificaciones bloqueadas en los ajustes del dispositivo.', 'No se pudieron actualizar los avisos. Revisa los permisos y la conexión.'],
  en: ['Enable Vive Utrera alerts', 'Disable alerts', 'Get news and activity alerts on this device.', 'To receive alerts on iPhone or iPad, add the site to your Home Screen and open it from there.', 'Notifications are blocked in your device settings.', 'Could not update alerts. Check permissions and your connection.'],
  fr: ['Activer les alertes Vive Utrera', 'Désactiver les alertes', 'Recevez les actualités et activités sur cet appareil.', 'Sur iPhone ou iPad, ajoutez le site à l’écran d’accueil et ouvrez-le depuis cet écran pour recevoir les alertes.', 'Les notifications sont bloquées dans les réglages de l’appareil.', 'Impossible de mettre à jour les alertes. Vérifiez les autorisations et la connexion.'],
  de: ['Vive-Utrera-Mitteilungen aktivieren', 'Mitteilungen deaktivieren', 'Erhalte Nachrichten zu Neuigkeiten und Aktivitäten auf diesem Gerät.', 'Füge die Website auf dem iPhone oder iPad zum Home-Bildschirm hinzu und öffne sie dort, um Mitteilungen zu erhalten.', 'Mitteilungen sind in den Geräteeinstellungen blockiert.', 'Mitteilungen konnten nicht aktualisiert werden. Überprüfe die Berechtigungen und die Verbindung.']
};

export function PushSubscriptionControl({ language }: { language: LanguageCode }) {
  const support = pushSupport();
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [enable, disable, purpose, install, denied, retry] = messages[language] ?? messages.es;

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

  if (support === 'install') return <p>{install}</p>;
  if (support !== 'supported' || !registration) return null;
  return (
    <div>
      {blocked ? <p>{denied}</p> : <>
        <p>{purpose}</p>
        <Button type="button" variant="secondary" icon={<Bell size={16} />} disabled={busy} onClick={() => void toggle()}>
          {enabled ? disable : enable}
        </Button>
      </>}
      {failed && !blocked ? <p role="status">{retry}</p> : null}
    </div>
  );
}
