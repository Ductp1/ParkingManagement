using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ParkingManagement.ServiceDefaults.Security;
using UserService.Application.Features.Users;

namespace UserService.API.Controllers;

public sealed record UserContactDto(int Id, string? Email, string? PhoneNumber);

/// <summary>
/// Liên hệ người nhận cho NotificationService (service-to-service). Xác thực bằng khóa nội bộ, không dùng JWT người dùng
/// vì kênh Email/SMS còn gửi ở nền (retry), và chỉ trả đúng phần cần để gửi. Gateway không định tuyến /api/v1/internal.
/// </summary>
[ApiController]
[AllowAnonymous]
[Route("api/v1/internal/users")]
public sealed class InternalContactsController(IGetUserByIdUseCase getUserById, InternalApiKeyAuthenticator keys) : ControllerBase
{
    [HttpGet("{id:int}/contact")]
    public async Task<ActionResult<UserContactDto>> Contact(int id, CancellationToken cancellationToken)
    {
        keys.Require(Request.Headers.Authorization, "NotificationService");
        var user = await getUserById.ExecuteAsync(id, cancellationToken);
        return Ok(new UserContactDto(user.Id, user.Email, user.PhoneNumber));
    }
}
