using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace ParkingService.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddKybPartnerDocsAndSurveyOutcome : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "BusinessLicenseFromPartner",
                table: "KybApplications",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "FieldSurveyPassed",
                table: "KybApplications",
                type: "boolean",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "FieldSurveyorName",
                table: "KybApplications",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "BusinessLicenseFromPartner",
                table: "KybApplications");

            migrationBuilder.DropColumn(
                name: "FieldSurveyPassed",
                table: "KybApplications");

            migrationBuilder.DropColumn(
                name: "FieldSurveyorName",
                table: "KybApplications");
        }
    }
}
