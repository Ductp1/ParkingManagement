using System.Globalization;
using System.Net.Mail;
using System.Text.Json;
using System.Text.RegularExpressions;
using AdminService.Application.Features.Notifications;
using AdminService.Domain.Entities;
using AdminService.Domain.Enums;
using AdminService.Domain.ValueObjects;
using ParkingManagement.SharedKernel.Exceptions;

namespace AdminService.Application.Features.PartnerOnboarding;

// ===== REQUEST / DTO =====

/// <summary>Người nộp lấy từ JWT (không nhận từ form) khi đang đăng nhập: tài khoản + đã là chủ bãi chưa. Không đăng nhập → null.</summary>
public sealed record PartnerApplicant(int UserId, bool IsLotOwner);

/// <summary>Hồ sơ đăng ký của chính người nộp: chỉ trạng thái và phản hồi của Admin, không có giấy tờ.</summary>
public sealed record MyPartnerApplicationDto(string Code, string Status, string BusinessName, string TaxCode, int DocumentCount,
    string? InfoRequestNote, string? RejectReason, DateTime SubmittedAtUtc, DateTime? UpdatedAtUtc);

/// <summary>
/// Form đăng ký đối tác chủ bãi (US-053 / US-116 T1) – KHÔNG bắt buộc đăng nhập. Giấy tờ đi riêng trong <see cref="PartnerDocumentUpload"/>.
/// Cũng là dữ liệu form khi Admin nhập hồ sơ thay đối tác và khi đối tác gửi bổ sung qua link (T4).
/// </summary>
public sealed record SubmitPartnerApplicationRequest(
    string? FullName, string? Email, string? Phone, string? Position,
    PartnerBusinessType? BusinessType, string? BusinessName, string? TaxCode, string? BusinessAddress,
    string? LegalRepresentativeName, string? LegalRepresentativePosition,
    int? LotCount, string? PrimaryLotAddress, int? EstimatedCarSlots, int? EstimatedMotorbikeSlots, string? OperatingHours,
    bool ConsentAccepted, string? LegalRepresentativeIdNumber = null, DateOnly? LegalRepresentativeDateOfBirth = null,
    PartnerBankAccountRequest? PayoutBank = null, RepresentativeCardInput? RepresentativeCard = null);

/// <summary>Một file giấy tờ kèm loại giấy tờ.</summary>
public sealed record PartnerDocumentUpload(PartnerDocumentType Type, UploadedFile File);

/// <summary>Biên nhận trả cho người nộp: chỉ mã hồ sơ và trạng thái, không trả lại giấy tờ hay id nội bộ.</summary>
public sealed record PartnerApplicationReceiptDto(string Code, string Status, DateTime SubmittedAtUtc);

/// <summary>Giấy tờ của hồ sơ (chỉ Admin xem).</summary>
public sealed record PartnerDocumentDto(int Id, string DocumentType, string OriginalFileName, string ContentType, long SizeBytes,
    DateTime UploadedAtUtc);

/// <summary>Dòng giấy tờ đọc từ database (kèm khóa file để đọc nội dung).</summary>
public sealed record PartnerDocumentRecord(int Id, int PartnerApplicationId, PartnerDocumentType DocumentType, string FileKey,
    string ContentType, string OriginalFileName, long SizeBytes, DateTime CreatedAtUtc);

// ===== PORT =====

public interface IPartnerRegistrationRepository
{
    /// <summary>
    /// Đã có hồ sơ chưa kết thúc (không phải Activated / Rejected / Cancelled) của cùng tài khoản (nếu có), hoặc cùng mã số thuế / email.
    /// </summary>
    Task<bool> HasOpenApplicationAsync(int? applicantUserId, string taxCode, string email, CancellationToken cancellationToken);

    /// <summary>Hồ sơ của một tài khoản, mới nhất trước.</summary>
    Task<IReadOnlyList<MyPartnerApplicationDto>> ListByApplicantAsync(int applicantUserId, CancellationToken cancellationToken);

