import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getProgram, getSettings, SLOT_LABEL, type MealSlot } from '../db/schema';
import { dayTotals, weightSeries, weightSummary } from '../db/diet';
import { activeSession, planFor, rotationSessionsLast7Days, today } from '../db/training';
import { DAY_LABEL, nextRotationDay, suggestExtraDay } from '../domain/program';
import { macroTargets } from '../domain/nutrition';
import { daysBetween, jpDate } from '../domain/dates';
import { EXERCISES } from '../domain/exercises';
import type { DayId } from '../domain/types';
import { fmt, fmtKg, go, NumberSheet, Sheet, useToast } from '../ui/common';
import { IChevronR, IGear } from '../ui/icons';
import { usePhotoUrl } from '../ui/Thumb';
import { Sparkline } from '../ui/charts';

export default function Home() {
  const data = useLiveQuery(async () => {
    const [settings, program, date] = await Promise.all([getSettings(), getProgram(), today()]);
    const active = await activeSession();
    const extra = suggestExtraDay(await rotationSessionsLast7Days(date));
    const day: DayId = extra ? 4 : nextRotationDay(program);
    const plan = await planFor(day, { low: false, noTop: false });
    const totals = await dayTotals(date);
    const ws = await weightSummary(date);
    const series = (await weightSeries()).slice(-14);
    const todayLog = await db.bodyLogs.get(date);
    const sessions = await db.sessions.count();
    return { settings, program, date, active, day, plan, totals, ws, series, todayLog, sessions };
  }, []);
  const [weightOpen, setWeightOpen] = useState(false);
  const [extraOpen, setExtraOpen] = useState(false);
  const toast = useToast();

  if (!data) return <div className="page" />;
  const { settings, program, date, active, day, plan, totals, ws, series, todayLog } = data;
  const targets = macroTargets(settings.kcalTarget, settings.proteinG);
  const remain = targets.kcal - totals.total.kcal;
  const weeksIn = Math.floor(daysBetween(settings.dietStart, date) / 7) + 1;
  const toGoal = ws.mean7 != null ? ws.mean7 - settings.goalWeight : undefined;
  const meetDays = settings.competitionDate ? daysBetween(date, settings.competitionDate) : undefined;
  const backupDue = (!settings.lastBackupAt && data.sessions > 0) || (settings.lastBackupAt && Date.now() - settings.lastBackupAt > 7 * 86400_000);

  const firstMain = plan.find((e) => e.role === 'main');
  const heroSet = firstMain?.sets.find((s) => s.kind === 'top') ?? firstMain?.sets.find((s) => s.kind === 'work');
  const backoff = firstMain?.sets.filter((s) => s.kind === 'work') ?? [];
  const second = plan.filter((e) => e.role === 'main')[1];
  const secondWork = second?.sets.filter((s) => s.kind === 'work') ?? [];
  const accNames = plan.filter((e) => e.role === 'accessory').map((e) => EXERCISES[e.exerciseId].short).join(' · ');
  const minutes = Math.round(plan.reduce((m, e) => m + e.sets.length * (e.role === 'main' ? 3 : 2), 10) / 5) * 5;

  const saveWeight = async (kg: number) => {
    if (kg <= 0) return;
    await db.bodyLogs.put({ ...(todayLog ?? { date }), date, weight: kg });
    toast({ text: `体重 ${fmtKg(kg)} kg を記録しました` });
  };

  const ctx = [
    meetDays != null && meetDays >= 0 ? `大会まで ${meetDays}日` : null,
    `減量 ${weeksIn}週目`,
    toGoal != null ? (toGoal > 0 ? `${settings.goalWeight}kgまで ${toGoal.toFixed(1)}kg` : '目標体重に到達') : null,
  ].filter(Boolean) as string[];

  return (
    <div className="page">
      <div className="row-between" style={{ paddingTop: 4 }}>
        <div className="label" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {ctx.map((c, i) => <span key={i}>{i > 0 && <span className="t3" style={{ marginRight: 10 }}>·</span>}{c}</span>)}
        </div>
        <button aria-label="設定" onClick={() => go('settings')} style={{ width: 40, height: 40, borderRadius: 20, background: 'var(--s1)', display: 'grid', placeItems: 'center', color: 'var(--t2)', flex: 'none' }}><IGear size={20} /></button>
      </div>
      <div className="title" style={{ marginTop: 4 }}>{jpDate(date)}</div>

      {backupDue && (
        <div className="banner row-between" style={{ marginTop: 16 }}>
          <span>7日以上バックアップしていません</span>
          <button className="btn-small" onClick={() => go('settings')}>保存する</button>
        </div>
      )}

      {/* hero: next workout */}
      <div className="panel" style={{ marginTop: 24, borderRadius: 24, padding: '20px 20px 16px' }}>
        <div className="row-between">
          <span className="pill">{active ? '記録中' : `${DAY_LABEL[day]} · Block${program.block} W${program.week}`}</span>
          <span className="sub num">約{minutes}分</span>
        </div>
        {firstMain && heroSet && (
          <>
            <div className="sub" style={{ marginTop: 18, fontWeight: 600 }}>
              {EXERCISES[firstMain.exerciseId].name} · {heroSet.kind === 'top' ? 'トップセット' : `${backoff.length}セット`}
            </div>
            <div className="num" style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 6, lineHeight: 1 }}>
              <span style={{ fontSize: 64, fontWeight: 800 }}>{fmtKg(heroSet.kg)}</span>
              <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--t2)' }}>kg</span>
              <span style={{ fontSize: 34, fontWeight: 700, marginLeft: 4 }}>× {heroSet.reps}</span>
              {heroSet.rpe && <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--t2)', marginLeft: 6 }}>@{heroSet.rpe}</span>}
            </div>
            <div style={{ marginTop: 16, display: 'grid', gap: 10, fontSize: 15 }}>
              {heroSet.kind === 'top' && backoff.length > 0 && (
                <div className="row-between"><span className="sub">バックオフ</span><span className="num" style={{ fontWeight: 600 }}>{fmtKg(backoff[0].kg)} kg × {backoff[0].reps} × {backoff.length}</span></div>
              )}
              {second && secondWork[0] && (
                <div className="row-between"><span className="sub">{EXERCISES[second.exerciseId].name}{second.note ? `（${second.note}）` : ''}</span><span className="num" style={{ fontWeight: 600 }}>{fmtKg(secondWork[0].kg)} kg × {secondWork[0].reps} × {secondWork.length}</span></div>
              )}
              <div className="row-between"><span className="sub">補助</span><span style={{ fontWeight: 600, textAlign: 'right' }}>{accNames}</span></div>
            </div>
          </>
        )}
        <button className="btn-primary" style={{ marginTop: 20 }} onClick={() => go(active ? `workout/${active.id}` : 'start')}>
          {active ? '記録を再開' : 'トレーニングを開始'} <IChevronR size={18} strokeWidth={2.4} />
        </button>
      </div>

      {/* nutrition */}
      <div className="section">
        <div className="section-head"><span className="h">食事</span><span className="sub num">目標 {fmt(targets.kcal)} kcal</span></div>
        <div className="panel">
          <div className="num" style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            <span style={{ fontSize: 34, fontWeight: 700, color: remain < 0 ? 'var(--warn)' : undefined }}>{fmt(Math.abs(remain))}</span>
            <span className="sub">kcal {remain < 0 ? 'オーバー' : '残り'}</span>
          </div>
          <MacroBar k="P" v={totals.total.p} t={targets.p} accent />
          <MacroBar k="F" v={totals.total.f} t={targets.f} />
          <MacroBar k="C" v={totals.total.c} t={targets.c} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 16 }}>
            {(Object.keys(SLOT_LABEL) as MealSlot[]).map((slot) => (
              <MealTile key={slot} slot={slot} kcal={totals.bySlot[slot].kcal} count={totals.bySlot[slot].count} photoId={totals.bySlot[slot].photoId} />
            ))}
          </div>
        </div>
      </div>

      {/* weight */}
      <div className="section">
        <div className="section-head"><span className="h">体重</span><span className="sub">{todayLog?.weight ? '今朝' : '未記録'}</span></div>
        <div className="panel">
          <button style={{ width: '100%', textAlign: 'left' }} onClick={() => setWeightOpen(true)}>
            <div className="row-between">
              <div className="num" style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                {todayLog?.weight
                  ? <><span style={{ fontSize: 34, fontWeight: 700 }}>{fmtKg(todayLog.weight)}</span><span className="sub">kg</span></>
                  : <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--accent)' }}>＋ 今朝の体重を記録</span>}
              </div>
              {ws.perWeek != null && (
                <div style={{ textAlign: 'right' }}>
                  <div className="num" style={{ fontSize: 17, fontWeight: 700, color: paceColor(ws.pctPerWeek!) }}>{ws.perWeek > 0 ? '+' : '−'}{Math.abs(ws.perWeek).toFixed(2)} kg/週</div>
                  <div className="label num">7日平均 {ws.mean7!.toFixed(1)} · {paceLabel(ws.pctPerWeek!)}</div>
                </div>
              )}
            </div>
          </button>
          {series.length >= 2 && <Sparkline points={series} />}
          <button className="btn-secondary" style={{ marginTop: 12, height: 48, fontSize: 15 }} onClick={() => setExtraOpen(true)}>歩数・痛みメモを記録</button>
        </div>
      </div>

      <NumberSheet open={weightOpen} title="今朝の体重" unit="kg" step={0.1} value={todayLog?.weight ?? ws.latest?.kg ?? 80} onClose={() => setWeightOpen(false)} onDone={saveWeight} />
      <ExtraLogSheet open={extraOpen} date={date} onClose={() => setExtraOpen(false)} />
    </div>
  );
}

