import { FormEvent, useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FormField, TextAreaField } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { adminRepository, canUseSupabase, contactContentKey, defaultContactContent, normalizeContactContent } from '../../data/supabaseRepository';
import { prepareImageUpload } from '../../lib/imageCompression';
import { mediaUrl } from '../../lib/media';
import { publicPath } from '../../lib/routing';
import { canUseUploadApi, deleteMediaFiles, uploadMediaFile } from '../../lib/uploadApi';
import { validateRequired } from '../../lib/validation';

interface LanguageRow {
  id: string;
  code: string;
  native_name: string;
  sort_order: number;
}

interface SettingsTranslation {
  language_id: string;
  hero_title: string;
  hero_slogan: string;
  hero_description: string;
  city_title: string;
  city_text: string;
  language_card_text: string;
  language_card_button: string;
  collaborator_section_title?: string | null;
  collaborator_section_text: string;
  special_collaborator_label: string;
  footer_donations_label: string;
  footer_collaborators_label: string;
  footer_home_label: string;
  footer_guide_label: string;
  footer_administration_label: string;
  footer_hosts_label: string;
  nearby_places_button_label: string;
  seo_title: string;
  seo_description: string;
}

interface MediaAssetRow {
  id?: string;
  object_key: string;
  media_type: 'image' | 'audio' | 'logo' | 'file';
  original_name: string;
  mime_type?: string;
  file_size?: number;
  width?: number | null;
  height?: number | null;
  duration_seconds?: number | null;
  media_variants?: Array<{ variant: string; object_key: string; file_size?: number; width?: number | null; height?: number | null }> | null;
}

interface SiteSettingRow {
  key: string;
  value_json: { media_asset_id?: string; object_key?: string; [key: string]: unknown } | null;
}

const emptyTranslation = (languageId: string): SettingsTranslation => ({
  language_id: languageId,
  hero_title: '',
  hero_slogan: '',
  hero_description: '',
  city_title: '',
  city_text: '',
  language_card_text: '',
  language_card_button: '',
  collaborator_section_text: '',
  special_collaborator_label: '',
  footer_donations_label: '',
  footer_collaborators_label: '',
  footer_home_label: '',
  footer_guide_label: '',
  footer_administration_label: '',
  footer_hosts_label: '',
  nearby_places_button_label: '',
  seo_title: '',
  seo_description: ''
});

