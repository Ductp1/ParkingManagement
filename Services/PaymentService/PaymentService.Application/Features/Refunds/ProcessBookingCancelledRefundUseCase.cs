using System.Text.Json;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Domain;
using ParkingManagement.SharedKernel.Enums;
using PaymentService.Application.Interfaces;
using PaymentService.Domain.Entities;

namespace PaymentService.Application.Features.Refunds;

/// <summary>
/// Triển khai logic hoàn tiền khi đơn đặt chỗ bị hủy (khách hủy, chủ bãi từ chối/hủy sự cố, quá hạn giữ chỗ 15 phút).
/// </summary>
public sealed class ProcessBookingCancelledRefundUseCase(
    IBookingCancelledRefundRepository repository,
    TimeProvider timeProvider) : IProcessBookingCancelledRefundUseCase
{
    public async Task ExecuteAsync(BookingCancelled evt, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(evt);

        // Đơn chưa thanh toán hoặc hủy cận giờ hoàn 0% thì không tạo bản ghi hoàn tiền
        if (evt.BookingId <= 0 || evt.RefundAmount <= 0)
        {
            return;
        }

        var payments = await repository.GetRefundablePaymentsByBookingAsync(evt.BookingId, cancellationToken);
        if (payments.Count == 0)
        {
            return;
        }

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var reasonEnum = ResolveRefundReason(evt.Reason);
        var remainingToRefund = evt.RefundAmount;

        var updatedPayments = new List<Payment>();
        var createdRefunds = new List<Refund>();

        // 1 booking có thể có nhiều payment (cọc + gia hạn) -> hoàn dần qua từng giao dịch cho đến khi đủ RefundAmount
        foreach (var payment in payments)
        {
            if (remainingToRefund <= 0)
            {
                break;
            }

            var available = payment.Amount - payment.RefundedAmount;
            if (available <= 0)
            {
                continue;
            }

            var refundAmount = Math.Min(remainingToRefund, available);
            var refund = new Refund
            {
                PaymentId = payment.Id,
                Amount = refundAmount,
                Reason = reasonEnum,
                Note = string.IsNullOrWhiteSpace(evt.Reason) ? "Hoàn tiền do hủy đơn đặt chỗ." : evt.Reason.Trim(),
                Status = RefundStatus.Completed,
                RequestedByUserId = reasonEnum == RefundReason.CustomerCancel ? evt.UserId : null,
                ProcessedAtUtc = now
            };

            payment.RefundedAmount += refundAmount;
            payment.Status = payment.RefundedAmount >= payment.Amount
                ? PaymentStatus.Refunded
                : PaymentStatus.PartiallyRefunded;

            updatedPayments.Add(payment);
            createdRefunds.Add(refund);
            remainingToRefund -= refundAmount;
        }

        if (createdRefunds.Count == 0)
        {
            return;
        }

        // Lưu Refund trước để PostgreSQL cấp Refund.Id thật (> 0) rồi mới đóng gói sự kiện RefundIssued vào Outbox
        await repository.SaveRefundsAsync(updatedPayments, createdRefunds, cancellationToken);

        var outboxMessages = createdRefunds.Select(refund =>
        {
            var integrationEvent = new RefundIssued(
                refund.Id,
                refund.PaymentId,
                evt.BookingId,
                refund.Amount);

            return new OutboxMessage
            {
                Id = Guid.NewGuid(),
                OccurredAtUtc = now,
                EventType = nameof(RefundIssued),
                PayloadJson = JsonSerializer.Serialize(integrationEvent)
            };
        }).ToList();

        await repository.AddOutboxMessagesAsync(outboxMessages, cancellationToken);
    }

    private static RefundReason ResolveRefundReason(string? reasonText)
    {
        if (string.IsNullOrWhiteSpace(reasonText))
        {
            return RefundReason.CustomerCancel;
        }

        if (reasonText.Contains("quá hạn giữ chỗ", StringComparison.OrdinalIgnoreCase)
            || reasonText.Contains("Quá 15 phút", StringComparison.OrdinalIgnoreCase))
        {
            return RefundReason.PaymentBookingMismatch;
        }

        if (reasonText.Contains("Chủ bãi", StringComparison.OrdinalIgnoreCase)
            || reasonText.Contains("hết chỗ", StringComparison.OrdinalIgnoreCase))
        {
            return RefundReason.LotFault;
        }

        return RefundReason.CustomerCancel;
    }
}

