(() => {
  'use strict';

  // Original-image coordinates, above the ridge and left of the hat and hair.
  const flightLeft = 34, flightWidth = 1132;
  const lanes = [
    { delay: 0, y: 243, size: 1.04 },
    { delay: 1.6, y: 339, size: 1.18 },
    { delay: 0.85, y: 285, size: 0.76 },
    { delay: 2.65, y: 181, size: 0.88 },
    { delay: 2.15, y: 392, size: 0.73 }
  ];
  const tau = 2 * Math.PI;
  const random = (min, max) => min + Math.random() * (max - min);
  const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
  const mix = (from, to, amount) => from + (to - from) * amount;
  function ease(value) {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  }

  function makeFlock(time, first) {
    const start = first ? time - 8.2 : time;
    const duration = first ? 11.8 : random(10.4, 13.4);
    const direction = first || Math.random() < 0.65 ? 1 : -1;
    const count = first ? 4 : Math.floor(random(3, 6));
    const birds = lanes.slice(0, count).map(lane => ({
      start: start + lane.delay + random(0, 0.27),
      y: lane.y + random(-14, 14),
      size: lane.size * random(0.9, 1.1),
      phase: random(0, tau),
      cadence: random(1.65, 2.55)
    }));
    const end = Math.max(...birds.map(bird => bird.start)) + duration;
    return { birds, end, duration, direction };
  }

  function wing(g, tip, sweep) {
    g.beginPath();
    g.moveTo(2.8, -0.2);
    g.bezierCurveTo(0.7, tip * 0.34, -2.1, tip * 0.77, sweep, tip);
    g.quadraticCurveTo(sweep + 1.3, tip * 0.7, sweep + 3.4, tip * 0.55);
    g.bezierCurveTo(sweep + 2, tip * 0.69, -6.1, tip * 0.37, -5.3, 1);
    g.closePath();
    g.fill();
  }

  function drawFlock(g, flock, time, air, opacity, gold) {
    const { birds, duration, direction } = flock;
    const paint = `rgb(${Math.round(mix(75, 105, gold))}, ${Math.round(mix(85, 76, gold))}, ${Math.round(mix(110, 94, gold))})`;
    for (const bird of birds) {
      const age = time - bird.start;
      const progress = age / duration;
      if (progress <= 0 || progress >= 1) continue;
      const edge = ease(progress / 0.075) * ease((1 - progress) / 0.09);
      const drift = age * 0.88 + bird.phase;
      const beat = (age / bird.cadence + bird.phase / tau) % 1;
      const burst = ease(beat / 0.085) * ease((0.49 - beat) / 0.11);
      const stroke = Math.sin(beat * tau * 6) * burst;
      const x = flightLeft + flightWidth * (direction > 0 ? progress : 1 - progress) - air * 5;
      const y = bird.y + Math.sin(drift) * 14 + Math.sin(age * 0.42) * 10 - air * 7 + stroke * 2;
      const alpha = g.globalAlpha * opacity * edge * (0.49 + 0.18 * bird.size);

      g.save();
      g.translate(x, y);
      g.scale(direction * bird.size, bird.size);
      g.rotate(Math.cos(drift) * 0.14 + stroke * 0.055);
      g.fillStyle = paint;
      g.globalAlpha = alpha * 0.76;
      wing(g, -12 + stroke * 10, -12 + stroke * 2.5);

      g.globalAlpha = alpha;
      g.beginPath();
      g.moveTo(11.5, -0.7);
      g.quadraticCurveTo(9.6, 0.5, 7.1, 0.4);
      g.bezierCurveTo(4.6, 2.6, 0.1, 3, -5.8, 1.5);
      g.lineTo(-15, 4);
      g.lineTo(-10.3, 0.2);
      g.lineTo(-15.8, -3.5);
      g.lineTo(-6, -1.2);
      g.quadraticCurveTo(0.6, -3.8, 5.2, -2.2);
      g.quadraticCurveTo(7.2, -3.4, 9, -1.3);
      g.closePath();
      g.fill();
      wing(g, 11 + stroke * 13, -13 - stroke * 2.5);
      g.restore();
    }
  }

  function makeMeteor(time) {
    const dx = random(133, 198) * (Math.random() < 0.8 ? -1 : 1);
    const dy = random(53, 91);
    const length = Math.hypot(dx, dy);
    return {
      time, duration: random(0.67, 1.02), x: random(485, 955), y: random(65, 260),
      dx, dy, nx: -dy / length, ny: dx / length, trail: random(0.29, 0.43)
    };
  }

  function drawMeteor(g, meteor, time, opacity) {
    const { x, y, dx, dy, nx, ny, duration, trail } = meteor;
    const progress = (time - meteor.time) / duration;
    if (progress <= 0 || progress >= 1) return;
    const tail = Math.max(0, progress - trail);
    const tx = x + dx * tail, ty = y + dy * tail;
    const hx = x + dx * progress, hy = y + dy * progress;
    const paint = g.createLinearGradient(tx, ty, hx, hy);
    paint.addColorStop(0, 'rgba(164, 191, 240, 0)');
    paint.addColorStop(0.64, 'rgba(191, 213, 250, 0.45)');
    paint.addColorStop(1, '#fff5e6');

    g.save();
    g.globalAlpha *= opacity * ease(progress / 0.19) * ease((1 - progress) / 0.62);
    g.fillStyle = paint;
    g.beginPath();
    g.moveTo(tx, ty);
    g.lineTo(hx + nx * 1.3, hy + ny * 1.3);
    g.quadraticCurveTo(hx + dx * 0.014, hy + dy * 0.014, hx - nx * 1.3, hy - ny * 1.3);
    g.closePath();
    g.fill();
    g.restore();
  }

  window.ElainaWallpaper.createSky = (config = {}) => {
    const intensity = clamp(config.intensity?.sky ?? 1);
    let night, gold = 0;
    let flock, nextFlight, meteor, nextMeteor;

    function draw(g, { time, dt, scene, wind, still }) {
      const blend = still || night === undefined ? 1 : 1 - Math.exp(-dt * 3.1);
      night = mix(night ?? 0, Number(scene === 'night'), blend);
      gold = mix(gold, Number(scene === 'dusk'), blend);
      if (still || !intensity) return;

      if (night < 0.995) {
        if (flock && time >= flock.end) flock = undefined;
        if (scene !== 'night' && (nextFlight === undefined || time >= nextFlight)) {
          flock = makeFlock(time, nextFlight === undefined);
          nextFlight = flock.end + random(7, 14);
        }
        if (flock) drawFlock(g, flock, time, clamp(wind?.air ?? 0, -1, 1), intensity * (1 - night), gold);
      } else {
        flock = nextFlight = undefined;
      }

      if (night > 0.005) {
        if (meteor && time >= meteor.time + meteor.duration) meteor = undefined;
        if (scene === 'night') {
          nextMeteor ??= time + random(1.6, 3);
          if (time >= nextMeteor) {
            meteor = makeMeteor(time);
            nextMeteor = time + meteor.duration + random(12, 23);
          }
        }
        if (meteor) drawMeteor(g, meteor, time, intensity * night);
      } else {
        meteor = nextMeteor = undefined;
      }
    }

    return { draw };
  };
})();
