using BookingService.Application.Features.MonthlyPasses;
using BookingService.Domain.Entities;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ParkingManagement.SharedKernel.Enums;
using ParkingManagement.SharedKernel.Exceptions;

namespace BookingService.Test;

/// <summary>
/// US-066 (luật 4) – đăng ký thuê bao: được khi A &lt; Q; từ chối khi A = Q;
/// race thua ở store → vẫn chặn với SUBSCRIBER_QUOTA_FULL; chưa cấu hình Q → không giới hạn.
/// </summary>
public class MonthlyPassRegistrationTests
{
    [Fact]
    public async Task Registers_active_pass_when_quota_available()
    {
        var store = new FakeStore(activeCount: 3, addResult: true);
        var useCase = new RegisterMonthlyPassUseCase(store, new FixedQuota(5), TimeProvider.System);

        var dto = await useCase.ExecuteAsync(new RegisterMonthlyPassCommand(3, 7, 11, "51F-123.45", Months: 2));

        Assert.Equal(MonthlyPassStatus.Active.ToString(), dto.Status);
        Assert.Equal("51F-123.45", dto.PlateNumber);
        Assert.True(store.TryAddCalled);
        Assert.Equal(5, store.CapturedQuota);
        Assert.Equal(dto.ValidFrom.AddMonths(2), dto.ValidTo);
    }

    [Fact]
    public async Task Rejected_when_active_subscriptions_reach_quota()
    {
        var store = new FakeStore(activeCount: 3, addResult: true);
        var useCase = new RegisterMonthlyPassUseCase(store, new FixedQuota(3), TimeProvider.System);

        var ex = await Assert.ThrowsAsync<ValidationException>(
            () => useCase.ExecuteAsync(new RegisterMonthlyPassCommand(3, 7, 11, "51F-123.45")));

        Assert.Contains("SUBSCRIBER_QUOTA_FULL", ex.Message);
        Assert.False(store.TryAddCalled); // không chèn khi đã biết hết hạn mức
    }

    [Fact]
    public async Task Losing_concurrent_race_is_reported_as_quota_full()
    {
        var store = new FakeStore(activeCount: 2, addResult: false); // advisory lock check thấy đầy
        var useCase = new RegisterMonthlyPassUseCase(store, new FixedQuota(3), TimeProvider.System);

        var ex = await Assert.ThrowsAsync<ValidationException>(
            () => useCase.ExecuteAsync(new RegisterMonthlyPassCommand(3, 7, 11, "51F-123.45")));

        Assert.Contains("SUBSCRIBER_QUOTA_FULL", ex.Message);
        Assert.Contains("đồng thời", ex.Message);
    }

    [Fact]
    public async Task Lot_without_capacity_config_is_unrestricted()
    {
        var store = new FakeStore(activeCount: 99, addResult: true);
        var useCase = new RegisterMonthlyPassUseCase(store, new FixedQuota(null), TimeProvider.System);

        var dto = await useCase.ExecuteAsync(new RegisterMonthlyPassCommand(3, 7, 11, "51F-123.45"));

        Assert.Equal(MonthlyPassStatus.Active.ToString(), dto.Status);
        Assert.True(store.TryAddCalled);
        Assert.Equal(int.MaxValue, store.CapturedQuota); // chưa cấu hình Q → không giới hạn (đưa qua bằng ngân sách vô hạn)
    }

    [Theory]
    [InlineData(0)]
    [InlineData(25)]
    public async Task Invalid_months_is_rejected(int months)
    {
        var store = new FakeStore(activeCount: 0, addResult: true);
        var useCase = new RegisterMonthlyPassUseCase(store, new FixedQuota(5), TimeProvider.System);

        await Assert.ThrowsAsync<ValidationException>(
            () => useCase.ExecuteAsync(new RegisterMonthlyPassCommand(3, 7, 11, "51F-123.45", Months: months)));
    }

    [Fact]
    public void Infrastructure_DI_wires_typed_http_client_with_base_address_for_quota_provider()
    {
        var config = new Microsoft.Extensions.Configuration.ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:ServiceDb"] = "Host=localhost;Port=5432;Database=pm_booking_test;Username=postgres;Password=postgres",
                ["Services:GateService:BaseUrl"] = "http://gate-internal:5107",
                ["QrToken:Secret"] = "test-secret-key-for-di-verification-32chars"
            })
            .Build();

        var services = new Microsoft.Extensions.DependencyInjection.ServiceCollection();
        services.AddLogging();
        services.AddSingleton(TimeProvider.System);
        BookingService.Application.DependencyInjection.AddBookingApplication(services);
        BookingService.Infrastructure.DependencyInjection.AddBookingInfrastructure(services, config);

        using var provider = services.BuildServiceProvider();
        using var scope = provider.CreateScope();
        var quotaProvider = scope.ServiceProvider.GetRequiredService<ILotSubscriberQuotaProvider>();
        var httpField = quotaProvider.GetType()
            .GetFields(System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic)
            .Single(f => f.FieldType == typeof(HttpClient));
        var httpClient = (HttpClient)httpField.GetValue(quotaProvider)!;

        Assert.NotNull(httpClient.BaseAddress);
        Assert.Equal("http://gate-internal:5107/", httpClient.BaseAddress!.ToString());
    }

    private sealed class FakeStore(int activeCount, bool addResult) : IMonthlyPassRegistrationStore
    {
        public bool TryAddCalled { get; private set; }
        public int? CapturedQuota { get; private set; }

        public Task<int> CountActiveAsync(int parkingLotId, CancellationToken cancellationToken = default)
            => Task.FromResult(activeCount);

        public Task<bool> TryAddActiveWithinQuotaAsync(MonthlyPass pass, int subscriberQuota, CancellationToken cancellationToken = default)
        {
            TryAddCalled = true;
            CapturedQuota = subscriberQuota;
            return Task.FromResult(addResult);
        }
    }

    private sealed class FixedQuota(int? quota) : ILotSubscriberQuotaProvider
    {
        public Task<int?> GetSubscriberQuotaAsync(int parkingLotId, CancellationToken cancellationToken = default)
            => Task.FromResult(quota);
    }
}