using System.Text.Json;
using ParkingManagement.SharedKernel.Enums;
using ParkingManagement.SharedKernel.Exceptions;
using PaymentService.Application.Interfaces;
using PaymentService.Domain.Entities;
using PaymentService.Domain.Services;

namespace PaymentService.Application.Features.RateCards;

/// <summary>
/// DTO chứa cấu hình của 1 block giá bậc thang theo loại xe (US-070).
/// </summary>
public sealed record CreateRateRuleRequest(
    VehicleType VehicleType,
    int FromMinute,
    int? ToMinute,
    int BlockMinutes,
    decimal PricePerBlock,
    int SortOrder);

/// <summary>
/// DTO gửi lên để tạo mới bảng giá kèm toàn bộ mức phụ thu và block giá (US-070, US-071, US-072).
/// </summary>
public sealed record CreateRateCardCommand(
    int ParkingLotId,
    int OwnerProfileId,
    string Name,
    DateTime EffectiveFromUtc,
    DateTime? EffectiveToUtc,
    decimal OvernightSurcharge,
    decimal WeekendMultiplier,
    decimal HolidayMultiplier,
    decimal OversizedMultiplier,
    decimal OverstayMultiplier,
    decimal? MaxDailyAmount,
    IReadOnlyList<CreateRateRuleRequest> Rules,
    int ChangedByUserId = 0);

/// <summary>
/// DTO trả về kết quả chi tiết của bảng giá kèm cờ cảnh báo duyệt tăng giá (US-072).
/// </summary>
public sealed record RateCardDetailDto(
    int Id,
    int ParkingLotId,
    int OwnerProfileId,
    string Name,
    DateTime EffectiveFromUtc,
    DateTime? EffectiveToUtc,
    bool IsActive,
    decimal OvernightSurcharge,
    decimal WeekendMultiplier,
    decimal HolidayMultiplier,
    decimal OversizedMultiplier,
    decimal OverstayMultiplier,
    decimal? MaxDailyAmount,
    IReadOnlyList<RateRuleDto> Rules,
    bool RequiresAdminApproval = false,
    decimal MaxPriceIncreasePercentage = 0m,
    string? WarningMessage = null);

/// <summary>
/// DTO mô tả một dòng quy tắc giá block giờ.
/// </summary>
public sealed record RateRuleDto(
    int Id,
    string VehicleType,
    int FromMinute,
    int? ToMinute,
    int BlockMinutes,
    decimal PricePerBlock,
    int SortOrder);

/// <summary>
/// Cổng ca sử dụng tạo mới bảng giá.
/// </summary>
public interface ICreateRateCardUseCase
{
    Task<RateCardDetailDto> ExecuteAsync(CreateRateCardCommand command, CancellationToken cancellationToken = default);
}

/// <summary>
/// Cài đặt ca sử dụng tạo mới bảng giá độc lập có kiểm soát thay đổi giá (US-070, US-071, US-072).
/// </summary>
public sealed class CreateRateCardUseCase : ICreateRateCardUseCase
{
    /// <summary>Đồng hồ máy chủ và trình duyệt lệch nhau vài phút: "hiệu lực ngay" gửi lên có thể sớm hơn now một chút.</summary>
    private const int ClockSkewMinutes = 10;

    private readonly IRateCardManagementRepository repo;
    private readonly IRateCardAuditLogRepository? auditRepo;
    private readonly TimeProvider timeProvider;

    public CreateRateCardUseCase(
        IRateCardManagementRepository repo,
        IRateCardAuditLogRepository? auditRepo = null,
        TimeProvider? timeProvider = null)
    {
        this.repo = repo;
        this.auditRepo = auditRepo;
        this.timeProvider = timeProvider ?? TimeProvider.System;
    }

