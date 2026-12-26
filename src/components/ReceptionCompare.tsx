// 自助／人工接待比較表：內容全部整理自同一頁下方既有說明，沒有新增服務承諾。改規則時兩邊要一起改。
const ROWS: [string, string, string][] = [
  ['費用', '免費', '2 小時內收半日、2–4 小時內收一日住宿費用'],
  ['誰來接待', '依音響系統引導，自行放置或領取外出籠', '專人接待'],
  ['鳥寶安置', '外出籠上鎖暫放，工作人員數分鐘至數小時內抵達', '直接入住正式住宿環境'],
  ['水與飼料', '等待期間不提供', '提供'],
  ['注意事項', '我們會在一天前與您確認攜帶物品及付款資訊', '超過 4 小時恕不提供接待'],
];

export function ReceptionCompare() {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
      <h2 className="text-xl font-bold text-ink">兩種接待方式比較</h2>
      <table className="fx-compare mt-4 text-left text-sm leading-6">
        <caption className="sr-only">自助接待與人工接待的費用、接待方式與限制比較</caption>
        <thead>
          <tr>
            <td />
            <th scope="col">自助接待</th>
            <th scope="col">人工接待</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([k, a, b]) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td>{a}</td>
              <td>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
