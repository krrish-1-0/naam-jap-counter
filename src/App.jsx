import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Award,
  Bell,
  Clock,
  Download,
  Flame,
  History,
  Infinity as InfinityIcon,
  Leaf,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Target,
  Timer,
  Trash2,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  Zap
} from 'lucide-react';
import {
  ensureAudioContext,
  playBeadClick,
  playGoalChime,
  playQuarterChime,
  playTempleBell,
  startKeepAliveAudio,
  stopKeepAliveAudio,
  triggerHaptic
} from './utils/audio';

const STORAGE_KEY = 'naam_jap_studio_v1';
const HUB_URL = 'https://my-website-profiles.vercel.app';
const RAPID_INTERVAL_MS = 100;
const MAX_HISTORY = 100;

// 108-Bead Orbital Mala geometry (viewBox 0 0 320 320)
const SVG_SIZE = 320;
const SVG_CENTER = 160;
const BEAD_RING_RADIUS = 144;
const MALA_RADIUS = 128;
const TIMER_RADIUS = 114;
const MALA_CIRCUMFERENCE = 2 * Math.PI * MALA_RADIUS;
const TIMER_CIRCUMFERENCE = 2 * Math.PI * TIMER_RADIUS;

// Trimmed to 5 high-signal core presets (subtraction before addition)
const QUICK_TIMERS = [
  { label: 'Rapid', h: 0, m: 0, s: 0 },
  { label: '1s', h: 0, m: 0, s: 1 },
  { label: '1.5s', h: 0, m: 0, s: 1.5 },
  { label: '2.5s', h: 0, m: 0, s: 2.5 },
  { label: '5s', h: 0, m: 0, s: 5 }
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
  { label: 'Open', value: 0 },
  { label: '108 (1 Mala)', value: 108 },
  { label: '540 (5 Malas)', value: 540 },
  { label: '1,008', value: 1008 }
];

