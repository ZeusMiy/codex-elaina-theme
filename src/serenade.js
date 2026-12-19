(() => {
  'use strict';
  const tau = Math.PI * 2, beat = 0.36;
  const ease = v => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, v)));
  // One original two-phrase air drives lip shapes, wand, and voice.
  let end = 0.46;
  const notes = [
    [69,2], [73,1], [76,2], [78,1], [76,3], [0,1],
    [73,1], [74,1], [76,2], [73,2], [71,2], [69,4]
  ].map(([pitch, beats], index) => {
    const start = end;
    end += beats * beat;
    return { pitch, start, end, round: [0.25,0.9,0.45,0.05][index % 4] };
  });
  const duration = end + 0.85;

  // Soft synthesized vowels with vibrato and a bell attack. No samples.
  function tone(ctx, note, length) {
    const start = ctx.currentTime, stop = start + length;
    const voice = ctx.createOscillator(), vibrato = ctx.createOscillator();
    const depth = ctx.createGain(), envelope = ctx.createGain();
    const frequency = 440 * 2 ** ((note.pitch - 69) / 12);
    voice.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(8),
      new Float32Array([0, 1, 0.46-0.27*note.round, 0.16, 0.059, 0.025, 0.028, 0.009])));
    voice.frequency.setValueAtTime(frequency * 0.986, start);
    voice.frequency.exponentialRampToValueAtTime(frequency, start + 0.07);
    vibrato.frequency.value = 5.2;
    depth.gain.setValueAtTime(0, start);
    depth.gain.linearRampToValueAtTime(6, start + 0.22);
    vibrato.connect(depth).connect(voice.detune);
    voice.connect(envelope).connect(ctx.destination);
    const gain = envelope.gain;
    gain.setValueAtTime(0, start);
    gain.linearRampToValueAtTime(0.053, start + 0.07);
    gain.linearRampToValueAtTime(0.037, Math.max(start + 0.07, stop - 0.12));
    gain.linearRampToValueAtTime(0, stop + 0.035);
    for (const source of [voice, vibrato]) {
      source.start(start);
      source.stop(stop + 0.05);
    }
    const chime = ctx.createOscillator(), ring = ctx.createGain();
    chime.frequency.value = frequency * 2;
    ring.gain.setValueAtTime(0, start);
    ring.gain.linearRampToValueAtTime(0.009, start + 0.016);
    ring.gain.exponentialRampToValueAtTime(0.0001, start + 0.57);
    chime.connect(ring).connect(ctx.destination);
    chime.start(start);
    chime.stop(start + 0.6);
  }

  const length = 514;
  const poseAt = t => window.ElainaWallpaper.conduct(t,beat,duration);
  const tip = ({gx,gy,angle}) => [gx-length*Math.cos(angle), gy-length*Math.sin(angle)];
  const head = new Path2D('M-28 0 Q-5 -5 0 -39 Q5 -5 28 0 Q5 5 0 39 Q-5 5 -28 0Z');
  const quaver = new Path2D('M3 0 V-24 Q16 -17 11 -10 Q12 -16 6 -17 V0 C6 8 -10 10 -10 4 Q-10 -3 3 0Z');
  const shaft = new Path2D('M-502 -4 L-62 -10 L72 -9 L72 9 L-62 10 L-502 4Z');
  function drawWand(g, song) {
    const { t, pose } = song;
    g.save();
    const wood = g.createLinearGradient(0,-9,0,9);
    for (const [p, c] of [[0,'#4b2730'],[0.35,'#c58155'],[0.56,'#734034'],[1,'#321f31']]) {
      wood.addColorStop(p, c);
    }
    g.fillStyle = wood;
    g.strokeStyle = '#382433';
    g.lineWidth = 1.6;
    g.fill(shaft);
    g.stroke(shaft);
    const gilt = g.createLinearGradient(0,-13,0,13);
    gilt.addColorStop(0,'#965425');
    gilt.addColorStop(0.38,'#fff5aa');
    gilt.addColorStop(0.66,'#ffc551');
    gilt.addColorStop(1,'#804322');
    g.fillStyle = gilt;
    for (const [x,w,h] of [[-486,13,8],[-467,4,6],[-110,6,11],[-98,12,12],[-29,5,11],[56,4,11],[64,13,12]]) {
      g.fillRect(x,-h,w,2*h);
    }
    g.translate(-length,0);
    g.strokeStyle = gilt;
    g.lineWidth = 3.8;
    g.beginPath();
    g.arc(0,0,29,0,tau);
    g.stroke();
    g.rotate(-pose.angle + 0.18*Math.cos(t*3));
    g.fill(head);
    g.fillStyle = '#7fcff3';
    g.strokeStyle = '#fffad0';
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(0,0,8,0,tau);
    g.fill();
    g.stroke();
    g.restore();
  }

  function trail(g, song) {
    g.save();
    const { t, strength } = song;
    const position = time => tip(poseAt(Math.max(0,time)));
    for (let i = 0; i < 34; i++) {
      const age = i/34, [x,y] = position(t - 0.25*age);
      g.globalAlpha = strength * (1-age)**2 * 0.78;
      g.fillStyle = i%2 ? '#fdedd0' : '#fffedf';
      g.beginPath();
      g.arc(x - age * (48 + Math.sin(i * 37)*33), y - age * 36, 1+3*(1-age), 0,tau);
      g.fill();
    }
    const [x,y] = tip(song.pose);
    const halo = g.createRadialGradient(x,y,3,x,y,91);
    halo.addColorStop(0,'#ffffe8');
    halo.addColorStop(0.32,'#ffdf8580');
    halo.addColorStop(1,'#ffcd7800');
    g.globalAlpha = strength * (0.7 + song.opening * 0.3);
    g.fillStyle = halo;
    g.fillRect(x-92,y-92,184,184);
    for (const note of notes) {
      const u = (t - note.start) / 1.68;
      if (!note.pitch || u < 0 || u > 1) continue;
      const [nx,ny] = position(note.start);
      g.save();
      g.translate(nx-50-220*u, ny-170*u + 16*Math.sin(tau*u));
      g.rotate(0.23 + 0.29*Math.cos(6*u));
      g.scale(1.4,1.4);
      g.globalAlpha = Math.sin(Math.PI * u) * strength;
      g.lineWidth = 1.6;
      g.strokeStyle = '#86619d';
      g.fillStyle = '#fff3ae';
      g.stroke(quaver);
      g.fill(quaver);
      g.restore();
    }
    g.restore();
  }

  window.ElainaWallpaper.createSerenade = notify => {
    let start = null, audio, lastNote, held = false;
    function stop() {
      if (start === null) return;
      start = null;
      audio?.close().catch(() => {});
      audio = lastNote = undefined;
      held = false;
      notify?.(false);
    }
    function toggle(time, sound) {
      if (start !== null) { stop(); return; }
      start = time;
      if (sound && window.AudioContext) {
        try {
          audio = new AudioContext();
          audio.resume().catch(() => {});
        } catch { /* Animation still works without an audio device. */ }
      }
      notify?.(true);
    }
    function hold(value) {
      if (!audio || held === value) return;
      held = value;
      (held ? audio.suspend() : audio.resume()).catch(() => {});
    }
    function sample(time) {
      if (start === null) return null;
      const t = time - start;
      if (t >= duration) { stop(); return null; }
      const note = notes.find(n => t >= n.start && t < n.end);
      const voiced = note?.pitch > 0;
      if (voiced && audio && note !== lastNote) tone(audio, note, note.end - t);
      lastNote = note;
      const strength = ease(t/0.56)*ease((duration-t)/0.72);
      const phase = (t - 0.2) * tau / (beat*6);
      return {
        t, strength, pose: poseAt(t),
        eyes: ease((t-0.12)/0.19) * ease((duration-t-0.14)/0.24),
        roll: strength * (0.043*Math.sin(phase) + 0.008*Math.sin(phase*2)),
        bob: strength * (5*Math.sin(phase*2 - 0.6) - 6),
        opening: voiced ? (1-0.38*note.round)*ease((t-note.start)/0.09)*ease((note.end-t)/0.12) : 0,
        round: note?.round ?? 0
      };
    }
    return { toggle, stop, hold, sample, drawWand, trail };
  };
})();
