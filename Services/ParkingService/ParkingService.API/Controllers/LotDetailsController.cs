using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using ParkingManagement.ServiceDefaults;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Exceptions;
using ParkingService.Application.Features.LotDetails;

namespace ParkingService.API.Controllers;

/// <summary>
/// Controller quản lý danh mục & cấu hình tiện ích (Amenities), bộ ảnh (Photos), ảnh bìa và thuộc tính bãi xe (US-064, EP09).
/// Tuyến đường: /api/v1/parking-lots/...
/// BẢO MẬT (fix TV5/TV6 – SEC): các endpoint ĐỌC giữ ẩn danh (tài xế xem thông tin bãi);
/// mọi endpoint GHI yêu cầu đăng nhập và ownerProfileId lấy CHỈ từ claim JWT của chủ bãi
/// (Admin được thao tác hộ) — hết nhận ownerProfileId do client gửi nên không ai tự xưng
/// chủ bãi để sửa tiện ích/ảnh/thuộc tính của bãi người khác.
/// </summary>
[ApiController]
[Route("api/v1/parking-lots")]
public sealed class LotDetailsController(
    IGetStandardAmenitiesCatalogUseCase getStandardAmenitiesCatalog,
    IGetLotAmenitiesUseCase getLotAmenities,
    IUpdateLotAmenitiesUseCase updateLotAmenities,
    IAddLotAmenityUseCase addLotAmenity,
    IDeleteLotAmenityUseCase deleteLotAmenity,
    IGetLotPhotosUseCase getLotPhotos,
    IAddLotPhotoUseCase addLotPhoto,
    IUpdateLotPhotoUseCase updateLotPhoto,
    ISetCoverPhotoUseCase setCoverPhoto,
    IReorderLotPhotosUseCase reorderLotPhotos,
    IDeleteLotPhotoUseCase deleteLotPhoto,
    IGetLotAttributesUseCase getLotAttributes,
    IUpdateLotAttributesUseCase updateLotAttributes,
    ICurrentUser currentUser) : ControllerBase
{
    private bool IsAdmin => currentUser.Roles.Contains("Admin");

    /// <summary>ownerProfileId bắt buộc từ claim JWT của chủ bãi — thiếu claim → 403.</summary>
    private int RequireOwnerProfileId => currentUser.OwnerProfileId
        ?? throw new ForbiddenException("Chỉ chủ bãi (token có OwnerProfileId) mới sửa được thông tin bãi.");

    /// <summary>ownerId lấy từ token: LotOwner = claim (bắt buộc); Admin có thể không mang claim khi thao tác hộ → null.</summary>
    private int? EffectiveOwnerId => IsAdmin ? currentUser.OwnerProfileId : RequireOwnerProfileId;

    // ==================== AMENITIES ====================

    /// <summary>GET /api/v1/parking-lots/amenities/catalog - Danh mục tiện ích chuẩn hệ thống (công khai).</summary>
    [HttpGet("amenities/catalog")]
    [ProducesResponseType<IReadOnlyList<AmenityCatalogItemDto>>(StatusCodes.Status200OK)]
    public ActionResult<IReadOnlyList<AmenityCatalogItemDto>> GetCatalog()
        => Ok(getStandardAmenitiesCatalog.Execute());

    /// <summary>GET /api/v1/parking-lots/{lotId}/amenities - Danh sách tiện ích hiện có của bãi (công khai).</summary>
    [HttpGet("{lotId:int}/amenities")]
    [ProducesResponseType<IReadOnlyList<LotAmenityDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IReadOnlyList<LotAmenityDto>>> GetAmenities(int lotId, CancellationToken cancellationToken)
        => Ok(await getLotAmenities.ExecuteAsync(lotId, cancellationToken));

    /// <summary>PUT /api/v1/parking-lots/{lotId}/amenities - Cập nhật toàn bộ tiện ích của bãi (Batch replace; chỉ chủ bãi).</summary>
    [HttpPut("{lotId:int}/amenities")]
    [Authorize]
    [ProducesResponseType<IReadOnlyList<LotAmenityDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<IReadOnlyList<LotAmenityDto>>> UpdateAmenities(
        int lotId,
        [FromBody] UpdateLotAmenitiesRequest request,
        CancellationToken cancellationToken)
        => Ok(await updateLotAmenities.ExecuteAsync(lotId, request, EffectiveOwnerId, cancellationToken));

    /// <summary>POST /api/v1/parking-lots/{lotId}/amenities - Thêm một tiện ích vào bãi xe (chỉ chủ bãi).</summary>
    [HttpPost("{lotId:int}/amenities")]
    [Authorize]
    [ProducesResponseType<LotAmenityDto>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<LotAmenityDto>> AddAmenity(
        int lotId,
        [FromBody] LotAmenityInputDto request,
        CancellationToken cancellationToken)
        => StatusCode(StatusCodes.Status201Created,
            await addLotAmenity.ExecuteAsync(lotId, request, EffectiveOwnerId, cancellationToken));

    /// <summary>DELETE /api/v1/parking-lots/{lotId}/amenities/{code} - Xóa tiện ích khỏi bãi xe (chỉ chủ bãi).</summary>
    [HttpDelete("{lotId:int}/amenities/{code}")]
    [Authorize]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteAmenity(
        int lotId,
        string code,
        CancellationToken cancellationToken)
    {
        await deleteLotAmenity.ExecuteAsync(lotId, code, EffectiveOwnerId, cancellationToken);
        return NoContent();
    }

    // ==================== PHOTOS ====================

    /// <summary>GET /api/v1/parking-lots/{lotId}/photos - Lấy danh sách ảnh bãi xe theo SortOrder (công khai).</summary>
    [HttpGet("{lotId:int}/photos")]
    [ProducesResponseType<IReadOnlyList<LotPhotoDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IReadOnlyList<LotPhotoDto>>> GetPhotos(int lotId, CancellationToken cancellationToken)
        => Ok(await getLotPhotos.ExecuteAsync(lotId, cancellationToken));

    /// <summary>POST /api/v1/parking-lots/{lotId}/photos - Thêm ảnh mới vào bộ sưu tập của bãi (chỉ chủ bãi).</summary>
    [HttpPost("{lotId:int}/photos")]
    [Authorize]
    [ProducesResponseType<LotPhotoDto>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LotPhotoDto>> AddPhoto(
        int lotId,
        [FromBody] AddLotPhotoRequest request,
        CancellationToken cancellationToken)
        => StatusCode(StatusCodes.Status201Created,
            await addLotPhoto.ExecuteAsync(lotId, request, EffectiveOwnerId, cancellationToken));

    /// <summary>PUT /api/v1/parking-lots/{lotId}/photos/{photoId} - Cập nhật chú thích hoặc thứ tự ảnh (chỉ chủ bãi).</summary>
    [HttpPut("{lotId:int}/photos/{photoId:int}")]
    [Authorize]
    [ProducesResponseType<LotPhotoDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LotPhotoDto>> UpdatePhoto(
        int lotId,
        int photoId,
        [FromBody] UpdateLotPhotoRequest request,
        CancellationToken cancellationToken)
        => Ok(await updateLotPhoto.ExecuteAsync(lotId, photoId, request, EffectiveOwnerId, cancellationToken));

    /// <summary>POST /api/v1/parking-lots/{lotId}/photos/{photoId}/set-cover - Đặt ảnh làm ảnh bìa đại diện (chỉ chủ bãi).</summary>
    [HttpPost("{lotId:int}/photos/{photoId:int}/set-cover")]
    [Authorize]
    [ProducesResponseType<LotPhotoDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LotPhotoDto>> SetCover(
        int lotId,
        int photoId,
        CancellationToken cancellationToken)
        => Ok(await setCoverPhoto.ExecuteAsync(lotId, photoId, EffectiveOwnerId, cancellationToken));

    /// <summary>PUT /api/v1/parking-lots/{lotId}/photos/reorder - Sắp xếp lại thứ tự hiển thị của các ảnh (chỉ chủ bãi).</summary>
    [HttpPut("{lotId:int}/photos/reorder")]
    [Authorize]
    [ProducesResponseType<IReadOnlyList<LotPhotoDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IReadOnlyList<LotPhotoDto>>> ReorderPhotos(
        int lotId,
        [FromBody] ReorderLotPhotosRequest request,
        CancellationToken cancellationToken)
        => Ok(await reorderLotPhotos.ExecuteAsync(lotId, request, EffectiveOwnerId, cancellationToken));

    /// <summary>DELETE /api/v1/parking-lots/{lotId}/photos/{photoId} - Xóa ảnh khỏi bãi xe (chỉ chủ bãi).</summary>
    [HttpDelete("{lotId:int}/photos/{photoId:int}")]
    [Authorize]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeletePhoto(
        int lotId,
        int photoId,
        CancellationToken cancellationToken)
    {
        await deleteLotPhoto.ExecuteAsync(lotId, photoId, EffectiveOwnerId, cancellationToken);
        return NoContent();
    }

    // ==================== LOT ATTRIBUTES ====================

    /// <summary>GET /api/v1/parking-lots/{lotId}/attributes - Lấy thuộc tính tổng hợp của bãi xe (công khai).</summary>
    [HttpGet("{lotId:int}/attributes")]
    [ProducesResponseType<LotAttributesDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LotAttributesDto>> GetAttributes(int lotId, CancellationToken cancellationToken)
        => Ok(await getLotAttributes.ExecuteAsync(lotId, cancellationToken));

    /// <summary>PUT /api/v1/parking-lots/{lotId}/attributes - Cập nhật thuộc tính mô tả, hotline, chiều cao bãi (chỉ chủ bãi).</summary>
    [HttpPut("{lotId:int}/attributes")]
    [Authorize]
    [ProducesResponseType<LotAttributesDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LotAttributesDto>> UpdateAttributes(
        int lotId,
        [FromBody] UpdateLotAttributesRequest request,
        CancellationToken cancellationToken)
        => Ok(await updateLotAttributes.ExecuteAsync(lotId, request, EffectiveOwnerId, cancellationToken));
}