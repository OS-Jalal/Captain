import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { api, explain } from './api';
import { fa } from './format';

export function useHash() {
  const read = () => window.location.hash.replace(/^#\/?/, '');
  const [hash, setHash] = useState(read);
  useEffect(() => {
    const update = () => setHash(read());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return hash;
}

export function useLoad<T>(path: string) {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>({ path });
  const latest = useRef(path);
  latest.current = path;
  const reload = useCallback(async () => {
    try {
      const data = await api<T>('GET', path);
      if (latest.current === path) setState({ path, data });
    } catch (e) {
      if (latest.current === path) setState({ path, error: explain(e) });
    }
  }, [path]);
  useEffect(() => void reload(), [reload]);
  const setData = useCallback((data: T) => setState({ path, data }), [path]);
  const current = state.path === path ? state : { path };
  return { data: current.data, error: current.error, reload, setData };
}

/** Runs an action, blocks a second click meanwhile, and keeps its error text. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      return true;
    } catch (e) {
      setError(explain(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

export const Alert = ({ children }: { children?: ReactNode }) => (children ? <p className="alert" role="alert">{children}</p> : null);
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="empty">
    <strong>{title}</strong>
    {children && <p>{children}</p>}
  </div>
);

export function Loaded<T>({ from, children }: { from: { data?: T; error?: string; reload: () => void }; children: (data: T) => ReactNode }) {
  if (from.error)
    return (
      <div className="empty">
        <Alert>{from.error}</Alert>
        <button className="btn quiet" onClick={from.reload}>دوباره امتحان کن</button>
      </div>
    );
  if (from.data === undefined) return <p className="loading" role="status">در حال آماده‌سازی…</p>;
  return <>{children(from.data)}</>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string, hintId?: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id, hint && `${id}-hint`)}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}

/** A row of answer-sheet bubbles; the filled ones show how much is done. */
export function Bubbles({ filled, total, label }: { filled: number; total: number; label: string }) {
  if (total > 12) {
    return (
      <span className="meter" role="img" aria-label={label}>
        <span style={{ inlineSize: `${Math.min(100, (filled / total) * 100)}%` }} />
      </span>
    );
  }
  return (
    <span className="bubbles" role="img" aria-label={label}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i < filled ? 'bubble on' : 'bubble'} />
      ))}
    </span>
  );
}

export function Stepper({ value, min = 0, max, label, onChange }: { value: number; min?: number; max: number; label: string; onChange: (value: number) => void }) {
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`یکی کمتر، ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output>{fa(value)}</output>
      <button type="button" aria-label={`یکی بیشتر، ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </span>
  );
}

export function ConfirmDialog({ title, children, action, busy, onConfirm, onClose }: { title: string; children: ReactNode; action: string; busy?: boolean; onConfirm: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose}>
      <h2 id={id}>{title}</h2>
      {children}
      <div className="actions">
        <button className="btn" disabled={busy} onClick={onConfirm}>{action}</button>
        <button className="btn quiet" onClick={onClose}>برگشت</button>
      </div>
    </dialog>
  );
}
