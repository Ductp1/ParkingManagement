using Microsoft.Extensions.Options;
using PaymentService.Infrastructure.Vnpay;

namespace PaymentService.Test;

/// <summary>
/// Kiểm thử bảo mật cho VnpayGateway: không dùng khóa bí mật mặc định trong mã nguồn khi chưa cấu hình.
/// </summary>
public class VnpayGatewaySecurityTests
{
    [Fact]
    public void GeneratePaymentUrl_MissingHashSecret_ThrowsInvalidOperationException()
    {
        var original1 = Environment.GetEnvironmentVariable("Vnpay__HashSecret");
        var original2 = Environment.GetEnvironmentVariable("VNPAY__HASHSECRET");
        try
        {
            Environment.SetEnvironmentVariable("Vnpay__HashSecret", null);
            Environment.SetEnvironmentVariable("VNPAY__HASHSECRET", null);

            var gateway = new VnpayGateway(Options.Create(new VnpayOptions
            {
                TmnCode = "QYPLY49G",
                HashSecret = "",
                BaseUrl = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
                ReturnUrl = "http://localhost:5000/api/v1/payments/vnpay-return"
            }));

            var ex = Assert.Throws<InvalidOperationException>(() =>
                gateway.GeneratePaymentUrl("PAY_1", 50000m, "Test", "127.0.0.1", DateTime.UtcNow, DateTime.UtcNow.AddMinutes(15)));

            Assert.Contains("Vnpay:HashSecret", ex.Message);
        }
        finally
        {
            Environment.SetEnvironmentVariable("Vnpay__HashSecret", original1);
            Environment.SetEnvironmentVariable("VNPAY__HASHSECRET", original2);
        }
    }

    [Fact]
    public void ValidateCallbackSignature_MissingHashSecret_ThrowsInvalidOperationException()
    {
        var original1 = Environment.GetEnvironmentVariable("Vnpay__HashSecret");
        var original2 = Environment.GetEnvironmentVariable("VNPAY__HASHSECRET");
        try
        {
            Environment.SetEnvironmentVariable("Vnpay__HashSecret", null);
            Environment.SetEnvironmentVariable("VNPAY__HASHSECRET", null);

            var gateway = new VnpayGateway(Options.Create(new VnpayOptions
            {
                TmnCode = "QYPLY49G",
                HashSecret = "   "
            }));

            var parameters = new Dictionary<string, string>
            {
                ["vnp_TxnRef"] = "PAY_1",
                ["vnp_ResponseCode"] = "00",
                ["vnp_SecureHash"] = "abc"
            };

            Assert.Throws<InvalidOperationException>(() => gateway.ValidateCallbackSignature(parameters));
        }
        finally
        {
            Environment.SetEnvironmentVariable("Vnpay__HashSecret", original1);
            Environment.SetEnvironmentVariable("VNPAY__HASHSECRET", original2);
        }
    }
}

