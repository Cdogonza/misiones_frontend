export interface InformeTecnico {
    id_informe?: number;
    sala: string;
    fecha: string;
    id_unidad: number | null;
    unidad_texto?: string | null;
    objetivo: string;
    desarrollo: string;
    tecnico_responsable: string;
    conclusiones: string;
    // Campos devueltos por JOIN con unidades / COALESCE
    unidad?: string | null;
    nombre_de_la_unidad?: string | null;
    created_at?: string;
    updated_at?: string;
}
