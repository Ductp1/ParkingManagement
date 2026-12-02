using BookingService.Application.Features.Bookings;
using BookingService.Domain.Rules;
using BookingService.Application.Features.MonthlyPasses;
using BookingService.Infrastructure.HttpClients;
using BookingService.Infrastructure.Integrations;
using BookingService.Infrastructure.Persistence;
using BookingService.Infrastructure.Persistence.Queries;
using BookingService.Infrastructure.Persistence.Repositories;
using BookingService.Infrastructure.Persistence.Seeding;
using BookingService.Infrastructure.Workers;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ParkingManagement.ServiceDefaults;
using ParkingManagement.ServiceDefaults.Messaging;
using ParkingManagement.ServiceDefaults.Persistence;

namespace BookingService.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddBookingInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        var qrSecret = configuration["QrToken:Secret"] ?? configuration["QRTOKEN_SECRET"] ?? Environment.GetEnvironmentVariable("QRTOKEN_SECRET");
        if (!string.IsNullOrWhiteSpace(qrSecret))
        {
            services.AddSingleton<IQrTokenService>(sp => new QrTokenService(sp.GetService<TimeProvider>(), qrSecret));
        }

        services.AddServiceDbContext<BookingDbContext>(configuration);
        services.AddScoped<IBookingQueries, BookingQueries>();
        services.AddScoped<INoShowCandidateQueries, BookingQueries>(); // US-039
        services.AddScoped<IBookingRepository, BookingRepository>();
        services.AddScoped<ILotBookingSummaryQueries, LotBookingQueries>(); // US-067/069: đọc-only cho ParkingService
        services.AddScoped<IDataSeeder<BookingDbContext>, BookingDataSeeder>();
        services.AddHostedService<HoldExpiryWorker>();
        // US-083: outbox publisher + consumer kết quả thanh toán (PaymentSucceeded → saga T-302 → BookingConfirmed).
        // AddRabbitMqInboxConsumer đã dựng luôn bus + IRabbitMqPublisher + IOutboxTransport (không cần AddRabbitMqEventBus nữa).
        // Merge develop: handler T-302 (PaymentIntegrationEventHandler) cũ được THAY THẾ bởi BookingIntegrationEventHandler —
        // cùng queue "booking.service" nhưng phạm vi rộng hơn: lifecycle dùng saga IProcessPaymentResultUseCase
        // (idempotency + hết hạn giữ chỗ + chờ chủ bãi duyệt + ConfirmPayment) và phát BookingConfirmed +
        // BookingPaymentCompleted giàu dữ liệu cho NotificationService US-083 → KHÔNG đăng ký consumer cũ (tránh double-consume).
        services.AddScoped<IBookingEventPublisher, BookingEventOutbox>();
        services.AddScoped<IProcessPaymentResultUseCase, ProcessPaymentResultUseCase>();
        services.AddRabbitMqInboxConsumer<BookingDbContext, BookingIntegrationEventHandler>(configuration);
        services.AddHostedService<ParkingManagement.ServiceDefaults.Messaging.OutboxDispatcher<BookingDbContext>>();
        // US-040: worker tự động chốt phiên đỗ (Auto-Completed / No-show khi thiếu dữ liệu check-in/out).
        services.AddHostedService<SessionCompletionWorker>();
        services.AddSingleton(configuration.GetSection("SessionCompletion").Get<SessionCompletionOptions>() ?? SessionCompletionOptions.Default);
        // US-103: ngưỡng chống lạm dụng đặt/hủy – bind từ "BookingAbuse", mọi ngưỡng cấu hình được.
        services.AddSingleton(configuration.GetSection("BookingAbuse").Get<BookingAbuseOptions>() ?? BookingAbuseOptions.Default);
        services.AddScoped<IBookingAbuseQueries, BookingAbuseQueries>();
        // US-052: đẩy booking mới về PMS của bãi qua ParkingService ("Services:ParkingService:BaseUrl").
        var parkingServiceUrl = configuration["Services:ParkingService:BaseUrl"] ?? configuration["ParkingService:BaseUrl"];
        var parkingBaseUri = new Uri((string.IsNullOrWhiteSpace(parkingServiceUrl) ? "http://localhost:5103" : parkingServiceUrl.TrimEnd('/')) + "/");
        services.AddHttpClient<ILotIntegrationClient, ParkingIntegrationClient>(client =>
        {
            client.BaseAddress = parkingBaseUri;
            client.Timeout = TimeSpan.FromSeconds(5);
        });
        var parkingApiKey = configuration["Services:ParkingService:ApiKey"];
        services.AddHttpClient(ParkingSlotSyncClient.ParkingClientName, client =>
        {
            client.BaseAddress = parkingBaseUri;
            client.Timeout = TimeSpan.FromSeconds(2);
            // Endpoint đổi trạng thái ô chỉ nhận khóa nội bộ (InternalEvents:ApiKeys ở ParkingService).
            if (!string.IsNullOrWhiteSpace(parkingApiKey))
                client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", parkingApiKey);
        });
        // PaymentService là nguồn giá duy nhất ("Services:PaymentService:BaseUrl").
        var paymentServiceUrl = configuration["Services:PaymentService:BaseUrl"];
        services.AddHttpClient<IPriceQuoteClient, PaymentPriceQuoteClient>(client =>
        {
            client.BaseAddress = new Uri((string.IsNullOrWhiteSpace(paymentServiceUrl) ? "http://localhost:5105" : paymentServiceUrl.TrimEnd('/')) + "/");
            client.Timeout = TimeSpan.FromSeconds(5);
        });
        var notificationServiceUrl = configuration["Services:NotificationService:BaseUrl"] ?? configuration["NotificationService:BaseUrl"];
        services.AddHttpClient(ParkingSlotSyncClient.NotifyClientName, client =>
        {
            client.BaseAddress = new Uri((string.IsNullOrWhiteSpace(notificationServiceUrl) ? "http://localhost:5106" : notificationServiceUrl.TrimEnd('/')) + "/");
            client.Timeout = TimeSpan.FromSeconds(2);
        });
        services.AddScoped<IParkingSlotSyncClient, ParkingSlotSyncClient>();
        // US-066 (luật 4): đăng ký thuê bao nguyên tử theo hạn mức + đọc Q từ GateService.
        services.AddScoped<IMonthlyPassRegistrationStore, MonthlyPassRegistrationStore>();
        var gateServiceUrl = configuration["Services:GateService:BaseUrl"] ?? configuration["GateService:BaseUrl"];
        var gateBaseUri = new Uri((string.IsNullOrWhiteSpace(gateServiceUrl) ? "http://localhost:5107" : gateServiceUrl.TrimEnd('/')) + "/");
        services.AddHttpClient<ILotSubscriberQuotaProvider, GateCapacityQuotaProvider>(client =>
        {
            client.BaseAddress = gateBaseUri;
            client.Timeout = TimeSpan.FromSeconds(3);
        });
        // US-069: check trạng thái vận hành bãi trước khi tạo booking (fail-open khi ParkingService chết).
        services.AddHttpClient<ILotOperationalStatusProvider, ParkingServiceOperationalStatusClient>(client =>
        {
            client.BaseAddress = parkingBaseUri;
            client.Timeout = TimeSpan.FromSeconds(3); // nhanh để đặt chỗ không bị treo khi ParkingService chết
        });
        return services;
    }
}
