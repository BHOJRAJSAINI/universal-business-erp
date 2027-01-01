import type {Env,SupabaseIdentity} from "./types";
type SupabaseUser={id?:string;email?:string;email_confirmed_at?:string|null;user_metadata?:Record<string,unknown>};
export class SupabaseAuthUnavailableError extends Error{constructor(message:string){super(message);this.name="SupabaseAuthUnavailableError";}}
export function readBearerToken(request:Request):string|null{const value=request.headers.get("authorization");if(!value)return null;const match=value.match(/^Bearer\s+(.+)$/i);return match?.[1]??null;}
export async function verifySupabaseAccessToken(token:string,env:Env):Promise<SupabaseIdentity>{
 if(token.length>8192||token.split(".").length!==3||token.split(".").some(p=>!p))throw new Error("Invalid bearer token");
 const projectUrl=env.SUPABASE_URL?.trim().replace(/\/$/,"");const publishableKey=env.SUPABASE_PUBLISHABLE_KEY?.trim();
 if(!projectUrl||!publishableKey)throw new Error("Supabase authentication is not configured");
 let parsed:URL;try{parsed=new URL(projectUrl);}catch{throw new Error("Supabase project URL is invalid");}
 if(parsed.protocol!=="https:"||!parsed.hostname.endsWith(".supabase.co"))throw new Error("Supabase project URL is invalid");
 let response:Response;try{response=await fetch(new URL("/auth/v1/user",projectUrl),{method:"GET",headers:{apikey:publishableKey,authorization:\`Bearer \${token}\`,accept:"application/json"},signal:AbortSignal.timeout(8000)});}catch{throw new SupabaseAuthUnavailableError("Supabase Auth service is temporarily unavailable");}
 if(response.status===401||response.status===403)throw new Error("Supabase access token is invalid or expired");
 if(!response.ok)throw new SupabaseAuthUnavailableError("Supabase Auth service is temporarily unavailable");
 const user=await response.json() as SupabaseUser;if(!user.id||!/^[0-9a-f-]{36}$/i.test(user.id))throw new Error("Supabase returned an invalid user identity");
 const metadata=user.user_metadata??{};return{uid:user.id,email:typeof user.email==="string"?user.email:undefined,emailVerified:!!user.email_confirmed_at,name:typeof metadata.full_name==="string"?metadata.full_name:typeof metadata.name==="string"?metadata.name:undefined,claims:{}};
}
