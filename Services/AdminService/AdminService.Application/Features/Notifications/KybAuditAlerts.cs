using System.Globalization;
using System.Text.Json;

namespace AdminService.Application.Features.Notifications;

/// <summary>
/// Mục 15 (30/11): báo Admin khi chủ bãi nộp KYB, khi có lịch khảo sát và khi ghi kết quả khảo sát. Nguồn là AuditRecorded của
/// ParkingService (đường T-802 sẵn có) – không thêm sự kiện mới. adminPath trỏ đúng hồ sơ để chuông Admin gộp theo hồ sơ.
/// </summary>
public sealed class KybAuditAlerts(AdminAlerts alerts)
{
    private const string Source = "ParkingService";
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    public Task RaiseAsync(string sourceService, string action, string? entityId, int? actorUserId, string? newValuesJson)
    {
        if (!string.Equals(sourceService, Source, StringComparison.OrdinalIgnoreCase)
            || !int.TryParse(entityId, NumberStyles.None, CultureInfo.InvariantCulture, out var kybId) || kybId <= 0)
            return Task.CompletedTask;

        var s = Snapshot.Parse(newValuesJson);
        var lot = s.LotName is { Length: > 0 } name ? $"Bãi \"{name}\"" : $"Hồ sơ KYB #{kybId}";
        var path = $"/admin/operations/kyb-review/{kybId}";
        return action switch
        {
            "KybApplication.Submitted" => alerts.RaiseAsync("KYB_SUBMITTED", "Chủ bãi nộp hồ sơ KYB",
                $"{lot}{Slots(s)} đã nộp KYB{(s.SurveyAt is { } at ? $", hẹn khảo sát {Vn(at)}" : string.Empty)} – mở hồ sơ để nhận thẩm định.",
                path, actorUserId),
            "KybApplication.FieldSurveyScheduled" => alerts.RaiseAsync("KYB_FIELD_SURVEY_SCHEDULED", "Đã đặt lịch khảo sát thực địa",
                $"{lot}{Slots(s)}: khảo sát thực địa lúc {(s.SurveyAt is { } at2 ? Vn(at2) : "chưa rõ giờ")}.", path, actorUserId),
            "KybApplication.FieldSurveyCompleted" => alerts.RaiseAsync("KYB_FIELD_SURVEY_RECORDED", "Đã ghi kết quả khảo sát thực địa",
                $"{lot}: khảo sát {(s.Passed switch { true => "ĐẠT", false => "KHÔNG ĐẠT", _ => "đã xong" })}"
                + (s.Surveyor is { Length: > 0 } who ? $" – người khảo sát {who}" : string.Empty)
                + (s.Passed == false ? ". Cần yêu cầu bổ sung, dời lịch hoặc từ chối." : "."), path, actorUserId),
            _ => Task.CompletedTask,
        };
    }

    private static string Slots(Snapshot s) => s.TotalSlots is { } n ? $" ({n} chỗ)" : string.Empty;

    private static string Vn(DateTime utc) => utc.Add(VietnamOffset).ToString("HH:mm dd/MM/yyyy", CultureInfo.InvariantCulture);

    /// <summary>Đọc lỏng ảnh chụp KYB (KybReviewEvents.Snapshot): thiếu / sai kiểu trường nào thì bỏ trường đó.</summary>
    private sealed record Snapshot(string? LotName, int? TotalSlots, DateTime? SurveyAt, bool? Passed, string? Surveyor)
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
                return new(Str("lotName"), Int("totalSlots"), Time("fieldSurveyAtUtc"), Bool("fieldSurveyPassed"), Str("fieldSurveyorName"));
            }
            catch (JsonException)
            {
                return new(null, null, null, null, null);
            }
        }
    }
}
