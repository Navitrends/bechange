const TOKEN_KEY = "bricodari_token";
const USER_KEY = "bricodari_user";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

function authHeaders(extra = {}) {
  const token = getToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

async function request(path, options = {}) {
  const headers = {
    ...authHeaders(),
    ...(options.headers || {}),
  };
  const res = await fetch(path, { ...options, headers });
  if (res.status === 401) {
    clearSession();
    if (!path.includes("/auth/login")) {
      window.dispatchEvent(new Event("bricodari:logout"));
    }
  }
  if (!res.ok) {
    let message = res.statusText;
    try {
      const data = await res.json();
      message = data.detail || JSON.stringify(data);
      if (Array.isArray(data.detail)) {
        message = data.detail.map((d) => d.msg || JSON.stringify(d)).join(", ");
      }
    } catch {
      const text = await res.text().catch(() => "");
      if (text) message = text;
    }
    throw new Error(message || res.statusText);
  }
  if (res.status === 204) return null;
  const type = res.headers.get("content-type") || "";
  if (type.includes("application/json")) return res.json();
  return res.text();
}

async function uploadWithMapping(url, file, mapping) {
  const form = new FormData();
  form.append("file", file);
  if (mapping) form.append("mapping_json", JSON.stringify(mapping));
  return request(url, { method: "POST", body: form });
}

async function previewUpload(url, file) {
  const form = new FormData();
  form.append("file", file);
  return request(url, { method: "POST", body: form });
}

export const api = {
  login: (email, password) =>
    request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }),
  me: () => request("/api/auth/me"),
  listUsers: () => request("/api/auth/users"),
  createUser: (body) =>
    request("/api/auth/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  updateUser: (id, body) =>
    request(`/api/auth/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  health: () => request("/api/health"),
  stats: () => request("/api/stats"),
  dashboard: () => request("/api/dashboard"),
  jobs: (params = {}) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
    });
    const q = sp.toString();
    return request(`/api/jobs${q ? `?${q}` : ""}`);
  },
  retryJob: (id) => request(`/api/jobs/${id}/retry`, { method: "POST" }),
  downloadJobReport: async (id) => {
    const res = await fetch(`/api/jobs/${id}/report.csv`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error("Rapport indisponible");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rapport_job_${id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },
  erpPrices: () => request("/api/erp-prices?limit=100"),
  products: (params = {}) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
    });
    const q = sp.toString();
    return request(`/api/products${q ? `?${q}` : ""}`);
  },
  productHistory: (id) => request(`/api/products/${id}/history`),
  comparisons: (params = {}) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
    });
    const q = sp.toString();
    return request(`/api/comparisons${q ? `?${q}` : ""}`);
  },
  rebuildComparisons: () =>
    request("/api/comparisons/rebuild", { method: "POST" }),
  competitors: () => request("/api/competitors"),
  createCompetitor: (body) =>
    request("/api/competitors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  deleteCompetitor: (id) =>
    request(`/api/competitors/${id}`, { method: "DELETE" }),
  previewErp: (file) => previewUpload("/api/imports/erp/preview", file),
  previewCompetitors: (file) =>
    previewUpload("/api/imports/competitors/preview", file),
  uploadErp: (file, mapping) =>
    uploadWithMapping("/api/imports/erp/upload", file, mapping),
  uploadCompetitors: (file, mapping) =>
    uploadWithMapping("/api/imports/competitors/upload", file, mapping),
  async downloadReport(kind, jobId) {
    const path =
      kind === "erp"
        ? `/api/imports/erp/jobs/${jobId}/report.csv`
        : `/api/imports/competitors/jobs/${jobId}/report.csv`;
    const res = await fetch(path, { headers: authHeaders() });
    if (!res.ok) throw new Error("Rapport indisponible");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rapport_import_${jobId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },
  async exportCsv(rows) {
    if (rows && rows.length) {
      const header = [
        "sku",
        "name",
        "brand",
        "category",
        "purchase_price",
        "sell_price",
        "competitor_min_price",
        "gap_vs_min_pct",
        "estimated_margin_pct",
        "alert_level",
      ];
      const lines = [header.join(",")];
      rows.forEach((r) => {
        lines.push(
          header
            .map((h) => {
              const v = r[h] ?? "";
              const s = String(v).replaceAll('"', '""');
              return `"${s}"`;
            })
            .join(",")
        );
      });
      const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "comparaisons_filtre.csv";
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    const res = await fetch("/api/comparisons/export.csv", {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error("Export impossible");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "comparaisons_bricodari.csv";
    a.click();
    URL.revokeObjectURL(url);
  },
  syncWoo: (maxProducts) => {
    const q = maxProducts != null ? `?max_products=${maxProducts}` : "";
    return request(`/api/woocommerce/sync${q}`, { method: "POST" });
  },
  syncStatus: () => request("/api/woocommerce/sync/status"),
  updateSyncSchedule: (body) =>
    request("/api/woocommerce/sync/schedule", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  testWoo: () => request("/api/woocommerce/test"),
  platformSettings: () => request("/api/settings/platform"),
  updatePlatformSettings: (body) =>
    request("/api/settings/platform", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  testAlert: () =>
    request("/api/settings/platform/test-alert", { method: "POST" }),
  healthWoo: () => request("/api/health/woocommerce"),
};
