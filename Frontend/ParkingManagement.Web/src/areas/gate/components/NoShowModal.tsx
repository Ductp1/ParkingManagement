import { useState } from 'react';
import { gateApi, type NoShowCancelResultDto, type ShiftBookingItemDto } from '@/api/gateApi';
import { Button, Facts, Field, Modal, ModalActions, inputClass } from '@/features/shifts/ui';

interface Props {
  lotId: number;
  booking: ShiftBookingItemDto;
  minutesOverdue?: number;
  onClose: () => void;
  onDone: (result: NoShowCancelResultDto) => void;
  onError: (error: unknown) => void;
}

/** UI-32 (US-039): xác nhận hủy booking No-show sau 30 phút quá hạn check-in. */
export function NoShowModal({ lotId, booking, minutesOverdue, onClose, onDone, onError }: Props) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      onDone(await gateApi.cancelNoShow(booking.code, { parkingLotId: lotId, reason: reason.trim() || undefined }));
    } catch (error) {
      onClose();
      onError(error);
    }
  }

  return (
    <Modal title="Hủy booking No-show" busy={busy} onClose={onClose}
      subtitle="Booking chuyển sang NO-SHOW, nhả slot đã giữ và ghi nhật ký cổng kèm người thao tác và lý do.">
      <Facts items={[
        ['Mã booking', booking.code],
        ['Biển số', booking.plateDisplay],
        ['Slot giữ chỗ', booking.slotCode ?? '—'],
        ['Quá hạn', minutesOverdue == null ? '—' : `${minutesOverdue} phút`],
      ]} />
      <Field label="Lý do" hint='Bỏ trống thì hệ thống ghi "Khách không đến sau 30 phút".'>
        <textarea className={inputClass} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <ModalActions>
        <Button variant="secondary" disabled={busy} onClick={onClose}>Đóng (khách báo đang đến)</Button>
        <Button variant="danger" busy={busy} onClick={() => void confirm()}>Xác nhận hủy No-show</Button>
      </ModalActions>
    </Modal>
  );
}
