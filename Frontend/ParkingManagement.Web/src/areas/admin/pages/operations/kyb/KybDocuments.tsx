import React from 'react';
import { tr } from '@/i18n';
import type { KybSitePhotoDto } from '@/types/adminKyb';
import { openAuthorizedFile, useAuthorizedFileUrl } from '@/utils/authorizedFile';
import { PinMap } from '@/components/PinMap';
import { AdminIcon } from '../../../components/AdminIcon';
import { ADMIN_ICONS } from '../../../components/adminIcons';
import { StatusIndicator } from '../../../components/StatusIndicator';
import { useAdminToast } from '../../../hooks/useAdminToast';
import { formatDateTimeIct, formatNumber } from '../../../utils/format';
import { fileNameFromUrl } from './kybFormat';

/** Cùng ngưỡng cảnh báo với ParkingService (KybApplication.PhotoGpsWarningMeters). */
export const PHOTO_GPS_WARNING_METERS = 500;

/** Tài liệu KYB nằm sau API cần đăng nhập: mở bằng blob ở tab mới (href thẳng bị 401). */
const useOpenDocument = () => {
  const toast = useAdminToast();
  return (url: string) =>
    openAuthorizedFile(url).catch(() =>
      toast.show({ type: 'error', title: tr('Could not open the document'), message: tr('Reload the page and try again.') })
    );
};

export const DocLink: React.FC<{ url: string | null }> = ({ url }) => {
  const open = useOpenDocument();
  if (!url) return <>—</>;
  return (
    <button
      type="button"
      onClick={() => open(url)}
      className="adm-type-link-default inline-flex cursor-pointer items-center gap-1 text-(--admin-brand-navy-900) hover:underline"
    >
      {fileNameFromUrl(url)}
      <AdminIcon icon={ADMIN_ICONS.external} />
    </button>
  );
};

/** Giấy tờ hồ sơ đối tác (Q7) – mở qua endpoint Admin của AdminService, tên hiển thị là tên tệp gốc. */
export const PartnerDocLink: React.FC<{ url: string; fileName: string }> = ({ url, fileName }) => {
  const open = useOpenDocument();
  return (
    <button
      type="button"
      onClick={() => open(url)}
      className="adm-type-link-default inline-flex cursor-pointer items-center gap-1 text-(--admin-brand-navy-900) hover:underline"
    >
      {fileName}
      <AdminIcon icon={ADMIN_ICONS.external} />
    </button>
  );
};

const isHeic = (url: string) => /\.hei[cf]$/i.test(url);

/**
 * Ảnh hiện trường kèm thông tin đọc từ EXIF – kiểu trang "thông tin ảnh" của điện thoại:
 * giờ chụp, thiết bị, tọa độ (mở bản đồ), khoảng cách tới tọa độ bãi.
 */
export const SitePhotoTile: React.FC<{ url: string; meta?: KybSitePhotoDto; lot?: { latitude: number; longitude: number } }> = ({
  url,
  meta,
  lot,
}) => {
  const open = useOpenDocument();
  const { src, failed } = useAuthorizedFileUrl(isHeic(url) ? null : url);
  const hasGps = meta?.latitude != null && meta.longitude != null;
  return (
    <div className="flex w-[200px] flex-col gap-1">
      <button type="button" onClick={() => open(url)} className="cursor-pointer text-left" title={tr('Open the original file')}>
        {src ? (
          <img src={src} alt={fileNameFromUrl(url)} className="h-28 w-[200px] border border-(--admin-border-default) bg-(--admin-surface-selected) object-cover" />
        ) : (
          <span className="adm-type-body-small flex h-28 w-[200px] items-center justify-center border border-(--admin-border-default) bg-(--admin-surface-selected) p-2 text-center text-(--admin-text-secondary)">
            {isHeic(url) ? tr('HEIC photo – click to download') : failed ? tr('Could not load') : tr('Loading…')}
          </span>
        )}
      </button>
      <span className="adm-type-body-small truncate text-(--admin-text-secondary)">{fileNameFromUrl(url)}</span>
      {hasGps && (
        <PinMap
          label={lot ? tr('Map: photo location (blue) and lot (red)') : tr('Map: photo location')}
          className="h-28 w-[200px] border border-(--admin-border-default)"
          points={[
            { lat: meta.latitude!, lng: meta.longitude!, color: '#2c5cf2' },
            ...(lot ? [{ lat: lot.latitude, lng: lot.longitude, color: '#d92d20' }] : []),
          ]}
        />
      )}
      {meta && (
        <dl className="adm-type-body-small m-0 grid grid-cols-[auto_1fr] gap-x-2 text-(--admin-text-secondary)">
          <dt>{tr('Taken')}</dt>
          <dd className="m-0 text-(--admin-text-primary)">{meta.takenAtUtc ? formatDateTimeIct(meta.takenAtUtc) : '—'}</dd>
          <dt>{tr('Device')}</dt>
          <dd className="m-0 truncate text-(--admin-text-primary)">{meta.device ?? '—'}</dd>
          <dt>{tr('Location')}</dt>
          <dd className="m-0">
            {hasGps ? (
              <a
                href={`https://www.openstreetmap.org/?mlat=${meta.latitude}&mlon=${meta.longitude}#map=18/${meta.latitude}/${meta.longitude}`}
                target="_blank"
                rel="noreferrer"
                className="adm-type-link-default text-(--admin-brand-navy-900) hover:underline"
              >
                {`${meta.latitude!.toFixed(5)}, ${meta.longitude!.toFixed(5)}`}
              </a>
            ) : (
              <StatusIndicator tone="warning" label={meta.readable ? tr('No GPS in photo') : tr('File not readable')} />
            )}
          </dd>
          {meta.distanceMeters !== null && (
            <>
              <dt>{tr('From lot')}</dt>
              <dd className="m-0">
                <StatusIndicator
                  tone={meta.distanceMeters > PHOTO_GPS_WARNING_METERS ? 'warning' : 'success'}
                  label={`${formatNumber(Math.round(meta.distanceMeters))} m`}
                />
              </dd>
            </>
          )}
        </dl>
      )}
    </div>
  );
};
