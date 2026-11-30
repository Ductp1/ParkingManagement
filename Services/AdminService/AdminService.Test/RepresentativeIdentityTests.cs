using AdminService.Application.Features.PartnerOnboarding;
using AdminService.Infrastructure.Security;
using Microsoft.Extensions.Configuration;
using ParkingManagement.SharedKernel.Exceptions;

namespace AdminService.Test;

// US-116: số CCCD + ngày sinh người đại diện.
public class RepresentativeIdentityTests
{
    private static readonly DateOnly Today = new(2026, 11, 29);

    private static AesRepresentativeIdCipher Cipher(byte fill, bool configured = true)
        => new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Security:EncryptionKey"] = configured ? Convert.ToBase64String(Enumerable.Repeat(fill, 32).ToArray()) : "",
        }).Build());

    [Fact]
    public void Cipher_round_trips_and_never_returns_plaintext()
    {
        var cipher = Cipher(1);
        var first = cipher.Encrypt("079090001234");

        Assert.DoesNotContain("079090001234", first);
        Assert.NotEqual(first, cipher.Encrypt("079090001234"));   // nonce ngẫu nhiên
        Assert.True(first.Length <= 200);
        Assert.Equal("079090001234", cipher.Decrypt(first));
    }

    [Fact]
    public void Cipher_fails_closed_without_the_right_key()
    {
        Assert.Throws<DependencyUnavailableException>(() => Cipher(1, configured: false).Encrypt("079090001234"));
        Assert.Throws<DependencyUnavailableException>(() => Cipher(2).Decrypt(Cipher(1).Encrypt("079090001234")));
        Assert.Throws<DependencyUnavailableException>(() => Cipher(1).Decrypt("079090001234"));
    }

    [Fact]
    public void Development_creates_one_local_key_and_never_overwrites_it()
    {
        var folder = Path.Combine(Path.GetTempPath(), "pm-id-key-" + Guid.NewGuid().ToString("N"));
        var path = Path.Combine(folder, "id.key");
        AesRepresentativeIdCipher Dev(byte fill = 0, bool configured = false)
            => new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Security:EncryptionKey"] = configured ? Convert.ToBase64String(Enumerable.Repeat(fill, 32).ToArray()) : null,
            }).Build(), path);
        try
        {
            var stored = Dev(7, configured: true).Encrypt("079090001234");
            Assert.False(File.Exists(path));   // đã cấu hình khóa thì không tạo file
            Assert.Equal("079090001234", Cipher(7).Decrypt(stored));

            var encrypted = Dev().Encrypt("079090001234");
            Assert.Equal("079090001234", Dev().Decrypt(encrypted));   // lần chạy sau đọc đúng khóa đó
            Assert.Single(Directory.GetFiles(folder));

            File.WriteAllText(path, "hỏng");
            Assert.Throws<DependencyUnavailableException>(() => Dev().Encrypt("079090001234"));
            Assert.Equal("hỏng", File.ReadAllText(path));
        }
        finally
        {
            if (Directory.Exists(folder)) Directory.Delete(folder, recursive: true);
        }
    }

    [Theory]
    [InlineData("07909000123", "1990-01-01")]
    [InlineData("0790900012345", "1990-01-01")]
    [InlineData("07909000123a", "1990-01-01")]
    [InlineData("079090001234", "2008-11-30")]   // chưa đủ 18 tuổi
    [InlineData("079090001234", "1900-01-01")]
    public void Invalid_values_are_rejected_without_echoing_them(string number, string birth)
    {
        var error = Assert.Throws<ValidationException>(() => RepresentativeIdentity.Parse(number, DateOnly.Parse(birth), Today));
        Assert.DoesNotContain(number, error.Message);
    }

    [Fact]
    public void Values_are_normalized_optional_and_masked()
    {
        Assert.Equal(("079090001234", new DateOnly(2008, 11, 29)),
            (RepresentativeIdentity.Parse(" 0790 9000 1234 ", new DateOnly(2008, 11, 29), Today).IdNumber,
             RepresentativeIdentity.Parse(null, new DateOnly(2008, 11, 29), Today).DateOfBirth));
        var empty = RepresentativeIdentity.Parse("  ", null, Today);
        Assert.Equal((null, null), (empty.IdNumber, empty.DateOfBirth));
        Assert.Throws<ValidationException>(empty.EnsureComplete);
        Assert.Equal("••••••••1234", RepresentativeIdentity.Mask("079090001234"));
    }

    // ===== Thông tin thẻ (QR CCCD, 30/11) – dữ liệu giả =====

    private static readonly DateOnly CardToday = new(2026, 11, 30);
    private static readonly DateOnly Born = new(1990, 5, 20);

    private static RepresentativeIdentity ParseCard(RepresentativeCardInput card)
        => RepresentativeIdentity.Parse("079090001234", Born, CardToday, card);

    [Fact]
    public void Card_details_are_trimmed_and_kept()
    {
        var id = ParseCard(new("  Số 1   Đường Giả, TP. Thử ", new DateOnly(2021, 6, 1), " Bộ Công an ", new DateOnly(2030, 5, 20), "Nữ"));
        Assert.Equal(("Số 1 Đường Giả, TP. Thử", "Bộ Công an", "Nữ"), (id.Address, id.IssuePlace, id.Gender));
        id.EnsureComplete();
    }

    [Theory]
    [InlineData("2027-01-01", null, null)]   // cấp ở tương lai
    [InlineData("1990-05-20", null, null)]   // cấp không sau ngày sinh
    [InlineData("2021-06-01", "2021-06-01", null)] // hạn không sau ngày cấp
    [InlineData("2021-06-01", null, "Khác")] // giới tính lạ
    public void Invalid_card_details_are_rejected(string issued, string? expiry, string? gender)
        => Assert.Throws<ValidationException>(() => ParseCard(new("Số 1 Đường Giả", DateOnly.Parse(issued),
            "Bộ Công an", expiry is null ? null : DateOnly.Parse(expiry), gender)));

    [Fact]
    public void Public_form_requires_residence_issue_date_and_place()
    {
        Assert.Throws<ValidationException>(() => ParseCard(new(null, new DateOnly(2021, 6, 1), "Bộ Công an")).EnsureComplete());
        Assert.Throws<ValidationException>(() => ParseCard(new("Số 1 Đường Giả", null, "Bộ Công an")).EnsureComplete());
        Assert.Throws<ValidationException>(() => ParseCard(new("Số 1 Đường Giả", new DateOnly(2021, 6, 1), null)).EnsureComplete());
        Assert.Throws<ValidationException>(() => ParseCard(new("Ngắn", new DateOnly(2021, 6, 1), "Bộ Công an")));
    }
}
