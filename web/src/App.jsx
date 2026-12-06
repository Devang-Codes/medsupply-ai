import { useEffect, useState } from 'react';
import Landing from './Landing.jsx';
import Dashboard from './Dashboard.jsx';

export default function App() {
  const [route, setRoute] = useState(location.hash.startsWith('#/app') ? 'app' : 'home');
  useEffect(() => {
    const on = () => { setRoute(location.hash.startsWith('#/app') ? 'app' : 'home'); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route === 'app' ? <Dashboard /> : <Landing />;
}