    /// <summary>
    /// Sinh mã PA-{năm}-{số thứ tự} rồi lưu hồ sơ + giấy tờ (+ audit log nếu có, cần Id hồ sơ) trong CÙNG một transaction.
    /// Trùng mã (hai người nộp cùng lúc) thì lấy số kế tiếp và thử lại. Trả mã đã lưu.
    /// </summary>
    Task<string> AddWithNewCodeAsync(PartnerApplication application, IReadOnlyList<PartnerApplicationDocument> documents, int year,
        CancellationToken cancellationToken, Func<PartnerApplication, AuditLog>? buildAuditLog = null);
}

public interface IPartnerDocumentQueries
{
    Task<bool> ApplicationExistsAsync(int applicationId, CancellationToken cancellationToken);

    Task<IReadOnlyList<PartnerDocumentRecord>> ListAsync(int applicationId, CancellationToken cancellationToken);

    Task<PartnerDocumentRecord?> FindAsync(int applicationId, int documentId, CancellationToken cancellationToken);

    /// <summary>Q7: hồ sơ đối tác đã cấp tài khoản cho chủ bãi này (mới nhất), null nếu chủ bãi không đi qua Partner Onboarding.</summary>
    Task<PartnerApplicationRef?> FindIssuedByOwnerAsync(int ownerProfileId, CancellationToken cancellationToken);

    /// <summary>Tài khoản đã cấp cho chủ bãi (người nhận thông báo); null khi không đi qua Partner Onboarding.</summary>
    Task<int?> FindOwnerUserIdAsync(int ownerProfileId, CancellationToken cancellationToken) => Task.FromResult<int?>(null);
}

/// <summary>Định danh hồ sơ đối tác đủ để hiện "Đã nộp khi đăng ký đối tác PA-…" và so địa chỉ bãi.</summary>
public sealed record PartnerApplicationRef(int Id, string Code, string BusinessName, string PrimaryLotAddress, DateTime SubmittedAtUtc,
    string? BusinessAddress = null);

// ===== QUY TẮC GIẤY TỜ =====

/// <summary>
/// Giấy tờ pháp lý: nhận diện theo nội dung file, mỗi file ≤ 10 MB, tối đa 8 file và 25 MB mỗi hồ sơ (Gateway giới hạn body ~30 MB).
/// Bắt buộc: giấy đăng ký kinh doanh + giấy tờ pháp lý mặt bằng (PDF / JPG / PNG) và CCCD mặt trước + mặt sau
/// (mỗi mặt đúng 1 ảnh JPG / PNG).
/// </summary>
public static class PartnerDocumentRules
{
    public const int MaxFileBytes = 10 * 1024 * 1024;
    public const int MaxTotalBytes = 25 * 1024 * 1024;
    public const int MaxFiles = 8;

    public static readonly PartnerDocumentType[] Required =
    [
        PartnerDocumentType.BusinessLicense, PartnerDocumentType.LotLegalProof,
        PartnerDocumentType.IdCardFront, PartnerDocumentType.IdCardBack,
    ];

    /// <summary>Loại giấy tờ chỉ nhận ảnh và đúng 1 file.</summary>
    private static bool IsIdCardSide(PartnerDocumentType type) => type is PartnerDocumentType.IdCardFront or PartnerDocumentType.IdCardBack;

    public static string Label(PartnerDocumentType type) => type switch
    {
        PartnerDocumentType.BusinessLicense => "Giấy đăng ký kinh doanh",
        PartnerDocumentType.LotLegalProof => "Giấy tờ pháp lý mặt bằng bãi",
        PartnerDocumentType.IdCardFront => "Ảnh CCCD mặt trước",
        PartnerDocumentType.IdCardBack => "Ảnh CCCD mặt sau",
        _ => "Giấy tờ khác",
    };

    /// <summary>Chỉ viết thường chữ cái đầu để giữ chữ viết tắt ("Ảnh CCCD mặt sau" → "ảnh CCCD mặt sau") – TXT-002.</summary>
    private static string LowerFirst(string text) => text.Length == 0 ? text : char.ToLowerInvariant(text[0]) + text[1..];

