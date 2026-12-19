import { useState, useEffect, useCallback, useRef } from 'react';
import Header from './components/Header.jsx';
import CommandDock from './components/CommandDock.jsx';
import VaultView from './components/VaultView.jsx';
import InspectorDrawer from './components/InspectorDrawer.jsx';
import Toast from './components/Toast.jsx';
import { useSnipLinks } from './hooks/useSnipLinks.js';
import { useTheme } from './hooks/useTheme.js';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [activeView, setActiveView] = useState('shorten');
  const [toasts, setToasts] = useState([]);
  const [cutSpeed] = useState(1);
  const [soundEnabled] = useState(true);
  const [isCutting, setIsCutting] = useState(false);
  const [isCutSuccess, setIsCutSuccess] = useState(false);
  const successTimerRef = useRef(null);

  const {
    links,
    stats,
    query,
    setQuery,
    loading,
    error,
    selectedLink,
    lastTicket,
    openInspector,
    closeInspector,
    createLink,
    updateLink,
    deleteLink,
    checkAlias,
    refreshStats,
    refreshLinks,
    refreshDetails,
  } = useSnipLinks();

  const notify = useCallback((message, tone = 'emerald') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2200);
  }, []);

  const handleSwitchView = useCallback(
    (view) => {
      setActiveView(view);
      if (view === 'vault') {
        refreshStats();
        refreshLinks();
      }
    },
    [refreshStats, refreshLinks]
  );

  const handleCutSuccess = useCallback(() => {
    setIsCutSuccess(true);
    if (successTimerRef.current) clearTimeout(successTimerRef.current);
    successTimerRef.current = setTimeout(() => {
      setIsCutSuccess(false);
    }, 900);
  }, []);

  useEffect(() => {
    return () => {
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
    };
  }, []);

  const handleRedirectLaunched = useCallback(
    (id) => {
      setTimeout(() => {
        refreshStats();
        refreshLinks();
        refreshDetails(id);
      }, 900);
    },
    [refreshStats, refreshLinks, refreshDetails]
  );

  useEffect(() => {
    const hasOpenDrawer = Boolean(selectedLink);
    const prev = document.body.style.overflow;
    if (hasOpenDrawer) {
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.body.style.overflow = prev;
    };
  }, [selectedLink]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
          document.activeElement.blur();
        }
        closeInspector();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [closeInspector]);

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        activeView={activeView}
        onSwitchView={handleSwitchView}
        vaultCount={stats.totalLinks || 0}
        theme={theme}
        onToggleTheme={toggleTheme}
        isCutting={isCutting}
        isCutSuccess={isCutSuccess}
      />

      {activeView === 'shorten' ? (
        <CommandDock
          onCreateLink={createLink}
          onCheckAlias={checkAlias}
          onNotify={notify}
          onRedirectLaunched={handleRedirectLaunched}
          onCuttingStateChange={setIsCutting}
          onCutSuccess={handleCutSuccess}
          cutSpeed={cutSpeed}
          soundEnabled={soundEnabled}
          lastTicket={lastTicket}
        />
      ) : (
        <VaultView
          links={links}
          stats={stats}
          query={query}
          onQueryChange={setQuery}
          loading={loading}
          error={error}
          onInspect={openInspector}
          onDelete={deleteLink}
          onNotify={notify}
          onRedirectLaunched={handleRedirectLaunched}
          soundEnabled={soundEnabled}
        />
      )}

      <InspectorDrawer
        link={selectedLink}
        isOpen={Boolean(selectedLink)}
        onClose={closeInspector}
        onUpdate={updateLink}
        onDelete={deleteLink}
        onNotify={notify}
        onRedirectLaunched={handleRedirectLaunched}
      />

      <Toast toasts={toasts} />
    </div>
  );
}
