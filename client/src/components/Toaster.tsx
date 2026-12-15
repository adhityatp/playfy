import { useToasts } from "../store/toast";

export function Toaster(): React.ReactElement {
  const items = useToasts((state) => state.items);
  const dismiss = useToasts((state) => state.dismiss);

  return (
    <div className="toaster" aria-live="polite">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`toast toast-${item.kind}`}
          onClick={() => dismiss(item.id)}
          title="Tutup"
        >
          {item.message}
        </button>
      ))}
    </div>
  );
}
