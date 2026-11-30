using System.Net.Http.Json;
using Microsoft.AspNetCore.Http;
using ParkingManagement.SharedKernel.Exceptions;
using PaymentService.Application.Interfaces;
using PaymentService.Infrastructure.Settlements;

namespace PaymentService.Infrastructure.Integrations;

/// <summary>
/// US-070: bãi của chủ bãi – GET /api/v1/parking-lots/owner/{ownerProfileId} của ParkingService qua Gateway, chuyển tiếp JWT chủ bãi
/// của request hiện tại. Gateway và timeout dùng chung cấu hình với các nguồn đọc của US-080.
/// </summary>
public sealed class OwnerLotClient(HttpClient http, SettlementGatewayConnection gateway, IHttpContextAccessor httpContextAccessor)
    : IOwnerLotLookup
{
    private sealed record OwnerLot(int Id);

    public async Task<bool> OwnsLotAsync(int ownerProfileId, int parkingLotId, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(gateway.BaseUrl, $"api/v1/parking-lots/owner/{ownerProfileId}"));
        request.Headers.TryAddWithoutValidation("Authorization",
            httpContextAccessor.HttpContext?.Request.Headers.Authorization.ToString());

        return await SourceCall.SendAsync(http, request, gateway.Timeout, "ParkingService", async (response, ct) =>
        {
            if (!response.IsSuccessStatusCode)
                throw new DependencyUnavailableException($"ParkingService trả HTTP {(int)response.StatusCode} khi đọc bãi của chủ bãi.");
            var lots = await response.Content.ReadFromJsonAsync<List<OwnerLot>>(SourceCall.Json, ct)
                       ?? throw new DependencyUnavailableException("ParkingService trả danh sách bãi rỗng.");
            return lots.Any(l => l.Id == parkingLotId);
        }, cancellationToken);
    }
}
