using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using ParkingManagement.ServiceDefaults.Security;
using ParkingManagement.SharedKernel.Exceptions;
using UserService.API.Controllers;
using UserService.Application.Features.Users;

namespace ParkingManagement.IntegrationTests.PerService;

/// <summary>Liên hệ người nhận cho kênh Email/SMS: chỉ NotificationService (khóa nội bộ) đọc được, và chỉ phần liên hệ.</summary>
public class InternalContactsTests
{
    private const string NotificationKey = "it-notification-key-0123456789abcdef";
    private const string GateKey = "it-gate-service-key-0123456789abcdef";

    private sealed class FakeGetUser : IGetUserByIdUseCase
    {
        public Task<UserDto> ExecuteAsync(int id, CancellationToken cancellationToken = default)
            => Task.FromResult(new UserDto(id, "Tên", "a@it.test", "0900000000", "Active", "None", [],
                new OwnerProfileDto(1, "DN", null, "Bank", "123456")));
    }

    private static InternalContactsController Controller(string? bearer)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["InternalEvents:ApiKeys:NotificationService"] = NotificationKey,
            ["InternalEvents:ApiKeys:GateService"] = GateKey,
        }).Build();
        var http = new DefaultHttpContext();
        if (bearer is not null) http.Request.Headers.Authorization = $"Bearer {bearer}";
        return new InternalContactsController(new FakeGetUser(), new InternalApiKeyAuthenticator(configuration))
        {
            ControllerContext = new ControllerContext { HttpContext = http },
        };
    }

    [Fact]
    public async Task Contact_is_only_for_notification_service()
    {
        await Assert.ThrowsAsync<AuthenticationException>(() => Controller(null).Contact(5, default));
        await Assert.ThrowsAsync<ForbiddenException>(() => Controller(GateKey).Contact(5, default));

        var result = await Controller(NotificationKey).Contact(5, default);

        Assert.Equal(new UserContactDto(5, "a@it.test", "0900000000"), Assert.IsType<OkObjectResult>(result.Result).Value);
    }
}
