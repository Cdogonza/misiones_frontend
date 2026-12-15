import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Presupuesto } from '../models/presupuesto.model';
import { environment } from '../../../environments/environment';

@Injectable({
    providedIn: 'root'
})
export class PresupuestosService {
    private readonly API = `${environment.apiUrl}/api/presupuestos`;

    constructor(private http: HttpClient) { }

    getAll(filters?: { sala?: string; id_informe?: number }): Observable<Presupuesto[]> {
        let params = new HttpParams();
        if (filters?.sala) {
            params = params.set('sala', filters.sala);
        }
        if (filters?.id_informe != null && filters.id_informe > 0) {
            params = params.set('id_informe', String(filters.id_informe));
        }
        return this.http.get<Presupuesto[]>(this.API, { params });
    }

    getBySala(sala: string): Observable<Presupuesto[]> {
        return this.getAll({ sala });
    }

    getByInforme(idInforme: number): Observable<Presupuesto[]> {
        return this.getAll({ id_informe: idInforme });
    }

    getById(id: number): Observable<Presupuesto> {
        return this.http.get<Presupuesto>(`${this.API}/${id}`);
    }

    create(data: Omit<Presupuesto, 'id_presupuesto'>): Observable<Presupuesto> {
        return this.http.post<Presupuesto>(this.API, this.preparePayload(data));
    }

    update(id: number, data: Partial<Presupuesto>): Observable<Presupuesto> {
        return this.http.put<Presupuesto>(`${this.API}/${id}`, this.preparePayload(data));
    }

    delete(id: number): Observable<any> {
        return this.http.delete<any>(`${this.API}/${id}`);
    }

    private preparePayload(data: Partial<Presupuesto>): Partial<Presupuesto> {
        const fecha = typeof data.fecha === 'string' ? data.fecha.split('T')[0] : '';
        const parsedIdUnidad = data.id_unidad != null ? Number(data.id_unidad) : NaN;
        const hasValidIdUnidad = !isNaN(parsedIdUnidad) && parsedIdUnidad > 0;
        const parsedIdInforme = data.id_informe != null ? Number(data.id_informe) : NaN;
        const hasValidIdInforme = !isNaN(parsedIdInforme) && parsedIdInforme > 0;

        const cleanItems = (data.items || []).map(item => {
            const cantidad = Number(item.cantidad) || 0;
            const costo_unitario = Number(item.costo_unitario) || 0;
            return {
                descripcion: (item.descripcion || '').trim(),
                cantidad,
                costo_unitario,
                subtotal: Number((cantidad * costo_unitario).toFixed(2))
            };
        });

        const total = Number(
            cleanItems.reduce((acc, it) => acc + it.subtotal, 0).toFixed(2)
        );

        return {
            id_informe: hasValidIdInforme ? parsedIdInforme : null,
            sala: (data.sala || '').trim(),
            fecha,
            id_unidad: hasValidIdUnidad ? parsedIdUnidad : null,
            unidad_texto: hasValidIdUnidad ? null : ((data.unidad_texto || '').trim() || null),
            tecnico_responsable: (data.tecnico_responsable || '').trim(),
            descripcion: (data.descripcion || '').trim() || null,
            moneda: data.moneda === 'U$S' ? 'U$S' : '$U',
            total,
            observaciones: (data.observaciones || '').trim() || null,
            items: cleanItems
        };
    }
}
