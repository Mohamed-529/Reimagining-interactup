import type { ReactNode } from 'react';
import { useData, useWrite } from '../network/data';
import { Submit, Loading, ErrorBox } from '../network/UI';
import type { Result } from './types';
interface LoadProps<T> {
  path: string;
  children: (data: T, reload: () => void) => ReactNode;
}
export function Load<T>({ path, children }: Readonly<LoadProps<T>>) {
  const { data, error, retry } = useData<T>('/life/' + path);
  if (error) return <ErrorBox message={error} retry={retry} />;
  return data ? <>{children(data, retry)}</> : <Loading />;
}
export type Refresh = () => void;
interface Props {
  path: string;
  label: string;
  body?: (form: FormData) => object;
  done?: (result: Result) => void;
  children?: ReactNode;
}
export function Write({ path, label, body, done, children }: Readonly<Props>) {
  const { busy, error, result, send } = useWrite<Result>();
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        void send('/life/' + path, body ? body(form) : Object.fromEntries(form)).then((r) => {
          if (r) done?.(r);
        });
      }}
    >
      {children}
      <Submit busy={busy} error={error} label={label} />
      {result && <small role="status">Saved</small>}
    </form>
  );
}
export function Field({
  name,
  label,
  type = 'text',
  min = 2,
  initial,
  options,
}: Readonly<{
  name: string;
  label: string;
  type?: string;
  min?: number;
  initial?: string | undefined;
  options?: readonly string[];
}>) {
  return (
    <label>
      {label}
      {options && (
        <select name={name} defaultValue={initial}>
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      )}
      {!options && type === 'note' && (
        <textarea defaultValue={initial} name={name} required minLength={10} maxLength={1200} />
      )}
      {!options && type !== 'note' && (
        <input
          defaultValue={initial}
          type={type}
          name={name}
          minLength={min}
          required
          maxLength={name === 'eligibility' ? 360 : 120}
        />
      )}
    </label>
  );
}
export function Verification() {
  return (
    <>
      <Field name="verification" label="Private verification record ID" min={6} />
      <label className="consent">
        <input type="checkbox" required />I independently verified identity, authority and ownership of this
        record.
      </label>
    </>
  );
}
