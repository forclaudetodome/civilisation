import { useMemo, useState, type ReactNode } from 'react';
import { client } from './client';
import { useStore } from './store';
import { Section, Segmented, fmtYear } from './components';
import { Flag } from './Flag';
import { TECHS, TECH_INDEX } from '../sim/techs';
import { ERAS, Res } from '../sim/types';
import { GOVS, GOV_TYPES } from '../sim/government';
import { RES_INFO } from '../render/palette';
import type { Intervention } from '../sim/interventions';
import type { DisasterKind, GovType, Spending } from '../sim/state';

type Tab = 'civ' | 'region' | 'world' | 'history';

const act = (a: Intervention) => { void client.intervene(a); };

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block mb-2"><span className="text-[11.5px] text-ink-2">{label}</span><div className="mt-0.5">{children}</div></label>;
}
function Btns({ children }: { children: ReactNode }) { return <div className="flex flex-wrap gap-1.5 mt-1.5">{children}</div>; }
function Sel<T extends string | number>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { v: T; label: string }[] }) {
  return (
    <select className="input text-[12.5px]" value={String(value)} onChange={(e) => {
      const o = options.find((x) => String(x.v) === e.target.value); if (o) onChange(o.v);
    }}>
      {options.map((o) => <option key={String(o.v)} value={String(o.v)}>{o.label}</option>)}
    </select>
  );
}

/** The overseer's console: interventions on civilisations, regions and the world, plus their history. */
export function Overseer() {
  const [tab, setTab] = useState<Tab>('civ');
  const interventions = useStore(client.store, (s) => s.interventions);
  return (
    <aside className="absolute right-3 top-3 bottom-3 w-[360px] panel rounded-xl z-30 flex flex-col overflow-hidden fade-in">
      <div className="px-4 pt-3 pb-2 border-b border-line">
        <div className="flex items-center justify-between">
          <div className="font-display text-[22px] font-semibold">Overseer</div>
          <button className="btn btn-ghost -mr-2" onClick={() => client.store.set({ overseerOpen: false })} aria-label="Close">✕</button>
        </div>
        <div className="text-[11.5px] text-ink-3 mb-2">You shape conditions; the simulation decides what happens next. Every act is recorded.</div>
        <Segmented value={tab} onChange={setTab} options={[{ id: 'civ', label: 'Civilisation' }, { id: 'region', label: 'Region' }, { id: 'world', label: 'World' }, { id: 'history', label: `History · ${interventions.length}` }]} />
      </div>
      <div className="overflow-y-auto flex-1">
        {tab === 'civ' && <CivTab />}
        {tab === 'region' && <RegionTab />}
        {tab === 'world' && <WorldTab />}
        {tab === 'history' && <HistoryTab />}
      </div>
    </aside>
  );
}

function useCivOptions(exclude: number) {
  const civs = useStore(client.store, (s) => s.civs);
  return useMemo(() => civs.filter((c) => c.alive && c.id !== exclude).sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ v: c.id, label: c.name })), [civs, exclude]);
}

