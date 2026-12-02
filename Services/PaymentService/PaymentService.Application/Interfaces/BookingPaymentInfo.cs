namespace PaymentService.Application.Interfaces;

/// <summary>
/// Thông tin tóm tắt của đơn đặt chỗ lấy từ BookingService để đối chiếu số tiền và quyền sở hữu trước khi tạo thanh toán.
/// </summary>
/// <param name="Id">Mã định danh duy nhất của đơn đặt chỗ.</param>
/// <param name="Code">Mã hiển thị của đơn đặt chỗ (ví dụ: BK-0002).</param>
/// <param name="Status">Trạng thái hiện tại của đơn đặt chỗ (PendingPayment, Confirmed...).</param>
/// <param name="UserId">Mã tài khoản tài xế tạo đơn đặt chỗ.</param>
/// <param name="ParkingLotId">Mã bãi đỗ xe của đơn đặt chỗ.</param>
/// <param name="OwnerProfileId">Mã hồ sơ chủ bãi xe thụ hưởng.</param>
/// <param name="TotalAmount">Tổng số tiền gốc phải thanh toán (VNĐ).</param>
/// <param name="PaidAmount">Số tiền đã thanh toán trước đó (VNĐ).</param>
public sealed record BookingPaymentInfo(
    int Id,
    string Code,
    string Status,
    int UserId,
    int ParkingLotId,
    int? OwnerProfileId,
    decimal TotalAmount,
    decimal PaidAmount);

