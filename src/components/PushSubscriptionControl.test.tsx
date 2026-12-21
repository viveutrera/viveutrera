import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activatePush, isPushRegistered, pushOptedOut, pushSupport } from '../lib/webPush';
import { PushSubscriptionControl } from './PushSubscriptionControl';

vi.mock('../lib/webPush', () => ({
  activatePush: vi.fn(),
  deactivatePush: vi.fn(),
  isPushRegistered: vi.fn(),
  pushOptedOut: vi.fn(),
  pushSupport: vi.fn()
}));

const serviceWorkerDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
const getSubscription = vi.fn<() => Promise<PushSubscription | null>>();
const registration = { pushManager: { getSubscription } };

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  vi.mocked(pushSupport).mockReturnValue('supported');
  vi.mocked(pushOptedOut).mockReturnValue(false);
  vi.mocked(isPushRegistered).mockReturnValue(false);
  vi.mocked(activatePush).mockResolvedValue('test-subscription');
  getSubscription.mockResolvedValue(null);
  vi.stubGlobal('Notification', { permission: 'default' });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true, value: { ready: Promise.resolve(registration) }
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  if (serviceWorkerDescriptor) Object.defineProperty(navigator, 'serviceWorker', serviceWorkerDescriptor);
  else Reflect.deleteProperty(navigator, 'serviceWorker');
  localStorage.clear();
});

describe('first visit alert invitation', () => {
  it('shows the invitation in the guide language without requesting a native permission', async () => {
    render(<PushSubscriptionControl language="fr" placement="guide" />);
    expect(await screen.findByRole('region', { name: 'Activez les notifications' })).toBeVisible();
    const activation = screen.getByRole('button', { name: 'Activez les notifications' });
    expect(activation).toBeEnabled();
    expect(activation.closest('section')).toHaveTextContent(/^Activez les notifications$/);
    expect(activatePush).not.toHaveBeenCalled();
  });

  it('offers activation only once across guide languages', async () => {
    const first = render(<PushSubscriptionControl language="en" placement="guide" />);
    expect(await screen.findByRole('button', { name: 'Turn on notifications' })).toBeVisible();
    first.unmount();

    render(<PushSubscriptionControl language="de" placement="guide" />);
    await waitFor(() => expect(getSubscription).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(activatePush).not.toHaveBeenCalled();
  });

  it('starts activation inside the button click and hides the invitation on success', async () => {
    render(<PushSubscriptionControl language="es" placement="guide" />);
    const button = await screen.findByRole('button', { name: 'Activa las notificaciones' });
    fireEvent.click(button);
    expect(activatePush).toHaveBeenCalledExactlyOnceWith(registration, null);
    await waitFor(() => expect(screen.queryByRole('region')).not.toBeInTheDocument());
  });

  it.each(['granted', 'denied'])('does not reopen an invitation if the permission is %s', async (permission) => {
    vi.stubGlobal('Notification', { permission });
    render(<PushSubscriptionControl language="es" placement="guide" />);
    await waitFor(() => expect(getSubscription).toHaveBeenCalled());
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('respects an earlier opt-out', async () => {
    vi.mocked(pushOptedOut).mockReturnValue(true);
    render(<PushSubscriptionControl language="es" placement="guide" />);
    await waitFor(() => expect(getSubscription).toHaveBeenCalled());
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('explains iPhone installation without using up the invitation for the installed app', async () => {
    vi.mocked(pushSupport).mockReturnValue('install');
    const beforeInstall = render(<PushSubscriptionControl language="es" placement="guide" />);
    const invitation = await screen.findByText('Activa las notificaciones');
    const instructions = screen.getByText(/añade la web a la pantalla de inicio/);
    expect(instructions).not.toBeVisible();
    fireEvent.click(invitation);
    expect(instructions).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Activa las notificaciones' })).not.toBeInTheDocument();
    beforeInstall.unmount();

    vi.mocked(pushSupport).mockReturnValue('supported');
    render(<PushSubscriptionControl language="es" placement="guide" />);
    expect(await screen.findByRole('button', { name: 'Activa las notificaciones' })).toBeVisible();
    expect(activatePush).not.toHaveBeenCalled();
  });

  it('keeps activation or deactivation inside the collapsed preferences', async () => {
    vi.stubGlobal('Notification', { permission: 'granted' });
    vi.mocked(isPushRegistered).mockReturnValue(true);
    getSubscription.mockResolvedValue({} as PushSubscription);
    const { container } = render(<PushSubscriptionControl language="es" placement="preferences" />);
    const summary = await screen.findByText('Preferencias de avisos');
    expect(container.querySelector('details')).not.toHaveAttribute('open');
    expect(screen.getByText('Desactivar avisos')).not.toBeVisible();
    fireEvent.click(summary);
    expect(await screen.findByRole('button', { name: 'Desactivar avisos' })).toBeVisible();
    expect(activatePush).not.toHaveBeenCalled();
  });
});