function CivTab() {
  const id = useStore(client.store, (s) => s.selectedCiv);
  const civ = useStore(client.store, (s) => s.civs[s.selectedCiv]);
  const wars = useStore(client.store, (s) => s.wars);
  const religions = useStore(client.store, (s) => s.religions);
  const others = useCivOptions(id);
  const [tech, setTech] = useState(-1);
  const [boost, setBoost] = useState(2);
  const [boostYears, setBoostYears] = useState(50);
  const [gov, setGov] = useState<GovType>('democracy');
  const [other, setOther] = useState(-1);
  const [tax, setTax] = useState(0.15);
  const [focus, setFocus] = useState<keyof Spending | 'balanced'>('balanced');
  const [migration, setMigration] = useState<'open' | 'normal' | 'restricted'>('normal');
  const [trade, setTrade] = useState<'open' | 'normal' | 'closed'>('normal');
  const [years, setYears] = useState(50);
  const [faith, setFaith] = useState(-1);
  if (!civ || !civ.alive) return <div className="p-4 text-ink-3 text-[12.5px]">Select a living civilisation on the map or in the list to act on it.</div>;
  const unknown = TECHS.map((t, i) => ({ t, i })).filter(({ i }) => !civ.techs[i]);
  const techSel = tech >= 0 && !civ.techs[tech] ? tech : unknown[0]?.i ?? -1;
  const otherSel = others.some((o) => o.v === other) ? other : others[0]?.v ?? -1;
  const faithSel = religions.some((r) => r.id === faith) ? faith : religions[0]?.id ?? -1;
  const myWars = wars.filter((w) => w.end === null && (w.attackers.includes(id) || w.defenders.includes(id)));
  const otherCiv = otherSel >= 0 ? useStoreCiv(otherSel) : null;
  return (
    <div>
      <div className="flex items-center gap-2 px-4 py-3 border-b border-line">
        <Flag flag={civ.flag} size={28} /><div className="font-semibold text-[15px] truncate">{civ.name}</div>
      </div>
      <Section title="Technology">
        {unknown.length > 0 ? <>
          <Field label="Technology">
            <Sel value={techSel} onChange={setTech} options={unknown.map(({ t, i }) => ({ v: i, label: `${t.alien ? 'Alien' : ERAS[t.era]} · ${t.name}${civ.banned[i] ? ' (suppressed)' : ''}` }))} />
          </Field>
          <Btns>
            <button className="btn" onClick={() => act({ kind: 'tech-grant', civ: id, tech: techSel })}>Introduce</button>
            {civ.banned[techSel]
              ? <button className="btn" onClick={() => act({ kind: 'tech-suppress', civ: id, tech: techSel, on: false })}>Lift suppression</button>
              : <button className="btn" onClick={() => act({ kind: 'tech-suppress', civ: id, tech: techSel, on: true })}>Suppress</button>}
          </Btns>
        </> : <div className="text-[12px] text-ink-3">{civ.name} knows every technology.</div>}
        <div className="grid grid-cols-2 gap-2 mt-3">
          <Field label="Research speed"><Sel value={boost} onChange={setBoost} options={[0.25, 0.5, 2, 4].map((v) => ({ v, label: `×${v}` }))} /></Field>
          <Field label="For"><Sel value={boostYears} onChange={setBoostYears} options={[25, 50, 100, 250].map((v) => ({ v, label: `${v} years` }))} /></Field>
        </div>
        <Btns><button className="btn" onClick={() => act({ kind: 'tech-accelerate', civ: id, factor: boost, years: boostYears })}>Set research speed</button></Btns>
      </Section>
      <Section title="Government & society">
        <Field label="Form of government"><Sel value={gov} onChange={setGov} options={GOV_TYPES.map((g) => ({ v: g, label: GOVS[g].label }))} /></Field>
        <Btns><button className="btn" onClick={() => act({ kind: 'government', civ: id, gov })}>Change government</button></Btns>
        <Btns>
          <button className="btn" onClick={() => act({ kind: 'stability', civ: id, delta: 0.25 })}>Calm the people</button>
          <button className="btn" onClick={() => act({ kind: 'stability', civ: id, delta: -0.25 })}>Stir unrest</button>
        </Btns>
        <Btns>
          <button className="btn" onClick={() => act({ kind: 'population', civ: id, factor: 1.2 })}>Population +20%</button>
          <button className="btn" onClick={() => act({ kind: 'population', civ: id, factor: 0.8 })}>Population −20%</button>
        </Btns>
        <Btns>
          <button className="btn" onClick={() => act({ kind: 'treasury', civ: id, share: 1 })}>Gift a year's GDP</button>
          <button className="btn" onClick={() => act({ kind: 'treasury', civ: id, share: -0.5 })}>Seize half the treasury</button>
        </Btns>
      </Section>
      <Section title="Policy" defaultOpen={false}>
        <Field label={`Tax rate · ${Math.round(tax * 100)}% of GDP`}><input type="range" min={0.02} max={0.5} step={0.01} value={tax} onChange={(e) => setTax(Number(e.target.value))} /></Field>
        <Field label="Budget priority"><Sel value={focus} onChange={setFocus} options={(['balanced', 'military', 'education', 'health', 'infrastructure', 'administration', 'welfare'] as const).map((v) => ({ v, label: v[0].toUpperCase() + v.slice(1) }))} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Borders"><Sel value={migration} onChange={setMigration} options={(['open', 'normal', 'restricted'] as const).map((v) => ({ v, label: v[0].toUpperCase() + v.slice(1) }))} /></Field>
          <Field label="Trade"><Sel value={trade} onChange={setTrade} options={(['open', 'normal', 'closed'] as const).map((v) => ({ v, label: v[0].toUpperCase() + v.slice(1) }))} /></Field>
        </div>
        <Field label="Keep for"><Sel value={years} onChange={setYears} options={[25, 50, 100].map((v) => ({ v, label: `${v} years` }))} /></Field>
        <Btns><button className="btn" onClick={() => act({ kind: 'policy', civ: id, tax, focus, migration, trade, years })}>Fix policy</button></Btns>
      </Section>
      <Section title="Relations & territory">
        {others.length > 0 ? <>
          <Field label="Other civilisation"><Sel value={otherSel} onChange={setOther} options={others} /></Field>
          <Btns>
            <button className="btn" onClick={() => act({ kind: 'war', a: id, b: otherSel })}>Declare war on</button>
            <button className="btn" onClick={() => act({ kind: 'alliance', a: id, b: otherSel, on: true })}>Ally with</button>
            <button className="btn" onClick={() => act({ kind: 'alliance', a: id, b: otherSel, on: false })}>Break alliance</button>
            <button className="btn" onClick={() => act({ kind: 'tech-share', from: id, to: otherSel })}>Share technology with</button>
            <button className="btn" onClick={() => act({ kind: 'vassal', overlord: id, vassal: otherSel, on: true })}>Make it our vassal</button>
            {otherCiv?.overlord === id && <button className="btn" onClick={() => act({ kind: 'vassal', overlord: id, vassal: otherSel, on: false })}>Release vassal</button>}
            <button className="btn" onClick={() => act({ kind: 'annex', civ: otherSel, into: id })}>Absorb it</button>
            <button className="btn" disabled={civ.warheads < 1 && (otherCiv?.warheads ?? 0) < 1} title="A stand-off between nuclear powers; most end in a climb-down, some in a launch" onClick={() => act({ kind: 'nuclear-crisis', a: id, b: otherSel })}>Nuclear crisis with</button>
          </Btns>
        </> : <div className="text-[12px] text-ink-3">No other civilisations exist.</div>}
        {myWars.map((w) => (
          <div key={w.id} className="flex items-center justify-between gap-2 mt-2 text-[12px]">
            <span className="truncate">{w.name}</span>
            <button className="btn" onClick={() => act({ kind: 'peace', war: w.id })}>Impose peace</button>
          </div>
        ))}
        <Btns><button className="btn" onClick={() => act({ kind: 'split', civ: id })}>Split in two</button></Btns>
      </Section>
      <Section title="Nuclear weapons" defaultOpen={civ.warheads >= 1 || civ.techs[TECH_INDEX.nukes] === 1}>
        <div className="text-[12px] text-ink-2 mb-1">{civ.warheads >= 1 ? `${civ.name} holds ${Math.round(civ.warheads).toLocaleString('en-GB')} warheads.` : civ.techs[TECH_INDEX.nukes] ? `${civ.name} can build nuclear weapons but has none.` : `${civ.name} does not know how to build nuclear weapons. Introduce Nuclear Weapons above first.`}</div>
        <Btns>
          <button className="btn" disabled={!civ.techs[TECH_INDEX.nukes]} onClick={() => act({ kind: 'arsenal', civ: id, delta: 100 })}>Give 100 warheads</button>
          <button className="btn" disabled={!civ.techs[TECH_INDEX.nukes]} onClick={() => act({ kind: 'arsenal', civ: id, delta: 1000 })}>Give 1,000</button>
          <button className="btn" disabled={civ.warheads < 1} onClick={() => act({ kind: 'arsenal', civ: id, delta: -1 })}>Dismantle arsenal</button>
        </Btns>
        <div className="text-[11px] text-ink-3 mt-1.5">Whether weapons are ever used is up to the simulation: deterrence, desperation in war, regimes and the world's taboo decide.</div>
      </Section>
      <Section title="Religion" defaultOpen={false}>
        {religions.length > 0 && <>
          <Field label="Faith"><Sel value={faithSel} onChange={setFaith} options={religions.map((r) => ({ v: r.id, label: r.name }))} /></Field>
          <Btns><button className="btn" onClick={() => act({ kind: 'religion', civ: id, religion: faithSel })}>Convert</button></Btns>
        </>}
        <Btns><button className="btn" onClick={() => act({ kind: 'found-religion', civ: id })}>Found a new faith here</button></Btns>
      </Section>
    </div>
  );
}
function useStoreCiv(id: number) { return client.store.get().civs[id]; }

