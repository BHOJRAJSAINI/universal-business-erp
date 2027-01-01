-- Restrict private ERP document objects to the tenant AND company encoded in the object path.
-- Expected object path: tenant_uuid/company_uuid/module/entity/record_uuid/file_name
DROP POLICY IF EXISTS "ERP tenant members can read private documents" ON storage.objects;
DROP POLICY IF EXISTS "ERP tenant members can upload private documents" ON storage.objects;
DROP POLICY IF EXISTS "ERP tenant members can update private documents" ON storage.objects;
DROP POLICY IF EXISTS "ERP tenant members can delete private documents" ON storage.objects;

CREATE POLICY "ERP tenant members can read private documents"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'erp-private-documents'
  AND array_length(storage.foldername(name), 1) >= 5
  AND private.is_active_tenant_member(((storage.foldername(name))[1])::uuid)
  AND EXISTS (
    SELECT 1 FROM public.companies c
    WHERE c.id = ((storage.foldername(name))[2])::uuid
      AND c.tenant_id = ((storage.foldername(name))[1])::uuid
  )
  AND (
    private.has_tenant_permission(((storage.foldername(name))[1])::uuid, 'documents.read')
    OR private.has_tenant_permission(((storage.foldername(name))[1])::uuid, 'documents.manage')
  )
);

CREATE POLICY "ERP tenant members can upload private documents"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'erp-private-documents'
  AND array_length(storage.foldername(name), 1) >= 5
  AND private.is_active_tenant_member(((storage.foldername(name))[1])::uuid)
  AND EXISTS (
    SELECT 1 FROM public.companies c
    WHERE c.id = ((storage.foldername(name))[2])::uuid
      AND c.tenant_id = ((storage.foldername(name))[1])::uuid
  )
  AND private.has_tenant_permission(((storage.foldername(name))[1])::uuid, 'documents.manage')
);

CREATE POLICY "ERP tenant members can update private documents"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'erp-private-documents'
  AND array_length(storage.foldername(name), 1) >= 5
  AND private.is_active_tenant_member(((storage.foldername(name))[1])::uuid)
  AND EXISTS (
    SELECT 1 FROM public.companies c
    WHERE c.id = ((storage.foldername(name))[2])::uuid
      AND c.tenant_id = ((storage.foldername(name))[1])::uuid
  )
  AND private.has_tenant_permission(((storage.foldername(name))[1])::uuid, 'documents.manage')
)
WITH CHECK (
  bucket_id = 'erp-private-documents'
  AND array_length(storage.foldername(name), 1) >= 5
  AND private.is_active_tenant_member(((storage.foldername(name))[1])::uuid)
  AND EXISTS (
    SELECT 1 FROM public.companies c
    WHERE c.id = ((storage.foldername(name))[2])::uuid
      AND c.tenant_id = ((storage.foldername(name))[1])::uuid
  )
  AND private.has_tenant_permission(((storage.foldername(name))[1])::uuid, 'documents.manage')
);

CREATE POLICY "ERP tenant members can delete private documents"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'erp-private-documents'
  AND array_length(storage.foldername(name), 1) >= 5
  AND private.is_active_tenant_member(((storage.foldername(name))[1])::uuid)
  AND EXISTS (
    SELECT 1 FROM public.companies c
    WHERE c.id = ((storage.foldername(name))[2])::uuid
      AND c.tenant_id = ((storage.foldername(name))[1])::uuid
  )
  AND private.has_tenant_permission(((storage.foldername(name))[1])::uuid, 'documents.manage')
);
