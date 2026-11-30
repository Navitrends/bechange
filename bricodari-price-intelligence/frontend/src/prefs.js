const KEY = "bricodari_prefs";

const DEFAULTS = {
  alertCherPct: 10,
  alertMoinsCherPct: 5,
  currencyLabel: "DT",
  showMargin: true,
  showCategory: true,
};

export function loadPrefs() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { ...DEFAULTS };
  }
}

export function savePrefs(prefs) {
  localStorage.setItem(KEY, JSON.stringify(prefs));
}
