(() => {
  'use strict';
  const api = window.ElainaWallpaper;
  const tau = Math.PI * 2;
  const spark = api.spark = new Path2D('M0 -2 Q.12 -.13 1.35 0 Q.12 .13 0 2 Q-.12 .13 -1.35 0 Q-.12 -.13 0 -2');
  function star(g, x, y, radius, alpha, color = '#fffce1', angle = 0) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.scale(radius, radius);
    g.globalAlpha = Math.min(1, alpha);
    g.fillStyle = color;
    g.fill(spark);
    g.restore();
  }
  function glow(g, x, y, radius, color, alpha) {
    g.save();
    const fill = g.createRadialGradient(x, y, 0, x, y, radius);
    fill.addColorStop(0, color);
    fill.addColorStop(1, color + '00');
    g.fillStyle = fill;
    g.globalAlpha = Math.min(1, alpha);
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    g.restore();
  }

  function seal(g, t, power) {
    g.save();
    g.rotate(t * 0.33);
    g.globalAlpha = 0.54 * power;
    g.strokeStyle = '#fff1b7';
    g.lineWidth = 1.55;
    for (const r of [74, 85]) {
      g.beginPath();
      g.arc(0, 0, r, 0, tau);
      g.stroke();
    }
    for (let i = 0; i < 12; i++) {
      g.rotate(tau / 12);
      g.beginPath();
      g.moveTo(0, 74);
      g.lineTo(0, 79);
      if (i % 2 === 0) {
        g.lineTo(4, 85);
        g.lineTo(0, 93);
        g.lineTo(-4, 85);
        g.lineTo(0, 79);
      }
      g.stroke();
      if (i % 4 === 0) star(g, 0, 85, 5, 0.9 * power);
    }
    g.restore();
  }
  api.createLighting = (root, config) => {
    const { width, height, intensity } = config;
    const points = Object.fromEntries(Object.entries(config.anchors)
      .map(([key, [u, v]]) => [key, [u * width, v * height]]));
    const { pendant, pivot, brooch, ruby, light } = points;
    const dusk = root.querySelector('.ew-dusk'), night = root.querySelector('.ew-night');
    const sun = root.querySelector('.ew-sun');
    const sky = Array.from({ length: 90}, (_, i) => ({
      x: (i * 173.43 + 67 * Math.cos(i * 2.3) + 70) % 1210,
      y: (i * 233.7 + 93 * Math.sin(i * 1.3) + 95) % 525,
      size: 0.5 + (i % 5) * 0.38
    }));
    let gold = 0, blue = 0, typing = 0, spinning = 0;
    function draw(g, frame, pose) {
      const { time: t, dt, state, scene, sinceState, still, wind } = frame;
      const blend = still ? 1 : 1 - Math.exp(-dt * 3.1);
      gold += (Number(scene === 'dusk') - gold) * blend;
      blue += (Number(scene === 'night') - blue) * blend;
      dusk.style.opacity = gold;
      night.style.opacity = blue;
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.68);
      sun.style.opacity = intensity.rays * (1 - blue * 0.88) * (0.48 + pulse * 0.28 + wind.air * 0.14);
      sun.style.transform = 'translateX(' + (pulse * 0.48 + wind.air * 0.42) + '%)';
      glow(g, ...light, 392, '#fff5ae', 0.13 * (1 - blue) * (pulse + 0.45));
      if (blue > 0.01) {
        for (const p of sky) {
          const power = blue * (0.58 + 0.28 * Math.sin(t + p.x)) * Math.min(1, (565 - p.y) / 195);
          star(g, p.x, p.y, p.size, power, '#ecf3ff');
        }
      }

      const response = still ? 1 : 1 - Math.exp(-dt * 7);
      typing += (Number(state === 'typing') - typing) * response;
      spinning += (Number(state === 'generating') - spinning) * response;
      const done = state === 'done' && !still ? sinceState : Infinity;
      const flash = done < 1.6 ? Math.sin(Math.PI * (done / 1.6) ** 0.48) ** 3 : 0;
      const glint = Math.max(0, Math.cos(t * 0.53 - 2.6)) ** 55;
      const [px, py] = pendant;
      const project = pose.project ?? ((x,y) => [x,y]);
      const [sx,sy] = project(px - (py - pivot[1]) * pose.angle, py + (px - pivot[0]) * pose.angle);
      const warmth = 0.1 + typing * (0.55 + 0.18 * Math.sin(3.3 * t));
      glow(g, sx, sy, 76, '#ffd15a', warmth);
      star(g, sx, sy, 4 + warmth * 14, warmth, '#fffce5', pose.angle);
      for (const side of ['left', 'right']) {
        const power = (0.17 + 0.13 * Math.sin(t * 1.49)) * (1 - pose.closure) ** 3;
        if (power < 0.001) continue;
        star(g, ...project(...points[side + 'Glint']), 2.2, power, '#f9edff');
        glow(g, ...project(...points[side + 'Lash']), 9, '#ffd4e4', power * 0.35);
        glow(g, ...project(...points[side + 'Eye']), 17, '#ccaeff', power * 0.24);
      }
      g.save();
      g.translate(-0.08 * pose.breath, -pose.breath);
      for (const key of ['gemLeft', 'gem', 'gemRight']) {
        glow(g, ...points[key], 21, '#7dcfff', 0.16 + 0.12 * pulse + 0.52 * flash);
      }
      const gain = intensity.jewelry;
      glow(g, ...ruby, 49, '#ffb465', gain * (0.16 + 0.28 * glint));
      g.translate(...brooch);
      if (spinning > 0.012) seal(g, t, spinning * gain);
      const sweep = Math.sin(t * 0.53 - 2.6) * 106;
      star(g, 32 + sweep, -28 + sweep * 0.5, 12, glint * gain, '#fffee5', 0.24);
      if (done < 1.9) {
        glow(g, 0, 0, 110, '#ffdf8c', flash * 0.55 * gain);
        star(g, 0, 0, 31 * flash, gain * flash, '#fffde0', 0.16 + done * 0.4);
        const u = done / 1.9;
        for (let i = 0; i < 21; i++) {
          const a = i * 2.4, r = 30 + (80 + i % 5 * 19) * (1 - (1 - u) ** 3);
          star(g, r * Math.cos(a) - u * 42, r * Math.sin(a) - u * 30,
            2 + i % 5, gain * Math.sin(u * Math.PI) ** 2, i % 2 ? '#ffe59e' : '#e4daff', a);
        }
      }
      g.restore();
    }
    return { draw };
  };
})();
