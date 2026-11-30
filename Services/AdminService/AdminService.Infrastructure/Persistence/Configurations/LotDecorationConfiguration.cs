using AdminService.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AdminService.Infrastructure.Persistence.Configurations;

public sealed class LotDecorationConfiguration : IEntityTypeConfiguration<LotDecoration>
{
    public void Configure(EntityTypeBuilder<LotDecoration> builder)
    {
        builder.Property(x => x.FileKey).HasMaxLength(300);
        builder.Property(x => x.FileName).HasMaxLength(200);
        builder.Property(x => x.Sha256).HasMaxLength(64);
        builder.HasIndex(x => x.ParkingLotId);
        builder.HasIndex(x => x.FileKey).IsUnique();
    }
}
