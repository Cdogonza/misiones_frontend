export interface Apoyo {
    id_apoyo?: number;
    fecha_solicitud: string;
    unidad_solicitante: string;
    motivo: string;
    fecha_coordinacion?: string | null;
    realizado: boolean | number;
    detalles?: string;
}
