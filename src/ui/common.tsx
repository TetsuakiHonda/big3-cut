import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

// ---------- routing (hash based, GitHub Pages friendly) ----------
export function useRoute(): [string[], (path: string) => void] {
  const parse = () => (location.hash.replace(/^#\/?/, '') || 'home').split('/');
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => { setRoute(parse()); window.scrollTo(0, 0); };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((path: string) => {
    const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
    const nav = () => { location.hash = '/' + path; };
    if (doc.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) doc.startViewTransition(nav);
    else nav();
  }, []);
  return [route, go];
}
export const go = (path: string) => { location.hash = '/' + path; };

// ---------- toast ----------
interface ToastMsg { text: string; action?: { label: string; run: () => void }; ms?: number }
const ToastCtx = createContext<(m: ToastMsg) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const timer = useRef<number>(undefined);
  const show = useCallback((m: ToastMsg) => {
    clearTimeout(timer.current);
    setMsg(m);
    timer.current = window.setTimeout(() => setMsg(null), m.ms ?? 3000);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="toast" role="status">
          <span>{msg.text}</span>
          {msg.action && <button onClick={() => { msg.action!.run(); setMsg(null); }}>{msg.action.label}</button>}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

// ---------- bottom sheet ----------
export function Sheet({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  if (!open) return null;
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="handle" />
        {title && <div className="row-between" style={{ marginBottom: 14 }}><span className="h">{title}</span><button className="btn-text" onClick={onClose}>閉じる</button></div>}
        {children}
      </div>
    </>
  );
}

// ---------- number keypad sheet ----------
export function NumberSheet({ open, title, value, unit, step = 2.5, decimals = true, onClose, onDone }: {
  open: boolean; title: string; value: number; unit?: string; step?: number; decimals?: boolean;
  onClose: () => void; onDone: (v: number) => void;
}) {
  const [txt, setTxt] = useState(String(value));
  const [fresh, setFresh] = useState(true);
  useEffect(() => { if (open) { setTxt(String(value)); setFresh(true); } }, [open, value]);
  const press = (k: string) => {
    setTxt((t) => {
      const cur = fresh ? '' : t;
      setFresh(false);
      if (k === '⌫') return cur.slice(0, -1);
      if (k === '.' && (cur.includes('.') || !decimals)) return cur;
      if (cur.length >= 6) return cur;
      return cur + k;
    });
  };
  const n = parseFloat(txt) || 0;
  const bump = (d: number) => { setFresh(false); setTxt(String(Math.max(0, Math.round((n + d) * 100) / 100))); };
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="stepper">
        <button className="step" onClick={() => bump(-step)}>−</button>
        <div className="val num">{txt || '0'}<span className="sub" style={{ fontSize: 15, marginLeft: 4 }}>{unit}</span></div>
        <button className="step" onClick={() => bump(step)}>＋</button>
      </div>
      <div className="keypad num">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', decimals ? '.' : '', '0', '⌫'].map((k, i) =>
          k ? <button key={i} onClick={() => press(k)}>{k}</button> : <span key={i} />)}
      </div>
      <button className="btn-primary" style={{ marginTop: 16 }} onClick={() => { onDone(n); onClose(); }}>決定</button>
    </Sheet>
  );
}

export const fmt = (n: number, d = 0) => n.toLocaleString('ja-JP', { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtKg = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));
