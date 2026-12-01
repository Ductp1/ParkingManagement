using System.Globalization;
using System.Text.Json;
using AdminService.Application.Features.ContractTemplates;
using AdminService.Application.Features.PartnerOnboarding;
using AdminService.Domain.Entities;
using AdminService.Domain.Enums;
using AdminService.Domain.ValueObjects;
using ParkingManagement.SharedKernel.Contracts;
using ParkingManagement.SharedKernel.Exceptions;

namespace AdminService.Application.Features.LotContracts;

// ===== REQUEST (người thao tác lấy từ JWT) =====

/// <summary>
/// L1 / L1p: lập hợp đồng cho bãi có KYB đang thẩm định. CommissionRate theo % (7.5 = 7,5%).
/// SpecialTerms = thỏa thuận riêng của bãi (tùy chọn, mỗi dòng một khoản, ≤ 4000 ký tự / 40 dòng).
/// TemplateId = loại hợp đồng (mẫu Active); mẫu DOCX gốc chỉ cần CommissionRate (ngày hiệu lực, thời hạn nằm trong file).
/// </summary>
public sealed record CreateLotContractRequest(int? KybApplicationId, decimal? CommissionRate, DateOnly? EffectiveFrom, int? TermMonths,
    string? SpecialTerms = null, int? TemplateId = null);

/// <summary>L2p: xem trước phiên bản sửa.</summary>
public sealed record LotContractTermsRequest(decimal? CommissionRate, DateOnly? EffectiveFrom, int? TermMonths, string? SpecialTerms = null,
    int? TemplateId = null);

/// <summary>L2: điều khoản mới + lý do sửa.</summary>
public sealed record ReviseLotContractRequest(decimal? CommissionRate, DateOnly? EffectiveFrom, int? TermMonths, string? Reason,
    string? SpecialTerms = null, int? TemplateId = null);

/// <summary>
/// L3 (multipart): bản scan đã ký + phiên bản Admin xác nhận + các mục Admin đã kiểm trên bản scan (SignedScanChecklist) + ghi chú (≤ 1000).
/// </summary>
public sealed record SignLotContractRequest(int? ConfirmedVersion, UploadedFile? SignedFile, string? Note = null,
    IReadOnlyList<string>? Checklist = null);

/// <summary>L5: duyệt KYB bằng hợp đồng đã ký – ghi chú gửi chủ bãi (tùy chọn, ≤ 1000).</summary>
public sealed record ApproveKybWithContractRequest(string? Note);

/// <summary>
/// Q5 (30/11): thay công tắc "bản scan khớp phiên bản" bằng checklist Admin tự kiểm trên bản scan; không dùng AI / OCR.
/// "seal" chỉ cần khi Bên B là doanh nghiệp có con dấu nên không bắt buộc.
/// </summary>
public static class SignedScanChecklist
{
    public static readonly IReadOnlyList<string> Required = ["pages", "verificationCode", "signatures", "dates"];
    public static readonly IReadOnlyList<string> Optional = ["seal"];

    public static IReadOnlyList<string> Validate(IReadOnlyList<string>? items)
    {
        var ticked = (items ?? []).Select(i => i.Trim()).Where(i => i.Length > 0).Distinct().ToList();
        var unknown = ticked.Except(Required).Except(Optional).ToList();
        if (unknown.Count > 0) throw new ValidationException($"Mục kiểm tra không hợp lệ: {string.Join(", ", unknown)}.");
        var missing = Required.Except(ticked).ToList();
        if (missing.Count > 0)
            throw new ValidationException($"Chưa kiểm đủ bản scan đã ký: {string.Join(", ", missing)}.");
        return ticked;
    }
}

/// <summary>L4.</summary>
public sealed record LotContractReasonRequest(string? Reason);

// ===== Dùng chung =====

/// <summary>Audit log thao tác Admin trên hợp đồng bãi. EntityId = số hợp đồng (có trước khi lưu, kể cả lúc lập mới).</summary>
public static class LotContractAudit
{
    public const string EntityName = nameof(LotContract);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static object Snapshot(LotContract c) => new
    {
        status = c.Status.ToString(),
        parkingLotId = c.ParkingLotId,
        currentVersion = c.CurrentVersion?.Version,
        commissionRate = c.CurrentVersion?.CommissionRate,
    };

    public static AuditLog Build(LotContract c, string action, int adminUserId, object? before, string? reason) => new()
    {
        SourceService = "AdminService",
        UserId = adminUserId,
        OwnerProfileId = c.OwnerProfileId,
        Action = $"{EntityName}.{action}",
        EntityName = EntityName,
        EntityId = c.ContractNumber,
        OldValuesJson = before is null ? null : JsonSerializer.Serialize(before, Json),
        NewValuesJson = JsonSerializer.Serialize(Snapshot(c), Json),
        Reason = reason,
    };
}

