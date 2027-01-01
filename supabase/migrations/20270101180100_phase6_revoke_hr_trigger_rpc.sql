-- Trigger functions are invoked by PostgreSQL triggers only, never through PostgREST RPC.
revoke all on function public.enforce_hr_lifecycle_record() from public, anon, authenticated;
revoke all on function public.audit_hr_lifecycle_record() from public, anon, authenticated;
