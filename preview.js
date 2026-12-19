(() => {
  'use strict';
  const find = id => document.getElementById(id);
  const song = find('song');
  const film = find('film');
  const wallpaper = window.ElainaWallpaper.mount(find('wallpaper'), {
    videoSrc: 'assets/completion-1080p.mp4',
    onVideoChange(active, failed) {
      film.setAttribute('aria-pressed', active);
      film.querySelector('span').textContent = active ? '结束挥杖' : '试看挥杖 · 有声';
      if (failed) {
        find('notice').hidden = false;
        find('notice').textContent = '视频未能播放，已恢复动态壁纸';
      }
    },
    onSongChange(active) { song.setAttribute('aria-pressed', active); }
  });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = false, ready = false;
  song.onclick = () => wallpaper.sing();
  film.onclick = () => {
    if (film.getAttribute('aria-pressed') === 'true') wallpaper.stopVideo();
    else wallpaper.complete({ sound: true });
  };
  function tabs(name, change) {
    const group = find(name);
    group.addEventListener('click', event => {
      const selected = event.target.closest('button');
      if (!selected) return;
      for (const b of group.querySelectorAll('button')) b.setAttribute('aria-pressed', b === selected);
      change(selected.dataset.value);
    });
  }
  tabs('scene', wallpaper.setScene);
  tabs('state', state => {
    if (state === 'done') wallpaper.setState('idle');
    wallpaper.setState(state);
  });
  find('reading').onchange = e => wallpaper.setReading(e.target.checked);
  find('gust').onclick = () => wallpaper.gust();
  find('collapse').onclick = () => {
    const compact = find('panel').classList.toggle('compact');
    find('controls').hidden = compact;
    find('collapse').setAttribute('aria-expanded', !compact);
    find('collapse').setAttribute('aria-label', compact ? '展开控制条' : '折叠控制条');
  };
  function updateControls() {
    const debug = find('debug').checked;
    find('gust').disabled = reduced.matches || paused || debug;
    song.disabled = !ready || reduced.matches || paused || debug;
    film.disabled = song.disabled;
    find('pause').disabled = reduced.matches || debug;
    find('notice').hidden = !reduced.matches;
    find('notice').textContent = reduced.matches ? '已跟随系统减少动态效果' : '';
  }
  find('pause').onclick = () => {
    paused = !paused;
    if (paused) wallpaper.pause();
    else wallpaper.resume();
    const b = find('pause');
    b.title = paused ? '继续播放' : '暂停动画';
    b.setAttribute('aria-label', b.title);
    b.querySelector('path').setAttribute('d', paused ? 'M7 4 20 12 7 20Z' : 'M8 5V19 M16 5V19');
    find('debug').disabled = paused;
    updateControls();
  };
  find('debug').onchange = e => {
    wallpaper.setDebug(e.target.checked);
    updateControls();
  };
  reduced.addEventListener('change', updateControls);
  updateControls();
  wallpaper.ready.then(() => {
    ready = true;
    updateControls();
  }).catch(error => {
    find('notice').hidden = false;
    find('notice').textContent = '壁纸载入失败，请检查 assets/elaina-2x.png';
    console.error(error);
  });
})();
