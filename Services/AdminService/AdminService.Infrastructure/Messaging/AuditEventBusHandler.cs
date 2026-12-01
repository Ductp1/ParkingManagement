using System.Text.Json;
using AdminService.Application.Features.AuditLogs;
using AdminService.Application.Features.Notifications;
using AdminService.Domain.Entities;
using AdminService.Infrastructure.Persistence;
using Microsoft.Extensions.Logging;
using ParkingManagement.ServiceDefaults.Messaging;
using BusEnvelope = ParkingManagement.ServiceDefaults.Messaging.IntegrationEventEnvelope;

namespace AdminService.Infrastructure.Messaging;

/// <summary>
/// T-802 qua RabbitMQ: các service gửi AuditRecorded lên exchange chung, AdminService nhận ở hàng đợi "admin.audit" rồi chạy
/// đúng use case của endpoint nội bộ (ghi AuditLogs + báo Admin hồ sơ KYB). Chống trùng và transaction do TransactionalInbox
/// (RabbitMqInboxConsumer) giữ, nên cổng inbox ở đây chỉ ghi dòng audit.
/// </summary>
public sealed class AuditEventBusHandler(AdminDbContext db, TimeProvider timeProvider, ILogger<RecordAuditEventUseCase> logger,
    KybAuditAlerts kybAlerts) : IIntegrationEventHandler
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task HandleAsync(BusEnvelope integrationEvent, CancellationToken ct)
    {
        // Broker là kênh nội bộ tin cậy (không có khóa riêng từng service như HTTP): người gửi là sourceService trong payload.
        var source = integrationEvent.Payload.TryGetProperty("sourceService", out var s) ? s.GetString() : null;
        var useCase = new RecordAuditEventUseCase(new LogOnly(db), timeProvider, logger, kybAlerts);
        await useCase.ExecuteAsync(new(source ?? string.Empty, integrationEvent.EventId.ToString(),
            JsonSerializer.Serialize(integrationEvent, Json)), ct);
    }

    private sealed class LogOnly(AdminDbContext db) : IAuditEventInboxRepository
    {
        public Task<bool> HasReceivedAsync(Guid eventId, CancellationToken cancellationToken) => Task.FromResult(false);

        public async Task<bool> TryRecordAsync(Guid eventId, AuditLog auditLog, DateTime receivedAtUtc, CancellationToken cancellationToken)
        {
            db.AuditLogs.Add(auditLog);
            await db.SaveChangesAsync(cancellationToken);
            return true;
        }
    }
}
