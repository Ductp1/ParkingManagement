using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ParkingManagement.SharedKernel.Contracts;
using ParkingService.API.Controllers;
using ParkingService.Infrastructure.Persistence;

namespace ParkingManagement.IntegrationTests.PerService;

public sealed class ParkingAuthHostFixture : ServiceHostFixture<ParkingLotsController, ParkingDbContext>, IAsyncLifetime
{
    public RsaTestKeys Keys { get; } = RsaTestKeys.Create();

    public ParkingAuthHostFixture() => ExtraServices = services => AdminDashboardTestSupport.UseTestSigningKey(services, Keys);

    public HttpClient As(string role, int? ownerProfileId = null)
    {
        var client = Factory.CreateClient();
        Claim[] claims = ownerProfileId is { } owner ? [new Claim("OwnerProfileId", owner.ToString())] : [];
        client.DefaultRequestHeaders.Authorization = new("Bearer", Keys.MintToken(900, "u900@it.test", null, claims, role));
        return client;
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await DisposeAsync();
        Keys.Dispose();
    }
}

/// <summary>H16: API sơ đồ và cấu trúc bãi chỉ cho Admin hoặc đúng chủ bãi; xem sơ đồ đã xuất bản vẫn công khai.</summary>
public class ParkingLayoutAuthorizationTests(ParkingAuthHostFixture fixture) : IClassFixture<ParkingAuthHostFixture>
{
    private const int FloorId = 1; // tầng đầu của bãi Vincom (chủ bãi 1)

    [Fact]
    public async Task Layout_and_structure_writes_require_admin_or_the_lot_owner()
    {
        int zoneId, slotId;
        using (var scope = fixture.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ParkingDbContext>();
            zoneId = await db.Floors.Where(f => f.Id == FloorId).Select(f => f.ZoneId).SingleAsync();
            slotId = await db.Slots.Where(s => s.FloorId == FloorId).Select(s => s.Id).FirstAsync();
        }

        var layout = new { columns = 5, rows = 5, cells = Array.Empty<object>() };
        var zone = new { code = "H16", name = "Khu H16" };
        var floor = new { name = "H16", level = 9, gridColumns = 5, gridRows = 5 };
        const string root = "/api/v1/parking-lots";
        Func<HttpClient, Task<HttpResponseMessage>>[] writes =
        [
            c => c.PostAsJsonAsync($"{root}/floors/{FloorId}/layout/draft", layout),
            c => c.DeleteAsync($"{root}/floors/{FloorId}/layout/draft"),
            c => c.PostAsJsonAsync($"{root}/floors/{FloorId}/layout/publish", layout),
            c => c.PostAsJsonAsync($"{root}/floors/{FloorId}/layout/versions/1/rollback", new { }),
            c => c.PostAsJsonAsync($"{root}/floors/{FloorId}/layout/safety-check", layout),
            c => c.GetAsync($"{root}/floors/{FloorId}/layout/draft"),
            c => c.GetAsync($"{root}/floors/{FloorId}/layout/versions"),
            c => c.GetAsync($"{root}/floors/{FloorId}/layout/versions/1"),
            c => c.GetAsync($"{root}/floors/{FloorId}/layout/versions/diff?fromVersion=1"),
            c => c.PostAsJsonAsync($"{root}/{DemoIds.LotVincom}/zones", zone),
            c => c.PutAsJsonAsync($"{root}/zones/{zoneId}", zone),
            c => c.DeleteAsync($"{root}/zones/{zoneId}"),
            c => c.PostAsJsonAsync($"{root}/zones/{zoneId}/floors", floor),
            c => c.PutAsJsonAsync($"{root}/floors/{FloorId}", floor),
            c => c.DeleteAsync($"{root}/floors/{FloorId}"),
            c => c.PostAsJsonAsync($"{root}/floors/{FloorId}/slots", new { code = "H16-1" }),
            c => c.PostAsJsonAsync($"{root}/floors/{FloorId}/slots/batch", new { prefix = "H", count = 1 }),
            c => c.PutAsJsonAsync($"{root}/slots/{slotId}", new { code = "H16-1" }),
            c => c.DeleteAsync($"{root}/slots/{slotId}"),
        ];

        var anonymous = fixture.Factory.CreateClient();
        var otherOwner = fixture.As("LotOwner", DemoIds.OwnerTsn);
        var staff = fixture.As("Staff", DemoIds.OwnerVincom);
        foreach (var write in writes)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await write(anonymous)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await write(otherOwner)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await write(staff)).StatusCode);
        }

        var owner = fixture.As("LotOwner", DemoIds.OwnerVincom);
        var admin = fixture.As("Admin");
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync($"{root}/floors/{FloorId}/layout/draft")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync($"{root}/floors/{FloorId}/layout/versions")).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await owner.PostAsJsonAsync($"{root}/{DemoIds.LotVincom}/zones", zone)).StatusCode);
        Assert.Equal(HttpStatusCode.Created,
            (await admin.PostAsJsonAsync($"{root}/{DemoIds.LotVincom}/zones", new { code = "H16A", name = "Khu admin" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync($"{root}/floors/999999/layout/draft")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync($"{root}/floors/{FloorId}/layout")).StatusCode);
    }
}
