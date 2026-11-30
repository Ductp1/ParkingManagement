using ParkingService.Application;
using ParkingService.Infrastructure;
using ParkingService.Infrastructure.Persistence;
using ParkingManagement.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);

// Ghi đè cấu hình máy local (RabbitMQ password, SMTP...) — file bị gitignore, xem UserService.API cùng pattern.
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true).AddEnvironmentVariables();

// ===== Composition Root: lắp ráp các layer của ParkingService =====
builder.AddServiceDefaults("ParkingService");                                   // Controller, OpenAPI, /health, CORS, xử lý lỗi
// JWT do UserService phát hành (RS256): kiểm tra chữ ký bằng public key + policy RBAC dùng chung (T-102).
// Controller admin (US-055) và API ghi sơ đồ / cấu trúc bãi gắn [Authorize]; endpoint còn lại của US-053/US-054 không yêu cầu token.
builder.Services.AddJwtAuth(Path.GetFullPath(
    builder.Configuration["Jwt:PublicKeyPath"] ?? "Keys/public.key", builder.Environment.ContentRootPath));
// state-override và danh sách bãi theo chủ bãi nhận khóa nội bộ của GateService / SupportService.
builder.Services.AddSingleton<ParkingManagement.ServiceDefaults.Security.InternalApiKeyAuthenticator>();
builder.Services.AddParkingApplication();                                 // Application: Use Case
builder.Services.AddParkingInfrastructure(builder.Configuration);          // Infrastructure: DbContext riêng + Repository

var app = builder.Build();

// Tạo/cập nhật database riêng của service + nạp dữ liệu demo (bật/tắt trong appsettings → "Database").
await app.InitializeDatabaseAsync<ParkingDbContext>();

app.UseServiceDefaults();
app.Run();

/// <summary>Dùng cho WebApplicationFactory trong integration test.</summary>
public partial class Program;