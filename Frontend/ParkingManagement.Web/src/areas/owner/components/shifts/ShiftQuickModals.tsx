import { useState, type FormEvent } from 'react';
import { shiftApi, type ShiftTemplate, type ShiftView } from '@/api/shiftApi';
import { CLOSED_REASON_LABEL, STATUS_LABEL, addDays, dateTime, errorText, fullDate, ictDate, ictTime, nextTimeUtc, timeRange, weekLabel } from '@/features/shifts/format';
import { Banner, Button, Facts, Field, Modal, ModalActions, inputClass } from '@/features/shifts/ui';
import type { StaffOption } from './ShiftEditorModal';

/** Máy chủ từ chối ca ngắn hơn 15 phút. */
const MIN_SHIFT_MS = 15 * 60 * 1000;
const OTHER = 'other';

/** Figma Owner 15 – ca bắt đầu ngay, trực tới giờ kết thúc của một mẫu ca đã lưu; staff[0] là chủ bãi (tự trực). */
export function AdHocShiftModal({ lotId, lotName, staff, templates, onClose, onSaved }:
  { lotId: number; lotName: string; staff: StaffOption[]; templates: ShiftTemplate[]; onClose: () => void; onSaved: (message: string) => void }) {
  const [staffId, setStaffId] = useState(staff[0]?.id ?? 0);
  const [now] = useState(() => Date.now());
  const ends = templates
    .filter((t) => t.isActive)
    .map((t) => ({ template: t, endUtc: nextTimeUtc(t.endTime, now) }))
    .sort((a, b) => a.endUtc.localeCompare(b.endUtc));
  const usable = (endUtc: string) => new Date(endUtc).getTime() - now >= MIN_SHIFT_MS;
  const [picked, setPicked] = useState<string | null>(null);
  const choice = picked ?? String(ends.find((e) => usable(e.endUtc))?.template.id ?? OTHER);
  const template = ends.find((e) => String(e.template.id) === choice)?.template;
  const [otherTime, setOtherTime] = useState('');
  const [cashOverride, setCashOverride] = useState<boolean | null>(null);
  const cashHolder = cashOverride ?? template?.isCashHolder ?? true;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const time = template?.endTime ?? otherTime;
    if (!time) { setError('Hãy chọn giờ kết thúc ca.'); return; }
    const startedAt = Date.now();
    const endUtc = nextTimeUtc(time, startedAt);
    if (new Date(endUtc).getTime() - startedAt < MIN_SHIFT_MS) { setError('Ca phải dài ít nhất 15 phút – chọn giờ kết thúc muộn hơn.'); return; }
    setBusy(true);
    setError('');
    try {
      await shiftApi.create(lotId, [{ staffUserId: staffId, startUtc: new Date(startedAt).toISOString(), endUtc, isCashHolder: cashHolder, templateId: template?.id ?? null }]);
      onSaved('Đã tạo ca nhanh. Người trực cần bấm “Bắt đầu ca” trước khi vận hành.');
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Modal title="Tạo ca nhanh" subtitle="Ca bắt đầu ngay. Người trực vẫn cần bấm Bắt đầu ca trước khi vận hành." busy={busy} onClose={onClose}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {error && <Banner tone="danger" title="Chưa tạo được ca">{error}</Banner>}
        <Field label="Bãi đỗ"><input className={inputClass} value={lotName} disabled readOnly /></Field>
        <Field label="Người trực" required>
          <select className={inputClass} value={staffId} disabled={busy} onChange={(e) => setStaffId(Number(e.target.value))}>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Trực đến" required>
          <select className={inputClass} value={choice} disabled={busy} onChange={(e) => { setPicked(e.target.value); setCashOverride(null); }}>
            {ends.map(({ template: t, endUtc }) => (
              <option key={t.id} value={t.id} disabled={!usable(endUtc)}>
                {`${ictTime(endUtc)}${ictDate(endUtc) === ictDate(now) ? '' : ' ngày mai'} · ${t.name} (${t.startTime.slice(0, 5)}–${t.endTime.slice(0, 5)})${usable(endUtc) ? '' : ' – còn dưới 15 phút'}`}
              </option>
            ))}
            <option value={OTHER}>Giờ khác…</option>
          </select>
        </Field>
        {choice === OTHER && (
          <Field label="Giờ kết thúc" required>
            <input type="time" className={inputClass} value={otherTime} disabled={busy} onChange={(e) => setOtherTime(e.target.value)} />
          </Field>
        )}
        <label className="flex items-center gap-2.5 text-[13px] font-semibold text-[#10172a]">
          <input type="checkbox" className="size-4 accent-[#2c5cf2]" checked={cashHolder} disabled={busy} onChange={(e) => setCashOverride(e.target.checked)} />
          Giữ két
        </label>
        <Banner tone="info" title="Chủ bãi có thể tự trực">Bạn chỉ được vận hành bãi thuộc quyền quản lý của mình và cần có ca đang hoạt động.</Banner>
        <ModalActions>
          <Button variant="secondary" disabled={busy} onClick={onClose}>Hủy</Button>
          <Button type="submit" busy={busy}>Tạo ca nhanh</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

/** Figma Owner 14. */
export function CopyWeekModal({ lotId, lotName, weekStart, weeks, onClose, onCopied }: {
  lotId: number; lotName: string; weekStart: string; weeks: string[]; onClose: () => void;
  onCopied: (result: { created: number; skipped: string[] }, toWeek: string) => void;
}) {
  const [from, setFrom] = useState(addDays(weekStart, -7));
  const [to, setTo] = useState(weekStart);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const options = [...new Set([...weeks, from, to])].sort();

  async function copy() {
    if (from === to) { setError('Tuần đích phải khác tuần nguồn.'); return; }
    setBusy(true);
    setError('');
    try {
      onCopied(await shiftApi.copyWeek(lotId, from, to), to);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Modal title="Sao chép tuần trước" subtitle={`Sao chép các ca và phân công tại ${lotName}.`} busy={busy} onClose={onClose}>
      {error && <Banner tone="danger" title="Chưa sao chép được lịch">{error}</Banner>}
      <Field label="Từ tuần" required>
        <select className={inputClass} value={from} disabled={busy} onChange={(e) => setFrom(e.target.value)}>
          {options.map((w) => <option key={w} value={w}>{weekLabel(w)}</option>)}
        </select>
      </Field>
      <Field label="Sang tuần" required>
        <select className={inputClass} value={to} disabled={busy} onChange={(e) => setTo(e.target.value)}>
          {options.map((w) => <option key={w} value={w}>{weekLabel(w)}</option>)}
        </select>
      </Field>
      <Banner tone="info" title="Kiểm tra nhân viên và trùng giờ">Hệ thống kiểm lại phân công tại bãi và ca của từng người trước khi lưu.</Banner>
      <ModalActions>
        <Button variant="secondary" disabled={busy} onClick={onClose}>Hủy</Button>
        <Button busy={busy} onClick={() => void copy()}>Sao chép lịch</Button>
      </ModalActions>
    </Modal>
  );
}

/** Figma Owner 17 – ca đã bắt đầu / đã đóng chỉ xem. */
export function ShiftDetailModal({ shift, who, onClose }: { shift: ShiftView; who: string; onClose: () => void }) {
  return (
    <Modal title="Ca đã bắt đầu" onClose={onClose}
      subtitle={`${who} · ${fullDate(ictDate(shift.scheduledStartUtc))} · ${timeRange(shift.scheduledStartUtc, shift.scheduledEndUtc)}`}>
      <Banner tone="warning" title="Không thể sửa hoặc xóa ca này">
        Chỉ ca chưa bắt đầu mới thay đổi được. Tiền mặt và bàn giao xem tại tab “Bàn giao & Đối soát”.
      </Banner>
      <Facts items={[
        ['Trạng thái', STATUS_LABEL[shift.status]],
        ['Bắt đầu thực tế', shift.startedAtUtc ? dateTime(shift.startedAtUtc) : '—'],
        ['Kết thúc thực tế', shift.endedAtUtc ? dateTime(shift.endedAtUtc) : '—'],
        ['Giữ két', shift.isCashHolder ? 'Có' : 'Không'],
        ['Lý do đóng', shift.closedReason ? CLOSED_REASON_LABEL[shift.closedReason] : '—'],
      ]} />
      <ModalActions><Button variant="secondary" onClick={onClose}>Đóng</Button></ModalActions>
    </Modal>
  );
}
