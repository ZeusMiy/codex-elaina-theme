(() => {
  'use strict';
  const tau = Math.PI * 2;
  const colors = ['#fffcf5', '#ffdce9', '#fff4bc'];
  function petalSprite(color) {
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 112;
    const g = sprite.getContext('2d');
    const paint = g.createLinearGradient(28, 25, 64, 80);
    paint.addColorStop(0, '#fff');
    paint.addColorStop(0.52, color);
    paint.addColorStop(1, color + '56');
    g.fillStyle = paint;
    g.shadowColor = color;
    g.shadowBlur = 9;
    g.fill(new Path2D('M14 60 Q25 27 72 34 Q97 37 94 52 Q91 67 72 66 Q43 60 14 60'));
    g.shadowBlur = 0;
    g.fillStyle = '#ffffff88';
    g.fill(new Path2D('M17 58 Q49 41 82 51 Q59 45 17 58'));
    return sprite;
  }

  window.ElainaWallpaper.createParticles = config => {
    const { width, height, layers, intensity, dustCount } = config;
    const sprites = colors.map(petalSprite);
    const random = Math.random;
    const items = [];
    function seed(layer, dust) {
      const index = Math.floor(random() * sprites.length);
      items.push({
        dust, index, depth: layer.depth, phase: random() * tau,
        x: random() * width, y: random() * height,
        speed: layer.speed * (0.72 + random() * 0.54),
        radius: layer.size * (0.65 + random() * 0.65)
      });
    }
    for (const layer of layers) for (let i = 0; i < layer.count; i++) seed(layer, false);
    for (let i = 0; i < dustCount; i++) seed({ depth: random(), speed: 24, size: 3 }, true);

    function draw(g, t, dt, wind, pointer) {
      for (const p of items) {
        const wave = t * (0.74 + p.depth * 0.62) + p.phase;
        p.x -= dt * p.speed * (1 + wind.air * 1.6 + 0.18 * Math.cos(wave));
        p.y += dt * p.speed * ((p.dust ? -0.32 : 0.36) + 0.45 * Math.sin(wave) - wind.air * 0.3);
        if (p.x < -60) p.x += width + 120;
        if (p.y > height + 60) p.y -= height + 120;
        if (p.y < -60) p.y += height + 120;
        const offset = intensity.parallax * p.depth * 14;
        const x = p.x + pointer.x * offset, y = p.y + pointer.y * offset;
        // Leave the eyes and mouth clear even during a gust.
        const distance = Math.hypot((x - 1845) / 212, (y - 421) / 170);
        const fade = Math.min(1, Math.max(0, (distance - 0.87) * 3));
        if (!fade) continue;
        g.save();
        g.translate(x, y);
        if (p.dust) {
          const power = (0.5 + 0.5 * Math.sin(wave * 1.83)) ** 2;
          g.globalAlpha = fade * intensity.dust * (0.1 + power * 0.9);
          g.fillStyle = ['#fff1b7', '#f2dbff', '#fffcf3'][p.index];
          g.beginPath();
          g.arc(0, 0, p.radius * 0.62, 0, tau);
          g.fill();
          if (power > 0.55) {
            g.scale(p.radius * power, p.radius * power);
            g.fill(window.ElainaWallpaper.spark);
          }
        } else {
          g.globalAlpha = fade * intensity.petals * (0.5 + p.depth * 0.45);
          g.rotate(-0.42 + Math.sin(wave) * 0.92 + 0.25 * Math.sin(2 * wave));
          g.scale(1, 0.12 + 0.88 * Math.abs(Math.cos(1.36 * wave)));
          const size = p.radius * 1.5;
          g.drawImage(sprites[p.index], -size, -size, size * 2, size * 2);
        }
        g.restore();
      }
    }
    return { draw };
  };
})();
