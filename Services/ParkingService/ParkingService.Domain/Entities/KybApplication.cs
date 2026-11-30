using ParkingManagement.SharedKernel.Domain;
using ParkingManagement.SharedKernel.Enums;
using ParkingManagement.SharedKernel.Exceptions;

namespace ParkingService.Domain.Entities;

/// <summary>[ParkingService] Hồ sơ thẩm định KYB 4 bước (Nghiệp vụ v3 §3.4). UC-26, UC-39. Module: TV5.</summary>
public class KybApplication : BaseEntity
{
    /// <summary>Bãi trên ngưỡng này là Tier 1: bắt buộc khảo sát thực địa trước khi duyệt (US-054, US-055 AC4).</summary>
    public const int FieldSurveySlotThreshold = 50;
    /// <summary>Ảnh hiện trường lệch quá ngưỡng này so với tọa độ bãi → Admin thấy cảnh báo. Chỉ cảnh báo, không chặn nộp.</summary>
    public const double PhotoGpsWarningMeters = 500;

    /// <summary>Lý do từ chối tự động khi chủ bãi bị cấm vì khai báo gian lận (US-056 AC2).</summary>
    public const string OwnerBannedRejectReason = "Chủ bãi bị cấm do khai báo gian lận";

    /// <summary>
    /// Bảng chuyển trạng thái hợp lệ. Phía chủ bãi (US-054) nộp/nháp; phía Admin (US-055) duyệt.
    /// Draft / Submitted / NeedsMoreInfo → Rejected chỉ dành cho <see cref="RejectByOwnerBan"/> (US-056); Admin từ chối thường
    /// vẫn chỉ khi UnderReview (<see cref="Reject"/>). Mọi thao tác Admin đi qua <see cref="MoveTo"/> – một chỗ kiểm tra duy nhất, sai → 409.
    /// </summary>
    private static readonly IReadOnlyDictionary<KybStatus, KybStatus[]> Transitions = new Dictionary<KybStatus, KybStatus[]>
    {
        [KybStatus.Draft] = [KybStatus.Submitted, KybStatus.Rejected],
        [KybStatus.Submitted] = [KybStatus.UnderReview, KybStatus.Rejected],
        [KybStatus.UnderReview] = [KybStatus.Approved, KybStatus.Rejected, KybStatus.NeedsMoreInfo],
        [KybStatus.NeedsMoreInfo] = [KybStatus.Draft, KybStatus.Submitted, KybStatus.Rejected],
        [KybStatus.Rejected] = [KybStatus.Draft, KybStatus.Submitted],
        [KybStatus.Approved] = [],
    };

    public int ParkingLotId { get; set; }
    public KybStatus Status { get; set; } = KybStatus.Draft;

    // Bước 1 – Pháp lý
    public string? BusinessLicenseUrl { get; set; }
    /// <summary>
    /// Q7 (30/11): ĐKKD + CCCD dùng bản đã nộp trong hồ sơ đối tác (AdminService) – chỉ tham chiếu, không sao chép tệp.
    /// True thì BusinessLicenseUrl bỏ trống; Admin xem giấy tờ đối tác ngay trong KYB review.
    /// </summary>
    public bool BusinessLicenseFromPartner { get; set; }
    // Bước 2 – Địa điểm (ảnh thực tế + GPS EXIF)
    public string? SitePhotoUrlsJson { get; set; }
    public double? PhotoLatitude { get; set; }
    public double? PhotoLongitude { get; set; }
    // Bước 3 – PCCC
    public string? FireSafetyCertificateUrl { get; set; }
    // Bước 4 – Khảo sát thực địa (bắt buộc với bãi > 50 chỗ)
    public bool FieldSurveyRequired { get; set; }
    public DateTime? FieldSurveyAtUtc { get; set; }
    public string? FieldSurveyNote { get; set; }
    /// <summary>Admin xác nhận đã khảo sát thực địa (US-055 AC4). Null = chưa khảo sát.</summary>
    public DateTime? FieldSurveyCompletedAtUtc { get; set; }
    /// <summary>Kết quả khảo sát: true = đạt, false = không đạt (chặn duyệt). Null = chưa khảo sát hoặc dữ liệu cũ chỉ có ghi chú.</summary>
    public bool? FieldSurveyPassed { get; set; }
    /// <summary>Người đi khảo sát (họ tên, có thể là nhân viên hiện trường không có tài khoản). Admin ghi kết quả có trong audit log.</summary>
    public string? FieldSurveyorName { get; set; }
    /// <summary>Ảnh / PDF biên bản khảo sát Admin đính kèm (JSON mảng URL).</summary>
    public string? SurveyReportUrlsJson { get; set; }
    public const int MaxSurveyReports = 10;

