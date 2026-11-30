/** Q7: giấy tờ đã nộp khi đăng ký đối tác, dùng lại cho KYB từng bãi (AdminService OwnerPartnerDocumentsDto). */
export interface PartnerDocumentDto {
  id: number;
  documentType: 'BusinessLicense' | 'IdCardFront' | 'IdCardBack' | 'LotLegalProof' | string;
  originalFileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAtUtc: string;
}

export interface OwnerPartnerDocumentsDto {
  applicationId: number;
  applicationCode: string;
  businessName: string;
  primaryLotAddress: string;
  businessAddress?: string | null;
  submittedAtUtc: string;
  documents: PartnerDocumentDto[];
}
