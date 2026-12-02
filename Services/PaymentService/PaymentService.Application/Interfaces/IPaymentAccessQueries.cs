namespace PaymentService.Application.Interfaces;

/// <summary>
/// Cổng truy vấn thông tin quyền sở hữu (UserId, OwnerProfileId) của các giao dịch thuộc một đơn đặt chỗ.
/// </summary>
public interface IPaymentAccessQueries
{
    /// <summary>
    /// Lấy danh sách cặp (UserId, OwnerProfileId) của các giao dịch gắn với mã đặt chỗ.
    /// </summary>
    Task<IReadOnlyList<(int? UserId, int OwnerProfileId)>> GetOwnershipByBookingAsync(
        int bookingId,
        CancellationToken cancellationToken);
}

