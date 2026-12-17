import { useEffect, useId, useMemo, useRef, useState } from 'react';
import styles from './Combobox.module.css';

export type Option = { value: string; label: string; hint?: string };

type Props = {
  label: string;
  options: Option[];
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder?: string;
  disabled?: boolean;
  hint?: string;
  required?: boolean;
  id?: string;
};

/**
 * Searchable select following the ARIA 1.2 combobox pattern (list autocomplete):
 * type to filter, ↑/↓ to move, Enter to choose, Esc to close. Replaces the old flat list of ~180 cities.
 */
export function Combobox({ label, options, value, onChange, placeholder, disabled, hint, required, id }: Props) {
  const auto = useId();
  const inputId = id ?? `${auto}-input`;
  const listId = `${auto}-list`;
  const hintId = hint ? `${auto}-hint` : undefined;
  const selected = options.find((o) => o.value === value) ?? null;
  const [query, setQuery] = useState(selected?.label ?? '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => setQuery(selected?.label ?? ''), [selected?.label]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || (selected && q === selected.label.toLowerCase())) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q) || o.hint?.toLowerCase().includes(q));
  }, [options, query, selected]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) {
        setOpen(false);
        setQuery(selected?.label ?? '');
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [selected?.label]);

  const choose = (o: Option) => {
    onChange(o.value);
    setQuery(o.label);
    setOpen(false);
  };

  return (
    <div className={styles.field} ref={wrap}>
      <label htmlFor={inputId} className={styles.label}>
        {label}
        {required && (
          <span aria-hidden="true" className={styles.req}>
            {' '}*
          </span>
        )}
      </label>
      {hint && (
        <div id={hintId} className={styles.hint}>
          {hint}
        </div>
      )}
      <div className={styles.control}>
        <input
          id={inputId}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && filtered[active] ? `${listId}-${active}` : undefined}
          aria-describedby={hintId}
          aria-required={required || undefined}
          className={styles.input}
          value={query}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete="off"
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
            if (!e.target.value) onChange(null);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(a + 1, filtered.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === 'Enter' && open && filtered[active]) {
              e.preventDefault();
              choose(filtered[active]);
            } else if (e.key === 'Escape') {
              setOpen(false);
              setQuery(selected?.label ?? '');
            }
          }}
        />
        <span aria-hidden="true" className={styles.chevron}>
          ▾
        </span>
      </div>
      <ul id={listId} role="listbox" aria-label={label} className={styles.list} hidden={!open || disabled}>
        {filtered.length === 0 && <li className={styles.empty}>No matches</li>}
        {filtered.map((o, i) => (
          <li
            key={o.value}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={o.value === value}
            className={`${styles.option} ${i === active ? styles.active : ''}`}
            onMouseDown={(e) => {
              e.preventDefault();
              choose(o);
            }}
            onMouseEnter={() => setActive(i)}
          >
            {o.label}
            {o.hint && <span className={styles.optHint}> · {o.hint}</span>}
          </li>
        ))}
      </ul>
      <span className="sr-only" role="status" aria-live="polite">
        {open ? `${filtered.length} result${filtered.length === 1 ? '' : 's'} available` : ''}
      </span>
    </div>
  );
}
