using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NotificationService.Application.Features;
using NotificationService.Application.Features.Dispatcher;
using NotificationService.Application.Features.DeviceTokens;
using NotificationService.Application.Features.Notifications;
using NotificationService.Application.Features.Preferences;
using ParkingManagement.ServiceDefaults;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Exceptions;

namespace NotificationService.API.Controllers;

/// <summary>
/// Notification Management API. Module: TV6 (S1-T602, S2+).
/// Controller KHÔNG bắt try/catch – ExceptionHandlingMiddleware (ServiceDefaults) map:
/// ValidationException → 400 ProblemDetails, NotFoundException → 404, còn lại → 500.
/// POST /send trả kết quả CÓ CẤU TRÚC: status = Sent | Pending (lỗi tạm thời, còn retry)
/// | Failed (lỗi vĩnh viễn) để client/monitoring phân biệt rõ ràng.
/// BẢO MẬT (fix TV6 – SEC): toàn bộ endpoint yêu cầu đăng nhập JWT ([Authorize]); identity user
/// lấy CHỈ từ claim của token (ICurrentUser.UserId) — không tin userId do client gửi trên
/// query/body nên không ai đọc hộp thư hay đổi cài đặt của người khác được. POST /send cho phép
/// Admin gửi hộ bất kỳ ai; người dùng thường bị ép target = chính mình (vẫn dùng cho flow
/// "Đặt chỗ thành công" phía client). GET delivery-status chỉ phục vụ Staff/Admin.
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/notifications")]
public sealed class NotificationsController(
    IGetInboxUseCase getInbox,
    INotificationDispatcher dispatcher,
    IMarkNotificationAsReadUseCase markAsRead,
    IGetNotificationPreferencesUseCase getPreferences,
    IUpdateNotificationPreferencesUseCase updatePreferences,
    Application.Features.Tracking.IGetDeliveryStatusUseCase deliveryStatus,
    ICurrentUser currentUser
) : ControllerBase
{
    private bool IsStaffOrAdmin => currentUser.Roles.Contains("Staff") || currentUser.Roles.Contains("Admin");
    private bool IsAdmin => currentUser.Roles.Contains("Admin");

    /// <summary>userId bắt buộc từ claim của JWT — token không mang sub hợp lệ là lỗi cấu hình → 403.</summary>
    private int RequireUserId => currentUser.UserId
        ?? throw new ForbiddenException("Token không chứa userId (sub) hợp lệ.");

    /// <summary>GET /api/v1/notifications?unreadOnly&amp;page&amp;pageSize – hộp thư của CHÍNH MÌNH (fix TV6: bỏ userId từ query).</summary>
    [HttpGet]
    public async Task<ActionResult<NotificationInboxDto>> Inbox(
        [FromQuery] bool unreadOnly = false,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default
    ) => Ok(await getInbox.ExecuteAsync(RequireUserId, unreadOnly, page, pageSize, cancellationToken));

    /// <summary>PUT /api/v1/notifications/{id}/read – đánh dấu đã đọc (chỉ thông báo của chính mình). 404 nếu không thuộc user.</summary>
    [HttpPut("{notificationId}/read")]
    public async Task<ActionResult> MarkAsRead(
        [FromRoute] int notificationId,
        CancellationToken cancellationToken = default
    )
    {
        await markAsRead.ExecuteAsync(notificationId, RequireUserId, cancellationToken);
        return NoContent();
    }

    /// <summary>
    /// POST /api/v1/notifications/send – gửi thông báo (yêu cầu đăng nhập).
    /// Người dùng thường CHỈ gửi được cho chính mình (request.UserId bị ép bằng claim token);
    /// Admin được chỉ định userId bất kỳ (CSKH/gửi hộ). Kết quả có cấu trúc:
    /// status = Sent | Pending (lỗi tạm thời → retry job xử lý tiếp) | Failed (lỗi vĩnh viễn, kèm message).
    /// Sai input → 400 ProblemDetails (middleware).
    /// </summary>
    [HttpPost("send")]
    public async Task<ActionResult<SendNotificationResponse>> Send(
        [FromBody] SendNotificationRequest request,
        CancellationToken cancellationToken = default
    )
    {
        var effectiveRequest = IsAdmin ? request : request with { UserId = RequireUserId };
        return Ok(await dispatcher.SendAsync(effectiveRequest, cancellationToken));
    }

    /// <summary>GET /api/v1/notifications/preferences – cài đặt thông báo của chính mình (persist thật).</summary>
    [HttpGet("preferences")]
    public async Task<ActionResult<GetPreferencesResponse>> GetPreferences(
        CancellationToken cancellationToken = default
    ) => Ok(await getPreferences.ExecuteAsync(RequireUserId, cancellationToken));

    /// <summary>PUT /api/v1/notifications/preferences – chỉ các flag gửi rõ ràng mới được cập nhật (của chính mình).</summary>
    [HttpPut("preferences")]
    public async Task<ActionResult> UpdatePreferences(
        [FromBody] UpdatePreferencesRequest request,
        CancellationToken cancellationToken = default
    )
    {
        await updatePreferences.ExecuteAsync(RequireUserId, request, cancellationToken);
        return NoContent();
    }

    /// <summary>
    /// GET /api/v1/notifications/delivery-status?eventId={guid} – US-086: theo dõi trạng thái gửi
    /// của 1 event khẩn cấp theo từng kênh (Sent/Pending/Failed, retry, lastError).
    /// Quét notification có DedupeKey bắt đầu "evt:{eventId}:". Fix TV6: chỉ Staff/Admin
    /// (chủ bãi xem trạng thái đợt của mình qua emergency-alerts/{batchKey}/delivery-status có phân quyền riêng).
    /// </summary>
    [HttpGet("delivery-status")]
    public async Task<ActionResult<Application.Features.Tracking.DeliveryStatusDto>> DeliveryStatus(
        [FromQuery] Guid eventId,
        CancellationToken cancellationToken = default
    )
    {
        if (!IsStaffOrAdmin)
            throw new ForbiddenException("Chỉ nhân viên hoặc quản trị viên xem được trạng thái gửi sự kiện.");
        return Ok(await deliveryStatus.ExecuteAsync(eventId, cancellationToken));
    }
}