/// <summary>Các bước dùng chung: số hợp đồng, khóa file, giá trị placeholder, sinh + lưu file, lưu hoặc dọn file.</summary>
internal static class LotContractSupport
{
    private static readonly string[] TermWords = ["", "", "", "", "", "", "", "", "", "", "", "",
        "mười hai", "", "", "", "", "", "", "", "", "", "", "", "hai mươi bốn", "", "", "", "", "", "", "", "", "", "", "", "ba mươi sáu"];

    public static void EnsureIds(int id, int adminUserId)
    {
        if (id <= 0) throw new ValidationException("id phải là số nguyên dương.");
        if (adminUserId <= 0) throw new ValidationException("performedByUserId phải là số nguyên dương.");
    }

    /// <summary>HD-SP-2026-0003; lập lại cho cùng bãi sau khi hủy: HD-SP-2026-0003-2, -3…</summary>
    public static string ContractNumber(int year, int parkingLotId, int existingCount)
        => existingCount == 0 ? $"HD-SP-{year}-{parkingLotId:0000}" : $"HD-SP-{year}-{parkingLotId:0000}-{existingCount + 1}";

    public static string ContractKey(string contractNumber, int version, string extension)
        => $"lot-contracts/{contractNumber.ToLowerInvariant()}/contract-v{version}{extension}";

    public static string SignedScanKey(string contractNumber, int version, string extension)
        => $"lot-contracts/{contractNumber.ToLowerInvariant()}/signed-v{version}{extension}";

    /// <summary>"05:00 – 23:00"; mở cả ngày → "24/7".</summary>
    public static string OpeningHours(TimeOnly open, TimeOnly close)
        => open == close || (open == TimeOnly.MinValue && close >= new TimeOnly(23, 59))
            ? "24/7"
            : $"{open:HH\\:mm} – {close:HH\\:mm}";

    /// <summary>
    /// Loại hợp đồng (mẫu) phải đang Active. templateId bỏ trống → mẫu của phiên bản đang chờ ký (khi sửa) hoặc mẫu Active duy nhất.
    /// </summary>
    public static async Task<ContractTemplate> TemplateAsync(ILotContractRepository repository, int? templateId, int? fallbackTemplateId,
        CancellationToken ct)
    {
        if (templateId is <= 0) throw new ValidationException("templateId phải là số nguyên dương.");
        if ((templateId ?? fallbackTemplateId) is { } id)
        {
            var template = await repository.GetTemplateAsync(id, ct) ?? throw new NotFoundException("Mẫu hợp đồng", id);
            if (template.Status != ContractTemplateStatus.Active)
                throw new ConflictException(
                    $"Mẫu hợp đồng \"{template.Name}\" không còn áp dụng (trạng thái {template.Status}), hãy chọn loại hợp đồng khác.");
            return template;
        }
        var active = await repository.ListActiveTemplatesAsync(ct);
        return active.Count switch
        {
            0 => throw new ConflictException("Chưa có mẫu hợp đồng đang áp dụng, chưa thể sinh hợp đồng."),
            1 => active[0],
            _ => throw new ValidationException("Hãy chọn loại hợp đồng (templateId) để lập hợp đồng."),
        };
    }

    /// <summary>Mẫu DOCX gốc: chỉ phí nền tảng; mẫu form / markup: phí, ngày hiệu lực, thời hạn, thỏa thuận riêng.</summary>
    public static ContractTerms Terms(ContractTemplate template, decimal? rate, DateOnly? from, int? months, string? specialTerms,
        DateTime nowUtc)
        => template.Kind == ContractTemplateKind.Document
            ? ContractTerms.FeeOnly(rate)
            : ContractTerms.Create(rate, from, months, ContractSupport.TodayInVietnam(nowUtc), specialTerms);

