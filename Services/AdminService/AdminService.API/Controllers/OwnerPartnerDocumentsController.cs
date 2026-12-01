using AdminService.Application.Features.PartnerOnboarding;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ParkingManagement.SharedKernel.Contracts;

namespace AdminService.API.Controllers;

/// <summary>
/// Q7 (30/11): giấy tờ hồ sơ đối tác dùng lại cho KYB từng bãi. Chủ bãi lấy từ token (không nhận ?ownerProfileId – tránh lặp IDOR S1);
/// Admin xem theo chủ bãi của hồ sơ KYB, mở tệp qua endpoint Admin sẵn có /admin/partner-applications/{id}/documents/{docId}/file.
/// </summary>
[ApiController]
public sealed class OwnerPartnerDocumentsController(IGetOwnerPartnerDocumentsUseCase documents, ICurrentUser currentUser) : ControllerBase
{
    /// <summary>GET /api/v1/partner-applications/mine/documents – 200 giấy tờ dùng lại được; 204 khi chủ bãi không có hồ sơ đối tác.</summary>
    [HttpGet("api/v1/partner-applications/mine/documents")]
    [Authorize(Policy = "RequireOwner")]
    [ProducesResponseType<OwnerPartnerDocumentsDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Mine(CancellationToken cancellationToken)
    {
        if (currentUser.OwnerProfileId is not { } ownerId) return Forbid();
        var result = await documents.ExecuteAsync(ownerId, cancellationToken);
        return result is null ? NoContent() : Ok(result);
    }

    /// <summary>GET /api/v1/partner-applications/mine/documents/3/file – chủ bãi mở lại tệp của mình.</summary>
    [HttpGet("api/v1/partner-applications/mine/documents/{documentId:int}/file")]
    [Authorize(Policy = "RequireOwner")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> MineFile(int documentId, CancellationToken cancellationToken)
    {
        if (currentUser.OwnerProfileId is not { } ownerId) return Forbid();
        var file = await documents.GetFileAsync(ownerId, documentId, cancellationToken);
        Response.Headers.CacheControl = "private, no-store";
        Response.Headers.XContentTypeOptions = "nosniff";
        Response.Headers.ContentSecurityPolicy = "default-src 'none'; img-src 'self'; object-src 'self'";
        return File(file.Content, file.ContentType, file.FileName);
    }

    /// <summary>GET /api/v1/admin/owners/9/partner-documents – Admin xem giấy tờ đối tác của chủ bãi trong KYB review; 204 khi không có.</summary>
    [HttpGet("api/v1/admin/owners/{ownerProfileId:int}/partner-documents")]
    [Authorize(Policy = "RequireAdmin")]
    [ProducesResponseType<OwnerPartnerDocumentsDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> ForOwner(int ownerProfileId, CancellationToken cancellationToken)
    {
        var result = await documents.ExecuteAsync(ownerProfileId, cancellationToken);
        return result is null ? NoContent() : Ok(result);
    }
}
