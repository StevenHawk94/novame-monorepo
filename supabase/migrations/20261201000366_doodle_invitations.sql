begin;

-- Reads and joins share the existing relationship lock. A stale banner cannot
-- create another board, cross a re-pair, or revive an abandoned seat.
create function public.doodle_invitation_v1(p_user uuid,p_pair text,p_id uuid default null,p_seat uuid default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare peer uuid; board public.burrow_doodle_together_v1; stamp timestamptz;
begin
  peer:=lock_burrow_pair(p_user);
  if peer is null or burrow_pair_version_v1(p_user,peer) is distinct from p_pair then
    return jsonb_build_object('error','pair_changed');
  end if;
  stamp:=clock_timestamp();
  select * into board from burrow_doodle_together_v1
    where pair_version=p_pair and low_user=least(p_user,peer) and high_user=greatest(p_user,peer)
      and (p_id is null or id=p_id) and expires_at>stamp and closing_at is null
      and ((p_seat is not null and (case when p_user=low_user then low_seat else high_seat end)=p_seat)
        or (connected_at is null
          and (case when p_user=low_user then high_until else low_until end)>stamp
          and coalesce(case when p_user=low_user then low_until else high_until end,stamp)<=stamp))
    order by expires_at desc limit 1;
  if p_id is not null then
    if board.id is null or p_seat is null then return jsonb_build_object('error','doodle_live_ended'); end if;
    return doodle_together_command_v1(p_user,p_pair,p_seat,board.id,'enter','{"budget":true}'::jsonb);
  end if;
  return jsonb_build_object('invite',case when board.id is not null then jsonb_build_object(
    'id',board.id,'pair',p_pair,'partner',peer,'expiresAt',board.expires_at) end);
end $$;

create function public.notify_doodle_invitation_v1() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if new.low_seat is distinct from old.low_seat or new.high_seat is distinct from old.high_seat
    or new.closing_at is distinct from old.closing_at or new.connected_at is distinct from old.connected_at
    or (old.low_until>now() and new.low_until<=clock_timestamp()) or (old.high_until>now() and new.high_until<=clock_timestamp()) then
    if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
      begin
        perform realtime.send('{}'::jsonb,'doodle_invitation','burrow:'||new.low_user::text,true);
        perform realtime.send('{}'::jsonb,'doodle_invitation','burrow:'||new.high_user::text,true);
      exception when others then null;
      end;
    end if;
  end if;
  return new;
end $$;
create trigger doodle_invitation_signal after update of low_seat,high_seat,low_until,high_until,closing_at,connected_at
  on public.burrow_doodle_together_v1 for each row execute function public.notify_doodle_invitation_v1();
revoke all on function public.doodle_invitation_v1(uuid,text,uuid,uuid),public.notify_doodle_invitation_v1() from public,anon,authenticated;
grant execute on function public.doodle_invitation_v1(uuid,text,uuid,uuid) to service_role;
notify pgrst,'reload schema';
commit;
