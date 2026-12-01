using System.Reflection;
using System.Text.Json;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Domain;
using ParkingManagement.SharedKernel.Enums;
using PaymentService.Application.Features.Refunds;
using PaymentService.Application.Interfaces;
using PaymentService.Domain.Entities;

namespace PaymentService.Test;

/// <summary>
/// Bộ kiểm thử đơn vị cho ca sử dụng hoàn tiền tự động khi nhận sự kiện BookingCancelled từ BookingService.
/// Quy tắc đặt tên: TenHam_TrangThai_KetQua.
/// </summary>
public class ProcessBookingCancelledRefundUseCaseTests
{
    private sealed class FakeBookingCancelledRefundRepository : IBookingCancelledRefundRepository
    {
        public readonly List<Payment> Payments = [];
        public readonly List<Refund> SavedRefunds = [];
        public readonly List<OutboxMessage> SavedOutbox = [];
        private int _nextRefundId = 100;

        public Task<IReadOnlyList<Payment>> GetRefundablePaymentsByBookingAsync(int bookingId, CancellationToken cancellationToken)
        {
            var result = Payments
                .Where(p => p.BookingId == bookingId
                            && (p.Status == PaymentStatus.Succeeded || p.Status == PaymentStatus.PartiallyRefunded))
                .OrderBy(p => p.PaidAtUtc)
                .ThenBy(p => p.Id)
                .ToList();
            return Task.FromResult<IReadOnlyList<Payment>>(result);
        }

        public Task SaveRefundsAsync(
            IReadOnlyList<Payment> updatedPayments,
            IReadOnlyList<Refund> createdRefunds,
            CancellationToken cancellationToken)
        {
            foreach (var refund in createdRefunds)
            {
                typeof(BaseEntity).GetProperty(nameof(BaseEntity.Id), BindingFlags.Public | BindingFlags.Instance)!
                    .SetValue(refund, _nextRefundId++);
                SavedRefunds.Add(refund);
            }

            return Task.CompletedTask;
        }

        public Task AddOutboxMessagesAsync(IReadOnlyList<OutboxMessage> outboxMessages, CancellationToken cancellationToken)
        {
            SavedOutbox.AddRange(outboxMessages);
            return Task.CompletedTask;
        }
    }

