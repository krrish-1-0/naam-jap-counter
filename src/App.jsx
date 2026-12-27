import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Clock,
  Flame,
  History,
  Infinity as InfinityIcon,
  Leaf,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Smartphone,
  Sparkles,
  Sun,
  Target,
  Timer,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  Zap
} from 'lucide-react';
import {
  ensureAudioContext,
  playBeadClick,
  playGoalChime,
  playTempleBell,
  startKeepAliveAudio,
  stopKeepAliveAudio,
  triggerHaptic
} from './utils/audio';

const STORAGE_KEY = 'naam_jap_studio_v1';
const RAPID_INTERVAL_MS = 100;

// 108-Bead Orbital Mala geometry (viewBox 0 0 320 320)
const SVG_SIZE = 320;
const SVG_CENTER = 160;
const BEAD_RING_RADIUS = 144;
const MALA_RADIUS = 128;
const TIMER_RADIUS = 114;
const MALA_CIRCUMFERENCE = 2 * Math.PI * MALA_RADIUS;
const TIMER_CIRCUMFERENCE = 2 * Math.PI * TIMER_RADIUS;

const QUICK_TIMERS = [
  { label: '0s Rapid', h: 0, m: 0, s: 0 },
  { label: '0.5s', h: 0, m: 0, s: 0.5 },
  { label: '1s', h: 0, m: 0, s: 1 },
  { label: '1.5s', h: 0, m: 0, s: 1.5 },
  { label: '2s', h: 0, m: 0, s: 2 },
  { label: '2.5s', h: 0, m: 0, s: 2.5 },
  { label: '3.5s', h: 0, m: 0, s: 3.5 },
  { label: '5s', h: 0, m: 0, s: 5 },
  { label: '10s', h: 0, m: 0, s: 10 },
  { label: '30s', h: 0, m: 0, s: 30 },
  { label: '1m', h: 0, m: 1, s: 0 }
];

const MANTRA_PRESETS = [
  'Radha Radha',
  'Ram Ram',
  'Om Namah Shivaya',
  'Hare Krishna',
  'Waheguru',
  'Om Mani Padme Hum'
];

const MANTRA_DEVANAGARI = {
  'radha radha': 'राधा राधा',
  'ram ram': 'राम राम',
  'om namah shivaya': 'ॐ नमः शिवाय',
  'hare krishna': 'हरे कृष्ण',
  'om mani padme hum': 'ॐ मणिपद्मे हूँ'
};

const QUICK_GOALS = [
  { label: 'None', value: 0 },
  { label: '108 (1 Mala)', value: 108 },
  { label: '540 (5 Malas)', value: 540 },
  { label: '1,008', value: 1008 }
];

const THEMES = [
  { id: 'saffron', label: 'Saffron', icon: Sun, meta: '#f9f5ee', swatch: '#b86c14' },
  { id: 'midnight', label: 'Midnight', icon: Sparkles, meta: '#15120f', swatch: '#d98a2b' },
  { id: 'emerald', label: 'Emerald', icon: Leaf, meta: '#101613', swatch: '#68ae88' },
  { id: 'amoled', label: 'AMOLED', icon: Moon, meta: '#000000', swatch: '#d99842' }
];

const TONES = [
  { id: 'bead', label: 'Bead' },
  { id: 'chime', label: 'Chime' },
  { id: 'om', label: 'Om' }
];

const BEAD_COORDS = Array.from({ length: 108 }, (_, i) => {
  const angle = (i / 108) * Math.PI * 2 - Math.PI / 2;
  return {
    x: SVG_CENTER + BEAD_RING_RADIUS * Math.cos(angle),
    y: SVG_CENTER + BEAD_RING_RADIUS * Math.sin(angle),
    isQuarter: (i + 1) % 27 === 0
  };
});

function hasDevanagari(text) {
  return /[\u0900-\u097F]/.test(text || '');
}

function getMantraDisplay(rawMantra) {
  const cleaned = (rawMantra || '').trim() || 'Radha Radha';
  if (hasDevanagari(cleaned)) {
    return { primary: cleaned, devanagari: null, primaryIsDevanagari: true };
  }
  const mapped = MANTRA_DEVANAGARI[cleaned.toLowerCase()] || null;
  return { primary: cleaned, devanagari: mapped, primaryIsDevanagari: false };
}

