using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AdminService.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPartnerRepresentativeIdentity : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "LegalRepresentativeDateOfBirth",
                table: "PartnerApplications",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LegalRepresentativeIdNumberEncrypted",
                table: "PartnerApplications",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LegalRepresentativeIdNumberEncrypted",
                table: "LotContracts",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "LegalRepresentativeDateOfBirth",
                table: "PartnerApplications");

            migrationBuilder.DropColumn(
                name: "LegalRepresentativeIdNumberEncrypted",
                table: "PartnerApplications");

            migrationBuilder.DropColumn(
                name: "LegalRepresentativeIdNumberEncrypted",
                table: "LotContracts");
        }
    }
}
