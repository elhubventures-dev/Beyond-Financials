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

    // Activate zero-flash PWA launch splash screen when opened as an installed PWA
    var isStandalone =
      (window.matchMedia &&
        (window.matchMedia('(display-mode: standalone)').matches ||
          window.matchMedia('(display-mode: fullscreen)').matches ||
          window.matchMedia('(display-mode: minimal-ui)').matches)) ||
      window.navigator.standalone === true;
    var forceSplash =
      typeof window.location.search === 'string' &&
      /(?:^\?|&)splash=1(?:&|$)/.test(window.location.search);
    var splashAlreadyShown = false;
    try {
      splashAlreadyShown = window.sessionStorage.getItem('bf-pwa-splash-shown') === '1';
    } catch (e) {}

    if (forceSplash || (isStandalone && !splashAlreadyShown)) {
      root.classList.add('bf-pwa-splash-active');
      var splashThemeMeta = document.querySelector('meta[name="theme-color"]');
      if (splashThemeMeta) splashThemeMeta.setAttribute('content', '#020E30');
    }
  } catch (e) {}
})();
