using Microsoft.Extensions.Logging.Abstractions;
using ParkingManagement.SharedKernel.Enums;
using ParkingService.Application.Abstractions;
using ParkingService.Application.Features.Slots;
using ParkingService.Domain.Entities;
using Xunit;

namespace ParkingService.Test;

/// <summary>Booking đồng bộ trạng thái ô nhưng không đè lên ô đang có xe / bảo trì.</summary>
public class SlotStateBookingSyncTests
{
    private sealed class Repo(Slot slot) : ISlotStateRepository
    {
        public readonly List<SlotStateLog> Logs = [];
        public Task<SlotWithLot?> GetWithLotAsync(int slotId, CancellationToken cancellationToken = default)
            => Task.FromResult<SlotWithLot?>(new SlotWithLot(slot, 12));
        public Task AddLogAsync(SlotStateLog log, CancellationToken cancellationToken = default) { Logs.Add(log); return Task.CompletedTask; }
        public Task SaveChangesAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    [Theory]
    [InlineData(SlotState.Available, SlotState.Reserved, SlotStateSource.Booking, SlotState.Reserved)]
    [InlineData(SlotState.Reserved, SlotState.Available, SlotStateSource.Booking, SlotState.Available)]
    [InlineData(SlotState.Occupied, SlotState.Reserved, SlotStateSource.Booking, SlotState.Occupied)]
    [InlineData(SlotState.Occupied, SlotState.Available, SlotStateSource.Booking, SlotState.Occupied)]
    [InlineData(SlotState.Maintenance, SlotState.Available, SlotStateSource.Booking, SlotState.Maintenance)]
    [InlineData(SlotState.Occupied, SlotState.Available, SlotStateSource.Gate, SlotState.Available)]
    public async Task Booking_source_never_overrides_physical_state(SlotState from, SlotState requested, SlotStateSource source, SlotState expected)
    {
        var slot = new Slot { Code = "S-12", State = from, IsActive = true };
        var repo = new Repo(slot);
        var useCase = new OverrideSlotStateUseCase(repo, TimeProvider.System, NullLogger<OverrideSlotStateUseCase>.Instance);

        await useCase.ExecuteAsync(new OverrideSlotStateCommand(1, 12, requested, source, null, "test"));

        Assert.Equal(expected, slot.State);
        Assert.Equal(from == expected ? 0 : 1, repo.Logs.Count);
    }
}