export function AdminSettings() {
  const [languages, setLanguages] = useState<LanguageRow[]>([]);
  const [translations, setTranslations] = useState<Record<string, SettingsTranslation>>({});
  const [mediaAssets, setMediaAssets] = useState<MediaAssetRow[]>([]);
  const [heroLogoMediaId, setHeroLogoMediaId] = useState('');
  const [heroMediaId, setHeroMediaId] = useState('');
  const [cityMediaId, setCityMediaId] = useState('');
  const [contactForm, setContactForm] = useState(defaultContactContent);
  const [activeMediaSlot, setActiveMediaSlot] = useState<'hero_logo_media' | 'hero_media' | 'city_media'>();
  const [mediaUploadFile, setMediaUploadFile] = useState<File>();
  const [mediaFileInputKey, setMediaFileInputKey] = useState(0);
  const [mediaUploadPreview, setMediaUploadPreview] = useState<{
    url?: string;
    originalSize?: number;
    optimizedSize?: number;
    thumbnailSize?: number;
    width?: number;
    height?: number;
    progress?: number;
    warnings?: string[];
    status?: string;
    result?: 'success' | 'error';
  }>({});
  const [activeLanguageId, setActiveLanguageId] = useState('');
  const [editingLanguageId, setEditingLanguageId] = useState<string>();
  const [isLoading, setLoading] = useState(true);
  const [isSubmitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successModal, setSuccessModal] = useState('');

  useEffect(() => {
    if (!canUseSupabase()) {
      setLoading(false);
      return;
    }

    Promise.all([
      adminRepository.listLanguages(),
      adminRepository.listSiteTranslations(),
      adminRepository.listMediaAssets(),
      adminRepository.listSiteSettings()
    ])
      .then(([languageRows, translationRows, mediaRows, settingRows]) => {
        const activeLanguages = (languageRows as unknown as LanguageRow[]).sort((a, b) => a.sort_order - b.sort_order);
        const nextTranslations: Record<string, SettingsTranslation> = {};
        const imageRows = (mediaRows as unknown as MediaAssetRow[]).filter((item) => item.media_type === 'image' || item.media_type === 'logo');
        const settings = settingRows as unknown as SiteSettingRow[];

        activeLanguages.forEach((language) => {
          const saved = (translationRows as unknown as SettingsTranslation[]).find((item) => item.language_id === language.id);
          nextTranslations[language.id] = saved ?? emptyTranslation(language.id);
        });

        setLanguages(activeLanguages);
        setTranslations(nextTranslations);
        setMediaAssets(imageRows);
        setActiveLanguageId(activeLanguages[0]?.id ?? '');
        setHeroLogoMediaId(resolveMediaId(settings.find((setting) => setting.key === 'hero_logo_media'), imageRows));
        setHeroMediaId(resolveMediaId(settings.find((setting) => setting.key === 'hero_media'), imageRows));
        setCityMediaId(resolveMediaId(settings.find((setting) => setting.key === 'city_media'), imageRows));
        setContactForm(normalizeContactContent(settings.find((setting) => setting.key === contactContentKey)?.value_json));
      })
      .catch(() => setError('No se pudo cargar la configuracion.'))
      .finally(() => setLoading(false));
  }, []);

  function update(languageId: string, field: keyof Omit<SettingsTranslation, 'language_id'>, value: string) {
    setTranslations((current) => ({
      ...current,
      [languageId]: {
        ...(current[languageId] ?? emptyTranslation(languageId)),
        [field]: value
      }
    }));
  }

  async function uploadSettingMedia(event: FormEvent) {
    event.preventDefault();
    if (!activeMediaSlot || !mediaUploadFile) {
      setMediaUploadPreview((current) => ({ ...current, result: 'error', status: 'Selecciona una imagen para subir.' }));
      return;
    }
    if (!canUseUploadApi()) {
      setMediaUploadPreview((current) => ({ ...current, result: 'error', status: 'Falta configurar VITE_UPLOAD_API_URL.' }));
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      setMediaUploadPreview((current) => ({ ...current, status: 'Optimizando imagen en el navegador...' }));
      const prepared = await prepareImageUpload(mediaUploadFile);
      setMediaUploadPreview((current) => ({
        ...current,
        optimizedSize: prepared.mainFile.size,
        thumbnailSize: prepared.thumbnailFile.size,
        width: prepared.width,
        height: prepared.height,
        warnings: prepared.warnings,
        status: 'Subiendo imagen y miniatura al alojamiento...'
      }));
      const [mainResult, thumbnailResult] = await Promise.all([
        uploadMediaFile(prepared.mainFile, 'site', (progress) => {
          setMediaUploadPreview((current) => ({ ...current, progress: Math.round(progress * 0.7), status: `Subiendo imagen: ${progress}%` }));
        }),
        uploadMediaFile(prepared.thumbnailFile, 'site', (progress) => {
          setMediaUploadPreview((current) => ({ ...current, progress: 70 + Math.round(progress * 0.2), status: `Subiendo miniatura: ${progress}%` }));
        })
      ]);
      setMediaUploadPreview((current) => ({ ...current, progress: 92, status: 'Guardando metadatos en Supabase...' }));
      const saved = await adminRepository.saveMediaAsset({
        ...mainResult.asset,
        mime_type: prepared.mainFile.type,
        original_name: prepared.mainFile.name,
        file_size: prepared.mainFile.size,
        width: prepared.width,
        height: prepared.height,
        duration_seconds: null
      }) as { id: string };
      await adminRepository.saveMediaVariant({
        media_asset_id: saved.id,
        variant: 'thumbnail',
        object_key: thumbnailResult.asset.object_key,
        file_size: prepared.thumbnailFile.size,
        width: prepared.thumbnailWidth,
        height: prepared.thumbnailHeight
      });
      const nextAsset: MediaAssetRow = {
        id: saved.id,
        object_key: mainResult.asset.object_key,
        media_type: 'image',
        mime_type: prepared.mainFile.type,
        original_name: prepared.mainFile.name,
        file_size: prepared.mainFile.size,
        width: prepared.width,
        height: prepared.height,
        media_variants: [{ variant: 'thumbnail', object_key: thumbnailResult.asset.object_key, file_size: prepared.thumbnailFile.size, width: prepared.thumbnailWidth, height: prepared.thumbnailHeight }]
      };
      await adminRepository.saveSiteSetting(activeMediaSlot, settingPayload(nextAsset));
      setMediaAssets((current) => [...current, nextAsset]);
      setSlotMediaId(activeMediaSlot, saved.id);
      setMediaUploadPreview({ progress: 100, result: 'success', status: 'Imagen subida correctamente.' });
      setSuccessModal(`Imagen subida correctamente: ${prepared.mainFile.name}. Original: ${formatBytes(mediaUploadFile.size)}. Optimizada: ${formatBytes(prepared.mainFile.size)}. Miniatura: ${formatBytes(prepared.thumbnailFile.size)}.`);
      closeMediaUploadModal();
    } catch (caught) {
      setMediaUploadPreview({ result: 'error', status: caught instanceof Error ? caught.message : 'No se pudo subir la imagen.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteSettingMedia(slot: 'hero_logo_media' | 'hero_media' | 'city_media') {
    const asset = mediaAssets.find((item) => item.id === slotMediaId(slot));
    setError('');
    setSubmitting(true);
    try {
      await adminRepository.saveSiteSetting(slot, {});
      setSlotMediaId(slot, '');
      if (asset?.id && canUseUploadApi()) {
        const usage = await adminRepository.getMediaAssetUsage(asset.id);
        const totalUsage = usage.images + usage.audios + usage.collaborators + usage.siteSettings + usage.routes;
        if (totalUsage === 0) {
          const objectKeys = [asset.object_key, ...(asset.media_variants ?? []).map((variant) => variant.object_key)];
          await deleteMediaFiles(objectKeys);
          await adminRepository.deleteMediaAsset(asset.id);
          setMediaAssets((current) => current.filter((item) => item.id !== asset.id));
          setSuccessModal('Imagen borrada del almacenamiento y de Supabase.');
        } else {
          setSuccessModal('Imagen quitada de configuracion. El archivo sigue en uso en otro contenido.');
        }
      } else {
        setSuccessModal('Imagen quitada de configuracion.');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo borrar la imagen.');
    } finally {
      setSubmitting(false);
    }
  }

  async function selectMediaUploadFile(file?: File) {
    if (mediaUploadPreview.url) URL.revokeObjectURL(mediaUploadPreview.url);
    setMediaUploadFile(file);
    if (!file) {
      setMediaUploadPreview({});
      return;
    }
    setMediaUploadPreview({
      url: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
      originalSize: file.size,
      status: 'Fichero preparado para subir.'
    });
    if (file.type.startsWith('image/')) {
      try {
        const bitmap = await createImageBitmap(file);
        setMediaUploadPreview((current) => ({ ...current, width: bitmap.width, height: bitmap.height }));
        bitmap.close();
      } catch {
        setMediaUploadPreview((current) => ({ ...current, status: 'No se pudieron leer las dimensiones de la imagen.' }));
      }
    }
  }

  function openMediaUploadModal(slot: 'hero_logo_media' | 'hero_media' | 'city_media') {
    setActiveMediaSlot(slot);
    setMediaUploadFile(undefined);
    setMediaUploadPreview({});
  }

  function closeMediaUploadModal() {
    if (mediaUploadPreview.url) URL.revokeObjectURL(mediaUploadPreview.url);
    setActiveMediaSlot(undefined);
    setMediaUploadFile(undefined);
    setMediaFileInputKey((current) => current + 1);
    setMediaUploadPreview({});
  }

  function slotMediaId(slot: 'hero_logo_media' | 'hero_media' | 'city_media') {
    if (slot === 'hero_logo_media') return heroLogoMediaId;
    if (slot === 'hero_media') return heroMediaId;
    return cityMediaId;
  }

  function setSlotMediaId(slot: 'hero_logo_media' | 'hero_media' | 'city_media', value: string) {
    if (slot === 'hero_logo_media') setHeroLogoMediaId(value);
    if (slot === 'hero_media') setHeroMediaId(value);
    if (slot === 'city_media') setCityMediaId(value);
  }

  async function saveTranslation(event: FormEvent, language: LanguageRow) {
    event.preventDefault();
    setError('');

    const validationError = validateTranslation(translations[language.id] ?? emptyTranslation(language.id), language);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      await adminRepository.saveSiteTranslations([translations[language.id] ?? emptyTranslation(language.id)]);
      setEditingLanguageId(undefined);
      setSuccessModal(`Textos de ${language.native_name} guardados correctamente.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudieron guardar los textos.');
    } finally {
      setSubmitting(false);
    }
  }

  async function saveContact(event: FormEvent) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await adminRepository.saveSiteSetting(contactContentKey, { ...contactForm });
      setSuccessModal('Datos de contacto guardados correctamente.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudieron guardar los datos de contacto.');
    } finally {
      setSubmitting(false);
    }
  }

  if (!canUseSupabase()) return <EmptyState title="Supabase no configurado" message="Configura las variables remotas antes de editar contenido real." />;
  if (isLoading) return <LoadingState />;

  return (
    <section className="admin-section">
      <h1>Configuracion</h1>
      {error ? <ErrorState message={error} /> : null}
      <div className="stack-form">
        <Card>
          <h2>Imagenes principales</h2>
          <div className="site-media-settings-grid">
            <SiteMediaCard
              title="Imagen portada hero"
              asset={mediaAssets.find((asset) => asset.id === heroLogoMediaId)}
              fallbackObjectKey="brand/logo-vive-utrera.png"
              isSubmitting={isSubmitting}
              onUpload={() => openMediaUploadModal('hero_logo_media')}
              onDelete={() => deleteSettingMedia('hero_logo_media')}
            />
            <SiteMediaCard
              title="Imagen fondo hero"
              asset={mediaAssets.find((asset) => asset.id === heroMediaId)}
              isSubmitting={isSubmitting}
              onUpload={() => openMediaUploadModal('hero_media')}
              onDelete={() => deleteSettingMedia('hero_media')}
            />
            <SiteMediaCard
              title="Imagen ciudad / guia"
              asset={mediaAssets.find((asset) => asset.id === cityMediaId)}
              isSubmitting={isSubmitting}
              onUpload={() => openMediaUploadModal('city_media')}
              onDelete={() => deleteSettingMedia('city_media')}
            />
          </div>
        </Card>
        <Card>
          <h2>Contacto</h2>
          <form className="stack-form" onSubmit={saveContact}>
            <div className="admin-form admin-form-wide">
              <FormField label="Enlace Facebook" type="url" value={contactForm.facebookUrl} onChange={(event) => setContactForm((current) => ({ ...current, facebookUrl: event.target.value }))} placeholder="https://facebook.com/..." />
              <FormField label="Enlace Instagram" type="url" value={contactForm.instagramUrl} onChange={(event) => setContactForm((current) => ({ ...current, instagramUrl: event.target.value }))} placeholder="https://instagram.com/..." />
              <FormField label="Enlace X" type="url" value={contactForm.xUrl} onChange={(event) => setContactForm((current) => ({ ...current, xUrl: event.target.value }))} placeholder="https://x.com/..." />
              <FormField label="Email contacto" type="email" value={contactForm.email} onChange={(event) => setContactForm((current) => ({ ...current, email: event.target.value }))} placeholder="contacto@ejemplo.es" />
              <FormField label="Direccion" value={contactForm.address} onChange={(event) => setContactForm((current) => ({ ...current, address: event.target.value }))} />
              <FormField label="Telefono" type="tel" value={contactForm.phone} onChange={(event) => setContactForm((current) => ({ ...current, phone: event.target.value }))} />
            </div>
            <div className="admin-title-row"><span /><Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Guardando...' : 'Guardar contacto'}</Button></div>
          </form>
        </Card>
        <Card>
          <h2>Textos por idioma</h2>
          <div className="settings-tabs" role="tablist" aria-label="Idiomas de configuracion">
            {languages.map((language) => (
              <button
                key={language.id}
                type="button"
                role="tab"
                aria-selected={activeLanguageId === language.id}
                className={activeLanguageId === language.id ? 'active' : ''}
                onClick={() => setActiveLanguageId(language.id)}
              >
                <img className="settings-tab-flag" src={publicPath(`flags/flag-${language.code}.png`)} alt="" />
                {language.native_name}
              </button>
            ))}
          </div>
          {languages.map((language) => {
            const translation = translations[language.id] ?? emptyTranslation(language.id);
            const isActive = activeLanguageId === language.id;
            const isEditing = editingLanguageId === language.id;
            return (
              <form
                key={language.id}
                className={isActive ? 'settings-language-panel stack-form' : 'settings-language-panel stack-form hidden'}
                role="tabpanel"
                onSubmit={(event) => saveTranslation(event, language)}
              >
                <div className="admin-title-row">
                  <h3>{language.native_name}</h3>
                  <div className="button-row">
                    <Button type="button" variant="secondary" disabled={isEditing || isSubmitting} onClick={() => setEditingLanguageId(language.id)}>Editar</Button>
                    <Button type="submit" disabled={!isEditing || isSubmitting}>{isSubmitting && isEditing ? 'Guardando...' : 'Guardar'}</Button>
                  </div>
                </div>
              <div className="admin-form admin-form-wide">
                <FormField label="Titulo hero" value={translation.hero_title} onChange={(event) => update(language.id, 'hero_title', event.target.value)} required readOnly={!isEditing} />
                <FormField className="wide-input" label="Eslogan hero" value={translation.hero_slogan} onChange={(event) => update(language.id, 'hero_slogan', event.target.value)} required readOnly={!isEditing} />
                <TextAreaField label="Descripcion hero" value={translation.hero_description} onChange={(event) => update(language.id, 'hero_description', event.target.value)} required readOnly={!isEditing} />
                <FormField label="Titulo ciudad" value={translation.city_title} onChange={(event) => update(language.id, 'city_title', event.target.value)} required readOnly={!isEditing} />
                <TextAreaField label="Texto ciudad" value={translation.city_text} onChange={(event) => update(language.id, 'city_text', event.target.value)} required readOnly={!isEditing} />
                <TextAreaField label="Texto tarjeta idioma" value={translation.language_card_text} onChange={(event) => update(language.id, 'language_card_text', event.target.value)} required readOnly={!isEditing} />
                <FormField label="Boton tarjeta idioma" value={translation.language_card_button} onChange={(event) => update(language.id, 'language_card_button', event.target.value)} required readOnly={!isEditing} />
                <FormField label="Título sección colaboradores" value={translation.collaborator_section_title ?? ''} placeholder="Colaboradores" onChange={(event) => update(language.id, 'collaborator_section_title', event.target.value)} readOnly={!isEditing} />
                <TextAreaField label="Texto seccion colaboradores" value={translation.collaborator_section_text} onChange={(event) => update(language.id, 'collaborator_section_text', event.target.value)} readOnly={!isEditing} />
                <FormField label="Etiqueta colaborador especial" value={translation.special_collaborator_label} onChange={(event) => update(language.id, 'special_collaborator_label', event.target.value)} readOnly={!isEditing} />
                <FormField label="Enlace pie: Donativos" value={translation.footer_donations_label} onChange={(event) => update(language.id, 'footer_donations_label', event.target.value)} required readOnly={!isEditing} />
                <FormField label="Enlace pie: Colaboradores" value={translation.footer_collaborators_label} onChange={(event) => update(language.id, 'footer_collaborators_label', event.target.value)} required readOnly={!isEditing} />
                <FormField label="Enlace pie: Inicio" value={translation.footer_home_label} onChange={(event) => update(language.id, 'footer_home_label', event.target.value)} required readOnly={!isEditing} />
                <FormField label="Enlace pie: Guia" value={translation.footer_guide_label} onChange={(event) => update(language.id, 'footer_guide_label', event.target.value)} required readOnly={!isEditing} />
                <FormField label="Enlace pie: Administracion" value={translation.footer_administration_label} onChange={(event) => update(language.id, 'footer_administration_label', event.target.value)} required readOnly={!isEditing} />
                <FormField label="Enlace pie: Anfitriones" value={translation.footer_hosts_label} onChange={(event) => update(language.id, 'footer_hosts_label', event.target.value)} required readOnly={!isEditing} />
                <FormField label="Boton Lugares proximos" value={translation.nearby_places_button_label} onChange={(event) => update(language.id, 'nearby_places_button_label', event.target.value)} required readOnly={!isEditing} />
                <FormField label="SEO titulo" value={translation.seo_title} onChange={(event) => update(language.id, 'seo_title', event.target.value)} required readOnly={!isEditing} />
                <TextAreaField label="SEO descripcion" value={translation.seo_description} onChange={(event) => update(language.id, 'seo_description', event.target.value)} required readOnly={!isEditing} />
              </div>
              </form>
            );
          })}
        </Card>
      </div>
      <Modal title="Configuracion guardada" isOpen={Boolean(successModal)} onClose={() => setSuccessModal('')}>
        <p>{successModal}</p>
        <div className="modal-actions">
          <Button type="button" onClick={() => setSuccessModal('')}>Aceptar</Button>
        </div>
      </Modal>
      <Modal title={`Subir ${slotTitle(activeMediaSlot)}`} isOpen={Boolean(activeMediaSlot)} onClose={closeMediaUploadModal}>
        <form className="modal-form stack-form" onSubmit={uploadSettingMedia}>
          <FormField key={mediaFileInputKey} label="Imagen" type="file" accept="image/*" onChange={(event) => selectMediaUploadFile(event.target.files?.[0])} disabled={isSubmitting || !canUseUploadApi()} />
          {mediaUploadFile || mediaUploadPreview.status ? (
            <div className={`upload-preview-panel ${mediaUploadPreview.result ? `upload-preview-${mediaUploadPreview.result}` : ''}`}>
              {mediaUploadPreview.url ? <img src={mediaUploadPreview.url} alt="" /> : <div className="media-admin-icon">Imagen</div>}
              <div>
                {mediaUploadFile ? <strong>{mediaUploadFile.name}</strong> : null}
                {mediaUploadPreview.originalSize ? <p>Original: {formatBytes(mediaUploadPreview.originalSize)}{mediaUploadPreview.width && mediaUploadPreview.height ? ` - ${mediaUploadPreview.width} x ${mediaUploadPreview.height}px` : ''}</p> : null}
                {mediaUploadPreview.optimizedSize ? <p>Optimizada: {formatBytes(mediaUploadPreview.optimizedSize)} - miniatura: {formatBytes(mediaUploadPreview.thumbnailSize ?? 0)}</p> : null}
                {mediaUploadPreview.warnings?.map((warning) => <p key={warning} className="warning-text">{warning}</p>)}
                {mediaUploadPreview.progress !== undefined ? <progress value={mediaUploadPreview.progress} max="100" aria-label="Progreso de subida" /> : null}
                {mediaUploadPreview.status ? <p>{mediaUploadPreview.status}</p> : null}
              </div>
            </div>
          ) : null}
          <div className="modal-actions">
            <Button type="button" variant="secondary" onClick={closeMediaUploadModal} disabled={isSubmitting}>Cancelar</Button>
            <Button type="submit" disabled={isSubmitting || !canUseUploadApi() || !mediaUploadFile}>{isSubmitting ? 'Subiendo...' : 'Subir imagen'}</Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}

function SiteMediaCard({ title, asset, fallbackObjectKey, isSubmitting, onUpload, onDelete }: {
  title: string;
  asset?: MediaAssetRow;
  fallbackObjectKey?: string;
  isSubmitting: boolean;
  onUpload: () => void;
  onDelete: () => void;
}) {
  const hasConfiguredImage = Boolean(asset);
  return (
    <div className="site-media-setting">
      <h3>{title}</h3>
      <MediaPreview title={title} asset={asset} fallbackObjectKey={fallbackObjectKey} />
      {asset ? <p className="hint">{asset.original_name || asset.object_key}</p> : null}
      <div className="button-row">
        <Button type="button" variant="secondary" onClick={onUpload} disabled={hasConfiguredImage || isSubmitting}>Subir imagen</Button>
        {hasConfiguredImage ? <Button type="button" variant="danger" onClick={onDelete} disabled={isSubmitting}>Borrar imagen</Button> : null}
      </div>
      {hasConfiguredImage ? <p className="hint">Borra primero la imagen actual para habilitar la subida de una nueva.</p> : null}
    </div>
  );
}

function MediaPreview({ title, asset, fallbackObjectKey }: { title: string; asset?: MediaAssetRow; fallbackObjectKey?: string }) {
  const objectKey = asset?.object_key ?? fallbackObjectKey;
  return (
    <div className="site-media-preview" aria-label={title}>
      {objectKey ? <img src={asset ? mediaUrl(objectKey) : publicPath(objectKey)} alt="" loading="lazy" /> : <span>Sin imagen seleccionada</span>}
    </div>
  );
}

function slotTitle(slot: 'hero_logo_media' | 'hero_media' | 'city_media' | undefined) {
  if (slot === 'hero_logo_media') return 'imagen portada hero';
  if (slot === 'hero_media') return 'imagen fondo hero';
  if (slot === 'city_media') return 'imagen ciudad / guia';
  return 'imagen';
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function settingPayload(asset?: MediaAssetRow): Record<string, unknown> {
  return asset?.id ? { media_asset_id: asset.id, object_key: asset.object_key } : {};
}

function resolveMediaId(setting: SiteSettingRow | undefined, mediaAssets: MediaAssetRow[]) {
  const mediaId = setting?.value_json?.media_asset_id;
  if (mediaId && mediaAssets.some((asset) => asset.id === mediaId)) return mediaId;
  const objectKey = setting?.value_json?.object_key;
  return mediaAssets.find((asset) => asset.object_key === objectKey)?.id ?? '';
}

function validateTranslation(translation: SettingsTranslation, language: LanguageRow) {
  return [
    validateRequired(translation.hero_title, `Titulo hero en ${language.native_name}`),
    validateRequired(translation.hero_slogan, `Eslogan hero en ${language.native_name}`),
    validateRequired(translation.hero_description, `Descripcion hero en ${language.native_name}`),
    validateRequired(translation.city_title, `Titulo ciudad en ${language.native_name}`),
    validateRequired(translation.city_text, `Texto ciudad en ${language.native_name}`),
    validateRequired(translation.language_card_text, `Texto tarjeta idioma en ${language.native_name}`),
    validateRequired(translation.language_card_button, `Boton tarjeta idioma en ${language.native_name}`),
    validateRequired(translation.footer_donations_label, `Enlace Donativos en ${language.native_name}`),
    validateRequired(translation.footer_collaborators_label, `Enlace Colaboradores en ${language.native_name}`),
    validateRequired(translation.footer_home_label, `Enlace Inicio en ${language.native_name}`),
    validateRequired(translation.footer_guide_label, `Enlace Guia en ${language.native_name}`),
    validateRequired(translation.footer_administration_label, `Enlace Administracion en ${language.native_name}`),
    validateRequired(translation.footer_hosts_label, `Enlace Anfitriones en ${language.native_name}`),
    validateRequired(translation.nearby_places_button_label, `Boton Lugares proximos en ${language.native_name}`),
    validateRequired(translation.seo_title, `SEO titulo en ${language.native_name}`),
    validateRequired(translation.seo_description, `SEO descripcion en ${language.native_name}`)
  ].find(Boolean) ?? '';
}
