using System.Reflection;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Infrastructure;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using ParkingManagement.ServiceDefaults;
using ParkingService.API.Controllers;

namespace ParkingService.Test;

/// <summary>
/// US-055: ParkingService bật JWT (RS256, public key của UserService) để controller admin dùng policy RequireAdmin.
/// Endpoint hiện có của US-053/US-054 phải giữ nguyên, không yêu cầu token (tương thích ngược).
/// </summary>
public class JwtAuthenticationSetupTests
{
    private static readonly string KeyPath = Path.Combine(AppContext.BaseDirectory, "Keys", "public.key");

    [Fact]
    public void PublicKey_IsCopiedWithApi_AndIsRsa2048OrMore()
    {
        Assert.True(File.Exists(KeyPath), $"Thiếu {KeyPath}");
        using var rsa = RSA.Create();
        rsa.ImportFromPem(File.ReadAllText(KeyPath));
        Assert.True(rsa.KeySize >= 2048);
    }

    [Fact]
    public async Task AddJwtAuth_WithServiceKey_RegistersBearerSchemeAndRequireAdminPolicy()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddJwtAuth(KeyPath);
        await using var provider = services.BuildServiceProvider();

        var schemes = provider.GetRequiredService<IAuthenticationSchemeProvider>();
        var defaultScheme = await schemes.GetDefaultAuthenticateSchemeAsync();
        Assert.Equal(JwtBearerDefaults.AuthenticationScheme, defaultScheme?.Name);

        var policy = await provider.GetRequiredService<IAuthorizationPolicyProvider>().GetPolicyAsync("RequireAdmin");
        Assert.NotNull(policy);
        var roles = Assert.Single(policy.Requirements.OfType<RolesAuthorizationRequirement>());
        Assert.Equal(["Admin"], roles.AllowedRoles);
    }

    [Fact]
    public void LotBrowsingControllers_StayPublic_AfterTv5Tv6SecurityFix()
    {
        // Endpoint DUYỆT bãi cho tài xế/khách vẫn ẩn danh (US-053/US-054): xem bãi, cấu trúc,
        // trạng thái slot, closures, heartbeat riêng, tích hợp, thay đổi vật lý, chế tài.
        Type[] publicControllers =
        [
            typeof(ParkingLotsController),
            typeof(ParkingLotStructureController),
            typeof(SlotStatesController),
            typeof(LotClosuresController),
            typeof(LotHeartbeatController),
            typeof(LotIntegrationsController),
            typeof(LotPhysicalChangesController),
            typeof(LotSanctionStatusController),
        ];

        foreach (var controller in publicControllers)
        {
            Assert.Null(controller.GetCustomAttribute<AuthorizeAttribute>(inherit: true));
            var protectedActions = controller.GetMethods(BindingFlags.Instance | BindingFlags.Public | BindingFlags.DeclaredOnly)
                .Where(m => m.GetCustomAttribute<AuthorizeAttribute>(inherit: true) is not null)
                .Select(m => m.Name);
            Assert.Empty(protectedActions);
        }
    }

    [Fact]
    public void LotManagementControllers_RequireAuthentication_AfterTv5Tv6SecurityFix()
    {
        // Fix TV5/TV6 (SEC): LotOperations, LotCapacity, LotOperatingHours yêu cầu đăng nhập.
        foreach (var controller in new[] { typeof(LotOperationsController), typeof(LotCapacityController), typeof(LotOperatingHoursController) })
            Assert.NotNull(controller.GetCustomAttribute<AuthorizeAttribute>(inherit: true));

        // Ngoại lệ nội bộ service-to-service: BookingService/GateService pull operations-status không token.
        var operationalStatus = typeof(LotOperationsController).GetMethod(nameof(LotOperationsController.OperationalStatus));
        Assert.NotNull(operationalStatus);
        Assert.NotNull(operationalStatus.GetCustomAttribute<AllowAnonymousAttribute>(inherit: true));

        // LotDetails: GET công khai (amenities/photos/attributes/catalog cho tài xế),
        // mọi action GHI yêu cầu [Authorize].
        var details = typeof(LotDetailsController);
        Assert.Null(details.GetCustomAttribute<AuthorizeAttribute>(inherit: true));
        string[] writeActions =
        [
            nameof(LotDetailsController.UpdateAmenities), nameof(LotDetailsController.AddAmenity),
            nameof(LotDetailsController.DeleteAmenity), nameof(LotDetailsController.AddPhoto),
            nameof(LotDetailsController.UpdatePhoto), nameof(LotDetailsController.SetCover),
            nameof(LotDetailsController.ReorderPhotos), nameof(LotDetailsController.DeletePhoto),
            nameof(LotDetailsController.UpdateAttributes),
        ];
        foreach (var actionName in writeActions)
        {
            var method = details.GetMethod(actionName);
            Assert.NotNull(method);
            Assert.NotNull(method.GetCustomAttribute<AuthorizeAttribute>(inherit: true));
        }

        // GET của LotDetails vẫn công khai.
        string[] readActions = [nameof(LotDetailsController.GetCatalog), nameof(LotDetailsController.GetAmenities),
            nameof(LotDetailsController.GetPhotos), nameof(LotDetailsController.GetAttributes)];
        foreach (var actionName in readActions)
        {
            var method = details.GetMethod(actionName);
            Assert.NotNull(method);
            Assert.Null(method.GetCustomAttribute<AuthorizeAttribute>(inherit: true));
        }
    }

    [Fact]
    public void KybApplicationsController_RequiresAuthorization()
    {
        var controller = typeof(KybApplicationsController);
        Assert.NotNull(controller.GetCustomAttribute<AuthorizeAttribute>(inherit: true));
    }

    [Fact]
    public void FloorLayoutsController_GetLayoutIsPublic_AndMutatingActionsRequireAuthorization()
    {
        var controller = typeof(FloorLayoutsController);
        Assert.Null(controller.GetCustomAttribute<AuthorizeAttribute>(inherit: true));

        // Public SVG renderer endpoint for guest drivers and gate kiosks
        var getLayoutMethod = controller.GetMethod(nameof(FloorLayoutsController.GetLayout));
        Assert.NotNull(getLayoutMethod);
        Assert.NotNull(getLayoutMethod.GetCustomAttribute<AllowAnonymousAttribute>());

        // Owner/Admin editor endpoints require authorization
        string[] protectedActionNames = [
            nameof(FloorLayoutsController.GetDraft),
            nameof(FloorLayoutsController.SaveDraft),
            nameof(FloorLayoutsController.Publish),
            nameof(FloorLayoutsController.GetVersions),
            nameof(FloorLayoutsController.GetVersionByNo)
        ];

        foreach (var actionName in protectedActionNames)
        {
            var method = controller.GetMethod(actionName);
            Assert.NotNull(method);
            Assert.NotNull(method.GetCustomAttribute<AuthorizeAttribute>(inherit: true));
        }
    }
}
