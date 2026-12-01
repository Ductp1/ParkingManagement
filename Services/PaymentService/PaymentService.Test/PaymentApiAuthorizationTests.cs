using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using ParkingManagement.ServiceDefaults;
using ParkingManagement.SharedKernel.Domain;
using ParkingManagement.SharedKernel.Enums;
using PaymentService.API.Controllers;
using PaymentService.Application;
using PaymentService.Application.Features;
using PaymentService.Application.Features.Commission;
using PaymentService.Application.Features.Refunds;
using PaymentService.Application.Features.Reports;
using PaymentService.Application.Interfaces;
using PaymentService.Domain.Entities;
using static PaymentService.Test.OwnerRevenueTestData;

namespace PaymentService.Test;

/// <summary>
/// US-078: gọi HTTP thật (Kestrel 127.0.0.1, cổng ngẫu nhiên) qua đúng pipeline của Program.cs:
/// AddServiceDefaults + AddJwtAuth + AddPaymentApplication + UseServiceDefaults; port Infrastructure thay bằng fake (không cần database).
/// Endpoint thanh toán cũ không token vẫn chạy; báo cáo doanh thu: 401 khi thiếu token, 403 khi sai role, chủ bãi lấy từ token.
/// </summary>
public class PaymentApiAuthorizationTests(PaymentApiAuthorizationTests.ApiHost host) : IClassFixture<PaymentApiAuthorizationTests.ApiHost>
{
    private const string SummaryUrl = "/api/v1/payments/reports/owner-revenue/summary?from=2026-10-01&to=2026-11-01";

    // ----- Endpoint thanh toán / báo giá hiện có: không yêu cầu token -----

