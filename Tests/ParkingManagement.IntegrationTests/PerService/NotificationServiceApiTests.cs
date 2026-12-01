using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using NotificationService.API.Controllers;
using NotificationService.Infrastructure.Persistence;
using ParkingManagement.SharedKernel.Enums;

namespace ParkingManagement.IntegrationTests.PerService;

/// <summary>
/// Fixture NotificationService: host thật trên database pm_it_notification_* riêng + cặp khóa RSA
/// test (Jwt:PublicKeyPath) — bắt buộc từ fix TV6 vì mọi endpoint của NotificationsController /
/// DeviceTokenController đều [Authorize]; token được mint khớp public key xác thực của host.
/// </summary>
public sealed class NotificationApiFixture : ServiceHostFixture<NotificationsController, NotificationDbContext>
{
    private readonly RsaTestKeys _keys = RsaTestKeys.Create();
    private string? _originalJwtEnv;
    private string? _originalEventBusEnv;

    /// <summary>Client mang JWT của user (VD driver 5 – có thông báo seed trong demo data).</summary>
    public HttpClient CreateClientWith(int userId, string email, params string[] roles)
    {
        var client = Factory.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", _keys.MintToken(userId, email, null, roles));
        return client;
    }

    public override async Task InitializeAsync()
    {
        // Khóa JWT của fixture: đặt ở MỨC PROCESS (Program.cs đọc builder.Configuration ngay khi
        // đăng ký AddJwtAuth — cấu hình in-memory của ConfigureAppConfiguration chưa được apply lúc đó).
        // Khôi phục khi Dispose để không ô nhiễm fixture khác (giờng AdminApiFixture).
        _originalJwtEnv = Environment.GetEnvironmentVariable("Jwt__PublicKeyPath");
        _originalEventBusEnv = Environment.GetEnvironmentVariable("EventBus__Enabled");
        Environment.SetEnvironmentVariable("Jwt__PublicKeyPath", _keys.PublicKeyPath);
        // Tắt event bus: máy dev/CI không có RabbitMQ → masstransit-bus health check unhealthy làm
        // fixture fail. Test này không phụ thuộc broker (inbox/dispatcher/hub chạy đầy đủ không cần RabbitMQ).
        Environment.SetEnvironmentVariable("EventBus__Enabled", "false");
        await base.InitializeAsync();
    }

    public override async Task DisposeAsync()
    {
        await base.DisposeAsync();
        Environment.SetEnvironmentVariable("Jwt__PublicKeyPath", _originalJwtEnv);
        Environment.SetEnvironmentVariable("EventBus__Enabled", _originalEventBusEnv);
    }
}

/// <summary>Collection: NotificationService chạy host thật trên database pm_it_notification_* riêng của từng lần chạy.</summary>
[CollectionDefinition("Notification API")]
public sealed class NotificationApiCollection : ICollectionFixture<NotificationApiFixture>;

/// <summary>
/// Integration test NotificationService (TV6): hộp thư (UC-21), gửi thông báo qua dispatcher (S1-T602),
/// đánh dấu đã đọc, cài đặt người dùng (S4), đăng ký/thu hồi device token FCM + bảo mật TV6:
/// không token → 401; identity user lấy từ JWT (không tin userId client gửi); thường dân không gửi
/// hộ được và không xem được delivery-status; Admin gửi hộ được.
/// </summary>
[Collection("Notification API")]
public class NotificationServiceApiTests(NotificationApiFixture fixture)
{
    private HttpClient Driver5() => fixture.CreateClientWith(5, "driver5@it.test", "Driver");
    private HttpClient Driver6() => fixture.CreateClientWith(6, "driver6@it.test", "Driver");
    private HttpClient Admin() => fixture.CreateClientWith(1, "admin@it.test", "Admin");
    private HttpClient Staff() => fixture.CreateClientWith(2, "staff@it.test", "Staff");

    [Fact] // TV6: toàn bộ API yêu cầu đăng nhập — không token → 401.
    public async Task Anonymous_request_is_unauthorized()
    {
        var inbox = await fixture.Client.GetAsync("/api/v1/notifications");
        Assert.Equal(HttpStatusCode.Unauthorized, inbox.StatusCode);

        var send = await fixture.Client.PostAsJsonAsync("/api/v1/notifications/send", new { userId = 5 });
        Assert.Equal(HttpStatusCode.Unauthorized, send.StatusCode);
    }

