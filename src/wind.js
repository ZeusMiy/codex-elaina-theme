(() => {
  'use strict';
  // Delay, angular frequency and damping ratio for each part of the same gust.
  const tracks = {
    air: [0, 10, 0.83], flowers: [0.08, 9, 0.43], pendant: [0.15, 6, 0.26],
    braid: [0.24, 7, 0.45], hair: [0.32, 6.2, 0.42], cloth: [0.56, 4.5, 0.44]
  };
  window.ElainaWallpaper.createWind = ({ wind }) => {
    const channels = Object.entries(tracks).map(([name, params]) =>
      ({ name, params, pos: 0, velocity: 0 }));
    const values = Object.fromEntries(channels.map(c => [c.name, 0]));
    let pulses = [], time = 0, next = 1.8;
    function gust(manual = true) {
      if (manual) pulses = [];
      pulses.push({ start: time, amplitude: manual ? 1.05 : 0.57 + Math.random() * 0.36 });
      const [lo, hi] = wind.interval;
      next = time + lo + Math.random() * (hi - lo);
    }
    function advance(dt) {
      if (time >= next) gust(false);
      // Small integration steps keep the springs stable across missed frames.
      const steps = Math.max(1, Math.ceil(dt * 120));
      const h = dt / steps;
      for (let step = 0; step < steps; step++) {
        time += h;
        for (const c of channels) {
          const [delay, k, damping] = c.params;
          let force = 0;
          for (const pulse of pulses) {
            const x = (time - pulse.start - delay) / wind.duration;
            if (x > 0 && x < 1) {
              force += pulse.amplitude * Math.sin(Math.PI * x) ** 2 *
                (0.84 + 0.16 * Math.sin(15 * x) + 0.09 * Math.sin(25 * x));
            }
          }
          c.velocity += ((force - c.pos) * k * k - 2 * damping * k * c.velocity) * h;
          c.pos += c.velocity * h;
          values[c.name] = c.pos * wind.strength;
        }
      }
      if (pulses.length && time - pulses[0].start > wind.duration + 1) pulses.shift();
      return values;
    }
    return { gust, advance };
  };
})();
