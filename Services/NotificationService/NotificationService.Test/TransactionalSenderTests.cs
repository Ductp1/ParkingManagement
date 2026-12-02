using NotificationService.Application.Features.Dispatcher;
using NotificationService.Infrastructure.Integrations;
using NSubstitute;
using ParkingManagement.SharedKernel.Enums;

namespace NotificationService.Test;

/// <summary>Email hỏng vĩnh viễn đã được dispatcher lưu Failed – không ném lỗi để việc sau (lịch nhắc) vẫn chạy.</summary>
public class TransactionalSenderTests
{
    [Fact]
    public async Task Permanent_failure_does_not_throw()
    {
        var dispatcher = Substitute.For<INotificationDispatcher>();
        dispatcher.SendAsync(Arg.Any<SendNotificationRequest>(), Arg.Any<CancellationToken>())
            .Returns(new SendNotificationResponse(1, NotificationStatus.Failed, "SMTP cấu hình sai"));

        await new DispatcherTransactionalNotificationSender(dispatcher)
            .SendAsync(5, NotificationChannel.Email, "BOOKING_CONFIRMED", "t", "b", null, null);

        await dispatcher.Received(1).SendAsync(Arg.Any<SendNotificationRequest>(), Arg.Any<CancellationToken>());
    }
}
