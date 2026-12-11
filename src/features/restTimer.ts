import { useEffect, useRef, useState } from 'react';

// Rest timer stored as an absolute end time, so it survives the app being backgrounded or reloaded.
const KEY = 'big3cut.rest';
interface Rest { endAt: number; total: number }

let audio: AudioContext | undefined;

/** Must be called from a user gesture (iOS unlocks audio only then). */
export function unlockAudio() {
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = 'playback'; // iOS 17+: play even in silent mode
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
  } catch { /* ignore */ }
}

function beep() {
  if (!audio) return;
  const t0 = audio.currentTime;
  [0, 0.25, 0.5].forEach((dt, i) => {
    const o = audio!.createOscillator();
    const g = audio!.createGain();
    o.frequency.value = i === 2 ? 1320 : 880;
    g.gain.setValueAtTime(0.0001, t0 + dt);
    g.gain.exponentialRampToValueAtTime(0.4, t0 + dt + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.18);
    o.connect(g).connect(audio!.destination);
    o.start(t0 + dt);
    o.stop(t0 + dt + 0.2);
  });
}

const read = (): Rest | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };

export function useRestTimer() {
  const [rest, setRest] = useState<Rest | null>(read);
  const [now, setNow] = useState(Date.now());
  const [flash, setFlash] = useState(false);
  const fired = useRef<number | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    const vis = () => { setRest(read()); setNow(Date.now()); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, []);

  useEffect(() => {
    if (rest && now >= rest.endAt && fired.current !== rest.endAt) {
      fired.current = rest.endAt;
      // only alert if it ended recently (not when reopening the app much later)
      if (now - rest.endAt < 5000) { beep(); setFlash(true); setTimeout(() => setFlash(false), 1900); }
    }
  }, [now, rest]);

  const start = (seconds: number) => {
    const r = { endAt: Date.now() + seconds * 1000, total: seconds };
    localStorage.setItem(KEY, JSON.stringify(r));
    setRest(r);
  };
  const add = (seconds: number) => {
    if (!rest) return;
    const r = { endAt: Math.max(Date.now(), rest.endAt) + seconds * 1000, total: rest.total + seconds };
    localStorage.setItem(KEY, JSON.stringify(r));
    setRest(r);
  };
  const stop = () => { localStorage.removeItem(KEY); setRest(null); };

  const remaining = rest ? Math.max(0, Math.ceil((rest.endAt - now) / 1000)) : 0;
  const running = !!rest && (remaining > 0 || now - rest.endAt < 60_000);
  return { running, remaining, total: rest?.total ?? 0, start, add, stop, flash };
}

/** Keep the screen on during a workout (re-acquired when returning to the app). */
export function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | undefined;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const get = async () => { try { lock = await nav.wakeLock?.request('screen'); } catch { /* not allowed */ } };
    const vis = () => { if (document.visibilityState === 'visible') get(); };
    get();
    document.addEventListener('visibilitychange', vis);
    return () => { document.removeEventListener('visibilitychange', vis); lock?.release().catch(() => {}); };
  }, []);
}
