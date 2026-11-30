using ParkingManagement.SharedKernel.Enums;
using PaymentService.Domain.Entities;
using PaymentService.Domain.Services;

namespace PaymentService.Application.Features.RateCards;

/// <summary>
/// US-072 AC2: mức tăng lớn nhất của TIỀN KHÁCH TRẢ giữa bảng giá cũ và bảng giá mới.
/// So bằng chính PriceCalculator nên mọi thành phần (block, phụ thu, hệ số, trần ngày, quá giờ) đều được xét
/// theo đúng cách tính tiền thật, không phụ thuộc cấu trúc block.
/// </summary>
public static class RateCardPriceIncrease
{
    /// <summary>Trần của cột numeric(6,2); cũng là mức báo khi đang miễn phí chuyển sang thu phí.</summary>
    public const decimal MaxPercentage = 9999.99m;

    private const int DenseMinutes = 2 * 1440;
    private const int MaxMinutes = 30 * 1440; // thời lượng báo giá tối đa (QuotePriceUseCase)

    /// <summary>Giờ vào mẫu (UTC): thứ Tư / thứ Bảy, 09:00 / 23:00 giờ VN, có / không trùng ngày lễ.</summary>
    private static readonly (DateTime StartUtc, DateOnly[] Holidays)[] Starts =
        (from day in new[] { 4, 7 }
         from hourVn in new[] { 9, 23 }
         from isHoliday in new[] { false, true }
         select (new DateTime(2026, 1, day, hourVn, 0, 0, DateTimeKind.Utc).AddHours(-7),
             isHoliday ? new[] { new DateOnly(2026, 1, day) } : Array.Empty<DateOnly>())).ToArray();

    /// <param name="history">Các bảng giá đã từng chạy của bãi, mới nhất đứng trước.</param>
    /// <param name="candidate">Bảng giá đang xin áp dụng.</param>
    /// <returns>Phần trăm tăng lớn nhất, làm tròn 2 chữ số; 0 nếu không tăng hoặc không có mốc so.</returns>
    public static decimal Calculate(IReadOnlyList<RateCard> history, RateCard candidate)
    {
        var max = 0m;
        foreach (var type in Enum.GetValues<VehicleType>())
        {
            if (!CanPrice(candidate, type)) continue;
            // Mốc so theo từng loại xe: bỏ loại xe ở một phiên bản rồi thêm lại giá cao vẫn bị so với giá cũ.
            var baseline = history.FirstOrDefault(c => CanPrice(c, type));
            if (baseline is null) continue;

            // shortcut: sau 48 giờ chỉ lấy mẫu đầu mỗi bậc và mốc 30 ngày; lấy dày hơn nếu có bảng giá dùng block dài nhiều ngày.
            var durations = Enumerable
                .Range(PriceCalculator.DefaultGracePeriodMinutes + 1, DenseMinutes - PriceCalculator.DefaultGracePeriodMinutes)
                .Concat(baseline.Rules.Concat(candidate.Rules).Select(r => r.FromMinute + 1)
                    .Where(m => m > DenseMinutes && m < MaxMinutes))
                .Append(MaxMinutes)
                .Distinct();

            foreach (var minutes in durations)
            {
                foreach (var (start, holidays) in Starts)
                {
                    var end = start.AddMinutes(minutes);
                    max = Math.Max(max, Percentage(
                        PriceCalculator.Calculate(baseline, type, start, end, holidays).FinalAmount,
                        PriceCalculator.Calculate(candidate, type, start, end, holidays).FinalAmount));
                }

                // Phí quá giờ không phụ thuộc ngày giờ, chỉ phụ thuộc số phút trễ.
                var bookedEnd = Starts[0].StartUtc;
                max = Math.Max(max, Percentage(
                    PriceCalculator.CalculateOverstay(baseline, type, bookedEnd, bookedEnd.AddMinutes(minutes)).PenaltyAmount,
                    PriceCalculator.CalculateOverstay(candidate, type, bookedEnd, bookedEnd.AddMinutes(minutes)).PenaltyAmount));
            }
        }

        return Math.Round(max, 2);
    }

    /// <summary>Cùng quy tắc PriceCalculator: loại xe không có giá riêng thì dùng giá SUV.</summary>
    private static bool CanPrice(RateCard card, VehicleType type)
        => card.Rules.Any(r => r.VehicleType == type || r.VehicleType == VehicleType.Suv);

    private static decimal Percentage(decimal oldAmount, decimal newAmount)
    {
        if (newAmount <= oldAmount) return 0m;
        if (oldAmount <= 0) return MaxPercentage;
        return Math.Min((newAmount - oldAmount) / oldAmount * 100m, MaxPercentage);
    }
}
