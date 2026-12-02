using ParkingManagement.SharedKernel.Enums;
using ParkingManagement.SharedKernel.Exceptions;
using PaymentService.Application.Features;
using PaymentService.Application.Features.RateCards;
using PaymentService.Domain.Entities;
using PaymentService.Domain.Services;
using Xunit;

namespace PaymentService.Test;

/// <summary>Bậc giá liên tục, miễn kiểm tăng giá khi bảng cũ hở, và giá "từ X đ/giờ".</summary>
public class RateRuleCoverageTests
{
    private static RateRule Rule(int from, int? to, decimal price = 10_000m, VehicleType type = VehicleType.Sedan, int block = 60)
        => new() { VehicleType = type, FromMinute = from, ToMinute = to, BlockMinutes = block, PricePerBlock = price };

    [Fact]
    public void FindGap_ContinuousRules_ReturnsNull()
        => Assert.Null(RateRuleCoverage.FindGap([Rule(240, null), Rule(0, 60), Rule(60, 240)]));

    [Theory]
    [InlineData(0, 60, 240, "hở 60–240")]
    [InlineData(0, 120, 60, "chồng lấn")]
    [InlineData(30, 60, 60, "hở 0–30")]
    public void FindGap_BrokenRules_DescribesProblem(int firstFrom, int firstTo, int secondFrom, string expected)
        => Assert.Contains(expected, RateRuleCoverage.FindGap([Rule(firstFrom, firstTo), Rule(secondFrom, null)]));

    [Fact]
    public void FindGap_LastTierHasEnd_IsGap()
        => Assert.Contains("từ phút 60 trở đi", RateRuleCoverage.FindGap([Rule(0, 60)]));

    [Fact]
    public void FindGap_ChecksEachVehicleType()
        => Assert.Contains("Suv", RateRuleCoverage.FindGap([Rule(0, null), Rule(60, null, type: VehicleType.Suv)]));

    [Fact]
    public async Task Create_WithGap_Throws400()
    {
        var useCase = new CreateRateCardUseCase(new Repo());
        var ex = await Assert.ThrowsAsync<ValidationException>(() =>
            useCase.ExecuteAsync(Command(new(VehicleType.Sedan, 0, 60, 60, 15_000m, 1), new(VehicleType.Sedan, 240, null, 60, 25_000m, 2))));
        Assert.Equal("RATE_RULE_GAP", ex.Code);
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public async Task Create_PriceIncrease_OnlySkipsApprovalWhenRunningCardHasGap(bool runningHasGap, bool expectApproval)
    {
        var repo = new Repo();
        var running = new RateCard { ParkingLotId = 1, OwnerProfileId = 2, Name = "Cũ", EffectiveFromUtc = DateTime.UtcNow.AddDays(-2), IsActive = true };
        running.Rules.Add(Rule(0, runningHasGap ? 60 : null, 15_000m));
        if (runningHasGap) running.Rules.Add(Rule(240, null, 25_000m));
        repo.Cards.Add(running);

        var result = await new CreateRateCardUseCase(repo).ExecuteAsync(Command(new CreateRateRuleRequest(VehicleType.Sedan, 0, null, 60, 30_000m, 1)));

        Assert.Equal(expectApproval, result.RequiresAdminApproval);
        Assert.True(result.MaxPriceIncreasePercentage > 30m);
    }

    [Fact]
    public async Task FromPrices_UsesCheapestCarFirstTierPerHour_AndSkipsUnpricedLots()
    {
        var card = new RateCard { ParkingLotId = 1 };
        card.Rules.Add(Rule(0, null, 10_000m, block: 30));
        card.Rules.Add(Rule(0, null, 5_000m, VehicleType.Motorbike));
        var useCase = new GetFromPricesUseCase(new Active(card), TimeProvider.System);

        var result = await useCase.ExecuteAsync([1, 2]);

        Assert.Equal(20_000m, Assert.Single(result).PricePerHour);
        await Assert.ThrowsAsync<ValidationException>(() => useCase.ExecuteAsync([]));
        await Assert.ThrowsAsync<ValidationException>(() => useCase.ExecuteAsync([0]));
    }

    private static CreateRateCardCommand Command(params CreateRateRuleRequest[] rules)
        => new(1, 2, "Mới", DateTime.UtcNow.AddDays(1), null, 0m, 1m, 1m, 1m, 1.5m, null, rules);

    private sealed class Active(RateCard card) : IRateCardRepository
    {
        public Task<RateCard?> GetActiveAsync(int parkingLotId, DateTime atUtc, CancellationToken cancellationToken)
            => Task.FromResult<RateCard?>(card);

        public Task<IReadOnlyList<RateCard>> GetActiveByLotsAsync(IReadOnlyCollection<int> parkingLotIds, DateTime atUtc,
            CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyList<RateCard>>([card]);
    }

    private sealed class Repo : PaymentService.Application.Interfaces.IRateCardManagementRepository
    {
        public readonly List<RateCard> Cards = [];
        public Task<RateCard?> GetByIdAsync(int id, CancellationToken cancellationToken) => Task.FromResult(Cards.FirstOrDefault(c => c.Id == id));
        public Task<IReadOnlyList<RateCard>> GetByParkingLotIdAsync(int parkingLotId, CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyList<RateCard>>(Cards.ToList());
        public Task AddAsync(RateCard rateCard, CancellationToken cancellationToken) { Cards.Add(rateCard); return Task.CompletedTask; }
        public Task UpdateAsync(RateCard rateCard, CancellationToken cancellationToken) => Task.CompletedTask;
    }
}
