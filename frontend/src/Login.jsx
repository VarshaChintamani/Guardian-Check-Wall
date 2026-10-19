
import React, { useState } from "react";
import "./Login.css";

export default function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = (event) => {
    event.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    // Demo-only credentials. Replace with backend authentication
    // before using this application outside a local portfolio demo.
    if (
      email.trim().toLowerCase() === "admin@guardianwall.demo" &&
      password === "GuardianDemo123!"
    ) {
      onLogin({ name: "Admin", email: email.trim() });
    } else {
      setError("Invalid demo credentials. Please try again.");
    }
  };

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-brand-icon">G</div>

        <p className="login-eyebrow">SECURE ACCESS PORTAL</p>
        <h1>Welcome back</h1>
        <p className="login-subtitle">
          Sign in to access your GuardianWall security dashboard.
        </p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            type="email"
            placeholder="admin@guardianwall.demo"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />

          <label htmlFor="password">Password</label>
          <div className="password-field">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              placeholder="Enter your password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>

          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}

          <button className="login-submit" type="submit">
            Sign in <span>→</span>
          </button>
        </form>

        <div className="login-demo">
          <strong>Local portfolio demo</strong>
          <p>Email: admin@guardianwall.demo</p>
          <p>Password: GuardianDemo123!</p>
        </div>

        <p className="login-footer">
          GuardianWall · Security access dashboard
        </p>
      </section>
    </main>
  );
}
