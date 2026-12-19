// Applies the saved Cyber Vault palette before first paint, so a refresh
// does not flash Blue Charcoal before switching to the saved palette.
// External file (not inline) because the site CSP is script-src 'self'.
(function () {
  try {
    var backgrounds = { blue: '#001619', forest: '#012F25', liberty: '#0C1433', crimson: '#0D0E12' };
    var saved = localStorage.getItem('cv-palette');
    if (saved && backgrounds[saved]) {
      document.documentElement.dataset.palette = saved;
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', backgrounds[saved]);
    }
  } catch (e) {
    /* storage unavailable; default Blue Charcoal applies */
  }
})();
