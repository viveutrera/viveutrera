import { useEffect, useState } from 'react';
import { blogRepository } from '../../data/blogRepository';
import type { BlogPost } from '../../domain/blog';
import { BlogCard } from './BlogCard';

export function BlogFeaturedCard() {
  const [post, setPost] = useState<BlogPost | null>(null);

  useEffect(() => {
    let active = true;
    blogRepository.featured().then((result) => { if (active) setPost(result); }).catch(() => {
      if (active) setPost(null);
    });
    return () => { active = false; };
  }, []);

  return post ? <div className="section blog-featured-section"><BlogCard post={post} onLanding /></div> : null;
}
