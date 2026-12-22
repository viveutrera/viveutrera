export type BlogPostStatus = 'draft' | 'published';

export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  content: string;
  image_path: string | null;
  featured: boolean;
  status: BlogPostStatus;
  created_at: string;
  updated_at: string;
  published_at: string | null;
}

export type BlogPostInput = Pick<BlogPost, 'title' | 'content' | 'image_path' | 'featured' | 'status'>;
export type BlogPostSummary = Pick<BlogPost, 'id' | 'slug' | 'title' | 'status' | 'featured' | 'published_at' | 'created_at'>;
