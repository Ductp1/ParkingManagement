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
/// US-116: số CCCD + ngày sinh người đại diện pháp luật. Không ghi hai giá trị này vào audit log, log hay thông báo lỗi.
/// </summary>
public sealed record RepresentativeIdentity(string? IdNumber, DateOnly? DateOfBirth)
{
    public static RepresentativeIdentity Parse(string? idNumber, DateOnly? dateOfBirth, DateOnly today)
    {
        var number = idNumber?.Replace(" ", string.Empty).Trim();
        if (string.IsNullOrEmpty(number)) number = null;
        else if (number.Length != 12 || !number.All(char.IsAsciiDigit))
            throw new ValidationException("Số CCCD người đại diện phải gồm đúng 12 chữ số.");
        if (dateOfBirth is { } dob && (dob > today.AddYears(-18) || dob < today.AddYears(-120)))
            throw new ValidationException("Ngày sinh người đại diện không hợp lệ: người đại diện phải đủ 18 tuổi.");
        return new RepresentativeIdentity(number, dateOfBirth);
    }

    /// <summary>Form công khai bắt buộc cả hai (Admin nhập hộ qua điện thoại thì không).</summary>
    public void EnsureComplete()
    {
        if (IdNumber is null) throw new ValidationException("Số CCCD người đại diện không được để trống.");
        if (DateOfBirth is null) throw new ValidationException("Ngày sinh người đại diện không được để trống.");
    }

    /// <summary>Chỉ ghi phần có nhập: để trống = giữ giá trị đang lưu.</summary>
    public void ApplyTo(PartnerApplication app, IRepresentativeIdCipher cipher)
    {
        if (IdNumber is not null) app.LegalRepresentativeIdNumberEncrypted = cipher.Encrypt(IdNumber);
        if (DateOfBirth is not null) app.LegalRepresentativeDateOfBirth = DateOfBirth;
    }

    /// <summary>"••••••••1234" cho người mở link bổ sung.</summary>
    public static string Mask(string number) => new string('•', Math.Max(0, number.Length - 4)) + number[^Math.Min(4, number.Length)..];
}
