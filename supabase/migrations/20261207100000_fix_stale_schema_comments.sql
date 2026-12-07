-- Schema comments that the code outgrew: the grading workflow and the mock
-- functions write the mock tables too, queue_knowledge_map_build fails a
-- stalled parse, `pnpm archive runs` replaced `pnpm archive flagged`, and the
-- check report holds more than three fields. No schema change.

comment on table public.mock_exams is 'A Mock exam of a Course. Written by queue_mock_exam, release_mock_exam, start_mock_exam, submit_mock_exam, restart_mock_grading and the assembleMock and gradeMock workflows only.';

comment on table public.mock_items is 'A task of a Mock exam: an Exercise or a generated Problem. Written by the assembleMock and gradeMock workflows and start_mock_exam only.';

comment on column public.materials.parse_status is 'not_parsed, queued, parsing, parsed or failed. Written by queue_material_parse, queue_knowledge_map_build (a stalled parse fails) and the parse workflow only.';

comment on column public.knowledge_map_builds.check_report is 'What the last build checked, as checkReportSchema in src/features/knowledge-map/schemas.ts reads it.';

comment on table public.developer_flags is 'A Chat or map build a developer sent to the developer with a note. Written outside production only; `pnpm archive runs` adds the note to the case of its run and sets case_id.';

comment on column public.developer_flags.case_id is 'The case the flag''s note was added to; null until then.';
