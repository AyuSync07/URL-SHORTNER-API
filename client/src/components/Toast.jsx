export default function Toast({ toasts }) {
  if (!toasts.length) return null;

  return (
    <div
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const dotColor =
          toast.tone === 'crimson'
            ? 'var(--crimson)'
            : toast.tone === 'amber'
            ? 'var(--amber)'
            : 'var(--emerald)';
        return (
          <div
            key={toast.id}
            className="toast-item pointer-events-auto px-3.5 py-2 rounded-md bg-surface border border-hs font-mono text-xs text-ink shadow-sm flex items-center gap-2"
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: dotColor }}
            />
            <span>{toast.message}</span>
          </div>
        );
      })}
    </div>
  );
}