    private sealed class FakeTimeProvider(DateTimeOffset utcNow) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => utcNow;
    }

    private static Payment MakePaidPayment(int id, int bookingId, decimal amount, decimal refunded = 0m)
    {
        var payment = new Payment
        {
            Code = $"PM-{id:0000}",
            BookingId = bookingId,
            BookingCode = $"BK-{bookingId:0000}",
            ParkingLotId = 1,
            OwnerProfileId = 2,
            UserId = 5,
            Method = PaymentMethod.Vnpay,
            Status = refunded > 0 ? PaymentStatus.PartiallyRefunded : PaymentStatus.Succeeded,
            Amount = amount,
            RefundedAmount = refunded,
            IdempotencyKey = Guid.NewGuid().ToString("N"),
            PaidAtUtc = new DateTime(2026, 11, 1, 8, 0, 0, DateTimeKind.Utc).AddMinutes(id)
        };
        typeof(BaseEntity).GetProperty(nameof(BaseEntity.Id), BindingFlags.Public | BindingFlags.Instance)!
            .SetValue(payment, id);
        return payment;
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5000)]
    public async Task ExecuteAsync_ZeroOrNegativeRefundAmount_DoesNothing(decimal refundAmount)
    {
        var repo = new FakeBookingCancelledRefundRepository();
        repo.Payments.Add(MakePaidPayment(1, 10, 100_000m));
        var useCase = new ProcessBookingCancelledRefundUseCase(repo, new FakeTimeProvider(DateTimeOffset.UtcNow));

        var evt = new BookingCancelled(10, "BK-0010", 5, 1, 2, "Bãi A", DateTime.UtcNow.AddHours(2), refundAmount, "Hủy cận giờ");
        await useCase.ExecuteAsync(evt);

        Assert.Empty(repo.SavedRefunds);
        Assert.Empty(repo.SavedOutbox);
        Assert.Equal(0m, repo.Payments[0].RefundedAmount);
    }

    [Fact]
    public async Task ExecuteAsync_SinglePaymentFullRefund_CreatesRefundUpdatesPaymentAndEmitsRealRefundId()
    {
        var repo = new FakeBookingCancelledRefundRepository();
        var payment = MakePaidPayment(11, 20, 100_000m);
        repo.Payments.Add(payment);
        var useCase = new ProcessBookingCancelledRefundUseCase(repo, new FakeTimeProvider(DateTimeOffset.UtcNow));

        var evt = new BookingCancelled(20, "BK-0020", 5, 1, 2, "Bãi A", DateTime.UtcNow.AddHours(3), 100_000m, "Chủ bãi hủy sự cố: mất điện");
        await useCase.ExecuteAsync(evt);

        Assert.Equal(100_000m, payment.RefundedAmount);
        Assert.Equal(PaymentStatus.Refunded, payment.Status);

        var refund = Assert.Single(repo.SavedRefunds);
        Assert.Equal(RefundReason.LotFault, refund.Reason);
        Assert.Equal(100_000m, refund.Amount);
        Assert.True(refund.Id > 0);

        var outbox = Assert.Single(repo.SavedOutbox);
        Assert.Equal(nameof(RefundIssued), outbox.EventType);
        var payload = JsonSerializer.Deserialize<RefundIssued>(outbox.PayloadJson)!;
        Assert.Equal(refund.Id, payload.RefundId);
        Assert.Equal(11, payload.PaymentId);
        Assert.Equal(20, payload.BookingId);
        Assert.Equal(100_000m, payload.Amount);
    }

    [Fact]
    public async Task ExecuteAsync_MultiplePaymentsForSameBooking_SplitsRefundAcrossPayments()
    {
        var repo = new FakeBookingCancelledRefundRepository();
        var deposit = MakePaidPayment(1, 30, 100_000m);
        var extension = MakePaidPayment(2, 30, 50_000m);
        repo.Payments.AddRange([deposit, extension]);
        var useCase = new ProcessBookingCancelledRefundUseCase(repo, new FakeTimeProvider(DateTimeOffset.UtcNow));

        var evt = new BookingCancelled(30, "BK-0030", 5, 1, 2, "Bãi A", DateTime.UtcNow.AddHours(4), 150_000m, "Khách hủy trước giờ");
        await useCase.ExecuteAsync(evt);

        Assert.Equal(100_000m, deposit.RefundedAmount);
        Assert.Equal(PaymentStatus.Refunded, deposit.Status);
        Assert.Equal(50_000m, extension.RefundedAmount);
        Assert.Equal(PaymentStatus.Refunded, extension.Status);
        Assert.Equal(2, repo.SavedRefunds.Count);
        Assert.Equal(2, repo.SavedOutbox.Count);
        Assert.All(repo.SavedRefunds, r => Assert.Equal(RefundReason.CustomerCancel, r.Reason));
    }

    [Fact]
    public async Task ExecuteAsync_ExpiredHoldCancellation_SetsPaymentBookingMismatchReason()
    {
        var repo = new FakeBookingCancelledRefundRepository();
        var payment = MakePaidPayment(5, 40, 70_000m);
        repo.Payments.Add(payment);
        var useCase = new ProcessBookingCancelledRefundUseCase(repo, new FakeTimeProvider(DateTimeOffset.UtcNow));

        var evt = new BookingCancelled(40, "BK-0040", 5, 1, 2, "Bãi A", DateTime.UtcNow, 70_000m,
            "Thanh toán thành công nhưng quá hạn giữ chỗ 15 phút. Yêu cầu hoàn tiền tự động.");
        await useCase.ExecuteAsync(evt);

        var refund = Assert.Single(repo.SavedRefunds);
        Assert.Equal(RefundReason.PaymentBookingMismatch, refund.Reason);
    }
}

