import { useState } from 'react';
import {
  Download,
  Lock,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { INITIAL_DATA_STORE } from '../data/initialData';
import type { InnDataStore, ProductCategory } from '../types/inn';

interface AdminModalProps {
  open: boolean;
  onClose: () => void;
  dataStore: InnDataStore;
  onUpdateDataStore: (next: InnDataStore) => void;
}

type AdminTab = 'content' | 'media' | 'pricing' | 'schedule' | 'shop' | 'backup';

const ADMIN_PASSCODE = 'parrot2019';

export function AdminModal({
  open,
  onClose,
  dataStore,
  onUpdateDataStore,
}: AdminModalProps) {
  const [authenticated, setAuthenticated] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [tab, setTab] = useState<AdminTab>('content');
  const [selectedBlockId, setSelectedBlockId] = useState<string>(
    dataStore.contentBlocks[0]?.id ?? '',
  );
  const [backupMessage, setBackupMessage] = useState('');

  if (!open) return null;

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (passcode.trim() === ADMIN_PASSCODE) {
      setAuthenticated(true);
      setAuthError('');
    } else {
      setAuthError('密碼錯誤（預設測試密碼：parrot2019）');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(dataStore, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `parrot-inn-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMessage('已下載完整 JSON 備份檔。');
  };

  const handleImportJson = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as InnDataStore;
        if (!parsed.contentBlocks || !parsed.priceTiers) {
          setBackupMessage('檔案格式不符，請選擇正確的備份檔。');
          return;
        }
        onUpdateDataStore(parsed);
        setBackupMessage('已成功匯入並套用備份資料。');
      } catch {
        setBackupMessage('無法解析 JSON 檔案。');
      }
    };
    reader.readAsText(file);
  };

  const handleMediaFileUpload = (mediaId: string, file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      onUpdateDataStore({
        ...dataStore,
        media: dataStore.media.map((m) =>
          m.id === mediaId ? { ...m, url: dataUrl } : m,
        ),
      });
    };
    reader.readAsDataURL(file);
  };

  const activeBlock =
    dataStore.contentBlocks.find((b) => b.id === selectedBlockId) ??
    dataStore.contentBlocks[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1612]/55 p-3 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="管理者後台"
    >
      <div
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#28221B]/15 bg-[#FFFDF8] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#28221B]/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-[#B84A2A]" />
            <div>
              <h2 className="text-base font-bold text-[#28221B]">管理者後台</h2>
              <p className="text-xs text-[#746859]">
                可自行新增、編輯與刪除文字、圖片、價位、鳥種對應與商品資料
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉後台"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#28221B]/12 text-[#4F463B] hover:border-[#B84A2A] hover:text-[#B84A2A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Auth Gate */}
        {!authenticated ? (
          <form onSubmit={handleLogin} className="mx-auto my-12 w-full max-w-xs space-y-4 px-5">
            <div className="text-center">
              <p className="text-sm font-semibold text-[#28221B]">請輸入管理者密碼</p>
              <p className="mt-1 text-xs text-[#7A6E5F]">示範預設密碼：parrot2019</p>
            </div>
            <input
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="輸入密碼"
              className="w-full rounded-xl border border-[#28221B]/18 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#B84A2A]"
            />
            {authError && <p className="text-xs text-[#B84A2A]">{authError}</p>}
            <button
              type="submit"
              className="w-full rounded-xl bg-[#B84A2A] py-2.5 text-sm font-semibold text-white hover:bg-[#9E3D21]"
            >
              登入後台
            </button>
          </form>
        ) : (
          <>
            {/* Navigation Tabs */}
            <div className="flex flex-wrap gap-1.5 border-b border-[#28221B]/10 bg-[#FAF6EE] px-5 py-2.5">
              {[
                { id: 'content', label: '文字內容' },
                { id: 'media', label: '圖片媒體' },
                { id: 'pricing', label: '價位與鳥種對應' },
                { id: 'schedule', label: '日程與接送' },
                { id: 'shop', label: '商品與捐款' },
                { id: 'backup', label: '備份還原' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as AdminTab)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    tab === item.id
                      ? 'bg-[#B84A2A] text-white'
                      : 'bg-white text-[#4A4136] hover:bg-[#F1E8D8]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5">
              {tab === 'content' && activeBlock && (
                <div className="grid gap-5 md:grid-cols-12">
                  <div className="space-y-1.5 md:col-span-4 max-h-[55vh] overflow-y-auto pr-1">
                    {dataStore.contentBlocks.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelectedBlockId(b.id)}
                        className={`w-full rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors ${
                          b.id === activeBlock.id
                            ? 'bg-[#B84A2A] text-white'
                            : 'bg-[#F6F1E6] text-[#3F372E] hover:bg-[#ECE2D1]'
                        }`}
                      >
                        {b.title}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-3 md:col-span-8">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#4A4136]">
                        頁面標題
                      </label>
                      <input
                        type="text"
                        value={activeBlock.title}
                        onChange={(e) =>
                          onUpdateDataStore({
                            ...dataStore,
                            contentBlocks: dataStore.contentBlocks.map((b) =>
                              b.id === activeBlock.id ? { ...b, title: e.target.value } : b,
                            ),
                          })
                        }
                        className="w-full rounded-xl border border-[#28221B]/15 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#4A4136]">
                        副標題
                      </label>
                      <input
                        type="text"
                        value={activeBlock.subtitle ?? ''}
                        onChange={(e) =>
                          onUpdateDataStore({
                            ...dataStore,
                            contentBlocks: dataStore.contentBlocks.map((b) =>
                              b.id === activeBlock.id ? { ...b, subtitle: e.target.value } : b,
                            ),
                          })
                        }
                        className="w-full rounded-xl border border-[#28221B]/15 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#4A4136]">
                        段落內文（每行一段）
                      </label>
                      <textarea
                        rows={8}
                        value={activeBlock.paragraphs.join('\n')}
                        onChange={(e) =>
                          onUpdateDataStore({
                            ...dataStore,
                            contentBlocks: dataStore.contentBlocks.map((b) =>
                              b.id === activeBlock.id
                                ? {
                                    ...b,
                                    paragraphs: e.target.value
                                      .split('\n')
                                      .filter((l) => l.trim().length > 0),
                                  }
                                : b,
                            ),
                          })
                        }
                        className="w-full rounded-xl border border-[#28221B]/15 bg-white px-3 py-2 text-sm leading-relaxed"
                      />
                    </div>
                  </div>
                </div>
              )}

              {tab === 'media' && (
                <div className="space-y-4">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateDataStore({
                          ...dataStore,
                          media: [
                            {
                              id: `media-${Date.now()}`,
                              title: '新圖片素材',
                              category: '未分類',
                              url: null,
                              alt: '圖片說明',
                            },
                            ...dataStore.media,
                          ],
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#28221B] px-3.5 py-2 text-xs font-semibold text-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      新增圖片欄位
                    </button>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {dataStore.media.map((m) => (
                      <div
                        key={m.id}
                        className="space-y-2.5 rounded-2xl border border-[#28221B]/12 bg-white p-3.5"
                      >
                        <div className="aspect-[4/3] overflow-hidden rounded-xl bg-[#F5EFE2]">
                          {m.url ? (
                            <img
                              src={m.url}
                              alt={m.alt}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center p-3 text-center text-xs text-[#6E6253]">
                              在後台可以直接更新成實際的照片
                            </div>
                          )}
                        </div>
                        <input
                          type="text"
                          value={m.title}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              media: dataStore.media.map((item) =>
                                item.id === m.id ? { ...item, title: e.target.value } : item,
                              ),
                            })
                          }
                          className="w-full rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-xs font-semibold"
                        />
                        <input
                          type="text"
                          value={m.url ?? ''}
                          placeholder="貼上圖片網址或下方上傳"
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              media: dataStore.media.map((item) =>
                                item.id === m.id
                                  ? { ...item, url: e.target.value.trim() || null }
                                  : item,
                              ),
                            })
                          }
                          className="w-full rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-[11px]"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <label className="cursor-pointer rounded-lg bg-[#F5EEE0] px-2.5 py-1.5 text-[11px] font-semibold text-[#28221B] hover:bg-[#EAE0CE]">
                            上傳圖片
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                handleMediaFileUpload(m.id, e.target.files?.[0])
                              }
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateDataStore({
                                ...dataStore,
                                media: dataStore.media.filter((item) => item.id !== m.id),
                              })
                            }
                            aria-label="刪除圖片"
                            className="rounded-lg p-1.5 text-[#8A7D6D] hover:bg-[#FDEEE9] hover:text-[#B84A2A]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'pricing' && (
                <div className="space-y-4">
                  <p className="rounded-xl bg-[#FCF5EE] p-3 text-xs text-[#6B5443]">
                    提示：此處的「內部鳥種對應表」僅供管理者後台查詢與維護，不會公開顯示於前台客戶頁面。
                  </p>
                  {dataStore.priceTiers.map((tier) => (
                    <div
                      key={tier.id}
                      className="grid gap-3 rounded-2xl border border-[#28221B]/12 bg-white p-4 sm:grid-cols-12"
                    >
                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-[11px] font-medium text-[#6B5F50]">
                          前台方案名稱
                        </label>
                        <input
                          type="text"
                          value={tier.label}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              priceTiers: dataStore.priceTiers.map((t) =>
                                t.id === tier.id ? { ...t, label: e.target.value } : t,
                              ),
                            })
                          }
                          className="w-full rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[11px] font-medium text-[#6B5F50]">
                          每晚單價（元）
                        </label>
                        <input
                          type="number"
                          value={tier.nightlyRate}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              priceTiers: dataStore.priceTiers.map((t) =>
                                t.id === tier.id
                                  ? { ...t, nightlyRate: Number(e.target.value) || 0 }
                                  : t,
                              ),
                            })
                          }
                          className="w-full rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-6">
                        <label className="mb-1 block text-[11px] font-medium text-[#6B5F50]">
                          內部鳥種對應（逗號分隔，僅後台可見）
                        </label>
                        <input
                          type="text"
                          value={tier.internalSpeciesMapping.join('、')}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              priceTiers: dataStore.priceTiers.map((t) =>
                                t.id === tier.id
                                  ? {
                                      ...t,
                                      internalSpeciesMapping: e.target.value
                                        .split(/[、,，]/)
                                        .map((s) => s.trim())
                                        .filter(Boolean),
                                    }
                                  : t,
                              ),
                            })
                          }
                          className="w-full rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-sm"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'schedule' && (
                <div className="space-y-6">
                  <div className="space-y-2.5">
                    <h3 className="text-sm font-bold text-[#28221B]">每日住宿日程表</h3>
                    {dataStore.dailySchedule.map((slot) => (
                      <div
                        key={slot.id}
                        className="grid gap-2.5 rounded-xl border border-[#28221B]/10 bg-white p-3 sm:grid-cols-12"
                      >
                        <input
                          type="text"
                          value={slot.time}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              dailySchedule: dataStore.dailySchedule.map((s) =>
                                s.id === slot.id ? { ...s, time: e.target.value } : s,
                              ),
                            })
                          }
                          className="rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-xs font-bold sm:col-span-2"
                        />
                        <input
                          type="text"
                          value={slot.title}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              dailySchedule: dataStore.dailySchedule.map((s) =>
                                s.id === slot.id ? { ...s, title: e.target.value } : s,
                              ),
                            })
                          }
                          className="rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-xs font-semibold sm:col-span-3"
                        />
                        <input
                          type="text"
                          value={slot.description}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              dailySchedule: dataStore.dailySchedule.map((s) =>
                                s.id === slot.id ? { ...s, description: e.target.value } : s,
                              ),
                            })
                          }
                          className="rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-xs sm:col-span-7"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2.5">
                    <h3 className="text-sm font-bold text-[#28221B]">專車接送費率表</h3>
                    {dataStore.shuttleRates.map((row) => (
                      <div
                        key={row.id}
                        className="grid gap-2 rounded-xl border border-[#28221B]/10 bg-white p-3 sm:grid-cols-12"
                      >
                        <input
                          type="text"
                          value={row.label}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              shuttleRates: dataStore.shuttleRates.map((r) =>
                                r.id === row.id ? { ...r, label: e.target.value } : r,
                              ),
                            })
                          }
                          className={`rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-xs font-semibold ${
                            row.tableType === 'landmark' ? 'sm:col-span-3' : 'sm:col-span-4'
                          }`}
                        />
                        {row.tableType === 'landmark' && (
                          <input
                            type="text"
                            value={row.distance ?? ''}
                            onChange={(e) =>
                              onUpdateDataStore({
                                ...dataStore,
                                shuttleRates: dataStore.shuttleRates.map((r) =>
                                  r.id === row.id ? { ...r, distance: e.target.value } : r,
                                ),
                              })
                            }
                            placeholder="距離"
                            className="rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-xs sm:col-span-1"
                          />
                        )}
                        <input
                          type="text"
                          value={row.motoOneWay}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              shuttleRates: dataStore.shuttleRates.map((r) =>
                                r.id === row.id ? { ...r, motoOneWay: e.target.value } : r,
                              ),
                            })
                          }
                          placeholder="機車單趟"
                          className="rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-xs sm:col-span-2"
                        />
                        <input
                          type="text"
                          value={row.motoRoundTrip}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              shuttleRates: dataStore.shuttleRates.map((r) =>
                                r.id === row.id ? { ...r, motoRoundTrip: e.target.value } : r,
                              ),
                            })
                          }
                          placeholder="機車雙趟"
                          className="rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-xs sm:col-span-2"
                        />
                        <input
                          type="text"
                          value={row.carOneWay}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              shuttleRates: dataStore.shuttleRates.map((r) =>
                                r.id === row.id ? { ...r, carOneWay: e.target.value } : r,
                              ),
                            })
                          }
                          placeholder="汽車單趟"
                          className="rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-xs sm:col-span-2"
                        />
                        <input
                          type="text"
                          value={row.carRoundTrip}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              shuttleRates: dataStore.shuttleRates.map((r) =>
                                r.id === row.id ? { ...r, carRoundTrip: e.target.value } : r,
                              ),
                            })
                          }
                          placeholder="汽車雙趟"
                          className="rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-xs sm:col-span-2"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'shop' && (
                <div className="space-y-4">
                  <div className="flex justify-between">
                    <h3 className="text-sm font-bold text-[#28221B]">商品管理</h3>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateDataStore({
                          ...dataStore,
                          products: [
                            {
                              id: `prod-${Date.now()}`,
                              name: '新商品名稱',
                              category: '玩具小舖',
                              price: 200,
                              description: '請填寫商品簡介',
                              availability: '現貨供應',
                            },
                            ...dataStore.products,
                          ],
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[#28221B] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      新增商品
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {dataStore.products.map((prod) => (
                      <div
                        key={prod.id}
                        className="grid gap-2.5 rounded-xl border border-[#28221B]/10 bg-white p-3 sm:grid-cols-12 sm:items-center"
                      >
                        <input
                          type="text"
                          value={prod.name}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              products: dataStore.products.map((p) =>
                                p.id === prod.id ? { ...p, name: e.target.value } : p,
                              ),
                            })
                          }
                          className="rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-xs font-semibold sm:col-span-4"
                        />
                        <select
                          value={prod.category}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              products: dataStore.products.map((p) =>
                                p.id === prod.id
                                  ? { ...p, category: e.target.value as ProductCategory }
                                  : p,
                              ),
                            })
                          }
                          className="rounded-lg border border-[#28221B]/15 px-2 py-1.5 text-xs sm:col-span-3"
                        >
                          <option value="鳥籠小舖">鳥籠小舖</option>
                          <option value="玩具小舖">玩具小舖</option>
                          <option value="睡袋小舖">睡袋小舖</option>
                          <option value="鋼杯小舖">鋼杯小舖</option>
                          <option value="飼料小舖">飼料小舖</option>
                        </select>
                        <input
                          type="number"
                          value={prod.price}
                          onChange={(e) =>
                            onUpdateDataStore({
                              ...dataStore,
                              products: dataStore.products.map((p) =>
                                p.id === prod.id
                                  ? { ...p, price: Number(e.target.value) || 0 }
                                  : p,
                              ),
                            })
                          }
                          className="rounded-lg border border-[#28221B]/15 px-2.5 py-1.5 text-xs sm:col-span-3"
                        />
                        <div className="flex justify-end sm:col-span-2">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateDataStore({
                                ...dataStore,
                                products: dataStore.products.filter((p) => p.id !== prod.id),
                              })
                            }
                            className="rounded-lg p-1.5 text-[#8A7D6D] hover:bg-[#FDEEE9] hover:text-[#B84A2A]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'backup' && (
                <div className="space-y-4 rounded-2xl border border-[#28221B]/12 bg-white p-6">
                  <h3 className="text-sm font-bold text-[#28221B]">資料備份與還原</h3>
                  <p className="text-xs text-[#6B5F50]">
                    目前所有修改皆即時儲存在瀏覽器中；建議定期下載 JSON 備份檔案留存。
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleExportJson}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#B84A2A] px-4 py-2.5 text-xs font-semibold text-white"
                    >
                      <Download className="h-4 w-4" />
                      匯出 JSON 備份
                    </button>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#28221B]/15 bg-[#FAF6EE] px-4 py-2.5 text-xs font-semibold text-[#28221B]">
                      <Upload className="h-4 w-4" />
                      匯入備份還原
                      <input
                        type="file"
                        accept="application/json"
                        className="hidden"
                        onChange={(e) => handleImportJson(e.target.files?.[0])}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateDataStore(INITIAL_DATA_STORE);
                        setBackupMessage('已重設為預設資料。');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#28221B]/15 bg-white px-4 py-2.5 text-xs font-semibold text-[#6E6253]"
                    >
                      <RotateCcw className="h-4 w-4" />
                      重設預設值
                    </button>
                  </div>
                  {backupMessage && (
                    <p className="text-xs font-medium text-[#B84A2A]">{backupMessage}</p>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
