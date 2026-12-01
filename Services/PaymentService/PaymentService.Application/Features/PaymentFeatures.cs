using ParkingManagement.SharedKernel.Enums;
using ParkingManagement.SharedKernel.Exceptions;
using PaymentService.Domain.Entities;
using PaymentService.Domain.Services;

namespace PaymentService.Application.Features;

// ===== DTO =====
public sealed record PriceQuoteDto(int ParkingLotId, int RateCardId, string VehicleType, DateTime StartAtUtc, DateTime EndAtUtc,
    int DurationMinutes, decimal BaseAmount, decimal Multiplier, decimal FinalAmount, bool IsWithinGracePeriod, IReadOnlyList<PriceLine> Lines);

public sealed record PaymentDto(int Id, string Code, int? BookingId, string? BookingCode, string Method, string Status,
    decimal Amount, decimal RefundedAmount, string? ProviderTransactionId, DateTime? PaidAtUtc, string? InvoiceNumber);

// ===== PORT =====
public interface IRateCardRepository
{
    /// <summary>Rate card đang hiệu lực của bãi tại thời điểm <paramref name="atUtc"/> (kèm các RateRule).</summary>
    Task<RateCard?> GetActiveAsync(int parkingLotId, DateTime atUtc, CancellationToken cancellationToken);

    /// <summary>Rate card đang hiệu lực của nhiều bãi (mỗi bãi tối đa 1, kèm RateRule); bãi chưa có giá thì không trả.</summary>
    Task<IReadOnlyList<RateCard>> GetActiveByLotsAsync(IReadOnlyCollection<int> parkingLotIds, DateTime atUtc, CancellationToken cancellationToken);
}

/// <summary>Cổng truy xuất dữ liệu ngày lễ quốc gia và địa phương phục vụ tính hệ số phụ thu (US-071).</summary>
public interface IHolidayRepository
{
    /// <summary>Lấy danh sách các ngày nghỉ lễ nằm trong khoảng thời gian đỗ xe theo lịch Việt Nam.</summary>
    Task<IReadOnlyCollection<DateOnly>> GetHolidaysInRangeAsync(DateOnly fromDate, DateOnly toDate, CancellationToken cancellationToken);
}

public interface IPaymentQueries
{
    Task<IReadOnlyList<PaymentDto>> ListByBookingAsync(int bookingId, CancellationToken cancellationToken);
}

// ===== USE CASE =====
public sealed record QuotePriceQuery(int ParkingLotId, VehicleType VehicleType, DateTime StartAtUtc, DateTime EndAtUtc);

public interface IQuotePriceUseCase
{
    Task<PriceQuoteDto> ExecuteAsync(QuotePriceQuery query, CancellationToken cancellationToken = default);
}

/// <summary>UC-11: Báo giá trước khi đặt chỗ (US-070, US-071). BookingService gọi API này rồi lưu kết quả vào PriceSnapshot (Price Lock).</summary>
public sealed class QuotePriceUseCase(
    IRateCardRepository rateCards,
    IHolidayRepository holidayRepo) : IQuotePriceUseCase
{
    public async Task<PriceQuoteDto> ExecuteAsync(QuotePriceQuery query, CancellationToken cancellationToken = default)
    {
        if (query.ParkingLotId <= 0) throw new ValidationException("parkingLotId phải là số nguyên dương.");
        if (query.EndAtUtc <= query.StartAtUtc) throw new ValidationException("Giờ kết thúc phải sau giờ bắt đầu.");
        if ((query.EndAtUtc - query.StartAtUtc).TotalDays > 30) throw new ValidationException("Thời gian đỗ tối đa 30 ngày.");

        var card = await rateCards.GetActiveAsync(query.ParkingLotId, query.StartAtUtc, cancellationToken)
            ?? throw new NotFoundException("Bảng giá của bãi", query.ParkingLotId);

        // Quy đổi sang ngày địa phương Việt Nam để so khớp chuẩn với bảng lịch nghỉ lễ
        var startVnDate = DateOnly.FromDateTime(query.StartAtUtc.AddHours(7));
        var endVnDate = DateOnly.FromDateTime(query.EndAtUtc.AddHours(7));
        var holidays = await holidayRepo.GetHolidaysInRangeAsync(startVnDate, endVnDate, cancellationToken);

        var q = PriceCalculator.Calculate(card, query.VehicleType, query.StartAtUtc, query.EndAtUtc, holidays);
        return new PriceQuoteDto(query.ParkingLotId, card.Id, query.VehicleType.ToString(), query.StartAtUtc, query.EndAtUtc,
            q.DurationMinutes, q.BaseAmount, q.Multiplier, q.FinalAmount, q.IsWithinGracePeriod, q.Lines);
    }
}