    [Fact]
    public async Task PricingQuote_WithoutToken_Returns200()
    {
        var response = await host.Client.GetAsync(
            "/api/v1/pricing/quote?parkingLotId=1&vehicleType=Sedan&startAtUtc=2026-10-05T01:00:00Z&endAtUtc=2026-10-05T02:00:00Z");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task PricingQuote_WithInvalidBearerToken_StillReturns200()
    {
        using var request = new HttpRequestMessage(HttpMethod.Get,
            "/api/v1/pricing/quote?parkingLotId=1&vehicleType=Sedan&startAtUtc=2026-10-05T01:00:00Z&endAtUtc=2026-10-05T02:00:00Z");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", "not-a-jwt");
        var response = await host.Client.SendAsync(request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task VnpayIpn_WithoutToken_IsProcessed()
    {
        var response = await host.Client.GetAsync("/api/v1/payments/vnpay-ipn?vnp_TxnRef=PAY_1&vnp_ResponseCode=00");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("97", await response.Content.ReadAsStringAsync());   // fake gateway: sai chữ ký → mã 97 theo VNPAY
    }

    [Fact]
    public async Task VnpayReturn_WithoutToken_IsProcessed()
    {
        var response = await host.Client.GetAsync("/api/v1/payments/vnpay-return?vnp_TxnRef=PAY_1&vnp_ResponseCode=00");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Theory]
    [InlineData(null, HttpStatusCode.Unauthorized)]
    [InlineData(GateKey, HttpStatusCode.OK)]
    [InlineData(OtherKey, HttpStatusCode.Forbidden)]
    public async Task GateSettlement_OnlyAcceptsTheGateServiceKey(string? key, HttpStatusCode expected)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/internal/v1/gate-settlements")
        {
            Content = JsonContent.Create(new GateSettlementCommand("SS-0001", 1, LotA1, OwnerA, null, 20_000, "Cash", 5)),
        };
        if (key is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        using var response = await host.Client.SendAsync(request);
        Assert.Equal(expected, response.StatusCode);
    }

    [Fact]
    public async Task PublicGateSettlementRoute_IsGone()
    {
        var response = await host.Client.PostAsJsonAsync("/api/v1/payments/gate-settlement", new { });
        Assert.False(response.IsSuccessStatusCode);
    }

    private const string GateKey = "gate-service-test-key-0123456789-abcdef";
    private const string OtherKey = "support-service-test-key-0123456789-ab";

    [Fact]
    public async Task ListPaymentsByBooking_WithoutToken_Returns401()
    {
        var response = await host.Client.GetAsync("/api/v1/payments?bookingId=1");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task ListPaymentsByBooking_OtherDriver_Returns403()
    {
        var response = await host.GetAsync("/api/v1/payments?bookingId=1", host.MintToken("Driver", null, userId: 999));
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task ListPaymentsByBooking_OwningDriver_Returns200()
    {
        var response = await host.GetAsync("/api/v1/payments?bookingId=1", host.MintToken("Driver", null, userId: 100));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task CreateVnpayPayment_WithoutToken_Returns401()
    {
        var response = await host.Client.PostAsJsonAsync("/api/v1/payments/vnpay", new
        {
            bookingId = 1, bookingCode = "BK-0001", parkingLotId = LotA1, ownerProfileId = OwnerA, userId = 100, amount = 50_000m
        });
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task CreateVnpayPayment_ClientTamperedAmount_Returns400()
    {
        var response = await host.SendAsync(HttpMethod.Post, "/api/v1/payments/vnpay",
            host.MintToken("Driver", null, userId: 100),
            new { bookingId = 1, bookingCode = "BK-0001", parkingLotId = LotA1, ownerProfileId = OwnerA, userId = 100, amount = 1_000m });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task CreateVnpayPayment_OtherDriversBooking_Returns403()
    {
        var response = await host.SendAsync(HttpMethod.Post, "/api/v1/payments/vnpay",
            host.MintToken("Driver", null, userId: 999),
            new { bookingId = 1, bookingCode = "BK-0001", parkingLotId = LotA1, ownerProfileId = OwnerA, userId = 999, amount = 50_000m });
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Refunds_WithoutToken_Returns401()
    {
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await host.Client.PostAsJsonAsync("/api/v1/refunds/auto-refund", new { paymentId = 1, isLotFull = true })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await host.Client.PostAsJsonAsync("/api/v1/refunds/owner-refund", new { paymentId = 1, ownerProfileId = OwnerA, amount = 10_000m, reasonDescription = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await host.Client.GetAsync("/api/v1/refunds/1")).StatusCode);
    }

    [Fact]
    public async Task AutoRefund_NonAdmin_Returns403()
    {
        var response = await host.SendAsync(HttpMethod.Post, "/api/v1/refunds/auto-refund",
            host.MintToken("Driver", null, userId: 100), new { paymentId = 1, isLotFull = true });
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task OwnerRefund_Driver_Returns403()
    {
        var response = await host.SendAsync(HttpMethod.Post, "/api/v1/refunds/owner-refund",
            host.MintToken("Driver", null, userId: 100),
            new { paymentId = 1, ownerProfileId = OwnerA, amount = 10_000m, reasonDescription = "Su co" });
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task OwnerRefund_UsesOwnerFromToken_IgnoresClaimedOwnerInBody()
    {
        // Payment Id = 1 thuộc về OwnerA; OwnerB cố tình gửi ownerProfileId = OwnerA trong body vẫn phải bị chặn (400)
        var response = await host.SendAsync(HttpMethod.Post, "/api/v1/refunds/owner-refund",
            host.MintToken("LotOwner", OwnerB, userId: 200),
            new { paymentId = 1, ownerProfileId = OwnerA, amount = 10_000m, reasonDescription = "Su co" });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task GetRefundById_OtherUser_Returns403()
    {
        var response = await host.GetAsync("/api/v1/refunds/1", host.MintToken("Driver", null, userId: 999));
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task GetRefundById_OwningDriver_Returns200()
    {
        var response = await host.GetAsync("/api/v1/refunds/1", host.MintToken("Driver", null, userId: 100));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // ----- US-079: hoa hồng toàn sàn – chỉ Admin -----

    private const string CommissionUrl = "/api/v1/payments/admin/commission-summary?fromUtc=2026-09-30T17:00:00Z&toUtc=2026-10-31T17:00:00Z";

    [Fact]
    public async Task AdminCommissionSummary_WithoutToken_Returns401()
        => Assert.Equal(HttpStatusCode.Unauthorized, (await host.Client.GetAsync(CommissionUrl)).StatusCode);

    [Theory]
    [InlineData("LotOwner")]
    [InlineData("Staff")]
    [InlineData("Driver")]
    public async Task AdminCommissionSummary_NonAdmin_Returns403(string role)
        => Assert.Equal(HttpStatusCode.Forbidden, (await host.GetAsync(CommissionUrl, host.MintToken(role, OwnerA))).StatusCode);

    [Fact]
    public async Task AdminCommissionSummary_Admin_Returns200WithAggregatesOnly()
    {
        var response = await host.GetAsync(CommissionUrl, host.MintToken("Admin", ownerProfileId: null));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        var summary = System.Text.Json.JsonSerializer.Deserialize<AdminCommissionSummaryDto>(body, host.Json)!;
        Assert.Equal((200_000m, 15_000m, 0.075m), (summary.Totals.GrossAmount, summary.Totals.CommissionAmount, summary.Totals.EffectiveRate));
        Assert.Equal(LotA1, Assert.Single(summary.ByLot).ParkingLotId);
        Assert.Equal(31, summary.Series.Count);
        Assert.DoesNotContain("userId", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("\"code\"", body);                                  // không có mã giao dịch từng khách
    }

    [Theory]
    [InlineData("/api/v1/payments/admin/commission-summary")]
    [InlineData("/api/v1/payments/admin/commission-summary?fromUtc=2026-10-31T17:00:00Z&toUtc=2026-09-30T17:00:00Z")]
    public async Task AdminCommissionSummary_InvalidRange_Returns400(string url)
        => Assert.Equal(HttpStatusCode.BadRequest, (await host.GetAsync(url, host.MintToken("Admin", null))).StatusCode);

    [Fact]
    public async Task OwnerRevenueSummary_IncludesCommissionBlock_PendingWhenNotCalculated()
    {
        var response = await host.GetAsync(SummaryUrl, host.MintToken("LotOwner", OwnerA));
        var summary = await response.Content.ReadFromJsonAsync<OwnerRevenueSummaryDto>(host.Json);

        Assert.Equal(("Pending", 0m, 1), (summary!.Commission.Status, summary.Commission.CommissionAmount, summary.Commission.PendingCount));
        Assert.Equal("NotSettled", summary.Settlement.SettlementStatus);
    }

    // ----- Báo cáo doanh thu chủ bãi: chỉ LotOwner -----

    [Fact]
    public async Task OwnerRevenueSummary_WithoutToken_Returns401()
    {
        var response = await host.Client.GetAsync(SummaryUrl);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Theory]
    [InlineData("Staff")]
    [InlineData("Driver")]
    [InlineData("Admin")]
    public async Task OwnerRevenueSummary_WithOtherRole_Returns403(string role)
    {
        var response = await host.GetAsync(SummaryUrl, host.MintToken(role, ownerProfileId: OwnerA));
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task OwnerRevenueSummary_LotOwnerWithoutOwnerProfileClaim_Returns403()
    {
        var response = await host.GetAsync(SummaryUrl, host.MintToken("LotOwner", ownerProfileId: null));
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task OwnerRevenueSummary_UsesOwnerFromToken_IgnoresOwnerProfileIdInQuery()
    {
        var response = await host.GetAsync($"{SummaryUrl}&ownerProfileId={OwnerB}", host.MintToken("LotOwner", OwnerA));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var summary = await response.Content.ReadFromJsonAsync<OwnerRevenueSummaryDto>(host.Json);
        Assert.Equal(new OwnerRevenueTotalsDto(100_000, 0, 100_000, 1), summary!.Totals);
        Assert.Equal("OriginalPaymentPeriod", summary.RefundBasis);
    }

    [Fact]
    public async Task OwnerRevenueSummary_LotOfAnotherOwner_Returns200WithZeros()
    {
        var response = await host.GetAsync($"{SummaryUrl}&parkingLotId={LotB1}", host.MintToken("LotOwner", OwnerA));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var summary = await response.Content.ReadFromJsonAsync<OwnerRevenueSummaryDto>(host.Json);
        Assert.Equal(new OwnerRevenueTotalsDto(0, 0, 0, 0), summary!.Totals);
        Assert.Empty(summary.ByLot);
    }

    [Fact]
    public async Task OwnerRevenueSummary_InvalidRange_Returns400()
    {
        var response = await host.GetAsync("/api/v1/payments/reports/owner-revenue/summary?from=2026-11-01&to=2026-10-01",
            host.MintToken("LotOwner", OwnerA));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("from phải nhỏ hơn to.", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task OwnerRevenueSeries_WithoutToken_Returns401()
    {
        var response = await host.Client.GetAsync("/api/v1/payments/reports/owner-revenue/series?from=2026-10-01&to=2026-11-01");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task OwnerRevenueSeries_OwnerToken_ReturnsWeeklyPointsOfOwnData()
    {
        var response = await host.GetAsync(
            $"/api/v1/payments/reports/owner-revenue/series?from=2026-10-01&to=2026-11-01&granularity=Week&ownerProfileId={OwnerB}",
            host.MintToken("LotOwner", OwnerA));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var series = await response.Content.ReadFromJsonAsync<OwnerRevenueSeriesDto>(host.Json);
        Assert.Equal("Week", series!.Granularity);
        Assert.Equal(5, series.Points.Count);   // 01–04, 05–11, 12–18, 19–25, 26–31/10
        Assert.Equal(100_000, series.Points.Sum(p => p.GrossRevenue));
        Assert.Equal(new DateTimeOffset(2026, 10, 1, 0, 0, 0, TimeSpan.FromHours(7)), series.Points[0].PeriodStart);
    }

    [Fact]
    public async Task OwnerRevenueSeries_InvalidGranularity_Returns400()
    {
        var response = await host.GetAsync("/api/v1/payments/reports/owner-revenue/series?granularity=Year",
            host.MintToken("LotOwner", OwnerA));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("granularity phải là Hour, Day, Week hoặc Month.", await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("transactions")]
    [InlineData("export")]
    public async Task OwnerRevenueTransactionsAndExport_WithoutToken_Return401(string endpoint)
    {
        var response = await host.Client.GetAsync($"/api/v1/payments/reports/owner-revenue/{endpoint}?from=2026-10-01&to=2026-11-01");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task OwnerRevenueTransactions_OwnerToken_ReturnsOwnRowsWithoutDriverData()
    {
        var response = await host.GetAsync(
            $"/api/v1/payments/reports/owner-revenue/transactions?from=2026-10-01&to=2026-11-01&ownerProfileId={OwnerB}&page=1&pageSize=10",
            host.MintToken("LotOwner", OwnerA));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadAsStringAsync();
        Assert.Contains("\"totalCount\":1", json);
        Assert.Contains("\"amount\":100000", json);
        Assert.DoesNotContain("70000", json);
        Assert.DoesNotContain("userId", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("transferContent", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task OwnerRevenueTransactions_PageSizeTooLarge_Returns400()
    {
        var response = await host.GetAsync("/api/v1/payments/reports/owner-revenue/transactions?pageSize=101",
            host.MintToken("LotOwner", OwnerA));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("pageSize phải trong khoảng 1–100.", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task OwnerRevenueExport_OwnerToken_ReturnsCsvAttachment()
    {
        var response = await host.GetAsync("/api/v1/payments/reports/owner-revenue/export?from=2026-10-01&to=2026-11-01",
            host.MintToken("LotOwner", OwnerA));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/csv", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal("owner-revenue-20261001-20261101.csv", response.Content.Headers.ContentDisposition?.FileNameStar
            ?? response.Content.Headers.ContentDisposition?.FileName);
        var bytes = await response.Content.ReadAsByteArrayAsync();
        Assert.Equal(new byte[] { 0xEF, 0xBB, 0xBF }, bytes[..3]);
        var text = Encoding.UTF8.GetString(bytes, 3, bytes.Length - 3);
        Assert.Equal(3, text.Split("\r\n").Length);   // header + 1 dòng của OwnerA + dòng trống cuối
    }

    // ----- US-071: ngày lễ – đọc công khai, thêm / xóa chỉ Admin -----

    private const string HolidaysUrl = "/api/v1/holidays";

    private static object NewHoliday(string date, string name = "Ngày lễ thử") => new { date, name, city = (string?)null };

    [Fact]
    public async Task ListHolidays_WithoutToken_Returns200()
    {
        var response = await host.Client.GetAsync($"{HolidaysUrl}?year=2027");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var items = await response.Content.ReadFromJsonAsync<List<HolidayJson>>(host.Json);
        Assert.Contains(items!, h => h.Id == ApiHost.ReadOnlyHolidayId);
    }

    [Fact]
    public async Task CreateHoliday_WithoutToken_Returns401AndStoresNothing()
    {
        var response = await host.Client.PostAsJsonAsync(HolidaysUrl, NewHoliday("2027-12-20"));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.DoesNotContain(host.Holidays.Items, h => h.Date == new DateOnly(2027, 12, 20));
    }

    [Fact]
    public async Task CreateHoliday_WithInvalidBearerToken_Returns401()
    {
        var response = await host.SendAsync(HttpMethod.Post, HolidaysUrl, "not-a-jwt", NewHoliday("2027-12-21"));
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Theory]
    [InlineData("LotOwner")]
    [InlineData("Staff")]
    [InlineData("Driver")]
    public async Task CreateHoliday_NonAdmin_Returns403AndStoresNothing(string role)
    {
        var response = await host.SendAsync(HttpMethod.Post, HolidaysUrl, host.MintToken(role, OwnerA), NewHoliday("2027-12-22"));

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.DoesNotContain(host.Holidays.Items, h => h.Date == new DateOnly(2027, 12, 22));
    }

    [Fact]
    public async Task CreateHoliday_Admin_Returns201WithCreatedHoliday()
    {
        var response = await host.SendAsync(HttpMethod.Post, HolidaysUrl, host.MintToken("Admin", null),
            NewHoliday("2027-12-24", "Giáng sinh"));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<HolidayJson>(host.Json);
        Assert.Equal((new DateOnly(2027, 12, 24), "Giáng sinh", (string?)null), (created!.Date, created.Name, created.City));
        Assert.Contains(host.Holidays.Items, h => h.Id == created.Id);
    }

    [Fact]
    public async Task CreateHoliday_AdminDuplicateDate_Returns400()
    {
        var response = await host.SendAsync(HttpMethod.Post, HolidaysUrl, host.MintToken("Admin", null),
            NewHoliday(ApiHost.ReadOnlyHolidayDate.ToString("yyyy-MM-dd")));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task DeleteHoliday_WithoutToken_Returns401AndKeepsHoliday()
    {
        var response = await host.Client.DeleteAsync($"{HolidaysUrl}/{ApiHost.ReadOnlyHolidayId}");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Contains(host.Holidays.Items, h => h.Id == ApiHost.ReadOnlyHolidayId);
    }

    [Theory]
    [InlineData("LotOwner")]
    [InlineData("Staff")]
    [InlineData("Driver")]
    public async Task DeleteHoliday_NonAdmin_Returns403AndKeepsHoliday(string role)
    {
        var response = await host.SendAsync(HttpMethod.Delete, $"{HolidaysUrl}/{ApiHost.ReadOnlyHolidayId}", host.MintToken(role, OwnerA));

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Contains(host.Holidays.Items, h => h.Id == ApiHost.ReadOnlyHolidayId);
    }

    [Fact]
    public async Task DeleteHoliday_Admin_Returns204AndRemovesHoliday()
    {
        var response = await host.SendAsync(HttpMethod.Delete, $"{HolidaysUrl}/{ApiHost.DeletableHolidayId}", host.MintToken("Admin", null));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.DoesNotContain(host.Holidays.Items, h => h.Id == ApiHost.DeletableHolidayId);
    }

    [Fact]
    public async Task DeleteHoliday_AdminUnknownId_Returns404()
    {
        var response = await host.SendAsync(HttpMethod.Delete, $"{HolidaysUrl}/9999", host.MintToken("Admin", null));
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    private sealed record HolidayJson(int Id, DateOnly Date, string Name, string? City);

    // ----- Bảng giá: xem = Admin / LotOwner, tạo / sửa = chủ bãi (US-070, US-072) -----

    private const string RateCardsUrl = "/api/v1/rate-cards";

    private static object NewRateCard(int lotId, int claimedOwnerId) => new
    {
        parkingLotId = lotId, ownerProfileId = claimedOwnerId, name = "Bảng giá API", effectiveFromUtc = DateTime.UtcNow.AddDays(1),
        overnightSurcharge = 0, weekendMultiplier = 1, holidayMultiplier = 1, oversizedMultiplier = 1, overstayMultiplier = 1,
        rules = new[] { new { vehicleType = (int)VehicleType.Sedan, fromMinute = 0, blockMinutes = 60, pricePerBlock = 10_000, sortOrder = 1 } },
        changedByUserId = 999,
    };

    [Theory]
    [InlineData("GET", RateCardsUrl + "?parkingLotId=1")]
    [InlineData("GET", RateCardsUrl + "/1")]
    [InlineData("GET", RateCardsUrl + "/audit-logs?parkingLotId=1")]
    [InlineData("POST", RateCardsUrl)]
    [InlineData("PUT", RateCardsUrl + "/1")]
    public async Task RateCards_WithoutToken_Returns401(string method, string url)
    {
        var response = await host.Client.SendAsync(new HttpRequestMessage(new HttpMethod(method), url));
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Theory]
    [InlineData("Admin")]
    [InlineData("Staff")]
    [InlineData("Driver")]
    public async Task RateCards_WriteByNonOwner_Returns403(string role)
    {
        var token = host.MintToken(role, OwnerA);

        var create = await host.SendAsync(HttpMethod.Post, RateCardsUrl, token, NewRateCard(LotA1, OwnerA));
        var update = await host.SendAsync(HttpMethod.Put, $"{RateCardsUrl}/1", token, new { id = 1, name = "x" });

        Assert.Equal((HttpStatusCode.Forbidden, HttpStatusCode.Forbidden), (create.StatusCode, update.StatusCode));
    }

    [Fact]
    public async Task CreateRateCard_ForAnotherOwnersLot_Returns403()
    {
        var response = await host.SendAsync(HttpMethod.Post, RateCardsUrl, host.MintToken("LotOwner", OwnerA), NewRateCard(LotB1, OwnerB));

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.DoesNotContain(host.RateCards.RateCards, c => c.ParkingLotId == LotB1);
    }

    [Fact]
    public async Task RateCards_OwnerAndUserComeFromToken_OtherOwnerCannotRenameOrReadLogs()
    {
        var ownerA = host.MintToken("LotOwner", OwnerA);
        var ownerB = host.MintToken("LotOwner", OwnerB);

        // Body khai chủ bãi B và userId 999 – server phải dùng giá trị trong token.
        var create = await host.SendAsync(HttpMethod.Post, RateCardsUrl, ownerA, NewRateCard(LotA1, OwnerB));
        Assert.Equal(HttpStatusCode.Created, create.StatusCode);
        var card = Assert.Single(host.RateCards.RateCards, c => c.ParkingLotId == LotA1);
        Assert.Equal(OwnerA, card.OwnerProfileId);
        Assert.Equal(100, Assert.Single(host.RateCardAudit.SavedLogs).ChangedByUserId);

        var rename = await host.SendAsync(HttpMethod.Put, $"{RateCardsUrl}/{card.Id}", ownerB,
            new { id = card.Id, name = "Chiếm tên", weekendMultiplier = 1, holidayMultiplier = 1, oversizedMultiplier = 1, overstayMultiplier = 1, isActive = true });
        Assert.Equal(HttpStatusCode.NotFound, rename.StatusCode);

        var logsUrl = $"{RateCardsUrl}/audit-logs?parkingLotId={LotA1}";
        Assert.Equal("[]", await (await host.GetAsync(logsUrl, ownerB)).Content.ReadAsStringAsync());
        Assert.NotEqual("[]", await (await host.GetAsync(logsUrl, ownerA)).Content.ReadAsStringAsync());
        Assert.NotEqual("[]", await (await host.GetAsync(logsUrl, host.MintToken("Admin", null))).Content.ReadAsStringAsync());
    }

    private sealed class FixedOwnerLots(params (int Owner, int Lot)[] owned) : IOwnerLotLookup
    {
        public Task<bool> OwnsLotAsync(int ownerProfileId, int parkingLotId, CancellationToken cancellationToken)
            => Task.FromResult(owned.Contains((ownerProfileId, parkingLotId)));
    }

    /// <summary>Host dùng chung cho cả lớp test: cặp khóa RSA test (UserService giả lập) + Kestrel cổng ngẫu nhiên.</summary>
    public sealed class ApiHost : IAsyncLifetime
    {
        private readonly RSA _signingKey = RSA.Create(2048);
        private readonly string _keyDirectory = Path.Combine(Path.GetTempPath(), "pm-payment-keys-" + Guid.NewGuid().ToString("N")[..8]);
        private WebApplication? _app;

        /// <summary>US-071: ngày lễ seed – id 1 chỉ đọc (không test nào được xóa), id 2 dành cho test xóa bằng Admin.</summary>
        public const int ReadOnlyHolidayId = 1;
        public const int DeletableHolidayId = 2;
        public static readonly DateOnly ReadOnlyHolidayDate = new(2027, 1, 1);

        public InMemoryHolidays Holidays { get; } = new(
            (ReadOnlyHolidayId, ReadOnlyHolidayDate, "Tết Dương lịch"),
            (DeletableHolidayId, new DateOnly(2027, 5, 1), "Quốc tế Lao động"));

        internal RateCardUseCaseTests.FakeRateCardManagementRepository RateCards { get; } = new();
        internal RateCardPriceControlTests.InMemoryRateCardAuditLogs RateCardAudit { get; } = new();

        public HttpClient Client { get; private set; } = null!;
        public System.Text.Json.JsonSerializerOptions Json { get; } = new(System.Text.Json.JsonSerializerDefaults.Web)
        {
            Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() },
        };

        public async Task InitializeAsync()
        {
            Directory.CreateDirectory(_keyDirectory);
            var publicKeyPath = Path.Combine(_keyDirectory, "public.pem");
            await File.WriteAllTextAsync(publicKeyPath, _signingKey.ExportSubjectPublicKeyInfoPem());

            // ApplicationName = assembly API → MVC nạp đúng các controller của PaymentService.API.
            var builder = WebApplication.CreateBuilder(new WebApplicationOptions
            {
                ApplicationName = typeof(PaymentsController).Assembly.GetName().Name,
                ContentRootPath = AppContext.BaseDirectory,
                EnvironmentName = "Testing",
            });
            builder.WebHost.UseUrls("http://127.0.0.1:0");
            builder.Logging.ClearProviders();

            builder.AddServiceDefaults("PaymentService");
            builder.Configuration["InternalEvents:ApiKeys:GateService"] = GateKey;
            builder.Configuration["InternalEvents:ApiKeys:SupportService"] = OtherKey;
            builder.Services.AddSingleton<ParkingManagement.ServiceDefaults.Security.InternalApiKeyAuthenticator>();
            builder.Services.AddJwtAuth(publicKeyPath);
            builder.Services.AddPaymentApplication();
            builder.Services.AddSingleton<IRateCardRepository, FakeRateCards>();
            builder.Services.AddSingleton<IHolidayRepository, FakeHolidays>();
            // US-070/072: chủ bãi A chỉ sở hữu LotA1.
            builder.Services.AddSingleton<IRateCardManagementRepository>(RateCards);
            builder.Services.AddSingleton<IRateCardAuditLogRepository>(RateCardAudit);
            builder.Services.AddSingleton<IOwnerLotLookup>(new FixedOwnerLots((OwnerA, LotA1), (OwnerB, LotB1)));
            builder.Services.AddSingleton<IHolidayManagementRepository>(Holidays);
            builder.Services.AddSingleton<IPaymentQueries, FakePaymentQueries>();
            builder.Services.AddSingleton<IPaymentAccessQueries, FakePaymentAccessQueries>();
            builder.Services.AddSingleton<IBookingPaymentLookup, FakeBookingPaymentLookup>();
            builder.Services.AddSingleton<IRefundRepository, FakeRefundRepository>();
            builder.Services.AddSingleton<IBookingCancelledRefundRepository, FakeBookingCancelledRefundRepository>();
            builder.Services.AddSingleton<IPaymentWriter, FakePaymentWriter>();
            builder.Services.AddSingleton<IPaymentRepository, FakePaymentRepository>();
            builder.Services.AddSingleton<IVnpayGateway, RejectingVnpayGateway>();
            builder.Services.AddSingleton<IOwnerRevenueQueries>(new InMemoryOwnerRevenueQueries(
            [
                Paid(OwnerA, LotA1, 100_000, Utc(2026, 10, 5, 2)),
                Paid(OwnerB, LotB1, 70_000, Utc(2026, 10, 5, 2)),
            ]));
            // US-079: báo cáo hoa hồng toàn sàn cho Admin.
            var commissioned = Paid(OwnerA, LotA1, 200_000, Utc(2026, 10, 6, 2)).WithId(10);
            builder.Services.AddSingleton<IAdminCommissionQueries>(new InMemoryAdminCommissionQueries([commissioned],
                [Accrual(commissioned, 0.075m, "LotContract", "HD-SP-2026-0011")]));
            builder.Services.AddScoped<IGetAdminCommissionSummaryUseCase, GetAdminCommissionSummaryUseCase>();

            _app = builder.Build();
            _app.UseServiceDefaults();
            await _app.StartAsync();

            var address = _app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
            Client = new HttpClient { BaseAddress = new Uri(address) };
        }

        /// <summary>JWT RS256 đúng hợp đồng UserService (issuer/audience của AuthExtensions, claim "role", "OwnerProfileId").</summary>
        public string MintToken(string role, int? ownerProfileId, int userId = 100)
        {
            var claims = new List<Claim> { new("sub", userId.ToString()), new("role", role) };
            if (ownerProfileId is { } owner) claims.Add(new Claim("OwnerProfileId", owner.ToString()));
            var now = DateTime.UtcNow;
            return new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
            {
                Subject = new ClaimsIdentity(claims),
                IssuedAt = now,
                NotBefore = now,
                Expires = now.AddMinutes(30),
                Issuer = "ParkingManagement",
                Audience = "ParkingManagement.Clients",
                SigningCredentials = new SigningCredentials(new RsaSecurityKey(_signingKey), SecurityAlgorithms.RsaSha256),
            });
        }

        public Task<HttpResponseMessage> GetAsync(string url, string token)
        {
            var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            return Client.SendAsync(request);
        }

        /// <summary>Gửi request có Bearer token và body JSON (nếu có) – dùng cho POST / DELETE.</summary>
        public Task<HttpResponseMessage> SendAsync(HttpMethod method, string url, string token, object? body = null)
        {
            var request = new HttpRequestMessage(method, url);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            if (body is not null) request.Content = JsonContent.Create(body);
            return Client.SendAsync(request);
        }

        public async Task DisposeAsync()
        {
            Client?.Dispose();
            if (_app is not null) await _app.DisposeAsync();
            _signingKey.Dispose();
            try { Directory.Delete(_keyDirectory, true); } catch (IOException) { }
        }
    }

    private sealed class FakeRateCards : IRateCardRepository
    {
        public Task<RateCard?> GetActiveAsync(int parkingLotId, DateTime atUtc, CancellationToken cancellationToken)
        {
            var card = new RateCard { ParkingLotId = parkingLotId };
            card.Rules.Add(new RateRule { VehicleType = VehicleType.Sedan, FromMinute = 0, ToMinute = 60, BlockMinutes = 60, PricePerBlock = 30_000 });
            return Task.FromResult<RateCard?>(card);
        }

        public async Task<IReadOnlyList<RateCard>> GetActiveByLotsAsync(IReadOnlyCollection<int> parkingLotIds, DateTime atUtc,
            CancellationToken cancellationToken)
        {
            var cards = new List<RateCard>();
            foreach (var id in parkingLotIds) cards.Add((await GetActiveAsync(id, atUtc, cancellationToken))!);
            return cards;
        }
    }

    private sealed class FakeHolidays : IHolidayRepository
    {
        public Task<IReadOnlyCollection<DateOnly>> GetHolidaysInRangeAsync(DateOnly fromDate, DateOnly toDate, CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyCollection<DateOnly>>([]);
    }

    /// <summary>US-071: kho ngày lễ trong bộ nhớ (thread-safe vì các test trong lớp dùng chung host).</summary>
    public sealed class InMemoryHolidays : IHolidayManagementRepository
    {
        private readonly object _gate = new();
        private readonly List<Holiday> _items = [];
        private int _nextId = 100;

        public InMemoryHolidays(params (int Id, DateOnly Date, string Name)[] seed)
        {
            foreach (var (id, date, name) in seed) _items.Add(new Holiday { Date = date, Name = name }.WithId(id));
        }

        public IReadOnlyList<Holiday> Items { get { lock (_gate) return [.. _items]; } }

        public Task<IReadOnlyList<Holiday>> GetAllAsync(int? year, CancellationToken cancellationToken)
        {
            lock (_gate)
                return Task.FromResult<IReadOnlyList<Holiday>>(
                    [.. _items.Where(h => year is null || h.Date.Year == year).OrderBy(h => h.Date)]);
        }

        public Task<Holiday?> GetByIdAsync(int id, CancellationToken cancellationToken)
        {
            lock (_gate) return Task.FromResult(_items.FirstOrDefault(h => h.Id == id));
        }

        public Task<bool> ExistsAsync(DateOnly date, string? city, CancellationToken cancellationToken)
        {
            lock (_gate) return Task.FromResult(_items.Any(h => h.Date == date && h.City == city));
        }

        public Task AddAsync(Holiday holiday, CancellationToken cancellationToken)
        {
            lock (_gate) _items.Add(holiday.WithId(_nextId++));
            return Task.CompletedTask;
        }

        public Task DeleteAsync(Holiday holiday, CancellationToken cancellationToken)
        {
            lock (_gate) _items.Remove(holiday);
            return Task.CompletedTask;
        }
    }

    private sealed class FakePaymentQueries : IPaymentQueries
    {
        public Task<IReadOnlyList<PaymentDto>> ListByBookingAsync(int bookingId, CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyList<PaymentDto>>([]);
    }

    private sealed class FakePaymentAccessQueries : IPaymentAccessQueries
    {
        public Task<IReadOnlyList<(int? UserId, int OwnerProfileId)>> GetOwnershipByBookingAsync(int bookingId, CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyList<(int? UserId, int OwnerProfileId)>>([(100, OwnerA)]);
    }

    private sealed class FakeBookingPaymentLookup : IBookingPaymentLookup
    {
        public Task<BookingPaymentInfo?> GetByCodeAsync(string bookingCode, CancellationToken cancellationToken)
            => Task.FromResult<BookingPaymentInfo?>(new BookingPaymentInfo(1, "BK-0001", "PendingPayment", 100, LotA1, OwnerA, 50_000m, 0m));
    }

    private sealed class FakeRefundRepository : IRefundRepository
    {
        public Task<Payment?> GetPaymentByIdAsync(int paymentId, CancellationToken cancellationToken)
        {
            var payment = Paid(OwnerA, LotA1, 50_000m, Utc(2026, 10, 5, 2));
            payment.UserId = 100;
            return Task.FromResult<Payment?>(payment.WithId(paymentId));
        }

        public Task<Refund?> GetRefundByIdAsync(int refundId, CancellationToken cancellationToken)
        {
            var refund = new Refund { PaymentId = 1, Amount = 10_000m, Reason = RefundReason.LotFault, Status = RefundStatus.Completed };
            return Task.FromResult<Refund?>(refund.WithId(refundId));
        }

        public Task SaveAutoRefundTransactionAsync(Payment payment, Refund refund, OutboxMessage? outboxMessage, CancellationToken cancellationToken)
            => Task.CompletedTask;
    }

    private sealed class FakeBookingCancelledRefundRepository : IBookingCancelledRefundRepository
    {
        public Task<IReadOnlyList<Payment>> GetRefundablePaymentsByBookingAsync(int bookingId, CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyList<Payment>>([]);

        public Task SaveRefundsAsync(IReadOnlyList<Payment> updatedPayments, IReadOnlyList<Refund> createdRefunds, CancellationToken cancellationToken)
            => Task.CompletedTask;

        public Task AddOutboxMessagesAsync(IReadOnlyList<OutboxMessage> outboxMessages, CancellationToken cancellationToken)
            => Task.CompletedTask;
    }

    private sealed class FakePaymentWriter : IPaymentWriter
    {
        public Task<Payment?> FindByIdempotencyKeyAsync(string idempotencyKey, CancellationToken cancellationToken)
            => Task.FromResult<Payment?>(null);
        public Task<IReadOnlyList<Payment>> ListByShiftAsync(int shiftId, CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyList<Payment>>([]);
        public Task AddAsync(Payment payment, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task SaveAsync(CancellationToken cancellationToken) => Task.CompletedTask;
    }

    private sealed class FakePaymentRepository : IPaymentRepository
    {
        public Task AddAsync(Payment payment, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task<Payment?> GetByCodeAsync(string paymentCode, CancellationToken cancellationToken) => Task.FromResult<Payment?>(null);
        public Task SaveCallbackResultAsync(Payment? payment, PaymentCallbackLog callbackLog, OutboxMessage? outboxMessage,
            CancellationToken cancellationToken) => Task.CompletedTask;
    }

    private sealed class RejectingVnpayGateway : IVnpayGateway
    {
        public string GeneratePaymentUrl(string paymentCode, decimal amount, string orderInfo, string ipAddress, DateTime createdAtUtc,
            DateTime expiresAtUtc) => "https://sandbox.vnpayment.vn/test";
        public bool ValidateCallbackSignature(IReadOnlyDictionary<string, string> parameters) => false;
    }
}
