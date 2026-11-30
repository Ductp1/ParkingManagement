using System.Globalization;
using MetadataExtractor;
using MetadataExtractor.Formats.Exif;
using ParkingService.Application.Abstractions;

namespace ParkingService.Infrastructure.Imaging;

/// <summary>Đọc EXIF bằng MetadataExtractor (JPEG, PNG, WebP, HEIC). Ảnh không đọc được → mọi trường null.</summary>
public sealed class ExifPhotoMetadataReader : IPhotoMetadataReader
{
    public PhotoMetadata Read(Stream image)
    {
        IReadOnlyList<MetadataExtractor.Directory> directories;
        try
        {
            directories = ImageMetadataReader.ReadMetadata(image);
        }
        catch (Exception ex) when (ex is ImageProcessingException or IOException)
        {
            return new PhotoMetadata(null, null, null, null);
        }

        double? lat = null, lng = null;
        var gps = directories.OfType<GpsDirectory>().FirstOrDefault();
        // (0, 0) là giá trị rác của một số máy khi tắt định vị.
        if (gps?.TryGetGeoLocation(out var location) == true && !location.IsZero)
        {
            lat = location.Latitude;
            lng = location.Longitude;
        }

        var ifd0 = directories.OfType<ExifIfd0Directory>().FirstOrDefault();
        var make = ifd0?.GetDescription(ExifDirectoryBase.TagMake)?.Trim();
        var model = ifd0?.GetDescription(ExifDirectoryBase.TagModel)?.Trim();
        var device = string.Join(' ', new[] { make, model }.Where(s => !string.IsNullOrEmpty(s)));
        if (!string.IsNullOrEmpty(make) && model?.StartsWith(make, StringComparison.OrdinalIgnoreCase) == true) device = model;

        return new PhotoMetadata(lat, lng, TakenAtUtc(directories.OfType<ExifSubIfdDirectory>().FirstOrDefault()),
            device.Length == 0 ? null : device);
    }

    /// <summary>DateTimeOriginal là giờ máy ảnh; có OffsetTimeOriginal thì đổi ra UTC, không có thì coi là giờ Việt Nam (UTC+7).</summary>
    private static DateTime? TakenAtUtc(ExifSubIfdDirectory? exif)
    {
        if (exif is null || !exif.TryGetDateTime(ExifDirectoryBase.TagDateTimeOriginal, out var local)) return null;
        var offsetText = exif.GetDescription(ExifDirectoryBase.TagTimeZoneOriginal);
        var offset = TimeSpan.FromHours(7);
        if (!string.IsNullOrWhiteSpace(offsetText)
            && TimeSpan.TryParseExact(offsetText.TrimStart('+', '-'), @"hh\:mm", CultureInfo.InvariantCulture, out var parsed))
            offset = offsetText.StartsWith('-') ? -parsed : parsed;
        return DateTime.SpecifyKind(local - offset, DateTimeKind.Utc);
    }
}
