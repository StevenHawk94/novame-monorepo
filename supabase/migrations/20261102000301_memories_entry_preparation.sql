-- Current topic readiness only; no changes to sequence, day boundary or rewards.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
create or replace function public.couple_journal_attention_v2(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare partner uuid;ver text;active uuid;items jsonb;
begin
 partner:=public.lock_burrow_pair(p_user_id);if partner is null then return '[]'::jsonb;end if;
 ver:=public.burrow_pair_version_v1(p_user_id,partner);
 active:=public.journal_active_page_v2(p_user_id);
 select coalesce(jsonb_agg(value),'[]') into items from (
  select jsonb_build_object('id',a.id||':'||a.updated_at,'at',a.updated_at,'pageId',p.id,'answerId',a.id,'revision',a.updated_at,'kind','answer') value
   from public.couple_journal_pages p join public.couple_journal_answers a on a.page_id=p.id
   left join public.couple_journal_reads r on r.user_id=p_user_id and r.page_id=p.id
   where p.pair_low=least(p_user_id,partner) and p.pair_high=greatest(p_user_id,partner) and p.pair_version=ver and a.author_id=partner
    and (r.answer_at is null or a.updated_at>r.answer_at) order by a.updated_at desc limit 200
 ) unread;
 if not exists(select 1 from public.couple_journal_reads where user_id=p_user_id and page_id=active and opened)
  and not exists(select 1 from jsonb_array_elements(items) x where x->>'pageId'=active::text and x->>'kind'='answer') then
  items:=items||jsonb_build_array(jsonb_build_object('id','page:'||active,'pageId',active,'kind','page','at',
   (select created_at from public.couple_journal_pages where id=active)));
 end if;
 return items;
end $$;

-- Body-free current page metadata is separate from unread facts. Old clients
-- keep their v2 array; the API can seed a bundled question without fetching history.
create function public.couple_journal_entry_v3(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare items jsonb; partner uuid; page_id uuid; page jsonb;
begin
 items:=public.couple_journal_attention_v2(p_user_id);
 partner:=public.lock_burrow_pair(p_user_id);
 if partner is null then return jsonb_build_object('attention','[]'::jsonb,'page',null);end if;
 select b.active_page_id into page_id from public.couple_journal_books b
  where b.pair_low=least(p_user_id,partner) and b.pair_high=greatest(p_user_id,partner)
  and b.pair_version=public.burrow_pair_version_v1(p_user_id,partner);
 select jsonb_build_object('id',p.id,'date',p.local_date,'private',false,'pageNumber',p.page_number,
  'questionId',p.question_id,'question',p.question_snapshot,'protocol',2,'timezone',p.timezone_name,
  'completedAt',p.completed_at,'nextAvailableAt',p.next_available_at,'createdAt',p.created_at,'answers','[]'::jsonb)
 into page from public.couple_journal_pages p where p.id=page_id;
 return jsonb_build_object('attention',items,'page',page);
end $$;
revoke all on function public.couple_journal_entry_v3(uuid) from public,anon,authenticated;
grant execute on function public.couple_journal_entry_v3(uuid) to service_role;
notify pgrst,'reload schema';
commit;
