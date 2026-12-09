import type { Sequelize } from 'sequelize';

/** Backend-owned tables locked down from direct Supabase client API access. */
export const BACKEND_ONLY_TABLES = [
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
    'zones',
] as const;

const RLS_ENFORCEMENT_SQL = `
DO $$
DECLARE
    backend_tables text[] := ARRAY[${BACKEND_ONLY_TABLES.map((t) => `'${t}'`).join(', ')}];
    tbl text;
    pol record;
    has_supabase_roles boolean;
    has_auth_uid boolean;
BEGIN
    SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname = 'anon')
       AND EXISTS(SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
      INTO has_supabase_roles;

    has_auth_uid := to_regprocedure('auth.uid()') IS NOT NULL;

    FOREACH tbl IN ARRAY backend_tables LOOP
        IF to_regclass(format('public.%I', tbl)) IS NULL THEN
            CONTINUE;
        END IF;

        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

        FOR pol IN
            SELECT policyname
              FROM pg_policies
             WHERE schemaname = 'public'
               AND tablename = tbl
        LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, tbl);
        END LOOP;

        IF has_supabase_roles THEN
            EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated;', tbl);
            EXECUTE format(
                'CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);',
                'deny_client_api_access',
                tbl
            );
        END IF;
    END LOOP;

    IF to_regclass('public.notifications') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;';

        FOR pol IN
            SELECT policyname
              FROM pg_policies
             WHERE schemaname = 'public'
               AND tablename = 'notifications'
        LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.notifications;', pol.policyname);
        END LOOP;

        IF has_supabase_roles AND has_auth_uid THEN
            EXECUTE 'REVOKE ALL ON TABLE public.notifications FROM anon, authenticated;';
            EXECUTE 'GRANT SELECT, UPDATE (is_read) ON TABLE public.notifications TO authenticated;';
            EXECUTE $policy$
                CREATE POLICY "notifications_select_own"
                    ON public.notifications
                    FOR SELECT
                    TO authenticated
                    USING ((SELECT auth.uid()) = user_id);
            $policy$;
            EXECUTE $policy$
                CREATE POLICY "notifications_update_own"
                    ON public.notifications
                    FOR UPDATE
                    TO authenticated
                    USING ((SELECT auth.uid()) = user_id)
                    WITH CHECK ((SELECT auth.uid()) = user_id);
            $policy$;
        END IF;

        IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
           AND NOT EXISTS (
               SELECT 1
                 FROM pg_publication_tables
                WHERE pubname = 'supabase_realtime'
                  AND schemaname = 'public'
                  AND tablename = 'notifications'
           ) THEN
            EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;';
        END IF;
    END IF;

    IF has_supabase_roles THEN
        FOREACH tbl IN ARRAY ARRAY['spatial_ref_sys', 'geometry_columns', 'geography_columns'] LOOP
            IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
                BEGIN
                    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated;', tbl);
                EXCEPTION WHEN insufficient_privilege THEN
                    NULL;
                END;
            END IF;
        END LOOP;
    END IF;
END
$$;
`;

/** Applies idempotent RLS policies across all application tables. */
export async function applyRowLevelSecurity(sequelize: Sequelize): Promise<void> {
    await sequelize.query(RLS_ENFORCEMENT_SQL);
}
