import { useEffect, useRef, useState, type ReactNode } from 'react';

export const errorText = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

export const num = (n: number, d = 0): string =>
  n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

export const id = (): string => crypto.randomUUID();

export function Dialog(props: { title: string; onClose?: () => void; children: ReactNode; actions: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={props.title}
      onCancel={(e) => {
        e.preventDefault();
        props.onClose?.();
      }}
    >
      <h2>{props.title}</h2>
      <div className="dialog-body">{props.children}</div>
      <div className="dialog-actions">{props.actions}</div>
    </dialog>
  );
}

export function Field(props: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{props.label}</span>
      {props.children}
      {props.hint && <small>{props.hint}</small>}
    </label>
  );
}

/** A text box that saves when you leave it or press Enter, and puts the old value back on Escape. */
export function EditText(props: {
  value: string;
  onSave: (v: string) => void;
  label: string;
  placeholder?: string;
  className?: string;
  /** Return false to refuse the value. */
  check?: (v: string) => boolean;
}) {
  const [text, setText] = useState(props.value);
  const [bad, setBad] = useState(false);
  const cancel = useRef(false);
  useEffect(() => setText(props.value), [props.value]);
  return (
    <input
      className={`${props.className ?? ''} ${bad ? 'bad' : ''}`}
      value={text}
      aria-label={props.label}
      aria-invalid={bad}
      placeholder={props.placeholder}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          cancel.current = true;
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        if (cancel.current || text === props.value) {
          cancel.current = false;
          setBad(false);
          setText(props.value);
          return;
        }
        if (props.check && !props.check(text)) return setBad(true);
        setBad(false);
        props.onSave(text);
      }}
    />
  );
}

export function Empty(props: { title: string; children: ReactNode }) {
  return (
    <div className="empty">
      <h2>{props.title}</h2>
      {props.children}
    </div>
  );
}
