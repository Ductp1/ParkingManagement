using AdminService.Domain.Entities;
using ParkingManagement.SharedKernel.Exceptions;

namespace AdminService.Application.Features.PartnerOnboarding;

/// <summary>US-116: mã hóa số CCCD người đại diện trước khi lưu database.</summary>
public interface IRepresentativeIdCipher
{
    string Encrypt(string value);
    string Decrypt(string value);
}

/// <summary>
/// Các trường in trên CCCD ngoài số và ngày sinh (form gửi lên; đọc từ QR mặt trước hoặc nhập tay).
/// Gender: "Nam" / "Nữ". ExpiryDate: hạn thẻ (FE tính từ ngày sinh + ngày cấp, null = không thời hạn).
/// </summary>
public sealed record RepresentativeCardInput(
    string? Address = null, DateOnly? IssueDate = null, string? IssuePlace = null, DateOnly? ExpiryDate = null, string? Gender = null);

/// <summary>
/// US-116: số CCCD, ngày sinh và thông tin thẻ của người đại diện pháp luật.
/// Không ghi các giá trị này vào audit log, log hay thông báo lỗi.
/// </summary>
public sealed record RepresentativeIdentity(
    string? IdNumber, DateOnly? DateOfBirth,
    string? Address = null, DateOnly? IssueDate = null, string? IssuePlace = null, DateOnly? ExpiryDate = null, string? Gender = null)
{
    public static readonly IReadOnlyList<string> Genders = ["Nam", "Nữ"];

    public static RepresentativeIdentity Parse(string? idNumber, DateOnly? dateOfBirth, DateOnly today, RepresentativeCardInput? card = null)
    {
        var number = idNumber?.Replace(" ", string.Empty).Trim();
        if (string.IsNullOrEmpty(number)) number = null;
        else if (number.Length != 12 || !number.All(char.IsAsciiDigit))
            throw new ValidationException("Số CCCD người đại diện phải gồm đúng 12 chữ số.");
        if (dateOfBirth is { } dob && (dob > today.AddYears(-18) || dob < today.AddYears(-120)))
            throw new ValidationException("Ngày sinh người đại diện không hợp lệ: người đại diện phải đủ 18 tuổi.");

        card ??= new RepresentativeCardInput();
        var address = Text(card.Address, 5, 300, "Nơi thường trú người đại diện");
        var place = Text(card.IssuePlace, 2, 200, "Nơi cấp CCCD");
        if (card.IssueDate is { } issued)
        {
            if (issued > today) throw new ValidationException("Ngày cấp CCCD không được ở tương lai.");
            if (dateOfBirth is { } born && issued <= born) throw new ValidationException("Ngày cấp CCCD phải sau ngày sinh.");
        }
        if (card.ExpiryDate is { } expiry && card.IssueDate is { } from && expiry <= from)
            throw new ValidationException("Hạn CCCD phải sau ngày cấp.");
        var gender = string.IsNullOrWhiteSpace(card.Gender) ? null : card.Gender.Trim();
        if (gender is not null && !Genders.Contains(gender)) throw new ValidationException("Giới tính chỉ nhận Nam hoặc Nữ.");
        return new RepresentativeIdentity(number, dateOfBirth, address, card.IssueDate, place, card.ExpiryDate, gender);
    }

    /// <summary>Form công khai bắt buộc số, ngày sinh, nơi thường trú, ngày cấp, nơi cấp (Admin nhập hộ qua điện thoại thì không).</summary>
    public void EnsureComplete()
    {
        if (IdNumber is null) throw new ValidationException("Số CCCD người đại diện không được để trống.");
        if (DateOfBirth is null) throw new ValidationException("Ngày sinh người đại diện không được để trống.");
        EnsureCardDetails();
    }

    /// <summary>Phần thông tin thẻ bắt buộc (form công khai, hoặc khi Admin yêu cầu bổ sung mục CCCD).</summary>
    public void EnsureCardDetails()
    {
        if (Address is null) throw new ValidationException("Nơi thường trú người đại diện không được để trống.");
        if (IssueDate is null) throw new ValidationException("Ngày cấp CCCD không được để trống.");
        if (IssuePlace is null) throw new ValidationException("Nơi cấp CCCD không được để trống.");
    }

    /// <summary>Có trường thông tin thẻ nào khác giá trị đang lưu (để chặn sửa mục Admin không yêu cầu).</summary>
    public bool CardDiffersFrom(PartnerApplication app) =>
        (Address is not null && Address != app.LegalRepresentativeAddress)
        || (IssueDate is not null && IssueDate != app.LegalRepresentativeIdIssueDate)
        || (IssuePlace is not null && IssuePlace != app.LegalRepresentativeIdIssuePlace)
        || (ExpiryDate is not null && ExpiryDate != app.LegalRepresentativeIdExpiryDate)
        || (Gender is not null && Gender != app.LegalRepresentativeGender);

    /// <summary>Chỉ ghi phần có nhập: để trống = giữ giá trị đang lưu.</summary>
    public void ApplyTo(PartnerApplication app, IRepresentativeIdCipher cipher)
    {
        if (IdNumber is not null) app.LegalRepresentativeIdNumberEncrypted = cipher.Encrypt(IdNumber);
        if (DateOfBirth is not null) app.LegalRepresentativeDateOfBirth = DateOfBirth;
        if (Address is not null) app.LegalRepresentativeAddress = Address;
        if (IssueDate is not null) app.LegalRepresentativeIdIssueDate = IssueDate;
        if (IssuePlace is not null) app.LegalRepresentativeIdIssuePlace = IssuePlace;
        if (ExpiryDate is not null) app.LegalRepresentativeIdExpiryDate = ExpiryDate;
        if (Gender is not null) app.LegalRepresentativeGender = Gender;
    }

    /// <summary>"••••••••1234" cho người mở link bổ sung.</summary>
    public static string Mask(string number) => new string('•', Math.Max(0, number.Length - 4)) + number[^Math.Min(4, number.Length)..];

    private static string? Text(string? value, int min, int max, string field)
    {
        var text = value is null ? null : string.Join(' ', value.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (string.IsNullOrEmpty(text)) return null;
        if (text.Length < min || text.Length > max) throw new ValidationException($"{field} phải từ {min} đến {max} ký tự.");
        return text;
    }
}
