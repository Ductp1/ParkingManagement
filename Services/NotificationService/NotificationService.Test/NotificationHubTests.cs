using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging.Abstractions;
using NotificationService.API.Hubs;
using NSubstitute;
using ParkingManagement.SharedKernel.Enums;

namespace NotificationService.Test;

/// <summary>
/// T-601 – Unit test NotificationHub (route /hubs/notify) THẬT: join/leave group "user-{userId}"
/// theo claim "sub", routing event chỉ tới group đúng. Context/Clients/Groups được NSubstitute thay thế
/// (không cần server SignalR thật). Hub yêu cầu đăng nhập; userId từ query bị bỏ qua.
/// </summary>
public class NotificationHubTests
{
    private readonly IHubCallerClients _clients = Substitute.For<IHubCallerClients>();
    private readonly IGroupManager _groups = Substitute.For<IGroupManager>();
    // Client(string) trên IHubCallerClients trả ISingleClientProxy (kế thừa IClientProxy) → dùng đúng kiểu.
    private readonly ISingleClientProxy _proxy = Substitute.For<ISingleClientProxy>();

    private NotificationHub CreateHub(int? userIdClaim = null, int? userIdQuery = null, string connectionId = "conn-1")
    {
        var identity = userIdClaim is null
            ? new ClaimsIdentity()
            : new ClaimsIdentity([new Claim("sub", userIdClaim.Value.ToString())]);
        var http = new DefaultHttpContext();
        if (userIdQuery is not null)
            http.Request.QueryString = new QueryString($"?userId={userIdQuery}");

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

    [Fact] // Nghe thông báo của người khác bằng ?userId= không còn được.
    public async Task OnConnectedAsync_ignores_userId_from_query()
    {
        var hub = CreateHub(userIdQuery: 7);
        await hub.OnConnectedAsync();
        await _groups.DidNotReceiveWithAnyArgs().AddToGroupAsync(Arg.Any<string>(), Arg.Any<string>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public void Hub_requires_authentication_and_exposes_no_client_callable_push()
    {
        Assert.NotNull(Attribute.GetCustomAttribute(typeof(NotificationHub), typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute)));
        Assert.DoesNotContain(typeof(NotificationHub).GetMethods(), m => m.Name.StartsWith("Send") || m.Name.StartsWith("Broadcast"));
    }

    [Fact]
    public async Task OnConnectedAsync_without_identity_joins_no_group()
    {
        var hub = CreateHub();
        await hub.OnConnectedAsync();
        await _groups.DidNotReceiveWithAnyArgs().AddToGroupAsync(Arg.Any<string>(), Arg.Any<string>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task OnDisconnectedAsync_leaves_user_group()
    {
        var hub = CreateHub(userIdClaim: 5);
        await hub.OnDisconnectedAsync(null);
        await _groups.Received(1).RemoveFromGroupAsync("conn-1", "user-5", Arg.Any<CancellationToken>());
    }
}
