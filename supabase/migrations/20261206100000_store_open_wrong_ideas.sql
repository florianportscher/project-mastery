-- Open wrong ideas (#536): the close call lists per Topic the wrong ideas
-- no answer without help has corrected yet, and stores them with the Topic
-- note. Each close rewrites the list. The note's stored limit rises to
-- 3,000 characters (#533): the instructions still ask for 1,500.

alter table public.topic_notes
  add column open_wrong_ideas jsonb not null default '[]'::jsonb
    check (jsonb_typeof(open_wrong_ideas) = 'array'),
  drop constraint topic_notes_text_check,
  add constraint topic_notes_text_check check (char_length(text) <= 3000);

comment on column public.topic_notes.open_wrong_ideas is 'The Topic''s open wrong ideas, `[{"kcId": …, "text": …}]`: each shown in a session or carried over, and not yet corrected by an answer without help. Rewritten by each close that writes the note.';

comment on table public.topic_notes is 'What clicked and what kept going wrong in a Student''s study of one Topic, at most 3,000 characters, with its open wrong ideas, replaced by the close of each session whose Attempts touch the Topic. The service role writes it; the Student reads it.';

-- As before (20261107110000), and each of p_topic_notes may carry
-- `open_wrong_ideas`, stored with its note; a note without it stores none.
create or replace function public.store_session_close(
  p_session_id uuid,
  p_memory_lines text[],
  p_topic_notes jsonb default '[]'::jsonb,
  p_condensed_memory text default null,
  p_memory_read_at timestamptz default null
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_session public.study_sessions;
  v_memory public.memories;
  v_text text;
  v_line text;
  v_day text := to_char(now() at time zone 'utc', 'YYYY-MM-DD');
  v_next text;
begin
  select * into v_session
  from public.study_sessions
  where id = p_session_id
  for update;
  if not found or v_session.closed_at is not null then
    return false;
  end if;

  update public.study_sessions
  set closed_at = now()
  where id = p_session_id;

  insert into public.topic_notes as n
    (topic_id, owner, text, open_wrong_ideas, updated_at)
  select t.id, v_session.owner, note ->> 'text',
    coalesce(note -> 'open_wrong_ideas', '[]'::jsonb), now()
  from jsonb_array_elements(coalesce(p_topic_notes, '[]'::jsonb)) as note
  join public.topics t on t.id = (note ->> 'topic_id')::uuid
  where t.course_id = v_session.course_id
  on conflict (topic_id) do update
  set text = excluded.text,
    open_wrong_ideas = excluded.open_wrong_ideas,
    updated_at = excluded.updated_at;

  select * into v_memory
  from public.memories
  where course_id = v_session.course_id
  for update;
  v_text := coalesce(v_memory.text, '');
  if p_condensed_memory is not null
    and v_memory.course_id is not null
    and v_memory.updated_at = p_memory_read_at then
    v_text := p_condensed_memory;
  end if;

  foreach v_line in array coalesce(p_memory_lines, '{}'::text[]) loop
    v_next := case when v_text = '' then '' else v_text || E'\n' end
      || v_day || ': ' || v_line;
    if char_length(v_next) <= 4000 then
      v_text := v_next;
    end if;
  end loop;

  if v_memory.course_id is null then
    if v_text <> '' then
      insert into public.memories (course_id, owner, text)
      values (v_session.course_id, v_session.owner, v_text);
    end if;
  elsif v_text is distinct from v_memory.text then
    update public.memories
    set text = v_text
    where course_id = v_session.course_id;
  end if;

  return true;
end;
$$;
