// ═══════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════
let allRows = [];
let filtered = [];
let sortCol = null;
let sortDir = "asc";
let currentPage = 1;
const PAGE_SIZE = 25;
let charts = {};
let activeTab = "overview";

const COLORS = [
  "#4ade80", "#60a5fa", "#a78bfa", "#fbbf24", "#2dd4bf",
  "#fb923c", "#f472b6", "#a3e635", "#38bdf8", "#f87171",
];

// Chart.js global config
Chart.defaults.color = "#6b7d6e";
Chart.defaults.font.family = "'DM Sans', sans-serif";
Chart.defaults.font.size = 11;
Chart.defaults.plugins.tooltip.backgroundColor = "#1a1f1c";
Chart.defaults.plugins.tooltip.borderColor = "rgba(74,222,128,0.25)";
Chart.defaults.plugins.tooltip.borderWidth = 1;
Chart.defaults.plugins.tooltip.padding = 10;
Chart.defaults.plugins.tooltip.cornerRadius = 6;
Chart.defaults.plugins.tooltip.titleFont = { weight: "600", size: 11 };
Chart.defaults.plugins.tooltip.bodyFont = { size: 11 };
Chart.defaults.plugins.tooltip.titleColor = "#e4ede5";
Chart.defaults.plugins.tooltip.bodyColor = "#a4b4a6";

// ═══════════════════════════════════════════
// UPLOAD
// ═══════════════════════════════════════════
const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("fileInput");

dropzone.addEventListener("click", () => fileInput.click());
dropzone.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("dragover"); });
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
});
fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) handleFile(fileInput.files[0]);
});

document.getElementById("newFileBtn").addEventListener("click", () => {
  document.getElementById("uploadView").classList.add("active");
  document.getElementById("dashboardView").classList.remove("active");
  Object.values(charts).forEach((c) => c.destroy());
  charts = {};
  allRows = [];
  filtered = [];
  fileInput.value = "";
});

function handleFile(file) {
  const err = document.getElementById("uploadError");
  err.classList.remove("vis");

  if (!file.name.toLowerCase().endsWith(".csv")) {
    err.textContent = "Please upload a .csv file.";
    err.classList.add("vis");
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    err.textContent = "File too large — max 10 MB.";
    err.classList.add("vis");
    return;
  }

  Papa.parse(file, {
    header: true,
    skipEmptyLines: true,
    complete(r) {
      if (!r.data || !r.data.length) {
        err.textContent = "CSV is empty or could not be parsed.";
        err.classList.add("vis");
        return;
      }
      // Normalise: trim whitespace from values + clean schema noise
      allRows = r.data.map((row) => {
        const o = {};
        Object.keys(row).forEach((k) => {
          const key = k.trim();
          o[key] = typeof row[k] === "string" ? row[k].trim() : row[k];
        });
        // Clean up Schema field which often arrives as stringified JSON-LD
        if (o["Schema"]) o["Schema"] = cleanSchema(o["Schema"]);
        return o;
      });
      document.getElementById("fileName").textContent = file.name;
      boot();
    },
    error() {
      err.textContent = "Failed to parse CSV. Check the file format.";
      err.classList.add("vis");
    },
  });
}

// ═══════════════════════════════════════════
// BOOT DASHBOARD
// ═══════════════════════════════════════════
function boot() {
  document.getElementById("uploadView").classList.remove("active");
  document.getElementById("dashboardView").classList.add("active");

  filtered = [...allRows];
  populateFilters();
  renderOverview();
  renderInsights();
  renderTable();
}

// ═══════════════════════════════════════════
// TAB NAVIGATION
// ═══════════════════════════════════════════
const tabTitles = {
  overview: { title: "Overview", sub: "Portfolio-wide performance" },
  insights: { title: "Insights", sub: "Action points, gaps & trends" },
  explorer: { title: "Data Explorer", sub: "Filter, search & export rows" },
};

