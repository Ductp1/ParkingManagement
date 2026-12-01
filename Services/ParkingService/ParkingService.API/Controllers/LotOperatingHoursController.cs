using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using ParkingManagement.ServiceDefaults;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Exceptions;
using ParkingService.Application.Features.OperatingHours;

namespace ParkingService.API.Controllers;

/// <summary>
/// Controller quản lý lịch hoạt động theo từng thứ trong tuần của bãi xe (US-062, EP09).
/// Tuyến đường: /api/v1/parking-lots/{lotId:int}/operating-hours
/// BẢO MẬT (fix TV5/TV6 – SEC): GET công khai (tài xế cần xem giờ mở cửa) nhưng KHÔNG còn
/// nhận ownerProfileId do client gửi; PUT/DELETE (đổi giờ, xóa lịch ngoại lệ) yêu cầu đăng nhập
/// và ownerProfileId lấy CHỈ từ claim JWT (Admin thao tác hộ) — kiểm tra chủ sở hữu không còn
/// bị bỏ qua khi không có token.
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/parking-lots/{lotId:int}/operating-hours")]
public sealed class LotOperatingHoursController(
    IGetLotOperatingHoursUseCase getLotOperatingHours,
    IUpdateLotOperatingHoursUseCase updateLotOperatingHours,
    ICurrentUser currentUser) : ControllerBase
{
    private bool IsAdmin => currentUser.Roles.Contains("Admin");

    /// <summary>ownerProfileId bắt buộc từ claim JWT của chủ bãi — thiếu claim → 403.</summary>
    private int RequireOwnerProfileId => currentUser.OwnerProfileId
        ?? throw new ForbiddenException("Chỉ chủ bãi (token có OwnerProfileId) mới sửa được lịch hoạt động.");

    /// <summary>ownerId lấy từ token: LotOwner = claim (bắt buộc); Admin có thể không mang claim khi thao tác hộ → null.</summary>
    private int? EffectiveOwnerId => IsAdmin ? currentUser.OwnerProfileId : RequireOwnerProfileId;

    /// <summary>
    /// GET /api/v1/parking-lots/{lotId}/operating-hours
    /// Lấy lịch hoạt động đầy đủ cả tuần (7 ngày từ Thứ Hai đến Chủ Nhật) của bãi xe (công khai).
    /// Hỗ trợ cả Lịch tuần cơ sở và Lịch riêng theo tuần cụ thể (?year=2026&weekOfYear=46).
    /// Fix TV5/TV6: không nhận ownerProfileId từ query — anonymous xem lịch công khai, không bỏ qua kiểm tra chủ.
    /// </summary>
    [HttpGet]
    [ProducesResponseType<LotOperatingHoursWeeklyDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<LotOperatingHoursWeeklyDto>> Get(
        int lotId,
        [FromQuery] int? year = null,
        [FromQuery] int? weekOfYear = null,
        CancellationToken cancellationToken = default)
    {
        // Ẩn danh → null (chỉ xem dữ liệu công khai); đã đăng nhập chủ bãi → claim của token.
        var effectiveOwnerProfileId = currentUser.IsAuthenticated ? currentUser.OwnerProfileId : null;
        var result = await getLotOperatingHours.ExecuteAsync(lotId, effectiveOwnerProfileId, year, weekOfYear, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// PUT /api/v1/parking-lots/{lotId}/operating-hours
    /// Cập nhật / đồng bộ lịch hoạt động các ngày trong tuần của bãi xe (Batch Sync/Replace) — chỉ chủ bãi.
    /// Nếu có Year & WeekOfYear: Lưu vào lịch ngoại lệ tuần đó. Nếu không có: Lưu vào lịch cơ sở.
    /// </summary>
    [HttpPut]
    [Authorize]
    [ProducesResponseType<LotOperatingHoursWeeklyDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<LotOperatingHoursWeeklyDto>> Update(
        int lotId,
        [FromBody] UpdateLotOperatingHoursRequest request,
        CancellationToken cancellationToken)
    {
        // Fix TV5/TV6: bỏ qua request.OwnerProfileId do client gửi — luôn dùng claim trong token.
        var command = new UpdateLotOperatingHoursCommand(
            ParkingLotId: lotId,
            OwnerProfileId: EffectiveOwnerId,
            Schedule: request.Schedule,
            Year: request.Year,
            WeekOfYear: request.WeekOfYear,
            Reason: request.Reason);

        var result = await updateLotOperatingHours.ExecuteAsync(command, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// DELETE /api/v1/parking-lots/{lotId}/operating-hours/overrides
    /// Xóa toàn bộ cấu hình lịch ngoại lệ của tuần cụ thể để khôi phục về lịch cơ sở (chỉ chủ bãi).
    /// </summary>
    [HttpDelete("overrides")]
    [Authorize]
    [ProducesResponseType<LotOperatingHoursWeeklyDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<LotOperatingHoursWeeklyDto>> DeleteOverride(
        int lotId,
        [FromQuery] int year,
        [FromQuery] int weekOfYear,
        [FromServices] IDeleteLotOperatingHoursOverrideUseCase deleteOverrideUseCase,
        CancellationToken cancellationToken)
        => Ok(await deleteOverrideUseCase.ExecuteAsync(lotId, year, weekOfYear, EffectiveOwnerId, cancellationToken));
}
