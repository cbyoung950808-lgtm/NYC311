/* Loads only the other-year data the chosen view needs (2026-12-01).
   Before this, every visit downloaded this year, last year and the two-year files (about 33 MB). Switching the year
   reloads the page, so the choice is known before any screen starts:
   - this year : + last year's DASHBOARD_DATA only (the monthly chart and "what grew" card compare with it)
   - last year : + every last-year file
   - two years : + every last-year file (the two-year counts are rebuilt from both years) and the two-year files
   The Streamlit wrapper (deploy/streamlit_app/streamlit_app.py) reads YEAR_FILES below and inlines the same list itself. */
window.YEAR_FILES = {"cur": ["data/prev/dashboard_data.js?v=y1"], "prev": ["data/prev/dashboard_data.js?v=y1", "data/prev/explore_data.js?v=y1", "data/prev/relations_data.js?v=y1", "data/prev/rereport_data.js?v=y1", "data/prev/weather_data.js?v=y2", "data/prev/surge_data.js?v=y3", "data/prev/building_data.js?v=y1", "data/prev/poi_data.js?v=y1", "data/prev/place_data.js?v=y1", "data/prev/repeat_profile_data.js?v=y4", "data/prev/nycha_data.js?v=y4", "data/prev/spike_data.js?v=y2"], "both": ["data/prev/dashboard_data.js?v=y1", "data/prev/explore_data.js?v=y1", "data/prev/relations_data.js?v=y1", "data/prev/rereport_data.js?v=y1", "data/prev/weather_data.js?v=y2", "data/prev/surge_data.js?v=y3", "data/prev/building_data.js?v=y1", "data/prev/poi_data.js?v=y1", "data/prev/place_data.js?v=y1", "data/prev/repeat_profile_data.js?v=y4", "data/prev/nycha_data.js?v=y4", "data/prev/spike_data.js?v=y2", "data/both/dashboard_data.js?v=y2", "data/both/explore_data.js?v=y2", "data/both/relations_data.js?v=y2", "data/both/spike_data.js?v=y2"]};
window.YEAR_AVAILABLE = { prev: true, both: true };   // the selector offers these even when their files are not loaded yet
(function () {
  if (window.STREAMLIT_EMBED) return;   // inlined by the wrapper
  let raw = "";
  try { raw = decodeURIComponent(location.hash.slice(1)); } catch (e) { raw = location.hash.slice(1); }
  const y = new URLSearchParams((raw.split("?")[1]) || "").get("y");
  const key = y === "2024" ? "prev" : y === "both" ? "both" : "cur";
  window.YEAR_FILES[key].forEach(src => document.write('<script src="' + src + '"><\/script>'));
})();
