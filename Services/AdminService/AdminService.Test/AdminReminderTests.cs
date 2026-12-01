using AdminService.Application.Features.Notifications;
using AdminService.Domain.Entities;
using ParkingManagement.SharedKernel.Exceptions;

namespace AdminService.Test;

public class AdminReminderTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 1, 3, 0, 0, TimeSpan.Zero);

    private sealed class Clock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Store : IAdminReminderStore
    {
        public List<AuditLog> Logs { get; } = [];
        public List<AuditLog> Reminders { get; } = [];
        public List<ExpiringLotContract> Contracts { get; } = [];

        public Task<IReadOnlyList<ExpiringLotContract>> ListExpiringContractsAsync(DateOnly from, DateOnly to, CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyList<ExpiringLotContract>>(Contracts.Where(c => c.EffectiveTo >= from && c.EffectiveTo <= to).ToList());
        public Task<IReadOnlyList<AuditLog>> ListKybLogsAsync(DateTime sinceUtc, CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyList<AuditLog>>(Logs);
        public Task<bool> WasRemindedAsync(string action, string entityId, string key, CancellationToken cancellationToken)
            => Task.FromResult(Reminders.Any(r => r.Action == action && r.EntityId == entityId && r.Reason == key));
        public Task AddAsync(AuditLog reminder, CancellationToken cancellationToken)
        {
            Reminders.Add(reminder);
            return Task.CompletedTask;
        }
    }

    private static AuditLog Kyb(string entityId, string json, int minutesAgo) => AuditLog.FromIntegrationEvent("ParkingService", 1, null,
        "KybApplication.X", "KybApplication", entityId, null, json, null, null, Now.UtcDateTime.AddMinutes(-minutesAgo));

    [Fact]
    public async Task Reminds_once_for_due_surveys_and_expiring_contracts_only()
    {
        var store = new Store();
        const string due = "{\"status\":\"UnderReview\",\"fieldSurveyAtUtc\":\"2026-11-30T02:00:00Z\",\"fieldSurveyCompletedAtUtc\":null}";
        store.Logs.Add(Kyb("7", due, 60));
        store.Logs.Add(Kyb("8", due, 60));
        store.Logs.Add(Kyb("8", "{\"status\":\"Approved\",\"fieldSurveyAtUtc\":\"2026-11-30T02:00:00Z\"}", 5));   // đã xong → bỏ
        store.Logs.Add(Kyb("9", "{\"status\":\"UnderReview\",\"fieldSurveyAtUtc\":\"2026-12-05T02:00:00Z\"}", 5)); // chưa tới giờ
        store.Contracts.Add(new(3, 7, "HD-SP-2026-0003", "Bãi Mẫu", new DateOnly(2026, 12, 20)));
        store.Contracts.Add(new(4, 11, "HD-SP-2026-0004", "Bãi Xa", new DateOnly(2027, 6, 1)));
        var notifications = new FakeNotificationClient();
        var useCase = new RaiseAdminRemindersUseCase(store, TestAdminAlerts.Create(notifications, 1), new Clock());

        Assert.Equal(2, await useCase.ExecuteAsync());
        Assert.Equal(0, await useCase.ExecuteAsync());
        Assert.Equal(["LOT_CONTRACT_EXPIRING", "KYB_FIELD_SURVEY_DUE"], notifications.Sent.Select(n => n.TemplateKey));
    }

    [Fact]
    public async Task Failed_delivery_is_retried_next_round()
    {
        var store = new Store();
        store.Contracts.Add(new(3, 7, "HD-SP-2026-0003", "Bãi Mẫu", new DateOnly(2026, 12, 20)));
        var notifications = new FakeNotificationClient { Failure = new DependencyUnavailableException("down") };
        var useCase = new RaiseAdminRemindersUseCase(store, TestAdminAlerts.Create(notifications, 1), new Clock());

        Assert.Equal(0, await useCase.ExecuteAsync());
        notifications.Failure = null;
        Assert.Equal(1, await useCase.ExecuteAsync());
    }
}
