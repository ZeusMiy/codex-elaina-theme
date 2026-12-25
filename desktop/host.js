(() => {
  'use strict';
  // Run inside a dedicated world. Never access application state, message text
  // or network traffic. Only the visible pane's lifecycle markers are needed.
  const paneSelector = '[data-app-shell-main-pane], main[data-app-shell-main-surface]';
  const inputSelector = '[data-composer-input], [data-composer-surface-variant]';
  const stopSelector = [
    '[data-testid="stop-button"]', '[data-testid="stop-generation"]',
    ...['Stop', 'Stop generation', 'Stop generating', 'Stop response', '停止', '停止生成',
        '停止回复', '停止回覆', '停止回应', '停止回應'].map(x => 'button[aria-label="' + x + '" i]')
  ].join(',');
  const lastTurnSelector = '[data-turn-key], [data-turn-transcript], [data-octane-turn]';
  const finalSelector = '[data-local-conversation-final-assistant]:not([data-local-conversation-final-assistant="false"]), [data-turn-response="answer"]';
  const finishingSelector = '[data-turn-finishing]:not([data-turn-finishing="false"])';
  function visible(node) {
    return !node.closest('[hidden],[inert],[data-app-shell-active-page="false"],[aria-hidden="true"]') &&
      node.getClientRects().length > 0;
  }
  function activePane(el) {
    return visible(el) && (!el.querySelector('[data-app-shell-active-page]') ||
      !!el.querySelector('[data-app-shell-active-page="true"]'));
  }
  function selectPane() {
    const input = Array.from(document.querySelectorAll(inputSelector)).find(el => el.closest(paneSelector) && visible(el));
    if (input) return input.closest(paneSelector);
    // Do not make the wallpaper depend on a particular composer build.  Some
    // Codex routes render the main surface before the composer (or use a
    // contenteditable without the data marker), while the visible workspace
    // and its sidebars are already ready for the theme.
    const panes = Array.from(document.querySelectorAll(paneSelector)).filter(activePane);
    return panes.find(el => el.matches('main[data-app-shell-main-surface]')) || panes[0];
  }
  function selectShell(next) {
    // The navigation rail and title/header are portal siblings in some Codex
    // builds.  The body is the only stable common ancestor for all of those
    // visible surfaces, so mount there rather than guessing which frame owns
    // the current conversation pane.  The CSS below only clears known app
    // shell surfaces, not dialogs/editors/browser pages.
    if (document.body && (!next || document.body.contains(next))) return document.body;
    const root = document.getElementById('root');
    const frame = next?.closest('[data-app-shell-frame]');
    const row = next?.closest('[data-app-shell-workspace-row]');
    const candidate = frame || row;
    if (root && candidate) {
      const outsideFrame = [
        '[data-app-shell-leading-sidebar]', '[data-app-shell-page-sidebar]',
        '[data-app-shell-focus-area="right-panel"]', '[data-app-shell-titlebar]',
        '[data-app-shell-main-titlebar]', '[data-app-shell-inline-titlebar]',
        '#app-shell-sidebar'
      ].some(selector => {
        const node = Array.from(root.querySelectorAll(selector)).find(visible);
        return node && !candidate.contains(node);
      });
      if (outsideFrame) return root;
    }
    return candidate || root || next;
  }
  function lastTurn(scope) {
    const turns = scope.querySelectorAll(lastTurnSelector);
    for (let i = turns.length - 1; i >= 0; --i) {
      if (!turns[i].closest('[hidden],[inert],[data-app-shell-active-page="false"]'))
        return turns[i].closest('[data-turn-key]') || turns[i];
    }
  }
  function containStop(scope) {
    return Array.from(scope.querySelectorAll(stopSelector)).some(el => visible(el) &&
      (el.closest('[data-composer-surface-variant], [data-composer-input], form, [data-thread-scroll-footer]') ||
        el.matches('[data-testid="stop-button"],[data-testid="stop-generation"]')));
  }
  // Use wall-clock boundaries, including the local DST offset on the next day.
  function clockAt(now) {
    const hour = now.getHours();
    const boundary = hour < 6 ? 6 : hour < 17 ? 17 : hour < 20 ? 20 : 30;
    const next = new Date(now);
    next.setHours(boundary, 0, 0, 0);
    return {
      scene: hour < 6 || hour >= 20 ? 'night' : hour < 17 ? 'day' : 'dusk',
      delay: next - now
    };
  }
  window.ElainaWallpaper.clockAt = clockAt;
  window.ElainaWallpaper.connect = async ({ image, video, wallpaperCSS, skinCSS }) => {
    const controls = new AbortController();
    const opt = { signal: controls.signal };
    const style = document.createElement('style');
    style.setAttribute('data-ew-installed', '');
    style.textContent = skinCSS;
    const host = document.createElement('div');
    host.id = 'ew-wall';
    host.setAttribute('aria-hidden','true');
    const root = host.attachShadow({ mode: 'open' });
    const css = document.createElement('style');
    css.textContent = wallpaperCSS;
    root.append(css);
    const wall = window.ElainaWallpaper.mount(root, {
      src: image, videoSrc: video, cancelOnHide: true,
      onVideoChange(active, failed) {
        host.toggleAttribute('data-film', active);
        host.toggleAttribute('data-video-error', failed);
      }
    });
    document.head.append(style);
    let pane, shell, page, pending, cancelled = false, lastFinished, timer, disabled = false, destroyed = false;
    // Streaming turns can emit many small DOM mutations.  A 200 ms scan is
    // still quick enough for state changes, while avoiding needless global
    // selector walks when Codex is actively rendering text.
    const scanDelay = 200;
    // Start from the local clock, then let Alt+Shift+T advance through the
    // three artwork scenes.  Manual selection is sticky for this window so
    // system light/dark changes cannot collapse every scene back to daytime.
    let sceneTimer = null, sceneMode = 'auto', manualScene = null;
    const sceneOrder = ['day', 'dusk', 'night'];
    let topClearTimer = null;
    const railSelector = [
      '[data-app-shell-leading-sidebar]', '[data-app-shell-page-sidebar]',
      '[data-app-shell-focus-area="right-panel"]', '[data-sidebar-navigation-root]',
      '#app-shell-sidebar', '.app-shell-left-panel'
    ].join(',');
    let railGeometryObserver = null, railStateObserver = null;
    let observedRails = [], railResumeTimer = null;
    const dark = matchMedia('(prefers-color-scheme: dark)');
    function interfaceIsDark() {
      const html = document.documentElement;
      const body = document.body;
      const nodes = [html, body].filter(Boolean);
      const values = nodes.flatMap(node => [
        ...node.classList,
        node.dataset.theme, node.dataset.colorScheme, node.dataset.colorMode,
        node.getAttribute('data-theme'), node.getAttribute('data-color-scheme'),
        node.getAttribute('data-color-mode'), node.getAttribute('data-mode')
      ]).filter(Boolean).join(' ');
      const scheme = getComputedStyle(html).colorScheme || '';
      const meta = document.querySelector('meta[name="color-scheme"]')?.content || '';
      if (/\b(dark|night)\b/i.test(values) || /\bdark\b/i.test(scheme + ' ' + meta)) return true;
      if (/\b(light|day)\b/i.test(values) || /\blight\b/i.test(scheme + ' ' + meta)) return false;
      return dark.matches;
    }
    function light() {
      clearTimeout(sceneTimer);
      if (destroyed || disabled || document.hidden || !pane) return;
      const night = interfaceIsDark();
      host.toggleAttribute('data-dark', night);
      const clock = clockAt(new Date());
      const scene = sceneMode === 'manual' && manualScene ? manualScene : clock.scene;
      host.dataset.clockScene = sceneMode;
      host.dataset.interfaceTheme = night ? 'dark' : 'light';
      host.dataset.scene = scene;
      // Mirror the scene on the shell so the skin can use a plain attribute
      // selector instead of repeatedly evaluating a relational :has() query
      // across Codex's live, streaming DOM.
      if (shell) {
        shell.dataset.ewScene = scene;
        shell.dataset.ewInterfaceTheme = night ? 'dark' : 'light';
      }
      wall.setScene(scene);
      if (sceneMode === 'auto') sceneTimer = setTimeout(light, clock.delay + 50);
    }
    function pauseForRailChange() {
      if (destroyed || disabled || document.hidden) return;
      if (railResumeTimer == null) wall.pause();
      clearTimeout(railResumeTimer);
      railResumeTimer = setTimeout(() => {
        railResumeTimer = null;
        if (!destroyed && !disabled && !document.hidden) wall.resume();
      }, 220);
    }
    function stopRailObservers(clearResume = true) {
      railGeometryObserver?.disconnect();
      railStateObserver?.disconnect();
      railGeometryObserver = null;
      railStateObserver = null;
      observedRails = [];
      if (clearResume) {
        clearTimeout(railResumeTimer);
        railResumeTimer = null;
      }
    }
    function observeRails() {
      if (!shell) return;
      // The main pane is included because some builds animate the content
      // column while the sidebar itself stays fixed or uses a transform.
      const next = [pane, ...Array.from(shell.querySelectorAll(railSelector))]
        .filter((node, index, all) => node && all.indexOf(node) === index);
      if (next.length === observedRails.length && next.every((node, i) => node === observedRails[i])) return;
      stopRailObservers(false);
      observedRails = next;
      if (!next.length) return;
      // The first observation reports the initial size, not an animation.
      // Pausing there would drop a preview key pressed just after showing.
      const measured = new WeakSet();
      railGeometryObserver = new ResizeObserver(entries => {
        const changed = entries.some(entry => measured.has(entry.target));
        for (const entry of entries) measured.add(entry.target);
        if (changed) pauseForRailChange();
      });
      railStateObserver = new MutationObserver(records => {
        if (records.length) pauseForRailChange();
      });
      for (const rail of next) {
        railGeometryObserver.observe(rail);
        railStateObserver.observe(rail, {
          attributes: true,
          attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'data-state', 'data-expanded', 'data-collapsed']
        });
      }
    }
    function reset() {
      page = pending = lastFinished = null;
      cancelled = false;
      wall.stopVideo();
      wall.setState('idle');
    }
    function restoreTopSurfaces() {
      clearTimeout(topClearTimer);
      topClearTimer = null;
      for (const node of document.querySelectorAll('[data-ew-top-clear],[data-ew-right-clear]')) {
        node.removeAttribute('data-ew-top-clear');
        node.removeAttribute('data-ew-right-clear');
      }
    }
    // Fallback for unlabelled shell paint layers. Skip whole message and
    // editor subtrees: streaming a long reply must not measure its children.
    const protectedSurface = [
      '#ew-wall', lastTurnSelector, inputSelector, '[data-thread-scroll-footer]',
      '[data-viewer-header-item]', '[data-popcorn-header-surface]', '[data-popcorn-embedded-content]',
      '[data-image-viewer-canvas]', '[data-viewer-placement]', '[data-app-shell-tab-row]',
      '[role="dialog"]', '[role="menu"]', '[role="listbox"]', '[role="tooltip"]',
      '[hidden]', '[inert]', 'dialog', 'button', 'pre', 'svg', 'img', 'video', 'canvas',
      'iframe', 'webview', '[contenteditable="true"]', '.monaco-editor', '.cm-editor'
    ].join(',');
    function clearTopSurfaces() {
      topClearTimer = null;
      if (destroyed || disabled || !shell || document.hidden) return;
      const width = document.documentElement.clientWidth || innerWidth;
      const height = document.documentElement.clientHeight || innerHeight;
      const minWidth = Math.max(700, width * .52);
      const minPanelWidth = Math.max(280, width * .18);
      const walker = document.createTreeWalker(shell, NodeFilter.SHOW_ELEMENT, {
        acceptNode: el => el.matches(protectedSurface) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
      });
      const updates = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const rect = node.getBoundingClientRect();
        const top = rect.bottom > 0 && rect.top <= 128 && rect.width >= minWidth && rect.height <= 112;
        const right = rect.right >= width - 4 && rect.left >= width * .66 && rect.top <= 128 &&
          rect.height >= height * .45 && rect.width >= minPanelWidth;
        const wasTop = node.hasAttribute('data-ew-top-clear');
        const wasRight = node.hasAttribute('data-ew-right-clear');
        if (wasTop === top && wasRight === right) continue;
        if (!wasTop && !wasRight) {
          const style = getComputedStyle(node);
          const clear = color => color === 'rgba(0, 0, 0, 0)' || color === 'transparent';
          const paintedBorder = ['Top', 'Right', 'Bottom', 'Left'].some(edge =>
            style['border' + edge + 'Width'] !== '0px' && !clear(style['border' + edge + 'Color']));
          if (clear(style.backgroundColor) && style.backgroundImage === 'none' && !paintedBorder &&
              style.boxShadow === 'none' && (style.backdropFilter || 'none') === 'none') continue;
        }
        updates.push({ node, top, right });
      }
      // Group writes after layout reads, including any stale markers on resize.
      for (const { node, top, right } of updates) {
        node.toggleAttribute('data-ew-top-clear', top);
        node.toggleAttribute('data-ew-right-clear', right);
      }
    }
    function scheduleTopSurfaceClear() {
      if (destroyed || disabled || document.hidden) return;
      // A window drag can emit many resize events. Debounce the fallback
      // geometry scan so it runs once after the layout has settled rather
      // than forcing getBoundingClientRect() across the shell mid-drag.
      clearTimeout(topClearTimer);
      topClearTimer = setTimeout(clearTopSurfaces, 220);
    }
    function detach() {
      clearTimeout(sceneTimer);
      reset();
      stopRailObservers();
      restoreTopSurfaces();
      pane?.removeAttribute('data-ew-pane');
      pane?.removeAttribute('data-ew-relative');
      shell?.removeAttribute('data-ew-shell');
      shell?.removeAttribute('data-ew-shell-relative');
      shell?.removeAttribute('data-ew-root');
      shell?.removeAttribute('data-ew-body');
      shell?.removeAttribute('data-ew-scene');
      shell?.removeAttribute('data-ew-interface-theme');
      pane = null;
      shell = null;
      host.remove();
      wall.pause();
    }
    function scan() {
      timer = null;
      if (destroyed || disabled || document.hidden) return;
      // The main pane normally survives route changes.  Avoid a document-wide
      // querySelectorAll on every scan; fall back to discovery only when the
      // mounted pane was detached or became hidden.
      const next = pane && pane.isConnected && activePane(pane) ? pane : selectPane();
      if (!next && !pane) return;
      const nextShell = selectShell(next);
      if (next !== pane || nextShell !== shell || host.parentNode !== nextShell) {
        detach();
        if (!next) return;
        pane = next;
        shell = nextShell;
        pane.toggleAttribute('data-ew-relative', getComputedStyle(pane).position === 'static');
        pane.setAttribute('data-ew-pane','');
        shell.toggleAttribute('data-ew-shell-relative', getComputedStyle(shell).position === 'static');
        shell.toggleAttribute('data-ew-root', shell === document.getElementById('root'));
        shell.toggleAttribute('data-ew-body', shell === document.body);
        shell.setAttribute('data-ew-shell','');
        shell.append(host);
        wall.resume();
        light();
        scheduleTopSurfaceClear();
      }
      if (!pane) return;
      observeRails();
      const input = Array.from(pane.querySelectorAll(inputSelector)).find(visible);
      const active = input?.closest('[data-app-shell-active-page="true"]') || pane;
      // Compare routes locally, never send identifiers to the launcher.
      const route = location.pathname + location.hash;
      if (page?.active !== active || page?.route !== route) {
        reset();
        page = { active, route };
      }
      const turn = lastTurn(active);
      const key = turn?.getAttribute('data-turn-key') || turn;
      const busy = containStop(active);
      const final = !!turn?.querySelector(finalSelector);
      const finishing = !!turn && (turn.matches(finishingSelector) || !!turn.querySelector(finishingSelector));
      // Some layouts replace the stop button while a follow-up is typed.
      // A live -> finishing transition on the SAME turn is a second signal.
      const justFinished = key && page.key === key && !page.final && !page.finishing && finishing;
      Object.assign(page, { key, final, finishing });
      if (justFinished && !pending && lastFinished !== key && page.cancelledKey !== key) {
        pending = { key, sawLive: true, ended: 0 };
        cancelled = false;
        wall.setState('generating');
      }
      if (finishing && pending) pending.sawLive = true;
      host.toggleAttribute('data-chat', !!turn);
      if (busy) {
        if (!pending) {
          pending = { key, sawLive: !final, ended: 0 };
          cancelled = false;
          wall.setState('generating');
        }
        pending.ended = 0;
        if (!final || key !== pending.key) pending.sawLive = true;
        if (key) pending.key = key;
      } else if (pending) {
        if (!pending.ended) pending.ended = performance.now();
        const elapsed = performance.now() - pending.ended;
        if (!cancelled && (elapsed < 300 || (!final && elapsed < 1900))) {
          timer = setTimeout(scan, scanDelay);
          return;
        }
        const done = !cancelled && !turn?.querySelector('[data-interrupted]') && key && key === pending.key && final &&
          (pending.sawLive || finishing) && lastFinished !== key;
        if (cancelled) page.cancelledKey = pending.key;
        pending = null;
        wall.setState(done ? 'done' : 'idle');
        if (done) lastFinished = key;
      }
    }
    function schedule() {
      if (timer == null && !destroyed && !disabled && !document.hidden) timer = setTimeout(scan, scanDelay);
    }
    const observer = new MutationObserver(schedule);
    observer.observe(document.getElementById('root') || document.body, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['aria-label', 'hidden', 'inert', 'data-app-shell-active-page',
        'data-turn-finishing', 'data-turn-response', 'data-local-conversation-final-assistant', 'data-turn-key'] });
    const changes = new MutationObserver(light);
    changes.observe(document.documentElement, { attributes: true, attributeFilter: ['class','data-theme'] });
    dark.addEventListener('change', light, opt);
    window.addEventListener('resize', scheduleTopSurfaceClear, opt);
    document.addEventListener('click', e => {
      if (pending && e.target.closest?.(stopSelector)) cancelled = true;
    }, { signal: controls.signal, capture: true });
    // Codex's composer can stop keydown propagation before it reaches the
    // document bubble phase.  Theme shortcuts are global by design, so listen
    // in capture phase and consume only the three owned combinations.
    document.addEventListener('keydown', e => {
      if (e.repeat || e.isComposing) return;
      if (e.code === 'Escape' && pending) cancelled = true;
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
      const key = e.code || ('Key' + String(e.key || '').toUpperCase());
      const handled = key === 'KeyV' || key === 'KeyB' || (key === 'KeyT' && pane);
      if (!handled) return;
      e.preventDefault();
      e.stopPropagation();
      if (key === 'KeyV' && pane) {
        if (host.hasAttribute('data-film')) wall.stopVideo();
        else {
          if (railResumeTimer != null) {
            clearTimeout(railResumeTimer);
            railResumeTimer = null;
            wall.resume();
          }
          wall.complete({sound:true});
        }
        return;
      }
      if (key === 'KeyB') {
        disabled = !disabled;
        if (disabled) detach();
        else schedule();
        return;
      }
      if (key === 'KeyT' && pane) {
        const current = host.dataset.scene || clockAt(new Date()).scene;
        const index = sceneOrder.indexOf(current);
        manualScene = sceneOrder[(index + 1) % sceneOrder.length];
        sceneMode = 'manual';
        light();
      }
    }, { ...opt, capture: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { clearTimeout(sceneTimer); reset(); }
      else { light(); schedule(); }
    }, opt);
    window.addEventListener('focus', light, opt);
    window.addEventListener('popstate', schedule, opt);
    function destroy() {
      destroyed = true;
      clearTimeout(sceneTimer);
      controls.abort();
      observer.disconnect();
      changes.disconnect();
      clearTimeout(timer);
      detach();
      wall.destroy();
      style.remove();
      URL.revokeObjectURL(image);
      URL.revokeObjectURL(video);
    }
    window.addEventListener('pagehide', destroy, { signal: controls.signal, once: true });
    scan();
    try { await wall.ready; } catch (e) { destroy(); throw e; }
    return pane ? 'mounted' : 'waiting-for-conversation';
  };
})();