const paceColor = (pct: number) => {
  const loss = -pct;
  if (loss > 0.01) return 'var(--warn)';
  if (loss >= 0.004) return 'var(--accent)';
  return 'var(--t1)';
};
const paceLabel = (pct: number) => {
  const loss = -pct;
  if (loss > 0.01) return '速すぎ';
  if (loss >= 0.004) return '目標ペース内';
  if (loss > 0) return 'ゆっくり';
  return '横ばい/増加';
};

function MacroBar({ k, v, t, accent }: { k: string; v: number; t: number; accent?: boolean }) {
  const pct = Math.min(100, (v / t) * 100);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '20px 1fr 84px', gap: 10, alignItems: 'center', marginTop: 12, fontSize: 13 }}>
      <b className="t2" style={{ color: 'var(--t2)' }}>{k}</b>
      <div className="bar"><i className={v > t * 1.05 ? 'over' : ''} style={{ width: `${pct}%`, background: accent && v <= t * 1.05 ? 'var(--accent)' : undefined }} /></div>
      <span className="num" style={{ textAlign: 'right', color: 'var(--t2)' }}><b style={{ color: 'var(--t1)' }}>{Math.round(v)}</b> / {t}g</span>
    </div>
  );
}

function MealTile({ slot, kcal, count, photoId }: { slot: MealSlot; kcal: number; count: number; photoId?: number }) {
  const url = usePhotoUrl(photoId);
  const empty = count === 0 && !photoId;
  return (
    <button onClick={() => go(`meals/${slot}`)} style={{
      height: 64, borderRadius: 14, position: 'relative', overflow: 'hidden',
      background: empty ? 'transparent' : 'var(--s2)', boxShadow: empty ? 'inset 0 0 0 1px var(--s3)' : undefined,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, fontSize: 13, color: 'var(--t2)',
    }}>
      {url && <span style={{ position: 'absolute', inset: 0, backgroundImage: `url(${url})`, backgroundSize: 'cover', backgroundPosition: 'center', opacity: .35 }} />}
      <span style={{ position: 'relative' }}>{SLOT_LABEL[slot]}</span>
      <span className="num" style={{ position: 'relative', fontSize: 15, fontWeight: 700, color: empty ? 'var(--t3)' : 'var(--t1)' }}>{empty ? '＋' : fmt(kcal)}</span>
    </button>
  );
}

