import React, { useEffect, useState } from 'react';
import { Bot } from 'lucide-react';
import { estadoRobot, type EstadoRobot as Estado } from '../../lib/conteos';

/** Chip con el estado del robot de inventarios del PC (se actualiza cada 30 s). */
export const EstadoRobot: React.FC = () => {
  const [e, setE] = useState<Estado | null | undefined>(undefined);
  useEffect(() => {
    let vivo = true;
    const leer = () => estadoRobot().then((x) => vivo && setE(x)).catch(() => vivo && setE(null));
    leer();
    const id = setInterval(leer, 30000);
    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, []);
  if (e === undefined) return null;
  const conectado = !!e && e.hace_seg < 90 && e.estado !== 'APAGADO';
  const [txt, bg, fg] = !e
    ? ['Robot HioPOS: nunca se ha conectado', '#eceff1', '#455a64']
    : !conectado
      ? ['Robot HioPOS: desconectado', '#fdecea', '#b71c1c']
      : e.estado === 'SIN_SESION'
        ? ['Robot HioPOS: pide iniciar sesión en el PC', '#fff3e0', '#bf360c']
        : e.estado === 'TRABAJANDO'
          ? ['Robot HioPOS: trabajando…', '#e3f2fd', '#0d47a1']
          : e.estado === 'EN_REVISION'
            ? ['Robot HioPOS: esperando revisión', '#e3f2fd', '#0d47a1']
            : e.estado === 'ERROR'
              ? ['Robot HioPOS: con error', '#fdecea', '#b71c1c']
              : ['Robot HioPOS: conectado', '#e8f5e9', '#1b5e20'];
  const hace = e ? (e.hace_seg < 60 ? `hace ${e.hace_seg} s` : e.hace_seg < 3600 ? `hace ${Math.round(e.hace_seg / 60)} min` : `hace ${Math.round(e.hace_seg / 3600)} h`) : '';
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium"
      style={{ background: bg, color: fg }}
      title={e ? `${e.host} · ${hace}${e.detalle ? ' · ' + e.detalle : ''}` : 'Abre INICIAR-ROBOT-INVENTARIOS.bat en el PC (C:\\robot-hiopos\\ROBOT_INVENTARIOS)'}
    >
      <Bot className="h-3.5 w-3.5" /> {txt}
      {e && <span className="font-normal opacity-75">· {e.host} · {hace}</span>}
    </span>
  );
};