    public async Task<RateCardDetailDto> ExecuteAsync(CreateRateCardCommand command, CancellationToken cancellationToken = default)
    {
        // 1. Kiểm tra tính hợp lệ cơ bản của bãi xe và chủ bãi
        if (command.ParkingLotId <= 0)
            throw new ValidationException("ParkingLotId phải là số nguyên dương.");

        if (command.OwnerProfileId <= 0)
            throw new ValidationException("OwnerProfileId phải là số nguyên dương.");

        if (string.IsNullOrWhiteSpace(command.Name))
            throw new ValidationException("Tên bảng giá không được để trống.");

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var effectiveFromUtc = command.EffectiveFromUtc;

        // Bãi chưa từng có giá nào có hiệu lực → chưa có khách nào thấy giá để báo trước: bảng giá đầu tiên được hiệu lực ngay
        // (bãi mới làm KYB cần giá hiệu lực lúc Admin duyệt – US-055 AC2).
        var lotCards = await repo.GetByParkingLotIdAsync(command.ParkingLotId, cancellationToken);
        // Xét cả bảng giá đã tắt: nếu không, tắt giá đang chạy rồi lập giá mới là né được luật báo trước 12 giờ.
        var neverPriced = lotCards.All(c => c.EffectiveFromUtc > now);
        if (neverPriced && effectiveFromUtc <= now.AddHours(12))
        {
            if (effectiveFromUtc < now.AddMinutes(-ClockSkewMinutes))
                throw new ValidationException("Ngày bắt đầu hiệu lực (EffectiveFromUtc) không thể ở trong quá khứ.");
            effectiveFromUtc = effectiveFromUtc < now ? now : effectiveFromUtc;
        }
        else
        {
            // US-072 AC1: đổi giá khi bãi đã có giá → hiệu lực sau thời điểm hiện tại ít nhất 12 giờ để báo khách
            if (effectiveFromUtc < now)
                throw new ValidationException("Ngày bắt đầu hiệu lực (EffectiveFromUtc) không thể ở trong quá khứ.");

            var minEffectiveTime = now.AddHours(12);
            if (effectiveFromUtc < minEffectiveTime)
                throw new ValidationException($"Ngày bắt đầu hiệu lực phải sau thời điểm hiện tại ít nhất 12 giờ (tối thiểu từ {minEffectiveTime:dd/MM/yyyy HH:mm} UTC) để thông báo cho khách hàng.");
        }

        // Chủ bãi tự đặt ngày kết thúc thì bãi mất giá và bảng sau không còn mốc so tăng giá (US-072 AC2).
        if (command.EffectiveToUtc.HasValue)
            throw new ValidationException("Không được tự đặt ngày kết thúc hiệu lực (EffectiveToUtc). Bảng giá chỉ kết thúc khi có bảng giá mới thay thế.");

        // 2. Kiểm tra các hệ số phụ thu (US-071)
        if (command.OvernightSurcharge < 0)
            throw new ValidationException("Phụ thu qua đêm không được là số âm.");

        if (command.WeekendMultiplier < 1.0m || command.WeekendMultiplier > 3.0m)
            throw new ValidationException("Hệ số cuối tuần phải nằm trong khoảng từ 1.0 đến 3.0.");

        if (command.HolidayMultiplier < 1.0m || command.HolidayMultiplier > 3.0m)
            throw new ValidationException("Hệ số ngày lễ phải nằm trong khoảng từ 1.0 đến 3.0.");

        if (command.OverstayMultiplier < 1.0m || command.OverstayMultiplier > 3.0m)
            throw new ValidationException("Hệ số phạt quá giờ phải nằm trong khoảng từ 1.0 đến 3.0.");

        if (command.OversizedMultiplier < 1.0m || command.OversizedMultiplier > 3.0m)
            throw new ValidationException("Hệ số xe quá khổ phải nằm trong khoảng từ 1.0 đến 3.0.");

        if (command.MaxDailyAmount <= 0)
            throw new ValidationException("Trần giá ngày (MaxDailyAmount) phải lớn hơn 0, hoặc để trống nếu không giới hạn.");

        // 3. Kiểm tra danh sách quy tắc block giờ (US-070)
        if (command.Rules == null || command.Rules.Count == 0)
            throw new ValidationException("Bảng giá phải có ít nhất 1 quy tắc giá theo block giờ.");

        foreach (var rule in command.Rules)
        {
            if (rule.BlockMinutes <= 0)
                throw new ValidationException("Số phút của một block (BlockMinutes) phải lớn hơn 0.");

            if (rule.PricePerBlock < 0)
                throw new ValidationException("Đơn giá mỗi block (PricePerBlock) không được là số âm.");

            if (rule.FromMinute < 0)
                throw new ValidationException("Số phút bắt đầu (FromMinute) không được là số âm.");

            if (rule.ToMinute.HasValue && rule.ToMinute.Value <= rule.FromMinute)
                throw new ValidationException($"Khoảng thời gian không hợp lệ: ToMinute ({rule.ToMinute.Value}) phải lớn hơn FromMinute ({rule.FromMinute}).");
        }

        if (RateRuleCoverage.FindGap(command.Rules.Select(r => new RateRule
            {
                VehicleType = r.VehicleType, FromMinute = r.FromMinute, ToMinute = r.ToMinute
            })) is { } gap)
            throw new ValidationException(gap, "RATE_RULE_GAP");

        // 4. Khởi tạo thực thể RateCard mới
        var newCard = new RateCard
        {
            ParkingLotId = command.ParkingLotId,
            OwnerProfileId = command.OwnerProfileId,
            Name = command.Name.Trim(),
            EffectiveFromUtc = effectiveFromUtc,
            OvernightSurcharge = command.OvernightSurcharge,
            WeekendMultiplier = command.WeekendMultiplier,
            HolidayMultiplier = command.HolidayMultiplier,
            OversizedMultiplier = command.OversizedMultiplier,
            OverstayMultiplier = command.OverstayMultiplier,
            MaxDailyAmount = command.MaxDailyAmount
        };

        foreach (var r in command.Rules)
        {
            newCard.Rules.Add(new RateRule
            {
                VehicleType = r.VehicleType,
                FromMinute = r.FromMinute,
                ToMinute = r.ToMinute,
                BlockMinutes = r.BlockMinutes,
                PricePerBlock = r.PricePerBlock,
                SortOrder = r.SortOrder
            });
        }

        // 5. US-072 AC2: so với giá đã từng chạy; tăng > 30% thì chờ Admin phê duyệt, chưa kích hoạt
        var history = lotCards.Where(c => c.IsActive && c.EffectiveFromUtc <= now)
            .OrderByDescending(c => c.EffectiveFromUtc)
            .ToList();
        var currentActive = history.FirstOrDefault(c => c.EffectiveToUtc == null || c.EffectiveToUtc > now);
        var maxIncreasePercentage = RateCardPriceIncrease.Calculate(history, newCard);
        // Bảng đang chạy còn bậc hở tính 0đ cho đoạn đó nên bảng lấp hở luôn "tăng > 30%"; cho thay thế ngay (vẫn ghi mức tăng).
        var replacesGappyCard = currentActive is not null && RateRuleCoverage.FindGap(currentActive.Rules) is not null;
        var requiresApproval = maxIncreasePercentage > 30m && !replacesGappyCard;
        newCard.IsActive = !requiresApproval;

        var oldValueJson = currentActive != null ? JsonSerializer.Serialize(MapToDto(currentActive)) : null;
        var pendingCards = lotCards.Where(c => c.IsActive && c.EffectiveFromUtc > now).ToList();

        // Lưu bảng mới trước: nếu bước sau lỗi thì bãi vẫn không bị mất giá
        await repo.AddAsync(newCard, cancellationToken);

        // 6. Bảng mới được kích hoạt thì thay mọi bảng đang chờ ngày (mỗi bãi tối đa một bảng chờ, không bảng cũ nào đè lại
        // bảng mới) và dời mốc kết thúc của bảng đang chạy về mốc bắt đầu giá mới, kể cả muộn hơn mốc cũ.
        if (newCard.IsActive)
        {
            foreach (var pending in pendingCards)
            {
                pending.IsActive = false;
                await repo.UpdateAsync(pending, cancellationToken);
            }

            if (currentActive != null)
            {
                currentActive.EffectiveToUtc = effectiveFromUtc;
                await repo.UpdateAsync(currentActive, cancellationToken);
            }
        }

        // 7. US-072 AC3: Ghi vết Audit Log (ai, lúc nào, giá cũ/mới, phần trăm tăng)
        var auditLog = new RateCardAuditLog
        {
            RateCardId = newCard.Id,
            ParkingLotId = command.ParkingLotId,
            ChangedByUserId = command.ChangedByUserId,
            Action = requiresApproval ? "PriceIncreaseWarning" : "CreateRateCard",
            OldValueJson = oldValueJson,
            NewValueJson = JsonSerializer.Serialize(MapToDto(newCard)),
            MaxPriceIncreasePercentage = maxIncreasePercentage,
            RequiresAdminApproval = requiresApproval
        };
        if (auditRepo != null)
        {
            await auditRepo.AddAsync(auditLog, cancellationToken);
        }

        string? warningMsg = requiresApproval
            ? $"Mức giá mới tăng {maxIncreasePercentage:N1}% (> 30% so với giá hiện tại). Bảng giá đã được gửi yêu cầu phê duyệt tới Admin/Partner Ops trước khi có hiệu lực."
            : null;

        return MapToDto(newCard, requiresApproval, maxIncreasePercentage, warningMsg);
    }

    /// <summary>
    /// Phương thức tiện ích ánh xạ từ Entity sang DTO kèm thông tin cảnh báo kiểm soát giá.
    /// </summary>
    public static RateCardDetailDto MapToDto(
        RateCard card, 
        bool requiresApproval = false, 
        decimal increasePercentage = 0m, 
        string? warningMessage = null)
    {
        return new RateCardDetailDto(
            card.Id,
            card.ParkingLotId,
            card.OwnerProfileId,
            card.Name,
            card.EffectiveFromUtc,
            card.EffectiveToUtc,
            card.IsActive,
            card.OvernightSurcharge,
            card.WeekendMultiplier,
            card.HolidayMultiplier,
            card.OversizedMultiplier,
            card.OverstayMultiplier,
            card.MaxDailyAmount,
            card.Rules.Select(r => new RateRuleDto(
                r.Id,
                r.VehicleType.ToString(),
                r.FromMinute,
                r.ToMinute,
                r.BlockMinutes,
                r.PricePerBlock,
                r.SortOrder
            )).ToList(),
            requiresApproval,
            increasePercentage,
            warningMessage
        );
    }
}
