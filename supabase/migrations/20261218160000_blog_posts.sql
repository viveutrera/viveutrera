-- Restrict stored HTML to the output of the blog editor. Reject unsupported
-- markup at the database boundary even when a client writes via PostgREST.
create function public.is_safe_blog_html(value text)
returns boolean
language sql
immutable
strict
set search_path = ''
as $$
  with plain as (
    select regexp_replace(
      value,
      $tags$</?(p|strong|em)>|<br[ ]*/?>|<a href="https?://[^"<>[:space:]]+">|</a>$tags$,
      '',
      'g'
    ) as text
  )
  select strpos(text, '<') = 0
    and regexp_replace(text, '([[:space:]]|&nbsp;|&#160;|&#32;)+', '', 'g') <> ''
  from plain;
$$;

create table public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  slug text not null unique check (char_length(slug) <= 120 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  content text not null check (char_length(content) <= 100000 and public.is_safe_blog_html(content)),
  image_path text check (image_path ~ '^site/[0-9]{4}/[0-9]{2}/[a-z0-9-]+[.](jpg|jpeg|png|webp)$'),
  featured boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  check (status <> 'published' or published_at is not null)
);

create index blog_posts_publication_idx on public.blog_posts (published_at desc, id desc)
  where status = 'published';
create index blog_posts_featured_idx on public.blog_posts (published_at desc, id desc)
  where status = 'published' and featured;

create function public.set_blog_post_timestamps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.slug := old.slug;
    new.created_at := old.created_at;
    new.published_at := old.published_at;
  else
    new.created_at := now();
    new.published_at := null;
  end if;
  new.updated_at := now();
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

create trigger blog_posts_timestamps
before insert or update on public.blog_posts
for each row execute function public.set_blog_post_timestamps();

alter table public.blog_posts enable row level security;

revoke all on public.blog_posts from public, anon, authenticated;
grant select on public.blog_posts to anon, authenticated;
grant insert, update, delete on public.blog_posts to authenticated;

create policy "Anyone reads published blog posts"
  on public.blog_posts for select to anon, authenticated
  using (status = 'published');

create policy "Admins manage blog posts"
  on public.blog_posts for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
