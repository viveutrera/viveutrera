import { useId, type KeyboardEvent, type ReactNode } from 'react';

const labels = { general: 'Datos generales', translations: 'Traducciones', audios: 'Audios', history: 'Historial' };
export type DetailTab = keyof typeof labels;

export function DetailTabs({ tabs, active, onChange, locked, children }: {
  tabs: DetailTab[];
  active: DetailTab;
  onChange: (tab: DetailTab) => void;
  locked: boolean;
  children: ReactNode;
}) {
  const id = useId();

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (locked) return;
    const offsets = { ArrowLeft: -1, ArrowRight: 1 } as const;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowRight'
        ? (index + offsets[event.key] + tabs.length) % tabs.length : undefined;
    if (next === undefined) return;
    event.preventDefault();
    onChange(tabs[next]);
    document.getElementById(id + '-' + tabs[next])?.focus();
  }

  return (
    <>
      <div className="admin-detail-tabs" role="tablist" aria-label="Detalle del registro">
        {tabs.map((tab, index) => (
          <button type="button" className="button" role="tab" key={tab} id={id + '-' + tab}
            aria-controls={id + '-panel'} aria-selected={active === tab} tabIndex={active === tab ? 0 : -1}
            disabled={locked && active !== tab} onKeyDown={(event) => move(event, index)} onClick={() => onChange(tab)}>
            {labels[tab]}
          </button>
        ))}
      </div>
      <div id={id + '-panel'} role="tabpanel" className="admin-detail-panel" aria-labelledby={id + '-' + active}
        tabIndex={0}>
        {children}
      </div>
    </>
  );
}
