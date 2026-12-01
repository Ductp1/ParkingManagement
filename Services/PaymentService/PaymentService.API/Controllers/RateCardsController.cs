using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Exceptions;
using PaymentService.Application.Features.RateCards;
using PaymentService.Application.Interfaces;
using PaymentService.Domain.Entities;

namespace PaymentService.API.Controllers;

/// <summary>
/// Controller quản lý cấu hình biểu giá đỗ xe, phụ thu lễ, cuối tuần, qua đêm và kiểm soát thay đổi giá (US-070, US-071, US-072).
/// Xem: Admin hoặc chủ bãi. Tạo / sửa: chỉ chủ bãi, OwnerProfileId luôn lấy từ token.
/// </summary>
[ApiController]
[Route("api/v1/rate-cards")]
[Authorize(Roles = "Admin,LotOwner")]
public sealed class RateCardsController(
    ICreateRateCardUseCase createUseCase,
    IGetRateCardsByLotUseCase getUseCase,
    IUpdateRateCardUseCase updateUseCase,
    IRateCardAuditLogRepository auditRepo,
    IOwnerLotLookup ownerLots,
    ICurrentUser currentUser) : ControllerBase
{
    /// <summary>
    /// POST /api/v1/rate-cards – Thiết lập và tạo mới bảng giá lũy tiến kèm các mức phụ thu (US-070, US-071).
    /// </summary>
    /// <param name="command">{CreateRateCardCommand} - FE hoặc Web Portal truyền qua Request Body - Thông tin bảng giá, các mức phụ thu và danh sách các block giá.</param>
    /// <param name="cancellationToken">{CancellationToken} - Hệ thống tự động truyền - Token hủy tác vụ bất đồng bộ khi client ngắt kết nối.</param>
    /// <returns>
    /// Đối tượng RateCardDetailDto chứa toàn bộ thông tin bảng giá vừa tạo.
    /// Mã HTTP trả về:
    /// - 201 Created: Tạo bảng giá mới thành công.
    /// - 400 BadRequest: Dữ liệu gửi lên không hợp lệ (hệ số nhỏ hơn 1.0, thiếu block giá, giá âm).
    /// - 403 Forbidden: Không phải chủ bãi, hoặc bãi không thuộc chủ bãi đang đăng nhập.
    /// - 503 ServiceUnavailable: Không hỏi được ParkingService để kiểm chủ bãi.
    /// </returns>
    [HttpPost]
    [Authorize(Policy = "RequireOwner")]
    [ProducesResponseType<RateCardDetailDto>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<RateCardDetailDto>> Create(
        [FromBody] CreateRateCardCommand command,
        CancellationToken cancellationToken)
    {
        if (currentUser.OwnerProfileId is not { } ownerProfileId) return Forbid();
        if (!await ownerLots.OwnsLotAsync(ownerProfileId, command.ParkingLotId, cancellationToken))
            throw new ForbiddenException("Bãi đỗ không thuộc chủ bãi đang đăng nhập.");

        var result = await createUseCase.ExecuteAsync(
            command with { OwnerProfileId = ownerProfileId, ChangedByUserId = currentUser.UserId ?? 0 }, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);
    }

    /// <summary>
    /// GET /api/v1/rate-cards – Tra cứu danh sách toàn bộ bảng giá của một bãi xe (US-070).
    /// </summary>
    /// <param name="parkingLotId">{int} - FE truyền qua Query - Mã định danh của bãi đỗ xe.</param>
    /// <param name="cancellationToken">{CancellationToken} - Hệ thống tự động truyền - Token hủy tác vụ bất đồng bộ khi client ngắt kết nối.</param>
    /// <returns>
    /// Danh sách các đối tượng RateCardDetailDto thuộc bãi xe đó.
    /// Mã HTTP trả về:
    /// - 200 OK: Lấy danh sách thành công.
    /// - 400 BadRequest: ParkingLotId không hợp lệ (nhỏ hơn hoặc bằng 0).
    /// </returns>
    [HttpGet]
    [ProducesResponseType<IReadOnlyList<RateCardDetailDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<IReadOnlyList<RateCardDetailDto>>> GetByParkingLot(
        [FromQuery] int parkingLotId,
        CancellationToken cancellationToken)
    {
        var result = await getUseCase.ExecuteAsync(parkingLotId, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// GET /api/v1/rate-cards/{id} – Xem thông tin chi tiết một bảng giá cụ thể theo ID (US-070, US-071).
    /// </summary>
    /// <param name="id">{int} - FE truyền qua Route - Mã định danh duy nhất của bảng giá.</param>
    /// <param name="cancellationToken">{CancellationToken} - Hệ thống tự động truyền - Token hủy tác vụ bất đồng bộ khi client ngắt kết nối.</param>
    /// <returns>
    /// Đối tượng RateCardDetailDto chứa cấu hình phụ thu và danh sách các block giá.
    /// Mã HTTP trả về:
    /// - 200 OK: Tìm thấy bảng giá.
    /// - 404 NotFound: Không tìm thấy bảng giá với ID tương ứng.
    /// </returns>
    [HttpGet("{id:int}")]
    [ProducesResponseType<RateCardDetailDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RateCardDetailDto>> GetById(
        [FromRoute] int id,
        CancellationToken cancellationToken)
    {
        var result = await getUseCase.GetByIdAsync(id, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// PUT /api/v1/rate-cards/{id} – Đổi tên bảng giá; đổi giá hoặc trạng thái phải tạo phiên bản mới (US-072).
    /// </summary>
    /// <param name="id">{int} - FE truyền qua Route - Mã định danh duy nhất của bảng giá cần cập nhật.</param>
    /// <param name="command">{UpdateRateCardCommand} - FE truyền qua Request Body - Tên mới; các trường còn lại phải giữ giá trị hiện tại.</param>
    /// <param name="cancellationToken">{CancellationToken} - Hệ thống tự động truyền - Token hủy tác vụ bất đồng bộ khi client ngắt kết nối.</param>
    /// <returns>
    /// Đối tượng RateCardDetailDto sau khi đã cập nhật thành công.
    /// Mã HTTP trả về:
    /// - 200 OK: Cập nhật thành công.
    /// - 400 BadRequest: Tên trống, hoặc có đổi giá / phụ thu / trạng thái.
    /// - 403 Forbidden: Không phải chủ bãi.
    /// - 404 NotFound: Không tìm thấy bảng giá của chủ bãi đang đăng nhập.
    /// </returns>
    [HttpPut("{id:int}")]
    [Authorize(Policy = "RequireOwner")]
    [ProducesResponseType<RateCardDetailDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RateCardDetailDto>> Update(
        [FromRoute] int id,
        [FromBody] UpdateRateCardCommand command,
        CancellationToken cancellationToken)
    {
        // Đảm bảo Id từ route khớp với command
        if (id != command.Id)
        {
            command = command with { Id = id };
        }

        if (currentUser.OwnerProfileId is not { } ownerProfileId) return Forbid();
        var result = await updateUseCase.ExecuteAsync(
            command with { OwnerProfileId = ownerProfileId, ChangedByUserId = currentUser.UserId ?? 0 }, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// GET /api/v1/rate-cards/audit-logs – Tra cứu lịch sử kiểm toán thay đổi bảng giá của một bãi xe (US-072).
    /// </summary>
    /// <param name="parkingLotId">{int} - FE truyền qua Query - Mã định danh của bãi đỗ xe.</param>
    /// <param name="cancellationToken">{CancellationToken} - Hệ thống tự động truyền - Token hủy tác vụ bất đồng bộ.</param>
    /// <returns>
    /// Danh sách các bản ghi RateCardAuditLog ghi vết lịch sử thay đổi biểu giá.
    /// Mã HTTP trả về:
    /// - 200 OK: Lấy danh sách thành công.
    /// - 400 BadRequest: ParkingLotId không hợp lệ (nhỏ hơn hoặc bằng 0).
    /// </returns>
    [HttpGet("audit-logs")]
    [ProducesResponseType<IReadOnlyList<RateCardAuditLog>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<IReadOnlyList<RateCardAuditLog>>> GetAuditLogs(
        [FromQuery] int parkingLotId,
        CancellationToken cancellationToken)
    {
        if (parkingLotId <= 0)
        {
            return BadRequest(new { message = "ParkingLotId phải là số nguyên dương." });
        }

        var logs = await auditRepo.GetByParkingLotIdAsync(parkingLotId, cancellationToken);
        if (User.IsInRole("Admin")) return Ok(logs);

        // Chủ bãi chỉ xem lịch sử các bảng giá của chính mình.
        var ownCardIds = (await getUseCase.ExecuteAsync(parkingLotId, cancellationToken))
            .Where(c => c.OwnerProfileId == currentUser.OwnerProfileId)
            .Select(c => c.Id)
            .ToHashSet();
        return Ok(logs.Where(l => ownCardIds.Contains(l.RateCardId)).ToList());
    }
}

