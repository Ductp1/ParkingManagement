using ParkingManagement.SharedKernel.Exceptions;
using ParkingService.Application.Abstractions;

namespace ParkingService.Application.Features.PhysicalChanges;

public interface ICancelPhysicalChangeUseCase
{
    Task<LotPhysicalChangeDto> ExecuteAsync(
        int lotId,
        int changeId,
        CancelPhysicalChangeRequest request,
        int? ownerProfileId = null,
        CancellationToken cancellationToken = default,
        bool isAdmin = false);
}

/// <summary>
/// USE CASE: Hủy đợt thay đổi vật lý khi chủ bãi hoãn hoặc không thực hiện thi công (US-061).
/// </summary>
public sealed class CancelPhysicalChangeUseCase(ILotPhysicalChangeRepository repository) : ICancelPhysicalChangeUseCase
{
    public async Task<LotPhysicalChangeDto> ExecuteAsync(
        int lotId,
        int changeId,
        CancelPhysicalChangeRequest request,
        int? ownerProfileId = null,
        CancellationToken cancellationToken = default,
        bool isAdmin = false)
    {
        var lot = await repository.GetLotByIdAsync(lotId, cancellationToken);
        if (lot == null)
            throw new NotFoundException("Bãi đỗ xe", lotId);

        OwnerAccessGuard.EnsureOwner(lot.OwnerProfileId, ownerProfileId, isAdmin);

        var change = await repository.GetByIdAsync(changeId, cancellationToken);
        if (change == null || change.ParkingLotId != lotId)
            throw new NotFoundException("Đợt thay đổi vật lý", changeId);

        change.Cancel(request.Reason);

        await repository.UpdateAsync(change, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);

        return change.ToDto(DateTime.UtcNow);
    }
}