function RegionTab() {
  const p = useStore(client.store, (s) => s.selectedProvince);
  const view = useStore(client.store, (s) => s.view);
  const cityNames = useStore(client.store, (s) => s.cityNames);
  const civs = useStore(client.store, (s) => s.civs);
  const [kind, setKind] = useState<DisasterKind>('earthquake');
  const [sev, setSev] = useState(0.6);
  const [res, setRes] = useState<Res>(Res.Iron);
  const [amt, setAmt] = useState(150);
  if (p < 0 || !view) return <div className="p-4 text-ink-3 text-[12.5px]">Click a region on the map to act on it.</div>;
  const owner = view.owner[p];
  const name = cityNames[p] || 'Selected region';
  return (
    <div>
      <div className="px-4 py-3 border-b border-line">
        <div className="font-semibold text-[15px]">{name}</div>
        <div className="text-[12px] text-ink-3">{owner >= 0 ? civs[owner]?.name : view.pop[p] > 0 ? 'Stateless people' : 'Uninhabited'}</div>
      </div>
      <Section title="Natural forces">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Event"><Sel value={kind} onChange={setKind} options={([['earthquake', 'Earthquake'], ['flood', 'Flood'], ['drought', 'Drought'], ['storm', 'Storm'], ['volcano', 'Eruption'], ['epidemic', 'Epidemic']] as const).map(([v, label]) => ({ v, label }))} /></Field>
          <Field label={`Severity · ${Math.round(sev * 100)}%`}><input type="range" min={0.05} max={1} step={0.05} value={sev} onChange={(e) => setSev(Number(e.target.value))} /></Field>
        </div>
        <Btns><button className="btn" onClick={() => act({ kind: 'disaster', province: p, type: kind, severity: sev })}>Unleash</button></Btns>
      </Section>
      <Meteorite province={p} />
      <Section title="Land & people">
        <Btns>
          <button className="btn" onClick={() => act({ kind: 'fertility', province: p, factor: 1.5 })}>Enrich soils</button>
          <button className="btn" onClick={() => act({ kind: 'fertility', province: p, factor: 0.6 })}>Exhaust soils</button>
        </Btns>
        <Btns>
          <button className="btn" disabled={view.pop[p] <= 0} onClick={() => act({ kind: 'region-population', province: p, factor: 1.5 })}>Population +50%</button>
          <button className="btn" disabled={view.pop[p] <= 0} onClick={() => act({ kind: 'region-population', province: p, factor: 0.5 })}>Population −50%</button>
          <button className="btn" onClick={() => act({ kind: 'settle', province: p })}>Settle a people</button>
        </Btns>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <Field label="Deposit"><Sel value={res} onChange={setRes} options={Object.entries(RES_INFO).map(([k, r]) => ({ v: Number(k) as Res, label: r.name }))} /></Field>
          <Field label="Size"><Sel value={amt} onChange={setAmt} options={[[60, 'Small'], [150, 'Large'], [400, 'Vast']].map(([v, label]) => ({ v: v as number, label: label as string }))} /></Field>
        </div>
        <Btns><button className="btn" onClick={() => act({ kind: 'deposit', province: p, res, amount: amt })}>Place deposit</button></Btns>
      </Section>
      <Section title="Politics">
        <Btns>
          <button className="btn" disabled={owner < 0 || civs[owner]?.capital === p} onClick={() => act({ kind: 'independence', province: p })}>Make independent</button>
          <button className="btn" disabled={owner >= 0 || view.pop[p] < 500} onClick={() => act({ kind: 'new-civ', province: p })}>Found a state here</button>
        </Btns>
        <div className="text-[11px] text-ink-3 mt-1.5">Independence takes the region and kindred neighbours; a new state needs a settled, stateless people.</div>
      </Section>
    </div>
  );
}

