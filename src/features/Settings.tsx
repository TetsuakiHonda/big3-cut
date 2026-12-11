import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getProgram, getSettings, saveProgram, saveSettings } from '../db/schema';
import { importZip, saveBackup } from '../db/backup';
import { loadFoods } from '../db/diet';
import { today } from '../db/training';
import { macroTargets } from '../domain/nutrition';
import { LIFTS, type Lift, type Settings } from '../domain/types';
import { fmt, fmtKg, go, NumberSheet, useToast } from '../ui/common';
import { IChevronL, IChevronR } from '../ui/icons';

type NumKey = 'heightCm' | 'age' | 'goalWeight' | 'kcalTarget' | 'proteinG' | 'dayCutoffHour' | 'barKg' | 'collarKg';
const NUM_FIELDS: Record<NumKey, { label: string; unit: string; step: number; decimals?: boolean }> = {
  heightCm: { label: '身長', unit: 'cm', step: 1 },
  age: { label: '年齢', unit: '歳', step: 1 },
  goalWeight: { label: '目標体重', unit: 'kg', step: 0.5, decimals: true },
  kcalTarget: { label: '目標カロリー', unit: 'kcal', step: 50 },
  proteinG: { label: 'タンパク質', unit: 'g', step: 5 },
  dayCutoffHour: { label: '日付の区切り', unit: '時', step: 1 },
  barKg: { label: 'バー重量', unit: 'kg', step: 5 },
  collarKg: { label: 'カラー（1個）', unit: 'kg', step: 2.5, decimals: true },
};
const LIFT_NAME: Record<Lift, string> = { squat: 'スクワット', bench: 'ベンチプレス', deadlift: 'デッドリフト' };

