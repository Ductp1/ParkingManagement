using System.Text.Json;
using AdminService.Application.Features.AuditLogs;
using AdminService.Domain.Entities;
using AdminService.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ParkingManagement.ServiceDefaults.Persistence;
using ParkingManagement.SharedKernel.Contracts;

namespace AdminService.Test;

/// <summary>US-100: tên và email người thao tác được lưu ngay lúc ghi audit.</summary>
public class AuditActorTests
{
    private sealed class Admin : ICurrentUser
    {
        public int? UserId => 1;
        public string? Email => "admin@it.test";
        public string? DisplayName => "Quản trị Smart Parking";
        public IReadOnlyList<string> Roles => ["Admin"];
        public int? OwnerProfileId => null;
        public bool IsAuthenticated => true;
    }

    private static AuditLogActorInterceptor Interceptor(ICurrentUser? user)
    {
        var services = new ServiceCollection();
        if (user is not null) services.AddSingleton(user);
        return new AuditLogActorInterceptor(services.BuildServiceProvider());
    }

    private sealed class StopBeforeDatabase : Exception;

    private sealed class Stop : Microsoft.EntityFrameworkCore.Diagnostics.SaveChangesInterceptor
    {
        public override ValueTask<Microsoft.EntityFrameworkCore.Diagnostics.InterceptionResult<int>> SavingChangesAsync(
            Microsoft.EntityFrameworkCore.Diagnostics.DbContextEventData eventData,
            Microsoft.EntityFrameworkCore.Diagnostics.InterceptionResult<int> result, CancellationToken cancellationToken = default)
            => throw new StopBeforeDatabase();
    }

    [Fact]
    public async Task Direct_log_gets_actor_only_when_request_user_is_the_actor()
    {
        var options = new DbContextOptionsBuilder<AdminDbContext>()
            .UseNpgsql("Host=audit-actor.invalid;Database=pm_admin_test;Timeout=1")
            .AddInterceptors(Interceptor(new Admin()), new Stop()).Options;
        await using var db = new AdminDbContext(options);
        var own = new AuditLog { SourceService = "AdminService", UserId = 1, Action = "User.Suspended", EntityName = "User" };
        var other = new AuditLog { SourceService = "AdminService", UserId = 9, Action = "PartnerApplication.Submitted", EntityName = "PartnerApplication" };
        db.AuditLogs.AddRange(own, other);

        await Assert.ThrowsAsync<StopBeforeDatabase>(() => db.SaveChangesAsync());

        Assert.Equal(("Quản trị Smart Parking", "admin@it.test"), (own.ActorName, own.ActorEmail));
        Assert.Null(other.ActorName);
    }

    [Theory]
    [InlineData("""{"UserId":1,"Action":"x"}""", "ActorName")]
    [InlineData("""{"userId":1,"action":"x"}""", "actorName")]
    public void Outbox_payload_keeps_its_casing(string payload, string property)
    {
        var stamped = AuditActorInterceptor.WithActor(payload, 1, "An", "a@it.test");

        Assert.Equal("An", JsonDocument.Parse(stamped).RootElement.GetProperty(property).GetString());
    }

    [Theory]
    [InlineData("""{"UserId":2}""")]
    [InlineData("""{"UserId":null}""")]
    public void Outbox_payload_of_someone_else_is_untouched(string payload)
        => Assert.Equal(payload, AuditActorInterceptor.WithActor(payload, 1, "An", "a@it.test"));

    [Fact]
    public void Ingested_event_keeps_actor()
    {
        var log = AuditLog.FromIntegrationEvent("PaymentService", 1, null, "Settlement.Approved", "Settlement", "STL-1", null, null, null, null,
            DateTime.UtcNow, "An", "a@it.test");

        Assert.Equal(("An", "a@it.test"), (log.ActorName, log.ActorEmail));
        var payload = JsonSerializer.Deserialize<AuditRecordedPayload>("""{"actorName":"An","actorEmail":"a@it.test"}""",
            new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        Assert.Equal("An", payload.ActorName);
    }
}
