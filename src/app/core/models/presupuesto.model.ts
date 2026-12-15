export type MonedaPresupuesto = '$U' | 'U$S';

export interface PresupuestoItem {
    id_item?: number;
    id_presupuesto?: number;
    descripcion: string;
    cantidad: number;
    costo_unitario: number;
    subtotal?: number;
}

export interface Presupuesto {
    id_presupuesto?: number;
    id_informe?: number | null;
    sala: string;
    fecha: string;
    id_unidad: number | null;
    unidad_texto?: string | null;
    tecnico_responsable: string;
    descripcion?: string | null;
    moneda: MonedaPresupuesto;
    total: number;
    observaciones?: string | null;
    items: PresupuestoItem[];
    // Campos devueltos por LEFT JOIN con unidades / COALESCE
    unidad?: string | null;
    nombre_de_la_unidad?: string | null;
    created_at?: string;
    updated_at?: string;
}
