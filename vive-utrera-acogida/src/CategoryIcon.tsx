import { categoryIcon } from './category-icons';

export function CategoryIcon({ icon, slug, size = 22 }: { icon?: string | null; slug?: string | null; size?: number }) {
  const { value, glyph: Glyph } = categoryIcon(icon, slug);
  return <span className="category-icon" data-category-icon={value}><Glyph size={size} aria-hidden="true" /></span>;
}
