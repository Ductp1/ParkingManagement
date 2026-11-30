using System.Globalization;
using System.Text.Json;
using AdminService.Domain.Entities;

namespace AdminService.Application.Features.Notifications;

public sealed record ExpiringLotContract(int Id, int KybApplicationId, string ContractNumber, string LotName, DateOnly EffectiveTo);

/// <summary>Dữ liệu cho job nhắc việc – toàn bộ nằm trong pm_admin (hợp đồng bãi + audit log ParkingService gửi sang).</summary>
public interface IAdminReminderStore
{
    /// <summary>Hợp đồng đã ký, ngày hết hạn trong khoảng [from, to].</summary>
    Task<IReadOnlyList<ExpiringLotContract>> ListExpiringContractsAsync(DateOnly from, DateOnly to, CancellationToken cancellationToken);
    /// <summary>Audit log hồ sơ KYB của ParkingService từ mốc since.</summary>
    Task<IReadOnlyList<AuditLog>> ListKybLogsAsync(DateTime sinceUtc, CancellationToken cancellationToken);
    Task<bool> WasRemindedAsync(string action, string entityId, string key, CancellationToken cancellationToken);
    Task AddAsync(AuditLog reminder, CancellationToken cancellationToken);
}

public interface IRaiseAdminRemindersUseCase
{
    Task<int> ExecuteAsync(CancellationToken cancellationToken = default);
}

/// <summary>
/// Mục 14 + 15 (30/11): nhắc Admin hợp đồng bãi sắp hết hạn (30 ngày) và lịch khảo sát đã tới giờ mà chưa ghi kết quả.
/// Mỗi việc nhắc một lần (dời lịch / đổi ngày hết hạn thì nhắc lại); dấu đã nhắc là một dòng audit log của AdminService,
/// chỉ ghi khi gửi được cho ít nhất một Admin.
/// </summary>
public sealed class RaiseAdminRemindersUseCase(IAdminReminderStore store, AdminAlerts alerts, TimeProvider timeProvider)
    : IRaiseAdminRemindersUseCase
{
    public const int ContractNoticeDays = 30;
    public const string ContractReminded = "LotContract.ExpiryReminded";
    public const string SurveyReminded = "KybApplication.SurveyDueReminded";

    public async Task<int> ExecuteAsync(CancellationToken cancellationToken = default)
    {
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var today = DateOnly.FromDateTime(now.AddHours(7));
        var sent = 0;

        foreach (var c in await store.ListExpiringContractsAsync(today, today.AddDays(ContractNoticeDays), cancellationToken))
        {
            var date = c.EffectiveTo.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);
            sent += await RemindAsync(ContractReminded, "LotContract", c.Id.ToString(CultureInfo.InvariantCulture), date,
                "LOT_CONTRACT_EXPIRING", "Hợp đồng bãi sắp hết hạn",
                $"{c.ContractNumber} – bãi \"{c.LotName}\" hết hạn ngày {date}. Liên hệ chủ bãi để gia hạn.",
                $"/admin/operations/kyb-review/{c.KybApplicationId}", cancellationToken);
        }

        var logs = await store.ListKybLogsAsync(now.AddDays(-90), cancellationToken);
        foreach (var latest in logs.Where(l => l.EntityId is not null).GroupBy(l => l.EntityId!)
                     .Select(g => g.OrderByDescending(l => l.CreatedAtUtc).ThenByDescending(l => l.Id).First()))
        {
            if (PendingSurvey(latest.NewValuesJson) is not var (surveyAt, lotName) || surveyAt > now) continue;
            var time = surveyAt.AddHours(7).ToString("HH:mm dd/MM/yyyy", CultureInfo.InvariantCulture);
            sent += await RemindAsync(SurveyReminded, "KybApplication", latest.EntityId!, time,
                "KYB_FIELD_SURVEY_DUE", "Tới hạn khảo sát thực địa",
                $"{(lotName is null ? $"Hồ sơ KYB #{latest.EntityId}" : $"Bãi \"{lotName}\"")}: lịch khảo sát {time} đã tới – ghi kết quả hoặc dời lịch.",
                $"/admin/operations/kyb-review/{latest.EntityId}#field-survey", cancellationToken);
        }

        return sent;
    }

    private async Task<int> RemindAsync(string action, string entityName, string entityId, string key, string template, string title,
        string body, string path, CancellationToken cancellationToken)
    {
        if (await store.WasRemindedAsync(action, entityId, key, cancellationToken)) return 0;
        if (!await alerts.RaiseAsync(template, title, body, path)) return 0; // NotificationService lỗi → lượt sau gửi lại
        await store.AddAsync(AuditLog.FromIntegrationEvent("AdminService", null, null, action, entityName, entityId, null, null, key, null,
            timeProvider.GetUtcNow().UtcDateTime), cancellationToken);
        return 1;
    }

    /// <summary>Hồ sơ còn mở, có lịch khảo sát chưa ghi kết quả → (giờ hẹn, tên bãi).</summary>
    private static (DateTime At, string? LotName)? PendingSurvey(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return null;
            string? Str(string name) => root.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
            if (Str("status") is not ("Submitted" or "UnderReview") || Str("fieldSurveyCompletedAtUtc") is not null) return null;
            if (!DateTimeOffset.TryParse(Str("fieldSurveyAtUtc"), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at))
                return null;
            return (at.UtcDateTime, Str("lotName"));
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
