using AdminService.Application.Features;
using AdminService.Application.Features.AuditLogs;
using AdminService.Application.Features.Commission;
using AdminService.Application.Features.ContractTemplates;
using AdminService.Application.Features.Dashboard;
using AdminService.Application.Features.LotContracts;
using AdminService.Application.Features.Notifications;
using AdminService.Application.Features.Owners;
using AdminService.Application.Features.PartnerOnboarding;
using AdminService.Application.Features.RiskFlags;
using AdminService.Application.Features.Sanctions;
using AdminService.Application.Features.Settings;
using AdminService.Application.Features.Users;
using Microsoft.Extensions.DependencyInjection;

namespace AdminService.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddAdminApplication(this IServiceCollection services)
    {
        services.AddScoped<IGetPlatformSettingsUseCase, GetPlatformSettingsUseCase>();
        // US-081: Admin Dashboard – tổng quan toàn sàn
        services.AddScoped<IGetDashboardOverviewUseCase, GetDashboardOverviewUseCase>();
        // US-079: tỷ lệ hoa hồng – giải cho PaymentService (nội bộ) + danh sách cho Admin portal
        services.AddScoped<IResolveCommissionRatesUseCase, ResolveCommissionRatesUseCase>();
        services.AddScoped<IListCommissionRatesUseCase, ListCommissionRatesUseCase>();
        // US-098: đọc tham số theo khóa (giá trị hiệu lực theo thời điểm)
        services.AddScoped<IGetSystemConfigByKeyUseCase, GetSystemConfigByKeyUseCase>();
        // US-098: đổi giá trị tham số có Effective Date
        services.AddScoped<IUpdateSystemConfigUseCase, UpdateSystemConfigUseCase>();
        // US-098: lịch sử thay đổi + hủy thay đổi chưa hiệu lực
        services.AddScoped<IGetSystemConfigHistoryUseCase, GetSystemConfigHistoryUseCase>();
        services.AddScoped<ICancelSystemConfigChangeUseCase, CancelSystemConfigChangeUseCase>();
        services.AddScoped<IUpdateFeatureFlagUseCase, UpdateFeatureFlagUseCase>();          // US-099
        services.AddScoped<IGetFeatureFlagStatesUseCase, GetFeatureFlagStatesUseCase>();    // US-099
        // US-096: tra cứu người dùng (đọc qua UserService)
        services.AddScoped<IListAdminUsersUseCase, ListAdminUsersUseCase>();
        services.AddScoped<IGetAdminUserByIdUseCase, GetAdminUserByIdUseCase>();
        // US-096: lịch sử vi phạm của chủ bãi
        services.AddScoped<IGetOwnerSanctionsUseCase, GetOwnerSanctionsUseCase>();
        // US-096: khóa / mở khóa chủ bãi
        services.AddScoped<ILockOwnerUseCase, LockOwnerUseCase>();
        services.AddScoped<IUnlockOwnerUseCase, UnlockOwnerUseCase>();
        // US-097: chế tài SLA 4 cấp – áp, gỡ, danh sách, chi tiết, KPI, gợi ý cấp
        services.AddScoped<IIssueSanctionUseCase, IssueSanctionUseCase>();
        services.AddScoped<IRevokeSanctionUseCase, RevokeSanctionUseCase>();
        services.AddScoped<IListSanctionsUseCase, ListSanctionsUseCase>();
        services.AddScoped<IGetSanctionUseCase, GetSanctionUseCase>();
        services.AddScoped<IGetSanctionStatsUseCase, GetSanctionStatsUseCase>();
        services.AddScoped<IGetSanctionSuggestionUseCase, GetSanctionSuggestionUseCase>();
        services.AddScoped<IRetrySanctionSyncUseCase, RetrySanctionSyncUseCase>();
        services.AddScoped<IExpireSanctionsUseCase, ExpireSanctionsUseCase>();          // SanctionExpiryJob
        // T-802: nhận sự kiện AuditRecorded của service khác (endpoint nội bộ /internal/v1/events)
        services.AddScoped<IRecordAuditEventUseCase, RecordAuditEventUseCase>();
        // US-116: Partner Onboarding – Admin xem hồ sơ đối tác
        services.AddScoped<IListPartnerApplicationsUseCase, ListPartnerApplicationsUseCase>();
        services.AddScoped<IGetPartnerApplicationUseCase, GetPartnerApplicationUseCase>();
        // US-116 T1: hồ sơ mới do Admin nhập thay đối tác (đối tác tự nộp: SubmitPartnerApplicationUseCase – US-053 bên dưới)
        services.AddScoped<ICreatePartnerApplicationUseCase, CreatePartnerApplicationUseCase>();
        // US-116 T3/T4: link bổ sung hồ sơ + đối tác gửi bổ sung; T8: đồng bộ trạng thái kích hoạt từ UserService
        services.AddSingleton(PartnerEditLinkOptions.Default);
        services.AddScoped<IIssuePartnerEditLinkUseCase, IssuePartnerEditLinkUseCase>();
        services.AddScoped<IGetPartnerApplicationForEditUseCase, GetPartnerApplicationForEditUseCase>();
        services.AddScoped<IResubmitPartnerApplicationUseCase, ResubmitPartnerApplicationUseCase>();
        services.AddScoped<IOwnerActivationSync, OwnerActivationSync>();
        // US-116: thẩm định – bắt đầu xem xét, yêu cầu bổ sung, từ chối, hủy
        services.AddScoped<IStartPartnerReviewUseCase, StartPartnerReviewUseCase>();
        services.AddScoped<IRequestPartnerInfoUseCase, RequestPartnerInfoUseCase>();
        services.AddScoped<IRejectPartnerApplicationUseCase, RejectPartnerApplicationUseCase>();
        services.AddScoped<ICancelPartnerApplicationUseCase, CancelPartnerApplicationUseCase>();
        services.AddScoped<IRetryPartnerCleanupUseCase, RetryPartnerCleanupUseCase>();                 // US-116: thử lại gỡ tài khoản sau khi hủy hồ sơ
        services.AddScoped<IResendPartnerInfoRequestUseCase, ResendPartnerInfoRequestUseCase>();       // US-116: gửi lại email yêu cầu bổ sung
        services.AddScoped<AdminService.Application.Features.Users.IAdminUserLifecycleUseCase, AdminService.Application.Features.Users.AdminUserLifecycleUseCase>();  // US-096: đình chỉ / xóa user
        // US-116: cấp tài khoản chủ bãi qua UserService (kèm tài khoản nhận tiền), gửi lại link kích hoạt
        services.AddScoped<IIssueOwnerAccountUseCase, IssueOwnerAccountUseCase>();
        services.AddScoped<IResendOwnerActivationUseCase, ResendOwnerActivationUseCase>();
        // US-053 / US-116 T1: form public đăng ký đối tác (không cần đăng nhập) + giấy tờ pháp lý (chỉ Admin xem)
        services.AddScoped<ISubmitPartnerApplicationUseCase, SubmitPartnerApplicationUseCase>();
        services.AddScoped<IListMyPartnerApplicationsUseCase, ListMyPartnerApplicationsUseCase>();
        services.AddScoped<IListPartnerDocumentsUseCase, ListPartnerDocumentsUseCase>();
        services.AddScoped<IGetPartnerDocumentFileUseCase, GetPartnerDocumentFileUseCase>();
        services.AddScoped<IGetOwnerPartnerDocumentsUseCase, GetOwnerPartnerDocumentsUseCase>();   // Q7: KYB dùng lại giấy tờ đối tác
        // US-116: hợp đồng theo từng bãi (sau KYB) – lập, xem trước, sửa, tải file, ký (kích hoạt bãi), hủy
        services.AddScoped<IListLotContractsUseCase, ListLotContractsUseCase>();
        services.AddScoped<IGetLotContractUseCase, GetLotContractUseCase>();
        services.AddScoped<IGetLotContractFileUseCase, GetLotContractFileUseCase>();
        services.AddScoped<IPreviewNewLotContractUseCase, PreviewNewLotContractUseCase>();
        services.AddScoped<IPreviewLotContractRevisionUseCase, PreviewLotContractRevisionUseCase>();
        services.AddScoped<ICreateLotContractUseCase, CreateLotContractUseCase>();
        services.AddScoped<IReviseLotContractUseCase, ReviseLotContractUseCase>();
        services.AddScoped<ISignLotContractUseCase, SignLotContractUseCase>();
        services.AddScoped<IApproveKybWithContractUseCase, ApproveKybWithContractUseCase>();
        services.AddScoped<ICancelLotContractUseCase, CancelLotContractUseCase>();
        // US-116: mẫu hợp đồng bãi (loại hợp đồng) – tạo / nhập DOCX, form, xem trước, áp dụng, đổi tên, thôi áp dụng
        services.AddScoped<LotContractDocumentBuilder>();
        services.AddScoped<IListContractTemplatesUseCase, ListContractTemplatesUseCase>();
        services.AddScoped<IGetContractTemplateUseCase, GetContractTemplateUseCase>();
        services.AddScoped<IGetContractPlaceholdersUseCase, GetContractPlaceholdersUseCase>();
        services.AddScoped<IPreviewContractTemplateUseCase, PreviewContractTemplateUseCase>();
        services.AddScoped<ICreateContractTemplateUseCase, CreateContractTemplateUseCase>();
        services.AddScoped<IImportContractTemplateUseCase, ImportContractTemplateUseCase>();
        services.AddScoped<IRenameContractTemplateUseCase, RenameContractTemplateUseCase>();
        services.AddScoped<IRetireContractTemplateUseCase, RetireContractTemplateUseCase>();
        services.AddScoped<IConvertContractTemplateUseCase, ConvertContractTemplateUseCase>();
        services.AddScoped<IGetContractTemplateSourceFileUseCase, GetContractTemplateSourceFileUseCase>();
        services.AddScoped<IUpdateContractTemplateDraftUseCase, UpdateContractTemplateDraftUseCase>();
        services.AddScoped<IActivateContractTemplateUseCase, ActivateContractTemplateUseCase>();
        services.AddScoped<IDiscardContractTemplateDraftUseCase, DiscardContractTemplateDraftUseCase>();
        // US-100: tra cứu audit log toàn hệ thống (chỉ đọc)
        services.AddScoped<IListAuditLogsUseCase, ListAuditLogsUseCase>();
        services.AddScoped<IGetAuditLogUseCase, GetAuditLogUseCase>();
        services.AddScoped<IGetAuditLogFilterOptionsUseCase, GetAuditLogFilterOptionsUseCase>();
        services.AddScoped<IExportAuditLogsUseCase, ExportAuditLogsUseCase>();
        // US-080: quyết toán định kỳ – chu kỳ quyết toán cho PaymentService (nội bộ) + tài khoản nhận tiền của chủ bãi
        services.AddScoped<IResolveInternalSystemConfigUseCase, ResolveInternalSystemConfigUseCase>();
        services.AddScoped<IGetOwnerPayoutAccountUseCase, GetOwnerPayoutAccountUseCase>();
        services.AddScoped<IListOwnerPayoutAccountsUseCase, ListOwnerPayoutAccountsUseCase>();
        // US-077: cảnh báo Staff hủy No-show bất thường (GateService đẩy sang qua endpoint nội bộ).
        services.AddScoped<AdminAlerts>();
        services.AddScoped<KybAuditAlerts>();
        services.AddScoped<IRaiseAdminRemindersUseCase, RaiseAdminRemindersUseCase>();   // AdminReminderJob
        services.AddScoped<IRaiseStaffCancellationAlertUseCase, RaiseStaffCancellationAlertUseCase>();
        services.AddScoped<Features.Decorations.ILotDecorationUseCase, Features.Decorations.LotDecorationUseCase>();   // US-059
        return services;
    }
}