    [Fact] // Seed: driver 5 có thông báo BOOKING_CONFIRMED chưa đọc; mark-read làm UnreadCount giảm đúng 1.
    public async Task Seed_inbox_lists_and_marks_read()
    {
        var inbox = await Driver5().GetFromJsonAsync<InboxJson>("/api/v1/notifications");
        var unreadBefore = inbox!.UnreadCount;

        // Thông báo seed của driver 5 đang ở trạng thái chưa đọc
        var seeded = inbox.Items.Items.Single(n => n.TemplateKey == "BOOKING_CONFIRMED" && n.Title == "Đặt chỗ thành công");
        Assert.False(seeded.IsRead);

        // TV6: identity từ token — driver 6 KHÔNG đánh dấu được thông báo của driver 5 → 404
        await Asserts.NotFoundAsync(await Driver6().PutAsync($"/api/v1/notifications/{seeded.Id}/read", null));

        var read = await Driver5().PutAsync($"/api/v1/notifications/{seeded.Id}/read", null);
        Assert.Equal(HttpStatusCode.NoContent, read.StatusCode);

        var after = await Driver5().GetFromJsonAsync<InboxJson>("/api/v1/notifications");
        Assert.Equal(unreadBefore - 1, after!.UnreadCount);
        Assert.True(after.Items.Items.Single(n => n.Id == seeded.Id).IsRead);
    }

    [Fact] // Dispatcher InApp: gửi → Sent (đã lưu DB + broadcast), xuất hiện ngay trong hộp thư chưa đọc.
    public async Task Send_in_app_notification_lands_in_the_inbox()
    {
        var send = await Driver5().PostAsJsonAsync("/api/v1/notifications/send", new
        {
            userId = 5,
            channel = "InApp",
            templateKey = "BOOKING_CONFIRMED",
            title = "IT – đặt chỗ giữ chỗ thành công",
            body = "Integration test tạo thông báo in-app.",
            dataJson = "{\"bookingId\":999}",
        });
        Assert.Equal(HttpStatusCode.OK, send.StatusCode);
        var sent = await send.Content.ReadFromJsonAsync<SendJson>();
        Assert.Equal("Sent", sent!.Status);
        Assert.True(sent.NotificationId > 0);

        var inbox = await Driver5().GetFromJsonAsync<InboxJson>("/api/v1/notifications?unreadOnly=true");
        Assert.Contains(inbox!.Items.Items, n => n.Id == sent.NotificationId && n.Title.StartsWith("IT –"));

        // Kiểm chứng trực tiếp trong pm_it_notification: row đã lưu với trạng thái Sent.
        await using var scope = fixture.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<NotificationDbContext>();
        var entity = await db.Notifications.FindAsync([sent.NotificationId]);
        Assert.NotNull(entity);
        Assert.Equal(NotificationStatus.Sent, entity!.Status);
    }

    [Fact] // TV6: driver tự khai userId=999 (người khác) → bị ÉP về chính mình; Admin gửi hộ ai cũng được.
    public async Task Send_target_is_forced_to_caller_unless_admin()
    {
        // Driver 5 cố gửi hộ user 999 → request.UserId bị ghi đè bằng claim (5).
        var hijack = await Driver5().PostAsJsonAsync("/api/v1/notifications/send", new
        {
            userId = 999,
            channel = "InApp",
            templateKey = "BOOKING_CONFIRMED",
            title = "IT – mạo danh thất bại",
            body = "Driver không được gửi thông báo hộ người khác.",
        });
        Assert.Equal(HttpStatusCode.OK, hijack.StatusCode);
        var hijacked = await hijack.Content.ReadFromJsonAsync<SendJson>();

        await using var scope = fixture.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<NotificationDbContext>();
        var row = await db.Notifications.FindAsync([hijacked!.NotificationId]);
        Assert.NotNull(row);
        Assert.Equal(5, row!.UserId); // ép về người gửi thật, KHÔNG phải 999

        // Admin gửi hộ user 5 → giữ nguyên target.
        var adminSend = await Admin().PostAsJsonAsync("/api/v1/notifications/send", new
        {
            userId = 5,
            channel = "InApp",
            templateKey = "BOOKING_CONFIRMED",
            title = "IT – admin gửi hộ",
            body = "Admin được phép gửi thông báo cho bất kỳ user nào.",
        });
        Assert.Equal(HttpStatusCode.OK, adminSend.StatusCode);
        var adminSent = await adminSend.Content.ReadFromJsonAsync<SendJson>();
        var adminRow = await db.Notifications.FindAsync([adminSent!.NotificationId]);
        Assert.NotNull(adminRow);
        Assert.Equal(5, adminRow!.UserId);
    }

    [Fact] // TV6: delivery-status chỉ Staff/Admin — driver → 403.
    public async Task Delivery_status_requires_staff_or_admin()
    {
        var asDriver = await Driver5().GetAsync($"/api/v1/notifications/delivery-status?eventId={Guid.NewGuid()}");
        Assert.Equal(HttpStatusCode.Forbidden, asDriver.StatusCode);

        var asStaff = await Staff().GetAsync($"/api/v1/notifications/delivery-status?eventId={Guid.NewGuid()}");
        Assert.Equal(HttpStatusCode.OK, asStaff.StatusCode); // event lạ → DTO rỗng
    }

