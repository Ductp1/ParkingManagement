using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ParkingService.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RecountAvailableSlots : Migration
    {
        /// <summary>Chỉ sửa dữ liệu: bãi tạo mới kẹt ở 0 chỗ trống dù đã có ô đỗ trống ("Hết chỗ" phía tài xế, 30/11).</summary>
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE "ParkingLots" AS l
                SET "AvailableSlots" = LEAST(l."TotalSlots", c.free)
                FROM (
                    SELECT z."ParkingLotId" AS id,
                           COUNT(*) FILTER (WHERE s."IsActive" AND s."State" = 'Available' AND NOT f."IsClosed" AND NOT z."IsClosed") AS free
                    FROM "Slots" s
                    JOIN "Floors" f ON f."Id" = s."FloorId"
                    JOIN "Zones" z ON z."Id" = f."ZoneId"
                    GROUP BY z."ParkingLotId"
                ) AS c
                WHERE l."Id" = c.id AND l."AvailableSlots" = 0 AND c.free > 0;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Không hoàn nguyên: giá trị 0 cũ là sai.
        }
    }
}
