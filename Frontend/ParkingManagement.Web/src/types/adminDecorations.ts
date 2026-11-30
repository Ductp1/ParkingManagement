/** Vật trang trí 3D (.glb) trên sơ đồ bãi – AdminService (US-059). */
export interface DecorationPlacement {
  x: number;
  y: number;
  rotationDeg: number;
  scale: number;
}

export interface LotDecorationDto extends DecorationPlacement {
  id: number;
  parkingLotId: number;
  floorId: number;
  fileName: string;
  sha256: string;
  sizeBytes: number;
  createdAtUtc: string;
  /** Đường dẫn tải mô hình, kèm ?v=sha để cache. */
  modelPath: string;
}
