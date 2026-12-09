-- A map build flag is keyed by the build's start (#512): `finished_at` stays
-- the old build's value while a rebuild runs or after it failed, so a note
-- could land on another build's case. Flags sent before keep `finished_at`
-- and their case.
alter table public.developer_flags add column started_at timestamptz;

comment on column public.developer_flags.started_at is 'A map build flag: when the build the developer looked at started; null for a Chat flag and for flags sent before #512, which use finished_at.';
