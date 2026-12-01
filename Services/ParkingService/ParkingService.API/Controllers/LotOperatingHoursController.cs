using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using ParkingManagement.SharedKernel.Contracts;
using ParkingService.API.Authorization;
using ParkingService.Application.Abstractions;
using ParkingService.Application.Features.OperatingHours;

namespace ParkingService.API.Controllers;

/// <summary>
/// Controller quản lý lịch hoạt động theo từng thứ trong tuần của bãi xe (US-062, EP09).
/// Tuyến đường: /api/v1/parking-lots/{lotId:int}/operating-hours
/// </summary>
[ApiController]
[Route("api/v1/parking-lots/{lotId:int}/operating-hours")]
public sealed class LotOperatingHoursController(
    IGetLotOperatingHoursUseCase getLotOperatingHours,
    IUpdateLotOperatingHoursUseCase updateLotOperatingHours,
    ICurrentUser currentUser) : ControllerBase
{
    /// <summary>
    /// GET /api/v1/parking-lots/{lotId}/operating-hours
    /// Lấy lịch hoạt động đầy đủ cả tuần (7 ngày từ Thứ Hai đến Chủ Nhật) của bãi xe.
    /// Hỗ trợ cả Lịch tuần cơ sở và Lịch riêng theo tuần cụ thể (?year=2026&amp;weekOfYear=46).
    /// Công khai đọc lịch mở cửa cho Driver và GateService (LotDirectoryClient); riêng LotOwner đăng nhập bị ràng buộc theo bãi của mình.
    /// </summary>
    [HttpGet]
    [AllowAnonymous]
    [ProducesResponseType<LotOperatingHoursWeeklyDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<LotOperatingHoursWeeklyDto>> Get(
        int lotId,
        [FromQuery] int? ownerProfileId = null,
        [FromQuery] int? year = null,
        [FromQuery] int? weekOfYear = null,
        CancellationToken cancellationToken = default)
    {
        // Không nhận ownerProfileId từ query để vượt quyền; chỉ Admin (hoặc luồng public/nội bộ chưa auth) đọc trực tiếp.
        int? effectiveOwnerProfileId = null;
        if (currentUser.IsAuthenticated && currentUser.Roles.Contains("LotOwner") && !currentUser.IsAdmin())
        {
            if (currentUser.OwnerProfileId is not > 0) return Forbid();
            effectiveOwnerProfileId = currentUser.OwnerProfileId;
        }
        else if (currentUser.Roles.Contains("ParkingLotOwner") && !currentUser.IsAdmin())
        {
            if (currentUser.OwnerProfileId is not > 0) return Forbid();
            effectiveOwnerProfileId = currentUser.OwnerProfileId;
        }

        var result = await getLotOperatingHours.ExecuteAsync(lotId, effectiveOwnerProfileId, year, weekOfYear, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// PUT /api/v1/parking-lots/{lotId}/operating-hours
    /// Cập nhật / đồng bộ lịch hoạt động các ngày trong tuần của bãi xe (Batch Sync/Replace).
    /// Nếu có Year &amp; WeekOfYear: Lưu vào lịch ngoại lệ tuần đó. Nếu không có: Lưu vào lịch cơ sở.
    /// </summary>
    [HttpPut]
    [Authorize(Roles = "LotOwner,Admin")]
    [RequireLotOwner(LotPart.Lot, "lotId")]
    [ProducesResponseType<LotOperatingHoursWeeklyDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<LotOperatingHoursWeeklyDto>> Update(
        int lotId,
        [FromBody] UpdateLotOperatingHoursRequest request,
        CancellationToken cancellationToken)
    {
        if (!currentUser.TryResolveOwnerId(request.OwnerProfileId, out var effectiveOwnerProfileId))
            return Forbid();

        var command = new UpdateLotOperatingHoursCommand(
            ParkingLotId: lotId,
            OwnerProfileId: effectiveOwnerProfileId,
            Schedule: request.Schedule,
            Year: request.Year,
            WeekOfYear: request.WeekOfYear,
            Reason: request.Reason,
            IsAdmin: currentUser.IsAdmin());

        var result = await updateLotOperatingHours.ExecuteAsync(command, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// DELETE /api/v1/parking-lots/{lotId}/operating-hours/overrides
    /// Xóa toàn bộ cấu hình lịch ngoại lệ của tuần cụ thể để khôi phục về lịch cơ sở.
    /// </summary>
    [HttpDelete("overrides")]
    [Authorize(Roles = "LotOwner,Admin")]
    [RequireLotOwner(LotPart.Lot, "lotId")]
    [ProducesResponseType<LotOperatingHoursWeeklyDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<LotOperatingHoursWeeklyDto>> DeleteOverride(
        int lotId,
        [FromQuery] int year,
        [FromQuery] int weekOfYear,
        [FromQuery] int? ownerProfileId,
        [FromServices] IDeleteLotOperatingHoursOverrideUseCase deleteOverrideUseCase,
        CancellationToken cancellationToken)
    {
        if (!currentUser.TryResolveOwnerId(ownerProfileId, out var effectiveOwnerProfileId))
            return Forbid();

        var result = await deleteOverrideUseCase.ExecuteAsync(
            lotId, year, weekOfYear, effectiveOwnerProfileId, cancellationToken, currentUser.IsAdmin());
        return Ok(result);
    }
}
