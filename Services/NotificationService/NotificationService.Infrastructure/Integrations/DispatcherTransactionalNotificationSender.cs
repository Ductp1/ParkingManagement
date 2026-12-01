using NotificationService.Application.Features.Ingestion;
using ParkingManagement.SharedKernel.Enums;

namespace NotificationService.Infrastructure.Integrations;

/// <summary>
/// Gửi thông báo transactional qua dispatcher TV6 (retry/backoff có sẵn), gắn DedupeKey chống replay.
/// Result Pending/Failed đã được dispatcher persist + log — Pending là lỗi TẠM THỜI (còn lượt retry
/// nên không ném exception để tránh dead-letter chỉ vì SMTP/SMS chớp mắt); Failed là lỗi VĨNH VIỄN
/// → ném NotificationSendPermanentException để caller (VD job nhắc lịch US-084) dead-letter thay vì
/// giữ Pending thử lại vô hạn (fix TV6: "gửi trùng/lỗi thông báo khiến job nhắc lịch lặp mãi").
/// Gửi trùng DedupeKey giờ IDEMPOTENT (dispatcher trả về kết quả của row cũ) → không còn exception
/// unique index làm vòng quét nhắc lịch bỏ qua/lặp lỗi.
/// </summary>
public sealed class DispatcherTransactionalNotificationSender(Application.Features.Dispatcher.INotificationDispatcher dispatcher)
    : ITransactionalNotificationSender
{
    public async Task SendAsync(int userId, NotificationChannel channel, string templateKey, string title, string body,
        string? dataJson, string? dedupeKey, CancellationToken cancellationToken = default)
    {
        var response = await dispatcher.SendAsync(new Application.Features.Dispatcher.SendNotificationRequest(
            UserId: userId, Channel: channel, TemplateKey: templateKey, Title: title, Body: body,
            DataJson: dataJson, DedupeKey: dedupeKey), cancellationToken);

        if (response.Status == NotificationStatus.Failed)
            throw new NotificationSendPermanentException($"Gửi thông báo vĩnh viễn thất bại: {response.Message}");
    }
}

