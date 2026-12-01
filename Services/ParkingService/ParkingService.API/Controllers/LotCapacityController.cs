using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using ParkingManagement.ServiceDefaults;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Exceptions;
using ParkingService.Application.Features.Capacity;

namespace ParkingService.API.Controllers;

/// <summary>
/// Controller quản lý cấu hình sức chứa & vùng đệm cho khách vãng lai (UI-26, EP10).
/// Tuyến đường: /api/v1/parking-lots/{lotId:int}/capacity-config
/// BẢO MẬT (fix TV5/TV6 – SEC): yêu cầu đăng nhập; ownerProfileId lấy CHỈ từ claim JWT
/// (Admin được chỉ định hộ) — hết nhận ownerProfileId do client gửi qua query/body nên
/// không ai tự xưng chủ bãi để xem/sửa cấu hình sức chứa của bãi người khác.
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/parking-lots/{lotId:int}/capacity-config")]
public sealed class LotCapacityController(
    IGetLotCapacityConfigUseCase getLotCapacityConfig,
    IUpdateLotCapacityConfigUseCase updateLotCapacityConfig,
    ICurrentUser currentUser) : ControllerBase
{
    private bool IsAdmin => currentUser.Roles.Contains("Admin");

    /// <summary>ownerProfileId bắt buộc từ claim JWT của chủ bãi — thiếu claim → 403.</summary>
    private int RequireOwnerProfileId => currentUser.OwnerProfileId
        ?? throw new ForbiddenException("Chỉ chủ bãi (token có OwnerProfileId) mới truy cập cấu hình sức chứa.");

    /// <summary>
    /// GET /api/v1/parking-lots/{lotId}/capacity-config
    /// Lấy cấu hình sức chứa, hạn ngạch online và tỷ lệ vùng đệm vãng lai của bãi xe (của mình).
    /// Tự động khởi tạo cấu hình an toàn mặc định (Auto-Provisioning) nếu bãi xe mới chưa có cấu hình.
    /// </summary>
    [HttpGet]
    [ProducesResponseType<LotCapacityConfigDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<LotCapacityConfigDto>> Get(
        int lotId,
        CancellationToken cancellationToken)
    {
        var effectiveOwnerProfileId = IsAdmin ? currentUser.OwnerProfileId : RequireOwnerProfileId;
        var result = await getLotCapacityConfig.ExecuteAsync(lotId, effectiveOwnerProfileId, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// PUT /api/v1/parking-lots/{lotId}/capacity-config
    /// Cập nhật cấu hình sức chứa & tỷ lệ vùng đệm an toàn cho khách vãng lai (bãi của mình).
    /// </summary>
    [HttpPut]
    [ProducesResponseType<LotCapacityConfigDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<LotCapacityConfigDto>> Update(
        int lotId,
        [FromBody] UpdateLotCapacityConfigRequest request,
        CancellationToken cancellationToken)
    {
        // Fix TV5/TV6: bỏ qua request.OwnerProfileId do client gửi — luôn dùng claim trong token
        // (Admin có thể không mang claim owner khi thao tác hộ → để null nhưng Admin được thông qua
        // ở use case; LotOwner bắt buộc có claim).
        var effectiveOwnerProfileId = IsAdmin ? currentUser.OwnerProfileId : RequireOwnerProfileId;
        var command = new UpdateLotCapacityConfigCommand(
            ParkingLotId: lotId,
            OwnerProfileId: effectiveOwnerProfileId,
            OnlineQuota: request.OnlineQuota,
            WalkInBufferPercent: request.WalkInBufferPercent,
            OnlineLockThreshold: request.OnlineLockThreshold,
            InstantBookingPaused: request.InstantBookingPaused);

        var result = await updateLotCapacityConfig.ExecuteAsync(command, cancellationToken);
        return Ok(result);
    }
}
