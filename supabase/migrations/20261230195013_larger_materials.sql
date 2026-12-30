-- A Material can have up to 50 MB, as much as the bucket course-files takes.
-- Slides need about 60 kB a page, so 20 MB ended at around 300 pages.
alter table public.materials
  drop constraint materials_size_bytes_check,
  add constraint materials_size_bytes_check check (size_bytes between 1 and 52428800);