    /// <summary>
    /// Kiểm tra và dựng hợp đồng mới trong bộ nhớ (chưa lưu) cho L1p / L1:
    /// KYB tồn tại (404) và đang thẩm định, bãi đang chờ duyệt, chưa có hợp đồng mở, chủ bãi có hồ sơ đối tác đã cấp tài khoản (409),
    /// rồi mới kiểm tra điều khoản (400).
    /// </summary>
    public static async Task<(LotContract Contract, ContractTerms Terms, ContractTemplate Template)> PrepareNewAsync(
        CreateLotContractRequest request, int adminUserId, ILotContractRepository repository, IParkingServiceClient parking,
        DateTime nowUtc, CancellationToken ct)
    {
        if (request.KybApplicationId is not { } kybId || kybId <= 0)
            throw new ValidationException("kybApplicationId phải là số nguyên dương.");
        var kyb = await parking.GetKybAsync(kybId, ct) ?? throw new NotFoundException("Hồ sơ KYB", kybId);
        if (kyb.KybStatus != nameof(ParkingManagement.SharedKernel.Enums.KybStatus.UnderReview))
            throw new ConflictException($"Chỉ lập hợp đồng khi hồ sơ KYB #{kybId} đang thẩm định (trạng thái {kyb.KybStatus}).");
        if (kyb.LotStatus != nameof(ParkingManagement.SharedKernel.Enums.ParkingLotStatus.PendingApproval))
            throw new ConflictException($"Bãi {kyb.LotName} đang ở trạng thái {kyb.LotStatus}, không phải chờ duyệt – không lập hợp đồng kích hoạt.");
        if (await repository.HasOpenContractAsync(kyb.ParkingLotId, ct))
            throw new ConflictException($"Bãi {kyb.LotName} đã có hợp đồng đang chờ ký hoặc đã ký.");
        var partner = await repository.FindPartnerByOwnerProfileAsync(kyb.OwnerProfileId, ct)
                      ?? throw new ConflictException(
                          $"Chủ bãi (OwnerProfile #{kyb.OwnerProfileId}) chưa có hồ sơ đối tác đã cấp tài khoản, chưa thể lập hợp đồng.");

        var template = await TemplateAsync(repository, request.TemplateId, null, ct);
        var terms = Terms(template, request.CommissionRate, request.EffectiveFrom, request.TermMonths, request.SpecialTerms, nowUtc);
        var number = ContractNumber(nowUtc.Year, kyb.ParkingLotId, await repository.CountForLotAsync(kyb.ParkingLotId, ct));
        var lot = new LotSnapshot(kyb.ParkingLotId, kyb.KybApplicationId, kyb.OwnerProfileId, kyb.LotName, kyb.LotAddress, kyb.LotCity,
            kyb.LotDistrict, kyb.TotalSlots, OpeningHours(kyb.OpenTime, kyb.CloseTime));
        return (LotContract.Open(number, lot, partner, adminUserId), terms, template);
    }

    /// <summary>Giá trị placeholder của mẫu hợp đồng bãi (định dạng kiểu Việt Nam).</summary>
    public static IReadOnlyDictionary<string, string> Values(LotContract c, int version, ContractTerms terms, PlatformParty platform,
        DateTime nowUtc, string? representativeIdNumber = null)
    {
        static string Date(DateOnly d) => d.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);
        var today = ContractSupport.TodayInVietnam(nowUtc);
        var previous = c.CurrentVersion;
        var versionNote = version == 1 || previous is null
            ? $"Phiên bản {version}"
            : $"Phiên bản {version} – thay thế phiên bản {previous.Version} ngày {Date(ContractSupport.TodayInVietnam(previous.CreatedAtUtc))}";
        var lotAddress = string.Join(", ", new[] { c.LotAddress, c.LotDistrict, c.LotCity }
            .Where(s => !string.IsNullOrWhiteSpace(s)).Distinct());
        var months = terms.TermMonths?.ToString(CultureInfo.InvariantCulture) ?? string.Empty;
        var words = terms.TermMonths is { } m && m < TermWords.Length ? TermWords[m] : string.Empty;

