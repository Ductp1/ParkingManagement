using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging.Abstractions;
using NotificationService.API.Hubs;
using NSubstitute;

namespace NotificationService.Test;

/// <summary>
/// T-601/US-065/US-066 – Unit test ParkingHub (route /hubs/parking) THẬT:
/// subscribe/unsubscribe group "lot-{parkingLotId}" (client bãi khác không nhận).
/// BẢO MẬT (fix TV6): hub KHÔNG còn method broadcast client-gọi-được (BroadcastSlotStateChange/
/// BroadcastCapacityChange) — server push event qua IHubContext (SignalRLotStatusBroadcaster,
/// broadcaster sức chứa US-066) nên client không thể mạo danh server phát event giả mạo.
/// </summary>
public class ParkingHubTests
{
    private readonly IHubCallerClients _clients = Substitute.For<IHubCallerClients>();
    private readonly IGroupManager _groups = Substitute.For<IGroupManager>();
    // Client(string) trên IHubCallerClients trả ISingleClientProxy (kế thừa IClientProxy) → dùng đúng kiểu.
    private readonly ISingleClientProxy _proxy = Substitute.For<ISingleClientProxy>();

    private ParkingHub CreateHub(string connectionId = "conn-1")
    {
        var context = Substitute.For<HubCallerContext>();
        context.ConnectionId.Returns(connectionId);
        context.GetHttpContext().Returns(new Microsoft.AspNetCore.Http.DefaultHttpContext());

        // Dùng overload Func của .Returns để NSubstitute không hiểu nhầm là
        // "mySub.Method().Returns(otherSub.Method())" (guard Potentially problematic use).
        _clients.Group(Arg.Any<string>()).Returns(_ => _proxy);
        _clients.Client(Arg.Any<string>()).Returns(_ => _proxy);

        return new ParkingHub(NullLogger<ParkingHub>.Instance)
        {
            Context = context,
            Clients = _clients,
            Groups = _groups,
        };
    }

    [Fact]
    public async Task SubscribeToLot_joins_lot_group_and_acks_caller()
    {
        var hub = CreateHub();

        await hub.SubscribeToLotAsync(3);

        await _groups.Received(1).AddToGroupAsync("conn-1", "lot-3", Arg.Any<CancellationToken>());
        await _proxy.Received(1).SendCoreAsync("SubscribedToLot",
            Arg.Is<object[]>(args => args.Length == 1 && (int)args[0] == 3), Arg.Any<CancellationToken>());
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public async Task SubscribeToLot_with_invalid_lot_id_is_ignored(int parkingLotId)
    {
        var hub = CreateHub();
        await hub.SubscribeToLotAsync(parkingLotId);
        await _groups.DidNotReceiveWithAnyArgs().AddToGroupAsync(Arg.Any<string>(), Arg.Any<string>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task UnsubscribeFromLot_leaves_lot_group_and_acks()
    {
        var hub = CreateHub();
        await hub.UnsubscribeFromLotAsync(3);
        await _groups.Received(1).RemoveFromGroupAsync("conn-1", "lot-3", Arg.Any<CancellationToken>());
        await _proxy.Received(1).SendCoreAsync("UnsubscribedFromLot",
            Arg.Is<object[]>(args => args.Length == 1 && (int)args[0] == 3), Arg.Any<CancellationToken>());
    }
}