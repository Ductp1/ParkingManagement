import React from 'react';
import { tr } from '@/i18n';
import { PersonName } from '../../../components/Names';
import { useParams } from 'react-router-dom';
import { adminOperationsApi } from '@/api/adminOperationsApi';
import { BookingStatus } from '@/types/adminEnums';
import type { AdminBookingDetailDto } from '@/types/adminOperations';
import { AdminTitleBar } from '../../../layout/AdminTitleBar';
import { DetailColumns, QueryState } from '../../../components/PageLayout';
import { Panel } from '../../../components/Panel';
import { DetailList, DetailRow } from '../../../components/DetailRow';
import { Timeline, type TimelineEntry } from '../../../components/Timeline';
import { CellAmount, CellMono, CellMuted, CellStatus, CellText, DataTable } from '../../../components/DataTable';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { useAdminBreadcrumb } from '../../../hooks/useAdminBreadcrumb';
import { humanizeEnum } from '../../../utils/enumLabels';
import { formatDateTimeIct, formatShortDateTime, formatVnd, orEmpty } from '../../../utils/format';

const timeline = (b: AdminBookingDetailDto): TimelineEntry[] =>
  b.history.map((h, i) => ({
    key: `${i}-${h.toStatus}`,
    title: humanizeEnum(h.toStatus),
    meta: [formatDateTimeIct(h.atUtc), h.reason].filter(Boolean).join(' · '),
    state:
      i < b.history.length - 1
        ? 'done'
        : ([BookingStatus.Cancelled, BookingStatus.CancelledNoRefund, BookingStatus.NoShow, BookingStatus.Rejected, BookingStatus.Expired] as string[]).includes(h.toStatus)
          ? 'danger'
          : 'current',
  }));

/** Operations / Bookings / Detail (GET /api/v1/bookings/{code}). */
export const BookingDetailPage: React.FC = () => {
  const { code = '' } = useParams();
  const query = useAdminQuery(code ? () => adminOperationsApi.getBooking(code) : null, [code]);
  const booking = query.data;
  const bookingId = booking?.id ?? null;
  const payments = useAdminQuery(bookingId ? () => adminOperationsApi.getBookingPayments(bookingId) : null, [bookingId], (d) => d.length === 0);
  useAdminBreadcrumb(code || null);

  if (!booking) {
    return (
      <>
        <AdminTitleBar title={tr('Booking')} />
        <QueryState
          status={query.status}
          error={query.error}
          onRetry={query.refetch}
          bare={false}
          copy={{ emptyTitle: tr('Booking not found'), emptyMessage: tr('Check the booking code.'), errorTitle: tr('Could not load the booking'), service: 'BookingService' }}
        />
      </>
    );
  }

  const snap = booking.priceSnapshot;
  return (
    <>
      <AdminTitleBar
        title={booking.code}
        subtitle={tr('Status: {0} · {1} · {2}', humanizeEnum(booking.status), booking.parkingLotName, booking.plateNumber)}
      />
      <DetailColumns
        main={
          <>
            <Panel title={tr('Booking')}>
              <DetailList>
                <DetailRow label={tr('Code')}>{booking.code}</DetailRow>
                <DetailRow label={tr('Driver')}>
                  <PersonName id={booking.userId} />
                </DetailRow>
                <DetailRow label={tr('Vehicle')}>
                  {booking.plateNumber} · {humanizeEnum(booking.vehicleType)}
                </DetailRow>
                <DetailRow label={tr('Lot')}>
                  {[booking.parkingLotName, booking.slotCode ? tr('Slot {0}', booking.slotCode) : null].filter(Boolean).join(' · ')}
                </DetailRow>
                <DetailRow label={tr('Period')}>
                  {formatDateTimeIct(booking.startAtUtc)} → {formatDateTimeIct(booking.endAtUtc)}
                </DetailRow>
                <DetailRow label={tr('Hold expires')}>{formatDateTimeIct(booking.holdExpiresAtUtc)}</DetailRow>
                <DetailRow label={tr('QR token')}>{booking.qrToken ? tr('•••• (issued)') : '—'}</DetailRow>
              </DetailList>
            </Panel>
            <Panel title={tr('Amounts & price lock')} description={tr('Price locked when the booking was made')}>
              <DetailList>
                <DetailRow label={tr('Base amount')}>{formatVnd(snap?.baseAmount)}</DetailRow>
                <DetailRow label={tr('Surcharge')}>{formatVnd(snap?.surchargeAmount)}</DetailRow>
                <DetailRow label={tr('Discount')}>
                  {formatVnd(booking.discountAmount)}{' '}{tr('· promotion')}{' '}{orEmpty(booking.promotionCode)}
                </DetailRow>
                <DetailRow label={tr('Final / total')}>{formatVnd(booking.totalAmount)}</DetailRow>
                <DetailRow label={tr('Paid')}>{formatVnd(booking.paidAmount)}</DetailRow>
                <DetailRow label={tr('Billing grace period')}>{snap ? tr('{0} min', snap.billingGracePeriodMinutes) : '—'}</DetailRow>
                              </DetailList>
            </Panel>
            <Panel title={tr('Payments')} padded={false}>
              {payments.status === 'ready' && payments.data ? (
                <DataTable
                  bare
                  rows={payments.data}
                  rowKey={(r) => r.id}
                  columns={[
                    { key: 'code', header: tr('Payment'), render: (r) => <CellMono>{r.code}</CellMono> },
                    { key: 'method', header: tr('Method'), render: (r) => <CellText>{humanizeEnum(r.method)}</CellText> },
                    { key: 'amount', header: tr('Amount'), render: (r) => <CellAmount>{formatVnd(r.amount)}</CellAmount> },
                    { key: 'refunded', header: tr('Refunded'), render: (r) => <CellAmount>{formatVnd(r.refundedAmount)}</CellAmount> },
                    { key: 'status', header: tr('Status'), render: (r) => <CellStatus value={r.status} /> },
                    { key: 'paid', header: tr('Paid at'), render: (r) => <CellMuted>{formatShortDateTime(r.paidAtUtc)}</CellMuted> },
                  ]}
                />
              ) : (
                <QueryState
                  status={payments.status}
                  error={payments.error}
                  onRetry={payments.refetch}
                  copy={{ emptyTitle: tr('No payments'), emptyMessage: tr('No payment attempts for this booking.'), errorTitle: tr('Could not load payments'), service: 'PaymentService' }}
                />
              )}
            </Panel>
          </>
        }
        side={
          <Panel title={tr('Status timeline')}>
            {booking.history.length > 0 ? <Timeline entries={timeline(booking)} /> : <p className="adm-type-body-regular-12 m-0">—</p>}
          </Panel>
        }
      />
    </>
  );
};
