import { supabase } from "./supabase";

const BUCKET = "erp-private-documents";

export type TenantDocumentScope = {
  tenantId: string;
  companyId: string;
  branchId?: string | null;
  moduleKey: string;
  recordId: string;
};

const safeSegment = (value: string, label: string) => {
  const clean = value.trim().replace(/[^a-zA-Z0-9_-]/g, "-");
  if (!clean) throw new Error(`Invalid ${label}.`);
  return clean;
};

const requireClient = () => {
  if (!supabase) throw new Error("Supabase is not configured.");
  return supabase;
};

/** Uploads a private ERP document under tenant/company/branch scope. */
export async function uploadTenantDocument(file: File, scope: TenantDocumentScope) {
  const client = requireClient();
  const tenant = safeSegment(scope.tenantId, "tenant id");
  const company = safeSegment(scope.companyId, "company id");
  const branch = safeSegment(scope.branchId || "unassigned", "branch id");
  const module = safeSegment(scope.moduleKey, "module key");
  const record = safeSegment(scope.recordId, "record id");
  const filename = safeSegment(file.name.replace(/\.[^.]+$/, ""), "file name");
  const extension = file.name.includes(".") ? file.name.split(".").pop()?.toLowerCase() : "bin";
  const path = `${tenant}/${company}/${branch}/${module}/${record}/${crypto.randomUUID()}-${filename}${extension ? `.${extension}` : ""}`;

  const { data, error } = await client.storage.from(BUCKET).upload(path, file, {
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });
  if (error) throw error;
  return { bucket: BUCKET, path: data.path, originalName: file.name, size: file.size, mimeType: file.type };
}

/** Creates a short-lived URL; private bucket RLS is checked when it is created. */
export async function createTenantDocumentUrl(path: string, expiresInSeconds = 60) {
  const client = requireClient();
  const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, expiresInSeconds);
  if (error) throw error;
  return data.signedUrl;
}

export async function deleteTenantDocument(path: string) {
  const client = requireClient();
  const { error } = await client.storage.from(BUCKET).remove([path]);
  if (error) throw error;
}


/** Uploads a batch and removes already-uploaded objects if a later upload fails. */
export async function uploadTenantDocuments(files: File[], scope: TenantDocumentScope) {
  for (const file of files) {
    if (file.size > 10 * 1024 * 1024) {
      throw new Error(file.name + " exceeds the 10 MB file limit.");
    }
  }
  const uploaded: Awaited<ReturnType<typeof uploadTenantDocument>>[] = [];
  try {
    for (const file of files) uploaded.push(await uploadTenantDocument(file, scope));
    return uploaded;
  } catch (error) {
    const paths = uploaded.map((item) => item.path);
    if (paths.length) {
      const { error: cleanupError } = await requireClient().storage.from(BUCKET).remove(paths);
      if (cleanupError) {
        throw new Error(
          (error instanceof Error ? error.message : "Document upload failed.") +
          " Cleanup of partially uploaded files also failed; contact an administrator."
        );
      }
    }
    throw error;
  }
}

/** Best-effort rollback for objects uploaded before a record metadata write failed. */
export async function rollbackTenantDocuments(paths: string[]) {
  if (!paths.length) return;
  const { error } = await requireClient().storage.from(BUCKET).remove(paths);
  if (error) throw error;
}