export default function SettingsPage() {
  const toast = useToast();
  const data = useLiveQuery(async () => ({ settings: await getSettings(), program: await getProgram(), date: await today() }), []);
  const [edit, setEdit] = useState<NumKey | null>(null);
  const [liftEdit, setLiftEdit] = useState<Lift | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [foodInfo, setFoodInfo] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
    loadFoods().then((f) => setFoodInfo(`${f.length}品目`));
  }, []);

  if (!data) return <div className="page" />;
  const { settings, program } = data;
  const t = macroTargets(settings.kcalTarget, settings.proteinG);
  const set = (patch: Partial<Settings>) => saveSettings(patch);

  const Row = ({ k }: { k: NumKey }) => (
    <button className="list-row" style={{ width: '100%', textAlign: 'left' }} onClick={() => setEdit(k)}>
      <span className="grow">{NUM_FIELDS[k].label}</span>
      <span className="num sub">{k === 'kcalTarget' ? fmt(settings[k]) : fmtKg(settings[k] as number)} {NUM_FIELDS[k].unit}</span>
      <IChevronR size={16} color="var(--t3)" />
    </button>
  );
  const DateRow = ({ label, k }: { label: string; k: 'dietStart' | 'competitionDate' }) => (
    <label className="list-row">
      <span className="grow">{label}</span>
      <input type="date" value={settings[k] ?? ''} onChange={(e) => set({ [k]: e.target.value || undefined })} style={{ width: 170, height: 40, background: 'var(--s2)' }} />
    </label>
  );
  const Toggle = ({ label, sub, on, onChange }: { label: string; sub?: string; on: boolean; onChange: (v: boolean) => void }) => (
    <label className="list-row">
      <span className="grow">{label}{sub && <span className="label" style={{ display: 'block', fontWeight: 400 }}>{sub}</span>}</span>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} style={{ width: 26, height: 26, accentColor: 'var(--accent)' as string }} />
    </label>
  );

  return (
    <div className="page no-tab">
      <div className="nav"><button className="back" onClick={() => go('home')}><IChevronL size={22} strokeWidth={2.2} />ホーム</button></div>
      <div className="title">設定</div>

      <div className="section"><div className="section-head"><span className="h">バックアップ</span></div>
        <div className="panel">
          <div className="sub" style={{ fontSize: 13 }}>
            データはこのiPhoneの中だけに保存されます。ホーム画面のアイコンを削除するとデータも消えるため、定期的に「ファイル」アプリへ保存してください。
          </div>
          <div className="sub num" style={{ fontSize: 13, marginTop: 8 }}>
            最終バックアップ: {settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleString('ja-JP') : 'なし'}
            {persisted != null && <> · 自動削除の保護: {persisted ? '有効' : '未許可'}</>}
          </div>
          <button className="btn-primary" style={{ marginTop: 14 }} onClick={async () => {
            const r = await saveBackup();
            if (r !== 'cancelled') toast({ text: 'バックアップを書き出しました' });
          }}>バックアップを保存（ZIP）</button>
          <input ref={fileRef} type="file" accept=".zip,application/zip" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (!f) return;
            if (!confirm('現在のデータをすべて置き換えて復元します。よろしいですか？')) return;
            try { await importZip(f); toast({ text: '復元しました' }); } catch (err) { toast({ text: `復元できませんでした: ${(err as Error).message}`, ms: 5000 }); }
          }} />
          <button className="btn-secondary" style={{ marginTop: 8 }} onClick={() => fileRef.current?.click()}>バックアップから復元</button>
        </div>
      </div>

      <div className="section"><div className="section-head"><span className="h">からだ・目標</span></div>
        <div className="list"><Row k="heightCm" /><Row k="age" /><Row k="goalWeight" /><DateRow label="減量開始日" k="dietStart" /></div>
      </div>

      <div className="section"><div className="section-head"><span className="h">栄養目標</span><span className="sub num" style={{ fontSize: 13 }}>F {t.f}g · C {t.c}g</span></div>
        <div className="list"><Row k="kcalTarget" /><Row k="proteinG" /></div>
        <div className="label" style={{ fontWeight: 400, marginTop: 8 }}>脂質は総カロリーの25%（下限55g）、炭水化物は残りで自動計算します。目標カロリーは「分析」の見直し提案からも更新できます。</div>
      </div>

      <div className="section"><div className="section-head"><span className="h">トレーニング</span><span className="sub num" style={{ fontSize: 13 }}>Block{program.block} W{program.week}</span></div>
        <div className="list">
          {LIFTS.map((l) => (
            <button key={l} className="list-row" style={{ width: '100%', textAlign: 'left' }} onClick={() => setLiftEdit(l)}>
              <span className="grow">{LIFT_NAME[l]} 推定1RM</span><span className="num sub">{fmtKg(program.e1rm[l])} kg</span><IChevronR size={16} color="var(--t3)" />
            </button>
          ))}
          <DateRow label="試合日" k="competitionDate" />
        </div>
        <div className="label" style={{ fontWeight: 400, marginTop: 8 }}>試合日の21日前からピーキング（重い日をシングル・ダブル中心に）へ自動で切り替えます。</div>
      </div>

      <div className="section"><div className="section-head"><span className="h">プレート・表示</span></div>
        <div className="list">
          <Row k="barKg" /><Row k="collarKg" />
          <Toggle label="1.25kgプレートあり" sub="なしの場合は5kg刻みで重量を丸めます" on={settings.has125} onChange={(v) => set({ has125: v })} />
          <Row k="dayCutoffHour" />
          <Toggle label="減光モード" sub="夜勤中・暗い場所向けに明るさを抑えます" on={settings.dim} onChange={(v) => set({ dim: v })} />
        </div>
      </div>

      <div className="section"><div className="section-head"><span className="h">データについて</span></div>
        <div className="panel sub" style={{ fontSize: 13, lineHeight: 1.7 }}>
          食品データ: {foodInfo}（現在は暫定データ。日本食品標準成分表（八訂）を取り込むと置き換わります）<br />
          出典予定: 文部科学省「日本食品標準成分表（八訂）増補2023年」<br />
          このアプリは個人の記録用です。数値は目安であり、医学的な助言ではありません。
        </div>
        <button className="btn-text" style={{ width: '100%', marginTop: 8, color: 'var(--danger)' }} onClick={async () => {
          if (!confirm('トレーニングの進行（ブロック・週・調整値）を最初からやり直します。記録は残ります。よろしいですか？')) return;
          await saveProgram({ ...program, block: 1, week: 1, doneDays: [], offsets: { squat: 0, bench: 0, deadlift: 0 }, pendingDown: { squat: false, bench: false, deadlift: false }, blockStartE1rm: { ...program.e1rm } });
          toast({ text: 'プログラムをリセットしました' });
        }}>プログラムの進行をリセット</button>
      </div>

      {edit && (
        <NumberSheet open title={NUM_FIELDS[edit].label} unit={NUM_FIELDS[edit].unit} step={NUM_FIELDS[edit].step} decimals={NUM_FIELDS[edit].decimals}
          value={settings[edit] as number} onClose={() => setEdit(null)} onDone={(v) => set({ [edit]: v } as Partial<Settings>)} />
      )}
      {liftEdit && (
        <NumberSheet open title={`${LIFT_NAME[liftEdit]} 推定1RM`} unit="kg" step={2.5} value={program.e1rm[liftEdit]} onClose={() => setLiftEdit(null)}
          onDone={async (v) => {
            if (v <= 0) return;
            const p = await getProgram();
            await saveProgram({ ...p, e1rm: { ...p.e1rm, [liftEdit]: v }, blockStartE1rm: { ...p.blockStartE1rm, [liftEdit]: v } });
            await db.e1rmLog.add({ date: data.date, lift: liftEdit, value: v });
          }} />
      )}
    </div>
  );
}
