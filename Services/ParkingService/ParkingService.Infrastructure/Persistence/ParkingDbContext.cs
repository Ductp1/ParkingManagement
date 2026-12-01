using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using ParkingManagement.ServiceDefaults.Persistence;
using ParkingManagement.SharedKernel.Domain;
using ParkingManagement.SharedKernel.Enums;
using ParkingService.Domain.Entities;

namespace ParkingService.Infrastructure.Persistence;

/// <summary>Database riêng của ParkingService: pm_parking. Bãi, cây Zone → Floor → Slot, layout, KYB, sức chứa.</summary>
public sealed class ParkingDbContext(DbContextOptions<ParkingDbContext> options) : ServiceDbContext(options)
{
    public DbSet<ParkingLot> ParkingLots => Set<ParkingLot>();
    public DbSet<Zone> Zones => Set<Zone>();
    public DbSet<Floor> Floors => Set<Floor>();
    public DbSet<Slot> Slots => Set<Slot>();
    public DbSet<LayoutVersion> LayoutVersions => Set<LayoutVersion>();
    public DbSet<KybApplication> KybApplications => Set<KybApplication>();
    public DbSet<LotMisdeclarationCase> LotMisdeclarationCases => Set<LotMisdeclarationCase>();
    public DbSet<LotCapacityConfig> LotCapacityConfigs => Set<LotCapacityConfig>();
    public DbSet<LotOperatingHour> LotOperatingHours => Set<LotOperatingHour>();
    public DbSet<LotOperatingHourOverride> LotOperatingHourOverrides => Set<LotOperatingHourOverride>();
    public DbSet<ClosureSchedule> ClosureSchedules => Set<ClosureSchedule>();
    public DbSet<LotAmenity> LotAmenities => Set<LotAmenity>();
    public DbSet<LotPhoto> LotPhotos => Set<LotPhoto>();
    public DbSet<LotIntegration> LotIntegrations => Set<LotIntegration>();
    public DbSet<SlotStateLog> SlotStateLogs => Set<SlotStateLog>();
    public DbSet<ExternalParkingLot> ExternalParkingLots => Set<ExternalParkingLot>();
    public DbSet<EmergencyStopLog> EmergencyStopLogs => Set<EmergencyStopLog>();
    public DbSet<LotPhysicalChange> LotPhysicalChanges => Set<LotPhysicalChange>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        // US-068/069: opt-in cột NextAttemptAtUtc cho OutboxDispatcher (retry backoff) —
        // giống UserService (parking.events cần dispatcher đẩy LotEmergencyStopped / LotDataMarkedStale).
        modelBuilder.Entity<OutboxMessage>().Property(x => x.NextAttemptAtUtc);
    }

    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        var (floorIds, lotIds) = SlotCountChanges();
        var written = await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
        if (floorIds.Count > 0 || lotIds.Count > 0) await RecountAvailableSlotsAsync(floorIds, lotIds, cancellationToken);
        return written;
    }

    /// <summary>Tầng / bãi bị đụng bởi thay đổi làm số chỗ trống có thể khác đi (đọc trước khi lưu).</summary>
    private (HashSet<int> FloorIds, HashSet<int> LotIds) SlotCountChanges()
    {
        var floorIds = new HashSet<int>();
        var lotIds = new HashSet<int>();
        foreach (var entry in ChangeTracker.Entries())
        {
            bool Changed(params string[] names) => entry.State == EntityState.Modified && names.Any(n => entry.Property(n).IsModified);
            switch (entry.Entity)
            {
                case Slot slot when entry.State is EntityState.Added or EntityState.Deleted
                    || Changed(nameof(Slot.State), nameof(Slot.IsActive), nameof(Slot.FloorId)):
                    floorIds.Add(slot.FloorId);
                    break;
                case Floor floor when Changed(nameof(Floor.IsClosed)):
                    floorIds.Add(floor.Id);
                    break;
                case Zone zone when Changed(nameof(Zone.IsClosed)):
                    lotIds.Add(zone.ParkingLotId);
                    break;
                case ParkingLot lot when Changed(nameof(ParkingLot.Status), nameof(ParkingLot.AvailableSlots), nameof(ParkingLot.TotalSlots)):
                    lotIds.Add(lot.Id);
                    break;
            }
        }
        return (floorIds, lotIds);
    }

    /// <summary>
    /// AvailableSlots (tài xế thấy khi tìm bãi) = số ô đang bật, trống, ở khu / tầng không đóng, không vượt TotalSlots.
    /// Bãi chưa khai ô đỗ nào giữ nguyên bộ đếm đã có.
    /// shortcut: lần lưu thứ hai không chung transaction với lần đầu; nếu hỏng giữa chừng thì lần đổi ô kế tiếp tính lại.
    /// </summary>
    private async Task RecountAvailableSlotsAsync(HashSet<int> floorIds, HashSet<int> lotIds, CancellationToken cancellationToken)
    {
        if (floorIds.Count > 0)
            lotIds.UnionWith(await Floors.Where(f => floorIds.Contains(f.Id)).Select(f => f.Zone.ParkingLotId).ToListAsync(cancellationToken));

        var changed = false;
        foreach (var lotId in lotIds)
        {
            var slots = Slots.Where(s => s.Floor.Zone.ParkingLotId == lotId);
            if (!await slots.AnyAsync(cancellationToken)) continue;
            var free = await slots.CountAsync(s => s.IsActive && s.State == SlotState.Available && !s.Floor.IsClosed && !s.Floor.Zone.IsClosed,
                cancellationToken);
            var lot = await ParkingLots.FindAsync([lotId], cancellationToken);
            if (lot is null || lot.AvailableSlots == Math.Min(lot.TotalSlots, free)) continue;
            lot.SetSlotCounters(lot.TotalSlots, Math.Min(lot.TotalSlots, free));
            changed = true;
        }
        if (changed) await base.SaveChangesAsync(true, cancellationToken);
    }

    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
    {
        base.OnConfiguring(optionsBuilder);

        // Bỏ qua cảnh báo pending model changes khi chạy migrate trong môi trường test/CI
        optionsBuilder.ConfigureWarnings(w =>
            w.Ignore(RelationalEventId.PendingModelChangesWarning));
    }
}
