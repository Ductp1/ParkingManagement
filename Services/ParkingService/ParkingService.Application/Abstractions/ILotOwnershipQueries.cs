namespace ParkingService.Application.Abstractions;

/// <summary>Thành phần của cấu trúc bãi: Lot → Zone → Floor → Slot.</summary>
public enum LotPart { Lot, Zone, Floor, Slot }

public interface ILotOwnershipQueries
{
    /// <summary>OwnerProfileId của bãi chứa thành phần này; null khi không tìm thấy.</summary>
    Task<int?> FindOwnerProfileIdAsync(LotPart part, int id, CancellationToken cancellationToken = default);
}