        return new Dictionary<string, string>
        {
            ["ContractNumber"] = c.ContractNumber,
            ["Version"] = version.ToString(CultureInfo.InvariantCulture),
            ["VerificationCode"] = ContractVerification.Code(c.ContractNumber, version, terms.CommissionRate, terms.EffectiveFrom,
                terms.TermMonths, terms.SpecialTerms),
            ["VersionNote"] = versionNote,
            ["IssuedDate"] = Date(today),
            ["IssuedDateLong"] = $"ngày {today.Day:00} tháng {today.Month:00} năm {today.Year}",
            ["ApplicationCode"] = c.ApplicationCode,
            ["BusinessName"] = c.BusinessName,
            ["TaxCode"] = c.TaxCode,
            ["BusinessAddress"] = c.BusinessAddress,
            ["LegalRepresentativeName"] = c.LegalRepresentativeName,
            ["LegalRepresentativePosition"] = c.LegalRepresentativePosition ?? "Người đại diện theo pháp luật",
            // Hồ sơ cũ / Admin nhập hộ chưa có số → chừa chỗ điền tay trên bản in.
            ["LegalRepresentativeIdNumber"] = representativeIdNumber ?? "………………………",
            ["LegalRepresentativeIdIssueDate"] = c.LegalRepresentativeIdIssueDate is { } issued ? Date(issued) : "………………",
            ["LegalRepresentativeIdIssuePlace"] = c.LegalRepresentativeIdIssuePlace ?? "………………………",
            ["LegalRepresentativeAddress"] = c.LegalRepresentativeAddress ?? "………………………………………………",
            ["Email"] = c.Email,
            ["Phone"] = c.Phone,
            ["LotName"] = c.LotName,
            ["LotAddress"] = lotAddress,
            ["LotCapacity"] = $"{c.LotTotalSlots.ToString("N0", CultureInfo.InvariantCulture).Replace(',', '.')} chỗ",
            ["LotOpeningHours"] = c.LotOpeningHours,
            ["CommissionRate"] = terms.CommissionRate.ToString("0.##", CultureInfo.InvariantCulture).Replace('.', ','),
            ["TermMonths"] = months,
            ["TermMonthsText"] = words.Length > 0 ? $"{months} ({words})" : months,
            ["EffectiveFrom"] = terms.EffectiveFrom is { } from ? Date(from) : string.Empty,
            ["EffectiveTo"] = terms.EffectiveTo is { } to ? Date(to) : string.Empty,
            ["BankBin"] = c.BankBin,
            ["BankName"] = c.BankName,
            ["BankAccountNumber"] = c.BankAccountNumber,
            ["BankAccountName"] = c.BankAccountName,
            ["PlatformName"] = platform.Name,
            ["PlatformAddress"] = platform.Address,
            ["PlatformTaxCode"] = platform.TaxCode,
            ["PlatformPhone"] = platform.Phone,
            ["PlatformEmail"] = platform.Email,
            ["PlatformRepresentativeName"] = platform.RepresentativeName,
            ["PlatformRepresentativePosition"] = platform.RepresentativePosition,
            ["SpecialTerms"] = terms.SpecialTerms ?? ContractPlaceholders.NoSpecialTerms,
        };
    }

    public static async Task SaveOrDeleteAsync(ILotContractRepository repository, IFileStorage storage, string fileKey, AuditLog auditLog,
        CancellationToken ct)
    {
        try
        {
            await repository.SaveWithAuditAsync(auditLog, ct);
        }
        catch
        {
            await storage.DeleteAsync(fileKey, CancellationToken.None);
            throw;
        }
    }

    public static async Task<LotContract> LoadAsync(ILotContractRepository repository, int id, CancellationToken ct)
        => await repository.FindTrackedAsync(id, ct) ?? throw new NotFoundException("Hợp đồng bãi", id);

    public static async Task<LotContractDetailDto> ReloadAsync(ILotContractQueries queries, int id, CancellationToken ct)
        => await queries.GetDetailAsync(id, ct) ?? throw new NotFoundException("Hợp đồng bãi", id);
}

// ===== USE CASE (đọc) =====

public interface IListLotContractsUseCase
{
    Task<PagedResult<LotContractSummaryDto>> ExecuteAsync(LotContractStatus? status, int? parkingLotId, int? ownerProfileId, string? search,
        int page, int pageSize, CancellationToken cancellationToken = default);
}

/// <summary>US-116 (L0): danh sách hợp đồng bãi.</summary>
public sealed class ListLotContractsUseCase(ILotContractQueries queries) : IListLotContractsUseCase
{
    public Task<PagedResult<LotContractSummaryDto>> ExecuteAsync(LotContractStatus? status, int? parkingLotId, int? ownerProfileId,
        string? search, int page, int pageSize, CancellationToken cancellationToken = default)
    {
        if (page < 1) throw new ValidationException("page phải ≥ 1.");
        if (pageSize is < 1 or > 100) throw new ValidationException("pageSize phải trong khoảng 1–100.");
        if (parkingLotId is <= 0) throw new ValidationException("parkingLotId phải là số nguyên dương.");
        if (ownerProfileId is <= 0) throw new ValidationException("ownerProfileId phải là số nguyên dương.");
        var term = string.IsNullOrWhiteSpace(search) ? null : search.Trim();
        if (term is { Length: > 200 }) throw new ValidationException("Từ khóa tìm kiếm tối đa 200 ký tự.");
        return queries.ListAsync(status, parkingLotId, ownerProfileId, term, page, pageSize, cancellationToken);
    }
}

public interface IGetLotContractUseCase
{
    Task<LotContractDetailDto> ExecuteAsync(int id, CancellationToken cancellationToken = default);
}

