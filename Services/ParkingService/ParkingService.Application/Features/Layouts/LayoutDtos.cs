using System.Text.Json;
using ParkingManagement.SharedKernel.Enums;
using ParkingManagement.SharedKernel.Exceptions;

namespace ParkingService.Application.Features.Layouts;

/// <summary>
/// Phần tử cell trên lưới 2D của tầng (T-502, US-059).
/// Type có thể là: "slot", "road", "entry", "exit", "wall", "pillar", "empty".
/// </summary>
public sealed record LayoutCellDto(
    int X,
    int Y,
    string Type,
    string? Code = null,
    string? SlotType = null,
    string? MaxVehicleType = null,
    string? State = null,
    int WidthCells = 1,
    int HeightCells = 1,
    string? Direction = null,
    string? RampTo = null);

/// <summary>
/// Dữ liệu đầu vào của một cell khi lưu bản nháp hoặc xuất bản layout (US-059).
/// </summary>
public sealed record LayoutCellInputDto(
    int X,
    int Y,
    string Type,
    string? Code = null,
    SlotType? SlotType = null,
    VehicleType? MaxVehicleType = null,
    int WidthCells = 1,
    int HeightCells = 1,
    string? Direction = null,
    string? RampTo = null);

/// <summary>
/// Hướng chạy (n|e|s|w, bỏ trống = hai chiều) của road/entry/exit/ramp và tầng đích (up|down) của ramp, lưu trong LayoutJson.
/// </summary>
public static class LayoutCellRules
{
    private static readonly string[] Directions = ["n", "e", "s", "w"];
    private static readonly string[] RampTargets = ["up", "down"];
    private static readonly string[] DriveableTypes = ["road", "entry", "exit", "ramp"];

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim().ToLowerInvariant();
    private static bool IsRamp(string? type) => string.Equals(type, "ramp", StringComparison.OrdinalIgnoreCase);

    public static void Validate(LayoutCellInputDto cell)
    {
        var direction = Clean(cell.Direction);
        if (direction != null && (!Directions.Contains(direction) || !DriveableTypes.Contains(Clean(cell.Type))))
            throw new ValidationException($"Ô ({cell.X}, {cell.Y}): hướng chạy chỉ nhận n, e, s, w và chỉ áp dụng cho đường, cổng hoặc ramp.");

        var rampTo = Clean(cell.RampTo);
        if (rampTo != null && (!RampTargets.Contains(rampTo) || !IsRamp(cell.Type)))
            throw new ValidationException($"Ô ({cell.X}, {cell.Y}): rampTo chỉ nhận up hoặc down và chỉ áp dụng cho ramp.");
    }

    public static string? Direction(LayoutCellInputDto cell) => Clean(cell.Direction);

    /// <summary>Ramp thiếu rampTo được lưu là "up".</summary>
    public static string? RampTo(LayoutCellInputDto cell) => IsRamp(cell.Type) ? Clean(cell.RampTo) ?? "up" : null;

    /// <summary>Đọc từ JSON đã lưu; sơ đồ cũ hoặc giá trị lạ → null.</summary>
    public static (string? Direction, string? RampTo) Read(JsonElement cell)
    {
        string? Pick(string name, string[] allowed) =>
            cell.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String && Clean(p.GetString()) is { } v && allowed.Contains(v) ? v : null;
        return (Pick("direction", Directions), Pick("rampTo", RampTargets));
    }
}

/// <summary>
/// Dữ liệu sơ đồ mặt bằng tầng phục vụ component LayoutRenderer (SVG).
/// </summary>
public sealed record FloorLayoutDto(
    int FloorId,
    string FloorName,
    int Level,
    int VersionNo,
    bool IsPublished,
    DateTime? PublishedAtUtc,
    int Columns,
    int Rows,
    IReadOnlyList<LayoutCellDto> Cells);

/// <summary>
/// Thông tin tóm tắt phiên bản sơ đồ của tầng (US-059).
/// </summary>
public sealed record LayoutVersionSummaryDto(
    int Id,
    int FloorId,
    int VersionNo,
    bool IsPublished,
    DateTime? PublishedAtUtc,
    int CreatedByUserId,
    string? ChangeNote,
    DateTime CreatedAtUtc);

/// <summary>
/// Chi tiết đầy đủ của một phiên bản sơ đồ tầng (US-059).
/// </summary>
public sealed record FloorLayoutDetailDto(
    int FloorId,
    string FloorName,
    int Level,
    int VersionNo,
    bool IsPublished,
    DateTime? PublishedAtUtc,
    int Columns,
    int Rows,
    string? ChangeNote,
    int CreatedByUserId,
    DateTime CreatedAtUtc,
    IReadOnlyList<LayoutCellDto> Cells);

