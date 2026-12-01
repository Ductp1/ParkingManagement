using System.Net;
using System.Text;
using Microsoft.AspNetCore.Http;
using ParkingManagement.SharedKernel.Exceptions;
using PaymentService.Infrastructure.Integrations;
using PaymentService.Infrastructure.Settlements;
using Xunit;

namespace PaymentService.Test;

/// <summary>US-070: client hỏi ParkingService bãi của chủ bãi – chuyển tiếp JWT, lỗi thì không cho qua.</summary>
public class OwnerLotClientTests
{
    private sealed class StubHandler(HttpStatusCode status, string body) : HttpMessageHandler
    {
        public HttpRequestMessage? Request { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Request = request;
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
        }
    }

    private static OwnerLotClient Client(StubHandler handler)
    {
        var context = new DefaultHttpContext();
        context.Request.Headers.Authorization = "Bearer owner-token";
        return new OwnerLotClient(new HttpClient(handler),
            new SettlementGatewayConnection(new Uri("http://gateway.test/"), TimeSpan.FromSeconds(5)),
            new HttpContextAccessor { HttpContext = context });
    }

    [Theory]
    [InlineData(7, true)]
    [InlineData(8, false)]
    public async Task OwnsLotAsync_ChecksOwnerLotListWithForwardedToken(int lotId, bool expected)
    {
        var handler = new StubHandler(HttpStatusCode.OK, """[{"id":7,"name":"Bãi A"}]""");

        Assert.Equal(expected, await Client(handler).OwnsLotAsync(2, lotId, default));
        Assert.Equal("http://gateway.test/api/v1/parking-lots/owner/2", handler.Request!.RequestUri!.ToString());
        Assert.Equal("Bearer owner-token", handler.Request.Headers.Authorization!.ToString());
    }

    [Theory]
    [InlineData(HttpStatusCode.Forbidden)]
    [InlineData(HttpStatusCode.InternalServerError)]
    public async Task OwnsLotAsync_ParkingServiceError_ThrowsDependencyUnavailable(HttpStatusCode status)
        => await Assert.ThrowsAsync<DependencyUnavailableException>(
            () => Client(new StubHandler(status, "{}")).OwnsLotAsync(2, 7, default));
}
