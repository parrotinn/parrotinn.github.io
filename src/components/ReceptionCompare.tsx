import { CompareTable, type CompareRow } from './CompareTable';

// 自助／人工接待比較表：內容全部整理自同一頁下方既有說明，沒有新增服務承諾。改規則時兩邊要一起改。
const ROWS: CompareRow[] = [
  { label: '接待方式', main: { mark: 'yes', text: '專人接待' }, other: { text: '依音響系統引導', note: '自行將外出籠放在檯面上，或領取外出籠' } },
  {
    label: '住宿方式',
    main: { mark: 'yes', text: '直接入住', note: '正式住宿環境' },
    other: { text: '先在外出籠等候', note: '籠子上鎖，工作人員數分鐘至數小時內抵達' },
  },
  { label: '提供水與飼料', main: { mark: 'yes', text: '提供' }, other: { mark: 'no', text: '等待期間不提供' } },
  { label: '收費方式', main: { text: '2 小時內收半日', note: '2–4 小時內收一日住宿費用' }, other: { mark: 'yes', text: '免費' } },
];

export function ReceptionCompare() {
  return (
    <CompareTable
      title="兩種接待方式比較"
      caption="人工接待與自助接待的接待方式、鳥寶安置、水與飼料及費用比較"
      badge="照顧最完整"
      mainName="人工接待"
      otherName="自助接待"
      rows={ROWS}
      footnote="下方有詳細說明介紹，讓您接送更安心！"
    />
  );
}
