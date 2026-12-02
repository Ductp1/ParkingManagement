import React, { useState } from 'react';
import { tr } from '@/i18n';
import { adminOperationsApi } from '@/api/adminOperationsApi';
import { AdminButton } from '../../../components/AdminButton';
import { ActionDialog } from '../../../components/ActionDialog';
import { useAdminToast } from '../../../hooks/useAdminToast';

interface EmergencyControlsProps {
  lotId: number;
  lotName: string;
  /** Cờ dừng khẩn cấp hiện tại của bãi (không suy từ trạng thái Suspended: bãi bị chế tài cũng Suspended). */
  stopped: boolean;
  onDone: () => void;
}

/** US-069: đóng / mở bãi khẩn cấp qua ParkingService (khách bị ảnh hưởng nhận thông báo US-086). */
export const EmergencyControls: React.FC<EmergencyControlsProps> = ({ lotId, lotName, stopped, onDone }) => {
  const toast = useAdminToast();
  const [open, setOpen] = useState(false);

  const submit = async (reason: string) => {
    if (stopped) {
      await adminOperationsApi.emergencyResumeLot(lotId, reason);
      toast.show({ type: 'success', title: tr('Lot resumed'), message: tr('Bookings and check-ins work normally again.') });
    } else {
      const result = await adminOperationsApi.emergencyStopLot(lotId, reason);
      toast.show({
        type: 'success',
        title: tr('Lot stopped'),
        message: tr('{0} affected bookings. Drivers are notified in the app, by push and by email.', result.affectedBookings),
      });
    }
    onDone();
  };

  return (
    <>
      <AdminButton variant="onNavy" onClick={() => setOpen(true)}>
        {stopped ? tr('Resume operations') : tr('Emergency stop')}
      </AdminButton>
      <ActionDialog
        open={open}
        title={stopped ? tr('Resume operations at {0}?', lotName) : tr('Emergency stop of {0}?', lotName)}
        description={
          stopped
            ? tr('The lot accepts bookings and check-ins again.')
            : tr('New bookings and check-ins are blocked immediately. Vehicles already inside can leave.')
        }
        confirmLabel={stopped ? tr('Resume operations') : tr('Stop the lot')}
        destructive={!stopped}
        field={{ label: tr('Reason'), required: true, requiredMessage: tr('A reason is required.'), minLength: 5, maxLength: 500 }}
        onClose={() => setOpen(false)}
        onSubmit={submit}
      />
    </>
  );
};
