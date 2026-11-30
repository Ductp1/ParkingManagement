using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using ParkingManagement.SharedKernel.Contracts;
using ParkingService.API.Controllers;
using ParkingService.Application.Features.Kyb;

namespace ParkingService.Test;

/// <summary>
/// Chủ bãi lấy từ token; ?ownerProfileId= của client chỉ có hiệu lực với Admin.
/// Trước đây tài khoản không phải chủ bãi (vd tài xế) truyền ownerProfileId là đọc được giấy tờ KYB của chủ bãi khác.
/// </summary>
public class KybControllerOwnerScopeTests
{
    private static KybApplicationsController Controller(ICurrentUser user, IGetKybDocumentFileUseCase? files = null) =>
        new(null!, null!, null!, null!, files ?? null!, user)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() },
        };

    [Fact]
    public async Task Driver_passing_another_owners_id_is_forbidden()
    {
        var result = await Controller(new User(["Driver"], null)).GetDocument(10, "doc.pdf", ownerProfileId: 9, CancellationToken.None);
        Assert.IsType<ForbidResult>(result);
    }

    [Fact]
    public async Task Owner_query_parameter_is_ignored_in_favour_of_the_token()
    {
        var files = new RecordingFiles();
        await Controller(new User(["LotOwner"], 3), files).GetDocument(10, "doc.pdf", ownerProfileId: 9, CancellationToken.None);
        Assert.Equal((3, false), files.Last);
    }

    [Fact]
    public async Task Admin_may_name_the_owner()
    {
        var files = new RecordingFiles();
        await Controller(new User(["Admin"], null), files).GetDocument(10, "doc.pdf", ownerProfileId: 9, CancellationToken.None);
        Assert.Equal((9, true), files.Last);
    }

    [Fact]
    public async Task Upload_without_document_type_is_rejected()
    {
        var file = new FormFile(new MemoryStream([1, 2, 3]), 0, 3, "file", "license.pdf");
        var result = await Controller(new User(["LotOwner"], 3)).UploadDocument(10, file, documentType: null, ownerProfileId: null, CancellationToken.None);
        var bad = Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Contains("documentType", ((ProblemDetails)bad.Value!).Detail);
    }

    private sealed record User(IReadOnlyList<string> Roles, int? OwnerProfileId) : ICurrentUser
    {
        public int? UserId => 1;
        public string? Email => null;
        public bool IsAuthenticated => true;
    }

    private sealed class RecordingFiles : IGetKybDocumentFileUseCase
    {
        public (int?, bool) Last { get; private set; }

        public Task<KybDocumentFileContent> ExecuteAsync(int lotId, string fileId, int? ownerProfileId, bool isAdmin = false,
            CancellationToken cancellationToken = default)
        {
            Last = (ownerProfileId, isAdmin);
            return Task.FromResult(new KybDocumentFileContent([1], "application/pdf", "doc.pdf"));
        }
    }
}