/// <summary>US-116 (L0b): chi tiết hợp đồng bãi kèm các phiên bản.</summary>
public sealed class GetLotContractUseCase(ILotContractQueries queries) : IGetLotContractUseCase
{
    public async Task<LotContractDetailDto> ExecuteAsync(int id, CancellationToken cancellationToken = default)
    {
        if (id <= 0) throw new ValidationException("id phải là số nguyên dương.");
        return await LotContractSupport.ReloadAsync(queries, id, cancellationToken);
    }
}

public interface IGetLotContractFileUseCase
{
    Task<ContractFileResult> ExecuteAsync(int id, int version, CancellationToken cancellationToken = default);
}

/// <summary>US-116 (L2f): tải file một phiên bản; SHA-256 tính lại phải khớp giá trị lưu lúc sinh.</summary>
public sealed class GetLotContractFileUseCase(ILotContractQueries queries, IFileStorage storage) : IGetLotContractFileUseCase
{
    public async Task<ContractFileResult> ExecuteAsync(int id, int version, CancellationToken cancellationToken = default)
    {
        if (id <= 0) throw new ValidationException("id phải là số nguyên dương.");
        if (version <= 0) throw new ValidationException("version phải là số nguyên dương.");
        var info = await queries.GetVersionFileAsync(id, version, cancellationToken)
                   ?? throw new NotFoundException("Phiên bản hợp đồng", $"{id}/v{version}");
        var content = await storage.ReadAsync(info.FileKey, cancellationToken)
                      ?? throw new NotFoundException("File hợp đồng", $"{info.ContractNumber}/v{version}");
        if (!string.Equals(ContractSupport.Sha256Hex(content), info.FileSha256, StringComparison.OrdinalIgnoreCase))
            throw new ConflictException(
                $"File hợp đồng {info.ContractNumber} phiên bản v{version} không còn toàn vẹn (SHA-256 không khớp), vui lòng sinh phiên bản mới.");
        return new ContractFileResult(content, info.FileContentType, $"{info.ContractNumber}-v{version}{Path.GetExtension(info.FileKey)}");
    }
}

// ===== USE CASE (xem trước – không lưu) =====

public interface IPreviewNewLotContractUseCase
{
    Task<ContractFileResult> ExecuteAsync(CreateLotContractRequest request, int performedByUserId, CancellationToken cancellationToken = default);
}

/// <summary>US-116 (L1p): sinh thử hợp đồng v1 cho bãi (có dấu "BẢN XEM TRƯỚC"), không lưu file, không đổi dữ liệu.</summary>
public sealed class PreviewNewLotContractUseCase(ILotContractRepository repository, IParkingServiceClient parking,
    LotContractDocumentBuilder builder, TimeProvider timeProvider) : IPreviewNewLotContractUseCase
{
    public async Task<ContractFileResult> ExecuteAsync(CreateLotContractRequest request, int performedByUserId,
        CancellationToken cancellationToken = default)
    {
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var (contract, terms, template) =
            await LotContractSupport.PrepareNewAsync(request, performedByUserId, repository, parking, now, cancellationToken);
        var file = await builder.BuildAsync(template, contract, 1, terms, now, preview: true, cancellationToken);
        return new ContractFileResult(file.Content, file.ContentType, $"{contract.ContractNumber}-v1-preview{file.FileExtension}");
    }
}

public interface IPreviewLotContractRevisionUseCase
{
    Task<ContractFileResult> ExecuteAsync(int id, LotContractTermsRequest request, CancellationToken cancellationToken = default);
}

/// <summary>US-116 (L2p): sinh thử phiên bản v+1 với điều khoản mới, không lưu.</summary>
public sealed class PreviewLotContractRevisionUseCase(ILotContractRepository repository, LotContractDocumentBuilder builder,
    TimeProvider timeProvider) : IPreviewLotContractRevisionUseCase
{
    public async Task<ContractFileResult> ExecuteAsync(int id, LotContractTermsRequest request, CancellationToken cancellationToken = default)
    {
        if (id <= 0) throw new ValidationException("id phải là số nguyên dương.");
        var contract = await LotContractSupport.LoadAsync(repository, id, cancellationToken);
        if (contract.Status != LotContractStatus.Pending)
            throw new ConflictException($"Không thể sửa hợp đồng {contract.ContractNumber} đang ở trạng thái {contract.Status}.");
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var template = await LotContractSupport.TemplateAsync(repository, request.TemplateId, contract.CurrentVersion?.TemplateId,
            cancellationToken);
        var terms = LotContractSupport.Terms(template, request.CommissionRate, request.EffectiveFrom, request.TermMonths, request.SpecialTerms,
            now);
        var version = contract.NextVersion;
        var file = await builder.BuildAsync(template, contract, version, terms, now, preview: true, cancellationToken);
        return new ContractFileResult(file.Content, file.ContentType, $"{contract.ContractNumber}-v{version}-preview{file.FileExtension}");
    }
}

