namespace PaymentService.Application.Interfaces;

/// <summary>
/// Cổng gọi HTTP sang BookingService để lấy thông tin đơn đặt chỗ phục vụ xác thực trước khi tạo giao dịch thanh toán.
/// </summary>
public interface IBookingPaymentLookup
{
    /// <summary>
    /// Tra cứu thông tin đơn đặt chỗ theo mã Code qua Gateway/BookingService.
    /// </summary>
    Task<BookingPaymentInfo?> GetByCodeAsync(string bookingCode, CancellationToken cancellationToken);
}