document.querySelectorAll(".rail-btn[data-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const tab = btn.dataset.tab;
    if (tab === activeTab) return;
    activeTab = tab;

    document.querySelectorAll(".rail-btn[data-tab]").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("tab-active", t.id === `tab-${tab}`));

    document.getElementById("tabTitle").textContent = tabTitles[tab].title;
    document.getElementById("tabSub").textContent = tabTitles[tab].sub;

    // Re-render charts on tab show (Chart.js needs visible canvas)
    if (tab === "overview") setTimeout(renderOverview, 50);
    if (tab === "insights") setTimeout(renderInsights, 50);
  });
});

// ═══════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════
function uniq(rows, key) { return new Set(rows.map((r) => r[key]).filter(Boolean)).size; }

function countBy(rows, key) {
  const m = {};
  rows.forEach((r) => { const v = r[key] || ""; if (v) m[v] = (m[v] || 0) + 1; });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}

function sumBy(rows, groupKey, valKey) {
  const m = {};
  rows.forEach((r) => {
    const g = r[groupKey] || "Unknown";
    m[g] = (m[g] || 0) + (parseInt(r[valKey]) || 0);
  });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}

function getDomain(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); }
  catch { return null; }
}

function shortUrl(url) {
  try { const u = new URL(url); return (u.hostname.replace(/^www\./, "") + u.pathname).replace(/\/$/, "").slice(0, 38); }
  catch { return url ? url.slice(0, 38) : ""; }
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function formatNum(n) {
  return new Intl.NumberFormat("en-US").format(n);
}

function isYes(val) {
  if (!val) return false;
  const v = String(val).toLowerCase();
  return v === "yes" || v === "true" || v === "1" || v === "y";
}

// Clean up Schema values which often arrive as stringified JSON-LD arrays.
// Extract clean schema type names like "Article", "Product", "HowTo".
function cleanSchema(val) {
  if (!val) return "";
  let s = String(val).trim();
  if (!s || s === "[]" || s === "{}" || s === "null") return "";

  // Try to extract @type values from JSON-LD (handles arrays, objects, escaped JSON)
  const typeMatches = [...s.matchAll(/["'@]+type["']?\s*[:=]\s*["']([A-Za-z][A-Za-z0-9_]*)/g)];
  if (typeMatches.length) {
    const types = [...new Set(typeMatches.map((m) => m[1]))];
    return types.slice(0, 2).join(", ") + (types.length > 2 ? ` +${types.length - 2}` : "");
  }

  // Strip JSON noise (brackets, braces, quotes, escapes) and clean up
  s = s.replace(/[\[\]{}"'\\]/g, "").replace(/\\n/g, " ").replace(/\s+/g, " ").trim();

  // Hard cap to prevent monster strings from breaking the chart
  if (s.length > 30) s = s.slice(0, 28) + "…";
  return s || "Other";
}

// ═══════════════════════════════════════════
// OVERVIEW TAB
// ═══════════════════════════════════════════
function renderOverview() {
  const rows = allRows;

  // KPIs
  document.getElementById("kTotal").textContent = formatNum(rows.length);
  document.getElementById("kUrls").textContent = formatNum(uniq(rows, "URL"));
  document.getElementById("kPlatforms").textContent = formatNum(uniq(rows, "Platform Name"));
  document.getElementById("kCategories").textContent = formatNum(uniq(rows, "Category"));

  // Unique domains
  const domains = new Set(rows.map((r) => getDomain(r["URL"])).filter(Boolean));
  document.getElementById("kDomains").textContent = formatNum(domains.size);

  // Mentions + brand rate
  const totalMentions = rows.reduce((s, r) => s + (parseInt(r["Mention Count"]) || 0), 0);
  document.getElementById("kMentions").textContent = formatNum(totalMentions);
  const brandYes = rows.filter((r) => isYes(r["Brand Mentioned"])).length;
  const brandRate = rows.length ? Math.round((brandYes / rows.length) * 100) : 0;
  document.getElementById("kBrandRate").textContent = `${brandRate}% pages mentioned brand`;

  // Charts
  buildCategoryChart(rows);
  buildUrlTypeChart(rows);
  buildSchemaChart(rows);
  buildMentionPlatformChart(rows);
  buildBrandChart(rows);

  // Rank lists
  renderRankPlatforms(rows);
  renderRankDomains(rows);
}

function buildCategoryChart(rows) {
  if (charts.category) charts.category.destroy();
  const data = countBy(rows, "Category").slice(0, 10);
  charts.category = new Chart(document.getElementById("chCategory"), {
    type: "bar",
    data: {
      labels: data.map((e) => e[0]),
      datasets: [{
        data: data.map((e) => e[1]),
        backgroundColor: data.map((_, i) => COLORS[i % COLORS.length]),
        borderRadius: 4,
        barThickness: 14,
      }],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.parsed.x} rows`,
          },
        },
      },
      scales: {
        x: { grid: { color: "rgba(74,222,128,0.04)" }, ticks: { precision: 0, font: { size: 10 } }, beginAtZero: true },
        y: { grid: { display: false }, ticks: { font: { size: 11 } } },
      },
    },
  });
}

function buildUrlTypeChart(rows) {
  if (charts.urlType) charts.urlType.destroy();
  const data = countBy(rows, "URL Type");
  charts.urlType = new Chart(document.getElementById("chUrlType"), {
    type: "doughnut",
    data: {
      labels: data.map((e) => e[0]),
      datasets: [{
        data: data.map((e) => e[1]),
        backgroundColor: data.map((_, i) => COLORS[i % COLORS.length]),
        borderColor: "#0f1311",
        borderWidth: 2,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "62%",
      plugins: {
        legend: {
          position: "right",
          labels: { padding: 8, font: { size: 10.5 }, usePointStyle: true, pointStyleWidth: 8, boxWidth: 8, color: "#a4b4a6" },
        },
      },
    },
  });
}

function buildSchemaChart(rows) {
  if (charts.schema) charts.schema.destroy();
  const data = countBy(rows, "Schema").slice(0, 8);
  charts.schema = new Chart(document.getElementById("chSchema"), {
    type: "bar",
    data: {
      labels: data.map((e) => e[0]),
      datasets: [{
        data: data.map((e) => e[1]),
        backgroundColor: data.map((_, i) => COLORS[i % COLORS.length]),
        borderRadius: 3,
        barThickness: 12,
      }],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { left: 0, right: 8 } },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { title: (items) => items[0].label, label: (ctx) => ` ${ctx.parsed.x} rows` } },
      },
      scales: {
        x: { grid: { color: "rgba(74,222,128,0.04)" }, ticks: { precision: 0, font: { size: 10 } }, beginAtZero: true },
        y: {
          grid: { display: false },
          ticks: {
            font: { size: 10 },
            autoSkip: false,
            callback: function (value) {
              const label = this.getLabelForValue(value);
              return label.length > 18 ? label.slice(0, 17) + "…" : label;
            },
          },
        },
      },
    },
  });
}

function buildMentionPlatformChart(rows) {
  if (charts.mentionPlatform) charts.mentionPlatform.destroy();
  const data = sumBy(rows, "Platform Name", "Mention Count").filter((e) => e[1] > 0).slice(0, 12);

  const ctx = document.getElementById("chMentionPlatform").getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 260);
  grad.addColorStop(0, "rgba(74,222,128,0.7)");
  grad.addColorStop(1, "rgba(74,222,128,0.15)");

  charts.mentionPlatform = new Chart(ctx, {
    type: "bar",
    data: {
      labels: data.map((e) => e[0]),
      datasets: [{
        label: "Mentions",
        data: data.map((e) => e[1]),
        backgroundColor: grad,
        borderColor: "rgba(74,222,128,0.9)",
        borderWidth: 1,
        borderRadius: 4,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${formatNum(ctx.parsed.y)} mentions`,
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 10 }, maxRotation: 35, minRotation: 0 } },
        y: { grid: { color: "rgba(74,222,128,0.04)" }, ticks: { precision: 0, font: { size: 10 } }, beginAtZero: true },
      },
    },
  });
}

