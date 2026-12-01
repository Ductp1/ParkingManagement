using NotificationService.Application.Features.Ingestion;
using ParkingManagement.SharedKernel.Enums;

namespace NotificationService.Infrastructure.Integrations;

/// <summary>
/// Gửi thông báo transactional qua dispatcher TV6 (retry/backoff có sẵn), gắn DedupeKey chống replay.
/// KHÔNG ném exception: một email hỏng không được chặn việc phía sau (lên lịch nhắc) hay làm event
/// bị gửi lại mãi — dispatcher đã retry nội bộ 3 lần với exponential backoff và persist trạng thái.
/// Gửi trùng DedupeKey IDEMPOTENT (dispatcher trả về kết quả của row cũ) → không còn exception
/// unique index làm vòng quét nhắc lịch bỏ qua/lỗi lặp mãi (fix TV6).
/// Caller cần phân biệt kết quả đọc <see cref="NotificationStatus"/> trả về:
/// Failed = lỗi vĩnh viễn (VD job nhắc lịch US-084 dead-letter job), Sent/Pending = coi như hoàn tất.
/// </summary>
public sealed class DispatcherTransactionalNotificationSender(Application.Features.Dispatcher.INotificationDispatcher dispatcher)
    : ITransactionalNotificationSender
{
    public async Task<NotificationStatus> SendAsync(int userId, NotificationChannel channel, string templateKey, string title, string body,
        string? dataJson, string? dedupeKey, CancellationToken cancellationToken = default)
    {
        var response = await dispatcher.SendAsync(new Application.Features.Dispatcher.SendNotificationRequest(
            UserId: userId, Channel: channel, TemplateKey: templateKey, Title: title, Body: body,
            DataJson: dataJson, DedupeKey: dedupeKey), cancellationToken);

        return response.Status;
    }
}

