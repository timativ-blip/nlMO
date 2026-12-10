-- Two shared editorial calendars. Existing media, tasks and reports are unchanged.
create table public.media_content_posts (
 id uuid primary key default gen_random_uuid(),
 plan_key text not null check(plan_key in ('regional','lev')),
 publish_date date not null,
 publish_time time,
 title text not null check(length(trim(title)) between 1 and 180),
 body text not null default '' check(length(body)<=40000),
 platforms text[] not null default '{}' check(cardinality(platforms)<=6 and platforms <@ array['vk','tg','youtube','tiktok','instagram','other']::text[]),
 materials text not null default '' check(length(materials)<=8000),
 responsible_id uuid references public.profiles(id),
 status text not null default 'planned' check(status in ('planned','in_progress','ready','published')),
 publication_url text not null default '' check(publication_url='' or (length(publication_url)<=2000 and publication_url ~ '^https://[^/@[:space:]]+([/?#]|$)')),
 archived boolean not null default false,
 version integer not null default 1,
 created_by uuid not null default auth.uid() references public.profiles(id),
 updated_by uuid not null default auth.uid() references public.profiles(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index media_content_calendar_date on public.media_content_posts(plan_key,publish_date,publish_time) where not archived;
alter table public.media_content_posts enable row level security;
revoke all on public.media_content_posts from public,anon,authenticated;
grant select on public.media_content_posts to authenticated;
grant insert(id,plan_key,publish_date,publish_time,title,body,platforms,materials,responsible_id,status,publication_url) on public.media_content_posts to authenticated;
grant update(publish_date,publish_time,title,body,platforms,materials,responsible_id,status,publication_url,archived) on public.media_content_posts to authenticated;
create policy media_content_read on public.media_content_posts for select to authenticated using((select hq_private.active()));
create policy media_content_create on public.media_content_posts for insert to authenticated with check((select hq_private.manager()));
create policy media_content_update on public.media_content_posts for update to authenticated using((select hq_private.manager())) with check((select hq_private.manager()));

create function hq_private.content_post_stamp() returns trigger language plpgsql set search_path='' as $$
begin
 if new.responsible_id is not null and not exists(select 1 from public.profiles where id=new.responsible_id and coalesce((data->>'active')::boolean,true) and not coalesce((data->>'pending')::boolean,false) and data->>'role' in ('head','staff','coordinator')) then
  raise exception 'Выберите действующего сотрудника';
 end if;
 if tg_op='INSERT' then
  new.created_by:=auth.uid(); new.created_at:=now(); new.version:=1;
 else
  new.id:=old.id; new.plan_key:=old.plan_key; new.created_by:=old.created_by; new.created_at:=old.created_at; new.version:=old.version+1;
 end if;
 new.updated_by:=auth.uid(); new.updated_at:=now();
 return new;
end
$$;
revoke all on function hq_private.content_post_stamp() from public,anon,authenticated;
create trigger media_content_stamp before insert or update on public.media_content_posts for each row execute function hq_private.content_post_stamp();
