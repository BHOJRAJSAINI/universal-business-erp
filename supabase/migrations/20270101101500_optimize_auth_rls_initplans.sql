-- Keep auth.uid() evaluation stable per statement for large RLS scans.
DROP POLICY IF EXISTS "members read membership roles" ON public.membership_roles;
CREATE POLICY "members read membership roles" ON public.membership_roles
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.tenant_memberships tm
      WHERE tm.id = membership_roles.membership_id
        AND (tm.user_id = (SELECT auth.uid()) OR private.is_active_tenant_member(tm.tenant_id))
    )
  );

DROP POLICY IF EXISTS "members read memberships" ON public.tenant_memberships;
CREATE POLICY "members read memberships" ON public.tenant_memberships
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR private.is_active_tenant_member(tenant_id)
  );

DROP POLICY IF EXISTS "users insert own profile" ON public.user_profiles;
CREATE POLICY "users insert own profile" ON public.user_profiles
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "users read own profile" ON public.user_profiles;
CREATE POLICY "users read own profile" ON public.user_profiles
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "users update own profile" ON public.user_profiles;
CREATE POLICY "users update own profile" ON public.user_profiles
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
