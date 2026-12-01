using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Enums;
using ParkingManagement.SharedKernel.Exceptions;
using ParkingService.Domain.Entities;

namespace ParkingService.Application.Features.LotOperations;

// =====================================================================================
// US-068: RecordHeartbeatUseCase â€“ thiáº¿t bá»‹/bÃ£i gá»i POST /parking-lots/{id}/heartbeat
// =====================================================================================

public interface IRecordHeartbeatUseCase
{
    Task<HeartbeatResult> ExecuteAsync(int lotId, CancellationToken cancellationToken = default);
}

/// <summary>
/// Ghi nháº­n heartbeat: cáº­p nháº­t timestamp, tá»± phá»¥c há»“i náº¿u bÃ£i Ä‘ang stale
/// (phÃ¡t LotDataRecovered qua publisher khi cÃ³ â€” tham sá»‘ optional Ä‘á»ƒ giá»¯ ctor tá»‘i giáº£n).
/// </summary>
public sealed class RecordHeartbeatUseCase(
    ILotOperationsRepository repository,
    TimeProvider timeProvider,
    ILotEventPublisher? eventPublisher = null) : IRecordHeartbeatUseCase
{
    public async Task<HeartbeatResult> ExecuteAsync(int lotId, CancellationToken cancellationToken = default)
    {
        var lot = await repository.GetLotAsync(lotId, cancellationToken)
            ?? throw new NotFoundException("BÃ£i Ä‘á»— xe", lotId);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var recovered = lot.RecordHeartbeat(now);
        if (recovered)
            eventPublisher?.Enqueue(new LotDataRecovered(lot.Id, lot.Name, lot.OwnerProfileId, now));

        await repository.SaveChangesAsync(cancellationToken);
        return new HeartbeatResult(now, recovered);
    }
}

// =====================================================================================
// US-067: GetOperationsOverviewUseCase â€“ GET /parking-lots/{id}/dashboard
// =====================================================================================

public interface IGetOperationsOverviewUseCase
{
    Task<OperationsOverviewDto> ExecuteAsync(int lotId, CancellationToken cancellationToken = default);
}

/// <summary>
/// Tá»•ng quan váº­n hÃ nh: slot counts + booking counts + emergency state + freshness (stale).
/// BookingService cháº¿t â†’ booking counts vá» 0, pháº§n cÃ²n láº¡i váº«n hiá»ƒn thá»‹ (degrade an toÃ n).
/// </summary>
public sealed class GetOperationsOverviewUseCase(
    ILotOperationsRepository repository,
    ILotBookingLookup bookingLookup,
    StalenessOptions options) : IGetOperationsOverviewUseCase
{
    public async Task<OperationsOverviewDto> ExecuteAsync(int lotId, CancellationToken cancellationToken = default)
    {
        var lot = await repository.GetLotAsync(lotId, cancellationToken)
            ?? throw new NotFoundException("BÃ£i Ä‘á»— xe", lotId);

        var slotBreakdown = await repository.CountSlotsByStateAsync(lotId, cancellationToken);

        int activeBookings;
        int upcomingBookings;
        try
        {
            (activeBookings, upcomingBookings) = await bookingLookup.GetBookingCountsAsync(lotId, cancellationToken);
        }
        catch
        {
            // BookingService khÃ´ng pháº£n há»“i: dashboard váº«n cháº¡y, Ã´ booking hiá»‡n 0.
            activeBookings = 0;
            upcomingBookings = 0;
        }

        return new OperationsOverviewDto(
            ParkingLotId: lot.Id,
            Name: lot.Name,
            Status: lot.Status.ToString(),
            EmergencyStopped: lot.Status == ParkingLotStatus.Suspended,
            EmergencyStopReason: lot.EmergencyStopReason,
            EmergencyStoppedAtUtc: lot.EmergencyStoppedAtUtc,
            TotalSlots: lot.TotalSlots,
            OccupiedSlots: Math.Max(0, lot.TotalSlots - lot.AvailableSlots),
            AvailableSlots: lot.AvailableSlots,
            ActiveBookings: activeBookings,
            UpcomingBookings: upcomingBookings,
            IsDataStale: lot.IsDataStale,
            LastHeartbeatAtUtc: lot.LastHeartbeatAtUtc,
            StaleThresholdMinutes: options.StaleAfterMinutes,
            SlotBreakdownJson: System.Text.Json.JsonSerializer.Serialize(slotBreakdown));
    }
}

// =====================================================================================
// US-069: EmergencyStopUseCase â€“ POST /parking-lots/{id}/emergency-stop
// =====================================================================================

public interface IEmergencyStopUseCase
{
    Task<EmergencyStopResult> ExecuteAsync(int lotId, int actorUserId, string actorRole, string reason,
        bool confirm, int? actorOwnerProfileId = null, CancellationToken cancellationToken = default);
}

