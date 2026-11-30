import { apiClient } from './client';

/** Loại tài liệu KYB – BE bắt buộc (thiếu → 400) vì luật định dạng / dung lượng khác nhau theo loại. */
export type KybDocumentType = 'BusinessLicense' | 'FireSafetyCertificate' | 'SitePhoto' | 'SurveyReport';

export interface UploadedDocumentInfo {
  url: string;
  fileName: string;
  fileSizeFormatted: string;
  mimeType: string;
  /** Ảnh hiện trường: vị trí đọc từ EXIF (null khi ảnh không có vị trí). */
  photoLatitude: number | null;
  photoLongitude: number | null;
}

export type KybDocumentKind = 'BusinessLicense' | 'FireSafetyCertificate' | 'SitePhoto';

/**
 * Định dạng dung lượng byte sang KB / MB dễ đọc
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Service xử lý tải tệp tài liệu thực tế từ máy tính (US-054).
 * Gửi multipart/form-data kèm documentType và ownerProfileId đến Backend ParkingService.
 * Nếu offline/dev không kết nối được server, sinh đường dẫn URL ngắn an toàn (< 512 ký tự)
 * để không làm lỗi database PostgreSQL.
 */
export const fileUploadApi = {
  uploadKybDocument: async (
    file: File,
    lotId: number,
    documentType: KybDocumentType,
    ownerProfileId?: number
  ): Promise<UploadedDocumentInfo> => {
    // 1. Kiểm tra kích thước tệp: ảnh hiện trường 5 MB, giấy tờ 10 MB (cùng giới hạn UploadKybDocumentUseCase)
    const maxSizeBytes = (documentType === 'SitePhoto' ? 5 : 10) * 1024 * 1024;
    if (file.size > maxSizeBytes) {
      throw new Error(`Dung lượng tệp (${formatFileSize(file.size)}) vượt quá giới hạn ${maxSizeBytes / (1024 * 1024)} MB cho phép.`);
    }

    // 2. Upload multipart lên ParkingService. BE trả { fileId, documentUrl, originalFileName, sizeBytes, contentType }
    //    (UploadKybDocumentUseCase). Không còn fallback đọc file thành data URL: chuỗi base64 dài hàng triệu ký tự
    //    làm BusinessLicenseUrl / FireSafetyCertificateUrl (varchar 512) tràn → nộp hồ sơ lỗi 500 (US-054).
    const formData = new FormData();
    formData.append('file', file);
    formData.append('lotId', lotId.toString());

    const params: Record<string, string | number> = { documentType };
    if (ownerProfileId) params.ownerProfileId = ownerProfileId;

    const res = await apiClient.post<{
      documentUrl?: string;
      url?: string;
      contentType?: string;
      photoLatitude?: number | null;
      photoLongitude?: number | null;
    }>(
      `/api/v1/parking-lots/${lotId}/kyb/documents/upload`,
      formData,
      {
        params,
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      }
    );

    const url = res.data?.documentUrl ?? res.data?.url;
    if (!url) {
      throw new Error('Máy chủ không trả về đường dẫn tài liệu. Vui lòng tải lại tệp.');
    }
    return {
      url,
      fileName: file.name,
      fileSizeFormatted: formatFileSize(file.size),
      mimeType: res.data?.contentType ?? file.type,
      photoLatitude: res.data?.photoLatitude ?? null,
      photoLongitude: res.data?.photoLongitude ?? null,
    };
  },
};