function WorldTab() {
  const view = useStore(client.store, (s) => s.view);
  const [dT, setDT] = useState(1);
  const [tech, setTech] = useState(0);
  const [boost, setBoost] = useState(2);
  const [years, setYears] = useState(100);
  const [shock, setShock] = useState(0.7);
  if (!view) return null;
  return (
    <div>
      <Section title="Climate">
        <div className="text-[12px] text-ink-2 mb-2">Global temperature now {view.climate.anomaly >= 0 ? '+' : '−'}{Math.abs(view.climate.anomaly).toFixed(2)} °C (overseer's share {view.climate.overseer >= 0 ? '+' : '−'}{Math.abs(view.climate.overseer).toFixed(1)} °C).</div>
        <Field label="Shift global temperature"><Sel value={dT} onChange={setDT} options={[-2, -1, -0.5, 0.5, 1, 2].map((v) => ({ v, label: `${v > 0 ? '+' : '−'}${Math.abs(v)} °C` }))} /></Field>
        <Btns><button className="btn" onClick={() => act({ kind: 'climate', delta: dT })}>Change the climate</button></Btns>
      </Section>
      <Meteorite province={-1} />
      <Section title="World shocks">
        <Field label={`Strength · ${Math.round(shock * 100)}%`}><input type="range" min={0.2} max={1} step={0.1} value={shock} onChange={(e) => setShock(Number(e.target.value))} /></Field>
        <Btns>
          <button className="btn" onClick={() => act({ kind: 'pandemic', severity: shock })}>Global pandemic</button>
          <button className="btn" onClick={() => act({ kind: 'solar-storm', severity: shock })}>Solar superstorm</button>
        </Btns>
        <div className="text-[11px] text-ink-3 mt-1.5">A pandemic breaks out in the six largest cities at once. A solar storm burns out power grids; only electrified societies suffer.</div>
        <Btns><button className="btn" disabled={!view.civs.some((c) => c.alive && c.warheads >= 1)} onClick={() => act({ kind: 'world-disarm' })}>Dismantle every nuclear weapon</button></Btns>
      </Section>
      <Section title="Land & resources">
        <Btns>
          <button className="btn" onClick={() => act({ kind: 'world-fertility', factor: 1.25 })}>Soils +25%</button>
          <button className="btn" onClick={() => act({ kind: 'world-fertility', factor: 0.75 })}>Soils −25%</button>
        </Btns>
        <Btns>
          <button className="btn" onClick={() => act({ kind: 'world-resources', factor: 2 })}>Double mineral reserves</button>
          <button className="btn" onClick={() => act({ kind: 'world-resources', factor: 0.5 })}>Halve mineral reserves</button>
        </Btns>
      </Section>
      <Section title="Knowledge">
        <Field label="Technology"><Sel value={tech} onChange={setTech} options={TECHS.map((t, i) => ({ v: i, label: `${t.alien ? 'Alien' : ERAS[t.era]} · ${t.name}` }))} /></Field>
        <Btns><button className="btn" onClick={() => act({ kind: 'tech-world', tech })}>Give to every civilisation</button></Btns>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <Field label="Research speed"><Sel value={boost} onChange={setBoost} options={[0.25, 0.5, 2, 4].map((v) => ({ v, label: `×${v}` }))} /></Field>
          <Field label="For"><Sel value={years} onChange={setYears} options={[50, 100, 250, 500].map((v) => ({ v, label: `${v} years` }))} /></Field>
        </div>
        <Btns><button className="btn" onClick={() => act({ kind: 'world-research', factor: boost, years })}>Set research speed everywhere</button></Btns>
      </Section>
    </div>
  );
}

/** Drop a meteorite on a region (or a random one, weighted towards cities). */
function Meteorite({ province }: { province: number }) {
  const [size, setSize] = useState<1 | 2 | 3>(2);
  const [alien, setAlien] = useState<'none' | 'chance' | 'certain'>('chance');
  const effect = ['', 'Destroys a city and its region.', 'Flattens a wide area, sends tsunamis along nearby coasts and darkens the sky for years: harvests fail worldwide.', 'Devastates a continent and plunges the world into an impact winter. Civilisation may not survive it.'][size];
  return (
    <Section title={province >= 0 ? 'From the sky' : 'Meteorite'}>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Size"><Sel value={size} onChange={setSize} options={[{ v: 1 as const, label: 'City-killer' }, { v: 2 as const, label: 'Great' }, { v: 3 as const, label: 'World-ender' }]} /></Field>
        <Field label="Alien artefact"><Sel value={alien} onChange={setAlien} options={[{ v: 'none' as const, label: 'None' }, { v: 'chance' as const, label: 'Perhaps (35%)' }, { v: 'certain' as const, label: 'Certain' }]} /></Field>
      </div>
      <div className="text-[11px] text-ink-3">{effect} A state holding an artefact can study alien technology; a state with planetary defence may deflect the rock.</div>
      <Btns><button className="btn" onClick={() => act({ kind: 'meteorite', province, size, alien })}>{province >= 0 ? 'Drop a meteorite here' : 'Launch at a random place'}</button></Btns>
    </Section>
  );
}

function HistoryTab() {
  const list = useStore(client.store, (s) => s.interventions);
  const civs = useStore(client.store, (s) => s.civs);
  if (!list.length) return <div className="p-4 text-ink-3 text-[12.5px]">No interventions yet. Everything so far has happened on its own.</div>;
  return (
    <div className="p-2">
      {list.slice().reverse().map((r) => (
        <button key={r.id} className="w-full text-left px-2 py-1.5 rounded-md hover:bg-panel-2"
          onClick={() => { if (r.province >= 0) client.focusProvince(r.province); else if (r.civs.length && civs[r.civs[0]]?.alive) { client.store.set({ selectedCiv: r.civs[0] }); client.focusProvince(civs[r.civs[0]].capital); } }}>
          <div className="flex items-baseline gap-2">
            <span className="tnum text-[11px] text-ink-3 w-[64px] shrink-0">{fmtYear(r.year)}</span>
            <span className="text-[12.5px]">{r.description}</span>
          </div>
          <div className="text-[10.5px] text-ink-3 pl-[72px] capitalize">{r.scope}</div>
        </button>
      ))}
    </div>
  );
}
