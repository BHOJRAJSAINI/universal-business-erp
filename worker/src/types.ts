export interface R2BucketBinding {\n  put(key: string, value: ReadableStream | ArrayBuffer | string, options?: unknown): Promise<unknown>;\n  get(key: string): Promise<unknown>;\n}\n\nexport interface QueueBinding {\n  send(body: unknown): Promise<void>;\n}\n\nexport interface Env {
  FIREBASE_PROJECT_ID?: string;
  CORS_ORIGINS?: string;
  SQL_CONNECT_GRAPHQL_URL?: string;
  R2_DOCUMENTS?: R2BucketBinding;
  NOTIFICATION_QUEUE?: QueueBinding;
  AUDIT_QUEUE?: QueueBinding;
}

export interface FirebaseIdentity {
  uid: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
  claims: Record<string, unknown>;
}

export interface TenantContext {
  tenantId: string;
  companyId: string;
  branchId?: string;
  userId: string;
  roles: string[];
  permissions: string[];
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    requestId: string;
  };
}
