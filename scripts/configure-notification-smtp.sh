#!/usr/bin/env bash
# Cho NotificationService gửi email thật bằng đúng tài khoản SMTP đang dùng cho OTP của UserService (chỉ trên máy local).
# Đọc Otp:Smtp trong UserService.API/appsettings.Local.json và ghi mục SmtpConfiguration vào
# NotificationService.API/appsettings.Local.json (cả hai file đều gitignore). Không in giá trị nào.
#   scripts/configure-notification-smtp.sh          bật gửi thật
#   scripts/configure-notification-smtp.sh --mock   quay về chế độ giả lập
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
python3 -I - "$ROOT" "${1:-}" <<'PY'
import json, os, sys
root, mode = sys.argv[1], sys.argv[2]
source = os.path.join(root, 'Services/UserService/UserService.API/appsettings.Local.json')
target = os.path.join(root, 'Services/NotificationService/NotificationService.API/appsettings.Local.json')

def load(path):
    with open(path, encoding='utf-8-sig') as f:
        return json.load(f)

settings = load(target) if os.path.exists(target) else {}
if mode == '--mock':
    settings.setdefault('SmtpConfiguration', {})['UseMock'] = True
else:
    smtp = load(source).get('Otp', {}).get('Smtp', {}) if os.path.exists(source) else {}
    missing = [k for k in ('Host', 'Port', 'FromAddress', 'Username', 'Password') if not smtp.get(k)]
    if missing:
        sys.exit('UserService chưa cấu hình Otp:Smtp (thiếu: %s). Chạy cấu hình OTP email trước.' % ', '.join(missing))
    settings['SmtpConfiguration'] = {
        'UseMock': False,
        'Host': smtp['Host'],
        'Port': int(smtp['Port']),
        'EnableSsl': True,
        'Username': smtp['Username'],
        'Password': smtp['Password'],
        'FromEmail': smtp['FromAddress'],
        'FromName': smtp.get('FromName') or 'Parking Management',
    }

fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, 'w', encoding='utf-8') as f:
    json.dump(settings, f, indent=2, ensure_ascii=False)
print('Đã ghi SmtpConfiguration (%s). Khởi động lại NotificationService để áp dụng.' % ('giả lập' if mode == '--mock' else 'gửi thật'))
PY
