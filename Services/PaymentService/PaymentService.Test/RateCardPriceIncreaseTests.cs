using System.Reflection;
using ParkingManagement.SharedKernel.Domain;
using ParkingManagement.SharedKernel.Enums;
using ParkingManagement.SharedKernel.Exceptions;
using PaymentService.Application.Features.RateCards;
using PaymentService.Domain.Entities;
using Xunit;
using static PaymentService.Test.RateCardPriceControlTests;
using static PaymentService.Test.RateCardUseCaseTests;

namespace PaymentService.Test;

/// <summary>
/// US-072 AC2: tăng > 30% xét trên tiền khách trả; không lách được bằng cấu trúc block, phụ thu, loại xe,
/// ngày kết thúc hay bảng giá chờ ngày.
/// </summary>
public class RateCardPriceIncreaseTests
{
    private static readonly DateTimeOffset FixedNow = new(2026, 11, 8, 8, 0, 0, TimeSpan.Zero);
    private static readonly DateTime Now = FixedNow.UtcDateTime;

    private static CreateRateRuleRequest Rule(VehicleType type, decimal price, int from = 0, int? to = null, int block = 60)
        => new(type, from, to, block, price, 1);

    /// <summary>Giá đang chạy; có giá SUV nên mọi loại xe đều tính được tiền.</summary>
    private static CreateRateCardCommand Baseline() => new(
        1, 2, "Bảng giá mới", Now.AddHours(24), null,
        OvernightSurcharge: 20_000m, WeekendMultiplier: 1.2m, HolidayMultiplier: 1.5m,
        OversizedMultiplier: 1.5m, OverstayMultiplier: 1.5m, MaxDailyAmount: 200_000m,
        [Rule(VehicleType.Sedan, 10_000m), Rule(VehicleType.Suv, 20_000m)]);

    private static RateCard Card(int id, CreateRateCardCommand c, DateTime from, DateTime? to = null, bool isActive = true)
    {
        var card = new RateCard
        {
            ParkingLotId = c.ParkingLotId,
            OwnerProfileId = c.OwnerProfileId,
            Name = $"Bảng {id}",
            EffectiveFromUtc = from,
            EffectiveToUtc = to,
            IsActive = isActive,
            OvernightSurcharge = c.OvernightSurcharge,
            WeekendMultiplier = c.WeekendMultiplier,
            HolidayMultiplier = c.HolidayMultiplier,
            OversizedMultiplier = c.OversizedMultiplier,
            OverstayMultiplier = c.OverstayMultiplier,
            MaxDailyAmount = c.MaxDailyAmount,
            Rules = c.Rules.Select(r => new RateRule
            {
                VehicleType = r.VehicleType,
                FromMinute = r.FromMinute,
                ToMinute = r.ToMinute,
                BlockMinutes = r.BlockMinutes,
                PricePerBlock = r.PricePerBlock,
                SortOrder = r.SortOrder
            }).ToList()
        };
        typeof(BaseEntity).GetProperty(nameof(BaseEntity.Id))!.SetValue(card, id);
        return card;
    }

    private static (CreateRateCardUseCase UseCase, FakeRateCardManagementRepository Repo) Setup(params RateCard[] cards)
    {
        var repo = new FakeRateCardManagementRepository();
        repo.RateCards.AddRange(cards);
        return (new CreateRateCardUseCase(repo, timeProvider: new FakeTimeProvider(FixedNow)), repo);
    }

    private static Task<RateCardDetailDto> CreateOverRunningBaseline(CreateRateCardCommand command)
        => Setup(Card(100, Baseline(), Now.AddDays(-10))).UseCase.ExecuteAsync(command);

