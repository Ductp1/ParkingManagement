using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ParkingManagement.ServiceDefaults;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Exceptions;
using PaymentService.Application.Features.RateCards;
using PaymentService.Application.Interfaces;
using PaymentService.Domain.Entities;

namespace PaymentService.API.Controllers;

/// <summary>
/// Controller quản lý cấu hình biểu giá đỗ xe, phụ thu lễ, cuối tuần, qua đêm và kiểm soát thay đổi giá (US-070, US-071, US-072).
/// BẢO MẬT (fix TV5/TV6 – SEC): đọc bảng giá công khai (tài xế cần xem giá); GHI (tạo/sửa bảng giá)
/// và audit-log yêu cầu đăng nhập + vai trò LotOwner/Staff/Admin; OwnerProfileId khi tạo bảng giá
/// lấy CHỈ từ claim JWT (Admin thao tác hộ) — hết nhận ownerProfileId do client gửi nên không ai
/// tự xưng chủ bãi để phát hành bảng giá cho bãi người khác; LotOwner chỉ sửa bảng giá của bãi mình.
/// </summary>
[ApiController]
[Route("api/v1/rate-cards")]
public sealed class RateCardsController(
    ICreateRateCardUseCase createUseCase,
    IGetRateCardsByLotUseCase getUseCase,
    IUpdateRateCardUseCase updateUseCase,
    IRateCardAuditLogRepository auditRepo,
    ICurrentUser currentUser) : ControllerBase
{
    private bool IsStaffOrAdmin => currentUser.Roles.Contains("Staff") || currentUser.Roles.Contains("Admin");
    private bool IsLotOwner => currentUser.Roles.Contains("LotOwner");

    /// <summary>Ghi bảng giá: chỉ LotOwner/Staff/Admin — Driver/vô danh → 403 (fix TV5/TV6).</summary>
    private void EnsureCanManageRateCards()
    {
        if (!IsStaffOrAdmin && !IsLotOwner)
            throw new ForbiddenException("Chỉ chủ bãi, nhân viên hoặc quản trị viên được quản lý bảng giá.");
    }

    /// <summary>
    /// POST /api/v1/rate-cards – Thiết lập và tạo mới bảng giá lũy tiến kèm các mức phụ thu (US-070, US-071).
    /// Fix TV5/TV6: OwnerProfileId luôn lấy từ claim JWT của chủ bãi (Admin được chỉ định hộ);
    /// client không thể tự khai owner để phát hành bảng giá cho bãi người khác.
    /// </summary>
    /// <param name="command">{CreateRateCardCommand} - FE hoặc Web Portal truyền qua Request Body - Thông tin bảng giá, các mức phụ thu và danh sách các block giá.</param>
    /// <param name="cancellationToken">{CancellationToken} - Hệ thống tự động truyền - Token hủy tác vụ bất đồng bộ khi client ngắt kết nối.</param>
    /// <returns>
    /// Đối tượng RateCardDetailDto chứa toàn bộ thông tin bảng giá vừa tạo.
    /// Mã HTTP trả về:
    /// - 201 Created: Tạo bảng giá mới thành công.
    /// - 400 BadRequest: Dữ liệu gửi lên không hợp lệ (hệ số nhỏ hơn 1.0, thiếu block giá, giá âm).
    /// - 403 Forbidden: Không có vai trò quản lý bảng giá (Driver) hoặc không phải chủ bãi.
    /// </returns>
    [HttpPost]
    [Authorize]
    [ProducesResponseType<RateCardDetailDto>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<RateCardDetailDto>> Create(
        [FromBody] CreateRateCardCommand command,
        CancellationToken cancellationToken)
    {
        EnsureCanManageRateCards();
        var effective = IsStaffOrAdmin && !IsLotOwner
            ? command // Staff/Admin thao tác hộ: giữ OwnerProfileId do admin chỉ định
            : command with { OwnerProfileId = currentUser.OwnerProfileId
                ?? throw new ForbiddenException("Chủ bãi (token có OwnerProfileId) mới được tạo bảng giá.") };
        var result = await createUseCase.ExecuteAsync(effective, cancellationToken);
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
    /// PUT /api/v1/rate-cards/{id} – Cập nhật cấu hình phụ thu hoặc bật/tắt hiệu lực của bảng giá (US-071, US-072).
    /// Fix TV5/TV6: yêu cầu đăng nhập + vai trò quản lý bảng giá; LotOwner chỉ sửa bảng giá của bãi mình.
    /// </summary>
    /// <param name="id">{int} - FE truyền qua Route - Mã định danh duy nhất của bảng giá cần cập nhật.</param>
    /// <param name="command">{UpdateRateCardCommand} - FE truyền qua Request Body - Dữ liệu cập nhật mức phụ thu, tên và trạng thái hoạt động.</param>
    /// <param name="cancellationToken">{CancellationToken} - Hệ thống tự động truyền - Token hủy tác vụ bất đồng bộ khi client ngắt kết nối.</param>
    /// <returns>
    /// Đối tượng RateCardDetailDto sau khi đã cập nhật thành công.
    /// Mã HTTP trả về:
    /// - 200 OK: Cập nhật thành công.
    /// - 400 BadRequest: Dữ liệu cập nhật không hợp lệ (hệ số nhỏ hơn 1.0, ID trên Route không khớp với Body).
    /// - 403 Forbidden: Không có vai trò quản lý bảng giá hoặc không phải chủ sở hữu bãi của bảng giá.
    /// - 404 NotFound: Không tìm thấy bảng giá tương ứng.
    /// </returns>
    [HttpPut("{id:int}")]
    [Authorize]
    [ProducesResponseType<RateCardDetailDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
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

        EnsureCanManageRateCards();
        // LotOwner: ép chủ sở hữu = claim JWT (use case so với card.OwnerProfileId → 403 nếu lệch).
        var actorOwnerProfileId = IsLotOwner ? currentUser.OwnerProfileId : null;
        var result = await updateUseCase.ExecuteAsync(command, cancellationToken, actorOwnerProfileId);
        return Ok(result);
    }

    /// <summary>
    /// GET /api/v1/rate-cards/audit-logs – Tra cứu lịch sử kiểm toán thay đổi bảng giá của một bãi xe (US-072).
    /// Fix TV5/TV6: lịch sử audit là dữ liệu quản trị — yêu cầu đăng nhập (LotOwner/Staff/Admin).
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
    [Authorize]
    [ProducesResponseType<IReadOnlyList<RateCardAuditLog>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<IReadOnlyList<RateCardAuditLog>>> GetAuditLogs(
        [FromQuery] int parkingLotId,
        CancellationToken cancellationToken)
    {
        if (parkingLotId <= 0)
        {
            return BadRequest(new { message = "ParkingLotId phải là số nguyên dương." });
        }

        EnsureCanManageRateCards();
        var logs = await auditRepo.GetByParkingLotIdAsync(parkingLotId, cancellationToken);
        return Ok(logs);
    }
}

