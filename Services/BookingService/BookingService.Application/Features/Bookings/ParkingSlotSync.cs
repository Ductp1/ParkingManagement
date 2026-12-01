using BookingService.Domain.Entities;

namespace BookingService.Application.Features.Bookings;

/// <summary>
/// Đồng bộ trạng thái ô đỗ sang ParkingService và phát SignalR SlotStateChanged qua NotificationService (best-effort).
/// </summary>
public interface IParkingSlotSyncClient
{
    Task SyncSlotStateAsync(
        int parkingLotId,
        int slotId,
        string newState,
        string reason,
        int bookingId,
        CancellationToken cancellationToken = default);
}

public static class ParkingSlotSyncExtensions
{
    /// <summary>Trả ô khi booking kết thúc mà xe không còn giữ chỗ. ParkingService bỏ qua nếu ô đang có xe / bảo trì.</summary>
    // shortcut: ô chỉ có một trạng thái (không theo khung giờ) nên trả ô cũng bỏ "Reserved" của booking khác cùng ô;
    // cần trạng thái theo khung giờ thì mới giữ đúng. scripts/sync-slot-states.sh dựng lại từ booking đang mở.
    public static Task ReleaseAsync(this IParkingSlotSyncClient? sync, Booking booking, CancellationToken cancellationToken)
        => sync is null || booking.SlotId is not > 0
            ? Task.CompletedTask
            : sync.SyncSlotStateAsync(booking.ParkingLotId, booking.SlotId.Value, "Available", "Freed", booking.Id, cancellationToken);
}
