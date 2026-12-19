(() => {
  'use strict';
  const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
  function smooth(t) {
    const v = Math.max(0, Math.min(1, t));
    return v * v * (3 - 2 * v);
  }

  function layer(parent, config, box, name) {
    const [x,y,w,h] = box;
    const tile = canvas(w,h);
    tile.className = 'ew-' + name;
    Object.assign(tile.style, {
      left: 100*x/config.width + '%', top: 100*y/config.height + '%',
      width: 100*w/config.width + '%', height: 100*h/config.height + '%'
    });
    parent.append(tile);
    return tile;
  }

  // Anchor at the neck and waist. The collar leads the outward shoulder movement.
  function torso(parent, image, config) {
    const box = [1180,510,1192,856];
    const [x,y,w,h] = box;
    const tile = layer(parent, config, box, 'breath');
    const g = tile.getContext('2d');
    const mask = canvas(w,h), m = mask.getContext('2d');
    m.filter = 'blur(13px)';
    m.fill(new Path2D('M320 24 H949 L1138 521 L1160 806 H208 L36 474 L66 256 Z'));
    const weight = y => smooth((y-520)/225) * smooth((1340-y)/365);
    const rows = [];
    for (let j=0; j<h; j+=8) rows.push([j, weight(y+j), weight(y+j+8)]);
    function draw(breath) {
      g.clearRect(0,0,w,h);
      for (const [j, from, to] of rows) {
        const dy = from * breath, spread = dy * 0.39;
        g.drawImage(image, x+spread+dy*0.15, y+j+dy, w-2*spread, 8+(to-from)*breath, 0,j,w,8);
      }
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(mask,0,0);
      g.globalCompositeOperation = 'source-over';
    }
    return { tile, draw, box };
  }

  // The tilt tapers to zero at the shoulders. The arm has its own coordinate
  // system in front of the hair and is independent of head motion.
  function sway(parent, image, config, layers) {
    const x = 1052, w = 1560, h = 784, pad = 52;
    const tile = layer(parent, config, [x,0,w,h], 'sway');
    const g = tile.getContext('2d');
    const buffer = canvas(w,h+pad), b = buffer.getContext('2d');
    const arm = window.ElainaWallpaper.createConductor(
      layer(parent, config, [280,0,1540,1220], 'arm'), image);
    const edge = g.createLinearGradient(0,0,w,0);
    for (const [t,c] of [[0,'transparent'],[0.07,'black'],[0.95,'black'],[1,'transparent']]) {
      edge.addColorStop(t,c);
    }
    function draw(song, drawWand) {
      const display = song ? 'block' : 'none';
      if (tile.style.display !== display) tile.style.display = display;
      arm.draw(song, drawWand);
      if (!song) return;
      const { roll, bob } = song;
      const shift = u => (u-1840)*roll + bob;
      const project = (u,v) => {
        const px = u+(h-v)*roll;
        return [px,v+shift(px)*(1-v/h)];
      };
      b.setTransform(1,0,-roll,1,h*roll-x,pad);
      b.drawImage(image,0,0);
      for (const [source,left,top] of layers) b.drawImage(source,left,top);
      arm.underpaint(b, song.pose);
      // Extend the cropped top of the hat without exposing a transparent seam.
      b.scale(1,-1);
      b.drawImage(image,0,0,config.width,pad,0,0,config.width,pad);
      g.clearRect(0,0,w,h);
      for (let i=0; i<w; i+=3) {
        const offset = shift(x+i+1.5);
        const sy = pad - offset*h/(h-offset);
        g.drawImage(buffer,i,sy,3,h+pad-sy,i,0,3,h);
      }
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = edge;
      g.fillRect(0,0,w,h);
      g.globalCompositeOperation = 'source-over';
      return project;
    }
    return { draw };
  }

  // Sample the original, never the last frame. The opaque mask interior covers
  // both the moving contour and its original position. Only the margins fade.
  function patch(parent, image, config, box, path, feather) {
    const [x, y, w, h] = box;
    const tile = layer(parent, config, box, 'wind'), mask = canvas(w, h), buffer = canvas(w, h);
    const ctx = tile.getContext('2d'), mid = buffer.getContext('2d');
    const m = mask.getContext('2d');
    m.translate(-x, -y);
    m.filter = 'blur(' + feather + 'px)';
    m.fill(new Path2D(path));
    // Two passes keep destination edges integral and sample at fractional offsets.
    function draw(dx, dy, step = 4) {
      mid.clearRect(0, 0, w, h);
      for (let j = 0; j < h; j += step) {
        const span = Math.min(step, h - j);
        mid.drawImage(image, x - dx(y + j + span / 2), y + j, w, span, 0, j, w, span);
      }
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < w; i += step) {
        const span = Math.min(step, w - i);
        ctx.drawImage(buffer, i, -dy(x + i + span / 2), span, h, i, 0, span, h);
      }
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(mask, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
    }
    draw.tile = tile;
    return draw;
  }

  window.ElainaWallpaper.createCharacter = (parent, image, config) => {
    const gain = config.intensity;
    const add = (...args) => patch(parent, image, config, ...args);
    const hair = add([935, 440, 605, 545],
      'M980 555 Q1120 430 1230 496 L1490 490 L1495 601 Q1370 677 1240 817 L1244 948 L1083 875 L965 708Z', 12);
    const cape = add([884, 1080, 484, 446],
      'M931 1242 L1275 1130 L1316 1190 L1240 1348 L1142 1466 L956 1470Z', 22);
    const body = torso(parent, image, config);
    const ornament = add([2180, 100, 168, 252],
      'M2273 131 L2306 132 L2313 298 L2295 322 L2210 322 L2208 201Z', 5);
    const leftField = add([210, 1190, 816, 346],
      'M254 1260 L757 1275 L958 1238 L966 1410 L824 1499 L283 1492Z', 19);
    const rightField = add([2328, 1040, 360, 496],
      'M2376 1412 L2510 1172 L2688 1068 V1490 H2397Z', 16);

    const face = window.ElainaWallpaper.createFace(image, config.blink);
    const expression = layer(parent, config, [1700,350,290,169], 'face');
    const f = expression.getContext('2d');
    f.translate(-1700,-350);
    let tilt, faceVisible = false;
    function draw(t, wind, song, drawWand) {
      const phase = (0.13 + t/5.25 + 0.021*Math.sin(t*0.73)) % 1;
      const inhale = phase < 0.41 ? phase/0.41 : (1-phase)/0.59;
      const breath = gain.breath * 6.9 * (smooth(inhale)*2 - 1);
      const flow = gain.hair * (wind.hair + 0.125 * Math.sin(t * 1.37));
      const braid = gain.hair * (wind.braid + 0.10 * Math.sin(t * 1.4 + 0.6));
      const cloth = gain.cloth * (wind.cloth + 0.1 * Math.sin(t * 1.12));
      const angle = gain.pendant * (0.062 * wind.pendant + 0.012 * Math.sin(t * 1.77));
      const grass = gain.flowers * (wind.flowers + 0.12 * Math.sin(t * 1.65));

      hair(y => {
        const loose = smooth((y - 570) / 90);
        return -(braid * (1 - loose) * 4.8 + flow * loose * 9.2) * smooth((943 - y) / 206);
      }, x => {
        const tip = smooth((1490 - x) / 425);
        return -tip * (9.6 * flow + 2.3 * Math.sin(t * 1.65 + x / 65))
          - 3.5 * braid * Math.exp(-((x - 1290) ** 2) / 6300);
      });
      cape(y => -5.6 * cloth * smooth((y - 1110) / 270),
        x => -9 * cloth * smooth((1320 - x) / 300) + 0.7 * Math.sin(t * 1.2 + x / 96));
      body.draw(breath);
      ornament(y => -(y - 109) * angle, x => (x - 2286) * angle, 2);
      leftField(y => -6.2 * grass * smooth((1515 - y) / 245),
        x => 1.7 * grass * Math.sin(x / 42 + t), 6);
      rightField(y => -7.5 * grass * smooth((1525 - y) / 310),
        x => 2 * grass * Math.sin(x / 38 + t - 0.5), 5);
      const closure = face.closure(t, song);
      if (faceVisible) f.clearRect(1700,350,290,169);
      faceVisible = Boolean(closure || song?.opening);
      if (faceVisible) face.draw(f, closure, song);
      if (song && !tilt) {
        tilt = sway(parent, image, config, [
          [hair.tile,935,440], [body.tile, ...body.box.slice(0,2)],
          [ornament.tile,2180,100], [expression,1700,350]
        ]);
      }
      const project = tilt?.draw(song, drawWand);
      return { breath, angle, closure, project };
    }
    return { draw };
  };
})();