// ===== USE CASE (ghi) =====

public interface ICreateLotContractUseCase
{
    Task<LotContractDetailDto> ExecuteAsync(CreateLotContractRequest request, int performedByUserId, CancellationToken cancellationToken = default);
}

/// <summary>
/// US-116 (L1): lập hợp đồng v1 cho bãi có KYB đã duyệt. Đọc KYB + bãi từ ParkingService, Bên B từ hồ sơ đối tác,
/// sinh file từ mẫu đang áp dụng + SHA-256. Hợp đồng + phiên bản + AuditLog cùng 1 SaveChanges; lưu lỗi thì xóa file.
/// </summary>
public sealed class CreateLotContractUseCase(ILotContractRepository repository, ILotContractQueries queries, IParkingServiceClient parking,
    LotContractDocumentBuilder builder, IFileStorage storage, TimeProvider timeProvider) : ICreateLotContractUseCase
{
    public async Task<LotContractDetailDto> ExecuteAsync(CreateLotContractRequest request, int performedByUserId,
        CancellationToken cancellationToken = default)
    {
        if (performedByUserId <= 0) throw new ValidationException("performedByUserId phải là số nguyên dương.");
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var (contract, terms, template) =
            await LotContractSupport.PrepareNewAsync(request, performedByUserId, repository, parking, now, cancellationToken);

        var stored = await builder.BuildAndStoreAsync(template, contract, terms, now, cancellationToken);
        contract.AddFirstVersion(performedByUserId, terms, template.Version, stored, template.Id);
        repository.Add(contract);
        await LotContractSupport.SaveOrDeleteAsync(repository, storage, stored.Key,
            LotContractAudit.Build(contract, "Created", performedByUserId, null, null), cancellationToken);
        return await LotContractSupport.ReloadAsync(queries, contract.Id, cancellationToken);
    }
}

public interface IReviseLotContractUseCase
{
    Task<LotContractDetailDto> ExecuteAsync(int id, ReviseLotContractRequest request, int performedByUserId,
        CancellationToken cancellationToken = default);
}

/// <summary>US-116 (L2): phiên bản v+1 cùng số hợp đồng, bản đang chờ ký → Superseded; lý do bắt buộc.</summary>
public sealed class ReviseLotContractUseCase(ILotContractRepository repository, ILotContractQueries queries, LotContractDocumentBuilder builder,
    IFileStorage storage, TimeProvider timeProvider) : IReviseLotContractUseCase
{
    public async Task<LotContractDetailDto> ExecuteAsync(int id, ReviseLotContractRequest request, int performedByUserId,
        CancellationToken cancellationToken = default)
    {
        LotContractSupport.EnsureIds(id, performedByUserId);
        var contract = await LotContractSupport.LoadAsync(repository, id, cancellationToken);
        var before = LotContractAudit.Snapshot(contract);
        if (contract.Status != LotContractStatus.Pending)
            throw new ConflictException($"Không thể sửa hợp đồng {contract.ContractNumber} đang ở trạng thái {contract.Status}.");
        if (string.IsNullOrWhiteSpace(request.Reason)) throw new ValidationException("Lý do sửa hợp đồng không được để trống.");
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var template = await LotContractSupport.TemplateAsync(repository, request.TemplateId, contract.CurrentVersion?.TemplateId,
            cancellationToken);
        var terms = LotContractSupport.Terms(template, request.CommissionRate, request.EffectiveFrom, request.TermMonths, request.SpecialTerms,
            now);

        var stored = await builder.BuildAndStoreAsync(template, contract, terms, now, cancellationToken);
        var version = contract.Revise(performedByUserId, terms, template.Version, stored, request.Reason, template.Id);
        await LotContractSupport.SaveOrDeleteAsync(repository, storage, stored.Key,
            LotContractAudit.Build(contract, "Revised", performedByUserId, before, version.RevisionReason), cancellationToken);
        return await LotContractSupport.ReloadAsync(queries, id, cancellationToken);
    }
}

public interface ISignLotContractUseCase
{
    Task<LotContractDetailDto> ExecuteAsync(int id, SignLotContractRequest request, int performedByUserId,
        CancellationToken cancellationToken = default);
}

