import React from 'react';
import { usePersonNames } from '../hooks/usePersonNames';
import { useOwnerNames } from '../hooks/useOwnerNames';

/** Tên người thay cho mã người dùng. */
export const PersonName: React.FC<{ id: number | null | undefined }> = ({ id }) => {
  const nameOf = usePersonNames([id]);
  return <>{nameOf(id)}</>;
};

/** Tên chủ bãi thay cho mã hồ sơ chủ bãi. Dùng cho chỗ đơn lẻ; bảng nhiều dòng gọi useOwnerNames một lần. */
export const OwnerName: React.FC<{ id: number | null | undefined }> = ({ id }) => {
  const nameOf = useOwnerNames([id]);
  return <>{nameOf(id)}</>;
};
