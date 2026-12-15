import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Inspeccion } from '../models/inspeccion.model';
import { environment } from '../../../environments/environment';

@Injectable({
    providedIn: 'root'
})
export class InspeccionesService {
    private readonly API = `${environment.apiUrl}/api/inspecciones`;

    constructor(private http: HttpClient) { }

    search(filters: { id_unidad?: number; nro_serie?: string; search?: string }): Observable<Inspeccion[]> {
        let params = new HttpParams();
        if (filters.id_unidad) {
            params = params.set('id_unidad', String(filters.id_unidad));
        }
        if (filters.nro_serie && filters.nro_serie.trim()) {
            params = params.set('nro_serie', filters.nro_serie.trim());
        }
        if (filters.search && filters.search.trim()) {
            params = params.set('search', filters.search.trim());
        }
        return this.http.get<Inspeccion[]>(this.API, { params });
    }

    getByUnidad(idUnidad: number, search?: string): Observable<Inspeccion[]> {
        return this.search({ id_unidad: idUnidad, search });
    }

    getById(id: number): Observable<Inspeccion> {
        return this.http.get<Inspeccion>(`${this.API}/${id}`);
    }

    create(data: Omit<Inspeccion, 'id'>): Observable<Inspeccion> {
        return this.http.post<Inspeccion>(this.API, this.preparePayload(data));
    }

    update(id: number, data: Partial<Inspeccion>): Observable<Inspeccion> {
        return this.http.put<Inspeccion>(`${this.API}/${id}`, this.preparePayload(data));
    }

    delete(id: number): Observable<any> {
        return this.http.delete<any>(`${this.API}/${id}`);
    }

    private preparePayload(data: Partial<Inspeccion>): Partial<Inspeccion> {
        return {
            id_unidad: Number(data.id_unidad),
            equipo: (data.equipo || '').trim(),
            componente: (data.componente || '').trim(),
            nro_serie: data.nro_serie ? data.nro_serie.trim() : null,
            cantidad: Number(data.cantidad) || 1
        };
    }
}