function parseDecimal(val) {
  if (val === '' || val === null || val === undefined) return 0;
  const n = parseFloat(String(val).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function cleanNumStr(n) {
  const rounded = Math.round(parseDecimal(n) * 1000) / 1000;
  return String(rounded);
}

function formatDurationCompact(totalSec) {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '0s';
  const s = Math.round(totalSec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
  return `${Math.round(totalSec * 10) / 10}s`;
}

function getLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayDateString() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateString(d);
}

function loadSavedState() {
  const today = getLocalDateString();
  const defaults = {
    theme: 'midnight',
    mode: 'auto',
    mantra: 'Radha Radha',
    soundEnabled: true,
    soundTone: 'bead',
    vibrateEnabled: true,
    wakeLockEnabled: false,
    hours: 0,
    minutes: 0,
    seconds: 1.5,
    goal: 0,
    stopOnGoal: true,
    todayDate: today,
    todayJaps: 0,
    lifetimeJaps: 0,
    streak: 0,
    lastActiveDate: null,
    history: []
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const merged = {
      ...defaults,
      ...parsed,
      hours: parseDecimal(parsed.hours),
      minutes: parseDecimal(parsed.minutes),
      seconds: parseDecimal(parsed.seconds),
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 20) : []
    };

    if (merged.todayDate !== today) {
      const yesterday = getYesterdayDateString();
      if (merged.lastActiveDate !== yesterday && merged.lastActiveDate !== today) {
        merged.streak = 0;
      }
      merged.todayDate = today;
      merged.todayJaps = 0;
    }
    return merged;
  } catch {
    return defaults;
  }
}

export default function App() {
  const initial = useMemo(() => loadSavedState(), []);

  // Preferences & Persistent Stats
  const [theme, setTheme] = useState(initial.theme);
  const [mode, setMode] = useState(initial.mode);
  const [mantra, setMantra] = useState(initial.mantra);
  const [soundEnabled, setSoundEnabled] = useState(initial.soundEnabled);
  const [soundTone, setSoundTone] = useState(initial.soundTone || 'bead');
  const [vibrateEnabled, setVibrateEnabled] = useState(initial.vibrateEnabled);
  const [wakeLockEnabled, setWakeLockEnabled] = useState(initial.wakeLockEnabled);

  // Decimal-friendly raw string inputs so typing "1." -> "1.5" works smoothly
  const [hoursStr, setHoursStr] = useState(cleanNumStr(initial.hours));
  const [minutesStr, setMinutesStr] = useState(cleanNumStr(initial.minutes));
  const [secondsStr, setSecondsStr] = useState(cleanNumStr(initial.seconds));

  const [goal, setGoal] = useState(initial.goal);
  const [stopOnGoal, setStopOnGoal] = useState(initial.stopOnGoal);

  const [todayDate, setTodayDate] = useState(initial.todayDate);
  const [todayJaps, setTodayJaps] = useState(initial.todayJaps);
  const [lifetimeJaps, setLifetimeJaps] = useState(initial.lifetimeJaps);
  const [streak, setStreak] = useState(initial.streak);
  const [lastActiveDate, setLastActiveDate] = useState(initial.lastActiveDate);
  const [history, setHistory] = useState(initial.history);

  // Numeric parsed H/M/S (supports decimals)
  const hours = useMemo(() => parseDecimal(hoursStr), [hoursStr]);
  const minutes = useMemo(() => parseDecimal(minutesStr), [minutesStr]);
  const seconds = useMemo(() => parseDecimal(secondsStr), [secondsStr]);

  const configuredMs = useMemo(
    () => Math.max(0, Math.round((hours * 3600 + minutes * 60 + seconds) * 1000)),
    [hours, minutes, seconds]
  );

  const isRapidMode = configuredMs === 0;
  const effectiveIntervalMs = isRapidMode ? RAPID_INTERVAL_MS : Math.max(50, configuredMs);

  // Runtime State
  const [sessionCount, setSessionCount] = useState(0);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [remainingMs, setRemainingMs] = useState(effectiveIntervalMs);
  const [pulseKey, setPulseKey] = useState(0);
  const [goalBanner, setGoalBanner] = useState('');
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [keepAliveActive, setKeepAliveActive] = useState(false);

  // Refs for accurate Web Worker + Date.now() delta loop
  const workerRef = useRef(null);
  const cycleEndTimeRef = useRef(0);
  const remainingMsRef = useRef(effectiveIntervalMs);
  const isRunningRef = useRef(false);
  const sessionCountRef = useRef(0);
  const goalReachedRef = useRef(false);
  const wakeLockRef = useRef(null);
  const sessionStartMsRef = useRef(null);

  const configRef = useRef({
    effectiveIntervalMs,
    goal,
    stopOnGoal,
    soundEnabled,
    soundTone,
    vibrateEnabled
  });

  useEffect(() => {
    configRef.current = {
      effectiveIntervalMs,
      goal,
      stopOnGoal,
      soundEnabled,
      soundTone,
      vibrateEnabled
    };
  }, [effectiveIntervalMs, goal, stopOnGoal, soundEnabled, soundTone, vibrateEnabled]);

  useEffect(() => {
    sessionCountRef.current = sessionCount;
  }, [sessionCount]);

  useEffect(() => {
    isRunningRef.current = isRunning;
  }, [isRunning]);

  // Apply theme & update mobile browser status bar color
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    const t = THEMES.find((x) => x.id === theme);
    if (meta && t) meta.setAttribute('content', t.meta);
  }, [theme]);

  // Persist to localStorage (exact same key & shape)
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          theme,
          mode,
          mantra,
          soundEnabled,
          soundTone,
          vibrateEnabled,
          wakeLockEnabled,
          hours,
          minutes,
          seconds,
          goal,
          stopOnGoal,
          todayDate,
          todayJaps,
          lifetimeJaps,
          streak,
          lastActiveDate,
          history
        })
      );
    } catch {}
  }, [
    theme,
    mode,
    mantra,
    soundEnabled,
    soundTone,
    vibrateEnabled,
    wakeLockEnabled,
    hours,
    minutes,
    seconds,
    goal,
    stopOnGoal,
    todayDate,
    todayJaps,
    lifetimeJaps,
    streak,
    lastActiveDate,
    history
  ]);

  // Track session elapsed time accurately across pause/resume
  useEffect(() => {
    if (!isRunning) {
      sessionStartMsRef.current = null;
      return;
    }
    sessionStartMsRef.current = Date.now() - sessionElapsedSec * 1000;
    const id = setInterval(() => {
      if (sessionStartMsRef.current) {
        setSessionElapsedSec(Math.floor((Date.now() - sessionStartMsRef.current) / 1000));
      }
    }, 500);
    return () => clearInterval(id);
  }, [isRunning]);

  // Wake Lock management
  const requestWakeLock = useCallback(async () => {
    if (!('wakeLock' in navigator)) return;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener('release', () => {
        wakeLockRef.current = null;
        setWakeLockActive(false);
      });
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {}
      wakeLockRef.current = null;
      setWakeLockActive(false);
    }
  }, []);

  useEffect(() => {
    if (wakeLockEnabled) requestWakeLock();
    else releaseWakeLock();
  }, [wakeLockEnabled, requestWakeLock, releaseWakeLock]);

  const stopWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.postMessage('stop');
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  const pauseTimer = useCallback(() => {
    if (!isRunningRef.current) return;
    const rem = Math.max(0, cycleEndTimeRef.current - Date.now());
    remainingMsRef.current = rem;
    setRemainingMs(rem);
    isRunningRef.current = false;
    setIsRunning(false);
    stopWorker();
    stopKeepAliveAudio();
    setKeepAliveActive(false);
  }, [stopWorker]);

  const applyIncrements = useCallback(
    (count) => {
      if (count <= 0) return;
      const {
        goal: g,
        stopOnGoal: stopAtG,
        soundEnabled: snd,
        soundTone: tone,
        vibrateEnabled: vib
      } = configRef.current;
      const currentSession = sessionCountRef.current;

      let inc = count;
      let reachedGoalNow = false;

      if (g > 0 && stopAtG) {
        const left = Math.max(0, g - currentSession);
        if (left === 0) {
          pauseTimer();
          return;
        }
        if (inc >= left) {
          inc = left;
          reachedGoalNow = true;
        }
      } else if (g > 0 && !goalReachedRef.current) {
        if (currentSession < g && currentSession + inc >= g) {
          reachedGoalNow = true;
        }
      }

      const prevMalas = Math.floor(currentSession / 108);
      const nextSession = currentSession + inc;
      const nextMalas = Math.floor(nextSession / 108);

      sessionCountRef.current = nextSession;
      setSessionCount(nextSession);
      setPulseKey((k) => k + 1);

      const today = getLocalDateString();
      const yesterday = getYesterdayDateString();
      setTodayDate((prevDate) => {
        if (prevDate !== today) {
          setTodayJaps(inc);
          return today;
        }
        setTodayJaps((prev) => prev + inc);
        return prevDate;
      });
      setLifetimeJaps((prev) => prev + inc);
      setLastActiveDate((prevActive) => {
        if (prevActive !== today) {
          setStreak((prevStreak) => (prevActive === yesterday ? prevStreak + 1 : 1));
          return today;
        }
        return prevActive;
      });

      if (reachedGoalNow) {
        goalReachedRef.current = true;
        setGoalBanner(`Target goal of ${g.toLocaleString()} japs completed.`);
        if (snd) playGoalChime();
        if (vib) triggerHaptic([80, 60, 80, 60, 140]);
        if (stopAtG) pauseTimer();
      } else if (nextMalas > prevMalas) {
        if (snd) playTempleBell();
        if (vib) triggerHaptic([70, 50, 110]);
      } else {
        if (snd) playBeadClick(tone);
        if (vib) triggerHaptic(20);
      }
    },
    [pauseTimer]
  );

  const processTick = useCallback(() => {
    if (!isRunningRef.current) return;
    const now = Date.now();
    const intervalMs = configRef.current.effectiveIntervalMs;

    if (now >= cycleEndTimeRef.current) {
      const overdue = now - cycleEndTimeRef.current;
      const completed = 1 + Math.floor(overdue / intervalMs);
      cycleEndTimeRef.current += completed * intervalMs;
      const rem = Math.max(0, cycleEndTimeRef.current - now);
      remainingMsRef.current = rem;
      setRemainingMs(rem);
      applyIncrements(completed);
    } else {
      const rem = cycleEndTimeRef.current - now;
      remainingMsRef.current = rem;
      setRemainingMs(rem);
    }
  }, [applyIncrements]);

  const startTimer = useCallback(() => {
    if (mode !== 'auto') return;
    if (goal > 0 && stopOnGoal && sessionCountRef.current >= goal) {
      setGoalBanner(`Goal of ${goal.toLocaleString()} already reached. Reset or raise goal.`);
      return;
    }

    ensureAudioContext();
    setKeepAliveActive(startKeepAliveAudio());

    const intervalMs = configRef.current.effectiveIntervalMs;
    let rem = remainingMsRef.current;
    if (rem <= 0 || rem > intervalMs) rem = intervalMs;

    remainingMsRef.current = rem;
    setRemainingMs(rem);
    cycleEndTimeRef.current = Date.now() + rem;
    if (!sessionStartMsRef.current) sessionStartMsRef.current = Date.now();
    isRunningRef.current = true;
    setIsRunning(true);

    stopWorker();
    const w = new Worker(new URL('./workers/timerWorker.js', import.meta.url), { type: 'module' });
    w.onmessage = () => processTick();
    w.postMessage('start');
    workerRef.current = w;
  }, [goal, mode, processTick, stopOnGoal, stopWorker]);

  const handleUndoOne = useCallback(() => {
    if (sessionCountRef.current <= 0) return;
    sessionCountRef.current = Math.max(0, sessionCountRef.current - 1);
    setSessionCount(sessionCountRef.current);
    setTodayJaps((prev) => Math.max(0, prev - 1));
    setLifetimeJaps((prev) => Math.max(0, prev - 1));
    if (goal > 0 && sessionCountRef.current < goal) {
      goalReachedRef.current = false;
      setGoalBanner('');
    }
    if (vibrateEnabled) triggerHaptic(12);
  }, [goal, vibrateEnabled]);

  const resetSession = useCallback(() => {
    const countToLog = sessionCountRef.current;
    if (countToLog >= 10 && !window.confirm(`Reset current session (${countToLog.toLocaleString()} counts)? It will be saved to your session history.`)) {
      return;
    }
    pauseTimer();
    if (countToLog > 0) {
      const entry = {
        id: Date.now(),
        mantra: mantra.trim() || 'Radha Radha',
        count: countToLog,
        malas: Math.floor(countToLog / 108),
        intervalSec: isRapidMode ? 0.1 : Math.round(effectiveIntervalMs / 100) / 10,
        at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setHistory((prev) => [entry, ...prev].slice(0, 100));
    }
    sessionCountRef.current = 0;
    goalReachedRef.current = false;
    sessionStartMsRef.current = null;
    setSessionElapsedSec(0);
    setSessionCount(0);
    setGoalBanner('');
    remainingMsRef.current = effectiveIntervalMs;
    setRemainingMs(effectiveIntervalMs);
  }, [effectiveIntervalMs, isRapidMode, mantra, pauseTimer]);

  // Re-sync visibility & cleanup on unmount
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (wakeLockEnabled) requestWakeLock();
        if (isRunningRef.current) processTick();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stopWorker();
      stopKeepAliveAudio();
    };
  }, [processTick, requestWakeLock, stopWorker, wakeLockEnabled]);

  // Apply decimal H/M/S updates cleanly (supports strings like "1.", "1.5", "0.25")
  const syncTimerMs = (hStr, mStr, sStr) => {
    const totalMs = Math.max(
      0,
      Math.round((parseDecimal(hStr) * 3600 + parseDecimal(mStr) * 60 + parseDecimal(sStr)) * 1000)
    );
    const eff = totalMs === 0 ? RAPID_INTERVAL_MS : Math.max(50, totalMs);
    remainingMsRef.current = eff;
    setRemainingMs(eff);
    if (isRunningRef.current) {
      cycleEndTimeRef.current = Date.now() + eff;
    }
  };

  const applyQuickTimer = (h, m, s) => {
    const hs = cleanNumStr(h);
    const ms = cleanNumStr(m);
    const ss = cleanNumStr(s);
    setHoursStr(hs);
    setMinutesStr(ms);
    setSecondsStr(ss);
    syncTimerMs(hs, ms, ss);
  };

  const nudgeSeconds = (delta) => {
    const next = Math.max(0, Math.round((seconds + delta) * 100) / 100);
    const ss = cleanNumStr(next);
    setSecondsStr(ss);
    syncTimerMs(hoursStr, minutesStr, ss);
  };

  // Manual Tap + Spacebar + Undo hotkey
  const handleManualTap = useCallback(() => {
    if (mode !== 'manual') return;
    ensureAudioContext();
    if (!sessionStartMsRef.current) sessionStartMsRef.current = Date.now();
    applyIncrements(1);
  }, [applyIncrements, mode]);

  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space' && mode === 'manual' && tag !== 'BUTTON') {
        e.preventDefault();
        handleManualTap();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndoOne();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleManualTap, handleUndoOne, mode]);

  // Derived Mala & Precision Decimal Countdown Display
  const completedMalas = Math.floor(sessionCount / 108);
  const currentBead = sessionCount > 0 && sessionCount % 108 === 0 ? 108 : sessionCount % 108;
  const malaOffset = MALA_CIRCUMFERENCE * (1 - currentBead / 108);

  const timerProgress = isRapidMode
    ? 0
    : Math.min(1, Math.max(0, 1 - remainingMs / effectiveIntervalMs));
  const timerOffset = TIMER_CIRCUMFERENCE * timerProgress;

  const formattedCountdown = useMemo(() => {
    if (isRapidMode) return 'RAPID 0.1s';
    const secFloat = Math.max(0, remainingMs / 1000);
    if (secFloat < 60) {
      return `${secFloat.toFixed(1)}s`;
    }
    const h = Math.floor(secFloat / 3600);
    const m = Math.floor((secFloat % 3600) / 60);
    const s = secFloat % 60;
    const mm = String(m).padStart(2, '0');
    const ss = s.toFixed(s < 10 ? 1 : 0).padStart(s < 10 ? 4 : 2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }, [isRapidMode, remainingMs]);

  const japsPerMin = useMemo(() => {
    const intervalSec = effectiveIntervalMs / 1000;
    return intervalSec > 0 ? 60 / intervalSec : 0;
  }, [effectiveIntervalMs]);

  const estOneMala = formatDurationCompact((effectiveIntervalMs / 1000) * 108);
  const estGoalLeft =
    goal > sessionCount ? formatDurationCompact((effectiveIntervalMs / 1000) * (goal - sessionCount)) : null;

  const formattedIntervalLabel = useMemo(() => {
    if (isRapidMode) return '0.1s rapid';
    const totalSec = configuredMs / 1000;
    if (totalSec < 60) return `${cleanNumStr(totalSec)}s / jap`;
    return `${formatDurationCompact(totalSec)} / jap`;
  }, [configuredMs, isRapidMode]);

  const mantraDisplay = useMemo(() => getMantraDisplay(mantra), [mantra]);

  const headBead = currentBead > 0 ? BEAD_COORDS[currentBead - 1] : null;
  const sessionStatusLabel =
    mode === 'manual'
      ? 'Manual tap'
      : isRunning
        ? formattedIntervalLabel
        : sessionCount > 0
          ? 'Paused'
          : 'Ready';

  return (
    <div className="relative min-h-[100dvh] overflow-x-hidden">
      {/* Ultra-subtle warm ambient wash (no garish neon) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'radial-gradient(ellipse 70% 50% at 28% 8%, var(--ambient-1), transparent 70%), radial-gradient(ellipse 60% 45% at 85% 92%, var(--ambient-2), transparent 70%)'
        }}
      />

      <div className="mx-auto flex max-w-[1160px] flex-col gap-6 px-4 py-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:gap-8 sm:px-7 sm:py-7">
        {/* Serene Ashram Header */}
        <header
          className="flex flex-wrap items-center justify-between gap-4 border-b pb-4 sm:pb-5"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-3.5">
            <div
              className="font-devanagari flex h-10 w-10 items-center justify-center rounded-xl border text-[22px] leading-none sm:h-11 sm:w-11 sm:text-[24px]"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--border-active)',
                color: 'var(--accent-text)',
                lineHeight: 1
              }}
              aria-hidden="true"
            >
              ॐ
            </div>
            <div>
              <h1 className="font-display text-[22px] font-medium leading-tight tracking-[-0.01em] sm:text-[26px]">
                Naam Jap Studio
              </h1>
              <p
                className="mt-0.5 text-[12px] tracking-[0.01em]"
                style={{ color: 'var(--text-muted)' }}
              >
                Sanctuary Mala &middot; 108 Beads &middot; Decimal Precision
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Utility toggles */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !soundEnabled;
                  setSoundEnabled(next);
                  if (next) {
                    ensureAudioContext();
                    playBeadClick(soundTone);
                  }
                }}
                className="flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors"
                style={{
                  backgroundColor: soundEnabled ? 'var(--accent-soft)' : 'transparent',
                  borderColor: soundEnabled ? 'var(--border-active)' : 'var(--border)',
                  color: soundEnabled ? 'var(--accent-text)' : 'var(--text-muted)'
                }}
                aria-pressed={soundEnabled}
                title="Toggle Sound"
              >
                {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">Sound</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !vibrateEnabled;
                  setVibrateEnabled(next);
                  if (next) triggerHaptic(20);
                }}
                className="flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors"
                style={{
                  backgroundColor: vibrateEnabled ? 'var(--accent-soft)' : 'transparent',
                  borderColor: vibrateEnabled ? 'var(--border-active)' : 'var(--border)',
                  color: vibrateEnabled ? 'var(--accent-text)' : 'var(--text-muted)'
                }}
                aria-pressed={vibrateEnabled}
                title="Toggle Haptic Vibration"
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Haptic</span>
              </button>

              <button
                type="button"
                onClick={() => setWakeLockEnabled((v) => !v)}
                className="flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors"
                style={{
                  backgroundColor: wakeLockEnabled ? 'var(--accent-soft)' : 'transparent',
                  borderColor: wakeLockEnabled ? 'var(--border-active)' : 'var(--border)',
                  color: wakeLockEnabled ? 'var(--accent-text)' : 'var(--text-muted)'
                }}
                aria-pressed={wakeLockEnabled}
                title="Keep Screen Awake"
              >
                <Zap className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{wakeLockActive ? 'Awake On' : 'Awake'}</span>
              </button>
            </div>

            {/* Subtle 4-Theme Switcher */}
            <div
              className="flex items-center rounded-full border p-0.5"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
              role="radiogroup"
              aria-label="Theme Switcher"
            >
              {THEMES.map((t) => {
                const Icon = t.icon;
                const active = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setTheme(t.id)}
                    className="flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                      color: active ? 'var(--accent-text)' : 'var(--text-muted)',
                      boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none'
                    }}
                    title={t.label}
                  >
                    <Icon className="h-3 w-3" />
                    <span className="hidden md:inline">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* Main Sanctuary Grid */}
        <main className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Left Sanctuary Altar (7 cols) */}
          <section className="flex flex-col gap-4 lg:col-span-7">
            {/* Mode Switcher + Mantra Input */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div
                className="flex shrink-0 rounded-xl border p-1"
                style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
              >
                <button
                  type="button"
                  onClick={() => setMode('auto')}
                  className="cursor-pointer rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium transition-colors"
                  style={{
                    backgroundColor: mode === 'auto' ? 'var(--bg-card)' : 'transparent',
                    color: mode === 'auto' ? 'var(--text-primary)' : 'var(--text-muted)',
                    boxShadow: mode === 'auto' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none'
                  }}
                >
                  Auto-Timer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pauseTimer();
                    setMode('manual');
                  }}
                  className="cursor-pointer rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium transition-colors"
                  style={{
                    backgroundColor: mode === 'manual' ? 'var(--bg-card)' : 'transparent',
                    color: mode === 'manual' ? 'var(--text-primary)' : 'var(--text-muted)',
                    boxShadow: mode === 'manual' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none'
                  }}
                >
                  Manual Tap
                </button>
              </div>

              <input
                type="text"
                value={mantra}
                maxLength={60}
                onChange={(e) => setMantra(e.target.value)}
                placeholder="Sacred name or mantra (e.g. Radha Radha)"
                aria-label="Sacred Mantra"
                className={`min-w-[180px] flex-1 rounded-xl border px-3.5 py-2 text-[13.5px] font-normal outline-none transition-colors ${
                  hasDevanagari(mantra) ? 'font-devanagari' : ''
                }`}
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)'
                }}
              />
            </div>

            {/* Quiet Mantra Presets */}
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {MANTRA_PRESETS.map((p) => {
                const active = mantra.trim().toLowerCase() === p.toLowerCase();
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setMantra(p)}
                    className="shrink-0 cursor-pointer rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      borderColor: active ? 'var(--border-active)' : 'var(--border)',
                      color: active ? 'var(--accent-text)' : 'var(--text-muted)'
                    }}
                  >
                    {p}
                  </button>
                );
              })}
            </div>

            {/* Meditative Mala Stage */}
            <div
              onClick={(e) => {
                if (e.target.closest('button')) return;
                handleManualTap();
              }}
              className={`relative flex flex-col items-center gap-6 overflow-hidden rounded-[1.75rem] border px-5 py-8 transition-colors sm:gap-7 sm:px-10 sm:py-11 ${
                mode === 'manual' ? 'cursor-pointer select-none active:scale-[0.996]' : ''
              }`}
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: isRunning ? 'var(--border-active)' : 'var(--border)',
                boxShadow: 'var(--surface-shadow)'
              }}
            >
              {/* Status Line */}
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11.5px] font-medium tracking-[0.04em] uppercase">
                <span
                  className="inline-flex items-center gap-2"
                  style={{ color: isRunning ? 'var(--accent-text)' : 'var(--text-muted)' }}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${isRunning ? 'animate-pulse' : ''}`}
                    style={{
                      backgroundColor: isRunning ? 'var(--accent)' : 'var(--text-muted)',
                      opacity: isRunning ? 1 : 0.55
                    }}
                  />
                  {sessionStatusLabel}
                </span>

                {sessionElapsedSec > 0 && (
                  <>
                    <span style={{ color: 'var(--border-strong)' }}>&middot;</span>
                    <span
                      className="font-mono-num inline-flex items-center gap-1 normal-case tracking-normal"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Clock className="h-3 w-3" />
                      {formatDurationCompact(sessionElapsedSec)}
                    </span>
                  </>
                )}

                {isRunning && keepAliveActive && (
                  <>
                    <span style={{ color: 'var(--border-strong)' }}>&middot;</span>
                    <span className="normal-case tracking-normal" style={{ color: 'var(--text-muted)' }}>
                      Background sync
                    </span>
                  </>
                )}
              </div>

              {/* Sacred Mantra Centerpiece */}
              <div className="flex flex-col items-center text-center">
                {mantraDisplay.devanagari ? (
                  <p
                    key={`dev-${pulseKey}`}
                    className={`font-devanagari text-[26px] sm:text-[32px] ${
                      pulseKey > 0 ? 'animate-mantra-pulse' : ''
                    }`}
                    style={{ color: 'var(--accent-text)', lineHeight: 1.85 }}
                  >
                    {mantraDisplay.devanagari}
                  </p>
                ) : null}

                <h2
                  key={`pri-${pulseKey}`}
                  className={`${
                    mantraDisplay.primaryIsDevanagari
                      ? 'font-devanagari text-[34px] sm:text-[42px]'
                      : mantraDisplay.devanagari
                        ? 'font-display -mt-1 text-[20px] font-normal italic tracking-[0.01em] sm:text-[23px]'
                        : 'font-display text-[32px] font-medium tracking-[-0.01em] sm:text-[40px]'
                  } ${pulseKey > 0 ? 'animate-mantra-pulse' : ''}`}
                  style={{
                    color: mantraDisplay.devanagari ? 'var(--text-secondary)' : 'var(--text-primary)',
                    lineHeight: mantraDisplay.primaryIsDevanagari ? 1.85 : 1.3
                  }}
                >
                  {mantraDisplay.primary}
                </h2>
              </div>

              {/* Ultra-Crisp 108-Bead Orbital Mala Ring */}
              <div className="relative flex h-[272px] w-[272px] items-center justify-center sm:h-[328px] sm:w-[328px]">
                {pulseKey > 0 && (
                  <div
                    key={`ripple-${pulseKey}`}
                    aria-hidden="true"
                    className="animate-mala-ripple pointer-events-none absolute inset-2 rounded-full border"
                    style={{ borderColor: 'var(--border-active)' }}
                  />
                )}

                <svg
                  className="h-full w-full"
                  viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`}
                  aria-hidden="true"
                >
                  {/* 108 Individual Sacred Beads */}
                  {BEAD_COORDS.map((pt, idx) => {
                    const lit = idx < currentBead;
                    const isHead = idx + 1 === currentBead;
                    return (
                      <circle
                        key={idx}
                        cx={pt.x}
                        cy={pt.y}
                        r={isHead ? 3.5 : pt.isQuarter ? 2.6 : lit ? 2.1 : 1.6}
                        fill={
                          lit
                            ? 'var(--accent)'
                            : pt.isQuarter
                              ? 'var(--bead-guru-off)'
                              : 'var(--bead-off)'
                        }
                        opacity={isHead ? 1 : lit ? 0.92 : pt.isQuarter ? 0.9 : 0.78}
                        style={{ transition: 'fill 0.22s ease, opacity 0.22s ease' }}
                      />
                    );
                  })}

                  {/* Active bead crisp halo marker */}
                  {headBead && (
                    <circle
                      cx={headBead.x}
                      cy={headBead.y}
                      r={7}
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth="1.25"
                      opacity="0.5"
                    />
                  )}

                  {/* Subtle Sumeru / Guru Bead indicator above 12 o'clock */}
                  <circle
                    cx={SVG_CENTER}
                    cy={SVG_CENTER - BEAD_RING_RADIUS - 10}
                    r="2"
                    fill="var(--accent-2)"
                    opacity={currentBead === 108 ? '1' : '0.55'}
                  />

                  {/* Orbital Mala Track & Progress Arc */}
                  <g transform={`rotate(-90 ${SVG_CENTER} ${SVG_CENTER})`}>
                    <circle
                      cx={SVG_CENTER}
                      cy={SVG_CENTER}
                      r={MALA_RADIUS}
                      fill="none"
                      stroke="var(--ring-track)"
                      strokeWidth="3"
                    />
                    <circle
                      cx={SVG_CENTER}
                      cy={SVG_CENTER}
                      r={MALA_RADIUS}
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeDasharray={MALA_CIRCUMFERENCE}
                      strokeDashoffset={malaOffset}
                      style={{ transition: 'stroke-dashoffset 0.28s cubic-bezier(0.22, 1, 0.36, 1)' }}
                    />

                    {/* Inner Precision Interval Countdown Ring */}
                    {mode === 'auto' && (
                      <>
                        <circle
                          cx={SVG_CENTER}
                          cy={SVG_CENTER}
                          r={TIMER_RADIUS}
                          fill="none"
                          stroke="var(--ring-inner)"
                          strokeWidth="1.75"
                        />
                        <circle
                          cx={SVG_CENTER}
                          cy={SVG_CENTER}
                          r={TIMER_RADIUS}
                          fill="none"
                          stroke="var(--accent-2)"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeDasharray={TIMER_CIRCUMFERENCE}
                          strokeDashoffset={timerOffset}
                          style={{ transition: 'stroke-dashoffset 0.06s linear' }}
                        />
                      </>
                    )}
                  </g>
                </svg>

                {/* Serene Center Counter Readout */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span
                    className={`font-mono-num font-medium leading-none tracking-[-0.04em] ${
                      sessionCount >= 10000
                        ? 'text-[38px] sm:text-[46px]'
                        : sessionCount >= 1000
                          ? 'text-[46px] sm:text-[56px]'
                          : 'text-[54px] sm:text-[66px]'
                    }`}
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {sessionCount.toLocaleString()}
                  </span>

                  <div
                    className="font-mono-num mt-3 flex items-center gap-2 text-[12px] font-normal"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span>{currentBead} / 108</span>
                    <span style={{ color: 'var(--border-strong)' }}>&middot;</span>
                    <span>
                      {completedMalas} {completedMalas === 1 ? 'mala' : 'malas'}
                    </span>
                  </div>

                  {mode === 'auto' && (
                    <span
                      className="font-mono-num mt-3.5 rounded-full border px-3 py-0.5 text-[11.5px] font-medium"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--border-active)',
                        color: 'var(--accent-text)'
                      }}
                    >
                      {formattedCountdown}
                    </span>
                  )}
                </div>
              </div>

              {/* Manual Tap Guidance */}
              {mode === 'manual' && (
                <p
                  className="-mt-1 text-center text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Tap anywhere inside the sanctuary or press{' '}
                  <kbd
                    className="font-mono-num rounded border px-1.5 py-0.5 text-[11px]"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-secondary)'
                    }}
                  >
                    Space
                  </kbd>{' '}
                  for +1 &middot;{' '}
                  <kbd
                    className="font-mono-num rounded border px-1.5 py-0.5 text-[11px]"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-secondary)'
                    }}
                  >
                    Ctrl+Z
                  </kbd>{' '}
                  to undo
                </p>
              )}

              {/* Goal Completion Notice */}
              {goalBanner && (
                <div
                  className="rounded-xl border px-4 py-2 text-center text-[12.5px] font-medium"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--border-active)',
                    color: 'var(--accent-text)'
                  }}
                >
                  {goalBanner}
                </div>
              )}

              {/* Primary Dignified Action Controls */}
              <div className="flex w-full max-w-[360px] gap-2.5 pt-1">
                {mode === 'auto' && (
                  <button
                    type="button"
                    onClick={() => (isRunning ? pauseTimer() : startTimer())}
                    className="flex min-h-[48px] flex-[1.5] cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-[14px] font-medium transition-colors active:scale-[0.985]"
                    style={{
                      backgroundColor: 'var(--accent-solid)',
                      color: 'var(--accent-ink)'
                    }}
                  >
                    {isRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    <span>
                      {isRunning
                        ? 'Pause'
                        : sessionCount > 0 && remainingMs < effectiveIntervalMs
                          ? 'Resume'
                          : 'Start'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={sessionCount <= 0}
                  onClick={handleUndoOne}
                  className="flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-[13.5px] font-medium transition-colors hover:bg-[var(--bg-hover)] active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-35"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)'
                  }}
                  title="Undo last count (-1)"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span className="font-mono-num">-1</span>
                </button>

                <button
                  type="button"
                  onClick={resetSession}
                  className="flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-[13.5px] font-medium transition-colors hover:bg-[var(--bg-hover)] active:scale-[0.985]"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)'
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              </div>

              {/* Ultra-thin serene countdown hairline along bottom edge */}
              {mode === 'auto' && (
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
                  style={{ backgroundColor: 'var(--ring-track)' }}
                  aria-hidden="true"
                >
                  <div
                    className="h-full transition-[width] duration-75"
                    style={{
                      width: isRapidMode
                        ? isRunning
                          ? '100%'
                          : '0%'
                        : `${(1 - timerProgress) * 100}%`,
                      backgroundColor: 'var(--accent)'
                    }}
                  />
                </div>
              )}
            </div>
          </section>

          {/* Right Quiet Controls & Sadhana Journal (5 cols) */}
          <aside className="flex flex-col gap-4 lg:col-span-5">
            {/* Precision Decimal Timer Card */}
            <section
              className={`rounded-2xl border p-5 transition-opacity sm:p-6 ${
                mode === 'manual' ? 'pointer-events-none opacity-45' : ''
              }`}
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border)',
                boxShadow: 'var(--surface-shadow)'
              }}
            >
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-[13.5px] font-medium">
                  <Timer className="h-4 w-4" style={{ color: 'var(--accent-text)' }} />
                  Interval Timer
                </h2>
                <span
                  className="font-mono-num rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--border-active)',
                    color: 'var(--accent-text)'
                  }}
                >
                  {formattedIntervalLabel}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {[
                  {
                    label: 'Hours',
                    val: hoursStr,
                    onChange: (v) => {
                      setHoursStr(v);
                      syncTimerMs(v, minutesStr, secondsStr);
                    }
                  },
                  {
                    label: 'Minutes',
                    val: minutesStr,
                    onChange: (v) => {
                      setMinutesStr(v);
                      syncTimerMs(hoursStr, v, secondsStr);
                    }
                  },
                  {
                    label: 'Seconds',
                    val: secondsStr,
                    onChange: (v) => {
                      setSecondsStr(v);
                      syncTimerMs(hoursStr, minutesStr, v);
                    }
                  }
                ].map((field) => (
                  <div key={field.label} className="flex flex-col gap-1.5">
                    <label
                      className="text-[11px] font-medium"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {field.label}
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.1"
                      value={field.val}
                      onChange={(e) => field.onChange(e.target.value)}
                      onBlur={(e) => {
                        const clean = cleanNumStr(e.target.value);
                        field.onChange(clean);
                      }}
                      className="font-mono-num w-full rounded-xl border py-2.5 text-center text-[15px] font-medium outline-none transition-colors"
                      style={{
                        backgroundColor: 'var(--bg-input)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)'
                      }}
                    />
                  </div>
                ))}
              </div>

              {/* Fine Decimal Stepper Controls (-0.5, -0.1, +0.1, +0.5) */}
              <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                {[
                  { label: '-0.5s', d: -0.5 },
                  { label: '-0.1s', d: -0.1 },
                  { label: '+0.1s', d: 0.1 },
                  { label: '+0.5s', d: 0.5 }
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => nudgeSeconds(btn.d)}
                    className="font-mono-num flex cursor-pointer items-center justify-center gap-0.5 rounded-lg border py-1.5 text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-hover)] active:scale-95"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)'
                    }}
                  >
                    {btn.d < 0 ? <Minus className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                    <span>{Math.abs(btn.d)}s</span>
                  </button>
                ))}
              </div>

              {/* Quick Decimal Preset Chips */}
              <div className="mt-3.5 flex flex-wrap gap-1.5">
                {QUICK_TIMERS.map((chip) => {
                  const active =
                    Math.abs(chip.h - hours) < 0.001 &&
                    Math.abs(chip.m - minutes) < 0.001 &&
                    Math.abs(chip.s - seconds) < 0.001;
                  return (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => applyQuickTimer(chip.h, chip.m, chip.s)}
                      className="cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                        borderColor: active ? 'var(--border-active)' : 'var(--border)',
                        color: active ? 'var(--accent-text)' : 'var(--text-muted)'
                      }}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              {/* Pace & Estimated Duration */}
              <div
                className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3.5 text-[11.5px]"
                style={{
                  borderColor: 'var(--border)',
                  color: 'var(--text-muted)'
                }}
              >
                <span>
                  Pace{' '}
                  <strong
                    className="font-mono-num ml-0.5 font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {japsPerMin.toFixed(1)}/min
                  </strong>
                </span>
                <span>
                  1 mala{' '}
                  <strong
                    className="font-mono-num ml-0.5 font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {estOneMala}
                  </strong>
                </span>
                {estGoalLeft && (
                  <span>
                    ETA{' '}
                    <strong
                      className="font-mono-num ml-0.5 font-medium"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      {estGoalLeft}
                    </strong>
                  </span>
                )}
              </div>
            </section>

            {/* Target Goal & Chant Tone Card */}
            <section
              className="rounded-2xl border p-5 sm:p-6"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border)',
                boxShadow: 'var(--surface-shadow)'
              }}
            >
              <div className="mb-3.5 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-[13.5px] font-medium">
                  <Target className="h-4 w-4" style={{ color: 'var(--accent-text)' }} />
                  Goal &amp; Sound Tone
                </h2>
                <label
                  className="flex cursor-pointer items-center gap-2 text-[12px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <input
                    type="checkbox"
                    checked={stopOnGoal}
                    onChange={(e) => setStopOnGoal(e.target.checked)}
                    className="h-3.5 w-3.5 cursor-pointer accent-[var(--accent)]"
                  />
                  Stop at goal
                </label>
              </div>

              <input
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={goal > 0 ? goal : ''}
                placeholder="No limit (0)"
                aria-label="Target Goal Count"
                onChange={(e) => {
                  const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                  setGoal(val);
                  goalReachedRef.current = val > 0 && sessionCount >= val;
                  if (!goalReachedRef.current) setGoalBanner('');
                }}
                className="font-mono-num w-full rounded-xl border px-3.5 py-2.5 text-[14px] font-medium outline-none transition-colors"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)'
                }}
              />

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {QUICK_GOALS.map((gChip) => {
                  const active = goal === gChip.value;
                  return (
                    <button
                      key={gChip.label}
                      type="button"
                      onClick={() => {
                        setGoal(gChip.value);
                        goalReachedRef.current = gChip.value > 0 && sessionCount >= gChip.value;
                        if (!goalReachedRef.current) setGoalBanner('');
                      }}
                      className="cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                        borderColor: active ? 'var(--border-active)' : 'var(--border)',
                        color: active ? 'var(--accent-text)' : 'var(--text-muted)'
                      }}
                    >
                      {gChip.label}
                    </button>
                  );
                })}
              </div>

              {/* Chant Sound Tone Selector */}
              <div
                className="mt-4 flex items-center justify-between gap-2 border-t pt-3.5"
                style={{ borderColor: 'var(--border)' }}
              >
                <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  Bead tone
                </span>
                <div className="flex gap-1.5">
                  {TONES.map((t) => {
                    const active = soundTone === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSoundTone(t.id);
                          setSoundEnabled(true);
                          ensureAudioContext();
                          playBeadClick(t.id);
                        }}
                        className="cursor-pointer rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                          borderColor: active ? 'var(--border-active)' : 'var(--border)',
                          color: active ? 'var(--accent-text)' : 'var(--text-muted)'
                        }}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Sadhana Stats & Session History */}
            <section
              className="rounded-2xl border p-5 sm:p-6"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border)',
                boxShadow: 'var(--surface-shadow)'
              }}
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-[13.5px] font-medium">
                  <History className="h-4 w-4" style={{ color: 'var(--accent-text)' }} />
                  Sadhana Journal
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    if (!window.confirm('Clear all saved Sadhana stats & history?')) return;
                    setTodayJaps(0);
                    setLifetimeJaps(0);
                    setStreak(0);
                    setLastActiveDate(null);
                    setHistory([]);
                  }}
                  className="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { label: "Today's japs", value: todayJaps.toLocaleString(), icon: Sparkles },
                  { label: 'Lifetime japs', value: lifetimeJaps.toLocaleString(), icon: InfinityIcon },
                  { label: 'Total malas', value: Math.floor(lifetimeJaps / 108).toLocaleString(), icon: Award },
                  { label: 'Daily streak', value: `${streak}d`, icon: Flame }
                ].map((stat) => {
                  const Icon = stat.icon;
                  return (
                    <div
                      key={stat.label}
                      className="flex flex-col gap-1.5 rounded-xl border px-3.5 py-3"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border)'
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {stat.label}
                        </span>
                        <Icon className="h-3.5 w-3.5 opacity-80" style={{ color: 'var(--accent-text)' }} />
                      </div>
                      <span
                        className="font-mono-num text-[21px] font-medium leading-tight tracking-[-0.02em]"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {stat.value}
                      </span>
                    </div>
                  );
                })}
              </div>

              {history.length > 0 && (
                <div className="mt-4 border-t pt-3.5" style={{ borderColor: 'var(--border)' }}>
                  <div
                    className="mb-2 text-[10.5px] font-medium uppercase tracking-[0.06em]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Recent Sessions
                  </div>
                  <div className="max-h-36 overflow-y-auto pr-1">
                    {history.slice(0, 6).map((item, idx) => (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-2 py-2 text-[12px] ${
                          idx > 0 ? 'border-t' : ''
                        }`}
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <span
                          className={`truncate font-normal ${hasDevanagari(item.mantra) ? 'font-devanagari' : ''}`}
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {item.mantra}
                        </span>
                        <span
                          className="font-mono-num shrink-0 text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {item.count.toLocaleString()} &middot; {item.intervalSec}s &middot; {item.at}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </aside>
        </main>
      </div>
    </div>
  );
}
