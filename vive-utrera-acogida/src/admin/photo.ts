const maxEdge = 1440;
const maxPhotoBytes = 250 * 1024;
const maxOriginalBytes = 20 * 1024 * 1024;
const formats = ['image/jpeg', 'image/png', 'image/webp'];

export interface PhotoResult {
  imagePath: string | null;
  cleaned: boolean;
}

export async function optimizePhoto(file: File): Promise<Blob> {
  if (!formats.includes(file.type)) throw new Error('Selecciona una imagen JPEG, PNG o WebP.');
  if (file.size > maxOriginalBytes) throw new Error('La fotografía original no puede superar 20 MiB.');

  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error('No se pudo abrir la fotografía. Comprueba el archivo e inténtalo de nuevo.');
  }
  try {
    const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Este navegador no puede preparar la fotografía.');

    for (const factor of [1, 0.8, 0.64, 0.5]) {
      canvas.width = Math.max(1, Math.floor(image.width * scale * factor));
      canvas.height = Math.max(1, Math.floor(image.height * scale * factor));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.86, 0.72, 0.58]) {
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
        if (blob?.type !== 'image/webp') {
          if (file.type === 'image/webp' && file.size <= maxPhotoBytes && scale === 1) return file;
          throw new Error('Este navegador no puede generar WebP. Selecciona un WebP de hasta 250 KiB y 1440 píxeles.');
        }
        if (blob.size <= maxPhotoBytes) return blob;
      }
    }

    throw new Error('No se pudo reducir la fotografía a 250 KiB.');
  } finally {
    image.close();
  }
}

export async function sendPhoto(token: string, location: string, previous: string | null, image: Blob | null) {
  const body = new FormData();
  body.set('location', location);
  body.set('expected', previous ?? '');
  body.set('operation', image ? 'upload' : 'remove');
  if (image) body.set('image', image, 'foto.webp');

  const response = await fetch(import.meta.env.BASE_URL + 'api/media.php?action=photo', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error ?? 'El alojamiento no pudo procesar la fotografía.');
  if (!result || (result.imagePath !== null && typeof result.imagePath !== 'string') || typeof result.cleaned !== 'boolean') {
    throw new Error('No se pudo confirmar el cambio. Recarga la ficha y comprueba la fotografía.');
  }
  return result as PhotoResult;
}
