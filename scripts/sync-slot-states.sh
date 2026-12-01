#!/usr/bin/env bash
# Đồng bộ một lần trạng thái ô đỗ (pm_parking) theo booking đang mở (pm_booking) và xe đang trong bãi (pm_gate).
# Ghi qua API state-override của ParkingService nên vẫn có SlotStateLogs. Chạy lại nhiều lần được; không sửa giá hay booking.
#   scripts/sync-slot-states.sh [--dry-run]
# Cấu hình: PG_CONTAINER (pm-postgres), PARKING_URL (http://localhost:5103),
#   GATE_KEY = khóa nội bộ GateService; không đặt thì đọc dòng GATE= trong .run-logs/internal-keys (do run-all.sh tạo).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PG_CONTAINER="${PG_CONTAINER:-pm-postgres}"
PARKING_URL="${PARKING_URL:-http://localhost:5103}"
DRY_RUN=false; [[ "${1:-}" == "--dry-run" ]] && DRY_RUN=true
KEY="${GATE_KEY:-}"
[[ -z "$KEY" && -f "$ROOT/.run-logs/internal-keys" ]] && KEY="$(sed -n 's/^GATE=//p' "$ROOT/.run-logs/internal-keys" | tail -1 | tr -d '\r')"
$DRY_RUN || [[ -n "$KEY" ]] || { echo "Thiếu GATE_KEY (khóa nội bộ GateService)." >&2; exit 1; }

query() { docker exec "$PG_CONTAINER" psql -U postgres -d "$1" -v ON_ERROR_STOP=1 -At -F'|' -c "$2"; }

tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT

# SlotId|Trạng thái mong muốn
query pm_booking "select \"SlotId\", case when \"Status\" in ('CheckedIn','Parking') then 'Occupied' else 'Reserved' end
  from \"Bookings\"
  where \"SlotId\" is not null and (
    \"Status\" in ('CheckedIn','Parking')
    or (\"Status\" in ('Confirmed','PendingOwnerApproval') and \"EndAtUtc\" > now())
    or (\"Status\" = 'PendingPayment' and \"HoldExpiresAtUtc\" > now()))" > "$tmp/desired"
query pm_gate "select \"SlotId\", 'Occupied' from \"ParkingSessions\" where \"SlotId\" is not null and \"Status\" = 'Active'" >> "$tmp/desired"

# SlotId|ParkingLotId|Mã ô|Trạng thái hiện tại|Nguồn của lần đổi gần nhất
query pm_parking "select s.\"Id\", z.\"ParkingLotId\", s.\"Code\", s.\"State\",
    coalesce((select l.\"Source\" from \"SlotStateLogs\" l where l.\"SlotId\" = s.\"Id\" order by l.\"Id\" desc limit 1), '')
  from \"Slots\" s join \"Floors\" f on f.\"Id\" = s.\"FloorId\" join \"Zones\" z on z.\"Id\" = f.\"ZoneId\"
  where s.\"IsActive\"" > "$tmp/slots"

# Ô bảo trì giữ nguyên. "Reserved" không đè lên ô đang có xe. Chỉ trả trống những ô do luồng đặt chỗ / cổng đặt
# (ô nhân viên đánh dấu tay hoặc dữ liệu demo không bị đụng).
awk -F'|' '
  NR==FNR { if ($2 == "Occupied" || want[$1] == "") want[$1] = $2; next }
  $4 == "Maintenance" { next }
  want[$1] == "Occupied" && $4 != "Occupied" { print $1 "|" $2 "|" $3 "|" $4 "|Occupied"; next }
  want[$1] == "Reserved" && $4 == "Available" { print $1 "|" $2 "|" $3 "|" $4 "|Reserved"; next }
  want[$1] == "" && (($4 == "Reserved" && $5 == "Booking") || ($4 == "Occupied" && $5 == "Gate")) { print $1 "|" $2 "|" $3 "|" $4 "|Available" }
' "$tmp/desired" "$tmp/slots" > "$tmp/changes"

changed=0; failed=0
while IFS='|' read -r slot lot code from to; do
  echo "Bãi $lot ô $code (#$slot): $from → $to"
  $DRY_RUN && continue
  # Khóa đi qua stdin để không hiện trong danh sách tiến trình.
  if printf 'header = "Authorization: Bearer %s"\n' "$KEY" | curl -sS --fail --max-time 10 --config - -o /dev/null \
      -H 'Content-Type: application/json' \
      -d "{\"parkingLotId\":$lot,\"newState\":\"$to\",\"source\":\"Gate\",\"reason\":\"Đồng bộ một lần theo booking và lượt gửi đang mở\"}" \
      "$PARKING_URL/api/v1/parking-lots/slots/$slot/state-override"; then
    changed=$((changed + 1))
  else
    failed=$((failed + 1))
  fi
done < "$tmp/changes"

if $DRY_RUN; then echo "Dry-run: $(wc -l < "$tmp/changes" | tr -d ' ') ô sẽ đổi."; else echo "Đã đổi $changed ô, lỗi $failed ô."; fi
[[ $failed -eq 0 ]]
