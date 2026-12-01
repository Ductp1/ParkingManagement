import { useEffect } from 'react';
import * as SignalR from '@microsoft/signalr';
import { useAppDispatch, useAppSelector } from '@/store';
import { fetchNotificationInbox, notificationReceived } from '@/store/slices/notificationSlice';
import { pushToast } from '@/store/slices/toastSlice';
import type { NotificationMessageDto } from '@/types/notification';

/**
 * Hub SignalR của NotificationService – gọi TRỰC TIẾP :5106 vì Gateway chưa có
 * route cho /hubs/* (xem Services/NotificationService/API_DIAGRAM.md).
 * Hub yêu cầu JWT và join group "user-{userId}" theo token (NotificationHub.OnConnectedAsync).
 */
const HUB_URL = import.meta.env.VITE_NOTIFICATION_HUB_URL || 'http://localhost:5106/hubs/notify';

/**
 * Kết nối real-time nhận thông báo không cần refresh trang:
 *  - Event "ReceiveNotification" → cập nhật chuông (Redux) + bật toast popup.
 *  - Tự reconnect (withAutomaticReconnect); sau khi reconnect sẽ refetch inbox
 *    để không sót thông báo trong thời gian offline.
 */
export const useNotificationHub = (): void => {
  const dispatch = useAppDispatch();
  const userId = useAppSelector((state) => state.auth.user?.id);
  const token = useAppSelector((state) => state.auth.token);

  useEffect(() => {
    // Hub và hộp thư yêu cầu đăng nhập: khách không kết nối.
    if (!userId || !token) return;
    let stopped = false;

    const connection = new SignalR.HubConnectionBuilder()
      .withUrl(HUB_URL, { accessTokenFactory: () => token })
      .withAutomaticReconnect([0, 3000, 5000, 10000, 15000])
      .configureLogging(SignalR.LogLevel.Warning)
      .build();

    connection.on('ReceiveNotification', (msg: NotificationMessageDto) => {
      // 1. Cập nhật chuông: thêm vào đầu danh sách + tăng badge chưa đọc.
      dispatch(notificationReceived(msg));
      // 2. Bật toast popup (tự ẩn sau >= 10s, đóng được bằng tay; bấm vào toast
      //    sẽ điều hướng tới thông tin đặt chỗ của thông báo qua dataJson).
      dispatch(pushToast({ id: msg.notificationId, title: msg.title, body: msg.body, dataJson: msg.dataJson }));
    });

    connection.onreconnected(() => {
      dispatch(fetchNotificationInbox(userId));
    });

    const start = async (): Promise<void> => {
      try {
        await connection.start();
      } catch {
        // Service chưa chạy / mất mạng → thử lại sau 5s cho tới khi dừng (unmount).
        // Kiểm tra stopped cả KHI TIMER NỔ (fix leak: timer hẹn trước unmount không được start connection mới).
        if (!stopped) window.setTimeout(() => { if (!stopped) void start(); }, 5000);
      }
    };
    void start();

    return () => {
      stopped = true;
      void connection.stop();
    };
  }, [dispatch, userId, token]);
};