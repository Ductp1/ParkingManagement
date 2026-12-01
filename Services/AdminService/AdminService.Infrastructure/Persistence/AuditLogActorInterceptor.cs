using AdminService.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using ParkingManagement.SharedKernel.Contracts;

namespace AdminService.Infrastructure.Persistence;

/// <summary>
/// Dòng audit AdminService ghi trực tiếp: gắn tên + email khi người trong request chính là người thao tác.
/// Dòng nhận từ service khác đã mang sẵn tên trong sự kiện; dòng của worker không có người.
/// </summary>
public sealed class AuditLogActorInterceptor(IServiceProvider services) : SaveChangesInterceptor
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
        foreach (var entry in context.ChangeTracker.Entries<AuditLog>())
        {
            if (entry.State != EntityState.Added || entry.Entity.UserId != userId) continue;
            entry.Entity.ActorName ??= Limit(user.DisplayName, 200);
            entry.Entity.ActorEmail ??= Limit(user.Email, 256);
        }
    }

    private static string? Limit(string? value, int max)
        => string.IsNullOrWhiteSpace(value) ? null : value.Length <= max ? value : value[..max];
}
