(() => {
  'use strict';
  // Local drawing grid: 3 units per master pixel, origin (1650, 310).
  // Keep the two strands crossing the upper lashes in front of the eyelids.
  const eyes = [
    {
      outline: new Path2D('M215 273 Q243 254 250 210 L300 150 Q363 155 418 187 L471 282 L481 306 Q442 437 310 389 Q290 308 260 282Z'),
      lock: new Path2D('M367 140 L385 140 L402 233 L394 243 L386 223Z'),
      skin: ['#f1ceba', '#e3cabc'], blush: [363, 296],
      open: [211,270, 303,231, 364,130, 472,294],
      shut: [213,265, 300,311, 347,356, 463,321],
      edge: [243,261, 301,323, 371,377, 465,321]
    },
    {
      outline: new Path2D('M619 234 Q678 136 740 144 L847 169 Q887 247 969 290 L931 293 Q861 412 817 411 L680 390 L647 321Z'),
      lock: new Path2D('M716 140 L731 140 L730 169 L716 169Z'),
      skin: ['#e1cbbe', '#ecc2aa'], blush: [805, 310],
      open: [964,289, 854,261, 805,140, 655,294],
      shut: [967,285, 877,341, 779,369, 672,322],
      edge: [934,280, 854,371, 742,385, 674,332]
    }
  ];
  const clamp = n => Math.max(0, Math.min(1, n));
  const fringe = new Path2D('M717 164 L730 164 Q727 204 714 240 Q719 201 717 164');
  function fill(g, path, paint) {
    g.fillStyle = paint;
    g.fill(path);
  }
  // Prepaint the soft eyelid colours once, feathering into the original cheeks.
  function makeLids() {
    const sheet = document.createElement('canvas');
    sheet.width = 820;
    sheet.height = 330;
    const g = sheet.getContext('2d');
    g.translate(-180,-110);
    for (const eye of eyes) {
      const [cx,cy] = eye.blush;
      const skin = g.createLinearGradient(cx-119,0,cx+118,0);
      skin.addColorStop(0, eye.skin[0]);
      skin.addColorStop(1, eye.skin[1]);
      g.filter = 'blur(6px)';
      fill(g, eye.outline, skin);
      g.filter = 'none';
      g.globalCompositeOperation = 'source-atop';
      const tint = g.createRadialGradient(cx, cy, 8, cx, cy, 132);
      tint.addColorStop(0, '#f38b7457');
      tint.addColorStop(1, '#e8827400');
      g.fillStyle = tint;
      g.fillRect(cx-145,cy-144,290,288);
      g.globalCompositeOperation = 'source-over';
    }
    return sheet;
  }

  function eyelid(g, image, eye, amount) {
    const [x,y,a,b,c,d,u,v] = eye.open.map((start, i) => start + (eye.shut[i] - start) * amount);
    const side = Math.sign(u - x);
    g.save();
    // Reveal the iris through a closing aperture, without scaling any face pixels.
    if (amount < 0.96) {
      const rim = eye.edge.map((start, i) => start + (eye.shut[i] - start) * amount ** 4);
      g.save();
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(a,b,c,d,u,v);
      g.lineTo(rim[6],rim[7]);
      g.bezierCurveTo(rim[4],rim[5],rim[2],rim[3],rim[0],rim[1]);
      g.closePath();
      g.clip();
      g.drawImage(image, 1650,310,380,250, 0,0,1140,750);
      g.restore();
    }
    // Warm, tapered lashes and a very light fold above the moving lid.
    const liner = g.createLinearGradient(x, y, u, v);
    liner.addColorStop(0, '#783c29');
    liner.addColorStop(0.45, '#351f27');
    liner.addColorStop(1, '#93462d');
    g.beginPath();
    g.moveTo(x,y);
    g.bezierCurveTo(a,b-20,c,d-12,u,v);
    g.bezierCurveTo(c,d+5,a,b+22,x,y);
    g.fillStyle = liner;
    g.fill();
    for (const t of [0.19, 0.29, 0.40]) {
      const n = 1-t;
      const at = (p,q,r,s) => n**3*p + 3*n*n*t*q + 3*n*t*t*r + t**3*s;
      const px = at(x,a,c,u), py = at(y,b,d,v);
      g.beginPath();
      g.moveTo(px+side*9,py);
      g.quadraticCurveTo(px-side*12,py+7,px-side*25,py+amount*37-14);
      g.quadraticCurveTo(px-side*9,py+3,px-side*9,py-6);
      g.fill();
    }
    g.beginPath();
    g.moveTo(x + side*48,y-24);
    g.quadraticCurveTo((a+c)/2, (b+d)/2-46, u-side*14,v-20);
    g.strokeStyle = '#a34b384f';
    g.lineWidth = 3;
    g.stroke();
    g.clip(eye.lock);
    g.drawImage(image, 1650,310,380,250, 0,0,1140,750);
    g.restore();
    if (side < 0) {
      fill(g, fringe, '#655d68');
      g.fillStyle = '#b9afb1';
      g.beginPath();
      g.moveTo(720,163);
      g.lineTo(727,163);
      g.lineTo(717,227);
      g.fill();
    }
  }

  function singing(g, opening, round) {
    const h = opening * 63, w = 67 - round * 23;
    const bg = g.createLinearGradient(0,509,0,585);
    bg.addColorStop(0, '#e4cdbf');
    bg.addColorStop(1, '#e9cfbf');
    g.fillStyle = bg;
    g.fillRect(488,510,159,58);
    g.translate(566,529);
    const mouth = new Path2D();
    mouth.moveTo(-w,1);
    mouth.quadraticCurveTo(0, 34 - h * 0.5, w,-5);
    mouth.bezierCurveTo(w*0.55,27+h, -w*0.5,27+h,-w,1);
    fill(g, mouth, '#8d3e43');
    g.save();
    g.clip(mouth);
    g.fillStyle = '#e68a81';
    g.beginPath();
    g.ellipse(0, 28 + h*0.68, w*0.86, h*0.46, 0, 0, Math.PI*2);
    g.fill();
    g.restore();
    g.strokeStyle = '#813736';
    g.lineWidth = 3;
    g.stroke(mouth);
    g.fillStyle = '#fff1df';
    g.beginPath();
    g.ellipse(-5, 28 + h*0.76, 10, 2.7, -0.1, 0, Math.PI*2);
    g.fill();
  }

  window.ElainaWallpaper.createFace = (image, blink) => {
    const { close, hold, open, interval } = blink;
    const lids = makeLids();
    let next = 3.1 + Math.random() * 1.8;
    function closure(time, song) {
      if (song) {
        next = time + interval[0];
        return song.eyes;
      }
      const age = time - next;
      if (age < 0) return 0;
      if (age >= close + hold + open) {
        next = time + interval[0] + Math.random() * (interval[1] - interval[0]);
        return 0;
      }
      const f = clamp(Math.min(age / close, (close + hold + open - age) / open));
      return f * f * (3 - 2 * f);
    }
    function draw(g, amount, song) {
      g.save();
      g.translate(1650,310);
      g.scale(1/3,1/3);
      if (amount > 0.015) {
        g.globalAlpha = Math.min(1, amount * 4);
        g.drawImage(lids,180,110);
        for (const eye of eyes) eyelid(g, image, eye, amount);
        g.globalAlpha = 1;
      }
      if (song?.opening > 0.02) singing(g, song.opening, song.round);
      g.restore();
    }
    return { closure, draw };
  };
})();
