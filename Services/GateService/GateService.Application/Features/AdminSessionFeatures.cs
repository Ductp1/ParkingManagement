using ParkingManagement.SharedKernel.Enums;
using ParkingManagement.SharedKernel.Exceptions;
using ParkingManagement.SharedKernel.Rules;

namespace GateService.Application.Features;

/// <summary>Bộ lọc danh sách lượt gửi cho Admin; null = không lọc (mọi bãi, mọi trạng thái).</summary>
public sealed record AdminSessionFilter(int? ParkingLotId = null, ParkingSessionStatus? Status = null, bool? IsWalkIn = null,
    string? Search = null, int Page = 1, int PageSize = 20);

public sealed record AdminSessionPageDto(IReadOnlyList<ParkingSessionDto> Items, int Page, int PageSize, int Total);

public interface IAdminSessionQueries
{
    /// <summary>Mới vào trước. <paramref name="plateSearch"/> là từ khóa đã chuẩn hóa như biển số.</summary>
    Task<AdminSessionPageDto> ListAsync(AdminSessionFilter filter, string? plateSearch, DateTime nowUtc, CancellationToken cancellationToken);
}

public interface IListAdminSessionsUseCase
{
    Task<AdminSessionPageDto> ExecuteAsync(AdminSessionFilter filter, CancellationToken cancellationToken = default);
}

/// <summary>Gate Activity của Admin: xem lượt gửi toàn sàn (khác API cổng của nhân viên vốn mặc định xe đang đỗ).</summary>
public sealed class ListAdminSessionsUseCase(IAdminSessionQueries queries, TimeProvider timeProvider) : IListAdminSessionsUseCase
{
    private const int MaxPageSize = 100;

    public Task<AdminSessionPageDto> ExecuteAsync(AdminSessionFilter filter, CancellationToken cancellationToken = default)
    {
        if (filter.ParkingLotId is <= 0) throw new ValidationException("parkingLotId phải là số nguyên dương.");
        if (filter.Page < 1 || filter.PageSize is < 1 or > MaxPageSize)
            throw new ValidationException($"page phải ≥ 1 và pageSize trong khoảng 1–{MaxPageSize}.");

        var search = string.IsNullOrWhiteSpace(filter.Search) ? null : filter.Search.Trim();
        if (search is { Length: > 50 }) throw new ValidationException("Từ khóa tìm kiếm tối đa 50 ký tự.");
        var plate = search is null ? null : PlateNormalizer.Normalize(search);
        return queries.ListAsync(filter with { Search = search }, string.IsNullOrEmpty(plate) ? null : plate,
            timeProvider.GetUtcNow().UtcDateTime, cancellationToken);
    }
}
