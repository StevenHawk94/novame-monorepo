-- Keep the existing pair write (including bunny assignment) atomic. The fast
-- path returns the relationship generation from the same transaction.
begin;
create function public.read_pairing_receipt_v1(p_user_id uuid, p_expected_code text default null)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'pairVersion', public.burrow_pair_version_v1(a.user_id, p.id),
    'partner', jsonb_build_object('userId', p.id,
      'displayName', coalesce(nullif(btrim(p.display_name), ''), 'Partner'),
      'avatarUrl', coalesce(p.avatar_url, ''),
      'isDefaultAvatar', p.is_default_avatar is distinct from false))
  from public.pairings a
  join public.pairings b on b.user_id = a.partner_user_id and b.partner_user_id = a.user_id
  join public.profiles p on p.id = a.partner_user_id
  where a.user_id = p_user_id
    and (p_expected_code is null or p.invite_code = p_expected_code);
$$;

create function public.pair_immediately_with_receipt_v1(
  p_user_id uuid, p_partner_id uuid, p_relationship text, p_since date
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  result jsonb;
  receipt jsonb;
begin
  result := public.pair_immediately(p_user_id, p_partner_id, p_relationship, p_since);
  if result->>'error' is not null then
    return result;
  end if;
  receipt := public.read_pairing_receipt_v1(p_user_id);
  if receipt->'partner'->>'userId' is distinct from p_partner_id::text
     or receipt->>'pairVersion' is null then
    raise exception 'Missing confirmed pairing receipt';
  end if;
  return result || receipt;
end;
$$;

revoke all on function public.read_pairing_receipt_v1(uuid,text),
  public.pair_immediately_with_receipt_v1(uuid,uuid,text,date) from public, anon, authenticated;
grant execute on function public.read_pairing_receipt_v1(uuid,text),
  public.pair_immediately_with_receipt_v1(uuid,uuid,text,date) to service_role;
notify pgrst, 'reload schema';
commit;
