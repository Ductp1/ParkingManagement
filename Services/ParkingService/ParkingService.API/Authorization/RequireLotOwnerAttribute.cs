using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Exceptions;
using ParkingService.Application.Abstractions;

namespace ParkingService.API.Authorization;

/// <summary>
/// Admin qua mọi bãi; chủ bãi chỉ thao tác trên bãi của mình (claim OwnerProfileId). Dùng cùng
/// [Authorize(Roles = "LotOwner,Admin")] để request ẩn danh / sai vai trò bị chặn trước.
/// </summary>
public sealed class RequireLotOwnerAttribute : TypeFilterAttribute
{
    public RequireLotOwnerAttribute(LotPart part, string routeKey) : base(typeof(Filter)) => Arguments = [part, routeKey];

    private sealed class Filter(LotPart part, string routeKey, ILotOwnershipQueries owners, ICurrentUser user) : IAsyncAuthorizationFilter
    {
        public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
        {
            if (context.Result is not null || user.Roles.Contains("Admin")) return;

            var id = int.Parse((string)context.RouteData.Values[routeKey]!);
            // Không tìm thấy (kể cả đã xóa mềm) → 404, không cho đi tiếp tới use case ghi dữ liệu.
            var ownerId = await owners.FindOwnerProfileIdAsync(part, id, context.HttpContext.RequestAborted)
                ?? throw new NotFoundException(part.ToString(), id);
            if (ownerId != user.OwnerProfileId) context.Result = new ForbidResult();
        }
    }
}
