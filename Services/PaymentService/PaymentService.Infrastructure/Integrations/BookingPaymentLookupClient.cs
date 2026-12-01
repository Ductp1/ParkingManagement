using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using ParkingManagement.SharedKernel.Exceptions;
using PaymentService.Application.Interfaces;

namespace PaymentService.Infrastructure.Integrations;

/// <summary>
/// HTTP Client gọi GET /api/v1/bookings/{code} qua YARP Gateway để đối chiếu số tiền và chủ đơn từ BookingService.
/// </summary>
public sealed class BookingPaymentLookupClient(
    HttpClient http,
    IConfiguration configuration,
    IHttpContextAccessor httpContextAccessor) : IBookingPaymentLookup
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(5);

    private sealed record BookingApiResponse(
        int Id,
        string Code,
        string Status,
        int UserId,
        int ParkingLotId,
        int? OwnerProfileId,
        decimal TotalAmount,
        decimal PaidAmount);

    public async Task<BookingPaymentInfo?> GetByCodeAsync(string bookingCode, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(bookingCode))
        {
            return null;
        }

        var gatewayBase = configuration["Services:GatewayBaseUrl"] ?? "http://localhost:5000";
        var baseUri = new Uri(gatewayBase.TrimEnd('/') + "/");
        var requestUri = new Uri(baseUri, $"api/v1/bookings/{Uri.EscapeDataString(bookingCode.Trim().ToUpperInvariant())}");

        using var request = new HttpRequestMessage(HttpMethod.Get, requestUri);

        // Chuyển tiếp JWT Bearer token của người dùng để BookingService tự kiểm tra quyền xem đơn
        var authorization = httpContextAccessor.HttpContext?.Request.Headers.Authorization.ToString();
        if (!string.IsNullOrWhiteSpace(authorization))
        {
            request.Headers.TryAddWithoutValidation("Authorization", authorization);
        }

        using var timeoutCts = new CancellationTokenSource(RequestTimeout);
        using var linkedCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, timeoutCts.Token);

        try
        {
            using var response = await http.SendAsync(request, linkedCts.Token);

            if (response.StatusCode == HttpStatusCode.NotFound)
            {
                return null;
            }

            if (response.StatusCode == HttpStatusCode.Forbidden)
            {
                throw new ForbiddenException("Bạn không có quyền truy cập thông tin đơn đặt chỗ này.");
            }

            if (!response.IsSuccessStatusCode)
            {
                throw new DependencyUnavailableException(
                    $"BookingService trả HTTP {(int)response.StatusCode} khi xác minh đơn đặt chỗ {bookingCode}.");
            }

            var body = await response.Content.ReadFromJsonAsync<BookingApiResponse>(Json, linkedCts.Token)
                       ?? throw new DependencyUnavailableException("BookingService trả dữ liệu đơn đặt chỗ rỗng.");

            return new BookingPaymentInfo(
                body.Id,
                body.Code,
                body.Status,
                body.UserId,
                body.ParkingLotId,
                body.OwnerProfileId,
                body.TotalAmount,
                body.PaidAmount);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new DependencyUnavailableException("BookingService không phản hồi kịp thời gian quy định.");
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or NotSupportedException)
        {
            throw new DependencyUnavailableException($"Không gọi được BookingService để xác minh đơn đặt chỗ: {ex.Message}");
        }
    }
}

