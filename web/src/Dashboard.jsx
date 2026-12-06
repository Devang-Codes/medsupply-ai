import { useEffect, useState } from 'react';
import { start } from './legacy.js';
import CountUp from './rb/CountUp.jsx';
import './dashboard.css';

function Kpis({ k }) {
  const items = [
    [k.medicines, `Medicines across 4 facilities`, ''],
    [k.at_risk, 'Stock lines under 7 days of cover', k.at_risk ? 'red' : ''],
    [k.expiring, 'Batches expiring within 30 days', ''],
    [k.transfers, 'Transfers waiting for approval', '']
  ];
  return (
    <div className="kpis">
      {items.map(([v, label, cls]) => (
        <div className={`kpi ${cls}`} key={label}>
          <b><CountUp key={v} to={v} from={0} duration={0.9} trigger="load" /></b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const [snap, setSnap] = useState(null);
  useEffect(() => start(setSnap), []);
  const S = snap && snap.S;
  return (
    <div className="app">
      <header className="top">
        <a className="brand" href="#/" style={{ color: 'inherit', textDecoration: 'none' }}>
          <svg viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#0E6B63" /><path d="M10 5h4v5h5v4h-5v5h-4v-5H5v-4h5z" fill="#fff" /></svg>MedSupply
        </a>
        <div className="today" id="today"></div>
        <div className="tools">
          <button className="btn ghost" data-a="surge" id="surgeBtn">Demand surge</button>
          <button className="btn ghost" data-a="advance">Advance one day</button>
          <button className="link" data-a="reset">Reset data</button>
        </div>
      </header>
      <nav className="tabs" id="tabs"></nav>
      <main>
        {S && snap.tab === 'overview' && (
          <>
            <h1>{S.headline}</h1>
            <p className="sub">{S.detail}</p>
            <Kpis k={S.kpis} />
          </>
        )}
        <div id="view"></div>
      </main>
      <aside id="drawer" aria-live="polite"></aside>
      <div id="toast" role="status"></div>
    </div>
  );
}
