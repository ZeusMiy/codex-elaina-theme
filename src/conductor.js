(() => {
  'use strict';
  const api = window.ElainaWallpaper;
  const clamp = x => Math.max(0, Math.min(1,x));
  const smooth = v => { const x = clamp(v); return x*x*(3-2*x); };
  const mix = (a,b,t) => a+(b-a)*t;
  // One conducting phrase lasts six beats. The sleeve follows the elbow,
  // the wrist follows the forearm, and only the wrist can turn the baton.
  // Phase, elbow x/y, forearm angle from vertical, foreshortened reach, wrist.
  const keys = [
    [0,    1368,762, 0.02, 313, 0.46],
    [0.76, 1408,840,-0.44, 244, 0.09],
    [1.35, 1428,887,-0.21, 180,-0.41],
    [2.10, 1360,839,-0.59, 215,-0.24],
    [3.02, 1258,732,-1.24, 294, 0.15],
    [3.65, 1236,716,-1.04, 302,-0.13],
    [4.42, 1265,664,-0.43, 291, 0.13],
    [5.22, 1322,691, 0.04, 287, 0.53],
    [6,    1368,762, 0.02, 313, 0.46]
  ];
  function channel(beat, field) {
    const p = (beat%6+6)%6;
    const i = keys.findIndex(k => k[0]>p)-1;
    const a = keys[i], b = keys[i+1];
    const l = keys[i-1] || keys[keys.length-2], r = keys[i+2] || keys[1];
    const span = b[0]-a[0], u = (p-a[0])/span;
    const da = (b[field]-l[field])*span/(b[0]-l[0]+(i===0 ? 6 : 0));
    const db = (r[field]-a[field])*span/(r[0]-a[0]+(i===keys.length-2 ? 6 : 0));
    return mix(a[field],b[field],smooth(u)) + u*(1-u)*((1-u)*da-u*db);
  }
  api.conduct = function conduct(t, beat, duration) {
    const phase = (t-0.46)/beat;
    const appear = smooth(t/0.21) * smooth((duration-t)/0.23);
    const move = smooth((t-0.12)/0.49) * smooth((duration-t-0.14)/0.65);
    const variation = Math.sin(phase*Math.PI/6);
    const ex = mix(1422, channel(phase,1)+variation*14, move);
    const ey = mix(791, channel(phase,2)+variation*18, move);
    const arm = mix(0.59,channel(phase-0.12,3),move);
    const reach = mix(281,channel(phase-0.10,4),move);
    const wx = ex + Math.sin(arm)*reach, wy = ey - Math.cos(arm)*reach;
    const angle = mix(0.32,channel(phase-0.23,5)+variation*0.055,move);
    const cuff = mix(0.44,0.57 + channel(phase-0.43,3)*0.75,move);
    // The palm centre is fixed relative to the wrist in the hand's local axes.
    const gx = wx + 64*Math.sin(angle)-24*Math.cos(angle);
    const gy = wy - 64*Math.cos(angle)-24*Math.sin(angle);
    return { ex,ey,wx,wy,gx,gy,angle,cuff,appear,move,arm };
  };

  const outline = '#382c3d';
  function shade(g, x0,y0,x1,y1,...colors) {
    const gradient = g.createLinearGradient(x0,y0,x1,y1);
    colors.forEach((color,i) => gradient.addColorStop(i/(colors.length-1),color));
    return gradient;
  }
  function path(g, d, color, stroke, width=2) {
    const p = typeof d==='string' ? new Path2D(d) : d;
    if (color) { g.fillStyle=color; g.fill(p); }
    if (stroke) { g.strokeStyle=stroke; g.lineWidth=width; g.stroke(p); }
  }
  // Paint only the background revealed when the hand leaves the hair. Cache
  // this once, then let the bangs and braid follow the head, not the wrist.
  function makePlate(image) {
    const sheet = document.createElement('canvas');
    sheet.width=540; sheet.height=710;
    const g=sheet.getContext('2d');
    g.translate(-1220,-385);
    g.save();
    g.clip(new Path2D('M1490 545 Q1572 496 1615 447 L1640 425 L1702 420 L1722 480 L1715 516 L1682 562 L1624 639 L1558 754 L1248 870 L1269 798 L1457 616Z'));
    g.drawImage(image,1210,295,233,168,1487,407,233,168);
    // Pale locks between the cheek and the mantle.
    path(g,'M1705 388 Q1605 503 1460 575 L1340 704 L1550 720 L1709 553 L1740 417Z',
      shade(g,1515,545,1645,628,'#9794a5','#e8e7fa','#fcfaff','#a598a0'));
    path(g,'M1722 408 Q1646 532 1507 608 Q1661 555 1717 498 L1730 470Z','#fff9fc','#958492',1.6);
    path(g,'M1705 413 Q1642 558 1522 578 Q1655 546 1691 406Z','#aaa3b2');
    path(g,'M1656 426 Q1630 509 1492 568 Q1604 537 1656 426Z','#f6f4ff');
    path(g,'M1660 425 Q1647 501 1558 557 L1502 550 Q1600 494 1660 425Z',
      shade(g,1550,495,1597,544,'#9c96a6','#fdf9ff','#a7a5bc'),'#948592',1.1);
    path(g,'M1502 550 Q1545 586 1568 540 Q1543 526 1502 550Z','#b4b2c7','#818297',1.5);
    path(g,'M1503 553 Q1549 564 1565 542 Q1554 577 1503 553Z','#f6f7ff');
    path(g,'M1432 622 Q1582 590 1655 522 Q1584 634 1498 667Z','#e7e6fa');
    g.restore();
    // Replace the former cuff with a continuation of the valley. Keep the
    // right edge on the dark cape and soften the joins on the sunlit hill.
    g.save();
    const meadow = new Path2D('M1254 821 Q1272 779 1360 721 L1605 598 L1597 930 Q1583 1028 1521 1056 Q1465 1078 1386 1042 L1291 956 Q1240 904 1254 821');
    const field = shade(g,1413,750,1430,1060,'#b9bec6','#c1c9bb','#d1d4ae','#e8dfa7');
    g.filter='blur(15px)';
    path(g,meadow,field,field,31);
    g.filter='none';
    path(g,meadow,field);
    g.clip(meadow);
    g.globalAlpha=0.34;
    g.drawImage(image,876,965,301,116,1210,819,422,301);
    g.restore();

    // Long, overlapping locks continue the braid across the space that was
    // hidden by the hand. Taper their ends, including at the bottom of a lift.
    const silver=shade(g,1420,584,1576,754,'#fdfbff','#bfbccc','#9d9dae','#e1e4f7','#fffaff');
    path(g,'M1707 456 C1684 579 1500 582 1410 666 C1304 765 1266 825 1226 838 C1270 887 1432 805 1488 746 Q1420 873 1268 906 C1396 939 1562 802 1626 628 L1713 502Z',silver,'#a8a1af',1.6);
    path(g,'M1693 470 C1608 618 1405 539 1329 750 C1409 628 1593 643 1693 470Z',
      shade(g,1456,593,1489,669,'#c8c8d9','#fffaff','#eceafb'),'#c9b9c0',1.6);
    path(g,'M1600 572 C1458 626 1401 615 1345 725 Q1397 653 1481 641Z','#fdfcff');
    path(g,'M1649 543 C1564 671 1420 618 1307 784 Q1400 699 1477 688 Q1596 632 1649 543Z','#f9f9ff','#b0a5af',1.2);
    path(g,'M1566 635 C1477 727 1292 856 1228 840 Q1339 886 1566 635Z','#f5f4ff');
    path(g,'M1599 597 Q1540 748 1330 832 Q1542 702 1599 597Z','#faf8ff');
    path(g,'M1527 727 Q1368 906 1240 898 Q1381 952 1527 727Z','#f7f7ff','#c2bfce',1);
    path(g,'M1419 809 Q1270 999 1220 898 Q1293 1065 1469 809Z','#cbcbdb');
    path(g,'M1396 855 Q1281 984 1220 898 Q1278 998 1396 855Z','#fafaff');
    // Hair in front of the cheek retains its original outlines.
    for(const lock of [
      'M1615 383 Q1606 493 1638 471 Q1606 493 1608 438 L1611 385Z',
      'M1658 389 Q1646 436 1655 468 Q1650 429 1661 387Z',
      'M1674 395 Q1662 459 1693 507 Q1677 448 1684 396Z',
      'M1691 405 Q1680 465 1708 498 L1723 487 Q1702 466 1700 406Z'
    ]) path(g,lock,'#faf6fa','#7c6974',1.4);
    // Dark under-sleeve at the shoulder, tucked under the front lock.
    path(g,'M1599 703 C1579 811 1594 993 1483 1094 Q1554 1048 1591 975 L1610 892 L1636 721Z',
      shade(g,1520,756,1610,930,'#95828a','#484155','#221e33'),outline,2);
    path(g,'M1603 874 Q1532 1065 1479 1095 L1522 1095 Q1603 998 1615 883Z',
      shade(g,1530,1062,1556,1085,'#221e33','#3c3547','#241c31'));
    path(g,'M1596 913 Q1572 1017 1490 1092 Q1589 1010 1596 913Z','#191526');
    return sheet;
  }

  function sleeve(g,p) {
    const { ex:x,ey:y }=p;
    const bottom=y+188;
    path(g,`M1641 725 Q1630 626 1586 624 C1530 622 ${x+110} ${y-112} ${x-106} ${y-78}
      C${x-198} ${y-38} ${x-197} ${y+77} ${x-103} ${y+137}
      Q${x-30} ${bottom+70} ${x+94} ${bottom+21}
      C${x+178} ${bottom-6} 1573 932 1602 855 Q1620 790 1641 725Z`,
      shade(g,x,y-122,x+70,bottom+52,'#907c84','#5a5366','#383246','#242337'),outline,2.8);
    path(g,`M${x-96} ${bottom-73} Q${x+78} ${bottom+17} 1584 781
      Q${x+153} ${bottom+74} ${x-96} ${bottom-73}Z`,'#282138ac');
    path(g,`M${x+25} ${y-71} Q1550 603 1591 638 Q1540 612 ${x+25} ${y-71}Z`,'#eec3bd54');
    path(g,`M${x+60} ${y+92} Q1554 849 1578 701 Q1550 859 ${x+60} ${y+92}Z`,'#a58d9752');
    path(g,`M${x+27} ${y+121} Q1536 ${y+104} 1560 779 Q1554 ${y+140} ${x+27} ${y+121}Z`,'#27203494');
    path(g,`M${x+25} ${y-93} Q1535 ${y-28} 1566 646 Q1539 ${y-1} ${x+25} ${y-93}Z`,'#40394e80');
  }

  // The inner sleeve and its front lip straddle the arm. Both use the same
  // lagged transformation so that the rim never slides through the elbow.
  function cuffTransform(g,p) {
    g.translate(p.ex,p.ey);
    g.rotate(p.cuff);
    g.scale(0.92,0.90);
    g.translate(-1425,-766);
  }

  function rim(g, image, p, front) {
    g.save();
    cuffTransform(g,p);
    if (!front) {
      path(g,'M1294 946 Q1228 881 1283 794 Q1386 668 1492 606 Q1564 564 1592 651 Q1623 749 1553 934 L1420 947 L1392 1012Z',
        shade(g,1310,751,1540,837,'#b89b99','#ede0d6','#aa938f'),outline,2.5);
      path(g,'M1295 908 Q1256 859 1309 785 Q1424 650 1508 606 Q1565 589 1585 652 C1607 763 1381 972 1295 908Z',
        shade(g,1368,679,1497,849,'#a18a8e','#8f737d','#644f64','#443951'),'#685466',2);
      path(g,'M1290 882 C1275 780 1457 626 1519 606 C1462 624 1256 772 1290 882Z','#e7cab3');
    } else {
      const curve = new Path2D('M1268 894 Q1291 931 1361 891 C1446 848 1524 772 1589 654 Q1583 810 1553 961 Q1519 977 1430 945 Q1421 996 1392 1035 Q1334 995 1295 948Z');
      g.clip(curve);
      g.drawImage(image,0,0);
      path(g,curve,null,'#38263c',4);
    }
    g.restore();
  }

  // Clip the elbow behind the rim, including when the sleeve swings late.
  const opening = new Path2D('M535 -640 H2250 V550 L1589 654 C1524 772 1446 848 1361 891 Q1291 931 1268 894 L535 1020Z');
  function forearm(g,p) {
    const dx=p.wx-p.ex, dy=p.wy-p.ey, reach=Math.hypot(dx,dy);
    g.save();
    const matrix = g.getTransform();
    cuffTransform(g,p);
    g.clip(opening);
    g.setTransform(matrix);
    g.translate(p.ex,p.ey);
    g.rotate(p.arm);
    path(g,`M-50 146 C-73 28 -55 ${-reach*0.34} -31 ${-reach}
      L31 ${-reach} C41 ${-reach*0.52} 72 -80 54 147`,
      shade(g,-59,0,60,0,'#a96e66','#dec1ad','#ebceb9','#ffe2ce','#fff1da'),'#543946',2);
    const join = shade(g,0,-reach-1,0,-reach+52,'#eccbb5','#eccbb500');
    path(g,`M-30 ${-reach-1} H30 L35 ${-reach+46} H-35Z`,join);
    path(g,`M-54 15 Q-59 ${-reach*0.30} -31 ${-reach} Q-47 ${-reach*0.54} -54 15Z`,'#a56c6088');
    path(g,`M29 ${-reach+6} Q66 -45 41 34 Q55 -80 29 ${-reach+6}Z`,'#fff9dfba');
    g.restore();
  }

  // The palm lies behind the staff, the curled fingers and thumb in front.
  function hand(g, p, drawWand, song) {
    const { gx,gy,angle,arm }=p;
    g.save();
    g.translate(gx,gy);
    g.rotate(angle);
    const skin=shade(g,-19,-27,13,59,'#b97669','#fad6bd','#ffdfc6','#eccbb5');
    // Rotate the wrist opening with the forearm rather than the staff.
    const a=arm-angle, u=31*Math.cos(a), v=31*Math.sin(a);
    path(g,`M${24-u} ${64-v} Q-51 44 -56 5 Q-58 -23 -34 -31 Q-7 -38 35 -26 Q55 -18 52 12 Q51 34 ${24+u} ${64+v}`,
      skin,'#7f4846',2);
    drawWand(g,song);
    for (let i=3;i>=0;i--) {
      g.save();
      g.translate(-36+23*i, -4+Math.abs(i-1)*4);
      g.rotate(0.2-i*0.09);
      g.scale(1,1-i*0.065);
      path(g,'M-14 -20 Q-12 -36 1 -35 Q14 -34 14 -18 L12 7 Q10 24 -2 23 Q-13 21 -13 9Z',
        shade(g,-6,-32,0,21,'#fff3dc','#ffddc8','#edb299','#c78571'),'#92564d',1.65);
      path(g,'M-8 2 Q-2 -2 8 1 Q6 16 1 17 Q-8 17 -8 2Z','#ffe2d1b5');
      g.restore();
    }
    path(g,'M39 40 Q16 35 -12 17 L-30 7 Q-30 -5 -15 -7 Q-6 -7 8 -2 Q38 0 48 21',
      shade(g,12,-4,15,43,'#ffeedc','#f7cdb8','#dc968556'),'#ae6255',1.7);
    path(g,'M-27 3 Q-22 -4 -10 -1 L-7 8 Q-19 11 -27 3Z','#fff2df');
    g.restore();
  }

  api.createConductor = (tile,image) => {
    const plate = makePlate(image);
    const g = tile.getContext('2d');
    const collar = new Path2D('M1604 637 Q1637 587 1674 574 L1678 748 L1640 756 Q1614 775 1611 822 L1574 878 L1580 840 L1597 782 Q1582 694 1604 637Z');
    function underpaint(ctx,p) {
      ctx.save();
      ctx.globalAlpha=p.appear;
      ctx.drawImage(plate,1220,385);
      ctx.restore();
    }
    function draw(song, drawWand) {
      const visible = Boolean(song);
      tile.style.display = visible ? 'block' : 'none';
      if (!visible) return;
      const p=song.pose;
      g.clearRect(0,0,tile.width,tile.height);
      g.save();
      g.translate(-280,0);
      tile.style.opacity=p.appear;
      g.drawImage(plate,0,399,540,311,1220,784,540,311);
      sleeve(g,p);
      // Tuck the shoulder below the collar but keep the moving cuff in front.
      g.save();
      g.clip(collar);
      g.drawImage(image,0,0);
      g.restore();
      rim(g,image,p,false);
      forearm(g,p);
      rim(g,image,p,true);
      hand(g,p,drawWand,song);
      g.restore();
    }
    return { underpaint, draw };
  };
})();
