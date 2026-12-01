using ParkingManagement.SharedKernel.Exceptions;

namespace ParkingService.Application.Abstractions;

/// <summary>
/// Kiểm tra quyền sở hữu bãi đỗ ở lớp Application.
/// Chỉ bỏ qua khi caller thực sự là Admin (isAdmin = true); không bao giờ bỏ qua khi ownerProfileId null hoặc &lt;= 0.
/// </summary>
internal static class OwnerAccessGuard
{
    public static void EnsureOwner(int lotOwnerProfileId, int? callerOwnerProfileId, bool isAdmin, string? mismatchMessage = null, bool useConflictOnMismatch = false)
    {
        if (isAdmin) return;

        if (callerOwnerProfileId is not > 0)
            throw new ForbiddenException("Bạn không có quyền thao tác trên bãi xe này.");

        if (lotOwnerProfileId != callerOwnerProfileId.Value)
        {
            var message = mismatchMessage ?? "Bạn không có quyền thao tác trên bãi xe này.";
            if (useConflictOnMismatch) throw new ConflictException(message);
            throw new ForbiddenException(message);
        }
    }
}