    public static TheoryData<string, CreateRateCardCommand> IncreasesAbove30Percent()
    {
        var b = Baseline();
        var suv = Rule(VehicleType.Suv, 20_000m);
        return new()
        {
            { "hệ số cuối tuần", b with { WeekendMultiplier = 1.6m } },
            { "hệ số ngày lễ", b with { HolidayMultiplier = 2.0m } },
            { "hệ số xe quá khổ", b with { OversizedMultiplier = 2.0m } },
            { "hệ số quá giờ", b with { OverstayMultiplier = 2.0m } },
            { "nâng trần ngày", b with { MaxDailyAmount = 300_000m } },
            { "bỏ trần ngày", b with { MaxDailyAmount = null } },
            { "rút ngắn block", b with { Rules = [Rule(VehicleType.Sedan, 10_000m, block: 45), suv] } },
            { "thêm bậc từ phút 60", b with { Rules = [Rule(VehicleType.Sedan, 10_000m, to: 60), Rule(VehicleType.Sedan, 40_000m, from: 60), suv] } },
            { "bậc đắt sau 48 giờ", b with { MaxDailyAmount = null, Rules = [Rule(VehicleType.Sedan, 10_000m, to: 4000), Rule(VehicleType.Sedan, 9_000_000m, from: 4000), suv] } },
            { "giá riêng cho xe quá khổ", b with { Rules = [.. b.Rules, Rule(VehicleType.Oversized, 45_000m)] } },
            { "giá riêng cho xe máy thay giá SUV", b with { Rules = [.. b.Rules, Rule(VehicleType.Motorbike, 30_000m)] } },
            { "bỏ giá Sedan để tính theo SUV", b with { Rules = [suv] } },
            { "block +20% cộng dồn hệ số cuối tuần +20%", b with { WeekendMultiplier = 1.44m, Rules = [Rule(VehicleType.Sedan, 12_000m), suv] } }
        };
    }

    [Theory]
    [MemberData(nameof(IncreasesAbove30Percent))]
    public async Task ExecuteAsync_CustomerPaysOver30PercentMore_RequiresAdminApproval(string scenario, CreateRateCardCommand command)
    {
        var result = await CreateOverRunningBaseline(command);

        Assert.True(result.RequiresAdminApproval, scenario);
        Assert.False(result.IsActive);
    }

    [Fact]
    public async Task ExecuteAsync_EveryPriceUpExactly30Percent_ActivatesImmediately()
    {
        var command = Baseline() with
        {
            OvernightSurcharge = 26_000m,
            MaxDailyAmount = 260_000m,
            Rules = [Rule(VehicleType.Sedan, 13_000m), Rule(VehicleType.Suv, 26_000m)]
        };

        var result = await CreateOverRunningBaseline(command);

        Assert.False(result.RequiresAdminApproval);
        Assert.Equal(30m, result.MaxPriceIncreasePercentage);
    }

    [Fact]
    public async Task ExecuteAsync_SurchargeUp40PercentButTotalUnder30_ActivatesImmediately()
    {
        var result = await CreateOverRunningBaseline(Baseline() with { OvernightSurcharge = 28_000m });

        Assert.False(result.RequiresAdminApproval);
        Assert.Equal(26.67m, result.MaxPriceIncreasePercentage); // 30.000đ → 38.000đ
    }

    [Fact]
    public async Task ExecuteAsync_FreeBlockBecomesPaid_RequiresAdminApprovalWithCappedPercentage()
    {
        var free = Baseline() with { OvernightSurcharge = 0m, Rules = [Rule(VehicleType.Suv, 0m)] };
        var (useCase, _) = Setup(Card(100, free, Now.AddDays(-10)));

        var result = await useCase.ExecuteAsync(free with { Rules = [Rule(VehicleType.Suv, 1_000m)] });

        Assert.True(result.RequiresAdminApproval);
        Assert.Equal(RateCardPriceIncrease.MaxPercentage, result.MaxPriceIncreasePercentage);
    }

    [Fact]
    public async Task ExecuteAsync_HugeIncrease_PercentageFitsAuditColumn()
    {
        var result = await CreateOverRunningBaseline(Baseline() with
        {
            MaxDailyAmount = null,
            Rules = [Rule(VehicleType.Suv, 90_000_000m)]
        });

        Assert.Equal(RateCardPriceIncrease.MaxPercentage, result.MaxPriceIncreasePercentage);
    }

    [Fact]
    public async Task ExecuteAsync_VehicleTypeNeverPriced_HasNoBaseline()
    {
        var sedanOnly = Baseline() with { Rules = [Rule(VehicleType.Sedan, 10_000m)] };
        var (useCase, _) = Setup(Card(100, sedanOnly, Now.AddDays(-10)));

        var result = await useCase.ExecuteAsync(sedanOnly with { Rules = [.. sedanOnly.Rules, Rule(VehicleType.Motorbike, 90_000m)] });

        Assert.False(result.RequiresAdminApproval);
    }

