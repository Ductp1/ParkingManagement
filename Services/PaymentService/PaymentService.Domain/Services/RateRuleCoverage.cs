using ParkingManagement.SharedKernel.Enums;
using PaymentService.Domain.Entities;

namespace PaymentService.Domain.Services;

/// <summary>
/// Bậc giá của mỗi loại xe phải phủ liên tục từ phút 0 đến vô hạn: <see cref="PriceCalculator"/> tính 0đ cho đoạn không bậc nào phủ.
/// </summary>
public static class RateRuleCoverage
{
    /// <summary>Mô tả chỗ hở / chồng đầu tiên; null nếu mọi loại xe được phủ liên tục.</summary>
    public static string? FindGap(IEnumerable<RateRule> rules)
    {
        foreach (var group in rules.GroupBy(r => r.VehicleType).OrderBy(g => g.Key))
        {
            int? covered = 0;
            foreach (var rule in group.OrderBy(r => r.FromMinute))
            {
                if (covered is null || rule.FromMinute < covered)
                    return $"Bậc giá bị chồng lấn từ phút {rule.FromMinute} (xe {group.Key}).";
                if (rule.FromMinute > covered)
                    return $"Bậc giá bị hở {covered}–{rule.FromMinute} phút (xe {group.Key}).";
                covered = rule.ToMinute;
            }

            if (covered is not null)
                return $"Bậc giá bị hở từ phút {covered} trở đi (xe {group.Key}): bậc cuối phải để trống phút kết thúc.";
        }

        return null;
    }
}
