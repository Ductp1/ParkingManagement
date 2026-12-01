using System.Text.RegularExpressions;
using ParkingManagement.SharedKernel.Exceptions;
using ParkingService.Application.Abstractions;
using ParkingService.Domain.Services;

namespace ParkingService.Application.Features.KybReview;

/// <summary>Một ảnh hiện trường kèm EXIF: vị trí, giờ chụp, thiết bị, khoảng cách tới tọa độ bãi. Readable = đọc được tệp.</summary>
public sealed record KybSitePhotoDto(string Url, string FileName, bool Readable, double? Latitude, double? Longitude,
    DateTime? TakenAtUtc, string? Device, double? DistanceMeters);

public interface IGetKybSitePhotosUseCase
{
    Task<IReadOnlyList<KybSitePhotoDto>> ExecuteAsync(int id, CancellationToken cancellationToken = default);
}

/// <summary>
/// US-055 (30/11): Admin xem vị trí từng ảnh như trang "thông tin ảnh" của điện thoại thay vì chỉ ô tọa độ chủ bãi tự nhập.
/// Đọc EXIF từ tệp đã lưu (server lưu nguyên byte nên EXIF còn) – không lưu thêm cột nào.
/// </summary>
public sealed partial class GetKybSitePhotosUseCase(IAdminKybQueries queries, IKybDocumentStorage storage, IPhotoMetadataReader reader)
    : IGetKybSitePhotosUseCase
{
    public async Task<IReadOnlyList<KybSitePhotoDto>> ExecuteAsync(int id, CancellationToken cancellationToken = default)
    {
        if (id <= 0) throw new ValidationException("id phải là số nguyên dương.");
        var row = await queries.GetDetailAsync(id, cancellationToken) ?? throw new NotFoundException("Hồ sơ KYB", id);
        var photos = new List<KybSitePhotoDto>();
        foreach (var url in AdminKybMapper.ParsePhotos(row.SitePhotoUrlsJson))
        {
            var fileName = url.Split('/').Last();
            var match = StoredDocument().Match(url);
            var file = match.Success && int.Parse(match.Groups[1].Value) == row.ParkingLotId
                ? await storage.ReadAsync(row.ParkingLotId, match.Groups[2].Value, cancellationToken)
                : null;
            if (file is null)
            {
                photos.Add(new KybSitePhotoDto(url, fileName, false, null, null, null, null, null));
                continue;
            }
            using var stream = new MemoryStream(file.Bytes);
            var meta = reader.Read(stream);
            double? distance = meta is { Latitude: { } lat, Longitude: { } lng }
                ? Math.Round(GeoDistance.HaversineKm(lat, lng, row.LotLatitude, row.LotLongitude) * 1000, 1)
                : null;
            photos.Add(new KybSitePhotoDto(url, fileName, true, meta.Latitude, meta.Longitude, meta.TakenAtUtc, meta.Device, distance));
        }
        return photos;
    }

    /// <summary>Đường dẫn LocalKybDocumentStorage trả về: /api/v1/parking-lots/{lotId}/kyb/documents/{fileId}.</summary>
    [GeneratedRegex(@"^/api/v1/parking-lots/(\d+)/kyb/documents/([A-Za-z0-9_.\-]+)$")]
    private static partial Regex StoredDocument();
}
