using System.Globalization;
using AdminService.Application.Features.Decorations;
using AdminService.Application.Features.PartnerOnboarding;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ParkingManagement.SharedKernel.Contracts;

namespace AdminService.API.Controllers;

public sealed class UploadDecorationForm
{
    public IFormFile? File { get; set; }
    public int FloorId { get; set; }
    public int X { get; set; }
    public int Y { get; set; }
    public int RotationDeg { get; set; }
    /// <summary>Chuỗi: form được đọc theo culture của máy chủ ("1.5" có thể thành 15), nên parse invariant ở controller.</summary>
    public string? Scale { get; set; }
}

/// <summary>
/// US-059: vật trang trí 3D của sơ đồ bãi. Đọc danh sách và tải mô hình công khai (màn 3D cho tài xế / chủ bãi);
/// thêm, di chuyển, xóa chỉ Admin, người thao tác lấy từ JWT.
/// </summary>
[ApiController]
[Route("api/v1/admin")]
[Authorize(Policy = "RequireAdmin")]
public sealed class AdminLotDecorationsController(ILotDecorationUseCase decorations, ICurrentUser currentUser) : ControllerBase
{
    private const long UploadLimit = LotDecorationUseCase.MaxFileBytes + 64 * 1024;

    [HttpGet("parking-lots/{lotId:int}/decorations")]
    [AllowAnonymous]
    [ProducesResponseType<IReadOnlyList<LotDecorationDto>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<LotDecorationDto>>> List(int lotId, CancellationToken cancellationToken)
        => Ok(await decorations.ListAsync(lotId, cancellationToken));

    [HttpGet("decorations/{id:int}/model.glb")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Model(int id, CancellationToken cancellationToken)
    {
        var model = await decorations.GetModelAsync(id, cancellationToken);
        // URL kèm ?v=sha và file không đổi sau khi tải lên → cache dài hạn.
        Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        Response.Headers.ETag = $"\"{model.Sha256}\"";
        Response.Headers.XContentTypeOptions = "nosniff";
        return File(model.Content, "model/gltf-binary");
    }

    [HttpPost("parking-lots/{lotId:int}/decorations")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(UploadLimit)]
    [RequestFormLimits(MultipartBodyLengthLimit = UploadLimit)]
    [ProducesResponseType<LotDecorationDto>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<LotDecorationDto>> Upload(int lotId, [FromForm] UploadDecorationForm form,
        CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } adminId) return Unauthorized();
        if (form.File is not { Length: > 0 and <= LotDecorationUseCase.MaxFileBytes } file)
            return Problem("Chọn file .glb không rỗng, tối đa 20 MB.", statusCode: StatusCodes.Status400BadRequest);
        var scale = 1d;
        if (form.Scale is { Length: > 0 } && !double.TryParse(form.Scale, NumberStyles.Float, CultureInfo.InvariantCulture, out scale))
            return Problem("Tỉ lệ không hợp lệ (dùng dấu chấm, ví dụ 1.5).", statusCode: StatusCodes.Status400BadRequest);
        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, cancellationToken);
        var created = await decorations.UploadAsync(lotId, form.FloorId, new UploadedFile(file.FileName, file.Length, buffer.ToArray()),
            new DecorationPlacement(form.X, form.Y, form.RotationDeg, scale), adminId, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, created);
    }

    [HttpPut("decorations/{id:int}")]
    [ProducesResponseType<LotDecorationDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LotDecorationDto>> Move(int id, [FromBody] DecorationPlacement placement, CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } adminId) return Unauthorized();
        return Ok(await decorations.MoveAsync(id, placement, adminId, cancellationToken));
    }

    [HttpDelete("decorations/{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(int id, CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } adminId) return Unauthorized();
        await decorations.DeleteAsync(id, adminId, cancellationToken);
        return NoContent();
    }
}
