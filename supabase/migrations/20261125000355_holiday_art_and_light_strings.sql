-- Keep permanent IDs for owned lights and fulfilled orders. Only retire regular offers.
begin;
set local lock_timeout='5s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
do $refresh$
declare matched integer;
begin
  update public.catalog_items set status='retired', updated_at=now()
  where category='light_strings' and metadata->>'slot'='light_string' and status='active'
    and stable_id in ('shop:light_strings:0cff1a91-f39d-48bc-a957-79024f98b81f', 'shop:light_strings:680b459f-0135-4fdc-adfc-4623ec3af952');
  get diagnostics matched=row_count;
  if matched<>2 then raise exception 'Expected the two active regular holiday light strings'; end if;

  update public.catalog_items as c set asset=c.asset||r.patch, updated_at=now()
  from (values
    ('limited:holiday26-red-gold:wallpaper', '926cfd174754e8c918ad658aa5b22cf21679f179deb59c13a9fe8c3bfbc696aa', '{"sha256":"dc575db360332c8611e25540426e9bd7b7194e137746ebfe480f7dac02095b1b","width":900,"height":1200,"bounds":[0,0,900,1200]}'::jsonb),
    ('limited:holiday26-red-gold:light_string', '9fea59d62e612c93350594621aa639b6b52003b841b954004d50f2b8a3f49e11', '{"sha256":"fed712d9819d9fd5539aea25c48fa6fc5255326a1c226c4cd03fa68746a2373e","width":625,"height":187,"bounds":[0,26,625,172]}'::jsonb),
    ('limited:holiday26-red-gold:lamp', '6b077473f8d135e18513f94ccf49bccfb894e6ecd272c7b47f6b45fbd0e31624', '{"sha256":"799322c4ac62fbd4a912e2c57b1f4ef8fd3281c548f5dc6d4fdf2ecb66ff00bf","width":300,"height":600,"bounds":[25,74,282,569]}'::jsonb),
    ('limited:holiday26-red-gold:table', 'be2aff34fc413eac8760f65918fe59c69b661e24b188c8f9d6ffc1fbfdeb5a5d', '{"sha256":"5a4cb5a11f19db94d2b86140c5b7579e657c147116875f68f03cffedc170cb4b","width":500,"height":300,"bounds":[41,2,449,288]}'::jsonb),
    ('limited:holiday26-red-gold:frame', 'e290977e5500e45e7f7714e3ffc56215b80bbb3f7e1e545e80530cb2ff16a483', '{"sha256":"f7a080ce92a417a667ba2801a0cec1a173f6832d728b77dc61624489bdd7482b","width":500,"height":500,"bounds":[88,0,411,474],"photoBounds":[150,128,350,416]}'::jsonb),
    ('limited:holiday26-red-gold:vase', 'f0bba408108f89bd4c68a5cc7334f7df3548c290ed1cfe27b2b2fae0075a944f', '{"sha256":"821007888376495bfaf14ec4f7b3d9a6c4545a4c41003be57d2b2fbd0919608a","width":500,"height":500,"bounds":[72,35,417,435]}'::jsonb),
    ('limited:holiday26-red-gold:flower_vase', '7b06a51b1251731adcaebc79578255015e6a8f58d70f313bda416b1292d5887c', '{"sha256":"9c870e35518bb4f3e4c84826b2f22a9df9448cb7b21d2872ebfd2077ebef802d","width":500,"height":500,"bounds":[156,289,343,500]}'::jsonb),
    ('limited:holiday26-gingerbread:light_string', '81009f9cdf8e32e4db7b4aebc1709d06776ad9dda402e93a8bc9a651ec391dec', '{"sha256":"c84739112694a8fc69f111f459c0b73286ff245e5a094272c420bfa4aad8016e","width":625,"height":187,"bounds":[0,26,625,175]}'::jsonb),
    ('limited:holiday26-gingerbread:lamp', '90a2b0a739c54191308558750f9e3eeb8fac7569affd77480bad892143a7029a', '{"sha256":"6b44c8e6961ad0cb87396a137000d1b0d37c5143fbc5fa7c7d135b956b8c0528","width":300,"height":600,"bounds":[15,37,294,581]}'::jsonb),
    ('limited:holiday26-gingerbread:ladder', '7d471acc86a80e93d6449eaa52531dabdcf65f30559b46a8211acb175417821b', '{"sha256":"f26864b7e0a0ebccfcd79334ed4cd03e5c1c40ff29359ffc0d3122ed4c9fd97d","width":600,"height":600,"bounds":[121,9,501,600]}'::jsonb),
    ('limited:holiday26-gingerbread:table', '2f8c31bb8a2a679e898966d8199052845c202fdd315b3392f1b11cd6257f5c3d', '{"sha256":"ef66930ce5afb961278a1d212e9bc739fef96d3718cf856b2706dba0c7e3c3e9","width":500,"height":300,"bounds":[41,0,458,288]}'::jsonb),
    ('limited:holiday26-gingerbread:frame', '3e643038f3002d43af903ec844beaa5fa3e147fe034bebc86c6e50a15b39ea46', '{"sha256":"df82682f220251a5d8b9fdd360e978494f05c58ac5ffcdc9f529b018e81b4ae9","width":500,"height":500,"bounds":[85,0,415,487],"photoBounds":[150,128,350,417]}'::jsonb),
    ('limited:holiday26-gingerbread:vase', '074a903a7b8ad96668bf0baa1ac558ce9d7fe6ca625e68ba64d10987a5e9df7d', '{"sha256":"447599103b3908017a3598cff7a1bf6a76ba5946d2ba1ace98bf369b55bbec2f","width":500,"height":500,"bounds":[72,35,417,435]}'::jsonb),
    ('limited:holiday26-gingerbread:flower_vase', '0e0c74af1f18317da3ec024cead33141323b8aac38645f04526dc3221818f0ee', '{"sha256":"26cc2ab0f00e69a48d8c55a45a811001ef553de94ad79b8127f33efb188690ef","width":500,"height":500,"bounds":[156,289,343,500]}'::jsonb)
  ) as r(id,previous_hash,patch)
  where c.stable_id=r.id and c.asset->>'sha256'=r.previous_hash and c.asset->>'renderer'='limited-webp';
  get diagnostics matched=row_count;
  if matched<>14 then raise exception 'Holiday Limited art differs from the expected baseline'; end if;
end $refresh$;
commit;
