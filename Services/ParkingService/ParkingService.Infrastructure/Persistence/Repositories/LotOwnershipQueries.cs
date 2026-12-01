using Microsoft.EntityFrameworkCore;
using ParkingService.Application.Abstractions;

namespace ParkingService.Infrastructure.Persistence.Repositories;

public sealed class LotOwnershipQueries(ParkingDbContext db) : ILotOwnershipQueries
{
    public Task<int?> FindOwnerProfileIdAsync(LotPart part, int id, CancellationToken cancellationToken = default)
    {
        var owners = part switch
        {
            LotPart.Lot => db.ParkingLots.Where(l => l.Id == id).Select(l => (int?)l.OwnerProfileId),
            LotPart.Zone => db.Zones.Where(z => z.Id == id).Select(z => (int?)z.ParkingLot.OwnerProfileId),
            LotPart.Floor => db.Floors.Where(f => f.Id == id).Select(f => (int?)f.Zone.ParkingLot.OwnerProfileId),
            _ => db.Slots.Where(s => s.Id == id).Select(s => (int?)s.Floor.Zone.ParkingLot.OwnerProfileId),
        };
        return owners.FirstOrDefaultAsync(cancellationToken);
    }
}
