using System.Globalization;
using System.Text.Json;
using AdminService.Application.Features.PartnerOnboarding;
using AdminService.Application.Features.Sanctions;
using Microsoft.Extensions.Logging;

namespace AdminService.Application.Features.Notifications;

/// <summary>
/// Mục 15 (30/11): báo Admin khi chủ bãi nộp KYB, khi có lịch khảo sát và khi ghi kết quả khảo sát. Nguồn là AuditRecorded của
/// ParkingService (đường T-802 sẵn có) – không thêm sự kiện mới. adminPath trỏ đúng hồ sơ để chuông Admin gộp theo hồ sơ.
/// </summary>
public sealed class KybAuditAlerts(AdminAlerts alerts, IPartnerDocumentQueries? owners = null, INotificationClient? notifications = null,
    ILogger<KybAuditAlerts>? logger = null)
{
    private const string Source = "ParkingService";
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    public async Task RaiseAsync(string sourceService, string action, string? entityId, int? actorUserId, string? newValuesJson)
    {
        if (!string.Equals(sourceService, Source, StringComparison.OrdinalIgnoreCase)
            || !int.TryParse(entityId, NumberStyles.None, CultureInfo.InvariantCulture, out var kybId) || kybId <= 0)
            return;

        var s = Snapshot.Parse(newValuesJson);
        var lot = s.LotName is { Length: > 0 } name ? $"Bãi \"{name}\"" : $"Hồ sơ KYB #{kybId}";
        var path = $"/admin/operations/kyb-review/{kybId}";
        var survey = path + "#field-survey";
        await NotifyOwnerAsync(action, lot, s);
        await (action switch
        {
            "KybApplication.Submitted" => alerts.RaiseAsync("KYB_SUBMITTED", "Chủ bãi nộp hồ sơ KYB",
                $"{lot}{Slots(s)} đã nộp KYB{(s.SurveyAt is { } at ? $", hẹn khảo sát {Vn(at)}" : string.Empty)} – mở hồ sơ để nhận thẩm định.",
                path, actorUserId),
            "KybApplication.FieldSurveyScheduled" => alerts.RaiseAsync("KYB_FIELD_SURVEY_SCHEDULED", "Đã đặt lịch khảo sát thực địa",
                $"{lot}{Slots(s)}: khảo sát thực địa lúc {(s.SurveyAt is { } at2 ? Vn(at2) : "chưa rõ giờ")}.", survey, actorUserId),
            "KybApplication.FieldSurveyCompleted" => alerts.RaiseAsync("KYB_FIELD_SURVEY_RECORDED", "Đã ghi kết quả khảo sát thực địa",
                $"{lot}: khảo sát {(s.Passed switch { true => "ĐẠT", false => "KHÔNG ĐẠT", _ => "đã xong" })}"
                + (s.Surveyor is { Length: > 0 } who ? $" – người khảo sát {who}" : string.Empty)
                + (s.Passed == false ? ". Cần yêu cầu bổ sung, dời lịch hoặc từ chối." : "."), survey, actorUserId),
            _ => Task.CompletedTask,
        });
    }

    /// <summary>
    /// shortcut: chỉ chủ bãi tạo qua hồ sơ đối tác mới tra được tài khoản (CreatedUserId); chủ bãi seed / tạo tay không nhận
    /// thông báo – đổi sang API nội bộ của UserService khi có.
    /// </summary>
    private async Task NotifyOwnerAsync(string action, string lot, Snapshot s)
    {
        var message = action switch
        {
            "KybApplication.FieldSurveyScheduled" => (Template: "OWNER_KYB_SURVEY_SCHEDULED", Title: "Lịch khảo sát thực địa",
                Body: $"{lot}: khảo sát thực địa lúc {(s.SurveyAt is { } at ? Vn(at) : "chưa rõ giờ")}."),
            "KybApplication.FieldSurveyCompleted" => (Template: "OWNER_KYB_SURVEY_RECORDED", Title: "Kết quả khảo sát thực địa",
                Body: $"{lot}: khảo sát {(s.Passed switch { true => "ĐẠT", false => "KHÔNG ĐẠT", _ => "đã xong" })}. Xem chi tiết ở trang hồ sơ KYB."),
            _ => default,
        };
        if (message.Template is null || owners is null || notifications is null || s.OwnerProfileId is not { } ownerProfileId) return;
        try
        {
            if (await owners.FindOwnerUserIdAsync(ownerProfileId, CancellationToken.None) is { } userId)
                await notifications.SendAsync(new OwnerNotification(userId, message.Template, message.Title, message.Body, "{}"),
                    CancellationToken.None);
        }
        catch (Exception ex)
        {
            logger?.LogWarning(ex, "Không gửi được {Template} cho chủ bãi #{OwnerProfileId}.", message.Template, ownerProfileId);
        }
    }

    private static string Slots(Snapshot s) => s.TotalSlots is { } n ? $" ({n} chỗ)" : string.Empty;

    private static string Vn(DateTime utc) => utc.Add(VietnamOffset).ToString("HH:mm dd/MM/yyyy", CultureInfo.InvariantCulture);

    /// <summary>Đọc lỏng ảnh chụp KYB (KybReviewEvents.Snapshot): thiếu / sai kiểu trường nào thì bỏ trường đó.</summary>
    private sealed record Snapshot(string? LotName, int? TotalSlots, DateTime? SurveyAt, bool? Passed, string? Surveyor,
        int? OwnerProfileId = null)
    {
        public static Snapshot Parse(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return new(null, null, null, null, null);
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;
                if (root.ValueKind != JsonValueKind.Object) return new(null, null, null, null, null);
                string? Str(string key) => root.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
                int? Int(string key) => root.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var i) ? i : null;
                bool? Bool(string key) => root.TryGetProperty(key, out var v) && v.ValueKind is JsonValueKind.True or JsonValueKind.False ? v.GetBoolean() : null;
                DateTime? Time(string key) => root.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String && v.TryGetDateTime(out var d)
                    ? DateTime.SpecifyKind(d.Kind == DateTimeKind.Local ? d.ToUniversalTime() : d, DateTimeKind.Utc) : null;
                return new(Str("lotName"), Int("totalSlots"), Time("fieldSurveyAtUtc"), Bool("fieldSurveyPassed"), Str("fieldSurveyorName"),
                    Int("ownerProfileId"));
            }
            catch (JsonException)
            {
                return new(null, null, null, null, null);
            }
        }
    }
}
