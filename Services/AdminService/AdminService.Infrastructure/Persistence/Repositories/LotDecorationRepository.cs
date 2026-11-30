using AdminService.Application.Features.Decorations;
using AdminService.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace AdminService.Infrastructure.Persistence.Repositories;

public sealed class LotDecorationRepository(AdminDbContext db) : ILotDecorationRepository
{
    public async Task<IReadOnlyList<LotDecoration>> ListByLotAsync(int parkingLotId, CancellationToken cancellationToken)
        => await db.LotDecorations.AsNoTracking().Where(d => d.ParkingLotId == parkingLotId)
            .OrderBy(d => d.Id).ToListAsync(cancellationToken);

    public Task<LotDecoration?> GetAsync(int id, CancellationToken cancellationToken)
        => db.LotDecorations.FirstOrDefaultAsync(d => d.Id == id, cancellationToken);

    public Task<int> CountByLotAsync(int parkingLotId, CancellationToken cancellationToken)
        => db.LotDecorations.CountAsync(d => d.ParkingLotId == parkingLotId, cancellationToken);

    public void Add(LotDecoration decoration) => db.LotDecorations.Add(decoration);
    public void Remove(LotDecoration decoration) => db.LotDecorations.Remove(decoration);
    public void AddAudit(AuditLog auditLog) => db.AuditLogs.Add(auditLog);
    public Task SaveChangesAsync(CancellationToken cancellationToken) => db.SaveChangesAsync(cancellationToken);
}
