import { useEffect } from 'react';
import * as SignalR from '@microsoft/signalr';
import { useAppDispatch, useAppSelector } from '@/store';
import { fetchNotificationInbox, notificationReceived } from '@/store/slices/notificationSlice';
import { pushToast } from '@/store/slices/toastSlice';
import type { NotificationMessageDto } from '@/types/notification';

/**
 * Hub SignalR của NotificationService – gọi TRỰC TIẾP :5106 vì Gateway chưa có
 * route cho /hubs/* (xem Services/NotificationService/API_DIAGRAM.md).
 * BẢO MẬT (fix TV6): hub giờ [Authorize] — identity user lấy từ claim `sub` của JWT
 * (truyền bằng accessTokenFactory → SDK nối ?access_token=... chuẩn SignalR), KHÔNG còn
 * tự khai ?userId= trên URL và KHÔNG còn fallback "userId = 5" khi tài khoản chưa tải xong
 * (trước đây hook nối nhầm hộp thư của user 5 cho người chưa đăng nhập).
 */
const HUB_URL = import.meta.env.VITE_NOTIFICATION_HUB_URL || 'http://localhost:5106/hubs/notify';

/**
 * Kết nối real-time nhận thông báo không cần refresh trang:
 *  - Chạy CHỈ khi đã đăng nhập (có user.id + token); chưa tải xong tài khoản → chưa nối.
 *  - Event "ReceiveNotification" → cập nhật chuông (Redux) + bật toast popup.
 *  - Tự reconnect (withAutomaticReconnect); sau khi reconnect sẽ refetch inbox
 *    để không sót thông báo trong thời gian offline.
 */
export const useNotificationHub = (): void => {
  const dispatch = useAppDispatch();
  const userId = useAppSelector((state) => state.auth.user?.id);
  const token = useAppSelector((state) => state.auth.token);

  useEffect(() => {
    // Fix TV6: hết fallback userId mặc định — chưa đăng nhập/chưa tải xong user thì KHÔNG nối hub.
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