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
  function selectPane() {
    const input = Array.from(document.querySelectorAll(inputSelector)).find(el => el.closest(paneSelector) && visible(el));
    if (input) return input.closest(paneSelector);
    // Do not make the wallpaper depend on a particular composer build.  Some
    // Codex routes render the main surface before the composer (or use a
    // contenteditable without the data marker), while the visible workspace
    // and its sidebars are already ready for the theme.
    const panes = Array.from(document.querySelectorAll(paneSelector)).filter(el => visible(el) &&
      (!el.querySelector('[data-app-shell-active-page]') || el.querySelector('[data-app-shell-active-page="true"]')));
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
    style.textContent = skinCSS;
    document.head.append(style);
    const host = document.createElement('div');
    host.id = 'ew-wall';
    host.setAttribute('aria-hidden','true');
    const root = host.attachShadow({ mode: 'open' });
    const css = document.createElement('style');
    css.textContent = wallpaperCSS + `
      /* Keep the artwork readable in a live conversation.  The previous
       * chat values put a 70%+ white wash over the wall, which looked like
       * blur even though the source image itself was still sharp. */
      :host { --wash: 249 249 255; --normal: .22; --film: .14; }
      :host([data-dark]) { --wash: 19 21 34; --normal: .34; --film: .26; }
      :host([data-chat]) { --normal: .36; --film: .20; }
      :host([data-chat][data-dark]) { --normal: .48; --film: .33; }
      .ew-wash {
        background: linear-gradient(96deg, rgb(var(--wash)) 0%, rgb(var(--wash) / .94) 32%,
          rgb(var(--wash) / .54) 66%, rgb(var(--wash) / .32) 100%);
        opacity: var(--normal); transition: opacity .45s;
      }
      .ew-playing .ew-wash { opacity: var(--film); }
    `;
    root.append(css);
    const wall = window.ElainaWallpaper.mount(root, {
      src: image, videoSrc: video, cancelOnHide: true,
      onVideoChange(active, failed) {
        host.toggleAttribute('data-film', active);
        host.toggleAttribute('data-video-error', failed);
      }
    });
    let pane, shell, page, pending, cancelled = false, lastFinished, timer, disabled = false, destroyed = false;
    let sceneTimer = null, autoScene = true;
    let topClearTimer = null;
    const dark = matchMedia('(prefers-color-scheme: dark)');
    function light() {
      clearTimeout(sceneTimer);
      if (destroyed || disabled || document.hidden || !pane) return;
      const html = document.documentElement;
      const night = html.classList.contains('dark') || html.dataset.theme === 'dark' ||
        (!html.classList.contains('light') && html.dataset.theme !== 'light' && dark.matches);
      host.toggleAttribute('data-dark', night);
      const clock = autoScene ? clockAt(new Date()) : null;
      const scene = clock ? clock.scene : (night ? 'night' : 'day');
      host.dataset.clockScene = autoScene ? 'auto' : 'system';
      host.dataset.scene = scene;
      wall.setScene(scene);
      if (clock) sceneTimer = setTimeout(light, clock.delay + 50);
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
    function clearTopSurfaces() {
      topClearTimer = null;
      if (destroyed || disabled || !shell || document.hidden) return;
      const viewport = document.documentElement.clientWidth || innerWidth;
      // The unmatched strip is a wide, shallow surface near the top of the
      // webview.  Geometry is the fallback for Codex builds that rename all
      // header data attributes; it never touches turns, composers, dialogs or
      // the narrow navigation rails.
      const minWidth = Math.max(700, viewport * .52);
      const nodes = shell.querySelectorAll('*');
      for (const node of nodes) {
        if (node.id === 'ew-wall' || node.closest('#ew-wall,[data-ew-top-clear]')) continue;
        if (node.closest('[data-turn-key],[data-turn-transcript],[data-composer-input],[data-composer-surface-variant],[role="dialog"],[role="menu"],[role="listbox"]')) continue;
        const rect = node.getBoundingClientRect();
        if (rect.bottom <= 0 || rect.top > 128 || rect.width < minWidth || rect.height > 112) continue;
        const style = getComputedStyle(node);
        const borderPainted = [
          ['borderTopWidth', 'borderTopColor'], ['borderRightWidth', 'borderRightColor'],
          ['borderBottomWidth', 'borderBottomColor'], ['borderLeftWidth', 'borderLeftColor']
        ].some(([width, color]) => style[width] !== '0px' && style[color] !== 'rgba(0, 0, 0, 0)' && style[color] !== 'transparent');
        const painted = style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent' ||
          style.backgroundImage !== 'none' || style.boxShadow !== 'none' || borderPainted ||
          (style.backdropFilter || 'none') !== 'none' || (style.webkitBackdropFilter || 'none') !== 'none';
        if (painted) node.setAttribute('data-ew-top-clear', '');
      }
      const viewportHeight = document.documentElement.clientHeight || innerHeight;
      const minPanelWidth = Math.max(280, viewport * .18);
      for (const node of nodes) {
        if (node.id === 'ew-wall' || node.closest('#ew-wall')) continue;
        if (node.closest('[data-turn-key],[data-turn-transcript],[data-composer-input],[data-composer-surface-variant],[role="dialog"],[role="menu"],[role="listbox"]')) continue;
        const rect = node.getBoundingClientRect();
        if (rect.right < viewport - 4 || rect.left < viewport * .66 || rect.top > 128 ||
            rect.height < viewportHeight * .45 || rect.width < minPanelWidth) continue;
        const style = getComputedStyle(node);
        const borderPainted = [
          ['borderTopWidth', 'borderTopColor'], ['borderRightWidth', 'borderRightColor'],
          ['borderBottomWidth', 'borderBottomColor'], ['borderLeftWidth', 'borderLeftColor']
        ].some(([width, color]) => style[width] !== '0px' && style[color] !== 'rgba(0, 0, 0, 0)' && style[color] !== 'transparent');
        const painted = style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent' ||
          style.backgroundImage !== 'none' || style.boxShadow !== 'none' || borderPainted ||
          (style.backdropFilter || 'none') !== 'none' || (style.webkitBackdropFilter || 'none') !== 'none';
        if (painted) node.setAttribute('data-ew-right-clear', '');
      }
    }
    function scheduleTopSurfaceClear() {
      if (topClearTimer == null && !destroyed && !disabled && !document.hidden)
        topClearTimer = setTimeout(clearTopSurfaces, 80);
    }
    function detach() {
      clearTimeout(sceneTimer);
      reset();
      restoreTopSurfaces();
      pane?.removeAttribute('data-ew-pane');
      pane?.removeAttribute('data-ew-relative');
      shell?.removeAttribute('data-ew-shell');
      shell?.removeAttribute('data-ew-shell-relative');
      shell?.removeAttribute('data-ew-root');
      shell?.removeAttribute('data-ew-body');
      pane = null;
      shell = null;
      host.remove();
      wall.pause();
    }
    function scan() {
      timer = null;
      if (destroyed || disabled || document.hidden) return;
      const next = selectPane();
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
      scheduleTopSurfaceClear();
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
          timer = setTimeout(scan, 130);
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
      if (timer == null && !destroyed && !disabled && !document.hidden) timer = setTimeout(scan, 100);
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
    document.addEventListener('keydown', e => {
      if (e.repeat || e.isComposing) return;
      if (e.code === 'Escape' && pending) cancelled = true;
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
      if (e.code === 'KeyV' && pane) {
        if (host.hasAttribute('data-film')) wall.stopVideo();
        else wall.complete({sound:true});
      }
      if (e.code === 'KeyB') {
        disabled = !disabled;
        if (disabled) detach();
        else schedule();
      }
      if (e.code === 'KeyT' && pane) {
        autoScene = !autoScene;
        light();
      }
    }, opt);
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
