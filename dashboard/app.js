/* NYC 311 dashboard v2 — question-based screens.
   Reads window.DASHBOARD_DATA (build_dashboard_data.py) and window.EXPLORE_DATA (build_explore_data.py).
   Every number is a sum or a lookup of pre-computed exact aggregates. Medians/percentiles are only looked up
   from the exact quantile cube (never averaged or combined). */
(function () {
  "use strict";
  const D = window.DASHBOARD_DATA, X = window.EXPLORE_DATA;
  // year shown (year.js swaps the data globals before this file runs). YR.* = the dates of the shown year.
  const YR = window.YEAR || { key: "cur", y: "2025", label: "2025-11 ~ 2026-10", short: "올해", long: "올해 (2025-11 ~ 2026-10)", start: "2025-11-01", last_day: "2026-10-31",
    first_full: "2025-11-02", last_full: "2026-10-30", obs: "2026-11-11", elig30: "2026-10-12", file_date: "2026-11-12", hpd: ["2025-11-01", "2026-11-10"], partial_edges: true, hasPrev: false };
  const PREV = YR.key === "prev", BOTH = YR.key === "both";
  if (!YR.isFull) YR.isFull = d => d >= YR.first_full && d <= YR.last_full;
  if (!YR.span) YR.span = "1년";
  const FULLTXT = (YR.full_ranges || [[YR.first_full, YR.last_full]]).map(r => r.join(" ~ ")).join(", ");
  const KO = window.PROBLEM_KO || {};
  const M = D.dims.months, B = D.dims.boroughs, A = D.dims.agencies, P = D.dims.problems;
  const C = D.counts.rows;                // [m,b,a,p,focus,full_day,rc,no_addr,n]  rc: 0 resolved,1 open,2 closed_excluded
  const GA = D.groups_by_agency.rows;     // [m,b,a,p,focus,n,groups]
  const GALL = D.groups_all_agency.rows;  // [m,b,p,focus,n,groups]
  const CBS = X.cbs, CBB = X.cb_boro, CBC = X.cb_cube.rows;   // [cb,a,p,m,focus,full_day,n]
  const UNL = X.unlinked.rows;            // [b,a,p,m,focus,n]
  const WD = X.weekday.rows, HR = X.hour.rows; // [b,a,p,m,focus,dow|hour,n] FULL_DAY only
  const DL = X.delay.rows;                // [m,b,a,p,focus,elig7,nc7,elig30,nc30]
  const TOPX = X.top_addresses.rows;      // [set,a,m,p,b,key,n,groups,main_p,main_n,days,first,last,r_all,r_b]
  const FOCUS_B = B.indexOf(D.focus.borough), FOCUS_K = D.focus.address_key;
  const AG = {}; D.agencies.agencies.forEach(x => { AG[x.code] = x; });
  const BKO = { "BRONX": "브롱크스", "BROOKLYN": "브루클린", "MANHATTAN": "맨해튼", "QUEENS": "퀸스", "STATEN ISLAND": "스태튼아일랜드", "(미상)": "자치구 미상" };
  const eunNeun = w => { const c = (w || "").charCodeAt(w.length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? "은" : "는"; };
  const BAB = { "BRONX": "BX", "BROOKLYN": "BK", "MANHATTAN": "MN", "QUEENS": "QN", "STATEN ISLAND": "SI" };
  const UNK = B.indexOf("(미상)");
  const KB = B.map((_, i) => i).filter(i => i !== UNK);       // known boroughs
  const SMALL_N = 100, MIN_CELL = 200;
  const PAL = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"];
  const GRAY = "#b9b8b2";
  const BCOL = { "BRONX": PAL[0], "BROOKLYN": PAL[1], "MANHATTAN": PAL[2], "QUEENS": PAL[3], "STATEN ISLAND": PAL[4], "(미상)": GRAY };

  // ---------- lookups ----------
  const Q = new Map(); D.quantiles.rows.forEach(r => Q.set(r.slice(0, 5).join("|"), r));
  const qGet = (m, b, a, p, x) => Q.get([m, b, a, p, x ? 0 : -1].join("|"));
  const TOP = new Map(); TOPX.forEach(r => { const k = r.slice(0, 4).join("|"); if (!TOP.has(k)) TOP.set(k, []); TOP.get(k).push(r); });
  const DAYS_MD = {}; X.days_m_dow.forEach(([m, dw, n]) => { DAYS_MD[m + "|" + dw] = n; });

  // ---------- formatting ----------
  const nf = new Intl.NumberFormat("ko-KR");
  const fmtN = n => nf.format(Math.round(n));
  const pct = (a, b, d = 1) => b > 0 ? (a / b * 100).toFixed(d) + "%" : "-";
  const pctF = (a, b) => b > 0 && a > 0 && a / b < 0.001 ? (a / b < 0.0001 ? "<0.01%" : (a / b * 100).toFixed(2) + "%") : pct(a, b);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const mLabel = i => { const [y, m] = M[i].split("-"); return `${y}년 ${+m}월`; };
  const mShort = i => { const [y, m] = M[i].split("-"); return `${y.slice(2)}.${m}`; };
  const bLabel = i => BKO[B[i]] || B[i];
  const cbLabel = i => { const c = CBS[i]; return `${BKO[c.slice(3)]} ${+c.slice(0, 2)}`; };
  const cbCode = i => { const c = CBS[i]; return `${BAB[c.slice(3)]}${c.slice(0, 2)}`; };
  const aName = i => { const x = AG[A[i]]; return x && x.name_ko ? `${x.name_ko.replace(/\(.*\)$/, "")}(${A[i]})` : A[i]; };
  const aLabel = i => { const x = AG[A[i]]; return x && x.name_ko ? `${x.name_ko}(${A[i]})` : A[i]; };
  const aShort = aName;
  const aMission = i => { const x = AG[A[i]]; if (!x || !x.mission_ko) return ""; const s = x.mission_ko.split(/(?<=[.다])\s/)[0]; return s; };
  const pLabel = i => KO[P[i]] ? `${KO[P[i]]} (${P[i]})` : P[i];
  const pShort = i => KO[P[i]] || P[i];
  function fmtH(h) {
    if (h == null) return "-";
    if (h < 1) return `${Math.round(h * 60)}분`;
    if (h < 48) return `${h.toFixed(1)}시간`;
    return `${fmtN(h)}시간 <small>(약 ${(h / 24).toFixed(h < 240 ? 1 : 0)}일)</small>`;
  }
  const fmtHtxt = h => fmtH(h).replace(/<[^>]+>/g, "");
  const per100 = (a, b) => b > 0 ? `100건 중 ${(a / b * 100).toFixed(1)}건` : "-";

  // ---------- state + URL ----------
  const VIEWS = ["story", "proposal", "where", "when", "places", "time", "more", "about"];
  const EXPLORE = ["where", "when", "places", "time", "more"];   // the four analysis screens + extra, under 「직접 찾아보기」 (2026-12-01)
  let lastExplore = "where";
  const FILTERED = ["where", "when", "places", "time"];
  const st = { v: "story", b: -1, cd: -1, a: -1, p: -1, m: -1, x: 0 };
  const $ = id => document.getElementById(id);
  function toHash() {
    const q = new URLSearchParams();
    if (st.b >= 0) q.set("b", B[st.b]); if (st.cd >= 0) q.set("cd", CBS[st.cd]); if (st.a >= 0) q.set("a", A[st.a]);
    if (st.p >= 0) q.set("p", P[st.p]); if (st.m >= 0) q.set("m", M[st.m]); if (st.x) q.set("x", "1");
    if (YR.key !== "cur") q.set("y", YR.y);
    const s = q.toString(); return "#" + st.v + (s ? "?" + s : "");
  }
  const EMBED = !!window.STREAMLIT_EMBED;   // running inside the Streamlit wrapper (srcdoc iframe)
  function parentBase() { try { const l = window.parent.location; return l.origin + l.pathname.replace(/\/[^/]*$/, ""); } catch (e) { return ""; } }
  function shareUrl() {
    if (!EMBED) return location.href.split("#")[0] + toHash();
    try { const l = window.parent.location; return l.origin + l.pathname + "?s=" + encodeURIComponent(toHash().slice(1)); } catch (e) { return toHash(); }
  }
  function fixLinks(root) {   // report links -> the Streamlit reports page when embedded
    if (!EMBED) return;
    (root || document).querySelectorAll('a[href^="../reports/"]').forEach(a => {
      const name = a.getAttribute("href").replace("../reports/", "").replace(/\.md$/, "");
      a.setAttribute("href", `${parentBase()}/reports?r=${encodeURIComponent(name)}`); a.setAttribute("target", "_blank");
    });
  }
  function fromHash() {
    let raw = location.hash.slice(1);
    if (!raw && EMBED && window.INITIAL_STATE) raw = window.INITIAL_STATE;
    const h = decodeURIComponent(raw); const [v, qs] = h.split("?");
    const q = new URLSearchParams(qs || "");
    const ix = (arr, k) => q.has(k) ? arr.indexOf(q.get(k)) : -1;
    const yk = q.get("y") === "2024" ? "prev" : q.get("y") === "both" ? "both" : "cur";
    if (location.hash && yk !== YR.key) { switchYear(yk, h); return; }
    Object.assign(st, { v: VIEWS.includes(v) ? v : "story", b: ix(B, "b"), cd: ix(CBS, "cd"), a: ix(A, "a"), p: ix(P, "p"), m: ix(M, "m"), x: q.get("x") === "1" ? 1 : 0 });
    if (st.cd >= 0) st.b = CBB[st.cd];
  }
  // Year change = reload with the new year in the address (all data and screens start again for that year).
  // Conditions are kept by name; a type or agency that does not exist in the other year is dropped there.
  function switchYear(key, stateStr) {
    if (window.YEAR && window.YEAR.remember) window.YEAR.remember(key);
    const raw = stateStr != null ? stateStr : toHash().slice(1);
    const [v, qs] = raw.split("?"); const q = new URLSearchParams(qs || "");
    if (key === "prev") q.set("y", "2024"); else if (key === "both") q.set("y", "both"); else q.delete("y");
    const s = q.toString(), h = "#" + (v || "story") + (s ? "?" + s : "");
    if (EMBED) {
      try { const l = window.parent.location; window.parent.history.replaceState(null, "", l.origin + l.pathname + "?s=" + encodeURIComponent(h.slice(1))); window.parent.location.reload(); return; }
      catch (e) { location.reload(); return; }
    }
    try { history.replaceState(null, "", h); } catch (e) { location.hash = h; }
    location.reload();
  }

  // ---------- aggregation ----------
  const sum = (rows, f) => rows.reduce((t, r) => t + (f ? f(r) : r[8]), 0);
  function cRows(s, skipX) {
    return C.filter(r => (s.m < 0 || r[0] === s.m) && (s.b < 0 || r[1] === s.b) && (s.a < 0 || r[2] === s.a)
      && (s.p < 0 || r[3] === s.p) && (skipX || !s.x || r[4] === 0));
  }
  function cbRows(s) {  // community-board cube with the record filters (a, p, m, x); region applied by caller
    return CBC.filter(r => (s.m < 0 || r[3] === s.m) && (s.a < 0 || r[1] === s.a) && (s.p < 0 || r[2] === s.p) && (!s.x || r[4] === 0));
  }
  function gRows(s) {
    if (s.a >= 0) return GA.filter(r => (s.m < 0 || r[0] === s.m) && (s.b < 0 || r[1] === s.b) && r[2] === s.a
      && (s.p < 0 || r[3] === s.p) && (!s.x || r[4] === 0)).map(r => ({ p: r[3], n: r[5], g: r[6] }));
    return GALL.filter(r => (s.m < 0 || r[0] === s.m) && (s.b < 0 || r[1] === s.b) && (s.p < 0 || r[2] === s.p)
      && (!s.x || r[3] === 0)).map(r => ({ p: r[2], n: r[4], g: r[5] }));
  }
  const fltBAPMX = (s, bI, aI, pI, mI, xI) => r => (s.b < 0 || r[bI] === s.b) && (s.a < 0 || r[aI] === s.a) && (s.p < 0 || r[pI] === s.p) && (s.m < 0 || r[mI] === s.m) && (!s.x || r[xI] === 0);
  const noRegion = s => Object.assign({}, s, { b: -1, cd: -1 });

  // ---------- tooltip ----------
  const tip = $("tip");
  document.addEventListener("mousemove", e => {
    const t = e.target.closest && e.target.closest("[data-tip]");
    if (!t) { tip.hidden = true; return; }
    tip.innerHTML = t.getAttribute("data-tip"); tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight; let x = e.clientX + 14, y = e.clientY + 14;
    if (x + w > window.innerWidth - 8) x = e.clientX - w - 14; if (y + h > window.innerHeight - 8) y = e.clientY - h - 14;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  });

  // ---------- charts ----------
  let W = 640;
  const setW = opt => { W = Math.max(300, Math.round(opt.w || 640)); };
  const wOf = id => ($(id) && $(id).clientWidth) || 640;
  function textW(s) { let w = 0; for (const ch of s) w += /[ㄱ-힝]/.test(ch) ? 12 : 6.8; return w; }
  function clip(s, px) { if (textW(s) <= px) return s; let o = ""; for (const ch of s) { if (textW(o + ch + "…") > px) break; o += ch; } return o + "…"; }
  const emptyBox = (msg, unsup) => `<div class="empty${unsup ? " unsup" : ""}">${msg}</div>`;
  const NO_DATA = "해당 조건의 데이터 없음";
  function hbars(items, opt) {
    setW(opt);
    const series = opt.series || [{ key: "value", color: "var(--s1)" }];
    const labelW = Math.min(opt.labelW || 210, W * (W < 480 ? 0.34 : 0.42)), valW = Math.min(opt.valW || 120, W * (W < 480 ? 0.26 : 0.32)), barH = 13, gap = 3;
    const rowH = series.length * (barH + gap) + 9, top = 4, H = top + items.length * rowH + 4;
    const max = opt.max || Math.max(1e-9, ...items.flatMap(it => series.map(s => it[s.key] || 0)));
    const plotW = W - labelW - valW; let g = "";
    items.forEach((it, i) => {
      const y0 = top + i * rowH;
      g += `<text class="lab" x="${labelW - 8}" y="${y0 + rowH / 2}" text-anchor="end" dominant-baseline="middle"${it.hl ? ' font-weight="700"' : ""}>${esc(clip(it.label, labelW - 12))}</text>`;
      series.forEach((s, j) => {
        const v = it[s.key] || 0, w = Math.max(v > 0 ? 1.5 : 0, v / max * plotW), y = y0 + 4 + j * (barH + gap);
        g += `<rect x="${labelW}" y="${y}" width="${w}" height="${barH}" rx="3" fill="${it.dim ? "var(--dim)" : (it.color && j === 0 ? it.color : s.color)}"/>`;
        const t = W < 480 && it[s.key + "Short"] != null ? it[s.key + "Short"] : it[s.key + "Text"] != null ? it[s.key + "Text"] : fmtN(v);
        g += `<text class="val" x="${labelW + w + 5}" y="${y + barH / 2}" dominant-baseline="middle">${esc(clip(String(t), W - labelW - w - 8))}</text>`;
      });
      g += `<rect class="hit" x="0" y="${y0}" width="${W}" height="${rowH}" data-tip="${esc(it.tip || it.label)}"${it.attr || ""}/>`;
    });
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.aria || "")}">${g}</svg>`;
  }
  function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p; return 10 * p; }
  function vbars(items, opt) {
    setW(opt);
    const H = opt.h || 230, left = 52, right = 8, top = 22, bottom = 34, plotW = W - left - right, plotH = H - top - bottom;
    const nice = niceMax(Math.max(1e-9, ...items.map(it => it.value))), step = plotW / Math.max(items.length, 1); let g = "";
    for (let k = 0; k <= 4; k++) { const v = nice * k / 4, y = top + plotH - v / nice * plotH;
      g += `<line class="gridl" x1="${left}" x2="${W - right}" y1="${y}" y2="${y}"/><text x="${left - 6}" y="${y}" text-anchor="end" dominant-baseline="middle">${opt.fmtAxis ? opt.fmtAxis(v) : fmtN(v)}</text>`; }
    const bw = Math.min(34, step * 0.62);
    items.forEach((it, i) => {
      const x = left + i * step + (step - bw) / 2, h = it.value / nice * plotH, y = top + plotH - h;
      g += `<rect x="${x}" y="${y}" width="${bw}" height="${Math.max(h, it.value > 0 ? 1.5 : 0)}" rx="3" fill="${it.color || "var(--s1)"}"/>`;
      if (opt.labels && W / items.length > 34) g += `<text class="val" x="${x + bw / 2}" y="${y - 5}" text-anchor="middle" font-size="12">${esc(it.valueText || fmtN(it.value))}</text>`;
      g += `<text x="${x + bw / 2}" y="${H - bottom + 16}" text-anchor="middle">${esc(it.label)}</text>`;
      g += `<rect class="hit" x="${left + i * step}" y="${top}" width="${step}" height="${plotH + bottom}" data-tip="${esc(it.tip)}"/>`;
    });
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.aria || "")}">${g}</svg>`;
  }
  // diverging bars around a baseline of 0 (2026-12-01): items = [{label, pct, color, text, tip}], pct = % above/below average.
  // opt.overlay = optional array of pct drawn as a dashed comparison line (e.g. all reports).
  function devBars(items, opt) {
    setW(opt);
    const H = opt.h || 220, left = 52, right = 8, top = 22, bottom = 30, plotW = W - left - right, plotH = H - top - bottom;
    const vals = items.map(it => it.pct).concat((opt.overlay || []).filter(v => v != null));
    const m = niceMax(Math.max(5, ...vals.map(v => Math.abs(v)))), Y = v => top + plotH / 2 - v / m * (plotH / 2);
    const step = plotW / Math.max(items.length, 1), bw = Math.min(34, step * 0.62); let g = "";
    [-m, -m / 2, 0, m / 2, m].forEach(v => {
      g += `<line class="gridl" x1="${left}" x2="${W - right}" y1="${Y(v)}" y2="${Y(v)}"${v === 0 ? ' stroke="var(--muted)"' : ""}/>` +
        `<text x="${left - 6}" y="${Y(v)}" text-anchor="end" dominant-baseline="middle">${v === 0 ? "평균" : (v > 0 ? "+" : "") + (Number.isInteger(v) ? v : v.toFixed(1)) + "%"}</text>`; });
    items.forEach((it, i) => {
      const x = left + i * step + (step - bw) / 2, y0 = Y(0), y1 = Y(it.pct), y = Math.min(y0, y1), h = Math.max(Math.abs(y1 - y0), it.pct ? 1.5 : 0);
      g += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" rx="3" fill="${it.color || "var(--s1)"}"/>`;
      if (W / items.length > 34) g += `<text class="val" x="${x + bw / 2}" y="${it.pct >= 0 ? y - 5 : y + h + 12}" text-anchor="middle" font-size="12"${it.bold ? ' font-weight="700"' : ""}>${esc(it.text != null ? it.text : (it.pct > 0 ? "+" : "") + Math.round(it.pct) + "%")}</text>`;
      if (i % Math.ceil(40 / step) === 0) g += `<text x="${x + bw / 2}" y="${H - bottom + 18}" text-anchor="middle">${esc(it.label)}</text>`;
      g += `<rect class="hit" x="${left + i * step}" y="${top}" width="${step}" height="${plotH + bottom}" data-tip="${esc(it.tip || "")}"/>`;
    });
    if (opt.overlay) {
      const pts = opt.overlay.map((v, i) => v == null ? null : `${(left + i * step + step / 2).toFixed(1)},${Y(v).toFixed(1)}`).filter(Boolean).join(" ");
      g += `<polyline points="${pts}" fill="none" stroke="var(--ink2)" stroke-width="1.5" stroke-dasharray="4 3" pointer-events="none"/>`;
      opt.overlay.forEach((v, i) => { if (v != null) g += `<circle cx="${left + i * step + step / 2}" cy="${Y(v)}" r="2.5" fill="var(--ink2)" pointer-events="none"/>`; });
    }
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.aria || "")}">${g}</svg>`;
  }
  // multi-line chart: series = [{name,color,values,dash}] ; labels = x labels
  function lines(labels, series, opt) {
    setW(opt);
    const H = opt.h || 220, left = 48, right = 10, top = 14, bottom = 30, plotW = W - left - right, plotH = H - top - bottom;
    const all = series.flatMap(s => s.values.filter(v => v != null));
    const lo = opt.min != null ? opt.min : 0, hi = niceMax(Math.max(...all, opt.minHi || 0));
    const X = i => left + (labels.length === 1 ? plotW / 2 : i / (labels.length - 1) * plotW), Y = v => top + plotH - (v - lo) / (hi - lo) * plotH;
    let g = "";
    for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, y = Y(v);
      g += `<line class="gridl" x1="${left}" x2="${W - right}" y1="${y}" y2="${y}"/><text x="${left - 6}" y="${y}" text-anchor="end" dominant-baseline="middle">${opt.fmtAxis ? opt.fmtAxis(v) : fmtN(v)}</text>`; }
    if (opt.ref != null) g += `<line x1="${left}" x2="${W - right}" y1="${Y(opt.ref)}" y2="${Y(opt.ref)}" stroke="var(--muted)" stroke-dasharray="3 3"/>`;
    const every = Math.ceil(labels.length / Math.max(2, Math.floor(plotW / 46)));
    labels.forEach((l, i) => { if (i % every === 0) g += `<text x="${X(i)}" y="${H - bottom + 16}" text-anchor="middle">${esc(l)}</text>`; });
    (opt.marks || []).forEach(i => { g += `<rect x="${X(i) - 3}" y="${top}" width="6" height="${plotH}" fill="var(--accent-bg)"/>`; });
    series.forEach(s => {
      const pts = s.values.map((v, i) => v == null ? null : `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).filter(Boolean).join(" ");
      g += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2"${s.dash ? ' stroke-dasharray="5 4"' : ""}/>`;
      if (labels.length <= 31) s.values.forEach((v, i) => { if (v != null) g += `<circle cx="${X(i)}" cy="${Y(v)}" r="3" fill="${s.color}"/>`; });
    });
    if (opt.tips) { const sw = plotW / Math.max(1, labels.length - 1);
      labels.forEach((l, i) => { g += `<rect class="hit" x="${X(i) - sw / 2}" y="${top}" width="${sw}" height="${plotH}" data-tip="${esc(opt.tips(i))}"/>`; }); }
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.aria || "")}">${g}</svg>`;
  }
  function dotLog(items, opt) {
    setW(opt);
    const labelW = Math.min(190, W * 0.3), right = Math.min(215, W * 0.3), top = 26, rowH = 24, H = top + items.length * rowH + 8;
    const lo = 0.1, hi = Math.max(1000, ...items.map(it => it.p90 || 0)) * 1.3, plotW = W - labelW - right;
    const Xs = h => labelW + (Math.log10(Math.max(h, lo)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) * plotW; let g = "";
    [[0.1, "6분"], [1, "1시간"], [24, "1일"], [168, "1주"], [720, "30일"], [2400, "100일"], [8760, "1년"]].forEach(([h, t]) => {
      if (h > hi || (W < 560 && (h === 168 || h === 0.1))) return; g += `<line class="gridl" x1="${Xs(h)}" x2="${Xs(h)}" y1="${top - 4}" y2="${H - 6}"/><text x="${Xs(h)}" y="${top - 10}" text-anchor="middle" font-size="12">${t}</text>`; });
    items.forEach((it, i) => {
      const y = top + i * rowH + rowH / 2, col = it.small ? "var(--dim)" : "var(--s1)";
      g += `<text class="lab" x="${labelW - 8}" y="${y}" text-anchor="end" dominant-baseline="middle"${it.hl ? ' font-weight="700"' : ""}>${esc(clip(it.label, labelW - 12))}</text>`;
      g += `<line x1="${Xs(it.med)}" x2="${Xs(it.p90)}" y1="${y}" y2="${y}" stroke="${col}" stroke-width="2" opacity="0.45"/>`;
      g += `<line x1="${Xs(it.p90)}" x2="${Xs(it.p90)}" y1="${y - 7}" y2="${y + 7}" stroke="${it.small ? "var(--dim)" : "var(--s2)"}" stroke-width="3" stroke-linecap="round"/>`;
      g += `<circle cx="${Xs(it.med)}" cy="${y}" r="5.5" fill="${col}" stroke="var(--surface)" stroke-width="2"/>`;
      g += `<text class="val" x="${W - right + 8}" y="${y}" dominant-baseline="middle" font-size="12">${esc(clip(W < 560 ? it.sideShort : it.side, right - 10))}</text>`;
      g += `<rect class="hit" x="0" y="${y - rowH / 2}" width="${W}" height="${rowH}" data-tip="${esc(it.tip)}"${it.attr || ""}/>`;
    });
    return `<div class="legend"><span><i style="background:var(--s1);border-radius:50%"></i>절반이 종료 기록 (중앙값)</span><span><i style="background:var(--s2);width:4px"></i>90%가 종료 기록 (90백분위수)</span><span><i style="background:var(--dim)"></i>종료 건 ${SMALL_N}건 미만 (참고만)</span><span>가로축: 로그 눈금</span></div>` +
      `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.aria || "")}">${g}</svg>`;
  }
  // log-scale dumbbell (2026-12-01): two times per row, a (hollow) -> b (filled). items = [{label, a, b, side, sideShort, tip, attr, hl}]
  function dumbLog(items, opt) {
    setW(opt);
    const labelW = Math.min(190, W * 0.3), right = Math.min(200, W * 0.28), top = 26, rowH = 24, H = top + items.length * rowH + 8;
    const lo = 0.1, hi = Math.max(1000, ...items.flatMap(it => [it.a || 0, it.b || 0])) * 1.3, plotW = W - labelW - right;
    const Xs = h => labelW + (Math.log10(Math.max(h, lo)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) * plotW; let g = "";
    [[0.1, "6분"], [1, "1시간"], [24, "1일"], [168, "1주"], [720, "30일"], [2400, "100일"], [8760, "1년"]].forEach(([h, t]) => {
      if (h > hi || (W < 560 && (h === 168 || h === 0.1))) return; g += `<line class="gridl" x1="${Xs(h)}" x2="${Xs(h)}" y1="${top - 4}" y2="${H - 6}"/><text x="${Xs(h)}" y="${top - 10}" text-anchor="middle" font-size="12">${t}</text>`; });
    items.forEach((it, i) => {
      const y = top + i * rowH + rowH / 2, far = it.b != null && it.a != null && it.b / Math.max(it.a, 1e-9) >= 1.5;
      g += `<text class="lab" x="${labelW - 8}" y="${y}" text-anchor="end" dominant-baseline="middle"${it.hl ? ' font-weight="700"' : ""}>${esc(clip(it.label, labelW - 12))}</text>`;
      if (it.a != null && it.b != null) g += `<line x1="${Xs(it.a)}" x2="${Xs(it.b)}" y1="${y}" y2="${y}" stroke="${far ? "var(--s2)" : "var(--dim)"}" stroke-width="${far ? 3 : 2}"/>`;
      if (it.a != null) g += `<circle cx="${Xs(it.a)}" cy="${y}" r="5" fill="var(--surface)" stroke="var(--muted)" stroke-width="2"/>`;
      if (it.b != null) g += `<circle cx="${Xs(it.b)}" cy="${y}" r="5.5" fill="var(--s1)" stroke="var(--surface)" stroke-width="2"/>`;
      g += `<text class="val" x="${W - right + 8}" y="${y}" dominant-baseline="middle" font-size="12"${far ? ' font-weight="700"' : ""}>${esc(clip(W < 560 ? (it.sideShort || "") : (it.side || ""), right - 10))}</text>`;
      g += `<rect class="hit" x="0" y="${y - rowH / 2}" width="${W}" height="${rowH}" data-tip="${esc(it.tip || "")}"${it.attr || ""}/>`;
    });
    return `<div class="legend"><span><i style="background:var(--surface);border:2px solid var(--muted);border-radius:50%;box-sizing:border-box"></i>${opt.aName}</span><span><i style="background:var(--s1);border-radius:50%"></i>${opt.bName}</span><span><i style="background:var(--s2);height:3px"></i>${opt.farName || "두 값이 1.5배 이상 차이"}</span></div>` +
      `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.aria || "")}">${g}</svg>`;
  }
  // range plot (2026-12-01): one estimate per row with the range it moved through under other checks, around a zero / x1 line.
  // items = [{label, v, lo, hi, ref, color, side, sideShort, tip, attr, hl}]; ref = optional hollow marker (e.g. the unadjusted value).
  // opt.log = ratio scale centred on x1 (else linear, centred on 0); opt.fmt = tick text; opt.leftText / rightText = what each side means.
  function rangePlot(items, opt) {
    setW(opt);
    const labelW = Math.min(170, W * 0.3), right = Math.min(200, W * 0.3), top = 44, rowH = 26, H = top + items.length * rowH + 8, plotW = W - labelW - right;
    const tf = v => opt.log ? Math.log(v) : v, vals = items.flatMap(it => [it.v, it.lo, it.hi, it.ref]).filter(v => v != null).map(v => Math.abs(tf(v)));
    let m = Math.max(...vals, opt.log ? Math.log(1.2) : 1) * 1.15; if (!opt.log) m = niceMax(m);
    const X = v => labelW + plotW / 2 + tf(v) / m * (plotW / 2); let g = "";
    const narrow = W < 560; // phones: fewer ticks and short side captions so nothing collides
    const ticks = opt.log ? (narrow ? [0.5, 1, 2] : [1 / 3, 0.5, 2 / 3, 0.8, 1, 1.25, 1.5, 2, 3]).filter(v => Math.abs(Math.log(v)) <= m) : narrow ? [-m, 0, m] : [-m, -m / 2, 0, m / 2, m];
    ticks.forEach(v => { const c = opt.log ? v === 1 : v === 0;
      g += `<line class="gridl" x1="${X(v)}" x2="${X(v)}" y1="${top - 6}" y2="${H - 6}"${c ? ' stroke="var(--muted)" stroke-width="1.5"' : ""}/>` +
        `<text x="${X(v)}" y="${top - 12}" text-anchor="middle" font-size="12"${c ? ' font-weight="700"' : ""}>${opt.fmt(v)}</text>`; });
    const lt = narrow ? opt.leftShort : opt.leftText, rt = narrow ? opt.rightShort : opt.rightText;
    if (lt) g += `<text x="${labelW}" y="12" font-size="12" fill="var(--muted)">${esc(lt)}</text>`;
    if (rt) g += `<text x="${labelW + plotW}" y="12" text-anchor="end" font-size="12" fill="var(--muted)">${esc(rt)}</text>`;
    items.forEach((it, i) => {
      const y = top + i * rowH + rowH / 2, col = it.color || "var(--s1)";
      g += `<text class="lab" x="${labelW - 8}" y="${y}" text-anchor="end" dominant-baseline="middle"${it.hl ? ' font-weight="700"' : ""}>${esc(clip(it.label, labelW - 12))}</text>`;
      if (it.ref != null) g += `<line x1="${X(it.ref)}" x2="${X(it.v)}" y1="${y}" y2="${y}" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 3"/>` +
        `<circle cx="${X(it.ref)}" cy="${y}" r="5" fill="var(--surface)" stroke="var(--muted)" stroke-width="2"/>`;
      if (it.lo != null && it.hi != null) g += `<line x1="${X(it.lo)}" x2="${X(it.hi)}" y1="${y}" y2="${y}" stroke="${col}" stroke-width="6" stroke-linecap="round" opacity="0.3"/>`;
      g += `<circle cx="${X(it.v)}" cy="${y}" r="6" fill="${col}" stroke="var(--surface)" stroke-width="2"/>`;
      g += `<text class="val" x="${W - right + 8}" y="${y}" dominant-baseline="middle" font-size="12"${it.hl ? ' font-weight="700"' : ""}>${esc(clip(W < 560 ? (it.sideShort || "") : (it.side || ""), right - 10))}</text>`;
      g += `<rect class="hit" x="0" y="${y - rowH / 2}" width="${W}" height="${rowH}" data-tip="${esc(it.tip || "")}"${it.attr || ""}/>`;
    });
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.aria || "")}">${g}</svg>`;
  }
  function table(head, rows, opt = {}) {
    const num = opt.num || [];
    let h = `<div class="tscroll"><table><thead><tr>${head.map((x, i) => `<th${num.includes(i) ? ' class="num"' : ""}>${x}</th>`).join("")}</tr></thead><tbody>`;
    rows.forEach(r => { const cls = r.cls ? ` class="${r.cls}"` : ""; h += `<tr${cls}${r.attr || ""}>${(r.cells || r).map((x, i) => `<td${num.includes(i) ? ' class="num"' : ""}>${x}</td>`).join("")}</tr>`; });
    return h + "</tbody></table></div>";
  }
  const details = (title, inner, cls = "tbl") => `<details class="${cls}"><summary>${title}</summary>${inner}</details>`;
  const legend = items => `<div class="legend">${items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join("")}</div>`;
  // relative share colour: log2 scale clipped to 0.25..4, blue (lower) - grey - red (higher)
  function lqColor(v) {
    if (v == null || !isFinite(v)) return "#f3f3f0";
    const z = Math.max(-2, Math.min(2, Math.log2(Math.max(v, 1e-6)))) / 2;
    const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
    const c = z >= 0 ? mix([243, 243, 240], [227, 73, 72], z) : mix([243, 243, 240], [42, 120, 214], -z);
    return `rgb(${c.join(",")})`;
  }
  const lqTxt = v => v == null || !isFinite(v) ? "-" : (v >= 10 ? `×${v.toFixed(0)}` : `×${v.toFixed(1)}`);

  // card: question title, one sentence, unit/comparison, condition/denominator, body, reading, criteria
  // 2026-12-01: answer first. The first sentence of a card's 「확인된 사실」 becomes its headline and the question moves above it
  // as a small label; the rest of the read block stays where it was. Cards without a confirmed finding keep the question as title.
  function splitAnswer(read) {
    if (!read) return null;
    const i = read.indexOf(T.f); if (i < 0) return null;
    const s0 = i + T.f.length, nx = read.indexOf('<span class="tag', s0), e0 = nx < 0 ? read.length : nx;
    const seg = read.slice(s0, e0), m = seg.match(/^\s*([\s\S]*?(?:다|요)\.)(?=\s|$)/);
    const plain = m ? m[1].replace(/<[^>]+>/g, "").trim() : "";
    if (plain.length < 8 || plain.length > 110) return null; // a headline has to read in one glance; long findings stay in the read box
    const rest = seg.slice(m[0].length).trim();
    return { ans: m[1].trim(), read: (read.slice(0, i) + (rest ? T.f + rest + " " : "") + read.slice(e0)).trim() };
  }
  function card(o) {
    const sp = splitAnswer(o.read), read = sp ? sp.read : o.read;
    const head = sp ? `<span class="cqq">${o.q}</span><span class="cq ans">${T.f}${sp.ans}</span>` : `<span class="cq">${o.q}</span>`;
    // 2026-12-01: a folded card shows only its headline, so its first caution sentence travels with it (visible only while folded)
    let warn = ""; const wi = read ? read.indexOf(T.w) : -1;
    if (wi >= 0) { const s0 = wi + T.w.length, nx = read.indexOf('<span class="tag', s0), seg = read.slice(s0, nx < 0 ? read.length : nx).replace(/<[^>]+>/g, "").trim(), m = seg.match(/^[\s\S]*?(?:다|요)\./);
      warn = (m ? m[0] : seg).trim(); if (warn.length > 120) warn = warn.slice(0, 118) + "…"; }
    const foldWarn = warn ? `<span class="foldwarn"><b>주의</b> ${warn}</span>` : "";
    return `<figure class="card${o.cls ? " " + o.cls : ""}"${o.id ? ` id="${o.id}"` : ""}>
      <figcaption>${head}${foldWarn}${o.what ? `<span class="what">${o.what}</span>` : ""}</figcaption>
      ${o.meta ? `<div class="meta">${o.meta}</div>` : ""}
      <div class="cbody">${o.body}</div>
      ${read ? `<div class="read">${read}</div>` : ""}
      ${o.more ? details("자세한 기준 보기", `<div class="morebox">${o.more}</div>`, "readmore") : ""}
      ${o.next ? `<div class="next">${o.next}</div>` : ""}</figure>`;
  }
  const meta = (unit, cmp, cond) => [unit && `<span><b>단위</b> ${unit}</span>`, cmp && `<span><b>비교</b> ${cmp}</span>`, cond && `<span><b>대상</b> ${cond}</span>`].filter(Boolean).join("");
  const goBtn = (v, txt) => `<button class="gobtn" data-goto="${v}">${txt} →</button>`;
  const T = { f: '<span class="tag fact">확인된 사실</span>', m: '<span class="tag maybe">가능한 설명</span>', c: '<span class="tag check">추가 확인 필요</span>', w: '<span class="tag warn">주의</span>' };
  // interpretation sentences written from this year's results: shown as is for this year, replaced for the previous year
  const CURTXT = s => PREV || BOTH ? `${T.c}이 카드의 해석 문장은 올해(2025-11 ~ 2026-10) 결과로 쓴 것이라 ${YR.short} 화면에서는 보여 주지 않습니다. ${YR.short} 값은 위 표·그래프에서 직접 확인하세요. 두 해의 차이는 따로 검증하지 않았습니다.` : s;
  const help = (key, txt = "?") => `<button class="hbtn" data-help="${key}" title="용어 설명 보기" aria-label="용어 설명">${txt}</button>`;

  // ---------- filter bar ----------
  function opt(v, t, extra = "") { return `<option value="${v}"${extra}>${esc(t)}</option>`; }
  function fillFilters() {
    $("f-b").innerHTML = opt(-1, "전체 (5개 자치구)") + KB.map(i => opt(i, bLabel(i))).join("");
    const cbs = st.b >= 0 ? CBS.map((_, i) => i).filter(i => CBB[i] === st.b) : [];
    $("f-cd").innerHTML = opt(-1, st.b >= 0 ? `${bLabel(st.b)} 전체` : "자치구를 먼저 고르세요") + cbs.map(i => opt(i, `${cbLabel(i)} (${cbCode(i)})`)).join("");
    $("f-cd").disabled = st.b < 0;
    $("f-a").innerHTML = opt(-1, "전체 기관") + A.map((a, i) => opt(i, aName(i))).join("");
    $("f-m").innerHTML = opt(-1, `${BOTH ? "두 해" : "1년"} 전체 (${YR.label})`) + M.map((m, i) => opt(i, mLabel(i) + (i === 0 || i === M.length - 1 || (BOTH && M[i] === "2025-11") ? (PREV ? " (첫날·끝날 제외)" : " (일부만 수집)") : ""))).join("");
    const allowed = new Map();
    C.forEach(r => { if (st.a < 0 || r[2] === st.a) allowed.set(r[3], (allowed.get(r[3]) || 0) + r[8]); });
    if (st.p >= 0 && !allowed.has(st.p)) st.p = -1;
    const list = [...allowed.keys()].sort((x, y) => allowed.get(y) - allowed.get(x) || (P[x] < P[y] ? -1 : 1));
    $("f-p").innerHTML = opt(-1, `전체 유형 (${list.length}개)`) + list.map(i => opt(i, `${pLabel(i)} · ${fmtN(allowed.get(i))}건`)).join("");
    $("f-b").value = st.b; $("f-cd").value = st.cd; $("f-a").value = st.a; $("f-p").value = st.p; $("f-m").value = st.m; $("f-x").value = st.x;
    ["b", "cd", "a", "p", "m", "x"].forEach(k => $("f-" + k).classList.toggle("set", st[k] !== (k === "x" ? 0 : -1)));
  }
  function stateText() {
    const reg = st.cd >= 0 ? `${cbLabel(st.cd)} (${cbCode(st.cd)})` : st.b >= 0 ? bLabel(st.b) : "뉴욕시 전체";
    return [`지역 <b>${esc(reg)}</b>`, `유형 <b>${st.p < 0 ? "전체" : esc(pShort(st.p))}</b>`, `기관 <b>${st.a < 0 ? "전체" : esc(aName(st.a))}</b>`,
      `기간 <b>${st.m < 0 ? "12개월" : mLabel(st.m)}</b>`, `집중 주소 <b>${st.x ? "제외" : "포함"}</b>`].join(" · ");
  }
  // ---------- compact filter UI (2026-12-01) ----------
  // three everyday filters stay visible; region detail, agency and focus address sit under 「조건 더 보기」 with a count when any is set.
  function filterSummary() {
    const reg = st.cd >= 0 ? cbLabel(st.cd) : st.b >= 0 ? bLabel(st.b) : "뉴욕시 전체";
    const adv = (st.cd >= 0) + (st.a >= 0) + (st.x ? 1 : 0);
    return [PREV || BOTH ? YR.short : "", reg, st.p < 0 ? "모든 유형" : pShort(st.p), st.m < 0 ? "12개월" : mLabel(st.m), adv ? `추가 조건 ${adv}개` : ""].filter(Boolean).join(" · ");
  }
  function updFilterUi() {
    const adv = (st.cd >= 0) + (st.a >= 0) + (st.x ? 1 : 0);
    const n = $("f-more-n"); if (n) { n.textContent = adv ? `${adv}개 적용 중` : ""; n.closest("details").classList.toggle("on", !!adv); }
    const s = esc(filterSummary());
    if ($("f-sum")) $("f-sum").innerHTML = s;
    if ($("fmini-t")) $("fmini-t").innerHTML = `<b>조건</b> ${s}`;
  }
  (() => {
    const tg = $("f-toggle"), f = $("filters");
    if (tg) tg.addEventListener("click", () => { const o = !f.classList.contains("open"); f.classList.toggle("open", o); tg.setAttribute("aria-expanded", String(o)); });
    const go = $("fmini-go");
    if (go) go.addEventListener("click", () => { window.scrollTo({ top: 0, behavior: "smooth" }); f.classList.add("open"); if (tg) tg.setAttribute("aria-expanded", "true"); });
    // past ~120px the header drops its second line, and once the filter bar is out of sight a one-line summary takes its place
    const onScroll = () => { (() => {   // runs on every scroll event: two class toggles and one rect read, no frame scheduling (rAF pauses in hidden tabs)
      const y = window.scrollY, c = document.body.classList.contains("compact");   // hysteresis so the shrinking header cannot flicker
      if (!c && y > 140) document.body.classList.add("compact"); else if (c && y < 60) document.body.classList.remove("compact");
      const r = f.getBoundingClientRect(), hdr = document.querySelector("header.top");
      $("fmini").hidden = f.hidden || r.bottom > (hdr ? hdr.getBoundingClientRect().bottom : 0) + 4;
    })(); };
    window.addEventListener("scroll", onScroll, { passive: true }); window.addEventListener("resize", onScroll);
    window.__fOnScroll = onScroll;
  })();
  // per-view support: 'ok' | 'part' (with note) | 'no' (with note)
  const SUPPORT = {
    where: { cd: ["ok"], a: ["ok", "기관을 고르면 그 기관 신고만으로 비중을 계산"], p: ["ok", "선택 유형을 강조"], m: ["ok"], x: ["ok"] },
    when: { cd: ["part", "세부 지역은 월별 그래프만"], a: ["part", "일별 그래프는 기관 조건 미지원"], p: ["part", "일별 그래프는 신고가 많은 15개 유형만 · 구성 열지도는 유형 조건 대신 그 유형 행을 강조"], m: ["part", "월별 그래프는 12개월을 모두 보여 주고 선택한 달을 강조"], x: ["part", "일별 그래프는 집중 주소 제외 미지원"] },
    places: { cd: ["no", "세부 지역 단위 주소 순위는 미지원 (자치구 단위로 표시)"], a: ["ok"], p: ["ok"], m: ["part", "주소 순위는 유형과 기간을 함께 고르면 미지원"], x: ["ok"] },
    time: { cd: ["no", "세부 지역 단위 처리 시간은 미지원 (자치구 단위로 표시)"], a: ["ok"], p: ["ok"], m: ["ok"], x: ["ok"] },
  };
  function appliesBar(view) {
    const S = SUPPORT[view]; const names = { cd: "세부 지역", a: "기관", p: "민원 유형", m: "기간", x: "집중 주소" };
    const set = { cd: st.cd >= 0, a: st.a >= 0, p: st.p >= 0, m: st.m >= 0, x: !!st.x };
    const chips = Object.keys(names).map(k => {
      const [lev, note] = S[k]; const cls = lev === "ok" ? "on" : lev === "part" ? "part" : "off";
      return `<span class="chip ${cls}${set[k] ? " active" : ""}" title="${esc(note || "적용됨")}">${lev === "ok" ? "✓" : lev === "part" ? "△" : "✕"} ${names[k]}${note ? `<small>${esc(note)}</small>` : ""}</span>`;
    }).join("");
    const warn = Object.keys(set).filter(k => set[k] && S[k][0] !== "ok").map(k => `<li><b>${names[k]}</b>: ${esc(S[k][1])}</li>`).join("");
    return `<div class="applies"><span class="lead">이 화면에 적용되는 조건</span>${chips}</div>` + (warn ? `<ul class="unsup-list">${warn}</ul>` : "");
  }

  // ======================= HOME =======================
  // ---------- proposal: heat inspection priority list, checked last year -> this year (reports/heat_priority_proposal.md) ----------
  let PROP_N = 1000;
  function proposalCard() {
    const PD = window.PROPOSAL_DATA; if (!PD) return "";
    const pc = v => `${(v * 100).toFixed(1)}%`, at = (rule, n) => PD.results.find(r => r.rule === rule && r.N === n);
    const best = at("days", PROP_N), vol = at("volume", PROP_N), rnd = at("random", PROP_N);
    const order = ["days", "volume", "months", "days_viol", "units_reported", "units_private", "units_all", "per_unit", "three", "random"];
    const SHORT = { days: "신고가 있었던 날 많은 순", volume: "신고 건수 많은 순", months: "신고가 있었던 달 많은 순", days_viol: "위반 필지 먼저 + 신고일 순",
      per_unit: "세대 대비 신고일 순", three: "세 조건 결합 (10일 반복·세대 대비 상위 10%·위반 기록)", random: "무작위 (200번 평균)",
      units_reported: "세대 수 많은 순 (신고 이력 필지)", units_private: "세대 수 많은 순 (NYCHA 제외)", units_all: "세대 수 많은 순 (모든 주거 필지)" };
    const SIZE = new Set(["units_reported", "units_private", "units_all"]);
    const items = order.map(k => at(k, PROP_N)).filter(Boolean).map(r => ({ label: SHORT[r.rule] || r.label, value: r.share_days * 100,
      valueText: `${pc(r.share_days)}${r.buildings < PROP_N ? ` (${fmtN(r.buildings)}곳)` : ""}`, color: r.rule === "days" ? "var(--s1)" : r.rule === "random" ? GRAY : SIZE.has(r.rule) ? "#e0b48a" : "#9db9e0", hl: r.rule === "days",
      tip: `<b>${esc(r.label)}</b><br>${fmtN(r.buildings)}곳 · 시즌 난방 신고일 ${pc(r.share_days)} · 신고 건수 ${pc(r.share_req)} · HPD 위반 ${pc(r.share_viol)}<br>목록 중 시즌에 10일 이상 신고 ${pc(r.hit10)}` }));
    const nSel = `<label class="tgl">점검할 필지 수 <select id="prop-n">${[500, 1000, 2000].map(n => `<option value="${n}"${n === PROP_N ? " selected" : ""}>${fmtN(n)}곳</option>`).join("")}</select></label>`;
    const tbl = table(["목록 규칙 (시즌 전 자료로 만듦)", "필지", "시즌 난방 신고일", "신고 건수", "HPD 위반", "시즌에 10일 이상 신고"], order.map(k => at(k, PROP_N)).filter(Boolean).map(r => ({ cls: r.rule === "days" ? "hlrow" : r.rule === "random" ? "small" : "",
      cells: [esc(r.label), fmtN(r.buildings), `<b>${pc(r.share_days)}</b>`, pc(r.share_req), pc(r.share_viol), pc(r.hit10)] })), { num: [1, 2, 3, 4, 5] });
    const rr = PD.rough_range_1000 || {}, rrTxt = k => rr[k] ? `${(rr[k][0] * 100).toFixed(1)}~${(rr[k][1] * 100).toFixed(1)}%` : "-";
    const BKO2 = r => BKO[r.borough] || r.borough, newShare = 1 - PD.ceiling.days;
    const up = at("units_private", PROP_N), sb = PD.size_baselines || {};
    const pilot = details("효과는 어떻게 확인하나요? 시범 운영 설계 (제안, 실행하지 않음)", table(["항목", "설계"], [
        ["대상", "9월 말 신고일 순 상위 2,000곳"],
        ["예비 몫 10%", "목록 자리의 10%는 9월 말 기준 90일 넘게 해소되지 않은 난방 위반이 있고 그 뒤 신고일이 10일 이상인 목록 밖 필지(위반은 더, 소규모 건물도 더 잡음)"],
        ["위반 후속", "위반이 해소·기각으로 종료 처리된 뒤 7일 안에 같은 건물에서 다시 신고가 오면 세입자에게 전화로 확인하고, 안 되면 재점검. 사전 검증에서 표시된 건물의 새 위반이 약 4배(45% 대 11~12%, 두 해). 시즌 2,000~2,900건, 하루 11~16통"],
        ["하는 일", "9~10월: 건물주에게 목록 포함을 알리고 보일러 점검 증빙 요청. 11~1월: 추운 날(바깥 13°C 미만)이나 밤에 맞춤 점검 1~2회, 세입자와 방문 시간을 미리 정함. 10월에는 낮 난방 기준이 적용되지 않는 날이 많아 10월 점검은 하지 않음"],
        ["나누기", "자치구 × 세대 규모 안에서 무작위로 반씩: 1,000곳은 시범 점검, 1,000곳은 지금처럼 신고가 오면 점검(비교군). 비교군은 다음 시즌에 점검(순차 도입). 배정은 건물주 단위(HPD 등록 자료로 1,196개 단위, 찾을 수 있는 차이 약 3.6일)"],
        ["점검 방식·제외", "기본: 세입자와 방문 시간을 미리 정하는 예약 점검(추운 날 낮 또는 밤). 선택지: 세입자가 원할 때 건물주 통보 없는 밤 점검(규정 확인 필요). 난방 센서 프로그램 대상 건물은 제외"],
        ["핵심 지표 (두 가지)", "① 11~5월 필지당 난방·온수 신고가 있었던 날 수(시범 점검이 없는 10월 제외) ② 표본 세대 실내 온도: 두 집단의 표본 필지에 같은 방식으로 센서를 달고 기준 온도에 못 미친 시간의 비율. 두 지표가 같은 방향일 때만 효과로 봄"],
        ["온수 지표 (함께 보고)", "센서는 공기 온도만 재므로 온수를 따로 봄: 온수 관련 신고일 + 예약 점검 때 표본 세대 수도꼭지 온수 온도(120°F 기준). 목록 필지 신고의 34.5%가 온수 관련, 위반의 62%가 온수 위반. 온수가 나빠지면 확대하지 않음"],
        ["센서 동의", "세입자는 센서를 거부할 수 있어, 두 집단 같은 절차로 동의를 받고 군별 동의율을 보고"],
        ["보조 지표", "위반 해소, 위반 발부에서 해소까지 걸린 날, 시즌 첫 신고까지 걸린 날, 명시적 출입 실패 비율. 시범 점검을 받은 세입자가 신고 방법을 더 잘 알게 되면 신고일이 오히려 늘 수 있어(신고 습관 변화) 실내 온도를 핵심 지표(두 가지)로 둠"],
        ["의미 있는 차이 (예시)", "11~5월 신고일 평균 15%(약 4.1일) 이상 줄고 기준 미달 시간도 줄면 확대 검토. 실제 값은 시범 전에 HPD와 정함"],
        ["필요 인력 (가정)", "맞춤 점검 1,000~2,000회 = 점검관 1명 기준 100~400일. 1차(11월 둘째 주~12월 셋째 주, 1,000곳)에 몰려 점검관 4~8명(밤 점검을 섞으면 3~6명), 2차(1~2월 초, 약 500곳) 2~4명. 하루 5~10필지 처리는 가정"],
        ["규모 가늠", "상위 2,000곳의 11~5월 신고일은 필지당 평균 27.4일(표준편차 26.0). 1,000 대 1,000이면 약 3.3일(평균의 약 12%) 차이를 찾을 수 있는 규모. 건물주 단위로 나누면 약 3.6일. 실내 온도 표본 크기는 센서 비용에 달려 HPD와 정할 항목"],
        ["중단 기준", "목록 밖 일반 난방 신고의 종료 시간(주별 중앙값, 평소 약 47~48시간)이 지난해 같은 주보다 19시간 넘게 늦은 주가 2주 연속이면 멈춤. 지난 두 해 비교에서는 한 번도 없던 일"],
        ["보호 장치", "비교군도 지금의 신고 대응을 그대로 받음. 목록 비공개, 건물주 평가에 쓰지 않음"]]) +
      `<p class="note">위반 수는 효과 지표로 쓰지 않습니다(선제 점검을 받으면 위반이 더 발견될 수 있음). 신고일이 줄어도 문제가 줄었는지, 덜 신고하게 됐는지는 구분할 수 없어 세입자 설문 같은 자료를 함께 봐야 합니다.</p>`);
    const prior = details("이미 있는 제도·연구와 무엇이 다른가요?", table(["", "HPD 난방 센서 프로그램", "이 제안"], [
        ["규모", "매년 50개 건물", "500 / 1,000 / 2,000곳 (필지)"],
        ["고르는 기준", "직전 2년 난방 위반 수 + 여러 세대 신고", "직전 1년 신고가 있었던 날 수"],
        ["하는 일", "센서 설치 + 10~1월 월 2회 이상 점검", "9~10월 통지·보일러 확인 + 11~1월 예약 맞춤 점검 1~2회 (시범)"],
        ["효과 확인", "설치 전후 비교 (감사관 보고: 신고 46~54% 감소, 비교군 없음)", "시간 순서를 지킨 사전 검증 + 무작위 시범"]]) +
      `<p class="note">뉴욕시 감사관도 1.5%의 건물이 난방 신고의 약 30%를 차지한다며 「신고가 계속되는 건물을 선제 점검하라」고 권고했습니다. 신고가 아주 많았던 건물은 조치 없이도 다음 해 신고가 어느 정도 줄어들어(평균으로 돌아가는 현상), 전후 비교만으로는 효과를 말할 수 없습니다. 그래서 무작위 비교군을 둡니다. 건물주에게 점검을 미리 알리면 잠깐 난방을 올릴 수 있다는 지적도 있어, 통보 없는 밤 시간 점검을 선택지로 둡니다(규정 확인 필요). <a href="https://comptroller.nyc.gov/reports/turn-up-the-heat-2025-update/" target="_blank" rel="noopener">감사관 보고서</a> · <a href="https://www.nyc.gov/site/hpd/services-and-information/heat-sensors-program.page" target="_blank" rel="noopener">HPD 난방 센서 프로그램</a></p>`);
    const equity = details("누가 빠지나요? 형평성 점검", table(["확인할 것", "지금 자료로 본 것"], [
        ["공공임대주택(NYCHA)", "난방 신고 35만 건 중 NYCHA 필지는 70건. 이 목록은 사실상 민간 건물만 봅니다"],
        ["신고가 없던 필지", `시즌 신고일의 약 ${pc(newShare)}는 직전 약 11개월(자료가 2024-11부터 있어서) 신고가 없던 필지에서 나왔습니다. 목록 밖 신고 대응은 줄이지 않습니다`],
        ["위반은 있지만 신고가 적은 필지", "위반 기록이 있고 신고일이 2일 이하인 필지 1,943곳(시즌 신고일의 1.7%). 1,000곳 중 100곳을 이런 필지에 배정해 보면 시즌 신고일 비중은 18.6% → 17.6%, 위반 비중은 14.4% → 14.3%로 거의 같았습니다"],
        ["소득 수준 (구역 단위)", (() => { const L = ((PD.income || {}).list || []); if (L.length < 5) return "-"; const lo = L[0], hi = L[4];
          return `저·중소득 비율이 가장 높은 구간에 목록의 ${fmtN(hi.days_lots)}곳(${Math.round(hi.days_lots / 10)}%)이 있고, 이 구간 시즌 위반의 ${hi.days_viol_capture_pct.toFixed(1)}%를 잡았습니다(가장 낮은 구간 ${lo.days_viol_capture_pct.toFixed(1)}%). 신고 기반 목록이 저소득 구역을 덜 잡지는 않았습니다. 다만 기록된 위반 기준이라 숨은 문제는 보지 못합니다`; })()],
        ["과소 신고 지역", "NYU 연구: 영어 사용 제한·노인·아동 가구·임대료·투표 참여율과 관련된 과소 신고. 신고 기반 목록은 이 편향을 물려받습니다"],
        ["지역 분포", "1,000곳 중 브롱크스 418곳(42%). 세대 대비 지표와 나란히 봐야 합니다"]]));
    return card({ id: "home-prop", cls: "proposal", q: "제안 1: 지난 신고 기록으로 시즌 전에 목록을 만들고, 겨울에 예약 맞춤 점검하기",
      what: `<span class="fixtag">두 해 자료로 검증 · 기준 연도와 무관</span> 난방 시즌(10월~5월)이 시작되기 전에 직전 1년 동안 난방·온수 신고가 <b>여러 날 반복된 필지(건물 번호 BBL)</b>를 골라, 9~10월에 건물주에게 알리고 보일러 점검을 확인한 뒤 11~1월 추운 날·밤에 맞춤 점검하자는 제안입니다. 시즌 전날(2025-09-30)까지의 자료로만 목록을 만들고, 2025-26 난방 시즌 자료로 얼마나 맞았는지 확인했습니다.`,
      meta: meta("%", "시즌 전 목록 → 그 시즌 결과 (무작위 목록과 비교)", `후보: 2024-11-01 ~ 2025-09-30에 난방 신고가 있었던 필지 ${fmtN(PD.candidates)}곳 · 대상 사용자: HPD 난방 점검팀 (세입자 단체에는 목록이 아니라 세입자 권리 안내와 지역 집계만)`),
      body: `<div class="kpis">
        <div class="kpi"><div class="lab">문제</div><div class="val">상위 1%</div><div class="sub">난방 신고가 있었던 필지 중 상위 1%가 신고의 약 24%를 차지하고, 같은 곳이 해마다 다시 나옵니다</div></div>
        <div class="kpi"><div class="lab">시즌 전 목록 ${fmtN(PROP_N)}곳 → 2025-26 시즌</div><div class="val">${pc(best.share_days)}</div><div class="sub">시즌 난방 신고일 중 목록 필지의 비중 · 무작위 ${pc(rnd.share_days)}의 약 ${Math.round(best.share_days / rnd.share_days)}배. <b>문제가 줄어든 비율이 아닙니다</b></div></div>
        <div class="kpi"><div class="lab">시즌에도 반복된 필지</div><div class="val">${pc(best.hit10)}</div><div class="sub">목록 필지 중 그 시즌에 10일 이상 신고된 비율 · 약 ${(best.units / 10000).toFixed(1)}만 세대</div></div></div>` +
        nSel + `<h4 class="minih">목록을 만드는 방법에 따라 그 시즌 난방 신고일을 얼마나 미리 짚었나</h4>` +
        hbars(items, { w: wOf("home-proposal") - 40, labelW: 250, valW: 120, aria: "목록 규칙별 포괄 비율" }) +
        details("규칙별 자세한 값", tbl + `<p class="note">분모: 시즌 중 BBL이 있는 난방 신고의 필지·날짜 ${fmtN(PD.totals.days)}개(BBL 없는 신고 ${fmtN(PD.no_bbl_eval_requests)}건 제외). 직전 약 11개월(자료가 2024-11부터 있어서) 신고가 있었던 필지 전체가 시즌 신고일의 ${pc(PD.ceiling.days)}를 차지했습니다(어떤 목록도 이보다 높을 수 없음). 세 조건(10일 반복·세대 대비 상위 10%·위반 기록)을 모두 만족하는 필지는 ${fmtN(PD.three_all.buildings)}곳이고 ${pc(PD.three_all.share_days)}였습니다. 같은 수를 신고일 순으로 고르면 ${pc(PD.days_same_size.share_days)}입니다. 「HPD가 종료하지 않고 남겨 둔 신고」 규칙은 그 문구가 목록 작성 시점에 보였는지 확인할 수 없어 비교에서 뺐습니다.</p>`) +
        prior + pilot + equity + details("신고일 순 필지 1,000곳 목록의 모습 (주소는 싣지 않음)", table(["자치구", "필지", "세대"], PD.by_borough.map(r => [esc(BKO2(r)), fmtN(r.buildings), fmtN(r.units)]), { num: [1, 2] }) +
          `<p class="note">필지(BBL)는 건물 하나와 같지 않습니다. 이 목록에는 200세대 이상 필지 ${fmtN(PD.lots_200plus_units_in_list)}곳(여러 동일 수 있음)과 콘도 대표 필지로 보이는 ${fmtN(PD.condo_billing_lots_in_list)}곳이 있습니다. 실제 점검 건수·비용은 추정하지 않았습니다(시범 설계의 필요 인력은 가정을 바탕으로 한 범위).</p>`),
      read: `${T.f}직전 약 11개월(자료가 2024-11부터 있어서)의 신고 이력으로 만든 규칙(신고일 순 ${pc(best.share_days)}, 신고 건수 순 ${pc(vol.share_days)})은 비슷한 수준으로 무작위의 약 ${Math.round(best.share_days / rnd.share_days)}배였습니다. 두 규칙의 대략적인 범위(${rrTxt("days")}, ${rrTxt("volume")})가 겹쳐 어느 쪽이 낫다고 말할 수 없고, 한 시즌만 비교했습니다. 신고일 순은 같은 날 여러 건을 하루로 세어 몰아치기 접수의 영향을 줄이려고 고른 방식입니다. 세 조건을 모두 만족하는 목록은 이보다 낮았습니다. 단순히 세대 수가 많은 필지를 고르면(NYCHA 제외) ${up ? pc(up.share_days) : "-"}로, 신고 이력 목록이 「큰 건물 목록」보다 약 ${up ? Math.round(best.share_days / up.share_days) : "-"}배 더 짚었습니다. ${T.m}난방 문제는 보일러·배관처럼 건물에 붙은 원인이 많아 같은 곳에서 반복되는 것으로 보입니다(원인은 확인하지 않음). ${T.w}이 비율은 목록에 들어간 비중이지 문제 감소 효과가 아니며, 선제 점검의 효과는 검증하지 않았습니다. 시즌 신고일의 약 ${Math.round(newShare * 100)}%는 직전 약 11개월 동안 신고가 없던 필지에서 나와 목록으로 못 잡고, 덜 신고하는 곳과 311에 거의 없는 공공임대주택(NYCHA)은 빠집니다. 건물주·기관 평가가 아닙니다.`,
      more: `시간 기준: 목록 작성일 2025-09-30(난방 시즌 전날). 선정 자료 = 2024-11-01 ~ 2025-09-30 신고와 그 기간 점검일의 HPD 위반. 평가 = 2025-10-01 ~ 2026-05-31 난방 시즌(10월은 지난해 파일, 11~5월은 올해 파일). 핵심 지표 = 시즌 중 난방 신고가 있었던 필지·날짜 중 목록 필지의 비중(같은 날 여러 건은 1). HPD 위반 = 같은 시즌 점검일의 난방·온수 위반(신고 없던 필지 포함). 무작위 = 같은 수를 200번 뽑은 평균. 대략적인 범위 = 시즌 필지를 다시 뽑아(300번) 목록은 그대로 두고 계산한 2.5~97.5% 구간으로, 다른 해의 결과를 보장하지 않습니다. 「세대 수 많은 순」 = 311 기록 없이 PLUTO 주거 세대 수만으로 고른 비교 기준(모든 주거 필지 / NYCHA 필지 제외 / 선정 기간에 신고가 있던 필지 중). 모든 주거 필지 상위 1,000곳에는 NYCHA 필지가 ${fmtN((PD.size_baselines || {}).nycha_in_units_all_1000 || 0)}곳 들어갑니다. 세대 수는 현재 PLUTO 값. 자세한 내용: <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=heat_priority_proposal" target="_blank" rel="noopener">제안 보고서</a>` });
  }
  // second proposal (added 2026-11-28; rewritten the same day: explicit no-access wording only, see the report section 1)
  function proposal2Card() {
    const PD = window.PROPOSAL_DATA, NA = PD && PD.no_access; if (!NA) return "";
    const YL = { prev: "2024-11 ~ 2025-10", cur: "2025-11 ~ 2026-10" }, NAC = "출입 실패(명시)", ACT = "조치·위반 발부 기록";
    const tm = (y, c) => NA.timing.find(r => r.year === YL[y] && r.rcat === c) || {};
    const lp = (y, c, n) => (NA.loop.find(r => r.year === YL[y] && r.rcat === c && r.next_cat === n) || {}).share_pct;
    const sv = (y, c) => (NA.survival || []).find(r => r.year === YL[y] && r.rcat === c) || {};
    const f1 = v => v == null ? "-" : `${(+v).toFixed(1)}%`, mt = y => NA.matched.find(r => r.year === y) || {}, sg = v => `${v > 0 ? "+" : ""}${v}%p`;
    const sc = NA.scale, nore = (y, c) => lp(y, c, "(30일 안 재접수 없음)");
    const tbl = table(["해", "앞 신고의 종료", "7일 안 재접수", "30일 안 재접수 없음", "다음 신고도 출입 실패", "그 주소 복구·위반 확인까지 (중앙값)"],
      ["prev", "cur"].flatMap(y => [NAC, ACT].map(c => ({ cls: c === NAC ? "hlrow" : "", cells: [c === NAC ? YL[y] : "", c === NAC ? "출입 실패 (명시)" : "복구 확인·위반 발부", f1(tm(y, c).within_7d), `<b>${f1(nore(y, c))}</b>`, f1(lp(y, c, NAC)), `<b>${sv(y, c).restored_or_viol_median_days ?? "-"}일</b>`] }))), { num: [2, 3, 4, 5] });
    const pilot = table(["항목", "설계"], [
      ["대상", "「그 세대만」 신고의 명시적 출입 실패를 먼저(올해 시즌 23,523건, 주소 13,878곳). 이 유형은 출입 실패 비율이 20.7%로 건물 전체 신고(7.1%)의 약 3배이고, 그 집에 들어가야만 확인됨. 건물 전체 신고는 같은 건물의 다른 점검으로 확인될 수 있어 2단계로 미룸"],
      ["배정 단위", "주소 단위로 무작위 배정(처음 출입 실패가 나온 날 정하고 시즌 끝까지 유지)"],
      ["나누기", "자치구 안에서 반씩: 2근무일 안 확인 전화 + 7일 안 예약 재방문 vs 지금처럼(다시 신고가 오면 점검). 주당 시범군 상한 전화 250건"],
      ["핵심 지표", "두 집단 모두에 같은 전화로 묻는 30일째 확인: 난방이 돌아왔는지, 온수가 나오는지(따로 물음). HPD 점검 기록은 보조로만 씀(시범군은 재방문 때문에 점검 기록이 더 많이 생겨 두 집단의 확인 경로가 달라짐). 311 종료 기록만 쓰면 시범군의 확인 전화가 「복구 확인」 기록을 만들어 효과가 부풀려짐"],
      ["보조 지표", `처음 복구·위반 확인까지 걸린 날(생존 분석, 지금 기준값 30일 안 ${f1(sv("cur", NAC).restored_or_viol_by_30d_pct)}), 30일 안 재접수, 또 출입 실패 비율`],
      ["제안 1과의 분리", `제안 1 상위 2,000곳 필지의 주소는 제외(올해 시즌 출입 실패의 ${NA.pilot.cur.pct_in_top2000}%)`],
      ["규모 가늠", `올해 시즌 명시적 출입 실패 전체 ${fmtN(NA.pilot.cur.season_na)}건(주소 ${fmtN(NA.pilot.cur.addresses)}곳) 중 「그 세대만」 23,523건(주소 13,878곳). 주당 상한(전화 250건)을 두면 시범군 주소 약 4,000곳, 기준값 38%에서 약 3%p 차이까지 찾을 수 있음(상한 없이 각 약 5,700곳이면 2.5%p)`],
      ["측정 방법", "30일째 확인은 점검팀과 분리된 사람이 두 집단에 같은 질문으로. 「다시 신고하지 않았다면 그 이유」도 물음. 응답률을 보조 지표로 보고, 무응답 처리 규칙을 미리 정함"],
      ["의미 있는 차이 (예시)", "30일째 복구 확인 비율이 5%p 이상 높으면 확대 검토. 실제 값은 시범 전에 HPD와 정함"],
      ["필요 인력 (가정)", "「그 세대만」 대상: 확인 전화 약 9,460통(하루 평균 약 56통), 2명. 예약 재방문 약 3,800~5,800건. 1월 말~2월 중순에 평균의 2~3배가 몰려, 주당 상한(전화 250건)을 두고 전화 2명·점검관 2~5명으로 운영. 전체 출입 실패로 하면 전화 1.6만 통, 점검관 4~9명. 하루 처리량(전화 40통, 재방문 6~10건)과 전화 복구율 40~60%는 HPD와 확인할 가정"],
      ["현장 기록", "시범 첫 달에 출입 실패 사유(부재, 출입문, 연락처)를 기록"],
      ["처음 신고한 주소 안내", "직전 1년 신고가 없던 주소에서 신고가 오면 접수 때 점검 방식·방문 예약 방법을 안내(하루 약 94곳). 이런 주소의 출입 실패율은 같은 조건끼리 맞춰도 약 1.44배(35.6% 대 24.8%, 2025-11 ~ 2026-05 한 시즌만 검증). 기준을 「직전 60일 신고 없음」으로 바꾸면 두 해 모두 같은 방향(2025년 1.37배, 2026년 1.49배). 효과는 안내를 무작위로 나눠 보내 확인"],
      ["중단 기준", "제안 1과 같음: 목록 밖 일반 난방 신고의 주별 종료 시간이 지난해 같은 주보다 19시간 넘게 늦은 주가 2주 연속이면 멈춤"]]);
    return card({ id: "home-prop2", cls: "proposal", q: "제안 2: 「출입 실패」로 종료 처리된 난방 신고를 확인 전화와 예약 재방문으로 마무리하기",
      what: `<span class="fixtag">두 해 자료로 확인 · 기준 연도와 무관</span> HPD가 집에 들어가지 못해 종료 처리한 난방·온수 신고를 세입자가 다시 신고하기를 기다리지 말고, <b>2근무일 안에 신고자에게 복구 여부를 전화로 묻고, 복구되지 않았으면 세입자와 시간을 정해 재방문</b>하자는 제안입니다.`,
      meta: meta("%, 일", "명시적 출입 실패 종료 vs 복구 확인·위반 발부 종료", "주소가 있는 난방·온수 신고 · 같은 주소·유형의 다음 신고 · 대상 사용자: HPD 난방 점검팀, 311 안내"),
      body: `<div class="kpis">
        <div class="kpi"><div class="lab">문제의 크기</div><div class="val">${fmtN(sc.cur.no_access)}건</div><div class="sub">올해 난방 종료의 ${sc.cur.no_access_share_pct}%가 「들어가지 못해 종료」 (지난해 ${fmtN(sc.prev.no_access)}건, ${sc.prev.no_access_share_pct}%) · 뉴욕시 감사관 보고 13~17%와 비슷</div></div>
        <div class="kpi"><div class="lab">30일 안 다시 신고하지 않음</div><div class="val">${f1(nore("cur", NAC))}</div><div class="sub">복구 확인 뒤 ${f1(nore("cur", ACT))} · 지난해 ${f1(nore("prev", NAC))} vs ${f1(nore("prev", ACT))}</div></div>
        <div class="kpi"><div class="lab">30일 안 그 주소에서 복구·위반 확인</div><div class="val">${f1(sv("cur", NAC).restored_or_viol_by_30d_pct)}</div><div class="sub">복구 확인 뒤 ${f1(sv("cur", ACT).restored_or_viol_by_30d_pct)} · 지난해 ${f1(sv("prev", NAC).restored_or_viol_by_30d_pct)} vs ${f1(sv("prev", ACT).restored_or_viol_by_30d_pct)}. 이 기록은 다음 311 신고가 종료 처리될 때만 남아, 재접수가 없으면 「확인 안 됨」으로 셉니다</div></div></div>` +
        tbl + `<p class="note">각 비율은 그 기간을 끝까지 지켜볼 수 있는 종료만 분모로 씁니다. 「복구 확인·위반 발부」 종료는 약 89%가 세입자·전화의 난방 복구 확인, 약 11%가 위반 발부입니다. 세부 유형·증상·접수 월·자치구를 맞춘 7일 재접수 차이(출입 실패 − 복구 확인): 지난해 ${sg(mt("prev").request_7d)}, 올해 ${sg(mt("cur").request_7d)}.</p>` +
        details("효과는 어떻게 확인하나요? 시범 운영 설계 (제안, 실행하지 않음)", pilot + `<p class="note">재접수가 없는 것이 복구 때문인지 포기 때문인지 자료로는 알 수 없습니다. 시범의 30일째 확인이 그 답을 주는 첫 자료가 됩니다. 필요 인력은 위 표의 가정을 바탕으로 한 범위이고, 비용(달러)은 단가 자료가 없어 추정하지 않았습니다.</p>`) +
        (() => { const O = PD.no_access_other; if (!O) return "";
          const CY = "2025-11 ~ 2026-10", KO = {"UNSANITARY CONDITION": "비위생 상태", "WATER LEAK": "누수", "PAINT/PLASTER": "페인트·벽면", "PLUMBING": "배관", "DOOR/WINDOW": "문·창문", "HEAT/HOT WATER": "난방·온수 (이 제안)"};
          const ORD = ["HEAT/HOT WATER", "UNSANITARY CONDITION", "PLUMBING", "PAINT/PLASTER", "DOOR/WINDOW", "WATER LEAK"];
          const sc = p => O.scale.find(r => r.year === CY && r.problem === p) || {};
          const md = (p, ref, y) => (O.matched7.find(r => r.year === y && r.problem === p && r.ref === ref) || {}).diff_pp;
          const cf = (p, rc) => (O.confirm90.find(r => r.year === CY && r.problem === p && r.rcat === rc) || {}).violation_by_90d_pct;
          const sgn = v => v == null ? "-" : `${v > 0 ? "+" : ""}${Number(v).toFixed(1)}`;
          const tot = O.scale.filter(r => r.year === CY && r.problem !== "HEAT/HOT WATER").reduce((a, r) => a + r.no_access, 0);
          return details("난방 외 주거 민원으로 넓힐 수 있나요? (같은 분석)", table(["유형 (올해)", "출입 실패", "들어간 종료 중 위반 발부", "출입 실패 뒤 7일 재접수 차이 (vs 위반 발부, 지난해 / 올해)", "90일 안 위반 확인 (출입 실패 뒤 / 위반 없음 뒤)"],
            ORD.map(p => ({ cls: p === "HEAT/HOT WATER" ? "hlrow" : "", cells: [esc(KO[p]), `${fmtN(sc(p).no_access || 0)} (${Number(sc(p).no_access_pct).toFixed(1)}%)`, `${Number(sc(p).violation_pct_of_entered).toFixed(1)}%`,
              `${sgn(md(p, "조치·위반 발부 기록", "2024-11 ~ 2025-10"))} / ${sgn(md(p, "조치·위반 발부 기록", CY))}%p`, `${Number(cf(p, "출입 실패(명시)")).toFixed(1)}% / ${Number(cf(p, "위반·문제 없음")).toFixed(1)}%`] })), { num: [1, 2, 3, 4] }) +
            `<p class="note">${T.f}난방 외 10개 유형의 출입 실패는 올해 ${fmtN(tot)}건으로 난방의 약 ${Math.round(tot / (sc("HEAT/HOT WATER").no_access || 1))}배이고, 들어가면 위반이 난방보다 훨씬 자주 나옵니다. 그러나 이 제안의 핵심 근거인 「출입 실패 뒤 재접수가 줄어든다」는 난방에서만 나타났습니다(난방 외 차이 -2 ~ +7%p). 그래서 난방 외 민원으로 넓힌다고 주장하지 않고, 시범에서 위생·누수를 추가 비교 대상으로 넣는 정도를 제안합니다. 들어가지 못한 집이 들어간 집과 같다는 보장은 없습니다. 자세한 내용: <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=no_access_other_types_report" target="_blank" rel="noopener">난방 외 출입 실패 보고서</a></p>`); })() +
        details("처음 계산에서 바뀐 점", `<p class="note">처음 계산은 「점검을 했거나 시도했다. 결과는 HPD 웹사이트에서」로 종료 처리된 ${fmtN(sc.cur.ambiguous_attempted)}건(올해)까지 출입 실패로 셌습니다. 이 종료 뒤에는 하루 안 재접수가 약 55%로 매우 빨라, 「출입 실패 뒤 더 빨리 재접수된다」는 결론을 만들었습니다. 명시적 출입 실패만 보면 반대라서 그 결론을 철회했습니다.</p>`),
      read: `${T.f}두 해 모두 명시적 출입 실패로 종료 처리된 뒤에는 다시 신고하는 일이 오히려 적었고(맞춘 7일 차이 ${sg(mt("prev").request_7d)} / ${sg(mt("cur").request_7d)}), 다시 신고해도 또 출입 실패로 끝나는 일이 더 잦았으며, 그 주소에서 복구·위반이 확인되기까지 훨씬 오래 걸렸습니다. ${T.m}세입자가 다시 신고하기를 기다리면 문제가 확인되지 않은 채 남을 수 있습니다. ${T.w}재접수가 없는 것은 난방이 돌아왔기 때문일 수도 있습니다. 같은 세입자인지, 왜 들어가지 못했는지는 자료에 없습니다.`,
      more: `출입 실패 = 「was not able to gain access …」, 「unable to complete the inspection」 문구로 종료 처리된 신고. 종료 = 접수 뒤 종료 처리되고 관찰 마감(다음 해 11-11) 전. 다음 신고 = 같은 자치구·주소 비교 키·유형으로 종료 뒤 처음 들어온 신고(그해 파일 안). 맞춘 비교 = 출입 실패의 세부 유형·증상·접수 월·자치구 구성에 맞춘 직접 표준화. 바깥 근거: <a href="https://comptroller.nyc.gov/reports/turn-up-the-heat-2025-update/" target="_blank" rel="noopener">뉴욕시 감사관 Turn Up the Heat 2025</a>. 자세한 내용: <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=no_access_revisit_proposal" target="_blank" rel="noopener">제안 2 보고서</a>` });
  }
  // first screen: one-page story, problem -> proposal -> check -> how to run -> expected effect (2026-11-28, final review)
  function storyCard() {
    const PD = window.PROPOSAL_DATA; if (!PD) return "";
    const pc = v => `${(v * 100).toFixed(1)}%`, at = (rule, n) => PD.results.find(r => r.rule === rule && r.N === n);
    const best = at("days", 1000), rnd = at("random", 1000), up = at("units_private", 1000), NA = PD.no_access;
    const COLS = ["문제", "제안", "검증 결과", "실행 방법 (시범)", "기대 효과"];
    const cell = (k, html) => `<div><span class="k">${k}</span>${html}</div>`;
    const row = (title, sub, cells) => `<div class="rh">${title}<small>${sub}</small></div>` + cells.map((c, i) => cell(COLS[i], c)).join("");
    const r1 = row("제안 1", "시즌 전", [
      `<span class="big">상위 1%</span>난방 신고가 있었던 필지 중 상위 1%가 신고의 약 24%. 같은 곳이 해마다 다시 나옵니다`,
      `9월 말에 직전 1년 <b>신고가 있었던 날이 많은 필지 1,000곳</b>을 뽑아, 9~10월 건물주 통지·보일러 확인, 11~1월 추운 날·밤 맞춤 점검(방문 시간 예약)`,
      `<span class="big">${pc(best.share_days)}</span>시즌 전 목록이 2025-26 시즌 난방 신고일을 미리 포함. 무작위 ${pc(rnd.share_days)}, 세대 수 많은 순 ${up ? pc(up.share_days) : "-"}`,
      `상위 2,000곳을 건물주 단위로 무작위 반씩(비교군은 다음 시즌에 점검). 핵심 지표(두 가지) = 11~5월 필지당 신고일 + 표본 세대 실내 온도, 온수는 따로 측정. 1차 점검 때 점검관 약 4~8명(가정)`,
      `시즌 신고일의 약 5분의 1이 나오는 필지에 먼저 닿음. <b>문제 감소 효과는 시범으로 확인</b>`]);
    const YC = "2025-11 ~ 2026-10", NAC = "출입 실패(명시)", ACT = "조치·위반 발부 기록";
    const nc = NA ? NA.scale.cur : null, nore = c => (NA.loop.find(r => r.year === YC && r.rcat === c && r.next_cat === "(30일 안 재접수 없음)") || {}).share_pct;
    const sv30 = c => ((NA.survival || []).find(r => r.year === YC && r.rcat === c) || {}).restored_or_viol_by_30d_pct;
    const mt = y => (NA.matched.find(r => r.year === y) || {}).request_7d;
    const r2 = NA ? row("제안 2", "시즌 중", [
      `<span class="big">${fmtN(nc.no_access)}건</span>올해 난방 종료의 ${nc.no_access_share_pct}%가 「들어가지 못해 종료」. 30일 안 다시 신고하지 않음 ${nore(NAC)}% (복구 확인 뒤 ${nore(ACT)}%)`,
      `출입 실패로 종료 처리되면 재신고를 기다리지 않고 <b>2근무일 안 확인 전화</b>, 복구 안 됐으면 <b>세입자와 시간을 정해 재방문</b>`,
      `<span class="big">${sv30(NAC)}%</span>30일 안 그 주소에서 복구·위반이 확인된 비율 (복구 확인 뒤 ${sv30(ACT)}%). 재접수가 없으면 기록도 없어 「확인 안 됨」에 섞입니다. 두 해 모두 재접수가 적고 늦음(맞춘 7일 ${mt("prev")} / ${mt("cur")}%p)`,
      `1단계는 「그 세대만」 출입 실패 주소(출입 실패의 61%)를 무작위로 반씩: 전화+예약 재방문 vs 지금처럼. 핵심 지표 = 두 집단 공통 30일째 전화 확인. 주당 상한 전화 250건, 전화 2명 + 점검관 2~5명(가정)`,
      `확인되지 않은 채 남는 출입 실패를 줄일 수 있는지 확인. <b>효과는 아직 검증 안 됨</b>`]) : "";
    return `<figure class="card story" id="home-story-card">
      <figcaption><span class="cq">한 장 요약: 겨울 난방 점검을 시즌 전과 시즌 중에 돕는 두 제안</span></figcaption>
      <p class="lead"><b>필지</b>는 건물이 선 땅 한 구획으로, 보통 건물 한 채입니다(큰 단지는 여러 동). 대상 사용자: 뉴욕시 주택보존개발국(HPD) 난방 점검팀, 311 안내. 세입자 단체에는 필지 목록이 아니라 세입자 권리 안내와 지역 집계만 줍니다. 두 해(2024-11 ~ 2026-10) 311 자료로 확인했고, 기준 연도 선택과 관계없이 같습니다.</p>
      <div class="story-grid">${["", ...COLS].map(c => `<div class="sh">${c}</div>`).join("")}${r1}${r2}</div>
      <p class="flow"><b>두 시범 합계 (가정)</b>: 가장 바쁜 11~12월에 점검관 약 7~14명(HPD 점검관(2024년 396명)의 1.8~3.5%, 밤 점검을 섞으면 6~12명) + 전화 담당 2~3명. 위반 후속 재점검(약 1명)과 처음 신고 안내(문자·이메일이면 거의 0, 전화면 1명)를 포함합니다. 네 가지 무작위 배정(제안 1 건물주 묶음, 위반 후속, 제안 2 주소, 처음 신고 안내)이 겹치면: 제안 1 시범 필지는 다른 배정에서 빼고, 「반복 필지」 표시는 제안 1 처치군에만 붙이고, 위반 후속과 제안 2가 겹치면 먼저 배정된 쪽을 유지하고, 처음 신고 안내와 제안 2는 서로 독립으로 둡니다. 제안 1은 11~1월(2차 점검은 2월 첫째 주까지), 제안 2는 10~5월(2월 초에 가장 몰림). 확대 판단: 시즌 끝에 미리 정한 지표(제안 1은 신고일과 실내 온도가 같은 방향, 제안 2는 30일째 복구 확인 +5%p)를 넘으면 다음 시즌 확대, 일반 신고 첫 점검이 늦어지면 중단.</p>
      <p class="flow"><b>시즌 전</b> 반복 필지 목록·통지 → <b>겨울</b> 예약 맞춤 점검 → <b>시즌 중</b> 출입 실패 신고 확인 전화·예약 재방문. 둘 다 HPD 난방 점검 한 가지 업무라 함께 시범할 수 있습니다(대상은 겹치지 않게).</p>
      <div class="read">${T.w}수치는 「목록에 들어간 비중」과 「다시 접수된 비율」입니다. 문제가 줄어든 비율이 아니며, 신고 수는 문제의 양이 아닙니다. 목록은 공개하지 않고 건물주·기관 평가에 쓰지 않습니다.</div>
      <p class="replinks"><b>관련 보고서</b> <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=heat_priority_proposal" target="_blank" rel="noopener">제안 1</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=no_access_revisit_proposal" target="_blank" rel="noopener">제안 2</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=operations_design_report" target="_blank" rel="noopener">실행 설계·인력·배정 규칙</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=violation_followup_report" target="_blank" rel="noopener">위반 후속</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=new_solutions_review" target="_blank" rel="noopener">새 해결책 후보</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=remaining_candidates_review" target="_blank" rel="noopener">남은 후보 (처음 신고 안내)</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=owner_portfolio_report" target="_blank" rel="noopener">건물주 묶음</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=small_building_review" target="_blank" rel="noopener">작은 건물</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=street_condition_review" target="_blank" rel="noopener">도로 상태(포트홀)</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=weekend_delay_review" target="_blank" rel="noopener">주말 지연 (접은 후보)</a></p>
      <div class="gobar"><button class="ghost" data-open="fold-prop1">제안 1 자세히 ↓</button><button class="ghost" data-open="fold-prop2">제안 2 자세히 ↓</button>${goBtn("places", "근거: 3번 화면 반복 필지")}${goBtn("time", "근거: 4번 화면 재접수")}</div>
    </figure>`;
  }
  // ---------- income groups of census tracts: noise and heat reporting, and whether proposal 1 reaches them (reports/income_noise_report.md) ----------
  function equityCard() {
    const I = (window.PROPOSAL_DATA || {}).income; if (!I) return "";
    const CUR = "2025-11 ~ 2026-10", PRV = "2024-11 ~ 2025-10";
    const q = I.fifths.filter(r => r.year === CUR), qp = I.fifths.filter(r => r.year === PRV);
    const h = I.heat.filter(r => r.year === CUR), hp = I.heat.filter(r => r.year === PRV), L = I.list;
    if (q.length < 5 || h.length < 5 || L.length < 5) return "";
    const NM = ["가장 낮음", "2", "3", "4", "가장 높음"], x = (a, b) => (a / b).toFixed(1);
    const items = L.map((r, i) => ({ label: `${NM[i]} (${q[i].lomod_range})`, value: r.days_viol_capture_pct, valueText: `${r.days_viol_capture_pct.toFixed(1)}%`,
      color: i === 4 ? "var(--s1)" : "#9db9e0", hl: i === 4, tip: `<b>저·중소득 비율 ${esc(q[i].lomod_range)}</b><br>목록 필지 ${fmtN(r.days_lots)}곳 · 이 구간 시즌 위반 ${r.season_viol_pct.toFixed(1)}% · 그중 목록이 잡은 비중 ${r.days_viol_capture_pct.toFixed(1)}%<br>세대 수 순 목록이었다면 ${r.units_private_viol_capture_pct.toFixed(1)}%` }));
    const tbl = table(["저·중소득 비율 구간", "거리 소음 (1,000명당)", "주거 소음 (1,000명당)", "난방 위반 1건당 신고", "시즌 난방 위반 비중", "제안 1 목록 필지", "구간 위반 중 목록 비중", "(비교) 세대 수 순 목록"],
      q.map((r, i) => ({ cls: i === 4 ? "hlrow" : "", cells: [`${NM[i]} (${esc(r.lomod_range)})`, r.st_per1k.toFixed(1), r.res_per1k.toFixed(1), h[i].reports_per_violation.toFixed(1),
        `${L[i].season_viol_pct.toFixed(1)}%`, fmtN(L[i].days_lots), `<b>${L[i].days_viol_capture_pct.toFixed(1)}%</b>`, `${L[i].units_private_viol_capture_pct.toFixed(1)}%`] })), { num: [1, 2, 3, 4, 5, 6, 7] });
    return card({ id: "home-equity-card", cls: "proposal", q: "저소득 구역에서는 신고가 어떻게 다른가요? 제안 1 목록은 그곳에도 닿나요?",
      what: `<span class="fixtag">두 해 자료 · 기준 연도와 무관</span> 뉴욕시 센서스 구역 2,204곳을 저·중소득 주민 비율 순으로 늘어놓고, 주민 수가 같은 다섯 구간으로 나눠 비교했습니다.`,
      meta: meta("주민 1,000명당 신고, 위반 1건당 신고, 목록이 잡은 위반 비중", "저·중소득 비율이 가장 낮은 구간 ↔ 가장 높은 구간", "주민 500명 이상 구역 · 소득 자료 HUD(2016~2020 ACS) · 주거 소음은 브롱크스 집중 주소 제외"),
      body: `<div class="kpis">
        <div class="kpi"><div class="lab">소음 신고 (주민 수 대비)</div><div class="val">약 ${x(q[4].st_per1k, q[0].st_per1k)}배</div><div class="sub">거리 소음, 가장 높은 구간 ÷ 가장 낮은 구간. 주거 소음 ${x(q[4].res_per1k, q[0].res_per1k)}배. 지난해 ${x(qp[4].st_per1k, qp[0].st_per1k)}배 · ${x(qp[4].res_per1k, qp[0].res_per1k)}배</div></div>
        <div class="kpi"><div class="lab">난방: 위반 1건당 신고</div><div class="val">${h[0].reports_per_violation.toFixed(1)} → ${h[4].reports_per_violation.toFixed(1)}</div><div class="sub">가장 낮은 구간 → 가장 높은 구간. 덜 신고해서일 수도, 건물 상태가 나빠 점검마다 위반이 더 나와서일 수도 있습니다. 지난해 ${hp[0].reports_per_violation.toFixed(1)} → ${hp[4].reports_per_violation.toFixed(1)}</div></div>
        <div class="kpi"><div class="lab">제안 1 목록이 잡은 시즌 위반</div><div class="val">${L[4].days_viol_capture_pct.toFixed(1)}%</div><div class="sub">저·중소득 비율이 가장 높은 구간의 2025-26 시즌 위반 중 목록 필지 비중. 가장 낮은 구간은 ${L[0].days_viol_capture_pct.toFixed(1)}%</div></div></div>
        <h4 class="minih">제안 1의 1,000곳 목록이 각 구간의 시즌 난방 위반을 얼마나 잡았나</h4>` +
        hbars(items, { w: wOf("home-equity") - 40, labelW: 200, valW: 70, aria: "소득 구간별 목록이 잡은 위반 비중" }) +
        (() => { if (!I.speed || !I.burden || !I.dup_index) return "";
          const sp = I.speed.filter(r => r.year === CUR), di = (p, y, k) => (I.dup_index.find(r => r.problem === p && r.year === y && r.grp === k) || {}).index_adjusted;
          const DT = [["HEAT/HOT WATER", "난방·온수"], ["UNSANITARY CONDITION", "위생"], ["Noise - Street/Sidewalk", "거리 소음"], ["Noise - Residential", "주거 소음"], ["Street Condition", "도로 상태"]];
          const bz = I.burden.filter(r => r.by === "건물 규모");
          const t1 = table(["구간", "절반 종료 시간: 단순", "맞춘 값 (이 구간 vs 가장 낮은 구간)", "7일 안 종료 없음: 맞춘 차이"], sp.map((r, i) => ({ cls: i === 4 ? "hlrow" : "",
            cells: [`${NM[i]} (${esc(r.lomod_range)})`, `${(+r.median_h).toFixed(1)}시간`, r.matched_median_h == null ? "-" : `${(+r.matched_median_h).toFixed(1)} vs ${(+r.ref_matched_median_h).toFixed(1)}시간`, r.diff7_pp == null ? "-" : `${r.diff7_pp > 0 ? "+" : ""}${(+r.diff7_pp).toFixed(1)}%p`] })), { num: [1, 2, 3] });
          const t2 = table(["건물 규모", "시즌 난방 위반 비중", "제안 1 목록 비중", "주거 세대 비중"], bz.map(r => [esc(r.value), `${(+r.viol_share_pct).toFixed(1)}%`, `<b>${(+r.list_share_pct).toFixed(1)}%</b>`, `${(+r.units_share_pct).toFixed(1)}%`]), { num: [1, 2, 3] });
          const t3 = table(["유형 (올해)", ...NM], DT.map(([p, ko]) => ({ cls: p === "HEAT/HOT WATER" ? "hlrow" : "", cells: [ko, ...[1, 2, 3, 4, 5].map(k => (di(p, CUR, k) ?? 0).toFixed(2))] })), { num: [1, 2, 3, 4, 5] });
          return details("다른 311 연구의 방법으로 더 확인한 것",
            `<h4 class="minih">① 같은 업무끼리 맞추면 처리가 느린가</h4>` + t1 + `<p class="note">${T.f}단순 비교로는 저소득 비율이 가장 높은 구간의 절반 종료 시간이 약 2.4배지만, 같은 업무(기관 × 유형 × 월)끼리 맞추면 약 1.3배로 줄고, 7일 안 종료 비율은 차이가 없습니다(두 해). 기관별로는 경찰·위생국이 조금 느리고 HPD는 오히려 빠릅니다. 종료 기록은 수리 완료가 아닙니다.</p>` +
            `<h4 class="minih">② 신고로 시작된 난방 점검의 부담은 어디로 가나</h4>` + t2 + `<p class="note">${T.f}제안 1 목록의 소득 분포는 지금의 위반 분포와 비슷하고(가장 높은 구간 34% vs 37%), 건물 규모로는 50세대 이상에 몰립니다. 1~5세대 소규모 건물은 위반의 16%인데 목록에는 2.5%뿐입니다. HPD 등록 자료로 건물주를 묶어 보니, 목록 필지 중 한 채만 가진 건물주의 것은 18%였습니다. 작은 건물이 곧 작은 건물주는 아닙니다.</p>` +
            `<h4 class="minih">③ 같은 문제에 추가 신고가 붙는 정도 (1 = 비슷한 사안의 시 평균)</h4>` + t3 + `<p class="note">${T.f}난방은 소득 구간 간 차이가 거의 없어(0.96~1.07, 지난해도 같음) 「저소득 구역 세입자가 덜 신고한다」는 근거는 이 지표에서 보이지 않습니다. ${T.w}사안은 「7일 만의 첫 신고」, 추가 신고는 24시간 안 같은 장소·유형 신고이고, 같은 사람의 재신고와 문제의 지속 시간이 섞여 있어 신고율이 아닙니다.</p>`); })() +
        details("구간별 자세한 값", tbl + `<p class="note">「10% 따로 두기」(900곳은 신고일 순, 100곳은 위반은 있지만 신고일이 2일 이하인 필지)를 해도 구간별 필지 수와 위반 비중은 거의 같았습니다. 이 비중은 소득 형평성보다 신고가 적은 개별 필지를 챙기는 보완입니다.</p>`),
      read: `${T.f}저·중소득 주민이 많은 구역일수록 소음 신고가 많고, 밀도·술집 수·자치구를 맞춰도 두 해 모두 같았습니다. 난방은 위반 1건당 신고가 오히려 적습니다(덜 신고해서인지, 건물 상태 차이인지는 구분 못 함). 그래도 신고일 순 목록은 저소득 구역의 기록된 위반을 덜 잡지 않았습니다. 이 구역들은 위반 자체가 많아 목록 위쪽에 들어오기 때문입니다. ${T.w}구역 단위의 관계이며 개인의 행동이 아닙니다. 위반도 대부분 신고에서 시작된 점검에서 나오므로, 신고조차 없는 숨은 문제는 이 표로 알 수 없습니다. 동네 순위나 낙인으로 쓰지 않습니다.`,
      more: `구역 = 2020 센서스 구역(NYC Open Data 63ge-mke6). 저·중소득 비율 = 지역 중위소득 80% 미만 가구에 사는 주민의 비율(HUD LMISD, 2016~2020 ACS, NYC Open Data qmcw-ur37). 신고는 좌표로 구역에 연결. 필지는 그 필지의 311 신고가 가장 많이 들어온 구역에 놓음(시즌 신고일·위반의 99.9%). 시즌 = 2025-10-01 ~ 2026-05-31, 위반 = 그 기간 점검일의 HPD 난방·온수 위반. 소음·난방 위반 1건당 신고는 각 해(11월 ~ 10월) 기준. 자세한 내용: <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=income_noise_report" target="_blank" rel="noopener">저소득 지역 보고서</a>` });
  }
  // ---------- supplementary proposal: hydrant follow-up list (reports/hydrant_followup_review.md) ----------
  function hydrantCard() {
    const H = (window.PROPOSAL_DATA || {}).hydrant; if (!H) return "";
    const at = (y, w, n, rule) => H.backtest.find(r => r.year === y && r.window_days === w && r.N === n && r.rule === rule) || {};
    const f = v => v == null ? "-" : `${Number(v).toFixed(1)}%`;
    const d25 = y => at(y, 3, 25, "days"), r25 = y => at(y, 3, 25, "random");
    const RULES = [["days", "최근 7일 신고일 수 순"], ["count", "최근 7일 신고 건수 순"], ["multi_recent", "2일 이상 + 최근 순"], ["random", "무작위"]];
    const tbl = table(["규칙 (다음 3일 안 다시 신고된 목록 장소 비율)", ...[10, 25, 50, 100].map(n => `${n}곳 (2025 / 2026)`)],
      RULES.map(([k, lab]) => ({ cls: k === "days" ? "hlrow" : k === "random" ? "small" : "",
        cells: [lab, ...[10, 25, 50, 100].map(n => `${f(at(2025, 3, n, k).hit_rate_pct)} / ${f(at(2026, 3, n, k).hit_rate_pct)}`)] })), { num: [1, 2, 3, 4] });
    const L = H.review_list || {}, P = H.patterns || [];
    return card({ id: "home-hydrant-card", cls: "proposal", q: "보조 제안: 여름에 여러 날 신고된 소화전 주소를 당일 확인하고 더위 대응 자원을 먼저 보내기 (조건부)",
      what: `<span class="fixtag">두 해 여름 검증 · 기준 연도와 무관</span> 매일 08시, 그때까지 7일 동안 물 흐름 신고(일반 + 긴급)가 <b>여러 날 들어온 주소·교차로</b>를 10~25곳 골라 <b>당일</b> 현장 상태를 확인하고, 반복 장소에는 잠금과 함께 <b>스프레이 캡·냉방 안내</b>를 먼저 보내자는 보조 제안입니다. 반복 주소의 약 4분의 3이 저·중소득 주민이 많은 구역이라, 단속 목록으로 쓰지 않습니다. 목록의 정확도는 아직 모르므로 시범으로 먼저 잽니다.`,
      meta: meta("목록 장소 중 다음 3일(달력) 안 다시 신고된 비율", "같은 수를 후보 중 무작위로 고른 목록", "6/1 ~ 9/15 매일 08시 목록, 두 해 각 107회 · 장소 = 주소·교차로(소화전 한 대가 아님)"),
      body: `<div class="kpis">
        <div class="kpi"><div class="lab">25곳 목록 → 다음 3일</div><div class="val">${f(d25(2025).hit_rate_pct)} / ${f(d25(2026).hit_rate_pct)}</div><div class="sub">2025 / 2026 여름. 무작위 ${f(r25(2025).hit_rate_pct)} / ${f(r25(2026).hit_rate_pct)}. <b>다시 신고됐다는 뜻이지 물이 흐르고 있었다는 뜻이 아닙니다</b></div></div>
        <div class="kpi"><div class="lab">목록에 없던 새 장소</div><div class="val">${f(d25(2026).new_place_pct)}</div><div class="sub">다음 3일 신고 장소 중 그 7일 동안 신고가 없던 곳(2026). 목록은 신규 신고 대응을 대신하지 못합니다</div></div>
        <div class="kpi"><div class="lab">긴급 분류(FHE)</div><div class="val">${H.fhe_days}일</div><div class="sub">신고가 몰린 날에만 운영. 종료 문구 「잠갔음」은 접수와 동시에 기록돼(중앙값 0시간) 현장 조치 시각이 아닙니다</div></div></div>` +
        details("규칙과 목록 크기별 결과", tbl + `<p class="note">한 해 동안 2일 이상 신고된 주소는 ${P.map(p => f(p.places_2plus_days_pct)).join(" / ")}(지난해 / 올해). 같은 주소 6시간 안 추가 신고 ${P.map(p => f(p.report_with_prev_within_6h_pct)).join(" / ")}는 여러 사람의 같은 신고일 수 있습니다. 「2일 이상 + 최근 순」 50곳 목록은 하루에 중앙값 ${H.churn.new_in}곳이 바뀌었습니다.</p>`) +
        details("반복 주소는 어디에 있나요? 저·중소득 비율 구간별", (() => { const B = H.by_income || []; const g = (y, k) => B.find(r => r.year === y && r.grp === k) || {};
          return table(["저·중소득 비율 구간", "주민 1,000명당 신고 (올해)", "5일 이상 신고된 주소의 비중 (올해 / 지난해)"], [1, 2, 3, 4, 5].map(k => ({ cls: k === 5 ? "hlrow" : "",
            cells: [`${["가장 낮음", "2", "3", "4", "가장 높음"][k - 1]} (${esc(g("2025-11 ~ 2026-10", k).lomod_range || "")})`, (g("2025-11 ~ 2026-10", k).per1k ?? 0).toFixed(1), `${f(g("2025-11 ~ 2026-10", k).share_of_5plus_pct)} / ${f(g("2024-11 ~ 2025-10", k).share_of_5plus_pct)}`] })), { num: [1, 2] }) +
            `<p class="note">${T.m}반복 개방은 더위를 피하려는 수요일 수 있습니다(확인 안 됨). 그래서 반복 장소에는 잠금만 반복하기보다 스프레이 캡·냉방 안내 같은 대안을 함께 보내는 쪽을 제안합니다. 동네 순위나 단속 목록으로 쓰지 않습니다.</p>`; })()) +
        details("시범 운영 설계 (제안, 실행하지 않음)", table(["항목", "설계"], [
          ["대상", "집중 구간 2~3주 동안 매일 08시 목록 25곳"],
          ["나누기", "매일 절반을 무작위로 골라 당일 현장 확인(물이 흐르면 잠그고 스프레이 캡·냉방 안내를 함께 제시), 나머지는 지금처럼(신규 신고 대응은 둘 다 그대로)"],
          ["현장 기록", "물이 흐름 / 문제 없음 / 현장 조치 / 소화전이 다시 틀어진 흔적 / 다른 수리·업무 / 위치 불명 / 다른 후보와 같은 시설 / 스프레이 캡 요청·설치"],
          ["핵심 지표 (두 집단 같은 방식)", "목록에 오른 날 다음 7일 동안 그 주소의 물 흐름 신고일 수(311, 두 집단 동일 규칙)"],
          ["목록 정확도 (시범군만, 설명용)", "현장에서 물이 흐르고 있던 비율. 확인하러 간 군에서만 잴 수 있어 무작위 비교의 핵심 지표가 아님"],
          ["보조 지표", "문제 확인 1건당 시간, 같은 시설 중복 방문, 스프레이 캡 설치 수, 신규 신고 첫 대응 시간, 저소득 구역에 방문이 몰리는 정도"],
          ["주의", "기온·폭염 시기를 맞춰 비교. 재접수 감소만으로 해결을 주장하지 않음. 절감 시간·비용은 현장 기록 전에는 추정하지 않음"]])),
      read: `${T.f}신고일 수 순 목록은 두 해 모두 무작위의 약 4배로 다음 재접수 장소를 짚었습니다. 검토용 예시(${esc(String(L.cutoff || "").slice(0, 10))} 08시, 후보 ${fmtN(L.candidates_that_day || 0)}곳 중 25곳)는 3일 안 ${L.next_3d}곳이 다시 신고됐습니다. ${T.c}다시 신고된 이유(물이 계속 흐름, 다시 틀어짐, 추가 신고, 같은 주소의 다른 소화전)는 구분할 수 없고, 주소 목록은 공개하지 않습니다. DEP의 실제 운영(스프레이 캡·잠금장치)은 공식 자료로 확인하지 않았습니다.`,
      more: `물 흐름 = Hydrant Running (WC3), Running Full (WA4), Fire Hydrant Emergency (FHE)와 2026-07-29 이후 새 이름. 불법 사용·고장·소화전 앞 주차는 제외. 장소 = 자치구 + 주소, 또는 교차로(신고 좌표는 소화전 위치가 아님). 15m 안 좌표를 한 장소로 합쳐 다시 계산해도 순서와 배율은 같음. 자세한 내용: <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=hydrant_followup_review" target="_blank" rel="noopener">소화전 후속 확인 보고서</a>` });
  }
  // ======================= story (first screen for people new to the project, 2026-12-01) =======================
  // Six verified facts (each also in a report / another screen) + the two proposals in three steps. This-year numbers;
  // the previous-year and two-year views show a pointer back to this year instead of mixing years.
  function renderStory() {
    const el = $("story-body"); if (!el) return;
    if (PREV || BOTH) {
      el.innerHTML = `<div class="story-hero"><h2>이야기는 올해 자료로 씁니다</h2><p>이 화면의 사실들은 올해(2025-11 ~ 2026-10) 자료로 확인한 것입니다. 지금은 ${esc(YR.short)} 자료를 보고 있습니다.</p>
        <p><button class="primary" id="story-cur">올해 자료로 이야기 보기</button> <button class="ghost" data-group="explore" data-tab="where">${esc(YR.short)} 자료 직접 찾아보기</button></p></div>`;
      const b = $("story-cur"); if (b) b.onclick = () => switchYear("cur", "story");
      return;
    }
    const o = D.ref.eda_overview, Wd = window.WEATHER_DATA && window.WEATHER_DATA.daily, PD = window.PROPOSAL_DATA || {}, RV = window.REVALIDATION_DATA;
    const cw = Math.min(520, Math.max(280, (el.clientWidth || 900) / (el.clientWidth > 1000 ? 3 : el.clientWidth > 640 ? 2 : 1) - 44));
    // top types this year (all boroughs)
    const byP = {}; C.forEach(x => { byP[x[3]] = (byP[x[3]] || 0) + x[8]; });
    const topP = Object.entries(byP).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([i]) => pShort(+i));
    const card = (num, unit, title, body, chart, go, src) => `<article class="scard"><div class="snum">${num}<small>${unit}</small></div><h3>${title}</h3><p>${body}</p>${chart || ""}
      <div class="sfoot">${go || ""}<span class="ssrc">${src}</span></div></article>`;
    // big, readable bars for the story cards: [{label, value, text, hl}] ; max = scale top
    const sbars = (items, max) => `<div class="sbars">${items.map(it => `<div class="sbar${it.hl ? " hl" : ""}"><span class="sl">${esc(it.label)}</span><span class="st"><i style="width:${Math.max(1.5, it.value / (max || Math.max(...items.map(x => x.value))) * 100).toFixed(1)}%"></i></span><b>${esc(it.text)}</b></div>`).join("")}</div>`;
    const cards = [];
    // 1. snowstorm day
    if (Wd) {
      const i0 = Wd.date.indexOf("2026-02-10"), i1 = Wd.date.indexOf("2026-03-10"), idx = [...Array(Math.max(0, i1 - i0 + 1)).keys()].map(k => k + i0);
      const all = Wd.all[0], snow = Wd.snow_ice[0], im = Wd.date.indexOf("2026-02-24");
      const ch = i0 >= 0 && i1 > i0 ? lines(idx.map(i => Wd.date[i].slice(5).replace("-", "/")), [{ name: "모든 신고", color: "var(--s1)", values: idx.map(i => all[i]) }, { name: "눈·얼음", color: "var(--s2)", values: idx.map(i => snow[i]) }],
        { w: cw, h: 170, marks: [im - i0], aria: "2월 10일 ~ 3월 10일 하루 신고 수" }) + `<div class="legend"><span><i style="background:var(--s1)"></i>모든 신고</span><span><i style="background:var(--s2)"></i>눈·얼음 신고</span></div>` : "";
      cards.push(card(fmtN(all[im]), "건", "폭설이 그친 다음 날, 하루 신고가 평소의 2배", `2월 22~23일 센트럴파크에 눈 50cm가 내렸습니다. 2월 24일 하루에만 신고 ${fmtN(all[im])}건이 들어왔고, 그중 ${fmtN(snow[im])}건이 눈·얼음 신고였습니다.`,
        ch, `<button class="gobtn" data-goto="when" data-preset='{}'>날씨와 신고 더 보기 →</button>`, "날씨 분석"));
    }
    // 2. one address
    if (RV) {
      const nr = P.indexOf("Noise - Residential"), rr = C.filter(x => x[3] === nr && x[1] === FOCUS_B), tot = sum(rr), foc = sum(rr.filter(x => x[4] === 1));
      cards.push(card(fmtN(RV.focus_B), "건", "한 주소에서 1년에 4만 건이 넘는 신고", `브롱크스의 한 주소에서만 1년 동안 신고 ${fmtN(RV.focus_B)}건이 들어왔습니다. 하루 평균 약 ${Math.round(RV.focus_B / 365)}건입니다. 브롱크스 주거 소음 신고의 ${pct(foc, tot)}가 이 한 곳입니다. 지난해에도 1위였습니다.`,
        sbars([{ label: "이 주소 (주거 소음)", value: foc, text: fmtN(foc) + "건", hl: true }, { label: "브롱크스 나머지 주거 소음", value: tot - foc, text: fmtN(tot - foc) + "건" }], 0),
        `<button class="gobtn" data-goto="places" data-preset='${JSON.stringify({ b: FOCUS_B, p: nr })}'>몰린 장소 더 보기 →</button>`, "반복 주소 분석 · 주소는 공개하지 않음"));
    }
    // 3. potholes in March
    if (Wd) {
      const pm = {}; Wd.date.forEach((d, i) => { const m = d.slice(0, 7); pm[m] = (pm[m] || 0) + Wd.pothole[0][i]; });
      const ms = Object.keys(pm).sort(), totp = ms.reduce((a, m) => a + pm[m], 0), mar = pm["2026-03"] || 0;
      cards.push(card(`${Math.round(mar / totp * 100)}%`, "", "한 해 포트홀 신고 10건 중 3건이 3월에", `눈이 많던 겨울이 끝나자 3월 한 달에 포트홀 신고 ${fmtN(mar)}건이 몰렸습니다. 지난해에는 3월 몫이 11%였습니다. 이미 접수된 포트홀을 다시 신고한 경우도 많았습니다.`,
        vbars(ms.map(m => ({ label: String(+m.slice(5)), value: pm[m], color: m === "2026-03" ? "var(--s2)" : "var(--s1)", tip: `${m}: ${fmtN(pm[m])}건` })), { w: cw, h: 160, aria: "달별 포트홀 신고" }),
        `<button class="gobtn" data-goto="when" data-preset='${JSON.stringify({ p: P.indexOf("Street Condition") })}'>달별 변화 더 보기 →</button>`, "도로 상태 검토"));
    }
    // 4. heat concentrated in a few buildings
    cards.push(card("24%", "", "건물 1%에서 난방 신고의 4분의 1", "난방 신고가 들어온 필지(건물이 선 땅) 중 상위 1%에서 난방 신고의 약 24%가 나왔습니다. 같은 곳이 다음 겨울에도 다시 나옵니다.",
      sbars([{ label: "건물 부지(필지) 중 비중", value: 1, text: "1%" }, { label: "난방 신고 중 비중", value: 24, text: "약 24%", hl: true }], 100),
      `<button class="gobtn" data-jump="proposal|fold-prop1">이 문제를 푸는 제안 1 →</button>`, "건물 분석 · 제안 1"));
    // 5. inspectors could not get in
    const NAc = PD.no_access && PD.no_access.scale && PD.no_access.scale.cur;
    if (NAc) cards.push(card(fmtN(NAc.no_access), "건", "점검관이 문 앞에서 돌아간 난방 신고", `올해 난방 신고 ${fmtN(NAc.closures)}건 중 ${NAc.no_access_share_pct}%는 점검관이 집에 들어가지 못해 종료 처리됐습니다. 이런 신고는 다시 신고되는 일도 적어, 난방이 돌아왔는지 확인되지 않은 채 남기 쉽습니다.`,
      sbars([{ label: "들어가지 못해 종료 처리됨", value: NAc.no_access_share_pct, text: NAc.no_access_share_pct + "%", hl: true }, { label: "그 밖의 종료", value: 100 - NAc.no_access_share_pct, text: (100 - NAc.no_access_share_pct).toFixed(1) + "%" }], 100),
      `<button class="gobtn" data-jump="proposal|fold-prop2">이 문제를 푸는 제안 2 →</button>`, "출입 실패 분석 · 제안 2"));
    // 6. hydrants
    const Hb = PD.hydrant && PD.hydrant.backtest, hat = (y, r) => Hb && (Hb.find(x => x.year === y && x.window_days === 3 && x.N === 25 && x.rule === r) || {}).hit_rate_pct;
    if (Hb) cards.push(card(`${hat(2026, "days")}%`, "", "여름 소화전, 같은 곳에서 3일 안에 또 신고된다", `최근 7일 동안 여러 날 소화전 물 흐름 신고가 들어온 주소 25곳을 매일 아침 고르면, 그중 ${hat(2025, "days")}~${hat(2026, "days")}%에서 3일 안에 다시 신고가 들어왔습니다. 무작위로 고르면 약 7%입니다.`,
      sbars([{ label: "반복 주소 25곳", value: hat(2026, "days"), text: hat(2026, "days") + "%", hl: true }, { label: "무작위 25곳", value: hat(2026, "random"), text: hat(2026, "random") + "%" }], 50),
      `<button class="gobtn" data-jump="proposal|fold-hydrant">보조 제안 보기 →</button>`, "소화전 후속 검토"));
    const step = (n, k, v) => `<li><span class="sk">${n}. ${k}</span>${v}</li>`;
    el.innerHTML = `
      <div class="story-hero">
        <p class="eyebrow">뉴욕시 311 신고 · 2025년 11월 ~ 2026년 10월</p>
        <h2>2025년 11월부터 1년 동안, 뉴욕 사람들은 311에 <span class="hl">${fmtN(o.rows_base)}</span>번 신고했습니다</h2>
        <p>311은 뉴욕시의 민원 전화·앱입니다. 소음, 난방, 불법 주차, 도로 파손처럼 급하지 않은 문제를 시에 알릴 때 씁니다. 하루 평균 약 ${(o.rows_base / 365 / 10000).toFixed(1)}만 건이고, 가장 많은 신고는 ${topP.map(esc).join(", ")}입니다.</p>
        <p class="small">이 기록을 1년 치(2025-11-01 ~ 2026-10-31) 모아 보면 몇 가지 놀라운 장면이 보입니다. 모든 숫자는 실제 사건이 아니라 <b>접수된 신고 기록</b>입니다. 받은 파일에는 첫날(11월 1일)이 밤 9시 9분부터, 마지막 날(10월 31일)은 하루 중 일부만 들어 있습니다. 달별 하루 평균 비교와 급증한 날 찾기에서는 이 두 날을 뺐습니다.</p>
      </div>
      <h3 class="story-h">기록이 보여 준 여섯 장면</h3>
      <div class="scards">${cards.join("")}</div>
      <h3 class="story-h">그래서 이렇게 해 보자고 제안합니다</h3>
      <div class="sprops">
        <article class="sprop"><p class="eyebrow">제안 1 · 겨울이 오기 전에</p><h3>해마다 문제가 나는 건물을 먼저 찾아가기</h3><ol>
          ${step(1, "문제", "난방 신고는 늘 같은 건물에서 나오는데, 점검은 신고가 들어온 뒤에야 시작됩니다.")}
          ${step(2, "해결", "9월 말에 지난 1년 신고가 많았던 건물 1,000곳을 골라, 겨울 전에 건물주에게 알리고 추운 날 예약 점검을 합니다.")}
          ${step(3, "확인", "건물 2,000곳을 무작위로 반씩 나눠, 다음 겨울 신고와 실내 온도를 비교합니다.")}</ol>
          <button class="gobtn" data-jump="proposal|fold-prop1">제안 1 자세히 →</button></article>
        <article class="sprop"><p class="eyebrow">제안 2 · 점검관이 들어가지 못했을 때</p><h3>종료하기 전에 한 번 더 확인하기</h3><ol>
          ${step(1, "문제", "들어가지 못해 종료 처리된 신고는 다시 신고되는 일이 적어, 문제가 그대로 묻힙니다.")}
          ${step(2, "해결", "2근무일 안에 세입자에게 전화해 난방이 돌아왔는지 묻고, 아니면 7일 안에 시간을 정해 다시 찾아갑니다.")}
          ${step(3, "확인", "주소를 무작위로 반씩 나눠, 30일째에 난방이 돌아왔는지 같은 질문으로 비교합니다.")}</ol>
          <button class="gobtn" data-jump="proposal|fold-prop2">제안 2 자세히 →</button></article>
      </div>
      <p class="note">두 시범과 위반 후속·처음 신고 안내를 함께 해도 가장 바쁜 11~12월에 점검관 약 7~14명(HPD 점검관의 1.8~3.5%)과 전화 담당 2~3명이면 됩니다(가정). 효과는 아직 검증되지 않았고, 무작위 시범으로 확인합니다.</p>
      <div class="story-next">
        <h3>직접 찾아보고 싶다면</h3>
        <p>지역·유형·기간을 골라 위의 장면들을 직접 확인할 수 있습니다.</p>
        <div class="snext-btns">
          <button class="primary" data-tab="where">어디서 어떤 신고가?</button>
          <button class="ghost" data-tab="when">언제 늘어나나?</button>
          <button class="ghost" data-tab="places">몇몇 장소에 몰리나?</button>
          <button class="ghost" data-tab="time">종료까지 얼마나?</button>
          <button class="ghost" data-tab="about">데이터와 한계</button>
        </div>
      </div>`;
  }
  function renderHome() {
    if ($("home-hydrant")) $("home-hydrant").innerHTML = hydrantCard();
    if ($("home-equity")) $("home-equity").innerHTML = equityCard();
    if ($("home-story")) $("home-story").innerHTML = storyCard();
    if ($("home-proposal")) $("home-proposal").innerHTML = proposalCard();
    if ($("home-proposal2")) $("home-proposal2").innerHTML = proposal2Card();
    const o = D.ref.eda_overview, r = D.ref.eda_resolution;
    const nCD = CBC.reduce((t, x) => t + x[6], 0);
    const rep = X.repeat ? X.repeat.q1 : null;
    const fNR = (() => { const rr = C.filter(x => x[3] === P.indexOf("Noise - Residential") && x[1] === FOCUS_B); return [sum(rr), sum(rr.filter(x => x[4] === 0))]; })();
    const L1 = X.playbook ? X.playbook.L1.filter(x => x.metric === "median_h") : [];
    const pbOK = X.playbook && X.playbook.summary && L1.length === 5;
    const RRo = window.REREPORT_DATA ? window.REREPORT_DATA.overall.find(x => x.unit === "request" && x.scope === "all") : null;
    const WXs = window.WEATHER_DATA ? window.WEATHER_DATA.compare.find(x => x.group === "snow_ice" && x.event === "snow") : null;
    const BDb = window.BUILDING_DATA ? Object.fromEntries(window.BUILDING_DATA.borough.map(x => [x.borough, x.report_days_per_1000_units])) : null;
    $("home-data").innerHTML = `
      <div class="kpis">
        <div class="kpi"><div class="lab">기간</div><div class="val">${YR.span}</div><div class="sub">접수 ${esc(o.created_min.slice(0, 16))} ~ ${esc(o.created_max.slice(0, 16))}. ${YR.partial_edges ? "첫날·마지막 날은 일부 시간만 들어 있음" : `올해와 맞추려고 하루 평균은 ${YR.first_full.slice(5)} ~ ${YR.last_full.slice(5)}만 사용`}</div></div>
        <div class="kpi"><div class="lab">기본 분석 대상 신고 ${help("base")}</div><div class="val">${fmtN(o.rows_base)}<small>건</small></div><div class="sub">전체 ${fmtN(o.rows_all)}건 중 중복 의심 ${fmtN(o.system_duplicates_excluded)}건 제외</div></div>
        <div class="kpi"><div class="lab">분석 자료와 검증 자료</div><div class="val" style="font-size:var(--fs-xl)">분석 1년 + 검증 1년</div><div class="sub"><b>분석</b>: 올해 2025-11 ~ 2026-10. 발견과 제안은 모두 이 1년으로 찾았습니다. <b>검증</b>: 지난해 2024-11 ~ 2025-10. 같은 방식으로 다시 계산해 같은 결론이 나오는지만 확인했습니다</div></div>
        <div class="kpi"><div class="lab">이 숫자는 무엇인가</div><div class="val" style="font-size:var(--fs-xl)">신고 기록</div><div class="sub">사건 수·문제의 양·심각도가 아니라 311에 <b>접수된 기록</b>입니다</div></div>
      </div>
      ${details("화면마다 계산 대상 건수가 다릅니다", table(["무엇을 계산하나", "대상", "건수"], [
        ["신고 수·비중 (자치구)", "자치구가 있는 신고", fmtN(o.rows_base - sum(C.filter(x => x[1] === UNK)))],
        ["세부 지역(커뮤니티 보드) 구성", "표준 세부 지역 59곳에 연결된 신고", fmtN(nCD)],
        ["처리 시간 (절반·90%가 종료 기록에 도달한 시간)", "종료 기록이 있고 처리 시간이 0보다 큰 신고 (상태·날짜가 맞는 것)", fmtN(r.resolved_rows)],
        ["주소 반복 (전체 참고 결과)", "번지가 있는 주소의 신고", rep ? fmtN(rep.reports) : "연도별 (각 해 화면)"]], { num: [2] }), "readmore")}`;
    const F = [
      { v: "where", s: { b: B.indexOf("QUEENS") }, t: "지역마다 많이 들어오는 신고 종류가 다릅니다",
        fact: "퀸스·브루클린은 신고의 19.9%가 불법주차입니다(5개 자치구 전체 15.6%). 브롱크스는 주거 소음 17.3%, 난방·온수 14.3%로 전체(10.5%, 8.9%)보다 높고, 맨해튼은 진입로 막음 주차가 0.6%뿐입니다.",
        lim: "비중이 높다고 그 지역에 문제가 더 많거나 심하다는 뜻은 아닙니다. 기록된 신고의 구성입니다." },
      { v: "places", s: { b: FOCUS_B, p: P.indexOf("Noise - Residential") }, t: "특정 지역에서 특이한 신고 패턴이 발견됐습니다",
        fact: `브롱크스 한 주소(브롱크스 집중 주소)에 신고 47,105건이 들어왔습니다. 브롱크스 주거 소음 ${fmtN(fNR[0])}건 중 ${pct(fNR[0] - fNR[1], fNR[0])}가 이 주소이고, 빼면 ${fmtN(fNR[1])}건으로 줄어 자치구 순위가 바뀝니다.`,
        lim: "신고가 많다는 사실만으로 특정 주민의 행동이나 실제 소음 수준을 판단할 수 없습니다." + (window.REVALIDATION_DATA ? ` 이 주소는 지난해(2024-11 ~ 2025-10)에도 1위였고 신고가 ${fmtN(window.REVALIDATION_DATA.focus_A)}건으로 더 많았습니다.` : "") },
      { v: "places", s: {}, t: "신고는 같은 주소에서 여러 번 들어오는 경우가 대부분입니다",
        fact: `번지가 있는 주소의 신고 중 ${rep ? rep.reports_at_ge2_pct.toFixed(1) : "-"}%는 1년 동안 2건 이상 신고된 주소에서 나왔습니다. 같은 주소·같은 유형의 반복은 같은 날 하루에 몰리기보다 여러 달에 걸쳐 들어옵니다.`,
        lim: "다시 신고됐다는 것이 해결 실패나 재발이라는 뜻은 아닙니다. 세대(호실) 정보가 없어 큰 건물의 여러 세대 신고도 같은 주소로 셉니다." + (RRo ? ` 종료 뒤 같은 주소·유형으로 다시 접수된 비율은 7일 ${RRo.rate_7d.toFixed(1)}%, 30일 ${RRo.rate_30d.toFixed(1)}%입니다(4번 화면 「종료 뒤 재접수」).` : "") },
      { v: "when", s: { p: P.indexOf("HEAT/HOT WATER") }, t: "계절과 특정 날짜에 따라 신고가 크게 달라집니다",
        fact: "난방·온수 신고는 겨울(11~2월)에 몰립니다. 하루 신고가 가장 많았던 2026-02-24에는 22,793건이 들어왔고, 그중 눈·얼음이 11,370건입니다." +
          (WXs ? ` 센트럴파크 날씨와 대조하면 2/22~23에 눈 50cm가 내린 직후이고, 눈이 온 날부터 2일 동안 눈·얼음 신고는 평소의 약 ${Math.round(WXs.rel_main)}배였습니다(2번 화면 날씨 카드).` : ""),
        lim: "지난해에도 난방은 1월에 몰렸지만, 포트홀 3월 집중(지난해 11%, 올해 30%)과 눈·얼음 급증의 크기는 올해가 특별했습니다(아래 「지난해 자료로 검증」). 날씨와 신고가 함께 움직였다는 관찰이며, 관측소 1곳의 날씨로 뉴욕시 전체를 대신했습니다." },
      { v: "time", s: {}, t: pbOK ? "처리 시간의 자치구 차이는 대부분 「어떤 업무가 많은가」의 차이입니다" : "처리 시간 비교는 같은 업무끼리 해야 합니다",
        fact: pbOK ? (() => { const g = Object.fromEntries(L1.map(x => [x.borough, x]));
          const f = (b) => `${BKO[b]}${eunNeun(BKO[b])} 단순 비교에서 ${g[b].raw_t.toFixed(1)}시간 vs 나머지 네 곳 ${g[b].raw_o.toFixed(1)}시간이지만, 비슷한 업무끼리 맞추면 ${g[b].adj_t_main.toFixed(1)} vs ${g[b].adj_o_main.toFixed(1)}시간입니다`;
          return `절반의 신고가 종료 기록에 도달한 시간을 비교했습니다. ${f("BRONX")}. ${f("MANHATTAN")}. 민원 유형·세부 유형·접수 월·기관이 같은 업무끼리 맞추면 차이가 크게 줄거나 방향이 바뀝니다.`; })()
          : "자치구마다 맡는 민원이 달라, 전체 값만 비교하면 업무 구성 차이가 섞입니다.",
        lim: "맞춘 비교도 지역의 순수한 영향이나 기관의 성과를 뜻하지 않습니다. 「종료 기록」은 실제 해결·수리 완료의 증거가 아닙니다. 지난해(2024-11 ~ 2025-10)에는 결과가 반만 같았습니다. 「7일 안에 종료 기록 없음」 비율은 맞추면 차이가 ±1%p 안팎으로 줄었지만, 절반 시점은 맞춘 뒤에도 브롱크스 9.2시간 vs 나머지 5.2시간(약 1.75배)이었습니다. 이 차이는 주로 경찰 신고에서, 2024-11 ~ 2025-04에 컸고 2025-06부터 줄었습니다(보고서 「대시보드 지난해 화면」 4-1절). 왜 줄었는지는 확인하지 못했습니다." },
    ].concat(BDb ? [{ v: "places", s: {}, t: "세대 수로 나눠도 브롱크스의 난방 신고가 가장 많습니다",
        fact: `모든 주거 1,000세대당 난방 신고가 있었던 날은 브롱크스 ${Math.round(BDb.BRONX)}일, 브루클린 ${Math.round(BDb.BROOKLYN)}일, 맨해튼 ${Math.round(BDb.MANHATTAN)}일, 퀸스 ${Math.round(BDb.QUEENS)}일입니다. 6~99세대 필지와 1946년 이전 건물이 있는 필지에서 많고, 1년에 10일 이상 신고가 반복된 필지(15%)가 난방 신고의 71%를 차지합니다. 지난해에도 세대 대비 상위 세 곳(브롱크스 7·4, 맨해튼 12)은 같았습니다.`,
        lim: "세대 수는 현재 시점의 건물 정보(PLUTO)입니다. 신고가 많다고 건물 상태가 나쁘다고 확정할 수 없고, 건물주·기관 평가가 아닙니다." }] : []);
    if (PREV || BOTH) {   // the findings were verified on this year's data; the two-year card below is the check for the previous year
      const fp = sum(C.filter(x => x[4] === 1)), heat = P.indexOf("HEAT/HOT WATER");
      const hm = heat < 0 ? [] : M.map((_, i) => sum(C.filter(x => x[3] === heat && x[0] === i))), hmax = hm.length ? hm.indexOf(Math.max(...hm)) : -1;
      $("home-findings").innerHTML = `<div class="finding"><h3>${YR.short} 화면에서는 올해의 발견 대신 두 해 비교를 보세요</h3>
        <p>${T.w}「주요 발견」 6개는 올해(2025-11 ~ 2026-10) 자료로 확인한 문장이라 ${YR.short} 화면에서는 숨겼습니다. 지난해에도 같은지는 아래 「지난해 자료로 검증」 카드에 정리했습니다.</p>
        <p>${T.f}${YR.short} 값 몇 가지: 집중 주소(브롱크스 집중 주소) 신고 ${fmtN(fp)}건${hmax >= 0 ? `, 난방·온수 신고가 가장 많은 달 ${mLabel(hmax)}(${fmtN(hm[hmax])}건)` : ""}. 각 화면의 숫자는 모두 ${YR.short} 값입니다.</p></div>`;
      return renderTwoYear();
    }
    // two-year status of each finding (reports/revalidation_report.md; 2026-11-28 after the final review)
    const REP2 = ["두 해 반복", "두 해 반복 (지난해가 더 많음)", "두 해 반복", "일부만 반복 (난방 1월은 반복, 포트홀·눈·얼음의 크기는 올해가 특별)", "반만 반복 (7일 비율은 반복, 절반 시점은 지난해 브롱크스 차이 남음)", "두 해 반복"];
    $("home-findings").innerHTML = F.map((f, i) => `<div class="finding"><h3><span class="fnum">${i + 1}</span>${f.t}</h3><p><span class="tag ${/^두 해 반복/.test(REP2[i] || "") ? "fact" : "maybe"}">${esc(REP2[i] || "두 해 비교 없음")}</span></p>
      <p>${T.f}${f.fact}</p><p class="lim">${T.w}${f.lim}</p>
      <button class="gobtn" data-goto="${f.v}" data-preset='${JSON.stringify(f.s)}'>관련 화면에서 직접 확인 →</button></div>`).join("");
    renderTwoYear();
  }
  function renderTwoYear() {
    const RV = window.REVALIDATION_DATA;
    if (RV && $("home-twoyear")) {
      const vcls = v => v.startsWith("반복됨") || v.startsWith("올해 처음") ? "fact" : v.startsWith("결론 수정") ? "warn" : "maybe";
      const cA = RV.counts.find(x => x.yr === "A"), cB = RV.counts.find(x => x.yr === "B");
      $("home-twoyear").innerHTML = card({ id: "home-rv", cls: "fixed", q: "지난해 자료로 검증: 같은 결론이 나오나요? (두 해 비교)",
        what: `<span class="fixtag">전체 참고 결과</span> 지금까지의 결론을 지난해(2024-11 ~ 2025-10) 자료로 같은 방식으로 다시 확인했습니다. 두 해 모두 같은 전처리, 하루 전체가 있는 날(11-02 ~ 10-30), 같은 관찰 기간(접수 후 N일)을 썼습니다.`,
        meta: meta("", "지난해 / 올해", `기본 분석 대상 지난해 ${fmtN(cA.n)}건 · 올해 ${fmtN(cB.n)}건`),
        body: table(["올해 분석의 결론", "두 해 비교", "판단"], RV.rows.map(r => [esc(r.claim.replace(/^한 주소\(브롱크스 집중 주소\)가 결과를 바꿈$/, "특정 지역의 특이한 신고 패턴 (한 주소에 신고가 몰림)").replace("「열어 둔 채」 두는", "종료하지 않고 남겨 두는")), esc(r.evidence), `<span class="tag ${vcls(r.verdict)}">${esc(r.verdict)}</span>`]), {}),
        read: `${T.f}지역 구성, 난방 1월 집중, 자치구 차이의 성격, 세대 대비 난방 상위 지역, 집중 주소는 두 해 모두 같았습니다. 포트홀 3월 집중과 눈·얼음 급증의 크기는 올해가 특별했습니다. HPD가 난방 신고를 종료하지 않고 남겨 두는 기록은 올해 처음 생긴 것이 아니라 한동안 거의 없다가 다시 많아진 것으로 결론을 고쳤습니다. ${T.w}두 해도 짧은 기간이라 「해마다 반복된다」고 단정하지 않습니다. 날씨, 세부 조사 대상, 급증·지연, 장소 주변, 반복 주소 모델은 위쪽 「기준 연도」에서 지난해를 고르면 같은 방식으로 계산한 지난해 값을 볼 수 있지만, 두 해의 차이를 이 표처럼 따로 검증하지는 않았습니다.`,
        more: "지난해 자료: NYC Open Data 311 원자료(2026-11-25 내려받음)를 변환·검증한 뒤, 이 두 해 비교 표만 두 해 모두 「엄격한 자치구 채우기」 규칙으로 다시 전처리했습니다. 「이야기」 화면, 다른 발견 카드, 1~4번 화면, 기준 연도 「지난해」 화면의 숫자는 기존 전처리 규칙입니다. 두 규칙의 차이는 두 해 비교 재검증 보고서에 있습니다." });
    }
  }

  // ======================= 1. WHERE =======================
  function regionInfo() {
    if (st.cd >= 0) return { lvl: "cd", name: `${cbLabel(st.cd)} (${cbCode(st.cd)})`, cmpName: "커뮤니티 보드 59곳 전체" };
    if (st.b >= 0) return { lvl: "b", name: bLabel(st.b), cmpName: "5개 자치구 전체" };
    return { lvl: "all", name: "뉴욕시 전체", cmpName: "" };
  }
  function typeCounts(lvl, regionIdx) {   // Map p -> n for a region under the record filters
    const m = new Map();
    if (lvl === "cd") cbRows(noP()).forEach(r => { if (regionIdx < 0 || r[0] === regionIdx) m.set(r[2], (m.get(r[2]) || 0) + r[6]); });
    else cRows(Object.assign(noP(), { b: -1 })).forEach(r => { if ((regionIdx < 0 ? r[1] !== UNK : r[1] === regionIdx)) m.set(r[3], (m.get(r[3]) || 0) + r[8]); });
    return m;
  }
  const noP = () => Object.assign({}, st, { p: -1 });
  // ---------- community district map (2026-11-28; build_map_data.py) ----------
  let MAP_M = "rate";
  function spearman(xs, ys) {
    const rank = a => { const o = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]), r = new Array(a.length);
      for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2 + 1; i = j + 1; } return r; };
    const rx = rank(xs), ry = rank(ys), n = xs.length, mx = (n + 1) / 2;
    let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { a += (rx[i] - mx) * (ry[i] - mx); b += (rx[i] - mx) ** 2; c += (ry[i] - mx) ** 2; }
    return b && c ? a / Math.sqrt(b * c) : null;
  }
  function mapCard() {
    const MD = window.MAP_DATA; if (!MD) return "";
    const CEN = MD.census, BDc = window.BUILDING_DATA && window.BUILDING_DATA.cb;
    const per = (st.m < 0 && BOTH) ? 2 : 1;   // two-year view: yearly average
    const byCb = rows => { const m = {}; rows.forEach(r => { m[CBS[r[0]]] = (m[CBS[r[0]]] || 0) + r[6]; }); return m; };
    const OPTS = [["rate", "신고 수 ÷ 인구 (1,000명당)"], ["share", "고른 유형의 지역 안 비중"], ...(BDc ? [["heat", "세대 대비 난방 신고일"]] : []), ["renter", "임차 가구 비율 (2020 인구조사)"]];
    if (!OPTS.some(o => o[0] === MAP_M)) MAP_M = "rate";
    if (MAP_M === "share" && st.p < 0) MAP_M = "rate";
    let val = {}, unit = "", what = "";
    const cond = Object.assign({}, st, { b: -1, cd: -1 });
    if (MAP_M === "rate") { const n = byCb(cbRows(cond)); Object.keys(CEN).forEach(k => { val[k] = CEN[k].pop ? (n[k] || 0) / per / CEN[k].pop * 1000 : null; });
      unit = `건 / 주민 1,000명${st.m >= 0 ? " (한 달)" : per === 2 ? " (1년 평균)" : " (1년)"}`; what = "현재 조건(유형·기관·기간·집중 주소)의 신고를 2020년 인구로 나눈 값입니다. 2020년 이후의 인구 변화는 반영하지 않았습니다. 주민이 아닌 사람(통근자·관광객)의 신고도 들어 있어 맨해튼 중심가는 높게 나옵니다."; }
    else if (MAP_M === "share") { const n = byCb(cbRows(cond)), d = byCb(cbRows(Object.assign({}, cond, { p: -1 }))); Object.keys(CEN).forEach(k => { val[k] = d[k] ? (n[k] || 0) / d[k] * 100 : null; });
      unit = `% (그 지역 신고 중 ${esc(pShort(st.p))})`; what = "각 세부 지역의 신고 중 고른 유형의 비중입니다(분모 = 그 지역의 모든 유형 신고)."; }
    else if (MAP_M === "heat") { BDc.forEach(r => { val[r.cb] = r.days_per_1000; }); unit = "난방 신고일 / 주거 1,000세대 (1년)"; what = "필지마다 난방 신고가 있었던 날을 더해 PLUTO 주거 세대 수로 나눈 1년 값입니다(3번 화면 건물 카드와 같은 값). 위에서 고른 유형·기관·기간·집중 주소 조건은 이 값에 적용되지 않습니다."; }
    else { Object.keys(CEN).forEach(k => { val[k] = CEN[k].renter_pct; }); unit = "% (거주 가구 중 임차 가구)"; what = "2020년 인구조사(전수)의 거주 가구 중 임차 가구 비율입니다. 2020년 이후의 변화는 반영하지 않았습니다. 311 자료가 아니며, 신고하는 사람의 주거 형태를 뜻하지도 않습니다."; }
    const vs = Object.values(val).filter(v => v != null).sort((a, b) => a - b);
    const qs = [0.2, 0.4, 0.6, 0.8].map(q => vs[Math.floor(q * (vs.length - 1))]);
    const COLS = ["#e3eefb", "#b9d3f2", "#7fb0e6", "#3f84d3", "#1d5aa8"];
    const bin = v => v == null ? -1 : qs.filter(q => v > q).length;
    const fmtV = v => v == null ? "-" : MAP_M === "rate" && v >= 100 ? fmtN(v) : v.toFixed(1);
    const [vw, vh] = MD.viewbox;
    let svg = "";
    MD.shapes.forEach(sh => {
      if (sh.jia) { svg += `<path d="${sh.d}" fill="#efeee9" stroke="#fff" stroke-width="0.6" data-tip="${esc(`<b>공동 관리 구역</b><br>공원·공항 등 (${sh.code})`)}"/>`; return; }
      const v = val[sh.cb], i = CBS.indexOf(sh.cb), b = bin(v), sel = st.cd >= 0 && CBS[st.cd] === sh.cb, inB = st.b >= 0 && B[st.b] === sh.boro;
      const tipTxt = `<b>${esc(cbLabel(i))}</b><br>${fmtV(v)} ${esc(unit)}${MAP_M !== "renter" && CEN[sh.cb] ? `<br>임차 가구 ${CEN[sh.cb].renter_pct}%` : ""}<br><small>누르면 이 세부 지역을 고름</small>`;
      svg += `<path class="cdp" d="${sh.d}" fill="${b < 0 ? "#f3f3f0" : COLS[b]}" stroke="${sel ? "#141413" : inB ? "#4a4945" : "#fff"}" stroke-width="${sel ? 2.2 : inB ? 1.1 : 0.6}"${i >= 0 ? ` data-setcd="${i}"` : ""} data-tip="${esc(tipTxt)}"/>`;
    });
    const legendHtml = legend(COLS.map((c, k) => [c, k === 0 ? `${fmtV(vs[0])} ~ ${fmtV(qs[0])}` : k === 4 ? `${fmtV(qs[3])} ~ ${fmtV(vs[vs.length - 1])}` : `${fmtV(qs[k - 1])} ~ ${fmtV(qs[k])}`]).concat([["#efeee9", "공원·공항 등"]]));
    const ranked = Object.keys(val).filter(k => val[k] != null).sort((a, b) => val[b] - val[a]);
    const lab = k => cbLabel(CBS.indexOf(k));
    // renter share alongside (descriptive)
    let pair = "";
    if (MAP_M !== "renter") {
      const ks = ranked.filter(k => CEN[k] && CEN[k].renter_pct != null), rho = spearman(ks.map(k => CEN[k].renter_pct), ks.map(k => val[k]));
      const x0 = 20, x1 = 100, maxY = Math.max(...ks.map(k => val[k])), Wd = 520, Hh = 220, L = 50, Bm = 32, T0 = 10;
      const X = x => L + (x - x0) / (x1 - x0) * (Wd - L - 10), Yp = y => T0 + (Hh - T0 - Bm) * (1 - y / (maxY || 1));
      let sc = `<line x1="${L}" x2="${Wd - 10}" y1="${Hh - Bm}" y2="${Hh - Bm}" stroke="var(--grid)"/>`;
      [20, 40, 60, 80, 100].forEach(t => { sc += `<text x="${X(t)}" y="${Hh - Bm + 16}" font-size="12" text-anchor="middle" fill="var(--muted)">${t}%</text>`; });
      sc += `<text x="${(L + Wd) / 2}" y="${Hh - 4}" font-size="12" text-anchor="middle" fill="var(--muted)">임차 가구 비율 (2020)</text>`;
      [0, 0.5, 1].forEach(f => { const v = maxY * f; sc += `<line x1="${L}" x2="${Wd - 10}" y1="${Yp(v).toFixed(1)}" y2="${Yp(v).toFixed(1)}" stroke="var(--grid)" stroke-dasharray="${f ? "3 3" : ""}"/><text x="${L - 6}" y="${(Yp(v) + 4).toFixed(1)}" font-size="12" text-anchor="end" fill="var(--muted)">${fmtV(v)}</text>`; });
      sc += `<text x="12" y="${T0 + 4}" font-size="12" fill="var(--muted)">↑ 지도 값</text>`;
      ks.forEach(k => { const sel = st.cd >= 0 && CBS[st.cd] === k; sc += `<circle cx="${X(CEN[k].renter_pct).toFixed(1)}" cy="${Yp(val[k]).toFixed(1)}" r="${sel ? 6 : 4}" fill="${BCOL[k.slice(3)] || GRAY}" fill-opacity="0.8" stroke="${sel ? "#141413" : "#fff"}" data-setcd="${CBS.indexOf(k)}" data-tip="${esc(`<b>${lab(k)}</b><br>임차 ${CEN[k].renter_pct}% · ${fmtV(val[k])} ${unit}`)}"/>`; });
      pair = details(`임차 가구 비율과 함께 보기 (순위 상관 ${rho == null ? "-" : rho.toFixed(2)})`,
        legend(KB.map(b => [BCOL[B[b]], bLabel(b)])) + `<svg class="chart" viewBox="0 0 ${Wd} ${Hh}" role="img" aria-label="임차 가구 비율과 지도 값">${sc}</svg>` +
        `<p class="note">점 하나가 세부 지역 하나입니다. 순위 상관(스피어만) ${rho == null ? "-" : rho.toFixed(2)}: 1에 가까우면 임차 비율이 높은 지역일수록 이 값도 높은 편, 0에 가까우면 관계가 약함. ${T.w}함께 나타나는 정도일 뿐 원인이 아니며, 임차 비율은 2020년 값이고 자치구·건물 규모·소득 같은 다른 차이가 섞여 있습니다.</p>`, "readmore");
    }
    const sel = `<label class="tgl">지도에 칠할 값 <select id="map-m">${OPTS.map(([k, t]) => `<option value="${k}"${k === MAP_M ? " selected" : ""}${k === "share" && st.p < 0 ? " disabled" : ""}>${t}${k === "share" && st.p < 0 ? " (위에서 유형을 고르면)" : ""}</option>`).join("")}</select></label>`;
    return card({ id: "where-map", q: "지도로 보면 어디가 높은가요? (세부 지역 59곳)",
      what: `${esc(what)} 지역을 누르면 그 세부 지역을 고릅니다.`,
      meta: meta(esc(unit), "다섯 구간(같은 수의 지역씩)", `${MAP_M === "renter" ? "2020년 인구조사 (위 조건 미적용)" : MAP_M === "heat" ? `${YR.label} 1년 고정값 · 위 유형·기관·기간·집중 주소 조건 미적용 · PLUTO 커뮤니티 디스트릭트 기준` : `${YR.label} · ${st.m >= 0 ? mLabel(st.m) : "전체 기간"}${st.x ? " · 집중 주소 제외" : ""} · 311 신고의 세부 지역 값 기준`}`),
      body: sel + legendHtml + `<svg class="chart cdmap" viewBox="0 0 ${vw} ${vh}" role="img" aria-label="세부 지역 지도">${svg}</svg>` +
        details("59곳 값 모두 보기 (높은 순)", table(["세부 지역", "값", "임차 가구", "2020 인구"], ranked.map(k => ({ cls: st.cd >= 0 && CBS[st.cd] === k ? "hlrow" : "", attr: ` data-setcd="${CBS.indexOf(k)}"`, cells: [esc(lab(k)), fmtV(val[k]), `${CEN[k] ? CEN[k].renter_pct : "-"}%`, CEN[k] ? fmtN(CEN[k].pop) : "-"] })), { num: [1, 2, 3] })) + pair,
      read: ranked.length ? `${T.f}「${esc((OPTS.find(o => o[0] === MAP_M) || [0, unit])[1])}」이 가장 높은 곳은 ${ranked.slice(0, 3).map(k => `${lab(k)}(${fmtV(val[k])})`).join(", ")}, 가장 낮은 곳은 ${ranked.slice(-2).reverse().map(k => `${lab(k)}(${fmtV(val[k])})`).join(", ")}입니다. ${T.w}색은 순위에 따른 구간이라 차이의 크기를 그대로 나타내지 않습니다. 지역 평가나 순위 매김이 아닙니다.` : "",
      more: `경계: 뉴욕시 도시계획국(DCP) 커뮤니티 디스트릭트(NYC Open Data 5crt-au7u), 화면용으로 단순화. 인구·임차 가구: 2020년 인구조사(DHC, 전수) DCP 집계. 311 신고는 자료의 커뮤니티 보드 값으로 나눴고 좌표로 다시 배정하지 않았습니다(표준 59곳에 연결된 신고만). 공원·공항 같은 공동 관리 구역(JIA)은 회색. 자세한 인구 대비 분석: <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=population_report" target="_blank" rel="noopener">인구 대비 보고서</a>` });
  }
  function renderWhere() {
    $("where-applies").innerHTML = appliesBar("where");
    const R = regionInfo();
    const reg = R.lvl === "cd" ? typeCounts("cd", st.cd) : R.lvl === "b" ? typeCounts("b", st.b) : (() => { const m = new Map(); cRows(noP()).forEach(r => m.set(r[3], (m.get(r[3]) || 0) + r[8])); return m; })();
    const cmp = R.lvl === "cd" ? typeCounts("cd", -1) : R.lvl === "b" ? typeCounts("b", -1) : null;
    const tot = m => [...m.values()].reduce((a, b) => a + b, 0);
    const N = tot(reg), NC = cmp ? tot(cmp) : 0;
    const recNote = [st.a >= 0 ? `기관 ${aName(st.a)}의 신고만` : "", st.m >= 0 ? mLabel(st.m) : "전체 기간", st.x ? "집중 주소 제외" : ""].filter(Boolean).join(" · ");
    // chart 1: composition of the selected region vs comparison
    let body1;
    if (!N) body1 = emptyBox(NO_DATA);
    else {
      let ps = [...reg.entries()].sort((x, y) => y[1] - x[1]).slice(0, 12).map(x => x[0]);
      if (st.p >= 0 && !ps.includes(st.p) && reg.has(st.p)) ps.push(st.p);
      // 2026-12-01 focus rule: only the bars worth reading first are strong blue (selected type = orange;
      // with a comparison region, types at x1.2 or more of it; otherwise the top 3); the rest are soft blue.
      const items = ps.map((p, rank) => {
        const n = reg.get(p) || 0, s = n / N * 100, c = cmp ? (cmp.get(p) || 0) / NC * 100 : null, lq = cmp && c > 0 ? s / c : null;
        return { label: pShort(p), value: s, valueText: `${s.toFixed(1)}% (${fmtN(n)}건)${lq ? ` · ${lqTxt(lq)}` : ""}`, valueShort: `${s.toFixed(1)}%${lq ? ` ${lqTxt(lq)}` : ""}`, value2: c, value2Text: c != null ? `${c.toFixed(1)}%` : "",
          hl: p === st.p, color: p === st.p ? "var(--s2)" : st.p >= 0 ? "var(--s1-soft)" : (cmp ? lq >= 1.2 : rank < 3) ? "var(--s1)" : "var(--s1-soft)", attr: ` data-setp="${p}"`,
          tip: `<b>${esc(pLabel(p))}</b><br>${esc(R.name)}: ${fmtN(n)}건 = 이 지역 신고의 ${s.toFixed(1)}%` + (cmp ? `<br>${esc(R.cmpName)}: ${c.toFixed(1)}%<br>전체보다 비중이 ${lqTxt(lq)}` : "") + "<br><small>누르면 이 유형을 선택</small>" };
      });
      const lgMain = st.p >= 0 ? [["var(--s2)", "선택한 유형"], ["var(--s1-soft)", "그 밖의 유형"]]
        : cmp ? [["var(--s1)", `${esc(R.cmpName)}보다 비중 1.2배 이상`], ["var(--s1-soft)", "그 밖의 유형"]]
        : [["var(--s1)", "가장 많은 3개 유형"], ["var(--s1-soft)", "그 밖의 유형"]];
      body1 = legend(cmp ? lgMain.concat([["#c9c8c3", `${esc(R.cmpName)}의 비중`]]) : lgMain) + (st.p < 0 ? `<p class="note legendnote">진한 색은 먼저 읽을 곳을 표시한 것이며, 좋고 나쁨의 평가가 아닙니다.</p>` : "") +
        hbars(items, { series: cmp ? [{ key: "value", color: "var(--s1)" }, { key: "value2", color: "#c9c8c3" }] : [{ key: "value", color: "var(--s1)" }], w: wOf("where-body") - 40, labelW: 170, valW: 190, aria: "지역 안의 유형 비중" });
    }
    const c1 = card({ id: "where-c1", q: `${esc(R.name)}에서는 어떤 신고가 많나요?`,
      what: "이 지역에 들어온 신고 중 각 유형이 차지하는 비중입니다(상위 12개). 막대를 누르면 그 유형을 선택합니다.",
      meta: meta("% (이 지역 신고 중 비중)", cmp ? `${R.cmpName}의 같은 유형 비중 (회색 막대). ×값 = 전체보다 비중이 몇 배인가 ${help("lq")}` : "지역을 고르면 전체와 비교합니다", `나누는 기준(분모) = 이 지역의 <b>모든 유형</b> 신고 ${fmtN(N)}건 (${esc(recNote)})`),
      body: body1,
      read: cmp ? `${T.w}×2.0은 「이 지역 신고에서 그 유형의 비중이 전체의 2배」라는 뜻입니다. 실제 문제 발생률이나 위험도가 2배라는 뜻이 아닙니다. 그래프에 12개만 보여도 비중의 분모는 모든 유형입니다.`
        : `${T.w}위의 「지역」에서 자치구나 세부 지역을 고르면 그 지역과 전체를 나란히 비교합니다.`,
      more: `자치구 비교의 기준은 자치구가 있는 신고(자치구 미상 제외), 세부 지역 비교의 기준은 표준 세부 지역 59곳에 연결된 신고입니다(공원·공항 같은 공동 관리 구역과 보드 미기재 제외). 커뮤니티 보드는 311 자료에 적힌 값 그대로입니다(신고 좌표 대조 일치율 약 99.6%).` +
        (R.lvl === "cd" ? `<br>현재 조건에서 보드에 연결되지 않은 신고: ${fmtN(UNL.filter(fltBAPMX(noRegion(noP()), 0, 1, 2, 3, 4)).reduce((t, r) => t + r[5], 0))}건` : "") });
    // chart 2: heatmap of relative share across regions
    const rowsDef = (R.lvl === "all")
      ? KB.map(b => ({ id: b, kind: "b", name: bLabel(b), m: typeCounts("b", b) }))
      : CBS.map((_, i) => i).filter(i => CBB[i] === st.b).map(i => ({ id: i, kind: "cd", name: `${cbLabel(i)} (${cbCode(i)})`, m: typeCounts("cd", i) }));
    const base2 = R.lvl === "all" ? typeCounts("b", -1) : typeCounts("cd", -1), NB2 = tot(base2);
    let cols = [...base2.entries()].sort((x, y) => y[1] - x[1]).slice(0, 10).map(x => x[0]);
    if (st.p >= 0 && !cols.includes(st.p) && base2.has(st.p)) cols.push(st.p);
    let body2;
    if (!NB2) body2 = emptyBox(NO_DATA);
    else {
      let h = `<div class="tscroll"><table class="heat"><thead><tr><th>지역</th>${cols.map(p => `<th class="${p === st.p ? "sel" : ""}" data-setp="${p}" title="${esc(P[p])}">${esc(pShort(p))}</th>`).join("")}<th class="num">신고 수</th></tr></thead><tbody>`;
      rowsDef.forEach(rw => {
        const n = tot(rw.m); const sel = (rw.kind === "b" && rw.id === st.b) || (rw.kind === "cd" && rw.id === st.cd);
        h += `<tr class="${sel ? "sel" : ""}"><th data-set${rw.kind}="${rw.id}" title="누르면 이 지역 선택">${esc(rw.name)}</th>` + cols.map(p => {
          const k = rw.m.get(p) || 0, s = n ? k / n : 0, c = (base2.get(p) || 0) / NB2, lq = c > 0 && n ? s / c : null;
          return `<td style="background:${lqColor(lq)}" class="${k < MIN_CELL ? "small" : ""}" data-tip="${esc(`<b>${rw.name} · ${pShort(p)}</b><br>${fmtN(k)}건 = 지역 신고의 ${(s * 100).toFixed(1)}%<br>전체 비중 ${(c * 100).toFixed(1)}% → ${lqTxt(lq)}${k < MIN_CELL ? "<br>200건 미만: 값이 쉽게 튐" : ""}`)}">${lqTxt(lq)}${k < MIN_CELL ? "*" : ""}</td>`;
        }).join("") + `<td class="num">${fmtN(n)}</td></tr>`;
      });
      body2 = legend([["rgb(42,120,214)", "전체보다 낮음 (0.25배 이하까지)"], ["#f3f3f0", "전체와 같음 (×1)"], ["rgb(227,73,72)", "전체보다 높음 (4배 이상까지)"]]) + h + "</tbody></table></div>";
    }
    const c2 = card({ id: "where-c2", q: R.lvl === "all" ? "자치구끼리 비교하면 어떤 유형의 비중이 다른가요?" : `${esc(bLabel(st.b))}의 세부 지역끼리 비교하면?`,
      what: "각 칸은 「그 지역 안에서 그 유형의 비중」을 「전체의 같은 유형 비중」으로 나눈 값입니다. 행(지역)이나 열(유형) 이름을 누르면 선택됩니다.",
      meta: meta("배수 (×)", R.lvl === "all" ? "5개 자치구 전체의 같은 유형 비중" : "세부 지역 59곳 전체의 같은 유형 비중", `열 = 전체에서 신고가 많은 10개 유형${st.p >= 0 ? " + 선택 유형" : ""} · ${esc(recNote)}`),
      body: body2,
      read: `${T.w}색은 0.25~4배로 제한한 로그 척도입니다(극단값 때문에 다른 차이가 묻히지 않게). * 표시는 그 칸이 200건 미만이라 값이 쉽게 튀는 경우입니다. 높은 배수는 소수 주소의 반복 신고로 생길 수 있으니 ③ 화면에서 확인하세요.`,
      more: "구성비는 합이 100%라서 한 유형의 비중이 크면 다른 유형의 비중은 자동으로 작아집니다. 비중이 낮다고 건수가 적다는 뜻은 아닙니다." });
    // chart 3: where does the selected type gather?
    let c3;
    if (st.p < 0) {
      const quick = [...(reg.size ? reg : new Map()).entries()].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([p]) => `<button class="chipbtn" data-setp="${p}">${esc(pShort(p))}</button>`).join("");
      c3 = card({ q: "선택한 유형은 어느 지역에 모여 있나요?", what: "「지역 안에서 많은 유형」과 「유형이 많이 모인 지역」은 다른 질문입니다. 유형을 고르면 두 번째 질문에 답합니다.", body: `<div class="prompt">유형을 고르세요: ${quick}</div>` });
    } else {
      const lvlB = st.b < 0;
      const regs = lvlB ? KB.map(b => ({ name: bLabel(b), m: typeCounts("b", b), sel: false, kind: "b", id: b }))
        : CBS.map((_, i) => i).filter(i => CBB[i] === st.b).map(i => ({ name: `${cbLabel(i)} (${cbCode(i)})`, m: typeCounts("cd", i), sel: i === st.cd, kind: "cd", id: i }));
      const allT = (lvlB ? typeCounts("b", -1) : typeCounts("cd", -1)), NT = allT.get(st.p) || 0, NA = tot(allT);
      const items = regs.map(rg => { const k = rg.m.get(st.p) || 0, n = tot(rg.m);
        return { label: rg.name, value: NT ? k / NT * 100 : 0, valueText: `${NT ? (k / NT * 100).toFixed(1) : 0}% (${fmtN(k)}건)`, valueShort: `${NT ? (k / NT * 100).toFixed(1) : 0}%`, value2: NA ? n / NA * 100 : 0, value2Text: `${NA ? (n / NA * 100).toFixed(1) : 0}%`,
          hl: rg.sel, attr: ` data-set${rg.kind}="${rg.id}"`, tip: `<b>${esc(rg.name)}</b><br>${esc(pShort(st.p))} 신고의 ${NT ? (k / NT * 100).toFixed(1) : 0}% (${fmtN(k)}건)<br>모든 신고 중 이 지역 비중 ${NA ? (n / NA * 100).toFixed(1) : 0}%` }; })
        .sort((x, y) => y.value - x.value);
      const shown = lvlB ? items : items;
      c3 = card({ id: "where-c3", q: `${esc(pShort(st.p))} 신고는 어느 지역에 모여 있나요?`,
        what: `${lvlB ? "5개 자치구" : `${bLabel(st.b)}의 세부 지역`}별로, 이 유형 신고 전체 중 몇 %가 그 지역에서 나왔는지 보여 줍니다.`,
        meta: meta("% (이 유형 신고 중 비중)", "회색 = 모든 신고 중 그 지역의 비중. 파란 막대가 회색보다 길면 이 유형이 그 지역에 상대적으로 많이 모였다는 뜻", `나누는 기준(분모) = ${lvlB ? "자치구가 있는" : "세부 지역 59곳에 연결된"} ${esc(pShort(st.p))} 신고 ${fmtN(NT)}건${lvlB ? "" : " (59곳 전체 기준이라 이 자치구 막대의 합은 100%가 아님)"}`),
        body: NT ? legend([["var(--s1)", "이 유형 신고 중 비중"], ["#c9c8c3", "모든 신고 중 비중"]]) + hbars(shown, { series: [{ key: "value", color: "var(--s1)" }, { key: "value2", color: "#c9c8c3" }], w: wOf("where-body") - 40, labelW: 170, valW: 130, aria: "유형의 지역 분포" }) : emptyBox(NO_DATA),
        read: `${T.w}이 그래프는 건수의 분포입니다. 인구·주택 수를 반영하지 않았고, 한 주소의 반복 신고가 큰 몫을 차지할 수 있습니다.`,
        next: goBtn("places", "이 유형이 몇몇 주소에 몰렸는지 보기") + goBtn("when", "언제 늘어나는지 보기") + goBtn("time", "종료 기록까지 걸린 시간 보기") });
    }
    $("where-body").innerHTML = c1 + c2 + mapCard() + c3 + placeCard();
  }

  // ======================= 2. WHEN =======================
  // ---------- monthly composition (screen 2) ----------
  // Optional view-only merge for the apparent 2026-07-29 reclassification (unconfirmed). Never changes the data or other screens.
  let MERGE_WS = !PREV;   // on by default (review 2026-11-28); the previous year has no renaming
  const MERGE = {};
  [["Water System", "상수도·상수도 유지보수 (통합 보기)"], ["Water Maintenance", "상수도·상수도 유지보수 (통합 보기)"],
   ["Sewer", "하수·하수 유지보수 (통합 보기)"], ["Sewer Maintenance", "하수·하수 유지보수 (통합 보기)"]].forEach(([n, lab]) => { const i = P.indexOf(n); if (i >= 0) MERGE[i] = lab; });
  const keyOf = p => (MERGE_WS && MERGE[p]) ? "M:" + MERGE[p] : p;
  const keyLabel = k => typeof k === "string" && k.startsWith("M:") ? k.slice(2) : pShort(k);
  function monthComposition() {
    const cnt = new Map(), tot = new Array(M.length).fill(0);
    const add = (p, m, n) => { const k = keyOf(p); if (!cnt.has(k)) cnt.set(k, new Array(M.length).fill(0)); cnt.get(k)[m] += n; tot[m] += n; };
    if (st.cd >= 0) CBC.forEach(r => { if (r[0] === st.cd && (st.a < 0 || r[1] === st.a) && (!st.x || r[4] === 0)) add(r[2], r[3], r[6]); });
    else C.forEach(r => { if ((st.b < 0 || r[1] === st.b) && (st.a < 0 || r[2] === st.a) && (!st.x || r[4] === 0)) add(r[3], r[0], r[8]); });
    return { cnt, tot, N: tot.reduce((a, b) => a + b, 0) };
  }
  function monthCompCard(selName) {
    const { cnt, tot, N } = monthComposition();
    if (!N) return card({ q: "달마다 민원 구성이 어떻게 달라지나요?", body: emptyBox(NO_DATA) });
    const yr = new Map([...cnt.entries()].map(([k, a]) => [k, a.reduce((x, y) => x + y, 0)]));
    let rows = [...yr.entries()].sort((x, y) => y[1] - x[1]).slice(0, 12).map(x => x[0]);
    const selKey = st.p >= 0 ? keyOf(st.p) : null;
    if (selKey != null && !rows.includes(selKey) && yr.has(selKey)) rows.push(selKey);
    const D = M.map((_, m) => tot[m] ? 0.5 * [...cnt.entries()].reduce((t, [k, a]) => t + Math.abs(a[m] / tot[m] - yr.get(k) / N), 0) : null);
    let h = `<div class="tscroll"><table class="heat mheat"><thead><tr><th>유형</th>${M.map((_, m) => `<th class="${m === st.m ? "sel" : ""}">${mShort(m)}</th>`).join("")}<th class="num">1년 비중</th></tr></thead><tbody>`;
    rows.forEach(k => {
      const a = cnt.get(k), ys = yr.get(k) / N, isSel = k === selKey;
      const head = typeof k === "number" ? `<th data-setp="${k}" title="${esc(P[k])} · 누르면 이 유형 선택">${esc(keyLabel(k))}</th>` : `<th title="보기 전용 통합 (확인되지 않은 대응)">${esc(keyLabel(k))}</th>`;
      h += `<tr class="${isSel ? "sel" : ""}">${head}` + a.map((n, m) => {
        if (!n) return `<td class="zero" data-tip="${esc(`<b>${keyLabel(k)} · ${mLabel(m)}</b><br>신고 없음`)}">0건</td>`;
        const s = n / tot[m], lq = s / ys;
        return `<td style="background:${lqColor(lq)}" class="${n < MIN_CELL ? "small" : ""}${m === st.m ? " selc" : ""}" data-tip="${esc(`<b>${keyLabel(k)} · ${mLabel(m)}</b><br>${fmtN(n)}건 = 그 달 신고의 ${(s * 100).toFixed(1)}%<br>1년 비중 ${(ys * 100).toFixed(1)}% → ${lqTxt(lq)}${n < MIN_CELL ? "<br>200건 미만: 값이 쉽게 튐" : ""}`)}">${(s * 100).toFixed(1)}%${n < MIN_CELL ? "*" : ""}</td>`;
      }).join("") + `<td class="num">${(ys * 100).toFixed(1)}%</td></tr>`;
    });
    h += `<tr class="drow"><th title="1년 평균 구성과 같아지려면 그 달 신고의 몇 %가 다른 유형이어야 하는가">구성 차이 D</th>${D.map(v => `<td class="num">${v == null ? "-" : (v * 100).toFixed(0) + "%"}</td>`).join("")}<td></td></tr></tbody></table></div>`;
    // each month's most distinctive type (>=200 reports, >=1% of the month, highest ratio to the yearly share)
    const tops = M.map((_, m) => {
      let best = null;
      cnt.forEach((a, k) => { const n = a[m]; if (n < MIN_CELL || !tot[m] || n / tot[m] < 0.01) return; const lq = (n / tot[m]) / (yr.get(k) / N); if (!best || lq > best.lq) best = { k, n, lq, s: n / tot[m] }; });
      return best;
    });
    const renamed = k => typeof k === "number" && ["Water Maintenance", "Sewer Maintenance", "Water System", "Sewer"].includes(P[k]);
    const topList = tops.map((b, m) => b && b.lq >= 1.5 ? `<li><b>${mLabel(m)}</b> ${esc(keyLabel(b.k))} ${(b.s * 100).toFixed(1)}% (${lqTxt(b.lq)}, ${fmtN(b.n)}건)${renamed(b.k) ? ' <span class="tag warn">이름 변경 영향일 수 있음 — 위 체크 상자로 합쳐 보기</span>' : ""}</li>` : "").join("");
    const dmax = D.reduce((b, v, i) => (v != null && v > (D[b] || 0)) ? i : b, 0), dmin = D.reduce((b, v, i) => (v != null && v < (D[b] == null ? 9 : D[b])) ? i : b, 0);
    const reclassShown = rows.some(k => typeof k === "number" && MERGE[k]) || rows.some(k => typeof k === "string");
    return card({ id: "when-mc", q: "달마다 민원 구성이 어떻게 달라지나요?",
      what: `선택한 지역·기관 조건(${esc(selName)})에서, 각 달 신고 중 각 유형이 차지하는 비중입니다. 색은 그 비중이 1년 평균 비중의 몇 배인지입니다. 유형 이름을 누르면 그 유형을 선택합니다.`,
      meta: meta("% (그 달 신고 중 비중) · 색 = 1년 평균 대비 배수", "같은 조건의 1년 전체 비중", `나누는 기준(분모) = 그 달의 모든 유형 신고 (일부 시간만 수집된 첫날·마지막 날 포함) · 1년 ${fmtN(N)}건 · 유형 조건은 이 표에서 행 강조로만 씀`),
      body: (PREV ? "" : `<label class="tgl"><input type="checkbox" id="ws-merge"${MERGE_WS ? " checked" : ""}> 상수도·하수의 이름 변경(2026-07-29) 전후를 합쳐 보기 <small>(기본으로 켜짐, 이 표에서만, 확인되지 않은 대응. 끄면 원래 유형 이름대로)</small></label>`) +
        legend([["rgb(42,120,214)", "1년 평균보다 낮음"], ["#f3f3f0", "1년 평균과 같음"], ["rgb(227,73,72)", "1년 평균보다 높음 (색은 0.25~4배로 제한)"]]) + h +
        (topList ? `<h4 class="minih">달마다 가장 두드러진 유형 (200건 이상, 그 달 비중 1% 이상, 1년 대비 1.5배 이상)</h4><ul class="cand">${topList}</ul>` : ""),
      read: `${T.f}구성이 1년 평균과 가장 다른 달은 ${mLabel(dmax)}(구성 차이 ${(D[dmax] * 100).toFixed(0)}%), 가장 비슷한 달은 ${mLabel(dmin)}(${(D[dmin] * 100).toFixed(0)}%)입니다. ` +
        `${T.w}구성비는 합이 100%라서 한 유형이 늘면 다른 유형의 비중은 자동으로 줄어듭니다(비중이 줄었다고 건수가 준 것은 아님). 특정 달에 크게 튄 칸은 한 주소나 특정 날 때문일 수 있으니 아래 일별 그래프와 3번 화면에서 확인하세요. 위쪽 「기준 연도」로 다른 해의 같은 표를 볼 수 있지만, 두 해만으로 매년 반복되는 계절성이라고 단정할 수는 없습니다.`,
      more: (PREV ? "<b>지난해에는</b> 상수도·하수·유해 물질의 이름 변경이 없었습니다(옛 이름이 1년 내내 쓰임, reports/revalidation_report.md 5절). 그래서 합쳐 보기 체크 상자를 두지 않았습니다. 아래 설명은 올해 자료에 대한 것입니다.<br>" : "") + `<b>분류 변경으로 보이는 점</b>: 환경보호국(DEP)의 「상수도(Water System)」와 「하수(Sewer)」는 2026-07-29에 신고가 끝나고, 같은 내용(소화전, 누수, 탁한 물 등)이 「상수도 유지보수(Water Maintenance)」·「하수 유지보수(Sewer Maintenance)」로 이어집니다. 그래서 8~10월의 「유지보수」 비중이 높게 나오는 것은 민원 변화가 아니라 이름 변경의 영향입니다. 이 표에서는 기본으로 두 이름을 합쳐 보여 주고, 위 체크 상자를 끄면 원래 유형대로 봅니다. 공식 공지로 확인한 대응은 아닙니다. 다른 화면과 원자료는 바뀌지 않습니다.<br>` +
        `구성 차이 D = 0.5 × 합계(|그 달 유형 비중 − 1년 유형 비중|), 모든 유형 사용. 자세한 내용: <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=monthly_composition_report" target="_blank" rel="noopener">월별 구성 보고서</a>` +
        (reclassShown ? "" : "") });
  }
  // ---------- weather vs complaint surges (reports/weather_report.md) ----------
  let WX_G = null;
  const WX_MAP = { "Snow or Ice": "snow_ice", "HEAT/HOT WATER": "heat", "Street Condition": "pothole", "Water System": "hydrant", "Water Maintenance": "hydrant",
    "Sewer": "sewer_flood", "Sewer Maintenance": "sewer_flood", "Damaged Tree": "tree", "Noise - Street/Sidewalk": "noise_street", "Noise - Residential": "noise_res" };
  const WX_COL = { snow: "#9ec5f4", cold: "#c9d3e0", hot: "#f6b98a", heavy_rain: "#a8d5ba", windy: "#e3d3a6" };
  // all complaint groups x related weather at a glance (review 2026-11-28: the pothole result was hidden behind the selector)
  function wxOverview(W) {
    const EVO = ["snow", "cold", "heavy_rain", "hot", "windy"], EV = W.inputs.events;
    const cell = r => { if (!r) return '<span class="wxc na">·</span>';
      const v = r.rel_main, cls = /많음/.test(r.status) ? "up" : /적음/.test(r.status) ? "down" : "flat";
      return `<span class="wxc ${cls}" data-tip="${esc(`<b>${r.label} · ${r.event_label}</b><br>평소의 ×${v.toFixed(2)} · ${r.status}`)}">×${v >= 10 ? v.toFixed(0) : v.toFixed(1)}</span>`; };
    const rows = W.groups.filter(g => g.id !== "all").map(g => [esc(g.label), ...EVO.map(e => cell(W.compare.find(x => x.group === g.id && x.event === e && x.related)))]);
    return `<h4 class="minih">신고 분야 × 날씨 한눈에 (관련 있는 날씨만)</h4>` + table(["신고 분야", ...EVO.map(e => esc(EV[e].label.replace(/ \(.*\)$/, "")))], rows, { num: [1, 2, 3, 4, 5] }) +
      `<p class="note"><span class="wxc up">붉은색</span> = 기준을 바꿔도 많음, <span class="wxc down">파란색</span> = 기준을 바꿔도 적음, 회색 = 차이 작음, · = 관련 날씨로 정하지 않음. 아래에서 신고 분야를 고르면 하루 단위 그래프와 표를 봅니다.</p>`;
  }
  function weatherCard() {
    if (BOTH) return cmpCard("weather"); const W = window.WEATHER_DATA; if (!W) return "";
    const fromSel = st.p >= 0 ? WX_MAP[P[st.p]] : null;
    const g = WX_G || fromSel || "snow_ice", G = W.groups.find(x => x.id === g), D = W.daily;
    const EV = W.inputs.events, evLab = e => EV[e].label;
    const [cnt, usual] = D[g];
    // chart: daily count vs usual level, symlog-ish y, event windows shaded
    const Wd = 900, H = 230, L = 44, Rr = 10, Tp = 10, B = 26, n = D.date.length, pw = Wd - L - Rr, ph = H - Tp - B;
    const tr = v => Math.log10(1 + Math.max(0, v)), maxY = Math.max(...cnt.map(tr), ...usual.map(v => tr(v || 0)), 1);
    const X = i => L + (i + 0.5) / n * pw, Y = v => Tp + ph - tr(v) / maxY * ph;
    let svg = "";
    G.related.forEach(e => D.windows[e].forEach((f, i) => { if (f) svg += `<rect x="${(X(i) - pw / n / 2).toFixed(1)}" y="${Tp}" width="${(pw / n + 0.4).toFixed(1)}" height="${ph}" fill="${WX_COL[e]}" opacity="0.75"/>`; }));
    [1, 10, 100, 1000, 10000, 100000].filter(v => tr(v) <= maxY).forEach(v => { svg += `<line x1="${L}" x2="${Wd - Rr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--grid)"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="12" fill="var(--muted)">${v >= 10000 ? v / 10000 + "만" : v >= 1000 ? v / 1000 + "천" : v}</text>`; });
    D.date.forEach((d, i) => { if (d.slice(8) === "01" || i === 0) svg += `<text x="${X(i)}" y="${H - 8}" font-size="12" fill="var(--muted)" text-anchor="middle">${+d.slice(5, 7)}월</text>`; });
    const path = arr => arr.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v || 0).toFixed(1)}`).join("");
    svg += `<path d="${path(usual)}" fill="none" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="4 3"/><path d="${path(cnt)}" fill="none" stroke="var(--s1)" stroke-width="1.6"/>`;
    D.date.forEach((d, i) => { const evs = Object.keys(EV).filter(e => D.events[e][i]).map(evLab);
      svg += `<rect class="hit" x="${(X(i) - pw / n / 2).toFixed(1)}" y="${Tp}" width="${(pw / n).toFixed(2)}" height="${ph}" fill="transparent" data-tip="${esc(`<b>${d}</b><br>신고 ${fmtN(cnt[i])}건 · 평소 ${fmtN(Math.round(usual[i] || 0))}건<br>최고 ${D.tmax[i]}°C · 최저 ${D.tmin[i]}°C · 강수(녹은 눈 포함) ${D.prcp[i]}mm · 새로 내린 눈 ${D.snow[i]}mm${evs.length ? "<br>" + evs.join(", ") : ""}`)}"/>`; });
    const chart = `<div class="legend"><span><i style="background:var(--s1)"></i>하루 신고 수</span><span><i style="background:var(--muted)"></i>평소 수준 (같은 달·같은 요일 중앙값, 점선)</span>${G.related.map(e => `<span><i style="background:${WX_COL[e]}"></i>${esc(evLab(e))}</span>`).join("")}<span>세로축: 로그 눈금</span></div>` +
      `<svg class="chart" viewBox="0 0 ${Wd} ${H}" role="img" aria-label="하루 신고 수와 날씨 사건">${svg}</svg>`;
    const cmp = W.compare.filter(r => r.group === g).sort((a, b) => (b.related - a.related) || (b.rel_main - a.rel_main));
    const fx = v => `×${v >= 10 ? v.toFixed(0) : v.toFixed(2)}`;
    const tbl = table(["날씨 사건", "비교 기간 날 수", "평소 대비 (사건 기간 ÷ 같은 달 다른 날)", "가장 큰 하루 제외", "집중 주소 제외", "판정"],
      cmp.map(r => ({ cls: r.related ? "hlrow" : "", cells: [esc(r.event_label) + (r.related ? "" : " <small>(참고)</small>"), fmtN(r.event_days), `<b>${fx(r.rel_main)}</b>`, fx(r.rel_drop_max), fx(r.rel_no_focus), esc(r.status)] })), { num: [1, 2, 3, 4] });
    const clo = W.closure.filter(r => r.group === g);
    const cloT = clo.length ? details("날씨 사건 때 종료 기록이 늦어졌나요? (단순 비교)", table(["날씨 사건", "사건 기간 접수", "7일 안에 종료 기록 없음: 사건 기간", "같은 달 다른 날"],
      clo.map(r => [esc(r.event_label), fmtN(r.n_event), `${r.open7_event_pct.toFixed(1)}%`, `${r.open7_other_pct.toFixed(1)}%`]), { num: [1, 2, 3] }) + `<p class="note">세부 유형·지역을 맞추지 않은 단순 비교입니다. 관찰 마감 ${YR.obs} 가정.</p>`) : "";
    const top = W.top.filter(r => r.group === g);
    const topT = details("평소보다 가장 크게 늘어난 5일과 그날 날씨 (평소 대비 배율 순, 건수 순이 아님)", table(["날짜", "신고 (평소)", "눈 (전날)", "쌓인 눈", "강수·녹은 눈 포함 (전날)", "최고 / 최저", "날씨 사건"],
      top.map(r => [`${r.date} (${r.dow})`, `${fmtN(r.n)} (${fmtN(Math.round(r.usual))})`, `${r.snow_mm} (${r.snow_prev_mm})mm`, `${r.snow_depth_mm ?? "-"}mm`, `${r.prcp_mm} (${r.prcp_prev_mm})mm`, `${r.tmax} / ${r.tmin}°C`, esc(r.events || "-")]), { num: [1] }));
    const sel = `<label class="tgl">신고 분야 <select id="wx-g">${W.groups.map(x => `<option value="${x.id}"${x.id === g ? " selected" : ""}>${esc(x.label)}</option>`).join("")}</select></label>`;
    // previous year: the sentence is built from that year's table (the fixed sentences below describe this year)
    const readPrev = () => { const rel = cmp.filter(r => r.related);
      return rel.length ? `${T.f}지난해 ${esc(G.label)}: ` + rel.map(r => `${esc(r.event_label)} 때 평소의 ${fx(r.rel_main)}(${esc(r.status)})`).join(", ") + ". 올해 결과와의 차이는 따로 검증하지 않았습니다." : ""; };
    const READ = PREV ? readPrev() : {
      snow_ice: `${T.f}눈이 온 날부터 2일 동안 평소의 약 14배, 혹한 때 약 12배였습니다.`,
      heat: `${T.f}최저 -7°C 이하인 날에는 평소의 약 1.9배였습니다. 10월 중순의 급증은 날씨 사건이 아니라 난방 시즌 시작 무렵입니다.`,
      pothole: `${T.f}눈·추위가 온 날에는 오히려 평소보다 적었습니다(약 0.8배). 큰비 때는 평소와 비슷했습니다. 평소보다 가장 크게 늘어난 날은 2월 폭설이 녹던 2/26~28(평소의 2~2.6배)이고, 건수가 가장 많은 날은 3월(3/13 1,133건)입니다. ${T.m}3월 집중은 그날 날씨보다 겨울 뒤 한꺼번에 드러나는 모습에 가까워 보입니다(확인 안 됨).`,
      hydrant: `${T.f}최고 32°C 이상인 날 평소의 약 3.4배였습니다. 단순 비교로는 이때 빨리 종료 기록이 남았지만, 즉시 종료되는 소화전 긴급 신고가 몰린 영향입니다. 세부 유형·자치구·월을 맞추면 신고가 몰릴 때 오히려 조금 늦어졌습니다(+3%p, surge_delay_report).`,
      sewer_flood: `${T.f}큰비(강수 25mm 이상, 눈이 온 날 제외)가 온 날과 다음 날 평소의 약 3.2배였습니다.`,
      tree: `${T.f}큰비 때 약 2.0배, 바람 센 날 약 2배였습니다. 2026-06-07처럼 센트럴파크에 큰비가 없었던 급증은 국지적 폭풍일 수 있습니다.`,
      noise_street: `${T.f}더운 날에도 차이가 작고(약 1.2배), 비·추위·바람 센 날에는 적었습니다.`,
      noise_res: `${T.f}어느 날씨에서도 평소와 비슷했습니다.`,
      all: `${T.f}전체 신고는 추운 날에만 약 1.3배였고, 다른 날씨에서는 평소와 비슷했습니다.` }[g];
    return card({ id: "when-wx", cls: "fixed", q: "날씨가 궂은 날 관련 민원이 늘어나나요?",
      what: `<span class="fixtag">위 조건과 관계없는 전체 결과 (유형을 고르면 관련 분야를 먼저 보여 줌)</span> 눈·추위·더위·큰비·강풍이 있던 날의 신고를 「같은 달·같은 요일의 평소 수준」과 비교합니다.`,
      meta: meta("건 (로그 눈금), 배", "사건 기간 vs 같은 달의 다른 날", `뉴욕시 전체 · 하루 전체가 포함된 날 ${YR.first_full} ~ ${YR.last_full} · 날씨: NOAA 센트럴파크 관측소 1곳`),
      body: wxOverview(W) + sel + chart + tbl + cloT + topT,
      read: `${READ} ${T.w}관측소 1곳의 날씨로 뉴욕시 전체를 대신했고, 눈·비·바람·추위가 같은 날 겹친 경우가 많아 어느 날씨 때문인지 나눌 수 없습니다. 함께 움직였다는 관찰이지 원인이 아닙니다.`,
      more: `날씨 사건: 눈 = 새로 내린 눈 25mm 이상(그날~2일 뒤), 큰비 = 강수 25mm 이상이고 새로 내린 눈 10mm 미만(그날~다음 날, NOAA 강수량에는 녹은 눈이 들어가므로 눈 온 날은 뺌, 2026-11-28 수정), 더운 날 = 최고 32°C 이상(그날), 추운 날 = 최저 -7°C 이하(그날~다음 날), 바람 센 날 = 하루 평균 풍속 상위 5%(${(+W.inputs.wind_top5_cut_ms).toFixed(1)} m/s 이상, 그날~다음 날). 「비교 기간 날 수」 = 사건이 있던 날과 그 뒤 비교 기간에 든 날의 수(예: 눈이 온 날 9일 → 그날~2일 뒤를 합쳐 20일). 하루 배율 = (신고+1) ÷ (평소+1), 평소 = 같은 달·같은 요일 중앙값. 판정: 기본·가장 큰 하루 제외·집중 주소 제외 모두 ×1.25 이상이면 「많음 (유지)」, 모두 ×0.8 이하이면 「적음 (유지)」. 「(참고)」 행은 관련이 적은 날씨로, 사건이 겹쳐서 생긴 차이일 수 있습니다. 자세한 내용: 날씨 보고서(reports/weather_report.md)` });
  }
  // ---------- two-year view: analysis cards shown side by side, not pooled (reports/year_dashboard_report.md) ----------
  function cmpCard(kind) {
    const CD = window.COMPARE_DATA;
    const tag = `<span class="fixtag">두 해 나란히 · 합치지 않음</span>`;
    const more = `각 해를 같은 방식으로 따로 계산한 결과를 나란히 놓았습니다. 관찰 기간이 해마다 따로 정해져 있어 두 해를 섞어 다시 계산하지 않았습니다. 차이가 우연인지는 검정하지 않았습니다. 자세한 내용: <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=year_dashboard_report" target="_blank" rel="noopener">대시보드 지난해 화면 보고서</a>`;
    const only = (q, why) => card({ q, cls: "fixed", what: `${tag} ${why}`, body: `<p class="note">위쪽 「기준 연도」에서 올해 또는 지난해를 고르면 이 카드의 연도별 결과를 볼 수 있습니다.</p>` });
    if (!CD) return only("연도별 결과", "두 해 비교표를 불러오지 못했습니다.");
    const f2 = v => v == null ? "-" : `×${(+v).toFixed(2)}`, f1 = v => v == null ? "-" : (+v).toFixed(1), pp = v => v == null ? "-" : `${v > 0 ? "+" : ""}${(+v).toFixed(1)}%p`;
    const pN = n => KO[n] || n, bN = b => BKO[b] || b;
    const same = (a, b) => a === b ? "" : ' <span class="tag warn">다름</span>';
    if (kind === "weather") {
      const r = CD.weather, k = r.filter(x => x.status_prev === x.status_cur).length;
      return card({ id: "when-wx", cls: "fixed", q: "날씨가 궂은 날 관련 민원이 늘어나나요? (두 해 나란히)", what: `${tag} 같은 달·같은 요일의 평소 수준과 비교한 배율입니다(센트럴파크 관측소).`,
        meta: meta("배", "날씨 사건 기간 vs 같은 달 다른 날", "각 해 하루 전체가 포함된 날"),
        body: table(["신고 분야", "날씨", "지난해", "올해"], r.map(x => [esc(x.label), esc(x.event_label), `${f2(x.rel_main_prev)} <small>${esc(x.status_prev)}</small>`, `${f2(x.rel_main_cur)} <small>${esc(x.status_cur)}</small>${same(x.status_prev, x.status_cur)}`]), { num: [2, 3] }),
        read: `${T.f}관련 날씨 ${r.length}개 조합 중 ${k}개는 두 해의 판정이 같았습니다. ${T.w}함께 움직였다는 관찰이지 원인이 아닙니다.`, more });
    }
    if (kind === "surge") {
      const r = CD.surge;
      return card({ id: "time-c6", cls: "fixed", q: "신고가 몰리면 종료 기록이 늦어지나요? (두 해 나란히)", what: `${tag} 같은 자치구·세부 유형·접수 월끼리 맞춰, 신고가 평소의 2배 이상 몰렸을 때와 평소의 「N일 안에 종료 기록 없음」 차이를 비교합니다.`,
        meta: meta("%p", "몰림 − 평소 (비슷한 조건끼리 비교)", "4개 업무"),
        body: table(["업무", "기간", "지난해: 몰림 신고 · 차이 · 판정", "올해: 몰림 신고 · 차이 · 판정"], r.map(x => [esc(x.label), x.metric === "open7" ? "7일" : "30일",
          `${fmtN(x.n_t_prev)}건 · <b>${pp(x.diff_main_prev)}</b> · <small>${esc(x.status_prev)}</small>`, `${fmtN(x.n_t_cur)}건 · <b>${pp(x.diff_main_cur)}</b> · <small>${esc(x.status_cur)}</small>`]), {}),
        read: `${T.f}지난해에는 「몰림」에 해당하는 신고가 훨씬 적었고, 올해 「유지」였던 결과가 지난해에는 반복되지 않았습니다(예: 손상된 나무 7일). ${T.c}한 해의 결과로만 읽으세요.`, more });
    }
    if (kind === "rereport") {
      const o = CD.rereport.filter(x => x.unit === "request" && x.scope === "all"), g = y => o.find(x => x.year === y) || {};
      return card({ id: "time-c4", cls: "fixed", q: "종료 뒤 같은 주소에서 다시 신고가 들어오나요? (두 해 나란히)", what: `${tag} 종료 뒤 N일 안에 같은 번지 주소·같은 유형으로 새 신고가 들어온 비율입니다(각 해 파일 안에서만 찾음).`,
        meta: meta("%", "지난해 / 올해", "번지 주소의 종료 신고"),
        body: `<div class="kpis">${[["7일 안 재접수", g("prev").rate_7d, g("cur").rate_7d], ["30일 안 재접수", g("prev").rate_30d, g("cur").rate_30d]].map(([l, a, b]) => `<div class="kpi"><div class="lab">${l}</div><div class="val">${f1(a)}% <small>/ ${f1(b)}%</small></div><div class="sub">지난해 / 올해</div></div>`).join("")}</div>` +
          table(["유형", "지난해 7일 · 30일", "올해 7일 · 30일"], CD.rereport_type.map(x => [esc(pN(x.problem)), `${f1(x.rate_7d_prev)}% · ${f1(x.rate_30d_prev)}%`, `${f1(x.rate_7d_cur)}% · ${f1(x.rate_30d_cur)}%`]), { num: [1, 2] }) +
          details("난방·온수: 종료 문구별", table(["종료 문구", "지난해 7일 · 30일", "올해 7일 · 30일"], CD.rereport_heat.map(x => [esc(x.rcat), `${f1(x.rate_7d_prev)}% · ${f1(x.rate_30d_prev)}%`, `${f1(x.rate_7d_cur)}% · ${f1(x.rate_30d_cur)}%`]), { num: [1, 2] })),
        read: `${T.w}재접수는 해결 실패가 아닙니다. 같은 건물의 다른 세대, 새 문제, 같은 사람의 재신고를 구분할 수 없습니다.`, more });
    }
    if (kind === "building") {
      return card({ id: "places-bld", cls: "fixed", q: "건물 규모를 감안해도 난방 신고가 많은 곳은? (두 해 나란히)", what: `${tag} 모든 주거 1,000세대당 난방 신고가 있었던 날(PLUTO 세대 수, 현재 시점 값).`,
        meta: meta("신고일", "지난해 / 올해", "난방·온수 신고"),
        body: table(["자치구", "지난해", "올해"], CD.building.map(x => [esc(bN(x.borough)), f1(x.report_days_per_1000_units_prev), f1(x.report_days_per_1000_units_cur)]), { num: [1, 2] }) +
          `<h4 class="minih">세부 지역 상위 10곳 (올해 순)</h4>` + table(["지역", "지난해 (순위)", "올해 (순위)"], CD.building_cb.map(x => [esc(`${bN(x.cb.slice(3))} ${+x.cb.slice(0, 2)}`), `${f1(x.days_per_1000_prev)} (${x.rank_per_unit_prev}위)`, `${f1(x.days_per_1000_cur)} (${x.rank_per_unit_cur}위)`]), { num: [1, 2] }),
        read: `${T.f}자치구 순서와 세부 지역 상위권이 두 해 거의 같습니다(59곳 순위 상관 0.985). ${T.w}건물주·기관 평가가 아닙니다.`, more });
    }
    if (kind === "place") {
      return card({ id: "where-place", cls: "fixed", q: "장소 바로 옆에서는 어떤 신고가 더 많은가요? (두 해 나란히)", what: `${tag} 장소(OpenStreetMap, 현재 시점) 100m 안 신고 중 그 유형 비중 ÷ 100~400m 비중.`,
        meta: meta("배", "100m 안 vs 100~400m", "좌표가 있는 신고"),
        body: table(["장소", "기대 유형", "지난해", "올해"], CD.place.map(x => [esc(x.cat), esc(pN(x.problem)), `${f2(x.ratio_prev)} <small>(${fmtN(x.n_near_prev)}건)</small>`, `${f2(x.ratio_cur)} <small>(${fmtN(x.n_near_cur)}건)</small>`]), { num: [2, 3] }),
        read: `${T.f}술집 옆 상업시설 소음, 역 옆 노숙인 지원, 공원 옆 공원 소음은 두 해 비슷합니다. 학교 옆 「교통」은 올해만 높습니다(한 주소의 영향). ${T.w}신고 좌표는 신고된 주소이며 발생원이 아닙니다.`, more });
    }
    if (kind === "repeat_profile") {
      const r = CD.repeat_profile, k = r.filter(x => x.same_side).length;
      return card({ id: "places-rpt", cls: "fixed", q: "어떤 주소가 「반복 신고 주소」가 되나요? (두 해 나란히)", what: `${tag} 모델의 가능성 배수(오즈비) 가운데 한 해라도 ×1.25 이상 또는 ×0.8 이하인 항목입니다(기준: 브루클린·엘리베이터 없는 아파트·1920~46년·6~19세대).`,
        meta: meta("몇 배 되기 쉬운가 (오즈비)", "지난해 / 올해", "6개 유형"),
        body: table(["유형", "항목", "지난해", "올해"], r.map(x => ({ cls: x.same_side ? "" : "small", cells: [esc(pN(x.type)), esc(x.term), f2(x.odds_ratio_prev), f2(x.odds_ratio_cur) + (x.same_side ? "" : ' <span class="tag warn">방향 다름</span>')] })), { num: [2, 3] }),
        read: `${T.f}이 ${r.length}개 항목 중 ${k}개가 두 해 모두 같은 쪽(1보다 큼/작음)입니다. 세대 수가 가장 큰 차이를 만드는 점이 같습니다. ${T.w}건물주·기관 평가가 아닙니다.`, more });
    }
    if (kind === "matched") {
      return card({ id: "time-c3", cls: "fixed", q: "비슷한 업무끼리 맞추면 자치구 차이가 남나요? (두 해 나란히)", what: `${tag} 절반의 신고가 종료 기록에 도달한 시간: 해당 자치구 vs 나머지 네 곳, 단순 비교와 같은 업무끼리 맞춘 비교.`,
        meta: meta("시간", "해당 자치구 / 나머지 네 곳", "각 해 관찰 마감 11-11"),
        body: table(["자치구", "지난해 단순", "지난해 맞춤", "올해 단순", "올해 맞춤"], CD.matched.map(x => [esc(bN(x.borough)), `${f1(x.raw_t_prev)} / ${f1(x.raw_o_prev)}`, `<b>${f1(x.adj_t_main_prev)} / ${f1(x.adj_o_main_prev)}</b>`, `${f1(x.raw_t_cur)} / ${f1(x.raw_o_cur)}`, `<b>${f1(x.adj_t_main_cur)} / ${f1(x.adj_o_main_cur)}</b>`]), { num: [1, 2, 3, 4] }),
        read: `${T.f}올해는 맞추면 브롱크스 차이가 거의 사라지지만, 지난해에는 맞춘 뒤에도 약 1.75배가 남았습니다. 맨해튼·스태튼아일랜드는 두 해 모두 맞추면 방향이 바뀝니다. ${T.c}지난해 브롱크스의 어떤 업무에서 차이가 남는지는 확인하지 않았습니다. ${T.w}기관이나 지역의 성과로 읽지 마세요.`, more });
    }
    if (kind === "repeat") {
      const L = { addresses: "번지 주소", reports: "번지 주소 신고", addr_ge2_pct: "2건 이상 신고된 주소 비중 (%)", reports_at_ge2_pct: "그 주소들에서 나온 신고 비중 (%)", top_1pct_addr_share: "상위 1% 주소의 신고 비중 (%)", top_10pct_addr_share: "상위 10% 주소의 신고 비중 (%)" };
      const r = CD.repeat.filter(x => L[x.item]);
      return card({ id: "places-c3", cls: "fixed", q: "신고는 여러 주소에 퍼져 있나요, 같은 주소의 반복인가요? (두 해 나란히)", what: `${tag} 번지가 있는 주소의 신고 기준, 각 해 안에서 계산.`,
        meta: meta("곳, 건, %", "지난해 / 올해", "번지 주소"),
        body: table(["항목", "지난해", "올해"], r.map(x => [L[x.item], x.prev >= 1000 ? fmtN(x.prev) : f1(x.prev), x.cur >= 1000 ? fmtN(x.cur) : f1(x.cur)]), { num: [1, 2] }),
        read: `${T.f}두 해 모두 신고의 92% 이상이 2건 이상 신고된 주소에서 나왔습니다. ${T.w}다시 신고됐다는 것이 해결 실패나 재발이라는 뜻은 아닙니다.`, more });
    }
    if (kind === "poi") return only("신고가 몰린 주소: 주변 장소 때문인가요?", "상위 30개 주소가 해마다 달라 두 해를 합치거나 나란히 놓지 않았습니다.");
    if (kind === "nycha") return only("공공임대주택(NYCHA)에서는 어떤 신고가 들어오나요?", "연도별로만 계산했습니다(세대 대비 순위 상관은 두 해 모두 0.99).");
    return "";
  }

  // ---------- spike-day clues: what else is known about the busiest days (build_spike_data.py) ----------
  const EVK = { "Parade": "퍼레이드", "Street Festival": "거리 축제", "Athletic Race / Tour": "달리기·투어", "Stationary Demonstration": "집회", "Religious Event": "종교 행사",
    "Single Block Festival": "블록 축제", "Open Culture": "오픈 컬처", "Special Event": "특별 행사" };
  const EVR = { "Parade": 1, "Street Festival": 2, "Athletic Race / Tour": 3, "Stationary Demonstration": 4, "Religious Event": 5, "Single Block Festival": 6, "Open Culture": 7, "Special Event": 8 };
  function spikeClues(ds) {
    const SD = window.SPIKE_DATA; if (!SD || !ds.length) return "";
    const key = st.b >= 0 && st.p >= 0 ? `bp:${B[st.b]}|${P[st.p]}` : st.b >= 0 ? `b:${B[st.b]}` : st.p >= 0 ? `p:${P[st.p]}` : "c";
    const E = SD.entries[key] || {}, bo = st.b >= 0 ? B[st.b] : null;
    const prevDay = d => { const t = new Date(d + "T12:00:00"); t.setDate(t.getDate() - 1); return t.toISOString().slice(0, 10); };
    const DOW = ["일", "월", "화", "수", "목", "금", "토"];
    const wxTxt = d => {
      const w = SD.weather[d], w0 = SD.weather[prevDay(d)]; if (!w) return "-";
      const [tx, tn, pr, sn] = w, tags = [];
      // precipitation includes melted snow, so heavy rain is flagged only when little snow fell that day
      if ((sn || 0) >= 25 || (w0 && (w0[3] || 0) >= 25)) tags.push("큰눈");
      if (((pr || 0) >= 25 && (sn || 0) < 10) || (w0 && (w0[2] || 0) >= 25 && (w0[3] || 0) < 10)) tags.push("큰비");
      if (tx != null && tx >= 32) tags.push("더위"); if (tn != null && tn <= -7) tags.push("추위"); if (w[5] != null && w[5] >= SD.wind_cut_ms) tags.push("강풍");
      return `${tags.length ? `<b>${tags.join("·")}</b><br>` : ""}<small>최고 ${tx ?? "-"}° 최저 ${tn ?? "-"}° · 강수(녹은 눈 포함) ${pr ?? 0}mm · 눈 ${sn ?? 0}mm${w0 && (w0[3] > 0 || w0[2] >= 10) ? ` (전날 강수 ${w0[2]}mm·눈 ${w0[3]}mm)` : ""}</small>`;
    };
    const evTxt = d => {
      const day = SD.events[d] || {}; const boros = bo ? [bo] : Object.keys(day);
      const n = boros.reduce((t, b) => t + ((day[b] && day[b].n) || 0), 0);
      const top = boros.flatMap(b => ((day[b] && day[b].top) || []).map(t => ({ b, t }))).sort((x, y) => (EVR[x.t[0]] || 9) - (EVR[y.t[0]] || 9)).slice(0, bo ? 4 : 3);
      if (!n) return `<small>${SD.events[d] ? "허가 기록 없음" : "자료 없음"}</small>`;
      return `<small>스포츠 외 행사 허가 ${fmtN(n)}건${bo ? "" : " (5개 자치구)"}</small>` + (top.length ? "<br>" + top.map(({ b, t }) => `<small><b>${esc(EVK[t[0]] || t[0])}</b> ${esc(t[1])}${bo ? "" : ` (${esc(BKO[b] || b)})`} ${esc(t[3])}~</small>`).join("<br>") : "<br><small>퍼레이드·축제·집회 등은 없음</small>");
    };
    const rows = ds.map(d => {
      const e = E[d]; const wd = DOW[new Date(d + "T12:00:00").getDay()];
      const ex = e ? [...(e.x || []).map(([k, n, u]) => `${esc(pShort(P.indexOf(k)) || KO[k] || k)} +${fmtN(n - (u || 0))}`), ...(e.bx || []).map(([k, n, u]) => `${esc(BKO[k] || k)} +${fmtN(n - (u || 0))}`)] : [];
      const hol = SD.holidays[d] || SD.holidays[prevDay(d)] && `전날 ${SD.holidays[prevDay(d)]}`;
      return [`${d} (${wd})`, e ? `${fmtN(e.n)}${e.u != null ? ` <small>/ 평소 ${fmtN(e.u)} (×${(e.n / Math.max(1, e.u)).toFixed(1)})</small>` : ""}` : "-",
        ex.length ? ex.slice(0, 4).join("<br>") : "-", e && e.fo ? `${fmtN(e.fo)} <small>(${pct(e.fo, e.n)})</small>` : "-", wxTxt(d), hol ? esc(hol) : "-", evTxt(d)];
    });
    return `<h4 class="minih">그날 무슨 일이 있었나요? (위 5일)</h4>` +
      table(["날짜", "신고 / 평소", "평소보다 많았던 것", "집중 주소", "날씨 (센트럴파크)", "휴일", `허가 행사${bo ? ` (${esc(BKO[bo] || bo)})` : ""}`], rows, { num: [1, 3] }) +
      `<p class="note">평소 = 같은 요일의 1~4주 전후 값의 중앙값(하루 전체가 있는 날만). ${key.startsWith("bp:") ? "지역과 유형을 모두 골라 「평소보다 많았던 것」은 더 나누지 않습니다." : `「평소보다 많았던 것」은 ${key === "c" ? "평소보다 늘어난 유형과 자치구" : key.startsWith("b:") ? "그 자치구 안에서 늘어난 유형" : "그 유형이 늘어난 자치구"}입니다.`} 행사는 NYC 허가 행사 자료에서 그날 있었던 72시간 이하 스포츠 외 행사 허가이고, 퍼레이드·축제·달리기·집회·종교 행사·음악 행사 이름만 골라 보여 줍니다.</p>` +
      `<p class="warnline">${T.w}같은 날 일어난 일을 나란히 놓은 것입니다. 허가는 실제 개최·관객 수를 증명하지 않고, 행사나 날씨가 있었다고 그것이 신고 급증의 원인이라는 뜻이 아닙니다. 「집중 주소」 비중이 크면 한 주소의 연속 접수가 급증의 큰 몫입니다.</p>`;
  }
  // ---------- year-over-year change by type (review 2026-11-28) ----------
  // whole days only (11-02 .. 10-30 in both years, 363 days each); renamed types counted together; region and agency
  // conditions apply, type and month conditions do not (the card compares whole years)
  const SAME_NAME = { "Water Maintenance": "Water System", "Sewer Maintenance": "Sewer", "Hazardous Material": "Hazardous Materials" };
  function yoyCard() {
    const Dp = YR.data && YR.data.prev && YR.data.prev.DASHBOARD_DATA, Dc = YR.data && YR.data.cur && YR.data.cur.DASHBOARD_DATA;
    if (!Dp || !Dc) return "";
    const bN = st.b >= 0 ? B[st.b] : null, aN = st.a >= 0 ? A[st.a] : null;
    const tally = DD => {
      const d = DD.dims, bi = bN ? d.boroughs.indexOf(bN) : -1, ai = aN ? d.agencies.indexOf(aN) : -1;
      const all = new Map(), nof = new Map(); let t = 0, tx = 0;
      if ((bN && bi < 0) || (aN && ai < 0)) return { all, nof, t, tx };
      DD.counts.rows.forEach(r => {
        if (r[5] !== 1 || (bN && r[1] !== bi) || (aN && r[2] !== ai)) return;
        const raw = d.problems[r[3]], k = SAME_NAME[raw] || raw || "(유형 없음)";
        all.set(k, (all.get(k) || 0) + r[8]); t += r[8];
        if (r[4] === 0) { nof.set(k, (nof.get(k) || 0) + r[8]); tx += r[8]; }
      });
      return { all, nof, t, tx };
    };
    const p = tally(Dp), c = tally(Dc), net = c.t - p.t;
    if (!p.t || !c.t) return "";
    const keys = new Set([...p.all.keys(), ...c.all.keys()]);
    const rows = [...keys].map(k => ({ k, p: p.all.get(k) || 0, c: c.all.get(k) || 0, px: p.nof.get(k) || 0, cx: c.nof.get(k) || 0 })).map(r => Object.assign(r, { d: r.c - r.p, dx: r.cx - r.px }));
    const up = rows.filter(r => r.d > 0).sort((a, b) => b.d - a.d), down = rows.filter(r => r.d < 0).sort((a, b) => a.d - b.d);
    const top4 = up.slice(0, 4), top4sum = top4.reduce((t, r) => t + r.d, 0);
    const nm = k => (KO[k] ? `${KO[k]}` : k) + (Object.values(SAME_NAME).includes(k) ? " <small>(새 이름 포함)</small>" : "");
    const sg = v => `${v > 0 ? "+" : ""}${fmtN(v)}`;
    const show = up.slice(0, 8).concat(down.slice(0, 4));
    const tbl = table(["유형", "지난해", "올해", "증감", "집중 주소 빼면"], show.map(r => ({ cls: r.d < 0 ? "small" : "", cells: [nm(r.k), fmtN(r.p), fmtN(r.c), `<b>${sg(r.d)}</b> <small>(${r.p ? sg(Math.round(r.d / r.p * 100)) + "%" : "새로 생김"})</small>`, sg(r.dx)] })), { num: [1, 2, 3, 4] });
    const scope = [bN ? bLabel(st.b) : "뉴욕시 전체", aN ? aName(st.a) : ""].filter(Boolean).join(" · ");
    const res = down.find(r => r.k === "Noise - Residential");
    const resTxt = res ? ` 주거 소음은 ${sg(res.d)}건인데, 집중 주소를 빼면 ${sg(res.dx)}건입니다.` : "";
    return card({ id: "when-yoy", cls: "fixed", q: "지난해보다 무엇이 늘고 줄었나요?",
      what: `<span class="fixtag">지역·기관 조건만 반영 · 유형·기간 조건 미적용</span> 두 해의 하루 전체가 있는 날(11-02 ~ 10-30, 각 363일) 신고를 유형별로 비교합니다. 이름이 바뀐 상수도·하수·유해 물질은 합쳐 셉니다.`,
      meta: meta("건", "지난해 2024-11 ~ 2025-10 / 올해 2025-11 ~ 2026-10", `${esc(scope)} · 증가 상위 8개와 감소 상위 4개`),
      body: `<div class="kpis"><div class="kpi"><div class="lab">지난해 → 올해</div><div class="val">${sg(net)}<small>건</small></div><div class="sub">${fmtN(p.t)} → ${fmtN(c.t)} (${sg(Math.round(net / p.t * 1000) / 10)}%)</div></div>
        <div class="kpi"><div class="lab">가장 많이 늘어난 4개 유형</div><div class="val">${sg(top4sum)}<small>건</small></div><div class="sub">${top4.map(r => KO[r.k] || r.k).join(", ")}${net > 0 && top4sum <= net ? ` · 순증가의 ${Math.round(top4sum / net * 100)}%` : net > 0 ? " · 다른 유형의 감소가 커서 순증가보다 큼" : ""}</div></div>
        <div class="kpi"><div class="lab">집중 주소 빼면</div><div class="val">${sg(c.tx - p.tx)}<small>건</small></div><div class="sub">브롱크스 집중 주소: ${fmtN(p.t - p.tx)} → ${fmtN(c.t - c.tx)}건</div></div></div>` + tbl,
      read: `${T.f}${net >= 0 ? "늘어난" : "줄어든"} 몫의 큰 부분은 ${top4.slice(0, 4).map(r => `${KO[r.k] || r.k}(${sg(r.d)})`).join(", ")}입니다.${resTxt} ${top4.some(r => r.k === "Snow or Ice" || r.k === "Street Condition") ? `${T.m}눈·얼음과 도로 상태(포트홀) 증가는 올해 겨울의 폭설·혹한과 함께 나타났습니다(날씨 카드, 두 해 비교 보고서). ` : ""}${T.w}신고가 늘었다고 문제가 늘었다는 뜻은 아닙니다. 접수 경로·안내 캠페인 같은 다른 변화는 확인하지 않았습니다.`,
      more: "기준: 중복 의심 제외, 하루 전체가 있는 날만(첫날·마지막 날 제외, 두 해 모두 363일). 같은 날짜라도 요일 구성은 하루씩 다르며 맞추지 않았습니다. 지난해 값도 1~4번 화면과 같은 기존 전처리 규칙입니다. 자세한 비교: 두 해 비교 재검증 보고서, 대시보드 지난해 화면 보고서." });
  }
  function renderWhen() {
    $("when-applies").innerHTML = appliesBar("when");
    const R = regionInfo();
    const selName = [R.name, st.p >= 0 ? pShort(st.p) : "", st.a >= 0 ? aName(st.a) : ""].filter(Boolean).join(" · ");
    const sAll = { b: -1, a: -1, p: -1, m: -1, x: st.x };
    // monthly per-day average (FULL_DAY days only), all 12 months
    const monthly = s => M.map((_, i) => {
      let full;
      if (st.cd >= 0 && s === "sel") full = cbRows(Object.assign({}, st, { m: -1 })).filter(r => r[0] === st.cd && r[3] === i && r[5] === 1).reduce((t, r) => t + r[6], 0);
      else full = sum(cRows(Object.assign({}, s === "sel" ? st : sAll, { m: i })).filter(r => r[5] === 1));
      const d = D.full_days_per_month[i]; return { full, days: d, v: d ? full / d : 0 };
    });
    const ms = monthly("sel"), ma = monthly("all");
    const avg = arr => { const f = arr.reduce((t, x) => t + x.full, 0), d = arr.reduce((t, x) => t + x.days, 0); return d ? f / d : 0; };
    const as = avg(ms), aa = avg(ma);
    const idxSel = ms.map(x => as ? x.v / as * 100 : null), idxAll = ma.map(x => aa ? x.v / aa * 100 : null);
    const peak = ms.reduce((b, x, i) => x.v > ms[b].v ? i : b, 0), low = ms.reduce((b, x, i) => x.v < ms[b].v ? i : b, 0);
    // the other year with the same conditions (matched by name), months aligned Nov..Oct
    const oy = (() => {
      const OD = YR.data && YR.other && YR.data[YR.other.key] && YR.data[YR.other.key].DASHBOARD_DATA;
      if (!OD) return null;
      if (st.cd >= 0) return { why: "세부 지역을 고르면 다른 해 비교선은 그리지 않습니다." };
      const od = OD.dims, mp = (arr, oarr, i) => i < 0 ? -1 : oarr.indexOf(arr[i]);
      const b = mp(B, od.boroughs, st.b), a = mp(A, od.agencies, st.a), p = mp(P, od.problems, st.p);
      if ((st.b >= 0 && b < 0) || (st.a >= 0 && a < 0) || (st.p >= 0 && p < 0)) return { why: `고른 조건(유형·기관)이 ${YR.other.short} 자료에 없습니다(이름 변경 등).` };
      const full = new Array(od.months.length).fill(0);
      OD.counts.rows.forEach(r => { if (r[5] === 1 && (b < 0 || r[1] === b) && (a < 0 || r[2] === a) && (p < 0 || r[3] === p) && (!st.x || r[4] === 0)) full[r[0]] += r[8]; });
      return { v: full.map((f, i) => OD.full_days_per_month[i] ? f / OD.full_days_per_month[i] : 0), months: od.months };
    })();
    const oyChart = !oy ? "" : oy.why ? `<p class="note">${esc(oy.why)}</p>` : (() => {
      const lab = M.map(m => `${+m.slice(5)}월`), cur = ms.map(x => x.v), oth = oy.v;
      const sOld = PREV ? cur : oth, sNew = PREV ? oth : cur;
      return `<h4 class="minih">지난해와 올해 (같은 조건, 하루 평균)</h4>` + legend([["var(--s2)", "지난해 2024-11 ~ 2025-10"], ["var(--s1)", "올해 2025-11 ~ 2026-10"]]) +
        lines(lab, [{ name: "지난해", color: "var(--s2)", values: sOld }, { name: "올해", color: "var(--s1)", values: sNew }],
          { w: wOf("when-body") - 40, h: 170, fmtAxis: v => v >= 1000 ? fmtN(v) : v > 0 && v < 10 ? v.toFixed(1) : Math.round(v), tips: i => `<b>${lab[i]}</b><br>지난해 ${fmtN(sOld[i])}건/일 · 올해 ${fmtN(sNew[i])}건/일`, aria: "두 해 월별 하루 평균" }) +
        `<p class="note">두 해 모두 하루 전체가 포함된 날(11-02 ~ 10-30)만 쓰고, 같은 전처리 규칙입니다. 같은 날짜라도 요일 구성이 하루씩 달라 맞추지 않았습니다.</p>`; })();
    // 2026-12-01: one diverging chart (% above/below this selection's own 1-year daily average) instead of
    // absolute bars from 0 (every month looked ~equal) plus a separate index line that repeated them.
    const sameAsAll = idxSel.every((v, i) => v != null && Math.abs(v - idxAll[i]) < 0.05);
    const dItems = ms.map((x, i) => { const pct = as ? idxSel[i] - 100 : 0;
      return { label: mShort(i), pct, bold: i === peak || i === low,
        color: st.m >= 0 ? (st.m === i ? "var(--s2)" : "var(--dim)") : pct >= 0 ? "var(--s1)" : "var(--dim)",
        tip: `<b>${mLabel(i)}</b><br>하루 평균 ${x.v < 10 ? x.v.toFixed(2) : fmtN(x.v)}건 = ${fmtN(x.full)}건 ÷ ${x.days}일<br>1년 하루 평균(${as < 10 ? as.toFixed(2) : fmtN(as)}건)보다 ${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%` + (sameAsAll ? "" : `<br>전체 신고는 ${idxAll[i] - 100 >= 0 ? "+" : ""}${(idxAll[i] - 100).toFixed(1)}%`) }; });
    const c1 = card({ id: "when-c1", q: "어느 달에 신고가 많았나요?",
      what: `선택한 대상(${esc(selName)})의 달마다 하루 평균이 1년 하루 평균보다 몇 % 많거나 적은지 봅니다. 위로 솟은 달이 평소보다 많은 달입니다.`,
      meta: meta(`% (0 = 1년 하루 평균 ${as < 10 ? as.toFixed(1) : fmtN(as)}건)`, sameAsAll ? "파랑 = 평균보다 많은 달, 회색 = 적은 달" : "막대 = 선택 대상, 점선 = 전체 신고의 같은 값", `하루 전체가 포함된 날만 (${FULLTXT}) · ${st.x ? "집중 주소 제외" : "집중 주소 포함"}`),
      body: (as ? (sameAsAll ? "" : legend([["var(--s1)", `${esc(selName)} (평균보다 많음)`], ["var(--dim)", "평균보다 적음"], ["var(--ink2)", "전체 신고 (점선)"]])) +
        devBars(dItems, { w: wOf("when-body") - 40, h: 240, overlay: sameAsAll ? null : idxAll.map(v => v == null ? null : v - 100), aria: "월별 하루 평균의 1년 평균 대비 차이" }) + oyChart
        : emptyBox(NO_DATA)),
      read: as ? `${T.f}가장 많은 달은 ${mLabel(peak)}(하루 ${fmtN(ms[peak].v)}건, 평소의 ${Math.round(idxSel[peak])}%), 가장 적은 달은 ${mLabel(low)}(평소의 ${Math.round(idxSel[low])}%)입니다. ${idxSel[peak] >= 250 ? "한두 달에 크게 몰린 경우 몇몇 주소나 특정 사건의 영향일 수 있으니 3번 화면에서 확인하세요. " : ""}${T.w}두 해 자료만으로는 매년 반복되는 계절성이라고 단정할 수 없습니다.${st.m >= 0 ? " 기간을 한 달로 골라도 이 그래프는 모든 달을 보여 주고 선택한 달을 진하게 표시합니다." : ""}` : "",
      more: BOTH ? "달마다 날 수가 달라 건수 대신 하루 평균으로 비교합니다. 각 해의 첫 달(11월)과 마지막 달(10월)은 하루 전체가 아닌 날을 빼고 계산합니다(지난해 11-01·10-31, 올해 11-01·10-31)." : PREV ? "달마다 날 수가 달라 건수 대신 하루 평균으로 비교합니다. 지난해 자료는 첫날·마지막 날도 하루 전체가 들어 있지만, 올해와 같은 기준으로 비교하려고 2024년 11월 1일과 2025년 10월 31일을 빼서 각각 29일·30일 기준으로 계산했습니다."
        : "달마다 날 수가 달라 건수 대신 하루 평균으로 비교합니다. 2025년 11월과 2026년 10월은 일부 시간만 수집된 첫날·마지막 날을 빼서 각각 29일·30일 기준입니다." });
    // weekday + hour (FULL_DAY)
    let c2, c3;
    if (st.cd >= 0) {
      c2 = card({ q: "요일·시간대에 따라 달라지나요?", body: emptyBox(`세부 지역(${esc(cbLabel(st.cd))}) 단위의 요일·시간대 집계는 지원하지 않습니다. 자치구 단위로 보려면 세부 지역을 「${esc(bLabel(st.b))} 전체」로 바꾸세요.`, true) });
      c3 = "";
    } else {
      const f = (rows, s) => rows.filter(r => (s.b < 0 || r[0] === s.b) && (s.a < 0 || r[1] === s.a) && (s.p < 0 || r[2] === s.p) && (s.m < 0 || r[3] === s.m) && (!s.x || r[4] === 0));
      const sSel = st, sA = Object.assign({}, sAll, { m: st.m });
      const daysDow = dw => M.reduce((t, _, i) => t + (st.m < 0 || st.m === i ? (DAYS_MD[i + "|" + dw] || 0) : 0), 0);
      const wd = s => [1, 2, 3, 4, 5, 6, 7].map(dw => { const n = f(WD, s).filter(r => r[5] === dw).reduce((t, r) => t + r[6], 0), d = daysDow(dw); return { n, d, v: d ? n / d : 0 }; });
      const ws = wd(sSel), wa = wd(sA), wsm = ws.reduce((t, x) => t + x.v, 0) / 7, wam = wa.reduce((t, x) => t + x.v, 0) / 7;
      const DN = ["월", "화", "수", "목", "금", "토", "일"];
      const wItems = ws.map((x, i) => ({ label: DN[i] + "요일", value: wsm ? x.v / wsm * 100 : 0, valueText: `${wsm ? Math.round(x.v / wsm * 100) : 0} (하루 ${x.v < 10 ? x.v.toFixed(1) : fmtN(x.v)}건)`, valueShort: `${wsm ? Math.round(x.v / wsm * 100) : 0}`,
        value2: wam ? wa[i].v / wam * 100 : 0, value2Text: `${wam ? Math.round(wa[i].v / wam * 100) : 0}`, tip: `<b>${DN[i]}요일</b><br>선택 대상 하루 평균 ${fmtN(x.v)}건 (${fmtN(x.n)}건 ÷ ${x.d}일)<br>전체 하루 평균 ${fmtN(wa[i].v)}건` }));
      c2 = card({ id: "when-c2", q: "어느 요일에 신고가 많나요?", what: "요일별 하루 평균을 그 대상의 7일 평균과 비교한 값입니다(100 = 그 대상의 평소 수준).",
        meta: meta("지수 (100 = 평소)", "회색 = 전체 신고의 같은 지수", `하루 전체가 포함된 날 · ${st.m >= 0 ? mLabel(st.m) : "전체 기간"}`),
        body: ws.some(x => x.n) ? legend([["var(--s1)", "선택 대상"], ["#c9c8c3", "전체 신고"]]) + hbars(wItems, { series: [{ key: "value", color: "var(--s1)" }, { key: "value2", color: "#c9c8c3" }], w: wOf("when-body") - 40, labelW: 70, valW: 170, aria: "요일" }) : emptyBox(NO_DATA),
        read: `${T.w}요일 차이에는 신고하는 사람의 생활 리듬과 업무 일정이 함께 섞여 있습니다.` });
      const hr = s => { const rr = f(HR, s); const tot = rr.reduce((t, r) => t + r[6], 0); return Array.from({ length: 24 }, (_, h) => { const n = rr.filter(r => r[5] === h).reduce((t, r) => t + r[6], 0); return tot ? n / tot * 100 : null; }); };
      const hs = hr(sSel), ha = hr(sA); const hp = hs.reduce((b, v, i) => (v || 0) > (hs[b] || 0) ? i : b, 0);
      const night = [22, 23, 0, 1, 2, 3].reduce((t, h) => t + (hs[h] || 0), 0), nightA = [22, 23, 0, 1, 2, 3].reduce((t, h) => t + (ha[h] || 0), 0);
      c3 = card({ id: "when-c3", q: "하루 중 언제 신고가 들어오나요?", what: "각 시간대에 접수된 신고가 그 대상 전체의 몇 %인지 보여 줍니다.",
        meta: meta("% (하루 전체 = 100%)", "점선 = 전체 신고", `하루 전체가 포함된 날 · ${st.m >= 0 ? mLabel(st.m) : "전체 기간"}`),
        body: hs.some(v => v) ? lines(Array.from({ length: 24 }, (_, h) => `${h}시`), [{ color: "var(--s1)", values: hs }, { color: "#8a8984", values: ha, dash: true }],
          { w: wOf("when-body") - 40, h: 200, fmtAxis: v => v.toFixed(0) + "%", tips: i => `<b>${i}시</b><br>선택 대상 ${(hs[i] || 0).toFixed(1)}% · 전체 ${(ha[i] || 0).toFixed(1)}%`, aria: "시간대" }) : emptyBox(NO_DATA),
        read: hs.some(v => v) ? `${T.f}하루 중 ${hp}시대에 신고가 가장 많고, 하루 신고의 ${hs[hp].toFixed(1)}%가 이때 들어옵니다. 밤 10시~새벽 4시 접수 비중은 ${night.toFixed(1)}%(전체 ${nightA.toFixed(1)}%)입니다.` : "" });
    }
    // daily spikes
    let c4;
    const dly = X.daily, topT = dly.top_types;
    let series = null, why = "";
    if (st.cd >= 0) why = "세부 지역 단위의 일별 집계는 지원하지 않습니다.";
    else if (st.a >= 0) why = "기관 조건이 있으면 일별 집계를 지원하지 않습니다.";
    else if (st.x) why = "집중 주소 제외 조건에서는 일별 집계를 지원하지 않습니다.";
    else if (st.p >= 0 && !topT.includes(st.p)) why = "일별 집계는 신고가 많은 15개 유형만 지원합니다.";
    else series = st.p < 0 ? (st.b < 0 ? dly.all : dly.by_b[st.b]) : (st.b < 0 ? dly.by_p[st.p] : dly.by_bp[`${st.b}|${st.p}`]);
    if (!series && !why) why = NO_DATA;
    if (why) c4 = card({ q: "특정 날짜에 갑자기 늘었나요?", body: emptyBox(why, true) });
    else {
      const dates = dly.dates; let ix = dates.map((_, i) => i);
      if (st.m >= 0) ix = ix.filter(i => dates[i].slice(0, 7) === M[st.m]);
      const vals = ix.map(i => series[i] || 0), full = ix.filter(i => YR.isFull(dates[i]));
      const fv = full.map(i => series[i] || 0).sort((a, b) => a - b), med = fv.length ? fv[Math.floor(fv.length / 2)] : 0, total = vals.reduce((a, b) => a + b, 0);
      const topd = full.map(i => [i, series[i] || 0]).sort((a, b) => b[1] - a[1]).slice(0, 5);
      const marks = topd.map(([i]) => ix.indexOf(i));
      c4 = card({ id: "when-c4", q: "특정 날짜에 갑자기 늘었나요?", what: "하루하루의 신고 수입니다. 파란 띠는 신고가 가장 많았던 5일입니다.",
        meta: meta("건/일", "그 기간 하루 신고 수의 중앙값(보통의 날)", `${esc(selName)} · ${st.m >= 0 ? mLabel(st.m) : "전체 기간"}`),
        body: total ? lines(ix.map(i => dates[i].slice(5)), [{ color: "var(--s1)", values: vals }], { w: wOf("when-body") - 40, h: 200, marks, ref: med,
          tips: k => `<b>${dates[ix[k]]}</b><br>${fmtN(vals[k])}건${(YR.partial_days || []).includes(dates[ix[k]]) ? " (일부 시간만 수집된 날)" : !YR.isFull(dates[ix[k]]) ? " (하루 평균·급증 목록에서 뺀 날)" : ""}`, aria: "일별" }) +
          table(["날짜", "신고 수", "보통의 날 대비", "기간 신고 중 비중"], topd.map(([i, n]) => [dates[i], fmtN(n), med ? `${(n / med).toFixed(1)}배` : "-", pct(n, total)]), { num: [1, 2, 3] }) +
          spikeClues(topd.map(([i]) => dates[i])) : emptyBox(NO_DATA),
        read: total ? `${T.f}신고가 가장 많았던 하루가 이 기간 신고의 ${pct(topd[0][1], total)}를 차지합니다. 하루가 큰 몫을 차지하면 「특정 날의 급증」, 막대가 여러 달 고르게 높으면 「이어지는 패턴」입니다. ${T.w}아래 「그날 무슨 일이 있었나요?」 표는 같은 날의 날씨·휴일·행사를 나란히 보여 줄 뿐이며, 급증의 원인을 확인한 것은 아닙니다.` : "",
        more: `보통의 날 = 하루 전체가 포함된 날들의 하루 신고 수 중앙값. 급증 목록에는 하루 전체가 포함된 날(${FULLTXT})만 씁니다.${BOTH ? " 2025-10-31(지난해 마지막 날)과 2025-11-01(올해 파일은 21:09부터)도 각 해 기준에 따라 뺐습니다." : ""}` });
    }
    $("when-body").innerHTML = c1 + yoyCard() + monthCompCard([R.name, st.a >= 0 ? aName(st.a) : ""].filter(Boolean).join(" · ") + (st.x ? " · 집중 주소 제외" : "")) + c2 + (c3 || "") + c4 + weatherCard();
  }

  // ======================= 3. PLACES =======================
  // ---------- requests around places (OSM; reports/place_centred_report.md) ----------
  let PL_C = "bar";
  function placeCard() {
    if (BOTH) return cmpCard("place"); const PL = window.PLACE_DATA; if (!PL) return "";
    const LBL = { bar: "술집·클럽", station: "지하철·기차역", school: "학교", auto: "자동차 정비·세차", park: "공원·놀이터", hospital: "병원", cemetery: "묘지" };
    const VERDICT = { bar: "장소·시간 모두 맞음", station: "장소는 뚜렷, 시간은 일부", school: "양보다 시간대가 다름", auto: "시간대가 맞음", park: "장소는 맞지만 시간 신호 없음", hospital: "관계 없음", cemetery: "관계 없음" };
    const fx = v => v == null ? "-" : `×${(+v).toFixed(2)}`, pp = v => v == null ? "-" : `${v > 0 ? "+" : ""}${(+v).toFixed(1)}%p`, pc = v => v == null ? "-" : `${(+v).toFixed(1)}%`;
    const pName = n => P.indexOf(n) >= 0 ? pShort(P.indexOf(n)) : (KO[n] || n);
    // summary: one line per place = expected type with the largest composition ratio (n_near >= 300) + main time window for expected types pooled
    // summary picks follow the report (one expected type and one time window per place, fixed before looking at results)
    const PICK = { bar: ["Noise - Commercial", "Noise - Commercial"], station: ["Homeless Person Assistance", "Homeless Person Assistance"], school: ["Illegal Parking", "Illegal Parking"],
      auto: ["Illegal Parking", "Illegal Parking"], park: ["Animal in a Park", "기대 유형"], hospital: ["Illegal Parking", null], cemetery: ["Illegal Dumping", null] };
    const WIN1 = { school: "평일 등하교" };
    const sumRows = Object.keys(LBL).map(c => {
      const cs = PL.comp.find(r => r.cat === c && r.problem === PICK[c][0]);
      const ts = PICK[c][1] && PL.time.find(r => r.cat === c && r.group === PICK[c][1] && (!WIN1[c] || r.window.startsWith(WIN1[c])));
      return { cls: c === PL_C ? "hlrow" : "", attr: ` data-plc="${c}"`, cells: [esc(LBL[c]), cs ? `${esc(pName(cs.problem))} <b>${fx(cs.ratio)}</b> <small>(상위 30 주소 제외 ${fx(cs.ratio_excl)})</small>` : "-",
        ts ? `${esc(ts.group === "기대 유형" ? "기대 유형 합계" : pName(ts.group))} · ${esc(ts.window)} <b>${pp(ts.diff_main)}</b>` : "-", esc(VERDICT[c])] }; });
    const comp = PL.comp.filter(r => r.cat === PL_C);
    const ct = table(["기대 유형", "100m 안 건수", "비중: 100m 안 / 100~400m", "구성 비율", "상대 밀도", "상위 30 주소 제외"],
      comp.map(r => [esc(pName(r.problem)), fmtN(r.n_near), `${pc(r.share_near)} / ${pc(r.share_ring)}`, `<b>${fx(r.ratio)}</b>`, fx(r.dens_main), fx(r.dens_excl)]), { num: [1, 3, 4, 5] });
    const tt = table(["유형", "시간대", "100m 안", "100~400m", "차이", "상위 30 주소 제외"],
      PL.time.filter(r => r.cat === PL_C).map(r => ({ cls: r.group === "그 밖의 유형" ? "small" : "", cells: [esc(r.group === "기대 유형" ? "(기대 유형 합계)" : r.group === "그 밖의 유형" ? "(그 밖의 유형)" : pName(r.group)), esc(r.window), pc(r.win_near), pc(r.win_ring), `<b>${pp(r.diff_main)}</b>`, pp(r.diff_excl)] })), { num: [2, 3, 4, 5] });
    const ex = PL.explore.filter(r => r.cat === PL_C).slice(0, 6);
    const sel = `<label class="tgl">장소 <select id="pl-c">${Object.entries(LBL).map(([k, v]) => `<option value="${k}"${k === PL_C ? " selected" : ""}>${v}</option>`).join("")}</select></label>`;
    return card({ id: "where-place", cls: "fixed", q: "장소 바로 옆에서는 어떤 신고가, 언제 더 많은가요?",
      what: `<span class="fixtag">위 조건과 관계없는 전체 결과</span> 술집·학교·공원·역·병원·자동차 정비소·묘지(OpenStreetMap) <b>100m 안</b>의 신고를 <b>100~400m</b>의 신고와 비교합니다. 같은 동네 안에서 「바로 옆 vs 조금 떨어진 곳」을 비교하므로 지역 차이가 줄어듭니다 ${help("poi")}.`,
      meta: meta("배, %p", "100m 안 vs 100~400m", `좌표가 있는 신고 ${fmtN(PL.meta.requests_with_coordinates)}건 · 장소 종류와 기대 유형·시간대는 결과를 보기 전에 정함`),
      body: table(["장소", "대표 기대 유형: 100m 안 비중 ÷ 100~400m 비중", "장소에 맞는 시간대: 100m 안 − 100~400m", "판단"], sumRows, {}) + `<p class="note">행을 누르거나 아래에서 장소를 고르면 자세한 표가 바뀝니다.</p>` +
        sel + `<h4 class="minih">${esc(LBL[PL_C])}: 기대 유형의 비중</h4>` + ct +
        `<h4 class="minih">${esc(LBL[PL_C])}: 장소에 맞는 시간대인가?</h4>` + tt +
        (ex.length ? details("예상하지 않았지만 바로 옆에서 많은 신고 (탐색용)", table(["유형", "100m 안 건수", "구성 비율"], ex.map(r => [esc(pName(r.problem)), fmtN(r.n_near), fx(r.ratio)]), { num: [1, 2] }) + `<p class="note">결과를 본 뒤 찾은 것이라 「발견」이 아니라 더 확인할 후보입니다.</p>`) : ""),
      read: CURTXT(`${T.f}술집 바로 옆은 상업시설 소음 비중이 약 4배이고 그 소음은 금·토 밤에 더 몰립니다. 역 바로 옆은 노숙인 지원 신고가 약 4.6배입니다. 학교·자동차 정비소 주변 불법 주차는 양은 비슷하지만 등하교·평일 낮에 더 몰립니다. 병원·묘지는 관계가 없습니다. 신고가 가장 많은 30개 주소를 빼도 결론은 같습니다(학교 주변 「교통」만 한 주소의 영향).`) + ` ${T.w}신고 좌표는 신고된 주소이며 소음·문제의 실제 발생원이 아닙니다. OSM에는 빠진 장소가 있을 수 있고, 장소 종류끼리 겹치는 영향(술집이 많은 곳에 역·식당도 많음)은 떼어 내지 않았습니다. 원인이 아니라 함께 나타나는 관계입니다.`,
      more: "구성 비율 = 그 유형이 100m 안 신고에서 차지하는 비중 ÷ 100~400m에서의 비중. 상대 밀도 = (100m 안 밀도 ÷ 100~400m 밀도)를 그 유형과 모든 신고에 대해 각각 구해 나눈 값(합계 기준). 시간대 차이 = 그 시간대에 들어온 비율의 차이(100m 안 − 100~400m). 「그 밖의 유형」은 비교용. 자세한 내용: 장소 중심 보고서(reports/place_centred_report.md)" });
  }
  // ---------- concentrated addresses: surroundings (OSM) and reporting pattern (reports/poi_report.md) ----------
  function poiCard() {
    if (BOTH) return cmpCard("poi"); const PD = window.POI_DATA; if (!PD) return "";
    const pc = v => v == null ? "-" : `${(+v).toFixed(0)}%`, f1 = v => v == null ? "-" : (+v).toFixed(1);
    const sel = st.b >= 0 ? B[st.b] : null;
    const ch = r => r.mobile_pct >= 90 ? `앱 ${pc(r.mobile_pct)}` : r.online_pct >= 90 ? `온라인 ${pc(r.online_pct)}` : r.phone_pct >= 50 ? `전화 ${pc(r.phone_pct)}` : `온라인 ${pc(r.online_pct)}·앱 ${pc(r.mobile_pct)}`;
    const kind = r => r.within_1min_pct >= 20 ? "몰아서 연속 접수" : r.active_days >= 300 && r.per_active_day >= 10 ? "매일 꾸준히 접수" : "-";
    const rows = PD.top.map(r => ({ cls: sel && r.borough === sel ? "hlrow" : "", cells: [r.rank, `${esc(BKO[r.borough] || r.borough)} · ${esc(r.address_key)}`, `${esc(KO[r.main_type] || r.main_type)} ${f1(r.main_share)}%`, fmtN(r.n),
      `${r.active_days}일`, `<b>${f1(r.within_1min_pct)}%</b> <small>(${f1(r.b_within_1min)}%)</small>`, `${ch(r)} <small>(비교: 온라인 ${pc(r.b_online)}·앱 ${pc(r.b_mobile)})</small>`, esc(kind(r)), esc(r.notably_more_within_250m || "두드러진 장소 없음")] }));
    const sm = table(["장소 (OSM)", "250m 안에 1곳 이상인 집중 주소", "비교 주소보다 두드러진 집중 주소", "백분위 중앙값 (50 = 중간)"],
      PD.summary.map(r => [esc(r.category), `${r.targets_with_any_250m} / ${PD.top.length}`, r.targets_notably_more, (+r.median_pctile).toFixed(0)]), { num: [1, 2, 3] });
    const cats = [["school", "학교"], ["bar", "술집·클럽"], ["park", "공원"], ["worship", "종교시설"], ["station", "역"], ["parking", "주차장"]];
    const ct = table(["자치구·유형 (비교 주소 수)", ...cats.map(c => c[1])], PD.corr.map(r => [`${esc(BKO[r.borough] || r.borough)} ${esc(KO[r.main_type] || r.main_type)} (${fmtN(r.addresses)})`, ...cats.map(([k]) => r[k] == null ? "-" : (+r[k]).toFixed(2))]), { num: [1, 2, 3, 4, 5, 6] });
    const fg = PD.focus_gap.filter(r => r.gap !== "첫 신고"), fgT = fg.reduce((t, r) => t + r.n, 0);
    const order = ["10초 이내", "11~60초", "1~10분", "10~60분", "1시간 초과"];
    const fgt = table(["앞 신고와의 간격", "신고", "비중"], order.map(k => fg.find(r => r.gap === k)).filter(Boolean).map(r => [esc(r.gap), fmtN(r.n), pctF(r.n, fgT)]), { num: [1, 2] });
    return card({ id: "places-poi", cls: "fixed", q: "신고가 몰린 주소: 주변 장소 때문인가요?",
      what: `<span class="fixtag">위 조건과 관계없는 전체 결과 (신고 상위 30개 주소)</span> 집중 주소 반경 250m의 학교·술집·클럽·카지노·묘지·공원·쇼핑몰 등 13종 장소(OpenStreetMap)를, 같은 자치구·같은 유형 신고가 5건 이상인 다른 주소들과 비교하고, 신고가 들어온 방식도 함께 봅니다 ${help("poi")}.`,
      meta: meta("곳, %", "집중 주소 vs 같은 자치구·유형의 다른 주소", `OSM 장소 약 3만 2천 곳 (자료 기준 ${esc(PD.osm_timestamp.slice(0, 10))}) · 번지 주소`),
      body: `<h4 class="minih">주변 장소: 비교 주소 가운데 어디쯤인가?</h4>` + sm +
        details("신고 수와 주변 장소 수의 관계 (순위 상관, 비교 주소 전체)", ct + `<p class="note">0에 가까우면 관계가 없다는 뜻입니다. 주소가 1,000곳 이상인 자치구·유형만 보여 줍니다.</p>`) +
        `<h4 class="minih">신고가 들어온 방식 (상위 30개 주소)</h4>` +
        details("30개 주소 모두 보기", table(["순위", "주소", "주된 유형", "신고", "신고가 있었던 날", "1분 안 연속 (비교)", "접수 경로", "패턴", "250m 안 두드러진 장소"], rows, { num: [0, 3, 4] }), "tbl") +
        details("브롱크스 집중 주소: 앞 신고와의 간격", fgt),
      read: CURTXT(`${T.f}집중 주소 주변의 장소 수는 비교 주소들 가운데 대체로 중간이고(백분위 중앙값 37~56), 비교 주소 전체에서도 신고 수와 주변 장소 수의 관계는 거의 없습니다(순위 상관 -0.12~+0.06). 대신 다수가 한 가지 접수 경로로만 들어오고, 「1분 안에 연속 접수」 또는 「1년 300일 이상 매일 접수」 패턴을 보입니다. 메트로폴리탄 미술관 앞 노점 신고처럼 장소 자체가 이유로 보이는 경우는 드뭅니다. ${T.m}적은 수의 신고자가 반복 접수했을 가능성이 있지만, 신고자 정보가 없어 확인할 수 없습니다.`) + ` ${T.w}특정 주민을 추정하는 근거로 쓰지 마세요. 장소가 가깝다고 원인이라는 뜻이 아니며, OSM은 빠진 장소가 있을 수 있습니다.`,
      more: "장소: OpenStreetMap(© OpenStreetMap contributors, ODbL) 13종. 주소 좌표 = 그 주소 신고들의 위도·경도 중앙값. 두드러짐 = 250m 안의 수가 비교 주소의 90백분위 이상이고 1곳 이상. 1분 안 연속 = 같은 주소의 앞 신고와 60초 이내. 비교 = 같은 자치구·유형의 다른 주소 신고(상위 30곳 제외). 패턴 분류: 1분 안 연속 20% 이상 = 「몰아서 연속 접수」, 300일 이상·하루 10건 이상 = 「매일 꾸준히 접수」. 자세한 내용: 주변 시설 보고서(reports/poi_report.md)" });
  }
  // ---------- which addresses become repeated-request addresses (reports/repeat_profile_report.md) ----------
  let RPT_T = null;
  function repeatProfileCard() {
    if (BOTH) return cmpCard("repeat_profile"); const RP = window.REPEAT_PROFILE_DATA; if (!RP) return "";
    const TYPES = RP.coverage.map(r => r.type);
    const fromSel = st.p >= 0 && TYPES.includes(P[st.p]) ? P[st.p] : null;
    const T_ = RPT_T || fromSel || "Noise - Residential";
    const tName = t => P.indexOf(t) >= 0 ? pShort(P.indexOf(t)) : (KO[t] || t);
    const fx = v => v == null ? "-" : `×${(+v).toFixed(2)}`, pc = v => v == null ? "-" : `${(+v).toFixed(1)}%`;
    const POIL = { bar: "술집·클럽", school: "학교", park: "공원·놀이터", station: "역", worship: "종교시설", parking: "주차장", auto: "자동차 정비·세차", liquor: "주류 판매점" };
    const BL = { borough: "자치구", cls: "건물 유형", age: "준공 연도", units: "세대 수" };
    const termLabel = t => { if (t.startsWith("p_")) return POIL[t.slice(2).split(" ")[0]] || t; const [k, v] = t.split("="); return `${BL[k] || k}: ${k === "borough" ? (BKO[v] || v) : v}${k === "units" ? "세대" : ""}`; };
    const M = RP.model.filter(r => r.type === T_);
    const mrow = r => { const sig = r.status === "유지"; return { cls: sig && (r.main >= 1.25 || r.main <= 0.8) ? "hlrow" : "", cells: [esc(termLabel(r.term)), `<b>${fx(r.main)}</b>`, `${fx(r.lo)} ~ ${fx(r.hi)}`, fx(r["10days"]), fx(r.excl_top30), esc(r.status)] }; };
    const head = ["항목", "가능성 배수(오즈비)", "대략적 범위(95%)", "10일 기준", "상위 30 주소 제외", "판정"];
    const bld = M.filter(r => /^(cls|units|age)=/.test(r.term)).sort((a, b) => a.term.localeCompare(b.term));
    const poiM = M.filter(r => r.term.startsWith("p_"));
    const boro = M.filter(r => r.term.startsWith("borough="));
    const pr = RP.profile.filter(r => r.type === T_ && r.group !== "전체");
    const prT = table(["구분", "주소", "준공 연도 중앙값", "세대 수 중앙값", "층수 중앙값", "1~2가구 주택", "엘리베이터 없는 아파트", "엘리베이터 아파트", "주거+상가"],
      pr.map(r => [esc(r.group), fmtN(r.addresses), Math.round(r.median_year), (+r.median_units).toFixed(0), (+r.median_floors).toFixed(1), pc(r["cls_1~2가구 주택"]), pc(r["cls_엘리베이터 없는 아파트"]), pc(r["cls_엘리베이터 아파트"]), pc(r["cls_주거+상가"])]), { num: [1, 2, 3, 4, 5, 6, 7, 8] });
    const rateT = f => { const rr = RP.rates.filter(r => r.type === T_ && r.feature === f && r.addresses >= 30); const mx = Math.max(...rr.map(r => r.rep_rate), 1);
      return table(["구간", "주소", "반복 주소 비율 (5일 이상)", "", "10일 이상"], rr.map(r => [esc(r.level), fmtN(r.addresses), `<b>${pc(r.rep_rate)}</b>`, `<span class="hbarc"><i style="width:${(r.rep_rate / mx * 100).toFixed(1)}%;background:var(--s1)"></i></span>`, pc(r.rep10_rate)]), { num: [1, 2, 4] }); };
    const cov = RP.coverage.find(r => r.type === T_);
    const sel = `<label class="tgl">유형 <select id="rpt-t">${TYPES.map(t => `<option value="${esc(t)}"${t === T_ ? " selected" : ""}>${esc(tName(t))}</option>`).join("")}</select></label>`;
    return card({ id: "places-rpt", cls: "fixed", q: "어떤 주소가 「반복 신고 주소」가 되나요? (건물 연식·규모·유형과 주변 시설)",
      what: `<span class="fixtag">유형 조건만 반영 (6개 유형)</span> 그 유형 신고가 1건 이상 있는 주소 가운데 1년에 <b>5일 이상</b> 신고된 주소(반복 주소)를, 건물 정보(PLUTO)와 250m 안 시설(OpenStreetMap)로 비교합니다. 자치구·건물 유형·연식·세대 수·주변 시설을 함께 넣은 모델로 각 특성의 영향을 따로 봅니다 ${help("building")}.`,
      meta: meta("몇 배 되기 쉬운가 (오즈비, 1보다 크면 반복 주소가 되기 쉬움), %", "기준: 브루클린 · 엘리베이터 없는 아파트 · 1920~46년 · 6~19세대 · 시설은 1 표준편차 늘 때", cov ? `${esc(tName(T_))} 신고 주소 ${fmtN(cov.addresses)}곳 중 PLUTO 연결 ${fmtN(cov.in_pluto)}곳 · 반복 주소 ${fmtN(cov.repeated)}곳` : ""),
      body: sel + `<h4 class="minih">반복 주소 vs 1일만 신고된 주소</h4>` + prT +
        `<h4 class="minih">건물 특성 (다른 특성이 같다고 놓고 본 값)</h4>` + table(head, bld.map(mrow), { num: [1, 2, 3, 4] }) +
        `<h4 class="minih">주변 시설 250m (1 표준편차 늘 때)</h4>` + table(head, poiM.map(mrow), { num: [1, 2, 3, 4] }) +
        details("자치구 (기준: 브루클린)", table(head, boro.map(mrow), { num: [1, 2, 3, 4] })) +
        details("단순 비율: 세대 수별", rateT("units")) + details("단순 비율: 건물 유형별", rateT("cls")) + details("단순 비율: 준공 연도별", rateT("age")),
      read: CURTXT(`${T.f}반복 주소를 가장 잘 가르는 것은 세대 수입니다(주거 소음·난방·비위생 모두 100세대 이상이 6~19세대보다 약 2.9~3.5배). 같은 규모라도 엘리베이터 아파트는 약 1.35배, 1~2가구 주택은 0.5~0.8배이고, 규모를 맞추면 1947년 이후 건물은 난방 반복이 적습니다(0.57~0.66배). 건물 조건을 맞춰도 브롱크스는 1.3~1.5배입니다. 주변 시설은 대부분 0.8~1.15배로 영향이 작고, 술집이 많은 곳은 오히려 주거 관련 반복이 적습니다. `) + ` 강조 행은 기준을 바꿔도 유지되고 ×1.25 이상 또는 ×0.8 이하인 것입니다. ${T.w}세대가 많으면 신고할 사람도 많아 반복되기 쉬운 구조적 요인이 섞여 있습니다. 이미 신고된 주소 중에서의 비교이며, 소득·관리 상태는 자료에 없습니다. 공공임대주택(NYCHA) 여부를 넣어도 결과는 거의 같았고, 난방·비위생은 NYCHA 신고가 거의 없어 민간 건물에 대한 결과입니다. 건물주·기관 평가가 아닙니다.`,
      more: "모델: 로지스틱 회귀(반복 여부 ~ 자치구 + 건물 유형 9가지 + 준공 연도 5구간 + 세대 수 7구간 + 250m 안 시설 8종의 log(1+수) 표준화). 판정 「유지」 = 5일 기준·10일 기준·상위 30 주소 제외 모두 같은 방향이고 95% 구간이 1을 포함하지 않음. 드물거나 결과가 한쪽뿐인 범주는 모델에서 제외. 건물 유형: 1~2가구 주택 A·B, 엘리베이터 없는 아파트 C, 엘리베이터 아파트 D, 콘도 R, 주거+상가 S, 상가·사무실 K·O, 차고·주차 G, 공터 V, 그 밖. 자세한 내용: 반복 주소 특성 보고서(reports/repeat_profile_report.md)" });
  }
  // ---------- NYCHA public housing in the 311 data (reports/nycha_report.md) ----------
  function nychaCard() {
    if (BOTH) return cmpCard("nycha"); const N = window.NYCHA_DATA; if (!N) return "";
    const S = N.summary, f1 = v => v == null ? "-" : (+v).toFixed(1), pc = v => v == null ? "-" : `${(+v).toFixed(v < 0.1 ? 2 : 1)}%`, fx = v => v == null ? "-" : `×${(+v).toFixed(2)}`;
    const pName = n => P.indexOf(n) >= 0 ? pShort(P.indexOf(n)) : (KO[n] || n);
    const sh = table(["유형 (담당)", "전체", "NYCHA 필지", "비중", `세대 비중(${S.unit_share_pct.toFixed(1)}%) 대비`],
      N.share.filter(r => ["Noise - Residential", "Noise - Street/Sidewalk", "Illegal Parking", "Noise", "HEAT/HOT WATER", "UNSANITARY CONDITION", "PLUMBING", "Blocked Driveway"].includes(r.problem))
        .map(r => ({ cls: r.ratio_to_unit_share >= 1.5 ? "hlrow" : "", cells: [`${esc(pName(r.problem))} <small>(${esc(r.agency)})</small>`, fmtN(r.n), fmtN(r.n_nycha), pc(r.nycha_pct), fx(r.ratio_to_unit_share)] })), { num: [1, 2, 3, 4] });
    const pu = N.per_unit.filter(r => ["Noise - Residential", "Noise - Street/Sidewalk", "Illegal Parking", "HEAT/HOT WATER"].includes(r.problem));
    const BOS = ["(전체)", "BRONX", "BROOKLYN", "MANHATTAN", "QUEENS", "STATEN ISLAND"];
    const put = table(["자치구", ...["Noise - Residential", "Noise - Street/Sidewalk", "Illegal Parking", "HEAT/HOT WATER"].map(t => `${esc(pName(t))}: NYCHA / 그 밖`)],
      BOS.map(bo => ({ cls: st.b >= 0 && B[st.b] === bo ? "hlrow" : "", cells: [bo === "(전체)" ? "뉴욕시 전체" : esc(BKO[bo] || bo), ...["Noise - Residential", "Noise - Street/Sidewalk", "Illegal Parking", "HEAT/HOT WATER"].map(t => { const r = pu.find(x => x.problem === t && x.borough === bo); return r ? `<b>${f1(r.nycha)}</b> / ${f1(r.other)}` : "-"; })] })), { num: [1, 2, 3, 4] });
    const TT = ["Noise - Residential", "Noise - Street/Sidewalk", "Illegal Parking"];
    const mt = table(["유형", "NYCHA (가능성 배수, 대략적 범위 95%)", "브롱크스: 기본 → NYCHA 포함", "엘리베이터 아파트: 기본 → NYCHA 포함", "100세대 이상: 기본 → NYCHA 포함"],
      TT.map(t => { const g = (term, v) => N.model.find(r => r.type === t && r.term === term && r.variant === v); const ny = g("nycha_flag=예", "with_nycha");
        const pair = term => { const a = g(term, "main"), b = g(term, "with_nycha"); return a && b ? `${fx(a.odds_ratio)} → ${fx(b.odds_ratio)}` : "-"; };
        return [esc(pName(t)), ny ? `<b>${fx(ny.odds_ratio)}</b> <small>(${fx(ny.lo)} ~ ${fx(ny.hi)})</small>` : "-", pair("borough=BRONX"), pair("cls=엘리베이터 아파트"), pair("units=100+")]; }), { num: [] });
    const hb = table(["자치구", "NYCHA 세대 비중", "1,000세대당 난방 신고일 (모든 세대)", "NYCHA 세대 제외"],
      N.heat_borough.map(r => [esc(BKO[r.borough] || r.borough), pc(r.nycha_unit_pct), f1(r.per_1000_all), `<b>${f1(r.per_1000_excl_nycha)}</b>`]), { num: [1, 2, 3] });
    return card({ id: "places-nycha", cls: "fixed", q: "공공임대주택(NYCHA)에서는 어떤 신고가 들어오나요?",
      what: `<span class="fixtag">위 조건과 관계없는 전체 결과</span> NYCHA 주거 건물 필지 ${fmtN(S.nycha_lots)}곳(주거 세대 ${fmtN(S.nycha_units)}곳, 뉴욕시의 ${S.unit_share_pct.toFixed(1)}%)을 건물 번호(BBL)로 신고와 연결했습니다 ${help("nycha")}.`,
      meta: meta("건, %, 1,000세대당 신고일", "NYCHA 필지 vs 그 밖의 주거 필지", "NYC Open Data 「NYCHA Residential Addresses」 · 집중 주소(NYCHA 아님)는 세대 대비 계산에서 제외"),
      body: `<div class="caution">NYCHA 건물의 난방·배관·비위생 같은 주택 관리 신고는 이 데이터에 거의 없습니다(${PREV ? "올해 기준 " : ""}난방·온수 35만 건 중 70건${PREV ? ", 지난해 값은 아래 표" : ""}). 그래서 이 대시보드의 난방·비위생 결과는 <b>사실상 NYCHA를 뺀 민간 건물</b>에 대한 것이며, NYCHA 건물에 문제가 없다는 뜻이 아닙니다.</div>` +
        `<h4 class="minih">NYCHA 필지에 들어온 신고</h4>` + sh +
        `<h4 class="minih">1,000세대당 신고일</h4>` + put +
        details("공공주택(NYCHA)이면 반복 주소가 되기 쉬운가요?", mt + `<p class="note">건물 유형·연식·세대 수·자치구·주변 시설을 맞춘 값. 난방·비위생은 NYCHA 주소가 거의 없어 넣지 못했습니다.</p>`) +
        details("세대 대비 난방: 공공주택(NYCHA) 세대를 빼고 나누면?", hb + `<p class="note">세부 지역 순위는 순위 상관 ${S.rank_corr_cb_heat.toFixed(2)}로 거의 같습니다.</p>`),
      read: CURTXT(`${T.f}NYCHA는 주거 세대의 ${S.unit_share_pct.toFixed(1)}%지만 주거 소음 신고의 11.2%를 차지하고(세대 대비 약 2.6배), 불법 주차는 적습니다. 반복 주소 모델에 NYCHA를 넣어도 브롱크스·엘리베이터 아파트·세대 수의 효과는 거의 그대로여서, 그 결과들은 NYCHA 때문이 아닙니다. ${T.m}NYCHA 세입자의 수리 요청은 NYCHA 자체 창구로 처리되어 HPD 311 기록에 남지 않는 것으로 보입니다(확인 안 됨).`) + ` ${T.w}NYCHA 목록은 현재 시점이며, NYCHA 평가가 아닙니다.`,
      more: "NYCHA 건물 = NYCHA Residential Addresses(2,955개 출입구 주소)의 필지(BBL). 세대 수 = PLUTO 주거 세대. 1,000세대당 신고일 = 필지마다 그 유형 신고가 있었던 날 수의 합 ÷ 세대 수 × 1,000. 자세한 내용: NYCHA 보고서(reports/nycha_report.md)" });
  }
  // ---------- heat complaints by building size (PLUTO + HPD violations; reports/building_report.md) ----------
  function buildingCard() {
    if (BOTH) return cmpCard("building"); const BD = window.BUILDING_DATA; if (!BD) return "";
    const f0 = v => v == null ? "-" : Math.round(v).toLocaleString(), pc = v => v == null ? "-" : `${v.toFixed(0)}%`;
    const bar = (v, max, col) => `<span class="hbarc"><i style="width:${Math.max(1, v / max * 100).toFixed(1)}%;background:${col}"></i></span>`;
    const mb = Math.max(...BD.borough.map(r => r.report_days_per_1000_units));
    const bt = table(["자치구", "모든 주거 1,000세대당 신고일", "", "신고 건수 기준"], BD.borough.slice().sort((a, b) => b.report_days_per_1000_units - a.report_days_per_1000_units)
      .map(r => [esc(BKO[r.borough] || r.borough), `<b>${f0(r.report_days_per_1000_units)}</b>`, bar(r.report_days_per_1000_units, mb, "var(--s1)"), f0(r.requests_per_1000_units)]), { num: [1, 3] });
    const ms = Math.max(...BD.size.map(r => r.report_days_per_1000_units_all));
    const st_ = table(["세대 수", "신고가 있었던 필지", "그 규모 필지 중", "모든 1,000세대당 신고일", "", "위반 기록이 있는 비율"], BD.size.map(r => [esc(r.size_band), fmtN(r.buildings), pc(r.pct_buildings_with_complaint), `<b>${f0(r.report_days_per_1000_units_all)}</b>`, bar(r.report_days_per_1000_units_all, ms, "var(--s1)"), pc(r.with_viol_pct)]), { num: [1, 2, 3, 5] });
    const ma = Math.max(...BD.age.map(r => r.report_days_per_1000_units_all));
    const at = table(["준공", "신고가 있었던 필지", "모든 1,000세대당 신고일", ""], BD.age.map(r => [esc(r.age_band), fmtN(r.buildings), `<b>${f0(r.report_days_per_1000_units_all)}</b>`, bar(r.report_days_per_1000_units_all, ma, "var(--s1)")]), { num: [1, 2] });
    const vt = table(["1년 중 신고가 있었던 날", "필지", "난방·온수 위반 기록 있음", "", "HPD가 종료하지 않고 남겨 둔 신고 있음"], BD.viol_by_days.map(r => [esc(r.rd_band), fmtN(r.buildings), `<b>${pc(r.with_viol_pct)}</b>`, bar(r.with_viol_pct, 100, "var(--s2)"), pc(r.with_left_open_pct)]), { num: [1, 2, 4] });
    const lab = c => [c.f_repeat ? "반복" : "", c.f_rate ? "세대 대비 상위" : "", c.f_viol ? "위반" : ""].filter(Boolean).join(" + ") || "셋 다 아님";
    const ct = table(["조건 조합", "필지", "난방 신고 중 비중"], BD.combos.slice().sort((a, b) => b.requests_pct - a.requests_pct).map(c => ({ cls: c.f_repeat && c.f_rate && c.f_viol ? "hlrow" : "", cells: [esc(lab(c)), fmtN(c.buildings), `${c.requests_pct.toFixed(1)}%`] })), { num: [1, 2] });
    const C = BD.concentration, S = BD.screening, fp = (BD.focus.pluto || [])[0];
    const kp = [["난방 신고가 있었던 필지 (BBL)", fmtN(C.buildings), `상위 1%가 신고의 ${C.top1pct_share.toFixed(0)}%, 상위 10%가 ${C.top10pct_share.toFixed(0)}%`],
      ["10일 이상 반복된 필지", `${C.repeated_ge10_pct.toFixed(0)}%`, `이 필지들이 신고의 ${C.requests_in_repeated_pct.toFixed(0)}%`],
      ["세 조건을 모두 만족하는 필지", fmtN(S.all_three), `신고의 ${S.all_three_requests_pct.toFixed(0)}% · 맨해튼 ${S.by_borough.MANHATTAN || 0}, 브롱크스 ${S.by_borough.BRONX || 0}, 브루클린 ${S.by_borough.BROOKLYN || 0}`]];
    return card({ id: "places-bld", cls: "fixed", q: "건물 규모를 감안해도 난방 신고가 많은 곳은?",
      what: `<span class="fixtag">위 조건과 관계없는 전체 결과 (난방·온수)</span> 난방·온수 신고를 필지 번호(BBL)로 묶어, 뉴욕시 건물 정보(PLUTO)의 세대 수와 HPD 난방·온수 위반 기록을 붙였습니다 ${help("building")}.`,
      meta: meta("신고일 (같은 날 여러 건은 1일), %", "모든 주거 세대 대비 · 규모·준공 연도·자치구별", `난방·온수 신고 ${fmtN(BD.coverage.n)}건 중 PLUTO와 연결된 ${fmtN(BD.coverage.with_units)}건 (${(BD.coverage.with_units / BD.coverage.n * 100).toFixed(1)}%)`),
      body: `<div class="kpis">${kp.map(([l, v, s2]) => `<div class="kpi"><div class="lab">${l}</div><div class="val">${v}</div><div class="sub">${s2}</div></div>`).join("")}</div>` +
        (BD.left_open ? `<h4 class="minih">HPD가 「조건이 아직 남아 있음」으로 종료하지 않고 남겨 둔 신고가 있는 필지</h4>` +
          table(["필지", "필지 수", "신고가 있었던 날 (중앙값)", "난방·온수 위반 기록 있음", "세대 수 (중앙값)"], BD.left_open.slice().sort((a, b) => b.has_lo - a.has_lo).map(r => ({ cls: r.has_lo ? "hlrow" : "", cells: [r.has_lo ? "종료하지 않고 남겨 둔 신고 있음" : "없음", fmtN(r.buildings), `${f0(r.med_report_days)}일`, `<b>${pc(r.with_viol_pct)}</b>`, f0(r.med_units)] })), { num: [1, 2, 3, 4] }) +
          `<p class="note">종료하지 않고 남겨 둔 신고가 있는 필지는 위반 기록이 있는 비율이 훨씬 높습니다. 다만 더 크고 신고도 많아(세대·신고일 중앙값) 점검과 위반 발견의 기회도 많습니다. 문제가 남은 필지를 찾는 <b>단서</b>이지 확인된 결과가 아닙니다.</p>` : "") +
        `<h4 class="minih">자치구: 세대 수로 나눠도 많은가?</h4>` + bt +
        `<h4 class="minih">건물 규모별</h4>` + st_ +
        (BD.cb ? `<h4 class="minih">세부 지역: 세대 수로 나눠도 많은가?</h4>` + (() => {
          const sel = st.cd >= 0 ? CBS[st.cd] : null, cs = BD.cb_summary, mc = Math.max(...BD.cb.map(r => r.days_per_1000));
          const lab = r => `${BKO[r.borough] || r.borough} ${+r.cb.slice(0, 2)}`;
          const row = r => ({ cls: (st.b >= 0 && B[st.b] === r.borough) || (sel && r.cb === sel) ? "hlrow" : "", cells: [esc(lab(r)), fmtN(r.units), `${r.rank_requests}위`, `<b>${f0(r.days_per_1000)}</b>`, bar(r.days_per_1000, mc, "var(--s1)"), `${r.rank_per_unit}위`, `×${r.city_ratio.toFixed(1)}`] });
          const head = ["지역", "주거 세대", "신고 건수 순위", "1,000세대당 신고일", "", "세대 대비 순위", "뉴욕시 평균 대비"];
          return table(head, BD.cb.slice(0, 10).map(row), { num: [1, 2, 3, 5, 6] }) +
            details(`59곳 모두 보기 (세대 대비 순)`, table(head, BD.cb.map(row), { num: [1, 2, 3, 5, 6] })) +
            `<p class="note">뉴욕시 평균 1,000세대당 ${f0(cs.city_per_1000)}일. 신고 건수 순위와 세대 대비 순위의 순위 상관 ${cs.rank_corr_requests_vs_per_unit.toFixed(2)}. 지역마다 신고일이 가장 많은 건물 1곳을 빼도 상위 5곳은 같습니다. 위에서 고른 자치구·세부 지역은 강조 표시됩니다.</p>`; })() : "") +
        details("준공 연도별", at) +
        details("신고가 오래 반복된 필지일수록 위반 기록이 있나?", vt + `<p class="note">HPD 점검은 대부분 신고로 시작되므로, 신고가 많으면 위반이 발견될 기회도 많습니다(위반 건물의 ${BD.violations.pct_violation_buildings_with_complaint.toFixed(0)}%에 같은 기간 난방 신고가 있음).</p>`) +
        details("더 들여다볼 후보: 세 조건 조합", ct + `<p class="note">반복 = 1년 중 10일 이상 신고. 세대 대비 상위 = 6세대 이상 건물 중 세대 10곳당 신고일 상위 10%(${BD.rate_cut.toFixed(1)}일 이상). 위반 = 난방(§27-2029)·온수(§27-2031) 위반 기록 1건 이상. 순위가 아니며 건물 주소는 보고서 표에만 있습니다.</p>`),
      read: CURTXT(`${T.f}세대 수로 나눠도 브롱크스가 가장 많고(다른 자치구의 약 2배 이상), 세부 지역으로는 브롱크스 7·4·5, 맨해튼 12·10이 뉴욕시 평균의 약 2.7~3.4배입니다. 6~99세대의 중소 규모 건물과 1946년 이전 건물에서 많습니다. 신고는 일부 필지에 몰려 있고, 오래 반복된 필지일수록 위반 기록도 많습니다.${fp ? ` 집중 주소(브롱크스 집중 주소, ${fp.unitsres}세대, ${fp.yearbuilt}년)는 난방 신고가 25건뿐이고 위반 기록이 없어, 난방 문제 건물이 아닙니다(신고 대부분이 주거 소음).` : ""}`) + ` ${T.w}세대 수는 PLUTO 현재값이고, 위반 기록이 없다고 문제가 없었다는 뜻은 아닙니다. 공공임대주택(NYCHA)의 난방 신고는 이 데이터에 거의 없어 사실상 민간 건물에 대한 결과입니다(NYCHA 카드 참고). 건물주·기관 평가가 아닙니다.`,
      more: `자료: 311 난방·온수 신고 ${YR.label}, NYC Open Data PLUTO(세대 수·준공 연도), HPD 주택 위반 기록(점검 ${YR.hpd[0]} ~ ${YR.hpd[1]}, §27-2029·§27-2031). 「모든 1,000세대당」의 분모는 신고가 없는 건물을 포함한 PLUTO의 모든 주거 세대입니다. 세부 지역 분모 = 그 지역 PLUTO의 모든 주거 세대(PLUTO 커뮤니티 보드 기준, 311 신고의 지역과 99.999% 일치). 자세한 내용: 건물 보고서(reports/building_report.md)` });
  }
  function renderPlaces() {
    $("places-applies").innerHTML = appliesBar("places");
    const s = Object.assign({}, st);
    const rows = cRows(s), N = sum(rows), noAddr = sum(rows.filter(r => r[7] === 1));
    const selName = [st.b >= 0 ? bLabel(st.b) : "뉴욕시 전체", st.p >= 0 ? pShort(st.p) : "", st.a >= 0 ? aName(st.a) : "", st.m >= 0 ? mLabel(st.m) : ""].filter(Boolean).join(" · ");
    // top addresses
    let list = null, why = "";
    if (st.p >= 0 && st.m >= 0) why = "주소 순위는 「민원 유형」과 「기간」을 함께 고른 조합을 지원하지 않습니다. 둘 중 하나를 「전체」로 바꾸세요.";
    else if (!N) why = NO_DATA;
    else {
      const set = st.p >= 0 ? (st.a >= 0 ? "ap" : "p") : (st.a >= 0 && st.m >= 0 ? "am" : st.a >= 0 ? "a" : st.m >= 0 ? "m" : "");
      const key = [set, set.includes("a") ? st.a : -1, set.includes("m") ? st.m : -1, set.includes("p") ? st.p : -1].join("|");
      list = (TOP.get(key) || []);
      list = st.b >= 0 ? list.filter(r => r[4] === st.b && r[14] > 0).sort((x, y) => x[14] - y[14]) : list.filter(r => r[13] > 0).sort((x, y) => x[13] - y[13]);
      if (st.x) list = list.filter(r => !(r[4] === FOCUS_B && r[5] === FOCUS_K));
      list = list.slice(0, 10);
    }
    const isF = r => r[4] === FOCUS_B && r[5] === FOCUS_K;
    const W0 = wOf("places-body");
    const t1 = list && list.length ? list[0][6] : 0, t10 = list ? list.reduce((t, r) => t + r[6], 0) : 0;
    const gr = gRows(s), totG = gr.reduce((t, r) => t + r.g, 0);
    const kp = [
      ["신고가 가장 많은 주소 1곳의 비중", list && list.length ? pct(t1, N) : "-", list && list.length ? `${esc(list[0][5])} ${fmtN(t1)}건 / 현재 조건 ${fmtN(N)}건` : esc(why)],
      ["상위 10개 주소의 비중", list && list.length ? pct(t10, N) : "-", `나누는 기준(분모) = 주소 없는 신고 ${fmtN(noAddr)}건 포함 전체`],
      [`같은 날·장소·유형으로 묶은 신고 ${help("group")}`, totG ? `${fmtN(totG)}<small>묶음</small>` : "-", totG ? `신고 ${fmtN(gr.reduce((t, r) => t + r.n, 0))}건 → 묶음당 평균 ${(gr.reduce((t, r) => t + r.n, 0) / totG).toFixed(2)}건 (실제 사건 수 아님)` : NO_DATA],
    ];
    const kpis = `<div class="kpis">${kp.map(([l, v, s2]) => `<div class="kpi"><div class="lab">${l}</div><div class="val">${v}</div><div class="sub">${s2}</div></div>`).join("")}</div>`;
    let body1;
    if (!list) body1 = emptyBox(why, true);
    else if (!list.length) body1 = emptyBox(NO_DATA + " (주소와 자치구가 모두 있는 신고가 없음)");
    else body1 = legend([["var(--s1)", "신고 수 (괄호 = 현재 조건 신고 중 비중)"], ["var(--s2)", "같은 날·장소·유형 묶음 수"]]) +
      hbars(list.map((r, k) => ({ label: `${k + 1}. ${W0 < 480 ? r[5] : bLabel(r[4]) + " · " + r[5]}`, value: r[6], value2: r[7], valueText: `${fmtN(r[6])} (${pct(r[6], N, 2)})`, valueShort: fmtN(r[6]), value2Text: `${fmtN(r[7])}묶음`, value2Short: fmtN(r[7]), hl: isF(r),
        tip: `<b>${esc(B[r[4]])} · ${esc(r[5])}</b><br>신고 ${fmtN(r[6])}건 · 묶음 ${fmtN(r[7])}개 (묶음당 ${(r[6] / r[7]).toFixed(1)}건)<br>신고가 있던 날 ${r[10]}일 (${r[11]} ~ ${r[12]})<br>가장 많은 유형: ${esc(pShort(r[8]))} ${fmtN(r[9])}건` })),
        { series: [{ key: "value", color: "var(--s1)" }, { key: "value2", color: "var(--s2)" }], w: wOf("places-body") - 40, labelW: 280, valW: 120, aria: "상위 주소" }) +
      table(["순위", "주소 (자치구 · 주소 비교 키)", "신고 수", "비중", "묶음 수", "신고가 있던 날", "처음 ~ 마지막", "가장 많은 유형"],
        list.map((r, k) => ({ cls: isF(r) ? "focus" : "", cells: [k + 1, `${esc(bLabel(r[4]))} · <code>${esc(r[5])}</code>`, fmtN(r[6]), pct(r[6], N, 2), fmtN(r[7]), `${r[10]}일`, `${r[11]} ~ ${r[12]}`, esc(pShort(r[8]))] })), { num: [0, 2, 3, 4, 5] });
    const share10 = N ? t10 / N : 0;
    const c1 = card({ id: "places-c1", q: "신고가 몇몇 주소에 몰려 있나요?",
      what: `현재 조건(${esc(selName)})에서 신고가 가장 많은 주소 10곳입니다. 주소 = 자치구 + 공백·대소문자만 통일한 주소 문자열.`,
      meta: meta("건, %", "같은 날·장소·유형 묶음 수(주황): 하루에 같은 곳에서 여러 번 들어온 신고를 하나로 본 수", `나누는 기준(분모) = 현재 조건 신고 ${fmtN(N)}건 (주소 없는 ${fmtN(noAddr)}건 포함)`),
      body: kpis + body1,
      read: list && list.length ? `${T.f}신고가 가장 많은 주소 10곳이 이 조건 신고의 ${pct(t10, N)}를 차지합니다. ${share10 >= 0.2 ? "몇몇 장소의 반복이 이 조건의 결과를 크게 좌우할 수 있습니다." : "대부분의 신고는 여러 주소에 흩어져 있습니다."} 신고가 있던 날이 많으면 여러 날에 걸친 반복, 적으면 특정 기간에 몰린 신고입니다. ${T.w}신고가 많다는 사실만으로 특정 주민의 행동, 자동 신고, 허위 신고, 실제 문제의 크기를 판단할 수 없습니다.` : "",
      more: "주소 또는 자치구가 없는 신고는 순위에서 빠지고, 이런 신고를 한 장소로 묶지 않습니다. 약어(ST/STREET)가 다르면 다른 주소로 셉니다. 묶음 = 같은 접수일·자치구·주소 비교 키·유형·세부 유형의 신고(데이터의 incident_group_id). 주소가 없으면 각각 1묶음입니다.",
      next: goBtn("when", "이 조건의 날짜별 변화 보기") });
    // include / exclude focus address by borough
    const rAll = cRows(Object.assign({}, s, { b: -1 }), true);
    const inc = B.map((_, i) => sum(rAll.filter(r => r[1] === i))), exc = B.map((_, i) => sum(rAll.filter(r => r[1] === i && r[4] === 0)));
    const rank = arr => { const o = KB.map(i => [arr[i], i]).sort((a, b) => b[0] - a[0]); const r = {}; o.forEach(([v, i], k) => r[i] = k + 1); return r; };
    const rkI = rank(inc), rkE = rank(exc), bi = KB.filter(i => inc[i] > 0).sort((x, y) => inc[y] - inc[x]);
    const changed = inc[FOCUS_B] !== exc[FOCUS_B];
    const c2 = card({ id: "places-c2", q: "한 주소를 빼면 지역 결과가 달라지나요?",
      what: "신고가 가장 많은 주소(브롱크스 브롱크스 집중 주소)를 포함했을 때와 뺐을 때의 자치구별 신고 수입니다.",
      meta: meta("건 (괄호 = 자치구 순위)", "포함(파랑) vs 제외(주황)", `현재 조건에서 자치구·지역 조건을 뺀 신고 · 위 「집중 주소」 선택과 관계없이 둘 다 표시`),
      body: bi.length ? legend([["var(--s1)", "포함"], ["var(--s2)", "제외"]]) + hbars(bi.map(i => ({ label: bLabel(i), value: inc[i], value2: exc[i], hl: i === FOCUS_B && changed,
        valueText: `${fmtN(inc[i])} (${rkI[i]}위)`, value2Text: `${fmtN(exc[i])} (${rkE[i]}위)`, valueShort: fmtN(inc[i]), value2Short: fmtN(exc[i]), tip: `<b>${esc(bLabel(i))}</b><br>포함 ${fmtN(inc[i])} · 제외 ${fmtN(exc[i])}<br>감소 ${pct(inc[i] - exc[i], inc[i])}` })),
        { series: [{ key: "value", color: "var(--s1)" }, { key: "value2", color: "var(--s2)" }], w: wOf("places-body") - 40, labelW: 120, valW: 130, aria: "포함 제외" }) : emptyBox(NO_DATA),
      read: changed ? `${T.f}신고가 가장 많은 한 주소를 빼면 브롱크스 신고가 ${fmtN(inc[FOCUS_B])} → ${fmtN(exc[FOCUS_B])}건으로 ${pct(inc[FOCUS_B] - exc[FOCUS_B], inc[FOCUS_B])} 줄어듭니다${rkI[FOCUS_B] !== rkE[FOCUS_B] ? `(자치구 순위 ${rkI[FOCUS_B]}위 → ${rkE[FOCUS_B]}위)` : ""}. ${T.w}빼고 본 결과가 정답이라는 뜻은 아닙니다. 그 신고도 실제로 접수된 기록입니다.`
        : `${T.f}현재 조건에는 이 주소의 신고가 없어 결과가 같습니다. 이 주소는 주로 주거 소음${PREV || BOTH ? "" : "(2025-11 ~ 2026-04)"}에 해당합니다.` });
    // fixed reference: repeat at house-numbered addresses
    if (!X.repeat) { $("places-body").innerHTML = c1 + c2 + cmpCard("repeat") + poiCard() + repeatProfileCard() + nychaCard() + buildingCard(); return; }
    const RP = X.repeat, q1 = RP.q1;
    const bins = RP.bins.map(b => ({ label: `${b.bin}건`, value: b.addr_pct, value2: b.report_pct, valueText: `주소 ${b.addr_pct.toFixed(1)}%`, value2Text: `신고 ${b.report_pct.toFixed(1)}%`, valueShort: `${b.addr_pct.toFixed(1)}%`, value2Short: `${b.report_pct.toFixed(1)}%`,
      tip: `<b>1년에 ${b.bin}건 신고된 주소</b><br>주소 ${fmtN(b.addresses)}곳 (${b.addr_pct.toFixed(1)}%)<br>신고 ${fmtN(b.reports)}건 (${b.report_pct.toFixed(1)}%)` }));
    const span = RP.span.map(x => ({ label: x.span_bin.slice(2), value: x.report_pct, valueText: `${x.report_pct.toFixed(1)}% (조합 ${fmtN(x.pairs)})`, valueShort: `${x.report_pct.toFixed(1)}%` }));
    const bt = st.p >= 0 ? RP.by_type.find(r => r.problem === P[st.p]) : null;
    const bb = RP.by_borough.map(r => [esc(BKO[r.g]), fmtN(+r.reports), (+r.addr_repeated_pct).toFixed(1) + "%", (+r.reports_at_repeated_addr_pct).toFixed(1) + "%", (+r.same_type_repeat_pct).toFixed(1) + "%"]);
    const c3 = card({ id: "places-c3", cls: "fixed", q: "신고는 여러 주소에 퍼져 있나요, 같은 주소에서 반복되나요?",
      what: `<span class="fixtag">위 조건과 관계없는 전체 결과</span> 번지가 있는 주소의 신고 ${fmtN(q1.reports)}건, 주소 ${fmtN(q1.addresses)}곳 기준입니다. <b>먼저 알아 둘 점</b>: 자료에 호실(세대) 정보가 없어 큰 건물의 여러 세대 신고가 한 주소로 모이므로, 「2건 이상 신고된 주소」의 비중은 구조적으로 높게 나옵니다.`,
      meta: meta("% (주소 중 비중 / 신고 중 비중)", "", `번지 주소만 (교차로·도로 구간·장소명·주소 없는 신고 ${fmtN(D.ref.eda_overview.rows_base - q1.reports)}건 제외: 한 지점으로 볼 수 없음)`),
      body: legend([["var(--s1)", "주소 중 비중"], ["var(--s2)", "신고 중 비중"]]) +
        hbars(bins, { series: [{ key: "value", color: "var(--s1)" }, { key: "value2", color: "var(--s2)" }], w: wOf("places-body") - 40, labelW: 110, valW: 110, aria: "주소당 신고 수" }) +
        `<h4 class="minih">같은 주소·같은 유형으로 2건 이상인 경우, 첫 신고와 마지막 신고 사이 기간 (신고 중 %)</h4>` +
        hbars(span, { w: wOf("places-body") - 40, labelW: 110, valW: 150, aria: "반복 기간" }) +
        details("자치구별·선택 유형 표 보기", table(["자치구", "신고", "2건 이상 신고된 주소 비중", "그런 주소의 신고 비중", "같은 주소·같은 유형 반복 신고 비중"], bb, { num: [1, 2, 3, 4] }) +
          (bt ? `<p><b>${esc(pShort(st.p))}</b>: 같은 주소에 같은 유형이 2건 이상인 신고 ${(+bt.reports_at_repeated_pct).toFixed(1)}%, 그중 여러 날에 걸친 반복 ${(+bt.reports_at_multi_day_pct).toFixed(1)}%, 상위 1개 주소 비중 ${(+bt.top1_addr_pct).toFixed(1)}%</p>` : "")),
      read: `${T.f}주소의 ${q1.addr_ge2_pct.toFixed(1)}%가 1년 동안 2건 이상 신고됐고, 그 주소들에서 나온 신고가 전체의 ${q1.reports_at_ge2_pct.toFixed(1)}%입니다. ${T.w}같은 주소의 후속 신고를 「재발」이나 「해결 실패」로 읽지 마세요. 세대(호실) 정보가 없어 큰 건물의 여러 세대 신고도 같은 주소의 반복으로 셉니다.`,
      more: `앞 신고가 아직 종료 기록이 없을 때 들어온 같은 주소·같은 유형 신고: ${RP.consecutive.while_prev_open_pct.toFixed(1)}%, 종료 기록 후 들어온 신고: ${RP.consecutive.after_prev_closed_pct.toFixed(1)}%. 자세한 내용: <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=repeat_address_report" target="_blank" rel="noopener">반복 주소 보고서</a>` });
    $("places-body").innerHTML = c1 + c2 + c3 + poiCard() + repeatProfileCard() + nychaCard() + buildingCard();
  }

  // ======================= 4. TIME =======================
  function delaySum(s) { return DL.filter(r => (s.m < 0 || r[0] === s.m) && (s.b < 0 || r[1] === s.b) && (s.a < 0 || r[2] === s.a) && (s.p < 0 || r[3] === s.p) && (!s.x || r[4] === 0))
    .reduce((t, r) => [t[0] + r[5], t[1] + r[6], t[2] + r[7], t[3] + r[8]], [0, 0, 0, 0]); }
  // ---------- re-report after closure, and survival view of closure time (reports/rereport_report.md) ----------
  // ---------- surge vs closure delay (reports/surge_delay_report.md) ----------
  function surgeCard() {
    if (BOTH) return cmpCard("surge"); const SG = window.SURGE_DATA; if (!SG) return "";
    const pp = v => `${v > 0 ? "+" : ""}${v.toFixed(1)}%p`, pc = v => v == null ? "-" : `${v.toFixed(1)}%`;
    const order = ["heat", "hydrant", "tree", "pothole"];
    const sel = st.p >= 0 ? ({ "HEAT/HOT WATER": "heat", "Damaged Tree": "tree", "Street Condition": "pothole", "Water System": "hydrant", "Water Maintenance": "hydrant" })[P[st.p]] : null;
    const rows = [];
    order.forEach(g => ["open7", "open30"].forEach(mt => { const a = SG.assessment.find(r => r.group === g && r.metric === mt && r.compare === "surge vs normal"); if (!a) return;
      rows.push({ cls: g === sel ? "hlrow" : "", cells: [esc(a.label), mt === "open7" ? "7일" : "30일", pc(a.adj_t), pc(a.adj_r), `<b>${pp(a.diff_main)}</b>`, `${pp(a.diff_min)} ~ ${pp(a.diff_max)}`, esc(a.status)] }); }));
    const cats = ["중복", "안내·접수 확인", "위반·문제 없음", "출입·확인 실패", "조치·위반 발부 기록"];
    const wt = table(["업무", ...cats], order.map(g => { const w = SG.wording.filter(r => r.group === g); return [esc(w[0] ? w[0].label : g), ...cats.map(c => { const r = w.find(x => x.category === c); return r && (r.adj_t || r.adj_r) ? pp(r.diff_pp) : "-"; })]; }), { num: [1, 2, 3, 4, 5] });
    const pt = table(["업무", "수준", "신고", "주로 언제", "7일 안에 종료 기록 없음", "30일", "절반 시점 (생존 분석)"],
      SG.plain.map(r => [esc(r.label), { normal: "평소", elevated: "조금 많음 (1.25~2배)", surge: "몰림 (2배 이상)" }[r.level], fmtN(r.n), esc(r.months), pc(r.open7), pc(r.open30), r.km_median_h == null ? "-" : fmtHtxt(r.km_median_h)]), { num: [2, 4, 5, 6] });
    return card({ id: "time-c6", cls: "fixed", q: "신고가 몰리면 종료 기록이 늦어지나요?",
      what: `<span class="fixtag">위 조건과 관계없는 전체 결과 (4개 업무)</span> 같은 자치구·같은 업무에서 접수 직전 7일의 신고가 <b>평소(직전 28일의 보통 수준)의 2배 이상</b>이었을 때 접수된 신고를 평소 신고와 비교합니다. 자치구·세부 유형·접수 월이 같은 신고끼리 맞춘 값입니다 ${help("matched")}.`,
      meta: meta("%, %p", "신고 몰림 vs 평소 (비슷한 조건끼리 비교)", `포트홀·난방·온수·손상된 나무·소화전 · ${PREV ? "2024-12-06 ~ 2025-10-31" : "2025-12-06 ~ 2026-10-31"} 접수 · 관찰 마감 ${YR.obs} 가정`),
      body: (() => { // 2026-12-01: the matched difference (surge - normal) with the range it moved through under the 4 other checks
          const eItems = [];
          order.forEach(g => ["open7", "open30"].forEach(mt => { const a = SG.assessment.find(r => r.group === g && r.metric === mt && r.compare === "surge vs normal"); if (!a) return;
            eItems.push({ label: `${a.label} · ${mt === "open7" ? "7일" : "30일"}`, v: a.diff_main, lo: a.diff_min, hi: a.diff_max, hl: g === sel,
              color: a.status === "유지" ? "var(--s1)" : a.status === "방향만 유지" ? "var(--s1-soft)" : "var(--dim)",
              side: `${pp(a.diff_main)} · ${a.status}`, sideShort: pp(a.diff_main),
              tip: `<b>${esc(a.label)} · ${mt === "open7" ? "7일" : "30일"} 안에 종료 기록 없음</b><br>몰림 ${pc(a.adj_t)} · 평소 ${pc(a.adj_r)}<br>차이 ${pp(a.diff_main)} (기준을 바꾼 범위 ${pp(a.diff_min)} ~ ${pp(a.diff_max)})<br>${esc(a.status)}` }); }));
          return legend([["var(--s1);border-radius:50%", "기준을 바꿔도 크기까지 유지"], ["var(--s1-soft);border-radius:50%", "방향만 유지"], ["var(--dim);border-radius:50%", "기준에 따라 방향이 바뀜"], ["rgba(42,120,214,0.3)", "기준을 바꾼 범위 (신뢰구간 아님)"]]) + `<p class="note legendnote">「기준을 바꾼 범위」는 분석 기준(비교 기간, 중복 기록 처리 등. 「자세한 기준 보기」 참고)을 바꿔 다시 계산했을 때 값이 움직인 폭입니다. 통계적 신뢰구간이 아닙니다.</p>` +
            rangePlot(eItems, { w: wOf("time-body") - 40, fmt: v => v === 0 ? (W < 560 ? "0" : "0 차이 없음") : `${v > 0 ? "+" : ""}${+v.toFixed(1)}%p`, leftText: "← 몰릴 때 오히려 빨리 종료", rightText: "몰릴 때 더 늦게 종료 →", leftShort: "← 빨라짐", rightShort: "늦어짐 →", aria: "업무별 신고 몰림 때와 평소의 종료 지연 차이" }); })() +
        details("표로 보기 (정확한 값)", table(["업무", "이 기간 안에 종료 기록 없음", "몰림", "평소", "차이", "기준을 바꾼 범위", "판정"], rows, { num: [2, 3, 4, 5] })) +
        details("신고가 몰렸을 때 종료 문구 비중의 차이 (몰림 − 평소)", wt + `<p class="note">종료된 신고 중 각 문구로 종료 처리된 비율의 차이(비슷한 조건끼리 비교). 「-」는 그 업무에서 쓰이지 않는 문구입니다.</p>`) +
        details("단순 비교 (계절·세부 유형이 섞인 값)", pt),
      read: CURTXT(`${T.f}소화전은 신고가 몰릴 때 조금 늦어졌고(+3%p), 손상된 나무는 오히려 빨리 종료 처리됐습니다(-7%p). 난방·온수도 늦어 보이지만(+4%p), 2026-01-24부터 HPD가 일부 난방 신고를 「조건이 아직 남아 있음」으로 종료하지 않고 남겨 두는 기록이 다시 많아진 시기와 겹친 것이어서, 그 기록을 빼면 +1%p 안팎으로 줄어듭니다. 포트홀은 기준에 따라 방향이 바뀌어 판단을 보류합니다. 소화전은 단순 비교로는 몰릴 때 빨리 종료 처리된 것처럼 보이지만, 즉시 종료되는 긴급 신고가 몰린 영향입니다. 난방은 몰릴 때 「중복」 종료이 약 8%p 늘었습니다.`) + ` ${T.w}여기서 업무량은 접수량이며 기관의 인력·출동 기록은 없습니다. 신고가 몰린 때는 날씨·업무 난도도 함께 바뀌므로 원인으로 읽지 마세요.`,
      more: "업무량 = 접수일 직전 7일 동안 같은 자치구·업무의 신고 수. 평소 = 그 값의 직전 28일 중앙값. 몰림 = 2배 이상, 평소 = 1.25배 미만. 처음 35일은 평소 수준을 계산할 수 없어 제외. 기준을 바꾼 4가지: 평소 56일, 몰림 기준 1.5배, 같은 날·장소·유형 묶음당 1건, HPD가 종료하지 않고 남겨 둔 기록 제외. 모든 기준에서 같은 방향이고 2.5%p 이상이면 「유지」. 포트홀은 평소 56일 기준에서 비교 가능한 신고가 12%뿐이라 방향이 바뀝니다. 자세한 내용: 급증과 지연 보고서(reports/surge_delay_report.md)" });
  }
  function rereportCards() {
    if (BOTH) return cmpCard("rereport"); const RR = window.REREPORT_DATA; if (!RR) return "";
    const pIdx = n => P.indexOf(n), pNm = n => pIdx(n) >= 0 ? pShort(pIdx(n)) : n;
    const f1 = v => v == null ? "-" : `${v.toFixed(1)}%`, fh = v => v == null ? "-" : fmtHtxt(v);
    const name = st.p >= 0 ? P[st.p] : null, tr = name && RR.by_type.find(r => r.problem === name);
    const ov = RR.overall.find(r => r.unit === "request" && r.scope === "all"), og = RR.overall.find(r => r.unit === "group" && r.scope === "all");
    const fixed = `<span class="fixtag">유형 조건만 반영 · 자치구·기관·기간·집중 주소 조건 미적용</span>`;
    const def = `종료된 신고 뒤에 <b>같은 번지 주소·같은 유형</b>으로 새 신고가 들어온 비율입니다 ${help("rereport")}. N일 비율의 분모는 종료 후 N일을 끝까지 지켜볼 수 있었던 종료 건입니다(신규 접수 자료 끝 ${YR.last_day}). <b>먼저 알아 둘 점</b>: 호실 정보가 없어 큰 건물은 여러 세대의 신고가 같은 주소로 잡히므로 재접수율이 구조적으로 높게 나옵니다.`;
    let body, read, q;
    if (!tr) {
      q = "종료 뒤 같은 주소에서 다시 신고가 들어오나요?";
      const rows = RR.by_type.map(r => ({ attr: pIdx(r.problem) >= 0 ? ` data-setp="${pIdx(r.problem)}"` : "",
        cells: [esc(pNm(r.problem)), fmtN(r.closures), f1(r.rate_1d), f1(r.rate_7d), `<b>${f1(r.rate_30d)}</b>`, f1(r.rate_30d_group)] }));
      body = `<div class="kpis">${[["7일 안 재접수", f1(ov.rate_7d), `종료 ${fmtN(ov.n_7d)}건 기준 · 같은 날·장소·유형 묶음 단위 ${f1(og.rate_7d)}`],
        ["30일 안 재접수", f1(ov.rate_30d), `묶음 단위 ${f1(og.rate_30d)}`]].map(([l, v, s2]) => `<div class="kpi"><div class="lab">${l}</div><div class="val">${v}</div><div class="sub">${s2}</div></div>`).join("")}</div>` +
        (() => { const H = "HEAT/HOT WATER", NA = window.PROPOSAL_DATA && window.PROPOSAL_DATA.no_access; if (!NA) return "";
          // corrected 2026-11-28: the 'access / check failed' group mixes in an ambiguous HPD wording (see proposal 2)
          const t = (y, c) => (NA.timing.find(r => r.year === y && r.rcat === c) || {}).within_7d, m = k => (NA.matched.find(r => r.year === k) || {}).request_7d;
          return `<div class="callout">${T.f}<b>난방·온수</b>: HPD가 「들어가지 못해 종료」라고 명시한 종료 뒤 7일 안 재접수는 <b>${f1(t("2025-11 ~ 2026-10", "출입 실패(명시)"))}</b>, 「복구 확인·위반 발부」 뒤 ${f1(t("2025-11 ~ 2026-10", "조치·위반 발부 기록"))}입니다(올해). 같은 조건으로 맞춰도 지난해 ${m("prev")}%p, 올해 ${m("cur")}%p로 <b>오히려 적습니다</b>. 처음에는 결과가 적히지 않은 「점검을 했거나 시도했다」 문구까지 출입 실패로 세어 「출입 실패 뒤 더 빨리 재접수」라고 했다가 철회했습니다. 아래 표는 그 문구를 「점검 (결과 불명)」으로 따로 둔 새 분류입니다. <button class="link" data-setp="${P.indexOf(H)}">난방·온수 종료 문구별 보기 →</button></div>`; })() +
        (() => { // 2026-12-01: 30-day re-report rate as bars; the three highest are strong blue
          const top3 = [...RR.by_type].sort((x, y) => (y.rate_30d || 0) - (x.rate_30d || 0)).slice(0, 3).map(r => r.problem);
          const items = RR.by_type.map(r => ({ label: pNm(r.problem), value: r.rate_30d || 0, valueText: `30일 ${f1(r.rate_30d)} · 7일 ${f1(r.rate_7d)}`, valueShort: f1(r.rate_30d),
            color: top3.includes(r.problem) ? "var(--s1)" : "var(--s1-soft)", attr: pIdx(r.problem) >= 0 ? ` data-setp="${pIdx(r.problem)}"` : "",
            tip: `<b>${esc(pNm(r.problem))}</b><br>종료 ${fmtN(r.closures)}건<br>1일 ${f1(r.rate_1d)} · 7일 ${f1(r.rate_7d)} · 30일 ${f1(r.rate_30d)}<br>묶음 단위 30일 ${f1(r.rate_30d_group)}<br><small>누르면 종료 문구별 보기</small>` }));
          return `<h4 class="minih">유형별 30일 안 재접수율 (종료 많은 15개 유형 순)</h4>` + legend([["var(--s1)", "가장 높은 3개 유형"], ["var(--s1-soft)", "그 밖의 유형"]]) + `<p class="note legendnote">진한 색은 먼저 읽을 곳을 표시한 것이며, 좋고 나쁨의 평가가 아닙니다.</p>` +
            hbars(items, { w: wOf("time-body") - 40, labelW: 150, valW: 150, max: 100, aria: "유형별 30일 안 재접수율" }); })() +
        details("표로 보기 (정확한 값)", table(["유형 (종료 많은 15개)", "종료", "1일", "7일", "30일", "30일 (묶음 단위)"], rows, { num: [1, 2, 3, 4, 5] })) +
        `<p class="note">막대나 행을 누르면 그 유형을 고르고, 종료 문구별 재접수율을 볼 수 있습니다.</p>`;
      read = CURTXT(`${T.f}종료된 신고의 약 3분의 1이 7일 안에, 절반 가까이가 30일 안에 같은 주소·유형으로 다시 접수됩니다. 소음·난방은 높고 눈·얼음·거리 오염은 낮습니다.`) + ` ${T.w}재접수는 해결 실패가 아닙니다. 같은 건물의 다른 세대, 새로 생긴 문제, 같은 사람의 재신고를 구분할 수 없습니다.`;
    } else {
      q = `${esc(pNm(name))}: 어떻게 종료된 신고 뒤에 다시 신고가 들어오나요?`;
      const km = Object.fromEntries(RR.km.filter(r => r.problem === name && r.scope === "all").map(r => [r.category, r]));
      const wr = RR.by_wording.filter(r => r.problem === name);
      const mt = Object.fromEntries(RR.matched.filter(r => r.problem === name).map(r => [r.category, r]));
      const REF = "조치·위반 발부 기록";
      const rows = wr.map(r => { const m = mt[r.rcat], k = km[r.rcat];
        return { cls: r.rcat === REF ? "hlrow" : "", cells: [esc(r.rcat) + (r.rcat === REF ? " <small>(비교 기준)</small>" : ""), fmtN(r.closures), f1(r.rate_1d), f1(r.rate_7d), f1(r.rate_30d),
          k && k.median_days != null ? `${k.median_days.toFixed(1)}일` : "-",
          m ? `${m.diff_main > 0 ? "+" : ""}${m.diff_main.toFixed(1)}%p <small>(${m.diff_min.toFixed(1)}~${m.diff_max.toFixed(1)})</small>` : (r.rcat === REF ? "기준" : "-"),
          m ? esc(m.status) : "-"] }; });
      const all = km["(전체)"];
      body = `<div class="kpis">${[["7일 안 재접수", f1(tr.rate_7d), `종료 ${fmtN(tr.n_7d)}건 기준 · 묶음 단위 ${f1(tr.rate_7d_group)}`],
        ["30일 안 재접수", f1(tr.rate_30d), `묶음 단위 ${f1(tr.rate_30d_group)}`],
        ["재접수 절반 시점", all && all.median_days != null ? `${all.median_days.toFixed(1)}일` : "절반 미만", "생존 분석: 추적이 짧은 종료 건도 반영"]].map(([l, v, s2]) => `<div class="kpi"><div class="lab">${l}</div><div class="val">${v}</div><div class="sub">${s2}</div></div>`).join("")}</div>` +
        (() => { // 2026-12-01: 30-day rate per closure wording. Grey = the comparison wording; strong blue = a gap that held under every check
          const items = wr.map(r => { const m = mt[r.rcat];
            return { label: r.rcat + (name === "HEAT/HOT WATER" && r.rcat === "출입·확인 실패" ? " *" : ""), value: r.rate_30d || 0, valueText: `${f1(r.rate_30d)}${m ? ` (기준 대비 ${m.diff_main > 0 ? "+" : ""}${m.diff_main.toFixed(1)}%p)` : r.rcat === REF ? " (비교 기준)" : ""}`, valueShort: f1(r.rate_30d),
              hl: r.rcat === REF, color: r.rcat === REF ? "var(--dim)" : m && m.status === "유지" ? "var(--s1)" : "var(--s1-soft)",
              tip: `<b>${esc(r.rcat)}</b><br>종료 ${fmtN(r.closures)}건<br>1일 ${f1(r.rate_1d)} · 7일 ${f1(r.rate_7d)} · 30일 ${f1(r.rate_30d)}` + (m ? `<br>맞춘 비교(30일, ${REF} 대비): ${m.diff_main > 0 ? "+" : ""}${m.diff_main.toFixed(1)}%p · ${esc(m.status)}` : "") }; });
          return `<h4 class="minih">종료 문구별 30일 안 재접수율</h4>` + legend([["var(--dim)", `비교 기준 (${REF})`], ["var(--s1)", "맞춘 비교에서도 차이가 유지됨"], ["var(--s1-soft)", "기준에 따라 달라짐"]]) +
            hbars(items, { w: wOf("time-body") - 40, labelW: 150, valW: 230, max: 100, aria: "종료 문구별 30일 안 재접수율" }) +
            (() => { // 2026-12-01: this chart's access group is broader than proposal 2's; say so, with proposal 2's own numbers
              if (name !== "HEAT/HOT WATER") return "";
              const NA = window.PROPOSAL_DATA && window.PROPOSAL_DATA.no_access, x = NA && NA.timing.find(r => r.year === YR.label && r.rcat === "출입 실패(명시)");
              const w = wr.find(r => r.rcat === "출입·확인 실패");
              return x && w ? `<p class="note defnote">* 이 막대의 「출입·확인 실패」는 「들어가지 못해 종료」 외에 「일부만 들어가 확인함」·「대상자를 찾지 못함」·「두 번 조사를 시도함」 같은 문구까지 넣은 <b>넓은 분류</b>입니다(종료 ${fmtN(w.closures)}건). 제안 2는 HPD가 「들어가지 못해 종료」라고 <b>명시한 종료만</b> 세고, 7일을 끝까지 지켜볼 수 있는 ${fmtN(x.n_7d_followable)}건을 분모로 써서 7일 ${f1(x.within_7d)} · 30일 ${f1(x.within_30d)}입니다. 두 값 모두 「조치·위반 발부 기록」보다 낮다는 결론은 같습니다.</p>` : ""; })(); })() +
        details("표로 보기 (정확한 값)", table(["종료 문구", "종료", "1일", "7일", "30일", "재접수 절반 시점", "맞춘 비교 30일 (조치 대비)", "판정"], rows, { num: [1, 2, 3, 4, 5, 6] })) +
        (name === "HEAT/HOT WATER" ? details("증상별(난방 없음·온수 없음) 30일 재접수율", table(["증상", "종료 문구", "종료", "30일"], RR.heat_symptom.map(r => [esc(r.addl), esc(r.rcat), fmtN(r.closures), f1(r.rate_30d)]), { num: [2, 3] })) : "");
      read = (name === "HEAT/HOT WATER" ? `${T.f}「출입·확인 실패」(들어가지 못해 종료) 뒤에는 같은 조건의 「조치」보다 재접수가 오히려 적습니다. 결과가 적히지 않은 「점검 (결과 불명)」 뒤에는 재접수가 매우 많습니다(이 문구의 뜻은 확인 안 함). ${T.w}난방의 「조치·위반 발부 기록」은 대부분 세입자·전화의 난방 복구 확인입니다. ` + CURTXT(`${T.f}「중복」 종료 뒤 재접수가 가장 많은 것은 이미 여러 세대가 신고 중인 건물이라는 표시로 보입니다.`) + " " : "") +
        `${T.w}종료 문구가 재접수의 원인이라는 뜻이 아닙니다. 어떤 건물·상황에서 그 문구가 나오는지가 함께 작용합니다. 재접수는 해결 실패가 아닙니다.`;
    }
    const c4 = card({ id: "time-c4", cls: "fixed", q, what: fixed + " " + def,
      meta: meta("%, 일", tr ? "각 종료 문구 vs 「조치·위반 발부 기록」(맞춘 비교: 세부 유형·증상·접수 월·자치구가 같은 것끼리)" : "", `번지 주소의 종료 신고 ${fmtN(RR.counts.index_closures)}건 (${YR.label} 접수)`),
      body, read,
      more: `재접수 = 종료 시각 이후 같은 자치구·주소 비교 키·유형으로 처음 들어온 새 신고. 종료 = 종료 시각이 접수 이후이고 ${YR.obs} 00:00(가정) 전. 묶음 단위 = 같은 날·장소·유형·세부 유형 묶음당 한 번(묶음의 마지막 종료, 종료 기록이 없는 신고가 있는 묶음 제외). 판정: 신고·묶음 단위 × 집중 주소 포함·제외 4가지 모두 같은 방향이고 2.5%p 이상이면 「유지」. 재접수 절반 시점은 아직 종료 기록이 없는 신고까지 넣은 계산(생존 분석)로, 자료 끝까지 재접수가 없던 종료도 그 시점까지 반영합니다. 자세한 내용: 재접수 보고서(reports/rereport_report.md)` });
    // survival view of closure time
    let c5 = "";
    const ck = RR.closure_km;
    if (name && ck.some(r => r.problem === name)) {
      const rows = ck.filter(r => r.problem === name).map(r => ({ cls: r.borough === "(전체)" ? "hlrow" : "",
        cells: [r.borough === "(전체)" ? "뉴욕시 전체" : esc(BKO[r.borough] || r.borough), fmtN(r.n), `${r.open_pct.toFixed(1)}%`, fh(r.closed_only_median_h), `<b>${fh(r.km_median_h)}</b>`, fh(r.closed_only_p90_h), `<b>${fh(r.km_p90_h)}</b>`] }));
      const bo = RR.borough_order.find(r => r.problem === name);
      c5 = card({ id: "time-c5", cls: "fixed", q: `${esc(pNm(name))}: 아직 종료 기록이 없는 신고까지 넣으면 시간이 달라지나요?`,
        what: `<span class="fixtag">유형 조건만 반영</span> 위의 시간 값은 이미 종료 기록이 있는 신고만으로 계산합니다. 아직 종료 기록이 없는 신고까지 넣은 계산(생존 분석) ${help("survival")}은 ${YR.obs}까지 종료 기록이 없던 신고도 「그때까지는 끝나지 않았다」로 넣어 계산합니다.`,
        meta: meta("시간", "종료 건만 vs 아직 종료 기록이 없는 신고까지 넣은 계산", "자치구가 있는 신고 · 이 표의 「종료 건만」은 접수와 같은 시각에 종료 처리된 0시간 기록까지 넣어 계산합니다. 위 KPI의 「절반이 종료 기록에 도달한 시간」은 0시간 기록과 상태·날짜가 맞지 않는 기록을 빼고 계산해 더 길게 나옵니다(예: 도로 상태 KPI 51시간 vs 이 표 36시간, 0시간 종료가 약 14%). 같은 이름이지만 계산 대상이 다릅니다."),
        body: dumbLog(ck.filter(r => r.problem === name).map(r => ({ label: r.borough === "(전체)" ? "뉴욕시 전체" : (BKO[r.borough] || r.borough), hl: r.borough === "(전체)",
          a: r.closed_only_p90_h, b: r.km_p90_h, side: `종료 기록 없음 ${r.open_pct.toFixed(1)}%`, sideShort: `${r.open_pct.toFixed(1)}%`,
          tip: `<b>${esc(r.borough === "(전체)" ? "뉴욕시 전체" : (BKO[r.borough] || r.borough))}</b><br>신고 ${fmtN(r.n)}건 · 마감 때 종료 기록 없음 ${r.open_pct.toFixed(1)}%<br><b>90% 시점: 종료 건만 ${fh(r.closed_only_p90_h)} → 생존 분석 ${fh(r.km_p90_h)}</b><br>절반 시점: 종료 건만 ${fh(r.closed_only_median_h)} → 생존 분석 ${fh(r.km_median_h)}` })),
          { w: wOf("time-body") - 40, aName: "90% 시점: 종료 건만", bName: "90% 시점: 종료 기록 없는 신고까지 (생존 분석)", aria: "자치구별 두 계산 방법의 90% 시점" }) +
          details("표로 보기 (정확한 값)", table(["자치구", "신고", "마감 때 종료 기록 없는 비율", "절반 시점: 종료 건만 (0시간 포함)", "절반 시점: 생존 분석", "90% 시점: 종료 건만", "90% 시점: 생존 분석"], rows, { num: [1, 2, 3, 4, 5, 6] })),
        read: `${T.f}${bo ? (bo.spearman >= 0.99 ? "자치구 순서는 두 방법에서 같습니다." : `자치구 순서 상관 ${bo.spearman.toFixed(1)} — 일부 순서가 바뀌지만 가장 오래 걸리는 자치구는 ${bo.slowest_closed === bo.slowest_km ? "같습니다" : "다릅니다"}.`) : ""} 종료 기록이 없는 신고가 많은 유형일수록 「종료 건만」의 값, 특히 90% 시점이 실제보다 짧게 나옵니다.` });
    } else if (!name) {
      const rows = ck.filter(r => r.borough === "(전체)").map(r => ({ attr: pIdx(r.problem) >= 0 ? ` data-setp="${pIdx(r.problem)}"` : "",
        cells: [esc(pNm(r.problem)), `${r.open_pct.toFixed(1)}%`, fh(r.closed_only_median_h), `<b>${fh(r.km_median_h)}</b>`, fh(r.closed_only_p90_h), `<b>${fh(r.km_p90_h)}</b>`] }));
      c5 = card({ id: "time-c5", cls: "fixed", q: "아직 종료 기록이 없는 신고까지 넣으면 시간이 달라지나요?",
        what: `<span class="fixtag">위 조건과 관계없는 전체 결과</span> 종료 기록이 있는 신고만으로 계산한 값과, ${YR.obs}까지 종료 기록이 없던 신고도 넣은 계산(생존 분석) ${help("survival")} 값을 비교합니다.`,
        meta: meta("시간", "종료 건만 vs 아직 종료 기록이 없는 신고까지 넣은 계산", "신고가 많은 15개 유형 · 행을 누르면 자치구별 비교"),
        body: dumbLog(ck.filter(r => r.borough === "(전체)").map(r => ({ label: pNm(r.problem), a: r.closed_only_p90_h, b: r.km_p90_h,
            side: `종료 기록 없음 ${r.open_pct.toFixed(1)}%`, sideShort: `${r.open_pct.toFixed(1)}%`, attr: pIdx(r.problem) >= 0 ? ` data-setp="${pIdx(r.problem)}"` : "",
            tip: `<b>${esc(pNm(r.problem))}</b><br>마감 때 종료 기록 없음 ${r.open_pct.toFixed(1)}%<br><b>90% 시점: 종료 건만 ${fh(r.closed_only_p90_h)} → 생존 분석 ${fh(r.km_p90_h)}</b><br>절반 시점: 종료 건만 ${fh(r.closed_only_median_h)} → 생존 분석 ${fh(r.km_median_h)}<br><small>누르면 자치구별 비교</small>` })),
            { w: wOf("time-body") - 40, aName: "90% 시점: 종료 건만", bName: "90% 시점: 종료 기록 없는 신고까지 (생존 분석)", aria: "유형별 두 계산 방법의 90% 시점" }) +
          details("표로 보기 (정확한 값)", table(["유형", "마감 때 종료 기록 없는 비율", "절반: 종료 건만 (0시간 포함)", "절반: 생존 분석", "90%: 종료 건만", "90%: 생존 분석"], rows, { num: [1, 2, 3, 4, 5] })),
        read: CURTXT(`${T.f}도로 상태·배관·비위생 상태처럼 오래 걸리는 업무는 「종료 건만」으로 계산하면 짧게 나오며, 90% 시점은 도로 상태가 270시간에서 625시간으로 늘어납니다. 경찰 출동 유형은 종료 기록이 없는 신고가 거의 없어 차이가 없습니다. 15개 유형 중 13개는 자치구 순서가 두 방법에서 완전히 같습니다.`) });
    }
    return c4 + c5;
  }
  function renderTime() {
    $("time-applies").innerHTML = appliesBar("time");
    const s = Object.assign({}, st, { cd: -1 });
    const rows = cRows(s), N = sum(rows), q = qGet(s.m, s.b, s.a, s.p, s.x), dl = delaySum(s);
    const selName = [st.b >= 0 ? bLabel(st.b) : "뉴욕시 전체", st.p >= 0 ? pShort(st.p) : "모든 유형", st.a >= 0 ? aName(st.a) : "", st.m >= 0 ? mLabel(st.m) : "전체 기간"].filter(Boolean).join(" · ");
    const agencies = (() => { const m = new Map(); rows.forEach(r => m.set(r[2], (m.get(r[2]) || 0) + r[8])); return [...m.entries()].sort((x, y) => y[1] - x[1]); })();
    const agLine = st.p >= 0 && agencies.length ? `<div class="agline">담당 기관: ${agencies.slice(0, 2).map(([a, n]) => `<b>${esc(aLabel(a))}</b> — ${esc(aMission(a))} <button class="hbtn" data-help="agency:${A[a]}">기관 설명</button>`).join("<br>")}</div>` : "";
    const kp = [
      [`절반이 종료 기록에 도달한 시간 ${help("median")}`, q ? fmtH(q[6]) : "-", q ? `중앙값 · 계산 대상: 종료 기록이 있는 신고 ${fmtN(q[5])}건 (현재 조건 ${fmtN(N)}건 중 ${pct(q[5], N)})` : NO_DATA],
      [`90%가 종료 기록에 도달한 시간 ${help("p90")}`, q ? fmtH(q[7]) : "-", q ? "같은 계산 대상 중 나머지 10%는 이보다 오래 걸림. 전체 신고의 90%가 해결됐다는 뜻이 아님. 아직 종료 기록이 없는 신고가 빠져 있어, 오래 걸리는 업무는 실제보다 짧게 나옴(아래 「아직 종료 기록이 없는 신고까지 넣으면」 카드)" : NO_DATA],
      [`7일 안에 종료 기록이 없는 비율 ${help("nonclose")}`, dl[0] ? pctF(dl[1], dl[0]) : "-", dl[0] ? `${per100(dl[1], dl[0])} · 분모: 7일 이상 지켜볼 수 있었던 신고 ${fmtN(dl[0])}건` : NO_DATA],
      [`30일 안에 종료 기록이 없는 비율`, dl[2] ? pctF(dl[3], dl[2]) : "-", dl[2] ? `${per100(dl[3], dl[2])} · 분모: ${YR.elig30}까지 접수된 신고 ${fmtN(dl[2])}건` : NO_DATA],
    ];
    const kpis = `<div class="kpis">${kp.map(([l, v, s2]) => `<div class="kpi"><div class="lab">${l}</div><div class="val">${v}</div><div class="sub">${s2}</div></div>`).join("")}</div>` +
      (q && q[5] < SMALL_N ? `<p class="warnline">${T.w}종료 기록이 있는 신고가 ${q[5]}건뿐이라 값이 불안정합니다.</p>` : "");
    const c1 = card({ id: "time-c1", q: `${esc(selName)}: 종료 기록까지 얼마나 걸렸나요?`,
      what: "신고 접수부터 종료 기록까지의 시간입니다. 「종료 기록」은 기관이 신고를 종료 처리한 기록이며, 실제 해결이나 수리 완료의 증거가 아닙니다.",
      meta: meta("시간·일, %", "", `현재 조건 신고 ${fmtN(N)}건`), body: agLine + kpis,
      read: `${T.w}위 두 시간 값과 아래 두 비율은 계산 대상이 다릅니다. 시간 값은 이미 종료 기록이 있는 신고만으로 계산하므로, 오래 걸려 아직 종료 기록이 없는 신고가 빠져 실제보다 짧게 보일 수 있습니다. 7일·30일 비율은 그만큼 지켜볼 수 있었던 신고 전체가 분모입니다.`,
      more: "시간 값: 상태가 「종료」이고, 처리 시간(종료 − 접수)이 0보다 크며, 상태와 종료일이 서로 맞는 신고(기존 탐색 분석 기준). 조건마다 원자료에서 정확히 계산.<br>" +
        (BOTH ? "7일·30일 비율과 위 시간 값: 각 해의 관찰 마감(2025-11-11, 2026-11-11)을 따로 적용했습니다. 지난해 신고는 그 뒤에 종료 처리된 기록을 쓰지 않습니다." : PREV ? "7일·30일 비율과 위 시간 값: 지난해 자료는 2026-11-25에 받아 그 뒤에 종료 처리된 기록도 들어 있지만, 올해와 같은 길이로 지켜보도록 2025-11-11 00:00 전 종료 시각만 종료로 봤습니다(그 뒤에 종료 처리된 신고는 종료 기록이 없는 신고로 셈)." : "7일·30일 비율: 관찰 마감을 2026-11-11 00:00으로 가정(원본 파일은 2026-11-12자이지만 기록된 종료 시각이 2026-11-11 03:25에서 끝남).") + " 마감 전 종료 시각이 있으면 종료로 보고, 종료 시각이 접수보다 빠른 기록은 제외. 이 기준은 상태가 「종료(Closed)」가 아니어도 종료 시각이 있으면 종료로 봅니다." });
    // same work compared across boroughs
    let c2;
    if (st.p < 0) {
      const tops = [...rows.reduce((m, r) => m.set(r[3], (m.get(r[3]) || 0) + r[8]), new Map()).entries()].sort((x, y) => y[1] - x[1]).slice(0, 8);
      const tbl = tops.map(([p, n]) => { const qp = qGet(s.m, s.b, s.a, p, s.x); return { cls: qp && qp[5] < SMALL_N ? "small" : "", attr: ` data-setp="${p}"`, cells: [esc(pShort(p)), fmtN(n), qp ? fmtHtxt(qp[6]) : "-", qp ? fmtHtxt(qp[7]) : "-", qp ? fmtN(qp[5]) : "0"] }; });
      // 2026-12-01: the same 8 types as a log-scale dot plot (busiest first, not a speed ranking); the table stays folded below
      const tItems = tops.map(([p, n]) => { const qp = qGet(s.m, s.b, s.a, p, s.x); if (!qp) return null; const d = delaySum(Object.assign({}, s, { p }));
        return { label: pShort(p), med: qp[6], p90: qp[7], small: qp[5] < SMALL_N, attr: ` data-setp="${p}"`,
          side: `7일 내 종료 기록 없음 ${d[0] ? pctF(d[1], d[0]) : "-"}`, sideShort: d[0] ? pctF(d[1], d[0]) : "-",
          tip: `<b>${esc(pShort(p))}</b><br>신고 ${fmtN(n)}건<br>절반 ${fmtHtxt(qp[6])} · 90% ${fmtHtxt(qp[7])}<br>계산 대상 ${fmtN(qp[5])}건<br><small>누르면 이 유형을 선택</small>` }; }).filter(Boolean);
      c2 = card({ id: "time-c2", q: "같은 업무끼리 비교하려면 유형을 고르세요",
        what: "민원 유형마다 걸리는 시간이 크게 다릅니다(예: 경찰 출동 유형은 몇 시간, 주택 수리 유형은 며칠). 그래서 지역·기관 비교는 같은 유형 안에서 하는 것이 해석하기 쉽습니다.",
        meta: meta("시간 (로그 눈금: 눈금 한 칸마다 시간이 몇 배씩 길어짐) · 오른쪽 % = 7일 안에 종료 기록이 없는 비율", "", "현재 조건의 신고가 많은 8개 유형(많은 순, 빠른 순 아님) · 줄을 누르면 그 유형을 선택"),
        body: (tItems.length ? dotLog(tItems, { w: wOf("time-body") - 40, aria: "유형별 종료 기록까지 걸린 시간" }) : emptyBox(NO_DATA)) +
          details("표로 보기 (정확한 값)", table(["유형", "신고 수", "절반이 종료 기록", "90%가 종료 기록", "계산 대상(종료 건)"], tbl, { num: [1, 2, 3, 4] })),
        read: `${T.w}유형 사이의 시간 차이는 업무의 성격(현장 출동, 점검, 수리) 차이이지 기관의 효율 차이가 아닙니다.` });
    } else {
      const items = [];
      KB.forEach(b => {
        const qb = qGet(s.m, b, s.a, s.p, s.x); const sb = Object.assign({}, s, { b }); const d = delaySum(sb);
        if (!qb) return;
        items.push({ label: bLabel(b), hl: b === st.b, med: qb[6], p90: qb[7], small: qb[5] < SMALL_N,
          side: `7일 내 종료 기록 없음 ${d[0] ? pctF(d[1], d[0]) : "-"}`, sideShort: d[0] ? pctF(d[1], d[0]) : "-",
          tip: `<b>${esc(bLabel(b))} · ${esc(pShort(st.p))}</b><br>절반 ${fmtHtxt(qb[6])} · 90% ${fmtHtxt(qb[7])}<br>계산 대상 ${fmtN(qb[5])}건<br>7일 안에 종료 기록 없음 ${d[0] ? `${fmtN(d[1])} / ${fmtN(d[0])}건` : "-"}` });
      });
      const qa = qGet(s.m, -1, s.a, s.p, s.x);
      c2 = card({ id: "time-c2", q: `같은 유형(${esc(pShort(st.p))})끼리 자치구를 비교하면?`,
        what: "같은 민원 유형만 놓고 자치구마다 종료 기록까지 걸린 시간을 보여 줍니다. 순서는 자치구 고정 순서이며 빠른 순위가 아닙니다.",
        meta: meta("시간 (로그 눈금) · 오른쪽 % = 7일 안에 종료 기록이 없는 비율", qa ? `뉴욕시 전체 같은 유형: 절반 ${fmtHtxt(qa[6])}, 90% ${fmtHtxt(qa[7])}` : "", `${esc(pShort(st.p))}${st.a >= 0 ? " · " + esc(aName(st.a)) : ""} · ${st.m >= 0 ? mLabel(st.m) : "전체 기간"}`),
        body: items.length ? dotLog(items, { w: wOf("time-body") - 40, aria: "자치구별 처리 시간" }) : emptyBox(NO_DATA),
        read: `${T.w}같은 유형이어도 세부 유형(예: 포트홀 vs 도로 함몰), 접수 시기, 담당 부서가 지역마다 다를 수 있습니다. 차이가 보이면 아래 「비슷한 업무끼리 맞춘 비교」로 확인하세요. 성과 순위로 읽지 마세요.`,
        more: "회색 점은 계산 대상이 100건 미만이라 참고만 하세요. 7일 비율의 분모는 7일 이상 지켜볼 수 있었던 신고입니다." });
    }
    // fixed reference: matched comparison (playbook)
    if (!X.playbook) { $("time-body").innerHTML = c1 + c2 + cmpCard("matched") + surgeCard() + rereportCards(); return; }
    const PB = X.playbook, L1 = PB.L1;
    const g = met => Object.fromEntries(L1.filter(x => x.metric === met).map(x => [x.borough, x]));
    const gm = g("median_h"), g30 = g("nonclose30");
    const rowsL1 = ["BRONX", "BROOKLYN", "MANHATTAN", "QUEENS", "STATEN ISLAND"].map(b => {
      const x = gm[b], y = g30[b]; if (!x) return null;
      return [esc(BKO[b]), `${x.raw_t.toFixed(1)} / ${x.raw_o.toFixed(1)}`, `<b>${x.adj_t_main.toFixed(1)} / ${x.adj_o_main.toFixed(1)}</b>`,
        y ? `${(y.raw_t * 100).toFixed(1)}% / ${(y.raw_o * 100).toFixed(1)}%` : "-", y ? `<b>${(y.adj_t_main * 100).toFixed(1)}% / ${(y.adj_o_main * 100).toFixed(1)}%</b>` : "-",
        `${(x.incl_t * 100).toFixed(0)}% / ${(x.incl_o * 100).toFixed(0)}%`,
        (x.eff_min >= 0.9 && x.eff_max <= 1.11) ? `차이 작음 (×${x.eff_min.toFixed(2)}~${x.eff_max.toFixed(2)})` : x.same_direction_all_variants ? `같음 (×${x.eff_min.toFixed(2)}~${x.eff_max.toFixed(2)})` : "달라짐"];
    }).filter(Boolean);
    const kept = PB.candidates.filter(c => c.magnitude_kept_all_variants && c.level !== "borough");
    const shaky = PB.candidates.filter(c => !c.magnitude_kept_all_variants && c.level !== "borough");
    const DKO = { "Blocked Crosswalk": "횡단보도 막음", "Blocked Hydrant": "소화전 앞 주차", "Blocked Sidewalk": "보도 막음", "Commercial Overnight Parking": "상업용 차량 밤샘 주차", "Loud Music/Party": "큰 음악·파티", "MOLD": "곰팡이", "No Access": "진입 불가", "PESTS": "해충", "Partial Access": "일부 진입 막힘", "Posted Parking Sign Violation": "주차 표지 위반", "Pothole": "포트홀", "With License Plate": "번호판 있음" };
    const cLabel = c => `${esc(BKO[c.borough])} · ${esc(KO[c.problem] || c.problem)}${c.detail ? " · " + (DKO[c.detail] ? `${DKO[c.detail]} <small>(${esc(c.detail)})</small>` : esc(c.detail)) : ""}`;
    const cVal = c => (c.metric === "median_h" ? `절반 시점 ${c.adj_t_main.toFixed(1)} / ${c.adj_o_main.toFixed(1)}시간 (×${c.eff_main.toFixed(2)}, 기준에 따라 ×${c.eff_min.toFixed(2)}~${c.eff_max.toFixed(2)})`
      : `${c.metric === "nonclose30" ? "30일" : "7일"} 안에 종료 기록 없음 ${(c.adj_t_main * 100).toFixed(1)}% / ${(c.adj_o_main * 100).toFixed(1)}% (100건 중 ${Math.abs(c.eff_main).toFixed(1)}건 ${c.eff_main > 0 ? "많음" : "적음"})`) +
      (c.problem === "Water System" ? ` <span class="tag warn">종료 기록 방식(즉시·중복 종료)에 따라 크기가 크게 변함 — 기록의 뜻부터 확인</span>` : "");
    const keptT = kept.filter(c => c.level === "borough_type"), keptD = kept.filter(c => c.level === "borough_type_detail");
    const c3 = card({ id: "time-c3", cls: "fixed", q: "비슷한 업무끼리 맞추면 자치구 차이가 남나요?",
      what: `<span class="fixtag">위 조건과 관계없는 전체 결과</span> 각 자치구를 나머지 네 곳과 비교합니다. 「맞춘 비교」는 민원 유형·세부 유형·접수 월·담당 기관이 같은 것끼리, 두 쪽이 같은 업무 구성이 되도록 가중한 값입니다 ${help("matched")}.`,
      meta: meta("시간, %", "해당 자치구 / 나머지 네 곳 (자치구마다 비교 상대가 달라 순위로 읽지 않음)", `관찰 마감 가정 ${YR.obs} · 시간 값은 이 분석의 종료 기준(마감 전 종료 시각이 있으면 종료, 같은 초 종료 포함)이라 위 카드의 값과 다름`),
      body: (() => { // 2026-12-01: each borough's median time as a multiple of the other four, before (hollow) and after (filled) matching
          const bItems = ["BRONX", "BROOKLYN", "MANHATTAN", "QUEENS", "STATEN ISLAND"].map(b => { const x = gm[b]; if (!x) return null; const r0 = x.raw_t / x.raw_o;
            return { label: BKO[b], ref: r0, v: x.eff_main, lo: x.eff_min, hi: x.eff_max, color: x.eff_min >= 0.9 && x.eff_max <= 1.11 ? "var(--s1-soft)" : "var(--s1)",
              side: `단순 ×${r0.toFixed(2)} → 맞춤 ×${x.eff_main.toFixed(2)}`, sideShort: `×${r0.toFixed(2)}→×${x.eff_main.toFixed(2)}`,
              tip: `<b>${esc(BKO[b])}</b> (나머지 네 곳 대비 절반 시점)<br>단순: ${x.raw_t.toFixed(1)} / ${x.raw_o.toFixed(1)}시간 = ×${r0.toFixed(2)}<br>맞춤: ${x.adj_t_main.toFixed(1)} / ${x.adj_o_main.toFixed(1)}시간 = ×${x.eff_main.toFixed(2)}<br>기준을 바꾼 범위 ×${x.eff_min.toFixed(2)} ~ ×${x.eff_max.toFixed(2)}` }; }).filter(Boolean);
          return `<h4 class="minih">절반 시점: 나머지 네 곳의 몇 배인가 (×1 = 같음)</h4>` +
            legend([["var(--surface);border:2px solid var(--muted);border-radius:50%;box-sizing:border-box", "단순 비교"], ["var(--s1);border-radius:50%", "맞춘 비교"], ["rgba(42,120,214,0.3)", "기준을 바꾼 범위 (신뢰구간 아님)"], ["var(--s1-soft);border-radius:50%", "맞춘 뒤 차이 작음 (×0.9~1.11 안)"]]) + `<p class="note legendnote">「기준을 바꾼 범위」는 분석 기준(비교 기간, 중복 기록 처리 등. 「자세한 기준 보기」 참고)을 바꿔 다시 계산했을 때 값이 움직인 폭입니다. 통계적 신뢰구간이 아닙니다.</p>` +
            rangePlot(bItems, { log: true, w: wOf("time-body") - 40, fmt: v => v === 1 ? (W < 560 ? "×1" : "×1 같음") : `×${+v.toFixed(2)}`, leftText: "← 나머지보다 빠름", rightText: "나머지보다 오래 걸림 →", leftShort: "← 빠름", rightShort: "느림 →", aria: "자치구별 단순·맞춘 비교의 절반 시점 배수" }); })() +
        details("표로 보기 (정확한 값)", table(["자치구", "절반 시점: 단순 (시간)", "절반 시점: 맞춤", "30일 안 종료 기록 없음: 단순", "맞춤", "비교에 포함된 신고", "기준을 바꿔도 방향"], rowsL1, { num: [1, 2, 3, 4, 5] })) +
        `<h4 class="minih">비슷한 업무끼리 비교해도 차이가 남아 더 조사할 대상 (기준을 바꿔도 크기가 유지된 것만)</h4>` +
        (keptT.length ? `<ul class="cand">${keptT.map(c => `<li><b>${cLabel(c)}</b> — ${cVal(c)}</li>`).join("")}</ul>` : `<p class="note">없음</p>`) +
        (keptD.length ? details(`세부 유형 단위로 본 조사 대상 ${keptD.length}개`, `<ul class="cand">${keptD.map(c => `<li><b>${cLabel(c)}</b> — ${cVal(c)}</li>`).join("")}</ul>`) : "") +
        (shaky.length ? details(`기준에 따라 흔들려 보류한 조합 ${shaky.length}개`, `<ul class="cand">${shaky.map(c => `<li>${cLabel(c)} — ${cVal(c)} · ${esc(c.status)}</li>`).join("")}</ul>`) : ""),
      read: CURTXT(`${T.f}단순 비교에서 4~5시간 나던 자치구 차이가 맞춘 비교에서는 크게 줄거나 방향이 바뀝니다. ${T.m}자치구 차이의 대부분은 「어떤 업무가 많은가」의 차이입니다.`) + ` ${T.w}맞춘 뒤 남은 차이도 지역의 순수한 영향이나 성과가 아닙니다. 세부 업무, 종료 기록 방식, 현장 조건이 섞여 있을 수 있습니다.`,
      more: "기준을 바꿔도: 접수 시기를 분기로, 같은 초에 종료 처리된 기록과 「중복」 문구로 종료 처리된 기록 제외, 기존 탐색 분석의 종료 기준, 같은 날·장소·유형 묶음당 1건만, 작은 칸(10건 미만) 제외. 조사 대상은 이 모든 기준에서 같은 방향이고, 차이가 1.25배(또는 2.5%p) 이상 남은 경우입니다. 자세한 내용: <a href=\"https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=resolution_playbook_report\" target=\"_blank\" rel=\"noopener\">종료 시간 보고서</a>" });
    $("time-body").innerHTML = c1 + c2 + c3 + surgeCard() + rereportCards();
  }

  // ======================= MORE: agency charts =======================
  function donut(sl, o = {}) {
    sl = sl.filter(s => s.n > 0); const tot = sl.reduce((t, s) => t + s.n, 0); if (!tot) return emptyBox(NO_DATA);
    const S = 200, c = S / 2, Rr = c - 3, r = Rr * 0.6; const pt = (a, rad) => `${(c + rad * Math.cos(a)).toFixed(2)} ${(c + rad * Math.sin(a)).toFixed(2)}`;
    let a = -Math.PI / 2, g = "";
    sl.forEach(s => { const f = s.n / tot, a1 = a + f * 2 * Math.PI;
      const d = f > 0.99999 ? `M${c - Rr} ${c}A${Rr} ${Rr} 0 1 1 ${c + Rr} ${c}A${Rr} ${Rr} 0 1 1 ${c - Rr} ${c}ZM${c - r} ${c}A${r} ${r} 0 1 0 ${c + r} ${c}A${r} ${r} 0 1 0 ${c - r} ${c}Z`
        : `M${pt(a, Rr)}A${Rr} ${Rr} 0 ${f > 0.5 ? 1 : 0} 1 ${pt(a1, Rr)}L${pt(a1, r)}A${r} ${r} 0 ${f > 0.5 ? 1 : 0} 0 ${pt(a, r)}Z`;
      g += `<path d="${d}" fill="${s.color}" fill-rule="evenodd" stroke="var(--surface)" stroke-width="2" data-tip="${esc(`<b>${s.label}</b><br>${fmtN(s.n)}건 · ${pctF(s.n, tot)}`)}"/>`; a = a1; });
    g += `<text x="${c}" y="${c - 4}" text-anchor="middle" class="dc1">${esc(o.center || fmtN(tot))}</text><text x="${c}" y="${c + 16}" text-anchor="middle" class="dc2">${esc(o.centerSub || "건 = 100%")}</text>`;
    return `<div class="donut"><svg class="dsvg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">${g}</svg><ol class="dleg"><li class="dhead"><i></i><span class="dl">${esc(o.head || "")}</span><span class="dn">건수</span><span class="dp">비중</span></li>` +
      sl.map(s => `<li><i style="background:${s.color}"></i><span class="dl">${esc(s.label)}</span><span class="dn">${fmtN(s.n)}</span><span class="dp">${pctF(s.n, tot)}</span></li>`).join("") + `</ol></div>`;
  }
  const AS = { a: 0, m: -1, x: 0 };
  const AG_TOT = A.map((_, i) => sum(C.filter(r => r[2] === i)));
  function fillAgCtl() {
    $("ag-a").innerHTML = A.map((_, i) => i).sort((x, y) => AG_TOT[y] - AG_TOT[x]).map(i => opt(i, `${aName(i)} · ${fmtN(AG_TOT[i])}건`)).join("");
    $("ag-m").innerHTML = opt(-1, `${BOTH ? "두 해" : "1년"} 전체 (${YR.label})`) + M.map((m, i) => opt(i, mLabel(i))).join("");
    $("ag-a").value = AS.a; $("ag-m").value = AS.m; $("ag-x").value = AS.x;
  }
  function renderAgencyCharts() {
    const a = AS.a, rows = cRows({ b: -1, a, p: -1, m: AS.m, x: AS.x }), N = sum(rows);
    const agNote = PREV ? { NYPD: "지난해에는 노숙 거처(Encampment) 신고를 경찰청과 노숙인서비스국(DHS)이 1년 내내 나눠 받았습니다. 노숙인서비스국으로 옮겨진 것은 2026-10(올해)입니다.",
      DHS: "지난해에는 노숙 거처(Encampment) 신고를 경찰청과 나눠 받았습니다. 이 기관만 받게 된 것은 2026-10(올해)부터입니다.",
      DEP: "지난해에는 「상수도」·「하수」·「유해 물질」의 옛 이름이 1년 내내 쓰였습니다. 새 이름으로 바뀐 것은 2026-07-28~29(올해)로 보입니다(공식 확인 전)." }[A[a]]
      : { NYPD: "노숙 거처(Encampment) 신고는 2026-10부터 노숙인서비스국(DHS)이 받습니다. 10월에 이 유형이 0건인 것은 업무 이관 때문입니다.",
      DHS: "노숙 거처(Encampment) 신고는 2026-10부터 이 기관만 받습니다(그 전에는 경찰청과 나눠 받음). 10월에 늘어난 것은 업무 이관 때문입니다.",
      DEP: "「상수도」·「하수」·「유해 물질」은 2026-07-28~29에 코드 없는 새 이름(유지보수 등)으로 바뀐 것으로 보입니다(공식 확인 전)." }[A[a]];
    // recording-method notes (review 2026-11-28): DOB midnight closing times (EDA 4-3), and a high share without a
    // closing record at the observation end, computed from the shown year's data (rc 1 = open)
    const openN = sum(rows.filter(r => r[6] === 1)), openPct = N ? openN / N * 100 : 0;
    const recNotes = [];
    if (A[a] === "DOB") recNotes.push("종료 시각이 대부분 정확히 자정(00:00)으로 기록됩니다(올해 「종료」 상태의 91.8%, 지난해 88.5%). 실제 종료 시각인지, 처리일·일괄 입력일인지 확인되지 않아 처리 시간은 시간 단위가 아니라 날짜 단위로만 읽으세요.");
    if (N && openPct >= 99.5) recNotes.push(`이 조건의 신고는 관찰 마감 때 모두 종료 기록이 없습니다(${pct(openN, N)}). 처리 시간을 계산할 수 없습니다.`);
    else if (N && openPct >= 20) recNotes.push(`이 조건의 신고 중 ${pct(openN, N)}가 관찰 마감 때 아직 종료 기록이 없습니다. 종료된 신고만으로 계산한 처리 시간은 실제보다 짧게 나올 수 있습니다.`);
    $("ag-mission").innerHTML = `<b>${esc(aLabel(a))}</b> — ${esc(aMission(a))} <button class="hbtn" data-help="agency:${A[a]}">기관 설명·출처</button>` +
      (agNote ? `<div class="caution" style="margin-top:6px">${esc(agNote)}</div>` : "") +
      recNotes.map(t => `<div class="caution" style="margin-top:6px">기록 방식 · ${esc(t)}</div>`).join("");
    if (!N) { ["ag-prob", "ag-boro", "ag-time"].forEach(id => $(id).innerHTML = emptyBox(NO_DATA)); return; }
    const pCnt = new Map(); rows.forEach(r => pCnt.set(r[3], (pCnt.get(r[3]) || 0) + r[8]));
    const keep = [...pCnt.entries()].sort((x, y) => y[1] - x[1]).slice(0, 7).map(x => x[0]);
    const rest = N - keep.reduce((t, p) => t + pCnt.get(p), 0);
    $("ag-prob").innerHTML = donut(keep.map((p, k) => ({ label: pShort(p), n: pCnt.get(p), color: PAL[k] })).concat(rest > 0 ? [{ label: `기타 ${pCnt.size - keep.length}개 유형`, n: rest, color: GRAY }] : []), { head: "민원 유형" });
    $("ag-boro").innerHTML = hbars(KB.map(b => ({ label: bLabel(b), value: sum(rows.filter(r => r[1] === b)), color: BCOL[B[b]] })).map(it => Object.assign(it, { valueText: `${fmtN(it.value)} (${N ? Math.round(it.value / N * 100) : 0}%)`,
      tip: `<b>${esc(it.label)}</b><br>${fmtN(it.value)}건 · ${pct(it.value, N)}` })), { w: wOf("ag-boro") - 10, labelW: 100, valW: 150, aria: "자치구" });   // shorter value text so it is not cut in the half-width card
    const tItems = [];
    [-1].concat(KB).forEach(b => { const qb = qGet(AS.m, b, a, -1, AS.x); if (!qb) return;
      tItems.push({ label: b < 0 ? "이 기관 전체" : bLabel(b), hl: b < 0, med: qb[6], p90: qb[7], small: qb[5] < SMALL_N, side: `계산 대상 ${fmtN(qb[5])}건`, sideShort: fmtN(qb[5]),
        tip: `<b>${b < 0 ? "이 기관 전체" : esc(bLabel(b))}</b><br>절반 ${fmtHtxt(qb[6])} · 90% ${fmtHtxt(qb[7])}<br>계산 대상 ${fmtN(qb[5])}건` }); });
    $("ag-time").innerHTML = tItems.length ? dotLog(tItems, { w: wOf("ag-time") - 10, aria: "자치구별" }) : emptyBox(NO_DATA);
  }
  ["a", "m", "x"].forEach(k => $("ag-" + k).addEventListener("change", e => { AS[k] = +e.target.value; renderAgencyCharts(); }));

  // ======================= HELP drawer =======================
  const GLOSS = [
    ["base", "기본 분석 대상 신고", "BASE", `${YR.short} 자료 전체 ${fmtN(D.ref.eda_overview.rows_all)}건에서 요청 번호만 다르고 나머지 값이 모두 같은 ${fmtN(D.ref.eda_overview.system_duplicates_excluded)}건(중복 의심)을 뺀 ${fmtN(D.ref.eda_overview.rows_base)}건. 모든 화면의 출발점.`],
    ["median", "절반이 이 시간 안에 종료 기록", "중앙값 (median)", "종료 기록이 있는 신고(계산 대상)를 걸린 시간 순으로 줄 세웠을 때 가운데 값. 계산 대상의 절반은 이보다 빨리, 절반은 늦게 종료 기록이 남았다는 뜻. 아직 종료 기록이 없는 신고는 포함되지 않음."],
    ["p90", "90%가 이 시간 안에 종료 기록", "90백분위수 (quantile_cont 0.9)", "계산 대상의 90%가 이 시간 안에 종료 기록이 남았고, 나머지 10%는 더 오래 걸렸다는 뜻. 전체 신고의 90%가 해결됐다는 뜻이 아님."],
    ["nonclose", "정한 기간 안에 종료 기록이 없는 비율", "N일 안 미종료 비율", "접수 후 N일 안에 종료 기록이 없는 신고 ÷ N일 이상 지켜볼 수 있었던 신고. 늦게 종료 처리됐거나 아직 종료 기록이 없는 신고가 분자. 「100건 중 몇 건」으로 읽으면 쉬움. 두 비율의 차이는 %p(퍼센트포인트)."],
    ["closed", "종료 기록", "Closed / closed_date", "기관이 신고를 종료 처리한 기록. 실제로 문제가 해결되거나 수리가 끝났다는 증거가 아님(출입 실패, 위반 없음, 중복으로 종료 처리된 경우 포함)."],
    ["lq", "전체보다 이 유형의 비중이 얼마나 높은가", "상대 비중 (location quotient)", "지역 안에서 그 유형의 비중 ÷ 비교 기준 전체에서 그 유형의 비중. 1이면 같고, 2면 2배. 실제 문제 발생률이나 위험도가 2배라는 뜻이 아님."],
    ["share", "지역 안 비중 vs 유형의 지역 분포", "구성비 / 분포", "「그 지역 신고 중 이 유형이 몇 %」(분모 = 그 지역 모든 신고)와 「이 유형 신고 중 이 지역이 몇 %」(분모 = 그 유형 모든 신고)는 다른 질문."],
    ["group", "같은 날·장소·유형으로 묶은 신고", "동일 조건 신고 그룹 (incident_group_id)", "같은 접수일·자치구·주소 비교 키·유형·세부 유형의 신고를 하나로 묶은 것. 실제 사건 수가 아님. 문제가 여러 날 이어지면 날마다 다른 묶음."],
    ["matched", "비슷한 업무 구성이 되도록 맞춘 비교", "보정·가중 비교 (공통 비중 가중)", "민원 유형·세부 유형·접수 월·담당 기관이 같은 칸에서, 두 집단의 칸 비중을 평균 낸 공통 비중으로 가중해 중앙값·비율을 계산. 양쪽에 3건 이상 있는 칸만 사용."],
    ["sens", "기준을 바꿔도 결과가 같은가", "민감도 분석", "분기 단위, 즉시·중복 종료 제외, 다른 종료 기준, 묶음당 1건, 작은 칸 제외로 바꿔 다시 계산해 방향과 크기가 유지되는지 확인."],
    ["nycha", "공공임대주택 (NYCHA)", "NYCHA Residential Addresses (NYC Open Data)", "뉴욕시 주택공사(NYCHA)가 운영하는 공공임대주택. 주거 세대의 약 4.3%. NYCHA 세입자의 수리·난방 요청은 NYCHA 자체 창구로 처리되는 것으로 보여, 이 311 데이터에는 NYCHA 건물의 주택 관리 신고가 거의 없음. 소음·주차 같은 경찰청 신고는 들어옴."],
    ["poi", "주변 장소 (지도 자료)", "OpenStreetMap POI (Overpass API)", "자원봉사자가 만드는 공개 지도 OpenStreetMap에서 받은 학교·술집·클럽·카지노·묘지·공원·쇼핑몰·종교시설·병원·공연장·역·주차장·자동차 정비소·주류 판매점 위치(2026-07 기준). 빠지거나 위치가 다른 장소가 있을 수 있음. 가까이 있다고 신고의 원인이라는 뜻이 아님."],
    ["building", "건물 규모와 위반 기록", "PLUTO unitsres · HPD Housing Maintenance Code Violations", "PLUTO는 뉴욕시 도시계획국의 필지별 건물 정보(주거 세대 수·준공 연도 등, 현재 시점 값). HPD 위반 기록은 주택보존개발국 점검에서 발부된 위반으로, 여기서는 난방(§27-2029)·온수(§27-2031) 조항만 씀. 점검은 대부분 신고로 시작되므로 신고와 위반은 서로 독립적이지 않음."],
    ["weather", "날씨 사건과 신고", "NOAA GHCN-Daily, Central Park (USW00094728)", "미국 기상청(NOAA NCEI)의 센트럴파크 관측소 일별 기온·강수·적설·풍속. 관측소 1곳으로 뉴욕시 전체를 대신하므로 자치구마다 실제 날씨와 다를 수 있음. 신고와 날씨가 같은 날 함께 움직였다는 관찰이며 원인이 아님."],
    ["rereport", "종료 후 재접수율", "re-report rate after closure", `종료된 신고 뒤 N일 안에 같은 번지 주소·같은 유형으로 새 신고가 들어온 비율. 분모는 종료 후 N일을 끝까지 지켜볼 수 있었던 종료 건(신규 접수 자료 끝 ${YR.last_day}). 같은 건물의 다른 세대·새 문제·같은 사람의 재신고를 구분할 수 없어 「해결 실패율」이 아님.`],
    ["survival", "아직 종료 기록이 없는 신고까지 넣은 시간 계산", "생존 분석 (Kaplan-Meier)", "관찰 마감까지 종료 기록이 없는 신고를 버리지 않고 「그 시점까지는 끝나지 않았다」로 반영해 절반·90% 시점을 계산하는 방법. 종료된 건만으로 계산하면 오래 걸리는 신고가 빠져 시간이 짧게 나옴."],
    ["corr", "두 지표가 함께 움직이는 정도", "상관관계 (스피어만 ρ)", "-1~1. 크다고 한쪽이 다른 쪽의 원인이라는 뜻이 아님."],
    ["cluster", "비슷한 특징끼리 묶어 보기", "군집 (K-Means)", "지표가 비슷한 지역·유형끼리 묶은 결과. 묶음의 구조가 약하면(실루엣 0.3 미만) 대략적인 구분으로만 읽음. 군집 번호는 이름표일 뿐 의미가 없음."],
    ["focus", "집중 주소", "focus address", `브롱크스 브롱크스 집중 주소(${YR.short} 신고 ${fmtN(sum(C.filter(x => x[4] === 1)))}건, 대부분 주거 소음. 두 해 모두 신고가 가장 많은 주소). 「제외」를 고르면 이 주소의 모든 신고를 뺌.`],
    ["reclass", "유형 이름 변경 (2026-07-28~29)", "Water System → Water Maintenance, Sewer → Sewer Maintenance, Hazardous Materials → Hazardous Material", "환경보호국의 「상수도」·「하수」·「유해 물질」 유형이 2026-07-28~29에 끝나고 같은 내용이 코드 없는 새 이름으로 이어짐. 공식 확인 전이라 원래 유형을 그대로 쓰고, 2번 화면의 월별 구성 표(체크 상자)와 「더 자세히」의 관계·묶기 분석에서만 합쳐서 계산함. 1년 합계로 유형을 비교할 때 두 이름이 나뉘어 있다는 점에 주의."],
    ["agencymove", "담당 기관 변경 (노숙 거처, 2026-10)", "Encampment: NYPD → DHS", "노숙 거처(Encampment) 신고는 2026-09-22까지 경찰청(NYPD)과 노숙인서비스국(DHS)이 나눠 받았고, 2026-10부터는 노숙인서비스국만 받음. 기관별 신고 수·구성의 변화는 업무 이관 때문이며 실적 변화가 아님."],
    ["cd", "세부 지역", "커뮤니티 보드 (Community Board)", "뉴욕시 59개 행정 구역. 311 자료의 커뮤니티 보드 값 그대로 사용. 공원·공항 같은 공동 관리 구역과 값이 없는 신고는 세부 지역 화면에서 빠짐."],
  ];
  function renderHelp(tabKey, focusKey) {
    document.querySelectorAll("#help-tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.ht === tabKey)));
    let h = "";
    if (tabKey === "gloss") h = `<p class="note">쉬운 이름 옆에 정확한 정의와 전문 용어를 함께 적었습니다.</p>` + GLOSS.map(([k, easy, tech, def]) => `<div class="gl${k === focusKey ? " hl" : ""}" id="gl-${k}"><h4>${easy}</h4><div class="tech">${tech}</div><p>${def}</p></div>`).join("");
    else if (tabKey === "agency") {
      const totals = {}; C.forEach(r => { totals[r[2]] = (totals[r[2]] || 0) + r[8]; });
      h = `<p class="note">한국어 이름은 이해를 돕기 위한 번역입니다. 「업무」는 공식 자료 요약, 「많이 보인 민원」은 이 데이터에서 센 값입니다.</p>` + A.map((code, i) => { const x = AG[code];
        return `<div class="acard${code === focusKey ? " hl" : ""}" id="agc-${esc(code)}"><h3>${esc(x.name_ko)}(${esc(code)})</h3><div class="en">${esc(x.name_en)}</div>
          <div class="lbl">업무 (공식 자료 요약)</div><div>${esc(x.mission_ko)}</div>
          <div class="lbl">이 데이터에서 많이 보인 민원 (전체 ${fmtN(totals[i])}건)</div><ul>${x.top_problems.map(([p, n, s]) => `<li>${esc(KO[p] || p)} — ${fmtN(n)}건 (${s}%)</li>`).join("")}</ul>
          ${x.status !== "verified" || x.note ? `<div class="unv">${x.status !== "verified" ? "<b>일부 미확인</b> · " : ""}${esc(x.note || "")}</div>` : ""}
          <div class="lbl">출처</div><div class="src">${x.sources.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)}</a>`).join(" · ")}</div></div>`; }).join("");
    } else {
      const o = D.ref.eda_overview, r = D.ref.eda_resolution, pb = X.playbook ? X.playbook.counts : null;
      h = table(["항목", "기준", "숫자"], [
        ["기본 분석 대상 신고", "중복 의심(요청 번호만 다르고 나머지가 같은 행) 제외", `${fmtN(o.rows_base)}건`],
        ["기간", `접수 ${o.created_min} ~ ${o.created_max}. 하루 전체가 포함된 날 ${o.full_days}일. 월별·요일별 하루 평균은 이 날들만 사용`, "-"],
        ["처리 시간 (절반·90%)", (PREV ? "지난해: 2025-11-11 전에 종료 처리된 기록만 종료로 봄(올해와 같은 관찰 길이). " : BOTH ? "두 해 합쳐 보기: 지난해 신고는 2025-11-11 전에 종료 처리된 기록만 종료로 봄. 두 해 신고를 합쳐 정확히 다시 계산. " : "") + "상태 「종료」, 종료까지 시간 > 0, 상태·종료일 불일치 아님 (기존 탐색 분석 기준). 조건마다 원자료에서 정확히 계산. 아직 종료 기록이 없는 신고는 빠지므로 오래 걸리는 업무는 실제보다 짧게 나옴(특히 90% 시점, 예: 올해 도로 상태 270 → 625시간). 생존 분석 값은 4번 화면 「아직 종료 기록이 없는 신고까지 넣으면」 카드", `${fmtN(r.resolved_rows)}건`],
        ["7일·30일 종료 기록 없음", `관찰 마감 가정 ${YR.obs} 00:00 전 종료 시각 유무로 판단(상태 값 무관), 종료 시각이 접수보다 빠른 기록 제외, 그 기간을 지켜볼 수 있었던 접수만 분모`, pb ? `7일 ${fmtN(pb.elig7)}건 / 30일 ${fmtN(pb.elig30)}건` : "-"],
        ["두 종료 기준의 차이", "탐색 분석 기준은 「상태가 「종료」이고 시간이 양수인 정상 종료 기록」을 측정, 새 기준은 「마감 전에 종료 시각이 기록됐는가」를 측정. 어느 한쪽이 정답이 아님. 같은 지표로 섞어 쓰지 않음", pb ? `상태는 「종료」가 아닌데 종료 시각이 있는 신고 ${fmtN(pb.status_not_closed_but_close_time)}건` : "-"],
        ["주소", "자치구 + address_key(공백·대소문자만 통일). 약어는 합치지 않음. 주소 없는 신고는 한 장소로 보지 않음", "-"],
        ["세부 지역", "표준 커뮤니티 보드 59곳(코드 01~18)", `${fmtN(CBC.reduce((t, x) => t + x[6], 0))}건`],
        ["집중 주소", "BRONX + 브롱크스 집중 주소", `${fmtN(sum(C.filter(x => x[4] === 1)))}건`],
        ["유형 이름 변경", "환경보호국 「상수도」·「하수」·「유해 물질」이 2026-07-28~29에 끝나고 코드 없는 새 이름으로 이어짐(공식 확인 전). 원래 유형을 그대로 쓰고, 2번 화면 월별 구성 표(체크 상자)와 「더 자세히」의 관계·묶기 분석에서만 합쳐 계산", "-"],
        ["난방 기록 방식 변화", "2026-01-24 접수분부터 HPD가 난방 신고 일부(월 3~10%)를 「조건이 아직 남아 있음」으로 종료하지 않고 남겨 둠(지난해 2024-11·2025-03~05에도 있었고 2025-06 ~ 2026-01 중순에만 거의 없었음). 난방의 7일·30일 종료 기록 없음 비율은 이 날 전후를 비교하지 않음", "-"],
      ]) + `<h4>날짜 기준 한눈에 보기${PREV ? " (지난해 화면)" : ""}</h4>` + table(["날짜", "뜻", "쓰는 곳"], BOTH ? [
        [`${D.ref.eda_overview.created_min.slice(0, 16)} ~ ${D.ref.eda_overview.created_max.slice(0, 16)}`, "접수 기간 (두 해 자료). 2025-11-01 00:00 ~ 21:09는 두 파일 모두에 없음", "모든 화면"],
        ["2024-11-02 ~ 2025-10-30, 2025-11-02 ~ 2026-10-30", "하루 평균에 쓰는 날 (726일, 각 해 기준)", "월·요일·시간대 하루 평균, 급증 목록"],
        ["2025-11-11 / 2026-11-11", "각 해의 관찰 마감. 지난해 신고는 2025-11-11 뒤에 종료 처리된 기록을 쓰지 않음", "처리 시간, 7일·30일 종료 기록 없음"],
        ["(연도별)", "날씨·급증과 지연·재접수·건물·장소·반복 주소·맞춘 비교는 두 해를 섞지 않고 나란히 보여 줌", "분석 카드"],
        ["(올해 자료만)", "행사 카드", "2번 화면 행사 카드"],
      ] : PREV ? [
        [`${D.ref.eda_overview.created_min.slice(0, 16)} ~ ${D.ref.eda_overview.created_max.slice(0, 16)}`, "접수 기간 (지난해 자료 범위, 첫날·마지막 날도 하루 전체)", "모든 화면"],
        ["2024-11-02 ~ 2025-10-30", "하루 평균에 쓰는 날 (363일, 올해와 같은 기준으로 맞춤)", "월·요일·시간대 하루 평균, 날씨 비교"],
        ["2025-10-31", "마지막 신규 접수 = 재접수를 지켜볼 수 있는 끝 (올해 파일은 쓰지 않음)", "종료 후 재접수율"],
        ["2025-11-11 00:00", "관찰 마감: 올해와 같은 길이로 지켜보도록 정함. 자료는 2026-11-25에 받아 그 뒤에 종료 처리된 기록도 있지만 쓰지 않음", "처리 시간, 7일·30일 종료 기록 없음, 맞춘 비교, 생존 분석, 급증·지연"],
        ["2025-11-12", "반복 주소 계산의 기준일 (올해 2026-11-12에 맞춤)", "반복 주소"],
        ["2025-11-10 (점검일 끝)", "HPD 난방·온수 위반 기록을 받은 범위 (2024-11-01부터, 2026-11-26 받음)", "3번 화면 건물 카드"],
        ["NOAA 2024-11-01 ~ 2025-10-31", "센트럴파크 일별 날씨 (2026-11-26 받음)", "2번 화면 날씨 카드"],
        ["(올해 자료만)", "행사 카드, 유형 이름 변경·기관 이관(올해 생긴 일)", "2번 화면 행사 카드"],
      ] : [
        ["2025-11-01 21:09 ~ 2026-10-31 21:09", "접수 기간 (자료 범위)", "모든 화면"],
        ["2025-11-02 ~ 2026-10-30", "하루 전체가 포함된 날 (363일)", "월·요일·시간대 하루 평균, 날씨 비교"],
        ["2026-10-31 21:09", "마지막 신규 접수 = 재접수를 지켜볼 수 있는 끝", "종료 후 재접수율"],
        ["2026-11-11 00:00 (가정)", "관찰 마감: 이 전에 종료 시각이 있으면 종료로 봄. 기록된 종료 시각이 2026-11-11 03:25에서 끝나서 정함", "7일·30일 종료 기록 없음, 맞춘 비교, 생존 분석, 급증·지연"],
        ["2026-11-12", "원본 파일 날짜. 반복 주소 보고서는 이 날을 기준으로 씀(처리 시간 보고서에서 11-11과 비교하니 차이 0.01%p 이내)", "반복 주소 보고서"],
        ["2026-11-10 (점검일 끝)", "HPD 난방·온수 위반 기록을 받은 범위 (2025-11-01부터)", "3번 화면 건물 카드"],
      ]) + `<h4>지원하지 않는 것</h4><ul><li>여러 달을 묶은 기간 선택(백분위수를 정확히 합칠 수 없음)</li><li>주소 순위에서 유형+기간 동시 선택, 세부 지역 단위 주소 순위·처리 시간·요일/시간대</li><li>실시간 자료, 소득 같은 인구조사 밖의 자료(지도와 인구 1,000명당 신고·2020년 임차 가구 비율은 1번 화면 지도 카드, 자세한 인구 대비 분석은 <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=population_report" target="_blank" rel="noopener">인구 대비 보고서</a>)</li></ul>
        <p class="note">보고서: <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=eda_report" target="_blank" rel="noopener">탐색 분석</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=composition_report" target="_blank" rel="noopener">지역별 구성</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=repeat_address_report" target="_blank" rel="noopener">반복 주소</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=resolution_playbook_report" target="_blank" rel="noopener">종료 시간 비교</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=monthly_composition_report" target="_blank" rel="noopener">월별 구성</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=reclass_check_report" target="_blank" rel="noopener">유형 이름 변경</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=rereport_report" target="_blank" rel="noopener">재접수·생존 분석</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=weather_report" target="_blank" rel="noopener">날씨</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=surge_delay_report" target="_blank" rel="noopener">급증과 지연</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=heat_record_change_report" target="_blank" rel="noopener">난방 기록 변화</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=building_report" target="_blank" rel="noopener">건물 규모</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=population_report" target="_blank" rel="noopener">인구 대비</a> · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=spike_events_review" target="_blank" rel="noopener">급증일 단서·두 해 보기</a></p>`;
    }
    $("help-body").innerHTML = h; fixLinks($("help-body"));
    if (focusKey) { const el = $("gl-" + focusKey) || $("agc-" + focusKey); if (el) el.scrollIntoView({ block: "start" }); } else $("help-body").scrollTop = 0;
  }
  function openHelp(tabKey, focusKey) { $("help").hidden = false; $("help-shade").hidden = false; renderHelp(tabKey, focusKey); }
  function closeHelp() { $("help").hidden = true; $("help-shade").hidden = true; }

  // ======================= frame =======================
  // 2026-12-01: long explore screens show their first two cards in full; the rest fold to their headline (question + answer)
  // and open on click. Cards a viewer opened stay open while conditions change.
  const OPEN_CARDS = new Set(), FOLD_KEEP = 2;
  const cardKey = c => c.id || (c.querySelector(".cq") || c).textContent.slice(0, 60);
  function foldCards(view) {
    if (!view) return;
    view.querySelectorAll(".foldbar").forEach(x => x.remove());
    const cards = [...view.querySelectorAll("figure.card")].filter(c => !c.closest("details") && c.offsetParent !== null);
    let folded = 0, firstFolded = null;
    cards.forEach((c, i) => {
      const fig = c.querySelector(":scope > figcaption"); if (!fig) return;
      if (i < FOLD_KEEP) { c.classList.remove("fold", "folded"); const old = fig.querySelector(".cardtoggle"); if (old) old.remove(); return; }
      if (!fig.querySelector(".cardtoggle")) fig.insertAdjacentHTML("beforeend", '<button type="button" class="cardtoggle"></button>');
      c.classList.add("fold");
      const shut = i >= FOLD_KEEP && !OPEN_CARDS.has(cardKey(c));
      c.classList.toggle("folded", shut); if (shut) { folded++; firstFolded = firstFolded || c; }
      const b = fig.querySelector(".cardtoggle"); b.textContent = shut ? "펼치기" : "접기"; b.setAttribute("aria-expanded", String(!shut));
    });
    if (folded && firstFolded) firstFolded.insertAdjacentHTML("beforebegin", `<div class="foldbar"><span>아래 카드 ${folded}개는 제목(질문과 답)만 보입니다. 누르면 펼쳐집니다.</span><button type="button" class="ghost" data-unfold="1">모두 펼치기</button></div>`);
  }
  document.addEventListener("click", e => {
    const all = e.target.closest("[data-unfold]");
    if (all) { const v = $("v-" + st.v); v.querySelectorAll("figure.card.fold").forEach(c => OPEN_CARDS.add(cardKey(c))); foldCards(v); return; }
    const fig = e.target.closest("figure.card.fold > figcaption"); if (!fig) return;
    if (e.target.closest("button, a, select, input") && !e.target.closest(".cardtoggle")) return;
    const c = fig.parentElement, k = cardKey(c);
    if (c.classList.contains("folded")) OPEN_CARDS.add(k); else OPEN_CARDS.delete(k);
    foldCards($("v-" + st.v));
  });
  function render() {
    $("fstate").innerHTML = stateText(); fillFilters(); updFilterUi(); if (window.__fOnScroll) window.__fOnScroll();
    const fn = { story: renderStory, proposal: renderHome, about: renderHome, where: renderWhere, when: renderWhen, places: renderPlaces, time: renderTime, more: () => { if ($("more-rel").hidden === false && window.RELATIONS) window.RELATIONS.render(); else renderAgencyCharts(); } }[st.v];
    fn && fn();
    if (["where", "when", "places", "time"].includes(st.v)) foldCards($("v-" + st.v));
    const h = toHash();
    try { if (location.hash !== h) history.replaceState(null, "", h); } catch (e) { /* srcdoc iframe */ }
    if (EMBED) { try { window.parent.history.replaceState(null, "", shareUrl()); } catch (e) { } }
    fixLinks();
  }
  function show(v, keepScroll) {
    st.v = VIEWS.includes(v) ? v : "story";
    if (EXPLORE.includes(st.v)) lastExplore = st.v;
    VIEWS.forEach(id => { $("v-" + id).hidden = id !== st.v; });
    document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.group === "explore" ? EXPLORE.includes(st.v) : b.dataset.tab === st.v)));
    $("explore-nav").hidden = !EXPLORE.includes(st.v);
    document.querySelectorAll("#explore-nav button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === st.v)));
    $("filters").hidden = !FILTERED.includes(st.v);
    render(); if (!keepScroll) window.scrollTo(0, 0);
  }
  // filter events
  $("f-b").addEventListener("change", e => { st.b = +e.target.value; st.cd = -1; render(); });
  $("f-cd").addEventListener("change", e => { st.cd = +e.target.value; render(); });
  $("f-a").addEventListener("change", e => { st.a = +e.target.value; render(); });
  ["p", "m", "x"].forEach(k => $("f-" + k).addEventListener("change", e => { st[k] = +e.target.value; render(); }));
  $("f-reset").addEventListener("click", () => { Object.assign(st, { b: -1, cd: -1, a: -1, p: -1, m: -1, x: 0 }); render(); });
  $("f-copy").addEventListener("click", () => {
    const url = shareUrl();
    const done = () => { $("f-copy").textContent = "링크 복사됨"; setTimeout(() => { $("f-copy").textContent = "이 화면 링크 복사"; }, 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => prompt("링크", url)); else prompt("링크", url);
  });
  // first screen: "자세히" buttons open the folded proposal; charts are redrawn at the real width once visible
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-open]"); if (!b) return;
    const d = $(b.dataset.open); if (!d) return;
    d.open = true; d.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  ["fold-prop1", "fold-prop2", "fold-equity", "fold-hydrant"].forEach(id => { const d = $(id); if (d) d.addEventListener("toggle", () => {
    if (!d.open) return;
    if (id === "fold-prop1" && $("home-proposal")) $("home-proposal").innerHTML = proposalCard();
    if (id === "fold-prop2" && $("home-proposal2")) $("home-proposal2").innerHTML = proposal2Card();
    if (id === "fold-equity" && $("home-equity")) $("home-equity").innerHTML = equityCard();
    if (id === "fold-hydrant" && $("home-hydrant")) $("home-hydrant").innerHTML = hydrantCard();
  }); });
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-tab],[data-goto],[data-setp],[data-setb],[data-setcd],[data-help],[data-ht],[data-more],#help-close,#help-shade");
    if (!t) return;
    if (t.id === "help-close" || t.id === "help-shade") { closeHelp(); return; }
    if (t.dataset.help) { const [k, f] = t.dataset.help.includes(":") ? t.dataset.help.split(":") : ["gloss", t.dataset.help]; openHelp(k === "agency" ? "agency" : k === "criteria" ? "criteria" : "gloss", f); return; }
    if (t.dataset.ht) { renderHelp(t.dataset.ht); return; }
    if (t.dataset.more) { $("more-rel").hidden = t.dataset.more !== "rel"; $("more-ag").hidden = t.dataset.more !== "ag";
      document.querySelectorAll("#more-nav button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.more === t.dataset.more))); render(); return; }
    if (t.dataset.setp != null) { st.p = +t.dataset.setp; render(); return; }
    if (t.dataset.setb != null) { st.b = +t.dataset.setb; st.cd = -1; render(); return; }
    if (t.dataset.setcd != null) { st.cd = +t.dataset.setcd; st.b = CBB[st.cd]; render(); return; }
    if (t.dataset.goto) { if (t.dataset.preset) { Object.assign(st, { b: -1, cd: -1, a: -1, p: -1, m: -1, x: 0 }, JSON.parse(t.dataset.preset)); } show(t.dataset.goto); return; }
    if (t.dataset.group === "explore") { show(lastExplore); return; }
    if (t.dataset.tab) show(t.dataset.tab);
  });
  // story screen: jump to a screen and open a folded section there ("view|foldId")
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-jump]"); if (!b) return;
    const [v, fold] = b.dataset.jump.split("|"); show(v);
    const d = fold && $(fold); if (d) { d.open = true; setTimeout(() => d.scrollIntoView({ behavior: "smooth", block: "start" }), 60); }
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeHelp(); });
  document.addEventListener("change", e => { if (e.target && e.target.id === "rpt-t") { RPT_T = e.target.value; render(); } });
  document.addEventListener("change", e => { if (e.target && e.target.id === "pl-c") { PL_C = e.target.value; render(); } });
  document.addEventListener("click", e => { const tr = e.target.closest && e.target.closest("tr[data-plc]"); if (tr) { PL_C = tr.dataset.plc; render(); } });
  document.addEventListener("change", e => { if (e.target && e.target.id === "wx-g") { WX_G = e.target.value; render(); } });
  document.addEventListener("change", e => { if (e.target && e.target.id === "prop-n") { PROP_N = +e.target.value; render(); } });
  document.addEventListener("change", e => { if (e.target && e.target.id === "map-m") { MAP_M = e.target.value; render(); } });
  document.addEventListener("change", e => { if (e.target && e.target.id === "ws-merge") { MERGE_WS = e.target.checked; render(); } });
  window.addEventListener("hashchange", () => { const v0 = st.v; fromHash(); if (st.v !== v0) show(st.v); else render(); });
  let rt; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(render, 200); });
  // year selector (header) and the header line for the shown year
  // footer: the local text mentions this computer's folders; the public site gets its own line
  if (EMBED && $("foot")) $("foot").innerHTML = `자료: NYC Open Data 311 Service Requests 집계본 (원자료는 포함하지 않음) · 외부 자료 출처는 도움말 「분석 기준」과 각 보고서 · <a href="https://nyc311-g5xsapp3wwxju7kf5bv429x.streamlit.app/reports?r=eda_report" target="_blank" rel="noopener">분석 보고서</a>`;
  (function yearUi() {
    const lede = document.querySelector(".lede");
    if (lede) lede.innerHTML = `${esc(YR.label)}${PREV ? " (지난해)" : BOTH ? " (두 해 합쳐 보기)" : ""} · 기본 분석 대상 신고 ${fmtN(D.ref.eda_overview.rows_base)}건 · 실제 사건이 아닌 <b>접수된 신고 기록</b>입니다`;
    const bar = document.querySelector(".helpbar");
    if (bar && (YR.hasPrev || YR.hasBoth) && !$("f-y")) {
      const lab = document.createElement("label"); lab.className = "yearsel";
      lab.innerHTML = `<span>기준 연도</span><select id="f-y" aria-label="기준 연도"><option value="cur">올해 2025-11 ~ 2026-10</option><option value="prev">지난해 2024-11 ~ 2025-10 (검증용)</option>${YR.hasBoth ? '<option value="both">두 해 합쳐 보기 2024-11 ~ 2026-10 (참고용)</option>' : ""}</select><small class="yearhint" title="모든 화면을 고른 기간의 자료로 다시 그립니다">바꾸면 화면을 다시 불러옵니다(몇 초)</small>`;
      bar.insertBefore(lab, bar.firstChild);
      $("f-y").value = YR.key;
      $("f-y").addEventListener("change", e => {
        if (e.target.value === YR.key) return;
        const l = document.querySelector(".lede"); if (l) l.textContent = "선택한 기간의 자료를 불러오는 중…";
        e.target.disabled = true;
        setTimeout(() => switchYear(e.target.value), 30);   // let the message paint before the reload
      });
    }
    if (BOTH) {
      document.body.classList.add("year-prev");
      const note = document.createElement("div"); note.className = "yearnote wrap";
      note.innerHTML = `<b>두 해 합쳐 보기</b> · 2024-11 ~ 2026-10의 24개월입니다. 건수·구성·월별·일별·주소 순위·처리 시간은 두 해 신고를 합쳐 다시 계산했고, 각 해는 자기 기준(하루 전체가 있는 날 11-02 ~ 10-30, 관찰 마감 11-11)을 그대로 씁니다. 날씨·급증과 지연·재접수·건물·장소·반복 주소 같은 분석 카드는 두 해를 섞지 않고 <b>연도별 값을 나란히</b> 보여 줍니다. 올해 결과로 쓴 해석 문장은 숨겼습니다.`;
      const hdr = document.querySelector("header.top"); if (hdr) hdr.appendChild(note);
    }
    if (PREV) {
      document.body.classList.add("year-prev");
      const note = document.createElement("div"); note.className = "yearnote wrap";
      note.innerHTML = `<b>지난해 화면</b> · 2024-11 ~ 2025-10 자료를 올해와 같은 방식(같은 전처리 규칙, 하루 전체가 있는 날 11-02 ~ 10-30, 관찰 마감 11-11)으로 계산했습니다. 숫자는 지난해 값이고, 올해 결과로 쓴 해석 문장은 숨겼습니다. 「지난해 자료로 검증」 카드(두 해 비교)와 2번 화면의 행사 카드(올해 자료만)는 연도 선택과 관계없이 같습니다.`;
      const hdr = document.querySelector("header.top"); if (hdr) hdr.appendChild(note);
    }
  })();
  fromHash(); fillAgCtl();
  show(st.v);
  window.__dash = { st, render, show, cRows, cbRows, gRows, qGet, delaySum, sum, D, X, openHelp };
})();
