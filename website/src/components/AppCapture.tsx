import { useRef } from 'react';
import { Maximize2, X } from 'lucide-react';

export function AppCapture({
  screen,
  label,
  phone = false,
}: {
  screen: string;
  label: string;
  phone?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const src = './screens/' + screen + '.png';
  return (
    <>
      <button
        type="button"
        className={'capture ' + (phone ? 'mobile-capture' : 'desktop')}
        aria-label={'Enlarge ' + label}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <img
          key={screen}
          src={src}
          alt={label}
          width={phone ? 800 : 1823}
          height={phone ? 1720 : 1107}
        />
        <Maximize2 aria-hidden size={18} />
      </button>
      <dialog
        ref={dialog}
        aria-label={label}
        className="lightbox"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <form method="dialog">
          <span>{label}</span>
          <button aria-label="Close preview">
            <X size={20} />
          </button>
        </form>
        <div>
          <img src={src} alt={label} />
        </div>
      </dialog>
    </>
  );
}
