-- Enable Row Level Security (RLS) across all CivicConnect public tables.
-- 15 backend-only tables deny direct PostgREST client access (anon/authenticated)
-- while preserving full access for Express (postgres owner) and Edge/batch
-- workers (service_role). `notifications` permits authenticated users to read
-- and mark their own notifications as read.

do $$
declare
  backend_tables text[] := array[
    'UserDevices',
    'ai_feedback_queue',
    'audit_logs',
    'departments',
    'issues',
    'permissions',
    'processing_jobs',
    'repairs',
    'role_permissions',
    'roles',
    'ulb_boundaries',
    'user_roles',
    'users',
    'wards',
    'zones'
  ];
  tbl text;
  pol record;
  has_supabase_roles boolean;
  has_auth_uid boolean;
begin
  select exists(select 1 from pg_roles where rolname = 'anon')
     and exists(select 1 from pg_roles where rolname = 'authenticated')
    into has_supabase_roles;

  has_auth_uid := to_regprocedure('auth.uid()') is not null;

  foreach tbl in array backend_tables loop
    if to_regclass(format('public.%I', tbl)) is null then
      continue;
    end if;

    execute format('alter table public.%I enable row level security;', tbl);

    for pol in
      select policyname
        from pg_policies
       where schemaname = 'public'
         and tablename = tbl
    loop
      execute format('drop policy if exists %I on public.%I;', pol.policyname, tbl);
    end loop;

    if has_supabase_roles then
      execute format('revoke all on table public.%I from anon, authenticated;', tbl);
      execute format(
        'create policy %I on public.%I for all to anon, authenticated using (false) with check (false);',
        'deny_client_api_access',
        tbl
      );
    end if;
  end loop;

  if to_regclass('public.notifications') is not null then
    execute 'alter table public.notifications enable row level security;';

    for pol in
      select policyname
        from pg_policies
       where schemaname = 'public'
         and tablename = 'notifications'
    loop
      execute format('drop policy if exists %I on public.notifications;', pol.policyname);
    end loop;

    if has_supabase_roles and has_auth_uid then
      execute 'revoke all on table public.notifications from anon, authenticated;';
      execute 'grant select, update (is_read) on table public.notifications to authenticated;';
      execute $policy$
        create policy "notifications_select_own"
          on public.notifications
          for select
          to authenticated
          using ((select auth.uid()) = user_id);
      $policy$;
      execute $policy$
        create policy "notifications_update_own"
          on public.notifications
          for update
          to authenticated
          using ((select auth.uid()) = user_id)
          with check ((select auth.uid()) = user_id);
      $policy$;
    end if;

    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (
         select 1
           from pg_publication_tables
          where pubname = 'supabase_realtime'
            and schemaname = 'public'
            and tablename = 'notifications'
       ) then
      execute 'alter publication supabase_realtime add table public.notifications;';
    end if;
  end if;

  if has_supabase_roles then
    foreach tbl in array array['spatial_ref_sys', 'geometry_columns', 'geography_columns'] loop
      if to_regclass(format('public.%I', tbl)) is not null then
        begin
          execute format('revoke all on table public.%I from anon, authenticated;', tbl);
        exception when insufficient_privilege then
          null;
        end;
      end if;
    end loop;
  end if;
end
$$;