function buildBrandChart(rows) {
  if (charts.brand) charts.brand.destroy();
  const yes = rows.filter((r) => isYes(r["Brand Mentioned"])).length;
  const no = rows.filter((r) => r["Brand Mentioned"] && !isYes(r["Brand Mentioned"])).length;
  const unknown = rows.length - yes - no;

  const data = [
    ["Mentioned", yes, "#4ade80"],
    ["Not Mentioned", no, "#f87171"],
  ];
  if (unknown > 0) data.push(["Unknown", unknown, "#6b7d6e"]);

  charts.brand = new Chart(document.getElementById("chBrand"), {
    type: "doughnut",
    data: {
      labels: data.map((e) => e[0]),
      datasets: [{
        data: data.map((e) => e[1]),
        backgroundColor: data.map((e) => e[2]),
        borderColor: "#0f1311",
        borderWidth: 3,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "68%",
      plugins: {
        legend: {
          position: "bottom",
          labels: { padding: 12, font: { size: 11 }, usePointStyle: true, pointStyleWidth: 8, boxWidth: 8, color: "#a4b4a6" },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const total = ctx.dataset.data.reduce((s, n) => s + n, 0);
              const pct = total ? ((ctx.parsed / total) * 100).toFixed(1) : 0;
              return ` ${formatNum(ctx.parsed)} (${pct}%)`;
            },
          },
        },
      },
    },
  });
}

