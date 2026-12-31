import { useState, type FormEvent } from "react";
import { Activity, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { useAuth } from "./AuthProvider";
import { firebaseMissingConfig } from "../lib/firebase";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, loading, configured, signIn, resetPassword } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  if (loading) return <div className="auth-loading"><Activity size={20}/> Checking secure session…</div>;
  if (user) return <>{children}</>;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try { await signIn(email, password); }
    catch (e) { setError(e instanceof Error ? e.message : "Sign in failed. Please try again."); }
    finally { setBusy(false); }
  };

  const forgot = async () => {
    setBusy(true); setError(""); setMessage("");
    try { await resetPassword(email); setMessage("If this email is registered, a password reset link has been sent."); }
    catch { setError("Unable to send the reset email. Check the address and Firebase email settings."); }
    finally { setBusy(false); }
  };

  if (!configured) return <main className="auth-screen"><section className="auth-card auth-config-card">
    <div className="auth-brand"><div className="auth-brand-mark"><ShieldCheck size={22}/></div><div><strong>universal<span>.</span></strong><small>BUSINESS ERP</small></div></div>
    <div className="auth-kicker">SECURE PLATFORM SETUP</div><h1>Connect Firebase Authentication</h1>
    <p>The ERP workspace is protected. Add the following Firebase web-app values to your deployment environment before users can sign in.</p>
    <div className="auth-config-list">{firebaseMissingConfig.map((key) => <code key={key}>{key}</code>)}</div>
    <p className="auth-footnote">Create a Firebase project, enable Email/Password sign-in, then add these values to your local <code>.env.local</code> and hosting environment. Never commit private service-account keys.</p>
  </section></main>;

  return <main className="auth-screen"><section className="auth-card">
    <div className="auth-brand"><div className="auth-brand-mark"><ShieldCheck size={22}/></div><div><strong>universal<span>.</span></strong><small>BUSINESS ERP</small></div></div>
    <div className="auth-kicker">WELCOME BACK</div><h1>Sign in to your workspace</h1><p>Use your company account to access the ERP securely.</p>
    <form onSubmit={submit}>
      <label htmlFor="erp-email">Email address</label><div className="auth-input"><Mail size={17}/><input id="erp-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com"/></div>
      <label htmlFor="erp-password">Password</label><div className="auth-input"><LockKeyhole size={17}/><input id="erp-password" type={showPassword ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password"/><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div>
      {error && <div className="auth-error" role="alert">{error}</div>}{message && <div className="auth-success" role="status">{message}</div>}
      <button className="auth-submit" disabled={busy}>{busy ? "Please wait…" : "Sign in securely"} <ArrowRight size={17}/></button>
    </form>
    <button className="auth-forgot" type="button" disabled={busy || !email.trim()} onClick={forgot}>Forgot password?</button>
    <div className="auth-footnote"><ShieldCheck size={14}/> Protected by Firebase Authentication</div>
  </section></main>;
}
