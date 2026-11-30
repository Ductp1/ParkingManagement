using AdminService.Application.Features.PartnerOnboarding;

namespace AdminService.Test;

/// <summary>Mã hóa giả đảo ngược chuỗi: đủ để thấy bản rõ không được lưu thẳng.</summary>
internal sealed class TestIdCipher : IRepresentativeIdCipher
{
    public static readonly TestIdCipher Instance = new();
    public string Encrypt(string value) => "enc:" + new string(value.Reverse().ToArray());
    public string Decrypt(string value) => new(value["enc:".Length..].Reverse().ToArray());
}