    [Fact]
    public async Task ExecuteAsync_VehicleTypeDroppedThenReAdded_ComparesWithLastPriceOfThatType()
    {
        var sedan = Baseline() with { Rules = [Rule(VehicleType.Sedan, 10_000m)] };
        var motorbikeOnly = Baseline() with { Rules = [Rule(VehicleType.Motorbike, 5_000m)] };
        var (useCase, _) = Setup(
            Card(100, sedan, Now.AddDays(-20), Now.AddDays(-10)),
            Card(101, motorbikeOnly, Now.AddDays(-10)));

        var result = await useCase.ExecuteAsync(motorbikeOnly with
        {
            Rules = [.. motorbikeOnly.Rules, Rule(VehicleType.Sedan, 100_000m)]
        });

        Assert.True(result.RequiresAdminApproval);
    }

    [Fact]
    public async Task ExecuteAsync_CardAwaitingApproval_IsNotUsedAsBaseline()
    {
        var expensive = Baseline() with { Rules = [Rule(VehicleType.Suv, 90_000m)] };
        var (useCase, _) = Setup(
            Card(100, Baseline(), Now.AddDays(-10)),
            Card(101, expensive, Now.AddDays(-1), isActive: false));

        var result = await useCase.ExecuteAsync(expensive);

        Assert.True(result.RequiresAdminApproval);
    }

    [Fact]
    public async Task ExecuteAsync_ClientSetsEffectiveTo_ThrowsAndWritesNothing()
    {
        var running = Card(100, Baseline(), Now.AddDays(-10));
        var (useCase, repo) = Setup(running);

        await Assert.ThrowsAsync<ValidationException>(() =>
            useCase.ExecuteAsync(Baseline() with { EffectiveToUtc = Now.AddHours(25) }));

        Assert.Single(repo.RateCards);
        Assert.Null(running.EffectiveToUtc);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public async Task ExecuteAsync_NonPositiveDailyCap_Throws(int cap)
        => await Assert.ThrowsAsync<ValidationException>(() =>
            CreateOverRunningBaseline(Baseline() with { MaxDailyAmount = cap }));

    [Fact]
    public async Task ExecuteAsync_InvalidRequestOnNeverPricedLot_KeepsPendingCard()
    {
        var pending = Card(100, Baseline(), Now.AddDays(2));
        var (useCase, _) = Setup(pending);

        await Assert.ThrowsAsync<ValidationException>(() =>
            useCase.ExecuteAsync(Baseline() with { EffectiveFromUtc = Now, WeekendMultiplier = 9m }));

        Assert.True(pending.IsActive);
    }

    [Theory]
    [InlineData(24)]  // sớm hơn bảng đang chờ
    [InlineData(120)] // muộn hơn: bảng đang chạy phải được kéo dài, không để trống giá
    public async Task ExecuteAsync_NewCardReplacesPendingCard_AndMovesEndOfRunningCard(int hours)
    {
        var pendingFrom = Now.AddHours(72);
        var running = Card(100, Baseline(), Now.AddDays(-10), pendingFrom);
        var pending = Card(101, Baseline(), pendingFrom);
        var (useCase, _) = Setup(running, pending);

        var result = await useCase.ExecuteAsync(Baseline() with { EffectiveFromUtc = Now.AddHours(hours) });

        Assert.True(result.IsActive);
        Assert.Null(result.EffectiveToUtc);
        Assert.False(pending.IsActive);
        Assert.Equal(Now.AddHours(hours), running.EffectiveToUtc);
    }

    [Fact]
    public async Task ExecuteAsync_NewCardNeedsApproval_LeavesRunningAndPendingCardsUntouched()
    {
        var pendingFrom = Now.AddHours(72);
        var running = Card(100, Baseline(), Now.AddDays(-10), pendingFrom);
        var pending = Card(101, Baseline(), pendingFrom);
        var (useCase, _) = Setup(running, pending);

        var result = await useCase.ExecuteAsync(Baseline() with { WeekendMultiplier = 2.0m });

        Assert.True(result.RequiresAdminApproval);
        Assert.True(pending.IsActive);
        Assert.Equal(pendingFrom, running.EffectiveToUtc);
    }
}