/// <summary>
/// Lệnh lưu bản nháp layout sơ đồ lưới của tầng (US-059).
/// Không tác động đến bảng vật lý Slots.
/// </summary>
public sealed record SaveFloorLayoutDraftCommand(
    int FloorId,
    int Columns,
    int Rows,
    IReadOnlyList<LayoutCellInputDto> Cells,
    string? ChangeNote = null,
    int UserId = 0);

/// <summary>
/// Lệnh xuất bản layout mới và kích hoạt đồng bộ hóa bảng Slots (US-059).
/// </summary>
public sealed record PublishFloorLayoutCommand(
    int FloorId,
    int Columns,
    int Rows,
    IReadOnlyList<LayoutCellInputDto> Cells,
    string? ChangeNote = null,
    int UserId = 0);

/// <summary>
/// Request DTO cho API lưu bản nháp layout (US-059).
/// </summary>
public sealed record SaveFloorLayoutDraftRequest(
    int Columns,
    int Rows,
    IReadOnlyList<LayoutCellInputDto> Cells,
    string? ChangeNote = null);

/// <summary>
/// Request DTO cho API xuất bản layout (US-059).
/// </summary>
public sealed record PublishFloorLayoutRequest(
    int Columns,
    int Rows,
    IReadOnlyList<LayoutCellInputDto> Cells,
    string? ChangeNote = null);


/// <summary>
/// Request DTO cho API khôi phục sơ đồ về phiên bản cũ (US-060).
/// </summary>
public sealed record RollbackFloorLayoutRequest(
    string? ChangeNote = null);

/// <summary>
/// Lệnh khôi phục layout sơ đồ tầng về phiên bản lịch sử TargetVersionNo (US-060).
/// Bảo vệ tuyệt đối ô đỗ đang có xe (Occupied) hoặc giữ chỗ (Reserved).
/// </summary>
public sealed record RollbackFloorLayoutCommand(
    int FloorId,
    int TargetVersionNo,
    string? ChangeNote = null,
    int UserId = 0);

/// <summary>
/// DTO thông tin khác biệt của một ô đỗ khi so sánh giữa 2 phiên bản sơ đồ (US-060).
/// </summary>
public sealed record LayoutSlotDiffDto(
    string Code,
    string DiffType,
    int? OldX,
    int? OldY,
    int? NewX,
    int? NewY,
    string? OldSlotType,
    string? NewSlotType,
    string? OldMaxVehicleType,
    string? NewMaxVehicleType,
    string? CurrentSlotState,
    bool HasActiveBooking,
    bool IsSafetyBlocker,
    string? BlockerReason = null);

/// <summary>
/// DTO kết quả so sánh (Diff) giữa 2 phiên bản sơ đồ mặt bằng (US-060).
/// </summary>
public sealed record FloorLayoutDiffDto(
    int FloorId,
    int FromVersionNo,
    int? ToVersionNo,
    bool GridSizeChanged,
    int OldColumns,
    int OldRows,
    int NewColumns,
    int NewRows,
    IReadOnlyList<LayoutSlotDiffDto> AddedSlots,
    IReadOnlyList<LayoutSlotDiffDto> RemovedSlots,
    IReadOnlyList<LayoutSlotDiffDto> ModifiedSlots,
    bool CanSafelyApply,
    IReadOnlyList<string> SafetyBlockers,
    IReadOnlyList<string> Warnings);

/// <summary>
/// Request DTO kiểm tra an toàn sơ đồ trước khi xuất bản hoặc lưu (US-060).
/// </summary>
public sealed record FloorLayoutSafetyCheckRequest(
    int Columns,
    int Rows,
    IReadOnlyList<LayoutCellInputDto> Cells);

/// <summary>
/// Command kiểm tra an toàn sơ đồ trước khi xuất bản (US-060).
/// </summary>
public sealed record FloorLayoutSafetyCheckCommand(
    int FloorId,
    int Columns,
    int Rows,
    IReadOnlyList<LayoutCellInputDto> Cells);

/// <summary>
/// DTO kết quả kiểm tra tác động an toàn trước xuất bản (US-060).
/// </summary>
public sealed record FloorLayoutSafetyCheckResultDto(
    bool CanProceed,
    int TotalActiveSlotsInDb,
    int TotalSlotsInNewLayout,
    int RemovedSlotsCount,
    IReadOnlyList<string> ActiveBookingAtRiskSlots,
    IReadOnlyList<string> SafetyBlockers,
    IReadOnlyList<string> Warnings);
