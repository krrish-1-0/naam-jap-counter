// Web Audio synthesis for bead click, soft chime, quarter-mala cue,
// 108-mala temple bell, goal chime, and silent keep-alive loop for mobile background execution.

let audioCtx = null;
let keepAliveSource = null;
let keepAliveGain = null;

function clampVolume(volume) {
  const n = Number(volume);
  if (!Number.isFinite(n)) return 0.85;
  return Math.min(1, Math.max(0, n));
}

export function ensureAudioContext() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function startKeepAliveAudio() {
  const ctx = ensureAudioContext();
  if (!ctx || keepAliveSource) return false;
  try {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    source.connect(gain);
    gain.connect(ctx.destination);
    source.start();

    keepAliveSource = source;
    keepAliveGain = gain;
    return true;
  } catch {
    return false;
  }
}

export function stopKeepAliveAudio() {
  if (keepAliveSource) {
    try {
      keepAliveSource.stop();
      keepAliveSource.disconnect();
    } catch {}
    keepAliveSource = null;
  }
  if (keepAliveGain) {
    try {
      keepAliveGain.disconnect();
    } catch {}
    keepAliveGain = null;
  }
}

export function playBeadClick(tone = 'bead', volume = 0.85) {
  const v = clampVolume(volume);
  if (v <= 0) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  if (tone === 'chime') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, now);
    osc.frequency.exponentialRampToValueAtTime(396, now + 0.16);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09 * v, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
    return;
  }

  if (tone === 'om') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(136.1, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11 * v, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
    return;
  }

  // Default wooden Rudraksha bead click
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(540, now);
  osc.frequency.exponentialRampToValueAtTime(195, now + 0.036);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.16 * v, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.05);
}

// Gentle harmonic interval cue for 27 / 54 / 81 quarter-mala checkpoints
export function playQuarterChime(volume = 0.85) {
  const v = clampVolume(volume);
  if (v <= 0) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  [
    { freq: 396, amp: 0.11 * v, decay: 0.7 },
    { freq: 594, amp: 0.06 * v, decay: 0.55 }
  ].forEach(({ freq, amp, decay }) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + decay + 0.05);
  });
}

export function playTempleBell(volume = 0.85) {
  const v = clampVolume(volume);
  if (v <= 0) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const partials = [
    { freq: 432, amp: 0.22 * v, decay: 2.0 },
    { freq: 864, amp: 0.1 * v, decay: 1.35 },
    { freq: 1296, amp: 0.05 * v, decay: 0.9 }
  ];

  partials.forEach(({ freq, amp, decay }) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + decay + 0.05);
  });
}

export function playGoalChime(volume = 0.85) {
  const v = clampVolume(volume);
  if (v <= 0) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  [528, 660, 792, 1056].forEach((freq, idx) => {
    const start = now + idx * 0.13;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.16 * v, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.15);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 1.2);
  });
}

export function triggerHaptic(pattern) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {}
  }
}
