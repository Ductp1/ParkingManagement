using Microsoft.EntityFrameworkCore;
using PaymentService.Application.Interfaces;

namespace PaymentService.Infrastructure.Persistence.Queries;

/// <summary>
/// Truy vấn nhẹ chỉ lấy UserId và OwnerProfileId để kiểm tra quyền xem lịch sử thanh toán theo đơn đặt chỗ.
/// </summary>
public sealed class PaymentAccessQueries(PaymentDbContext db) : IPaymentAccessQueries
{
    public async Task<IReadOnlyList<(int? UserId, int OwnerProfileId)>> GetOwnershipByBookingAsync(
        int bookingId,
        CancellationToken cancellationToken)
    {
        var rows = await db.Payments
            .AsNoTracking()
            .Where(p => p.BookingId == bookingId)
            .Select(p => new { p.UserId, p.OwnerProfileId })
            .ToListAsync(cancellationToken);

        return rows.Select(r => (r.UserId, r.OwnerProfileId)).ToList();
    }
}

