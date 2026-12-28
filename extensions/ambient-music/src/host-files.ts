export const HOST_JS = `ObjC.import("Cocoa");
ObjC.import("WebKit");
ObjC.import("CoreGraphics");

function run(argv) {
  const dir = argv[0];
  const page = argv[1];
  const leaseSeconds = Number(argv[2]) || 150;
  const fadeSeconds = 3;
  const frozenSeconds = 30;
  const fm = $.NSFileManager.defaultManager;
  const pidFile = dir + "/host.pid";
  const playerFile = dir + "/player.json";
  const statusFile = dir + "/status.json";
  const leaseFile = dir + "/lease";
  const pid = String($.NSProcessInfo.processInfo.processIdentifier);
  const read = (path) => {
    const s = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null);
    return s.isNil() ? "" : ObjC.unwrap(s);
  };
  const write = (path, text) => $(text).writeToFileAtomicallyEncodingError(path, true, $.NSUTF8StringEncoding, null);

  write(pidFile, pid);

  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
  const config = $.WKWebViewConfiguration.alloc.init;
  config.mediaTypesRequiringUserActionForPlayback = 0;
  const rect = $.NSMakeRect(0, 0, 320, 200);
  const view = $.WKWebView.alloc.initWithFrameConfiguration(rect, config);
  const win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(rect, 0, 2, false);
  win.setContentView(view);
  win.setAlphaValue(0);
  win.setIgnoresMouseEvents(true);
  win.setCollectionBehavior(1 | 16 | 64);
  win.orderFrontRegardless;
  view.loadHTMLStringBaseURL($(read(page)), $.NSURL.URLWithString("https://localhost/"));

  const done = function () {};
  // systemUptime stands still while the Mac sleeps, so sleep never uses up the lease.
  const uptime = () => $.NSProcessInfo.processInfo.systemUptime;
  let seen = "";
  let asleep = null;
  let loaded = false;
  let live = false;
  let n = 0;
  let leaseSeen = read(leaseFile);
  let leaseAt = uptime();
  let stopAt = 0;
  let pageSeen = "";
  let pageAt = uptime();
  for (;;) {
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.1));
    n++;
    if (n % 10 === 0) {
      if (read(pidFile).trim() !== pid) break;
      const lease = read(leaseFile);
      if (lease !== leaseSeen) {
        leaseSeen = lease;
        leaseAt = uptime();
      }
      if (uptime() - leaseAt > leaseSeconds) break;
      const pageStatus = ObjC.unwrap(view.title) || "";
      if (pageStatus !== pageSeen) {
        pageSeen = pageStatus;
        pageAt = uptime();
      }
      if (uptime() - pageAt > frozenSeconds) break;
      write(statusFile, JSON.stringify({ pid: Number(pid), at: Date.now(), page: pageStatus }));
    }
    if (!loaded) {
      if (view.loading) continue;
      loaded = true;
    }
    if (n % 3 === 0) {
      const raw = read(playerFile);
      if (!raw) break;
      const sleeping = !!$.CGDisplayIsAsleep($.CGMainDisplayID());
      if (raw !== seen || sleeping !== asleep) {
        seen = raw;
        asleep = sleeping;
        let p = null;
        try {
          p = JSON.parse(raw);
        } catch (e) {
          p = null;
        }
        if (p) {
          p.away = !!p.pauseAway && sleeping;
          stopAt = p.playing ? 0 : stopAt || uptime();
          live = !!p.playing && !p.away;
          view.evaluateJavaScriptCompletionHandler("window.__amb(" + JSON.stringify(p) + ");0", done);
        }
      }
      if (stopAt && uptime() - stopAt > fadeSeconds) break;
    }
    if (live || n % 10 === 0) view.evaluateJavaScriptCompletionHandler("window.__pump();0", done);
  }
  if (read(pidFile).trim() === pid) fm.removeItemAtPathError(pidFile, null);
  fm.removeItemAtPathError(statusFile, null);
}
`;

