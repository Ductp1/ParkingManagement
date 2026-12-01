using GateService.Application.Features;
using GateService.Application.Features.GateConsole;
using GateService.Domain.Entities;
using ParkingManagement.SharedKernel.Enums;
using ParkingManagement.SharedKernel.Exceptions;
using Xunit;

namespace GateService.Test;

public class AdminSessionAndSlotSyncTests
{
    private sealed class CapturingQueries : IAdminSessionQueries
    {
        public (AdminSessionFilter Filter, string? Plate)? Seen;

        public Task<AdminSessionPageDto> ListAsync(AdminSessionFilter filter, string? plateSearch, DateTime nowUtc, CancellationToken cancellationToken)
        {
            Seen = (filter, plateSearch);
            return Task.FromResult(new AdminSessionPageDto([], filter.Page, filter.PageSize, 0));
        }
    }

    [Fact]
    public async Task AdminList_defaults_to_every_lot_and_status()
    {
        var queries = new CapturingQueries();
        await new ListAdminSessionsUseCase(queries, TimeProvider.System).ExecuteAsync(new AdminSessionFilter(Search: " 30k-112.23 "));

        Assert.Null(queries.Seen!.Value.Filter.ParkingLotId);
        Assert.Null(queries.Seen.Value.Filter.Status);
        Assert.Equal("30k-112.23", queries.Seen.Value.Filter.Search);
        Assert.Equal("30K11223", queries.Seen.Value.Plate);
    }

    [Theory]
    [InlineData(0, 20, null)]
    [InlineData(1, 101, null)]
    [InlineData(1, 20, 0)]
    public async Task AdminList_rejects_bad_paging_or_lot(int page, int pageSize, int? lotId)
        => await Assert.ThrowsAsync<ValidationException>(() => new ListAdminSessionsUseCase(new CapturingQueries(), TimeProvider.System)
            .ExecuteAsync(new AdminSessionFilter(lotId, Page: page, PageSize: pageSize)));

    private sealed class SlotClient(Exception? failure = null) : IParkingSlotClient
    {
        public readonly List<(int Lot, int Slot, SlotState State, SlotStateSource Source)> Calls = [];

        public Task<SlotStateOverrideResult> OverrideSlotStateAsync(int parkingLotId, int slotId, SlotState newState,
            SlotStateSource source, int? staffUserId, string reason, CancellationToken cancellationToken)
        {
            Calls.Add((parkingLotId, slotId, newState, source));
            return failure is null ? Task.FromResult<SlotStateOverrideResult>(null!) : Task.FromException<SlotStateOverrideResult>(failure);
        }
    }

    [Fact]
    public async Task Slot_sync_sends_gate_source_only_for_sessions_with_a_slot()
    {
        var client = new SlotClient();
        await client.TrySetStateAsync(new ParkingSession { ParkingLotId = 12, SlotId = null }, SlotState.Occupied, 4, "x", null, default);
        await client.TrySetStateAsync(new ParkingSession { ParkingLotId = 12, SlotId = 34 }, SlotState.Occupied, 4, "x", null, default);

        Assert.Equal((12, 34, SlotState.Occupied, SlotStateSource.Gate), Assert.Single(client.Calls));
    }

    [Fact]
    public async Task Slot_sync_failure_does_not_block_the_gate()
    {
        var client = new SlotClient(new DependencyUnavailableException("ParkingService chết"));

        await client.TrySetStateAsync(new ParkingSession { ParkingLotId = 12, SlotId = 34 }, SlotState.Available, 4, "x", null, default);

        Assert.Single(client.Calls);
    }
}
