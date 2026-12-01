using BookingService.Application.Features.Bookings;
using ParkingManagement.SharedKernel.Enums;

namespace BookingService.Test;

/// <summary>Báo giá giả: <paramref name="perStartedHour"/> mỗi giờ bắt đầu; hoặc ném <paramref name="failure"/>.</summary>
internal sealed class FakePriceQuotes(decimal perStartedHour = 20_000m, decimal discount = 0m, Exception? failure = null) : IPriceQuoteClient
{
    public Task<BookingPrice> QuoteAsync(int parkingLotId, VehicleType vehicleType, DateTime startAtUtc, DateTime endAtUtc,
        string? promotionCode, CancellationToken cancellationToken = default)
    {
        if (failure is not null) return Task.FromException<BookingPrice>(failure);
        var amount = (decimal)Math.Ceiling((endAtUtc - startAtUtc).TotalHours) * perStartedHour;
        return Task.FromResult(new BookingPrice(7, amount, amount, promotionCode is null ? 0m : discount, "[]"));
    }
}