function renderRankPlatforms(rows) {
  const data = countBy(rows, "Platform Name").slice(0, 7);
  const total = data.reduce((s, e) => s + e[1], 0);
  const max = data.length ? data[0][1] : 1;
  const container = document.getElementById("rankPlatforms");
  container.innerHTML = data.map((e, i) => {
    const pct = ((e[1] / max) * 100).toFixed(1);
    const pctTotal = total ? ((e[1] / total) * 100).toFixed(1) : 0;
    return `
      <div class="rank-item">
        <div class="rank-num">${String(i + 1).padStart(2, "0")}</div>
        <div class="rank-content">
          <div class="rank-name" title="${esc(e[0])}">${esc(e[0])}</div>
          <div class="rank-bar-wrap"><div class="rank-bar" style="width:${pct}%;background:${COLORS[i % COLORS.length]}"></div></div>
        </div>
        <div>
          <div class="rank-val">${formatNum(e[1])}</div>
          <div class="rank-pct">${pctTotal}%</div>
        </div>
      </div>
    `;
  }).join("");
}

function renderRankDomains(rows) {
  const m = {};
  rows.forEach((r) => {
    const d = getDomain(r["URL"]);
    if (d) m[d] = (m[d] || 0) + 1;
  });
  const data = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 7);
  const max = data.length ? data[0][1] : 1;
  const container = document.getElementById("rankDomains");
  container.innerHTML = data.map((e, i) => {
    const pct = ((e[1] / max) * 100).toFixed(1);
    return `
      <div class="rank-item">
        <div class="rank-num">${String(i + 1).padStart(2, "0")}</div>
        <div class="rank-content">
          <div class="rank-name" title="${esc(e[0])}">${esc(e[0])}</div>
          <div class="rank-bar-wrap"><div class="rank-bar" style="width:${pct}%;background:${COLORS[i % COLORS.length]}"></div></div>
        </div>
        <div class="rank-val">${formatNum(e[1])}</div>
      </div>
    `;
  }).join("");
}

