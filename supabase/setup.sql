-- Asha Interiors | run once in a dedicated Supabase project using SQL Editor.
-- Rerunning this file preserves existing rows and media.
begin;

create schema if not exists asha_private;
revoke all on schema asha_private from public, anon, authenticated;
grant usage on schema asha_private to service_role;

create table if not exists asha_private.studio_settings (
  id integer primary key check (id = 1),
  revision integer not null,
  data text not null
);
create table if not exists asha_private.quotation_requests (
  seq bigint generated always as identity unique,
  id text primary key,
  received_at timestamptz not null default now(),
  name text not null, email text not null, phone text not null, city text not null,
  spaces text not null, budget text not null, amount_inr bigint check(amount_inr > 0),
  start_time text not null, notes text not null, designs text not null,
  stage text not null default 'New' check(stage in ('New','Contacted','Quoted','Won','Closed')),
  mail_status text not null default 'Not sent', wa_status text not null default 'Not sent',
  mail_date timestamptz, wa_date timestamptz
);
create table if not exists asha_private.traffic (
  id bigint generated always as identity primary key,
  created timestamptz not null default now(),
  event text not null check(event in ('view','call','whatsapp')),
  source text not null, location text not null, browser text not null, device text not null
);
create index if not exists asha_traffic_time on asha_private.traffic(created);
create index if not exists asha_traffic_event on asha_private.traffic(event,created);
create index if not exists asha_quote_time on asha_private.quotation_requests(received_at);
alter table asha_private.studio_settings enable row level security;
alter table asha_private.quotation_requests enable row level security;
alter table asha_private.traffic enable row level security;
revoke all on all tables in schema asha_private from public,anon,authenticated;
grant select,insert,update on all tables in schema asha_private to service_role;
grant usage,select on all sequences in schema asha_private to service_role;

-- Server-only Data API entry point. No raw query text is accepted.
create or replace function public.asha_studio(op text, args jsonb)
returns jsonb language plpgsql security invoker set search_path = '' set timezone = 'UTC'
as $function$
declare
  n integer;
  result jsonb;
  since_time timestamptz;
  search_text text;
  show_only text;
  page_no integer;
