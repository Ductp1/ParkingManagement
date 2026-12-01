using System.Text.Json;
using Microsoft.Extensions.Logging;
using ParkingManagement.ServiceDefaults.Messaging;
using ParkingManagement.SharedKernel.Contracts;
using PaymentService.Application.Features.Refunds;

namespace PaymentService.Infrastructure.Integrations;

/// <summary>
/// Consumer lắng nghe các sự kiện tích hợp từ RabbitMQ cho PaymentService (chạy bên trong transaction của TransactionalInbox).
/// </summary>
public sealed class PaymentIntegrationEventHandler(
    IProcessBookingCancelledRefundUseCase bookingCancelledRefund,
    ILogger<PaymentIntegrationEventHandler> logger) : IIntegrationEventHandler
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task HandleAsync(IntegrationEventEnvelope envelope, CancellationToken cancellationToken)
    {
        switch (envelope.EventType)
        {
            case nameof(BookingCancelled):
            {
                var evt = JsonSerializer.Deserialize<BookingCancelled>(envelope.Payload.GetRawText(), Json)
                          ?? throw new JsonException("Payload BookingCancelled rỗng hoặc sai định dạng.");

                await bookingCancelledRefund.ExecuteAsync(evt, cancellationToken);
                logger.LogInformation(
                    "Đã xử lý BookingCancelled {EventId} cho BookingId={BookingId}, RefundAmount={RefundAmount}.",
                    envelope.EventId, evt.BookingId, evt.RefundAmount);
                break;
            }

            default:
                logger.LogInformation(
                    "Event {EventType} (eventId={EventId}) chưa thuộc phạm vi xử lý của PaymentService — bỏ qua.",
                    envelope.EventType, envelope.EventId);
                break;
        }
    }
}

