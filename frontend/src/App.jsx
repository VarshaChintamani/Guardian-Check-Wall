import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import "./App.css";
import Login from "./Login";

const API = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000"
).replace(/\/$/, "");

const companies = [
  { id: 1, name: "Apple", sector: "Technology", symbol: "A" },
  { id: 2, name: "Samsung", sector: "Electronics", symbol: "S" },
  { id: 3, name: "Coca-Cola", sector: "Beverages", symbol: "C" },
  { id: 4, name: "Pepsi", sector: "Food & Beverage", symbol: "P" },
];

function App() {
  const [logs, setLogs] = useState([]);
  const [status, setStatus] = useState({
    msg: "System ready. Select a company to request access.",
    type: "success",
  });
  const [loading, setLoading] = useState(false);
  const [activeCompany, setActiveCompany] = useState(null);
  const [logsLoading, setLogsLoading] = useState(true);
  const [apiError, setApiError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
const [currentUser, setCurrentUser] = useState(() => {
  try {
    return JSON.parse(sessionStorage.getItem("guardianwall_user")) || null;
  } catch {
    return null;
  }
});

const handleLogin = (user) => {
  sessionStorage.setItem("guardianwall_user", JSON.stringify(user));
  setCurrentUser(user);
};

const handleLogout = () => {
  sessionStorage.removeItem("guardianwall_user");
  setCurrentUser(null);
};
  const fetchLogs = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/audit-logs`);
      setLogs(Array.isArray(response.data) ? response.data : []);
      setApiError("");
    } catch (error) {
      setApiError(
        error.response?.data?.message ||
          "Unable to load audit logs. Check whether the backend is running."
      );
    } finally {
      setLogsLoading(false);
    }
  }, []);

  const access = async (companyId) => {
    if (loading) return;

    setLoading(true);
    setActiveCompany(companyId);
    setStatus({
      msg: "Sending access request...",
      type: "info",
    });

    try {
      const response = await axios.post(`${API}/access-vault`, {
        userId: 101,
        companyId,
      });

      setStatus({
        msg: response.data?.message || "Access request completed.",
        type: "success",
      });

      await fetchLogs();
    } catch (error) {
      setStatus({
        msg:
          error.response?.data?.message ||
          "Request failed. Check your backend connection.",
        type: "error",
      });

      // Refresh in case the backend records denied attempts.
      await fetchLogs();
    } finally {
      setLoading(false);
      setActiveCompany(null);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const getOutcome = (log) => {
    const value = String(
      log.status ?? log.outcome ?? log.result ?? ""
    ).toLowerCase();

    if (["denied", "rejected", "failed", "blocked"].includes(value)) {
      return "denied";
    }

    if (["granted", "approved", "success", "allowed"].includes(value)) {
      return "granted";
    }

    // The existing API may not return an outcome field.
    return "recorded";
  };

  const stats = useMemo(() => {
    return {
      total: logs.length,
      granted: logs.filter((log) => getOutcome(log) === "granted").length,
      denied: logs.filter((log) => getOutcome(log) === "denied").length,
    };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      const query = search.toLowerCase();

      const matchesSearch = [
        log.user_id,
        log.company,
        log.class_name,
      ].some((value) => String(value ?? "").toLowerCase().includes(query));

      const outcome = getOutcome(log);
      const matchesFilter =
        filter === "all" ||
        (filter === "granted" && outcome === "granted") ||
        (filter === "denied" && outcome === "denied");

      return matchesSearch && matchesFilter;
    });
  }, [logs, search, filter]);

  const formatTime = (value) => {
    if (!value) return "—";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? "Invalid date"
      : date.toLocaleString();
  };
if (!currentUser) {
  return <Login onLogin={handleLogin} />;
}
  return (
    <main className="dashboard">
      <header className="topbar">
        <a className="brand" href="#home">
          <span className="brand-icon">G</span>
          <span>Guardian<span className="brand-accent">Wall</span></span>
        </a>

        <div className="system-indicator">
          <span className="live-dot" />
          <span>Security console</span>
        </div>
<div className="user-actions">
  <span>{currentUser.name}</span>
  <button className="logout-button" onClick={handleLogout}>
    Logout ↗
  </button>
</div>
      </header>

      <section className="hero" id="home">
        <div className="eyebrow">
          <span className="eyebrow-line" />
          ACCESS MANAGEMENT
        </div>

        <h1>Security at a glance.</h1>
        <p className="hero-description">
          Monitor access requests and review your security audit trail
          from one dashboard.
        </p>

        <div className={`status-banner ${status.type}`} role="status">
          <span className="status-icon">
            {status.type === "error"
              ? "!"
              : status.type === "info"
                ? "…"
                : "✓"}
          </span>
          <div>
            <strong>
              {status.type === "error"
                ? "Request issue"
                : status.type === "info"
                  ? "Request in progress"
                  : "System notification"}
            </strong>
            <p>{status.msg}</p>
          </div>
        </div>
      </section>

      <section className="stats-grid" aria-label="Audit summary">
        <article className="stat-card">
          <div className="stat-top">
            <span>Total audit events</span>
            <span className="stat-icon purple">≡</span>
          </div>
          <strong className="stat-value">{stats.total}</strong>
          <span className="stat-note">Events returned by the API</span>
        </article>

        <article className="stat-card">
          <div className="stat-top">
            <span>Granted</span>
            <span className="stat-icon green">✓</span>
          </div>
          <strong className="stat-value">{stats.granted}</strong>
          <span className="stat-note">Explicitly marked successful</span>
        </article>

        <article className="stat-card">
          <div className="stat-top">
            <span>Denied</span>
            <span className="stat-icon red">!</span>
          </div>
          <strong className="stat-value">{stats.denied}</strong>
          <span className="stat-note">Explicitly marked unsuccessful</span>
        </article>
      </section>

      <section className="panel access-panel">
        <div className="section-heading">
          <div>
            <span className="section-kicker">PERMISSIONS</span>
            <h2>Company access</h2>
            <p>Choose a company to submit an access request.</p>
          </div>
          <span className="demo-tag">DEMO CONSOLE</span>
        </div>

        <div className="company-grid">
          {companies.map((company) => (
            <button
              className="company-card"
              key={company.id}
              onClick={() => access(company.id)}
              disabled={loading}
            >
              <span className={`company-symbol company-${company.id}`}>
                {company.symbol}
              </span>
              <span className="company-details">
                <strong>{company.name}</strong>
                <small>{company.sector}</small>
              </span>
              <span className="company-arrow">
                {loading && activeCompany === company.id ? "…" : "↗"}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="panel audit-panel">
        <div className="section-heading audit-heading">
          <div>
            <span className="section-kicker">ACTIVITY MONITOR</span>
            <h2>Security audit logs</h2>
            <p>Review the events returned by your backend.</p>
          </div>

          <button
            className="refresh-button"
            onClick={fetchLogs}
            disabled={logsLoading}
          >
            ↻ &nbsp; Refresh
          </button>
        </div>

        <div className="toolbar">
          <div className="search-box">
            <span>⌕</span>
            <input
              aria-label="Search audit logs"
              placeholder="Search user, company, or sector..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <select
            aria-label="Filter audit outcomes"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="all">All outcomes</option>
            <option value="granted">Granted</option>
            <option value="denied">Denied</option>
          </select>
        </div>

        {apiError && (
          <div className="api-error" role="alert">
            {apiError}
          </div>
        )}

        <div className="table-wrap">
          <table className="audit-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Company</th>
                <th>Sector</th>
                <th>Outcome</th>
                <th>Time</th>
              </tr>
            </thead>

            <tbody>
              {logsLoading ? (
                <tr>
                  <td colSpan="5" className="empty-state">
                    Loading audit events...
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan="5" className="empty-state">
                    <strong>No audit events found</strong>
                    <span>Try another filter or submit an access request.</span>
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log, index) => {
                  const outcome = getOutcome(log);

                  return (
                    <tr key={log.id ?? `${log.accessed_at}-${index}`}>
                      <td>
                        <span className="user-label">
                          User {log.user_id ?? "—"}
                        </span>
                      </td>
                      <td className="company-cell">{log.company ?? "—"}</td>
                      <td>{log.class_name ?? "—"}</td>
                      <td>
                        <span className={`outcome-badge ${outcome}`}>
                          <span className="outcome-dot" />
                          {outcome === "recorded"
                            ? "Recorded"
                            : outcome === "granted"
                              ? "Granted"
                              : "Denied"}
                        </span>
                      </td>
                      <td className="time-cell">
                        {formatTime(log.accessed_at)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <span>
            Showing {filteredLogs.length} of {logs.length} events
          </span>
          <span>Source: local API</span>
        </div>
      </section>

      <footer className="footer">
        <span>GuardianWall · Security access dashboard</span>
        <span>Portfolio demonstration · Not a production security system</span>
      </footer>
    </main>
  );
}

export default App;
