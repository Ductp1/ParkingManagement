using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SupportService.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ComplaintOpenPerBookingUnique : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "UX_Complaints_OpenPerBooking",
                table: "Complaints",
                column: "BookingId",
                unique: true,
                filter: "\"BookingId\" IS NOT NULL AND \"Status\" NOT IN ('Resolved', 'Rejected')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_Complaints_OpenPerBooking",
                table: "Complaints");
        }
    }
}
