import { Check, X } from 'lucide-react';

// 自助／人工接待比較表：內容全部整理自同一頁下方既有說明，沒有新增服務承諾。改規則時兩邊要一起改。
type Cell = { mark?: 'yes' | 'no'; text: string; note?: string };
const ROWS: { label: string; staff: Cell; self: Cell }[] = [
  { label: '接待方式', staff: { mark: 'yes', text: '專人接待' }, self: { text: '依音響系統引導', note: '自行將外出籠放在檯面上，或領取外出籠' } },
  {
    label: '住宿方式',
    staff: { mark: 'yes', text: '直接入住', note: '正式住宿環境' },
    self: { text: '先在外出籠等候', note: '籠子上鎖，工作人員數分鐘至數小時內抵達' },
  },
  { label: '提供水與飼料', staff: { mark: 'yes', text: '提供' }, self: { mark: 'no', text: '等待期間不提供' } },
  { label: '收費方式', staff: { text: '2 小時內收半日', note: '2–4 小時內收一日住宿費用' }, self: { mark: 'yes', text: '免費' } },
];

function CellBody({ mark, text, note }: Cell) {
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

export function ReceptionCompare() {
  return (
    <section>
      <h2 className="text-xl font-bold text-ink">兩種接待方式比較</h2>
      <table className="fx-compare mt-8 text-sm leading-6">
        <caption className="sr-only">人工接待與自助接待的接待方式、鳥寶安置、水與飼料及費用比較</caption>
        <thead>
          <tr>
            <th scope="col">非營業時間接送鳥寶</th>
            <th scope="col">
              <span className="fx-compare-badge">照顧最完整</span>
              人工接待
            </th>
            <th scope="col">自助接待</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td><CellBody {...r.staff} /></td>
              <td><CellBody {...r.self} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-5 text-balance text-center text-xs leading-6 text-ink-muted">
        下方有詳細說明介紹，讓您接送更安心！
      </p>
    </section>
  );
}
