import React from 'react';

export const EstadoChip: React.FC<{ estado: string }> = ({ estado }) =>
  estado === 'ABIERTO' ? (
    <span className="rounded-full bg-marca-suave px-2 py-0.5 text-xs font-medium text-tinta-2">Abierto</span>
  ) : (
    <span className="rounded-full bg-[#eceff1] px-2 py-0.5 text-xs font-medium text-[#455a64]">Cerrado</span>
  );
