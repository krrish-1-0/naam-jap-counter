/* Upgrade 2027 Deep UX Enhancement — naam-jap-counter (Wellness & Somatic) */
(function () {
  if (window.__UPGRADE_UX_INIT__) return;
  window.__UPGRADE_UX_INIT__ = true;

  var ACCENT = "#34d399";
  var SURFACE = "#0c1a16";
  var BORDER = "rgba(52,211,153,0.26)";
  var TEXT = "#ecfdf5";
  var IS_READER = false;
  var HAS_TIMER = true;
  var APPS = [["Studio Hub","https://my-website-profiles.vercel.app"],["Workspace OS","https://kaptan-workspace-os.vercel.app"],["OmniVault","https://omnivault-react.vercel.app"],["FlexSheet Docs","https://flexsheet-docs-react.vercel.app"],["ObsidianBoard","https://blackboard-studio-two.vercel.app"],["DayFlow Habits","https://dayflow-habit-tracker.vercel.app"],["Clarity Hub","https://krrish-clarity-hub.vercel.app"],["Lumina AI Search","https://lumina-ai-search.vercel.app"],["WarpMesh P2P","https://warpmesh.vercel.app"],["BookMode Reader","https://book-mode-reader.vercel.app"],["Prana Sanctuary","https://prana-sanctuary-ten.vercel.app"],["Sadhana Suite","https://sadhana-wellness-suite.vercel.app"],["ChessMind Arena","https://omniplay-chessmind-arena-pro.vercel.app"],["OmniPlay Club","https://omniplay-club.vercel.app"]];

  // 1. Reading / Scroll Progress Bar
  var bar = document.createElement('div');
  bar.className = 'ux-scroll-progress';
  bar.setAttribute('aria-hidden', 'true');
  bar.style.cssText = 'position:fixed;top:0;left:0;height:2px;width:0;z-index:99998;background:' + ACCENT + ';transition:width 80ms linear;pointer-events:none;';
  document.documentElement.appendChild(bar);
  var updateProgress = function () {
    var h = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.width = h > 40 ? Math.min(100, Math.max(0, (window.scrollY / h) * 100)) + '%' : '0%';
  };
  window.addEventListener('scroll', updateProgress, { passive: true });

  // 2. Toast helper
  var toastEl = null;
  var toastTimer = null;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      toastEl.style.cssText = 'position:fixed;left:50%;bottom:max(20px,env(safe-area-inset-bottom));transform:translateX(-50%) translateY(12px);z-index:99999;padding:10px 16px;border-radius:9999px;background:' + SURFACE + ';color:' + TEXT + ';border:1px solid ' + BORDER + ';font:500 13px/1.2 system-ui,-apple-system,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,0.4);opacity:0;transition:opacity 160ms ease,transform 160ms ease;pointer-events:none;';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.style.opacity = '1';
    toastEl.style.transform = 'translateX(-50%) translateY(0)';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.style.opacity = '0';
      toastEl.style.transform = 'translateX(-50%) translateY(12px)';
    }, 2400);
  }

  // 3. Offline / Online Awareness
  window.addEventListener('offline', function () { toast('Offline mode — local browser data stays safe'); });
  window.addEventListener('online', function () { toast('Back online'); });

  // 4. Text Scale (Readers & Research)
  var fontScale = 100;
  function setScale(next) {
    fontScale = Math.min(130, Math.max(85, next));
    document.documentElement.style.fontSize = fontScale + '%';
    toast('Text size: ' + fontScale + '%');
  }

  // 5. Fullscreen / Zen Stage Toggle
  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(function () {});
    } else {
      document.exitFullscreen && document.exitFullscreen().catch(function () {});
    }
  }

  // 6. Focus Timer
  var timerSec = 0, timerInt = null;
  function toggleTimer() {
    if (timerInt) {
      clearInterval(timerInt); timerInt = null;
      var m = Math.floor(timerSec / 60), s = timerSec % 60;
      toast('Session paused at ' + m + 'm ' + (s < 10 ? '0' : '') + s + 's');
      return;
    }
    timerInt = setInterval(function () { timerSec++; }, 1000);
    toast('Focus session timer started');
  }

  // 7. Share / Copy URL
  function sharePage() {
    if (navigator.share) {
      navigator.share({ title: document.title, url: location.href }).catch(function () {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(location.href).then(function () { toast('Link copied to clipboard'); }).catch(function () {});
    }
  }

  // 8. Command Palette (Ctrl+K / Cmd+K)
  var overlay = null, input = null, listEl = null;
  var actions = [
    { label: 'Toggle Fullscreen / Zen Mode', kbd: 'Alt+F', run: toggleFullscreen },
    { label: 'Copy / Share Page Link', kbd: 'Share', run: sharePage },
    { label: 'Scroll to Top', kbd: 'Top', run: function () { window.scrollTo({ top: 0, behavior: 'smooth' }); } }
  ];
  if (IS_READER) {
    actions.push({ label: 'Increase Reading Text Size (A+)', kbd: 'A+', run: function () { setScale(fontScale + 10); } });
    actions.push({ label: 'Decrease Reading Text Size (A-)', kbd: 'A-', run: function () { setScale(fontScale - 10); } });
    actions.push({ label: 'Reset Text Size (100%)', kbd: '100%', run: function () { setScale(100); } });
  }
  if (HAS_TIMER) {
    actions.push({ label: 'Start / Pause Focus Session Timer', kbd: 'Timer', run: toggleTimer });
  }
  APPS.forEach(function (a) {
    actions.push({ label: 'Open ' + a[0], kbd: 'App ↗', run: function () { window.open(a[1], '_blank', 'noopener,noreferrer'); } });
  });

  function renderList(q) {
    if (!listEl) return;
    var term = (q || '').trim().toLowerCase();
    var filtered = actions.filter(function (a) { return !term || a.label.toLowerCase().indexOf(term) !== -1; }).slice(0, 10);
    listEl.innerHTML = '';
    filtered.forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.style.cssText = 'width:100%;display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border:0;border-radius:10px;background:transparent;color:' + TEXT + ';font:500 14px/1.3 system-ui,-apple-system,sans-serif;cursor:pointer;text-align:left;';
      btn.innerHTML = '<span></span><kbd style="font:500 11px/1 ui-monospace,monospace;opacity:.7;padding:3px 7px;border-radius:6px;border:1px solid ' + BORDER + '"></kbd>';
      btn.firstChild.textContent = item.label;
      btn.lastChild.textContent = item.kbd;
      btn.onmouseenter = function () { btn.style.background = 'rgba(255,255,255,0.08)'; };
      btn.onmouseleave = function () { btn.style.background = 'transparent'; };
      btn.onclick = function () { closePalette(); item.run(); };
      listEl.appendChild(btn);
    });
  }

  function openPalette() {
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'Quick Command Palette');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:12vh 16px 16px;background:rgba(2,6,23,0.68);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);';
      overlay.onclick = function (e) { if (e.target === overlay) closePalette(); };

      var card = document.createElement('div');
      card.style.cssText = 'width:min(540px,100%);background:' + SURFACE + ';color:' + TEXT + ';border:1px solid ' + BORDER + ';border-radius:16px;box-shadow:0 24px 60px rgba(0,0,0,0.55);overflow:hidden;';

      input = document.createElement('input');
      input.type = 'search';
      input.placeholder = 'Search actions or jump to any Studio app… (Esc to close)';
      input.style.cssText = 'width:100%;box-sizing:border-box;padding:14px 16px;border:0;border-bottom:1px solid ' + BORDER + ';background:transparent;color:' + TEXT + ';font:500 15px/1.3 system-ui,-apple-system,sans-serif;outline:none;';
      input.oninput = function () { renderList(input.value); };

      listEl = document.createElement('div');
      listEl.style.cssText = 'max-height:52vh;overflow-y:auto;padding:8px;';

      card.appendChild(input);
      card.appendChild(listEl);
      overlay.appendChild(card);
      document.body.appendChild(overlay);
    }
    overlay.style.display = 'flex';
    input.value = '';
    renderList('');
    setTimeout(function () { input.focus(); }, 10);
  }

  function closePalette() {
    if (overlay) overlay.style.display = 'none';
  }

  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      if (document.querySelector('[data-native-cmdk="true"]')) return;
      e.preventDefault();
      if (overlay && overlay.style.display === 'flex') closePalette(); else openPalette();
    } else if (e.altKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.key === 'Escape' && overlay && overlay.style.display === 'flex') {
      closePalette();
    }
  });

  // Upgrade the studio-hub-pill (if present) or add a tiny Cmd+K trigger button
  var addTrigger = function () {
    if (document.querySelector('.ux-cmd-trigger')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ux-cmd-trigger';
    btn.setAttribute('aria-label', 'Open Quick Command Palette (Ctrl+K)');
    btn.title = 'Quick Actions & Studio Switcher (Ctrl+K)';
    btn.textContent = '⌘K';
    btn.style.cssText = 'position:fixed;left:max(12px,env(safe-area-inset-left));bottom:max(12px,env(safe-area-inset-bottom));z-index:9990;padding:6px 10px;min-height:32px;border-radius:9999px;background:' + SURFACE + ';color:' + TEXT + ';border:1px solid ' + BORDER + ';font:600 12px/1 ui-monospace,monospace;cursor:pointer;opacity:0.68;backdrop-filter:blur(8px);transition:opacity 140ms ease,transform 140ms ease;';
    btn.onmouseenter = function () { btn.style.opacity = '1'; btn.style.transform = 'translateY(-1px)'; };
    btn.onmouseleave = function () { btn.style.opacity = '0.68'; btn.style.transform = 'none'; };
    btn.onclick = openPalette;
    document.body.appendChild(btn);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addTrigger);
  else addTrigger();
})();