begin
  case op
  when 'settings_read' then
    select jsonb_build_object('revision',s.revision,'data',s.data) into result
      from asha_private.studio_settings s where id=1;
    return result;
  when 'settings_save' then
    if (args->>'revision')::integer=0 then
      insert into asha_private.studio_settings(id,revision,data)
        values(1,1,args->>'data') on conflict(id) do nothing;
    else
      update asha_private.studio_settings set revision=revision+1,data=args->>'data'
        where id=1 and revision=(args->>'revision')::integer;
    end if;
  when 'log' then
    insert into asha_private.traffic(event,source,location,browser,device)
      values(args->>'event',args->>'source',args->>'location',args->>'browser',args->>'device');
  when 'quote_add' then
    insert into asha_private.quotation_requests(id,name,email,phone,city,spaces,budget,amount_inr,start_time,notes,designs)
      values(args->>'id',args->>'name',args->>'email',args->>'phone',args->>'city',args->>'spaces',
        args->>'budget',(args->>'amount_inr')::bigint,args->>'start_time',args->>'notes',args->>'designs')
      on conflict(id) do nothing;
  when 'quote_get' then
    select to_jsonb(q) into result from asha_private.quotation_requests q where id=args->>'id';
    return result;
  when 'stage' then
    update asha_private.quotation_requests set stage=args->>'stage' where id=args->>'id';
  when 'claim','finish' then
    -- Only one invocation can claim an alert. Recover abandoned attempts after two minutes.
    if args->>'ch'='mail' then
      update asha_private.quotation_requests set mail_status=args->>'status',mail_date=now()
      where id=args->>'id' and (
        (op='finish' and mail_status='Sending') or
        (op='claim' and (mail_status in ('Not sent','Setup needed','Failed','Unconfirmed')
           or (mail_status='Sending' and mail_date<now()-interval '2 minutes'))));
    elsif args->>'ch'='wa' then
      update asha_private.quotation_requests set wa_status=args->>'status',wa_date=now()
      where id=args->>'id' and (
        (op='finish' and wa_status='Sending') or
        (op='claim' and (wa_status in ('Not sent','Setup needed','Failed','Unconfirmed')
           or (wa_status='Sending' and wa_date<now()-interval '2 minutes'))));
    else
      raise exception 'Invalid channel';
    end if;
  when 'overview' then
    since_time := (args->>'start')::timestamptz;
    with activity as (select * from asha_private.traffic where created>=since_time),
    views as (select * from activity where event='view'),
    leads as (select * from asha_private.quotation_requests where received_at>=since_time),
    days as (
      select (created at time zone 'Asia/Kolkata')::date as day,count(*) n from views group by 1
    ),
    devices as (select device label,count(*) n from views group by 1 order by n desc,label limit 8),
    browsers as (select browser label,count(*) n from views group by 1 order by n desc,label limit 8),
    places as (select location label,count(*) n from views group by 1 order by n desc,label limit 8),
    recent as (select * from activity order by id desc limit 6)
    select jsonb_build_object(
      'counts',jsonb_build_object(
        'view',(select count(*) from views),
        'call',(select count(*) from activity where event='call'),
        'whatsapp',(select count(*) from activity where event='whatsapp'),
        'quotes',(select count(*) from leads),
        'fresh',(select count(*) from leads where stage='New')),
      'days',coalesce((select jsonb_agg(x order by x.day) from days x),'[]'),
      'devices',coalesce((select jsonb_agg(x order by x.n desc,x.label) from devices x),'[]'),
      'browsers',coalesce((select jsonb_agg(x order by x.n desc,x.label) from browsers x),'[]'),
      'places',coalesce((select jsonb_agg(x order by x.n desc,x.label) from places x),'[]'),
      'recent',coalesce((select jsonb_agg(x order by x.id desc) from recent x),'[]')
    ) into result;
    return result;
  when 'list' then
    since_time := (args->>'start')::timestamptz;
    search_text := lower(args->>'search');
    show_only := args->>'filter';
    page_no := least(100000,greatest(0,(args->>'page')::integer));
    if (args->>'quotes')::boolean then
      with filtered as (
        select * from asha_private.quotation_requests
        where received_at>=since_time and (show_only='' or stage=show_only)
          and (search_text='' or strpos(lower(concat_ws(chr(10),name,phone,email,city,spaces,designs)),search_text)>0)
      ), rows_to_show as (select * from filtered order by seq desc limit 20 offset page_no*20)
      select jsonb_build_object('items',coalesce((select jsonb_agg(x order by x.seq desc) from rows_to_show x),'[]'),
        'total',(select count(*) from filtered),'page',page_no) into result;
    else
      with filtered as (
        select * from asha_private.traffic where created>=since_time and (show_only='' or event=show_only)
          and (search_text='' or strpos(lower(concat_ws(chr(10),location,browser,device,source)),search_text)>0)
      ), rows_to_show as (select * from filtered order by id desc limit 20 offset page_no*20)
      select jsonb_build_object('items',coalesce((select jsonb_agg(x order by x.id desc) from rows_to_show x),'[]'),
        'total',(select count(*) from filtered),'page',page_no) into result;
    end if;
    return result;
  else
    raise exception 'Invalid operation';
  end case;
  get diagnostics n = row_count;
  return to_jsonb(n);
end;
$function$;
revoke all on function public.asha_studio(text,jsonb) from public, anon, authenticated;
grant execute on function public.asha_studio(text,jsonb) to service_role;

-- Keep the bucket private. Visitors only receive individual images through /media/.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('asha-media','asha-media',false,4194304,array['image/jpeg','image/png','image/webp'])
  on conflict(id) do nothing;
do $guard$
begin
  if exists (select 1 from storage.buckets where id='asha-media' and public) then
    raise exception 'asha-media is already public. Use a private bucket in a dedicated project.';
  end if;
end;
$guard$;
notify pgrst, 'reload schema';
commit;
