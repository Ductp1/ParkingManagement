import { useState } from 'react';
import { gateApi, type OverrideSlotStatusRequestDto, type OverrideSlotStatusResultDto } from '@/api/gateApi';
import { ownerStructureApi } from '@/api/ownerStructureApi';
import { Banner, Button, Field, LinkButton, cardClass, inputClass, useLoad } from '@/features/shifts/ui';

// Reserved do hệ thống booking quản lý nên không cho đặt tay.
const STATES: Array<[OverrideSlotStatusRequestDto['newState'], string]> = [
  ['Available', 'Trống'], ['Occupied', 'Đang đỗ'], ['Maintenance', 'Bảo trì'],
];

interface Props {
  lotId: number;
  onOverridden: (result: OverrideSlotStatusResultDto) => void;
  onError: (error: unknown) => void;
}

/** UI-33 (US-049): nhân viên ghi đè trạng thái slot khi cảm biến hỏng hoặc sai lệch. */
export function SlotOverridePanel({ lotId, onOverridden, onError }: Props) {
  const slots = useLoad(`slots:${lotId}`, async () => {
    const hierarchy = await ownerStructureApi.getHierarchy(lotId);
    return (hierarchy.zones ?? []).flatMap((zone) => (zone.floors ?? []).flatMap((floor) =>
      (floor.slots ?? []).map((slot) => ({ ...slot, floorLabel: `${zone.name} · ${floor.name}` }))));
  });
  const [picked, setPicked] = useState('');
  const [newState, setNewState] = useState<OverrideSlotStatusRequestDto['newState']>('Occupied');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<OverrideSlotStatusResultDto | null>(null);
  const slot = slots.data?.find((s) => String(s.id) === picked) ?? slots.data?.[0];

  async function submit() {
    if (!slot) return;
    setBusy(true);
    try {
      const done = await gateApi.overrideSlot(slot.id, { parkingLotId: lotId, newState, reason: reason.trim() });
      setResult(done);
      setReason('');
      slots.reload();
      onOverridden(done);
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${cardClass} flex flex-col gap-3`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Ghi đè trạng thái slot</h2>
          <p className="mt-1 text-xs text-[#65738c]">Dùng khi cảm biến hỏng hoặc trạng thái lệch thực tế.</p>
        </div>
        <LinkButton onClick={slots.reload}>Tải lại slot</LinkButton>
      </div>
      <Field label={`Slot (${slots.data?.length ?? 0} ô)`}
        hint={slot ? `Hiện tại: ${slot.state}${slot.isActive ? '' : ' · ngừng hoạt động'}` : undefined}>
        <select className={inputClass} value={slot ? String(slot.id) : ''} onChange={(e) => setPicked(e.target.value)}>
          {!slot && <option value="">{slots.loading ? 'Đang tải slot...' : slots.error != null ? 'Không tải được danh sách slot' : 'Bãi chưa có slot'}</option>}
          {slots.data?.map((s) => <option key={s.id} value={String(s.id)}>{s.code} · {s.floorLabel} · {s.state}</option>)}
        </select>
      </Field>
      <Field label="Trạng thái mới">
        <select className={inputClass} value={newState} onChange={(e) => setNewState(e.target.value as OverrideSlotStatusRequestDto['newState'])}>
          {STATES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </Field>
      <Field label="Lý do" required>
        <textarea className={inputClass} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <Button busy={busy} disabled={!slot || !reason.trim()} onClick={() => void submit()}>Xác nhận ghi đè</Button>
      {result && <Banner tone="success" title={`Slot ${result.slotCode}: ${result.fromState} → ${result.toState}`}>{result.auditNote}</Banner>}
    </section>
  );
}
