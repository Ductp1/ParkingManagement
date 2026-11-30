namespace ParkingService.Application.Abstractions;

/// <summary>Thông tin đọc từ EXIF của ảnh hiện trường (null = ảnh không có trường đó).</summary>
public sealed record PhotoMetadata(double? Latitude, double? Longitude, DateTime? TakenAtUtc, string? Device);

/// <summary>Đọc EXIF (JPEG / PNG / WebP / HEIC). Không ném lỗi: ảnh hỏng hoặc không có EXIF → các trường null.</summary>
public interface IPhotoMetadataReader
{
    PhotoMetadata Read(Stream image);
}
