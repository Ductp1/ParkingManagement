import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { buttonClass } from './styles';

export type CardSide = 'idCardFront' | 'idCardBack';

const SIDE: Record<CardSide, { label: string; slug: string }> = {
  idCardFront: { label: 'mặt trước', slug: 'mat-truoc' },
  idCardBack: { label: 'mặt sau', slug: 'mat-sau' },
};

interface CardCameraProps {
  /** Các mặt cần chụp, theo thứ tự. */
  sides: CardSide[];
  /** Gọi khi người dùng bấm "Dùng ảnh này"; ảnh chưa rời máy cho tới lúc nộp hồ sơ. */
  onCapture: (side: CardSide, file: File) => void;
  onClose: () => void;
}

/**
 * Chụp CCCD ngay trên trang: xem trước camera → Chụp → Chụp lại / Dùng ảnh này, hết mặt này sang mặt kế.
 * Không mở được camera (từ chối quyền, trang http không phải localhost…) → nút chọn ảnh, trên điện thoại mở thẳng máy ảnh.
 */
function CardCamera({ sides, onCapture, onClose }: CardCameraProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const previewRef = useRef<HTMLImageElement>(null);
  const [index, setIndex] = useState(0);
  const [shot, setShot] = useState<File | null>(null);
  const [camera, setCamera] = useState<'starting' | 'ready' | 'failed'>('starting');
  const side = sides[index];
  const title = `Chụp CCCD – ${SIDE[side].label}${sides.length > 1 ? ` (${index + 1}/${sides.length})` : ''}`;

  useEffect(() => {
    const dialog = dialogRef.current;
    // jsdom chưa có showModal.
    if (typeof dialog?.showModal === 'function') dialog.showModal();
    else dialog?.setAttribute('open', '');
    let stopped = false;
    let stream: MediaStream | undefined;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } },
          audio: false,
        });
        const video = videoRef.current;
        if (stopped || !video) return stream.getTracks().forEach((t) => t.stop());
        video.srcObject = stream;
        await video.play();
        if (!stopped) setCamera('ready');
      } catch {
        if (!stopped) setCamera('failed');
      }
    })();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (!shot || typeof URL.createObjectURL !== 'function') return undefined;
    const url = URL.createObjectURL(shot);
    if (previewRef.current) previewRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [shot]);

  const take = () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => blob && setShot(new File([blob], `cccd-${SIDE[side].slug}-${Date.now()}.jpg`, { type: 'image/jpeg' })),
      'image/jpeg',
      0.92
    );
  };

  const use = () => {
    if (!shot) return;
    onCapture(side, shot);
    setShot(null);
    if (index + 1 < sides.length) setIndex(index + 1);
    else onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="pr-camera-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(640px,calc(100vw-2rem))] rounded-xl border border-(--public-border) bg-(--admin-surface-card) p-4 text-(--admin-text-primary) backdrop:bg-black/60"
    >
      <h2 id="pr-camera-title" className="text-sm font-semibold" aria-live="polite">
        {title}
      </h2>
      <p className="mt-1 text-xs text-(--admin-text-secondary)">
        Đưa thẻ sát camera cho gần kín khung, đủ sáng, không lóa. Ảnh chỉ gửi đi khi Bạn nộp hồ sơ.
      </p>
      <div className="mt-3 overflow-hidden rounded-lg bg-black">
        {/* Video giữ nguyên khi xem ảnh vừa chụp để không phải mở lại camera. Không lật gương: chữ trên thẻ đọc đúng chiều. */}
        <video ref={videoRef} muted playsInline aria-label="Camera" className={`aspect-video w-full object-contain ${shot || camera === 'failed' ? 'hidden' : ''}`} />
        {shot && <img ref={previewRef} alt={`Ảnh vừa chụp ${SIDE[side].label}`} className="aspect-video w-full object-contain" />}
      </div>
      {camera === 'failed' && !shot && (
        <p role="alert" className="mt-2 text-xs text-(--admin-status-danger)">
          Không mở được camera. Cho phép quyền camera trong trình duyệt, hoặc chọn ảnh bên dưới.
        </p>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className={`${buttonClass('ghost')} mr-auto`} onClick={onClose}>
          Đóng
        </button>
        {shot ? (
          <>
            <button type="button" className={buttonClass('secondary')} onClick={() => setShot(null)}>
              Chụp lại
            </button>
            <button type="button" className={buttonClass('primary')} onClick={use}>
              Dùng ảnh này
            </button>
          </>
        ) : camera === 'failed' ? (
          <label className={`${buttonClass('secondary')} cursor-pointer`}>
            Chọn hoặc chụp ảnh
            <input
              type="file"
              accept="image/jpeg,image/png"
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                e.target.value = '';
                if (picked) setShot(picked);
              }}
            />
          </label>
        ) : (
          <button type="button" className={buttonClass('primary')} disabled={camera !== 'ready'} onClick={take}>
            <Camera size={16} aria-hidden="true" />
            {camera === 'ready' ? 'Chụp' : 'Đang mở camera…'}
          </button>
        )}
      </div>
    </dialog>
  );
}

/** `open(['idCardFront', 'idCardBack'])` chụp lần lượt hai mặt; đặt `dialog` ở đâu đó trong trang. */
export function useCardCamera(onCapture: (side: CardSide, file: File) => void) {
  const [sides, setSides] = useState<CardSide[] | null>(null);
  return {
    open: setSides,
    dialog: sides && <CardCamera sides={sides} onCapture={onCapture} onClose={() => setSides(null)} />,
  };
}