/// <summary>
/// ÄÃ³ng bÃ£i kháº©n cáº¥p: báº¯t buá»™c confirm=true + lÃ½ do â‰¥ 5 kÃ½ tá»±; idempotent vá»›i bÃ£i Ä‘Ã£ dá»«ng.
/// Ghi audit EmergencyStopLog (Action=Stop) + phÃ¡t LotEmergencyStopped kÃ¨m danh sÃ¡ch booking
/// bá»‹ áº£nh hÆ°á»Ÿng â†’ NotificationService (US-086) fan-out Ä‘a kÃªnh cho tá»«ng khÃ¡ch.
/// Lot + log + outbox flush trong Má»˜T SaveChanges (atomic).
/// Báº¢O Máº¬T (fix TV5/TV6): LotOwner CHá»ˆ Ä‘Æ°á»£c Ä‘Ã³ng bÃ£i cá»§a MÃŒNH (so OwnerProfileId claim vá»›i
/// lot.OwnerProfileId) â€” trÆ°á»›c Ä‘Ã¢y kiá»ƒm tra chá»§ sá»Ÿ há»¯u bá»‹ bá» qua khi khÃ´ng cÃ³ token.
/// </summary>
public sealed class EmergencyStopUseCase(
    ILotOperationsRepository repository,
    ILotBookingLookup bookingLookup,
    ILotEventPublisher eventPublisher,
    TimeProvider timeProvider) : IEmergencyStopUseCase
{
    public async Task<EmergencyStopResult> ExecuteAsync(int lotId, int actorUserId, string actorRole, string reason,
        bool confirm, int? actorOwnerProfileId = null, CancellationToken cancellationToken = default)
    {
        if (!confirm)
            throw new ValidationException("ÄÃ³ng bÃ£i kháº©n cáº¥p pháº£i Ä‘Æ°á»£c xÃ¡c nháº­n rÃµ rÃ ng (confirm=true).");
        if (string.IsNullOrWhiteSpace(reason) || reason.Trim().Length < 5)
            throw new ValidationException("LÃ½ do Ä‘Ã³ng bÃ£i kháº©n cáº¥p pháº£i cÃ³ Ã­t nháº¥t 5 kÃ½ tá»± Ä‘á»ƒ phá»¥c vá»¥ Ä‘iá»u tra.");

        var lot = await repository.GetLotAsync(lotId, cancellationToken)
            ?? throw new NotFoundException("BÃ£i Ä‘á»— xe", lotId);
        LotOwnershipGuard.EnforceLotOwnership(lot, actorRole, actorOwnerProfileId);

        if (lot.Status == ParkingLotStatus.Suspended)
            return new EmergencyStopResult(lot.Status.ToString(), 0, "already-stopped");

        IReadOnlyList<EmergencyAffectedBooking> affected;
        try
        {
            affected = await bookingLookup.GetAffectedBookingsAsync(lotId, cancellationToken);
        }
        catch
        {
            // BookingService cháº¿t: váº«n Ä‘Ã³ng bÃ£i (an toÃ n trÃªn háº¿t) â€” fan-out thiáº¿u danh sÃ¡ch, log á»Ÿ monitoring.
            affected = [];
        }

        var now = timeProvider.GetUtcNow().UtcDateTime;
        lot.ApplyEmergencyStop(reason, now);

        await repository.AddEmergencyLogAsync(new EmergencyStopLog
        {
            ParkingLotId = lot.Id,
            Action = "Stop",
            ActorUserId = actorUserId,
            ActorRole = actorRole,
            Reason = reason.Trim(),
            AffectedBookings = affected.Count,
        }, cancellationToken);

        var evt = new LotEmergencyStopped(
            lot.Id, lot.Name, lot.OwnerProfileId, actorUserId, reason.Trim(), now, affected);
        eventPublisher.Enqueue(evt);

        await repository.SaveChangesAsync(cancellationToken);

        return new EmergencyStopResult(lot.Status.ToString(), affected.Count, $"stop:{now:O}", evt.EventId);
    }
}

// =====================================================================================
// US-069: LiftEmergencyStopUseCase â€“ POST /parking-lots/{id}/emergency-resume
// =====================================================================================

public interface ILiftEmergencyStopUseCase
{
    Task<LiftEmergencyStopResult> ExecuteAsync(int lotId, int actorUserId, string actorRole, string reason,
        int? actorOwnerProfileId = null, CancellationToken cancellationToken = default);
}

