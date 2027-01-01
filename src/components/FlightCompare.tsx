import { CompareTable, type CompareRow } from './CompareTable';

// 收費／免費放風比較表。價格要跟 initialData 的「7. 收費放風」、quoteData 的 paid-flight 一致
const ROWS: CompareRow[] = [
  { label: '安排方式', main: { mark: 'yes', text: '優先安排專屬時段', note: '依鳥寶當天狀況評估' }, other: { text: '有空才安排', note: '工作人員空閒時才會放風' } },
  { label: '放風時間', main: { mark: 'yes', text: '15 分鐘' }, other: { mark: 'no', text: '不固定' } },
  {
    label: '水霧洗澡',
    main: { mark: 'yes', text: '鳥寶喜歡才洗', note: '秋冬太冷不洗' },
    other: { mark: 'no', text: '不包含' },
  },
  { label: '放風影片', main: { mark: 'yes', text: '縮時影片', note: '15 分鐘濃縮成 1 分鐘內' }, other: { text: '不一定有' } },
  { label: '收費方式', main: { text: '150 元', note: '一隻一次' }, other: { mark: 'yes', text: '免費' } },
];

export function FlightCompare() {
  return (
    <CompareTable
      mainLast
      title="兩種放風方式比較"
      caption="收費放風與免費放風的安排方式、時間、水霧洗澡、影片及費用比較"
      badge="服務最優質"
      mainName="收費放風"
      otherName="免費放風"
      rows={ROWS}
      footnote="鳥寶當天不適合放風，就不會算次數，也不收費。"
    />
  );
}
