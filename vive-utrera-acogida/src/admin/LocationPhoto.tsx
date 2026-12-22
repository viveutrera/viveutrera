import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { optimizePhoto, type PhotoResult } from './photo';
import { errorMessage } from './api';

interface Props {
  path: string | null;
  changePhoto: (image: Blob | null) => Promise<PhotoResult>;
}

export function LocationPhoto({ path, changePhoto }: Props) {
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState<{ image: Blob; url: string }>();
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const mounted = useRef(false);
  const disabled = busy || preparing;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const url = preview?.url;
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [preview]);

  function switchEditor(next: boolean) {
    setEditing(next);
    setPreview(undefined);
    setConfirmRemove(false);
    setMessage('');
    setError('');
  }

  async function selectImage(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setPreview(undefined);
    setError('');
    setPreparing(true);
    try {
      const image = await optimizePhoto(file);
      if (mounted.current) setPreview({ image, url: URL.createObjectURL(image) });
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setPreparing(false);
    }
  }

  async function save(image: Blob | null) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await changePhoto(image);
      switchEditor(false);
      setMessage(result.cleaned
        ? (image ? 'Fotografía guardada.' : 'Fotografía eliminada.')
        : 'Se actualizó la ficha. Queda por retirar el archivo anterior del alojamiento.');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-form admin-photo" aria-label="Fotografía de la localización">
      <div className="admin-form-heading">
        <h2>Fotografía</h2>
        <div className="admin-actions">
          <button type="button" className="button" disabled={disabled} onClick={() => switchEditor(!editing)}>
            {editing ? 'Cancelar edición de fotografía' : path ? 'Editar fotografía' : 'Nueva fotografía'}
          </button>
          {path && !confirmRemove && (
            <button type="button" className="button" disabled={disabled} onClick={() => {
              switchEditor(false);
              setConfirmRemove(true);
            }}>Eliminar fotografía</button>
          )}
        </div>
      </div>
      {path
        ? <img className="admin-photo-preview" src={path} alt="Fotografía actual" />
        : <p>Esta localización todavía no tiene fotografía.</p>}
      {editing && (
        <>
          <label className="admin-field">
            {path ? 'Seleccionar una fotografía de sustitución' : 'Seleccionar fotografía'}
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled}
              onChange={(event) => void selectImage(event)} />
          </label>
          {preparing && <p role="status">Optimizando fotografía…</p>}
          {preview && (
            <div className="admin-photo">
              <img className="admin-photo-preview" src={preview.url} alt="Vista previa de la nueva fotografía" />
              <p>WebP · {Math.ceil(preview.image.size / 1024)} KiB</p>
              <div className="admin-actions">
                <button type="button" className="button admin-primary" disabled={busy}
                  onClick={() => void save(preview.image)}>{path ? 'Sustituir fotografía' : 'Guardar fotografía'}</button>
                <button type="button" className="button" disabled={busy}
                  onClick={() => setPreview(undefined)}>Descartar</button>
              </div>
            </div>
          )}
        </>
      )}
      {confirmRemove && (
        <div className="admin-actions">
          <p>¿Eliminar la fotografía de esta ficha?</p>
          <button type="button" className="button" disabled={busy}
            onClick={() => void save(null)}>Confirmar eliminación</button>
          <button type="button" className="button" disabled={busy}
            onClick={() => setConfirmRemove(false)}>Cancelar eliminación</button>
        </div>
      )}
      {busy && <p role="status">Guardando fotografía…</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
