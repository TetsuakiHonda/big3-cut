import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { getSettings } from './db/schema';
import { ToastProvider, useRoute } from './ui/common';
import { IChart, IHome, IMeal, ITraining } from './ui/icons';
import Home from './features/Home';
import TrainingTab from './features/TrainingTab';
import Start from './features/Start';
import Workout from './features/Workout';
import Meals from './features/Meals';
import Analysis from './features/Analysis';
import SettingsPage from './features/Settings';

const TABS = [
  { id: 'home', label: 'ホーム', Icon: IHome },
  { id: 'training', label: 'トレーニング', Icon: ITraining },
  { id: 'meals', label: '食事', Icon: IMeal },
  { id: 'analysis', label: '分析', Icon: IChart },
] as const;

export default function App() {
  const [route, go] = useRoute();
  const settings = useLiveQuery(getSettings, []);
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW();

  useEffect(() => {
    // ask the browser not to evict our IndexedDB (home-screen PWAs on iOS)
    navigator.storage?.persist?.().catch(() => {});
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('dim', !!settings?.dim);
  }, [settings?.dim]);

  const [page, arg] = route;
  const showTabs = TABS.some((t) => t.id === page);

  let content;
  switch (page) {
    case 'training': content = <TrainingTab />; break;
    case 'start': content = <Start />; break;
    case 'workout': content = <Workout sessionId={Number(arg)} />; break;
    case 'meals': content = <Meals slotArg={arg} />; break;
    case 'analysis': content = <Analysis />; break;
    case 'settings': content = <SettingsPage />; break;
    default: content = <Home />;
  }

  return (
    <ToastProvider>
      <div className="app">
        {needRefresh && (
          <div style={{ padding: 'calc(var(--safe-t) + 8px) 16px 0' }}>
            <div className="banner row-between" style={{ boxShadow: 'inset 3px 0 0 var(--accent)' }}>
              <span>新しいバージョンがあります</span>
              <button className="btn-small inv" onClick={() => updateServiceWorker(true)}>更新</button>
            </div>
          </div>
        )}
        {content}
        {showTabs && (
          <nav className="tabbar">
            {TABS.map(({ id, label, Icon }) => (
              <button key={id} className={`tab ${page === id || (id === 'home' && !TABS.some((t) => t.id === page)) ? 'on' : ''}`} onClick={() => go(id)}>
                <Icon />{label}
              </button>
            ))}
          </nav>
        )}
      </div>
    </ToastProvider>
  );
}
