using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ParkingManagement.ServiceDefaults;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Exceptions;
using ParkingService.Application.Features.LotOperations;

namespace ParkingService.API.Controllers;

public sealed record EmergencyStopRequest(string Reason, bool Confirm = true);
public sealed record EmergencyResumeRequest(string Reason);

/// <summary>
/// US-067/068/069 – Vận hành bãi: dashboard tổng quan real-time, heartbeat thiết bị,
/// Emergency Stop (đóng/gỡ khẩn cấp) + lịch sử audit. Route dưới "parking-lots"
/// để Gateway (:5000) chuyển sang ParkingService (:5103).
/// Controller không bắt try/catch — ExceptionHandlingMiddleware map
/// ValidationException → 400, NotFoundException → 404.
/// BẢO MẬT (fix TV5/TV6 – SEC): yêu cầu đăng nhập JWT; actor lấy từ claim token (không client gửi);
/// Emergency Stop/Resume chỉ Admin/Staff/LotOwner và LotOwner CHỈ trên bãi của mình (so OwnerProfileId);
/// operations-status giữ ẩn danh vì là endpoint nội bộ service-to-service (Booking/Gate pull).
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/parking-lots/{lotId:int}")]
public sealed class LotOperationsController(
    IGetOperationsOverviewUseCase getOverview,
    IRecordHeartbeatUseCase recordHeartbeat,
    IEmergencyStopUseCase emergencyStop,
    ILiftEmergencyStopUseCase liftEmergencyStop,
    IGetEmergencyLogsUseCase emergencyLogs,
    IGetOperationalStatusUseCase operationalStatus,
    ICurrentUser currentUser) : ControllerBase
{
    private bool IsStaffOrAdmin => currentUser.Roles.Contains("Staff") || currentUser.Roles.Contains("Admin");
    private bool IsLotOwner => currentUser.Roles.Contains("LotOwner");

    /// <summary>userId bắt buộc từ claim của JWT — token không mang sub hợp lệ là lỗi cấu hình → 403.</summary>
    private int RequireActorUserId => currentUser.UserId
        ?? throw new ForbiddenException("Token không chứa userId (sub) hợp lệ.");

    /// <summary>GET /api/v1/parking-lots/{lotId}/dashboard – tổng quan vận hành (US-067).</summary>
    [HttpGet("dashboard")]
    [ProducesResponseType<OperationsOverviewDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<OperationsOverviewDto>> Dashboard(int lotId, CancellationToken cancellationToken)
        => Ok(await getOverview.ExecuteAsync(lotId, cancellationToken));

    /// <summary>
    /// POST /api/v1/parking-lots/{lotId}/heartbeat – thiết bị/bãi báo còn sống (US-068, 60s/lần).
    /// 200 kèm recoveredFromStale=true khi bãi vừa phục hồi (đã phát LotDataRecovered).
    /// </summary>
    [HttpPost("heartbeat")]
    [ProducesResponseType<HeartbeatResult>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<HeartbeatResult>> Heartbeat(int lotId, CancellationToken cancellationToken)
        => Ok(await recordHeartbeat.ExecuteAsync(lotId, cancellationToken));

    /// <summary>
    /// POST /api/v1/parking-lots/{lotId}/emergency-stop – đóng bãi khẩn cấp (US-069).
    /// Body: { reason (≥5 ký tự), confirm (true) }. 200 kèm số booking bị ảnh hưởng;
    /// sự kiện LotEmergencyStopped → NotificationService fan-out đa kênh (US-086).
    /// Fix TV5/TV6: chỉ Admin/Staff/LotOwner; LotOwner chỉ đóng bãi của mình (claim OwnerProfileId).
    /// </summary>
    [HttpPost("emergency-stop")]
    [ProducesResponseType<EmergencyStopResult>(StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<EmergencyStopResult>> EmergencyStop(
        int lotId, [FromBody] EmergencyStopRequest request, CancellationToken cancellationToken)
    {
        EnsureCanOperateLot();
        return Ok(await emergencyStop.ExecuteAsync(lotId, ResolveActorUserId(), ResolveActorRole(),
            request.Reason, request.Confirm, currentUser.OwnerProfileId, cancellationToken));
    }

    /// <summary>POST /api/v1/parking-lots/{lotId}/emergency-resume – gỡ đóng bãi khẩn cấp (US-069). Phân quyền như emergency-stop.</summary>
    [HttpPost("emergency-resume")]
    [ProducesResponseType<LiftEmergencyStopResult>(StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LiftEmergencyStopResult>> EmergencyResume(
        int lotId, [FromBody] EmergencyResumeRequest request, CancellationToken cancellationToken)
    {
        EnsureCanOperateLot();
        return Ok(await liftEmergencyStop.ExecuteAsync(lotId, ResolveActorUserId(), ResolveActorRole(),
            request.Reason, currentUser.OwnerProfileId, cancellationToken));
    }

    /// <summary>GET /api/v1/parking-lots/{lotId}/emergency-logs?take=20 – lịch sử audit Emergency Stop (Staff/Admin).</summary>
    [HttpGet("emergency-logs")]
    [ProducesResponseType<IReadOnlyList<EmergencyStopLogDto>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<EmergencyStopLogDto>>> EmergencyLogs(
        int lotId, [FromQuery] int take = 20, CancellationToken cancellationToken = default)
    {
        if (!IsStaffOrAdmin)
            throw new ForbiddenException("Chỉ nhân viên hoặc quản trị viên xem được lịch sử Emergency Stop.");
        return Ok(await emergencyLogs.ExecuteAsync(lotId, take, cancellationToken));
    }

    /// <summary>
    /// GET /api/v1/parking-lots/{lotId}/operations-status – trạng thái vận hành rút gọn (US-069).
    /// Endpoint nội bộ service-to-service: BookingService chặn tạo booking mới, GateService chặn
    /// xe vào khi bãi đang TẠM ĐÓNG KHẨN CẤP. Pull real-time (không qua event → luôn tươi).
    /// Giữ [AllowAnonymous]: BookingService/GateService pull định kỳ, không mang token người dùng.
    /// </summary>
    [HttpGet("operations-status")]
    [AllowAnonymous]
    [ProducesResponseType<LotOperationalStatusDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LotOperationalStatusDto>> OperationalStatus(
        int lotId, CancellationToken cancellationToken)
    {
        var status = await operationalStatus.ExecuteAsync(lotId, cancellationToken);
        return status is null ? NotFound() : Ok(status);
    }

    /// <summary>Emergency Stop/Resume: chỉ Admin/Staff/LotOwner — Driver/vô danh → 403 (fix TV5/TV6).</summary>
    private void EnsureCanOperateLot()
    {
        if (!IsStaffOrAdmin && !IsLotOwner)
            throw new ForbiddenException("Chỉ chủ bãi, nhân viên hoặc quản trị viên được thao tác đóng/gỡ bãi.");
    }

    /// <summary>Actor từ JWT (UserId); [Authorize] đảm bảo đã đăng nhập. Role ưu tiên Admin &gt; LotOwner &gt; Staff.</summary>
    private int ResolveActorUserId() => currentUser.UserId ?? 0;

    private string ResolveActorRole()
    {
        var roles = currentUser.Roles;
        if (roles.Contains("Admin")) return "Admin";
        if (roles.Contains("LotOwner")) return "LotOwner";
        if (roles.Contains("Staff")) return "Staff";
        return roles.Count > 0 ? roles[0] : "System";
    }
}