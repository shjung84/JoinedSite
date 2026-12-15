import { useCallback, useEffect, useState } from 'react';
import { api } from './lib.js';
import Sidebar from './components/Sidebar.jsx';
import Dashboard from './components/Dashboard.jsx';
import SiteList from './components/SiteList.jsx';
import AddAccountModal from './components/AddAccountModal.jsx';
import AccountModal from './components/AccountModal.jsx';
import ManualModal from './components/ManualModal.jsx';

export default function App() {
  const [snap, setSnap] = useState({ accounts: [], rows: [] });
  const [view, setView] = useState({ mode: 'dash', filter: 'all' });
  const [progress, setProgress] = useState({});
  const [modal, setModal] = useState(null);

  useEffect(() => {
    api.snapshot().then(setSnap);
    api.onChanged(setSnap);
    api.onProgress(({ id, msg }) => setProgress(p => ({ ...p, [id]: msg })));
  }, []);

  useEffect(() => {
    const onKey = e => e.key === 'Escape' && setModal(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const go = useCallback((mode, filter) => setView(v => ({ mode, filter: filter ?? v.filter })), []);

  // 유지 표시 즉시 반영 후 저장
  const setMark = useCallback((id, patch) => {
    setSnap(s => ({ ...s, rows: s.rows.map(r => (r.id === id ? { ...r, mark: { ...r.mark, ...patch } } : r)) }));
    api.setMark({ id, ...patch });
  }, []);

  const openAccount = useCallback(id => setModal({ type: 'account', id }), []);
  const close = () => setModal(null);
  const account = modal?.type === 'account' && snap.accounts.find(a => a.id === modal.id);

  return (
    <>
      <Sidebar
        snap={snap}
        view={view}
        progress={progress}
        go={go}
        onAddAccount={() => setModal({ type: 'add' })}
        onAccountMenu={openAccount}
      />
      <main id="main">
        <div className="drag top" data-tauri-drag-region />
        {view.mode === 'dash' ? (
          <Dashboard snap={snap} progress={progress} go={go} />
        ) : (
          <SiteList
            snap={snap}
            filter={view.filter}
            setMark={setMark}
            onManual={() => setModal({ type: 'manual' })}
            onAccountMenu={openAccount}
          />
        )}
      </main>
      {modal && (
        <div className="modal" onMouseDown={e => e.target === e.currentTarget && close()}>
          <div className="card">
            {modal.type === 'add' && <AddAccountModal onClose={close} />}
            {modal.type === 'manual' && <ManualModal onClose={close} />}
            {account && <AccountModal account={account} onClose={close} />}
          </div>
        </div>
      )}
    </>
  );
}