/// <summary>
/// Device Token Management API (FCM). Module: TV6 (S1-T602).
/// deviceId = FCM token của thiết bị (mỗi cài đặt app 1 token). Đăng ký idempotent
/// (token đã tồn tại → cập nhật + bật lại). Thu hồi token không tồn tại → 404 (middleware).
/// BẢO MẬT (fix TV6): yêu cầu đăng nhập; token luôn đăng ký/thu hồi cho user trong JWT
/// (Admin được gửi hộ), không tin userId do client gửi.
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/devices")]
public sealed class DeviceTokenController(
    IRegisterDeviceTokenUseCase registerDeviceToken,
    IUnregisterDeviceTokenUseCase unregisterDeviceToken,
    ICurrentUser currentUser
) : ControllerBase
{
    private bool IsAdmin => currentUser.Roles.Contains("Admin");

    private int RequireUserId => currentUser.UserId
        ?? throw new ForbiddenException("Token không chứa userId (sub) hợp lệ.");

    /// <summary>POST /api/v1/devices – đăng ký / re-đăng ký device token CHO CHÍNH MÌNH (idempotent).</summary>
    [HttpPost]
    public async Task<ActionResult> RegisterDevice(
        [FromBody] RegisterDeviceTokenRequest request,
        CancellationToken cancellationToken = default
    )
    {
        var effective = IsAdmin ? request : request with { UserId = RequireUserId };
        await registerDeviceToken.ExecuteAsync(effective, cancellationToken);
        return Created($"/api/v1/devices/{effective.DeviceId}", null);
    }

    /// <summary>DELETE /api/v1/devices/{deviceId} – thu hồi token (user logout / uninstall) của CHÍNH MÌNH.</summary>
    [HttpDelete("{deviceId}")]
    public async Task<ActionResult> UnregisterDevice(
        [FromRoute] string deviceId,
        CancellationToken cancellationToken = default
    )
    {
        await unregisterDeviceToken.ExecuteAsync(RequireUserId, deviceId, cancellationToken);
        return NoContent();
    }
}
