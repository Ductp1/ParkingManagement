using AdminService.Application.Features.Notifications;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace AdminService.Infrastructure.Jobs;

/// <summary>Chạy IRaiseAdminRemindersUseCase mỗi giờ; tắt bằng "Notifications:Reminders:Enabled": false.</summary>
public sealed class AdminReminderJob(IServiceScopeFactory scopeFactory, ILogger<AdminReminderJob> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        try
        {
            do
            {
                try
                {
                    await using var scope = scopeFactory.CreateAsyncScope();
                    await scope.ServiceProvider.GetRequiredService<IRaiseAdminRemindersUseCase>().ExecuteAsync(stoppingToken);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    logger.LogError(ex, "AdminReminderJob lỗi, lượt sau chạy lại.");
                }
            }
            while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException)
        {
            // Đang tắt ứng dụng.
        }
    }
}
