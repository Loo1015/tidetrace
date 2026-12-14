import { useUiStore } from '../stores/ui-store';

export function ToastHost() {
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);

  return (
    <div id="notice" className="notice-stack" role="status" aria-live="polite">
      {toasts.map((toast) => {
        const classes = [
          'notice-pill',
          'show',
          toast.tone === 'error' ? 'error' : '',
          toast.tone === 'warn' ? 'warn' : '',
          toast.action ? 'has-action' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <div key={toast.id} className={classes}>
            <span className="notice-text">{toast.message}</span>
            {toast.action ? (
              <button
                type="button"
                className="tt-btn toast-act"
                onClick={() => {
                  void toast.action?.onAction();
                  dismissToast(toast.id);
                }}
              >
                {toast.action.label}
              </button>
            ) : null}
            <button
              type="button"
              className="notice-close"
              aria-label="关闭提示"
              onClick={() => dismissToast(toast.id)}
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
