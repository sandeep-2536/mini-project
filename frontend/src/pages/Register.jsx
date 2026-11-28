import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name:"", email:"", phone:"", address:"", password:"" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function change(e) { setForm({ ...form, [e.target.name]: e.target.value }); }

  async function submit(e) {
    e.preventDefault(); setError(""); setBusy(true);
    try { await register(form); navigate("/dashboard"); }
    catch (err) { setError(err.response?.data?.message || err.response?.data?.errors?.map(x=>x.message).join(", ") || "Unable to register."); }
    finally { setBusy(false); }
  }

  return (
    <main className="simple-page">
      <form className="auth-card register-card" onSubmit={submit}>
        <p className="eyebrow dark">CIVIC ISSUE ACCOUNT</p>
        <h2>Create citizen account</h2>
        <p className="muted">Public registration creates a Citizen account only.</p>
        {error && <div className="alert">{error}</div>}
        <label>Full name<input name="name" required minLength="2" maxLength="120" value={form.name} onChange={change} /></label>
        <label>Email address<input name="email" type="email" required value={form.email} onChange={change} /></label>
        <label>Phone (optional)<input name="phone" type="tel" value={form.phone} onChange={change} /></label>
        <label>Address (optional)<input name="address" maxLength="500" value={form.address} onChange={change} /></label>
        <label>Password <span className="hint">10+ chars, uppercase, lowercase and number</span><input name="password" type="password" minLength="10" required value={form.password} onChange={change} /></label>
        <button className="primary-btn" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
        <p className="form-foot">Already registered? <Link to="/login">Sign in</Link></p>
      </form>
    </main>
  );
}
