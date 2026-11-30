using System.Buffers.Binary;
using AdminService.Application.Features.Decorations;
using AdminService.Application.Features.PartnerOnboarding;
using AdminService.Domain.Entities;
using ParkingManagement.SharedKernel.Exceptions;

namespace AdminService.Test;

public class LotDecorationTests
{
    private readonly Repo _repo = new();
    private readonly Storage _storage = new();
    private LotDecorationUseCase UseCase => new(_repo, new Floors(), _storage);

    private static UploadedFile Glb(int length = 24, uint version = 2, string magic = "glTF")
    {
        var bytes = new byte[length];
        System.Text.Encoding.ASCII.GetBytes(magic).CopyTo(bytes, 0);
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(4), version);
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(8), (uint)length);
        return new UploadedFile("../cay xanh.glb", length, bytes);
    }

    private Task<LotDecorationDto> Upload(UploadedFile file, int floorId = 11, DecorationPlacement? at = null, int lotId = 1)
        => UseCase.UploadAsync(lotId, floorId, file, at ?? new DecorationPlacement(2, 3), 1, default);

    [Fact]
    public async Task Upload_move_and_delete_keep_file_and_audit_in_step()
    {
        var created = await Upload(Glb(), at: new DecorationPlacement(2, 3, -90, 1.5));
        Assert.Equal(270, created.RotationDeg);
        Assert.Equal("cay xanh.glb", created.FileName);
        Assert.Single(_storage.Files);
        Assert.EndsWith($"model.glb?v={created.Sha256}", created.ModelPath);
        Assert.Equal(24, (await UseCase.GetModelAsync(created.Id, default)).Content.Length);

        var moved = await UseCase.MoveAsync(created.Id, new DecorationPlacement(4, 5, 450, 2), 1, default);
        Assert.Equal((4, 5, 90, 2d), (moved.X, moved.Y, moved.RotationDeg, moved.Scale));

        await UseCase.DeleteAsync(created.Id, 1, default);
        Assert.Empty(_storage.Files);
        Assert.Empty(await UseCase.ListAsync(1, default));
        Assert.Equal(["LotDecorationAdded", "LotDecorationMoved", "LotDecorationRemoved"], _repo.Audits.Select(a => a.Action));
    }

    [Theory]
    [InlineData(24, 2u, "PK\u0003\u0004")]
    [InlineData(24, 1u, "glTF")]
    [InlineData(12, 2u, "glTF")]
    [InlineData(20 * 1024 * 1024 + 1, 2u, "glTF")]
    public async Task Upload_rejects_non_glb_and_oversized_files(int length, uint version, string magic)
    {
        await Assert.ThrowsAsync<ValidationException>(() => Upload(Glb(length, version, magic)));
        Assert.Empty(_storage.Files);
    }

    [Theory]
    [InlineData(-1, 0, 1.0)]
    [InlineData(0, 500, 1.0)]
    [InlineData(0, 0, 0.0)]
    [InlineData(0, 0, 11.0)]
    [InlineData(0, 0, double.NaN)]
    public async Task Upload_rejects_invalid_placement(int x, int y, double scale)
        => await Assert.ThrowsAsync<ValidationException>(() => Upload(Glb(), at: new DecorationPlacement(x, y, 0, scale)));

    [Fact]
    public async Task Upload_checks_lot_floor_and_limit()
    {
        await Assert.ThrowsAsync<NotFoundException>(() => Upload(Glb(), lotId: 99));
        await Assert.ThrowsAsync<ValidationException>(() => Upload(Glb(), floorId: 12));
        for (var i = 0; i < LotDecorationUseCase.MaxPerLot; i++) await Upload(Glb());
        await Assert.ThrowsAsync<ConflictException>(() => Upload(Glb()));
        Assert.Equal(LotDecorationUseCase.MaxPerLot, _storage.Files.Count);
    }

    [Fact]
    public async Task Upload_removes_the_file_when_saving_fails()
    {
        _repo.FailSave = true;
        await Assert.ThrowsAsync<InvalidOperationException>(() => Upload(Glb()));
        Assert.Empty(_storage.Files);
    }

    private sealed class Floors : ILotFloorDirectory
    {
        public Task<IReadOnlyList<int>?> GetFloorIdsAsync(int parkingLotId, CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyList<int>?>(parkingLotId == 1 ? [11] : null);
    }

    private sealed class Storage : IFileStorage
    {
        public Dictionary<string, byte[]> Files { get; } = [];
        public Task SaveAsync(string key, byte[] content, CancellationToken cancellationToken) { Files[key] = content; return Task.CompletedTask; }
        public Task<byte[]?> ReadAsync(string key, CancellationToken cancellationToken) => Task.FromResult(Files.GetValueOrDefault(key));
        public Task DeleteAsync(string key, CancellationToken cancellationToken) { Files.Remove(key); return Task.CompletedTask; }
    }

    private sealed class Repo : ILotDecorationRepository
    {
        private readonly List<LotDecoration> _rows = [];
        private int _nextId;
        public List<AuditLog> Audits { get; } = [];
        public bool FailSave;
        public Task<IReadOnlyList<LotDecoration>> ListByLotAsync(int parkingLotId, CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyList<LotDecoration>>(_rows.Where(d => d.ParkingLotId == parkingLotId).ToList());
        public Task<LotDecoration?> GetAsync(int id, CancellationToken cancellationToken) => Task.FromResult(_rows.SingleOrDefault(d => d.Id == id));
        public Task<int> CountByLotAsync(int parkingLotId, CancellationToken cancellationToken) => Task.FromResult(_rows.Count(d => d.ParkingLotId == parkingLotId));
        public void Add(LotDecoration decoration)
        {
            typeof(ParkingManagement.SharedKernel.Domain.BaseEntity).GetProperty("Id")!.SetValue(decoration, ++_nextId);
            _rows.Add(decoration);
        }
        public void Remove(LotDecoration decoration) => _rows.Remove(decoration);
        public void AddAudit(AuditLog auditLog) => Audits.Add(auditLog);
        public Task SaveChangesAsync(CancellationToken cancellationToken)
            => FailSave ? throw new InvalidOperationException("db down") : Task.CompletedTask;
    }
}