    public DateTime? SubmittedAtUtc { get; set; }
    /// <summary>Admin đang/đã thẩm định (gán khi bắt đầu xem xét, cập nhật khi quyết định).</summary>
    public int? ReviewedByUserId { get; set; }
    public DateTime? ReviewedAtUtc { get; set; }
    public string? RejectReason { get; set; }
    /// <summary>Ghi chú của Admin: nội dung yêu cầu bổ sung (NeedsMoreInfo) hoặc ghi chú khi duyệt.</summary>
    public string? ReviewNote { get; set; }

    /// <summary>Optimistic concurrency (ServiceDbContext đóng dấu mỗi lần lưu): hai Admin thao tác cùng lúc → người sau nhận 409.</summary>
    public byte[] RowVersion { get; set; } = [];

    public ParkingLot ParkingLot { get; set; } = null!;

    public static bool IsFieldSurveyMandatory(int totalSlots) => totalSlots > FieldSurveySlotThreshold;

    public static bool CanMove(KybStatus from, KybStatus to) => Transitions.TryGetValue(from, out var targets) && targets.Contains(to);

    // ===================== Thao tác Admin (US-055) =====================

    /// <summary>Submitted → UnderReview; người thẩm định = Admin trong token.</summary>
    public void StartReview(int adminUserId)
    {
        EnsureAdmin(adminUserId);
        MoveTo(KybStatus.UnderReview);
        ReviewedByUserId = adminUserId;
        ReviewedAtUtc = null;
        ReviewNote = null;
    }

    /// <summary>Lên (hoặc dời) lịch khảo sát thực địa khi đang thẩm định; xóa kết quả khảo sát cũ.</summary>
    public void ScheduleFieldSurvey(DateTime surveyAtUtc, string? note, DateTime nowUtc)
    {
        EnsureStatus(KybStatus.UnderReview, "lên lịch khảo sát thực địa");
        if (surveyAtUtc <= nowUtc)
            throw new ValidationException("Thời gian khảo sát thực địa phải ở trong tương lai.");
        FieldSurveyRequired = true;
        FieldSurveyAtUtc = surveyAtUtc;
        FieldSurveyNote = SurveyNote(note, required: false);
        FieldSurveyCompletedAtUtc = null;
        FieldSurveyPassed = null;
        FieldSurveyorName = null;
        SurveyReportUrlsJson = null;
    }