    [Fact] // S4: cài đặt mặc định (marketing TẮT) và cập nhật một phần – chỉ flag gửi rõ ràng mới đổi.
    public async Task Preferences_support_partial_update()
    {
        var client = Driver5();
        var before = await client.GetFromJsonAsync<PreferencesJson>("/api/v1/notifications/preferences");
        Assert.True(before!.PushEnabled);
        Assert.False(before.MarketingNotifications); // mặc định nền tảng: tắt marketing

        var update = await client.PutAsJsonAsync("/api/v1/notifications/preferences",
            new { emailEnabled = false });
        Assert.Equal(HttpStatusCode.NoContent, update.StatusCode);

        var after = await client.GetFromJsonAsync<PreferencesJson>("/api/v1/notifications/preferences");
        Assert.False(after!.EmailEnabled);
        Assert.True(after.PushEnabled);           // không gửi flag → giữ nguyên
        Assert.False(after.MarketingNotifications);

        // Bật marketing rồi kiểm tra persist
        await client.PutAsJsonAsync("/api/v1/notifications/preferences", new { marketingNotifications = true });
        var enabled = await client.GetFromJsonAsync<PreferencesJson>("/api/v1/notifications/preferences");
        Assert.True(enabled!.MarketingNotifications);
    }

    [Fact] // Device token: đăng ký idempotent cho chính mình (body khai userId khác cũng bị ép về token), thu hồi xong gọi lại vẫn idempotent.
    public async Task Device_tokens_register_idempotently_and_revoke()
    {
        // TV6: driver 9 đăng ký token CHO CHÍNH MÌNH (body khai userId=99 cũng bị ép về 9).
        var driver9 = fixture.CreateClientWith(9, "driver9@it.test", "Driver");
        var register = await driver9.PostAsJsonAsync("/api/v1/devices", new
        {
            userId = 99,
            token = "it-fcm-token-001",
            deviceType = "Android",
            deviceId = "Pixel-IT",
        });
        Assert.Equal(HttpStatusCode.Created, register.StatusCode);

        // Re-register (re-install app) → vẫn 201, KHÔNG tạo row trùng
        await driver9.PostAsJsonAsync("/api/v1/devices", new
        {
            userId = 9,
            token = "it-fcm-token-001",
            deviceType = "Android",
            deviceId = "Pixel-IT-2",
        });

        await using (var scope = fixture.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<NotificationDbContext>();
            var rows = await db.DeviceTokens.Where(t => t.Token == "it-fcm-token-001").ToListAsync();
            var row = Assert.Single(rows);
            Assert.Equal(9, row.UserId);  // ép từ token, không phải 99 do client gửi
            Assert.Equal("Pixel-IT-2", row.DeviceName); // được cập nhật bởi lần re-register
            Assert.False(row.IsRevoked);
        }

        Assert.Equal(HttpStatusCode.NoContent,
            (await driver9.DeleteAsync("/api/v1/devices/it-fcm-token-001")).StatusCode);

        // Thu hồi lần 2: idempotent (row đã revoked vẫn khớp điều kiện revoke) → vẫn 204, không lỗi
        Assert.Equal(HttpStatusCode.NoContent,
            (await driver9.DeleteAsync("/api/v1/devices/it-fcm-token-001")).StatusCode);

        // Driver khác không sở hữu token này → 404 (không thấy token thuộc mình).
        Assert.Equal(HttpStatusCode.NotFound,
            (await Driver6().DeleteAsync("/api/v1/devices/it-fcm-token-001")).StatusCode);

        await using var verifyScope = fixture.Services.CreateAsyncScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<NotificationDbContext>();
        var revoked = await verifyDb.DeviceTokens.SingleAsync(t => t.UserId == 9 && t.Token == "it-fcm-token-001");
        Assert.True(revoked.IsRevoked);
    }

    [Fact] // Validate phân trang hộp thư → 400 ProblemDetails (userId không còn nhận từ client).
    public async Task Inbox_validates_paging_input()
    {
        var client = Driver5();
        await Asserts.BadRequestAsync(await client.GetAsync("/api/v1/notifications?pageSize=200"),
            "page ≥ 1 và pageSize trong khoảng 1–100");
        await Asserts.BadRequestAsync(await client.GetAsync("/api/v1/notifications?page=0"),
            "page ≥ 1 và pageSize trong khoảng 1–100");
    }

    public sealed record InboxJson(int UnreadCount, PageJson Items);

    public sealed record PageJson(IReadOnlyList<NotificationJson> Items, int Page, int PageSize, int TotalCount);

    public sealed record NotificationJson(int Id, string Channel, string TemplateKey, string Title, string Body,
        string? DataJson, string Status, bool IsRead, DateTime CreatedAtUtc);

    public sealed record SendJson(int NotificationId, string Status, string Message);

    public sealed record PreferencesJson(int UserId, bool EmailEnabled, bool SmsEnabled, bool PushEnabled,
        bool TransactionalNotifications, bool MarketingNotifications, bool UrgentNotifications);
}