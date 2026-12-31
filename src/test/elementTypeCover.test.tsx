import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminRepository } from '../data/supabaseRepository';
import { prepareImageUpload } from '../lib/imageCompression';
import { deleteMediaFiles, uploadMediaFile } from '../lib/uploadApi';
import { AdminElementTypeEdit } from '../pages/admin/AdminElementTypeEdit';
import { AdminElementTypes } from '../pages/admin/AdminElementTypes';

vi.mock('../data/supabaseRepository', () => ({
  canUseSupabase: () => true,
  adminRepository: {
    listElementTypes: vi.fn(),
    listLanguages: vi.fn(),
    listMediaAssets: vi.fn(),
    listElements: vi.fn(),
    saveMediaAsset: vi.fn(),
    saveMediaVariant: vi.fn(),
    saveElementType: vi.fn()
  }
}));
vi.mock('../lib/imageCompression', () => ({ prepareImageUpload: vi.fn() }));
vi.mock('../lib/uploadApi', () => ({
  canUseUploadApi: () => true,
  uploadMediaFile: vi.fn(),
  deleteMediaFiles: vi.fn()
}));

const original = new File(['image'], 'portada.jpg', { type: 'image/jpeg' });
const thumbnail = new File(['thumb'], 'portada-thumb.webp', { type: 'image/webp' });
const initialCover = {
  id: 'existing', object_key: 'site/previous.jpg', original_name: 'anterior.jpg', media_type: 'image',
  mime_type: 'image/jpeg', file_size: 1200, width: 900, height: 600, duration_seconds: null,
  created_at: '2026-12-01', media_variants: []
};
const uploadedCover = { id: 'uploaded', object_key: 'site/cover.jpg' };
const type = {
  id: 'type-monuments',
  slug: 'monumentos',
  icon: 'landmark',
  is_active: true,
  sort_order: 1,
  cover_media_asset_id: initialCover.id,
  element_type_translations: [{ id: 'translation-es', name: 'Monumentos', description: '', language_id: 'lang-es', languages: [{ code: 'es' }] }]
};

function uploaded(file: File, key: string) {
  return {
    asset: { object_key: key, media_type: 'image' as const, original_name: file.name, mime_type: file.type, file_size: file.size },
    publicUrl: `https://media.example.test/${key}`
  };
}

function selectCoverFile() {
  fireEvent.click(screen.getByRole('button', { name: 'Subir imagen' }));
  fireEvent.change(screen.getByLabelText('Archivo de imagen'), { target: { files: [original] } });
  expect(screen.getByAltText('Vista previa del archivo seleccionado')).toHaveAttribute('src', 'blob:portada');
  fireEvent.click(screen.getByRole('button', { name: 'Subir y seleccionar' }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL() { return 'blob:portada'; }
    static revokeObjectURL() {}
  });
  vi.mocked(adminRepository.listElementTypes).mockResolvedValue([type]);
  vi.mocked(adminRepository.listLanguages).mockResolvedValue([{ id: 'lang-es', code: 'es', native_name: 'Español', sort_order: 1 }]);
  vi.mocked(adminRepository.listMediaAssets).mockResolvedValue([initialCover]);
  vi.mocked(adminRepository.listElements).mockResolvedValue([]);
  vi.mocked(adminRepository.saveMediaAsset).mockResolvedValue(uploadedCover);
  vi.mocked(adminRepository.saveMediaVariant).mockResolvedValue(undefined);
  vi.mocked(adminRepository.saveElementType).mockResolvedValue(undefined);
  vi.mocked(prepareImageUpload).mockResolvedValue({
    mainFile: original, thumbnailFile: thumbnail, width: 900, height: 600, thumbnailWidth: 450, thumbnailHeight: 300, warnings: []
  });
  vi.mocked(uploadMediaFile).mockReset();
  vi.mocked(uploadMediaFile)
    .mockResolvedValueOnce(uploaded(original, uploadedCover.object_key))
    .mockResolvedValueOnce(uploaded(thumbnail, 'site/cover-thumb.webp'));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Subida de portada de un tipo', () => {
  it('sube, selecciona y guarda la portada directamente desde la edición', async () => {
    render(<MemoryRouter initialEntries={['/admin/tipos/type-monuments']}><Routes>
      <Route path="/admin/tipos/:id" element={<AdminElementTypeEdit />} />
    </Routes></MemoryRouter>);

    const cover = await screen.findByLabelText('Imagen de portada en la guía');
    expect(cover).toHaveValue(initialCover.id);
    selectCoverFile();
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
    expect(await screen.findByText(/Imagen subida y seleccionada/)).toBeVisible();
    expect(cover).toHaveValue(uploadedCover.id);
    expect(uploadMediaFile).toHaveBeenNthCalledWith(1, original, 'site', expect.any(Function));
    expect(uploadMediaFile).toHaveBeenNthCalledWith(2, thumbnail, 'site', expect.any(Function));
    expect(adminRepository.saveMediaVariant).toHaveBeenCalledWith(expect.objectContaining({
      media_asset_id: uploadedCover.id, variant: 'thumbnail', object_key: 'site/cover-thumb.webp'
    }));
    expect(adminRepository.saveElementType).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Tipo guardado.')).toBeVisible();
    expect(adminRepository.saveElementType).toHaveBeenCalledWith(expect.objectContaining({
      id: type.id, cover_media_asset_id: uploadedCover.id
    }));
  });

  it('permite subir la portada desde el formulario de creación', async () => {
    render(<MemoryRouter><AdminElementTypes /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Crear tipo' }));
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Parques' } });
    selectCoverFile();
    await screen.findByText(/Imagen subida y seleccionada/);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(adminRepository.saveElementType).toHaveBeenCalledWith(expect.objectContaining({
      slug: 'parques', cover_media_asset_id: uploadedCover.id
    })));
  });

  it('conserva la portada anterior si falla la miniatura', async () => {
    vi.mocked(uploadMediaFile).mockReset();
    vi.mocked(uploadMediaFile)
      .mockResolvedValueOnce(uploaded(original, uploadedCover.object_key))
      .mockRejectedValueOnce(new Error('No se pudo subir la miniatura.'));
    vi.mocked(deleteMediaFiles).mockResolvedValue({ deleted: [uploadedCover.object_key] });
    render(<MemoryRouter initialEntries={['/admin/tipos/type-monuments']}><Routes>
      <Route path="/admin/tipos/:id" element={<AdminElementTypeEdit />} />
    </Routes></MemoryRouter>);
    const cover = await screen.findByLabelText('Imagen de portada en la guía');
    selectCoverFile();
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo subir la miniatura.');
    expect(cover).toHaveValue(initialCover.id);
    expect(deleteMediaFiles).toHaveBeenCalledWith([uploadedCover.object_key]);
    expect(adminRepository.saveMediaAsset).not.toHaveBeenCalled();
  });
});
