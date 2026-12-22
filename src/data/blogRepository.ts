import type { BlogPost, BlogPostInput, BlogPostSummary } from '../domain/blog';
import { blogPlainText, blogSlug, sanitizeBlogContent } from '../lib/blogContent';
import { supabase } from '../lib/supabase';

const summaryFields = 'id, slug, title, status, featured, published_at, created_at';
export const blogPageSize = 12;

function adminClient() {
  if (!supabase) throw new Error('Configura Supabase para gestionar el blog.');
  return supabase;
}

export function blogError(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
  if (code === '42501') return 'Tu sesión no tiene permiso para realizar esta acción.';
  if (code === '42P01' || code === 'PGRST205') return 'El blog todavía no está habilitado en Supabase.';
  if (code === '23514') return 'Revisa el formato del contenido o de la imagen antes de guardar.';
  return fallback;
}

export function validateBlogPost(input: BlogPostInput): BlogPostInput {
  const title = input.title.trim();
  if (!title || title.length > 200) throw new Error('Escribe un título de entre 1 y 200 caracteres.');
  if (input.content.length > 100000) throw new Error('El contenido es demasiado largo.');
  const content = sanitizeBlogContent(input.content);
  if (!blogPlainText(content)) throw new Error('Escribe el contenido de la entrada.');
  if (content.length > 100000) throw new Error('El contenido es demasiado largo.');
  return { ...input, title, content };
}

function publicPosts() {
  return supabase?.from('blog_posts').select('*').eq('status', 'published')
    .order('published_at', { ascending: false }).order('id', { ascending: false });
}

export const blogRepository = {
  async featured() {
    const query = publicPosts();
    if (!query) return null;
    const { data, error } = await query.eq('featured', true).limit(1).maybeSingle();
    if (error) throw error;
    return data as BlogPost | null;
  },

  async page(offset: number) {
    const query = publicPosts();
    if (!query) return { posts: [], hasMore: false };
    const { data, error } = await query.range(offset, offset + blogPageSize);
    if (error) throw error;
    return { posts: data.slice(0, blogPageSize) as BlogPost[], hasMore: data.length > blogPageSize };
  },

  async bySlug(slug: string) {
    const query = publicPosts();
    if (!query) return null;
    const { data, error } = await query.eq('slug', slug).maybeSingle();
    if (error) throw error;
    return data as BlogPost | null;
  },

  async list() {
    const client = adminClient();
    const rows: BlogPostSummary[] = [];
    const size = 100;
    for (let offset = 0; ; offset += size) {
      const { data, error } = await client.from('blog_posts').select(summaryFields)
        .order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + size - 1);
      if (error) throw error;
      rows.push(...data as BlogPostSummary[]);
      if (data.length < size) return rows;
    }
  },

  async get(id: string) {
    const { data, error } = await adminClient().from('blog_posts').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data as BlogPost | null;
  },

  async save(input: BlogPostInput, id?: string) {
    const client = adminClient();
    const values = validateBlogPost(input);
    if (id) {
      const { data, error } = await client.from('blog_posts').update(values).eq('id', id).select('*').single();
      if (error) throw error;
      return data as BlogPost;
    }

    const base = blogSlug(values.title);
    for (let attempt = 1; attempt <= 20; attempt += 1) {
      const slug = attempt === 1 ? base : base + '-' + attempt;
      const { data, error } = await client.from('blog_posts').insert({ ...values, slug }).select('*').single();
      if (!error) return data as BlogPost;
      if (error.code !== '23505') throw error;
    }
    const { data, error } = await client.from('blog_posts').insert({ ...values, slug: base + '-' + crypto.randomUUID().slice(0, 8) })
      .select('*').single();
    if (error) throw error;
    return data as BlogPost;
  },

  async updateFlags(id: string, flags: Partial<Pick<BlogPost, 'status' | 'featured'>>) {
    const { data, error } = await adminClient().from('blog_posts').update(flags).eq('id', id).select(summaryFields).single();
    if (error) throw error;
    return data as BlogPostSummary;
  },

  async remove(id: string) {
    const { error } = await adminClient().from('blog_posts').delete().eq('id', id).select('id').single();
    if (error) throw error;
  }
};
