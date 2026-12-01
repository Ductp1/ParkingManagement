using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Enums;
using SupportService.API.Controllers;
using SupportService.Application.DTOs;
using SupportService.Application.Features;
using SupportService.Application.Interfaces;

namespace SupportService.Test;

/// <summary>
/// US-088: các endpoint khiếu nại phải đăng nhập đúng vai trò và lấy userId / ownerProfileId từ JWT,
/// không tin giá trị client gửi lên (chống IDOR).
/// </summary>
public sealed class ComplaintsControllerAuthTests
{
    [Theory]
    [InlineData(nameof(ComplaintsController.Create), "RequireDriver")]
    [InlineData(nameof(ComplaintsController.ListMine), "RequireDriver")]
    [InlineData(nameof(ComplaintsController.GetMine), "RequireDriver")]
    [InlineData(nameof(ComplaintsController.ListForOwner), "RequireOwner")]
    public void Endpoint_requires_role_policy(string action, string policy)
    {
        var method = typeof(ComplaintsController).GetMethod(action)!;
        var attribute = method.GetCustomAttribute<AuthorizeAttribute>();
        Assert.NotNull(attribute);
        Assert.Equal(policy, attribute.Policy);
        Assert.Null(method.GetCustomAttribute<AllowAnonymousAttribute>());
    }

    [Fact]
    public void Every_complaint_endpoint_is_authorized()
    {
        var actions = typeof(ComplaintsController).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute>().Any());
        Assert.All(actions, m => Assert.NotNull(m.GetCustomAttribute<AuthorizeAttribute>()));
    }

    [Fact]
    public async Task Create_uses_user_from_token_not_body()
    {
        var service = new RecordingComplaintService();
        var controller = Controller(service, new StubUser(userId: 7));

        var result = await controller.Create(new CreateComplaintRequestDto(UserId: 999, "BK-0001", ComplaintCategory.SlotOccupied,
            "Có xe khác đỗ vào chỗ của tôi"), CancellationToken.None);

        Assert.IsType<CreatedAtActionResult>(result.Result);
        Assert.Equal(7, service.CreatedFor?.UserId);
    }

    [Fact]
    public async Task ListMine_and_GetMine_use_user_from_token()
    {
        var service = new RecordingComplaintService();
        var controller = Controller(service, new StubUser(userId: 7));

        await controller.ListMine(CancellationToken.None);
        await controller.GetMine("CP-0001", CancellationToken.None);

        Assert.Equal(7, service.ListedFor);
        Assert.Equal(("CP-0001", 7), service.FetchedFor);
    }

    [Fact]
    public async Task Driver_endpoints_return_401_without_user_claim()
    {
        var service = new RecordingComplaintService();
        var controller = Controller(service, new StubUser(userId: null));

        Assert.IsType<UnauthorizedResult>((await controller.Create(
            new CreateComplaintRequestDto(5, "BK-0001", ComplaintCategory.SlotOccupied, "Mô tả đủ dài"), CancellationToken.None)).Result);
        Assert.IsType<UnauthorizedResult>((await controller.ListMine(CancellationToken.None)).Result);
        Assert.IsType<UnauthorizedResult>((await controller.GetMine("CP-0001", CancellationToken.None)).Result);
        Assert.Null(service.CreatedFor);
        Assert.Null(service.ListedFor);
        Assert.Null(service.FetchedFor);
    }

    [Fact]
    public async Task ListForOwner_uses_owner_profile_from_token()
    {
        var owners = new RecordingOwnerList();
        var controller = Controller(new RecordingComplaintService(), new StubUser(userId: 3, ownerProfileId: 42), owners);

        await controller.ListForOwner(ComplaintStatus.AwaitingOwner, CancellationToken.None);

        Assert.Equal((42, ComplaintStatus.AwaitingOwner), owners.ListedFor);
    }

    [Fact]
    public async Task ListForOwner_returns_403_without_owner_profile_claim()
    {
        var owners = new RecordingOwnerList();
        var controller = Controller(new RecordingComplaintService(), new StubUser(userId: 3), owners);

        var result = await controller.ListForOwner(null, CancellationToken.None);

        Assert.Equal(403, Assert.IsType<ObjectResult>(result.Result).StatusCode);
        Assert.Null(owners.ListedFor);
    }

    private static ComplaintsController Controller(IComplaintService service, ICurrentUser user, IListOwnerComplaintsUseCase? owners = null)
        => new(owners ?? new RecordingOwnerList(), service, null!, null!, null!, user);

    private sealed class StubUser(int? userId, int? ownerProfileId = null) : ICurrentUser
    {
        public int? UserId => userId;
        public string? Email => null;
        public IReadOnlyList<string> Roles => [];
        public int? OwnerProfileId => ownerProfileId;
        public bool IsAuthenticated => userId is not null;
    }

    private sealed class RecordingComplaintService : IComplaintService
    {
        public CreateComplaintRequestDto? CreatedFor { get; private set; }
        public int? ListedFor { get; private set; }
        public (string Code, int UserId)? FetchedFor { get; private set; }

        public Task<ComplaintDetailDto> CreateAsync(CreateComplaintRequestDto request, CancellationToken cancellationToken = default)
        {
            CreatedFor = request;
            return Task.FromResult(Detail("CP-0001"));
        }

        public Task<ComplaintDetailDto> GetForUserAsync(string code, int userId, CancellationToken cancellationToken = default)
        {
            FetchedFor = (code, userId);
            return Task.FromResult(Detail(code));
        }

        public Task<IReadOnlyList<ComplaintSummaryDto>> ListForUserAsync(int userId, CancellationToken cancellationToken = default)
        {
            ListedFor = userId;
            return Task.FromResult<IReadOnlyList<ComplaintSummaryDto>>([]);
        }

        private static ComplaintDetailDto Detail(string code) => new(1, code, "Open", "SlotOccupied", "High", "Support", "BK-0001", 1,
            "Mô tả", [], null, null, null, null, null, DateTime.UtcNow, null, []);
    }

    private sealed class RecordingOwnerList : IListOwnerComplaintsUseCase
    {
        public (int OwnerProfileId, ComplaintStatus? Status)? ListedFor { get; private set; }

        public Task<IReadOnlyList<ComplaintDto>> ExecuteAsync(int ownerProfileId, ComplaintStatus? status, CancellationToken cancellationToken = default)
        {
            ListedFor = (ownerProfileId, status);
            return Task.FromResult<IReadOnlyList<ComplaintDto>>([]);
        }
    }
}
