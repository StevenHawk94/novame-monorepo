'use client';

import { useEffect, useState } from 'react';

type Day = {at:string; newUsers:number; pairs:number; subscriptions:number; coinOrders:number};
type Report = Omit<Day,'at'> & {
  from:string; until:string; since:string; firstOpen:string|null;
  pairedUsers:number; pairedNew:number; coinBuyers:number; coins:number;
  trials:number; converted:number; repeat7:number; repeat30:number;
  retention:Record<string, {eligible:number; retained:number} | undefined>;
  series:Day[];
};
const format = (n:number) => n.toLocaleString('en-US');
const date = (s:string) => new Date(s).toISOString().slice(0,16).replace('T',' ');
const rate = (n:number,total:number) => total ? (100*n/total).toFixed(1)+'%' : '—';
const columns = [
  ['newUsers','New users','bg-indigo-100'], ['pairs','Pairs','bg-rose-100'],
  ['subscriptions','Subscriptions','bg-teal-100'], ['coinOrders','Coin orders','bg-amber-100'],
] as const;

function Metric({label,value,note}:{label:string; value:number|string; note:string}) {
  return <div className="rounded-xl border border-slate-200 bg-white p-4">
    <dt className="text-sm font-medium text-slate-600">{label}</dt>
    <dd className="my-1 text-2xl font-semibold tracking-tight text-slate-950">{typeof value==='number'?format(value):value}</dd>
    <dd className="text-xs leading-5 text-slate-600">{note}</dd>
  </div>;
}
function Trends({series}:{series:Day[]}) {
  const peaks = columns.map(([key]) => Math.max(1,...series.map(row=>row[key])));
  return <section className="rounded-xl border bg-white p-4">
    <h3 className="text-lg font-semibold">Daily activity</h3>
    <p className="mb-3 text-sm text-slate-600">Rolling 24-hour periods, newest first. Bars compare days within each column.</p>
    <div className="max-h-96 overflow-auto">
      <table className="w-full min-w-[600px] text-right text-sm">
        <thead className="sticky top-0 z-10 bg-slate-50"><tr><th className="p-2 text-left">Start (UTC)</th>
          {columns.map(([key,label])=><th key={key} className="p-2">{label}</th>)}</tr></thead>
        <tbody>{[...series].reverse().map(row=><tr key={row.at} className="border-t">
          <th scope="row" className="p-2 text-left font-normal">{date(row.at)}</th>
          {columns.map(([key,,color],i)=><td key={key} className="p-1">
            <div className="relative px-2 py-1">
              <div aria-hidden className={'absolute inset-y-0 right-0 rounded '+color} style={{width:100*row[key]/peaks[i]+'%'}}/>
              <span className="relative">{format(row[key])}</span>
            </div></td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
function Results({r}:{r:Report}) {
  const partial = Date.parse(r.from)<Date.parse(r.since);
  return <>
    <p className="text-sm text-slate-600">{date(r.from)} – {date(r.until)} UTC · Rolling 24-hour days</p>
    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Metric label="New users" value={r.newUsers} note="New profiles, including guests"/>
      <Metric label="Successful pairs" value={r.pairs} note="One per mutual pairing, including re-pairs"/>
      <Metric label="Users paired" value={r.pairedUsers} note="Distinct participants, new and existing"/>
      <Metric label="New user pairing rate" value={rate(r.pairedNew,r.newUsers)} note={format(r.pairedNew)+' of '+format(r.newUsers)+' new users paired in this period'}/>
      <Metric label="New subscribers" value={r.subscriptions} note="First verified production subscription per owner, including trials"/>
      <Metric label="Coin purchases" value={r.coinOrders} note={format(r.coinBuyers)+' buyers · orders with remaining credit'}/>
      <Metric label="Coins purchased" value={r.coins} note="After refunds · excludes rewards"/>
      <Metric label="Trial to paid" value={rate(r.converted,r.trials)} note={r.trials?format(r.converted)+' of '+format(r.trials)+' users with trials ending in this period converted to date':'No observed trials ended in this period'}/>
    </dl>
    <p className="text-sm leading-6 text-slate-600">
      Reports exclude identified test accounts. Both partners must qualify for a pair to count. Subscriptions exclude shared access. Trial conversion requires an observed trial followed by a verified paid period.
      {partial && ' Tracking began '+date(r.since)+' UTC. Earlier dissolved pairs and unobserved trials are unavailable.'}
    </p>
    <section className="space-y-3">
      <h3 className="text-lg font-semibold">Retention and frequency</h3>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[7,30].map(d=>{
          const c=r.retention[d];
          return <Metric key={d} label={'Day '+d+' retention'} value={c?rate(c.retained,c.eligible):'—'}
            note={c?format(c.retained)+' of '+format(c.eligible)+' eligible users returned':'No fully observed cohort yet'}/>;
        })}
        {([7,30] as const).map(d=><Metric key={'repeat'+d} label={'3+ opens · last '+d+' days'}
          value={r.firstOpen?r[d===7?'repeat7':'repeat30']:'—'}
          note={!r.firstOpen?'Awaiting first open':(Date.parse(r.until)-Date.parse(r.firstOpen)<d*86400000?'Partial coverage · ':'')+'Unique users, fixed window'}/>)}
      </dl>
      <p className="text-sm leading-6 text-slate-600">
        Day 7 and 30 count users active on their first day who returned on that exact day after registration.
        Only full 24-hour return windows ending in the selected period qualify.
        Frequency counts cold starts and returns from background across all users, independent of the filter.
        {' '}{r.firstOpen?'Open reporting started '+date(r.firstOpen)+' UTC.':'Waiting for clients that report opens.'} Older builds are excluded. A dash means no sample.
      </p>
    </section>
    <Trends series={r.series}/>
  </>;
}
export default function GrowthTab() {
  const [days,setDays]=useState(7);
  const [reload,setReload]=useState(0);
  const [report,setReport]=useState<Report|null>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    const signal=controller.signal;
    setError(false);
    setReport(null);
    void (async()=>{
      try {
        const result=await fetch('/api/admin/growth?days='+days,{cache:'no-store',signal});
        if (!result.ok) throw Error();
        const data=await result.json();
        if (!signal.aborted) setReport(data);
      } catch { if (!signal.aborted) setError(true); }
    })();
    return ()=>controller.abort();
  },[days,reload]);
  return <div className="space-y-4 text-slate-900 tabular-nums">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">Growth</h2>
      <div role="group" aria-label="Reporting period" className="flex flex-wrap gap-1">
        {[1,3,7,15,30].map(d=><button key={d} aria-pressed={days===d} onClick={()=>setDays(d)}
          className={'rounded-lg border px-3 py-2 text-sm '+(d===days?'border-indigo-700 bg-indigo-700 text-white':'bg-white hover:bg-slate-50')}>
          {d} {d===1?'day':'days'}</button>)}
        <button className="rounded-lg border bg-white px-3 py-2 text-sm hover:bg-slate-50" onClick={()=>setReload(x=>x+1)}>Refresh</button>
      </div>
    </div>
    {error?<p role="alert">Unable to load growth metrics. Use Refresh to retry.</p>:
      report?<Results r={report}/>:<p role="status">Loading metrics…</p>}
  </div>;
}
