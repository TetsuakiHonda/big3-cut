import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getProgram, getSettings, saveSettings } from '../db/schema';
import { intakeDays, weightSeries } from '../db/diet';
import { e1rmFromSets, today } from '../db/training';
import { addDays, daysBetween, jpDate } from '../domain/dates';
import { EXERCISES } from '../domain/exercises';
import { estimateTdee, slopePerDay, suggestKcal } from '../domain/tdee';
import { bmr } from '../domain/nutrition';
import { LIFTS, type Lift } from '../domain/types';
import { fmt, fmtKg, useToast } from '../ui/common';
import { MiniLine, WeightChart } from '../ui/charts';

const RANGES = { '4W': 28, '12W': 84, '1Y': 365 } as const;
type Range = keyof typeof RANGES;

export default function Analysis() {
  const toast = useToast();
  const [range, setRange] = useState<Range>('12W');
  const data = useLiveQuery(async () => {
    const [settings, program, date, weights, e1Sets, prs, pains] = await Promise.all([
      getSettings(), getProgram(), today(), weightSeries(), e1rmFromSets(),
      db.sets.filter((s) => !!s.pr && s.done).toArray(), db.pains.orderBy('date').reverse().limit(5).toArray(),
    ]);
    const intake = await intakeDays(addDays(date, -30), date);
    const logs = await db.bodyLogs.toArray();
    return { settings, program, date, weights, e1Sets, prs, pains, intake, logs };
  }, []);
  if (!data) return <div className="page" />;
  const { settings, program, date, weights, e1Sets, prs, pains, intake, logs } = data;
  const from = addDays(date, -RANGES[range] + 1);
  const wIn = weights.filter((w) => w.date >= from);

  const est = estimateTdee(weights, intake, date);
  const latest = weights[weights.length - 1]?.kg;
  const initialTdee = latest ? Math.round(bmr(latest, settings.heightCm, settings.age, settings.sex) * 1.55) : undefined;
  const recent = weights.filter((w) => daysBetween(w.date, date) < 21);
  const slope = recent.length >= 5 && daysBetween(recent[0].date, date) >= 7 ? slopePerDay(recent) : undefined;
  const meanNow = recent.length ? recent.slice(-7).reduce((s, w) => s + w.kg, 0) / Math.min(7, recent.length) : undefined;
  let forecast: { date: string; kg: number; spread: number } | undefined;
  let reachDate: string | undefined;
  if (slope != null && slope < -0.005 && meanNow != null && meanNow > settings.goalWeight) {
    const days = Math.round((meanNow - settings.goalWeight) / -slope);
    if (days < 400) {
      reachDate = addDays(date, days);
      const fDays = Math.min(days, Math.max(14, Math.round(RANGES[range] / 3)));
      forecast = { date: addDays(date, fDays), kg: meanNow + slope * fDays, spread: Math.max(0.3, fDays * 0.012) };
    }
  }
  const meetOk = reachDate && settings.competitionDate ? reachDate <= settings.competitionDate : undefined;
  const weeksDieting = Math.floor(daysBetween(settings.dietStart, date) / 7);
  const suggestion = est && latest ? suggestKcal(settings.kcalTarget, est, meanNow ?? latest, weeksDieting) : undefined;
  const pct = slope != null && meanNow ? (-slope * 7) / meanNow : undefined;

  const total = LIFTS.reduce((s, l) => s + program.e1rm[l], 0);
  const startTotal = LIFTS.reduce((s, l) => s + program.blockStartE1rm[l], 0);
  const stepsLogs = logs.filter((l) => l.steps && daysBetween(l.date, date) < 7);
  const avgSteps = stepsLogs.length ? stepsLogs.reduce((s, l) => s + (l.steps ?? 0), 0) / stepsLogs.length : undefined;

  return (
    <div className="page">
      <div className="title" style={{ marginTop: 8 }}>分析</div>
      <div className="seg sm" style={{ marginTop: 12, borderRadius: 12 }}>
        {(Object.keys(RANGES) as Range[]).map((r) => <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>{r}</button>)}
      </div>

      <div className="num" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 16 }}>
        <div className="panel">
          <div className="label">推定TDEE（{est ? `${est.days}日` : '必要データ不足'}）</div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>{est ? fmt(Math.round(est.tdee / 10) * 10) : initialTdee ? fmt(initialTdee) : '—'}<small style={{ fontSize: 13, color: 'var(--t2)', marginLeft: 2 }}>kcal</small></div>
          <div style={{ fontSize: 12, color: 'var(--t2)', marginTop: 6 }}>{est ? `記録完了 ${est.completeDays}日分から算出` : '式による推定。完了日が10日・14日分たまると実測に切替'}</div>
        </div>
        <div className="panel">
          <div className="label">{settings.goalWeight}kg 到達予測</div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>{reachDate ? jpDate(reachDate, false) : '—'}</div>
          <div style={{ fontSize: 12, marginTop: 6, color: meetOk === false ? 'var(--warn)' : meetOk ? 'var(--accent)' : 'var(--t2)' }}>
            {meetOk == null ? (reachDate ? '直近21日のペースから' : '体重を1週間以上記録すると表示') : meetOk ? `大会 ${jpDate(settings.competitionDate!, false)} に間に合う` : `大会 ${jpDate(settings.competitionDate!, false)} に間に合わないペース`}
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginTop: 8 }}>
        <div className="row-between"><span className="label">体重 · 傾向線</span>{meanNow && <span className="num" style={{ fontSize: 22, fontWeight: 700 }}>{meanNow.toFixed(1)}<span className="sub" style={{ fontSize: 13 }}> kg</span></span>}</div>
        {wIn.length >= 2 ? <WeightChart points={wIn} goal={settings.goalWeight} forecast={forecast} /> : <div className="empty">体重を2日以上記録するとグラフが表示されます</div>}
        {pct != null && <div className="sub num" style={{ marginTop: 6, fontSize: 13 }}>ペース {pct >= 0 ? '−' : '+'}{Math.abs(pct * 100).toFixed(2)}%/週 · 推奨 {latest && latest > 76 ? '0.5〜0.7' : '0.4〜0.5'}%</div>}
        {avgSteps != null && <div className="sub num" style={{ fontSize: 13 }}>平均歩数（7日） {fmt(avgSteps)}</div>}
      </div>

      <div className="panel" style={{ marginTop: 8 }}>
        <div className="label">推定1RM 合計</div>
        <div className="num" style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <span style={{ fontSize: 34, fontWeight: 700 }}>{fmtKg(total)}<span className="sub" style={{ fontSize: 15 }}> kg</span></span>
          {total !== startTotal && <span style={{ fontSize: 15, fontWeight: 700, color: total > startTotal ? 'var(--accent)' : 'var(--warn)' }}>{total > startTotal ? '+' : ''}{fmtKg(total - startTotal)} kg</span>}
          <span className="sub">ブロック開始比</span>
        </div>
        <div style={{ marginTop: 8 }}>
          {LIFTS.map((l, i) => {
            const vals = e1Sets.filter((x) => x.lift === l && x.date >= from).map((x) => ({ date: x.date, value: x.value }));
            const d = program.e1rm[l] - program.blockStartE1rm[l];
            const isPr = prs.some((p) => p.exerciseId === l && p.pr === 'e1RM PR' && daysBetween(p.date, date) < 14);
            const color = isPr ? 'var(--pr)' : 'var(--t1)';
            return (
              <div key={l} style={{ display: 'grid', gridTemplateColumns: '28px 1fr 72px', alignItems: 'center', height: 58, gap: 8, borderTop: i ? '.5px solid var(--hairline)' : undefined }}>
                <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--t2)' }}>{EXERCISES[l].short}</span>
                {vals.length ? <MiniLine values={vals} color={color} /> : <span className="label" style={{ fontWeight: 400 }}>記録待ち</span>}
                <span className="num" style={{ textAlign: 'right' }}>
                  <b style={{ display: 'block', fontSize: 17, color: isPr ? 'var(--pr)' : undefined }}>{fmtKg(program.e1rm[l as Lift])}</b>
                  <span style={{ fontSize: 12, fontWeight: 700, color: d > 0 ? 'var(--accent)' : d < 0 ? 'var(--warn)' : 'var(--t3)' }}>{d === 0 ? '±0' : `${d > 0 ? '+' : ''}${fmtKg(d)}`}{isPr ? ' PR' : ''}</span>
                </span>
              </div>
            );
          })}
        </div>
        <div className="label" style={{ fontWeight: 400, marginTop: 4 }}>線は各日のセットからの推定値。右の数値はプログラムで使う推定1RM（ブロック末に更新）</div>
      </div>

      <div className="panel" style={{ marginTop: 8 }}>
        <div className="label">今週の見直し</div>
        {suggestion ? (
          <>
            <p style={{ fontSize: 15, marginTop: 6, lineHeight: 1.55 }}>{suggestion.reason}</p>
            {suggestion.kcal !== settings.kcalTarget ? (
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button className="btn-small inv num" onClick={async () => { await saveSettings({ kcalTarget: suggestion.kcal }); toast({ text: `目標を ${fmt(suggestion.kcal)} kcal にしました` }); }}>{fmt(suggestion.kcal)} kcal にする</button>
                <button className="btn-small" onClick={() => toast({ text: '今回は据え置きます' })}>据え置く</button>
              </div>
            ) : <div className="sub num" style={{ marginTop: 6 }}>目標 {fmt(settings.kcalTarget)} kcal</div>}
            {suggestion.dietBreak && <div className="label" style={{ fontWeight: 400, marginTop: 8 }}>ブレイク明けは設定の「減量開始日」を今日に変更してください。</div>}
          </>
        ) : <p className="sub" style={{ marginTop: 6, fontSize: 15 }}>体重と食事（完了日）が2〜3週間分たまると、実測の消費カロリーから目標カロリーの調整を提案します。</p>}
      </div>

      {prs.length > 0 && (
        <div className="section">
          <div className="section-head"><span className="h">自己ベスト</span></div>
          <div className="list">
            {[...prs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map((p) => (
              <div key={p.id} className="list-row">
                <span className="grow" style={{ fontWeight: 600 }}>{EXERCISES[p.exerciseId].name}</span>
                <span className="num">{fmtKg(p.kg)}kg × {p.reps}{p.rpe ? ` @${p.rpe}` : ''}</span>
                <span className="badge-pr">{p.pr}</span>
                <span className="sub" style={{ fontSize: 12, width: 60, textAlign: 'right' }}>{jpDate(p.date, false)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {pains.length > 0 && (
        <div className="section">
          <div className="section-head"><span className="h">痛み・違和感</span></div>
          <div className="list">
            {pains.map((p) => (
              <div key={p.id} className="list-row">
                <span className="grow"><b>{p.part}</b> <span className="sub" style={{ fontSize: 13 }}>{p.note}</span></span>
                <span className="num" style={{ fontWeight: 700, color: p.score >= 6 ? 'var(--danger)' : p.score >= 3 ? 'var(--warn)' : 'var(--t2)' }}>{p.score}/10</span>
                <span className="sub" style={{ fontSize: 12, width: 60, textAlign: 'right' }}>{jpDate(p.date, false)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
