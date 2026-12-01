using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AdminService.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddRepresentativeCardDetails : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "LegalRepresentativeAddress",
                table: "PartnerApplications",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LegalRepresentativeGender",
                table: "PartnerApplications",
                type: "character varying(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "LegalRepresentativeIdExpiryDate",
                table: "PartnerApplications",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "LegalRepresentativeIdIssueDate",
                table: "PartnerApplications",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LegalRepresentativeIdIssuePlace",
                table: "PartnerApplications",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LegalRepresentativeAddress",
                table: "LotContracts",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "LegalRepresentativeIdIssueDate",
                table: "LotContracts",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LegalRepresentativeIdIssuePlace",
                table: "LotContracts",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "LegalRepresentativeAddress",
                table: "PartnerApplications");

            migrationBuilder.DropColumn(
                name: "LegalRepresentativeGender",
                table: "PartnerApplications");

            migrationBuilder.DropColumn(
                name: "LegalRepresentativeIdExpiryDate",
                table: "PartnerApplications");

            migrationBuilder.DropColumn(
                name: "LegalRepresentativeIdIssueDate",
                table: "PartnerApplications");

            migrationBuilder.DropColumn(
                name: "LegalRepresentativeIdIssuePlace",
                table: "PartnerApplications");

            migrationBuilder.DropColumn(
                name: "LegalRepresentativeAddress",
                table: "LotContracts");

            migrationBuilder.DropColumn(
                name: "LegalRepresentativeIdIssueDate",
                table: "LotContracts");

            migrationBuilder.DropColumn(
                name: "LegalRepresentativeIdIssuePlace",
                table: "LotContracts");
        }
    }
}
