export type EstadoApoyoEquipo = 'pendiente' | 'preparado' | 'entregado' | 'devuelto';

export interface DetalleApoyoEquipo {
    id_detalle_equipo?: number;
    id_apoyo_equipo?: number;
    equipo: string;
    cantidad: number;
    descripcion?: string;
}

export interface ApoyoEquipo {
    id_apoyo_equipo?: number;
    unidad: string;
    equipo?: string;
    cantidad?: number;
    descripcion?: string;
    fecha_inicio: string;
    fecha_fin: string;
    estado: EstadoApoyoEquipo;
    observacion?: string;
    items: DetalleApoyoEquipo[];
    created_at?: string;
}