// ═══════════════════════════════════════════
// INSIGHTS TAB
// ═══════════════════════════════════════════
function renderInsights() {
  // Top action points & gaps
  renderInsightList("insightActions", countBy(allRows, "Action Point").slice(0, 8));
  renderInsightList("insightGaps", countBy(allRows, "Gap Opportunity").slice(0, 8));

  // Heatmap: categories × platforms
  renderHeatmap();

  // Top URLs by mentions
  renderTopUrls();
}

function renderInsightList(id, data) {
  const el = document.getElementById(id);
  if (!data.length) {
    el.innerHTML = `<div style="color:var(--text-dim);font-size:0.82rem;padding:1rem;text-align:center;">No data available</div>`;
    return;
  }
  el.innerHTML = data.map(([text, count]) => `
    <div class="insight-item">
      <span class="insight-count">×${count}</span>
      <span class="insight-text">${esc(text)}</span>
    </div>
  `).join("");
}

function renderHeatmap() {
  const platforms = [...new Set(allRows.map((r) => r["Platform Name"]).filter(Boolean))].slice(0, 6);
  const categories = [...new Set(allRows.map((r) => r["Category"]).filter(Boolean))].slice(0, 8);

  if (!platforms.length || !categories.length) {
    document.getElementById("heatmap").innerHTML = `<div style="color:var(--text-dim);font-size:0.82rem;padding:1rem;text-align:center;">Not enough data</div>`;
    return;
  }

  // Build counts matrix
  const matrix = {};
  let maxVal = 0;
  categories.forEach((c) => {
    matrix[c] = {};
    platforms.forEach((p) => { matrix[c][p] = 0; });
  });
  allRows.forEach((r) => {
    if (matrix[r["Category"]] && matrix[r["Category"]][r["Platform Name"]] !== undefined) {
      matrix[r["Category"]][r["Platform Name"]]++;
      if (matrix[r["Category"]][r["Platform Name"]] > maxVal) maxVal = matrix[r["Category"]][r["Platform Name"]];
    }
  });

  const el = document.getElementById("heatmap");
  el.style.gridTemplateColumns = `140px repeat(${platforms.length}, minmax(0, 1fr))`;

  let html = `<div class="hm-row">`;
  html += `<div class="hm-cell label"></div>`;
  platforms.forEach((p) => { html += `<div class="hm-cell label col-label" title="${esc(p)}">${esc(p)}</div>`; });
  html += `</div>`;

  categories.forEach((c) => {
    html += `<div class="hm-row">`;
    html += `<div class="hm-cell label" title="${esc(c)}">${esc(c)}</div>`;
    platforms.forEach((p) => {
      const v = matrix[c][p];
      const intensity = maxVal ? v / maxVal : 0;
      const bg = `rgba(74, 222, 128, ${(intensity * 0.55 + (v ? 0.05 : 0)).toFixed(2)})`;
      const color = intensity > 0.5 ? "#0a0c0b" : "var(--text)";
      html += `<div class="hm-cell data" style="background:${bg};color:${color}" title="${esc(c)} × ${esc(p)}: ${v}">${v || ""}</div>`;
    });
    html += `</div>`;
  });

  el.innerHTML = html;
}

function renderTopUrls() {
  const data = [...allRows]
    .filter((r) => parseInt(r["Mention Count"]) > 0)
    .sort((a, b) => (parseInt(b["Mention Count"]) || 0) - (parseInt(a["Mention Count"]) || 0))
    .slice(0, 10);

  const el = document.getElementById("topUrls");
  if (!data.length) {
    el.innerHTML = `<div style="color:var(--text-dim);font-size:0.82rem;padding:1rem;text-align:center;">No mention data available</div>`;
    return;
  }
  el.innerHTML = data.map((r, i) => `
    <div class="topurl-row">
      <div class="topurl-rank">${i + 1}</div>
      <div class="topurl-info">
        <div class="topurl-title" title="${esc(r["Title"] || "")}">${esc(r["Title"] || "(untitled)")}</div>
        <div class="topurl-url" title="${esc(r["URL"] || "")}">
          ${r["URL"] ? `<a href="${esc(r["URL"])}" target="_blank" rel="noopener">${shortUrl(r["URL"])}</a>` : "—"}
        </div>
      </div>
      <div class="topurl-mentions">
        ${esc(r["Mention Count"] || 0)}
        <small>mentions</small>
      </div>
    </div>
  `).join("");
}

