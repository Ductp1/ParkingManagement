import React, { useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  DollarSign,
  AlertCircle,
  RefreshCw,
  Layers,
  CheckCircle2,
  Sliders,
} from 'lucide-react';
import {
  ownerPricingApi,
  type CreateRateRuleRequest,
} from '@/api/ownerPricingApi';
import { earliestEffectiveDate, vnMidnightIso, vnToday } from '@/utils/rateCardPhase';
import { findRateRuleGap, RATE_VEHICLE_TYPES } from '../../utils/rateRuleGap';

interface RateCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  parkingLotId: number;
  ownerProfileId: number;
  /** Bãi chưa từng có giá hiệu lực → cho chọn "Áp dụng ngay" (đổi giá về sau phải báo trước 12 giờ – US-072). */
  canStartNow?: boolean;
  onSuccess: () => void;
}

export const RateCardModal: React.FC<RateCardModalProps> = ({
  isOpen,
  onClose,
  parkingLotId,
  ownerProfileId,
  canStartNow = false,
  onSuccess,
}) => {
  const [name, setName] = useState('Bảng giá tiêu chuẩn');
  const [startNow, setStartNow] = useState(true);
  // Bãi đã có giá thì hôm nay luôn bị server từ chối → mặc định ngày sớm nhất chọn được.
  const earliestDate = canStartNow ? vnToday() : earliestEffectiveDate();
  const [effectiveFrom, setEffectiveFrom] = useState(earliestDate);
  const [overnightSurcharge, setOvernightSurcharge] = useState<number>(20000);
  const [weekendMultiplier, setWeekendMultiplier] = useState<number>(1.2);
  const [holidayMultiplier, setHolidayMultiplier] = useState<number>(1.5);
  const [oversizedMultiplier, setOversizedMultiplier] = useState<number>(1.3);
  const [overstayMultiplier, setOverstayMultiplier] = useState<number>(1.5);
  const [maxDailyAmount, setMaxDailyAmount] = useState<number>(200000);

  // Progressive Blocks Rules
  const [rules, setRules] = useState<CreateRateRuleRequest[]>([
    {
      vehicleType: 'Sedan',
      fromMinute: 0,
      toMinute: 60,
      blockMinutes: 60,
      pricePerBlock: 15000,
      sortOrder: 1,
    },
    {
      vehicleType: 'Sedan',
      fromMinute: 60,
      toMinute: 240,
      blockMinutes: 60,
      pricePerBlock: 20000,
      sortOrder: 2,
    },
    {
      vehicleType: 'Sedan',
      fromMinute: 240,
      toMinute: null,
      blockMinutes: 60,
      pricePerBlock: 25000,
      sortOrder: 3,
    },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  // Cảnh báo ngay khi đang nhập, cùng luật server (CreateRateCardUseCase) – còn lỗi thì không cho kích hoạt.
  const multipliers = [weekendMultiplier, holidayMultiplier, oversizedMultiplier, overstayMultiplier];
  const problems = [
    !name.trim() ? 'Chưa nhập tên bảng giá.' : null,
    findRateRuleGap(rules),
    rules.some((r) => r.pricePerBlock < 0) || overnightSurcharge < 0 ? 'Giá và phụ thu không được âm.' : null,
    rules.some((r) => r.blockMinutes <= 0) ? 'Block (phút) phải lớn hơn 0.' : null,
    multipliers.some((m) => m < 1 || m > 3) ? 'Các hệ số phải nằm trong khoảng 1.0 đến 3.0.' : null,
    !(canStartNow && startNow) && effectiveFrom < earliestDate
      ? `Ngày hiệu lực sớm nhất là ${earliestDate.split('-').reverse().join('/')}${canStartNow ? '' : ' (phải báo khách trước 12 giờ)'}.`
      : null,
  ].filter((p): p is string => p !== null);

  const handleAddRule = () => {
    // Bậc mới nối tiếp bậc cuối: bậc cuối cũ được đóng lại, bậc mới không có phút kết thúc.
    const lastRule = rules[rules.length - 1];
    const newFrom = lastRule.toMinute ?? lastRule.fromMinute + 60;
    setRules([
      ...rules.slice(0, -1),
      { ...lastRule, toMinute: newFrom },
      {
        vehicleType: lastRule.vehicleType,
        fromMinute: newFrom,
        toMinute: null,
        blockMinutes: 60,
        pricePerBlock: 20000,
        sortOrder: rules.length + 1,
      },
    ]);
  };

  const handleRemoveRule = (index: number) => {
    if (rules.length <= 1) return;
    setRules(rules.filter((_, idx) => idx !== index));
  };

  const handleRuleChange = (
    index: number,
    field: keyof CreateRateRuleRequest,
    val: unknown
  ) => {
    const updated = [...rules];
    updated[index] = { ...updated[index], [field]: val };
    setRules(updated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (problems.length > 0) return;

    setSubmitting(true);
    setError(null);

    try {
      // Ngày chọn là 00:00 giờ VN (new Date('yyyy-MM-dd') là 00:00 UTC = 07:00 sáng giờ VN).
      const fromUtc = canStartNow && startNow ? new Date().toISOString() : vnMidnightIso(effectiveFrom);
      await ownerPricingApi.createRateCard({
        parkingLotId,
        ownerProfileId,
        name: name.trim(),
        effectiveFromUtc: fromUtc,
        effectiveToUtc: null,
        overnightSurcharge,
        weekendMultiplier,
        holidayMultiplier,
        oversizedMultiplier,
        overstayMultiplier,
        maxDailyAmount: maxDailyAmount > 0 ? maxDailyAmount : null,
        rules,
      });

      onSuccess();
      onClose();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { detail?: string; message?: string } }; message?: string };
      setError(
        apiErr?.response?.data?.detail ||
        apiErr?.response?.data?.message ||
        apiErr?.message ||
        'Không thể tạo bảng giá. Vui lòng kiểm tra lại.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
      <div
        className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
              <DollarSign size={20} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Thiết lập Bảng giá lũy tiến mới</h3>
              <p className="text-xs text-slate-500">Cấu hình các block giờ và hệ số phụ thu</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6 overflow-y-auto text-xs">
          {/* Thông tin cơ bản */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Tên bảng giá <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                disabled={submitting}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ví dụ: Bảng giá tiêu chuẩn 2026"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 text-slate-900"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Ngày bắt đầu hiệu lực <span className="text-rose-500">*</span>
              </label>
              {canStartNow && (
                <label className="flex items-center gap-2 mb-1.5 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={startNow}
                    disabled={submitting}
                    onChange={(e) => setStartNow(e.target.checked)}
                  />
                  Áp dụng ngay (bãi chưa có bảng giá nào đang chạy)
                </label>
              )}
              {!(canStartNow && startNow) && (
                <>
                  <input
                    type="date"
                    required
                    disabled={submitting}
                    min={earliestDate}
                    value={effectiveFrom}
                    onChange={(e) => setEffectiveFrom(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 text-slate-900"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Hiệu lực từ 00:00 ngày đã chọn (giờ Việt Nam).
                    {!canStartNow &&
                      ' Bãi đang có bảng giá nên phải báo khách trước ít nhất 12 giờ, không áp dụng ngay được.'}
                  </p>
                </>
              )}
            </div>
          </div>

          {/* KHỐI 1: CÁC BLOCK GIÁ LŨY TIẾN */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="font-bold text-slate-900 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <Layers size={14} className="text-blue-600" />
                Quy tắc tính phí theo bậc thang (Block rules)
              </span>
              <button
                type="button"
                onClick={handleAddRule}
                disabled={submitting}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-blue-600 hover:text-blue-800 hover:bg-blue-50 transition-colors"
              >
                <Plus size={13} />
                Thêm bậc giá
              </button>
            </div>

            <p className="text-[11px] text-slate-500">
              Mỗi loại xe: bậc đầu từ phút 0, bậc sau nối tiếp bậc trước, bậc cuối để trống “Đến phút”. Loại xe không có
              bậc riêng dùng giá SUV; bãi không có giá SUV thì loại đó không đặt chỗ được.
            </p>

            <div className="space-y-2.5">
              {rules.map((rule, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center gap-2.5"
                >
                  <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-[10px] shrink-0">
                    {idx + 1}
                  </span>

                  <div className="flex-1 min-w-0 grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div className="min-w-0">
                    <span className="text-[10px] text-slate-400 block">Loại xe:</span>
                    <select
                      aria-label={`Loại xe của bậc ${idx + 1}`}
                      value={rule.vehicleType}
                      onChange={(e) => handleRuleChange(idx, 'vehicleType', e.target.value)}
                      className="w-full px-2 py-1 text-xs rounded-lg border border-slate-200 bg-white"
                    >
                      {RATE_VEHICLE_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0">
                    <span className="text-[10px] text-slate-400 block">Từ phút:</span>
                    <input
                      type="number"
                      min={0}
                      required
                      value={rule.fromMinute}
                      onChange={(e) =>
                        handleRuleChange(idx, 'fromMinute', parseInt(e.target.value, 10) || 0)
                      }
                      className="w-full px-2 py-1 text-xs rounded-lg border border-slate-200 bg-white"
                    />
                  </div>

                  <div className="min-w-0">
                    <span className="text-[10px] text-slate-400 block">Đến phút:</span>
                    <input
                      type="number"
                      min={rule.fromMinute + 1}
                      value={rule.toMinute ?? ''}
                      onChange={(e) =>
                        handleRuleChange(
                          idx,
                          'toMinute',
                          e.target.value ? parseInt(e.target.value, 10) : null
                        )
                      }
                      placeholder="Vô hạn"
                      className="w-full px-2 py-1 text-xs rounded-lg border border-slate-200 bg-white"
                    />
                  </div>

                  <div className="min-w-0">
                    <span className="text-[10px] text-slate-400 block">Block (phút):</span>
                    <input
                      type="number"
                      min={1}
                      required
                      value={rule.blockMinutes}
                      onChange={(e) =>
                        handleRuleChange(idx, 'blockMinutes', parseInt(e.target.value, 10) || 60)
                      }
                      className="w-full px-2 py-1 text-xs rounded-lg border border-slate-200 bg-white"
                    />
                  </div>

                  <div className="min-w-0 col-span-2 sm:col-span-1">
                    <span className="text-[10px] text-slate-400 block">Giá/block (đ):</span>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      required
                      value={rule.pricePerBlock}
                      onChange={(e) =>
                        handleRuleChange(idx, 'pricePerBlock', parseFloat(e.target.value) || 0)
                      }
                      className="w-full px-2 py-1 text-xs font-bold text-blue-600 rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                  </div>

                  {rules.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveRule(idx)}
                      aria-label={`Xóa bậc ${idx + 1}`}
                      className="shrink-0 p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* KHỐI 2: HỆ SỐ PHỤ THU & GIÁ TRẦN (US-071) */}
          <div className="space-y-3">
            <span className="font-bold text-slate-900 uppercase tracking-wider text-[11px] flex items-center gap-1.5 border-b border-slate-200 pb-2">
              <Sliders size={14} className="text-blue-600" />
              Cấu hình hệ số phụ thu & Giới hạn trần ngày
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                <label className="font-semibold text-slate-700 block mb-1">
                  Phụ thu qua đêm (VNĐ)
                </label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={overnightSurcharge}
                  onChange={(e) => setOvernightSurcharge(parseFloat(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 text-xs font-bold rounded-lg border border-slate-200 bg-white"
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                <label className="font-semibold text-slate-700 block mb-1">
                  Giá trần tối đa / ngày (VNĐ)
                </label>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  value={maxDailyAmount}
                  onChange={(e) => setMaxDailyAmount(parseFloat(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 text-xs font-bold text-emerald-700 rounded-lg border border-slate-200 bg-white"
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                <label className="font-semibold text-slate-700 block mb-1">
                  Hệ số ngày cuối tuần (T7, CN)
                </label>
                <input
                  type="number"
                  min={1.0}
                  max={3.0}
                  step={0.1}
                  value={weekendMultiplier}
                  onChange={(e) => setWeekendMultiplier(parseFloat(e.target.value) || 1.0)}
                  className="w-full px-2.5 py-1.5 text-xs font-bold text-blue-600 rounded-lg border border-slate-200 bg-white"
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                <label className="font-semibold text-slate-700 block mb-1">
                  Hệ số ngày lễ quốc gia
                </label>
                <input
                  type="number"
                  min={1.0}
                  max={3.0}
                  step={0.1}
                  value={holidayMultiplier}
                  onChange={(e) => setHolidayMultiplier(parseFloat(e.target.value) || 1.0)}
                  className="w-full px-2.5 py-1.5 text-xs font-bold text-amber-600 rounded-lg border border-slate-200 bg-white"
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                <label className="font-semibold text-slate-700 block mb-1">
                  Hệ số xe quá khổ (Oversized)
                </label>
                <input
                  type="number"
                  min={1.0}
                  max={3.0}
                  step={0.1}
                  value={oversizedMultiplier}
                  onChange={(e) => setOversizedMultiplier(parseFloat(e.target.value) || 1.0)}
                  className="w-full px-2.5 py-1.5 text-xs font-bold text-indigo-600 rounded-lg border border-slate-200 bg-white"
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                <label className="font-semibold text-slate-700 block mb-1">
                  Hệ số phạt quá giờ (Overstay)
                </label>
                <input
                  type="number"
                  min={1.0}
                  max={3.0}
                  step={0.1}
                  value={overstayMultiplier}
                  onChange={(e) => setOverstayMultiplier(parseFloat(e.target.value) || 1.0)}
                  className="w-full px-2.5 py-1.5 text-xs font-bold text-rose-600 rounded-lg border border-slate-200 bg-white"
                />
              </div>
            </div>
          </div>

          {(problems.length > 0 || error) && (
            <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2.5">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <div className="space-y-1">
                {problems.length > 0 && <p className="font-bold">Chưa kích hoạt được bảng giá:</p>}
                {(problems.length > 0 ? problems : [error]).map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={submitting || problems.length > 0}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 font-bold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-xl shadow-sm transition-all disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  Đang lưu...
                </>
              ) : (
                <>
                  <CheckCircle2 size={15} />
                  Kích hoạt bảng giá
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
