// 過年退訂手續費時間軸（取代原本的圖片版，文字清晰、手機也好讀）
const STEPS = [
  { dates: '01/13 以前', days: '住宿日前 22 天以上', fee: 0, tone: 'bg-[#6FA35B]', soft: 'bg-[#EEF5E9]', text: 'text-[#3F6B30]' },
  { dates: '01/14 – 01/20', days: '住宿日前 15–21 天', fee: 30, tone: 'bg-[#D9B23A]', soft: 'bg-[#FBF4DD]', text: 'text-[#7A5D12]' },
  { dates: '01/21 – 01/27', days: '住宿日前 8–14 天', fee: 50, tone: 'bg-[#E08A3C]', soft: 'bg-[#FCEEDF]', text: 'text-[#8A4A12]' },
  { dates: '01/28 – 02/03', days: '住宿日前 7 天以內', fee: 80, tone: 'bg-[#D2553F]', soft: 'bg-[#FBE6E1]', text: 'text-[#8E2E1E]' },
  { dates: '02/04 住宿當日', days: '住宿當天', fee: 100, tone: 'bg-[#2E2723]', soft: 'bg-[#ECE8E4]', text: 'text-[#2E2723]' },
] as const;

export function RefundTimeline() {
  return (
    <section className="mb-6 rounded-2xl border border-[#28221B]/10 bg-white p-4 sm:p-6">
      <h2 className="text-base font-bold text-[#28221B] sm:text-lg">過年退訂手續費</h2>
      <p className="mt-1 text-sm text-[#625648]">
        範例：住宿日期為 <span className="font-semibold text-[#28221B]">2027 年 2 月 4 日早上 10:00</span> 的訂單
      </p>

      {/* 進度條：越接近住宿日，手續費越高 */}
      <div className="mt-5 hidden h-2.5 overflow-hidden rounded-full sm:flex" aria-hidden="true">
        {STEPS.map((s) => (
          <div key={s.dates} className={`flex-1 ${s.tone}`} />
        ))}
      </div>

      <ol className="mt-4 grid gap-3 sm:mt-3 sm:grid-cols-5">
        {STEPS.map((s) => (
          <li
            key={s.dates}
            className={`flex items-center justify-between gap-3 rounded-xl p-3.5 sm:flex-col sm:items-start sm:justify-start ${s.soft}`}
          >
            <div className="flex items-center gap-2.5 sm:block">
              <span className={`h-9 w-1.5 shrink-0 rounded-full sm:hidden ${s.tone}`} aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-[#28221B]">{s.dates}</p>
                <p className="mt-0.5 text-xs text-[#625648]">{s.days}</p>
              </div>
            </div>
            <div className="text-right sm:mt-2 sm:text-left">
              {s.fee === 100 ? (
                <p className={`text-lg font-extrabold ${s.text}`}>不可退訂 <span className="block text-xs font-medium text-[#625648]">不退回任何訂金</span></p>
              ) : (
                <>
                  <p className={`text-lg font-extrabold ${s.text}`}>退回 {100 - s.fee}% <span className="text-xs font-semibold">訂金</span></p>
                  <p className="text-xs text-[#625648]">手續費 {s.fee}%</p>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