// ═══════════════════════════════════════════
// EXPLORER (filters / table / drawer)
// ═══════════════════════════════════════════
function populateFilters() {
  fillSel("fPlatform", "Platform Name", "All Platforms");
  fillSel("fCategory", "Category", "All Categories");
  fillSel("fUrlType", "URL Type", "All URL Types");
  fillSel("fBrandMentioned", "Brand Mentioned", "Brand Mentioned");
  fillSel("fSchema", "Schema", "All Schema");

  // Domain filter (derived)
  const sel = document.getElementById("fDomain");
  const domains = [...new Set(allRows.map((r) => getDomain(r["URL"])).filter(Boolean))].sort();
  sel.innerHTML = `<option value="">All Domains</option>` + domains.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join("");
  sel.onchange = () => { currentPage = 1; applyFilters(); };
}

function fillSel(id, key, label) {
  const sel = document.getElementById(id);
  const vals = [...new Set(allRows.map((r) => r[key]).filter(Boolean))].sort();
  sel.innerHTML = `<option value="">${label}</option>` + vals.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
  sel.onchange = () => { currentPage = 1; applyFilters(); };
}

document.getElementById("globalSearch").addEventListener("input", () => { currentPage = 1; applyFilters(); });

document.getElementById("resetFilters").addEventListener("click", () => {
  ["fPlatform", "fCategory", "fUrlType", "fBrandMentioned", "fSchema", "fDomain"].forEach((id) => {
    document.getElementById(id).value = "";
  });
  document.getElementById("globalSearch").value = "";
  currentPage = 1;
  applyFilters();
});

document.getElementById("exportCsv").addEventListener("click", exportFilteredCsv);

function applyFilters() {
  const pf = document.getElementById("fPlatform").value;
  const cf = document.getElementById("fCategory").value;
  const uf = document.getElementById("fUrlType").value;
  const bf = document.getElementById("fBrandMentioned").value;
  const sf = document.getElementById("fSchema").value;
  const df = document.getElementById("fDomain").value;
  const q = document.getElementById("globalSearch").value.toLowerCase().trim();

  filtered = allRows.filter((r) => {
    if (pf && r["Platform Name"] !== pf) return false;
    if (cf && r["Category"] !== cf) return false;
    if (uf && r["URL Type"] !== uf) return false;
    if (bf && r["Brand Mentioned"] !== bf) return false;
    if (sf && r["Schema"] !== sf) return false;
    if (df && getDomain(r["URL"]) !== df) return false;
    if (q) {
      const h = [r["Title"], r["URL"], r["H1"], r["Description"], r["Brand"], r["Action Point"], r["Gap Opportunity"]]
        .filter(Boolean).join(" ").toLowerCase();
      if (!h.includes(q)) return false;
    }
    return true;
  });

  if (sortCol) doSort();
  renderTable();
  document.getElementById("filterCount").textContent =
    `${formatNum(filtered.length)} of ${formatNum(allRows.length)}`;
}

// Sort
document.querySelectorAll(".tbl th.srt").forEach((th) => {
  th.addEventListener("click", () => {
    const col = th.dataset.col;
    if (sortCol === col) sortDir = sortDir === "asc" ? "desc" : "asc";
    else { sortCol = col; sortDir = "asc"; }
    document.querySelectorAll(".tbl th").forEach((h) => h.classList.remove("sort-asc", "sort-desc"));
    th.classList.add(sortDir === "asc" ? "sort-asc" : "sort-desc");
    doSort();
    currentPage = 1;
    renderTable();
  });
});

