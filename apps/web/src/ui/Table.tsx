import type { ReactNode } from 'react';
import styles from './Table.module.css';

export type Column<T> = {
  key: string;
  header: string;
  /** Column width hint, e.g. "22%" */
  width?: string;
  cell: (row: T) => ReactNode;
};

type Props<T> = {
  /** Visually hidden caption describing the table (required for screen readers) */
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: ReactNode;
};

/**
 * Table (PRD §4.3): hidden caption, th scope="col", first cell th scope="row",
 * blue header row. Scrolls inside its box on tablets; stacks as cards below 768px.
 */
export function Table<T>({ caption, columns, rows, rowKey, empty }: Props<T>) {
  if (!rows.length && empty) return <div className={styles.empty}>{empty}</div>;
  const [first, ...rest] = columns;
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" style={c.width ? { width: c.width } : undefined}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)}>
              <th scope="row" data-label={first.header}>
                {first.cell(r)}
              </th>
              {rest.map((c) => (
                <td key={c.key} data-label={c.header}>
                  {c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
