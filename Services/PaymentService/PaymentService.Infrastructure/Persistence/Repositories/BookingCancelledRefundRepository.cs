using Microsoft.EntityFrameworkCore;
using ParkingManagement.SharedKernel.Domain;
using ParkingManagement.SharedKernel.Enums;
using ParkingManagement.SharedKernel.Exceptions;
using PaymentService.Application.Interfaces;
using PaymentService.Domain.Entities;

namespace PaymentService.Infrastructure.Persistence.Repositories;

/// <summary>
/// Cài đặt lưu hoàn tiền cho sự kiện BookingCancelled dùng chung scoped PaymentDbContext với TransactionalInbox.
/// </summary>
public sealed class BookingCancelledRefundRepository(PaymentDbContext db) : IBookingCancelledRefundRepository
{
    public async Task<IReadOnlyList<Payment>> GetRefundablePaymentsByBookingAsync(int bookingId, CancellationToken cancellationToken)
    {
        return await db.Payments
            .Where(p => p.BookingId == bookingId
                        && (p.Status == PaymentStatus.Succeeded || p.Status == PaymentStatus.PartiallyRefunded))
            .OrderBy(p => p.PaidAtUtc)
            .ThenBy(p => p.Id)
            .ToListAsync(cancellationToken);
    }

    public async Task SaveRefundsAsync(
        IReadOnlyList<Payment> updatedPayments,
        IReadOnlyList<Refund> createdRefunds,
        CancellationToken cancellationToken)
    {
        db.Payments.UpdateRange(updatedPayments);
        await db.Refunds.AddRangeAsync(createdRefunds, cancellationToken);

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConflictException(
                "Giao dịch thanh toán vừa được cập nhật đồng thời khi xử lý hoàn tiền hủy đơn.",
                "PAYMENT_CONCURRENCY_CONFLICT");
        }
    }

    public async Task AddOutboxMessagesAsync(IReadOnlyList<OutboxMessage> outboxMessages, CancellationToken cancellationToken)
    {
        await db.OutboxMessages.AddRangeAsync(outboxMessages, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
    }
}

