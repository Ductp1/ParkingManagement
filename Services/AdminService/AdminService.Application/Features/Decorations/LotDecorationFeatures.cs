using System.Buffers.Binary;
using System.Text.Json;
using AdminService.Application.Features.PartnerOnboarding;
using AdminService.Domain.Entities;
using ParkingManagement.SharedKernel.Exceptions;

namespace AdminService.Application.Features.Decorations;

public sealed record LotDecorationDto(int Id, int ParkingLotId, int FloorId, string FileName, string Sha256, long SizeBytes,
    int X, int Y, int RotationDeg, double Scale, DateTime CreatedAtUtc, string ModelPath);

public sealed record DecorationPlacement(int X, int Y, int RotationDeg = 0, double Scale = 1);

public sealed record DecorationModel(byte[] Content, string Sha256);

// ===== PORTS =====
public interface ILotDecorationRepository
{
    Task<IReadOnlyList<LotDecoration>> ListByLotAsync(int parkingLotId, CancellationToken cancellationToken);
    /// <summary>Có tracking; null nếu không có.</summary>
    Task<LotDecoration?> GetAsync(int id, CancellationToken cancellationToken);
    Task<int> CountByLotAsync(int parkingLotId, CancellationToken cancellationToken);
    void Add(LotDecoration decoration);
    void Remove(LotDecoration decoration);
    void AddAudit(AuditLog auditLog);
    Task SaveChangesAsync(CancellationToken cancellationToken);
}

/// <summary>Tầng của bãi bên ParkingService (GET /api/v1/parking-lots/{id}/hierarchy). Không gọi được → 503.</summary>
public interface ILotFloorDirectory
{
    /// <summary>Null khi ParkingService báo không có bãi.</summary>
    Task<IReadOnlyList<int>?> GetFloorIdsAsync(int parkingLotId, CancellationToken cancellationToken);
}

// ===== USE CASE =====
public interface ILotDecorationUseCase
{
    Task<IReadOnlyList<LotDecorationDto>> ListAsync(int parkingLotId, CancellationToken cancellationToken);
    Task<DecorationModel> GetModelAsync(int id, CancellationToken cancellationToken);
    Task<LotDecorationDto> UploadAsync(int parkingLotId, int floorId, UploadedFile file, DecorationPlacement placement, int adminUserId,
        CancellationToken cancellationToken);
    Task<LotDecorationDto> MoveAsync(int id, DecorationPlacement placement, int adminUserId, CancellationToken cancellationToken);
    Task DeleteAsync(int id, int adminUserId, CancellationToken cancellationToken);
}

