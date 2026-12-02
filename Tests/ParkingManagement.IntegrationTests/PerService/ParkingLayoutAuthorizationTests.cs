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

    [Fact]
    public async Task Lot_operations_capacity_details_hours_closures_and_physical_changes_require_owner_or_admin()
    {
        const string root = "/api/v1/parking-lots";
        var lotRoot = $"{root}/{DemoIds.LotVincom}";

        Func<HttpClient, Task<HttpResponseMessage>>[] ownerEndpoints =
        [
            c => c.DeleteAsync($"{lotRoot}?ownerProfileId={DemoIds.OwnerVincom}"),
            c => c.GetAsync($"{lotRoot}/dashboard"),
            c => c.PostAsync($"{lotRoot}/heartbeat", null),
            c => c.PostAsJsonAsync($"{lotRoot}/emergency-stop", new { reason = "Su co dien", confirm = true }),
            c => c.PostAsJsonAsync($"{lotRoot}/emergency-resume", new { reason = "Da khac phuc" }),
            c => c.GetAsync($"{lotRoot}/emergency-logs"),
            c => c.PostAsync($"{lotRoot}/operations/heartbeat", null),
            c => c.GetAsync($"{lotRoot}/capacity-config?ownerProfileId={DemoIds.OwnerVincom}"),
            c => c.PutAsJsonAsync($"{lotRoot}/capacity-config", new { ownerProfileId = DemoIds.OwnerVincom, onlineQuota = 10, walkInBufferPercent = 10, onlineLockThreshold = 2 }),
            c => c.PutAsJsonAsync($"{lotRoot}/amenities?ownerProfileId={DemoIds.OwnerVincom}", new { amenities = Array.Empty<object>() }),
            c => c.PostAsJsonAsync($"{lotRoot}/amenities?ownerProfileId={DemoIds.OwnerVincom}", new { code = "CCTV" }),
            c => c.DeleteAsync($"{lotRoot}/amenities/CCTV?ownerProfileId={DemoIds.OwnerVincom}"),
            c => c.PostAsJsonAsync($"{lotRoot}/photos?ownerProfileId={DemoIds.OwnerVincom}", new { url = "https://cdn.test/1.jpg" }),
            c => c.PutAsJsonAsync($"{lotRoot}/photos/1?ownerProfileId={DemoIds.OwnerVincom}", new { caption = "Updated" }),
            c => c.PostAsync($"{lotRoot}/photos/1/set-cover?ownerProfileId={DemoIds.OwnerVincom}", null),
            c => c.PutAsJsonAsync($"{lotRoot}/photos/reorder?ownerProfileId={DemoIds.OwnerVincom}", new { items = new[] { new { photoId = 1, sortOrder = 0 } } }),
            c => c.DeleteAsync($"{lotRoot}/photos/1?ownerProfileId={DemoIds.OwnerVincom}"),
            c => c.PutAsJsonAsync($"{lotRoot}/attributes?ownerProfileId={DemoIds.OwnerVincom}", new { description = "Updated lot" }),
            c => c.PutAsJsonAsync($"{lotRoot}/operating-hours", new { ownerProfileId = DemoIds.OwnerVincom, schedule = Array.Empty<object>() }),
            c => c.DeleteAsync($"{lotRoot}/operating-hours/overrides?year=2026&weekOfYear=48&ownerProfileId={DemoIds.OwnerVincom}"),
            c => c.PostAsJsonAsync($"{lotRoot}/physical-changes?ownerProfileId={DemoIds.OwnerVincom}", new { title = "Sua tang 1" }),
            c => c.GetAsync($"{lotRoot}/physical-changes"),
            c => c.GetAsync($"{lotRoot}/physical-changes/1"),
            c => c.PostAsync($"{lotRoot}/physical-changes/1/send-reminder?ownerProfileId={DemoIds.OwnerVincom}", null),
            c => c.PostAsJsonAsync($"{lotRoot}/physical-changes/1/complete?ownerProfileId={DemoIds.OwnerVincom}", new { }),
            c => c.PostAsJsonAsync($"{lotRoot}/physical-changes/1/cancel?ownerProfileId={DemoIds.OwnerVincom}", new { reason = "Hoan thi cong" }),
            c => c.GetAsync($"{lotRoot}/physical-changes/sla-summary"),
            c => c.PostAsJsonAsync($"{lotRoot}/closures", new { targetType = "Lot", targetId = DemoIds.LotVincom, startsAtUtc = DateTime.UtcNow.AddHours(1), reason = "Bao tri" }),
            c => c.PostAsJsonAsync($"{lotRoot}/closures/impact-check", new { targetType = "Lot", targetId = DemoIds.LotVincom, startsAtUtc = DateTime.UtcNow.AddHours(1) }),
            c => c.GetAsync($"{lotRoot}/closures"),
            c => c.GetAsync($"{lotRoot}/closures/1"),
            c => c.PostAsJsonAsync($"{lotRoot}/closures/1/cancel", "Mo lai"),
        ];

        var anonymous = fixture.Factory.CreateClient();
        var otherOwner = fixture.As("LotOwner", DemoIds.OwnerTsn);
        var staff = fixture.As("Staff", DemoIds.OwnerVincom);
        var driver = fixture.As("Driver");
        foreach (var call in ownerEndpoints)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await call(anonymous)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await call(otherOwner)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await call(staff)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await call(driver)).StatusCode);
        }

        // report-booking-error chỉ dành cho Admin
        var owner = fixture.As("LotOwner", DemoIds.OwnerVincom);
        var admin = fixture.As("Admin");
        var reportPayload = new { bookingCode = "BK-001", compensationAmount = 50000m };
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsJsonAsync($"{lotRoot}/physical-changes/1/report-booking-error", reportPayload)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.PostAsJsonAsync($"{lotRoot}/physical-changes/1/report-booking-error", reportPayload)).StatusCode);

        // Chủ bãi sở hữu & Admin được phép thao tác trên bãi của mình
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync($"{lotRoot}/dashboard")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync($"{lotRoot}/capacity-config")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync($"{lotRoot}/closures")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync($"{lotRoot}/physical-changes", new { title = "" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync($"{lotRoot}/attributes", new { description = "Updated by owner" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync($"{lotRoot}/capacity-config")).StatusCode);

        // Các endpoint đọc công khai / service-to-service vẫn hoạt động bình thường
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync($"{lotRoot}/operations-status")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync($"{lotRoot}/operations/status")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync($"{root}/amenities/catalog")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync($"{lotRoot}/amenities")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync($"{lotRoot}/photos")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync($"{lotRoot}/attributes")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync($"{lotRoot}/operating-hours")).StatusCode);
    }
}
