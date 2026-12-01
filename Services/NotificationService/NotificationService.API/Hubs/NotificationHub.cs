using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging;
using ParkingManagement.SharedKernel.Enums;

namespace NotificationService.API.Hubs;

/// <summary>
/// SignalR Hub cho notification real-time push. Route: /hubs/notify. Module: TV6 (S1-T601).
/// Dùng SignalR Groups ("user-{userId}") thay cho dictionary tĩnh:
///  - Multiple connection cùng user → cùng 1 group, không cần track thủ công.
///  - Disconnect → SignalR tự rời group, không còn stale mapping.
///  - Nhiều server instance (scale-out) vẫn đúng nhờ SignalR backplane.
/// BẢO MẬT (fix TV6): [Authorize] chặn connection ẩn danh; identity user lấy CHỈ từ claim JWT
/// (sub) — KHÔNG còn fallback ?userId= trên URL vì client tự khai userId để đọc hộp thư người khác.
/// WebSocket truyền token bằng ?access_token=... (chuẩn SignalR, AuthExtensions.OnMessageReceived).
/// Server CHỈ ĐẨY event qua IHubContext (SignalRInAppNotificationBroadcaster); hub không còn
/// method client-gọi-được để gửi/broadcast thông báo (tránh client mạo danh server push).
/// </summary>
[Authorize]
public sealed class NotificationHub : Hub
{
    private readonly ILogger<NotificationHub> _logger;

    public NotificationHub(ILogger<NotificationHub> logger)
    {
        _logger = logger;
    }

    /// <summary>Tên group SignalR cho 1 user – dùng bởi IHubContext broadcaster.</summary>
    public static string UserGroup(int userId) => $"user-{userId}";

    public override async Task OnConnectedAsync()
    {
        var userId = GetUserIdFromContext();
        if (userId > 0)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(userId));
            _logger.LogInformation("✅ USER CONNECTED: userId={UserId}, connectionId={ConnectionId}",
                userId, Context.ConnectionId);
        }
        else
        {
            // [Authorize] đảm bảo token hợp lệ; thiếu claim sub (hệ thống lạ phát token) → cắt connection.
            throw new HubException("Connection thiếu claim sub hợp lệ trong JWT.");
        }

        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var userId = GetUserIdFromContext();
        if (userId > 0)
        {
            // Await để group được dọn trước khi kết thúc lifecycle disconnect.
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, UserGroup(userId));
            _logger.LogInformation("❌ USER DISCONNECTED: userId={UserId}, connectionId={ConnectionId}",
                userId, Context.ConnectionId);
        }

        if (exception != null)
            _logger.LogError(exception, "⚠️ HUB ERROR during disconnect");

        await base.OnDisconnectedAsync(exception);
    }

    /// <summary>Client heartbeat (ping/pong) để keep-alive connection – không lộ dữ liệu, chỉ phản hồi caller.</summary>
    public async Task HeartbeatAsync()
    {
        var userId = GetUserIdFromContext();
        _logger.LogDebug("💓 HEARTBEAT: userId={UserId}, connectionId={ConnectionId}", userId, Context.ConnectionId);
        await Clients.Client(Context.ConnectionId).SendAsync("HeartbeatAck", DateTime.UtcNow);
    }

    /// <summary>Trích xuất userId CHỈ từ Claims JWT (sub/nameid). Không đọc query string (fix TV6).</summary>
    private int GetUserIdFromContext()
    {
        var userClaim = Context.User?.FindFirst("sub")?.Value
                     ?? Context.User?.FindFirst("nameid")?.Value
                     ?? Context.User?.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;

        return int.TryParse(userClaim, out var userId) ? userId : 0;
    }
}

/// <summary>DTO cho notification message qua SignalR. Module: TV6 (S1-T601).</summary>
public sealed record NotificationMessage(
    int NotificationId,
    int UserId,
    NotificationChannel Channel,
    string Title,
    string Body,
    string? DataJson,
    DateTime CreatedAtUtc
);
