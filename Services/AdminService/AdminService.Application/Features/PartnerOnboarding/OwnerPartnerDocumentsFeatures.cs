using AdminService.Domain.Enums;
using ParkingManagement.SharedKernel.Exceptions;

namespace AdminService.Application.Features.PartnerOnboarding;

/// <summary>
/// Q7 (30/11): giấy tờ đã nộp khi đăng ký đối tác, dùng lại cho KYB từng bãi – chỉ tham chiếu, không sao chép tệp.
/// LotLegalProof chỉ dùng lại khi bãi trùng địa chỉ bãi đã khai (PrimaryLotAddress) – phía web so địa chỉ.
/// </summary>
public sealed record OwnerPartnerDocumentsDto(int ApplicationId, string ApplicationCode, string BusinessName, string PrimaryLotAddress,
    DateTime SubmittedAtUtc, IReadOnlyList<PartnerDocumentDto> Documents, string? BusinessAddress = null);

public interface IGetOwnerPartnerDocumentsUseCase
{
    /// <summary>Null khi chủ bãi không có hồ sơ đối tác đã cấp tài khoản (VD chủ bãi seed / tạo tay).</summary>
    Task<OwnerPartnerDocumentsDto?> ExecuteAsync(int ownerProfileId, CancellationToken cancellationToken = default);

    /// <summary>Chủ bãi mở lại tệp của chính mình; tệp thuộc hồ sơ khác → 404.</summary>
    Task<ContractFileResult> GetFileAsync(int ownerProfileId, int documentId, CancellationToken cancellationToken = default);
}

public sealed class GetOwnerPartnerDocumentsUseCase(IPartnerDocumentQueries queries, IGetPartnerDocumentFileUseCase files)
    : IGetOwnerPartnerDocumentsUseCase
{
    /// <summary>Giấy tờ theo doanh nghiệp (ĐKKD, CCCD) + pháp lý mặt bằng bãi đã khai. "Other" (PCCC…) không thay được giấy tờ của bãi.</summary>
    private static readonly PartnerDocumentType[] Reusable =
        [PartnerDocumentType.BusinessLicense, PartnerDocumentType.IdCardFront, PartnerDocumentType.IdCardBack, PartnerDocumentType.LotLegalProof];

    public async Task<OwnerPartnerDocumentsDto?> ExecuteAsync(int ownerProfileId, CancellationToken cancellationToken = default)
    {
        if (ownerProfileId <= 0) throw new ValidationException("ownerProfileId phải là số nguyên dương.");
        var app = await queries.FindIssuedByOwnerAsync(ownerProfileId, cancellationToken);
        if (app is null) return null;
        var rows = await queries.ListAsync(app.Id, cancellationToken);
        var documents = rows.Where(r => Reusable.Contains(r.DocumentType))
            .Select(r => new PartnerDocumentDto(r.Id, r.DocumentType.ToString(), r.OriginalFileName, r.ContentType, r.SizeBytes, r.CreatedAtUtc))
            .ToList();
        return new(app.Id, app.Code, app.BusinessName, app.PrimaryLotAddress, app.SubmittedAtUtc, documents, app.BusinessAddress);
    }

    public async Task<ContractFileResult> GetFileAsync(int ownerProfileId, int documentId, CancellationToken cancellationToken = default)
    {
        if (ownerProfileId <= 0) throw new ValidationException("ownerProfileId phải là số nguyên dương.");
        var app = await queries.FindIssuedByOwnerAsync(ownerProfileId, cancellationToken) ?? throw new NotFoundException("Giấy tờ", documentId);
        return await files.ExecuteAsync(app.Id, documentId, cancellationToken);
    }
}
