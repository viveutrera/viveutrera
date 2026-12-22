import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import sample from '../public/demo/guide.json';
import { OfflineManager } from '../src/offline/OfflineManager';
import type { DownloadPlan } from '../src/offline/download';
import { emptyLibrary, type OfflineDraft } from '../src/offline/model';

const mocks = vi.hoisted(() => ({ makeDrafts: vi.fn(), planDownload: vi.fn(), downloadPack: vi.fn() }));
vi.mock('../src/offline/model', async (load) => ({ ...await load<typeof import('../src/offline/model')>(), makeDrafts: mocks.makeDrafts }));
vi.mock('../src/offline/download', () => ({ planDownload: mocks.planDownload, downloadPack: mocks.downloadPack }));

beforeEach(() => {
  mocks.makeDrafts.mockResolvedValue(sample.languages.map((language) => ({ language })));
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const createPlan = (drafts: OfflineDraft[]) => ({ drafts, files: new Map(), missingSizes: false, bytes: drafts.length * 8000 });
const spanish = () => screen.getByRole('checkbox', { name: /Español/ });
const english = () => screen.getByRole('checkbox', { name: /English/ });

function manager(t = (key: string) => key) {
  render(<OfflineManager content={sample} library={emptyLibrary} storageError={false} checking={false}
    refresh={async () => {}} checkCatalog={() => {}} t={t} />);
  return screen.getByRole<HTMLButtonElement>('button', { name: t('offline.download') });
}

it('recalcula al marcar o desmarcar y descarta resultados de selecciones anteriores', async () => {
  let completeFirst: ((plan: DownloadPlan) => void) | undefined;
  mocks.planDownload.mockImplementationOnce(() => new Promise<DownloadPlan>((resolve) => { completeFirst = resolve; }));
  mocks.planDownload.mockImplementation(async (drafts: OfflineDraft[]) => createPlan(drafts));
  const download = manager();
  expect(download.disabled).toBe(true);
  await waitFor(() => expect((spanish() as HTMLInputElement).disabled).toBe(false));

  fireEvent.click(spanish());
  expect(download.disabled).toBe(false);
  expect(screen.getByText('offline.estimating')).toBeTruthy();
  const [first, signal] = mocks.planDownload.mock.calls[0];
  fireEvent.click(english());
  expect(signal.aborted).toBe(true);
  expect(await screen.findByText('offline.size 16 kB')).toBeTruthy();
  await act(async () => { completeFirst?.(createPlan(first)); });
  expect(screen.getByText('offline.size 16 kB')).toBeTruthy();

  fireEvent.click(english());
  expect(await screen.findByText('offline.size 8 kB')).toBeTruthy();
  fireEvent.click(spanish());
  expect(download.disabled).toBe(true);
  expect(screen.queryByText(/offline.size/)).toBeNull();
});

it('permite descargar antes de que termine el cálculo y usa los textos configurados', async () => {
  let done: (() => void) | undefined;
  mocks.planDownload.mockImplementation((drafts: OfflineDraft[]) => new Promise<DownloadPlan>((resolve) => {
    done = () => resolve(createPlan(drafts));
  }));
  mocks.downloadPack.mockResolvedValue(undefined);
  const translations: Record<string, string> = { 'offline.download': 'Guardar para después', 'offline.ready': 'Idiomas listos' };
  const button = manager((key) => translations[key] ?? key);
  await waitFor(() => expect((spanish() as HTMLInputElement).disabled).toBe(false));
  fireEvent.click(spanish());
  fireEvent.click(button);
  await act(async () => { done?.(); });
  expect(await screen.findByText('Idiomas listos')).toBeTruthy();
  expect(mocks.planDownload).toHaveBeenCalledTimes(1);
  expect(mocks.downloadPack).toHaveBeenCalledTimes(1);
  expect(button.disabled).toBe(true);
});
