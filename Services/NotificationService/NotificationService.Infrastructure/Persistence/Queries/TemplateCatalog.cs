using Microsoft.EntityFrameworkCore;
using NotificationService.Application.Features.Templates;

namespace NotificationService.Infrastructure.Persistence.Queries;

public sealed class TemplateCatalog(NotificationDbContext db) : ITemplateCatalog
{
    public async Task<IReadOnlyList<NotificationTemplateDto>> ListActiveAsync(CancellationToken cancellationToken = default)
        => await db.NotificationTemplates.AsNoTracking()
            .Where(t => t.IsActive)
            .OrderBy(t => t.Key).ThenBy(t => t.Channel).ThenBy(t => t.Language)
            .Select(t => new NotificationTemplateDto(t.Key, t.Channel, t.Language, t.TitleTemplate, t.BodyTemplate))
            .ToListAsync(cancellationToken);
}
