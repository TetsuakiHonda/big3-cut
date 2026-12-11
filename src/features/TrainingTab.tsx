import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getProgram, getSettings, type Session } from '../db/schema';
import { activeSession, today } from '../db/training';
import { attempts, DAY_LABEL } from '../domain/program';
import { EXERCISES } from '../domain/exercises';
import { daysBetween, jpDate } from '../domain/dates';
import { stepFor } from '../domain/plates';
import { LIFTS, type Lift } from '../domain/types';
import { fmtKg, go, Sheet } from '../ui/common';
import { IChevronR } from '../ui/icons';

const LIFT_NAME: Record<Lift, string> = { squat: 'スクワット', bench: 'ベンチ', deadlift: 'デッド' };

export default function TrainingTab() {
  const data = useLiveQuery(async () => {
    const [program, settings, active, date] = await Promise.all([getProgram(), getSettings(), activeSession(), today()]);
    const sessions = (await db.sessions.where('status').equals('done').toArray()).sort((a, b) => b.startedAt - a.startedAt).slice(0, 60);
    const sets = await db.sets.where('sessionId').anyOf(sessions.map((s) => s.id!)).toArray();
    return { program, settings, active, date, sessions, sets };
  }, []);
  const [detail, setDetail] = useState<Session | null>(null);
  if (!data) return <div className="page" />;
  const { program, settings, active, date, sessions, sets } = data;
  const daysToMeet = settings.competitionDate ? daysBetween(date, settings.competitionDate) : undefined;
  const total = LIFTS.reduce((s, l) => s + program.e1rm[l], 0);

  return (
    <div className="page">
      <div className="title" style={{ marginTop: 8 }}>トレーニング</div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="row-between">
          <span className="pill num">Block{program.block} · W{program.week}{program.week === 4 ? ' ディロード' : ''}</span>
          <span className="sub num">今週 {program.doneDays.length}/3</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 14 }}>
          {LIFTS.map((l) => (
            <div key={l}>
              <div className="label">{LIFT_NAME[l]}</div>
              <div className="num" style={{ fontSize: 28, fontWeight: 700 }}>{fmtKg(program.e1rm[l])}</div>
              <div className="num" style={{ fontSize: 12, color: program.offsets[l] > 0 ? 'var(--accent)' : program.offsets[l] < 0 ? 'var(--warn)' : 'var(--t3)' }}>
                {program.offsets[l] === 0 ? '調整なし' : `今ブロック ${program.offsets[l] > 0 ? '+' : ''}${fmtKg(program.offsets[l])}kg`}
              </div>
            </div>
          ))}
        </div>
        <div className="sub num" style={{ marginTop: 10, fontSize: 13 }}>推定1RM合計 {fmtKg(total)} kg</div>
        <button className="btn-primary" style={{ marginTop: 16 }} onClick={() => go(active ? `workout/${active.id}` : 'start')}>
          {active ? '記録を再開' : 'トレーニングを開始'}<IChevronR size={18} strokeWidth={2.4} />
        </button>
      </div>

      {daysToMeet != null && daysToMeet >= 0 && (
        <div className="section">
          <div className="section-head"><span className="h">試合</span><span className="sub num">{jpDate(settings.competitionDate!)} · あと{daysToMeet}日</span></div>
          <div className="panel">
            {daysToMeet <= 21 && <div className="sub" style={{ marginBottom: 10, fontSize: 13 }}>ピーキング期間中：重い日はシングル・ダブル中心、量を減らしています。</div>}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr repeat(3, 64px)', rowGap: 10, fontSize: 15 }}>
              <span className="label">試技案</span><span className="label">第1</span><span className="label">第2</span><span className="label">第3</span>
              {LIFTS.map((l) => {
                const a = attempts(program.e1rm[l], stepFor(settings));
                return [<span key={l}>{LIFT_NAME[l]}</span>, ...a.map((v, i) => <b key={l + i} className="num">{fmtKg(v)}</b>)];
              })}
            </div>
          </div>
        </div>
      )}

      <div className="section">
        <div className="section-head"><span className="h">履歴</span></div>
        {sessions.length === 0 ? <div className="panel empty">まだ記録がありません</div> : (
          <div className="list">
            {sessions.map((s) => {
              const rows = sets.filter((r) => r.sessionId === s.id && r.done && r.kind !== 'warmup');
              const prs = rows.filter((r) => r.pr).length;
              const best = LIFTS.map((l) => {
                const rs = rows.filter((r) => r.exerciseId === l);
                if (!rs.length) return null;
                const top = rs.reduce((a, b) => (b.kg > a.kg ? b : a));
                return `${EXERCISES[l].short} ${fmtKg(top.kg)}×${top.reps}`;
              }).filter(Boolean);
              return (
                <button key={s.id} className="list-row" style={{ width: '100%', textAlign: 'left' }} onClick={() => setDetail(s)}>
                  <div className="grow">
                    <div style={{ fontWeight: 600 }}>{jpDate(s.date)} <span className="sub" style={{ fontSize: 13 }}>{s.day === 0 ? '自由記録' : DAY_LABEL[s.day]} · W{s.week}{s.low ? ' · 控えめ' : ''}</span></div>
                    <div className="sub num" style={{ fontSize: 13 }}>{best.join(' · ') || `${rows.length}セット`}</div>
                  </div>
                  {prs > 0 && <span className="badge-pr">PR {prs}</span>}
                  <IChevronR size={16} color="var(--t3)" />
                </button>
              );
            })}
          </div>
        )}
      </div>

      <Sheet open={!!detail} onClose={() => setDetail(null)} title={detail ? `${jpDate(detail.date)} ${detail.day === 0 ? '自由記録' : DAY_LABEL[detail.day]}` : ''}>
        {detail && (() => {
          const rows = sets.filter((r) => r.sessionId === detail.id && r.done).sort((a, b) => a.order - b.order);
          const ids = [...new Set(rows.map((r) => r.exerciseId))];
          return (
            <div style={{ display: 'grid', gap: 14 }}>
              {detail.readiness && <div className="sub" style={{ fontSize: 13 }}>睡眠 {detail.readiness.sleep}h · 疲労 {detail.readiness.fatigue} · {({ day: '日勤', night: '当直', post: '明け', off: '休み' })[detail.readiness.shift]}</div>}
              {ids.map((id) => (
                <div key={id}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>{EXERCISES[id].name}</div>
                  {rows.filter((r) => r.exerciseId === id).map((r) => (
                    <div key={r.id} className="row-between num" style={{ fontSize: 15, color: r.kind === 'warmup' ? 'var(--t3)' : undefined, padding: '2px 0' }}>
                      <span>{r.kind === 'warmup' ? 'W' : r.kind === 'top' ? 'TOP' : ''} {fmtKg(r.kg)}kg × {r.reps}{r.note ? `（${r.note}）` : ''}</span>
                      <span>{r.pr && <span className="badge-pr" style={{ marginRight: 6 }}>{r.pr}</span>}{r.rpe ? `@${r.rpe}` : ''}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          );
        })()}
      </Sheet>
    </div>
  );
}
