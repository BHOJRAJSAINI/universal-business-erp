insert into public.permissions (permission_key, description)
values
 ('documents.read', 'View and download tenant documents'),
 ('documents.manage', 'Upload, replace and delete tenant documents')
on conflict (permission_key) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'erp-private-documents',
  'erp-private-documents',
  false,
  10485760,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'text/plain',
    'text/csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "ERP tenant members can read private documents" on storage.objects;
create policy "ERP tenant members can read private documents"
on storage.objects for select to authenticated
using (
  bucket_id = 'erp-private-documents'
  and private.is_active_tenant_member(((storage.foldername(name))[1])::uuid)
  and (
    private.has_tenant_permission(((storage.foldername(name))[1])::uuid, 'documents.read')
    or private.has_tenant_permission(((storage.foldername(name))[1])::uuid, 'documents.manage')
  )
);

drop policy if exists "ERP tenant members can upload private documents" on storage.objects;
create policy "ERP tenant members can upload private documents"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'erp-private-documents'
  and private.is_active_tenant_member(((storage.foldername(name))[1])::uuid)
  and private.has_tenant_permission(((storage.foldername(name))[1])::uuid, 'documents.manage')
);

drop policy if exists "ERP tenant members can update private documents" on storage.objects;
create policy "ERP tenant members can update private documents"
on storage.objects for update to authenticated
using (
  bucket_id = 'erp-private-documents'
  and private.is_active_tenant_member(((storage.foldername(name))[1])::uuid)
  and private.has_tenant_permission(((storage.foldername(name))[1])::uuid, 'documents.manage')
)
with check (
  bucket_id = 'erp-private-documents'
  and private.is_active_tenant_member(((storage.foldername(name))[1])::uuid)
  and private.has_tenant_permission(((storage.foldername(name))[1])::uuid, 'documents.manage')
);

drop policy if exists "ERP tenant members can delete private documents" on storage.objects;
create policy "ERP tenant members can delete private documents"
on storage.objects for delete to authenticated
using (
  bucket_id = 'erp-private-documents'
  and private.is_active_tenant_member(((storage.foldername(name))[1])::uuid)
  and private.has_tenant_permission(((storage.foldername(name))[1])::uuid, 'documents.manage')
);
