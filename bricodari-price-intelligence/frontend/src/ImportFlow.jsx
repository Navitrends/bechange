import { useMemo, useState } from "react";

const FIELD_LABELS = {
  sku: "SKU",
  designation: "Désignation",
  purchase_price: "Prix achat",
  supplier_name: "Fournisseur",
  brand: "Marque",
  competitor: "Concurrent",
  price: "Prix",
  name: "Nom produit",
  url: "URL",
  currency: "Devise",
  ean: "EAN",
  unit: "Unité",
  manufacturer_ref: "Réf fabricant",
};

export default function ImportFlow({
  kind,
  canWrite,
  onPreview,
  onConfirm,
  onCloseReport,
}) {
  const [step, setStep] = useState("idle");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [mapping, setMapping] = useState({});
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const fields = useMemo(() => preview?.fields || [], [preview]);
  const isErp = kind === "erp";

  async function pickFile(f) {
    if (!f || !canWrite) return;
    setError("");
    setBusy(true);
    setFile(f);
    try {
      const data = await onPreview(f);
      setPreview(data);
      setMapping({ ...(data.suggested_mapping || {}) });
      setStep("map");
    } catch (err) {
      setError(err.message || "Lecture impossible");
      setStep("idle");
    } finally {
      setBusy(false);
      setDragOver(false);
    }
  }

  async function confirm() {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const res = await onConfirm(file, mapping);
      setReport(res);
      setStep("report");
    } catch (err) {
      setError(err.message || "Import échoué");
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setStep("idle");
    setFile(null);
    setPreview(null);
    setMapping({});
    setReport(null);
    setError("");
    setDragOver(false);
    onCloseReport?.();
  }

  const hints = isErp
    ? ["SKU", "Désignation", "Prix achat", "Fournisseur"]
    : ["SKU", "Concurrent", "Prix", "URL"];

  return (
    <div className={`import-flow ${isErp ? "import-erp" : "import-comp"}`}>
      {error && <div className="flash err">{error}</div>}

      {step === "idle" && (
        <div
          className={`dropzone ${dragOver ? "is-over" : ""} ${busy ? "is-busy" : ""}`}
          onDragEnter={(e) => {
            e.preventDefault();
            if (canWrite) setDragOver(true);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            pickFile(f);
          }}
        >
          <div className="dropzone-icon" aria-hidden>
            {isErp ? "↑" : "xlsx"}
          </div>
          <div className="dropzone-copy">
            <strong>
              {isErp
                ? "Dépose ton fichier de prix d'achat"
                : "Glisse ton fichier ici"}
            </strong>
            <p>
              {isErp
                ? "Excel (.xlsx) ou CSV. Tu pourras régler les colonnes juste après."
                : "ou clique pour parcourir · .xlsx / .xls / .csv"}
            </p>
          </div>
          {isErp && (
            <div className="dropzone-tags">
              {hints.map((h) => (
                <span key={h}>{h}</span>
              ))}
            </div>
          )}
          {canWrite ? (
            <label className="btn btn-primary file-btn">
              {busy ? "Lecture..." : isErp ? "Parcourir" : "Choisir un fichier"}
              <input
                hidden
                type="file"
                accept=".xlsx,.xls,.csv"
                disabled={busy}
                onChange={(e) => pickFile(e.target.files?.[0])}
              />
            </label>
          ) : (
            <span className="muted">Lecture seule</span>
          )}
        </div>
      )}

      {step === "map" && preview && (
        <div className="panel import-panel">
          <div className="map-head">
            <div>
              <p className="dash-kicker">Étape 1 / 2</p>
              <h2>Vérifie les colonnes</h2>
              <p className="muted">
                {preview.filename} · {preview.rows_total} lignes
              </p>
            </div>
            <button className="btn btn-ghost" type="button" onClick={reset}>
              Changer de fichier
            </button>
          </div>

          {preview.missing_required?.length > 0 && (
            <div className="flash err">
              Manque : {preview.missing_required.map((f) => FIELD_LABELS[f] || f).join(", ")}
            </div>
          )}

          <div className="mapping-grid">
            {fields.map((field) => (
              <label key={field} className={mapping[field] ? "mapped" : ""}>
                {FIELD_LABELS[field] || field}
                <select
                  value={mapping[field] || ""}
                  onChange={(e) => {
                    const next = { ...mapping };
                    if (e.target.value) next[field] = e.target.value;
                    else delete next[field];
                    setMapping(next);
                  }}
                >
                  <option value="">—</option>
                  {(preview.columns || []).map((col) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          <div className="import-sample">
            <div className="panel-head">
              <h2>Aperçu</h2>
            </div>
            <div className="table-wrap flat">
              <table className="catalog-table">
                <thead>
                  <tr>
                    {(preview.columns || []).slice(0, 6).map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(preview.sample || []).map((row, i) => (
                    <tr key={i}>
                      {(preview.columns || []).slice(0, 6).map((c) => (
                        <td key={c}>{row[c] ?? "—"}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="import-actions">
            <button className="btn btn-primary" type="button" disabled={busy} onClick={confirm}>
              {busy ? "Import..." : "Lancer l'import"}
            </button>
          </div>
        </div>
      )}

      {step === "report" && report && (
        <div className="panel import-panel report-panel">
          <div className="map-head">
            <div>
              <p className="dash-kicker">Étape 2 / 2</p>
              <h2>Import terminé</h2>
            </div>
            <button className="btn btn-ghost" type="button" onClick={reset}>
              Nouvel import
            </button>
          </div>
          <div className="report-kpis">
            <article className="report-kpi ok">
              <span>OK</span>
              <strong>{report.rows_ok}</strong>
            </article>
            <article className="report-kpi err">
              <span>Erreurs</span>
              <strong>{report.rows_error}</strong>
            </article>
            <article className="report-kpi">
              <span>Doublons</span>
              <strong>{report.rows_duplicate}</strong>
            </article>
          </div>
          {report.job?.id && (
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => window.__bricodariDownloadReport?.(kind, report.job.id)}
            >
              Télécharger le rapport
            </button>
          )}
          {(report.errors || []).length > 0 && (
            <div className="table-wrap flat" style={{ marginTop: 12 }}>
              <table className="catalog-table">
                <thead>
                  <tr>
                    <th>Ligne</th>
                    <th>Problème</th>
                  </tr>
                </thead>
                <tbody>
                  {report.errors.slice(0, 20).map((err, i) => (
                    <tr key={i}>
                      <td>{err.row}</td>
                      <td>{err.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