    /// <summary>Ghi nhận đã khảo sát thực địa (sau giờ hẹn): đạt / không đạt, người khảo sát, ghi chú.</summary>
    public void RecordFieldSurveyResult(bool passed, string surveyorName, string note, DateTime nowUtc,
        IReadOnlyList<string>? reportUrls = null)
    {
        EnsureStatus(KybStatus.UnderReview, "ghi nhận kết quả khảo sát");
        if (FieldSurveyAtUtc is null)
            throw new ConflictException("Hồ sơ chưa có lịch khảo sát thực địa.");
        if (FieldSurveyAtUtc > nowUtc)
            throw new ConflictException("Chưa tới giờ khảo sát thực địa đã hẹn.");
        var surveyor = Normalize(surveyorName) ?? throw new ValidationException("Người khảo sát không được để trống.");
        if (surveyor.Length > 200) throw new ValidationException("Tên người khảo sát tối đa 200 ký tự.");
        FieldSurveyNote = SurveyNote(note, required: true);
        FieldSurveyPassed = passed;
        FieldSurveyorName = surveyor;
        var reports = reportUrls ?? [];
        // Chỉ nhận tệp đã tải lên kho KYB của chính bãi này: URL ngoài / của bãi khác bị từ chối.
        var prefix = $"/api/v1/parking-lots/{ParkingLotId}/kyb/documents/";
        if (reports.Count > MaxSurveyReports) throw new ValidationException($"Tối đa {MaxSurveyReports} tệp biên bản khảo sát.");
        if (reports.Any(u => u is null || !u.StartsWith(prefix, StringComparison.Ordinal) || u[prefix.Length..].Contains('/')
                || u.Contains("..", StringComparison.Ordinal)))
            throw new ValidationException("Tệp biên bản phải được tải lên cho đúng bãi này.");
        SurveyReportUrlsJson = reports.Count == 0 ? null : System.Text.Json.JsonSerializer.Serialize(reports);
        FieldSurveyCompletedAtUtc = nowUtc;
    }

    /// <summary>
    /// UnderReview → Approved và bãi PendingApproval → Active (US-055 AC2). Từ design v9 (US-116) việc duyệt diễn ra khi hợp đồng bãi
    /// được ký (AdminService gọi approve kèm số hợp đồng). Bãi phải đang chờ duyệt; bãi Tier 1 phải đã khảo sát thực địa (AC4);
    /// bãi phải có ít nhất 1 ô đỗ đang hoạt động (sơ đồ).
    /// </summary>
    public void Approve(int adminUserId, ParkingLot lot, int activeSlotCount, string? note, DateTime nowUtc)
    {
        EnsureAdmin(adminUserId);
        if (lot.Id != ParkingLotId) throw new ArgumentException("Bãi đỗ không khớp hồ sơ KYB.", nameof(lot));
        EnsureStatus(KybStatus.UnderReview, "duyệt");
        if (lot.Status != ParkingLotStatus.PendingApproval)
            throw new ConflictException($"Bãi đang ở trạng thái {lot.Status}, không phải chờ duyệt.");
        if (IsFieldSurveyMandatory(lot.TotalSlots) && FieldSurveyCompletedAtUtc is null)
            throw new ConflictException($"Bãi trên {FieldSurveySlotThreshold} chỗ phải được khảo sát thực địa trước khi duyệt.");
        if (FieldSurveyPassed == false)
            throw new ConflictException("Khảo sát thực địa không đạt – hãy yêu cầu bổ sung, dời lịch khảo sát lại hoặc từ chối hồ sơ.");
        if (activeSlotCount <= 0)
            throw new ConflictException("Bãi chưa có sơ đồ ô đỗ đang hoạt động, chưa thể duyệt.");

        lot.Activate(activeSlotCount);
        MoveTo(KybStatus.Approved);
        ReviewedByUserId = adminUserId;
        ReviewedAtUtc = nowUtc;
        ReviewNote = Normalize(note);
        RejectReason = null;
    }

    /// <summary>
    /// Dữ liệu cũ (design v8): KYB đã Approved nhưng bãi còn PendingApproval → kích hoạt bãi khi hợp đồng được ký.
    /// Idempotent: bãi đã Active thì trả false, không đổi gì.
    /// </summary>
    public bool ActivateLot(ParkingLot lot, int activeSlotCount)
    {
        if (lot.Id != ParkingLotId) throw new ArgumentException("Bãi đỗ không khớp hồ sơ KYB.", nameof(lot));
        if (Status != KybStatus.Approved)
            throw new ConflictException($"Hồ sơ KYB #{Id} chưa được duyệt (trạng thái {Status}), chưa thể kích hoạt bãi.");
        if (lot.Status == ParkingLotStatus.Active)
        {
            if (lot.AvailableSlots == 0 && activeSlotCount > 0)
            {
                var total = Math.Max(lot.TotalSlots, activeSlotCount);
                lot.SetSlotCounters(total, activeSlotCount);
            }
            return false;
        }
        if (activeSlotCount <= 0)
            throw new ConflictException("Bãi chưa có sơ đồ ô đỗ đang hoạt động, chưa thể kích hoạt.");
        lot.Activate(activeSlotCount);
        return true;
    }

