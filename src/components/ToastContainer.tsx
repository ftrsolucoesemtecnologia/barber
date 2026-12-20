import { ToastMessage } from '../types/barber';

interface ToastContainerProps {
  toasts: ToastMessage[];
}

export function ToastContainer({ toasts }: ToastContainerProps) {
  return (
    <div
      id="toast-container"
      className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2 pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const colors =
          toast.type === 'error' ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white';
        const icon = toast.type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check';
        return (
          <div
            key={toast.id}
            className={`${colors} pointer-events-auto px-4 py-3 rounded-xl shadow-xl text-xs sm:text-sm font-semibold flex items-center gap-2 fade-in`}
          >
            <i className={`fa-solid ${icon}`} />
            <span>{toast.message}</span>
          </div>
        );
      })}
    </div>
  );
}
