/** Nhật ký hiển thị bằng lời: mã hành động / đối tượng / service của backend → chữ người dùng hiểu. */
import { SETTING_CATALOG, FEATURE_CATALOG } from './settingsCatalog';
import { tr } from '@/i18n';

export const ACTION_LABELS: Record<string, string> = {
  'Settlement.Generated': tr('Created a settlement'),
  'Settlement.Regenerated': tr('Recalculated a settlement'),
  'Settlement.Submitted': tr('Sent a settlement for review'),
  'Settlement.Approved': tr('Approved a settlement'),
  'Settlement.Rejected': tr('Rejected a settlement'),
  'Settlement.Paid': tr('Marked a settlement as paid'),
  'FinancialAdjustment.Created': tr('Created an adjustment'),
  'FinancialAdjustment.Approved': tr('Approved an adjustment'),
  'FinancialAdjustment.Rejected': tr('Rejected an adjustment'),
  'KybApplication.Submitted': tr('Submitted business verification'),
  'KybApplication.ReviewStarted': tr('Started reviewing business verification'),
  'KybApplication.InfoRequested': tr('Asked for more verification information'),
  'KybApplication.FieldSurveyScheduled': tr('Scheduled a site visit'),
  'KybApplication.FieldSurveyCompleted': tr('Recorded a site visit'),
  'KybApplication.Approved': tr('Approved business verification'),
  'KybApplication.LotActivated': tr('Opened a parking lot'),
  'KybApplication.Rejected': tr('Rejected business verification'),
  'KybApplication.RejectedByBan': tr('Rejected verification because the owner was banned'),
  'ParkingLot.MisdeclarationWarned': tr('Warned about a false declaration'),
  'ParkingLot.MisdeclarationSuspended': tr('Suspended a lot for a false declaration'),
  'ParkingLot.MisdeclarationResolved': tr('Closed a false declaration case'),
  'ParkingLot.Reinstated': tr('Reopened a parking lot'),
  'ParkingLot.OwnerBanned': tr('Banned a lot owner'),
  ReviewHidden: tr('Hid a review'),
  ReviewReportDismissed: tr('Dismissed a review report'),
  DisputeRuled: tr('Decided a dispute'),
  DisputeRefundOverride: tr('Changed a dispute refund'),
  'PartnerApplication.Submitted': tr('Submitted a partner application'),
  'PartnerApplication.CreatedByAdmin': tr('Created a partner application'),
  'PartnerApplication.ReviewStarted': tr('Started reviewing a partner application'),
  'PartnerApplication.InfoRequested': tr('Asked the applicant for more information'),
  'PartnerApplication.InfoRequestResent': tr('Sent the information request again'),
  'PartnerApplication.InfoRequestEmailQueued': tr('Queued the information request email'),
  'PartnerApplication.InfoRequestEmailFailed': tr('Information request email failed'),
  'PartnerApplication.InfoProvided': tr('Applicant added information'),
  'PartnerApplication.EditLinkIssued': tr('Issued an edit link'),
  'PartnerApplication.Rejected': tr('Rejected a partner application'),
  'PartnerApplication.Cancelled': tr('Cancelled a partner application'),
  'PartnerApplication.AccountIssued': tr('Created the owner account'),
  'PartnerApplication.ActivationResent': tr('Sent the activation email again'),
  'PartnerApplication.Activated': tr('Owner activated the account'),
  'PartnerApplication.OwnerAccountDiscarded': tr('Discarded the owner account'),
  'PartnerApplication.OwnerCleanupFailed': tr('Owner account cleanup failed'),
  'ContractTemplate.Created': tr('Created a contract template'),
  'ContractTemplate.Imported': tr('Imported a contract template'),
  'ContractTemplate.DraftUpdated': tr('Edited a contract template draft'),
  'ContractTemplate.Renamed': tr('Renamed a contract template'),
  'ContractTemplate.Activated': tr('Activated a contract template'),
  'ContractTemplate.Retired': tr('Retired a contract template'),
  'ContractTemplate.ConvertedToForm': tr('Converted a contract template to a form'),
  'ContractTemplate.DraftDiscarded': tr('Discarded a contract template draft'),
  'LotContract.Created': tr('Drafted a lot contract'),
  'LotContract.Revised': tr('Revised a lot contract'),
  'LotContract.Signed': tr('Recorded a signed lot contract'),
  'LotContract.KybApproved': tr('Approved a lot with its signed contract'),
  'LotContract.Cancelled': tr('Cancelled a lot contract'),
  LotDecorationAdded: tr('Added a layout decoration'),
  LotDecorationMoved: tr('Moved a layout decoration'),
  LotDecorationRemoved: tr('Removed a layout decoration'),
  'User.Suspended': tr('Suspended an account'),
  'User.Reactivated': tr('Reactivated an account'),
  'User.Deleted': tr('Deleted an account'),
  'Owner.Locked': tr('Locked a lot owner'),
  'Owner.Unlocked': tr('Unlocked a lot owner'),
  'Sanction.Issued': tr('Issued a sanction'),
  'Sanction.Revoked': tr('Revoked a sanction'),
  'Sanction.Expired': tr('A sanction expired'),
  'Sanction.SyncRetried': tr('Retried applying a sanction'),
  'SystemConfig.ChangeScheduled': tr('Scheduled a setting change'),
  'SystemConfig.ChangeCancelled': tr('Cancelled a setting change'),
  'FeatureFlag.Updated': tr('Turned a feature on or off'),
  'Kyb.Approved': tr('Approved business verification'),
  'RateCard.Created': tr('Created a price list'),
};

