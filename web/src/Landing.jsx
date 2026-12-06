import { useEffect, useState } from 'react';
import Aurora from './rb/Aurora.jsx';
import BlurText from './rb/BlurText.jsx';
import ShinyText from './rb/ShinyText.jsx';
import CountUp from './rb/CountUp.jsx';
import './landing.css';

const FEATURES = [
  ['Stockout forecast', 'Daily use is blended from the last week and the 30-day trend. Every medicine at every facility gets days of cover and a status you can sort by.'],
  ['Expiry watch', 'Batches are consumed earliest-expiry first, so we can say exactly how many units will still be on the shelf on the expiry date.'],
  ['Transfers', 'Facilities running short are matched with facilities holding spare or expiring stock, within road range and with enough shelf life left for the trip.'],
  ['Purchasing', 'Reorder points use use per day, supplier lead time and demand variability. Orders are suggested only where transfers cannot close the gap.'],
  ['Explanations', 'Each alert says why it was raised, who is affected and what moving stock does to cover, in plain words a pharmacist can check.']
];

export default function Landing() {
  const [S, setS] = useState(null);
  useEffect(() => { fetch('/api/state').then(r => r.json()).then(setS).catch(() => {}); }, []);
  const k = S ? S.kpis : { at_risk: 7, expiring: 2, transfers: 5, wastage: 98 };
  const px = S && S.proposals.find(p => p.med === 'X' && p.dst === 'A');
  const go = e => { e.preventDefault(); location.hash = '#/app'; };
  return (
    <div className="site">
      <section className="hero">
        <div className="hero-bg"><Aurora colorStops={['#0E6B63', '#3FD0B0', '#0B3F5C']} amplitude={1.1} blend={0.6} speed={0.7} /></div>
        <header className="pill-nav">
          <a className="logo" href="#/"><svg viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#3FD0B0" /><path d="M10 5h4v5h5v4h-5v5h-4v-5H5v-4h5z" fill="#06201C" /></svg>MedSupply</a>
          <nav><a href="#example">Example</a><a href="#features">What it does</a><a href="#ai">AI engine</a></nav>
          <a className="pill-cta" href="#/app" onClick={go}>Open dashboard</a>
        </header>
        <div className="hero-body">
          <div className="badge"><ShinyText text="Simulated network of 4 facilities and 8 essential medicines" color="#9FD9CD" shineColor="#fff" speed={3} /></div>
          <h1><BlurText text="Know which medicines will run out before they do." delay={90} animateBy="words" direction="bottom" trigger="load" /></h1>
          <p>MedSupply forecasts shortages, flags stock that will expire unused and proposes transfers between hospitals and clinics, so a pharmacist approves one move instead of chasing a phone tree.</p>
          <div className="cta-row">
            <a className="cta" href="#/app" onClick={go}>Open the dashboard</a>
            <a className="cta ghost" href="#example">See a worked example</a>
          </div>
        </div>
        <div className="live">
          {[[k.at_risk, 'stock lines under 7 days of cover'], [k.transfers, 'transfers ready to approve'], [k.expiring, 'batches expiring within 30 days'], [k.wastage, 'units that would expire unused']].map(([v, l]) => (
            <div key={l}><b><CountUp to={v} duration={1.4} trigger="load" /></b><span>{l}</span></div>
          ))}
        </div>
      </section>

      <section className="example" id="example">
        <div className="wrap two">
          <div>
            <h2>Facility A runs out of Medicine X in four days. Facility B has 100 units, and most will expire.</h2>
            <p>This is the scenario from the problem brief, loaded as the starting data. Nothing is wrong with the total supply. It sits in the wrong place.</p>
            <p className="result">
              {px ? <>Proposed move: <b>{px.qty} units</b> from {px.src_name} to {px.dst_name}, {px.km} km by road. Cover at {px.dst_name} goes from {px.cover_before} to {px.cover_after} days, and the expiring batch gets used.</>
                  : <>Proposed move: <b>15 units</b> from North District Clinic to City General Hospital, 23 km by road. Cover goes from 3.5 to 14.1 days, and the expiring batch gets used.</>}
            </p>
          </div>
          <table className="brief">
            <thead><tr><th></th><th>Facility A</th><th>Facility B</th><th>Facility C</th></tr></thead>
            <tbody>
              <tr><th>Medicine X</th><td className="bad">5</td><td>100</td><td>20</td></tr>
              <tr><th>Medicine Y</th><td>80</td><td className="bad">10</td><td className="bad">15</td></tr>
              <tr><th>Medicine Z</th><td>20</td><td>15</td><td>120</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="features" id="features">
        <div className="wrap">
          <h2>What it does</h2>
          <dl>{FEATURES.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
        </div>
      </section>

      <section className="ai" id="ai">
        <div className="wrap two">
          <div>
            <h2>Explanations that can stay on your machine</h2>
            <p>The built-in rules engine writes every explanation offline. If you want fluent wording, point MedSupply at a local model served by Unsloth, or at OpenAI or Gemini with a key. The numbers always come from the forecast, never from the model.</p>
            <p className="cap">{S ? `Active engine: ${S.ai}.` : ''}</p>
          </div>
          <pre>{`# local model through Unsloth's OpenAI-compatible API
set UNSLOTH_MODEL=unsloth/Qwen3.8-27B-GGUF
set UNSLOTH_BASE_URL=http://127.0.0.1:8888/v1

# or a hosted model
set OPENAI_API_KEY=...
set GEMINI_API_KEY=...`}</pre>
        </div>
      </section>

      <footer>
        <div className="wrap foot">
          <div><b>MedSupply</b><p>Simulated data. Every transfer and purchase needs approval from authorised staff.</p></div>
          <a className="cta" href="#/app" onClick={go}>Open the dashboard</a>
        </div>
      </footer>
    </div>
  );
}
