import { useState } from 'react';
import { CategoryIcon } from '../CategoryIcon';
import { categoryIconOptions, configuredCategoryIcon } from '../category-icons';

export function CategoryIconPicker({ name, label, value }: { name: string; label: string; value?: string }) {
  const [selected, setSelected] = useState(() => configuredCategoryIcon(value)?.value ?? '');
  const current = configuredCategoryIcon(selected);

  return (
    <details className="admin-icon-picker">
      <summary>
        <span className="admin-icon-preview">
          {current && <CategoryIcon icon={current.value} size={18} />}
          {label} · {current?.label ?? 'Automático'}
        </span>
      </summary>
      <fieldset>
        <legend className="sr-only">{label}</legend>
        <div className="admin-icon-options">
          {[{ value: '', label: 'Automático' }, ...categoryIconOptions].map((option) => (
            <label className="admin-icon-choice" key={option.value}>
              <input type="radio" name={name} value={option.value}
                checked={option.value === selected} onChange={() => setSelected(option.value)} />
              {option.value && <CategoryIcon icon={option.value} size={20} />}
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </details>
  );
}
