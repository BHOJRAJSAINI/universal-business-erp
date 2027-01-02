import {SupabaseAuthUnavailableError,readBearerToken,verifySupabaseAccessToken} from "./supabase-auth";
import type {Env,ApiError,SupabaseIdentity} from "./types";
function json(data:unknown,status=200,headers:HeadersInit={}):Response{return new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});}
function requestId():string{return crypto.randomUUID();}
function errorResponse(code:string,message:string,id:string,status:number):Response{const body:ApiError={error:{code,message,requestId:id}};return json(body,status);}
function applyCors(request:Request,response:Response,env:Env):Response{const origin=request.headers.get("origin");const allowed=(env.CORS_ORIGINS??"").split(",").map(v=>v.trim()).filter(Boolean);const headers=new Headers(response.headers);headers.set("x-content-type-options","nosniff");headers.set("referrer-policy","no-referrer");headers.set("x-frame-options","DENY");if(origin&&allowed.includes(origin)){headers.set("access-control-allow-origin",origin);headers.set("vary","Origin");headers.set("access-control-allow-headers","Authorization, Content-Type, X-Request-Id");headers.set("access-control-allow-methods","GET, POST, PUT, PATCH, DELETE, OPTIONS");}return new Response(response.body,{status:response.status,statusText:response.statusText,headers});}
function authError(error:unknown,id:string):Response{const message=error instanceof Error?error.message:"Authentication failed";const unavailable=message.includes("not configured")||error instanceof SupabaseAuthUnavailableError;return errorResponse(error instanceof SupabaseAuthUnavailableError?"AUTH_PROVIDER_UNAVAILABLE":unavailable?"AUTH_NOT_CONFIGURED":"INVALID_TOKEN",message,id,unavailable?503:401);}
export default{async fetch(request:Request,env:Env):Promise<Response>{const suppliedId=request.headers.get("x-request-id");const id=suppliedId&&/^[a-zA-Z0-9._-]{1,80}$/.test(suppliedId)?suppliedId:requestId();const url=new URL(request.url);if(request.method==="OPTIONS")return applyCors(request,new Response(null,{status:204}),env);if(url.pathname==="/health"&&request.method==="GET")return applyCors(request,json({ok:true,service:"universal-business-erp-api",status:"healthy",requestId:id}),env);if(url.pathname==="/v1/me"&&request.method==="GET"){const token=readBearerToken(request);if(!token)return applyCors(request,errorResponse("UNAUTHENTICATED","A Supabase access token is required.",id,401),env);try{const identity=await verifySupabaseAccessToken(token,env);return applyCors(request,json({authenticated:true,user:{uid:identity.uid,email:identity.email,emailVerified:identity.emailVerified,name:identity.name},requestId:id}),env);}catch(error){return applyCors(request,authError(error,id),env);}}if(url.pathname==="/v1/tenant/context"&&request.method==="GET"){const token=readBearerToken(request);if(!token)return applyCors(request,errorResponse("UNAUTHENTICATED","A Supabase access token is required.",id,401),env);let identity:SupabaseIdentity;try{identity=await verifySupabaseAccessToken(token,env);}catch(error){return applyCors(request,authError(error,id),env);}const tenantId=url.searchParams.get("tenant_id");if(!tenantId||!/^[0-9a-f-]{36}$/i.test(tenantId))return applyCors(request,errorResponse("VALIDATION_ERROR","A valid tenant_id query parameter is required.",id,400),env);const headers={apikey:env.SUPABASE_PUBLISHABLE_KEY!,authorization:`Bearer ${token}`,accept:"application/json"};try{const membershipUrl=new URL("/rest/v1/tenant_memberships",env.SUPABASE_URL!);membershipUrl.searchParams.set("select","id,tenant_id,status");membershipUrl.searchParams.set("tenant_id",`eq.${tenantId}`);membershipUrl.searchParams.set("user_id",`eq.${identity.uid}`);membershipUrl.searchParams.set("status","eq.active");const membershipResponse=await fetch(membershipUrl,{headers,signal:AbortSignal.timeout(8000)});if(!membershipResponse.ok)return applyCors(request,errorResponse("TENANT_STORE_UNAVAILABLE","Tenant membership lookup failed.",id,503),env);const memberships=await membershipResponse.json() as Array<{id:string;tenant_id:string;status:string}>;if(!memberships.length)return applyCors(request,errorResponse("TENANT_ACCESS_DENIED","No active membership exists for this tenant.",id,403),env);const companiesUrl=new URL("/rest/v1/companies",env.SUPABASE_URL!);companiesUrl.searchParams.set("select","id,tenant_id,company_code,legal_name,display_name,status");companiesUrl.searchParams.set("tenant_id",`eq.${tenantId}`);const companiesResponse=await fetch(companiesUrl,{headers,signal:AbortSignal.timeout(8000)});if(!companiesResponse.ok)return applyCors(request,errorResponse("TENANT_STORE_UNAVAILABLE","Company lookup failed.",id,503),env);const companies=await companiesResponse.json();return applyCors(request,json({authenticated:true,membership:memberships[0],companies,requestId:id}),env);}catch{return applyCors(request,errorResponse("TENANT_STORE_UNAVAILABLE","Tenant context service is temporarily unavailable.",id,503),env);}}if(url.pathname==="/v1/integrations/maytapi/status"&&request.method==="GET"){
 const token=readBearerToken(request);
 if(!token)return applyCors(request,errorResponse("UNAUTHENTICATED","A Supabase access token is required.",id,401),env);
 try{await verifySupabaseAccessToken(token,env);}catch(error){return applyCors(request,authError(error,id),env);}
 const productConfigured=!!env.MAYTAPI_PRODUCT_ID,phoneConfigured=!!env.MAYTAPI_PHONE_ID,tokenConfigured=!!env.MAYTAPI_TOKEN;
 return applyCors(request,json({provider:"maytapi",configured:productConfigured&&phoneConfigured&&tokenConfigured,checks:{productId:productConfigured,phoneId:phoneConfigured,apiToken:tokenConfigured},requestId:id}));
}if(url.pathname==="/v1/integrations/maytapi/send"&&request.method==="POST"){
 const token=readBearerToken(request);
 if(!token)return applyCors(request,errorResponse("UNAUTHENTICATED","A Supabase access token is required.",id,401),env);
 let identity:SupabaseIdentity;
 try{identity=await verifySupabaseAccessToken(token,env);}catch(error){return applyCors(request,authError(error,id),env);}
 try{
  const input=await request.json() as {tenant_id?:string;company_id?:string;lead_id?:string;message?:string};
  const {tenant_id,company_id,lead_id}=input;
  const message=typeof input.message==="string"?input.message.trim():"";
  if(!tenant_id||!/^[0-9a-f-]{36}$/i.test(tenant_id)||!company_id||!/^[0-9a-f-]{36}$/i.test(company_id)||!lead_id||!/^[0-9a-f-]{36}$/i.test(lead_id)||message.length<1||message.length>3000)
   return applyCors(request,errorResponse("VALIDATION_ERROR","Valid tenant, company, lead and message are required.",id,400),env);
  if(!env.MAYTAPI_PRODUCT_ID||!env.MAYTAPI_PHONE_ID||!env.MAYTAPI_TOKEN)
   return applyCors(request,errorResponse("INTEGRATION_NOT_CONFIGURED","Maytapi credentials are not configured on the API Worker.",id,503),env);
  const headers={apikey:env.SUPABASE_PUBLISHABLE_KEY!,authorization:`Bearer ${token}`,accept:"application/json"};
  const membershipUrl=new URL("/rest/v1/tenant_memberships",env.SUPABASE_URL!);
  membershipUrl.searchParams.set("select","id");membershipUrl.searchParams.set("tenant_id",`eq.${tenant_id}`);
  membershipUrl.searchParams.set("user_id",`eq.${identity.uid}`);membershipUrl.searchParams.set("status","eq.active");
  const membershipResponse=await fetch(membershipUrl,{headers,signal:AbortSignal.timeout(8000)});
  if(!membershipResponse.ok)return applyCors(request,errorResponse("TENANT_STORE_UNAVAILABLE","Tenant membership lookup failed.",id,503),env);
  const memberships=await membershipResponse.json() as Array<{id:string}>;
  if(!memberships.length)return applyCors(request,errorResponse("TENANT_ACCESS_DENIED","No active membership exists for this tenant.",id,403),env);
  const leadUrl=new URL("/rest/v1/business_records",env.SUPABASE_URL!);
  leadUrl.searchParams.set("select","id,record_code,payload,status");leadUrl.searchParams.set("id",`eq.${lead_id}`);
  leadUrl.searchParams.set("tenant_id",`eq.${tenant_id}`);leadUrl.searchParams.set("company_id",`eq.${company_id}`);
  leadUrl.searchParams.set("module_key","eq.crm");leadUrl.searchParams.set("entity_type","eq.lead");leadUrl.searchParams.set("status","eq.active");
  const leadResponse=await fetch(leadUrl,{headers,signal:AbortSignal.timeout(8000)});
  if(!leadResponse.ok)return applyCors(request,errorResponse("LEAD_LOOKUP_FAILED","Lead lookup failed.",id,503),env);
  const records=await leadResponse.json() as Array<{id:string;record_code:string;payload:Record<string,unknown>;status:string}>;
  const lead=records[0];
  if(!lead)return applyCors(request,errorResponse("LEAD_NOT_FOUND","The active lead was not found in this company.",id,404),env);
  if(String(lead.payload.consent_to_contact??"").toLowerCase()!=="yes")
   return applyCors(request,errorResponse("CONTACT_CONSENT_REQUIRED","WhatsApp messaging is blocked until the lead's Contact Consent is set to Yes.",id,409),env);
  const rawPhone=String(lead.payload.phone??"").replace(/\D/g,"");
  const phone=rawPhone.length===10?`91${rawPhone}`:rawPhone;
  if(!/^\d{10,15}$/.test(phone))return applyCors(request,errorResponse("INVALID_PHONE","The lead must have a valid phone number with country code.",id,400),env);
  const maytapiUrl=`https://api.maytapi.com/api/${encodeURIComponent(env.MAYTAPI_PRODUCT_ID)}/${encodeURIComponent(env.MAYTAPI_PHONE_ID)}/sendMessage`;
  const response=await fetch(maytapiUrl,{method:"POST",headers:{"x-maytapi-key":env.MAYTAPI_TOKEN,"content-type":"application/json","accept":"application/json"},body:JSON.stringify({to_number:phone,type:"text",message}),signal:AbortSignal.timeout(15000)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||(result as {success?:boolean}).success===false)
   return applyCors(request,errorResponse("WHATSAPP_SEND_FAILED","Maytapi could not accept the WhatsApp message. Check the connected phone and integration settings.",id,502),env);
  const data=(result as {data?:{msgId?:string;chatId?:string}}).data;
  return applyCors(request,json({success:true,provider:"maytapi",messageId:data?.msgId??null,requestId:id}),env);
 }catch(error){
  const message=error instanceof Error?error.message:"WhatsApp request failed";
  const status=message.includes("timeout")?504:400;
  return applyCors(request,errorResponse("WHATSAPP_REQUEST_FAILED","Unable to process the WhatsApp request.",id,status),env);
 }
}return applyCors(request,errorResponse("NOT_FOUND","The requested API route was not found.",id,404),env);}};