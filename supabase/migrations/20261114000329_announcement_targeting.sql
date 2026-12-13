alter table public.app_announcements add column targeting jsonb;

alter table public.app_announcements add constraint announcement_targeting_valid
  check (targeting is null or (
    jsonb_typeof(targeting) = 'object'
    and coalesce(targeting->>'mode' in ('announcement', 'optional_update'), false)
  ));

comment on column public.app_announcements.targeting is
  'Optional platform and app-version targeting. NULL preserves ordinary legacy delivery.';
