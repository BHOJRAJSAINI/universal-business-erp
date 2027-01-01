-- Tighten all parent, relationship and audit references to the same company, not merely the same tenant.
alter table public.master_records add constraint master_records_tenant_company_id_uq unique (tenant_id,company_id,id);
alter table public.master_records drop constraint if exists master_records_parent_scope_fk;
alter table public.master_records add constraint master_records_parent_scope_fk
 foreign key (tenant_id,company_id,parent_master_id)
 references public.master_records(tenant_id,company_id,id) on delete restrict;
alter table public.master_relationships drop constraint if exists master_relationship_source_fk;
alter table public.master_relationships add constraint master_relationship_source_fk
 foreign key (tenant_id,company_id,source_master_id)
 references public.master_records(tenant_id,company_id,id) on delete cascade;
alter table public.master_relationships drop constraint if exists master_relationship_target_fk;
alter table public.master_relationships add constraint master_relationship_target_fk
 foreign key (tenant_id,company_id,target_master_id)
 references public.master_records(tenant_id,company_id,id) on delete cascade;
alter table public.master_audit_logs drop constraint if exists master_audit_record_fk;
alter table public.master_audit_logs add constraint master_audit_record_fk
 foreign key (tenant_id,company_id,master_record_id)
 references public.master_records(tenant_id,company_id,id) on delete cascade;