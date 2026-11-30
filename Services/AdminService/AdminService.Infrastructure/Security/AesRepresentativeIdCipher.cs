using System.Security.Cryptography;
using System.Text;
using AdminService.Application.Features.PartnerOnboarding;
using Microsoft.Extensions.Configuration;
using ParkingManagement.SharedKernel.Exceptions;

namespace AdminService.Infrastructure.Security;

/// <summary>
/// AES-256-GCM, khóa Base64 32 byte ở "Security:EncryptionKey". Thiếu / sai khóa → 503, không bao giờ lưu bản rõ.
/// Chỉ ở Development (<paramref name="developmentKeyPath"/> khác null): chưa cấu hình khóa thì tự tạo một khóa ngẫu nhiên và lưu vào
/// file ngoài repo để cả nhóm pull về chạy được ngay. Xoá file đó = không đọc lại được số CCCD đã lưu trên máy.
/// shortcut: cùng định dạng với AesSecretCipher của UserService; gộp vào ServiceDefaults khi nhóm thống nhất.
/// </summary>
public sealed class AesRepresentativeIdCipher(IConfiguration configuration, string? developmentKeyPath = null) : IRepresentativeIdCipher
{
    private static readonly byte[] Purpose = "partner-representative-id"u8.ToArray();
    private const string Prefix = "v1:";

    private byte[] Key()
    {
        var encoded = configuration["Security:EncryptionKey"];
        // Đã cấu hình mà sai thì báo lỗi, không lặng lẽ chuyển sang khóa tự tạo.
        if (string.IsNullOrWhiteSpace(encoded) && developmentKeyPath is not null) encoded = ReadOrCreate(developmentKeyPath);
        try
        {
            var key = Convert.FromBase64String(encoded ?? string.Empty);
            if (key.Length == 32) return key;
        }
        catch (FormatException) { }
        throw new DependencyUnavailableException("Chưa cấu hình đúng Security:EncryptionKey (AES-256, 32 byte Base64) cho AdminService.");
    }

    /// <summary>Không bao giờ ghi đè file khóa đã có; hai tiến trình cùng tạo thì cả hai dùng file được ghi trước.</summary>
    private static string ReadOrCreate(string path)
    {
        if (!File.Exists(path))
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            var temporary = $"{path}.{Guid.NewGuid():N}.tmp";
            File.WriteAllText(temporary, Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)));
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(temporary, UnixFileMode.UserRead | UnixFileMode.UserWrite);
            try { File.Move(temporary, path, overwrite: false); }
            catch (IOException) when (File.Exists(path)) { File.Delete(temporary); }
        }
        return File.ReadAllText(path).Trim();
    }

    public string Encrypt(string value)
    {
        var nonce = RandomNumberGenerator.GetBytes(12);
        var plaintext = Encoding.UTF8.GetBytes(value);
        var encrypted = new byte[plaintext.Length];
        var tag = new byte[16];
        using var aes = new AesGcm(Key(), 16);
        aes.Encrypt(nonce, plaintext, encrypted, tag, Purpose);
        return Prefix + Convert.ToBase64String([.. nonce, .. tag, .. encrypted]);
    }

    public string Decrypt(string value)
    {
        var key = Key();
        try
        {
            if (!value.StartsWith(Prefix, StringComparison.Ordinal)) throw new CryptographicException();
            var data = Convert.FromBase64String(value[Prefix.Length..]);
            if (data.Length < 28) throw new CryptographicException();
            var plaintext = new byte[data.Length - 28];
            using var aes = new AesGcm(key, 16);
            aes.Decrypt(data.AsSpan(0, 12), data.AsSpan(28), data.AsSpan(12, 16), plaintext, Purpose);
            return Encoding.UTF8.GetString(plaintext);
        }
        catch (Exception ex) when (ex is CryptographicException or FormatException)
        {
            throw new DependencyUnavailableException("Không giải mã được số CCCD: Security:EncryptionKey không khớp với dữ liệu đã lưu.");
        }
    }
}
