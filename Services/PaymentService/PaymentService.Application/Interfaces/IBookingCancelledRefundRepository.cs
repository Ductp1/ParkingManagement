using ParkingManagement.SharedKernel.Domain;
using PaymentService.Domain.Entities;

namespace PaymentService.Application.Interfaces;

/// <summary>
/// Cổng dữ liệu phục vụ xử lý hoàn tiền tự động khi nhận sự kiện BookingCancelled từ BookingService.
/// </summary>
public interface IBookingCancelledRefundRepository
{
    /// <summary>
    /// Lấy danh sách tất cả các giao dịch thanh toán có thể hoàn của một Booking (Succeeded hoặc PartiallyRefunded).
    /// </summary>
    Task<IReadOnlyList<Payment>> GetRefundablePaymentsByBookingAsync(int bookingId, CancellationToken cancellationToken);

    /// <summary>
    /// Lưu các thay đổi Payment và danh sách Refund để lấy Refund.Id thật từ database trước khi tạo OutboxMessage.
    /// </summary>
    Task SaveRefundsAsync(IReadOnlyList<Payment> updatedPayments, IReadOnlyList<Refund> createdRefunds, CancellationToken cancellationToken);

    /// <summary>
    /// Ghi các bản tin RefundIssued vào bảng OutboxMessages sau khi đã có Refund.Id thật.
    /// </summary>
    Task AddOutboxMessagesAsync(IReadOnlyList<OutboxMessage> outboxMessages, CancellationToken cancellationToken);
}

