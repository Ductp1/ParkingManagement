using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging.Abstractions;
using NotificationService.API.Hubs;
using NSubstitute;

namespace NotificationService.Test;

/// <summary>
/// T-601 – Unit test NotificationHub (route /hubs/notify) THẬT: join/leave group "user-{userId}"
/// theo claim "sub" của JWT. Context/Clients/Groups được NSubstitute thay thế (không cần server
/// SignalR thật).
/// BẢO MẬT (fix TV6): hub [Authorize]; identity lấy CHỈ từ claim JWT — KHÔNG còn fallback
/// ?userId= trên query string (trước đây client tự khai userId để nghe lén hộp thư người khác);
/// connection thiếu claim sub bị từ chối (HubException) ngay trong OnConnectedAsync; không còn
/// method client-gọi-được SendNotificationToUserAsync/BroadcastNotificationAsync (server push
/// qua IHubContext trong SignalRInAppNotificationBroadcaster).
/// </summary>
public class NotificationHubTests
{
    private readonly IHubCallerClients _clients = Substitute.For<IHubCallerClients>();
    private readonly IGroupManager _groups = Substitute.For<IGroupManager>();
    // Client(string) trên IHubCallerClients trả ISingleClientProxy (kế thừa IClientProxy) → dùng đúng kiểu.
    private readonly ISingleClientProxy _proxy = Substitute.For<ISingleClientProxy>();

    private NotificationHub CreateHub(int? userIdClaim = null, string? queryUserId = null, string connectionId = "conn-1")
    {
        var identity = userIdClaim is null
            ? new ClaimsIdentity() // không đăng nhập
            : new ClaimsIdentity([new Claim("sub", userIdClaim.Value.ToString())], "TestAuth");
        var http = new DefaultHttpContext();
        if (queryUserId is not null)
            http.Request.QueryString = new QueryString($"?userId={queryUserId}");

        var context = Substitute.For<HubCallerContext>();
        context.ConnectionId.Returns(connectionId);
        context.User.Returns(new ClaimsPrincipal(identity));
        context.GetHttpContext().Returns(http);

        // Dùng overload Func của .Returns để NSubstitute không hiểu nhầm là
        // "mySub.Method().Returns(otherSub.Method())" (guard Potentially problematic use).
        _clients.Group(Arg.Any<string>()).Returns(_ => _proxy);
        _clients.All.Returns(_ => _proxy);
        _clients.Client(Arg.Any<string>()).Returns(_ => _proxy);

        return new NotificationHub(NullLogger<NotificationHub>.Instance)
        {
            Context = context,
            Clients = _clients,
            Groups = _groups,
        };
    }

    [Theory]
    [InlineData(5)]
    [InlineData(42)]
    public async Task OnConnectedAsync_with_userId_claim_joins_user_group(int userId)
    {
        var hub = CreateHub(userIdClaim: userId);
        await hub.OnConnectedAsync();
        await _groups.Received(1).AddToGroupAsync("conn-1", $"user-{userId}", Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task OnConnectedAsync_without_identity_is_rejected()
    {
        // [Authorize] của hub chặn connection ẩn danh ở tầng auth; nếu vẫn lọt tới hub (token lạ
        // không mang sub) → hub chủ động từ chối, KHÔNG join group nào.
        var hub = CreateHub();
        await Assert.ThrowsAsync<HubException>(hub.OnConnectedAsync);
        await _groups.DidNotReceiveWithAnyArgs().AddToGroupAsync(Arg.Any<string>(), Arg.Any<string>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task OnConnectedAsync_with_userId_in_query_string_is_rejected_no_group_joined()
    {
        // Fix TV6: query ?userId= KHÔNG còn được tin — chỉ claim sub của JWT mới quyết định group.
        var hub = CreateHub(queryUserId: "7");
        await Assert.ThrowsAsync<HubException>(hub.OnConnectedAsync);
        await _groups.DidNotReceiveWithAnyArgs().AddToGroupAsync(Arg.Any<string>(), Arg.Any<string>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task OnDisconnectedAsync_leaves_user_group()
    {
        var hub = CreateHub(userIdClaim: 5);
        await hub.OnDisconnectedAsync(null);
        await _groups.Received(1).RemoveFromGroupAsync("conn-1", "user-5", Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Heartbeat_acks_only_the_caller()
    {
        var hub = CreateHub(userIdClaim: 5);

        await hub.HeartbeatAsync();

        _clients.Received(1).Client("conn-1");
        await _proxy.Received(1).SendCoreAsync("HeartbeatAck",
            Arg.Is<object[]>(args => args.Length == 1 && args[0] is DateTime), Arg.Any<CancellationToken>());
    }

    [Fact] // Fix TV6: hub bắt buộc đăng nhập và KHÔNG còn method client-gọi-được để push thông báo.
    public void Hub_requires_authentication_and_exposes_no_client_callable_push()
    {
        Assert.NotNull(Attribute.GetCustomAttribute(
            typeof(NotificationHub), typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute)));
        Assert.DoesNotContain(typeof(NotificationHub).GetMethods(),
            m => m.Name.StartsWith("Send") || m.Name.StartsWith("Broadcast"));
    }
}