// 住宿流程步驟：「住宿流程」頁和首頁共用
export const BOARDING_FLOW_STEPS: { title: string; optional?: boolean; desc: string }[] = [
  { title: '預約參觀環境', optional: true, desc: '想先看看環境，可以私訊約時間來店參觀。' },
  { title: '預約住宿', desc: '私訊提供聯絡資料、鳥寶品種與住宿日期，我們確認籠位。' },
  { title: '接待鳥寶入住', desc: '依約定時間來店，我們協助鳥寶安頓。' },
  { title: '影音傳訊，住宿安心', desc: '住宿期間透過粉專傳送鳥寶的照片與影片。' },
  { title: '結帳付款', desc: '可使用現金或銀行轉帳付款。' },
  { title: '鳥寶安心返家', desc: '依約定時間接回鳥寶。' },
];