/// <summary>
/// Gá»¡ Ä‘Ã³ng bÃ£i kháº©n cáº¥p: báº¯t buá»™c lÃ½ do; no-op khi bÃ£i khÃ´ng Suspended.
/// Ghi audit (Action=Lift) + phÃ¡t LotEmergencyLifted â†’ NotificationService bÃ¡o chá»§ bÃ£i/khÃ¡ch.
/// Báº¢O Máº¬T (fix TV5/TV6): LotOwner CHá»ˆ Ä‘Æ°á»£c gá»¡ Ä‘Ã³ng bÃ£i cá»§a MÃŒNH (so OwnerProfileId claim).
/// </summary>
public sealed class LiftEmergencyStopUseCase(
    ILotOperationsRepository repository,
    ILotEventPublisher eventPublisher,
    TimeProvider timeProvider) : ILiftEmergencyStopUseCase
{
    public async Task<LiftEmergencyStopResult> ExecuteAsync(int lotId, int actorUserId, string actorRole, string reason,
        int? actorOwnerProfileId = null, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(reason))
            throw new ValidationException("Báº¯t buá»™c ghi rÃµ lÃ½ do gá»¡ Ä‘Ã³ng bÃ£i kháº©n cáº¥p.");

        var lot = await repository.GetLotAsync(lotId, cancellationToken)
            ?? throw new NotFoundException("BÃ£i Ä‘á»— xe", lotId);
        LotOwnershipGuard.EnforceLotOwnership(lot, actorRole, actorOwnerProfileId);

        if (lot.Status != ParkingLotStatus.Suspended)
            return new LiftEmergencyStopResult(lot.Status.ToString(), "not-suspended");

        var now = timeProvider.GetUtcNow().UtcDateTime;
        lot.LiftEmergencyStop(now);

        await repository.AddEmergencyLogAsync(new EmergencyStopLog
        {
            ParkingLotId = lot.Id,
            Action = "Lift",
            ActorUserId = actorUserId,
            ActorRole = actorRole,
            Reason = reason.Trim(),
            AffectedBookings = 0,
        }, cancellationToken);

        var evt = new LotEmergencyLifted(
            lot.Id, lot.Name, lot.OwnerProfileId, actorUserId, reason.Trim(), now);
        eventPublisher.Enqueue(evt);

        await repository.SaveChangesAsync(cancellationToken);
        return new LiftEmergencyStopResult(lot.Status.ToString(), $"lift:{now:O}", evt.EventId);
    }
}

// =====================================================================================
// US-069: GetEmergencyLogsUseCase â€“ GET /parking-lots/{id}/emergency-logs (audit history)
// =====================================================================================

public interface IGetEmergencyLogsUseCase
{
    Task<IReadOnlyList<EmergencyStopLogDto>> ExecuteAsync(int lotId, int take = 20, CancellationToken cancellationToken = default);
}

public sealed class GetEmergencyLogsUseCase(ILotOperationsRepository repository) : IGetEmergencyLogsUseCase
{
    public async Task<IReadOnlyList<EmergencyStopLogDto>> ExecuteAsync(int lotId, int take = 20, CancellationToken cancellationToken = default)
    {
        var logs = await repository.GetEmergencyLogsAsync(lotId, Math.Clamp(take, 1, 100), cancellationToken);
        return logs.Select(l => new EmergencyStopLogDto(
            l.Id, l.ParkingLotId, l.Action, l.ActorUserId, l.ActorRole, l.Reason, l.AffectedBookings, l.CreatedAtUtc)).ToList();
    }
}

// =====================================================================================
// US-069: GetOperationalStatusUseCase â€“ tráº¡ng thÃ¡i rÃºt gá»n cho service ná»™i bá»™
// (GET /parking-lots/{id}/operations-status â€“ anonymous service-to-service qua Gateway)
// =====================================================================================

public sealed class GetOperationalStatusUseCase(ILotOperationsRepository repository) : IGetOperationalStatusUseCase
{
    public async Task<LotOperationalStatusDto?> ExecuteAsync(int lotId, CancellationToken cancellationToken = default)
    {
        var lot = await repository.GetLotAsync(lotId, cancellationToken);
        if (lot is null)
            return null;

        // EmergencyStopped = bÃ£i Ä‘ang Suspended do Emergency Stop (Suspend() cá»§a SLA/admin khÃ´ng set má»‘c thá»i gian).
        var emergencyStopped = lot.EmergencyStoppedAtUtc is not null && lot.Status == ParkingLotStatus.Suspended;
        return new LotOperationalStatusDto(
            lot.Id, lot.Name, lot.Status.ToString(), emergencyStopped,
            lot.EmergencyStopReason, lot.IsDataStale, lot.LastHeartbeatAtUtc);
    }
}

/// <summary>
/// Báº¢O Máº¬T (fix TV5/TV6): LotOwner chá»‰ Ä‘Æ°á»£c thao tÃ¡c kháº©n cáº¥p trÃªn bÃ£i cá»§a MÃŒNH â€” so OwnerProfileId
/// claim trong JWT vá»›i lot.OwnerProfileId; thiáº¿u claim hoáº·c lá»‡ch chá»§ â†’ ForbiddenException.
/// Admin/Staff bá» qua (ná»™i bá»™ váº­n hÃ nh).
/// </summary>
internal static class LotOwnershipGuard
{
    public static void EnforceLotOwnership(ParkingLot lot, string actorRole, int? actorOwnerProfileId)
    {
        if (actorRole != "LotOwner") return;
        if (actorOwnerProfileId is not int ownerProfileId || ownerProfileId <= 0)
            throw new ForbiddenException("Token LotOwner pháº£i chá»©a OwnerProfileId há»£p lá»‡.");
        if (lot.OwnerProfileId != ownerProfileId)
            throw new ForbiddenException("Chá»‰ chá»§ sá»Ÿ há»¯u bÃ£i má»›i Ä‘Æ°á»£c thá»±c hiá»‡n thao tÃ¡c nÃ y.");
    }
}