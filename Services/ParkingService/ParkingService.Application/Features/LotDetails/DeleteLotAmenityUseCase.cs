using ParkingManagement.SharedKernel.Exceptions;
using ParkingService.Application.Abstractions;

namespace ParkingService.Application.Features.LotDetails;

public interface IDeleteLotAmenityUseCase
{
    Task ExecuteAsync(
        int lotId,
        string code,
        int? ownerProfileId = null,
        CancellationToken cancellationToken = default,
        bool isAdmin = false);
}

public sealed class DeleteLotAmenityUseCase(ILotDetailsRepository repository) : IDeleteLotAmenityUseCase
{
    public async Task ExecuteAsync(
        int lotId,
        string code,
        int? ownerProfileId = null,
        CancellationToken cancellationToken = default,
        bool isAdmin = false)
    {
        var lot = await repository.GetLotByIdAsync(lotId, cancellationToken);
        if (lot == null)
            throw new NotFoundException("Bãi đỗ xe", lotId);

        OwnerAccessGuard.EnsureOwner(lot.OwnerProfileId, ownerProfileId, isAdmin);

        if (string.IsNullOrWhiteSpace(code))
            throw new ValidationException("Mã tiện ích không được để trống.");

        var normalizedCode = code.Trim().ToUpperInvariant();
        var amenity = await repository.GetAmenityByCodeAsync(lotId, normalizedCode, cancellationToken);
        if (amenity == null)
            throw new NotFoundException("Tiện ích", normalizedCode);

        await repository.DeleteAmenityAsync(amenity, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);
    }
}
