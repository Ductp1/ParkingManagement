using Microsoft.EntityFrameworkCore;
using ParkingManagement.ServiceDefaults.Messaging;
using PaymentService.Domain.Entities;
using PaymentService.Infrastructure.Persistence;

namespace PaymentService.Test;

/// <summary>
/// Kiểm thử cấu hình EF Core cho chống đồng thời RowVersion trên Payment và bảng InboxReceipts.
/// </summary>
public class PaymentConcurrencyAndInboxTests
{
    [Fact]
    public void PaymentDbContext_ModelConfiguresPaymentRowVersionAsConcurrencyToken()
    {
        var options = new DbContextOptionsBuilder<PaymentDbContext>()
            .UseNpgsql("Host=localhost;Database=pm_payment_test")
            .Options;

        using var db = new PaymentDbContext(options);
        var paymentEntity = db.Model.FindEntityType(typeof(Payment));
        Assert.NotNull(paymentEntity);

        var rowVersionProp = paymentEntity.FindProperty(nameof(Payment.RowVersion));
        Assert.NotNull(rowVersionProp);
        Assert.True(rowVersionProp.IsConcurrencyToken);
    }

    [Fact]
    public void PaymentDbContext_ModelConfiguresInboxReceiptTable()
    {
        var options = new DbContextOptionsBuilder<PaymentDbContext>()
            .UseNpgsql("Host=localhost;Database=pm_payment_test")
            .Options;

        using var db = new PaymentDbContext(options);
        var inboxEntity = db.Model.FindEntityType(typeof(InboxReceipt));
        Assert.NotNull(inboxEntity);
        Assert.Equal("InboxReceipts", inboxEntity.GetTableName());

        var pk = inboxEntity.FindPrimaryKey();
        Assert.NotNull(pk);
        Assert.Single(pk.Properties);
        Assert.Equal(nameof(InboxReceipt.EventId), pk.Properties[0].Name);
    }
}