    public static void EnsureSet(IReadOnlyList<PartnerDocumentUpload> documents)
    {
        if (documents.Count > MaxFiles) throw new ValidationException($"Tối đa {MaxFiles} file giấy tờ cho mỗi hồ sơ.");
        if (documents.Any(d => !Enum.IsDefined(d.Type))) throw new ValidationException("Loại giấy tờ không hợp lệ.");
        foreach (var type in Required)
        {
            if (!documents.Any(d => d.Type == type))
                throw new ValidationException($"Vui lòng tải lên {LowerFirst(Label(type))}.");
        }
        foreach (var side in new[] { PartnerDocumentType.IdCardFront, PartnerDocumentType.IdCardBack })
        {
            if (documents.Count(d => d.Type == side) > 1)
                throw new ValidationException($"{Label(side)}: chỉ tải lên 1 ảnh.");
        }
        if (documents.Sum(d => d.File.Length) > MaxTotalBytes) throw new ValidationException("Tổng dung lượng giấy tờ tối đa 25 MB.");
    }

    /// <summary>Kiểm tra một file, trả (MIME, phần mở rộng).</summary>
    public static (string ContentType, string Extension) Detect(PartnerDocumentUpload document)
    {
        var file = document.File;
        var label = Label(document.Type);
        // Kiểm tra kích thước trước: file quá lớn không được đọc vào bộ nhớ (Content rỗng).
        if (file.Length > MaxFileBytes || file.Content.Length > MaxFileBytes) throw new ValidationException($"{label}: mỗi file tối đa 10 MB.");
        if (file.Length == 0 || file.Content.Length == 0) throw new ValidationException($"{label}: file rỗng.");
        var bytes = file.Content.AsSpan();
        if (bytes.StartsWith((ReadOnlySpan<byte>)[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return ("image/png", ".png");
        if (bytes.StartsWith((ReadOnlySpan<byte>)[0xFF, 0xD8, 0xFF])) return ("image/jpeg", ".jpg");
        if (IsIdCardSide(document.Type)) throw new ValidationException($"{label}: chỉ nhận ảnh JPG hoặc PNG.");
        if (bytes.StartsWith("%PDF-"u8)) return ("application/pdf", ".pdf");
        throw new ValidationException($"{label}: chỉ nhận file PDF, JPG hoặc PNG.");
    }

    /// <summary>Tên file hiển thị: bỏ đường dẫn, ký tự điều khiển; tối đa 200 ký tự.</summary>
    public static string SafeFileName(string? name, string fallback)
    {
        var baseName = Path.GetFileName((name ?? string.Empty).Replace('\\', '/').Split('/').Last());
        var cleaned = new string(baseName.Where(c => !char.IsControl(c) && c is not '"').ToArray()).Trim();
        if (cleaned.Length == 0) cleaned = fallback;
        return cleaned.Length > 200 ? cleaned[..200] : cleaned;
    }

    public static string Slug(PartnerDocumentType type) => type switch
    {
        PartnerDocumentType.BusinessLicense => "business-license",
        PartnerDocumentType.LotLegalProof => "lot-legal-proof",
        PartnerDocumentType.IdCardFront => "id-card-front",
        PartnerDocumentType.IdCardBack => "id-card-back",
        _ => "other",
    };
}

// ===== USE CASE: nộp hồ sơ (public) =====

public interface ISubmitPartnerApplicationUseCase
{
    Task<PartnerApplicationReceiptDto> ExecuteAsync(PartnerApplicant? applicant, SubmitPartnerApplicationRequest request,
        IReadOnlyList<PartnerDocumentUpload> documents, CancellationToken cancellationToken = default);
}

/// <summary>
/// US-053 / US-116 (T1): chủ bãi nộp hồ sơ đối tác + giấy tờ pháp lý, KHÔNG cần đăng nhập (đối tác chưa có tài khoản; Admin duyệt xong
/// mới cấp – T6). Nếu người nộp đang đăng nhập thì hồ sơ gắn với tài khoản đó (ApplicantUserId) và khi duyệt, chính tài khoản đó được
/// thêm quyền chủ bãi; tài khoản đã là chủ bãi → 409. Trùng email / mã số thuế với hồ sơ đang xử lý → 409.
/// Hồ sơ ở trạng thái Submitted, audit log ghi cùng transaction. File lưu trước, lưu database lỗi thì xóa file đã ghi.
/// </summary>
public sealed partial class SubmitPartnerApplicationUseCase(
    IPartnerRegistrationRepository repository,
    IFileStorage storage,
    TimeProvider timeProvider,
    AdminAlerts alerts,
    IRepresentativeIdCipher cipher) : ISubmitPartnerApplicationUseCase
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<PartnerApplicationReceiptDto> ExecuteAsync(PartnerApplicant? applicant, SubmitPartnerApplicationRequest request,
        IReadOnlyList<PartnerDocumentUpload> documents, CancellationToken cancellationToken = default)
    {
        if (applicant is not null)
        {
            if (applicant.UserId <= 0) throw new ValidationException("Tài khoản người nộp không hợp lệ.");
            if (applicant.IsLotOwner) throw new ConflictException("Tài khoản của bạn đã là chủ bãi, không cần đăng ký đối tác nữa.");
        }
        if (!request.ConsentAccepted) throw new ValidationException("Vui lòng đồng ý với điều khoản xử lý dữ liệu để gửi hồ sơ.");

        var fullName = Text(request.FullName, "Họ tên người đăng ký", 200);
        var email = Email(request.Email);
        var phone = Phone(request.Phone);
        var businessType = request.BusinessType is { } bt && Enum.IsDefined(bt)
            ? bt
            : throw new ValidationException("Vui lòng chọn loại hình doanh nghiệp.");
        var businessName = Text(request.BusinessName, "Tên doanh nghiệp / hộ kinh doanh", 200);
        var taxCode = TaxCode(request.TaxCode);
        var businessAddress = Text(request.BusinessAddress, "Địa chỉ trụ sở", 500);
        var representative = Text(request.LegalRepresentativeName, "Người đại diện pháp luật", 200);
        var lotCount = request.LotCount is >= 1 and <= 100
            ? request.LotCount.Value
            : throw new ValidationException("Số bãi dự kiến phải từ 1 đến 100.");
        var primaryLotAddress = Text(request.PrimaryLotAddress, "Địa chỉ bãi chính", 500);
        var carSlots = Slots(request.EstimatedCarSlots, "Số chỗ ô tô");
        var motorbikeSlots = Slots(request.EstimatedMotorbikeSlots, "Số chỗ xe máy");
        // US-053 AC1: form công khai bắt buộc tài khoản nhận tiền (Admin nhập hộ qua điện thoại thì không).
        var payoutBank = BankAccount.Create(request.PayoutBank?.Bin, request.PayoutBank?.Name, request.PayoutBank?.AccountNumber,
            request.PayoutBank?.AccountName);

        PartnerDocumentRules.EnsureSet(documents);
        var detected = documents.Select(d => (Upload: d, Kind: PartnerDocumentRules.Detect(d))).ToList();

        // Không đăng nhập: applicantUserId = 0 không khớp hồ sơ nào, chỉ so mã số thuế / email.
        if (await repository.HasOpenApplicationAsync(applicant?.UserId ?? 0, taxCode, email, cancellationToken))
            throw new ConflictException(
                "Đã có hồ sơ đối tác đang được xử lý với mã số thuế / email này. Vui lòng chờ Admin phản hồi hoặc gọi hotline 1900 6868.");

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var app = PartnerApplication.Submit(string.Empty, now);
        app.ApplicantUserId = applicant?.UserId;
        app.FullName = fullName;
        app.Email = email;
        app.Phone = phone;
        app.Position = Optional(request.Position, "Chức vụ", 100);
        app.BusinessType = businessType;
        app.BusinessName = businessName;
        app.TaxCode = taxCode;
        app.BusinessAddress = businessAddress;
        app.LegalRepresentativeName = representative;
        app.LegalRepresentativePosition = Optional(request.LegalRepresentativePosition, "Chức vụ người đại diện", 100);
        app.LotCount = lotCount;
        app.PrimaryLotAddress = primaryLotAddress;
        app.EstimatedCarSlots = carSlots;
        app.EstimatedMotorbikeSlots = motorbikeSlots;
        app.OperatingHours = Optional(request.OperatingHours, "Giờ hoạt động", 100);
        // Mã hóa trước khi ghi file: thiếu khóa thì dừng sớm.
        var identity = RepresentativeIdentity.Parse(request.LegalRepresentativeIdNumber, request.LegalRepresentativeDateOfBirth,
            ContractSupport.TodayInVietnam(now), request.RepresentativeCard);
        identity.EnsureComplete();
        identity.ApplyTo(app, cipher);
        app.SetPayoutBank(payoutBank);

        // Khóa file do server sinh (thư mục GUID vì hồ sơ chưa có id), không dùng tên file của client.
        var folder = $"partner-applications/{Guid.NewGuid():N}";
        var saved = new List<string>();
        var entities = new List<PartnerApplicationDocument>();
        string code;
        try
        {
            var index = 0;
            foreach (var (upload, kind) in detected)
            {
                index++;
                var key = $"{folder}/{PartnerDocumentRules.Slug(upload.Type)}-{index}{kind.Extension}";
                await storage.SaveAsync(key, upload.File.Content, cancellationToken);
                saved.Add(key);
                var fileName = PartnerDocumentRules.SafeFileName(upload.File.FileName, $"{PartnerDocumentRules.Slug(upload.Type)}{kind.Extension}");
                entities.Add(PartnerApplicationDocument.Create(app, upload.Type, key, kind.ContentType, fileName,
                    upload.File.Content.Length, ContractSupport.Sha256Hex(upload.File.Content)));
            }

            code = await repository.AddWithNewCodeAsync(app, entities, now.Year, cancellationToken, saved => new AuditLog
            {
                SourceService = "AdminService",
                UserId = applicant?.UserId,
                Action = $"{PartnerApplicationAudit.EntityName}.Submitted",
                EntityName = PartnerApplicationAudit.EntityName,
                EntityId = saved.Id.ToString(CultureInfo.InvariantCulture),
                NewValuesJson = JsonSerializer.Serialize(new
                {
                    code = saved.Code,
                    status = saved.Status.ToString(),
                    businessName = saved.BusinessName,
                    taxCode = saved.TaxCode,
                    lotCount = saved.LotCount,
                    documentCount = entities.Count,
                }, Json),
                Reason = applicant is null ? "Đối tác tự nộp qua form đăng ký" : "Đối tác tự nộp qua form đăng ký (đã đăng nhập)",
            });
        }
        catch
        {
            foreach (var key in saved)
            {
                try { await storage.DeleteAsync(key, CancellationToken.None); }
                catch (IOException) { /* dọn file thất bại không che lỗi gốc */ }
            }
            throw;
        }

        await alerts.RaiseAsync("PARTNER_APPLICATION_SUBMITTED", "Hồ sơ đối tác mới",
            $"{app.BusinessName} ({code}) vừa nộp hồ sơ đăng ký đối tác.", $"/admin/operations/partner-onboarding/{app.Id}");
        return new PartnerApplicationReceiptDto(code, app.Status.ToString(), now);
    }

    private static string Text(string? value, string field, int max)
    {
        var text = value?.Trim();
        if (string.IsNullOrEmpty(text)) throw new ValidationException($"{field} không được để trống.");
        if (text.Length > max) throw new ValidationException($"{field} tối đa {max} ký tự.");
        return text;
    }

    private static string? Optional(string? value, string field, int max)
    {
        var text = value?.Trim();
        if (string.IsNullOrEmpty(text)) return null;
        if (text.Length > max) throw new ValidationException($"{field} tối đa {max} ký tự.");
        return text;
    }

    private static string Email(string? value)
    {
        var text = Text(value, "Email", 254).ToLowerInvariant();
        if (!MailAddress.TryCreate(text, out var parsed) || parsed.Address != text || !text.Contains('.'))
            throw new ValidationException("Email không hợp lệ.");
        return text;
    }

    private static string Phone(string? value)
    {
        var text = Regex.Replace(Text(value, "Số điện thoại", 20), @"[\s.\-]", string.Empty);
        if (!PhonePattern().IsMatch(text)) throw new ValidationException("Số điện thoại không hợp lệ (ví dụ 0901234567).");
        return text;
    }

    private static string TaxCode(string? value)
    {
        var text = Text(value, "Mã số thuế", 20).Replace(" ", string.Empty);
        if (!TaxCodePattern().IsMatch(text)) throw new ValidationException("Mã số thuế phải gồm 10 số hoặc 10 số kèm -3 số chi nhánh.");
        return text;
    }

    private static int? Slots(int? value, string field) => value switch
    {
        null => null,
        < 0 or > 10_000 => throw new ValidationException($"{field} phải từ 0 đến 10.000."),
        _ => value,
    };

    [GeneratedRegex(@"^(\+84|0)\d{9,10}$")]
    private static partial Regex PhonePattern();

    [GeneratedRegex(@"^\d{10}(-\d{3})?$")]
    private static partial Regex TaxCodePattern();
}

// ===== USE CASE: người nộp xem hồ sơ của mình =====

public interface IListMyPartnerApplicationsUseCase
{
    Task<IReadOnlyList<MyPartnerApplicationDto>> ExecuteAsync(int applicantUserId, CancellationToken cancellationToken = default);
}

/// <summary>US-053: người nộp theo dõi hồ sơ (chờ duyệt / cần bổ sung / bị từ chối…). Không trả giấy tờ – chỉ Admin xem giấy tờ.</summary>
public sealed class ListMyPartnerApplicationsUseCase(IPartnerRegistrationRepository repository) : IListMyPartnerApplicationsUseCase
{
    public Task<IReadOnlyList<MyPartnerApplicationDto>> ExecuteAsync(int applicantUserId, CancellationToken cancellationToken = default)
    {
        if (applicantUserId <= 0) throw new ValidationException("Tài khoản không hợp lệ.");
        return repository.ListByApplicantAsync(applicantUserId, cancellationToken);
    }
}

// ===== USE CASE: Admin xem giấy tờ =====

public interface IListPartnerDocumentsUseCase
{
    Task<IReadOnlyList<PartnerDocumentDto>> ExecuteAsync(int applicationId, CancellationToken cancellationToken = default);
}

/// <summary>US-053 / US-116: Admin xem danh sách giấy tờ của hồ sơ đối tác.</summary>
public sealed class ListPartnerDocumentsUseCase(IPartnerDocumentQueries queries) : IListPartnerDocumentsUseCase
{
    public async Task<IReadOnlyList<PartnerDocumentDto>> ExecuteAsync(int applicationId, CancellationToken cancellationToken = default)
    {
        if (applicationId <= 0) throw new ValidationException("id phải là số nguyên dương.");
        if (!await queries.ApplicationExistsAsync(applicationId, cancellationToken)) throw new NotFoundException("Hồ sơ đối tác", applicationId);
        var rows = await queries.ListAsync(applicationId, cancellationToken);
        return rows.Select(r => new PartnerDocumentDto(r.Id, r.DocumentType.ToString(), r.OriginalFileName, r.ContentType, r.SizeBytes,
            r.CreatedAtUtc)).ToList();
    }
}

public interface IGetPartnerDocumentFileUseCase
{
    Task<ContractFileResult> ExecuteAsync(int applicationId, int documentId, CancellationToken cancellationToken = default);
}

/// <summary>US-053 / US-116: Admin mở một giấy tờ (nội dung file). File mất trong kho → 404.</summary>
public sealed class GetPartnerDocumentFileUseCase(IPartnerDocumentQueries queries, IFileStorage storage) : IGetPartnerDocumentFileUseCase
{
    public async Task<ContractFileResult> ExecuteAsync(int applicationId, int documentId, CancellationToken cancellationToken = default)
    {
        if (applicationId <= 0 || documentId <= 0) throw new ValidationException("id phải là số nguyên dương.");
        var doc = await queries.FindAsync(applicationId, documentId, cancellationToken)
                  ?? throw new NotFoundException("Giấy tờ", documentId);
        var content = await storage.ReadAsync(doc.FileKey, cancellationToken) ?? throw new NotFoundException("File giấy tờ", documentId);
        return new ContractFileResult(content, doc.ContentType, doc.OriginalFileName);
    }
}
