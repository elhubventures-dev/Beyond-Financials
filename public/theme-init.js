(function () {
  try {
    var stored = window.localStorage.getItem('bf-theme');
    var prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = stored === 'dark' || (stored !== 'light' && prefersDark);
    var root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', '#060D1B');
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }

    // Activate zero-flash PWA launch splash screen on initial app load
    // (SPA navigation never reloads the document, so this runs once per app launch)
    var disableSplash =
      typeof window.location.search === 'string' &&
      /(?:^\?|&)splash=0(?:&|$)/.test(window.location.search);

    if (!disableSplash) {
      root.classList.add('bf-pwa-splash-active');
      var splashThemeMeta = document.querySelector('meta[name="theme-color"]');
      if (splashThemeMeta) splashThemeMeta.setAttribute('content', '#020E30');
    }
  } catch (e) {}
})();