function doSort() {
  filtered.sort((a, b) => {
    let va = a[sortCol] ?? "", vb = b[sortCol] ?? "";
    if (sortCol === "Mention Count") {
      va = parseInt(va) || 0; vb = parseInt(vb) || 0;
      return sortDir === "asc" ? va - vb : vb - va;
    }
    va = String(va).toLowerCase(); vb = String(vb).toLowerCase();
    if (va < vb) return sortDir === "asc" ? -1 : 1;
    if (va > vb) return sortDir === "asc" ? 1 : -1;
    return 0;
  });
}

function renderTable() {
  const tbody = document.getElementById("tableBody");
  const start = (currentPage - 1) * PAGE_SIZE;
  const page = filtered.slice(start, start + PAGE_SIZE);

  if (!page.length) {
    tbody.innerHTML = `<tr class="empty"><td colspan="11">No rows match your filters. Try resetting them.</td></tr>`;
  } else {
    tbody.innerHTML = page.map((row, i) => {
      const idx = start + i;
      const brandMentioned = row["Brand Mentioned"];
      const brandBadge = brandMentioned
        ? (isYes(brandMentioned)
            ? `<span class="badge b-green">YES</span>`
            : `<span class="badge b-red">NO</span>`)
        : `<span style="color:var(--text-dim);font-size:0.7rem;">—</span>`;

      return `
        <tr data-idx="${idx}">
          <td class="c-date">${esc(row["Date"] || "—")}</td>
          <td class="c-brand">${esc(row["Brand"] || "—")}</td>
          <td class="c-url" title="${esc(row["URL"] || "")}">${
            row["URL"]
              ? `<a href="${esc(row["URL"])}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${shortUrl(row["URL"])}</a>`
              : "—"
          }</td>
          <td class="c-title" title="${esc(row["Title"] || "")}">${esc(row["Title"] || "—")}</td>
          <td>${row["Platform Name"] ? `<span class="badge b-blue">${esc(row["Platform Name"])}</span>` : "—"}</td>
          <td>${row["Category"] ? `<span class="badge b-purple">${esc(row["Category"])}</span>` : "—"}</td>
          <td>${row["URL Type"] ? `<span class="badge b-yellow">${esc(row["URL Type"])}</span>` : "—"}</td>
          <td>${brandBadge}</td>
          <td class="c-mention">${esc(row["Mention Count"] || "0")}</td>
          <td>${row["Schema"] ? `<span class="badge b-teal">${esc(row["Schema"])}</span>` : "—"}</td>
          <td><button class="btn-row-detail" onclick="event.stopPropagation(); openDrawer(${idx})">View</button></td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll("tr").forEach((tr) => {
      tr.addEventListener("click", () => {
        const idx = parseInt(tr.dataset.idx);
        if (!isNaN(idx)) openDrawer(idx);
      });
    });
  }

  // Pager
  const total = filtered.length;
  const totalPages = Math.ceil(total / PAGE_SIZE) || 1;
  document.getElementById("pageStart").textContent = total ? formatNum(start + 1) : 0;
  document.getElementById("pageEnd").textContent = formatNum(Math.min(start + PAGE_SIZE, total));
  document.getElementById("pageTotal").textContent = formatNum(total);
  document.getElementById("pageInfo").textContent = `${currentPage} / ${totalPages}`;
  document.getElementById("prevPage").disabled = currentPage <= 1;
  document.getElementById("nextPage").disabled = currentPage >= totalPages;
}

document.getElementById("prevPage").addEventListener("click", () => {
  if (currentPage > 1) { currentPage--; renderTable(); document.querySelector(".tbl-scroll").scrollTop = 0; }
});
document.getElementById("nextPage").addEventListener("click", () => {
  if (currentPage < Math.ceil(filtered.length / PAGE_SIZE)) {
    currentPage++; renderTable(); document.querySelector(".tbl-scroll").scrollTop = 0;
  }
});

// ═══════════════════════════════════════════
// DETAIL DRAWER
// ═══════════════════════════════════════════
function openDrawer(idx) {
  const row = filtered[idx];
  if (!row) return;

  document.getElementById("drawerName").textContent = row["Title"] || row["URL"] || "Untitled";
  const body = document.getElementById("drawerBody");

  const tags = [];
  if (row["Platform Name"]) tags.push(`<span class="badge b-blue">${esc(row["Platform Name"])}</span>`);
  if (row["Category"]) tags.push(`<span class="badge b-purple">${esc(row["Category"])}</span>`);
  if (row["URL Type"]) tags.push(`<span class="badge b-yellow">${esc(row["URL Type"])}</span>`);
  if (row["Schema"]) tags.push(`<span class="badge b-teal">${esc(row["Schema"])}</span>`);
  if (row["Brand Mentioned"]) {
    tags.push(`<span class="badge ${isYes(row["Brand Mentioned"]) ? "b-green" : "b-red"}">${isYes(row["Brand Mentioned"]) ? "BRAND ✓" : "NO BRAND"}</span>`);
  }

  body.innerHTML = `
    ${section("Date", row["Date"])}
    ${section("Brand", row["Brand"])}
    ${row["URL"] ? `<div class="dr-section"><div class="dr-label">URL</div><div class="dr-val"><a href="${esc(row["URL"])}" target="_blank" rel="noopener">${esc(row["URL"])}</a></div></div>` : ""}
    ${section("Title", row["Title"])}
    ${section("H1", row["H1"])}
    ${section("Description", row["Description"])}
    ${row["Action Point"] ? `<div class="dr-section"><div class="dr-label">Action Point</div><div class="dr-val action">${esc(row["Action Point"])}</div></div>` : ""}
    ${row["Gap Opportunity"] ? `<div class="dr-section"><div class="dr-label">Gap Opportunity</div><div class="dr-val gap">${esc(row["Gap Opportunity"])}</div></div>` : ""}
    ${tags.length ? `<div class="dr-section"><div class="dr-label">Tags</div><div class="dr-tags">${tags.join("")}</div></div>` : ""}
    ${row["Mention Count"] ? `<div class="dr-section"><div class="dr-label">Mention Count</div><div class="dr-val" style="color:var(--green);font-family:'Space Mono',monospace;font-size:1.25rem;font-weight:700;">${esc(row["Mention Count"])}</div></div>` : ""}
  `;

  document.getElementById("drawer").classList.add("open");
  document.getElementById("drawerOverlay").classList.add("open");
  document.querySelectorAll(".tbl tbody tr").forEach((tr) => tr.classList.remove("active"));
  const tr = document.querySelector(`.tbl tbody tr[data-idx="${idx}"]`);
  if (tr) tr.classList.add("active");
}

function section(label, val) {
  if (!val) return "";
  return `<div class="dr-section"><div class="dr-label">${label}</div><div class="dr-val">${esc(val)}</div></div>`;
}

function closeDrawer() {
  document.getElementById("drawer").classList.remove("open");
  document.getElementById("drawerOverlay").classList.remove("open");
  document.querySelectorAll(".tbl tbody tr").forEach((tr) => tr.classList.remove("active"));
}
document.getElementById("drawerClose").addEventListener("click", closeDrawer);
document.getElementById("drawerOverlay").addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

// ═══════════════════════════════════════════
// EXPORT
// ═══════════════════════════════════════════
function exportFilteredCsv() {
  if (!filtered.length) return;
  const csv = Papa.unparse(filtered);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `topical-relevance-export-${stamp}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}