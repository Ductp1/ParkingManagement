using System.Text.Json;
using ParkingManagement.SharedKernel.Exceptions;
using PaymentService.Application.Interfaces;
using PaymentService.Domain.Entities;

namespace PaymentService.Application.Features.RateCards;

/// <summary>
/// DTO sửa bảng giá. Chỉ tên được đổi; các trường giá / trạng thái phải giữ đúng giá trị hiện tại (US-072).
/// OwnerProfileId và ChangedByUserId do controller gán từ token, giá trị client gửi bị ghi đè.
/// </summary>
public sealed record UpdateRateCardCommand(
    int Id,
    string Name,
    decimal OvernightSurcharge,
    decimal WeekendMultiplier,
    decimal HolidayMultiplier,
    decimal OversizedMultiplier,
    decimal OverstayMultiplier,
    decimal? MaxDailyAmount,
    bool IsActive,
    int OwnerProfileId = 0,
    int ChangedByUserId = 0);

/// <summary>
/// Cổng ca sử dụng cập nhật bảng giá.
/// </summary>
public interface IUpdateRateCardUseCase
{
    Task<RateCardDetailDto> ExecuteAsync(UpdateRateCardCommand command, CancellationToken cancellationToken = default);
}

/// <summary>
/// Cài đặt ca sử dụng đổi tên bảng giá kèm ghi audit log.
/// Đổi giá hoặc bật/tắt phải tạo phiên bản mới để qua luật báo trước 12 giờ và duyệt tăng > 30% (US-072).
/// Áp cả cho bảng giá chưa tới ngày: bảng cũ đã bị đóng EffectiveToUtc, tắt bảng mới là bãi mất giá.
/// </summary>
public sealed class UpdateRateCardUseCase(IRateCardManagementRepository repo, IRateCardAuditLogRepository auditRepo)
    : IUpdateRateCardUseCase
{
    public async Task<RateCardDetailDto> ExecuteAsync(UpdateRateCardCommand command, CancellationToken cancellationToken = default)
    {
        if (command.Id <= 0)
            throw new ValidationException("Id phải là số nguyên dương.");

        var card = await repo.GetByIdAsync(command.Id, cancellationToken);
        // Bảng giá của chủ bãi khác trả 404 để không lộ Id nào đang tồn tại.
        if (card is null || card.OwnerProfileId != command.OwnerProfileId)
            throw new NotFoundException("Bảng giá", command.Id);

        if (string.IsNullOrWhiteSpace(command.Name))
            throw new ValidationException("Tên bảng giá không được để trống.");

        if (command.OvernightSurcharge != card.OvernightSurcharge
            || command.WeekendMultiplier != card.WeekendMultiplier
            || command.HolidayMultiplier != card.HolidayMultiplier
            || command.OversizedMultiplier != card.OversizedMultiplier
            || command.OverstayMultiplier != card.OverstayMultiplier
            || command.MaxDailyAmount != card.MaxDailyAmount
            || command.IsActive != card.IsActive)
            throw new ValidationException("Chỉ được đổi tên bảng giá. Muốn đổi giá, phụ thu hoặc trạng thái, hãy tạo phiên bản bảng giá mới.");

        var name = command.Name.Trim();
        if (name == card.Name)
            return CreateRateCardUseCase.MapToDto(card);

        var oldJson = JsonSerializer.Serialize(CreateRateCardUseCase.MapToDto(card));
        card.Name = name;
        await repo.UpdateAsync(card, cancellationToken);

        var result = CreateRateCardUseCase.MapToDto(card);
        await auditRepo.AddAsync(new RateCardAuditLog
        {
            RateCardId = card.Id,
            ParkingLotId = card.ParkingLotId,
            ChangedByUserId = command.ChangedByUserId,
            Action = "RenameRateCard",
            OldValueJson = oldJson,
            NewValueJson = JsonSerializer.Serialize(result)
        }, cancellationToken);

        return result;
    }
}
