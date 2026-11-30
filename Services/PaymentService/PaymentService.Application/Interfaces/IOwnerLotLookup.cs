namespace PaymentService.Application.Interfaces;

/// <summary>
/// Hỏi ParkingService xem bãi có thuộc chủ bãi đang đăng nhập không (US-070).
/// </summary>
public interface IOwnerLotLookup
{
    /// <summary>Không đọc được ParkingService → DependencyUnavailableException (503), không cho qua.</summary>
    Task<bool> OwnsLotAsync(int ownerProfileId, int parkingLotId, CancellationToken cancellationToken);
}
