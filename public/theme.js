/*
  The theme, before the first paint. Loaded by a blocking <script> in index.html.

  React mounts after the browser has already decided what colour the page is, so a
  theme applied at mount shows the wrong one first, on every load.

  This duplicates a few lines of `src/lib/theme.ts` on purpose: a module import
  would run too late. If the storage key changes there, change it here as well.
*/
(function () {
  try {
    var t = localStorage.getItem('ballot.theme.v1')
    if (t === 'dark' || t === 'light') {
      document.documentElement.setAttribute('data-theme', t)
    }
  } catch (e) {
    /* Storage disabled: fall through to the system's preference. */
  }
})()
