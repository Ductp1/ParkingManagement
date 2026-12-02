using System.Net;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NotificationService.Application.Features.Dispatcher;
using NotificationService.Infrastructure;

namespace NotificationService.Test;

/// <summary>Tra email người nhận: đúng endpoint nội bộ của UserService và kèm khóa cấu hình.</summary>
public class UserServiceDirectoryTests
{
    private sealed class Capture : HttpMessageHandler
    {
        public HttpRequestMessage? Request { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Request = request;
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("""{"id":5,"email":"a@it.test","phoneNumber":null}""", System.Text.Encoding.UTF8, "application/json"),
            });
        }
    }

    [Fact]
    public async Task Email_lookup_calls_internal_contact_endpoint_with_service_key()
    {
        var capture = new Capture();
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:ServiceDb"] = "Host=localhost;Database=unused;Username=u;Password=p",
            ["Services:UserService:ApiKey"] = "it-notification-key-0123456789abcdef",
        }).Build();
        var services = new ServiceCollection().AddLogging();
        services.AddNotificationInfrastructure(configuration);
        services.ConfigureHttpClientDefaults(b => b.ConfigurePrimaryHttpMessageHandler(() => capture));
        await using var provider = services.BuildServiceProvider();
        await using var scope = provider.CreateAsyncScope();

        var email = await scope.ServiceProvider.GetRequiredService<IUserDirectory>().GetEmailAsync(5);

        Assert.Equal("a@it.test", email);
        Assert.Equal("/api/v1/internal/users/5/contact", capture.Request!.RequestUri!.AbsolutePath);
        Assert.Equal("Bearer it-notification-key-0123456789abcdef", capture.Request.Headers.Authorization!.ToString());
    }
}
