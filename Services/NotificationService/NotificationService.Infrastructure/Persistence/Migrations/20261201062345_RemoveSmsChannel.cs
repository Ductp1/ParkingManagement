using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace NotificationService.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RemoveSmsChannel : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Bỏ kênh SMS: enum lưu dạng chuỗi, dòng 'Sms' còn lại sẽ làm EF không đọc được.
            migrationBuilder.Sql("""DELETE FROM "Notifications" WHERE "Channel" = 'Sms';""");
            migrationBuilder.Sql("""DELETE FROM "NotificationPreferences" WHERE "Channel" = 'Sms';""");

            migrationBuilder.DeleteData(
                table: "NotificationTemplates",
                keyColumn: "Id",
                keyValue: 1);

            migrationBuilder.DeleteData(
                table: "NotificationTemplates",
                keyColumn: "Id",
                keyValue: 19);

            migrationBuilder.DeleteData(
                table: "NotificationTemplates",
                keyColumn: "Id",
                keyValue: 20);

            migrationBuilder.UpdateData(
                table: "NotificationTemplates",
                keyColumn: "Id",
                keyValue: 44,
                column: "BodyTemplate",
                value: "Bãi {LotName} đã ĐÓNG khẩn cấp lúc {StoppedAt}. Lý do: {Reason}. {Count} booking bị ảnh hưởng — khách đã nhận thông báo đa kênh (push/email/in-app). Booking mới bị chặn cho đến khi mở lại bãi.");

            migrationBuilder.UpdateData(
                table: "NotificationTemplates",
                keyColumn: "Id",
                keyValue: 45,
                column: "BodyTemplate",
                value: "Lot {LotName} was emergency-stopped at {StoppedAt}. Reason: {Reason}. {Count} affected bookings were notified across channels (push/email/in-app). New bookings are blocked until you lift the closure.");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.UpdateData(
                table: "NotificationTemplates",
                keyColumn: "Id",
                keyValue: 44,
                column: "BodyTemplate",
                value: "Bãi {LotName} đã ĐÓNG khẩn cấp lúc {StoppedAt}. Lý do: {Reason}. {Count} booking bị ảnh hưởng — khách đã nhận thông báo đa kênh (push/SMS/email/in-app). Booking mới bị chặn cho đến khi mở lại bãi.");

            migrationBuilder.UpdateData(
                table: "NotificationTemplates",
                keyColumn: "Id",
                keyValue: 45,
                column: "BodyTemplate",
                value: "Lot {LotName} was emergency-stopped at {StoppedAt}. Reason: {Reason}. {Count} affected bookings were notified across channels (push/SMS/email/in-app). New bookings are blocked until you lift the closure.");

            migrationBuilder.InsertData(
                table: "NotificationTemplates",
                columns: new[] { "Id", "BodyTemplate", "Channel", "CreatedAtUtc", "IsActive", "Key", "Language", "TitleTemplate", "UpdatedAtUtc" },
                values: new object[,]
                {
                    { 1, "Mã OTP Smart Parking của bạn là {Code}, hiệu lực 5 phút.", "Sms", new DateTime(2026, 10, 1, 0, 0, 0, 0, DateTimeKind.Utc), true, "OTP_CODE", "vi", "Mã xác thực", null },
                    { 19, "Bãi {LotName} tạm đóng. Booking {BookingCode} sẽ được hoàn tiền hoặc đổi bãi.", "Sms", new DateTime(2026, 10, 1, 0, 0, 0, 0, DateTimeKind.Utc), true, "EMERGENCY_CLOSURE", "vi", "Bãi đóng khẩn cấp", null },
                    { 20, "Lot {LotName} is temporarily closed. Booking {BookingCode} will be refunded or relocated.", "Sms", new DateTime(2026, 10, 1, 0, 0, 0, 0, DateTimeKind.Utc), true, "EMERGENCY_CLOSURE", "en", "Emergency closure", null }
                });
        }
    }
}
