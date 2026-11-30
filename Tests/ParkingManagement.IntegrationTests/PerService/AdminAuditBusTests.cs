using System.Text.Json;
using AdminService.Infrastructure.Messaging;
using AdminService.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ParkingManagement.ServiceDefaults.Messaging;
using ParkingManagement.SharedKernel.Contracts;

namespace ParkingManagement.IntegrationTests.PerService;

/// <summary>
/// AuditRecorded đến qua RabbitMQ (lỗi 30/11: không ai nghe nên Admin không nhận thông báo KYB). Chạy đúng phần xử lý của
/// consumer trên Postgres thật: transaction + inbox chống trùng, ghi AuditLogs, báo Admin.
/// </summary>
// Dùng chung fixture của collection "Admin API": fixture ghi biến môi trường khóa JWT cho cả tiến trình, hai bản chạy song
// song thì request của nhau bị 401 (CI 30/11).
[Collection("Admin API")]
public sealed class AdminAuditBusTests(AdminApiFixture fixture)
{
    [Fact]
    public async Task Kyb_submit_from_the_bus_is_logged_once_and_alerts_admins()
    {
        var audit = new AuditRecorded("ParkingService", 55, "KybApplication.Submitted", "KybApplication", "4711", "{}",
            "{\"status\":\"Submitted\",\"lotName\":\"Bãi Bus Test\",\"totalSlots\":60}", null)
        { OccurredAtUtc = DateTime.UtcNow };
        var envelope = new IntegrationEventEnvelope(audit.EventId, nameof(AuditRecorded), audit.OccurredAtUtc,
            JsonSerializer.SerializeToElement(audit, new JsonSerializerOptions(JsonSerializerDefaults.Web)));

        for (var delivery = 0; delivery < 2; delivery++)
        {
            await using var scope = fixture.AdminServices.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AdminDbContext>();
            var handler = ActivatorUtilities.CreateInstance<AuditEventBusHandler>(scope.ServiceProvider);
            await db.ApplyOnceAsync(envelope.EventId, ct => handler.HandleAsync(envelope, ct), CancellationToken.None);
        }

        await using var check = fixture.AdminServices.CreateAsyncScope();
        var logs = check.ServiceProvider.GetRequiredService<AdminDbContext>().AuditLogs;
        Assert.Equal(1, await logs.CountAsync(a => a.EntityName == "KybApplication" && a.EntityId == "4711"));
        Assert.Single(fixture.Notifications.Sent, n => n.TemplateKey == "KYB_SUBMITTED" && n.Body.Contains("Bãi Bus Test"));
    }
}
