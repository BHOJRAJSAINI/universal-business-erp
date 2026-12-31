export interface Env {
  FIREBASE_PROJECT_ID?: string;
  CORS_ORIGINS?: string;
  SQL_CONNECT_GRAPHQL_URL?: string;
  R2_DOCUMENTS?: R2Bucket;
  NOTIFICATION_QUEUE?: Queue;
  AUDIT_QUEUE?: Queue;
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
