import { mediaUrl } from '../../lib/media';
import { SelectField } from '../ui/FormField';

export interface CoverAsset {
  id: string;
  object_key: string;
  original_name: string;
}

interface ElementTypeCoverFieldProps {
  assets: CoverAsset[];
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}

export function ElementTypeCoverField({ assets, value, onChange, disabled }: ElementTypeCoverFieldProps) {
  const selected = assets.find((asset) => asset.id === value);

  return (
    <div className="stack-form">
      <SelectField label="Imagen de portada en la guía" value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled}>
        <option value="">Usar la imagen general de Utrera</option>
        {value && !selected ? <option value={value}>Imagen actual no disponible</option> : null}
        {assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.original_name || asset.object_key}</option>)}
      </SelectField>
      {selected ? <img className="route-admin-preview" src={mediaUrl(selected.object_key)} alt="" /> : null}
    </div>
  );
}
