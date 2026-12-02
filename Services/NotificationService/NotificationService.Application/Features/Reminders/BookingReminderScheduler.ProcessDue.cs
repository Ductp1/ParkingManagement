using NotificationService.Application.Features.Ingestion;
using NotificationService.Domain.Entities;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Enums;

namespace NotificationService.Application.Features.Reminders;

/// <summary>US-084: xử lý job đến hạn (phần 2 của BookingReminderScheduler — partial để file gọn).</summary>
public sealed partial class BookingReminderScheduler
{
    public async Task<int> ProcessDueAsync(DateTime nowUtc, CancellationToken cancellationToken = default)
    {
        var due = await repository.GetDueAsync(nowUtc, options.BatchSize, cancellationToken);
        foreach (var job in due)
        {
            try
            {
                var templateKey = job.Kind == ReminderKind.BeforeArrival
                    ? "BOOKING_REMINDER_ARRIVAL"
                    : "BOOKING_REMINDER_END";
                var language = await settings.GetLanguageAsync(job.UserId, cancellationToken);
                var placeholders = new Dictionary<string, string>
                {
                    ["BookingCode"] = job.BookingCode,
                    ["LotName"] = job.LotName,
                    ["SlotCode"] = job.SlotCode ?? "tự chọn",
                    ["StartAt"] = VietnamTime.Format(job.TargetTimeUtc),
                    ["EndAt"] = VietnamTime.Format(job.TargetTimeUtc),
                };

                var rendered = await renderer.RenderAsync(templateKey, NotificationChannel.InApp, language, placeholders, cancellationToken);
                var status = await sender.SendAsync(job.UserId, NotificationChannel.InApp, templateKey, rendered.Title, rendered.Body,
                    System.Text.Json.JsonSerializer.Serialize(new { bookingId = job.BookingId, kind = job.Kind.ToString() }),
                    $"reminder:{job.Id}", cancellationToken);

                if (status == NotificationStatus.Failed)
                {
                    // Lỗi VĨNH VIỄN (dispatcher đã retry nội bộ hết lượt / kênh sai cấu hình) → dead-letter
                    // job (Status=Failed). Fix TV6: trước đây job được nuốt lỗi giữ Pending → worker quét
                    // lại mãi mỗi 15s (lặp vô hạn, "nhắc lịch kết lặp mãi"); giờ job chết đúng 1 lần thử.
                    job.Status = ReminderJobStatus.Failed;
                }
                else
                {
                    // Sent (đã gửi; key trùng → đã tồn tại) hoặc Pending (lỗi tạm thời, dispatcher
                    // còn hàng retry nền tảng xử lý tiếp) → coi job hoàn tất, không quét lại.
                    job.Status = ReminderJobStatus.Sent;
                    job.SentAtUtc = timeProvider.GetUtcNow().UtcDateTime;
                }
            }
            catch
            {
                // Lỗi tạm thời (renderer/DB) → giữ Pending, vòng poll sau thử lại.
            }
        }

        if (due.Count > 0)
            await repository.SaveChangesAsync(cancellationToken);
        return due.Count(j => j.Status == ReminderJobStatus.Sent);
    }

    private static ReminderJob NewJob(BookingConfirmed evt, ReminderKind kind, DateTime targetTimeUtc, DateTime dueAtUtc) => new()
    {
        BookingId = evt.BookingId,
        BookingCode = evt.Code,
        UserId = evt.UserId,
        ParkingLotId = evt.ParkingLotId,
        LotName = evt.ParkingLotName,
        SlotCode = evt.SlotCode,
        Kind = kind,
        TargetTimeUtc = targetTimeUtc,
        DueAtUtc = dueAtUtc,
        Status = ReminderJobStatus.Pending,
    };

    private ReminderJob NewJob(BookingModified evt, ReminderKind kind, DateTime targetTimeUtc, DateTime dueAtUtc) => new()
    {
        BookingId = evt.BookingId,
        BookingCode = evt.Code,
        UserId = evt.UserId,
        ParkingLotId = evt.ParkingLotId,
        LotName = evt.ParkingLotName,
        SlotCode = null,
        Kind = kind,
        TargetTimeUtc = targetTimeUtc,
        DueAtUtc = dueAtUtc,
        Status = ReminderJobStatus.Pending,
    };
}
