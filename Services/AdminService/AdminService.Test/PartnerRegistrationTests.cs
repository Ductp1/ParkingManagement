using AdminService.Application.Features.PartnerOnboarding;
using AdminService.Domain.Entities;
using AdminService.Domain.Enums;
using ParkingManagement.SharedKernel.Exceptions;

namespace AdminService.Test;

// US-053: form public đăng ký đối tác chủ bãi + giấy tờ pháp lý (fake repository / storage, không cần database).
public class PartnerRegistrationTests
{
    private static readonly DateTime Now = new(2026, 11, 13, 3, 0, 0, DateTimeKind.Utc);

    /// <summary>Tài xế đã đăng nhập (driver2) – người nộp lấy từ JWT.</summary>
    private static readonly PartnerApplicant Applicant = new(UserId: 6, IsLotOwner: false);
    private static readonly byte[] Pdf = [.. "%PDF-1.7\n"u8, 1, 2, 3];
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 9, 9];

    private static SubmitPartnerApplicationRequest Valid(bool consent = true) => new(
        "Nguyễn Văn An", "An.Nguyen@BaiXe.vn", "090 123 4567", "Giám đốc", PartnerBusinessType.Company, "Công ty TNHH Bãi xe An Phú",
        "0312345678", "12 Lê Lợi, Quận 1, TP.HCM", "Nguyễn Văn An", "Giám đốc", 2, "45 Nguyễn Huệ, Quận 1", 40, 120, "06:00-22:00",
        consent, "079090001234", new DateOnly(1990, 5, 20),
        new PartnerBankAccountRequest("970436", "Vietcombank", "0011000000099", "CONG TY TNHH BAI XE AN PHU"),
        PartnerApplicationSubmitTests.Card);

    private static PartnerDocumentUpload Doc(PartnerDocumentType type, byte[] content, string name = "giay-to.pdf")
        => new(type, new UploadedFile(name, content.Length, content));

    private static List<PartnerDocumentUpload> ValidDocs() =>
    [
        Doc(PartnerDocumentType.BusinessLicense, Pdf, @"C:\Users\an\Desktop\dkkd.pdf"),
        Doc(PartnerDocumentType.LotLegalProof, Pdf, "hop-dong-thue.pdf"),
        Doc(PartnerDocumentType.IdCardFront, Png, "cccd-truoc.png"),
        Doc(PartnerDocumentType.IdCardBack, Png, "cccd-sau.png"),
    ];

    private sealed class FakeStorage : IFileStorage
    {
        public Dictionary<string, byte[]> Files { get; } = [];
        public Task SaveAsync(string key, byte[] content, CancellationToken cancellationToken) { Files[key] = content; return Task.CompletedTask; }
        public Task<byte[]?> ReadAsync(string key, CancellationToken cancellationToken) => Task.FromResult(Files.GetValueOrDefault(key));
        public Task DeleteAsync(string key, CancellationToken cancellationToken) { Files.Remove(key); return Task.CompletedTask; }
    }

    private sealed class FakeRepository : IPartnerRegistrationRepository
    {
        public bool HasOpen { get; init; }
        public bool FailOnSave { get; init; }
        public PartnerApplication? Saved { get; private set; }
        public IReadOnlyList<PartnerApplicationDocument> SavedDocuments { get; private set; } = [];
        public AuditLog? Audit { get; private set; }
        public int? CheckedApplicantUserId { get; private set; }

        public Task<bool> HasOpenApplicationAsync(int applicantUserId, string taxCode, string email, CancellationToken cancellationToken)
        {
            CheckedApplicantUserId = applicantUserId;
            return Task.FromResult(HasOpen);
        }

        public Task<IReadOnlyList<MyPartnerApplicationDto>> ListByApplicantAsync(int applicantUserId, CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyList<MyPartnerApplicationDto>>(Saved?.ApplicantUserId == applicantUserId
                ? [new MyPartnerApplicationDto(Saved.Code, Saved.Status.ToString(), Saved.BusinessName, Saved.TaxCode, SavedDocuments.Count,
                    null, null, Now, null)]
                : []);

        public Task<string> AddWithNewCodeAsync(PartnerApplication application, IReadOnlyList<PartnerApplicationDocument> documents, int year,
            CancellationToken cancellationToken, Func<PartnerApplication, AuditLog>? buildAuditLog = null)
        {
            if (FailOnSave) throw new InvalidOperationException("database down");
            application.Code = $"PA-{year}-0013";
            typeof(PartnerApplication).BaseType!.GetProperty("Id")!.SetValue(application, 13);
            Saved = application;
            SavedDocuments = documents;
            Audit = buildAuditLog?.Invoke(application);
            return Task.FromResult(application.Code);
        }
    }

    private static SubmitPartnerApplicationUseCase UseCase(FakeRepository repository, FakeStorage storage)
        => new(repository, storage, new FixedClock(), TestAdminAlerts.Create(), TestIdCipher.Instance);

    private sealed class FixedClock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(Now);
    }

    [Fact] // US-116: số CCCD lưu mã hóa, không vào audit; form công khai bắt buộc và phải đủ 18 tuổi.
    public async Task Submit_encrypts_representative_id_and_requires_valid_identity()
    {
        var repository = new FakeRepository();
        await UseCase(repository, new FakeStorage()).ExecuteAsync(Applicant, Valid(), ValidDocs());

        var saved = repository.Saved!;
        Assert.Equal(TestIdCipher.Instance.Encrypt("079090001234"), saved.LegalRepresentativeIdNumberEncrypted);
        Assert.Equal(new DateOnly(1990, 5, 20), saved.LegalRepresentativeDateOfBirth);
        Assert.DoesNotContain("079090001234", repository.Audit!.NewValuesJson);

        foreach (var bad in new[]
                 {
                     Valid() with { LegalRepresentativeIdNumber = null }, Valid() with { LegalRepresentativeDateOfBirth = null },
                     Valid() with { LegalRepresentativeIdNumber = "123" },
                     Valid() with { LegalRepresentativeDateOfBirth = new DateOnly(2020, 1, 1) },
                 })
        {
            var storage = new FakeStorage();
            await Assert.ThrowsAsync<ValidationException>(() => UseCase(new FakeRepository(), storage).ExecuteAsync(Applicant, bad, ValidDocs()));
            Assert.Empty(storage.Files);
        }
    }

    [Fact] // US-053 AC1: form công khai bắt buộc tài khoản nhận tiền; số tài khoản không vào audit; sai → 400, không ghi file.
    public async Task Submit_requires_a_valid_payout_account()
    {
        var repository = new FakeRepository();
        await UseCase(repository, new FakeStorage()).ExecuteAsync(null, Valid(), ValidDocs());
        Assert.Equal(("970436", "0011000000099"), (repository.Saved!.PayoutBankBin, repository.Saved.PayoutBankAccountNumber));
        Assert.DoesNotContain("0011000000099", repository.Audit!.NewValuesJson);

        foreach (var bad in new[] { Valid().PayoutBank! with { AccountNumber = "12345" }, Valid().PayoutBank! with { AccountName = " " }, null })
        {
            var storage = new FakeStorage();
            await Assert.ThrowsAsync<ValidationException>(() =>
                UseCase(new FakeRepository(), storage).ExecuteAsync(null, Valid() with { PayoutBank = bad }, ValidDocs()));
            Assert.Empty(storage.Files);
        }
    }

    [Fact] // Admin được báo sau khi hồ sơ đã lưu; NotificationService lỗi thì hồ sơ vẫn nộp thành công.
    public async Task Submit_notifies_admin_and_survives_notification_failure()
    {
        var notifications = new FakeNotificationClient();
        await new SubmitPartnerApplicationUseCase(new FakeRepository(), new FakeStorage(), new FixedClock(),
            TestAdminAlerts.Create(notifications), TestIdCipher.Instance).ExecuteAsync(Applicant, Valid(), ValidDocs());
        var sent = Assert.Single(notifications.Sent);
        Assert.Equal("PARTNER_APPLICATION_SUBMITTED", sent.TemplateKey);
        Assert.Contains("/admin/operations/partner-onboarding/13", sent.DataJson);

        notifications.Failure = new InvalidOperationException("down");
        var storage = new FakeStorage();
        var receipt = await new SubmitPartnerApplicationUseCase(new FakeRepository(), storage, new FixedClock(),
            TestAdminAlerts.Create(notifications), TestIdCipher.Instance).ExecuteAsync(Applicant, Valid(), ValidDocs());
        Assert.Equal("PA-2026-0013", receipt.Code);
    }

    [Fact] // AC: nộp đủ thông tin + giấy tờ → hồ sơ Submitted chờ Admin thẩm định, file lưu bằng khóa do server sinh.
    public async Task Submit_valid_application_stores_documents_and_waits_for_review()
    {
        var repository = new FakeRepository();
        var storage = new FakeStorage();

        var receipt = await UseCase(repository, storage).ExecuteAsync(Applicant, Valid(), ValidDocs());

        Assert.Equal("PA-2026-0013", receipt.Code);
        Assert.Equal(nameof(PartnerApplicationStatus.Submitted), receipt.Status);
        var app = repository.Saved!;
        Assert.Equal(PartnerApplicationStatus.Submitted, app.Status);
        Assert.Equal(6, app.ApplicantUserId);                       // hồ sơ gắn với tài khoản đã đăng nhập
        Assert.Equal("an.nguyen@baixe.vn", app.Email);
        Assert.Equal("0901234567", app.Phone);
        Assert.Equal(Now, app.ConsentAcceptedAtUtc);
        Assert.Null(app.BusinessLicenseUrl);                         // không lưu URL do client gửi

        Assert.Equal(4, repository.SavedDocuments.Count);
        var license = repository.SavedDocuments[0];
        Assert.Equal(PartnerDocumentType.BusinessLicense, license.DocumentType);
        Assert.Equal("application/pdf", license.ContentType);
        Assert.Equal("dkkd.pdf", license.OriginalFileName);         // bỏ đường dẫn máy người nộp
        Assert.Matches(@"^partner-applications/[0-9a-f]{32}/business-license-1\.pdf$", license.FileKey);
        Assert.Equal(PartnerDocumentType.IdCardFront, repository.SavedDocuments[2].DocumentType);
        Assert.Equal("image/png", repository.SavedDocuments[2].ContentType);
        Assert.Matches(@"/id-card-back-4\.png$", repository.SavedDocuments[3].FileKey);
        Assert.Equal(64, license.Sha256.Length);
        Assert.Equal(Pdf, storage.Files[license.FileKey]);
    }

    [Fact] // US-116 T1: chủ bãi CHƯA có tài khoản vẫn nộp được – hồ sơ không gắn tài khoản, Admin duyệt xong mới cấp (link kích hoạt).
    public async Task Anonymous_submit_creates_submitted_application_without_account()
    {
        var repository = new FakeRepository();
        var storage = new FakeStorage();

        var receipt = await UseCase(repository, storage).ExecuteAsync(null, Valid(), ValidDocs());

        Assert.Equal(("PA-2026-0013", nameof(PartnerApplicationStatus.Submitted)), (receipt.Code, receipt.Status));
        var app = repository.Saved!;
        Assert.Null(app.ApplicantUserId);
        Assert.Equal(4, repository.SavedDocuments.Count);
        Assert.Equal(4, storage.Files.Count);
        Assert.Equal(0, repository.CheckedApplicantUserId);          // không đăng nhập: chỉ so trùng mã số thuế / email
    }

    [Fact] // Nộp hồ sơ ghi audit log cùng transaction: không đăng nhập thì không có người thực hiện.
    public async Task Submit_writes_audit_log_with_or_without_account()
    {
        var anonymous = new FakeRepository();
        await UseCase(anonymous, new FakeStorage()).ExecuteAsync(null, Valid(), ValidDocs());
        Assert.Equal("PartnerApplication.Submitted", anonymous.Audit!.Action);
        Assert.Equal(("PartnerApplication", "13"), (anonymous.Audit.EntityName, anonymous.Audit.EntityId));
        Assert.Null(anonymous.Audit.UserId);
        Assert.Contains("\"documentCount\":4", anonymous.Audit.NewValuesJson);

        var loggedIn = new FakeRepository();
        await UseCase(loggedIn, new FakeStorage()).ExecuteAsync(Applicant, Valid(), ValidDocs());
        Assert.Equal(6, loggedIn.Audit!.UserId);
    }

    [Fact] // Không đăng nhập + trùng hồ sơ đang xử lý → 409, không ghi file.
    public async Task Anonymous_submit_duplicate_of_open_application_is_conflict()
    {
        var storage = new FakeStorage();
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            UseCase(new FakeRepository { HasOpen = true }, storage).ExecuteAsync(null, Valid(), ValidDocs()));
        Assert.Contains("mã số thuế / email", ex.Message);
        Assert.DoesNotContain("PA-2026", ex.Message);                   // form public không lộ mã hồ sơ của người khác
        Assert.Empty(storage.Files);
    }
    }

    [Theory] // Thiếu giấy tờ bắt buộc → 400, không ghi file nào.
    [InlineData(PartnerDocumentType.BusinessLicense, "giấy đăng ký kinh doanh")]
    [InlineData(PartnerDocumentType.LotLegalProof, "giấy tờ pháp lý mặt bằng")]
    [InlineData(PartnerDocumentType.IdCardFront, "ảnh CCCD mặt trước")]
    [InlineData(PartnerDocumentType.IdCardBack, "ảnh CCCD mặt sau")]
    public async Task Submit_without_required_document_is_rejected(PartnerDocumentType missing, string message)
    {
        var storage = new FakeStorage();
        var docs = ValidDocs().Where(d => d.Type != missing).ToList();

        var ex = await Assert.ThrowsAsync<ValidationException>(() => UseCase(new FakeRepository(), storage).ExecuteAsync(Applicant, Valid(), docs));

        Assert.Contains(message, ex.Message);
        Assert.Empty(storage.Files);
    }

    [Fact] // File đổi đuôi .pdf nhưng nội dung không phải PDF / ảnh → 400.
    public async Task Submit_with_fake_pdf_is_rejected()
    {
        var docs = ValidDocs();
        docs[0] = Doc(PartnerDocumentType.BusinessLicense, "<script>alert(1)</script>"u8.ToArray(), "dkkd.pdf");
        var storage = new FakeStorage();

        var ex = await Assert.ThrowsAsync<ValidationException>(() => UseCase(new FakeRepository(), storage).ExecuteAsync(Applicant, Valid(), docs));

        Assert.Contains("PDF, JPG hoặc PNG", ex.Message);
        Assert.Empty(storage.Files);
    }

    [Fact] // File > 10 MB → 400.
    public async Task Submit_with_oversized_document_is_rejected()
    {
        var docs = ValidDocs();
        docs[2] = new PartnerDocumentUpload(PartnerDocumentType.IdCardFront,
            new UploadedFile("cccd-truoc.png", PartnerDocumentRules.MaxFileBytes + 1, []));

        var ex = await Assert.ThrowsAsync<ValidationException>(() => UseCase(new FakeRepository(), new FakeStorage()).ExecuteAsync(Applicant, Valid(), docs));
        Assert.Contains("10 MB", ex.Message);
    }

    [Fact] // Quá 8 file → 400.
    public async Task Submit_with_too_many_documents_is_rejected()
    {
        var docs = ValidDocs();
        for (var i = 0; i < 5; i++) docs.Add(Doc(PartnerDocumentType.Other, Pdf));

        var ex = await Assert.ThrowsAsync<ValidationException>(() => UseCase(new FakeRepository(), new FakeStorage()).ExecuteAsync(Applicant, Valid(), docs));
        Assert.Contains("Tối đa 8 file", ex.Message);
    }

    [Theory] // CCCD phải là ảnh: nộp PDF cho mặt trước / mặt sau → 400.
    [InlineData(2)]
    [InlineData(3)]
    public async Task Submit_with_pdf_as_id_card_side_is_rejected(int index)
    {
        var docs = ValidDocs();
        docs[index] = Doc(docs[index].Type, Pdf, "cccd.pdf");

        var ex = await Assert.ThrowsAsync<ValidationException>(() => UseCase(new FakeRepository(), new FakeStorage()).ExecuteAsync(Applicant, Valid(), docs));
        Assert.Contains("chỉ nhận ảnh JPG hoặc PNG", ex.Message);
    }

    [Fact] // Mỗi mặt CCCD đúng 1 ảnh.
    public async Task Submit_with_two_front_id_card_images_is_rejected()
    {
        var docs = ValidDocs();
        docs.Add(Doc(PartnerDocumentType.IdCardFront, Png, "cccd-truoc-2.png"));

        var ex = await Assert.ThrowsAsync<ValidationException>(() => UseCase(new FakeRepository(), new FakeStorage()).ExecuteAsync(Applicant, Valid(), docs));
        Assert.Contains("chỉ tải lên 1 ảnh", ex.Message);
    }

    [Fact] // Không đồng ý điều khoản → 400.
    public async Task Submit_without_consent_is_rejected()
        => await Assert.ThrowsAsync<ValidationException>(
            () => UseCase(new FakeRepository(), new FakeStorage()).ExecuteAsync(Applicant, Valid(consent: false), ValidDocs()));

    [Theory] // Dữ liệu sai định dạng → 400.
    [InlineData("taxCode", "12345", "Mã số thuế")]
    [InlineData("email", "khong-phai-email", "Email")]
    [InlineData("phone", "12ab", "Số điện thoại")]
    public async Task Submit_with_invalid_field_is_rejected(string field, string value, string message)
    {
        var request = field switch
        {
            "taxCode" => Valid() with { TaxCode = value },
            "email" => Valid() with { Email = value },
            _ => Valid() with { Phone = value },
        };

        var ex = await Assert.ThrowsAsync<ValidationException>(() => UseCase(new FakeRepository(), new FakeStorage()).ExecuteAsync(Applicant, request, ValidDocs()));
        Assert.Contains(message, ex.Message);
    }

    [Fact] // Đã có hồ sơ đang chờ cùng MST / email → 409, không ghi file.
    public async Task Submit_when_open_application_exists_is_conflict()
    {
        var storage = new FakeStorage();
        await Assert.ThrowsAsync<ConflictException>(
            () => UseCase(new FakeRepository { HasOpen = true }, storage).ExecuteAsync(Applicant, Valid(), ValidDocs()));
        Assert.Empty(storage.Files);
    }

    [Fact] // Tài khoản đã là chủ bãi không nộp hồ sơ đối tác nữa → 409, không ghi file.
    public async Task Submit_by_existing_lot_owner_is_conflict()
    {
        var storage = new FakeStorage();
        var ex = await Assert.ThrowsAsync<ConflictException>(
            () => UseCase(new FakeRepository(), storage).ExecuteAsync(Applicant with { IsLotOwner = true }, Valid(), ValidDocs()));
        Assert.Contains("đã là chủ bãi", ex.Message);
        Assert.Empty(storage.Files);
    }

    [Fact] // Người nộp xem lại hồ sơ của mình (chỉ trạng thái, không có giấy tờ); tài khoản khác không thấy.
    public async Task Applicant_lists_own_applications_only()
    {
        var repository = new FakeRepository();
        await UseCase(repository, new FakeStorage()).ExecuteAsync(Applicant, Valid(), ValidDocs());

        var mine = await new ListMyPartnerApplicationsUseCase(repository).ExecuteAsync(Applicant.UserId!.Value);
        var others = await new ListMyPartnerApplicationsUseCase(repository).ExecuteAsync(99);

        var item = Assert.Single(mine);
        Assert.Equal("PA-2026-0013", item.Code);
        Assert.Equal("Submitted", item.Status);
        Assert.Equal(4, item.DocumentCount);
        Assert.Empty(others);
    }

    [Fact] // Lưu database lỗi → xóa các file đã ghi, không để file mồ côi.
    public async Task Submit_cleans_up_files_when_database_save_fails()
    {
        var storage = new FakeStorage();
        await Assert.ThrowsAsync<InvalidOperationException>(
            () => UseCase(new FakeRepository { FailOnSave = true }, storage).ExecuteAsync(Applicant, Valid(), ValidDocs()));
        Assert.Empty(storage.Files);
    }

    [Fact] // "Chờ Admin xem xong rồi duyệt": hồ sơ mới nộp chưa cấp tài khoản được; phải bắt đầu thẩm định trước.
    public void New_application_cannot_be_approved_before_admin_starts_review()
    {
        var app = PartnerApplication.Submit("PA-2026-0013", Now);

        Assert.Throws<ConflictException>(app.EnsureCanIssueAccount);
        app.StartReview(adminUserId: 1);
        app.EnsureCanIssueAccount();
        Assert.Equal(PartnerApplicationStatus.UnderReview, app.Status);
    }

    // ===== Admin xem giấy tờ =====

    private sealed class FakeDocumentQueries(params PartnerDocumentRecord[] rows) : IPartnerDocumentQueries
    {
        public Task<bool> ApplicationExistsAsync(int applicationId, CancellationToken cancellationToken)
            => Task.FromResult(applicationId == 7);

        public Task<IReadOnlyList<PartnerDocumentRecord>> ListAsync(int applicationId, CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyList<PartnerDocumentRecord>>(rows.Where(r => r.PartnerApplicationId == applicationId).ToList());

        public Task<PartnerDocumentRecord?> FindAsync(int applicationId, int documentId, CancellationToken cancellationToken)
            => Task.FromResult(rows.FirstOrDefault(r => r.PartnerApplicationId == applicationId && r.Id == documentId));

        /// <summary>Chủ bãi #9 có hồ sơ #7 đã cấp tài khoản.</summary>
        public Task<PartnerApplicationRef?> FindIssuedByOwnerAsync(int ownerProfileId, CancellationToken cancellationToken)
            => Task.FromResult(ownerProfileId == 9 ? new PartnerApplicationRef(7, "PA-2026-0007", "Hộ kinh doanh Mẫu", "1 Đường Mẫu", Now) : null);
    }

    [Fact]
    public async Task Owner_partner_documents_reuse_business_and_id_documents_only_for_own_application()
    {
        var storage = new FakeStorage();
        storage.Files[LicenseRow.FileKey] = Pdf;
        PartnerDocumentRecord other = new(4, 7, PartnerDocumentType.Other, "partner-applications/abc/other.pdf", "application/pdf", "pccc.pdf", 9, Now);
        PartnerDocumentRecord idFront = new(5, 7, PartnerDocumentType.IdCardFront, "partner-applications/abc/front.png", "image/png", "front.png", 9, Now);
        PartnerDocumentRecord foreign = new(6, 8, PartnerDocumentType.BusinessLicense, "partner-applications/x/dkkd.pdf", "application/pdf", "x.pdf", 9, Now);
        var queries = new FakeDocumentQueries(LicenseRow, other, idFront, foreign);
        var useCase = new GetOwnerPartnerDocumentsUseCase(queries, new GetPartnerDocumentFileUseCase(queries, storage));

        var mine = await useCase.ExecuteAsync(9);

        Assert.NotNull(mine);
        Assert.Equal("PA-2026-0007", mine.ApplicationCode);
        Assert.Equal(["BusinessLicense", "IdCardFront"], mine.Documents.Select(d => d.DocumentType));
        Assert.Null(await useCase.ExecuteAsync(10));
        Assert.Equal(Pdf, (await useCase.GetFileAsync(9, 3)).Content);
        await Assert.ThrowsAsync<NotFoundException>(() => useCase.GetFileAsync(9, 6));   // tệp của hồ sơ khác
        await Assert.ThrowsAsync<NotFoundException>(() => useCase.GetFileAsync(10, 3));  // không có hồ sơ đối tác
        await Assert.ThrowsAsync<ValidationException>(() => useCase.ExecuteAsync(0));
    }

    private static readonly PartnerDocumentRecord LicenseRow =
        new(3, 7, PartnerDocumentType.BusinessLicense, "partner-applications/abc/business-license-1.pdf", "application/pdf", "dkkd.pdf", 12, Now);

    [Fact]
    public async Task Admin_lists_and_opens_documents()
    {
        var storage = new FakeStorage();
        storage.Files[LicenseRow.FileKey] = Pdf;
        var queries = new FakeDocumentQueries(LicenseRow);

        var list = await new ListPartnerDocumentsUseCase(queries).ExecuteAsync(7);
        var file = await new GetPartnerDocumentFileUseCase(queries, storage).ExecuteAsync(7, 3);

        Assert.Equal("BusinessLicense", Assert.Single(list).DocumentType);
        Assert.Equal(Pdf, file.Content);
        Assert.Equal("application/pdf", file.ContentType);
        Assert.Equal("dkkd.pdf", file.FileName);
    }

    [Fact] // Giấy tờ của hồ sơ khác / hồ sơ không tồn tại / file mất trong kho → 404.
    public async Task Admin_document_lookups_are_scoped_to_the_application()
    {
        var queries = new FakeDocumentQueries(LicenseRow);
        var storage = new FakeStorage();

        await Assert.ThrowsAsync<NotFoundException>(() => new ListPartnerDocumentsUseCase(queries).ExecuteAsync(8));
        await Assert.ThrowsAsync<NotFoundException>(() => new GetPartnerDocumentFileUseCase(queries, storage).ExecuteAsync(8, 3));
        await Assert.ThrowsAsync<NotFoundException>(() => new GetPartnerDocumentFileUseCase(queries, storage).ExecuteAsync(7, 3));
    }
}
