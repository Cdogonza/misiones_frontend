export interface Inspeccion {
    id?: number;
    id_unidad: number;
    equipo: string;
    componente: string;
    nro_serie?: string | null;
    cantidad: number;
    // Campos opcionales que puede devolver el JOIN con unidades
    unidad?: string;
    nombre_de_la_unidad?: string;
}

export type TipoActa = 'BAJA' | 'ALTA';

export interface ActaMaterialItem {
    id?: number; // Presente en actas de baja (registro existente en inspecciones)
    equipo: string;
    componente: string;
    nro_serie?: string | null;
    cantidad: number;
    cantidadOriginal?: number; // Para detectar baja parcial vs baja total
}

export interface ActaFormData {
    tipo: TipoActa;
    nroActa: string;
    fechaTexto: string;
    cargoBatallon: string;
    interviniente1: string;
    interviniente2: string;
    interviniente3: string;
    interviniente4: string;
    interviniente5: string;
    destinoCopia: string;
    ofComDe: string;
}

