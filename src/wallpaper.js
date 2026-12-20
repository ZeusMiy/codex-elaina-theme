(() => {
  'use strict';
  const api = window.ElainaWallpaper;
  api.mount = function mount(host, options = {}) {
    const cfg = api.config;
    const { width, height } = cfg;
    const root = document.createElement('div');
    root.className = 'ew-root';
    root.setAttribute('aria-hidden', 'true');
    const layer = (parent, name, tag = 'div') => {
      const el = document.createElement(tag);
      el.className = 'ew-' + name;
      parent.append(el);
      return el;
    };
    const art = layer(root, 'art');
    const image = layer(art, 'image', 'img');
    image.alt = '';
    const patches = layer(art, 'patches');
    // The video shares the crop, lighting and reading mask of the original art.
    const video = options.videoSrc ? layer(art, 'completion', 'video') : null;
    for (const name of ['dusk', 'night', 'sun']) layer(art, name);
    const fx = layer(root, 'effects', 'canvas');
    layer(root, 'wash');
    host.append(root);
    const g = fx.getContext('2d');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = motion.matches;
    const wind = api.createWind(cfg);
    const sky = api.createSky(cfg);
    const serenade = api.createSerenade(options.onSongChange);
    const particles = api.createParticles(cfg);
    const lighting = api.createLighting(root, cfg);
    const target = { x: 0, y: 0 }, pointer = { x: 0, y: 0 };
    let state = 'idle', scene = 'day', sinceState = 0;
    let paused = false, disposed = false, debug = false, character;
    let scale = 1, left = 0, top = 0, density = 1;
    let raf = 0, previous = null, due = 0, time = 0, drawable = false;
    let resizeRaf = 0, resizeSettleTimer = 0, resizeSize = null;
    let resizeForce = false, resizing = false;
    let layoutWidth = 0, layoutHeight = 0;
    // The wall is fixed to the viewport.  Keep its last settled rect so
    // pointermove does not force a synchronous layout read on every mouse
    // event while Codex is streaming or resizing.
    let pointerRect = { left: 0, top: 0, width: 0, height: 0 };
    const interval = 1000 / cfg.fps;
    const stopped = () => disposed || paused || document.hidden || !drawable || !character;
    function labels() {
      g.font = 'bold 20px monospace';
      for (const [name, [u, v]] of Object.entries(cfg.anchors)) {
        if (/Lash|Glint|gemLeft|gemRight/.test(name)) continue;
        const x = u * width, y = v * height;
        g.fillStyle = '#052836';
        g.fillRect(x + 9, y - 26, name.length * 12 + 9, 25);
        g.fillStyle = '#68ffe4';
        g.fillText(name, x + 12, y - 6);
        g.strokeStyle = '#09303f';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(x, y, 6, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
    }
    function paint(dt) {
      const still = reduced || debug;
      if (still) dt = 0;
      time += dt;
      sinceState += dt;
      const air = wind.advance(dt);
      pointer.x += (target.x - pointer.x) * (1 - Math.exp(-dt * 4));
      pointer.y += (target.y - pointer.y) * (1 - Math.exp(-dt * 4));
      patches.toggleAttribute('hidden', still);
      const song = still ? null : serenade.sample(time);
      const pose = still ? { breath: 0, angle: 0, closure: 0 } : character.draw(time, air, song, serenade.drawWand);
      g.resetTransform();
      g.clearRect(0, 0, fx.width, fx.height);
      g.setTransform(scale * density, 0, 0, scale * density, left * density, top * density);
      const frame = { time, dt, state, scene, sinceState, still, wind: air };
      sky.draw(g, frame);
      lighting.draw(g, frame, pose);
      if (song) serenade.trail(g, song);
      if (debug) labels();
      else if (!still) particles.draw(g, time, dt, air, pointer);
    }
    function tick(now) {
      raf = 0;
      if (stopped() || reduced || debug) return;
      if (now >= due) {
        const dt = previous === null ? 0 : Math.min(0.125, (now - previous) / 1000);
        previous = now;
        due = Math.max(due + interval, now + 1);
        paint(dt);
      }
      raf = requestAnimationFrame(tick);
    }
    function refresh() {
      cancelAnimationFrame(raf);
      raf = 0;
      previous = null;
      if (debug || reduced) serenade.stop();
      syncVideo();
      serenade.hold(stopped());
      // During a live window drag the canvas is intentionally left at its
      // previous backing-store size. Repainting every intermediate frame
      // makes the resize itself expensive.
      if (resizing) return;
      if (stopped()) {
        if (paused && (reduced || debug) && drawable && character && !document.hidden) paint(0);
        return;
      }
      paint(0);
      if (!reduced && !debug) {
        due = performance.now() + interval;
        raf = requestAnimationFrame(tick);
      }
    }
    function applyResize(size, forceRefresh = false, settled = false) {
      const w = Math.max(0, Math.round(Number.isFinite(size?.width) ? size.width : root.clientWidth));
      const h = Math.max(0, Math.round(Number.isFinite(size?.height) ? size.height : root.clientHeight));
      const layoutChanged = w !== layoutWidth || h !== layoutHeight;
      const wasDrawable = drawable;
      layoutWidth = w;
      layoutHeight = h;
      drawable = w > 0 && h > 0;
      if (drawable) {
        scale = Math.max(w / width, h / height);
        // Keep her face and pendant in frame on narrow displays.
        left = Math.round((w - width * scale) * 0.79);
        top = Math.round((h - height * scale) * 0.12);
        const artWidth = width * scale + 'px';
        const artHeight = height * scale + 'px';
        const artLeft = left + 'px';
        const artTop = top + 'px';
        if (art.style.width !== artWidth) art.style.width = artWidth;
        if (art.style.height !== artHeight) art.style.height = artHeight;
        if (art.style.left !== artLeft) art.style.left = artLeft;
        if (art.style.top !== artTop) art.style.top = artTop;
      }

      if (!settled) {
        // Stop the animation only once, at the beginning of a drag. The
        // browser stretches the last canvas frame while the layout moves;
        // the crisp backing store is rebuilt once the resize settles.
        if (layoutChanged && !resizing) {
          resizing = true;
          cancelAnimationFrame(raf);
          raf = 0;
          previous = null;
        }
        return;
      }

      const nextDensity = drawable
        ? Math.min(devicePixelRatio, cfg.maxDpr, 2560 / w, 1600 / h)
        : density;
      const nextCanvasWidth = drawable ? Math.round(w * nextDensity) : fx.width;
      const nextCanvasHeight = drawable ? Math.round(h * nextDensity) : fx.height;
      density = nextDensity;
      let canvasChanged = false;
      if (drawable && fx.width !== nextCanvasWidth) {
        fx.width = nextCanvasWidth;
        canvasChanged = true;
      }
      if (drawable && fx.height !== nextCanvasHeight) {
        fx.height = nextCanvasHeight;
        canvasChanged = true;
      }
      resizing = false;
      if (settled) {
        const rect = root.getBoundingClientRect();
        pointerRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      }
      const becameDrawable = !wasDrawable && drawable;
      if (!drawable) {
        if (wasDrawable || forceRefresh) refresh();
        return;
      }
      if (paused && character && !document.hidden) paint(0);
      else if (forceRefresh || becameDrawable || layoutChanged || canvasChanged || !raf) refresh();
      else if (character && !document.hidden) paint(0);
    }
    function queueResize(entry, forceRefresh = false) {
      if (disposed) return;
      const rect = entry?.contentRect;
      if (rect && Number.isFinite(rect.width) && Number.isFinite(rect.height))
        resizeSize = { width: rect.width, height: rect.height };
      resizeForce ||= forceRefresh;
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        applyResize(resizeSize, false, false);
        clearTimeout(resizeSettleTimer);
        const delay = resizeForce ? 0 : 120;
        resizeSettleTimer = setTimeout(() => {
          resizeSettleTimer = 0;
          const size = resizeSize;
          const force = resizeForce;
          resizeSize = null;
          resizeForce = false;
          applyResize(size, force, true);
        }, delay);
      });
    }
    function move(event) {
      if (stopped() || reduced || debug) return;
      const rect = pointerRect;
      if (!(rect.width > 0 && rect.height > 0)) return;
      target.x = (event.clientX - rect.left) / rect.width * 2 - 1;
      target.y = (event.clientY - rect.top) / rect.height * 2 - 1;
    }
    const observer = new ResizeObserver(entries => queueResize(entries[entries.length - 1]));
    observer.observe(root);
    const events = new AbortController();
    const listener = { signal: events.signal, passive: true };
    let active = false, playId = 0, stallTimer;
    function finishVideo(failed = false) {
      if (!active) return;
      active = false;
      ++playId;
      clearTimeout(stallTimer);
      root.classList.remove('ew-playing');
      video.pause();
      options.onVideoChange?.(false, failed);
    }
    function watchVideo() {
      clearTimeout(stallTimer);
      if (active && !stopped()) stallTimer = setTimeout(() => finishVideo(true), 4000);
    }
    async function startVideo() {
      const id = ++playId;
      watchVideo();
      try {
        await video.play();
      } catch (error) {
        if (id !== playId || !active) return;
        if (!video.muted && error.name === 'NotAllowedError') {
          video.muted = true;
          return startVideo();
        }
        finishVideo(true);
      }
    }
    function syncVideo() {
      if (!active) return;
      if (reduced || debug || (document.hidden && options.cancelOnHide)) finishVideo();
      else if (stopped()) {
        ++playId;
        clearTimeout(stallTimer);
        video.pause();
      } else if (video.paused) startVideo();
    }
    function complete({ sound = false } = {}) {
      if (!video || active || stopped() || reduced || debug) return false;
      serenade.stop();
      active = true;
      video.muted = !sound;
      video.volume = 0.45;
      if (!video.src || video.error) video.src = options.videoSrc;
      video.currentTime = 0;
      options.onVideoChange?.(true, false);
      startVideo();
      return true;
    }
    if (video) {
      video.preload = 'none';
      video.playsInline = true;
      video.disablePictureInPicture = true;
      video.addEventListener('playing', () => {
        if (active && !stopped()) root.classList.add('ew-playing');
      }, listener);
      video.addEventListener('timeupdate', watchVideo, listener);
      video.addEventListener('ended', () => finishVideo(), listener);
      video.addEventListener('error', () => finishVideo(true), listener);
    }
    window.addEventListener('pointermove', move, listener);
    document.addEventListener('visibilitychange', refresh, listener);
    function changeMotion(event) {
      reduced = event.matches;
      patches.toggleAttribute('hidden', reduced || debug);
      refresh();
    }
    motion.addEventListener('change', changeMotion);
    function destroy() {
      disposed = true;
      finishVideo();
      serenade.stop();
      motion.removeEventListener('change', changeMotion);
      events.abort();
      if (video) {
        video.removeAttribute('src');
        video.load();
      }
      observer.disconnect();
      cancelAnimationFrame(resizeRaf);
      clearTimeout(resizeSettleTimer);
      resizeRaf = 0;
      resizeSettleTimer = 0;
      resizeSize = null;
      cancelAnimationFrame(raf);
      root.remove();
      for (const c of root.querySelectorAll('canvas')) c.width = c.height = 0;
      character = null;
      image.removeAttribute('src');
    }
    // Classic scripts and a plain image also work under file://. Never read pixels.
    image.src = options.src || 'assets/elaina-2x.png';
    const ready = image.decode().then(() => {
      if (disposed) return;
      character = api.createCharacter(patches, image, cfg);
      queueResize(null, true);
    }).catch(error => {
      if (!disposed) { destroy(); throw error; }
    });
    function updateStill() {
      if (reduced || debug) refresh();
    }
    return {
      ready,
      setScene(name) {
        if (!['day', 'dusk', 'night'].includes(name)) throw new RangeError(name);
        scene = name;
        updateStill();
      },
      setState(name) {
        if (!['idle', 'typing', 'generating', 'done'].includes(name)) throw new RangeError(name);
        if (name === state) return;
        state = name;
        sinceState = 0;
        if (state === 'done') complete({ sound: options.completionSound === true });
        else if (state === 'generating') finishVideo();
        updateStill();
      },
      complete,
      stopVideo() { finishVideo(); },
      setReading(on) { root.classList.toggle('ew-reading', Boolean(on)); },
      setDebug(on) { debug = Boolean(on); refresh(); },
      gust() { if (!reduced && !debug) wind.gust(); },
      sing({ sound = true } = {}) {
        finishVideo();
        if (!stopped() && !reduced && !debug) serenade.toggle(time, sound);
      },
      pause() { paused = true; refresh(); },
      resume() { paused = false; queueResize(null, true); },
      destroy
    };
  };
})();
