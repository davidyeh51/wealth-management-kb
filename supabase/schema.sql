-- =====================================================================
-- 財富管理知識庫 (wmkb_*) — Supabase PostgreSQL Schema & RLS
-- 對象：自己與家庭團隊成員
-- 管理者：davidyeh51@gmail.com（其餘登入者預設為 user 使用者）
-- =====================================================================

create table if not exists public.wmkb_members (
  email text primary key,
  name text not null default '',
  role text not null default 'user' check (role in ('admin', 'user')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wmkb_books (
  id text primary key,
  code text not null unique,
  title text not null,
  subtitle text not null default '',
  author text not null default '',
  category text not null default '價值投資',
  status text not null default 'planned' check (status in ('published', 'draft', 'planned')),
  deck_url text,
  slides_count int not null default 0,
  duration_min int not null default 10,
  svg_count int not null default 0,
  summary text not null default '',
  tags text[] not null default '{}',
  meeting_date date,
  sort_order int not null default 100,
  created_at timestamptz not null default now()
);

create table if not exists public.wmkb_notes (
  id uuid primary key default gen_random_uuid(),
  book_id text not null references public.wmkb_books(id) on delete cascade,
  slide_no int not null default 1,
  author_email text not null,
  author_name text not null default '',
  content text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.wmkb_bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_email text not null,
  book_id text not null references public.wmkb_books(id) on delete cascade,
  slide_no int not null,
  label text not null default '',
  created_at timestamptz not null default now(),
  unique (user_email, book_id, slide_no)
);

create table if not exists public.wmkb_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_email text not null,
  action text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);

create or replace function public.wmkb_current_email()
returns text language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

create or replace function public.wmkb_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select
    public.wmkb_current_email() = 'davidyeh51@gmail.com'
    or exists (
      select 1 from public.wmkb_members m
      where lower(m.email) = public.wmkb_current_email()
        and m.role = 'admin'
        and m.active = true
    );
$$;

create or replace function public.wmkb_is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select
    public.wmkb_current_email() = 'davidyeh51@gmail.com'
    or exists (
      select 1 from public.wmkb_members m
      where lower(m.email) = public.wmkb_current_email()
        and m.active = true
    );
$$;

alter table public.wmkb_members enable row level security;
alter table public.wmkb_books enable row level security;
alter table public.wmkb_notes enable row level security;
alter table public.wmkb_bookmarks enable row level security;
alter table public.wmkb_audit_logs enable row level security;

drop policy if exists "wmkb_members_select_self_or_admin" on public.wmkb_members;
create policy "wmkb_members_select_self_or_admin" on public.wmkb_members
  for select to authenticated
  using (lower(email) = public.wmkb_current_email() or public.wmkb_is_admin());

drop policy if exists "wmkb_members_admin_insert" on public.wmkb_members;
create policy "wmkb_members_admin_insert" on public.wmkb_members
  for insert to authenticated with check (public.wmkb_is_admin());

drop policy if exists "wmkb_members_admin_update" on public.wmkb_members;
create policy "wmkb_members_admin_update" on public.wmkb_members
  for update to authenticated
  using (public.wmkb_is_admin()) with check (public.wmkb_is_admin());

drop policy if exists "wmkb_members_admin_delete" on public.wmkb_members;
create policy "wmkb_members_admin_delete" on public.wmkb_members
  for delete to authenticated using (public.wmkb_is_admin());

drop policy if exists "wmkb_books_select_auth" on public.wmkb_books;
create policy "wmkb_books_select_auth" on public.wmkb_books
  for select to authenticated using (true);

drop policy if exists "wmkb_books_admin_all" on public.wmkb_books;
create policy "wmkb_books_admin_all" on public.wmkb_books
  for all to authenticated
  using (public.wmkb_is_admin()) with check (public.wmkb_is_admin());

drop policy if exists "wmkb_notes_select_auth" on public.wmkb_notes;
create policy "wmkb_notes_select_auth" on public.wmkb_notes
  for select to authenticated using (public.wmkb_is_member());

drop policy if exists "wmkb_notes_insert_own" on public.wmkb_notes;
create policy "wmkb_notes_insert_own" on public.wmkb_notes
  for insert to authenticated
  with check (public.wmkb_is_member() and lower(author_email) = public.wmkb_current_email());

drop policy if exists "wmkb_notes_delete_own_or_admin" on public.wmkb_notes;
create policy "wmkb_notes_delete_own_or_admin" on public.wmkb_notes
  for delete to authenticated
  using (lower(author_email) = public.wmkb_current_email() or public.wmkb_is_admin());

drop policy if exists "wmkb_bookmarks_own_select" on public.wmkb_bookmarks;
create policy "wmkb_bookmarks_own_select" on public.wmkb_bookmarks
  for select to authenticated using (lower(user_email) = public.wmkb_current_email());

drop policy if exists "wmkb_bookmarks_own_insert" on public.wmkb_bookmarks;
create policy "wmkb_bookmarks_own_insert" on public.wmkb_bookmarks
  for insert to authenticated with check (lower(user_email) = public.wmkb_current_email());

drop policy if exists "wmkb_bookmarks_own_delete" on public.wmkb_bookmarks;
create policy "wmkb_bookmarks_own_delete" on public.wmkb_bookmarks
  for delete to authenticated using (lower(user_email) = public.wmkb_current_email());

drop policy if exists "wmkb_audit_admin_select" on public.wmkb_audit_logs;
create policy "wmkb_audit_admin_select" on public.wmkb_audit_logs
  for select to authenticated using (public.wmkb_is_admin());

drop policy if exists "wmkb_audit_insert_self" on public.wmkb_audit_logs;
create policy "wmkb_audit_insert_self" on public.wmkb_audit_logs
  for insert to authenticated with check (lower(actor_email) = public.wmkb_current_email());

insert into public.wmkb_members (email, name, role, active)
values ('davidyeh51@gmail.com', '大衛（管理者）', 'admin', true)
on conflict (email) do update set role = 'admin', active = true;

insert into public.wmkb_books (id, code, title, subtitle, author, category, status, deck_url, slides_count, duration_min, svg_count, summary, tags, meeting_date, sort_order)
values
  ('bk01', 'BK01', '《巴菲特之道》', '30週年全新升級版：買股票就是買生意，打造跨越週期的金錢心智', '（美）羅伯特·哈格斯特朗', '價值投資', 'published', 'decks/bk01-buffett-way.html', 15, 10, 7, '從三大導師傳承到 12 條投資準則、五大經典案例（含蘋果）、集中投資法與金錢心智，建立家庭長期複利投資作業系統。', array['巴菲特','價值投資','12條準則','安全邊際','護城河','集中投資','金錢心智','蘋果','可口可樂'], '2026-12-22', 1),
  ('bk02', 'BK02', '《快樂性感的百萬富翁》', '破除致富迷思，建立長期主義與心理資本（預留擴充）', '史蒂文．巴列特', '財富心態', 'planned', null, 0, 10, 0, '從 A4.1.5 財富課程參考書庫預留：探討金錢、快樂與自我價值的真實關係。', array['財富心態','長期主義','預留擴充'], null, 2),
  ('bk03', 'BK03', '《主街百萬富翁》', '收購現金流小企業的實戰框架（預留擴充）', '（美）科迪·桑切斯', '資產配置', 'planned', null, 0, 10, 0, '從 A4.1.5 財富課程參考書庫預留：非典型資產收購與現金流經營思維。', array['現金流','小型企業','預留擴充'], null, 3),
  ('bk04', 'BK04', '《張瀟雨·個人投資課》', '現代個人資產配置與指數投資實務（預留擴充）', '張瀟雨', '資產配置', 'planned', null, 0, 10, 0, '從 A4.1.5 財富課程預留：建立適合家庭的投資紀律與資產組合框架。', array['個人投資','資產配置','預留擴充'], null, 4),
  ('bk05', 'BK05', '《李璞·給忙碌者的個人保險課》', '家庭風險轉移與保單配置指南（預留擴充）', '李璞', '風險管理', 'planned', null, 0, 10, 0, '從 A4.1.5 財富課程預留：以最低成本構築家庭醫療與財務安全網。', array['保險規劃','風險管理','預留擴充'], null, 5)
on conflict (id) do update set
  title = excluded.title,
  subtitle = excluded.subtitle,
  author = excluded.author,
  category = excluded.category,
  status = excluded.status,
  deck_url = excluded.deck_url,
  slides_count = excluded.slides_count,
  duration_min = excluded.duration_min,
  svg_count = excluded.svg_count,
  summary = excluded.summary,
  tags = excluded.tags,
  meeting_date = excluded.meeting_date,
  sort_order = excluded.sort_order;
