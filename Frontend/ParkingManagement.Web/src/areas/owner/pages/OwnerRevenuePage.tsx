import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  TrendingUp,
  DollarSign,
  Download,
  Calendar,
  RefreshCw,
  Scale,
  CheckCircle2,
  AlertCircle,
  Eye,
  CreditCard,
  QrCode,
  Banknote,
  ArrowDownRight,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useAppSelector } from '@/store';
import { ownerLotsApi } from '@/api/ownerLotsApi';
import {
  ownerRevenueApi,
  type OwnerRevenueSummaryDto,
  type OwnerRevenueSeriesDto,
  type OwnerRevenueTransactionDto,
  type OwnerSettlementDto,
} from '@/api/ownerRevenueApi';
import type { OwnerParkingLotItemDto } from '@/types/ownerKyb';
import { SettlementDetailModal } from '../components/revenue/SettlementDetailModal';

export const OwnerRevenuePage: React.FC = () => {
  const { user } = useAppSelector((s) => s.auth);
  // OwnerProfile.Id của chủ bãi đang đăng nhập (KHÔNG phải User.Id); 0 = tài khoản không có hồ sơ chủ bãi → API trả lỗi thay vì đọc nhầm tenant khác.
  const ownerProfileId = user?.ownerProfileId ?? 0;

  // Danh sách bãi đỗ
  const [lots, setLots] = useState<OwnerParkingLotItemDto[]>([]);
  const [selectedLotId, setSelectedLotId] = useState<number | 'ALL'>('ALL');
  const [loadingLots, setLoadingLots] = useState(true);

  // Bộ lọc ngày (Mặc định 7 ngày gần nhất để tối ưu hiển thị)
  const [dateRangePreset, setDateRangePreset] = useState<'30days' | '7days' | 'thisMonth' | 'lastMonth'>('7days');

  // Tabs: 'overview' | 'settlements'
  const [activeTab, setActiveTab] = useState<'overview' | 'settlements'>('overview');

  // Dữ liệu Báo cáo Doanh thu (US-078)
  const [summary, setSummary] = useState<OwnerRevenueSummaryDto | null>(null);
  const [series, setSeries] = useState<OwnerRevenueSeriesDto | null>(null);
  const [transactions, setTransactions] = useState<OwnerRevenueTransactionDto[]>([]);
  const [transactionTotal, setTransactionTotal] = useState(0);
  const [transPage, setTransPage] = useState(1);
  const [loadingRevenue, setLoadingRevenue] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  // Dữ liệu Kỳ quyết toán (US-080)
  const [settlements, setSettlements] = useState<OwnerSettlementDto[]>([]);
  const [loadingSettlements, setLoadingSettlements] = useState(false);
  const [selectedSettlementId, setSelectedSettlementId] = useState<number | null>(null);

  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Hàm format Date sang yyyy-MM-dd theo giờ địa phương (tránh lỗi toISOString bị lệch múi giờ UTC)
  const formatLocalDate = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  // Tính ngày theo preset
  const dateParams = useMemo(() => {
    const now = new Date();
    // To: Ngày mai 00:00 ICT (vì backend lọc To loại trừ: PaidAtUtc < ToUtc)
    const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    let from: Date;

    if (dateRangePreset === '7days') {
      // Đúng 7 ngày gần nhất tính đến hết hôm nay (hôm nay - 6 ngày đến hôm nay)
      from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    } else if (dateRangePreset === 'thisMonth') {
      from = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (dateRangePreset === 'lastMonth') {
      from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    } else {
      // 30 days
      from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
    }

    return { from: formatLocalDate(from), to: formatLocalDate(to) };
  }, [dateRangePreset]);

  // 1. Tải danh sách bãi
  useEffect(() => {
    let isMounted = true;
    setLoadingLots(true);
    ownerLotsApi
      .getMyLots(ownerProfileId)
      .then((data) => {
        if (!isMounted) return;
        setLots(data || []);
      })
      .catch(() => {
        if (isMounted) setLots([]);
      })
      .finally(() => {
        if (isMounted) setLoadingLots(false);
      });

    return () => {
      isMounted = false;
    };
  }, [ownerProfileId]);

  // 2. Tải Báo cáo Doanh thu (Summary, Series, Transactions)
  const loadRevenueData = useCallback(async () => {
    setLoadingRevenue(true);
    const filter = {
      from: dateParams.from,
      to: dateParams.to,
      parkingLotId: selectedLotId === 'ALL' ? undefined : selectedLotId,
    };

    try {
      const [sumData, seriesData, transData] = await Promise.all([
        ownerRevenueApi.getRevenueSummary(filter),
        ownerRevenueApi.getRevenueSeries({ ...filter, granularity: 'Day' }),
        ownerRevenueApi.getRevenueTransactions({ ...filter, page: transPage, pageSize: 15 }),
      ]);

      setSummary(sumData);
      setSeries(seriesData);
      setTransactions(transData.items || []);
      setTransactionTotal(transData.totalCount || 0);
    } catch {
      // Graceful fallback
    } finally {
      setLoadingRevenue(false);
    }
  }, [dateParams, selectedLotId, transPage]);

  // 3. Tải Danh sách Kỳ quyết toán (US-080)
  const loadSettlementsData = useCallback(async () => {
    setLoadingSettlements(true);
    try {
      const res = await ownerRevenueApi.getSettlements({ page: 1, pageSize: 20 });
      setSettlements(res.items || []);
    } catch {
      setSettlements([]);
    } finally {
      setLoadingSettlements(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'overview') {
      void loadRevenueData();
    } else {
      void loadSettlementsData();
    }
  }, [activeTab, loadRevenueData, loadSettlementsData]);

  // Xuất file CSV doanh thu
  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const filter = {
        from: dateParams.from,
        to: dateParams.to,
        parkingLotId: selectedLotId === 'ALL' ? undefined : selectedLotId,
      };
      const blob = await ownerRevenueApi.exportRevenueCsv(filter);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Owner_Revenue_${dateParams.from}_${dateParams.to}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setToastMessage({ type: 'success', text: 'Đã xuất file báo cáo doanh thu CSV thành công!' });
    } catch {
      setToastMessage({ type: 'error', text: 'Không thể xuất file CSV doanh thu.' });
    } finally {
      setExportingCsv(false);
    }
  };

  const formatVnd = (val?: number) => {
    if (val === undefined || val === null) return '0 ₫';
    return new Intl.NumberFormat('vi-VN', {
      style: 'currency',
      currency: 'VND',
    }).format(val);
  };

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return '--';
    try {
      return new Date(isoString).toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  };

  // Icon mapping cho Payment Method
  const getMethodIcon = (method: string) => {
    switch ((method || '').toLowerCase()) {
      case 'vnpay':
        return <CreditCard size={14} className="text-blue-600" />;
      case 'vietqr':
        return <QrCode size={14} className="text-emerald-600" />;
      case 'cash':
        return <Banknote size={14} className="text-amber-600" />;
      case 'momo':
        return <DollarSign size={14} className="text-pink-600" />;
      default:
        return <DollarSign size={14} className="text-slate-600" />;
    }
  };

  // Badge mapping cho Mục đích giao dịch (Purpose)
  const getPurposeBadge = (purpose: string) => {
    switch ((purpose || '').toLowerCase()) {
      case 'booking':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            Đặt trước
          </span>
        );
      case 'walkin':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            Vãng lai
          </span>
        );
      case 'extension':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            Gia hạn
          </span>
        );
      case 'overstay':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            Quá giờ
          </span>
        );
      default:
        return <span className="text-slate-600 font-medium">{purpose}</span>;
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-8">
      {/* =====================================================================
          1. HEADER TRANG & BỘ LỌC (UI-25 / US-078)
      ====================================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-200">
        <div className="flex flex-col gap-2 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100 text-blue-800 w-fit text-xs font-bold tracking-wider uppercase">
            <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse"></span>
            <TrendingUp size={13} />
            BÁO CÁO DOANH THU & KỲ QUYẾT TOÁN
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
            Báo cáo Doanh thu & Quyết toán
          </h1>
          <p className="text-slate-500 text-sm leading-relaxed">
            Theo dõi dòng tiền theo thời gian thực, phân rã doanh thu theo phương thức thanh toán, chi phí nền tảng và lịch sử các kỳ quyết toán đã chốt.
          </p>
        </div>

        {/* Bộ lọc bãi và nút xuất CSV */}
        <div className="flex flex-wrap items-center gap-3 self-start lg:self-end">
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 shadow-xs h-11">
            <span className="material-symbols-outlined text-[18px] text-blue-600">domain</span>
            <select
              value={selectedLotId}
              onChange={(e) => setSelectedLotId(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
              disabled={loadingLots}
              className="text-xs font-bold text-slate-800 bg-transparent border-none focus:outline-hidden cursor-pointer"
            >
              <option value="ALL">Tất cả bãi đỗ xe</option>
              {lots.map((lot) => (
                <option key={lot.id} value={lot.id}>
                  {lot.name} (#{lot.id})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exportingCsv || loadingRevenue}
            className="h-11 px-4 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors text-sm font-semibold flex items-center justify-center gap-2 shadow-xs cursor-pointer shrink-0 disabled:opacity-50"
          >
            <Download size={14} className={exportingCsv ? 'animate-bounce text-blue-600' : ''} />
            <span>Xuất CSV</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeTab === 'overview') void loadRevenueData();
              else void loadSettlementsData();
            }}
            className="h-11 px-4 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors text-sm font-semibold flex items-center justify-center gap-2 shadow-xs cursor-pointer shrink-0"
            title="Làm mới dữ liệu"
          >
            <RefreshCw size={14} className={loadingRevenue || loadingSettlements ? 'animate-spin text-blue-600' : ''} />
          </button>
        </div>
      </div>

      {/* Thông báo Toast */}
      {toastMessage && (
        <div
          className={`p-4 rounded-2xl text-sm flex items-start justify-between gap-3 shadow-sm animate-fade-in ${
            toastMessage.type === 'success'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {toastMessage.type === 'success' ? (
              <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
            )}
            <span>{toastMessage.text}</span>
          </div>
          <button
            onClick={() => setToastMessage(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100"
          >
            Đóng
          </button>
        </div>
      )}

      {/* =====================================================================
          2. THANH ĐIỀU HƯỚNG TABS & BỘ LỌC THỜI GIAN
      ====================================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`pb-2 px-4 text-xs font-bold transition-colors border-b-2 flex items-center gap-2 ${
              activeTab === 'overview'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <TrendingUp size={15} />
            Doanh thu & Giao dịch
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settlements')}
            className={`pb-2 px-4 text-xs font-bold transition-colors border-b-2 flex items-center gap-2 ${
              activeTab === 'settlements'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Scale size={15} />
            Kỳ quyết toán & Đối soát ({settlements.length})
          </button>
        </div>

        {/* Khung thời gian preset */}
        {activeTab === 'overview' && (
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl self-start sm:self-auto text-xs">
            <button
              type="button"
              onClick={() => { setDateRangePreset('7days'); setTransPage(1); }}
              className={`px-3 py-1 rounded-lg font-bold transition-all ${
                dateRangePreset === '7days' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              7 ngày qua
            </button>
            <button
              type="button"
              onClick={() => { setDateRangePreset('30days'); setTransPage(1); }}
              className={`px-3 py-1 rounded-lg font-bold transition-all ${
                dateRangePreset === '30days' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              30 ngày qua
            </button>
            <button
              type="button"
              onClick={() => { setDateRangePreset('thisMonth'); setTransPage(1); }}
              className={`px-3 py-1 rounded-lg font-bold transition-all ${
                dateRangePreset === 'thisMonth' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tháng này
            </button>
          </div>
        )}
      </div>

      {/* =====================================================================
          3. TAB 1: DOANH THU & GIAO DỊCH (US-078)
      ====================================================================== */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
          {/* 4 KPI METRIC CARDS */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: Doanh thu */}
            <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Doanh thu</p>
                <p className="text-2xl font-black text-slate-900 mt-1">
                  {formatVnd(summary?.totals?.grossRevenue)}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Tổng {summary?.totals?.transactionCount || 0} giao dịch
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center">
                <DollarSign size={22} />
              </div>
            </div>

            {/* Card 2: Tiền hoàn trả khách */}
            <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Tiền đã hoàn lại</p>
                <p className="text-2xl font-black text-rose-600 mt-1">
                  {formatVnd(summary?.totals?.refundAmount)}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Khách hủy hoặc lỗi bãi xe
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 border border-rose-100 flex items-center justify-center">
                <ArrowDownRight size={22} />
              </div>
            </div>

            {/* Card 3: Lợi nhuận (Thực nhận) */}
            <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Lợi nhuận (Thực nhận)</p>
                <p className="text-2xl font-black text-emerald-600 mt-1">
                  {formatVnd(
                    (summary?.totals?.netRevenue || 0) -
                      (summary?.commission?.commissionAmount || 0),
                  )}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Đã trừ chi phí sàn & hoàn trả
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center">
                <TrendingUp size={22} />
              </div>
            </div>

            {/* Card 4: Chi phí (Nền tảng, thuế & phát sinh) */}
            <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Chi phí (Nền tảng, thuế & phát sinh)</p>
                <p className="text-2xl font-black text-amber-600 mt-1">
                  {formatVnd(summary?.commission?.commissionAmount)}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {summary?.commission?.pendingCount ? `${summary.commission.pendingCount} đơn chờ chốt` : 'Đã hạch toán đầy đủ'}
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center">
                <Scale size={22} />
              </div>
            </div>
          </div>

          {/* BIỂU ĐỒ DIỄN BIẾN DOANH THU & PHÂN RÃ NGUỒN THU */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Visual Bar Time Series */}
            <div className="lg:col-span-2 bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Diễn biến doanh thu theo ngày</h3>
                  <p className="text-xs text-slate-500">Chuỗi dữ liệu phát sinh trong kỳ</p>
                </div>
                <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-lg">
                  Theo ngày (Day)
                </span>
              </div>

              {loadingRevenue ? (
                <div className="h-56 flex items-center justify-center gap-2 text-slate-400 text-xs">
                  <RefreshCw size={20} className="animate-spin text-blue-600" />
                  Đang tải biểu đồ doanh thu...
                </div>
              ) : series?.points && series.points.length > 0 ? (
                (() => {
                  const maxNet = Math.max(...series.points.map((p) => p.netRevenue || 0), 100_000);
                  const totalNetInView = series.points.reduce((sum, p) => sum + (p.netRevenue || 0), 0);

                  return (
                    <div className="space-y-4 pt-1">
                      {/* Thống kê nhanh trong kỳ */}
                      <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                        <span>
                          Tổng thu trong kỳ: <strong className="text-slate-900 font-bold">{formatVnd(totalNetInView)}</strong>
                        </span>
                        <span>
                          Đỉnh doanh thu: <strong className="text-blue-600 font-bold">{formatVnd(maxNet)}/ngày</strong>
                        </span>
                      </div>

                      {/* Khung chứa biểu đồ với các đường gióng ngang mờ */}
                      <div className="relative h-52 flex flex-col justify-between pt-4 pb-2 border-b border-slate-100">
                        {/* Đường gióng trục Y */}
                        <div className="absolute inset-x-0 top-4 bottom-8 flex flex-col justify-between pointer-events-none">
                          <div className="border-b border-dashed border-slate-100 w-full flex justify-end">
                            <span className="text-[9px] text-slate-400 font-mono -mt-3 bg-white px-1">{formatVnd(maxNet)}</span>
                          </div>
                          <div className="border-b border-dashed border-slate-100 w-full flex justify-end">
                            <span className="text-[9px] text-slate-300 font-mono -mt-3 bg-white px-1">{formatVnd(Math.round(maxNet / 2))}</span>
                          </div>
                          <div className="border-b border-slate-200 w-full flex justify-end">
                            <span className="text-[9px] text-slate-400 font-mono -mt-3 bg-white px-1">0 ₫</span>
                          </div>
                        </div>

                        {/* Các cột dữ liệu Bar */}
                        <div className="relative z-10 h-full flex items-end gap-1.5 sm:gap-2 overflow-x-auto pb-1 px-1">
                          {series.points.map((pt, idx) => {
                            const netVal = pt.netRevenue || 0;
                            const heightPercent = netVal > 0 ? Math.max(10, Math.round((netVal / maxNet) * 100)) : 0;

                            let dateLabel = '--';
                            let dayOfWeek = '';
                            let fullDateStr = '';
                            if (pt.periodStart) {
                              try {
                                const d = new Date(pt.periodStart);
                                const daysOfWeek = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
                                dayOfWeek = daysOfWeek[d.getDay()] || '';
                                dateLabel = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
                                fullDateStr = `${dayOfWeek}, ${dateLabel}/${d.getFullYear()}`;
                              } catch {
                                dateLabel = String(pt.periodStart).slice(5, 10);
                                fullDateStr = dateLabel;
                              }
                            } else if (typeof pt.bucket === 'string') {
                              dateLabel = pt.bucket.split('-').slice(1).join('/');
                              fullDateStr = pt.bucket;
                            } else {
                              dateLabel = `#${idx + 1}`;
                              fullDateStr = `Điểm #${idx + 1}`;
                            }

                            return (
                              <div
                                key={idx}
                                className="flex-1 min-w-[36px] max-w-[72px] h-full flex flex-col justify-end items-center group relative cursor-pointer"
                              >
                                {/* Tooltip khi hover */}
                                <div className="absolute -top-14 hidden group-hover:flex flex-col items-center z-30 pointer-events-none bg-slate-900/95 backdrop-blur-xs text-white text-[11px] px-3 py-1.5 rounded-xl shadow-xl whitespace-nowrap border border-slate-700 animate-in fade-in zoom-in-95 duration-150">
                                  <span className="font-semibold text-blue-300">{fullDateStr}</span>
                                  <span className="font-bold text-white text-xs mt-0.5">{formatVnd(netVal)}</span>
                                  <span className="text-[10px] text-slate-300">({pt.transactionCount || 0} lượt giao dịch)</span>
                                </div>

                                {/* Track chứa thanh Bar - có chiều cao h-full cố định để % hoạt động chính xác */}
                                <div className="w-full h-full flex items-end justify-center pb-6 pt-2">
                                  {netVal > 0 ? (
                                    <div
                                      style={{ height: `${heightPercent}%` }}
                                      className="w-full max-w-[28px] rounded-t-lg bg-gradient-to-t from-blue-600 via-blue-500 to-indigo-400 group-hover:from-blue-700 group-hover:to-indigo-500 transition-all duration-300 shadow-xs relative flex flex-col justify-start items-center"
                                    >
                                      <div className="w-full h-1 bg-white/40 rounded-t-lg" />
                                    </div>
                                  ) : (
                                    /* Ngày không có doanh thu: chấm tròn xám */
                                    <div className="w-2 h-2 rounded-full bg-slate-200 group-hover:bg-slate-300 transition-colors mb-1" />
                                  )}
                                </div>

                                {/* Nhãn ngày ở chân cột (chỉ hiển thị ngày) */}
                                <div className="absolute bottom-1.5 inset-x-0 flex items-center justify-center">
                                  <span
                                    className={`text-[11px] font-mono font-bold leading-tight ${
                                      netVal > 0 ? 'text-slate-800' : 'text-slate-400'
                                    }`}
                                  >
                                    {dateLabel}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="h-52 flex items-center justify-center text-xs text-slate-400">
                  Không có dữ liệu chuỗi doanh thu trong khoảng thời gian này.
                </div>
              )}
            </div>

            {/* Breakdown theo Phương thức thanh toán (Method) */}
            <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Phương thức thanh toán</h3>
                <p className="text-xs text-slate-500">Phân loại theo kênh thu tiền</p>
              </div>

              {summary?.byMethod && summary.byMethod.length > 0 ? (
                <div className="space-y-3">
                  {summary.byMethod.map((item, idx) => {
                    const totalGross = summary?.totals?.grossRevenue || 1;
                    const percent = Math.round(((item?.grossRevenue || 0) / totalGross) * 100);

                    return (
                      <div key={idx} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            {getMethodIcon(item.key)}
                            <span className="font-semibold text-slate-800">{item.key}</span>
                          </div>
                          <span className="font-mono font-bold text-slate-900">{formatVnd(item.netRevenue)}</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            style={{ width: `${percent}%` }}
                            className="h-full bg-blue-600 rounded-full"
                          />
                        </div>
                        <div className="flex justify-between text-[10px] text-slate-400">
                          <span>{item.transactionCount} giao dịch</span>
                          <span>{percent}%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-400 text-center py-8">Chưa có giao dịch phát sinh.</p>
              )}
            </div>
          </div>

          {/* BẢNG DANH SÁCH GIAO DỊCH (US-078) */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Chi tiết giao dịch phát sinh</h3>
                <p className="text-xs text-slate-500">Mới nhất trước ({transactionTotal} giao dịch)</p>
              </div>
            </div>

            {loadingRevenue ? (
              <div className="p-16 flex flex-col items-center justify-center gap-3 text-slate-500">
                <RefreshCw size={24} className="animate-spin text-blue-600" />
                <p className="text-xs font-medium">Đang tải lịch sử giao dịch...</p>
              </div>
            ) : transactions.length === 0 ? (
              <div className="p-16 text-center text-xs text-slate-400">
                Không có giao dịch nào được ghi nhận trong khoảng thời gian đã chọn.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                      <th className="py-3.5 px-6">Mã giao dịch</th>
                      <th className="py-3.5 px-6">Mã đơn liên kết</th>
                      <th className="py-3.5 px-6">Phương thức</th>
                      <th className="py-3.5 px-6">Mục đích</th>
                      <th className="py-3.5 px-6 text-right">Số tiền</th>
                      <th className="py-3.5 px-6 text-right">Đã hoàn</th>
                      <th className="py-3.5 px-6 text-right">Thực nhận</th>
                      <th className="py-3.5 px-6 text-center">Trạng thái</th>
                      <th className="py-3.5 px-6">Thời gian</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {transactions.map((tx) => {
                      const isRefunded = tx.status === 'Refunded' || tx.refundedAmount > 0;
                      return (
                        <tr key={tx.id} className="hover:bg-blue-50/40 transition-colors">
                          <td className="py-4 px-6 font-mono font-bold text-slate-900">
                            {tx.code}
                          </td>
                          <td className="py-4 px-6 font-mono text-slate-700">
                            {tx.bookingCode ? (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 font-semibold">
                                {tx.bookingCode}
                              </span>
                            ) : tx.parkingSessionId ? (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                                Phiên #{tx.parkingSessionId}
                              </span>
                            ) : (
                              '--'
                            )}
                          </td>
                          <td className="py-4 px-6">
                            <div className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                              {getMethodIcon(tx.method)}
                              <span>{tx.method}</span>
                            </div>
                          </td>
                          <td className="py-4 px-6">
                            {getPurposeBadge(tx.purpose)}
                          </td>
                          <td className="py-4 px-6 text-right font-bold text-slate-900">
                            {formatVnd(tx.amount)}
                          </td>
                          <td className="py-4 px-6 text-right text-rose-600 font-semibold">
                            {tx.refundedAmount > 0 ? `-${formatVnd(tx.refundedAmount)}` : '--'}
                          </td>
                          <td className="py-4 px-6 text-right font-bold text-emerald-600 text-sm">
                            {formatVnd(tx.netAmount)}
                          </td>
                          <td className="py-4 px-6 text-center">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                isRefunded
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {isRefunded ? 'Đã hoàn tiền' : 'Thành công'}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-slate-500 whitespace-nowrap">
                            {formatDate(tx.paidAtUtc)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Phân trang */}
            {transactionTotal > 15 && (
              <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 bg-slate-50/50">
                <span className="text-xs text-slate-500">
                  Trang <strong className="text-slate-900 font-bold">{transPage}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={transPage <= 1 || loadingRevenue}
                    onClick={() => setTransPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                  >
                    <ChevronLeft size={14} />
                    Trước
                  </button>
                  <button
                    type="button"
                    disabled={transPage * 15 >= transactionTotal || loadingRevenue}
                    onClick={() => setTransPage((p) => p + 1)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                  >
                    Sau
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          4. TAB 2: CÁC KỲ QUYẾT TOÁN ĐÃ CHỐT (US-080)
      ====================================================================== */}
      {activeTab === 'settlements' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Danh sách các kỳ quyết toán đã duyệt</h3>
                <p className="text-xs text-slate-500">Các đợt chi trả đã được chốt và thanh toán cho chủ bãi xe</p>
              </div>
            </div>

            {loadingSettlements ? (
              <div className="p-16 flex flex-col items-center justify-center gap-3 text-slate-500">
                <RefreshCw size={24} className="animate-spin text-blue-600" />
                <p className="text-xs font-medium">Đang tải danh sách kỳ quyết toán...</p>
              </div>
            ) : settlements.length === 0 ? (
              <div className="p-16 text-center text-xs text-slate-400">
                Chưa có kỳ quyết toán nào được chốt cho tài khoản của bạn.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                      <th className="py-3.5 px-6">Mã kỳ quyết toán</th>
                      <th className="py-3.5 px-6">Chu kỳ quyết toán</th>
                      <th className="py-3.5 px-6">Doanh thu</th>
                      <th className="py-3.5 px-6">Chi phí (Phí, thuế & phát sinh)</th>
                      <th className="py-3.5 px-6">Lợi nhuận (Thực nhận)</th>
                      <th className="py-3.5 px-6">Trạng thái</th>
                      <th className="py-3.5 px-6 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {settlements.map((stl) => (
                      <tr key={stl.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-4 px-6 font-mono font-bold text-slate-900">
                          {stl.code}
                        </td>
                        <td className="py-4 px-6 text-slate-700">
                          <div className="flex items-center gap-1.5 font-medium">
                            <Calendar size={13} className="text-blue-600 shrink-0" />
                            <span>{stl.periodStart}</span>
                            <span className="text-slate-400">→</span>
                            <span>{stl.periodEnd}</span>
                          </div>
                        </td>
                        <td className="py-4 px-6 font-semibold text-slate-900">
                          {formatVnd(stl.grossAmount)}
                        </td>
                        <td className="py-4 px-6 font-semibold text-amber-700">
                          -{formatVnd(stl.commissionAmount)}
                        </td>
                        <td className="py-4 px-6 font-black text-blue-600 text-sm">
                          {formatVnd(stl.netPayout)}
                        </td>
                        <td className="py-4 px-6">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                              stl.status === 'Paid'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-blue-50 text-blue-700 border-blue-200'
                            }`}
                          >
                            {stl.status === 'Paid' ? 'Đã chi trả' : 'Đã duyệt'}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedSettlementId(stl.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-blue-600 hover:text-blue-800 hover:bg-blue-50 transition-colors"
                          >
                            <Eye size={13} />
                            Đối soát
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          5. MODAL ĐỐI SOÁT QUYẾT TOÁN (US-080)
      ====================================================================== */}
      <SettlementDetailModal
        isOpen={selectedSettlementId !== null}
        onClose={() => setSelectedSettlementId(null)}
        settlementId={selectedSettlementId}
      />
    </div>
  );
};
