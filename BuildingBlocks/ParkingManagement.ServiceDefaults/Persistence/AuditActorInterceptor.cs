using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Domain;

namespace ParkingManagement.ServiceDefaults.Persistence;

/// <summary>
/// Sự kiện AuditRecorded sắp ghi vào outbox: nếu người trong request chính là người thao tác (UserId trùng) thì gắn
/// ActorName / ActorEmail. Ngoài request (worker) hoặc ghi thay người khác thì giữ nguyên.
/// </summary>
public sealed class AuditActorInterceptor(IServiceProvider services) : SaveChangesInterceptor
{
    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Stamp(eventData.Context);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        Stamp(eventData.Context);
        return ValueTask.FromResult(result);
    }

    private void Stamp(DbContext? context)
    {
        if (context is null || services.GetService<ICurrentUser>() is not { UserId: { } userId } user) return;
        foreach (var entry in context.ChangeTracker.Entries<OutboxMessage>())
        {
            if (entry.State == EntityState.Added && entry.Entity.EventType == nameof(AuditRecorded))
                entry.Entity.PayloadJson = WithActor(entry.Entity.PayloadJson, userId, user.DisplayName, user.Email);
        }
    }

    /// <summary>Trả payload đã gắn tên người thao tác, giữ kiểu đặt tên (PascalCase / camelCase) của payload gốc.</summary>
    public static string WithActor(string payloadJson, int userId, string? name, string? email)
    {
        if (JsonNode.Parse(payloadJson) is not JsonObject payload) return payloadJson;
        var camel = payload.ContainsKey("userId");
        if (payload[camel ? "userId" : "UserId"] is not JsonValue value || !value.TryGetValue<int>(out var actorId) || actorId != userId)
            return payloadJson;
        payload[camel ? "actorName" : "ActorName"] ??= Limit(name, 200);
        payload[camel ? "actorEmail" : "ActorEmail"] ??= Limit(email, 256);
        return payload.ToJsonString();
    }

    private static string? Limit(string? value, int max)
        => string.IsNullOrWhiteSpace(value) ? null : value.Length <= max ? value : value[..max];
}
