import { useEffect, useMemo, useState } from "react";
import {
  api,
  clearSession,
  getStoredUser,
  getToken,
  setSession,
} from "./api";
import ImportFlow from "./ImportFlow";
import { loadPrefs, savePrefs } from "./prefs";

const NAV = [
  { id: "home", label: "Tableau de bord", group: "Vue" },
  { id: "catalog", label: "1. Catalogue site", group: "Sources" },
  { id: "purchases", label: "2. Prix d'achat", group: "Sources" },
  { id: "competitors", label: "3. Concurrents", group: "Sources" },
  { id: "compare", label: "4. Comparateur", group: "Analyse" },
  { id: "alerts", label: "Alertes", group: "Analyse" },
  { id: "history", label: "Jobs", group: "Système" },
  { id: "settings", label: "Settings", group: "Système" },
  { id: "users", label: "Utilisateurs", group: "Système", adminOnly: true },
];

const ROLE_LABEL = {
  admin: "Admin",
  editor: "Éditeur",
  viewer: "Lecture seule",
};

const PAGE_IDS = new Set(NAV.map((n) => n.id));

function readPageFromHash() {
  const id = (window.location.hash || "").replace(/^#\/?/, "");
  return PAGE_IDS.has(id) ? id : "home";
}

function writePageHash(id) {
  const next = `#${id}`;
  if (window.location.hash !== next) {
    window.history.replaceState(null, "", next);
  }
}

function LoginScreen({ onSuccess }) {
  const [email, setEmail] = useState("admin@bricodari.tn");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await api.login(email.trim(), password);
      setSession(res.access_token, res.user);
      onSuccess(res.user);
    } catch (err) {
      setError(err.message || "Connexion impossible");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand">
          <span className="brand-mark">B</span>
          <div>
            <strong>Bricodari</strong>
            <small>Price Intelligence</small>
          </div>
        </div>
        <h1>Connexion</h1>
        <p className="muted">Accès réservé à l’équipe veille prix</p>
        {error && <div className="flash err">{error}</div>}
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="username"
          />
        </label>
        <label>
          Mot de passe
          <div className="password-field">
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
            <button
              className="password-toggle"
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              title={showPassword ? "Masquer" : "Afficher"}
            >
              {showPassword ? (
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M12 5c-7 0-10 7-10 7s3 7 10 7 10-7 10-7-3-7-10-7zm0 12a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"
                  />
                  <path
                    fill="currentColor"
                    d="M3.3 2.9 2 4.2l18.8 18.8 1.3-1.3L3.3 2.9z"
                  />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M12 5c-7 0-10 7-10 7s3 7 10 7 10-7 10-7-3-7-10-7zm0 12a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"
                  />
                </svg>
              )}
            </button>
          </div>
        </label>
        <button className="btn btn-primary" type="submit" disabled={loading}>
          {loading ? "Connexion..." : "Se connecter"}
        </button>
      </form>
    </div>
  );
}

function AlertBadge({ level }) {
  const map = {
    cher: { text: "Trop cher", className: "badge badge-danger" },
    moins_cher: { text: "Moins cher", className: "badge badge-ok" },
    ok: { text: "Aligné", className: "badge badge-neutral" },
  };
  const item = map[level] || { text: level || "—", className: "badge" };
  return <span className={item.className}>{item.text}</span>;
}

function formatPrice(v, currencyLabel = "DT") {
  if (v == null || Number.isNaN(Number(v))) return "—";
  const unit = currencyLabel || "DT";
  return `${Number(v).toFixed(3)} ${unit}`;
}

