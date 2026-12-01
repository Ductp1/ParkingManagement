using ParkingManagement.SharedKernel.Contracts;

namespace ParkingService.API.Authorization;

/// <summary>
/// Chuẩn hóa lấy OwnerProfileId từ JWT token: chủ bãi luôn dùng claim OwnerProfileId của mình
/// (bỏ qua giá trị do client truyền lên); chỉ Admin được phép bỏ qua hoặc chỉ định chủ bãi khác.
/// </summary>
internal static class OwnerScopeExtensions
{
    public static bool IsAdmin(this ICurrentUser user) => user.Roles.Contains("Admin");

    public static bool TryResolveOwnerId(this ICurrentUser user, int? requestedOwnerProfileId, out int? effectiveOwnerId)
    {
        if (user.IsAdmin())
        {
            effectiveOwnerId = requestedOwnerProfileId;
            return true;
        }

        if (user.OwnerProfileId is > 0)
        {
            effectiveOwnerId = user.OwnerProfileId;
            return true;
        }

        effectiveOwnerId = null;
        return false;
    }
}
