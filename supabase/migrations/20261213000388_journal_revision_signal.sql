-- Inserts already create a Moment (and a private burrow_changed event).
-- Edits must refresh the partner's exact revision without a second Moment.
create function public.signal_journal_revision_v1() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare recipient uuid;
begin
  select case when new.author_id=p.pair_low then p.pair_high else p.pair_low end
    into recipient from public.couple_journal_pages p
    where p.id=new.page_id and p.pair_low<>p.pair_high
      and new.author_id in (p.pair_low,p.pair_high)
      and p.pair_version=public.burrow_pair_version_v1(p.pair_low,p.pair_high);
  if recipient is not null and to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    begin
      perform realtime.send('{}'::jsonb,'burrow_changed','burrow:'||recipient::text,true);
    exception when others then
      -- Foreground reconciliation still recovers the revision.
      raise warning 'journal revision signal deferred (%)',sqlstate;
    end;
  end if;
  return new;
end $$;
revoke all on function public.signal_journal_revision_v1() from public,anon,authenticated;
create trigger journal_revision_signal after update on public.couple_journal_answers
  for each row when (old.updated_at is distinct from new.updated_at)
  execute function public.signal_journal_revision_v1();
