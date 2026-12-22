import { Trash2 } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import {
  coordinateText, fieldOptions, parseCoordinates,
  type Catalog, type CatalogRow, type Field, type FieldValue, type Section,
} from './catalog';

import { CategoryIconPicker } from './CategoryIconPicker';

interface Props {
  section: Section;
  catalog: Catalog;
  row?: CatalogRow;
  headingId?: string;
  language?: string;
  saving: boolean;
  serverError: string;
  cancel: () => void;
  remove?: { label: string; onClick: () => void };
  save: (values: Record<string, FieldValue>) => Promise<void>;
}

const coordinateExample = '37.1763739338085, -5.784843619037251';

function lockedField(field: Field, row?: CatalogRow) {
  return Boolean(row && (field.fixed || (row.is_default && ['active', 'text_enabled'].includes(field.name))));
}

export function EntryForm({ section, catalog, row, headingId = 'record-heading', language, saving, serverError, save, cancel, remove }: Props) {
  const formId = useId();
  const [error, setError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const values: Record<string, FieldValue> = {};
    for (const field of section.fields) {
      if (lockedField(field, row)) continue;
      const raw = String(form.get(field.name) ?? '').trim();
      if (field.required && !raw) {
        setError(`Rellena el campo «${field.label}».`);
        return;
      }
      if (field.kind === 'coordinates') {
        const pair = parseCoordinates(raw);
        if (!pair) {
          setError(`Introduce una latitud entre −90 y 90 y una longitud entre −180 y 180, separadas por una coma. Ejemplo: ${coordinateExample}.`);
          return;
        }
        Object.assign(values, pair);
      } else if (field.kind === 'checkbox') values[field.name] = form.has(field.name);
      else if (field.kind === 'number') values[field.name] = raw ? Number(raw) : null;
      else values[field.name] = raw || null;
    }

    setError('');
    void save(values);
  }

  return (
    <form onSubmit={submit} aria-labelledby={headingId}>
      <fieldset disabled={saving}>
        {section.fields.map((field) => {
          const disabled = lockedField(field, row);
          const value = row?.[field.name] ?? field.initial;
          const id = formId + '-' + field.name;

          if (field.kind === 'checkbox') {
            return (
              <label key={field.name} className="admin-check" htmlFor={id}>
                <input id={id} name={field.name} type="checkbox" defaultChecked={Boolean(value)} disabled={disabled} />
                {field.label}
              </label>
            );
          }

          if (field.kind === 'category-icon') {
            return <CategoryIconPicker key={field.name} name={field.name} label={field.label}
              value={typeof value === 'string' ? value : undefined} />;
          }

          if (field.kind === 'coordinates') {
            return (
              <div key={field.name} className="admin-field">
                <label htmlFor={id}>{field.label}</label>
                <input id={id} name={field.name} type="text" defaultValue={coordinateText(row)}
                  placeholder={coordinateExample} autoComplete="off" aria-describedby="coordinate-help" />
                <small id="coordinate-help">Latitud primero y longitud después. Usa punto decimal y separa ambos valores con una coma.</small>
              </div>
            );
          }

          return (
            <label key={field.name} className="admin-field" htmlFor={id}>
              {field.label}
              {field.kind === 'textarea' ? (
                <textarea id={id} lang={language} dir={language ? 'auto' : undefined} name={field.name} rows={3} defaultValue={String(value ?? '')}
                  required={field.required} disabled={disabled} />
              ) : field.kind === 'select' ? (
                <select id={id} name={field.name} defaultValue={String(value ?? '')}
                  required={field.required} disabled={disabled}>
                  <option value="">Seleccionar</option>
                  {[...fieldOptions(field, catalog, value)].sort((a, b) => a.label.localeCompare(b.label, 'es')).map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              ) : (
                <input id={id} lang={language} dir={language ? 'auto' : undefined} name={field.name} type={field.kind ?? 'text'} defaultValue={String(value ?? '')}
                  autoComplete={field.kind === 'tel' || field.kind === 'email' ? field.kind : undefined}
                  required={field.required} disabled={disabled} pattern={field.pattern} maxLength={field.maxLength} />
              )}
            </label>
          );
        })}
        {section.key === 'locations' && (
          <p>Para aparecer en la guía, la ficha necesita una categoría activa y una traducción publicada.</p>
        )}
        <div className="admin-actions">
          <button className="button admin-primary" type="submit">{saving ? 'Guardando…' : 'Guardar cambios'}</button>
          <button className="button" type="button" onClick={cancel}>Cancelar</button>
          {remove && <button className="button admin-danger" type="button" onClick={remove.onClick}>
            <Trash2 size={18} aria-hidden="true" /> {remove.label}
          </button>}
        </div>
      </fieldset>
      {(error || serverError) && <p className="admin-form-error" role="alert">{error || serverError}</p>}
    </form>
  );
}
