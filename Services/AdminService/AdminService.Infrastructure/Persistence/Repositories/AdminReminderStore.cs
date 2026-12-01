using AdminService.Application.Features.Notifications;
using AdminService.Domain.Entities;
using AdminService.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace AdminService.Infrastructure.Persistence.Repositories;

public sealed class AdminReminderStore(AdminDbContext db) : IAdminReminderStore
{
    public async Task<IReadOnlyList<ExpiringLotContract>> ListExpiringContractsAsync(DateOnly from, DateOnly to,
        CancellationToken cancellationToken)
        => await db.LotContracts.AsNoTracking()
            .Where(c => c.Status == LotContractStatus.Signed)
            .SelectMany(c => c.Versions
                .Where(v => v.Status == LotContractVersionStatus.Current && v.EffectiveTo >= from && v.EffectiveTo <= to)
                .Select(v => new ExpiringLotContract(c.Id, c.KybApplicationId, c.ContractNumber, c.LotName, v.EffectiveTo!.Value)))
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<AuditLog>> ListKybLogsAsync(DateTime sinceUtc, CancellationToken cancellationToken)
        => await db.AuditLogs.AsNoTracking()
            .Where(a => a.SourceService == "ParkingService" && a.EntityName == "KybApplication" && a.CreatedAtUtc >= sinceUtc)
            .ToListAsync(cancellationToken);

    public Task<bool> WasRemindedAsync(string action, string entityId, string key, CancellationToken cancellationToken)
        => db.AuditLogs.AnyAsync(a => a.Action == action && a.EntityId == entityId && a.Reason == key, cancellationToken);

    public async Task AddAsync(AuditLog reminder, CancellationToken cancellationToken)
    {
        db.AuditLogs.Add(reminder);
        await db.SaveChangesAsync(cancellationToken);
    }
}