    /// <summary>UnderReview → Rejected, lý do bắt buộc; bãi giữ PendingApproval, chủ bãi được nộp lại (US-054).</summary>
    public void Reject(int adminUserId, string reason, DateTime nowUtc)
    {
        EnsureAdmin(adminUserId);
        EnsureStatus(KybStatus.UnderReview, "từ chối");
        MoveTo(KybStatus.Rejected);
        RejectReason = Required(reason, "Lý do từ chối");
        ReviewedByUserId = adminUserId;
        ReviewedAtUtc = nowUtc;
    }

    /// <summary>Hồ sơ KYB còn mở (chưa có kết luận cuối) – bị từ chối tự động khi chủ bãi bị cấm (US-056 AC2).</summary>
    public bool IsOpen => Status is KybStatus.Draft or KybStatus.Submitted or KybStatus.UnderReview or KybStatus.NeedsMoreInfo;

    /// <summary>
    /// US-056 AC2: chủ bãi bị cấm vì khai báo gian lận → hồ sơ đang mở (Draft / Submitted / UnderReview / NeedsMoreInfo)
    /// chuyển Rejected với lý do cố định. Đi qua cùng bảng <see cref="Transitions"/>.
    /// </summary>
    public void RejectByOwnerBan(int adminUserId, DateTime nowUtc)
    {
        EnsureAdmin(adminUserId);
        MoveTo(KybStatus.Rejected);
        RejectReason = OwnerBannedRejectReason;
        ReviewedByUserId = adminUserId;
        ReviewedAtUtc = nowUtc;
    }

    /// <summary>UnderReview → NeedsMoreInfo (US-055 AC3), nội dung cần bổ sung bắt buộc.</summary>
    public void RequestMoreInfo(int adminUserId, string note, DateTime nowUtc)
    {
        EnsureAdmin(adminUserId);
        MoveTo(KybStatus.NeedsMoreInfo);
        ReviewNote = Required(note, "Nội dung cần bổ sung");
        ReviewedByUserId = adminUserId;
        ReviewedAtUtc = nowUtc;
    }

    private void MoveTo(KybStatus target)
    {
        if (!CanMove(Status, target))
            throw new ConflictException($"Không thể chuyển hồ sơ KYB từ trạng thái {Status} sang {target}.");
        Status = target;
    }

    private void EnsureStatus(KybStatus expected, string action)
    {
        if (Status != expected)
            throw new ConflictException($"Chỉ được {action} khi hồ sơ KYB ở trạng thái {expected} (hiện tại: {Status}).");
    }

    private static void EnsureAdmin(int adminUserId)
    {
        if (adminUserId <= 0) throw new ArgumentOutOfRangeException(nameof(adminUserId), "Admin không hợp lệ.");
    }

    private static string Required(string? value, string field)
    {
        var text = Normalize(value) ?? throw new ValidationException($"{field} không được để trống.");
        if (text.Length > 1000) throw new ValidationException($"{field} tối đa 1000 ký tự.");
        return text;
    }

    private static string? SurveyNote(string? value, bool required)
    {
        var text = Normalize(value);
        if (required && text is null) throw new ValidationException("Kết quả khảo sát thực địa không được để trống.");
        if (text is { Length: > 2000 }) throw new ValidationException("Ghi chú khảo sát tối đa 2000 ký tự.");
        return text;
    }

    private static string? Normalize(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
