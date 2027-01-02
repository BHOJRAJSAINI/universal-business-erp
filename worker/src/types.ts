export interface R2BucketBinding { put(key: string, value: ReadableStream | ArrayBuffer | string, options?: unknown): Promise<unknown>; get(key: string): Promise<unknown>; }
export interface QueueBinding { send(body: unknown): Promise<void>; }
export interface Env {
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  CORS_ORIGINS?: string;
  MAYTAPI_ENCRYPTION_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_OAUTH_REDIRECT_URI?: string;
  GOOGLE_OAUTH_STATE_SECRET?: string;
  GOOGLE_GMAIL_ENCRYPTION_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  FRONTEND_URL?: string;
  R2_DOCUMENTS?: R2BucketBinding;
  NOTIFICATION_QUEUE?: QueueBinding;
  AUDIT_QUEUE?: QueueBinding;
}
export interface SupabaseIdentity {
  uid: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
  claims: Record<string, unknown>;
}
export interface TenantContext { tenantId: string; companyId: string; branchId?: string; userId: string; roles: string[]; permissions: string[]; }
export interface ApiError { error: { code: string; message: string; requestId: string; }; }