/** Mã chưa có trong bảng: tách chữ cho đọc được, không bịa nghĩa. */
export const humanizeCode = (code: string): string => {
  const words = code.replace(/[._]/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const actionLabel = (action: string): string => ACTION_LABELS[action] ?? humanizeCode(action);

const ENTITY_LABELS: Record<string, string> = {
  Settlement: tr('Settlement'),
  FinancialAdjustment: tr('Adjustment'),
  KybApplication: tr('Business verification'),
  ParkingLot: tr('Parking lot'),
  Review: tr('Review'),
  Complaint: tr('Dispute'),
  PartnerApplication: tr('Partner application'),
  ContractTemplate: tr('Contract template'),
  LotContract: tr('Lot contract'),
  LotDecoration: tr('Layout decoration'),
  User: tr('User account'),
  OwnerProfile: tr('Lot owner'),
  Sanction: tr('Sanction'),
  SystemConfig: tr('System setting'),
  FeatureFlag: tr('Feature'),
  RateCard: tr('Price list'),
  DataSubjectRequest: tr('Data request'),
};

export const entityLabel = (entityName: string): string => ENTITY_LABELS[entityName] ?? humanizeCode(entityName);

/** Mã nghiệp vụ người dùng cũng thấy ở nơi khác (STL-…, HD-SP-…, PA-…) thì giữ; số ID nội bộ thì ẩn. */
const BUSINESS_CODE = /^[A-Z]{2,}(-[A-Z0-9]+)+$/;

export const auditObjectText = (entityName: string, entityId: string | null): string => {
  const label = entityLabel(entityName);
  if (!entityId) return label;
  const named =
    entityName === 'SystemConfig' ? SETTING_CATALOG[entityId]?.name : entityName === 'FeatureFlag' ? FEATURE_CATALOG[entityId]?.name : undefined;
  if (named) return `${label}: ${named}`;
  return BUSINESS_CODE.test(entityId) ? `${label} ${entityId}` : label;
};

const SERVICE_LABELS: Record<string, string> = {
  AdminService: tr('Administration'),
  PaymentService: tr('Payments'),
  ParkingService: tr('Parking lots'),
  SupportService: tr('Support'),
  UserService: tr('Accounts'),
  BookingService: tr('Bookings'),
  GateService: tr('Gate'),
  NotificationService: tr('Notifications'),
};

export const areaLabel = (service: string): string => SERVICE_LABELS[service] ?? humanizeCode(service);
