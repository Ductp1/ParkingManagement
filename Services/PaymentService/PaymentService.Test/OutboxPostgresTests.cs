using System.Text.Json;
using PaymentService.Application.Features.Refunds;
using PaymentService.Domain.Entities;
using PaymentService.Infrastructure.Integrations;
using PaymentService.Infrastructure.Persistence;
using PaymentService.Infrastructure.Persistence.Repositories;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using ParkingManagement.ServiceDefaults.Messaging;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Domain;
using ParkingManagement.SharedKernel.Enums;
using ParkingManagement.SharedKernel.Exceptions;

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

    [OutboxPostgresFact]
    public async Task BookingCancelled_delivered_twice_with_same_eventId_refunds_only_once()
    {
        var connection = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable("TV1_TEST_DB"))
            { Database = "pm_inbox_" + Guid.NewGuid().ToString("N") }.ConnectionString;

        using var services = new ServiceCollection()
            .AddDbContext<PaymentDbContext>(o => o.UseNpgsql(connection))
            .BuildServiceProvider();

        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PaymentDbContext>();
        try
        {
            await db.Database.MigrateAsync();
            var payment = new Payment
            {
                Code = "PM-INBOX-1",
                BookingId = 777,
                BookingCode = "BK-0777",
                UserId = 5,
                ParkingLotId = 1,
                OwnerProfileId = 2,
                Method = PaymentMethod.Vnpay,
                Status = PaymentStatus.Succeeded,
                Amount = 100_000m,
                IdempotencyKey = "k-inbox-1",
                PaidAtUtc = DateTime.UtcNow
            };
            db.Payments.Add(payment);
            await db.SaveChangesAsync();

            var repo = new BookingCancelledRefundRepository(db);
            var useCase = new ProcessBookingCancelledRefundUseCase(repo, TimeProvider.System);
            var handler = new PaymentIntegrationEventHandler(useCase, NullLogger<PaymentIntegrationEventHandler>.Instance);

            var eventId = Guid.NewGuid();
            var payload = JsonSerializer.SerializeToElement(new BookingCancelled(
                777, "BK-0777", 5, 1, 2, "Bãi A", DateTime.UtcNow.AddHours(2), 100_000m, "Khách hủy"));
            var envelope = new IntegrationEventEnvelope(eventId, nameof(BookingCancelled), DateTime.UtcNow, payload);

            Assert.True(await db.ApplyOnceAsync(eventId, ct => handler.HandleAsync(envelope, ct), default));
            Assert.False(await db.ApplyOnceAsync(eventId, ct => handler.HandleAsync(envelope, ct), default));

            Assert.Single(await db.Refunds.Where(r => r.PaymentId == payment.Id).ToListAsync());
            var refreshed = await db.Payments.AsNoTracking().FirstAsync(p => p.Id == payment.Id);
            Assert.Equal(100_000m, refreshed.RefundedAmount);
            Assert.Equal(PaymentStatus.Refunded, refreshed.Status);
        }
        finally { await db.Database.EnsureDeletedAsync(); }
    }

    [OutboxPostgresFact]
    public async Task Concurrent_refunds_on_same_payment_reject_second_writer_with_conflict()
    {
        var connection = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable("TV1_TEST_DB"))
            { Database = "pm_conc_" + Guid.NewGuid().ToString("N") }.ConnectionString;

        using var services = new ServiceCollection()
            .AddDbContext<PaymentDbContext>(o => o.UseNpgsql(connection))
            .BuildServiceProvider();

        using var setupScope = services.CreateScope();
        var setupDb = setupScope.ServiceProvider.GetRequiredService<PaymentDbContext>();
        try
        {
            await setupDb.Database.MigrateAsync();
            var seedPayment = new Payment
            {
                Code = "PM-CONC-1",
                BookingId = 888,
                BookingCode = "BK-0888",
                UserId = 5,
                ParkingLotId = 1,
                OwnerProfileId = 2,
                Method = PaymentMethod.Vnpay,
                Status = PaymentStatus.Succeeded,
                Amount = 100_000m,
                IdempotencyKey = "k-conc-1",
                PaidAtUtc = DateTime.UtcNow
            };
            setupDb.Payments.Add(seedPayment);
            await setupDb.SaveChangesAsync();

            using var scope1 = services.CreateScope();
            using var scope2 = services.CreateScope();
            var db1 = scope1.ServiceProvider.GetRequiredService<PaymentDbContext>();
            var db2 = scope2.ServiceProvider.GetRequiredService<PaymentDbContext>();

            var p1 = await db1.Payments.FirstAsync(p => p.Id == seedPayment.Id);
            var p2 = await db2.Payments.FirstAsync(p => p.Id == seedPayment.Id);

            p1.RefundedAmount += 50_000m;
            p1.Status = PaymentStatus.PartiallyRefunded;
            await new RefundRepository(db1).SaveAutoRefundTransactionAsync(
                p1,
                new Refund { PaymentId = p1.Id, Amount = 50_000m, Reason = RefundReason.LotFault, Status = RefundStatus.Completed },
                null,
                default);

            p2.RefundedAmount += 50_000m;
            p2.Status = PaymentStatus.PartiallyRefunded;
            await Assert.ThrowsAsync<ConflictException>(() =>
                new RefundRepository(db2).SaveAutoRefundTransactionAsync(
                    p2,
                    new Refund { PaymentId = p2.Id, Amount = 50_000m, Reason = RefundReason.LotFault, Status = RefundStatus.Completed },
                    null,
                    default));

            var totalRefunds = await setupDb.Refunds.CountAsync(r => r.PaymentId == seedPayment.Id);
            Assert.Equal(1, totalRefunds);
        }
        finally { await setupDb.Database.EnsureDeletedAsync(); }
    }

    private sealed class Transport : IOutboxTransport
    {
        public bool Fail;
        public Task DeliverAsync(OutboxMessage message, CancellationToken ct)
            => Fail ? throw new HttpRequestException("broker down") : Task.CompletedTask;
    }
}
