(() => {
  'use strict';
  const width = 2688, height = 1536;
  // Landmarks measured on the 2x master, stored as fractions of the artwork.
  const point = (x, y) => [x / width, y / height];
  const anchors = {
    leftEye: point(1785.21, 400.73), rightEye: point(1911.38, 401.09),
    leftLash: point(1759, 383), rightLash: point(1922, 383),
    leftGlint: point(1776, 422), rightGlint: point(1904, 422),
    pendant: point(2263, 259), pivot: point(2286, 109),
    bow: point(1810, 697), brooch: point(1881, 879), ruby: point(1889, 841),
    gemLeft: point(1842, 922), gem: point(1876, 951), gemRight: point(1919, 928),
    hair: point(1049.34, 651.46), ribbon: point(1281.32, 562.52),
    braid: point(1416, 565), hem: point(1011.70, 1338.29),
    flowers: point(2486.08, 1387.57), meadow: point(804, 1379),
    // Reflected light in the flowers. The sun itself is outside the frame.
    light: point(2347.87, 1027.88)
  };
  window.ElainaWallpaper = {
    config: {
      // Keep the background responsive while Codex is actively used.  The
      // static 2x artwork remains unchanged; only the animated canvas is
      // capped to one device pixel per CSS pixel.
      width, height, anchors, fps: 24, maxDpr: 1.0,
      wind: { interval: [10, 19], duration: 3.6, strength: 1 },
      blink: { interval: [6.5, 11], close: 0.09, hold: 0.065, open: 0.135 },
      intensity: { hair: 1, cloth: 1, flowers: 1, breath: 1, pendant: 1,
        petals: 0.86, dust: 0.78, rays: 0.85, jewelry: 1, parallax: 1, sky: 1 },
      layers: [
        { count: 9, size: 9, speed: 34, depth: 0.24 },
        { count: 7, size: 17, speed: 62, depth: 0.54 },
        { count: 4, size: 29, speed: 99, depth: 1 }
      ],
      dustCount: 29
    }
  };
})();
