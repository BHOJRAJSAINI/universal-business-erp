import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase, supabaseMissingConfig } from "../lib/supabase";
type ERPUser = { id: string; email?: string; displayName?: string };
type AuthContextValue = { user: ERPUser | null; loading: boolean; configured: boolean; recovery: boolean; updatePassword: (password: string) => Promise<void>; signIn: (email: string, password: string) => Promise<void>; signUp: (email: string, password: string, fullName: string) => Promise<boolean>; resetPassword: (email: string) => Promise<void>; logOut: () => Promise<void> };
const AuthContext = createContext<AuthContextValue | null>(null);
const mapUser = (user: User | null): ERPUser | null => user ? ({ id: user.id, email: user.email ?? undefined, displayName: (user.user_metadata?.full_name as string | undefined) ?? (user.user_metadata?.name as string | undefined) }) : null;
export function AuthProvider({ children }: { children: ReactNode }) {
 const [user,setUser]=useState<ERPUser|null>(null); const [loading,setLoading]=useState(true); const [recovery,setRecovery]=useState(false);
 useEffect(()=>{ if(!supabase){setLoading(false);return;} supabase.auth.getSession().then(({data})=>{setUser(mapUser(data.session?.user??null));setLoading(false);}); const {data:listener}=supabase.auth.onAuthStateChange((event,session)=>{setUser(mapUser(session?.user??null));if(event==="PASSWORD_RECOVERY")setRecovery(true);if(event==="SIGNED_OUT")setRecovery(false);setLoading(false);}); return ()=>listener.subscription.unsubscribe(); },[]);
 const value=useMemo<AuthContextValue>(()=>({user,loading,recovery,configured:supabaseMissingConfig.length===0&&!!supabase,\n updatePassword:async(password)=>{if(!supabase)throw new Error("Supabase is not configured.");const {error}=await supabase.auth.updateUser({password});if(error)throw error;setRecovery(false);},
 signIn:async(email,password)=>{if(!supabase)throw new Error("Supabase is not configured.");const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});if(error)throw error;},
 signUp:async(email,password,fullName)=>{if(!supabase)throw new Error("Supabase is not configured.");const {data,error}=await supabase.auth.signUp({email:email.trim(),password,options:{data:{full_name:fullName.trim()},emailRedirectTo:window.location.origin}});if(error)throw error;return !!data.session;},
 resetPassword:async(email)=>{if(!supabase)throw new Error("Supabase is not configured.");const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:window.location.origin});if(error)throw error;},
 logOut:async()=>{if(!supabase)return;const {error}=await supabase.auth.signOut();if(error)throw error;}
 }),[user,loading]); return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth(){const value=useContext(AuthContext);if(!value)throw new Error("useAuth must be used inside AuthProvider");return value;}
