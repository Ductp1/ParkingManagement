using ParkingManagement.SharedKernel.Contracts;

namespace PaymentService.Application.Features.Refunds;

/// <summary>
/// Ca sử dụng xử lý hoàn tiền tự động khi nhận sự kiện BookingCancelled từ BookingService qua RabbitMQ.
/// </summary>
public interface IProcessBookingCancelledRefundUseCase
{
    /// <summary>
    /// Thực thi kiểm tra số tiền hoàn, tạo bản ghi Refund cho từng giao dịch liên quan và phát sự kiện RefundIssued.
    /// </summary>
    Task ExecuteAsync(BookingCancelled evt, CancellationToken cancellationToken = default);
}

