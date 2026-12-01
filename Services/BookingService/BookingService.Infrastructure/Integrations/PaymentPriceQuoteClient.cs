using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using BookingService.Application.Features.Bookings;
using Microsoft.Extensions.Logging;
using ParkingManagement.SharedKernel.Enums;
using ParkingManagement.SharedKernel.Exceptions;

namespace BookingService.Infrastructure.Integrations;

/// <summary>Gọi PaymentService lấy báo giá (GET pricing/quote) và tiền giảm (POST promotions/apply).</summary>
public sealed class PaymentPriceQuoteClient(HttpClient http, ILogger<PaymentPriceQuoteClient> logger) : IPriceQuoteClient
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<BookingPrice> QuoteAsync(int parkingLotId, VehicleType vehicleType, DateTime startAtUtc, DateTime endAtUtc,
        string? promotionCode, CancellationToken cancellationToken = default)
    {
        var url = $"api/v1/pricing/quote?parkingLotId={parkingLotId}&vehicleType={vehicleType}" +
                  $"&startAtUtc={Iso(startAtUtc)}&endAtUtc={Iso(endAtUtc)}";
        var quote = await SendAsync<QuoteResponse>(() => http.GetAsync(url, cancellationToken), cancellationToken);

        var discount = 0m;
        if (!string.IsNullOrWhiteSpace(promotionCode) && quote.FinalAmount > 0)
        {
            var applied = await SendAsync<PromotionResponse>(() => http.PostAsJsonAsync("api/v1/promotions/apply",
                new { code = promotionCode.Trim(), parkingLotId, originalAmount = quote.FinalAmount }, Json, cancellationToken),
                cancellationToken);
            discount = Math.Clamp(applied.DiscountAmount, 0, quote.FinalAmount);
        }

        return new BookingPrice(quote.RateCardId, quote.BaseAmount, quote.FinalAmount, discount,
            quote.Lines.ValueKind == JsonValueKind.Array ? quote.Lines.GetRawText() : "[]");
    }

    private static string Iso(DateTime utc)
        => Uri.EscapeDataString(DateTime.SpecifyKind(utc, DateTimeKind.Utc).ToString("o", CultureInfo.InvariantCulture));

    private async Task<T> SendAsync<T>(Func<Task<HttpResponseMessage>> send, CancellationToken cancellationToken)
    {
        HttpResponseMessage response;
        try
        {
            response = await send();
        }
        catch (Exception ex) when (ex is HttpRequestException || ex is TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            logger.LogWarning(ex, "PaymentService không phản hồi khi báo giá.");
            throw new DependencyUnavailableException("Chưa lấy được giá từ hệ thống thanh toán, vui lòng thử lại sau ít phút.");
        }

        using (response)
        {
            if (response.IsSuccessStatusCode)
                return await response.Content.ReadFromJsonAsync<T>(Json, cancellationToken)
                    ?? throw new DependencyUnavailableException("PaymentService trả dữ liệu rỗng khi báo giá.");

            logger.LogWarning("PaymentService trả {Status} khi báo giá.", (int)response.StatusCode);
            if (response.StatusCode is not (HttpStatusCode.BadRequest or HttpStatusCode.NotFound or HttpStatusCode.Conflict))
                throw new DependencyUnavailableException("Chưa lấy được giá từ hệ thống thanh toán, vui lòng thử lại sau ít phút.");

            var problem = await response.Content.ReadFromJsonAsync<ProblemResponse>(Json, cancellationToken);
            var detail = problem?.Detail ?? "Không báo giá được cho yêu cầu này.";
            throw response.StatusCode switch
            {
                HttpStatusCode.BadRequest => new ValidationException(detail, problem?.Code),
                HttpStatusCode.NotFound when detail.Contains("Bảng giá", StringComparison.OrdinalIgnoreCase)
                    => new ConflictException("Bãi chưa có bảng giá đang hiệu lực nên chưa nhận đặt chỗ.", "PRICE_NOT_CONFIGURED"),
                HttpStatusCode.NotFound => new ValidationException(detail, problem?.Code),
                _ => new ConflictException(detail, problem?.Code),
            };
        }
    }

    private sealed record QuoteResponse(int RateCardId, decimal BaseAmount, decimal FinalAmount, JsonElement Lines);
    private sealed record PromotionResponse(decimal DiscountAmount);
    private sealed record ProblemResponse(string? Detail, string? Code);
}
