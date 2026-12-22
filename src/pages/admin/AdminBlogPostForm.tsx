import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { BlogEditor } from '../../components/blog/BlogEditor';
import { Button, ButtonLink } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { blogError, blogRepository, validateBlogPost } from '../../data/blogRepository';
import type { BlogPost, BlogPostStatus } from '../../domain/blog';
import { prepareImageUpload } from '../../lib/imageCompression';
import { mediaUrl } from '../../lib/media';
import { blogNotificationPath } from '../../lib/routing';
import { canUseUploadApi, uploadMediaFile } from '../../lib/uploadApi';

const imageAccept = 'image/jpeg,image/png,image/webp';
const imageMimeTypes = new Set(imageAccept.split(','));
const maxImageSize = 10 * 1024 * 1024;

export function AdminBlogPostForm() {
  const { id } = useParams();
  if (!id) return <PostForm />;
  return <ExistingPost key={id} id={id} />;
}

function ExistingPost({ id }: { id: string }) {
  const [post, setPost] = useState<BlogPost | null>();
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    blogRepository.get(id).then((result) => { if (active) setPost(result); }).catch((failure) => {
      if (active) setError(blogError(failure, 'No se pudo cargar la entrada.'));
    });
    return () => { active = false; };
  }, [id]);

  if (error) return <ErrorState message={error} />;
  if (post === undefined) return <LoadingState label="Cargando entrada" />;
  if (!post) return <EmptyState title="Entrada no encontrada" message="La entrada ya no está disponible." />;
  return <PostForm post={post} />;
}

function PostForm({ post }: { post?: BlogPost }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState(post?.title ?? '');
  const [content, setContent] = useState(post?.content ?? '');
  const [featured, setFeatured] = useState(post?.featured ?? false);
  const [imagePath, setImagePath] = useState(post?.image_path ?? null);
  const [imageFile, setImageFile] = useState<File>();
  const [previewUrl, setPreviewUrl] = useState('');
  const [loadingText, setLoadingText] = useState('');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  const isPublished = post?.status === 'published';
  const image = imageFile ? previewUrl : imagePath ? mediaUrl(imagePath) : '';

  useEffect(() => {
    if (!imageFile) return;
    const url = URL.createObjectURL(imageFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  function selectImage(file?: File) {
    if (!file) return;
    setError('');
    if (!imageMimeTypes.has(file.type) || !/.(jpe?g|png|webp)$/i.test(file.name) || !file.size || file.size > maxImageSize) {
      setError('Elige una imagen JPG, PNG o WebP de hasta 10 MB.');
      if (fileInput.current) fileInput.current.value = '';
      return;
    }
    setImageFile(file);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const status: BlogPostStatus = isPublished || submitter?.getAttribute('value') === 'published' ? 'published' : 'draft';
    saving.current = true;
    setError('');
    setLoadingText(imageFile ? 'Preparando imagen…' : 'Guardando entrada…');

    try {
      const values = validateBlogPost({ title, content, featured, status, image_path: imagePath });
      if (imageFile) {
        if (!canUseUploadApi()) throw new Error('La API multimedia no está configurada.');
        const { mainFile } = await prepareImageUpload(imageFile).catch(() => {
          throw new Error('No se pudo leer o preparar la imagen seleccionada.');
        });
        setLoadingText('Subiendo imagen…');
        const { asset } = await uploadMediaFile(mainFile, 'site');
        values.image_path = asset.object_key;
        setImagePath(asset.object_key);
        setImageFile(undefined);
        if (fileInput.current) fileInput.current.value = '';
        setLoadingText('Guardando entrada…');
      }
      await blogRepository.save(values, post?.id);
      const notice = isPublished ? 'Cambios guardados.' : status === 'published' ? 'Entrada publicada.' : 'Borrador guardado.';
      navigate('/admin/blog', { replace: true, state: { notice } });
    } catch (failure) {
      setError(blogError(failure, 'No se pudo guardar la entrada. Inténtalo de nuevo.'));
    } finally {
      saving.current = false;
      setLoadingText('');
    }
  }

  return (
    <section className="admin-section">
      <div className="admin-title-row">
        <h1>{post ? 'Editar entrada' : 'Nueva entrada'}</h1>
        <div className="blog-editor-tools">
          {post?.status === 'published' ? <ButtonLink to={blogNotificationPath(post.slug)} variant="ghost">Preparar aviso</ButtonLink> : null}
          <ButtonLink to="/admin/blog" variant="secondary">Volver al blog</ButtonLink>
        </div>
      </div>
      {error ? <ErrorState title="No se pudo completar la acción" message={error} /> : null}
      <form className="card blog-post-form" onSubmit={(event) => void save(event)}>
        <FormField name="blog-title" label="Título" value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={200} disabled={Boolean(loadingText)} />
        <div className="blog-image-field">
          <label className="form-field">
            <span>Imagen principal <small>(opcional)</small></span>
            <input ref={fileInput} type="file" accept={imageAccept} disabled={Boolean(loadingText)} onChange={(event) => selectImage(event.target.files?.[0])} />
          </label>
          {image ? <img src={image} alt="Vista previa de la imagen principal" /> : null}
          {imageFile || imagePath ? (
            <Button type="button" variant="ghost" disabled={Boolean(loadingText)} onClick={() => {
              if (imageFile) setImageFile(undefined);
              else setImagePath(null);
              if (fileInput.current) fileInput.current.value = '';
            }}>{imageFile ? 'Cancelar selección' : 'Quitar imagen'}</Button>
          ) : null}
        </div>
        <BlogEditor initialContent={post?.content ?? ''} disabled={Boolean(loadingText)} onChange={setContent} />
        <label className="blog-feature-checkbox">
          <input type="checkbox" checked={featured} disabled={Boolean(loadingText)} onChange={(event) => setFeatured(event.target.checked)} />
          Entrada destacada
        </label>
        <div className="blog-editor-tools">
          {isPublished ? <Button type="submit" disabled={Boolean(loadingText)}>Guardar cambios</Button> : (
            <>
              <Button type="submit" variant="secondary" value="draft" disabled={Boolean(loadingText)}>Guardar borrador</Button>
              <Button type="submit" value="published" disabled={Boolean(loadingText)}>Publicar</Button>
            </>
          )}
        </div>
        {loadingText ? <p role="status">{loadingText}</p> : null}
      </form>
    </section>
  );
}