public sealed class LotDecorationUseCase(ILotDecorationRepository repository, ILotFloorDirectory floors, IFileStorage storage)
    : ILotDecorationUseCase
{
    public const long MaxFileBytes = 20L * 1024 * 1024;
    public const int MaxPerLot = 30;
    private const int MaxGridIndex = 499;

    public async Task<IReadOnlyList<LotDecorationDto>> ListAsync(int parkingLotId, CancellationToken cancellationToken)
        => (await repository.ListByLotAsync(parkingLotId, cancellationToken)).Select(ToDto).ToList();

    public async Task<DecorationModel> GetModelAsync(int id, CancellationToken cancellationToken)
    {
        var decoration = await RequireAsync(id, cancellationToken);
        var content = await storage.ReadAsync(decoration.FileKey, cancellationToken)
            ?? throw new NotFoundException("File vật trang trí", id);
        return new DecorationModel(content, decoration.Sha256);
    }

    public async Task<LotDecorationDto> UploadAsync(int parkingLotId, int floorId, UploadedFile file, DecorationPlacement placement,
        int adminUserId, CancellationToken cancellationToken)
    {
        EnsureGlb(file);
        var normalized = Normalize(placement);

        var floorIds = await floors.GetFloorIdsAsync(parkingLotId, cancellationToken)
            ?? throw new NotFoundException("Bãi đỗ", parkingLotId);
        if (!floorIds.Contains(floorId))
            throw new ValidationException($"Tầng {floorId} không thuộc bãi {parkingLotId}.");
        // shortcut: hai lần tải đồng thời có thể vượt trần vài vật; khóa theo bãi nếu nhiều Admin cùng trang trí một bãi.
        if (await repository.CountByLotAsync(parkingLotId, cancellationToken) >= MaxPerLot)
            throw new ConflictException($"Mỗi bãi tối đa {MaxPerLot} vật trang trí. Xóa bớt trước khi thêm.");

        var name = Path.GetFileName(file.FileName.Replace('\\', '/')).Trim();
        var decoration = new LotDecoration
        {
            ParkingLotId = parkingLotId,
            FloorId = floorId,
            FileKey = $"decorations/{parkingLotId}/{Guid.NewGuid():N}.glb",
            FileName = name.Length == 0 ? "model.glb" : name[..Math.Min(name.Length, 200)],
            Sha256 = ContractSupport.Sha256Hex(file.Content),
            SizeBytes = file.Content.LongLength,
            CreatedByUserId = adminUserId,
        };
        Apply(decoration, normalized);

        await storage.SaveAsync(decoration.FileKey, file.Content, cancellationToken);
        try
        {
            repository.Add(decoration);
            repository.AddAudit(Audit("LotDecorationAdded", decoration, adminUserId, null, Snapshot(decoration)));
            await repository.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            await storage.DeleteAsync(decoration.FileKey, CancellationToken.None);
            throw;
        }
        return ToDto(decoration);
    }

    public async Task<LotDecorationDto> MoveAsync(int id, DecorationPlacement placement, int adminUserId, CancellationToken cancellationToken)
    {
        var normalized = Normalize(placement);
        var decoration = await RequireAsync(id, cancellationToken);
        var before = Snapshot(decoration);
        Apply(decoration, normalized);
        repository.AddAudit(Audit("LotDecorationMoved", decoration, adminUserId, before, Snapshot(decoration)));
        await repository.SaveChangesAsync(cancellationToken);
        return ToDto(decoration);
    }

    public async Task DeleteAsync(int id, int adminUserId, CancellationToken cancellationToken)
    {
        var decoration = await RequireAsync(id, cancellationToken);
        repository.Remove(decoration);
        repository.AddAudit(Audit("LotDecorationRemoved", decoration, adminUserId, Snapshot(decoration), null));
        await repository.SaveChangesAsync(cancellationToken);
        // Xóa file sau khi database đã lưu: lỗi ở đây chỉ để lại file thừa, không để lại bản ghi trỏ file mất.
        await storage.DeleteAsync(decoration.FileKey, cancellationToken);
    }

    private async Task<LotDecoration> RequireAsync(int id, CancellationToken cancellationToken)
        => await repository.GetAsync(id, cancellationToken) ?? throw new NotFoundException("Vật trang trí", id);

    /// <summary>glTF Binary: "glTF" + version 2 + tổng độ dài khớp file.</summary>
    private static void EnsureGlb(UploadedFile file)
    {
        if (file.Content.LongLength > MaxFileBytes || file.Length > MaxFileBytes)
            throw new ValidationException("File .glb tối đa 20 MB.");
        var bytes = file.Content.AsSpan();
        if (bytes.Length < 20 || !bytes[..4].SequenceEqual("glTF"u8)
            || BinaryPrimitives.ReadUInt32LittleEndian(bytes[4..]) != 2
            || BinaryPrimitives.ReadUInt32LittleEndian(bytes[8..]) != bytes.Length)
            throw new ValidationException("Chỉ nhận file glTF Binary (.glb) phiên bản 2.");
    }

    private static DecorationPlacement Normalize(DecorationPlacement p)
    {
        if (p.X is < 0 or > MaxGridIndex || p.Y is < 0 or > MaxGridIndex)
            throw new ValidationException($"Vị trí ô phải trong khoảng 0–{MaxGridIndex}.");
        if (!(p.Scale >= 0.1 && p.Scale <= 10))
            throw new ValidationException("Tỉ lệ phải trong khoảng 0.1–10.");
        return p with { RotationDeg = (p.RotationDeg % 360 + 360) % 360 };
    }

    private static void Apply(LotDecoration d, DecorationPlacement p)
        => (d.X, d.Y, d.RotationDeg, d.Scale) = (p.X, p.Y, p.RotationDeg, p.Scale);

    private static string Snapshot(LotDecoration d)
        => JsonSerializer.Serialize(new { d.ParkingLotId, d.FloorId, d.FileName, d.Sha256, d.X, d.Y, d.RotationDeg, d.Scale });

    private static AuditLog Audit(string action, LotDecoration d, int adminUserId, string? before, string? after) => new()
    {
        SourceService = "AdminService",
        UserId = adminUserId,
        Action = action,
        EntityName = nameof(LotDecoration),
        // Id chưa có khi thêm mới: định danh bằng khóa file (duy nhất, không đổi).
        EntityId = d.FileKey,
        OldValuesJson = before,
        NewValuesJson = after,
    };

    private static LotDecorationDto ToDto(LotDecoration d) => new(d.Id, d.ParkingLotId, d.FloorId, d.FileName, d.Sha256, d.SizeBytes,
        d.X, d.Y, d.RotationDeg, d.Scale, d.CreatedAtUtc, $"/api/v1/admin/decorations/{d.Id}/model.glb?v={d.Sha256}");
}
