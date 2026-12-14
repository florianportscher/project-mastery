-- Picture bounds and the Brief's two new questions (#625): the page call
-- returns the pictures on each page with their boxes, and the Brief stores
-- how similar the exam is to the old ones and how much of it the Student
-- needs.

alter table public.material_pages
  add column pictures jsonb;

comment on column public.material_pages.pictures is 'The pictures the page call found on a read page: [{ description, box: { left, top, right, bottom } }], the box in whole numbers from 0 to 1000 of the page''s width and height, as returned. An empty list when the page has none; null for a page read before pictures were asked for, and for a skipped page.';

alter table public.briefs
  add column similarity text check (similarity in ('same', 'similar', 'rough')),
  add column goal_share smallint check (goal_share between 1 and 100);

comment on column public.briefs.similarity is 'How similar the Student expects the exam to be to the old exams: same, similar or rough; null when not answered or not known.';
comment on column public.briefs.goal_share is 'The share of the exam, in percent, the Student needs for their goal; null when not answered or not known.';

grant update (similarity, goal_share) on table public.briefs to authenticated;

-- save_brief ------------------------------------------------------------------------

drop function public.save_brief(uuid, jsonb, uuid[], uuid[], uuid[], text, uuid[]);

-- As before (20261127100000), plus `similarity` and `goal_share`, each
-- stored unless null. Their defaults keep the released app's calls working.
create function public.save_brief(
  course_id uuid,
  fields jsonb default '{}',
  excluded_material_ids uuid[] default null,
  exam_ids uuid[] default null,
  asked_exam_ids uuid[] default null,
  course_language text default null,
  reserved_exam_ids uuid[] default null,
  similarity text default null,
  goal_share smallint default null
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  had_reserved boolean;
begin
  perform 1 from public.briefs b
  where b.course_id = save_brief.course_id
  for update;
  if not found then
    return false;
  end if;

  if exam_ids is not null then
    select exists (
      select 1 from public.exams e
      where e.course_id = save_brief.course_id and e.reserved
    ) into had_reserved;

    update public.exams e
    set
      confirmed = case
        when e.id = any (exam_ids) then true
        when e.confirmed is true or e.id = any (coalesce(asked_exam_ids, '{}')) then false
        else e.confirmed
      end,
      reserved = e.reserved and e.id = any (exam_ids),
      asked = e.asked or e.id = any (coalesce(asked_exam_ids, '{}'))
    where e.course_id = save_brief.course_id;

    if had_reserved and not exists (
      select 1 from public.exams e
      where e.course_id = save_brief.course_id and e.reserved
    ) then
      update public.briefs b
      set reserved_exam_answered = false
      where b.course_id = save_brief.course_id;
    end if;
  end if;

  update public.briefs b
  set
    exam_date = case when fields ? 'exam_date' then (fields ->> 'exam_date')::date else b.exam_date end,
    goal = case when fields ? 'goal' then fields ->> 'goal' else b.goal end,
    open_book = case when fields ? 'open_book' then (fields ->> 'open_book')::boolean else b.open_book end,
    formula_sheet = case when fields ? 'formula_sheet' then (fields ->> 'formula_sheet')::boolean else b.formula_sheet end,
    calculator = case when fields ? 'calculator' then (fields ->> 'calculator')::boolean else b.calculator end,
    scope_confirmed = case when fields ? 'scope_confirmed' then (fields ->> 'scope_confirmed')::boolean else b.scope_confirmed end,
    reserved_exam_answered = case when fields ? 'reserved_exam_answered' then (fields ->> 'reserved_exam_answered')::boolean else b.reserved_exam_answered end,
    similarity = coalesce(save_brief.similarity, b.similarity),
    goal_share = coalesce(save_brief.goal_share, b.goal_share)
  where b.course_id = save_brief.course_id;

  if reserved_exam_ids is not null then
    update public.exams e
    set reserved = e.confirmed is true and e.id = any (reserved_exam_ids)
    where e.course_id = save_brief.course_id;
  end if;

  if excluded_material_ids is not null then
    delete from public.brief_excluded_materials e
    where e.course_id = save_brief.course_id;
    insert into public.brief_excluded_materials (course_id, material_id)
    select distinct save_brief.course_id, m.id
    from unnest(excluded_material_ids) as m (id);
  end if;

  if course_language is not null then
    update public.courses c
    set language = course_language
    where c.id = save_brief.course_id;
  end if;
  return true;
end;
$$;

comment on function public.save_brief(uuid, jsonb, uuid[], uuid[], uuid[], text, uuid[], text, smallint) is 'Changes the given fields and, unless null, the excluded Materials, the confirmed old exams, the Course language, the reserved exams, the exam''s similarity to the old ones and the share the Student needs of the caller''s Brief, marking the listed exams asked, all or nothing; false without a Brief.';

revoke execute on function public.save_brief(uuid, jsonb, uuid[], uuid[], uuid[], text, uuid[], text, smallint) from public, anon;
grant execute on function public.save_brief(uuid, jsonb, uuid[], uuid[], uuid[], text, uuid[], text, smallint) to authenticated;
