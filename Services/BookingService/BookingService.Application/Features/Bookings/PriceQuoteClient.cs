using ParkingManagement.SharedKernel.Enums;

namespace BookingService.Application.Features.Bookings;

/// <summary>Giá do PaymentService báo: <paramref name="QuotedAmount"/> trước khuyến mãi, <paramref name="LinesJson"/> các dòng chi tiết.</summary>
public sealed record BookingPrice(int RateCardId, decimal BaseAmount, decimal QuotedAmount, decimal DiscountAmount, string LinesJson)
{
    public decimal FinalAmount => Math.Max(0, QuotedAmount - DiscountAmount);
}

/// <summary>
/// PaymentService là nguồn giá duy nhất: giá client gửi lên không bao giờ được dùng.
/// Không báo giá được (bãi chưa có bảng giá, PaymentService lỗi) thì ném exception – không tạo / gia hạn booking.
/// </summary>
public interface IPriceQuoteClient
{
    Task<BookingPrice> QuoteAsync(int parkingLotId, VehicleType vehicleType, DateTime startAtUtc, DateTime endAtUtc,
        string? promotionCode, CancellationToken cancellationToken = default);
}