function ExtraLogSheet({ open, date, onClose }: { open: boolean; date: string; onClose: () => void }) {
  const toast = useToast();
  const [steps, setSteps] = useState('');
  const [part, setPart] = useState('');
  const [score, setScore] = useState(3);
  const [note, setNote] = useState('');
  const [bodyFat, setBodyFat] = useState('');
  const [waist, setWaist] = useState('');
  const save = async () => {
    const cur = (await db.bodyLogs.get(date)) ?? { date };
    await db.bodyLogs.put({
      ...cur,
      steps: steps ? Number(steps) : cur.steps,
      bodyFat: bodyFat ? Number(bodyFat) : cur.bodyFat,
      waist: waist ? Number(waist) : cur.waist,
    });
    if (part.trim()) await db.pains.add({ date, part: part.trim(), score, note: note.trim() || undefined });
    setSteps(''); setPart(''); setNote(''); setBodyFat(''); setWaist('');
    toast({ text: '記録しました' });
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="その他の記録">
      <div className="field"><span className="label">歩数</span><input inputMode="numeric" placeholder="例: 8500" value={steps} onChange={(e) => setSteps(e.target.value.replace(/\D/g, ''))} /></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 14 }}>
        <div className="field"><span className="label">体脂肪率 %</span><input inputMode="decimal" value={bodyFat} onChange={(e) => setBodyFat(e.target.value)} /></div>
        <div className="field" style={{ marginTop: 0 }}><span className="label">ウエスト cm</span><input inputMode="decimal" value={waist} onChange={(e) => setWaist(e.target.value)} /></div>
      </div>
      <div className="section" style={{ marginTop: 24 }}>
        <span className="label">痛み・違和感</span>
        <div className="chips" style={{ marginTop: 8 }}>
          {['腰', '肩', '肘', '膝', '股関節', '手首'].map((p) => <button key={p} className={`chip ${part === p ? 'on' : ''}`} onClick={() => setPart(part === p ? '' : p)}>{p}</button>)}
        </div>
        <input style={{ marginTop: 8 }} placeholder="部位（自由入力）" value={part} onChange={(e) => setPart(e.target.value)} />
        <div className="label" style={{ marginTop: 12 }}>強さ <span className="num" style={{ color: 'var(--t1)' }}>{score}</span> / 10</div>
        <input type="range" min={0} max={10} value={score} onChange={(e) => setScore(Number(e.target.value))} style={{ background: 'transparent', padding: 0, height: 32, accentColor: 'var(--accent)' as string }} />
        <input placeholder="メモ（どの動作で痛むか など）" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <button className="btn-primary" style={{ marginTop: 20 }} onClick={save}>保存</button>
    </Sheet>
  );
}