/// <summary>Giá "từ X đ/giờ" của một bãi: bậc đầu rẻ nhất của bảng đang hiệu lực.</summary>
public sealed record LotFromPriceDto(int ParkingLotId, int RateCardId, decimal PricePerHour);

public interface IGetFromPricesUseCase
{
    Task<IReadOnlyList<LotFromPriceDto>> ExecuteAsync(IReadOnlyCollection<int> parkingLotIds, CancellationToken cancellationToken = default);
}

public sealed class GetFromPricesUseCase(IRateCardRepository rateCards, TimeProvider timeProvider) : IGetFromPricesUseCase
{
    public const int MaxLots = 100;

    public async Task<IReadOnlyList<LotFromPriceDto>> ExecuteAsync(IReadOnlyCollection<int> parkingLotIds,
        CancellationToken cancellationToken = default)
    {
        var ids = parkingLotIds.Distinct().ToList();
        if (ids.Count == 0 || ids.Count > MaxLots || ids.Any(id => id <= 0))
            throw new ValidationException($"parkingLotIds phải gồm 1–{MaxLots} số nguyên dương.");

        var cards = await rateCards.GetActiveByLotsAsync(ids, timeProvider.GetUtcNow().UtcDateTime, cancellationToken);
        var result = new List<LotFromPriceDto>();
        foreach (var card in cards)
        {
            var firstTiers = card.Rules.Where(r => r.FromMinute == 0 && r.BlockMinutes > 0).ToList();
            // "Từ X" cho tài xế ô tô: bỏ giá xe máy, trừ khi bãi chỉ có giá xe máy.
            var cars = firstTiers.Where(r => r.VehicleType != VehicleType.Motorbike).ToList();
            var candidates = cars.Count > 0 ? cars : firstTiers;
            if (candidates.Count == 0) continue;
            var hourly = candidates.Min(r => Math.Round(r.PricePerBlock * 60m / r.BlockMinutes, 0));
            result.Add(new LotFromPriceDto(card.ParkingLotId, card.Id, hourly));
        }

        return result;
    }
}

public interface IGetPaymentsByBookingUseCase
{
    Task<IReadOnlyList<PaymentDto>> ExecuteAsync(int bookingId, CancellationToken cancellationToken = default);
}

public sealed class GetPaymentsByBookingUseCase(IPaymentQueries queries) : IGetPaymentsByBookingUseCase
{
    public Task<IReadOnlyList<PaymentDto>> ExecuteAsync(int bookingId, CancellationToken cancellationToken = default)
    {
        if (bookingId <= 0) throw new ValidationException("bookingId phải là số nguyên dương.");
        return queries.ListByBookingAsync(bookingId, cancellationToken);
    }
}

// ===== UC-22 / US-045 → US-047: Chốt phí lượt gửi xe tại cổng ra =====

public sealed record SessionFeeQuery(int ParkingLotId, string VehicleType, DateTime EntryAtUtc, DateTime ExitAtUtc,
    DateTime? BookedEndAtUtc = null, int? BillingGracePeriodMinutes = null, decimal? OverstayMultiplier = null);

public sealed record SessionFeeDto(int ParkingLotId, int RateCardId, string VehicleType, int DurationMinutes,
    bool IsWithinBillingGrace, decimal BaseAmount, decimal Multiplier, int OverstayMinutes, decimal OverstayAmount,
    decimal FinalAmount, IReadOnlyList<PriceLine> Lines);

public interface IComputeSessionFeeUseCase
{
    Task<SessionFeeDto> ExecuteAsync(SessionFeeQuery query, CancellationToken cancellationToken = default);
}