const THEMES = [
  { id: 'saffron', label: 'Saffron', icon: Sun, meta: '#f8f3ea' },
  { id: 'midnight', label: 'Midnight', icon: Sparkles, meta: '#14110e' },
  { id: 'emerald', label: 'Emerald', icon: Leaf, meta: '#0f1512' },
  { id: 'amoled', label: 'AMOLED', icon: Moon, meta: '#000000' }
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

function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function loadSavedState() {
  const today = getLocalDateString();
  const defaults = {
    theme: 'midnight',
    mode: 'auto',
    mantra: 'Radha Radha',
    soundEnabled: true,
    soundTone: 'bead',
    audioVolume: 0.85,
    quarterChimeEnabled: false,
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
      audioVolume:
        typeof parsed.audioVolume === 'number' && Number.isFinite(parsed.audioVolume)
          ? Math.min(1, Math.max(0, parsed.audioVolume))
          : 0.85,
      quarterChimeEnabled: Boolean(parsed.quarterChimeEnabled),
      // Fixed: preserve up to 100 saved sessions instead of silently truncating at 20
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_HISTORY) : []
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

  // Preferences & Persistent Stats (100% compatible with naam_jap_studio_v1)
  const [theme, setTheme] = useState(initial.theme);
  const [mode, setMode] = useState(initial.mode);
  const [mantra, setMantra] = useState(initial.mantra);
  const [soundEnabled, setSoundEnabled] = useState(initial.soundEnabled);
  const [soundTone, setSoundTone] = useState(initial.soundTone || 'bead');
  const [audioVolume, setAudioVolume] = useState(initial.audioVolume);
  const [quarterChimeEnabled, setQuarterChimeEnabled] = useState(initial.quarterChimeEnabled);
  const [vibrateEnabled, setVibrateEnabled] = useState(initial.vibrateEnabled);
  const [wakeLockEnabled, setWakeLockEnabled] = useState(initial.wakeLockEnabled);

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

  // UI & Pro Feature State
  const [activeTab, setActiveTab] = useState('setup'); // 'setup' | 'journal'
  const [focusMode, setFocusMode] = useState(false);
  const [storageWarning, setStorageWarning] = useState('');
  const [confirmClearJournal, setConfirmClearJournal] = useState(false);
  const [undoResetSnapshot, setUndoResetSnapshot] = useState(null);
  const [pendingImport, setPendingImport] = useState(null);
  const [importError, setImportError] = useState('');

  // Tap-to-Calibrate Pace State
  const [calibrating, setCalibrating] = useState(false);
  const [calibrationTaps, setCalibrationTaps] = useState([]);

  // Numeric parsed H/M/S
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
  const wakeLockSupported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  // Refs for accurate Web Worker + Date.now() delta loop
  const workerRef = useRef(null);
  const cycleEndTimeRef = useRef(0);
  const remainingMsRef = useRef(effectiveIntervalMs);
  const isRunningRef = useRef(false);
  const sessionCountRef = useRef(0);
  const goalReachedRef = useRef(false);
  const wakeLockRef = useRef(null);
  const sessionStartMsRef = useRef(null);
  const undoTimerRef = useRef(null);
  const fileInputRef = useRef(null);

  const configRef = useRef({
    effectiveIntervalMs,
    goal,
    stopOnGoal,
    soundEnabled,
    soundTone,
    audioVolume,
    quarterChimeEnabled,
    vibrateEnabled
  });

  useEffect(() => {
    configRef.current = {
      effectiveIntervalMs,
      goal,
      stopOnGoal,
      soundEnabled,
      soundTone,
      audioVolume,
      quarterChimeEnabled,
      vibrateEnabled
    };
  }, [
    effectiveIntervalMs,
    goal,
    stopOnGoal,
    soundEnabled,
    soundTone,
    audioVolume,
    quarterChimeEnabled,
    vibrateEnabled
  ]);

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

  // Persist to localStorage with error surfacing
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
          audioVolume,
          quarterChimeEnabled,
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
      if (storageWarning) setStorageWarning('');
    } catch {
      setStorageWarning('Browser storage is full or restricted — export a JSON backup to avoid losing progress.');
    }
  }, [
    theme,
    mode,
    mantra,
    soundEnabled,
    soundTone,
    audioVolume,
    quarterChimeEnabled,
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
    history,
    storageWarning
  ]);

  // Fixed: Track session elapsed time accurately in BOTH Auto-Timer and Manual Tap modes
  const sessionActive = isRunning || (mode === 'manual' && sessionCount > 0);
  useEffect(() => {
    if (!sessionActive) return;
    if (!sessionStartMsRef.current) {
      sessionStartMsRef.current = Date.now() - sessionElapsedSec * 1000;
    } else if (isRunning) {
      sessionStartMsRef.current = Date.now() - sessionElapsedSec * 1000;
    }
    const id = setInterval(() => {
      if (sessionStartMsRef.current) {
        setSessionElapsedSec(Math.floor((Date.now() - sessionStartMsRef.current) / 1000));
      }
    }, 500);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionActive, isRunning]);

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
        audioVolume: vol,
        quarterChimeEnabled: qChime,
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
      const prevQuarters = Math.floor(currentSession / 27);
      const nextSession = currentSession + inc;
      const nextMalas = Math.floor(nextSession / 108);
      const nextQuarters = Math.floor(nextSession / 27);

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
        const malasHit = g % 108 === 0 ? ` — ${g / 108} ${g / 108 === 1 ? 'mala' : 'malas'} fulfilled` : '';
        setGoalBanner(`${g.toLocaleString()} japs complete${malasHit}.`);
        if (snd) playGoalChime(vol);
        if (vib) triggerHaptic([80, 60, 80, 60, 140]);
        if (stopAtG) pauseTimer();
      } else if (nextMalas > prevMalas) {
        if (snd) playTempleBell(vol);
        if (vib) triggerHaptic([70, 50, 110]);
      } else if (qChime && nextQuarters > prevQuarters) {
        if (snd) playQuarterChime(vol);
        if (vib) triggerHaptic([30, 35, 30]);
      } else {
        if (snd) playBeadClick(tone, vol);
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
      setGoalBanner(`Target of ${goal.toLocaleString()} already fulfilled. Log & start a new round or raise target.`);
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

  // Calm instant reset with 6-second Undo toast (kills jarring window.confirm)
  const resetSession = useCallback(() => {
    const countToLog = sessionCountRef.current;
    const prevElapsed = sessionElapsedSec;
    pauseTimer();

    let loggedEntryId = null;
    if (countToLog > 0) {
      const entry = {
        id: Date.now(),
        mantra: mantra.trim() || 'Radha Radha',
        count: countToLog,
        malas: Math.floor(countToLog / 108),
        intervalSec: isRapidMode ? 0.1 : Math.round(effectiveIntervalMs / 100) / 10,
        at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      loggedEntryId = entry.id;
      setHistory((prev) => [entry, ...prev].slice(0, MAX_HISTORY));

      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      setUndoResetSnapshot({
        count: countToLog,
        elapsedSec: prevElapsed,
        entryId: loggedEntryId
      });
      undoTimerRef.current = setTimeout(() => {
        setUndoResetSnapshot(null);
      }, 6500);
    }

    sessionCountRef.current = 0;
    goalReachedRef.current = false;
    sessionStartMsRef.current = null;
    setSessionElapsedSec(0);
    setSessionCount(0);
    setGoalBanner('');
    remainingMsRef.current = effectiveIntervalMs;
    setRemainingMs(effectiveIntervalMs);
  }, [effectiveIntervalMs, isRapidMode, mantra, pauseTimer, sessionElapsedSec]);

  const handleRestoreReset = useCallback(() => {
    if (!undoResetSnapshot) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    sessionCountRef.current = undoResetSnapshot.count;
    setSessionCount(undoResetSnapshot.count);
    setSessionElapsedSec(undoResetSnapshot.elapsedSec);
    if (undoResetSnapshot.entryId) {
      setHistory((prev) => prev.filter((item) => item.id !== undoResetSnapshot.entryId));
    }
    setUndoResetSnapshot(null);
  }, [undoResetSnapshot]);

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
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      stopWorker();
      stopKeepAliveAudio();
    };
  }, [processTick, requestWakeLock, stopWorker, wakeLockEnabled]);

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

  // Tap-to-Calibrate Pace ("Match My Chant")
  const handleCalibrationTap = () => {
    ensureAudioContext();
    if (soundEnabled) playBeadClick(soundTone, audioVolume);
    if (vibrateEnabled) triggerHaptic(16);
    const now = Date.now();
    setCalibrationTaps((prev) => [...prev.slice(-5), now]);
  };

  const calibratedSec = useMemo(() => {
    if (calibrationTaps.length < 3) return null;
    let total = 0;
    for (let i = 1; i < calibrationTaps.length; i++) {
      total += calibrationTaps[i] - calibrationTaps[i - 1];
    }
    const avgSec = total / (calibrationTaps.length - 1) / 1000;
    return Math.max(0.2, Math.round(avgSec * 10) / 10);
  }, [calibrationTaps]);

  const applyCalibratedPace = () => {
    if (!calibratedSec) return;
    applyQuickTimer(0, 0, calibratedSec);
    setCalibrating(false);
    setCalibrationTaps([]);
  };

  // Manual Tap
  const handleManualTap = useCallback(() => {
    if (mode !== 'manual') return;
    ensureAudioContext();
    if (!sessionStartMsRef.current) sessionStartMsRef.current = Date.now();
    applyIncrements(1);
  }, [applyIncrements, mode]);

  // Global keyboard shortcuts: Space, Ctrl/Cmd+Z, F (Focus Mode), Esc
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Escape' && focusMode) {
        e.preventDefault();
        setFocusMode(false);
      } else if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setFocusMode((v) => !v);
      } else if (e.code === 'Space' && tag !== 'BUTTON') {
        e.preventDefault();
        if (mode === 'manual') {
          handleManualTap();
        } else {
          if (isRunningRef.current) pauseTimer();
          else startTimer();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndoOne();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode, handleManualTap, handleUndoOne, mode, pauseTimer, startTimer]);

  // Backup Export (JSON + CSV) & Validated JSON Import
  const handleExportJSON = () => {
    const payload = {
      schema: STORAGE_KEY,
      exportedAt: new Date().toISOString(),
      data: {
        theme,
        mode,
        mantra,
        soundEnabled,
        soundTone,
        audioVolume,
        quarterChimeEnabled,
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
      }
    };
    downloadBlob(
      JSON.stringify(payload, null, 2),
      `naam-jap-backup-${getLocalDateString()}.json`,
      'application/json'
    );
  };

  const handleExportCSV = () => {
    const rows = [
      ['Session ID', 'Mantra', 'Japs', 'Malas', 'Interval (s)', 'Logged Time'].join(','),
      ...history.map((item) =>
        [
          item.id,
          `"${String(item.mantra || '').replace(/"/g, '""')}"`,
          item.count,
          item.malas,
          item.intervalSec,
          `"${String(item.at || '').replace(/"/g, '""')}"`
        ].join(',')
      )
    ];
    downloadBlob(rows.join('\n'), `naam-jap-sessions-${getLocalDateString()}.csv`, 'text/csv');
  };

  const handleImportFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportError('');
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const data = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
        if (typeof data.lifetimeJaps !== 'number' && !Array.isArray(data.history)) {
          setImportError('File does not look like a Naam Jap Studio backup.');
          return;
        }
        setPendingImport(data);
      } catch {
        setImportError('Could not read JSON file. Check that it is an unmodified backup.');
      }
    };
    reader.readAsText(file);
  };

  const confirmImportBackup = () => {
    if (!pendingImport) return;
    const d = pendingImport;
    if (d.theme) setTheme(d.theme);
    if (d.mode) setMode(d.mode);
    if (typeof d.mantra === 'string') setMantra(d.mantra);
    if (typeof d.todayJaps === 'number') setTodayJaps(d.todayJaps);
    if (typeof d.lifetimeJaps === 'number') setLifetimeJaps(d.lifetimeJaps);
    if (typeof d.streak === 'number') setStreak(d.streak);
    if (d.lastActiveDate !== undefined) setLastActiveDate(d.lastActiveDate);
    if (Array.isArray(d.history)) setHistory(d.history.slice(0, MAX_HISTORY));
    setPendingImport(null);
    setImportError('');
  };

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
    if (secFloat < 60) return `${secFloat.toFixed(1)}s`;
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
        ? keepAliveActive
          ? `${formattedIntervalLabel} · synced`
          : formattedIntervalLabel
        : sessionCount > 0
          ? 'Paused'
          : 'Ready';

  return (
    <div className="relative min-h-[100dvh] overflow-x-hidden naam-jap-app">
      {/* Subtle warm ambient wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'radial-gradient(ellipse 70% 50% at 28% 8%, var(--ambient-1), transparent 70%), radial-gradient(ellipse 60% 45% at 85% 92%, var(--ambient-2), transparent 70%)'
        }}
      />

      <div
        className={`mx-auto flex flex-col px-4 py-3 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5 ${
          focusMode ? 'max-w-[720px] gap-4' : 'max-w-[1200px] gap-5 sm:gap-6'
        }`}
      >
        {/* Slim Studio Header (Hidden in Focus Mode except subtle exit bar) */}
        {focusMode ? (
          <div className="flex items-center justify-between pt-1">
            <span
              className="text-[11.5px] font-medium uppercase tracking-[0.08em]"
              style={{ color: 'var(--text-muted)' }}
            >
              Sanctuary Focus
            </span>
            <button
              type="button"
              onClick={() => setFocusMode(false)}
              className="nj-icon-btn flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)'
              }}
              title="Exit Focus Mode (Esc or F)"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              <span>Exit Focus</span>
            </button>
          </div>
        ) : (
          <header
            className="flex flex-wrap items-center justify-between gap-3 border-b pb-3.5"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-3">
              <div
                className="font-devanagari flex h-9 w-9 items-center justify-center rounded-xl border text-[20px] leading-none sm:h-10 sm:w-10 sm:text-[22px]"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--border-active)',
                  color: 'var(--accent-text)'
                }}
                aria-hidden="true"
              >
                ॐ
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="font-display text-[20px] font-medium leading-tight tracking-[-0.01em] sm:text-[23px]">
                    Naam Jap Studio
                  </h1>
                  <a
                    href={HUB_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="hidden items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)] sm:inline-flex"
                    style={{
                      borderColor: 'var(--border)',
                      color: 'var(--text-muted)'
                    }}
                    title="Return to Studio Hub"
                  >
                    <ArrowLeft className="h-2.5 w-2.5" />
                    Hub
                  </a>
                </div>
                <p className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  108-Bead Sanctuary Mala &middot; Decimal Precision
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setFocusMode(true)}
                className="nj-icon-btn flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: 'transparent',
                  borderColor: 'var(--border)',
                  color: 'var(--text-secondary)'
                }}
                title="Sanctuary Focus Mode (F)"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Focus</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !soundEnabled;
                  setSoundEnabled(next);
                  if (next) {
                    ensureAudioContext();
                    playBeadClick(soundTone, audioVolume);
                  }
                }}
                className="nj-icon-btn flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium"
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
                className="nj-icon-btn flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium"
                style={{
                  backgroundColor: vibrateEnabled ? 'var(--accent-soft)' : 'transparent',
                  borderColor: vibrateEnabled ? 'var(--border-active)' : 'var(--border)',
                  color: vibrateEnabled ? 'var(--accent-text)' : 'var(--text-muted)'
                }}
                aria-pressed={vibrateEnabled}
                title="Toggle Haptic Vibration"
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Haptic</span>
              </button>

              <button
                type="button"
                onClick={() => setWakeLockEnabled((v) => !v)}
                disabled={!wakeLockSupported}
                className="nj-icon-btn flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium disabled:cursor-not-allowed disabled:opacity-40"
                style={{
                  backgroundColor: wakeLockEnabled ? 'var(--accent-soft)' : 'transparent',
                  borderColor: wakeLockEnabled ? 'var(--border-active)' : 'var(--border)',
                  color: wakeLockEnabled ? 'var(--accent-text)' : 'var(--text-muted)'
                }}
                aria-pressed={wakeLockEnabled}
                title={wakeLockSupported ? 'Keep Screen Awake' : 'Screen Wake Lock not supported in this browser'}
              >
                <Zap className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">{wakeLockActive ? 'Awake' : 'Wake'}</span>
              </button>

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
                      className="flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                        color: active ? 'var(--accent-text)' : 'var(--text-muted)'
                      }}
                      title={t.label}
                    >
                      <Icon className="h-3 w-3" />
                      <span className="hidden xl:inline">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </header>
        )}

        {/* Storage Warning Banner (only if localStorage fails) */}
        {storageWarning && (
          <div
            role="alert"
            className="rounded-xl border px-4 py-2.5 text-[12.5px]"
            style={{
              backgroundColor: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--danger)'
            }}
          >
            {storageWarning}
          </div>
        )}

        {/* Reversible Undo Reset Toast */}
        {undoResetSnapshot && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-[12.5px]"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-active)',
              color: 'var(--text-primary)'
            }}
          >
            <span>
              Logged <strong>{undoResetSnapshot.count.toLocaleString()}</strong> japs to your Journal.
            </span>
            <button
              type="button"
              onClick={handleRestoreReset}
              className="cursor-pointer rounded-lg px-2.5 py-1 text-[12px] font-semibold"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent-text)'
              }}
            >
              Undo reset
            </button>
          </div>
        )}

        {/* Main Workspace Grid */}
        <main
          className={
            focusMode
              ? 'nj-focus-stage'
              : 'grid grid-cols-1 items-start gap-5 lg:grid-cols-12 lg:gap-7'
          }
        >
          {/* Left Sanctuary Altar (7 cols on desktop, full width in Focus Mode) */}
          <section className={`flex flex-col gap-3.5 ${focusMode ? 'w-full' : 'lg:col-span-7'}`}>
            {/* Compact Mode Switcher + Mantra Input (hidden in Focus Mode) */}
            {!focusMode && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="flex shrink-0 rounded-xl border p-1"
                    style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setMode('auto')}
                      className="cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors"
                      style={{
                        backgroundColor: mode === 'auto' ? 'var(--bg-card)' : 'transparent',
                        color: mode === 'auto' ? 'var(--text-primary)' : 'var(--text-muted)'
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
                      className="cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors"
                      style={{
                        backgroundColor: mode === 'manual' ? 'var(--bg-card)' : 'transparent',
                        color: mode === 'manual' ? 'var(--text-primary)' : 'var(--text-muted)'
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
                    placeholder="Sacred name or mantra"
                    aria-label="Sacred Mantra"
                    className={`min-w-[160px] flex-1 rounded-xl border px-3.5 py-2 text-[13.5px] outline-none transition-colors ${
                      hasDevanagari(mantra) ? 'font-devanagari' : ''
                    }`}
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)'
                    }}
                  />
                </div>

                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {MANTRA_PRESETS.map((p) => {
                    const active = mantra.trim().toLowerCase() === p.toLowerCase();
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setMantra(p)}
                        className="shrink-0 cursor-pointer rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors"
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
              </>
            )}

            {/* Meditative Mala Stage */}
            <div
              onClick={(e) => {
                if (e.target.closest('button')) return;
                handleManualTap();
              }}
              className={`relative flex flex-col items-center gap-5 overflow-hidden rounded-[1.5rem] border px-5 py-6 transition-colors sm:gap-6 sm:px-9 sm:py-9 ${
                mode === 'manual' ? 'cursor-pointer select-none active:scale-[0.996]' : ''
              }`}
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: isRunning ? 'var(--border-active)' : 'var(--border)',
                boxShadow: 'var(--surface-shadow)'
              }}
            >
              {/* Quiet Unified Status Line */}
              <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11.5px] font-medium tracking-[0.04em] uppercase">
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
              </div>

              {/* Sacred Mantra Centerpiece */}
              <div className="flex flex-col items-center text-center">
                {mantraDisplay.devanagari && (
                  <p
                    key={`dev-${pulseKey}`}
                    className={`font-devanagari text-[24px] sm:text-[30px] ${
                      pulseKey > 0 ? 'animate-mantra-pulse' : ''
                    }`}
                    style={{ color: 'var(--accent-text)', lineHeight: 1.75 }}
                  >
                    {mantraDisplay.devanagari}
                  </p>
                )}

                <h2
                  key={`pri-${pulseKey}`}
                  className={`${
                    mantraDisplay.primaryIsDevanagari
                      ? 'font-devanagari text-[32px] sm:text-[40px]'
                      : mantraDisplay.devanagari
                        ? 'font-display -mt-1 text-[19px] font-normal italic sm:text-[22px]'
                        : 'font-display text-[30px] font-medium tracking-[-0.01em] sm:text-[38px]'
                  } ${pulseKey > 0 ? 'animate-mantra-pulse' : ''}`}
                  style={{
                    color: mantraDisplay.devanagari ? 'var(--text-secondary)' : 'var(--text-primary)',
                    lineHeight: mantraDisplay.primaryIsDevanagari ? 1.75 : 1.25
                  }}
                >
                  {mantraDisplay.primary}
                </h2>
              </div>

              {/* 108-Bead Orbital Mala Ring */}
              <div className="relative flex h-[256px] w-[256px] items-center justify-center sm:h-[316px] sm:w-[316px]">
                {pulseKey > 0 && (
                  <div
                    key={`ripple-${pulseKey}`}
                    aria-hidden="true"
                    className="animate-mala-ripple pointer-events-none absolute inset-2 rounded-full border"
                    style={{ borderColor: 'var(--border-active)' }}
                  />
                )}

                <svg className="h-full w-full" viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`} aria-hidden="true">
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
                        style={{ transition: 'fill 160ms ease-out, opacity 160ms ease-out' }}
                      />
                    );
                  })}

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

                  {/* Sumeru / Guru Bead indicator at 12 o'clock */}
                  <circle
                    cx={SVG_CENTER}
                    cy={SVG_CENTER - BEAD_RING_RADIUS - 10}
                    r="2.2"
                    fill="var(--accent-2)"
                    opacity={currentBead === 108 ? '1' : '0.55'}
                  />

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
                      style={{ transition: 'stroke-dashoffset 220ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                    />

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
                          style={{ transition: 'stroke-dashoffset 60ms linear' }}
                        />
                      </>
                    )}
                  </g>
                </svg>

                {/* Center Counter Readout */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span
                    className={`font-mono-num font-medium leading-none tracking-[-0.04em] ${
                      sessionCount >= 10000
                        ? 'text-[36px] sm:text-[44px]'
                        : sessionCount >= 1000
                          ? 'text-[44px] sm:text-[54px]'
                          : 'text-[52px] sm:text-[64px]'
                    }`}
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {sessionCount.toLocaleString()}
                  </span>

                  <div
                    className="font-mono-num mt-2.5 flex items-center gap-2 text-[12px]"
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
                      className="font-mono-num mt-3 rounded-full border px-3 py-0.5 text-[11.5px] font-medium"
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

              {/* Quiet Keyboard / Tap Hint */}
              {!focusMode && (
                <p className="-mt-1 text-center text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  {mode === 'manual' ? 'Tap anywhere on the mala or press ' : 'Press '}
                  <kbd
                    className="font-mono-num rounded border px-1.5 py-0.5 text-[10.5px]"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-secondary)'
                    }}
                  >
                    Space
                  </kbd>{' '}
                  {mode === 'manual' ? 'for +1' : 'to start/pause'} &middot;{' '}
                  <kbd
                    className="font-mono-num rounded border px-1.5 py-0.5 text-[10.5px]"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-secondary)'
                    }}
                  >
                    F
                  </kbd>{' '}
                  focus
                </p>
              )}

              {/* Goal Completion Banner with 1-Click Log & New Round */}
              {goalBanner && (
                <div
                  className="flex flex-wrap items-center justify-center gap-3 rounded-xl border px-4 py-2.5 text-center text-[12.5px] font-medium"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--border-active)',
                    color: 'var(--accent-text)'
                  }}
                >
                  <span>{goalBanner}</span>
                  <button
                    type="button"
                    onClick={resetSession}
                    className="cursor-pointer rounded-lg px-2.5 py-1 text-[11.5px] font-semibold"
                    style={{
                      backgroundColor: 'var(--accent-solid)',
                      color: 'var(--accent-ink)'
                    }}
                  >
                    Log &amp; New Round
                  </button>
                </div>
              )}

              {/* Thumb-Zone Primary Action Controls */}
              <div className="flex w-full max-w-[360px] gap-2.5 pt-1">
                {mode === 'auto' && (
                  <button
                    type="button"
                    onClick={() => (isRunning ? pauseTimer() : startTimer())}
                    className="nj-btn-primary flex flex-[1.5] cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-[14px] font-medium"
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
                  className="nj-btn-secondary flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-[13.5px] font-medium disabled:cursor-not-allowed disabled:opacity-35"
                  title="Undo last count (Ctrl+Z)"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span className="font-mono-num">-1</span>
                </button>

                <button
                  type="button"
                  disabled={sessionCount <= 0}
                  onClick={resetSession}
                  className="nj-btn-secondary flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-[13.5px] font-medium disabled:cursor-not-allowed disabled:opacity-35"
                  title="Log session to journal and reset counter"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Log &amp; Reset</span>
                </button>
              </div>

              {/* Subtle countdown hairline along bottom edge */}
              {mode === 'auto' && (
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
                  style={{ backgroundColor: 'var(--ring-track)' }}
                  aria-hidden="true"
                >
                  <div
                    className="h-full transition-[width] duration-75"
                    style={{
                      width: isRapidMode ? (isRunning ? '100%' : '0%') : `${(1 - timerProgress) * 100}%`,
                      backgroundColor: 'var(--accent)'
                    }}
                  />
                </div>
              )}
            </div>
          </section>

          {/* Right Tabbed Utility Rail (Setup | Journal) — hidden in Focus Mode */}
          {!focusMode && (
            <aside className="flex flex-col gap-3.5 lg:col-span-5">
              {/* Calm 2-Tab Switcher */}
              <div
                className="grid grid-cols-2 rounded-xl border p-1"
                style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
                role="tablist"
                aria-label="Studio Panels"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'setup'}
                  onClick={() => setActiveTab('setup')}
                  className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-2 text-[12.5px] font-medium transition-colors"
                  style={{
                    backgroundColor: activeTab === 'setup' ? 'var(--bg-card)' : 'transparent',
                    color: activeTab === 'setup' ? 'var(--text-primary)' : 'var(--text-muted)'
                  }}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Practice Setup
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'journal'}
                  onClick={() => setActiveTab('journal')}
                  className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-2 text-[12.5px] font-medium transition-colors"
                  style={{
                    backgroundColor: activeTab === 'journal' ? 'var(--bg-card)' : 'transparent',
                    color: activeTab === 'journal' ? 'var(--text-primary)' : 'var(--text-muted)'
                  }}
                >
                  <History className="h-3.5 w-3.5" />
                  Sadhana Journal
                  {history.length > 0 && (
                    <span
                      className="font-mono-num rounded-full px-1.5 py-0.2 text-[10.5px]"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                    >
                      {history.length}
                    </span>
                  )}
                </button>
              </div>

              {activeTab === 'setup' ? (
                <div className="flex flex-col gap-3.5">
                  {/* Interval Timer & Tap-to-Calibrate Card */}
                  <section
                    className={`rounded-2xl border p-5 transition-opacity ${
                      mode === 'manual' ? 'pointer-events-none opacity-45' : ''
                    }`}
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border)',
                      boxShadow: 'var(--surface-shadow)'
                    }}
                  >
                    <div className="mb-3.5 flex items-center justify-between gap-2">
                      <h2 className="flex items-center gap-2 text-[13.5px] font-medium">
                        <Timer className="h-4 w-4" style={{ color: 'var(--accent-text)' }} />
                        Interval Pace
                      </h2>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCalibrating((v) => !v);
                            setCalibrationTaps([]);
                          }}
                          className="flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors"
                          style={{
                            backgroundColor: calibrating ? 'var(--accent-soft)' : 'transparent',
                            borderColor: calibrating ? 'var(--border-active)' : 'var(--border)',
                            color: calibrating ? 'var(--accent-text)' : 'var(--text-secondary)'
                          }}
                        >
                          <Activity className="h-3 w-3" />
                          Match My Chant
                        </button>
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
                    </div>

                    {/* Tap-to-Calibrate Inline Widget */}
                    {calibrating && (
                      <div
                        className="mb-4 flex flex-col gap-2.5 rounded-xl border p-3.5"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-active)'
                        }}
                      >
                        <div className="flex items-center justify-between text-[12px]">
                          <span style={{ color: 'var(--text-secondary)' }}>
                            Tap 3–5 times at your natural chant rhythm
                          </span>
                          <span className="font-mono-num text-[11.5px]" style={{ color: 'var(--accent-text)' }}>
                            {calibrationTaps.length} {calibrationTaps.length === 1 ? 'tap' : 'taps'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleCalibrationTap}
                            className="nj-btn-primary flex-1 cursor-pointer rounded-xl px-4 py-2 text-[13px] font-medium"
                          >
                            Tap on each chant
                          </button>
                          {calibratedSec && (
                            <button
                              type="button"
                              onClick={applyCalibratedPace}
                              className="nj-btn-secondary cursor-pointer rounded-xl px-3.5 py-2 text-[12.5px] font-medium"
                            >
                              Use {calibratedSec}s
                            </button>
                          )}
                        </div>
                      </div>
                    )}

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
                        <div key={field.label} className="flex flex-col gap-1">
                          <label className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                            {field.label}
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.1"
                            value={field.val}
                            onChange={(e) => field.onChange(e.target.value)}
                            onBlur={(e) => field.onChange(cleanNumStr(e.target.value))}
                            className="font-mono-num w-full rounded-xl border py-2 text-center text-[15px] font-medium outline-none"
                            style={{
                              backgroundColor: 'var(--bg-input)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)'
                            }}
                          />
                        </div>
                      ))}
                    </div>

                    {/* Fine Decimal Stepper Controls */}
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
                          className="font-mono-num flex h-9 cursor-pointer items-center justify-center gap-0.5 rounded-lg border text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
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

                    {/* 5 Core Pace Presets */}
                    <div className="mt-3 flex flex-wrap gap-1.5">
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
                            className="cursor-pointer rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors"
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
                      className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[11.5px]"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                    >
                      <span>
                        Pace{' '}
                        <strong className="font-mono-num ml-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                          {japsPerMin.toFixed(1)}/min
                        </strong>
                      </span>
                      <span>
                        1 mala{' '}
                        <strong className="font-mono-num ml-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                          {estOneMala}
                        </strong>
                      </span>
                      {estGoalLeft && (
                        <span>
                          ETA{' '}
                          <strong className="font-mono-num ml-0.5 font-medium" style={{ color: 'var(--accent-text)' }}>
                            {estGoalLeft}
                          </strong>
                        </span>
                      )}
                    </div>
                  </section>

                  {/* Target Goal & Audio Settings Card */}
                  <section
                    className="rounded-2xl border p-5"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border)',
                      boxShadow: 'var(--surface-shadow)'
                    }}
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h2 className="flex items-center gap-2 text-[13.5px] font-medium">
                        <Target className="h-4 w-4" style={{ color: 'var(--accent-text)' }} />
                        Target &amp; Sound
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
                      placeholder="Open session (no target)"
                      aria-label="Target Goal Count"
                      onChange={(e) => {
                        const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                        setGoal(val);
                        goalReachedRef.current = val > 0 && sessionCount >= val;
                        if (!goalReachedRef.current) setGoalBanner('');
                      }}
                      className="font-mono-num w-full rounded-xl border px-3.5 py-2 text-[14px] font-medium outline-none"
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
                            className="cursor-pointer rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors"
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

                    {/* Tone, Master Volume & Quarter-Mala Cue */}
                    <div
                      className="mt-4 flex flex-col gap-3 border-t pt-3.5"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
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
                                  playBeadClick(t.id, audioVolume);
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

                      <div className="flex items-center justify-between gap-3">
                        <label
                          htmlFor="nj-volume"
                          className="text-[12px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Volume
                        </label>
                        <div className="flex flex-1 max-w-[190px] items-center gap-2">
                          <input
                            id="nj-volume"
                            type="range"
                            min="0"
                            max="1"
                            step="0.05"
                            value={audioVolume}
                            onChange={(e) => setAudioVolume(parseFloat(e.target.value))}
                            onMouseUp={() => soundEnabled && playBeadClick(soundTone, audioVolume)}
                            onTouchEnd={() => soundEnabled && playBeadClick(soundTone, audioVolume)}
                            className="nj-slider w-full"
                          />
                          <span
                            className="font-mono-num w-9 text-right text-[11px]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {Math.round(audioVolume * 100)}%
                          </span>
                        </div>
                      </div>

                      <label
                        className="flex cursor-pointer items-center justify-between gap-2 text-[12px]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <span className="flex items-center gap-1.5">
                          <Bell className="h-3.5 w-3.5" style={{ color: 'var(--accent-text)' }} />
                          Quarter-mala soft cue (27 / 54 / 81)
                        </span>
                        <input
                          type="checkbox"
                          checked={quarterChimeEnabled}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setQuarterChimeEnabled(next);
                            if (next && soundEnabled) {
                              ensureAudioContext();
                              playQuarterChime(audioVolume);
                            }
                          }}
                          className="h-3.5 w-3.5 cursor-pointer accent-[var(--accent)]"
                        />
                      </label>
                    </div>
                  </section>
                </div>
              ) : (
                /* Sadhana Journal Tab (Stats, Full History, JSON/CSV Backup & Restore) */
                <section
                  className="flex flex-col gap-4 rounded-2xl border p-5"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border)',
                    boxShadow: 'var(--surface-shadow)'
                  }}
                >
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
                          className="flex flex-col gap-1 rounded-xl border px-3.5 py-3"
                          style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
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

                  {/* Session History with Calm Empty State */}
                  <div className="border-t pt-3.5" style={{ borderColor: 'var(--border)' }}>
                    <div className="mb-2 flex items-center justify-between">
                      <span
                        className="text-[10.5px] font-medium uppercase tracking-[0.06em]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Completed Sessions ({history.length})
                      </span>
                    </div>

                    {history.length === 0 ? (
                      <p
                        className="rounded-xl border border-dashed px-4 py-5 text-center text-[12.5px]"
                        style={{
                          borderColor: 'var(--border-strong)',
                          color: 'var(--text-muted)'
                        }}
                      >
                        Your completed sessions will rest here once you log a round.
                      </p>
                    ) : (
                      <div className="max-h-56 overflow-y-auto pr-1">
                        {history.map((item, idx) => (
                          <div
                            key={item.id}
                            className={`flex items-center justify-between gap-2 py-2 text-[12px] ${
                              idx > 0 ? 'border-t' : ''
                            }`}
                            style={{ borderColor: 'var(--border)' }}
                          >
                            <span
                              className={`truncate ${hasDevanagari(item.mantra) ? 'font-devanagari' : ''}`}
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
                    )}
                  </div>

                  {/* Backup, Restore & Safe Clear Footer */}
                  <div
                    className="flex flex-col gap-2.5 border-t pt-3.5"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleExportJSON}
                        className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        JSON Backup
                      </button>

                      <button
                        type="button"
                        disabled={history.length === 0}
                        onClick={handleExportCSV}
                        className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        CSV Log
                      </button>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Restore
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/json,.json"
                        onChange={handleImportFile}
                        className="hidden"
                      />

                      {!confirmClearJournal ? (
                        <button
                          type="button"
                          onClick={() => setConfirmClearJournal(true)}
                          className="ml-auto flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Clear
                        </button>
                      ) : (
                        <div className="ml-auto flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setTodayJaps(0);
                              setLifetimeJaps(0);
                              setStreak(0);
                              setLastActiveDate(null);
                              setHistory([]);
                              setConfirmClearJournal(false);
                            }}
                            className="cursor-pointer rounded-lg px-2.5 py-1 text-[11.5px] font-semibold"
                            style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                          >
                            Confirm Clear
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearJournal(false)}
                            className="cursor-pointer rounded-lg px-2 py-1 text-[11.5px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>

                    {importError && (
                      <p className="text-[12px]" style={{ color: 'var(--danger)' }}>
                        {importError}
                      </p>
                    )}

                    {pendingImport && (
                      <div
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-[12px]"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-active)'
                        }}
                      >
                        <span>
                          Restore{' '}
                          <strong>{Number(pendingImport.lifetimeJaps || 0).toLocaleString()}</strong> lifetime japs &amp;{' '}
                          <strong>{Array.isArray(pendingImport.history) ? pendingImport.history.length : 0}</strong>{' '}
                          sessions?
                        </span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={confirmImportBackup}
                            className="cursor-pointer rounded-lg px-2.5 py-1 text-[11.5px] font-semibold"
                            style={{ backgroundColor: 'var(--accent-solid)', color: 'var(--accent-ink)' }}
                          >
                            Apply
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingImport(null)}
                            className="cursor-pointer rounded-lg px-2 py-1 text-[11.5px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              )}
            </aside>
          )}
        </main>
      </div>
    </div>
  );
}
