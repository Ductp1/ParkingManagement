import { useState } from 'react';
import { gateApi, type GateExceptionActionType, type GateExceptionResultDto, type GateExceptionTypeEnum } from '@/api/gateApi';
import { ictTime } from '@/features/shifts/format';
import { Banner, Button, Field, cardClass, inputClass, useLoad } from '@/features/shifts/ui';

// Khớp GateExceptionTypes.Allowed / GateExceptionAction phía GateService.
const TYPES: Array<[GateExceptionTypeEnum, string]> = [
  ['OcrFailed', 'OCR/ANPR đọc sai biển số'],
  ['ManualPlateCorrection', 'Nhân viên sửa biển số thủ công'],
  ['PaymentFailed', 'Thanh toán lỗi tại cổng'],
  ['EmergencyBarrierOpen', 'Mở barie khẩn cấp'],
  ['VehicleArrived', 'Xe đến không khớp vé'],
];
const ACTIONS: Array<[GateExceptionActionType, string]> = [
  ['RecordOnly', 'Chỉ ghi nhận (không thực thi)'],
  ['ManualCheckIn', 'Check-in thủ công (cho xe vào)'],
  ['ManualCheckOut', 'Check-out thủ công (cho xe ra)'],
  ['ConfirmCashPayment', 'Xác nhận đã thu tiền mặt'],
  ['EmergencyBarrierOpen', 'Mở barie khẩn cấp'],
];

interface Props {
  lotId: number;
  onRecorded: (result: GateExceptionResultDto, plate: string) => void;
  onError: (error: unknown) => void;
}

/** UI-33 (US-048): ghi nhận và xử lý ngoại lệ thủ công tại cổng, kèm nhật ký mới nhất. */
export function ExceptionPanel({ lotId, onRecorded, onError }: Props) {
  const [type, setType] = useState<GateExceptionTypeEnum>('OcrFailed');
  const [action, setAction] = useState<GateExceptionActionType>('RecordOnly');
  const [plate, setPlate] = useState('');
  const [bookingCode, setBookingCode] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GateExceptionResultDto | null>(null);
  const log = useLoad(`exceptions:${lotId}`, () => gateApi.listGateExceptions({ parkingLotId: lotId, limit: 6 }));

  async function submit() {
    setBusy(true);
    try {
      const done = await gateApi.recordGateException({
        parkingLotId: lotId, action, exceptionType: type, reason: reason.trim(),
        plate: plate.trim() || undefined, bookingCode: bookingCode.trim().toUpperCase() || undefined,
      });
      setResult(done);
      setReason('');
      log.reload();
      onRecorded(done, plate.trim());
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${cardClass} flex flex-col gap-3`}>
      <div>
        <h2 className="text-base font-bold text-slate-900">Xử lý ngoại lệ thủ công</h2>
        <p className="mt-1 text-xs text-[#65738c]">QR hoặc biển số lỗi, thanh toán lỗi, hỏng barie. Mọi thao tác được ghi nhật ký cổng.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Loại ngoại lệ">
          <select className={inputClass} value={type} onChange={(e) => setType(e.target.value as GateExceptionTypeEnum)}>
            {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <Field label="Hành động">
          <select className={inputClass} value={action} onChange={(e) => setAction(e.target.value as GateExceptionActionType)}>
            {ACTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <Field label="Biển số (tùy chọn)">
          <input className={inputClass} value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="51F-123.45" />
        </Field>
        <Field label="Mã booking (tùy chọn)">
          <input className={inputClass} value={bookingCode} onChange={(e) => setBookingCode(e.target.value)} placeholder="BK-..." />
        </Field>
      </div>
      <Field label="Lý do" required>
        <textarea className={inputClass} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <Button busy={busy} disabled={!reason.trim()} onClick={() => void submit()}>Ghi nhận ngoại lệ</Button>
      {result && <Banner tone="success" title={`Sự kiện #${result.eventId} · ${result.action} · ${result.status}`}>{result.auditNote}</Banner>}
      <div className="overflow-x-auto rounded-xl border border-[#e3e8f0]">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>{['#', 'Loại', 'Biển số', 'NV', 'Thời điểm'].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {!log.data?.length && (
              <tr><td colSpan={5} className="px-3 py-4 text-center text-slate-400">
                {log.error != null ? 'Không tải được nhật ký.' : log.loading ? 'Đang tải nhật ký...' : 'Chưa có ngoại lệ nào ở bãi này.'}
              </td></tr>
            )}
            {log.data?.map((ev) => (
              <tr key={ev.id}>
                <td className="px-3 py-2 font-mono text-slate-500">{ev.id}</td>
                <td className="px-3 py-2 font-semibold text-slate-700">{ev.eventType}</td>
                <td className="px-3 py-2 font-mono">{ev.plateDisplay ?? '—'}</td>
                <td className="px-3 py-2 font-mono">{ev.performedByUserId ?? '—'}</td>
                <td className="px-3 py-2 font-mono text-slate-500">{ictTime(ev.createdAtUtc)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
