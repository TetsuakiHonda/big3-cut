import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getProgram } from '../db/schema';
import { activeSession, planFor, rotationSessionsLast7Days, startSession, today } from '../db/training';
import { DAY_LABEL, DAY_SUMMARY, nextRotationDay, readinessAdvice, suggestExtraDay } from '../domain/program';
import { EXERCISES } from '../domain/exercises';
import type { DayId, PlannedExercise, Readiness } from '../domain/types';
import { fmtKg, go } from '../ui/common';
import { IChevronL, ISwap } from '../ui/icons';

const SLEEP: [Readiness['sleep'], string][] = [[4, '〜4h'], [5, '5h'], [6, '6h'], [7, '7h'], [8, '8h〜']];
const SHIFT: [Readiness['shift'], string][] = [['day', '日勤'], ['night', '当直'], ['post', '明け'], ['off', '休み']];

export default function Start() {
  const base = useLiveQuery(async () => {
    const [program, active, date] = await Promise.all([getProgram(), activeSession(), today()]);
    const extra = suggestExtraDay(await rotationSessionsLast7Days(date));
    return { program, active, planned: (extra ? 4 : nextRotationDay(program)) as DayId, extra };
  }, []);
  const [r, setR] = useState<Readiness>({ sleep: 7, fatigue: 2, shift: 'day' });
  const [day, setDay] = useState<DayId | 0 | null>(null);
  const [decided, setDecided] = useState<'swap' | 'keep' | null>(null);
  const [plan, setPlan] = useState<PlannedExercise[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (base?.active) go(`workout/${base.active.id}`); }, [base?.active]);

  const advice = base ? readinessAdvice(r, base.planned, base.program) : undefined;
  const selected: DayId | 0 = day ?? base?.planned ?? 1;

  useEffect(() => {
    if (!advice || selected === 0) { setPlan([]); return; }
    planFor(selected, { low: !!advice.low, noTop: !!advice.noTop }).then(setPlan);
  }, [selected, advice?.low, advice?.noTop]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!base || !advice) return <div className="page" />;
  const { program, planned } = base;

  const begin = async () => {
    setBusy(true);
    const id = await startSession(selected, selected === 0 ? [] : plan, advice.low, advice.noTop, r);
    go(`workout/${id}`);
  };

  return (
    <div className="page no-tab">
      <div className="nav">
        <button className="back" onClick={() => history.length > 1 ? history.back() : go('home')}><IChevronL size={22} strokeWidth={2.2} />戻る</button>
        <span className="sub num">Block{program.block} W{program.week}{program.week === 4 ? '（ディロード）' : ''}</span>
      </div>
      <div className="title">今日の体調</div>

      <div style={{ marginTop: 24 }}>
        <span className="label" style={{ display: 'block', marginBottom: 10 }}>睡眠時間</span>
        <div className="seg num">{SLEEP.map(([v, l]) => <button key={v} className={r.sleep === v ? 'on' : ''} onClick={() => { setR({ ...r, sleep: v }); setDecided(null); }}>{l}</button>)}</div>
      </div>
      <div style={{ marginTop: 24 }}>
        <span className="label" style={{ display: 'block', marginBottom: 10 }}>疲労感</span>
        <div className="seg num">{([1, 2, 3, 4, 5] as const).map((v) => <button key={v} className={r.fatigue === v ? 'on' : ''} onClick={() => { setR({ ...r, fatigue: v }); setDecided(null); }}>{v}</button>)}</div>
        <div className="row-between" style={{ marginTop: 6, fontSize: 12, color: 'var(--t3)' }}><span>元気</span><span>ヘトヘト</span></div>
      </div>
      <div style={{ marginTop: 24 }}>
        <span className="label" style={{ display: 'block', marginBottom: 10 }}>勤務</span>
        <div className="seg">{SHIFT.map(([v, l]) => <button key={v} className={r.shift === v ? 'on' : ''} onClick={() => { setR({ ...r, shift: v }); setDecided(null); }}>{l}</button>)}</div>
      </div>

      {advice.low && (
        <div className="panel" style={{ marginTop: 24, boxShadow: 'inset 3px 0 0 var(--warn)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 700, color: 'var(--warn)' }}>
            <ISwap size={18} strokeWidth={2.2} />{advice.swapTo ? '軽い日に入れ替えを推奨' : '量と強度を控えめにします'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--t2)', marginTop: 4 }}>
            {advice.reasons.join('・')}。セット数−1、RPE上限7{advice.noTop ? '、トップセットは見送り' : ''}。この日の記録は推定1RMの下方修正に使いません。
          </div>
          {advice.swapTo && decided === null && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 14 }}>
              <button className="btn-small inv" onClick={() => { setDay(advice.swapTo!); setDecided('swap'); }}>{DAY_LABEL[advice.swapTo]}に入れ替える</button>
              <button className="btn-small" onClick={() => { setDay(planned); setDecided('keep'); }}>そのまま</button>
            </div>
          )}
        </div>
      )}

      <div style={{ marginTop: 24 }}>
        <span className="label" style={{ display: 'block', marginBottom: 10 }}>メニュー</span>
        <div className="chips">
          {([1, 2, 3, 4] as DayId[]).map((d) => {
            const done = d !== 4 && program.doneDays.includes(d as 1 | 2 | 3);
            return (
              <button key={d} onClick={() => setDay(d)} style={{
                flex: 'none', width: 112, height: 76, borderRadius: 16, padding: '10px 12px', textAlign: 'left', position: 'relative',
                background: selected === d ? 'var(--s2)' : 'var(--s1)', boxShadow: selected === d ? 'inset 0 0 0 1.5px var(--accent)' : undefined,
                opacity: done ? 0.5 : 1,
              }}>
                <div style={{ fontSize: 17, fontWeight: 700 }}>{DAY_LABEL[d]}</div>
                <div style={{ fontSize: 12, color: 'var(--t2)', marginTop: 2, lineHeight: 1.35 }}>{done ? '今週済み' : DAY_SUMMARY[d]}</div>
                {d === planned && <span style={{ position: 'absolute', top: 10, right: 10, fontSize: 11, fontWeight: 800, color: 'var(--accent)' }}>次</span>}
              </button>
            );
          })}
        </div>
        <button className="btn-text" style={{ width: '100%', marginTop: 6, color: selected === 0 ? 'var(--accent)' : undefined }} onClick={() => setDay(0)}>メニューなしで自由に記録</button>
      </div>

      {plan.length > 0 && (
        <div className="list" style={{ marginTop: 12 }}>
          {plan.map((e) => {
            const work = e.sets.filter((s) => s.kind !== 'warmup');
            const top = work.find((s) => s.kind === 'top');
            const w = work.filter((s) => s.kind === 'work');
            const def = EXERCISES[e.exerciseId];
            return (
              <div key={e.exerciseId} className="list-row" style={{ minHeight: 48 }}>
                <span className="grow" style={{ fontSize: 15, fontWeight: 600 }}>{def.name}{e.note ? <span className="sub" style={{ fontSize: 12 }}> {e.note}</span> : null}</span>
                <span className="num sub" style={{ fontSize: 14, textAlign: 'right' }}>
                  {top && <>{fmtKg(top.kg)}×{top.reps}@{top.rpe} ＋ </>}
                  {e.role === 'main'
                    ? <>{fmtKg(w[0]?.kg ?? 0)}×{w[0]?.reps}×{w.length}</>
                    : <>{def.noLoad ? '' : w[0]?.kg ? `${fmtKg(w[0].kg)}kg ` : def.bodyweight ? '自重 ' : '要入力 '}{w.length}×{def.repsMin}-{def.repsMax}</>}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', width: 'min(100vw, 480px)', bottom: 0, padding: '16px 16px calc(var(--safe-b) + 16px)', background: 'linear-gradient(to top, var(--bg) 70%, rgba(10,10,11,0))', zIndex: 10 }}>
        <button className="btn-primary" disabled={busy} onClick={begin}>{selected === 0 ? '自由記録を始める' : `${DAY_LABEL[selected]} を始める`}</button>
      </div>
    </div>
  );
}
