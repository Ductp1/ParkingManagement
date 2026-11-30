using PaymentService.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using ParkingManagement.ServiceDefaults.Messaging;
using ParkingManagement.SharedKernel.Domain;

namespace PaymentService.Test;

public sealed class OutboxPostgresFactAttribute : FactAttribute
{
    public OutboxPostgresFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("TV1_TEST_DB")))
            Skip = "Cần TV1_TEST_DB; test tạo và dọn database pm_outbox_<guid> riêng.";
    }
}

public sealed class OutboxPostgresTests
{
    /// <summary>Chạy migration thật: thiếu cột NextAttemptAtUtc thì dispatcher lỗi 42703 và không sự kiện nào được gửi.</summary>
    [OutboxPostgresFact]
    public async Task Migrated_database_lets_dispatcher_schedule_a_retry_then_send()
    {
        var connection = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable("TV1_TEST_DB"))
            { Database = "pm_outbox_" + Guid.NewGuid().ToString("N") }.ConnectionString;
        var transport = new Transport { Fail = true };
        using var services = new ServiceCollection().AddDbContext<PaymentDbContext>(o => o.UseNpgsql(connection))
            .AddSingleton<IOutboxTransport>(transport).BuildServiceProvider();
        var dispatcher = new OutboxDispatcher<PaymentDbContext>(services.GetRequiredService<IServiceScopeFactory>(),
            new ConfigurationBuilder().Build(), NullLogger<OutboxDispatcher<PaymentDbContext>>.Instance, TimeProvider.System);
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PaymentDbContext>();
        try
        {
            await db.Database.MigrateAsync();
            var message = new OutboxMessage { EventType = "PaymentSucceeded", PayloadJson = "{}" };
            db.Add(message);
            await db.SaveChangesAsync();

            await dispatcher.DispatchOneAsync(default);
            await db.Entry(message).ReloadAsync();
            Assert.Null(message.ProcessedAtUtc);
            Assert.NotNull(message.NextAttemptAtUtc);

            transport.Fail = false;
            message.NextAttemptAtUtc = DateTime.UtcNow.AddSeconds(-1);
            await db.SaveChangesAsync();
            await dispatcher.DispatchOneAsync(default);
            await db.Entry(message).ReloadAsync();
            Assert.NotNull(message.ProcessedAtUtc);
            Assert.Null(message.NextAttemptAtUtc);
        }
        finally { await db.Database.EnsureDeletedAsync(); }
    }

    private sealed class Transport : IOutboxTransport
    {
        public bool Fail;
        public Task DeliverAsync(OutboxMessage message, CancellationToken ct)
            => Fail ? throw new HttpRequestException("broker down") : Task.CompletedTask;
    }
}