/// <summary>
/// US-116 L3 (tách khỏi duyệt KYB theo quyết định 30/11, thay design v9): lưu bản hợp đồng đã ký. Pending → Signed.
/// Không đụng KYB / bãi, không cần bảng giá hay khảo sát → Admin lưu được bản ký ngay khi nhận, duyệt sau (L5).
/// 1. Trạng thái + phiên bản xác nhận == phiên bản chờ ký, checklist đủ, ghi chú ≤ 1000, bản scan hợp lệ.
/// 2. Lưu scan rồi hợp đồng Signed + AuditLog trong 1 SaveChanges; lưu lỗi → xóa scan.
/// </summary>
public sealed class SignLotContractUseCase(ILotContractRepository repository, ILotContractQueries queries, IFileStorage storage,
    TimeProvider timeProvider) : ISignLotContractUseCase
{
    public async Task<LotContractDetailDto> ExecuteAsync(int id, SignLotContractRequest request, int performedByUserId,
        CancellationToken cancellationToken = default)
    {
        LotContractSupport.EnsureIds(id, performedByUserId);
        var contract = await LotContractSupport.LoadAsync(repository, id, cancellationToken);
        var before = LotContractAudit.Snapshot(contract);
        var current = contract.EnsureCanSign(request.ConfirmedVersion);
        var checklist = SignedScanChecklist.Validate(request.Checklist);
        var note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim();
        if (note is { Length: > 1000 }) throw new ValidationException("Ghi chú tối đa 1000 ký tự.");
        var (contentType, extension) = SignedScanRules.Detect(request.SignedFile);
        var scan = request.SignedFile!.Content;

        var sha256 = ContractSupport.Sha256Hex(scan);
        // Chống tải nhầm: một bản scan chỉ thuộc đúng một hợp đồng.
        if (await repository.FindContractNumberBySignedHashAsync(sha256, contract.Id, cancellationToken) is { } other)
            throw new ConflictException($"Tệp này đã được lưu làm bản ký của hợp đồng {other}. Chọn đúng bản scan của {contract.ContractNumber}.");

        var key = LotContractSupport.SignedScanKey(contract.ContractNumber, current.Version, extension);
        await storage.SaveAsync(key, scan, cancellationToken);
        contract.Sign(performedByUserId, current.Version, new StoredFile(key, contentType, sha256),
            timeProvider.GetUtcNow().UtcDateTime);
        var reason = $"Checklist: {string.Join(", ", checklist)}" + (note is null ? string.Empty : $" · {note}");
        await LotContractSupport.SaveOrDeleteAsync(repository, storage, key,
            LotContractAudit.Build(contract, "Signed", performedByUserId, before, reason), cancellationToken);
        return await LotContractSupport.ReloadAsync(queries, id, cancellationToken);
    }
}

public interface IApproveKybWithContractUseCase
{
    Task<LotContractDetailDto> ExecuteAsync(int id, ApproveKybWithContractRequest request, int performedByUserId,
        CancellationToken cancellationToken = default);
}

/// <summary>
/// US-116 L5: duyệt KYB bằng hợp đồng đã ký (Signed). Kiểm bảng giá đang hiệu lực (US-055 AC2) rồi gọi ParkingService
/// approve { contractNumber } (idempotent): KYB Approved + bãi Active. Lỗi (chưa khảo sát, chưa có ô đỗ…) → 409, hợp đồng giữ Signed.
/// </summary>
public sealed class ApproveKybWithContractUseCase(ILotContractRepository repository, ILotContractQueries queries,
    IParkingServiceClient parking, IRateCardLookup rateCards, TimeProvider timeProvider) : IApproveKybWithContractUseCase
{
    public async Task<LotContractDetailDto> ExecuteAsync(int id, ApproveKybWithContractRequest request, int performedByUserId,
        CancellationToken cancellationToken = default)
    {
        LotContractSupport.EnsureIds(id, performedByUserId);
        var contract = await LotContractSupport.LoadAsync(repository, id, cancellationToken);
        contract.EnsureSigned("duyệt KYB");
        var note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim();
        if (note is { Length: > 1000 }) throw new ValidationException("Ghi chú duyệt tối đa 1000 ký tự.");
        // US-055 AC2: bãi không có bảng giá thì tài xế không đặt được → chặn trước khi gọi ParkingService.
        if (!await rateCards.HasActiveRateCardAsync(contract.ParkingLotId, timeProvider.GetUtcNow().UtcDateTime, cancellationToken))
            throw new ConflictException("Bãi chưa có bảng giá đang hiệu lực, chưa thể duyệt. Chủ bãi lập bảng giá \"Áp dụng ngay\" ở mục Bảng giá.");

        var before = LotContractAudit.Snapshot(contract);
        await parking.ApproveKybAsync(contract.KybApplicationId, contract.ContractNumber, note, cancellationToken);
        await repository.SaveWithAuditAsync(LotContractAudit.Build(contract, "KybApproved", performedByUserId, before, note), cancellationToken);
        return await LotContractSupport.ReloadAsync(queries, id, cancellationToken);
    }
}