/// <summary>
/// UC-22 bước 2: tính tổng tiền khi xe ra cổng. Ưu tiên Price Lock của booking
/// (BillingGracePeriodMinutes + OverstayMultiplier trong PriceSnapshot); biểu giá bậc lũy tiến
/// lấy từ Rate Card hiệu lực của bãi tại thời điểm vào (snapshot JSON hiện chưa đủ cấu trúc để tái tạo RateCard).
/// </summary>
public sealed class ComputeSessionFeeUseCase(
    IRateCardRepository rateCards,
    IHolidayRepository holidayRepo) : IComputeSessionFeeUseCase
{
    public async Task<SessionFeeDto> ExecuteAsync(SessionFeeQuery query, CancellationToken cancellationToken = default)
    {
        if (query.ParkingLotId <= 0) throw new ValidationException("parkingLotId phải là số nguyên dương.");
        if (query.ExitAtUtc <= query.EntryAtUtc) throw new ValidationException("Giờ ra phải sau giờ vào.");
        if (!Enum.TryParse<VehicleType>(query.VehicleType, ignoreCase: true, out var vehicleType))
            throw new ValidationException($"Loại xe '{query.VehicleType}' không hợp lệ.");

        var card = await rateCards.GetActiveAsync(query.ParkingLotId, query.EntryAtUtc, cancellationToken)
            ?? throw new NotFoundException("Bảng giá của bãi", query.ParkingLotId);

        var startVnDate = DateOnly.FromDateTime(query.EntryAtUtc.AddHours(7));
        var endVnDate = DateOnly.FromDateTime(query.ExitAtUtc.AddHours(7));
        var holidays = await holidayRepo.GetHolidaysInRangeAsync(startVnDate, endVnDate, cancellationToken);

        var q = PriceCalculator.CalculateSession(card, vehicleType, query.EntryAtUtc, query.ExitAtUtc,
            query.BookedEndAtUtc, query.BillingGracePeriodMinutes ?? PriceCalculator.DefaultGracePeriodMinutes,
            query.OverstayMultiplier, holidays);

        return new SessionFeeDto(query.ParkingLotId, card.Id, vehicleType.ToString(), q.DurationMinutes,
            q.IsWithinBillingGrace, q.BaseAmount, q.Multiplier, q.OverstayMinutes, q.OverstayAmount, q.FinalAmount, q.Lines);
    }
}

// ===== UC-22 bước 4 / UC-23 A2: Staff xác nhận thu tiền mặt tại cổng và ghi thanh toán =====

/// <summary>Port ghi giao dịch thanh toán – Infrastructure cài bằng PaymentDbContext.</summary>
public interface IPaymentWriter
{
    /// <summary>Tìm giao dịch theo khóa chống trừ tiền 2 lần (idempotent cho callback/thao tác lặp).</summary>
    Task<Payment?> FindByIdempotencyKeyAsync(string idempotencyKey, CancellationToken cancellationToken);
    /// <summary>Giao dịch thu tại cổng của một ca trực.</summary>
    Task<IReadOnlyList<Payment>> ListByShiftAsync(int shiftId, CancellationToken cancellationToken);
    Task AddAsync(Payment payment, CancellationToken cancellationToken);
    Task SaveAsync(CancellationToken cancellationToken);
}

public sealed record GateSettlementCommand(string SessionCode, int ParkingSessionId, int ParkingLotId, int OwnerProfileId,
    string? BookingCode, decimal Amount, string Method, int? ConfirmedByStaffId, int? ShiftId = null);

/// <summary>Tiền thu tại cổng của một ca: CashTotal chỉ cộng giao dịch tiền mặt thành công.</summary>
public sealed record GateShiftSettlementsDto(int ShiftId, decimal CashTotal, IReadOnlyList<PaymentDto> Payments);

public interface IGateSettlementQueries
{
    Task<PaymentDto?> FindBySessionAsync(string sessionCode, CancellationToken cancellationToken = default);
    Task<GateShiftSettlementsDto> ListByShiftAsync(int shiftId, CancellationToken cancellationToken = default);
}

