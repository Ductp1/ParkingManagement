using ParkingService.Application.Abstractions;
using ParkingService.Application.Features.Kyb;
using ParkingService.Infrastructure.Imaging;

namespace ParkingService.Test;

/// <summary>Q6 (30/11): đọc GPS / giờ chụp / thiết bị từ EXIF ảnh hiện trường. Ảnh mẫu là JPEG tự dựng với tọa độ giả.</summary>
public class KybSitePhotoExifTests
{
    /// <summary>JPEG tối thiểu: Apple iPhone 14 Pro, chụp 29/11/2026 20:50 (+07:00), 10°50'26.8"N 106°47'51.2"E (giả).</summary>
    private static readonly byte[] JpegWithGps = Convert.FromBase64String(
        "/9j/4QD6RXhpZgAASUkqAAgAAAAEAA8BAgAGAAAAkgAAABABAgAOAAAAmAAAAGmHBAABAAAAPgAAACWIBAABAAAAXAAAAAAAAAACAAOQAgAUAAAApgAAABGQAgAHAAAAugAAAAAAAAAEAAEAAgACAAAATgAAAAIABQADAAAAwgAAAAMAAgACAAAARQAAAAQABQADAAAA2gAAAAAAAABBcHBsZQBpUGhvbmUgMTQgUHJvADIwMjY6MTE6MjkgMjA6NTA6MDAAKzA3OjAwAAAKAAAAAQAAADIAAAABAAAADAEAAAoAAABqAAAAAQAAAC8AAAABAAAAAAIAAAoAAAD/2Q==");

    [Fact]
    public void Reads_location_capture_time_and_device()
    {
        var meta = new ExifPhotoMetadataReader().Read(new MemoryStream(JpegWithGps));

        Assert.Equal(10.840778, meta.Latitude!.Value, 5);
        Assert.Equal(106.797556, meta.Longitude!.Value, 5);
        Assert.Equal(new DateTime(2026, 11, 29, 13, 50, 0, DateTimeKind.Utc), meta.TakenAtUtc);
        Assert.Equal("Apple iPhone 14 Pro", meta.Device);
    }

    [Fact]
    public void Image_without_exif_gives_empty_metadata()
    {
        var meta = new ExifPhotoMetadataReader().Read(new MemoryStream([0xFF, 0xD8, 0xFF, 0xD9]));
        Assert.Equal(new PhotoMetadata(null, null, null, null), meta);
    }
}
