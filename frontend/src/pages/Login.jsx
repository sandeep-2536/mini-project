import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault(); setError(""); setBusy(true);
    try { await login(form); navigate("/dashboard"); }
    catch (err) { setError(err.response?.data?.message || "Unable to sign in."); }
    finally { setBusy(false); }
  }

  return (
    <main className="auth-layout">
      <section className="brand-panel">
        <div className="brand-mark"><ShieldCheck size={28} /></div>
        <p className="eyebrow">CIVIC TRUST, DIGITAL ACCESS</p>
        <h1>Civic Issue<br />Portal.</h1>
        <p className="brand-copy">A secure access point for the Civic Issue platform.</p>
        <div className="brand-foot">Civic Issue · Secure identity layer</div>
      </section>
      <section className="form-panel">
        <form className="auth-card" onSubmit={submit}>
          <p className="eyebrow dark">WELCOME BACK</p>
          <h2>Sign in</h2>
          <p className="muted">Use your registered email and password.</p>
          {error && <div className="alert">{error}</div>}
          <label>Email address<input type="email" autoComplete="email" required value={form.email} onChange={e => setForm({...form, email:e.target.value})} /></label>
          <label>Password<input type="password" autoComplete="current-password" required value={form.password} onChange={e => setForm({...form, password:e.target.value})} /></label>
          <button className="primary-btn" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          <p className="form-foot">New to Civic Issue? <Link to="/register">Create a citizen account</Link></p>
        </form>
      </section>
    </main>
  );
}
