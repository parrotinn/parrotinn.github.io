import { Check, X } from 'lucide-react';

/** 兩種方案的比較表：主打欄有燒橘標籤、木色外框，預設在中間，mainLast 時放最右欄。樣式在 effects.css 的 .fx-compare */
export type CompareCell = { mark?: 'yes' | 'no'; text: string; note?: string };
export type CompareRow = { label: string; main: CompareCell; other: CompareCell };

function CellBody({ mark, text, note }: CompareCell) {
  return (
    <>
      <span className="fx-compare-main">
        {mark && (
          <i className={`fx-compare-${mark}`} aria-hidden="true">
            {mark === 'yes' ? <Check size={15} strokeWidth={3} /> : <X size={18} strokeWidth={1.75} />}
          </i>
        )}
        <span>{text}</span>
      </span>
      {note && <small>{note}</small>}
    </>
  );
}

export function CompareTable({
  title,
  caption,
  badge,
  mainName,
  otherName,
  rows,
  footnote,
  mainLast = false,
}: {
  title: string;
  caption: string;
  badge: string;
  mainName: string;
  otherName: string;
  rows: CompareRow[];
  footnote: string;
  mainLast?: boolean;
}) {
  const order = <T,>(main: T, other: T) => (mainLast ? [other, main] : [main, other]);
  return (
    <section>
      <h2 className="sr-only">{title}</h2>
      <table className="fx-compare mt-4 text-sm leading-6">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{title}</th>
            {order(
              <th key="main" scope="col" className="is-main">
                <span className="fx-compare-badge">{badge}</span>
                {mainName}
              </th>,
              <th key="other" scope="col">{otherName}</th>,
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              {order(
                <td key="main" className="is-main"><CellBody {...r.main} /></td>,
                <td key="other"><CellBody {...r.other} /></td>,
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-5 text-balance text-center text-xs leading-6 text-ink-muted">{footnote}</p>
    </section>
  );
}
