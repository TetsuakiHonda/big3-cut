import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getProgram, getSettings, type SetRow } from '../db/schema';
import { detectPr, discardSession, finishSession } from '../db/training';
import { DAY_LABEL } from '../domain/program';
import { EXERCISES } from '../domain/exercises';
import { platesFor, stepFor } from '../domain/plates';
import type { ExerciseId, Lift } from '../domain/types';
import { LIFTS } from '../domain/types';
import { fmtKg, go, NumberSheet, Sheet, useToast } from '../ui/common';
import { Check, IPlus } from '../ui/icons';
import { unlockAudio, useRestTimer, useWakeLock } from './restTimer';

const BARBELL: ExerciseId[] = ['squat', 'bench', 'deadlift', 'rdl', 'military'];
const RPES = [6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
const PLATE_COLOR: Record<string, string> = { '25': 'var(--plate-25)', '20': 'var(--plate-20)', '15': 'var(--plate-15)', '10': 'var(--plate-10)', '5': 'var(--plate-5)' };
const PLATE_H: Record<string, number> = { '25': 62, '20': 62, '15': 54, '10': 46, '5': 34, '2.5': 28, '1.25': 22 };

export default function Workout({ sessionId }: { sessionId: number }) {
  useWakeLock();
  const toast = useToast();
  const timer = useRestTimer();
  const data = useLiveQuery(async () => {
    const [session, rows, settings, program] = await Promise.all([
      db.sessions.get(sessionId), db.sets.where('sessionId').equals(sessionId).sortBy('order'), getSettings(), getProgram(),
    ]);
    return { session, rows, settings, program };
  }, [sessionId]);
  const [sel, setSel] = useState<ExerciseId | null>(null);
  const [rpeFor, setRpeFor] = useState<number | null>(null);
  const [edit, setEdit] = useState<SetRow | null>(null);
  const [kgEdit, setKgEdit] = useState<SetRow | null>(null);
  const [endOpen, setEndOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [glow, setGlow] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const exercises = useMemo(() => {
    const ids: ExerciseId[] = [];
    data?.rows.forEach((r) => { if (!ids.includes(r.exerciseId)) ids.push(r.exerciseId); });
    return ids;
  }, [data?.rows]);

  useEffect(() => {
    if (!data || sel) return;
    const firstOpen = data.rows.find((r) => !r.done)?.exerciseId ?? exercises[0];
    if (firstOpen) setSel(firstOpen);
  }, [data, sel, exercises]);

  if (!data) return <div className="page" />;
  const { session, rows, settings, program } = data;
  if (!session) return <div className="page"><div className="empty">記録が見つかりません</div><button className="btn-secondary" onClick={() => go('home')}>ホームへ</button></div>;
  if (session.status === 'done') { go('training'); return null; }

  const cur = sel ?? exercises[0];
  const exRows = rows.filter((r) => r.exerciseId === cur);
  const warm = exRows.filter((r) => r.kind === 'warmup');
  const main = exRows.filter((r) => r.kind !== 'warmup');
  const next = main.find((r) => !r.done);
  const def = cur ? EXERCISES[cur] : undefined;
  const plan = session.plan.find((p) => p.exerciseId === cur);
  const isLift = !!cur && (LIFTS as string[]).includes(cur);
  const e1rm = isLift ? program.e1rm[cur as Lift] : undefined;
  const step = stepFor(settings);
  const elapsed = Math.floor((now - session.startedAt) / 1000);

  const complete = async (r: SetRow) => {
    unlockAudio();
    if (r.done) { setEdit(r); return; }
    const pr = await detectPr({ ...r, done: true });
    await db.sets.update(r.id!, { done: true, doneAt: Date.now(), pr });
    if (r.kind !== 'warmup') {
      setRpeFor(r.id!);
      timer.start(EXERCISES[r.exerciseId].rest);
    }
    if (pr) { setGlow(r.id!); setTimeout(() => setGlow(null), 700); }
    toast({
      text: pr ? `${pr}！ ${fmtKg(r.kg)}kg × ${r.reps}` : `${fmtKg(r.kg)}kg × ${r.reps} 完了`,
      action: { label: '取り消す', run: () => { db.sets.update(r.id!, { done: false, doneAt: undefined, rpe: undefined, pr: undefined }); setRpeFor(null); timer.stop(); } },
      ms: 5000,
    });
    // move to next exercise automatically when this one is finished
    const remaining = rows.filter((x) => x.exerciseId === r.exerciseId && !x.done && x.id !== r.id);
    if (remaining.length === 0) {
      const nextEx = exercises.find((id) => rows.some((x) => x.exerciseId === id && !x.done && x.id !== r.id));
      if (nextEx && r.kind !== 'warmup') setTimeout(() => setSel(nextEx), 400);
    }
  };

  const setRpe = async (id: number, rpe: number) => {
    await db.sets.update(id, { rpe });
    const row = rows.find((r) => r.id === id);
    if (row) {
      const pr = await detectPr({ ...row, rpe, done: true });
      await db.sets.update(id, { pr });
    }
    setRpeFor(null);
  };

  const applyToRest = async (r: SetRow, kg: number, reps: number) => {
    const later = rows.filter((x) => x.exerciseId === r.exerciseId && x.kind === 'work' && !x.done && x.order >= r.order);
    await db.transaction('rw', db.sets, async () => {
      for (const x of later) await db.sets.update(x.id!, { kg, reps });
    });
  };

  const addSet = async (ex: ExerciseId) => {
    const last = [...rows].reverse().find((r) => r.exerciseId === ex && r.kind !== 'warmup');
    const d = EXERCISES[ex];
    const maxOrder = rows.reduce((m, r) => Math.max(m, r.order), 0);
    // insert right after this exercise's last set
    const lastOrder = Math.max(-1, ...rows.filter((r) => r.exerciseId === ex).map((r) => r.order));
    const shift = rows.filter((r) => r.order > lastOrder);
    await db.transaction('rw', db.sets, async () => {
      for (const r of shift) await db.sets.update(r.id!, { order: r.order + 1 });
      await db.sets.add({
        sessionId, date: session.date, exerciseId: ex, order: lastOrder >= 0 ? lastOrder + 1 : maxOrder + 1, kind: 'work',
        kg: last?.kg ?? 0, reps: last?.reps ?? d.repsMax, done: false,
        plannedKg: last?.kg ?? 0, plannedReps: last?.plannedReps ?? d.repsMax, plannedRpe: last?.plannedRpe,
      });
    });
    setSel(ex);
  };

  const finish = async () => {
    timer.stop();
    const res = await finishSession(sessionId);
    if (res.blockEnded && res.newE1rm) {
      toast({ text: `ブロック終了！ 推定1RM S${res.newE1rm.squat} / B${res.newE1rm.bench} / D${res.newE1rm.deadlift}`, ms: 6000 });
    } else toast({ text: 'お疲れさまでした。記録を保存しました' });
    go('training');
  };

  const plates = next && cur && BARBELL.includes(cur) && next.kg >= settings.barKg ? platesFor(next.kg, settings) : undefined;
  const mainIndex = next ? main.indexOf(next) : -1;
  const workCount = main.filter((r) => r.kind === 'work').length;
  const heroLabel = !next ? '完了' : next.kind === 'top' ? 'トップセット' : `${plan?.role === 'main' && main.some((r) => r.kind === 'top') ? 'バックオフ' : 'セット'} ${main.filter((r) => r.kind === 'work').indexOf(next) + 1} / ${workCount}`;

  return (
    <div className="page no-tab" style={{ paddingBottom: 'calc(var(--safe-b) + 110px)' }}>
      <div className="nav">
        <span className="label num" style={{ fontWeight: 700 }}>
          {session.day === 0 ? '自由記録' : DAY_LABEL[session.day]} · Block{session.block} W{session.week} · {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
          {session.low && <span className="warn"> · 控えめ</span>}
        </span>
        <button onClick={() => setEndOpen(true)} style={{ fontSize: 15, fontWeight: 600, color: 'var(--t2)', background: 'var(--s1)', height: 34, padding: '0 14px', borderRadius: 17 }}>終了</button>
      </div>

      <div className="chips" style={{ margin: '4px -16px 0', padding: '0 16px' }}>
        {exercises.map((id) => {
          const allDone = rows.filter((r) => r.exerciseId === id).every((r) => r.done);
          return (
            <button key={id} className={`chip ${cur === id ? 'on' : ''}`} style={{ height: 34, fontSize: 13, color: cur !== id && allDone ? 'var(--t3)' : undefined }} onClick={() => setSel(id)}>
              {allDone && cur !== id && <span style={{ width: 6, height: 6, borderRadius: 3, background: 'var(--accent)' }} />}
              {EXERCISES[id].short === 'S' || EXERCISES[id].short === 'B' || EXERCISES[id].short === 'D' ? EXERCISES[id].name.replace('プレス', '') : EXERCISES[id].short}
            </button>
          );
        })}
        <button className="chip" style={{ height: 34, fontSize: 13 }} onClick={() => setAddOpen(true)}><IPlus size={14} />種目</button>
      </div>

      {cur && def && (
        <>
          <div className="row-between sub" style={{ marginTop: 20, fontWeight: 600 }}>
            <span>{heroLabel}{plan?.note ? ` · ${plan.note}` : ''}</span>
            {e1rm && <span className="num">e1RM {fmtKg(e1rm)}</span>}
          </div>
          {next ? (
            <button onClick={() => setKgEdit(next)} style={{ textAlign: 'left', display: 'block', width: '100%' }} aria-label="重量・回数を変更">
              <div className="num" style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 6, lineHeight: 1 }}>
                {def.noLoad ? (
                  <span style={{ fontSize: 64, fontWeight: 800 }}>{next.reps}<span style={{ fontSize: 22, color: 'var(--t2)', marginLeft: 6 }}>回</span></span>
                ) : (
                  <>
                    <span style={{ fontSize: 64, fontWeight: 800 }}>{def.bodyweight && next.kg === 0 ? '自重' : (next.kg === 0 ? '—' : fmtKg(next.kg))}</span>
                    {!(def.bodyweight && next.kg === 0) && next.kg > 0 && <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--t2)' }}>{def.bodyweight ? 'kg加重' : 'kg'}</span>}
                    <span style={{ fontSize: 34, fontWeight: 700, marginLeft: 2 }}>× {next.plannedRepsMin ? `${next.plannedRepsMin}-${next.reps}` : next.reps}</span>
                  </>
                )}
                {next.plannedRpe && <span style={{ fontSize: 22, color: 'var(--t2)', fontWeight: 700, marginLeft: 4 }}>@{next.plannedRpe}</span>}
              </div>
              <div style={{ fontSize: 13, color: 'var(--t2)', marginTop: 8 }}>
                {next.kg === 0 && !def.bodyweight && !def.noLoad ? 'タップして重量を入力（次回から自動で提案します）' :
                  e1rm && next.kind !== 'warmup' ? `e1RMの${Math.round((next.kg / e1rm) * 100)}%・タップで変更` : 'タップで重量・回数を変更'}
              </div>
            </button>
          ) : (
            <div style={{ marginTop: 10, fontSize: 22, fontWeight: 700 }}>この種目は完了 <span className="accent">✓</span></div>
          )}

          {plates && (
            <div className="panel" style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', height: 64 }}>
                <span style={{ width: 18, height: 8, background: '#6b6b72', borderRadius: 2 }} />
                <span style={{ width: 6, height: 22, background: '#8a8a93', borderRadius: 2, marginRight: 2 }} />
                {plates.perSide.map((p, i) => (
                  <span key={i} style={{ width: p >= 10 ? 12 : 8, height: PLATE_H[String(p)] ?? 20, background: PLATE_COLOR[String(p)] ?? 'var(--plate-small)', borderRadius: 3, marginRight: 2 }} />
                ))}
                <span style={{ width: 26, height: 8, background: '#6b6b72', borderRadius: 2 }} />
              </div>
              <div style={{ fontSize: 13, color: 'var(--t2)', lineHeight: 1.5 }}>
                {plates.perSide.length ? <>片側 <b className="num" style={{ color: 'var(--t1)', fontSize: 15 }}>{plates.perSide.map(fmtKg).join(' + ')}</b></> : 'バーのみ'}
                {!plates.loadable && <div className="warn">端数 {fmtKg(plates.remainder * 2)}kg は組めません</div>}
                <div>バー {settings.barKg}kg・{settings.collarKg ? `カラー ${settings.collarKg}kg×2` : 'カラーなし'}</div>
              </div>
            </div>
          )}

          <div style={{ marginTop: 20, display: 'grid', gap: 6 }}>
            {warm.length > 0 && (
              <>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--t3)', margin: '0 0 2px 4px' }}>ウォームアップ · {warm.filter((w) => w.done).length}/{warm.length}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {warm.map((w) => (
                    <button key={w.id} onClick={() => complete(w)} className="num" style={{
                      height: 44, padding: '0 12px', borderRadius: 12, fontSize: 15, fontWeight: 600,
                      background: w.done ? 'var(--accent-soft)' : 'var(--s1)', color: w.done ? 'var(--accent)' : 'var(--t2)',
                    }}>{fmtKg(w.kg)}×{w.reps}</button>
                  ))}
                </div>
              </>
            )}
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--t3)', margin: '10px 0 2px 4px' }}>本番</div>
            {main.map((r, i) => (
              <div key={r.id}>
                <button onClick={() => complete(r)} className="num" style={{
                  width: '100%', height: 60, borderRadius: 14, display: 'grid', gridTemplateColumns: '40px 1fr 56px 40px', alignItems: 'center', padding: '0 14px 0 12px', textAlign: 'left',
                  background: r === next ? 'var(--s2)' : 'var(--s1)',
                  boxShadow: r === next ? 'inset 3px 0 0 var(--accent)' : r.pr ? 'inset 0 0 0 1px rgba(255,197,61,.45)' : undefined,
                  animation: glow === r.id ? 'prglow 600ms var(--ease)' : undefined,
                }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--t3)' }}>{r.kind === 'top' ? 'TOP' : i + 1 - main.filter((x) => x.kind === 'top').length}</span>
                  <span style={{ fontSize: 20, fontWeight: 700, display: 'flex', alignItems: 'baseline', gap: 6, whiteSpace: 'nowrap', overflow: 'hidden' }}>
                    {def.noLoad ? <>{r.reps}<small style={{ fontSize: 13, color: 'var(--t2)' }}>回</small></> : <>{def.bodyweight && r.kg === 0 ? '自重' : fmtKg(r.kg)}{!(def.bodyweight && r.kg === 0) && <small style={{ fontSize: 13, color: 'var(--t2)', fontWeight: 600 }}>kg</small>} × {r.reps}</>}
                    {r.pr && <span className="badge-pr">{r.pr}</span>}
                    {r.note && <span style={{ fontSize: 12, color: 'var(--t3)' }}>メモ</span>}
                  </span>
                  <span style={{ fontSize: 15, fontWeight: r.rpe ? 700 : 600, color: r.rpe ? 'var(--t2)' : 'var(--t3)', textAlign: 'right', paddingRight: 10 }}>{r.rpe ? `@${r.rpe}` : r.plannedRpe ? `@${r.plannedRpe}` : '—'}</span>
                  <span style={{ width: 30, height: 30, borderRadius: 15, justifySelf: 'end', display: 'grid', placeItems: 'center', background: r.done ? 'var(--accent)' : undefined, boxShadow: r.done ? undefined : 'inset 0 0 0 2px var(--s3)', color: 'var(--on-accent)' }}>
                    {r.done && <Check />}
                  </span>
                </button>
                {rpeFor === r.id && (
                  <div style={{ background: 'var(--s2)', borderRadius: 14, padding: 12, marginTop: 6 }}>
                    <div className="label row-between" style={{ marginBottom: 8 }}><span>このセットのきつさ（RPE）</span><button className="btn-text" style={{ padding: 0 }} onClick={() => setRpeFor(null)}>あとで</button></div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 4 }}>
                      {RPES.map((v) => <button key={v} className="num" onClick={() => setRpe(r.id!, v)} style={{ height: 44, borderRadius: 10, background: r.rpe === v ? 'var(--t1)' : 'var(--s3)', color: r.rpe === v ? 'var(--bg)' : 'var(--t2)', fontSize: 15, fontWeight: 700 }}>{v}</button>)}
                    </div>
                  </div>
                )}
              </div>
            ))}
            <button className="btn-text" style={{ justifySelf: 'start', display: 'flex', alignItems: 'center', gap: 4 }} onClick={() => addSet(cur)}><IPlus size={16} />セットを追加</button>
          </div>
          {mainIndex === -1 && exercises.every((id) => rows.filter((r) => r.exerciseId === id).every((r) => r.done)) && (
            <button className="btn-primary" style={{ marginTop: 20 }} onClick={finish}>トレーニングを終了して保存</button>
          )}
        </>
      )}

      {exercises.length === 0 && (
        <div className="empty">「＋種目」から記録する種目を追加してください</div>
      )}

      {/* rest timer pill */}
      {timer.running && (
        <div style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', width: 'calc(min(100vw, 480px) - 32px)', bottom: 'calc(var(--safe-b) + 14px)', height: 64, borderRadius: 32, background: 'rgba(28,28,31,.86)', backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)', boxShadow: 'inset 0 0 0 .5px rgba(255,255,255,.14)', display: 'flex', alignItems: 'center', padding: '0 10px 0 12px', gap: 12, zIndex: 20 }}>
          <svg width="44" height="44" viewBox="0 0 44 44">
            <circle cx="22" cy="22" r="18" fill="none" stroke="var(--s3)" strokeWidth="4" />
            <circle cx="22" cy="22" r="18" fill="none" stroke={timer.remaining === 0 ? 'var(--accent)' : 'var(--accent)'} strokeWidth="4" strokeLinecap="round" strokeDasharray="113" strokeDashoffset={113 * (timer.remaining / Math.max(1, timer.total))} transform="rotate(-90 22 22)" style={{ transition: 'stroke-dashoffset 250ms linear' }} />
          </svg>
          <div className="num" style={{ fontSize: 28, fontWeight: 800, color: timer.remaining === 0 ? 'var(--accent)' : undefined }}>
            {timer.remaining === 0 ? 'GO' : `${Math.floor(timer.remaining / 60)}:${String(timer.remaining % 60).padStart(2, '0')}`}
          </div>
          <div style={{ fontSize: 12, color: 'var(--t2)', fontWeight: 600, lineHeight: 1.2 }}>レスト<br /><span className="num">/ {Math.floor(timer.total / 60)}:{String(timer.total % 60).padStart(2, '0')}</span></div>
          <span style={{ flex: 1 }} />
          <button className="num" onClick={() => timer.add(30)} style={{ height: 44, padding: '0 14px', borderRadius: 22, background: 'var(--s3)', fontSize: 15, fontWeight: 700 }}>+30秒</button>
          <button onClick={timer.stop} style={{ height: 44, padding: '0 14px', borderRadius: 22, background: 'var(--t1)', color: 'var(--bg)', fontSize: 15, fontWeight: 700 }}>{timer.remaining === 0 ? '閉じる' : 'スキップ'}</button>
        </div>
      )}
      {timer.flash && <div className="flash" />}

      {/* quick weight/reps edit for the upcoming set */}
      <SetEditSheet row={kgEdit} step={step} onClose={() => setKgEdit(null)} applyLater={applyToRest} />
      {/* completed set edit */}
      <SetEditSheet row={edit} step={step} completed onClose={() => setEdit(null)} applyLater={applyToRest} />

      <Sheet open={endOpen} onClose={() => setEndOpen(false)} title="トレーニングを終了">
        <div className="sub" style={{ marginBottom: 16 }}>
          完了 {rows.filter((r) => r.done && r.kind !== 'warmup').length} / {rows.filter((r) => r.kind !== 'warmup').length} セット。未完了のセットは記録されません。
        </div>
        <button className="btn-primary" onClick={finish}>保存して終了</button>
        <button className="btn-secondary" style={{ marginTop: 8 }} onClick={() => setEndOpen(false)}>続ける</button>
        <button className="btn-text danger" style={{ width: '100%', marginTop: 8, color: 'var(--danger)' }} onClick={async () => {
          if (!confirm('このトレーニングの記録をすべて削除します。元に戻せません。よろしいですか？')) return;
          timer.stop(); await discardSession(sessionId); go('home');
        }}>記録を破棄</button>
      </Sheet>

      <Sheet open={addOpen} onClose={() => setAddOpen(false)} title="種目を追加">
        <div className="list" style={{ background: 'var(--s3)' }}>
          {(Object.keys(EXERCISES) as ExerciseId[]).map((id) => (
            <button key={id} className="list-row" style={{ width: '100%', textAlign: 'left' }} onClick={() => { setAddOpen(false); addSet(id); }}>
              <span className="grow" style={{ fontWeight: 600 }}>{EXERCISES[id].name}</span>
              {exercises.includes(id) && <span className="sub" style={{ fontSize: 13 }}>追加済み</span>}
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

function SetEditSheet({ row, step, completed, onClose, applyLater }: {
  row: SetRow | null; step: number; completed?: boolean; onClose: () => void;
  applyLater: (r: SetRow, kg: number, reps: number) => Promise<void>;
}) {
  const [kg, setKg] = useState(0);
  const [reps, setReps] = useState(0);
  const [rpe, setRpe] = useState<number | undefined>();
  const [note, setNote] = useState('');
  const [kgPad, setKgPad] = useState(false);
  useEffect(() => { if (row) { setKg(row.kg); setReps(row.reps); setRpe(row.rpe); setNote(row.note ?? ''); } }, [row]);
  if (!row) return null;
  const def = EXERCISES[row.exerciseId];
  const save = async (later: boolean) => {
    await db.sets.update(row.id!, { kg, reps, rpe, note: note.trim() || undefined });
    if (later) await applyLater(row, kg, reps);
    onClose();
  };
  return (
    <>
      <Sheet open={!!row && !kgPad} onClose={onClose} title={`${def.name}${completed ? '（完了済み）' : ''}`}>
        {!def.noLoad && (
          <div className="field">
            <span className="label">{def.bodyweight ? '加重 kg（自重は0）' : '重量 kg'}</span>
            <div className="stepper">
              <button className="step" onClick={() => setKg(Math.max(0, kg - (def.increment || step)))}>−</button>
              <button className="val num" style={{ background: 'var(--s3)' }} onClick={() => setKgPad(true)}>{fmtKg(kg)}</button>
              <button className="step" onClick={() => setKg(kg + (def.increment || step))}>＋</button>
            </div>
          </div>
        )}
        <div className="field">
          <span className="label">回数</span>
          <div className="stepper">
            <button className="step" onClick={() => setReps(Math.max(0, reps - 1))}>−</button>
            <div className="val num" style={{ background: 'var(--s3)' }}>{reps}</div>
            <button className="step" onClick={() => setReps(reps + 1)}>＋</button>
          </div>
        </div>
        {completed && (
          <div className="field">
            <span className="label">RPE</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 4 }}>
              {RPES.map((v) => <button key={v} className="num" onClick={() => setRpe(v)} style={{ height: 44, borderRadius: 10, background: rpe === v ? 'var(--t1)' : 'var(--s3)', color: rpe === v ? 'var(--bg)' : 'var(--t2)', fontSize: 15, fontWeight: 700 }}>{v}</button>)}
            </div>
          </div>
        )}
        <div className="field"><span className="label">メモ</span><input placeholder="例: 腰が丸まった、ボトムで止まった" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <button className="btn-primary" style={{ marginTop: 18 }} onClick={() => save(false)}>保存</button>
        {!completed && row.kind === 'work' && <button className="btn-secondary" style={{ marginTop: 8 }} onClick={() => save(true)}>以降のセットにも適用</button>}
        {completed && (
          <button className="btn-secondary" style={{ marginTop: 8 }} onClick={async () => { await db.sets.update(row.id!, { done: false, doneAt: undefined, rpe: undefined, pr: undefined }); onClose(); }}>未完了に戻す</button>
        )}
        <button className="btn-text" style={{ width: '100%', marginTop: 8, color: 'var(--danger)' }} onClick={async () => { await db.sets.delete(row.id!); onClose(); }}>このセットを削除</button>
      </Sheet>
      <NumberSheet open={kgPad} title="重量" unit="kg" step={def.increment || step} value={kg} onClose={() => setKgPad(false)} onDone={setKg} />
    </>
  );
}
