using ParkingManagement.SharedKernel.Domain;

namespace AdminService.Domain.Entities;

/// <summary>
/// [AdminService] Vật trang trí 3D (.glb) đặt trên một ô của sơ đồ tầng (US-059). File nằm ở IFileStorage, không đổi sau khi tải lên;
/// chỉ vị trí, góc xoay và tỉ lệ sửa được.
/// </summary>
public class LotDecoration : BaseEntity
{
    /// <summary>→ ParkingService (không FK).</summary>
    public int ParkingLotId { get; set; }
    /// <summary>→ ParkingService (không FK).</summary>
    public int FloorId { get; set; }
    public string FileKey { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public string Sha256 { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    /// <summary>Ô trên lưới sơ đồ.</summary>
    public int X { get; set; }
    public int Y { get; set; }
    public int RotationDeg { get; set; }
    public double Scale { get; set; } = 1;
    public int CreatedByUserId { get; set; }
}