public sealed class GateSettlementQueries(IPaymentWriter writer) : IGateSettlementQueries
{
    public async Task<PaymentDto?> FindBySessionAsync(string sessionCode, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(sessionCode)) throw new ValidationException("SessionCode không được để trống.");
        var payment = await writer.FindByIdempotencyKeyAsync(RecordGateSettlementUseCase.KeyOf(sessionCode), cancellationToken);
        return payment is null ? null : RecordGateSettlementUseCase.Map(payment);
    }

    public async Task<GateShiftSettlementsDto> ListByShiftAsync(int shiftId, CancellationToken cancellationToken = default)
    {
        if (shiftId <= 0) throw new ValidationException("shiftId phải là số nguyên dương.");
        var payments = await writer.ListByShiftAsync(shiftId, cancellationToken);
        var cash = payments.Where(p => p.Method == PaymentMethod.Cash && p.Status == PaymentStatus.Succeeded).Sum(p => p.Amount);
        return new GateShiftSettlementsDto(shiftId, cash, payments.Select(RecordGateSettlementUseCase.Map).ToList());
    }
}

public interface IRecordGateSettlementUseCase
{
    Task<PaymentDto> ExecuteAsync(GateSettlementCommand command, CancellationToken cancellationToken = default);
}

/// <summary>
/// Staff xác nhận đã thu tiền mặt/quét VietQR tại cổng ra (UC-22 A2, US-048 AC2) → ghi Payment Succeeded.
/// Idempotent theo SessionCode: gọi lặp (mất mạng, bấm 2 lần) không tạo giao dịch trùng.
/// </summary>
public sealed class RecordGateSettlementUseCase(IPaymentWriter writer, TimeProvider timeProvider) : IRecordGateSettlementUseCase
{
    public async Task<PaymentDto> ExecuteAsync(GateSettlementCommand command, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(command.SessionCode)) throw new ValidationException("SessionCode không được để trống.");
        if (command.ParkingLotId <= 0) throw new ValidationException("parkingLotId phải là số nguyên dương.");
        if (command.Amount < 0) throw new ValidationException("Số tiền thu tại cổng không được âm.");
        if (!Enum.TryParse<PaymentMethod>(command.Method, ignoreCase: true, out var method))
            throw new ValidationException($"Phương thức thu tại cổng '{command.Method}' không hợp lệ (Cash hoặc VietQr).");

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var idempotencyKey = KeyOf(command.SessionCode);

        // Idempotent: thao tác lặp trả lại giao dịch đã ghi, không trừ/tạo lần 2.
        var existing = await writer.FindByIdempotencyKeyAsync(idempotencyKey, cancellationToken);
        if (existing is not null)
            return existing.Amount == command.Amount ? Map(existing)
                // Không trả âm thầm giao dịch cũ khi số tiền khác: bên gọi sẽ tưởng đã ghi đủ.
                : throw new ConflictException("Lượt gửi này đã ghi một khoản thu khác số tiền.", "GATE_PAYMENT_EXISTS");

        var payment = new Payment
        {
            Code = $"PM-{now:yyMMddHHmmssfff}{Random.Shared.Next(1000, 9999)}",
            ParkingSessionId = command.ParkingSessionId,
            ParkingLotId = command.ParkingLotId,
            OwnerProfileId = command.OwnerProfileId,
            BookingCode = command.BookingCode,
            Purpose = command.BookingCode is null ? PaymentPurpose.WalkIn : PaymentPurpose.Overstay,
            Method = method,
            Status = PaymentStatus.Succeeded,
            Amount = command.Amount,
            IdempotencyKey = idempotencyKey,
            TransferContent = command.SessionCode,
            PaidAtUtc = now,
            ConfirmedByStaffId = command.ConfirmedByStaffId,
            ShiftId = command.ShiftId,
        };

        await writer.AddAsync(payment, cancellationToken);
        await writer.SaveAsync(cancellationToken);
        return Map(payment);
    }

    internal static string KeyOf(string sessionCode) => $"gate-session:{sessionCode.Trim().ToUpperInvariant()}";

    internal static PaymentDto Map(Payment p) => new(p.Id, p.Code, p.BookingId, p.BookingCode, p.Method.ToString(),
        p.Status.ToString(), p.Amount, p.RefundedAmount, p.ProviderTransactionId, p.PaidAtUtc, null);
}
