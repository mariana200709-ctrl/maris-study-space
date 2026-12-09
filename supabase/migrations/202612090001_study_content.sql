-- Physio Study Club: conteúdos pedagógicos gerados e publicados
create table if not exists public.study_content (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  academic_year integer not null check (academic_year between 1 and 4),
  semester integer not null check (semester between 1 and 2),
  course text not null,
  content_type text not null check (content_type in ('flashcards','quiz','mnemonics','glossary','exercises','exam')),
  title text not null,
  content jsonb not null,
  source_material_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id)
);
create index if not exists study_content_course_idx
  on public.study_content (academic_year, semester, course, content_type, created_at desc);
alter table public.study_content enable row level security;
drop policy if exists "Club members read study content" on public.study_content;
create policy "Club members read study content"
on public.study_content for select to authenticated
using (public.has_profile_access(profile_id));
revoke all on public.study_content from anon, public;
grant select on public.study_content to authenticated;
