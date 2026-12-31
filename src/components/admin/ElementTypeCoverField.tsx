import { useEffect, useState } from 'react';
import { adminRepository } from '../../data/supabaseRepository';
import { prepareImageUpload } from '../../lib/imageCompression';
import { mediaUrl } from '../../lib/media';
import { canUseUploadApi, deleteMediaFiles, uploadMediaFile } from '../../lib/uploadApi';
import { Button } from '../ui/Button';
import { FormField, SelectField } from '../ui/FormField';

export interface CoverAsset {
  id: string;
  object_key: string;
  original_name: string;
}

interface ElementTypeCoverFieldProps {
  assets: CoverAsset[];
  value: string;
  onChange: (value: string) => void;
  onUploaded: (asset: CoverAsset) => void;
  onUploadingChange: (uploading: boolean) => void;
  disabled: boolean;
}

const acceptedImages = 'image/jpeg,image/png,image/webp,image/gif';

export function ElementTypeCoverField({ assets, value, onChange, onUploaded, onUploadingChange, disabled }: ElementTypeCoverFieldProps) {
  const [isUploadOpen, setUploadOpen] = useState(false);
  const [file, setFile] = useState<File>();
  const [previewUrl, setPreviewUrl] = useState('');
  const [progress, setProgress] = useState<number>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const isUploading = progress !== undefined;
  const isBusy = disabled || isUploading;
  const selected = assets.find((asset) => asset.id === value);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function closeUpload() {
    setFile(undefined);
    setPreviewUrl('');
    setUploadOpen(false);
    setError('');
  }

  async function uploadCover() {
    if (!file || isBusy) return;
    onUploadingChange(true);
    setProgress(0);
    setError('');
    setNotice('Optimizando imagen…');
    try {
      const asset = await saveCoverImage(file, (percent) => {
        setProgress(percent);
        setNotice(percent < 90 ? 'Subiendo imagen y miniatura…' : 'Guardando imagen…');
      });
      onUploaded(asset);
      closeUpload();
      setNotice('Imagen subida y seleccionada. Guarda el tipo para aplicar la portada.');
    } catch (failure) {
      setNotice('');
      setError(failure instanceof Error ? failure.message : 'No se pudo subir la imagen de portada.');
    } finally {
      setProgress(undefined);
      onUploadingChange(false);
    }
  }

  return (
    <div className="stack-form">
      <SelectField label="Imagen de portada en la guía" value={value} onChange={(event) => {
        onChange(event.target.value);
        setNotice('');
      }} disabled={isBusy}>
        <option value="">Usar la imagen general de Utrera</option>
        {value && !selected ? <option value={value}>Imagen actual no disponible</option> : null}
        {assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.original_name || asset.object_key}</option>)}
      </SelectField>
      {selected && !file ? <img className="route-admin-preview" src={mediaUrl(selected.object_key)} alt="Vista previa de la portada" /> : null}
      {isUploadOpen ? (
        <div className="stack-form">
          <FormField label="Archivo de imagen" type="file" accept={acceptedImages} disabled={isBusy} onChange={(event) => {
            const picked = event.target.files?.[0];
            setNotice('');
            setError('');
            setPreviewUrl('');
            if (picked && (!acceptedImages.split(',').includes(picked.type) || !picked.size || picked.size > 50 * 1024 * 1024)) {
              event.target.value = '';
              setFile(undefined);
              setError('Elige una imagen JPG, PNG, WebP o GIF de hasta 50 MB.');
              return;
            }
            setFile(picked);
          }} />
          {file && previewUrl ? <img className="route-admin-preview" src={previewUrl} alt="Vista previa del archivo seleccionado" /> : null}
          {isUploading ? <progress value={progress} max={100} aria-label="Progreso de subida" /> : null}
          <div className="button-row">
            <Button type="button" variant="ghost" onClick={closeUpload} disabled={isBusy}>Cancelar subida</Button>
            <Button type="button" onClick={uploadCover} disabled={isBusy || !file}>Subir y seleccionar</Button>
          </div>
        </div>
      ) : (
        <div className="button-row">
          <Button type="button" variant="secondary" disabled={disabled || !canUseUploadApi()} onClick={() => {
            setNotice('');
            setUploadOpen(true);
          }}>Subir imagen</Button>
        </div>
      )}
      {notice ? <p className="hint" role="status">{notice}</p> : null}
      {error ? <p className="state state-error" role="alert">{error}</p> : null}
    </div>
  );
}

async function saveCoverImage(file: File, onProgress: (progress: number) => void): Promise<CoverAsset> {
  const prepared = await prepareImageUpload(file).catch(() => {
    throw new Error('No se pudo leer o preparar la imagen seleccionada.');
  });
  const uploadedKeys: string[] = [];
  let registrationStarted = false;

  try {
    const { asset } = await uploadMediaFile(prepared.mainFile, 'site', (percent) => onProgress(Math.round(percent * 0.7)));
    uploadedKeys.push(asset.object_key);
    const thumbnail = await uploadMediaFile(prepared.thumbnailFile, 'site', (percent) => onProgress(70 + Math.round(percent * 0.19)));
    uploadedKeys.push(thumbnail.asset.object_key);
    onProgress(90);
    registrationStarted = true;
    const saved = await adminRepository.saveMediaAsset({
      ...asset,
      original_name: file.name,
      width: prepared.width,
      height: prepared.height
    });
    await adminRepository.saveMediaVariant({
      media_asset_id: saved.id,
      variant: 'thumbnail',
      object_key: thumbnail.asset.object_key,
      file_size: prepared.thumbnailFile.size,
      width: prepared.thumbnailWidth,
      height: prepared.thumbnailHeight
    });
    return { id: saved.id, object_key: asset.object_key, original_name: file.name };
  } catch (failure) {
    if (!registrationStarted && uploadedKeys.length) {
      await deleteMediaFiles(uploadedKeys).catch(() => undefined);
    }
    throw failure;
  }
}
