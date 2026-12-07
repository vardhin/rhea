// rhea:begin — Rhea as Firefox's new-tab page (installed by bin/firefox/install-newtab.sh)
try {
  const RHEA = 'http://127.0.0.1:7477/';
  const { AboutNewTab } = ChromeUtils.importESModule('resource:///modules/AboutNewTab.sys.mjs');
  AboutNewTab.newTabURL = RHEA;
  // Treat Rhea like about:newtab in each window: empty, focused address bar, so typing a URL still works.
  Cc['@mozilla.org/observer-service;1'].getService(Ci.nsIObserverService).addObserver(
    { observe(win) { try { if (win.gInitialPages && !win.gInitialPages.includes(RHEA)) win.gInitialPages.push(RHEA); } catch (e) {} } },
    'browser-delayed-startup-finished'
  );
} catch (ex) {}
// rhea:end
