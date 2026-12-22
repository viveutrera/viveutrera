import { useEffect, useMemo, useRef, useState } from 'react';
import { formatLanguageLabel, type GuideContent } from '../content';
import { downloadPack, planDownload, type DownloadPlan } from './download';
import { libraryBytes, makeDrafts, type OfflineDraft, type OfflineLibrary } from './model';
import { discardDownload, removePack } from './store';

interface Props {
  content?: GuideContent;
  library: OfflineLibrary;
  storageError: boolean;
  checking: boolean;
  refresh: () => Promise<void>;
  checkCatalog: () => void;
  t: (key: string) => string;
}

const isQuotaError = (reason: unknown) => reason instanceof DOMException && reason.name === 'QuotaExceededError';
const formatBytes = (bytes: number) => bytes < 1_000_000
  ? `${Math.ceil(bytes / 1000)} kB` : `${(bytes / 1_000_000).toFixed(1)} MB`;

export function OfflineManager({ content, library, storageError, checking, refresh, checkCatalog, t }: Props) {
  const [prepared, setPrepared] = useState<{ content: GuideContent; drafts: OfflineDraft[] }>();
  const [selected, setSelected] = useState<string[]>([]);
  const [estimate, setEstimate] = useState<{ chosen: OfflineDraft[]; plan?: DownloadPlan; error?: string }>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ code: string; done: number; total: number }>();
  const [failures, setFailures] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const controller = useRef<AbortController>();
  const calculation = useRef<{ chosen: OfflineDraft[]; job: AbortController; promise: Promise<DownloadPlan> }>();
  const drafts = prepared && prepared.content === content ? prepared.drafts : undefined;
  const chosen = useMemo(() => drafts?.filter((draft) => selected.includes(draft.language.code)) ?? [], [drafts, selected]);
  const currentEstimate = estimate?.chosen === chosen ? estimate : undefined;
  const plan = currentEstimate?.plan;
  const languages = new Map([
    ...library.packs.map((pack) => pack.language),
    ...library.pending.map((download) => download.language),
    ...(content?.languages.filter((language) => language.active) ?? []),
  ].map((language) => [language.code, language]));
  const resuming = selected.some((code) => library.pending.some((item) => item.language.code === code));

  useEffect(() => {
    let active = true;
    setSelected([]);
    if (content) {
      makeDrafts(content).then((results) => { if (active) setPrepared({ content, drafts: results }); }).catch(() => {
        if (active) setError('offline.failed');
      });
    }
    return () => { active = false; };
  }, [content]);

  useEffect(() => () => controller.current?.abort(), []);

  useEffect(() => {
    if (!chosen.length || storageError) return;
    const job = new AbortController();
    const promise = planDownload(chosen, job.signal);
    calculation.current = { chosen, job, promise };
    promise.then((result) => {
      if (!job.signal.aborted) setEstimate({ chosen, plan: result });
    }).catch((reason) => {
      if (!job.signal.aborted) {
        setEstimate({ chosen, error: isQuotaError(reason) ? 'offline.quota' : 'offline.failed' });
      }
    });
    return () => {
      if (controller.current !== job) job.abort();
      calculation.current = undefined;
    };
  }, [chosen, storageError]);

  async function download() {
    if (!chosen.length || storageError || busy || controller.current) return;
    const pending = !plan && !currentEstimate?.error && calculation.current?.chosen === chosen
      ? calculation.current : undefined;
    const job = pending?.job ?? new AbortController();
    controller.current = job;
    setBusy(true);
    setError('');
    setMessage('');
    setFailures([]);
    let succeeded = 0;
    let preparedDownload = false;

    try {
      const downloadPlan = plan ?? await (pending?.promise ?? planDownload(chosen, job.signal));
      preparedDownload = true;
      const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
      if (estimate?.quota != null && estimate.usage != null && downloadPlan.bytes > estimate.quota - estimate.usage) {
        setError('offline.quota');
        return;
      }
      for (const draft of downloadPlan.drafts) {
        if (job.signal.aborted) break;
        const code = draft.language.code;
        try {
          const version = library.packs.find((pack) => pack.language.code === code)?.version;
          await downloadPack(draft, downloadPlan, version, job.signal, (done, total) => setProgress({ code, done, total }));
          succeeded++;
        } catch (reason) {
          if (job.signal.aborted) break;
          setFailures((previous) => [...previous, code]);
          setError(isQuotaError(reason) ? 'offline.quota' : 'offline.failed');
        }
      }
      await refresh();
      if (job.signal.aborted) setMessage('offline.cancelled');
      else if (succeeded === downloadPlan.drafts.length) setMessage('offline.ready');
    } catch (reason) {
      if (job.signal.aborted) setMessage('offline.cancelled');
      else setError(isQuotaError(reason) ? 'offline.quota' : 'offline.failed');
    } finally {
      if (preparedDownload || job.signal.aborted) setSelected([]);
      setProgress(undefined);
      controller.current = undefined;
      setBusy(false);
    }
  }

  async function remove(code: string, pendingOnly = false) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await (pendingOnly ? discardDownload(code) : removePack(code));
      await refresh();
      setSelected((previous) => previous.filter((item) => item !== code));
      setFailures((previous) => previous.filter((item) => item !== code));
      setMessage(pendingOnly ? 'offline.discarded' : 'offline.removed');
    } catch {
      setError('offline.failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="offline-manager">
      <div className="offline-actions">
        <h1>{t('offline.title')}</h1>
        <button className="button" type="button" disabled={checking || busy || !navigator.onLine}
          onClick={checkCatalog}>{t(checking ? 'offline.checking' : 'offline.check')}</button>
      </div>
      <p>{t('offline.intro')}</p>
      <p>{t('offline.used')} {formatBytes(libraryBytes(library))}</p>
      {!content && <p>{t('offline.noNetwork')}</p>}
      {storageError && <p role="alert">{t('offline.storage')}</p>}
      {content && !storageError && !drafts && !error && <p role="status">{t('offline.preparing')}</p>}
      <ul className="offline-languages">
        {[...languages.values()].map((language) => {
          const code = language.code;
          const installed = library.packs.find((pack) => pack.language.code === code);
          const incomplete = library.pending.find((item) => item.language.code === code);
          const draft = drafts?.find((item) => item.language.code === code);
          const outdated = Boolean(installed && draft && installed.version !== draft.version);
          const downloading = progress?.code === code;
          const state = downloading ? 'offline.downloading' : failures.includes(code) ? 'offline.failedShort'
            : outdated ? 'offline.update' : installed ? 'offline.available' : incomplete ? 'offline.pending' : 'offline.missing';

          return (
            <li className="offline-language" key={code}>
              <label>
                <input type="checkbox" checked={selected.includes(code)} disabled={busy || storageError || !draft || (Boolean(installed) && !outdated)}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setError('');
                    setSelected((previous) => checked ? [...previous, code] : previous.filter((item) => item !== code));
                  }} />
                <strong>{formatLanguageLabel(language.label, language.icon)}</strong>
              </label>
              <span>{t(state)}{installed ? ` · ${formatBytes(installed.resources.reduce((sum, item) => sum + item.bytes, 0))}` : ''}</span>
              {incomplete && !downloading && (
                <span>{incomplete.downloaded.length}/{incomplete.resources.length} {t('offline.filesSaved')}</span>
              )}
              {downloading && progress.total > 0 && (
                <progress aria-label={t('offline.downloading')} value={progress.done} max={progress.total} />
              )}
              {incomplete && (
                <button className="button" type="button" disabled={busy} aria-label={t('offline.discard') + ' ' + language.label}
                  onClick={() => void remove(code, true)}>{t('offline.discard')}</button>
              )}
              {installed && (
                <button className="button" type="button" disabled={busy} aria-label={t('offline.remove') + ' ' + language.label}
                  onClick={() => void remove(code)}>{t('offline.remove')}</button>
              )}
            </li>
          );
        })}
      </ul>
      {plan && <p role="status">{t('offline.size')} {formatBytes(plan.bytes)}{plan.missingSizes ? ` · ${t('offline.partialSize')}` : ''}</p>}
      {chosen.length > 0 && !plan && (!currentEstimate?.error || busy) && !error && !storageError && (
        <p role="status">{t('offline.estimating')}</p>
      )}
      <div className="offline-actions">
        <button type="button" className="button" disabled={busy || storageError || chosen.length === 0}
          onClick={() => void download()}>
          {t(resuming ? 'offline.resume' : 'offline.download')}
        </button>
        {busy && controller.current && (
          <button type="button" className="button" onClick={() => controller.current?.abort()}>
            {t(progress ? 'offline.pause' : 'offline.cancel')}
          </button>
        )}
      </div>
      {message && <p role="status">{t(message)}</p>}
      {(error || (!busy && currentEstimate?.error)) && (
        <p role="alert">{t(error || currentEstimate?.error || 'offline.failed')}</p>
      )}
    </section>
  );
}
