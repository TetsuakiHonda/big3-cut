import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSettings, SLOT_LABEL, type CustomFood, type MealItem, type MealSlot } from '../db/schema';
import { addItems, allFoods, dayTotals, mealFor, removeItem } from '../db/diet';
import { today } from '../db/training';
import { macroTargets, scale, searchFoods, sum, type Food } from '../domain/nutrition';
import { addDays, jpDate } from '../domain/dates';
import type { Nutrients } from '../domain/types';
import { fmt, Sheet, useToast } from '../ui/common';
import { ICamera, IChevronL, IChevronR, IPlus, ISearch } from '../ui/icons';
import { usePhotoUrl } from '../ui/Thumb';
import { savePhoto } from './photo';

const SLOTS = Object.keys(SLOT_LABEL) as MealSlot[];
const r1 = (n: number) => Math.round(n * 10) / 10;

function defaultSlot(): MealSlot {
  const h = new Date().getHours();
  if (h >= 4 && h < 10) return 'breakfast';
  if (h >= 10 && h < 15) return 'lunch';
  if (h >= 15 && h < 22) return 'dinner';
  return 'snack';
}

export default function Meals({ slotArg }: { slotArg?: string }) {
  const toast = useToast();
  const [slot, setSlot] = useState<MealSlot>(SLOTS.includes(slotArg as MealSlot) ? (slotArg as MealSlot) : defaultSlot());
  const [dateOffset, setDateOffset] = useState(0);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'recent' | 'mine'>('recent');
  const [pick, setPick] = useState<Food | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [comboOpen, setComboOpen] = useState(false);
  const [mineEdit, setMineEdit] = useState<CustomFood | null>(null);
  const [photoBig, setPhotoBig] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [foods, setFoods] = useState<Food[]>([]);

  const data = useLiveQuery(async () => {
    const base = await today();
    const date = addDays(base, dateOffset);
    const [settings, totals, meal, recents, mine, flag] = await Promise.all([
      getSettings(), dayTotals(date), db.meals.where('[date+slot]').equals([date, slot]).first(),
      db.recents.orderBy('usedAt').reverse().limit(30).toArray(), db.customFoods.orderBy('usedAt').reverse().toArray(), db.days.get(date),
    ]);
    return { date, settings, totals, meal, recents, mine, complete: flag?.complete ?? false };
  }, [dateOffset, slot]);

  useEffect(() => { allFoods().then(setFoods); }, [data?.mine.length]);
  const results = useMemo(() => searchFoods(foods, q), [foods, q]);
  const foodByKey = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const photoUrl = usePhotoUrl(data?.meal?.photoId, true);

  if (!data) return <div className="page" />;
  const { date, settings, totals, meal, recents, mine, complete } = data;
  const targets = macroTargets(settings.kcalTarget, settings.proteinG);
  const items = meal?.items ?? [];
  const mealSum = sum(items);
  const left: Nutrients = { kcal: targets.kcal - totals.total.kcal, p: targets.p - totals.total.p, f: targets.f - totals.total.f, c: targets.c - totals.total.c };

  const onPhoto = async (f?: File) => {
    if (!f) return;
    try {
      const id = await savePhoto(f);
      const m = await mealFor(date, slot);
      if (m.photoId) await db.photos.delete(m.photoId);
      await db.meals.update(m.id!, { photoId: id });
    } catch {
      toast({ text: '写真を保存できませんでした' });
    }
  };

  const quickAdd = async (food: Food, grams: number) => {
    await addItems(date, slot, [{ name: food.name, foodKey: food.id, grams, ...scale(food.per100, grams) }]);
    toast({ text: `${food.name} ${grams}g を追加` });
  };

  const addCombo = async (c: CustomFood) => {
    if (!c.items) return;
    await addItems(date, slot, c.items.map((i) => ({ ...i })));
    await db.customFoods.update(c.id!, { usedAt: Date.now() });
    toast({ text: `${c.name} を追加` });
  };

  return (
    <div style={{ paddingBottom: 'calc(var(--safe-b) + 170px)' }}>
      <div style={{ position: 'sticky', top: 0, zIndex: 5, background: 'var(--bg)', padding: 'calc(var(--safe-t) + 8px) 16px 12px' }}>
        <div className="row-between" style={{ marginBottom: 10 }}>
          <span className="title" style={{ fontSize: 28 }}>食事</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button aria-label="前の日" style={{ padding: 8, color: 'var(--t2)' }} onClick={() => setDateOffset(dateOffset - 1)}><IChevronL size={20} /></button>
            <span className="sub" style={{ minWidth: 86, textAlign: 'center' }}>{dateOffset === 0 ? '今日' : jpDate(date)}</span>
            <button aria-label="次の日" style={{ padding: 8, color: dateOffset >= 0 ? 'var(--s3)' : 'var(--t2)' }} disabled={dateOffset >= 0} onClick={() => setDateOffset(dateOffset + 1)}><IChevronR size={20} /></button>
          </div>
        </div>
        <div className="seg sm" style={{ borderRadius: 14 }}>
          {SLOTS.map((s) => <button key={s} className={slot === s ? 'on' : ''} onClick={() => setSlot(s)} style={{ height: 40, fontSize: 15 }}>{SLOT_LABEL[s]}</button>)}
        </div>
        <div className="num" style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 1fr 1fr', gap: 10, marginTop: 12 }}>
          <Remain k="残り" v={left.kcal} unit=" kcal" pct={totals.total.kcal / targets.kcal} accent />
          <Remain k="P 残り" v={left.p} unit="g" pct={totals.total.p / targets.p} />
          <Remain k="F 残り" v={left.f} unit="g" pct={totals.total.f / targets.f} />
          <Remain k="C 残り" v={left.c} unit="g" pct={totals.total.c / targets.c} />
        </div>
      </div>

      <div style={{ padding: '0 16px' }}>
        {/* photo */}
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ''; }} />
        {photoUrl ? (
          <div style={{ height: 160, borderRadius: 20, position: 'relative', overflow: 'hidden', backgroundImage: `url(${photoUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }} onClick={() => setPhotoBig(true)}>
            <button onClick={(e) => { e.stopPropagation(); fileRef.current?.click(); }} style={{ position: 'absolute', right: 10, bottom: 10, height: 32, padding: '0 12px', borderRadius: 16, background: 'rgba(10,10,11,.6)', backdropFilter: 'blur(10px)', fontSize: 13, fontWeight: 600 }}>撮り直す</button>
          </div>
        ) : (
          <button onClick={() => fileRef.current?.click()} style={{ width: '100%', height: 88, borderRadius: 20, boxShadow: 'inset 0 0 0 1px var(--s3)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--t2)', fontWeight: 600 }}>
            <ICamera size={22} />{SLOT_LABEL[slot]}の写真を撮る
          </button>
        )}

        {/* items */}
        <div className="list" style={{ marginTop: 16 }}>
          {items.length === 0 && <div className="empty">下の検索から食材を追加</div>}
          {items.map((it, i) => (
            <button key={i} className="list-row" style={{ width: '100%', textAlign: 'left', minHeight: 60 }} onClick={() => setEditIdx(i)}>
              <span className="grow">
                <span style={{ fontSize: 16, fontWeight: 600, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.name}</span>
                <span className="num" style={{ fontSize: 13, color: 'var(--t2)' }}>{it.estimated ? '推定 · ' : ''}P {r1(it.p)} · F {r1(it.f)} · C {r1(it.c)}</span>
              </span>
              <span className="num sub">{it.grams ? `${it.grams}g` : it.amountLabel ?? ''}</span>
              <span className="num" style={{ width: 52, textAlign: 'right', fontWeight: 700 }}>{fmt(it.kcal)}</span>
            </button>
          ))}
          {items.length > 0 && (
            <div className="row-between num" style={{ padding: '12px 0', fontSize: 13, color: 'var(--t2)' }}>
              <span>{SLOT_LABEL[slot]} 合計</span>
              <span><b style={{ color: 'var(--t1)' }}>{fmt(mealSum.kcal)}</b> kcal · P {r1(mealSum.p)} · F {r1(mealSum.f)} · C {r1(mealSum.c)}</span>
            </div>
          )}
        </div>
        {items.length > 1 && <button className="btn-text" onClick={() => setComboOpen(true)}>＋ この食事をマイ食品（セット）に保存</button>}

        {/* suggestions */}
        <div className="chips" style={{ marginTop: 24 }}>
          <button className={`chip ${tab === 'recent' ? 'on' : ''}`} style={{ height: 34, fontSize: 13 }} onClick={() => setTab('recent')}>最近</button>
          <button className={`chip ${tab === 'mine' ? 'on' : ''}`} style={{ height: 34, fontSize: 13 }} onClick={() => setTab('mine')}>マイ食品</button>
        </div>
        <div className="stack" style={{ marginTop: 10, gap: 6 }}>
          {tab === 'recent' && recents.length === 0 && <div className="empty">使った食材がここに並びます</div>}
          {tab === 'recent' && recents.map((r) => {
            const f = foodByKey.get(r.foodKey);
            if (!f) return null;
            const g = r.grams ?? f.unit?.grams ?? 100;
            const n = scale(f.per100, g);
            return <SuggestRow key={r.foodKey} name={f.name} sub={`${g}g · ${fmt(n.kcal)}kcal · P${r1(n.p)}`} onOpen={() => setPick(f)} onAdd={() => quickAdd(f, g)} />;
          })}
          {tab === 'mine' && mine.length === 0 && <div className="empty">kcal直接入力や「セットに保存」で登録できます</div>}
          {tab === 'mine' && mine.map((c) => {
            if (c.kind === 'combo') {
              const n = sum(c.items ?? []);
              return <SuggestRow key={c.id} name={c.name} tag="セット" sub={`${(c.items ?? []).map((i) => i.name).join('・')} · ${fmt(n.kcal)}kcal · P${r1(n.p)}`} onOpen={() => setMineEdit(c)} onAdd={() => addCombo(c)} />;
            }
            const f: Food = { id: 'c:' + c.id, name: c.name, per100: c.per100!, unit: c.unit, source: 'custom' };
            const g = c.unit?.grams ?? 100;
            const n = scale(f.per100, g);
            return <SuggestRow key={c.id} name={c.name} sub={`${c.unit ? c.unit.label : '100g'} · ${fmt(n.kcal)}kcal · P${r1(n.p)}`} onOpen={() => setMineEdit(c)} onAdd={() => quickAdd(f, g)} />;
          })}
        </div>

        <button className="btn-secondary" style={{ marginTop: 24, height: 48, fontSize: 15, color: complete ? 'var(--accent)' : undefined }}
          onClick={() => db.days.put({ date, complete: !complete })}>
          {complete ? '✓ この日の記録は完了（TDEE計算に使用）' : 'この日の記録を完了にする'}
        </button>
        <div className="label" style={{ marginTop: 8, textAlign: 'center', fontWeight: 400 }}>完了にした日だけを消費カロリーの推定に使います</div>
      </div>

      {/* search results overlay */}
      {q && (
        <div style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', width: 'min(100vw, 480px)', top: 0, bottom: 'calc(var(--safe-b) + 152px)', background: 'var(--bg)', zIndex: 15, overflowY: 'auto', padding: 'calc(var(--safe-t) + 16px) 16px 16px' }}>
          <div className="label" style={{ marginBottom: 8 }}>「{q}」の検索結果 {results.length}件</div>
          <div className="stack" style={{ gap: 6 }}>
            {results.map((f) => {
              const g = f.unit?.grams ?? 100;
              const n = scale(f.per100, g);
              return <SuggestRow key={f.id} name={f.name} tag={f.source === 'custom' ? 'マイ' : undefined} sub={`${f.unit ? `${f.unit.label} ${g}g` : '100g'} · ${fmt(n.kcal)}kcal · P${r1(n.p)}`} onOpen={() => setPick(f)} onAdd={() => { quickAdd(f, g); setQ(''); }} />;
            })}
            {results.length === 0 && <div className="empty">見つかりません。「kcal」から直接入力できます</div>}
          </div>
        </div>
      )}

      {/* bottom search bar */}
      <div style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', width: 'min(100vw, 480px)', bottom: 'calc(var(--safe-b) + 84px)', padding: '10px 16px', background: 'rgba(10,10,11,.86)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', display: 'flex', gap: 8, zIndex: 16 }}>
        <label style={{ flex: 1, height: 52, borderRadius: 16, background: 'var(--s2)', display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px', color: 'var(--t3)' }}>
          <ISearch size={18} strokeWidth={2.2} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="食材を検索" enterKeyHint="search" style={{ background: 'transparent', padding: 0, height: 48, boxShadow: 'none' }} />
          {q && <button onClick={() => setQ('')} style={{ color: 'var(--t2)', fontSize: 13 }}>消す</button>}
        </label>
        <button aria-label="写真" onClick={() => fileRef.current?.click()} style={{ width: 52, height: 52, borderRadius: 16, background: 'var(--s2)', display: 'grid', placeItems: 'center' }}><ICamera size={22} /></button>
        <button aria-label="kcalを直接入力" onClick={() => setManualOpen(true)} style={{ width: 52, height: 52, borderRadius: 16, background: 'var(--s2)', fontSize: 13, fontWeight: 800, color: 'var(--t2)' }}>kcal</button>
      </div>

      <GramSheet food={pick} left={left} onClose={() => setPick(null)} onAdd={async (g) => { await quickAdd(pick!, g); setPick(null); setQ(''); }} />
      <ManualSheet open={manualOpen} onClose={() => setManualOpen(false)} onAdd={async (item, save) => {
        await addItems(date, slot, [item]);
        if (save) await db.customFoods.add({ name: item.name, kind: 'combo', items: [{ ...item }], usedAt: Date.now() });
        setManualOpen(false);
        toast({ text: `${item.name} を追加` });
      }} />
      <ItemSheet item={editIdx != null ? items[editIdx] : undefined} onClose={() => setEditIdx(null)}
        onDelete={async () => { await removeItem(meal!.id!, editIdx!); setEditIdx(null); }}
        onSave={async (it) => { const next = [...items]; next[editIdx!] = it; await db.meals.update(meal!.id!, { items: next }); setEditIdx(null); }} />
      <ComboSheet open={comboOpen} defaultName={`いつもの${SLOT_LABEL[slot]}`} onClose={() => setComboOpen(false)} onSave={async (name) => {
        await db.customFoods.add({ name, kind: 'combo', items: items.map((i) => ({ ...i })), usedAt: Date.now() });
        setComboOpen(false); setTab('mine');
        toast({ text: `マイ食品「${name}」を保存しました` });
      }} />
      <Sheet open={!!mineEdit} onClose={() => setMineEdit(null)} title={mineEdit?.name}>
        {mineEdit?.kind === 'combo' && (mineEdit.items ?? []).map((i, k) => <div key={k} className="row-between num sub" style={{ padding: '4px 0' }}><span>{i.name}</span><span>{fmt(i.kcal)} kcal</span></div>)}
        <button className="btn-text" style={{ width: '100%', marginTop: 16, color: 'var(--danger)' }} onClick={async () => { await db.customFoods.delete(mineEdit!.id!); setMineEdit(null); }}>このマイ食品を削除</button>
      </Sheet>
      <Sheet open={photoBig} onClose={() => setPhotoBig(false)}>
        {photoUrl && <img src={photoUrl} alt="" style={{ width: '100%', borderRadius: 16 }} />}
        <button className="btn-text" style={{ width: '100%', marginTop: 12, color: 'var(--danger)' }} onClick={async () => {
          if (meal?.photoId) { await db.photos.delete(meal.photoId); await db.meals.update(meal.id!, { photoId: undefined }); }
          setPhotoBig(false);
        }}>写真を削除</button>
      </Sheet>
    </div>
  );
}

function Remain({ k, v, unit, pct, accent }: { k: string; v: number; unit: string; pct: number; accent?: boolean }) {
  const over = v < 0;
  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--t2)', fontWeight: 600 }}>{over ? k.replace('残り', 'オーバー') : k}</div>
      <div style={{ fontSize: 17, fontWeight: 700, margin: '2px 0 6px', color: over ? 'var(--warn)' : undefined }}>{fmt(Math.abs(v))}<span style={{ fontSize: 12, color: 'var(--t2)' }}>{unit}</span></div>
      <div className="bar"><i className={over ? 'over' : ''} style={{ width: `${Math.min(100, pct * 100)}%`, background: accent && !over ? 'var(--accent)' : undefined }} /></div>
    </div>
  );
}

function SuggestRow({ name, sub, tag, onOpen, onAdd }: { name: string; sub: string; tag?: string; onOpen: () => void; onAdd: () => void }) {
  return (
    <div style={{ minHeight: 56, borderRadius: 14, background: 'var(--s1)', display: 'flex', alignItems: 'center', padding: '6px 8px 6px 14px', gap: 10 }}>
      <button onClick={onOpen} style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{name}</span>{tag && <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)', marginLeft: 6 }}>{tag}</span>}
        <span className="num" style={{ display: 'block', fontSize: 12, color: 'var(--t2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</span>
      </button>
      <button aria-label="追加" onClick={onAdd} style={{ width: 44, height: 44, borderRadius: 12, background: 'var(--s3)', display: 'grid', placeItems: 'center', flex: 'none' }}><IPlus size={18} strokeWidth={2.4} /></button>
    </div>
  );
}

function GramSheet({ food, left, onClose, onAdd }: { food: Food | null; left: Nutrients; onClose: () => void; onAdd: (g: number) => void }) {
  const [g, setG] = useState(100);
  useEffect(() => { if (food) setG(food.unit?.grams ?? 100); }, [food]);
  if (!food) return null;
  const n = scale(food.per100, g);
  const chips = [...(food.unit ? [[food.unit.label, food.unit.grams] as const] : []), ...[50, 100, 150, 200].map((x) => [`${x}g`, x] as const)];
  return (
    <Sheet open onClose={onClose} title={food.name}>
      <div className="stepper">
        <button className="step" onClick={() => setG(Math.max(5, g - 10))}>−</button>
        <label className="val num" style={{ background: 'var(--s3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <input inputMode="numeric" value={g} onChange={(e) => setG(Number(e.target.value.replace(/\D/g, '')) || 0)} style={{ background: 'transparent', textAlign: 'right', width: 90, fontSize: 34, fontWeight: 700, padding: 0, height: 52, boxShadow: 'none' }} />
          <span className="sub" style={{ marginLeft: 4 }}>g</span>
        </label>
        <button className="step" onClick={() => setG(g + 10)}>＋</button>
      </div>
      <div className="chips" style={{ marginTop: 12 }}>{chips.map(([l, x]) => <button key={l} className={`chip ${g === x ? 'on' : ''}`} onClick={() => setG(x)}>{l}</button>)}</div>
      <div className="panel num" style={{ background: 'var(--s3)', marginTop: 16, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, textAlign: 'center' }}>
        {([['kcal', n.kcal, left.kcal, ''], ['P', n.p, left.p, 'g'], ['F', n.f, left.f, 'g'], ['C', n.c, left.c, 'g']] as const).map(([k, v, l, u]) => (
          <div key={k}>
            <div className="label">{k}</div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{k === 'kcal' ? fmt(v) : r1(v)}</div>
            <div style={{ fontSize: 11, color: l - v < 0 ? 'var(--warn)' : 'var(--t3)' }}>残り {fmt(l - v)}{u}</div>
          </div>
        ))}
      </div>
      <button className="btn-primary" style={{ marginTop: 16 }} disabled={g <= 0} onClick={() => onAdd(g)}>{g}g を追加</button>
      {food.source === 'seed' && <div className="label" style={{ marginTop: 10, fontWeight: 400, textAlign: 'center' }}>暫定データ（成分表の取り込み後に置き換わります）</div>}
    </Sheet>
  );
}

function ManualSheet({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (i: MealItem, save: boolean) => void }) {
  const [name, setName] = useState('');
  const [v, setV] = useState({ kcal: '', p: '', f: '', c: '' });
  const [est, setEst] = useState(true);
  const [save, setSave] = useState(false);
  useEffect(() => { if (open) { setName(''); setV({ kcal: '', p: '', f: '', c: '' }); setEst(true); setSave(false); } }, [open]);
  const n = (s: string) => Number(s) || 0;
  const kcalFromPfc = n(v.p) * 4 + n(v.f) * 9 + n(v.c) * 4;
  return (
    <Sheet open={open} onClose={onClose} title="kcal・PFCを直接入力">
      <div className="field"><span className="label">名前</span><input placeholder="例: 食堂 日替わり定食" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 14 }}>
        {(['kcal', 'p', 'f', 'c'] as const).map((k) => (
          <div key={k} className="field" style={{ marginTop: 0 }}>
            <span className="label">{k === 'kcal' ? 'kcal' : k.toUpperCase() + ' g'}</span>
            <input inputMode="decimal" value={v[k]} placeholder={k === 'kcal' && kcalFromPfc ? String(Math.round(kcalFromPfc)) : ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} style={{ padding: '0 8px', textAlign: 'center' }} />
          </div>
        ))}
      </div>
      <div className="label" style={{ marginTop: 6, fontWeight: 400 }}>kcalを空欄にするとPFCから計算します</div>
      <label className="row-between" style={{ marginTop: 14 }}><span>推定値（食堂・外食の目安）</span><input type="checkbox" checked={est} onChange={(e) => setEst(e.target.checked)} style={{ width: 24, height: 24, accentColor: 'var(--accent)' as string }} /></label>
      <label className="row-between" style={{ marginTop: 10 }}><span>マイ食品にも保存</span><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} style={{ width: 24, height: 24, accentColor: 'var(--accent)' as string }} /></label>
      <button className="btn-primary" style={{ marginTop: 18 }} disabled={!name.trim() || (!n(v.kcal) && !kcalFromPfc)}
        onClick={() => onAdd({ name: name.trim(), kcal: n(v.kcal) || kcalFromPfc, p: n(v.p), f: n(v.f), c: n(v.c), estimated: est, amountLabel: '1食' }, save)}>追加</button>
    </Sheet>
  );
}

function ItemSheet({ item, onClose, onDelete, onSave }: { item?: MealItem; onClose: () => void; onDelete: () => void; onSave: (i: MealItem) => void }) {
  const [g, setG] = useState(0);
  useEffect(() => { if (item?.grams) setG(item.grams); }, [item]);
  if (!item) return null;
  const k = item.grams ? g / item.grams : 1;
  return (
    <Sheet open onClose={onClose} title={item.name}>
      {item.grams ? (
        <div className="stepper">
          <button className="step" onClick={() => setG(Math.max(5, g - 10))}>−</button>
          <div className="val num" style={{ background: 'var(--s3)' }}>{g}<span className="sub" style={{ marginLeft: 4 }}>g</span></div>
          <button className="step" onClick={() => setG(g + 10)}>＋</button>
        </div>
      ) : <div className="sub">{item.amountLabel ?? ''}</div>}
      <div className="sub num" style={{ marginTop: 12 }}>{fmt(item.kcal * k)} kcal · P {r1(item.p * k)} · F {r1(item.f * k)} · C {r1(item.c * k)}</div>
      {item.grams && <button className="btn-primary" style={{ marginTop: 16 }} onClick={() => onSave({ ...item, grams: g, kcal: item.kcal * k, p: item.p * k, f: item.f * k, c: item.c * k })}>保存</button>}
      <button className="btn-text" style={{ width: '100%', marginTop: 8, color: 'var(--danger)' }} onClick={onDelete}>この食材を削除</button>
    </Sheet>
  );
}

function ComboSheet({ open, defaultName, onClose, onSave }: { open: boolean; defaultName: string; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(defaultName);
  useEffect(() => { if (open) setName(defaultName); }, [open, defaultName]);
  return (
    <Sheet open={open} onClose={onClose} title="マイ食品（セット）に保存">
      <div className="field"><span className="label">名前</span><input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <button className="btn-primary" style={{ marginTop: 16 }} disabled={!name.trim()} onClick={() => onSave(name.trim())}>保存</button>
    </Sheet>
  );
}