export const PLAYER_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>{}</title>
</head>
<body>
<script>
(() => {
  const jobs = new Map();
  let seq = 1;
  const native = window.setInterval.bind(window);
  const add = (fn, ms, rep, args) => { const id = seq++, d = Math.max(0, Number(ms) || 0); jobs.set(id, { fn, d, rep, at: performance.now() + d, args }); return id; };
  window.setTimeout = (fn, ms, ...args) => add(fn, ms, false, args);
  window.setInterval = (fn, ms, ...args) => add(fn, ms, true, args);
  window.clearTimeout = window.clearInterval = id => { jobs.delete(id); };
  window.requestIdleCallback = undefined;
  window.__pump = () => {
    const now = performance.now();
    jobs.forEach((j, id) => {
      if (j.at > now) return;
      if (j.rep) j.at = now + j.d; else jobs.delete(id);
      try { j.fn.apply(null, j.args); } catch (e) {}
    });
  };
  native(window.__pump, 250);
})();
</script>
<script>
const ints = s => String(s == null ? '' : s).split(' ').filter(x => x !== '').map(Number).filter(n => isFinite(n));
function impulse(ctx, sec, decay) {
  const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
  return b;
}
const QUAL = { light: { rate: 22050, lat: 'playback', verb: 2 }, balanced: { rate: 32000, lat: 'playback', verb: 3 }, rich: { rate: 0, lat: 'balanced', verb: 5 } };
function engine(q) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const Q = QUAL[q] || QUAL.balanced;
  let ctx; try { ctx = new AC(Q.rate ? { sampleRate: Q.rate, latencyHint: Q.lat } : { latencyHint: Q.lat }); } catch (x) { ctx = new AC(); }
  const master = ctx.createGain(); master.gain.value = 0;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 3;
  master.connect(comp); comp.connect(ctx.destination);
  const an = ctx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = 0.55; comp.connect(an); const fd = new Uint8Array(an.frequencyBinCount);
  const verb = ctx.createConvolver(); (window.requestIdleCallback || (f => setTimeout(f, 1)))(() => { try { verb.buffer = impulse(ctx, Q.verb, 2.4); } catch (e) {} });
  const vg = ctx.createGain(); verb.connect(vg); vg.connect(master);
  const dly = ctx.createDelay(4), fb = ctx.createGain(), dlp = ctx.createBiquadFilter();
  dlp.type = 'lowpass'; dlp.frequency.value = 3000;
  dly.connect(dlp); dlp.connect(fb); fb.connect(dly);
  const dg = ctx.createGain(); dg.gain.value = 0.5; dlp.connect(dg); dg.connect(master); dg.connect(verb);
  const nN = ctx.sampleRate * 8, nL = ctx.sampleRate;
  const nf = ctx.createBiquadFilter(); nf.type = 'lowpass';
  const nsrc = {}, mkNoise = kind => {
    const nb = ctx.createBuffer(1, nN, ctx.sampleRate), nd = nb.getChannelData(0), raw = new Float32Array(nN + nL);
    let br = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1; br = (br + 0.02 * w) / 1.02;
      if (kind === 'pink') { b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; }
      else raw[i] = kind === 'white' ? w * 0.35 : kind === 'brown' ? br * 3.5 : br * 3.5 + w * 0.12;
    }
    for (let i = 0; i < nN; i++) { if (i < nL) { const x = i / nL * Math.PI / 2; nd[i] = raw[nN + i] * Math.cos(x) + raw[i] * Math.sin(x); } else nd[i] = raw[i]; }
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = nb; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(nf); s.start(); return (nsrc[kind] = { s, g });
  };
  const ng = ctx.createGain(); ng.gain.value = 0;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
  const lg = ctx.createGain(); lg.gain.value = 0;
  lfo.connect(lg); lg.connect(ng.gain); nf.connect(ng); ng.connect(master);
  const nv = ctx.createGain(); nv.gain.value = 0.3; ng.connect(nv); nv.connect(verb);
  lfo.start();
  let lastCh = -9, S = null, on = false, away = false, xt = false, act = 0, aim = 0, timer = null, nextBeat = 0, chordAt = 0, pi = 0, chord = [0], vol = 0.3, n = 0;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const rnd = a => a[Math.floor(Math.random() * a.length)];
  const note = (deg, base) => { const sc = ints(S.scale); const o = Math.floor(deg / sc.length); const i = ((deg % sc.length) + sc.length) % sc.length; return base + 12 * o + sc[i]; };
  const drop = (g, t) => setTimeout(() => { try { g.disconnect(); } catch (e) {} }, Math.max(0, (t - ctx.currentTime) * 1000) + 500);
  let bus = null;
  function newBus() {
    const now = ctx.currentTime, old = bus;
    if (old) { [old.d, old.r, old.e].forEach(n => { n.gain.cancelScheduledValues(now); n.gain.setValueAtTime(n.gain.value, now); n.gain.linearRampToValueAtTime(0, now + 1.2); }); setTimeout(() => [old.d, old.r, old.e].forEach(n => { try { n.disconnect(); } catch (x) {} }), 1600); }
    bus = { d: ctx.createGain(), r: ctx.createGain(), e: ctx.createGain() };
    bus.d.connect(master); bus.r.connect(verb); bus.e.connect(dly);
    if (old) { [bus.d, bus.r, bus.e].forEach(n => { n.gain.setValueAtTime(0, now); n.gain.linearRampToValueAtTime(1, now + 1.5); }); fb.gain.cancelScheduledValues(now); fb.gain.setValueAtTime(0, now); vg.gain.cancelScheduledValues(now); vg.gain.setTargetAtTime(0, now, 0.25); }
  }
  newBus();
  function out(g, d, r, e, t) {
    const arm = [];
    if (d) { const x = ctx.createGain(); x.gain.value = d; g.connect(x); x.connect(bus.d); arm.push(x); }
    if (r) { const x = ctx.createGain(); x.gain.value = r; g.connect(x); x.connect(bus.r); arm.push(x); }
    if (e) { const x = ctx.createGain(); x.gain.value = e; g.connect(x); x.connect(bus.e); arm.push(x); }
    drop(g, t); arm.forEach(x => drop(x, t));
  }
  function env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
  function osc(type, f, t, end, dst, det) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; if (det) o.detune.value = det; o.connect(dst); o.start(t); o.stop(end); drop(o, end); return o; }
  function swell(g, t, dur, p) { const a = Math.min(4, dur * 0.35); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(p, t + a); g.gain.setValueAtTime(p, t + dur - a); g.gain.linearRampToValueAtTime(0, t + dur); }
  function pad(t, m, dur) {
    const g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(S.cutoff * (1 + act * 0.5), t); lp.Q.value = 0.4; lp.connect(g);
    const f = mtof(m);
    osc(S.wave, f, t, t + dur + 0.2, lp, -8 + Math.random() * 3);
    osc(S.wave, f, t, t + dur + 0.2, lp, 8 - Math.random() * 3);
    swell(g, t, dur, S.pad * 0.045);
    out(g, 0.7, 0.9 * S.wet, 0, t + dur + 0.3);
  }
  function bass(t, m, dur) { const g = ctx.createGain(); osc('sine', mtof(m), t, t + dur + 0.2, g); swell(g, t, dur, S.bass * 0.2); out(g, 1, 0.15, 0, t + dur + 0.3); }
  function ping(t, m, lv) { const g = ctx.createGain(); osc('sine', mtof(m), t, t + 2.2, g); env(g, t, 0.01, lv, 2); out(g, 0.35, 0.6 * S.wet, 0.9, t + 2.3); }
  function pluck(t, m) {
    const g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(3500, t); lp.frequency.exponentialRampToValueAtTime(400, t + 0.8); lp.connect(g);
    osc('triangle', mtof(m), t, t + 1.3, lp); osc('sine', mtof(m + 12), t, t + 0.4, lp);
    env(g, t, 0.005, 0.12, 1.2); out(g, 0.7, 0.45 * S.wet, 0.35, t + 1.4);
  }
  function bell(t, m, lv) {
    const g = ctx.createGain(), g2 = ctx.createGain();
    osc('sine', mtof(m), t, t + 3.6, g); osc('sine', mtof(m) * 2.76, t, t + 1.2, g2);
    env(g, t, 0.004, lv, 3.5); env(g2, t, 0.002, lv * 0.4, 1);
    out(g, 0.5, 0.7, 0.4, t + 3.7); out(g2, 0.5, 0.7, 0.2, t + 1.3);
  }
  function drum(t) {
    const g = ctx.createGain(), o = ctx.createOscillator();
    o.type = 'sine'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.25);
    o.connect(g); o.start(t); o.stop(t + 0.6); env(g, t, 0.004, 0.22, 0.5); out(g, 0.9, 0.25, 0, t + 0.7);
  }
  function beat(t) {
    if (t >= chordAt) {
      const pr = ints(S.prog);
      pi = Math.random() < 0.2 ? Math.floor(Math.random() * pr.length) : (pi + 1) % pr.length;
      const d = pr[pi] || 0, len = S.chord * (0.85 + Math.random() * 0.3);
      chord = [d, d + 2, d + 4].concat(Math.random() < 0.5 ? [d + 6] : []);
      pad(t, note(d, S.root), len * 1.2);
      chord.slice(1).forEach(x => pad(t + Math.random() * 0.6, note(x, S.root + 12), len * 1.2));
      if (S.bass) bass(t, note(d, S.root - 12), len);
      chordAt = t + len;
    }
    const k = 1 + act;
    if (S.ping && Math.random() < S.ping * k * 0.5) ping(t, note(rnd(chord), S.root + 12 * S.pingOct), 0.08);
    if (S.pluck && Math.random() < S.pluck * (1 + act * 0.8) * 0.5) pluck(t + (Math.random() < 0.3 ? S.beat / 2 : 0), note(rnd(chord) + Math.floor(Math.random() * 3) - 1, S.root + 12));
    if (S.bell && Math.random() < S.bell) bell(t, note(rnd(chord), S.root + 24), 0.05);
    if (S.drum && n % 2 === 0 && Math.random() < S.drum * k) drum(t);
    n++;
  }
  function tick() {
    if (!S) return;
    act += (aim - act) * 0.04;
    const now = ctx.currentTime;
    if (nextBeat < now) nextBeat = now + 0.05;
    while (nextBeat < now + 0.5) { beat(nextBeat); nextBeat += S.beat; }
  }
  function apply() {
    const live = on && !away && !xt, now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    if (live) {
      if (ctx.state !== 'running') ctx.resume();
      master.gain.setTargetAtTime(vol, now, 0.8);
      if (!timer) { chordAt = 0; timer = setInterval(tick, 120); tick(); }
    } else {
      master.gain.setTargetAtTime(0, now, 0.4);
      if (timer) { clearInterval(timer); timer = null; }
      setTimeout(() => { if (!(on && !away && !xt) && ctx.state === 'running') ctx.suspend(); }, 2500);
    }
  }
  return {
    style(s) {
      if (S && S.id === s.id) return;
      const first = !S; S = s; if (!first) newBus(); const now = ctx.currentTime, w = first ? now : now + 1.2;
      dly.delayTime.setTargetAtTime(s.delay, w, 0.3); fb.gain.setTargetAtTime(s.fb, w, 0.5);
      vg.gain.setTargetAtTime(Math.max(0.2, s.wet), w, 0.8); nf.frequency.setTargetAtTime(s.noiseCut, now, 0.5);
      ng.gain.setTargetAtTime(s.noise * 0.12, now, 1); lg.gain.setTargetAtTime(s.noise * 0.08, now, 1);
      const nk = ['white', 'pink', 'brown'].indexOf(s.ncol) >= 0 ? s.ncol : 'mix'; const mixTo = () => Object.keys(nsrc).forEach(k => nsrc[k].g.gain.setTargetAtTime(k === nk ? 1 : 0, ctx.currentTime, 0.8)); mixTo(); if (s.noise > 0 && !nsrc[nk]) setTimeout(() => { if (S !== s || nsrc[nk]) return; mkNoise(nk); mixTo(); }, 30);
      if (!first) chordAt = 0;
    },
    volume(v) { vol = Math.pow(Math.max(0, Math.min(100, v)) / 100, 1.3) * 1.4; if (on && !away && !xt) { const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.setTargetAtTime(vol, t, 0.05); } },
    play(b) { on = b; apply(); },
    away(b) { if (b === away) return; away = b; apply(); },
    ext(b) { if (b === xt) return; xt = b; apply(); },
    kick() { if (on && !away && ctx.state !== 'running') ctx.resume(); },
    level() { if (!(on && !away) || ctx.state !== 'running') return [0, 0, 0]; an.getByteFrequencyData(fd); const nb = fd.length, a = Math.floor(nb * 0.06), b = Math.floor(nb * 0.2), c = Math.floor(nb * 0.5); let lo = 0, mi = 0, hi = 0; for (let i = 1; i < c; i++) { if (i < a) lo += fd[i]; else if (i < b) mi += fd[i]; else hi += fd[i]; } return [lo / (a - 1) / 255, mi / (b - a) / 255, hi / (c - b) / 255]; },
    crew(a) { aim = a; },
    chime(k) {
      if (!(on && !away) || !S) return;
      if (ctx.currentTime - lastCh < 0.4) return; lastCh = ctx.currentTime;
      const t = ctx.currentTime + 0.05, r = S.root + 24;
      bell(t, note(0, r), 0.07); bell(t + 0.18, note(k ? 4 : 2, r), 0.06);
      if (k) bell(t + 0.36, note(7, r), 0.06);
    },
    close() { if (timer) clearInterval(timer); timer = null; on = false; try { ctx.close(); } catch (e) {} }
  };
}
(() => {
  let eng = null, q = null, chimeN = null, frame = null, audio = null, src = '', vol = 30, kind = ''; let done = false, sess = 0, ended = false, endTimer = 0, started = false, scPaused = false, lastTime = 0, quietTicks = 0;
  const SC_ORIGIN = 'https://w.soundcloud.com', SC = SC_ORIGIN + '/player/?url=';
  const quietLimit = 60;
  const sendVol = () => {
    if (audio) audio.volume = Math.max(0, Math.min(1, vol / 100));
    if (frame && frame.contentWindow && kind === 'sc') frame.contentWindow.postMessage(JSON.stringify({ method: 'setVolume', value: vol }), '*');
  };
  const tellSc = (method, value) => frame.contentWindow.postMessage(JSON.stringify({ method, value }), SC_ORIGIN);
  const setEnded = on => {
    ended = on;
    clearTimeout(endTimer);
    if (on) endTimer = setTimeout(() => { done = true; }, 10000);
  };
  window.addEventListener('message', e => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== SC_ORIGIN) return;
    let m = null;
    try { m = JSON.parse(e.data); } catch (x) { return; }
    if (!m) return;
    if (m.method === 'ready') { sendVol(); ['play', 'pause', 'finish', 'error'].forEach(v => tellSc('addEventListener', v)); }
    if (m.method === 'play') { started = true; scPaused = false; done = false; setEnded(false); }
    if (m.method === 'pause') scPaused = true;
    if (m.method === 'finish' || m.method === 'error') setEnded(true);
  });
  const resume = () => {
    if (frame && scPaused) tellSc('play');
    if (!audio || !audio.paused) return;
    const pr = audio.play();
    if (pr && pr.catch) pr.catch(() => {});
  };
  const media = link => {
    const want = link ? link.src : '';
    if (want === src) return;
    src = want; kind = link ? link.t : '';
    setEnded(false);
    started = false; scPaused = false; lastTime = 0; quietTicks = 0;
    if (frame) { frame.remove(); frame = null; }
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); audio.remove(); audio = null; }
    if (!want) return;
    if (kind === 'sc') {
      if (want.indexOf(SC) !== 0) return;
      frame = document.createElement('iframe');
      frame.allow = 'autoplay';
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
      frame.onload = () => { sendVol(); setTimeout(sendVol, 1200); };
      frame.src = want;
      document.body.appendChild(frame);
    } else {
      const el = audio = document.createElement('audio');
      const finish = () => { if (audio === el) done = true; };
      audio.autoplay = true;
      audio.preload = 'auto';
      audio.onended = audio.onerror = finish;
      audio.src = want;
      document.body.appendChild(audio);
      sendVol();
      const pr = audio.play();
      if (pr && pr.catch) pr.catch(finish);
    }
  };
  window.__amb = p => {
    if (!p || !p.style) return;
    if (!eng || p.quality !== q) { if (eng) eng.close(); q = p.quality; eng = engine(q); }
    if (!eng) return;
    vol = p.volume;
    eng.ext(!!p.link); eng.style(p.style); eng.volume(p.volume); eng.away(!!p.away); eng.play(!!p.playing);
    eng.crew(p.follow && p.crew ? 1 : 0);
    const n = p.chime ? p.chime.n : 0;
    if (chimeN !== null && n !== chimeN && p.chimes) eng.chime(p.chime.k ? 1 : 0);
    chimeN = n;
    if (p.session !== sess) { sess = p.session; if (done || ended || quietTicks > 10) { done = false; media(null); } else resume(); quietTicks = 0; }
    if (quietTicks > quietLimit) done = true;
    media(p.playing && !p.away && !done ? p.link : null);
    sendVol();
  };
  const checkSound = () => {
    if (!src || done) return;
    const time = audio ? audio.currentTime : 0;
    const moving = audio ? time !== lastTime : started;
    lastTime = time;
    quietTicks = moving ? 0 : quietTicks + 1;
  };
  let ticks = 0;
  setInterval(() => { ticks++; checkSound(); document.title = JSON.stringify({ ticks, level: eng ? eng.level() : [0, 0, 0], link: !!src, done: done || quietTicks > quietLimit, session: sess }); }, 500);
})();
</script>
</body>
</html>
`;
