using ParkingManagement.SharedKernel.Enums;

namespace NotificationService.Application.Features.Templates;

/// <summary>1 mẫu đang bật, để Admin chọn khi soạn thông báo.</summary>
public sealed record NotificationTemplateDto(string Key, NotificationChannel Channel, string Language, string Title, string Body);

public interface ITemplateCatalog
{
    /// <summary>Mẫu đang bật, sắp theo mã, kênh, ngôn ngữ.</summary>
    Task<IReadOnlyList<NotificationTemplateDto>> ListActiveAsync(CancellationToken cancellationToken = default);
}
