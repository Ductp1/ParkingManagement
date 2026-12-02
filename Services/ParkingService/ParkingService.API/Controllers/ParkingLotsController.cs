using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Enums;
using ParkingService.API.Authorization;
using ParkingService.Application.Abstractions;
using ParkingService.Application.Features.ParkingLots;

namespace ParkingService.API.Controllers;

public sealed record CreateParkingLotRequest(
    int OwnerProfileId,
    string Name,
    string Address,
    string City,
    string? District,
    double Latitude,
    double Longitude,
    int TotalSlots,
    int MaxHeightCm,
    TimeOnly OpenTime,
    TimeOnly CloseTime,
    IntegrationTier IntegrationTier = IntegrationTier.Manual,
    string? Description = null,
    string? HotlinePhone = null);

public sealed record UpdateParkingLotRequest(
    int OwnerProfileId,
    string Name,
    string Address,
    string City,
    string? District,
    int MaxHeightCm,
    TimeOnly OpenTime,
    TimeOnly CloseTime,
    string? Description = null,
    string? HotlinePhone = null);

/// <summary>
/// Controller quản lý bãi đỗ xe: Tìm kiếm, chi tiết, đăng ký bãi mới và cây phân cấp.
/// </summary>
[ApiController]
[Route("api/v1/parking-lots")]
public sealed class ParkingLotsController(
    IGetParkingLotByIdUseCase getParkingLotById,
    ISearchParkingLotsUseCase searchParkingLots,
    ICreateParkingLotUseCase createParkingLot,
    IUpdateParkingLotUseCase updateParkingLot,
    IDeleteParkingLotUseCase deleteParkingLot,
    IGetOwnerParkingLotsUseCase getOwnerParkingLots,
    IGetParkingLotHierarchyUseCase getParkingLotHierarchy,
    IGetOwnerExitImpactUseCase getOwnerExitImpact,
    ISuspendOwnerLotsUseCase suspendOwnerLots,
    ICurrentUser currentUser) : ControllerBase
{
    /// <summary>
    /// Chủ bãi thao tác cho chính mình: lấy OwnerProfileId từ token, bỏ qua giá trị client gửi.
    /// Chỉ Admin được chỉ định chủ bãi khác. Không phải Admin và token không có OwnerProfileId → null (403).
    /// </summary>
    private int? ActingOwnerId(int requested) =>
        currentUser.Roles.Contains("Admin") ? requested : currentUser.OwnerProfileId;

    /// <summary>GET /api/v1/parking-lots/{id} – Xem chi tiết bãi đỗ (UC-09).</summary>
    [HttpGet("{id:int}")]
    [ProducesResponseType<ParkingLotDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ParkingLotDto>> GetById(int id, CancellationToken cancellationToken)
        => Ok(await getParkingLotById.ExecuteAsync(new GetParkingLotByIdQuery(id), cancellationToken));

    /// <summary>GET /api/v1/parking-lots/search – Tìm bãi gần nhất theo tọa độ (UC-08).</summary>
    [HttpGet("search")]
    [ProducesResponseType<IReadOnlyList<ParkingLotSearchItemDto>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<ParkingLotSearchItemDto>>> Search(
        [FromQuery] double lat,
        [FromQuery] double lng,
        [FromQuery] double radiusKm = 5,
        [FromQuery] int? vehicleHeightCm = null,
        [FromQuery] int limit = 20,
        [FromQuery] string? amenities = null,
        [FromQuery] bool openNowOnly = false,
        [FromQuery] bool hasAvailableSlotsOnly = false,
        [FromQuery] string? sortBy = "Distance",
        CancellationToken cancellationToken = default)
        => Ok(await searchParkingLots.ExecuteAsync(new SearchParkingLotsQuery(lat, lng, radiusKm, vehicleHeightCm, limit, amenities, openNowOnly, hasAvailableSlotsOnly, sortBy), cancellationToken));

    /// <summary>POST /api/v1/parking-lots – Chủ bãi đăng ký bãi đỗ mới (UC-07).</summary>
    [HttpPost]
    [Authorize(Roles = "LotOwner,Admin")]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> Create([FromBody] CreateParkingLotRequest request, CancellationToken cancellationToken)
    {
        if (ActingOwnerId(request.OwnerProfileId) is not { } ownerProfileId) return Forbid();
        var command = new CreateParkingLotCommand(
            ownerProfileId,
            request.Name,
            request.Address,
            request.City,
            request.District,
            request.Latitude,
            request.Longitude,
            request.TotalSlots,
            request.MaxHeightCm,
            request.OpenTime,
            request.CloseTime,
            request.IntegrationTier,
            request.Description,
            request.HotlinePhone);

        var id = await createParkingLot.ExecuteAsync(command, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id }, new { id });
    }

    /// <summary>PUT /api/v1/parking-lots/{id} – Cập nhật thông tin bãi đỗ (UC-10).</summary>
    [HttpPut("{id:int}")]
    [Authorize(Roles = "LotOwner,Admin")]
    [RequireLotOwner(LotPart.Lot, "id")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> Update(int id, [FromBody] UpdateParkingLotRequest request, CancellationToken cancellationToken)
    {
        if (ActingOwnerId(request.OwnerProfileId) is not { } ownerProfileId) return Forbid();
        var command = new UpdateParkingLotCommand(
            id,
            ownerProfileId,
            request.Name,
            request.Address,
            request.City,
            request.District,
            request.MaxHeightCm,
            request.OpenTime,
            request.CloseTime,
            request.Description,
            request.HotlinePhone);

        await updateParkingLot.ExecuteAsync(command, cancellationToken);
        return NoContent();
    }

    /// <summary>DELETE /api/v1/parking-lots/{id} – Xóa bãi đỗ xe của chủ bãi (Soft-delete).</summary>
    [HttpDelete("{id:int}")]
    [Authorize(Roles = "LotOwner,Admin")]
    [RequireLotOwner(LotPart.Lot, "id")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> Delete(int id, [FromQuery] int ownerProfileId = 0, CancellationToken cancellationToken = default)
    {
        if (ActingOwnerId(ownerProfileId) is not { } resolvedOwnerId) return Forbid();
        await deleteParkingLot.ExecuteAsync(id, resolvedOwnerId, cancellationToken);
        return NoContent();
    }

    /// <summary>GET /api/v1/parking-lots/owner/{ownerProfileId} – Danh sách bãi của chủ bãi (Owner Portal).</summary>
    [HttpGet("owner/{ownerProfileId:int}")]
    [ProducesResponseType<IReadOnlyList<OwnerParkingLotItemDto>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<OwnerParkingLotItemDto>>> GetByOwner(int ownerProfileId, CancellationToken cancellationToken)
    {
        // SupportService / GateService gọi bằng khóa nội bộ; người dùng: Admin mọi chủ bãi, LotOwner chỉ của mình.
        var keys = HttpContext.RequestServices.GetRequiredService<ParkingManagement.ServiceDefaults.Security.InternalApiKeyAuthenticator>();
        if (!keys.IsFrom(Request.Headers.Authorization, "SupportService", "GateService"))
        {
            if (User.Identity?.IsAuthenticated != true) return Unauthorized();
            if (!User.IsInRole("Admin") && !(User.IsInRole("LotOwner") && User.FindFirst("OwnerProfileId")?.Value == ownerProfileId.ToString()))
                return Forbid();
        }
        return Ok(await getOwnerParkingLots.ExecuteAsync(ownerProfileId, cancellationToken));
    }

    /// <summary>
    /// GET /api/v1/parking-lots/{id}/hierarchy – Toàn bộ cây cấu trúc Lot → Zone → Floor → Slot.
    /// HỢP ĐỒNG BÀN GIAO SỐ 4 GIAO 23/10 cho TV2, TV6, TV7.
    /// </summary>
    [HttpGet("{id:int}/hierarchy")]
    [ProducesResponseType<ParkingLotHierarchyDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ParkingLotHierarchyDto>> GetHierarchy(int id, CancellationToken cancellationToken)
        => Ok(await getParkingLotHierarchy.ExecuteAsync(new GetParkingLotHierarchyQuery(id), cancellationToken));

    /// <summary>GET /api/v1/parking-lots/owner-exit/impact – Đánh giá tác động bãi đỗ trước khi chủ bãi rời nền tảng (US-057).</summary>
    [HttpGet("owner-exit/impact")]
    [Authorize(Roles = "LotOwner,Admin")]
    [ProducesResponseType<OwnerExitImpactSummaryDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<OwnerExitImpactSummaryDto>> GetOwnerExitImpact(
        [FromQuery] int ownerProfileId,
        CancellationToken cancellationToken)
        => ActingOwnerId(ownerProfileId) == ownerProfileId
            ? Ok(await getOwnerExitImpact.ExecuteAsync(ownerProfileId, cancellationToken))
            : Forbid();

    /// <summary>POST /api/v1/parking-lots/owner-exit/suspend-all – Đình chỉ toàn bộ bãi xe khi chủ bãi rời nền tảng (US-057).</summary>
    [HttpPost("owner-exit/suspend-all")]
    [Authorize(Roles = "LotOwner,Admin")]
    [ProducesResponseType<SuspendOwnerLotsResultDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<SuspendOwnerLotsResultDto>> SuspendOwnerLots(
        [FromQuery] int ownerProfileId,
        CancellationToken cancellationToken)
        => ActingOwnerId(ownerProfileId) == ownerProfileId
            ? Ok(await suspendOwnerLots.ExecuteAsync(ownerProfileId, cancellationToken))
            : Forbid();
}