public interface ICancelLotContractUseCase
{
    Task<LotContractDetailDto> ExecuteAsync(int id, LotContractReasonRequest request, int performedByUserId,
        CancellationToken cancellationToken = default);
}

/// <summary>US-116 (L4): Pending, hoặc Signed khi KYB chưa duyệt → Cancelled (bãi vẫn chờ duyệt, lập hợp đồng mới được), lý do bắt buộc.</summary>
public sealed class CancelLotContractUseCase(ILotContractRepository repository, ILotContractQueries queries,
    IParkingServiceClient parking) : ICancelLotContractUseCase
{
    public async Task<LotContractDetailDto> ExecuteAsync(int id, LotContractReasonRequest request, int performedByUserId,
        CancellationToken cancellationToken = default)
    {
        LotContractSupport.EnsureIds(id, performedByUserId);
        var contract = await LotContractSupport.LoadAsync(repository, id, cancellationToken);
        var before = LotContractAudit.Snapshot(contract);
        // Bản đã ký nhưng KYB chưa duyệt (bị từ chối, tải nhầm bản scan…) phải hủy được, nếu không bãi kẹt vì "đã có hợp đồng".
        if (contract.Status == LotContractStatus.Signed)
        {
            var kyb = await parking.GetKybAsync(contract.KybApplicationId, cancellationToken)
                      ?? throw new NotFoundException("Hồ sơ KYB", contract.KybApplicationId);
            if (kyb.KybStatus == nameof(ParkingManagement.SharedKernel.Enums.KybStatus.Approved))
                throw new ConflictException($"Hợp đồng {contract.ContractNumber} đã dùng để duyệt KYB, không thể hủy.");
        }
        contract.Cancel(performedByUserId, request.Reason ?? string.Empty);
        await repository.SaveWithAuditAsync(LotContractAudit.Build(contract, "Cancelled", performedByUserId, before, contract.CancelReason),
            cancellationToken);
        return await LotContractSupport.ReloadAsync(queries, id, cancellationToken);
    }
}

/// <summary>
/// US-116 v11: sinh file một phiên bản hợp đồng bãi theo loại mẫu – mẫu form / markup → HTML (renderer, có watermark khi xem trước);
/// mẫu DOCX gốc → bản sao file DOCX đã thay placeholder (SHA-256 file gốc được kiểm tra lại trước khi dùng).
/// </summary>
public sealed class LotContractDocumentBuilder(IContractRenderer renderer, IFileStorage storage, IDocxDocumentService docx,
    IRepresentativeIdCipher cipher)
{
    public async Task<RenderedContract> BuildAsync(ContractTemplate template, LotContract contract, int version, ContractTerms terms,
        DateTime nowUtc, bool preview, CancellationToken ct)
    {
        var idNumber = contract.LegalRepresentativeIdNumberEncrypted is { } encrypted ? cipher.Decrypt(encrypted) : null;
        var values = LotContractSupport.Values(contract, version, terms, template.Platform, nowUtc, idNumber);
        if (template.Kind != ContractTemplateKind.Document) return renderer.Render(template.Body, template.Version, values, preview);

        var source = template.SourceFile
                     ?? throw new ConflictException($"Mẫu hợp đồng \"{template.Name}\" chưa có file DOCX gốc.");
        var original = await storage.ReadAsync(source.Key, ct)
                       ?? throw new ConflictException($"Không tìm thấy file DOCX gốc của mẫu \"{template.Name}\".");
        if (!string.Equals(ContractSupport.Sha256Hex(original), source.Sha256, StringComparison.OrdinalIgnoreCase))
            throw new ConflictException($"File DOCX gốc của mẫu \"{template.Name}\" không còn toàn vẹn (SHA-256 không khớp).");
        return new RenderedContract(docx.FillPlaceholders(original, values), IDocxDocumentService.ContentType, ".docx");
    }

    /// <summary>Sinh file phiên bản kế tiếp (không watermark) và lưu kèm SHA-256.</summary>
    public async Task<StoredFile> BuildAndStoreAsync(ContractTemplate template, LotContract contract, ContractTerms terms, DateTime nowUtc,
        CancellationToken ct)
    {
        var version = contract.NextVersion;
        var file = await BuildAsync(template, contract, version, terms, nowUtc, preview: false, ct);
        var key = LotContractSupport.ContractKey(contract.ContractNumber, version, file.FileExtension);
        await storage.SaveAsync(key, file.Content, ct);
        return new StoredFile(key, file.ContentType, ContractSupport.Sha256Hex(file.Content));
    }
}