function formatPct(v) {
  if (v == null || Number.isNaN(Number(v))) return "—";
  const n = Number(v);
  return `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;
}

function StatusDot({ status }) {
  const ok = String(status || "").includes("completed");
  return <span className={`dot ${ok ? "dot-ok" : "dot-warn"}`} />;
}

export default function App() {
  const [user, setUser] = useState(() => (getToken() ? getStoredUser() : null));
  const [authReady, setAuthReady] = useState(false);
  const [page, setPageState] = useState(() => readPageFromHash());
  const [dash, setDash] = useState(null);
  const [rows, setRows] = useState([]);
  const [products, setProducts] = useState([]);
  const [erp, setErp] = useState([]);
  const [competitors, setCompetitors] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [users, setUsers] = useState([]);
  const [health, setHealth] = useState(null);
  const [filter, setFilter] = useState("");
  const [alert, setAlert] = useState("");
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [newComp, setNewComp] = useState({ name: "", website_url: "" });
  const [newUser, setNewUser] = useState({
    email: "",
    full_name: "",
    password: "",
    role: "editor",
  });
  const [catalogQ, setCatalogQ] = useState("");
  const [syncStatus, setSyncStatus] = useState(null);
  const [intervalHours, setIntervalHours] = useState(6);
  const [prefs, setPrefs] = useState(() => loadPrefs());
  const [toasts, setToasts] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [gapMin, setGapMin] = useState("");
  const [gapMax, setGapMax] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [history, setHistory] = useState(null);
  const [platform, setPlatform] = useState(null);
  const [siteForm, setSiteForm] = useState({
    woocommerce_url: "",
    woocommerce_consumer_key: "",
    woocommerce_consumer_secret: "",
    woo_sync_enabled: true,
    woo_sync_interval_hours: 6,
    slack_webhook_url: "",
    alert_email_to: "",
  });
  const money = (v) => formatPrice(v, prefs.currencyLabel);

  function setPage(id) {
    if (!PAGE_IDS.has(id)) return;
    const item = NAV.find((n) => n.id === id);
    if (item?.adminOnly && user?.role !== "admin") return;
    setPageState(id);
    writePageHash(id);
    setSelected(null);
    setSelectedIds([]);
  }

  useEffect(() => {
    function onHashChange() {
      const next = readPageFromHash();
      const item = NAV.find((n) => n.id === next);
      if (item?.adminOnly && user?.role !== "admin") {
        setPageState("home");
        writePageHash("home");
        return;
      }
      setPageState(next);
      setSelected(null);
      setSelectedIds([]);
    }
    window.addEventListener("hashchange", onHashChange);
    writePageHash(page);
    return () => window.removeEventListener("hashchange", onHashChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.role]);

  const canWrite = user?.role === "admin" || user?.role === "editor";
  const isAdmin = user?.role === "admin";

  function pushToast(text, tone = "ok") {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }

  function logout() {
    clearSession();
    setUser(null);
    setDash(null);
    setRows([]);
    setMessage("");
    setError("");
  }

  async function refreshAll() {
    if (!getToken()) return;
    setError("");
    try {
      const [d, c, p, e, comps, j, h, s] = await Promise.all([
        api.dashboard(),
        api.comparisons(),
        api.products({ limit: 50, ...(catalogQ ? { q: catalogQ } : {}) }),
        api.erpPrices(),
        api.competitors(),
        api.jobs(),
        api.health(),
        api.syncStatus(),
      ]);
      setDash(d);
      setRows(c);
      setProducts(p);
      setErp(e);
      setCompetitors(comps);
      setJobs(j);
      setHealth(h);
      setSyncStatus(s);
      if (s?.interval_hours) setIntervalHours(s.interval_hours);
      if (isAdmin) {
        try {
          setUsers(await api.listUsers());
        } catch {
          /* ignore */
        }
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    const onLogout = () => logout();
    window.addEventListener("bricodari:logout", onLogout);
    async function boot() {
      if (!getToken()) {
        setAuthReady(true);
        return;
      }
      try {
        const me = await api.me();
        setUser(me);
        setSession(getToken(), me);
      } catch {
        logout();
      } finally {
        setAuthReady(true);
      }
    }
    boot();
    return () => window.removeEventListener("bricodari:logout", onLogout);
  }, []);

  useEffect(() => {
    if (user) refreshAll();
  }, [user]);

  useEffect(() => {
    if (!user || page !== "settings") return;
    let cancelled = false;
    (async () => {
      try {
        const s = await api.platformSettings();
        if (cancelled) return;
        setPlatform(s);
        setSiteForm({
          woocommerce_url: s.woocommerce_url || "",
          woocommerce_consumer_key: "",
          woocommerce_consumer_secret: "",
          woo_sync_enabled: !!s.woo_sync_enabled,
          woo_sync_interval_hours: s.woo_sync_interval_hours || 6,
          slack_webhook_url: s.slack_webhook_url || "",
          alert_email_to: s.alert_email_to || "",
        });
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, page]);

  useEffect(() => {
    if (!syncStatus?.running) return undefined;
    const timer = setInterval(async () => {
      try {
        const s = await api.syncStatus();
        setSyncStatus(s);
        if (!s.running) {
          const txt = `Sync terminée : ${s.last_rows_ok ?? 0}/${s.last_rows_total ?? 0}`;
          setMessage(txt);
          pushToast(
            s.last_status === "failed" || s.last_status === "completed_with_errors"
              ? `Sync en erreur (${s.last_status})`
              : txt,
            s.last_status === "failed" ? "err" : "ok"
          );
          setLoading(false);
          await refreshAll();
        }
      } catch (err) {
        setError(err.message);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [syncStatus?.running]);

  useEffect(() => {
    if (page !== "history") return undefined;
    const timer = setInterval(async () => {
      try {
        const list = await api.jobs({ limit: 50 });
        setJobs(list);
        if (list.some((j) => j.status === "running") || syncStatus?.running) {
          setSyncStatus(await api.syncStatus());
        }
      } catch {
        /* ignore poll errors */
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [page]);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        setProducts(
          await api.products({ limit: 50, ...(catalogQ ? { q: catalogQ } : {}) })
        );
      } catch (err) {
        setError(err.message);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [catalogQ]);

  const categories = useMemo(() => {
    const set = new Set();
    rows.forEach((r) => {
      if (r.category) set.add(r.category);
    });
    return [...set].sort();
  }, [rows]);

  const brands = useMemo(() => {
    const set = new Set();
    rows.forEach((r) => {
      if (r.brand) set.add(r.brand);
    });
    return [...set].sort();
  }, [rows]);

  const filteredCompare = useMemo(() => {
    return rows.filter((r) => {
      if (alert && r.alert_level !== alert) return false;
      if (categoryFilter && r.category !== categoryFilter) return false;
      if (brandFilter && r.brand !== brandFilter) return false;
      if (gapMin !== "" && Number(r.gap_vs_min_pct) < Number(gapMin)) return false;
      if (gapMax !== "" && Number(r.gap_vs_min_pct) > Number(gapMax)) return false;
      if (!filter) return true;
      const q = filter.toLowerCase();
      return (
        (r.name || "").toLowerCase().includes(q) ||
        (r.sku || "").toLowerCase().includes(q) ||
        (r.category || "").toLowerCase().includes(q) ||
        (r.brand || "").toLowerCase().includes(q)
      );
    });
  }, [
    rows,
    filter,
    alert,
    categoryFilter,
    brandFilter,
    gapMin,
    gapMax,
  ]);

  const alertRows = useMemo(
    () =>
      rows.filter((r) => {
        const gap = Number(r.gap_vs_min_pct);
        if (Number.isNaN(gap)) return false;
        return gap > Number(prefs.alertCherPct) || gap < -Number(prefs.alertMoinsCherPct);
      }),
    [rows, prefs]
  );

  const displayRows = useMemo(() => {
    const base = page === "alerts" ? alertRows : filteredCompare;
    if (page !== "alerts") return base;
    return base.filter((r) => {
      if (alert && r.alert_level !== alert) return false;
      if (categoryFilter && r.category !== categoryFilter) return false;
      if (brandFilter && r.brand !== brandFilter) return false;
      if (gapMin !== "" && Number(r.gap_vs_min_pct) < Number(gapMin)) return false;
      if (gapMax !== "" && Number(r.gap_vs_min_pct) > Number(gapMax)) return false;
      if (!filter) return true;
      const q = filter.toLowerCase();
      return (
        (r.name || "").toLowerCase().includes(q) ||
        (r.sku || "").toLowerCase().includes(q) ||
        (r.category || "").toLowerCase().includes(q) ||
        (r.brand || "").toLowerCase().includes(q)
      );
    });
  }, [
    page,
    alertRows,
    filteredCompare,
    alert,
    categoryFilter,
    brandFilter,
    gapMin,
    gapMax,
    filter,
  ]);

  const workflow = [
    {
      step: 1,
      title: "Catalogue site",
      desc: "Sync auto depuis bricodari.tn",
      value: dash?.products ?? 0,
      unit: "produits",
      page: "catalog",
      ready: (dash?.products ?? 0) > 0,
    },
    {
      step: 2,
      title: "Prix d'achat",
      desc: "Upload Excel dans la plateforme",
      value: dash?.erp_price_records ?? 0,
      unit: "lignes",
      page: "purchases",
      ready: (dash?.erp_price_records ?? 0) > 0,
    },
    {
      step: 3,
      title: "Concurrents",
      desc: "Upload Excel prix marché",
      value: dash?.competitors ?? 0,
      unit: "sites",
      page: "competitors",
      ready: (dash?.competitors ?? 0) > 0,
    },
    {
      step: 4,
      title: "Comparaison",
      desc: "Écarts, marges, alertes",
      value: dash?.products_compared ?? 0,
      unit: "comparés",
      page: "compare",
      ready: (dash?.products_compared ?? 0) > 0,
    },
  ];

  async function runRebuild() {
    setLoading(true);
    setMessage("");
    try {
      const res = await api.rebuildComparisons();
      setMessage(`Étape 4 OK — ${res.products_compared} produits comparés`);
      await refreshAll();
      setPage("compare");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function runSyncWoo() {
    setLoading(true);
    setMessage("Synchronisation lancée en arrière-plan...");
    setError("");
    try {
      const res = await api.syncWoo();
      setMessage(res.message || "Sync démarrée");
      const s = await api.syncStatus();
      setSyncStatus(s);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }

  async function saveSchedule(enabled) {
    setLoading(true);
    setError("");
    try {
      const s = await api.updateSyncSchedule({
        enabled,
        interval_hours: Number(intervalHours) || 6,
      });
      setSyncStatus(s);
      setMessage(
        enabled
          ? `Sync auto activée toutes les ${s.interval_hours} h`
          : "Sync auto désactivée"
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function formatDate(iso) {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString("fr-FR");
    } catch {
      return iso;
    }
  }

  async function afterImport(report, label) {
    pushToast(
      `${label}: ${report.rows_ok} OK, ${report.rows_error} erreurs, ${report.rows_duplicate} doublons`
    );
    if (canWrite) {
      try {
        await api.rebuildComparisons();
      } catch {
        /* ignore */
      }
    }
    await refreshAll();
  }

  useEffect(() => {
    window.__bricodariDownloadReport = (kind, jobId) => {
      api.downloadReport(kind, jobId).catch((err) => setError(err.message));
    };
    return () => {
      delete window.__bricodariDownloadReport;
    };
  }, []);

  useEffect(() => {
    if (!selected?.product_id) {
      setHistory(null);
      return;
    }
    let cancelled = false;
    api
      .productHistory(selected.product_id)
      .then((data) => {
        if (!cancelled) setHistory(data);
      })
      .catch(() => {
        if (!cancelled) setHistory(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selected?.product_id]);

  useEffect(() => {
    if (!syncStatus?.running) return undefined;
    const wasRunning = true;
    return () => {
      if (wasRunning && syncStatus && !syncStatus.running) {
        /* handled below */
      }
    };
  }, [syncStatus?.running]);

  useEffect(() => {
    if (!syncStatus) return;
    if (syncStatus.running) return;
    if (syncStatus.last_status === "completed") {
      // toast only when message was set from sync end in existing poller
    }
  }, [syncStatus?.last_status]);

  async function addCompetitor(e) {
    e.preventDefault();
    setLoading(true);
    try {
      await api.createCompetitor({
        name: newComp.name,
        website_url: newComp.website_url,
        currency: "TND",
        country: "TN",
      });
      setNewComp({ name: "", website_url: "" });
      setMessage("Concurrent ajouté");
      await refreshAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function removeCompetitor(id) {
    setLoading(true);
    try {
      await api.deleteCompetitor(id);
      await refreshAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const visibleNav = NAV.filter((n) => !n.adminOnly || isAdmin);
  const groups = [...new Set(visibleNav.map((n) => n.group))];

  async function createUserSubmit(e) {
    e.preventDefault();
    if (!isAdmin) return;
    setLoading(true);
    setError("");
    try {
      await api.createUser(newUser);
      setNewUser({ email: "", full_name: "", password: "", role: "editor" });
      setUsers(await api.listUsers());
      setMessage("Utilisateur créé");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  if (!authReady) {
    return <div className="login-page"><p className="muted">Chargement...</p></div>;
  }

  if (!user) {
    return <LoginScreen onSuccess={setUser} />;
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">B</span>
          <div>
            <strong>Bricodari</strong>
            <small>Veille prix</small>
          </div>
        </div>

        <nav className="side-nav">
          {groups.map((group) => (
            <div key={group} className="nav-group">
              <p className="nav-group-title">{group}</p>
              <div className="nav-list">
                {visibleNav.filter((n) => n.group === group).map((item) => (
                  <button
                    key={item.id}
                    className={page === item.id ? "nav-item active" : "nav-item"}
                    onClick={() => setPage(item.id)}
                  >
                    <span>{item.label.replace(/^\d+\.\s*/, "")}</span>
                    {item.id === "alerts" && alertRows.length > 0 && (
                      <em className="nav-count">{alertRows.length}</em>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          {canWrite && (
            <button className="btn btn-primary side-cta" onClick={runRebuild} disabled={loading}>
              {loading ? "Traitement..." : "Lancer comparaison"}
            </button>
          )}
          <button
            className="btn btn-ghost side-cta"
            type="button"
            onClick={() => api.exportCsv().catch((err) => setError(err.message))}
          >
            Export CSV
          </button>
          <div className="user-box">
            <div className="user-meta">
              <strong>{user.full_name || user.email}</strong>
              <small>{ROLE_LABEL[user.role] || user.role}</small>
            </div>
            <button className="logout-link" type="button" onClick={logout}>
              Quitter
            </button>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <p className="eyebrow">Bricodari · Veille concurrentielle</p>
            <h1>
              {(visibleNav.find((n) => n.id === page)?.label || "").replace(
                /^\d+\.\s*/,
                ""
              )}
            </h1>
          </div>
          <div className="top-actions">
            <span className={`pill ${health?.woocommerce_configured ? "pill-ok" : ""}`}>
              {health?.woocommerce_configured ? "Site connecté" : "Site non configuré"}
            </span>
          </div>
        </header>

        {message && <div className="flash ok">{message}</div>}
        {error && <div className="flash err">{error}</div>}

        <div className="toast-stack">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.tone}`}>
              {t.text}
            </div>
          ))}
        </div>

        {page === "home" && (
          <>
            {workflow.some((w) => !w.ready) && (
              <section className="panel checklist-panel">
                <div className="panel-head">
                  <h2>Pour démarrer</h2>
                  <p className="muted">Il reste des étapes. Clique pour y aller.</p>
                </div>
                <div className="checklist">
                  {workflow.map((w) => (
                    <button
                      key={w.step}
                      type="button"
                      className={`check-item ${w.ready ? "done" : ""}`}
                      onClick={() => setPage(w.page)}
                    >
                      <span className="check-box">{w.ready ? "✓" : w.step}</span>
                      <span>
                        <strong>{w.title}</strong>
                        <small>
                          {w.ready ? "Fait" : "À faire"} · {w.value} {w.unit}
                        </small>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="dash-hero">
              <div>
                <p className="dash-kicker">Vue du jour</p>
                <h2>
                  {alertRows.length > 0
                    ? `${alertRows.length} produit${alertRows.length > 1 ? "s" : ""} à revoir`
                    : "Rien d'urgent aujourd'hui"}
                </h2>
                <p>
                  Catalogue {dash?.products ?? 0} · {dash?.products_with_sku ?? 0} avec SKU ·{" "}
                  {dash?.competitors ?? 0} concurrents
                </p>
              </div>
              <div className="dash-hero-actions">
                <button className="btn btn-primary" type="button" onClick={() => setPage("alerts")}>
                  Voir les alertes
                </button>
                {canWrite && (
                  <button
                    className="btn btn-ghost light"
                    type="button"
                    onClick={runRebuild}
                    disabled={loading}
                  >
                    Relancer
                  </button>
                )}
              </div>
            </section>

            <section className="kpi-grid">
              <article className="kpi kpi-catalog">
                <span>Produits site</span>
                <strong>{dash?.products ?? "—"}</strong>
                <div className="kpi-meter">
                  <i
                    style={{
                      width: `${Math.min(
                        100,
                        ((dash?.products_with_sku ?? 0) / Math.max(dash?.products || 1, 1)) * 100
                      )}%`,
                    }}
                  />
                </div>
                <small>{dash?.products_with_sku ?? 0} avec SKU</small>
              </article>
              <article className="kpi">
                <span>Prix d'achat</span>
                <strong>{dash?.erp_price_records ?? "—"}</strong>
                <small>lignes importées</small>
              </article>
              <article className={`kpi ${alertRows.length ? "kpi-alert" : "kpi-ok"}`}>
                <span>Alertes</span>
                <strong>{alertRows.length}</strong>
                <small>
                  seuils {prefs.alertCherPct}% / -{prefs.alertMoinsCherPct}%
                </small>
              </article>
              <article className="kpi">
                <span>Écart moyen</span>
                <strong>{formatPct(dash?.avg_gap_pct)}</strong>
                <div className="kpi-bar-wrap">
                  <div
                    className="kpi-bar"
                    style={{
                      width: `${Math.min(100, Math.abs(Number(dash?.avg_gap_pct) || 0) * 3)}%`,
                    }}
                  />
                </div>
              </article>
              {prefs.showMargin && (
                <article className="kpi">
                  <span>Marge moyenne</span>
                  <strong>
                    {dash?.avg_margin_pct == null ? "—" : `${dash.avg_margin_pct}%`}
                  </strong>
                  <div className="kpi-ring" style={{ "--p": `${Math.min(100, Number(dash?.avg_margin_pct) || 0)}%` }}>
                    <em />
                  </div>
                </article>
              )}
              <article className="kpi">
                <span>Concurrents</span>
                <strong>{dash?.competitors ?? "—"}</strong>
                <small>sites suivis</small>
              </article>
            </section>

            <section className="dash-split">
              <div className="panel watch-panel">
                <div className="panel-head">
                  <h2>À regarder</h2>
                  <button className="link" onClick={() => setPage("alerts")}>
                    Voir tout
                  </button>
                </div>
                <div className="watch-list">
                  {alertRows.slice(0, 5).map((r) => (
                    <button
                      key={r.product_id}
                      className="watch-item"
                      type="button"
                      onClick={() => {
                        setSelected(r);
                        setPage("compare");
                      }}
                    >
                      <div className="watch-main">
                        <strong>{r.name}</strong>
                        <small>
                          {r.sku || "sans SKU"}
                          {r.brand ? ` · ${r.brand}` : ""}
                        </small>
                      </div>
                      <div className="watch-meta">
                        <em className={Number(r.gap_vs_min_pct) > 0 ? "up" : "down"}>
                          {formatPct(r.gap_vs_min_pct)}
                        </em>
                        <AlertBadge level={r.alert_level} />
                      </div>
                    </button>
                  ))}
                  {alertRows.length === 0 && (
                    <p className="empty-inline">Aucune alerte pour le moment.</p>
                  )}
                </div>
              </div>

              <div className="panel shortcuts-panel">
                <div className="panel-head">
                  <h2>Accès rapide</h2>
                </div>
                <div className="shortcut-grid">
                  {workflow.map((w) => (
                    <button
                      key={w.step}
                      type="button"
                      className="shortcut"
                      onClick={() => setPage(w.page)}
                    >
                      <span>{w.step}</span>
                      <strong>{w.title}</strong>
                      <small>
                        {w.value} {w.unit}
                      </small>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}

        {page === "catalog" && (
          <section className="catalog-page">
            <div className="catalog-hero">
              <div>
                <p className="dash-kicker">WooCommerce</p>
                <h2>bricodari.tn</h2>
                <p>Le catalogue suit le site. Tu peux sync maintenant ou laisser le planning.</p>
              </div>
              <div className="catalog-hero-actions">
                <button
                  className="btn btn-primary"
                  onClick={runSyncWoo}
                  disabled={loading || syncStatus?.running || !canWrite}
                >
                  {syncStatus?.running ? "Sync en cours..." : "Synchroniser"}
                </button>
                <span className={`pill ${health?.woocommerce_configured ? "pill-ok" : ""}`}>
                  {health?.woocommerce_configured ? "Connecté" : "Non configuré"}
                </span>
              </div>
            </div>

            <div className="catalog-stats">
              <article className="catalog-stat">
                <span>Produits</span>
                <strong>{dash?.products ?? products.length}</strong>
              </article>
              <article className="catalog-stat">
                <span>Avec SKU</span>
                <strong>{dash?.products_with_sku ?? 0}</strong>
              </article>
              <article className="catalog-stat">
                <span>Dernière sync</span>
                <strong className="stat-sm">
                  {syncStatus?.running
                    ? "En cours"
                    : formatDate(syncStatus?.last_finished_at)}
                </strong>
              </article>
              <article className="catalog-stat">
                <span>Résultat</span>
                <strong className="stat-sm">
                  {syncStatus?.last_rows_ok != null
                    ? `${syncStatus.last_rows_ok}/${syncStatus.last_rows_total ?? "—"}`
                    : "—"}
                </strong>
              </article>
            </div>

            <div className={`sync-card ${syncStatus?.enabled ? "is-on" : "is-off"}`}>
              <div className="sync-card-left">
                <div className="sync-toggle-row">
                  <button
                    type="button"
                    className={`sync-switch ${syncStatus?.enabled ? "on" : ""}`}
                    disabled={!canWrite || loading}
                    onClick={() => saveSchedule(!syncStatus?.enabled)}
                    aria-pressed={!!syncStatus?.enabled}
                  >
                    <i />
                  </button>
                  <div>
                    <strong>Sync auto</strong>
                    <small>{syncStatus?.enabled ? "Active" : "Arrêtée"}</small>
                  </div>
                </div>
                <p className="sync-next">
                  {syncStatus?.enabled
                    ? `Prochaine : ${formatDate(syncStatus?.next_run_at)}`
                    : "Pas de planning actif"}
                </p>
              </div>

              <div className="sync-card-right">
                <label className="sync-hours">
                  Toutes les
                  <span>
                    <input
                      type="number"
                      min={1}
                      max={168}
                      value={intervalHours}
                      onChange={(e) => setIntervalHours(e.target.value)}
                      disabled={!canWrite}
                    />
                    <em>h</em>
                  </span>
                </label>
                <button
                  className="btn btn-primary"
                  onClick={() => saveSchedule(true)}
                  disabled={loading || !canWrite}
                >
                  Enregistrer
                </button>
              </div>

              {syncStatus?.running && (
                <div className="sync-progress">
                  <span />
                  Sync en cours…
                </div>
              )}
            </div>

            <div className="catalog-table-panel panel">
              <div className="panel-head">
                <h2>Produits</h2>
                <div className="catalog-search">
                  <input
                    placeholder="SKU, nom…"
                    value={catalogQ}
                    onChange={(e) => setCatalogQ(e.target.value)}
                  />
                </div>
              </div>
              <div className="table-wrap flat">
                <table className="catalog-table">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Produit</th>
                      <th>Catégorie</th>
                      <th>Prix</th>
                      <th>Statut</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <code className={p.sku ? "sku-ok" : "sku-empty"}>
                            {p.sku || "vide"}
                          </code>
                        </td>
                        <td>
                          <div className="product-cell">
                            <strong>{p.name}</strong>
                            {p.brand && <small>{p.brand}</small>}
                          </div>
                        </td>
                        <td>
                          <span className="cat-chip">{p.category || "—"}</span>
                        </td>
                        <td className="price-cell">{money(p.display_price)}</td>
                        <td>
                          <span
                            className={`status-pill ${
                              p.status === "publish" ? "is-live" : "is-other"
                            }`}
                          >
                            {p.status || "—"}
                          </span>
                        </td>
                        <td>
                          {p.permalink && (
                            <a
                              className="row-link"
                              href={p.permalink}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Voir
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                    {products.length === 0 && (
                      <tr>
                        <td colSpan={6}>
                          <p className="empty-inline">Aucun produit. Lance une sync.</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {page === "purchases" && (
          <section className="purchases-page">
            <div className="purchase-top">
              <div className="purchase-intro">
                <p className="dash-kicker">Achats</p>
                <h2>Prix d'achat</h2>
                <p className="muted">
                  Importe ton fichier ERP. Les anciennes lignes restent en historique.
                </p>
              </div>
              <div className="purchase-stats">
                <div>
                  <span>Lignes</span>
                  <strong>{dash?.erp_price_records ?? erp.length}</strong>
                </div>
                <div>
                  <span>SKU</span>
                  <strong>{new Set(erp.map((r) => r.sku).filter(Boolean)).size}</strong>
                </div>
                <div>
                  <span>Fournisseurs</span>
                  <strong>
                    {new Set(erp.map((r) => r.supplier_name).filter(Boolean)).size}
                  </strong>
                </div>
              </div>
            </div>

            <ImportFlow
              kind="erp"
              canWrite={canWrite}
              onPreview={(f) => api.previewErp(f)}
              onConfirm={async (f, mapping) => {
                const report = await api.uploadErp(f, mapping);
                await afterImport(report, "Import achat");
                return report;
              }}
            />

            <div className="catalog-table-panel panel">
              <div className="panel-head">
                <div>
                  <h2>Historique</h2>
                  <p className="muted" style={{ margin: "4px 0 0" }}>
                    {erp[0]?.source_file
                      ? `Dernier fichier : ${erp[0].source_file}`
                      : "Aucun import pour l’instant"}
                  </p>
                </div>
              </div>
              <div className="table-wrap flat">
                <table className="catalog-table">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Désignation</th>
                      <th>Fournisseur</th>
                      <th>Prix achat</th>
                      <th>Fichier</th>
                    </tr>
                  </thead>
                  <tbody>
                    {erp.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <code className={r.sku ? "sku-ok" : "sku-empty"}>
                            {r.sku || "vide"}
                          </code>
                        </td>
                        <td>
                          <div className="product-cell">
                            <strong>{r.designation || "—"}</strong>
                            {r.brand && <small>{r.brand}</small>}
                          </div>
                        </td>
                        <td>
                          {r.supplier_name ? (
                            <span className="cat-chip">{r.supplier_name}</span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="price-cell">{money(r.purchase_price)}</td>
                        <td>
                          <small className="file-tag">{r.source_file || "—"}</small>
                        </td>
                      </tr>
                    ))}
                    {erp.length === 0 && (
                      <tr>
                        <td colSpan={5}>
                          <div className="empty-state">
                            <strong>Rien ici pour le moment</strong>
                            <p>Dépose un Excel au-dessus pour remplir l’historique.</p>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {page === "competitors" && (
          <section className="competitors-page">
            <header className="comp-hero">
              <div>
                <p className="dash-kicker">Marché</p>
                <h2>Prix concurrents</h2>
                <p>
                  Importe ton fichier Excel pour alimenter le comparateur.
                </p>
              </div>
              <div className="comp-hero-meta">
                <span className="comp-count">{competitors.length}</span>
                <small>concurrents</small>
              </div>
            </header>

            <div className="comp-import-stage panel">
              <div className="comp-import-head">
                <div>
                  <h2>Importer un fichier</h2>
                  <p className="muted">Excel (.xlsx) ou CSV · colonnes réglables ensuite</p>
                </div>
                <div className="comp-format-hints">
                  <span>SKU</span>
                  <span>Concurrent</span>
                  <span>Prix</span>
                  <span>URL</span>
                </div>
              </div>
              <ImportFlow
                kind="competitors"
                canWrite={canWrite}
                onPreview={(f) => api.previewCompetitors(f)}
                onConfirm={async (f, mapping) => {
                  const report = await api.uploadCompetitors(f, mapping);
                  await afterImport(report, "Import concurrents");
                  return report;
                }}
              />
            </div>

            <section className="panel comp-ref">
              <div className="panel-head">
                <div>
                  <h2>Référentiel</h2>
                  <p className="muted" style={{ margin: "4px 0 0" }}>
                    Noms reconnus à l’import
                  </p>
                </div>
              </div>

              {canWrite && (
                <form className="comp-add" onSubmit={addCompetitor}>
                  <input
                    required
                    value={newComp.name}
                    onChange={(e) => setNewComp({ ...newComp, name: e.target.value })}
                    placeholder="Nom"
                  />
                  <input
                    required
                    value={newComp.website_url}
                    onChange={(e) =>
                      setNewComp({ ...newComp, website_url: e.target.value })
                    }
                    placeholder="https://…"
                  />
                  <button className="btn btn-ghost" type="submit" disabled={loading}>
                    Ajouter
                  </button>
                </form>
              )}

              {competitors.length === 0 ? (
                <div className="empty-state">
                  <strong>Aucun concurrent</strong>
                  <p>Ajoute un nom ou importe un fichier ci-dessus.</p>
                </div>
              ) : (
                <div className="comp-grid">
                  {competitors.map((c) => (
                    <article key={c.id} className="comp-card">
                      <div className="comp-avatar" aria-hidden>
                        {(c.name || "?").slice(0, 1).toUpperCase()}
                      </div>
                      <div className="comp-card-body">
                        <strong>{c.name}</strong>
                        <a
                          href={c.website_url}
                          target="_blank"
                          rel="noreferrer"
                          className="comp-url"
                        >
                          {c.website_url?.replace(/^https?:\/\//, "")}
                        </a>
                      </div>
                      {canWrite && (
                        <button
                          className="link danger"
                          type="button"
                          onClick={() => removeCompetitor(c.id)}
                        >
                          Retirer
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </section>
        )}

        {(page === "compare" || page === "alerts") && (
          <section className="compare-page">
            {page === "alerts" ? (
              <header className="alerts-hero">
                <div className="alerts-hero-main">
                  <p className="dash-kicker">À surveiller</p>
                  <h2>Alertes prix</h2>
                  <p>
                    {alertRows.length === 0
                      ? "Aucune alerte pour le moment."
                      : `${alertRows.length} produit${alertRows.length > 1 ? "s" : ""} hors seuil.`}
                  </p>
                </div>
                <div className="alerts-kpis">
                  <button
                    type="button"
                    className={`alerts-kpi ${!alert ? "is-active" : ""}`}
                    onClick={() => setAlert("")}
                  >
                    <span>Total</span>
                    <strong>{alertRows.length}</strong>
                  </button>
                  <button
                    type="button"
                    className={`alerts-kpi is-danger ${alert === "cher" ? "is-active" : ""}`}
                    onClick={() => setAlert("cher")}
                  >
                    <span>Trop cher</span>
                    <strong>
                      {alertRows.filter((r) => r.alert_level === "cher").length}
                    </strong>
                  </button>
                  <button
                    type="button"
                    className={`alerts-kpi is-ok ${alert === "moins_cher" ? "is-active" : ""}`}
                    onClick={() => setAlert("moins_cher")}
                  >
                    <span>Moins cher</span>
                    <strong>
                      {
                        alertRows.filter((r) => r.alert_level === "moins_cher")
                          .length
                      }
                    </strong>
                  </button>
                </div>
              </header>
            ) : (
              <header className="compare-hero">
                <div>
                  <p className="dash-kicker">Analyse</p>
                  <h2>Comparateur</h2>
                  <p>Vente vs marché, écarts et recommandations.</p>
                </div>
                <div className="compare-hero-stats">
                  <button
                    type="button"
                    className={`compare-stat ${!alert ? "is-active" : ""}`}
                    onClick={() => setAlert("")}
                  >
                    <span>Tous</span>
                    <strong>{rows.length}</strong>
                  </button>
                  <button
                    type="button"
                    className={`compare-stat is-danger ${alert === "cher" ? "is-active" : ""}`}
                    onClick={() => setAlert("cher")}
                  >
                    <span>Trop cher</span>
                    <strong>
                      {rows.filter((r) => r.alert_level === "cher").length}
                    </strong>
                  </button>
                  <button
                    type="button"
                    className={`compare-stat is-ok ${alert === "moins_cher" ? "is-active" : ""}`}
                    onClick={() => setAlert("moins_cher")}
                  >
                    <span>Moins cher</span>
                    <strong>
                      {rows.filter((r) => r.alert_level === "moins_cher").length}
                    </strong>
                  </button>
                </div>
              </header>
            )}

            <div className={selected ? "compare-layout has-detail" : ""}>
              <div className="compare-main">
                <div className="panel compare-filters">
                  <div className="cf-top">
                    <input
                      className="compare-search"
                      placeholder="Rechercher SKU, produit, marque…"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    />
                    <div className="cf-actions">
                      <button
                        className="btn btn-ghost"
                        type="button"
                        onClick={() => {
                          setFilter("");
                          setAlert("");
                          setCategoryFilter("");
                          setBrandFilter("");
                          setGapMin("");
                          setGapMax("");
                        }}
                      >
                        Réinitialiser
                      </button>
                      <button
                        className="btn btn-ghost"
                        type="button"
                        onClick={() =>
                          api
                            .exportCsv(displayRows)
                            .catch((err) => setError(err.message))
                        }
                      >
                        Export
                      </button>
                    </div>
                  </div>

                  <div className="cf-grid">
                    <label className="cf-field">
                      <span>Alerte</span>
                      <select
                        value={alert}
                        onChange={(e) => setAlert(e.target.value)}
                      >
                        <option value="">Toutes</option>
                        <option value="cher">Trop cher</option>
                        <option value="moins_cher">Moins cher</option>
                        <option value="ok">Aligné</option>
                      </select>
                    </label>
                    <label className="cf-field">
                      <span>Catégorie</span>
                      <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                      >
                        <option value="">Toutes</option>
                        {categories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="cf-field">
                      <span>Marque</span>
                      <select
                        value={brandFilter}
                        onChange={(e) => setBrandFilter(e.target.value)}
                      >
                        <option value="">Toutes</option>
                        {brands.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="cf-field">
                      <span>Écart min %</span>
                      <input
                        type="number"
                        value={gapMin}
                        onChange={(e) => setGapMin(e.target.value)}
                        placeholder="ex. -10"
                      />
                    </label>
                    <label className="cf-field">
                      <span>Écart max %</span>
                      <input
                        type="number"
                        value={gapMax}
                        onChange={(e) => setGapMax(e.target.value)}
                        placeholder="ex. 20"
                      />
                    </label>
                  </div>
                </div>

                {selectedIds.length > 0 && (
                  <div className="bulk-bar">
                    <strong>{selectedIds.length} sélectionnés</strong>
                    <button
                      className="btn btn-ghost"
                      type="button"
                      onClick={() => {
                        const picked = filteredCompare.filter((r) =>
                          selectedIds.includes(r.product_id)
                        );
                        api.exportCsv(picked).catch((err) => setError(err.message));
                      }}
                    >
                      Exporter
                    </button>
                    <button
                      className="btn btn-ghost"
                      type="button"
                      onClick={() => setSelectedIds([])}
                    >
                      Désélectionner
                    </button>
                  </div>
                )}

                <div className="panel catalog-table-panel compare-table-panel">
                  <div className="table-wrap flat">
                    <table className="catalog-table compare-table">
                      <thead>
                        <tr>
                          <th className="col-check">
                            <input
                              type="checkbox"
                              checked={
                                displayRows.length > 0 &&
                                displayRows.every((r) =>
                                  selectedIds.includes(r.product_id)
                                )
                              }
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedIds(
                                    displayRows.map((r) => r.product_id)
                                  );
                                } else setSelectedIds([]);
                              }}
                            />
                          </th>
                          <th>SKU</th>
                          <th>Produit</th>
                          <th>Achat</th>
                          <th>Vente</th>
                          <th>Min marché</th>
                          <th>Écart</th>
                          {prefs.showMargin && <th>Marge</th>}
                          <th>Alerte</th>
                        </tr>
                      </thead>
                      <tbody>
                        {displayRows.map((r) => {
                          const gap = Number(r.gap_vs_min_pct);
                          const gapClass =
                            gap > Number(prefs.alertCherPct)
                              ? "gap-chip gap-up"
                              : gap < -Number(prefs.alertMoinsCherPct)
                                ? "gap-chip gap-down"
                                : "gap-chip gap-flat";
                          return (
                            <tr
                              key={r.product_id}
                              className={
                                selected?.product_id === r.product_id
                                  ? "selected"
                                  : ""
                              }
                              onClick={() => setSelected(r)}
                            >
                              <td
                                className="col-check"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="checkbox"
                                  checked={selectedIds.includes(r.product_id)}
                                  onChange={(e) => {
                                    setSelectedIds((prev) =>
                                      e.target.checked
                                        ? [...prev, r.product_id]
                                        : prev.filter((id) => id !== r.product_id)
                                    );
                                  }}
                                />
                              </td>
                              <td>
                                <code className={r.sku ? "sku-ok" : "sku-empty"}>
                                  {r.sku || "—"}
                                </code>
                              </td>
                              <td>
                                <div className="product-cell">
                                  <strong>{r.name}</strong>
                                  {prefs.showCategory && (
                                    <small>{r.category}</small>
                                  )}
                                </div>
                              </td>
                              <td className="price-cell">
                                {money(r.purchase_price)}
                              </td>
                              <td className="price-cell">{money(r.sell_price)}</td>
                              <td>
                                <div className="market-cell">
                                  <strong>{money(r.competitor_min_price)}</strong>
                                  <small>{r.competitor_min_name || "—"}</small>
                                </div>
                              </td>
                              <td>
                                <span className={gapClass}>
                                  {formatPct(r.gap_vs_min_pct)}
                                </span>
                              </td>
                              {prefs.showMargin && (
                                <td>
                                  {r.estimated_margin_pct == null
                                    ? "—"
                                    : `${r.estimated_margin_pct}%`}
                                </td>
                              )}
                              <td>
                                <AlertBadge level={r.alert_level} />
                              </td>
                            </tr>
                          );
                        })}
                        {displayRows.length === 0 && (
                          <tr>
                            <td colSpan={prefs.showMargin ? 9 : 8}>
                              <div className="empty-state">
                                <strong>Aucun résultat</strong>
                                <p>Ajuste les filtres ou importe des prix.</p>
                              </div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

            </div>

            {selected && (
              <aside className="detail panel" aria-label="Fiche produit">
                <div className="detail-head">
                  <h2>Fiche produit</h2>
                  <button className="link" type="button" onClick={() => setSelected(null)}>
                    Fermer
                  </button>
                </div>
                <div className="detail-body">
                  <p className="detail-title">{selected.name}</p>
                  <div className="detail-meta">
                    <code className={selected.sku ? "sku-ok" : "sku-empty"}>
                      {selected.sku || "sans SKU"}
                    </code>
                    {selected.brand && (
                      <span className="cat-chip">{selected.brand}</span>
                    )}
                    <AlertBadge level={selected.alert_level} />
                  </div>
                  <div className="detail-grid">
                    <div>
                      <span>Prix d'achat</span>
                      <strong>{money(selected.purchase_price)}</strong>
                    </div>
                    <div>
                      <span>Prix vente</span>
                      <strong>{money(selected.sell_price)}</strong>
                    </div>
                    <div>
                      <span>Concurrent min</span>
                      <strong>{money(selected.competitor_min_price)}</strong>
                      <small>{selected.competitor_min_name}</small>
                    </div>
                    <div>
                      <span>Concurrent max</span>
                      <strong>{money(selected.competitor_max_price)}</strong>
                      <small>{selected.competitor_max_name}</small>
                    </div>
                    <div>
                      <span>Écart</span>
                      <strong
                        className={
                          Number(selected.gap_vs_min_pct) >
                          Number(prefs.alertCherPct)
                            ? "text-danger"
                            : ""
                        }
                      >
                        {formatPct(selected.gap_vs_min_pct)}
                      </strong>
                    </div>
                    {prefs.showMargin && (
                      <div>
                        <span>Marge</span>
                        <strong>
                          {selected.estimated_margin_pct == null
                            ? "—"
                            : `${selected.estimated_margin_pct}%`}
                        </strong>
                      </div>
                    )}
                  </div>
                  {selected.recommendation && (
                    <p className="reco">{selected.recommendation}</p>
                  )}
                  {selected.permalink && (
                    <div className="detail-actions">
                      <a
                        className="btn btn-primary"
                        href={selected.permalink}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Voir sur le site
                      </a>
                    </div>
                  )}
                  <div className="timeline">
                    <h3>Historique</h3>
                    {(history?.timeline || []).length === 0 && (
                      <p className="empty-inline">Pas encore d'historique.</p>
                    )}
                    {(history?.timeline || []).map((ev, i) => (
                      <div key={i} className="timeline-item">
                        <strong>{ev.label}</strong>
                        <small>
                          {ev.at ? new Date(ev.at).toLocaleString("fr-FR") : "—"}
                          {ev.detail ? ` · ${ev.detail}` : ""}
                        </small>
                      </div>
                    ))}
                  </div>
                </div>
              </aside>
            )}
          </section>
        )}

        {page === "history" && (
          <section className="jobs-page">
            <header className="jobs-hero">
              <div>
                <p className="dash-kicker">Système</p>
                <h2>Jobs</h2>
                <p>Sync, imports, erreurs et relances.</p>
              </div>
              <button
                className="btn btn-ghost"
                type="button"
                disabled={loading}
                onClick={() => refreshAll()}
              >
                Actualiser
              </button>
            </header>

            <div className="panel catalog-table-panel">
              <div className="table-wrap flat">
                <table className="catalog-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Type</th>
                      <th>Source</th>
                      <th>Progression</th>
                      <th>Résultat</th>
                      <th>Statut</th>
                      <th>Quand</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {jobs.map((j) => {
                      const pct =
                        j.progress_pct != null
                          ? j.progress_pct
                          : j.rows_total
                            ? Math.round(
                                (100 * (j.rows_ok + (j.rows_error || 0))) /
                                  Math.max(j.rows_total, 1)
                              )
                            : j.status === "running"
                              ? 15
                              : j.status?.includes("completed")
                                ? 100
                                : 0;
                      return (
                        <tr key={j.id}>
                          <td>{j.id}</td>
                          <td>
                            <span className="cat-chip">{j.job_type}</span>
                          </td>
                          <td>
                            <div className="product-cell">
                              <strong>{j.source_name || "—"}</strong>
                              {j.message && <small>{j.message}</small>}
                            </div>
                          </td>
                          <td style={{ minWidth: 120 }}>
                            <div className="job-progress">
                              <div
                                className={`job-progress-bar ${
                                  j.status === "failed"
                                    ? "is-err"
                                    : j.status === "running"
                                      ? "is-run"
                                      : ""
                                }`}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                            <small className="muted">{Math.min(100, pct)}%</small>
                          </td>
                          <td>
                            {j.rows_ok}/{j.rows_total}
                            {j.rows_error ? (
                              <small className="block text-danger">
                                {j.rows_error} err.
                              </small>
                            ) : null}
                          </td>
                          <td>
                            <StatusDot status={j.status} />
                            {j.status}
                          </td>
                          <td>
                            <small className="muted">
                              {j.finished_at || j.created_at
                                ? new Date(
                                    j.finished_at || j.created_at
                                  ).toLocaleString("fr-FR")
                                : "—"}
                            </small>
                          </td>
                          <td>
                            <div className="job-actions">
                              {(j.has_report ||
                                j.rows_error > 0 ||
                                j.status === "failed") && (
                                <button
                                  className="link"
                                  type="button"
                                  onClick={() =>
                                    api
                                      .downloadJobReport(j.id)
                                      .catch((err) => setError(err.message))
                                  }
                                >
                                  Rapport
                                </button>
                              )}
                              {canWrite && j.can_retry && j.status !== "running" && (
                                <button
                                  className="link"
                                  type="button"
                                  disabled={loading}
                                  onClick={async () => {
                                    setLoading(true);
                                    try {
                                      await api.retryJob(j.id);
                                      pushToast(`Job #${j.id} relancé`);
                                      await refreshAll();
                                    } catch (err) {
                                      setError(err.message);
                                    } finally {
                                      setLoading(false);
                                    }
                                  }}
                                >
                                  Relancer
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {jobs.length === 0 && (
                      <tr>
                        <td colSpan={8}>
                          <div className="empty-state">
                            <strong>Aucun job</strong>
                            <p>Lance une sync ou un import pour commencer.</p>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {page === "settings" && (
          <section className="settings-page">
            <header className="settings-hero">
              <div>
                <p className="dash-kicker">Plateforme</p>
                <h2>Settings</h2>
                <p>Config site, API et affichage.</p>
              </div>
              <span
                className={`pill ${
                  platform?.woocommerce_configured || health?.woocommerce_configured
                    ? "pill-ok"
                    : ""
                }`}
              >
                {platform?.woocommerce_configured || health?.woocommerce_configured
                  ? "Site connecté"
                  : "Site non configuré"}
              </span>
            </header>

            {isAdmin && (
              <section className="panel settings-card">
                <div className="panel-head">
                  <div>
                    <h2>Site WooCommerce</h2>
                    <p className="muted" style={{ margin: "4px 0 0" }}>
                      URL et clés API — enregistrés sur le serveur
                    </p>
                  </div>
                </div>
                <div className="settings-grid settings-grid-2">
                  <label className="span-2">
                    URL du site
                    <input
                      value={siteForm.woocommerce_url}
                      onChange={(e) =>
                        setSiteForm({ ...siteForm, woocommerce_url: e.target.value })
                      }
                      placeholder="https://bricodari.tn"
                    />
                  </label>
                  <label>
                    Consumer Key
                    <input
                      value={siteForm.woocommerce_consumer_key}
                      onChange={(e) =>
                        setSiteForm({
                          ...siteForm,
                          woocommerce_consumer_key: e.target.value,
                        })
                      }
                      placeholder={
                        platform?.woocommerce_consumer_key_masked ||
                        "ck_…"
                      }
                      autoComplete="off"
                    />
                  </label>
                  <label>
                    Consumer Secret
                    <input
                      type="password"
                      value={siteForm.woocommerce_consumer_secret}
                      onChange={(e) =>
                        setSiteForm({
                          ...siteForm,
                          woocommerce_consumer_secret: e.target.value,
                        })
                      }
                      placeholder={
                        platform?.woocommerce_consumer_secret_set
                          ? "Laisser vide pour ne pas changer"
                          : "cs_…"
                      }
                      autoComplete="new-password"
                    />
                  </label>
                  <label className="check-inline">
                    <input
                      type="checkbox"
                      checked={siteForm.woo_sync_enabled}
                      onChange={(e) =>
                        setSiteForm({
                          ...siteForm,
                          woo_sync_enabled: e.target.checked,
                        })
                      }
                    />
                    Sync auto catalogue
                  </label>
                  <label>
                    Intervalle sync (h)
                    <input
                      type="number"
                      min={1}
                      max={168}
                      value={siteForm.woo_sync_interval_hours}
                      onChange={(e) =>
                        setSiteForm({
                          ...siteForm,
                          woo_sync_interval_hours: Number(e.target.value) || 6,
                        })
                      }
                    />
                  </label>
                </div>
                <div className="settings-actions">
                  <button
                    className="btn btn-primary"
                    type="button"
                    disabled={loading}
                    onClick={async () => {
                      setLoading(true);
                      setError("");
                      try {
                        const body = {
                          woocommerce_url: siteForm.woocommerce_url,
                          woo_sync_enabled: siteForm.woo_sync_enabled,
                          woo_sync_interval_hours: siteForm.woo_sync_interval_hours,
                          slack_webhook_url: siteForm.slack_webhook_url,
                          alert_email_to: siteForm.alert_email_to,
                        };
                        if (siteForm.woocommerce_consumer_key.trim()) {
                          body.woocommerce_consumer_key =
                            siteForm.woocommerce_consumer_key.trim();
                        }
                        if (siteForm.woocommerce_consumer_secret.trim()) {
                          body.woocommerce_consumer_secret =
                            siteForm.woocommerce_consumer_secret.trim();
                        }
                        const s = await api.updatePlatformSettings(body);
                        setPlatform(s);
                        setSiteForm((prev) => ({
                          ...prev,
                          woocommerce_consumer_key: "",
                          woocommerce_consumer_secret: "",
                        }));
                        setHealth(await api.health());
                        setSyncStatus(await api.syncStatus());
                        pushToast("Config site enregistrée");
                      } catch (err) {
                        setError(err.message);
                      } finally {
                        setLoading(false);
                      }
                    }}
                  >
                    Enregistrer le site
                  </button>
                  <button
                    className="btn btn-ghost"
                    type="button"
                    disabled={loading}
                    onClick={async () => {
                      setLoading(true);
                      try {
                        const res = await api.testWoo();
                        pushToast(
                          res?.ok
                            ? `Connexion OK · ${res.products_reported ?? "?"} produits`
                            : res?.message || "Test terminé"
                        );
                      } catch (err) {
                        setError(err.message || "Test Woo échoué");
                      } finally {
                        setLoading(false);
                      }
                    }}
                  >
                    Tester la connexion
                  </button>
                </div>
              </section>
            )}

            {!isAdmin && (
              <section className="panel settings-card">
                <div className="panel-head">
                  <div>
                    <h2>Site WooCommerce</h2>
                    <p className="muted" style={{ margin: "4px 0 0" }}>
                      Lecture seule — seul un admin peut modifier
                    </p>
                  </div>
                </div>
                <div className="settings-readonly">
                  <div>
                    <span>URL</span>
                    <strong>{platform?.woocommerce_url || "—"}</strong>
                  </div>
                  <div>
                    <span>Clés API</span>
                    <strong>
                      {platform?.woocommerce_configured ? "Configurées" : "Manquantes"}
                    </strong>
                  </div>
                  <div>
                    <span>Sync auto</span>
                    <strong>
                      {platform?.woo_sync_enabled
                        ? `Oui · ${platform.woo_sync_interval_hours}h`
                        : "Non"}
                    </strong>
                  </div>
                </div>
              </section>
            )}

            {isAdmin && (
              <section className="panel settings-card">
                <div className="panel-head">
                  <div>
                    <h2>Monitoring</h2>
                    <p className="muted" style={{ margin: "4px 0 0" }}>
                      Alertes sync KO / Woo — Slack et email
                    </p>
                  </div>
                </div>
                <div className="settings-grid settings-grid-2">
                  <label className="span-2">
                    Slack webhook URL
                    <input
                      value={siteForm.slack_webhook_url}
                      onChange={(e) =>
                        setSiteForm({
                          ...siteForm,
                          slack_webhook_url: e.target.value,
                        })
                      }
                      placeholder="https://hooks.slack.com/services/…"
                    />
                  </label>
                  <label className="span-2">
                    Email alertes
                    <input
                      type="email"
                      value={siteForm.alert_email_to}
                      onChange={(e) =>
                        setSiteForm({
                          ...siteForm,
                          alert_email_to: e.target.value,
                        })
                      }
                      placeholder="ops@navitrends.com"
                    />
                  </label>
                </div>
                <p className="muted" style={{ marginTop: 0, fontSize: "0.82rem" }}>
                  SMTP se configure dans le `.env` (`SMTP_HOST`, etc.). Slack + email
                  to se sauvent aussi via « Enregistrer le site ».
                </p>
                <div className="settings-actions">
                  <button
                    className="btn btn-ghost"
                    type="button"
                    disabled={loading}
                    onClick={async () => {
                      setLoading(true);
                      try {
                        await api.updatePlatformSettings({
                          slack_webhook_url: siteForm.slack_webhook_url,
                          alert_email_to: siteForm.alert_email_to,
                        });
                        const res = await api.testAlert();
                        pushToast(
                          res?.slack?.sent || res?.email?.sent
                            ? "Alerte de test envoyée"
                            : "Rien d'envoyé — configure Slack ou SMTP"
                        );
                      } catch (err) {
                        setError(err.message);
                      } finally {
                        setLoading(false);
                      }
                    }}
                  >
                    Tester les alertes
                  </button>
                  <button
                    className="btn btn-ghost"
                    type="button"
                    disabled={loading}
                    onClick={async () => {
                      setLoading(true);
                      try {
                        const res = await api.healthWoo();
                        pushToast(
                          res?.ok ? "Woo OK" : res?.message || "Woo KO",
                          res?.ok ? "ok" : "err"
                        );
                      } catch (err) {
                        setError(err.message);
                      } finally {
                        setLoading(false);
                      }
                    }}
                  >
                    Vérifier Woo
                  </button>
                </div>
              </section>
            )}

            <section className="panel settings-card">
              <div className="panel-head">
                <div>
                  <h2>Affichage & alertes</h2>
                  <p className="muted" style={{ margin: "4px 0 0" }}>
                    Seuils et colonnes — sur ce navigateur
                  </p>
                </div>
              </div>
              <div className="settings-grid settings-grid-2">
                <label>
                  Seuil trop cher (%)
                  <input
                    type="number"
                    value={prefs.alertCherPct}
                    onChange={(e) =>
                      setPrefs({
                        ...prefs,
                        alertCherPct: Number(e.target.value) || 0,
                      })
                    }
                  />
                </label>
                <label>
                  Seuil moins cher (%)
                  <input
                    type="number"
                    value={prefs.alertMoinsCherPct}
                    onChange={(e) =>
                      setPrefs({
                        ...prefs,
                        alertMoinsCherPct: Number(e.target.value) || 0,
                      })
                    }
                  />
                </label>
                <label>
                  Libellé devise
                  <input
                    value={prefs.currencyLabel}
                    onChange={(e) =>
                      setPrefs({ ...prefs, currencyLabel: e.target.value })
                    }
                  />
                </label>
                <div className="settings-checks">
                  <label className="check-inline">
                    <input
                      type="checkbox"
                      checked={prefs.showMargin}
                      onChange={(e) =>
                        setPrefs({ ...prefs, showMargin: e.target.checked })
                      }
                    />
                    Afficher la marge
                  </label>
                  <label className="check-inline">
                    <input
                      type="checkbox"
                      checked={prefs.showCategory}
                      onChange={(e) =>
                        setPrefs({ ...prefs, showCategory: e.target.checked })
                      }
                    />
                    Afficher la catégorie
                  </label>
                </div>
              </div>
              <div className="settings-actions">
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => {
                    savePrefs(prefs);
                    pushToast("Affichage enregistré");
                  }}
                >
                  Enregistrer l'affichage
                </button>
              </div>
            </section>
          </section>
        )}

        {page === "users" && isAdmin && (
          <>
            <section className="panel">
              <div className="panel-head">
                <h2>Nouvel utilisateur</h2>
                <p className="muted">Admin = tout · Éditeur = imports/sync · Viewer = lecture</p>
              </div>
              <form className="inline-form" onSubmit={createUserSubmit}>
                <input
                  placeholder="Nom"
                  value={newUser.full_name}
                  onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                />
                <input
                  type="email"
                  placeholder="Email"
                  required
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                />
                <input
                  type="password"
                  placeholder="Mot de passe (8+)"
                  required
                  minLength={8}
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                />
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                >
                  <option value="editor">Éditeur</option>
                  <option value="viewer">Lecture seule</option>
                  <option value="admin">Admin</option>
                </select>
                <button className="btn btn-primary" type="submit" disabled={loading}>
                  Créer
                </button>
              </form>
            </section>
            <section className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Nom</th>
                    <th>Email</th>
                    <th>Rôle</th>
                    <th>Statut</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>{u.full_name || "—"}</td>
                      <td>{u.email}</td>
                      <td>{ROLE_LABEL[u.role] || u.role}</td>
                      <td>{u.is_active ? "Actif" : "Désactivé"}</td>
                      <td>
                        {u.id !== user.id && (
                          <button
                            className="btn btn-ghost"
                            type="button"
                            disabled={loading}
                            onClick={async () => {
                              setLoading(true);
                              try {
                                await api.updateUser(u.id, { is_active: !u.is_active });
                                setUsers(await api.listUsers());
                              } catch (err) {
                                setError(err.message);
                              } finally {
                                setLoading(false);
                              }
                            }}
                          >
                            {u.is_active ? "Désactiver" : "Activer"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
