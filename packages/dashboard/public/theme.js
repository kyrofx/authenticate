// Applies the KyroNET theme before first paint. Loaded as a plain same-origin
// script from index.html because the panel's CSP does not allow inline script.
// The cookie is set by the server (POST /api/auth/theme); no cookie means dark.
(function () {
  var match = document.cookie.match(/(?:^|;\s*)kn_theme=(dark|light)(?:;|$)/);
  document.documentElement.setAttribute('data-theme', match ? match[1] : 'dark');
})();
